"""Refuse a `Yield` (the in-turn wait for background work) while this session owes staffing: ready work with no writer or runner and no hold, or a due /writers-now round.

WHY (operator order 2026-12-06). The Stop hook is the only BLOCKING home of `ready-unstaffed` (a FLOOR check) and `writers-now-due`, and it runs only when a turn ends. A lead in away mode stayed inside ONE turn for about nine hours: Bash work, then `Yield`, woken by the wake timer and re-armed every 30 minutes. The Stop hook never ran, nothing blocked, 90 boxes landed without a tick, and the Promoted queue moved from 2173 to 2175 open boxes overnight. A wait is exactly the moment ready work should be staffed instead, so the wait itself is where the order is enforced.

WHAT IS READ. `wl_wake.staffing_owed`, the one reader the wake timer's arm uses too, over the same `wl_writersnow` capacity model and messages the Stop hook prints; the refusal text is `wl_wake.owed_text`, the same order and the same exits. A pause (effort `off` with a `pause:` note) and the landing tree stand it down, as they stand the Stop hook down.

A SUB-AGENT'S WAIT PASSES. Staffing is the lead session's duty: a background writer waiting on its own test run owes none of it, and refusing it with "WRITERS-NOW DUE" stalled a writer on 2026-12-06. The payload carries `agent_id` only on a sub-agent's tool call, never on a main-loop one (the same test `block_commit_on_main` uses, measured 2026-08-09), so a payload carrying it passes before the staffing read.

THE ESCAPE IS RECORDED, NEVER SILENT. `wl_wake.py <me> --owed-ok '<reason>'` adds and ticks a worklist item carrying the reason, and admits a Yield for `wl_wake.OWED_OK_MIN` minutes.

FAILS OPEN, LOUDLY. A reader that cannot be imported, or a read that fails, lets the wait through and names the failure on stderr: a wait refused over this guard's own breakage would trade the feature's failure for a worse one.
"""

from rediacc_hooks import hookio, syspath
from rediacc_hooks.guards import tables

__getattr__ = tables("block_idle_with_ready_work", "EDGE_CASES", "ENVS", "FIXTURES")

CHAIN = "pre-yield"
OWN_SUITE = True
ORDER = 3
# The staffing read walks the survey, the Promoted plans, the roster and the lease trees: 10 to 15 s measured on 2026-12-06 against the live queue (720 open boxes), above the dispatcher's default 20 s budget only under load.
TIMEOUT_S = 45.0

# The order test. With it forced off every wait passes over ready work.
DEFECT = ('if not owed.get("order"):', "if True:")

MESSAGE = (
    "BLOCKED: this wait would hold session %s's ready work unstaffed until something reports.\n"
    "The Stop hook enforces this only when a turn ends; a wait inside the turn is where it\n"
    "is owed instead.\n"
    "\n"
    "%s\n"
)


def run(ev):
    if ev.field("agent_id"):
        return hookio.ALLOW
    session = ev.field("session_id")
    if len(session) < 8:
        return hookio.ALLOW
    me = session[:8]
    try:
        syspath.on_sys_path(syspath.STOP_DIR)
        import wl_wake
    except Exception as exc:
        ev.warn(
            "block_idle_with_ready_work: the staffing reader did not import (%s); the wait passes unexamined"
            % exc
        )
        return hookio.ALLOW
    try:
        owed = wl_wake.staffing_owed(me, session=session)
    except Exception as exc:
        ev.warn(
            "block_idle_with_ready_work: the staffing read failed (%s: %s); the wait passes unexamined"
            % (type(exc).__name__, exc)
        )
        return hookio.ALLOW
    if owed.get("notes"):
        ev.warn_raw(wl_wake.notes_text(owed))
    if not owed.get("order"):
        return hookio.ALLOW
    reason = wl_wake.owed_ok_live(me)
    if reason:
        ev.warn(
            "block_idle_with_ready_work: staffing is owed, and the wait passes on the recorded --owed-ok: %s"
            % reason
        )
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % (me, wl_wake.owed_text(me, owed)))
    return hookio.DENY
