"""wl_liveproof.lead_transcript locates the lead transcript from the project start, never the process cwd."""

from __future__ import annotations

import os

from rediacc_hooks.tests import wlfix

LP = wlfix.import_wl("wl_liveproof")
CORE = wlfix.import_wl("wl_core")
ROSTER = wlfix.import_wl("wl_roster")


def _spy(monkeypatch):
    seen = []

    def fake(cwd, _sid):
        seen.append(cwd)

    monkeypatch.setattr(ROSTER, "session_subagents_dir", fake)
    monkeypatch.setattr(CORE, "resolve_session_id", lambda *_a, **_k: "sid")
    return seen


def test_lead_transcript_reads_the_project_start_not_cwd(monkeypatch, tmp_path):
    seen = _spy(monkeypatch)
    wrong = tmp_path / "elsewhere"
    wrong.mkdir()
    monkeypatch.chdir(wrong)
    assert LP.lead_transcript("me") is None
    assert seen == [str(CORE.project_start())]
    assert seen[0] != str(wrong)


def test_lead_transcript_control_cwd_is_the_project_root(monkeypatch):
    seen = _spy(monkeypatch)
    monkeypatch.chdir(CORE.project_start())
    LP.lead_transcript("me")
    assert seen == [os.getcwd()]
