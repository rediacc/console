"""The background wait (wl_roster.background_wait): a pure wait on the session's own live background work, with nothing startable, stands the work orders down.

Why (operator, 2026-12-11): during a 90-minute direct repair landing the Stop hook blocked about 15 stops in a row on work orders the landing itself would resolve, while the pure wait only ever added a check-in.
"""

from __future__ import annotations

import importlib.util

from rediacc_hooks import syspath
from rediacc_hooks.tests import wlfix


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


ROSTER = {"blind": False, "queue_start": None, "queued": 0, "queue_conc_held": []}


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
