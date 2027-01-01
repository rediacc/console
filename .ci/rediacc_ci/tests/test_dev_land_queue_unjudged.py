"""PLAN-lease-backlog.md LB6: a lease whose floor ran out of time is queued once more, and a second time-out leaves it set aside."""

from __future__ import annotations

import json

from rediacc_ci.dev import land_queue as lq


def _ev(common, **event):
    with open(common / lq.QUEUE, "a", encoding="utf-8") as out:
        out.write(json.dumps(event, sort_keys=True) + "\n")


def _setup(tmp_path):
    common = tmp_path / "git"
    (common / lq.RECORD_DIR).mkdir(parents=True)
    (common / lq.RECORD_DIR / "a-1.json").write_text("{}")
    (common / "rediacc-land-queue").mkdir()
    _ev(
        common,
        event="enqueue",
        n=1,
        ids=["a-1"],
        me="one",
        then=None,
        env=[],
        root=str(tmp_path),
        at="t",
    )
    return common


def _unjudged(common, n):
    why = "%s: the floor did not finish within 1200 s, so nothing was judged" % lq.FLOOR_UNJUDGED
    _ev(common, event="deferred", n=n, id="a-1", why=why, prepick=False, at="t")
    _ev(common, event="done", n=n, rc=1, why="", at="t")


def test_an_unjudged_floor_is_queued_once_more(tmp_path):
    common = _setup(tmp_path)
    _unjudged(common, 1)
    made = lq._requeue_released(common, 1)
    assert made == [2]
    entry = lq.fold(common)[2]
    assert entry["ids"] == ["a-1"]
    assert entry["released"] == {"a-1": lq.UNJUDGED_CLEAN}
    assert "judged nothing, so it is tried once more" in entry["requeued"]
    assert "a-1" not in lq.deferred_leases(common)
    log = (common / "rediacc-land-queue" / "drainer.log").read_text()
    assert "unjudged requeue: entry 2 queues a-1 again" in log


def test_a_second_unjudged_floor_stays_set_aside(tmp_path):
    """CONTROL: one retry per lease; the requeue's own time-out is not queued again."""
    common = _setup(tmp_path)
    _unjudged(common, 1)
    assert lq._requeue_released(common, 1) == [2]
    _unjudged(common, 2)
    assert lq._requeue_released(common, 2) == []
    assert "a-1" in lq.deferred_leases(common)


def test_a_floor_red_is_not_requeued(tmp_path):
    """CONTROL: a floor that judged and found a red is not the time-out case."""
    common = _setup(tmp_path)
    _ev(
        common,
        event="deferred",
        n=1,
        id="a-1",
        why="floor red (verify-changed rc=1): x",
        prepick=False,
        at="t",
    )
    assert lq._requeue_released(common, 1) == []
