"""`wl_reggate._diff_tree_files` names an error behind its empty answer (SF10 of the silent-failure sweep).

`C._git` answers "" for every git failure, so `[]` normally means "no files" or "not a tree-ish". The two handlers here only ever see a programming error, and both callers in wl_checks run under `contextlib.suppress(Exception)`, so a raise would vanish there. Each arm keeps `[]` and writes one stderr line naming the exception.
"""

from __future__ import annotations

import sys

import wl_reggate as RG

SHA = "abc1234"


def test_a_raising_first_probe_is_named_and_lists_no_files(monkeypatch, capsys, tmp_path):
    def boom(*_a):
        raise RuntimeError("git-boom")

    monkeypatch.setattr(RG.C, "_git", boom)
    assert RG._diff_tree_files(tmp_path, SHA) == []
    assert (
        "wl_reggate: diff-tree of %s failed, no files listed (RuntimeError: git-boom)" % SHA
        in capsys.readouterr().err
    )


def test_a_raising_root_retry_is_named_and_lists_no_files(monkeypatch, capsys, tmp_path):
    def root_boom(_root, *args):
        if "--root" in args:
            raise RuntimeError("root-boom")
        return ""

    monkeypatch.setattr(RG.C, "_git", root_boom)
    assert RG._diff_tree_files(tmp_path, SHA) == []
    assert "diff-tree of %s failed, no files listed (RuntimeError: root-boom)" % SHA in (
        capsys.readouterr().err
    )
    # The callers' safe answers: no gate-maintenance hint, and the fix-set falls back to the working tree's status.
    assert RG.gate_only_fixset(tmp_path, [SHA]) is False
    assert RG.fixset_files(tmp_path, [SHA]) == ([], "status-fallback")


def test_a_missing_stderr_keeps_the_answer(monkeypatch, tmp_path):
    def boom(*_a):
        raise RuntimeError("git-boom")

    monkeypatch.setattr(RG.C, "_git", boom)
    monkeypatch.setattr(sys, "stderr", None)
    assert RG._diff_tree_files(tmp_path, SHA) == []


def test_a_git_answer_says_nothing(monkeypatch, capsys, tmp_path):
    """CONTROL: an empty git answer and a real file list are both silent."""
    monkeypatch.setattr(RG.C, "_git", lambda _root, *_a: "")
    assert RG._diff_tree_files(tmp_path, SHA) == []
    monkeypatch.setattr(RG.C, "_git", lambda _root, *_a: "a.py\n b.py \n")
    assert RG._diff_tree_files(tmp_path, SHA) == ["a.py", "b.py"]
    assert "wl_reggate:" not in capsys.readouterr().err
