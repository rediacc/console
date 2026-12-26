"""`check:ci-plan-live-proof`, driven as a process against planted git trees.

WHAT THIS ADDS TO THE GATE'S OWN `--selftest`. The selftest plants into fixture TEXT and calls the rule functions with injected oracles; it proves the detectors. This file proves the path from disk and git to exit code: the plan walk, the plan-add dates that decide the V7 PENDING set, `plan-boxes.json` at the merge-base against the working tree, the author date of the ticking commit against `baseline_at` (a rebase keeps it), `--root`, `--base`, `--proof-map` and the exit codes 0, 1 and 77.

THE FIXTURE IS A REAL GIT REPOSITORY, because the forward-only cut is a fact about commits: a plan committed with no `baseline_at` set is in the migration set, a box ticked in a commit after it is bound. Commit dates are pinned through GIT_AUTHOR_DATE and GIT_COMMITTER_DATE, and every git call runs under `controls.fixture_git_env` so an exported GIT_INDEX_FILE cannot point the fixture at the caller's repository.
"""

import json
import pathlib
import subprocess
import sys

import wl_plandeps as D

from rediacc_ci import controls, paths
from rediacc_ci.proof import vm_tier
from rediacc_ci.tests.gates import harness
from rediacc_ci.tests.test_proof_vm_tier import make as make_vm

GATE = paths.from_root(".ci", "scripts", "quality", "check_plan_live_proof.py")
MAP = paths.from_root(".ci", "config", "proof-tiers.json")
BASELINE = "2026-10-28"
BEFORE = "2026-10-01T12:00:00+00:00"
ON_DAY = "2026-10-28T12:00:00+00:00"
AFTER = "2026-11-02T12:00:00+00:00"

_HEAD = (
    "# PLAN: %s\n\nStatus: in-progress\nOwner: cafe0000\n"
    "Depends-On: no-dep -- a fixture plan that stands alone\nPriority: P2\n"
    "Concurrency: parallel\nOwns: %s\n%s\n## Tasks\n\n- [ ] T1 the code\n%s"
)
LINE = "Live-Proof: bench -- the account surface runs on bench"
LP_BOX = "- [ ] LP-bench [live] the bench smoke\n  - Accept: `live-proof bench account-smoke`\n"


def _plan(
    name: str, owns: str = "private/account/src/x.ts", line: str | None = LINE, box: str = LP_BOX
) -> str:
    return _HEAD % (name, owns, line or "", box)


def _git(root: pathlib.Path, *args: str, when: str = BEFORE, committed: str | None = None) -> str:
    """Run git in the fixture. `when` is the author date and, unless `committed` overrides it (a rebased commit), the committer date too."""
    env = controls.fixture_git_env()
    env.update(
        GIT_AUTHOR_DATE=when,
        GIT_COMMITTER_DATE=committed or when,
        GIT_AUTHOR_NAME="fixture",
        GIT_AUTHOR_EMAIL="fixture@example.invalid",
        GIT_COMMITTER_NAME="fixture",
        GIT_COMMITTER_EMAIL="fixture@example.invalid",
    )
    proc = subprocess.run(
        ["git", "-C", str(root), *args], capture_output=True, text=True, check=True, env=env
    )
    return proc.stdout


def _boxes(root: pathlib.Path) -> None:
    """Regenerate the fixture's plan-boxes.json from its plan files, through the same box parser the gate reads."""
    plans = {}
    for path in sorted((root / "agent" / "plans").rglob("PLAN-*.md")):
        text = path.read_text(encoding="utf-8")
        boxes = D.plan_boxes(text)
        folder = path.parent.relative_to(root).as_posix()
        plans["%s/%s" % (folder, path.name)] = {
            "status": D.parse_header(text).status,
            "folder": folder,
            "open_sigs": sorted(b.sig for b in boxes if not b.done),
            "done_sigs": sorted(b.sig for b in boxes if b.done),
        }
    out = root / ".ci" / "config" / "plan-boxes.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"plans": plans}, indent=1), encoding="utf-8")


def _write(root: pathlib.Path, rel: str, text: str) -> None:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _commit(root: pathlib.Path, message: str, when: str) -> None:
    _boxes(root)
    _git(root, "add", "-A", when=when)
    _git(root, "commit", "-q", "-m", message, when=when)


