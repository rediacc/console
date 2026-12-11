"""`./run.sh worktree landing`: the one landing tree, a sibling of the main checkout, on the open PR's branch (PLAN-two-track-merge-dev LT2).

The tree sits at `<dirname of the main checkout>/<basename>-landing`. It is no lease: it lives outside `.claude/worktrees`, holds a branch rather than a detached HEAD, and takes no writer-cap slot or pin. Each submodule tree holds a branch of the same name, made at the gitlink when absent. The binding record, `rediacc-landing.json` in the common git dir, names the tree and the branch.

Only the last stdout line is data: the tree's absolute path. Everything else goes to stderr.
"""

from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import sys
from typing import Any

from rediacc_ci import log, paths
from rediacc_ci.core import gh_retry
from rediacc_ci.dev import git_bounded, landing_promote
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike

SUFFIX = "-landing"
REASON = "landing"
GH_TIMEOUT = 60

LANDING_HELP = """\
Usage: ./run.sh worktree landing [--promote]

Make, or reuse, the landing tree: a sibling of the main checkout named
<checkout>-landing, on the open PR's MMDD-N branch, with each submodule tree on
a branch of the same name and dependencies seeded. Re-running fetches and
fast-forwards it. The last stdout line is the tree's absolute path.

Refused: main, a branch the main checkout holds, another MMDD-N branch checked
out in the main checkout, a second path, and a dirty tree. The main checkout
must be off the PR branch, since git holds one branch in one tree. A landing
tree sitting on main or a detached HEAD after the merge is not refreshed: the
exit is --promote.
"""


class LandingRefusedError(RuntimeError):
    """The landing tree was not made or reused, and the message says why."""


def run_gh(args, cwd):
    """`(rc, stdout)` of `gh <args>`; 127 when gh is absent. A transient 5xx or connection fault is retried (gh_retry); a 4xx fails at once."""
    try:
        done = gh_retry.retry_transient(
            lambda: subprocess.run(
                ["gh", *args],
                cwd=str(cwd),
                capture_output=True,
                text=True,
                check=False,
                timeout=GH_TIMEOUT,
            ),
            lambda r: None if r.returncode == 0 else r.stderr or "failed",
        )
    except (OSError, subprocess.SubprocessError):
        return 127, ""
    return done.returncode, done.stdout


def landing_path(root):
    root = pathlib.Path(root)
    return root.parent / (root.name + SUFFIX)


def _policy():
    return spike.load_commit_policy()


def write_record(root, path, branch):
    """Bind `path` to `branch` through `commit_policy.write_landing_record`, the one writer of the record (`rediacc-landing.json` in the common git dir)."""
    return _policy().write_landing_record(str(root), str(path), branch)


def _shape():
    return _policy().BRANCH_SHAPE


def _open_pr_branches(root, gh):
    rc, text = gh(
        ["pr", "list", "--state", "open", "--author", "@me", "--json", "headRefName"], root
    )
    # A gh that cannot answer is named as such, never read as "no open PR" (review finding 2623001e.3): the refusal that followed blamed the checkout.
    if rc != 0:
        message = "gh pr list failed (rc %d), so the open PR's branch is unknown" % rc
        raise LandingRefusedError(message)
    try:
        rows = json.loads(text or "[]")
    except ValueError as exc:
        message = "gh pr list printed no JSON (%s), so the open PR's branch is unknown" % exc
        raise LandingRefusedError(message) from exc
    if not isinstance(rows, list):
        message = "gh pr list printed %s, not a list" % type(rows).__name__
        raise LandingRefusedError(message)
    shape = _shape()
    return sorted(
        {
            r["headRefName"]
            for r in rows
            if isinstance(r, dict) and shape.match(r.get("headRefName", ""))
        }
    )


