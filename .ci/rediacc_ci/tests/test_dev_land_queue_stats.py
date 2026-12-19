"""scripts/dev/land_queue_stats.py: merged entries count as one batch, deferrals are classed, the window applies."""

import importlib.util
import json
import pathlib

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[3]
SPEC = importlib.util.spec_from_file_location(
    "land_queue_stats", ROOT / "scripts/dev/land_queue_stats.py"
)
LQS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(LQS)


def _ev(at, event, n, **kw):
    return {"at": at, "event": event, "n": n, **kw}


def _log(tmp_path, events):
    path = tmp_path / "q.jsonl"
    path.write_text("\n".join(json.dumps(e) for e in events) + "\n", encoding="utf-8")
    return path


def test_entries_merged_into_one_batch_count_as_one_batch(tmp_path):
    events = [
        _ev("2026-12-18T01:00:00Z", "start", "10"),
        _ev("2026-12-18T01:30:00Z", "batch", "10", rc=0),
        _ev("2026-12-18T01:30:00Z", "landed", "10", id="a"),
        _ev("2026-12-18T01:30:00Z", "done", "10", rc=0, why=""),
        _ev("2026-12-18T01:00:00Z", "start", "11"),
        _ev("2026-12-18T01:30:00Z", "batch", "11", rc=0),
        _ev("2026-12-18T01:30:00Z", "done", "11", rc=0, why="merged into entry 10 (log x)"),
        _ev("2026-12-18T01:30:00Z", "batch", "12", rc=0),
        _ev("2026-12-18T01:30:00Z", "done", "12", rc=0, why="merged into entry 10 (log x)"),
    ]
    s = LQS.stats(LQS.read_events(_log(tmp_path, events)))
    assert s["batches"] == 1
    assert s["batches_landing_nothing"] == 0
    assert s["leases_landed"] == 1
    assert s["batch_minutes_per_landed_lease"] == 30.0


def test_deferrals_are_classed_and_repeat_leases_counted(tmp_path):
    area = "deferred: lease x: it touches the open area plan:PLAN-a.md (gate check:x)"
    events = [
        _ev("2026-12-18T02:00:00Z", "deferred", "20", id="x", why=area),
        _ev("2026-12-18T03:00:00Z", "deferred", "21", id="x", why=area),
        _ev(
            "2026-12-18T04:00:00Z", "deferred", "22", id="x", why="floor red (verify-changed rc=1)"
        ),
        _ev(
            "2026-12-18T04:00:00Z",
            "deferred",
            "22",
            id="y",
            why="it depends on lease z (`Depends-On-Lease`)",
        ),
    ]
    events.append(
        _ev(
            "2026-12-18T05:00:00Z",
            "deferred",
            "23",
            id="w",
            why="a.py; its picks are taken back and the next lease is tried",
        )
    )
    s = LQS.stats(LQS.read_events(_log(tmp_path, events)))
    assert s["deferrals_by_class"] == {
        "open area": 2,
        "floor red": 1,
        "depends on a lease": 1,
        "picks taken back": 1,
    }
    assert s["leases_deferred_3_or_more"] == 1
    assert s["areas"]["plan:PLAN-a.md"]["deferrals"] == 2


def test_the_window_leaves_older_events_out(tmp_path):
    events = [
        _ev("2026-12-17T01:00:00Z", "deferred", "1", id="old", why="floor red"),
        _ev("2026-12-18T01:00:00Z", "deferred", "2", id="new", why="floor red"),
    ]
    s = LQS.stats(LQS.read_events(_log(tmp_path, events)), since="2026-12-18")
    assert s["deferrals"] == 1


def test_a_line_that_is_not_json_is_an_error(tmp_path):
    path = tmp_path / "q.jsonl"
    path.write_text('{"at": "x"}\nnot json\n', encoding="utf-8")
    with pytest.raises(SystemExit, match=":2:"):
        LQS.read_events(path)
