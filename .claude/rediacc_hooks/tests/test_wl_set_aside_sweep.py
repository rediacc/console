"""The Stop hook's land queue readers drop a lease the queue set aside (a later `deferred` event), as `land_queue.enqueue` does (worklist #5bd74c9a, class sweep of e796823716)."""

from __future__ import annotations

from typing import Any

import pytest

from rediacc_hooks.tests import test_wl_lease_replace as LR
from rediacc_hooks.tests import test_wl_roster as RO
from rediacc_hooks.tests import wlfix

LQ = wlfix.import_wl("wl_landqueue")
S = wlfix.import_wl("wl_starve")
SS = wlfix.import_wl("wl_storestatus")
land_queue = LQ._land_queue()


@pytest.fixture
def common(tmp_path, monkeypatch):
    checkout = tmp_path / "checkout"
    (checkout / ".git").mkdir(parents=True)
    monkeypatch.setattr(land_queue.paths, "repo_root", lambda: checkout)
    path = tmp_path / "git-common"
    (path / land_queue.RECORD_DIR).mkdir(parents=True)
    for lease_id in ("A-1", "B-1"):
        (path / land_queue.RECORD_DIR / ("%s.json" % lease_id)).write_text("{}", encoding="utf-8")
    monkeypatch.setattr(land_queue, "_drainer_alive", lambda _c: True)
    return path


def started_then_set_aside(common, lease_id="A-1", keep="B-1"):
    """One running entry holding `lease_id` and `keep`; the batch deferred `lease_id` and wrote no `batch` event."""
    land_queue.enqueue(common, [lease_id, keep], "me", None, spawn=lambda _c: None)
    land_queue._append(common, {"event": "start", "n": 1, "at": "t"})
    land_queue._append(
        common, {"event": "deferred", "n": 1, "id": lease_id, "why": "floor red", "at": "t"}
    )


def test_covered_drops_a_set_aside_lease_and_keeps_a_live_one(common):
    started_then_set_aside(common)
    got = LQ.covered([{"id": "A-1"}, {"id": "B-1"}], common)
    assert "A-1" not in got
    assert got["B-1"] == "queued, the drainer is running"


def test_live_entries_drops_a_set_aside_lease_and_keeps_a_live_one(common):
    started_then_set_aside(common)
    entries, drainer = LQ.live_entries(common)
    assert drainer
    assert "A-1" not in entries
    assert entries["B-1"][0] == 1


def test_a_lease_queued_again_after_its_deferral_is_live_again(common):
    started_then_set_aside(common)
    land_queue.enqueue(common, ["A-1"], "me", None, spawn=lambda _c: None)
    assert "A-1" in LQ.live_entries(common)[0]


def test_queue_view_and_the_alive_readers_drop_a_set_aside_lease(common):
    started_then_set_aside(common)
    assert LQ.queue_view(common)[0] == {"B-1"}
    assert LQ.queued_alive(common) == {"B-1"}
    assert "A-1" in LQ.land_waiting(common)  # a deferral that is not a hold still waits
    assert LQ._queued(land_queue, common) == {"B-1"}


def world(**kw):
    return S.World([], [], kw.pop("queued", {"A-1"}), {}, "cafe0000", deferred={}, **kw)


def test_a_queued_lease_with_no_drainer_is_not_moving():
    moving, why = world(drainer=False).moving("lease", "A-1")
    assert not moving, why


def test_control_a_queued_lease_with_a_drainer_is_moving():
    assert world(drainer=True).moving("lease", "A-1")[0]
    assert world().moving("lease", "A-1")[0], "the default world has a drainer"


def test_assess_reads_the_drainer(tmp_path, monkeypatch):
    seen: dict[str, object] = {}
    world: Any = S.World

    class Spy(world):
        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            seen["drainer"] = self.drainer

    monkeypatch.setattr(S, "World", Spy)
    readers = {
        "lease_world": lambda _r: ({}, {}, {}, ""),
        "queued": lambda: (set(), ""),
        "deferred": lambda: ({}, ""),
        "running": lambda: ({}, ""),
        "drainer": lambda: False,
        "resolve": lambda *_a: (False, ""),
    }
    S.assess(tmp_path, [], "cafe0000", "2026-12-12T00:00:00Z", [], {}, readers=readers)
    assert seen["drainer"] is False


