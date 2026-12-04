#!/usr/bin/env python3
"""Controls for wl_stategen -- the generated `## Delegated` and `## Waiting to land` regions of STATE.md (bookkeeping rail 3).

    python3 .claude/hooks/stop/test-stategen.py

Planted miss: a render that filters a `[>]` item out must go red. Twin: a hand line under `## Delegated` is gone from the output, and a raising generator prints the FAILED line instead of any old text.
"""

import importlib.util
import pathlib

import wl_stategen as G

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"
_spec = importlib.util.spec_from_file_location("controls", _CI / "controls.py")
if _spec is None or _spec.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/controls.py is missing" % __file__)
controls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(controls)

T = controls.Controls("stategen", floor=14)
check = T.check

ME = "d778be9d"
ITEMS = [
    {"id": "aaaa1111", "state": ">", "owner": ME, "worker": "w-one", "text": "first leased item"},
    {"id": "bbbb2222", "state": ">", "owner": ME, "worker": "w-two", "text": "second leased item"},
    {"id": "cccc3333", "state": " ", "owner": ME, "worker": "", "text": "plain open item"},
    {"id": "dddd4444", "state": ">", "owner": "ffffffff", "worker": "w-peer", "text": "peer item"},
]
LEASES = [
    {
        "id": "d778be9d-1",
        "unlanded": 2,
        "dirty": 0,
        "boxes": ["PLAN-x.md#abcd1234"],
        "hold": {"open": False},
    },
    {
        "id": "d778be9d-2",
        "unlanded": 0,
        "dirty": 0,
        "boxes": [],
        "hold": {"open": True, "reason": "waits on 387"},
    },
    {"id": "d778be9d-3", "unlanded": 0, "dirty": 0, "boxes": [], "hold": {}},
]
HAND = "## Next action\n1. do the thing #aaaa1111\n\n## Delegated\n- hand line #zzzz9999 landed long ago\n\n## Waiting to land\n- hand lease 386\n"

out = G.apply_regions(HAND, ITEMS, LEASES, ME, now=0)
dele = out.split("## Delegated")[1].split("## Waiting to land")[0]
wait = out.split("## Waiting to land")[1]

check("delegated names the first leased item", "#aaaa1111 worker:w-one" in dele, True)
check("delegated names the second leased item", "#bbbb2222 worker:w-two" in dele, True)
check("delegated omits an open item", "cccc3333" in dele, False)
check("delegated omits a peer's item", "dddd4444" in dele, False)
check("hand line under Delegated is gone", "zzzz9999" in out, False)
check("hand line under Waiting is gone", "hand lease 386" in out, False)
check("the hand Next action section survives", "do the thing" in out, True)
check("waiting names the unlanded lease", "d778be9d-1 unlanded:2" in wait, True)
check("waiting names the held lease", "d778be9d-2" in wait and "HELD(waits on 387)" in wait, True)
check("waiting omits a clean lease", "d778be9d-3" in wait, False)
check(
    "region carries the generated stamp and sig", "generated 1970-01-01T00:00Z sig " in dele, True
)
check("re-applying is idempotent", G.apply_regions(out, ITEMS, LEASES, ME, now=0), out)

many = [dict(ITEMS[0], id="%08x" % i) for i in range(60)]
capped = G.render_delegated(many, ME)
check("a long list is capped in lines", len(capped), G.MAX_LINES + 1)

failed = G.apply_regions(
    HAND, ITEMS, None, ME, now=0, stale_stamp="2026-01-01T00:00Z", lease_error=RuntimeError("boom")
)
check(
    "a lease failure prints the FAILED line",
    "STATE GENERATOR FAILED (RuntimeError: boom); stale as of 2026-01-01T00:00Z" in failed,
    True,
)
check("a lease failure never keeps the hand text", "hand lease 386" in failed, False)
check("a lease failure leaves the delegated region live", "#aaaa1111" in failed, True)

# Planted miss: a generator that drops one `[>]` item must be caught by the same assertions.
real = G.delegated_items
G.delegated_items = lambda items, sid: real(items, sid)[:1]
planted = G.apply_regions(HAND, ITEMS, LEASES, ME, now=0)
G.delegated_items = real
check("planted miss: a filtered-out [>] item is detected", "#bbbb2222" in planted, False)
check("control: the real render has it", "#bbbb2222" in out, True)

T.exit()
