"""wl_soakedpins: the Stop hook's "soaked pins available" advisory (agent/plans/PLAN-pins-command.md, T11).

`.github/workflows/ops-pins-soaked.yml` runs `npm run pins -- apply-soaked --json --out pins-soaked/` daily and uploads the directory as the `pins-soaked` artifact. A session that downloads it (`gh run download -n pins-soaked -D .ci/cache/pins-soaked`) or runs the verb itself with `--out .ci/cache/pins-soaked` leaves a `report.json` there. The advisory half reads that file and nothing else: no network call, no subprocess, no git. The daily route (`run_daily`, PLAN-ciquick-gate-contract K6) is the one exception: it claims the UTC day and starts the verb as a detached subprocess (`_spawn`), whose runner (`run_verb`) records the result in the stamp. A missing, unreadable, empty or stale report is silence, because the advisory describes work that could be done and "not measured" must never become a refusal to stop.

The advisory is report-only. Its effort row (`soaked-pins` in .claude/config/effort.json) puts it at `on`, where the advisory is shown, and the check never blocks.
"""

import contextlib
import datetime
import json
import os
import pathlib
import re
import subprocess
import sys
import time

REPORT_REL = ".ci/cache/pins-soaked/report.json"

# The job runs daily; a report older than this describes a tree that has since moved on.
MAX_AGE_H = 72

MAX_LISTED = 8

# THE DAILY LOCAL ROUTE (agent/plans/PLAN-ciquick-gate-contract.md K6). The Stop hook of the development tree runs `npm run pins -- apply-soaked` once per UTC day, so a freshness bump lands at a loop boundary and never depends on a GitHub trigger. The verb edits files and never commits, so the detached runner (`commit_report`) commits each repo's drafted message itself once the verb exits, with a PR-TASK it resolves (`resolve_task`), and restores the writes with `pins verify --restore` when it cannot: the shared checkout is never left holding an uncommitted bump (worklist #cdc8ca10). The stamp is written BEFORE the verb starts (a claim: a second stop on the same day finds it and does nothing, and a verb that dies is not retried until tomorrow), and the detached runner rewrites it with the result.
STAMP_REL = ".ci/cache/pins-soaked/last-run.json"
LANDING = "landing"
VERB = ["npm", "run", "pins", "--", "apply-soaked", "--json", "--out", ".ci/cache/pins-soaked"]
# The verb's own budget; the Stop hook's is 900 s and the hook only claims and spawns, so it spends milliseconds.
VERB_TIMEOUT_S = 600

PINS_VERIFY = ["npm", "run", "pins", "--", "verify", "--restore"]
TRAILERS = "Plan-Box: none -- daily soaked pin bump\nRelease-Note: none -- toolchain pin bump\n"
_TASK_RE = re.compile(r"^[ \t]*`?PR-TASK:[ \t]*([0-9a-f]{6,32})`?[ \t]*$", re.MULTILINE)


def _git(repo, args):
    p = subprocess.run(
        ["git", "-C", str(repo), *args], capture_output=True, text=True, check=False, timeout=120
    )
    return p.returncode, p.stdout + p.stderr


def _declared_epics(root):
    """The set of epic ids the ledger declares (the `id` field of each row; ids named only in a row's `covers` do not count), or None when the ledger cannot be read."""
    try:
        text = (pathlib.Path(root) / "agent/worklist/epics.jsonl").read_text(encoding="utf-8")
    except OSError:
        return None
    ids = set()
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and isinstance(row.get("id"), str):
            ids.add(row["id"])
    return ids


def _in_ledger(ledger, task):
    """True when `task` is a whole declared id, never a prefix or a piece of a longer one, nor an id a row only covers (review a635e2d1.2)."""
    return task in ledger


def task_declared(root, task):
    """True when `task` is an id the epic ledger declares. An absent ledger declares nothing: the check fails closed (review d1592fc1.2)."""
    ledger = _declared_epics(root)
    return bool(task) and ledger is not None and _in_ledger(ledger, task)


