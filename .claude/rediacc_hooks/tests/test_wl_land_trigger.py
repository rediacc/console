"""The big-batch landing trigger of the unlanded-lease check (operator ruling #f1b9a29d, 2026-12-04): `worktree-unlanded` blocks once 4 finished leases wait, or 20 minutes passed since the oldest finished, or no writer of the session is live; below it the check queues one advisory line; a running `worktree land` of the checkout keeps it silent.

The trigger rows each turn on exactly one condition and the below-trigger row turns all three off, so a block or a silence below is that condition's doing.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
import types
from typing import Any

from rediacc_hooks.tests import wlfix

CK = wlfix.import_wl("wl_checks")
WT = wlfix.import_wl("wl_worktrees")
LQ = wlfix.import_wl("wl_landqueue")
M = wlfix.import_wl("worklist_messages")

ME = "abcd1234"


def _row(lease_id, age_s=60):
    """One finished lease row the way `wl_worktrees.survey` lists it; `age_s` seconds since its writer finished (None: no stamp)."""
    return {
        "id": lease_id,
        "path": "/x/%s" % lease_id,
        "dirty": 0,
        "commits": {".": ["a" * 40]},
        "classes": [],
        "finished_at": 0 if age_s is None else time.time() - age_s,
    }


def _drive(monkeypatch, repo, rows, held=(), queued_ids=None, deferred=None):
    """`wl_checks.worktree_check` over `rows` with `held` leases kept by live writers and every other hold off; returns (queued texts, blocked rows). The land queue view lists every row as queued unless `queued_ids` names the queued ids (a list, possibly empty), so the dropped-lease note stays out of the rows that are not about it."""
    got = {"unlanded": rows, "held": list(held), "cache": {}, "orphans": [], "armed": []}
    monkeypatch.setattr(CK.C, "project_start", lambda _event: str(repo))
    monkeypatch.setattr(CK.C, "project_root", lambda _start: str(repo))
    monkeypatch.setattr(CK, "vm_check_running", lambda: False)
    monkeypatch.setattr(CK, "release_local_running", lambda _root: False)
    monkeypatch.setattr(CK, "drill_running", lambda _root: False)
    monkeypatch.setattr(CK, "staged_index_paths", lambda _root: [])
    monkeypatch.setattr(CK, "dirty_overlap", lambda _root, _rows: [])
    monkeypatch.setattr(CK, "green_receipt_on_unpushed_head", lambda _root: False)
    monkeypatch.setattr(WT, "survey", lambda *_a, **_k: got)
    in_queue = [r["id"] for r in rows] if queued_ids is None else list(queued_ids)
    monkeypatch.setattr(LQ, "queue_view", lambda _common: (in_queue, dict(deferred or {})))
    # Every queue reader the check calls, answering an empty queue: a reader missing here is caught by the check and adds a "raised AttributeError" line to the note under test.
    queue = types.SimpleNamespace(
        common_dir=lambda _r: "x",
        deferred_leases=lambda _common: {},
        revive_drainer=lambda _common: "",
    )
    monkeypatch.setattr(LQ, "_land_queue", lambda: queue)
    monkeypatch.setattr(WT, "report_lines", lambda _got: "")
    queued, blocked = [], []
    monkeypatch.setattr(CK, "outq_add", lambda *a, **_k: queued.append(a[4]))
    CK.worktree_check(
        {},
        ME + "-session",
        {},
        types.SimpleNamespace(items=[]),
        [],
        {"cwd": str(repo)},
        lambda *a, **_k: blocked.append(a),
        armed={},
    )
    return queued, blocked


def _repo(tmp_path):
    repo = tmp_path / "repo"
    subprocess.run(["git", "init", "-q", str(repo)], check=True)
    return repo


LAND = "./run.sh worktree land --queue"


def test_below_the_trigger_one_advisory_line_and_no_block(tmp_path, monkeypatch):
    queued, blocked = _drive(monkeypatch, _repo(tmp_path), [_row("w1")], held=["w9"])
    assert blocked == []
    notes = [t for t in queued if "w1" in t]
    assert len(notes) == 1, queued
    assert "\n" not in notes[0], "the advisory is one line"
    assert "worktree land" not in notes[0], "below the trigger no landing is ordered"


def test_four_finished_leases_order_one_batch_land(tmp_path, monkeypatch):
    rows = [_row("w%d" % n) for n in range(1, 5)]
    _queued, blocked = _drive(monkeypatch, _repo(tmp_path), rows, held=["w9"])
    assert [b[0] for b in blocked] == ["worktree-unlanded"]
    text = blocked[0][2]
    assert text.count("worktree land --queue w") == 1, text
    assert LAND in text
    assert "4 finished" in text


def test_three_fresh_leases_with_a_live_writer_wait(tmp_path, monkeypatch):
    """Control for the count row: one lease fewer stays below the trigger."""
    rows = [_row("w%d" % n) for n in range(1, 4)]
    queued, blocked = _drive(monkeypatch, _repo(tmp_path), rows, held=["w9"])
    assert blocked == []
    assert len([t for t in queued if "w1" in t]) == 1


def test_the_oldest_waiting_twenty_minutes_orders_the_land(tmp_path, monkeypatch):
    _queued, blocked = _drive(monkeypatch, _repo(tmp_path), [_row("w1", 21 * 60)], held=["w9"])
    assert [b[0] for b in blocked] == ["worktree-unlanded"]
    assert blocked[0][2].count("worktree land --queue w") == 1
    assert LAND in blocked[0][2]


def test_nineteen_minutes_still_waits(tmp_path, monkeypatch):
    """Control for the age row."""
    _queued, blocked = _drive(monkeypatch, _repo(tmp_path), [_row("w1", 19 * 60)], held=["w9"])
    assert blocked == []


def test_no_live_writer_orders_the_land(tmp_path, monkeypatch):
    _queued, blocked = _drive(monkeypatch, _repo(tmp_path), [_row("w1")], held=[])
    assert [b[0] for b in blocked] == ["worktree-unlanded"]
    assert blocked[0][2].count("worktree land --queue w") == 1
    assert LAND in blocked[0][2]


def _land_tool(tmp_path, cwd):
    """A live process that is the landing tool to `wl_review.land_tool_live` (`<python> -m rediacc_ci worktree land lease-x --all`, its cwd `cwd`): a throwaway `rediacc_ci` package whose `__main__` only sleeps, so nothing lands."""
    pkg = tmp_path / "fake-land-tool" / "rediacc_ci"
    pkg.mkdir(parents=True, exist_ok=True)
    (pkg / "__init__.py").write_text("", encoding="utf-8")
    (pkg / "__main__.py").write_text("import time\ntime.sleep(60)\n", encoding="utf-8")
    return subprocess.Popen(
        [sys.executable, "-m", "rediacc_ci", "worktree", "land", "lease-x", "--all"],
        cwd=str(cwd),
        env=dict(os.environ, PYTHONPATH=str(pkg.parent)),
    )


def test_a_running_land_stands_the_check_down(tmp_path, monkeypatch):
    """A REAL land lock naming the live landing tool of this checkout: no block and no landing order, even past every trigger."""
    repo = _repo(tmp_path)
    rows = [_row("w%d" % n, 30 * 60) for n in range(1, 5)]
    holder = _land_tool(tmp_path, repo)
    try:
        (repo / ".git" / "rediacc-land.lock").write_text("%d lease-x\n" % holder.pid)
        assert CK.land_lock_held(str(repo)), "control: the lock reads as a running land"
        queued, blocked = _drive(monkeypatch, repo, rows, held=[])
    finally:
        holder.kill()
        holder.wait()
    assert blocked == []
    assert not any(LAND in t for t in queued), queued
    # Control: the same rows with the lock gone block at once.
    os.unlink(repo / ".git" / "rediacc-land.lock")
    queued, blocked = _drive(monkeypatch, repo, rows, held=[])
    assert [b[0] for b in blocked] == ["worktree-unlanded"]


def test_a_lock_naming_a_process_that_only_carries_the_words_orders_the_land(tmp_path, monkeypatch):
    """#5de20999: a pid whose argv only carries `worktree land` (here after a `-c` script) stood the block down; it is no landing, so the block orders the land."""
    repo = _repo(tmp_path)
    rows = [_row("w%d" % n, 30 * 60) for n in range(1, 5)]
    spoof = subprocess.Popen(
        [sys.executable, "-c", "import time; time.sleep(60)", "worktree", "land", "--all"],
        cwd=str(repo),
    )
    try:
        (repo / ".git" / "rediacc-land.lock").write_text("%d lease-x\n" % spoof.pid)
        assert not CK.land_lock_held(str(repo))
        _queued, blocked = _drive(monkeypatch, repo, rows, held=[])
    finally:
        spoof.kill()
        spoof.wait()
    assert [b[0] for b in blocked] == ["worktree-unlanded"]


