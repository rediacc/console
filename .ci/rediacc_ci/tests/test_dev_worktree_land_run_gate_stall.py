"""The gate run's stall watchdog (land queue speed round 1).

Batch 2875 (2026-12-21) ran `ci --only <129 gates>` for the whole 5400 s check bound and settled no gate at all; `_gate_cycle` never reruns a timed-out run and the runner's output was thrown away, so 90 minutes went by and nothing said why. A run that settles no gate within `GATE_STALL` is now stopped and run once more, and every run's stdout and stderr are copied to a log under the queue's log dir.
"""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys
import time

import pytest

from rediacc_ci import core_lease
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
LEASE = "ci-runner: core lease: machine-wide broker, 16 of 16 token(s) free at start, 1 run(s) registered, this run's weight 16 of 16"
if mode == "lease_hang":
    print(LEASE, file=sys.stderr, flush=True)
    time.sleep(60)
if mode == "lease_go":
    print(LEASE, file=sys.stderr, flush=True)
    print("  ..    %s   started at 0.1s, limit 300.0s" % ids[0], file=sys.stderr, flush=True)
    time.sleep(1.5)
if mode == "selftest_slow":
    time.sleep(1.5)
    print(LEASE, file=sys.stderr, flush=True)
    print("ci-runner: pid 4242; `kill -TERM 4242` stops this run without a receipt", file=sys.stderr, flush=True)
if mode.startswith("queued"):
    print("core_lease: waiting for this full run's turn: a full push run is going; 0 ahead in the queue", file=sys.stderr, flush=True)
    time.sleep(2)
    print("core_lease: waiting for this full run's turn: the next full run is starting; 0 ahead in the queue", file=sys.stderr, flush=True)
    time.sleep(1)
    print("core_lease: this full run's turn came after 3 s", file=sys.stderr, flush=True)
if mode in ("never", "queued_never"):
    time.sleep(60)
if mode == "late":
    time.sleep(1.5)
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


def test_the_wait_for_the_full_run_turn_counts_against_no_bound(tmp_path, live, monkeypatch):
    """A landing's gate run may wait a whole push check long before its first gate starts; cut as stalled, it left its gates unjudged."""
    monkeypatch.setattr(run, "GATE_STALL", 1.0)
    monkeypatch.setattr(run, "CHECK_TIMEOUT", 2.5)
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["queued"], lines)
    result = gates.run_only(["g1"])
    assert runs() == 1, lines
    assert (result.finished, result.verdicts) == (True, {"g1": "ok"}), result
    # CONTROL: once its turn came, a run that settles nothing is cut as before.
    other = tmp_path / "other"
    other.mkdir()
    gates, _runs = stub_gates(other, live, ["queued_never"], lines)
    began = time.monotonic()
    result = gates.run_only(["g1"])
    assert result.stalled, result
    assert 3.0 < time.monotonic() - began < 30


def test_every_gate_run_of_a_landing_waits_its_turn(live, monkeypatch):
    """The checkout form as well as the pinned one, for a batch and for a single lease, or a landing overlaps a push check."""
    real = run.GATES
    queue = live / run.CORE_LEASE_REL
    queue.parent.mkdir(parents=True)
    queue.touch()
    ran: list[str] = []

    def record(_live, command, *_a, **_kw):
        ran.append(command)
        return subprocess.CompletedProcess([], 0, '{"exitCode": 0, "gates": []}', "")

    monkeypatch.setattr(run, "_gate_bash", record)
    gates = run.Gates(live, real._replace(lock="", exempt=""), lambda _line: None)
    gates.run_only(["g1"])
    gates.run_only(["g1"], at="abc")
    listed = subprocess.CompletedProcess([], 0, '{"ids": ["g1"]}', "")
    monkeypatch.setattr(run, "_bash", lambda *_a, **_kw: listed)
    ran.append(run.landing_narrow(live, "npm run ci -- --narrow", gates.commands, print, ["a"]))
    unread = subprocess.CompletedProcess([], 1, "", "broken")
    monkeypatch.setattr(run, "_bash", lambda *_a, **_kw: unread)
    ran.append(run.landing_narrow(live, "npm run ci -- --narrow", gates.commands, print, ["a"]))
    assert len(ran) == 4
    for command in ran:
        assert "core_lease.py full-run --kind land -- " in command, command
    # The solo reruns of single gates run side by side in one scope and take no turn (land_confirm.py reads `only`).
    assert "full-run" not in real.only


