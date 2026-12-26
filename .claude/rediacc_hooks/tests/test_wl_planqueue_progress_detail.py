"""The three readings of the Promoted plans (operator ruling ASKED:2026-12-07T07:44Z): what the open boxes wait on, the partly done boxes, and the pace, and the committed progress block that does NOT carry them.

Each number is known from the fixture below. The wait classes come from the writer survey compiler (`wl_survey.box_classes`, the rules of `compile_survey` over tracked inputs only), the partly done boxes from `agent/ledgers/plan-box-progress.jsonl`, and the pace from the git history of `.ci/config/plan-boxes.json` anchored at the newest `(ticked)` stamp of the Promoted plans. Those inputs are not what a commit-time copy or an RC export holds, so the readings ride the runtime in-flight block (`promoted_detail_lines`) and the committed block reads the plan files alone (worklist #30a6614f, #352d4a2a).
"""

from __future__ import annotations

import calendar
import contextlib
import importlib.util
import json
import os
import shutil
import subprocess
import time
import types
from typing import Any

import pytest

from rediacc_hooks import syspath
from rediacc_hooks.tests import wlfix

PQ = wlfix.import_wl("wl_planqueue")
S = wlfix.import_wl("wl_survey")
R = wlfix.import_wl("wl_planrec")
D = wlfix.import_wl("wl_plandeps")

HAND = (
    "# Plan queue\n\n"
    "## Promoted\n\n"
    "1. agent/plans/PLAN-mix.md -- the mixed plan\n"
    "2. agent/plans/PLAN-small.md -- one operator box\n\n"
)

MIX = (
    "# Mix\n\nStatus: approved\n\n## Tasks\n\n"
    "- [x] D1 [writer] An already ticked box number one.\n"
    "    (ticked) 2026-12-05T10:00:00Z by fixture: landed commit:abc1234\n"
    "- [x] D2 [writer] An already ticked box number two.\n"
    "    (ticked) 2026-12-04T09:00:00Z by fixture: landed commit:dead5678\n"
    "- [ ] C1 [writer] Build tools/new_thing.py with its unit test.\n"
    "- [ ] C2 [lead] The lead reviews the wiring of the module.\n"
    "- [ ] C3 [writer] Extend tools/README.md with the usage section.\n"
    "- [ ] L1 [live] Run the smoke check on bench and record the receipt.\n"
    "- [ ] L2 [hostinger] Restart the mail repository and read its logs.\n"
    "- [ ] P1 [writer] The retired box text for the old route.\n"
    "    (corrected 2026-12-01) Superseded by C1.\n"
    "- [ ] T1 [lead] Wait out the soak window before the promotion."
    " GitHub-only: soak -- the seven day soak runs only in GitHub CD on main\n"
    "- [ ] G1 [lead] Read the deploy result on main after the merge."
    " GitHub-only: CD -- the edge deploy runs only in GitHub CD after the merge\n"
    "- [ ] O1 [operator] The operator picks the region for the move.\n"
    "- [ ] U1 An untagged box that no rule decides at all.\n"
)

SMALL = (
    "# Small\n\nStatus: approved\n\n## Tasks\n\n"
    "- [x] S0 [writer] The ticked box of the small plan.\n"
    "    (ticked) 2026-12-03T00:00:00Z by fixture: landed commit:0badc0de\n"
    "- [ ] S1 [operator] The operator signs the vendor contract.\n"
)

ANCHOR = "2026-12-05T10:00Z"


def _git(root, *args, date=None):
    env = dict(os.environ)
    if date:
        env["GIT_AUTHOR_DATE"] = date
        env["GIT_COMMITTER_DATE"] = date
    subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True, env=env)


def _ledger(open_sigs, done_sigs) -> str:
    return json.dumps(
        {
            "plans": {
                "agent/plans/PLAN-mix.md": {
                    "open_sigs": sorted(open_sigs),
                    "done_sigs": sorted(done_sigs),
                }
            }
        },
        indent=2,
    )


def _sigs(text) -> dict[str, str]:
    return {D.box_id(body): sig for _i, _raw, body, sig in R.open_boxes(text)}


