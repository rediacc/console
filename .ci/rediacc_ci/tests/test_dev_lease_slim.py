"""`./run.sh worktree gc --slim` and the re-seed (`lease --reseed`, `worktree refresh`) in throwaway repositories.

The fixture is `test_dev_worktree_lease`'s: a console and a submodule with live installs, seeded into each lease by the real `lease-seed.ts`. A slim deletes the seeded dependency directories of an idle lease and nothing else; a lease with a process inside it, one a landing checks or a refresh names, and a dirty one stay whole.
"""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys
import time
import uuid
from typing import Any, cast

import pytest

from rediacc_ci.dev import land_phase, lease_slim
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_refresh as refresh_mod
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.tests import test_dev_worktree_lease as base

SUB = base.SUB


@pytest.fixture(scope="module", autouse=True)
def hermetic_git(tmp_path_factory):
    patch = pytest.MonkeyPatch()
    base._hermetic(patch, tmp_path_factory)
    yield
    patch.undo()


@pytest.fixture
def slim_repo(tmp_path):
    repo = base.make_repo(tmp_path.resolve())
    base.plant_session(repo.root)
    return repo


def run_slim(root, *args):
    return base.run_verb(root, "gc", "--slim", *args)


def record_of(root, name):
    return json.loads((root / ".git" / lease.RECORD_DIR / ("%s.json" % name)).read_text("utf-8"))


def seeded(tree):
    """The seeded paths the fixture's lease holds."""
    return [tree / "node_modules", tree / SUB / "node_modules", tree / "private" / "bin"]


def tracked_state(tree):
    """Every tracked path of the console tree and the submodule, with its bytes, plus each `.git`."""
    state = {}
    for repo in (tree, tree / SUB):
        for rel in spike.must(repo, "ls-files").splitlines():
            path = repo / rel
            state[str(path)] = path.read_bytes() if path.is_file() else None
        state[str(repo / ".git")] = (repo / ".git").read_bytes()
    return state


def sleeper(cwd, *argv):
    """A live process with its cwd in `cwd` and `argv` after its script, killed by the caller."""
    return subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(120)", *argv],
        cwd=str(cwd),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def stop(proc):
    proc.kill()
    proc.wait()


def test_slim_idle_lease_with_an_unlanded_commit_frees_only_the_seed(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "idle")
    base.gc_commit(tree, "unlanded.txt")
    head = spike.must(tree, "rev-parse", "HEAD")
    assert all(p.is_dir() for p in seeded(tree)), "fixture control: the seed made them"
    before = tracked_state(tree)

    listing = run_slim(repo.root)
    assert listing.returncode == 0, listing.stderr
    row = base.row_of(listing.stdout, "idle")
    assert row.split()[0] == "SLIM", listing.stdout
    assert "node_modules" in row
    assert "listing only" in listing.stdout.splitlines()[-1]
    assert all(p.is_dir() for p in seeded(tree)), "a listing deletes nothing"
    # The plain gc still keeps it: the unlanded commit is the reason a slim exists.
    base.kept_by(base.run_gc(repo.root).stdout, "idle", "rule 4")

    written = run_slim(repo.root, "--write")
    assert written.returncode == 0, written.stderr
    assert base.row_of(written.stdout, "idle").split()[0] == "SLIM", written.stdout
    assert not any(os.path.lexists(p) for p in seeded(tree)), written.stdout
    assert tracked_state(tree) == before, "tracked files and .git survive"
    assert spike.must(tree, "rev-parse", "HEAD") == head
    assert spike.must(tree, "status", "--porcelain") == ""
    assert base.pin_of(repo.root, "idle") == head
    assert record_of(repo.root, "idle")[lease_slim.SLIMMED]["dirs"]
    again = run_slim(repo.root)
    assert base.row_of(again.stdout, "idle").split()[0] == "SKIP", again.stdout


def test_slim_keeps_a_lease_a_process_works_in(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "busy")
    proc = sleeper(tree / SUB)
    try:
        written = run_slim(repo.root, "--write")
    finally:
        stop(proc)
    row = base.row_of(written.stdout, "busy")
    assert row.split()[0] == "KEEP", written.stdout
    assert "process(es) work inside it" in row
    assert all(p.is_dir() for p in seeded(tree))
    assert lease_slim.SLIMMED not in record_of(repo.root, "busy")


