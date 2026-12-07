"""The writers-now mechanical ready verdict (operator order 2026-12-02: fix the writers-now analyzer and find why it missed the rest of the ready work).

Six rounds of 2026-12-02 (surveys 1148Z to 1414Z) never staffed PLAN-pricing-free-professional FP1-FP3, PLAN-pricing-billing-upgrade BU1-BU6 or PLAN-pricing-public-calculator PC3 and PC5, although `wl_boxready.ready_boxes` named them ready: the survey agent held them by its own reading (a prerequisite with only `[live]` and `[lead]` boxes left, a shared schema.ts, a tick owed) and a later survey dropped them, and `wl_writersnow.capacity` read only the survey's startable clusters. These tests pin both halves of the fix: `capacity` adds every ready box the survey left out (`missed_ready`), and `start_round` writes the verdict beside the survey for the survey agent. Each case has a control that keeps a box out for the right reason.
"""

from __future__ import annotations

import datetime
import importlib
import inspect
import os
import pathlib

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests.test_plan_gate import _plan_root

syspath.on_sys_path(plan_gate.STOP_DIR)
D = importlib.import_module("wl_plandeps")
WN = importlib.import_module("wl_writersnow")

ME = "d778be9d-0000-0000-0000-000000000000"
NOW = datetime.datetime(2026, 12, 2, 15, 0, tzinfo=datetime.UTC)
OPEN = {"why": "", "open": 40}
TICKED = "    (ticked) 2026-12-02T08:00:00Z by d778be9d: commit:abc1234567 the evidence line\n"


def _plan(boxes, depends="no-dep -- stands alone in this fixture"):
    return (
        "# PLAN\nStatus: approved\nOwner: d778be9d\nDepends-On: %s\nPriority: P2 -- seed\n"
        "Concurrency: parallel\nOwns: docs/{name}/**\n\n## Boxes\n%s" % (depends, boxes)
    )


# The pricing shape: plan-model and stripe-disable have landed their code and keep only a `[live]` receipt and a `[lead]` record edit; billing-upgrade waits on both and coupons waits on billing-upgrade.
MODEL = _plan("- [x] PM1 [writer] catalog\n" + TICKED + "- [ ] LP-bench [live] deploy to bench\n")
STRIPE = _plan(
    "- [x] SD1 [writer] removal\n"
    + TICKED
    + "- [ ] SD6 [lead] correction lines on the neighbouring plans\n"
    + "- [ ] SD-L1 [live] bench proof\n"
)
BILLING = _plan(
    "- [ ] BU1 [writer] billing profile\n- [ ] BU2 [writer] invoices\n"
    "- [ ] BL1 [live] eu bench proof\n",
    depends="PLAN-model.md, PLAN-stripe.md",
)
COUPONS = _plan(
    "- [ ] CP1 [writer] campaigns\n- [ ] CP-L1 [live] eu bench proof\n",
    depends="PLAN-model.md, PLAN-billing.md",
)
PLANS = {"model": MODEL, "stripe": STRIPE, "billing": BILLING, "coupons": COUPONS}
PROMOTED = ["model", "stripe", "billing", "coupons"]


def _sig(text, box_id):
    return next(b.sig for b in D.plan_boxes(text) if b.id == box_id)


BU1, BU2, CP1 = _sig(BILLING, "BU1"), _sig(BILLING, "BU2"), _sig(COUPONS, "CP1")
BUL1 = _sig(BILLING, "BL1")


