"""`check:ci-plan-live-proof` LP5 snapshot rule (agent/plans/PLAN-proof-tree.md D5, box PT8).

A row proves a box when its head is an ancestor of the ticking commit and contains every branch commit carrying a `Plan-Box: <plan>#<sig8>` trailer for that box, or, for a box with no trailer commit of its own (an LP box proves its plan's code, lead ruling on PT8), every commit carrying `Plan-Box: <same plan>#<any sig>`. A surface digest that moved between the row's head and the tick is the advisory `STALE-BY <n>`, never a finding. A plan with no trailer commit up to the tick has no snapshot set to judge, and its moved digest is the same `STALE-BY` advisory, worded as a warning (operator ruling ASKED:2026-12-20T06:00Z, worklist #5c0976ef); the handover re-proof still owes it a newer row.

The cases run over a real fixture repository: the trailers are read by the gate's own `trailer_commits` (through `wl_planbox.parse_plan_box`), the drift is counted by `surface_commits`, the digest is `surfaces.inputs` at each tree and ancestry is `git merge-base --is-ancestor`, wired through `judge_row` exactly as `_transition_oracles` wires them. THE CONTROLS: a trailer read that fails keeps the digest-equality rule, so a warning never stands for an unread branch; a plan commit the receipt's head lacks stays red; a box with no receipt stays LP4.
"""

from __future__ import annotations

import dataclasses
import importlib.util
import json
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


def _commit(
    root: pathlib.Path,
    files: dict[str, str],
    subject: str,
    box: str | None,
    plan: str = "PLAN-fx.md",
) -> str:
    for rel, text in files.items():
        _write(root, rel, text)
    _git(root, "add", "-A")
    msg = subject + "\n\nbody\n"
    msg += (
        "\nPlan-Box: %s#%s clauses=all\n" % (plan, box) if box else "\nPlan-Box: none -- fixture\n"
    )
    _git(root, "commit", "-q", "--allow-empty", "-m", msg)
    return _git(root, "rev-parse", "HEAD")


