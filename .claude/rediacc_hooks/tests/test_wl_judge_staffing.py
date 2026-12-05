"""The judge is told who holds each remaining item right now, what its LATEST note says, and what each gate it may cite runs.

  STAFFING  On 2026-12-05 the stop-gate judge ordered a fix for #730838bc and #90d49350 four stops in a row, saying they had no worker in ITEM WORKERS, while both were [>] leased to worker:bz9qbxzai (a live background shell waiting on the landing queue) with LATEST "ALREADY FIXED AND COMMITTED: ... commit bb611f3fe5 in lease 606 (landing queue entry 47)". The same misread hit #da8abcc1, #dc931a97 and #cfc52d2e. ITEM WORKERS rendered that worker as "agent type unknown", and the checklist called an item delegated only when the line named a Plan or writer worker. `_judge_facts` now carries `staffing`: the current lease, whether this stop's live worker set holds its worker, and the LATEST note with the commit it names as waiting on its landing.
  GATES     The same judge claimed `check:ci-hook-exec-baseline` "counts processes, not lines" while that gate prints guard line-budget findings ("block_admin_merge 451 > 450"). The prompt now carries one line per check:* id the message or the remaining items name, read from scripts/ci-runner/gates.lock.json, and a rule against asserting what a gate measures beyond it.

Each fact has a control that must stay silent: an item with no lease and no commit reads as UNSTAFFED, a lease whose worker is not live does not read as STAFFED, and a note without a landing cue names no commit.
"""

from __future__ import annotations

import json
import os
import pathlib
import stat
import sys
import tempfile

import pytest

from rediacc_hooks.tests import wlfix

J = wlfix.import_wl("wl_judge")
CK = wlfix.import_wl("wl_checks")
M = wlfix.import_wl("worklist_messages")

ME = wlfix.ME
SHELL = "bz9qbxzai"
LATEST_730 = (
    "ALREADY FIXED AND COMMITTED: rsv.list_sentinels raises ListingError, callers fail loudly, "
    "9 red-first tests, commit bb611f3fe5 in lease 606 (landing queue entry 47); nothing left "
    "to build, only the landing"
)
QUEUED = {
    "id": "730838bc",
    "state": ">",
    "owner": ME,
    "worker": SHELL,
    "worker_verified": True,
    "lease_workers": [SHELL],
    "basetext": "Fix rsv.list_sentinels in release_state.py list_sentinels",
    "text": "Fix rsv.list_sentinels in release_state.py list_sentinels  lease 606 queued",
    "lastnote": LATEST_730,
}
BARE = {
    "id": "b2b2b2b2",
    "state": " ",
    "owner": ME,
    "basetext": "Fix the drill's parser",
    "text": "Fix the drill's parser",
}
ROOT = pathlib.Path(__file__).resolve().parents[3]


@pytest.fixture(autouse=True)
def _tmp(tmp_path, monkeypatch):
    monkeypatch.setattr(tempfile, "tempdir", str(tmp_path))
    CK.READ_FAILURES.clear()
    yield
    CK.READ_FAILURES.clear()


def staffing_line(text, item_id):
    """The STAFFING row of `item_id` in a rendered JUDGE_FACTS (ITEM WORKERS names the same id earlier)."""
    section = text.split("  STAFFING (", 1)[1]
    return next(x for x in section.splitlines() if x.startswith("  #%s: " % item_id))


def facts(recs, live_ids=None, root="/nonexistent"):
    return CK._judge_facts(
        ME,
        recs,
        [],
        root,
        reports=[],
        read_only=frozenset({"Plan", "Explore"}),
        live_ids=live_ids,
    )


# ---- STAFFING -------------------------------------------------------------------------------------


def test_a_live_shell_lease_with_a_queued_commit_reads_as_staffed_and_waiting_on_its_landing():
    got = facts([QUEUED], live_ids={SHELL})["staffing"]["730838bc"]
    assert got["status"] == "staffed", got
    assert got["worker"] == SHELL
    assert got["landing"] == "bb611f3fe5"
    assert got["latest"] == LATEST_730
    line = staffing_line(J.render_facts(facts([QUEUED], live_ids={SHELL})), "730838bc")
    assert "STAFFED by %s" % SHELL in line
    assert "UNSTAFFED" not in line
    assert "commit bb611f3fe5" in line
    assert "landing" in line
    assert "ALREADY FIXED AND COMMITTED" in line


