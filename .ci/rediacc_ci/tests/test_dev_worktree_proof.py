"""`./run.sh worktree proof` in throwaway repositories (agent/plans/PLAN-proof-tree.md PT7, D4 and ruling R5).

Each test builds a console on a development branch with one submodule, under a temporary directory, so the sibling proof path `<checkout>-proof` lands inside it. The dependency seed is injected except in the isolation case, which runs the real lease seed (the hard-link seed of quick-clone.ts) beside a control seed that shares node_modules. Nothing touches a real checkout.
"""

from __future__ import annotations

import contextlib
import json
import os
import pathlib
import shutil
import signal
import subprocess
import sys
import time
from typing import Any

import pytest

from rediacc_ci import paths
from rediacc_ci.dev import landing, worktree, worktree_proof
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.dev import worktree_spike as spike

SUB = "private/sub"
DEV = "0101-1"
DAY = 24 * 3600


def git(cwd, *args):
    return spike.must(cwd, "-c", "protocol.file.allow=always", *args)


def commit(root, name, text="x\n", message=None):
    (root / name).write_text(text, encoding="utf-8")
    git(root, "add", name)
    git(root, "commit", "-q", "-m", message or ("add %s" % name))
    return git(root, "rev-parse", "HEAD")


class Seeded:
    def __init__(self):
        self.calls = []

    def __call__(self, path, root, tip):
        self.calls.append((pathlib.Path(path), pathlib.Path(root), tip))


@pytest.fixture(autouse=True)
def own_lock_dir(tmp_path, monkeypatch):
    """Every test takes the proof-tree lock in its own runtime directory, never the user's."""
    runtime = tmp_path / "runtime"
    runtime.mkdir()
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(runtime))
    return runtime


@pytest.fixture
def repo(tmp_path):
    sub_origin = tmp_path / "sub-origin.git"
    subprocess.run(["git", "init", "-q", "--bare", "-b", "main", str(sub_origin)], check=True)
    seed = tmp_path / "seed-sub"
    seed.mkdir()
    git(seed, "init", "-q", "-b", "main")
    commit(seed, "f.txt", "sub\n")
    git(seed, "push", "-q", str(sub_origin), "main")

    root = tmp_path / "work" / "console"
    root.mkdir(parents=True)
    git(root, "init", "-q", "-b", "main")
    (root / ".gitignore").write_text("node_modules/\n.ci/cache/\n", encoding="utf-8")
    git(root, "add", ".gitignore")
    commit(root, "a.txt")
    git(root, "submodule", "add", "-q", str(sub_origin), SUB)
    git(root, "commit", "-q", "-m", "add submodule")
    git(root, "switch", "-q", "-c", DEV)
    commit(root, "b.txt")
    # The main checkout's own gateway record and cache: the proof tree must not share them.
    cache = root / ".ci" / "cache"
    cache.mkdir(parents=True)
    (cache / "gateway.json").write_text('{"port": 1}\n', encoding="utf-8")
    return root


def make(root, **kw):
    kw.setdefault("seed", Seeded())
    kw.setdefault("procs", list)
    return pathlib.Path(worktree_proof.make_proof(root, **kw))


def head(tree):
    return spike.out(tree, "rev-parse", "HEAD")


# --------------------------------------------------------------------------- create


def test_created_detached_at_the_named_sha_beside_the_main_checkout(repo):
    first = head(repo)
    tip = commit(repo, "c.txt")
    seed = Seeded()
    path = make(repo, at=first, seed=seed)
    assert path == repo.parent / "console-proof"
    assert spike.out(path, "symbolic-ref", "-q", "--short", "HEAD") == ""
    assert head(path) == first
    gitlink = spike.out(repo, "rev-parse", "%s:%s" % (first, SUB))
    assert head(path / SUB) == gitlink
    assert spike.out(path / SUB, "symbolic-ref", "-q", "--short", "HEAD") == ""
    assert seed.calls == [(path, repo, first)]
    snap = json.loads((path / ".ci" / "cache" / "proof-snapshot.json").read_text())
    assert snap["sha"] == first
    assert snap["tip"] == tip
    assert snap["behind"] == 1
    assert worktree_proof.is_proof_tree(path)
    assert not worktree_proof.is_proof_tree(repo)


def test_own_ci_cache_and_gateway_record(repo):
    path = make(repo)
    cache = path / ".ci" / "cache"
    assert cache.is_dir()
    assert not cache.is_symlink()
    assert os.path.realpath(cache) != os.path.realpath(repo / ".ci" / "cache")
    assert not (cache / "gateway.json").exists()
    assert (repo / ".ci" / "cache" / "gateway.json").is_file()


def test_default_at_is_the_development_tip(repo):
    tip = commit(repo, "c.txt")
    path = make(repo)
    assert head(path) == tip
    snap = worktree_proof.read_snapshot(path)
    assert snap["behind"] == 0


def test_a_lock_reason_marks_the_tree(repo):
    path = make(repo)
    rows = spike.must(repo, "worktree", "list", "--porcelain")
    assert "locked proof" in rows
    assert os.path.realpath(path) in landing.listed(repo)


def test_the_path_is_overridable(repo, tmp_path):
    other = tmp_path / "elsewhere" / "p"
    other.parent.mkdir()
    path = make(repo, path=other)
    assert path == other
    assert not (repo.parent / "console-proof").exists()


# --------------------------------------------------------------------------- move