def _seed(tmp_path: pathlib.Path) -> pathlib.Path:
    """`main` at one commit dated before the baseline: a required plan carrying its line and its LP box, and a docs-only plan. A `work` branch is checked out on top."""
    root = tmp_path / "tree"
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    _write(root, "agent/plans/PLAN-acct.md", _plan("acct"))
    _write(
        root, "agent/plans/PLAN-docs.md", _plan("docs", owns="docs/fixture/**", line=None, box="")
    )
    _commit(root, "seed", BEFORE)
    _git(root, "checkout", "-q", "-b", "work")
    return root


def _map(tmp_path: pathlib.Path, baseline: str | None = BASELINE) -> pathlib.Path:
    """The committed map with a baseline and a bench www check, so LP7 is silent unless a test plants it."""
    raw = json.loads(MAP.read_text(encoding="utf-8"))
    raw["tiers"]["live"]["baseline_at"] = baseline
    raw["tiers"]["live"]["checks"]["www-smoke"] = {
        "targets": ["bench"],
        "surfaces": ["www"],
        "deploy": "unrecorded",
        "what": "fixture",
        "steps": [{"id": "root", "argv": ["curl", "-fsS", "{origin}/"]}],
    }
    out = tmp_path / ("map-%s.json" % (baseline or "unset"))
    out.write_text(json.dumps(raw), encoding="utf-8")
    return out


def _gate(root: pathlib.Path, map_path: pathlib.Path, *argv: str) -> harness.RunResult:
    return _gate_on_base(root, map_path, "main", *argv)


# PLAN-ciquick-cpu.md W17. Every planted-tree run skips the gate's `controls_first` (`harness.without_controls`): about thirty runs each repeated the same 3.5 s of controls. `test_selftest_alone_is_green` and `test_the_real_tree_gets_a_verdict_not_a_crash` still run them, and check:ci-plan-live-proof runs them first on every CI run.
def _gate_on_base(
    root: pathlib.Path, map_path: pathlib.Path, base: str, *argv: str
) -> harness.RunResult:
    return harness.run(
        harness.without_controls(
            [
                sys.executable,
                str(GATE),
                "--root",
                str(root),
                "--base",
                base,
                "--proof-map",
                str(map_path),
                *argv,
            ]
        ),
        cwd=paths.repo_root(),
    )


def _tick_lp(root: pathlib.Path) -> None:
    path = root / "agent" / "plans" / "PLAN-acct.md"
    path.write_text(
        path.read_text(encoding="utf-8").replace("- [ ] LP-bench", "- [x] LP-bench"),
        encoding="utf-8",
    )


# --------------------------------------------------------------------------- the subject and its controls


def test_the_subject_exists(gate):
    if not GATE.is_file():
        gate.log_fail("subject under test is missing: %s" % paths.relative_to_root(GATE))
    gate.log_pass("subject under test is present")


def test_selftest_alone_is_green(gate):
    result = harness.run([sys.executable, str(GATE), "--selftest"], cwd=paths.repo_root())
    gate.assert_exit(0, result, "the planted controls must pass")
    gate.assert_contains(result.out, "control(s) passed", "the tally is printed")
    gate.log_pass("--selftest is green")


# THE REAL-TREE CASE LEFT THIS FILE, as in test_gate_unverified_downloads.py (PLAN-ciquick-cpu.md W16): `check:ci-plan-live-proof` runs this same script over the real tree in ci-quality.yml and in every pre-push run, where a crash is red by itself. Under the parallel test job of GitHub the copy here ran into its 300 s limit (2026-12-24).


# --------------------------------------------------------------------------- planted trees


def test_the_clean_tree_is_green(gate, tmp_path):
    result = _gate(_seed(tmp_path), _map(tmp_path))
    gate.assert_exit(0, result, "a required plan with its line and LP box, nothing ticked")
    gate.assert_contains(
        result.out, "1 required by the surface map", "the account plan is required"
    )
    gate.assert_contains(result.out, "ok plan live proof", "the green line")
    gate.log_pass("the clean fixture is green")


