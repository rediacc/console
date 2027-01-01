"""`worklist.py --tick-proven <me> [--plan <file>] [--write]` and `wl_tickproven.tick_proven` (operator ruling 2026-12-04: tick every box whose evidence already exists).

Each case plants one fact and has a control that differs by it: a landed `clauses=all` commit with its accept recorded rc 0 ticks, a partial trailer does not; a VERIFIED live-proof row on an ancestor of HEAD ticks, a row that is not VERIFIED (or whose head HEAD does not reach) does not; a dry run writes nothing; many boxes land in one commit.
"""

from __future__ import annotations

import json
import os
import sys

import pytest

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


def live_row(wl, plan, sig, head, status="VERIFIED", ident="lp-0000000001", check="ready-check"):
    path = wl.proj / "agent" / "ledgers" / "live-proof.jsonl"
    path.parent.mkdir(parents=True, exist_ok=True)
    row = {
        "id": ident,
        "plan": plan,
        "box": sig,
        "target": "bench",
        "head": head,
        "status": status,
        "check": {"id": check, "rc": 0 if status == "VERIFIED" else 1},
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


OPENED_AGAIN = "  (corrected 2026-12-28) Opened again. The proof read a health page alone.\n"


@pytest.mark.parametrize(
    ("line", "check", "ticks"),
    [
        (OPENED_AGAIN, "account-smoke", False),
        (OPENED_AGAIN, "ready-check", True),
        ("", "account-smoke", True),
        ("  (corrected 2026-12-28) The path moved.\n", "account-smoke", True),
    ],
)
def test_a_box_that_was_opened_again_is_not_closed_by_a_general_check(wl, line, check, ticks):
    sigs = seed(wl, {"PLAN-lp.md": [LP_BOX % "ready" + line]})
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    live_row(wl, "agent/plans/PLAN-lp.md", sig, head(wl), check=check)
    got = wl.cli("--tick-proven", ME, "--write")
    assert ("- [x] LP-bench" in text_of(wl, "PLAN-lp.md")) is ticks, got.out
    assert ("opened again on 2026-12-28" in got.out) is not ticks, got.out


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


def test_a_receipt_older_than_the_plans_code_does_not_tick(wl):
    """2026-12-22: a bench receipt taken before the plan's code landed ticked its live box three times, since only commits naming the live box itself were compared."""
    sigs = seed(wl, {"PLAN-lp.md": [CODE_BOX % ("A1", "first"), LP_BOX % "ready"]})
    before = head(wl)
    land(wl, "src/code.py", ["Plan-Box: PLAN-lp.md#%s clauses=all" % sigs["PLAN-lp.md"]["A1"]])
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    live_row(wl, "agent/plans/PLAN-lp.md", sig, before)
    dry = wl.cli("--tick-proven", ME)
    assert "SKIP    PLAN-lp.md#%s: live run not verified" % sig in dry.out, dry.out
    assert "predates code of its plan" in dry.out, dry.out


def test_a_snapshot_git_cannot_compare_proves_nothing(wl, monkeypatch):
    tp = wlfix.import_wl("wl_tickproven")
    monkeypatch.setattr(tp, "_git", lambda *_a: (128, ""))
    link = tp.Link("private/x", "a" * 40, "all", "", "b" * 40)
    ctx = {"memo": {}, "links": {("PLAN-lp.md", "00000000"): [link]}}
    assert tp._code_after(wl.proj, "PLAN-lp.md", "c" * 40, ctx) == "a" * 40


def test_control_a_receipt_that_covers_the_plans_code_ticks_past_a_later_record_commit(wl):
    sigs = seed(wl, {"PLAN-lp.md": [CODE_BOX % ("A1", "first"), LP_BOX % "ready"]})
    code = sigs["PLAN-lp.md"]["A1"]
    land(wl, "src/code.py", ["Plan-Box: PLAN-lp.md#%s clauses=all" % code])
    covered = head(wl)
    # A tick commit names the box too and changes records only, so it takes no new receipt.
    land(wl, "agent/notes.md", ["Plan-Box: PLAN-lp.md#%s clauses=all" % code])
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    live_row(wl, "agent/plans/PLAN-lp.md", sig, covered)
    dry = wl.cli("--tick-proven", ME)
    assert "WOULD   PLAN-lp.md#%s (live)" % sig in dry.out, dry.out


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


# ---- items #b2caff71 and #118a1374: the commit of the ticks, and the prerequisites of a live box ----


def staged(wl):
    return wl.git("diff", "--cached", "--name-only").stdout.split()


def test_another_sessions_uncommitted_plan_stays_out_of_the_tick_commit(wl, monkeypatch, tmp_path):
    """Batches 2905 and 2948: the renders carried an uncommitted plan the commit left out, so the `plan-renders` hook refused the commit and its paths stayed staged."""
    sigs = seed(
        wl,
        {
            "PLAN-fx.md": [CODE_BOX % ("A1", "first")],
            "PLAN-peer.md": [CODE_BOX % ("P1", "peer"), CODE_BOX % ("P2", "other")],
        },
    )
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sigs["PLAN-fx.md"]["A1"]])
    tp = exposed(wl, monkeypatch)
    ck = wlfix.import_wl("wl_checks")
    peer = wl.proj / "agent" / "plans" / "PLAN-peer.md"
    dirty = peer.read_text(encoding="utf-8").replace("- [ ] P1", "- [x] P1") + "\nA peer's line.\n"
    peer.write_text(dirty, encoding="utf-8")
    ledger = wl.proj / ".ci" / "config" / "plan-boxes.json"
    ledger.write_text(json.dumps({"plans": {"agent/plans/PLAN-peer.md": {"open": 1}}}))
    got = tp.tick_proven(wl.proj, ME, write=True)
    assert got.commit, got.commit_error
    assert not got.commit_error
    assert staged(wl) == []
    assert peer.read_text(encoding="utf-8") == dirty
    # The commit-time check in small: a fresh checkout of the commit renders to what it holds.
    clone = tmp_path / "clone"
    wl.git("clone", "-q", str(wl.proj), str(clone))
    assert "- [x] A1" in (clone / "agent" / "plans" / "PLAN-fx.md").read_text(encoding="utf-8")
    assert not PR.refresh_index(clone, ck.plan_records, ck.plan_box_census)
    rows = json.loads(wl.git("show", "HEAD:.ci/config/plan-boxes.json").stdout)["plans"]
    assert list(rows) == ["agent/plans/PLAN-fx.md"], rows
    assert "agent/plans/PLAN-peer.md" in json.loads(ledger.read_text(encoding="utf-8"))["plans"]


