"""The lanes of the staffing floor (operator ruling 2026-12-18): `ready-unstaffed` counts the free hand-run checks and the read-only lanes of the compiled survey as ready work, under three bounds on the lanes alone: 16 live agents, a 1-minute load average at or below the CPU count, and 15% of the memory available.

Each test names its control: the same model with the lane staffed, held, withheld or absent orders nothing.
"""

from __future__ import annotations

import datetime
import json

import pytest

from rediacc_hooks.tests import wlfix

WN = wlfix.import_wl("wl_writersnow")
K = wlfix.import_wl("wl_checks")
FLOOR = wlfix.import_wl("wl_floor")
ME8 = wlfix.ME
NOW = datetime.datetime(2026, 12, 18, 12, 0, tzinfo=datetime.UTC)
CALM = {"load1": 2.0, "cpus": 8, "mem_free": 0.5}

SURVEY = """# writers-now survey (compiled)

## Staffing

| target | startable | runner item or hold reason |
|---|---|---|
| bench | 0 of 0 (none startable) | unstaffed |
| hostinger | 0 of 0 (none startable) | unstaffed |
| vm | 0 of 0 (none startable) | unstaffed |
| prod | 0 of 0 (none startable) | unstaffed |

## Small pieces

### (e) free lead boxes whose note names no operator (by dependents) (20)

- plan-a#aaaa0001 A1: a lead step; 4 box(es) wait on it
- plan-a#aaaa0002 A2: a lead step; 0 box(es) wait on it
- and 18 more

### (f) lead boxes whose note says `unblocker operator`: move them to the batched ask (2)

- plan-f#ffff0001 F1: the note's unblocker is the operator

### (g) free hand drills with a single-command accept, per target (5)

- plan-b#bbbb0001 B1: on bench: `rdc repo list`
- plan-b#bbbb0002 B2: on bench: `rdc machine query bench`
- plan-c#cccc0001 C1: on hostinger: `curl -fsS https://example.invalid/health`
- and 2 more

## CODE boxes clustered by shared files

## UNSURE

One row per box no rule decides.

| key (plan, sig, block, binding) | candidates | failing check |
|---|---|---|
| PLAN-x.md dddd0001 b9abf3d5e7083d88 - | CODE-START, CODE-LEAD | the box carries no tag |
| PLAN-x.md dddd0002 97f9b5c2fb667cd8 - | CODE-START, LIVE-VM | the box carries no tag |

## Seeds
"""


def item(rid, text, state=" ", upd_min=5, worker=None):
    when = (NOW - datetime.timedelta(minutes=upd_min)).strftime("%Y-%m-%dT%H:%M:%SZ")
    rec = {
        "id": rid,
        "owner": ME8,
        "state": state,
        "text": text,
        "basetext": text,
        "upd": when,
        "at": when,
    }
    if worker:
        rec["worker"] = worker
    return rec


def model(items=(), done=(), live=2, load=CALM, status=None, live_ids=()):
    """A capacity model holding the lanes of SURVEY and nothing else: no free cluster, no startable target."""
    rows, layout = WN.lanes(SURVEY, set(done), list(items), ME8, NOW, live_ids, status=status)
    return {
        "read": True,
        "live": live,
        "free": [],
        "targets": [],
        "mem_room": None,
        "round": "feedf00d",
        "survey": "/tmp/survey.md",
        "who": ME8,
        "lanes": rows,
        "lane_layout": layout,
        "load": load,
        "lane_gate": WN.lane_gate(load),
    }


ALL_LANES = ["drill-bench", "drill-hostinger", "lead-steps-1", "lead-steps-2", "judge"]


# ---- what the survey holds ------------------------------------------------------------------------


