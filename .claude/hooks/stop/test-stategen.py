#!/usr/bin/env python3
"""Controls for wl_stategen -- the generated `## Delegated` and `## Waiting to land` regions of STATE.md (bookkeeping rail 3).

    python3 .claude/hooks/stop/test-stategen.py

Planted miss: a render that filters a `[>]` item out must go red. Twin: a hand line under `## Delegated` is gone from the output, and a raising generator prints the FAILED line instead of any old text.
"""

import importlib.util
import json
import os
import pathlib
import shutil
import tempfile

import wl_stategen as G

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"
_spec = importlib.util.spec_from_file_location("controls", _CI / "controls.py")
if _spec is None or _spec.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/controls.py is missing" % __file__)
controls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(controls)

T = controls.Controls("stategen", floor=22)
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
        # The real `leases --json` shape: unlanded is {repo: [sha]} and each box a dict (the int fixture hid a crash on every real listing until 2026-12-21).
        "unlanded": {"console": ["a1", "b2"], "private/account": ["c3"]},
        "dirty": 0,
        "boxes": [
            {
                "at": "2026-12-19T04:46:38Z",
                "plan": "PLAN-x.md",
                "sig": "abcd1234",
                "source": "trailer",
            }
        ],
        "hold": {"open": False},
    },
    {
        "id": "d778be9d-2",
        "unlanded": {},
        "dirty": 0,
        "boxes": [],
        "hold": {"open": True, "reason": "waits on 387"},
    },
    {"id": "d778be9d-3", "unlanded": {}, "dirty": 0, "boxes": [], "hold": {}},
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
check("waiting names the unlanded lease", "d778be9d-1 unlanded:3" in wait, True)
try:
    G._count_unlanded({"console": None})
    null_row = "no error"
except TypeError:
    null_row = "TypeError"
check("a per-repo null raises, since the lease tool never writes one", null_row, "TypeError")
check(
    "a per-repo bare count is counted", G._count_unlanded({"console": 2, "private/renet": ["x"]}), 3
)
try:
    G._count_unlanded({"console": "two"})
    odd = "no error"
except TypeError:
    odd = "TypeError"
check("an unknown unlanded shape raises instead of counting 0", odd, "TypeError")
wide = dict(
    LEASES[0], id="d778be9d-9", boxes=[{"plan": "PLAN-y.md", "sig": "%08x" % i} for i in range(9)]
)
check("a long box list is capped", "(+5 more)" in "\n".join(G.render_waiting([wide])), True)
check("waiting names a box as plan#sig", "boxes:PLAN-x.md#abcd1234" in wait, True)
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

# Planted miss: the SAME assertions that pass on the real render must name the item a filtering generator drops. Each expectation is a (name, needle) pair read over the Delegated region, so the planted run proves these assertions can fail, not a separate one written for the mutant.
DELEGATED_EXPECTED = [
    ("first leased item", "#aaaa1111 worker:w-one"),
    ("second leased item", "#bbbb2222 worker:w-two"),
]


def delegated_misses(text):
    region = text.split("## Delegated")[1].split("## Waiting to land")[0]
    return [name for name, needle in DELEGATED_EXPECTED if needle not in region]


real = G.delegated_items
G.delegated_items = lambda items, sid: real(items, sid)[:1]
try:
    planted = G.apply_regions(HAND, ITEMS, LEASES, ME, now=0)
finally:
    G.delegated_items = real
check("control: the real render misses no expected item", delegated_misses(out), [])
check(
    "planted miss: the same assertions name the dropped [>] item",
    delegated_misses(planted),
    ["second leased item"],
)

# ---- the lease cache: a failure is cached like a success, and the cache lives under the root, never followed through a link
with tempfile.TemporaryDirectory() as tmp:
    root = os.path.join(tmp, "root")
    os.makedirs(root)
    counter = os.path.join(tmp, "runs")
    script = os.path.join(root, "run.sh")
    with open(script, "w", encoding="utf-8") as f:
        f.write("#!/bin/sh\necho run >> %s\nexit 3\n" % counter)
    os.chmod(script, 0o700)

    def runs():
        try:
            with open(counter, encoding="utf-8") as f:
                return len(f.read().splitlines())
        except OSError:
            return 0

    def fetch_error():
        try:
            G.fetch_leases(root)
        except Exception as exc:
            return type(exc).__name__
        return ""

    first = fetch_error()
    second = fetch_error()
    check("a failing lease tool raises", first != "", True)
    check("a cached failure still raises", second != "", True)
    check("a failing lease tool runs once per cache window, not per read", runs(), 1)
    check(
        "the cache sits under the root, not the shared temp directory",
        os.path.commonpath([G._cache_path(root), root]) == root,
        True,
    )

    with open(script, "w", encoding="utf-8") as f:
        f.write('#!/bin/sh\necho run >> %s\necho \'[{"id": "real-1"}]\'\n' % counter)
    os.remove(G._cache_path(root))
    check("a working lease tool is read", G.fetch_leases(root), [{"id": "real-1"}])
    planted_cache = os.path.join(tmp, "planted.json")
    with open(planted_cache, "w", encoding="utf-8") as f:
        json.dump({"leases": [{"id": "planted-9"}]}, f)
    os.remove(G._cache_path(root))
    os.symlink(planted_cache, G._cache_path(root))
    check("a symlinked cache is never read", G.fetch_leases(root), [{"id": "real-1"}])
    check(
        "the planted link was replaced by a real file", os.path.islink(G._cache_path(root)), False
    )

    # An unwritable cache location costs the cache, never the listing that succeeded (review 52983051.1).
    blocked = os.path.join(tmp, "blocked")
    os.makedirs(blocked)
    with open(os.path.join(blocked, ".ci"), "w", encoding="utf-8") as f:
        f.write("a file where the cache directory should be")
    shutil.copy(script, os.path.join(blocked, "run.sh"))
    try:
        got = G.fetch_leases(blocked)
    except OSError as exc:
        got = "OSError: %s" % exc
    check("a cache that cannot be written still returns the listing", got, [{"id": "real-1"}])
    # CONTROL: the same root with a writable cache returns the listing too.
    check("control: a writable cache returns the listing", G.fetch_leases(root), [{"id": "real-1"}])

T.exit()
