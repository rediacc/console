"""A floor ended by a signal judged nothing (land queue speed round 1).

Batch 2875 (2026-12-21) read two floors with `verify-changed rc=-15` as floor red and set their leases aside with nothing wrong in them, while a floor past its deadline (rc 124) is deferred UNJUDGED and queued once more. A signal death now takes the unjudged path and its one retry.
"""

from __future__ import annotations

import pytest

from rediacc_ci.dev import land_queue as lq
from rediacc_ci.tests.test_dev_land_queue_holds import _commit, world

# The fixture this module borrows by name: pytest finds it in the module namespace.
BORROWED_FIXTURES = (world,)


def _floor(world, rc, out="verify: something"):
    _commit(world["tree"], "src/app.txt", "one\nLEASE\nthree\n", "lease edit")
    world["record"]("l-1")
    compared = []

    def run_tip(root, ids):
        compared.append((root, ids))
        return 1, "no tip compare"

    reds = lq.floor_reds(
        world["common"],
        1,
        {"ids": ["l-1"], "root": str(world["root"])},
        lambda _tree, _base=None: (rc, out),
        world["common"] / "floor.log",
        run_tip=run_tip,
        run_reseed=lambda _r, _i: [],
        read_holds=lambda _c, _e: {},
        read_receipt=lambda _t, _b: None,
    )
    return reds, compared


@pytest.mark.parametrize(("rc", "signal"), [(-15, 15), (-9, 9), (143, 15), (137, 9)])
def test_a_floor_ended_by_a_signal_is_deferred_unjudged(world, rc, signal):
    reds, compared = _floor(world, rc)
    assert list(reds) == ["l-1"]
    assert reds["l-1"].startswith(
        "%s: the floor was ended by signal %d (rc %d), so nothing was judged"
        % (lq.FLOOR_UNJUDGED, signal, rc)
    ), reds
    assert compared == [], "a floor that judged nothing spends no tip compare"


def test_control_a_floor_red_with_rc_1_stays_floor_red(world):
    reds, _compared = _floor(world, 1, "verify: rc=1 1.0s gate npm run check:x")
    assert list(reds) == ["l-1"]
    assert reds["l-1"].startswith("floor red (verify-changed rc=1)"), reds
    assert lq.FLOOR_UNJUDGED not in reds["l-1"], reds


def test_a_signal_floor_deferral_is_queued_once_more(tmp_path):
    """The reason `floor_reds` writes for a signal death is the one `_requeue_released` retries once."""
    common = tmp_path / "git"
    (common / lq.RECORD_DIR).mkdir(parents=True)
    (common / lq.RECORD_DIR / "a-1.json").write_text("{}")
    (common / lq.LOG_DIR).mkdir()
    rows = [
        '{"event": "enqueue", "n": 1, "ids": ["a-1"], "me": "one", "then": null, "env": [], "root": "%s", "at": "t"}'
        % tmp_path,
        '{"event": "deferred", "n": 1, "id": "a-1", "why": "%s: the floor was ended by signal 15 (rc -15), so nothing was judged", "prepick": false, "at": "t"}'
        % lq.FLOOR_UNJUDGED,
        '{"event": "done", "n": 1, "rc": 1, "why": "", "at": "t"}',
    ]
    (common / lq.QUEUE).write_text("\n".join(rows) + "\n", encoding="utf-8")
    assert lq._requeue_released(common, 1) == [2]
    assert lq.fold(common)[2]["released"] == {"a-1": lq.UNJUDGED_CLEAN}


@pytest.mark.parametrize(
    ("rc", "want"), [(-15, 15), (143, 15), (124, None), (1, None), (0, None), (255, None)]
)
def test_floor_signal_reads_both_spellings(rc, want):
    assert lq.floor_signal(rc) == want
