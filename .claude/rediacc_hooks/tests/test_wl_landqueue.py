"""The Stop hook names a lease with unlanded commits that the land queue dropped: neither queued, deferred-listed nor held (worklist #ae2c208c)."""

from __future__ import annotations

import datetime
import json
import pathlib
import shutil
import subprocess
import types
from typing import Any

import pytest

from rediacc_hooks.tests import wlfix

LQ = wlfix.import_wl("wl_landqueue")
CK = wlfix.import_wl("wl_checks")
WT = wlfix.import_wl("wl_worktrees")
land_queue = LQ._land_queue()


def _row(lease_id, commits=True, hold=None):
    return {"id": lease_id, "commits": {".": ["a" * 40]} if commits else {}, "hold": hold}


@pytest.fixture
def common(tmp_path, monkeypatch):
    """A git common dir under tmp; the caller's tree is a main checkout (its `.git` a directory), so `land_queue.queue_root` answers the same in the main checkout and in a lease."""
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(land_queue.paths, "repo_root", lambda: checkout)
    path = tmp_path / "git-common"
    (path / land_queue.RECORD_DIR).mkdir(parents=True)
    for lease_id in ("Q-1", "D-1", "X-1", "H-1", "P-1", "A-1", "R-1"):
        (path / land_queue.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")
    return path


def _deferred(common, lease_id):
    land_queue.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)

    def run(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("deferred: lease %s: a.py; its picks are taken back\n" % lease_id)
        return 1

    land_queue.drain(common, run_batch=run, run_then=lambda *_a: 0)


def test_only_the_dropped_lease_is_named(common):
    _deferred(common, "D-1")
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    got = {
        "unlanded": [_row("Q-1"), _row("D-1"), _row("X-1"), _row("E-1", commits=False)],
        "parked": [{"id": "P-1"}],
        "armed": [dict(_row("A-1"))],
    }
    assert LQ.check(got, common) == ["X-1"]
    text = LQ.lines(LQ.check(got, common), "deadbeef")
    assert "LAND QUEUE DROPPED 1 lease(s)" in text
    assert "./run.sh worktree land --queue X-1 --me deadbeef" in text


def test_queued_and_held_leases_are_not_named(common):
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    rows = [_row("Q-1"), _row("H-1", hold={"reason": "waits", "note": ""})]
    queued, deferred = LQ.queue_view(common)
    assert LQ.dropped(rows, queued, deferred) == []
    assert LQ.dropped(rows, queued, deferred, held=["Q-1"]) == []


def test_a_lease_listing_row_reads_its_unlanded_map():
    rows = [{"id": "X-1", "unlanded": {".": ["b" * 40]}, "hold": None}]
    assert LQ.dropped(rows, set(), {}) == ["X-1"]
    assert LQ.lines([], "deadbeef") == ""


def test_a_lease_named_deferred_by_its_batch_is_not_dropped_until_it_lands(common):
    _deferred(common, "D-1")
    assert LQ.check({"unlanded": [_row("D-1")]}, common) == []
    (common / land_queue.RECORD_DIR / "D-1.json").unlink()
    # Record gone but commits still unlanded: the listing no longer covers it, so the hook names it.
    assert LQ.check({"unlanded": [_row("D-1")]}, common) == ["D-1"]


def test_main_exits_1_naming_a_dropped_lease(common, monkeypatch, tmp_path, capsys):
    """Review 0b54773b.4: the command form's exit codes, 1 for a dropped lease."""
    monkeypatch.setattr(LQ, "_common_dir", lambda: common)
    listing = tmp_path / "leases.json"
    listing.write_text('[{"id": "X-1", "commits": {".": ["%s"]}}]' % ("a" * 40), encoding="utf-8")
    assert LQ.main(["wl_landqueue.py", str(listing)]) == 1
    assert "X-1" in capsys.readouterr().out


def test_control_main_exits_0_when_every_lease_is_queued(common, monkeypatch, tmp_path, capsys):
    monkeypatch.setattr(LQ, "_common_dir", lambda: common)
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    listing = tmp_path / "leases.json"
    listing.write_text('[{"id": "Q-1", "commits": {".": ["%s"]}}]' % ("a" * 40), encoding="utf-8")
    assert LQ.main(["wl_landqueue.py", str(listing)]) == 0
    assert "every unlanded lease is queued" in capsys.readouterr().out


def test_main_exits_2_on_a_bad_call(tmp_path, capsys):
    assert LQ.main(["wl_landqueue.py"]) == 2
    assert "usage:" in capsys.readouterr().err
    listing = tmp_path / "leases.json"
    listing.write_text("{}", encoding="utf-8")
    assert LQ.main(["wl_landqueue.py", str(listing)]) == 2
    assert "not a JSON list" in capsys.readouterr().err


def test_check_at_stands_down_outside_a_git_repo(tmp_path):
    """A project root that is not a git repo has no lease to drop: no raise, nothing named."""
    got = {"unlanded": [_row("Z-1")]}
    assert LQ.check_at(got, tmp_path) == []


def test_check_at_reads_the_common_dir_through_git_run(common, monkeypatch, tmp_path):
    """check_at asks the owned `wl_core.git_run` for the common dir; the direct `land_queue.common_dir` path would raise here."""
    calls = []

    def planted(root, args, **_kw):
        calls.append((root, list(args)))
        return 0, (str(common) + "\n").encode()

    def direct(_root):
        raise AssertionError("check_at must not use land_queue.common_dir")

    monkeypatch.setattr(LQ.wl_core, "git_run", planted)
    monkeypatch.setattr(land_queue, "common_dir", direct)
    got = {"unlanded": [_row("Z-1")]}
    assert LQ.check_at(got, tmp_path) == LQ.check(got, common) == ["Z-1"]
    assert calls == [(tmp_path, ["rev-parse", "--path-format=absolute", "--git-common-dir"])]


def test_check_at_names_a_git_that_cannot_run(monkeypatch, tmp_path, capsys):
    """git_run answering None stands the check down and names the failure on stderr."""
    monkeypatch.setattr(LQ.wl_core, "git_run", lambda *_a, **_k: None)
    assert LQ.check_at({"unlanded": [_row("Z-1")]}, tmp_path) == []
    assert "git could not run" in capsys.readouterr().err


def _deferred_for(common, lease_id, reason):
    """A lease the batch deferred with `reason`, through the real queue and drainer."""
    land_queue.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)

    def run(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("deferred: lease %s: %s\n" % (lease_id, reason))
        return 1

    land_queue.drain(common, run_batch=run, run_then=lambda *_a: 0)


def _after(common, lease_id, minutes):
    """The instant `minutes` after the deferral of `lease_id` was recorded, as the queue stamped it."""
    at = land_queue.deferred_leases(common)[lease_id]["at"]
    return datetime.datetime.strptime(at, "%Y-%m-%dT%H:%M:%SZ").replace(
        tzinfo=datetime.UTC
    ) + datetime.timedelta(minutes=minutes)


DIRT = (
    "%s (agent/plans/QUEUE.md CLAUDE.md); nothing of it was picked"
    % land_queue.land_preflight.DIRT_REASON
)
AREA = "touches the open area renet (gate(s) check:renet-x) and waits for that area's repair batch"


def _hold_open(common, area="renet"):
    """The green marker holds `area` open, as a batch's red limit leaves it."""
    (common / "rediacc-land-green.json").write_text(
        json.dumps({"sha": "a", "known": {}, "open_delta": {"check:renet-x": area}}),
        encoding="utf-8",
    )


def test_a_lease_deferred_for_uncommitted_work_is_named_with_its_paths_and_the_command(common):
    """Worklist #b3428729: lease d778be9d-847 sat deferred about 2 hours on a regenerated agent/plans/QUEUE.md and nothing told the lead."""
    _deferred_for(common, "D-1", DIRT)
    found = LQ.check_dirt({"unlanded": [_row("D-1")]}, common, now=_after(common, "D-1", 31))
    assert [tuple(hold) for hold in found] == [("D-1", ["agent/plans/QUEUE.md", "CLAUDE.md"])]
    text = LQ.dirt_lines(found, "deadbeef", now=_after(common, "D-1", 31))
    assert "D-1: agent/plans/QUEUE.md, CLAUDE.md" in text
    assert "./run.sh worktree land --queue D-1 --me deadbeef" in text


def test_a_dirt_deferral_carrying_stop_line_prose_names_only_its_path(common):
    """#d32b3f67: lease d778be9d-1169's deferral (2026-12-09T17:13:14Z, entry 1106) carried the overlap line's prose words beside its one path, and the alarm named them all as dirty paths."""
    real = (
        "%s (.ci/config/cloud-inventory.json and between checkout dirty overlap picks: planned the); nothing of it was picked"
        % land_queue.land_preflight.DIRT_REASON
    )
    _deferred_for(common, "D-1", real)
    found = LQ.check_dirt({"unlanded": [_row("D-1")]}, common, now=_after(common, "D-1", 31))
    assert [tuple(hold) for hold in found] == [("D-1", [".ci/config/cloud-inventory.json"])]
    text = LQ.dirt_lines(found, "deadbeef", now=_after(common, "D-1", 31))
    assert "D-1: .ci/config/cloud-inventory.json\n" in text


def test_control_a_dirt_deferral_with_two_real_paths_names_both(common):
    """Control: the generator-input and submodule lines' prose goes too, and two real paths stay, in order."""
    real = (
        "%s (scripts/gen/a.ts dirty generator input: private/renet submodule checkout:); nothing of it was picked"
        % land_queue.land_preflight.DIRT_REASON
    )
    _deferred_for(common, "D-1", real)
    found = LQ.check_dirt({"unlanded": [_row("D-1")]}, common, now=_after(common, "D-1", 31))
    assert [tuple(hold) for hold in found] == [("D-1", ["scripts/gen/a.ts", "private/renet"])]


def test_control_a_lease_deferred_for_an_open_area_or_with_no_commits_stays_silent(common):
    _deferred_for(common, "D-1", AREA)
    _deferred_for(common, "X-1", DIRT)
    assert LQ.check_dirt({"unlanded": [_row("D-1")]}, common) == []
    assert LQ.check_dirt({"unlanded": [_row("X-1", commits=False)]}, common) == []
    assert LQ.check_dirt({"unlanded": [_row("H-1")]}, common) == []
    assert LQ.dirt_lines([], "deadbeef") == ""


def _drive_stop(
    monkeypatch,
    tmp_path,
    common,
    rows,
    needle="LAND QUEUE SET ASIDE",
    alive=True,
    repo=None,
    items=(),
):
    """`wl_checks.worktree_check` over `rows` with the real queue under `common` (in `repo`, a fresh git checkout by default); returns the blocked checks whose text carries `needle`."""
    if repo is None:
        repo = tmp_path / "repo"
        subprocess.run(["git", "init", "-q", str(repo)], check=True)
    rows = [dict(r, path="/x/%s" % r["id"], dirty=0, classes=[], finished_at=0) for r in rows]
    got = {"unlanded": rows, "held": [], "cache": {}, "orphans": [], "armed": []}
    _drive_stop.__dict__["last"] = got
    monkeypatch.setattr(CK.C, "project_start", lambda _event: str(repo))
    monkeypatch.setattr(CK.C, "project_root", lambda _start: str(repo))
    for name in ("vm_check_running",):
        monkeypatch.setattr(CK, name, lambda: False)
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
            lease_repair_trailers=land_queue.lease_repair_trailers,
            open_areas=land_queue.open_areas,
            fold=land_queue.fold,
            _drainer_alive=lambda _c: alive,
            staged_dirs=land_queue.staged_dirs,
            worktree_land_run=land_queue.worktree_land_run,
            _stage_streaks=land_queue._stage_streaks,
            STAGE_REQUEUE_CAP=land_queue.STAGE_REQUEUE_CAP,
        ),
    )
    monkeypatch.setattr(CK, "outq_add", lambda *_a, **_k: None)
    blocked = []
    CK.worktree_check(
        {},
        "abcd1234-session",
        {},
        types.SimpleNamespace(items=list(items)),
        [],
        {"cwd": str(repo)},
        lambda *a, **_k: blocked.append(a),
        armed={},
    )
    return [b for b in blocked if needle in b[2]]


