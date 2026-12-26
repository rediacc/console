"""Tests for the `decide` on-premise suite and its comparison of the decision table's executor rows (PLAN-rmcp-decide.md box D-OP-L1).

The rows come from the REAL decision table and case file, so a row added or renamed there moves these tests. The controls are a run that copies a flipped expectation, a run that stops early and a run whose bench answer differs from the on-premise one: each must be reported.
"""

from __future__ import annotations

import json
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.testrun import onprem_suites
from rediacc_ci.testrun.onprem_scenarios import Context
from rediacc_ci.testrun.onprem_suites import decide

if TYPE_CHECKING:
    import pathlib


@pytest.fixture(scope="module")
def expected() -> tuple[dict[str, tuple[str, str]], dict[str, tuple[str, str]]]:
    return decide.expectations(paths.repo_root())


def run_of(
    target: str,
    wanted: dict[str, tuple[str, str]],
    controls: dict[str, tuple[str, str]],
    observed: dict[str, tuple[str, str]] | None = None,
) -> dict:
    """A run document holding every executor row at its expectation and every control at the opposite answer."""
    rows = dict(wanted)
    rows.update(dict.fromkeys(controls, ("deny", "NEVER_SAID")))
    rows.update(observed or {})
    return {
        "target": target,
        "rows": [{"id": i, "verdict": v, "code": c} for i, (v, c) in sorted(rows.items())],
    }


def test_the_table_yields_executor_rows_deviations_and_controls(expected) -> None:
    wanted, controls = expected
    assert len(wanted) >= 10
    assert len(controls) == 3
    # The one deliberate executor deviation is held to the case file's answer, not the table row's.
    assert wanted["null-human-owner-grand"] == ("deny", "GRAND_REPO_DENIED")


def test_two_agreeing_runs_compare_with_zero_mismatches_and_both_counts(expected) -> None:
    wanted, controls = expected
    report = decide.compare(
        run_of("onprem", wanted, controls), run_of("bench", wanted, controls), wanted, controls
    )
    assert report["mismatches"] == []
    assert report["rows_onprem"] == report["rows_bench"] == len(wanted) + len(controls)
    assert report["executor_rows"] == len(wanted)


def test_a_bench_answer_that_differs_from_the_onprem_one_is_named(expected) -> None:
    wanted, controls = expected
    row = "restr-human-explicit-deny"
    bench = run_of("bench", wanted, controls, {row: ("allow", "ALLOWED")})
    report = decide.compare(run_of("onprem", wanted, controls), bench, wanted, controls)
    text = "\n".join(report["mismatches"])
    assert "bench run: row %s answered allow/ALLOWED" % row in text
    assert "row %s: onprem answered" % row in text


def test_a_run_that_reproduces_a_flipped_control_is_copying(expected) -> None:
    wanted, controls = expected
    control = next(iter(controls))
    copied = run_of("onprem", wanted, controls, {control: controls[control]})
    report = decide.compare(copied, run_of("bench", wanted, controls), wanted, controls)
    assert any("copying and not observing" in m and control in m for m in report["mismatches"])


def test_a_run_that_stopped_early_is_not_a_pass(expected) -> None:
    wanted, controls = expected
    short = run_of("bench", wanted, controls)
    short["rows"] = [r for r in short["rows"] if not r["id"].startswith("control-")][:3]
    report = decide.compare(run_of("onprem", wanted, controls), short, wanted, controls)
    assert any(m.startswith("bench run lacks executor rows") for m in report["mismatches"])
    assert any("lacks control row" in m for m in report["mismatches"])


def test_an_unknown_row_is_named(expected) -> None:
    wanted, controls = expected
    stray = run_of("onprem", wanted, controls, {"no-such-row": ("allow", "ALLOWED")})
    report = decide.compare(stray, run_of("bench", wanted, controls), wanted, controls)
    assert any("unknown rows: no-such-row" in m for m in report["mismatches"])


