"""The writers-now survey compiler, `wl_survey.py` (operator ruling ASKED:2026-12-04T05:47Z, writer W2).

One fixture plan holds one box per rule of the compiler's rule order, and every test compiles it with the readers that need git or a session (the lease bindings, the lease trees, the `Needs:` probes) handed in, so the plan text, the queue and the dependency graph are read by the real `wl_boxready`, `wl_plandeps` and `wl_planrec`.

THE CONTROLS. A READY box with a binding is never CODE-START; a `[lead]` box that names a live target is UNSURE; two compiles of one state give identical bytes and one state_sig; the state_sig moves on a tick, a new lease commit, a closed blocker and an expired hold, and stands still when only the clock moves; the rendered survey is read back by `wl_writersnow.parse_survey`, `survey_rows`, `held_clusters` and `wl_armed.survey_rows`; a cached judgment replays until its key (plan, sig, block hash, binding state) changes.
"""

from __future__ import annotations

import datetime
import importlib
import json
import pathlib
import re
import subprocess

import pytest
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests.test_plan_gate import _plan_root

syspath.on_sys_path(plan_gate.STOP_DIR)
D = importlib.import_module("wl_plandeps")
B = importlib.import_module("wl_boxready")
WN = importlib.import_module("wl_writersnow")
BA = importlib.import_module("wl_boxaudit")
ARMED = importlib.import_module("wl_armed")
S = importlib.import_module("wl_survey")

ME = "d778be9d-0000-0000-0000-000000000000"
NOW = datetime.datetime(2026, 12, 4, 6, 0, tzinfo=datetime.UTC)
TICKED = "    (ticked) 2026-12-04T05:00:00Z by d778be9d: commit:abc1234567 the evidence line\n"
REL = "agent/plans/PLAN-fx.md"

HEAD = (
    "# PLAN\nStatus: approved\nOwner: d778be9d\nDepends-On: no-dep -- stands alone in this fixture\n"
    "Priority: P2 -- seed\nConcurrency: parallel\nOwns: docs/fx/**, private/account/src/fx.ts, private/renet/pkg/fx.go\n"
    "Live-Proof: bench, hostinger, vm -- the fixture's live-proof boxes are recorded on all three\n\n## Boxes\n"
)
# One box per rule, in rule order. The ids are what the tests look rows up by.
BOXES = {
    "R1": "- [ ] R1 [writer] the retired route in `docs/fx/r1.py`\n"
    "  (corrected 2026-12-03, ruling #4811e670) Superseded: the chat already judges it; closed by the ruling.\n",
    "G1": "- [ ] G1 [live] the worker answers on the released channel\n"
    "  (corrected 2026-12-03) GitHub-only: CD -- only the release pipeline deploys this worker anywhere\n",
    "T1": "- [ ] T1 [live] seven days of the released channel with no page\n"
    "  (corrected 2026-12-03) GitHub-only: soak -- calendar time on a released channel, no local twin\n",
    "O1": "- [ ] O1 [operator] decide the price of the second seat\n",
    "LP": "- [ ] LP-bench [live] the bench receipt of the fixture plan\n"
    "  - Accept: `live-proof bench account-smoke`\n",
    "L2": "- [ ] L2 [hostinger] run the timer once on the machine\n"
    "  - Accept: `live-proof hostinger timer-once`\n",
    "L3": "- [ ] L3 [live] the suite passes on the branch\n"
    "  (corrected 2026-12-03) Local-route: vm-check -- the fleet proves it through the changed suites\n",
    "L4": "- [ ] L4 [live] read the answer and record it\n",
    "L5": "- [ ] L5 [fleet] the drill passes on the fleet\n  - Accept: `live-proof vm fleet-drill`\n",
    "W1": "- [ ] W1 [writer] the parser in `docs/fx/w1.py`\n",
    "W2": "- [ ] W2 [writer] the store in `docs/fx/w2.py`\n"
    "  - Accept: `pytest docs/fx/test_w2.py` rc 0\n",
    "W3": "- [ ] W3 [writer] Conditional: only if the spike says no, the fallback in `docs/fx/w3.py`\n",
    "W4": "- [ ] W4 [writer] the reader in `docs/fx/w4.py`. Depends on: W2\n",
    "W5": "- [ ] W5 [writer] the printer in `docs/fx/w5.py`. Depends on: W1\n",
    "W6": "- [ ] W6 [writer] the new gate in `docs/fx/new_gate.py`\n",
    "W7": "- [ ] W7 [writer] one more case in `docs/fx/exists.py`\n"
    "  - the case covers the empty list\n",
    "W8": "- [ ] W8 [writer] the second gate in `docs/fx/second_gate.py`\n",
    "W9": "- [ ] W9 [writer] the summary in `docs/fx/w9.py`. Depends on: L2\n",
    "D1": "- [ ] D1 [lead] close the plan record and move the file\n",
    "D2": "- [ ] D2 [lead] deploy the branch to bench and read the result\n",
    "U1": "- [ ] U1 a thing nobody tagged\n",
}


def _plan(boxes=None):
    return HEAD + "".join((boxes or BOXES).values())


def _sig(text, box_id):
    return next(b.sig for b in D.plan_boxes(text) if b.id == box_id)


def _sigs(text=None):
    text = text or _plan()
    return {("LP" if b.id == "LP-bench" else b.id): b.sig for b in D.plan_boxes(text)}


SIG = _sigs()


def _no(*_args):
    return False


PROBE = B.NeedsProbe(vmcheck=_no, bench=_no, pushed=_no)


def _bind(state, box_id, **extra):
    row = {"state": state, "plan": REL, "sig": SIG[box_id], "lease": "", "commits": 0, "landed": []}
    row.update(extra)
    return (REL, SIG[box_id]), row


def _bindings(w1_commits=1):
    return dict(
        [
            _bind("IN-FLIGHT", "W1", lease="fx-lease-1", commits=w1_commits, status="live"),
            _bind("LANDED-AWAITING-TICK", "W2", landed=["a" * 40]),
            _bind("LANDED-AWAITING-TICK", "W8", landed=["b" * 40]),
        ]
    )


@pytest.fixture
def root(tmp_path):
    out = _plan_root(tmp_path, {"fx": _plan()}, ["fx"])
    (tmp_path / "docs" / "fx").mkdir(parents=True)
    (tmp_path / "docs" / "fx" / "exists.py").write_text("x = 1\n", encoding="utf-8")
    return out


def _compile(root, **kw):
    args = {
        "session": ME,
        "items": [],
        "bindings": _bindings(),
        "seeds": [],
        "judgments": [],
        "now": NOW,
        "probe": PROBE,
        "trees": [],
    }
    args.update(kw)
    return S.compile_survey(root, **args)


def _row(model, box_id, sigs=None):
    return model.row(REL, (sigs or SIG)[box_id])


def _rewrite(root, boxes):
    text = _plan(boxes)
    (pathlib.Path(root) / REL).write_text(text, encoding="utf-8")
    return _sigs(text)


# ---- one fixture box per rule ---------------------------------------------------

RULES = [
    ("R1", "CLOSED-BY-RULING", "1-"),
    ("G1", "GITHUB", "2-"),
    ("T1", "TIME", "2-"),
    ("O1", "OPERATOR", "3-"),
    ("LP", "LIVE-BENCH", "4-"),
    ("L2", "LIVE-HOSTINGER", "4-"),
    ("L3", "VMCHECK-SUITE", "4-"),
    ("L5", "LIVE-VM", "4-"),
    ("W1", "IN-LEASE", "5-"),
    ("W2", "LANDED-UNTICKED", "5-"),
    ("W3", "UNSURE", "6-"),
    ("W5", "HELD", "7-"),
    ("W9", "HELD", "7-"),
    ("W4", "CODE-START", "8-"),
    ("W6", "CODE-START", "8-"),
    ("W7", "UNSURE", "8-"),
    ("D1", "CODE-LEAD", "9-"),
    ("D2", "UNSURE", "9-"),
    ("U1", "UNSURE", "10-"),
]


@pytest.mark.parametrize(("box", "cls", "rule"), RULES)
def test_each_rule_classes_its_fixture_box(root, box, cls, rule):
    row = _row(_compile(root), box)
    assert (row.cls, row.rule[: len(rule)]) == (cls, rule), row


def test_every_open_box_has_exactly_one_row_and_the_rule_is_in_the_evidence(root):
    model = _compile(root)
    assert sorted(r.sig for r in model.rows) == sorted(SIG.values())
    assert all(r.rule and r.rule in r.evidence for r in model.rows)


def test_a_live_tag_with_no_readable_target_and_no_accept_is_a_hand_drill_on_no_target(root):
    row = _row(_compile(root), "L4")
    assert (row.cls, row.rule, row.drill_on) == ("HAND-DRILL", "4-accept-route", ""), row
    assert "names no target" in row.evidence


def test_a_binding_annotates_a_live_box_and_never_changes_its_group(root):
    bound = dict([*_bindings().items(), _bind("LANDED-AWAITING-TICK", "L2", landed=["c" * 40])])
    row = _row(_compile(root, bindings=bound), "L2")
    assert row.cls == "LIVE-HOSTINGER"
    assert "code landed" in row.evidence


def test_a_landed_box_reads_local_or_live_from_its_accept(root):
    assert _row(_compile(root), "W2").accept == "local"
    boxes = dict(BOXES)
    boxes["W2"] = (
        "- [ ] W2 [writer] the store in `docs/fx/w2.py`\n"
        "  - Accept: `live-proof bench account-health` reads VERIFIED\n"
    )
    sigs = _rewrite(root, boxes)
    assert _row(_compile(root), "W2", sigs).accept == "live"


# ---- the accept route: a VM box is LIVE-VM only when the proof cycle can collect it ---------

VM_BOXES = {
    "V1": "- [ ] V1 [fleet] the second drill passes on the fleet\n  - Accept: `live-proof vm fleet-drill`\n",
    "V2": "- [ ] V2 [vm] the changed suites pass on the fleet\n"
    "  - Accept: `npm run vm:check -- --changed` rc 0 with a VERIFIED receipt\n",
    "V3": "- [ ] V3 [live] the fleet renet build answers the tenant probe\n"
    "  - Accept: `./run.sh enterprise proof renet --bench` rc 0.\n",
    "V4": "- [ ] V4 [ops] the setup upgrades renet on an ops VM\n"
    "  - Accept: on an ops VM, `./rdc.sh machine setup <vm>` rc 0\n",
    "V5": "- [ ] V5 [bench] the account answers on bench\n"
    "  - Accept: `live-proof bench account-health` reads VERIFIED\n",
}


def _vm_model(root, **kw):
    sigs = _rewrite(root, {**BOXES, **VM_BOXES})
    return _compile(root, **kw), sigs


