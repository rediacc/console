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


# ---- worklist #407efcec: a gc KEEP for commits that arrived after the pick snapshot is no failure of the batch's size.

GC_KEEP_LOG = (
    "step pick abc rc=0 1s\n"
    "step picks a1 rc=0 1s\n"
    "step gc a1 start at 2026-12-21T14:41:53Z\n"
    "  KEEP    a1            rule 4: . holds 2 unlanded commit(s): 8ae6aab41f2b ecb900b6ddeb\n"
    "1 row(s): 0 deletable, 1 kept; ignored files do not keep a tree and are deleted with it; deleted 0\n"
    "step gc a1 rc=1 3s\n"
    "batch: 1 lease(s) landed, 0 ticked, 0 red, 0 unjudged, 1 failed after the check (a1); 1 base run(s)\n"
    "batch rc=1\n"
)


def test_a_gc_keep_for_late_commits_reads_as_a_clean_batch(tmp_path):
    log = tmp_path / "1.log"
    log.write_text(GC_KEEP_LOG)
    assert lq.size_outcome(1, log) is True
    assert lq.late_commit_keeps(GC_KEEP_LOG) == ["a1"]


def test_control_any_other_failure_after_the_check_still_counts(tmp_path):
    log = tmp_path / "1.log"
    other = GC_KEEP_LOG.replace("(a1)", "(a1 b2)")
    log.write_text(other)
    assert lq.size_outcome(1, log) is None, "b2 failed with no gc keep: not read as clean"
    log.write_text(GC_KEEP_LOG.replace("rule 4: . holds 2 unlanded", "rule 3: . holds 2 dirty"))
    assert lq.size_outcome(1, log) is None, "a keep for another rule is not a late-commit keep"
    log.write_text(GC_KEEP_LOG + "stop: the generated outputs x are left uncommitted\n")
    assert lq.size_outcome(1, log) is None, "a stop voids the reading"
    log.write_text(
        GC_KEEP_LOG
        + "red: lease a1: new red: check:x; its ticks are withheld\n"
        + "red: lease b2: new red: check:x; its ticks are withheld\n"
    )
    assert lq.size_outcome(1, log) is False, "two post-pick reds still halve the limit"


def _late_batch(queue_dir, limits, second_log):
    """A run_batch whose first call leaves the gc keep log and rc=1, and whose later calls write `second_log`; each call notes the stored limit as it starts."""
    calls: list = []

    def batch(entry, path):
        limits.append(land_groups.batch_limit(queue_dir))
        calls.append(list(entry["ids"]))
        late = len(calls) == 1
        with open(path, "a", encoding="utf-8") as out:
            out.write(GC_KEEP_LOG if late else second_log)
        return 1 if late else 0

    return batch, calls


def test_a_late_commit_keep_restores_the_limit_and_queues_the_lease_again(queue_dir, monkeypatch):
    (queue_dir / land_groups.SIZE_FILE).write_text(groups.LIMIT_TWO)
    groups._inputs(monkeypatch, {"a1": groups.ACCOUNT})
    groups._floor_red(monkeypatch, set(), [])
    groups._enqueue(queue_dir, ["a1"])
    limits: list = []
    batch, calls = _late_batch(queue_dir, limits, "step pick abc rc=0 1s\nstep picks a1 rc=0 1s\n")
    lq.drain(queue_dir, batch, lambda *_a: 0)
    assert calls == [["a1"], ["a1"]], "the drainer queued the lease again itself"
    assert limits == [2, land_groups.MIXED_CAP], "the first batch counted as clean"
    entries = lq.fold(queue_dir)
    assert any("late commits" in str(e.get("retry") or "") for e in entries.values())
    log = lq.log_path(queue_dir, 1).read_text()
    assert "late-commits: lease(s) a1 gained commits after the pick snapshot of entry 1" in log


def test_control_a_real_failure_after_the_check_keeps_the_limit_and_queues_nothing(
    queue_dir, monkeypatch
):
    (queue_dir / land_groups.SIZE_FILE).write_text(groups.LIMIT_TWO)
    groups._inputs(monkeypatch, {"a1": groups.ACCOUNT})
    groups._floor_red(monkeypatch, set(), [])
    groups._enqueue(queue_dir, ["a1"])
    calls: list = []

    def batch(entry, path):
        calls.append(list(entry["ids"]))
        with open(path, "a", encoding="utf-8") as out:
            out.write(GC_KEEP_LOG.replace("rule 4: . holds 2 unlanded", "rule 3: . holds 2 dirty"))
        return 1

    lq.drain(queue_dir, batch, lambda *_a: 0)
    assert calls == [["a1"]], "nothing queued the lease again"
    assert land_groups.batch_limit(queue_dir) == 2, "the limit stayed"
