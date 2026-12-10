"""The writers-now note reads a runner's worker as live the way the Stop hook does (worklist #66c1dd1f, 2026-12-08).

At 2026-12-08T06:4xZ the post-bash note printed "WRITERS-NOW STAFF (3 live target(s) unstaffed ...)" while the Stop hook raised nothing: `runner:bench` and `runner:vm` were leased to a live background shell of the lead (the proof cycle) and `runner:hostinger` to `worker:lead` with the lead's wake timer running. The note built its live ids from the roster's writer agents alone, so a runner held by a shell or by `worker:lead` read as unstaffed. The Stop hook's `_live_worker_ids` holds the running background tasks and `lead` while something of the session runs to wake the lead (`wl_leasehelp.lead_covered`). These cases plant the OS view (`wl_stucksub.session_holders`, the stream holders the Stop hook's `verify_background` reads) and the last Stop event, and read which targets the note names.
"""

from __future__ import annotations

import datetime
import importlib
import json

import pytest

from rediacc_hooks import plan_gate, syspath
from rediacc_hooks.tests.test_wl_writersnow_speed import (
    NOW,
    SESSION,
    build_world,
    load_note,
    note_run,
)

syspath.on_sys_path(plan_gate.STOP_DIR)
B = importlib.import_module("wl_boxready")
R = importlib.import_module("wl_roster")
WN = importlib.import_module("wl_writersnow")
SS = importlib.import_module("wl_stucksub")

SHELL = "bshell0001"
DEAD = "bdead00001"
# Older than wl_writersnow.RUNNER_RECENT_MIN, so a runner item counts as staffed only through a live worker, never through its own freshness.
STALE = (NOW - datetime.timedelta(minutes=90)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _runner(iid, target, worker):
    return {
        "id": iid,
        "state": ">",
        "owner": SESSION,
        "worker": worker,
        "text": "runner:%s the proof cycle" % target,
        "upd": STALE,
    }


def _staff_targets(text):
    """The targets a STAFF note orders started, read from its rows; an empty set for any other note."""
    if not text.startswith("WRITERS-NOW STAFF"):
        return set()
    got = set()
    for line in text.splitlines()[1:]:
        row = line.strip()
        for target in ("bench", "vm"):
            if row.startswith("- %s: " % target) and "startable box" in row:
                got.add(target)
    return got


def _note_run(note, root, items, monkeypatch, rows):
    """`note_run` with the roster read as `rows`: one cold note, the throttle stamps cleared, the store read as `items`."""
    for quiet in (False, True):
        note._stamp_path(SESSION[:8], quiet=quiet).unlink(missing_ok=True)
    monkeypatch.setattr(note, "_items", lambda _doc: list(items))
    monkeypatch.setattr(note, "_live_rows", lambda _doc, _s: list(rows))
    monkeypatch.setattr(WN, "live_agent_ids", lambda _r, _s, ids: set(ids))
    monkeypatch.setattr(B, "live_agent_ids", lambda _r, _s, ids: set(ids))
    return note.note_for({"session_id": SESSION, "cwd": str(root)})


def _run(tmp_path, monkeypatch, items, held, event=None, agents=True):
    root, _items, _proof = build_world(tmp_path, monkeypatch)
    if held is None:

        def blind(*_a, **_kw):
            raise SS.ProbeBlindError("the process table cannot be read")

        monkeypatch.setattr(SS, "session_holders", blind)
    else:
        monkeypatch.setattr(SS, "session_holders", lambda *_a, **_kw: dict(held))
    path = R.lastevent_path(str(root), SESSION)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(event or {"background_tasks": []}), encoding="utf-8")
    note = load_note()
    if agents:
        return note_run(note, root, items, monkeypatch)
    # No live agent at all, so nothing of the session but the planted shells can cover the lead.
    return _note_run(note, root, items, monkeypatch, [])


def test_control_a_runner_on_a_dead_shell_is_still_named_unstaffed(tmp_path, monkeypatch):
    text = _run(tmp_path, monkeypatch, [_runner("r1", "bench", DEAD)], {SHELL: [4242]})
    assert "bench" in _staff_targets(text), text