def test_a_second_call_moves_the_tree_to_a_new_sha(repo):
    path = make(repo)
    seed = Seeded()
    # The submodule moves too: a new gitlink at the new tip.
    sub = repo / SUB
    newsub = commit(sub, "g.txt")
    git(repo, "add", SUB)
    git(repo, "commit", "-q", "-m", "bump sub")
    tip = git(repo, "rev-parse", "HEAD")
    again = make(repo, seed=seed)
    assert again == path
    assert head(path) == tip
    assert head(path / SUB) == newsub
    assert spike.out(path, "symbolic-ref", "-q", "--short", "HEAD") == ""
    assert worktree_proof.read_snapshot(path)["sha"] == tip
    assert seed.calls == [(path, repo, tip)]


def test_a_move_refuses_a_dirty_tree(repo):
    path = make(repo)
    (path / "a.txt").write_text("edited\n", encoding="utf-8")
    commit(repo, "c.txt")
    with pytest.raises(worktree_proof.ProofRefusedError, match="dirty"):
        make(repo)


def test_a_move_refuses_while_a_run_lives_in_it(repo):
    path = make(repo)
    commit(repo, "c.txt")
    with pytest.raises(worktree_proof.ProofRefusedError, match="pid 4242"):
        make(repo, procs=lambda: [(4242, str(path / SUB))])


def _no_proc(path):
    """`os.listdir` as on a host without `/proc`: the process table cannot be read at all."""
    if str(path) == "/proc":
        raise FileNotFoundError(2, "No such file or directory", "/proc")
    return _real_listdir(path)


_real_listdir = os.listdir


def test_live_processes_refuses_an_unreadable_process_table(monkeypatch):
    """Review 45d1469a.1: no `/proc` is an unknown process table, never an empty one."""
    assert isinstance(worktree_proof.live_processes(), list), "the control: a readable /proc lists"
    monkeypatch.setattr(worktree_proof.os, "listdir", _no_proc)
    with pytest.raises(worktree_proof.ProofRefusedError, match="cannot list the processes"):
        worktree_proof.live_processes()


def test_a_move_refuses_when_the_process_table_cannot_be_read(repo, monkeypatch):
    path = make(repo)
    before = head(path)
    commit(repo, "c.txt")
    monkeypatch.setattr(worktree_proof.os, "listdir", _no_proc)
    with pytest.raises(worktree_proof.ProofRefusedError, match="cannot list the processes"):
        make(repo, procs=worktree_proof.live_processes)
    assert head(path) == before, "the tree did not move"


def test_a_foreign_directory_at_the_path_refuses(repo):
    (repo.parent / "console-proof").mkdir()
    with pytest.raises(worktree_proof.ProofRefusedError, match="not a worktree"):
        make(repo)


# --------------------------------------------------------------------------- refusals


def test_a_branch_checkout_in_it_refuses(repo):
    path = make(repo)
    git(path, "switch", "-q", "-c", "0101-9")
    with pytest.raises(worktree_proof.ProofRefusedError, match="holds branch 0101-9"):
        make(repo)
    with pytest.raises(worktree_proof.ProofStaleError, match="holds branch 0101-9"):
        worktree_proof.assert_fresh(path, tip_of=lambda _r: head(repo))


def test_a_run_inside_a_lease_refuses(repo):
    held = repo / spike.HOLDER / "w-1"
    held.parent.mkdir(parents=True)
    git(repo, "worktree", "add", "-q", "--detach", str(held), "HEAD")
    with pytest.raises(worktree_proof.ProofRefusedError, match="lease"):
        make(held)
    assert not (repo.parent / "console-proof").exists()


def test_a_run_from_the_proof_tree_answers_its_main_checkout(repo):
    path = make(repo)
    tip = commit(repo, "c.txt")
    assert make(path) == path
    assert head(path) == tip


def test_a_sha_past_the_bound_refuses_naming_the_drift(repo):
    old = head(repo)
    for name in ("c.txt", "d.txt", "e.txt"):
        commit(repo, name)
    with pytest.raises(worktree_proof.ProofRefusedError, match=r"BEHIND 3 .*bound 2"):
        make(repo, at=old, max_behind=2)
    assert not (repo.parent / "console-proof").exists()


def test_control_with_the_bound_off_the_same_sha_is_made(repo):
    # The control of the refusal above: the same drift with no effective bound is made, so the refusal is the bound's doing.
    old = head(repo)
    for name in ("c.txt", "d.txt", "e.txt"):
        commit(repo, name)
    path = make(repo, at=old, max_behind=10**6)
    assert head(path) == old


def test_a_sha_off_the_development_line_refuses(repo):
    git(repo, "switch", "-q", "-c", "side", "main")
    side = commit(repo, "s.txt")
    git(repo, "switch", "-q", DEV)
    with pytest.raises(worktree_proof.ProofRefusedError, match="not an ancestor"):
        make(repo, at=side)


def test_an_unknown_sha_refuses(repo):
    with pytest.raises(worktree_proof.ProofRefusedError, match="no commit"):
        make(repo, at="deadbeef" * 5)


def test_a_failed_seed_rolls_the_tree_back(repo):
    def broken(_path, _root, _tip):
        raise RuntimeError("seed broke")

    with pytest.raises(worktree_proof.ProofRefusedError, match="seed broke"):
        make(repo, seed=broken)
    assert not (repo.parent / "console-proof").exists()
    assert "console-proof" not in spike.must(repo, "worktree", "list", "--porcelain")


# --------------------------------------------------------------------------- the main checkout's bench-store record