def choose_branch(root, gh):
    """The open PR's branch, else the main checkout's own branch, refusing `main`, a second PR branch and a development branch other than the PR's."""
    shape = _shape()
    current = spike.out(root, "symbolic-ref", "-q", "--short", "HEAD")
    prs = _open_pr_branches(root, gh)
    if len(prs) > 1:
        message = "several open PR branches (%s), so no single landing branch" % ", ".join(prs)
        raise LandingRefusedError(message)
    branch = prs[0] if prs else current
    if branch == lease.BASE_BRANCH or not shape.match(branch or ""):
        message = (
            "no open PR branch: %r is not an MMDD-N branch, and the landing tree never holds main"
            % branch
        )
        raise LandingRefusedError(message)
    # The main checkout on another MMDD-N branch is the two-tree shape itself (the development branch, stacked on the PR's): it is returned, never refused.
    if current == branch and not prs:
        # No open PR, so the landing branch is the main checkout's own (review finding 2623001e.4): the advice names what to cut, not the branch already held.
        message = (
            "no open PR, so the landing branch is the main checkout's own %s, and git keeps one "
            "branch in one tree: cut or switch to another MMDD-N branch (the development "
            "branch) in the main checkout first" % branch
        )
        raise LandingRefusedError(message)
    # current == branch with an open PR: the first switch-over, which make_landing runs (`_switch_over`).
    return branch


def listed(root):
    """The realpath of every worktree git lists for `root`'s repository. Shared with the proof tree (worktree_proof.py)."""
    found = set()
    for line in spike.must(root, "worktree", "list", "--porcelain").splitlines():
        if line.startswith("worktree "):
            found.add(os.path.realpath(line[len("worktree ") :]))
    return found


def dirty(tree):
    """`git status --porcelain` of `tree`, submodules included; empty when clean."""
    return spike.out(
        tree, "--no-optional-locks", "status", "--porcelain", "--ignore-submodules=none"
    )


def _has_ref(cwd, ref):
    return spike.git(cwd, "rev-parse", "--verify", "-q", ref).returncode == 0


def _fast_forward(tree, branch, label):
    fetched = spike.git(tree, "fetch", "origin", branch)
    if fetched.returncode != 0:
        message = "git fetch origin %s failed in %s: %s" % (branch, label, fetched.stderr.strip())
        raise LandingRefusedError(message)
    merged = spike.git(tree, "merge", "--ff-only", "FETCH_HEAD")
    if merged.returncode != 0:
        message = "%s is not a fast-forward of origin/%s: git -C %s rebase origin/%s" % (
            label,
            branch,
            tree,
            branch,
        )
        raise LandingRefusedError(message)


def _guard_path(root, path):
    """Refuse a second path and a foreign directory; True when the tree already exists and is this repository's."""
    record, problem = _policy().read_landing_record(str(root))
    if problem:
        message = "the landing record binds nothing (%s): remove it to bind %s" % (problem, path)
        raise LandingRefusedError(message)
    if record and os.path.realpath(record["path"]) != os.path.realpath(path):
        message = "the landing tree is bound to %s, so no second path %s" % (record["path"], path)
        raise LandingRefusedError(message)
    if not os.path.lexists(path):
        return False
    if os.path.realpath(path) not in listed(root):
        message = "%s exists and is not a worktree of this repository" % path
        raise LandingRefusedError(message)
    return True


def _refuse_on_main(path):
    """Refuse while the landing tree sits on main or a detached HEAD (a hotfix after the merge, PLAN-simple-two-tree-loop ruling 10): it is not refreshed there, and the exit is promote."""
    held = spike.out(path, "symbolic-ref", "-q", "--short", "HEAD")
    if held in ("", lease.BASE_BRANCH):
        message = (
            "the landing tree %s sits on %s, so it is not refreshed. After the PR merged "
            "(a hotfix may run there) the exit is `./run.sh worktree landing --promote` from "
            "the main checkout once the release is green; with the PR still open, put the "
            "tree back on the PR's branch: git -C %s switch <the PR's branch>"
            % (path, held or "a detached HEAD", path)
        )
        raise LandingRefusedError(message)
    return held