def test_control_no_lease_and_no_commit_reads_as_unstaffed():
    got = facts([BARE], live_ids={SHELL})["staffing"]["b2b2b2b2"]
    assert got["status"] == "unstaffed", got
    assert got["landing"] is None
    line = staffing_line(J.render_facts(facts([BARE], live_ids={SHELL})), "b2b2b2b2")
    assert "UNSTAFFED" in line
    assert "STAFFED by" not in line


def test_control_a_lease_whose_worker_is_not_live_is_not_staffed():
    got = facts([QUEUED], live_ids={"someoneelse"})["staffing"]["730838bc"]
    assert got["status"] == "not-live", got
    # The committed work is still named: the landing is what remains whoever holds the lease.
    assert got["landing"] == "bb611f3fe5"
    line = staffing_line(J.render_facts(facts([QUEUED], live_ids=set())), "730838bc")
    assert "STAFFED by" not in line
    assert "NOT LIVE" in line


def test_control_unmeasured_liveness_is_said_never_guessed():
    got = facts([QUEUED])["staffing"]["730838bc"]
    assert got["status"] == "unmeasured", got
    assert "liveness not measured" in J.render_facts(facts([QUEUED]))


def test_the_worker_type_does_not_decide_staffing():
    """An agent the report index types as read-only is still the item's live worker."""
    agent = dict(QUEUED, worker="a1111111111111111", lease_workers=["a1111111111111111"])
    got = facts([agent], live_ids={"a1111111111111111"})["staffing"]["730838bc"]
    assert got["status"] == "staffed"


def test_the_queue_and_lead_placeholders_read_as_themselves():
    queued = dict(BARE, state=">", worker="queue")
    lead = dict(BARE, id="c3c3c3c3", state=">", worker="lead")
    got = facts([queued, lead], live_ids={"lead"})["staffing"]
    assert got["b2b2b2b2"]["status"] == "queued"
    assert got["c3c3c3c3"]["status"] == "lead"


@pytest.mark.parametrize(
    ("note", "sha"),
    [
        (LATEST_730, "bb611f3fe5"),
        ("lease 607 queued: 9226677582 carries the release_state ListingError fix", "9226677582"),
        ("landed as 3f1c2a9b7d, tick next", "3f1c2a9b7d"),
        # Controls: a sha with no landing cue, and a landing cue with no sha.
        ("reproduced at 3f1c2a9b7d, root cause unknown", None),
        ("waiting on the landing queue", None),
        ("", None),
        # Review cfcfa2a3.1: a lease id is not a sha, whatever hex its first half spells; a sha beside it still reads.
        ("queued in lease d778be9d-606", None),
        ("commit: d778be9d-606 queued", None),
        ("queued in lease d778be9d-606 as bb611f3fe5", "bb611f3fe5"),
    ],
)
def test_landing_wait_reads_a_committed_sha_only_beside_a_landing_cue(note, sha):
    assert J.landing_wait(note) == sha


def test_the_checklist_calls_a_staffed_item_delegated():
    assert "STAFFED" in M.JUDGE_PROMPT
    assert "%(staffing)s" in M.JUDGE_FACTS


# ---- FINISHED IN LEASE joins the lease ids the item names ----------------------------------------


def test_a_lease_id_named_in_the_item_joins_the_survey_cache():
    rec = dict(QUEUED, text=QUEUED["text"] + "  report fold: leases=%s-606" % ME[:8])
    cache = {"%s-606" % ME[:8]: {"dirty": 0, "commits": {".": ["bb611f3fe5" + "0" * 30]}}}
    got = CK._finished_in_lease([rec], cache, "/nonexistent", hold="none")
    assert [r["lease"] for r in got["730838bc"]] == ["%s-606" % ME[:8]]


def test_control_a_lease_the_item_does_not_name_stays_out():
    cache = {"%s-999" % ME[:8]: {"dirty": 0, "commits": {".": ["bb611f3fe5" + "0" * 30]}}}
    assert CK._finished_in_lease([QUEUED, BARE], cache, "/nonexistent", hold="none") == {}