def resolve_task(root, git=None):
    """The PR-TASK id a pins commit carries: the newest trailer on a `chore(pins)` commit, else on any recent commit, and only an id the epic ledger declares. None when nothing resolves, and when the ledger is absent."""
    git = git or _git
    ledger = _declared_epics(root)
    if ledger is None:
        return None
    for args in (
        ["log", "-60", "--grep=^chore(pins)", "--format=%B%x00"],
        ["log", "-200", "--format=%B%x00"],
    ):
        rc, out = git(root, args)
        if rc != 0:
            continue
        for body in out.split("\x00"):
            for task in reversed(_TASK_RE.findall(body)):
                if _in_ledger(ledger, task):
                    return task
    return None


def _run(root, argv):
    p = subprocess.run(
        argv, cwd=str(root), capture_output=True, text=True, timeout=VERB_TIMEOUT_S, check=False
    )
    return p.returncode, p.stdout + p.stderr


def dirty_paths(root, git=None):
    """{repo: set of paths with uncommitted changes} for the root checkout and each submodule path in .gitmodules, read before the verb writes (review d1592fc1.3). A repo whose `git status` fails maps to None, meaning unknown: `commit_report` refuses to commit or restore in it, because an unreadable status cannot show that the verb's paths are free of another session's edits (review a635e2d1.1)."""
    git = git or _git
    repos = ["."]
    try:
        text = (pathlib.Path(root) / ".gitmodules").read_text(encoding="utf-8")
        repos += re.findall(r"^\s*path\s*=\s*(\S+)\s*$", text, re.MULTILINE)
    except OSError:
        pass
    found = {}
    for repo in repos:
        rc, out = git(
            pathlib.Path(root) / repo,
            ["--no-optional-locks", "status", "--porcelain", "--untracked-files=no"],
        )
        found[repo] = (
            {line[3:].split(" -> ")[-1].strip('"') for line in out.splitlines()}
            if rc == 0
            else None
        )
    return found


def commit_report(root, since=0.0, git=None, runner=None, task=None, dirty_before=None):
    """Commit what the verb just wrote, one commit per repo (submodules first), so no bump stays uncommitted in the checkout. Returns {"state": ...}: `none` (the verb wrote nothing this run), `committed` (with `commits`), `restored` (no PR-TASK resolved or the first commit failed, and the writes were given back by `pins verify --restore`) or `stuck` (a commit failed after another landed, the restore failed, or a path the verb wrote already held another session's uncommitted edits per `dirty_before`, or `dirty_before` has no readable status for a repo the verb wrote to; the shared-edit check runs for every repo before anything is committed or restored, and `error` says why). `dirty_before=None` skips the check. Never raises."""
    git = git or _git
    runner = runner or _run
    try:
        path = report_path(root)
        if not path.exists() or path.stat().st_mtime < since:
            return {"state": "none"}
        doc = json.loads(path.read_text(encoding="utf-8"))
        repos = [r for r in doc.get("repos") or [] if isinstance(r, dict) and r.get("paths")]
        if not repos:
            return {"state": "none"}
        repos.sort(key=lambda r: r.get("repo") == ".")
        doc_task = doc.get("task")
        # A task the report names counts only when the epic ledger declares it, like a resolved one (review d1592fc1.1).
        tid = (
            task or (doc_task if task_declared(root, doc_task) else None) or resolve_task(root, git)
        )
        base = pathlib.Path(root).resolve()
        commits: list[dict[str, object]] = []
        if dirty_before is not None:
            # Fail closed before any commit or restore: both take whole working-tree files, so another session's edit to a verb path would be committed or reverted. A repo with no readable status (None, or absent) is unknown, not clean.
            for r in repos:
                name = r.get("repo") or "."
                held = dirty_before.get(name)
                if held is None:
                    return {
                        "state": "stuck",
                        "error": ("git status of %s was unreadable before the verb ran" % name)[
                            :300
                        ],
                        "commits": commits,
                    }
                shared = sorted(set(r["paths"]) & held)
                if shared:
                    return {
                        "state": "stuck",
                        "error": (
                            "%s held uncommitted edits before the verb ran: %s"
                            % (name, ", ".join(shared))
                        )[:300],
                        "commits": commits,
                    }

        def fail(why):
            stamp = doc.get("stamp")
            if not commits and stamp and runner(root, [*PINS_VERIFY, str(stamp)])[0] == 0:
                return {"state": "restored", "error": why[:300]}
            return {"state": "stuck", "error": why[:300], "commits": commits}

        if not tid:
            return fail("no PR-TASK resolved")
        for r in repos:
            repo = (base / (r.get("repo") or ".")).resolve()
            if repo != base and base not in repo.parents:
                return fail("repo %r is outside the checkout" % r.get("repo"))
            body = pathlib.Path(r["draft"]).read_text(encoding="utf-8") if r.get("draft") else ""
            if not body.strip():
                return fail("no drafted message for %s" % r.get("repo"))
            if not _TASK_RE.search(body):
                body = body.rstrip("\n") + "\n\nPR-TASK: %s\n%s" % (tid, TRAILERS)
            msg = path.parent / (
                "commit-%s.msg" % re.sub(r"\W+", "-", str(r.get("repo") or "root"))
            )
            msg.write_text(body, encoding="utf-8")
            if r.get("added"):
                rc, out = git(repo, ["add", "--", *r["added"]])
                if rc != 0:
                    return fail("git add failed: " + out)
            rc, out = git(repo, ["commit", "-F", str(msg), "--", *r["paths"]])
            if rc != 0:
                return fail("git commit failed in %s: %s" % (r.get("repo"), out))
            commits.append(
                {"repo": r.get("repo"), "sha": git(repo, ["rev-parse", "HEAD"])[1].strip()}
            )
        return {"state": "committed", "commits": commits}
    except Exception as exc:
        return {"state": "stuck", "error": "%s: %s" % (type(exc).__name__, exc)}


