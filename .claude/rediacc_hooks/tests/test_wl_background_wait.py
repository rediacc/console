"""The background wait (wl_roster.background_wait): a pure wait on the session's own live background work, with nothing startable, stands the work orders down.

Why (operator, 2026-12-11): during a 90-minute direct repair landing the Stop hook blocked about 15 stops in a row on work orders the landing itself would resolve, while the pure wait only ever added a check-in.
"""

from __future__ import annotations

import contextlib
import importlib.util
import json
import os
import re
import types
from typing import Any
from unittest import mock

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


CK = wlfix.import_wl("wl_checks")
STD = wlfix.import_wl("wl_standdown")
LQ = wlfix.import_wl("wl_landqueue")
WT = wlfix.import_wl("wl_worktrees")
BA = wlfix.import_wl("wl_boxaudit")
LV = wlfix.import_wl("wl_liveness")
RO = wlfix.import_wl("wl_roster")
CO = wlfix.import_wl("wl_core")
MS = wlfix.import_wl("worklist_messages")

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
DROP_KEEP = 'if background_wait and (key == "bg-report" or wl_floor.floored(key, compaction_due)):'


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


# ---- the live shape of 2026-12-11T09:05Z (session d778be9d) ----------------------------------
# The real stop: two running writer subagents and the wake timer, no open item, roster not blind with nothing queued and no harness task, so background_wait was True and the state doc stamped `concwait.at` at that very stop. Two things still blocked or parked wrongly, read from the stop's own record: `worktree-unlanded` (the area-deferred form, kept by WORKTREE_KEEPS under every profile) blocked, and the FLOOR keys below sat in the stamp's `dropped` list.
LIVE_DROPPED = (
    "cl-shape:fork-upgrades",
    "cl-shape:settings-ui",
    "cl-shape:small-model-ai",
    "cl-shape:ui-refresh",
    "lessons-weekly",
    "no-remaining",
    "ready-unstaffed",
    "wl-stale",
    "writers-now-due",
)
LIVE_FLOOR = (
    "cl-shape:fork-upgrades",
    "cl-shape:settings-ui",
    "cl-shape:small-model-ai",
    "cl-shape:ui-refresh",
    "ready-unstaffed",
)
LIVE_AREAS = [
    ("d778be9d-1015", "plan:PLAN-settings-ui-gates.md", "check:ci-label-refs"),
    ("d778be9d-979", "plan:PLAN-settings-ui-gates.md", "check:ci-label-refs"),
]


def test_live_the_background_wait_keeps_the_floor_and_parks_the_work_orders():
    kept = {k for k in LIVE_DROPPED if CK.wait_keeps(STD.CONC_WAIT, k, False, False, True)}
    assert kept == set(LIVE_FLOOR)
    assert CK.wait_keeps(STD.CONC_WAIT, "bg-report", False, False, True)


def test_live_control_the_concurrency_wait_keeps_its_own_profile():
    # The concurrency wait is unchanged: its keep-list is wl_standdown's, and the FLOOR keys it parks stay parked.
    for key in LIVE_DROPPED:
        assert CK.wait_keeps(STD.CONC_WAIT, key, False, False, False) == CK.stand_down_keeps(
            STD.CONC_WAIT, key, False, False
        )
    assert not CK.wait_keeps(STD.CONC_WAIT, "ready-unstaffed", False, False, False)


def test_the_concurrency_wait_keeps_ready_unstaffed_while_a_live_target_is_owed():
    """Operator order ASKED:2026-12-17T13:26Z: a lead whose items are all leased or queued still staffs a live target whose startable boxes (its hand drills among them) have no runner, so the concurrency wait keeps `ready-unstaffed` while its order names a target. Red when `wait_keeps` ignores `targets_owed`."""
    assert CK.wait_keeps(STD.CONC_WAIT, "ready-unstaffed", False, False, False, True)


def test_control_targets_owed_keeps_only_ready_unstaffed_and_only_in_the_concurrency_wait():
    # Control: an owed target widens nothing else, and the landing tree, which starts nothing, still parks the order.
    assert not CK.wait_keeps(STD.CONC_WAIT, "writers-now-due", False, False, False, True)
    assert CK.wait_keeps(
        STD.LANDING_TREE, "ready-unstaffed", False, False, False, True
    ) == CK.stand_down_keeps(STD.LANDING_TREE, "ready-unstaffed", False, False)
    assert not CK.wait_keeps(STD.LANDING_TREE, "ready-unstaffed", False, False, False, True)


class _Queue:
    def common_dir(self, _root):
        return "/nonexistent-common"


