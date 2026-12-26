"""The `starving-hold` FLOOR check (operator request 2026-12-08T05:52Z, wl_starve): a hold this session placed that has stood an hour on a release condition nothing works on, over startable work, orders /r-unblock, and stops counting as staffing for `ready-unstaffed`.

The failing case is the measured one of 2026-12-07T20:59Z: `runner-hold:<target> until:item:53463464` items over the bench, hostinger and VM fleet targets, the named item open with no worker, standing about nine hours while `ready-unstaffed` stood down because each target "had a hold". The controls keep it silent where it must be: a live worker on the item, a hold under an hour, a target with no startable box, and an /r-unblock run of this session in the last 20 minutes.
"""

from __future__ import annotations

import datetime
import json
import os
import pathlib
import subprocess
import types

import pytest
from rediacc_ci.dev import land_phase as phase

from rediacc_hooks.tests import wlfix

S = wlfix.import_wl("wl_starve")
W = wlfix.import_wl("wl_writersnow")
CHECKS = wlfix.import_wl("wl_checks")
FLOOR = wlfix.import_wl("wl_floor")
STD = wlfix.import_wl("wl_standdown")
E = wlfix.import_wl("wl_effort")
WA = wlfix.import_wl("wl_armed")
HINTS = wlfix.import_wl("wl_hints")
STORESTATUS = wlfix.import_wl("wl_storestatus")
BOXREADY = wlfix.import_wl("wl_boxready")
LANDQUEUE = wlfix.import_wl("wl_landqueue")
WORKTREES = wlfix.import_wl("wl_worktrees")

KEY = "starving-hold"
READY = "ready-unstaffed"
EFFORT = pathlib.Path(__file__).resolve().parents[2] / "config" / "effort.json"
ME = "d778be9d-0000-0000-0000-000000000000"
NOW = datetime.datetime(2026, 12, 8, 6, 0, tzinfo=datetime.UTC)
LIVE = "a0f1e2d3c4b5a6978"
WAITED = "53463464"


def at(minutes_ago):
    return (NOW - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


def hold_item(
    rid,
    target,
    minutes_ago,
    until="item:%s" % WAITED,
    why="the clean proof rerun follows the M0-M4 timing runs",
):
    spec = " until:%s" % until if until else ""
    return {
        "id": rid,
        "state": " ",
        "owner": ME,
        "text": "runner-hold:%s%s -- %s" % (target, spec, why),
        "first": at(minutes_ago),
        "upd": at(minutes_ago),
    }


def waited(state=" ", worker=""):
    return {
        "id": WAITED,
        "state": state,
        "owner": ME,
        "text": "M0-M4 timing runs",
        "worker": worker,
        "first": at(600),
        "upd": at(600),
    }


def cap_dict(bench=120, vm=0, cluster_sigs=("h1h1h1h1",)):
    return {
        "targets": [
            {"target": "bench", "startable": bench, "needs": {}, "state": "held", "note": "#h1: x"},
            {"target": "hostinger", "startable": 0, "needs": {}, "state": "unstaffed", "note": ""},
            {"target": "vm", "startable": vm, "needs": {}, "state": "held", "note": "#h2: x"},
            {
                "target": "prod",
                "startable": 3,
                "needs": {},
                "state": "held",
                "note": "#h9: x",
            },
        ],
        "free": [],
        "held_out": [{"id": "CL-H", "sigs": list(cluster_sigs), "head": "plan-h H1"}],
        "held_clusters": {"CL-H": "#h3: x"},
        "round": "feedf00d",
        "survey": "survey.md",
        "who": ME[:8],
    }


def readers(
    root,
    items,
    holds=None,
    records=None,
    heads=None,
    queued=(),
    deferred=None,
    running=None,
    activity=None,
):
    return {
        "activity": lambda _root, _ids, _now: (dict(activity or {}), ""),
        "running": lambda: (dict(running or {}), ""),
        "lease_world": lambda _root: (holds or {}, records or {}, heads or {}, ""),
        "queued": lambda: (set(queued), ""),
        "drainer": lambda: True,
        "deferred": lambda: (dict(deferred or {}), ""),
        "resolve": W.hold_resolver(root, items, ME),
    }


def run(tmp_path, items, cap=None, live=(), problem="", **kw):
    cap = cap_dict() if cap is None else cap
    return S.assess(
        tmp_path, items, ME, NOW, set(live), cap, problem, readers=readers(tmp_path, items, **kw)
    )


def marker(root, rows):
    path = pathlib.Path(root) / S.MARKER_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "".join((r if isinstance(r, str) else json.dumps(r)) + "\n" for r in rows), encoding="utf-8"
    )


# ---- the measured failure and its controls


