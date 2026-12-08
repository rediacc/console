"""An open per-commit review finding waits as a note while an in-flight `land:<lease>` item names it and the lease still holds an unlanded commit.

A fix committed before its finding id was known never names the id (commits are never amended), so `wl_worktrees.review_fixes` also reads this session's `[>]` items: one whose worker is `land:<lease id>` and whose text, last note or lease note names the finding ties it to that lease. The Stop hook misfired on 2026-12-07 for about fifteen stops on finding a55a2a9d.1, fixed by an unnamed commit in a queued lease that item #6a7582cf named.
"""

from __future__ import annotations

import contextlib

import pytest

from rediacc_hooks.tests import test_review_fix_in_lease as base

CK, R, W = base.CK, base.R, base.W
FID, ME = base.FID, base.ME
_commit, _git, _lease, _state = base._commit, base._git, base._lease, base._state
# The checkout fixture of the sibling file: a branch whose one review holds the open finding FID.
repo = base.repo


def _item(worker="land:w1", state=">", text="land the lock fix for %s" % FID, owner=ME, **extra):
    rec = {"id": "6a7582cf", "owner": owner, "state": state, "worker": worker, "text": text}
    rec.update(extra)
    return rec


def test_a_land_item_naming_the_finding_carries_it_to_the_lease(repo):
    tree = _lease(repo, "w1")
    sha = _commit(tree, "fix(x): release the lock\n\nPR-TASK: 1")
    got = W.review_fixes(repo, [FID], items=[_item()])
    assert got == {FID: {"lease": "w1", "repo": ".", "sha": sha, "owner": ME, "path": str(tree)}}


@pytest.mark.parametrize("field", ["lastnote", "lease_note"])
def test_the_last_note_or_the_lease_note_may_name_the_finding(repo, field):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    item = _item(text="land the lock fix", **{field: "fixes %s." % FID})
    assert set(W.review_fixes(repo, [FID], items=[item])) == {FID}


def test_the_sha_is_the_leases_oldest_unlanded_commit(repo):
    tree = _lease(repo, "w1")
    first = _commit(tree, "fix(x): one")
    _commit(tree, "fix(x): two", text="a = 2\nb = 3\n")
    assert W.review_fixes(repo, [FID], items=[_item()])[FID]["sha"] == first


def test_the_sha_is_the_oldest_unlanded_commit_touching_the_findings_file(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "chore(x): elsewhere", rel="g.py", text="c = 1\n")
    fix = _commit(tree, "fix(x): release the lock")
    assert W.review_fixes(repo, [FID], items=[_item()])[FID]["sha"] == fix


def test_control_a_lease_whose_unlanded_commits_touch_another_file(repo):
    # Review bc5023f5.1: a land item naming the finding does not clear it when the lease's commits never touch the file the finding names.
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): something else", rel="g.py", text="c = 1\n")
    failures: list[str] = []
    assert W.review_fixes(repo, [FID], items=[_item()], failures=failures) == {}
    assert failures == [], failures