RECORD = '{"orgId": "org-agent", "region": "eu"}\n'


def _bench_store(root, text=RECORD):
    directory = root / ".ci" / "cache" / "bench-store"
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "eu.json").write_text(text, encoding="utf-8")
    return directory


def test_the_bench_store_record_of_the_main_checkout_is_read_in_the_proof_tree(repo):
    """DEFECT-2 (2026-12-20): `agent_grant_proof rehydrate` in the proof tree answered "no agent store is recorded for eu" because `.ci/cache/bench-store/eu.json` (ignored by git, written in the main checkout) never reached it."""
    source = _bench_store(repo)
    path = make(repo)
    record = path / ".ci" / "cache" / "bench-store" / "eu.json"
    assert record.read_text(encoding="utf-8") == RECORD
    # One record, not a copy: the main checkout's later write is the tree's read.
    (source / "eu.json").write_text('{"orgId": "org-next"}\n', encoding="utf-8")
    assert "org-next" in record.read_text(encoding="utf-8")
    assert not landing.dirty(path)
    # The tree's cache is still its own directory.
    assert not (path / ".ci" / "cache").is_symlink()


def _failing_link(_source, _link):
    raise OSError(13, "Permission denied")


def test_a_failed_link_on_a_new_tree_names_the_state_and_a_rerun_repairs_it(repo, monkeypatch):
    with monkeypatch.context() as failing:
        failing.setattr(worktree_proof, "_link_shared", _failing_link)
        with pytest.raises(
            worktree_proof.ProofRefusedError, match=r"no snapshot: \./run\.sh worktree proof"
        ) as err:
            make(repo)
    assert "Permission denied" in str(err.value)
    path = repo.parent / "console-proof"
    assert path.is_dir()
    assert worktree_proof.read_snapshot(path) is None
    # Control: with the link working again the rerun records the snapshot. The patch is scoped to the block above, so the autouse fixture's own lock directory stays (a bare undo() dropped it and the rerun took the user's real proof-tree lock, which a live proof cycle holds).
    assert make(repo) == path
    assert worktree_proof.read_snapshot(path) is not None


def test_a_failed_link_on_a_moved_tree_leaves_no_snapshot(repo, monkeypatch):
    path = make(repo)
    assert worktree_proof.read_snapshot(path) is not None
    commit(repo, "c.txt")
    monkeypatch.setattr(worktree_proof, "_link_shared", _failing_link)
    with pytest.raises(
        worktree_proof.ProofRefusedError, match=r"no snapshot: \./run\.sh worktree proof"
    ):
        make(repo)
    assert worktree_proof.read_snapshot(path) is None


def test_a_move_keeps_the_link_and_a_second_move_changes_nothing(repo):
    _bench_store(repo)
    path = make(repo)
    link = path / ".ci" / "cache" / "bench-store"
    target = os.readlink(link)
    commit(repo, "c.txt")
    assert make(repo) == path
    assert os.readlink(link) == target
    assert (link / "eu.json").read_text(encoding="utf-8") == RECORD


def test_a_main_checkout_with_no_record_links_nothing(repo):
    path = make(repo)
    assert not (path / ".ci" / "cache" / "bench-store").exists()
    assert not (path / ".ci" / "cache" / "bench-store").is_symlink()


def test_a_link_to_a_record_the_main_checkout_lost_is_removed(repo):
    source = _bench_store(repo)
    path = make(repo)
    shutil.rmtree(source)
    commit(repo, "c.txt")
    make(repo)
    assert not (path / ".ci" / "cache" / "bench-store").is_symlink()


def test_a_hand_copied_record_identical_to_the_main_checkouts_becomes_the_link(repo):
    """The state the 2026-12-20 runner left: a real directory holding a copy of the file."""
    _bench_store(repo)
    path = make(repo)
    copy = path / ".ci" / "cache" / "bench-store"
    copy.unlink()  # the link the first sync made: this tree is the older one
    copy.mkdir()
    (copy / "eu.json").write_text(RECORD, encoding="utf-8")
    commit(repo, "c.txt")
    make(repo)
    assert copy.is_symlink()
    assert (copy / "eu.json").read_text(encoding="utf-8") == RECORD


def test_control_a_real_directory_with_a_record_of_its_own_is_kept_and_named(repo, capsys):
    """Nothing the tree alone holds is replaced: a file the main checkout lacks, or holds differently, stays and the sync says so."""
    _bench_store(repo)
    path = make(repo)
    own = path / ".ci" / "cache" / "bench-store"
    own.unlink()  # the link the first sync made
    own.mkdir()
    (own / "eu.json").write_text('{"orgId": "org-proof-tree-only"}\n', encoding="utf-8")
    commit(repo, "c.txt")
    make(repo)
    assert not own.is_symlink()
    assert "org-proof-tree-only" in (own / "eu.json").read_text(encoding="utf-8")
    assert "bench-store" in capsys.readouterr().err
    # The main checkout's own record was not written through.
    assert (repo / ".ci" / "cache" / "bench-store" / "eu.json").read_text(
        encoding="utf-8"
    ) == RECORD


def test_removing_the_proof_tree_leaves_the_main_checkouts_record(repo):
    source = _bench_store(repo)
    path = make(repo)
    age(path, DAY + 60)
    rc, lines = worktree_proof.run_gc(repo, write=True, procs=list)
    assert rc == 0, lines
    assert not path.exists()
    assert (source / "eu.json").read_text(encoding="utf-8") == RECORD


