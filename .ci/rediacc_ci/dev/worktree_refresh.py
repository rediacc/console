"""`./run.sh worktree refresh <id>`: move a lease onto the live tip (PLAN-landing-all D4).

A lease with no commits moves to the tip, each submodule tree to its new gitlink. A lease with commits is rebased onto it, submodules first, and a conflict aborts every tree back to the head it had, naming the paths. The pin moves by compare-and-swap and the record keeps `refreshed_from`.
"""

from __future__ import annotations

import os
import pathlib
import subprocess

from rediacc_ci import log, paths
from rediacc_ci.dev import land_phase
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike

REFRESH_HELP = """\
Usage: ./run.sh worktree refresh <id>

Run from the main checkout. Moves the lease <id> onto the live tip: a lease
with no commits is checked out at the tip and its submodule trees at the new
gitlinks; a lease with commits is rebased onto them, submodules first, and a
conflict leaves every tree byte-identical and names the paths. The pin moves by
compare-and-swap and the record keeps refreshed_from. Refused for a dirty
lease, while a land holds rediacc-land.lock (it holds it for its picks and
its tail, not for its check), for a lease whose own landing is running its
check, and inside a lease tree. Other leases refresh while a check runs.
"""

LAND_LOCK = "rediacc-land.lock"


def _live_pid(lock):
    """True when `lock` names a running pid. A lock that cannot be read is held, since the holder cannot be shown gone."""
    try:
        text = lock.read_text(encoding="utf-8").split()
    except OSError:
        return True
    if not text or not text[0].isdigit():
        return True
    try:
        os.kill(int(text[0]), 0)
    except ProcessLookupError:
        return False
    except OSError:
        return True
    return True


def _targets(root, record, held):
    """`[(key, tree dir, store dir, old base, new sha)]`, submodules first, the console last."""
    tree = pathlib.Path(record["path"])
    base = record.get("base") or {}
    found = []
    for sub, sha in held:
        store = lease._store_of(root, sub)
        if store is None or sub not in base or not (tree / sub).exists():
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


def refresh(root, lease_id):
    """Refresh lease `lease_id`; return the lines to print. Raises `LeaseRefusedError`, with every tree as it was, when it cannot."""
    root = lease._main_checkout(root)
    record = lease._read_records(root).get(lease_id)
    if not record or not record.get("path"):
        message = "no lease %s" % lease_id
        raise lease.LeaseRefusedError(message)
    lock = root / ".git" / LAND_LOCK
    if lock.exists() and _live_pid(lock):
        message = "another land holds %s, so the lease is not moved under it" % lock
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
    held = lease.gitlinks_at(root, lease.tree_tip(root, lease._cut_tree(record)))
    targets, new_tip = _targets(root, record, held)
    for key, tree, _store, _old, _new in targets:
        rows = lease._dirty_rows(tree)
        if rows is None or rows:
            message = "lease %s is dirty in %s (%s), so it is not refreshed" % (
                lease_id,
                key,
                "; ".join(rows[:3]) if rows else "git could not say",
            )
            raise lease.LeaseRefusedError(message)
    heads = {key: spike.must(tree, "rev-parse", "HEAD") for key, tree, *_ in targets}
    for key, _tree, store, _old, new in targets:
        if spike.git(store, "cat-file", "-e", "%s^{commit}" % new).returncode != 0:
            message = "%s does not hold %s, so the lease cannot move there" % (key, new)
            raise lease.LeaseRefusedError(message)
    try:
        for key, tree, _store, old, new in targets:
            commits = spike.out(tree, "rev-list", "%s..HEAD" % old).split()
            if commits:
                run = spike.git(tree, "rebase", "--onto", new, old)
                if run.returncode != 0:
                    paths_in_conflict = _conflicts(tree)
                    spike.git(tree, "rebase", "--abort")
                    message = (
                        "the rebase of %s onto %s conflicts in: %s; every tree is as it was"
                        % (
                            key,
                            new,
                            ", ".join(paths_in_conflict) or run.stderr.strip(),
                        )
                    )
                    raise lease.LeaseRefusedError(message)
            else:
                spike.must(tree, "checkout", "-q", "--detach", new)
    except (lease.LeaseRefusedError, RuntimeError):
        # spike.must raises RuntimeError on any git failure (a checkout that cannot run), and an earlier
        # tree may already have moved, so every git failure rolls every tree back, not only a refusal.
        for key, tree, *_ in targets:
            if spike.must(tree, "rev-parse", "HEAD") != heads[key]:
                spike.must(tree, "reset", "-q", "--hard", heads[key])
        raise
    for _key, tree, store, _old, new in targets:
        head = spike.must(tree, "rev-parse", "HEAD")
        pin = spike.PIN_SPACE + lease_id
        was = spike.out(store, "rev-parse", "--verify", "-q", "%s^{commit}" % pin)
        if was or head != new:
            _move_pin(store, lease_id, head, was)
    record["refreshed_from"] = {key: old for key, _t, _s, old, _n in targets}
    record["base"] = {key: new for key, _t, _s, _o, new in targets}
    lease._write_record(root, record)
    return ["refreshed %s onto %s (%d tree(s))" % (lease_id, new_tip, len(targets))]


def cmd_refresh(args):
    if len(args) != 1 or args[0].startswith("-"):
        log.error("Usage: ./run.sh worktree refresh <id>")
        return 1
    try:
        lines = refresh(paths.repo_root(), args[0])
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        log.error("refused: %s" % exc)
        return 1
    for line in lines:
        print(line)
    return 0
