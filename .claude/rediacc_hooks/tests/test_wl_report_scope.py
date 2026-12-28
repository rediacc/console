"""wl_report.unread on a SHARED branch: a stale report another session spawned is not this session's duty (2026-10-03).

After a merge left a checkout on `main`, 82 reports captured weeks earlier by seven other sessions blocked a stop as unread. The branch filter alone cannot tell a restarted session's own predecessor from a stranger, so the cut is age: a foreign report counts while it is younger than WORKLIST_DEAD_HOURS. Each case below carries a control that the same store without the trigger behaves as before.
"""

from __future__ import annotations

import datetime
import json
import os
import pathlib

import pytest

from rediacc_hooks.tests import wlfix

ME = "d778be9d"
PEER = "74de73ca"


def _stamp(hours_ago: float) -> str:
    t = datetime.datetime.now(datetime.UTC) - datetime.timedelta(hours=hours_ago)
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


def _store(tmp_path, rows):
    store = tmp_path / "store"
    store.mkdir()
    with (store / "index.jsonl").open("w", encoding="utf-8") as handle:
        for rid, session, hours in rows:
            handle.write(
                json.dumps(
                    {
                        "ev": "report",
                        "id": rid,
                        "at": _stamp(hours),
                        "branch": "main",
                        "agent": "Explore",
                        "session": session,
                        "body": "main/%s.md" % rid,
                        "bytes": 10,
                        "silent": False,
                    }
                )
                + "\n"
            )
    return store


def _ids(store, reader):
    report = wlfix.import_wl("wl_report")
    return [e["id"] for e in report.unread(store, "main", reader)]


def test_rs1_a_stale_foreign_report_is_not_this_sessions_duty(tmp_path, monkeypatch):
    monkeypatch.delenv("WORKLIST_DEAD_HOURS", raising=False)
    store = _store(tmp_path, [("old-peer", PEER, 24 * 30)])
    assert _ids(store, ME) == [], "a month-old report from another session still surfaced"
    # CONTROL: the session that spawned it still sees it, so nothing was lost, only scoped.
    assert _ids(store, PEER) == ["old-peer"]


def test_rs2_own_recent_foreign_and_unowned_reports_still_count(tmp_path, monkeypatch):
    monkeypatch.delenv("WORKLIST_DEAD_HOURS", raising=False)
    store = _store(
        tmp_path,
        [
            ("old-mine", ME, 24 * 30),
            ("recent-peer", PEER, 1),
            ("old-unowned", "", 24 * 30),
        ],
    )
    got = _ids(store, ME)
    assert "old-mine" in got, "this session's own old report was hidden"
    # A restarted session's predecessor is a different id, captured minutes or hours ago: it must stay visible.
    assert "recent-peer" in got, "a recent report from another session id was hidden"
    assert "old-unowned" in got, "a report with no session recorded was hidden"


def test_rs3_the_horizon_is_the_registered_dead_hours_knob(tmp_path, monkeypatch):
    store = _store(tmp_path, [("peer-3h", PEER, 3)])
    monkeypatch.setenv("WORKLIST_DEAD_HOURS", "2")
    assert _ids(store, ME) == [], "a 3h-old foreign report survived a 2h horizon"
    monkeypatch.setenv("WORKLIST_DEAD_HOURS", "24")
    assert _ids(store, ME) == ["peer-3h"], (
        "CONTROL: the same report inside a 24h horizon must count"
    )


def test_rs4_a_mistyped_dead_hours_falls_back_to_the_default_instead_of_raising(
    tmp_path, monkeypatch
):
    """wl_store.dead_hours is the one reader: `abc` and `0` mean 24h, so a 30-day-old foreign report stays out and a 3h-old one stays in."""
    store = _store(tmp_path, [("peer-3h", PEER, 3), ("old-peer", PEER, 24 * 30)])
    for bad in ("abc", "0", "-5"):
        monkeypatch.setenv("WORKLIST_DEAD_HOURS", bad)
        assert _ids(store, ME) == ["peer-3h"], bad