# --------------------------------------------------------------------------- the bound's config


def test_the_bound_is_read_from_the_map(tmp_path):
    cfg = tmp_path / "proof-tiers.json"
    cfg.write_text(json.dumps({"proof_tree": {"max_behind": 5}}))
    assert worktree_proof.max_behind_bound(cfg) == 5
    cfg.write_text(json.dumps({"schema": 1}))
    assert worktree_proof.max_behind_bound(cfg) == worktree_proof.DEFAULT_MAX_BEHIND == 20
    cfg.write_text(json.dumps({"proof_tree": {"max_behind": "x"}}))
    assert worktree_proof.max_behind_bound(cfg) == 20
    assert worktree_proof.max_behind_bound(tmp_path / "absent.json") == 20


# --------------------------------------------------------------------------- status and assert_fresh


def touches_by_message(root, sha):
    return "surface" in spike.out(root, "log", "-1", "--format=%s", sha)


def test_status_prints_the_snapshot_and_its_drift(repo):
    path = make(repo)
    snap = head(path)
    commit(repo, "c.txt", message="surface change")
    commit(repo, "d.txt", message="docs")
    line = worktree_proof.status_line(repo, touches=touches_by_message)
    assert line == "SNAPSHOT %s BEHIND 2 (1 touching a proof surface)" % snap
    assert worktree_proof.status_line(path, touches=touches_by_message) == line


def test_status_with_no_tree(repo):
    with pytest.raises(worktree_proof.ProofRefusedError, match="no proof tree"):
        worktree_proof.status_line(repo)


def test_assert_fresh_passes_within_the_bound(repo):
    path = make(repo)
    commit(repo, "c.txt")
    drift = worktree_proof.assert_fresh(path, max_behind=2, touches=lambda _r, _s: True)
    assert drift.behind == 1
    assert drift.touching == 1
    assert drift.sha == head(path)


def test_assert_fresh_refuses_past_the_bound(repo):
    path = make(repo)
    for name in ("c.txt", "d.txt", "e.txt"):
        commit(repo, name)
    with pytest.raises(
        worktree_proof.ProofStaleError,
        match=r"BEHIND 3 \(3 touching a proof surface\), past the bound 2 .*worktree proof",
    ):
        worktree_proof.assert_fresh(path, max_behind=2, touches=lambda _r, _s: True)


def commits(root, count, message):
    return [commit(root, "n%02d.txt" % i, message="%s %d" % (message, i)) for i in range(count)]


def test_thirty_commits_behind_with_none_touching_a_surface_is_fresh(repo):
    """The bound counts the commits that touch a proof surface: a batch of 30 record, plan and docs commits landed beside a running cycle leaves its snapshot fresh at the map's own bound of 20."""
    path = make(repo)
    commits(repo, 30, "docs")
    found = worktree_proof.assert_fresh(path, max_behind=20, touches=touches_by_message)
    assert (found.behind, found.touching) == (30, 0)


def test_twenty_one_surface_touching_commits_are_refused(repo):
    path = make(repo)
    commits(repo, 21, "surface change")
    with pytest.raises(
        worktree_proof.ProofStaleError,
        match=r"BEHIND 21 \(21 touching a proof surface\), past the bound 20 ",
    ):
        worktree_proof.assert_fresh(path, max_behind=20, touches=touches_by_message)


def test_control_twenty_touching_among_thirty_behind_is_fresh(repo):
    # The control of the refusal above: at exactly the bound the snapshot passes, with ten further commits that touch no surface on top.
    path = make(repo)
    commits(repo, 20, "surface change")
    for i in range(10):
        commit(repo, "d%02d.txt" % i, message="docs %d" % i)
    found = worktree_proof.assert_fresh(path, max_behind=20, touches=touches_by_message)
    assert (found.behind, found.touching) == (30, 20)


def test_control_assert_fresh_with_the_bound_off_passes(repo):
    path = make(repo)
    for name in ("c.txt", "d.txt", "e.txt"):
        commit(repo, name)
    assert worktree_proof.assert_fresh(path, max_behind=10**6).behind == 3


def test_assert_fresh_refuses_a_head_moved_off_the_snapshot(repo):
    path = make(repo)
    git(path, "switch", "-q", "--detach", "HEAD~1")
    with pytest.raises(worktree_proof.ProofStaleError, match="not its snapshot"):
        worktree_proof.assert_fresh(path)


def test_assert_fresh_refuses_a_tree_that_is_no_proof_tree(repo):
    with pytest.raises(worktree_proof.ProofStaleError, match="no proof tree"):
        worktree_proof.assert_fresh(repo)


def test_assert_fresh_refuses_a_missing_snapshot(repo):
    path = make(repo)
    (path / worktree_proof.SNAPSHOT_REL).unlink()
    with pytest.raises(worktree_proof.ProofStaleError, match="no snapshot"):
        worktree_proof.assert_fresh(path)


def test_status_refuses_a_missing_snapshot_as_assert_fresh_does(repo):
    """Review 45d1469a.2: status never prints `SNAPSHOT <HEAD>` for a tree every proof step refuses."""
    path = make(repo)
    assert worktree_proof.status_line(repo).startswith("SNAPSHOT "), "the control"
    (path / worktree_proof.SNAPSHOT_REL).unlink()
    with pytest.raises(worktree_proof.ProofStaleError, match="no snapshot"):
        worktree_proof.status_line(repo)