def test_the_queued_form_of_a_gate_run_starts_with_its_assignments(tmp_path):
    """`full-run` takes a command, and the `only` form starts with `NAME=value`: `env` reads them."""
    env = {**os.environ, core_lease.DIR_ENV: str(tmp_path / "pool")}
    env.pop(core_lease.FULL_RUN_HELD_ENV, None)
    root = pathlib.Path(core_lease.__file__).resolve().parents[2]
    probe = "%sREDIACC_RUN_WEIGHT=16 sh -c 'echo $REDIACC_RUN_WEIGHT'" % run.GATES.turn
    done = subprocess.run(
        ["bash", "-c", probe], cwd=root, env=env, capture_output=True, text=True, check=False
    )
    assert (done.returncode, done.stdout) == (0, "16\n"), done.stderr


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


def plant_durations(live, walls_ms):
    path = live / run.GATE_DURATIONS_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps({"gates": {g: {"ewma": ms, "recent": [ms]} for g, ms in walls_ms.items()}}),
        encoding="utf-8",
    )


def test_a_run_of_one_gate_expected_at_1800_s_is_not_cut_at_600_s(live, monkeypatch):
    monkeypatch.setattr(run, "GATE_STALL", 600.0)
    plant_durations(live, {"check:ci-account-server": 1_800_000, "check:fast": 2_000})
    assert run.stall_bound(live, ["check:ci-account-server"]) == 2700.0
    assert run.stall_bound(live, ["check:fast"]) == 600.0, "a fast run keeps the floor"


def test_a_run_whose_slow_gate_settles_after_the_floor_is_not_cut(tmp_path, live, monkeypatch):
    """Scaled down: a floor of 0.5 s and a gate expected at 2 s give a 3 s bound, and the first row at 1.5 s is inside it. Red with one fixed bound for every run."""
    monkeypatch.setattr(run, "GATE_STALL", 0.5)
    plant_durations(live, {"g-slow": 2_000})
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["late"], lines)
    result = gates.run_only(["g-slow"])
    assert runs() == 1, lines
    assert result.finished, result
    assert not result.stalled, result


def test_control_a_run_of_short_gates_that_settles_nothing_is_still_cut(
    tmp_path, live, monkeypatch
):
    monkeypatch.setattr(run, "GATE_STALL", 0.5)
    plant_durations(live, {"g1": 100, "g2": 200})
    lines: list[str] = []
    gates, _runs = stub_gates(tmp_path, live, ["never"], lines)
    began = time.monotonic()
    result = gates.run_only(["g1", "g2"])
    assert time.monotonic() - began < 30
    assert result.stalled, result


def test_an_unmeasured_slow_gate_counts_its_budget_or_the_unmeasured_ceiling(live, monkeypatch):
    monkeypatch.setattr(run, "GATE_STALL", 600.0)
    (live / "lock.json").write_text(
        json.dumps(
            [
                {"id": "check:budgeted", "slow": True, "budgetS": 900},
                {"id": "check:bare-slow", "slow": True},
                {"id": "check:fast"},
            ]
        ),
        encoding="utf-8",
    )
    assert run.stall_bound(live, ["check:budgeted"], "lock.json") == 1350.0
    assert (
        run.stall_bound(live, ["check:bare-slow"], "lock.json")
        == 1.5 * run.GATE_STALL_UNMEASURED_SLOW
    )
    assert run.stall_bound(live, ["check:fast"], "lock.json") == 600.0


