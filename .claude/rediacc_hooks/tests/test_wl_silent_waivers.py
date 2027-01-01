"""Stop-path handlers that waived a broken read without a word (sweep a43284ad).

THE CLASS: an `except` on the Stop path whose body returns a pass verdict ([], {}, None, False) for a read that FAILED, so a check gone blind reads as a quiet one. The fix keeps the verdict (a read never takes the stop down) and names the failure: `wl_common.name_failure` on stderr for modules that cannot reach wl_checks, `wl_checks.note_read_failure` for the checks the stop already folds into one `check-read-failed` advisory.

Each case plants a real broken input (a corrupt file, a directory where a file should be, a path that is not a repo) and asserts the failure is named; each has a CONTROL where the input is merely absent or sound, which must stay silent so the naming cannot flood.
"""

from __future__ import annotations

import json
import subprocess

import pytest
import wl_checks

from rediacc_hooks.tests import wlfix

COMMON = wlfix.import_wl("wl_common")
CORE = wlfix.import_wl("wl_core")
REPORT = wlfix.import_wl("wl_report")
REVIEW = wlfix.import_wl("wl_review")
CI = wlfix.import_wl("wl_ci")
ROSTER = wlfix.import_wl("wl_roster")


@pytest.fixture(autouse=True)
def fresh():
    COMMON._NAMED_FAILURES.clear()
    wl_checks.READ_FAILURES.clear()
    yield
    wl_checks.READ_FAILURES.clear()


def test_name_failure_is_once_per_site_and_subject(capsys):
    COMMON.name_failure("s", OSError("boom"), "a")
    COMMON.name_failure("s", OSError("boom"), "a")
    COMMON.name_failure("s", OSError("boom"), "b")
    err = capsys.readouterr().err
    assert err.count("s a: read failed (OSError: boom)") == 1
    assert err.count("s b: read failed") == 1


@pytest.fixture
def tasks(tmp_path, monkeypatch):
    d = tmp_path / "tasks"
    d.mkdir()
    monkeypatch.setattr(CORE, "tasks_dir", lambda _sid: str(d))
    CORE._TASKS_DIR_CACHE.clear()
    (d / "1.json").write_text(json.dumps({"id": 1, "status": "pending", "subject": "x"}))
    return d


@pytest.mark.parametrize(
    ("fn", "site"),
    [
        (lambda: CORE.pending_tasks("sess1234"), "wl_core.pending_tasks"),
        (lambda: CORE.actionable_tasks("sess1234"), "wl_core.actionable_tasks"),
        (lambda: CORE.task_statuses("sess1234"), "wl_core.task_statuses"),
    ],
)
def test_task_readers_name_a_corrupt_task_file(tasks, capsys, fn, site):
    (tasks / "2.json").write_text("{not json")
    got = fn()
    assert got  # the sound task still answers: the verdict is kept
    assert "%s %s" % (site, tasks / "2.json") in capsys.readouterr().err


@pytest.mark.usefixtures("tasks")
def test_task_readers_are_silent_on_sound_files(capsys):
    CORE.pending_tasks("sess1234")
    CORE.actionable_tasks("sess1234")
    CORE.task_statuses("sess1234")
    assert capsys.readouterr().err == ""


def test_scan_transcript_names_an_unreadable_transcript(tmp_path, capsys):
    bad = tmp_path / "t.jsonl"
    bad.write_text('{"a":1}\n')
    real = type(bad).open

    def broken(self, *a, **k):
        if self == bad:
            raise PermissionError("EACCES planted")
        return real(self, *a, **k)

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(type(bad), "open", broken)
        ent = ROSTER.scan_transcript(bad, {})
    assert ent["edits"] == 0
    assert "wl_roster.scan_transcript" in capsys.readouterr().err


def test_delivered_ids_names_an_unreadable_transcript(tmp_path, capsys, monkeypatch):
    p = tmp_path / "lead.jsonl"
    p.write_text('{"a":1}\n')
    real = type(p).open

    def broken(self, *a, **k):
        if self == p:
            raise OSError("EIO planted")
        return real(self, *a, **k)

    monkeypatch.setattr(type(p), "open", broken)
    ids, _cur = REPORT.delivered_ids(str(p))
    assert ids == {}
    assert "wl_report.delivered_ids" in capsys.readouterr().err


