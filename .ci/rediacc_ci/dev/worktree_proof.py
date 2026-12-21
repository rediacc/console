"""`./run.sh worktree proof`: the proof tree, a detached sibling of the main checkout frozen at one snapshot of the development line (agent/plans/PLAN-proof-tree.md D4, box PT7, ruling R5).

The tree sits at `<dirname of the main checkout>/<basename>-proof`. It is no lease and no landing tree: it lives outside `.claude/worktrees`, never holds a branch, and every tree in it (the console and each submodule at its gitlink) is a locked linked tree whose lock reason is `proof`, which is how `is_proof_tree` knows it. The dependencies come from the lease seed (`scripts/ci-runner/lease-seed.ts`, quick-clone's `cp -al` hard-link seed), so its node_modules are its own and another session's `npm ci` in the main checkout cannot break a run here. Its `.ci/cache` is its own directory, so the gateway record and receipts a run writes there are the tree's own, except each `SHARED_CACHE` entry (`bench-store`), a link to the main checkout's directory so the bench agent store record that `bench_store provision` writes there is the one a live proof reads here. The snapshot it holds is written to `<proof>/.ci/cache/proof-snapshot.json`.

THE SYNC RULE (R5). A snapshot is the development tip or an ancestor of it within `max_behind_bound()` (`proof_tree.max_behind` in .ci/config/proof-tiers.json, else `DEFAULT_MAX_BEHIND`). The verb refuses a sha more than that many commits back, and `assert_fresh` is the one check every proof step started in the tree calls before it proves anything, so a stale tree is refused with the `./run.sh worktree proof` line that re-syncs it, never proved.

WHAT `assert_fresh` COUNTS (operator ruling ASKED:2026-12-04T04:45Z, which loosens R5). The bound is held against the commits between the snapshot and the tip that TOUCH A PROOF SURFACE (`Drift.touching`, judged by `touches_surface`), not against every commit between them (`Drift.behind`). A record, plan, docs or tooling commit changes nothing a live proof exercises, so a batch of them landed beside a running proof cycle leaves its snapshot fresh; under the raw count one large landing killed a cycle in flight (proof_cycle's re-check before the live targets and at each target's start). A commit whose surface reading is unknown counts as touching. Both counts stay in the refusal and in `status`. The verb's own `--at` bound (`_bound_check`) still counts every commit: it runs once, before any proof, and nothing lands under it.

THE PR-HEAD MODE (operator ruling #85c8623e). The bound is for development proofs only. `--pr-head <n>` admits a snapshot that is the head of open PR <n> (read with `gh pr view <n> --json headRefOid,state`) at any distance from the development tip, on the development line or not, because the merge-time `--handover` re-proof (D6) tests exactly what merges. The snapshot records `mode: pr-head` and the PR number; `assert_fresh` re-reads the PR head and refuses once the PR moved or closed. Any other sha keeps the bound.

THE LOCK. `make_proof` moves the tree under the `proof-tree` resource lock (`rediacc_ci.core.resource_lock`), taken exclusively and without waiting, so a second make or move while another holds it is refused naming the holder and leaves the tree and its snapshot untouched. A holder that is this process or an ancestor (a cycle, which holds it from its freeze to its end) is entered at once.

Only the last stdout line of `proof [--at <sha>]` is data: the tree's absolute path. Everything else goes to stderr.
"""

from __future__ import annotations

import contextlib
import datetime
import json
import os
import pathlib
import re
import shlex
import shutil
import signal
import subprocess
import sys
import time
from typing import NamedTuple

from rediacc_ci import log, paths
from rediacc_ci.core import gh_retry, resource_lock
from rediacc_ci.dev import landing
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.proof import surfaces

SUFFIX = "-proof"
REASON = "proof"
SNAPSHOT_REL = pathlib.PurePath(".ci", "cache", "proof-snapshot.json")
CACHE_REL = pathlib.PurePath(".ci", "cache")
DEFAULT_MAX_BEHIND = 20
MAP_PATH = paths.CI_DIR / "config" / "proof-tiers.json"
MAP_KEY = ("proof_tree", "max_behind")
MODE_DEV = "development"
MODE_PR_HEAD = "pr-head"
GH_TIMEOUT_S = 60
IDLE_S = 24 * 3600
LOCK_RESOURCE = "proof-tree"
# The `dist` directories the lease seed copies with `cp -a` (lease-seed.ts BUILT_PACKAGES). A second seed over an existing one would nest `dist/dist`, so a move removes them first; they are ignored build output the seed makes again.
SEEDED_DIST = ("packages/shared/dist", "packages/provisioning/dist", "packages/json/dist")
# The ignored cache directories the proof tree points at the main checkout's own instead of owning one: each holds ONE record a tool writes in the main checkout and a live proof reads (`bench-store/<region>.json`, the agent bench org and its store, read by `agent_grant_proof rehydrate` and the live crawl). The seed carries no `.ci/cache` data, so a proof tree without the link answered "no agent store is recorded for eu" (2026-12-20); a copy would go stale beside a later `bench_store provision`. The lease seed shares its own caches the same way (lease-seed.ts LINKED_CACHES).
SHARED_CACHE = (CACHE_REL / "bench-store",)