def test_a_vmcheck_accept_is_owed_to_the_receipt_and_counts_toward_the_vm_lane(root):
    """The proof cycle collects only `Accept: live-proof <target> <check>` lines, and `vm` is the lane that writes the vm:check receipt, not a recorder target: a box whose accept is `npm run vm:check` is owed to that receipt and stays out of the LIVE-VM queue (worklist #e1ff7b2e), while the compiled `## Staffing` table counts it under vm (operator ruling ASKED:2026-12-17T05:50Z); the section 1 fallback still raises no demand for it."""
    model, sigs = _vm_model(root)
    row = _row(model, "V2", sigs)
    assert row.cls == "VMCHECK-SUITE", row
    assert row.target == ""
    queued = {s for _o, _p, s in model.targets["vm"]["queue"]}
    assert sigs["V2"] not in queued
    assert model.targets["vm"]["vmcheck"] >= 1
    rows = WN.survey_rows(S.render(model))
    assert rows[sigs["V2"]][0] == "VMCHECK-SUITE"
    assert rows[sigs["V2"]][0] in WN.NOT_WRITER_GROUPS
    counts = WN.target_counts({sigs["V2"]: rows[sigs["V2"]]}, set())
    assert counts == {t: {} for t in WN.LIVE_TARGETS}


def test_a_live_proof_vm_accept_stays_live_vm(root):
    model, sigs = _vm_model(root)
    row = _row(model, "V1", sigs)
    assert (row.cls, row.target) == ("LIVE-VM", "vm")
    assert sigs["V1"] in {s for _o, _p, s in model.targets["vm"]["queue"]}


def test_a_vm_accept_is_live_vm_when_the_plan_declares_vm(root):
    """`proof_cycle.collect_boxes` applies `cycle_accept` to vm like every recorder target, so a vm box is LIVE-VM under a plan whose Live-Proof: declares vm (the fixture declares bench, hostinger and vm); the undeclared case is test_a_vm_live_proof_box_is_live_vm_only_when_its_plan_declares_vm."""
    model, sigs = _vm_model(root)
    assert "Live-Proof: bench, hostinger, vm" in HEAD
    row = _row(model, "V1", sigs)
    assert (row.cls, row.target) == ("LIVE-VM", "vm"), row


def test_a_bench_accept_goes_to_bench(root):
    """A `live-proof bench` accept the cycle collects is LIVE-BENCH; an `enterprise proof ... --bench` accept has no live-proof check, so the cycle never runs it and it is a hand drill on bench, whatever target the box text names (worklist #4a985ab0)."""
    model, sigs = _vm_model(root)
    assert _row(model, "V5", sigs).cls == "LIVE-BENCH"
    v3 = _row(model, "V3", sigs)
    assert (v3.cls, v3.target, v3.drill_on) == ("HAND-DRILL", "", "bench"), v3
    assert sigs["V3"] not in {s for _o, _p, s in model.targets["bench"]["queue"]}


def test_a_hand_run_ops_vm_command_is_a_hand_drill_with_no_runner(root):
    model, sigs = _vm_model(root)
    row = _row(model, "V4", sigs)
    assert (row.cls, row.target) == ("HAND-DRILL", ""), row
    text = S.render(model)
    assert WN.survey_rows(text)[sigs["V4"]][0] == "HAND-DRILL"
    assert "### HAND-DRILL (3 boxes)" in text
    assert "### VMCHECK-SUITE (2 boxes)" in text


# ---- the accept route on bench, hostinger and prod: a runner demand only for a box the cycle collects ----

TARGET_BOXES = {
    "B1": "- [ ] B1 [bench] the license renews on bench\n"
    "  - Accept: `./rdc.sh --config eu-bench license renew` rc 0\n",
    "B2": "- [ ] B2 [hostinger] the backup timer fires on the machine\n"
    "  - Accept: `bash .ci/scripts/drills/backup-timer.sh hostinger` rc 0\n",
    "B3": "- [ ] B3 [prod] the health page answers on production\n"
    "  - Accept: `curl -fsS %s/health` rc 0\n" % ACCOUNT_DEFAULT_ORIGIN,
    "B4": "- [ ] B4 [bench] the changed suites pass before the bench deploy\n"
    "  - Accept: `npm run vm:check -- --changed` rc 0\n",
    "B5": "- [ ] B5 [prod] the production receipt of the fixture plan\n",
}


def _target_model(root, **kw):
    sigs = _rewrite(root, {**BOXES, **TARGET_BOXES})
    return _compile(root, **kw), sigs


def test_a_bench_box_with_an_rdc_accept_is_a_hand_drill_that_raises_the_bench_demand(root):
    """The proof cycle collects only `Accept: live-proof <target> <check>` lines, on every target: a bench box run by an `rdc` verb is a hand drill, names bench in its row, and leaves the bench queue (worklist #e9703eb7). It still raises the bench demand (operator order ASKED:2026-12-17T13:26Z): a per-target runner works the `### HAND-DRILL` list, so the compiled `## Staffing` cell counts it and the hook reads the count back; red when `_targets` counts no hand drill."""
    before = _compile(root).targets["bench"]
    model, sigs = _target_model(root)
    row = _row(model, "B1", sigs)
    assert (row.cls, row.target) == ("HAND-DRILL", ""), row
    assert "run by hand on bench" in row.evidence
    assert sigs["B1"] not in {s for _o, _p, s in model.targets["bench"]["queue"]}
    assert model.targets["bench"]["startable"] == before["startable"] + 1
    assert model.targets["bench"]["drill"] == before["drill"] + 1
    text = S.render(model)
    drills: dict = {}
    assert WN.staffing_table(text, drills)["bench"] == model.targets["bench"]["startable"]
    assert drills["bench"] == model.targets["bench"]["drill"]
    order = S.staffing_order(model, me8="d778be9d")
    assert WN.DRILL_BRIEF % (model.targets["bench"]["drill"], "bench") in order
    rows = WN.survey_rows(text)
    assert rows[sigs["B1"]][0] == "HAND-DRILL"
    assert WN.target_counts({sigs["B1"]: rows[sigs["B1"]]}, set()) == {
        t: {} for t in WN.LIVE_TARGETS
    }
    assert row.drill_on == "bench"
    assert S.group_cell(row) == "HAND-DRILL (on bench)"
    drill = text.split("### HAND-DRILL", 1)[1].split("###", 1)[0]
    assert "#%s B1 (on bench): " % sigs["B1"] in drill


def test_hostinger_and_prod_boxes_without_a_live_proof_accept_are_hand_drills(root):
    model, sigs = _target_model(root)
    for box_id, target in (("B2", "hostinger"), ("B3", "prod"), ("B5", "prod")):
        row = _row(model, box_id, sigs)
        assert (row.cls, row.target) == ("HAND-DRILL", ""), row
        assert "run by hand on %s" % target in row.evidence
        assert row.drill_on == target
        assert sigs[box_id] not in {s for _o, _p, s in model.targets[target]["queue"]}


def test_a_bench_box_with_a_vmcheck_accept_is_owed_to_the_receipt(root):
    model, sigs = _target_model(root)
    row = _row(model, "B4", sigs)
    assert (row.cls, row.target) == ("VMCHECK-SUITE", ""), row


def test_live_proof_accepts_keep_their_bench_and_hostinger_class(root):
    """Controls: a `live-proof bench account-smoke` box stays LIVE-BENCH and a hostinger live-proof box stays LIVE-HOSTINGER, each in its runner's queue."""
    model, sigs = _target_model(root)
    lp = _row(model, "LP", sigs)
    assert (lp.cls, lp.target) == ("LIVE-BENCH", "bench"), lp
    assert sigs["LP"] in {s for _o, _p, s in model.targets["bench"]["queue"]}
    l2 = _row(model, "L2", sigs)
    assert (l2.cls, l2.target) == ("LIVE-HOSTINGER", "hostinger"), l2
    assert sigs["L2"] in {s for _o, _p, s in model.targets["hostinger"]["queue"]}


def test_a_box_after_a_bench_hand_drill_still_waits_on_that_run(root):
    """Routing a bench box off LIVE-BENCH does not close its run: a box after it is still conditional (rule 6), never CODE-START."""
    boxes = {
        **BOXES,
        **TARGET_BOXES,
        "W12": "- [ ] W12 [writer] After B1, the summary in `docs/fx/w12.py`\n",
    }
    sigs = _rewrite(root, boxes)
    row = _row(_compile(root), "W12", sigs)
    assert (row.cls, row.rule) == ("UNSURE", "6-conditional"), row


def test_a_box_after_a_hand_drill_or_vmcheck_box_still_waits_on_that_run(root):
    """Routing a box off LIVE-VM does not close its run: a box after it is still conditional (rule 6), never CODE-START."""
    boxes = {
        **BOXES,
        **VM_BOXES,
        "W10": "- [ ] W10 [writer] After V4, the summary in `docs/fx/w10.py`\n",
        "W11": "- [ ] W11 [writer] After V2, the report in `docs/fx/w11.py`\n",
    }
    sigs = _rewrite(root, boxes)
    model = _compile(root)
    for box_id in ("W10", "W11"):
        row = _row(model, box_id, sigs)
        assert (row.cls, row.rule) == ("UNSURE", "6-conditional"), row


def test_a_judged_live_vm_answer_takes_the_accept_route(root):
    """A judge's LIVE-VM answer on a box whose accept is vm:check reads as VMCHECK-SUITE: the route reads the accept, whatever classed the box."""
    boxes = {
        **BOXES,
        "V6": "- [ ] V6 [lead] read the fleet and the bench answers\n"
        "  - Accept: `npm run vm:check` rc 0\n",
    }
    sigs = _rewrite(root, boxes)
    first = _row(_compile(root), "V6", sigs)
    assert first.cls == "UNSURE", first
    answer = S.judgment_row(first, "LIVE-VM", "the fleet", "t", "2026-12-04T05:00:00Z")
    row = _row(_compile(root, judgments=[answer]), "V6", sigs)
    assert (row.cls, row.judged) == ("VMCHECK-SUITE", True), row


def test_a_ready_box_with_a_binding_is_never_code_start(root):
    """W8 names a file absent everywhere and nothing blocks it, so the ready file calls it READY and rule 8 alone would start it; the landed trailer decides."""
    ready, _skipped = B.ready_boxes(root, probe=PROBE)
    assert SIG["W8"] in {b.sig for b in ready}
    row = _row(_compile(root), "W8")
    assert (row.cls, row.binding) == ("LANDED-UNTICKED", "LANDED-AWAITING-TICK")
    # The control: with no binding the same box starts.
    free = {k: v for k, v in _bindings().items() if k != (REL, SIG["W8"])}
    assert _row(_compile(root, bindings=free), "W8").cls == "CODE-START"


def test_a_lead_box_with_a_target_keyword_is_unsure(root):
    row = _row(_compile(root), "D2")
    assert row.cls == "UNSURE"
    assert "CODE-LEAD" in row.candidates
    assert "LIVE-BENCH" in row.candidates
    assert "bench" in row.check
    assert _row(_compile(root), "D1").cls == "CODE-LEAD"


