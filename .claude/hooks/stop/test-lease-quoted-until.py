#!/usr/bin/env python3
"""Controls for the renewed-lease misfire found 2026-12-08: an item whose note QUOTED an old `until:<stamp>Z` stayed reported as an expired lease after a renewal, because `wl_core.lease_state` reads the first `until:` token of the line and the quoted one sat ahead of the structured one.

    python3 .claude/hooks/stop/test-lease-quoted-until.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py. A temp store (WORKLIST_STORE_DIR) is used; the real store is never touched.

EVERY REFUSAL HAS A PASSING TWIN: a lease whose only until is in the past is still reported expired.
"""

import atexit
import datetime
import importlib
import importlib.util
import json
import os
import pathlib
import shutil
import tempfile

_CI = pathlib.Path(__file__).resolve().parents[3] / ".ci" / "rediacc_ci"
_spec = importlib.util.spec_from_file_location("controls", _CI / "controls.py")
if _spec is None or _spec.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/controls.py is missing" % __file__)
controls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(controls)

_store = tempfile.mkdtemp(prefix="wl-lease-quoted-")
# A standalone suite deletes every temp directory it creates.
atexit.register(shutil.rmtree, _store, ignore_errors=True)
os.environ["WORKLIST_STORE_DIR"] = _store
S = importlib.import_module("wl_store")

T = controls.Controls("lease-quoted-until", floor=6)
check = T.check

NOW = datetime.datetime.now(datetime.UTC)
H = datetime.timedelta


def at(delta):
    return (NOW + delta).strftime("%Y-%m-%dT%H:%M:%SZ")


def until(delta):
    return (NOW + delta).strftime("%Y-%m-%dT%H:%MZ")


def classify(events, tag):
    d = pathlib.Path(_store)
    (d / "sess.jsonl").write_text("".join(json.dumps(e) + "\n" for e in events), encoding="utf-8")
    S.clear_read_memo() if hasattr(S, "clear_read_memo") else None
    fold = S.load(d / ("%s.md" % tag), sync=False)
    return S.classify_items(fold, "sess")


def plant_dated_lease(i, when, exp, note, worker="land:x-1"):
    return {
        "ev": "lease",
        "id": i,
        "at": at(when),
        "by": "x",
        "until": until(exp),
        "worker": worker,
        "note": note,
    }


def plant_dated_add(i):
    return {
        "ev": "add",
        "id": i,
        "at": at(-H(hours=4)),
        "by": "x",
        "s": ">",
        "o": "sess",
        "t": "item " + i,
    }


old = until(-H(minutes=30))

ev = [
    plant_dated_add("aaaaaaaa"),
    plant_dated_lease("aaaaaaaa", -H(hours=2), -H(minutes=30), "queue: first"),
    plant_dated_lease("aaaaaaaa", -H(minutes=5), H(minutes=100), ""),
]
o = classify(ev, "one")
check("renewal with an empty note is not reported expired", [x for x in o[0] if "expired" in x], [])
check("renewal with an empty note is in flight", [r["id"] for r in o[3]], ["aaaaaaaa"])

ev = [
    plant_dated_add("bbbbbbbb"),
    plant_dated_lease("bbbbbbbb", -H(hours=2), -H(minutes=30), "queue: first"),
    plant_dated_lease(
        "bbbbbbbb", -H(minutes=10), H(minutes=5), "stuck, the hook shows until:%s" % old
    ),
    plant_dated_lease("bbbbbbbb", -H(minutes=5), H(minutes=100), ""),
]
o = classify(ev, "two")
check(
    "a note quoting the old until does not keep a renewed lease expired",
    [x for x in o[0] if "expired" in x],
    [],
)
check("the quoting item is in flight", [r["id"] for r in o[3]], ["bbbbbbbb"])

o = classify(
    [
        plant_dated_add("cccccccc"),
        plant_dated_lease("cccccccc", -H(hours=2), -H(minutes=30), "first"),
    ],
    "three",
)
check(
    "control: a lease with only a past until is still reported expired",
    len([x for x in o[0] if "lease expired" in x]),
    1,
)

ev = [
    plant_dated_add("dddddddd"),
    plant_dated_lease("dddddddd", -H(minutes=5), H(minutes=100), "the hook shows until:10:29Z"),
]
o = classify(ev, "four")
check(
    "a bare quoted until:HH:MMZ does not make a fresh lease invalid",
    [x for x in o[0] if "lease" in x],
    [],
)

T.exit()