def test_lane_work_reads_the_three_sections_of_a_compiled_survey():
    got = WN.lane_work(SURVEY)
    assert got["drills"] == {
        "bench": ["plan-b#bbbb0001 B1", "plan-b#bbbb0002 B2"],
        "hostinger": ["plan-c#cccc0001 C1"],
    }
    assert got["drill_more"] == 2
    assert (got["lead"], got["judge"], got["layout"]) == (20, 2, "")
    # A box ticked since the survey leaves its lane.
    less = WN.lane_work(SURVEY, {"bbbb0001", "cccc0001", "aaaa0001", "dddd0002"})
    assert less["drills"] == {"bench": ["plan-b#bbbb0002 B2"]}
    assert (less["lead"], less["judge"]) == (19, 1)
    # Bucket (f), the operator's, is no lane.
    assert "plan-f#ffff0001 F1" not in json.dumps(got)


def test_control_a_survey_with_none_of_the_sections_names_its_layout_and_orders_no_lane():
    plain = "# a hand-written survey\n\n## Staffing\n\n| target | startable | x |\n|---|---|---|\n"
    assert WN.lane_work(plain)["layout"] == WN.WHY_LANE_LAYOUT
    rows, layout = WN.lanes(plain, set(), [], ME8, NOW)
    assert (rows, layout) == ([], WN.WHY_LANE_LAYOUT)


def test_one_lane_per_drill_target_per_sixteen_lead_steps_and_one_judge():
    cap = model()
    assert [ln["id"] for ln in cap["lanes"]] == ALL_LANES
    by_id = {ln["id"]: ln for ln in cap["lanes"]}
    assert by_id["drill-bench"]["n"] == 2
    assert by_id["lead-steps-1"]["n"] == 20
    assert {ln["state"] for ln in cap["lanes"]} == {"unstaffed"}
    assert WN.LANE_LEAD_MAX == 3
    many = SURVEY.replace("(by dependents) (20)", "(by dependents) (400)")
    lead = [ln["id"] for ln in WN.lanes(many, set(), [], ME8, NOW)[0] if "lead" in ln["id"]]
    assert lead == ["lead-steps-1", "lead-steps-2", "lead-steps-3"]


# ---- the check ------------------------------------------------------------------------------------


def test_ready_unstaffed_counts_the_free_lanes_and_the_text_orders_them():
    assert "ready-unstaffed" in FLOOR.FLOOR
    got = K.ready_unstaffed(model())
    assert got == {"clusters": [], "targets": [], "lanes": ALL_LANES}
    text = K.staffing_text(model(), ME8)
    assert text.startswith("READY WORK UNSTAFFED (blocks at effort `on`)")
    assert "STAFF LANES: 5 lane(s)" in text
    assert "(2 live agent(s), the lanes stop at 16; load 2.0 on 8 CPU(s), 50% of the memory" in text
    assert "  - drill-bench: 2 free hand-run check(s) on bench" in text
    assert "    boxes: plan-b#bbbb0001 B1; plan-b#bbbb0002 B2" in text
    assert "  - judge: 2 row(s) of the survey's `## UNSURE` table" in text
    assert "worklist.py --add %s 'lane:<id> <what it runs>'" % ME8 in text
    assert "runner-hold:<lane-id> until:<clause> -- <reason>" in text
    # The cluster and target order is untouched by the lanes: with neither, it is empty.
    assert WN.staffing_order(model()) == ""
    assert WN.staffing_subject(model()) == {"clusters": [], "targets": []}


def test_control_a_staffed_or_held_lane_is_not_ordered():
    staffed = item("s1", "lane:drill-bench the bench drills", state=">", worker="agent-1")
    cap = model(items=[staffed], live_ids={"agent-1"})
    assert "drill-bench" not in K.ready_unstaffed(cap)["lanes"]
    assert next(ln for ln in cap["lanes"] if ln["id"] == "drill-bench")["note"] == "#s1"
    # An open `lane:` item that moved in the last 45 minutes staffs too; an older one with no live worker does not.
    recent = model(items=[item("s2", "(%s) lane:judge the UNSURE rows" % ME8, upd_min=10)])
    assert "judge" not in K.ready_unstaffed(recent)["lanes"]
    stale = model(
        items=[item("s3", "lane:judge the UNSURE rows", upd_min=WN.RUNNER_RECENT_MIN + 5)]
    )
    assert "judge" in K.ready_unstaffed(stale)["lanes"]
    # A token quoted mid-sentence, or naming no lane, staffs nothing.
    prose = model(
        items=[item("s4", "the report says lane:judge is free"), item("s5", "lane:nope x")]
    )
    assert K.ready_unstaffed(prose)["lanes"] == ALL_LANES
    # A named hold on the lane id holds it, and a released one frees it again.
    held = model(
        status={"lead-steps-1": ("held", "#h1: the lead reads them (until item:ab12cd34 open)")}
    )
    assert K.ready_unstaffed(held)["lanes"] == [x for x in ALL_LANES if x != "lead-steps-1"]
    released = model(
        status={"lead-steps-1": ("released", "#h1: until item:ab12cd34 closed, hold released")}
    )
    assert K.ready_unstaffed(released)["lanes"] == ALL_LANES