def test_a_held_box_is_resolved_against_its_blocker_class(root):
    model = _compile(root)
    w4, w5, w9 = (_row(model, b) for b in ("W4", "W5", "W9"))
    # W2 is landed and unticked: W4 starts, and its unlock names the lead's tick.
    assert w4.cls == "CODE-START"
    assert "the lead ticks W2" in w4.unlock
    # W1 is in a lease: W5 is armed behind that landing.
    assert w5.cls == "HELD"
    assert [(b.sig, b.cls) for b in w5.blockers] == [(SIG["W1"], "IN-LEASE")]
    assert w5.armed
    # L2 is an open live box with no landed code: W9 is held, not armed.
    assert [(b.sig, b.cls) for b in w9.blockers] == [(SIG["L2"], "LIVE-HOSTINGER")]
    assert not w9.armed


def test_absence_reads_every_lease_tree(root, tmp_path):
    """W6's file is absent in the main checkout; a lease that holds it takes the box out of CODE-START."""
    assert _row(_compile(root), "W6").cls == "CODE-START"
    lease = tmp_path / "lease-a"
    (lease / "docs" / "fx").mkdir(parents=True)
    (lease / "docs" / "fx" / "new_gate.py").write_text("x = 1\n", encoding="utf-8")
    row = _row(_compile(root, trees=[str(lease)]), "W6")
    assert row.cls == "UNSURE"
    assert "IN-LEASE" in row.candidates
    assert "lease-a" in row.check


# ---- determinism and the state_sig ----------------------------------------------


def test_two_compiles_give_identical_bytes_and_state_sig(root):
    a, b = _compile(root), _compile(root)
    assert a.state_sig == b.state_sig
    assert len(a.state_sig) == 64
    assert S.render(a) == S.render(b)
    assert ("state_sig: %s" % a.state_sig) in S.render(a).splitlines()


def test_the_clock_alone_moves_neither_the_sig_nor_the_bytes(root):
    a = _compile(root)
    b = _compile(root, now=NOW + datetime.timedelta(hours=5))
    assert a.state_sig == b.state_sig
    assert S.render(a) == S.render(b)


def test_state_sig_moves_on_a_tick(root):
    before = _compile(root).state_sig
    boxes = dict(BOXES)
    boxes["W6"] = "- [x] W6 [writer] the new gate in `docs/fx/new_gate.py`\n" + TICKED
    _rewrite(root, boxes)
    after = _compile(root)
    assert after.state_sig != before
    assert SIG["W6"] not in {r.sig for r in after.rows}


def test_state_sig_moves_on_a_new_lease_commit(root):
    one = _compile(root, bindings=_bindings(w1_commits=1))
    two = _compile(root, bindings=_bindings(w1_commits=2))
    assert one.state_sig != two.state_sig
    assert _row(one, "W1").cls == _row(two, "W1").cls == "IN-LEASE"


def test_state_sig_moves_on_a_closed_blocker(root):
    before = _compile(root)
    assert _row(before, "W9").cls == "HELD"
    boxes = dict(BOXES)
    boxes["L2"] = "- [x] L2 [hostinger] run the timer once on the machine\n" + TICKED
    _rewrite(root, boxes)
    after = _compile(root)
    assert _row(after, "W9").cls == "CODE-START"
    assert after.state_sig != before.state_sig


def test_state_sig_moves_on_an_expired_hold(root):
    held = [
        {
            "id": "18e8c32e",
            "state": " ",
            "owner": "d778be9d",
            "text": "runner-hold:bench -- the proof cycle waits for the landing lock (d778be9d)",
            "first": "2026-12-04T05:50:00Z",
            "upd": "2026-12-04T05:50:00Z",
        }
    ]
    fresh = _compile(root, items=held)
    still = _compile(root, items=held, now=NOW + datetime.timedelta(minutes=30))
    expired = _compile(root, items=held, now=NOW + datetime.timedelta(minutes=WN.HOLD_MAX_MIN + 5))
    assert fresh.targets["bench"]["state"] == "held"
    assert fresh.state_sig == still.state_sig
    assert expired.targets["bench"]["state"] == "unstaffed"
    assert expired.state_sig != fresh.state_sig
    assert not expired.quiet


# ---- the rendered survey is read back by today's readers -------------------------


def test_parse_survey_round_trips_the_clusters(root):
    model = _compile(root)
    text = S.render(model)
    clusters, table = WN.parse_survey(text)
    assert clusters is not None
    assert [(c["id"], c["sigs"]) for c in clusters] == [
        (c.id, list(c.sigs)) for c in model.clusters
    ]
    started = {s for c in model.clusters for s in c.sigs}
    assert started == {SIG["W4"], SIG["W6"]}
    assert table == set(SIG.values())


def test_survey_rows_reads_the_groups_and_the_staffing_counts(root):
    model = _compile(root)
    text = S.render(model)
    rows = WN.survey_rows(text)
    assert rows[SIG["LP"]][0] == "LIVE-BENCH"
    assert rows[SIG["L2"]][0] == "LIVE-HOSTINGER"
    assert rows[SIG["L3"]] == ("VMCHECK-SUITE", "verified-vmcheck")
    assert rows[SIG["L5"]] == ("LIVE-VM", "none")
    assert rows[SIG["G1"]][0] == "GITHUB"
    assert rows[SIG["T1"]][0] == "TIME"
    assert rows[SIG["O1"]][0] == "OPERATOR"
    assert rows[SIG["W6"]][0] == "CODE"
    # A landed or leased box is the lead's, so a ready box in that state is never counted as dropped writer work.
    assert rows[SIG["W8"]][0] in WN.NOT_WRITER_GROUPS
    assert rows[SIG["W1"]][0] in WN.NOT_WRITER_GROUPS
    table = WN.staffing_table(text)
    assert table == {t: model.targets[t]["startable"] for t in WN.LIVE_TARGETS}
    assert table["bench"] == 1
    # L5 (LIVE-VM) and L3 (VMCHECK-SUITE, its verified-vmcheck need met by the vm lane itself): the VM fleet check counts as startable (operator ruling ASKED:2026-12-17T05:50Z).
    assert table["vm"] == 2
    assert model.targets["vm"]["vmcheck"] == 1


def test_held_clusters_and_the_armed_table_read_back(root):
    model = _compile(root)
    text = S.render(model, armed_dir="/tmp/fx-armed")
    held = WN.held_clusters(text, WN.survey_rows(text))
    by_own = {tuple(h["own"]): h for h in held}
    assert by_own[(SIG["W5"],)]["blockers"] == [SIG["W1"]]
    assert by_own[(SIG["W9"],)]["blockers"] == [SIG["L2"]]
    assert all(h["boxed"] for h in held)
    entries, problems = ARMED.survey_rows(text)
    assert problems == []
    assert [(e["blocker"], e["sigs"], e["trigger"]) for e in entries] == [
        ("BOX:%s#%s" % (REL, SIG["W1"]), SIG["W5"], "BOX:%s#%s" % (REL, SIG["W1"])),
        ("BOX:%s#%s" % (REL, SIG["L2"]), SIG["W9"], "BOX:%s#%s" % (REL, SIG["L2"])),
    ]


def test_capacity_reads_the_rendered_survey(root, tmp_path):
    model = _compile(root)
    survey = tmp_path / "survey.md"
    survey.write_text(S.render(model), encoding="utf-8")
    rows = [
        {"round": "feedf00d", "session": ME, "at": "2026-12-04T05:58:00Z", "survey": str(survey)}
    ]
    facts = WN.capacity(
        rows,
        ME,
        root,
        [],
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        ready=lambda: B.ready_boxes(root, probe=PROBE)[0],
        mem_gb=lambda: None,
        verdict=lambda: {"verdict": "build"},
    )
    assert facts["read"]
    free = {s for c in facts["free"] for s in c["sigs"]}
    # The startable clusters are free, and no landed, leased or unsure-but-ready box is offered as dropped work except the unjudged UNSURE one (W7), which the machine still calls ready.
    assert {SIG["W4"], SIG["W6"]} <= free
    assert not {SIG["W1"], SIG["W2"], SIG["W8"]} & free


# ---- the UNSURE list and the judgment ledger -------------------------------------


def test_the_unsure_list_carries_block_candidates_and_failing_check(root):
    model = _compile(root)
    unsure = {u.sig: u for u in model.unsure}
    assert set(unsure) == {SIG[b] for b in ("W3", "W7", "D2", "U1")}
    w7 = unsure[SIG["W7"]]
    assert w7.candidates[0] == "PRESENT"
    assert "docs/fx/exists.py" in w7.check
    assert "the case covers the empty list" in w7.block
    assert unsure[SIG["W3"]].candidates[0] == "HELD"
    assert not model.quiet


def _judgment(model, box_id, cls):
    return S.judgment_row(_row(model, box_id), cls, "read by the judge", by="d778be9d")


def test_a_cached_judgment_replays_until_its_key_changes(root):
    first = _compile(root)
    row = _row(first, "W7")
    answer = _judgment(first, "W7", "PRESENT")
    assert (answer["plan"], answer["sig"], answer["block"], answer["binding"]) == S.judgment_key(
        row
    )
    replay = _compile(root, judgments=[answer])
    got = _row(replay, "W7")
    assert (got.cls, got.judged) == ("PRESENT", True)
    assert SIG["W7"] not in {u.sig for u in replay.unsure}
    assert replay.state_sig != first.state_sig
    # The block changes under the same box line (same sig): the answer no longer applies.
    boxes = dict(BOXES)
    boxes["W7"] = BOXES["W7"].replace("the empty list", "the empty list and the single row")
    sigs = _rewrite(root, boxes)
    assert sigs["W7"] == SIG["W7"]
    assert _row(_compile(root, judgments=[answer]), "W7").cls == "UNSURE"


def test_a_judgment_is_keyed_on_the_binding_state(root):
    first = _compile(root)
    answer = _judgment(first, "U1", "CODE-LEAD")
    assert _row(_compile(root, judgments=[answer]), "U1").cls == "CODE-LEAD"
    bound = dict([*_bindings().items(), _bind("IN-FLIGHT", "U1", lease="fx-lease-9", commits=1)])
    moved = _row(_compile(root, bindings=bound, judgments=[answer]), "U1")
    assert (moved.cls, moved.judged) == ("UNSURE", False)
    assert moved.candidates[0] == "IN-LEASE"


def test_the_last_judgment_of_a_key_wins_and_a_bad_class_is_ignored(root):
    first = _compile(root)
    a = _judgment(first, "U1", "CODE-LEAD")
    b = _judgment(first, "U1", "OPERATOR")
    assert _row(_compile(root, judgments=[a, b]), "U1").cls == "OPERATOR"
    bad = dict(a, **{"class": "UNSURE"})
    assert _row(_compile(root, judgments=[bad]), "U1").cls == "UNSURE"
    with pytest.raises(ValueError, match="UNSURE"):
        S.judgment_row(_row(first, "U1"), "UNSURE", "x")


