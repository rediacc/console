"""wl_loopspeed: the two loop-speed advisories of agent/plans/PLAN-fast-loop.md, Parts 3 and 4. Pure functions plus small read-only git reads; nothing here blocks anything.

PART 3, ONE PRE-PUSH PER PUSH. `receipt_behind(root)` counts the code commits between the pre-push receipt's head and HEAD. A commit whose every changed path is a record path (`.ci/policy/record-paths.json`: reviews, worklists, ledgers, and the plan files with their index, box table and ledgers) does not void a receipt, so it does not count. STATE.md is not a record path: a commit that touches it counts. The Stop hook says "the receipt is N code commits behind" only when a push is actually owed (unpushed commits exist), because a receipt built before a push is due is a receipt built too early.

The record policy is READ FROM HEAD, never the worktree, as the push guard reads it, and its three glob rules are mirrored from `block_unverified_push.py` (`record_glob_re`, `record_of`, `parse_record_policy`), which a hook module cannot import without loading the whole guard. `test_wl_loopspeed.py` pins the mirror equal to the guard on one corpus.

PART 4, DON'T PUSH INTO A RUNNING RUN. `ci_hold` reads the cached PR CI state the Stop hook already keeps (`wl_ci.cistate_path`, written by `wl_ci.ci_trouble`): no GitHub call is made here. The head's run is in progress and not red, and the branch holds commits origin lacks, so the advice is to hold them until the run settles; a red with a fix in hand pushes at once.

BACKUP PUSH (agent/plans/PLAN-turbo-local-first.md D4). Under `turbo_push: batch-end` a turbo batch's commits stay local until the batch completes, so they live only on this disk. `backup_push_due(root, hours)` reads the oldest commit in `origin/<branch>..HEAD` (`origin/main..HEAD` when the branch was never pushed) and answers when it is older than `hours` (QUEUE.md `backup_push_h`, 0 off): a plain `git push -u origin <branch>` with no PR triggers no CI run and bounds what a lost disk or a stopped session can cost.

All are advice. Nothing refuses a push and nothing here exits non-zero.
"""

import importlib
import json
import pathlib
import re
import subprocess
import time

import wl_common

RECEIPT_REL = ".ci/cache/prepush-receipt.json"


_RECORD_POLICY_REL: list[str] = []


def record_policy_rel():
    """`.ci/policy/record-paths.json` through rediacc_ci.policy_paths (check:ci-policy-inventory), resolved on first use and cached: wl_proc puts `.ci` on sys.path when it imports, the seam every Stop module already uses to reach rediacc_ci.

    LAZY, NOT AT IMPORT. A module-level call made `import wl_checks` fail wherever `.ci` is absent, and the Stop-hook tests that copy .claude/hooks/stop into a scratch tree (test_wl_lkg, test_wl_cadence 222j, test_wl_retro r16, test_stop_hook_edit_check) then saw the whole hook as broken. ImportError propagates to the one caller, which answers "unknown".
    """
    if not _RECORD_POLICY_REL:
        importlib.import_module("wl_proc")  # its import puts .ci on sys.path
        from rediacc_ci.policy_paths import policy_rel

        _RECORD_POLICY_REL.append(policy_rel("record-paths.json"))
    return _RECORD_POLICY_REL[0]


RECORD_POLICY_VERSION = 1
GIT_TIMEOUT_S = 20


