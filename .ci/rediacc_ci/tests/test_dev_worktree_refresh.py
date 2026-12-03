"""`./run.sh worktree refresh <id>` in throwaway repositories (PLAN-landing-all RF1)."""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import land_phase
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_refresh as refresh_mod
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.tests.test_dev_worktree_lease import (
    SUB,
    TRAILERS,
    _hermetic,
    make_repo,
    run_lease,
)


@pytest.fixture(scope="module", autouse=True)
def hermetic_git(tmp_path_factory):
    patch = pytest.MonkeyPatch()
    _hermetic(patch, tmp_path_factory)
    yield
    patch.undo()


def run_refresh(cwd, *args):
    env = {**os.environ, "PYTHONPATH": str(paths.CI_DIR), paths.ROOT_ENV: str(cwd)}
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.dev.worktree", "refresh", *args],
        cwd=str(paths.CI_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def cut(repo, name="r"):
    result = run_lease(repo.root, "--name", name)
    assert result.returncode == 0, result.stderr
    return pathlib.Path(result.stdout.splitlines()[-1])


def advance_live(repo):
    """A console commit and a submodule commit with its gitlink, on the live branch."""
    sub = repo.root / SUB
    spike.write(sub / "live.txt", "live\n")
    spike.commit_all(sub, "sub: live")
    spike.write(repo.root / "live.txt", "live\n")
    spike.commit_all(repo.root, "console: live")
    return spike.must(repo.root, "rev-parse", "HEAD"), spike.must(sub, "rev-parse", "HEAD")


def commit_in(tree, name, text):
    spike.write(tree / name, text)
    spike.must(tree, "add", "--", name)
    spike.must(tree, "commit", "--no-gpg-sign", "-m", "lease: %s\n\n%s" % (name, TRAILERS))


def record_of(repo, lease_id):
    path = repo.root / ".git" / lease.RECORD_DIR / ("%s.json" % lease_id)
    return json.loads(path.read_text(encoding="utf-8"))


def test_refresh_moves_a_commit_free_lease_to_the_live_tip(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    old = spike.must(tree, "rev-parse", "HEAD")
    tip, sub_tip = advance_live(repo)
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == tip
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == sub_tip
    assert spike.must(tree, "status", "--porcelain") == ""
    record = record_of(repo, "r")
    assert record["refreshed_from"]["."] == old
    assert record["base"]["."] == tip


def test_refresh_rebases_a_lease_with_commits_and_moves_the_pin(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "mine.txt", "mine\n")
    mine = spike.must(tree, "rev-parse", "HEAD")
    spike.must(repo.root, "update-ref", spike.PIN_SPACE + "r", mine)
    tip, _sub = advance_live(repo)
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    head = spike.must(tree, "rev-parse", "HEAD")
    assert head != mine
    assert spike.must(tree, "rev-parse", "HEAD~1") == tip
    assert (tree / "mine.txt").read_text(encoding="utf-8") == "mine\n"
    assert spike.must(repo.root, "rev-parse", spike.PIN_SPACE + "r") == head
    assert record_of(repo, "r")["refreshed_from"]["."] != tip


def test_refresh_conflict_aborts_byte_identical_and_names_the_paths(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "code.txt", "lease side\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / "code.txt", "live side\n")
    spike.commit_all(repo.root, "console: live edit")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "code.txt" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before
    assert (tree / "code.txt").read_text(encoding="utf-8") == "lease side\n"
    assert spike.must(tree, "status", "--porcelain") == ""
    assert "refreshed_from" not in record_of(repo, "r")


def test_refresh_refuses_a_dirty_lease(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    advance_live(repo)
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(tree / "scratch.txt", "x\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "dirty" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_refresh_refuses_while_a_live_land_holds_the_lock(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    advance_live(repo)
    before = spike.must(tree, "rev-parse", "HEAD")
    lock = repo.root / ".git" / "rediacc-land.lock"
    lock.write_text("%d\n" % os.getpid(), encoding="utf-8")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "rediacc-land.lock" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before
    # Control: a lock naming a dead pid does not hold the refresh.
    lock.write_text("999999999\n", encoding="utf-8")
    assert run_refresh(repo.root, "r").returncode == 0


def test_refresh_refuses_a_lease_whose_landing_is_in_its_check_phase(tmp_path):
    """The land lock is released while the check runs, so the marker is what keeps the lease under check from being rebased; another lease is free to move."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    other = cut(repo, "s")
    tip, _sub_tip = advance_live(repo)
    before = spike.must(tree, "rev-parse", "HEAD")
    assert not (repo.root / ".git" / "rediacc-land.lock").exists()
    with land_phase.check_phase(repo.root, "batch:q,r"):
        result = run_refresh(repo.root, "r")
        assert result.returncode == 1
        assert "check" in result.stderr
        assert "batch:q,r" in result.stderr
        assert spike.must(tree, "rev-parse", "HEAD") == before
        # Control: a lease the landing does not name is refreshed while the check runs.
        moved = run_refresh(repo.root, "s")
        assert moved.returncode == 0, moved.stderr
        assert spike.must(other, "rev-parse", "HEAD") == tip
    # Control: once the check phase ends the same refresh goes through.
    assert run_refresh(repo.root, "r").returncode == 0
    assert spike.must(tree, "rev-parse", "HEAD") == tip


def test_refresh_refuses_a_run_inside_a_lease(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    result = run_refresh(tree, "r")
    assert result.returncode == 1
    assert "lease tree" in result.stderr or "not a main checkout" in result.stderr


def test_refresh_unknown_lease_is_refused(tmp_path):
    repo = make_repo(tmp_path.resolve())
    result = run_refresh(repo.root, "nope")
    assert result.returncode == 1
    assert "no lease nope" in result.stderr


def test_refresh_failed_checkout_rolls_every_tree_back(tmp_path, monkeypatch):
    """A git failure (RuntimeError from spike.must) after an earlier tree moved still restores every tree."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    before = {
        ".": spike.must(tree, "rev-parse", "HEAD"),
        SUB: spike.must(tree / SUB, "rev-parse", "HEAD"),
    }
    advance_live(repo)
    real_must = spike.must
    moved = []

    def failing_must(cwd, *args):
        if args[:1] == ("checkout",):
            if moved:
                raise RuntimeError("git checkout failed in %s: simulated" % cwd)
            moved.append(cwd)
        return real_must(cwd, *args)

    monkeypatch.setattr(spike, "must", failing_must)
    with pytest.raises(RuntimeError, match="simulated"):
        refresh_mod.refresh(repo.root, "r")
    monkeypatch.setattr(spike, "must", real_must)
    assert moved, "the first tree never moved, so the control proves nothing"
    assert spike.must(tree, "rev-parse", "HEAD") == before["."]
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == before[SUB]
    assert "refreshed_from" not in record_of(repo, "r")