def test_a_duplicate_or_malformed_row_is_a_usage_error(expected) -> None:
    wanted, controls = expected
    run = run_of("onprem", wanted, controls)
    run["rows"].append(dict(run["rows"][0]))
    with pytest.raises(decide.CompareError, match="twice"):
        decide.compare(run, run_of("bench", wanted, controls), wanted, controls)
    with pytest.raises(decide.CompareError, match="malformed"):
        decide.compare({"rows": [{"id": "x"}]}, run_of("bench", wanted, controls), wanted, controls)
    with pytest.raises(decide.CompareError, match="no rows list"):
        decide.compare({}, run_of("bench", wanted, controls), wanted, controls)


def write(path: pathlib.Path, run: object) -> str:
    path.write_text(json.dumps(run), encoding="utf-8")
    return str(path)


def cli(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.testrun.onprem_suites.decide", *args],
        capture_output=True,
        text=True,
        check=False,
        cwd=paths.repo_root(),
        env={"PYTHONPATH": ".ci", "PATH": "/usr/bin:/bin"},
    )


def test_the_command_exits_0_with_both_counts_on_agreement(
    tmp_path: pathlib.Path, expected
) -> None:
    wanted, controls = expected
    done = cli(
        "compare",
        write(tmp_path / "a.json", run_of("onprem", wanted, controls)),
        write(tmp_path / "b.json", run_of("bench", wanted, controls)),
    )
    assert done.returncode == 0, done.stderr
    report = json.loads(done.stdout)
    assert report["mismatches"] == []
    assert report["rows_onprem"] == report["rows_bench"] == len(wanted) + len(controls)


def test_the_command_exits_1_on_a_mismatch_and_2_on_usage(tmp_path: pathlib.Path, expected) -> None:
    wanted, controls = expected
    good = write(tmp_path / "a.json", run_of("onprem", wanted, controls))
    bad = write(
        tmp_path / "b.json",
        run_of("bench", wanted, controls, {"scope-in": ("deny", "POLICY_DENIED")}),
    )
    assert cli("compare", good, bad).returncode == 1
    assert cli("compare", good).returncode == 2
    assert cli("compare", good, str(tmp_path / "missing.json")).returncode == 2


def test_a_malformed_case_or_table_is_a_usage_error_not_a_traceback(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, expected, capsys
) -> None:
    wanted, controls = expected
    good = write(tmp_path / "a.json", run_of("onprem", wanted, controls))
    for table, cases in (
        ({"rows": []}, {"cases": [{"surfaces": ["executor"]}]}),  # a case without its `row`
        (
            {"rows": [{"id": "r1"}]},
            {"cases": [{"row": "r1", "surfaces": ["executor"]}]},
        ),  # a row without `expect`
    ):
        root = tmp_path / f"root{len(table['rows'])}"
        for rel, body in ((decide.TABLE, table), (decide.CASES, cases)):
            target = root / rel
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(json.dumps(body), encoding="utf-8")
        monkeypatch.setattr(paths, "repo_root", lambda root=root: root)
        assert decide.main(["compare", good, good]) == 2
        assert "malformed" in capsys.readouterr().err


def test_a_malformed_run_file_names_the_run_and_not_the_table(
    tmp_path: pathlib.Path, expected, capsys
) -> None:
    wanted, controls = expected
    good = write(tmp_path / "a.json", run_of("onprem", wanted, controls))
    listy = write(tmp_path / "b.json", [1, 2])
    assert decide.main(["compare", good, listy]) == 2
    err = capsys.readouterr().err
    assert "the bench run is not a JSON object" in err
    assert "table or the case file" not in err


def test_the_scenario_is_registered_for_the_stack_only_and_passes_on_the_real_table() -> None:
    registry = onprem_suites.load_all()
    member = registry["decide"]["table_is_well_formed"]
    assert member.targets == ("onprem",)
    ctx = Context("onprem", {}, paths.repo_root())
    result = member.run(ctx)
    assert result.ok, result.detail
    assert "executor rows" in result.detail
