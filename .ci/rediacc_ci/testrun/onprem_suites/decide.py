"""The `decide` suite, and the comparison of the decision table's executor rows between two targets (PLAN-rmcp-decide.md box D-OP-L1, D49).

    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_suites.decide compare <onprem-run.json> <bench-run.json>

The executor half of the table (`packages/shared/src/policy/__fixtures__/decision-table.json`, the rows `parity-cases.json` lists for the `executor` surface) is driven once against the on-premise stack and once against the eu bench through `./rdc.sh --config eu-bench --proxy`. Each run is written as one JSON document, `{"target": "<name>", "rows": [{"id": "<row id>", "verdict": "<allow|deny|needs_confirmation>", "code": "<decision code>"}]}`, holding one entry per executor row and one per control row. `compare` reads two of them and exits 0 only when:

  * both runs name every executor row once, and no other row (a run that stopped early proves nothing);
  * the two runs agree on the verdict and code of every row, and each agrees with the hand-written expectation of the table (a row with an `executorDeviation` is held to that deviation, which is how the executor differs from the in-process legs on purpose);
  * no control row (an expectation flipped on purpose) is reproduced by a run: a run that answers a control row with the flipped expectation is reported as a mismatch, so a run that copies the expectation instead of observing is caught, and a run that observes truthfully answers every control row differently and reports nothing for it.

It prints one JSON line with both row counts and every mismatch, and exits 1 on any mismatch and 2 on a usage error. The scenario below only proves the table and the case file are well formed, because the executor rows need a policy and a repository per row that the stack's daemon and the bench's account hold in their own stores, which the producers of the two run files set up.
"""

from __future__ import annotations

import json
import pathlib
import sys
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.testrun.onprem_suites import Result, failed, passed, scenario

if TYPE_CHECKING:
    from rediacc_ci.testrun.onprem_scenarios import Context

TABLE = "packages/shared/src/policy/__fixtures__/decision-table.json"
CASES = "packages/cli/src/services/policy/__tests__/fixtures/parity-cases.json"
SURFACE = "executor"
VERDICTS = ("allow", "deny", "needs_confirmation")
CONTROL_PREFIX = "control-"


class CompareError(Exception):
    """A usage error: a file that cannot be read or is not a run document."""


