"""Part 1's three Stop hook pieces, wired into wl_checks (worklist item #5fdb441a part 4.5; the Fable review: they land before the Stop hook goes back on).

- `dispatch.record_stop`: every stop's per-check milliseconds go to the chain ledger `wl_hookreport` reads, through `stoptime_flush`, the exit every Stop decision leaves by.
- `wl_landqueue.check_hand`/`hand_lines`: a lease the drainer's refresh left in a rebase conflict gets the `refresh --resolve` order, never the queue order that cannot land it.
- `wl_landqueue.check_dirt_advice`/`dirt_advice_lines`: a hold of uncommitted work younger than DIRT_HOLD_SECONDS is named as advice (since part 1, `check_dirt` returns none of them, so the stop said nothing).
- `dirt_lines` no longer calls a hold with an unreadable stamp "over the 30 min limit".

The landing cases drive `wl_checks.worktree_check` over the real land queue, as test_wl_landqueue.py does.
"""

from __future__ import annotations

import json
import subprocess
import types

from rediacc_hooks.tests import test_wl_landqueue as lqt
from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_landqueue import common

CK = wlfix.import_wl("wl_checks")
LQ = wlfix.import_wl("wl_landqueue")
WT = wlfix.import_wl("wl_worktrees")
REG = wlfix.import_wl("wl_stopregistry")
land_queue = LQ._land_queue()

# The queue fixture of test_wl_landqueue.py, named here so pytest finds it in this module too.
SHARED_FIXTURES = (common,)


# ---- dispatch.record_stop through stoptime_flush ----


def _chain_rows(root):
    path = root / ".ci" / "cache" / "hook-ledger" / "chains.jsonl"
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def test_every_stop_appends_its_per_check_row_to_the_chain_ledger(tmp_path, monkeypatch):
    """RED before 4.5: `record_stop` had no caller, so the chain ledger held no stop row and `wl_hookreport` could not say what a stop cost."""
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path))
    root = tmp_path / "project"
    root.mkdir()
    CK.stoptime_begin(tmp_path / "worklist.md", "deadbeef", root)
    REG.start("setup")
    REG.begin("gather")
    CK.blocklog(tmp_path / "worklist.md", "deadbeef", "open-items")
    CK.stoptime_flush()
    rows = _chain_rows(root)
    assert len(rows) == 1, rows
    row = rows[0]
    assert row["chain"] == "stop"
    assert row["session"] == "deadbeef"
    assert row["lead_key"] == "open-items"
    assert row["rc"] == 2, "a blocked stop"
    assert set(row["checks"]) == {"setup", "gather"}, row
    times = (tmp_path / "worklist.stoptime-deadbeef.jsonl").read_text().splitlines()
    assert json.loads(times[-1])["ms"] == row["checks"], "both rows carry the one reading"


def test_control_a_stop_armed_with_no_root_writes_no_chain_row(tmp_path, monkeypatch):
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path))
    CK.stoptime_begin(tmp_path / "worklist.md", "deadbeef")
    REG.start("setup")
    CK.stoptime_flush()
    assert not list(tmp_path.rglob("chains.jsonl"))
    assert (tmp_path / "worklist.stoptime-deadbeef.jsonl").exists()


def test_a_passing_stop_row_reads_rc_0(tmp_path, monkeypatch):
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path))
    root = tmp_path / "project"
    root.mkdir()
    CK.stoptime_begin(tmp_path / "worklist.md", "deadbeef", root)
    REG.start("setup")
    CK.stoptime_flush()
    assert [(r["rc"], r["lead_key"]) for r in _chain_rows(root)] == [(0, None)]


# ---- the hand-resolution order and the young dirt advice, through worktree_check ----


def _drive(monkeypatch, tmp_path, common, rows):
    """`wl_checks.worktree_check` over `rows` with the real queue under `common`; returns `(blocks, notes)`."""
    repo = tmp_path / "repo"
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    rows = [dict(r, path="/x/%s" % r["id"], dirty=0, classes=[], finished_at=0) for r in rows]
    got = {"unlanded": rows, "held": [], "cache": {}, "orphans": [], "armed": []}
    monkeypatch.setattr(CK.C, "project_start", lambda _event: str(repo))
    monkeypatch.setattr(CK.C, "project_root", lambda _start: str(repo))
    monkeypatch.setattr(CK, "vm_check_running", lambda: False)
    monkeypatch.setattr(CK, "release_local_running", lambda _root: False)
    monkeypatch.setattr(CK, "drill_running", lambda _root: False)
    monkeypatch.setattr(CK, "staged_index_paths", lambda _root: [])
    monkeypatch.setattr(CK, "dirty_overlap", lambda _root, _rows: [])
    monkeypatch.setattr(CK, "green_receipt_on_unpushed_head", lambda _root: False)
    monkeypatch.setattr(WT, "survey", lambda *_a, **_k: got)
    monkeypatch.setattr(WT, "report_lines", lambda _got: "")
    monkeypatch.setattr(
        LQ,
        "_land_queue",
        lambda: types.SimpleNamespace(
            common_dir=lambda _r: common,
            queued_ids=land_queue.queued_ids,
            set_aside_ids=land_queue.set_aside_ids,
            deferred_leases=land_queue.deferred_leases,
            DIRT_RE=land_queue.DIRT_RE,
            STAGED_RE=land_queue.STAGED_RE,
            dirt_paths=land_queue.dirt_paths,
            AREA_HOLD_RE=land_queue.AREA_HOLD_RE,
            queued_repairs=land_queue.queued_repairs,
            open_areas=land_queue.open_areas,
            fold=land_queue.fold,
            _drainer_alive=lambda _c: False,
        ),
    )
    notes: list[str] = []
    monkeypatch.setattr(
        CK, "outq_add", lambda _w, _s, _d, _key, text, *_a, **_k: notes.append(text)
    )
    blocks: list = []
    CK.worktree_check(
        {},
        "abcd1234-session",
        {},
        types.SimpleNamespace(items=[]),
        [],
        {"cwd": str(repo)},
        lambda *a, **_k: blocks.append(a),
        armed={},
    )
    return blocks, notes


