"""Commit the gitlink of a submodule a lease cut finds strictly ahead of it (working-tree design section 2).

WHY. A lease is cut at the committed gitlinks, so a submodule whose checkout moved past its gitlink with no gitlink commit (a hand commit in the submodule, a land stopped between its pick and its gitlink commit) leaves every lease lacking that work. The cut refused, its message printed the gitlink commit to run, and the retry with `--at-committed-gitlinks` became routine: on 2026-12-04 two windows of 1 h 56 min and 13 min 44 s cut every lease short of landed `private/account` work.

WHAT. `heal(root, moved)` takes the `(path, committed, checkout, index)` rows `worktree_lease._moved_gitlinks` reads and commits, by path, the gitlink of each submodule whose checkout is strictly ahead of its committed gitlink, clean (no tracked change, no untracked path, nothing hidden by an `ignore` setting) and not mid-pick, with the superproject itself not mid-pick, merge or rebase. The commit is the one the refusal printed, made under the land lock (`worktree_land_run.take_land_lock`, queued up to `LAND_WAIT`), and every condition is read again under the lock, so a gitlink a land committed meanwhile commits nothing. A diverged, behind, dirty or mid-pick submodule, or an index gitlink on a third commit, is refused with nothing committed for any submodule: the caller keeps its refusal.
"""

from __future__ import annotations

import os
import pathlib
import tempfile

from rediacc_ci.dev import worktree_land_run as land_run

GITLINK_MODE = "160000"
SHA_SHOWN = 12


def _out(cwd, *args):
    done = land_run.git(cwd, *args)
    return done.stdout.strip() if done.returncode == 0 else ""


def _committed(root, sub):
    """The gitlink `sub` holds in the superproject's HEAD, or ""."""
    fields = _out(root, "ls-tree", "HEAD", "--", sub).split()
    return fields[2] if len(fields) > 2 and fields[0] == GITLINK_MODE else ""


def _index(root, sub):
    staged = _out(root, "ls-files", "-s", "--", sub).split()
    return staged[1] if len(staged) > 1 and staged[0] == GITLINK_MODE else ""


def _judge(root, sub, committed):
    """`(checkout, why)`: why "" means the gitlink may be committed at `checkout`; a checkout equal to `committed` needs nothing."""
    tree = pathlib.Path(root) / sub
    # An unpopulated submodule directory has no repository of its own, and a rev-parse inside it walks up to the superproject.
    top = _out(tree, "rev-parse", "--show-toplevel") if tree.is_dir() else ""
    if not top or pathlib.Path(top).resolve() != tree.resolve():
        return "", "%s has no readable checkout" % sub
    head = _out(tree, "rev-parse", "--verify", "-q", "HEAD^{commit}")
    if not head:
        return "", "%s has no readable checkout" % sub
    if head == committed:
        return head, ""
    if land_run.git(tree, "merge-base", "--is-ancestor", committed, head).returncode != 0:
        return (
            head,
            "%s checkout %s is not strictly ahead of its gitlink %s (diverged or behind)"
            % (
                sub,
                head[:SHA_SHOWN],
                committed[:SHA_SHOWN],
            ),
        )
    index = _index(root, sub)
    if index not in (committed, head):
        return head, "%s index gitlink %s is neither the committed %s nor the checkout %s" % (
            sub,
            index[:SHA_SHOWN] or "absent",
            committed[:SHA_SHOWN],
            head[:SHA_SHOWN],
        )
    status = land_run.git(
        tree,
        "--no-optional-locks",
        "status",
        "--porcelain",
        "--untracked-files=all",
        "--ignore-submodules=none",
    )
    if status.returncode != 0:
        return head, "%s status cannot be read" % sub
    if status.stdout.strip():
        rows = status.stdout.strip().splitlines()
        return head, "%s has %d uncommitted path(s), first %s" % (sub, len(rows), rows[0].strip())
    if land_run._in_progress([tree]):
        return head, "%s has a cherry-pick, sequencer, merge or rebase in progress" % sub
    return head, ""