def test_the_bound_defaults_to_the_map(repo, monkeypatch):
    path = make(repo)
    commit(repo, "c.txt")
    monkeypatch.setattr(worktree_proof, "max_behind_bound", lambda *_a: 0)
    with pytest.raises(worktree_proof.ProofStaleError, match="bound 0"):
        worktree_proof.assert_fresh(path, touches=lambda _r, _s: True)


# --------------------------------------------------------------------------- the PR-head mode (operator ruling #85c8623e)

FAR = 150


def far_behind(repo):
    """`(old, tip)`: the development tip moved FAR empty commits past `old`."""
    old = head(repo)
    for n in range(FAR):
        git(repo, "commit", "-q", "--allow-empty", "-m", "dev %d" % n)
    return old, head(repo)


class PrHeads:
    """A faked `gh pr view`: the open PRs and their heads; any other number is no open PR."""

    def __init__(self, heads):
        self.heads = dict(heads)
        self.calls = []

    def __call__(self, _main, number):
        self.calls.append(number)
        if number not in self.heads:
            raise worktree_proof.ProofRefusedError("PR #%s is not open" % number)
        return self.heads[number]


def test_a_pr_head_snapshot_150_behind_is_admitted(repo):
    old, tip = far_behind(repo)
    heads = PrHeads({"42": old})
    path = make(repo, at=old, pr_head="42", pr_head_of=heads, max_behind=20)
    assert head(path) == old
    snap = worktree_proof.read_snapshot(path)
    assert snap["mode"] == "pr-head"
    assert snap["pr"] == "42"
    assert snap["behind"] == FAR
    assert snap["tip"] == tip
    assert heads.calls == ["42"]


def test_control_the_same_sha_without_the_exemption_is_refused(repo):
    old, _tip = far_behind(repo)
    with pytest.raises(worktree_proof.ProofRefusedError, match=r"BEHIND 150 .*bound 20"):
        make(repo, at=old, max_behind=20)
    assert not (repo.parent / "console-proof").exists()


def test_a_development_snapshot_records_its_mode(repo):
    path = make(repo)
    snap = worktree_proof.read_snapshot(path)
    assert snap["mode"] == "development"
    assert "pr" not in snap


def test_a_non_pr_sha_150_behind_is_refused(repo):
    old, _tip = far_behind(repo)
    other = git(repo, "rev-parse", "%s~1" % old)
    heads = PrHeads({"42": old})
    with pytest.raises(worktree_proof.ProofRefusedError, match="not the head"):
        make(repo, at=other, pr_head="42", pr_head_of=heads, max_behind=20)
    assert not (repo.parent / "console-proof").exists()


def test_a_pr_head_flag_naming_a_closed_pr_is_refused(repo):
    old, _tip = far_behind(repo)
    with pytest.raises(worktree_proof.ProofRefusedError, match="not open"):
        make(repo, at=old, pr_head="7", pr_head_of=PrHeads({}), max_behind=20)


def test_a_pr_head_flag_with_no_at_takes_the_pr_head(repo):
    old, _tip = far_behind(repo)
    path = make(repo, pr_head="42", pr_head_of=PrHeads({"42": old}), max_behind=20)
    assert head(path) == old


def test_a_pr_head_off_the_development_line_is_admitted(repo):
    # The PR branch need not be an ancestor of the development tip: the proof tests what merges.
    git(repo, "switch", "-q", "-c", "pr", "main")
    pr = commit(repo, "p.txt")
    git(repo, "switch", "-q", DEV)
    path = make(repo, at=pr, pr_head="9", pr_head_of=PrHeads({"9": pr}), max_behind=0)
    assert head(path) == pr


def test_the_pr_number_must_be_digits(repo):
    with pytest.raises(worktree_proof.ProofRefusedError, match="PR number"):
        make(repo, pr_head="42; rm", pr_head_of=PrHeads({}))


def test_assert_fresh_admits_a_pr_head_snapshot_past_the_bound(repo):
    old, _tip = far_behind(repo)
    heads = PrHeads({"42": old})
    path = make(repo, at=old, pr_head="42", pr_head_of=heads, max_behind=20)
    found = worktree_proof.assert_fresh(
        path, max_behind=20, pr_head_of=heads, touches=lambda _r, _s: False
    )
    assert found.behind == FAR


def test_assert_fresh_refuses_a_pr_head_snapshot_once_the_pr_moved(repo):
    old, tip = far_behind(repo)
    path = make(repo, at=old, pr_head="42", pr_head_of=PrHeads({"42": old}), max_behind=20)
    with pytest.raises(worktree_proof.ProofStaleError, match="PR #42 head is now"):
        worktree_proof.assert_fresh(path, max_behind=20, pr_head_of=PrHeads({"42": tip}))
    with pytest.raises(worktree_proof.ProofStaleError, match="not open"):
        worktree_proof.assert_fresh(path, max_behind=20, pr_head_of=PrHeads({}))


def _origin(tmp_path, url):
    root = tmp_path / "origin-repo"
    root.mkdir()
    git(root, "init", "-q", "-b", "main")
    git(root, "remote", "add", "origin", url)
    return root