def test_delivered_ids_is_silent_for_an_absent_transcript(tmp_path, capsys):
    REPORT.delivered_ids(str(tmp_path / "absent.jsonl"))
    assert capsys.readouterr().err == ""


def test_lock_live_names_a_corrupt_lock_but_not_an_absent_one(tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(REVIEW, "state_dir", lambda: tmp_path)
    (tmp_path / "locks").mkdir()
    assert REVIEW.lock_live("deadbeef00") is False
    assert capsys.readouterr().err == ""
    (tmp_path / "locks" / "deadbeef00.lock").write_text("{broken")
    assert REVIEW.lock_live("deadbeef00") is False
    assert "wl_review.lock_live" in capsys.readouterr().err


def test_green_receipt_tree_names_a_corrupt_receipt_but_not_an_absent_one(tmp_path, capsys):
    assert REVIEW.green_receipt_tree(tmp_path) is None
    assert capsys.readouterr().err == ""
    rec = tmp_path / REVIEW.RECEIPT_REL
    rec.parent.mkdir(parents=True)
    rec.write_text("{broken")
    assert REVIEW.green_receipt_tree(tmp_path) is None
    assert "wl_review.green_receipt_tree" in capsys.readouterr().err


def test_ciquick_on_red_names_a_corrupt_receipt_but_not_an_absent_one(tmp_path, capsys):
    live = [{"command": "npm run ci:quick"}]
    assert CI.runs_full_ciquick(live[0]["command"])
    assert CI.ciquick_on_red(tmp_path, live) is None
    assert capsys.readouterr().err == ""
    rec = tmp_path / ".ci" / "cache" / "prepush-receipt.json"
    rec.parent.mkdir(parents=True)
    rec.write_text("{broken")
    assert CI.ciquick_on_red(tmp_path, live) is None
    assert "wl_ci.ciquick_on_red" in capsys.readouterr().err


def test_staged_index_and_dirty_overlap_name_a_git_that_cannot_answer(tmp_path):
    # tmp_path is no repository, so git exits 128: the old code answered [] as if nothing were staged or dirty.
    assert wl_checks.staged_index_paths(tmp_path) == []
    assert "staged-index" in wl_checks.READ_FAILURES
    assert wl_checks.dirty_overlap(tmp_path, [{"commits": {".": ["a" * 40]}}]) == []
    assert "dirty-overlap" in wl_checks.READ_FAILURES


def test_staged_index_is_silent_in_a_real_repo(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    assert wl_checks.staged_index_paths(tmp_path) == []
    assert wl_checks.dirty_overlap(tmp_path, []) == []
    assert wl_checks.READ_FAILURES == {}


def test_vm_check_running_names_a_lock_it_cannot_open_but_not_a_missing_one(tmp_path):
    assert wl_checks.vm_check_running(str(tmp_path / "absent.lock")) is False
    assert wl_checks.READ_FAILURES == {}
    # a path under a regular file: ENOTDIR, a real failure
    f = tmp_path / "file"
    f.write_text("x")
    assert wl_checks.vm_check_running(str(f / "lock")) is False
    assert "vm-check-lock" in wl_checks.READ_FAILURES


def test_plan_owner_names_a_plan_it_cannot_read(tmp_path):
    (tmp_path / "PLAN-x.md").mkdir()  # a directory where the plan file should be
    assert wl_checks.plan_owner(tmp_path, "PLAN-x.md") is None
    assert "plan-owner" in wl_checks.READ_FAILURES


def test_ask_answer_times_names_a_transcript_it_cannot_read(tmp_path):
    assert wl_checks.ask_answer_times("") == []
    assert wl_checks.READ_FAILURES == {}
    assert wl_checks.ask_answer_times(str(tmp_path)) == []  # a directory
    assert "ask-answer-times" in wl_checks.READ_FAILURES


def test_gitlab_backup_tick_names_a_child_that_cannot_start(tmp_path, monkeypatch):
    def boom(*_a, **_k):
        raise OSError("no exec")

    monkeypatch.setattr(wl_checks.C, "_repo_git_dirs", lambda _root: [tmp_path])
    monkeypatch.setattr(wl_checks.subprocess, "Popen", boom)
    assert wl_checks.gitlab_backup_tick(tmp_path) is None
    assert "gitlab-backup-start" in wl_checks.READ_FAILURES
