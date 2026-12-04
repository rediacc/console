"""`./run.sh worktree commit --msg <file> -- <paths>` in throwaway repositories (PLAN-landing-all WC1)."""

from __future__ import annotations

import os
import pathlib
import subprocess
import sys
import types

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import worktree_commit as wc
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.tests.test_dev_worktree_lease import (
    TRAILERS,
    _hermetic,
    age_record,
    make_repo,
    real_hooks,
)


@pytest.fixture(scope="module", autouse=True)
def hermetic_git(tmp_path_factory):
    patch = pytest.MonkeyPatch()
    _hermetic(patch, tmp_path_factory)
    yield
    patch.undo()


@pytest.fixture
def leased(tmp_path, monkeypatch):
    monkeypatch.setattr(lease, "_run_seed", lambda *_args: None)
    monkeypatch.setattr(lease, "_verify", lambda *_args: None)
    repo = make_repo(tmp_path.resolve())
    tree = pathlib.Path(lease.make_lease(repo.root, name="w"))
    age_record(repo.root, "w")
    real_hooks(repo)
    return repo, tree


def run_commit(cwd, *args):
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", "commit", *args],
        cwd=str(cwd),
        env={**os.environ, "PYTHONPATH": str(paths.CI_DIR)},
        capture_output=True,
        text=True,
        check=False,
    )


def message(tmp_path, body):
    path = tmp_path / "msg.txt"
    path.write_text(body, encoding="utf-8")
    return str(path)