def test_gh_pr_head_reads_an_open_pr(monkeypatch, tmp_path):
    seen = []

    def fake_gh(argv, **kw):
        seen.append(kw.get("repo"))
        assert argv[:2] == ["pr", "view"]
        body = {"headRefOid": "a" * 40, "state": "OPEN"}
        if argv[2] == "8":
            body["state"] = "MERGED"
        return worktree_proof.gh_retry.ghx.GhResult(argv, 0, json.dumps(body), "")

    monkeypatch.setattr(worktree_proof.gh_retry, "gh", fake_gh)
    root = _origin(tmp_path, "https://github.com/acme/console.git")
    assert worktree_proof.gh_pr_head(root, "5") == "a" * 40
    with pytest.raises(worktree_proof.ProofRefusedError, match="MERGED"):
        worktree_proof.gh_pr_head(root, "8")
    assert seen == ["acme/console", "acme/console"]


def test_gh_pr_head_names_the_repository_of_main_not_the_current_directory(monkeypatch, tmp_path):
    """Review 95461d20.1: the PR is read from main's origin whatever the cwd is."""
    seen = []

    def fake_gh(argv, **kw):
        seen.append(kw.get("repo"))
        body = {"headRefOid": "b" * 40, "state": "OPEN"}
        return worktree_proof.gh_retry.ghx.GhResult(argv, 0, json.dumps(body), "")

    monkeypatch.setattr(worktree_proof.gh_retry, "gh", fake_gh)
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    monkeypatch.chdir(elsewhere)
    ssh = _origin(tmp_path, "git@github.com:acme/other-repo.git")
    assert worktree_proof.gh_pr_head(ssh, "3") == "b" * 40
    assert seen == ["acme/other-repo"]


def test_gh_pr_head_refuses_an_origin_that_is_not_a_github_repository(monkeypatch, tmp_path):
    """The failure names the checkout and the remote URL; gh is never called."""
    called = []
    monkeypatch.setattr(worktree_proof.gh_retry, "gh", lambda *_a, **_k: called.append(1))
    root = _origin(tmp_path, "/srv/git/console.git")
    with pytest.raises(worktree_proof.ProofRefusedError, match=r"origin-repo.*/srv/git/console"):
        worktree_proof.gh_pr_head(root, "5")
    bare = tmp_path / "no-origin"
    bare.mkdir()
    git(bare, "init", "-q", "-b", "main")
    with pytest.raises(worktree_proof.ProofRefusedError, match="no-origin"):
        worktree_proof.gh_pr_head(bare, "5")
    assert not called


def test_the_verb_parses_pr_head(repo, monkeypatch, capsys):
    seen: dict[Any, Any] = {}

    def fake_make(_root, at, **kw):
        seen.update(at=at, pr_head=kw.get("pr_head"))
        return "/x/console-proof"

    monkeypatch.setattr(worktree_proof, "make_proof", fake_make)
    monkeypatch.setattr(paths, "repo_root", lambda: repo)
    assert worktree_proof.cmd_proof(["--at", "abc", "--pr-head", "42"]) == 0
    assert seen == {"at": "abc", "pr_head": "42"}
    assert capsys.readouterr().out == "/x/console-proof\n"
    assert worktree_proof.cmd_proof(["--pr-head"]) == 1


# --------------------------------------------------------------------------- the proof-tree lock


