"""`check:ci-plan-live-proof` LP5 snapshot rule (agent/plans/PLAN-proof-tree.md D5, box PT8).

A row proves a box when its head is an ancestor of the ticking commit and contains every branch commit carrying a `Plan-Box: <plan>#<sig8>` trailer for that box. A surface digest that moved between the row's head and the tick is the advisory `STALE-BY <n>`, never a finding. A box with no trailer commit keeps the digest rule.

The cases run over a real fixture repository: the trailers are read by the gate's own `trailer_commits` (through `wl_planbox.parse_plan_box`), the drift is counted by `surface_commits`, the digest is `surfaces.inputs` at each tree and ancestry is `git merge-base --is-ancestor`, wired through `judge_row` exactly as `_transition_oracles` wires them. THE CONTROL: the same admitted row judged with no trailer commit (the digest-equality rule alone) is refused, so the admission is the snapshot rule's doing.
"""

from __future__ import annotations

import dataclasses
import importlib.util
import pathlib
import subprocess
import sys
from typing import Any

import pytest

from rediacc_ci import paths
from rediacc_ci.proof import surfaces as S
from rediacc_ci.tests.test_proof_surfaces import ENV, _write

GATE_PATH = paths.repo_root() / ".ci" / "scripts" / "quality" / "check_plan_live_proof.py"
PLAN = "agent/plans/PLAN-fx.md"
SIG = "3a5e37ab"
OTHER_SIG = "0badc0de"
CLI = "packages/cli/src/thing.ts"
NAMES = ["cli"]


@pytest.fixture(scope="module")
def gate() -> Any:
    assert GATE_PATH.is_file(), "the gate moved: %s" % GATE_PATH
    paths.on_sys_path(pathlib.Path(GATE_PATH).parent)
    spec = importlib.util.spec_from_file_location("check_plan_live_proof_snapshot", GATE_PATH)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _git(root: pathlib.Path, *args: str) -> str:
    return subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True, env=ENV
    ).stdout.strip()


def _commit(root: pathlib.Path, files: dict[str, str], subject: str, box: str | None) -> str:
    for rel, text in files.items():
        _write(root, rel, text)
    _git(root, "add", "-A")
    msg = subject + "\n\nbody\n"
    msg += (
        "\nPlan-Box: PLAN-fx.md#%s clauses=all\n" % box if box else "\nPlan-Box: none -- fixture\n"
    )
    _git(root, "commit", "-q", "--allow-empty", "-m", msg)
    return _git(root, "rev-parse", "HEAD")


@dataclasses.dataclass
class Repo:
    root: pathlib.Path
    base: str

    def inputs(self, commit: str) -> str | None:
        return S.inputs(self.root, _git(self.root, "rev-parse", commit + "^{tree}"), NAMES)

    def row(self, head: str) -> dict[str, Any]:
        return {
            "id": "lp-fixture",
            "plan": PLAN,
            "box": SIG,
            "head": head,
            "surfaces": NAMES,
            "inputs": self.inputs(head),
        }


@pytest.fixture
def repo(tmp_path: pathlib.Path) -> Repo:
    root = tmp_path / "console"
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    base = _commit(root, {"README.md": "x\n"}, "base", None)
    return Repo(root, base)


def judge(
    gate: Any, repo: Repo, row: dict[str, Any], tick: str, *, snapshot: bool = True
) -> tuple[list[str], list[str]]:
    """(problems, advisories) of one row judged at `tick`, the oracles wired as `_transition_oracles` wires them. `snapshot` False is the control: no trailer commit is ever found, so the digest rule alone judges."""
    trailers = gate.trailer_commits(repo.root, repo.base)
    assert trailers is not None

    def ancestor(a: str, b: str) -> bool:
        return bool(a) and gate._git(repo.root, "merge-base", "--is-ancestor", a, b) is not None

    def box_commits(r: dict[str, Any], commit: str) -> list[str]:
        if not snapshot:
            return []
        key = (str(r["plan"]).rsplit("/", 1)[-1], str(r["box"]))
        return [c for c in trailers.get(key, []) if ancestor(c, commit)]

    notes: list[str] = []
    problems = gate.judge_row(
        row,
        tick,
        validate=lambda _r: [],
        successor_of=lambda _s: None,
        ancestor_fn=ancestor,
        inputs_at=lambda c, n: S.inputs(repo.root, _git(repo.root, "rev-parse", c + "^{tree}"), n),
        box_commits=box_commits,
        stale_by=lambda old, new, n: gate.surface_commits(repo.root, old, new, n),
        advise=notes.append,
    )
    return problems, notes