def test_a_conditional_box_with_no_trigger_line_is_printed_as_an_advisory(gate, tmp_path):
    root = _seed(tmp_path)
    box = "- [ ] N6 [writer] CONTINGENCY, opened only if the bound is high: move it\n"
    note = "ADVISORY D6 agent/plans/PLAN-docs.md: box N6"
    plan = "agent/plans/PLAN-docs.md"
    _write(root, plan, _plan("docs", owns="docs/fixture/**", line=None, box=box))
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(0, result, "the note is advisory")
    gate.assert_contains(result.out, note, "the note names the plan and the box")
    held = box + "  Trigger: the bound exceeds 2.5%\n"
    _write(root, plan, _plan("docs", owns="docs/fixture/**", line=None, box=held))
    result = _gate(root, _map(tmp_path))
    gate.assert_eq(note in result.out, False, "the sub-line answers the note")
    gate.log_pass("a conditional box with no Trigger: sub-line is named")


def test_a_plan_committed_after_the_baseline_without_the_line_is_lp1(gate, tmp_path):
    root = _seed(tmp_path)
    _write(root, "agent/plans/PLAN-late.md", _plan("late", line=None, box=""))
    _commit(root, "late plan", AFTER)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(1, result, "a new required plan with no Live-Proof line")
    gate.assert_contains(result.err, "LP1 agent/plans/PLAN-late.md", "LP1 names the plan")
    gate.log_pass("LP1 fires on a post-baseline plan")


def test_an_uncommitted_plan_without_the_line_is_lp1(gate, tmp_path):
    root = _seed(tmp_path)
    _write(root, "agent/plans/PLAN-draft.md", _plan("draft", line=None, box=""))
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(1, result, "a plan git has never seen is new, never pending")
    gate.assert_contains(result.err, "LP1 agent/plans/PLAN-draft.md", "LP1 names the plan")
    gate.log_pass("LP1 fires on an uncommitted plan")


def test_a_plan_committed_before_the_baseline_without_the_line_is_lp1(gate, tmp_path):
    root = _seed(tmp_path)
    _write(root, "agent/plans/PLAN-old.md", _plan("old", line=None, box=""))
    _commit(root, "old plan", BEFORE)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(1, result, "once baseline_at is set the V7 migration window is closed")
    gate.assert_contains(result.err, "LP1 agent/plans/PLAN-old.md", "LP1 names the plan")
    gate.log_pass("a pre-baseline plan without the line is LP1 once the baseline lands")


def test_with_no_baseline_a_committed_plan_without_the_line_is_pending(gate, tmp_path):
    root = _seed(tmp_path)
    _write(root, "agent/plans/PLAN-old.md", _plan("old", line=None, box=""))
    _commit(root, "old plan", BEFORE)
    result = _gate(root, _map(tmp_path, baseline=None))
    gate.assert_exit(1, result, "the unset baseline itself is LP7")
    gate.assert_contains(result.out, "PENDING (V7) agent/plans/PLAN-old.md", "the plan is pending")
    gate.assert_eq(
        "LP1 agent/plans/PLAN-old.md" in result.err, False, "and not LP1 while V7 is open"
    )
    gate.log_pass("with no baseline a committed plan without the line is PENDING, not LP1")


def test_an_lp_box_ticked_after_the_baseline_without_a_receipt_is_lp4(gate, tmp_path):
    root = _seed(tmp_path)
    _tick_lp(root)
    _commit(root, "tick the LP box", AFTER)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(1, result, "a tick with no receipt row")
    gate.assert_contains(result.err, "LP4 agent/plans/PLAN-acct.md", "LP4 names the plan")
    gate.assert_contains(result.out, "1 bound after %s" % BASELINE, "the transition is counted")
    gate.log_pass("LP4 fires on a bound tick")


def test_an_lp_box_ticked_on_the_baseline_day_is_exempt(gate, tmp_path):
    root = _seed(tmp_path)
    _tick_lp(root)
    _commit(root, "tick the LP box", ON_DAY)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(0, result, "the landing day is amnesty, the device P-A2 uses")
    gate.assert_contains(result.out, "1 LP box(es) among them, 0 bound", "seen and exempt")
    gate.log_pass("a tick on the baseline day is exempt")


def test_a_rebased_tick_keeps_its_author_date(gate, tmp_path):
    """A rebase rewrites the committer date to the rebase instant and keeps the author date; the forward-only cut reads the author date, so a tick made on the landing day stays exempt after the branch is rebased past it."""
    root = _seed(tmp_path)
    _tick_lp(root)
    _boxes(root)
    _git(root, "add", "-A", when=ON_DAY)
    _git(root, "commit", "-q", "-m", "tick the LP box", when=ON_DAY, committed=AFTER)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(0, result, "authored on the baseline day, committed after it by a rebase")
    gate.assert_contains(result.out, "1 LP box(es) among them, 0 bound", "seen and exempt")
    gate.log_pass("a rebased tick is judged by its author date")