def test_the_ledger_round_trips_through_the_file(root):
    first = _compile(root)
    S.append_judgment(root, _judgment(first, "U1", "CODE-LEAD"))
    assert (pathlib.Path(root) / S.LEDGER_REL).is_file()
    assert _row(_compile(root, judgments=None), "U1").cls == "CODE-LEAD"


# ---- seeds ----------------------------------------------------------------------


def test_seeds_are_pre_classified(root):
    seeds = [
        {"kind": "armed", "ref": "#aaaaaaaa", "text": "fired on BOX: the prepared start"},
        {
            "kind": "unblocked",
            "ref": "#bbbbbbbb",
            "text": "blocker #cccccccc closed: the follow-up",
        },
        {"kind": "report", "ref": "a1 (r1)", "text": "defect left in PLAN-fx.md#%s" % SIG["W6"]},
        {"kind": "report", "ref": "a2 (r2)", "text": "a defect nobody attached to a box"},
        {"kind": "review", "ref": "1a1dc57f .3", "text": "medium docs/x.md:3 the claim"},
    ]
    model = _compile(root, seeds=seeds)
    got = [(s.kind, s.cls, s.mechanical) for s in model.seeds]
    assert got == [
        ("armed", "ARMED", True),
        ("unblocked", "UNBLOCKED", True),
        ("report", "CODE-START", True),
        ("report", "UNSURE", False),
        ("review", "REVIEW", True),
    ]
    assert model.seeds[2].box == ("PLAN-fx.md", SIG["W6"])
    assert len({s.id for s in model.seeds}) == len(seeds)
    # A new seed moves the state; the review findings form the standing `box none` cluster the readers know.
    assert model.state_sig != _compile(root, seeds=seeds[:1]).state_sig
    clusters, _table = WN.parse_survey(S.render(model))
    assert [c["id"] for c in clusters if c.get("review")] == [S.REVIEW_CLUSTER_ID]


# ---- clusters -------------------------------------------------------------------


def test_code_clusters_are_file_disjoint(tmp_path):
    """Two boxes that name one file share a cluster; a third naming another file stands alone; a box naming no file falls to its plan's Owns and joins whatever that reaches."""
    boxes = {
        "A1": "- [ ] A1 [writer] the first half in `docs/cl/shared_new.py`\n",
        "A2": "- [ ] A2 [writer] the second half in `docs/cl/shared_new.py` and `docs/cl/a2_new.py`\n",
        "A3": "- [ ] A3 [writer] the other file `docs/cl/a3_new.py`\n",
        "A4": "- [ ] A4 [writer] the stated one\n  Owns: docs/other/a4_new.py\n",
    }
    text = (HEAD + "".join(boxes.values())).replace("docs/fx/**", "docs/cl/**, docs/other/**")
    root = _plan_root(tmp_path, {"cl": text}, ["cl"])
    (tmp_path / "docs").mkdir()
    model = S.compile_survey(
        root,
        session=ME,
        items=[],
        bindings={},
        seeds=[],
        judgments=[],
        now=NOW,
        probe=PROBE,
        trees=[],
    )
    sig = {b.id: b.sig for b in D.plan_boxes(text)}
    got = sorted(sorted(c.sigs) for c in model.clusters)
    assert got == sorted([sorted([sig["A1"], sig["A2"]]), [sig["A3"]], [sig["A4"]]])
    ids = [c.id for c in model.clusters]
    assert len(set(ids)) == len(ids)
    assert all(WN.TABLE_CLUSTER_RE.match("| %s | x |" % i) for i in ids)


def test_the_runner_map_covers_every_local_runner():
    assert set(S.RUNNER_TARGET) == set(D.RUNNER_NEEDS)


# ---- the hold release (operator rulings ASKED:2026-12-04, staffing floor A) -------

LEASE_HOLD = [
    {
        "id": "18e8c32e",
        "state": " ",
        "owner": "d778be9d",
        "text": "runner-hold:bench until:lease:320 -- the bench deploy rides lease 320",
        "first": "2026-12-04T01:00:00Z",
        "upd": "2026-12-04T01:00:00Z",
    }
]


def _lease(landed):
    return lambda kind, ref: {("lease", "320"): landed}[(kind, ref)]


def _staffing_cell(text, target):
    body = text.split("## Staffing", 1)[1].split("## 1.", 1)[0]
    return next(ln for ln in body.splitlines() if ln.startswith("| %s |" % target))


def test_the_staffing_cell_shows_a_released_hold_and_the_state_sig_moves_when_the_lease_lands(root):
    """The hold is five hours old: its `until:` clause, not its age, decides. One fact differs between the two compiles: the lease landed."""
    waiting = _compile(root, items=LEASE_HOLD, resolve=_lease(False))
    landed = _compile(root, items=LEASE_HOLD, resolve=_lease(True))
    assert waiting.targets["bench"]["state"] == "held"
    assert "held: #18e8c32e" in _staffing_cell(S.render(waiting), "bench")
    assert landed.targets["bench"]["state"] == "released"
    assert "released: #18e8c32e: until lease:320 landed, hold released" in _staffing_cell(
        S.render(landed), "bench"
    )
    assert landed.state_sig != waiting.state_sig
    assert not landed.quiet


def test_a_released_hold_reads_back_as_unstaffed_through_the_hooks_readers(root):
    model = _compile(root, items=LEASE_HOLD, resolve=_lease(True))
    text = S.render(model)
    rows = WN.live_targets(text, set(), LEASE_HOLD, ME, NOW, resolve=_lease(True))
    bench = next(t for t in rows if t["target"] == "bench")
    assert bench["state"] == "released"
    assert bench["startable"] == model.targets["bench"]["startable"]
    assert "bench" in [t["target"] for t in WN.unstaffed({"targets": rows})]


def test_the_surveys_staffing_order_is_byte_identical_to_the_hooks(root, tmp_path):
    """The verb prints `wl_survey.staffing_order(model, ...)`; the hook prints `wl_writersnow.staffing_order(capacity(...))` over the survey the verb wrote. Same state, same bytes."""
    resolve = _lease(True)
    model = _compile(root, items=LEASE_HOLD, resolve=resolve)
    survey = tmp_path / "survey-r1.md"
    survey.write_text(S.render(model), encoding="utf-8")
    row = WN.append_round(tmp_path, ME, str(survey), NOW - datetime.timedelta(minutes=5))
    cap = WN.capacity(
        WN.read_rounds(tmp_path),
        ME,
        tmp_path,
        LEASE_HOLD,
        0,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        ready=list,
        resolve=resolve,
        verdict=lambda: {"verdict": "build"},
    )
    hook = WN.staffing_order(cap)
    verb = S.staffing_order(model, round_id=row["round"], survey=str(survey), me8=ME[:8])
    assert verb == hook
    assert verb.startswith("STAFF READY WORK: %d cluster(s)" % len(model.free))
    for cluster in model.clusters:
        assert "  - %s " % cluster.id in verb
        assert "    files: %s" % ", ".join(cluster.files) in verb
    assert "worklist.py --tick d778be9d 18e8c32e 'until lease:320 landed, hold released'" in verb


def _cluster_hold(cluster_id):
    """An open `runner-hold:<cluster-id>` item waiting on lease 320, the way a cluster another lease owns is held."""
    return {
        "id": "c1a55e01",
        "state": " ",
        "owner": "d778be9d",
        "text": "runner-hold:%s until:lease:320 -- lease 320 owns its files" % cluster_id,
        "first": "2026-12-04T05:30:00Z",
        "upd": "2026-12-04T05:30:00Z",
    }


def _hook_order(tmp_path, model, items, resolve):
    survey = tmp_path / "survey-r1.md"
    survey.write_text(S.render(model), encoding="utf-8")
    row = WN.append_round(tmp_path, ME, str(survey), NOW - datetime.timedelta(minutes=5))
    cap = WN.capacity(
        WN.read_rounds(tmp_path),
        ME,
        tmp_path,
        items,
        0,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        ready=list,
        resolve=resolve,
        verdict=lambda: {"verdict": "build"},
    )
    verb = S.staffing_order(model, round_id=row["round"], survey=str(survey), me8=ME[:8])
    return WN.staffing_order(cap), verb


def test_a_held_cluster_is_absent_from_the_surveys_staffing_order(root, tmp_path):
    """Worklist #eac658ed: the verb listed a cluster a `runner-hold:<cluster-id>` item holds while the hook left it out of `free`."""
    first = _compile(root).clusters[0].id
    items = [_cluster_hold(first)]
    model = _compile(root, items=items, resolve=_lease(False))
    assert first not in model.free
    hook, verb = _hook_order(tmp_path, model, items, _lease(False))
    assert "  - %s " % first not in verb
    assert verb == hook


def test_a_released_cluster_hold_restores_it_in_the_surveys_staffing_order(root, tmp_path):
    first = _compile(root).clusters[0].id
    items = [_cluster_hold(first)]
    model = _compile(root, items=items, resolve=_lease(True))
    assert first in model.free
    hook, verb = _hook_order(tmp_path, model, items, _lease(True))
    assert "  - %s " % first in verb
    assert verb == hook


def test_control_a_state_with_no_cluster_hold_signs_as_before(root):
    """The hold set enters the signature only when a cluster is held, so every earlier state keeps its signature."""
    plain = _compile(root)
    first = plain.clusters[0].id
    assert _compile(root, items=[_cluster_hold(first)], resolve=_lease(True)).state_sig == (
        plain.state_sig
    )
    assert _compile(root, items=[_cluster_hold(first)], resolve=_lease(False)).state_sig != (
        plain.state_sig
    )


def test_a_quiet_model_has_no_staffing_order(root, monkeypatch):
    # Only an item leased to a live agent staffs a cluster (operator ruling #48709b8c, F1).
    monkeypatch.setattr(WN, "live_agent_ids", lambda _root, _session, _ids: {"a-live"})
    staffed = [
        {
            "id": "c%d" % n,
            "state": ">",
            "owner": "d778be9d",
            "text": "writer %s" % " ".join(c.sigs),
            "worker": "a-live",
            "first": "2026-12-04T05:50:00Z",
            "upd": "2026-12-04T05:50:00Z",
        }
        for n, c in enumerate(_compile(root).clusters)
    ]
    runners = [
        {
            "id": "r-%s" % t,
            "state": " ",
            "owner": "d778be9d",
            "text": "runner:%s the runner" % t,
            "first": "2026-12-04T05:50:00Z",
            "upd": "2026-12-04T05:50:00Z",
        }
        for t in ("bench", "hostinger", "vm")
    ]
    model = _compile(root, items=staffed + runners)
    assert model.free == ()
    assert S.staffing_order(model, me8=ME[:8]) == ""


def _cluster_of(root, box_id):
    sig = SIG[box_id]
    return next(c for c in _compile(root, bindings={}).clusters if sig in c.sigs)


def _lease_item(cluster, worker, state=">"):
    return {
        "id": "n1",
        "state": state,
        "owner": "d778be9d",
        "text": "writer %s" % " ".join(cluster.sigs),
        "worker": worker,
        "first": "2026-12-04T05:50:00Z",
        "upd": "2026-12-04T05:50:00Z",
    }


