"""scripts/dev/brief_tasks.py: the parsers of the lease and queue listings, the blocker grouping and the projection (review 8eaf2676.6)."""

from __future__ import annotations

import importlib.util
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[3]
_SPEC = importlib.util.spec_from_file_location(
    "brief_tasks", ROOT / "scripts" / "dev" / "brief_tasks.py"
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
