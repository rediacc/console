"""A failed ready-work read is said on the wake timer's stderr, not swallowed (PLAN-silent-failure-sweep SF10, operator ruling ASKED:2026-12-06T21:26Z).

`wl_wake._ready_unstaffed` answers False when its store, round or survey read raises, so the timer keeps the sleep the round cadence gives it instead of waking every READY_WAKE_MIN minutes on a read it cannot make. That answer stays, and the exception type and message now reach stderr, which the session reads when the background timer exits. The firing case fails on the waived handler, which printed nothing.
"""

from __future__ import annotations

import tempfile

import pytest

from rediacc_hooks.tests import wlfix

ME = "cafebabe"


@pytest.fixture
def wake(monkeypatch, tmp_path):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    return wlfix.import_wl("wl_wake")


def _break_the_store(monkeypatch):
    def torn(*_a, **_k):
        raise RuntimeError("event log torn at byte 512")

    monkeypatch.setattr(wlfix.import_wl("wl_store"), "load", torn)


def test_a_failed_ready_read_is_named_and_answers_false(wake, monkeypatch, tmp_path, capsys):
    _break_the_store(monkeypatch)
    assert wake._ready_unstaffed(ME, tmp_path) is False
    err = capsys.readouterr().err
    assert "wl_wake: the ready-work read failed (RuntimeError: event log torn at byte 512)" in err
    assert "keeps its plain sleep" in err


def test_the_timer_still_gets_a_sleep_when_the_ready_read_fails(wake, monkeypatch, tmp_path):
    """The caller's safe result: `_writers_now_due_in` returns minutes to sleep, never a raise."""
    _break_the_store(monkeypatch)
    got = wake._writers_now_due_in(ME, tmp_path)
    assert isinstance(got, float)
    assert got >= 1.0
    assert got != wake.READY_WAKE_MIN
