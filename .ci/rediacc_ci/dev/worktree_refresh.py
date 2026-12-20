"""`./run.sh worktree refresh <id>`: move a lease onto the live tip (PLAN-landing-all D4).

A lease with no commits moves to the tip, each submodule tree to its new gitlink. A lease with commits is rebased onto it, submodules first, and a conflict aborts every tree back to the head it had, naming the paths. The pin moves by compare-and-swap and the record keeps `refreshed_from`, with the heads each refresh replaced listed under `refresh_replaced`, which gc reads to tell them from any other commit the tree's reflog holds.

`--resolve` is the form for a lease a batch land deferred: a conflict leaves the rebase stopped inside the lease tree instead of aborting it, and the record keeps `refresh_stopped` (the heads every tree had and the tips the refresh was moving to). The paths are settled and staged in that tree (a staged edit to a companion file joins the continued commit and is named by a `settles:` line; an unstaged or untracked path is refused), and the same command run again continues the rebase (a lease writer may not run `git rebase` itself) and finishes the refresh onto the recorded tips. A `--resolve` refresh that replayed a commit with another patch-id or subject than it had (settled by hand) writes `<git-common-dir>/rediacc-land-resolved/<lease>.json` with the old and new shas; a new commit nothing pairs with is recorded too, and only a commit the rebase dropped as empty records `new` null. No refresh removes that file: a later one moves each recorded sha it replays again onto its replay and otherwise leaves it as it is, and only a review, read by `land --queue`, retires the demand (worklist #d02994f7). `--abort` drops a stopped refresh and puts every tree back. A plain refresh of a stopped lease is refused and names both.
"""

from __future__ import annotations

import datetime
import json
import os
import pathlib
import subprocess
import sys
import time
from typing import Any

from rediacc_ci import log, paths
from rediacc_ci.dev import git_bounded, land_phase, land_preflight, lease_dirty, lease_slim
from rediacc_ci.dev import worktree_land_run as land_run
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike

REFRESH_HELP = """\
Usage: ./run.sh worktree refresh <id> [--resolve|--abort]

Run from the main checkout. Moves the lease <id> onto the live tip: a lease
with no commits is checked out at the tip and its submodule trees at the new
gitlinks; a lease with commits is rebased onto them, submodules first, and a
conflict leaves every tree byte-identical and names the paths. The pin moves by
compare-and-swap and the record keeps refreshed_from and refresh_replaced, so gc
collects the lease once its rebased commits land. Refused for a dirty lease,
for a lease whose own landing is running its check, and inside a lease tree. While a land that carries the lease holds rediacc-land.lock the refresh
queues for it (REDIACC_LAND_LOCK_WAIT seconds, 900 by default), prints a
`waiting:` line, and is refused only when the wait runs out; a lock whose pid
is gone or is no running land holds nothing, and a land that carries other
leases holds nothing for this one, so a lease refreshes while the queue drains.
A refresh that leaves any tree off the tip exits 1 with every tree put back.

  --resolve  a conflict leaves the rebase stopped inside the lease tree, with
             the paths named. Settle them there, `git add` them, and run the
             same command again: it continues the rebase and finishes the
             refresh onto the tips it stopped on. The form for a lease that
             `worktree land --batch` named deferred.
  --abort    drop a stopped refresh: every tree goes back to the head it had.

A plain refresh of a lease whose refresh is stopped is refused.
"""

USAGE = "Usage: ./run.sh worktree refresh <id> [--resolve|--abort]"
RESOLVE = "--resolve"
ABORT = "--abort"
# The record key of a refresh `--resolve` left stopped: `heads` ({key: the head each tree had}), `targets` ([[key, old base, new tip]], submodules first) and `tip` (the live tip it was moving to).
STOPPED = "refresh_stopped"
LAND_LOCK = "rediacc-land.lock"
# The wait a land itself honours (`worktree_land_run.LAND_WAIT`), read when the refresh runs. A refresh refused at once under a batch's picks was retried by hand 18 times in 9 minutes (refresh-ab.log, 2026-12-04).
LAND_WAIT_ENV = "REDIACC_LAND_LOCK_WAIT"
LAND_WAIT_DEFAULT = 900.0
LAND_POLL = 0.5
SLEEP = time.sleep
# The re-seed a refresh runs for a slimmed lease; None is the real `lease-seed.ts --deps`, and a test sets a stand-in.
RESEED = None
# A REFRESH THAT MOVES `packages/shared/src` LEAVES THE LEASE'S SHARED DIST STALE (2026-12-15). The seed builds or copies `packages/shared/dist` once, at the cut; a refresh moved the source under it and built nothing, so the floor's argv-acceptance and mcp-registry checks failed on a stale contract hash in two leases until `npm run build:packages` was run by hand. So a refresh whose console tree changed any path under SHARED_SRC runs REBUILD_ARGV in the lease (the shared package and its one dependant, as the root `build:packages` script names them), and a failed build fails the refresh. REBUILD is the stand-in a test sets; None runs REBUILD_ARGV.
SHARED_SRC = "packages/shared/src"
REBUILD_ARGV = ("npm", "run", "build:packages")
REBUILD_TIMEOUT_S = 900
REBUILD = None


class RefreshStoppedError(lease.LeaseRefusedError):
    """The refresh is left stopped inside the lease tree for its conflict to be settled; no tree is rolled back."""


RESOLVED_DIR = "rediacc-land-resolved"


