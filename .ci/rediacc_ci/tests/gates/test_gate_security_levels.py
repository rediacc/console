"""Integration test for `scripts/gates/check-security-levels.ts` (`check:ci-security-levels`, PLAN-org-security-levels D2).

The gate judges the org security-level registry (packages/shared/src/policy/security-levels.ts) against the watched tables of the account schema. Before it judges the real tree, it merges the four planted defects of packages/shared/src/policy/__fixtures__/security-levels-control.ts into the real registry and schema, and refuses unless each fires exactly its own finding.

WHAT EACH CASE PROVES. Green on the tree with all four control lines printed and a non-zero column count, so the green is a claim about a corpus. Then, per control defect, the gate run with that plant WITHHELD (`SECURITY_LEVELS_CONTROL_DROP=<check>`) must exit 1 naming that check: this is the only way to watch the gate refuse a check that cannot fire, since the real check cannot be broken from outside. The `--selftest` leg drives every check in both directions over synthetic worlds. And the submodule seam: an absent account schema is a hard failure under CI and a loud skip outside it.

NO `xdist_group`. Every case is a read-only subprocess over the tree; none writes anything.
"""

import pytest

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

SUT = paths.from_root("scripts/gates", "check-security-levels.ts")
TSX = paths.from_root("node_modules", ".bin", "tsx")
CONTROL_CHECKS = ("coverage", "stale", "monotonic", "ceremony")
EXPECTED_CONTROL_IDS = (
    "coverage:config_stores.security_levels_control_unregistered",
    "stale:control.staleStorage",
    "monotonic:control.nonMonotonic",
    "ceremony:control.ceremonyMarkedPreset",
)


def _require_runnable(gate):
    if not SUT.is_file():
        gate.log_fail("subject under test is missing: %s" % paths.relative_to_root(SUT))
    if not TSX.is_file():
        gate.log_fail(
            "node_modules/.bin/tsx is absent, so the gate could not be executed at all -- "
            "which is a FAILURE and not a pass. Fix: npm install && npm run install:natives"
        )


def test_gate_green_on_real_tree_with_every_control_fired(gate):
    gate.log_test(
        "the gate is green on the real registry and schema, after all four controls fired"
    )
    _require_runnable(gate)
    result = harness.run_once([str(TSX), str(SUT)], cwd=paths.repo_root())
    gate.assert_exit(0, result, "gate must pass on the current registry and account schema")
    for control_id in EXPECTED_CONTROL_IDS:
        gate.assert_contains(
            result.combined,
            "Control: %s fires on its plant" % control_id,
            "control %s must have fired before the green" % control_id,
        )
    gate.assert_contains(
        result.combined,
        "org security levels match the account schema",
        "green summary line present",
    )
    gate.assert_contains(
        result.combined, "4/4 controls fired", "the summary counts the four controls"
    )
    gate.log_pass("green on the tree, all four controls fired")


def test_the_green_covered_a_non_empty_schema(gate):
    """`match the account schema` is a string; a run that read no column prints it too unless the gate counts. This reads the count back and refuses a zero."""
    gate.log_test("the green above judged real columns")
    _require_runnable(gate)
    result = harness.run_once([str(TSX), str(SUT)], cwd=paths.repo_root())
    marker = " column(s): "
    text = result.combined
    if marker not in text:
        gate.log_fail("the gate's summary carries no column count", result)
    seen = int(text.split(marker)[0].rsplit("(", 1)[1])
    if seen < 1:
        gate.log_fail("the gate judged %d columns, so its green says nothing" % seen, result)
    gate.assertions += 1
    gate.log_pass("the gate judged %d watched-table columns" % seen)


@pytest.mark.parametrize("check", CONTROL_CHECKS)
def test_a_withheld_control_defect_reds_the_gate(gate, check):
    gate.log_test("withholding the %s plant makes the gate refuse, naming that check" % check)
    _require_runnable(gate)
    result = harness.run(
        [str(TSX), str(SUT)],
        cwd=paths.repo_root(),
        env={"SECURITY_LEVELS_CONTROL_DROP": check},
    )
    gate.assert_exit(1, result, "a check whose plant did not fire must red the gate")
    gate.assert_contains(
        result.err,
        "the %s check did not fire on its plant" % check,
        "the refusal names the check that could not fire",
    )
    for other in CONTROL_CHECKS:
        if other != check:
            gate.assert_not_contains(
                result.err,
                "the %s check did not fire" % other,
                "only the withheld plant may be reported missing",
            )
    gate.assert_not_contains(
        result.combined, "match the account schema", "no green after a failed control"
    )
    gate.log_pass("the withheld %s plant reds the gate by name" % check)


def test_selftest_drives_every_check_both_ways(gate):
    gate.log_test(
        "--selftest passes: each check fires on its synthetic defect and stays quiet on a sound world"
    )
    _require_runnable(gate)
    result = harness.run([str(TSX), str(SUT), "--selftest"], cwd=paths.repo_root())
    gate.assert_exit(0, result, "the selftest must pass")
    gate.assert_contains(result.combined, "check-security-levels: selftest ok", "selftest ok line")
    gate.assert_contains(
        result.combined, "a sound synthetic world has no finding", "the negative control ran"
    )
    gate.log_pass("selftest green")


def test_absent_account_schema_is_a_failure_in_ci_and_a_loud_skip_outside(gate, tmp_path):
    gate.log_test("an absent account submodule reds under CI and prints NOT CHECKED outside it")
    _require_runnable(gate)
    absent = str(tmp_path / "no-such-root")
    in_ci = harness.run(
        [str(TSX), str(SUT)],
        cwd=paths.repo_root(),
        env={"SUBMODULE_PRESENCE_ROOT": absent, "CI": "true"},
    )
    gate.assert_exit(1, in_ci, "a missing account schema must red the gate in CI")
    gate.assert_contains(in_ci.err, "required in CI but missing", "the CI refusal names the gap")
    local = harness.run(
        [str(TSX), str(SUT)],
        cwd=paths.repo_root(),
        env={"SUBMODULE_PRESENCE_ROOT": absent, "CI": "", "GITHUB_ACTIONS": ""},
    )
    gate.assert_exit(0, local, "outside CI the absent submodule is a skip")
    gate.assert_contains(local.combined, "NOT CHECKED", "the skip is loud")
    gate.assert_not_contains(local.combined, "match the account schema", "a skip is not a green")
    gate.log_pass("absent schema: red in CI, NOT CHECKED locally")
