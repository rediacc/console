"""Per-box status notes (operator ruling 2026-12-08): the `note` rows of agent/ledgers/plan-box-progress.jsonl, the `--box-note` verb that writes them, `wl_planbox.note_wait` that decides whether a note holds its box, `--plan-boxes` that prints the newest note under each open box, and the `--box-note-import` importer of runner evidence files.

THE FIXTURE `box_note_fixtures/evidence-prod-20261208.txt` is a copy of the production runner's evidence file of round 1121-1-20261208T1155Z (45 TICK lines), with the secret-store ids, key fingerprints, user ids and export digests redacted; the TICK lines and their reason lines are byte for byte.

THE CONTROLS. A done or unknown sig, an unknown state, an empty reason, a malformed structured unblocker and a bad stamp each exit 2 and write nothing; a note whose unblocker has not moved holds (`waiting`), and the same note after its unblocker moved, or with a past `retry_after`, releases (`moved`).
"""

from __future__ import annotations

import datetime
import json
import pathlib
from typing import Any

import pytest

from rediacc_hooks.tests import wlfix

P = wlfix.import_wl("wl_planbox")
FIXTURE = (
    pathlib.Path(__file__).resolve().parent / "box_note_fixtures" / "evidence-prod-20261208.txt"
)
REL = "agent/plans/PLAN-fx.md"
PLAN_TEXT = """# PLAN: fx

Status: approved

## Tasks

- [ ] F1 the open box of the fixture plan
- [x] F2 the ticked box of the fixture plan
    (ticked) 2026-01-01 by x: commit:abc
"""
OPEN_SIG, DONE_SIG = "fd66592c", "074be283"
NOW = datetime.datetime(2026, 12, 8, 13, 0, tzinfo=datetime.UTC)
AT = "2026-12-08T12:00:00Z"


def _plant(root):
    plan = pathlib.Path(root) / REL
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(PLAN_TEXT, encoding="utf-8")
    return plan


def _ledger(root):
    return pathlib.Path(root) / "agent" / "ledgers" / "plan-box-progress.jsonl"


def _rows(root):
    path = _ledger(root)
    if not path.exists():
        return []
    return [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if x.strip()]


def _note(**kw):
    row = {
        "kind": "note",
        "plan": REL,
        "sig": OPEN_SIG,
        "state": "blocked",
        "reason": "r",
        "at": AT,
    }
    row.update(kw)
    return row


# ---- the verb -----------------------------------------------------------------------


def test_box_note_appends_a_validated_row_every_time(wl):
    _plant(wl.proj)
    args = (
        "--box-note",
        wlfix.ME,
        REL,
        OPEN_SIG,
        "blocked",
        "--reason",
        "after B6, the bench rehearsal is open",
        "--unblocker",
        "item:1a6fbbbf",
        "--next",
        "run P1 once B6 ticks",
        "--evidence",
        "log /tmp/x.log rc=1",
        "--retry-after",
        "2026-12-09T00:00Z",
    )
    got = wl.cli(*args)
    assert got.rc == 0, got.err
    assert "note appended to agent/ledgers/plan-box-progress.jsonl" in got.out
    rows = _rows(wl.proj)
    assert len(rows) == 1
    row = rows[0]
    assert row["kind"] == "note"
    assert (row["plan"], row["sig"], row["state"]) == (REL, OPEN_SIG, "blocked")
    assert row["reason"] == "after B6, the bench rehearsal is open"
    assert row["unblocker"] == "item:1a6fbbbf"
    assert row["next"] == "run P1 once B6 ticks"
    assert row["evidence"] == "log /tmp/x.log rc=1"
    assert row["retry_after"] == "2026-12-09T00:00Z"
    assert row["by"] == wlfix.ME[:8]
    assert P._epoch(row["at"]) is not None
    # A second sighting of the same status is a new row with a new `at`, never deduplicated.
    assert wl.cli(*args).rc == 0
    assert len(_rows(wl.proj)) == 2


def test_box_note_dry_run_writes_nothing(wl):
    _plant(wl.proj)
    got = wl.cli("--box-note", wlfix.ME, REL, OPEN_SIG, "partial", "--reason", "half", "--dry-run")
    assert got.rc == 0, got.err
    assert "would append" in got.out
    assert not _ledger(wl.proj).exists()


