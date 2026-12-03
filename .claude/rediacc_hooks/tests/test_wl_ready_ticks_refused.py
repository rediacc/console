"""The Stop hook's `ready-ticks` count and `--apply-ticks` share one refusal predicate (Plan-Box: none -- stop-hook ready-ticks false positive, 2026-12-03).

The defect: `ready-ticks` named writer TICK rows as ready and ordered `--apply-ticks --write`, which refused every one because the box's newest investigation row records `partial` with owed ci or live. The check fired on every stop afterwards. `wl_planbox.readiness` now returns `owed` for such a row (`refused` stays for unresolved plans and commits), and the check counts only `ready` and `closed`. The cases read the count off the real Stop hook's output, never off a copy of its filter.
"""

from __future__ import annotations

from rediacc_hooks.tests import test_wl_apply_ticks_submodule as base
from rediacc_hooks.tests import wlfix

PB = base.PB
PR = base.PR
ME = wlfix.ME


def counted(wl):
    """Whether the real Stop hook names the queued rows as ready: its `READY TICKS` block, from a real run."""
    wl.say("done for now")
    wl.brief_now()
    return "READY TICKS" in wl.run().out


def investigate(wl, sig, verdict, owed=None):
    row = {"plan": "agent/plans/PLAN-fx.md", "sig": sig, "verdict": verdict, "note": "n"}
    if owed:
        row["owed"] = owed
    PR.append_investigation(wl.proj, row)


def test_a_row_apply_ticks_would_refuse_is_not_counted_ready(wl):
    sig = base.seed(wl)
    wl.git("branch", "-M", "main")
    lease, _landed = base.lease_then_land(wl, wl.git, wl.proj / "src" / "work.txt")
    row = base.queue(wl, sig, "a00000000000000d1", commits=lease[:10])
    investigate(wl, sig, "partial", owed="ci")
    verdict, detail, _ = PB.readiness(wl.proj, row)
    assert verdict == "owed", (verdict, detail)
    assert "partial" in detail, detail
    assert "owed ci" in detail, detail
    assert not counted(wl), "the Stop hook counts an owed row as ready"
    dry = wl.cli("--apply-ticks", ME)
    assert "REFUSED" in dry.out, dry.out
    assert "READY" not in dry.out, dry.out


def test_control_a_row_with_no_blocking_investigation_is_counted(wl):
    sig = base.seed(wl)
    wl.git("branch", "-M", "main")
    lease, _landed = base.lease_then_land(wl, wl.git, wl.proj / "src" / "work.txt")
    row = base.queue(wl, sig, "a00000000000000d2", commits=lease[:10])
    verdict, detail, _ = PB.readiness(wl.proj, row)
    assert verdict == "ready", (verdict, detail)
    assert counted(wl), (
        "CONTROL: the Stop hook does not count a ready row, so the case above proves nothing"
    )