def test_control_a_fresh_unseen_worker_lease_is_still_unknown(wl):
    RO.plant_lease(wl, "ld02", "wnotland")
    v = RO.verdict(wl)
    assert [u[0] for u in v["unknown"]] == ["ld02"], v


def test_replace_does_not_take_over_a_land_holder_silently(wl):
    LR.snapshot(wl, None)
    RO.plant_lease(wl, "ld03", "land:d778be9d-1")
    item = "ld03"
    LR.snapshot(wl, ["w2new"])
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new")
    assert got.rc != 0, (got.out, got.err)
    assert "--replace" in got.err, got.err
    again = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new", "--replace", "taking over")
    assert again.rc == 0, again.err[:300]
    assert "replaced:land:d778be9d-1" in wl.wl_events()


def test_control_a_gone_ordinary_holder_is_still_taken_over(wl):
    item = LR.held_by(wl, "w1gone")
    LR.snapshot(wl, ["w2new"])
    assert wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new").rc == 0


def test_land_queued_for_reads_a_land_item_that_is_not_in_flight(monkeypatch):
    asked: list[str] = []

    def queued_alive_at(root):
        asked.append(root)
        return {"L"}

    monkeypatch.setattr(wlfix.import_wl("wl_landqueue"), "queued_alive_at", queued_alive_at)
    open_land = type("F", (), {"items": [{"id": "x", "state": " ", "worker": "land:L"}]})()
    assert SS.land_queued_for(open_land, "/r") == {"L"}
    assert asked == ["/r"]
    none = type("F", (), {"items": [{"id": "y", "state": ">", "worker": "w1"}]})()
    assert SS.land_queued_for(none, "/r") == ()
    assert asked == ["/r"], "the in-flight non-land item asks the queue nothing"


def test_a_land_holder_whose_lease_landed_is_taken_over(monkeypatch, tmp_path):
    cli = wlfix.import_wl("wl_cli")
    lc = wlfix.import_wl("wl_landclaim")
    states: dict[str, Any] = {}

    class R:
        def __init__(self, root):
            pass

        def count(self, lease_id):
            return {"state": states[lease_id], "probe": ""}

    monkeypatch.setattr(lc, "Reader", R)
    wlfile = tmp_path / "agent" / "worklist" / "x.jsonl"
    states["L1"] = lc.STATE_LANDED
    assert cli._land_holder_landed(wlfile, "land:L1") is True
    for other in (lc.STATE_UNLANDED, lc.STATE_GONE, lc.STATE_UNKNOWN):
        states["L1"] = other
        assert cli._land_holder_landed(wlfile, "land:L1") is False, other


def test_live_holder_check_admits_a_landed_land_holder_and_refuses_an_unlanded_one(
    monkeypatch, tmp_path
):
    cli = wlfix.import_wl("wl_cli")
    monkeypatch.setattr(cli, "LH", wlfix.import_wl("wl_leasehelp"))
    monkeypatch.setattr(
        cli, "C", type("C", (), {"lease_state": staticmethod(lambda _line: "fresh")})
    )
    rec = {"id": "ld09", "state": ">", "worker": "land:L9", "line": "x"}
    died = []

    def die(msg):
        died.append(msg)
        raise SystemExit(2)

    wlfile = tmp_path / "agent" / "worklist" / "x.jsonl"
    monkeypatch.setattr(cli, "_land_holder_landed", lambda _w, _o: True)
    assert cli._live_holder_check(wlfile, "cafe0000", rec, "wnew", False, die) == ""
    assert died == []
    monkeypatch.setattr(cli, "_land_holder_landed", lambda _w, _o: False)
    with pytest.raises(SystemExit):
        cli._live_holder_check(wlfile, "cafe0000", rec, "wnew", False, die)
    assert died, died
    assert "--replace" in died[0], died