def report_path(root):
    return pathlib.Path(root) / REPORT_REL


def _parse(stamp):
    try:
        return datetime.datetime.strptime(str(stamp), "%Y-%m-%dT%H:%M:%S.%fZ").replace(
            tzinfo=datetime.UTC
        )
    except ValueError:
        pass
    try:
        return datetime.datetime.strptime(str(stamp), "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=datetime.UTC
        )
    except ValueError:
        return None


def read(root, now=None):
    """The soaked pins in the latest report as [(id, from, to)], or [] when there is nothing to advise.

    `now` is a datetime (UTC) and defaults to the clock. A report with no parseable `now` stamp is treated as stale: its age is unknown.
    """
    try:
        doc = json.loads(report_path(root).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    if not isinstance(doc, dict) or not isinstance(doc.get("pins"), list):
        return []
    made = _parse(doc.get("now"))
    if made is None:
        return []
    clock = now or datetime.datetime.now(datetime.UTC)
    if (clock - made).total_seconds() > MAX_AGE_H * 3600:
        return []
    return [
        (str(p["id"]), str(p.get("from") or "?"), str(p["to"]))
        for p in doc["pins"]
        if isinstance(p, dict) and p.get("id") and p.get("to")
    ]


def advisory(root, now=None):
    """The advisory text, or None when nothing is soaked."""
    pins = read(root, now)
    if not pins:
        return None
    lines = ["  %s: %s -> %s" % p for p in pins[:MAX_LISTED]]
    if len(pins) > MAX_LISTED:
        lines.append("  (+%d more)" % (len(pins) - MAX_LISTED))
    return (
        "SOAKED PINS AVAILABLE (%d, from %s):\n%s\n"
        "  Apply on this branch with `npm run pins -- apply-soaked --task <id>`; it never commits. "
        "Report-only: nothing here blocks."
    ) % (len(pins), REPORT_REL, "\n".join(lines))


def stamp_path(root):
    return pathlib.Path(root) / STAMP_REL


def _today(now):
    return (now or datetime.datetime.now(datetime.UTC)).strftime("%Y-%m-%d")


def _is_lease(root):
    return "/.claude/worktrees/" in str(pathlib.Path(root).resolve()).replace(os.sep, "/")


def due(root, role, now=None):
    """True when the daily route should run here now: a development (or record-less) tree, not a lease, with no stamp for today's UTC date. A stamp that is unreadable counts as absent."""
    if role == LANDING or _is_lease(root):
        return False
    try:
        doc = json.loads(stamp_path(root).read_text(encoding="utf-8"))
        return not (isinstance(doc, dict) and doc.get("day") == _today(now))
    except (OSError, ValueError):
        return True


def _write_stamp(root, doc):
    path = stamp_path(root)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, sort_keys=True) + "\n", encoding="utf-8")
    os.replace(tmp, path)


