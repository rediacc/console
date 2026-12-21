"""The gate run's stall watchdog (land queue speed round 1).

Batch 2875 (2026-12-21) ran `ci --only <129 gates>` for the whole 5400 s check bound and settled no gate at all; `_gate_cycle` never reruns a timed-out run and the runner's output was thrown away, so 90 minutes went by and nothing said why. A run that settles no gate within `GATE_STALL` is now stopped and run once more, and every run's stdout and stderr are copied to a log under the queue's log dir.
"""

from __future__ import annotations

import json
import subprocess
import sys
import time

import pytest

from rediacc_ci.dev import land_delta
from rediacc_ci.dev import land_queue as lq
from rediacc_ci.dev import worktree_land_run as run

STUB = r"""
import json, pathlib, sys, time

cfg = json.loads(pathlib.Path(__file__).with_suffix(".json").read_text())
args = sys.argv[1:]
ids = args[args.index("--only") + 1].split(",")
report = args[args.index("--report-file") + 1]
count = pathlib.Path(cfg["count"])
n = int(count.read_text()) if count.exists() else 0
count.write_text(str(n + 1))
mode = cfg["modes"][min(n, len(cfg["modes"]) - 1)]
print("stub run %d mode %s" % (n + 1, mode))
print("stub stderr line of run %d" % (n + 1), file=sys.stderr)
sys.stdout.flush()
sys.stderr.flush()


def row(doc, how="a"):
    with open(report, how) as handle:
        handle.write(json.dumps(doc) + "\n")


row({"t": "run", "v": 1, "planned": ids}, "w")
if mode == "never":
    time.sleep(60)
for k, gate in enumerate(ids):
    if mode == "slow":
        time.sleep(0.3 if k == 0 else 1.2)
    row({"t": "gate", "id": gate, "gate": True, "status": "ok", "ms": 1, "findings": None})
row({"t": "end", "exitCode": 0, "wallMs": 1})
print(json.dumps({"exitCode": 0, "gates": [{"id": g, "status": "ok"} for g in ids]}))
"""


@pytest.fixture
def live(tmp_path):
    root = tmp_path / "live"
    root.mkdir()
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    return root


def stub_gates(tmp_path, live, modes, lines):
    script = tmp_path / "stub_runner.py"
    script.write_text(STUB)
    count = tmp_path / "runs.count"
    script.with_suffix(".json").write_text(json.dumps({"count": str(count), "modes": modes}))
    commands = run.GateCommands("", "%s %s" % (sys.executable, script), "", "", "", "")

    def runs():
        return int(count.read_text()) if count.exists() else 0

    return run.Gates(live, commands, lines.append), runs


def test_a_run_that_settles_no_gate_is_cut_at_the_stall_bound_and_run_once_more(
    tmp_path, live, monkeypatch
):
    monkeypatch.setattr(run, "GATE_STALL", 0.5)
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["never", "fast"], lines)
    began = time.monotonic()
    cycle, verdicts, _findings, cut = run._gate_cycle(
        gates, ["g1", "g2"], land_delta.Base(), {}, lines.append
    )
    assert time.monotonic() - began < 30, "the stalled run was not cut"
    assert runs() == 2, lines
    assert gates.cycle_runs == 2
    assert verdicts == {"g1": "ok", "g2": "ok"}, lines
    assert cycle.green == ("g1", "g2"), cycle
    assert cycle.unjudged == (), cycle
    assert cut == set(), "the second run finished, so its verdicts judge and persist"
    assert any("stalled" in line and "run once more" in line for line in lines), lines


def test_a_run_that_stalls_twice_stays_unjudged_with_no_third_run(tmp_path, live, monkeypatch):
    monkeypatch.setattr(run, "GATE_STALL", 0.5)
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["never"], lines)
    cycle, _verdicts, _findings, _cut = run._gate_cycle(
        gates, ["g1"], land_delta.Base(), {}, lines.append
    )
    assert runs() == 2, lines
    assert cycle.unjudged == ("g1",), cycle
    assert not cycle.new_red, cycle
    assert any("no third run" in line for line in lines), lines


def test_control_a_run_that_settles_slowly_is_never_cut(tmp_path, live, monkeypatch):
    """The first row comes before the bound, the rest well after it: the watchdog only asks whether the run settled anything."""
    monkeypatch.setattr(run, "GATE_STALL", 0.5)
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["slow"], lines)
    result = gates.run_only(["g1", "g2", "g3"])
    assert runs() == 1, lines
    assert result.finished, result
    assert not result.stalled, result
    assert result.verdicts == {"g1": "ok", "g2": "ok", "g3": "ok"}, result


def test_the_runner_output_is_copied_to_the_queue_log_dir(tmp_path, live, monkeypatch):
    monkeypatch.setattr(run, "GATE_STALL", 0.5)
    lines: list[str] = []
    gates, _runs = stub_gates(tmp_path, live, ["never", "fast"], lines)
    run._gate_cycle(gates, ["g1"], land_delta.Base(), {}, lines.append)
    folder = run.land_lock_path(live).with_name(run.GATES_LOG_DIR)
    logs = sorted(folder.glob("gates.*.log"))
    assert len(logs) == 2, logs
    first = logs[0].read_text()
    assert "stub run 1 mode never" in first, first
    assert "[err] stub stderr line of run 1" in first, first
    assert "== stopped: stalled" in first, first
    assert "stub run 2 mode fast" in logs[1].read_text()
    assert any(str(logs[0]) in line for line in lines), lines


def test_the_gate_logs_are_pruned_to_the_newest(live, monkeypatch):
    monkeypatch.setattr(run, "GATES_LOG_KEEP", 3)
    folder = run.land_lock_path(live).with_name(run.GATES_LOG_DIR)
    folder.mkdir(parents=True)
    for n in range(5):
        (folder / ("gates.2026010%dT000000Z.1.0.log" % n)).write_text("x")
    fresh = run.gates_log_path(live)
    left = sorted(p.name for p in folder.glob("gates.*.log"))
    assert left == ["gates.20260103T000000Z.1.0.log", "gates.20260104T000000Z.1.0.log"], left
    assert not fresh.exists()


def test_the_batch_gate_runs_carry_the_run_weight():
    """The batch's gate runs register with the core grant at weight 16 (core_lease.py reads REDIACC_RUN_WEIGHT), beside the scope's CPU weight."""
    assert run.GATES.only.startswith("REDIACC_SCOPE_CPU_WEIGHT=1000 REDIACC_RUN_WEIGHT=16 ")
    assert run.GATES.pinned.startswith("REDIACC_SCOPE_CPU_WEIGHT=1000 REDIACC_RUN_WEIGHT=16 ")


def test_control_the_queue_floor_carries_no_run_weight(tmp_path, monkeypatch):
    """A lease's floor keeps the default weight: its command line and environment name no REDIACC_RUN_WEIGHT."""
    monkeypatch.delenv("REDIACC_RUN_WEIGHT", raising=False)
    seen: dict = {}

    def fake_run(argv, **kw):
        seen["argv"], seen["env"] = argv, kw.get("env")
        return subprocess.CompletedProcess(argv, 0, "", "")

    monkeypatch.setattr(lq.subprocess, "run", fake_run)
    lq.default_floor(tmp_path)
    assert not any("REDIACC_RUN_WEIGHT" in str(a) for a in seen["argv"]), seen
    assert "REDIACC_RUN_WEIGHT" not in (seen["env"] or {}), seen
