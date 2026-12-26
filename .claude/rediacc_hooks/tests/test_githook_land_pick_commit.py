"""No commit ends a running land's stopped pick (worklist #176c559e, PR-TASK 29d3123a, `githooks.land_pick_commit_refusal`).

WHY. The land queue cherry-picks leases into the main checkout, and git clears `CHERRY_PICK_HEAD` on any successful commit there. On 2026-12-05 queue entry 103 staged its resolution of a conflicted pick, a lead `git commit -F <msg> -- <paths>` landed in the same checkout, and the queue's `continue` failed 9 s later with "error: no cherry-pick or revert in progress": the lease did not land.

WHAT IS PROVED, with REAL git and the real hooks in `test_githook_generated_artifacts.Tiny` (a repository of its own store with `core.hooksPath` on this checkout's hooks), a conflicted pick of `other/z.txt` left resolved and staged:
  a plain commit of another path, with the lock naming a live `worktree land --all` of this checkout, is refused, HEAD stays, `CHERRY_PICK_HEAD` survives, and the refusal names the running queue entry (red on the code before the check: the commit landed and the pick was gone);
  the land's own `cherry-pick --continue`, run below the process the lock names, lands;
  the same plain commit passes with no lock (a hand pick), with a lock naming a land of another checkout, with a dead pid, and with an unreadable lock (named on stderr);
  a stopped multi-commit pick reads through its `sequencer` directory too;
  with no pick in progress, a plain commit passes under a live land's lock.
"""

from __future__ import annotations

import importlib
import json
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

if TYPE_CHECKING:
    import pathlib

GD = importlib.import_module("rediacc_hooks.tests.test_githook_gen_docs")
GAT = importlib.import_module("rediacc_hooks.tests.test_githook_generated_artifacts")
# The landing tool for the fixtures (#5de20999: `wl_checks.argv_land` reads argv[1:5] `-m rediacc_ci worktree land` under a python argv[0], so a `-c` script carrying the words is no land).
LLO = importlib.import_module("rediacc_hooks.tests.test_githook_lease_landing_owned")

LOCK = "rediacc-land.lock"
REFUSAL = "its cherry-pick is stopped in this checkout"
NO_HOOKS = ("-c", "core.hooksPath=/dev/null")
LAND_ARGV = ("rediacc_ci", "worktree", "land", "--batch", "fixture-1", "--all")
CONTINUE_UNDER_LAND = (
    "import os, subprocess, sys\n"
    "open(sys.argv[1], 'w').write('%d fixture-1\\n' % os.getpid())\n"
    "r = subprocess.run(['git', '-C', sys.argv[2], '-c', 'core.editor=true',"
    " 'cherry-pick', '--continue'], capture_output=True, text=True)\n"
    "sys.stderr.write(r.stderr)\n"
    "sys.exit(r.returncode)\n"
)