def _patch_id(tree, sha):
    """The stable patch-id of commit `sha` in `tree`; raises `RuntimeError` when git cannot say."""
    shown = spike.git(tree, "diff-tree", "-p", "--no-commit-id", "--root", sha)
    if shown.returncode != 0:
        message = "git diff-tree failed in %s for %s: %s" % (tree, sha, shown.stderr.strip())
        raise RuntimeError(message)
    run = git_bounded.run(
        ["git", "-C", str(tree), "patch-id", "--stable"],
        input=shown.stdout,
        capture_output=True,
        text=True,
    )
    if run.returncode != 0:
        message = "git patch-id failed in %s for %s: %s" % (tree, sha, run.stderr.strip())
        raise RuntimeError(message)
    return run.stdout.split()[0] if run.stdout.strip() else ""


def _identity(tree, sha, subject=True):
    """The author time and email a rebase keeps, with the subject when `subject`, which pair a commit with its replay."""
    form = "%at %ae %s" if subject else "%at %ae"
    return spike.must(tree, "log", "-1", "--format=" + form, sha)


def _pair(tree, olds, news):
    """Pair each commit of `olds` with its replay among `news`, both in rebase order. Returns `([(old, new|None, kept)], unpaired news)`, `kept` True when author time, email and subject are unchanged. A subject rewritten by hand still keeps the author time and email, and the commits neither pass pairs are paired in the order the rebase replayed them; an old commit left over was dropped, and a new one left over has no old commit to name."""
    pairs = {}
    left = list(news)
    for subject in (True, False):
        fresh: dict[Any, Any] = {}
        for sha in left:
            fresh.setdefault(_identity(tree, sha, subject), []).append(sha)
        for sha in olds:
            if sha in pairs:
                continue
            candidates = fresh.get(_identity(tree, sha, subject))
            if candidates:
                replayed = candidates.pop(0)
                pairs[sha] = (replayed, subject)
                left.remove(replayed)
    rest = [sha for sha in olds if sha not in pairs]
    for sha, replayed in zip(rest, list(left), strict=False):
        pairs[sha] = (replayed, False)
        left.remove(replayed)
    return [(sha, *pairs.get(sha, (None, False))) for sha in olds], left


def _replays(targets, heads):
    """`(pairs, unpaired)` of the trees the rebase replayed: `pairs` is `[{"old", "new", "changed"}]` for every commit a tree had, `new` None for one the rebase dropped (settled to nothing), `changed` True unless it was replayed with its author time, email, subject and patch-id; `unpaired` lists the new commits no old commit pairs with. A git that cannot list the commits raises `RuntimeError`: an empty answer read as "nothing changed" would lose the record of a hand resolution."""
    pairs = []
    unpaired = []
    for key, tree, _store, old, new in targets:
        before = heads.get(key)
        if not before:
            continue
        olds = spike.must(tree, "rev-list", "--reverse", "%s..%s" % (old, before)).split()
        news = spike.must(tree, "rev-list", "--reverse", "%s..HEAD" % new).split()
        found, extra = _pair(tree, olds, news)
        for sha, replayed, kept in found:
            changed = (
                replayed is None or not kept or _patch_id(tree, sha) != _patch_id(tree, replayed)
            )
            pairs.append({"old": sha, "new": replayed, "changed": changed})
        unpaired += extra
    return pairs, unpaired


def _changed_commits(pairs, unpaired):
    """`[{"old": sha, "new": sha|None}]` for each commit a rebase replayed with another patch-id or subject than it had (one resolved by hand), `new` None for one it dropped. A new commit no old one pairs with is changed too (fail closed): its row names it as both `old` and `new` and carries `"unpaired": true`, so the land queue still asks for its review."""
    rows = [{"old": p["old"], "new": p["new"]} for p in pairs if p["changed"]]
    return rows + [{"old": sha, "new": sha, "unpaired": True} for sha in unpaired]


def _hand_resolved(pairs, unpaired, by_hand, by_rule):
    """The changed rows of a `--resolve` run that went on after a stop; a commit a resolver rule settled is no hand edit, and a refresh with no stop has none."""
    if not by_hand:
        return []
    return [row for row in _changed_commits(pairs, unpaired) if row["old"] not in by_rule]


def _resolved_file(root, lease_id):
    return land_phase.common_dir(root) / RESOLVED_DIR / ("%s.json" % lease_id)


def _record_resolved(root, lease_id, changed, replayed):
    """Write `<git-common-dir>/rediacc-land-resolved/<lease>.json` for a refresh that changed commits by hand. An existing record is never removed here: only a review, read by the land queue, retires its demand. Each of its rows whose `new` commit this refresh replayed again (`replayed`, old sha to new sha or None) names the replay, the commit that will land, and the rows of `changed` it does not hold yet join it. A record left as it was is not rewritten. A record that cannot be read raises `ValueError`, so it is never overwritten with fewer rows."""
    path = _resolved_file(root, lease_id)
    rows: list[Any] = []
    if path.is_file():
        doc = json.loads(path.read_text(encoding="utf-8"))
        read = doc.get("changed") if isinstance(doc, dict) else None
        if not isinstance(read, list) or not all(isinstance(row, dict) for row in read):
            message = "%s holds no `changed` list of rows" % path
            raise ValueError(message)
        rows = read
    kept = [
        dict(row, new=replayed[row["new"]]) if row.get("new") in replayed else row for row in rows
    ]
    held = {row["new"] for row in kept if row.get("new")}
    kept += [row for row in changed if not row["new"] or row["new"] not in held]
    if kept == rows:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = {"lease": lease_id, "at": stamp, "changed": kept}
    path.write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")