def test_commit_in_a_lease_commits_exactly_the_named_paths(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    spike.write(tree / "b.txt", "b\n")
    msg = message(tmp_path, "feat: a\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-only", "--format=", "HEAD") == "a.txt"
    assert spike.must(tree, "status", "--porcelain") == "?? b.txt"


def test_commit_keeps_every_commit_hook_so_a_missing_plan_box_is_refused(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    msg = message(tmp_path, "feat: a\n\nPR-TASK: 1f877343\n")
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode != 0
    assert "Plan-Box" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_commit_outside_a_lease_refuses_and_writes_nothing(tmp_path):
    repo = make_repo(tmp_path.resolve())
    spike.write(repo.root / "a.txt", "a\n")
    before = spike.must(repo.root, "rev-parse", "HEAD")
    msg = message(tmp_path, "feat: a\n\n%s" % TRAILERS)
    result = run_commit(repo.root, "--msg", msg, "--", "a.txt")
    assert result.returncode == 1
    assert "no lease tree" in result.stderr
    assert spike.must(repo.root, "rev-parse", "HEAD") == before
    assert spike.must(repo.root, "status", "--porcelain") == "?? a.txt"


def test_commit_with_no_paths_refuses_and_stages_nothing(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    msg = message(tmp_path, "feat: a\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg)
    assert result.returncode == 1
    assert "paths" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt"


def test_commit_with_a_missing_message_file_refuses_and_stages_nothing(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    result = run_commit(tree, "--msg", str(tmp_path / "absent.txt"), "--", "a.txt")
    assert result.returncode == 1
    assert "does not exist" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == "?? a.txt"


IDENTITY_ENV = ("GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL")


def test_commit_author_and_committer_are_the_configured_identity(leased, tmp_path, monkeypatch):
    """With no identity in the environment the commit carries `user.email`, never the fixture helper's `spike@example.invalid` (PR-TASK 29d3123a: 79 of 400 commits on 1121-1 carried it)."""
    repo, tree = leased
    spike.must(repo.root, "config", "user.name", "Dev Person")
    spike.must(repo.root, "config", "user.email", "dev@rediacc.test")
    for key in IDENTITY_ENV:
        monkeypatch.delenv(key, raising=False)
    spike.write(tree / "a.txt", "a\n")
    msg = message(tmp_path, "feat: a\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "log", "-1", "--format=%an <%ae> / %cn <%ce>") == (
        "Dev Person <dev@rediacc.test> / Dev Person <dev@rediacc.test>"
    )


def test_commit_keeps_an_identity_the_environment_sets(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "a.txt", "a\n")
    msg = message(tmp_path, "feat: a\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "a.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "log", "-1", "--format=%ae %ce") == "t@example.test t@example.test"


def test_commit_step_that_times_out_is_a_refusal_not_a_traceback(
    leased, tmp_path, monkeypatch, capsys
):
    _repo, tree = leased
    monkeypatch.chdir(tree)

    def hang(*_args, **_kwargs):
        raise subprocess.TimeoutExpired(cmd="git", timeout=1)

    monkeypatch.setattr(
        wc.spike, "load_commit_policy", lambda: types.SimpleNamespace(lease_root=lambda _cwd: True)
    )
    monkeypatch.setattr(wc.subprocess, "run", hang)
    (tree / "f.txt").write_text("x", encoding="utf-8")
    code = wc.cmd_commit(["--msg", message(tmp_path, "feat: x\n"), "--", "f.txt"])
    assert code == 1
    err = capsys.readouterr().err
    assert "timed out" in err
    # The add timed out first here, so no commit can exist yet and no warning is owed.
    assert "may already have written" not in err


def test_commit_timeout_after_the_add_warns_the_commit_may_exist(
    leased, tmp_path, monkeypatch, capsys
):
    """The commit step is killed after git may have written the commit: a retry could make a second one, so the message says to read the log first."""
    _repo, tree = leased
    monkeypatch.chdir(tree)
    seen = []

    def run(argv, **_kwargs):
        seen.append(argv[1])
        if argv[1] == "commit":
            raise subprocess.TimeoutExpired(cmd="git", timeout=1)
        return subprocess.CompletedProcess(argv, 0, "", "")

    monkeypatch.setattr(
        wc.spike, "load_commit_policy", lambda: types.SimpleNamespace(lease_root=lambda _cwd: True)
    )
    monkeypatch.setattr(wc.subprocess, "run", run)
    code = wc.cmd_commit(["--msg", message(tmp_path, "feat: x\n"), "--", "f.txt"])
    assert code == 1
    assert [v for v in seen if v != "ls-files"][:2] == ["add", "commit"]
    assert "may already have written" in capsys.readouterr().err


def test_commit_of_a_git_rm_deleted_path_goes_through_and_stages_nothing_unnamed(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "gone.txt", "g\n")
    spike.write(tree / "keep.txt", "k\n")
    seed = message(tmp_path, "feat: seed\n\n%s" % TRAILERS)
    assert run_commit(tree, "--msg", seed, "--", "gone.txt", "keep.txt").returncode == 0
    spike.must(tree, "rm", "-q", "--", "gone.txt")
    spike.write(tree / "keep.txt", "changed\n")
    msg = message(tmp_path, "chore: drop gone\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "gone.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-status", "--format=", "HEAD") == "D\tgone.txt"
    assert spike.must(tree, "status", "--porcelain") == "M keep.txt"


def test_a_timeout_in_the_deletion_probe_is_a_clean_refusal(leased, tmp_path, monkeypatch, capsys):
    """The ls-files probe for a path absent from disk sits under the same timeout handling as add and commit."""
    _repo, tree = leased
    monkeypatch.chdir(tree)

    def hang(*_argv, **_kwargs):
        raise subprocess.TimeoutExpired(cmd="git", timeout=1)

    monkeypatch.setattr(
        wc.spike, "load_commit_policy", lambda: types.SimpleNamespace(lease_root=lambda _cwd: True)
    )
    monkeypatch.setattr(wc.subprocess, "run", hang)
    code = wc.cmd_commit(["--msg", message(tmp_path, "feat: x\n"), "--", "absent.txt"])
    assert code == 1
    assert "refused: git ls-files timed out" in capsys.readouterr().err


def test_commit_of_a_path_deleted_without_git_rm_records_the_deletion(leased, tmp_path):
    _repo, tree = leased
    spike.write(tree / "gone.txt", "g\n")
    seed = message(tmp_path, "feat: seed\n\n%s" % TRAILERS)
    assert run_commit(tree, "--msg", seed, "--", "gone.txt").returncode == 0
    (tree / "gone.txt").unlink()
    msg = message(tmp_path, "chore: drop gone\n\n%s" % TRAILERS)
    result = run_commit(tree, "--msg", msg, "--", "gone.txt")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "show", "--name-status", "--format=", "HEAD") == "D\tgone.txt"
