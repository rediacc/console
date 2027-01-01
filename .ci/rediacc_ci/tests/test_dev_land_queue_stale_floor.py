"""The floor judges a lease on the live tip (worklist #1e7a1381): a lease cut before a tip fix is refreshed onto the tip first, so the red the tip already fixed is not held against it."""

from __future__ import annotations

import json

import pytest

from rediacc_ci.dev import land_queue as lq

OLD, TIP = "0" * 40, "f" * 40
CONFLICT = (
    "refused: refresh of lease a-1 conflicts in: docs/a.md, src/b.py; every tree is as it was\n"
)


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


@pytest.fixture
def common(tmp_path):
    path = tmp_path / "git-common"
    path.mkdir()
    return path


def _lease(common, tmp_path, lease_id, base):
    tree = tmp_path / "trees" / lease_id
    tree.mkdir(parents=True)
    (tree / "fixed").write_text("no")
    (common / lq.RECORD_DIR).mkdir(exist_ok=True)
    _write_record(common, lease_id, tree, base)
    return tree


def _write_record(common, lease_id, tree, base):
    (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text(
        json.dumps({"path": str(tree), "base": {".": base}, "agent": "AG-1"}), encoding="utf-8"
    )


def _floor(tree, **_kw):
    """Red on the tree as cut (the tip fix is not in it), green once a refresh brought it."""
    fixed = (tree / "fixed").read_text() == "yes"
    return (0, "ok") if fixed else (1, "FAILED test_wl_kept_ticks.py::test_a")


def _run(common, tmp_path, run_refresh, ids=("a-1",), **extra):
    return lq.floor_reds(
        common,
        7,
        {"ids": list(ids), "root": str(tmp_path)},
        _floor,
        tmp_path / "floor.log",
        run_tip=lambda _root, _ids: (2, "no tip run here"),
        run_reseed=lambda _root, _id: [],
        read_deferral=lambda _tree: None,
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _tree, _base: None,
        run_refresh=run_refresh,
        **{"read_tip": lambda _root: TIP, **extra},
    )


def _refresh_fixing(common, tmp_path, calls):
    def refresh(_entry, lease_id, _path):
        calls.append(lease_id)
        tree = tmp_path / "trees" / lease_id
        (tree / "fixed").write_text("yes")
        _write_record(common, lease_id, tree, TIP)
        return 0, ""

    return refresh


def test_a_lease_behind_the_tip_is_refreshed_and_passes_the_floor_the_tip_fixed(common, tmp_path):
    _lease(common, tmp_path, "a-1", OLD)
    calls: list = []
    reds = _run(common, tmp_path, _refresh_fixing(common, tmp_path, calls))
    assert reds == {}, "the refreshed tree carries the tip fix, so its floor is green"
    assert calls == ["a-1"]
    assert "refreshed onto the live tip" in (tmp_path / "floor.log").read_text()


def test_control_without_a_refresh_the_stale_tree_fails_its_floor(common, tmp_path):
    _lease(common, tmp_path, "a-1", OLD)
    reds = _run(common, tmp_path, None)
    assert set(reds) == {"a-1"}, "a caller passing no run_refresh judges the lease as cut"


def test_control_a_lease_on_the_tip_is_not_refreshed(common, tmp_path):
    _lease(common, tmp_path, "a-1", TIP)
    calls: list = []
    reds = _run(common, tmp_path, _refresh_fixing(common, tmp_path, calls))
    assert calls == [], "an up-to-date lease is left alone"
    assert set(reds) == {"a-1"}, "its own floor result stands"


def test_a_conflicting_refresh_defers_with_the_hand_resolution_reason(common, tmp_path):
    tree = _lease(common, tmp_path, "a-1", OLD)
    floors: list = []

    def refresh(_entry, _lease_id, _path):
        return 1, CONFLICT

    def floor(tree_, **_kw):
        floors.append(tree_)
        return 0, "ok"

    reds = lq.floor_reds(
        common,
        7,
        {"ids": ["a-1"], "root": str(tmp_path)},
        floor,
        tmp_path / "floor.log",
        run_reseed=lambda _root, _id: [],
        read_deferral=lambda _tree: None,
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _tree, _base: None,
        read_tip=lambda _root: TIP,
        run_refresh=refresh,
    )
    assert set(reds) == {"a-1"}
    assert reds["a-1"].startswith("needs-hand-resolution: docs/a.md src/b.py;")
    assert "refresh a-1 --resolve" in reds["a-1"]
    assert floors == [], "the conflicted lease's floor does not run"
    assert (tree / "fixed").read_text() == "no", "the lease is left as it is"
    assert any(ev.get("event") == "deferred" and ev.get("id") == "a-1" for ev in lq._events(common))


def test_a_refresh_refused_for_another_reason_floors_the_lease_as_cut_and_says_why(
    common, tmp_path
):
    _lease(common, tmp_path, "a-1", OLD)
    reds = _run(
        common, tmp_path, lambda _e, _i, _p: (1, "refused: lease a-1 has uncommitted work\n")
    )
    assert set(reds) == {"a-1"}, "the floor ran on the tree as cut"
    assert not reds["a-1"].startswith("needs-hand-resolution")
    text = (tmp_path / "floor.log").read_text()
    assert (
        "stale-floor: the refresh of lease a-1 exited 1 (refused: lease a-1 has uncommitted work)"
        in text
    )


def test_an_unreadable_tip_is_named_and_the_lease_floors_as_cut(common, tmp_path):
    _lease(common, tmp_path, "a-1", OLD)

    def no_tip(_root):
        raise RuntimeError("git rev-parse HEAD failed")

    calls: list = []
    reds = _run(common, tmp_path, _refresh_fixing(common, tmp_path, calls), read_tip=no_tip)
    assert calls == []
    assert set(reds) == {"a-1"}
    assert (
        "the live tip cannot be read: git rev-parse HEAD failed"
        in (tmp_path / "floor.log").read_text()
    )
