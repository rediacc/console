"""Tests for rediacc_ci.ops.backup_maintenance_proof on fixture event_log rows: no network. Each clause has a control in which the rows break that one thing and the run must name it."""

from __future__ import annotations

import datetime
import json
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import backup_maintenance_proof as bmp
from rediacc_ci.proof import live_tier as LT

NOW = datetime.datetime(2026, 12, 22, 12, 30, tzinfo=datetime.UTC)
SUB = "sub-00000000"


def row(hours_ago: float, kind: str, sub: str | None = SUB, **data: object) -> dict:
    at = NOW - datetime.timedelta(hours=hours_ago)
    return {
        "timestamp": at.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "type": kind,
        "subscription_id": sub,
        "data": json.dumps(data),
    }


def healthy(skip: dict[str, set[int]] | None = None) -> list[dict]:
    """30 hourly runs of every phase and two daily sweeps; `skip` drops a phase from the runs of the given ages."""
    rows = [
        row(
            h,
            bmp.RUN_EVENT,
            phases=[p for p in bmp.STORE_PHASES if h not in (skip or {}).get(p, set())],
        )
        for h in range(30)
    ]
    rows += [row(9.5, bmp.SWEEP_EVENT, None), row(33.5, bmp.SWEEP_EVENT, None)]
    return rows


def test_a_healthy_day_holds_and_reports_every_phase() -> None:
    report, failed = bmp.judge(healthy(), NOW)
    assert failed == []
    for phase in bmp.STORE_PHASES:
        assert any(
            "phase %s: 25 runs, longest gap 1.0 h, span 25.0 h" % phase in line for line in report
        ), report


def test_a_phase_missing_for_hours_is_starved() -> None:
    _, failed = bmp.judge(healthy({"chunk-gc": set(range(3, 9))}), NOW)
    assert any("phase chunk-gc starved: longest gap 7.0 h" in line for line in failed), failed
    assert len(failed) == 1


def test_a_phase_that_never_ran_is_starved() -> None:
    _, failed = bmp.judge(healthy({"verify-sample": set(range(30))}), NOW)
    assert failed == ["subscription sub-0000 phase verify-sample never ran in the window: starved"]


def test_records_shorter_than_a_day_fail_on_their_span() -> None:
    rows = [
        r
        for r in healthy()
        if r["timestamp"] >= "2026-12-22T00:00:00Z" or r["type"] != bmp.RUN_EVENT
    ]
    _, failed = bmp.judge(rows, NOW)
    assert any("shorter than 24 h" in line for line in failed), failed


@pytest.mark.parametrize(
    ("sweeps", "needle"),
    [
        ([], "not recorded at all"),
        ([40.0], "did not run daily"),
        ([1.0, 30.0], "did not run daily"),
    ],
)
def test_the_audit_sweep_must_run_daily(sweeps: list[float], needle: str) -> None:
    rows = [r for r in healthy() if r["type"] == bmp.RUN_EVENT]
    rows += [row(h, bmp.SWEEP_EVENT, None) for h in sweeps]
    _, failed = bmp.judge(rows, NOW)
    assert len(failed) == 1, failed
    assert needle in failed[0]


def test_a_failed_phase_fails_and_a_budget_stop_is_reported() -> None:
    rows = [
        *healthy(),
        row(2, bmp.FAILED_EVENT, phase="verify-heads"),
        row(3, bmp.BUDGET_EVENT, phase="chunk-gc"),
    ]
    report, failed = bmp.judge(rows, NOW)
    assert len(failed) == 1, failed
    assert "phase verify-heads failed" in failed[0]
    assert any("phase chunk-gc stopped on its budget" in line for line in report)


def test_quiet_event_log_is_no_proof_that_a_phase_ran() -> None:
    """What the account records today: the sweeps and nothing of a clean maintenance run."""
    _, failed = bmp.judge([row(9.5, bmp.SWEEP_EVENT, None)], NOW)
    assert any("no run of any phase is recorded" in line for line in failed), failed


def test_every_clause_is_listed_when_all_fail() -> None:
    rows = [row(2, bmp.FAILED_EVENT, phase="chunk-gc")]
    _, failed = bmp.judge(rows, NOW)
    assert len(failed) == 3, failed


def test_the_phases_are_the_account_services() -> None:
    source = paths.from_root("private/account/src/services/backup-gc.service.ts")
    if not source.exists():
        pytest.skip("private/account is not checked out")
    block = re.search(
        r"const STORE_PHASES = \[(.*?)\] as const", source.read_text("utf-8"), re.DOTALL
    )
    assert block
    assert tuple(re.findall(r"'([a-z-]+)'", block.group(1))) == bmp.STORE_PHASES


def test_the_read_is_one_select_over_fixed_names() -> None:
    sql = bmp.sql_for(NOW)
    assert sql.startswith("SELECT ")
    assert ";" not in sql
    assert "timestamp >= '2026-12-20T12:30:00Z'" in sql


def test_main_reads_and_sets_the_exit_code(capsys: pytest.CaptureFixture[str]) -> None:
    assert bmp.main(["--config", "eu-bench"], query=lambda _sql: healthy(), now=NOW) == 0
    assert bmp.main(["--config", "eu-bench"], query=lambda _sql: [], now=NOW) == 1
    assert bmp.main(["--config", "rediacc"], query=lambda _sql: [], now=NOW) == 2
    capsys.readouterr()


def test_the_registry_check_runs_this_module_on_the_bench_config() -> None:
    check = LT.registry()["backup-maintenance"]
    (run,) = LT.expand(check, "bench")
    assert run.argv == ("python3", "-m", bmp.SELF, "--config", "eu-bench")
    assert set(check.surfaces) == {"account", "account-worker"}