def _plan(root, moved):
    """`(rows, refusal)`: rows are `(sub, committed, checkout)` still to commit, read now from the superproject's HEAD."""
    if land_run._in_progress([root]):
        return (
            [],
            "the superproject %s has a cherry-pick, sequencer, merge or rebase in progress" % root,
        )
    rows, refusals = [], []
    for sub, *_rest in moved:
        committed = _committed(root, sub)
        if not committed:
            refusals.append("%s holds no gitlink at HEAD" % sub)
            continue
        head, why = _judge(root, sub, committed)
        if why:
            refusals.append(why)
        elif head != committed:
            rows.append((sub, committed, head))
    return rows, "; ".join(refusals)


def _message(root, rows):
    """`(message, why)`: why names a submodule whose commit log cannot be read, so its trailers would be dropped silently."""
    subs = [sub for sub, _, _ in rows]
    if len(rows) == 1:
        sub, _, head = rows[0]
        subject = "chore(%s): commit the gitlink at %s" % (
            pathlib.PurePath(sub).name,
            head[:SHA_SHOWN],
        )
    else:
        subject = "chore(gitlinks): commit the gitlinks of %s" % ", ".join(subs)
    body = [subject, ""]
    trailers: list[str] = []
    for sub, committed, head in rows:
        tree = pathlib.Path(root) / sub
        count = _out(tree, "rev-list", "--count", "%s..%s" % (committed, head)) or "?"
        body.append(
            "Submodule %s moved from %s to %s (%s commit(s)) with no gitlink commit; a lease cut found it strictly ahead, clean and not mid-pick, and committed it under the land lock (lease_gitlinks)."
            % (sub, committed[:SHA_SHOWN], head[:SHA_SHOWN], count)
        )
        log = land_run.git(tree, "log", "--format=%B", "%s..%s" % (committed, head))
        if log.returncode != 0:
            return "", "the log of %s %s..%s cannot be read: %s" % (
                sub,
                committed[:SHA_SHOWN],
                head[:SHA_SHOWN],
                (log.stderr or log.stdout).strip(),
            )
        trailers += land_run._trailers([log.stdout])
    body.append("")
    body += list(dict.fromkeys(trailers))
    return "\n".join(body).rstrip("\n") + "\n", ""


def _commit(root, rows):
    """ "" once the gitlinks are committed, else why not."""
    subs = [sub for sub, _, _ in rows]
    text, why = _message(root, rows)
    if why:
        return why
    fd, msg = tempfile.mkstemp(prefix="lease-gitlinks-", suffix=".msg")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(text)
        # A pathspec commit (`--only`) records each checkout's HEAD through a temporary index, so a failed commit leaves the real index as it was.
        done = land_run.retry_lock(root, "commit", "-q", "-F", msg, "--", *subs)
        if done.returncode != 0:
            return "the gitlink commit failed: %s" % (done.stderr or done.stdout).strip()
    finally:
        os.unlink(msg)
    wrong = [sub for sub, _, head in rows if _committed(root, sub) != head]
    if wrong:
        return "the gitlink commit did not record the checkout of %s" % ", ".join(wrong)
    return ""


def heal(root, moved, *, wait=None, emit=None):
    """`[(sub, old gitlink, new gitlink)]` committed, `[]` when nothing was left to commit, or the refusal string, with nothing committed. `moved` holds `worktree_lease._moved_gitlinks` rows; `wait` is the land-lock queue in seconds (`LAND_WAIT` by default)."""
    root = pathlib.Path(root)
    rows, refusal = _plan(root, moved)
    if refusal:
        return refusal
    if not rows:
        return []
    path, why = land_run.take_land_lock(
        root, "lease-gitlinks", land_run.LAND_WAIT if wait is None else wait, emit
    )
    if path is None:
        return why
    try:
        rows, refusal = _plan(root, moved)
        if refusal:
            return refusal
        if not rows:
            return []
        failed = _commit(root, rows)
        if failed:
            return failed
    finally:
        path.unlink(missing_ok=True)
    if emit is not None:
        for sub, committed, head in rows:
            emit(
                "lease: committed the gitlink of %s, %s -> %s"
                % (sub, committed[:SHA_SHOWN], head[:SHA_SHOWN])
            )
    return rows