def test_slim_keeps_a_lease_whose_landing_runs_its_check(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "midland")
    proc = sleeper(repo.root)
    marker = land_phase.enter_check(repo.root, "batch:other,midland", pid=proc.pid)
    try:
        written = run_slim(repo.root, "--write")
    finally:
        marker.unlink(missing_ok=True)
        stop(proc)
    row = base.row_of(written.stdout, "midland")
    assert row.split()[0] == "KEEP", written.stdout
    assert "landing's check covers it" in row
    assert all(p.is_dir() for p in seeded(tree))


def test_slim_keeps_a_lease_a_running_refresh_names(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "moving")
    proc = sleeper(repo.root, "./run.sh", "worktree", "refresh", "moving")
    try:
        # The process list is read live, so give /proc the argv before the run reads it.
        time.sleep(0.2)
        written = run_slim(repo.root, "--write")
    finally:
        stop(proc)
    row = base.row_of(written.stdout, "moving")
    assert row.split()[0] == "KEEP", written.stdout
    assert "runs `worktree refresh` naming it" in row
    assert all(p.is_dir() for p in seeded(tree))


def test_slim_keeps_a_dirty_lease(slim_repo):
    repo = slim_repo
    tree = base.make_tree(repo, "dirty")
    spike.write(tree / "wip.txt", "uncommitted\n")
    row = base.row_of(run_slim(repo.root, "--write").stdout, "dirty")
    assert row.split()[0] == "KEEP"
    assert "rule 3" in row
    assert (tree / "node_modules").is_dir()


def test_reseed_and_refresh_bring_the_dependencies_back(slim_repo):
    repo = slim_repo
    # The slim judge reads every process on the host, and a `worktree refresh|--reseed <id>` of the same id in a concurrent pytest session keeps that lease, so the id is unique per run.
    name = "back-%s" % uuid.uuid4().hex[:10]
    tree = base.make_tree(repo, name)
    first = run_slim(repo.root, "--write")
    assert first.returncode == 0
    assert not (tree / "node_modules").exists(), first.stdout

    reseeded = base.run_verb(repo.root, "lease", "--reseed", name)
    assert reseeded.returncode == 0, reseeded.stderr
    assert ("re-seeded the dependencies of %s" % name) in reseeded.stdout
    assert (tree / "node_modules" / "dep" / "index.js").is_file()
    assert (tree / SUB / "node_modules" / "z" / "package.json").is_file()
    assert lease_slim.SLIMMED not in record_of(repo.root, name)
    assert spike.must(tree, "status", "--porcelain") == ""

    second = run_slim(repo.root, "--write")
    assert second.returncode == 0
    assert not (tree / "node_modules").exists(), second.stdout
    spike.write(repo.root / "third.txt", "the live tip moves\n")
    spike.commit_all(repo.root, "console: a new live tip")
    refreshed = base.run_verb(repo.root, "refresh", name)
    assert refreshed.returncode == 0, refreshed.stderr
    assert ("re-seeded the dependencies of %s" % name) in refreshed.stdout, refreshed.stdout
    assert (tree / "node_modules" / "dep" / "index.js").is_file()
    assert (tree / "third.txt").is_file()
    assert lease_slim.SLIMMED not in record_of(repo.root, name)


def test_refresh_reseeds_only_a_slimmed_or_emptied_lease(slim_repo, monkeypatch):
    """`ensure_seeded` is the refresh's re-seed: a seeded lease runs no seed, a slimmed one runs it once and loses the mark, and a failing seed keeps the mark for the next try."""
    repo = slim_repo
    tree = base.make_tree(repo, "unit")
    calls = []
    assert lease_slim.ensure_seeded(repo.root, "unit", seed=lambda *a: calls.append(a)) == []
    assert calls == []
    lease_slim.mark(repo.root, "unit", {"at": "x", "bytes": 0, "dirs": []})
    lines = lease_slim.ensure_seeded(repo.root, "unit", seed=lambda *a: calls.append(a))
    assert lines
    assert calls == [(tree, repo.root, spike.must(tree, "rev-parse", "HEAD"))]
    assert lease_slim.SLIMMED not in record_of(repo.root, "unit")

    lease_slim.mark(repo.root, "unit", {"at": "x", "bytes": 0, "dirs": []})

    def boom(*_a):
        raise lease.LeaseRefusedError("seed failed")

    with pytest.raises(lease.LeaseRefusedError):
        lease_slim.ensure_seeded(repo.root, "unit", seed=boom)
    assert lease_slim.SLIMMED in record_of(repo.root, "unit")
    monkeypatch.setattr(refresh_mod, "RESEED", boom)
    with pytest.raises(lease.LeaseRefusedError, match="lease --reseed unit"):
        refresh_mod.refresh(repo.root, "unit")