def _reuse(path, branch):
    held = _refuse_on_main(path)
    if held != branch:
        message = "the landing tree is on %r, not the open PR's %s: git -C %s switch %s" % (
            held,
            branch,
            path,
            branch,
        )
        raise LandingRefusedError(message)
    if dirty(path):
        message = "the landing tree %s is dirty: commit or discard its changes first" % path
        raise LandingRefusedError(message)
    _fast_forward(path, branch, str(path))
    for sub, sha in lease.gitlinks_at(path, "HEAD"):
        tree = path / sub
        # A missing submodule tree refuses (review finding 2623001e.2): a reuse that skipped it reported success with the dependency absent.
        if not tree.is_dir() or not (tree / ".git").exists():
            message = "the landing tree %s lacks its submodule tree %s, so it is incomplete" % (
                path,
                sub,
            )
            raise LandingRefusedError(message)
        if spike.out(tree, "rev-parse", "HEAD") == sha:
            continue
        if dirty(tree):
            message = "the submodule tree %s is dirty" % tree
            raise LandingRefusedError(message)
        merged = spike.git(tree, "merge", "--ff-only", sha)
        if merged.returncode != 0:
            message = "%s cannot fast-forward to its gitlink %s: git -C %s rebase %s" % (
                sub,
                sha,
                tree,
                sha,
            )
            raise LandingRefusedError(message)


def _tip_of(root, branch):
    if _has_ref(root, "refs/heads/%s" % branch):
        return spike.must(root, "rev-parse", "refs/heads/%s" % branch), True
    # A failed fetch refuses, as `_fast_forward` does: a stale `refs/remotes/origin/<branch>` is no tip to build on (review finding 2623001e.1).
    fetched = spike.git(root, "fetch", "origin", branch)
    if fetched.returncode != 0:
        message = "git fetch origin %s failed: %s" % (branch, fetched.stderr.strip())
        raise LandingRefusedError(message)
    return spike.out(root, "rev-parse", "refs/remotes/origin/%s" % branch), False


def _add_console(root, path, branch, local):
    lock = ("--lock", "--reason", REASON)
    if local:
        spike.must(root, "worktree", "add", *lock, str(path), branch)
    else:
        spike.must(root, "worktree", "add", *lock, "-b", branch, str(path), "origin/%s" % branch)


def _add_sub(store, tree, branch, sha):
    lock = ("--lock", "--reason", REASON)
    if _has_ref(store, "refs/heads/%s" % branch):
        spike.must(store, "worktree", "add", *lock, str(tree), branch)
    else:
        # A submodule the PR does not touch has no branch of that name, and creating one would add a live branch it never pushes (and the git-level hook, run from the module store, refuses it as a cut off main): its tree sits detached at the gitlink, as a lease's does.
        add_detached(store, tree, sha, REASON)


def add_detached(store, tree, sha, reason):
    """A locked, detached linked tree of `store` at `sha`; the lock reason names the tree's kind (`landing`, `proof`)."""
    spike.must(store, "worktree", "add", "--lock", "--reason", reason, "--detach", str(tree), sha)


def rollback(root, repo, path):
    """Unlock and remove `path` and its submodule trees, then delete what is left of the directory: the undo of a sibling tree a run made."""
    for store, tree in (
        *((repo.store(sub), path / sub) for sub in repo.submodules),
        (root / ".git", path),
    ):
        spike.git(store, "worktree", "unlock", str(tree))
        spike.git(store, "worktree", "remove", "--force", str(tree))
        spike.git(store, "worktree", "prune")
    if path.exists():
        shutil.rmtree(path, ignore_errors=True)


def _create(root, path, branch, seed):
    tip, local = _tip_of(root, branch)
    if not tip:
        message = "branch %s is on neither this clone nor origin" % branch
        raise LandingRefusedError(message)
    held = lease.gitlinks_at(root, tip)
    absent = sorted(sub for sub, _ in held if lease._store_of(root, sub) is None)
    if absent:
        message = "no module store for %s: git submodule update --init -- %s" % (
            ", ".join(absent),
            " ".join(absent),
        )
        raise LandingRefusedError(message)
    repo = spike.Repo(root, [sub for sub, _ in held])
    try:
        _add_console(root, path, branch, local)
        for sub, sha in held:
            _add_sub(repo.store(sub), path / sub, branch, sha)
        seed(path, root, tip)
        write_record(root, path, branch)
    except (
        OSError,
        RuntimeError,
        ValueError,
        subprocess.SubprocessError,
        spike.InterruptedRunError,
    ) as exc:
        rollback(root, repo, path)
        message = "landing tree not made: %s" % exc
        raise LandingRefusedError(message) from exc


