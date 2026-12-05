"""The `Last recorded sync` status line of .claude/commands/docs-sync.md, run as written (review 86724b55.1).

Three branches: no state file, a valid one, and a malformed one. The line is cut out of the command file, so an edit to it is the thing under test.
"""

from __future__ import annotations

import pathlib
import re
import subprocess

import pytest

COMMAND = pathlib.Path(__file__).resolve().parents[2] / "commands" / "docs-sync.md"


def _status_line():
    for line in COMMAND.read_text(encoding="utf-8").splitlines():
        if line.startswith("- Last recorded sync:"):
            found = re.search(r"!`(.*)`\s*$", line)
            assert found, "the status line no longer carries a !`...` command: %s" % line
            return found.group(1)
    raise AssertionError("docs-sync.md has no `Last recorded sync` line")


def _run(cwd):
    return subprocess.run(
        ["bash", "-c", _status_line()], cwd=cwd, capture_output=True, text=True, check=False
    )


def _state(tmp_path, text):
    path = tmp_path / ".ci/config/docs-sync-state.json"
    path.parent.mkdir(parents=True)
    path.write_text(text, encoding="utf-8")


def test_a_missing_state_file_reads_none_recorded(tmp_path):
    got = _run(tmp_path)
    assert got.stdout.strip() == "none recorded", (got.stdout, got.stderr)


def test_a_valid_state_file_prints_commit_time_and_scope(tmp_path):
    _state(
        tmp_path, '{"lastSync": {"commit": "abc123", "at": "2026-12-01T10:00Z", "scope": "full"}}'
    )
    got = _run(tmp_path)
    assert got.stdout.strip() == "abc123 2026-12-01T10:00Z full", (got.stdout, got.stderr)


@pytest.mark.parametrize("text", ["{not json", '{"other": 1}'])
def test_a_broken_state_file_says_repair_it_instead_of_none_recorded(tmp_path, text):
    _state(tmp_path, text)
    got = _run(tmp_path)
    assert "state file UNREADABLE" in got.stdout, (got.stdout, got.stderr)
    assert "none recorded" not in got.stdout
