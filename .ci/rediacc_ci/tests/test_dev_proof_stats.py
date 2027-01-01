"""scripts/dev/proof_stats.py: known totals from fixture step logs, command logs, ledger rows and CPU samples."""

import datetime
import importlib.util
import json
import os
import pathlib

import pytest

ROOT = pathlib.Path(__file__).resolve().parents[3]
SPEC = importlib.util.spec_from_file_location(
    "proof_stats", ROOT / "scripts" / "dev" / "proof_stats.py"
)
assert SPEC is not None
assert SPEC.loader is not None
ps = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ps)


def at(text):
    return datetime.datetime.fromisoformat(text).timestamp()


SINCE, UNTIL = at("2026-12-20T00:00:00Z"), at("2026-12-21T00:00:00Z")


def step(name, start, end, rc=0):
    return f"step {name} rc={rc} detail with start=words gap=1s start={start} end={end}\n"


@pytest.fixture
def cache(tmp_path):
    d = tmp_path / "proof-cycle"
    d.mkdir()
    # Two cycles: 30 minutes with parallel lanes, then 10 minutes, red.
    (d / "steps-20261220T100000Z-aa.log").write_text(
        step("freeze", "2026-12-20T10:00:00Z", "2026-12-20T10:01:00Z")
        + step("vm", "2026-12-20T10:01:00Z", "2026-12-20T10:30:00Z")
        + step("live:bench", "2026-12-20T10:01:00Z", "2026-12-20T10:05:00Z")
        + "retick: 1 receipt\n"
    )
    (d / "steps-20261220T120000Z-bb.log").write_text(
        step("freeze", "2026-12-20T12:00:00Z", "2026-12-20T12:10:00Z", rc=1)
    )
    # Outside the window.
    (d / "steps-20261210T120000Z-cc.log").write_text(
        step("freeze", "2026-12-10T12:00:00Z", "2026-12-10T13:00:00Z")
    )
    for name, start, minutes in (
        (
            "20261220T100200Z-preflight-hostinger-restart-hostinger.log",
            "2026-12-20T10:02:00Z",
            20,
        ),
        ("20261220T120100Z-restart-hostinger.log", "2026-12-20T12:01:00Z", 5),
    ):
        path = d / name
        path.write_text("x")
        os.utime(path, (at(start) + minutes * 60,) * 2)
    return d


def ledger(tmp_path, rows):
    path = tmp_path / "live-proof.jsonl"
    path.write_text("".join(json.dumps(r) + "\n" for r in rows) + "not json\n")
    return path


def row(box, when, status="VERIFIED", tier="live"):
    return {
        "plan": "agent/plans/PLAN-x.md",
        "box": box,
        "at": when,
        "status": status,
        "tier": tier,
    }


def test_cycle_wall_is_first_start_to_last_end_and_the_window_holds(cache):
    got = ps.cycles(cache, SINCE, UNTIL)
    assert [(round((c["end"] - c["start"]) / 60), c["red"]) for c in got] == [
        (30, False),
        (10, True),
    ]


def test_a_box_counts_once_and_only_when_first_proven_in_the_window(tmp_path):
    path = ledger(
        tmp_path,
        [
            row("old", "2026-12-10T10:00:00Z"),
            row("old", "2026-12-20T10:00:00Z"),
            row("new", "2026-12-20T10:00:00Z"),
            row("new", "2026-12-20T11:00:00Z"),
            row("red", "2026-12-20T11:00:00Z", status="FAILED"),
        ],
    )
    assert ps.proven(path, SINCE, UNTIL) == [at("2026-12-20T10:00:00Z")]


def test_command_costs_sum_by_name_without_the_stamp(cache):
    got = ps.command_costs(cache, SINCE, UNTIL)
    assert got[0]["name"] == "preflight-hostinger-restart-hostinger"
    assert got[0]["runs"] == 1
    assert round(got[0]["minutes"]) == 20


def test_quiet_time_leaves_out_samples_a_proof_run_covers():
    start = at("2026-12-20T10:00:00Z")
    samples = [(start + 600 * i, busy) for i, busy in enumerate([10.0, 10.0, 80.0, 10.0])]
    runs = [{"start": start - 600, "end": start, "red": False}]
    # The first sample's ten minutes are inside the run, the third is busy.
    assert ps.quiet_seconds(samples, runs) == 1200


def test_a_record_measures_from_the_previous_one_and_shows_both(cache, tmp_path, capsys):
    root = tmp_path / "root"
    (root / ".ci" / "cache" / "proof-auto").mkdir(parents=True)
    cache.rename(root / ".ci" / "cache" / "proof-cycle")
    (root / "agent" / "ledgers").mkdir(parents=True)
    ledger(root / "agent" / "ledgers", [row("new", "2026-12-20T10:20:00Z")])

    def run(*argv):
        assert ps.main(["--root", str(root), *argv]) == 0
        return capsys.readouterr().out

    assert "no cycle recorded" in run("--history", "5")
    first = run(
        "--since", "2026-12-20T00:00:00Z", "--until", "2026-12-20T11:00:00Z", "--record", "none"
    )
    assert "no earlier record" in first
    second = run("--until", "2026-12-20T13:00:00Z", "--record", "skip proven steps")
    # The second window starts where the first ended: one cycle of 10 minutes, nothing new proven.
    assert "minutes_per_cycle: 30.0 -> 10.0" in second
    assert "proven: 1 -> 0" in second
    history = run("--history", "5")
    assert history.count("\n") == 2
    assert "skip proven steps" in history
    assert "no cycle recorded" in run("--history", "0")


def test_missing_cpu_history_reads_unknown_not_zero(cache, tmp_path):
    by_hand = row("hand", "2026-12-20T18:00:00Z")
    path = ledger(tmp_path, [row("new", "2026-12-20T10:20:00Z"), by_hand])
    got = ps.stats(cache, path, None, SINCE, UNTIL)
    assert got["quiet_hours_without_proof"] is None
    assert got["cycles"] == 2
    assert got["red_cycles"] == 1
    assert got["cycle_minutes"] == 40.0
    assert (got["proven"], got["proven_by_cycles"]) == (2, 1)
    assert got["proven_per_cycle_hour"] == 1.5
    assert "unknown" in ps.render(got)


def test_a_checkout_without_a_cycle_log_is_refused_not_counted_as_zero(tmp_path, capsys):
    assert ps.main(["--root", str(tmp_path)]) == 2
    out, err = capsys.readouterr()
    assert out == ""
    assert err.startswith("VACUOUS: no proof cycle log")
