"""An open per-commit review finding whose fix sits in an unlanded lease waits as a note.

`wl_worktrees.review_fixes` finds the lease commit naming the finding (a `Fixes-Review: <id>` trailer, or the id anywhere in the message) that the live tip does not hold yet, and `wl_review.stop_texts` moves that finding from the `commit-review` block to the note, with the lease and the command that lands it. Push and merge still refuse the finding: `push_refusals` reads none of this.
"""

from __future__ import annotations

import ast
import inspect
import json
import os
import subprocess
import textwrap

import pytest

from rediacc_hooks.tests import wlfix

CK = wlfix.import_wl("wl_checks")
R = wlfix.import_wl("wl_review")
W = wlfix.import_wl("wl_worktrees")

BRANCH = "1203-1"
SHA = "1234abcd" + "0" * 32
FID = "1234abcd.1"
ME = "feedface"
GIT_ENV = dict(
    os.environ,
    GIT_AUTHOR_NAME="Fixture",
    GIT_AUTHOR_EMAIL="fixture@example.invalid",
    GIT_COMMITTER_NAME="Fixture",
    GIT_COMMITTER_EMAIL="fixture@example.invalid",
    GIT_CONFIG_GLOBAL="/dev/null",
    GIT_CONFIG_SYSTEM="/dev/null",
)


def _git(repo, *args):
    done = subprocess.run(
        ["git", "-C", str(repo), "-c", "commit.gpgsign=false", *map(str, args)],
        capture_output=True,
        text=True,
        env=GIT_ENV,
        check=True,
    )
    return done.stdout.strip()


@pytest.fixture
def repo(tmp_path):
    """A checkout on BRANCH whose one review holds an open high finding FID."""
    root = (tmp_path / "console").resolve()
    root.mkdir()
    _git(root, "init", "-q", "--initial-branch=%s" % BRANCH)
    (root / ".gitignore").write_text(".claude/worktrees/\n", encoding="utf-8")
    (root / "f.py").write_text("a = 1\nb = 2\n", encoding="utf-8")
    finding = R.Finding(
        id=FID,
        severity="high",
        file="f.py",
        line=2,
        anchor="in-diff",
        claim="the guard's 'empty' arm returns before the lock is released",
        resolution="open",
    )
    review = R.Review(
        sha=SHA,
        subject="fix(x): y",
        branch=BRANCH,
        reviewed_at="2026-12-03T08:00:00Z",
        model="m",
        verdict="findings",
        findings=[finding],
    )
    R.write_atomic(R.review_path(root, BRANCH, SHA), R.render(review))
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "base")
    return root


def _lease(root, lease_id, owner=ME):
    tree = root / ".claude" / "worktrees" / lease_id
    tree.parent.mkdir(parents=True, exist_ok=True)
    _git(root, "worktree", "add", "-q", "--detach", str(tree), "HEAD")
    store = root / ".git" / "rediacc-worktrees"
    store.mkdir(exist_ok=True)
    record = {
        "id": lease_id,
        "path": str(tree),
        "owner": owner,
        "agent": "",
        "base": {".": _git(root, "rev-parse", "HEAD")},
        "created_at": "2026-12-03T12:00:00Z",
    }
    (store / ("%s.json" % lease_id)).write_text(json.dumps(record), encoding="utf-8")
    return tree


def _commit(tree, message, rel="f.py", text="a = 1\nb = 3\n"):
    (tree / rel).write_text(text, encoding="utf-8")
    _git(tree, "add", "--", rel)
    _git(tree, "commit", "-q", "-m", message)
    return _git(tree, "rev-parse", "HEAD")


def _state(root):
    return R.branch_state(root, BRANCH, repos=(), items={})


def test_a_fixes_review_trailer_in_an_unlanded_lease_is_found(repo):
    tree = _lease(repo, "w1")
    sha = _commit(tree, "fix(x): release the lock\n\nFixes-Review: %s\nPR-TASK: 1" % FID)
    got = W.review_fixes(repo, [FID])
    assert got == {FID: {"lease": "w1", "repo": ".", "sha": sha, "owner": ME, "path": str(tree)}}