def _settle_by_table(root, key, tree):
    """Settle the conflicts of the rebase stopped in `tree` through the land resolver table, the way a landing's picks are (`land_run.resolve_pick`), and continue the rebase after each commit. Returns `(old shas settled by a rule, lines naming what no rule settled)`; the lines are empty when the rebase finished."""
    ctx = land_run.Context(live=root)
    runner = land_run.Runner(_say)
    settled: list[Any] = []
    while _rebasing(tree) and _conflicts(tree):
        sha = spike.out(tree, "rev-parse", "-q", "--verify", "REBASE_HEAD")
        lines: list[Any] = []
        result = land_run.resolve_pick(tree, key, runner, ctx, lines.append)
        if not result:
            return settled, lines or ["%s: the resolver table could not settle the conflict" % key]
        settled.append(sha)
        run = spike.git(tree, "rebase", "--continue", env={"GIT_EDITOR": "true"})
        if run.returncode != 0 and not _conflicts(tree):
            first = ((run.stderr or run.stdout).strip().splitlines() or ["rc=%d" % run.returncode])[
                0
            ]
            return settled, [
                "%s: the rebase could not go on after the rule settled %s: %s"
                % (key, sha[:12], first)
            ]
    if _rebasing(tree):
        return settled, ["%s: the rebase is still stopped" % key]
    return settled, []


def _holds_lease(lock, lease_id):
    """True when `lock` names a land that can still be the one that wrote it (`land_preflight.land_holder_alive`: it answers `kill -0` and its command line is one of the verbs that take the land lock: land, sync or lease) AND that land may carry `lease_id`: its label names the lease (`land_phase.lease_ids`: `<id>` or `batch:<id>,...`), or names no lease at all. A lock that cannot be read is held, since the holder cannot be shown gone.

    A refresh writes only the lease's own trees, its pin and its record; it reads the live tip as a snapshot and never writes the main checkout. So a land that does not carry the lease holds nothing for it (worklist #6db4975c: the drainer held the lock batch after batch and every refresh waited 900 s and was refused). A land that carries it picks its commits, and the lease is not moved under it."""
    try:
        text = lock.read_text(encoding="utf-8").split(None, 1)
    except FileNotFoundError:
        return False
    except (OSError, ValueError):
        return True
    if not text or not text[0].isdigit():
        return True
    if not land_preflight.land_holder_alive(int(text[0])):
        return False
    named = land_phase.lease_ids(text[1].strip()) if len(text) > 1 else []
    return not named or lease_id in named


def _land_wait() -> float:
    try:
        return max(0.0, float(os.environ.get(LAND_WAIT_ENV, "")))
    except ValueError:
        return LAND_WAIT_DEFAULT


def _wait_for_land(lock, lease_id, wait, say):
    """Queue behind the land holding `lock` for up to `wait` seconds while it carries `lease_id` (`_holds_lease`): "" once no live land carrying the lease holds it, else why the refresh is refused. The wait is said once through `say`, as a land's own `waiting:` line."""
    deadline = time.monotonic() + wait
    said = False
    while _holds_lease(lock, lease_id):
        if time.monotonic() >= deadline:
            after = " after %d s in the queue" % wait if said else ""
            return "another land holds %s%s, so the lease is not moved under it" % (lock, after)
        if not said:
            say(
                "waiting: another land holds %s; the refresh of %s is queued for up to %d s"
                % (lock, lease_id, wait)
            )
            said = True
        SLEEP(LAND_POLL)
    return ""


def _say(line):
    print(line, file=sys.stderr, flush=True)


def _row_path(row):
    """The path a `git status --porcelain=v2` row names: the rest of an untracked row, the last field of an ordinary or unmerged one, and for a rename or copy row (`2 XY sub mH mI mW hH hI R<score> <path>\t<origPath>`) the new path, without the score field and the original path."""
    if row.startswith("? "):
        return row[2:]
    fields = row.split(" ", 8)
    if fields[0] == "2" and len(fields) == 9:
        return fields[8].split("\t")[0].split(" ", 1)[-1]
    return fields[-1]


def _drop_waived(lease_id, key, tree, rows):
    """Put each waived row's path back to the lease HEAD (an untracked or newly added path is removed), naming it in one `waived:` line. A waived path holds the content the live tip holds at that path (`lease_dirty.unwaived` with `history=False`), so the rebase onto the tip carries it and nothing is lost; content equal only to an older version of the path is kept and refuses the refresh, since the tip carries its own version and dropping the edit would lose it (`worktree refresh d778be9d-1148`, 2026-12-08); left in place, a modified or untracked path would stop the rebase."""
    for row in rows:
        rel = _row_path(row)
        shown = rel if key == lease.CONSOLE else "%s/%s" % (key, rel)
        _say("waived: %s %s (content equals the live branch)" % (lease_id, shown))
        if row.startswith("? "):
            (tree / rel).unlink()
            continue
        if row.split(" ", 2)[1][0] == "A":
            spike.must(tree, "rm", "-q", "-f", "--cached", "--", ":(literal)%s" % rel)
            (tree / rel).unlink(missing_ok=True)
        else:
            spike.must(
                tree,
                "restore",
                "--source=HEAD",
                "--staged",
                "--worktree",
                "--",
                ":(literal)%s" % rel,
            )


