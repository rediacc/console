"""`./run.sh worktree refresh <id>` in throwaway repositories (PLAN-landing-all RF1)."""

from __future__ import annotations

import concurrent.futures
import json
import os
import pathlib
import subprocess
import sys
import threading
import time
from typing import Any

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import land_phase, land_queue
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_refresh as refresh_mod
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.tests.test_dev_git_optional_locks import join_reader
from rediacc_ci.tests.test_dev_land_preflight import holder_process
from rediacc_ci.tests.test_dev_worktree_lease import (
    SUB,
    TRAILERS,
    _hermetic,
    age_record,
    gone_everywhere,
    land,
    make_repo,
    plant_session,
    row_of,
    run_gc,
    run_land,
    run_lease,
)


@pytest.fixture(scope="module", autouse=True)
def hermetic_git(tmp_path_factory):
    patch = pytest.MonkeyPatch()
    _hermetic(patch, tmp_path_factory)
    # The detached snapshot build every lease verb starts reads the lease with `git status`, whose opportunistic index refresh takes index.lock; the build copies this environment.
    patch.setenv("GIT_OPTIONAL_LOCKS", "0")
    yield
    patch.undo()


def run_refresh(cwd, *args, wait="0"):
    env = {
        **os.environ,
        "PYTHONPATH": str(paths.CI_DIR),
        paths.ROOT_ENV: str(cwd),
        "REDIACC_LAND_LOCK_WAIT": wait,
    }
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


def commit_in(tree, name, text, subject=None):
    spike.write(tree / name, text)
    spike.must(tree, "add", "--", name)
    spike.must(
        tree,
        "commit",
        "--no-gpg-sign",
        "-m",
        "%s\n\n%s" % (subject or "lease: %s" % name, TRAILERS),
    )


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
    holder = land_like(30)
    try:
        lock.write_text("%d\n" % holder.pid, encoding="utf-8")
        result = run_refresh(repo.root, "r")
    finally:
        holder.kill()
        holder.wait()
    assert result.returncode == 1
    assert "rediacc-land.lock" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before
    # Control: a lock naming a dead pid does not hold the refresh.
    lock.write_text("999999999\n", encoding="utf-8")
    assert run_refresh(repo.root, "r").returncode == 0


def land_like(seconds):
    """A process whose command line is a running land's (`<python> -m rediacc_ci worktree land`), alive for `seconds` (`test_dev_land_preflight.holder_process`)."""
    return holder_process(seconds, "land")


def test_refresh_waits_for_the_land_lock_instead_of_refusing_at_once(tmp_path):
    """refresh-ab.log: 18 refusals in 9 minutes under a batch that held the lock for its picks. With REDIACC_LAND_LOCK_WAIT the refresh queues as a land does, says so once, and moves the lease when the holder lets go."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    tip, _sub = advance_live(repo)
    lock = repo.root / ".git" / "rediacc-land.lock"
    holder = land_like(3)
    try:
        lock.write_text("%d batch:x,r\n" % holder.pid, encoding="utf-8")
        result = run_refresh(repo.root, "r", wait="60")
    finally:
        holder.kill()
        holder.wait()
    assert result.returncode == 0, result.stderr
    assert "waiting: " in result.stderr, result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == tip


def test_refresh_is_refused_once_the_wait_for_the_land_lock_runs_out(tmp_path):
    repo = make_repo(tmp_path.resolve())
    cut(repo)
    advance_live(repo)
    lock = repo.root / ".git" / "rediacc-land.lock"
    holder = land_like(30)
    try:
        lock.write_text("%d batch:x,r\n" % holder.pid, encoding="utf-8")
        result = run_refresh(repo.root, "r", wait="1")
    finally:
        holder.kill()
        holder.wait()
    assert result.returncode == 1
    assert "waiting: " in result.stderr, result.stderr
    assert "after 1 s" in result.stderr, result.stderr


def test_6db4975c_refresh_moves_a_lease_the_holding_batch_does_not_carry(tmp_path):
    """Worklist #6db4975c: the drainer held the land lock batch after batch and every refresh waited 900 s and was refused, though a refresh writes only the lease's own trees, pin and record. A land that does not carry the lease holds nothing for it: the refresh moves at once."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    tip, _sub = advance_live(repo)
    lock = repo.root / ".git" / "rediacc-land.lock"
    holder = land_like(30)
    try:
        lock.write_text("%d batch:x,y\n" % holder.pid, encoding="utf-8")
        result = run_refresh(repo.root, "r", wait="0")
    finally:
        holder.kill()
        holder.wait()
    assert result.returncode == 0, result.stderr
    assert "waiting: " not in result.stderr, result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == tip


def test_6db4975c_refresh_whose_rebase_leaves_the_lease_unmoved_exits_non_zero(
    tmp_path, monkeypatch
):
    """Worklist #6db4975c: a refresh exited 0 and the lease stayed 72 commits behind. A tree whose HEAD does not hold the tip after the rebase is a failed refresh: every tree goes back and the refusal names the tree."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "mine.txt", "mine\n")
    mine = spike.must(tree, "rev-parse", "HEAD")
    spike.must(repo.root, "update-ref", spike.PIN_SPACE + "r", mine)
    advance_live(repo)
    real_git = spike.git

    def git(cwd, *args, env=None):
        if args[:2] == ("rebase", "--onto"):
            return subprocess.CompletedProcess(args, 0, "", "")
        return real_git(cwd, *args, env=env)

    monkeypatch.setattr(spike, "git", git)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError) as refused:
        refresh_mod.refresh(repo.root, "r")
    monkeypatch.setattr(spike, "git", real_git)
    assert "does not hold the tip" in str(refused.value), refused.value
    assert spike.must(tree, "rev-parse", "HEAD") == mine
    assert spike.must(repo.root, "rev-parse", spike.PIN_SPACE + "r") == mine
    assert "refreshed_from" not in record_of(repo, "r")


def test_refresh_reads_a_lock_whose_live_pid_is_no_land_as_stale(tmp_path):
    """Finding #e266e2b6, the refresh side: this test's own pid answers `kill -0` and is no land."""
    repo = make_repo(tmp_path.resolve())
    cut(repo)
    advance_live(repo)
    lock = repo.root / ".git" / "rediacc-land.lock"
    lock.write_text("%d\n" % os.getpid(), encoding="utf-8")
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
    moved: list[Any] = []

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


# ---- `--resolve` and `--abort`: a conflict settled inside the lease tree ----


def stopped_lease(tmp_path):
    """A lease whose console commit conflicts with a live edit of `code.txt`, with the live branch also moved in the submodule. Returns (repo, tree, heads before, live tip, live submodule tip)."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "code.txt", "lease side\n")
    before = {
        ".": spike.must(tree, "rev-parse", "HEAD"),
        SUB: spike.must(tree / SUB, "rev-parse", "HEAD"),
    }
    _tip, sub_tip = advance_live(repo)
    spike.write(repo.root / "code.txt", "live side\n")
    spike.commit_all(repo.root, "console: live edit")
    return repo, tree, before, spike.must(repo.root, "rev-parse", "HEAD"), sub_tip


def rebasing(tree):
    path = spike.must(tree, "rev-parse", "--path-format=absolute", "--git-path", "rebase-merge")
    return pathlib.Path(path).is_dir()


def settle(tree, text="settled\n"):
    spike.write(tree / "code.txt", text)
    spike.must(tree, "add", "--", "code.txt")


def test_refresh_resolve_leaves_the_rebase_stopped_inside_the_lease(tmp_path):
    repo, tree, before, _tip, sub_tip = stopped_lease(tmp_path)
    live_before = spike.must(repo.root, "status", "--porcelain")
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 1, result.stdout
    assert "code.txt" in result.stderr
    assert "refresh r --resolve" in result.stderr, "the line names the command that goes on"
    assert "refresh r --abort" in result.stderr, "and the one that gives up"
    assert str(tree) in result.stderr
    assert rebasing(tree), "the rebase is left stopped in the lease tree"
    assert spike.must(tree, "diff", "--name-only", "--diff-filter=U") == "code.txt"
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == sub_tip, "the earlier tree stays moved"
    assert spike.must(repo.root, "status", "--porcelain") == live_before
    stopped = record_of(repo, "r")["refresh_stopped"]
    assert stopped["heads"] == before
    assert "refreshed_from" not in record_of(repo, "r")


def test_refresh_resolve_run_again_finishes_the_settled_rebase(tmp_path):
    repo, tree, before, tip, sub_tip = stopped_lease(tmp_path)
    spike.must(repo.root, "update-ref", spike.PIN_SPACE + "r", before["."])
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert not rebasing(tree)
    assert spike.must(tree, "rev-parse", "HEAD~1") == tip
    assert (tree / "code.txt").read_text(encoding="utf-8") == "settled\n"
    assert spike.must(tree, "status", "--porcelain") == ""
    record = record_of(repo, "r")
    assert "refresh_stopped" not in record
    assert record["base"] == {".": tip, SUB: sub_tip}
    assert record["refreshed_from"]["."] != tip
    head = spike.must(tree, "rev-parse", "HEAD")
    assert spike.must(repo.root, "rev-parse", spike.PIN_SPACE + "r") == head


def test_refresh_resolve_finishes_onto_the_tip_it_stopped_on(tmp_path):
    """The live branch moves again while the lease is stopped: the second run finishes the rebase it began, onto the recorded tip, and a later plain refresh takes the newer one."""
    repo, tree, _before, tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    spike.write(repo.root / "later.txt", "later\n")
    spike.commit_all(repo.root, "console: later")
    settle(tree)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 0
    assert spike.must(tree, "rev-parse", "HEAD~1") == tip
    assert record_of(repo, "r")["base"]["."] == tip
    assert run_refresh(repo.root, "r").returncode == 0
    assert (tree / "later.txt").is_file()


def test_refresh_resolve_stops_again_at_the_next_commits_conflict(tmp_path):
    """Two lease commits both edit the contested file: settling the first lets the rebase go on to the second, where it stops again, and settling that one finishes."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "code.txt", "lease one\n")
    commit_in(tree, "code.txt", "lease two\n")
    spike.write(repo.root / "code.txt", "live side\n")
    spike.commit_all(repo.root, "console: live edit")
    tip = spike.must(repo.root, "rev-parse", "HEAD")
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree, "settled one\n")
    again = run_refresh(repo.root, "r", "--resolve")
    assert again.returncode == 1, again.stdout
    assert "next conflict" in again.stderr
    assert "code.txt" in again.stderr
    assert rebasing(tree)
    assert "refresh_stopped" in record_of(repo, "r")
    settle(tree, "settled two\n")
    done = run_refresh(repo.root, "r", "--resolve")
    assert done.returncode == 0, done.stderr
    assert spike.must(tree, "rev-parse", "HEAD~2") == tip
    assert (tree / "code.txt").read_text(encoding="utf-8") == "settled two\n"


