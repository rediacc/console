"""`worklist.py --tick-proven <me> [--plan <file>] [--write]` and `wl_tickproven.tick_proven` (operator ruling 2026-12-04: tick every box whose evidence already exists).

Each case plants one fact and has a control that differs by it: a landed `clauses=all` commit with its accept recorded rc 0 ticks, a partial trailer does not; a VERIFIED live-proof row on an ancestor of HEAD ticks, a row that is not VERIFIED (or whose head HEAD does not reach) does not; a dry run writes nothing; many boxes land in one commit.
"""

from __future__ import annotations

import json
import os
import sys

from rediacc_hooks.tests import wlfix

PR = wlfix.import_wl("wl_planrec")
ME = wlfix.ME

HEADER = (
    "# PLAN\nStatus: approved\nOwner: deadbeef\nDepends-On: no-dep -- x\nPriority: P2 -- s\n"
    "Concurrency: parallel\nOwns: docs/x/**\n\n## Boxes\n"
)
CODE_BOX = "- [ ] %s [writer] the %s work sits here\n  Accept: `true` rc 0.\n"
LP_BOX = "- [ ] LP-bench [live] run the %s check on bench\n  Accept: live-proof bench ready-check\n"


def seed(wl, plans):
    """`plans` is {basename: [box text]}; returns {basename: {box id: sig}} after one seed commit."""
    wl.reg_repo()
    wl.git("branch", "-M", "main")
    folder = wl.proj / "agent" / "plans"
    folder.mkdir(parents=True, exist_ok=True)
    sigs = {}
    for name, boxes in plans.items():
        text = HEADER + "".join(boxes)
        (folder / name).write_text(text, encoding="utf-8")
        sigs[name] = {b[2].split()[0]: b[3] for b in PR.open_boxes(text)}
    (wl.proj / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    (wl.proj / ".ci" / "config" / "plan-boxes.json").write_text(
        json.dumps({"plans": {}}), encoding="utf-8"
    )
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: seed plans")
    return sigs


def land(wl, path, trailers, verified="Verified: `true` rc 0."):
    """One commit changing `path` whose message records `verified` and carries `trailers`; returns its sha."""
    target = wl.proj / path
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("a", encoding="utf-8") as handle:
        handle.write("work\n")
    wl.git("add", "-A")
    msg = "feat: land the work\n\n%s\n\nPR-TASK: 29d3123a\n%s\n" % (verified, "\n".join(trailers))
    done = wl.git("commit", "-qm", msg)
    assert done.returncode == 0, done.stderr
    return wl.git("rev-parse", "HEAD").stdout.strip()


def live_row(wl, plan, sig, head, status="VERIFIED", ident="lp-0000000001"):
    path = wl.proj / "agent" / "ledgers" / "live-proof.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    row = {
        "id": ident,
        "plan": plan,
        "box": sig,
        "target": "bench",
        "head": head,
        "status": status,
        "check": {"id": "ready-check", "rc": 0 if status == "VERIFIED" else 1},
        "deploy": {"version_id": "v1"},
    }
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(row) + "\n")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: record the live receipt")


def text_of(wl, name):
    return (wl.proj / "agent" / "plans" / name).read_text(encoding="utf-8")


def head(wl):
    return wl.git("rev-parse", "HEAD").stdout.strip()