@dataclasses.dataclass
class Repo:
    root: pathlib.Path
    base: str

    def inputs(self, commit: str) -> str | None:
        return S.inputs(self.root, _git(self.root, "rev-parse", commit + "^{tree}"), NAMES)

    def row(self, head: str, box: str = SIG) -> dict[str, Any]:
        return {
            "id": "lp-fixture",
            "plan": PLAN,
            "box": box,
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
    gate: Any,
    repo: Repo,
    row: dict[str, Any],
    tick: str,
    *,
    level: str = "plan",
    inputs_at: Any = None,
) -> tuple[list[str], list[str]]:
    """(problems, advisories) of one row judged at `tick`, the oracles wired as `_transition_oracles` wires them (`served_commits`). Three controls: `level` "box" reads the box's own trailer commits only (the rule before the lead's plan-level ruling), "none" finds no trailer commit (a plan with none), and "unread" answers None, a trailer read that failed."""
    trailers = gate.trailer_commits(repo.root, repo.base)
    assert trailers is not None

    def ancestor(a: str, b: str) -> bool:
        return bool(a) and gate._git(repo.root, "merge-base", "--is-ancestor", a, b) is not None

    def box_commits(r: dict[str, Any], commit: str) -> list[str] | None:
        plan, box = str(r["plan"]).rsplit("/", 1)[-1], str(r["box"])
        if level == "unread":
            return None
        if level == "none":
            return []
        if level == "box":
            return [c for c in trailers.get((plan, box), []) if ancestor(c, commit)]
        return gate.served_commits(trailers, plan, box, commit, ancestor)

    def touches(sha: str, names: list[str]) -> bool:
        got = gate.surface_shas(repo.root, "%s..HEAD" % repo.base, names)
        return got is None or sha in got

    notes: list[str] = []
    problems = gate.judge_row(
        row,
        tick,
        validate=lambda _r: [],
        successor_of=lambda _s: None,
        ancestor_fn=ancestor,
        inputs_at=inputs_at
        or (lambda c, n: S.inputs(repo.root, _git(repo.root, "rev-parse", c + "^{tree}"), n)),
        box_commits=box_commits,
        stale_by=lambda old, new, n: gate.surface_commits(repo.root, old, new, n),
        advise=notes.append,
        touches=touches,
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


def test_an_unreadable_tick_digest_is_refused_even_under_the_snapshot_rule(
    gate: Any, repo: Repo
) -> None:
    """Review d47af3ab.1: a digest the gate cannot read at the tick is unchecked, never admitted as `STALE-BY ?`. THE CONTROL is the admitted row above: the same shape with a readable digest has no problem."""
    _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    row = repo.row(head)
    assert judge(gate, repo, row, tick) == ([], []), "the control: a readable digest admits"
    problems, notes = judge(gate, repo, row, tick, inputs_at=lambda _c, _n: None)
    assert len(problems) == 1, problems
    assert "cannot be read" in problems[0], problems
    assert tick[:12] in problems[0]
    assert notes == [], "an unchecked digest is a problem, not a STALE-BY advisory"


def test_control_an_unreadable_trailer_read_keeps_the_digest_rule(gate: Any, repo: Repo) -> None:
    """THE CONTROL for the no-trailer warning: a trailer read that failed is not "no Plan-Box commit", so the digest-equality rule refuses the same row the snapshot rule admits, with no advisory."""
    _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    _commit(repo.root, {CLI: "b\n"}, "later surface code", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    assert judge(gate, repo, repo.row(head), tick)[0] == [], "the snapshot rule admits the row"
    problems, notes = judge(gate, repo, repo.row(head), tick, level="unread")
    assert len(problems) == 1, problems
    assert "inputs digest at the ticking commit %s differs" % tick[:12] in problems[0], problems
    assert "trailers cannot be read" in problems[0], problems
    assert notes == []


def test_a_row_missing_one_of_the_box_commits_is_refused(gate: Any, repo: Repo) -> None:
    _commit(repo.root, {CLI: "a\n"}, "the box's first code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    late = _commit(repo.root, {CLI: "b\n"}, "the box's second code", SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, _notes = judge(gate, repo, repo.row(head), tick)
    assert len(problems) == 1, problems
    assert late[:12] in problems[0]
    assert "PLAN-fx.md#%s" % SIG in problems[0]


def test_a_box_commit_after_the_tick_is_not_owed_by_that_tick(gate: Any, repo: Repo) -> None:
    _commit(repo.root, {CLI: "a\n"}, "the box's code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    _commit(repo.root, {CLI: "b\n"}, "reopened work after the tick", SIG)
    problems, notes = judge(gate, repo, repo.row(head), tick)
    assert problems == []
    assert notes == [], "no surface code moved between the head and the tick"


RULING = "ASKED:2026-12-20T06:00Z"


def test_a_plan_with_no_trailer_commit_reads_a_moved_digest_as_a_stale_by_warning(
    gate: Any, repo: Repo
) -> None:
    """Operator ruling ASKED:2026-12-20T06:00Z ("Count as warnings", worklist #5c0976ef): a plan with no `Plan-Box:` commit up to the tick has no snapshot set, so later landings of other plans move its digest; the drift is advisory (ruling R3 of agent/plans/PLAN-proof-tree.md), never LP5."""
    head = _commit(repo.root, {CLI: "a\n"}, "another plan's code", OTHER_SIG, "PLAN-other.md")
    _commit(repo.root, {CLI: "b\n"}, "later surface code", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    row = repo.row(head)
    assert repo.inputs(tick) != row["inputs"], "the fixture must move the digest"
    problems, notes = judge(gate, repo, row, tick)
    assert problems == [], problems
    assert len(notes) == 1, notes
    assert notes[0].startswith("STALE-BY 1 lp-fixture "), notes
    assert "PLAN-fx.md#%s" % SIG in notes[0]
    assert "has no Plan-Box commit up to the tick" in notes[0], notes
    assert RULING in notes[0], notes
    assert "handover re-proof owes a newer row" in notes[0], notes
    still = _commit(repo.root, {"README.md": "z\n"}, "docs only", None)
    fresh = repo.row(_git(repo.root, "rev-parse", "HEAD~1"))
    assert judge(gate, repo, fresh, still) == ([], []), "an unmoved digest admits with no note"


def test_control_the_same_shape_with_a_plan_commit_missing_from_the_head_stays_red(
    gate: Any, repo: Repo
) -> None:
    """THE CONTROL for the warning above: the later surface commit carries the plan's own trailer, so the plan has a Plan-Box commit the receipt's head lacks, and the row stays LP5."""
    head = _commit(repo.root, {CLI: "a\n"}, "another plan's code", OTHER_SIG, "PLAN-other.md")
    late = _commit(repo.root, {CLI: "b\n"}, "this plan's code after the proof", OTHER_SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, notes = judge(gate, repo, repo.row(head), tick)
    assert len(problems) == 1, problems
    assert late[:12] in problems[0]
    assert "PLAN-fx.md#%s" % SIG in problems[0]
    assert all("has no Plan-Box commit" not in n for n in notes), notes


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


# ------------------------------------------------------------------ plan-level trailers (lead ruling on PT8)

LP_SIG = "1ab0cafe"


def test_served_commits_prefers_the_box_then_its_plan_and_never_another_plan(
    gate: Any, repo: Repo
) -> None:
    own = _commit(repo.root, {CLI: "a\n"}, "the box's own code", SIG)
    sibling = _commit(repo.root, {CLI: "b\n"}, "a sibling box of the plan", OTHER_SIG)
    _commit(repo.root, {CLI: "c\n"}, "another plan", SIG, "PLAN-other.md")
    tick = _commit(repo.root, {"README.md": "t\n"}, "tick", None)
    trailers = gate.trailer_commits(repo.root, repo.base)

    def ancestor(a: str, b: str) -> bool:
        return gate._git(repo.root, "merge-base", "--is-ancestor", a, b) is not None

    assert gate.served_commits(trailers, "PLAN-fx.md", SIG, tick, ancestor) == [own]
    assert gate.served_commits(trailers, "PLAN-fx.md", LP_SIG, tick, ancestor) == [own, sibling]
    assert gate.served_commits(trailers, "PLAN-none.md", LP_SIG, tick, ancestor) == []


def test_an_lp_box_is_admitted_by_its_plans_trailer_commits_with_stale_by(
    gate: Any, repo: Repo
) -> None:
    _commit(repo.root, {CLI: "a\n"}, "plan code, box one", SIG)
    _commit(repo.root, {CLI: "b\n"}, "plan code, box two", OTHER_SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    _commit(repo.root, {CLI: "c\n"}, "surface code of another plan", SIG, "PLAN-other.md")
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    row = repo.row(head, LP_SIG)
    assert repo.inputs(tick) != row["inputs"], "the fixture must move the digest"
    problems, notes = judge(gate, repo, row, tick)
    assert problems == []
    assert len(notes) == 1
    assert notes[0].startswith("STALE-BY 1 "), notes
    assert "PLAN-fx.md#%s" % LP_SIG in notes[0]
    assert "2 Plan-Box commit(s)" in notes[0]


def test_control_box_level_only_misses_a_plan_commit_the_plan_level_rule_owes(
    gate: Any, repo: Repo
) -> None:
    """Box-level reading finds no commit of the LP box, so the row would pass on the no-trailer warning; the plan-level rule owes the plan's commit the head lacks and refuses it."""
    _commit(repo.root, {CLI: "a\n"}, "plan code, box one", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    late = _commit(repo.root, {CLI: "c\n"}, "plan code, box one, after the proof", SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, notes = judge(gate, repo, repo.row(head, LP_SIG), tick, level="box")
    assert problems == [], problems
    assert len(notes) == 1, notes
    assert "has no Plan-Box commit up to the tick" in notes[0], notes
    problems, notes = judge(gate, repo, repo.row(head, LP_SIG), tick)
    assert len(problems) == 1, "the plan-level rule owes the plan's later commit: %s" % problems
    assert late[:12] in problems[0]


def test_an_lp_box_row_missing_one_plan_commit_is_refused(gate: Any, repo: Repo) -> None:
    _commit(repo.root, {CLI: "a\n"}, "plan code, box one", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    late = _commit(repo.root, {CLI: "b\n"}, "plan code landed after the snapshot", OTHER_SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, _notes = judge(gate, repo, repo.row(head, LP_SIG), tick)
    assert len(problems) == 1, problems
    assert late[:12] in problems[0]
    assert "PLAN-fx.md#%s" % LP_SIG in problems[0]


# ------------------------------------------------------------------ which plan commits a receipt owes


def test_the_ticking_commit_is_never_owed_even_with_the_boxs_own_trailer(
    gate: Any, repo: Repo
) -> None:
    code = _commit(repo.root, {CLI: "a\n"}, "plan code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick the LP box", LP_SIG)
    trailers = gate.trailer_commits(repo.root, repo.base)

    def ancestor(a: str, b: str) -> bool:
        return gate._git(repo.root, "merge-base", "--is-ancestor", a, b) is not None

    assert gate.served_commits(trailers, "PLAN-fx.md", LP_SIG, tick, ancestor) == [code]
    problems, _notes = judge(gate, repo, repo.row(head, LP_SIG), tick)
    assert problems == [], problems


def test_an_uncontained_plan_commit_touching_no_surface_path_is_not_owed(
    gate: Any, repo: Repo
) -> None:
    _commit(repo.root, {CLI: "a\n"}, "plan code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    _commit(repo.root, {"docs/registry.md": "x\n"}, "generated outputs", OTHER_SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    problems, notes = judge(gate, repo, repo.row(head, LP_SIG), tick)
    assert problems == [], problems
    assert notes == [], "the digest did not move, so no STALE-BY"


def test_control_an_uncontained_plan_commit_touching_a_surface_path_stays_red(
    gate: Any, repo: Repo
) -> None:
    _commit(repo.root, {CLI: "a\n"}, "plan code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    _commit(repo.root, {"docs/registry.md": "x\n"}, "generated outputs", OTHER_SIG)
    late = _commit(repo.root, {CLI: "b\n"}, "plan code after the proof", OTHER_SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", LP_SIG)
    problems, _notes = judge(gate, repo, repo.row(head, LP_SIG), tick)
    assert len(problems) == 1, problems
    assert late[:12] in problems[0]


def test_control_a_gitlink_bump_after_the_proof_stays_red(gate: Any, repo: Repo) -> None:
    """The fu-approvals shape: a `private/account` pointer bump carrying the plan's trailer after the proof is owed by an `account` row."""
    _commit(repo.root, {"README.md": "a\n"}, "plan code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    (repo.root / "private" / "account").mkdir(parents=True)  # unpopulated, so `add -A` keeps it
    _git(repo.root, "update-index", "--add", "--cacheinfo", "160000,%s,private/account" % head)
    msg = "bump account\n\nPlan-Box: PLAN-fx.md#%s clauses=all\n" % SIG
    _git(repo.root, "commit", "-q", "-m", msg)
    bump = _git(repo.root, "rev-parse", "HEAD")
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    assert gate.surface_shas(repo.root, "%s..HEAD" % repo.base, ["account"]) == {bump}
    row = {**repo.row(head, LP_SIG), "surfaces": ["account"], "inputs": "x"}
    problems, _notes = judge(gate, repo, row, tick, inputs_at=lambda _c, _n: "x")
    assert len(problems) == 1, problems
    assert bump[:12] in problems[0]


def test_an_unknown_surface_list_keeps_every_plan_commit_owed(gate: Any, repo: Repo) -> None:
    _commit(repo.root, {"README.md": "a\n"}, "plan code", SIG)
    head = _commit(repo.root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    late = _commit(repo.root, {"docs/x.md": "b\n"}, "no surface path", OTHER_SIG)
    tick = _commit(repo.root, {"README.md": "tick\n"}, "tick", None)
    assert gate.surface_shas(repo.root, "%s..HEAD" % repo.base, ["no-such-surface"]) is None
    row = {**repo.row(head, LP_SIG), "surfaces": ["no-such-surface"]}
    problems, _notes = judge(gate, repo, row, tick, inputs_at=lambda _c, _n: row["inputs"])
    assert any(late[:12] in p for p in problems), problems


# ------------------------------------------------------------------ the handover re-proof (D6, box PT9)

HANDOVER_PLAN = """# PLAN: fixture

Status: in-progress
Owner: cafe0000
Depends-On: no-dep -- a fixture plan that stands alone
Priority: P2
Concurrency: parallel
Owns: %s
Live-Proof: bench -- the cli surface runs on bench

## Tasks

- [ ] T1 the cli code
- [%s] LP-bench [live] the bench smoke
  - Accept: `live-proof bench cli-bench`
"""


@dataclasses.dataclass
class Branch:
    """A fixture branch whose LP box is ticked after a snapshot row was taken and more surface code landed, so the snapshot rule admits the row as `STALE-BY`."""

    repo: Repo
    lp_sig: str
    served: str
    snapshot: str
    tick: str

    @property
    def root(self) -> pathlib.Path:
        return self.repo.root

    def row(self, head: str, *, rid: str, box: str | None = None, **over: Any) -> dict[str, Any]:
        row: dict[str, Any] = {
            **self.repo.row(head, box or self.lp_sig),
            "id": rid,
            "target": "bench",
            "status": "VERIFIED",
            "dirty": False,
            "at": "2026-12-03T10:00:%02dZ" % len(rid),
            "check": {"id": "cli-bench", "args": [], "rc": 0},
        }
        row.update(over)
        return row

    def ledger(self, *rows: dict[str, Any]) -> None:
        path = self.root / "agent" / "ledgers" / "live-proof.jsonl"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text("".join(json.dumps(r) + "\n" for r in rows), encoding="utf-8")

    def run(self, gate: Any, *extra: str) -> int:
        return gate.main(["--root", str(self.root), "--base", self.repo.base, *extra])


def _read_ledger(branch: Branch) -> str:
    return (branch.root / "agent" / "ledgers" / "live-proof.jsonl").read_text(encoding="utf-8")


def _boxes(rel: str, done: list[str], open_: list[str]) -> str:
    row = {
        "status": "in-progress",
        "owner": "cafe0000",
        "folder": "agent/plans",
        "moved_at": "",
        "open": len(open_),
        "done": len(done),
        "open_sigs": open_,
        "done_sigs": done,
    }
    return json.dumps({"plans": {rel: row}}, indent=1) + "\n"


@pytest.fixture
def branch(gate: Any, tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> Branch:
    return _make_branch(gate, tmp_path, monkeypatch, trailer=True)


@pytest.fixture
def bare_branch(gate: Any, tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> Branch:
    """The same branch with no `Plan-Box:` commit of the plan anywhere: its code commit carries `Plan-Box: none`."""
    return _make_branch(gate, tmp_path, monkeypatch, trailer=False)


def _make_branch(
    gate: Any,
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    *,
    trailer: bool,
    under: str = "",
) -> Branch:
    """The fixture branch; `under` is written beneath the LP box's Accept line in the ticking commit (a `(corrected ...)` or `(ticked)` line)."""
    root = tmp_path / "console"
    root.mkdir()
    real = gate.LT.validate_row

    def validate_row(row: dict[str, Any], **kw: Any) -> list[str]:
        # The row envelope (kept log, deploy record, registry argv) is validate_row's, tested on its own: a fixture row judged in this repository passes it, so the verdict is the handover rule's alone, while the gate's own selftest still drives the real judge.
        return [] if kw.get("root") == root else real(row, **kw)

    monkeypatch.setattr(gate.LT, "validate_row", validate_row)
    _git(root, "init", "-q", "-b", "main")
    open_text = HANDOVER_PLAN % (CLI, " ")
    plan = gate.make_plan(PLAN, open_text, ())
    sigs = {b.body.split()[0]: b.sig for b in gate.D.plan_boxes(plan.text)}
    t1, lp = sigs["T1"], sigs["LP-bench"]
    files = {
        PLAN: open_text,
        gate.BOXES_REL: _boxes(PLAN, [], [t1, lp]),
        "README.md": "x\n",
    }
    base = _commit(root, files, "base", None)
    repo = Repo(root, base)
    served = _commit(root, {CLI: "a\n"}, "the plan's code", t1 if trailer else None)
    snapshot = _commit(root, {"README.md": "snapshot\n"}, "snapshot tip", None)
    _commit(root, {CLI: "b\n"}, "surface code landed after the snapshot", None)
    tick = _commit(
        root,
        {PLAN: HANDOVER_PLAN % (CLI, "x") + under, gate.BOXES_REL: _boxes(PLAN, [lp], [t1])},
        "tick the LP box",
        None,
    )
    return Branch(repo, lp, served, snapshot, tick)


def test_handover_refuses_a_stale_by_box_with_no_newer_row_naming_box_target_and_check(
    gate: Any, branch: Branch, capsys: pytest.CaptureFixture[str]
) -> None:
    branch.ledger(branch.row(branch.snapshot, rid="lp-snap"))
    assert branch.run(gate, "--handover") == 1
    err = capsys.readouterr().err
    found = [line for line in err.splitlines() if line.strip().startswith("HANDOVER ")]
    assert len(found) == 1, err
    assert "LP-bench (%s)" % branch.lp_sig in found[0]
    assert "target bench" in found[0]
    assert "check cli-bench" in found[0]
    assert "lp-snap" in found[0]
    assert branch.tick[:12] in found[0], "the finding names the handed-over head"


def test_control_the_plain_run_passes_the_stale_branch(
    gate: Any, branch: Branch, capsys: pytest.CaptureFixture[str]
) -> None:
    """THE CONTROL: `--handover` judging like the plain run would pass the case above. The plain run admits the same row with a `STALE-BY` advisory and exits 0, so the exit 1 is the handover rule's doing."""
    branch.ledger(branch.row(branch.snapshot, rid="lp-snap"))
    assert branch.run(gate) == 0
    out = capsys.readouterr().out
    assert "STALE-BY 1 lp-snap" in out, out


def test_handover_is_cleared_by_a_verified_row_at_the_handed_over_head(
    gate: Any, branch: Branch
) -> None:
    """A batch row of the same target and check at the head clears it, whichever box it was recorded for (D6: one whole-branch re-proof)."""
    stale = branch.row(branch.snapshot, rid="lp-snap")
    batch = branch.row(branch.tick, rid="lp-batch", box="0badc0de")
    branch.ledger(stale, batch)
    assert branch.run(gate, "--handover") == 0


def test_handover_is_cleared_by_a_row_at_a_descendant_of_the_head(
    gate: Any, branch: Branch
) -> None:
    later = _commit(branch.root, {"README.md": "after the handover\n"}, "later", None)
    branch.ledger(
        branch.row(branch.snapshot, rid="lp-snap"),
        branch.row(later, rid="lp-later", box="0badc0de"),
    )
    _git(branch.root, "reset", "-q", "--hard", branch.tick)
    assert branch.run(gate, "--handover") == 0


@pytest.mark.parametrize(
    ("why", "over"),
    [
        ("another check", {"check": {"id": "account-smoke", "args": [], "rc": 0}}),
        ("another target", {"target": "hostinger"}),
        ("a failed run", {"status": "FAILED"}),
        ("a dirty tree", {"dirty": True}),
        ("a nonzero rc", {"check": {"id": "cli-bench", "args": [], "rc": 1}}),
    ],
)
def test_handover_is_not_cleared_by_a_row_that_is_not_the_same_verified_proof(
    gate: Any, branch: Branch, why: str, over: dict[str, Any]
) -> None:
    branch.ledger(
        branch.row(branch.snapshot, rid="lp-snap"),
        branch.row(branch.tick, rid="lp-other", box="0badc0de", **over),
    )
    assert branch.run(gate, "--handover") == 1, why


def test_handover_is_not_cleared_by_a_row_behind_surface_code_of_the_head(
    gate: Any, branch: Branch
) -> None:
    """A batch row at an ancestor of the head with surface code between them proves less than the head holds."""
    branch.ledger(
        branch.row(branch.snapshot, rid="lp-snap"),
        branch.row(branch.snapshot, rid="lp-before", box="0badc0de"),
    )
    assert branch.run(gate, "--handover") == 1


def test_handover_is_cleared_by_a_row_whose_head_differs_by_record_commits_only(
    gate: Any, branch: Branch
) -> None:
    """The landing tree commits the re-proof rows after the run, so its HEAD is a record commit past the row's head; no commit between them touches the row's surfaces, so the row proves the handed-over code."""
    branch.ledger(
        branch.row(branch.snapshot, rid="lp-snap"),
        branch.row(branch.tick, rid="lp-batch", box="0badc0de"),
    )
    _commit(branch.root, {"agent/ledgers/live-proof.jsonl": _read_ledger(branch)}, "rows", None)
    assert branch.run(gate, "--handover") == 0


def test_handover_passes_a_branch_without_stale_by_rows(
    gate: Any, branch: Branch, capsys: pytest.CaptureFixture[str]
) -> None:
    fresh = _git(branch.root, "rev-parse", branch.tick + "~1")
    branch.ledger(branch.row(fresh, rid="lp-fresh"))
    assert branch.run(gate, "--handover") == 0
    captured = capsys.readouterr()
    assert "  STALE-BY " not in captured.out, "no advisory line: %s" % captured.out
    assert "0 STALE-BY advisory(ies)" in captured.out
    assert "handover: 1 ticked LP box(es) judged, 0 STALE-BY, 0 owed" in captured.out
    assert "HANDOVER" not in captured.err


def test_handover_judges_only_the_newest_row_of_a_box(gate: Any, branch: Branch) -> None:
    """A stale row followed by a fresh row of the same box: the newest row is not STALE-BY, so nothing is owed."""
    fresh = _git(branch.root, "rev-parse", branch.tick + "~1")
    branch.ledger(
        branch.row(branch.snapshot, rid="lp-snap"),
        branch.row(fresh, rid="lp-fresh-row"),
    )
    assert branch.run(gate, "--handover") == 0


# ------------------------------------------------------------------ a plan with no Plan-Box commit (ruling ASKED:2026-12-20T06:00Z)


def test_a_bare_plan_box_with_a_moved_digest_passes_the_plain_run_as_stale_by(
    gate: Any, bare_branch: Branch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The 17-box shape of worklist #5c0976ef: the row's head is an ancestor of the tick, the plan has no Plan-Box commit, and surface code of another plan landed between them. The plain run reads it as one `STALE-BY` warning and exits 0."""
    bare_branch.ledger(bare_branch.row(bare_branch.snapshot, rid="lp-snap"))
    assert bare_branch.run(gate) == 0
    captured = capsys.readouterr()
    assert "LP5" not in captured.err, captured.err
    lines = [line for line in captured.out.splitlines() if "STALE-BY 1 lp-snap" in line]
    assert len(lines) == 1, captured.out
    assert "has no Plan-Box commit up to the tick" in lines[0]
    assert "1 of them for a plan with no Plan-Box commit" in captured.out, captured.out


def test_handover_owes_a_reproof_for_a_bare_plan_stale_by_box(
    gate: Any, bare_branch: Branch, capsys: pytest.CaptureFixture[str]
) -> None:
    """The warning does not weaken the handover (D6): the same box owes a row at the handed-over head before the merge."""
    bare_branch.ledger(bare_branch.row(bare_branch.snapshot, rid="lp-snap"))
    assert bare_branch.run(gate, "--handover") == 1
    err = capsys.readouterr().err
    found = [line for line in err.splitlines() if line.strip().startswith("HANDOVER ")]
    assert len(found) == 1, err
    assert "LP-bench (%s)" % bare_branch.lp_sig in found[0]
    assert "lp-snap" in found[0]


def test_handover_of_a_bare_plan_is_cleared_by_a_row_at_the_handed_over_head(
    gate: Any, bare_branch: Branch
) -> None:
    bare_branch.ledger(
        bare_branch.row(bare_branch.snapshot, rid="lp-snap"),
        bare_branch.row(bare_branch.tick, rid="lp-batch", box="0badc0de"),
    )
    assert bare_branch.run(gate, "--handover") == 0


def test_control_a_bare_plan_box_with_no_receipt_stays_lp4(
    gate: Any, bare_branch: Branch, capsys: pytest.CaptureFixture[str]
) -> None:
    bare_branch.ledger()
    assert bare_branch.run(gate) == 1
    err = capsys.readouterr().err
    assert any(line.strip().startswith("LP4 %s" % PLAN) for line in err.splitlines()), err


# ------------------------------------------------------------------ a superseded LP box owes no receipt (worklist #881a3569)

# The two real shapes: PLAN-settings-ui-gates.md (a `(corrected ...)` line opening with "superseded by") and PLAN-tutorial-recorder-licence.md (tick evidence opening with "superseded:"), read the way `wl_survey.retiring_line` reads a retiring correction.
SUPERSEDED_CORRECTION = (
    "    (corrected 2026-12-19, lead d778be9d) superseded by PLAN-other.md#dd264104: the other "
    "plan carries this bench deploy.\n"
    "    (ticked) 2026-12-19T13:02:51Z by d778be9d: closed as a duplicate of PLAN-other.md#dd264104\n"
)
SUPERSEDED_TICK = (
    "    (ticked) 2026-12-02 by d778be9d: superseded: dropped after the local dev gateway route "
    "change (operator ruling 2026-12-01, a29a1916d1)\n"
)
PLAIN_TICK = "    (ticked) 2026-12-02 by d778be9d: the bench smoke passed\n"
NARROWING = (
    "    (corrected 2026-12-19, lead d778be9d) narrowed to the settings page only; the crawl "
    "moves to a later box.\n"
    "    (ticked) 2026-12-19T13:02:51Z by d778be9d: the settings page smoke passed\n"
)


def _superseded_run(
    gate: Any,
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    under: str,
) -> tuple[int, str, str, Branch]:
    branch = _make_branch(gate, tmp_path, monkeypatch, trailer=True, under=under)
    branch.ledger()
    rc = branch.run(gate)
    captured = capsys.readouterr()
    return rc, captured.out, captured.err, branch


def _lp4_lines(err: str) -> list[str]:
    return [line for line in err.splitlines() if line.strip().startswith("LP4 %s" % PLAN)]


@pytest.mark.parametrize(
    "under", [SUPERSEDED_CORRECTION, SUPERSEDED_TICK], ids=["corrected", "tick"]
)
def test_a_superseded_lp_box_with_no_receipt_is_an_advisory_not_lp4(
    gate: Any,
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    under: str,
) -> None:
    rc, out, err, branch = _superseded_run(gate, tmp_path, monkeypatch, capsys, under)
    assert _lp4_lines(err) == [], err
    assert rc == 0, err
    lines = [line for line in out.splitlines() if line.strip().startswith("SUPERSEDED ")]
    assert len(lines) == 1, out
    assert "LP-bench (%s)" % branch.lp_sig in lines[0], lines[0]
    assert "superseded" in lines[0].split("):", 1)[1].lower(), lines[0]
    assert "1 superseded" in out, out


@pytest.mark.parametrize(
    "under", [PLAIN_TICK, NARROWING], ids=["plain-tick", "narrowing-correction"]
)
def test_control_a_ticked_lp_box_with_no_supersession_word_stays_lp4(
    gate: Any,
    tmp_path: pathlib.Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    under: str,
) -> None:
    rc, out, err, _branch = _superseded_run(gate, tmp_path, monkeypatch, capsys, under)
    assert rc == 1, out
    assert len(_lp4_lines(err)) == 1, err
    assert "SUPERSEDED " not in out, out


def test_control_the_fixture_tick_keeps_the_box_sig(gate: Any) -> None:
    """The lines written under the box must not move its sig, or the controls above would judge no box at all."""
    sigs = set()
    for under in ("", SUPERSEDED_CORRECTION, SUPERSEDED_TICK, PLAIN_TICK, NARROWING):
        plan = gate.make_plan(PLAN, HANDOVER_PLAN % (CLI, "x") + under, ())
        sigs |= {b.sig for t, b in gate.lp_boxes(plan)}
    assert len(sigs) == 1, sigs