@pytest.mark.parametrize(
    "args",
    [
        (DONE_SIG, "blocked", "--reason", "x"),
        ("fd66592d", "blocked", "--reason", "x"),
        (OPEN_SIG, "maybe", "--reason", "x"),
        (OPEN_SIG, "blocked"),
        (OPEN_SIG, "blocked", "--reason", "   "),
        (OPEN_SIG, "blocked", "--reason", "x", "--unblocker", "box:nope"),
        (OPEN_SIG, "blocked", "--reason", "x", "--unblocker", "time:soon"),
        (OPEN_SIG, "blocked", "--reason", "x", "--unblocker", "item:zz"),
        (OPEN_SIG, "blocked", "--reason", "x", "--retry-after", "tomorrow"),
        (OPEN_SIG, "blocked", "--reason", "x", "--colour", "red"),
    ],
)
def test_box_note_refuses_and_writes_nothing(wl, args):
    _plant(wl.proj)
    got = wl.cli("--box-note", wlfix.ME, REL, *args)
    assert got.rc == 2, (got.out, got.err)
    assert not _ledger(wl.proj).exists()


# ---- what a note holds -----------------------------------------------------------


def _wait(root, note, **kw):
    kw.setdefault("lease_tip", lambda _id: None)
    return P.note_wait(root, note, now=NOW, **kw)[0]


def test_item_unblocker_holds_until_the_item_moves(tmp_path):
    _plant(tmp_path)
    note = _note(unblocker="item:abcd1234")
    still = [{"id": "abcd1234", "state": " ", "upd": "2026-12-08T11:00:00Z"}]
    assert _wait(tmp_path, note, items=still, rows=[]) == "waiting"
    updated = [{"id": "abcd1234", "state": " ", "upd": "2026-12-08T12:30:00Z"}]
    assert _wait(tmp_path, note, items=updated, rows=[]) == "moved"
    closed = [{"id": "abcd1234", "state": "x", "upd": "2026-12-08T11:00:00Z"}]
    assert _wait(tmp_path, note, items=closed, rows=[]) == "moved"
    assert _wait(tmp_path, note, items=[], rows=[]) == "moved"


def test_lease_unblocker_holds_until_the_lease_commits_or_goes(tmp_path):
    _plant(tmp_path)
    note = _note(unblocker="lease:d778be9d-1104")
    at = datetime.datetime(2026, 12, 8, 12, 0, tzinfo=datetime.UTC).timestamp()
    assert _wait(tmp_path, note, rows=[], lease_tip=lambda _id: at - 60) == "waiting"
    assert _wait(tmp_path, note, rows=[], lease_tip=lambda _id: at + 60) == "moved"
    assert _wait(tmp_path, note, rows=[], lease_tip=lambda _id: None) == "moved"


def test_box_unblocker_holds_until_the_box_moves(tmp_path):
    _plant(tmp_path)
    note = _note(sig="0123abcd", unblocker="box:PLAN-fx.md#%s" % OPEN_SIG)
    assert _wait(tmp_path, note, rows=[]) == "waiting"
    newer = [{"kind": "progress", "plan": REL, "sig": OPEN_SIG, "at": "2026-12-08T12:10:00Z"}]
    assert _wait(tmp_path, note, rows=newer) == "moved"
    older = [{"kind": "progress", "plan": REL, "sig": OPEN_SIG, "at": "2026-12-08T11:10:00Z"}]
    assert _wait(tmp_path, note, rows=older) == "waiting"
    ticked = _note(sig="0123abcd", unblocker="box:PLAN-fx.md#%s" % DONE_SIG)
    assert _wait(tmp_path, ticked, rows=[]) == "moved"


def test_time_and_retry_after(tmp_path):
    _plant(tmp_path)
    assert _wait(tmp_path, _note(unblocker="time:2026-12-08T14:00Z"), rows=[]) == "waiting"
    assert _wait(tmp_path, _note(unblocker="time:2026-12-08T12:30Z"), rows=[]) == "moved"
    at = datetime.datetime(2026, 12, 8, 12, 0, tzinfo=datetime.UTC).timestamp()
    unmoved = {"lease_tip": lambda _id: at - 60, "rows": []}
    past = _note(unblocker="lease:x-1", retry_after="2026-12-08T12:59Z")
    assert _wait(tmp_path, past, **unmoved) == "moved"
    ahead = _note(unblocker="push", retry_after="2026-12-08T18:00Z")
    assert _wait(tmp_path, ahead, rows=[]) == "waiting"


@pytest.mark.parametrize("unblocker", ["", "push", "operator", "after B6 ticks"])
def test_unwatchable_unblockers_hold_nothing(tmp_path, unblocker):
    _plant(tmp_path)
    assert _wait(tmp_path, _note(unblocker=unblocker), rows=[]) == "free"