def test_a_finding_without_a_readable_review_record_names_its_failure(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    for path in R.branch_dir(repo, base.BRANCH).glob("*.md"):
        path.unlink()
    failures: list[str] = []
    assert W.review_fixes(repo, [FID], items=[_item()], failures=failures) == {}
    assert len(failures) == 1, failures
    assert failures[0].startswith("finding %s: 0 review records" % FID), failures


def test_control_the_item_names_another_finding(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    for text in ("land the fix for %s2" % FID, "land the fix for x%s" % FID, "land 9999aaaa.1"):
        assert W.review_fixes(repo, [FID], items=[_item(text=text)]) == {}, text


def test_control_the_lease_holds_no_unlanded_commit(repo):
    _lease(repo, "w1")
    assert W.review_fixes(repo, [FID], items=[_item()]) == {}
    tree = _lease(repo, "w2")
    sha = _commit(tree, "fix(x): release the lock")
    _git(repo, "cherry-pick", "-x", sha)
    assert W.review_fixes(repo, [FID], items=[_item(worker="land:w2")]) == {}


def test_control_the_item_is_not_in_flight(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    for state in (" ", "?", "!", "x"):
        assert W.review_fixes(repo, [FID], items=[_item(state=state)]) == {}, state


def test_control_the_worker_is_not_land_of_the_lease(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    for worker in ("w1", "a1b2c3d4e5", "lead", "queue", "land:", "land:w9"):
        assert W.review_fixes(repo, [FID], items=[_item(worker=worker)]) == {}, worker


def test_an_unreadable_lease_names_its_failure_and_counts_for_nothing(repo, monkeypatch):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    monkeypatch.setattr(W, "unlanded_commits", lambda *_a, **_k: None)
    failures: list[str] = []
    assert W.review_fixes(repo, [FID], items=[_item()], failures=failures) == {}
    assert failures == ["lease w1: git could not read the unlanded commits of repo ."], failures


# ---- the Stop hook's wiring --------------------------------------------------------------------


def test_the_stop_hook_moves_a_land_item_finding_from_the_block_to_the_note(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    block, _bad, note = CK.commit_review_texts(repo, _state(repo), {}, [_item()], ME)
    assert block == "", block
    assert "unlanded lease w1" in note, note
    assert FID in note, note


def test_control_the_stop_hook_ignores_a_peers_land_item(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    block, _bad, note = CK.commit_review_texts(
        repo, _state(repo), {}, [_item(owner="0ddba11c")], ME
    )
    assert "OPEN PER-COMMIT REVIEW FINDING(S)" in block, block
    assert "unlanded lease" not in note


@contextlib.contextmanager
def _saved_read_failures():
    """CK.READ_FAILURES emptied inside and put back as it was on the way out (review bc5023f5.2): it is a module global the later cases of the process read."""
    saved = dict(CK.READ_FAILURES)
    CK.READ_FAILURES.clear()
    try:
        yield CK.READ_FAILURES
    finally:
        CK.READ_FAILURES.clear()
        CK.READ_FAILURES.update(saved)


@pytest.fixture
def read_failures():
    with _saved_read_failures() as got:
        yield got


def test_the_stop_hook_records_an_unreadable_land_lease(repo, monkeypatch, read_failures):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    monkeypatch.setattr(W, "unlanded_commits", lambda *_a, **_k: None)
    block, _bad, _note = CK.commit_review_texts(repo, _state(repo), {}, [_item()], ME)
    assert FID in block, block
    assert "lease w1" in read_failures["commit-review-land-items"]
    assert "commit-review-lease-fixes" not in read_failures


def test_the_read_failures_seam_restores_the_global():
    with _saved_read_failures():
        CK.READ_FAILURES["outer"] = "kept"
        with _saved_read_failures() as inner:
            assert inner == {}
            inner["planted"] = "x"
        assert CK.READ_FAILURES == {"outer": "kept"}


def test_control_without_items_the_finding_still_blocks(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock")
    st = _state(repo)
    block, _bad, _note = R.stop_texts(st, lease_fixes=W.review_fixes(repo, [FID]), me=ME)
    assert FID in block, block


def test_touching_reads_a_non_ascii_and_a_quoted_name_as_written(repo):
    # Review c26035ec.1: plain `--name-only` prints such names C-quoted, so the raw path never matched.
    tree = _lease(repo, "w1")
    name = 'é "x".py'
    sha = _commit(tree, "fix(x): odd name", rel=name, text="c = 1\n")
    assert W._touching(tree, [sha], name) == [sha]
    assert W._touching(tree, [sha], "f.py") == [], "CONTROL: the other file is not touched"


def test_touching_counts_a_merge_commit_by_its_first_parent_diff(repo):
    # Review c26035ec.2: `git log --name-only` lists no file for a merge, so a merge bringing the file in never counted.
    tree = _lease(repo, "w1")
    base = _git(tree, "rev-parse", "HEAD")
    side = _commit(tree, "fix(x): side", rel="g.py", text="c = 1\n")
    _git(tree, "checkout", "-q", "--detach", base)
    _commit(tree, "chore(x): main line", rel="h.py", text="d = 1\n")
    _git(tree, "merge", "-q", "--no-ff", "-m", "merge side", side)
    merge = _git(tree, "rev-parse", "HEAD")
    assert W._touching(tree, [merge], "g.py") == [merge]
    assert W._touching(tree, [merge], "zzz.py") == [], "CONTROL: a file the merge does not bring in"


def test_a_commit_touching_the_file_in_another_repo_of_the_lease_does_not_clear_it(repo):
    # Review c26035ec.3: the touching commit is in the console repo; the finding names a file of another repo.
    tree = _lease(repo, "w1")
    sha = _commit(tree, "fix(x): release the lock")
    world = W.read_world(repo)
    failures: list[str] = []
    assert W._oldest_unlanded(world, "w1", "", failures, ("private/other", "f.py")) is None
    assert failures == [], failures
    assert W._oldest_unlanded(world, "w1", "", failures, (W.CONSOLE, "f.py")) == (W.CONSOLE, sha)


def _rewrite_review_repo(root, repo_label):
    path = base.R.review_path(root, base.BRANCH, base.SHA)
    review, err = base.R.read_review(path)
    assert review is not None, err
    review.repo = repo_label
    base.R.write_atomic(path, base.R.render(review))


def test_finding_paths_maps_the_console_review_to_the_console_repo_key(repo):
    assert W._finding_paths(repo, [FID], []) == {FID: (W.CONSOLE, "f.py")}
    _rewrite_review_repo(repo, "private/other")
    assert W._finding_paths(repo, [FID], []) == {FID: ("private/other", "f.py")}, (
        "CONTROL: another repo keeps its name"
    )


def test_finding_paths_names_a_checkout_on_no_branch_and_returns_nothing(repo):
    _git(repo, "checkout", "-q", "--detach", "HEAD")
    failures: list[str] = []
    assert W._finding_paths(repo, [FID], failures) == {}
    assert len(failures) == 1, failures
    assert "no branch" in failures[0], failures
