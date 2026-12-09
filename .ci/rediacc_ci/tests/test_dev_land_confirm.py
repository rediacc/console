"""Blame confirmation of a batch landing (`rediacc_ci.dev.land_confirm`, worklist item #04927d5f).

The batch cases land real leases in the throwaway repository of test_dev_worktree_land_run.py, with its fake runner; the solo runs go through `run_jobs`, `apply_picks` and `run_gate` for real, each in a plain `git clone` of the fixture repository standing in for `prepareClone`.
"""

from __future__ import annotations

import json
import pathlib
import subprocess

import pytest

from rediacc_ci.dev import land_confirm as lc
from rediacc_ci.dev import land_delta as ld
from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.tests import test_dev_worktree_land_run as fixture
from rediacc_ci.tests.test_dev_worktree_land_run import (
    _neutral_gates,
    _recorded_followups,
    repo,
)

# The fixture repository and the two autouse fixtures of its module, named here so pytest finds them in this module too.
SHARED_FIXTURES = (_neutral_gates, _recorded_followups, repo)


def _git(cwd, *args):
    done = subprocess.run(["git", *args], cwd=str(cwd), capture_output=True, text=True, check=False)
    assert done.returncode == 0, done.stderr
    return done.stdout.strip()


def _clone_copy(live, copy, base):
    """`prepare_copy` for the fixture: a plain clone reset to `base`."""
    copy = pathlib.Path(copy)
    if not (copy / ".git").exists():
        copy.parent.mkdir(parents=True, exist_ok=True)
        _git(copy.parent, "clone", "-q", str(live), str(copy))
    _git(copy, "fetch", "-q", str(live), base)
    _git(copy, "checkout", "-q", "-f", "--detach", base)
    _git(copy, "clean", "-ffdq")
    return ""


@pytest.fixture
def solo_runs(monkeypatch, tmp_path):
    """The solo runs in process (no capped scope) and in plain clones; returns the list each call's jobs are appended to."""
    calls: list = []
    monkeypatch.setenv(lc.COPY_DIR_ENV, str(tmp_path / "copies"))
    monkeypatch.setattr(lc, "prepare_copy", _clone_copy)

    def runner(live, base, jobs, only):
        calls.append(list(jobs))
        return lc.run_jobs(live, base, jobs, only, 2, 60)

    monkeypatch.setattr(lc, "run_capped", runner)
    return calls


SHARED = [("check:shared", ["f1.txt", "f2.txt"], "f2.txt")]