def _progress_rows() -> list[dict]:
    sig = _sigs(MIX)
    rel = "agent/plans/PLAN-mix.md"
    return [
        # L1: one part landed, the other owed to a live run: partly done, waiting only on a live run.
        {
            "kind": "define",
            "plan": rel,
            "sig": sig["L1"],
            "clauses": [
                {"id": "K1", "half": "code", "text": "the check"},
                {"id": "K2", "half": "live", "text": "the run"},
            ],
        },
        {
            "kind": "progress",
            "plan": rel,
            "sig": sig["L1"],
            "clause": "K1",
            "state": "landed",
            "ref": "abc",
        },
        {
            "kind": "progress",
            "plan": rel,
            "sig": sig["L1"],
            "clause": "K2",
            "state": "live-owed",
            "ref": "n",
        },
        # C1: one code part landed, one code part not: partly done, not live-only.
        {
            "kind": "define",
            "plan": rel,
            "sig": sig["C1"],
            "clauses": [
                {"id": "A", "half": "code", "text": "the module"},
                {"id": "B", "half": "code", "text": "the test"},
            ],
        },
        {
            "kind": "progress",
            "plan": rel,
            "sig": sig["C1"],
            "clause": "A",
            "state": "landed",
            "ref": "def",
        },
        # C2: only a live-owed row, no landed part: not partly done.
        {
            "kind": "progress",
            "plan": rel,
            "sig": sig["C2"],
            "clause": "all",
            "state": "live-owed",
            "ref": "n",
        },
    ]


def _judgment(root) -> dict:
    """The judge's PRESENT answer for C3, keyed the way `compile_survey` keys an UNSURE row."""
    box = next(b for b in S._read_boxes(str(root), ["agent/plans/PLAN-mix.md"]) if b.id == "C3")
    return {
        "plan": "PLAN-mix.md",
        "sig": box.sig,
        "block": S._hash(box.block),
        "binding": "",
        "class": "PRESENT",
        "evidence": "the usage section is on the branch",
        "by": "fixture",
        "at": "2026-12-05T11:00:00Z",
    }


