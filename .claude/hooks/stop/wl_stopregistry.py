"""The Stop battery's registry and clock (agent/plans/PLAN-tooling-speed.md D4, box SP3).

WHY. run_stop is one function of about 3,800 lines and nothing measured where its 15-40 s per stop went (plan Context 1 and 7). This module names every segment of that battery once, in order, with its tier, and times each one with `time.monotonic`; a blocked stop's blocklog row carries the durations (`wl_checks.blocklog`), so the retro and the profiler read which segment is slow from data instead of guessing.

A SEGMENT, NOT A FUNCTION. Each entry is one `R.begin("<key>")` mark in run_stop: the segment runs from its mark to the next one. The sections stay inline because they share run_stop's locals (the fold, the roster, `vadd`, the CI state) and because the suite's mutation fixtures match wl_checks.py text at its current indentation; lifting them into functions is a separate change. What this module guarantees is the inventory: test_wl_stop_speed_registry.py asserts that the marks in run_stop and REGISTRY name the same keys in the same order, that each tier agrees with the `vadd` calls inside its segment, and that every segment a fixture stop reaches writes a duration.

TIERS:
    setup     bookkeeping before any check speaks (the fold, the ladder, the store status, the guide)
    always    a segment holding at least one ALWAYS-tier `vadd` (never rotated away by the cadence)
    rotating  a segment whose `vadd` calls are all rotating
    advisory  a segment that only queues advisories (`outq_add`), never a violation
    verdict   the effort level, parks, stand-downs, the cadence gate and the judge, after every check has had its say

The floor set is wl_floor's and is not restated here; the effort table's one-row-per-key rule (`check_plan_record --effort-table`) reads violation keys, which are a different namespace from these segment keys.
"""

import contextlib
import functools
import signal
import threading
import time
from typing import NamedTuple

TIERS = ("setup", "always", "rotating", "advisory", "verdict")


class Segment(NamedTuple):
    key: str
    tier: str


# In run_stop order. `setup` is opened by R.start at the top of run_stop; every other key by its R.begin mark.
REGISTRY = (
    Segment("setup", "setup"),
    Segment("reggate-detect", "setup"),
    Segment("gather", "setup"),
    Segment("bg-wait", "setup"),
    Segment("ladder-bookkeeping", "setup"),
    Segment("store-status", "setup"),
    Segment("guide", "setup"),
    Segment("roster", "always"),
    Segment("wake-timer", "always"),
    Segment("idle-stall", "always"),
    Segment("pending-ask", "always"),
    Segment("sweep-moment", "rotating"),
    Segment("defer-expired", "rotating"),
    Segment("armed-actions", "rotating"),
    Segment("defer-justify", "rotating"),
    Segment("completion", "rotating"),
    Segment("work-gate", "rotating"),
    Segment("plan-drift", "rotating"),
    Segment("plan-file", "rotating"),
    Segment("next-plan", "advisory"),
    Segment("plan-set", "rotating"),
    Segment("landed-work", "rotating"),
    Segment("ci-queue", "always"),
    Segment("loop-speed", "advisory"),
    Segment("sched-red", "always"),
    Segment("sched-fresh", "advisory"),
    Segment("handover", "rotating"),
    Segment("ops-health", "rotating"),
    Segment("host-temp", "advisory"),
    Segment("pr-review", "rotating"),
    Segment("pr-finish", "always"),
    Segment("landing-stack", "rotating"),
    Segment("loop-next", "always"),
    Segment("idle-capacity", "always"),
    Segment("big-pieces", "always"),
    Segment("checklist", "always"),
    Segment("idle-detect", "rotating"),
    Segment("ladder-rungs", "always"),
    Segment("store-freshness", "rotating"),
    Segment("store-fold", "advisory"),
    Segment("ci-waiting", "rotating"),
    Segment("plan-fidelity", "always"),
    Segment("trapguard", "always"),
    Segment("admit", "always"),
    Segment("effort", "verdict"),
    Segment("verdict", "verdict"),
    Segment("judge", "verdict"),
)
KEYS = frozenset(s.key for s in REGISTRY)

# THE TIME BUDGET (PR-TASK a43284ad). The harness kills this hook at its `timeout` (900 s in .claude/settings.json) and a killed hook blocks nothing and says nothing: at effort `on` that was the usual end of a stop on 2026-12-16. So the battery keeps its own clock.
# A DROPPABLE segment holds no FLOOR check and leaves no name a later segment reads. It gets SEGMENT_S, and none is started once half the limit is spent; one that runs out is left where it stands, its findings so far kept, and is NAMED in the stop's answer (`UNFINISHED`). Every other segment is needed for the FLOOR's verdict or by the segments after it: it may run until HARD_MARGIN_S before the limit, and running out there raises OverrunError, which worklist.py turns into a block naming the segment. test_stop_hook_speed.py derives this set from the source, so a FLOOR key or a needed name in a droppable segment is red.
DROPPABLE = frozenset(
    {
        "idle-stall",
        "pending-ask",
        "sweep-moment",
        "armed-actions",
        "defer-justify",
        "completion",
        "plan-drift",
        "plan-file",
        "next-plan",
        "plan-set",
        "landed-work",
        "loop-speed",
        "sched-red",
        "sched-fresh",
        "handover",
        "ops-health",
        "host-temp",
        "pr-review",
        "pr-finish",
        "landing-stack",
        "loop-next",
        "idle-capacity",
        "idle-detect",
        "ladder-rungs",
        "store-fold",
        "ci-waiting",
        "plan-fidelity",
    }
)
LIMIT_S = 900.0
SEGMENT_S = 120.0
DROP_SHARE = 0.5
HARD_MARGIN_S = 45.0
_BUDGET: dict = {"t0": None, "limit": LIMIT_S}
# The droppable segments of this stop that did not finish, as (key, seconds given).
UNFINISHED: list[tuple[str, int]] = []


