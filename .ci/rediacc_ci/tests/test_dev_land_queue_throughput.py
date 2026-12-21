"""Land-queue throughput (consultation of 2026-12-21): a refill never waits on a fresh floor, and a floor whose pytest set cannot finish in its budget defers it to the batch gate.

The single-lease blame keeping the batch limit is covered in `test_dev_land_queue_groups.py` (`size_outcome`).
"""

from __future__ import annotations

import pytest

from rediacc_ci.dev import land_groups
from rediacc_ci.dev import land_queue as lq
from rediacc_ci.tests import test_dev_land_queue as base
from rediacc_ci.tests import test_dev_land_queue_groups as groups


@pytest.fixture(autouse=True)
def _guards(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)
    monkeypatch.setattr(lq, "CiQuickPush", groups._NoPush)


@pytest.fixture
def queue_dir(tmp_path, monkeypatch):
    path = tmp_path / "git-common"
    path.mkdir()
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(lq.paths, "repo_root", lambda: checkout)
    return path


def _early(monkeypatch, tmp_path, results):
    """An `EarlyFloors` whose floors returned `{lease id: rc}` and finished; `floor_key` and the lease record are planted."""
    monkeypatch.setattr(lq, "floor_key", lambda _tree, _base: "key")
    monkeypatch.setattr(lq, "lease_tree_bases", lambda _common, _id: (tmp_path, {".": "base"}))
    monkeypatch.setattr(lq, "floor_receipt", lambda _tree, _base: None)
    early = lq.EarlyFloors(lambda tree: (results[tree.name], ""), run_reseed=lambda _r, _i: [])
    for lease_id in results:
        tree = tmp_path / lease_id
        tree.mkdir()
        early.start([(lease_id, tree, "base")])
    early.join()
    return early


def test_only_a_lease_with_a_finished_green_early_floor_is_known_green(tmp_path, monkeypatch):
    early = _early(monkeypatch, tmp_path, {"green": 0, "red": 1})
    monkeypatch.setattr(lq, "lease_tree_bases", lambda _c, i: (tmp_path / i, {".": "base"}))
    known = lq.floor_known_green_ids(tmp_path, ["green", "red", "never-floored"], early)
    assert known == {"green"}, "a red floor and a lease with no floor result are not known green"


def test_control_a_reused_receipt_makes_a_lease_known_green(tmp_path, monkeypatch):
    monkeypatch.setattr(lq, "lease_tree_bases", lambda _c, _i: (tmp_path, {".": "base"}))
    monkeypatch.setattr(lq, "floor_receipt", lambda _tree, _base: {"tree": "abc"})
    assert lq.floor_known_green_ids(tmp_path, ["a"], None) == {"a"}


def test_a_refill_starts_no_floor_and_leaves_an_unfloored_lease_pending(queue_dir, monkeypatch):
    """a1 reds; a2 has no floor result, so the refill takes nothing and runs no second floor round. a2 is not dropped: its own batch lands it."""
    (queue_dir / land_groups.SIZE_FILE).write_text(groups.LIMIT_TWO)
    table = {"a1": groups.ACCOUNT, "c1": groups.CLI, "a2": groups.ACCOUNT}
    groups._inputs(monkeypatch, table)
    for lease_id in table:
        groups._enqueue(queue_dir, [lease_id])
    seen: list = []
    groups._floor_red(monkeypatch, {"a1"}, seen)
    monkeypatch.setattr(lq, "floor_known_green_ids", lambda _c, _ids, _e, **_k: set())
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert seen == [["a1", "c1"], ["a2"]], (
        "the first batch floors a1 and c1 only; a2 floors in its own turn"
    )
    assert runs.calls == [["c1"], ["a2"]], "no refill: a2 waits for the next batch"
    assert all(e["state"] == "done" for e in lq.fold(queue_dir).values())


def test_control_a_known_green_lease_is_refilled(queue_dir, monkeypatch):
    (queue_dir / land_groups.SIZE_FILE).write_text(groups.LIMIT_TWO)
    table = {"a1": groups.ACCOUNT, "c1": groups.CLI, "a2": groups.ACCOUNT}
    groups._inputs(monkeypatch, table)
    for lease_id in table:
        groups._enqueue(queue_dir, [lease_id])
    seen: list = []
    groups._floor_red(monkeypatch, {"a1"}, seen)
    monkeypatch.setattr(lq, "floor_known_green_ids", lambda _c, ids, _e, **_k: set(ids))
    runs = base.FakeRuns()
    lq.drain(queue_dir, runs.batch, runs.then)
    assert runs.calls == [["c1", "a2"]]


def test_the_queue_floor_passes_a_time_budget_well_inside_its_deadline(tmp_path, monkeypatch):
    """`--queue-budget` carries the estimated-pytest-time bound to verify-changed, which cuts the set it defers; the budget sits well inside FLOOR_DEADLINE."""
    seen = {}

    def fake_run(argv, **_kw):
        seen["argv"] = argv
        return lq.subprocess.CompletedProcess(argv, 0, "ok", "")

    monkeypatch.setattr(lq.subprocess, "run", fake_run)
    lq.default_floor(tmp_path)
    argv = seen["argv"]
    assert "--queue-floor" in argv
    budget = int(argv[argv.index("--queue-budget") + 1])
    assert budget == lq.FLOOR_PYTEST_BUDGET
    assert 0 < budget <= lq.FLOOR_DEADLINE // 2