def test_green_landed_commit_is_ticked_and_committed(wl):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    landed = land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sig])
    dry = wl.cli("--tick-proven", ME)
    assert dry.rc == 0, (dry.out, dry.err)
    assert "WOULD   PLAN-fx.md#%s (code)" % sig in dry.out, dry.out
    assert "1 would tick" in dry.out, dry.out
    got = wl.cli("--tick-proven", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "TICKED  PLAN-fx.md#%s" % sig in got.out, got.out
    assert "- [x] A1" in text_of(wl, "PLAN-fx.md")
    assert "commit:%s" % landed[:12] in text_of(wl, "PLAN-fx.md")
    # The tick, the box ledger and the investigation row ride the one new commit, and the tree holds nothing of it uncommitted.
    assert wl.git("rev-parse", "HEAD~1").stdout.strip() == landed
    files = wl.git("show", "--name-only", "--format=", "HEAD").stdout.split()
    for rel in (
        "agent/plans/PLAN-fx.md",
        ".ci/config/plan-boxes.json",
        "agent/ledgers/plan-investigation.jsonl",
    ):
        assert rel in files, files
    assert "PR-TASK: 29d3123a" in wl.git("log", "-1", "--format=%B").stdout
    assert wl.git("status", "--porcelain", "--", "agent", ".ci").stdout.strip() == ""


def test_control_partial_clauses_are_not_ticked(wl):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=C1" % sig])
    got = wl.cli("--tick-proven", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "SKIP    PLAN-fx.md#%s: partial clauses" % sig in got.out, got.out
    assert "0 ticked" in got.out, got.out
    assert "- [ ] A1" in text_of(wl, "PLAN-fx.md")


def test_control_accept_never_run_and_red_accept_are_not_ticked(wl):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first"), CODE_BOX % ("A2", "second")]})
    a1, a2 = sigs["PLAN-fx.md"]["A1"], sigs["PLAN-fx.md"]["A2"]
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % a1], verified="Tests pass.")
    land(wl, "src/b.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % a2], verified="`true` rc=1")
    dry = wl.cli("--tick-proven", ME)
    assert "SKIP    PLAN-fx.md#%s: accept never run" % a1 in dry.out, dry.out
    assert "SKIP    PLAN-fx.md#%s: no green accept" % a2 in dry.out, dry.out
    assert "0 would tick" in dry.out, dry.out


def test_verified_live_row_on_an_ancestor_ticks(wl):
    sigs = seed(wl, {"PLAN-lp.md": [LP_BOX % "ready"]})
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    live_row(wl, "agent/plans/PLAN-lp.md", sig, head(wl))
    got = wl.cli("--tick-proven", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "TICKED  PLAN-lp.md#%s (live)" % sig in got.out, got.out
    assert "- [x] LP-bench" in text_of(wl, "PLAN-lp.md")
    assert "live-proof lp-0000000001 bench ready-check rc=0" in text_of(wl, "PLAN-lp.md")


def test_control_unverified_live_row_does_not_tick(wl):
    sigs = seed(wl, {"PLAN-lp.md": [LP_BOX % "ready"]})
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    live_row(wl, "agent/plans/PLAN-lp.md", sig, head(wl), status="FAILED")
    got = wl.cli("--tick-proven", ME, "--write")
    assert "SKIP    PLAN-lp.md#%s: live run not verified" % sig in got.out, got.out
    assert "is FAILED" in got.out, got.out
    assert "- [ ] LP-bench" in text_of(wl, "PLAN-lp.md")


def test_control_verified_row_whose_head_head_does_not_reach_does_not_tick(wl):
    sigs = seed(wl, {"PLAN-lp.md": [LP_BOX % "ready"]})
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    wl.git("switch", "-q", "-c", "side")
    (wl.proj / "side.txt").write_text("s\n", encoding="utf-8")
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: side")
    side = head(wl)
    wl.git("switch", "-q", "main")
    live_row(wl, "agent/plans/PLAN-lp.md", sig, side)
    dry = wl.cli("--tick-proven", ME)
    assert "SKIP    PLAN-lp.md#%s: live run not verified" % sig in dry.out, dry.out
    assert "no ancestor of HEAD" in dry.out, dry.out


def test_dry_run_writes_nothing(wl):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sigs["PLAN-fx.md"]["A1"]])
    before = head(wl)
    plan = text_of(wl, "PLAN-fx.md")
    ledger = (wl.proj / ".ci" / "config" / "plan-boxes.json").read_text(encoding="utf-8")
    dry = wl.cli("--tick-proven", ME)
    assert dry.rc == 0, (dry.out, dry.err)
    assert "1 would tick" in dry.out, dry.out
    assert head(wl) == before
    assert text_of(wl, "PLAN-fx.md") == plan
    assert (wl.proj / ".ci" / "config" / "plan-boxes.json").read_text(encoding="utf-8") == ledger
    assert not (wl.proj / "agent" / "ledgers" / "plan-investigation.jsonl").exists()
    assert wl.git("status", "--porcelain").stdout.strip() == ""