def test_refresh_resolve_a_settle_that_takes_the_live_side_finishes(tmp_path):
    """The conflict is settled to exactly what the live tip holds, so the lease commit has nothing left: the second run still finishes, with the tree clean on the tip."""
    repo, tree, _before, tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree, "live side\n")
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert not rebasing(tree)
    assert spike.must(tree, "status", "--porcelain") == ""
    assert spike.must(tree, "merge-base", tip, "HEAD") == tip
    assert "refresh_stopped" not in record_of(repo, "r")


def test_refresh_resolve_a_git_failure_after_the_settled_rebase_puts_every_tree_back(
    tmp_path, monkeypatch
):
    """The submodule's stopped rebase is settled and goes on, then the console checkout fails: no half-moved lease is left, every tree is back at the head it had and the stopped marker is gone."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree / SUB, "clash.txt", "lease side\n")
    before = {
        ".": spike.must(tree, "rev-parse", "HEAD"),
        SUB: spike.must(tree / SUB, "rev-parse", "HEAD"),
    }
    spike.write(repo.root / SUB / "clash.txt", "live side\n")
    spike.commit_all(repo.root / SUB, "sub: live clash")
    spike.write(repo.root / "live.txt", "live\n")
    spike.commit_all(repo.root, "console: live")
    with pytest.raises(refresh_mod.RefreshStoppedError, match=r"clash\.txt"):
        refresh_mod.refresh(repo.root, "r", refresh_mod.RESOLVE)
    assert rebasing(tree / SUB)
    spike.write(tree / SUB / "clash.txt", "settled\n")
    spike.must(tree / SUB, "add", "--", "clash.txt")
    real_must = spike.must

    def failing_must(cwd, *args):
        if args[:1] == ("checkout",):
            raise RuntimeError("git checkout failed in %s: simulated" % cwd)
        return real_must(cwd, *args)

    monkeypatch.setattr(spike, "must", failing_must)
    with pytest.raises(RuntimeError, match="simulated"):
        refresh_mod.refresh(repo.root, "r", refresh_mod.RESOLVE)
    monkeypatch.setattr(spike, "must", real_must)
    assert not rebasing(tree / SUB)
    assert spike.must(tree, "rev-parse", "HEAD") == before["."]
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == before[SUB]
    record = record_of(repo, "r")
    assert "refresh_stopped" not in record
    assert "refreshed_from" not in record


def test_refresh_refuses_a_mode_it_does_not_know(tmp_path):
    repo = make_repo(tmp_path.resolve())
    cut(repo)
    with pytest.raises(lease.LeaseRefusedError, match="knows no mode"):
        refresh_mod.refresh(repo.root, "r", "--force")


def test_refresh_resolve_names_an_unreadable_stopped_entry(tmp_path):
    """A stopped entry that lost its heads is named, with the lease and the key, instead of being read as nothing stopped."""
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    path = repo.root / ".git" / lease.RECORD_DIR / "r.json"
    record = json.loads(path.read_text(encoding="utf-8"))
    del record["refresh_stopped"]["heads"]
    path.write_text(json.dumps(record), encoding="utf-8")
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 1
    assert "refresh_stopped" in result.stderr
    assert "cannot be read" in result.stderr
    assert rebasing(tree), "nothing is moved on an entry that cannot be read"


def test_refresh_resolve_run_again_with_an_unsettled_path_stays_stopped(tmp_path):
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 1
    assert "code.txt" in result.stderr
    assert "still" in result.stderr
    assert rebasing(tree)
    assert record_of(repo, "r")["refresh_stopped"]["heads"] == before


def test_refresh_abort_puts_every_tree_back(tmp_path):
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    result = run_refresh(repo.root, "r", "--abort")
    assert result.returncode == 0, result.stderr
    assert not rebasing(tree)
    assert spike.must(tree, "rev-parse", "HEAD") == before["."]
    assert spike.must(tree / SUB, "rev-parse", "HEAD") == before[SUB]
    assert (tree / "code.txt").read_text(encoding="utf-8") == "lease side\n"
    assert spike.must(tree, "status", "--porcelain") == ""
    record = record_of(repo, "r")
    assert "refresh_stopped" not in record
    assert "refreshed_from" not in record


def test_refresh_plain_is_refused_while_a_refresh_is_stopped(tmp_path):
    """A plain refresh neither finishes nor drops a stopped one: it names both commands and changes nothing."""
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "--resolve" in result.stderr
    assert "--abort" in result.stderr
    assert rebasing(tree)
    assert "refresh_stopped" in record_of(repo, "r")


def test_refresh_abort_with_nothing_stopped_is_refused_and_moves_nothing(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    old = spike.must(tree, "rev-parse", "HEAD")
    advance_live(repo)
    result = run_refresh(repo.root, "r", "--abort")
    assert result.returncode == 1
    assert "no stopped refresh" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == old


def test_refresh_resolve_control_without_a_conflict_refreshes_as_the_plain_form(tmp_path):
    """Control: `--resolve` on a lease that rebases cleanly finishes in one run and leaves no stopped marker."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "mine.txt", "mine\n")
    tip, _sub = advance_live(repo)
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "rev-parse", "HEAD~1") == tip
    assert not rebasing(tree)
    assert "refresh_stopped" not in record_of(repo, "r")