def test_measure_counts_an_inode_once_and_frees_it_only_with_every_link(tmp_path):
    inside = tmp_path / "lease" / "node_modules"
    spike.write(inside / "a.js", "x" * 10000)
    os.link(inside / "a.js", inside / "a-again.js")
    outside = tmp_path / "live" / "b.js"
    spike.write(outside, "y" * 10000)
    os.link(outside, inside / "b.js")
    target = lease_slim.Target(pathlib.Path(inside), True, frozenset())
    held, inodes = lease_slim.measure([target])
    size = os.lstat(inside / "a.js").st_blocks * 512
    assert size > 0
    assert held >= 2 * size, "a.js once, b.js once, plus the directory"
    freed = lease_slim.freed(inodes)
    assert size <= freed < held, "b.js keeps a link outside, so it is not freed"
    # A second lease holding the outside link frees b.js once both are in the set.
    other = lease_slim.Target(pathlib.Path(outside.parent), True, frozenset())
    total = lease_slim.merge(dict(inodes), lease_slim.measure([other])[1])
    assert lease_slim.freed(total) >= freed + size


def test_a_seeded_dir_with_a_tracked_file_loses_only_its_untracked_entries(tmp_path):
    tree = tmp_path / "t"
    spike.must(tmp_path, "init", "-q", str(tree))
    spike.write(tree / ".gitignore", "private/bin/*\n!private/bin/.gitkeep\nnode_modules/\n")
    spike.write(tree / "private" / "bin" / ".gitkeep", "")
    spike.write(tree / "package.json", "{}\n")
    spike.commit_all(tree, "tracked")
    spike.write(tree / "private" / "bin" / "tool", "binary\n")
    spike.write(tree / "node_modules" / "dep" / "index.js", "dep\n")
    found = {t.path.relative_to(tree).as_posix(): t for t in lease_slim.targets_of(tree, [])}
    assert set(found) == {"node_modules", "private/bin"}
    assert found["node_modules"].whole
    assert not found["private/bin"].whole
    for target in found.values():
        lease_slim.remove(target)
    assert not (tree / "node_modules").exists()
    assert not (tree / "private" / "bin" / "tool").exists()
    assert (tree / "private" / "bin" / ".gitkeep").is_file()
    assert spike.must(tree, "status", "--porcelain") == ""


def test_one_unreadable_cmdline_fails_closed_and_a_vanished_pid_does_not(tmp_path):
    """a4749411.1: any OSError on one pid's cmdline other than a vanished process raises."""
    proc = tmp_path / "proc"
    (proc / "100").mkdir(parents=True)
    (proc / "100" / "cmdline").write_bytes(b"python\0-m\0x\0")
    (proc / "200").mkdir()  # no cmdline file: the process exited between the listing and the read
    (proc / "self").mkdir()
    assert lease_slim.proc_cmdlines(str(proc)) == {100: ["python", "-m", "x"]}
    (proc / "300" / "cmdline").mkdir(parents=True)  # a read error that is not a vanished pid
    with pytest.raises(lease_slim.ProcUnreadableError, match="300/cmdline"):
        lease_slim.proc_cmdlines(str(proc))


def test_a_table_that_goes_unreadable_before_the_delete_names_its_cause_once(
    slim_repo, monkeypatch
):
    """a4749411.2: the re-judge appended the reason `_busy` already gave, so the KEEP row said it twice."""
    repo = slim_repo
    tree = base.make_tree(repo, "idle")
    monkeypatch.setattr(lease_slim.lease, "_in_use", lambda *_a, **_k: [])
    reads = []

    def reader():
        reads.append(1)
        if len(reads) == 1:
            return {}
        raise lease_slim.ProcUnreadableError("cannot list /proc: gone")

    code, lines = lease_slim.run_slim(repo.root, write=True, cmdlines=reader)
    row = base.row_of("\n".join(lines), "idle")
    assert code == 0
    assert row.split()[0] == "KEEP", row
    assert row.count("process table unreadable") == 1, row
    assert "cannot list /proc: gone" in row, row
    assert all(p.is_dir() for p in seeded(tree)), "an unreadable table slims nothing"


