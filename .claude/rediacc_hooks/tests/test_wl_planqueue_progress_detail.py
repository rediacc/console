"""The three readings the Promoted progress block gained (operator ruling ASKED:2026-12-07T07:44Z): what the open boxes wait on, the partly done boxes, and the pace.

Each number is known from the fixture below. The wait classes come from the writer survey compiler (`wl_survey.box_classes`, the rules of `compile_survey` over tracked inputs only), the partly done boxes from `agent/ledgers/plan-box-progress.jsonl`, and the pace from the git history of `.ci/config/plan-boxes.json` anchored at the newest `(ticked)` stamp of the Promoted plans, so the block a clean checkout renders is the block the session rendered before its commit.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess

import pytest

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
    "    (ticked) 2026-12-04T09:00:00Z by fixture: landed commit:def5678\n"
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
    "    (ticked) 2026-12-03T00:00:00Z by fixture: landed commit:0a1b2c3\n"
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
    history = (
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
        "L1": "LIVE-BENCH",
        "L2": "LIVE-HOSTINGER",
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


def test_pace_without_a_stamp_says_so(root):
    pace = PQ.pace(str(root), ["# P\n\n- [ ] X1 open\n"])
    assert pace.anchor == ""
    assert pace.windows == ()


# ---- the rendered block ------------------------------------------------------------------------


def test_the_block_carries_the_three_summary_lines_and_the_columns(root):
    body = PQ.render_progress_full(str(root), HAND)
    lines = body.splitlines()
    assert lines[0] == "Promoted: 0 of 2 plans done, 3 of 14 boxes done (21%)."
    assert lines[1] == (
        "Open boxes wait on: code 2, live run 2, done but not ticked 2, time 1, operator 2, GitHub 1, unsure 1."
    )
    assert lines[2] == (
        "Partly done: 2 open boxes with landed parts (2 parts landed), 1 of them waiting only on a live run (1 part owed)."
    )
    assert lines[3] == (
        "Pace to the newest tick (%s), from the box ledger history: last 24 hours 2 ticked, 2 added; last 7 days 3 ticked, 4 added."
        % ANCHOR
    )
    assert (
        "| # | Plan | Boxes done | State | Code | Live | Unticked | Time | Op | GH | Unsure | Part |"
        in lines
    )
    assert "| 1 | PLAN-mix.md | 2/12 | 10 open | 2 | 2 | 2 | 1 | 1 | 1 | 1 | 2/1 |" in lines
    assert "| 2 | PLAN-small.md | 1/2 | 1 open | - | - | - | - | 1 | - | - | - |" in lines
    legend = [ln for ln in lines if ln.startswith("Columns:")]
    assert len(legend) == 1
    assert "Unticked = done but not ticked" in legend[0]
    assert "\u2014" not in body


def test_the_fresh_block_is_the_full_render(root):
    text = PQ.with_fresh_progress(str(root), HAND)
    assert PQ.progress_text(text) == PQ.render_progress_full(str(root), HAND)
    assert PQ.problems(str(root), update=True) == []
    assert PQ.problems(str(root)) == [], "CONTROL: a fresh render is silent"


def test_an_rc_export_of_head_renders_the_committed_block(root, tmp_path, monkeypatch):
    """check:ci-plan-record RC renders HEAD's `agent/` copied into a directory with no git and no `.ci/`: the tracked paths and the box ledger are then read at HEAD of the checkout it came from, so the committed block is the one RC renders."""
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "the tick", date="2026-12-06T12:00:00Z")
    (root / PQ.QUEUE_REL).write_text(PQ.with_fresh_progress(str(root), HAND), encoding="utf-8")
    _git(root, "add", "-A")
    _git(root, "commit", "-q", "-m", "the render", date="2026-12-06T12:05:00Z")
    export = tmp_path / "export"
    shutil.copytree(root / "agent", export / "agent")
    want = PQ.render_progress_full(str(root), HAND)
    other = tmp_path / "elsewhere"
    other.mkdir()
    monkeypatch.setattr(S, "CODE_ROOT", other)
    assert PQ.render_progress_full(str(export), HAND) != want, (
        "CONTROL: no checkout to read, no pace"
    )
    monkeypatch.setattr(S, "CODE_ROOT", root)
    assert PQ.render_progress_full(str(export), HAND) == want
