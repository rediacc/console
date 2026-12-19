"""PLAN-land-queue-speed-2.md QS4: a lease the batch would hold on a confirmed open area, or whose change cannot apply on the live tip, is deferred before its floor runs, so it spends no floor, base or batch slot."""

from __future__ import annotations

import json
import pathlib
import re
import subprocess
from typing import Any

import pytest

from rediacc_ci.dev import land_delta, worktree_land_run
from rediacc_ci.dev import land_queue as lq


def _git(cwd, *args):
    out = subprocess.run(["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True)
    return out.stdout.strip()


def _commit(cwd, rel, text, message):
    path = pathlib.Path(cwd) / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    _git(cwd, "add", "--", rel)
    _git(cwd, "commit", "-q", "-m", message)
    return _git(cwd, "rev-parse", "HEAD")


@pytest.fixture
def world(tmp_path):
    """A live checkout (`root`, its `.git` the queue's common dir) and one lease tree cut from it at `base`."""
    root = tmp_path / "root"
    root.mkdir()
    _git(root, "init", "-q", "-b", "main")
    _git(root, "config", "user.email", "t@example.invalid")
    _git(root, "config", "user.name", "t")
    base = _commit(root, "src/app.txt", "one\ntwo\nthree\n", "base")
    _commit(root, "docs/readme.txt", "readme\n", "docs")
    base = _git(root, "rev-parse", "HEAD")
    tree = tmp_path / "lease"
    subprocess.run(["git", "clone", "-q", str(root), str(tree)], check=True, capture_output=True)
    _git(tree, "config", "user.email", "t@example.invalid")
    _git(tree, "config", "user.name", "t")
    common = root / ".git"

    def record(lease_id):
        (common / lq.RECORD_DIR).mkdir(exist_ok=True)
        (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text(
            json.dumps({"path": str(tree), "base": {".": base}}), encoding="utf-8"
        )

    return {"root": root, "tree": tree, "common": common, "base": base, "record": record}


class _Table:
    """A resolver table that covers only `covered`."""

    def __init__(self, covered=()):
        self.covered = set(covered)

    def match(self, _repo, path):
        return object() if path in self.covered else None


def _tip_and_lease_edit(world, rel, tip_text, lease_text):
    _commit(world["root"], rel, tip_text, "tip edit")
    _commit(world["tree"], rel, lease_text, "lease edit")
    _git(world["tree"], "fetch", "-q", str(world["root"]), "main")


def test_a_lease_whose_change_cannot_apply_on_the_tip_is_held_naming_the_path(world):
    _tip_and_lease_edit(world, "src/app.txt", "one\nTIP\nthree\n", "one\nLEASE\nthree\n")
    world["record"]("l-1")
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    held = lq.trial_pick_holds(world["common"], entry, table=_Table())
    assert list(held) == ["l-1"]
    assert "src/app.txt" in held["l-1"]
    assert "worktree refresh l-1 --resolve" in held["l-1"]


def test_a_conflict_a_land_resolver_covers_still_goes_to_the_batch(world):
    """Control: the picks resolve a path the resolver table covers, so the trial lets the lease through."""
    _tip_and_lease_edit(world, "src/app.txt", "one\nTIP\nthree\n", "one\nLEASE\nthree\n")
    world["record"]("l-1")
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    assert lq.trial_pick_holds(world["common"], entry, table=_Table({"src/app.txt"})) == {}


def test_a_lease_that_merges_cleanly_is_not_held(world):
    _commit(world["root"], "docs/readme.txt", "readme, edited on the tip\n", "tip edit")
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    _git(world["tree"], "fetch", "-q", str(world["root"]), "main")
    world["record"]("l-1")
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    assert lq.trial_pick_holds(world["common"], entry, table=_Table()) == {}


def test_a_tip_the_lease_tree_cannot_see_holds_nothing(world):
    """The trial cannot run without the tip's objects, so the floor and batch judge the lease as before."""
    _commit(world["root"], "src/app.txt", "one\nTIP\nthree\n", "tip edit")
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    assert lq.trial_pick_holds(world["common"], entry, table=_Table()) == {}


def _write_marker(world, base_sha, status="fail"):
    marker = land_delta.Marker(
        open_delta={"check:ci-app": "pkg:src"},
        base_sha=base_sha,
        base_known={"check:ci-app": status},
    )
    (world["common"] / worktree_land_run.GREEN_MARKER).write_text(
        land_delta.render_marker(marker), encoding="utf-8"
    )


def test_a_lease_touching_an_area_read_red_at_head_is_held_as_the_batch_would(world):
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    _write_marker(world, _git(world["root"], "rev-parse", "HEAD"))
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    held = lq.area_holds(world["common"], entry)
    assert list(held) == ["l-1"]
    why = held["l-1"]
    assert lq.AREA_HOLD_RE.match(why), why
    assert lq.hold_areas(why) == ["pkg:src"]


def test_an_open_area_not_read_at_head_is_left_to_the_batch_recheck(world):
    """Control: the batch reads such an area again and may close it; holding here would starve it."""
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    _write_marker(world, world["base"][:7] + "0" * 33)
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    assert lq.area_holds(world["common"], entry) == {}


def test_an_area_whose_gate_reads_ok_at_head_holds_nothing(world):
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    _write_marker(world, _git(world["root"], "rev-parse", "HEAD"), status="ok")
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    assert lq.area_holds(world["common"], entry) == {}


def test_a_repair_is_never_held_on_the_area(world):
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "fix\n\nLand-Repair: pkg:src")
    world["record"]("l-1")
    _write_marker(world, _git(world["root"], "rev-parse", "HEAD"))
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    assert lq.area_holds(world["common"], entry) == {}
    assert lq.area_holds(world["common"], dict(entry, repairs=["pkg:src"])) == {}


def test_held_leases_spend_no_floor(world):
    """An area-held lease and a conflicting lease are deferred by `floor_reds` before any floor runs."""
    _tip_and_lease_edit(world, "src/app.txt", "one\nTIP\nthree\n", "one\nLEASE\nthree\n")
    world["record"]("l-1")
    _write_marker(world, _git(world["root"], "rev-parse", "HEAD"))
    ran = []

    def run_floor(tree, base=None):
        ran.append((tree, base))
        return 0, ""

    entry = {"ids": ["l-1"], "root": str(world["root"])}
    reds = lq.floor_reds(
        world["common"],
        1,
        entry,
        run_floor,
        world["common"] / "floor.log",
        run_tip=lambda _r, _i: (1, "no tip compare"),
        run_reseed=lambda _r, _i: [],
        read_receipt=lambda _t, _b: None,
    )
    assert list(reds) == ["l-1"]
    assert ran == [], "a held lease runs no floor"
    assert "floor-held:" in (world["common"] / "floor.log").read_text(encoding="utf-8")


@pytest.mark.parametrize(
    "error",
    [
        PermissionError("marker unreadable"),
        ValueError("marker unparsable"),
        RuntimeError("record unreadable"),
        subprocess.SubprocessError("git did not start"),
    ],
)
def test_a_reader_that_raises_holds_nothing_and_the_floor_runs(world, monkeypatch, error):
    """Reviews df535486.1 and .2: an unreadable marker or a git run that fails to start never aborts the floor, and the drainer log names the reader (reviews 0ecdea4e.3 and .4)."""
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")

    def broken(_common, _entry, **_kw):
        raise error

    monkeypatch.setattr(lq, "area_holds", broken)
    monkeypatch.setattr(lq, "trial_pick_holds", broken)
    entry = {"ids": ["l-1"], "root": str(world["root"])}
    assert lq.pre_floor_holds(world["common"], entry) == {}
    logged = (world["common"] / lq.LOG_DIR / lq.DRAINER_LOG).read_text(encoding="utf-8")
    assert "pre-floor broken held nothing: %s" % type(error).__name__ in logged, logged
    ran = []

    def run_floor(tree, base=None):
        ran.append((tree, base))
        return 0, ""

    reds = lq.floor_reds(
        world["common"],
        1,
        entry,
        run_floor,
        world["common"] / "floor.log",
        run_tip=lambda _r, _i: (1, "no tip compare"),
        run_reseed=lambda _r, _i: [],
        read_receipt=lambda _t, _b: None,
    )
    assert reds == {}
    assert len(ran) == 1, "the floor runs once the readers hold nothing"


def test_the_floor_deadline_is_twenty_minutes_a_minute_under_its_bound():
    """QS2: the deadline dropped from 3540 s to 1200 s, and the subprocess bound stays a minute over it."""
    assert lq.FLOOR_DEADLINE == 1200
    assert lq.FLOOR_TIMEOUT == lq.FLOOR_DEADLINE + 60


@pytest.mark.parametrize(
    "outcome",
    [
        (124, "verify: NOT FINISHED (1 step(s) passed the 1200s bound or never started)"),
        subprocess.TimeoutExpired(["npx"], 1260),
    ],
)
def test_a_floor_past_its_deadline_is_deferred_unjudged_with_no_tip_compare(world, outcome):
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    compared = []

    def run_floor(_tree, _base=None):
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    def run_tip(root, ids):
        compared.append((root, ids))
        return 1, "no tip compare"

    reds = lq.floor_reds(
        world["common"],
        1,
        {"ids": ["l-1"], "root": str(world["root"])},
        run_floor,
        world["common"] / "floor.log",
        run_tip=run_tip,
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _t, _b: None,
    )
    assert list(reds) == ["l-1"]
    assert reds["l-1"].startswith(lq.FLOOR_UNJUDGED + ": the floor did not finish within 1200 s")
    assert compared == [], "a floor that judged nothing spends no tip compare"


def test_every_floor_writes_its_duration_to_the_entry_log(world):
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    log_file = world["common"] / "floor.log"
    lq.floor_reds(
        world["common"],
        1,
        {"ids": ["l-1"], "root": str(world["root"])},
        lambda _tree, _base=None: (0, "ok"),
        log_file,
        run_tip=lambda _r, _i: (1, "no tip compare"),
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _t, _b: None,
    )
    text = log_file.read_text(encoding="utf-8")
    assert re.search(r"^floor-time: lease\(s\) l-1 rc=0 \d+s$", text, re.MULTILINE), text


def _floor_counting(calls, rc=0):
    def run(tree, base=None):
        calls.append((str(tree), base))
        return rc, "floor output"

    return run


def _early(run_floor, run_reseed=None):
    return lq.EarlyFloors(
        run_floor,
        read_deferral=lambda _t: None,
        workers=1,
        run_reseed=run_reseed or (lambda _r, _i: []),
    )


def _floor_now(world, run_floor, early):
    return lq.floor_reds(
        world["common"],
        2,
        {"ids": ["l-1"], "root": str(world["root"])},
        run_floor,
        world["common"] / "floor.log",
        run_tip=lambda _r, _i: (1, "no tip compare"),
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _t, _b: None,
        early=early,
    )


def test_an_early_floor_taken_during_the_previous_batch_is_used_without_a_second_floor(world):
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    early_calls: list[tuple[str, Any]] = []
    turn_calls: list[tuple[str, Any]] = []
    early = _early(_floor_counting(early_calls))
    early.start([("l-1", world["tree"], world["base"])])
    assert _floor_now(world, _floor_counting(turn_calls), early) == {}
    early.join()
    assert len(early_calls) == 1
    assert turn_calls == [], "the turn used the early result"
    assert "used its early floor" in (world["common"] / "floor.log").read_text(encoding="utf-8")


@pytest.mark.parametrize("change", ["commit", "dirty"])
def test_a_new_commit_or_a_dirty_tree_voids_the_early_floor(world, change):
    """Control: the early result holds only for the tree it ran on."""
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    early_calls: list[tuple[str, Any]] = []
    turn_calls: list[tuple[str, Any]] = []
    early = _early(_floor_counting(early_calls))
    early.start([("l-1", world["tree"], world["base"])])
    early.join()
    if change == "commit":
        _commit(world["tree"], "src/app.txt", "one\nLEASE 2\nthree\n", "another lease edit")
    else:
        (world["tree"] / "src/app.txt").write_text("uncommitted\n", encoding="utf-8")
    _floor_now(world, _floor_counting(turn_calls), early)
    assert len(early_calls) == 1
    assert len(turn_calls) == 1, "the floor ran again in its turn"


def test_a_red_early_floor_is_used_as_a_red(world):
    """A red result stays valid for its tree as a green does: the lease is deferred without a second floor."""
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    early_calls: list[tuple[str, Any]] = []
    turn_calls: list[tuple[str, Any]] = []
    early = _early(_floor_counting(early_calls, rc=1))
    early.start([("l-1", world["tree"], world["base"])])
    early.join()
    reds = _floor_now(world, _floor_counting(turn_calls), early)
    assert list(reds) == ["l-1"]
    assert turn_calls == []


def test_early_floors_skip_the_running_batch_and_linked_leases(world, monkeypatch):
    world["record"]("l-1")
    world["record"]("l-2")
    world["record"]("l-3")
    entries = [
        {"n": 5, "state": "pending", "ids": ["l-1", "l-2"]},
        {"n": 6, "state": "pending", "ids": ["l-3"]},
        {"n": 4, "state": "running", "ids": ["l-9"]},
    ]
    monkeypatch.setattr(
        lq,
        "lease_group_inputs",
        lambda _c, _ids: ({}, {"l-2": land_delta.Link("l-2", ("l-7",), "")}),
    )
    monkeypatch.setattr(lq, "pre_floor_holds", lambda _c, _e: {})
    picked = lq.early_floor_leases(world["common"], entries, {"l-1"}, 8, str(world["root"]))
    assert [i for i, _t, _b in picked] == ["l-3"]


def test_an_early_floor_reseeds_first_and_a_failed_seed_keeps_no_result(world):
    """Review 6aea86b5.1: the early floor runs the dependency re-seed the turn runs, and a seed that fails keeps no result, so the turn floors again."""
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    seeded: list[tuple[str, str]] = []

    def reseed(root, lease_id):
        seeded.append((root, lease_id))
        return []

    early_calls: list[tuple[str, Any]] = []
    early = _early(_floor_counting(early_calls), run_reseed=reseed)
    early.start([("l-1", world["tree"], world["base"])], str(world["root"]))
    early.join()
    assert seeded == [(str(world["root"]), "l-1")]

    def failing(_root, _lease_id):
        raise RuntimeError("seed failed")

    early_calls.clear()
    turn_calls: list[tuple[str, Any]] = []
    early = _early(_floor_counting(early_calls), run_reseed=failing)
    early.start([("l-1", world["tree"], world["base"])], str(world["root"]))
    early.join()
    _floor_now(world, _floor_counting(turn_calls), early)
    assert early_calls == [], "no early floor runs after a failed seed"
    assert len(turn_calls) == 1, "the turn floors again"