def test_a_lease_needing_a_hand_resolution_gets_the_resolve_order_not_the_queue_order(
    monkeypatch, tmp_path, common
):
    """RED before 4.5: the lease the refresh left in a conflict was one more unlanded row, so the stop ordered `land --queue` for it, which defers it again; the resolve order was never shown."""
    lqt._deferred_for(common, "R-1", lqt.HAND)
    blocks, _notes = _drive(monkeypatch, tmp_path, common, [lqt._row("R-1")])
    hand = [b for b in blocks if "LAND QUEUE NEEDS A HAND RESOLUTION" in b[2]]
    assert len(hand) == 1, blocks
    assert hand[0][0] == "worktree-unlanded"
    assert "./run.sh worktree refresh R-1 --resolve" in hand[0][2]
    assert not [b for b in blocks if "UNLANDED LEASE:" in b[2]], "no queue order for it"


def test_control_a_plain_pick_conflict_still_gets_the_queue_order(monkeypatch, tmp_path, common):
    lqt._deferred_for(common, "X-1", "a.py; its picks are taken back")
    blocks, _notes = _drive(monkeypatch, tmp_path, common, [lqt._row("X-1")])
    assert len([b for b in blocks if "UNLANDED LEASE:" in b[2]]) == 1, blocks
    assert not [b for b in blocks if "HAND RESOLUTION" in b[2]]


def test_a_young_dirt_hold_is_named_as_advice_and_blocks_nothing(monkeypatch, tmp_path, common):
    """RED before 4.5: part 1 made `check_dirt` return no young hold, and nothing called `check_dirt_advice`, so a 5-minute hold was not named at all."""
    lqt._deferred_for(common, "D-1", lqt.DIRT)
    monkeypatch.setattr(LQ, "_utcnow", lambda: lqt._after(common, "D-1", 5))
    blocks, notes = _drive(monkeypatch, tmp_path, common, [lqt._row("D-1")])
    assert not [b for b in blocks if "LAND QUEUE SET ASIDE" in b[2]], blocks
    advice = [n for n in notes if "held by uncommitted work" in n]
    assert len(advice) == 1, notes
    assert "oldest held 5 min" in advice[0]
    assert "blocks the stop at 30 min" in advice[0]


def test_control_an_old_dirt_hold_blocks_and_gives_no_advice(monkeypatch, tmp_path, common):
    lqt._deferred_for(common, "D-1", lqt.DIRT)
    monkeypatch.setattr(LQ, "_utcnow", lambda: lqt._after(common, "D-1", 31))
    blocks, notes = _drive(monkeypatch, tmp_path, common, [lqt._row("D-1")])
    assert len([b for b in blocks if "LAND QUEUE SET ASIDE" in b[2]]) == 1, blocks
    assert not [n for n in notes if "held by uncommitted work" in n], notes


# ---- dirt_lines wording ----


def test_a_hold_with_an_unreadable_stamp_is_not_called_over_the_limit():
    """RED before 4.5: `dirt_split` blocks on a hold whose stamp cannot be read, and the line said "oldest held an unknown time, over the 30 min limit"."""
    text = LQ.dirt_lines([LQ.DirtHold("D-1", ["a.py"], "")], "deadbeef")
    assert "oldest held an unknown time" in text
    assert "over the 30 min limit" not in text
    assert "1 hold(s) with no readable deferral stamp" in text


def test_control_a_hold_past_the_limit_still_says_over_the_limit(common):
    lqt._deferred_for(common, "D-1", lqt.DIRT)
    now = lqt._after(common, "D-1", 31)
    found = LQ.check_dirt({"unlanded": [lqt._row("D-1")]}, common, now=now)
    text = LQ.dirt_lines(found, "deadbeef", now=now)
    assert "oldest held 31 min, over the 30 min limit" in text
    assert "no readable deferral stamp" not in text
