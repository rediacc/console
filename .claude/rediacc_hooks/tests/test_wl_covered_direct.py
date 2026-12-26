"""A live hand-run repair landing covers a lease deferred behind its area in `wl_landqueue.covered` (review 9cca16d0.2).

`test_wl_area_deferred_direct.py` drives `area_deferred` only; this file pins the `covered` branch, so dropping it (or giving it no row) fails here.
"""

from __future__ import annotations

import os

from rediacc_hooks.tests import wlfix

LQ = wlfix.import_wl("wl_landqueue")

AREA = "family:ci-gate"
WHY = "touches the open area %s (gate(s) check:ci-gate-argv)" % AREA


class FakeQueue:
    AREA_HOLD_RE = LQ._land_queue().AREA_HOLD_RE

    def __init__(self, trailers):
        self.trailers = trailers

    def queued_ids(self, _common):
        return set()

    def _drainer_alive(self, _common):
        return False

    def deferred_leases(self, _common):
        return {"L-1078": {"why": WHY}}

    def open_areas(self, _common):
        return {AREA}

    def fold(self, _common):
        return {}

    def lease_repair_trailers(self, _common, ids):
        return set(self.trailers.get(ids[0], ()))


def _covered(monkeypatch, tmp_path, *, alive, trailers):
    fake = FakeQueue(trailers)
    monkeypatch.setattr(LQ, "_land_queue", lambda: fake)
    phase = LQ._syspath_ci("rediacc_ci.dev.land_phase")
    monkeypatch.setattr(phase.land_preflight, "land_holder_alive", lambda _pid: alive)
    (tmp_path / "rediacc-land.lock").write_text("%d L-1364\n" % os.getpid(), encoding="utf-8")
    return LQ.covered([{"id": "L-1078"}], tmp_path)


def test_a_live_hand_run_repair_covers_the_deferred_lease(monkeypatch, tmp_path):
    got = _covered(monkeypatch, tmp_path, alive=True, trailers={"L-1364": [AREA]})
    assert list(got) == ["L-1078"], got
    assert AREA in got["L-1078"], got
    assert "repair" in got["L-1078"], got


def test_a_dead_land_covers_nothing(monkeypatch, tmp_path):
    assert _covered(monkeypatch, tmp_path, alive=False, trailers={"L-1364": [AREA]}) == {}


def test_a_live_land_of_another_area_covers_nothing(monkeypatch, tmp_path):
    assert _covered(monkeypatch, tmp_path, alive=True, trailers={"L-1364": ["pkg:other"]}) == {}