def test_a_nine_hour_hold_on_an_item_with_no_worker_fires(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited()]
    got = run(tmp_path, items)
    assert [h["id"] for h in got["starved"]] == ["h1"]
    text = got["text"]
    assert text.startswith("STARVING HOLD (blocks at every effort level): 1 hold(s)")
    assert (
        "#h1 runner-hold:bench until item:%s, 9h00m old, holds 120 startable bench box(es)" % WAITED
        in text
    )
    assert "not moving: item:%s: item #%s is open with no live worker" % (WAITED, WAITED) in text
    assert "Run /r-unblock now" in text
    assert S.MARKER_REL in text


def test_control_a_live_worker_on_the_item_keeps_it_silent(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited(state=">", worker=LIVE)]
    got = run(tmp_path, items, live=(LIVE,))
    assert got["starved"] == []
    assert got["text"] == ""


def test_control_a_dead_worker_on_the_item_does_not_count(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited(state=">", worker="gone0001")]
    got = run(tmp_path, items, live=(LIVE,))
    assert [h["id"] for h in got["starved"]] == ["h1"]
    assert "its lease names gone0001, not live" in got["text"]


def test_a_hold_on_an_operator_deferral_with_a_default_is_moving(tmp_path) -> None:
    """Worklist #b7c061b9: a deferral carrying a DEFAULT executes when its window closes, so a hold on it is not starving; a deferral without one still starves."""
    deferral = dict(waited(state="?"), text="close it? DEFAULT: write it now WHY: operator call")
    assert run(tmp_path, [hold_item("h1", "bench", 540), deferral])["starved"] == []
    bare = dict(waited(state="?"), text="close it?")
    assert [h["id"] for h in run(tmp_path, [hold_item("h1", "bench", 540), bare])["starved"]] == [
        "h1"
    ]


def test_control_a_hold_under_an_hour_is_silent(tmp_path) -> None:
    items = [hold_item("h1", "bench", 30), waited()]
    assert run(tmp_path, items)["starved"] == []


def test_control_a_target_with_no_startable_box_is_silent(tmp_path) -> None:
    items = [hold_item("h2", "vm", 540), waited()]
    assert run(tmp_path, items)["starved"] == []
    # The same hold fires once the survey counts work behind it.
    assert [h["id"] for h in run(tmp_path, items, cap=cap_dict(vm=7))["starved"]] == ["h2"]


def test_control_a_closed_item_releases_the_hold_and_nothing_starves(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), {**waited(), "state": "x"}]
    assert run(tmp_path, items)["starved"] == []


def test_a_prod_hold_is_judged_like_any_target(tmp_path) -> None:
    """Production has no held-by-default state (operator ruling ASKED:2026-12-17T05:50Z), so a standing prod hold over startable prod boxes starves like a bench one."""
    items = [hold_item("h9", "prod", 540), waited()]
    assert [h["id"] for h in run(tmp_path, items)["starved"]] == ["h9"]


def test_a_peer_sessions_hold_is_not_this_sessions(tmp_path) -> None:
    items = [{**hold_item("h1", "bench", 540), "owner": "ffffffff-peer"}, waited()]
    assert run(tmp_path, items)["starved"] == []


def test_a_prose_hold_over_an_hour_has_no_checkable_condition(tmp_path) -> None:
    items = [hold_item("h1", "bench", 90, until="")]
    got = run(tmp_path, items)
    assert [h["id"] for h in got["starved"]] == ["h1"]
    assert "(prose, no until:)" in got["text"]
    assert "a prose hold with no checkable condition" in got["text"]


def test_one_moving_hold_keeps_the_target_held(tmp_path) -> None:
    other = {
        "id": "77777777",
        "state": ">",
        "owner": ME,
        "text": "proof run",
        "worker": LIVE,
        "first": at(10),
        "upd": at(10),
    }
    items = [
        hold_item("h1", "bench", 540),
        hold_item("h4", "bench", 540, until="item:77777777"),
        waited(),
        other,
    ]
    assert run(tmp_path, items, live=(LIVE,))["starved"] == []


def test_a_held_cluster_starves_and_names_its_boxes(tmp_path) -> None:
    items = [hold_item("h3", "CL-H", 120), waited()]
    got = run(tmp_path, items)
    assert [h["target"] for h in got["starved"]] == ["CL-H"]
    assert "holds cluster box(es) h1h1h1h1" in got["text"]
    # A cluster the survey does not set aside holds no box.
    empty = cap_dict()
    empty["held_out"] = []
    assert run(tmp_path, items, cap=empty)["starved"] == []


def test_an_unread_capacity_model_names_the_problem_and_never_stands_down(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited()]
    got = run(
        tmp_path, items, cap={}, problem="the writers-now capacity model raised OSError: boom"
    )
    assert [h["id"] for h in got["starved"]] == ["h1"]
    assert "work unknown: the writers-now capacity model raised OSError: boom" in got["text"]