def test_slim_fails_closed_when_the_process_table_cannot_be_read(slim_repo, tmp_path):
    repo = slim_repo
    tree = base.make_tree(repo, "idle")
    gone = str(tmp_path / "no-such-proc")
    with pytest.raises(lease_slim.ProcUnreadableError):
        lease_slim.proc_cmdlines(gone)
    code, lines = lease_slim.run_slim(
        repo.root, write=True, cmdlines=lambda: lease_slim.proc_cmdlines(gone)
    )
    text = "\n".join(lines)
    assert code == 0, text
    assert "process table unreadable" in text
    assert base.row_of(text, "idle").split()[0] == "KEEP", text
    assert all(p.is_dir() for p in seeded(tree)), "an unreadable table slims nothing"
    # Control: a readable proc root still slims an idle lease.
    written = run_slim(repo.root, "--write")
    assert base.row_of(written.stdout, "idle").split()[0] == "SLIM", written.stdout
    assert not any(os.path.lexists(p) for p in seeded(tree))


def test_slim_listing_reads_proc_once_and_walks_no_seeded_tree(slim_repo, monkeypatch):
    """A dry run over many leases costs no size walk and one process-table reading, and prints a progress line per lease."""
    repo = slim_repo
    names = ["many%d" % i for i in range(3)]
    for name in names:
        base.make_tree(repo, name)
    walks: list[Any] = []
    reads: list[Any] = []
    real_walk, real_procs = lease_slim._walk, lease_slim.proc_cmdlines
    monkeypatch.setattr(
        lease_slim, "_walk", lambda target: cast("Any", walks).append(target) or real_walk(target)
    )
    monkeypatch.setattr(
        lease_slim, "proc_cmdlines", lambda *a: cast("Any", reads).append(1) or real_procs(*a)
    )
    for key, value in base.gc_env(repo.root).items():
        monkeypatch.setenv(key, value)
    seen: list[Any] = []
    code, lines = lease_slim.run_slim(repo.root, progress=seen.append)
    assert code == 0, lines
    assert sum(1 for line in lines if line.split()[:1] == ["SLIM"]) == len(names), lines
    assert walks == [], "a listing must not walk the seeded trees"
    assert len(reads) == 1, "the process table is read once per run"
    assert len(seen) >= len(names), seen
    assert "sizes not measured" in lines[-1], lines
    # --size and --write still count the bytes.
    _code, sized = lease_slim.run_slim(repo.root, size=True, progress=lambda _t: None)
    assert walks, "size=True walks"
    assert "hold " in sized[-1], sized


def _lock(**packages):
    return json.dumps({"packages": packages})


def test_lock_difference_names_each_kind_of_mismatch():
    """Every branch of `lock_difference`: a version mismatch, a missing lock entry, and the link, optional and peer entries that are skipped."""
    diff = lease_slim.lock_difference
    locked = _lock(**{"node_modules/a": {"version": "2.0.0"}})
    assert (
        diff(locked, _lock(**{"node_modules/a": {"version": "1.0.0"}}))
        == "node_modules/a is installed at 1.0.0, locked at 2.0.0"
    )
    assert (
        diff(locked, _lock(**{"node_modules/b": {"version": "1.0.0"}}))
        == "node_modules/b is installed but not locked"
    )
    assert diff(locked, _lock(**{"node_modules/a": {"version": "2.0.0"}})) == ""
    # A linked install is not judged, whatever the lockfile holds.
    linked = _lock(**{"node_modules/x": {"link": True}, "node_modules/a": {"version": "2.0.0"}})
    assert diff(locked, linked) == ""
    for flag in ("link", "optional", "peer"):
        skipped = _lock(
            **{
                "node_modules/a": {"version": "2.0.0"},
                "node_modules/o": {"version": "1.0.0", flag: True},
            }
        )
        assert diff(skipped, _lock(**{"node_modules/a": {"version": "2.0.0"}})) == "", flag
    required = _lock(
        **{"node_modules/a": {"version": "2.0.0"}, "node_modules/o": {"version": "1.0.0"}}
    )
    assert (
        diff(required, _lock(**{"node_modules/a": {"version": "2.0.0"}}))
        == "node_modules/o is locked but not installed"
    )


def test_run_slim_docstring_names_the_queue_reread_of_the_write_path():
    doc = lease_slim.run_slim.__doc__ or ""
    assert "land queue" in doc