def test_a_message_naming_the_finding_counts_and_a_longer_id_does_not(repo):
    # Control first, with no matching lease at all: `1234abcd.12` and `x1234abcd.1` are other tokens, so a lease holding only those finds nothing. (Review a6f4520a.1: beside a matching earlier lease the first-lease-wins rule hid a regex that matched them.)
    longer = _lease(repo, "w2")
    _commit(longer, "fix(x): z\n\nFixes-Review: %s2" % FID, rel="g.py")
    prefixed = _lease(repo, "w3")
    _commit(prefixed, "fix(x): z\n\nSee x%s" % FID, rel="h.py")
    assert W.review_fixes(repo, [FID]) == {}
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): z\n\nCloses review finding %s." % FID)
    assert set(W.review_fixes(repo, [FID])) == {FID}
    assert W.review_fixes(repo, [FID])[FID]["lease"] == "w1"


def test_control_a_lease_commit_naming_no_finding_is_no_fix(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): unrelated\n\nPR-TASK: 1")
    assert W.review_fixes(repo, [FID]) == {}
    assert W.review_fixes(repo, []) == {}


def test_control_a_landed_fix_is_no_longer_in_the_lease(repo):
    """Once the pick is on the live tip the finding is marked by the landing; one still open then (a refused mark) blocks again."""
    tree = _lease(repo, "w1")
    sha = _commit(tree, "fix(x): release the lock\n\nFixes-Review: %s" % FID)
    assert set(W.review_fixes(repo, [FID])) == {FID}
    _git(repo, "cherry-pick", "-x", sha)
    assert W.review_fixes(repo, [FID]) == {}


def test_the_finding_waits_as_a_note_naming_the_lease_and_the_land_command(repo):
    tree = _lease(repo, "w1")
    sha = _commit(tree, "fix(x): release the lock\n\nFixes-Review: %s" % FID)
    st = _state(repo)
    fixes = W.review_fixes(repo, R.open_blocking_ids(st))
    block, _malformed, note = R.stop_texts(st, lease_fixes=fixes, me=ME)
    assert block == "", block
    assert "OPEN [high] %s f.py:2" % FID in note, note
    assert "unlanded lease w1" in note, note
    assert sha[:12] in note, note
    assert "./run.sh worktree land w1 --all --me %s" % ME in note, note
    assert "push and merge still refuse it" in note, note
    # The push guard's reading is untouched: the finding still refuses a push.
    assert "blocking" in R.push_refusals(st)


def test_control_without_a_lease_fix_the_finding_blocks(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): unrelated")
    st = _state(repo)
    fixes = W.review_fixes(repo, R.open_blocking_ids(st))
    block, _malformed, note = R.stop_texts(st, lease_fixes=fixes, me=ME)
    assert "OPEN PER-COMMIT REVIEW FINDING(S)" in block, block
    assert FID in block
    assert "unlanded lease" not in note
    # The block names the route the note takes.
    assert "Fixes-Review:" in block, block


def test_a_peers_lease_is_named_as_theirs_to_land(repo):
    tree = _lease(repo, "p1", owner="0ddba11c")
    _commit(tree, "fix(x): release the lock\n\nFixes-Review: %s" % FID)
    st = _state(repo)
    block, _malformed, note = R.stop_texts(st, lease_fixes=W.review_fixes(repo, [FID]), me=ME)
    assert block == ""
    assert "unlanded lease p1" in note, note
    assert "session 0ddba11c" in note, note
    assert "--me 0ddba11c" in note, note


def test_open_blocking_ids_leaves_out_a_finding_a_live_item_already_holds(repo):
    st = _state(repo)
    assert R.open_blocking_ids(st) == [FID]
    leased = R.branch_state(repo, BRANCH, repos=(), items={"abcd1234": (">", "fixing %s" % FID)})
    assert R.open_blocking_ids(leased) == []


# ---- the Stop hook's own wiring (review a6f4520a.3) ---------------------------------------------


