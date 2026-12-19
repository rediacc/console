"""The lease snapshot: one file naming each lease's changed and dirty paths, and whether a writer is still writing it, for the spawn guard (rail 6, operator rulings ASKED:2026-12-04T18:10Z).

    PYTHONPATH=.ci python3 -m rediacc_ci.dev.lease_snapshot write [<checkout>] write <main>/.ci/cache/leases-snapshot.json, print its path
    PYTHONPATH=.ci python3 -m rediacc_ci.dev.lease_snapshot write-coalesced [<checkout>] the same, one build at a time (what `spawn_write` runs)
    PYTHONPATH=.ci python3 -m rediacc_ci.dev.lease_snapshot owns-check <lease> the commit side of `Owns: tbd`: the message on stdin

WHY A FILE. `.claude/rediacc_hooks/guards/block_writer_brief.py` refuses a writer whose Owns meet the paths of an unfinished lease. Reading every lease costs git calls per lease and tree (tens of seconds on a tree with ninety leases), and ten spawns in one message would queue past the chain's budget, so the guard reads this file and fails open, loudly, when it is missing or older than its window. `spawn_write(root)` is the one line a verb that changes a lease adds to refresh it in a detached process; `worktree lease`, `worktree commit` and `worktree land` call it once they succeed, and a refused verb starts no build; the guard reads the file as stale after its window. Concurrent spawns coalesce (`write_coalesced`): one build runs, and the spawns that arrive meanwhile leave a pending mark that makes it build once more.

WHAT A ROW SAYS. Per lease with a record and a tree: `changed` (the paths its unlanded commits touch, `wl_worktrees.lease_commits` deciding what is unlanded), `dirty` (the paths `git status` lists in each of its repositories), both repo-relative from the console root, a submodule's paths prefixed with the submodule; `status` and `why`; the raw `hold`, with `never` true when its reason starts `do not land` or the hold carries a `never` field.

THE STATUS. `finished` when the harness's finished marker exists (`<common>/rediacc-worktrees/<id>.finished`) or every agent whose brief names the lease path has the harness's own finished mark; `writing` when an agent without that mark names the path in its brief and its transcript moved within WRITER_WINDOW_S, or when nothing names it and the lease is younger than START_GRACE_S (its writer may not be spawned yet); `idle` otherwise, a lease no writer is seen in. The guard treats `finished` and `idle` alike: waiting to land.

THE SECOND LOOK. A snapshot row lags the agent's own finished mark by up to its window, so the guard re-derives each WRITING row it would refuse on (`recheck`) from the live meta files before refusing, and refuses only when it still reads WRITING (#56adf601).

THE QUEUE IS A REPORT. A writer briefed to cut its own lease never names the lease path in its brief, so for its first START_GRACE_S nothing but the cut time spoke for it, and on 2026-12-11 a spawn was refused on lease d778be9d-1448 ("cut 562s ago, its writer may still be starting") after its writer had committed and queued it as land-queue entry 1454 (#bebdfc5b). An `enqueue` event naming a lease (`queued_leases`) reads it FINISHED, in the build and in the second look, unless an agent whose brief names the lease has no finished mark.

THE WRITER IS THE BRIEF'S. A lease's writer is the agent whose brief (the transcript's first user record, `wl_leasehelp.first_prompt`) names the lease path; a path met later in the transcript is not a claim. On 2026-12-06 a process listing in the tool output of the writer briefed for lease d778be9d-676 named the tree of d778be9d-677, cut a moment after it, and the spawn guard refused a brief because 677 read as still being written by that agent, while 677's own writer had finished (#a4d61223). A refused spawn writes no transcript, so it names no lease.

`Owns: tbd`. A writer briefed `Owns: tbd -- <area>` starts with no file list, so its commits name what they touched: `owns_check` refuses a lease commit whose writer's first prompt carries that line and whose message has no `Owns-Reported:` line. The writer is found the same way as above. It answers 0 when no writer is found; the land is the backstop then.

Imports only the standard library and `rediacc_ci.paths` at load; the worklist modules (`wl_worktrees`, `wl_roster`, `wl_leasehelp`) are imported inside the functions that read the live world.
"""

from __future__ import annotations

import calendar
import contextlib
import fcntl
import importlib
import json
import os
import pathlib
import re
import subprocess
import sys
import time

from rediacc_ci import paths
from rediacc_ci.dev import git_bounded