def test_land_batch_due_reads_each_condition():
    now = 10_000.0
    fresh = {"finished_at": now - 60}
    old = {"finished_at": now - 20 * 60}
    unknown = {"finished_at": 0}
    assert CK.land_batch_due([], now, 0)[0] is False, "nothing waits, nothing is due"
    assert CK.land_batch_due([fresh] * 4, now, 2)[0] is True
    assert CK.land_batch_due([fresh] * 3, now, 2)[0] is False
    assert CK.land_batch_due([fresh, old], now, 2)[0] is True
    assert CK.land_batch_due([unknown], now, 2)[0] is False, "an unknown stamp is never old"
    assert CK.land_batch_due([fresh], now, 0)[0] is True


def test_the_waiting_note_and_the_orphan_report_share_one_queue_entry(tmp_path, monkeypatch):
    """`outq_add` keeps ONE entry per key, so a second "worktree-orphan" call of the same stop replaced the first: the batching (or hold) note vanished whenever the orphan report had a line. The check now queues one entry carrying both."""
    monkeypatch.setattr(WT, "report_lines", lambda _got: "    orphan-tree-1")
    repo = _repo(tmp_path)
    got = {"unlanded": [_row("w1")], "held": ["w9"], "cache": {}, "orphans": [], "armed": []}
    monkeypatch.setattr(CK.C, "project_start", lambda _event: str(repo))
    monkeypatch.setattr(CK.C, "project_root", lambda _start: str(repo))
    monkeypatch.setattr(CK, "vm_check_running", lambda: False)
    monkeypatch.setattr(CK, "release_local_running", lambda _root: False)
    monkeypatch.setattr(CK, "drill_running", lambda _root: False)
    monkeypatch.setattr(CK, "staged_index_paths", lambda _root: [])
    monkeypatch.setattr(CK, "dirty_overlap", lambda _root, _rows: [])
    monkeypatch.setattr(CK, "green_receipt_on_unpushed_head", lambda _root: False)
    monkeypatch.setattr(WT, "survey", lambda *_a, **_k: got)
    calls = []
    monkeypatch.setattr(CK, "outq_add", lambda *a, **_k: calls.append((a[3], a[4])))
    CK.worktree_check(
        {},
        ME + "-session",
        {},
        types.SimpleNamespace(items=[]),
        [],
        {"cwd": str(repo)},
        lambda *_a, **_k: None,
        armed={},
    )
    keys = [key for key, _text in calls]
    assert keys == ["worktree-orphan"], calls
    text = calls[0][1]
    assert "batching" in text, text
    assert "w1" in text, text
    assert "orphan-tree-1" in text, text