def test_the_stop_hook_moves_a_lease_fixed_finding_from_the_block_to_the_note(repo):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock\n\nFixes-Review: %s" % FID)
    block, bad, note = CK.commit_review_texts(repo, _state(repo), {}, [], ME)
    assert block == ""
    assert bad == ""
    assert "unlanded lease w1" in note, note
    assert FID in note, note


def test_the_stop_hook_keeps_blocking_without_a_lease_fix_and_when_the_lease_reader_fails(
    repo, monkeypatch
):
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): release the lock\n\nFixes-Review: %s" % FID)

    def boom(*_a, **_k):
        raise RuntimeError("worktree store unreadable")

    monkeypatch.setattr(W, "review_fixes", boom)
    CK.READ_FAILURES.clear()
    block, _bad, note = CK.commit_review_texts(repo, _state(repo), {}, [], ME)
    assert "OPEN PER-COMMIT REVIEW FINDING(S)" in block, block
    assert FID in block, block
    assert "unlanded lease" not in note
    assert "worktree store unreadable" in CK.READ_FAILURES["commit-review-lease-fixes"]


def test_the_stop_hook_names_this_sessions_live_item_as_a_holder(repo):
    items = [{"id": "abcd1234", "owner": ME}, {"id": "ffff0000", "owner": "0ddba11c"}]
    view = {"abcd1234": (">", "x"), "ffff0000": (">", "y")}
    block, _bad, _note = CK.commit_review_texts(repo, _state(repo), view, items, ME)
    assert "abcd1234" in block, block
    assert "ffff0000" not in block, block


def test_the_stop_segment_routes_the_block_to_vadd_and_the_note_to_the_queue():
    tree = ast.parse(textwrap.dedent(inspect.getsource(CK._stop_ci_queue)))
    calls = [n for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)]

    def keyed(fn, key):
        return [
            c
            for c in calls
            if getattr(c.func, "id", None) == fn
            and any(isinstance(a, ast.Constant) and a.value == key for a in c.args)
        ]

    assert [getattr(c.func, "id", None) for c in calls].count("commit_review_texts") == 1
    assert keyed("vadd", "commit-review"), "the block rides vadd under `commit-review`"
    assert keyed("outq_add", "commit-review-note"), "the note rides the advisory queue"
    assert not keyed("vadd", "commit-review-note")


def _twins(repo):
    """W on a side branch and X on BRANCH carry one change: X is W rewritten by a rebase. Returns (W, X)."""
    _git(repo, "checkout", "-q", "-b", "side")
    _git(repo, "branch", "-q", "-f", "keep")
    w = _commit(repo, "feat: change b", text="a = 1\nb = 9\n")
    _git(repo, "checkout", "-q", BRANCH)
    x = _commit(repo, "feat: change b again", text="a = 1\nb = 9\n")
    assert w != x
    return w, x


def test_a_trailer_naming_the_pre_rewrite_twin_covers_the_new_finding(repo):
    """Finding X.1 raised on the rewritten commit is named by `Fixes-Review: W.1` of an unlanded lease commit (item e3e5d916)."""
    w, x = _twins(repo)
    tree = _lease(repo, "w1")
    sha = _commit(
        tree, "fix(x): g\n\nFixes-Review: %s.1\nPR-TASK: 1" % w[:8], rel="g.py", text="g\n"
    )
    fid = "%s.1" % x[:8]
    got = W.review_fixes(repo, [fid])
    assert got == {fid: {"lease": "w1", "repo": ".", "sha": sha, "owner": ME, "path": str(tree)}}


def test_control_a_twin_trailer_with_another_finding_index_or_a_different_commit_is_no_fix(repo):
    w, x = _twins(repo)
    tree = _lease(repo, "w1")
    _commit(tree, "fix(x): g\n\nFixes-Review: %s.2" % w[:8], rel="g.py", text="g\n")
    assert W.review_fixes(repo, ["%s.1" % x[:8]]) == {}
    other = _git(repo, "rev-parse", "keep")
    tree2 = _lease(repo, "w2")
    _commit(tree2, "fix(x): h\n\nFixes-Review: %s.1" % other[:8], rel="h.py", text="h\n")
    assert W.review_fixes(repo, ["%s.1" % x[:8]]) == {}
