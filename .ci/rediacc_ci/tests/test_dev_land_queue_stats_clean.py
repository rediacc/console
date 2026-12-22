"""scripts/dev/land_queue_stats.py counts a lease as landed clean only when its batch log does not withhold it."""

import importlib.util
import json
import pathlib

ROOT = pathlib.Path(__file__).resolve().parents[3]
SPEC = importlib.util.spec_from_file_location(
    "land_queue_stats", ROOT / "scripts/dev/land_queue_stats.py"
)
assert SPEC is not None
assert SPEC.loader is not None
LQS = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(LQS)


def _batch(tmp_path, n, ids, log_text):
    events = [
        {"at": "2026-12-21T16:00:00Z", "event": "start", "n": n},
        *[{"at": "2026-12-21T16:30:00Z", "event": "landed", "id": i, "n": n} for i in ids],
        {"at": "2026-12-21T16:30:00Z", "event": "batch", "n": n, "rc": 0},
        {"at": "2026-12-21T16:30:00Z", "event": "done", "n": n, "rc": 0, "why": ""},
    ]
    path = tmp_path / "q.jsonl"
    path.write_text("\n".join(json.dumps(e) for e in events) + "\n", encoding="utf-8")
    logs = tmp_path / "q"
    logs.mkdir()
    (logs / ("%d.log" % n)).write_text(log_text, encoding="utf-8")
    return LQS.stats(LQS.read_events(path), "", LQS.default_logs_dir(path))


def test_batch_2875_shape_counts_no_clean_landing(tmp_path):
    ids = ["a1", "a2", "a3", "a4", "a5"]
    log = (
        "note: lease a2 landed no commit, so its check runs nothing\n"
        "note: lease a3 landed no commit, so its check runs nothing\n"
        "note: lease a5 landed no commit, so its check runs nothing\n"
        "step gates rc=0 5400s 129 gate(s) in 1 run(s), 129 unjudged\n"
        "unjudged: lease a1: UNJUDGED: no verdict for check:x; its run was killed\n"
        "unjudged: lease a4: UNJUDGED: no verdict for check:x; its run was killed\n"
        "step check rc=1 0s 2 withheld of 5\n"
    )
    s = _batch(tmp_path, 2875, ids, log)
    assert s["leases_picked"] == 5
    assert s["leases_landed"] == 0
    assert s["batch_minutes_per_landed_lease"] is None
    assert s["per_batch"][0]["gates"] == 129


def test_batch_2880_shape_counts_six_clean(tmp_path):
    ids = ["b%d" % i for i in range(6)]
    log = "step gates rc=0 2347s 109 gate(s) in 1 run(s)\ncheck: 109 gate(s) run: 107 green\n"
    s = _batch(tmp_path, 2880, ids, log)
    assert s["leases_picked"] == 6
    assert s["leases_landed"] == 6
    assert s["batch_minutes_per_landed_lease"] == 5.0


def test_red_line_withholds_one_lease(tmp_path):
    log = "red: lease b0: accept red: check is red; its ticks are withheld\n"
    s = _batch(tmp_path, 7, ["b0", "b1"], log)
    assert (s["leases_picked"], s["leases_landed"]) == (2, 1)


def test_a_batch_that_landed_red_work_did_not_land_nothing(tmp_path):
    """2026-12-22: 101 of 161 batches read as "landing nothing" while 35 of them had landed work that was red or unjudged."""
    log = "red: lease b0: accept red: check is red; its ticks are withheld\n"
    s = _batch(tmp_path, 8, ["b0"], log)
    assert (s["batches_landing_nothing"], s["batches_landing_none_clean"]) == (0, 1)
    assert s["hours_landing_none_clean"] == 0.5
    line = "landing nothing: 0 (0.0 of 0.5 batch-hours), landing work but none clean: 1 (0.5)"
    assert line in LQS.render(s)


def test_picks_that_committed_nothing_land_nothing(tmp_path):
    log = "note: lease b0 landed no commit, so its check runs nothing\n"
    s = _batch(tmp_path, 9, ["b0"], log)
    assert (s["batches_landing_nothing"], s["batches_landing_none_clean"]) == (1, 0)
