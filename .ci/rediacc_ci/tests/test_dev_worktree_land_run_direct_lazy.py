"""The lazy base of a single-lease landing (`land <id> --all`, QS1 of PLAN-land-queue-speed-2.md for the direct land).

The direct land ran an eager base (`base_verdict`) over the pre-pick tree before its picks: 1014 s and 2010 s on 2026-12-21 (the d778 video and floor lands), for a reading needed only when a gate is red after the picks. The batch already read its base lazily (`_lazy_base`). With a runner that names a pinned form and `lazy_base`, the direct land runs no gate before the picks and reads each gate red after them at the pre-pick commit, in a copy pinned there.

The stand-ins are those of the batch's lazy-base tests: `fake_gates` (one patch: its report file is optional, since the narrow command carries no `--report-file`) and `pinned_gates`, which logs each pinned call.
"""

from __future__ import annotations

import pytest

from rediacc_ci.dev import worktree_land_run as run
from rediacc_ci.tests import test_dev_worktree_land_run as base_tests
from rediacc_ci.tests.test_dev_worktree_land_run import (
    FULL,
    NONE_BOX,
    Calls,
    _neutral_gates,
    _recorded_followups,
    fake_gates,
    land_all,
    new_lease_commit,
    repo,
    sh,
)
from rediacc_ci.tests.test_dev_worktree_land_run_base_clone import only_ids, pinned_gates

# The fixtures this module borrows by name: pytest finds them in the module namespace.
BORROWED_FIXTURES = (repo, _neutral_gates, _recorded_followups)

OPTIONAL_REPORT = (
    'report = args[args.index("--report-file") + 1] if cfg["report"] else None',
    'report = args[args.index("--report-file") + 1] if cfg["report"] and "--report-file" in args else None',
)


@pytest.fixture(autouse=True)
def _report_file_optional(monkeypatch):
    """The direct land's narrow run is `<only> --only <ids> --json`, with no report file; the batch's stand-in demands one."""
    old, new = OPTIONAL_REPORT
    assert old in base_tests.GATES_FAKE, "the stand-in's report line moved"
    monkeypatch.setattr(base_tests, "GATES_FAKE", base_tests.GATES_FAKE.replace(old, new))


def _gates(tmp_path, cond, *, lazy=True, unavailable=False):
    """`(GateCommands, runs, pinned calls)` with one gate, check:a, that the lease's `a.txt` selects and that is red while `cond` holds."""
    gates, runs = fake_gates(tmp_path, rules=[("check:a", ["a.txt"], cond)], per_path=False)
    gates, calls = pinned_gates(tmp_path, gates, unavailable=unavailable)
    return gates._replace(lazy_base=lazy), runs, calls


def _land(repo, gates, text):
    """The direct land of one lease that writes `text` to a.txt, with no accept command of its own, so the narrow set is the check."""
    sha = new_lease_commit(repo, {"a.txt": text}, NONE_BOX)
    calls = Calls(repo)
    rc, lines = land_all(
        repo,
        [sha],
        calls,
        messages={sha: NONE_BOX},
        narrow=gates.select.removesuffix(" --touched --print --json"),
        narrow_gates=gates,
    )
    return rc, lines, calls


def test_a_direct_land_green_after_the_picks_runs_no_gate_before_them(repo, tmp_path):
    gates, runs, calls = _gates(tmp_path, ["a.txt", "BAD"])
    rc, lines, steps = _land(repo, gates, "fine\n")
    assert rc == 0, lines
    assert steps.ran == FULL, lines
    assert calls() == [], "no pinned copy is made for a green land: %s" % calls()
    assert len(runs()) == 1, "only the check after the picks ran: %s" % runs()
    assert any(line.startswith("base: lazy: a gate red after the picks") for line in lines), lines
    assert not any(line.startswith("step base ") for line in lines), lines
    assert not any(line.startswith("base: 0 gate(s)") for line in lines), lines


