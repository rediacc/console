"""The ready `[writer]` boxes and the IDLE CAPACITY block (agent/plans/PLAN-idle-writer-capacity.md I2, I3; operator rulings R1-R4 of 2026-11-09).

On 2026-11-09 most of the then writer capacity sat idle for hours while PLAN-enterprise-isolation.md had `[writer]` boxes a writer could take, and no check said so. `wl_boxready.ready_boxes` lists those boxes, and `idle_capacity_text` is the block the Stop hook raises when ready boxes have no writer; with no writer limit (agent/plans/PLAN-unlimited-writers.md) it counts no slots.
"""

from __future__ import annotations

import ast
import datetime
import fcntl
import importlib
import json
import os
import pathlib
import subprocess
import time
from typing import Any

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests.test_plan_gate import _plan_root, _t

syspath.on_sys_path(plan_gate.STOP_DIR)
B = importlib.import_module("wl_boxready")
D = importlib.import_module("wl_plandeps")
E = importlib.import_module("wl_effort")
W = importlib.import_module("wl_writersnow")

TICKED = "    (ticked) 2026-11-09T08:00:00Z by d778be9d: commit:abc1234567 the evidence line\n"


def _plan(boxes, depends="no-dep -- stands alone in this fixture", owns="docs/{name}/**", extra=""):
    return (
        "# PLAN\nStatus: approved\nOwner: d778be9d\nDepends-On: %s\nPriority: P2 -- seed\n"
        "Concurrency: parallel\nOwns: %s\n%s\n## Boxes\n%s" % (depends, owns, extra, boxes)
    )


LIVE_ONLY = _plan(
    "- [x] C1 [writer] the code landed\n" + TICKED + "- [ ] V1 [live] deploy and prove it\n"
    "- [ ] H1 [operator window] after release\n- [ ] L8 [ops, post-merge] acceptance\n"
)

ENT = _plan(
    "- [ ] S2 [writer] signer service and Worker\n"
    "  Owns: docs/ent/signer/**, docs/ent/signer_test.py (new).\n"
    "- [ ] S3 [writer] the signer client\n  Owns: docs/ent/client.py\n  Depends on: S2.\n"
    "- [ ] C9 an untagged code box\n"
    "- [ ] G9 [writer, post-merge] after the merge\n"
    "- [ ] V1 [live] bench proof\n"
    "- [ ] K2 [writer] ring runner\n  Owns: docs/ent/rings.py\n"
)


def _root(tmp_path, plans, promoted):
    return _plan_root(tmp_path, plans, promoted)


def _ids(ready):
    return [(pathlib.Path(b.rel).name, b.id) for b in ready]


def _sig(text, box_id):
    return next(b.sig for b in D.plan_boxes(text) if b.id == box_id)


def test_tag_grammar():
    assert B.writer_tagged("S2 [writer] signer") is True
    assert B.writer_tagged("S2 [writer, opus] signer") is True
    assert B.writer_tagged("C9 an untagged code box") is False
    assert B.writer_tagged("V1 [live] proof") is False
    assert B.non_writer("V1 [live] proof") is True
    assert B.non_writer("H1 [hostinger rollout] setup") is True
    assert B.non_writer("S2 [writer] x") is False
    assert B.non_writer("C9 an untagged code box") is False
    assert B.post_merge("G9 [writer, post-merge] x") is True
    assert B.post_merge("SC13b run. Depends on: SC13a and this PR's merge") is True
    assert B.post_merge("S2 [writer] x") is False


def test_wire_tag_marks_the_switch_on_box_and_never_makes_it_non_writer():
    # merge groups D2: `wire` sits beside writer/lead and only says "this box lights the group".
    assert B.WIRE == "wire"
    assert B.startable("MG3 [writer, wire] register the gate") is True
    assert B.writer_tagged("MG3 [writer, wire] register the gate") is True
    assert B.wire_tagged("MG3 [writer, wire] register the gate") is True
    assert B.wire_tagged("MG17 [lead, wire] flip the mode") is True
    assert B.startable("MG17 [lead, wire] flip the mode") is False
    assert B.non_writer("MG17 [lead, wire] flip the mode") is True
    # A bare `[wire]` box is not non-writer: wire is no writer-excluding word.
    assert B.non_writer("W1 [wire] mount the route") is False
    # Silent controls: no wire word, no tag, and `wire` outside the first tag.
    assert B.wire_tagged("S2 [writer] signer") is False
    assert B.wire_tagged("C9 an untagged code box that mentions wire") is False
    assert B.wire_tagged("S2 [writer] wire the route [wire]") is False


def test_box_wire_reads_every_wire_line_as_a_path_literal_pair():
    block = (
        "- [ ] W1 [writer, wire] mount it\n"
        "  Wire: private/account/src/app.ts ~ app.route('/vault'\n"
        "  Wire: `packages/cli/src/cli.ts` ~ registerVaultCommand(program)\n"
    )
    assert B.box_wire(block) == (
        ("private/account/src/app.ts", "app.route('/vault'"),
        ("packages/cli/src/cli.ts", "registerVaultCommand(program)"),
    )


def test_a_malformed_wire_line_yields_no_pair_and_does_not_raise():
    for bad in (
        "  Wire: private/account/src/app.ts\n",  # no ~
        "  Wire: ~ app.route(\n",  # no path
        "  Wire: private/account/src/app.ts ~   \n",  # no literal
        "  Wire: two words ~ x\n",  # a path with a space is no path
    ):
        assert B.box_wire("- [ ] W1 [writer, wire] x\n" + bad) == (), bad
    # A literal-less line never borrows the next line as its literal.
    assert B.box_wire("- [ ] W1 [wire] x\n  Wire: a.ts ~\n  Wire: b.ts ~ c\n") == (("b.ts", "c"),)
    assert B.box_wire("") == ()
    assert B.box_wire(None) == ()
    # Control: a box with no Wire: line at all.
    assert B.box_wire("- [ ] S2 [writer] x\n  Owns: docs/x.py\n") == ()


def test_the_2026_11_09_shape_names_the_ready_writer_boxes(tmp_path):
    """Five in-set plans with live-only boxes and a Promoted plan with ready `[writer]` boxes: S2 and K2 are named; S3 waits on S2, C9 is untagged (R3), G9 is post-merge and V1 is live."""
    plans = dict.fromkeys(("p1", "p2", "p3", "p4", "p5"), LIVE_ONLY)
    plans["ent"] = ENT
    root = _root(tmp_path, plans, ["p1", "p2", "p3", "p4", "p5", "ent"])
    ready, skipped = B.ready_boxes(root)
    assert _ids(ready) == [("PLAN-ent.md", "S2"), ("PLAN-ent.md", "K2")]
    why = {s.id: s.why for s in skipped}
    assert "S2" in why["S3"]
    assert "post-merge" in why["G9"]
    assert ready[0].sig == _sig(ENT.replace("{name}", "ent"), "S2")
    assert ready[0].owns == ("docs/ent/signer/**", "docs/ent/signer_test.py")


def test_a_ticked_prerequisite_box_frees_its_dependent(tmp_path):
    done = ENT.replace(
        "- [ ] S2 [writer] signer service and Worker\n",
        "- [x] S2 [writer] signer service and Worker\n" + TICKED,
    )
    root = _root(tmp_path, {"ent": done}, ["ent"])
    assert _ids(B.ready_boxes(root)[0]) == [("PLAN-ent.md", "S3"), ("PLAN-ent.md", "K2")]