@contextlib.contextmanager
def lock_held_elsewhere():
    """The `proof-tree` lock held by another process (no ancestor of this one) until the block ends."""
    code = (
        "import sys\n"
        "from rediacc_ci.core import resource_lock as r\n"
        "lock = r.ResourceLock('proof-tree')\n"
        "lock.acquire('a test holder', 0, 'feedface')\n"
        "print('held', flush=True)\n"
        "sys.stdin.read()\n"
    )
    env = dict(os.environ, PYTHONPATH=str(paths.CI_DIR))
    proc = subprocess.Popen(
        [sys.executable, "-c", code],
        env=env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        assert proc.stdout is not None
        assert proc.stdout.readline() == "held\n"
        yield proc.pid
    finally:
        assert proc.stdin is not None
        proc.stdin.close()
        proc.wait(timeout=10)
        assert proc.stdout is not None
        proc.stdout.close()


def tree_state(path):
    snap = (path / worktree_proof.SNAPSHOT_REL).read_bytes()
    return head(path), snap


def test_a_second_make_proof_under_a_held_lock_refuses_and_changes_nothing(repo):
    path = make(repo)
    before = tree_state(path)
    commit(repo, "c.txt")
    with (
        lock_held_elsewhere() as pid,
        pytest.raises(worktree_proof.ProofRefusedError, match="a test holder") as refused,
    ):
        make(repo)
    assert "pid %d" % pid in str(refused.value)
    assert tree_state(path) == before


def test_control_without_the_lock_the_tree_moves(repo, monkeypatch):
    path = make(repo)
    before = tree_state(path)
    tip = commit(repo, "c.txt")
    monkeypatch.setattr(worktree_proof, "proof_lock", lambda _purpose: contextlib.nullcontext())
    with lock_held_elsewhere():
        make(repo)
    assert tree_state(path) != before
    assert head(path) == tip


def test_a_holder_in_this_process_nests(repo):
    with worktree_proof.proof_lock("the cycle"):
        path = make(repo)
    assert worktree_proof.read_snapshot(path) is not None


# --------------------------------------------------------------------------- gc


def age(path, seconds):
    then = time.time() - seconds
    for entry in (path / ".ci" / "cache").iterdir():
        os.utime(entry, (then, then), follow_symlinks=False)
    os.utime(path / ".ci" / "cache", (then, then))


def test_gc_lists_an_idle_proof_tree_past_24_hours(repo):
    path = make(repo)
    age(path, DAY + 60)
    rc, lines = worktree_proof.run_gc(repo, procs=list)
    assert rc == 0
    assert any(line.split()[:2] == ["DELETE", "proof"] for line in lines), lines
    assert path.is_dir()


def test_gc_keeps_one_with_a_live_run(repo):
    path = make(repo)
    age(path, DAY + 60)
    rc, lines = worktree_proof.run_gc(
        repo, write=True, procs=lambda: [(777, str(path / "private"))]
    )
    assert rc == 0
    assert any("KEEP" in line and "pid 777" in line for line in lines), lines
    assert path.is_dir()


def test_gc_keeps_a_tree_when_the_process_table_cannot_be_read(repo, monkeypatch):
    path = make(repo)
    age(path, DAY + 60)
    assert worktree_proof.run_gc(repo, procs=list)[1][0].split()[0] == "DELETE", "the control"
    monkeypatch.setattr(worktree_proof.os, "listdir", _no_proc)
    rc, lines = worktree_proof.run_gc(repo, write=True, procs=worktree_proof.live_processes)
    assert rc == 0
    assert any("KEEP" in line and "cannot list the processes" in line for line in lines), lines
    assert path.is_dir()


def test_gc_keeps_a_recent_tree(repo):
    path = make(repo)
    _rc, lines = worktree_proof.run_gc(repo, write=True, procs=list)
    assert any("KEEP" in line and "idle" in line for line in lines), lines
    assert path.is_dir()


def test_gc_keeps_a_dirty_tree(repo):
    path = make(repo)
    (path / "loose.txt").write_text("x\n", encoding="utf-8")
    age(path, DAY + 60)
    _rc, lines = worktree_proof.run_gc(repo, write=True, procs=list)
    assert any("KEEP" in line and "dirty" in line for line in lines), lines
    assert path.is_dir()


def test_gc_write_removes_an_idle_tree(repo):
    path = make(repo)
    age(path, DAY + 60)
    rc, lines = worktree_proof.run_gc(repo, write=True, procs=list)
    assert rc == 0, lines
    assert not path.exists()
    assert "console-proof" not in spike.must(repo, "worktree", "list", "--porcelain")


def test_gc_with_no_proof_tree_prints_nothing(repo):
    assert worktree_proof.run_gc(repo, procs=list) == (0, [])


def test_worktree_gc_appends_the_proof_rows(repo, monkeypatch, capsys):
    path = make(repo)
    age(path, DAY + 60)
    monkeypatch.setattr(paths, "repo_root", lambda: str(repo))
    monkeypatch.setattr(worktree_proof, "live_processes", list)
    monkeypatch.setattr(lease, "cmd_gc", lambda _args: 0)
    assert worktree.main(["gc"]) == 0
    assert "DELETE  proof" in capsys.readouterr().out


# --------------------------------------------------------------------------- the CLI


def test_registered_with_help(capsys):
    assert worktree.COMMANDS["proof"] is worktree_proof.cmd_proof
    assert worktree.main(["proof", "--help"]) == 0
    assert "worktree proof" in capsys.readouterr().out


def test_cli_prints_the_path_last_and_status(repo, monkeypatch, capsys):
    monkeypatch.setattr(paths, "repo_root", lambda: str(repo))
    monkeypatch.setattr(worktree_proof, "_default_seed", Seeded())
    monkeypatch.setattr(worktree_proof, "live_processes", list)
    assert worktree.main(["proof", "--at", head(repo)]) == 0
    out = capsys.readouterr().out.splitlines()
    assert out[-1] == str(repo.parent / "console-proof")
    assert worktree.main(["proof", "status"]) == 0
    assert capsys.readouterr().out.startswith("SNAPSHOT %s BEHIND 0 (" % head(repo))


def test_cli_refuses_an_unknown_option():
    assert worktree_proof.cmd_proof(["--bogus"]) == 1


# --------------------------------------------------------------------------- isolation: the hard-link seed


LOCK = {
    "name": "fx",
    "lockfileVersion": 3,
    "requires": True,
    "packages": {"": {"name": "fx"}, "node_modules/leftpad": {"version": "1.0.0"}},
}


def install(root, text):
    pkg = root / "node_modules" / "leftpad"
    pkg.mkdir(parents=True)
    (pkg / "package.json").write_text(json.dumps({"name": "leftpad", "version": "1.0.0"}))
    (pkg / "index.js").write_text(text)
    hidden = {k: v for k, v in LOCK.items() if k != "packages"}
    hidden["packages"] = {"node_modules/leftpad": {"version": "1.0.0"}}
    (root / "node_modules" / ".package-lock.json").write_text(json.dumps(hidden))


def isolated(main, proof):
    """True when another session's `npm ci` in the main checkout (node_modules removed and rebuilt) leaves the proof tree's install as it was."""
    seen = (proof / "node_modules" / "leftpad" / "index.js").read_text()
    shutil.rmtree(main / "node_modules")
    install(main, "rebuilt by npm ci\n")
    try:
        return (proof / "node_modules" / "leftpad" / "index.js").read_text() == seen
    except OSError:
        return False


def symlinked_seed(path, root, _tip):
    os.symlink(pathlib.Path(root) / "node_modules", pathlib.Path(path) / "node_modules")


@pytest.fixture
def npm_repo(repo):
    (repo / "package.json").write_text(json.dumps({"name": "fx", "version": "0.0.0"}))
    (repo / "package-lock.json").write_text(json.dumps(LOCK))
    git(repo, "add", "package.json", "package-lock.json")
    git(repo, "commit", "-q", "-m", "packages")
    install(repo, "original\n")
    return repo


def test_the_hard_link_seed_isolates_node_modules(npm_repo):
    # The real seed runs through the repo's tsx; every lane that runs this file installs node_modules, so a missing tsx is a red here, never a skip.
    assert (paths.CI_DIR.parent / lease.TSX).exists(), "the real seed needs tsx at %s" % lease.TSX
    path = make(npm_repo, seed=lease._run_seed)
    modules = path / "node_modules"
    assert modules.is_dir()
    assert not modules.is_symlink()
    ours = (modules / "leftpad" / "index.js").stat()
    theirs = (npm_repo / "node_modules" / "leftpad" / "index.js").stat()
    assert ours.st_ino == theirs.st_ino  # hard-linked, not copied
    assert isolated(npm_repo, path)


def test_control_a_shared_node_modules_fails_the_isolation_case(npm_repo):
    # The control: without the hard-link seed the proof tree reads the main checkout's node_modules, and a rebuild there changes it.
    path = make(npm_repo, seed=symlinked_seed)
    assert not isolated(npm_repo, path)


# --------------------------------------------------------------------------- the CLI executor daemon (2026-12-09)


def _sleeper(tree, *extra):
    """A process with its cwd in `tree` whose argv ends in `extra`: `python3 -c <sleep> <extra...>`."""
    return subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(120)", *extra],
        cwd=tree,
        start_new_session=True,
    )