class Stopped:
    """`Tiny` with a conflicted pick of `other/z.txt` (or of two commits, the first conflicting, for `multi`) left resolved and staged, as a land leaves it before its continue."""

    def __init__(self, base: pathlib.Path, multi: bool = False):
        self.t = GAT.Tiny(base)
        self.t.build()
        self.repo = self.t.repo
        self.git_dir = self.repo / ".git"
        self.lock = self.git_dir / LOCK
        self.procs: list[subprocess.Popen] = []
        ok = GD._env(COMMIT_POLICY_OK="1")
        GD._git(self.repo, "switch", "-q", "-c", "side", env=ok)
        self._commit_raw("other/z.txt", "theirs\n", "side")
        if multi:
            self._commit_raw("other/y.txt", "second\n", "side 2")
        GD._git(self.repo, "switch", "-q", GD.BRANCH, env=ok)
        self._commit_raw("other/z.txt", "ours\n", "main")
        self.tip = self.head()
        picked = ("side~2..side",) if multi else ("side",)
        stopped = GD._git(self.repo, *NO_HOOKS, "cherry-pick", "-x", *picked, check=False)
        assert stopped.returncode != 0, "the fixture pick did not conflict"
        assert (self.git_dir / "CHERRY_PICK_HEAD").is_file(), stopped.stderr
        assert (self.git_dir / "sequencer").is_dir() == multi
        (self.repo / "other" / "z.txt").write_text("resolved\n", encoding="utf-8")
        GD._git(self.repo, "add", "--", "other/z.txt")

    def _commit_raw(self, rel: str, text: str, msg: str) -> None:
        (self.repo / rel).write_text(text, encoding="utf-8")
        GD._git(self.repo, "add", "--", rel)
        GD._git(self.repo, *NO_HOOKS, "commit", "-q", "-m", msg, "--", rel)

    def head(self) -> str:
        return GD._git(self.repo, "rev-parse", "HEAD").stdout.strip()

    def spawn(self, cwd: pathlib.Path, *argv: str) -> int:
        proc = LLO._spawn(cwd, *argv)
        self.procs.append(proc)
        return proc.pid

    def hold(self, cwd: pathlib.Path | None = None) -> int:
        """Write the lock naming a live process with a land's argv in `cwd` (this checkout by default)."""
        pid = self.spawn(cwd or self.repo, *LAND_ARGV)
        self.lock.write_text("%d fixture-1\n" % pid, encoding="utf-8")
        return pid

    def plain_commit(self):
        """A lead's commit of a path the pick does not touch, staged in its own index (`GIT_INDEX_FILE` read from HEAD), which leaves the pick's staged resolution out as a9dca4cfa5 did. A pathspec commit never gets this far: git itself stops it with "cannot do a partial commit during a cherry-pick" before any hook runs. (process, HEAD moved)."""
        (self.repo / "other" / "lead.txt").write_text("lead work\n", encoding="utf-8")
        env = GD._env()
        env["GIT_INDEX_FILE"] = str(self.t.base / "lead-index")
        GD._git(self.repo, "read-tree", "HEAD", env=env)
        GD._git(self.repo, "add", "--", "other/lead.txt", env=env)
        msg = self.t.base / "lead-msg"
        msg.write_text("test(fixture): a lead commit\n", encoding="utf-8")
        before = self.head()
        proc = GD._git(self.repo, "commit", "-F", str(msg), env=env, check=False)
        return proc, self.head() != before

    def continue_under_land(self):
        command, env = LLO.tool_command(
            LAND_ARGV,
            env=GD._env(),
            code=CONTINUE_UNDER_LAND,
            args=(str(self.lock), str(self.repo)),
        )
        proc = subprocess.run(
            command,
            cwd=self.repo,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        return proc, self.head() != self.tip

    def close(self) -> None:
        for proc in self.procs:
            proc.kill()
            proc.wait()


@pytest.fixture
def stopped(tmp_path):
    fx = Stopped(tmp_path)
    yield fx
    fx.close()


def test_a_plain_commit_under_a_live_land_with_a_stopped_pick_is_refused(stopped):
    stopped.hold()
    queue = stopped.git_dir / "rediacc-land-queue.jsonl"
    queue.write_text(
        json.dumps({"event": "enqueue", "n": 7, "ids": ["fixture-1"], "me": "fixture"})
        + "\n"
        + json.dumps({"event": "start", "n": 7})
        + "\n",
        encoding="utf-8",
    )
    proc, moved = stopped.plain_commit()
    assert proc.returncode != 0, "a commit beside a running land's stopped pick was admitted"
    assert not moved
    assert (stopped.git_dir / "CHERRY_PICK_HEAD").is_file(), "the commit ended the land's pick"
    assert REFUSAL in proc.stderr, proc.stderr
    assert "entry 7 (fixture-1)" in proc.stderr, proc.stderr
    assert "./run.sh worktree land --queue --status" in proc.stderr, proc.stderr


def test_the_lands_own_continue_lands(stopped):
    proc, moved = stopped.continue_under_land()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert REFUSAL not in proc.stderr


def _no_lock(_s) -> None:
    return None


def _dead(s) -> None:
    gone = subprocess.Popen([sys.executable, "-c", "pass"])
    gone.wait()
    s.lock.write_text("%d fixture-1\n" % gone.pid, encoding="utf-8")


def _another_checkout(s) -> None:
    s.hold(cwd=s.t.base)


@pytest.mark.parametrize(
    "plant", [_no_lock, _dead, _another_checkout], ids=lambda f: f.__name__.strip("_")
)
def test_a_plain_commit_with_no_live_land_of_this_checkout_passes(stopped, plant):
    plant(stopped)
    proc, moved = stopped.plain_commit()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert REFUSAL not in proc.stderr


def test_an_unreadable_lock_is_named_and_passes(stopped):
    stopped.lock.mkdir()
    proc, moved = stopped.plain_commit()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert "the land lock %s could not be read" % stopped.lock in proc.stderr, proc.stderr


def test_a_stopped_multi_commit_pick_is_held_too(tmp_path):
    fx = Stopped(tmp_path, multi=True)
    try:
        fx.hold()
        proc, moved = fx.plain_commit()
    finally:
        fx.close()
    assert proc.returncode != 0, "a commit beside a running land's stopped pick was admitted"
    assert not moved
    assert "CHERRY_PICK_HEAD and sequencer" in proc.stderr, proc.stderr


def test_no_pick_under_a_live_land_passes(tmp_path):
    t = GAT.Tiny(tmp_path)
    t.build()
    land = LLO._spawn(t.repo, *LAND_ARGV)
    try:
        (t.repo / ".git" / LOCK).write_text("%d fixture-1\n" % land.pid, encoding="utf-8")
        (t.repo / "other" / "z.txt").write_text("changed\n", encoding="utf-8")
        proc, moved, _ran = t.commit("other/z.txt")
    finally:
        land.kill()
        land.wait()
    assert proc.returncode == 0, proc.stderr[-2500:]
    assert moved
    assert REFUSAL not in proc.stderr