# ---- lease holds


def lease_hold(until, minutes_ago=180, **extra):
    return {
        "item": "",
        "reason": "waits on the sibling lease",
        "session": ME[:8],
        "never": False,
        "until": until,
        "by": "",
        "answer": "",
        "state": "held",
        "state_why": "",
        "held_at": at(minutes_ago),
        **extra,
    }


def test_a_lease_hold_on_a_lease_nobody_lands_fires(tmp_path) -> None:
    holds = {"d778be9d-5": lease_hold("lease:d778be9d-4")}
    records = {
        "d778be9d-5": {"agent": "", "boxes": [{"plan": "PLAN-x.md", "sig": "abababab"}]},
        "d778be9d-4": {"agent": "gone"},
    }
    resolve_items: list = []
    rd = readers(tmp_path, resolve_items, holds=holds, records=records)
    rd["resolve"] = lambda _kind, _ref: (False, "")
    got = S.assess(tmp_path, [], ME, NOW, set(), cap_dict(), "", readers=rd)
    assert [h["id"] for h in got["starved"]] == ["d778be9d-5"]
    assert (
        "lease d778be9d-5 worktree hold until lease:d778be9d-4, 3h00m old, holds lease box(es) abababab"
        in got["text"]
    )
    assert "lease d778be9d-4 has no land queue entry and no live writer" in got["text"]


def test_a_lease_hold_on_a_deferred_lease_names_the_deferral_not_a_missing_entry(tmp_path) -> None:
    """Worklist #edc404a: at 12:4xZ on 2026-12-08 this check said "lease d778be9d-1067 has no land queue entry and no live writer" for three leases the land queue still listed as deferred behind open areas (entries 895, 904); the wording read as leases dropped from the queue and they were queued again by hand. The hold still starves (nothing repairs the area), and the text names the deferral."""
    holds = {"d778be9d-5": lease_hold("lease:d778be9d-1067")}
    records = {"d778be9d-5": {"agent": "", "boxes": [{"sig": "abababab"}]}}
    why = "touches the open area family:ci-hook (gate(s) check:ci-hook-cross-os) and waits for that area's repair batch"
    rd = readers(
        tmp_path,
        [],
        holds=holds,
        records=records,
        deferred={"d778be9d-1067": {"n": 895, "why": why}},
    )
    rd["resolve"] = lambda _kind, _ref: (False, "")
    got = S.assess(tmp_path, [], ME, NOW, set(), cap_dict(), "", readers=rd)
    assert [h["id"] for h in got["starved"]] == ["d778be9d-5"]
    assert (
        "lease d778be9d-1067 is deferred in the land queue (entry 895): touches the open area family:ci-hook"
        in got["text"]
    )
    assert "has no land queue entry" not in got["text"]


def _deferred_lease_world(tmp_path, running):
    holds = {"d778be9d-5": lease_hold("lease:d778be9d-1170")}
    records = {"d778be9d-5": {"agent": "", "boxes": [{"sig": "abababab"}]}}
    why = "the batch exited 1 before picking it"
    rd = readers(
        tmp_path,
        [],
        holds=holds,
        records=records,
        deferred={"d778be9d-1170": {"n": 1010, "why": why}},
        running=running,
    )
    rd["resolve"] = lambda _kind, _ref: (False, "")
    return S.assess(tmp_path, [], ME, NOW, set(), cap_dict(), "", readers=rd)


def test_a_deferred_lease_listed_by_a_running_batch_is_moving(tmp_path) -> None:
    """Worklist #ce1c3987: at 08:2xZ on 2026-12-09 a hand-run `land --batch-all` listed d778be9d-1170 while a live process ran it, and this check still read the lease's older deferral (entry 1010) as nothing moving."""
    got = _deferred_lease_world(tmp_path, {"d778be9d-1170": 4242})
    assert got["starved"] == []


def test_control_a_deferred_lease_with_no_running_batch_stays_not_moving(tmp_path) -> None:
    got = _deferred_lease_world(tmp_path, {"d778be9d-9999": 4242})
    assert [h["id"] for h in got["starved"]] == ["d778be9d-5"]
    assert "lease d778be9d-1170 is deferred in the land queue (entry 1010)" in got["text"]