def _drive_worktree_check(background_wait, *, areas=LIVE_AREAS, unlanded=None):
    """`worktree_check` over the live survey: the leases the land queue deferred behind an open area (or `unlanded` finished leases nothing attends to). Returns (blocked keys, queued notes)."""

    rows = [{"id": a[0]} for a in areas] + list(unlanded or [])
    got = {"unlanded": rows, "cache": {}, "doubts": []}
    blocks, notes = [], []

    def stub(value):
        return lambda *_a, **_k: value

    def queue(_wl, _sid, _state, _key, text, _prio, **_kw):
        notes.append(text)

    patches = [
        mock.patch.object(WT, "survey", stub(got)),
        mock.patch.object(WT, "report_lines", stub("")),
        mock.patch.object(WT, "armed_lines", stub("")),
        mock.patch.object(WT, "unlanded_lines", stub("rows")),
        mock.patch.object(WT, "live_work", stub(None)),
        mock.patch.object(WT, "attach_bindings", stub(None)),
        mock.patch.object(BA, "bindings", stub({})),
        mock.patch.object(LQ, "_land_queue", stub(_Queue())),
        mock.patch.object(LQ, "covered", stub({})),
        mock.patch.object(LQ, "area_deferred", stub(list(areas))),
        mock.patch.object(LQ, "check_hand", stub([])),
        mock.patch.object(LQ, "check_at", stub([])),
        mock.patch.object(LQ, "check_dirt", stub([])),
        mock.patch.object(LQ, "check_dirt_advice", stub([])),
        mock.patch.object(LQ, "check_staged", stub([])),
        mock.patch.object(LQ, "staged_report", stub("")),
        mock.patch.object(CK, "vm_check_running", stub(False)),
        mock.patch.object(CK, "land_running", stub(False)),
        mock.patch.object(CK, "release_local_running", stub(False)),
        mock.patch.object(CK, "drill_running", stub(False)),
        mock.patch.object(CK, "staged_index_paths", stub([])),
        mock.patch.object(CK, "dirty_overlap", stub([])),
        mock.patch.object(CK, "green_receipt_on_unpushed_head", stub(False)),
        mock.patch.object(CK, "land_batch_due", stub((True, "due"))),
        mock.patch.object(CK, "outq_add", queue),
    ]
    with contextlib.ExitStack() as stack:
        for patch in patches:
            stack.enter_context(patch)
        CK.worktree_check(
            None,
            "d778be9d-a8e6",
            {},
            types.SimpleNamespace(items=[]),
            None,
            {"cwd": os.getcwd()},
            lambda key, *_a, **_k: blocks.append(key),
            armed={},
            background_wait=background_wait,
        )
    return blocks, notes


def test_live_an_area_deferred_lease_is_reported_not_ordered_in_the_background_wait():
    blocks, notes = _drive_worktree_check(True)
    assert blocks == []
    text = "\n".join(notes)
    assert "d778be9d-1015" in text
    assert "d778be9d-979" in text
    assert MS.N_WORKTREE_AREA_WAIT.split(":")[0] in text


def test_live_control_outside_the_wait_the_area_deferred_lease_blocks():
    blocks, _notes = _drive_worktree_check(False)
    assert blocks == ["worktree-unlanded"]


def test_live_control_a_finished_lease_nothing_attends_still_blocks_in_the_wait():
    # A lost commit is not a landing in progress: the batch-due form keeps blocking in the background wait.
    blocks, _notes = _drive_worktree_check(True, areas=[], unlanded=[{"id": "d778be9d-2000"}])
    assert blocks == ["worktree-unlanded"]


def test_the_stop_path_passes_the_wait_and_names_a_predicate_failure():
    src = (wlfix.STOP_DIR / "wl_checks.py").read_text(encoding="utf-8")
    assert 'background_wait=bool(ns.get("_in_bg_wait"))' in src
    assert 'note_read_failure("bg-wait", exc)' in src
    flat = " ".join(src.split())
    assert (
        'wait_keeps( _profile, v[0], v[1], _compaction_due, _in_bg_wait, ns.get("_ru_targets_owed", False), )'
        in flat
    )
    assert 'ns["_ru_targets_owed"] = bool(_ru["targets"])' in src


# ---- a crash in a wait decision is named, never read as "not waiting" ------------------------
# The decisions that put a stop into a wait or a stand-down used to run under contextlib.suppress(Exception), so a raise read as "no roster" or "not waiting" in silence. Each is a named read failure now, which the stop reports in its check-read-failed advisory.


class _PlantedError(RuntimeError):
    pass


def _boom(*_a, **_k):
    raise _PlantedError("planted")


