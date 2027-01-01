"""The land lock serves its waiters in arrival order (worklist #6db4975c).

Measured 2026-12-12: the land-queue drainer ran one batch after another, each taking `<git-common-dir>/rediacc-land.lock` again the instant the last let go, so a direct `worktree land <id> --all` polling every `LAND_POLL` seconds never saw it free and was refused after 900 s naming the batch's pid (.ci/cache/land-1482-direct.log). A take now queues a ticket beside the lock, and a later take never jumps an earlier live ticket, so a waiter gets its turn when the holder it found lets go: within one batch. Landings stay serial: the lock itself is unchanged.
"""

from __future__ import annotations

import os
import subprocess
import threading
import time

import pytest

from rediacc_ci.dev import worktree_land_run as run


@pytest.fixture
def live(tmp_path, monkeypatch):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    monkeypatch.setattr(run, "LAND_POLL", 0.02)
    return tmp_path


def _drainer(live, batches, hold, takes, started):
    """A drainer that takes the lock for `batches` batches back to back, each held `hold` seconds, with no gap between a release and the next take."""
    for n in range(batches):
        path, why = run.take_land_lock(live, "batch:%d" % n, 30)
        assert path is not None, why
        takes.append("batch:%d" % n)
        started.set()
        time.sleep(hold)
        path.unlink()


def test_a_direct_land_gets_the_lock_between_back_to_back_batches(live):
    """RED before the fix: the drainer's next take wins the race every time, so the direct take lands only after the last batch."""
    takes: list[str] = []
    started = threading.Event()
    drainer = threading.Thread(target=_drainer, args=(live, 6, 0.3, takes, started))
    drainer.start()
    try:
        assert started.wait(10)
        path, why = run.take_land_lock(live, "direct", 10)
        assert path is not None, why
        takes.append("direct")
        path.unlink()
    finally:
        drainer.join(30)
    assert takes.index("direct") == 1, takes


def test_the_waiter_next_in_line_outwaits_one_batch_longer_than_its_own_wait(live, monkeypatch):
    """A batch runs longer than a direct land's queue time (25 to 106 minutes against 900 s), so the waiter next in line keeps its place while the holder it found runs, up to `LAND_NEXT_WAIT`."""
    monkeypatch.setattr(run, "LAND_NEXT_WAIT", 10.0)
    takes: list[str] = []
    started = threading.Event()
    drainer = threading.Thread(target=_drainer, args=(live, 2, 0.8, takes, started))
    drainer.start()
    lines: list[str] = []
    try:
        assert started.wait(10)
        path, why = run.take_land_lock(live, "direct", 0.1, lines.append)
        assert path is not None, why
        takes.append("direct")
        path.unlink()
    finally:
        drainer.join(30)
    assert takes == ["batch:0", "direct", "batch:1"], takes
    assert any(line.startswith("waiting: ") for line in lines), lines


def test_control_a_zero_wait_take_is_still_refused_at_once(live):
    path, _ = run.take_land_lock(live, "holder")
    try:
        got, why = run.take_land_lock(live, "other", 0)
        assert got is None
        assert "another land holds" in why, why
    finally:
        path.unlink()


def test_a_later_take_does_not_jump_a_live_ticket(live):
    tickets = run.land_lock_path(live).with_name(run.LAND_TICKETS)
    tickets.mkdir()
    (tickets / ("%020d-%d-0" % (1, os.getpid()))).write_text(
        "%d earlier\n" % os.getpid(), encoding="utf-8"
    )
    got, why = run.take_land_lock(live, "late", 0)
    assert got is None
    assert "queued ahead" in why, why
    assert "earlier" in why, why
    assert not run.land_lock_path(live).exists()


def test_a_dead_ticket_holds_nothing(live):
    tickets = run.land_lock_path(live).with_name(run.LAND_TICKETS)
    tickets.mkdir()
    dead = tickets / ("%020d-999999999-0" % 1)
    dead.write_text("999999999 gone\n", encoding="utf-8")
    got, why = run.take_land_lock(live, "late", 0)
    assert got is not None, why
    got.unlink()
    assert not dead.exists()
    assert list(tickets.iterdir()) == [], "the take leaves no ticket of its own behind"