def test_a_hyphenated_same_plan_dependency_holds_the_box(tmp_path):
    """2026-12-12 misfire: IDLE CAPACITY named SU-ME ready while its `Depends on: SU-MA, SU-MB.` boxes were open."""
    su = _plan(
        "- [ ] SU-MA [writer] batch A\n  Owns: docs/su/a.py\n"
        "- [ ] SU-MB [writer] batch B\n  Owns: docs/su/b.py\n"
        "- [ ] SU-ME [writer] batch E\n  Owns: docs/su/e.py\n  Depends on: SU-MA, SU-MB.\n"
        "  (corrected 2026-12-06) a correction line under the box.\n"
    )
    root = _root(tmp_path, {"su": su}, ["su"])
    ready, skipped = B.ready_boxes(root)
    assert _ids(ready) == [("PLAN-su.md", "SU-MA"), ("PLAN-su.md", "SU-MB")]
    why = {s.id: s.why for s in skipped}
    assert "SU-MA" in why["SU-ME"]


def test_held_plans_and_writers_none_are_skipped(tmp_path):
    held = ENT.replace("Status: approved", "Status: held")
    none = ENT.replace("Owner: d778be9d\n", "Owner: d778be9d\nWriters: none -- sibling repos\n")
    root = _root(tmp_path, {"h": held, "n": none, "ent": ENT}, ["h", "n", "ent"])
    assert {pathlib.Path(b.rel).name for b in B.ready_boxes(root)[0]} == {"PLAN-ent.md"}


def test_a_box_a_worklist_item_tracks_is_not_named(tmp_path):
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    text = ENT.replace("{name}", "ent")
    items = [
        {
            "id": "aa11bb22",
            "state": ">",
            "worker": "a1",
            "owner": "d778be9d",
            "text": "PLAN-ent S2 %s writer (lease); land, rerun accept" % _sig(text, "S2"),
        },
    ]
    ready, skipped = B.ready_boxes(root, items=items, live_agents={"a1"})
    assert _ids(ready) == [("PLAN-ent.md", "K2")]
    assert any(s.id == "S2" and "#aa11bb22" in s.why for s in skipped)
    # A box id with the plan name tracks it too when a live agent holds the lease, and a ticked item tracks nothing.
    by_id = [
        {"id": "cc", "state": ">", "worker": "a9", "owner": "x", "text": "PLAN-ent K2 ring runner"}
    ]
    assert _ids(B.ready_boxes(root, items=by_id, live_agents={"a9"})[0]) == [("PLAN-ent.md", "S2")]
    closed = [{"id": "cc", "state": "x", "owner": "x", "text": "PLAN-ent K2 ring runner"}]
    assert len(B.ready_boxes(root, items=closed, live_agents={"a9"})[0]) == 2


def test_a_stale_note_or_a_gone_worker_does_not_hide_a_ready_box(tmp_path):
    """#9cb7b1fd: an open or deferred note, a lease to a gone worker or to a shell names the box without anyone working it, so the box stays ready; the live-agent lease and the in-flight binding of the same box (controls) still hide it."""
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    text = ENT.replace("{name}", "ent")
    note = "PLAN-ent S2 %s writer (lease)" % _sig(text, "S2")
    for state, worker in ((" ", ""), ("?", ""), (">", "gone1"), (">", "bash1"), (">", "lead")):
        items = [{"id": "aa", "state": state, "worker": worker, "owner": "x", "text": note}]
        got = B.ready_boxes(root, items=items, live_agents={"a1"})[0]
        assert ("PLAN-ent.md", "S2") in _ids(got), (state, worker)
    live = [{"id": "aa", "state": ">", "worker": "a1", "owner": "x", "text": note}]
    assert ("PLAN-ent.md", "S2") not in _ids(B.ready_boxes(root, items=live, live_agents={"a1"})[0])
    # Control: the same lease with no live agent reads as stale.
    assert ("PLAN-ent.md", "S2") in _ids(B.ready_boxes(root, items=live)[0])
    bound = {("agent/plans/PLAN-ent.md", _sig(text, "S2")): {"state": "IN-FLIGHT"}}
    got, skipped = B.ready_boxes(root, bindings=bound)
    assert ("PLAN-ent.md", "S2") not in _ids(got)
    assert any(s.id == "S2" and s.why.startswith("in flight: lease") for s in skipped)


REL_ENT = "agent/plans/PLAN-ent.md"
LANDED_SHA = "0123456789abcdef0123456789abcdef01234567"


def _bound(text, **rows):
    """A `wl_boxaudit.bindings` answer: {(plan rel, sig): row} for each `<box id>=<row>`."""
    return {
        (REL_ENT, _sig(text, box)): {"plan": REL_ENT, "sig": _sig(text, box), **row}
        for box, row in rows.items()
    }


def test_bound_boxes_are_skipped_with_the_land_and_the_judge_command(tmp_path):
    """PLAN-box-lease-binding BB3: an IN-FLIGHT box is skipped with the land line, a LANDED-AWAITING-TICK box with the judge line, each Skip carrying its state. The control, an empty bindings map, lists both READY."""
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    text = ENT.replace("{name}", "ent")
    bound = _bound(
        text,
        S2={"state": "IN-FLIGHT", "lease": "d778be9d-42", "commits": 2, "status": "live"},
        K2={"state": "LANDED-AWAITING-TICK", "landed": [LANDED_SHA]},
    )
    ready, skipped = B.ready_boxes(root, bindings=bound, me="d778be9d-full-session")
    assert _ids(ready) == []
    why = {s.id: (s.state, s.why) for s in skipped}
    assert why["S2"] == (
        "IN-FLIGHT",
        (
            "in flight: lease d778be9d-42, 2 unlanded commit(s): "
            "./run.sh worktree land d778be9d-42 --all --me d778be9d"
        ),
    )
    assert why["K2"] == (
        "LANDED-AWAITING-TICK",
        "landed, awaiting tick: %s: worklist.py --box-judge d778be9d %s %s --write"
        % (LANDED_SHA[:12], REL_ENT, _sig(text, "K2")),
    )
    # A stranded lease says so; an unknown session prints the placeholder.
    stranded = _bound(text, S2={"state": "IN-FLIGHT", "lease": "L9", "status": "stranded"})
    got = {s.id: s.why for s in B.ready_boxes(root, bindings=stranded)[1]}
    assert got["S2"].startswith("in flight: lease L9 (stranded), 0 unlanded commit(s)")
    assert got["S2"].endswith("--all --me <me>")
    # Control: no binding, both READY.
    assert _ids(B.ready_boxes(root, bindings={})[0]) == [
        ("PLAN-ent.md", "S2"),
        ("PLAN-ent.md", "K2"),
    ]


def test_bound_boxes_leave_the_idle_capacity_block(tmp_path):
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    text = ENT.replace("{name}", "ent")
    s2, k2 = _sig(text, "S2"), _sig(text, "K2")
    bound = _bound(
        text,
        S2={"state": "IN-FLIGHT", "lease": "L1", "commits": 1},
        K2={"state": "LANDED-AWAITING-TICK", "landed": [LANDED_SHA]},
    )
    assert _text(root, bindings=bound) == ""
    only_k2 = _bound(text, K2={"state": "LANDED-AWAITING-TICK", "landed": [LANDED_SHA]})
    shown = _text(root, bindings=only_k2)
    assert "PLAN-ent.md#%s" % s2 in shown
    assert "PLAN-ent.md#%s" % k2 not in shown
    # Control: an empty map names both.
    both = _text(root, bindings={})
    assert "PLAN-ent.md#%s" % s2 in both
    assert "PLAN-ent.md#%s" % k2 in both


