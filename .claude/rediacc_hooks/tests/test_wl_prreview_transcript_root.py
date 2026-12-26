"""wl_prreview.default_asked_ok locates the lead transcript from the project start, never the process cwd."""

from __future__ import annotations

import os

from rediacc_hooks.tests import wlfix

P = wlfix.import_wl("wl_prreview")
CORE = wlfix.import_wl("wl_core")
ROSTER = wlfix.import_wl("wl_roster")


def _spy(monkeypatch):
    seen = []

    def fake(cwd, _sid):
        seen.append(cwd)

    monkeypatch.setattr(ROSTER, "session_subagents_dir", fake)
    monkeypatch.setattr(CORE, "resolve_session_id", lambda *_a, **_k: "sid")
    return seen


def test_default_asked_ok_reads_the_transcript_dir_of_the_project_start_not_cwd(
    monkeypatch, tmp_path
):
    seen = _spy(monkeypatch)
    wrong = tmp_path / "elsewhere"
    wrong.mkdir()
    monkeypatch.chdir(wrong)
    assert P.default_asked_ok("ASKED:2026-01-01T00:00Z") is False
    assert seen == [str(CORE.project_start())]
    assert seen[0] != str(wrong)


def test_default_asked_ok_control_cwd_is_the_project_root(monkeypatch):
    seen = _spy(monkeypatch)
    monkeypatch.chdir(CORE.project_start())
    P.default_asked_ok("ASKED:2026-01-01T00:00Z")
    assert seen == [os.getcwd()]
