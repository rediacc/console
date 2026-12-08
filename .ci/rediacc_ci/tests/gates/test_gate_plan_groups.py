"""`check:ci-plan-groups` (merge groups MG3), driven as a process: planted controls first, then the real tree, then its wiring.

The module tests (`.ci/rediacc_ci/tests/test_quality_plan_groups.py`) prove each lighting rule in memory. This file proves the path from a git repository to an exit code through the same `python3 -m rediacc_ci.quality.plan_groups` the npm script runs, so a gate that stopped reading the tree, or a script that stopped passing its revisions, fails here rather than passing green.

THE FIXTURE IS A GIT REPOSITORY because the gate reads plans at two commits through git objects and never from the worktree.
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

if TYPE_CHECKING:
    import pathlib

GATE_ID = "check:ci-plan-groups"
TICK = "    (ticked) 2026-12-05T08:00:00Z by d778be9d: commit:abc1234567 evidence\n"
PLAN = (
    "# PLAN v\nStatus: approved\nOwner: d778be9d\n{first_seen}Depends-On: no-dep -- stands alone in this fixture\n"
    "Priority: P2 -- seed\nConcurrency: parallel\nOwns: docs/**\n\n## Boxes\n{body}"
)
HALF = (
    "### Phase 1: vault verb\n- [x] V1 [writer] the module\n"
    + TICK
    + "- [ ] W1 [writer, wire] register it\n  Owns: packages/cli/src/commands/vault.ts\n"
)
LIT_CLI = "import { registerVault } from './commands/vault.js';\n"
SUMMARY_RE = re.compile(
    r"^plan-groups: (\d+) plans, (\d+) groups \((\d+) lit, (\d+) dark\)", re.MULTILINE
)


def _git(root: pathlib.Path, *argv: str) -> str:
    return subprocess.run(
        ["git", *argv], cwd=root, capture_output=True, text=True, check=True
    ).stdout.strip()


def _commit(root: pathlib.Path, files: dict[str, str]) -> str:
    for rel, text in files.items():
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "--allow-empty", "-m", "c")
    return _git(root, "rev-parse", "HEAD")


def _repo(tmp_path: pathlib.Path, mode: str) -> pathlib.Path:
    root = tmp_path / "console"
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    _git(root, "config", "user.email", "t@example.invalid")
    _git(root, "config", "user.name", "t")
    _git(root, "config", "commit.gpgsign", "false")
    cfg = {"mode": mode, "wiring": ["packages/cli/src/cli.ts"]}
    _commit(
        root,
        {".ci/config/plan-groups.json": json.dumps(cfg), "packages/cli/src/cli.ts": "export {};\n"},
    )
    return root


def _gate(root: pathlib.Path, base: str, head: str) -> harness.RunResult:
    return harness.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.quality.plan_groups",
            "--root",
            str(root),
            "--base",
            base,
            "--head",
            head,
        ],
        cwd=paths.repo_root(),
        env={"PYTHONPATH": str(paths.ci_dir())},
    )


def _plan(body: str, first_seen: str = "") -> str:
    return PLAN.format(
        body=body, first_seen=("First-Seen: %s\n" % first_seen) if first_seen else ""
    )


# --------------------------------------------------------------------------- controls first


def test_control_a_lit_half_group_is_refused_in_block_mode(tmp_path):
    root = _repo(tmp_path, "block")
    base = _commit(
        root,
        {
            "agent/plans/PLAN-v.md": _plan(HALF + "- [ ] L1 [live] proof\n"),
            "packages/cli/src/commands/vault.ts": "1\n",
        },
    )
    head = _commit(root, {"packages/cli/src/cli.ts": LIT_CLI})
    r = _gate(root, base, head)
    assert r.rc == 1, r
    assert "REFUSED          PLAN-v.md#phase-1-vault-verb open: W1, L1;" in r.out
    assert "dark at the merge base and lit at head" in r.out
    assert "blocking row" in r.err


def test_control_a_new_plan_without_phases_is_refused_even_in_advisory_mode(tmp_path):
    root = _repo(tmp_path, "advisory")
    head = _commit(root, {"agent/plans/PLAN-n.md": _plan("- [ ] A1 [writer] x\n", "2026-12-06")})
    r = _gate(root, head, head)
    assert r.rc == 1, r
    assert "SHAPE            PLAN-n.md" in r.out
    assert "refuses in every mode" in r.err


def test_control_a_tree_with_no_plan_cannot_run(tmp_path):
    root = _repo(tmp_path, "advisory")
    head = _commit(root, {"docs/x.md": "x\n"})
    r = _gate(root, head, head)
    assert r.rc == 77, r
    assert "not seeing the tree" in r.err


# --------------------------------------------------------------------------- the silent controls


def test_silent_the_same_half_group_kept_dark_passes_block_mode(tmp_path):
    root = _repo(tmp_path, "block")
    base = _commit(
        root,
        {
            "agent/plans/PLAN-v.md": _plan(HALF + "- [ ] L1 [live] proof\n"),
            "packages/cli/src/commands/vault.ts": "1\n",
        },
    )
    head = _commit(root, {"packages/cli/src/commands/vault.ts": "2\n"})
    r = _gate(root, base, head)
    assert r.rc == 0, r
    assert "REFUSED" not in r.out
    assert "0 refused" in r.out


def test_silent_the_lit_half_group_in_advisory_mode_exits_0_and_still_names_it(tmp_path):
    root = _repo(tmp_path, "advisory")
    base = _commit(
        root,
        {"agent/plans/PLAN-v.md": _plan(HALF), "packages/cli/src/commands/vault.ts": "1\n"},
    )
    head = _commit(root, {"packages/cli/src/cli.ts": LIT_CLI})
    r = _gate(root, base, head)
    assert r.rc == 0, r
    assert "REFUSED" in r.out
    assert "mode advisory" in r.out


# --------------------------------------------------------------------------- the real tree


def test_the_real_tree_runs_through_the_npm_script_and_sees_the_plans():
    pkg = json.loads(paths.from_root("package.json").read_text(encoding="utf-8"))
    script = pkg["scripts"][GATE_ID]
    assert script.startswith("PYTHONPATH=.ci python3 -m rediacc_ci.quality.plan_groups "), script
    r = harness.run(["bash", "-c", script], cwd=paths.repo_root())
    assert r.rc == 0, r  # advisory mode: the verdict prints, the exit stays 0 until MG17 flips it
    m = SUMMARY_RE.search(r.out)
    assert m, r.out[-2000:]
    plans, groups, lit, dark = (int(x) for x in m.groups())
    assert plans >= 50, "the gate saw only %d plan(s): it is not seeing the tree" % plans
    assert groups >= plans
    assert lit + dark == groups


# --------------------------------------------------------------------------- wiring


def test_the_gate_is_registered_with_a_contract_and_a_ci_yml_binding():
    lock = json.loads(
        paths.from_root("scripts", "ci-runner", "gates.lock.json").read_text(encoding="utf-8")
    )
    [entry] = [e for e in lock if e["id"] == GATE_ID]
    assert entry["run"] == "npm run %s" % GATE_ID
    assert entry["gate"] is True
    assert entry["leaves"] == [".ci/rediacc_ci/quality/plan_groups.py"]
    assert entry["ci"] == {
        "kind": "step",
        "workflow": ".github/workflows/ci.yml",
        "job": "plan-groups",
        "step": "Judge the plan groups",
    }
    assert ".ci/config/plan-groups.json" in entry["paths"]
    assert sorted(entry["refs"]) == ["HEAD", "origin/main"]
    exempt = json.loads(
        paths.from_root(".ci", "policy", "carry-exempt.json").read_text(encoding="utf-8")
    )
    [row] = [x for x in exempt["exempt"] if x["id"] == GATE_ID]
    assert row["kind"] == "history"
