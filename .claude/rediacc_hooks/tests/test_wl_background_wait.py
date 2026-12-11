"""The background wait (wl_roster.background_wait): a pure wait on the session's own live background work, with nothing startable, stands the work orders down.

Why (operator, 2026-12-11): during a 90-minute direct repair landing the Stop hook blocked about 15 stops in a row on work orders the landing itself would resolve, while the pure wait only ever added a check-in.
"""

from __future__ import annotations

import importlib.util
import json
from typing import Any

from rediacc_hooks import syspath
from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_background_waits import (
    BW1,
    SAID_163,
    bgout,
    seed_bgwait,
    stream,
)
from rediacc_hooks.tests.test_wl_cap_wait import mutated_hook
from rediacc_hooks.tests.test_wl_judge_fixset_scope import capturing_judge
from rediacc_hooks.tests.test_wl_roster import subagents_dir
from rediacc_hooks.tests.test_wl_writersnow import plant_promoted


def load_roster():
    """wl_roster loaded from the real stop directory."""
    stop_dir = wlfix.STOP_DIR
    spec = importlib.util.spec_from_file_location("_wl_roster_bgwait", stop_dir / "wl_roster.py")
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    syspath.on_sys_path(stop_dir)
    spec.loader.exec_module(mod)
    return mod


ROSTER: dict[str, Any] = {"blind": False, "queue_start": None, "queued": 0, "queue_conc_held": []}


def test_a_pure_wait_with_nothing_startable_stands_down():
    assert load_roster().background_wait(ROSTER, True, []) is True


def test_control_no_pure_wait_keeps_the_battery():
    # An open item, an expired deferral or only the wake timer running: the hook never declared a pure wait.
    assert load_roster().background_wait(ROSTER, False, []) is False


def test_control_a_task_the_session_could_do_keeps_the_battery():
    assert load_roster().background_wait(ROSTER, True, [{"id": "7", "subject": "x"}]) is False


def test_control_a_queue_item_ready_to_start_keeps_the_battery():
    assert load_roster().background_wait(dict(ROSTER, queue_start="abcd1234"), True, []) is False


def test_control_queued_items_belong_to_the_concurrency_wait():
    # A held queue is the concurrency wait's case; the background wait must not mask its mutation test (test_wl_cap_wait m6).
    held = dict(ROSTER, queued=2, queue_conc_held=[("f2000000", "PLAN-e.md")])
    assert load_roster().background_wait(held, True, []) is False


def test_control_a_blind_or_missing_roster_keeps_the_battery():
    mod = load_roster()
    assert mod.background_wait(dict(ROSTER, blind=True), True, []) is False
    assert mod.background_wait(None, True, []) is False


def test_the_stop_path_wires_it_into_the_stand_down_profile():
    # The predicate alone stands nothing down: wl_checks must fold it into the flag profile_for reads.
    src = (wlfix.STOP_DIR / "wl_checks.py").read_text(encoding="utf-8")
    assert "wl_roster.background_wait(_roster, _in_pure_wait, _bg_actionable)" in src
    assert "_in_conc_wait = _in_bg_wait" in src
    assert "M.N_BG_WAIT" in src


# ---- the real stop path: a pure wait on a live background job, with a work order (writers-now-due) that would block ----

CONTINUE = {"verdict": "continue", "reason": "do the next action", "next_action": "sweep the class"}
DROP_FOLD = "        _in_conc_wait = _in_bg_wait\n"
DROP_JUDGE_SPLIT = "    _in_standdown = _in_conc_wait and not _in_bg_wait\n"
DROP_KEEP = 'if _in_bg_wait and v[0] == "bg-report":'


def pure_wait(fix) -> None:
    """One live background shell with a stream, one in_progress task, no open item, a non-blind roster (the subagents directory exists), and a Promoted plan with an open box and no /writers-now round: writers-now-due would block an ordinary stop."""
    fix.env["CLAUDE_CONFIG_DIR"] = str(fix.base / "claude")
    fix.brief_now()
    fix.hand_now()
    bgout(fix)
    stream(fix, "bw1")
    fix.bg = json.dumps(BW1)
    fix.task(7, "in_progress", "waiting on the nightly")
    subagents_dir(fix).mkdir(parents=True, exist_ok=True)
    plant_promoted(fix)
    fix.say(SAID_163)


