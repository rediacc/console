"""wl_common: helpers the stop-hook modules each used to carry a private copy of.

check:ci-shape-duplication's advisory profile reported the copies as shapes (agent/plans/PLAN-stop-hook-refactor-enforcement.md, Extraction queue), and each helper here replaces one family:

  Checker        the `--selftest` PASS/FAIL closure, seven copies in two print styles (24180b37961d, 47f5d13372ca, bf17a63ee8b9, 4881a1ff7ea2, 0d45b0617807).
                 Both styles stay byte-identical, so no selftest's output changes.
  run_quiet      a bounded, non-forking subprocess call whose spawn failure is a None rather than a raise (e2c04fa7b0d1). A command that FORKS goes through wl_proc instead.
  clean          a stripped, capped string field of a judge verdict object (05dbeeede217).
  tail_records   the parsed JSON records in the tail of a transcript (24fb35a0f6c7, ecdbc43a8849).
  records        the parse-and-skip loop over raw JSONL lines those rest on.

Stdlib only, so it imports when every other sibling is broken, and no module gains a dependency heavier than the copy it replaces.
"""

import contextlib
import fcntl
import json
import os
import subprocess
import sys

_NAMED_FAILURES: set = set()


def name_failure(site, exc, subject=""):
    """Say on stderr that `site` fell back to its default because `exc` broke a read, once per (site, subject) per process. The caller keeps its verdict (a stop is never taken down by a read); only the silence ends, so a check gone blind is not read as quiet. A closed stderr cannot carry the line and must not wedge the stop."""
    key = (site, str(subject))
    if key in _NAMED_FAILURES:
        return
    _NAMED_FAILURES.add(key)
    where = "%s %s" % (site, subject) if subject else site
    # swallowed-failure-ok: stderr is the only channel and it is gone
    with contextlib.suppress(OSError, AttributeError, ValueError):
        sys.stderr.write(
            "%s: read failed (%s: %s); its default stands\n" % (where, type(exc).__name__, exc)
        )


class Checker:
    """`check(label, cond, detail="")` prints one control line and counts the failures.

    style "arrow"   FAIL lines end `  <- <detail>` (wl_admit, wl_ci, wl_planfid, wl_roundlog).
    style "indent"  a failing control's detail goes on its own line, indented, and only when non-empty (wl_ressample).
    """

    def __init__(self, style="arrow"):
        self.style = style
        self.failures = 0

    def __call__(self, label, cond, detail=""):
        passed = bool(cond)
        if self.style == "indent":
            tail = ("\n        " + detail) if (detail and not passed) else ""
        else:
            tail = "" if passed else "  <- %s" % (detail,)
        print("  %s  %s%s" % ("PASS" if passed else "FAIL", label, tail))
        if not passed:
            self.failures += 1

    @property
    def ok(self):
        return self.failures == 0

    def verdict(self, name):
        """Print the closing line every arrow-style selftest printed, and return its exit code."""
        print("  %s" % ("all %s controls passed" % name if self.ok else "*** FAILURES ***"))
        return 0 if self.ok else 1


def take_lock(path, doc, holder, guard):
    """Write `doc` as the lock file `path` unless a live process holds it. Returns None when taken, else what `holder()` said of the live one.

    `holder` reads the lock as it stands and answers something true only for a live one; a dead or unreadable lock is replaced. Reading and writing run under a flock on `guard`, so of many starts on one dead lock exactly one takes it. The text arrives by a rename, so nobody ever reads an empty lock and takes it for a dead one, and no hard links are needed. The guard file stays: a flock belongs to the file and not to its name, so removing it would let two starts each hold a guard of their own."""
    with open(guard, "a", encoding="utf-8") as held:
        fcntl.flock(held, fcntl.LOCK_EX)
        live = holder()
        if live:
            return live
        draft = path.with_name("%s.%d.new.tmp" % (path.name, os.getpid()))
        try:
            draft.write_text(json.dumps(doc), encoding="utf-8")
            os.replace(draft, path)
        finally:
            draft.unlink(missing_ok=True)
    return None


def run_quiet(argv, cwd=None, timeout=10):
    """`subprocess.run(argv, capture_output=True, text=True)` bounded by `timeout`, or None when it could not be spawned or timed out. For commands that do not fork; wl_proc is the door for ones that do."""
    try:
        return subprocess.run(
            argv,
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=timeout,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None


def clean(obj, key, limit):
    """`obj[key]` stripped and capped at `limit` characters when it is a string, else ""."""
    v = obj.get(key)
    return v.strip()[:limit] if isinstance(v, str) else ""


def records(lines, need=None):
    """The JSON objects among raw JSONL `lines`, in order: blank lines, lines not containing `need` (bytes, when given) and unparseable lines are skipped."""
    for raw in lines:
        if not raw.strip() or (need is not None and need not in raw):
            continue
        try:
            rec = json.loads(raw)
        except ValueError:
            continue
        if isinstance(rec, dict):
            yield rec


def tail_records(path, max_bytes):
    """The JSON objects in the last `max_bytes` of the file at `path`, oldest first, or None when there is no such file or it cannot be read. When the read starts mid-file its first line is dropped, because it is probably partial."""
    if not path or not os.path.exists(path):
        return None
    try:
        with open(path, "rb") as f:
            f.seek(0, 2)
            size = f.tell()
            f.seek(max(0, size - max_bytes))
            chunk = f.read()
    except OSError:
        return None
    lines = chunk.split(b"\n")
    if size > max_bytes:
        lines = lines[1:]
    return list(records(lines))
