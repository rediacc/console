"""ONE READING OF WHAT A LEASE HOLDS UNLANDED (worklist #d7a6b276).

`land <lease>` (the dry reading) said "nothing to land" while `leases` and `gc` listed commits for the same lease: the listing also read the heads only the reflog keeps, and an aborted rebase leaves its picks there. Every reader now goes through `worktree_lease.repo_commits`: the commits land picks (HEAD and the pin) are `unlanded`, a reflog-only commit is `stranded` and named as such by all three, and the copies an aborted rebase made are neither, since the head the abort returned to still holds their originals.
"""

from __future__ import annotations

import json

import pytest

from rediacc_ci.dev import worktree_land_run
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.tests.test_dev_worktree_lease import (
    _hermetic,
    committed,
    land,
    make_repo,
    make_tree,
    plant_session,
    row_of,
    run_gc,
    run_land,
    run_verb,
)


@pytest.fixture(scope="module", autouse=True)
def hermetic_git(tmp_path_factory):
    patch = pytest.MonkeyPatch()
    _hermetic(patch, tmp_path_factory)
    patch.setenv("GIT_OPTIONAL_LOCKS", "0")
    yield
    patch.undo()


@pytest.fixture
def gc_repo(tmp_path):
    repo = make_repo(tmp_path.resolve())
    plant_session(repo.root)
    return repo


# ---------------------------------------------------------------- #d7a6b276: one reading of what is unlanded


def aborted_rewrite(tree, how="abort"):
    """Commit one file, then start a rebase that stops at that commit, rewrite its line inside the stop and give the rebase up (`abort`, or `reset`: quit it and reset onto the head it started from, as leases 661 and 991 did): the reflog keeps the rewritten copy, and HEAD is back on the original. Returns (original, copy)."""
    base = spike.must(tree, "rev-parse", "HEAD")
    original = committed(tree, "abort.txt")
    env = {"GIT_SEQUENCE_EDITOR": "sed -i s/^pick/edit/", "GIT_EDITOR": "true"}
    assert spike.git(tree, "rebase", "-i", "--force-rebase", base, env=env).returncode == 0
    spike.write(tree / "abort.txt", "rewritten inside the stopped rebase\n")
    spike.must(tree, "add", "--", "abort.txt")
    spike.must(tree, "commit", "--no-gpg-sign", "--amend", "--no-edit")
    copy = spike.must(tree, "rev-parse", "HEAD")
    if how == "abort":
        assert spike.git(tree, "rebase", "--abort").returncode == 0
    else:
        assert spike.git(tree, "rebase", "--quit").returncode == 0
        spike.must(tree, "reset", "-q", "--hard", original)
    assert spike.must(tree, "rev-parse", "HEAD") == original
    return original, copy


def listing_row(repo, name):
    done = run_verb(repo.root, "leases", "--json")
    assert done.returncode == 0, done.stderr
    return next(row for row in json.loads(done.stdout) if row["id"] == name)


@pytest.mark.parametrize("how", ["abort", "reset"])
def test_an_aborted_rebase_copy_is_unlanded_by_no_reader(gc_repo, how):
    """Leases 893 and 909: the land is done and HEAD holds nothing the tip lacks, yet the listing and gc read the copy an aborted rebase left in the reflog as unlanded. The head the abort returned to holds its original, so every reader agrees there is nothing to land and gc collects the tree."""
    repo = gc_repo
    tree = make_tree(repo, "ab")
    original, copy = aborted_rewrite(tree, how)
    land(repo, original)
    dry = run_land(repo.root, "ab")
    assert dry.returncode == 0, dry.stderr
    assert dry.stdout == "", dry.stdout
    row = listing_row(repo, "ab")
    assert row["unlanded"] == {}, row
    assert not row.get("stranded"), row
    gc = row_of(run_gc(repo.root).stdout, "ab")
    assert gc.split()[:1] == ["DELETE"], gc
    assert copy[:12] not in gc


def test_a_reflog_only_commit_is_stranded_in_every_reader(gc_repo):
    """Control and the shared answer: a commit a hand reset left only in the reflog is real work. Land does not pick it, so the listing does not call it unlanded, but all three readers name it as reflog-only and gc keeps the tree."""
    repo = gc_repo
    tree = make_tree(repo, "rs")
    base = spike.must(tree, "rev-parse", "HEAD")
    lost = committed(tree, "lost.txt")
    spike.must(tree, "reset", "-q", "--hard", base)
    kept = committed(tree, "kept.txt")
    land(repo, kept)
    dry = run_land(repo.root, "rs")
    assert dry.returncode == 0, dry.stderr
    assert dry.stdout == ""
    assert "reflog-only" in dry.stderr, dry.stderr
    assert lost[:12] in dry.stderr, dry.stderr
    row = listing_row(repo, "rs")
    assert row["unlanded"] == {}, row
    assert row["stranded"] == {".": [lost]}, row
    gc = row_of(run_gc(repo.root, "--write").stdout, "rs")
    assert gc.split()[:1] == ["KEEP"], gc
    assert "reflog-only" in gc, gc
    assert lost[:12] in gc, gc
    assert tree.is_dir()