def test_running_leases_reads_the_lock_and_the_check_markers(tmp_path, monkeypatch) -> None:
    """The reader behind the check: a lock held by a live land names its batch's leases, a check-phase marker names its own, a dead pid's lock names none."""
    pid = os.getpid()
    (tmp_path / "rediacc-land.lock").write_text("%d batch:a-1,a-2\n" % pid, encoding="utf-8")
    monkeypatch.setattr(
        "rediacc_ci.dev.land_preflight.land_holder_alive", lambda p: p == pid, raising=True
    )
    (tmp_path / ("rediacc-land.check.%d" % pid)).write_text(
        "%d %d batch:a-3\n" % (pid, phase.start_ticks(pid)), encoding="utf-8"
    )
    assert phase.running_leases(tmp_path) == {"a-1": pid, "a-2": pid, "a-3": pid}
    (tmp_path / "rediacc-land.lock").write_text("999999 batch:a-1\n", encoding="utf-8")
    assert "a-1" not in phase.running_leases(tmp_path)


def test_a_deferred_listing_that_does_not_read_is_named(tmp_path) -> None:
    """With the deferred listing unread the lease may well be deferred, so the text says the listing does not read and never "no land queue entry", the wording that read as a dropped lease on 2026-12-08 (review add0447a.1). The hold still starves: nothing is shown moving it."""
    holds = {"d778be9d-5": lease_hold("lease:d778be9d-4")}
    records = {"d778be9d-5": {"agent": "", "boxes": [{"sig": "abababab"}]}}
    rd = readers(tmp_path, [], holds=holds, records=records)
    rd["deferred"] = lambda: (None, "the land queue's deferred listing does not read (OSError: x)")
    rd["resolve"] = lambda _kind, _ref: (False, "")
    got = S.assess(tmp_path, [], ME, NOW, set(), cap_dict(), "", readers=rd)
    assert "the land queue's deferred listing does not read (OSError: x)" in got["problems"]
    assert [h["id"] for h in got["starved"]] == ["d778be9d-5"]
    assert (
        "lease d778be9d-4 has no pending or running land queue entry and no live writer, and "
        "whether the land queue lists it as deferred does not read"
    ) in got["text"]
    assert "has no land queue entry" not in got["text"]


def test_a_world_built_without_a_deferred_listing_reads_it_as_unread() -> None:
    """Review 9731130d.3: `World`'s `deferred` default is None, the unread listing, so a caller that hands none gets the "does not read" wording and never "no land queue entry"; a read empty listing (the control) keeps that wording."""
    unread = S.World([], [], set(), {}, "cafe0000")
    assert unread.deferred is None
    moving, why = unread.moving("lease", "d778be9d-1")
    assert not moving
    assert "whether the land queue lists it as deferred does not read" in why
    read = S.World([], [], set(), {}, "cafe0000", deferred={})
    moving, why = read.moving("lease", "d778be9d-1")
    assert not moving
    assert why == "lease d778be9d-1 has no land queue entry and no live writer"


def test_the_deferred_reader_returns_none_when_the_listing_fails(monkeypatch) -> None:
    """`deferred_leases` hands an unread listing on as None, never as an empty listing that reads as "no lease is deferred"."""

    def boom(_common):
        raise OSError("x")

    monkeypatch.setattr(LANDQUEUE, "_common_dir", lambda: "/nonexistent")
    monkeypatch.setattr(LANDQUEUE, "queue_view", boom)
    got, problem = S.deferred_leases()
    assert got is None
    assert problem == "the land queue's deferred listing does not read (OSError: x)"


def test_control_a_read_empty_deferred_listing_says_no_land_queue_entry(tmp_path) -> None:
    holds = {"d778be9d-5": lease_hold("lease:d778be9d-4")}
    records = {"d778be9d-5": {"agent": "", "boxes": [{"sig": "abababab"}]}}
    rd = readers(tmp_path, [], holds=holds, records=records)
    rd["resolve"] = lambda _kind, _ref: (False, "")
    got = S.assess(tmp_path, [], ME, NOW, set(), cap_dict(), "", readers=rd)
    assert "lease d778be9d-4 has no land queue entry and no live writer" in got["text"]
    assert "does not read" not in got["text"]


def test_control_a_lease_hold_whose_lease_is_queued_is_silent(tmp_path) -> None:
    holds = {"d778be9d-5": lease_hold("lease:d778be9d-4")}
    records = {"d778be9d-5": {"agent": "", "boxes": [{"sig": "abababab"}]}}
    rd = readers(tmp_path, [], holds=holds, records=records, queued=("d778be9d-4",))
    rd["resolve"] = lambda _kind, _ref: (False, "")
    assert S.assess(tmp_path, [], ME, NOW, set(), cap_dict(), "", readers=rd)["starved"] == []