def test_an_open_item_naming_a_finished_lease_is_not_listed_under_it():
    """Review cfcfa2a3.2: the text-named lease join belongs to an item leased right now. An open item whose text merely names a finished (discarded) lease must not read as waiting on its landing; the control is the same text on a `[>]` item."""
    lease = "%s-606" % ME[:8]
    cache = {lease: {"dirty": 0, "commits": {".": ["bb611f3fe5" + "0" * 30]}}}
    text = "Fix the drill's parser  earlier try in lease %s was discarded" % lease
    open_rec = dict(BARE, text=text)
    assert CK._finished_in_lease([open_rec], cache, "/nonexistent", hold="none") == {}
    leased = dict(BARE, text=text, state=">", worker=SHELL, lease_workers=[SHELL])
    got = CK._finished_in_lease([leased], cache, "/nonexistent", hold="none")
    assert [r["lease"] for r in got["b2b2b2b2"]] == [lease]


# ---- GATES ------------------------------------------------------------------------------------------


def test_a_named_gate_gets_its_registry_line():
    rows = J.gate_facts(["check:ci-hook-exec-baseline is red: block_admin_merge 451 > 450"], ROOT)
    assert [r["id"] for r in rows] == ["check:ci-hook-exec-baseline"]
    row = rows[0]
    assert row["registered"] is True
    assert "rediacc_ci.quality.hook_exec_baseline" in row["run"]
    assert row["source"] == ".ci/rediacc_ci/quality/hook_exec_baseline.py"
    assert row["summary"].startswith("check:ci-hook-exec-baseline")
    text = J.render_gates(rows)
    assert "check:ci-hook-exec-baseline: runs" in text
    assert "Never assert what a gate measures" in text


def test_control_an_unregistered_id_says_so_and_no_id_names_none():
    rows = J.gate_facts(["check:nope-not-a-gate failed"], ROOT)
    assert rows == [{"id": "check:nope-not-a-gate", "registered": False}]
    assert "not registered" in J.render_gates(rows)
    assert J.gate_facts(["nothing here"], ROOT) == []
    assert "no check:* id is named" in J.render_gates([])


def test_an_unreadable_registry_is_named_not_skipped():
    assert J.gate_facts(["check:ci-hook-exec-baseline"], "/nonexistent") is None
    assert "could not be read" in J.render_gates(None)


@pytest.fixture
def judge(tmp_path, monkeypatch):
    bindir = tmp_path / "bin"
    bindir.mkdir()
    seen = tmp_path / "argv.json"
    script = bindir / "claude"
    out = {"verdict": "stop", "reason": "Waiting on the landing.", "next_action": ""}
    script.write_text(
        "#!/usr/bin/env python3\nimport json, sys\n"
        "a = sys.argv[1:]; a.insert(a.index('-p') + 1, sys.stdin.read())\n"
        "open(%r, 'w').write(json.dumps(a))\n"
        "print(%r)\n" % (str(seen), json.dumps({"is_error": False, "structured_output": out})),
        encoding="utf-8",
    )
    script.chmod(script.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("PATH", "%s:%s:/usr/bin:/bin" % (bindir, os.path.dirname(sys.executable)))
    monkeypatch.setenv("TMPDIR", str(tmp_path))

    def prompt():
        got = json.loads(seen.read_text(encoding="utf-8"))
        return got[got.index("-p") + 1]

    return prompt


def test_the_prompt_carries_staffing_and_the_gate_lines(judge):
    _verdict, err = J.run_judge(
        ["- [>] (deadbeef) Fix rsv.list_sentinels worker:%s" % SHELL],
        1,
        "Waiting on lease 606; check:ci-hook-exec-baseline is red on block_admin_merge 451 > 450.",
        0,
        "none declared",
        with_riders=False,
        facts=facts([QUEUED], live_ids={SHELL}, root=str(ROOT)),
    )
    assert err is None, err
    prompt = judge()
    assert "#730838bc: STAFFED by %s" % SHELL in prompt
    assert "check:ci-hook-exec-baseline: runs" in prompt
