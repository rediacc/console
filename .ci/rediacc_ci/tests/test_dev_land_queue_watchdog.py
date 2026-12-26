"""The drainer's watchdog: a drainer that died with entries pending is started again without waiting for the next enqueue.

Only an enqueue started a drainer (2026-12-21), so a drainer killed mid-queue left its pending entries idle until somebody queued something. `watch` runs the drainer as its child and restarts it while work is owed and nothing holds the drainer lock; `land --queue --status` is the second net (`revive_drainer`).
"""

from __future__ import annotations

import pytest

from rediacc_ci.dev import land_queue as lq


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


@pytest.fixture
def common(tmp_path, monkeypatch):
    path = tmp_path / "git-common"
    path.mkdir()
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: checkout)
    return path


def _pending(common, lease_id="a-1"):
    return lq.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)


class _Drainers:
    """A scripted drainer: each run returns the next rc; `finish` closes every open entry on the run it names, as a drainer that drained would."""

    def __init__(self, rcs, finish=None):
        self.rcs, self.finish, self.runs = list(rcs), finish, 0

    def __call__(self, common):
        self.runs += 1
        if self.finish == self.runs:
            for n in lq.drainer_owed(common):
                lq._append(common, {"event": "done", "n": n, "rc": 0, "why": "", "at": "t"})
        return self.rcs.pop(0)


def _log(common):
    return (lq._log_dir(common) / lq.DRAINER_LOG).read_text(encoding="utf-8")


def test_a_drainer_that_died_with_an_entry_pending_is_started_again(common):
    _pending(common)
    drainers = _Drainers([-9, 0], finish=2)
    naps: list[float] = []
    assert lq.watch(common, run=drainers, sleep=naps.append) == 0
    assert drainers.runs == 2
    assert naps == [lq.WATCH_BACKOFF_S]
    assert "watchdog: the drainer exited rc=-9 with 1 entry owed (1)" in _log(common)
    assert "restarting it in" in _log(common)


def test_the_restart_names_what_the_dead_drainer_said_last(common):
    _pending(common)
    lq._log_dir(common).mkdir(parents=True, exist_ok=True)
    (lq._log_dir(common) / lq.DRAINER_STDERR).write_text("Traceback\nRuntimeError: planted\n")
    lq.watch(common, run=_Drainers([1, 0], finish=2), sleep=lambda _s: None)
    assert "it said last: RuntimeError: planted" in _log(common)


def test_control_a_drainer_that_left_by_itself_is_not_restarted(common):
    """rc 0 is the drainer's own exit (an empty queue, the canary's stop), even with an entry pending."""
    _pending(common)
    drainers = _Drainers([0])
    assert lq.watch(common, run=drainers, sleep=lambda _s: pytest.fail("no pause")) == 0
    assert drainers.runs == 1


def test_control_a_dead_drainer_with_nothing_owed_is_not_restarted(common):
    drainers = _Drainers([-9])
    assert lq.watch(common, run=drainers, sleep=lambda _s: pytest.fail("no pause")) == -9
    assert drainers.runs == 1


def test_control_a_drainer_that_left_the_queue_to_another_is_not_restarted(common):
    """The drainer lock is the arbiter: `drain` returns 1 when another drainer holds it, and the watch then leaves too."""
    _pending(common)
    drainers = _Drainers([1])
    with lq._flock(common / lq.DRAINER_LOCK, blocking=False) as held:
        assert held is not None
        assert lq.watch(common, run=drainers, sleep=lambda _s: pytest.fail("no pause")) == 1
    assert drainers.runs == 1


def test_the_watch_gives_up_after_the_deaths_in_a_row_it_allows(common):
    _pending(common)
    drainers = _Drainers([1] * 20)
    naps: list[float] = []
    assert lq.watch(common, run=drainers, sleep=naps.append) == 1
    assert drainers.runs == lq.WATCH_RESTARTS + 1
    assert naps == [lq.WATCH_BACKOFF_S * k for k in range(1, lq.WATCH_RESTARTS + 1)]
    assert "the watch gives up" in _log(common)


def test_a_long_run_counts_its_death_as_the_first_again(common):
    _pending(common)
    ticks = iter(range(0, 10**6, lq.WATCH_RESET_S))
    drainers = _Drainers([1] * 8 + [0], finish=9)
    naps: list[float] = []
    assert lq.watch(common, run=drainers, sleep=naps.append, clock=lambda: next(ticks)) == 0
    assert naps == [lq.WATCH_BACKOFF_S] * 8, (
        "every run lasted WATCH_RESET_S, so no death is the second in a row"
    )


def test_the_real_drainer_child_is_the_drain_command_and_main_knows_the_watch(common, monkeypatch):
    seen = {}

    def call(argv, **kw):
        seen["argv"], seen["stderr"] = argv, kw["stderr"].name
        return 7

    monkeypatch.setattr(lq.subprocess, "call", call)
    assert lq._run_drainer(common) == 7
    assert seen["argv"] == lq.drainer_argv(common)
    assert seen["stderr"] == str(lq._log_dir(common) / lq.DRAINER_STDERR)
    watched = []

    def watch(c):
        watched.append(c)
        return 0

    monkeypatch.setattr(lq, "watch", watch)
    assert lq.main(["land_queue", "--watch", str(common)]) == 0
    assert watched == [str(common)]
    assert lq.watch_argv(common)[-2:] == ["--watch", str(common)]


def test_status_starts_a_drainer_when_an_entry_is_pending_and_none_runs(common, capsys):
    _pending(common)
    spawned: list = []
    assert lq.cmd_queue(["--queue", "--status"], "", common, spawn=spawned.append) == 0
    assert spawned == [common]
    assert (
        "drainer: was not running with 1 entry owed (1); started again" in capsys.readouterr().out
    )
    assert "watchdog: drainer: was not running" in _log(common)


def test_control_status_starts_none_while_a_drainer_holds_the_lock(common):
    _pending(common)
    with lq._flock(common / lq.DRAINER_LOCK, blocking=False) as held:
        assert held is not None
        assert lq.revive_drainer(common, spawn=lambda _c: pytest.fail("a drainer runs")) == ""


def test_control_status_starts_none_for_an_empty_queue_or_after_the_canary_stop(common):
    assert lq.revive_drainer(common, spawn=lambda _c: pytest.fail("nothing is owed")) == ""
    _pending(common)
    lq._drainer_log(common, "seed canary red after entry 1 (rc=1): x; %s: y" % lq.CANARY_STOP)
    assert lq.revive_drainer(common, spawn=lambda _c: pytest.fail("the canary stopped it")) == ""


def test_a_revive_that_cannot_start_says_so_and_raises_nothing(common):
    _pending(common)

    def broken(_common):
        raise OSError("planted")

    assert "could not be started: planted" in lq.revive_drainer(common, spawn=broken)


def test_an_entry_whose_batch_is_over_owes_the_drainer_nothing(common):
    n = _pending(common)
    lq._append(common, {"event": "start", "n": n, "at": "t"})
    assert lq.drainer_owed(common) == [n], "started with no batch result: a dead drainer's"
    lq._append(common, {"event": "batch", "n": n, "rc": 0, "at": "t"})
    assert lq.drainer_owed(common) == []
