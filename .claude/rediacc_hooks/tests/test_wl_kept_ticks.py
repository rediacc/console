"""The Stop hook names the pending-tick rows a landing kept (worklist #a43284ad, Plan-Box: none -- follow-up of operator ruling ASKED:2026-12-09T14:34Z, #5fdb441a).

The gap: since commit 4060fe175c a landing's after-picks step (`worktree_land_run._apply_ticks`) keeps a refused row in the pending-tick queue (an investigation owed, or a row of no writer of the landing) and names it only in the landing log's `kept:` line. `ready-ticks` counts only `ready` and `closed` rows, so nothing told the lead. `ticks-kept` (wl_checks, wl_landqueue.kept_ticks, worklist_messages.V_TICKS_KEPT) names each such row once per context, again when its refusal changes. Every case reads the real Stop hook's output; the mutation case runs a copy of the hook with the block's `vadd` removed, which is the old code, and must see no block.
"""

from __future__ import annotations

from rediacc_hooks.tests import test_wl_apply_ticks_submodule as base
from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_cap_wait import mutated_hook

PB = base.PB
PR = base.PR
ME = wlfix.ME
NEEDLE = "KEPT TICKS"
AGENT = "a00000000000000k1"


def stop(wl):
    """One real stop's stdout."""
    wl.say("done for now")
    wl.brief_now()
    return wl.run().out


def investigate(wl, sig, verdict, owed=None):
    row = {"plan": "agent/plans/PLAN-fx.md", "sig": sig, "verdict": verdict, "note": "n"}
    if owed:
        row["owed"] = owed
    PR.append_investigation(wl.proj, row)


def owed_row(wl, owed="live"):
    """A landed writer row whose box's newest investigation records partial, owed `owed`: the standing refusal a landing keeps."""
    sig = base.seed(wl)
    wl.git("branch", "-M", "main")
    lease, _landed = base.lease_then_land(wl, wl.git, wl.proj / "src" / "work.txt")
    row = base.queue(wl, sig, AGENT, commits=lease[:10])
    investigate(wl, sig, "partial", owed=owed)
    assert PB.readiness(wl.proj, row)[0] == "owed", PB.readiness(wl.proj, row)
    return sig, row


def test_a_kept_row_blocks_once_naming_box_writer_reason_and_the_command(wl):
    sig, _row = owed_row(wl)
    out = stop(wl)
    assert NEEDLE in out, out
    assert "PLAN-fx.md#%s done" % sig in out, out
    assert "agent %s" % AGENT[-12:] in out, out
    assert "owed live" in out, out
    assert "--plan-investigate %s" % ME[:8] in out, out
    assert "--apply-ticks %s --write" % ME[:8] in out, out
    assert out.count(NEEDLE) == 1, out


def test_mutation_without_the_block_a_kept_row_is_silent(wl):
    """RED: the hook as it stood before this check (its `vadd` gone) says nothing of a kept row."""
    owed_row(wl)
    mutated_hook(wl, "wl_checks.py", "if _kept_new:\n", "if _kept_new and False:\n")
    out = stop(wl)
    assert NEEDLE not in out, out


def test_a_refused_row_of_an_unknown_commit_is_named_too(wl):
    sig = base.seed(wl)
    rows = PB.parse_tick(
        "FLOOR verify-changed rc=0\nRED-FIRST none -- fixture\nTICK PLAN-fx.md#%s done commits=deadbeefcafe landed=all owed=-\n  close: x\n"
        % sig
    )
    assert PB.queue_ticks(wl.proj, ME, AGENT, rows, "2026-01-01T00:00:00Z")
    out = stop(wl)
    assert NEEDLE in out, out
    assert "no repository here knows commit deadbeefcafe" in out, out
    assert "queued " in out, out
    assert " min ago" in out, out


def test_control_no_pending_rows_no_block(wl):
    base.seed(wl)
    assert NEEDLE not in stop(wl)


def test_control_a_row_whose_box_was_ticked_is_not_kept(wl):
    _sig, _row = owed_row(wl)
    plan = wl.proj / "agent" / "plans" / "PLAN-fx.md"
    plan.write_text(plan.read_text(encoding="utf-8").replace("- [ ] O1", "- [x] O1"), "utf-8")
    assert NEEDLE not in stop(wl)


def test_control_a_retired_row_is_not_kept(wl):
    _sig, row = owed_row(wl)
    PB.mark_applied(wl.proj, ME, row["key"], "closed", "x")
    assert NEEDLE not in stop(wl)


def test_a_second_stop_with_the_same_row_does_not_repeat_and_a_changed_row_is_named_again(wl):
    sig, _row = owed_row(wl)
    assert NEEDLE in stop(wl)
    again = stop(wl)
    assert NEEDLE not in again, again
    investigate(wl, sig, "partial", owed="ci")
    changed = stop(wl)
    assert NEEDLE in changed, changed
    assert "owed ci" in changed, changed