def test_a_judged_partial_box_is_ready_with_a_code_remainder_and_held_with_a_live_one(tmp_path):
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    text = ENT.replace("{name}", "ent")
    code = _bound(
        text,
        S2={"state": "JUDGED-PARTIAL", "owed": "code", "remaining": ["c2", "c3"]},
        K2={"state": "JUDGED-PARTIAL", "owed": "live", "remaining": ["c4"]},
    )
    ready, skipped = B.ready_boxes(root, bindings=code)
    assert _ids(ready) == [("PLAN-ent.md", "S2")]
    assert ready[0].text.endswith(" (judged partial, remaining: c2, c3)")
    held = next(s for s in skipped if s.id == "K2")
    assert (held.state, held.why) == ("JUDGED-PARTIAL", "judged partial: owes live")
    # A partial row with no owed kind is a code remainder too.
    bare = _bound(text, K2={"state": "JUDGED-PARTIAL", "owed": "", "remaining": []})
    got = [b for b in B.ready_boxes(root, bindings=bare)[0] if b.id == "K2"]
    assert got
    assert got[0].text.endswith("(judged partial, remaining: unnamed)")
    # Control: with no binding the READY text carries no remainder.
    plain = B.ready_boxes(root, bindings={})[0]
    assert not any("judged partial" in b.text for b in plain)


def test_owns_overlap_with_work_in_flight_and_between_picks(tmp_path):
    clash = _plan(
        "- [ ] A1 [writer] first\n  Owns: docs/shared/x.py\n"
        "- [ ] A2 [writer] second\n  Owns: docs/shared/**\n"
        "- [ ] A3 [writer] third\n  Owns: docs/other.py\n"
    )
    root = _root(
        tmp_path, {"c": clash, "w": _plan("- [ ] W1 [writer] x\n", owns="docs/other.py")}, ["c"]
    )
    # Two ready boxes never claim one file: A2 overlaps A1, which came first.
    ready, skipped = B.ready_boxes(root)
    assert _ids(ready) == [("PLAN-c.md", "A1"), ("PLAN-c.md", "A3")]
    assert any(s.id == "A2" and "overlap" in s.why for s in skipped)
    # A live writer serving PLAN-w holds its header Owns, so A3 waits.
    assert _ids(B.ready_boxes(root, live_plans=("PLAN-w.md",))[0]) == [("PLAN-c.md", "A1")]
    # A leased box of the same plan holds its own Owns: A1 in flight holds A2 as well.
    items = [
        {
            "id": "dd",
            "state": ">",
            "worker": "a2",
            "owner": "x",
            "text": "PLAN-c A1 %s writer" % _sig(clash, "A1"),
        }
    ]
    assert _ids(B.ready_boxes(root, items=items, live_agents={"a2"})[0]) == [("PLAN-c.md", "A3")]


def test_a_live_only_prerequisite_does_not_hold_writer_boxes(tmp_path):
    """The enterprise case: its header waits on a plan whose open boxes are all `[live]` and on a task edge to a `[live]` box. A writer box builds on the prerequisite's code, which has landed."""
    dep = _plan(
        "- [x] R1 [writer] the rename code\n"
        + TICKED
        + "- [ ] L6 [live] deploy us\n- [ ] M1 [live, post-merge] merge\n"
    )
    web = _plan(
        "- [x] W1 [writer] lookup\n"
        + TICKED
        + "- [ ] M3 [live] one real mail\n- [ ] W9 still code\n"
    )
    ent = ENT.replace(
        "Depends-On: no-dep -- stands alone in this fixture",
        "Depends-On: PLAN-dep.md, PLAN-web.md#M3",
    )
    root = _root(tmp_path, {"dep": dep, "web": web, "ent": ent}, ["ent"])
    assert _ids(B.ready_boxes(root)[0]) == [("PLAN-ent.md", "S2"), ("PLAN-ent.md", "K2")]
    # CONTROL: an untagged open box in the prerequisite holds every writer box that states no line.
    dep2 = dep + "- [ ] R2 more rename code\n"
    root2 = _root(tmp_path / "two", {"dep": dep2, "web": web, "ent": ent}, ["ent"])
    ready2, skipped2 = B.ready_boxes(root2)
    assert ready2 == []
    assert any(s.id == "S2" and "PLAN-dep.md" in s.why for s in skipped2)
    # CONTROL: a task edge to an open code box holds too.
    ent3 = ent.replace("PLAN-web.md#M3", "PLAN-web.md#W9")
    root3 = _root(tmp_path / "three", {"dep": dep, "web": web, "ent": ent3}, ["ent"])
    assert B.ready_boxes(root3)[0] == []


def test_the_given_plan_set_is_read_only(tmp_path):
    root = _root(tmp_path, {"ent": ENT, "b": _plan("- [ ] B1 [writer] b\n")}, ["ent", "b"])
    got = B.ready_boxes(root, plans=(_t("b"),))[0]
    assert _ids(got) == [("PLAN-b.md", "B1")]


# ---------------------------------------------------------------- the block


def _text(root, **kw):
    args = {
        "phase": False,
        "plans": None,
        "live_plans": (),
        "items": (),
        "me8": "d778be9d",
    }
    args.update(kw)
    return B.idle_capacity_text(root, **args)


def test_the_block_names_boxes_and_the_spawn_command(tmp_path):
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    text = _text(root)
    sig = _sig(ENT.replace("{name}", "ent"), "S2")
    assert text.startswith("IDLE CAPACITY")
    assert "PLAN-ent.md#%s" % sig in text
    assert "/writers-now PLAN-ent.md" in text
    assert "IDLE CAPACITY: 2 ready `[writer]` box(es)" in text
    assert "slot" not in text


def test_the_block_stands_down_in_a_babysit_or_merge_phase(tmp_path):
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    assert _text(root, phase=True) == ""
    # CONTROL: the same root outside the phase names its boxes.
    assert _text(root).startswith("IDLE CAPACITY")


def test_the_block_is_silent_with_no_ready_box(tmp_path):
    root = _root(tmp_path, {"l": LIVE_ONLY}, ["l"])
    assert _text(root) == ""


def test_the_effort_table_owns_the_key_and_the_hook_produces_it():
    blocking, _advisory = E.produced_keys()
    assert "idle-capacity" in blocking
    table = json.loads(pathlib.Path(E.TABLE_PATH).read_text(encoding="utf-8"))
    assert table["checks"]["idle-capacity"] == {"block": "on"}
    assert E.table_problems(table, *E.produced_keys()) == []


def test_the_pr_loop_profile_keeps_the_key():
    tree = ast.parse((plan_gate.STOP_DIR / "wl_checks.py").read_text(encoding="utf-8"))
    keeps = next(
        n.value
        for n in ast.walk(tree)
        if isinstance(n, ast.Assign)
        and any(getattr(t, "id", "") == "IDLE_KEEPS" for t in n.targets)
    )
    assert "idle-capacity" in ast.unparse(keeps)


# PLAN-push-decoupling N2: readiness reads `Needs:` (D3.3). A fake probe answers each fact and records what was asked, so a `none` box is shown to start without any receipt, bench or push question.