def tree_in_use(root, proc="/proc"):
    """True while a heavy run works in this checkout: `lease_weight.py --heavy <root> ...`, the wrapper every test, type check and build of an agent goes through. The verb runs `npm ci` in the same tree, which takes the packages away from under such a run (2027-01-01: a whole vitest run, a lint and a contract check of a writer failed on half-written packages). A tool that only reads the words is not counted: the script has to be the word behind an interpreter. An unreadable /proc reads True, so nothing is started on a guess."""
    here = os.path.realpath(str(root))
    try:
        pids = [name for name in os.listdir(proc) if name.isdigit()]
    except OSError:
        return True
    for pid in pids:
        try:
            raw = pathlib.Path(proc, pid, "cmdline").read_bytes()
            start = os.readlink(os.path.join(proc, pid, "cwd"))
        except OSError:
            continue  # it has ended, or it is another user's
        argv = [os.fsdecode(word) for word in raw.split(b"\0")]
        if (
            len(argv) > 3
            and os.path.basename(argv[0]).startswith("python")
            and os.path.basename(argv[1]) == "lease_weight.py"
            and argv[2] == "--heavy"
            and os.path.realpath(os.path.join(start, argv[3])) == here
        ):
            return True
    return False


def run_daily(root, role, now=None, spawn=None, in_use=tree_in_use):
    """Claim today's run and start the verb, at most once per UTC day. Returns the claim written, or None when nothing started this stop: nothing was due, a heavy run works in the tree (`in_use`; the day stays unclaimed, so a later stop tries again), the spawn failed (the stamp then records `state: spawn-failed` with the error and `failed_day`, which is how a caller tells the two apart), or the stamp could not be written. `spawn(root)` starts the detached runner and defaults to this file's `--run`; a test passes a fake. Never raises: the route is housekeeping and must not stop a stop."""
    try:
        if not due(root, role, now) or in_use(root):
            return None
        claim = {"day": _today(now), "state": "started", "rc": None}
        _write_stamp(root, claim)
        try:
            (spawn or _spawn)(str(root))
        except Exception as error:
            # Review 86953e7c.2: a spawn that fails must not consume the day. The claim is released so the next stop retries, and the failure is recorded beside it.
            with contextlib.suppress(OSError):
                _write_stamp(
                    root,
                    {
                        "day": None,
                        "state": "spawn-failed",
                        "rc": None,
                        "error": str(error)[:200],
                        "failed_day": claim["day"],
                    },
                )
            return None
        return claim
    # swallowed-failure-ok: None means "nothing started this stop", and a Stop hook must never raise; the day stays unclaimed (or is released above), so the next stop retries the route.
    except Exception:
        return None


def _spawn(root):
    subprocess.Popen(
        [sys.executable, os.path.abspath(__file__), "--run", str(root)],
        cwd=str(root),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


def run_verb(root, runner=None, clock=time.monotonic, committer=None):
    """Run the verb and record its result (rc, seconds, tail of its output) in the stamp, keeping the claim's day. `runner(root)` returns (rc, text) and defaults to the real verb."""
    day = _today(None)
    try:
        doc = json.loads(stamp_path(root).read_text(encoding="utf-8"))
        day = doc.get("day", day)
    except (OSError, ValueError):
        pass
    before = dirty_paths(root)
    started = clock()
    wall = time.time()

    def real(r):
        p = subprocess.run(
            VERB, cwd=r, capture_output=True, text=True, timeout=VERB_TIMEOUT_S, check=False
        )
        return p.returncode, p.stdout + p.stderr

    try:
        rc, text = (runner or real)(str(root))
    except Exception as exc:
        rc, text = 1, "%s: %s" % (type(exc).__name__, exc)
    result = {
        "day": day,
        "state": "done",
        "rc": rc,
        "seconds": round(clock() - started, 3),
        "tail": text[-400:],
    }
    commit = committer or (lambda r, since: commit_report(r, since, dirty_before=before))
    result["commit"] = commit(root, wall)
    _write_stamp(root, result)
    return result


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--run":
        run_verb(sys.argv[2])