PROOF_HELP = """\
Usage: ./run.sh worktree proof [--at <sha>] [--pr-head <n>]
       ./run.sh worktree proof status

Make, or move, the proof tree: a detached sibling of the main checkout named
<checkout>-proof, at <sha> (default the development tip), each submodule at its
gitlink, dependencies hard-link seeded so node_modules and .ci/cache are its own.
The snapshot is written to <proof>/.ci/cache/proof-snapshot.json. The last stdout
line is the tree's absolute path.

<sha> must be the development tip or an ancestor at most proof_tree.max_behind
commits back (.ci/config/proof-tiers.json, default 20). A proof step started in
the tree later holds the same number against the commits that touch a proof
surface, so commits touching none never make the snapshot stale. Refused: a run from a
lease, a sha past that bound or off the development line, a proof tree holding a
branch, a dirty proof tree, and one a process still runs in. A tree whose only
processes are its own CLI executor daemons (`executor-daemon run`, which any rdc
call started there leaves behind) has them stopped and is moved.

--pr-head <n>  the merge-time handover re-proof: <sha> (default the PR head) must
               be the head of open PR <n> (gh pr view), and is then admitted at
               any distance from the development tip; the snapshot records
               mode pr-head. A sha that is not the PR head is refused.

status prints SNAPSHOT <sha> BEHIND <n> (<m> touching a proof surface).
`./run.sh worktree gc` lists the proof tree after the leases; --write removes it
once idle past 24 hours, clean and with no process running in it.
"""


class ProofRefusedError(RuntimeError):
    """The proof tree was not made, moved or read, and the message says why."""


class ProofStaleError(ProofRefusedError):
    """A proof step refuses to run in the proof tree: its snapshot is missing, moved or past the bound."""


class Drift(NamedTuple):
    sha: str
    tip: str
    behind: int
    touching: int


def proof_path(main):
    main = pathlib.Path(main)
    return main.parent / (main.name + SUFFIX)