def test_an_open_note_naming_a_sig_does_not_staff_its_cluster(root, monkeypatch):
    """Review 9cb43d35.1: the compile applies the live-agent rule. An open item, or a lease to a gone worker, that names a cluster's sigs leaves it free; the control is a lease to a live agent."""
    monkeypatch.setattr(WN, "live_agent_ids", lambda _root, _session, _ids: {"a-live"})
    cluster = _cluster_of(root, "W6")
    for stale in (_lease_item(cluster, "", " "), _lease_item(cluster, "a-gone")):
        assert cluster.id in _compile(root, bindings={}, items=[stale]).free
    live = _compile(root, bindings={}, items=[_lease_item(cluster, "a-live")])
    assert cluster.id not in live.free


def test_the_in_flight_state_is_read_from_the_boxaudit_constant(root, monkeypatch):
    """Review 9cb43d35.2: the survey compares a binding's state with `wl_boxaudit.IN_FLIGHT`, not a copy of its spelling. Planted, the constant is renamed and a binding in the new spelling still staffs; the control is a binding in the old spelling, which then does not."""
    monkeypatch.setattr(WN, "live_agent_ids", lambda _root, _session, _ids: set())
    monkeypatch.setattr(BA, "IN_FLIGHT", "RUNNING")
    sig = SIG["W6"]
    cluster = _cluster_of(root, "W6")
    row = {"plan": REL, "sig": sig, "lease": "x", "commits": 1}
    assert WN.in_flight_sigs({(REL, sig): {**row, "state": "RUNNING"}}) == {sig}
    assert WN.in_flight_sigs({(REL, sig): {**row, "state": "IN-FLIGHT"}}) == set()
    held = {(REL, sig): {**row, "state": "RUNNING"}}
    assert cluster.id not in _compile(root, bindings=held).free


def test_a_raising_staffing_read_staffs_nothing_and_is_named(root, monkeypatch):
    """Review 9cb43d35.3: a live-agent read that raises must not abort the compile; it staffs nothing through that source and names the error, as `wl_writersnow.capacity` does. The control is a clean read, which names no error."""

    def boom(_root, _session, _ids):
        raise OSError("subagents directory unreadable")

    cluster = _cluster_of(root, "W6")
    items = [_lease_item(cluster, "a-live")]
    monkeypatch.setattr(WN, "live_agent_ids", lambda _root, _session, _ids: {"a-live"})
    assert _compile(root, bindings={}, items=items).staffing_error == ""
    monkeypatch.setattr(WN, "live_agent_ids", boom)
    model = _compile(root, bindings={}, items=items)
    assert "agents: OSError" in model.staffing_error
    assert cluster.id in model.free


def test_a_blocker_closed_by_ruling_unlocks_with_closes_not_ticks(root):
    """Review dd42fab1.2: the compiler writes the unlock verb; a blocker CLOSED-BY-RULING is closed by the lead, a landed one is ticked."""
    boxes = dict(BOXES)
    boxes["W4"] = "- [ ] W4 [writer] the reader in `docs/fx/w4.py`. Depends on: R1\n"
    sigs = _rewrite(root, boxes)
    w4 = _row(_compile(root, bindings={}), "W4", sigs)
    assert w4.cls == "CODE-START"
    assert "the lead closes R1" in w4.unlock
    assert "ticks R1" not in w4.unlock
    # Silent control: the same box behind a LANDED-UNTICKED blocker says ticks.
    boxes["W4"] = "- [ ] W4 [writer] the reader in `docs/fx/w4.py`. Depends on: W2\n"
    sigs = _rewrite(root, boxes)
    ctl = _row(_compile(root, bindings=_bindings()), "W4", sigs)
    assert "the lead ticks W2" in ctl.unlock
    assert "closes" not in ctl.unlock


def test_the_module_docstring_names_both_unlock_verbs():
    """Review 6b3ab3a7.1: the compiler writes "the lead closes X" for a blocker closed by ruling, so rule 7's text says both."""
    assert '"the lead ticks or closes X"' in (S.__doc__ or "")


# ---- a judged-partial box is not landed-unticked (worklist #377d3dc9) ------------
#
# On 2026-12-07 the survey classed 45 open boxes LANDED-UNTICKED while `--box-judge --landed` judged 0: every one was JUDGED-PARTIAL (a box-judge row read every landed commit and found clauses unmet), which the survey folded into LANDED-UNTICKED, the class the lead ticks. The two selectors now agree: LANDED-UNTICKED is exactly the boxes `--box-judge --landed` picks, and a partial box goes where its remainder points (PLAN-box-lease-binding.md D3).


def _partial(box_id, owed, remaining=("c2",)):
    return _bind(
        "JUDGED-PARTIAL", box_id, landed=["d" * 40], owed=owed, remaining=list(remaining), note="x"
    )


def test_landed_unticked_is_exactly_what_box_judge_landed_selects(root, monkeypatch):
    """W2 has a landed trailer and no judgment (LANDED-AWAITING-TICK), W7 has a landed trailer already judged partial, W6 has no landed trailer at all."""
    bound = dict([_bind("LANDED-AWAITING-TICK", "W2", landed=["a" * 40]), _partial("W7", "code")])
    model = _compile(root, bindings=bound)
    survey = {r.sig for r in model.rows if r.cls == "LANDED-UNTICKED"}
    cli = importlib.import_module("wl_cli")
    monkeypatch.setattr(BA, "bindings", lambda _root, **_kw: bound)
    judge = {sig for _rel, sig, _picks in cli._boxjudge_targets(str(root), ["--landed"])}
    assert survey == judge == {SIG["W2"]}
    assert _row(model, "W6").cls == "CODE-START"


def test_a_partial_box_with_a_code_remainder_is_code_start_even_with_its_files_present(root):
    """W7's named file exists; with no binding that is UNSURE candidate PRESENT, but a judge already read the landed diff and named an unmet code clause."""
    row = _row(_compile(root, bindings=dict([_partial("W7", "code")])), "W7")
    assert (row.cls, row.binding) == ("CODE-START", "JUDGED-PARTIAL")
    assert "c2" in row.evidence
    # Control: an empty owed kind is a code remainder too, and the unbound box stays UNSURE.
    assert _row(_compile(root, bindings=dict([_partial("W7", "")])), "W7").cls == "CODE-START"
    assert _row(_compile(root, bindings={}), "W7").cls == "UNSURE"


@pytest.mark.parametrize(
    ("owed", "cls"),
    [("operator", "OPERATOR"), ("ci", "GITHUB"), ("post-push", "GITHUB"), ("live", "UNSURE")],
)
def test_a_partial_box_with_a_non_code_remainder_goes_where_its_owed_kind_points(root, owed, cls):
    row = _row(_compile(root, bindings=dict([_partial("W8", owed)])), "W8")
    assert row.cls == cls
    assert row.cls != "LANDED-UNTICKED"
    if cls == "UNSURE":
        assert "LANDED-UNTICKED" not in row.candidates
        assert set(row.candidates) == {"LIVE-BENCH", "LIVE-VM", "LIVE-HOSTINGER", "LIVE-PROD"}


def test_a_partial_blocker_holds_its_dependent(root):
    """W4 depends on W2. A landed, unjudged W2 releases W4 (the lead ticks it); a W2 judged partial does not."""
    released = _row(_compile(root), "W4")
    assert released.cls == "CODE-START"
    held = _row(_compile(root, bindings=dict([_partial("W2", "code")])), "W4")
    assert held.cls == "HELD"
    assert [(b.sig, b.cls) for b in held.blockers] == [(SIG["W2"], "CODE-START")]


# ---- survey rule misfires (worklist #63e7db69) -----------------------------------


def _own_plan(tmp_path, boxes):
    text = HEAD + "".join(boxes.values())
    out = _plan_root(tmp_path, {"fx": text}, ["fx"])
    (tmp_path / "docs" / "fx").mkdir(parents=True)
    return out, _sigs(text)


def _own_row(root, sigs, box_id, **kw):
    return _compile(root, bindings=kw.pop("bindings", {}), **kw).row(REL, sigs[box_id])


@pytest.mark.parametrize(
    "phrase",
    [
        "optional, after the relay lands",
        "optional once the spike lands",
        "Optional: only if the pilot asks",
        "optional when X lands",
    ],
)
def test_optional_with_a_trigger_phrase_is_conditional(tmp_path, phrase):
    boxes = {"B1": "- [ ] B1 [writer] the extra view in `docs/fx/b1.py`, %s\n" % phrase}
    root, sigs = _own_plan(tmp_path, boxes)
    row = _own_row(root, sigs, "B1")
    assert (row.cls, row.rule) == ("UNSURE", "6-conditional")


def test_the_bare_word_optional_is_not_conditional(tmp_path):
    """BR7 shape: finished code with an optional team column; the word names a field, not a trigger."""
    boxes = {
        "B1": "- [ ] B1 [writer] a table adding the org and an optional team in `docs/fx/b1.py`\n"
    }
    root, sigs = _own_plan(tmp_path, boxes)
    assert _own_row(root, sigs, "B1").rule != "6-conditional"


def test_a_partial_box_owed_to_a_live_run_is_not_code_start(tmp_path):
    """C5 shape: the judge said `code`, but the version comes from the release tag the live C3 run used."""
    boxes = {
        "C3": "- [ ] C3 [live] build the lab and run the suite on bench\n",
        "C5": "- [ ] C5 [writer] the README in `docs/fx/c5.md` with `version` from the release tag the run used\n",
    }
    root, sigs = _own_plan(tmp_path, boxes)
    bind = {
        (REL, sigs["C5"]): {
            "state": "JUDGED-PARTIAL",
            "plan": REL,
            "sig": sigs["C5"],
            "lease": "",
            "commits": 0,
            "landed": ["d" * 40],
            "owed": "code",
            "remaining": ["c2"],
            "note": "x",
        }
    }
    row = _own_row(root, sigs, "C5", bindings=bind)
    assert row.cls == "UNSURE"
    assert row.rule == "5-partial-live-run"
    assert row.candidates
    assert set(row.candidates) <= set(S.LIVE_RUN_CLASSES)
    # Control: no open live box in the plan, so the remainder is plain code.
    solo = {"C5": boxes["C5"]}
    root2, sigs2 = _own_plan(tmp_path / "solo", solo)
    bind2 = {(REL, sigs2["C5"]): {**bind[(REL, sigs["C5"])], "sig": sigs2["C5"]}}
    assert _own_row(root2, sigs2, "C5", bindings=bind2).cls == "CODE-START"


# ---- the review cluster's staffing ---------------------------------------------

RF_SEEDS = [
    {"kind": "review", "ref": "17dbf8ad 17dbf8ad.1", "text": "medium a.py:1 one"},
    {"kind": "review", "ref": "17e4b410 17e4b410.1", "text": "medium b.py:2 two"},
    {"kind": "review", "ref": "1a700145 1a700145.1", "text": "medium c.py:3 three"},
]
RF_BEFORE_ROUND = "2026-12-04T05:00:00Z"