WHY_CD = " -- only the CD pipeline deploys the edge channel"
NEEDS_PLAN = _plan(
    "- [ ] W0 [writer] no line at all\n"
    "- [ ] W1 [writer] the parser\n    Needs: none\n"
    "- [ ] W2 [writer] the fleet code\n    Needs: verified-vmcheck\n"
    "- [ ] W3 [writer] the worker code\n    Needs: bench-deploy\n"
    "- [ ] W4 [writer] the tip check\n    Needs: pushed-head\n"
    "- [ ] W5 [writer] the edge check after the merge\n"
    "  (corrected 2026-11-18) GitHub-only: CD" + WHY_CD + "\n"
    "- [ ] W6 [writer] the bench run\n"
    "  (corrected 2026-11-18) Local-route: deploy-bench" + WHY_CD + "\n"
    "- [ ] W7 [writer] the bad value\n    Needs: soon\n"
)


class FakeProbe:
    def __init__(self, vmcheck=False, bench=False, pushed=False):
        self.asked = []
        # The Owns globs each vmcheck question was charged with.
        self.owns = []
        self.facts = {"vmcheck": vmcheck, "bench": bench, "pushed": pushed}

    def _ask(self, name):
        def answer(*args):
            self.asked.append(name)
            if name == "vmcheck":
                self.owns.append(args[0])
            return self.facts[name]

        return answer

    def probe(self):
        return B.NeedsProbe(self._ask("vmcheck"), self._ask("bench"), self._ask("pushed"))


def _needs_ready(tmp_path, **facts):
    # One fresh root per call: a test asks twice, once per state.
    fresh = tmp_path / ("r%d" % len(list(tmp_path.iterdir())))
    fresh.mkdir()
    root = _root(fresh, {"n": NEEDS_PLAN}, ["n"])
    fake = FakeProbe(**facts)
    ready, skipped = B.ready_boxes(root, probe=fake.probe())
    return [b.id for b in ready], {s.id: s.why for s in skipped}, fake.asked


def test_a_none_box_is_ready_on_an_unpushed_tree_with_no_receipt(tmp_path):
    ready, why, _asked = _needs_ready(tmp_path)
    assert ready == ["W0", "W1"]
    assert "needs verified-vmcheck" in why["W2"]
    assert "needs bench-deploy" in why["W3"]
    assert "needs pushed-head" in why["W4"]
    assert "malformed" in why["W7"]


def test_a_none_box_asks_no_probe(tmp_path):
    root = _root(tmp_path, {"n": _plan("- [ ] W1 [writer] the parser\n    Needs: none\n")}, ["n"])
    fake = FakeProbe()
    assert [b.id for b in B.ready_boxes(root, probe=fake.probe())[0]] == ["W1"]
    assert fake.asked == []


def test_verified_vmcheck_is_held_without_an_admitting_receipt_and_ready_with_one(tmp_path):
    assert "W2" not in _needs_ready(tmp_path)[0]
    assert "W2" in _needs_ready(tmp_path, vmcheck=True)[0]


def test_bench_deploy_is_held_while_bench_is_behind_the_branch(tmp_path):
    assert "W3" not in _needs_ready(tmp_path)[0]
    assert "W3" in _needs_ready(tmp_path, bench=True)[0]


def test_pushed_head_is_held_until_the_tip_is_on_its_upstream(tmp_path):
    assert "W4" not in _needs_ready(tmp_path)[0]
    assert "W4" in _needs_ready(tmp_path, pushed=True)[0]


def test_a_box_with_no_line_uses_the_derived_value(tmp_path):
    _ready, why, _asked = _needs_ready(tmp_path, vmcheck=True)
    # GitHub-only derives pushed-head, a deploy-bench route derives bench-deploy.
    assert "needs pushed-head" in why["W5"]
    assert "needs bench-deploy" in why["W6"]
    ready, _why, _asked = _needs_ready(tmp_path, bench=True, pushed=True)
    assert {"W5", "W6"} <= set(ready)
    # A box with no line and no tag derives none, the reading every writer box had before.
    assert "W0" in ready


def test_the_default_probe_runs_each_fact_once(tmp_path):
    probe = B.default_probe(tmp_path)
    for _ in range(3):
        assert probe.pushed() is False
    assert probe.pushed.cache_info().misses == 1


def _git(cwd, *argv):
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(
        GIT_AUTHOR_NAME="f",
        GIT_AUTHOR_EMAIL="f@example.invalid",
        GIT_COMMITTER_NAME="f",
        GIT_COMMITTER_EMAIL="f@example.invalid",
    )
    done = subprocess.run(
        ["git", *argv], cwd=str(cwd), env=env, capture_output=True, text=True, check=True
    )
    return done.stdout.strip()


def _repo(tmp_path):
    work = tmp_path / "work"
    _git(tmp_path, "init", "-q", "-b", "main", str(work))
    (work / "a").write_text("1\n", encoding="utf-8")
    _git(work, "add", "a")
    _git(work, "commit", "-q", "-m", "one")
    return work


def test_the_real_pushed_probe_reads_the_upstream(tmp_path):
    work = _repo(tmp_path)
    origin = tmp_path / "origin.git"
    _git(tmp_path, "init", "-q", "--bare", "-b", "main", str(origin))
    # CONTROL: no upstream at all answers no.
    assert B.head_pushed(work) is False
    _git(work, "remote", "add", "origin", str(origin))
    _git(work, "push", "-q", "-u", "origin", "main")
    assert B.head_pushed(work) is True
    (work / "a").write_text("2\n", encoding="utf-8")
    _git(work, "commit", "-q", "-am", "two")
    assert B.head_pushed(work) is False


def _bench_record(work, **over):
    """A bench deploy record as `deploy_bench.record_version` writes it, from the REAL identity of `work` over the bench surfaces; the fixture repo has no account submodule, so its submodule entries are set to a clean checkout at its pointer (the identity rules are `receipt`'s and judged elsewhere)."""
    receipt = syspath.import_from_ci("rediacc_ci.proof.receipt")
    _surfaces, live_tier = B.live_tier_modules()
    record = receipt.identity(work, live_tier.DEPLOY_RECORD_SURFACES[live_tier.BENCH_CACHE])
    clean = {"pointer": "b" * 40, "checkout": "b" * 40, "modified": False}
    record["submodules"] = {"private/renet": dict(clean), "private/account": dict(clean)}
    record.update(version_id="6b822ba9-1111-4222-8333-444455556666", **over)
    return record


def test_the_real_bench_probe_reads_the_deploy_record(tmp_path):
    work = _repo(tmp_path)
    folder = work / ".ci" / "cache" / "live-deploys"
    folder.mkdir(parents=True)
    assert B.bench_at_branch(work) is False
    # A proxy record and a dirty record carry the head and still do not count.
    (folder / "proxy-bench-eu.json").write_text(json.dumps(_bench_record(work)))
    (folder / "bench-us.json").write_text(json.dumps(_bench_record(work, dirty=True)))
    assert B.bench_at_branch(work) is False
    (folder / "bench-eu.json").write_text(json.dumps(_bench_record(work)))
    assert B.bench_at_branch(work) is True
    # A later commit outside the account surfaces keeps the record (PLAN-proof-tree.md D3); one inside them voids it.
    (work / "a").write_text("2\n", encoding="utf-8")
    _git(work, "commit", "-q", "-am", "two")
    assert B.bench_at_branch(work) is True
    shared = work / "packages" / "shared" / "src" / "x.ts"
    shared.parent.mkdir(parents=True)
    shared.write_text("export const x = 1;\n", encoding="utf-8")
    _git(work, "add", "packages")
    _git(work, "commit", "-q", "-m", "three")
    assert B.bench_at_branch(work) is False


