"""scripts/dev/unblock_facts.py: the parsers of the lease and queue listings, the blocker grouping, the projection (review 8eaf2676.6), and the blind-spot tables of `/r-unblock`: live targets, starving holds, held-cluster chain roots and staffed-but-stuck items."""

from __future__ import annotations

import builtins
import datetime
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import threading
import time
import types
from typing import Any, cast

import pytest

from rediacc_ci import core_lease

ROOT = pathlib.Path(__file__).resolve().parents[3]
_SPEC = importlib.util.spec_from_file_location(
    "unblock_facts", ROOT / "scripts" / "dev" / "unblock_facts.py"
)
assert _SPEC is not None
assert _SPEC.loader is not None
BT = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(BT)

LEASES = """\
  d778be9d-1015            owner d778be9d   base 0e020ced8012 dirty 0  unlanded: . 1 (5c47b2edc168)
  d778be9d-1020            owner d778be9d   base c0628da24abe dirty 0  unlanded: none
  d778be9d-987             owner d778be9d   base cd1e0c62c266 dirty 0  unlanded: . 2 (e08dd41adb39 2b2325cadc76), private/account 2 (6d7f5f43dd92 b209abb48c5d)  boxes: PLAN-run-animations.md#c97460f3 PLAN-run-animations.md#8afa8089 (trailer)
  d778be9d-840             owner d778be9d   base 83a048f6531c dirty 0  unlanded: . 1 (37bc9c17b7b4)  held for #32a25ca3: do not land -- superseded (never)  boxes: PLAN-sma-content-translation.md#5e4a6bec (trailer)
"""

QUEUE = """\
land queue: 2 open, 2 deferred, drainer: running
  837 running d778be9d-1015 (d778be9d) repairs family:ci-swallowed  log /x/837.log
  842 pending d778be9d-987 (d778be9d)  log /x/842.log
  d778be9d-840 deferred needs-hand-resolution: a.json b.ts; a writer runs `./run.sh worktree refresh`
  d778be9d-555 deferred touches the open area family:ci-guard (gate(s) check:ci-guard-mention-anchoring) and waits
"""


def test_parse_leases_keeps_only_unlanded_and_reads_commits_boxes_and_holds() -> None:
    rows = {r["id"]: r for r in BT.parse_leases(LEASES)}
    assert set(rows) == {"d778be9d-1015", "d778be9d-987", "d778be9d-840"}, rows
    assert rows["d778be9d-987"]["commits"] == 4
    assert rows["d778be9d-987"]["boxes"] == [
        ("PLAN-run-animations.md", "c97460f3"),
        ("PLAN-run-animations.md", "8afa8089"),
    ]
    assert rows["d778be9d-840"]["held"].startswith("#32a25ca3: do not land")
    assert rows["d778be9d-1015"]["held"] == ""


def test_parse_queue_reads_entries_repairs_and_deferrals() -> None:
    q = BT.parse_queue(QUEUE)
    assert q["summary"].startswith("land queue: 2 open")
    assert q["state"]["d778be9d-1015"] == ("running (entry 837), repairs family:ci-swallowed", "")
    assert q["state"]["d778be9d-987"] == ("pending (entry 842)", "")
    assert q["state"]["d778be9d-840"][0] == "deferred"


def test_blocker_of_groups_each_deferral_kind() -> None:
    assert (
        BT.blocker_of("touches the open area family:ci-guard (gate(s) x)")
        == "check area family:ci-guard"
    )
    assert (
        BT.blocker_of("it depends on lease d778be9d-981 (`Depends-On-Lease`)")
        == "waits for lease d778be9d-981"
    )
    assert BT.blocker_of("needs-hand-resolution: a.json") == "conflict needs a hand resolution"
    assert BT.blocker_of("is held for #1: do not land -- x") == "held (do not land)"
    assert BT.blocker_of("uncommitted work (1 M. N...)") == "uncommitted work in the checkout"


def test_project_counts_only_open_boxes_and_skips_held_worktrees() -> None:
    rows = BT.parse_leases(LEASES)
    state = BT.parse_queue(QUEUE)["state"]
    # c97460f3 is open; 8afa8089 is already done, so it is not a gain (review 8eaf2676.4).
    open_sigs = {
        "PLAN-run-animations.md": {"c97460f3"},
        "PLAN-sma-content-translation.md": {"5e4a6bec"},
    }
    queued, served = BT.project(rows, state, open_sigs)
    assert served["PLAN-run-animations.md"] == {"c97460f3"}
    assert queued["PLAN-run-animations.md"] == {"c97460f3"}
    # control: the do-not-land worktree's open box is not counted (review 8eaf2676.3 labels this).
    assert "PLAN-sma-content-translation.md" not in served


def test_short_strips_only_the_given_session_prefix() -> None:
    assert BT.short("d778be9d-987", "d778be9d") == "987"
    assert BT.short("d778be9d-987", "") == "d778be9d-987"
    assert BT.short("agent-a4e219b0318b659a1", "d778be9d") == "agent-a4e219b0318b659a1"


NOW = datetime.datetime(2026, 12, 8, 6, 0, tzinfo=datetime.UTC)