@pytest.fixture
def root(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    (tmp_path / "tmp").mkdir()
    repo = tmp_path / "repo"
    plans = repo / "agent" / "plans"
    plans.mkdir(parents=True)
    (repo / "agent" / "ledgers").mkdir()
    (repo / "tools").mkdir()
    (repo / ".ci" / "config").mkdir(parents=True)
    (plans / "PLAN-mix.md").write_text(MIX, encoding="utf-8")
    (plans / "PLAN-small.md").write_text(SMALL, encoding="utf-8")
    (repo / PQ.QUEUE_REL).write_text(HAND, encoding="utf-8")
    (repo / "tools" / "README.md").write_text("tools\n", encoding="utf-8")
    _git(repo, "init", "-q")
    _git(repo, "config", "user.email", "f@example.invalid")
    _git(repo, "config", "user.name", "fixture")
    ledger = repo / ".ci" / "config" / "plan-boxes.json"
    history: tuple[tuple[str, set[str], set[str]], ...] = (
        ("2026-11-25T10:00:00Z", {"a", "b"}, set()),
        ("2026-12-02T10:00:00Z", {"a", "b", "c"}, {"d"}),
        ("2026-12-05T08:00:00Z", {"a", "b", "c", "e"}, {"d"}),
    )
    for when, opened, done in history:
        ledger.write_text(_ledger(opened, done), encoding="utf-8")
        _git(repo, "add", "-A")
        _git(repo, "commit", "-q", "-m", "ledger at %s" % when, date=when)
    # The working tree: the pending tick commit not made yet.
    ledger.write_text(_ledger({"b", "c", "e"}, {"a", "d", "f"}), encoding="utf-8")
    (repo / "agent" / "ledgers" / "plan-box-progress.jsonl").write_text(
        "".join(json.dumps(r) + "\n" for r in _progress_rows()), encoding="utf-8"
    )
    (repo / S.LEDGER_REL).write_text(json.dumps(_judgment(repo)) + "\n", encoding="utf-8")
    return repo


# ---- the wait classes -------------------------------------------------------------------------


def test_each_open_box_gets_its_survey_class(root):
    got = S.box_classes(str(root), ["agent/plans/PLAN-mix.md", "agent/plans/PLAN-small.md"])
    sig = _sigs(MIX)
    mix = "agent/plans/PLAN-mix.md"
    want = {
        "C1": S.CODE_START,
        "C2": S.CODE_LEAD,
        "C3": S.PRESENT,
        "L1": S.HAND_DRILL,
        "L2": S.HAND_DRILL,
        "P1": S.CLOSED_BY_RULING,
        "T1": S.TIME,
        "G1": S.GITHUB,
        "O1": S.OPERATOR,
        "U1": S.UNSURE,
    }
    assert {k: got[(mix, sig[k])] for k in want} == want
    assert got[("agent/plans/PLAN-small.md", _sigs(SMALL)["S1"])] == S.OPERATOR


def test_wait_buckets_name_the_seven_groups_in_order():
    assert S.WAITS == ("code", "live", "unticked", "time", "operator", "github", "unsure")
    assert {S.WAIT_OF[c] for c in S.CLASSES} == set(S.WAITS)


def test_without_its_judgment_the_present_box_reads_code_owed(root):
    """CONTROL for C3: the judge's PRESENT answer is the only thing that moves it; unjudged, a ready writer box is code owed."""
    (root / S.LEDGER_REL).write_text("", encoding="utf-8")
    got = S.box_classes(str(root), ["agent/plans/PLAN-mix.md"])
    assert got[("agent/plans/PLAN-mix.md", _sigs(MIX)["C3"])] == S.CODE_START


def test_no_file_on_disk_or_in_a_commit_moves_a_class(root):
    """The classing reads the plan files and the judgment ledger only, so a code commit that adds a file a box names cannot make the committed block stale."""
    key = ("agent/plans/PLAN-mix.md", _sigs(MIX)["C1"])
    assert S.box_classes(str(root), ["agent/plans/PLAN-mix.md"])[key] == S.CODE_START
    (root / "tools" / "new_thing.py").write_text("x = 1\n", encoding="utf-8")
    assert S.box_classes(str(root), ["agent/plans/PLAN-mix.md"])[key] == S.CODE_START
    _git(root, "add", "tools/new_thing.py")
    _git(root, "commit", "-q", "-m", "the file", date="2026-12-06T09:00:00Z")
    assert S.box_classes(str(root), ["agent/plans/PLAN-mix.md"])[key] == S.CODE_START


def test_the_live_survey_still_reads_the_file(root):
    """CONTROL for the case above: `compile_survey`, the writers-now reading, keeps rule 8 over the checkout, so the static mode is the block's alone."""
    (root / "tools" / "new_thing.py").write_text("x = 1\n", encoding="utf-8")
    model = S.compile_survey(
        str(root),
        plans=["agent/plans/PLAN-mix.md"],
        bindings={},
        trees=[],
        judgments=[],
        probe=S.static_probe(),
        resolve=lambda *_a, **_k: None,
        live_ids=(),
    )
    row = model.row("agent/plans/PLAN-mix.md", _sigs(MIX)["C1"])
    assert row.cls == S.UNSURE
    assert row.rule == "8-present"


def test_classes_are_cached_by_input_hash(root, monkeypatch):
    rels = ["agent/plans/PLAN-mix.md"]
    first = S.box_classes(str(root), rels)
    calls = []
    real = S._Compiler.run

    def counted(self):
        calls.append(1)
        return real(self)

    monkeypatch.setattr(S._Compiler, "run", counted)
    assert S.box_classes(str(root), rels) == first
    assert calls == [], "an unchanged input set is read from the cache"
    plan = root / "agent" / "plans" / "PLAN-mix.md"
    plan.write_text(MIX.replace("- [ ] O1 [operator]", "- [x] O1 [operator]"), encoding="utf-8")
    again = S.box_classes(str(root), rels)
    assert calls == [1], "a plan edit recompiles"
    assert len(again) == len(first) - 1


# ---- the partly done boxes ---------------------------------------------------------------------


def test_partial_counts_landed_and_live_only_boxes(root):
    sig = _sigs(MIX)
    got = PQ.partial_boxes(str(root), "agent/plans/PLAN-mix.md", set(sig.values()))
    assert got == PQ.Partial(boxes=2, landed=2, live_only=1, owed=1)


def test_a_ticked_box_is_not_partly_done(root):
    sig = _sigs(MIX)
    still_open = set(sig.values()) - {sig["L1"]}
    got = PQ.partial_boxes(str(root), "agent/plans/PLAN-mix.md", still_open)
    assert got == PQ.Partial(boxes=1, landed=1, live_only=0, owed=0)


# ---- the pace ----------------------------------------------------------------------------------


def test_pace_counts_ticks_and_additions_against_the_ledger_history(root):
    pace = PQ.pace(str(root), [MIX, SMALL])
    assert pace.anchor == ANCHOR
    assert pace.windows == (("24 hours", 2, 2), ("7 days", 3, 4))


def test_pace_is_the_same_after_the_pending_commit(root):
    """The block is rendered before the commit that carries it and compared after it: the commit must not move the numbers."""
    before = PQ.pace(str(root), [MIX, SMALL])
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "the tick", date="2026-12-06T12:00:00Z")
    assert PQ.pace(str(root), [MIX, SMALL]) == before