def test_the_bench_probe_admits_an_ancestor_record_with_the_heads_account_digest(tmp_path):
    work = _repo(tmp_path)
    folder = work / ".ci" / "cache" / "live-deploys"
    folder.mkdir(parents=True)
    (folder / "bench-eu.json").write_text(json.dumps(_bench_record(work)))
    for n in range(3):
        (work / "a").write_text("later %d\n" % n, encoding="utf-8")
        _git(work, "commit", "-q", "-am", "later %d" % n)
    assert B.bench_at_branch(work) is True


def test_the_bench_probe_refuses_an_ancestor_record_whose_account_digest_moved(tmp_path):
    work = _repo(tmp_path)
    folder = work / ".ci" / "cache" / "live-deploys"
    folder.mkdir(parents=True)
    (folder / "bench-eu.json").write_text(json.dumps(_bench_record(work)))
    assert B.bench_at_branch(work) is True, "control: the record admits at its own head"
    worker = work / "workers" / "account" / "src" / "index.ts"
    worker.parent.mkdir(parents=True)
    worker.write_text("export {};\n", encoding="utf-8")
    _git(work, "add", "workers")
    _git(work, "commit", "-q", "-m", "account-worker change")
    assert B.bench_at_branch(work) is False


def test_the_bench_probe_refuses_a_record_off_the_branch(tmp_path):
    work = _repo(tmp_path)
    folder = work / ".ci" / "cache" / "live-deploys"
    folder.mkdir(parents=True)
    _git(work, "checkout", "-q", "-b", "side")
    (work / "side.txt").write_text("side\n", encoding="utf-8")
    _git(work, "add", "side.txt")
    _git(work, "commit", "-q", "-m", "side")
    off = _bench_record(work)
    _git(work, "checkout", "-q", "main")
    (folder / "bench-eu.json").write_text(json.dumps(off))
    # The side commit carries the same account digest, so only the ancestry refuses it.
    assert off["inputs"] == _bench_record(work)["inputs"]
    assert B.bench_at_branch(work) is False
    (folder / "bench-eu.json").write_text(json.dumps(_bench_record(work)))
    assert B.bench_at_branch(work) is True, "control: a record at HEAD admits"


def test_the_bench_probe_and_the_recorder_share_one_rule():
    """PLAN-proof-tree.md D3: the probe calls `live_tier.admit_deploy_record`, the function `live_proof._cache_record` calls, so the two cannot drift; the behavioural parity case with its control is in test_ops_live_proof."""
    tree = ast.parse(pathlib.Path(str(B.__file__)).read_text(encoding="utf-8"))
    probe = next(
        n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "bench_at_branch"
    )
    calls = {
        n.func.attr
        for n in ast.walk(probe)
        if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)
    }
    assert "admit_deploy_record" in calls


def test_a_broken_live_tier_module_answers_no_for_bench(tmp_path, monkeypatch, capsys):
    work = _repo(tmp_path)
    folder = work / ".ci" / "cache" / "live-deploys"
    folder.mkdir(parents=True)
    (folder / "bench-eu.json").write_text(json.dumps(_bench_record(work)))

    def broken():
        raise SyntaxError("invalid syntax")

    monkeypatch.setattr(B, "live_tier_modules", broken)
    assert B.bench_at_branch(work) is False
    assert "proof module" in capsys.readouterr().err


def test_a_broken_proof_module_answers_no_instead_of_raising(tmp_path, monkeypatch):
    """Finding abd2a6ba.1: a syntax error in syspath.py or a proof module is an answer of no, as the docstring promises."""

    def broken():
        raise SyntaxError("invalid syntax")

    monkeypatch.setattr(B, "proof_modules", broken)
    assert B.vmcheck_admits(_repo(tmp_path)) is False


def test_a_syntax_error_in_a_proof_module_is_named_on_stderr(tmp_path, monkeypatch, capsys):
    """bc8c2dab.4: the no for a broken proof module is not silent, so the operator can see why vm:check never admits."""

    def broken():
        raise SyntaxError("invalid syntax")

    monkeypatch.setattr(B, "proof_modules", broken)
    assert B.vmcheck_admits(_repo(tmp_path)) is False
    assert "proof module" in capsys.readouterr().err


def test_control_an_ordinary_probe_failure_stays_quiet(tmp_path, monkeypatch, capsys):
    def broken():
        raise ImportError("no module")

    monkeypatch.setattr(B, "proof_modules", broken)
    assert B.vmcheck_admits(_repo(tmp_path)) is False
    assert capsys.readouterr().err == ""


def test_the_real_vmcheck_probe_answers_no_with_no_receipt(tmp_path):
    # The probe swallows import failures, so the hop is proven to load on its own: a wrong path would answer no for every tree and this case would still pass.
    assert B.SYSPATH_HOP.is_file()
    surfaces, vm_tier = B.proof_modules()
    assert callable(vm_tier.admit)
    assert callable(vm_tier.chain_for)
    assert callable(surfaces.inputs)
    assert B.vmcheck_admits(_repo(tmp_path)) is False
    assert B.vmcheck_admits(tmp_path / "not-a-repo") is False


# PLAN-proof-tree D2: `verified-vmcheck` charges the VM sides of the box's Owns (else its plan's), with HEAD's per-phase digests, so an account-only commit no longer holds a renet box.

OWNED_PLAN = _plan(
    "- [ ] W1 [writer] the fleet code\n    Needs: verified-vmcheck\n"
    "  Owns: packages/cli/src/remote/**\n"
    "- [ ] W2 [writer] the plan-wide fleet code\n    Needs: verified-vmcheck\n",
    owns="packages/shared/src/**, docs/owned/**",
)


def test_verified_vmcheck_is_asked_for_the_boxs_owns_else_the_plans(tmp_path):
    root = _root(tmp_path, {"o": OWNED_PLAN}, ["o"])
    fake = FakeProbe(vmcheck=True)
    ready, _skipped = B.ready_boxes(root, probe=fake.probe())
    assert [b.id for b in ready] == ["W1", "W2"]
    assert fake.owns == [
        ("packages/cli/src/remote/**",),
        ("packages/shared/src/**", "docs/owned/**"),
    ]


def test_needs_hold_passes_its_owns_only_to_the_vmcheck_probe():
    fake = FakeProbe(vmcheck=True, bench=True)
    vm_box = "- [ ] W [writer] x\n    Needs: verified-vmcheck\n"
    bench_box = "- [ ] W [writer] x\n    Needs: bench-deploy\n"
    assert B.needs_hold(vm_box, fake.probe(), ("a/**",)) == ""
    assert B.needs_hold(bench_box, fake.probe(), ("a/**",)) == ""
    assert fake.owns == [("a/**",)]
    assert fake.asked == ["vmcheck", "bench"]


def test_the_default_vmcheck_probe_is_cached_per_owns(tmp_path, monkeypatch):
    calls: list[Any] = []
    monkeypatch.setattr(
        B, "vmcheck_admits", lambda _root, owns=(): (calls.__iadd__([owns]), False)[1]
    )
    probe = B.default_probe(tmp_path)
    for _ in range(3):
        assert probe.vmcheck(("a/**",)) is False
        assert probe.vmcheck(("b/**",)) is False
    assert calls == [("a/**",), ("b/**",)]