def test_two_blamed_leases_one_breaking_the_gate_clears_the_other(repo, tmp_path, solo_runs):
    """Red first: `check:shared` is selected by both leases' paths and turned red by lease l2's file alone. Before the confirmation both leases were held red; now l1, green alone, is cleared and its tail runs, and l2 keeps the blame."""
    gates, _runs = fixture.fake_gates(tmp_path, rules=SHARED, per_path=False)
    made = [fixture.batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = fixture.land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert len(solo_runs) == 1, lines
    assert sorted(j.lease for j in solo_runs[0]) == ["l1", "l2"], solo_runs
    assert made[0][1].ran == fixture.FULL, lines
    assert made[1][1].ran == [], "the lease red alone keeps its tail withheld"
    reds = [line for line in lines if line.startswith("red: lease ")]
    assert len(reds) == 1, lines
    assert reds[0].startswith("red: lease l2:"), reds
    confirm = [line for line in lines if line.startswith("confirm: check:shared")]
    assert confirm == [
        "confirm: check:shared was blamed on l1, l2; red alone: l2; green alone and cleared: l1"
    ], lines
    briefs = run.marker_path(repo).with_name(run.BRIEFS_DIR)
    texts = [p.read_text() for p in briefs.glob("*.md")]
    assert len(texts) == 1, texts
    assert "leases: l2\n" in texts[0], texts
    assert "red-alone:l2:f2.txt" in texts[0], texts
    ledger = json.loads(run.marker_path(repo).with_name(lc.LEDGER).read_text())
    assert ledger["check:shared"]["cleared"] == ["l1"], ledger
    assert ledger["check:shared"]["kept"] == ["l2"], ledger


def test_control_a_red_blamed_on_one_lease_runs_nothing_more(repo, tmp_path, solo_runs):
    gates, runs = fixture.fake_gates(tmp_path, red=["f2.txt"])
    made = [fixture.batch_lease(repo, "l%d" % n, {"f%d.txt" % n: "x\n"}) for n in (1, 2)]
    rc, lines = fixture.land_batch([m[0] for m in made], gates=gates)
    assert rc == 1, lines
    assert solo_runs == [], lines
    assert not any(line.startswith("confirm:") for line in lines), lines
    assert len(runs()) == 2, "the base run and the one cycle run, nothing else"
    assert made[1][1].ran == [], lines


# ---- the judgment, over planted solo verdicts ----

G = lc.GREEN
R = lc.RED
U = lc.UNJUDGED


def _solos(gate, **by_lease):
    return {
        (gate, lease): lc.Solo(status, "why" if status == U else "")
        for lease, status in by_lease.items()
    }


def test_judge_every_solo_green_is_a_combination_and_clears_nobody():
    verdict = lc.judge({"g": ("a", "b")}, _solos("g", a=G, b=G))
    assert verdict.combination == {"g": ("a", "b")}
    assert verdict.cleared == {}
    assert lc.lines(verdict, {"g": ("a", "b")})[0].endswith("every one keeps the blame")


def test_judge_a_killed_solo_run_stays_unjudged_and_clears_nobody():
    verdict = lc.judge({"g": ("a", "b")}, _solos("g", a=G, b=U))
    assert verdict.cleared == {}
    assert verdict.combination == {}
    assert verdict.unjudged == {"g": {"b": "why"}}


def test_judge_a_red_solo_run_clears_the_green_one_even_beside_an_unjudged_one():
    verdict = lc.judge({"g": ("a", "b", "c")}, _solos("g", a=R, b=G, c=U))
    assert verdict.kept == {"g": ("a",)}
    assert verdict.cleared == {"b": ("g",)}


def test_settle_with_the_cleared_selection_lands_the_cleared_lease():
    # Built at run time, as the batch builds each lease's paths, so no two tuples are one constant.
    a = ld.Lease("a", tuple(sorted({"x.py"})))
    b = ld.Lease("b", tuple(sorted({"y.py"})))

    def selects(paths):
        return ["g"] if paths else []

    cycle = ld.Cycle(new_red=("g",))
    before = ld.settle([a, b], cycle, selects)
    assert set(before.red) == {"a", "b"}, "without the confirmation both are held"
    mine = lc.own_without(selects, [a, b], {"a": ("g",)})
    after = ld.settle([a, b], cycle, selects, own=mine)
    assert after.landed == ("a",)
    assert set(after.red) == {"b"}
    assert mine(tuple(sorted({"x.py"}))) == ("g",), (
        "only the lease's own paths tuple loses the gate"
    )


def test_brief_lines_skip_a_row_of_other_leases():
    rows = {"g": {"blamed": ["a", "b"], "kept": ["b"], "cleared": ["a"], "combination": False}}
    assert lc.brief_lines(rows, ["g"], ["b"]) == [
        "confirmed: g is red alone with b; cleared (green alone): a"
    ]
    assert lc.brief_lines(rows, ["g"], ["c"]) == []


def test_apply_picks_that_do_not_apply_alone_name_the_failed_pick(repo, tmp_path):
    copy = tmp_path / "copy"
    base = _git(repo, "rev-parse", "HEAD")
    _clone_copy(repo, copy, base)
    _git(repo, "switch", "-q", "-c", "side")
    for text in ("one\n", "two\n"):
        (repo / "code.txt").write_text(text)
        _git(repo, "commit", "-q", "-m", text.strip(), "--", "code.txt")
    second = _git(repo, "rev-parse", "HEAD")
    _git(repo, "switch", "-q", "live")
    why = lc.apply_picks(repo, copy, ((".", second),))
    assert "cherry-pick" in why, why