def _stamp(minutes_ago: int) -> str:
    return (NOW - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")


SURVEY = """\
# writers-now survey (compiled)

## Staffing

| target | startable | runner item or hold reason |
|---|---|---|
| bench | 175 of 225 (bench-deploy 36, none 139) | held: #h1: timing runs first (until item:aaaa0001 open) |
| prod | 40 of 45 (none 40) | held: held by default: no production authorization |

## 1. Boxes per plan (table order)

### PLAN-a.md

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| aaaaaaa1 | C1 [writer] Build the thing... | CODE (HELD) | none | 7-held-blocker: waits on B1 (HELD) |
| bbbbbbb1 | **B1** [writer] Build the base... | CODE (HELD) | none | 7-held-blocker: waits on L1 (LIVE-BENCH) |
| ccccccc1 | L1 [live] Run it on bench... | LIVE-BENCH | none | 4-live-target: bench |
| ddddddd1 | D1 [writer] Wire it... | CODE (HELD) | none | 7-held-blocker: waits on G0 (CODE-LEAD) |
| eeeeeee1 | G0 [lead] Decide the shape... | CODE (CODE-LEAD) | none | 9-lead: the box is tagged [lead] |
| fffffff1 | E1 [writer] Extend it... | CODE (HELD) | none | 7-held-blocker: waits on B1 (HELD) |
| 99999991 | N1 [writer] Needs a vm check... | CODE (HELD) | none | 7-held-needs: needs verified-vmcheck: no VERIFIED vm:check |

## Totals

## CODE boxes clustered by shared files

### Startable now

| id | plan | boxes (sig8) | unlock | Owns (files) | accept |
|---|---|---|---|---|---|

### Blocked behind a landing or a live box (armed, not started)

| cluster | boxes | blocker |
|---|---|---|
| CL-H-C1-aaaaaaa1 | PLAN-a.md C1 `aaaaaaa1` | BOX:agent/plans/PLAN-a.md#bbbbbbb1 (B1, HELD) |
| CL-H-B1-bbbbbbb1 | PLAN-a.md B1 `bbbbbbb1` | BOX:agent/plans/PLAN-a.md#ccccccc1 (L1, LIVE-BENCH) |
| CL-H-D1-ddddddd1 | PLAN-a.md D1 `ddddddd1`, N1 `99999991` | BOX:agent/plans/PLAN-a.md#eeeeeee1 (G0, CODE-LEAD) |
| CL-H-E1-fffffff1 | PLAN-a.md E1 `fffffff1` | BOX:agent/plans/PLAN-a.md#bbbbbbb1 (B1, HELD) |

### Held for another reason

## LIVE run order per target
"""


def test_parse_survey_boxes_reads_label_class_and_evidence() -> None:
    boxes = BT.parse_survey_boxes(SURVEY)
    assert boxes[("PLAN-a.md", "bbbbbbb1")]["label"] == "B1"
    assert boxes[("PLAN-a.md", "bbbbbbb1")]["cls"] == "HELD"
    assert boxes[("PLAN-a.md", "ccccccc1")]["cls"] == "LIVE-BENCH"
    assert boxes[("PLAN-a.md", "eeeeeee1")]["cls"] == "CODE-LEAD"


def test_parse_held_clusters_reads_boxes_and_box_blockers() -> None:
    clusters = {c["id"]: c for c in BT.parse_held_clusters(SURVEY)}
    assert set(clusters) == {
        "CL-H-C1-aaaaaaa1",
        "CL-H-B1-bbbbbbb1",
        "CL-H-D1-ddddddd1",
        "CL-H-E1-fffffff1",
    }
    assert clusters["CL-H-D1-ddddddd1"]["boxes"] == [
        ("PLAN-a.md", "ddddddd1", "D1"),
        ("PLAN-a.md", "99999991", "N1"),
    ]
    assert clusters["CL-H-C1-aaaaaaa1"]["blockers"] == [("PLAN-a.md", "bbbbbbb1", "B1", "HELD")]


def test_chain_roots_follow_two_box_hops_to_the_live_box() -> None:
    roots = {r["label"]: r for r in BT.chain_roots(SURVEY)}
    # C1 -> B1 (HELD) -> L1 (LIVE-BENCH): two hops, the root is the bench live box, not B1.
    assert "B1" not in roots
    bench = roots["L1"]
    assert bench["kind"] == "live target bench"
    assert set(bench["clusters"]) == {"CL-H-C1-aaaaaaa1", "CL-H-B1-bbbbbbb1", "CL-H-E1-fffffff1"}
    assert bench["boxes"] == 3
    # control: a cluster held directly by a lead box roots there, with its two boxes counted.
    lead = roots["G0"]
    assert lead["kind"] == "lead box"
    assert lead["clusters"] == ["CL-H-D1-ddddddd1"]
    assert lead["boxes"] == 2


def test_chain_roots_fall_back_to_the_evidence_when_no_cluster_row_names_the_box() -> None:
    # B1's own cluster row is gone: its blocker comes from the per-plan evidence "waits on L1 (LIVE-BENCH)".
    text = SURVEY.replace(
        "| CL-H-B1-bbbbbbb1 | PLAN-a.md B1 `bbbbbbb1` | BOX:agent/plans/PLAN-a.md#ccccccc1 (L1, LIVE-BENCH) |\n",
        "",
    )
    roots = {r["label"]: r for r in BT.chain_roots(text)}
    assert roots["L1"]["kind"] == "live target bench"
    assert set(roots["L1"]["clusters"]) == {"CL-H-C1-aaaaaaa1", "CL-H-E1-fffffff1"}


def test_chain_roots_stop_on_a_cycle() -> None:
    text = SURVEY.replace(
        "BOX:agent/plans/PLAN-a.md#ccccccc1 (L1, LIVE-BENCH)",
        "BOX:agent/plans/PLAN-a.md#aaaaaaa1 (C1, HELD)",
    )
    roots = BT.chain_roots(text)
    assert all(r["kind"] != "live target bench" for r in roots)
    assert any(r["kind"] == "cycle" for r in roots), roots


def _item(i: str, text: str, state: str = " ", first: int = 200, **kw) -> dict:
    rec = {"id": i, "state": state, "owner": "d778be9d", "text": text, "basetext": text}
    rec["first"] = rec["upd"] = _stamp(first)
    rec.update(kw)
    return rec


def _never(*_clause: str) -> tuple[bool, str]:
    return False, ""


def test_hold_rows_flag_a_starving_hold_and_not_one_whose_item_has_a_live_worker() -> None:
    items = [
        _item("h1", "runner-hold:bench until:item:aaaa0001 -- timing runs first"),
        _item("aaaa0001", "runner-hold:ciquick until:item:cccc0003 -- nobody runs these"),
        _item("h2", "runner-hold:vm until:item:bbbb0002 -- the vm check runs first"),
        _item(
            "bbbb0002", "run the vm check", state=">", worker="a1b2c3", until="2026-12-08T07:00Z"
        ),
        _item("h3", "runner-hold:hostinger until:item:aaaa0001 -- fresh hold", first=10),
        _item("h4", "runner-hold:CL-X-1 until:lease:d778be9d-5 -- lease 5 lands first"),
        _item("h5", "runner-hold:CL-Y-1 until:lease:d778be9d-6 -- lease 6 lands first"),
    ]
    qstate = {"d778be9d-5": ("pending (entry 9)", ""), "d778be9d-6": ("deferred", "open area x")}
    rows = {r["id"]: r for r in BT.hold_rows(items, "d778be9d", NOW, qstate, _never)}
    assert rows["h1"]["flag"] == "STARVING", rows["h1"]
    assert not rows["h1"]["moving"]
    # control: the release item has a live worker, so the hold is moving.
    assert rows["h2"]["moving"], rows["h2"]
    assert rows["h2"]["flag"] != "STARVING", rows["h2"]
    # control: a hold younger than 60 minutes is never starving yet.
    assert rows["h3"]["flag"] != "STARVING"
    # a lease clause moves while the lease waits in the queue, and starves while deferred.
    assert rows["h4"]["moving"]
    assert rows["h4"]["flag"] != "STARVING"
    assert rows["h5"]["flag"] == "STARVING"


def test_hold_rows_mark_a_met_condition_releasable_and_an_old_prose_hold_expired() -> None:
    items = [
        _item("h1", "runner-hold:bench until:item:aaaa0001 -- done already"),
        _item("aaaa0001", "closed", state="x"),
        _item("h2", "runner-hold:vm -- prose hold from long ago", first=600),
        _item("t9", "an ordinary item"),
    ]
    rows = {
        r["id"]: r
        for r in BT.hold_rows(items, "d778be9d", NOW, {}, lambda *c: (c[1] == "aaaa0001", ""))
    }
    assert rows["h1"]["flag"] == "RELEASABLE"
    assert rows["h2"]["flag"] == "EXPIRED"
    assert "t9" not in rows


def test_stuck_rows_report_a_landing_worker_whose_lease_is_deferred() -> None:
    items = [
        _item("s1", "writer CL-RA13-c97460f3 run-animations", state=">", worker="land:d778be9d-9"),
        _item("s2", "writer CL-Z-1", state=">", worker="land:d778be9d-10"),
        _item("s3", "writer CL-Q-1", state=">", worker="a77"),
    ]
    qstate = {
        "d778be9d-9": ("deferred", "touches the open area family:ci-guard and waits"),
        "d778be9d-10": ("pending (entry 4)", ""),
    }
    rows = BT.stuck_rows(items, "d778be9d", qstate)
    assert [r["id"] for r in rows] == ["s1"], rows
    assert rows[0]["clusters"] == ["CL-RA13-c97460f3"]
    assert rows[0]["blocker"] == "check area family:ci-guard"


def test_stuck_rows_skip_a_deferred_lease_a_live_landing_covers() -> None:
    """A hand-run batch that lists a lease deferred by an older queue entry is landing it, so its item is not stuck (worklist #ce1c3987 sibling)."""
    items = [_item("s1", "writer CL-Z-1", state=">", worker="land:d778be9d-9")]
    qstate = {"d778be9d-9": ("deferred", "touches the open area family:ci-guard and waits")}
    assert BT.stuck_rows(items, "d778be9d", qstate, {"d778be9d-9": 4242}) == []
    assert [r["id"] for r in BT.stuck_rows(items, "d778be9d", qstate, {"d778be9d-8": 4242})] == [
        "s1"
    ]


def test_open_blindspots_skip_fixed_entries_and_bad_lines(tmp_path: pathlib.Path) -> None:
    p = tmp_path / "unblock-blindspots.jsonl"
    p.write_text(
        '{"at":"2026-12-08T06:00Z","seen":"a","fix":"b"}\n'
        "not json\n"
        '{"at":"2026-12-08T06:01Z","seen":"c","fix":"d","fixed_by":"abc123"}\n',
        encoding="utf-8",
    )
    rows, err = BT.open_blindspots(p)
    assert err == ""
    assert [r["seen"] for r in rows] == ["a"]
    # control: a missing ledger is no error, just no rows.
    assert BT.open_blindspots(tmp_path / "absent.jsonl") == ([], "")


def test_failed_listings_print_rc_and_last_line_and_skip_their_tables(monkeypatch, capsys) -> None:
    """Review ccac1bee.1: a failed `worktree leases` or `land --queue --status` prints its rc and last line, never an empty listing."""

    def fake_run(cmd: list[str], _timeout: float | None = None) -> tuple[int, str]:
        if cmd[:3] == ["./run.sh", "worktree", "leases"]:
            return 2, "starting\nleases: the git common dir does not read\n"
        if "--queue" in cmd:
            return 3, "queue: the drainer record is corrupt\n"
        return 0, ""

    monkeypatch.setattr(BT, "run", fake_run)
    rows, err = BT.leases()
    assert rows == []
    assert err == (
        "worktree leases could not be read (rc 2): leases: the git common dir does not read"
    )
    q, qerr = BT.queue()
    assert q == {}
    assert qerr == "land queue could not be read (rc 3): queue: the drainer record is corrupt"
    # A timeout reads as rc 124 with no output.
    monkeypatch.setattr(BT, "run", lambda *_cmd: (124, "timed out after 70 s"))
    assert BT.leases()[1] == "worktree leases could not be read (rc 124): timed out after 70 s"

    monkeypatch.setattr(BT, "run", fake_run)
    monkeypatch.setattr(BT, "SURVEY_OVERRIDE", None, raising=False)
    BT.print_worktree_tables(me="d778be9d")
    out = capsys.readouterr().out
    assert "worktree leases could not be read (rc 2)" in out
    # The worktree and blocker tables are skipped, not printed empty.
    assert "| Worktree | Commits |" not in out
    assert "| Blocker | Worktrees | Which |" not in out


def test_open_boxes_reports_an_unreadable_file(tmp_path: pathlib.Path) -> None:
    """Review ccac1bee.1: the read-failure branch names the error and counts no box."""
    sigs, err = BT.open_boxes(tmp_path / "absent.json")
    assert sigs == {}
    assert err.startswith("plan-boxes.json could not be read (")
    assert err.endswith("the projection counts no box")
    bad = tmp_path / "bad.json"
    bad.write_text("{not json", encoding="utf-8")
    assert BT.open_boxes(bad)[1].startswith("plan-boxes.json could not be read (")


def test_open_boxes_names_plans_with_no_open_sigs_key(tmp_path: pathlib.Path) -> None:
    """Review ccac1bee.2: a plan entry with no `open_sigs` key is reported, never counted as zero silently."""
    p = tmp_path / "plan-boxes.json"
    p.write_text(
        '{"plans": {"agent/plans/PLAN-a.md": {"open_sigs": ["aaaaaaa1"]},'
        ' "agent/plans/PLAN-b.md": {"done": 3}, "agent/plans/PLAN-c.md": {"open_sigs": []}}}',
        encoding="utf-8",
    )
    sigs, err = BT.open_boxes(p)
    assert sigs == {"PLAN-a.md": {"aaaaaaa1"}, "PLAN-c.md": set()}
    assert (
        err
        == "plan-boxes.json names no open_sigs for 1 plan(s), their gain is not counted: PLAN-b.md"
    )


def test_lease_hold_rows_keep_the_whole_reason_of_a_never_hold() -> None:
    line = (
        "  d778be9d-510             owner d778be9d   base 254e0841b7a5 dirty 0  unlanded: . 2 (515be57b781c b15a77426e2e)"
        "  held for never (no superseder named): MG7 rule (v) would red the review gate; held until the backlog decision\n"
    )
    rows = BT.lease_hold_rows(
        BT.parse_leases(LEASES + line), [_item("32a25ca3", "x", first=90)], NOW
    )
    by = {r["lease"]: r for r in rows}
    assert by["d778be9d-510"]["why"].startswith("never (no superseder named): MG7 rule (v)")
    assert by["d778be9d-840"]["id"] == "32a25ca3"
    assert by["d778be9d-840"]["age"] == 90
    assert by["d778be9d-840"]["why"].startswith("do not land -- superseded")


def test_record_and_mark_fixed_fold_by_seen(tmp_path: pathlib.Path, monkeypatch) -> None:
    p = tmp_path / "unblock-blindspots.jsonl"
    monkeypatch.setattr(BT, "BLINDSPOTS", p)
    BT.append_blindspot({"at": "2026-12-08T06:00Z", "seen": "holds on typo targets", "fix": "a"}, p)
    BT.append_blindspot({"at": "2026-12-08T06:01Z", "seen": "second", "fix": "fix two"}, p)
    assert [r["seen"] for r in BT.open_blindspots(p)[0]] == ["holds on typo targets", "second"]
    assert BT.main(["--mark-fixed", "holds on", "abc1234"]) == 0
    assert [r["seen"] for r in BT.open_blindspots(p)[0]] == ["second"]
    # control: a name no open entry matches is refused with rc 1 and writes nothing.
    before = p.read_text(encoding="utf-8")
    assert BT.main(["--mark-fixed", "nothing like it", "abc1234"]) == 1
    assert p.read_text(encoding="utf-8") == before


@pytest.fixture(autouse=True)
def _table_numbers_restored(monkeypatch):
    """Every test gets its own TABLE_NUMBERS; the printers and gather_table_numbers mutate the global."""
    monkeypatch.setattr(BT, "TABLE_NUMBERS", {})


def test_mark_run_appends_a_row_and_last_run_reads_this_sessions_newest(
    tmp_path: pathlib.Path, monkeypatch
) -> None:
    p = tmp_path / "unblock-runs.jsonl"
    monkeypatch.setattr(BT, "RUNS", p)
    seen: list = []
    monkeypatch.setattr(
        BT, "gather_numbers", lambda *a: cast("Any", seen).append(a) or {"unpushed_commits": 3}
    )
    monkeypatch.setattr(BT, "gather_table_numbers", lambda _me: {"stuck_items": 4})
    assert BT.last_run("d778be9d", p) is None
    assert (
        BT.main(
            ["--mark-run", "--me", "d778be9d-a8e6-4b88-a419-e8a03e7e9888", "--top-fix", "land X"]
        )
        == 0
    )
    assert BT.last_run("d778be9d", p)["numbers"] == {"unpushed_commits": 3, "stuck_items": 4}
    assert BT.last_run("d778be9d", p)["top_fix"] == "land X"
    assert seen == [("d778be9d",)]
    p.write_text(
        p.read_text(encoding="utf-8") + '{"at": "2026-12-08T09:00:00Z", "me": "aaaabbbb"}\nbad\n',
        encoding="utf-8",
    )
    row = BT.last_run("d778be9d", p)
    assert row is not None
    assert row["me"].startswith("d778be9d")
    assert len(row["at"]) == len("2026-12-08T09:00:00Z")
    assert row["at"].endswith("Z")
    # control: another session's row is never this session's run; a full session id matches by prefix.
    assert BT.last_run("aaaabbbb-1111-2222", p)["at"] == "2026-12-08T09:00:00Z"
    # control: --mark-run without --me is refused and writes nothing.
    before = p.read_text(encoding="utf-8")
    assert BT.main(["--mark-run"]) == 2
    assert p.read_text(encoding="utf-8") == before


def test_prod_is_not_held_by_default_under_the_live_target_ruling() -> None:
    rows = [
        {"target": "bench", "startable": 3, "needs": {}, "state": "staffed", "note": "#a"},
        {
            "target": "prod",
            "startable": 40,
            "needs": {},
            "state": "held",
            "note": "held by default: no production authorization the hooks can read",
        },
        {"target": "vm", "startable": 2, "needs": {}, "state": "held", "note": "#b: a real hold"},
    ]
    out = {r["target"]: r for r in BT.apply_live_ruling(rows)}
    assert out["prod"]["state"] == "unstaffed"
    assert "ASKED:2026-12-08T05:52Z" in out["prod"]["note"]
    # control: a real hold item on a target, and a staffed target, are left as they are.
    assert out["vm"]["state"] == "held"
    assert out["bench"]["state"] == "staffed"


def _box_log(folder: pathlib.Path, stamp: str, target: str, sig: str, seconds: int) -> None:
    p = folder / ("%s-%s-%s.log" % (stamp, target, sig))
    p.write_text("$ live_proof record\n", encoding="utf-8")
    start = datetime.datetime.strptime(stamp, "%Y%m%dT%H%M%SZ").replace(tzinfo=datetime.UTC)
    end = start.timestamp() + seconds
    os.utime(p, (end, end))


def test_proof_cycles_group_box_logs_by_gap_and_total_their_wall_time(
    tmp_path: pathlib.Path,
) -> None:
    _box_log(tmp_path, "20261207T070000Z", "bench", "aaaaaaa1", 120)
    _box_log(tmp_path, "20261207T070300Z", "bench", "bbbbbbb1", 60)
    _box_log(tmp_path, "20261207T071000Z", "hostinger", "ccccccc1", 300)
    # A gap above PROOF_GAP_MIN starts a second cycle.
    _box_log(tmp_path, "20261207T150000Z", "bench", "aaaaaaa1", 30)
    (tmp_path / "drill-backup.log").write_text("x", encoding="utf-8")
    cycles = BT.proof_cycles([tmp_path])
    assert len(cycles) == 2
    newest, older = cycles
    assert newest["boxes"] == 1
    assert newest["wall"] == 30
    assert older["boxes"] == 3
    # 07:00:00 to 07:15:00 (the hostinger box ends 300 s after 07:10).
    assert older["wall"] == 15 * 60
    assert older["targets"] == {"bench": 2, "hostinger": 1}
    assert older["slowest"][0] == ("hostinger", "ccccccc1", 300)


def test_step_timings_say_when_no_per_step_wall_time_is_recorded() -> None:
    text = (
        "then proof-cycle: ./run.sh worktree proof cycle --me d778be9d --targets vm,bench\n"
        "step freeze rc=0 snapshot d49abfc6bac2 behind 0, 98 live box(es)\n"
        "step prepare rc=0 shared, CLI and renet builds\n"
        "noise line\n"
        "step live:bench rc=1 3 box(es) red\n"
    )
    steps = BT.parse_step_lines(text)
    assert [(s["name"], s["rc"]) for s in steps] == [
        ("freeze", 0),
        ("prepare", 0),
        ("live:bench", 1),
    ]
    assert all(s["wall"] is None for s in steps)
    assert BT.step_time_notice(steps) == (
        "per-step wall times are not recorded: the step lines carry rc and detail only; the cycle totals below come from the box log stamps"
    )
    # control: a step line carrying wall=<n>s reads its time, and the notice is gone.
    timed = BT.parse_step_lines("step prepare rc=0 wall=412s shared builds\n")
    assert timed[0]["wall"] == 412
    assert BT.step_time_notice(timed) == ""


def test_proof_log_dirs_name_the_main_checkout_and_its_proof_tree(monkeypatch) -> None:
    monkeypatch.setattr(BT, "run", lambda *_cmd: (0, "/w/console/.git\n"))
    main = BT.main_checkout()
    assert main == pathlib.Path("/w/console")
    assert BT.proof_log_dirs(main) == (
        pathlib.Path("/w/console/.ci/cache/proof-cycle"),
        pathlib.Path("/w/console-proof/.ci/cache/proof-cycle"),
    )
    # control: git answering nothing keeps this tree's root.
    monkeypatch.setattr(BT, "run", lambda *_cmd: (128, ""))
    assert BT.main_checkout() == BT.ROOT


def test_holds_json_carries_every_hold_id_flag_and_condition_expired_included() -> None:
    items = [
        _item("h1000001", "runner-hold:bench until:item:zzzz0001 -- wait", first=200),
        _item("h2000002", "runner-hold:hostinger until:item:zzzz0002 -- wait", first=2000),
    ]
    rows = BT.hold_rows(items, "d778be9d", NOW, {}, _never)
    got = {r["id"]: r for r in __import__("json").loads(BT.holds_json(rows))}
    assert set(got) == {"h1000001", "h2000002"}
    assert got["h2000002"]["flag"] == "EXPIRED"
    assert got["h1000001"]["flag"] == "STARVING"
    assert got["h1000001"]["condition"] == "until item:zzzz0001"


def test_holds_json_flag_prints_the_json_and_needs_me(monkeypatch, capsys) -> None:
    assert BT.main(["--holds-json"]) == 2
    assert "--holds-json needs --me" in capsys.readouterr().err
    items = [_item("h1000001", "runner-hold:bench until:item:zzzz0001 -- wait")]
    monkeypatch.setattr(BT, "load_items", lambda: (items, ""))
    monkeypatch.setattr(BT, "queue", lambda: ({}, ""))
    real = BT._hooks()
    monkeypatch.setattr(real[2], "hold_resolver", lambda *_a: _never)
    assert BT.main(["--holds-json", "--me", "d778be9d"]) == 0
    assert '"id": "h1000001"' in capsys.readouterr().out


def test_stale_step_notice_flags_step_lines_older_than_the_newest_cycle() -> None:
    cycles = [{"start": 2_000_000.0}, {"start": 1_000_000.0}]
    notice = BT.stale_step_notice(1_500_000.0, cycles)
    assert notice.startswith("STALE: these step lines were saved at ")
    assert "were not saved" in notice
    # control: step lines newer than the newest cycle's start, or no cycle, raise nothing.
    assert BT.stale_step_notice(2_500_000.0, cycles) == ""
    assert BT.stale_step_notice(1.0, []) == ""


def test_staff_rows_quote_the_bare_plan_box_line_the_verb_prints() -> None:
    printed = {"bbbbbbb1": "Plan-Box: PLAN-a.md#bbbbbbb1 clauses=all"}
    rows = {r["cluster"]: r for r in BT.staff_rows(SURVEY, lambda _p: printed)}
    assert rows["CL-H-B1-bbbbbbb1"]["lines"] == ["Plan-Box: PLAN-a.md#bbbbbbb1 clauses=all"]
    # a sig the verb did not print is built in the same form, bare plan name.
    assert rows["CL-H-D1-ddddddd1"]["lines"] == [
        "Plan-Box: PLAN-a.md#ddddddd1 clauses=all",
        "Plan-Box: PLAN-a.md#99999991 clauses=all",
    ]
    assert all("agent/plans/" not in ln for r in rows.values() for ln in r["lines"])
    # control: a path-prefixed plan name is reduced to the file name.
    assert (
        BT.plan_box_line("agent/plans/PLAN-x.md", "abcdef01")
        == "Plan-Box: PLAN-x.md#abcdef01 clauses=all"
    )
    assert BT.parse_plan_box_lines(
        "466bfbde  all  H0 [lead] x\nPlan-Box: PLAN-q.md#466bfbde clauses=all\n"
    ) == {"466bfbde": "Plan-Box: PLAN-q.md#466bfbde clauses=all"}


def test_plan_box_printed_reads_the_verb_and_answers_none_when_it_fails(monkeypatch) -> None:
    """Review 951eba6a.2: the default path calls `worklist.py --plan-boxes <file name>`; a non-zero rc is None, never an empty map."""
    seen: list[list[str]] = []

    def ok(cmd: list[str]) -> tuple[int, str]:
        seen.append(cmd)
        return 0, "Plan-Box: PLAN-a.md#bbbbbbb1 clauses=all\n"

    monkeypatch.setattr(BT, "run", ok)
    assert BT.plan_box_printed("agent/plans/PLAN-a.md") == {
        "bbbbbbb1": "Plan-Box: PLAN-a.md#bbbbbbb1 clauses=all"
    }
    assert seen[0][-2:] == ["--plan-boxes", "PLAN-a.md"]
    # control: a verb that answers with no box lines is an empty map, not a failure.
    monkeypatch.setattr(BT, "run", lambda *_c: (0, "nothing open\n"))
    assert BT.plan_box_printed("PLAN-a.md") == {}
    monkeypatch.setattr(BT, "run", lambda *_c: (3, "boom"))
    assert BT.plan_box_printed("PLAN-a.md") is None


def test_staff_rows_warn_when_the_verb_failed(monkeypatch, capsys) -> None:
    """Review 951eba6a.1: a plan whose verb failed is named in the row and printed as a warning; an answering verb prints none."""
    monkeypatch.setattr(BT, "run", lambda *_c: (3, "boom"))
    rows = BT.staff_rows(SURVEY)
    assert all(r["unverified"] == ["PLAN-a.md"] for r in rows if r["lines"])
    BT.print_staff_rows(SURVEY)
    assert "WARNING: worklist.py --plan-boxes PLAN-a.md did not answer" in capsys.readouterr().out
    monkeypatch.setattr(BT, "run", lambda *_c: (0, ""))
    assert all(r["unverified"] == [] for r in BT.staff_rows(SURVEY))
    BT.print_staff_rows(SURVEY)
    assert "WARNING" not in capsys.readouterr().out


def test_proof_timings_stat_failure_prints_no_stale_notice(monkeypatch, tmp_path, capsys) -> None:
    """Review 951eba6a.3: a step log whose stat() fails prints no stale notice; control: a readable one prints it."""
    monkeypatch.setattr(BT, "main_checkout", lambda: tmp_path)
    monkeypatch.setattr(BT, "proof_log_dirs", lambda _m: (tmp_path, tmp_path))
    monkeypatch.setattr(BT, "proof_cycles", lambda _d: [])
    monkeypatch.setattr(BT, "stale_step_notice", lambda *_a: "STALE-NOTICE")
    monkeypatch.setattr(BT, "newest_step_log", lambda _m=None: (str(tmp_path / "gone.log"), ""))
    BT.print_proof_timings()
    assert "STALE-NOTICE" not in capsys.readouterr().out
    log = tmp_path / "there.log"
    log.write_text("", encoding="utf-8")
    monkeypatch.setattr(BT, "newest_step_log", lambda _m=None: (str(log), ""))
    BT.print_proof_timings()
    assert "STALE-NOTICE" in capsys.readouterr().out


def test_main_prints_staff_rows_only_with_a_survey(monkeypatch, capsys) -> None:
    """Review 951eba6a.3: `main` wires print_staff_rows under `if survey_path:`."""
    calls: list[str] = []
    monkeypatch.setattr(BT, "print_blindspot_history", lambda: None)
    monkeypatch.setattr(BT, "slice_specs", lambda *_a: [])
    monkeypatch.setattr(BT, "print_away", lambda: None)
    monkeypatch.setattr(BT, "leases", lambda: ([], ""))
    monkeypatch.setattr(BT, "queue", lambda: ({}, ""))
    monkeypatch.setattr(BT, "load_items", lambda: ([], ""))
    monkeypatch.setattr(BT, "print_roots", lambda *_a: None)
    monkeypatch.setattr(BT, "print_proof_timings", lambda: None)
    monkeypatch.setattr(BT, "print_worktree_tables", lambda *_a: None)
    monkeypatch.setattr(BT, "print_staff_rows", calls.append)
    monkeypatch.setattr(BT, "latest_survey", lambda: ("survey.md", "S"))
    assert BT.main([]) == 0
    assert calls == ["S"]
    monkeypatch.setattr(BT, "latest_survey", lambda: ("", "none"))
    assert BT.main([]) == 0
    assert calls == ["S"]
    capsys.readouterr()


STEPS = "step freeze rc=0 snapshot abc\nstep live:bench rc=1 3 box(es) red\n"


def test_newest_step_log_reads_the_dated_steps_file_and_names_it(tmp_path: pathlib.Path) -> None:
    """Blind spot 2026-12-08T07:51Z: the timings read an old land-queue log as the newest cycle; a newer dated steps-*.log wins, and the path is returned so the table names it."""
    queue_dir = tmp_path / ".git" / "rediacc-land-queue"
    queue_dir.mkdir(parents=True)
    old = queue_dir / "1.then.log"
    old.write_text("step freeze rc=0 old cycle\n", encoding="utf-8")
    os.utime(old, (1_000_000, 1_000_000))
    # control: with only the land-queue log, that log is the answer.
    assert BT.newest_step_log(tmp_path)[0] == str(old)
    folder = tmp_path / ".ci" / "cache" / "proof-cycle"
    folder.mkdir(parents=True)
    dated = folder / "steps-20261208T070100Z.log"
    dated.write_text(STEPS, encoding="utf-8")
    os.utime(dated, (2_000_000, 2_000_000))
    path, text = BT.newest_step_log(tmp_path)
    assert path == str(dated)
    assert "live:bench rc=1" in text
    # A newer land-queue log still beats an older dated file.
    os.utime(old, (3_000_000, 3_000_000))
    assert BT.newest_step_log(tmp_path)[0] == str(old)
    # A dated file with no step line is skipped.
    empty = folder / "steps-20261209T000000Z.log"
    empty.write_text("noise\n", encoding="utf-8")
    os.utime(empty, (4_000_000, 4_000_000))
    assert BT.newest_step_log(tmp_path)[0] == str(old)


def test_proof_timings_print_the_file_they_read(monkeypatch, tmp_path, capsys) -> None:
    log = tmp_path / "steps-20261208T070100Z.log"
    log.write_text(STEPS, encoding="utf-8")
    monkeypatch.setattr(BT, "main_checkout", lambda: tmp_path)
    monkeypatch.setattr(BT, "proof_log_dirs", lambda _m: (tmp_path, tmp_path))
    monkeypatch.setattr(BT, "proof_cycles", lambda _d: [])
    monkeypatch.setattr(BT, "newest_step_log", lambda _m=None: (str(log), STEPS))
    BT.print_proof_timings()
    out = capsys.readouterr().out
    assert "read from %s" % log in out
    assert "| live:bench | 1 |" in out


def test_expired_land_rows_carry_the_ready_lease_line() -> None:
    """Blind spot 2026-12-08T11:35Z: `[>]` items whose land lease expired were invisible; each row names the lease and the exact renewing command."""
    now = datetime.datetime(2026, 12, 9, 8, 0, tzinfo=datetime.UTC)
    items = [
        _item(
            "aaaa1111",
            "(d778be9d) land the sma content",
            ">",
            worker="land:d778be9d-840",
            until="2026-12-09T07:00Z",
        ),
        _item(
            "bbbb2222",
            "(d778be9d) still leased",
            ">",
            worker="land:d778be9d-841",
            until="2026-12-09T09:00Z",
        ),
        _item(
            "cccc3333",
            "(d778be9d) an agent worker",
            ">",
            worker="agent-x",
            until="2026-12-09T07:00Z",
        ),
        _item("dddd4444", "(d778be9d) no until", ">", worker="land:d778be9d-842"),
        _item(
            "eeee5555",
            "(d778be9d) open",
            " ",
            worker="land:d778be9d-843",
            until="2026-12-09T07:00Z",
        ),
        _item(
            "ffff6666",
            "other owner",
            ">",
            owner="11111111",
            worker="land:d778be9d-844",
            until="2026-12-09T07:00Z",
        ),
    ]
    rows = BT.expired_land_rows(items, "d778be9d", now)
    assert [r["id"] for r in rows] == ["aaaa1111"]
    assert rows[0]["ready"] == (
        "python3 .claude/hooks/stop/worklist.py --lease d778be9d aaaa1111 +60 worker:land:d778be9d-840"
    )
    assert rows[0]["lease"] == "d778be9d-840"


def test_print_expired_land_table_and_empty_line(capsys) -> None:
    now = datetime.datetime(2026, 12, 9, 8, 0, tzinfo=datetime.UTC)
    BT.print_expired_land("d778be9d", [], now)
    assert "none:" in capsys.readouterr().out
    items = [
        _item(
            "aaaa1111", "(d778be9d) x", ">", worker="land:d778be9d-840", until="2026-12-09T07:00Z"
        )
    ]
    BT.print_expired_land("d778be9d", items, now)
    out = capsys.readouterr().out
    assert "| aaaa1111 | 840 |" in out
    assert "--lease d778be9d aaaa1111 +60 worker:land:d778be9d-840" in out


def test_staff_rows_read_each_plan_once() -> None:
    """Blind spot 2026-12-09: one `--plan-boxes` call per cluster box ran one after the other (80 s); one call per plan, side by side."""
    plans = {p for c in BT.parse_held_clusters(SURVEY) for p, _s, _l in c["boxes"]}
    calls: list[str] = []
    lock = threading.Lock()

    def reader(plan: str):
        with lock:
            calls.append(plan)
        time.sleep(0.05)
        return {}

    BT.staff_rows(SURVEY, reader)
    assert sorted(calls) == sorted(plans)


def test_leases_listing_is_bounded_and_a_timeout_is_named(monkeypatch) -> None:
    seen = {}

    def fake_run(_cmd, timeout=None):
        seen["timeout"] = timeout
        return 124, "timed out after 70 s"

    monkeypatch.setattr(BT, "run", fake_run)
    assert BT.leases()[1].startswith("worktree leases could not be read (rc 124): timed out")
    assert seen["timeout"] == BT.LEASES_TIMEOUT_S
    assert BT.LEASES_TIMEOUT_S < 120


def test_run_reports_a_timeout_with_its_limit(monkeypatch) -> None:
    def boom(*_a, **kw):
        raise subprocess.TimeoutExpired("x", kw["timeout"])

    monkeypatch.setattr(BT.subprocess, "run", boom)
    assert BT.run(["x"], timeout=3) == (124, "timed out after 3 s")


def test_main_prints_one_timing_line_per_section_and_a_total(monkeypatch, capsys) -> None:
    monkeypatch.setattr(BT, "print_blindspot_history", lambda: None)
    monkeypatch.setattr(BT, "slice_specs", lambda *_a: [])
    monkeypatch.setattr(BT, "print_away", lambda: None)
    monkeypatch.setattr(BT, "last_run", lambda _me: None)
    monkeypatch.setattr(BT, "leases", lambda: ([], ""))
    monkeypatch.setattr(BT, "queue", lambda: ({}, ""))
    monkeypatch.setattr(BT, "load_items", lambda: ([], ""))
    monkeypatch.setattr(BT, "latest_survey", lambda: ("survey.md", "S"))
    for name in (
        "print_live_targets",
        "print_stuck",
        "print_expired_land",
        "print_roots",
        "print_staff_rows",
        "print_stale_notes",
        "print_proof_timings",
        "print_holds",
        "print_worktree_tables",
    ):
        monkeypatch.setattr(BT, name, lambda *_a: None)
    assert BT.main(["--me", "d778be9d"]) == 0
    out = capsys.readouterr().out
    names = [ln.split(":")[0] for ln in out.splitlines() if ln.startswith("timing ")]
    assert names == [
        "timing blind-spot history",
        "timing worklist read",
        "timing land queue (background)",
        "timing live targets",
        "timing stuck",
        "timing expired land leases",
        "timing chain roots",
        "timing staff rows",
        "timing box notes",
        "timing proof timings",
        "timing worktree leases (background)",
        "timing holds",
        "timing worktree tables",
        "timing raw slices",
        "timing total",
    ]


# ---- the raw slices and the question bank (operator ruling ASKED:2026-12-09T15:17Z) ----

SLICE_NOW = datetime.datetime(2026, 12, 9, 15, 0, tzinfo=datetime.UTC)


def _jsonl(path: pathlib.Path, rows: list[dict]) -> pathlib.Path:
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return path


def _sink(limit: float = 30.0):
    return BT.Sink(limit)


def test_a_slice_that_checks_its_limit_prints_what_it_had_and_names_the_cut() -> None:
    def slow(sink) -> None:
        sink.out("first row")
        while True:
            time.sleep(0.01)
            sink.check()

    got = BT.collect(BT.start_slice("slow", slow, 0.2))
    assert got["state"] == "cut"
    text = "\n".join(BT.slice_text(got))
    assert "first row" in text
    assert "CUT: slice slow hit its 0.2 s limit after 1 line(s)" in text


def test_a_slice_that_blocks_past_its_limit_is_cut_by_the_backstop() -> None:
    def stuck(sink) -> None:
        sink.out("before the block")
        time.sleep(5)

    t0 = time.monotonic()
    got = BT.collect(BT.start_slice("stuck", stuck, 0.2))
    assert time.monotonic() - t0 < 2
    assert got["state"] == "cut"
    assert got["lines"] == ["before the block"]
    assert "CUT: slice stuck" in "\n".join(BT.slice_text(got))


def test_a_slice_that_raises_prints_the_error_not_nothing() -> None:
    def bad(sink) -> None:
        sink.out("row")
        msg = "the source is corrupt"
        raise ValueError(msg)

    got = BT.collect(BT.start_slice("bad", bad, 5))
    assert got["state"] == "error"
    text = "\n".join(BT.slice_text(got))
    assert "row" in text
    assert "ERROR: slice bad failed: ValueError: the source is corrupt" in text


def test_land_queue_events_count_kinds_per_window_and_print_the_raw_tail(tmp_path) -> None:
    p = _jsonl(
        tmp_path / "q.jsonl",
        [
            {"at": "2026-12-01T10:00:00Z", "event": "landed", "id": "x-1", "n": 1},
            {"at": "2026-12-09T10:00:00Z", "event": "landed", "id": "x-2", "n": 2},
            {"at": "2026-12-09T10:00:01Z", "event": "deferred", "id": "x-3", "n": 2},
            {"at": "2026-12-09T10:00:02Z", "event": "batch", "n": 2, "rc": 1},
            {"enqueued_at": "2026-12-09T09:00:00Z", "event": "enqueue", "n": 3},
        ],
    )
    s = _sink()
    BT.slice_land_queue_events(s, p, SLICE_NOW, tail=2)
    text = "\n".join(s.lines)
    assert "| landed | 1 | 1 | 2 |" in text
    assert "| deferred | 1 | 1 | 1 |" in text
    assert '"event": "batch"' in text
    assert '"id": "x-2"' not in text.split("raw tail")[1]
    assert s.numbers["landed_24h"] == 1
    # an enqueue event is stamped `enqueued_at`, not `at`.
    assert "| enqueue | 1 | 1 | 1 |" in text
    assert s.numbers["enqueue_24h"] == 1
    # control: a missing log says so and records nothing.
    s2 = _sink()
    BT.slice_land_queue_events(s2, tmp_path / "absent.jsonl", SLICE_NOW)
    assert "does not read" in s2.lines[0]
    assert s2.numbers == {}


def test_land_queue_events_rank_leases_by_deferrals_and_time_entries(tmp_path) -> None:
    rows = [
        {"at": "2026-12-09T10:00:00Z", "event": "deferred", "id": "a-1", "n": 5},
        {"at": "2026-12-09T11:00:00Z", "event": "deferred", "id": "a-1", "n": 5},
        {"at": "2026-12-01T11:00:00Z", "event": "deferred", "id": "a-1", "n": 4},
        {"at": "2026-12-09T11:00:00Z", "event": "deferred", "id": "a-2", "n": 5},
        {"at": "2026-12-09T12:00:00Z", "event": "landed", "id": "a-2", "n": 5},
        {"at": "2026-12-09T09:00:00Z", "event": "start", "n": 5},
        {"at": "2026-12-09T10:30:00Z", "event": "candidate", "id": "a-1", "n": 5, "ok": False},
        {"at": "2026-12-09T10:31:00Z", "event": "candidate", "id": "a-2", "n": 5, "ok": True},
        {"at": "2026-12-09T10:30:00Z", "event": "done", "n": 5, "rc": 1},
        {"at": "2026-12-09T09:00:00Z", "event": "start", "n": 6},
    ]
    s = _sink()
    BT.slice_land_queue_events(s, _jsonl(tmp_path / "q.jsonl", rows), SLICE_NOW, tail=1)
    text = "\n".join(s.lines)
    assert "| a-1 | 2 | 2 | 0 |" in text
    assert "| a-2 | 1 | 1 | 1 |" in text
    assert text.index("| a-1 |") < text.index("| a-2 |")
    # entry 5: 90.0 minutes, one lease landed, one red; entry 6 never finished and is not listed.
    assert "| 5 | 90.0 | 1 | 1 |" in text
    assert "| 6 |" not in text
    # control: only the top 8 leases and the newest 8 entries print.
    many: list[dict[str, Any]] = [
        {"at": "2026-12-09T10:00:00Z", "event": "deferred", "id": "l-%d" % i} for i in range(12)
    ]
    many += [
        {"at": "2026-11-%02dT10:00:00Z" % (i + 1), "event": e, "n": i}
        for i in range(12)
        for e in ("start", "done")
    ]
    s2 = _sink()
    BT.slice_land_queue_events(s2, _jsonl(tmp_path / "m.jsonl", many), SLICE_NOW, tail=1)
    assert sum(ln.startswith("| l-") for ln in s2.lines) == 8
    assert sum(ln.endswith("| 0.0 | 0 | 0 |") for ln in s2.lines) == 8
    assert "| 11 | 0.0 |" in "\n".join(s2.lines)
    assert "| 3 | 0.0 |" not in "\n".join(s2.lines)
    assert "| 4 | 0.0 |" in "\n".join(s2.lines)


def test_land_queue_entry_minutes_span_its_last_run(tmp_path) -> None:
    rows = [
        {"at": "2026-12-09T01:00:00Z", "event": "start", "n": 7},
        {"at": "2026-12-09T01:10:00Z", "event": "done", "n": 7},
        {"at": "2026-12-09T02:00:00Z", "event": "start", "n": 7},
        {"at": "2026-12-09T02:30:00Z", "event": "done", "n": 7},
        {"at": "2026-12-09T03:00:00Z", "event": "start", "n": 7},
    ]
    s = _sink()
    BT.slice_land_queue_events(s, _jsonl(tmp_path / "q.jsonl", rows), SLICE_NOW, tail=1)
    assert "| 7 | 30.0 | 0 | 0 |" in "\n".join(s.lines)


def test_hook_refusals_without_me_rank_real_sessions_and_not_unsessioned_rows(tmp_path) -> None:
    rows = [
        {
            "chain": "pre-bash",
            "refused_by": "g_real",
            "ts": "2026-12-09T14:00:00Z",
            "session": "5646b51c-1",
        },
        {"chain": "pre-bash", "refused_by": "g_none", "ts": "2026-12-09T14:00:00Z"},
        {
            "chain": "pre-bash",
            "refused_by": "g_fix",
            "ts": "2026-12-09T14:00:00Z",
            "session": "idx",
        },
    ]
    _jsonl(tmp_path / "chains.jsonl", rows)
    s = _sink()
    BT.slice_hook_refusals(s, tmp_path, SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| g_real |" in text
    assert "| g_none |" not in text
    assert "| g_fix |" not in text


def test_hook_refusals_split_by_session_and_rank_this_sessions_rows_only(tmp_path) -> None:
    def row(session, guard, ts="2026-12-09T14:00:00Z"):
        r = {"chain": "pre-bash", "refused_by": guard, "ts": ts}
        if session is not None:
            r["session"] = session
        return r

    _jsonl(
        tmp_path / "chains.jsonl",
        [
            row("d778be9d-aaaa", "mine_a"),
            row("d778be9d-aaaa", "mine_a"),
            row("5646b51c-bbbb", "other_g"),
            row(None, "nosess_g"),
            row("", "nosess_g"),
            row("0000cafe-1", "fix_g"),
            row("cafe0000", "fix_g"),
            row("idx", "fix_g"),
            row("d778be9d-aaaa", None),
        ],
    )
    s = _sink()
    BT.slice_hook_refusals(s, tmp_path, SLICE_NOW, me="d778be9d")
    text = "\n".join(s.lines)
    assert "| mine_a | pre-bash | 2 | 2 |" in text
    for g in ("other_g", "nosess_g", "fix_g"):
        assert "| %s |" % g not in text
    assert "this session 2, other sessions 1, no session 2, fixture ids 3" in text
    assert s.numbers["refusals_24h"] == 2


def test_landing_logs_keep_only_the_outcome_lines_of_the_newest_logs(tmp_path) -> None:
    old = tmp_path / "7.log"
    old.write_text("batch: 0 lease(s) landed\n", encoding="utf-8")
    os.utime(old, (1, 1))
    (tmp_path / "8.log").write_text(
        "step phase lock rc=0\n"
        "deferred: lease a-1 touches the open area x\n"
        "unjudged: lease a-2: UNJUDGED: no verdict\n"
        "red: lease a-3 check:y\n"
        "apply-ticks: 2 ticked\n"
        "batch: 1 lease(s) landed, 1 deferred\n",
        encoding="utf-8",
    )
    (tmp_path / "drainer.log").write_text("batch: drainer noise\n", encoding="utf-8")
    s = _sink()
    BT.slice_landing_logs(s, tmp_path, newest=1)
    text = "\n".join(s.lines)
    assert "8.log: deferred: lease a-1" in text
    assert "8.log: unjudged: lease a-2" in text
    assert "8.log: red: lease a-3" in text
    assert "8.log: apply-ticks: 2 ticked" in text
    assert "step phase lock" not in text
    assert "7.log" not in text
    assert "drainer" not in text
    assert s.numbers["unjudged_lines"] == 1


def test_hook_refusals_count_by_guard_per_window_and_skip_stop_rows(tmp_path) -> None:
    _jsonl(
        tmp_path / "chains.jsonl",
        [
            {
                "session": "d778be9d-1",
                "chain": "pre-bash",
                "refused_by": "block_a",
                "ts": "2026-12-09T14:00:00Z",
            },
            {
                "session": "d778be9d-1",
                "chain": "pre-bash",
                "refused_by": "block_a",
                "ts": "2026-12-05T14:00:00Z",
            },
            {
                "session": "d778be9d-1",
                "chain": "pre-edit",
                "refused_by": "block_b",
                "ts": "2026-12-09T14:30:00Z",
            },
            {
                "session": "d778be9d-1",
                "chain": "pre-bash",
                "refused_by": None,
                "ts": "2026-12-09T14:31:00Z",
            },
            {
                "session": "d778be9d-1",
                "chain": "stop",
                "refused_by": "block_c",
                "ts": "2026-12-09T14:32:00Z",
            },
            {
                "chain": "pre-bash",
                "refused_by": None,
                "timed_out": [["block_d", 20000, "open"]],
                "ts": "2026-12-09T14:33:00Z",
            },
        ],
    )
    s = _sink()
    BT.slice_hook_refusals(s, tmp_path, SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| block_a | pre-bash | 1 | 2 | 2026-12-09T14:00:00Z |" in text
    assert "| block_b | pre-edit | 1 | 1 |" in text
    assert "block_c" not in text
    assert "block_d" in text
    assert s.numbers["refusals_24h"] == 2


def test_receipts_and_ci_quick_runs_print_ages_and_outcomes(tmp_path) -> None:
    cache = tmp_path / ".ci" / "cache"
    (cache / "ci-quick-events").mkdir(parents=True)
    (cache / "prepush-receipt.json").write_text(
        json.dumps(
            {
                "finishedAt": "2026-12-09T13:00:00.000Z",
                "branch": "1121-1",
                "head": "abcdef1234567890",
                "exitCode": 1,
                "failed": ["check:a", "check:b"],
                "advances": [],
            }
        ),
        encoding="utf-8",
    )
    _jsonl(
        cache / "ci-quick-events" / "20261209-120000-1.jsonl",
        [
            {"ev": "run-start", "run": "r1"},
            {
                "ev": "run-end",
                "run": "r1",
                "exit": 3,
                "receipt": "none",
                "why": "stop",
                "reds": ["x"],
            },
        ],
    )
    _jsonl(cache / "ci-quick-events" / "20261209-130000-2.jsonl", [{"ev": "gate-red", "t_ms": 5}])
    old_run = _jsonl(
        cache / "ci-quick-events" / "20261209-110000-0.jsonl",
        [{"ev": "run-end", "exit": None, "receipt": "none", "why": "signal"}],
    )
    os.utime(old_run, (1, 1))
    s = _sink()
    BT.slice_receipts(s, [tmp_path, tmp_path / "absent"], SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| 2.0h | 1121-1 | abcdef123456 | 1 | 2 |" in text
    assert "no receipt" in text
    assert s.numbers["receipt_age_min"] == 120
    s2 = _sink()
    BT.slice_ci_quick_runs(s2, [tmp_path], SLICE_NOW)
    text2 = "\n".join(s2.lines)
    assert "| 20261209-120000-1 |" in text2
    assert "| 3 | none | 1 | stop |" in text2
    assert "no run-end (killed or still running), last event gate-red" in text2
    assert "| 20261209-110000-0 | " in text2
    assert "| ? | none | 0 | signal |" in text2
    assert "None" not in text2


def test_unpushed_reads_ahead_and_behind_per_repository(tmp_path) -> None:
    calls = []

    def fake(cmd, timeout=None):
        calls.append((cmd, timeout))
        if cmd[-1] == "--show-current":
            return 0, "1121-1\n"
        if "rev-list" in cmd:
            return 0, "2\t7\n"
        if "log" in cmd:
            return 0, "2026-12-09T12:00:00+00:00\n"
        if "--get-regexp" in cmd:
            return 1, ""
        return 1, "unexpected"

    s = _sink()
    BT.slice_unpushed(s, tmp_path, SLICE_NOW, runner=fake)
    text = "\n".join(s.lines)
    assert "| . | 1121-1 | 7 | 2 | 3.0h |" in text
    assert s.numbers["unpushed_commits"] == 7
    assert all(t is not None for _c, t in calls)


def test_rounds_vs_landings_count_per_utc_day(tmp_path) -> None:
    rounds = _jsonl(
        tmp_path / "rounds.jsonl",
        [
            {"at": "2026-12-09T01:00:00Z"},
            {"at": "2026-12-09T02:00:00Z"},
            {"at": "2026-12-08T02:00:00Z"},
        ],
    )
    q = _jsonl(
        tmp_path / "q.jsonl",
        [
            {"at": "2026-12-09T03:00:00Z", "event": "landed"},
            {"at": "2026-12-08T03:00:00Z", "event": "deferred"},
            {"enqueued_at": "2026-12-08T03:00:00Z", "event": "enqueue"},
        ],
    )
    s = _sink()
    BT.slice_rounds_vs_landings(s, rounds, q, SLICE_NOW, days=2)
    text = "\n".join(s.lines)
    assert "| 2026-12-09 | 2 | 0 | 0 | 1 | 0 |" in text
    assert "| 2026-12-08 | 1 | 1 | 0 | 0 | 1 |" in text
    assert s.numbers["rounds_today"] == 2


def test_ledgers_print_size_lines_and_age_oldest_first(tmp_path) -> None:
    a = tmp_path / "a.jsonl"
    a.write_text("1\n2\n", encoding="utf-8")
    b = tmp_path / "b.json"
    b.write_text("{}", encoding="utf-8")
    old = SLICE_NOW.timestamp() - 3 * 86400
    os.utime(a, (old, old))
    os.utime(b, (SLICE_NOW.timestamp(), SLICE_NOW.timestamp()))
    s = _sink()
    BT.slice_ledgers(s, tmp_path, SLICE_NOW)
    text = "\n".join(s.lines)
    assert text.index("a.jsonl") < text.index("b.json")
    assert "| a.jsonl | 4 | 2 | 72.0h |" in text
    assert s.numbers["ledgers_quiet_24h"] == 1


def _bank(n: int = 20) -> dict:
    return {
        "schema": 1,
        "guards": {
            "min_active": 20,
            "max_edits_per_run": 5,
            "retire_after_runs_without_finding": 10,
        },
        "questions": [
            {
                "id": "q%d" % i,
                "text": "Question %d?" % i,
                "group": "waiting",
                "sources": ["holds"],
                "added": "2026-12-09",
                "history": {"asked": 0, "findings": 0, "since_finding": 0, "last_asked": None},
            }
            for i in range(1, n + 1)
        ],
        "retired": [],
    }


def test_the_real_bank_holds_its_floor_of_questions_in_seven_groups_and_passes_its_guards() -> None:
    doc, err = BT.load_bank()
    assert err == ""
    # The self-tuner adds questions, so the test pins the bank's own floor, never an exact count.
    assert len(doc["questions"]) >= 20
    for q in doc["questions"]:
        assert {"id", "text", "group", "sources", "added", "history"} <= set(q), q.get("id")
    assert len({q["group"] for q in doc["questions"]}) == 7
    assert BT.bank_problems(doc) == []
    unknown = {s for q in doc["questions"] for s in q["sources"]} - set(BT.SOURCES)
    assert unknown == set()


def test_bank_guards_refuse_too_few_questions_a_bare_retirement_and_six_edits() -> None:
    base = _bank(24)
    doc = _bank(24)
    assert BT.bank_problems(doc, base) == []
    # control: below the floor.
    assert any("fewer than 20" in p for p in BT.bank_problems(_bank(19)))
    # a retirement with no reason, and one before ten runs without a finding.
    doc = _bank(24)
    q = doc["questions"].pop()
    doc["retired"].append({**q, "retired": "2026-12-09", "reason": ""})
    probs = BT.bank_problems(doc, base)
    assert any("no reason" in p for p in probs)
    assert any("since_finding 0" in p for p in probs)
    # six edits against the base.
    doc = _bank(24)
    for q in doc["questions"][:6]:
        q["text"] += " Sharper."
    assert any("6 edits" in p for p in BT.bank_problems(doc, base))
    doc["questions"][0]["text"] = base["questions"][0]["text"]
    assert BT.bank_problems(doc, base) == []
    # a history change is no edit.
    doc = _bank(24)
    doc["questions"][0]["history"]["asked"] = 9
    assert BT.bank_edits(base, doc) == []


def test_record_answers_updates_history_and_needs_every_active_question() -> None:
    doc = _bank(20)
    doc["questions"][1]["history"]["since_finding"] = 4
    answers = {"q%d" % i: "nothing" for i in range(1, 21)}
    answers["q2"] = "finding"
    answers["q3"] = "unanswerable"
    got, probs = BT.record_answers(doc, answers, "2026-12-09")
    assert probs == []
    h1, h2 = got["questions"][0]["history"], got["questions"][1]["history"]
    assert h1 == {"asked": 1, "findings": 0, "since_finding": 1, "last_asked": "2026-12-09"}
    assert h2["findings"] == 1
    assert h2["since_finding"] == 0
    # control: a missing answer and an unknown verdict are refused.
    del answers["q5"]
    answers["q6"] = "maybe"
    _got, probs = BT.record_answers(doc, answers, "2026-12-09")
    assert any("q5" in p for p in probs)
    assert any("q6" in p for p in probs)


def test_question_bank_slice_prints_each_question_with_its_history(tmp_path) -> None:
    p = tmp_path / "bank.json"
    p.write_text(json.dumps(_bank(20)), encoding="utf-8")
    s = _sink()
    BT.slice_question_bank(s, p)
    text = "\n".join(s.lines)
    assert "| q1 | waiting | Question 1? | holds | 0 | 0 | 0 |" in text
    assert s.numbers["active_questions"] == 20
    s2 = _sink()
    BT.slice_question_bank(s2, tmp_path / "absent.json")
    assert "does not read" in s2.lines[0]


def test_command_text_names_cited_paths_that_do_not_exist(tmp_path) -> None:
    (tmp_path / "scripts").mkdir()
    (tmp_path / "scripts" / "real.py").write_text("", encoding="utf-8")
    cmd = tmp_path / "unblock.md"
    cmd.write_text("Run `scripts/real.py` then `scripts/gone.py`.\n", encoding="utf-8")
    s = _sink()
    BT.slice_command_text(
        s, cmd, tmp_path, SLICE_NOW, runner=lambda *_a, **_k: (0, "2026-12-08T15:00:00+00:00\n")
    )
    text = "\n".join(s.lines)
    assert "scripts/gone.py" in text
    assert "MISSING" in text
    assert "scripts/real.py" not in text.split("MISSING", 1)[1]
    assert "24.0h" in text


def test_change_compares_the_last_runs_numbers_and_quotes_its_top_fix() -> None:
    prev = {
        "at": "2026-12-09T13:00:00Z",
        "me": "d778be9d",
        "numbers": {"a": 3, "b": 5},
        "top_fix": "land repair X",
    }
    lines = BT.change_lines(prev, {"a": 4, "b": 5, "c": 1})
    text = "\n".join(lines)
    assert "| a | 3 | 4 | +1 |" in text
    assert "| b | 5 | 5 | 0 |" in text
    assert "| c | - | 1 | new |" in text
    assert "land repair X" in text
    assert "no earlier run" in "\n".join(BT.change_lines(None, {"a": 1}))


def test_mark_run_stores_numbers_and_top_fix(tmp_path) -> None:
    p = tmp_path / "runs.jsonl"
    row = BT.mark_run("d778be9d", p, numbers={"a": 1}, top_fix="fix Y")
    assert row["numbers"] == {"a": 1}
    assert row["top_fix"] == "fix Y"
    assert BT.last_run("d778be9d", p)["top_fix"] == "fix Y"


# ---- box notes to retry now (operator ruling 2026-12-08) ----------------------------

NOTE_NOW = datetime.datetime(2026, 12, 9, 13, 0, tzinfo=datetime.UTC)


def _note_row(sig: str, at: str, unblocker: str) -> dict:
    return {
        "kind": "note",
        "plan": "agent/plans/PLAN-fx.md",
        "sig": sig,
        "state": "blocked",
        "reason": "waits on %s" % unblocker,
        "unblocker": unblocker,
        "at": at,
    }


def test_stale_note_rows_list_old_notes_whose_unblocker_moved() -> None:
    old, fresh = "2026-12-08T10:00:00Z", "2026-12-09T12:00:00Z"
    notes = [
        _note_row("aaaaaaa1", old, "item:abcd1234"),  # old, item updated after: retry now
        _note_row("aaaaaaa2", old, "item:beef1234"),  # old, item unmoved: still waiting
        _note_row("aaaaaaa3", fresh, "item:abcd1234"),  # moved but younger than 24 h
        _note_row("aaaaaaa4", old, "push"),  # nothing watchable
        _note_row("aaaaaaa5", old, "time:2026-12-09T00:00Z"),  # its time passed: retry now
        _note_row("aaaaaaa6", old, "item:abcd1234"),  # moved, but the box is no longer open
    ]
    items = [
        {"id": "abcd1234", "state": " ", "upd": "2026-12-08T20:00:00Z"},
        {"id": "beef1234", "state": " ", "upd": "2026-12-08T09:00:00Z"},
    ]
    open_sigs = {"aaaaaaa1", "aaaaaaa2", "aaaaaaa3", "aaaaaaa4", "aaaaaaa5"}
    rows = BT.stale_note_rows(
        ROOT,
        notes,
        items,
        NOTE_NOW,
        lease_tip=lambda _id: None,
        open_sigs_of=lambda _plan: open_sigs,
    )
    assert [r["sig"] for r in rows] == ["aaaaaaa1", "aaaaaaa5"]
    assert rows[0]["plan"] == "PLAN-fx.md"
    assert "updated after the note" in rows[0]["why"]
    assert rows[0]["age"] >= BT.STALE_NOTE_MIN


def test_newest_step_log_reads_the_stamped_steps_file_and_its_report_stamps(
    tmp_path: pathlib.Path,
) -> None:
    main = tmp_path / "console"
    old = main / ".git" / "rediacc-land-queue"
    old.mkdir(parents=True)
    (old / "1.then.log").write_text("step stale rc=0 old\n", encoding="utf-8")
    saved = main / ".ci" / "cache" / "proof-cycle"
    saved.mkdir(parents=True)
    (saved / "steps-20261208T070100Z.log").write_text(
        "step freeze rc=0 snap gap=30s start=2026-12-08T07:01:00Z end=2026-12-08T07:01:30Z\n"
        "step live:bench rc=1 3 boxes red gap=700s start=2026-12-08T07:01:30Z end=2026-12-08T07:13:10Z\n",
        encoding="utf-8",
    )
    # the land-queue log is older, so the stamped steps file is the newest.
    __import__("os").utime(old / "1.then.log", (1_000_000_000, 1_000_000_000))
    path, text = BT.newest_step_log(main)
    assert path.endswith("steps-20261208T070100Z.log")
    steps = BT.parse_step_lines(text)
    # The saved stamps are report gaps, never a step's own wall (review cb73f577.1): the wall stays unknown and the notice says so.
    assert [(s["name"], s["wall"]) for s in steps] == [("freeze", None), ("live:bench", None)]
    assert steps[1]["detail"] == "3 boxes red"
    assert steps[1]["start"] == "2026-12-08T07:01:30Z"
    assert steps[1]["end"] == "2026-12-08T07:13:10Z"
    assert BT.step_time_notice(steps) != ""
    # control: with no saved steps file the land-queue log is still read.
    for f in saved.iterdir():
        f.unlink()
    assert BT.newest_step_log(main)[0].endswith("1.then.log")


def test_the_holds_table_lists_every_expired_id_in_full_under_the_count(
    monkeypatch, capsys
) -> None:
    """The count line cut its id list at 200 characters; the full ids now print on their own line. The JSON form is test_holds_json_carries_every_hold_id_flag_and_condition_expired_included."""
    items = [
        _item("h2bbbbbbbbbb", "runner-hold:vm until:item:zzzz0002 -- wait", first=2000),
        _item("h1aaaaaaaaaa", "runner-hold:bench until:item:zzzz0001 -- wait"),
    ]
    real = BT._hooks()
    monkeypatch.setattr(real[2], "hold_resolver", lambda *_a: _never)
    BT.print_holds("d778be9d", items, NOW, {}, [])
    table = capsys.readouterr().out
    assert "EXPIRED ids: h2bbbbbbbbbb" in table
    # control: with no expired hold there is no id line.
    BT.print_holds("d778be9d", items[1:], NOW, {}, [])
    assert "EXPIRED ids:" not in capsys.readouterr().out


def _enq(n: int, at: str, ids: list[str]) -> dict:
    return {"enqueued_at": at, "event": "enqueue", "ids": ids, "me": "m", "n": n}


def test_lease_history_lists_unsettled_leases_with_their_counts(tmp_path) -> None:
    p = _jsonl(
        tmp_path / "q.jsonl",
        [
            _enq(1, "2026-12-09T01:00:00Z", ["m-1", "m-2"]),
            {"at": "2026-12-09T01:10:00Z", "event": "start", "n": 1},
            {
                "at": "2026-12-09T01:20:00Z",
                "event": "deferred",
                "id": "m-1",
                "n": 1,
                "why": "red a",
            },
            {"at": "2026-12-09T01:21:00Z", "event": "landed", "id": "m-2", "n": 1},
            _enq(2, "2026-12-09T02:00:00Z", ["m-1"]),
            {"at": "2026-12-09T02:10:00Z", "event": "start", "n": 2},
            {
                "at": "2026-12-09T02:20:00Z",
                "event": "deferred",
                "id": "m-1",
                "n": 2,
                "why": "red b",
            },
            _enq(3, "2026-12-09T03:00:00Z", ["m-1", "m-3"]),
            {"at": "2026-12-09T03:30:00Z", "event": "landed", "id": "m-3", "n": 3},
        ],
    )
    s = _sink()
    BT.slice_lease_history(s, p, SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| m-1 | 2026-12-09T01:00:00Z | 3 | 0 | 2 | 0 | - | red b |" in text, text
    # control: m-2 and m-3 landed after their last enqueue, so they are settled and not listed.
    assert "| m-2 |" not in text
    assert "| m-3 |" not in text
    assert s.numbers["leases_unsettled"] == 1


def test_lease_history_flags_an_enqueue_with_no_start_and_counts_later_starts(tmp_path) -> None:
    p = _jsonl(
        tmp_path / "q.jsonl",
        [
            _enq(5, "2026-12-09T12:00:00Z", ["m-7"]),
            _enq(6, "2026-12-09T12:30:00Z", ["m-8"]),
            {"at": "2026-12-09T13:00:00Z", "event": "start", "n": 6},
            {"at": "2026-12-09T14:00:00Z", "event": "start", "n": 9},
            _enq(9, "2026-12-09T13:50:00Z", ["m-9"]),
            {"at": "2026-12-09T14:10:00Z", "event": "start", "n": 10},
            _enq(10, "2026-12-09T14:05:00Z", ["m-10"]),
            {"at": "2026-12-09T14:20:00Z", "event": "start", "n": 10},
        ],
    )
    s = _sink()
    BT.slice_lease_history(s, p, SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| 5 | m-7 | 180 min | 4 |" in text, text
    # control: entry 6 started, entry 9 started, so neither is listed.
    assert "| 6 |" not in text
    assert "| 10 |" not in text
    # a start row that precedes its entry's enqueue row is not that entry's start.
    assert "| 9 | m-9 |" in text, text
    assert s.numbers["entries_never_started"] == 2


def test_lease_history_is_registered_under_ten_seconds_and_names_a_missing_log() -> None:
    specs = {n: lim for n, _f, lim in BT.slice_specs(BT.main_checkout(), SLICE_NOW)}
    assert specs["lease-history"] == 10.0
    assert "lease-history" in BT.SOURCES
    s = _sink()
    BT.slice_lease_history(s, pathlib.Path("/nonexistent/q.jsonl"), SLICE_NOW)
    assert "does not read" in "\n".join(s.lines)


def test_table_numbers_come_from_the_expired_stuck_and_live_tables(monkeypatch, capsys) -> None:
    now = datetime.datetime(2026, 12, 9, 8, 0, tzinfo=datetime.UTC)
    monkeypatch.setattr(BT, "TABLE_NUMBERS", {})
    BT.print_expired_land(
        "d778be9d",
        [
            _item("a1", "(d778be9d) x", ">", worker="land:d778be9d-840", until="2026-12-09T07:00Z"),
            _item("a2", "(d778be9d) y", ">", worker="land:d778be9d-841", until="2026-12-09T06:00Z"),
        ],
        now,
    )
    assert BT.TABLE_NUMBERS["expired_land_leases"] == 2
    BT.print_expired_land("d778be9d", [], now)
    assert BT.TABLE_NUMBERS["expired_land_leases"] == 0
    items = [
        _item("s1", "writer CL-A-1", state=">", worker="land:d778be9d-9"),
        _item("s2", "writer CL-B-1", state=">", worker="land:d778be9d-9"),
        _item("s3", "writer CL-C-1", state=">", worker="land:d778be9d-10"),
    ]
    qstate = {"d778be9d-9": ("deferred", "x"), "d778be9d-10": ("deferred", "y")}
    monkeypatch.setattr(
        BT, "_hook", lambda _n: types.SimpleNamespace(running_leases=lambda: ({}, ""))
    )
    BT.print_stuck("d778be9d", items, qstate)
    assert BT.TABLE_NUMBERS["stuck_items"] == 3
    assert BT.TABLE_NUMBERS["stuck_leases"] == 2
    BT.print_stuck("d778be9d", [], qstate)
    assert (BT.TABLE_NUMBERS["stuck_items"], BT.TABLE_NUMBERS["stuck_leases"]) == (0, 0)
    capsys.readouterr()
    rows = [
        {"target": "bench", "startable": 3, "state": "staffed", "note": ""},
        {"target": "vm", "startable": 2, "state": "held", "note": ""},
        {"target": "prod", "startable": 4, "state": "unstaffed", "note": ""},
    ]
    assert BT.startable_held(rows) == 6


def test_gather_table_numbers_runs_the_table_printers_and_reads_boxes_done(monkeypatch) -> None:
    monkeypatch.setattr(BT, "print_holds", lambda *_a: None)

    def fake_live(_me, _sp, _t, _items, _now):
        BT.TABLE_NUMBERS["startable_boxes_held"] = 5

    monkeypatch.setattr(BT, "load_items", lambda: ([], ""))
    monkeypatch.setattr(BT, "queue", lambda: ({"state": {}}, ""))
    monkeypatch.setattr(BT, "latest_survey", lambda: ("p", "t"))
    monkeypatch.setattr(BT, "print_live_targets", fake_live)
    monkeypatch.setattr(
        BT, "print_stuck", lambda *_a: BT.TABLE_NUMBERS.update(stuck_items=1, stuck_leases=1)
    )
    monkeypatch.setattr(
        BT, "print_expired_land", lambda *_a: BT.TABLE_NUMBERS.update(expired_land_leases=2)
    )
    monkeypatch.setattr(
        BT,
        "progress",
        lambda: (
            [{"plan": "a", "done": "3", "total": "4"}, {"plan": "b", "done": "2", "total": "2"}],
            "",
        ),
    )
    got = BT.gather_table_numbers("d778be9d")
    assert got == {
        "startable_boxes_held": 5,
        "stuck_items": 1,
        "stuck_leases": 1,
        "expired_land_leases": 2,
        "boxes_done": 5,
    }


def test_gather_table_numbers_omits_boxes_done_when_the_printed_run_has_no_progress_rows(
    monkeypatch,
) -> None:
    monkeypatch.setattr(BT, "load_items", lambda: ([], ""))
    monkeypatch.setattr(BT, "queue", lambda: ({"state": {}}, ""))
    monkeypatch.setattr(BT, "latest_survey", lambda: ("p", "t"))
    monkeypatch.setattr(BT, "print_live_targets", lambda *_a: None)
    monkeypatch.setattr(BT, "print_stuck", lambda *_a: None)
    monkeypatch.setattr(BT, "print_expired_land", lambda *_a: None)
    monkeypatch.setattr(BT, "print_holds", lambda *_a: None)
    monkeypatch.setattr(BT, "progress", lambda: ([], ""))
    assert "boxes_done" not in BT.gather_table_numbers("d778be9d")


def test_lease_history_runs_no_command_and_reads_only_the_given_log(tmp_path, monkeypatch) -> None:
    def refuse(*_a, **_k):
        raise AssertionError("the slice ran a command")

    monkeypatch.setattr(BT, "run", refuse)
    monkeypatch.setattr(subprocess, "run", refuse)
    monkeypatch.setattr(BT, "leases", refuse)
    monkeypatch.setattr(BT, "queue", refuse)
    p = _jsonl(tmp_path / "q.jsonl", [_enq(1, "2026-12-09T01:00:00Z", ["m-1"])])
    s = _sink()
    BT.slice_lease_history(s, p, SLICE_NOW)
    assert s.numbers["entries_never_started"] == 1


def test_lease_history_opens_only_the_given_queue_log(tmp_path, monkeypatch) -> None:
    opened: list[str] = []
    real_open, real_path_open = builtins.open, pathlib.Path.open

    def rec_open(f, *a, **k):
        opened.append(str(f))
        return real_open(f, *a, **k)

    def rec_path_open(self, *a, **k):
        opened.append(str(self))
        return real_path_open(self, *a, **k)

    p = _jsonl(tmp_path / "q.jsonl", [_enq(1, "2026-12-09T01:00:00Z", ["m-1"])])
    monkeypatch.setattr(builtins, "open", rec_open)
    monkeypatch.setattr(pathlib.Path, "open", rec_path_open)
    BT.slice_lease_history(_sink(), p, SLICE_NOW)
    monkeypatch.undo()
    assert opened, "the slice read nothing through open()"
    assert set(opened) == {str(p)}


def test_the_plan_box_pool_width_follows_the_core_grant(monkeypatch) -> None:
    for granted, width in ((24, 8), (9, 3), (2, 1), (1, 1)):
        monkeypatch.setattr(core_lease, "granted_cores", lambda g=granted: g)
        assert BT.plan_box_workers() == width


def test_the_plan_box_pool_leaves_sys_path_as_it_found_it(monkeypatch) -> None:
    # Review ecfe47d8.2: the width lookup put ROOT/.ci on sys.path and left it there.
    monkeypatch.setattr(core_lease, "granted_cores", lambda: 6)
    monkeypatch.setattr(sys, "path", [p for p in sys.path if p != str(BT.ROOT / ".ci")])
    before = list(sys.path)
    BT.plan_box_workers()
    BT.plan_box_workers()
    assert sys.path == before


def test_the_plan_box_pool_leaves_sys_path_alone_when_the_load_fails(monkeypatch) -> None:
    # Review 5870a8d9.2: a failing load raises ImportError and still leaves sys.path as found (the tip's loader never touches it).
    monkeypatch.delitem(sys.modules, "rediacc_ci.core_lease", raising=False)
    monkeypatch.setattr(
        BT.importlib.util, "spec_from_file_location", lambda *_args, **_kwargs: None
    )
    before = list(sys.path)
    with pytest.raises(ImportError):
        BT.plan_box_workers()
    assert sys.path == before


# ---- /r-unblock gatherer gaps (worklist #a6daf6bd, the 2026-12-17 question pass) ----


@pytest.fixture(autouse=True)
def _isolated_leases_cache(tmp_path, monkeypatch):
    """No test reads or writes the real lease-listing cache."""
    monkeypatch.setattr(BT, "LEASES_CACHE", tmp_path / "unblock-leases-cache.json")


def test_a_fresh_cached_lease_listing_answers_without_running_the_command(monkeypatch) -> None:
    calls: list[list[str]] = []

    def fake_run(cmd, *_a, **_kw):
        calls.append(cmd)
        return 0, LEASES

    monkeypatch.setattr(BT, "run", fake_run)
    rows, err = BT.leases()
    assert err == ""
    assert len(rows) == 3
    assert len(calls) == 1
    again, err2 = BT.leases()
    assert err2 == ""
    assert again == rows
    assert len(calls) == 1, "a listing inside the cache window read the command again"
    assert BT.LEASES_STATE["source"].startswith("cached ")
    # control: past the window the command runs again.
    stale = json.loads(BT.LEASES_CACHE.read_text(encoding="utf-8"))
    stale["at"] -= BT.LEASES_CACHE_TTL_S + 5
    BT.LEASES_CACHE.write_text(json.dumps(stale), encoding="utf-8")
    BT.leases()
    assert len(calls) == 2
    assert BT.LEASES_STATE["source"] == "read now"


def test_a_failed_lease_listing_is_never_cached(monkeypatch) -> None:
    monkeypatch.setattr(BT, "run", lambda *_a, **_k: (124, "timed out after 90 s"))
    assert BT.leases()[1].startswith("worktree leases could not be read (rc 124)")
    assert not BT.LEASES_CACHE.exists()


def test_a_cut_lease_listing_prints_a_cut_line_and_suppresses_the_projection(
    monkeypatch, capsys
) -> None:
    called: list[str] = []

    def progress():
        called.append("progress")
        return [], ""

    def open_boxes(*_a):
        called.append("boxes")
        return {}, ""

    monkeypatch.setattr(BT, "progress", progress)
    monkeypatch.setattr(BT, "open_boxes", open_boxes)
    err = "worktree leases could not be read (rc 124): timed out after 90 s"
    BT.print_worktree_tables(me="", got=([], err, {"state": {}}, ""))
    out = capsys.readouterr().out
    assert "CUT: worktree leases hit its" in out
    assert "| Promoted | Plans done | Boxes done |" not in out
    assert "suppressed" in out
    assert called == [], "the projection read its sources although the listing was cut"
    # control: a read listing prints the projection header.
    monkeypatch.setattr(
        BT, "progress", lambda: ([{"plan": "PLAN-a.md", "done": "1", "total": "2"}], "")
    )
    monkeypatch.setattr(BT, "open_boxes", lambda *_a: ({}, ""))
    BT.print_worktree_tables(me="", got=([], "", {"state": {}}, ""))
    assert "| Promoted | Plans done | Boxes done |" in capsys.readouterr().out


def test_the_lease_read_limit_leaves_room_inside_the_expansion_limit() -> None:
    assert 70 < BT.LEASES_TIMEOUT_S <= 100


def _outcome(key: str, at: str, outcome: str, level: str) -> dict:
    return {"at": at, "key": key, "kind": "outcome", "outcome": outcome, "level": level}


def test_effort_outcomes_counts_each_key_over_a_day_and_a_week_with_its_newest_tuner_row(
    tmp_path,
) -> None:
    out = _jsonl(
        tmp_path / "effort-outcomes.jsonl",
        [
            _outcome("k1", "2026-12-09T10:00:00Z", "work", "smart"),
            _outcome("k1", "2026-12-09T12:00:00Z", "paperwork", "smart"),
            _outcome("k1", "2026-12-06T12:00:00Z", "work", "high"),
            _outcome("k1", "2026-11-01T12:00:00Z", "work", "high"),
            _outcome("k2", "2026-12-09T14:00:00Z", "expired", "low"),
        ],
    )
    prop = _jsonl(
        tmp_path / "effort-proposals.jsonl",
        [
            {"at": "2026-12-01T00:00:00Z", "kind": "applied", "key": "k1", "direction": "promote"},
            {
                "at": "2026-12-08T00:00:00Z",
                "kind": "demotion-pending",
                "key": "k1",
                "reason": "blocked 14 time(s)",
            },
            {"at": "2026-12-09T00:00:00Z", "kind": "tuner-request"},
        ],
    )
    s = _sink()
    BT.slice_effort_outcomes(s, out, prop, SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| k1 | 2 | 3 | paperwork:1 work:1 | paperwork:1 work:2 |" in text, text
    assert "demotion-pending 2026-12-08T00:00:00Z" in text, text
    # control: the tuner-request row has no key; k2 has no tuner row.
    assert "| k2 | 1 | 1 | expired:1 | expired:1 | none |" in text, text
    # control: the row older than a week counts toward neither window.
    assert "work:3" not in text
    assert "smart:2" in text
    assert "high:1" in text
    assert s.numbers["effort_keys"] == 2
    assert s.numbers["effort_outcomes_24h"] == 3


def test_effort_outcomes_names_a_missing_ledger_and_is_registered_under_its_limit(tmp_path) -> None:
    s = _sink()
    BT.slice_effort_outcomes(s, tmp_path / "no.jsonl", tmp_path / "no2.jsonl", SLICE_NOW)
    assert "does not read" in "\n".join(s.lines)
    specs = {n: lim for n, _f, lim in BT.slice_specs(BT.main_checkout(), SLICE_NOW)}
    assert specs["effort-outcomes"] <= 20.0
    assert "effort-outcomes" in BT.SOURCES


def test_ci_quick_runs_print_the_head_each_run_started_on(tmp_path) -> None:
    cache = tmp_path / ".ci" / "cache"
    (cache / "ci-quick-events").mkdir(parents=True)
    _jsonl(
        cache / "ci-quick-events" / "20261209-120000-1.jsonl",
        [
            {"ev": "run-start", "run": "r1", "head": "abcdef1234567890"},
            {"ev": "run-end", "run": "r1", "exit": 0, "receipt": "written"},
        ],
    )
    _jsonl(
        cache / "ci-quick-events" / "20261209-130000-2.jsonl",
        [{"ev": "run-start", "run": "r2"}, {"ev": "run-end", "run": "r2", "exit": 1}],
    )
    s = _sink()
    BT.slice_ci_quick_runs(s, [tmp_path], SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| Tree | Run | Head |" in text, text
    assert "| 20261209-120000-1 | abcdef123456 |" in text, text
    # control: a stream that names no head prints a placeholder, never the neighbour's head.
    assert "| 20261209-130000-2 | ? |" in text, text


def test_lease_history_counts_enqueues_made_at_the_previous_enqueues_head(tmp_path) -> None:
    def enq(n: int, at: str, ids: list[str], heads: dict | None) -> dict:
        row = _enq(n, at, ids)
        if heads is not None:
            row["heads"] = heads
        return row

    p = _jsonl(
        tmp_path / "q.jsonl",
        [
            enq(1, "2026-12-09T01:00:00Z", ["m-1", "m-2"], {"m-1": "aaa", "m-2": "bbb"}),
            enq(2, "2026-12-09T02:00:00Z", ["m-1"], {"m-1": "aaa"}),
            enq(3, "2026-12-09T03:00:00Z", ["m-1", "m-2"], {"m-1": "ccc", "m-2": "bbb"}),
            enq(4, "2026-12-09T04:00:00Z", ["m-3"], None),
        ],
    )
    s = _sink()
    BT.slice_lease_history(s, p, SLICE_NOW)
    text = "\n".join(s.lines)
    # m-1: enqueue 2 repeats 'aaa'; m-2: enqueue 3 repeats 'bbb'; m-1's third head changed.
    assert s.numbers["enqueues_at_same_head"] == 2, text
    assert "Enqueues at the same lease head as the lease's previous enqueue: 2" in text, text
    assert "1 of 6 lease enqueue(s) record no head" in text, text
    assert "| Lease | First enqueue | Enqueued | Same head |" in text, text
    assert "| m-1 | 2026-12-09T01:00:00Z | 3 | 1 |" in text, text


def test_hold_counts_reach_the_numbers_the_change_slice_compares(monkeypatch, capsys) -> None:
    now = datetime.datetime(2026, 12, 9, 15, 0, tzinfo=datetime.UTC)

    def row(flag: str, ident: str) -> dict:
        return {
            "flag": flag, "id": ident, "target": "t", "age": 90, "condition": "c",
            "moving": False, "why": "", "reason": "",
        }  # fmt: skip

    rows = [row("STARVING", "a"), row("STARVING", "b"), row("RELEASABLE", "c"), row("EXPIRED", "d")]
    monkeypatch.setattr(
        BT, "_hooks", lambda: (None, None, types.SimpleNamespace(hold_resolver=lambda *_a: None))
    )
    monkeypatch.setattr(BT, "hold_rows", lambda *_a: rows)
    BT.TABLE_NUMBERS.clear()
    BT.print_holds("d778be9d", [], now, {}, [])
    capsys.readouterr()
    assert BT.TABLE_NUMBERS["holds_starving"] == 2
    assert BT.TABLE_NUMBERS["holds_releasable"] == 1
    # gather_table_numbers stores them for --mark-run, and change_lines compares them.
    BT.TABLE_NUMBERS.clear()
    monkeypatch.setattr(BT, "load_items", lambda: ([], ""))
    monkeypatch.setattr(BT, "queue", lambda: ({"state": {}}, ""))
    monkeypatch.setattr(BT, "latest_survey", lambda: ("p", "t"))
    monkeypatch.setattr(BT, "print_live_targets", lambda *_a: None)
    monkeypatch.setattr(BT, "print_stuck", lambda *_a: None)
    monkeypatch.setattr(BT, "print_expired_land", lambda *_a: None)
    monkeypatch.setattr(BT, "progress", lambda: ([], ""))
    got = BT.gather_table_numbers("d778be9d")
    assert got["holds_starving"] == 2
    assert got["holds_releasable"] == 1
    lines = "\n".join(
        BT.change_lines(
            {"at": "x", "me": "m", "numbers": {"holds_starving": 5, "holds_releasable": 1}}, got
        )
    )
    assert "| holds_starving | 5 | 2 | -3 |" in lines, lines
    assert "| holds_releasable | 1 | 1 | 0 |" in lines, lines


def test_effort_outcomes_reads_the_main_checkouts_ledgers_not_a_lease_copy(tmp_path) -> None:
    ledgers = tmp_path / "agent" / "ledgers"
    ledgers.mkdir(parents=True)
    _jsonl(
        ledgers / "effort-outcomes.jsonl",
        [_outcome("kmain", "2026-12-09T10:00:00Z", "work", "low")],
    )
    spec = {n: f for n, f, _lim in BT.slice_specs(tmp_path, SLICE_NOW)}["effort-outcomes"]
    s = _sink()
    spec(s)
    assert "| kmain | 1 | 1 |" in "\n".join(s.lines)


def test_effort_proposals_are_read_from_the_main_checkout_not_a_lease_copy(tmp_path) -> None:
    main = tmp_path / "main"
    lease = tmp_path / "lease"
    ledgers = main / "agent" / "ledgers"
    ledgers.mkdir(parents=True)
    (lease / "agent" / "ledgers").mkdir(parents=True)
    _jsonl(
        lease / "agent" / "ledgers" / "effort-proposals.jsonl",
        [{"at": "2026-12-07T00:00:00Z", "kind": "applied", "key": "kmain", "direction": "demote"}],
    )
    _jsonl(
        ledgers / "effort-outcomes.jsonl",
        [_outcome("kmain", "2026-12-09T10:00:00Z", "work", "low")],
    )
    _jsonl(
        ledgers / "effort-proposals.jsonl",
        [{"at": "2026-12-08T00:00:00Z", "kind": "applied", "key": "kmain", "direction": "promote"}],
    )
    spec = {n: f for n, f, _lim in BT.slice_specs(main, SLICE_NOW)}["effort-outcomes"]
    s = _sink()
    spec(s)
    text = "\n".join(s.lines)
    assert "applied 2026-12-08T00:00:00Z" in text, s.lines
    assert "2026-12-07T00:00:00Z" not in text, s.lines


def test_ci_quick_runs_error_row_has_one_cell_per_header_column(tmp_path, monkeypatch) -> None:
    def boom(*_args):
        raise OSError("denied")

    monkeypatch.setattr(pathlib.Path, "glob", boom)
    s = _sink()
    BT.slice_ci_quick_runs(s, [tmp_path], SLICE_NOW)
    header = next(line for line in s.lines if line.startswith("| Tree |"))
    row = next(line for line in s.lines if "does not read" in line)
    assert row.count("|") == header.count("|"), s.lines


def test_ci_quick_runs_mark_a_head_taken_from_a_receipt_as_inferred(tmp_path) -> None:
    events = tmp_path / ".ci" / "cache" / "ci-quick-events"
    events.mkdir(parents=True)
    run = _jsonl(events / "20261209-130000-2.jsonl", [{"ev": "run-end", "run": "r2", "exit": 0}])
    receipt = tmp_path / BT.RECEIPT_REL
    receipt.parent.mkdir(parents=True, exist_ok=True)
    receipt.write_text(
        json.dumps({"finishedAt": "2026-12-09T13:00:00Z", "head": "fedcba9876543210"}),
        encoding="utf-8",
    )
    stamp = BT._iso("2026-12-09T13:00:00Z").timestamp()
    os.utime(run, (stamp, stamp))
    s = _sink()
    BT.slice_ci_quick_runs(s, [tmp_path], SLICE_NOW)
    text = "\n".join(s.lines)
    assert "| 20261209-130000-2 | fedcba987654~ |" in text, text


def test_the_plan_box_pool_loads_core_lease_by_path_when_it_is_not_imported(monkeypatch) -> None:
    monkeypatch.delitem(sys.modules, "rediacc_ci.core_lease", raising=False)
    assert BT.plan_box_workers() >= 1
    assert "rediacc_ci.core_lease" in sys.modules


def test_a_failed_core_lease_load_leaves_no_half_loaded_module_behind(
    monkeypatch, tmp_path
) -> None:
    (tmp_path / ".ci" / "rediacc_ci").mkdir(parents=True)
    (tmp_path / ".ci" / "rediacc_ci" / "core_lease.py").write_text("raise RuntimeError('boom')\n")
    monkeypatch.delitem(sys.modules, "rediacc_ci.core_lease", raising=False)
    monkeypatch.setattr(BT, "ROOT", tmp_path)
    for _ in range(2):  # the second call must raise again, not reuse a broken module
        with pytest.raises(RuntimeError, match="boom"):
            BT.plan_box_workers()
        assert "rediacc_ci.core_lease" not in sys.modules