def test_refresh_refuses_an_unknown_flag_and_two_flags(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    old = spike.must(tree, "rev-parse", "HEAD")
    advance_live(repo)
    for args in (("r", "--force"), ("r", "--resolve", "--abort"), ("--resolve",)):
        result = run_refresh(repo.root, *args)
        assert result.returncode == 1, args
        assert "Usage: ./run.sh worktree refresh <id> [--resolve|--abort]" in result.stderr, args
    assert spike.must(tree, "rev-parse", "HEAD") == old


@pytest.mark.parametrize(
    ("mode", "stray"),
    [
        ("--resolve", "untracked"),
        ("--resolve", "unstaged"),
        ("--abort", "untracked"),
        ("--abort", "unstaged"),
        ("--abort", "staged"),
    ],
)
def test_refresh_stopped_tree_refuses_an_edit_beside_the_settlement(tmp_path, mode, stray):
    """A stopped tree skips the dirty check only for the settlement of the stopped commit: an unrelated unsettled edit is refused by both forms, and a staged one by `--abort`, which would discard it; all survive."""
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    if mode == "--resolve":
        settle(tree)
    if stray == "untracked":
        spike.write(tree / "stray.txt", "x\n")
    else:
        spike.write(tree / "live.txt", "mine\n")
        if stray == "staged":
            spike.must(tree, "add", "--", "live.txt")
    result = run_refresh(repo.root, "r", mode)
    assert result.returncode == 1, result.stdout
    assert "dirty" in result.stderr or "beside its stopped rebase" in result.stderr, result.stderr
    assert rebasing(tree)
    name = "stray.txt" if stray == "untracked" else "live.txt"
    assert (tree / name).read_text(encoding="utf-8") in ("x\n", "mine\n")


def test_refresh_resolve_takes_a_staged_sibling_edit_into_the_continued_commit(tmp_path):
    """A conflict whose settlement needs a companion edit: the staged sibling path joins the commit being continued and is named on stderr."""
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    spike.write(tree / "sibling.txt", "companion\n")
    spike.must(tree, "add", "--", "sibling.txt")
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert "settles: sibling.txt (staged beside the stopped commit)" in result.stderr
    assert "settles: code.txt" not in result.stderr, (
        "the stopped commit's own file is no extra path"
    )
    assert not rebasing(tree)
    assert spike.must(tree, "status", "--porcelain") == ""
    assert "sibling.txt" in spike.must(tree, "show", "--name-only", "--format=", "HEAD").split()
    assert (tree / "sibling.txt").read_text(encoding="utf-8") == "companion\n"


MARKERS = {
    "ours": "<" * 7 + " HEAD",
    "base": "|" * 7 + " base",
    "sep": "=" * 7,
    "theirs": ">" * 7 + " lease",
}


@pytest.mark.parametrize("which", sorted(MARKERS))
def test_refresh_resolve_refuses_a_staged_conflict_marker_line(tmp_path, which):
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree, "settled\n%s\nmore\n" % MARKERS[which])
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 1, result.stdout
    assert "conflict marker" in result.stderr
    assert "code.txt:2" in result.stderr
    assert rebasing(tree), "nothing was committed; the rebase stays stopped"
    settle(tree)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 0


def test_marker_lines_refuses_when_the_index_diff_fails(tmp_path, monkeypatch):
    """A `git diff --cached` that exits nonzero is a refusal naming the command, never an empty marker list."""
    failed = subprocess.CompletedProcess(["git"], 128, stdout="", stderr="fatal: boom")
    monkeypatch.setattr(spike, "git", lambda *_a, **_k: failed)
    with pytest.raises(
        refresh_mod.RefreshStoppedError, match=r"git diff --cached.*exited 128.*boom"
    ):
        refresh_mod._marker_lines(str(tmp_path))


def test_refresh_resolve_admits_a_line_that_only_mentions_a_marker(tmp_path):
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    text = "see %s and %s\n  %s\n%s tail\n" % (
        "<" * 7,
        "=" * 7 + " x",
        "=" * 7,
        "=" * 8,
    )
    settle(tree, text)
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert not rebasing(tree)
    assert (tree / "code.txt").read_text(encoding="utf-8") == text


def test_refresh_resolve_control_a_settlement_alone_prints_no_settles_line(tmp_path):
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert "settles:" not in result.stderr


def refreshed_over_a_conflict(tmp_path, settled="settled\n"):
    """A lease whose one commit is rebased by `refresh --resolve` over a live edit of the same file, so the rebased commit's patch differs from the commit it replaced. Returns (repo, tree, replaced console HEAD)."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    plant_session(repo.root)
    age_record(repo.root, "r")
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree, settled)
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    return repo, tree, before["."]


def test_gc_collects_a_refreshed_lease_once_its_rebased_commits_are_landed(tmp_path):
    """Finding 29d3123a: the commit a refresh's rebase replaced lives on only in the tree's reflog, and gc read it as unlanded work after the rebased one landed."""
    repo, tree, replaced = refreshed_over_a_conflict(tmp_path)
    rebased = spike.must(tree, "rev-parse", "HEAD")
    assert spike.git(repo.root, "merge-base", "--is-ancestor", replaced, rebased).returncode != 0
    land(repo, rebased)
    listing = run_gc(repo.root)
    assert row_of(listing.stdout, "r").split()[:1] == ["DELETE"], listing.stdout
    assert replaced[:12] not in listing.stdout
    assert run_gc(repo.root, "--write").returncode == 0
    gone_everywhere(repo, "r")


def test_gc_keeps_a_refreshed_lease_while_its_rebased_commit_is_unlanded(tmp_path):
    """Control: the replaced commit is no longer named, and the rebased one still keeps the tree."""
    repo, tree, replaced = refreshed_over_a_conflict(tmp_path)
    rebased = spike.must(tree, "rev-parse", "HEAD")
    row = row_of(run_gc(repo.root, "--write").stdout, "r")
    assert row.split()[0] == "KEEP", row
    assert "1 unlanded commit(s): %s" % rebased[:12] in row
    assert replaced[:12] not in row
    assert tree.is_dir()


def test_gc_judges_a_replaced_head_checked_out_again_by_hand(tmp_path):
    """Review d1858635.1: a reset by hand back to a head the refresh replaced, then on to the rebased one, names the head in the reflog once more, so it is judged and the tree is kept."""
    repo, tree, replaced = refreshed_over_a_conflict(tmp_path)
    rebased = spike.must(tree, "rev-parse", "HEAD")
    assert spike.git(tree, "reset", "--hard", replaced).returncode == 0
    assert spike.git(tree, "reset", "--hard", rebased).returncode == 0
    row = row_of(run_gc(repo.root, "--write").stdout, "r")
    assert row.split()[0] == "KEEP", row
    assert replaced[:12] in row
    assert tree.is_dir()


def test_gc_collects_a_lease_refreshed_twice_over_conflicts(tmp_path):
    """The first refresh's rebased commit is itself replaced by the second refresh, whose base the record names last; the record keeps every head a refresh replaced."""
    repo, tree, first = refreshed_over_a_conflict(tmp_path)
    between = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / "code.txt", "live again\n")
    spike.commit_all(repo.root, "console: live edit again")
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree, "settled again\n")
    assert run_refresh(repo.root, "r", "--resolve").returncode == 0
    rebased = spike.must(tree, "rev-parse", "HEAD")
    land(repo, rebased)
    listing = run_gc(repo.root)
    assert row_of(listing.stdout, "r").split()[:1] == ["DELETE"], listing.stdout
    assert first[:12] not in listing.stdout
    assert between[:12] not in listing.stdout
    listed = record_of(repo, "r")[lease.REFRESH_REPLACED]["."]
    assert first in listed
    assert between in listed