def test_a_move_to_done_is_not_the_tick(gate, tmp_path):
    """A box ticked on the baseline day and moved to `_done/` after it stays exempt: the tick is the commit that closed the box, whatever folder the plan sits in later. Keyed on the path, the move read as a post-baseline tick and fired LP4."""
    root = _seed(tmp_path)
    _tick_lp(root)
    _commit(root, "tick the LP box", ON_DAY)
    plan = root / "agent" / "plans" / "PLAN-acct.md"
    text = plan.read_text(encoding="utf-8").replace("Status: in-progress", "Status: done")
    plan.unlink()
    _write(root, "agent/plans/_done/PLAN-acct.md", text)
    _commit(root, "close the plan", AFTER)
    result = _gate(root, _map(tmp_path))
    gate.assert_contains(result.out, "1 LP box(es) among them, 0 bound", "the tick stays exempt")
    gate.assert_eq("LP4" in result.err, False, "the move is not a tick: %r" % result)
    gate.assert_contains(result.err, "LP6 agent/plans/_done/PLAN-acct.md", "the finish is judged")
    gate.log_pass("a _done move keeps the box's own ticking commit")


def _two_box_plan(tmp_path: pathlib.Path, lp_ticked: bool) -> pathlib.Path:
    """`main` at one commit: the account plan with its LP box (ticked when `lp_ticked`) and a second box T2 still open, so the plan is unfinished at the base, beside the docs-only plan that keeps one plan live after the close. A `work` branch is checked out on top."""
    root = tmp_path / "tree"
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    text = _plan("acct") + "- [ ] T2 the rest\n"
    if lp_ticked:
        text = text.replace("- [ ] LP-bench", "- [x] LP-bench")
    _write(root, "agent/plans/PLAN-acct.md", text)
    _write(
        root, "agent/plans/PLAN-docs.md", _plan("docs", owns="docs/fixture/**", line=None, box="")
    )
    _commit(root, "seed", AFTER)
    _git(root, "checkout", "-q", "-b", "work")
    return root


def _finish(root: pathlib.Path) -> None:
    """Tick every open box of the account plan and move it to `_done/` with a done Status."""
    plan = root / "agent" / "plans" / "PLAN-acct.md"
    text = (
        plan.read_text(encoding="utf-8")
        .replace("Status: in-progress", "Status: done")
        .replace("- [ ] ", "- [x] ")
    )
    plan.unlink()
    _write(root, "agent/plans/_done/PLAN-acct.md", text)
    _commit(root, "tick the rest and close the plan", AFTER)


def test_a_box_ticked_before_the_base_is_not_rejudged_at_the_finish(gate, tmp_path):
    """An LP box ticked on an earlier branch, already in done_sigs at the merge-base, was judged by LP4/LP5 there. A plan that finishes on this branch because another box was open at the base does not re-judge that receipt: walking only base..HEAD, the box read as ticked by the first branch commit, and a rule landed later failed it."""
    root = _two_box_plan(tmp_path, lp_ticked=True)
    _finish(root)
    result = _gate(root, _map(tmp_path))
    gate.assert_eq("LP6" in result.err, False, "the pre-base tick is not re-judged: %r" % result)
    gate.assert_exit(0, result, "the plan finishes over a box ticked before the base")
    gate.log_pass("a box ticked before the base is not re-judged at the finish")


def test_a_box_ticked_on_the_branch_at_the_finish_is_still_judged(gate, tmp_path):
    """CONTROL: the same finish with the LP box still open at the base. The tick is this branch's, so LP6 judges it and finds no receipt."""
    root = _two_box_plan(tmp_path, lp_ticked=False)
    _finish(root)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(1, result, "a branch tick with no receipt row")
    gate.assert_contains(
        result.err, "LP6 agent/plans/_done/PLAN-acct.md", "the finish is judged on the branch"
    )
    gate.log_pass("a box ticked on the branch is still judged at the finish")


