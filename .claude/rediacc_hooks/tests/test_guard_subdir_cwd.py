"""A relative `cd` or `-C` is placed from the tool call's `cwd`, never from the project root (class sweep of 2026-12-02).

`shellscan.target_root(scan, root)` joined a relative hint onto the project root, so from `<root>/packages/cli` the command `cd ../.. && <git verb>` (this checkout) resolved to the root's grandparent: an existing directory outside the checkout, which every caller read as another repository and stood down for. The guards with no `test-<guard>.py` of their own carry their subdirectory rows here; each refusal row is admitted by the root-based reading, and each control is answered the same way by both.
"""

from __future__ import annotations

import json
import os

import pytest

from rediacc_hooks import dispatch
from rediacc_hooks.tests.fixtures.guards.git import fixture_git
from rediacc_hooks.tests.guard_cases.warn_remote_drift import _behind_tree


def _guard(stem, command, root, cwd):
    payload = json.dumps({"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(cwd)})
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(root))
    rc, _out, err = dispatch.run_one(stem, payload, cwd=str(cwd), env=env)
    return rc, err


@pytest.fixture
def add_tree(tmp_path):
    """A checkout with one untracked file and a `packages/cli` subdirectory, two levels deep so `../..` from it is the root."""
    root = tmp_path / "world" / "console"
    root.mkdir(parents=True)
    fixture_git(root, "init", "-q", "-b", "main")
    (root / "seed.txt").write_text("seed\n", encoding="utf-8")
    fixture_git(root, "add", "seed.txt")
    fixture_git(root, "commit", "-q", "-m", "seed")
    (root / "other.txt").write_text("another session's work\n", encoding="utf-8")
    sub = root / "packages" / "cli"
    sub.mkdir(parents=True)
    return root, sub


@pytest.mark.parametrize(
    ("command", "from_sub", "want"),
    [
        # Refusal rows: the sweep of this checkout, typed in a subdirectory.
        ("cd ../.. && git add -A", True, 2),
        ("git -C ../.. add -A", True, 2),
        # Controls: a narrow add from the subdirectory, and the root-typed `cd ../..` that really leaves the checkout.
        ("cd ../.. && git add -- other.txt", True, 0),
        ("cd ../.. && git add -A", False, 0),
    ],
)
def test_blanket_git_add_places_from_the_cwd(add_tree, command, from_sub, want):
    root, sub = add_tree
    rc, err = _guard("block_blanket_git_add", command, root, sub if from_sub else root)
    assert rc == want, err


@pytest.fixture
def drift_tree(tmp_path):
    """`_behind_tree`'s checkout (origin holds a commit it never saw), with a `packages/cli` subdirectory."""
    root = _behind_tree(tmp_path / "world" / "console")
    sub = root / "packages" / "cli"
    sub.mkdir(parents=True)
    return root, sub


@pytest.mark.parametrize(
    ("command", "from_sub", "want"),
    [
        # Refusal rows: the drifted branch pushed from a subdirectory.
        ("cd ../.. && git push", True, 2),
        ("git -C ../.. push", True, 2),
        # Controls: the plain push typed in the subdirectory, and a push in the independent `nested` repository reached from it.
        ("git push", True, 2),
        ("git -C ../../nested push", True, 0),
    ],
)
def test_remote_drift_places_from_the_cwd(drift_tree, command, from_sub, want):
    root, sub = drift_tree
    rc, err = _guard("warn_remote_drift", command, root, sub if from_sub else root)
    assert rc == want, err


@pytest.mark.parametrize(
    ("where", "want"),
    [
        # Another checkout's push is that checkout's drift, not this one's (review c3fbe2c9.1): placed from the root, a plain `git push` typed in the peer clone or in the independent `nested` repository was judged against this checkout's branch and refused.
        ("peer", 0),
        ("nested", 0),
        # Control: the same plain push typed in this checkout is its drift.
        ("root", 2),
    ],
)
def test_remote_drift_leaves_another_checkouts_push(drift_tree, where, want):
    root, _sub = drift_tree
    cwd = {
        "peer": root.parent / (root.name + ".peer"),
        "nested": root / "nested",
        "root": root,
    }[where]
    rc, err = _guard("warn_remote_drift", "git push", root, cwd)
    assert rc == want, err