def _load(root: pathlib.Path, rel: str) -> dict:
    try:
        return json.loads((root / rel).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise CompareError("%s cannot be read as JSON: %s" % (rel, exc)) from None


def expectations(
    root: pathlib.Path,
) -> tuple[dict[str, tuple[str, str]], dict[str, tuple[str, str]]]:
    """The hand-written (verdict, code) of every executor row, deviations applied, and of every control row."""
    table = _load(root, TABLE)
    rows = {row["id"]: row for row in table["rows"]}
    wanted: dict[str, tuple[str, str]] = {}
    for case in _load(root, CASES)["cases"]:
        if SURFACE not in case["surfaces"]:
            continue
        row = rows.get(case["row"])
        if row is None:
            raise CompareError("%s names row %r, which the table lacks" % (CASES, case["row"]))
        said = case.get("executorDeviation") or row["expect"]
        wanted[row["id"]] = (said["verdict"], said["code"])
    controls = {
        row["id"]: (row["expect"]["verdict"], row["expect"]["code"])
        for row in table.get("controls", [])
    }
    return wanted, controls


def _rows_of(run: dict, label: str) -> dict[str, tuple[str, str]]:
    """The (verdict, code) per row id of one run document; a duplicate id or a malformed entry is a usage error."""
    if not isinstance(run, dict):
        raise CompareError("the %s run is not a JSON object" % label)
    entries = run.get("rows")
    if not isinstance(entries, list):
        raise CompareError("the %s run has no rows list" % label)
    seen: dict[str, tuple[str, str]] = {}
    for entry in entries:
        if not isinstance(entry, dict) or not {"id", "verdict", "code"} <= set(entry):
            raise CompareError("the %s run holds a malformed row: %r" % (label, entry))
        if entry["id"] in seen:
            raise CompareError("the %s run names row %s twice" % (label, entry["id"]))
        seen[entry["id"]] = (entry["verdict"], entry["code"])
    return seen


def compare(
    onprem: dict,
    bench: dict,
    wanted: dict[str, tuple[str, str]],
    controls: dict[str, tuple[str, str]],
) -> dict:
    """The comparison of two runs against the hand-written expectations: both row counts and every mismatch."""
    runs = {"onprem": _rows_of(onprem, "onprem"), "bench": _rows_of(bench, "bench")}
    mismatches: list[str] = []
    for label, observed in runs.items():
        missing = sorted(set(wanted) - set(observed))
        extra = sorted(set(observed) - set(wanted) - set(controls))
        if missing:
            mismatches.append("%s run lacks executor rows: %s" % (label, ", ".join(missing)))
        if extra:
            mismatches.append("%s run names unknown rows: %s" % (label, ", ".join(extra)))
        mismatches.extend(
            "%s run: row %s answered %s/%s, the table expects %s/%s"
            % (label, row_id, *observed[row_id], *wanted[row_id])
            for row_id in sorted(set(wanted) & set(observed))
            if observed[row_id] != wanted[row_id]
        )
        for row_id in sorted(controls):
            if row_id not in observed:
                mismatches.append("%s run lacks control row %s" % (label, row_id))
            elif observed[row_id] == controls[row_id]:
                mismatches.append(
                    "%s run reproduced the flipped expectation of control %s, so it is copying and not observing"
                    % (label, row_id)
                )
    mismatches.extend(
        "row %s: onprem answered %s/%s, bench answered %s/%s"
        % (row_id, *runs["onprem"][row_id], *runs["bench"][row_id])
        for row_id in sorted(set(runs["onprem"]) & set(runs["bench"]))
        if runs["onprem"][row_id] != runs["bench"][row_id]
    )
    return {
        "compare": "decide",
        "rows_onprem": len(runs["onprem"]),
        "rows_bench": len(runs["bench"]),
        "executor_rows": len(wanted),
        "mismatches": mismatches,
    }


def main(argv: list[str]) -> int:
    if len(argv) != 3 or argv[0] != "compare":
        sys.stderr.write("usage: decide compare <onprem-run.json> <bench-run.json>\n")
        return 2
    root = paths.repo_root()
    try:
        wanted, controls = expectations(root)
    except CompareError as exc:
        sys.stderr.write("decide: %s\n" % exc)
        return 2
    except (KeyError, TypeError, AttributeError) as exc:
        # A case or table entry missing a key (a `row` or `surfaces`) is a malformed input file, which is a usage error and not a traceback. Only the table and case file are read here: a malformed run file is a CompareError from `_rows_of`, which names the run.
        sys.stderr.write("decide: the table or the case file is malformed: %r\n" % exc)
        return 2
    try:
        if not wanted:
            raise CompareError(
                "%s lists no executor rows, so a comparison would prove nothing" % CASES
            )
        runs = []
        for name in argv[1:]:
            try:
                runs.append(json.loads(pathlib.Path(name).read_text(encoding="utf-8")))
            except (OSError, ValueError) as exc:
                raise CompareError("%s cannot be read as JSON: %s" % (name, exc)) from None
        report = compare(runs[0], runs[1], wanted, controls)
    except CompareError as exc:
        sys.stderr.write("decide: %s\n" % exc)
        return 2
    print(json.dumps(report, sort_keys=True))
    return 1 if report["mismatches"] else 0


@scenario("decide", "table_is_well_formed")
def table_is_well_formed(ctx: Context) -> Result:
    """The table names every executor row with a known verdict, and each control flips the row it is named for."""
    try:
        wanted, controls = expectations(ctx.root)
    except (CompareError, KeyError) as exc:
        return failed("the decision table is not readable: %s" % exc)
    if not wanted or not controls:
        return failed(
            "the table yields %d executor row(s) and %d control(s)" % (len(wanted), len(controls))
        )
    bad = sorted(
        row for row, (verdict, _) in {**wanted, **controls}.items() if verdict not in VERDICTS
    )
    if bad:
        return failed("rows with an unknown verdict: %s" % ", ".join(bad))
    rows = {row["id"]: row for row in _load(ctx.root, TABLE)["rows"]}
    for control_id, expect in controls.items():
        source = rows.get(control_id.removeprefix(CONTROL_PREFIX))
        if source is None or (source["expect"]["verdict"], source["expect"]["code"]) == expect:
            return failed("control %s does not flip a row's expectation" % control_id)
    return passed("%d executor rows, %d controls" % (len(wanted), len(controls)))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