def test_trailer_commits_reads_each_box_from_the_trailer_block_only(gate: Any, repo: Repo) -> None:
    served = _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    other = _commit(repo.root, {CLI: "b\n"}, "another box", OTHER_SIG)
    prose = _commit(
        repo.root, {"README.md": "y\n"}, "names Plan-Box: PLAN-fx.md#%s in its subject" % SIG, None
    )
    got = gate.trailer_commits(repo.root, repo.base)
    assert got[("PLAN-fx.md", SIG)] == [served]
    assert got[("PLAN-fx.md", OTHER_SIG)] == [other]
    assert prose not in got.get(("PLAN-fx.md", SIG), [])


def test_a_row_containing_every_box_commit_is_admitted_with_stale_by(gate: Any, repo: Repo) -> None:
    served = _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    _commit(repo.root, {CLI: "b\n"}, "later surface code", OTHER_SIG)
    _commit(repo.root, {CLI: "c\n"}, "more surface code", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    row = repo.row(head)
    assert repo.inputs(tick) != row["inputs"], "the fixture must move the digest"
    problems, notes = judge(gate, repo, row, tick)
    assert problems == []
    assert len(notes) == 1
    assert notes[0].startswith("STALE-BY 2 "), notes
    assert "lp-fixture" in notes[0]
    assert SIG in notes[0]
    assert served[:12] not in notes[0], "the note counts drift, it does not name the box's commits"


def test_control_the_digest_rule_alone_refuses_the_admitted_row(gate: Any, repo: Repo) -> None:
    _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    _commit(repo.root, {CLI: "b\n"}, "later surface code", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, notes = judge(gate, repo, repo.row(head), tick, snapshot=False)
    assert any("inputs digest at the ticking commit" in p for p in problems), problems
    assert notes == []


def test_a_row_missing_one_of_the_box_commits_is_refused(gate: Any, repo: Repo) -> None:
    _commit(repo.root, {CLI: "a\n"}, "the box's first code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    late = _commit(repo.root, {CLI: "b\n"}, "the box's second code", SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, _notes = judge(gate, repo, repo.row(head), tick)
    assert len(problems) == 1, problems
    assert late[:12] in problems[0]
    assert "Plan-Box: PLAN-fx.md#%s" % SIG in problems[0]


def test_a_box_commit_after_the_tick_is_not_owed_by_that_tick(gate: Any, repo: Repo) -> None:
    _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    _commit(repo.root, {CLI: "b\n"}, "reopened work after the tick", SIG)
    problems, notes = judge(gate, repo, repo.row(head), tick)
    assert problems == []
    assert notes == [], "no surface code moved between the head and the tick"


def test_a_box_with_no_trailer_commit_keeps_the_digest_rule(gate: Any, repo: Repo) -> None:
    head = _commit(repo.root, {CLI: "a\n"}, "code for another box", OTHER_SIG)
    _commit(repo.root, {CLI: "b\n"}, "later surface code", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, notes = judge(gate, repo, repo.row(head), tick)
    assert any("inputs digest at the ticking commit" in p for p in problems), problems
    assert notes == []
    still = _commit(repo.root, {"README.md": "z\n"}, "docs only", None)
    fresh = repo.row(_git(repo.root, "rev-parse", "HEAD~1"))
    assert judge(gate, repo, fresh, still) == ([], []), "an unmoved digest still admits"


def test_a_head_that_is_not_an_ancestor_of_the_tick_is_refused_under_the_snapshot_rule(
    gate: Any, repo: Repo
) -> None:
    _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    fork = _git(repo.root, "rev-parse", "HEAD")
    _git(repo.root, "checkout", "-q", "-b", "side")
    side = _commit(repo.root, {"README.md": "side\n"}, "a head off the branch", None)
    _git(repo.root, "checkout", "-q", "main")
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    assert fork != side
    problems, _notes = judge(gate, repo, repo.row(side), tick)
    assert any("is not an ancestor of the ticking commit" in p for p in problems), problems


def test_surface_commits_counts_only_commits_touching_the_rows_surfaces(
    gate: Any, repo: Repo
) -> None:
    old = _commit(repo.root, {"README.md": "a\n"}, "start", None)
    _commit(repo.root, {CLI: "a\n"}, "surface", None)
    _commit(repo.root, {"docs/x.md": "a\n"}, "docs", None)
    _commit(repo.root, {"packages/cli/src/x.test.ts": "a\n"}, "a test, excluded", None)
    new = _commit(repo.root, {CLI: "b\n", "README.md": "b\n"}, "surface and docs", None)
    assert gate.surface_commits(repo.root, old, new, NAMES) == 2
    assert gate.surface_commits(repo.root, old, new, ["no-such-surface"]) is None
