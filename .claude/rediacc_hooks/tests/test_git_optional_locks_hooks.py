"""Plain `git status` takes index.lock for its optional index refresh and collides with a writer's `git add` or `git commit` in the same lease tree (PR-TASK a43284ad, class sweep #28e4338c).

Every read-only status or diff the Stop hooks, the precompact floor and the `.ci` helpers make carries `--no-optional-locks` before the subcommand. One argv-capturing row per changed call site asserts the flag, and a collision test runs wl_worktrees' and wl_uncommitted's status reads beside real `git add` calls in a scratch repository, with a control proving the plain spelling does collide there."""

from __future__ import annotations

import concurrent.futures
import importlib.util
import os
import pathlib
import subprocess
import threading
import types

import pytest
from rediacc_ci import check_pytest, gitx
from rediacc_ci.dev import land_followups, worktree_lease
from rediacc_ci.proof import surfaces

from rediacc_hooks.tests import wlfix

ROOT = pathlib.Path(__file__).resolve().parents[3]
FLAG = "--no-optional-locks"

wl_planrec = wlfix.import_wl("wl_planrec")
wl_reggate = wlfix.import_wl("wl_reggate")
wl_renettests = wlfix.import_wl("wl_renettests")
wl_soakedpins = wlfix.import_wl("wl_soakedpins")
wl_uncommitted = wlfix.import_wl("wl_uncommitted")
wl_worktrees = wlfix.import_wl("wl_worktrees")


class Recorder:
    """A `subprocess.run` stand-in: records argv and answers an empty success."""

    def __init__(self):
        self.argvs = []

    def __call__(self, argv, *_args, **_kwargs):
        self.argvs.append([str(a) for a in argv])
        return subprocess.CompletedProcess(argv, 0, stdout="", stderr="")


def reads_with_flag(argvs, subcommands=("status", "diff")):
    """(argv, flag named ahead of the subcommand) for each argv whose git subcommand is one of `subcommands`."""
    rows = []
    for argv in argvs:
        for sub in subcommands:
            if sub in argv:
                rows.append((argv, FLAG in argv[: argv.index(sub)]))
                break
    return rows


@pytest.fixture
def rec(monkeypatch):
    recorder = Recorder()
    monkeypatch.setattr(subprocess, "run", recorder)
    return recorder


def assert_flagged(argvs, minimum=1):
    rows = reads_with_flag(argvs)
    assert len(rows) >= minimum, "expected %d status or diff reads, saw: %r" % (minimum, argvs)
    bad = [argv for argv, ok in rows if not ok]
    assert not bad, "a status or diff read without %s: %r" % (FLAG, bad)


def test_wl_uncommitted_status(rec, tmp_path):
    wl_uncommitted._git(tmp_path, "status", "--porcelain", "-z")
    assert_flagged(rec.argvs)


def test_wl_reggate_dirty_paths(rec, tmp_path):
    wl_reggate._dirty_paths(tmp_path)
    assert_flagged(rec.argvs)


def test_wl_reggate_fixset_files(rec, tmp_path):
    wl_reggate.fixset_files(tmp_path, [])
    assert_flagged(rec.argvs)


def test_wl_reggate_is_dirty(rec, tmp_path):
    wl_reggate._is_dirty("some/gate.ts", tmp_path)
    assert_flagged(rec.argvs)


def test_wl_planrec_is_dirty(rec, tmp_path):
    wl_planrec.is_dirty(tmp_path, "agent/plans/PLAN-x.md")
    assert_flagged(rec.argvs)


def test_wl_planrec_dirty_paths(rec, tmp_path):
    wl_planrec.dirty_paths(tmp_path)
    assert_flagged(rec.argvs)


def test_wl_renettests_reads_carry_flag_and_scratch_index_does_not(rec, tmp_path):
    wl_renettests._git(tmp_path, "status", "--porcelain")
    wl_renettests._git(tmp_path, "diff", "--name-only", "a", "b")
    assert_flagged(rec.argvs, 2)
    rec.argvs.clear()
    wl_renettests._git(tmp_path, "add", "-A", env={"GIT_INDEX_FILE": str(tmp_path / "idx")})
    assert FLAG not in rec.argvs[0], "a scratch-index write must not be rewritten"


def test_wl_soakedpins_dirty_paths(tmp_path):
    seen = []

    def fake(_repo, args):
        seen.append(list(args))
        return 0, ""

    (tmp_path / ".gitmodules").write_text('[submodule "x"]\n\tpath = private/x\n')
    wl_soakedpins.dirty_paths(tmp_path, git=fake)
    assert_flagged([["git", *a] for a in seen])


def test_precompact_floor_facts(rec, tmp_path):
    spec = importlib.util.spec_from_file_location(
        "precompact_floor", ROOT / ".claude/hooks/context/precompact-floor.py"
    )
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    module.facts(tmp_path, {"session_id": "s"}, "slug")
    assert_flagged(rec.argvs)