def test_the_ten_day_rate_counts_each_plans_ticks_and_additions(root):
    """The ledger 10 days before the anchor (the 2026-11-25 commit: a and b open) against the working tree (b, c, e open; a, d, f done): 3 ticked and 4 added, all in PLAN-mix.md."""
    rate = PQ.pace(str(root), [MIX, SMALL]).rate
    assert rate == PQ.Rate(10, {"PLAN-mix.md": 3}, {"PLAN-mix.md": 4})
    assert rate.per_day({"PLAN-mix.md", "PLAN-small.md"}) == (0.3, 0.4)
    assert rate.per_day({"PLAN-small.md"}) == (0.0, 0.0)


def test_the_ten_day_rate_needs_history_that_old(root):
    """CONTROL: a box ledger whose history starts after the 10-day cut gives no rate, and the estimate says so instead of dividing by a short window."""
    view = PQ._wl("wl_survey").tracked_view(str(root))
    anchor = PQ.pace(str(root), [MIX, SMALL]).at

    class Short:
        def log(self, rel):
            return [(sha, at) for sha, at in view.log(rel) if at > anchor - 7 * 86400]

        def show(self, sha, rel):
            return view.show(sha, rel)

    got = PQ.pace(str(root), [MIX, SMALL], Short())
    assert got.rate == PQ.Rate()
    detail = PQ.Detail({}, {}, {}, got)
    assert PQ._estimate_lines((), detail) == [
        "10-day pace: the box ledger history does not reach 10 days before %s, so no estimate."
        % ANCHOR
    ]


def test_estimate_at_a_positive_net_rate_gives_a_date():
    start = calendar.timegm((2026, 12, 5, 10, 0, 0))
    est = PQ.estimate(100, 7.0, 2.0, start)
    assert not est.growing
    assert est.net_date == "2026-12-25", "100 open at a net 5 a day is 20 days"
    assert est.gross_date == "2026-12-20", "100 open at 7 ticked a day is 15 days"


def test_estimate_of_a_growing_queue_keeps_the_gross_date():
    start = calendar.timegm((2026, 12, 5, 10, 0, 0))
    est = PQ.estimate(11, 0.3, 0.4, start)
    assert est.growing
    assert est.net_date == ""
    assert est.gross_date == "2027-01-11"
    none = PQ.estimate(11, 0.0, 0.4, start)
    assert none.growing
    assert (none.net_date, none.gross_date) == ("", "")


def test_a_shrinking_queue_renders_the_net_date(root):
    """The working-tree ledger with a and b ticked and nothing added since the 10-day cut: 0.2 ticked a day, 11 open boxes, 55 days."""
    ledger = root / PQ.BOX_LEDGER_REL
    ledger.write_text(_ledger(set(), {"a", "b"}), encoding="utf-8")
    lines = PQ.promoted_detail_lines(str(root), HAND)
    assert (
        "  - 10-day pace of the Promoted plans, to the newest tick (%s): 0.2 ticked/day, 0.0 added/day, net 0.2/day."
        % ANCHOR
    ) in lines
    assert "  - Estimated completion: 2027-01-29 (11 open boxes at a net 0.2 boxes/day)." in lines
    assert not any("growing" in line for line in lines)
    assert lines[-2].endswith("est. done 2027-01-24 at 0.2 ticked/day."), lines[-2]
    assert lines[-1] == "  - PLAN-small.md: operator 1; no recent ticks."


def test_pace_without_a_stamp_says_so(root):
    pace = PQ.pace(str(root), ["# P\n\n- [ ] X1 open\n"])
    assert pace.anchor == ""
    assert pace.windows == ()


# ---- the in-flight readings and the committed block ---------------------------------------------


def test_the_in_flight_readings_carry_the_three_summary_lines_and_each_plan(root):
    lines = PQ.promoted_detail_lines(str(root), HAND)
    assert lines[0].startswith("- Promoted readings (runtime")
    assert lines[1] == (
        "  - Open boxes wait on: code 2, live run 2, done but not ticked 2, time 1, operator 2, GitHub 1, unsure 1."
    )
    assert lines[2] == (
        "  - Partly done: 2 open boxes with landed parts (2 parts landed), 1 of them waiting only on a live run (1 part owed)."
    )
    assert (
        lines[3] == "  - Pace, last 24 hours to the newest tick (%s): 2 ticked, 2 added." % ANCHOR
    )
    assert lines[4] == "  - Pace, last 7 days to the newest tick (%s): 3 ticked, 4 added." % ANCHOR
    assert lines[5] == (
        "  - 10-day pace of the Promoted plans, to the newest tick (%s): 0.3 ticked/day, 0.4 added/day, net -0.1/day."
        % ANCHOR
    )
    assert lines[6] == (
        "  - Estimated completion: no net date, the queue is growing (adding 0.4 boxes/day, ticking 0.3/day)."
    )
    assert lines[7] == (
        "  - Estimated completion at the ticking pace alone: 2027-01-11 (11 open boxes at 0.3 ticked/day)."
    )
    # A checkout with no lease and no land queue: every lease line counts zero, nothing is unavailable.
    assert lines[8:15] == [
        "  - Leases open: 0.",
        "  - Leases finished and waiting to land (not queued, deferred or held): 0.",
        "  - Leases in the landing queue: 0 (0 pending, 0 running).",
        "  - Leases deferred by a landing batch: 0.",
        "  - Leases held, do not land: 0.",
        "  - Leases collectable by gc: 0.",
        "  - Oldest finished lease waiting to land: none.",
    ]
    assert lines[15] == (
        "  - PLAN-mix.md: code 2, live run 2, done but not ticked 2, time 1, operator 1, GitHub 1, unsure 1; "
        "partly done 2 (1 waiting only on a live run); est. done 2027-01-08 at 0.3 ticked/day."
    )
    assert lines[16] == "  - PLAN-small.md: operator 1; no recent ticks."
    assert len(lines) == 17
    assert "\u2014" not in "".join(lines)