def _daemon(tree):
    bundle = str(pathlib.Path(os.path.realpath(tree)) / worktree_proof.CLI_BUNDLE_REL)
    return _sleeper(tree, bundle, "--config", "eu-bench", "executor-daemon", "run")


def _wait_seen(proc, tree):
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline:
        rows = worktree_proof.runs_in(tree, worktree_proof.live_processes)
        if any(pid == proc.pid for pid, _ in rows):
            return
        time.sleep(0.05)
    raise AssertionError("pid %d never showed in %s" % (proc.pid, tree))


def _reap(*procs):
    for proc in procs:
        if proc.poll() is None:
            proc.kill()
        proc.wait()


def test_a_move_stops_the_trees_own_cli_daemon_and_moves(repo, monkeypatch):
    """2026-12-09: an `rdc --config eu-bench` call from the proof tree left `executor-daemon run` there, and the next cycle's freeze refused `a process runs in the proof tree`."""
    path = make(repo)
    tip = commit(repo, "c.txt")
    stops: list[list[str]] = []
    monkeypatch.setattr(worktree_proof, "daemon_stop_cli", stops.append)
    daemon = _daemon(path)
    try:
        _wait_seen(daemon, path)
        make(repo, procs=worktree_proof.live_processes)
        assert head(path) == tip
        assert daemon.wait(timeout=10) == -signal.SIGTERM
        assert len(stops) == 1
        assert stops[0][-4:] == ["--config", "eu-bench", "executor-daemon", "run"]
    finally:
        _reap(daemon)


def test_daemon_stop_cli_turns_run_into_stop_and_runs_outside_the_tree(monkeypatch):
    seen = {}

    def fake_run(argv, **kw):
        seen["argv"], seen["cwd"] = argv, kw.get("cwd")
        return subprocess.CompletedProcess(argv, 0)

    monkeypatch.setattr(worktree_proof.subprocess, "run", fake_run)
    worktree_proof.daemon_stop_cli(
        [
            "node",
            "/t/packages/cli/dist/cli-bundle.cjs",
            "--config",
            "eu-bench",
            "executor-daemon",
            "run",
        ]
    )
    assert seen["argv"] == [
        "node",
        "/t/packages/cli/dist/cli-bundle.cjs",
        "--config",
        "eu-bench",
        "executor-daemon",
        "stop",
    ]
    assert seen["cwd"] == os.path.expanduser("~")


def test_control_an_unrelated_process_in_the_tree_still_refuses_and_is_left_alone(
    repo, monkeypatch
):
    path = make(repo)
    commit(repo, "c.txt")
    monkeypatch.setattr(worktree_proof, "daemon_stop_cli", lambda _argv: pytest.fail("stopped"))
    other = _sleeper(path)
    try:
        _wait_seen(other, path)
        with pytest.raises(worktree_proof.ProofRefusedError, match="pid %d" % other.pid):
            make(repo, procs=worktree_proof.live_processes)
        assert other.poll() is None
    finally:
        _reap(other)


def test_control_a_daemon_beside_another_process_is_not_stopped(repo, monkeypatch):
    path = make(repo)
    commit(repo, "c.txt")
    monkeypatch.setattr(worktree_proof, "daemon_stop_cli", lambda _argv: pytest.fail("stopped"))
    daemon, other = _daemon(path), _sleeper(path)
    try:
        _wait_seen(daemon, path)
        _wait_seen(other, path)
        with pytest.raises(worktree_proof.ProofRefusedError, match="a process runs"):
            make(repo, procs=worktree_proof.live_processes)
        assert daemon.poll() is None
        assert other.poll() is None
    finally:
        _reap(daemon, other)


def test_control_another_trees_daemon_is_no_daemon_of_this_tree(tmp_path):
    other = tmp_path / "elsewhere"
    rows = [(1, str(tmp_path / "proof"))]
    argv = ["node", str(other / worktree_proof.CLI_BUNDLE_REL), "executor-daemon", "run"]
    assert worktree_proof.tree_daemons(tmp_path / "proof", rows, argv_of=lambda _p: argv) == []