def test_no_merge_base_is_lp7_not_a_skip(gate, tmp_path):
    """LP4 to LP6 judge transitions against a merge-base. When none can be computed they judge nothing, so the run must be red: a green here would mean every tick on the branch went unchecked."""
    result = _gate_on_base(_seed(tmp_path), _map(tmp_path), "no-such-ref")
    gate.assert_exit(1, result, "no merge-base means LP4 to LP6 did not run")
    gate.assert_contains(result.err, "LP7", "the finding is LP7, vacuity")
    gate.assert_contains(result.err, "no merge-base", "and names why")
    gate.log_pass("a missing merge-base is LP7, never a silent skip")


def test_an_unset_baseline_is_lp7(gate, tmp_path):
    result = _gate(_seed(tmp_path), _map(tmp_path, baseline=None))
    gate.assert_exit(1, result, "no forward-only cut is a vacuous gate")
    gate.assert_contains(result.err, "baseline_at", "LP7 names the field")
    gate.log_pass("LP7 fires on an unset baseline_at")


def test_zero_live_plans_cannot_run(gate, tmp_path):
    root = tmp_path / "empty"
    (root / "agent" / "plans").mkdir(parents=True)
    _git(root, "init", "-q", "-b", "main")
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(77, result, "zero parsed plans is CANNOT RUN, never green")
    gate.assert_contains(result.err, "CANNOT RUN", "and says so")
    gate.log_pass("an empty corpus cannot run")


# --------------------------------------------------------------------------- --owed, the recorder's `_done/` door

DONE_REL = "agent/plans/_done/PLAN-acct.md"
MOVED_LINE = "(moved 2026-11-02 to agent/plans/PLAN-docs.md) LP-bench\n"


def _owed(root: pathlib.Path, map_path: pathlib.Path, base: str = "main") -> harness.RunResult:
    return _gate_on_base(root, map_path, base, "--owed", DONE_REL)


def _finish_box_moved_out(root: pathlib.Path) -> None:
    """Tick T1 and move the account plan to `_done/` with a done Status, its LP box carried out as a plain line: the shape PLAN-hostinger-upgrade-followups closed in."""
    plan = root / "agent" / "plans" / "PLAN-acct.md"
    text = (
        plan.read_text(encoding="utf-8")
        .replace("Status: in-progress", "Status: done")
        .replace("- [ ] T1", "- [x] T1")
        .replace(LP_BOX, MOVED_LINE)
    )
    plan.unlink()
    _write(root, DONE_REL, text)
    _commit(root, "close the plan with its LP box moved out", AFTER)


def test_owed_names_the_target_a_plan_finished_on_the_branch_still_owes(gate, tmp_path):
    root = _seed(tmp_path)
    _finish_box_moved_out(root)
    map_path = _map(tmp_path)
    result = _owed(root, map_path)
    gate.assert_exit(0, result, "the plan finished on the branch with no receipt")
    gate.assert_contains(result.out, "owed %s bench" % DONE_REL, "one owed line per target")
    verdict = _gate(root, map_path)
    gate.assert_exit(1, verdict, "the gate agrees")
    gate.assert_contains(verdict.err, "LP6 %s" % DONE_REL, "LP6 names the plan")
    gate.assert_contains(verdict.err, "byte-identical", "LP6 names the door")
    gate.log_pass("--owed names the owed target and the gate fires LP6 on the same plan")


def test_owed_is_silent_for_a_plan_finished_at_the_base(gate, tmp_path):
    """CONTROL: the same `_done/` plan, finished on `main` before the branch began, is not this branch's finish, so nothing is owed here."""
    root = tmp_path / "tree"
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    text = (
        _plan("acct")
        .replace("Status: in-progress", "Status: done")
        .replace("- [ ] T1", "- [x] T1")
        .replace(LP_BOX, MOVED_LINE)
    )
    _write(root, DONE_REL, text)
    _write(
        root, "agent/plans/PLAN-docs.md", _plan("docs", owns="docs/fixture/**", line=None, box="")
    )
    _commit(root, "seed", AFTER)
    _git(root, "checkout", "-q", "-b", "work")
    _write(root, "docs/fixture/x.md", "x\n")
    _commit(root, "an unrelated change", AFTER)
    result = _owed(root, _map(tmp_path))
    gate.assert_exit(1, result, "a finish at the base owes nothing on this branch")
    gate.assert_eq("owed " in result.out, False, "no owed line: %r" % result)
    gate.log_pass("--owed is 1 for a plan finished at the base")