SNAPSHOT_REL = ".ci/cache/leases-snapshot.json"
VERSION = 1
RECORD_DIR = "rediacc-worktrees"
HOLD_SUFFIX = ".hold"
FINISHED_SUFFIX = ".finished"
# The land queue's event log under the git common dir (`land_queue.QUEUE`, held equal by a test): read directly, since importing `land_queue` would pull its whole import graph into the pre-agent chain's one timeout.
LAND_QUEUE = "rediacc-land-queue.jsonl"
# An agent with no finished mark whose transcript has not moved for this long is not counted as a writer.
WRITER_WINDOW_S = 3 * 3600
# A lease this young that no brief names yet may still have its writer starting.
START_GRACE_S = 600
WRITING = "writing"
FINISHED = "finished"
IDLE = "idle"
NEVER_LAND_PREFIX = "do not land"
OWNS_TBD_RE = re.compile(r"(?mi)^Owns:[ \t]*tbd[ \t]+--[ \t]*(\S.*?)[ \t]*$")
OWNS_REPORTED_RE = re.compile(r"(?m)^Owns-Reported:[ \t]*\S")

OWNS_REPORTED_REFUSAL = (
    "this commit from the lease tree %s carries no `Owns-Reported:` line, and the writer of this lease\n"
    "was briefed `Owns: tbd -- %s` (agent %s): its files were not known at the start, so each commit\n"
    "names the ones it touched. Add one line to the message, for example:\n"
    "  Owns-Reported: <comma-separated repo paths this commit and the ones before it touched>\n"
)


def _stop(name):
    paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
    return importlib.import_module(name)


class GitTimeoutError(OSError):
    """A git call outlived its bound; the message names the command and the bound."""


