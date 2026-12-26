"""The Stop hook's GitLab backup trigger (`wl_checks.gitlab_backup_tick`, operator ruling ASKED:2026-12-16T09:07Z): a stop starts the backup in the background when it is due, never beside a live run, and speaks only when the last run failed."""

from __future__ import annotations

import fcntl
import json
import os
import subprocess

import wl_checks


def _repo(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    return tmp_path, tmp_path / ".git"


def _spy(monkeypatch):
    started = []
    monkeypatch.setattr(wl_checks.subprocess, "Popen", lambda argv, **_kw: started.append(argv))
    return started


def test_a_first_stop_starts_the_backup_and_says_nothing(tmp_path, monkeypatch):
    root, _common = _repo(tmp_path)
    started = _spy(monkeypatch)
    assert wl_checks.gitlab_backup_tick(root) is None
    assert len(started) == 1
    assert "rediacc_ci.dev.gitlab_backup" in started[0]
    assert "--run" in started[0]


def test_a_recent_ok_run_starts_nothing_and_says_nothing(tmp_path, monkeypatch):
    root, common = _repo(tmp_path)
    (common / wl_checks.GITLAB_BACKUP_LAST).write_text(
        json.dumps({"ts": "t", "ok": True, "errors": []})
    )
    started = _spy(monkeypatch)
    assert wl_checks.gitlab_backup_tick(root) is None
    assert started == []


def test_an_old_run_starts_the_next_one(tmp_path, monkeypatch):
    root, common = _repo(tmp_path)
    last = common / wl_checks.GITLAB_BACKUP_LAST
    last.write_text(json.dumps({"ts": "t", "ok": True, "errors": []}))
    old = last.stat().st_mtime - wl_checks.GITLAB_BACKUP_EVERY_S - 1
    os.utime(last, (old, old))
    started = _spy(monkeypatch)
    assert wl_checks.gitlab_backup_tick(root) is None
    assert len(started) == 1


def test_a_failed_run_is_reported(tmp_path, monkeypatch):
    root, common = _repo(tmp_path)
    (common / wl_checks.GITLAB_BACKUP_LAST).write_text(
        json.dumps(
            {"ts": "2026-12-16T09:00:00+00:00", "ok": False, "errors": ["console: rejected"]}
        )
    )
    _spy(monkeypatch)
    text = wl_checks.gitlab_backup_tick(root)
    assert "GITLAB BACKUP FAILED" in (text or "")
    assert "console: rejected" in text


def test_a_live_run_is_never_started_twice(tmp_path, monkeypatch):
    root, common = _repo(tmp_path)
    started = _spy(monkeypatch)
    with (common / wl_checks.GITLAB_BACKUP_LOCK).open("a") as held:
        fcntl.flock(held, fcntl.LOCK_EX)
        assert wl_checks.gitlab_backup_tick(root) is None
    assert started == []


def test_a_fixture_stop_starts_no_real_backup_child(wl):
    """CONTROL: a `wlfix` stop ran the real `rediacc_ci.dev.gitlab_backup --run` detached, whose failure landed in `last.json` after a timing-dependent delay; a later stop then spoke `GITLAB BACKUP FAILED`, wrote `agent/ledgers/effort-outcomes.jsonl` into the fixture repo and put it in the judge's fix-set, which flapped `test_wl_judge_fixset_scope`."""
    wl.say("done for now\n\n## Remaining\n- #wr01 rides the writer")
    wl.brief_now()
    wl.hand_now()
    wl.reg_repo()
    wl.run()
    out = wl.proj / ".git" / wl_checks.GITLAB_BACKUP_OUT
    assert not out.exists(), "a fixture stop started the real GitLab backup"