def _moved(stuck):
    """What to tell the operator about the trees `_give_back` could not switch back."""
    if not stuck:
        return "nothing moved"
    return "%s stays detached" % ", ".join(stuck)


def _give_back(trees, branch):
    """Switch each of `trees` back to `branch` and return the trees where that failed (named, never silent)."""
    stuck = []
    for tree in trees:
        back = spike.git(tree, "switch", "--quiet", branch)
        if back.returncode != 0:
            log.warn("could not switch %s back to %s: %s" % (tree, branch, back.stderr.strip()))
            stuck.append(str(tree))
    return stuck


def _undo_landing(root, path, branch):
    """Remove a landing tree this run made, its submodule trees and its record."""
    tip, _local = _tip_of(root, branch)
    held = lease.gitlinks_at(root, tip) if tip else []
    rollback(root, spike.Repo(root, [sub for sub, _ in held]), path)
    (root / ".git" / "rediacc-landing.json").unlink(missing_ok=True)


def _switch_over(root, path, branch, seed, next_name, today):
    """The first switch-over: the main checkout holds the open PR's `branch`, so it hands that branch to a new landing tree and cuts the next MMDD-N here, stacked on it (operator ruling ASKED:2026-11-20T18:46Z).

    Order matters to the git-level hooks: the main checkout and its submodule trees detach, the landing tree is made on `branch` and the record written, then the console cuts first (a submodule branch carries the console's name) at `branch`'s tip, which `reference-transaction` admits as the stacked cut, then each submodule tree that held `branch` cuts at its own HEAD.
    """
    try:
        cut = (next_name or landing_promote._default_next_name)(
            root, today or landing_promote._today()
        )
    except (OSError, RuntimeError) as exc:
        message = "the next branch name could not be read, so nothing moved: %s" % exc
        raise LandingRefusedError(message) from exc
    subs = [
        sub
        for sub in landing_promote._submodule_trees(root).values()
        if spike.out(sub, "symbolic-ref", "-q", "--short", "HEAD") == branch
    ]
    detached = []
    try:
        for tree in (*subs, root):
            spike.must(tree, "switch", "--quiet", "--detach")
            detached.append(tree)
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        stuck = _give_back(detached, branch)
        message = "the main checkout could not be detached, so %s: %s" % (_moved(stuck), exc)
        raise LandingRefusedError(message) from exc
    try:
        _create(root, path, branch, seed)
    except LandingRefusedError as exc:
        stuck = _give_back([root, *subs], branch)
        if stuck:
            raise LandingRefusedError("%s (%s)" % (exc, _moved(stuck))) from exc
        raise
    done = spike.git(root, "switch", "--quiet", "--no-track", "-c", cut, "refs/heads/%s" % branch)
    if done.returncode != 0:
        # The landing tree and its record exist and hold `branch`, so the main checkout cannot switch back until they are gone: undo both, then give the branch back, so a rerun starts from the first-switch shape instead of taking the reuse branch over a detached main checkout.
        _undo_landing(root, path, branch)
        stuck = _give_back([root, *subs], branch)
        message = (
            "the development branch %s could not be cut here, so the landing tree %s was removed%s: %s"
            % (
                cut,
                path,
                (" and %s stays detached" % ", ".join(stuck))
                if stuck
                else " and the branch was given back",
                done.stderr.strip(),
            )
        )
        raise LandingRefusedError(message)
    for sub in subs:
        made = spike.git(sub, "switch", "--quiet", "--no-track", "-c", cut)
        if made.returncode != 0:
            message = (
                "the submodule tree %s could not cut %s at its HEAD (run `git -C %s switch "
                "--no-track -c %s` there once the cause is fixed): %s"
                % (sub, cut, sub, cut, made.stderr.strip())
            )
            raise LandingRefusedError(message)
    log.info(
        "landing tree %s holds %s; the main checkout holds %s, stacked on it" % (path, branch, cut)
    )


