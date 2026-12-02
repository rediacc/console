"""A proof demand is discharged by the proof the session really ran (agent/plans/PLAN-stop-hook-retro-20261202.md R20261202.3).

The demand carries the instruction's gate names and paths. Beside the original shape-cluster diff, a Bash call with its result back discharges it when it runs the gate or reads a scope path through `git show <rev>:<path>`, and so does a worklist `--update` or `--tick` whose text starts with PROOF and names a scope path. Each fixture has a control that keeps the demand.
"""

from __future__ import annotations

import datetime
import json
import time

import pytest

from rediacc_hooks.tests import wlfix

PF = wlfix.import_wl("wl_proofcheck")

SCOPE = "packages/www/public/search-index*.json"
INSTRUCTION = (
    "Run check:ci-search-index and compare packages/www/public/search-index.json before and after."
)
CLI_SCOPE = "packages/cli/src/contract/cli.json"
STARTED = time.time() - 600


def stamp(offset_s):
    return datetime.datetime.fromtimestamp(STARTED + offset_s, datetime.UTC).isoformat()


def transcript(tmp_path, calls, answered=True, offset_s=60):
    """A lead transcript holding one Bash call per command in `calls`, each answered when `answered`."""
    rows = []
    for n, command in enumerate(calls):
        rows.append(
            {
                "type": "assistant",
                "timestamp": stamp(offset_s + n),
                "message": {
                    "content": [
                        {
                            "type": "tool_use",
                            "id": "toolu_%d" % n,
                            "name": "Bash",
                            "input": {"command": command},
                        }
                    ]
                },
            }
        )
        if answered:
            rows.append(
                {
                    "type": "user",
                    "timestamp": stamp(offset_s + n),
                    "message": {
                        "content": [
                            {"type": "tool_result", "tool_use_id": "toolu_%d" % n, "content": "ok"}
                        ]
                    },
                }
            )
    path = tmp_path / "lead.jsonl"
    path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")
    return str(path)


def demand(scope=SCOPE, instruction=INSTRUCTION, **extra):
    payload = {"transform_kind": "regenerated index", "scope": scope, "instruction": instruction}
    return dict(PF.demand_record(payload), fires=1, at=STARTED, first_at=STARTED, **extra)


def test_the_demand_stores_the_instructions_gate_and_paths():
    got = PF.demand_record({"transform_kind": "t", "scope": SCOPE, "instruction": INSTRUCTION})
    assert got["gates"] == ["check:ci-search-index"]
    assert got["paths"] == ["packages/www/public/search-index.json"]
    assert got["scope"] == SCOPE
    script = PF.demand_record(
        {
            "transform_kind": "t",
            "scope": SCOPE,
            "instruction": "Run .ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 a/b.md",
        }
    )
    assert script["gates"] == [".ci/scripts/quality/shape_cluster_diff.py"]
    assert script["paths"] == ["a/b.md"]


def test_running_the_named_gate_with_its_result_discharges_the_02_51_demand(tmp_path):
    tx = transcript(tmp_path, ["npx tsx scripts/ci-runner/run.ts --only check:ci-search-index"])
    assert PF.proof_evidenced(demand(), tx) is True
    # CONTROL: the same call with no result back keeps the demand.
    assert (
        PF.proof_evidenced(
            demand(), transcript(tmp_path, ["run.ts --only check:ci-search-index"], answered=False)
        )
        is False
    )
    # CONTROL: another gate keeps it.
    assert (
        PF.proof_evidenced(demand(), transcript(tmp_path, ["run.ts --only check:ci-other"]))
        is False
    )
    # CONTROL: a prefix of the gate id is not the gate.
    assert (
        PF.proof_evidenced(demand(), transcript(tmp_path, ["run.ts --only check:ci-search"]))
        is False
    )


def test_a_call_before_the_demand_does_not_discharge_it(tmp_path):
    tx = transcript(tmp_path, ["run.ts --only check:ci-search-index"], offset_s=-120)
    assert PF.proof_evidenced(demand(), tx) is False


def test_a_git_show_of_a_scope_path_discharges_and_an_unrelated_path_keeps_it(tmp_path):
    read = transcript(tmp_path, ["git show HEAD~1:packages/www/public/search-index.json | head"])
    assert PF.proof_evidenced(demand(), read) is True
    other = transcript(tmp_path, ["git show HEAD~1:packages/cli/src/other.ts | head"])
    assert PF.proof_evidenced(demand(), other) is False
    # CONTROL: a plain read of the scope path, with no rev, is not the before-and-after proof.
    plain = transcript(tmp_path, ["cat packages/www/public/search-index.json"])
    assert PF.proof_evidenced(demand(), plain) is False


def test_a_proof_tick_naming_a_scope_path_discharges_the_19_57_demand(tmp_path):
    cli_demand = demand(scope=CLI_SCOPE, instruction="Diff the generated contract.")
    tick = ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF structural diff of cli.json: 0 removed keys'"
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [tick])) is True
    update = ".claude/hooks/stop/worklist.py --update d778be9d abc12345 'PROOF cli.json compared, same shape'"
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [update])) is True


@pytest.mark.parametrize(
    "command",
    [
        ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'done, cli.json regenerated'",
        ".claude/hooks/stop/worklist.py --tick d778be9d abc12345 'PROOF other.json compared'",
        ".claude/hooks/stop/worklist.py --add d778be9d 'PROOF cli.json compared'",
        "echo --tick d778be9d abc12345 'PROOF cli.json compared'",
    ],
)
def test_a_note_that_is_not_a_proof_of_the_scope_keeps_the_demand(tmp_path, command):
    cli_demand = demand(scope=CLI_SCOPE, instruction="Diff the generated contract.")
    assert PF.proof_evidenced(cli_demand, transcript(tmp_path, [command])) is False


def test_the_shape_cluster_diff_on_the_scope_still_discharges(tmp_path):
    tx = transcript(
        tmp_path,
        [
            ".ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 packages/www/public/search-index.json"
        ],
    )
    assert PF.proof_evidenced(demand(), tx) is True


def test_an_old_demand_without_gates_or_paths_still_reads_by_scope(tmp_path):
    old = {
        "transform_kind": "t",
        "scope": "packages/x/y.md",
        "fires": 1,
        "at": STARTED,
        "first_at": STARTED,
    }
    tx = transcript(
        tmp_path, [".ci/scripts/quality/shape_cluster_diff.py --rev HEAD~1 packages/x/y.md"]
    )
    assert PF.proof_evidenced(old, tx) is True
    assert (
        PF.proof_evidenced(old, transcript(tmp_path, ["run.ts --only check:ci-search-index"]))
        is False
    )
