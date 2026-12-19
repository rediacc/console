"""QS1 of PLAN-land-queue-speed-2.md: the lazy base. Before the picks only the gates an uncommitted path of the checkout selects run; after the picks, the base is read only for the gates red there, in a copy pinned at the pre-pick commit, with the land lock held.

On 2026-12-19 the base took 341 minutes over 28 runs while most batches' gates were green after the picks. The pinned stand-in of `test_dev_worktree_land_run_base_clone` records each pinned call, so these tests count the base gates that ran and where.
"""

from __future__ import annotations

from rediacc_ci.dev import land_delta
from rediacc_ci.dev import worktree_land_run as run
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


def _lazy(tmp_path, rules, *, unavailable=False, **options):
    gates, runs = fake_gates(tmp_path, rules=rules, per_path=False, **options)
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


def test_the_lazy_read_runs_under_the_land_lock(repo, tmp_path):
    """Review a5baa348.1, rule 3: the pinned read after the picks runs with the land lock held, as the cycle does."""
    lock = run.land_lock_path(repo)
    gates, runs, calls = _lazy(tmp_path, [("check:a", ["a.txt"], True)], lock=str(lock))
    one = batch_lease(repo, "l1", {"a.txt": "x\n"})
    rc, lines = land_batch([one[0]], gates=gates)
    assert rc == 0, lines
    assert len(calls()) == 1, calls()
    held = [row["lock"] for row in runs.rows() if row["mode"] == "run"]
    assert held == [True, True], "the cycle and the lazy read both hold the lock: %s" % held


class _StubGates:
    """A runner whose one pinned run returns `done`."""

    def __init__(self, done):
        self.done = done
        self.base_runs = 0
        self.asked: list = []

    def run_only(self, ids, at="", fallback=True):
        self.asked.append((list(ids), at, fallback))
        return self.done


def _read(at="a" * 40):
    return run.BaseRead(land_delta.Base(), set(), lazy=frozenset({"check:a", "check:b"}), at=at)


def test_a_finished_lazy_read_keeps_its_readings_and_an_unfinished_one_keeps_none():
    """Review a5baa348.1, rule 2: a finished lazy run's statuses are kept for the marker at the pre-pick HEAD; one that did not finish judges this batch with what settled and keeps nothing."""
    cycle = land_delta.Cycle(new_red=("check:a", "check:b"))
    finished = run.GateRun({"check:a": "fail", "check:b": "ok"}, {}, 1, True, pinned="a" * 40)
    gates = _StubGates(finished)
    judged, base, kept, unread = run._lazy_base(gates, _read(), cycle, land_delta.Base(), print)
    assert gates.asked == [(["check:a", "check:b"], "a" * 40, False)]
    assert judged.known_red == ("check:a",)
    assert judged.new_red == ("check:b",)
    assert kept == {"check:a": "fail", "check:b": "ok"}
    assert unread == []
    assert base.known == {"check:a": "fail", "check:b": "ok"}

    cut = run.GateRun({"check:a": "fail"}, {}, 137, False, why="was killed", pinned="a" * 40)
    judged, _base, kept, unread = run._lazy_base(
        _StubGates(cut), _read(), cycle, land_delta.Base(), print
    )
    assert judged.known_red == ("check:a",), "what settled still judges this batch"
    assert kept == {}, "a run that did not finish keeps nothing for the next batch"
    assert unread == ["check:b"]