def test_a_box_moved_back_and_ticked_with_no_row_is_lp4_and_lp6(gate, tmp_path):
    """CONTROL: restoring the box and ticking it is not a receipt. The tick is judged by LP4 and the finish still owes."""
    root = _seed(tmp_path)
    _finish_box_moved_out(root)
    done = root / DONE_REL
    done.write_text(
        done.read_text(encoding="utf-8").replace(
            MOVED_LINE, LP_BOX.replace("- [ ] LP-bench", "- [x] LP-bench")
        ),
        encoding="utf-8",
    )
    _commit(root, "move the LP box back and tick it", AFTER)
    map_path = _map(tmp_path)
    verdict = _gate(root, map_path)
    gate.assert_exit(1, verdict, "a restored tick with no row")
    gate.assert_contains(verdict.err, "LP4 %s" % DONE_REL, "the tick is LP4")
    gate.assert_contains(verdict.err, "LP6 %s" % DONE_REL, "the finish still owes")
    owed = _owed(root, map_path)
    gate.assert_exit(0, owed, "still owed")
    gate.log_pass("a restored, ticked box with no row is LP4 plus LP6")


def test_owed_with_no_merge_base_cannot_run(gate, tmp_path):
    """CONTROL: with no merge-base `--owed` cannot judge, and an empty answer there would read as nothing owed, so it is 77."""
    root = _seed(tmp_path)
    _finish_box_moved_out(root)
    result = _owed(root, _map(tmp_path), base="no-such-ref")
    gate.assert_exit(77, result, "no merge-base is CANNOT RUN")
    gate.assert_contains(result.err, "no merge-base", "and names why")
    gate.log_pass("--owed with no merge-base is 77")


# --------------------------------------------------------------------------- waived VM ladders (`live_proof record --vm-waived`)

WAIVED_ID = "lp-0123456789ab"
ASKED = "ASKED:2026-11-10T13:38Z"


def _rev(root: pathlib.Path, ref: str) -> str:
    return _git(root, "rev-parse", ref).strip()


def _waived_tree(tmp_path: pathlib.Path) -> tuple[pathlib.Path, str, str]:
    """The seed with one committed ledger row recorded at the work head with its VM ladder waived; (root, head, tree) of that row."""
    root = _seed(tmp_path)
    _write(root, ".gitignore", ".ci/cache/\n")
    _commit(root, "ignore the cache", BEFORE)
    head, tree = _rev(root, "HEAD"), _rev(root, "HEAD^{tree}")
    row = {
        "id": WAIVED_ID,
        "status": "VERIFIED",
        "plan": "agent/plans/PLAN-acct.md",
        "target": "bench",
        "head": head,
        "tree": tree,
        "surfaces": ["account"],
        "check": {"id": "account-smoke", "rc": 0},
        "ladder": {"vm": None, "waived": ASKED, "head_tree": tree},
    }
    _write(root, "agent/ledgers/live-proof.jsonl", json.dumps(row) + "\n")
    _commit(root, "the waived receipt", BEFORE)
    return root, head, tree


def _vm_receipt(root: pathlib.Path, tree: str, head: str, **over: object) -> None:
    """A schema-3 VM receipt that ran the account phase, archived the way vm:check archives it."""
    receipt = make_vm(
        tree=tree,
        head=head,
        phases={
            "renet": {"required": False, "ran": False},
            "account": {"required": True, "ran": True},
        },
        trigger={"base": "origin/main", "via": "@{push}", "hits": ["x"], "sides": ["account"]},
        runId="vmc-confirm-1",
    )
    receipt.update(over)
    assert vm_tier.validate(receipt) == [], vm_tier.validate(receipt)
    vm_tier.write(root, receipt)


def test_a_waived_row_with_no_vm_receipt_is_printed_owed_every_run(gate, tmp_path):
    root, _head, tree = _waived_tree(tmp_path)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(0, result, "an owed confirmation is advisory, never a finding")
    gate.assert_contains(
        result.out, "OWED-VM %s agent/plans/PLAN-acct.md bench" % WAIVED_ID, "named"
    )
    gate.assert_contains(result.out, "waived (%s) at tree %s" % (ASKED, tree[:12]), "with tree")
    gate.assert_contains(
        result.out,
        "waived VM ladders: 1 row(s), 0 confirmed, 1 owed (0 VERIFIED vm:check receipt(s)",
        "the count says nothing was read",
    )
    gate.log_pass("an unconfirmed waived row is OWED-VM")


