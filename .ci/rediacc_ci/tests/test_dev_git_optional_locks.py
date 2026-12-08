"""Read-only `git status` calls of the dev tooling pass `--no-optional-locks`.

A plain `git status` takes index.lock for its opportunistic index refresh, so a read by tooling in a lease tree collides with a writer's `git add` there ("index.lock: File exists"). The collision tests run a real scratch repository: `worktree.dirty_paths` in a loop beside 100 `git add` calls (no failure), and a plain-status loop as the control (still collides). The unit rows record the argv each changed helper hands to git.
"""

from __future__ import annotations

import concurrent.futures
import pathlib
import re
import subprocess
import threading
import time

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
        looper.result()  # re-raises whatever killed the reader, so a dead reader cannot pass vacuously
        pool.shutdown()
    overlapping = [r for r in reads if r <= adds_ended]
    assert len(overlapping) >= min_reads, f"only {len(overlapping)} reads overlapped the adds"
    return failures


def _plain_status(repo):
    subprocess.run(
        ["git", "-C", str(repo), "status", "--porcelain"], capture_output=True, check=False
    )


def test_dirty_paths_never_collides_with_git_add(repo):
    assert _collisions(repo, lambda: worktree.dirty_paths(repo)) == 0


def test_control_plain_status_still_collides(repo):
    assert _collisions(repo, lambda: _plain_status(repo)) > 0


def test_control_a_read_that_finishes_after_the_adds_is_not_an_overlapping_read(repo):
    """Review e059e407.1: a read still running when the adds end finishes after `stop.set()` and counts zero, so `min_reads=1` fails."""

    with pytest.raises(AssertionError, match="only 0 reads overlapped"):
        _collisions(repo, lambda: time.sleep(2), rounds=1, min_reads=1)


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
