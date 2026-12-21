"""A hand batch (`land --batch <ids>`) defers a lease with no record alone (land queue speed round 1).

Batch 2900 (2026-12-21) refused before its first pick with `✗ refused: no lease record agent-aedec30c08b300216`, so the other 7 leases landed nothing: `_batch_item_or_refused` re-raised for a lease with no record. Such a lease is now a `refused_lease`, moved to the checkout the rest of the batch lands into.
"""

from __future__ import annotations

import pathlib

from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.dev import worktree_lease as lease
from rediacc_ci.tests.test_dev_worktree_land_run import (
    FULL,
    _neutral_gates,
    _recorded_followups,
    batch_lease,
    fake_gates,
    land_batch,
    repo,
)

# The fixtures this module borrows by name: pytest finds them in the module namespace.
BORROWED_FIXTURES = (repo, _neutral_gates, _recorded_followups)


def test_a_lease_with_no_record_becomes_a_refused_lease(tmp_path):
    root = tmp_path / "main"
    (root / ".git" / lease.RECORD_DIR).mkdir(parents=True)
    item = lease._batch_item_or_refused(root, "gone-1", "me")
    assert item.plan.lease_id == "gone-1"
    assert "no lease record gone-1" in item.refused, item.refused
    assert str(root / ".git" / lease.RECORD_DIR / "gone-1.json") in item.refused


def test_a_hand_batch_defers_the_unrecorded_lease_and_lands_the_rest(repo, tmp_path):
    """The unrecorded lease names another checkout (the main one) than the batch's; being refused, it does not decide the batch's checkout."""
    gates, _runs = fake_gates(tmp_path)
    one, calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    gone = run.refused_lease(pathlib.Path("/elsewhere"), "gone-1", "no lease record gone-1")
    rc, lines = land_batch([gone, one], gates=gates)
    assert rc == 1, lines
    assert "deferred: lease gone-1: refused for landing: no lease record gone-1" in lines, lines
    assert (repo / "f1.txt").is_file()
    assert calls.ran == FULL, lines


def test_control_two_landable_leases_in_different_checkouts_still_refuse(repo, tmp_path):
    gates, _runs = fake_gates(tmp_path)
    one, _calls, _sha = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    other = one._replace(plan=one.plan._replace(live=pathlib.Path("/elsewhere"), lease_id="l2"))
    rc, lines = land_batch([one, other], gates=gates)
    assert rc == 1
    assert any(
        line.startswith("refused: the leases land into different checkouts") for line in lines
    ), lines
    assert not (repo / "f1.txt").exists()