def test_the_in_flight_block_renders_the_readings_last(root):
    lines = tuple(PQ.promoted_detail_lines(str(root), HAND))
    body = PQ.render_inflight(PQ.InFlight(promoted=lines))
    assert body.endswith("\n".join(lines) + "\n")
    assert PQ.render_inflight(PQ.InFlight()).count("Promoted readings") == 0


def test_the_committed_block_holds_only_the_plan_counts(root):
    body = PQ.progress_text(PQ.with_fresh_progress(str(root), HAND))
    assert body.splitlines()[:4] == [
        "Promoted, from the plan files:",
        "- Plans done: 0 of 2.",
        "- Boxes done: 3 of 14 (21%).",
        "- Boxes open: 11.",
    ]
    assert "| # | Plan | Boxes done | State |" in body
    assert "| 1 | PLAN-mix.md | 2/12 | 10 open |" in body
    for reading in ("wait on", "Partly done", "Pace", "pace", "Estimated", "Columns:", "Leases"):
        assert reading not in body, reading
    assert PQ.problems(str(root), update=True) == []
    assert PQ.problems(str(root)) == [], "CONTROL: a fresh render is silent"


# ---- the commit-time copy and the RC export render what the working tree rendered ---------------
# The block is rendered in the working tree by `--rendered-only --update` and judged twice more on copies with no `.git`: the commit-policy pre-commit hook checks the commit's index out into a scratch tree and runs the checker there with GIT_DIR and GIT_WORK_TREE naming the repository and that tree (`artifacts.judge`), and check:ci-plan-record RC exports HEAD's `agent/` into a scratch directory (`check_plan_record.export_head_agent`).

GATE = wlfix.STOP_DIR.parents[2] / ".ci" / "scripts" / "quality" / "check_plan_record.py"


@pytest.fixture(scope="module")
def cpr():
    """check_plan_record loaded from its file, the way `.ci/rediacc_ci/tests/test_plan_record_index_view.py` loads it."""
    with pytest.MonkeyPatch.context() as mp:
        mp.delenv("PLAN_RECORD_ROOT", raising=False)
        mp.syspath_prepend(str(GATE.parent))
        spec = importlib.util.spec_from_file_location("check_plan_record_progress_detail", GATE)
        assert spec is not None
        assert spec.loader is not None
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
    return mod


def _rendered(root) -> str:
    """Write the fresh block into the working tree's queue file, as `--rendered-only --update` does, and return the block."""
    assert PQ.problems(str(root), update=True) == []
    block = PQ.progress_text((root / PQ.QUEUE_REL).read_text(encoding="utf-8")) or ""
    assert "| 1 | PLAN-mix.md | 2/12 | 10 open |" in block, block
    return block


def _commit_tree(root, tmp_path, monkeypatch, leave_out=()):
    """The pre-commit hook's copy of the commit (`artifacts.checkout_tree` and `judge`): every working-tree change staged into a copy of the index, except `leave_out`, checked out under a directory with no `.git`, and GIT_DIR and GIT_WORK_TREE set the way the hook sets them for its checker."""
    index = tmp_path / "commit-index"
    shutil.copy(root / ".git" / "index", index)
    env = dict(os.environ, GIT_INDEX_FILE=str(index))
    spec = ["."] + [":(exclude)%s" % p for p in leave_out]
    subprocess.run(
        ["git", "-C", str(root), "add", "-A", "--", *spec], check=True, env=env, capture_output=True
    )
    tree = tmp_path / "commit-tree"
    subprocess.run(
        ["git", "-C", str(root), "checkout-index", "-a", "--prefix=%s/" % tree],
        check=True,
        env=env,
        capture_output=True,
    )
    assert not (tree / ".git").exists()
    monkeypatch.setenv("GIT_DIR", str(root / ".git"))
    monkeypatch.setenv("GIT_WORK_TREE", str(tree))
    return tree


