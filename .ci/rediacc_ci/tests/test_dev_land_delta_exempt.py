"""A landing runs none of the network and clock gates of .ci/policy/carry-exempt.json (operator ruling ASKED:2026-12-09T14:13Z, worklist #daf0f6d6).

Their verdict is a live service or the calendar, and the batch already ignored it (`land_delta.outside_state_gates`: it opens no area and holds no lease), yet the batch's base run and post-pick run still paid for them: a source-only batch over `.ci/rediacc_ci/dev/land_delta.py` selected `check:ci-lane-budget` (clock), one over a www page `check:ci-external-links` (network), and a batch touching `package.json` selected `check:deps`, `check:ci-lockfile` and fifteen more. `Gates.selects`, the one source of both touched lists, now drops them through `land_delta.landing_gates`. They stay where their verdict acts: the ci:quick run before a push, GitHub pull-request CI and release:local. History gates stay in landings.

The red is the runner's own touched set (`Gates._select`, what `Gates.selects` returned before the ruling), read against the real tree; the controls are a history gate still selected when its input changes and the ci:quick lane still listing the gates a landing skips.
"""

from __future__ import annotations

import json
import pathlib
import subprocess

import pytest

from rediacc_ci.dev import land_delta as ld
from rediacc_ci.dev import worktree_land_run as run

ROOT = pathlib.Path(__file__).resolve().parents[3]
EXEMPT = ROOT / ".ci" / "policy" / "carry-exempt.json"
LOCK = ROOT / "scripts" / "ci-runner" / "gates.lock.json"
SELECT_TIMEOUT = 300


def _kinds():
    return {row["id"]: row["kind"] for row in json.loads(EXEMPT.read_text("utf-8"))["exempt"]}


def _skipped():
    return {gate for gate, kind in _kinds().items() if kind in ld.LANDING_SKIP_KINDS}


def _gates():
    return run.Gates(ROOT, run.GATES, lambda _line: None)


def test_the_skip_set_is_the_network_and_clock_rows_and_never_history():
    kinds = _kinds()
    skipped = _skipped()
    assert {"network", "clock"} == ld.LANDING_SKIP_KINDS
    assert len(skipped) == sum(1 for k in kinds.values() if k in ("network", "clock"))
    assert {"check:deps", "check:ci-lockfile", "check:ci-pin-freshness"} <= skipped
    history = {gate for gate, kind in kinds.items() if kind == "history"}
    assert history, "carry-exempt.json names history gates"
    assert not skipped & history


def test_landing_gates_keeps_order_and_drops_only_network_and_clock():
    kinds = {"g:net": "network", "g:clock": "clock", "g:hist": "history", "g:cache": "cache"}
    ids = ["g:plain", "g:net", "g:hist", "g:clock", "g:cache"]
    assert ld.landing_gates(ids, kinds) == ("g:plain", "g:hist", "g:cache")


def test_control_unreadable_carry_rules_drop_nothing():
    """`Gates._carry_rules` hands `{}` when the files cannot be read; the batch names that problem in its notes and runs every selected gate, as before the ruling."""
    ids = ["check:deps", "check:ci-lane-budget", "check:plain"]
    assert ld.landing_gates(ids, {}) == tuple(ids)
    assert ld.landing_gates(ids, None) == tuple(ids)


def test_gates_selects_drops_the_skipped_kinds_from_a_stand_in_runner(tmp_path):
    (tmp_path / "lock.json").write_text(json.dumps([{"id": "check:n"}, {"id": "check:h"}]))
    exempt = [
        {"id": "check:n", "kind": "network"},
        {"id": "check:c", "kind": "clock"},
        {"id": "check:h", "kind": "history"},
    ]
    (tmp_path / "ex.json").write_text(json.dumps({"schema": 1, "exempt": exempt}))
    select = 'echo \'{"ids": ["check:n", "check:h", "check:c", "check:p"]}\' #'
    gates = run.Gates(
        tmp_path, run.GateCommands(select, "o", "lock.json", "ex.json", ""), lambda _l: None
    )
    assert gates._select(("f.txt",)) == ["check:n", "check:h", "check:c", "check:p"], "the stand-in"
    assert gates.selects(["f.txt"]) == ("check:h", "check:p")


@pytest.mark.parametrize(
    ("paths", "today"),
    [
        # A source-only batch: the clock gate of the lane budget and the network link check.
        ([".ci/rediacc_ci/dev/land_delta.py"], {"check:ci-lane-budget"}),
        (["packages/www/src/pages/index.astro"], {"check:ci-external-links"}),
        # A version-file batch.
        (["package.json"], {"check:deps", "check:ci-lockfile"}),
    ],
)
def test_a_batch_selects_none_of_the_skipped_gates_where_the_runner_names_them(paths, today):
    gates = _gates()
    runner = set(gates._select(tuple(paths)))
    assert today <= runner, "RED: the runner's own touched set names %s" % sorted(today - runner)
    selected = set(gates.selects(paths))
    assert not selected & _skipped(), sorted(selected & _skipped())
    assert selected == runner - _skipped(), "every other gate is still selected"


def test_control_a_history_gate_is_still_selected_when_its_input_changes():
    kinds = _kinds()
    selected = _gates().selects([".ci/rediacc_ci/dev/land_delta.py"])
    history = [gate for gate in selected if kinds.get(gate) == "history"]
    assert history, "a history gate the path selects stays in the landing: %s" % (selected,)


def test_control_the_ci_quick_lane_still_lists_the_skipped_gates():
    """ci:quick is where these verdicts act: its lane lists every fast one of them, and the slow ones stay registered gates it runs when their inputs change."""
    done = subprocess.run(
        ["npx", "tsx", "scripts/ci-runner/run.ts", "--quick", "--list", "--json"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=SELECT_TIMEOUT,
        check=False,
    )
    assert done.returncode == 0, done.stderr[-2000:]
    listed = {row["id"] for row in json.loads(done.stdout)}
    rows = {row["id"]: row for row in json.loads(LOCK.read_text("utf-8"))}
    skipped = _skipped()
    assert skipped <= set(rows), sorted(skipped - set(rows))
    assert all(rows[gate].get("gate", True) is not False for gate in skipped)
    fast = {gate for gate in skipped if not rows[gate].get("slow")}
    assert fast, "some skipped gate is fast"
    assert fast <= listed, sorted(fast - listed)