def test_an_operator_clause_waits_on_an_ask(tmp_path) -> None:
    holds = {"d778be9d-6": lease_hold("operator")}
    records = {"d778be9d-6": {"agent": "", "boxes": [{"sig": "cdcdcdcd"}]}}
    got = S.assess(
        tmp_path,
        [],
        ME,
        NOW,
        set(),
        cap_dict(),
        "",
        readers=readers(tmp_path, [], holds=holds, records=records),
    )
    assert "it waits on an operator answer nobody asked for" in got["text"]
    answered = {"d778be9d-6": lease_hold("operator", answer="ASKED:2026-12-08T05:00Z")}
    got = S.assess(
        tmp_path,
        [],
        ME,
        NOW,
        set(),
        cap_dict(),
        "",
        readers=readers(tmp_path, [], holds=answered, records=records),
    )
    assert got["starved"] == []


# ---- the /r-unblock stand-down


def test_a_recent_unblock_run_stands_it_down(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited()]
    marker(tmp_path, [{"at": at(10), "me": ME[:8]}])
    got = run(tmp_path, items)
    assert got["text"] == ""
    assert got["stood"].startswith("an /r-unblock run")
    assert got["starved"], (
        "a stood-down check still reports what starves, so ready-unstaffed is told"
    )


def test_control_an_old_or_peer_unblock_run_does_not(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited()]
    marker(tmp_path, [{"at": at(30), "me": ME[:8]}, {"at": at(5), "me": "ffffffff"}])
    assert run(tmp_path, items)["text"]


def test_an_unreadable_marker_row_is_named_never_a_stand_down(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited()]
    marker(tmp_path, ["{not json", {"at": "yesterday", "me": ME[:8]}])
    got = run(tmp_path, items)
    assert "2 row(s) of %s do not parse" % S.MARKER_REL in got["text"]


# ---- ready-unstaffed no longer counts a starving hold as staffing


def test_release_in_cap_turns_the_held_target_and_cluster_back_into_work(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), hold_item("h3", "CL-H", 540), waited()]
    cap = cap_dict()
    assert W.staffing_subject(cap) == {"clusters": [], "targets": []}, (
        "red: a held target is staffing"
    )
    got = run(tmp_path, items, cap=cap)
    assert sorted(S.release_in_cap(cap, got["starved"])) == ["CL-H", "bench"]
    assert W.staffing_subject(cap) == {"clusters": ["CL-H"], "targets": ["bench"]}
    assert "hold starving" in cap["targets"][0]["note"]


# ---- the key's place in the hook


def test_it_is_a_floor_key_with_its_floor_row() -> None:
    assert KEY in FLOOR.FLOOR
    row = json.loads(EFFORT.read_text(encoding="utf-8"))["checks"].get(KEY)
    assert row == {"block": "floor"}, row
    blocking, advisory = E.produced_keys()
    assert KEY in blocking
    table = json.loads(EFFORT.read_text(encoding="utf-8"))
    assert [p for p in E.table_problems(table, blocking, advisory) if KEY in p] == []


def test_the_development_tree_keeps_it_and_it_sits_on_the_ladder() -> None:
    assert STD.keeps(STD.PR_LOOP, KEY, False, False)
    assert any(KEY in keys for _tier, keys in CHECKS.PRIORITY_LADDER)


# ---- the Stop segment, end to end over a real survey file

SURVEY = """# survey

## 1. Plan tables

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| a1a1a1a1 | A1 [writer] first | CODE | none | x |

## Staffing

| target | startable | runner |
|---|---|---|
| bench | 120 | - |
| hostinger | 0 | - |
| vm | 0 | - |
| prod | 0 | - |

## 4. CODE boxes clustered by shared files

### Startable now

- **CL-A (sonnet)**: plan-a A1 a1a1a1a1. Files: a.py.
"""


class Patched:
    def __init__(self, rows):
        self.rows = rows
        self.saved: list = []

    def _set(self, obj, name, value):
        self.saved.append((obj, name, getattr(obj, name)))
        setattr(obj, name, value)

    def __enter__(self):
        self._set(STORESTATUS, "blocking", lambda _rows: False)
        self._set(HINTS, "weekly_block", lambda *_a, **_k: "")
        self._set(W, "read_rounds", lambda _root: self.rows)
        self._set(W, "promoted_open", lambda _root: 40)
        self._set(W, "promoted_done_sigs", lambda _root: set())
        self._set(W, "promoted_open_sigs", lambda _root: set())
        self._set(W, "promoted_ready", lambda *_a, **_k: ([], []))
        self._set(WA, "vmcheck_admits_push", lambda _root: False)
        self._set(BOXREADY, "vmcheck_admits", lambda *_a, **_k: False)
        self._set(W, "mem_available_gb", lambda: None)
        self._set(W, "live_agent_ids", lambda _root, _session, _ids: {LIVE})
        self._set(W, "bound_sigs", lambda _root, _items: set())
        self._set(W, "settled_bound_sigs", lambda _root, _items: set())
        self._set(CHECKS.wl_roster, "session_subagents_dir", lambda *_a: None)
        self._set(S, "lease_world", lambda _root: ({}, {}, {}, ""))
        self._set(S, "queued_leases", lambda: (set(), ""))
        self._set(S, "deferred_leases", lambda: ({}, ""))
        self._set(S, "running_leases", lambda: ({}, ""))
        self._set(W.C, "utcnow", lambda: NOW)
        self._set(CHECKS.C, "utcnow", lambda: NOW)
        return self

    def __exit__(self, *_exc):
        for obj, name, value in reversed(self.saved):
            setattr(obj, name, value)