def _git(root, *args):
    """stdout of one read-only git command in `root`, or None on any failure (a spawn failure or timeout is named once on stderr). A query wl_core.git_cacheable admits is answered from the HEAD-keyed cache."""
    import wl_core

    if wl_core.git_cacheable(args):
        got = wl_core.git_run(root, args, timeout=GIT_TIMEOUT_S)
        return wl_core.git_text(got[1]) if got is not None and got[0] == 0 else None
    try:
        proc = subprocess.run(
            ["git", "-C", str(root), *args],
            capture_output=True,
            text=True,
            check=False,
            timeout=GIT_TIMEOUT_S,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        wl_common.name_failure("wl_loopspeed._git", exc, args[0] if args else "")
        return None
    return proc.stdout if proc.returncode == 0 else None


def record_glob_re(glob):
    """`glob` as an anchored regex over a repo-relative path: `**` spans directories, `*` and `?` do not (the guard's own rules)."""
    out = []
    i = 0
    while i < len(glob):
        if glob.startswith("**/", i):
            out.append("(?:.*/)?")
            i += 3
        elif glob.startswith("**", i):
            out.append(".*")
            i += 2
        elif glob[i] == "*":
            out.append("[^/]*")
            i += 1
        elif glob[i] == "?":
            out.append("[^/]")
            i += 1
        else:
            out.append(re.escape(glob[i]))
            i += 1
    return re.compile("^%s$" % "".join(out))


def record_of(path, records):
    """The record entry whose glob covers `path` and none of whose `except` globs does, else None."""
    for rec in records:
        if not record_glob_re(rec["glob"]).match(path):
            continue
        if any(record_glob_re(x).match(path) for x in rec["except"]):
            continue
        return rec
    return None


def parse_record_policy(doc):
    """record-paths.json -> ([{glob, except}], error or None). A malformed policy judges nothing, so it is an error, never an empty set."""
    if not isinstance(doc, dict) or doc.get("version") != RECORD_POLICY_VERSION:
        return [], "not version %d" % RECORD_POLICY_VERSION
    raw = doc.get("records")
    if not isinstance(raw, list) or not raw:
        return [], "no records list"
    records = []
    for rec in raw:
        glob = rec.get("glob") if isinstance(rec, dict) else None
        excepted = rec.get("except", []) if isinstance(rec, dict) else None
        if (
            not isinstance(glob, str)
            or not glob
            or not isinstance(excepted, list)
            or not all(isinstance(x, str) and x for x in excepted)
        ):
            return [], "a record needs a glob and an except list"
        records.append({"glob": glob, "except": excepted})
    return records, None


def _records_at_head(root):
    try:
        rel = record_policy_rel()
    except ImportError:
        return None
    text = _git(root, "show", "HEAD:%s" % rel)
    if text is None:
        return None
    try:
        records, error = parse_record_policy(json.loads(text))
    except ValueError:
        return None
    return None if error else records


def current_branch(root):
    out = _git(root, "rev-parse", "--abbrev-ref", "HEAD")
    name = (out or "").strip()
    return "" if name in ("", "HEAD") else name


def unpushed(root, branch=None):
    """Commits on HEAD that origin/<branch> lacks, or None when that cannot be read (no branch, no remote ref)."""
    branch = branch or current_branch(root)
    if not branch:
        return None
    out = _git(root, "rev-list", "--count", "origin/%s..HEAD" % branch)
    return int(out) if out and out.strip().isdigit() else None


def receipt_behind(root):
    """(n, receipt head short) when the pre-push receipt is `n` >= 1 code commits behind HEAD AND commits are unpushed, else None.

    A missing or unreadable receipt, an unknown head, an unreadable record policy and a branch with nothing to push are all None: a number is stated only when every part of it was read.
    """
    try:
        receipt = json.loads((pathlib.Path(root) / RECEIPT_REL).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        wl_common.name_failure("wl_loopspeed.receipt_behind", exc, RECEIPT_REL)
        return None
    head = receipt.get("head") if isinstance(receipt, dict) else None
    if not isinstance(head, str) or not re.fullmatch(r"[0-9a-f]{40,64}", head):
        return None
    records = _records_at_head(root)
    if records is None:
        return None
    ahead = unpushed(root)
    if not ahead:
        return None
    log = _git(root, "log", "--name-only", "--format=%x00%H", "%s..HEAD" % head)
    if log is None:
        return None
    behind = 0
    for chunk in log.split("\0")[1:]:
        names = [n for n in chunk.split("\n")[1:] if n]
        if any(record_of(n, records) is None for n in names):
            behind += 1
    return (behind, head[:8]) if behind else None


def ci_hold(root, worklist, session_id):
    """(head short, n) when the cached PR run is in progress and not red AND `n` >= 1 commits are unpushed, else None.

    The cache is `wl_ci.cistate_path`'s file: its `sha` is the pushed head, its `info` the rollup `ci_trouble` classified. Only a `running` verdict with no failing job counts: green, red, cancelled and an unreadable cache all say nothing.
    """
    state = pending_run(worklist, session_id)
    if state is None:
        return None
    ahead = unpushed(root)
    if not ahead:
        return None
    return state, ahead


#: How old the cached PR CI read may be before the hold note ignores it. The Stop hook rewrites the cache every stop; with the hook off (or a long quiet stretch) it goes stale, and on 2026-10-06 a push note read "Console CI in progress on 3f9e33bb" for a run that had finished red hours earlier.
CI_CACHE_MAX_AGE_S = 20 * 60


def pending_run(worklist, session_id, now=None):
    """The cached head's short sha when its run is in progress and not red, and the read is younger than CI_CACHE_MAX_AGE_S; else None. No git and no network."""
    import wl_ci

    try:
        cache_path = wl_ci.cistate_path(worklist, session_id)
        cache = json.loads(cache_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as exc:
        wl_common.name_failure("wl_loopspeed.pending_run", exc, "ci-state")
        return None
    if not isinstance(cache, dict) or cache.get("state") != "ok":
        return None
    at = cache.get("at")
    now = time.time() if now is None else now
    if not isinstance(at, (int, float)) or now - at > CI_CACHE_MAX_AGE_S:
        return None
    info, sha = cache.get("info"), cache.get("sha")
    if not isinstance(info, dict) or not isinstance(sha, str):
        return None
    _live, hard, soft = wl_ci.ci_classify(info)
    if hard or soft or wl_ci.ci_gate(info).get("verdict") != "running":
        return None
    return sha[:8]


def oldest_unpushed(root, branch=None):
    """(oldest committer epoch, count, base ref) of the commits on HEAD that `origin/<branch>` lacks, or that `origin/main` lacks when the branch was never pushed; None when there are none or nothing could be read."""
    branch = branch or current_branch(root)
    if not branch:
        return None
    base = "origin/%s" % branch
    if _git(root, "rev-parse", "--verify", "-q", "refs/remotes/%s" % base) is None:
        base = "origin/main"
        if _git(root, "rev-parse", "--verify", "-q", "refs/remotes/%s" % base) is None:
            return None
    out = _git(root, "log", "--format=%ct", "%s..HEAD" % base)
    stamps = [int(x) for x in (out or "").split() if x.isdigit()]
    if not stamps:
        return None
    return min(stamps), len(stamps), base


def backup_push_due(root, hours, branch=None, now=None):
    """{"n", "branch", "age", "hours"} when the oldest unpushed commit is at least `hours` old, else None (and always None for `hours` <= 0, the off switch). `age` is in hours."""
    if not hours or int(hours) <= 0:
        return None
    branch = branch or current_branch(root)
    got = oldest_unpushed(root, branch)
    if got is None:
        return None
    oldest, n, _base = got
    age = ((time.time() if now is None else now) - oldest) / 3600.0
    if age < int(hours):
        return None
    return {"n": n, "branch": branch, "age": age, "hours": int(hours)}