def make_landing(root, *, gh=run_gh, seed=None, next_name=None, today=None):
    """Make or reuse the landing tree and return its absolute path. Raises `LandingRefusedError`."""
    try:
        root = lease._main_checkout(root)
    except lease.LeaseRefusedError as exc:
        raise LandingRefusedError(str(exc)) from exc
    path = landing_path(root)
    exists = _guard_path(root, path)
    if exists:
        # Read before the PR lookup: after the merge no PR is open, and the refusal names promote rather than the missing PR.
        _refuse_on_main(path)
    branch = choose_branch(root, gh)
    if exists:
        _reuse(path, branch)
    elif spike.out(root, "symbolic-ref", "-q", "--short", "HEAD") == branch:
        _switch_over(root, path, branch, seed or lease._run_seed, next_name, today)
    else:
        _create(root, path, branch, seed or lease._run_seed)
    return str(path)


MAP_PROC_LIMIT = 4000
MAP_LEASE_LIMIT = 80
MAP_GIT_TIMEOUT = 4


def read_claude_procs(proc_root="/proc", limit=MAP_PROC_LIMIT):
    """`[(pid, cwd)]` for each live `claude` process, read from `proc_root` (read-only, at most `limit` entries, an unreadable entry skipped)."""
    found: list[Any] = []
    try:
        names = os.listdir(proc_root)
    except OSError:
        return found
    for name in names[:limit]:
        if not name.isdigit():
            continue
        base = os.path.join(proc_root, name)
        try:
            with open(os.path.join(base, "comm"), encoding="utf-8") as handle:
                comm = handle.read().strip()
            if comm != "claude":
                continue
            found.append((int(name), os.path.realpath(os.readlink(os.path.join(base, "cwd")))))
        except OSError:
            continue
    return found


def _g(tree, *args):
    done = git_bounded.run(
        ["git", "-C", str(tree), *args],
        timeout=MAP_GIT_TIMEOUT,
        capture_output=True,
        text=True,
    )
    return done.stdout.strip() if done.returncode == 0 else None


def _inside(path, tree):
    path, tree = os.path.realpath(path), os.path.realpath(str(tree))
    return path == tree or path.startswith(tree + os.sep)


def _tree_line(label, tree, role):
    """`label path on branch @sha (role, N unpushed)`; `not made` when the directory is absent."""
    if not os.path.isdir(str(tree)):
        return "%-8s %s: not made (%s)" % (label, tree, role)
    branch = _g(tree, "branch", "--show-current") or "(detached)"
    sha = _g(tree, "rev-parse", "--short=10", "HEAD") or "?"
    tail = ""
    if branch != "(detached)":
        ahead = _g(tree, "rev-list", "--count", "origin/%s..HEAD" % branch)
        if ahead is not None and ahead.isdigit():
            tail = ", %s unpushed" % ahead
    return "%-8s %s on %s @%s (%s%s)" % (label, tree, branch, sha, role, tail)


