"""Read-only `git status` calls of the dev tooling pass `--no-optional-locks`.

A plain `git status` takes index.lock for its opportunistic index refresh, so a read by tooling in a lease tree collides with a writer's `git add` there ("index.lock: File exists"). The collision tests run a real scratch repository: `worktree.dirty_paths` in a loop beside 100 `git add` calls (no failure), and a plain-status loop as the control (still collides). The unit rows record the argv each changed helper hands to git.
"""

from __future__ import annotations

import concurrent.futures
import pathlib
import re
import subprocess
import sys
import threading
import time
from typing import Any, cast

import pytest

from rediacc_ci.dev import (
    branch_sync,
    git_bounded,
    i18n_lock,
    land_preflight,
    land_queue,
    landing,
    landing_promote,
    worktree,
)

FLAG = "--no-optional-locks"
MIN_OVERLAPPING_READS = 5
DEV = pathlib.Path(worktree.__file__).parent
GIT_ENV = {
    "GIT_AUTHOR_NAME": "t",
    "GIT_AUTHOR_EMAIL": "t@example.invalid",
    "GIT_COMMITTER_NAME": "t",
    "GIT_COMMITTER_EMAIL": "t@example.invalid",
    "GIT_CONFIG_GLOBAL": "/dev/null",
    "GIT_CONFIG_SYSTEM": "/dev/null",
}


@pytest.fixture
def repo(tmp_path, monkeypatch):
    for key, value in GIT_ENV.items():
        monkeypatch.setenv(key, value)
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    for k in range(200):
        (tmp_path / ("f%d.txt" % k)).write_text("x")
    subprocess.run(["git", "-C", str(tmp_path), "add", "."], check=True)
    subprocess.run(["git", "-C", str(tmp_path), "commit", "-qm", "seed"], check=True)
    return tmp_path


def join_reader(pool, future, write_error):
    """Stop-side of a reader beside a write loop: always shut the pool down, and never drop an error. A reader that died re-raises here so it cannot pass vacuously; when the write loop raised too, the write loop's error is raised with the reader's chained as its cause (review 98397102.2)."""
    try:
        reader_error = future.exception()
    finally:
        pool.shutdown()
    if write_error is not None:
        if reader_error is not None:
            raise write_error from reader_error
        raise write_error
    if reader_error is not None:
        raise reader_error


def _collisions(repo, reader, rounds=100, min_reads=MIN_OVERLAPPING_READS):
    """Run `reader()` in a thread while `rounds` `git add` calls run; the add failures that name index.lock. At least `min_reads` reads must finish before the adds end."""
    stop = threading.Event()
    # Each read's monotonic finish time: a read still running at `stop.set()` overlapped no add the count can vouch for (review e059e407.1).
    reads = []

    def loop():
        while not stop.is_set():
            reader()
            reads.append(time.monotonic())

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    looper = pool.submit(loop)
    failures = 0
    adds_ended = None
    try:
        for k in range(rounds):
            path = repo / ("n%d.txt" % k)
            path.write_text("y")
            done = subprocess.run(
                ["git", "-C", str(repo), "add", path.name],
                capture_output=True,
                text=True,
                check=False,
            )
            if done.returncode != 0 and "index.lock" in done.stderr:
                failures += 1
        adds_ended = time.monotonic()
    finally:
        stop.set()
        join_reader(pool, looper, sys.exc_info()[1])
    overlapping = [r for r in reads if r <= adds_ended]
    assert len(overlapping) >= min_reads, f"only {len(overlapping)} reads overlapped the adds"
    return failures


def _plain_status(repo):
    subprocess.run(
        ["git", "-C", str(repo), "status", "--porcelain"], capture_output=True, check=False
    )


def test_dirty_paths_never_collides_with_git_add(repo):
    assert _collisions(repo, lambda: worktree.dirty_paths(repo)) == 0


COLLISION_ATTEMPTS = 8


def _collisions_eventually(repo, reader, attempts=COLLISION_ATTEMPTS, collide=None):
    """Total index.lock failures over up to `attempts` batches of adds, stopping at the first batch that collides. One batch of 100 adds beside a plain status is a race that sometimes sees no collision on a loaded machine (a floor run of 1900 tests under xdist did), so the positive control retries; the negative test above still needs zero in its single batch."""
    collide = collide or _collisions
    total = 0
    for _ in range(attempts):
        total += collide(repo, reader)
        if total:
            break
    return total


def _stale_then_plain_status(repo):
    """Make every tracked file stat-dirty, then run a plain status: the status must refresh the index and so take index.lock on every read, not only when an add happened to leave a stale entry."""
    for k in range(200):
        (repo / ("f%d.txt" % k)).touch()
    _plain_status(repo)


def test_control_plain_status_still_collides(repo):
    assert _collisions_eventually(repo, lambda: _stale_then_plain_status(repo)) > 0