def test_the_stop_blocks_on_a_lease_set_aside_for_dirt(monkeypatch, tmp_path, common):
    _deferred_for(common, "D-1", DIRT)
    monkeypatch.setattr(LQ, "_utcnow", lambda: _after(common, "D-1", 31))
    got = _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")])
    assert len(got) == 1
    assert got[0][0] == "worktree-unlanded"
    assert "agent/plans/QUEUE.md" in got[0][2]


def test_control_the_stop_stays_silent_on_a_lease_deferred_for_an_open_area(
    monkeypatch, tmp_path, common
):
    _deferred_for(common, "D-1", AREA)
    assert _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")]) == []


def test_a_stop_with_no_unlanded_lease_asks_no_common_dir_and_notes_nothing(monkeypatch, tmp_path):
    """09ff7a7fe6 resolved the git common dir with `land_queue.common_dir`, which raises outside a git repo, before knowing whether any lease needed it: every stop in a tree whose `.git` does not resolve (the hook fixture's plain directory) queued a `worktree-orphan` advisory "the uncommitted-work deferral check raised RuntimeError", one block line more than the outstanding checks (test_wl_core_blocking.py::test_09). With no unlanded row there is nothing to read the queue for."""
    root = tmp_path / "notgit"
    (root / ".git").mkdir(parents=True)
    got: dict[str, Any] = {"unlanded": [], "held": [], "cache": {}, "orphans": [], "armed": []}
    monkeypatch.setattr(CK.C, "project_start", lambda _event: str(root))
    monkeypatch.setattr(CK.C, "project_root", lambda _start: str(root))
    monkeypatch.setattr(WT, "survey", lambda *_a, **_k: got)
    monkeypatch.setattr(WT, "report_lines", lambda _got: "")
    notes = []
    monkeypatch.setattr(CK, "outq_add", lambda _w, _s, _d, _key, text, *_a: notes.append(text))
    CK.worktree_check(
        {},
        "abcd1234-session",
        {},
        types.SimpleNamespace(items=[]),
        [],
        {"cwd": str(root)},
        lambda *_a, **_k: None,
        armed={},
    )
    assert not [n for n in notes if "deferral check raised" in n], notes


