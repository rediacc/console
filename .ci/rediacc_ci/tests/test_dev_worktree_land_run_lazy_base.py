"""QS1 of PLAN-land-queue-speed-2.md: the lazy base. Before the picks only the gates an uncommitted path of the checkout selects run; after the picks, the base is read only for the gates red there, in a copy pinned at the pre-pick commit, with the land lock held.

On 2026-12-19 the base took 341 minutes over 28 runs while most batches' gates were green after the picks. The pinned stand-in of `test_dev_worktree_land_run_base_clone` records each pinned call, so these tests count the base gates that ran and where.
"""

from __future__ import annotations

from rediacc_ci.tests.test_dev_worktree_land_run import (
    FULL,
    _neutral_gates,
    _recorded_followups,
    batch_lease,
    fake_gates,
    land_batch,
    repo,
    sh,
)
from rediacc_ci.tests.test_dev_worktree_land_run_base_clone import only_ids, pinned_gates

# The fixtures this module borrows by name: pytest finds them in the module namespace.
BORROWED_FIXTURES = (repo, _neutral_gates, _recorded_followups)


def _lazy(tmp_path, rules, *, unavailable=False):
    gates, runs = fake_gates(tmp_path, rules=rules, per_path=False)
    gates, calls = pinned_gates(tmp_path, gates, unavailable=unavailable)
    return gates._replace(lazy_base=True), runs, calls


def test_a_batch_green_after_the_picks_runs_no_base_gate(repo, tmp_path):
    """The eager base would run check:a over the pre-pick tree; lazily, a green cycle needs no base reading, so no pinned copy is made."""
    gates, runs, calls = _lazy(tmp_path, [("check:a", ["a.txt"], ["a.txt", "BAD"])])
    one = batch_lease(repo, "l1", {"a.txt": "fine\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert one[1].ran == FULL, lines
    assert calls() == [], calls()
    assert len(runs()) == 1, runs()
    assert any("base: lazy: 1 gate(s) are read after the picks" in line for line in lines), lines
    assert any(
        "none of the 1 gate(s) left for after the picks is new red" in line for line in lines
    )


def test_a_red_after_the_picks_that_was_red_before_is_read_at_the_pre_pick_commit_and_excused(
    repo, tmp_path
):
    gates, _runs, calls = _lazy(tmp_path, [("check:a", ["a.txt"], True)])
    head = sh(repo, "rev-parse", "HEAD")
    one = batch_lease(repo, "l1", {"a.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert one[1].ran == FULL, lines
    pinned = calls()
    assert len(pinned) == 1, pinned
    assert pinned[0]["sha"] == pinned[0]["head"] == head, pinned
    assert only_ids(pinned[0]) == ["check:a"], pinned
    assert any("1 red there too and read as known (check:a)" in line for line in lines), lines
    assert not any(line.startswith("red: lease") for line in lines), lines


def test_a_red_after_the_picks_that_was_green_before_stays_new(repo, tmp_path):
    """Control: the lazy reading excuses a red only when the pre-pick commit is red too."""
    gates, _runs, calls = _lazy(tmp_path, [("check:a", ["a.txt"], ["a.txt", "BAD"])])
    one = batch_lease(repo, "l1", {"a.txt": "BAD\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert len(calls()) == 1, calls()
    assert any(line.startswith("red: lease l1: new red: check:a") for line in lines), lines


def test_a_pinned_copy_that_cannot_be_set_up_reads_unjudged_never_the_checkout(repo, tmp_path):
    """Control: the checkout holds the picks after them, so a lazy read never falls back to it; the red reads UNJUDGED, not new and not known."""
    gates, runs, calls = _lazy(tmp_path, [("check:a", ["a.txt"], True)], unavailable=True)
    one = batch_lease(repo, "l1", {"a.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 1, lines
    assert any("could not be read" in line and "never read in its place" in line for line in lines)
    assert any(line.startswith("unjudged: lease l1") for line in lines), lines
    assert not any(line.startswith("red: lease l1") for line in lines), lines
    assert len(runs()) == 1, "only the cycle ran in the checkout: %s" % runs()
    assert calls() == [], "the unavailable stand-in exits before it logs: %s" % calls()
