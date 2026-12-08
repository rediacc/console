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