def test_worktree_lease_verify(monkeypatch, tmp_path):
    calls = []

    def must(_cwd, *args):
        calls.append(["git", *args])
        return ""

    detached = types.SimpleNamespace(returncode=1, stdout="", stderr="")
    monkeypatch.setattr(worktree_lease.spike, "must", must)
    monkeypatch.setattr(worktree_lease.spike, "out", lambda _cwd, *_a: "sha")
    monkeypatch.setattr(worktree_lease.spike, "git", lambda _cwd, *_a: detached)
    worktree_lease._verify(tmp_path, tmp_path, "sha", {})
    assert_flagged(calls)


def test_land_followups_dirty_and_nested(monkeypatch, tmp_path):
    seen = []

    def fake(argv, **_kwargs):
        seen.append([str(a) for a in argv])
        return types.SimpleNamespace(returncode=0, stdout=b"", stderr=b"")

    monkeypatch.setattr(land_followups.git_bounded, "run", fake)
    land_followups._dirty(tmp_path, [])
    (tmp_path / "sub").mkdir()
    land_followups._repo_state(tmp_path, "sub")
    assert_flagged(seen, 3)


def test_surfaces_make_git(rec, tmp_path):
    surfaces.make_git(tmp_path)(["status", "--porcelain"])
    assert_flagged(rec.argvs)


def test_gitx_probes(monkeypatch, tmp_path):
    seen = []

    def fake(argv, **_kwargs):
        seen.append([str(a) for a in argv])
        return gitx.proc.Result(argv, 0, "", "")

    monkeypatch.setattr(gitx.proc, "run", fake)
    gitx.status_entries(tmp_path)
    gitx.has_staged_changes(tmp_path)
    gitx.has_unstaged_changes(tmp_path)
    assert_flagged(seen, 3)


def test_check_pytest_write_scope_status(monkeypatch, tmp_path):
    seen = []

    def fake(args, **_kwargs):
        seen.append(["git", *args])
        return types.SimpleNamespace(returncode=1, stdout="", stderr="", ok=False)

    monkeypatch.setattr(check_pytest.gitx, "git", fake)
    check_pytest.write_scope(tmp_path, {"pytestScope": "t"})
    assert_flagged(seen)


# --------------------------------------------------------------------------- collision


def scratch_repo(path, files=300):
    path.mkdir()
    env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@e.invalid"}
    env.update(GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@e.invalid")
    for i in range(files):
        (path / ("f%03d.txt" % i)).write_text("x%d\n" % i)
    for args in (["init", "-q"], ["add", "-A"], ["commit", "-q", "-m", "seed"]):
        subprocess.run(["git", "-C", str(path), *args], check=True, env=env, capture_output=True)
    return path


def collisions(repo, reader, adds=100):
    """How many of `adds` real `git add` calls failed on index.lock while `reader` ran status in a loop and the stat data kept going stale."""
    stop = threading.Event()
    files = sorted(repo.glob("f*.txt"))

    reads = []

    def read_loop():
        tick = 0
        while not stop.is_set():
            tick += 1
            for f in files:
                os.utime(f, (tick, tick))
            reader(repo)
            reads.append(1)

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    looper = pool.submit(read_loop)
    failed = 0
    try:
        for i in range(adds):
            (repo / "new.txt").write_text("n%d\n" % i)
            done = subprocess.run(
                ["git", "-C", str(repo), "add", "new.txt"],
                capture_output=True,
                text=True,
                check=False,
            )
            if done.returncode != 0 and "index.lock" in done.stderr:
                failed += 1
    finally:
        stop.set()
        looper.result()  # re-raises whatever killed the reader, so a dead reader cannot pass vacuously
        pool.shutdown()
    assert len(reads) >= 5, f"only {len(reads)} reads overlapped the adds"
    return failed


def plain_status(repo):
    subprocess.run(
        ["git", "-C", str(repo), "status", "--porcelain=v2", "--untracked-files=normal"],
        capture_output=True,
        check=False,
    )


def test_control_plain_status_collides(tmp_path):
    assert collisions(scratch_repo(tmp_path / "r"), plain_status, adds=300) > 0


def test_wl_worktrees_status_never_collides(tmp_path):
    repo = scratch_repo(tmp_path / "r")
    got = collisions(
        repo,
        lambda r: wl_worktrees._git(r, "status", "--porcelain=v2", "--untracked-files=normal"),
    )
    assert got == 0


def test_wl_uncommitted_status_never_collides(tmp_path):
    repo = scratch_repo(tmp_path / "r")
    got = collisions(
        repo,
        lambda r: wl_uncommitted._git(r, "status", "--porcelain", "-z", "--untracked-files=normal"),
    )
    assert got == 0