@pytest.mark.parametrize("how", ["abort", "reset"])
def test_new_work_committed_inside_an_aborted_rebase_keeps_the_tree(gc_repo, how):
    """A commit made at a rebase stop that copies no commit of the branch is work of its own: the head the abort went back to does not hold it. Every reader names it reflog-only and gc keeps the tree."""
    repo = gc_repo
    tree = make_tree(repo, "nw")
    base = spike.must(tree, "rev-parse", "HEAD")
    original = committed(tree, "abort.txt")
    env = {"GIT_SEQUENCE_EDITOR": "sed -i s/^pick/edit/", "GIT_EDITOR": "true"}
    assert spike.git(tree, "rebase", "-i", "--force-rebase", base, env=env).returncode == 0
    spike.write(tree / "new.txt", "written at the stop\n")
    spike.must(tree, "add", "--", "new.txt")
    spike.must(tree, "commit", "--no-gpg-sign", "-m", "feat: written at the stop")
    fresh = spike.must(tree, "rev-parse", "HEAD")
    if how == "abort":
        assert spike.git(tree, "rebase", "--abort").returncode == 0
    else:
        assert spike.git(tree, "rebase", "--quit").returncode == 0
        spike.must(tree, "reset", "-q", "--hard", original)
    land(repo, original)
    row = listing_row(repo, "nw")
    assert row["unlanded"] == {}, row
    assert fresh in (row.get("stranded") or {}).get(".", []), row
    gc = row_of(run_gc(repo.root, "--write").stdout, "nw")
    assert gc.split()[:1] == ["KEEP"], gc
    assert fresh[:12] in gc, gc
    assert tree.is_dir()


def test_land_and_listing_read_the_same_unlanded_commits(gc_repo):
    """The listing's `unlanded` is exactly what the land dry reading picks."""
    repo = gc_repo
    tree = make_tree(repo, "same")
    first = committed(tree, "one.txt")
    second = committed(tree, "two.txt")
    land(repo, first)
    dry = run_land(repo.root, "same")
    assert dry.returncode == 0, dry.stderr
    assert second in dry.stdout, dry.stdout
    assert first not in dry.stdout, dry.stdout
    assert listing_row(repo, "same")["unlanded"] == {".": [second]}


def test_batch_selection_lands_head_commits_beside_reflog_only_ones():
    """A lease whose HEAD holds work to land and whose reflog keeps a stranded commit is landed: the reflog-only phrase is no reason to leave it out, and it alone is nothing to land."""
    problems = [
        "rule 4: . holds 1 unlanded commit(s): abc123def456",
        "rule 4: . holds 1 reflog-only commit(s) land does not pick: 0123456789ab",
    ]
    row = {
        "id": "both",
        "owner": "d778aaaa",
        "exists": True,
        "dirty": 0,
        "unlanded": {".": ["abc123def456"]},
        "problems": problems,
        "hold": None,
        "created_at": "2026-12-03T10:00:00Z",
    }
    alone = {**row, "id": "alone", "unlanded": {}, "problems": problems[1:]}
    ids, skipped = worktree_land_run.select_batch([row, alone], "d778", lambda _row: "")
    assert ids == ["both"]
    assert skipped == [("alone", "nothing to land")]


def test_a_dropped_commit_is_unlanded_in_no_reader(gc_repo):
    """Lease d778be9d-1451: `gc --drop` recorded 8ae6aab41f in the superseded ledger, yet `leases` kept listing it, because the shared reader waived only rows naming a landed sha. A dropped row is the lead's decision to give the commit up, so land, the listing and gc all read it as nothing to land; a commit no row names stays unlanded (control)."""
    repo = gc_repo
    tree = make_tree(repo, "dr")
    dropped = committed(tree, "dropped.txt")
    kept = committed(tree, "kept.txt")
    ledger = repo.root / ".git" / "rediacc-worktrees" / "superseded.jsonl"
    row = {"sha": dropped, "landed": "", "dropped": True, "lease": "dr", "reason": "given up"}
    with ledger.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row) + "\n")
    assert listing_row(repo, "dr")["unlanded"] == {".": [kept]}
    dry = run_land(repo.root, "dr")
    assert dry.returncode == 0, dry.stderr
    assert kept in dry.stdout, dry.stdout
    assert dropped not in dry.stdout, dry.stdout