def max_behind_bound(config=MAP_PATH):
    """`proof_tree.max_behind` of the proof map when it is a non-negative integer, else `DEFAULT_MAX_BEHIND`."""
    try:
        raw = json.loads(pathlib.Path(config).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return DEFAULT_MAX_BEHIND
    value = raw.get(MAP_KEY[0]) if isinstance(raw, dict) else None
    value = value.get(MAP_KEY[1]) if isinstance(value, dict) else None
    if isinstance(value, int) and not isinstance(value, bool) and value >= 0:
        return value
    return DEFAULT_MAX_BEHIND


def _toplevel(root):
    """The console tree `root` sits in: its own toplevel, or the superproject's when `root` is inside a submodule tree."""
    top = spike.out(root, "rev-parse", "--show-toplevel")
    if not top:
        return None
    above = spike.out(top, "rev-parse", "--show-superproject-working-tree")
    return pathlib.Path(os.path.realpath(above or top))


def _lock_reason(tree):
    gitdir = spike.out(tree, "rev-parse", "--absolute-git-dir")
    if not gitdir:
        return None
    try:
        return pathlib.Path(gitdir, "locked").read_text(encoding="utf-8").strip()
    except OSError:
        return None


def is_proof_tree(root):
    """True when `root` sits in a linked tree locked with the reason `proof`."""
    if not os.path.isdir(str(root)):
        return False
    top = _toplevel(root)
    return top is not None and _lock_reason(top) == REASON


def main_of(root):
    """The main checkout `root` belongs to: through the common git dir from the proof tree, else `worktree_lease._main_checkout` (which maps the landing tree and refuses a lease)."""
    policy = spike.load_commit_policy()
    if policy.lease_root(str(root)):
        message = (
            "%s is a lease tree: a lease never makes or moves the proof tree; run this in the main checkout"
            % root
        )
        raise ProofRefusedError(message)
    if is_proof_tree(root):
        common = pathlib.Path(policy.common_dir(str(_toplevel(root))))
        if common.name == ".git":
            return common.parent
    try:
        return lease._main_checkout(root)
    except lease.LeaseRefusedError as exc:
        raise ProofRefusedError(str(exc)) from exc


@contextlib.contextmanager
def proof_lock(purpose):
    """Hold the `proof-tree` lock for the block, or raise `ProofRefusedError` naming the holder; never waits. Entered at once when this process or an ancestor holds it."""
    lock = resource_lock.ResourceLock(LOCK_RESOURCE)
    try:
        lock.acquire(purpose, 0)
    except resource_lock.ResourceBusyError as exc:
        message = "the proof tree is in use (%s): let that run end, then rerun" % exc
        raise ProofRefusedError(message) from exc
    except OSError as exc:
        message = "the proof tree lock cannot be taken: %s" % exc
        raise ProofRefusedError(message) from exc
    try:
        yield lock
    finally:
        lock.release()


def _resolve(main, rev):
    return spike.out(main, "rev-parse", "--verify", "-q", "%s^{commit}" % rev)


def _is_ancestor(main, older, newer):
    return spike.git(main, "merge-base", "--is-ancestor", older, newer).returncode == 0


def _commits(main, sha, tip):
    listed = spike.out(main, "rev-list", "%s..%s" % (sha, tip))
    return [line for line in listed.splitlines() if line]


def touches_surface(main, sha):
    """Does commit `sha` change a path on a proof surface (.ci/config/proof-tiers.json, read through `rediacc_ci.proof.surfaces`)? An unknown range counts as touching."""
    changed = surfaces.changed_paths(pathlib.Path(main), "%s^" % sha, "push", sha)
    return bool(changed.surfaces or changed.sides or changed.unknown)


def drift(main, sha, tip, touches=None):
    """How far `sha` sits behind `tip`: commits between them, and how many of those touch a proof surface (`touches(main, commit)`, default `touches_surface`)."""
    between = _commits(main, sha, tip)
    judge = touches or touches_surface
    return Drift(sha, tip, len(between), sum(1 for c in between if judge(main, c)))


def origin_repo(main):
    """`owner/repo` of the `origin` remote of the checkout `main`, so `gh` reads the PR of that repository whatever directory the proof runs from. Raises `ProofRefusedError` naming the remote when it is missing or not a GitHub URL."""
    url = spike.out(main, "remote", "get-url", "origin")
    found = re.search(r"github\.com[/:]([^/\s]+)/([^/\s]+?)(?:\.git)?/?$", url)
    if not found:
        message = "cannot name the GitHub repository of origin in %s (remote URL %r)" % (main, url)
        raise ProofRefusedError(message)
    return "%s/%s" % found.groups()


def gh_pr_head(main, number):
    """The head sha of open PR `number` of the repository `origin` names in `main`, read with `gh pr view --repo`, so the directory the proof runs from does not matter. Raises `ProofRefusedError` when the origin is not a GitHub repository, gh fails or the PR is not open."""
    argv = ["pr", "view", str(number), "--json", "headRefOid,state"]
    repo = origin_repo(main)
    try:
        done = gh_retry.gh(argv, repo=repo, timeout=GH_TIMEOUT_S)
    except (OSError, subprocess.SubprocessError) as exc:
        message = "cannot read PR #%s with gh: %s" % (number, exc)
        raise ProofRefusedError(message) from exc
    try:
        body = json.loads(done.stdout_raw) if done.returncode == 0 else None
    except ValueError:
        body = None
    if not isinstance(body, dict) or not isinstance(body.get("headRefOid"), str):
        message = "cannot read PR #%s with gh (rc=%d): %s" % (
            number,
            done.returncode,
            (done.stderr or done.stdout_raw).strip(),
        )
        raise ProofRefusedError(message)
    if body.get("state") != "OPEN":
        message = "PR #%s is not open (state %s)" % (number, body.get("state"))
        raise ProofRefusedError(message)
    return body["headRefOid"]


def _pr_number(pr_head):
    number = str(pr_head)
    if not number.isdigit():
        message = "--pr-head takes a PR number, not %r" % number
        raise ProofRefusedError(message)
    return number


def _pr_head_check(main, at, pr_head, pr_head_of):
    """`(sha, number)` for the PR-head mode: `at` (default the PR head) must resolve to the head of open PR `pr_head`."""
    number = _pr_number(pr_head)
    pr_sha = (pr_head_of or gh_pr_head)(main, number)
    sha = _resolve(main, at or pr_sha)
    if not sha:
        message = "no commit %s in %s (fetch the PR branch first)" % (at or pr_sha, main)
        raise ProofRefusedError(message)
    if sha != _resolve(main, pr_sha):
        message = "%s is not the head %s of open PR #%s, so the PR-head mode does not admit it" % (
            sha,
            pr_sha,
            number,
        )
        raise ProofRefusedError(message)
    return sha, number


def describe(d):
    return "SNAPSHOT %s BEHIND %d (%d touching a proof surface)" % (d.sha, d.behind, d.touching)


def read_snapshot(tree):
    try:
        data = json.loads((pathlib.Path(tree) / SNAPSHOT_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) and isinstance(data.get("sha"), str) else None


def _write_snapshot(tree, main, sha, tip, behind, pr=None):
    target = pathlib.Path(tree) / SNAPSHOT_REL
    target.parent.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    body = {"sha": sha, "tip": tip, "behind": behind, "made_at": stamp, "main": str(main)}
    body["mode"] = MODE_PR_HEAD if pr else MODE_DEV
    if pr:
        body["pr"] = pr
    tmp = target.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(body, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, target)


def _ancestors():
    """This process and its ancestors: a run typed inside the proof tree is not a run living in it."""
    found, pid = set(), os.getpid()
    while pid > 1 and pid not in found:
        found.add(pid)
        try:
            stat = pathlib.Path("/proc/%d/stat" % pid).read_text()
            pid = int(stat.rsplit(")", 1)[1].split()[1])
        except (OSError, ValueError, IndexError):
            break
    return found


def live_processes():
    """`(pid, cwd)` of every process this user can read, this process and its ancestors left out. Raises `ProofRefusedError` when `/proc` cannot be listed: an unknown process table is never an empty one, so a move or a gc never takes it as an idle tree."""
    mine = _ancestors()
    rows = []
    try:
        entries = os.listdir("/proc")
    except OSError as exc:
        message = (
            "cannot list the processes (/proc: %s), so a run in the proof tree cannot be ruled out"
            % exc
        )
        raise ProofRefusedError(message) from exc
    for entry in entries:
        if not entry.isdigit() or int(entry) in mine:
            continue
        try:
            rows.append((int(entry), os.readlink("/proc/%s/cwd" % entry)))
        except OSError:
            continue
    return rows


def runs_in(path, procs):
    """The `(pid, cwd)` rows of `procs()` whose cwd is `path` or below it."""
    real = os.path.realpath(path)
    return [(pid, cwd) for pid, cwd in procs() if cwd == real or cwd.startswith(real + os.sep)]


def _pids(rows):
    return ", ".join("pid %d (%s)" % (pid, cwd) for pid, cwd in rows)


def _held_branch(tree):
    return spike.out(tree, "symbolic-ref", "-q", "--short", "HEAD")


def _refuse_branch(path, error=ProofRefusedError):
    held = _held_branch(path)
    if held:
        message = (
            "the proof tree %s holds branch %s, and it is detached only: "
            "git -C %s switch --detach, then rerun" % (path, held, path)
        )
        raise error(message)


def _bound_check(main, sha, tip, bound):
    if not _is_ancestor(main, sha, tip):
        message = "%s is not an ancestor of the development tip %s, so it is no snapshot of it" % (
            sha,
            tip,
        )
        raise ProofRefusedError(message)
    behind = len(_commits(main, sha, tip))
    if behind > bound:
        message = (
            "SNAPSHOT %s BEHIND %d commits of the development tip %s, past the bound %d "
            "(proof_tree.max_behind): sync to the tip with ./run.sh worktree proof"
            % (sha, behind, tip, bound)
        )
        raise ProofRefusedError(message)
    return behind


def _guard_path(main, path):
    """True when the proof tree exists and is this repository's; a foreign directory refuses."""
    if not os.path.lexists(path):
        return False
    if os.path.realpath(path) not in landing.listed(main):
        message = "%s exists and is not a worktree of this repository" % path
        raise ProofRefusedError(message)
    return True


def _subs_absent(main, held):
    absent = sorted(sub for sub, _ in held if lease._store_of(main, sub) is None)
    if absent:
        message = "no module store for %s: git submodule update --init -- %s" % (
            ", ".join(absent),
            " ".join(absent),
        )
        raise ProofRefusedError(message)


ERRORS = (OSError, RuntimeError, ValueError, subprocess.SubprocessError, spike.InterruptedRunError)


def _create(main, path, sha, seed):
    held = lease.gitlinks_at(main, sha)
    _subs_absent(main, held)
    repo = spike.Repo(main, [sub for sub, _ in held])
    try:
        landing.add_detached(main / ".git", path, sha, REASON)
        for sub, sub_sha in held:
            landing.add_detached(repo.store(sub), path / sub, sub_sha, REASON)
        (path / CACHE_REL).mkdir(parents=True, exist_ok=True)
        seed(path, main, sha)
    except ERRORS as exc:
        landing.rollback(main, repo, path)
        message = "proof tree not made: %s" % exc
        raise ProofRefusedError(message) from exc


def _same_files(directory, other):
    """True when every entry of `directory` is a file `other` holds under the same name with the same bytes (so replacing `directory` loses nothing)."""
    for entry in directory.iterdir():
        twin = other / entry.name
        if entry.is_symlink() or not entry.is_file() or not twin.is_file():
            return False
        if entry.read_bytes() != twin.read_bytes():
            return False
    return True


def _link_shared(source, link):
    if not source.is_dir():
        # Nothing recorded in the main checkout: a link an earlier sync made would dangle.
        if link.is_symlink():
            link.unlink()
        return
    if link.is_symlink():
        if pathlib.Path(os.readlink(link)) == source:
            return
        link.unlink()
    elif link.is_dir() and _same_files(link, source):
        # The copy a hand step left (the runner of 2026-12-20): nothing in it that the main checkout lacks.
        shutil.rmtree(link)
    elif link.exists():
        # The tree holds a record of its own: it stays, and the sync says that the main checkout's is not read here.
        log.warn(
            "the proof tree keeps its own %s (it holds a file the main checkout's %s lacks or differs on), so the main checkout's record is not read there"
            % (link, source)
        )
        return
    link.parent.mkdir(parents=True, exist_ok=True)
    link.symlink_to(source, target_is_directory=True)


def link_shared_cache(main, path):
    """Point each `SHARED_CACHE` directory of the proof tree at `path` at the main checkout's own (idempotent). Raises `ProofRefusedError` when a link cannot be made."""
    try:
        for rel in SHARED_CACHE:
            _link_shared(pathlib.Path(main) / rel, pathlib.Path(path) / rel)
    except OSError as exc:
        message = "proof tree %s has no link to the main checkout's cache: %s" % (path, exc)
        raise ProofRefusedError(message) from exc


# THE CLI'S EXECUTOR DAEMON. Every `rdc` call starts `executor-daemon run` detached on first use (packages/cli/src/services/executor/daemon/lifecycle.ts `spawnDaemon`), and it inherits the caller's cwd, so one `./rdc.sh --config eu-bench ...` from the proof tree leaves a daemon there that idles out only after five minutes. A move that met nothing else in the tree refused on it (2026-12-09). It is a warm-connection cache, not a run: a move stops it and goes on.
CLI_BUNDLE_REL = pathlib.PurePath("packages", "cli", "dist", "cli-bundle.cjs")
DAEMON_RUN = ("executor-daemon", "run")
DAEMON_STOP_TIMEOUT_S = 30
DAEMON_GRACE_S = 5.0


def proc_argv(pid):
    """The argv of `pid` read from `/proc/<pid>/cmdline`; empty when it cannot be read."""
    try:
        raw = pathlib.Path("/proc/%d/cmdline" % pid).read_bytes()
    except OSError:
        return []
    return [part.decode("utf-8", "replace") for part in raw.split(b"\0") if part]


def tree_daemons(path, rows, argv_of=None):
    """`(pid, argv)` of each row of `rows` that is the tree's OWN CLI bundle running `executor-daemon run`: an argv ending in DAEMON_RUN with `<path>/packages/cli/dist/cli-bundle.cjs` among its arguments. A daemon of another tree's bundle, or any other process, is not one."""
    argv_of = argv_of or proc_argv
    bundle = os.path.join(os.path.realpath(path), str(CLI_BUNDLE_REL))
    found = []
    for pid, _cwd in rows:
        argv = argv_of(pid)
        if tuple(argv[-2:]) == DAEMON_RUN and bundle in argv:
            found.append((pid, argv))
    return found


def daemon_stop_cli(argv):
    """`executor-daemon stop` through the daemon's own node and bundle and its own `--config` (its argv with `run` turned to `stop`), run outside the tree so the call leaves nothing there. Never raises: a stop that cannot run leaves the signal to `stop_daemons`."""
    stop = [*argv[:-1], "stop"]
    try:
        subprocess.run(
            stop,
            cwd=os.path.expanduser("~"),
            stdout=sys.stderr,
            stderr=sys.stderr,
            timeout=DAEMON_STOP_TIMEOUT_S,
            check=False,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        log.error("proof tree: %s: %s" % (shlex.join(stop), exc))


def _alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        return True
    return pathlib.Path("/proc/%d" % pid).exists() and not _zombie(pid)


def _zombie(pid):
    try:
        stat = pathlib.Path("/proc/%d/stat" % pid).read_text()
    except OSError:
        return False
    return stat.rsplit(")", 1)[-1].split()[:1] == ["Z"]


def stop_daemons(path, daemons, stop_cli=None, grace=DAEMON_GRACE_S):
    """Stop each `(pid, argv)` of `tree_daemons`: first `executor-daemon stop` with the daemon's own config (`daemon_stop_cli`), then SIGTERM to a daemon still alive (its socket scope also hashes the environment it was spawned under, so a stop from another environment can miss it), SIGKILL after `grace`. One stderr line per daemon. The caller reads the process table again and refuses whatever still runs."""
    stop_cli = stop_cli or daemon_stop_cli
    for pid, argv in daemons:
        sys.stderr.write(
            "proof tree %s: stopping the CLI executor daemon %d (%s)\n"
            % (path, pid, shlex.join(argv))
        )
        stop_cli(argv)
    for sig in (signal.SIGTERM, signal.SIGKILL):
        left = [pid for pid, _argv in daemons if _alive(pid)]
        if not left:
            return
        for pid in left:
            with contextlib.suppress(ProcessLookupError, PermissionError):
                os.kill(pid, sig)
        deadline = time.monotonic() + grace
        while time.monotonic() < deadline and any(_alive(pid) for pid in left):
            time.sleep(0.05)


def _move(main, path, sha, seed, procs):
    _refuse_branch(path)
    if landing.dirty(path):
        message = "the proof tree %s is dirty: commit or discard its changes first" % path
        raise ProofRefusedError(message)
    running = runs_in(path, procs)
    daemons = tree_daemons(path, running)
    if running and len(daemons) == len(running):
        # Only the tree's own CLI executor daemons run there: stopped, then the table is read again. Beside any other process nothing is stopped and the move refuses.
        stop_daemons(path, daemons)
        running = runs_in(path, procs)
    if running:
        message = (
            "a process runs in the proof tree %s (%s): let it finish, or stop a dev gateway "
            "left there with ./run.sh account stop from the tree" % (path, _pids(running))
        )
        raise ProofRefusedError(message)
    held = lease.gitlinks_at(main, sha)
    _subs_absent(main, held)
    repo = spike.Repo(main, [sub for sub, _ in held])
    # No snapshot while the tree is between two shas: a move that fails here leaves a tree `assert_fresh` refuses.
    (path / SNAPSHOT_REL).unlink(missing_ok=True)
    try:
        spike.must(path, "switch", "--quiet", "--detach", sha)
        for sub, sub_sha in held:
            tree = path / sub
            if (tree / ".git").exists():
                spike.must(tree, "switch", "--quiet", "--detach", sub_sha)
            else:
                landing.add_detached(repo.store(sub), tree, sub_sha, REASON)
        for rel in SEEDED_DIST:
            shutil.rmtree(path / rel, ignore_errors=True)
        (path / CACHE_REL).mkdir(parents=True, exist_ok=True)
        seed(path, main, sha)
    except ERRORS as exc:
        message = "proof tree not moved to %s (it has no snapshot now): %s" % (sha, exc)
        raise ProofRefusedError(message) from exc


_default_seed = lease._run_seed


def make_proof(
    root,
    at=None,
    *,
    seed=None,
    tip_of=None,
    max_behind=None,
    path=None,
    procs=None,
    pr_head=None,
    pr_head_of=None,
):
    """Make or move the proof tree to `at` (default the development tip, or the PR head with `pr_head`) and return its absolute path. With `pr_head` (a PR number) the sha must be that open PR's head (`pr_head_of(main, number)`, default `gh_pr_head`) and the bound does not apply. Raises `ProofRefusedError`."""
    main = main_of(root)
    with proof_lock("proof tree make or move"):
        return _make_locked(main, at, seed, tip_of, max_behind, path, procs, pr_head, pr_head_of)


def _make_locked(main, at, seed, tip_of, max_behind, path, procs, pr_head, pr_head_of):
    tip = (tip_of or lease.live_tip)(main)
    number = None
    if pr_head is not None:
        sha, number = _pr_head_check(main, at, pr_head, pr_head_of)
        behind = len(_commits(main, sha, tip))
    else:
        sha = _resolve(main, at) if at else tip
        if not sha:
            message = "no commit %s in %s" % (at, main)
            raise ProofRefusedError(message)
        bound = max_behind_bound() if max_behind is None else max_behind
        behind = _bound_check(main, sha, tip, bound)
    path = pathlib.Path(path) if path else proof_path(main)
    seed = seed or _default_seed
    if _guard_path(main, path):
        _move(main, path, sha, seed, procs or live_processes)
    else:
        _create(main, path, sha, seed)
    try:
        link_shared_cache(main, path)
    except ProofRefusedError as exc:
        # The tree is made or moved by now and the snapshot is written last, so it holds none: `assert_fresh` refuses it until a rerun links and records it.
        message = "%s; the tree is at %s with no snapshot: ./run.sh worktree proof re-syncs it" % (
            exc,
            sha,
        )
        raise ProofRefusedError(message) from exc
    _write_snapshot(path, main, sha, tip, behind, number)
    mode = ("the head of PR #%s, " % number) if number else ""
    log.info(
        "proof tree %s at %s, %s%d behind the development tip %s" % (path, sha, mode, behind, tip)
    )
    return str(path)


def _proof_tree_of(root, path=None):
    """`(main, proof tree)` for a `root` in either, or a refusal when no proof tree exists."""
    if is_proof_tree(root):
        top = _toplevel(root)
        return main_of(root), top
    main = main_of(root)
    tree = pathlib.Path(path) if path else proof_path(main)
    if not (os.path.isdir(tree) and is_proof_tree(tree)):
        message = "no proof tree at %s: ./run.sh worktree proof makes it" % tree
        raise ProofRefusedError(message)
    return main, tree


def _snapshot_or_refuse(tree):
    snap = read_snapshot(tree)
    if snap is None:
        message = "the proof tree %s has no snapshot (%s): ./run.sh worktree proof re-syncs it" % (
            tree,
            SNAPSHOT_REL,
        )
        raise ProofStaleError(message)
    return snap


def _assert_pr_head(main, snap, here, pr_head_of):
    """A PR-head snapshot stays fresh while it is still the head of its open PR."""
    number = str(snap.get("pr") or "")
    try:
        number = _pr_number(number)
        pr_sha = (pr_head_of or gh_pr_head)(main, number)
    except ProofRefusedError as exc:
        message = "the PR-head snapshot %s: %s" % (here, exc)
        raise ProofStaleError(message) from exc
    if _resolve(main, pr_sha) != here:
        message = (
            "the PR-head snapshot %s is stale: PR #%s head is now %s; "
            "./run.sh worktree proof --pr-head %s re-syncs it" % (here, number, pr_sha, number)
        )
        raise ProofStaleError(message)


def assert_fresh(proof_root, *, max_behind=None, tip_of=None, touches=None, pr_head_of=None):
    """The one freshness check of a proof step started in the proof tree (vm:check, a deploy, a live-proof record): returns the `Drift` of the snapshot, or raises `ProofStaleError` when `proof_root` is no proof tree, holds a branch, has no snapshot, sits off its snapshot, or the snapshot is off the development line or more than the bound of surface-touching commits behind its tip (`Drift.touching`; commits touching no proof surface are counted in `Drift.behind` and never refuse). A `mode: pr-head` snapshot skips the line and the bound and is refused instead once it is no longer its open PR's head (`pr_head_of`, default `gh_pr_head`)."""
    if not is_proof_tree(proof_root):
        message = "%s is no proof tree (no linked tree locked `%s`)" % (proof_root, REASON)
        raise ProofStaleError(message)
    tree = _toplevel(proof_root)
    _refuse_branch(tree, ProofStaleError)
    snap = _snapshot_or_refuse(tree)
    here = spike.out(tree, "rev-parse", "HEAD")
    if here != snap["sha"]:
        message = (
            "the proof tree %s sits at %s, not its snapshot %s: ./run.sh worktree proof re-syncs it"
            % (tree, here, snap["sha"])
        )
        raise ProofStaleError(message)
    try:
        main = main_of(tree)
    except ProofRefusedError as exc:
        raise ProofStaleError(str(exc)) from exc
    tip = (tip_of or lease.live_tip)(main)
    if snap.get("mode") == MODE_PR_HEAD:
        _assert_pr_head(main, snap, here, pr_head_of)
        return drift(main, here, tip, touches)
    if not _is_ancestor(main, here, tip):
        message = (
            "SNAPSHOT %s is not an ancestor of the development tip %s: ./run.sh worktree proof re-syncs it"
            % (
                here,
                tip,
            )
        )
        raise ProofStaleError(message)
    found = drift(main, here, tip, touches)
    bound = max_behind_bound() if max_behind is None else max_behind
    if found.touching > bound:
        message = (
            "%s, past the bound %d of surface-touching commits (proof_tree.max_behind): ./run.sh worktree proof re-syncs it to the tip %s"
            % (
                describe(found),
                bound,
                tip,
            )
        )
        raise ProofStaleError(message)
    return found


def status_line(root, *, tip_of=None, touches=None, path=None):
    """`SNAPSHOT <sha> BEHIND <n> ...` for the proof tree; raises `ProofStaleError` when it has no snapshot, the refusal `assert_fresh` gives, so status never names a snapshot every proof step rejects."""
    main, tree = _proof_tree_of(root, path)
    snap = _snapshot_or_refuse(tree)
    tip = (tip_of or lease.live_tip)(main)
    line = describe(drift(main, snap["sha"], tip, touches))
    if snap.get("mode") == MODE_PR_HEAD:
        line += " PR-HEAD #%s" % snap.get("pr")
    return line


# --------------------------------------------------------------------------- gc


def _last_activity(tree):
    """The newest mtime of the tree's `.ci/cache` and its entries (the snapshot, receipts, the gateway record a run writes)."""
    cache = pathlib.Path(tree) / CACHE_REL
    stamps = []
    for entry in (cache, *(cache.iterdir() if cache.is_dir() else ())):
        try:
            stamps.append(entry.lstat().st_mtime)
        except OSError:
            continue
    return max(stamps, default=0.0)


def _keep_reasons(tree, procs, now):
    why = []
    held = _held_branch(tree)
    if held:
        why.append("holds branch %s" % held)
    if landing.dirty(tree):
        why.append("dirty")
    try:
        running = runs_in(tree, procs)
    except ProofRefusedError as exc:
        why.append(str(exc))
        running = []
    if running:
        why.append("a run lives in it: %s" % _pids(running))
    idle = now - _last_activity(tree)
    if idle < IDLE_S:
        why.append("idle %.1f h, under 24 h" % (idle / 3600))
    return why


def run_gc(root, *, write=False, procs=None, now=None, path=None):
    """`(rc, lines)`: one row for the proof tree, `DELETE` when it is idle past 24 hours, clean, detached and no process runs in it, else `KEEP` with the reasons; `write` removes a DELETE row's tree. No proof tree prints nothing."""
    main = main_of(root)
    tree = pathlib.Path(path) if path else proof_path(main)
    if not (os.path.isdir(tree) and is_proof_tree(tree)):
        return 0, []
    why = _keep_reasons(tree, procs or live_processes, time.time() if now is None else now)
    if why:
        return 0, ["  %-6s  proof %s: %s" % ("KEEP", tree, "; ".join(why))]
    line = "  %-6s  proof %s: idle past 24 h, clean, no run" % ("DELETE", tree)
    if not write:
        return 0, [line]
    held = lease.gitlinks_at(tree, "HEAD")
    landing.rollback(main, spike.Repo(main, [sub for sub, _ in held]), tree)
    if tree.exists() or os.path.realpath(tree) in landing.listed(main):
        return 1, [line, "  FAILED  proof %s was not removed" % tree]
    return 0, [line + "; removed"]


def cmd_gc(args):
    """`worktree gc`: the lease sweep, then the proof tree's row on a sweep that names no `--id` and is no `--slim` (a slim never removes a tree)."""
    code = lease.cmd_gc(args)
    if "--id" in args or "--slim" in args:
        return code
    try:
        proof_code, lines = run_gc(paths.repo_root(), write="--write" in args, procs=live_processes)
    except ProofRefusedError as exc:
        log.error("proof tree: %s" % exc)
        return 1
    sys.stdout.write("".join(line + "\n" for line in lines))
    sys.stdout.flush()
    return max(code, proof_code)


# --------------------------------------------------------------------------- the verb


def cmd_proof(args):
    if args == ["status"]:
        try:
            line = status_line(paths.repo_root())
        except ProofRefusedError as exc:
            log.error("refused: %s" % exc)
            return 1
        sys.stdout.write(line + "\n")
        sys.stdout.flush()
        return 0
    at = pr_head = None
    rest = list(args)
    while rest:
        arg = rest.pop(0)
        if arg == "--at" and rest and at is None:
            at = rest.pop(0)
        elif arg == "--pr-head" and rest and pr_head is None:
            pr_head = rest.pop(0)
        else:
            log.error("Unknown or incomplete option: %s" % arg)
            return 1
    try:
        path = make_proof(
            paths.repo_root(), at, seed=_default_seed, procs=live_processes, pr_head=pr_head
        )
    except ERRORS as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write(path + "\n")
    sys.stdout.flush()
    return 0