def test_a_refused_commit_leaves_the_index_as_it_was_and_says_so(wl, monkeypatch):
    sigs = seed(wl, {"PLAN-fx.md": [CODE_BOX % ("A1", "first")]})
    land(wl, "src/a.txt", ["Plan-Box: PLAN-fx.md#%s clauses=all" % sigs["PLAN-fx.md"]["A1"]])
    tp = exposed(wl, monkeypatch)
    hook = wl.proj / ".git" / "hooks" / "pre-commit"
    hook.parent.mkdir(exist_ok=True)
    hook.write_text("#!/bin/sh\necho 'the cause comes first' >&2\nexit 1\n", encoding="utf-8")
    hook.chmod(0o755)
    (wl.proj / "peer.txt").write_text("staged by a peer\n", encoding="utf-8")
    wl.git("add", "peer.txt")
    before = head(wl)
    got = tp.tick_proven(wl.proj, ME, write=True)
    assert not got.commit
    assert "the cause comes first" in got.commit_error
    assert staged(wl) == ["peer.txt"]
    assert "uncommitted and unstaged" in got.commit_error
    assert head(wl) == before
    assert "- [x] A1" in text_of(wl, "PLAN-fx.md")
    # The control: with the refusal gone the same call commits, and the peer's stage stays out of it.
    hook.unlink()
    sha, error = tp._commit(wl.proj, got.paths, "docs: tick\n")
    assert sha, error
    assert "peer.txt" not in wl.git("show", "--name-only", "--format=", "HEAD").stdout.split()
    assert staged(wl) == ["peer.txt"]


WAITING_LP = LP_BOX % "ready" + "  Depends on: A1.\n"


def test_a_live_receipt_does_not_tick_past_an_open_box_of_its_own_plan(wl):
    sigs = seed(wl, {"PLAN-lp.md": [CODE_BOX % ("A1", "first"), WAITING_LP]})
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    live_row(wl, "agent/plans/PLAN-lp.md", sig, head(wl))
    got = wl.cli("--tick-proven", ME, "--write")
    assert "SKIP    PLAN-lp.md#%s: refused" % sig in got.out, got.out
    assert "waits on A1" in got.out, got.out
    assert "- [ ] LP-bench" in text_of(wl, "PLAN-lp.md")


def test_a_live_receipt_does_not_tick_past_an_unfinished_plan_even_with_a_present_row(wl):
    sigs = seed(wl, {"PLAN-lp.md": [LP_BOX % "ready"], "PLAN-y.md": [CODE_BOX % ("Y1", "root")]})
    path = wl.proj / "agent" / "plans" / "PLAN-lp.md"
    text = path.read_text(encoding="utf-8")
    free = "Depends-On: no-dep -- x"
    path.write_text(text.replace(free, "Depends-On: PLAN-y.md -- waits on y"), encoding="utf-8")
    sig = sigs["PLAN-lp.md"]["LP-bench"]
    live_row(wl, "agent/plans/PLAN-lp.md", sig, head(wl))
    # The row an earlier `--tick-proven` wrote for itself.
    row = PR.plan_investigate(
        wl.proj,
        "agent/plans/PLAN-lp.md",
        sig,
        "present",
        ["commit:%s" % head(wl)[:12], "plan:agent/plans/PLAN-lp.md"],
        "the box was read against the tree and its run is on the ledger",
        ME,
    )[0]
    PR.append_investigation(wl.proj, row)
    got = wl.cli("--tick-proven", ME, "--write")
    assert "SKIP    PLAN-lp.md#%s: refused" % sig in got.out, got.out
    assert "PLAN-y.md" in got.out, got.out
    typed = wl.cli("--plan-tick", ME, "agent/plans/PLAN-lp.md", sig, "live-proof ran rc=0 here")
    assert typed.rc == 2, typed.out
    assert "PLAN-y.md" in typed.err, typed.err
    # The control: the prerequisite gone, the same receipt ticks the box.
    path.write_text(text, encoding="utf-8")
    ok = wl.cli("--tick-proven", ME, "--write")
    assert "TICKED  PLAN-lp.md#%s (live)" % sig in ok.out, ok.out