def test_many_boxes_in_two_plans_ride_one_commit(wl):
    sigs = seed(
        wl,
        {
            "PLAN-fx.md": [CODE_BOX % ("A1", "first"), CODE_BOX % ("A2", "second")],
            "PLAN-lp.md": [LP_BOX % "ready"],
        },
    )
    fx = sigs["PLAN-fx.md"]
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % fx["A1"]])
    land(wl, "src/b.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % fx["A2"]])
    live_row(wl, "agent/plans/PLAN-lp.md", sigs["PLAN-lp.md"]["LP-bench"], head(wl))
    before = head(wl)
    got = wl.cli("--tick-proven", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "3 ticked" in got.out, got.out
    assert wl.git("rev-parse", "HEAD~1").stdout.strip() == before
    files = wl.git("show", "--name-only", "--format=", "HEAD").stdout.split()
    assert "agent/plans/PLAN-fx.md" in files, files
    assert "agent/plans/PLAN-lp.md" in files, files
    body = wl.git("log", "-1", "--format=%B").stdout
    assert body.startswith("docs(plans): tick 3 proven box(es)"), body
    for sig in (fx["A1"], fx["A2"], sigs["PLAN-lp.md"]["LP-bench"]):
        assert "#%s (" % sig in body, body
    # --plan narrows the read to one plan.
    again = wl.cli("--tick-proven", ME, "--plan", "agent/plans/PLAN-lp.md")
    assert "0 open box(es) read" in again.out, again.out


def test_function_is_exposed_for_the_landing(wl, monkeypatch):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sig], verified="Done.")
    for key, value in wl.env.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(wl.proj))
    tp = wlfix.import_wl("wl_tickproven")
    got = tp.tick_proven(wl.proj, ME)
    assert [(b.sig, b.reason) for b in got.boxes] == [(sig, tp.ACCEPT_NEVER)]
    # The landing passes the accept commands it just ran green, and the same box is proven.
    ran = [{"plan": "PLAN-fx.md", "sig": sig, "command": "true", "rc": 0}]
    got = tp.tick_proven(wl.proj, ME, plans=["PLAN-fx.md"], accepts=ran)
    assert [(b.sig, b.route) for b in got.tickable] == [(sig, "code")], got.boxes
    assert not got.write
    assert not got.commit
    assert os.path.exists(wl.proj / "agent" / "plans" / "PLAN-fx.md")


def investigate_partial(wl, sig, cite):
    note = "the box was read against the tree and one clause is still open here"
    got = wl.cli(
        "--plan-investigate",
        ME,
        "agent/plans/PLAN-fx.md",
        sig,
        "partial",
        "--owed",
        "code",
        "commit:%s" % cite[:12],
        "plan:agent/plans/PLAN-fx.md",
        "--",
        note,
        "--write",
    )
    assert got.rc == 0, (got.out, got.err)
    wl.git("add", "-A")
    wl.git("commit", "-qm", "chore: record the investigation")


def test_partial_verdict_taken_on_the_landed_code_is_not_ticked(wl):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    landed = land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sig])
    investigate_partial(wl, sig, landed)
    dry = wl.cli("--tick-proven", ME)
    assert "SKIP    PLAN-fx.md#%s: partial clauses" % sig in dry.out, dry.out
    assert "judged it partial on the landed code" in dry.out, dry.out


