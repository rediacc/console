"""PLAN-lease-backlog.md LB1: one pipeline verdict, read from the queue, the green marker and the disk."""

from __future__ import annotations

import pathlib

import pytest

from rediacc_ci.dev import land_backlog as B


def _state(**kw):
    base = {"open": 3, "set_aside": 2, "areas": {}, "disk_free_gb": 200.0, "load1": 4.0, "cpus": 24}
    base.update(kw)
    return base


def test_a_quiet_pipeline_builds():
    assert B.verdict(_state()) == ("build", [])


def test_a_red_area_on_the_tip_asks_for_repair_and_keeps_the_drain_reasons():
    v, why = B.verdict(_state(areas={"check:ci-aws-resolver": "family:ci-aws"}, set_aside=64))
    assert v == "repair"
    assert "family:ci-aws" in why[0]
    assert any("64 leases set aside" in r for r in why)


@pytest.mark.parametrize(
    ("field", "value", "text"),
    [
        ("set_aside", B.DRAIN_SET_ASIDE, "leases set aside"),
        ("open", B.DRAIN_OPEN, "queue entries open"),
        ("disk_free_gb", B.DISK_MIN_GB - 0.5, "GB disk free"),
    ],
)
def test_each_limit_alone_asks_for_a_drain(field, value, text):
    v, why = B.verdict(_state(**{field: value}))
    assert v == "drain"
    assert text in why[0]


def test_just_under_every_limit_still_builds():
    """CONTROL: the limits are reached at their value, not before it."""
    v, _ = B.verdict(
        _state(set_aside=B.DRAIN_SET_ASIDE - 1, open=B.DRAIN_OPEN - 1, disk_free_gb=B.DISK_MIN_GB)
    )
    assert v == "build"


def test_an_unreadable_state_is_unknown_never_build(monkeypatch):
    def boom(_root):
        raise RuntimeError("no queue")

    monkeypatch.setattr(B, "read_state", boom)
    result = B.assess(pathlib.Path("/nonexistent"))
    assert result["verdict"] == "unknown"
    assert "no queue" in result["error"]
    assert B.verdict(None)[0] == "unknown"


def test_the_live_tree_reads_a_verdict():
    """The real queue, marker and disk of this checkout read without raising."""
    root = pathlib.Path(__file__).resolve().parents[3]
    result = B.assess(root)
    assert result["verdict"] in B.VERDICTS
    # Review fc63d919.2: the read itself must succeed here; a missing marker may still make the verdict unknown.
    assert result["error"] == ""
    assert B.render(result).startswith("pipeline: ")


def test_a_missing_green_marker_is_unknown_unless_a_limit_drains():
    """Review fc63d919.1: no marker means the tip's reds are unknown, so the verdict is never build."""
    assert B.verdict(_state(areas=None))[0] == "unknown"
    assert B.verdict(_state(areas=None, set_aside=B.DRAIN_SET_ASIDE))[0] == "drain"


def test_a_partial_state_fails_closed():
    """Review fc63d919.3."""
    state = _state()
    del state["set_aside"]
    assert B.verdict(state)[0] == "unknown"


def test_the_line_says_the_tip_reds_are_unknown_without_a_marker():
    """Review b8de5213.1 and .3: no count, and never a negative one, when the green marker is missing."""
    state = _state(areas=None)
    line = B.render({"verdict": "unknown", "reasons": [], "state": state})
    assert "tip reds unknown (no green marker)" in line
    assert "-1" not in line
    # CONTROL: with a marker the count is printed.
    assert "0 red area(s) on the tip" in B.render(
        {"verdict": "build", "reasons": [], "state": _state()}
    )