def _set_aside(lease_id, key, tree, store, new, rows):
    """Move each untracked hook record the rebase target tracks into `<git dir>/refresh-stale/<path>`, naming it in one `moved:` line. Git refuses to overwrite an untracked file the target holds, and the tracked copy is the one that counts; the lease copy is kept, never deleted: a path already set aside by an earlier refresh keeps its copy, and the new one lands beside it as `<path>.1`, `<path>.2`, and so on."""
    git_dir = pathlib.Path(spike.must(tree, "rev-parse", "--absolute-git-dir"))
    for row in rows:
        rel = _row_path(row)
        if spike.git(store, "cat-file", "-e", "%s:%s" % (new, rel)).returncode != 0:
            continue
        target = git_dir / "refresh-stale" / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        first = target
        count = 0
        while target.exists():
            count += 1
            target = first.with_name("%s.%d" % (first.name, count))
        (tree / rel).replace(target)
        shown = rel if key == lease.CONSOLE else "%s/%s" % (key, rel)
        _say("moved: %s %s (the live branch tracks it; kept at %s)" % (lease_id, shown, target))


def _targets(root, record, held):
    """`[(key, tree dir, store dir, old base, new sha)]`, submodules first, the console last. A submodule the lease's base does not name was registered on the live branch after the cut, so the lease holds no commit in it: it is no target, the console rebase carries its gitlink at the tip's sha, and its directory stays uninitialized (land queue entries 895 and 904, 2026-12-08: leases cut before private/ai-lab were refused as repair candidates). A submodule the base names still needs its tree."""
    tree = pathlib.Path(record["path"])
    base = record.get("base") or {}
    found = []
    for sub, sha in held:
        if sub not in base:
            continue
        store = lease._store_of(root, sub)
        if store is None or not (tree / sub).exists():
            message = "the lease holds no tree for %s, so it cannot be refreshed" % sub
            raise lease.LeaseRefusedError(message)
        found.append((sub, tree / sub, store, base[sub], sha))
    new_tip = lease.tree_tip(root, lease._cut_tree(record))
    found.append((lease.CONSOLE, tree, root / ".git", base[lease.CONSOLE], new_tip))
    return found, new_tip


def _conflicts(tree):
    return spike.out(tree, "diff", "--name-only", "--diff-filter=U").splitlines()


def _move_pin(store, lease_id, new, old):
    """Compare-and-swap of refs/worktrees/<id>: an empty `old` asks that the ref be absent."""
    ref = spike.PIN_SPACE + lease_id
    spike.must(store, "update-ref", ref, new, old)


def _unmove_pins(lease_id, moved):
    """Put the pins in `moved` (`(store, previous value or "", value set)`) back, newest first: a pin that existed returns to its previous value, one this refresh created is deleted. Returns one line per pin that could not be put back."""
    ref = spike.PIN_SPACE + lease_id
    stuck = []
    for store, was, head in reversed(moved):
        try:
            if was:
                spike.must(store, "update-ref", ref, was, head)
            else:
                spike.must(store, "update-ref", "-d", ref, head)
        except RuntimeError as exc:
            stuck.append("%s in %s: %s" % (ref, store, exc))
    return stuck


def _rebasing(tree):
    """True when a rebase is in progress in `tree`. A git that cannot name the path reads as none, and the step that follows then fails by name."""
    for name in ("rebase-merge", "rebase-apply"):
        path = spike.out(tree, "rev-parse", "--path-format=absolute", "--git-path", name)
        if path and pathlib.Path(path).is_dir():
            return True
    return False


def _changed_path(row):
    """The path of an ordinary changed entry (`1 XY sub mH mI mW hH hI path`) of `git status --porcelain=v2`, or "" for any other row."""
    fields = row.split(" ", 8)
    return fields[8] if fields[0] == "1" and len(fields) == 9 else ""


def _strays(tree, ignore=(), extras=None):
    """The status rows of a tree stopped mid-rebase that are no part of the settlement: an untracked file, a skip-worktree or assume-unchanged flag, an unstaged edit, and a staged path the stopped commit (`REBASE_HEAD`) does not touch. When `extras` is a list (the `--resolve` form), that last kind is a companion edit of the settlement instead: its path is appended to `extras` and it joins the commit being continued, while `--abort` leaves `extras` None and keeps it a stray, since it would discard it. Unmerged paths and the staged settlement of the stopped commit's own files are the work the rebase goes on with, and `ignore` names the paths (a submodule the console lists as changed) that are no edit of the lease. None when git could not say."""
    rows = lease._dirty_rows(tree)
    if rows is None:
        return None
    touched = spike.git(tree, "diff-tree", "--no-commit-id", "--name-only", "-r", "REBASE_HEAD")
    owned = set(touched.stdout.split()) if touched.returncode == 0 else None
    found = []
    for row in rows:
        fields = row.split(" ", 8)
        kind = fields[0]
        if kind == "u" or (kind == "1" and len(fields) == 9 and fields[8] in ignore):
            continue
        if kind in ("1", "2"):
            status = fields[1]
            path = _row_path(row)
            if status[1] == "." and (owned is None or path in owned):
                continue
            if status[1] == "." and extras is not None:
                extras.append(path)
                continue
        found.append(row)
    return found


def _stored_targets(root, record, lease_id):
    """`_targets` of a stopped refresh, read from its record so the second run finishes onto the tips the first one stopped on, wherever the live branch went since."""
    stopped = record[STOPPED]
    tree = pathlib.Path(record["path"])
    found = []
    try:
        for key, old, new in stopped["targets"]:
            store = root / ".git" if key == lease.CONSOLE else lease._store_of(root, key)
            here = tree if key == lease.CONSOLE else tree / key
            if store is None or not here.exists():
                message = (
                    "the lease holds no tree for %s, so its stopped refresh cannot go on; `./run.sh worktree refresh %s %s` is refused the same way, so the tree is restored by hand"
                    % (key, lease_id, ABORT)
                )
                raise lease.LeaseRefusedError(message)
            found.append((key, here, store, old, new))
        heads = {key: stopped["heads"][key] for key, *_ in found}
        return found, stopped["tip"], heads
    except (KeyError, TypeError, ValueError) as exc:
        message = "the %s entry in the record of lease %s cannot be read (%r)" % (
            STOPPED,
            lease_id,
            exc,
        )
        raise lease.LeaseRefusedError(message) from exc


