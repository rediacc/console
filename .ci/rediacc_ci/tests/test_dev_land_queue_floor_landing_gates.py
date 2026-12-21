"""The queue's floor judges with the landing's own gate filter: a red gate the landing never runs (a network or clock gate of carry-exempt.json, unless its row says `"landing": "keep"`) is not a lease's red, and the log names it as skipped (2026-12-21, batch 2814: two leases deferred solely for check:ci-lane-budget)."""

from __future__ import annotations

import json

import pytest

from rediacc_ci.dev import land_queue as lq

LANE = "gate npm run check:ci-lane-budget"
ORDINARY = "gate npm run check:ci-ordinary"


def _out(*reds):
    return "".join("verify: rc=1 3.0s %s\n" % label for label in reds)


def _rules(root, rows):
    path = root / lq.policy_rel("carry-exempt.json")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"exempt": rows}), encoding="utf-8")


@pytest.fixture
def world(tmp_path, monkeypatch):
    common = tmp_path / "git-common"
    common.mkdir()
    root = tmp_path / "checkout"
    root.mkdir()
    (root / ".git").mkdir()
    monkeypatch.setattr(lq.paths, "repo_root", lambda: root)
    tree = tmp_path / "trees" / "a-1"
    tree.mkdir(parents=True)
    records = common / lq.RECORD_DIR
    records.mkdir()
    (records / "a-1.json").write_text(
        json.dumps({"path": str(tree), "base": {".": "0" * 40}, "agent": "AG-1"}),
        encoding="utf-8",
    )
    return common, root, tmp_path / "floor.log"


def _run(world, out, **kwargs):
    common, root, log = world

    return lq.floor_reds(
        common,
        1,
        {"ids": ["a-1"], "root": str(root)},
        lambda _tree, _base=None: (1, out),
        log,
        run_reseed=lambda _r, _i: [],
        read_deferral=lambda _t: None,
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _t, _b: None,
        read_paths=lambda _c, _i: set(),
        **kwargs,
    ), log.read_text()


def test_a_clock_gate_red_alone_does_not_defer_and_is_named(world):
    _rules(world[1], [{"id": "check:ci-lane-budget", "kind": "clock"}])
    reds, text = _run(world, _out(LANE))
    assert reds == {}
    assert "floor-skipped: lease a-1: %s" % LANE in text
    assert "floor-red" not in text


def test_control_an_ordinary_gate_red_still_defers(world):
    _rules(world[1], [{"id": "check:ci-lane-budget", "kind": "clock"}])
    reds, text = _run(world, _out(ORDINARY))
    assert list(reds) == ["a-1"]
    assert "floor-skipped" not in text


def test_control_a_clock_gate_kept_for_landing_still_defers(world):
    _rules(
        world[1],
        [{"id": "check:ci-lane-budget", "kind": "clock", "landing": "keep"}],
    )
    reds, text = _run(world, _out(LANE))
    assert list(reds) == ["a-1"]
    assert "floor-skipped: lease" not in text


def test_a_skipped_gate_beside_an_ordinary_red_defers_on_the_ordinary_one_only(world):
    _rules(world[1], [{"id": "check:ci-lane-budget", "kind": "clock"}])
    reds, text = _run(world, _out(LANE, ORDINARY))
    assert list(reds) == ["a-1"]
    assert "floor-skipped: lease a-1: %s" % LANE in text
    assert "non-pytest step is red (%s)" % ORDINARY in reds["a-1"], (
        "only the ordinary gate is judged"
    )


def test_unreadable_carry_rules_skip_nothing_and_say_why(world):
    reds, text = _run(world, _out(LANE))
    assert list(reds) == ["a-1"]
    assert "floor-skipped: nothing is skipped: the carry rules" in text
