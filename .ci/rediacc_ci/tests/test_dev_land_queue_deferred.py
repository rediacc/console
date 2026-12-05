"""A lease a land batch defers stays listed in `land --queue --status` until it lands or is queued again (worklist #ae2c208c)."""

from __future__ import annotations

import pytest

from rediacc_ci.dev import land_queue as lq

CONFLICT = "deferred: lease L-2: .claude/hooks/stop/wl_checks.py; its picks are taken back and the next lease goes on."
OPEN_AREA = (
    "deferred: lease L-3 touches the open area family:ci-hook (gate(s) check:ci-hook-exec-baseline) "
    "and waits for that area's repair batch (no repair item recorded)"
)


@pytest.fixture(autouse=True)
def _no_ambient_forwarded_names(monkeypatch):
    for name in lq.forwarded_env_names():
        monkeypatch.delenv(name)


@pytest.fixture
def common(tmp_path):
    path = tmp_path / "git-common"
    (path / lq.RECORD_DIR).mkdir(parents=True)
    return path


def _record(common, *ids):
    for lease_id in ids:
        (common / lq.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")


def _batch(lines, rc):
    def run(_entry, path):
        with open(path, "a", encoding="utf-8") as out:
            out.write("".join(line + "\n" for line in lines))
        return rc

    return run


def _no_then(_entry, _path):
    raise AssertionError("no then-step here")


def _enqueue(common, ids):
    return lq.enqueue(common, ids, "me", None, spawn=lambda _c: None)


def _status(common):
    return "\n".join(lq.status_lines(common))


def test_a_conflict_deferral_stays_listed_with_its_reason(common):
    _record(common, "L-1", "L-2", "L-3")
    _enqueue(common, ["L-1", "L-2", "L-3"])
    lq.drain(
        common,
        run_batch=_batch(["step picks L-1 rc=0 3s", CONFLICT, OPEN_AREA], 1),
        run_then=_no_then,
    )
    text = _status(common)
    assert "L-2 deferred .claude/hooks/stop/wl_checks.py; its picks are taken back" in text, text
    assert "L-3 deferred touches the open area family:ci-hook" in text, text
    assert "L-1 " not in text, "a landed lease is not listed: %s" % text
    assert "2 deferred" in text, text


def test_a_deferred_lease_leaves_the_list_once_queued_again(common):
    _record(common, "L-2")
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then)
    assert "L-2 deferred" in _status(common)
    _enqueue(common, ["L-2"])
    text = _status(common)
    assert "L-2 deferred" not in text, text
    assert "pending L-2" in text, text


def test_a_deferred_lease_leaves_the_list_once_a_later_batch_lands_it(common):
    _record(common, "L-2")
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then)
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch(["step picks L-2 rc=0 2s"], 0), run_then=_no_then)
    assert lq.status_lines(common) == ["land queue: empty"]


def test_a_deferred_lease_whose_record_is_gone_is_not_listed(common):
    _record(common, "L-2")
    _enqueue(common, ["L-2"])
    lq.drain(common, run_batch=_batch([CONFLICT], 1), run_then=_no_then)
    (common / lq.RECORD_DIR / "L-2.json").unlink()
    assert lq.status_lines(common) == ["land queue: empty"]


def test_a_refused_batch_defers_every_lease_it_did_not_pick(common):
    _record(common, "L-1", "L-2")
    _enqueue(common, ["L-1", "L-2"])
    lq.drain(
        common,
        run_batch=_batch(["refused: staged changes in .; nothing was picked"], 1),
        run_then=_no_then,
    )
    text = _status(common)
    for lease_id in ("L-1", "L-2"):
        assert (
            "%s deferred the batch exited 1 before picking it: refused: staged changes" % lease_id
            in text
        ), text


def test_a_green_batch_defers_nothing():
    assert lq.batch_outcome("batch: 2 lease(s) landed\n", ["A", "B"], 0) == (["A", "B"], {})


def test_a_red_batch_with_no_stop_line_still_names_why():
    landed, deferred = lq.batch_outcome("step picks A rc=0 1s\n", ["A", "B"], 2)
    assert landed == ["A"]
    assert deferred == {
        "B": "the batch exited 2 before picking it (no refused: or stop: line in its log)"
    }


def test_queued_ids_are_the_entries_whose_batch_has_not_run(common):
    _enqueue(common, ["L-1"])
    assert lq.queued_ids(common) == {"L-1"}
    lq.drain(common, run_batch=_batch([], 0), run_then=_no_then)
    assert lq.queued_ids(common) == set()
