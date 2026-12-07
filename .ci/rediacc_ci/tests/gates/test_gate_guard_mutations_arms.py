"""The two arms of `scripts/gates/check-guard-mutations.ts` are two gates, and a change selects the arm that judges it (worklist #991475b7).

Until 2026-12-07 one gate ran both arms on the CLI arm's traced inputs (packages/cli/**, traced before the hook arm existed). Every packages/cli edit ran the hook arm's suites in `npm run ci -- --narrow`, which was the critical path of a lease run (509.3 s of 548 s), while an edit to a hook guard selected neither arm. Each case below asks the real selector over the real lock, through `run.ts --narrow --touched --print --json --paths <p>`, which reads no receipt and runs nothing:

  1. a packages/cli source edit selects the CLI arm and not the hook arm;
  2. an edit to a file a CLI mutant plants into still selects the CLI arm (the control that the split did not drop the CLI arm's own subject);
  3. an edit to a hook guard, and to the redirect that loads its planted copy, selects the hook arm;
  4. an edit to the gate file selects both arms;
  5. each npm entry runs exactly its own arm, so neither silently runs both again.
"""

import json

import pytest

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

ROOT = paths.from_root()
RUNNER = "scripts/ci-runner/run.ts"
CLI_ARM = "check:ci-guard-mutations"
HOOK_ARM = "check:ci-guard-mutations-hooks"


def _selected(path: str) -> set[str]:
    npx = harness.require_tool("npx", "install the pinned node toolchain (./run.sh setup)")
    result = harness.run_once(
        [npx, "tsx", RUNNER, "--narrow", "--touched", "--print", "--json", "--paths", path],
        cwd=ROOT,
    )
    assert result.rc == 0, harness.render_output(result)
    doc = json.loads(result.out)
    ids = set(doc["ids"])
    # Zero selected ids would make every "not selected" assertion below vacuous.
    assert ids, f"--narrow selected nothing for {path}: {result.out[:400]}"
    return ids


@pytest.mark.xdist_group("guard_mutations_arms")
def test_cli_source_edit_selects_only_the_cli_arm():
    ids = _selected("packages/cli/src/services/redact/automaton.ts")
    assert CLI_ARM in ids, sorted(ids)
    assert HOOK_ARM not in ids, sorted(ids)


@pytest.mark.xdist_group("guard_mutations_arms")
def test_cli_mutant_target_still_selects_the_cli_arm():
    ids = _selected("packages/cli/src/services/core/output.ts")
    assert CLI_ARM in ids, sorted(ids)


@pytest.mark.xdist_group("guard_mutations_arms")
@pytest.mark.parametrize(
    "path",
    [
        ".claude/rediacc_hooks/guards/block_long_sleep.py",
        ".ci/rediacc_ci/quality/guard_mutant_site.py",
    ],
)
def test_hook_arm_inputs_select_the_hook_arm(path):
    ids = _selected(path)
    assert HOOK_ARM in ids, sorted(ids)
    assert CLI_ARM not in ids, sorted(ids)


@pytest.mark.xdist_group("guard_mutations_arms")
def test_gate_file_selects_both_arms():
    ids = _selected("scripts/gates/check-guard-mutations.ts")
    assert {CLI_ARM, HOOK_ARM} <= ids, sorted(ids)


def test_each_npm_entry_runs_its_own_arm():
    scripts = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["scripts"]
    cli, hook = scripts[CLI_ARM], scripts[HOOK_ARM]
    assert "check-guard-mutations.ts" in cli, cli
    assert "check-guard-mutations.ts" in hook, hook
    assert "--cli-only" in cli, cli
    assert "--hook-only" not in cli, cli
    assert "--hook-only" in hook, hook
    assert "--cli-only" not in hook, hook