def segment(tmp_path, items, effort="on", note=None):
    path = tmp_path / "survey.md"
    path.write_text(SURVEY, encoding="utf-8")
    stamp = NOW.timestamp() - 12 * 60
    os.utime(path, (stamp, stamp))
    rows = [{"round": "feedf00d", "session": ME, "at": at(14), "survey": str(path)}]
    leased_a = {
        "id": "10",
        "state": ">",
        "owner": ME,
        "text": "CL-A writer a1a1a1a1",
        "worker": LIVE,
    }
    fired: list = []

    def vadd(key, _block, text, **_latch):
        fired.append((key, text))

    ns = {
        "_ss_rows": [],
        "me8": ME[:8],
        "vadd": vadd,
        "root": tmp_path,
        "worklist": tmp_path / "wl",
        "session_id": ME,
        "_loop": types.SimpleNamespace(role=""),
        "event": {},
        "live_bg": [],
        "fold": types.SimpleNamespace(items=[leased_a, *items]),
        "_live_worker_ids": {LIVE},
        "_roster": {"writers": ["w1"]},
        "_cfg": types.SimpleNamespace(effort=effort, notes={"effort": note} if note else {}),
    }
    with Patched(rows):
        CHECKS._stop_store_freshness(ns)
    return dict(fired)


def test_the_segment_fires_starving_hold_and_ready_unstaffed_over_the_measured_hold(
    tmp_path,
) -> None:
    got = segment(tmp_path, [hold_item("h1", "bench", 540), waited()])
    assert KEY in got, sorted(got)
    assert "120 startable bench box(es)" in got[KEY]
    assert READY in got, "a starving hold no longer counts as staffing"
    assert "bench: 120 startable box(es)" in got[READY]


@pytest.mark.parametrize(
    ("effort", "note", "asks"),
    [("proof", None, False), ("off", "pause: a break", False), ("off", None, True)],
)
def test_the_proof_level_and_a_pause_ask_for_no_staffing(tmp_path, effort, note, asks) -> None:
    """Ruling ASKED:2026-12-22T09:54Z: at `proof` owed proofs start by themselves, so the hook orders no runner, no writer and no released hold over the very world that orders them at `on`."""
    got = segment(tmp_path, [hold_item("h1", "bench", 540), waited()], effort, note)
    assert (KEY in got, READY in got) == (asks, asks), sorted(got)


def test_control_the_segment_stays_silent_with_a_live_worker_on_the_item(tmp_path) -> None:
    got = segment(tmp_path, [hold_item("h1", "bench", 540), waited(state=">", worker=LIVE)])
    assert KEY not in got, sorted(got)
    assert READY not in got, sorted(got)


def test_control_the_segment_stays_silent_under_an_hour(tmp_path) -> None:
    got = segment(tmp_path, [hold_item("h1", "bench", 30), waited()])
    assert KEY not in got, sorted(got)
    assert READY not in got, sorted(got)


# The class sweep of the judge STAFFING fix: an item leased `worker:land:<lease>` whose lease sits in a pending entry is moving.
def test_a_hold_on_an_item_waiting_in_a_land_entry_is_silent(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited(state=">", worker="land:d778be9d-1474")]
    got = run(tmp_path, items, queued=("d778be9d-1474",))
    assert got["starved"] == []


def test_control_a_land_lease_in_no_entry_or_with_no_drainer_still_starves(tmp_path) -> None:
    items = [hold_item("h1", "bench", 540), waited(state=">", worker="land:d778be9d-1474")]
    assert [h["id"] for h in run(tmp_path, items)["starved"]] == ["h1"]
    rd = readers(tmp_path, items, queued=("d778be9d-1474",))
    rd["drainer"] = lambda: False
    got = S.assess(tmp_path, items, ME, NOW, set(), cap_dict(), "", readers=rd)
    assert [h["id"] for h in got["starved"]] == ["h1"]


# ---- a held lease another session commits into is moving (worklist #30768519, 2026-12-13): lease d778be9d-1566 was held `until item:974003bf`, the item open with no live worker of this session, while a side session committed into the lease several times within the hour; the check called it STARVING.