# _peer_live: the narrowed (OSError, ValueError) set is complete for worklist_for (review 3572f778.1).
def test_pl1_an_unusable_temp_directory_gives_none(tmp_path, monkeypatch):
    blocker = tmp_path / "file"
    blocker.write_text("x", encoding="utf-8")
    # TMPDIR names a regular file, so mkdir of <TMPDIR>/claude-worklist raises OSError (NotADirectoryError).
    monkeypatch.setenv("TMPDIR", str(blocker))
    assert wlfix.import_wl("wl_report")._peer_live(str(tmp_path)) is None


def test_pl2_a_start_path_with_a_nul_byte_gives_none(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    assert wlfix.import_wl("wl_report")._peer_live("bad\0path") is None


def test_pl3_control_a_usable_start_builds_the_liveness_reading(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    live = wlfix.import_wl("wl_report")._peer_live(str(tmp_path))
    assert callable(live), "a buildable worklist path gave no liveness reading"


def test_pl4_an_unexpected_exception_is_not_swallowed(tmp_path, monkeypatch):
    report = wlfix.import_wl("wl_report")

    def boom(_start):
        raise RuntimeError("defect, not an environment fault")

    monkeypatch.setattr(report.C, "worklist_for", boom)
    with pytest.raises(RuntimeError):
        report._peer_live(str(tmp_path))


@pytest.mark.parametrize(
    ("folder", "expected"),
    [
        ("-repo", "live"),
        ("-repo--claude-worktrees-side-1", "live"),
        # Another project whose name only begins alike is not this repository.
        ("-repo-other", "not live"),
    ],
)
def test_pl5_a_session_in_a_lease_is_seen_alive(tmp_path, folder, expected):
    store = wlfix.import_wl("wl_store")
    (tmp_path / "-repo").mkdir()
    (tmp_path / folder).mkdir(exist_ok=True)
    (tmp_path / folder / "7bd53fb0-e819.jsonl").write_text("{}", encoding="utf-8")
    worklist = tmp_path / "worklist.md"
    verdict, why = store.session_liveness(worklist, "7bd53fb0", [str(tmp_path / "-repo")])
    assert (verdict == "live") == (expected == "live"), why


def _session_row(tmp_path, **over):
    """The harness row of a session whose process is this test's own."""
    start = (
        pathlib.Path("/proc/self/stat").read_text(encoding="utf-8").rpartition(")")[2].split()[19]
    )
    row = {
        "sessionId": PEER + "-1111-2222-3333-444455556666",
        "pid": os.getpid(),
        "procStart": start,
    }
    (tmp_path / "1.json").write_text(json.dumps(row | over), encoding="utf-8")
    return wlfix.import_wl("wl_store").session_process_runs(PEER, tmp_path)


def test_sp1_a_quiet_session_whose_process_runs_is_there(tmp_path):
    """2026-12-28: 75 reports of a session that had written nothing for 40 min blocked another session's stop."""
    assert _session_row(tmp_path) is True


@pytest.mark.parametrize(
    "over",
    [{"procStart": "1"}, {"pid": 2**22 + 7}, {"sessionId": "ffffffff-1"}, {"pid": None}],
    ids=["reused-pid", "ended", "another-session", "broken-row"],
)
def test_sp2_control_any_other_row_says_nothing(tmp_path, over):
    assert _session_row(tmp_path, **over) is False


def test_sp3_control_no_directory_and_no_json_say_nothing(tmp_path):
    runs = wlfix.import_wl("wl_store").session_process_runs
    assert runs(PEER, tmp_path / "absent") is False
    (tmp_path / "x.json").write_text("{", encoding="utf-8")
    assert runs(PEER, tmp_path) is False


def test_sp4_the_report_scope_asks_for_the_process_too(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    monkeypatch.setenv("WORKLIST_PROJECTS_DIR", str(tmp_path / "none"))
    sessions = tmp_path / "sessions"
    sessions.mkdir()
    monkeypatch.setenv("WORKLIST_SESSIONS_DIR", str(sessions))
    live = wlfix.import_wl("wl_report")._peer_live(str(tmp_path))
    assert live(PEER) is False
    _session_row(sessions)
    assert live(PEER) is True