def _unlanded_blocks(monkeypatch, tmp_path, common, rows, alive=True):
    """The `UNLANDED LEASE` blocks of one stop; the batch landing is due at once (no live writer)."""
    return _drive_stop(monkeypatch, tmp_path, common, rows, needle="UNLANDED LEASE:", alive=alive)


def test_a_lease_queued_with_a_live_drainer_orders_no_batch_landing(monkeypatch, tmp_path, common):
    """2026-12-08: the hook ordered `land --batch-all` for leases already queued behind a running drainer, which collides with it."""
    _deferred_for(common, "H-1", "is held for #505d7fac: do not land -- superseded")
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    assert _unlanded_blocks(monkeypatch, tmp_path, common, [_row("Q-1"), _row("H-1")]) == []


def test_control_an_unqueued_finished_lease_still_orders_the_landing(monkeypatch, tmp_path, common):
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    got = _unlanded_blocks(monkeypatch, tmp_path, common, [_row("Q-1"), _row("X-1")])
    assert len(got) == 1
    assert "X-1 (" in got[0][2]
    assert "Q-1 (" not in got[0][2]


def test_control_a_queued_lease_with_a_dead_drainer_still_orders_the_landing(
    monkeypatch, tmp_path, common
):
    land_queue.enqueue(common, ["Q-1"], "me", None, spawn=lambda _c: None)
    assert len(_unlanded_blocks(monkeypatch, tmp_path, common, [_row("Q-1")], alive=False)) == 1


def test_a_lease_held_never_land_in_the_queue_orders_no_landing(monkeypatch, tmp_path, common):
    _deferred_for(common, "H-1", "is held for #505d7fac: do not land -- superseded")
    assert _unlanded_blocks(monkeypatch, tmp_path, common, [_row("H-1")]) == []


def test_control_a_lease_deferred_for_a_pick_conflict_still_orders_the_landing(
    monkeypatch, tmp_path, common
):
    _deferred_for(common, "D-1", "a.py; its picks are taken back")
    assert len(_unlanded_blocks(monkeypatch, tmp_path, common, [_row("D-1")])) == 1


def test_a_lease_needing_a_hand_resolution_orders_no_landing(monkeypatch, tmp_path, common):
    """Its refresh met a rebase conflict, which queueing it again cannot settle: it gets the `refresh --resolve` order instead (test_wl_part4_wiring.py)."""
    _deferred_for(common, "D-1", "needs-hand-resolution: a.py")
    assert _unlanded_blocks(monkeypatch, tmp_path, common, [_row("D-1")]) == []


def test_the_report_says_in_one_line_that_the_queue_attends_to_the_leases():
    got = {
        "orphans": [],
        "peers": [],
        "doubts": [],
        "unknown": [],
        "queued": [dict(_row("Q-1"), why="queued, the drainer is running")],
    }
    assert "land queue attends to 1 finished lease(s)" in WT.report_lines(got)
    assert "Q-1 (queued, the drainer is running)" in WT.report_lines(got)


def _open(common, *areas):
    """A green marker under `common` holding each of `areas` open, one gate each."""
    (common / land_queue.worktree_land_run.GREEN_MARKER).write_text(
        json.dumps({"sha": "", "known": {}, "open_delta": {"check:g-%s" % a: a for a in areas}}),
        encoding="utf-8",
    )


def test_a_lease_deferred_behind_an_area_still_fires_naming_the_area_and_repair(
    monkeypatch, tmp_path, common
):
    _open(common, "renet")
    _deferred_for(common, "D-1", AREA)
    _hold_open(common)
    got = _drive_stop(
        monkeypatch, tmp_path, common, [_row("D-1")], needle="deferred behind an open area"
    )
    assert len(got) == 1
    assert (
        "waits on area renet (gate check:renet-x): fix that gate directly in the main checkout"
        in got[0][2]
    )
    assert "land --queue D-1 --me abcd1234 --repair renet" in got[0][2]
    assert "--batch-all" not in got[0][2]
    assert _unlanded_blocks(monkeypatch, tmp_path, common, [_row("D-1")]) == []


def test_an_unreadable_land_queue_is_reported_not_returned_as_empty(monkeypatch, capsys, tmp_path):
    """land_waiting_at falls back to None when the queue cannot be read, and says why on stderr (the bare `except Exception: return None` it replaced hid every fault as an empty answer)."""

    def broken(_common):
        raise OSError("event log unreadable")

    monkeypatch.setattr(LQ.wl_core, "git_run", lambda *_a, **_k: (0, str(tmp_path).encode()))
    monkeypatch.setattr(LQ, "land_waiting", broken)
    assert LQ.land_waiting_at(tmp_path) is None
    err = capsys.readouterr().err
    assert "cannot be read" in err
    assert "OSError" in err
    assert "event log unreadable" in err


def test_a_programming_fault_in_the_land_queue_reader_propagates(monkeypatch, tmp_path):
    """Control: only read errors fall back; a fault such as a TypeError surfaces instead of reading as an empty queue."""

    def faulty(_common):
        raise TypeError("bad record shape")

    monkeypatch.setattr(LQ.wl_core, "git_run", lambda *_a, **_k: (0, str(tmp_path).encode()))
    monkeypatch.setattr(LQ, "land_waiting", faulty)
    with pytest.raises(TypeError):
        LQ.land_waiting_at(tmp_path)