def _restore(targets, heads, record=None):
    """Every tree back at the head `heads` names: a rebase left in progress is aborted, then a tree whose HEAD still differs is reset to it. A git failure raises RuntimeError naming the step.

    A finished rebase that a later step rolled back leaves its new tip in the reflog. With `record`, that tip is entered under `REFRESH_REPLACED` (and counted in `REFRESH_SEEN`) before the reset, the way a refresh that kept going enters the head it replaced, so gc reads it as a head the refresh dropped and not as an unlanded commit (defect #5e9b218a: leases 990 and 991 were kept for a rolled-back tip 488eace0 whose change had landed under another sha). The caller writes the record."""
    for key, tree, *_ in targets:
        if _rebasing(tree):
            spike.must(tree, "rebase", "--abort")
        head = spike.must(tree, "rev-parse", "HEAD")
        if head != heads[key]:
            spike.must(tree, "reset", "-q", "--hard", heads[key])
            if record is not None:
                _note_replaced(record, key, tree, head)


def _note_replaced(record, key, tree, sha):
    """Enter `sha` as a head the refresh replaced in repo `key`, with how often the reflog names it now (`lease.refresh_replaced` reads both)."""
    replaced = record.setdefault(lease.REFRESH_REPLACED, {})
    seen = record.setdefault(lease.REFRESH_SEEN, {})
    if sha not in replaced.get(key, []):
        replaced[key] = [*replaced.get(key, []), sha]
    logged = spike.out(tree, "log", "-g", "--format=%H", "HEAD")
    if logged is not None:
        seen.setdefault(key, {})[sha] = logged.split().count(sha)


def _how_to_go_on(lease_id, tree):
    return (
        "settle them in %s and `git add` them, then run `./run.sh worktree refresh %s %s` again to go on, or `./run.sh worktree refresh %s %s` to put every tree back"
        % (tree, lease_id, RESOLVE, lease_id, ABORT)
    )


_MARKER_STARTS = ("<<<<<<< ", "||||||| ", ">>>>>>> ")


def _is_marker(text):
    """A conflict marker line: `<<<<<<< `, `||||||| ` or `>>>>>>> ` at the start, or `=======` and nothing else."""
    return text.startswith(_MARKER_STARTS) or text.rstrip("\r") == "======="


def _marker_lines(tree):
    """`path:line` for each conflict marker line the staged settlement adds (read from the index diff, so a marker line a file already carried is no finding)."""
    diff = spike.git(tree, "diff", "--cached", "--no-color", "--no-ext-diff", "-U0", "--no-renames")
    if diff.returncode != 0:
        # A failed diff has an empty stdout, which would read as "no marker lines" and let `rebase --continue` commit one.
        raise RefreshStoppedError(
            "`git diff --cached` in %s exited %d, so the staged settlement could not be checked for conflict marker lines: %s"
            % (tree, diff.returncode, (diff.stderr or "").strip())
        )
    found = []
    path, number = "", 0
    for line in diff.stdout.splitlines():
        if line.startswith("+++ "):
            path = line[4:].removeprefix("b/")
        elif line.startswith("@@"):
            number = int(line.split("+", 1)[1].split(" ", 1)[0].split(",")[0]) - 1
        elif line.startswith("+"):
            number += 1
            if _is_marker(line[1:]):
                found.append("%s:%d" % (path, number))
    return found


def _continue(lease_id, key, tree):
    """Go on with the rebase stopped in `tree`. Returns when it finished; raises `RefreshStoppedError` when it is still stopped: on paths not settled yet, on the next commit's conflict, or on a continue git refused."""
    left = _conflicts(tree)
    if left:
        message = "the stopped rebase of %s still holds unsettled paths: %s; %s" % (
            key,
            ", ".join(left),
            _how_to_go_on(lease_id, tree),
        )
        raise RefreshStoppedError(message)
    marked = _marker_lines(tree)
    if marked:
        message = "the staged settlement of %s still holds conflict marker lines: %s; %s" % (
            key,
            ", ".join(marked),
            _how_to_go_on(lease_id, tree),
        )
        raise RefreshStoppedError(message)
    run = spike.git(tree, "rebase", "--continue", env={"GIT_EDITOR": "true"})
    if run.returncode == 0:
        return
    left = _conflicts(tree)
    if left and _rebasing(tree):
        message = "the rebase of %s went on and is stopped at the next conflict in: %s; %s" % (
            key,
            ", ".join(left),
            _how_to_go_on(lease_id, tree),
        )
        raise RefreshStoppedError(message)
    first = ((run.stderr or run.stdout).strip().splitlines() or ["rc=%d" % run.returncode])[0]
    message = (
        "the stopped rebase of %s could not go on: %s; %s holds it %s, and `./run.sh worktree refresh %s %s` puts every tree back"
        % (
            key,
            first,
            tree,
            "still stopped" if _rebasing(tree) else "no longer in progress",
            lease_id,
            ABORT,
        )
    )
    raise RefreshStoppedError(message)


