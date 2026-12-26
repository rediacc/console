"""Subject: `scripts/gates/check-scenario-replay-coverage.ts` (PLAN-sma-content-translation CT4).

The gate reads the chat message schema's own shape and demands that each field and each call outcome is rendered by the scenario replay or named in the decision file with a reason. Its `--selftest` proves the pure judgement; this module drives the real entry point over the real schema with planted decision files, so a gate that stopped reading the schema, or stopped failing on a gap, turns this red.

Every planted file is a mutated copy of the real decision file under a temp dir, reached through `SCENARIO_REPLAY_DECISIONS`; no tracked file is written.
"""

import json
import pathlib

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

ROOT = paths.repo_root()
GATE = ROOT / "scripts" / "gates" / "check-scenario-replay-coverage.ts"
REAL = ROOT / ".ci" / "config" / "scenario-replay-not-shown.json"


def run_gate(decisions: pathlib.Path | None = None, replay_dir: pathlib.Path | None = None):
    npx = harness.require_tool("npx", "install node; tsx is resolved through npx")
    env = {}
    if decisions is not None:
        env["SCENARIO_REPLAY_DECISIONS"] = str(decisions)
    if replay_dir is not None:
        env["SCENARIO_REPLAY_DIR"] = str(replay_dir)
    return harness.run([npx, "tsx", str(GATE)], cwd=ROOT, env=env, timeout=300)


def planted(t: pathlib.Path, name: str, mutate) -> pathlib.Path:
    data = json.loads(REAL.read_text(encoding="utf-8"))
    mutate(data)
    path = t / name
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def test_selftest_passes(gate):
    result = harness.run(
        [harness.require_tool("npx", "install node"), "tsx", str(GATE), "--selftest"], cwd=ROOT
    )
    gate.assert_exit_code(0, result.rc, "--selftest")
    gate.log_pass("--selftest runs its controls and exits 0")


def test_real_tree_is_green(gate):
    result = run_gate()
    gate.assert_exit_code(0, result.rc, "the real decision file covers the real schema")
    gate.assert_contains(result.out, "message fields", "the verdict line names what it covered")
    gate.log_pass("the real decision file covers every schema field and outcome")


def test_a_field_with_no_decision_is_red(gate):
    with harness.temp_dir() as t:

        def drop(d):
            d["notShown"] = [r for r in d["notShown"] if r["name"] != "suggestions"]

        plant = planted(t, "undecided.json", drop)
        gate.assert_eq(
            plant.read_text(encoding="utf-8") == REAL.read_text(encoding="utf-8"),
            False,
            "the plant landed",
        )
        result = run_gate(plant)
        gate.assert_exit_code(1, result.rc, "a schema field with no row")
        gate.assert_contains(result.err, "UNDECIDED field suggestions", "names the field")
    gate.log_pass("a schema field with no decision turns the gate red and is named")


def test_an_undecided_outcome_is_red(gate):
    with harness.temp_dir() as t:
        plant = planted(
            t,
            "outcome.json",
            lambda d: d["rendered"].remove(
                next(r for r in d["rendered"] if r["name"] == "warnings")
            ),
        )
        result = run_gate(plant)
        gate.assert_exit_code(1, result.rc, "an outcome with no row")
        gate.assert_contains(result.err, "UNDECIDED outcome warnings", "names the outcome")
    gate.log_pass("a call outcome with no decision turns the gate red")


def test_an_empty_decision_file_is_red(gate):
    with harness.temp_dir() as t:
        plant = t / "empty.json"
        plant.write_text('{"rendered": [], "notShown": []}', encoding="utf-8")
        result = run_gate(plant)
        gate.assert_exit_code(1, result.rc, "an empty decision file")
    gate.log_pass("an empty decision file is refused")


def test_stale_and_reasonless_rows_are_red(gate):
    with harness.temp_dir() as t:
        stale = planted(
            t,
            "stale.json",
            lambda d: d["notShown"].append(
                {"kind": "field", "name": "gone", "reason": "a field the schema lost"}
            ),
        )
        result = run_gate(stale)
        gate.assert_exit_code(1, result.rc, "a stale row")
        gate.assert_contains(result.err, "STALE", "named stale")

        def blank(d):
            d["notShown"][0]["reason"] = ""

        reasonless = planted(t, "reasonless.json", blank)
        result = run_gate(reasonless)
        gate.assert_exit_code(1, result.rc, "a row with no reason")
        gate.assert_contains(result.err, "no reason", "named reasonless")
    gate.log_pass("a stale row and a row with no reason each turn the gate red")


def test_rendered_field_missing_from_the_module_is_red(gate):
    with harness.temp_dir() as t:
        (t / "ScenarioReplay.astro").write_text("<div>{message.role}</div>\n", encoding="utf-8")
        result = run_gate(replay_dir=t)
        # `steps` is also named in packages/www/src/lib/scenario-transcript.ts, which the gate counts as rendering it, so the control reads `runs`.
        gate.assert_exit_code(1, result.rc, "a module that renders only role")
        gate.assert_contains(result.err, "rendered field runs never appears", "names runs")
    gate.log_pass("a rendered field the replay module never mentions turns the gate red")