def test_hidden_tips_leaves_the_ancestors_of_a_replaced_head_unjudged(tmp_path):
    """Review d1858635.2: a replaced head's older reflog ancestor (a lease's first commit) is carried into HEAD by the refresh's rebase, so it is no hidden tip; the control without a replaced head still names both."""
    repo = tmp_path / "r"
    repo.mkdir()
    spike.must(repo, "init", "-q")
    spike.must(repo, "config", "user.email", "t@example.com")
    spike.must(repo, "config", "user.name", "t")
    spike.must(repo, "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "root")
    root = spike.must(repo, "rev-parse", "HEAD")
    spike.must(repo, "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "first")
    first = spike.must(repo, "rev-parse", "HEAD")
    spike.must(repo, "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "second")
    second = spike.must(repo, "rev-parse", "HEAD")
    assert set(lease._hidden_tips(repo, [root])) == {first, second}
    assert lease._hidden_tips(repo, [root], {second: None}) == []


def test_gc_keeps_the_head_a_rebase_by_hand_replaced(tmp_path):
    """Control: only a head the refresh recorded is the refresh's own rewrite. A rebase by hand leaves its replaced head judged, so the tree stays. The rebased commit is reworded, because a rewrite with the same author, author date, subject and files reads as the replaced head's landed twin (`wl_worktrees.rewritten_twins`)."""
    repo, tree, before, tip, _sub_tip = stopped_lease(tmp_path)
    plant_session(repo.root)
    age_record(repo.root, "r")
    base = record_of(repo, "r")["base"]["."]
    assert spike.git(tree, "rebase", "--onto", tip, base).returncode != 0
    settle(tree)
    assert spike.git(tree, "rebase", "--continue", env={"GIT_EDITOR": "true"}).returncode == 0
    spike.must(
        tree,
        "commit",
        "--amend",
        "--no-gpg-sign",
        "-m",
        "lease: reworded by hand\n\n%s" % TRAILERS,
    )
    land(repo, spike.must(tree, "rev-parse", "HEAD"))
    row = row_of(run_gc(repo.root, "--write").stdout, "r")
    assert row.split()[0] == "KEEP", row
    # Only the reflog keeps the replaced head now, so land does not pick it and every reader names it reflog-only (#d7a6b276).
    assert "1 reflog-only commit(s) land does not pick: %s" % before["."][:12] in row
    assert tree.is_dir()


def test_gc_keeps_what_a_rebase_by_hand_onto_the_cut_base_dropped(tmp_path):
    """Control: no refresh ran, so nothing is recorded as replaced. A rebase by hand onto the cut base that drops a commit leaves that commit judged, so the tree stays. The dropped commit carries its own subject, because one sharing author, author date, subject and files with a landed commit reads as its twin (`wl_worktrees.rewritten_twins`)."""
    repo = make_repo(tmp_path.resolve())
    plant_session(repo.root)
    tree = cut(repo)
    age_record(repo.root, "r")
    base = record_of(repo, "r")["base"]["."]
    commit_in(tree, "a.txt", "1\n", subject="lease: a.txt first draft")
    dropped = spike.must(tree, "rev-parse", "HEAD")
    commit_in(tree, "a.txt", "2\n")
    assert spike.git(tree, "rebase", "--onto", base, dropped).returncode != 0
    spike.write(tree / "a.txt", "2\n")
    spike.must(tree, "add", "--", "a.txt")
    assert spike.git(tree, "rebase", "--continue", env={"GIT_EDITOR": "true"}).returncode == 0
    land(repo, spike.must(tree, "rev-parse", "HEAD"))
    row = row_of(run_gc(repo.root, "--write").stdout, "r")
    assert row.split()[0] == "KEEP", row
    assert dropped[:12] in row
    assert tree.is_dir()


def land_on_live(repo, name, text):
    spike.write(repo.root / name, text)
    spike.commit_all(repo.root, "console: %s landed" % name)


def test_refresh_waives_untracked_and_modified_paths_the_live_branch_holds(tmp_path):
    """A dirty path equal to the live branch is named, dropped from the lease tree and carried by the rebase; the lease commit survives."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "mine.txt", "mine\n")
    land_on_live(repo, "landed.txt", "landed\n")
    land_on_live(repo, "code.txt", "live code\n")
    advance_live(repo)
    spike.write(tree / "landed.txt", "landed\n")
    spike.write(tree / "code.txt", "live code\n")
    # code.txt is tracked in the lease, so its row is a modification and the `restore` branch of `_drop_waived` runs for it; landed.txt is untracked.
    rows = spike.git(tree, "status", "--porcelain").stdout.splitlines()
    assert " M code.txt" in rows
    assert "?? landed.txt" in rows
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert "waived: r landed.txt (content equals the live branch)" in result.stderr
    assert "waived: r code.txt (content equals the live branch)" in result.stderr
    assert (tree / "landed.txt").read_text(encoding="utf-8") == "landed\n"
    assert (tree / "code.txt").read_text(encoding="utf-8") == "live code\n"
    assert (tree / "mine.txt").read_text(encoding="utf-8") == "mine\n"
    assert spike.must(tree, "status", "--porcelain") == ""


def test_refresh_waives_a_staged_new_path_the_live_branch_holds(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    land_on_live(repo, "landed.txt", "landed\n")
    spike.write(tree / "landed.txt", "landed\n")
    spike.must(tree, "add", "--", "landed.txt")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert "waived: r landed.txt" in result.stderr
    assert spike.must(tree, "status", "--porcelain") == ""


def test_control_refresh_still_refuses_a_dirty_path_whose_content_differs(tmp_path):
    """Control: one waived path beside one that differs refuses, names no waiver, and changes nothing."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    land_on_live(repo, "landed.txt", "landed\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(tree / "landed.txt", "landed\n")
    spike.write(tree / "scratch.txt", "not on the branch\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "dirty" in result.stderr
    assert "waived:" not in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before
    assert (tree / "landed.txt").read_text(encoding="utf-8") == "landed\n"
    assert (tree / "scratch.txt").exists()


def test_gc_keeps_what_a_rebase_by_hand_onto_the_refreshed_base_dropped(tmp_path):
    """Review 199852a3.1/.2: a refresh finished, so the current base is one it rebased onto, but a later rebase by hand onto it that drops a commit is no refresh's rewrite. The dropped commit stays judged and keeps the tree. It carries its own subject, because one sharing author, author date, subject and files with a landed commit reads as its twin (`wl_worktrees.rewritten_twins`)."""
    repo, tree, replaced = refreshed_over_a_conflict(tmp_path)
    base = record_of(repo, "r")["base"]["."]
    commit_in(tree, "a.txt", "1\n", subject="lease: a.txt first draft")
    dropped = spike.must(tree, "rev-parse", "HEAD")
    commit_in(tree, "a.txt", "2\n")
    assert spike.git(tree, "rebase", "--onto", base, dropped).returncode != 0
    spike.write(tree / "a.txt", "2\n")
    spike.must(tree, "add", "--", "a.txt")
    assert spike.git(tree, "rebase", "--continue", env={"GIT_EDITOR": "true"}).returncode == 0
    land(repo, spike.must(tree, "rev-parse", "HEAD"))
    row = row_of(run_gc(repo.root, "--write").stdout, "r")
    assert row.split()[0] == "KEEP", row
    assert dropped[:12] in row
    assert replaced[:12] not in row
    assert tree.is_dir()


RENAMED_ROW = "2 R. N... 100644 100644 100644 %s %s R100 new name.txt\told.txt" % (
    "a" * 40,
    "a" * 40,
)


def test_row_path_of_a_staged_rename_is_the_new_path_without_the_score():
    """Review 845323a2.1: `R100 ` is no part of the path, and the original path after the tab is dropped."""
    assert refresh_mod._row_path(RENAMED_ROW) == "new name.txt"
    assert refresh_mod._row_path("? stray dir/x.txt") == "stray dir/x.txt"
    assert (
        refresh_mod._row_path(
            "1 .M N... 100644 100644 100644 %s %s code.txt" % ("a" * 40, "b" * 40)
        )
        == "code.txt"
    )


def test_refresh_resolve_names_a_staged_rename_by_its_new_path(tmp_path):
    """The `settles:` line of a companion rename names the path the index commits, not `R100 <path>`."""
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    spike.must(tree, "mv", "package.json", "renamed.json")
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert "settles: renamed.json (staged beside the stopped commit)" in result.stderr
    assert "R100" not in result.stderr
    assert "renamed.json" in spike.must(tree, "show", "--name-only", "--format=", "HEAD").split()


def heads_of(tree):
    return {
        ".": spike.must(tree, "rev-parse", "HEAD"),
        SUB: spike.must(tree / SUB, "rev-parse", "HEAD"),
    }


def test_refresh_rolls_back_a_moved_submodule_when_the_console_rebase_conflicts(tmp_path):
    """Review 078cb7a3.3: a submodule with commits is rebased first; the console's conflict puts it back too."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree / SUB, "mine-sub.txt", "mine\n")
    commit_in(tree, "code.txt", "lease side\n")
    before = heads_of(tree)
    status = spike.git(tree, "status", "--porcelain").stdout
    advance_live(repo)
    spike.write(repo.root / "code.txt", "live side\n")
    spike.commit_all(repo.root, "console: live edit")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "code.txt" in result.stderr
    assert heads_of(tree) == before
    assert spike.git(tree, "status", "--porcelain").stdout == status
    assert not rebasing(tree)
    assert "refreshed_from" not in record_of(repo, "r")


def test_refresh_rolls_back_the_first_tree_when_a_later_checkout_fails(tmp_path, monkeypatch):
    """A git failure on the console's checkout (after the submodule moved) restores every tree and names the failing step."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    before = heads_of(tree)
    advance_live(repo)
    real = spike.must

    def must(cwd, *args):
        if args[:1] == ("checkout",) and pathlib.Path(cwd) == tree:
            message = "git checkout failed in %s: planted" % cwd
            raise RuntimeError(message)
        return real(cwd, *args)

    monkeypatch.setattr(spike, "must", must)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(RuntimeError, match=r"checkout failed.*planted"):
        refresh_mod.refresh(repo.root, "r")
    monkeypatch.setattr(spike, "must", real)
    assert heads_of(tree) == before
    assert "refreshed_from" not in record_of(repo, "r")


def pinned_lease(tmp_path):
    """A lease with a commit in the submodule and one in the console, each pinned, and the live branch moved in both."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree / SUB, "mine-sub.txt", "mine\n")
    commit_in(tree, "mine.txt", "mine\n")
    heads = heads_of(tree)
    spike.must(tree / SUB, "update-ref", spike.PIN_SPACE + "r", heads[SUB])
    spike.must(repo.root, "update-ref", spike.PIN_SPACE + "r", heads["."])
    advance_live(repo)
    return repo, tree, heads


def pin_of(repo, tree, key):
    where = tree / SUB if key == SUB else repo.root
    return spike.out(where, "rev-parse", "--verify", "-q", spike.PIN_SPACE + "r")


def test_a_pin_failure_after_the_first_pin_moved_puts_pins_and_trees_back(tmp_path, monkeypatch):
    """Review 078cb7a3.2: the console's pin fails after the submodule's moved; the pin, both trees and the record are as before, and the refusal names the pin."""
    repo, tree, heads = pinned_lease(tmp_path)
    base_before = record_of(repo, "r")["base"]
    real = refresh_mod._move_pin
    calls = []

    def move_pin(store, lease_id, new, old):
        calls.append(new)
        if len(calls) == 2:
            message = "git update-ref failed: planted compare-and-swap"
            raise RuntimeError(message)
        return real(store, lease_id, new, old)

    monkeypatch.setattr(refresh_mod, "_move_pin", move_pin)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError, match=r"moving the pin of lease r failed.*planted"):
        refresh_mod.refresh(repo.root, "r")
    assert len(calls) == 2
    assert heads_of(tree) == heads
    assert pin_of(repo, tree, SUB) == heads[SUB]
    assert pin_of(repo, tree, ".") == heads["."]
    record = record_of(repo, "r")
    assert record["base"] == base_before
    assert "refreshed_from" not in record


def rolled_back_by_a_pin_failure(tmp_path, monkeypatch):
    """A lease whose refresh rebased both trees and was then rolled back by a failing pin: the rebased tips live only in the reflogs."""
    repo, tree, heads = pinned_lease(tmp_path)
    real = refresh_mod._move_pin
    calls = []

    def move_pin(store, lease_id, new, old):
        calls.append(new)
        if len(calls) == 2:
            message = "git update-ref failed: planted compare-and-swap"
            raise RuntimeError(message)
        return real(store, lease_id, new, old)

    monkeypatch.setattr(refresh_mod, "_move_pin", move_pin)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError, match="moving the pin of lease r failed"):
        refresh_mod.refresh(repo.root, "r")
    assert heads_of(tree) == heads
    plant_session(repo.root)
    age_record(repo.root, "r")
    return repo, tree, heads


def test_gc_collects_a_lease_whose_rolled_back_refresh_left_rebased_tips_in_the_reflog(
    tmp_path, monkeypatch
):
    """Defect 5e9b218a: a refresh rolled back after its rebases finished left each rebased tip in the reflog under no record, and gc kept the lease for them after its own commits had landed (leases 990 and 991 of batch 1260)."""
    repo, _tree, heads = rolled_back_by_a_pin_failure(tmp_path, monkeypatch)
    replaced = record_of(repo, "r")[lease.REFRESH_REPLACED]
    assert set(replaced) == {".", SUB}
    land(repo, heads[SUB], SUB)
    land(repo, heads["."])
    listing = run_gc(repo.root)
    assert row_of(listing.stdout, "r").split()[:1] == ["DELETE"], listing.stdout


def test_gc_control_a_rolled_back_refresh_still_keeps_a_lease_with_an_unlanded_commit(
    tmp_path, monkeypatch
):
    """Control: the rolled-back tips are named replaced, yet the lease's own unlanded commit keeps the tree."""
    repo, _tree, heads = rolled_back_by_a_pin_failure(tmp_path, monkeypatch)
    land(repo, heads[SUB], SUB)
    row = row_of(run_gc(repo.root).stdout, "r")
    assert row.split()[0] == "KEEP", row
    assert heads["."][:12] in row


def test_a_refresh_whose_pins_move_cleanly_moves_every_pin(tmp_path):
    """Silent control: no pin fails, so both pins follow the rebased heads and the record is rewritten."""
    repo, tree, heads = pinned_lease(tmp_path)
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    now = heads_of(tree)
    assert now != heads
    assert pin_of(repo, tree, SUB) == now[SUB]
    assert pin_of(repo, tree, ".") == now["."]
    assert "refreshed_from" in record_of(repo, "r")


# ---- the record a hand-resolved refresh leaves for the land queue ----


def resolved_file(repo, lease_id="r"):
    return repo.root / ".git" / refresh_mod.RESOLVED_DIR / ("%s.json" % lease_id)


def test_the_resolved_record_goes_under_the_git_common_dir_not_dot_git(tmp_path):
    """`root/.git` is a FILE in a linked worktree; the record must follow the common dir."""
    root = tmp_path / "linked"
    root.mkdir()
    (root / ".git").write_text("gitdir: elsewhere\n", encoding="utf-8")
    common = tmp_path / "common"
    common.mkdir()
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(refresh_mod.land_phase, "common_dir", lambda _root: common)
        refresh_mod._record_resolved(root, "L-9", [{"old": "a", "new": "b"}], {})
        assert (common / refresh_mod.RESOLVED_DIR / "L-9.json").is_file()
        refresh_mod._record_resolved(root, "L-9", [], {})
        assert (common / refresh_mod.RESOLVED_DIR / "L-9.json").is_file(), (
            "only a review retires it"
        )


def test_refresh_resolve_by_hand_records_the_changed_commit_pairs(tmp_path):
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    assert not resolved_file(repo).exists(), "nothing is recorded while the rebase is stopped"
    settle(tree)
    done = run_refresh(repo.root, "r", "--resolve")
    assert done.returncode == 0, done.stderr
    body = json.loads(resolved_file(repo).read_text(encoding="utf-8"))
    assert body["lease"] == "r"
    assert body["at"].endswith("Z")
    assert body["changed"] == [{"old": before["."], "new": spike.must(tree, "rev-parse", "HEAD")}]


def test_refresh_clean_rebase_records_nothing(tmp_path):
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "mine.txt", "mine\n")
    advance_live(repo)
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    # Review 9952685b.5: the commit was replayed onto the live tip with the patch-id it had, the case the record leaves out.
    assert spike.must(tree, "rev-parse", "HEAD~1") == spike.must(repo.root, "rev-parse", "HEAD")
    replayed = spike.must(tree, "rev-parse", "HEAD")
    original = record_of(repo, "r")[lease.REFRESH_REPLACED]["."][0]
    assert replayed != original
    assert refresh_mod._patch_id(tree, replayed) == refresh_mod._patch_id(tree, original)
    assert not resolved_file(repo).exists(), "a clean replay keeps its patch-id"


def test_refresh_clean_rebase_keeps_an_existing_record(tmp_path):
    """Worklist #d02994f7 hole 2: only a review, never a clean refresh, retires a hand-resolution record; a row naming no commit of this lease is kept as it is."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "mine.txt", "mine\n")
    advance_live(repo)
    earlier = resolved_file(repo)
    earlier.parent.mkdir(parents=True, exist_ok=True)
    text = '{"lease": "r", "at": "2020-01-01T00:00:00Z", "changed": [{"old": "a", "new": "b"}]}\n'
    earlier.write_text(text, encoding="utf-8")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert earlier.read_text(encoding="utf-8") == text


def commit_settled(tree, subject):
    """Commit the settled paths of a stopped rebase by hand under a new subject, as a writer did on leases 1015 and 929."""
    spike.must(tree, "commit", "--no-gpg-sign", "-m", "%s\n\n%s" % (subject, TRAILERS))


def test_refresh_resolve_a_subject_rewritten_by_hand_is_recorded_changed(tmp_path):
    """Worklist #d02994f7 hole 1: the hand resolution rewrote the commit's subject, so author time and subject no longer pair it with the commit it replaced; it was recorded `"new": null`, read as dropped, and the queue asked for no review."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    commit_settled(tree, "lease: code settled by hand")
    done = run_refresh(repo.root, "r", "--resolve")
    assert done.returncode == 0, done.stderr
    head = spike.must(tree, "rev-parse", "HEAD")
    assert spike.must(tree, "log", "-1", "--format=%s", head) == "lease: code settled by hand"
    body = json.loads(resolved_file(repo).read_text(encoding="utf-8"))
    assert body["changed"] == [{"old": before["."], "new": head}]
    assert land_queue.resolved_shas(repo.root / ".git", "r") == [head]


def test_control_refresh_resolve_a_pick_settled_to_nothing_records_it_dropped(tmp_path):
    """The settlement equals the live side, so the rebase drops the commit as empty: the record keeps `"new": null` and the queue has no commit to ask a review for."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree, "live side\n")
    done = run_refresh(repo.root, "r", "--resolve")
    assert done.returncode == 0, done.stderr
    body = json.loads(resolved_file(repo).read_text(encoding="utf-8"))
    assert body["changed"] == [{"old": before["."], "new": None}]
    assert land_queue.resolved_shas(repo.root / ".git", "r") == []


def test_refresh_resolve_run_again_after_it_finished_keeps_the_record(tmp_path):
    """Worklist #d02994f7 hole 2: a second `--resolve` on a refresh that already finished replays nothing by hand, and it deleted the record, so the review demand vanished."""
    repo, tree, _before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 0
    text = resolved_file(repo).read_text(encoding="utf-8")
    head = spike.must(tree, "rev-parse", "HEAD")
    again = run_refresh(repo.root, "r", "--resolve")
    assert again.returncode == 0, again.stderr
    assert resolved_file(repo).read_text(encoding="utf-8") == text
    assert land_queue.resolved_shas(repo.root / ".git", "r") == [head]
    refused = land_queue.resolved_review_refusal(
        repo.root / ".git", ["r"], "me", repo.root, reviewed=lambda _root, _shas: set()
    )
    assert head[:12] in refused


def test_a_later_refresh_moves_the_record_onto_the_replayed_commit(tmp_path):
    """The live branch moves after the hand resolution, and a plain refresh replays the hand-resolved commit again: the record now names the replay, the commit that will land, and keeps its `old`."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 0
    first = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / "later.txt", "later\n")
    spike.commit_all(repo.root, "console: later")
    again = run_refresh(repo.root, "r")
    assert again.returncode == 0, again.stderr
    head = spike.must(tree, "rev-parse", "HEAD")
    assert head != first
    body = json.loads(resolved_file(repo).read_text(encoding="utf-8"))
    assert body["changed"] == [{"old": before["."], "new": head}]


# ---- a plain refresh settles the paths the land resolver table covers ----

LEDGER = "agent/ledgers/x.jsonl"


def with_table(repo):
    """The fixture repository gets a land table that unions one ledger, committed on the live branch before the lease is cut."""
    config = repo.root / ".ci" / "config"
    spike.write(
        config / "land-resolvers.json",
        json.dumps(
            {
                "schema": 1,
                "rules": [
                    {
                        "repo": ".",
                        "glob": LEDGER,
                        "resolver": "union",
                        "why": "an append-only ledger",
                    }
                ],
            }
        ),
    )
    spike.write(config / "generated-artifacts.json", json.dumps({"artifacts": []}))
    spike.write(repo.root / LEDGER, "base\n")
    spike.commit_all(repo.root, "console: land table and ledger")


def test_plain_refresh_settles_a_conflict_the_land_table_covers(tmp_path):
    repo = make_repo(tmp_path.resolve())
    with_table(repo)
    tree = cut(repo)
    commit_in(tree, LEDGER, "base\nlease\n")
    spike.write(repo.root / LEDGER, "base\nlive\n")
    spike.commit_all(repo.root, "console: live ledger line")
    tip = spike.must(repo.root, "rev-parse", "HEAD")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert not rebasing(tree)
    assert spike.must(tree, "rev-parse", "HEAD~1") == tip
    assert (tree / LEDGER).read_text(encoding="utf-8") == "base\nlive\nlease\n"
    assert not resolved_file(repo).exists(), "a path a rule settled is a clean rebase"


def test_plain_refresh_with_a_code_conflict_still_aborts_and_names_it(tmp_path):
    repo = make_repo(tmp_path.resolve())
    with_table(repo)
    tree = cut(repo)
    commit_in(tree, "code.txt", "lease side\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / "code.txt", "live side\n")
    spike.commit_all(repo.root, "console: live edit")
    result = run_refresh(repo.root, "r")
    assert result.returncode != 0
    assert "code.txt" in result.stderr
    assert "every tree is as it was" in result.stderr
    assert not rebasing(tree)
    assert spike.must(tree, "rev-parse", "HEAD") == before
    assert not resolved_file(repo).exists()


def test_refresh_resolve_leaves_a_commit_the_table_settled_out_of_the_record(tmp_path):
    """Review 4254f472.1: the ledger commit a rule settled before the stop changes its patch-id too, and only the commit settled by hand is recorded."""
    repo = make_repo(tmp_path.resolve())
    with_table(repo)
    tree = cut(repo)
    commit_in(tree, LEDGER, "base\nlease\n")
    ledger_commit = spike.must(tree, "rev-parse", "HEAD")
    commit_in(tree, "code.txt", "lease side\n")
    code_commit = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / LEDGER, "base\nlive\n")
    spike.write(repo.root / "code.txt", "live side\n")
    spike.commit_all(repo.root, "console: live ledger line and code edit")
    stopped = run_refresh(repo.root, "r", "--resolve")
    assert stopped.returncode == 1, stopped.stderr
    assert "code.txt" in stopped.stderr
    assert record_of(repo, "r")["refresh_stopped"]["by_rule"] == [ledger_commit]
    settle(tree)
    done = run_refresh(repo.root, "r", "--resolve")
    assert done.returncode == 0, done.stderr
    replayed_ledger = spike.must(tree, "rev-parse", "HEAD~1")
    assert refresh_mod._patch_id(tree, replayed_ledger) != refresh_mod._patch_id(
        tree, ledger_commit
    ), "the rule changed the ledger commit's patch, so only the filter keeps it out"
    body = json.loads(resolved_file(repo).read_text(encoding="utf-8"))
    assert body["changed"] == [{"old": code_commit, "new": spike.must(tree, "rev-parse", "HEAD")}]


def test_plain_refresh_names_a_continue_that_fails_after_a_rule_settled_the_commit(
    tmp_path, monkeypatch
):
    """Review 4254f472.2: no path is in conflict, so the refusal names the failed continue, not the first rebase's conflict output nor "no resolver rule settles it"."""
    repo = make_repo(tmp_path.resolve())
    with_table(repo)
    tree = cut(repo)
    commit_in(tree, LEDGER, "base\nlease\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / LEDGER, "base\nlive\n")
    spike.commit_all(repo.root, "console: live ledger line")
    real_git = spike.git

    def git(cwd, *args, env=None):
        if args[:2] == ("rebase", "--continue"):
            return subprocess.CompletedProcess(args, 1, "", "planted: continue refused\n")
        return real_git(cwd, *args, env=env)

    monkeypatch.setattr(spike, "git", git)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError) as refused:
        refresh_mod.refresh(repo.root, "r")
    monkeypatch.setattr(spike, "git", real_git)
    message = str(refused.value)
    assert "could not go on after the rule settled %s: planted: continue refused" % before[:12] in (
        message
    )
    assert "no resolver rule settles it" not in message
    assert "conflicts in" not in message
    assert "CONFLICT" not in message, "the first rebase's conflict output is not the failure"
    assert not rebasing(tree)
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_plain_refresh_a_rebase_that_fails_without_a_conflict_names_its_own_stderr(
    tmp_path, monkeypatch
):
    """Review affd2683.1: with no path in conflict and no table line, the only failure text is the rebase's own stderr (a refusal, not a conflict), and it is named after "failed:"."""
    repo = make_repo(tmp_path.resolve())
    with_table(repo)
    tree = cut(repo)
    commit_in(tree, "code.txt", "lease side\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(repo.root / "other.txt", "live side\n")
    spike.commit_all(repo.root, "console: live edit")
    real_git = spike.git

    def git(cwd, *args, env=None):
        if args[:2] == ("rebase", "--onto"):
            return subprocess.CompletedProcess(args, 1, "", "planted: rebase refused\n")
        return real_git(cwd, *args, env=env)

    monkeypatch.setattr(spike, "git", git)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError) as refused:
        refresh_mod.refresh(repo.root, "r")
    monkeypatch.setattr(spike, "git", real_git)
    message = str(refused.value)
    assert message.endswith("failed: planted: rebase refused; every tree is as it was"), message
    assert "conflicts in" not in message
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_plain_refresh_a_code_conflict_names_the_path_no_rule_settles(tmp_path):
    """Silent control for 4254f472.2: a path in conflict is still named, with the table's own line."""
    repo = make_repo(tmp_path.resolve())
    with_table(repo)
    tree = cut(repo)
    commit_in(tree, "code.txt", "lease side\n")
    spike.write(repo.root / "code.txt", "live side\n")
    spike.commit_all(repo.root, "console: live edit")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "conflicts in: code.txt; every tree is as it was; unresolved: code.txt" in result.stderr


def test_refresh_resolve_a_failed_commit_listing_keeps_the_record_and_refuses(
    tmp_path, monkeypatch
):
    """Review 9952685b.2: a `rev-list` that fails is no "nothing changed": the earlier record stays, the trees go back and the refresh is refused by name."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    earlier = resolved_file(repo)
    earlier.parent.mkdir(parents=True, exist_ok=True)
    text = '{"lease": "r", "at": "2020-01-01T00:00:00Z", "changed": [{"old": "a", "new": "b"}]}\n'
    earlier.write_text(text, encoding="utf-8")
    settle(tree)
    real_git = spike.git

    def git(cwd, *args, env=None):
        if args[:2] == ("rev-list", "--reverse"):
            return subprocess.CompletedProcess(args, 128, "", "planted: rev-list failed\n")
        return real_git(cwd, *args, env=env)

    monkeypatch.setattr(spike, "git", git)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError, match=r"could not read its hand-resolved.*planted"):
        refresh_mod.refresh(repo.root, "r", refresh_mod.RESOLVE)
    monkeypatch.setattr(spike, "git", real_git)
    assert earlier.read_text(encoding="utf-8") == text
    assert heads_of(tree) == before
    assert "refreshed_from" not in record_of(repo, "r")


def test_refresh_resolve_a_pin_failure_leaves_no_record(tmp_path, monkeypatch):
    """Review 9952685b.3: the pins fail after the hand resolution, the refresh is rolled back, and no record names commits the lease no longer holds."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)

    def move_pin(*_args):
        message = "git update-ref failed: planted"
        raise RuntimeError(message)

    monkeypatch.setattr(refresh_mod, "_move_pin", move_pin)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError, match="moving the pin of lease r failed"):
        refresh_mod.refresh(repo.root, "r", refresh_mod.RESOLVE)
    assert not resolved_file(repo).exists()
    assert heads_of(tree) == before


def test_refresh_resolve_a_record_that_cannot_be_written_puts_trees_and_pins_back(tmp_path):
    """Review 9952685b.4: the record's folder is a file, so the write fails after the pins moved; every tree and pin is back and the refusal names the record."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    spike.must(repo.root, "update-ref", spike.PIN_SPACE + "r", before["."])
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    settle(tree)
    blocker = resolved_file(repo).parent
    blocker.write_text("not a folder\n", encoding="utf-8")
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 1, result.stdout
    assert "could not record its hand-resolved commits" in result.stderr
    assert "the pins are as they were" in result.stderr
    assert heads_of(tree) == before
    assert pin_of(repo, tree, ".") == before["."]
    record = record_of(repo, "r")
    assert "refreshed_from" not in record
    assert "refresh_stopped" not in record


def _status_reads_beside_index_writes(tree, rounds=100, min_reads=5, read=None):
    """Run `read` (default: `git status --porcelain` in `tree`) in a loop beside `rounds` index writes; at least `min_reads` reads must finish before the writes end."""
    stop = threading.Event()
    # Each read's monotonic finish time: a read still running at `stop.set()` overlapped no write the count can vouch for (review e059e407.1).
    reads = []

    def status():
        spike.git(tree, "status", "--porcelain")

    do_read = read or status

    def hammer():
        while not stop.is_set():
            do_read()
            reads.append(time.monotonic())

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    reader = pool.submit(hammer)
    writes_ended = None
    try:
        for n in range(rounds):
            spike.write(tree / "code.txt", "round %d\n" % n)
            spike.must(tree, "add", "--", "code.txt")
        writes_ended = time.monotonic()
    finally:
        stop.set()
        join_reader(pool, reader, sys.exc_info()[1])
    overlapping = [r for r in reads if r <= writes_ended]
    assert len(overlapping) >= min_reads, (
        f"only {len(overlapping)} status reads overlapped the {rounds} index writes"
    )


def test_a_background_status_read_cannot_hold_the_lease_index_lock(tmp_path):
    """Finding eb30bfc1: `worktree lease`, `commit` and `land` end by starting a detached snapshot build that reads every lease with `git status`, and a plain status takes `index.lock` for an opportunistic refresh. A test's next `git add` or `git commit` in the lease then died on "index.lock: File exists" whenever the build was still running (seen 5 times in 25 runs under load, `-n 12`). The module sets GIT_OPTIONAL_LOCKS=0, which the detached build inherits; a status that runs beside a hundred index writes must leave every one of them alone."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    _status_reads_beside_index_writes(tree)


def test_control_a_status_read_that_finishes_after_the_writes_is_not_an_overlapping_read(tmp_path):
    """Review e059e407.1: a read still running when the write loop ends finishes after `stop.set()` and counts zero, so `min_reads=1` fails."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    with pytest.raises(AssertionError, match="only 0 status reads overlapped"):
        _status_reads_beside_index_writes(tree, rounds=1, min_reads=1, read=lambda: time.sleep(2))


NEW_SUB = "private/added"


def add_submodule_on_live(repo):
    """Register a second submodule on the live branch after a lease was cut (commit 1b191ecf3b did this with private/ai-lab). Returns the console tip."""
    origin = repo.root.parent / "added-origin"
    spike.must(repo.root.parent, "init", "-q", "-b", "main", str(origin))
    spike.write(origin / "code.txt", "added\n")
    spike.commit_all(origin, "added: first")
    spike.must(
        repo.root, "-c", "protocol.file.allow=always", "submodule", "add", str(origin), NEW_SUB
    )
    spike.commit_all(repo.root, "console: register %s" % NEW_SUB)
    return spike.must(repo.root, "rev-parse", "HEAD")


def test_refresh_admits_a_lease_cut_before_a_submodule_was_added(tmp_path):
    """Land queue entries 895 and 904 (2026-12-08): leases cut before private/ai-lab was registered were refused as repair candidates with "the lease holds no tree for private/ai-lab", so their areas never closed. A lease whose base predates a submodule holds no commit in it; it moves onto the tip with that submodule unchanged at the tip's gitlink, and a second refresh admits it again."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree, "mine.txt", "mine\n")
    mine = spike.must(tree, "rev-parse", "HEAD")
    tip = add_submodule_on_live(repo)
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "rev-parse", "HEAD~1") == tip
    assert (tree / "mine.txt").read_text(encoding="utf-8") == "mine\n"
    assert NEW_SUB not in record_of(repo, "r")["base"]
    spike.write(repo.root / "later.txt", "later\n")
    spike.commit_all(repo.root, "console: later")
    again = run_refresh(repo.root, "r")
    assert again.returncode == 0, again.stderr
    assert spike.must(tree, "rev-parse", "HEAD~1") == spike.must(repo.root, "rev-parse", "HEAD")
    # The plain land reads the repos of the lease's base, so the refreshed lease lands its console commit alone.
    landed = run_land(repo.root, "r")
    assert landed.returncode == 0, landed.stderr
    picks = [line for line in landed.stdout.splitlines() if "cherry-pick" in line]
    assert picks == ["git cherry-pick -x %s" % spike.must(tree, "rev-parse", "HEAD")], landed.stdout
    assert mine != spike.must(tree, "rev-parse", "HEAD")
    spike.must(repo.root, *picks[0].split()[1:])
    assert (repo.root / "mine.txt").read_text(encoding="utf-8") == "mine\n"


def test_control_refresh_still_refuses_a_lease_whose_submodule_tree_is_gone(tmp_path):
    """The control: a submodule in the lease's base, where it holds a commit, still needs its tree; with the tree gone the refresh is refused by name and nothing moves."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    commit_in(tree / SUB, "sub-mine.txt", "mine\n")
    head = spike.must(tree, "rev-parse", "HEAD")
    advance_live(repo)
    subprocess.run(["rm", "-rf", str(tree / SUB)], check=True)
    result = run_refresh(repo.root, "r")
    assert result.returncode != 0
    assert "the lease holds no tree for %s" % SUB in result.stderr + result.stdout
    assert spike.must(tree, "rev-parse", "HEAD") == head


def test_refresh_refuses_a_dirty_edit_equal_only_to_an_older_version_on_the_live_branch(tmp_path):
    """A dirty edit that returns a file to an older version of the live branch is no content the tip holds: the rebase onto the tip carries the tip's version, so a waiver would discard the edit (`worktree refresh d778be9d-1148`, 2026-12-08: an edit reverting ci-mobile-android.yml to its pre-aab759b42b blob was waived and lost). The refresh refuses, names the path and leaves the edit."""
    repo = make_repo(tmp_path.resolve())
    land_on_live(repo, "rev.txt", "old\n")
    land_on_live(repo, "rev.txt", "base\n")
    tree = cut(repo)
    land_on_live(repo, "rev.txt", "tip\n")
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(tree / "rev.txt", "old\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1, result.stderr
    assert "dirty" in result.stderr
    assert "rev.txt" in result.stderr
    assert "waived:" not in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before
    assert (tree / "rev.txt").read_text(encoding="utf-8") == "old\n"


def test_control_refresh_waives_a_dirty_edit_equal_to_the_tip_over_an_older_version(tmp_path):
    """Control: the same history with the dirty content equal to the tip's version is waived and the refresh moves the lease."""
    repo = make_repo(tmp_path.resolve())
    land_on_live(repo, "rev.txt", "old\n")
    land_on_live(repo, "rev.txt", "base\n")
    tree = cut(repo)
    land_on_live(repo, "rev.txt", "tip\n")
    spike.write(tree / "rev.txt", "tip\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert "waived: r rev.txt (content equals the live branch)" in result.stderr
    assert (tree / "rev.txt").read_text(encoding="utf-8") == "tip\n"
    assert spike.must(tree, "status", "--porcelain") == ""


# ---- review ab9c0396.2: every rollback path enters the tips it discards, not only the pin failure ----


def test_abort_of_a_stopped_refresh_enters_the_rebased_tip_it_discards(tmp_path):
    """Review ab9c0396.2: `--abort` resets the submodule tree off its finished rebase, so that tip is entered as replaced; the console tree only stopped mid-rebase and sits at its old head, so nothing is entered for it."""
    repo, tree, before, _tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    rebased = spike.must(tree / SUB, "rev-parse", "HEAD")
    assert rebased != before[SUB]
    assert run_refresh(repo.root, "r", "--abort").returncode == 0
    replaced = record_of(repo, "r")[lease.REFRESH_REPLACED]
    assert set(replaced) == {SUB}
    assert replaced[SUB] == [rebased]


def test_a_hand_resolved_read_failure_enters_the_rebased_tips_it_discards(tmp_path, monkeypatch):
    """Review ab9c0396.2: the refresh rolled back because its hand-resolved commits could not be read still leaves the rebased tips of both trees entered as replaced, and the heads as they were."""
    repo, tree, heads = pinned_lease(tmp_path)

    def unreadable(*_args):
        message = "planted unreadable replay"
        raise RuntimeError(message)

    monkeypatch.setattr(refresh_mod, "_hand_resolved", unreadable)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")
    with pytest.raises(lease.LeaseRefusedError, match="could not read its hand-resolved"):
        refresh_mod.refresh(repo.root, "r")
    assert heads_of(tree) == heads
    replaced = record_of(repo, "r")[lease.REFRESH_REPLACED]
    assert set(replaced) == {".", SUB}
    assert all(heads[key] not in replaced[key] for key in replaced)


def _shared_refresh(tmp_path, monkeypatch, live_path, rc=0):
    """A lease cut, then a live commit writing `live_path`, then an in-process refresh with the build and the re-seed stood in. Returns the refresh's lines (or the error it raised) and the trees the build was asked to run in."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    spike.write(repo.root / live_path, "export const x = 1;\n")
    spike.commit_all(repo.root, "console: live %s" % live_path)
    built: list[pathlib.Path] = []
    monkeypatch.setattr(refresh_mod, "RESEED", lambda *_a: None)
    monkeypatch.setenv("REDIACC_LAND_LOCK_WAIT", "0")

    def build(where):
        built.append(pathlib.Path(where))
        return rc, "planted build output"

    monkeypatch.setattr(refresh_mod, "REBUILD", build)
    return repo, tree, built


def test_refresh_that_moves_shared_source_rebuilds_the_shared_dist(tmp_path, monkeypatch):
    """2026-12-15: a refresh moved packages/shared/src under a lease and built nothing, so the floor failed on a stale contract hash. A move touching that source runs the build in the lease tree once."""
    repo, tree, built = _shared_refresh(tmp_path, monkeypatch, "packages/shared/src/x.ts")
    lines = refresh_mod.refresh(repo.root, "r")
    assert built == [tree]
    assert any("rebuilt packages/shared/dist" in line for line in lines), lines
    assert (tree / "packages/shared/src/x.ts").is_file()


def test_refresh_that_leaves_shared_source_alone_builds_nothing(tmp_path, monkeypatch):
    """Control: a move touching no packages/shared/src path (shared's own package.json included) runs no build."""
    repo, tree, built = _shared_refresh(tmp_path, monkeypatch, "packages/shared/package.json")
    lines = refresh_mod.refresh(repo.root, "r")
    assert built == []
    assert not any("rebuilt" in line for line in lines), lines
    assert (tree / "packages/shared/package.json").is_file()


def test_refresh_whose_shared_rebuild_fails_says_so_and_exits_non_zero(tmp_path, monkeypatch):
    """A failed build is never silent: the refresh raises naming the exit code and the command to rerun, and the lease stays on the tip it moved to."""
    repo, tree, built = _shared_refresh(tmp_path, monkeypatch, "packages/shared/src/x.ts", rc=2)
    tip = spike.must(repo.root, "rev-parse", "HEAD")
    with pytest.raises(
        lease.LeaseRefusedError, match=r"exited 2 in the lease.*packages/shared/dist is stale"
    ):
        refresh_mod.refresh(repo.root, "r")
    assert built == [tree]
    assert spike.must(tree, "rev-parse", "HEAD") == tip


def test_refresh_admits_untracked_records_the_lease_commit_hooks_wrote(tmp_path):
    """Untracked review and ledger records are hook byproducts the main checkout owns: they neither refuse the refresh nor are removed, and the lease still moves to the live tip."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    live, _sub = advance_live(repo)
    review = tree / "agent" / "reviews" / "1121-1" / ("9" * 40 + ".md")
    ledger = tree / "agent" / "ledgers" / "review-security.jsonl"
    spike.write(review, "review\n")
    spike.write(ledger, "{}\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == live
    assert review.read_text(encoding="utf-8") == "review\n"
    assert ledger.read_text(encoding="utf-8") == "{}\n"


def test_control_refresh_refuses_a_hook_record_beside_a_stray_untracked_file(tmp_path):
    """Control: the same records beside an untracked file elsewhere, or a tracked edit under agent/, still refuse."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    advance_live(repo)
    before = spike.must(tree, "rev-parse", "HEAD")
    spike.write(tree / "agent" / "ledgers" / "review-security.jsonl", "{}\n")
    spike.write(tree / "agent" / "notes.md", "stray\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 1
    assert "dirty" in result.stderr
    assert "agent/notes.md" in result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == before


def test_refresh_sets_aside_an_untracked_record_the_live_branch_tracks(tmp_path):
    """The live branch commits review records, so git would refuse to overwrite the lease's untracked copy: it is moved into the lease's git dir, named in one line, and the rebase then reaches the tip with the tracked copy in place."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    rel = "agent/reviews/1121-1/" + "9" * 40 + ".md"
    spike.write(repo.root / rel, "tracked on the tip\n")
    spike.commit_all(repo.root, "console: review record")
    live = spike.must(repo.root, "rev-parse", "HEAD")
    spike.write(tree / rel, "lease copy\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert spike.must(tree, "rev-parse", "HEAD") == live
    assert (tree / rel).read_text(encoding="utf-8") == "tracked on the tip\n"
    git_dir = pathlib.Path(spike.must(tree, "rev-parse", "--absolute-git-dir"))
    assert (git_dir / "refresh-stale" / rel).read_text(encoding="utf-8") == "lease copy\n"
    assert "moved: r %s" % rel in result.stderr
    assert spike.must(tree, "status", "--porcelain") == ""


def test_refresh_leaves_an_untracked_record_the_live_branch_does_not_track(tmp_path):
    """A hook record the rebase target does not track is no obstacle: it stays in place and nothing is set aside."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    advance_live(repo)
    rel = "agent/reviews/1121-1/" + "8" * 40 + ".md"
    spike.write(tree / rel, "lease only\n")
    result = run_refresh(repo.root, "r")
    assert result.returncode == 0, result.stderr
    assert (tree / rel).read_text(encoding="utf-8") == "lease only\n"
    assert "moved:" not in result.stderr
    git_dir = pathlib.Path(spike.must(tree, "rev-parse", "--absolute-git-dir"))
    assert not (git_dir / "refresh-stale").exists()


def test_set_aside_keeps_the_copy_of_an_earlier_refresh(tmp_path):
    """A second set-aside of the same path keeps the first preserved copy and lands beside it."""
    repo = make_repo(tmp_path.resolve())
    tree = cut(repo)
    rel = "agent/reviews/1121-1/" + "7" * 40 + ".md"
    spike.write(repo.root / rel, "tracked\n")
    spike.commit_all(repo.root, "console: review record")
    new = spike.must(repo.root, "rev-parse", "HEAD")
    git_dir = pathlib.Path(spike.must(tree, "rev-parse", "--absolute-git-dir"))
    for text in ("first\n", "second\n", "third\n"):
        spike.write(tree / rel, text)
        refresh_mod._set_aside("r", lease.CONSOLE, tree, repo.root / ".git", new, ["? " + rel])
    base = git_dir / "refresh-stale" / rel
    assert base.read_text(encoding="utf-8") == "first\n"
    assert base.with_name(base.name + ".1").read_text(encoding="utf-8") == "second\n"
    assert base.with_name(base.name + ".2").read_text(encoding="utf-8") == "third\n"


def test_refresh_resolve_leaves_a_hook_record_in_a_stopped_tree(tmp_path):
    """A hook record under agent/reviews in a tree stopped at a conflict is no stray: the second run finishes with the record still in place."""
    repo, tree, _before, tip, _sub_tip = stopped_lease(tmp_path)
    assert run_refresh(repo.root, "r", "--resolve").returncode == 1
    rel = "agent/reviews/1121-1/" + "6" * 40 + ".md"
    spike.write(tree / rel, "record\n")
    settle(tree)
    result = run_refresh(repo.root, "r", "--resolve")
    assert result.returncode == 0, result.stderr
    assert not rebasing(tree)
    assert (tree / rel).read_text(encoding="utf-8") == "record\n"
    assert spike.must(tree, "merge-base", tip, "HEAD") == tip
