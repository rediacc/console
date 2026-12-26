"""PLAN-land-queue-speed-2.md QS3: a lead's `land <id> --all --me <me>` while the drainer runs is queued as a priority entry, and a priority entry starts right after the live repairs."""

from __future__ import annotations

from typing import Any

import pytest

from rediacc_ci.dev import land_queue as lq
from rediacc_ci.dev import worktree


@pytest.fixture
def queue(monkeypatch, tmp_path):
    """A fake queue: whether the drainer is alive, and the entries `enqueue` was asked for."""
    state: dict[str, Any] = {"alive": True, "calls": []}
    monkeypatch.setattr(lq, "common_dir", lambda _root: str(tmp_path))
    monkeypatch.setattr(lq, "_drainer_alive", lambda _common: state["alive"])

    def enqueue(_common, ids, me, then, **kw):
        state["calls"].append((list(ids), me, then, kw))
        return 41

    monkeypatch.setattr(lq, "enqueue", enqueue)
    return state


def test_a_landing_beside_a_live_drainer_is_queued_first(queue):
    assert worktree.queued_instead(["agent-x", "--all", "--me", "d778be9d"], root="/r") == 0
    assert queue["calls"] == [(["agent-x"], "d778be9d", None, {"keep": False, "priority": True})]


def test_control_no_drainer_lands_directly(queue):
    queue["alive"] = False
    assert worktree.queued_instead(["agent-x", "--all", "--me", "d778be9d"], root="/r") is None
    assert queue["calls"] == []


@pytest.mark.parametrize(
    "args",
    [
        ["agent-x", "--all", "--me", "d778be9d", "--direct"],
        ["agent-x", "--me", "d778be9d"],
        ["--queue", "agent-x", "--all", "--me", "d778be9d"],
        ["agent-x", "--batch", "--all", "--me", "d778be9d"],
        ["agent-x", "agent-y", "--all", "--me", "d778be9d"],
    ],
)
def test_control_other_land_forms_are_not_queued(queue, args):
    assert worktree.queued_instead(args, root="/r") is None
    assert queue["calls"] == []


def test_keep_rides_the_priority_entry(queue):
    assert worktree.queued_instead(["agent-x", "--all", "--me", "m", "--keep"], root="/r") == 0
    assert queue["calls"][0][3] == {"keep": True, "priority": True}


def test_a_priority_entry_starts_after_the_repairs_and_before_the_rest():
    entries = [
        {"n": 1, "state": "pending", "ids": ["a"]},
        {"n": 2, "state": "pending", "ids": ["b"], "retry": "conflict"},
        {"n": 3, "state": "pending", "ids": ["c"], "priority": True},
    ]
    assert [e["n"] for e in lq._start_order(entries, {})] == [3, 2, 1]


def test_control_cmd_land_itself_never_reaches_the_queue(monkeypatch):
    """The conversion lives in the typed verb only: a caller of `cmd_land` (a test in this checkout) never queues into the live queue (a first version queued a test's fake lease L1 as entry 2643 on 2026-12-19)."""

    def boom(_args, **_kw):
        raise AssertionError("cmd_land consulted the queue")

    monkeypatch.setattr(worktree, "queued_instead", boom)
    monkeypatch.setattr(worktree.worktree_lease, "cmd_land", lambda _args: 0)
    assert worktree.cmd_land(["agent-x", "--all", "--me", "m"]) == 0
    assert worktree.COMMANDS["land"] is worktree.cmd_land_cli