def _vm_repo(tmp_path):
    """A console-shaped repository holding a cli-remote file (the renet phase) and a shared file (the account phase)."""
    work = _repo(tmp_path)
    for rel in ("packages/cli/src/remote/ssh.ts", "packages/shared/src/x.ts"):
        (work / rel).parent.mkdir(parents=True, exist_ok=True)
        (work / rel).write_text("export {};\n", encoding="utf-8")
    (work / ".gitignore").write_text(".ci/cache/\n", encoding="utf-8")
    _git(work, "add", "-A")
    _git(work, "commit", "-q", "-m", "inputs")
    return work


def _plant_vm_receipt(work, inputs_by):
    """A both-phase VERIFIED receipt of HEAD's tree (with `inputsBy` when asked), then an account-only commit."""
    surfaces, vm_tier = B.proof_modules()
    make = syspath.import_from_ci("rediacc_ci.tests.test_proof_vm_tier").make
    tree = _git(work, "rev-parse", "HEAD^{tree}")
    over = {"inputsBy": surfaces.inputs_by(work, tree)} if inputs_by else {}
    vm_tier.write(
        work,
        make(
            tree=tree,
            head=_git(work, "rev-parse", "HEAD"),
            inputs=surfaces.inputs(work, tree),
            phases={
                "renet": {"required": True, "ran": True},
                "account": {"required": True, "ran": True},
            },
            **over,
        ),
    )
    (work / "packages/shared/src/x.ts").write_text("export const later = 1;\n", encoding="utf-8")
    _git(work, "commit", "-q", "-am", "account only, after the run")


def test_the_real_vmcheck_probe_admits_a_renet_box_after_an_account_only_commit(tmp_path):
    work = _vm_repo(tmp_path)
    _plant_vm_receipt(work, inputs_by=True)
    assert B.vmcheck_admits(work, ("packages/cli/src/remote/**",)) is True
    # The refusal twin: the account box's own phase moved.
    assert B.vmcheck_admits(work, ("packages/shared/src/**",)) is False
    assert B.vmcheck_admits(work, ("packages/cli/src/remote/**", "packages/shared/src/**")) is False
    # Owns reaching no side judge the tree whole-tier, as before: the account commit moved it.
    assert B.vmcheck_admits(work, ("docs/**",)) is False
    assert B.vmcheck_admits(work) is False


def test_control_without_inputs_by_the_renet_box_is_held(tmp_path):
    """The planted control: the receipt judged whole-tier (no `inputsBy`) holds the renet box the per-phase rule admits."""
    work = _vm_repo(tmp_path)
    _plant_vm_receipt(work, inputs_by=False)
    assert B.vmcheck_admits(work, ("packages/cli/src/remote/**",)) is False


def test_box_owns_keeps_a_brace_glob_with_commas_whole():
    """A box Owns line `pkg/repodiff/{types,content}.go` is one glob; the old comma split broke it into an unbalanced `{types` that crashed the box judge (2026-12-07)."""
    block = "- [ ] FD3 [writer] Redact.\n  Owns: private/renet/pkg/repodiff/{types,content}.go, packages/cli/x.ts (note), plain words here\n"
    owns = B.box_owns(block)
    assert "private/renet/pkg/repodiff/{types,content}.go" in owns, owns
    assert "packages/cli/x.ts" in owns, owns
    assert not any(g.count("{") != g.count("}") for g in owns), owns


# ---------------------------------------------------------------- the block agrees with the writers-now survey
# Worklist #a43284ad: the block named 46 ready boxes while the writers-now survey of the same tree read "startable clusters: 5, not yet staffed: none; held clusters: 165". It counted only a `[>]` item leased to a live agent as tracking, so a box a standing `runner-hold:<cluster-id>` item held, and a box the survey compiler held behind an open box (rule 6, "After <an open live box>"), were named as idle capacity.

HOLD_PLAN = _plan(
    "- [ ] X1 [writer] the first box\n  Owns: docs/{name}/x1.py\n"
    "- [ ] X2 [writer] the second box\n  Owns: docs/{name}/x2.py\n"
)

AFTER_PLAN = _plan(
    "- [ ] L1 [live] bench proof of the deploy\n"
    "- [ ] K6 [writer] After L1, the follow-up fix\n  Owns: docs/{name}/k6.py\n"
    "- [ ] K7 [writer] an unrelated ready box\n  Owns: docs/{name}/k7.py\n"
)


def _hold_item(cluster, item_id="0dd0a1d1", until="item:0dd0f00d"):
    first = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    return [
        {
            "id": item_id,
            "state": " ",
            "owner": "d778be9d",
            "text": "runner-hold:%s until:%s -- its files are in lease 849" % (cluster, until),
            "first": first,
            "upd": first,
        },
        # The clause's item, still open, so the hold stands.
        {"id": until.split(":", 1)[1], "state": " ", "owner": "d778be9d", "text": "the blocker"},
    ]


def test_a_box_a_runner_hold_cluster_holds_is_not_named(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path, {"h": HOLD_PLAN}, ["h"])
    text = HOLD_PLAN.replace("{name}", "h")
    x1, x2 = _sig(text, "X1"), _sig(text, "X2")
    got = _text(root, items=_hold_item("CL-X1-%s" % x1))
    assert "PLAN-h.md#%s" % x1 not in got, got
    # CONTROL: X2, which no hold names, is still named, and the block stands.
    assert "PLAN-h.md#%s" % x2 in got, got
    assert "IDLE CAPACITY: 1 ready" in got, got


def test_the_block_advises_the_hold_form_that_holds_and_a_plain_item_holds_nothing(
    tmp_path, monkeypatch
):
    """2026-12-21: the block advised `--add <me> <plan stem> <box id> <sig> <why>`, an open item no reading counts, so ten boxes held that way were named again every stop. The advised `runner-hold:READY-<sig>` form is the one survey_holds reads."""
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path, {"h": HOLD_PLAN}, ["h"])
    x1 = _sig(HOLD_PLAN.replace("{name}", "h"), "X1")
    first = _text(root)
    assert "runner-hold:READY-<sig> until:" in first, first
    # CONTROL: an open item naming the plan stem, the box id and the sig, as the old advice wrote it, holds nothing.
    plain = [
        {
            "id": "0dd0a1d2",
            "state": " ",
            "owner": "d778be9d",
            "text": "PLAN-h X1 %s held for the drain" % x1,
        }
    ]
    assert "PLAN-h.md#%s" % x1 in _text(root, items=plain)
    # The advised form holds it.
    assert "PLAN-h.md#%s" % x1 not in _text(root, items=_hold_item("READY-%s" % x1))


def test_a_released_runner_hold_holds_nothing(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path, {"h": HOLD_PLAN}, ["h"])
    x1 = _sig(HOLD_PLAN.replace("{name}", "h"), "X1")
    items = _hold_item("CL-X1-%s" % x1)
    items[1]["state"] = "x"
    assert "PLAN-h.md#%s" % x1 in _text(root, items=items)