class OverrunError(BaseException):
    """A segment ran out of its time. A BaseException, so no check's `except Exception` can take it for a failure of its own and go on."""

    def __init__(self, key, seconds):
        super().__init__("stop segment %s ran out of its %d s" % (key, seconds))
        self.key = key
        self.seconds = int(seconds)


def set_limit(seconds):
    """The harness's own timeout for this hook, when the caller could read it."""
    if isinstance(seconds, (int, float)) and not isinstance(seconds, bool) and seconds > 0:
        _BUDGET["limit"] = float(seconds)


def allowance(key, now):
    """The seconds segment `key` may run from `now`; zero or less when it may not start."""
    t0, limit = _BUDGET["t0"], _BUDGET["limit"]
    if key in DROPPABLE:
        return min(SEGMENT_S, t0 + limit * DROP_SHARE - now)
    return t0 + max(limit - HARD_MARGIN_S, limit * 0.75) - now


@contextlib.contextmanager
def _alarm(key, seconds):
    """OverrunError out of the body once `seconds` have passed. Outside the main thread, where no signal is delivered, the body runs unbounded, as every segment did before."""
    if threading.current_thread() is not threading.main_thread():
        yield
        return

    def ring(_signum, _frame):
        raise OverrunError(key, seconds)

    previous = signal.signal(signal.SIGALRM, ring)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous)


def segment(key, clock=time.monotonic):
    """Bound one `_stop_<key>(ns)` function by the budget."""
    if key not in KEYS:
        raise KeyError("stop segment %r is not in wl_stopregistry.REGISTRY" % key)

    def wrap(fn):
        @functools.wraps(fn)
        def run(ns):
            now = clock()
            if _BUDGET["t0"] is None:
                _BUDGET["t0"] = now
            left = allowance(key, now)
            if left > 0:
                try:
                    with _alarm(key, left):
                        fn(ns)
                    return
                except OverrunError as exc:
                    if key not in DROPPABLE or exc.key != key:
                        raise
            elif key not in DROPPABLE:
                raise OverrunError(key, 0)
            UNFINISHED.append((key, max(0, int(left))))

        return run

    return wrap


# One stop per process: the open segment, when it opened, and the milliseconds each closed segment took.
_CLOCK: dict = {"open": None, "since": 0.0, "ms": {}}


def _close(now):
    key = _CLOCK["open"]
    if key is not None:
        ms = _CLOCK["ms"]
        ms[key] = ms.get(key, 0.0) + (now - _CLOCK["since"]) * 1000.0


def start(key, clock=time.monotonic):
    """Reset the clock for a new stop and open `key`. An unregistered key raises KeyError: a mark the registry does not name is a wiring bug the suite must see, never a silent untimed segment."""
    if key not in KEYS:
        raise KeyError("stop segment %r is not in wl_stopregistry.REGISTRY" % key)
    _CLOCK["ms"] = {}
    _CLOCK["open"] = key
    _CLOCK["since"] = clock()
    _BUDGET["t0"] = _CLOCK["since"]
    UNFINISHED.clear()


def begin(key, clock=time.monotonic):
    """Close the open segment and open `key`. Raises KeyError on an unregistered key, like start."""
    if key not in KEYS:
        raise KeyError("stop segment %r is not in wl_stopregistry.REGISTRY" % key)
    now = clock()
    _close(now)
    _CLOCK["open"] = key
    _CLOCK["since"] = now


def durations(clock=time.monotonic):
    """{segment key: whole milliseconds} for this stop so far, the open segment counted up to now, in REGISTRY order. Empty before start."""
    if _CLOCK["open"] is None:
        return {}
    now = clock()
    ms = dict(_CLOCK["ms"])
    open_key = _CLOCK["open"]
    ms[open_key] = ms.get(open_key, 0.0) + (now - _CLOCK["since"]) * 1000.0
    return {s.key: round(ms[s.key]) for s in REGISTRY if s.key in ms}


def exports(local_names, names):
    """{name: value} for each of `names` that is bound in `local_names` (a segment function's `locals()`). A name a segment binds only on some paths is simply absent, so the next segment's load of it stays unbound, exactly as it was when the segments shared one function's locals."""
    return {n: local_names[n] for n in names if n in local_names}