def _side_world(tmp_path, activity):
    holds = {
        "d778be9d-1566": lease_hold(
            "item:974003bf", minutes_ago=134, reason="cyber continues the question-cards plan here"
        )
    }
    records = {"d778be9d-1566": {"agent": "", "boxes": []}}
    items = [
        {
            "id": "974003bf",
            "state": " ",
            "owner": ME,
            "text": "translate the question-card English keys",
            "first": at(300),
            "upd": at(300),
        }
    ]
    rd = readers(
        tmp_path,
        items,
        holds=holds,
        records=records,
        heads={"d778be9d-1566": True},
        activity=activity,
    )
    return S.assess(tmp_path, items, ME, NOW, set(), cap_dict(), "", readers=rd)


def test_a_held_lease_with_a_commit_ten_minutes_old_is_moving(tmp_path) -> None:
    got = _side_world(tmp_path, {"d778be9d-1566": {"commit": ("e3c4dead62aa", 10.0), "claim": ""}})
    assert got["starved"] == []
    assert got["text"] == ""


def test_the_moving_reason_names_the_commit(tmp_path) -> None:
    rd = readers(
        tmp_path,
        [],
        activity={"d778be9d-1566": {"commit": ("e3c4dead62aa", 10.0), "claim": ""}},
    )
    world = S.World([], set(), set(), {}, ME, {}, {}, True)
    holds = S.lease_holds(
        {"d778be9d-1566": lease_hold("item:974003bf", minutes_ago=134)},
        {},
        {"d778be9d-1566": True},
        ME,
        NOW,
        rd["resolve"],
        world,
        rd["activity"](tmp_path, ["d778be9d-1566"], NOW)[0],
    )
    assert holds[0]["moving"] is True
    assert holds[0]["why"] == ["lease d778be9d-1566 received commit e3c4dead62 10m ago"]


def test_control_a_held_lease_whose_last_commit_is_three_hours_old_starves(tmp_path) -> None:
    got = _side_world(tmp_path, {"d778be9d-1566": {"commit": ("e3c4dead62aa", 180.0), "claim": ""}})
    assert [h["id"] for h in got["starved"]] == ["d778be9d-1566"]
    assert "item #974003bf is open with no live worker" in got["text"]


def test_control_a_held_lease_with_no_activity_row_starves(tmp_path) -> None:
    got = _side_world(tmp_path, {})
    assert [h["id"] for h in got["starved"]] == ["d778be9d-1566"]


def test_a_held_lease_a_live_side_session_claims_is_moving(tmp_path) -> None:
    got = _side_world(
        tmp_path, {"d778be9d-1566": {"commit": ("e3c4dead62aa", 180.0), "claim": "cyber"}}
    )
    assert got["starved"] == []


def test_lease_activity_reads_the_newest_commit_past_the_cut_and_a_live_claim(
    tmp_path, monkeypatch
) -> None:
    tree = tmp_path / "lease"
    tree.mkdir()
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@t",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@t",
    }

    def git(*args, when=None):
        e = dict(env)
        if when:
            e["GIT_COMMITTER_DATE"] = e["GIT_AUTHOR_DATE"] = when
        return subprocess.run(
            ["git", "-C", str(tree), *args], env=e, capture_output=True, text=True, check=True
        ).stdout.strip()

    git("init", "-q")
    git("commit", "-q", "--allow-empty", "-m", "cut", when=at(300))
    cut = git("rev-parse", "HEAD")
    git("commit", "-q", "--allow-empty", "-m", "side work", when=at(10))
    head = git("rev-parse", "HEAD")
    world = {
        "leases": {
            "d778be9d-1566": {"console": {"path": str(tree), "head": head}},
            "d778be9d-7": {"console": {"path": str(tree), "head": cut}},
        },
        "records": {
            "d778be9d-1566": {"base": {"console": cut}},
            "d778be9d-7": {"base": {"console": cut}},
        },
    }
    monkeypatch.setattr(WORKTREES, "read_world", lambda _root: world)
    monkeypatch.setattr(
        S,
        "_side_claims",
        lambda _root: ({"cyber": {"lease": "d778be9d-7", "window": "@9"}}, {"@9"}, ""),
    )
    got, problem = S.lease_activity(tmp_path, ["d778be9d-1566", "d778be9d-7"], NOW)
    assert problem == ""
    sha, minutes = got["d778be9d-1566"]["commit"]
    assert sha == head
    assert 9.0 <= minutes <= 11.0
    assert got["d778be9d-1566"]["claim"] == ""
    # The cut point itself is no new commit; the live claim is what moves lease 7.
    assert got["d778be9d-7"]["commit"] is None
    assert got["d778be9d-7"]["claim"] == "cyber"


