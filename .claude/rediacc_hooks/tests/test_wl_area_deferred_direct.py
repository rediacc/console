"""A repair landed by hand covers its area (wl_landqueue.area_deferred).

`./run.sh worktree land <lease> --all` is no land-queue entry, so the stop kept ordering a repair that was already running. A live land (land lock or check marker) over a lease whose commits carry `Land-Repair: <area>` covers that area; a dead one does not.
"""

from __future__ import annotations

import os

from rediacc_hooks.tests import wlfix

LQ = wlfix.import_wl("wl_landqueue")

AREA = "family:ci-gate"
WHY = "touches the open area %s (gate(s) check:ci-gate-argv)" % AREA


class FakeQueue:
    AREA_HOLD_RE = LQ._land_queue().AREA_HOLD_RE

    def __init__(self, trailers, entries=None, drainer=True):
        self.trailers = trailers
        self.drainer = drainer
        self.entries = entries or {}

    def deferred_leases(self, _common):
        return {"L-1078": {"why": WHY}}

    def open_areas(self, _common):
        return {AREA}

    def _drainer_alive(self, _common):
        return self.drainer

    def fold(self, _common):
        return self.entries

    def lease_repair_trailers(self, _common, ids):
        return set(self.trailers.get(ids[0], ()))


def _run(monkeypatch, tmp_path, *, alive, trailers):
    fake = FakeQueue(trailers)
    monkeypatch.setattr(LQ, "_land_queue", lambda: fake)
    phase = LQ._syspath_ci("rediacc_ci.dev.land_phase")
    monkeypatch.setattr(phase.land_preflight, "land_holder_alive", lambda _pid: alive)
    (tmp_path / "rediacc-land.lock").write_text("%d L-1364\n" % os.getpid(), encoding="utf-8")
    return LQ.area_deferred([{"id": "L-1078"}], tmp_path)


def test_a_live_direct_repair_land_covers_its_area(monkeypatch, tmp_path):
    assert _run(monkeypatch, tmp_path, alive=True, trailers={"L-1364": [AREA]}) == []


def test_a_dead_land_covers_nothing(monkeypatch, tmp_path):
    found = _run(monkeypatch, tmp_path, alive=False, trailers={"L-1364": [AREA]})
    assert [row[:2] for row in found] == [("L-1078", AREA)], found


def test_a_live_land_of_another_area_covers_nothing(monkeypatch, tmp_path):
    found = _run(monkeypatch, tmp_path, alive=True, trailers={"L-1364": ["pkg:other"]})
    assert [row[:2] for row in found] == [("L-1078", AREA)], found


def _queued(monkeypatch, tmp_path, *, state, trailers, drainer=True):
    entries = {1355: {"ids": ["L-1387"], "state": state}}
    monkeypatch.setattr(LQ, "_land_queue", lambda: FakeQueue(trailers, entries, drainer))
    return LQ.area_deferred([{"id": "L-1078"}], tmp_path)


def test_a_queued_lease_carrying_the_trailer_covers_its_area_without_repair_tag(
    monkeypatch, tmp_path
):
    assert _queued(monkeypatch, tmp_path, state="pending", trailers={"L-1387": [AREA]}) == []


def test_a_finished_entry_covers_nothing(monkeypatch, tmp_path):
    found = _queued(monkeypatch, tmp_path, state="done", trailers={"L-1387": [AREA]})
    assert [row[:2] for row in found] == [("L-1078", AREA)], found


def test_a_queued_lease_without_the_trailer_covers_nothing(monkeypatch, tmp_path):
    found = _queued(monkeypatch, tmp_path, state="pending", trailers={"L-1387": []})
    assert [row[:2] for row in found] == [("L-1078", AREA)], found


def test_a_queued_trailer_lease_covers_nothing_while_the_drainer_is_dead(monkeypatch, tmp_path):
    found = _queued(
        monkeypatch, tmp_path, state="pending", trailers={"L-1387": [AREA]}, drainer=False
    )
    assert [row[:2] for row in found] == [("L-1078", AREA)], found