def _survey(tmp, held_sigs=(), startable=(), rows=(), age_min=12):
    """A survey whose section 1 lists `rows` ((sig, group)), whose startable run names `startable` and whose blocked subsection holds `held_sigs`, the way the 1148Z survey held the pricing clusters."""
    table = "".join("| %s | box | %s | none | x |\n" % (s, g) for s, g in rows)
    start = "".join(
        "- **CL-S%d (sonnet)**: p %s. Files: s%d.py.\n" % (i, s, i) for i, s in enumerate(startable)
    )
    held = "".join(
        "- **CL-H%d (sonnet)**: p %s BLOCKED: plan edge and schema.ts ordering. Files: h.py.\n"
        % (i, s)
        for i, s in enumerate(held_sigs)
    )
    text = (
        "# survey\n\n## 1. Plan tables\n\n"
        "| sig8 | box | group | needs | evidence |\n|---|---|---|---|---|\n%s\n"
        "## 4. CODE boxes clustered by shared files\n\n### Startable now\n\n%s\n"
        "### Blocked behind other boxes\n\n%s" % (table, start, held)
    )
    path = pathlib.Path(tmp) / "survey.md"
    path.write_text(text, encoding="utf-8")
    stamp = NOW.timestamp() - age_min * 60
    os.utime(path, (stamp, stamp))
    at = (NOW - datetime.timedelta(minutes=age_min + 2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return [{"round": "feedf00d", "session": ME, "at": at, "survey": str(path)}]


# The one live agent: only an item leased to it staffs a cluster (operator ruling #48709b8c, F1).
LIVE = "a0f1e2d3c4b5a6978"


def _cap(root, rows, items=(), live=2, done=()):
    return WN.capacity(
        rows,
        ME,
        root,
        list(items),
        live,
        lambda: set(done),
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        agents=lambda: {LIVE},
        bound=set,
    )


def _ready_ids(facts):
    return {c["id"]: c["sigs"] for c in facts["free"] if c.get("ready")}


def test_the_pricing_chain_is_ready_by_the_machine(tmp_path):
    """The verdict the survey ignored: billing-upgrade's writer boxes are ready (its prerequisites keep only `[live]` and `[lead]` boxes), and coupons waits on billing-upgrade's open writer boxes."""
    root = _plan_root(tmp_path, PLANS, PROMOTED)
    ready, skipped = WN.promoted_ready(root, [])
    assert [(pathlib.Path(b.rel).name, b.id) for b in ready] == [
        ("PLAN-billing.md", "BU1"),
        ("PLAN-billing.md", "BU2"),
    ]
    assert [(s.id, "PLAN-billing.md" in s.why) for s in skipped] == [("CP1", True)]


def test_capacity_adds_the_ready_boxes_a_survey_held_or_dropped(tmp_path):
    root = _plan_root(tmp_path, PLANS, PROMOTED)
    # BU1 held by the survey's own reading, BU2 dropped from every table: both come back as one READY cluster, and the refill fires.
    rows = _survey(tmp_path, held_sigs=[BU1], rows=[(BU1, "CODE"), (CP1, "CODE")])
    got = _cap(root, rows)
    assert _ready_ids(got) == {"READY-billing": [BU1, BU2]}
    assert got["missed"] == 2
    assert WN.assess(False, OPEN, got) == ("refill", "")
    shown = WN.refill_fields(got, ME[:8])["rows"]
    assert "READY-billing %s %s" % (BU1, BU2) in shown
    assert "PLAN-billing.md BU1 BU2" in shown


def test_control_a_ready_box_the_survey_already_staffs_or_routes_elsewhere_is_not_repeated(
    tmp_path,
):
    root = _plan_root(tmp_path, PLANS, PROMOTED)
    # BU1 sits in a startable cluster an item of this session staffs; BU2 the survey routed to PRESENT: nothing is missed, and with no free cluster left the old survey is exhausted.
    rows = _survey(tmp_path, startable=[BU1], rows=[(BU1, "CODE"), (BU2, "PRESENT")])
    staffed = {
        "id": "1",
        "state": ">",
        "owner": ME,
        "text": "CL-S0 writer %s" % BU1,
        "worker": LIVE,
    }
    got = _cap(root, rows, items=[staffed])
    assert _ready_ids(got) == {}
    assert got["missed"] == 0
    assert WN.assess(False, OPEN, got)[0] == "due"
    # A ticked box and a box an item leased to a live agent names are not missed either.
    rows = _survey(tmp_path, rows=[(BU1, "CODE"), (BU2, "CODE")])
    named = {"id": "2", "state": ">", "owner": ME, "text": "brief %s" % BU2, "worker": LIVE}
    got = _cap(root, rows, items=[named], done=[BU1])
    assert _ready_ids(got) == {}
    # An open note naming the box is not a writer: the box is missed work (operator ruling #48709b8c, F1).
    got = _cap(root, rows, items=[{**named, "state": " ", "worker": ""}], done=[BU1])
    assert [s for sigs in _ready_ids(got).values() for s in sigs] == [BU2]


def test_control_a_prerequisite_with_an_open_writer_box_keeps_the_dependent_held(tmp_path):
    """The control the fix must not break: stripe-disable still holds a `[writer]` box, so billing-upgrade's writer boxes stay held and no READY cluster is named."""
    stripe = STRIPE + "- [ ] SD7 [writer] the last removal\n"
    root = _plan_root(tmp_path, {**PLANS, "stripe": stripe}, PROMOTED)
    ready, skipped = WN.promoted_ready(root, [])
    assert [b.id for b in ready] == ["SD7"]
    assert {s.id for s in skipped if "PLAN-stripe.md" in s.why} == {"BU1", "BU2"}
    rows = _survey(tmp_path, held_sigs=[BU1], rows=[(BU1, "CODE")])
    assert list(_ready_ids(_cap(root, rows))) == ["READY-stripe"]


def test_a_live_box_downstream_still_waits(tmp_path):
    """Only `[writer]` boxes are freed: the dependent plan's own live box is never a ready box."""
    root = _plan_root(tmp_path, PLANS, PROMOTED)
    ready, skipped = WN.promoted_ready(root, [])
    assert BUL1 not in {b.sig for b in ready}
    assert BUL1 not in {s.sig for s in skipped}


def test_a_ready_read_that_raises_leaves_the_survey_verdict_standing(tmp_path):
    rows = _survey(tmp_path, startable=["a1a1a1a1"], rows=[("a1a1a1a1", "CODE")])

    def boom():
        raise OSError("plan tree unreadable")

    got = WN.capacity(
        rows,
        ME,
        tmp_path,
        [],
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        ready=boom,
    )
    assert [c["id"] for c in got["free"]] == ["CL-S0"]
    assert got["ready_error"].startswith("OSError: plan tree unreadable")


def test_no_queue_reads_no_graph(tmp_path):
    assert WN.promoted_ready(tmp_path, []) == ([], [])


def test_start_round_writes_the_ready_verdict_beside_the_survey(tmp_path):
    root = _plan_root(tmp_path, PLANS, PROMOTED)
    survey = tmp_path / "writers-now" / "1121-1-20261202T1500Z.md"
    row, _text = WN.start_round(root, ME[:8], str(survey), NOW, [], [], lambda _since: [])
    path = tmp_path / "writers-now" / "1121-1-20261202T1500Z-ready.md"
    assert row["ready"] == str(path)
    assert row["ready_count"] == 2
    text = path.read_text(encoding="utf-8")
    assert "## READY (2)" in text
    assert "## HELD (1)" in text
    assert "| PLAN-billing.md | %s |" % BU1 in text
    assert "| PLAN-coupons.md | %s | CP1 | waits on PLAN-billing.md" % CP1 in text


def test_the_ready_file_tables_the_bound_boxes_apart_from_held():
    """PLAN-box-lease-binding BB3: the ready file lists `## IN-FLIGHT` and `## LANDED-AWAITING-TICK` beside READY and HELD, each bound box once, under its own table; the brief says a box in either is never CODE and never PRESENT."""
    boxready = importlib.import_module("wl_boxready")
    rel = "agent/plans/PLAN-billing.md"
    skipped = [
        boxready.Skip(
            rel, BU1, "BU1", "in flight: lease L1, 1 unlanded commit(s): land", "IN-FLIGHT"
        ),
        boxready.Skip(rel, BU2, "BU2", "landed, awaiting tick: abc: judge", "LANDED-AWAITING-TICK"),
        boxready.Skip(rel, CP1, "CP1", "waits on PLAN-billing.md"),
    ]
    text = WN.render_ready([], skipped, "feedf00d")
    assert "## IN-FLIGHT (1)" in text
    assert "## LANDED-AWAITING-TICK (1)" in text
    assert "## HELD (1)" in text
    assert "never CODE and never PRESENT" in text
    flight = text.split("## IN-FLIGHT (1)")[1].split("## LANDED-AWAITING-TICK")[0]
    landed = text.split("## LANDED-AWAITING-TICK (1)")[1].split("## HELD")[0]
    held = text.split("## HELD (1)")[1]
    assert "| PLAN-billing.md | %s | BU1 | in flight: lease L1" % BU1 in flight
    assert "| PLAN-billing.md | %s | BU2 | landed, awaiting tick" % BU2 in landed
    assert BU1 not in held
    assert BU2 not in held
    assert CP1 in held
    # Control: a Skip with no state stays under HELD.
    plain = WN.render_ready([], [boxready.Skip(rel, BU1, "BU1", "x")], "feedf00d")
    assert "## IN-FLIGHT (0)" in plain
    assert "## HELD (1)" in plain


def test_a_cluster_whose_only_unticked_sig_is_settled_is_not_free(tmp_path):
    """PLAN-box-lease-binding BB3: `capacity` drops a settled sig (LANDED-AWAITING-TICK, or JUDGED-PARTIAL owing no code) from every cluster's unticked sigs, so a cluster left with none is not free and a cluster with another unticked sig carries only that one. The control, nothing settled, frees both."""
    root = _plan_root(tmp_path, PLANS, PROMOTED)
    rows = _survey(
        tmp_path,
        startable=[BU1, "%s %s" % (BU2, CP1)],
        rows=[(BU1, "CODE"), (BU2, "CODE"), (CP1, "CODE")],
    )

    def cap(settled):
        return WN.capacity(
            rows,
            ME,
            root,
            [],
            2,
            set,
            now=NOW,
            sig_now=lambda: None,
            mem_gb=lambda: None,
            agents=lambda: {LIVE},
            bound=set,
            settled=lambda: set(settled),
            ready=list,
        )

    got = {c["id"]: c["sigs"] for c in cap({BU1, BU2})["free"]}
    assert got == {"CL-S1": [CP1]}
    control = {c["id"]: c["sigs"] for c in cap(())["free"]}
    assert control == {"CL-S0": [BU1], "CL-S1": [BU2, CP1]}
    # A settled read that raises settles nothing and is named.
    broken = WN.capacity(
        rows,
        ME,
        root,
        [],
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        agents=lambda: {LIVE},
        bound=set,
        settled=lambda: (_ for _ in ()).throw(RuntimeError("no git")),
        ready=list,
    )
    assert "settled: RuntimeError: no git" in broken["staffing_error"]
    assert {c["id"] for c in broken["free"]} == {"CL-S0", "CL-S1"}


def test_settled_sigs_reads_the_binding_states():
    audit = importlib.import_module("wl_boxaudit")
    rel = "agent/plans/PLAN-billing.md"
    rows = {
        (rel, "a1a1a1a1"): {"state": audit.LANDED_AWAITING_TICK, "sig": "a1a1a1a1"},
        (rel, "a2a2a2a2"): {"state": audit.JUDGED_PARTIAL, "sig": "a2a2a2a2", "owed": "live"},
        (rel, "a3a3a3a3"): {"state": audit.JUDGED_PARTIAL, "sig": "a3a3a3a3", "owed": "code"},
        (rel, "b1b1b1b1"): {"state": audit.IN_FLIGHT, "sig": "b1b1b1b1", "lease": "L"},
    }
    # IN-FLIGHT staffs (`bound_sigs`), a code remainder is ready work: neither is settled.
    assert WN.settled_sigs(rows) == {"a1a1a1a1", "a2a2a2a2"}
    assert WN.settled_sigs(None) == set()


def test_the_skill_names_the_ready_file_beside_the_survey_and_states_the_rule():
    commands = pathlib.Path(plan_gate.STOP_DIR).parents[1] / "commands"
    text = (commands / "writers-now.md").read_text(encoding="utf-8")
    assert "-ready.md" in text
    # The compiler of step 0 writes the verdict beside the survey and reads it as its rule 7 and 8 input; no agent is handed the file any more.
    assert "the mechanical ready verdict of `wl_boxready.ready_boxes`" in text
    assert "satisfies `Depends-On:` for downstream `[writer]` boxes" in text
    assert "downstream live boxes still wait" in text


# ---- the survey layout every round of 2026-12-02 wrote ---------------------------------
#
# `## CODE boxes clustered by shared files` with no `4.`, `### STARTABLE now (not staffed, blockers closed)` and table rows: `parse_survey` read none of the seven surveys of that day, so `capacity` was `read: False` all day and neither the refill nor the exhaustion check could fire.
TABLE_SURVEY = """# survey

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| a1a1a1a1 | A1 [writer] | CODE | none | x |
| b1b1b1b1 | B1 [writer] | CODE | none | x |
| c1c1c1c1 | C1 [writer] | CODE | none | x |
| d1d1d1d1 | D1 [live] | LIVE-BENCH | none | x |

## CODE boxes clustered by shared files

### STARTABLE now (not staffed, blockers closed)

| id | plan | boxes (open) | EXACT files | state | model | shared-with |
|---|---|---|---|---|---|---|
|  CL-p1.1a | PLAN-a.md | a1a1a1a1 | docs/b1b1b1b1.txt | startable now | sonnet | CL-p1.1a |
| CL-RV | review 0badc0de.1 (box none) | x.py | startable | sonnet | - |

### BLOCKED behind other boxes (blockers re-derived)

| id | plan | boxes | blocked by (open now) | state |
|---|---|---|---|---|
| CL-p2.2a | PLAN-b.md | b1b1b1b1 | BOX:PLAN-c#c1c1c1c1 | blocked |

### The five best startable CODE clusters

| id | boxes |
|---|---|
| CL-p1.1a | a1a1a1a1 |
"""


def _plant(tmp, text):
    path = pathlib.Path(tmp) / "survey.md"
    path.write_text(text, encoding="utf-8")
    stamp = NOW.timestamp() - 12 * 60
    os.utime(path, (stamp, stamp))
    return [{"round": "r", "session": ME, "at": "2026-12-02T14:46:00Z", "survey": str(path)}]


def test_the_unnumbered_table_layout_parses():
    clusters, _sigs = WN.parse_survey(TABLE_SURVEY)
    assert [(c["id"], c["sigs"], bool(c.get("review"))) for c in clusters] == [
        ("CL-p1.1a", ["a1a1a1a1"], False),
        ("CL-RV", [], True),
    ]
    held = WN.held_clusters(TABLE_SURVEY, WN.survey_rows(TABLE_SURVEY))
    assert [(h["id"], h["own"], h["blockers"]) for h in held] == [
        ("CL-p2.2a", ["b1b1b1b1"], ["c1c1c1c1"])
    ]
    # CONTROL: the files column's 8-hex word is never a box.
    assert "b1b1b1b1" not in clusters[0]["sigs"]


def test_the_held_table_cluster_frees_once_its_blocker_closes(tmp_path):
    rows = _plant(tmp_path, TABLE_SURVEY)

    def cap(done, opened):
        return WN.capacity(
            rows,
            ME,
            tmp_path,
            [],
            2,
            lambda: set(done),
            now=NOW,
            sig_now=lambda: None,
            mem_gb=lambda: None,
            open_sigs=lambda: set(opened),
            ready=list,
        )

    got = cap({"c1c1c1c1"}, {"a1a1a1a1", "b1b1b1b1"})
    assert got["read"]
    assert [c["id"] for c in got["free"]] == ["CL-p1.1a", "CL-RV", "CL-p2.2a"]
    # CONTROL: the blocker still open keeps it held.
    got = cap(set(), {"a1a1a1a1", "b1b1b1b1", "c1c1c1c1"})
    assert [c["id"] for c in got["free"]] == ["CL-p1.1a", "CL-RV"]


def test_an_unreadable_section_4_still_carries_the_ready_boxes(tmp_path):
    root = _plan_root(tmp_path, PLANS, PROMOTED)
    rows = _plant(tmp_path, "# survey\n\n| %s | BU1 | CODE | none | x |\n" % BU1)
    got = _cap(root, rows)
    assert got["layout"]
    assert got["read"]
    assert _ready_ids(got) == {"READY-billing": [BU1, BU2]}
    # CONTROL: with nothing ready the unreadable survey stays unknown, never an empty survey.
    got = WN.capacity(
        rows, ME, root, [], 2, set, now=NOW, sig_now=lambda: None, mem_gb=lambda: None, ready=list
    )
    assert not got["read"]
    assert got["free"] == []


# The cli-approval-tap shape: the plan header names one box of a prerequisite whose writer box is still open. A plan-level edge gates every box that states no `Depends on:` clause of its own (operator ruling R4 of 2026-11-09), so the scope is carried by the boxes: a box that states `Depends on: none` or its own ids starts now, and only the box naming the prerequisite waits.
PREREQ = _plan("- [ ] PU2 [writer] sender\n")
SCOPED = _plan(
    "- [x] AP1 [writer] vocabulary\n" + TICKED + "- [ ] AP2 [writer] table. Depends on: none.\n"
    "- [ ] AP3 [writer] page. Depends on: AP2.\n"
    "- [ ] AP11 [writer] delivery. Depends on: PLAN-prereq.md#PU2.\n",
    depends="PLAN-prereq.md#PU2 -- only box AP11 reads it",
)
UNSCOPED = _plan(
    "- [x] AP1 [writer] vocabulary\n" + TICKED + "- [ ] AP2 [writer] table\n"
    "- [ ] AP11 [writer] delivery\n",
    depends="PLAN-prereq.md#PU2 -- only box AP11 reads it",
)


def test_a_dependency_scoped_to_one_box_leaves_the_other_boxes_ready(tmp_path):
    root = _plan_root(tmp_path, {"prereq": PREREQ, "scoped": SCOPED}, ["prereq", "scoped"])
    ready, skipped = WN.promoted_ready(root, [])
    assert [b.id for b in ready if "scoped" in b.rel] == ["AP2"]
    held = {s.id: s.why for s in skipped if "scoped" in s.rel}
    assert "PLAN-prereq.md#PU2" in held["AP11"]
    assert "AP2" in held["AP3"]


def test_a_dependency_stated_only_in_the_header_gates_every_box(tmp_path):
    root = _plan_root(tmp_path, {"prereq": PREREQ, "unscoped": UNSCOPED}, ["prereq", "unscoped"])
    ready, skipped = WN.promoted_ready(root, [])
    assert [b.id for b in ready if "unscoped" in b.rel] == []
    assert {s.id for s in skipped if "unscoped" in s.rel} == {"AP2", "AP11"}


# ---- review 7d8f46bb.1-.3: the round record survives a verdict that raises, a filtered round is scoped, one contract per keyword ----


def test_a_verdict_that_raises_still_records_the_round(tmp_path):
    """7d8f46bb.1: the seeds file was written and the round row lost when `ready_boxes` raised; now the row lands with `ready_error` and the ready file names the error."""
    survey = tmp_path / "writers-now" / "1121-1-20261203T1100Z.md"

    def boom():
        raise ValueError("graph cycle")

    row, _text = WN.start_round(
        tmp_path, ME[:8], str(survey), NOW, [], [], lambda _s: [], verdict=boom
    )
    assert row["ready_error"].startswith("ValueError: graph cycle")
    assert row["ready_count"] == 0
    assert WN.read_rounds(tmp_path)[-1]["round"] == row["round"]
    text = (tmp_path / "writers-now" / "1121-1-20261203T1100Z-ready.md").read_text("utf-8")
    assert "READ ERROR" in text
    assert "graph cycle" in text
    # CONTROL: a verdict that reads records no error.
    row, _text = WN.start_round(
        tmp_path,
        ME[:8],
        str(tmp_path / "writers-now" / "b.md"),
        NOW,
        [],
        [],
        lambda _s: [],
        verdict=lambda: ([], []),
    )
    assert "ready_error" not in row


def test_start_round_takes_the_pair_verdict_and_capacity_the_list():
    """7d8f46bb.3: `start_round`'s keyword is `verdict` (a (ready, held) pair), `capacity`'s is `ready` (the list), so one callable cannot be handed to both under one name."""
    assert "ready" not in inspect.signature(WN.start_round).parameters
    assert "verdict" in inspect.signature(WN.start_round).parameters
    assert "ready" in inspect.signature(WN.capacity).parameters


def test_a_filtered_survey_does_not_count_the_other_plans_as_dropped(tmp_path):
    """7d8f46bb.2: a round narrowed to one plan lists only that plan; another plan's ready writer box is outside its scope, not dropped."""
    stripe = STRIPE + "- [ ] SD7 [writer] the last removal\n"
    model = MODEL + "- [ ] PM2 [writer] the next catalog\n"
    root = _plan_root(tmp_path, {**PLANS, "stripe": stripe, "model": model}, PROMOTED)
    rows = _survey(tmp_path, rows=[(BU1, "CODE")])
    path = pathlib.Path(rows[0]["survey"])
    stamp = path.stat().st_mtime
    path.write_text("# survey of PLAN-model.md\n" + path.read_text("utf-8"), encoding="utf-8")
    os.utime(path, (stamp, stamp))
    assert list(_ready_ids(_cap(root, rows))) == ["READY-model"]
    # CONTROL: a survey naming no ready plan at all keeps every ready box (an unscoped survey, the 1414Z drop).
    rows = _survey(tmp_path, rows=[(BU1, "CODE")])
    assert sorted(_ready_ids(_cap(root, rows))) == ["READY-model", "READY-stripe"]


def test_a_review_cluster_is_staffed_by_an_in_flight_item_naming_its_findings_before_the_round(
    tmp_path,
):
    """An in-flight item written before the round began still staffs a review cluster when it names every finding id; a rerun of the final write records a new round after it."""
    rows = _plant(tmp_path, TABLE_SURVEY)

    def free_ids(items):
        got = WN.capacity(
            rows,
            ME,
            tmp_path,
            items,
            2,
            set,
            now=NOW,
            sig_now=lambda: None,
            mem_gb=lambda: None,
            open_sigs=lambda: {"a1a1a1a1", "b1b1b1b1", "c1c1c1c1"},
            ready=list,
        )
        return [c["id"] for c in got["free"]]

    early = "2026-12-02T14:00:00Z"
    staffing = {
        "id": "i1",
        "owner": ME,
        "state": ">",
        "first": early,
        "text": "fix 0badc0de.1 in a lease",
    }
    assert "CL-RV" not in free_ids([staffing])
    # A finding id that ends a sentence still names the finding (7befbc1e.1); 0badc0de.10 does not name 0badc0de.1.
    assert "CL-RV" not in free_ids([{**staffing, "text": "fix 0badc0de.1."}])
    assert "CL-RV" in free_ids([{**staffing, "text": "fix 0badc0de.10 in a lease"}])
    # CONTROL: an item naming another finding, or one no longer in flight, leaves the cluster free.
    assert "CL-RV" in free_ids([{**staffing, "text": "fix 0badc0de.2 in a lease"}])
    assert "CL-RV" in free_ids([{**staffing, "state": "x"}])