def test_a_verified_receipt_of_the_rows_tree_confirms_it(gate, tmp_path):
    root, head, tree = _waived_tree(tmp_path)
    _vm_receipt(root, tree, head, status="FAILED", reason={"class": "step-failed"})
    control = _gate(root, _map(tmp_path))
    gate.assert_contains(control.out, "OWED-VM %s" % WAIVED_ID, "a FAILED receipt confirms nothing")
    _vm_receipt(root, tree, head)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(0, result, "green")
    gate.assert_eq("OWED-VM" in result.out, False, "no longer owed: %s" % result.out)
    gate.assert_contains(result.out, "CONFIRMED-VM %s" % WAIVED_ID, "confirmed")
    gate.assert_contains(result.out, "by VERIFIED vm:check vmc-confirm-1", "names the run")
    gate.assert_contains(result.out, "1 row(s), 1 confirmed, 0 owed (1 VERIFIED", "counted")
    gate.log_pass("a VERIFIED receipt of the tree confirms a waived row")


def test_a_verified_receipt_on_a_descendant_confirms_it_and_an_ancestor_does_not(gate, tmp_path):
    root, _head, _tree = _waived_tree(tmp_path)
    seed = _rev(root, "main")
    _vm_receipt(root, _rev(root, "main^{tree}"), seed)
    control = _gate(root, _map(tmp_path))
    gate.assert_contains(control.out, "OWED-VM %s" % WAIVED_ID, "an ancestor's receipt stays owed")
    _write(root, "docs/fixture/later.md", "later\n")
    _commit(root, "a later commit", BEFORE)
    _vm_receipt(root, _rev(root, "HEAD^{tree}"), _rev(root, "HEAD"))
    result = _gate(root, _map(tmp_path))
    gate.assert_eq("OWED-VM" in result.out, False, "a descendant confirms: %s" % result.out)
    gate.assert_contains(result.out, "CONFIRMED-VM %s" % WAIVED_ID, "confirmed")
    gate.log_pass("a descendant's VERIFIED receipt confirms; an ancestor's does not")


def _lp_sig() -> str:
    return next(b.sig for b in D.plan_boxes(_plan("acct")) if b.body.startswith("LP-bench"))


def _ticked_on_waived_row(tmp_path: pathlib.Path, waived: str) -> harness.RunResult:
    """The LP box ticked after the baseline on a matching row whose waived ladder carries `waived`."""
    tmp_path.mkdir()
    root = _seed(tmp_path)
    head, tree = _rev(root, "HEAD"), _rev(root, "HEAD^{tree}")
    row = {
        "id": WAIVED_ID,
        "status": "VERIFIED",
        "dirty": False,
        "plan": "agent/plans/PLAN-acct.md",
        "box": _lp_sig(),
        "target": "bench",
        "head": head,
        "tree": tree,
        "surfaces": ["account"],
        "check": {"id": "account-smoke", "args": [], "rc": 0},
        "ladder": {"vm": None, "waived": waived, "head_tree": tree},
    }
    _write(root, "agent/ledgers/live-proof.jsonl", json.dumps(row) + "\n")
    _tick_lp(root)
    _commit(root, "tick the LP box on a waived receipt", AFTER)
    return _gate(root, _map(tmp_path))


def test_lp5_names_a_malformed_waiver_on_a_ticked_receipt(gate, tmp_path):
    """A waived row is judged like any receipt; the hand-trimmed fixture row is LP5 for other reasons too, so the claim is only that the ladder reason appears for the bad token and not for the good one."""
    good = _ticked_on_waived_row(tmp_path / "good", ASKED)
    gate.assert_exit(1, good, "the trimmed fixture row is LP5 on its other fields")
    gate.assert_eq("ladder.waived" in good.err, False, "a well-formed waiver: %s" % good.err)
    bad = _ticked_on_waived_row(tmp_path / "bad", "ASKED:today")
    gate.assert_exit(1, bad, "red")
    gate.assert_contains(
        bad.err, "ladder.waived 'ASKED:today' is not ASKED:<YYYY-MM-DDTHH:MM>Z", "LP5 names it"
    )
    gate.log_pass("LP5 judges a waived ladder's shape")


# --------------------------------------------------------------------------- LP8, a box that waits on GitHub (PLAN-local-first-delivery L2)

