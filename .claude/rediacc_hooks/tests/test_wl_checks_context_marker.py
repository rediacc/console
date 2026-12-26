"""`wl_checks.mark_context_fresh` names the failure that kept the context marker unwritten (SF10 of the silent-failure sweep).

SessionStart and PostCompact call it first. A store that cannot be read or written used to leave the marker unwritten with no trace; the handler now writes one stderr line naming the exception and still returns, so the SessionStart is never wedged.
"""

from __future__ import annotations

import sys

import wl_checks


def boom(*_a, **_k):
    raise RuntimeError("marker-boom")


def test_a_failed_marker_write_is_named_and_the_session_start_continues(
    monkeypatch, capsys, tmp_path
):
    monkeypatch.setattr(wl_checks.S, "load_state", boom)
    event = {"session_id": "deadbeef-0000", "cwd": str(tmp_path)}
    assert wl_checks.mark_context_fresh(event, "session-start:startup") is None
    err = capsys.readouterr().err
    assert (
        "worklist: context marker not recorded for session-start:startup (RuntimeError: marker-boom)"
        in err
    )


def test_a_missing_stderr_does_not_wedge_the_session_start(monkeypatch, tmp_path):
    """fd 2 invalid at startup leaves sys.stderr None; the naming line is dropped and nothing raises."""
    monkeypatch.setattr(wl_checks.S, "load_state", boom)
    monkeypatch.setattr(sys, "stderr", None)
    event = {"session_id": "deadbeef-0000", "cwd": str(tmp_path)}
    assert wl_checks.mark_context_fresh(event, "post-compact") is None


def test_a_clean_marker_write_says_nothing(monkeypatch, capsys, tmp_path):
    """CONTROL: the line is the failure's alone."""
    saved = {}
    monkeypatch.setattr(wl_checks.S, "load_state", lambda _wl, _sid: {})
    monkeypatch.setattr(wl_checks.S, "save_state", lambda _wl, _sid, doc: saved.update(doc))
    wl_checks.mark_context_fresh(
        {"session_id": "deadbeef-0000", "cwd": str(tmp_path)}, "post-compact"
    )
    assert saved["ctx_fresh"]["why"] == "post-compact"
    assert "context marker" not in capsys.readouterr().err