def test_a_lease_in_no_queue_entry_is_named_as_dropped(tmp_path, monkeypatch):
    queued, _blocked = _drive(monkeypatch, _repo(tmp_path), [_row("w1")], queued_ids=[])
    text = "\n".join(queued)
    assert "LAND QUEUE DROPPED 1 lease(s)" in text
    assert "worktree land --queue w1 --me %s" % ME in text


def test_a_queued_lease_is_not_named_as_dropped(tmp_path, monkeypatch):
    """Control: the same lease, in a queue entry, yields no dropped note."""
    queued, _blocked = _drive(monkeypatch, _repo(tmp_path), [_row("w1")], queued_ids=["w1"])
    assert "LAND QUEUE DROPPED" not in "\n".join(queued)


def test_a_deferred_lease_is_not_named_as_dropped(tmp_path, monkeypatch):
    """Control: a lease the queue lists as deferred is accounted for, read through worktree_check (review 3c52e820.1)."""
    rows = [_row("w1")]
    queued, _blocked = _drive(
        monkeypatch, _repo(tmp_path), rows, queued_ids=[], deferred={"w1": {}}
    )
    assert "LAND QUEUE DROPPED" not in "\n".join(queued)


def test_a_raising_dropped_note_is_named_never_silent(tmp_path, monkeypatch):
    """Review 3c52e820.2: a raising `lines` for a non-empty dropped list is named too, and the worktree note survives."""

    def boom(_ids, _me):
        raise ValueError("bad row")

    monkeypatch.setattr(LQ, "lines", boom)
    queued, _blocked = _drive(monkeypatch, _repo(tmp_path), [_row("w1")], queued_ids=[])
    text = "\n".join(queued)
    assert "the dropped-lease check raised ValueError: bad row" in text, text


def test_a_raising_dropped_check_is_named_never_silent(tmp_path, monkeypatch):
    def boom(_got, _common):
        raise RuntimeError("queue unreadable")

    monkeypatch.setattr(LQ, "check", boom)
    # The queue locator is stubbed too, so only the stubbed check can raise (review 3c52e820.3).
    monkeypatch.setattr(
        LQ, "_land_queue", lambda: types.SimpleNamespace(common_dir=lambda _root: "common")
    )
    queued = []
    repo = _repo(tmp_path)
    got: dict[str, Any] = {"unlanded": [], "held": [], "cache": {}, "orphans": [], "armed": []}
    monkeypatch.setattr(CK.C, "project_start", lambda _event: str(repo))
    monkeypatch.setattr(CK.C, "project_root", lambda _start: str(repo))
    monkeypatch.setattr(WT, "survey", lambda *_a, **_k: got)
    monkeypatch.setattr(WT, "report_lines", lambda _got: "")
    monkeypatch.setattr(CK, "outq_add", lambda *a, **_k: queued.append(a[4]))
    CK.worktree_check(
        {},
        ME + "-session",
        {},
        types.SimpleNamespace(items=[]),
        [],
        {"cwd": str(repo)},
        lambda *_a, **_k: None,
        armed={},
    )
    assert any(
        "the dropped-lease check raised RuntimeError: queue unreadable" in t for t in queued
    ), queued
