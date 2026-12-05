"""`--lease` refuses an item another live worker holds fresh; `--replace` admits it (PLAN-landing-all.md D6, box WL1).

Every refusal case has an inverse that differs by one planted fact: the holder absent from a readable snapshot, the same worker, a release.
"""

from __future__ import annotations

import json
import re

from rediacc_hooks.tests import wlfix


def snapshot(fix, running: list[str] | None) -> None:
    """The harness's last event for this session: None removes it (unreadable), else the running task ids."""
    path = fix.stem(".lastevent-%s.json" % wlfix.ME[:8])
    if running is None:
        path.unlink(missing_ok=True)
        return
    tasks = [{"id": t, "status": "running"} for t in running]
    path.write_text(json.dumps({"background_tasks": tasks}) + "\n", encoding="utf-8")


def held_by(fix, worker: str) -> str:
    """An item leased fresh to `worker`."""
    snapshot(fix, None)
    got = fix.cli("--add", wlfix.ME, "--id-only", "work held by %s" % worker)
    assert got.rc == 0, got.err[:300]
    item = got.out.strip()
    lease = fix.cli("--lease", wlfix.ME, item, "+60", "worker:%s" % worker, "first claim")
    assert lease.rc == 0, lease.err[:300]
    return item


def line_of(fix, item: str) -> str:
    for ln in fix.cli("--list").out.splitlines():
        if "[#%s " % item in ln:
            return ln
    raise AssertionError("item %s not listed" % item)


def test_a_second_worker_on_a_live_holder_is_refused_naming_replace(wl):
    item = held_by(wl, "w1live")
    snapshot(wl, ["w1live", "w2new"])
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new", "second claim")
    assert got.rc != 0, (got.out, got.err)
    assert "--replace" in got.err, got.err
    assert "w1live" in got.err, got.err
    assert "worker:w1live" in line_of(wl, item)


def test_an_unreadable_snapshot_refuses_the_same_way(wl):
    item = held_by(wl, "w1live")
    snapshot(wl, None)
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new")
    assert got.rc != 0, (got.out, got.err)
    assert "--replace" in got.err, got.err
    assert "worker:w1live" in line_of(wl, item)


def test_replace_admits_and_records_the_old_worker(wl):
    item = held_by(wl, "w1live")
    snapshot(wl, ["w1live", "w2new"])
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new", "--replace", "taking over")
    assert got.rc == 0, got.err[:400]
    assert "worker:w2new" in line_of(wl, item)
    assert "replaced:w1live" in wl.wl_events()
    assert "--replace" not in line_of(wl, item)


def test_a_holder_absent_from_a_readable_snapshot_is_admitted_with_a_stderr_line(wl):
    item = held_by(wl, "w1gone")
    snapshot(wl, ["w2new"])
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new")
    assert got.rc == 0, got.err[:400]
    assert re.search(r"w1gone", got.err), got.err
    assert "worker:w2new" in line_of(wl, item)


def test_the_same_worker_re_lease_and_release_are_unchanged(wl):
    item = held_by(wl, "w1live")
    snapshot(wl, ["w1live"])
    again = wl.cli("--lease", wlfix.ME, item, "+90", "worker:w1live", "renewed")
    assert again.rc == 0, again.err[:300]
    snapshot(wl, None)
    rel = wl.cli("--lease", wlfix.ME, item, "release")
    assert rel.rc == 0, rel.err[:300]
    assert "worker:" not in line_of(wl, item)


def peer_snapshot(fix, running: list[str]) -> None:
    tasks = [{"id": t, "status": "running"} for t in running]
    path = fix.stem(".lastevent-cafe0001.json")
    path.write_text(json.dumps({"background_tasks": tasks}) + "\n", encoding="utf-8")


def test_a_holder_another_sessions_snapshot_still_runs_is_refused(wl):
    # Review 220995bf.1: this session's snapshot cannot name a task another session started.
    item = held_by(wl, "w1peer")
    snapshot(wl, ["w2new"])
    peer_snapshot(wl, ["w1peer"])
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new")
    assert got.rc != 0, (got.out, got.err)
    assert "--replace" in got.err, got.err
    assert "worker:w1peer" in line_of(wl, item)


def test_a_holder_no_snapshot_runs_is_admitted_beside_a_peer_snapshot(wl):
    # Control: a peer snapshot that does not list the holder clears nothing extra.
    item = held_by(wl, "w1gone")
    snapshot(wl, ["w2new"])
    peer_snapshot(wl, ["w9other"])
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new")
    assert got.rc == 0, got.err[:400]
    assert "worker:w2new" in line_of(wl, item)
