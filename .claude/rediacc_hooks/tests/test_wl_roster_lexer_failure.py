"""A lexer failure inside the roster's Bash write reader is said, not swallowed (PLAN-silent-failure-sweep SF10, operator ruling ASKED:2026-12-06T21:26Z).

`bash_write_paths`, `_script_args` and `_python_text` keep their safe answer when `shellscan` raises (no path, no argument, no program text: a command that cannot be read proves no write), and each now names the exception type and message on stderr once per process, so a broken lexer no longer reads as "no writer wrote anything". Every case fails on the waived handlers, which printed nothing.
"""

from __future__ import annotations

import json
import types

import pytest

from rediacc_hooks.tests import wlfix

R = wlfix.import_wl("wl_roster")


class BrokenLexer:
    """A `shellscan` whose every entry raises, as a lexer bug or a broken import path would."""

    def _analyse(self, _cmd):
        raise RuntimeError("lexer table lost")

    def write_targets(self, _cmd):
        raise RuntimeError("lexer table lost")

    def program_parse(self, _base, _argv):
        raise KeyError("no grammar for python3")

    def interpreter_program(self, _run, _cmd, _cwd):
        raise OSError("script unreadable")


@pytest.fixture(autouse=True)
def quiet(monkeypatch):
    monkeypatch.setattr(R, "_SAID", set(), raising=False)


def test_bash_write_paths_names_the_lexer_failure_and_keeps_the_empty_set(
    monkeypatch, tmp_path, capsys
):
    monkeypatch.setattr(R, "_shellscan", BrokenLexer)
    assert R.bash_write_paths("echo x > docs/a.md", str(tmp_path), str(tmp_path)) == set()
    err = capsys.readouterr().err
    assert "wl_roster: the Bash write read failed (RuntimeError: lexer table lost)" in err
    assert "counts as writing nothing" in err


def test_a_failed_lexer_import_is_named_too(monkeypatch, tmp_path, capsys):
    def gone():
        raise ImportError("No module named rediacc_hooks.shellscan")

    monkeypatch.setattr(R, "_shellscan", gone)
    assert R.bash_write_paths("rm docs/a.md", str(tmp_path), str(tmp_path), strict=True) == set()
    assert "ImportError: No module named rediacc_hooks.shellscan" in capsys.readouterr().err


def test_the_same_failure_is_said_once_per_process(monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(R, "_shellscan", BrokenLexer)
    for cmd in ("echo x > a.md", "echo y > b.md", "rm c.md"):
        assert R.bash_write_paths(cmd, str(tmp_path), str(tmp_path)) == set()
    assert capsys.readouterr().err.count("the Bash write read failed") == 1


def test_control_a_readable_command_prints_nothing(tmp_path, capsys):
    assert R.bash_write_paths("echo x > docs/a.md", str(tmp_path), str(tmp_path)) == {"docs/a.md"}
    assert capsys.readouterr().err == ""


def test_script_args_names_the_parse_failure_and_keeps_no_argument(capsys):
    run = types.SimpleNamespace(name="python3", argv=["tool.py", "out.json"])
    assert R._script_args(run, BrokenLexer()) == []
    err = capsys.readouterr().err
    assert "wl_roster: the script-argument read failed (KeyError: 'no grammar for python3')" in err


def test_python_text_names_the_read_failure_and_keeps_the_empty_program(capsys):
    run = types.SimpleNamespace(name="python3", argv=["tool.py"])
    assert R._python_text(BrokenLexer(), run, "python3 tool.py", "/x") == ""
    err = capsys.readouterr().err
    assert "wl_roster: the Python program read failed (OSError: script unreadable)" in err


def test_a_transcript_read_still_returns_its_edit_tool_paths(monkeypatch, tmp_path, capsys):
    """The caller's safe result: the Stop hook's edit set loses only the Bash route, and the read completes."""
    monkeypatch.setattr(R, "_shellscan", BrokenLexer)

    def call(name, inp):
        return {
            "type": "assistant",
            "cwd": str(tmp_path),
            "message": {"content": [{"type": "tool_use", "name": name, "input": inp}]},
        }

    rows = [
        call("Bash", {"command": "echo x > docs/a.md"}),
        call("Edit", {"file_path": str(tmp_path / "src" / "b.py")}),
    ]
    jsonl = tmp_path / "agent-a1.jsonl"
    jsonl.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    assert R.edit_paths(jsonl, str(tmp_path)) == {"src/b.py"}
    assert "RuntimeError: lexer table lost" in capsys.readouterr().err