def _abort(root, record, lease_id):
    """`--abort`: drop the stopped refresh of `lease_id` and put every tree back at the head it had."""
    if STOPPED not in record:
        message = "lease %s has no stopped refresh to abort, so nothing is moved" % lease_id
        raise lease.LeaseRefusedError(message)
    targets, _tip, heads = _stored_targets(root, record, lease_id)
    for key, tree, *_ in targets:
        if _rebasing(tree):
            strays = _strays(tree, {k for k, *_ in targets})
            if strays is None or strays:
                message = (
                    "lease %s holds edits beside its stopped rebase in %s (%s), so `--abort` would discard them; commit or remove them first"
                    % (
                        lease_id,
                        key,
                        "; ".join(strays[:3]) if strays else "git could not say",
                    )
                )
                raise lease.LeaseRefusedError(message)
    _restore(targets, heads, record)
    del record[STOPPED]
    lease._write_record(root, record)
    return [
        "aborted the stopped refresh of %s; %d tree(s) are back at the head they had"
        % (lease_id, len(targets))
    ]


def refresh(root, lease_id, mode=""):
    """Refresh lease `lease_id`; return the lines to print. Raises `LeaseRefusedError`, with every tree as it was, when it cannot.

    `mode` is "", `RESOLVE` or `ABORT`. With `RESOLVE` a conflict raises `RefreshStoppedError` instead: the rebase stays stopped in the lease tree, the trees already moved stay moved, and the record keeps `STOPPED`, which a second `RESOLVE` run reads to continue the rebase and finish onto the same tips. Any other failure of a `RESOLVE` run puts every tree back as the plain form does and drops `STOPPED`. `ABORT` drops a stopped refresh."""
    if mode not in ("", RESOLVE, ABORT):
        message = "refresh knows no mode %r" % mode
        raise lease.LeaseRefusedError(message)
    root = lease._main_checkout(root)
    record = lease._read_records(root).get(lease_id)
    if not record or not record.get("path"):
        message = "no lease %s" % lease_id
        raise lease.LeaseRefusedError(message)
    message = _wait_for_land(root / ".git" / LAND_LOCK, lease_id, _land_wait(), _say)
    if message:
        raise lease.LeaseRefusedError(message)
    # The lock is released while a landing's check runs; its marker names the leases whose picks are being judged, and those stay where they are until the landing ends.
    checking = land_phase.lease_in_check(root / ".git", lease_id)
    if checking is not None:
        pid, label = checking
        message = (
            "the landing of %s (pid %d) is running its check, so lease %s is not moved under it; refresh it once that landing ends"
            % (label, pid, lease_id)
            if pid
            else "a landing's check marker under %s cannot be read, so lease %s is not moved; remove the marker once no `worktree land` runs"
            % (root / ".git" / (land_phase.CHECK_PREFIX + "*"), lease_id)
        )
        raise lease.LeaseRefusedError(message)
    if mode == ABORT:
        return _abort(root, record, lease_id)
    resumed = STOPPED in record
    if resumed and mode != RESOLVE:
        message = (
            "a refresh of lease %s is stopped at a conflict, so it is not refreshed again over it; `./run.sh worktree refresh %s %s` goes on with it once its paths are settled and `./run.sh worktree refresh %s %s` drops it"
            % (lease_id, lease_id, RESOLVE, lease_id, ABORT)
        )
        raise lease.LeaseRefusedError(message)
    by_rule = list((record.get(STOPPED) or {}).get("by_rule", []))
    if resumed:
        targets, new_tip, heads = _stored_targets(root, record, lease_id)
    else:
        held = lease.gitlinks_at(root, lease.tree_tip(root, lease._cut_tree(record)))
        targets, new_tip = _targets(root, record, held)
        heads = {}
    # A stopped tree holds the settled paths staged, which is the work `_continue` commits, and the console lists that submodule as changed for as long as it is stopped; neither is a dirty lease.
    stopped_keys = {key for key, tree, *_ in targets if resumed and _rebasing(tree)}
    waived = []
    stale: list[Any] = []
    settles: list[Any] = []
    for key, tree, _store, _old, _new in targets:
        if key in stopped_keys:
            rows = _strays(tree, stopped_keys, settles if mode == RESOLVE else None)
            if rows:
                records = [row for row in rows if lease_dirty.hook_record(row)]
                if records:
                    stale.append((key, tree, records))
                rows = [row for row in rows if not lease_dirty.hook_record(row)]
        else:
            rows = lease._dirty_rows(tree)
            if rows:
                rows = [row for row in rows if _changed_path(row) not in stopped_keys]
                # Records the lease's own commit hooks wrote under agent/reviews and agent/ledgers are untracked and survive the rebase, so they are no dirt of the lease.
                records = [row for row in rows if lease_dirty.hook_record(row)]
                if records:
                    stale.append((key, tree, records))
                rows = [row for row in rows if not lease_dirty.hook_record(row)]
            if rows:
                # The live branch's own tip, as `leases`, gc and the land's refusal read it (`lease_dirty.unwaived`), but the tip's content alone: `_drop_waived` puts the path back to HEAD and the rebase carries the tip's version, so a match with an older version of the path would discard the edit.
                kept = lease_dirty.unwaived(
                    tree, rows, lease._repo_tip(root, record, key), history=False
                )
                if kept != rows:
                    waived.append((key, tree, [row for row in rows if row not in kept]))
                rows = kept
        if rows is None or rows:
            message = "lease %s is dirty in %s (%s), so it is not refreshed" % (
                lease_id,
                key,
                "; ".join(rows[:3]) if rows else "git could not say",
            )
            raise lease.LeaseRefusedError(message)
    for path in settles:
        _say("settles: %s (staged beside the stopped commit)" % path)
    if not resumed:
        heads = {key: spike.must(tree, "rev-parse", "HEAD") for key, tree, *_ in targets}
    for key, _tree, store, _old, new in targets:
        if spike.git(store, "cat-file", "-e", "%s^{commit}" % new).returncode != 0:
            message = "%s does not hold %s, so the lease cannot move there" % (key, new)
            raise lease.LeaseRefusedError(message)
    for key, tree, rows in waived:
        _drop_waived(lease_id, key, tree, rows)
    for key, tree, rows in stale:
        new = next(sha for k, _t, _s, _o, sha in targets if k == key)
        store = next(st for k, _t, st, _o, _n in targets if k == key)
        _set_aside(lease_id, key, tree, store, new, rows)
    try:
        for key, tree, _store, old, new in targets:
            if resumed and _rebasing(tree):
                _continue(lease_id, key, tree)
                continue
            if (
                resumed
                and spike.git(tree, "merge-base", "--is-ancestor", new, "HEAD").returncode == 0
            ):
                # The first run already moved this tree onto its tip.
                continue
            commits = spike.out(tree, "rev-list", "%s..HEAD" % old).split()
            if commits:
                run = spike.git(tree, "rebase", "--onto", new, old)
                unsettled = []
                if run.returncode != 0 and _conflicts(tree) and _rebasing(tree):
                    # A path the land table settles (a generated file, a gen-docs region, a hash table) is no conflict for a person.
                    done, unsettled = _settle_by_table(root, key, tree)
                    by_rule += done
                    if not unsettled:
                        continue
                if run.returncode != 0:
                    paths_in_conflict = _conflicts(tree)
                    if mode == RESOLVE and paths_in_conflict and _rebasing(tree):
                        record[STOPPED] = {
                            "heads": heads,
                            "targets": [[k, o, n] for k, _t, _s, o, n in targets],
                            "tip": new_tip,
                            "by_rule": by_rule,
                        }
                        lease._write_record(root, record)
                        message = "the rebase of %s onto %s is stopped at a conflict in: %s; %s" % (
                            key,
                            new,
                            ", ".join(paths_in_conflict),
                            _how_to_go_on(lease_id, tree),
                        )
                        raise RefreshStoppedError(message)
                    spike.git(tree, "rebase", "--abort")
                    # `unsettled` names why the table stopped (a path no rule settles, or a continue that failed after a rule settled a commit); with no path in conflict those lines are the failure, not the first rebase's stderr.
                    if paths_in_conflict:
                        message = (
                            "the rebase of %s onto %s conflicts in: %s; every tree is as it was%s"
                            % (
                                key,
                                new,
                                ", ".join(paths_in_conflict),
                                ("; " + "; ".join(unsettled)) if unsettled else "",
                            )
                        )
                    else:
                        message = "the rebase of %s onto %s failed: %s; every tree is as it was" % (
                            key,
                            new,
                            "; ".join(unsettled) or run.stderr.strip(),
                        )
                    raise lease.LeaseRefusedError(message)
            else:
                spike.must(tree, "checkout", "-q", "--detach", new)
        # A rebase or checkout that exited 0 and left a tree off its tip moved nothing (worklist #6db4975c: a refresh exited 0 with the lease 72 commits behind); the refresh fails rather than report a move.
        for key, tree, _store, _old, new in targets:
            if spike.git(tree, "merge-base", "--is-ancestor", new, "HEAD").returncode != 0:
                message = (
                    "after the refresh %s does not hold the tip %s (HEAD %s), so lease %s did not move; every tree is as it was"
                    % (
                        key,
                        new,
                        spike.out(tree, "rev-parse", "HEAD") or "unreadable",
                        lease_id,
                    )
                )
                raise lease.LeaseRefusedError(message)
    except RefreshStoppedError:
        # Left as it is on purpose: the conflict is settled in the lease tree and the next `--resolve` run goes on.
        raise
    except (lease.LeaseRefusedError, RuntimeError):
        # spike.must raises RuntimeError on any git failure (a checkout that cannot run), and an earlier
        # tree may already have moved, so every git failure rolls every tree back, not only a refusal.
        _restore(targets, heads, record)
        record.pop(STOPPED, None)
        lease._write_record(root, record)
        raise
    record.pop(STOPPED, None)
    by_hand = resumed and mode == RESOLVE
    try:
        # The replays are read when a hand resolution may have changed a commit, or when a record names commits this rebase may have replayed again.
        pairs, unpaired = (
            _replays(targets, heads)
            if by_hand or _resolved_file(root, lease_id).is_file()
            else ([], [])
        )
        changed = _hand_resolved(pairs, unpaired, by_hand, by_rule)
    except RuntimeError as exc:
        _restore(targets, heads, record)
        lease._write_record(root, record)
        message = (
            "the refresh of lease %s could not read its hand-resolved commits (%s); every tree is back at its head"
            % (lease_id, exc)
        )
        raise lease.LeaseRefusedError(message) from exc
    moved = []
    try:
        for _key, tree, store, _old, new in targets:
            head = spike.must(tree, "rev-parse", "HEAD")
            pin = spike.PIN_SPACE + lease_id
            was = spike.out(store, "rev-parse", "--verify", "-q", "%s^{commit}" % pin)
            if was or head != new:
                _move_pin(store, lease_id, head, was)
                moved.append((store, was, head))
    except (lease.LeaseRefusedError, RuntimeError) as exc:
        # An earlier tree's pin already points at its new head; put each one back, then every tree, so the pins, the trees and the record's base agree again.
        stuck = _unmove_pins(lease_id, moved)
        _restore(targets, heads, record)
        lease._write_record(root, record)
        message = (
            "moving the pin of lease %s failed (%s); every tree is back at its head and %s"
            % (
                lease_id,
                exc,
                "the pins are as they were"
                if not stuck
                else "these pins could not be put back: %s" % "; ".join(stuck),
            )
        )
        raise lease.LeaseRefusedError(message) from exc
    # Written once the pins moved, so a refresh a pin failure rolled back leaves no record of commits it did not keep.
    try:
        _record_resolved(root, lease_id, changed, {p["old"]: p["new"] for p in pairs})
    except (OSError, ValueError) as exc:
        stuck = _unmove_pins(lease_id, moved)
        _restore(targets, heads, record)
        lease._write_record(root, record)
        message = (
            "the refresh of lease %s could not record its hand-resolved commits (%s); every tree is back at its head and %s"
            % (
                lease_id,
                exc,
                "the pins are as they were"
                if not stuck
                else "these pins could not be put back: %s" % "; ".join(stuck),
            )
        )
        raise lease.LeaseRefusedError(message) from exc
    # The head each tree had before the rebase is the commit the refresh replaced; gc reads the list (`lease.refresh_replaced`) to tell it from a head a rebase by hand left in the reflog.
    replaced = record.get(lease.REFRESH_REPLACED) or {}
    seen = record.get(lease.REFRESH_SEEN) or {}
    trees = {key: tree for key, tree, _s, _o, _n in targets}
    for key, sha in heads.items():
        if sha and sha not in replaced.get(key, []):
            replaced[key] = [*replaced.get(key, []), sha]
        # How often the reflog names the head now: gc reads one more naming (a reset by hand back to it) as a head the refresh did not replace.
        logged = spike.out(trees[key], "log", "-g", "--format=%H", "HEAD") if sha else None
        if logged is not None:
            seen.setdefault(key, {})[sha] = logged.split().count(sha)
    record[lease.REFRESH_REPLACED] = replaced
    record[lease.REFRESH_SEEN] = seen
    record["refreshed_from"] = {key: old for key, _t, _s, old, _n in targets}
    record["base"] = {key: new for key, _t, _s, _o, new in targets}
    lease._write_record(root, record)
    done = ["refreshed %s onto %s (%d tree(s))" % (lease_id, new_tip, len(targets))]
    console_tree = trees[lease.CONSOLE]
    # A slimmed lease (`gc --slim`) gets its dependencies back here: a refresh is how a lease is readied for more work.
    try:
        done += lease_slim.ensure_seeded(root, lease_id, seed=RESEED)
    except (lease.LeaseRefusedError, RuntimeError, OSError) as exc:
        message = (
            "%s, but its dependencies were not seeded again (%s); `./run.sh worktree lease --reseed %s` retries"
            % (
                done[0],
                exc,
                lease_id,
            )
        )
        raise lease.LeaseRefusedError(message) from exc
    # After the seed, which a slimmed lease needs for the build to find its node_modules.
    return done + _after_refresh_build(console_tree, heads.get(lease.CONSOLE), done[0])