def test_the_commit_tree_renders_the_block_the_working_tree_rendered(root, tmp_path, monkeypatch):
    want = _rendered(root)
    tree = _commit_tree(root, tmp_path, monkeypatch)
    assert PQ.progress_text(PQ.with_fresh_progress(str(tree), HAND)) == want
    assert PQ.problems(str(tree)) == [], (
        "the commit-time check passes the commit that carries the render"
    )


def _commit_render(root) -> str:
    """Commit the pending tick, then the render, the way a session lands them; return the committed block."""
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "the tick", date="2026-12-06T12:00:00Z")
    want = _rendered(root)
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "the render", date="2026-12-06T12:05:00Z")
    return want


def test_an_rc_export_of_head_renders_the_committed_block(root, tmp_path, cpr):
    """check:ci-plan-record RC renders HEAD's `agent/` exported into a directory with no git, and renders the committed block."""
    want = _commit_render(root)
    export = tmp_path / "export"
    export.mkdir()
    assert cpr.export_head_agent(root, export) == ""
    assert not (export / ".git").exists()
    assert PQ.progress_text(PQ.with_fresh_progress(str(export), HAND)) == want
    assert PQ.problems(str(export)) == []


# ---- the committed block is a function of agent/plans alone (worklist #30a6614f, #352d4a2a) ------


def test_an_export_of_the_plans_alone_renders_the_working_tree_block(root, tmp_path):
    """The committed block renders the same bytes from a copy of `agent/plans` with no `.git`, no ledgers and no box ledger as from the working tree, which holds all three: nothing outside the plan files moves it."""
    want = PQ.progress_text(PQ.with_fresh_progress(str(root), HAND))
    export = tmp_path / "plans-only"
    shutil.copytree(root / "agent" / "plans", export / "agent" / "plans")
    assert not (export / ".git").exists()
    assert not (export / "agent" / "ledgers").exists()
    assert not (export / PQ.BOX_LEDGER_REL).exists()
    got = PQ.progress_text(PQ.with_fresh_progress(str(export), HAND))
    assert got == want


# ---- the lease lines (operator request 2026-12-07) ----------------------------------------------
# One fact per line next to the completion estimate, read through the lease registry, the hold records, the land queue and gc's cached verdict. The fixture below is a main checkout with nine leases whose every count is known, a land queue file and a gc reading cache.

NOW = calendar.timegm((2026, 12, 7, 12, 0, 0, 0, 0, 0))
LQ = syspath.import_from_ci("rediacc_ci.dev.land_queue")


def _stamp(epoch) -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(epoch))


def _lease_main(tmp_path, leases, cache=None, queue=None, holds=None, finished=None):
    """A main checkout under `tmp_path/main`: `leases` {id: (tree on disk, created epoch)}, the gc `cache` rows (None writes no cache), `queue` events, `holds` {id: record} and `finished` {id: epoch}."""
    main = tmp_path / "main"
    main.mkdir()
    _git(main, "init", "-q")
    records = main / ".git" / LQ.RECORD_DIR
    records.mkdir()
    holder = main / ".claude" / "worktrees"
    holder.mkdir(parents=True)
    for lease_id, (tree, created) in leases.items():
        path = holder / lease_id
        if tree:
            path.mkdir()
        (records / ("%s.json" % lease_id)).write_text(
            json.dumps({"id": lease_id, "path": str(path), "created_at": _stamp(created)}),
            encoding="utf-8",
        )
    for lease_id, record in (holds or {}).items():
        (records / ("%s.hold" % lease_id)).write_text(json.dumps(record), encoding="utf-8")
    for lease_id, at in (finished or {}).items():
        (records / ("%s.finished" % lease_id)).write_text(
            json.dumps({"finished_at": at}), encoding="utf-8"
        )
    if queue is not None:
        (main / ".git" / LQ.QUEUE).write_text(
            "".join((e if isinstance(e, str) else json.dumps(e)) + "\n" for e in queue),
            encoding="utf-8",
        )
    if cache is not None:
        path = PQ.lease_cache_path(main)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(cache), encoding="utf-8")
    return main


def _row(live=False, writer=False, unlanded=False, collectable=False) -> dict:
    return {"live": live, "writer": writer, "unlanded": unlanded, "collectable": collectable}


HAND_WHY = "needs-hand-resolution: x.py; a writer runs `./run.sh worktree refresh t-e --resolve`"
AREA_WHY = "touches the open area family:x (gate(s) check:x) and waits for that area's repair batch"
HELD_WHY = "is held for #abcdef12: do not land -- superseded"


