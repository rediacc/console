"""The Stop hook's off switch: `effort: off` in agent/plans/QUEUE.md makes it exit at once with one line (operator order 2026-12-09, #5fdb441a); any other level runs the checks."""

import importlib.util
import pathlib
import subprocess

HOOK = pathlib.Path(__file__).resolve().parents[2] / "hooks" / "stop" / "worklist.py"


def _load():
    spec = importlib.util.spec_from_file_location("worklist_off_fast", HOOK)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _repo(tmp_path, effort_line):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    (plans / "QUEUE.md").write_text(
        "# Queue\n\n## Settings\n\n%s\n" % effort_line, encoding="utf-8"
    )
    return tmp_path


def test_effort_off_reads_as_off(tmp_path):
    repo = _repo(tmp_path, "effort: off -- pause: test")
    assert _load()._effort_off(repo / "agent") is True


def test_control_effort_on_reads_as_not_off(tmp_path):
    repo = _repo(tmp_path, "effort: on -- test")
    assert _load()._effort_off(repo) is False


def test_control_a_missing_queue_reads_as_not_off(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    assert _load()._effort_off(tmp_path) is False


def test_control_a_non_utf8_queue_reads_as_not_off(tmp_path):
    repo = _repo(tmp_path, "effort: off")
    (repo / "agent" / "plans" / "QUEUE.md").write_bytes(b"effort: off \xff\xfe\n")
    assert _load()._effort_off(repo) is False