def test_the_lanes_stop_at_sixteen_live_agents():
    assert WN.LANE_CAP == 16
    assert K.ready_unstaffed(model(live=13))["lanes"] == ALL_LANES[:3]
    assert K.ready_unstaffed(model(live=16))["lanes"] == []
    assert K.ready_unstaffed(model(live=40))["lanes"] == []
    assert WN.lane_order(model(live=16)) == ""
    kept = WN.lane_withheld(model(live=13))
    assert kept.startswith(
        "LANES WITHHELD: 2 free lane(s) (lead-steps-2, judge) wait: 13 live agent(s)"
    )
    # CONTROL: one agent below the cap, one lane is ordered.
    assert K.ready_unstaffed(model(live=15))["lanes"] == ALL_LANES[:1]
    # A roster that cannot count orders nothing and claims nothing is withheld.
    assert K.ready_unstaffed(model(live=None)) == {"clusters": [], "targets": [], "lanes": []}
    assert WN.lane_withheld(model(live=None)) == ""


@pytest.mark.parametrize(
    ("label", "load", "why"),
    [
        (
            "load above the CPU count",
            {"load1": 8.1, "cpus": 8, "mem_free": 0.5},
            "exceeds the 8 CPU(s)",
        ),
        ("memory below 15%", {"load1": 1.0, "cpus": 8, "mem_free": 0.149}, "14% of the memory"),
    ],
)
def test_a_loaded_host_orders_no_lane(label, load, why):
    cap = model(load=load)
    assert why in cap["lane_gate"], label
    assert K.ready_unstaffed(cap)["lanes"] == [], label
    assert WN.lane_order(cap) == ""
    assert WN.lane_withheld(cap).startswith("LANES WITHHELD: 5 free lane(s)")
    assert why in WN.lane_withheld(cap)


@pytest.mark.parametrize(
    "load",
    [{"load1": 8.0, "cpus": 8, "mem_free": 0.5}, {"load1": 1.0, "cpus": 8, "mem_free": 0.15}],
)
def test_control_a_host_at_the_bound_still_orders_the_lanes(load):
    cap = model(load=load)
    assert cap["lane_gate"] == ""
    assert K.ready_unstaffed(cap)["lanes"] == ALL_LANES
    assert WN.lane_withheld(cap) == ""


def test_a_withheld_lane_rides_an_order_that_has_other_content():
    cluster = {"id": "CL-A", "sigs": ["a1a1a1a1"], "head": "plan-a A1", "files": "a.py"}
    cap = {**model(load={"load1": 30.0, "cpus": 8, "mem_free": 0.5}), "free": [cluster]}
    assert K.ready_unstaffed(cap) == {"clusters": ["CL-A"], "targets": [], "lanes": []}
    text = K.staffing_text(cap, ME8)
    assert "CL-A" in text
    assert "STAFF LANES" not in text
    assert "LANES WITHHELD: 5 free lane(s)" in text
    assert "the 1-minute load average 30.0 exceeds the 8 CPU(s)" in text


# ---- the probe and the capacity model ------------------------------------------------------------