def tree_map(root, *, procs=None):
    """The tree map, at most 8 lines: the development checkout, the landing tree (and whether a live Claude session has its cwd there), the proof tree, the lease trees with the count holding unlanded commits, and the kept ci-quick clones. It lets a session that forgot the trees (a fresh start, a compaction) see which is which. Read-only, no network, every git call bounded; `procs` is `[(pid, cwd)]` of live `claude` processes (default `read_claude_procs()`)."""
    policy = _policy()
    main = pathlib.Path(policy.main_checkout(str(root)) or str(root))
    lines = [_tree_line("dev", main, "development: builds, commits, pushes as backup")]
    record, defect = policy.read_landing_record(str(main))
    if record is None:
        why = defect or "no landing record, ./run.sh worktree landing makes it"
        lines.append("landing  %s: %s" % (landing_path(main), why))
    else:
        role = "PR branch: babysit, CI fixes, /landing"
        if _g(record["path"], "branch", "--show-current") in ("main", None, ""):
            role = "between PRs, on no PR branch"
        lines.append(_tree_line("landing", record["path"], role))
        live = procs if procs is not None else read_claude_procs()
        here = [str(pid) for pid, cwd in live if _inside(cwd, record["path"])]
        if here:
            lines.append(
                "         a live Claude session is in the landing tree (pid %s)"
                % ", ".join(here[:3])
            )
        else:
            lines.append("         no live Claude session has its cwd in the landing tree")
    proof = main.parent / (main.name + "-proof")
    if os.path.isdir(str(proof)):
        lines.append(_tree_line("proof", proof, "frozen snapshot for live proofs"))
    else:
        lines.append("proof    %s: not made, ./run.sh worktree proof makes it" % proof)
    base = main / ".claude" / "worktrees"
    leases = sorted(p for p in base.glob("*") if p.is_dir()) if base.is_dir() else []
    # A detached development checkout has no branch name; its own commit is the base `git cherry` compares each lease against (the literal "HEAD" would be the lease's own HEAD and read no commit as unlanded).
    dev_branch = _g(main, "branch", "--show-current") or _g(main, "rev-parse", "HEAD") or "HEAD"
    unlanded = 0
    for tree in leases[:MAP_LEASE_LIMIT]:
        cherry = _g(tree, "cherry", dev_branch, "HEAD")
        if cherry and any(row.startswith("+") for row in cherry.splitlines()):
            unlanded += 1
    more = " (first %d checked)" % MAP_LEASE_LIMIT if len(leases) > MAP_LEASE_LIMIT else ""
    lines.append(
        "leases   %d lease tree(s) under %s, %d holding unlanded commits%s"
        % (len(leases), base, unlanded, more)
    )
    clones = pathlib.Path.home() / ".cache" / "rediacc" / "ci-quick-clones"
    kept = [p for p in clones.glob("*") if p.is_dir()] if clones.is_dir() else []
    lines.append("clones   %d kept ci-quick clone(s) under %s" % (len(kept), clones))
    return "\n".join(lines[:8])


def _status_line(root):
    """Print the landing tree in one line, `<path> on <branch>` (`<branch>` reads `(branch unreadable: <why>)` when git cannot say), `(no landing record)`, or `(landing record unreadable: <defect>)`; always rc 0. The commands' Branch lines call this instead of reading the record with grep, so their allowed-tools name one exact command."""
    policy = _policy()
    record, defect = policy.read_landing_record(str(root))
    if record is None:
        sys.stdout.write(
            "(landing record unreadable: %s)\n" % defect if defect else "(no landing record)\n"
        )
        return 0
    done = git_bounded.run(
        ["git", "-C", record["path"], "branch", "--show-current"],
        capture_output=True,
        text=True,
    )
    if done.returncode != 0:
        branch = "(branch unreadable: %s)" % (
            git_bounded.stderr_text(done) or "rc %d" % done.returncode
        )
    else:
        branch = done.stdout.strip() or "(detached)"
    sys.stdout.write("%s on %s\n" % (record["path"], branch))
    return 0


def cmd_status(root):
    """The one `_status_line`, then the tree map (`tree_map`); always rc 0, and a map that cannot be read prints one `(tree map unreadable: <why>)` line instead."""
    _status_line(root)
    try:
        sys.stdout.write(tree_map(root) + "\n")
    except (
        OSError,
        ValueError,
        RuntimeError,
        LookupError,
        TypeError,
        AttributeError,
        subprocess.SubprocessError,
    ) as exc:
        sys.stdout.write("(tree map unreadable: %s: %s)\n" % (type(exc).__name__, exc))
    return 0


def cmd_landing(args):
    if args[:1] == ["--promote"]:
        return landing_promote.cmd_promote(args[1:])
    if args == ["--status"]:
        return cmd_status(paths.repo_root())
    if args:
        log.error("Unknown option: %s" % args[0])
        return 1
    try:
        path = make_landing(paths.repo_root())
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    sys.stdout.write(path + "\n")
    sys.stdout.flush()
    return 0