def test_a_red_after_the_picks_that_was_red_before_is_read_at_the_pre_pick_commit_and_excused(
    repo, tmp_path
):
    gates, runs, calls = _gates(tmp_path, True)
    head = sh(repo, "rev-parse", "HEAD")
    rc, lines, steps = _land(repo, gates, "x\n")
    assert rc == 0, lines
    assert steps.ran == FULL, lines
    pinned = calls()
    assert len(pinned) == 1, pinned
    assert pinned[0]["sha"] == pinned[0]["head"] == head, pinned
    assert only_ids(pinned[0]) == ["check:a"], pinned
    assert len(runs()) == 2, "the check after the picks and the one pinned read: %s" % runs()
    assert any("1 red there too and read as known (check:a)" in line for line in lines), lines
    assert "check: every red after the picks was red before them, so the check reads green" in lines


def test_control_a_red_after_the_picks_that_was_green_before_stays_new(repo, tmp_path):
    """The lazy reading excuses a red only when the pre-pick commit is red too."""
    gates, _runs, calls = _gates(tmp_path, ["a.txt", "BAD"])
    rc, lines, steps = _land(repo, gates, "BAD\n")
    assert rc == 1, lines
    assert steps.ran == [], "nothing is ticked over a new red"
    assert len(calls()) == 1, calls()
    assert "check: new red after the picks (1): check:a" in lines, lines
    assert any("1 green there and stay new" in line for line in lines), lines


def test_control_a_pinned_copy_that_cannot_be_set_up_never_excuses_a_red(repo, tmp_path):
    """The checkout holds the picks after them, so an unavailable copy is not replaced by it; the red stays new."""
    gates, runs, _calls = _gates(tmp_path, True, unavailable=True)
    rc, lines, steps = _land(repo, gates, "x\n")
    assert rc == 1, lines
    assert steps.ran == [], lines
    assert any("could not be read" in line and "never read in its place" in line for line in lines)
    assert "check: new red after the picks (1): check:a" in lines, lines
    assert len(runs()) == 1, "nothing ran in the checkout but the check: %s" % runs()


def test_control_without_lazy_base_the_direct_land_reads_its_base_before_the_picks(repo, tmp_path):
    """A runner with no `lazy_base` keeps the eager base: one run over the pre-pick tree, one after the picks."""
    gates, runs, calls = _gates(tmp_path, True, lazy=False)
    rc, lines, steps = _land(repo, gates, "x\n")
    assert rc == 0, lines
    assert steps.ran == FULL, lines
    assert "base: 1 gate(s) red before the picks: check:a" in lines, lines
    assert len(runs()) == 2, runs()
    assert calls() == [], "the eager base runs in the checkout, not in a pinned copy"
    assert not any(line.startswith("base: lazy") for line in lines), lines


def test_control_a_runner_without_a_pinned_form_keeps_the_eager_base(repo, tmp_path):
    gates, _runs, calls = _gates(tmp_path, True)
    rc, lines, _steps = _land(repo, gates._replace(pinned=""), "x\n")
    assert rc == 0, lines
    assert "base: 1 gate(s) red before the picks: check:a" in lines, lines
    assert calls() == []


def test_the_lazy_base_reads_each_gate_once_over_a_rerun(repo, tmp_path):
    """`locked_check` runs a red again when the checkout moved; the pinned reading of a gate holds, so it is made once."""
    lazy = run.LazyBase(
        repo, _gates(tmp_path, True)[0], sh(repo, "rev-parse", "HEAD"), lambda _l: None
    )
    red = run.subprocess.CompletedProcess(
        "x", 1, '{\n"gates": [{"id": "check:a", "status": "fail"}]\n}\n', ""
    )
    first = lazy.base_for(red)
    second = lazy.base_for(red)
    assert first.reds == second.reds == frozenset({"check:a"})
    assert lazy.gates.base_runs == 1, "the second verdict reads nothing"
    green = run.subprocess.CompletedProcess("x", 0, "", "")
    assert lazy.base_for(green) is None, "a green run needs no base"