def test_control_a_claim_whose_window_is_gone_is_no_live_claim(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(WORKTREES, "read_world", lambda _root: {"leases": {}, "records": {}})
    monkeypatch.setattr(
        S,
        "_side_claims",
        lambda _root: ({"cyber": {"lease": "d778be9d-7", "window": "@9"}}, {"@1"}, ""),
    )
    got, _problem = S.lease_activity(tmp_path, ["d778be9d-7"], NOW)
    assert got["d778be9d-7"]["claim"] == ""


def _claims_module(monkeypatch, claims):
    mod = types.SimpleNamespace(load_claims=lambda _root: claims)
    monkeypatch.setattr(LANDQUEUE, "_syspath_ci", lambda _name: mod)


def _tmux(monkeypatch, *, rc=0, out="", err="", raises=None):
    def fake(argv, **_kw):
        assert argv[0] == "tmux"
        if raises:
            raise raises
        return types.SimpleNamespace(returncode=rc, stdout=out, stderr=err)

    monkeypatch.setattr(subprocess, "run", fake)


CLAIM = {"cyber": {"lease": "d778be9d-7", "window": "@9"}}


def test_side_claims_parses_the_tmux_window_list(monkeypatch) -> None:
    _claims_module(monkeypatch, CLAIM)
    _tmux(monkeypatch, out="@1\n@9\n")
    claims, windows, problem = S._side_claims(None)
    assert (claims, windows, problem) == (CLAIM, {"@1", "@9"}, "")


def test_control_side_claims_with_no_tmux_server_is_quiet(monkeypatch) -> None:
    _claims_module(monkeypatch, CLAIM)
    _tmux(monkeypatch, rc=1, err="no server running on /tmp/tmux-1000/default")
    assert S._side_claims(None) == (CLAIM, set(), "")


def test_side_claims_names_a_tmux_failure_and_a_missing_tmux(monkeypatch) -> None:
    _claims_module(monkeypatch, CLAIM)
    _tmux(monkeypatch, rc=2, err="protocol version mismatch")
    assert "tmux list-windows failed" in S._side_claims(None)[2]
    _tmux(monkeypatch, raises=FileNotFoundError("tmux"))
    assert "tmux does not run" in S._side_claims(None)[2]


def test_side_claims_names_unreadable_claims(monkeypatch) -> None:
    def boom(_name):
        raise RuntimeError("bad json")

    monkeypatch.setattr(LANDQUEUE, "_syspath_ci", boom)
    assert "claims do not read" in S._side_claims(None)[2]


def test_a_commit_that_does_not_read_is_named_not_dropped(tmp_path, monkeypatch) -> None:
    world = {
        "leases": {"d778be9d-1": {"console": {"path": str(tmp_path), "head": "bbb"}}},
        "records": {"d778be9d-1": {"base": {"console": "aaa"}}},
    }
    monkeypatch.setattr(WORKTREES, "read_world", lambda _root: world)
    monkeypatch.setattr(S, "_side_claims", lambda _root: ({}, set(), ""))
    got, problem = S.lease_activity(tmp_path, ["d778be9d-1"], NOW)
    assert got["d778be9d-1"]["commit"] is None
    assert "d778be9d-1" in problem
    assert "does not read" in problem


def test_a_held_lease_with_a_live_session_in_it_is_moving(tmp_path) -> None:
    """2026-12-15: the cyber session worked inside lease 1566 without /r-side-start and without a commit for an hour, and the hold read as starving."""
    got = _side_world(
        tmp_path,
        {"d778be9d-1566": {"commit": ("e3c4dead62aa", 180.0), "claim": "", "session": "302723"}},
    )
    assert got["starved"] == []


def _fake_proc(tmp_path, pid, comm, cwd):
    entry = tmp_path / "proc" / pid
    entry.mkdir(parents=True)
    (entry / "comm").write_text(comm + "\n", encoding="utf-8")
    (entry / "cwd").symlink_to(cwd)


def test_live_session_in_finds_a_claude_process_under_the_tree(tmp_path) -> None:
    tree = tmp_path / "lease"
    (tree / "sub").mkdir(parents=True)
    _fake_proc(tmp_path, "41", "bash", tree)
    _fake_proc(tmp_path, "42", "claude", tree / "sub")
    assert S.live_session_in(tree, proc=tmp_path / "proc") == "42"


def test_control_live_session_in_ignores_other_trees_and_other_programs(tmp_path) -> None:
    tree = tmp_path / "lease"
    other = tmp_path / "lease-other"
    tree.mkdir()
    other.mkdir()
    _fake_proc(tmp_path, "41", "bash", tree)
    _fake_proc(tmp_path, "43", "claude", other)
    assert S.live_session_in(tree, proc=tmp_path / "proc") == ""
