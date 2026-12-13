"""The `commit-msg` refusal of a `Co-Authored-By:` trailer (CLAUDE.md rule 1: console is public, no Co-Authored-By line).

THE CONTROL is the clean message: it passes the same hook, so the refusal is the trailer's and nothing else's.
"""

from __future__ import annotations

import importlib.util
import pathlib

HOOKS = pathlib.Path(__file__).resolve().parents[1]
BODY = "fix(x): a change\n\nVerification: t rc=0\n\nPR-TASK: a43284ad\n"
TRAILER = "Co-Authored-By: Claude <noreply@anthropic.com>\n"


def _githooks():
    spec = importlib.util.spec_from_file_location(
        "githooks_coauthor_under_test", HOOKS / "git" / "githooks.py"
    )
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def _run(tmp_path: pathlib.Path, text: str, capsys) -> tuple[int, str]:
    f = tmp_path / "MSG"
    f.write_text(text, encoding="utf-8")
    capsys.readouterr()
    rc = _githooks().commit_msg([str(f)])
    return rc, capsys.readouterr().err


def test_trailer_is_refused(tmp_path, capsys):
    rc, err = _run(tmp_path, BODY + "\n" + TRAILER, capsys)
    assert rc == 1
    assert "Co-Authored-By" in err


def test_lowercase_spelling_is_refused(tmp_path, capsys):
    rc, err = _run(tmp_path, BODY + "\nco-authored-by: A <a@b.c>\n", capsys)
    assert rc == 1
    assert "Co-Authored-By" in err


def test_comment_line_is_not_a_trailer(tmp_path, capsys):
    _rc, err = _run(tmp_path, BODY + "\n# " + TRAILER, capsys)
    assert "Co-Authored-By" not in err


def test_control_clean_message_is_not_refused_for_it(tmp_path, capsys):
    _rc, err = _run(tmp_path, BODY, capsys)
    assert "Co-Authored-By" not in err
