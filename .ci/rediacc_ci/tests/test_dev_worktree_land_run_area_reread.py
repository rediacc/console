"""An open-area gate is read once per HEAD (landing throughput, 2026-12-21).

A gate the green marker holds open red is read by the batch's recheck before the picks (`_recheck_open_areas`, with the land lock held) and was read again by the cycle after them, because the cycle runs every open gate. `check:ci-account-server` (820 s, the slowest gate) ran up to three times a batch that way: the recheck (325 s, 2835.log), the cycle (2835.log:38, a 1135 s run of 19 gates) and a repair-candidate attempt. The cycle now leaves out an open gate the recheck read red at the pre-pick HEAD when no lease of the batch repairs its area or selects it: the batch still reads it as red and already open, no lease is blamed, and the green marker keeps the area held.
"""

from __future__ import annotations

from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.tests.test_dev_worktree_land_run import (
    FULL,
    NONE_BOX,
    _neutral_gates,
    _recorded_followups,
    _write,
    batch_lease,
    fake_gates,
    land_batch,
    marker_of,
    plant_marker,
    repo,
    sh,
)

# The fixtures this module borrows by name: pytest finds them in the module namespace.
BORROWED_FIXTURES = (repo, _neutral_gates, _recorded_followups)

OPEN = {"check:open": "family:open"}
RULES = [
    ("check:open", ["f2.txt"], ["f2.txt", "bad"]),
    ("check:ok", ["f1.txt"], False),
]
NOTE = "read red at %s by the recheck moments ago"


def _open_world(repo, tmp_path):
    """The tip holds the red state of f2.txt, so the recheck reads check:open red, and the marker holds its area open."""
    _write(repo, "f2.txt", "bad\n")
    sh(repo, "add", "--", "f2.txt")
    sh(repo, "commit", "-q", "-m", "feat: the red state", "--", "f2.txt")
    gates, runs = fake_gates(tmp_path, rules=RULES, per_path=False)
    plant_marker(repo, sha="", open_delta=OPEN)
    return gates, runs, sh(repo, "rev-parse", "HEAD")


def test_an_open_gate_the_recheck_read_red_is_not_run_again_in_the_cycle(repo, tmp_path):
    gates, runs, head = _open_world(repo, tmp_path)
    clear = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    held = batch_lease(repo, "l2", {"f2.txt": "y\n"})
    rc, lines = land_batch([clear[0], held[0]], gates=gates)
    # The stand-in runner has no pinned form, so the base of check:ok runs before the picks too (eager); only the reads of check:open matter here.
    assert [r for r in runs() if "check:open" in r] == [["check:open"]], runs()
    assert runs()[-1] == ["check:ok"], "the cycle runs what the lease selects only: %s" % runs()
    assert any((NOTE % head[:12]) in line and "check:open" in line for line in lines), lines
    assert any(line.startswith("deferred: lease l2") for line in lines), lines
    assert clear[1].ran == FULL, lines
    assert not any(line.startswith("red: lease") for line in lines), "nobody is blamed: %s" % lines
    assert rc == 1, "the deferred lease still fails the batch: %s" % lines
    marker = marker_of(repo)
    assert marker["open_delta"] == OPEN, "the area stays held"
    assert marker["sha"] == "", "the green marker does not advance over an open area"


def test_control_a_land_repair_batch_of_the_area_still_runs_the_gate(repo, tmp_path):
    """The batch carries the repair lease of family:open: the area limits nothing, the recheck is skipped and the cycle reads the gate, whose green closes the area."""
    gates, runs, _head = _open_world(repo, tmp_path)
    repair = batch_lease(repo, "l1", {"f2.txt": "good\n"}, NONE_BOX + "Land-Repair: family:open\n")
    rc, lines = land_batch([repair[0]], gates=gates)
    assert rc == 0, lines
    assert runs()[-1] == ["check:open"], "the cycle reads the gate the lease selects: %s" % runs()
    assert not any("by the recheck moments ago" in line for line in lines), lines
    assert marker_of(repo)["open_delta"] == {}, "the gate read green, so its area closed"


def test_control_a_repair_of_the_area_beside_other_leases_keeps_the_gate_in_the_cycle(
    repo, tmp_path
):
    gates, runs, _head = _open_world(repo, tmp_path)
    repair = batch_lease(repo, "l1", {"f2.txt": "good\n"}, NONE_BOX + "Land-Repair: family:open\n")
    clear = batch_lease(repo, "l2", {"f1.txt": "x\n"})
    rc, lines = land_batch([repair[0], clear[0]], gates=gates)
    assert rc == 0, lines
    assert sorted(runs()[-1]) == ["check:ok", "check:open"], runs()
    assert not any("by the recheck moments ago" in line for line in lines), lines


def test_control_an_open_gate_no_recheck_ran_for_is_still_read_by_the_cycle(repo, tmp_path):
    """No lease of the batch is held by the area, so no recheck runs and nothing read the gate before the picks: the cycle reads it."""
    gates, runs, _head = _open_world(repo, tmp_path)
    clear = batch_lease(repo, "l1", {"f1.txt": "x\n"})
    rc, lines = land_batch([clear[0]], gates=gates)
    assert rc == 0, lines
    assert runs()[-1] == ["check:ok", "check:open"], runs()
    assert not any("by the recheck moments ago" in line for line in lines), lines
    assert marker_of(repo)["open_delta"] == OPEN, "still red, still open"


def test_cycle_gates_keeps_a_gate_a_path_selects_even_when_the_recheck_read_it_red():
    said: list = []
    head = "a" * 40
    got = run._cycle_gates(
        ["check:ok", "check:open"], OPEN, OPEN, {"check:open": head}, head, said.append
    )
    assert got == ["check:ok", "check:open"], got
    assert said == [], said


def test_cycle_gates_runs_an_open_gate_the_recheck_read_at_another_head():
    said: list = []
    got = run._cycle_gates(
        ["check:ok"], OPEN, OPEN, {"check:open": "b" * 40}, "a" * 40, said.append
    )
    assert got == ["check:ok", "check:open"], got
    assert said == [], said


def test_cycle_gates_runs_an_open_gate_outside_the_limiting_areas():
    """A gate the batch's repair lease frees from the red limit is no longer in `limiting`, whatever the recheck read."""
    head = "a" * 40
    got = run._cycle_gates(["check:ok"], OPEN, {}, {"check:open": head}, head, lambda _l: None)
    assert got == ["check:ok", "check:open"], got


def test_cycle_gates_leaves_out_exactly_the_open_gate_the_recheck_read_red():
    said: list = []
    head = "a" * 40
    open_delta = {"check:open": "family:open", "check:other": "family:other"}
    got = run._cycle_gates(
        ["check:ok"], open_delta, open_delta, {"check:open": head}, head, said.append
    )
    assert got == ["check:ok", "check:other"], got
    assert len(said) == 1, said
    assert "check:open" in said[0], said
    assert "check:other" not in said[0], said