def _rf_item(text):
    """An in-flight item of this session first written before the round began (`NOW`)."""
    return {
        "id": "8c0c3377",
        "state": ">",
        "owner": ME,
        "text": text,
        "first": RF_BEFORE_ROUND,
        "upd": RF_BEFORE_ROUND,
    }


def _rf_free(root, items):
    model = _compile(root, seeds=RF_SEEDS, items=items, since=NOW)
    assert [c.id for c in model.clusters if c.review] == [S.REVIEW_CLUSTER_ID]
    return S.REVIEW_CLUSTER_ID in model.free


def test_an_in_flight_item_naming_every_finding_id_staffs_the_review_cluster(root):
    """The misfire of 2026-12-08: the survey listed the review cluster as free while an in-flight item named all its findings, though `capacity` read the item and stood down."""
    named = _rf_item("review findings 17e4b410.1 17dbf8ad.1 1a700145.1, writer in a lease")
    assert not _rf_free(root, [named])


def test_control_an_item_naming_only_some_finding_ids_leaves_the_review_cluster_free(root):
    some = _rf_item("review findings 17e4b410.1 17dbf8ad.1, writer in a lease")
    assert _rf_free(root, [some])


def test_control_no_item_leaves_the_review_cluster_free(root):
    assert _rf_free(root, [])


def test_control_a_closed_item_naming_every_finding_id_leaves_the_review_cluster_free(root):
    done = _rf_item("review findings 17e4b410.1 17dbf8ad.1 1a700145.1")
    assert _rf_free(root, [{**done, "state": "x"}])


# ---- per-box status notes (operator ruling 2026-12-08) ------------------------------

NOTE_AT = "2026-12-04T05:00:00Z"
NOTE_EPOCH = datetime.datetime(2026, 12, 4, 5, 0, tzinfo=datetime.UTC).timestamp()


def _box_note(box_id, **kw):
    row = {
        "kind": "note",
        "by": "d778be9d",
        "plan": REL,
        "sig": SIG[box_id],
        "state": "blocked",
        "reason": "the deploy waits on the landing",
        "at": NOTE_AT,
    }
    row.update(kw)
    return row


def test_note_is_shown_and_an_unmoved_item_holds_a_code_box(root):
    items = [{"id": "abcd1234", "state": " ", "upd": "2026-12-04T04:00:00Z", "owner": "d778be9d"}]
    model = _compile(root, items=items, notes=[_box_note("W6", unblocker="item:abcd1234")])
    w6 = _row(model, "W6")
    assert w6.cls == "HELD"
    assert w6.rule == "11-note-hold"
    assert "item #abcd1234 has not moved" in w6.note_hold
    assert SIG["W6"] not in {s for c in model.clusters for s in c.sigs}
    text = S.render(model)
    line = next(x for x in text.splitlines() if x.startswith("| %s |" % SIG["W6"]))
    assert "note 60m blocked: the deploy waits on the landing" in line
    assert "[unblocker item:abcd1234, waiting: item #abcd1234 has not moved]" in line
    assert "W6" in text.split("### Held for another reason", 1)[1].split("###", 1)[0]


def test_note_on_a_live_box_with_an_unmoved_lease_makes_it_not_startable(root):
    before = _compile(root)
    assert before.targets["hostinger"]["startable"] == 1
    notes = [_box_note("L2", unblocker="lease:fx-lease-9")]
    model = _compile(root, notes=notes, lease_tip=lambda _id: NOTE_EPOCH - 60)
    l2 = _row(model, "L2")
    assert l2.cls == "LIVE-HOSTINGER"
    assert [b.cls for b in l2.blockers] == ["NOTE"]
    assert model.targets["hostinger"]["startable"] == 0
    assert model.state_sig != before.state_sig
    text = S.render(model)
    assert WN.survey_rows(text)[SIG["L2"]] == ("LIVE-HOSTINGER", "")
    assert "note-hold (none)" in text


def test_a_moved_unblocker_or_a_past_retry_after_releases_the_box(root):
    updated = [{"id": "abcd1234", "state": " ", "upd": "2026-12-04T05:30:00Z", "owner": "d778be9d"}]
    model = _compile(root, items=updated, notes=[_box_note("W6", unblocker="item:abcd1234")])
    w6 = _row(model, "W6")
    assert w6.cls == "CODE-START"
    assert "item #abcd1234 was updated after the note" in w6.evidence
    assert SIG["W6"] in {s for c in model.clusters for s in c.sigs}
    retry = _box_note("L2", unblocker="lease:fx-lease-9", retry_after="2026-12-04T05:30Z")
    released = _compile(root, notes=[retry], lease_tip=lambda _id: NOTE_EPOCH - 60)
    assert not _row(released, "L2").blockers
    assert released.targets["hostinger"]["startable"] == 1
    gone = _compile(
        root, notes=[_box_note("L2", unblocker="lease:fx-lease-9")], lease_tip=lambda _id: None
    )
    assert gone.targets["hostinger"]["startable"] == 1


def test_a_box_unblocker_arms_the_held_box_behind_that_box(root):
    note = _box_note("W6", unblocker="box:PLAN-fx.md#%s" % SIG["L2"])
    model = _compile(root, notes=[note])
    assert _row(model, "W6").cls == "HELD"
    armed = [c for c in model.held if SIG["W6"] in c.sigs]
    assert armed
    assert [(b.plan, b.sig) for b in armed[0].blockers] == [(REL, SIG["L2"])]


def test_control_no_note_compiles_as_before(root):
    assert S.render(_compile(root, notes=[])) == S.render(_compile(root))


def test_a_live_proof_box_of_a_plan_that_touches_no_surface_is_a_hand_drill_not_a_bench_box():
    """Control (defect #397134b4): the recorder refuses `live-proof bench account-smoke` for a plan whose Owns reach no account surface, so the proof cycle's rule (`wl_boxready.cycle_accept`, which the survey routes by) must refuse it too. Red when the rule trusts the accept alone."""

    def text(owns):
        return (
            "# PLAN\nStatus: approved\nOwns: %s\nLive-Proof: bench -- the account smoke proves the fixture\n\n## Boxes\n"
            "- [ ] L1 [live] smoke\n  Accept: live-proof bench account-smoke\n" % owns
        )

    def verdict(owns):
        body = text(owns)
        return B.cycle_accept(body, D.plan_boxes(body)[0].line)

    for owns in ("docs/fx/**", "none -- nothing deployed"):
        accept, why = verdict(owns)
        assert accept is None
        assert "touches no surface" in why
    accept, why = verdict("private/account/src/x.ts")
    assert (accept.target, accept.check, why) == ("bench", "account-smoke", "")


def test_an_unreadable_registry_keeps_the_box_and_says_so_on_stderr(monkeypatch, capsys):
    """Review e84dd2e2.2: a registry that raises ValueError keeps the box (the recorder refuses it with its own reason) but names the failure on stderr; the control, a readable registry, is silent."""
    body = (
        "# PLAN\nStatus: approved\nOwns: private/account/src/x.ts\nLive-Proof: bench -- the smoke proves it\n\n## Boxes\n"
        "- [ ] L1 [live] smoke\n  Accept: live-proof bench account-smoke\n"
    )
    line = D.plan_boxes(body)[0].line
    accept, _why = B.cycle_accept(body, line)
    assert accept is not None
    assert capsys.readouterr().err == ""
    _surfaces, lt = B.live_tier_modules()

    def boom():
        raise ValueError("registry unreadable")

    monkeypatch.setattr(lt, "registry", boom)
    accept, _why = B.cycle_accept(body, line)
    assert accept is not None
    assert "registry unreadable" in capsys.readouterr().err


def test_after_re_reads_hyphenated_letter_ids():
    """The `After <id>` reader shares the box-id grammar of wl_plandeps (2026-12-12: `SU-MA` has no digit)."""
    assert S.AFTER_RE.findall("After SU-MA lands, After SU-L1 and After T3 lands") == [
        "SU-MA",
        "SU-L1",
        "T3",
    ]


def test_a_live_proof_box_of_a_plan_owning_no_surface_leaves_the_bench_queue_through_route_live(
    root,
):
    """Review 2c04ef3b.1: through the whole survey, a plan whose Owns reach no account surface routes its bench live-proof box to HAND-DRILL, and the same box of a plan owning one stays LIVE-BENCH. Red when `route_live` drops the `_no_surface_reason` call."""
    plan = pathlib.Path(root) / REL
    kept = _compile(root)
    assert _row(kept, "LP").cls == "LIVE-BENCH"
    text = plan.read_text(encoding="utf-8")
    owns = next(line for line in text.splitlines() if line.startswith("Owns:"))
    plan.write_text(text.replace(owns, "Owns: docs/fx/**"), encoding="utf-8")
    model = _compile(root)
    row = _row(model, "LP")
    assert row.cls == "HAND-DRILL", row
    assert "touches no surface" in row.evidence
    assert SIG["LP"] not in {s for _o, _p, s in model.targets["bench"]["queue"]}


def test_an_unreadable_proof_rule_keeps_the_route_and_says_so_on_stderr(root, monkeypatch, capsys):
    """Review 2c04ef3b.2: a proof rule that cannot load is reported, and the box keeps its accept's route; the control, a loadable rule, is silent."""
    assert _row(_compile(root), "LP").cls == "LIVE-BENCH"
    assert "could not be read" not in capsys.readouterr().err

    def broken(*_args, **_kw):
        message = "planted proof-module failure"
        raise ImportError(message)

    monkeypatch.setattr(B, "live_tier_modules", broken)
    assert _row(_compile(root), "LP").cls == "LIVE-BENCH"
    err = capsys.readouterr().err
    assert "could not be read" in err
    assert "planted proof-module failure" in err


# ---- one selection: the survey's LIVE-BENCH boxes are the boxes the proof cycle collects (worklist #4a985ab0) ----

_AGREE_HEAD = (
    "# PLAN\nStatus: approved\nOwner: d778be9d\nDepends-On: no-dep -- stands alone in this fixture\n"
    "Priority: P2 -- seed\nConcurrency: parallel\nOwns: private/account/src/{name}.ts\n%s\n## Boxes\n"
)
_AGREE_PLANS = {
    # Declares bench: its live-proof box is collected, its enterprise-proof boxes are not.
    "agree-declared": (_AGREE_HEAD % "Live-Proof: bench -- the account smoke proves the fixture\n")
    + "- [ ] LP-bench [live] Fresh bench receipt for the fixture.\n"
    "  Accept: live-proof bench account-smoke\n"
    "- [ ] V5 [live] Rings: four fake companies across the rings.\n"
    "  Accept: `./run.sh enterprise proof release --bench` rc 0.\n"
    "- [ ] R1 [live] Region-loss across regions. Accept: `./run.sh enterprise proof region-loss --bench` rc 0\n"
    "- [ ] X1 [lead] Deploy the preview tier to bench.\n"
    "  Local-route: deploy-bench -- the branch tree is deployed to bench\n"
    "  Accept: `./run.sh enterprise proof signer --bench` rc 0.\n",
    # Declares no live target: the recorder refuses its live-proof box, so the cycle leaves it out.
    "agree-undeclared": (_AGREE_HEAD % "")
    + "- [ ] LP-benchm [live] The plan's bench live proof against the eu bench deploy.\n"
    "  Accept: live-proof bench account-smoke\n",
}


