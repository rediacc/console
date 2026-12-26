"""A failed git or gh read in `rediacc_ci.dev.worktree` is reported, never taken as an empty answer.

Each failure case has a control that runs the same call against a healthy repository and stays silent.
"""

from __future__ import annotations

import subprocess
from typing import Any, cast

import pytest

from rediacc_ci.dev import worktree

REAL_RUN = subprocess.run


def _git(root, *args):
    REAL_RUN(["git", "-C", str(root), *args], check=True, capture_output=True)


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    _git(root, "init", "-q")
    return root


def _timeout_every_git(monkeypatch):
    def fake(argv, *_args, **kwargs):
        assert "timeout" in kwargs, "unbounded call: %s" % argv
        raise subprocess.TimeoutExpired(argv, kwargs["timeout"])

    monkeypatch.setattr(subprocess, "run", fake)


def test_control_clean_repo_reads_as_empty_without_raising(repo):
    assert worktree.dirty_paths(repo) == []
    (repo / "x.txt").write_text("x")
    assert worktree.dirty_paths(repo) == ["?? x.txt"]
    assert worktree.listed_worktrees(repo) == [str(repo)]


def test_dirty_paths_raises_when_status_fails(tmp_path):
    with pytest.raises(worktree.GitReadError, match="status"):
        worktree.dirty_paths(tmp_path / "not-a-repository")


def test_dirty_paths_raises_when_status_times_out(repo, monkeypatch):
    _timeout_every_git(monkeypatch)
    with pytest.raises(worktree.GitReadError, match="timed out"):
        worktree.dirty_paths(repo)


def test_listed_worktrees_raises_when_the_listing_fails(tmp_path):
    with pytest.raises(worktree.GitReadError):
        worktree.listed_worktrees(tmp_path / "missing")


def test_pr_merged_at_tip_raises_when_gh_fails(repo, monkeypatch):
    monkeypatch.setattr(
        subprocess,
        "run",
        lambda argv, *_a, **_k: subprocess.CompletedProcess(argv, 4, "", "gh: not logged in"),
    )
    with pytest.raises(worktree.GitReadError, match="not logged in"):
        worktree.pr_merged_at_tip(repo, "0101-1")


def test_control_list_submodules_without_gitmodules_is_empty(repo):
    assert worktree.list_submodules(repo) == []


def test_list_submodules_raises_when_git_config_times_out(repo, monkeypatch):
    _timeout_every_git(monkeypatch)
    with pytest.raises(worktree.GitReadError):
        worktree.list_submodules(repo)


def test_main_stops_a_command_whose_git_read_failed(monkeypatch, capsys):
    def boom(_args):
        raise worktree.GitReadError("git status failed: boom")

    monkeypatch.setitem(worktree.COMMANDS, "remove", boom)
    assert worktree.main(["remove", "x"]) == 1
    assert "a git read failed: git status failed: boom" in capsys.readouterr().err


def test_prune_keeps_a_worktree_whose_status_cannot_be_read(tmp_path, monkeypatch, capsys):
    base = tmp_path / ".worktrees"
    (base / "w1").mkdir(parents=True)
    removed: list[Any] = []
    monkeypatch.setattr(worktree, "_have", lambda _tool: True)
    monkeypatch.setattr(worktree.paths, "repo_root", lambda: tmp_path)
    monkeypatch.setattr(worktree, "worktree_base", lambda: base)
    monkeypatch.setattr(worktree, "sync_main_repo", lambda _root: None)
    monkeypatch.setattr(worktree, "base_ref", lambda _root: "main")
    monkeypatch.setattr(worktree, "listed_worktrees", lambda _root: [str(base / "w1")])
    monkeypatch.setattr(worktree, "current_branch", lambda _path: "0101-1")
    monkeypatch.setattr(worktree, "pr_merged_at_tip", lambda _root, _branch: True)

    def unreadable(_path):
        raise worktree.GitReadError("git status failed: index.lock")

    monkeypatch.setattr(worktree, "dirty_paths", unreadable)
    monkeypatch.setattr(worktree, "remove_worktree", lambda *a: cast("Any", removed).append(a) or 0)
    monkeypatch.setattr(worktree, "_git", lambda *_a: (0, ""))
    assert worktree.cmd_prune([]) == 0
    assert removed == []
    assert "kept, a read failed: git status failed: index.lock" in capsys.readouterr().out


def test_control_prune_removes_a_clean_merged_worktree(tmp_path, monkeypatch, capsys):
    base = tmp_path / ".worktrees"
    (base / "w1").mkdir(parents=True)
    removed: list[Any] = []
    monkeypatch.setattr(worktree, "_have", lambda _tool: True)
    monkeypatch.setattr(worktree.paths, "repo_root", lambda: tmp_path)
    monkeypatch.setattr(worktree, "worktree_base", lambda: base)
    monkeypatch.setattr(worktree, "sync_main_repo", lambda _root: None)
    monkeypatch.setattr(worktree, "base_ref", lambda _root: "main")
    monkeypatch.setattr(worktree, "listed_worktrees", lambda _root: [str(base / "w1")])
    monkeypatch.setattr(worktree, "current_branch", lambda _path: "0101-1")
    monkeypatch.setattr(worktree, "pr_merged_at_tip", lambda _root, _branch: True)
    monkeypatch.setattr(worktree, "dirty_paths", lambda _path: [])
    monkeypatch.setattr(worktree, "remove_worktree", lambda *a: cast("Any", removed).append(a) or 0)
    monkeypatch.setattr(worktree, "_git", lambda *_a: (0, ""))
    assert worktree.cmd_prune([]) == 0
    assert len(removed) == 1
    assert "a read failed" not in capsys.readouterr().out