def test_control_the_collision_control_retries_a_batch_that_saw_none(repo):
    """The positive control passes when a later batch collides, and still fails when none of its attempts does."""
    seen = []

    def third_batch_collides(_repo, _reader):
        seen.append(1)
        return 1 if len(seen) == 3 else 0

    assert _collisions_eventually(repo, None, collide=third_batch_collides) == 1
    assert len(seen) == 3
    seen.clear()
    assert (
        _collisions_eventually(
            repo, None, attempts=4, collide=lambda *_a: cast("Any", seen).append(1) or 0
        )
        == 0
    )
    assert len(seen) == 4


def test_control_a_read_that_finishes_after_the_adds_is_not_an_overlapping_read(repo):
    """Review e059e407.1: a read still running when the adds end finishes after `stop.set()` and counts zero, so `min_reads=1` fails."""

    with pytest.raises(AssertionError, match="only 0 reads overlapped"):
        _collisions(repo, lambda: time.sleep(2), rounds=1, min_reads=1)


def test_control_both_the_add_loop_and_the_reader_raising_loses_neither_error(repo, monkeypatch):
    """Review 98397102.2: the reader's error used to replace the add loop's. Now the add loop's error is raised with the reader's chained."""

    def dying_reader():
        raise RuntimeError("reader died")

    real_run = subprocess.run

    def failing_add(argv, **kwargs):
        if "add" in argv:
            raise OSError("add loop died")
        return real_run(argv, **kwargs)

    monkeypatch.setattr(subprocess, "run", failing_add)
    with pytest.raises(OSError, match="add loop died") as caught:
        _collisions(repo, dying_reader, rounds=1, min_reads=0)
    assert isinstance(caught.value.__cause__, RuntimeError)


class _Recorder:
    def __init__(self, monkeypatch):
        self.calls = []
        monkeypatch.setattr(git_bounded, "run", self.run)

    def run(self, argv, **_kwargs):
        self.calls.append(list(argv))
        return git_bounded.GitResult(argv, 0, "", "")

    def status_calls(self):
        return [c for c in self.calls if "status" in c]


def _assert_flagged(rec):
    calls = rec.status_calls()
    assert calls, "no git status was run"
    for call in calls:
        assert call.index(FLAG) < call.index("status"), call


def test_worktree_dirty_paths_flag(monkeypatch, tmp_path):
    rec = _Recorder(monkeypatch)
    worktree.dirty_paths(tmp_path)
    _assert_flagged(rec)


def test_worktree_git_read_flag_for_every_read(monkeypatch, tmp_path):
    rec = _Recorder(monkeypatch)
    worktree._git_read(tmp_path, "worktree", "list", "--porcelain")
    assert rec.calls[0][3] == FLAG


def test_land_queue_paths_clean_flag(monkeypatch, tmp_path):
    rec = _Recorder(monkeypatch)
    land_queue._paths_clean(tmp_path, ["a"])
    _assert_flagged(rec)


def test_land_preflight_dirty_submodules_flag(monkeypatch, tmp_path):
    (tmp_path / "sub").mkdir()
    (tmp_path / "sub" / ".git").write_text("gitdir: x")
    rec = _Recorder(monkeypatch)
    land_preflight.dirty_submodules(tmp_path, ["sub"])
    _assert_flagged(rec)


def test_branch_sync_dirty_paths_flag(monkeypatch, tmp_path):
    rec = _Recorder(monkeypatch)
    branch_sync._dirty_paths(tmp_path)
    _assert_flagged(rec)


def test_i18n_lock_dirty_flag(monkeypatch, tmp_path):
    rec = _Recorder(monkeypatch)
    seen = []

    def git(_where, *args):
        seen.append(args)
        return rec.run(["git", *args])

    i18n_lock._dirty(git, tmp_path, ".", "a.json")
    assert seen[0][0] == FLAG
    assert seen[0][1] == "status"


def test_landing_dirty_flag(monkeypatch, tmp_path):
    rec = _Recorder(monkeypatch)
    landing.dirty(tmp_path)
    _assert_flagged(rec)


def test_landing_promote_dirty_flag(monkeypatch, tmp_path):
    rec = _Recorder(monkeypatch)
    monkeypatch.setattr(landing_promote, "_record_globs", lambda _tree: [])
    landing_promote._dirty(tmp_path)
    _assert_flagged(rec)


@pytest.mark.parametrize(
    "name",
    [
        "worktree_spike.py",
        "lease_gitlinks.py",
        "land_migrations.py",
        "landing.py",
        "landing_promote.py",
        "land_queue.py",
        "land_preflight.py",
        "branch_sync.py",
        "i18n_lock.py",
    ],
)
def test_every_status_literal_follows_the_flag(name):
    """Source scan for the callers not reachable without a full fixture: each `"status"` argument is preceded by the flag."""
    text = (DEV / name).read_text()
    literals = [m.start() for m in re.finditer(r'"status",\s*"--porcelain', text)]
    assert literals, name
    for pos in literals:
        before = text[max(0, pos - 80) : pos]
        assert re.search(r'"--no-optional-locks",\s*$', before), (name, before)