def test_a_held_cluster_holds_every_box_its_survey_row_names(tmp_path, monkeypatch):
    """A cluster id carries its first box's sig only (`CL-DO19-41ac618b` holds W8 and RA17 too): the newest survey of the session names the rest."""
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path, {"h": HOLD_PLAN}, ["h"])
    x1, x2 = (
        _sig(HOLD_PLAN.replace("{name}", "h"), "X1"),
        _sig(HOLD_PLAN.replace("{name}", "h"), "X2"),
    )
    cluster = "CL-X1-%s" % x1
    survey = tmp_path / "survey.md"
    survey.write_text(
        "# writers-now survey\n\n## 1. Boxes per plan\n### PLAN-h.md\n\n"
        "| sig8 | box | group | needs | evidence |\n|---|---|---|---|---|\n"
        "| %s | X1 | CODE (CODE-START) | none | r |\n| %s | X2 | CODE (CODE-START) | none | r |\n\n"
        "## 4. CODE boxes clustered by shared files\n\n### Startable now\n\n"
        "| id | plans | boxes | needs | files | accept |\n|---|---|---|---|---|---|\n"
        "| %s | PLAN-h.md | X1 `%s`, X2 `%s` | none | docs/h/x1.py | rc 0 |\n"
        % (x1, x2, cluster, x1, x2),
        encoding="utf-8",
    )
    ledger = W.ledger_path(root)
    ledger.parent.mkdir(parents=True, exist_ok=True)
    ledger.write_text(
        json.dumps({"session": "d778be9d", "at": "2026-12-10T09:16:00Z", "survey": str(survey)})
        + "\n",
        encoding="utf-8",
    )
    assert B.survey_cluster_sigs(root, "d778be9d").get(cluster) == {x1, x2}
    assert _text(root, items=_hold_item(cluster)) == ""


def test_a_box_after_an_open_live_box_is_not_named(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path, {"a": AFTER_PLAN}, ["a"])
    text = AFTER_PLAN.replace("{name}", "a")
    k6, k7 = _sig(text, "K6"), _sig(text, "K7")
    # The ready file alone calls K6 ready: its blocker is prose, not a `Depends on:` line.
    assert ("PLAN-a.md", "K6") in _ids(B.ready_boxes(root)[0])
    got = _text(root)
    assert "PLAN-a.md#%s" % k6 not in got, got
    # CONTROL: K7, ready with nothing tracking it, is still named.
    assert "PLAN-a.md#%s" % k7 in got, got


def test_a_box_whose_after_box_is_ticked_is_named(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    plan = AFTER_PLAN.replace(
        "- [ ] L1 [live] bench proof of the deploy\n",
        "- [x] L1 [live] bench proof of the deploy\n" + TICKED,
    )
    root = _root(tmp_path, {"a": plan}, ["a"])
    k6 = _sig(plan.replace("{name}", "a"), "K6")
    assert "PLAN-a.md#%s" % k6 in _text(root)


# ---------------------------------------------------------------- a hold on a lease whose landing still runs
# Stop-hook misfire #4e3efd3b (2026-12-10): three `runner-hold:<cluster> until:lease:d778be9d-849` items stood while land-queue entry 1254 landed that lease. Its picks reached HEAD at 12:31:32Z and the entry ran until 12:34:33Z; at 12:32:49Z `wl_handover.lease_landed` read "holds nothing to land", the clause read as met, and the IDLE CAPACITY block named 10 boxes of the three held clusters, CK1 17420246 among them, a box that joined CL-DO19-41ac618b after the 12:10Z round.

LEASE = "d778be9d-849"


def _git_root(root):
    subprocess.run(["git", "init", "-q", root], check=True)
    out = subprocess.run(
        ["git", "-C", root, "rev-parse", "--path-format=absolute", "--git-common-dir"],
        check=True,
        capture_output=True,
        text=True,
    )
    return pathlib.Path(out.stdout.strip())


def _queue_running(common, n, lease_id):
    """A land-queue entry `n` over `lease_id`, started, its log written and no batch event yet: the shape `land_queue.entry_phase` reads as running while a drainer holds the lock."""
    events = [
        {"event": "enqueue", "n": n, "ids": [lease_id], "me": "d778be9d", "then": None},
        {"event": "start", "n": n, "at": "2026-12-10T11:55:33Z"},
    ]
    (common / "rediacc-land-queue.jsonl").write_text(
        "".join(json.dumps(e) + "\n" for e in events), encoding="utf-8"
    )
    (common / "rediacc-land-queue").mkdir(exist_ok=True)
    (common / "rediacc-land-queue" / ("%d.log" % n)).write_text("step picks\n", encoding="utf-8")


def _survey_row(tmp_path, root, cluster, sigs, table_sigs):
    survey = tmp_path / "survey.md"
    rows = "".join("| %s | box | CODE (CODE-START) | none | r |\n" % s for s in table_sigs)
    survey.write_text(
        "# writers-now survey\n\n## 1. Boxes per plan\n### PLAN-h.md\n\n"
        "| sig8 | box | group | needs | evidence |\n|---|---|---|---|---|\n%s\n"
        "## 4. CODE boxes clustered by shared files\n\n### Startable now\n\n"
        "| id | plans | boxes | needs | files | accept |\n|---|---|---|---|---|---|\n"
        "| %s | PLAN-h.md | %s | none | docs/h/x1.py | rc 0 |\n"
        % (rows, cluster, ", ".join("X `%s`" % s for s in sigs)),
        encoding="utf-8",
    )
    ledger = W.ledger_path(root)
    ledger.parent.mkdir(parents=True, exist_ok=True)
    ledger.write_text(
        json.dumps({"session": "d778be9d", "at": "2026-12-10T12:10:07Z", "survey": str(survey)})
        + "\n",
        encoding="utf-8",
    )


def _landed_lease(monkeypatch):
    """The lease reads as holding nothing to land and as touched: its picks are in HEAD."""
    handover = importlib.import_module("wl_handover")
    monkeypatch.setattr(handover, "lease_landed", lambda _root, _lid: True)
    monkeypatch.setattr(W, "_lease_untouched", lambda _root, _lid: False)


THREE_PLAN = _plan(
    "- [ ] X1 [writer] the first box\n  Owns: docs/{name}/x1.py\n"
    "- [ ] X2 [writer] the second box\n  Owns: docs/{name}/x2.py\n"
    "- [ ] X3 [writer] an unrelated box\n  Owns: docs/{name}/x3.py\n"
)


def test_a_hold_on_a_lease_whose_landing_runs_holds_its_cluster(tmp_path, monkeypatch):
    """The control red on the code before the fix: the hold's id carries X1's sig only, X2 sits in that cluster's survey row only, and its `until:lease:` names a lease whose land-queue entry still runs."""
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path, {"h": THREE_PLAN}, ["h"])
    text = THREE_PLAN.replace("{name}", "h")
    x1, x2, x3 = (_sig(text, b) for b in ("X1", "X2", "X3"))
    common = _git_root(root)
    _queue_running(common, 1254, LEASE)
    cluster = "CL-X1-%s" % x1
    _survey_row(tmp_path, root, cluster, [x1, x2], [x1, x2, x3])
    _landed_lease(monkeypatch)
    items = _hold_item(cluster, until="lease:%s" % LEASE)[:1]
    with open(common / "rediacc-land-queue.drainer", "a+") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        got = _text(root, items=items)
        verdict, why = W.hold_resolver(root, items, "d778be9d")("lease", LEASE)
        fcntl.flock(lock, fcntl.LOCK_UN)
    assert "PLAN-h.md#%s" % x1 not in got, got
    assert "PLAN-h.md#%s" % x2 not in got, got
    # CONTROL: X3, which no hold covers, is still named.
    assert "PLAN-h.md#%s" % x3 in got, got
    assert "IDLE CAPACITY: 1 ready" in got, got
    assert verdict is False, (verdict, why)
    assert "entry 1254" in why, why


