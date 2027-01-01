"""The last-known-good module names the failure behind each default it answers with (SF10 of the silent-failure sweep).

`snapshot` answers "" and `_git_snapshot` answers None when anything goes wrong, which keeps a passed stop passed and sends a crashed one to the ordinary crash block. Both used to drop the reason; each now writes one stderr line naming the exception.
"""

from __future__ import annotations

import sys

import wl_lkg as LKG


def test_a_failed_snapshot_is_named_and_answers_empty(monkeypatch, capsys, tmp_path):
    def boom(_d):
        raise OSError("disk-boom")

    monkeypatch.setattr(LKG, "lkg_root", lambda: tmp_path / "lkg")
    monkeypatch.setattr(LKG, "digest", boom)
    assert LKG.snapshot(tmp_path) == ""
    assert (
        "wl_lkg: last-known-good snapshot not written (OSError: disk-boom)"
        in capsys.readouterr().err
    )


def test_a_failed_head_extract_is_named_and_the_fallback_steps_aside(monkeypatch, capsys, tmp_path):
    def boom(*_a, **_k):
        raise RuntimeError("archive-boom")

    monkeypatch.setattr(LKG, "lkg_root", lambda: tmp_path / "lkg")
    monkeypatch.setattr(LKG.subprocess, "run", boom)
    assert LKG._git_snapshot(tmp_path) is None
    assert (
        "wl_lkg: committed hook at HEAD not extracted (RuntimeError: archive-boom)"
        in capsys.readouterr().err
    )
    # No snapshot and no committed hook: None, so worklist.py's ordinary crash block fires.
    assert LKG.current() is None
    assert LKG.fallback(b"{}", "NameError at wl_checks.py:1") is None
    assert "RuntimeError: archive-boom" in capsys.readouterr().err


def test_a_missing_stderr_changes_neither_answer(monkeypatch, tmp_path):
    def boom(*_a, **_k):
        raise RuntimeError("boom")

    monkeypatch.setattr(LKG, "lkg_root", lambda: tmp_path / "lkg")
    monkeypatch.setattr(LKG, "digest", boom)
    monkeypatch.setattr(LKG.subprocess, "run", boom)
    monkeypatch.setattr(sys, "stderr", None)
    assert LKG.snapshot(tmp_path) == ""
    assert LKG._git_snapshot(tmp_path) is None


def test_a_clean_snapshot_says_nothing(monkeypatch, capsys, tmp_path):
    """CONTROL: the line is the failure's alone, and a real snapshot still lands."""
    live = tmp_path / ".claude" / "hooks" / "stop"
    live.mkdir(parents=True)
    (live / "worklist.py").write_text("print('ok')\n", encoding="utf-8")
    monkeypatch.setattr(LKG, "lkg_root", lambda: tmp_path / "lkg")
    dg = LKG.snapshot(live)
    assert dg
    assert LKG.current()[1] == dg
    assert "wl_lkg:" not in capsys.readouterr().err
