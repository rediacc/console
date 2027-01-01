"""The per-commit lock of the reviewer (`wl_review.acquire_lock`): one reviewer per commit, and never a lock that can be read before it is written."""

from __future__ import annotations

import concurrent.futures
import json
import os
import threading

import pytest

from rediacc_hooks.tests import wlfix

REVIEW = wlfix.import_wl("wl_review")
SHA = "a" * 40


@pytest.fixture(autouse=True)
def lock(tmp_path, monkeypatch):
    monkeypatch.setattr(REVIEW, "state_dir", lambda: tmp_path)
    (tmp_path / "locks").mkdir()
    return REVIEW.lock_path(SHA)


def test_a_new_lock_is_whole_from_the_moment_it_can_be_seen(lock, monkeypatch):
    seen = []

    def looking(real):
        def call(*args, **kwargs):
            seen.append(lock.read_text(encoding="utf-8") if lock.exists() else None)
            return real(*args, **kwargs)

        return call

    with monkeypatch.context() as patch:
        patch.setattr(json, "dump", looking(json.dump))
        patch.setattr(json, "dumps", looking(json.dumps))
        assert REVIEW.acquire_lock(SHA, "b", pid=os.getpid(), now=5)
    assert seen
    assert set(seen) == {None}, "the lock could be seen before it was written: %r" % seen
    assert json.loads(lock.read_text(encoding="utf-8")) == {
        "pid": os.getpid(),
        "start": 5,
        "branch": "b",
    }


def test_a_live_lock_is_kept_and_a_dead_one_replaced(lock, monkeypatch):
    monkeypatch.setattr(REVIEW, "_pid_is_reviewer", lambda pid: pid == 77)
    assert REVIEW.acquire_lock(SHA, "b", pid=77)
    assert not REVIEW.acquire_lock(SHA, "b", pid=78)
    assert json.loads(lock.read_text(encoding="utf-8"))["pid"] == 77
    lock.write_text(json.dumps({"pid": 1, "start": 0}), encoding="utf-8")
    assert REVIEW.acquire_lock(SHA, "b", pid=78)
    assert json.loads(lock.read_text(encoding="utf-8"))["pid"] == 78


def test_of_many_starts_on_one_dead_lock_one_takes_it(lock, monkeypatch):
    monkeypatch.setattr(REVIEW, "_pid_is_reviewer", lambda pid: (pid or 0) >= 1000)
    for _ in range(40):
        lock.write_text(json.dumps({"pid": 1, "start": 0}), encoding="utf-8")
        gate = threading.Barrier(8)

        def start(pid, gate=gate):
            gate.wait()
            return pid if REVIEW.acquire_lock(SHA, "b", pid=pid) else 0

        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            winners = [pid for pid in pool.map(start, range(1000, 1008)) if pid]
        assert len(winners) == 1, winners
        assert json.loads(lock.read_text(encoding="utf-8"))["pid"] == winners[0]