def _shared_source_moved(tree, before, after):
    """Whether the console tree's move from `before` to `after` changed a path under SHARED_SRC. A diff git cannot read counts as a change: a needless build costs a minute, a stale dist a false red."""
    if not before or not after or before == after:
        return False
    done = spike.git(tree, "diff", "--name-only", before, after, "--", SHARED_SRC)
    return done.returncode != 0 or bool(done.stdout.strip())


def _rebuild_shared(tree):
    """Run REBUILD_ARGV in the lease tree; `(rc, tail)` with the last lines of its output."""
    if REBUILD is not None:
        return REBUILD(tree)
    env = {k: v for k, v in os.environ.items() if k not in spike.SCRUBBED_ENV}
    try:
        done = subprocess.run(
            list(REBUILD_ARGV),
            cwd=str(tree),
            env=env,
            capture_output=True,
            text=True,
            check=False,
            timeout=REBUILD_TIMEOUT_S,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return 127, str(exc)
    tail = "\n".join((done.stdout + done.stderr).strip().splitlines()[-5:])
    return done.returncode, tail


def _after_refresh_build(tree, before, done_line):
    """The line naming the rebuild of the shared dist a refresh that moved SHARED_SRC needs, [] when it moved none. Raises LeaseRefusedError when the build fails: the lease moved, and its dist is stale until a build succeeds."""
    after = spike.out(tree, "rev-parse", "HEAD")
    if not _shared_source_moved(tree, before, after):
        return []
    rc, tail = _rebuild_shared(tree)
    command = " ".join(REBUILD_ARGV)
    if rc != 0:
        message = (
            "%s, but `%s` exited %d in the lease, so packages/shared/dist is stale (%s); run `%s` in %s"
            % (done_line, command, rc, tail or "no output", command, tree)
        )
        raise lease.LeaseRefusedError(message)
    return ["rebuilt packages/shared/dist (`%s`, %s changed)" % (command, SHARED_SRC)]


def cmd_refresh(args):
    flags = [arg for arg in args if arg.startswith("-")]
    ids = [arg for arg in args if not arg.startswith("-")]
    if len(ids) != 1 or len(flags) > 1 or any(flag not in (RESOLVE, ABORT) for flag in flags):
        log.error(USAGE)
        return 1
    try:
        lines = refresh(paths.repo_root(), ids[0], flags[0] if flags else "")
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    for line in lines:
        print(line)
    return 0
