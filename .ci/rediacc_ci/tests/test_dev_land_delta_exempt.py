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
    kept = ld.landing_kept(json.loads(EXEMPT.read_text("utf-8"))["exempt"])
    return {g for g, kind in _kinds().items() if kind in ld.LANDING_SKIP_KINDS and g not in kept}


def _gates():
    return run.Gates(ROOT, run.GATES, lambda _line: None)


def test_the_skip_set_is_the_network_and_clock_rows_and_never_history():
    kinds = _kinds()
    skipped = _skipped()
    assert {"network", "clock"} == ld.LANDING_SKIP_KINDS
    network_or_clock = sum(1 for k in kinds.values() if k in ("network", "clock"))
    assert len(skipped) == network_or_clock - len(KEPT)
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


# Part 4.1 (worklist #5fdb441a): `check:ci-renet` and `check:ci-account-portal` keep their `network` kind for every other reader and carry `"landing": "keep"`, so a landing still runs them; the code a lease writes is their verdict.
KEPT = ("check:ci-renet", "check:ci-account-portal")


def test_the_kept_rows_keep_their_network_kind_and_carry_the_landing_field():
    rows = {row["id"]: row for row in json.loads(EXEMPT.read_text("utf-8"))["exempt"]}
    for gate in KEPT:
        assert rows[gate]["kind"] == "network", gate
        assert rows[gate].get(ld.LANDING_FIELD) == ld.LANDING_KEEP, gate
    assert ld.landing_kept(rows.values()) == frozenset(KEPT)


def test_gates_selects_keeps_the_kept_gates_and_drops_the_other_network_gate(tmp_path):
    """RED before part 4.1: all three are `network` rows, so `selects` dropped them all. CONTROL: `check:ci-pin-freshness` carries no `landing` field and is still dropped."""
    exempt = [
        {"id": "check:ci-renet", "kind": "network", "landing": "keep"},
        {"id": "check:ci-account-portal", "kind": "network", "landing": "keep"},
        {"id": "check:ci-pin-freshness", "kind": "network"},
    ]
    (tmp_path / "lock.json").write_text(json.dumps([{"id": row["id"]} for row in exempt]))
    (tmp_path / "ex.json").write_text(json.dumps({"schema": 1, "exempt": exempt}))
    named = ["check:ci-renet", "check:ci-pin-freshness", "check:ci-account-portal"]
    select = "echo '%s' #" % json.dumps({"ids": named})
    gates = run.Gates(
        tmp_path, run.GateCommands(select, "o", "lock.json", "ex.json", ""), lambda _l: None
    )
    assert gates.selects(["f.txt"]) == ("check:ci-renet", "check:ci-account-portal")


def test_a_landing_field_of_another_value_is_refused_never_read_as_absent(tmp_path):
    with pytest.raises(ValueError, match="landing"):
        ld.landing_kept([{"id": "g", "kind": "network", "landing": "kep"}])
    exempt = [{"id": "check:n", "kind": "network", "landing": "yes"}]
    (tmp_path / "lock.json").write_text(json.dumps([{"id": "check:n"}]))
    (tmp_path / "ex.json").write_text(json.dumps({"schema": 1, "exempt": exempt}))
    gates = run.Gates(
        tmp_path, run.GateCommands("s", "o", "lock.json", "ex.json", ""), lambda _l: None
    )
    _rows, kinds, problem = gates._carry_rules()
    assert "landing" in problem, problem
    assert not kinds, kinds


def test_control_the_real_runner_still_selects_renet_for_a_renet_path():
    selected = _gates().selects(["private/renet"])
    assert "check:ci-renet" in selected, selected