@pytest.fixture
def leases(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    (tmp_path / "tmp").mkdir()
    ids = ("t-a", "t-b", "t-c", "t-d", "t-e", "t-f", "t-g", "t-h", "t-i")
    tree = dict.fromkeys(ids, (True, NOW - 3600))
    tree["t-c"] = (True, NOW - 3 * 3600)
    tree["t-gone"] = (False, NOW - 9000)
    rows = {
        "t-a": _row(live=True, writer=True, unlanded=True),
        "t-b": _row(unlanded=True),
        "t-c": _row(unlanded=True),
        "t-d": _row(unlanded=True),
        "t-e": _row(unlanded=True),
        "t-f": _row(unlanded=True),
        "t-g": _row(unlanded=True),
        "t-h": _row(collectable=True),
        "t-i": _row(unlanded=True),
        "t-gone": _row(collectable=True),
    }
    queue = [
        {"event": "enqueue", "n": 1, "ids": ["t-d"], "me": "fixture"},
        {"event": "enqueue", "n": 2, "ids": ["t-i"], "me": "fixture"},
        {"event": "start", "n": 2},
        {"event": "enqueue", "n": 3, "ids": ["t-e", "t-f", "t-g"], "me": "fixture"},
        {"event": "start", "n": 3},
        {"event": "done", "n": 3, "rc": 1},
        {"event": "deferred", "n": 3, "id": "t-e", "why": HAND_WHY},
        {"event": "deferred", "n": 3, "id": "t-f", "why": AREA_WHY},
        {"event": "deferred", "n": 3, "id": "t-g", "why": HELD_WHY},
    ]
    return _lease_main(
        tmp_path,
        tree,
        cache={"at": NOW - 150, "rows": rows, "error": ""},
        queue=queue,
        holds={"t-g": {"item": "abcdef12", "reason": "do not land -- superseded"}},
        finished={"t-b": NOW - 2 * 3600 + 300},
    )


def _no_spawn(main):
    raise AssertionError("a fresh reading starts no child: %s" % main)


def test_the_lease_lines_count_each_kind(leases):
    lines = PQ.lease_lines(str(leases), now=NOW, spawn=_no_spawn)
    assert lines == [
        "Leases open: 9 (1 with a live writer; gc reading as of 2026-12-07T11:57Z, 2m old).",
        "Leases finished and waiting to land (not queued, deferred or held): 2.",
        "Leases in the landing queue: 2 (1 pending, 1 running).",
        "Leases deferred by a landing batch: 3 (needs hand resolution 1, open area 1, held 1).",
        "Leases held, do not land: 1.",
        "Leases collectable by gc: 2.",
        "Oldest finished lease waiting to land: t-c, 3h 00m since its writer finished.",
    ]
    assert "—" not in "".join(lines)


def test_a_lease_tree_reads_its_main_checkout(leases):
    """A render inside a lease tree that is no linked tree of the store is refused as a main checkout, and says so instead of raising."""
    lines = PQ.lease_lines(str(leases / ".claude" / "worktrees" / "t-a"), now=NOW, spawn=_no_spawn)
    assert len(lines) == 1
    assert lines[0].startswith("Leases: unavailable (")


def test_the_deferral_reasons_rank_by_count():
    assert PQ.deferral_kind(HAND_WHY) == "needs hand resolution"
    assert PQ.deferral_kind(AREA_WHY) == "open area"
    assert PQ.deferral_kind(HELD_WHY) == "held"
    assert (
        PQ.deferral_kind("it depends on lease t-x (`Depends-On-Lease`)") == "waits on another lease"
    )
    assert (
        PQ.deferral_kind("the batch exited 1 before picking it: refused: staged changes in /x")
        == "batch refused before picking"
    )
    assert PQ.deferral_kind("uncommitted work (1 M. x)") == "uncommitted work"
    assert PQ.deferral_kind("something new") == "other"


def test_no_gc_reading_renders_unavailable_and_starts_one(tmp_path, monkeypatch):
    """CONTROL: with no cache the gc-backed facts render unavailable with the reason, the file-read facts still count, and the child starts once per LEASE_RESPAWN_GAP."""
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    main = _lease_main(tmp_path, {"t-a": (True, NOW - 60)})
    started: list[Any] = []
    lines = PQ.lease_lines(str(main), now=NOW, spawn=started.append)
    why = "no gc reading yet, a reading started in the background (about 40 s)"
    assert lines == [
        "Leases open: 1 (live writers unavailable: %s)." % why,
        "Leases finished and waiting to land: unavailable (%s)." % why,
        "Leases in the landing queue: 0 (0 pending, 0 running).",
        "Leases deferred by a landing batch: 0.",
        "Leases held, do not land: 0.",
        "Leases collectable by gc: unavailable (%s)." % why,
    ]
    assert started == [main]
    again = PQ.lease_lines(str(main), now=NOW + 5, spawn=started.append)
    assert again[0] == "Leases open: 1 (live writers unavailable: no gc reading yet)."
    assert started == [main], "no second child inside the respawn gap"


def test_a_stale_reading_is_shown_with_its_age_and_refreshed(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    main = _lease_main(
        tmp_path,
        {"t-a": (True, NOW - 60)},
        cache={"at": NOW - 2 * 3600, "rows": {"t-a": _row(collectable=True)}, "error": ""},
    )
    started: list[Any] = []
    lines = PQ.lease_lines(str(main), now=NOW, spawn=started.append)
    assert lines[0] == (
        "Leases open: 1 (0 with a live writer; gc reading as of 2026-12-07T10:00Z, 2h 00m old)."
    )
    assert lines[5] == "Leases collectable by gc: 1."
    assert started == [main]


def test_a_failed_reading_and_a_broken_queue_render_unavailable(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    main = _lease_main(
        tmp_path,
        {"t-a": (True, NOW - 60)},
        cache={"at": NOW - 30, "rows": {}, "error": "LeaseRefusedError: git could not read"},
        queue=["{not json"],
    )
    lines = PQ.lease_lines(str(main), now=NOW, spawn=_no_spawn)
    why = "the last gc reading failed: LeaseRefusedError: git could not read"
    assert lines[0] == "Leases open: 1 (live writers unavailable: %s)." % why
    assert lines[2].startswith("Leases in the landing queue: unavailable (RuntimeError: ")
    assert lines[3].startswith("Leases deferred by a landing batch: unavailable (RuntimeError: ")
    assert lines[5] == "Leases collectable by gc: unavailable (%s)." % why


def test_a_missing_source_module_renders_unavailable(tmp_path, monkeypatch):
    """CONTROL: the lease registry module cannot be imported, and the render says so in one line instead of raising."""

    def missing(name):
        raise ImportError("No module named 'rediacc_ci.dev.%s'" % name)

    monkeypatch.setattr(PQ, "_ci", missing)
    assert PQ.lease_lines(str(tmp_path), now=NOW) == [
        "Leases: unavailable (ImportError: No module named 'rediacc_ci.dev.worktree_lease')."
    ]


def test_the_child_writes_gcs_verdict_per_lease(tmp_path, monkeypatch):
    """`write_lease_cache` classes each `_judge` row: a live-writer phrase, any rule-2 phrase, an unlanded-commit phrase, and an empty `why` (collectable)."""
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    whys = {
        "t-a": ["rule 2: the live writer abc holds it", "rule 4: . holds 1 unlanded commit(s): x"],
        "t-b": ["rule 4: . holds 2 unlanded commit(s): x y"],
        "t-c": ["rule 2: 1 process(es) work inside it"],
        "t-d": [],
    }
    fake = types.SimpleNamespace(
        RULE_LIVE="rule 2",
        _project_env=lambda _root: contextlib.nullcontext(),
        _read_world=lambda _root: types.SimpleNamespace(
            records={"t-a": {}, "t-b": {}}, pins={"t-c": {}}
        ),
        _read_live=lambda _root: {},
        _holder_entries=lambda _root: ["t-d"],
        _judge=lambda _world, _live, i: types.SimpleNamespace(why=whys[i]),
        _is_unlanded_problem=lambda w: "unlanded commit(s)" in w,
    )
    monkeypatch.setattr(PQ, "_ci", lambda _name: fake)
    assert PQ.write_lease_cache(tmp_path) == 0
    doc = json.loads(PQ.lease_cache_path(tmp_path).read_text(encoding="utf-8"))
    assert doc["error"] == ""
    assert doc["rows"] == {
        "t-a": _row(live=True, writer=True, unlanded=True),
        "t-b": _row(unlanded=True),
        "t-c": _row(live=True),
        "t-d": _row(collectable=True),
    }


def test_the_lease_lines_sit_after_the_estimate_in_the_readings(root, monkeypatch):
    monkeypatch.setattr(PQ, "lease_lines", lambda _root: ["Leases open: 7."])
    lines = PQ.promoted_detail_lines(str(root), HAND)
    assert lines[7].startswith("  - Estimated completion at the ticking pace alone:")
    assert lines[8] == "  - Leases open: 7."
    assert lines[9].startswith("  - PLAN-mix.md:")
