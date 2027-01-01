"""The check-phase marker of a landing (`rediacc_ci.dev.land_phase`) in throwaway repositories."""

from __future__ import annotations

import os
import subprocess
import sys

import pytest

from rediacc_ci.dev import land_phase


@pytest.fixture
def repo(tmp_path):
    root = tmp_path / "repo"
    root.mkdir()
    subprocess.run(["git", "-C", str(root), "init", "-q"], check=True)
    return root


def _dead_pid():
    """A pid that ran and exited, so `kill -0` reports it gone."""
    proc = subprocess.Popen([sys.executable, "-c", "pass"])
    proc.wait()
    return proc.pid


def test_the_marker_names_the_landing_for_the_length_of_the_check(repo):
    common = land_phase.common_dir(repo)
    assert land_phase.checks_live(common) == []
    with land_phase.check_phase(repo, "w1") as path:
        assert path == common / ("rediacc-land.check.%d" % os.getpid())
        assert land_phase.checks_live(common) == [(os.getpid(), "w1")]
        assert land_phase.lease_in_check(common, "w1") == (os.getpid(), "w1")
        # Control: another lease is not mid-land, so its refresh is free.
        assert land_phase.lease_in_check(common, "w2") is None
    assert land_phase.checks_live(common) == []
    assert not path.exists()


def test_the_marker_is_removed_when_the_check_raises(repo):
    with pytest.raises(RuntimeError), land_phase.check_phase(repo, "w1"):
        raise RuntimeError
    assert land_phase.checks_live(land_phase.common_dir(repo)) == []


def test_a_batch_label_covers_each_of_its_leases(repo):
    common = land_phase.common_dir(repo)
    path = land_phase.enter_check(repo, "batch:w1,w2")
    assert land_phase.lease_in_check(common, "w2") == (os.getpid(), "batch:w1,w2")
    assert land_phase.lease_in_check(common, "w") is None
    land_phase.leave_check(path)
    land_phase.leave_check(path)
    land_phase.leave_check(None)


def test_two_landings_check_at_once_and_each_removes_its_own_marker(repo):
    common = land_phase.common_dir(repo)
    other = subprocess.Popen([sys.executable, "-c", "import time; time.sleep(60)"])
    try:
        theirs = land_phase.enter_check(repo, "w2", pid=other.pid)
        mine = land_phase.enter_check(repo, "w1")
        assert sorted(land_phase.checks_live(common)) == sorted(
            [(os.getpid(), "w1"), (other.pid, "w2")]
        )
        land_phase.leave_check(mine)
        assert land_phase.checks_live(common) == [(other.pid, "w2")]
    finally:
        other.kill()
        other.wait()
    # The other landing was killed with its marker in place: it is stale now.
    assert theirs.exists()
    assert land_phase.checks_live(common) == []


def test_a_marker_of_a_gone_pid_is_stale_and_the_next_writer_removes_it(repo):
    common = land_phase.common_dir(repo)
    stale = land_phase.enter_check(repo, "w1", pid=_dead_pid())
    assert stale.exists()
    assert land_phase.checks_live(common) == []
    assert land_phase.lease_in_check(common, "w1") is None
    path = land_phase.enter_check(repo, "w2")
    assert not stale.exists()
    land_phase.leave_check(path)


def test_a_reused_pid_with_another_start_time_is_stale(repo, monkeypatch):
    common = land_phase.common_dir(repo)
    monkeypatch.setattr(land_phase, "start_ticks", lambda _pid: 100)
    marker = common / ("rediacc-land.check.%d" % os.getpid())
    marker.write_text("%d 101 w1\n" % os.getpid(), encoding="utf-8")
    assert land_phase.checks_live(common) == []
    # Control: the same pid with the start time it has is live, and so is one whose start time was never read.
    marker.write_text("%d 100 w1\n" % os.getpid(), encoding="utf-8")
    assert land_phase.checks_live(common) == [(os.getpid(), "w1")]
    marker.write_text("%d 0 w1\n" % os.getpid(), encoding="utf-8")
    assert land_phase.checks_live(common) == [(os.getpid(), "w1")]


def test_start_ticks_reads_field_22_past_a_command_name_with_spaces_and_parentheses(tmp_path):
    stat = tmp_path / "7" / "stat"
    stat.parent.mkdir()
    fields = ["S"] + [str(n) for n in range(4, 22)] + ["4242", "23"]
    stat.write_text("7 (a (b) c) %s\n" % " ".join(fields), encoding="utf-8")
    assert land_phase.start_ticks(7, proc=str(tmp_path)) == 4242
    # No such process directory: 0, which readers take as "cannot say".
    assert land_phase.start_ticks(8, proc=str(tmp_path)) == 0


def test_an_unreadable_marker_holds_every_lease(repo):
    common = land_phase.common_dir(repo)
    (common / "rediacc-land.check.x").write_text("not a marker\n", encoding="utf-8")
    assert land_phase.checks_live(common) == [(0, "")]
    assert land_phase.lease_in_check(common, "anything") == (0, "")


def test_the_marker_is_read_from_a_linked_tree_too(repo, tmp_path):
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="t",
        GIT_AUTHOR_EMAIL="t@example.test",
        GIT_COMMITTER_NAME="t",
        GIT_COMMITTER_EMAIL="t@example.test",
    )
    subprocess.run(
        ["git", "-C", str(repo), "commit", "-q", "--allow-empty", "--no-gpg-sign", "-m", "base"],
        check=True,
        env=env,
    )
    linked = tmp_path / "linked"
    subprocess.run(
        ["git", "-C", str(repo), "worktree", "add", "-q", "--detach", str(linked)], check=True
    )
    with land_phase.check_phase(repo, "w1"):
        assert land_phase.checks_live(land_phase.common_dir(linked)) == [(os.getpid(), "w1")]
