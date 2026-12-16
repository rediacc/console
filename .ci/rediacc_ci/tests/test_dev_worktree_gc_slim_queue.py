"""`./run.sh worktree gc --slim --write` spares a lease the land queue still holds.

The queue's floor (`land_queue.default_floor`) runs `verify-changed.ts` in the lease's own tree, so a lease slimmed while queued is deferred on a floor with no `tsx` or `vitest` (2026-12-16: about fifteen leases). A pending, running or deferred-listed lease keeps its seed with a KEEP line naming the queue; an unqueued or landed lease is still slimmed, and a queue that cannot be read keeps every lease.
"""

from __future__ import annotations

import json
import os

import pytest

from rediacc_ci.dev import land_queue, lease_slim
from rediacc_ci.tests import test_dev_lease_slim as slim_base
from rediacc_ci.tests import test_dev_worktree_lease as base

hermetic_git = slim_base.hermetic_git
slim_repo = slim_base.slim_repo


def queue_event(root, **event):
    land_queue._append(root / ".git", event)


def enqueue(root, n, *ids):
    queue_event(root, event="enqueue", n=n, ids=list(ids), me=base.GC_SESSION, at="t")


def slim_write(root):
    written = slim_base.run_slim(root, "--write")
    assert written.returncode == 0, written.stderr
    return written


def assert_kept_by_queue(root, tree, written, name, phrase):
    row = base.row_of(written.stdout, name)
    assert row.split()[:1] == ["KEEP"], written.stdout
    assert phrase in row, row
    assert all(p.is_dir() for p in slim_base.seeded(tree)), "a queued lease keeps its seed"
    assert lease_slim.SLIMMED not in slim_base.record_of(root, name)


def assert_slimmed(root, tree, written, name):
    assert base.row_of(written.stdout, name).split()[:1] == ["SLIM"], written.stdout
    assert not any(os.path.lexists(p) for p in slim_base.seeded(tree)), written.stdout
    assert slim_base.record_of(root, name)[lease_slim.SLIMMED]["dirs"]


def test_a_pending_lease_keeps_its_seed_and_an_unqueued_one_is_slimmed(slim_repo):
    repo = slim_repo
    queued = base.make_tree(repo, "queued")
    idle = base.make_tree(repo, "idle")
    base.gc_commit(queued, "queued.txt")
    base.gc_commit(idle, "idle.txt")
    enqueue(repo.root, 1, "queued")

    written = slim_write(repo.root)

    assert_kept_by_queue(repo.root, queued, written, "queued", "queued for landing")
    assert_slimmed(repo.root, idle, written, "idle")


def test_a_running_batchs_lease_keeps_its_seed(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "inbatch")
    base.gc_commit(tree, "inbatch.txt")
    enqueue(repo.root, 1, "inbatch")
    queue_event(repo.root, event="start", n=1, at="t")

    written = slim_write(repo.root)

    assert_kept_by_queue(repo.root, tree, written, "inbatch", "queued for landing")


def test_a_deferred_listed_lease_keeps_its_seed(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "held")
    base.gc_commit(tree, "held.txt")
    enqueue(repo.root, 1, "held")
    queue_event(repo.root, event="start", n=1, at="t")
    queue_event(repo.root, event="batch", n=1, rc=1, at="t")
    queue_event(repo.root, event="done", n=1, rc=1, at="t")
    queue_event(
        repo.root, event="deferred", n=1, id="held", why="touches the open area pkg:x ", at="t"
    )

    written = slim_write(repo.root)

    assert_kept_by_queue(repo.root, tree, written, "held", "deferred-listed")


def test_a_landed_lease_is_slimmed_again(slim_repo):
    """Control: once its batch landed it, the queue no longer holds the lease."""
    repo = slim_repo
    tree = base.make_tree(repo, "landed")
    base.gc_commit(tree, "landed.txt")
    enqueue(repo.root, 1, "landed")
    queue_event(repo.root, event="start", n=1, at="t")
    queue_event(repo.root, event="batch", n=1, rc=0, at="t")
    queue_event(repo.root, event="done", n=1, rc=0, at="t")
    queue_event(repo.root, event="landed", n=1, id="landed", at="t")

    written = slim_write(repo.root)

    assert_slimmed(repo.root, tree, written, "landed")


def test_an_unreadable_queue_keeps_every_lease(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "blind")
    base.gc_commit(tree, "blind.txt")
    (repo.root / ".git" / land_queue.QUEUE).write_text("{not json\n", encoding="utf-8")

    written = slim_write(repo.root)

    assert_kept_by_queue(repo.root, tree, written, "blind", lease_slim.QUEUE_UNREADABLE)


def test_a_lease_queued_during_the_run_keeps_its_seed(slim_repo, monkeypatch):
    """The write re-reads the queue right before it deletes, as it re-reads the process table."""
    repo = slim_repo
    tree = base.make_tree(repo, "late")
    base.gc_commit(tree, "late.txt")
    for key, value in base.gc_env(repo.root).items():
        monkeypatch.setenv(key, value)
    readings = []

    def reader(root):
        readings.append(root)
        return {} if len(readings) == 1 else {"late": "queued for landing in the land queue"}

    rc, lines = lease_slim.run_slim(repo.root, write=True, queue=reader, progress=lambda _t: None)
    assert rc == 0, lines
    row = base.row_of("\n".join(lines), "late")
    assert row.split()[:1] == ["KEEP"], lines
    assert "queued for landing" in row, row
    assert all(p.is_dir() for p in slim_base.seeded(tree))
    assert len(readings) == 2


def test_queue_holds_raises_on_an_unreadable_queue(tmp_path):
    (tmp_path / ".git").mkdir()
    (tmp_path / ".git" / land_queue.QUEUE).write_text("{not json\n", encoding="utf-8")
    with pytest.raises(lease_slim.QueueUnreadableError):
        lease_slim.queue_holds(tmp_path)
    (tmp_path / ".git" / land_queue.QUEUE).write_text(
        json.dumps({"event": "enqueue", "n": 1, "ids": ["a"]}) + "\n", encoding="utf-8"
    )
    assert "a" in lease_slim.queue_holds(tmp_path)