def test_control_partial_verdict_before_a_later_landing_ticks(wl):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    investigate_partial(wl, sig, head(wl))
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sig])
    got = wl.cli("--tick-proven", ME, "--write")
    assert got.rc == 0, (got.out, got.err)
    assert "1 ticked" in got.out, got.out
    assert "- [x] A1" in text_of(wl, "PLAN-fx.md")


def exposed(wl, monkeypatch):
    for key, value in wl.env.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(wl.proj))
    return wlfix.import_wl("wl_tickproven")


def test_a_caller_supplied_red_accept_row_is_not_ticked_and_a_green_one_is(wl, monkeypatch):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sig], verified="Done.")
    tp = exposed(wl, monkeypatch)
    red = [{"plan": "PLAN-fx.md", "sig": sig, "command": "true", "rc": 1}]
    got = tp.tick_proven(wl.proj, ME, plans=["PLAN-fx.md"], accepts=red)
    assert [(b.sig, b.reason) for b in got.boxes] == [(sig, tp.ACCEPT_RED)], got.boxes
    assert not got.tickable
    green = [{"plan": "PLAN-fx.md", "sig": sig, "command": "true", "rc": 0}]
    ok = tp.tick_proven(wl.proj, ME, plans=["PLAN-fx.md"], accepts=green)
    assert [b.sig for b in ok.tickable] == [sig], ok.boxes


def test_a_dependency_gate_refusal_leaves_the_box_open_and_the_control_ticks(wl, monkeypatch):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    investigate_partial(wl, sig, head(wl))
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sig])
    tp = exposed(wl, monkeypatch)
    before = text_of(wl, "PLAN-fx.md")
    with monkeypatch.context() as patch:
        patch.setattr(tp, "_dep_refusal", lambda *_a: "the plan waits on PLAN-other.md")
        got = tp.tick_proven(wl.proj, ME, plans=["PLAN-fx.md"], write=True, commit=False)
    assert [(b.sig, b.reason) for b in got.boxes] == [(sig, tp.REFUSED)], got.boxes
    assert "waits on PLAN-other.md" in got.boxes[0].detail
    assert text_of(wl, "PLAN-fx.md") == before
    again = tp.tick_proven(wl.proj, ME, plans=["PLAN-fx.md"], write=True, commit=False)
    assert [b.sig for b in again.tickable] == [sig], again.boxes
    assert "- [x] A1" in text_of(wl, "PLAN-fx.md")


def test_dep_refusal_catches_the_gate_exit_and_passes_a_silent_gate():
    tp = wlfix.import_wl("wl_tickproven")

    class Refusing:
        @staticmethod
        def _plantick_dep_gate(*_a):

            sys.stderr.write("REFUSED: PLAN-x.md\n  waits on PLAN-y.md\n")
            sys.exit(2)

    class Silent:
        @staticmethod
        def _plantick_dep_gate(*_a):
            return None

    assert (
        tp._dep_refusal(Refusing, None, ".", "p", "s", "e")
        == "REFUSED: PLAN-x.md waits on PLAN-y.md"
    )
    assert tp._dep_refusal(Silent, None, ".", "p", "s", "e") == ""


def test_a_record_error_in_the_tick_leaves_the_box_open_and_unwritten(wl, monkeypatch):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    sig = sigs["PLAN-fx.md"]["A1"]
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sig])
    tp = exposed(wl, monkeypatch)
    before = text_of(wl, "PLAN-fx.md")

    def boom(*_a, **_k):
        raise PR.RecordError("the box moved under the tick")

    with monkeypatch.context() as patch:
        patch.setattr(PR, "plan_tick", boom)
        got = tp.tick_proven(
            wl.proj,
            ME,
            plans=["PLAN-fx.md"],
            write=True,
            commit=False,
            accepts=[{"plan": "PLAN-fx.md", "sig": sig, "command": "true", "rc": 0}],
        )
    assert [(b.sig, b.reason) for b in got.boxes] == [(sig, tp.REFUSED)], got.boxes
    assert "moved under the tick" in got.boxes[0].detail
    assert text_of(wl, "PLAN-fx.md") == before