def test_host_load_reads_the_memory_share_and_names_what_it_cannot_read(tmp_path):
    meminfo = tmp_path / "meminfo"
    meminfo.write_text("MemTotal:       1000 kB\nMemAvailable:    250 kB\n", encoding="ascii")
    got = WN.host_load(meminfo)
    assert got["mem_free"] == 0.25
    assert got["cpus"] >= 1
    assert got["load1"] >= 0.0
    meminfo.write_text("MemTotal:       1000 kB\n", encoding="ascii")
    with pytest.raises(ValueError, match="no usable MemTotal and MemAvailable"):
        WN.host_load(meminfo)
    with pytest.raises(FileNotFoundError, match="absent"):
        WN.host_load(tmp_path / "absent")
    assert WN.lane_gate(None) == ""


def capacity(tmp_path, load):
    survey = tmp_path / "survey.md"
    survey.write_text(SURVEY, encoding="utf-8")
    rows = [
        {
            "round": "feedf00d",
            "session": ME8,
            "at": NOW.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "survey": str(survey),
        }
    ]
    return WN.capacity(
        rows,
        ME8,
        tmp_path,
        [],
        2,
        set,
        NOW,
        ready=list,
        mem_gb=lambda: 64.0,
        resolve=lambda _k, _r: None,
        agents=set,
        bound=set,
        settled=set,
        red=dict,
        overlap=lambda _c: {},
        sets_now=dict,
        plans_live=dict,
        load=load,
        verdict=lambda: {"verdict": "build"},
    )


def test_capacity_carries_the_lanes_and_the_gate(tmp_path):
    cap = capacity(tmp_path, lambda: dict(CALM))
    assert [ln["id"] for ln in cap["lanes"]] == ALL_LANES
    assert (cap["lane_gate"], cap["load"]) == ("", CALM)
    assert K.ready_unstaffed(cap)["lanes"] == ALL_LANES
    hot = capacity(tmp_path, lambda: {"load1": 31.9, "cpus": 8, "mem_free": 0.5})
    assert "31.9 exceeds the 8 CPU(s)" in hot["lane_gate"]
    assert K.ready_unstaffed(hot)["lanes"] == []


def test_a_load_probe_that_raises_is_named_and_withholds_nothing(tmp_path, capsys):
    def boom():
        raise OSError("no /proc here")

    WN._SAID.clear()
    cap = capacity(tmp_path, boom)
    assert cap["load"] is None
    assert "OSError: no /proc here" in cap["load_error"]
    assert "the host load probe failed" in capsys.readouterr().err
    assert K.ready_unstaffed(cap)["lanes"] == ALL_LANES
    assert "host load unknown: OSError: no /proc here" in WN.lane_order(cap)


# ---- effort `proof` asks for the hand-run checks alone (operator order 2026-12-23) ----


def proof_model(items=(), live_ids=()):
    """`model` with the live-target rows `capacity` reads from the same survey and items."""
    targets = WN.live_targets(SURVEY, set(), list(items), ME8, NOW, live_ids)
    return {**model(items=items, live_ids=live_ids), "targets": targets}


def test_the_drills_nobody_runs_are_owed_at_proof():
    """On 2026-12-23 about 255 hand-run checks stood still at `proof`, and the operator had to ask for them again and again."""
    assert WN.drills_owed(proof_model()) == ["bench", "hostinger"]
    row = {"target": "vm", "startable": 3, "drill": 3, "state": "unstaffed"}
    assert WN.drills_owed({"targets": [row], "live": 0}) == ["vm"]


@pytest.mark.parametrize(
    ("drill", "state"),
    [(0, "unstaffed"), (3, "staffed"), (3, "held")],
)
def test_control_proof_cycle_work_and_a_staffed_or_held_target_owe_no_drill(drill, state):
    row = {"target": "vm", "startable": 3, "drill": drill, "state": state}
    assert WN.drills_owed({"targets": [row], "live": 0}) == []


def test_a_runner_on_the_target_staffs_its_drill_lane_too():
    runner = item("r1", "runner:bench hand-run checks", ">", worker="w1")
    assert WN.drills_owed(proof_model(items=[runner], live_ids=("w1",))) == ["hostinger"]