GH_WAIT = "- [ ] T2 the edge check after the merge\n"
GH_WHY = " -- only the CD pipeline deploys the edge channel"


def _gh_tree(tmp_path: pathlib.Path, box: str) -> pathlib.Path:
    """The seeded tree plus a docs-only plan carrying `box`, committed on the work branch."""
    root = _seed(tmp_path)
    _write(root, "agent/plans/PLAN-gh.md", _plan("gh", owns="docs/gh/**", line=None, box=box))
    _commit(root, "a plan with a GitHub wait", AFTER)
    return root


def test_an_untagged_after_the_merge_box_is_lp8(gate, tmp_path):
    """CONTROL: before LP8 the gate printed nothing for this box and exited 0 under --lp8-enforce too."""
    root = _gh_tree(tmp_path, GH_WAIT)
    result = _gate(root, _map(tmp_path), "--lp8-enforce")
    gate.assert_exit(1, result, "an untagged GitHub wait is red when LP8 is enforced")
    gate.assert_contains(result.err, "LP8 agent/plans/PLAN-gh.md: box T2", "LP8 names the box")
    gate.assert_contains(result.err, "'after the merge'", "and the phrase it matched")
    gate.log_pass("an untagged after-the-merge box is LP8")


def test_lp8_is_enforced_by_default(gate, tmp_path):
    root = _gh_tree(tmp_path, GH_WAIT)
    result = _gate(root, _map(tmp_path))
    gate.assert_exit(1, result, "LP8_ENFORCED is True since PLAN-local-first-delivery L4 landed")
    gate.assert_contains(result.err, "LP8 agent/plans/PLAN-gh.md: box T2", "named as a finding")
    gate.assert_contains(result.out, "github waits (LP8, enforced", "the summary names the mode")
    gate.log_pass("an untagged GitHub wait reds the gate without --lp8-enforce")


def test_the_same_box_tagged_in_a_corrected_line_passes(gate, tmp_path):
    box = GH_WAIT + "  (corrected 2026-11-12, R2) GitHub-only: CD" + GH_WHY + ")\n"
    result = _gate(_gh_tree(tmp_path, box), _map(tmp_path), "--lp8-enforce")
    gate.assert_exit(0, result, "a valid GitHub-only tag clears the wait")
    gate.assert_contains(result.out, "github waits (LP8, enforced): 0", "and LP8 counted none")
    gate.log_pass("a GitHub-only tag in a (corrected ...) line passes")


def test_a_local_route_correction_passes(gate, tmp_path):
    box = GH_WAIT + "  (corrected 2026-11-12, R2) Local-route: deploy-bench" + GH_WHY + "\n"
    result = _gate(_gh_tree(tmp_path, box), _map(tmp_path), "--lp8-enforce")
    gate.assert_exit(0, result, "a Local-route naming a runner of the map clears the wait")
    gate.log_pass("a Local-route correction passes")


def test_a_why_under_twenty_characters_is_lp8(gate, tmp_path):
    box = GH_WAIT + "  (corrected 2026-11-12) GitHub-only: CD -- edge only\n"
    result = _gate(_gh_tree(tmp_path, box), _map(tmp_path), "--lp8-enforce")
    gate.assert_exit(1, result, "a short why does not clear the wait")
    gate.assert_contains(result.err, "under 20 characters", "LP8 says why")
    gate.log_pass("a why under 20 characters is LP8")


def test_a_ticked_box_is_not_judged(gate, tmp_path):
    root = _gh_tree(tmp_path, GH_WAIT.replace("- [ ]", "- [x]"))
    result = _gate(root, _map(tmp_path), "--lp8-enforce")
    gate.assert_exit(0, result, "a ticked box is history")
    gate.assert_not_contains(result.err, "LP8", "and LP8 is silent")
    gate.log_pass("a ticked box is not judged")


def test_a_map_without_github_waits_is_lp7(gate, tmp_path):
    raw = json.loads(_map(tmp_path).read_text(encoding="utf-8"))
    del raw["tiers"]["live"]["github_waits"]
    bare = tmp_path / "map-no-waits.json"
    bare.write_text(json.dumps(raw), encoding="utf-8")
    result = _gate(_seed(tmp_path), bare)
    gate.assert_exit(1, result, "an empty phrase list makes LP8 judge nothing")
    gate.assert_contains(result.err, "github_waits", "LP7 names the field")
    gate.log_pass("a map with no github_waits is LP7")