def _git(cwd, *args):
    """stdout of `git -C cwd args`, or None when git fails; a git that outlives its bound raises `GitTimeoutError`."""
    try:
        done = git_bounded.run(
            ["git", "--no-optional-locks", "-C", str(cwd), *args],
            capture_output=True,
            text=True,
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if done.timed_out:
        raise GitTimeoutError(git_bounded.stderr_text(done))
    return done.stdout if done.returncode == 0 else None


def main_root(root) -> pathlib.Path:
    """The main checkout of the repository `root` sits in: the parent of its common git directory."""
    common = _git(root, "rev-parse", "--path-format=absolute", "--git-common-dir")
    if not common:
        return pathlib.Path(os.path.realpath(root))
    return pathlib.Path(os.path.realpath(common.strip())).parent


def snapshot_path(root) -> pathlib.Path:
    return pathlib.Path(root) / SNAPSHOT_REL


def _records_dir(main) -> pathlib.Path:
    return pathlib.Path(main) / ".git" / RECORD_DIR


def read_hold(main, lease_id):
    """{"item", "reason", "never"} from `<id>.hold`, or None when the lease has none, its hold was released, or it cannot be read."""
    path = _records_dir(main) / (lease_id + HOLD_SUFFIX)
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(raw, dict):
        return None
    # A hold the land tail released keeps its file with `state` set past "held" (wl_worktrees.HOLD_STATE_HELD); only a missing or "held" state still holds (worktree_lease.py reads it the same way).
    if (raw.get("state") or "held") != "held":
        return None
    reason = str(raw.get("reason") or "")
    return {
        "item": str(raw.get("item") or ""),
        "reason": reason,
        "never": bool(raw.get("never")) or reason.strip().lower().startswith(NEVER_LAND_PREFIX),
    }


def _changed(repos, commits):
    """Sorted repo-relative paths the unlanded `commits` ({repo: [sha]}) touch; `repos` maps a repo key to its tree."""
    out: set[str] = set()
    for repo, shas in commits.items():
        tree = repos.get(repo)
        if not tree or not shas:
            continue
        text = _git(tree, "show", "--no-renames", "--name-only", "--format=", *shas)
        prefix = "" if repo == "." else repo.rstrip("/") + "/"
        out.update(prefix + ln.strip() for ln in (text or "").splitlines() if ln.strip())
    return sorted(out)


def _dirty(repos):
    """Sorted repo-relative paths `git status` lists in each tree of the lease, without the submodule roots (a gitlink a submodule's own edits move)."""
    subs = {repo for repo in repos if repo != "."}
    out = set()
    for repo, tree in repos.items():
        text = _git(tree, "status", "--porcelain=v1", "-z", "--untracked-files=all")
        if not text:
            continue
        prefix = "" if repo == "." else repo.rstrip("/") + "/"
        entries = text.split("\0")
        n = 0
        while n < len(entries):
            entry = entries[n]
            n += 1
            if len(entry) < 4:
                continue
            path = entry[3:]
            # A rename or copy names its source in the next field.
            if entry[0] in "RC":
                n += 1
            full = prefix + path.rstrip("/")
            if full not in subs:
                out.add(full)
    return sorted(out)


def _transcripts(main, owners, now):
    """[(agent id, transcript, finished, mtime)] of every subagent of the `owners` sessions whose transcript moved within WRITER_WINDOW_S, newest first."""
    wl_roster = _stop("wl_roster")
    found = []
    for owner in sorted(o for o in owners if o):
        sub_dir = wl_roster.session_subagents_dir(str(main), owner)
        if sub_dir is None or not sub_dir.is_dir():
            continue
        for jsonl in [*sub_dir.glob("agent-*.jsonl"), *sub_dir.glob("workflows/*/agent-*.jsonl")]:
            try:
                mtime = jsonl.stat().st_mtime
            except OSError:
                continue
            if now - mtime > WRITER_WINDOW_S:
                continue
            aid = jsonl.name[len("agent-") : -len(".jsonl")]
            meta = jsonl.with_name("agent-%s.meta.json" % aid)
            try:
                info = json.loads(meta.read_text(encoding="utf-8", errors="replace"))
            except (OSError, ValueError):
                info = {}
            finished = isinstance(info, dict) and info.get("finished") is True
            found.append((aid, jsonl, finished, mtime))
    found.sort(key=lambda row: -row[3])
    return found


def _needle_re(needles):
    """One pattern for the lease paths `needles` (bytes), each ending where a lease id would: `.../d778be9d-40` does not match inside `.../d778be9d-409`."""
    alts = b"|".join(re.escape(n) for n in sorted(needles, key=len, reverse=True))
    return re.compile(b"(" + alts + b")(?![A-Za-z0-9_.-])")


def _names(jsonl, pattern):
    """The lease paths (bytes) `pattern` finds in the transcript's brief, its first user record: the tool output that follows names other leases' trees too (a process listing, `worktree leases`), and that is not a claim (#a4d61223)."""
    brief = _stop("wl_leasehelp").first_prompt(jsonl) or ""
    return set(pattern.findall(brief.encode("utf-8", errors="replace")))


def writers(main, leases, now):
    """{lease id: [(agent id, finished, transcript)]} for each of `leases` ({id: record}) the brief of some recent transcript names by path, newest first."""
    needles = {}
    for lease_id, record in leases.items():
        path = str(record.get("path") or "")
        if path:
            needles[path.rstrip("/").encode("utf-8")] = lease_id
    out: dict[str, list] = {}
    if not needles:
        return out
    owners = {str(r.get("owner") or "")[:8] for r in leases.values()}
    pattern = _needle_re(needles)
    for aid, jsonl, finished, _mtime in _transcripts(main, owners, now):
        for needle in _names(jsonl, pattern):
            out.setdefault(needles[needle], []).append((aid, finished, str(jsonl)))
    return out


def _made_at(record):
    stamp = str(record.get("created_at") or "")
    try:
        return calendar.timegm(time.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ"))
    except ValueError:
        return None


def queued_leases(main):
    """The lease ids any `enqueue` event of the land queue names: a lease its writer handed to `./run.sh worktree land --queue` has been written, whether its batch is pending, ran, or deferred it (#bebdfc5b). A line that is not JSON is skipped, and a queue that cannot be read names none, so the lease keeps its other evidence."""
    try:
        text = (pathlib.Path(main) / ".git" / LAND_QUEUE).read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        return set()
    out: set[str] = set()
    for line in text.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if isinstance(ev, dict) and ev.get("event") == "enqueue":
            out.update(str(i) for i in ev.get("ids") or () if i)
    return out


QUEUED_WHY = "queued in the land queue"


def status_of(main, lease_id, record, seen, now, queued=frozenset()):
    """(status, why) of one lease; `seen` is its rows from `writers`, `queued` the ids of `queued_leases`. An agent whose brief names the lease and has no finished mark outvotes the queue (a queued lease worked again through `Works-In-Lease`); the queue outvotes the start grace, since a writer briefed to cut its own lease never names its path in the brief (#bebdfc5b)."""
    if (_records_dir(main) / (lease_id + FINISHED_SUFFIX)).is_file():
        return FINISHED, "the harness's finished mark"
    live = [aid for aid, finished, _ in seen if not finished]
    if live:
        return WRITING, "agent %s has no finished mark" % live[0]
    if lease_id in queued:
        return FINISHED, QUEUED_WHY
    if seen:
        return FINISHED, "agent %s finished" % seen[0][0]
    made = _made_at(record)
    if made is not None and now - made < START_GRACE_S:
        return WRITING, "cut %ds ago, its writer may still be starting" % int(now - made)
    return IDLE, "no writer names it"


def recheck(main, rows, now=None):
    """{lease id: (status, why)} re-derived now for the snapshot `rows` ({id: row}) that read WRITING: the spawn guard's second look before it refuses. The snapshot is built only when a lease verb runs, so it lags an agent's finished mark; on 2026-12-08 the guard refused two spawns on lease d778be9d-1125 minutes after its writer's meta file held `"finished": true` (#56adf601). A row turns FINISHED only on positive evidence: the harness's finished mark, an `enqueue` event in the land queue naming it with no unfinished agent naming it (#bebdfc5b), or every agent whose brief names the lease path carrying its own finished mark now.
    With no path, no agent found, or an agent whose meta cannot be read (it counts as unfinished, `_transcripts`), the row keeps WRITING. One transcript scan serves every row."""
    now = time.time() if now is None else now
    out = {}
    pending = {}
    for lease_id, raw in rows.items():
        row = raw if isinstance(raw, dict) else {}
        kept = (WRITING, str(row.get("why") or "no finished mark"))
        if (_records_dir(main) / (lease_id + FINISHED_SUFFIX)).is_file():
            out[lease_id] = (FINISHED, "the harness's finished mark")
            continue
        path = str(row.get("path") or "")
        owner = str(row.get("owner") or "")
        if not path:
            try:
                record = json.loads(
                    (_records_dir(main) / (lease_id + ".json")).read_text(encoding="utf-8")
                )
                path = str(record.get("path") or "")
                owner = owner or str(record.get("owner") or "")
            except (OSError, ValueError, AttributeError):
                path = ""
        if not path:
            out[lease_id] = kept
            continue
        pending[lease_id] = ({"path": path, "owner": owner}, kept)
    seen = writers(main, {lid: rec for lid, (rec, _k) in pending.items()}, now) if pending else {}
    queued = queued_leases(main) if rows else set()
    for lease_id, kept in list(out.items()):
        if kept[0] == WRITING and lease_id in queued:
            out[lease_id] = (FINISHED, QUEUED_WHY)
    for lease_id, (_record, kept) in pending.items():
        got = seen.get(lease_id, [])
        live = [aid for aid, finished, _ in got if not finished]
        if live:
            out[lease_id] = (WRITING, "agent %s has no finished mark" % live[0])
        elif lease_id in queued:
            out[lease_id] = (FINISHED, QUEUED_WHY)
        elif got:
            out[lease_id] = (FINISHED, "agent %s finished" % got[0][0])
        else:
            out[lease_id] = kept
    return out


def build(root, now=None):
    """The snapshot document for the repository `root` sits in."""
    now = time.time() if now is None else now
    main = main_root(root)
    wl_worktrees = _stop("wl_worktrees")
    got = wl_worktrees.lease_commits(main)
    records = {lid: row["record"] for lid, row in got.items()}
    seen = writers(main, records, now)
    queued = queued_leases(main)
    leases = {}
    doubts = []
    for lease_id in sorted(got):
        row = got[lease_id]
        record = row["record"]
        if "doubt" in row:
            doubts.append("%s: %s" % (lease_id, row["doubt"]))
            continue
        repos = row.get("repos") or {}
        status, why = status_of(main, lease_id, record, seen.get(lease_id, []), now, queued)
        leases[lease_id] = {
            "owner": str(record.get("owner") or ""),
            "path": str(record.get("path") or ""),
            "created_at": str(record.get("created_at") or ""),
            "status": status,
            "why": why,
            "writer": next((aid for aid, _f, _j in seen.get(lease_id, [])), ""),
            "commits": sum(len(v) for v in (row.get("commits") or {}).values()),
            "changed": _changed(repos, row.get("commits") or {}),
            "dirty": _dirty(repos),
            "hold": read_hold(main, lease_id),
        }
    return {
        "version": VERSION,
        "written_at": now,
        "root": str(main),
        "leases": leases,
        "doubts": doubts,
    }


def write(root, now=None) -> pathlib.Path:
    """Build the snapshot and replace `<main>/.ci/cache/leases-snapshot.json` atomically. Returns the path."""
    doc = build(root, now)
    target = snapshot_path(doc["root"])
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name("%s.%d.tmp" % (target.name, os.getpid()))
    try:
        tmp.write_text(json.dumps(doc, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        os.replace(tmp, target)
    finally:
        with contextlib.suppress(OSError):
            tmp.unlink()
    return target


LOCK_SUFFIX = ".lock"
PENDING_SUFFIX = ".pending"


def write_coalesced(root, now=None):
    """`write`, one build at a time: a call that finds a build running leaves a `.pending` mark beside the snapshot and returns None (the running build then builds once more, so a lease change made after that build began is not lost); the call that holds the lock builds until no mark is left, and returns the path."""
    main = main_root(root)
    target = snapshot_path(main)
    target.parent.mkdir(parents=True, exist_ok=True)
    lock = target.with_name(target.name + LOCK_SUFFIX)
    pending = target.with_name(target.name + PENDING_SUFFIX)
    built = None
    while True:
        with open(lock, "a", encoding="utf-8") as handle:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                pending.touch()
                return built
            while True:
                pending.unlink(missing_ok=True)
                built = write(main, now)
                if not pending.exists():
                    break
        # A mark left between the last check and the unlock is picked up here.
        if not pending.exists():
            return built


def spawn_write(root) -> subprocess.Popen:
    """Start `write_coalesced` for the repository `root` sits in as a detached process and return it at once: the one line a verb adds after it changes a lease, since a build reads every lease (30 to 70 s on the live tree, 2026-12-04) and no verb waits on it, and a burst of spawns runs one build at a time. The main checkout is passed by path, since the module's own checkout may be a lease or another tree. Its output goes nowhere; a failed build leaves the previous snapshot, which the guard reads as stale after its window."""
    env = dict(os.environ, PYTHONPATH=str(paths.CI_DIR), GIT_OPTIONAL_LOCKS="0")
    main = main_root(root)
    return subprocess.Popen(
        [sys.executable, "-m", "rediacc_ci.dev.lease_snapshot", "write-coalesced", str(main)],
        cwd=str(main),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


def writer_prompt(main, lease_path, owner, now=None):
    """(agent id, first prompt) of the newest unfinished agent whose brief names `lease_path`, or ("", "")."""
    now = time.time() if now is None else now
    pattern = _needle_re([str(lease_path).rstrip("/").encode("utf-8")])
    for aid, jsonl, finished, _mtime in _transcripts(main, {owner}, now):
        if finished or not _names(jsonl, pattern):
            continue
        return aid, _stop("wl_leasehelp").first_prompt(jsonl)
    return "", ""


def owns_check(lease_path, message, now=None) -> str:
    """The refusal text for a lease commit whose writer was briefed `Owns: tbd` and whose `message` has no `Owns-Reported:` line, else ""."""
    if OWNS_REPORTED_RE.search(message or ""):
        return ""
    lease_path = pathlib.Path(os.path.realpath(lease_path))
    main = main_root(lease_path)
    record_file = _records_dir(main) / (lease_path.name + ".json")
    try:
        record = json.loads(record_file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return ""
    aid, prompt = writer_prompt(main, lease_path, str(record.get("owner") or "")[:8], now)
    found = OWNS_TBD_RE.search(prompt or "")
    if not found:
        return ""
    return OWNS_REPORTED_REFUSAL % (lease_path, found.group(1), aid)


def main(argv=None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    try:
        return _dispatch(argv)
    except GitTimeoutError as exc:
        sys.stderr.write("refused: %s\n" % exc)
        return 1


def _dispatch(argv) -> int:
    if argv[:1] == ["write"] and len(argv) <= 2:
        sys.stdout.write("%s\n" % write(argv[1] if len(argv) == 2 else paths.repo_root()))
        return 0
    if argv[:1] == ["write-coalesced"] and len(argv) <= 2:
        built = write_coalesced(argv[1] if len(argv) == 2 else paths.repo_root())
        sys.stdout.write("%s\n" % (built or "another build is running; a rebuild is queued"))
        return 0
    if len(argv) == 2 and argv[0] == "owns-check":
        refusal = owns_check(argv[1], sys.stdin.read())
        if refusal:
            sys.stderr.write(refusal)
            return 1
        return 0
    sys.stderr.write(
        "usage: PYTHONPATH=.ci python3 -m rediacc_ci.dev.lease_snapshot write|write-coalesced [<checkout>] | owns-check <lease tree>\n"
    )
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