def test_a_pure_wait_stops_blocking_on_work_orders_and_says_so(wl):
    pure_wait(wl)
    got = wl.run()
    assert got.rc == 0, got.err[:300]
    assert "BACKGROUND WAIT" in got.out, got.out[:900]
    assert "work-order check(s) stood down" in got.out, got.out[:900]
    assert '"decision": "block"' not in got.out, got.out[:900]
    assert "WRITERS-NOW DUE" not in got.out, got.out[:900]


def test_control_an_open_item_keeps_the_work_orders_blocking(wl):
    pure_wait(wl)
    wl.add_item("- [ ] (deadbeef) a plain open item the lead could do now")
    got = wl.run()
    assert '"decision": "block"' in got.out, got.out[:900]
    assert "WRITERS-NOW DUE" in got.out, got.out[:1500]
    assert "BACKGROUND WAIT" not in got.out, got.out[:900]


def test_m1_without_the_fold_into_the_conc_wait_flag_the_work_order_blocks(wl):
    pure_wait(wl)
    mutated_hook(wl, "wl_checks.py", DROP_FOLD, "        pass\n")
    got = wl.run()
    assert "BACKGROUND WAIT" not in got.out, "m1: the stand-down does not depend on the fold"
    assert '"decision": "block"' in got.out, got.out[:900]
    assert "WRITERS-NOW DUE" in got.out, got.out[:1500]


def test_the_judge_is_still_consulted_on_a_background_wait_stop(wl):
    pure_wait(wl)
    capturing_judge(wl, CONTINUE)
    got = wl.runj()
    assert (wl.base / "prompt.txt").exists(), "the judge was skipped on a background wait"
    assert "judge says continue (1 in a row)" in got.out, got.out[:900]
    assert "next action: sweep the class" in got.out, got.out[:900]
    assert got.decision == "block", wl.why("judge", "block", got, "stop-gate judge")


def test_m2_with_the_wait_treated_as_a_standdown_the_judge_is_skipped(wl):
    pure_wait(wl)
    capturing_judge(wl, CONTINUE)
    mutated_hook(wl, "wl_checks.py", DROP_JUDGE_SPLIT, "    _in_standdown = _in_conc_wait\n")
    got = wl.runj()
    assert not (wl.base / "prompt.txt").exists(), "m2: the judge ran in spite of the mutation"
    assert "BACKGROUND WAIT" in got.out, got.out[:900]


def due_checkin(wl):
    """First sight seeds the wait clock silently; backdate it and drive the stop the check-in is owed on."""
    pure_wait(wl)
    seed = wl.run()
    assert seed.rc == 0, seed.err[:300]
    seed_bgwait(wl)
    wl.newturn()
    wl.say(SAID_163)
    return wl.run()


def test_a_due_check_in_still_fires_under_the_background_wait(wl):
    got = due_checkin(wl)
    assert "PURE BACKGROUND WAIT" in got.out, got.out[:1200]
    assert '"decision": "block"' in got.out, got.out[:900]
    assert "bw1 (long CI watch)" in got.out, got.out[:1200]
    # The same stop stood the other work orders down: only the check-in blocks.
    assert "WRITERS-NOW DUE" not in got.out, got.out[:1500]


def test_m3_without_the_bg_report_keep_the_check_in_is_dropped(wl):
    pure_wait(wl)
    seed = wl.run()
    assert seed.rc == 0, seed.err[:300]
    seed_bgwait(wl)
    wl.newturn()
    wl.say(SAID_163)
    control = wl.run()
    assert "PURE BACKGROUND WAIT" in control.out, "m3 control: the unmutated stop owes the check-in"
    seed_bgwait(wl)
    wl.newturn()
    wl.say(SAID_163)
    mutated_hook(wl, "wl_checks.py", DROP_KEEP, "if False:")
    got = wl.run()
    assert "PURE BACKGROUND WAIT" not in got.out, (
        "m3: the check-in does not depend on the bg-report keep rule: %s" % got.out[:600]
    )