def test_a_runner_on_a_live_background_shell_is_staffed(tmp_path, monkeypatch):
    text = _run(tmp_path, monkeypatch, [_runner("r1", "bench", SHELL)], {SHELL: [4242]})
    assert "bench" not in _staff_targets(text), text
    # NOT BLIND: the note still read the survey and named the other unstaffed target.
    assert "vm" in _staff_targets(text), text


def test_a_runner_on_worker_lead_is_staffed_while_a_shell_of_the_session_runs(
    tmp_path, monkeypatch
):
    items = [_runner("r1", "bench", SHELL), _runner("r2", "vm", "lead")]
    text = _run(tmp_path, monkeypatch, items, {SHELL: [4242]})
    assert _staff_targets(text) == set(), text


def test_control_worker_lead_with_nothing_running_is_unstaffed(tmp_path, monkeypatch):
    text = _run(tmp_path, monkeypatch, [_runner("r2", "vm", "lead")], {}, agents=False)
    assert "vm" in _staff_targets(text), text


def test_worker_lead_is_staffed_by_a_live_shell_with_no_agent_running(tmp_path, monkeypatch):
    text = _run(tmp_path, monkeypatch, [_runner("r2", "vm", "lead")], {SHELL: [4242]}, agents=False)
    assert "vm" not in _staff_targets(text), text
    assert "bench" in _staff_targets(text), text


@pytest.mark.parametrize("listed", [True, False])
def test_a_blind_process_table_falls_back_to_the_last_stop_events_running_shells(
    tmp_path, monkeypatch, listed
):
    shells = [{"id": SHELL, "type": "shell", "status": "running"}] if listed else []
    text = _run(
        tmp_path,
        monkeypatch,
        [_runner("r1", "bench", SHELL)],
        None,
        event={"background_tasks": shells},
    )
    assert ("bench" in _staff_targets(text)) is not listed, text


# The Stop event's entry for a background Bash task, verbatim in shape from the lead's last Stop event of 2026-12-10T05:46:35Z (`wl_roster.lastevent_path`): the task id is the bare `id`, the same token a `worker:<id>` lease stores.
REAL_SHELL_ENTRY = {
    "id": "byb5tjr8b",
    "type": "shell",
    "status": "running",
    "description": "Re-run the bench and hostinger proof cycle",
    "command": "./run.sh worktree proof cycle --me d778be9d --targets bench,hostinger --task a43284ad",
}


@pytest.mark.parametrize(("worker", "staffed"), [("byb5tjr8b", True), ("be93t0up0", False)])
def test_stop_path_matches_a_runner_lease_to_the_real_shell_entry(tmp_path, worker, staffed):
    """Worklist #c90d1d75: the Stop hook's live ids (`wl_liveness.live_worker_ids` over the event's running tasks) carry the shell's bare id, so a runner leased to that shell is staffed, and one leased to a shell that has exited (be93t0up0, the vm:check rerun) is not."""
    liveness = importlib.import_module("wl_liveness")
    event = {"background_tasks": [REAL_SHELL_ENTRY], "transcript_path": None}
    ids = liveness.live_worker_ids(event, R._running(event), str(tmp_path), SESSION, problems=[])
    status = WN.runner_status([_runner("r1", "bench", worker)], SESSION, NOW, ids)
    assert (status.get("bench", ("",))[0] == "staffed") is staffed, (ids, status)


def test_a_runner_leased_to_a_dead_worker_is_named_with_its_re_lease(tmp_path, monkeypatch):
    """Worklist #c90d1d75 (2026-12-10): the runner items stayed leased to an exited vm:check shell while the proof cycle ran in a new shell, and the STAFF note ordered runners started with no word of the stale lease. The target stays unstaffed (the store names a dead worker), and the note now names the item, its dead worker and the re-lease command."""
    text = _run(tmp_path, monkeypatch, [_runner("r1", "bench", DEAD)], {SHELL: [4242]})
    assert "bench" in _staff_targets(text), text
    assert "#r1 (bench) is leased to %s, which is not live" % DEAD in text, text
    assert "--lease %s r1" % SESSION[:8] in text, text


def test_control_a_runner_on_a_live_shell_gets_no_stale_line(tmp_path, monkeypatch):
    items = [_runner("r1", "bench", SHELL), _runner("r2", "vm", DEAD)]
    text = _run(tmp_path, monkeypatch, items, {SHELL: [4242]})
    assert "#r1" not in text, text
    assert "#r2 (vm) is leased to %s" % DEAD in text, text
