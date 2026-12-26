"""Blame confirmation of a batch landing (`rediacc_ci.dev.land_confirm`, worklist item #04927d5f).

The batch cases land real leases in the throwaway repository of test_dev_worktree_land_run.py, with its fake runner; the solo runs go through `run_jobs`, `apply_picks` and `run_gate` for real, each in a plain `git clone` of the fixture repository standing in for `prepareClone`.
"""

from __future__ import annotations

import json
import pathlib
import subprocess
from types import SimpleNamespace
from typing import Any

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


# ---- halving over the lease heads (worklist #a43284ad: 65 solo runs took 3549 s of batch 1307) ----


class _Lock:
    released = 0

    def begin_check(self):
        pass

    def release(self):
        type(self).released += 1

    def take(self, _wait):
        return ""


def _chain(root, n):
    """A repository with a base commit and `n` more, one per lease; returns `(base, heads)`."""
    root.mkdir()
    _git(root, "init", "-q", "-b", "live")
    _git(root, "config", "user.email", "t@example.com")
    _git(root, "config", "user.name", "t")
    shas = []
    for i in range(n + 1):
        (root / ("f%d.txt" % i)).write_text("x\n")
        _git(root, "add", "--", "f%d.txt" % i)
        _git(root, "commit", "-q", "-m", "c%d" % i)
        shas.append(_git(root, "rev-parse", "HEAD"))
    return shas[0], shas[1:]


def _halving_case(tmp_path, n, red_from, pinned="copy --at", base_status="ok"):
    """`n` leases blamed for gate `g`, the gate red at every head from index `red_from` on; returns what `confirm` returned, the probe calls, the solo jobs and the emitted lines."""
    live = tmp_path / "live"
    base, heads = _chain(live, n)
    ids = ["l%d" % (i + 1) for i in range(n)]
    probes: list[Any] = []
    jobs: list[Any] = []
    emitted: list[Any] = []

    def run_only(gate_ids, at=""):
        probes.append((tuple(gate_ids), at))
        status = base_status if at == base else ("fail" if heads.index(at) >= red_from else "ok")
        return run.GateRun(dict.fromkeys(gate_ids, status), {}, 0, True, "", False, at)

    def selects(paths):
        return ("g",) if paths else ()

    gates = SimpleNamespace(
        live=live,
        emit=emitted.append,
        selects=selects,
        commands=SimpleNamespace(only="ci --", pinned=pinned),
        run_only=run_only,
    )
    landed = [
        SimpleNamespace(
            item=SimpleNamespace(plan=SimpleNamespace(lease_id=i, subs=[], console=[])),
            ctx=SimpleNamespace(landed={}),
            head=h,
        )
        for i, h in zip(ids, heads, strict=True)
    ]
    delta = [ld.Lease(i, tuple(sorted({"%s.py" % i}))) for i in ids]
    cycle = ld.Cycle(new_red=("g",))
    outcome = ld.settle(delta, cycle, selects)

    def runner(_live, _base, given, _only):
        jobs.extend(given)
        return {(j.gate, j.lease): lc.Solo(lc.GREEN) for j in given}

    findings: dict = {}
    got = lc.confirm(
        gates, _Lock(), base, landed, delta, cycle, outcome, None, {}, {}, findings, runner
    )
    return got, probes, jobs, emitted, findings


def test_a43284ad_the_blame_confirmation_holds_the_land_lock(tmp_path, monkeypatch):
    """One landing per checkout (worklist a43284ad): the confirmation runs inside the batch's landing and never lets the land lock go, so no other land picks into the checkout meanwhile."""
    monkeypatch.setattr(_Lock, "released", 0)
    _halving_case(tmp_path, 4, red_from=2)
    assert _Lock.released == 0, "the confirmation released the land lock"


def test_halving_keeps_the_third_of_four_leases_in_at_most_three_runs(tmp_path):
    """Red first: one solo job per (gate, lease) made four jobs, each a fresh copy and one gate; halving over the heads runs at most three probes."""
    (outcome, _own, _sel), probes, jobs, lines, findings = _halving_case(tmp_path, 4, red_from=2)
    assert jobs == [], "no solo job: halving judged the gate"
    assert len(probes) <= 3, probes
    assert set(outcome.red) == {"l3"}, outcome
    assert set(outcome.landed) == {"l1", "l2", "l4"}, outcome
    assert any(
        line.startswith("confirm: g was blamed on l1, l2, l3, l4; first red at the head of l3")
        and line.endswith("cleared: l1, l2, l4")
        for line in lines
    ), lines
    assert findings["g"] == ("first-red:l3:l3.py",), findings
    ledger = json.loads(run.marker_path(tmp_path / "live").with_name(lc.LEDGER).read_text())
    assert ledger["g"]["first_red"] is True, ledger
    assert ledger["g"]["kept"] == ["l3"], ledger


