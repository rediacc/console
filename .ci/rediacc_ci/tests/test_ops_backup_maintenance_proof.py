"""Tests for rediacc_ci.ops.backup_maintenance_proof on fixture event_log rows: no network. Each clause has a control in which the rows break that one thing and the run must name it."""

from __future__ import annotations

import datetime
import json
import re
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import backup_maintenance_proof as bmp
from rediacc_ci.proof import live_tier as LT

if TYPE_CHECKING:
    import pathlib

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


def records(
    ages: range | list[int],
    skip: dict[str, set[int]] | None = None,
    sub: str = SUB,
    turns: dict[str, str] | None = None,
) -> list[dict]:
    """The day rows of one visit at each age in hours; `skip` records a phase as refused on those ages, `turns` names what a phase's turn was (default `ran`)."""
    days: dict[str, dict] = {}
    first: dict[str, int] = {}
    for h in sorted(ages, reverse=True):
        at = NOW - datetime.timedelta(hours=h)
        day = at.date().isoformat()
        first.setdefault(day, h)
        data = days.setdefault(day, {"day": day, "storeId": "home", "visits": 0, "phases": {}})
        data["visits"] += 1
        for phase in bmp.STORE_PHASES:
            turn = (turns or {}).get(phase, "ran")
            if h in (skip or {}).get(phase, set()):
                turn = "budget"
            data["phases"].setdefault(phase, {}).setdefault(turn, []).append(
                at.hour * 60 + at.minute
            )
    return [row(first[day], bmp.RUN_EVENT, sub, **data) for day, data in days.items()]


SWEEPS = [row(9.5, bmp.SWEEP_EVENT, None), row(33.5, bmp.SWEEP_EVENT, None)]


def healthy(skip: dict[str, set[int]] | None = None) -> list[dict]:
    """30 hourly visits of every phase and two daily sweeps."""
    return [*records(range(30), skip), *SWEEPS]


def test_a_healthy_day_holds_and_reports_every_phase() -> None:
    report, failed = bmp.judge(healthy(), NOW)
    assert failed == []
    for phase in bmp.STORE_PHASES:
        assert any(
            "phase %s: 25 ran, 0 not due, 0 refused" % phase in line and "longest gap 1.0 h" in line
            for line in report
        ), report
    assert any("visits span 29.0 h" in line for line in report), report


def test_one_missed_visit_is_not_starvation() -> None:
    _, failed = bmp.judge(healthy({"chunk-gc": {5}}), NOW)
    assert failed == []


def test_two_missed_visits_in_a_row_are() -> None:
    _, failed = bmp.judge(healthy({"chunk-gc": {5, 6}}), NOW)
    assert len(failed) == 1, failed
    assert "phase chunk-gc starved: longest gap 3.0 h" in failed[0]


def test_a_phase_refused_for_hours_is_starved() -> None:
    _, failed = bmp.judge(healthy({"chunk-gc": set(range(3, 9))}), NOW)
    assert len(failed) == 1, failed
    assert "phase chunk-gc starved: longest gap 7.0 h" in failed[0]


def test_a_phase_refused_since_the_first_record_is_starved() -> None:
    _, failed = bmp.judge(healthy({"verify-sample": set(range(4, 30))}), NOW)
    assert any("phase verify-sample starved: longest gap 21.0 h" in line for line in failed), failed


def test_a_phase_that_never_had_a_turn_is_starved() -> None:
    _, failed = bmp.judge(healthy({"verify-sample": set(range(30))}), NOW)
    assert (
        "subscription sub-0000 store home phase verify-sample never had a turn: starved" in failed
    )


def test_nothing_due_is_a_turn() -> None:
    quiet = records(range(30), turns={"verify-reconcile": "notDue"})
    ran_once = records(range(30), sub="sub-other000")
    report, failed = bmp.judge([*quiet, *ran_once, *SWEEPS], NOW)
    assert failed == []
    assert any("phase verify-reconcile: 0 ran, 25 not due" in line for line in report), report


def test_a_phase_that_only_ever_had_nothing_due_is_no_proof_it_runs() -> None:
    rows = [*records(range(30), turns={"chunk-gc": "notDue"}), *SWEEPS]
    _, failed = bmp.judge(rows, NOW)
    assert failed == ["phase chunk-gc ran for no subscription in the read"]


def test_records_shorter_than_a_day_fail_on_their_span() -> None:
    _, failed = bmp.judge([*records(range(12)), *SWEEPS], NOW)
    assert failed == ["no subscription's visits span 24 h: the longest is 11.0 h"]


def test_a_new_subscription_beside_a_full_one_holds() -> None:
    _, failed = bmp.judge([*healthy(), *records(range(3), sub="sub-new00000")], NOW)
    assert failed == []


def test_a_subscription_whose_backup_data_was_deleted_is_not_judged() -> None:
    gone = records(range(30, 60), sub="sub-gone0000")
    deleted = row(29.5, bmp.DELETED_EVENT, "sub-gone0000", reason="retention_sweep")
    report, failed = bmp.judge([*healthy(), *gone, deleted], NOW)
    assert failed == []
    assert any("sub-gone store home: backup data deleted" in line for line in report), report
    _, starved = bmp.judge([*healthy(), *gone], NOW)
    assert starved, "without the deletion the silence is starvation"


def test_turns_dated_after_now_are_not_counted() -> None:
    """The bench test route runs maintenance at a chosen instant, and a drill picks a future one."""
    ahead = records([-2, -1])
    _, failed = bmp.judge([*ahead, *records(range(5, 30)), *SWEEPS], NOW)
    assert any("starved: longest gap 5.0 h" in line for line in failed), failed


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


def _account_service() -> str:
    source = paths.from_root("private/account/src/services/backup-gc.service.ts")
    assert source.is_file(), "%s is missing: git submodule update --init private/account" % source
    return source.read_text("utf-8")


def test_the_phases_are_the_account_services() -> None:
    block = re.search(r"const STORE_PHASES = \[(.*?)\] as const", _account_service(), re.DOTALL)
    assert block
    assert tuple(re.findall(r"'([a-z-]+)'", block.group(1))) == bmp.STORE_PHASES


def test_the_names_are_the_account_services() -> None:
    text = _account_service()
    assert "const BACKUP_MAINTENANCE_RUN_EVENT = '%s'" % bmp.RUN_EVENT in text
    union = re.search(r"type PhaseTurn = ([^;]+);", text)
    assert union
    assert set(re.findall(r"'([A-Za-z]+)'", union.group(1))) == {*bmp.SERVED, *bmp.UNSERVED}


def test_a_missing_account_tree_names_the_command_that_fetches_it(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setattr(paths, "from_root", lambda *_parts: tmp_path / "absent.ts")
    for check in (
        test_the_phases_are_the_account_services,
        test_the_names_are_the_account_services,
    ):
        with pytest.raises(AssertionError, match="git submodule update --init private/account"):
            check()


def test_the_read_is_one_select_over_fixed_names() -> None:
    sql = bmp.sql_for(NOW)
    assert sql.startswith("SELECT ")
    assert ";" not in sql
    assert "timestamp >= '2026-12-19T12:30:00Z'" in sql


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
