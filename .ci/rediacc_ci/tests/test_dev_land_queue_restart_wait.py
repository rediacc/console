"""The drainer's code restart names what it waits for and stops waiting past a bound (land queue speed round 2).

From 15:59Z on 2026-12-21 one drainer logged "the restart waits for 1 running then-step(s)" once and then waited 8 hours, so new code was not loaded. The check now logs every wait (each batch), names the then-step with its running time, and restarts anyway once every running then-step is past `RESTART_WAIT_S` (`REDIACC_LAND_RESTART_WAIT`).
"""

from __future__ import annotations

import pytest

from rediacc_ci.dev import land_queue as lq

# `lq.RESTART_WAIT_S`, read with a default so the tests judge behaviour on a tree without it.
BOUND = getattr(lq, "RESTART_WAIT_S", 1800.0)


class Clock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


class Worker:
    def __init__(self, step, alive=True):
        self.then_step = step
        self.alive = alive

    def is_alive(self):
        return self.alive


class ExecCalledError(Exception):
    pass


@pytest.fixture
def common(tmp_path):
    path = tmp_path / "git-common"
    path.mkdir()
    return path


def check(common, monkeypatch, clock):
    monkeypatch.setattr(lq, "LOADED_IDENTITY", "old")
    execs: list = []

    def reexec(argv):
        execs.append(argv)
        raise ExecCalledError

    monkeypatch.setattr(lq.time, "monotonic", clock)
    return lq._RestartCheck(common, lambda: "new", reexec), execs


def drainer_log(common):
    return (common / lq.LOG_DIR / lq.DRAINER_LOG).read_text(encoding="utf-8")


def test_each_wait_is_logged_with_the_then_step_named(common, monkeypatch):
    monkeypatch.delenv("REDIACC_LAND_RESTART_WAIT", raising=False)
    clock = Clock()
    restart, execs = check(common, monkeypatch, clock)
    worker = Worker("then proof-cycle of entry 2875")
    restart([worker])
    clock.now += 600
    restart([worker])
    assert execs == []
    text = drainer_log(common)
    assert text.count("the restart waits for 1 running then-step(s)") == 2, text
    assert "then proof-cycle of entry 2875 (running 600 s)" in text, text


def test_a_then_step_past_the_bound_no_longer_holds_the_restart(common, monkeypatch):
    monkeypatch.delenv("REDIACC_LAND_RESTART_WAIT", raising=False)
    clock = Clock()
    restart, execs = check(common, monkeypatch, clock)
    worker = Worker("then proof-cycle of entry 2875")
    restart([worker])
    clock.now += BOUND + 1
    with pytest.raises(ExecCalledError):
        restart([worker])
    assert execs == [lq.drainer_argv(common)]
    text = drainer_log(common)
    assert "restarting past 1 running then-step(s)" in text, text
    assert "then proof-cycle of entry 2875" in text.splitlines()[-2], text


def test_the_bound_reads_its_environment_variable(common, monkeypatch):
    monkeypatch.setenv("REDIACC_LAND_RESTART_WAIT", "60")
    clock = Clock()
    restart, execs = check(common, monkeypatch, clock)
    worker = Worker("then proof-cycle of entry 7")
    restart([worker])
    clock.now += 61
    with pytest.raises(ExecCalledError):
        restart([worker])
    assert execs


def test_control_a_young_then_step_still_holds_the_restart_beside_an_old_one(common, monkeypatch):
    monkeypatch.delenv("REDIACC_LAND_RESTART_WAIT", raising=False)
    clock = Clock()
    restart, execs = check(common, monkeypatch, clock)
    old = Worker("then proof-cycle of entry 1")
    restart([old])
    clock.now += BOUND + 1
    young = Worker("then ci-push of entry 2")
    restart([old, young])
    assert execs == [], "a then-step under the bound is still waited for"


def test_control_no_running_then_step_restarts_at_once(common, monkeypatch):
    clock = Clock()
    restart, execs = check(common, monkeypatch, clock)
    with pytest.raises(ExecCalledError):
        restart([Worker("then proof-cycle of entry 3", alive=False)])
    assert execs == [lq.drainer_argv(common)]
    assert "restarting past" not in drainer_log(common)


def test_the_bound_is_thirty_minutes_by_default():
    assert lq.RESTART_WAIT_S == 1800.0
