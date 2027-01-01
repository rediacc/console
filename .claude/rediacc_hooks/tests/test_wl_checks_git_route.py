"""`wl_checks._git_out`, `wl_checks.land_lock_held` and `wl_planpreflight._git` start git through `wl_core.git_run`, the owned helper the Stop hook's git cache and process budget measure (review ff6cd63e.1). Each case plants `git_run` and asserts the call went through it with the answer shape the caller reads; the silent controls pin the failure branches (git cannot run reads None / False / (1, ""))."""

from __future__ import annotations

import pathlib

import wl_checks

from rediacc_hooks.tests.wlfix import import_wl

PP = import_wl("wl_planpreflight")
CORE = import_wl("wl_core")


def plant(monkeypatch, answer):
    calls = []

    def fake(root, args, timeout=20, **_kw):
        calls.append((str(root), list(args), timeout))
        return answer

    monkeypatch.setattr(CORE, "git_run", fake)
    return calls


def test_git_out_goes_through_git_run(monkeypatch):
    calls = plant(monkeypatch, (0, b"abc\n"))
    assert wl_checks._git_out("/r", "cat-file", "-e", "HEAD:x") == "abc"
    assert calls == [("/r", ["cat-file", "-e", "HEAD:x"], 20)]


def test_git_out_failures_read_none(monkeypatch):
    plant(monkeypatch, None)
    assert wl_checks._git_out("/r", "log") is None
    plant(monkeypatch, (128, b"fatal\n"))
    assert wl_checks._git_out("/r", "log") is None


def test_land_lock_held_goes_through_git_run(monkeypatch, tmp_path):
    (tmp_path / "common").mkdir()
    (tmp_path / "common" / "rediacc-land.lock").write_text("", encoding="utf-8")
    calls = plant(monkeypatch, (0, b"common\n"))
    monkeypatch.setattr(wl_checks, "READ_FAILURES", {})
    # An empty lock relaxes nothing (#5de20999): no landing is read, and the reason is named.
    assert wl_checks.land_lock_held(tmp_path) is False
    assert "no `<pid> <label>` line" in wl_checks.READ_FAILURES["land-lock"]
    assert calls == [(str(tmp_path), ["rev-parse", "--git-common-dir"], 10)]


def test_land_lock_held_silent_when_git_cannot_run(monkeypatch, tmp_path):
    plant(monkeypatch, None)
    assert wl_checks.land_lock_held(pathlib.Path(tmp_path)) is False


def test_planpreflight_git_shape(monkeypatch):
    calls = plant(monkeypatch, (0, b"out\n"))
    assert PP._git("/r", "rev-parse", "HEAD") == (0, "out\n")
    assert calls == [("/r", ["rev-parse", "HEAD"], PP.GIT_TIMEOUT)]
    plant(monkeypatch, None)
    assert PP._git("/r", "rev-parse", "HEAD") == (1, "")
