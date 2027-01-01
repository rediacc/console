"""The judge log moves into the ledger directory with its history (review b770f3d2.1): the streak survives the relocation."""

from __future__ import annotations

import json

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_retro import ledger_world

J = wlfix.import_wl("wl_judge")


def _rows(*verdicts):
    return "".join(
        json.dumps({"ts": n, "verdict": v, "reason": "r"}) + "\n" for n, v in enumerate(verdicts)
    )


def test_a_history_in_the_old_file_keeps_its_streak_after_the_move(tmp_path, monkeypatch):
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    legacy = worklist.with_suffix(".judge-deadbeef.jsonl")
    legacy.write_text(_rows("stop", "continue", "continue", "continue"))
    path = J.judge_log_path(worklist, "deadbeef")
    assert path.parent == repo / ".git" / "rediacc-worklist"
    assert J.continue_streak(path) == 3
    assert not legacy.exists()
    J.log_verdict(path, "continue", "again")
    assert J.continue_streak(J.judge_log_path(worklist, "deadbeef")) == 4


def test_control_an_existing_new_log_is_not_overwritten_by_the_old_one(tmp_path, monkeypatch):
    repo, worklist = ledger_world(tmp_path, monkeypatch)
    legacy = worklist.with_suffix(".judge-deadbeef.jsonl")
    legacy.write_text(_rows("continue", "continue", "continue"))
    new = repo / ".git" / "rediacc-worklist" / legacy.name
    new.parent.mkdir(parents=True)
    new.write_text(_rows("continue"))
    path = J.judge_log_path(worklist, "deadbeef")
    assert J.continue_streak(path) == 1
    assert legacy.exists()


def test_control_no_history_anywhere_is_a_streak_of_zero(tmp_path, monkeypatch):
    _repo, worklist = ledger_world(tmp_path, monkeypatch)
    assert J.continue_streak(J.judge_log_path(worklist, "deadbeef")) == 0