def _bg_wait_ns(live_bg, roster):
    return {
        "_live_worker_ids": set(),
        "_roster": roster,
        "deferred_recs": [],
        "event": {"cwd": "/nonexistent", "transcript_path": ""},
        "fold": types.SimpleNamespace(items=[]),
        "in_flight_recs": [],
        "live_bg": live_bg,
        "open_items": [],
        "root": "/nonexistent",
        "session_id": "d778be9d-a8e6",
        # An expired check-in clock, so the all-live predicate runs.
        "state_doc": {"bgwait": {"at": "2026-01-01T00:00:00Z"}},
        "tasks": [],
        "worklist": "/nonexistent/worklist.md",
    }


def _run_bg_wait(patches):

    live_bg = [
        {"id": "ad77547b174c1aef9", "type": "subagent", "status": "running"},
        {"id": "mate1", "type": "teammate", "status": "running"},
    ]
    ns = _bg_wait_ns(live_bg, dict(ROSTER, verified=[]))
    base = {
        (CO, "actionable_tasks"): lambda *_a, **_k: [],
        (LV, "bg_output_facts"): lambda *_a, **_k: [],
        (LV, "verify_background"): lambda *_a, **_k: {},
        (LV, "live_teammate_transcripts"): lambda *_a, **_k: [],
        (LV, "all_waits_live"): lambda *_a, **_k: True,
        (RO, "concurrency_wait"): lambda *_a, **_k: False,
        (RO, "background_wait"): lambda *_a, **_k: True,
        (CK, "stuck_rounds"): lambda *_a, **_k: (0, False, ""),
    }
    for (tag, name), fn in patches.items():
        base[(MODS[tag], name)] = fn
    saved = dict(CK.READ_FAILURES)
    CK.READ_FAILURES.clear()
    try:
        with contextlib.ExitStack() as stack:
            for (mod, name), fn in base.items():
                stack.enter_context(mock.patch.object(mod, name, fn))
            CK._stop_bg_wait(ns)
        return dict(CK.READ_FAILURES), ns
    finally:
        CK.READ_FAILURES.clear()
        CK.READ_FAILURES.update(saved)


MODS = {"liveness": LV, "roster": RO, "core": CO, "checks": CK}


def test_named_control_no_raise_records_no_wait_failure():
    failures, ns = _run_bg_wait({})
    assert not {"bg-wait", "conc-wait", "bg-all-waits-live", "bg-teammate-transcripts"} & set(
        failures
    )
    assert ns["_in_bg_wait"] is True


def test_named_a_raise_in_the_background_wait_predicate():
    failures, ns = _run_bg_wait({("roster", "background_wait"): _boom})
    assert "planted" in failures.get("bg-wait", "")
    assert ns["_in_bg_wait"] is False


def test_named_a_raise_in_the_concurrency_wait_predicate():
    failures, _ns = _run_bg_wait({("roster", "concurrency_wait"): _boom})
    assert "planted" in failures.get("conc-wait", "")


def test_named_a_raise_in_the_all_live_predicate():
    failures, _ns = _run_bg_wait({("liveness", "all_waits_live"): _boom})
    assert "planted" in failures.get("bg-all-waits-live", "")


def test_named_a_raise_in_the_teammate_transcript_read():
    failures, _ns = _run_bg_wait({("liveness", "live_teammate_transcripts"): _boom})
    assert "planted" in failures.get("bg-teammate-transcripts", "")


def test_named_the_setup_reads_name_their_failures():
    # The roster and the auto-lease meta read sit in the setup segment, which needs a whole stop to run; the source pins each to its named failure, and no suppress is left around either call.

    src = (wlfix.STOP_DIR / "wl_checks.py").read_text(encoding="utf-8")
    assert re.search(r"try:\n\s+_roster = wl_roster\.roster\(", src)
    assert 'note_read_failure("roster", exc)' in src
    assert re.search(r"try:\n\s+_metas = wl_roster\.load_metas\(", src)
    assert 'note_read_failure("auto-lease-metas", exc)' in src
    for call in (
        "_roster = wl_roster.roster(",
        "_metas = wl_roster.load_metas(",
        "_all_live = wl_liveness.all_waits_live(",
        "_conc_tasks = (",
    ):
        assert not re.search(r"contextlib\.suppress\(Exception\):\n\s+" + re.escape(call), src), (
            call
        )


def test_the_allow_line_names_every_floor_class_the_wait_keeps():
    # Review d2b18fca.1: the line listed ready work, a dead writer, a red build and the wake timer, and left out the unshaped-cluster keys (cl-shape) that wait_keeps keeps.
    assert all(CK.wait_keeps(STD.CONC_WAIT, k, False, False, True) for k in LIVE_FLOOR)
    assert "unshaped cluster" in MS.N_BG_WAIT
    assert "Every FLOOR check still blocks" in MS.N_BG_WAIT
