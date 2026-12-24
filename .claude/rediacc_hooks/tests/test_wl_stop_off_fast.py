"""The Stop hook's off switch: `effort: off` in agent/plans/QUEUE.md makes it exit at once with one line (operator order 2026-12-09, #5fdb441a), but only when the `--queue-set` verb wrote that line (operator ruling 2026-12-09 on review finding 631de287.1): the verb leaves a marker under the git common dir holding the off line's sha256, and a line the marker does not match runs every check."""

import hashlib
import importlib
import importlib.util
import json
import os
import pathlib
import subprocess
import time

import pytest

STOP = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop"
HOOK = STOP / "worklist.py"
MARKER = "rediacc-stop-off.json"


def _load():
    spec = importlib.util.spec_from_file_location("worklist_off_fast", HOOK)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _repo(tmp_path, effort_line):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "QUEUE.md").write_text(
        "# Queue\n\n## Settings\n\n```stop-hook\n%s\n```\n" % effort_line, encoding="utf-8"
    )
    return tmp_path


def _stamp(repo, line):
    """A marker as the verb writes it, for `line`."""
    (repo / ".git" / MARKER).write_text(
        json.dumps({"line_sha256": hashlib.sha256(line.encode("utf-8")).hexdigest()}),
        encoding="utf-8",
    )


@pytest.fixture
def cli(tmp_path, monkeypatch):
    """wl_cli with the project at a fresh repo, its identity check and in-flight refresh stubbed: the verb's own write path, end to end."""
    repo = _repo(tmp_path, "effort: on")
    monkeypatch.syspath_prepend(str(STOP))
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(repo))
    monkeypatch.chdir(repo)
    importlib.import_module("worklist")  # binds wl_cli's host names (C and the siblings)
    mod = importlib.import_module("wl_cli")
    monkeypatch.setattr(mod, "_identity_or_die", lambda *_a: None)
    monkeypatch.setattr(mod, "_refresh_inflight", lambda *_a: None)
    return mod, repo.resolve()


def test_the_verb_writing_off_reads_as_off(cli):
    mod, repo = cli
    mod._queue_set_cli(["--queue-set", "abcdef12", "effort=off", "--", "pause:", "test"])
    assert (repo / ".git" / MARKER).is_file()
    assert _load()._effort_off(repo / "agent") is True


def test_the_verb_writing_on_removes_the_marker(cli):
    mod, repo = cli
    mod._queue_set_cli(["--queue-set", "abcdef12", "effort=off", "--", "pause:", "test"])
    mod._queue_set_cli(["--queue-set", "abcdef12", "effort=on"])
    assert not (repo / ".git" / MARKER).exists()
    assert _load()._effort_off(repo) is False


def test_re_running_the_verb_on_an_unchanged_off_line_writes_the_marker(cli):
    mod, repo = cli
    mod._queue_set_cli(["--queue-set", "abcdef12", "effort=off", "--", "pause:", "test"])
    (repo / ".git" / MARKER).unlink()
    assert _load()._effort_off(repo) is False
    mod._queue_set_cli(["--queue-set", "abcdef12", "effort=off", "--", "pause:", "test"])
    assert _load()._effort_off(repo) is True


def test_an_off_line_with_a_matching_marker_reads_as_off(tmp_path):
    repo = _repo(tmp_path, "effort: off -- pause: test")
    _stamp(repo, "effort: off -- pause: test")
    assert _load()._effort_off(repo / "agent") is True


def test_a_hand_written_off_line_with_no_marker_reads_as_not_off(tmp_path):
    repo = _repo(tmp_path, "effort: off -- pause: test")
    assert _load()._effort_off(repo / "agent") is False


def test_a_hand_changed_off_line_with_a_stale_marker_reads_as_not_off(tmp_path):
    repo = _repo(tmp_path, "effort: off -- pause: other")
    _stamp(repo, "effort: off -- pause: test")
    assert _load()._effort_off(repo) is False


def test_an_unreadable_marker_reads_as_not_off(tmp_path):
    repo = _repo(tmp_path, "effort: off -- pause: test")
    (repo / ".git" / MARKER).write_text("{not json", encoding="utf-8")
    assert _load()._effort_off(repo) is False


def test_a_worktree_checkout_reads_the_common_dir_marker(tmp_path):
    repo = _repo(tmp_path / "main", "effort: off -- pause: test")
    subprocess.run(["git", "-C", str(repo), "add", "-A"], check=True)
    subprocess.run(
        ["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "x"],
        check=True,
    )
    other = tmp_path / "other"
    subprocess.run(["git", "-C", str(repo), "worktree", "add", "-q", str(other)], check=True)
    _stamp(repo, "effort: off -- pause: test")
    assert _load()._effort_off(other) is True
    os.unlink(repo / ".git" / MARKER)
    assert _load()._effort_off(other) is False


def test_control_effort_on_reads_as_not_off(tmp_path):
    repo = _repo(tmp_path, "effort: on -- test")
    _stamp(repo, "effort: on -- test")
    assert _load()._effort_off(repo) is False


def test_control_a_missing_queue_reads_as_not_off(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    assert _load()._effort_off(tmp_path) is False


def test_control_a_non_utf8_queue_reads_as_not_off(tmp_path):
    repo = _repo(tmp_path, "effort: off")
    _stamp(repo, "effort: off")
    (repo / "agent" / "plans" / "QUEUE.md").write_bytes(b"effort: off \xff\xfe\n")
    assert _load()._effort_off(repo) is False


def test_a_sprint_ends_by_itself_and_a_pause_does_not(tmp_path):
    """A session that died in a sprint would leave every later one without a hook (review finding 9abbe868.1)."""
    mod = _load()
    sprint = "effort: off -- pause: /r-sprint 2026-12-24T09:00Z all"
    pause = "effort: off -- pause: /r-pause restart"

    def off(line, age_s):
        repo = _repo(tmp_path / ("%s%s" % (len(line), age_s)), line)
        written = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(time.time() - age_s))
        body = {"line_sha256": hashlib.sha256(line.encode()).hexdigest(), "written": written}
        (repo / ".git" / MARKER).write_text(json.dumps(body), encoding="utf-8")
        return mod._effort_off(str(repo))

    assert off(sprint, 60)
    assert off(sprint, mod.SPRINT_OFF_S - 60)
    assert not off(sprint, mod.SPRINT_OFF_S + 60)
    assert not off(sprint, -3600), "a stamp from the future is no fresh one"
    assert off(pause, 30 * 86400)


def test_a_sprint_marker_without_a_readable_time_does_not_count(tmp_path):
    line = "effort: off -- pause: /r-sprint now all"
    repo = _repo(tmp_path, line)
    _stamp(repo, line)
    assert not _load()._effort_off(str(repo))


def test_the_verb_renews_a_sprint(cli):
    """The same command again writes a new time, which is how a long sprint stays off."""
    mod, repo = cli
    argv = ["--queue-set", "abcdef12", "effort=off", "--", "pause:", "/r-sprint", "all"]
    mod._queue_set_cli(argv)
    marker = repo / ".git" / MARKER
    body = json.loads(marker.read_text(encoding="utf-8"))
    body["written"] = "2026-01-01T00:00:00Z"
    marker.write_text(json.dumps(body), encoding="utf-8")
    assert not _load()._effort_off(str(repo))
    mod._queue_set_cli(argv)
    assert _load()._effort_off(str(repo))