def test_a_lease_behind_an_area_with_a_pending_repair_entry_orders_no_second_repair(
    monkeypatch, tmp_path, common
):
    """Worklist #e56c7d4e: the stop ordered `land --queue d778be9d-1142 --repair family:ci-i18n` while `land --queue --status` already listed `1000 pending d778be9d-1155 (d778be9d) repairs family:ci-i18n`."""
    _open(common, "renet")
    _deferred_for(common, "D-1", AREA)
    n = land_queue.enqueue(common, ["R-1"], "me", None, spawn=lambda _c: None, repair="renet")
    stop = (monkeypatch, tmp_path, common, [_row("D-1")])
    assert _drive_stop(*stop, needle="deferred behind an open area") == []
    assert _unlanded_blocks(*stop) == []
    why = LQ.covered([_row("D-1")], common)["D-1"]
    assert "repair entry %d" % n in why
    assert "R-1" in why


def test_a_lease_behind_an_area_with_a_running_repair_entry_orders_no_second_repair(
    monkeypatch, tmp_path, common
):
    _open(common, "renet")
    _deferred_for(common, "D-1", AREA)
    n = land_queue.enqueue(common, ["R-1"], "me", None, spawn=lambda _c: None, repair="renet")
    land_queue._append(common, {"event": "start", "n": n})
    assert _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")], needle="deferred behind") == []


def test_control_a_repair_entry_for_another_area_still_orders_the_repair(
    monkeypatch, tmp_path, common
):
    _open(common, "renet", "other")
    _deferred_for(common, "D-1", AREA)
    land_queue.enqueue(common, ["R-1"], "me", None, spawn=lambda _c: None, repair="other")
    got = _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")], needle="deferred behind")
    assert len(got) == 1
    assert "--repair renet" in got[0][2]


def test_control_a_finished_repair_entry_no_longer_stands_the_check_down(
    monkeypatch, tmp_path, common
):
    _open(common, "renet")
    _deferred_for(common, "D-1", AREA)
    n = land_queue.enqueue(common, ["R-1"], "me", None, spawn=lambda _c: None, repair="renet")
    land_queue._append(common, {"event": "batch", "n": n, "rc": 1})
    land_queue._append(common, {"event": "done", "n": n, "rc": 1})
    assert (
        len(_drive_stop(monkeypatch, tmp_path, common, [_row("D-1")], needle="deferred behind"))
        == 1
    )


def test_a_lease_deferred_on_an_area_since_closed_orders_no_repair_of_it(
    monkeypatch, tmp_path, common
):
    """Worklist #e56c7d4e: a `--repair` of an area the marker no longer holds open is refused by the enqueue, so the stop never orders one; the drainer queues such a lease again itself."""
    _open(common, "other")
    _deferred_for(common, "D-1", AREA)
    assert _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")], needle="deferred behind") == []
    assert "renet" in LQ.covered([_row("D-1")], common)["D-1"]


# ---- uncommitted work that holds a lease: a block past DIRT_HOLD_SECONDS, advice before it (fable brief 1, hole 2)


def test_a_dirty_path_holding_a_lease_31_minutes_blocks_with_the_count_and_the_oldest_age(
    monkeypatch, tmp_path, common
):
    """69 "stop: dirty" lines and 11 leases waiting a median 24.9 h: the hold was named but its age never was, so nothing said how long a dirty path had kept a lease out."""
    _deferred_for(common, "D-1", DIRT)
    now = _after(common, "D-1", 31)
    found = LQ.check_dirt({"unlanded": [_row("D-1")]}, common, now=now)
    assert [lease_id for lease_id, _paths in found] == ["D-1"]
    text = LQ.dirt_lines(found, "deadbeef", now=now)
    assert "1 lease(s) held" in text
    assert "oldest held 31 min" in text
    monkeypatch.setattr(LQ, "_utcnow", lambda: now)
    assert len(_drive_stop(monkeypatch, tmp_path, common, [_row("D-1")])) == 1


def test_control_a_dirty_path_holding_a_lease_5_minutes_advises_and_does_not_block(
    monkeypatch, tmp_path, common
):
    _deferred_for(common, "D-1", DIRT)
    now = _after(common, "D-1", 5)
    assert LQ.check_dirt({"unlanded": [_row("D-1")]}, common, now=now) == []
    young = LQ.check_dirt_advice({"unlanded": [_row("D-1")]}, common, now=now)
    assert [lease_id for lease_id, _paths in young] == ["D-1"]
    text = LQ.dirt_advice_lines(young, "deadbeef", now=now)
    assert "D-1: agent/plans/QUEUE.md, CLAUDE.md" in text
    assert "oldest held 5 min" in text
    assert "blocks the stop at 30 min" in text
    monkeypatch.setattr(LQ, "_utcnow", lambda: now)
    assert _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")]) == []


def test_one_old_dirt_hold_blocks_naming_every_lease_the_dirt_holds(common):
    _deferred_for(common, "D-1", DIRT)
    _deferred_for(common, "X-1", DIRT)
    now = _after(common, "X-1", 31)
    found = LQ.check_dirt({"unlanded": [_row("D-1"), _row("X-1")]}, common, now=now)
    assert sorted(lease_id for lease_id, _paths in found) == ["D-1", "X-1"]
    assert LQ.check_dirt_advice({"unlanded": [_row("D-1"), _row("X-1")]}, common, now=now) == []
    assert "2 lease(s) held" in LQ.dirt_lines(found, "deadbeef", now=now)


# ---- a pick conflict the refresh could not settle: one order line for a writer (fable brief 1, hole 4)

HAND = "needs-hand-resolution: a.py b/c.py; %s" % land_queue._hand_tail("R-1")


def test_a_needs_hand_resolution_deferral_yields_exactly_one_order_line(common):
    """25 leases deferred `needs-hand-resolution:`, median 22.9 h, none with a writer: the reason named the command, and no stop carried it to the lead."""
    _deferred_for(common, "R-1", HAND)
    found = LQ.check_hand({"unlanded": [_row("R-1")]}, common)
    assert found == [("R-1", ["a.py", "b/c.py"])]
    text = LQ.hand_lines(found, "deadbeef")
    orders = [ln for ln in text.splitlines() if "worktree refresh" in ln]
    assert len(orders) == 1
    assert "R-1" in orders[0]
    assert "a.py, b/c.py" in orders[0]
    assert "./run.sh worktree refresh R-1 --resolve" in orders[0]
    assert "writer" in orders[0]