def test_done_pending_tick_holds_nothing(tmp_path):
    _plant(tmp_path)
    note = _note(state="done-pending-tick", unblocker="item:abcd1234")
    items = [{"id": "abcd1234", "state": " ", "upd": "2026-12-08T11:00:00Z"}]
    assert _wait(tmp_path, note, items=items, rows=[]) == "free"


# ---- --plan-boxes shows the newest note ------------------------------------------


def test_plan_boxes_prints_the_newest_note_under_its_box(wl):
    _plant(wl.proj)
    assert wl.cli("--box-note", wlfix.ME, REL, OPEN_SIG, "blocked", "--reason", "first").rc == 0
    got = wl.cli(
        "--box-note",
        wlfix.ME,
        REL,
        OPEN_SIG,
        "partial",
        "--reason",
        "second",
        "--unblocker",
        "push",
    )
    assert got.rc == 0, got.err
    listing = wl.cli("--plan-boxes", "PLAN-fx.md")
    assert listing.rc == 0, listing.err
    lines = listing.out.splitlines()
    at = lines.index("Plan-Box: PLAN-fx.md#%s clauses=all" % OPEN_SIG)
    assert lines[at + 1].startswith("  note ")
    assert "partial: second" in lines[at + 1]
    assert "[unblocker push, free]" in lines[at + 1]
    assert "first" not in listing.out


def test_plan_boxes_control_no_note_no_line(wl):
    _plant(wl.proj)
    listing = wl.cli("--plan-boxes", "PLAN-fx.md")
    assert listing.rc == 0, listing.err
    assert "note " not in listing.out


# ---- the importer ------------------------------------------------------------------


def test_importer_parses_the_production_evidence_fixture():
    rows = P.parse_evidence_notes(FIXTURE.read_text(encoding="utf-8"))
    assert len(rows) == 45
    states: dict[Any, Any] = {}
    for r in rows:
        states[r["state"]] = states.get(r["state"], 0) + 1
    assert states == {"done-pending-tick": 8, "partial": 6, "not-run": 8, "blocked": 23}
    by = {(r["plan"], r["sig"]): r for r in rows}
    wave3 = by[("PLAN-d1-eu-jurisdiction.md", "c51463d2")]
    assert wave3["state"] == "not-run"
    assert "after B6" in wave3["reason"]
    assert wave3["unblocker"] == "owed:live"
    assert (
        "terraform: command not found"
        in by[("PLAN-cluster-live-proofs.md", "f71f5c81")]["evidence"]
    )
    assert by[("PLAN-retire-nightlies-and-mentions.md", "32f84c31")]["unblocker"] == "push"
    assert by[("PLAN-ai-security-fixes-mobile.md", "84801001")]["unblocker"] == "operator"
    health = by[("PLAN-account-api-health.md", "87b2a45d")]
    assert health["state"] == "done-pending-tick"
    assert health["next"].startswith(
        "worklist.py --plan-tick d778be9d agent/plans/PLAN-account-api-health.md"
    )
    assert "account_api_smoke" in health["evidence"]
    assert all(len(r["reason"]) <= P.NOTE_TEXT_MAX for r in rows)


def test_importer_writes_open_boxes_and_names_the_rest(tmp_path, monkeypatch):
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    _plant(tmp_path)
    text = (
        "TICK PLAN-fx.md#%s blocked commits=- landed=- owed=post-push\n"
        "  not run: needs the pushed head\n"
        "TICK PLAN-fx.md#%s untouched commits=- landed=- owed=live\n"
        "  not run: already ticked\n"
    ) % (OPEN_SIG, DONE_SIG)
    rows, skipped = P.import_notes(tmp_path, text, "deadbeef", write=False)
    assert [(r["sig"], r["state"], r["unblocker"]) for r in rows] == [(OPEN_SIG, "blocked", "push")]
    assert [s[1] for s in skipped] == ["PLAN-fx.md#%s" % DONE_SIG]
    assert not _ledger(tmp_path).exists()
    rows, _ = P.import_notes(tmp_path, text, "deadbeef")
    assert [r["reason"] for r in _rows(tmp_path)] == ["needs the pushed head"]


def test_importer_cli_on_the_fixture_dry_run(wl):
    _plant(wl.proj)
    got = wl.cli("--box-note-import", wlfix.ME, str(FIXTURE), "--dry-run")
    assert got.rc == 0, got.err
    assert "would append 0 note row(s)" in got.out
    assert "skipped 45 TICK line(s)" in got.out
    assert not _ledger(wl.proj).exists()