def test_halving_every_head_green_clears_nobody(tmp_path):
    (outcome, _own, _sel), probes, _jobs, lines, _f = _halving_case(tmp_path, 4, red_from=9)
    assert set(outcome.red) == {"l1", "l2", "l3", "l4"}, outcome
    assert len(probes) <= 3, probes
    assert any("the red came in with the generate or shard commit" in line for line in lines), lines


def test_halving_a_first_red_at_the_first_lease_with_a_red_base_clears_nobody(tmp_path):
    (outcome, _own, _sel), probes, _jobs, lines, _f = _halving_case(
        tmp_path, 4, red_from=0, base_status="fail"
    )
    assert set(outcome.red) == {"l1", "l2", "l3", "l4"}, outcome
    assert probes[-1][1] != "", "the base was probed"
    assert any("the pre-pick base reads red" in line for line in lines), lines


def test_control_a_first_red_at_the_first_lease_over_a_green_base_keeps_it(tmp_path):
    (outcome, _own, _sel), _probes, _jobs, _lines, _f = _halving_case(tmp_path, 4, red_from=0)
    assert set(outcome.red) == {"l1"}, outcome


def test_halving_a_probe_that_read_no_pinned_copy_clears_nobody(tmp_path, monkeypatch):
    """A run that went to the checkout (its `pinned` is not the head) reads UNJUDGED and clears nothing."""
    real = run.GateRun

    def unpinned(*args):
        return real(*args)._replace(pinned="", why="the copy could not be set up")

    monkeypatch.setattr(run, "GateRun", unpinned)
    (outcome, _own, _sel), _probes, _jobs, lines, _f = _halving_case(tmp_path, 4, red_from=2)
    assert set(outcome.red) == {"l1", "l2", "l3", "l4"}, outcome
    assert any(
        "read no copy pinned there (the copy could not be set up)" in line for line in lines
    ), lines


def test_control_a_runner_with_no_pinned_form_falls_back_to_the_solo_runs(tmp_path):
    (_outcome, _own, _sel), probes, jobs, lines, _f = _halving_case(
        tmp_path, 4, red_from=2, pinned=""
    )
    assert probes == [], "no halving without a pinned form"
    assert sorted(j.lease for j in jobs) == ["l1", "l2", "l3", "l4"], jobs
    assert any("the runner names no pinned form" in line for line in lines), lines


def test_halve_counts_its_probes():
    calls = []

    def probe(i):
        calls.append(i)
        return lc.Solo(R if i >= 5 else G)

    assert lc.halve(list(range(8)), probe) == (5, "")
    assert len(calls) <= 4, calls
    assert lc.halve(["a"], lambda _i: lc.Solo(U, "killed")) == (None, "killed")


def test_the_solo_runs_scope_takes_the_landing_cpu_weight(tmp_path, monkeypatch):
    """The capped scope of the solo runs carries `REDIACC_SCOPE_CPU_WEIGHT=1000`, as the batch's gate runs do; a scope that leaves no verdicts file reads UNJUDGED naming why."""
    seen = {}

    def fake_run(argv, **kw):
        seen["env"] = kw["env"]
        return subprocess.CompletedProcess(argv, 3, "", "scope broke")

    monkeypatch.setattr(lc.subprocess, "run", fake_run)
    out = lc.run_capped(tmp_path, "abc", [lc.Job("g", "l1")], "ci --")
    assert seen["env"].get("REDIACC_SCOPE_CPU_WEIGHT") == "1000", seen
    assert out[("g", "l1")].status == U, out
    assert "the capped scope exited 3: scope broke" in out[("g", "l1")].why, out


def test_module_doc_does_not_credit_the_cpu_weight_with_the_memory_cap():
    """252ce0ca.1: `REDIACC_SCOPE_CPU_WEIGHT` is a CPU share; the heavy cap is the scope's own memory cap."""
    assert "so together they stay within the heavy cap" not in lc.__doc__
    assert "the memory cap is the scope's own" in lc.__doc__


def test_brief_names_the_cleared_by_green_head_and_by_landing_order_not_their_own_head():
    """5c0bcffb.2: a lease before the first red was never probed at its own head; the brief says it sits inside a green head."""
    row = {"blamed": ["a", "b", "c"], "kept": ["c"], "first_red": True, "cleared": ["a", "b"]}
    out = lc.brief_lines({"g": row}, ["g"], ["a"])
    assert out, out
    assert "inside a head that reads green" in out[0], out
    assert "green at their heads" not in out[0], out