def test_the_survey_bench_queue_is_the_set_the_proof_cycle_collects(tmp_path):
    """Defect #4a985ab0: the survey counted 10 startable bench boxes and the Stop hook ordered a bench runner for them, while the bench proof cycle collected 3. The survey staffed `enterprise proof ... --bench` accepts (no `live-proof` line, so the cycle never runs them) and a `live-proof bench` box of a plan whose `Live-Proof:` declares no bench (the recorder refuses it). Both sides now read one rule, `wl_boxready.cycle_accept`; red when the survey routes by its own reading of the Accept line."""
    proof_cycle = syspath.import_from_ci("rediacc_ci.dev.proof_cycle")
    root = _plan_root(tmp_path, _AGREE_PLANS, list(_AGREE_PLANS))
    collected = {(b.plan, b.sig) for b in proof_cycle.collect_boxes(root, ["bench"])}
    first = _compile(root, bindings={})
    # The judge answers LIVE-BENCH for every box no rule decides, as it did for the survey of the defect.
    answers = [
        S.judgment_row(r, "LIVE-BENCH", "a bench run", "t", "2026-12-13T21:39:00Z")
        for r in first.rows
        if r.cls == "UNSURE"
    ]
    model = _compile(root, bindings={}, judgments=answers)
    surveyed = {(r.plan, r.sig) for r in model.rows if r.cls == "LIVE-BENCH"}
    assert surveyed == collected
    assert len(collected) == 1
    drills = {r.id: r for r in model.rows if r.cls == "HAND-DRILL"}
    assert set(drills) == {"V5", "R1", "X1", "LP-benchm"}, drills
    assert {r.drill_on for r in drills.values()} == {"bench"}


def test_a_vm_live_proof_box_is_live_vm_only_when_its_plan_declares_vm(tmp_path):
    """`vm` is a target of the proof cycle's collector (`wl_plandeps.LIVE_TARGETS`), so a `live-proof vm` box of a plan whose `Live-Proof:` declares no vm is refused by the recorder and is a hand drill, while a plan declaring vm keeps it as LIVE-VM; the survey and `proof_cycle.collect_boxes` agree on both. Red when the survey routes a vm box without `wl_boxready.cycle_accept`."""
    proof_cycle = syspath.import_from_ci("rediacc_ci.dev.proof_cycle")
    plans = {
        "vm-declared": (_AGREE_HEAD % "Live-Proof: vm -- the fleet drill proves the fixture\n")
        + "- [ ] D1 [fleet] the drill passes on the fleet\n  Accept: live-proof vm fleet-drill\n",
        "vm-undeclared": (
            _AGREE_HEAD % "Live-Proof: bench -- the account smoke proves the fixture\n"
        )
        + "- [ ] U1 [fleet] the drill passes on the fleet\n  Accept: live-proof vm fleet-drill\n",
    }
    root = _plan_root(tmp_path, plans, list(plans))
    model = _compile(root, bindings={})
    collected = {(b.plan, b.sig) for b in proof_cycle.collect_boxes(root, ["vm"])}
    by_id = {r.id: r for r in model.rows}
    assert by_id["D1"].cls == "LIVE-VM", by_id["D1"]
    assert by_id["U1"].cls == "HAND-DRILL", by_id["U1"]
    assert {(r.plan, r.sig) for r in model.rows if r.cls == "LIVE-VM"} == collected
    assert len(collected) == 1


# ---- proof leverage, small pieces, the vm:check lane and production (operator ruling ASKED:2026-12-17T05:50Z) ----

LEVER_BOXES = {
    "Z1": "- [ ] Z1 [bench] the account answers the tenant probe on bench\n"
    "  - Accept: `live-proof bench account-health` reads VERIFIED\n",
    "Z2": "- [ ] Z2 [writer] the first reader in `docs/fx/z2.py`. Depends on: Z1\n",
    "Z3": "- [ ] Z3 [writer] the second reader in `docs/fx/z3.py`. Depends on: Z1\n",
    "Z4": "- [ ] Z4 [writer] the third reader in `docs/fx/z4.py`. Depends on: Z3\n",
    "Z5": "- [ ] Z5 [writer] the parser-held reader in `docs/fx/z5.py`. Depends on: QQ9\n",
}


def _lever_model(root, **kw):
    sigs = _rewrite(root, {**BOXES, **LEVER_BOXES})
    return _compile(root, **kw), sigs


def _section_of(text, head):
    return text.split("## %s" % head, 1)[1].split("\n## ", 1)[0]


def test_a_root_holding_several_held_boxes_ranks_first_in_proof_leverage(root):
    """Z1 is a free bench run that three writer boxes wait on (Z2 and Z3 directly, Z4 through Z3); L2 holds only W9. Z1 ranks first, with every one of the three held boxes released by it alone."""
    model, sigs = _lever_model(root)
    assert {_row(model, b, sigs).cls for b in ("Z2", "Z3", "Z4")} == {"HELD"}
    top = model.leverage[0]
    assert (top.sig, top.id, top.target) == (sigs["Z1"], "Z1", "bench"), model.leverage
    assert (top.held, top.sole) == (3, 3)
    assert top.command == "live-proof bench account-health"
    l2 = next(lv for lv in model.leverage if lv.id == "L2")
    assert (l2.held, l2.sole) == (1, 1)
    body = _section_of(S.render(model), "Proof leverage")
    lines = [ln for ln in body.splitlines() if ln.startswith("| ") and "---" not in ln]
    assert lines[0].startswith("| root | target | command |")
    assert lines[1].startswith(
        "| fx#%s Z1 | bench | `live-proof bench account-health` |" % sigs["Z1"]
    )
    assert any(ln.startswith("| bundle | bench |") for ln in lines)


def test_the_leverage_top_moves_the_state_sig(root):
    model, _sigs = _lever_model(root)
    rows, clusters, held = list(model.rows), list(model.clusters), list(model.held)
    plain = S.state_signature(rows, clusters, held, model.targets, model.seeds, [])
    with_top = S.state_signature(
        rows, clusters, held, model.targets, model.seeds, [], leverage=model.leverage
    )
    swapped = S.state_signature(
        rows, clusters, held, model.targets, model.seeds, [], leverage=model.leverage[1:]
    )
    assert len({plain, with_top, swapped}) == 3


def test_a_parser_hold_lands_in_small_pieces(root):
    model, sigs = _lever_model(root)
    z5 = _row(model, "Z5", sigs)
    assert any(not b.sig and b.why.startswith("missing") for b in z5.blockers), z5
    pieces = S.small_pieces(model.rows)
    assert [(r.sig, r.id) for r, _why in pieces["b"]] == [(sigs["Z5"], "Z5")]
    body = _section_of(S.render(model), "Small pieces")
    part = body.split("### (b)", 1)[1].split("###", 1)[0]
    assert "(1)" in part.splitlines()[0]
    assert "fx#%s Z5" % sigs["Z5"] in part
    assert "QQ9" in part


def test_a_landed_box_with_dependents_is_a_small_piece(root):
    model = _compile(root)
    landed = [r.id for r, _why in S.small_pieces(model.rows)["c"]]
    # W2 is landed and unticked and W4 waits on it; W8 is landed with no dependent.
    assert set(landed) == {"W2", "W8"}, landed


def test_a_free_vmcheck_suite_box_makes_the_vm_fleet_startable(root):
    """The VM fleet check counts as startable: a free VMCHECK-SUITE box raises the vm demand, so the Stop hook staffs the vm lane that writes the receipt."""
    sigs = _rewrite(root, {"V2": VM_BOXES["V2"]})
    model = _compile(root, bindings={})
    assert _row(model, "V2", sigs).cls == "VMCHECK-SUITE"
    assert model.targets["vm"]["startable"] == 1
    assert not model.quiet
    text = S.render(model)
    rows = WN.live_targets(text, set(), [], ME, NOW, resolve=_lease(False))
    assert "vm" in [t["target"] for t in WN.unstaffed({"targets": rows})]


def test_the_live_vm_brief_names_the_vmcheck_suite_boxes_its_count_holds(root):
    """Review 454f1002.3: the vm count holds each free VMCHECK-SUITE box, so the LIVE-VM run order names them as the vm:check run that settles them; a lane staffed for a count lists every box of it."""
    sigs = _rewrite(root, {"V2": VM_BOXES["V2"]})
    model = _compile(root, bindings={})
    assert model.targets["vm"]["vmcheck_boxes"] == [(_row(model, "V2", sigs).plan, sigs["V2"])]
    text = S.render(model)
    live = text.split("## LIVE run order per target", 1)[1]
    vm = live.split("### LIVE-VM", 1)[1].split("\n### ", 1)[0]
    step = [ln for ln in vm.splitlines() if "vm:check run" in ln]
    assert len(step) == 1, vm
    assert sigs["V2"] in step[0], vm
    assert "VMCHECK-SUITE boxes (1)" in step[0], step


def test_a_prod_box_is_startable_without_a_runner_item(root):
    """All of production (ruling ASKED:2026-12-17T05:50Z): production is counted like every other live target, so a startable prod box with no `runner:prod` item leaves prod unstaffed, not held by default."""
    box = {
        "P1": "- [ ] P1 [prod] the production receipt of the fixture plan\n"
        "  - Accept: `live-proof prod account-health`\n"
    }
    sigs = _rewrite(root, box)
    model = _compile(root, bindings={})
    row = _row(model, "P1", sigs)
    assert row.cls == "LIVE-PROD", row
    assert model.targets["prod"]["startable"] == 1
    assert model.targets["prod"]["state"] == "unstaffed"
    text = S.render(model)
    rows = WN.live_targets(text, set(), [], ME, NOW, resolve=_lease(False))
    prod = next(t for t in rows if t["target"] == "prod")
    assert (prod["state"], prod["startable"]) == ("unstaffed", 1)
    assert "prod" in [t["target"] for t in WN.unstaffed({"targets": rows})]


def test_a_free_single_command_hand_drill_is_a_small_piece_and_a_quoted_word_is_not(root):
    boxes = {
        **TARGET_BOXES,
        "B6": "- [ ] B6 [bench] the key is rotated on bench\n"
        "  - Accept: the `privateKey` field reads the new value\n",
    }
    sigs = _rewrite(root, {**BOXES, **boxes})
    model = _compile(root)
    assert _row(model, "B6", sigs).cls == "HAND-DRILL"
    drills = {r.id: why for r, why in S.small_pieces(model.rows)["g"]}
    assert drills["B1"] == "on bench: `./rdc.sh --config eu-bench license renew`"
    assert drills["B2"].startswith("on hostinger: `bash ")
    assert "B6" not in drills