def test_control_a_dirt_or_pick_conflict_deferral_or_no_commits_yields_no_hand_order(common):
    _deferred_for(common, "D-1", DIRT)
    _deferred_for(common, "X-1", "a.py; its picks are taken back")
    _deferred_for(common, "R-1", HAND)
    got = {"unlanded": [_row("D-1"), _row("X-1"), _row("R-1", commits=False)]}
    assert LQ.check_hand(got, common) == []
    assert LQ.hand_lines([], "deadbeef") == ""


# ---- worklist a43284ad: a lease deferred for staged changes blocks the stop with the staged paths ----


def _live_root():
    return pathlib.Path(__file__).resolve().parents[3]


def _staged_repo(tmp_path, *names):
    """A git checkout holding the live record policy and artifact registry, with `names` staged the way `worklist.py --plan-tick --write` leaves plan records."""
    repo = tmp_path / "repo"
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    for rel in (".ci/policy/record-paths.json", ".ci/config/generated-artifacts.json"):
        (repo / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(_live_root() / rel, repo / rel)
    for name in names:
        (repo / name).parent.mkdir(parents=True, exist_ok=True)
        (repo / name).write_text("ticked\n", encoding="utf-8")
        subprocess.run(["git", "-C", str(repo), "add", "--", name], check=True)
    return repo


def _refused_for_stage(common, lease_id, repo):
    land_queue.enqueue(common, [lease_id], "me", None, spawn=lambda _c: None)

    def run(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("refused: staged changes in %s\n" % repo)
        return 1

    land_queue.drain(common, run_batch=run, run_then=lambda *_a: 0, stage_linger=0)


def test_a43284ad_the_stop_blocks_on_a_lease_deferred_for_staged_records(
    monkeypatch, tmp_path, common
):
    repo = _staged_repo(tmp_path, "agent/plans/QUEUE.md", "agent/plans/PLAN-x.md")
    _refused_for_stage(common, "D-1", repo)
    got = _drive_stop(
        monkeypatch, tmp_path, common, [_row("D-1")], repo=repo, needle="LAND QUEUE DEFERRED"
    )
    assert len(got) == 1
    assert got[0][0] == "worktree-unlanded"
    text = got[0][2]
    assert "D-1" in text
    assert "agent/plans/QUEUE.md" in text
    assert "agent/plans/PLAN-x.md" in text
    assert "staged by: a record verb" in text
    assert "git -C %s commit -F <msg> -- " % repo in text
    assert "npm run check:ci-plan-record -- --rendered-only --update" in text


def test_a43284ad_control_a_staged_non_record_path_names_an_unknown_stager(
    monkeypatch, tmp_path, common
):
    repo = _staged_repo(tmp_path, "agent/plans/PLAN-x.md", "src/code.py")
    _refused_for_stage(common, "D-1", repo)
    got = _drive_stop(
        monkeypatch, tmp_path, common, [_row("D-1")], repo=repo, needle="LAND QUEUE DEFERRED"
    )
    assert len(got) == 1
    assert "staged by: unknown" in got[0][2]
    assert "check:ci-plan-record" not in got[0][2]


def _cleared_stage(tmp_path, common):
    repo = _staged_repo(tmp_path, "agent/plans/PLAN-x.md")
    _refused_for_stage(common, "D-1", repo)
    subprocess.run(
        ["git", "-C", str(repo), "rm", "-q", "--cached", "agent/plans/PLAN-x.md"], check=True
    )
    return repo


def test_a43284ad_control_a_stage_already_cleared_with_a_live_drainer_raises_nothing(
    monkeypatch, tmp_path, common
):
    repo = _cleared_stage(tmp_path, common)
    assert (
        _drive_stop(
            monkeypatch, tmp_path, common, [_row("D-1")], repo=repo, needle="LAND QUEUE DEFERRED"
        )
        == []
    )


def test_6a70ec75_a_cleared_stage_with_no_drainer_names_itself_and_the_queue_command(
    monkeypatch, tmp_path, common
):
    """Review 6a70ec75.1: the stage was committed after the drainer left, so nothing queues the deferred lease again; the stop used to go silent."""
    repo = _cleared_stage(tmp_path, common)
    got = _drive_stop(
        monkeypatch,
        tmp_path,
        common,
        [_row("D-1")],
        repo=repo,
        needle="LAND QUEUE DEFERRED",
        alive=False,
    )
    assert len(got) == 1
    assert got[0][0] == "worktree-unlanded"
    text = got[0][2]
    assert (
        "stage is now empty, and nothing queues them again: D-1 (no land-queue drainer runs)"
        in text
    )
    assert "./run.sh worktree land --queue D-1 --me abcd1234" in text


def test_6a70ec75_a_cleared_stage_whose_requeues_are_spent_names_the_cap(
    monkeypatch, tmp_path, common
):
    repo = _cleared_stage(tmp_path, common)
    cap = land_queue.STAGE_REQUEUE_CAP
    monkeypatch.setattr(land_queue, "_stage_streaks", lambda _c: {"D-1": cap})
    got = _drive_stop(
        monkeypatch, tmp_path, common, [_row("D-1")], repo=repo, needle="LAND QUEUE DEFERRED"
    )
    assert len(got) == 1
    assert "stage requeues in a row are spent for D-1" in got[0][2]


def test_6a70ec75_an_unreadable_drainer_state_names_itself(monkeypatch):
    def broken():
        raise ImportError("no loadable hop")

    monkeypatch.setattr(LQ, "_land_queue", broken)
    assert LQ._requeue_blocker(["D-1"], "/x").startswith(
        "the drainer state cannot be read (ImportError: no loadable hop)"
    )


def test_6a70ec75_a_standing_stage_says_who_requeues_once_it_clears(monkeypatch, tmp_path, common):
    """Review 6a70ec75.2: the note promised a requeue by itself even with no drainer running."""
    repo = _staged_repo(tmp_path, "agent/plans/PLAN-x.md")
    _refused_for_stage(common, "D-1", repo)
    dead = _drive_stop(
        monkeypatch,
        tmp_path,
        common,
        [_row("D-1")],
        repo=repo,
        needle="LAND QUEUE DEFERRED",
        alive=False,
    )
    assert "nothing queues them again by itself (no land-queue drainer runs)" in dead[0][2]
    live = _drive_stop(
        monkeypatch, tmp_path, common, [_row("D-1")], repo=repo, needle="LAND QUEUE DEFERRED"
    )
    assert "the running drainer queues them again by itself" in live[0][2]


def test_6a70ec75_a_staged_path_with_a_space_is_quoted_in_the_commit_command(tmp_path):
    """Review 6a70ec75.4: the ready command split a path holding a space into two pathspecs."""
    repo = _staged_repo(tmp_path, "agent/plans/PLAN x.md")
    text = LQ.staged_report(
        [("D-1", [str(repo)])], str(repo), "me", lambda *_a: True, lambda *_a: ""
    )
    assert "-- 'agent/plans/PLAN x.md'" in text


HAND_LOG = (
    "step picks Q-1 rc=0 1s\n"
    "deferred: lease D-1 touches the open area renet (gate(s) check:renet-x) and waits for that area's repair batch (no repair item recorded)\n"
    "batch: 1 lease(s) landed, 1 deferred (D-1)\n"
)


def test_a_batch_started_by_hand_that_deferred_a_lease_on_an_open_area_orders_no_second_batch(
    monkeypatch, tmp_path, common
):
    """2026-12-09 (worklist #3804ab34): `land --batch-all` deferred leases 532, 849 and 994 on open areas, and the stop ordered the same batch again because only a queue entry's batch left a record."""
    assert land_queue.record_batch_deferrals(common, HAND_LOG) == ["D-1"]
    _hold_open(common)
    assert _unlanded_blocks(monkeypatch, tmp_path, common, [_row("D-1")]) == []
    got = _drive_stop(
        monkeypatch, tmp_path, common, [_row("D-1")], needle="deferred behind an open area"
    )
    assert len(got) == 1
    assert (
        "D-1: waits on area renet (gate check:renet-x): fix that gate directly in the main checkout"
        in got[0][2]
    )
    assert "--batch-all" not in got[0][2]


def test_control_without_the_hand_batch_record_the_lease_is_ordered(monkeypatch, tmp_path, common):
    """A finished lease no batch saw (unseen by the newest batch) is still due, whatever the marker holds."""
    _hold_open(common)
    assert len(_unlanded_blocks(monkeypatch, tmp_path, common, [_row("D-1")])) == 1


def test_control_a_hand_deferral_for_another_reason_stays_due(monkeypatch, tmp_path, common):
    land_queue.record_batch_deferrals(
        common, "deferred: lease D-1: a.py; its picks are taken back\n"
    )
    _hold_open(common)
    assert len(_unlanded_blocks(monkeypatch, tmp_path, common, [_row("D-1")])) == 1


def test_control_a_lease_deferred_on_an_area_the_marker_no_longer_holds_is_not_named_as_waiting(
    monkeypatch, tmp_path, common
):
    """The area closed since the batch: no `waits on area` line is shown, and `covered` says the drainer queues it again, so no second batch is ordered either."""
    land_queue.record_batch_deferrals(common, HAND_LOG)
    _hold_open(common, area="other")
    assert (
        _drive_stop(
            monkeypatch, tmp_path, common, [_row("D-1")], needle="deferred behind an open area"
        )
        == []
    )
    assert _unlanded_blocks(monkeypatch, tmp_path, common, [_row("D-1")]) == []
    assert "no longer holds open" in LQ.covered([_row("D-1")], common)["D-1"]


def _area_read_fails(*_a, **_k):
    raise RuntimeError("the queue file is unreadable")


def test_a_failed_open_area_read_keeps_the_lease_blocking_and_names_the_failure(
    monkeypatch, tmp_path, common
):
    """Review ee37f1a8.2: an `area_deferred` that raised was dropped with no doubt, so an area-deferred lease fell through to the batch landing unannounced. The lease still blocks, and the failure is a named doubt."""
    monkeypatch.setattr(LQ, "area_deferred", _area_read_fails)
    got = _unlanded_blocks(monkeypatch, tmp_path, common, [_row("X-1")])
    assert len(got) == 1
    assert "X-1 (" in got[0][2]
    doubts = _drive_stop.__dict__["last"]["doubts"]
    assert len(doubts) == 1, doubts
    assert "area deferrals could not be read" in doubts[0]
    assert "RuntimeError: the queue file is unreadable" in doubts[0]


def test_control_a_normal_open_area_read_records_no_doubt(monkeypatch, tmp_path, common):
    got = _unlanded_blocks(monkeypatch, tmp_path, common, [_row("X-1")])
    assert len(got) == 1
    assert _drive_stop.__dict__["last"].get("doubts", []) == []


def test_a_lease_enqueued_by_its_tree_path_reads_as_queued_by_its_id(common):
    """Entry 1634 listed lease d778be9d-1525 by its tree path; a reader keyed on the id read it as unqueued (2026-12-13)."""
    land_queue.enqueue(common, ["/x/.claude/worktrees/Q-1"], "me", None, spawn=lambda _c: None)
    queued, _deferred = LQ.queue_view(common)
    assert "Q-1" in queued
    assert LQ.dropped([_row("Q-1")], queued, _deferred) == []
    entries, _alive = LQ.live_entries(common)
    assert "Q-1" in entries


def test_control_a_plain_lease_id_stays_unchanged():
    assert LQ._lease_id("d778be9d-1525") == "d778be9d-1525"
    assert LQ._lease_id("/a/b/agent-x/") == "agent-x"


def test_land_waiting_and_queued_alive_read_a_path_enqueued_lease_by_its_id(common, monkeypatch):
    monkeypatch.setattr(land_queue, "_drainer_alive", lambda _c: True)
    land_queue.enqueue(common, ["/x/.claude/worktrees/Q-1"], "me", None, spawn=lambda _c: None)
    assert "Q-1" in LQ.land_waiting(common)
    assert "Q-1" in LQ.queued_alive(common)
    assert not any("/" in i for i in LQ.land_waiting(common) | LQ.queued_alive(common))


# ---- the set-aside check read prose as paths and ignored an open question (worklist a43284ad)

PROSE_DIRT = (
    "%s (and between checkout dirty overlap picks: planned private/renet/go.sum the); "
    "nothing of it was picked" % land_queue.land_preflight.DIRT_REASON
)


def test_an_old_reason_that_carried_the_stop_line_words_parses_to_the_path_alone(common):
    _deferred_for(common, "D-1", PROSE_DIRT)
    found = LQ.check_dirt({"unlanded": [_row("D-1")]}, common, now=_after(common, "D-1", 31))
    assert [tuple(hold) for hold in found] == [("D-1", ["private/renet/go.sum"])]
    assert "D-1: private/renet/go.sum\n" in LQ.dirt_lines(found, "deadbeef")


def test_the_writer_names_only_the_dirty_paths_of_every_preflight_line():
    pre = land_queue.land_preflight
    lines = pre.preflight_lines(
        ["private/renet/go.sum", "scripts/gen/a.ts", "justfile"],
        ["private/renet/go.sum", "justfile"],
    ) + pre.preflight_lines([], [], dirty_submodules=["private/x"])
    got = sorted({p for line in lines for p in pre.line_paths(line)})
    assert got == ["justfile", "private/renet/go.sum", "private/x", "scripts/gen/a.ts"]
    reason = land_queue.worktree_land_run._dirt_line("D-1", got)
    assert land_queue.dirt_paths(reason.split(": ", 2)[2]) == got


def _ask(text, owner="abcd1234", state="?", upd=None):
    stamp = upd or datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"id": "q1", "state": state, "owner": owner, "text": text, "upd": stamp}


def _stop_with(monkeypatch, tmp_path, common, items):
    _deferred_for(common, "D-1", DIRT)
    monkeypatch.setattr(LQ, "_utcnow", lambda: _after(common, "D-1", 31))
    monkeypatch.setattr(CK, "outq_add", lambda *_a, **_k: None)
    return _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")], items=items)


def test_a_peers_open_deferral_naming_the_lease_stands_the_block_down(
    monkeypatch, tmp_path, common
):
    ask = _ask("[?] lease D-1 waits on QUEUE.md dirt. DEFAULT: wait", owner="ffffffff")
    assert _stop_with(monkeypatch, tmp_path, common, [ask]) == []


def test_this_sessions_own_deferral_naming_the_lease_does_not_stand_the_block_down(
    monkeypatch, tmp_path, common
):
    """Review b543da03.1: the session writes its own `[?]` item, so it could silence the block by filing one."""
    own = _ask("[?] lease D-1 waits on QUEUE.md dirt. DEFAULT: wait")
    untagged = dict(own, owner=None)
    assert len(_stop_with(monkeypatch, tmp_path, common, [own, untagged])) == 1


def test_a_peers_open_deferral_naming_the_dirty_path_stands_the_block_down(
    monkeypatch, tmp_path, common
):
    ask = _ask("[?] who owns agent/plans/QUEUE.md and CLAUDE.md? DEFAULT: wait", owner="ffffffff")
    assert _stop_with(monkeypatch, tmp_path, common, [ask]) == []


def test_control_a_deferral_naming_another_lease_still_blocks(monkeypatch, tmp_path, common):
    ask = _ask("[?] lease D-10 waits on something else. DEFAULT: wait", owner="ffffffff")
    assert len(_stop_with(monkeypatch, tmp_path, common, [ask])) == 1


def test_control_a_deferral_past_its_window_still_blocks(monkeypatch, tmp_path, common):
    old = (datetime.datetime.now(datetime.UTC) - datetime.timedelta(hours=3)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    ask = _ask("[?] lease D-1 waits. DEFAULT: wait", upd=old, owner="ffffffff")
    assert len(_stop_with(monkeypatch, tmp_path, common, [ask])) == 1


def test_control_a_closed_item_does_not_stand_the_block_down(monkeypatch, tmp_path, common):
    done = _ask("lease D-1 waits. DEFAULT: wait", state="x", owner="ffffffff")
    assert len(_stop_with(monkeypatch, tmp_path, common, [done])) == 1


def test_review_1_a_deferral_with_an_unreadable_stamp_does_not_stand_the_block_down(
    monkeypatch, tmp_path, common
):
    ask = _ask("[?] lease D-1 waits. DEFAULT: wait", upd="not-a-stamp", owner="ffffffff")
    assert len(_stop_with(monkeypatch, tmp_path, common, [ask])) == 1


def test_review_2_a_dirty_path_with_odd_characters_is_kept_by_the_reason_parser():
    why = (
        "%s (a+b.txt dir/x#1 k=v.ts and between private/renet/go.sum); nothing of it was picked"
        % (land_queue.land_preflight.DIRT_REASON)
    )
    assert land_queue.dirt_paths(why) == ["a+b.txt", "dir/x#1", "k=v.ts", "private/renet/go.sum"]


def test_review_3_a_deferral_with_no_default_does_not_stand_the_block_down(
    monkeypatch, tmp_path, common
):
    ask = _ask("[?] lease D-1 waits on QUEUE.md dirt, who owns it?", owner="ffffffff")
    assert len(_stop_with(monkeypatch, tmp_path, common, [ask])) == 1


def test_review_4_a_lowercase_path_without_a_separator_is_kept():
    why = "%s (justfile Makefile); nothing of it was picked" % land_queue.land_preflight.DIRT_REASON
    assert land_queue.dirt_paths(why) == ["justfile", "Makefile"]


# THE SET-ASIDE ORDER (PLAN-land-queue-speed.md LS3): every set-aside lease of the session, grouped by blocker, named whether or not a batch runs.
_NOW = datetime.datetime(2026, 12, 19, 12, 0, tzinfo=datetime.UTC)


def _aside(why, minutes_ago, log=""):
    at = (_NOW - datetime.timedelta(minutes=minutes_ago)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {"why": why, "at": at, "log": log}


def _owners(**by_id):
    return lambda lease_id: by_id.get(lease_id, "")


def test_setaside_groups_each_lease_by_its_blocker():
    deferred = {
        "A": _aside("touches the open area pkg:packages/cli (gate(s) check:x)", 45),
        "F": _aside("floor red (verify-changed rc=1): test_y failed", 50),
        "R": _aside("a.py; its picks are taken back and the next lease is tried", 40),
        "W": _aside("it depends on lease Z (`Depends-On-Lease`), which is unlanded", 90),
    }
    groups, oldest = LQ.setaside_groups(
        deferred, "me", _owners(A="me", F="me", R="me", W="me"), now=_NOW
    )
    assert {g: [r[0] for r in rows] for g, rows in groups.items()} == {
        LQ.TIP_RED: ["A"],
        LQ.FLOOR_RED: ["F"],
        LQ.REFRESH: ["R"],
        LQ.WAITS: ["W"],
    }
    # The dependency is the oldest deferral, yet it never sets the blocking age: nothing here can move it.
    assert oldest == 50 * 60
    text = LQ.setaside_lines(groups, "me")
    assert "fix the area's red gate directly in the main checkout" in text
    assert "./run.sh worktree refresh <id>" in text
    assert text.index(LQ.TIP_RED) < text.index(LQ.FLOOR_RED) < text.index(LQ.WAITS)


def test_control_setaside_leaves_out_peers_live_writers_and_reasons_other_orders_name():
    deferred = {
        "PEER": _aside("floor red (verify-changed rc=1)", 60),
        "LIVE": _aside("floor red (verify-changed rc=1)", 60),
        "HAND": _aside("needs-hand-resolution: a.py; refresh it", 60),
        "HELD": _aside(LQ.HELD_DEFERRAL + "#abcd: parked", 60),
    }
    groups, oldest = LQ.setaside_groups(
        deferred,
        "me",
        _owners(PEER="other", LIVE="me", HAND="me", HELD="me"),
        skip={"LIVE"},
        now=_NOW,
    )
    assert groups == {}
    assert oldest == 0


def test_setaside_reads_the_real_queue_and_the_lease_owner(common):
    record = common / land_queue.RECORD_DIR / "D-1.json"
    record.write_text(json.dumps({"owner": "me"}), encoding="utf-8")
    _deferred_for(common, "D-1", "floor red (verify-changed rc=1): test_z failed")
    text, oldest = LQ.check_setaside(common, "me", now=_after(common, "D-1", 31))
    assert "D-1" in text
    assert LQ.FLOOR_RED in text
    assert oldest >= LQ.SETASIDE_BLOCK_SECONDS
    other, _ = LQ.check_setaside(common, "someone-else", now=_after(common, "D-1", 31))
    assert other == ""


def test_setaside_leaves_out_a_lease_under_a_live_hold_and_names_it_once_released(common):
    record = common / land_queue.RECORD_DIR / "P-1.json"
    record.write_text(json.dumps({"owner": "me"}), encoding="utf-8")
    _deferred_for(common, "P-1", "floor red (verify-changed rc=1): test_z failed")
    hold = common / land_queue.RECORD_DIR / "P-1.hold"
    hold.write_text(json.dumps({"reason": "do not land -- superseded"}), encoding="utf-8")
    held_text, _ = LQ.check_setaside(common, "me", now=_after(common, "P-1", 31))
    assert held_text == ""
    hold.write_text(json.dumps({"reason": "wait", "state": "released"}), encoding="utf-8")
    released_text, _ = LQ.check_setaside(common, "me", now=_after(common, "P-1", 31))
    assert "P-1" in released_text


def _own(common, lease_id, owner="abcd1234"):
    (common / land_queue.RECORD_DIR / ("%s.json" % lease_id)).write_text(
        json.dumps({"owner": owner}), encoding="utf-8"
    )


def test_the_stop_blocks_on_a_set_aside_lease_past_thirty_minutes(monkeypatch, tmp_path, common):
    """Review b06ccaa6.1: the worktree_check wiring (the got-keys gate, the skip set, the block or advice split)."""
    _own(common, "D-1")
    _deferred_for(common, "D-1", "floor red (verify-changed rc=1): test_z failed")
    monkeypatch.setattr(LQ, "_utcnow", lambda: _after(common, "D-1", 31))
    got = _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")], needle="SET-ASIDE LEASES")
    assert [b[0] for b in got] == ["worktree-unlanded"]
    assert "D-1" in got[0][2]


def test_control_a_young_or_dependency_only_set_aside_does_not_block(monkeypatch, tmp_path, common):
    _own(common, "D-1")
    _own(common, "W-1")
    _deferred_for(common, "D-1", "floor red (verify-changed rc=1): test_z failed")
    monkeypatch.setattr(LQ, "_utcnow", lambda: _after(common, "D-1", 5))
    assert (
        _drive_stop(monkeypatch, tmp_path, common, [_row("D-1")], needle="SET-ASIDE LEASES") == []
    )
    _deferred_for(common, "W-1", "it depends on lease Z-9 (`Depends-On-Lease`), which is unlanded")
    monkeypatch.setattr(LQ, "_utcnow", lambda: _after(common, "W-1", 90))
    land_queue.enqueue(common, ["D-1"], "me", None, spawn=lambda _c: None)
    assert (
        _drive_stop(monkeypatch, tmp_path, common, [_row("W-1")], needle="SET-ASIDE LEASES") == []
    )


def test_setaside_total_counts_what_a_step_can_move(common):
    """Review c920b4c3.1: the back-pressure count leaves out the dependency group, live holds and other sessions."""
    for lease_id in ("D-1", "W-1", "H-1"):
        _own(common, lease_id, "me")
    _own(common, "P-1", "peer")
    _deferred_for(common, "D-1", "floor red (verify-changed rc=1): test_z failed")
    _deferred_for(common, "W-1", "it depends on lease Z-9 (`Depends-On-Lease`), which is unlanded")
    _deferred_for(common, "H-1", "floor red (verify-changed rc=1): test_y failed")
    _deferred_for(common, "P-1", "floor red (verify-changed rc=1): test_x failed")
    (common / land_queue.RECORD_DIR / "H-1.hold").write_text(
        json.dumps({"reason": "do not land -- superseded"}), encoding="utf-8"
    )
    assert LQ.setaside_total(common, "me") == 1


def test_a_staged_changes_deferral_is_left_to_the_staged_order():
    """Review b06ccaa6.2."""
    staged = "the batch exited 1 before picking it: refused: staged changes in /home/x/console"
    assert land_queue.STAGED_RE.match(staged)
    assert LQ.setaside_class(staged) is None
    assert LQ.setaside_class("floor red (verify-changed rc=1): test_z failed") == LQ.FLOOR_RED


def _kept(at):
    return LQ.KeptTick(
        key="k",
        label="PLAN-x.md#abcd1234 open",
        agent="agent",
        verdict="owed",
        why="w",
        at=at,
        sig="s",
    )


def test_kept_rows_name_each_row_with_the_age_of_its_queue_stamp():
    """The kept-tick row reads its stamp through `_age`; a second `_age` defined further down the module (the set-aside waits, a number of seconds) shadowed it, so a string stamp raised TypeError inside the Stop hook."""
    stamp = (datetime.datetime.now(datetime.UTC) - datetime.timedelta(minutes=125)).strftime(
        "%Y-%m-%dT%H:%M:%SZ"
    )
    text = LQ.kept_rows([_kept(stamp), _kept("not-a-stamp")])
    assert "(agent agent, queued 2 h 5 min ago, owed): w" in text.splitlines()[0]
    assert "queued at an unreadable time 'not-a-stamp'," in text.splitlines()[1]


def test_control_the_setaside_age_still_reads_seconds():
    assert LQ._seconds_age(None) == "age unknown"
    assert LQ._seconds_age(90 * 60) == "1 h 30 min"
    assert LQ._seconds_age(5 * 60) == "5 min"
