"""A lease tree's copy of an agent store is cleaned up, never forged (PR-TASK a43284ad, measured 2026-12-19).

`block_agent_store_shell_write.LEASE_COPY` names `<main>/.claude/worktrees/<id>/agent/<store>`. The shell half admits a remove of such a copy, or a move of it away (`_lands_on_store(..., cleanup=True)`), and still refuses a hand write into it; its own suite, `test-block_agent_store_shell_write.py`, holds the command rows of the 2026-12-19 refusal (`mv` of a review-security.jsonl stranded in a lease). This file pins the pattern's edges, the cleanup reading on disk (a lease path that resolves into the main checkout's store is that store), and the edit half's agreement: Edit and Write only write, so `block_guarded_path_edit` still refuses a write into a lease's copy.
"""

from __future__ import annotations

import pytest

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.guards import block_agent_store_shell_write as G


@pytest.mark.parametrize(
    "path",
    [
        "/m/.claude/worktrees/agent-a16795fe912a4c49c/agent/ledgers/review-security.jsonl",
        ".claude/worktrees/x/agent/ledgers/effort-outcomes.jsonl",
        "/m/.claude/worktrees/x/agent/worklist/d778be9d.jsonl",
        "/m/.claude/worktrees/x/agent/reggate/main.jsonl",
        "/m/.claude/worktrees/x/agent/reggate",
        "/m/.claude/worktrees/x/agent/ledgers/sub/agent/ledgers/a.jsonl",
    ],
)
def test_a_lease_copy_is_a_store_path_and_a_lease_copy(path):
    assert G.STORE_PATH.search(path), path
    assert G.LEASE_COPY.search(path), path


@pytest.mark.parametrize(
    "path",
    [
        "/m/agent/ledgers/review-security.jsonl",
        "agent/worklist/d778be9d.jsonl",
        "/m/agent/reggate/main.jsonl",
        "/m/agent/reggate",
        # A lease-shaped path inside the main checkout's store is inside the store.
        "/m/agent/reggate/.claude/worktrees/x/agent/reggate/main.jsonl",
        "agent/ledgers/.claude/worktrees/x/agent/ledgers/a.jsonl",
        # `.` and `..` are no lease id.
        "/m/.claude/worktrees/../agent/ledgers/a.jsonl",
        "/m/.claude/worktrees/./agent/ledgers/a.jsonl",
        # Not a store directory of the lease.
        "/m/.claude/worktrees/x/agent/plans/PLAN-x.md",
        "/m/.claude/worktrees/x/agent/reggate-old/a.jsonl",
    ],
)
def test_control_the_main_store_and_lookalikes_are_no_lease_copy(path):
    assert not G.LEASE_COPY.search(path), path


@pytest.fixture
def world(tmp_path):
    """A main checkout's ledger, a lease's untracked copy, and a lease whose ledgers directory links the main one."""
    root = tmp_path.resolve()
    (root / "agent/ledgers").mkdir(parents=True)
    (root / "agent/ledgers/effort-outcomes.jsonl").write_text("{}\n", encoding="utf-8")
    lease = root / ".claude/worktrees/lx/agent/ledgers"
    lease.mkdir(parents=True)
    (lease / "review-security.jsonl").write_text("{}\n", encoding="utf-8")
    (root / ".claude/worktrees/ly/agent").mkdir(parents=True)
    (root / ".claude/worktrees/ly/agent/ledgers").symlink_to(
        root / "agent/ledgers", target_is_directory=True
    )
    return root


def test_a_cleanup_of_a_lease_copy_lands_on_no_store(world):
    copy = str(world / ".claude/worktrees/lx/agent/ledgers/review-security.jsonl")
    assert G._lands_on_store(copy, cleanup=True) is False
    # The same path written to is a store line forged in the lease.
    assert G._lands_on_store(copy) is True


def test_control_a_cleanup_resolving_into_the_main_store_lands_on_it(world):
    linked = str(world / ".claude/worktrees/ly/agent/ledgers/effort-outcomes.jsonl")
    assert G._lands_on_store(linked, cleanup=True) is True
    assert G._lands_on_store(str(world / "agent/ledgers/effort-outcomes.jsonl"), cleanup=True)


def _edit(world, rel):
    payload = {
        "tool_name": "Write",
        "tool_input": {"file_path": str(world / rel), "content": "x"},
        "cwd": str(world),
    }
    return _edit_suite.via_dispatch("block_guarded_path_edit", payload)


@pytest.mark.parametrize(
    "rel",
    [
        ".claude/worktrees/lx/agent/ledgers/review-security.jsonl",
        "agent/ledgers/effort-outcomes.jsonl",
        ".claude/worktrees/ly/agent/ledgers/effort-outcomes.jsonl",
    ],
)
def test_the_edit_half_refuses_every_write_into_a_store_or_a_lease_copy(world, rel):
    rc, out = _edit(world, rel)
    assert rc != 0, out
    assert "append-only agent store" in out, out


def test_control_the_edit_half_admits_a_write_beside_the_stores(world):
    rc, out = _edit(world, ".claude/worktrees/lx/agent/notes.md")
    assert rc == 0, out