def test_a_run_that_prints_its_lease_line_and_starts_nothing_is_cut_at_the_start_bound(
    tmp_path, live, monkeypatch
):
    """Batches 2875 and 2910: the lease line, then no `ci-runner: pid` and no `started at` line. The start bound (0.5 s here) cuts it long before the slow-gate stall bound (30 s here), and the single rerun applies."""
    monkeypatch.setattr(run, "GATE_STALL", 30.0)
    monkeypatch.setattr(run, "GATE_START", 0.5, raising=False)
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["lease_hang", "fast"], lines)
    began = time.monotonic()
    cycle, verdicts, _findings, _cut = run._gate_cycle(
        gates, ["g1"], land_delta.Base(), {}, lines.append
    )
    assert time.monotonic() - began < 15, (
        "the run stalled at its start was not cut at the start bound"
    )
    assert runs() == 2, lines
    assert verdicts == {"g1": "ok"}, lines
    assert cycle.green == ("g1",), cycle
    assert any("core lease line" in line and "REDIACC_LAND_GATE_START" in line for line in lines), (
        lines
    )


def test_control_a_run_that_starts_a_gate_soon_after_the_lease_line_is_not_cut(
    tmp_path, live, monkeypatch
):
    monkeypatch.setattr(run, "GATE_STALL", 30.0)
    monkeypatch.setattr(run, "GATE_START", 0.5, raising=False)
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["lease_go"], lines)
    result = gates.run_only(["g1"])
    assert runs() == 1, lines
    assert result.finished, result
    assert not result.stalled, result


def test_control_a_slow_selftest_before_the_lease_line_does_not_count(tmp_path, live, monkeypatch):
    monkeypatch.setattr(run, "GATE_STALL", 30.0)
    monkeypatch.setattr(run, "GATE_START", 0.5, raising=False)
    lines: list[str] = []
    gates, runs = stub_gates(tmp_path, live, ["selftest_slow"], lines)
    result = gates.run_only(["g1"])
    assert runs() == 1, lines
    assert result.finished, result
    assert not result.stalled, result


# THE GUARD CHECK'S BASE (2026-12-22): check:ci-guard-mutations-hooks runs only the guards a change reaches, counted from CI_RUNNER_BASE or else from the last push. The branch held 7,100 unpushed commits, so every batch ran all 114 guards, a third of all check CPU.
GUARD = "check:ci-guard-mutations-hooks"


def _base_seen(tmp_path, live, marker, ids=(GUARD,), at=""):
    """The CI_RUNNER_BASE the gate run saw ("" for none)."""
    seen = tmp_path / "base.seen"
    seen.unlink(missing_ok=True)
    # A program of its own, as npm is: the shell expands its own line before the assignment in front of it counts.
    command = "printenv CI_RUNNER_BASE > %s; true" % seen
    gates = run.Gates(live, run.GateCommands("", command, "", "", "", command), lambda _l: None)
    gates.scope_to(marker)
    gates.run_only(list(ids), at=at)
    return seen.read_text().strip()


@pytest.mark.parametrize(
    ("marker", "base"),
    [
        (land_delta.Marker("a" * 40, {GUARD: "ok"}), "a" * 40),
        (land_delta.Marker("a" * 40, {GUARD: "ok"}, {}, "b" * 40, {GUARD: "ok"}), "b" * 40),
        (land_delta.Marker("a" * 40, {GUARD: "ok"}, {}, "b" * 40, {}), "a" * 40),
        (land_delta.Marker("a" * 40, {GUARD: "fail"}), ""),
        (land_delta.Marker("a" * 40, {GUARD: "ok"}, {}, "b" * 40, {GUARD: "fail"}), ""),
        (land_delta.Marker("a" * 40, {"check:other": "ok"}), ""),
        (land_delta.Marker(), ""),
    ],
    ids=["green", "newer pair", "pair names none", "red", "red since", "unread", "no marker"],
)
def test_the_guard_check_counts_its_change_from_the_last_green_commit(
    tmp_path, live, monkeypatch, marker, base
):
    monkeypatch.delenv("CI_RUNNER_BASE", raising=False)
    assert _base_seen(tmp_path, live, marker) == base


def test_control_a_run_without_the_guard_check_and_a_pinned_base_run_name_no_base(
    tmp_path, live, monkeypatch
):
    monkeypatch.delenv("CI_RUNNER_BASE", raising=False)
    marker = land_delta.Marker("a" * 40, {GUARD: "ok"})
    assert _base_seen(tmp_path, live, marker, ids=("check:other",)) == ""
    assert _base_seen(tmp_path, live, marker, at="c" * 40) == ""