def test_control_the_hold_releases_once_the_landing_entry_ends(tmp_path, monkeypatch):
    """The same lease with its entry's batch over (a `batch` event) has landed: the hold releases and both boxes are named again."""
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    root = _root(tmp_path, {"h": THREE_PLAN}, ["h"])
    text = THREE_PLAN.replace("{name}", "h")
    x1, x2 = _sig(text, "X1"), _sig(text, "X2")
    common = _git_root(root)
    _queue_running(common, 1254, LEASE)
    with open(common / "rediacc-land-queue.jsonl", "a", encoding="utf-8") as out:
        out.write(json.dumps({"event": "batch", "n": 1254, "rc": 0}) + "\n")
        out.write(json.dumps({"event": "done", "n": 1254, "rc": 0}) + "\n")
    cluster = "CL-X1-%s" % x1
    _survey_row(tmp_path, root, cluster, [x1, x2], [x1, x2])
    _landed_lease(monkeypatch)
    items = _hold_item(cluster, until="lease:%s" % LEASE)[:1]
    assert W.landing_entry(root, LEASE) is None
    got = _text(root, items=items)
    assert "PLAN-h.md#%s" % x1 in got, got
    assert "PLAN-h.md#%s" % x2 in got, got


def test_control_an_entry_no_drainer_runs_is_no_landing(tmp_path):
    """An entry marked running while no drainer holds the lock is orphaned (`entry_phase`): nothing lands it, so it holds nothing."""
    root = _root(tmp_path, {"h": THREE_PLAN}, ["h"])
    common = _git_root(root)
    _queue_running(common, 1254, LEASE)
    assert W.landing_entry(root, LEASE) is None


def test_a_hold_covers_a_box_that_joined_its_cluster_after_the_round(tmp_path, monkeypatch):
    """CK1 17420246 joined CL-DO19-41ac618b after the 12:10Z round: the newest survey row lists X1 only, while Y1 of another plan now names X1's file. A survey compiled now puts Y1 in the cluster X1's sig sits in, so the hold covers it; X2 and X3, in no held cluster, are still named."""
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    other = _plan("- [ ] Y1 [writer] edit docs/h/x1.py for the second plan\n")
    root = _root(tmp_path, {"h": THREE_PLAN, "g": other}, ["h", "g"])
    text = THREE_PLAN.replace("{name}", "h")
    x1, x2, x3 = (_sig(text, b) for b in ("X1", "X2", "X3"))
    y1 = _sig(other.replace("{name}", "g"), "Y1")
    cluster = "CL-X1-%s" % x1
    _survey_row(tmp_path, root, cluster, [x1], [x1, x2, x3])
    assert B.survey_cluster_sigs(root, "d778be9d").get(cluster) == {x1}
    # CONTROL: with no hold, Y1 is named.
    assert "PLAN-g.md#%s" % y1 in _text(root), _text(root)
    got = _text(root, items=_hold_item(cluster))
    assert "PLAN-h.md#%s" % x1 not in got, got
    assert "PLAN-g.md#%s" % y1 not in got, got
    assert "PLAN-h.md#%s" % x2 in got, got
    assert "PLAN-h.md#%s" % x3 in got, got


def test_a_land_worker_tracks_its_box_and_an_unknown_worker_does_not():
    """2026-12-11: built boxes whose items wait on a landing (`worker:land:<lease>`) were reported as idle capacity on every stop, because only a live agent counted as tracking."""
    items = [
        {"id": "a1", "state": ">", "worker": "land:d778be9d-1387", "text": "PLAN-x SU8c 16fbea01"},
        {"id": "a2", "state": ">", "worker": "abc123", "text": "live agent"},
        {"id": "a3", "state": ">", "worker": "gone999", "text": "dead agent"},
        {"id": "a4", "state": " ", "worker": "land:d778be9d-1", "text": "open, not in flight"},
    ]
    got = [r["id"] for r in B.tracking_items(items, ["abc123"])]
    assert got == ["a1", "a2"], got


def test_control_without_land_workers_only_live_agents_track():
    items = [{"id": "b1", "state": ">", "worker": "gone999", "text": "dead agent"}]
    assert B.tracking_items(items, ["abc123"]) == []


def _snapshot(root, leases, age=0):
    path = pathlib.Path(root) / ".ci" / "cache" / "leases-snapshot.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"written_at": time.time() - age, "leases": leases}))


def test_a_held_lease_changing_a_boxs_files_hides_the_box(tmp_path):
    """2026-12-14 misfire: IDLE CAPACITY offered a box whose file a held, unlanded lease already changed."""
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    held = {
        "status": "finished",
        "owner": "x",
        "hold": {"reason": "side session"},
        "changed": ["docs/ent/rings.py"],
        "dirty": [],
    }
    _snapshot(root, {"x-1": held})
    ready, skipped = B.ready_boxes(root)
    assert _ids(ready) == [("PLAN-ent.md", "S2")]
    why = {s.id: s.why for s in skipped}
    assert "lease x-1 (held)" in why["K2"]
    assert "docs/ent/rings.py" in why["K2"]


def test_a_lease_on_other_files_or_a_stale_snapshot_hides_nothing(tmp_path):
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    other = {"status": "writing", "changed": ["docs/other.py"], "dirty": []}
    _snapshot(root, {"x-1": other})
    assert _ids(B.ready_boxes(root)[0]) == [("PLAN-ent.md", "S2"), ("PLAN-ent.md", "K2")]
    same = {"status": "writing", "changed": [], "dirty": ["docs/ent/rings.py"]}
    _snapshot(root, {"x-1": same}, age=100000)
    assert _ids(B.ready_boxes(root)[0]) == [("PLAN-ent.md", "S2"), ("PLAN-ent.md", "K2")]


def test_a_shared_generated_path_in_a_lease_hides_nothing(tmp_path):
    """Review ef910e03.2: a path the shared-generated list exempts is not a clash, while a non-shared path of the same lease still is."""
    root = _root(tmp_path, {"ent": ENT}, ["ent"])
    cfg = pathlib.Path(root) / ".claude" / "config" / "shared-generated.json"
    cfg.parent.mkdir(parents=True, exist_ok=True)
    cfg.write_text(json.dumps({"paths": ["docs/ent/*.py"]}))
    shared = {"status": "writing", "changed": ["docs/ent/rings.py"], "dirty": []}
    _snapshot(root, {"x-1": shared})
    assert B.lease_files(root) == []
    assert _ids(B.ready_boxes(root)[0]) == [("PLAN-ent.md", "S2"), ("PLAN-ent.md", "K2")]
    mixed = {"status": "writing", "changed": ["docs/ent/rings.py", "docs/other.py"], "dirty": []}
    _snapshot(root, {"x-1": mixed})
    assert B.lease_files(root) == [("lease x-1 (in flight)", ["docs/other.py"])]
    cfg.write_text(json.dumps({"paths": []}))
    assert B.lease_files(root) == [
        ("lease x-1 (in flight)", ["docs/ent/rings.py", "docs/other.py"])
    ]