# ---- the facts sidecar (operator-ordered brief and writers-now shared facts, step A) ----------


def test_the_facts_sidecar_carries_the_survey_facts_and_the_dry_run_flag(root, tmp_path):

    model = _compile(root)
    survey = tmp_path / "survey.md"
    survey.write_text(S.render(model), encoding="utf-8")
    path = S.write_facts(model, survey, True, NOW)
    assert path == tmp_path / "survey.facts.json"
    doc = json.loads(path.read_text(encoding="utf-8"))
    assert set(doc) == {
        "version",
        "dry_run",
        "written_at",
        "state_sig",
        "totals",
        "targets",
        "clusters",
        "leverage",
        "small_pieces",
    }
    assert doc["version"] == 1
    assert doc["dry_run"] is True
    assert doc["written_at"] == "2026-12-04T06:00:00Z"
    assert doc["state_sig"] == model.state_sig
    assert set(doc["clusters"]) == {"startable", "held"}
    assert all(set(t) == {"target", "startable", "state", "item"} for t in doc["targets"])
    assert set(doc["small_pieces"]) == {k for k, _t in S.SMALL_BUCKETS}
    text = survey.read_text(encoding="utf-8")
    md = {
        m.group(1): int(m.group(2))
        for m in re.finditer(
            r"^\| (\S+) \| (\d+) \|$", text.split("## Totals")[1].split("##")[0], re.MULTILINE
        )
    }
    assert md.pop("total") == len(model.rows)
    assert md == doc["totals"]
    assert sum(doc["totals"].values()) == len(model.rows)
    assert S.write_facts(model, survey, False, NOW) == path
    assert json.loads(path.read_text())["dry_run"] is False


# ---- rule order: the accept route, landed trailers, stale lease copies, bare names, [docs] (judge of 2026-12-21) ----

ROUTE_BOXES = {
    "M1": "- [ ] M1 [live] read the bench and the hostinger answers\n"
    "  - Accept: `live-proof hostinger timer-once`\n",
    "M2": "- [ ] M2 [live] read the bench and the hostinger answers\n"
    "  - Accept: `./rdc.sh machine info` rc 0\n",
    "M3": "- [ ] M3 [live] the fake companies answer\n"
    "  - Accept: `./run.sh enterprise proof release --bench` rc 0\n",
    "M4": "- [ ] M4 [live] the suites pass on the bench and the hostinger trees\n"
    "  - Accept: `npm run vm:check -- --changed` rc 0\n",
}


def test_a_live_box_with_no_readable_target_takes_the_accept_route_before_any_guess(root):
    """Rule 4 guessed a target from the text and called the box UNSURE when the text named none or several; the Accept line already decides it (judge of 2026-12-21, PLAN-product-domain-rename.md L11, PLAN-landing-page-video-start.md VS5): a live-proof accept is that target's LIVE class, a vm:check accept VMCHECK-SUITE, an enterprise bench proof a hand drill on bench, and any other accept a hand drill."""
    sigs = _rewrite(root, {**BOXES, **ROUTE_BOXES})
    model = _compile(root)
    got = {b: _row(model, b, sigs) for b in ("L4", "M1", "M2", "M3", "M4")}
    assert (got["M1"].cls, got["M1"].target) == ("LIVE-HOSTINGER", "hostinger"), got["M1"]
    assert (got["M2"].cls, got["M2"].drill_on) == ("HAND-DRILL", ""), got["M2"]
    assert (got["M3"].cls, got["M3"].drill_on) == ("HAND-DRILL", "bench"), got["M3"]
    assert got["M4"].cls == "VMCHECK-SUITE", got["M4"]
    assert got["L4"].cls == "HAND-DRILL", got["L4"]
    assert all(r.rule == "4-accept-route" for r in got.values()), got


def test_control_a_live_box_naming_one_target_keeps_its_keyword_rule(root):
    boxes = {**BOXES, "M5": "- [ ] M5 [live] read the hostinger answer\n"}
    sigs = _rewrite(root, boxes)
    row = _row(_compile(root), "M5", sigs)
    assert (row.cls, row.rule, row.drill_on) == ("HAND-DRILL", "4-live-keyword", "hostinger"), row


def _git(cwd, *args):
    subprocess.run(
        [
            "git",
            "-c",
            "user.name=fx",
            "-c",
            "user.email=fx@example.invalid",
            "-c",
            "commit.gpgsign=false",
            "-c",
            "core.hooksPath=/dev/null",
            "-C",
            str(cwd),
            *args,
        ],
        check=True,
        capture_output=True,
    )


def _git_root(root):
    """`root` as a repository on a branch `fx`, with `main` at its first commit, so the merge base is that commit."""
    _git(root, "init", "-q", "-b", "fx")
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "base")
    _git(root, "branch", "main")


def test_a_landed_trailer_classes_any_box_landed_unticked(root):
    """B6 of PLAN-cf-token-hardening.md carries no tag, and three commits of the branch carry its `Plan-Box:` trailer; the binding reader had no row for it, and rule 10 called it UNSURE (judge of 2026-12-21). Check 2 reads the branch's trailers, whatever the tag."""
    boxes = {
        **BOXES,
        "U2": "- [ ] U2 move the store to the scoped token in `docs/fx/u2.py`\n",
        "D3": "- [ ] D3 [lead] close the plan record of the store\n",
        "K2": "- [ ] K2 [docs] the store page in `docs/fx/k2.md`\n",
    }
    sigs = _rewrite(root, boxes)
    _git_root(root)
    trailers = "".join(
        "Plan-Box: PLAN-fx.md#%s clauses=all\n" % sigs[b] for b in ("U2", "D3", "K2")
    )
    _git(root, "commit", "-q", "--allow-empty", "-m", "feat: the store\n\n" + trailers)
    model = _compile(root)
    for box_id in ("U2", "D3", "K2"):
        row = _row(model, box_id, sigs)
        assert (row.cls, row.rule) == ("LANDED-UNTICKED", "5-landed-trailer"), row
        assert row.landed
        assert row.accept == "local"
    # The control: the untagged box with no trailer stays UNSURE.
    assert _row(model, "U1", sigs).cls == "UNSURE"


def test_a_path_only_a_stale_lease_copy_holds_is_absent(root, tmp_path):
    """MA16 of PLAN-machine-access-approvals.md: the file it named exists in three leases cut before a commit moved it, and in no lease commit and no dirty path, yet rule 8 called it IN-LEASE work (judge of 2026-12-21). A lease holds work on a path only through an unlanded commit or a dirty path."""
    gate = pathlib.Path(root) / "docs" / "fx" / "new_gate.py"
    gate.write_text("x = 1\n", encoding="utf-8")
    _git_root(root)
    lease = tmp_path / "lease-b"
    _git(tmp_path, "clone", "-q", root, str(lease))
    _git(root, "rm", "-q", "docs/fx/new_gate.py")
    _git(root, "commit", "-q", "-m", "move the gate")
    _git(lease, "fetch", "-q", "origin")
    row = _row(_compile(root, trees=[str(lease)]), "W6")
    assert (row.cls, row.rule) == ("CODE-START", "8-absent"), row
    # A dirty path in the lease is work on it.
    (lease / "docs" / "fx" / "new_gate.py").write_text("x = 2\n", encoding="utf-8")
    row = _row(_compile(root, trees=[str(lease)]), "W6")
    assert (row.cls, row.rule) == ("UNSURE", "8-in-lease"), row
    # So is an unlanded lease commit touching it.
    _git(lease, "commit", "-q", "-am", "the gate")
    row = _row(_compile(root, trees=[str(lease)]), "W6")
    assert (row.cls, row.rule) == ("UNSURE", "8-in-lease"), row
    assert "IN-LEASE" in row.candidates


def test_a_bare_file_name_resolves_through_the_tracked_files(root):
    """O10 and GR9 named `single-sign-on.md` and `guards/class-hold.ts`, no root-anchored path, so rule 8 looked for nothing (judge of 2026-12-21). A bare name or a relative path that exactly one tracked path ends with is that path."""
    deep = pathlib.Path(root) / "docs" / "fx" / "deep"
    deep.mkdir(parents=True)
    (deep / "uniq_reader.py").write_text("x = 1\n", encoding="utf-8")
    (deep / "exists.py").write_text("x = 1\n", encoding="utf-8")
    boxes = {
        **BOXES,
        "N1": "- [ ] N1 [writer] one more case in uniq_reader.py.\n",
        "N2": "- [ ] N2 [writer] one more case in `deep/uniq_reader.py`\n",
        "N3": "- [ ] N3 [writer] one more case in exists.py\n",
    }
    sigs = _rewrite(root, boxes)
    _git_root(root)
    model = _compile(root)
    for box_id in ("N1", "N2"):
        row = _row(model, box_id, sigs)
        assert (row.cls, row.rule) == ("UNSURE", "8-present"), row
        assert "docs/fx/deep/uniq_reader.py" in row.check
    # The control: a name two tracked paths end with resolves to neither.
    assert _row(model, "N3", sigs).rule == "8-no-file"


def test_a_docs_box_is_writer_work(root):
    """D1 of PLAN-d1-eu-jurisdiction.md is tagged `[docs]`, which no rule read, so it was UNSURE under `10-no-rule` (judge of 2026-12-21); docs are written by a writer, so the box takes the writer rules."""
    boxes = {
        **BOXES,
        "K1": "- [ ] K1 [docs] the page in `docs/fx/k1.md`\n",
        "K3": "- [ ] K3 [docs] the second page in `docs/fx/k3.md`. Depends on: L2\n",
        "K4": "- [ ] K4 [docs] the third page in `docs/fx/k4.md`. Depends on: W2\n",
    }
    sigs = _rewrite(root, boxes)
    model = _compile(root)
    k1, k3, k4 = (_row(model, b, sigs) for b in ("K1", "K3", "K4"))
    assert (k1.cls, k1.rule) == ("CODE-START", "8-absent"), k1
    assert (k3.cls, k3.rule) == ("HELD", "7-held-blocker"), k3
    assert [(b.sig, b.cls) for b in k3.blockers] == [(sigs["L2"], "LIVE-HOSTINGER")]
    assert k4.cls == "CODE-START", k4
    assert "the lead ticks W2" in k4.unlock, k4


@pytest.mark.parametrize("header", ["Status: held", "Status: approved\nWriters: none"])
def test_a_docs_box_of_a_held_plan_is_held_like_a_writer_box(root, header):
    """Review ed604b33.1: the docs path returned the box by absence and never read that its plan is held."""
    text = _plan({**BOXES, "K1": "- [ ] K1 [docs] the page in `docs/fx/k1.md`\n"})
    text = text.replace("Status: approved", header, 1)
    (pathlib.Path(root) / REL).write_text(text, encoding="utf-8")
    k1 = _row(_compile(root), "K1", _sigs(text))
    assert (k1.cls, k1.rule) == ("HELD", "7-held-plan"), k1
