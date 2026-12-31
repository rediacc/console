"""The /r-writers round record (agent/plans/PLAN-writers-now-cadence.md WN1).

The verb is driven through the real CLI against a `wlfix` sandbox and the ledger is read back from the sandbox's project root; the reader is driven directly. Every positive case has a control that differs by one planted fact.
"""

from __future__ import annotations

import datetime
import importlib.util
import json
import os
import pathlib
import re
import subprocess

import pytest

from rediacc_hooks.tests import wlfix

WN = wlfix.import_wl("wl_writersnow")

NOW = datetime.datetime(2026, 11, 23, 18, 0, 0, tzinfo=datetime.UTC)


def ledger_rows(wl):
    path = wl.proj / WN.LEDGER_REL
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def test_start_appends_a_row_and_a_second_start_within_the_hour_appends_its_own(wl):
    survey = str(wl.base / "1121-1-20261123T1800Z.md")
    first = wl.cli("--writers-now-start", wlfix.ME, survey)
    assert first.rc == 0, first.err
    second = wl.cli("--writers-now-start", wlfix.ME, survey)
    assert second.rc == 0, second.err
    rows = ledger_rows(wl)
    assert len(rows) == 2
    assert rows[0]["round"] != rows[1]["round"]
    for row, got in zip(rows, (first, second), strict=True):
        assert row["session"] == wlfix.ME
        assert row["survey"] == survey
        assert WN.C.parse_stamp(row["at"]) is not None
        assert "round %s started" % row["round"] in got.out


def test_a_single_start_appends_exactly_one_row(wl):
    """Control of the test above: one start gives one row, so two rows there come from the second start."""
    survey = str(wl.base / "1121-1-20261123T1800Z.md")
    first = wl.cli("--writers-now-start", wlfix.ME, survey)
    assert first.rc == 0, first.err
    assert len(ledger_rows(wl)) == 1


def test_a_short_write_still_leaves_whole_terminated_lines(tmp_path, monkeypatch):
    """A write that stops after 7 bytes is continued, so the next append does not join onto a torn line (review 1f2320c0.1)."""
    real_write = WN.os.write

    def short(fd, data):
        return real_write(fd, bytes(data)[:7])

    monkeypatch.setattr(WN.os, "write", short)
    WN.append_round(tmp_path, "aaaa1111", "/tmp/s1.md", NOW)
    WN.append_round(tmp_path, "bbbb2222", "/tmp/s2.md", NOW + datetime.timedelta(minutes=5))
    text = (tmp_path / WN.LEDGER_REL).read_text(encoding="utf-8")
    assert text.endswith("\n")
    assert [WN.json.loads(line)["session"] for line in text.splitlines()] == [
        "aaaa1111",
        "bbbb2222",
    ]


def test_a_full_write_is_one_call_per_row(tmp_path, monkeypatch):
    """Control: with no short write, each row is written by exactly one os.write."""
    calls = []
    real_write = WN.os.write

    def counting(fd, data):
        calls.append(len(data))
        return real_write(fd, data)

    monkeypatch.setattr(WN.os, "write", counting)
    WN.append_round(tmp_path, "aaaa1111", "/tmp/s1.md", NOW)
    assert len(calls) == 1


def test_start_refuses_a_missing_survey_and_writes_nothing(wl):
    got = wl.cli("--writers-now-start", wlfix.ME)
    assert got.rc == 2
    assert "usage: --writers-now-start" in got.err
    assert not (wl.proj / WN.LEDGER_REL).exists()


def test_start_refuses_a_foreign_identity_and_writes_nothing(wl):
    got = wl.cli("--writers-now-start", "cafe1234", str(wl.base / "s.md"))
    assert got.rc != 0
    assert "identity mismatch" in got.out + got.err
    assert not (wl.proj / WN.LEDGER_REL).exists()


def test_read_rounds_skips_a_torn_line_and_reads_an_absent_ledger_as_none(tmp_path):
    assert WN.read_rounds(tmp_path) == []
    WN.append_round(tmp_path, "aaaa1111", "/tmp/s1.md", NOW)
    with (tmp_path / WN.LEDGER_REL).open("a", encoding="utf-8") as fh:
        fh.write('{"round": "torn"\n')
    WN.append_round(tmp_path, "bbbb2222", "/tmp/s2.md", NOW + datetime.timedelta(minutes=5))
    rows = WN.read_rounds(tmp_path)
    assert [r["session"] for r in rows] == ["aaaa1111", "bbbb2222"]


def test_last_round_is_this_sessions_newest_and_ignores_a_peer(tmp_path):
    WN.append_round(tmp_path, "aaaa1111", "/tmp/old.md", NOW - datetime.timedelta(hours=2))
    WN.append_round(tmp_path, "aaaa1111", "/tmp/new.md", NOW - datetime.timedelta(minutes=10))
    WN.append_round(tmp_path, "bbbb2222", "/tmp/peer.md", NOW)
    rows = WN.read_rounds(tmp_path)
    assert WN.last_round(rows, "aaaa1111-full-session-id")["survey"] == "/tmp/new.md"
    assert WN.last_round(rows, "cccc3333") is None


# ---- WN3: the self-review seeds ------------------------------------------------

RV = wlfix.import_wl("wl_review")
ME8 = "aaaa1111"
SINCE = NOW - datetime.timedelta(hours=1)
IN_WINDOW = "2026-11-23T17:30:00Z"
BEFORE = "2026-11-23T15:00:00Z"
REPO = pathlib.Path(__file__).resolve().parents[3]
SKILL = REPO / ".claude" / "commands" / "r-writers.md"
BRIEF = REPO / "docs" / "agent-reference" / "writer-brief.md"
OUTSIDE_OWNS = "- scripts/foo.ts needs the same guard; it is outside my Owns, so the lead edits it"


def item(iid, state, text, first=BEFORE, upd=BEFORE, owner=ME8):
    return {"id": iid, "state": state, "owner": owner, "text": text, "first": first, "upd": upd}


def review(at, resolution="open"):
    finding = RV.Finding(
        id="F1",
        severity="medium",
        file=".claude/hooks/stop/wl_x.py",
        line=12,
        anchor="x = 1",
        claim="the branch drops the error",
        resolution=resolution,
    )
    return (pathlib.Path("r.md"), RV.Review(sha="ab" * 20, reviewed_at=at, findings=[finding]))


def report(body, session=ME8, at=IN_WINDOW):
    entry = {"id": "c739e4aa739", "agent": "writer", "session": session, "at": at}
    return (entry, body)


def fixture_world():
    items = [
        item("b2b2b2b2", "x", "(aaaa1111) the blocker, now done"),
        item("a1a1a1a1", " ", "(aaaa1111) rerun the drill BLOCKED_BY:#b2b2b2b2"),
    ]
    reports = [report("## Report\nAll boxes done.\n" + OUTSIDE_OWNS + "\nclose: nothing\n")]
    return items, [review(IN_WINDOW)], reports


def test_the_fixture_session_produces_exactly_the_three_seeds() -> None:
    items, reviews, reports = fixture_world()
    seeds = WN.collect_seeds(items, reviews, reports, ME8, SINCE)
    assert [s["kind"] for s in seeds] == ["report", "unblocked", "review"], seeds
    assert "outside my Owns" in seeds[0]["text"]
    assert seeds[1]["ref"] == "#a1a1a1a1"
    assert "#b2b2b2b2 closed" in seeds[1]["text"]
    assert seeds[2]["ref"] == "abababab F1"


def test_controls_each_one_fact_changed_drops_its_seed() -> None:
    items, _reviews, _reports = fixture_world()
    # The blocker still open: the blocked item is waiting, not unblocked, and too old to be new.
    assert WN.item_seeds([dict(items[0], state=" "), items[1]], ME8, SINCE) == []
    # A peer's item with a closed blocker is the peer's to pick up.
    assert WN.item_seeds([items[0], dict(items[1], owner="bbbb2222")], ME8, SINCE) == []
    # A finding already resolved, and a review written before the window.
    assert WN.review_seeds([review(IN_WINDOW, "fixed | abc1234 | x")], SINCE) == []
    assert WN.review_seeds([review(BEFORE)], SINCE) == []
    # A peer's report, a report before the window, and a TICK line owing nothing.
    assert WN.report_seeds([report(OUTSIDE_OWNS, session="bbbb2222")], ME8, SINCE) == []
    assert WN.report_seeds([report(OUTSIDE_OWNS, at=BEFORE)], ME8, SINCE) == []
    tick = "TICK PLAN-x.md#0b762e5b done commits=abc landed=all owed=-"
    assert WN.report_seeds([report(tick)], ME8, SINCE) == []
    owing = "TICK PLAN-x.md#0b762e5b partial commits=abc landed=C1 owed=C2:live"
    assert len(WN.report_seeds([report(owing)], ME8, SINCE)) == 1


def test_an_open_item_added_in_the_window_is_a_seed_and_a_held_one_is_not() -> None:
    fresh = item("c3c3c3c3", " ", "(aaaa1111) follow-up defect", first=IN_WINDOW, upd=IN_WINDOW)
    held = dict(fresh, id="d4d4d4d4", state=">")
    got = WN.item_seeds([fresh, held], ME8, SINCE)
    assert [s["ref"] for s in got] == ["#c3c3c3c3"]


def test_one_source_past_the_cap_counts_the_rest_and_leaves_the_others_whole() -> None:
    items, reviews, _reports = fixture_world()
    lines = "\n".join("%d. edited f%d.py, outside my Owns" % (i, i) for i in range(WN.KIND_MAX + 5))
    chatty = [report(lines, at=IN_WINDOW) for _ in range(2)]
    for n, (entry, _body) in enumerate(chatty):
        entry["id"] = "rep%d" % n
    seeds = WN.collect_seeds(items, reviews, chatty, ME8, SINCE)
    kinds = [s["kind"] for s in seeds]
    # Two reports at REPORT_LINES_MAX lines each stay under the cap: no `more` seed.
    assert kinds.count("report") == 2 * WN.REPORT_LINES_MAX
    assert "more" not in kinds
    many = [report("outside my Owns", at=IN_WINDOW) for _ in range(WN.KIND_MAX + 3)]
    seeds = WN.collect_seeds(items, reviews, many, ME8, SINCE)
    kinds = [s["kind"] for s in seeds]
    assert kinds.count("report") == WN.KIND_MAX
    more = [s for s in seeds if s["kind"] == "more"]
    assert len(more) == 1
    assert more[0]["text"].startswith("3 more report seed(s)")
    assert kinds[-2:] == ["unblocked", "review"]


def test_an_unreadable_report_body_is_its_own_seed_not_an_empty_report() -> None:
    entry = dict(report("")[0], read_error="FileNotFoundError: gone")
    got = WN.report_seeds([(entry, None)], ME8, SINCE)
    assert len(got) == 1
    assert "body unreadable (FileNotFoundError: gone)" in got[0]["text"]


def test_start_round_writes_the_seeds_beside_the_survey_and_counts_them(tmp_path) -> None:
    items, reviews, reports = fixture_world()
    survey = tmp_path / "wn" / "1121-1-20261123T1800Z.md"
    seen = []

    def reports_since(since):
        seen.append(since)
        return reports

    row, text = WN.start_round(tmp_path, ME8, str(survey), NOW, items, reviews, reports_since)
    seeds_file = tmp_path / "wn" / "1121-1-20261123T1800Z-seeds.md"
    assert row["seeds"] == str(seeds_file)
    assert row["seed_count"] == 3
    assert seeds_file.read_text(encoding="utf-8") == text
    assert "round %s" % row["round"] in text
    assert text.count("\n- [S") == 3
    # No earlier round: the window reaches LOOKBACK_H hours back.
    assert seen == [NOW - datetime.timedelta(hours=WN.LOOKBACK_H)]
    # The second round's window starts at the first round.
    later = NOW + datetime.timedelta(minutes=20)
    WN.start_round(tmp_path, ME8, str(survey), later, items, reviews, reports_since)
    assert seen[-1] == NOW
    assert WN.read_rounds(tmp_path)[0]["round"] == row["round"]


def test_the_cli_prints_the_seeds_path(wl) -> None:
    survey = wl.base / "1121-1-20261123T1800Z.md"
    got = wl.cli("--writers-now-start", wlfix.ME, str(survey))
    assert got.rc == 0, got.err
    seeds_file = wl.base / "1121-1-20261123T1800Z-seeds.md"
    assert seeds_file.is_file()
    assert "seeds: 0 in %s" % seeds_file in got.out
    assert ledger_rows(wl)[0]["seeds"] == str(seeds_file)


def test_the_skill_runs_the_compiler_and_judges_only_the_unsure_rows() -> None:
    text = SKILL.read_text(encoding="utf-8")
    assert "--writers-now-survey <me> <survey path>" in text
    assert "Bash(.claude/hooks/stop/worklist.py --writers-now-survey:*)" in text
    assert "Bash(.claude/hooks/stop/worklist.py --survey-judge:*)" in text
    assert "<branch>-<UTC stamp>-seeds.md" in text
    assert "<branch>-<UTC stamp>-unsure.jsonl" in text
    assert "`## Seeds`" in text
    assert "UNSURE rows are the only boxes a model reads" in text
    assert "Judge before the final write" in text
    # The group cell the Stop hook reads: the nine-group token first.
    assert "`CODE (HELD)`" in text
    # No step orders a survey agent to sort the whole queue any more.
    assert "sorts every open box of the round and writes" not in text


def test_the_command_stays_short_and_sends_the_lead_to_the_brief() -> None:
    """The command is pasted whole at every call and after every compaction, so its size is a cost (operator order 2026-12-23: 13,600 words before the cut)."""
    text = SKILL.read_text(encoding="utf-8")
    assert len(text.split()) <= 2500
    assert "docs/agent-reference/writer-brief.md" in text
    assert "docs/agent-reference/live-runs.md" in text


def test_the_report_contract_names_floor_red_first_and_the_resumed_chain() -> None:
    text = BRIEF.read_text(encoding="utf-8")
    # The accept runs in addition to the floor, never instead of it.
    assert "runs that one instead" not in text
    assert "runs in addition to it, never instead of it" in text
    assert "1 or 2 boxes per brief" in text
    assert "anywhere in the report" in text
    # The report lines a done box needs, and what a report without them is.
    for line in (
        "FLOOR verify-changed rc=<n>",
        "RED-FIRST <test> rc=<n> at <sha>",
        "GREEN rc=0 at <sha>",
        "RED-FIRST none -- <why>",
        "CONTEXT <tokens>",
        "NEXT-OK yes|no",
        "HANDOVER",
    ):
        assert line in text, line
    assert "never tick it in full" in text
    # The partial rule itself, and who enforces it.
    assert "lacks a `FLOOR verify-changed rc=0` line" in text
    assert "`wl_planbox.parse_tick` reads the row as `partial`" in text
    # One writer resumed down the chain, capped, with a handover.
    assert "becomes a chain of writers" not in text
    assert "one writer resumed down the chain" in text
    assert "4 boxes or about 120k context" in text
    # Follow-ups go to the author by SendMessage while it is alive and under the cap.
    assert "to its author by `SendMessage`" in text


PB = wlfix.import_wl("wl_planbox")

_SAMPLE_TICK = "TICK PLAN-x.md#0123abcd done commits=abc1234 landed=all owed=-\n  close: nothing\n"
_SAMPLE_EVIDENCE = "FLOOR verify-changed rc=0\nRED-FIRST test_a rc=1 at abc1234\nGREEN rc=0 at def5678\nCONTEXT 80k\nNEXT-OK yes\n"


def test_a_sample_report_without_floor_is_classed_partial_and_with_it_done() -> None:
    """The report grammar of writer-brief.md, parsed: a done TICK without FLOOR is partial, the same report with the evidence lines stays done."""
    no_floor = _SAMPLE_EVIDENCE.replace("FLOOR verify-changed rc=0\n", "") + _SAMPLE_TICK
    assert [r.state for r in PB.parse_tick(no_floor)] == ["partial"]
    assert [r.state for r in PB.parse_tick(_SAMPLE_EVIDENCE + _SAMPLE_TICK)] == ["done"]
    assert PB.parse_floor(_SAMPLE_EVIDENCE)["context"] == 80000


def test_a_sample_report_without_red_first_is_classed_partial() -> None:
    no_red = "FLOOR verify-changed rc=0\nNEXT-OK yes\n" + _SAMPLE_TICK
    assert [r.state for r in PB.parse_tick(no_red)] == ["partial"]


# ---- WN2: the cadence check ----------------------------------------------------

PS = wlfix.import_wl("wl_prscope")
E = wlfix.import_wl("wl_effort")
DEV = PS.LoopState(kind=PS.LIVE, role=PS.DEVELOPMENT)


def rounds_at(tmp_path, *minutes_ago, session=ME8):
    """One round per age, each with its own survey written a minute after its start, so each round counts."""
    for m in minutes_ago:
        at = NOW - datetime.timedelta(minutes=m)
        survey = tmp_path / ("s-%s-%d.md" % (session, m))
        WN.append_round(tmp_path, session, str(survey), at)
        survey.write_text("survey %s %d\n" % (session, m), encoding="utf-8")
        stamp = (at + datetime.timedelta(minutes=1)).timestamp()
        WN.os.utime(survey, (stamp, stamp))
    return WN.read_rounds(tmp_path)


def test_due_fires_with_no_round_and_with_a_21_minute_old_round(tmp_path) -> None:
    fires, facts = WN.due([], ME8, NOW, 4, DEV)
    assert fires
    assert facts["last"] is None
    assert WN.WINDOW_MIN == 20
    fires, facts = WN.due(rounds_at(tmp_path, 21), ME8, NOW, 4, DEV)
    assert fires
    assert int(facts["age"]) == 21


def test_due_is_silent_inside_the_window_and_for_a_peer_round_it_still_fires(tmp_path) -> None:
    assert WN.due(rounds_at(tmp_path, 19), ME8, NOW, 4, DEV)[0] is False
    peer = tmp_path / "peer"
    assert WN.due(rounds_at(peer, 5, session="bbbb2222"), ME8, NOW, 4, DEV)[0] is True


def test_due_stands_down_in_the_landing_tree_its_babysit_phase_and_the_merge_phase() -> None:
    landing = PS.LoopState(kind=PS.LIVE, role=PS.LANDING)
    fires, facts = WN.due([], ME8, NOW, 4, landing)
    assert not fires
    assert facts["why"] == "the landing tree"
    # The babysit phase is the landing tree working its open PR (L-CI, L-FIX, L-REVIEW): the role decides.
    babysit = PS.LoopState(kind=PS.LIVE, role=PS.LANDING, pr=7, branch="1121-1")
    assert WN.due([], ME8, NOW, 4, babysit)[0] is False
    merged = PS.LoopState(kind=PS.MERGED, role=PS.DEVELOPMENT)
    fires, facts = WN.due([], ME8, NOW, 4, merged)
    assert not fires
    assert facts["why"] == "the merge phase"


def test_due_is_silent_with_an_empty_promoted_queue() -> None:
    assert WN.due([], ME8, NOW, 0, DEV)[0] is False
    # Control: one open box and the same world fires.
    assert WN.due([], ME8, NOW, 1, DEV)[0] is True


def test_the_restated_loop_names_match_wl_prscope() -> None:
    assert WN.LANDING_ROLE == PS.LANDING
    assert WN.MERGED_KIND == PS.MERGED


def test_the_effort_row_blocks_at_on_and_is_off_at_off() -> None:
    table, _problems = E.load()
    assert table["checks"]["writers-now-due"] == {"block": "on"}
    assert E.verdict("writers-now-due", "on") == E.BLOCK
    assert E.verdict("writers-now-due", "off") == E.OFF


def plant_promoted(wl, boxes="- [ ] B1 [writer] one open box\n"):
    plan = wl.proj / "agent" / "plans" / "PLAN-wn-fixture.md"
    plan.write_text(
        "# PLAN: wn fixture\nStatus: approved\n\n## Boxes\n\n" + boxes, encoding="utf-8"
    )
    queue = wl.proj / "agent" / "plans" / "QUEUE.md"
    text = queue.read_text(encoding="utf-8")
    queue.write_text(
        text.replace("## Promoted\n", "## Promoted\n\n1. agent/plans/PLAN-wn-fixture.md\n", 1),
        encoding="utf-8",
    )


def test_promoted_open_counts_the_fixture_queue(wl) -> None:
    plant_promoted(wl, "- [ ] B1 open\n- [x] B2 done\n- [ ] B3 open\n")
    assert WN.promoted_open(wl.proj) == 2


def test_stop_hook_blocks_at_on_with_no_round(wl) -> None:
    wl.say("All finished.")
    wl.brief_now()
    wl.hand_now()
    plant_promoted(wl)
    got = wl.run()
    assert got.decision == "block", got.out[:600]
    assert "WRITERS-NOW DUE" in got.out, got.out[:1200]
    assert "--writers-now-survey %s" % wlfix.ME in got.out


def test_stop_hook_control_a_round_ten_minutes_ago_is_silent(wl) -> None:
    wl.say("All finished.")
    wl.brief_now()
    wl.hand_now()
    plant_promoted(wl)
    # A survey still being written (no file yet, 10 minutes in) counts as in progress.
    survey = wl.base / "wn" / "in-progress.md"
    WN.append_round(wl.proj, wlfix.ME, str(survey), WN.C.utcnow() - datetime.timedelta(minutes=10))
    wl.check_quiet("WRITERS-NOW DUE", "a round inside the window")


def test_stop_hook_control_no_promoted_box_is_silent(wl) -> None:
    wl.say("All finished.")
    wl.brief_now()
    wl.hand_now()
    plant_promoted(wl, "- [x] B1 done\n")
    wl.check_quiet("WRITERS-NOW DUE", "every Promoted box ticked")


def test_overflow_is_counted_per_kind_when_a_group_mixes_unblocked_and_item_seeds(monkeypatch):
    mixed = [{"kind": "unblocked", "ref": "#u%d" % i, "text": "t"} for i in range(WN.KIND_MAX + 2)]
    mixed += [{"kind": "item", "ref": "#i%d" % i, "text": "t"} for i in range(3)]
    monkeypatch.setattr(WN, "item_seeds", lambda *_args: mixed)
    seeds = WN.collect_seeds([], [], [], ME8, SINCE)
    more = {s["ref"]: s["text"] for s in seeds if s["kind"] == "more"}
    assert more["unblocked"].startswith("2 more unblocked seed(s)")
    assert more["item"].startswith("3 more item seed(s)")
    # control: a group that fits under the cap says nothing
    monkeypatch.setattr(WN, "item_seeds", lambda *_args: mixed[:3])
    assert not [s for s in WN.collect_seeds([], [], [], ME8, SINCE) if s["kind"] == "more"]


def test_a_bare_owed_word_in_report_prose_is_not_a_seed() -> None:
    assert WN.report_seeds([report("Owed: none")], ME8, SINCE) == []
    assert len(WN.report_seeds([report("TICK x partial owed=C2:live")], ME8, SINCE)) == 1


def test_a_report_line_saying_nothing_fell_outside_owns_is_not_a_seed() -> None:
    for nil in (
        "- **Outside Owns:** nothing.",
        "Nothing was needed outside the Owns list. I put the tests in x.",
        "Outside my Owns: none",
    ):
        assert WN.report_seeds([report(nil)], ME8, SINCE) == [], nil
    # control: an edit outside the Owns is still a seed
    assert (
        len(WN.report_seeds([report("**Outside my Owns:** fixed a JSDoc in gen.js")], ME8, SINCE))
        == 1
    )


def test_a_heading_for_the_lead_carries_the_bullets_under_it() -> None:
    """The block under "Two defects for the lead" holds the defects, so the seed keeps it up to the next heading; a plain line keeps only itself, and the text stays within SEED_TEXT_MAX."""
    body = (
        "## Report\n### Two defects for the lead\n\n- the refill misses a cluster\n"
        "- the clock fires twice\n\nNext paragraph\n- not under the heading\n"
    )
    got = WN.report_seeds([report(body)], ME8, SINCE)
    assert len(got) == 1, got
    assert "the refill misses a cluster" in got[0]["text"], got
    assert "the clock fires twice" in got[0]["text"], got
    assert "Next paragraph" in got[0]["text"], got
    assert "not under the heading" in got[0]["text"], got
    colon = WN.report_seeds(
        [report("**Process notes for the lead:**\n1. one\n2. two\nprose")], ME8, SINCE
    )
    assert len(colon) == 1, colon
    assert "1. one" in colon[0]["text"], colon
    assert "2. two" in colon[0]["text"], colon
    assert "prose" in colon[0]["text"], colon
    plain = WN.report_seeds([report("Defect for the lead here\n- stray bullet")], ME8, SINCE)
    assert [s["text"] for s in plain] == ["Defect for the lead here"], plain
    long_body = "Notes for the lead:\n" + "\n".join("- " + "x" * 80 for _ in range(10))
    (long,) = WN.report_seeds([report(long_body)], ME8, SINCE)
    assert len(long["text"]) <= WN.SEED_TEXT_MAX, long


def test_a_wholly_bold_heading_without_a_colon_carries_its_block() -> None:
    body = "**Findings for the lead**\n\nThe refill misses a cluster.\n- the clock fires twice\n\n## Next\nafter\n"
    (got,) = WN.report_seeds([report(body)], ME8, SINCE)
    assert "The refill misses a cluster." in got["text"], got
    assert "the clock fires twice" in got["text"], got
    assert "after" not in got["text"], got
    # control: bold text that is not the whole line is no heading
    (mid,) = WN.report_seeds([report("**Note** for the lead here\n- stray")], ME8, SINCE)
    assert mid["text"] == "**Note** for the lead here", mid
    # control: the same words as __bold__ headings behave alike
    (und,) = WN.report_seeds([report("__Findings (for the lead)__\nbody line")], ME8, SINCE)
    assert "body line" in und["text"], und


def test_a_judge_answer_quoted_in_a_report_is_never_a_seed() -> None:
    answer = (
        '{"plan": "PLAN-x.md", "sig": "ab12cd34", "class": "CODE", "why": "owed=C2 for the lead"}'
    )
    assert WN.report_seeds([report(answer)], ME8, SINCE) == []
    # control: JSON missing one of the keys, or plain prose, still seeds
    assert (
        len(
            WN.report_seeds(
                [report('{"plan": "x", "sig": "y", "why": "for the lead"}')], ME8, SINCE
            )
        )
        == 1
    )
    assert len(WN.report_seeds([report("for the lead: class sig plan")], ME8, SINCE)) == 1


def test_a_bullet_that_is_a_seed_under_a_heading_keeps_its_own_seed() -> None:
    """c08df3b0.1: a bullet carrying `owed=` under a heading for the lead is its own seed, not text folded into the heading's and clipped; the plain bullets before it still ride the heading, every one of them (747c7fe6.4). A plain bullet after the seed bullet is no longer under the heading and, matching no seed pattern, is read as ordinary report text like any other unmatched line."""
    body = "### Notes for the lead\n- plain defect one\n- plain defect two\n- TICK x partial owed=C2:live\n- plain after\n"
    got = WN.report_seeds([report(body)], ME8, SINCE)
    texts = [s["text"] for s in got]
    assert texts == [
        "### Notes for the lead - plain defect one - plain defect two",
        "- TICK x partial owed=C2:live",
    ], got


def test_last_round_keeps_a_pre_compaction_row_of_the_same_session(monkeypatch, tmp_path) -> None:
    WN.append_round(tmp_path, "dddd4444", "/tmp/old.md", NOW)
    rows = WN.read_rounds(tmp_path)
    assert WN.last_round(rows, "eeee5555") is None
    monkeypatch.setattr(WN.C, "owned_by_me", lambda owner, _me: owner == "dddd4444")
    assert WN.last_round(rows, "eeee5555")["survey"] == "/tmp/old.md"


def test_an_unreadable_report_body_comes_back_as_none_with_the_error(monkeypatch, tmp_path) -> None:
    wl_report = wlfix.import_wl("wl_report")
    entry = {"session": ME8, "at": IN_WINDOW, "body": "gone.md", "id": "r1"}
    monkeypatch.setattr(wl_report, "store_root", lambda _start: tmp_path)
    monkeypatch.setattr(wl_report, "read_index", lambda _store: [entry])
    got = WN.gather_reports(tmp_path, ME8, SINCE)
    assert got[0][1] is None
    assert got[0][0]["read_error"].startswith("FileNotFoundError")
    (tmp_path / "gone.md").write_text("owed=C1:live\n", encoding="utf-8")  # control: readable
    assert WN.gather_reports(tmp_path, ME8, SINCE)[0][1] == "owed=C1:live\n"


# ---- a round counts only once its survey is real (operator report 2026-11-24, PR-TASK 79b7e92e) ----

SURVEY_TEXT = "# survey\n\n| box | group |\n|---|---|\n| B1 | CODE |\n"


def write_survey(path, text, at):
    """Write `text` to `path` with its mtime set to `at` (a datetime), the way a survey agent or a `cp` leaves it."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    stamp = at.timestamp()
    WN.os.utime(path, (stamp, stamp))
    return path


# Round ages derived from the tuned timings: inside the survey grace, and past the grace but inside the window.
INSIDE_GRACE = WN.SURVEY_GRACE_MIN - 5
PAST_GRACE = WN.SURVEY_GRACE_MIN + 2
FIRST_ROUND_AGO = WN.WINDOW_MIN + 15
assert INSIDE_GRACE > 0
assert PAST_GRACE < WN.WINDOW_MIN


def two_rounds(tmp_path, second_text, second_written, second_ago=INSIDE_GRACE):
    """A real round outside the window, then a round `second_ago` minutes ago whose survey holds `second_text` written `second_written` minutes ago (None: never written)."""
    first = tmp_path / "wn" / "r1.md"
    t1 = NOW - datetime.timedelta(minutes=FIRST_ROUND_AGO)
    WN.append_round(tmp_path, ME8, str(first), t1)
    write_survey(first, SURVEY_TEXT, t1 + datetime.timedelta(minutes=5))
    second = tmp_path / "wn" / "r2.md"
    t2 = NOW - datetime.timedelta(minutes=second_ago)
    WN.append_round(tmp_path, ME8, str(second), t2)
    if second_written is not None:
        write_survey(second, second_text, NOW - datetime.timedelta(minutes=second_written))
    return WN.read_rounds(tmp_path)


def test_a_copied_survey_does_not_count_and_the_message_says_copied(tmp_path) -> None:
    # cp before --writers-now-start: the same bytes, older than the round.
    rows = two_rounds(tmp_path, SURVEY_TEXT, second_written=INSIDE_GRACE + 1)
    fires, facts = WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)
    assert fires
    assert "written before the round started" in WN.due_fields(facts, ME8)["last"]


def test_a_survey_copied_after_the_start_still_does_not_count(tmp_path) -> None:
    # The same bytes written after the start: the digest catches it.
    rows = two_rounds(tmp_path, SURVEY_TEXT, second_written=INSIDE_GRACE - 5)
    fires, facts = WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)
    assert fires
    assert "same content as the previous round" in WN.due_fields(facts, ME8)["last"]


def test_control_a_real_survey_written_after_the_start_counts(tmp_path) -> None:
    rows = two_rounds(tmp_path, SURVEY_TEXT + "| B2 | LIVE |\n", second_written=INSIDE_GRACE - 5)
    assert WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)[0] is False


def test_a_missing_survey_counts_for_the_grace_then_stops(tmp_path) -> None:
    rows = two_rounds(tmp_path, "", second_written=None, second_ago=INSIDE_GRACE)
    assert WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)[0] is False
    later = tmp_path / "later"
    rows = two_rounds(later, "", second_written=None, second_ago=PAST_GRACE)
    fires, facts = WN.due(rows, ME8, NOW, 4, DEV, root=later)
    assert fires
    assert "survey never written" in WN.due_fields(facts, ME8)["last"]


def test_the_message_names_an_old_round_as_older_than_the_window(tmp_path) -> None:
    first = tmp_path / "wn" / "r1.md"
    t1 = NOW - datetime.timedelta(minutes=FIRST_ROUND_AGO)
    WN.append_round(tmp_path, ME8, str(first), t1)
    write_survey(first, SURVEY_TEXT, t1 + datetime.timedelta(minutes=5))
    fires, facts = WN.due(WN.read_rounds(tmp_path), ME8, NOW, 4, DEV, root=tmp_path)
    assert fires
    assert "older than %d min" % WN.WINDOW_MIN in WN.due_fields(facts, ME8)["last"]


def test_start_refuses_an_existing_survey_identical_to_the_previous_rounds(wl) -> None:
    first = wl.base / "wn" / "1121-1-20261124T0825Z.md"
    got = wl.cli("--writers-now-start", wlfix.ME, str(first))
    assert got.rc == 0, got.err
    first.write_text(SURVEY_TEXT, encoding="utf-8")
    copied = wl.base / "wn" / "1121-1-20261124T0930Z.md"
    copied.write_text(SURVEY_TEXT, encoding="utf-8")
    got = wl.cli("--writers-now-start", wlfix.ME, str(copied))
    assert got.rc != 0
    assert "a copied survey is not a round" in got.err
    assert "writers-now-due" in got.err
    assert len(ledger_rows(wl)) == 1
    assert not (wl.base / "wn" / "1121-1-20261124T0930Z-seeds.md").exists()
    # Control: a fresh path starts the round and records the previous survey's digest.
    fresh = wl.base / "wn" / "1121-1-20261124T0931Z.md"
    got = wl.cli("--writers-now-start", wlfix.ME, str(fresh))
    assert got.rc == 0, got.err
    rows = ledger_rows(wl)
    assert len(rows) == 2
    assert rows[1]["prev_survey_digest"] == WN.survey_digest(first)


# ---- R20261125.3 (agent/plans/PLAN-stop-hook-retro-20261125.md friction 3): a live survey counts past the timer.
SURVEY_NAME = "1121-1-20261124T2349Z.md"


def missing_round(tmp_path, minutes_ago, round_id="315bd55a"):
    """One round of this session whose survey file was never written, started `minutes_ago` before NOW."""
    survey = tmp_path / "wn" / SURVEY_NAME
    WN.append_round(
        tmp_path, ME8, str(survey), NOW - datetime.timedelta(minutes=minutes_ago), round_id
    )
    return WN.read_rounds(tmp_path)[-1]


def bound_live(prompts, items=(), live_ids=()):
    """`due`'s live callable, bound to one fixture world the way the Stop hook binds it to the event."""
    return lambda row: WN.survey_live(row, prompts, list(items), set(live_ids))


def test_a_round_past_the_grace_with_a_live_survey_agent_counts(tmp_path) -> None:
    row = missing_round(tmp_path, PAST_GRACE)
    prompts = {"a7795c6b": "Survey the Promoted plans and write /tmp/writers-now/%s" % SURVEY_NAME}
    live = WN.survey_live(row, prompts, [], set())
    assert live is True
    assert WN.judge_round(tmp_path, row, None, NOW, live) == ""
    assert WN.due([row], ME8, NOW, 4, DEV, root=tmp_path, live=bound_live(prompts))[0] is False


def test_the_same_round_with_no_live_agent_is_never_written(tmp_path) -> None:
    row = missing_round(tmp_path, PAST_GRACE)
    prompts = {"x1": "an unrelated writer brief"}
    live = WN.survey_live(row, prompts, [], set())
    assert live is False
    assert WN.judge_round(tmp_path, row, None, NOW, live) == WN.WHY_NEVER_WRITTEN
    fires, facts = WN.due([row], ME8, NOW, 4, DEV, root=tmp_path, live=bound_live(prompts))
    assert fires
    assert facts["not_counted"] == WN.WHY_NEVER_WRITTEN


def test_a_round_inside_the_grace_with_no_agent_still_counts_on_the_timer(tmp_path) -> None:
    row = missing_round(tmp_path, INSIDE_GRACE)
    assert WN.judge_round(tmp_path, row, None, NOW, False) == ""
    assert WN.due([row], ME8, NOW, 4, DEV, root=tmp_path, live=bound_live({}))[0] is False


def test_a_live_leased_item_naming_the_round_is_a_witness_and_a_dead_lease_is_not(tmp_path) -> None:
    row = missing_round(tmp_path, PAST_GRACE)
    held = {"id": "c0ffee01", "state": ">", "worker": "w-live", "text": "survey", "lease_note": ""}
    held["lease_note"] = "writers-now round 315bd55a survey"
    assert WN.survey_live(row, {}, [held], {"w-live"}) is True
    assert WN.survey_live(row, {}, [held], {"w-other"}) is False
    assert WN.survey_live(row, {}, [dict(held, state=" ")], {"w-live"}) is False


def test_a_written_copied_survey_is_still_a_copy_while_live(tmp_path) -> None:
    """Liveness answers only a MISSING survey: a file written before the start stays a copy."""
    row = missing_round(tmp_path, 20)
    path = tmp_path / "wn" / SURVEY_NAME
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("old\n", encoding="utf-8")
    stamp = (NOW - datetime.timedelta(minutes=30)).timestamp()
    WN.os.utime(path, (stamp, stamp))
    assert WN.judge_round(tmp_path, row, None, NOW, True) == WN.WHY_COPIED_OLD


def _stale_round(wl):
    wl.say("All finished.")
    wl.brief_now()
    wl.hand_now()
    plant_promoted(wl)
    survey = wl.base / "wn" / SURVEY_NAME
    WN.append_round(
        wl.proj, wlfix.ME, str(survey), WN.C.utcnow() - datetime.timedelta(minutes=PAST_GRACE)
    )


def test_stop_hook_a_live_task_naming_the_survey_keeps_a_round_past_the_grace_counting(wl) -> None:
    _stale_round(wl)
    wl.bg = json.dumps(
        [
            {
                "id": "sv1",
                "type": "shell",
                "status": "running",
                "description": "writers-now survey into %s" % SURVEY_NAME,
            }
        ]
    )
    wl.check_quiet("WRITERS-NOW DUE", "a live task is still writing the survey")


def test_stop_hook_control_an_unrelated_live_task_still_fires(wl) -> None:
    _stale_round(wl)
    wl.bg = json.dumps(
        [{"id": "sv1", "type": "shell", "status": "running", "description": "long CI watch"}]
    )
    got = wl.run()
    assert "WRITERS-NOW DUE" in got.out, got.out[:1200]
    assert WN.WHY_NEVER_WRITTEN in got.out, got.out[:1200]


def test_a_live_witness_stops_counting_after_the_liveness_cap(tmp_path) -> None:
    """Finding ec1021d6.2: a task naming the survey for the whole session must not silence the check without bound."""
    inside = missing_round(tmp_path, WN.SURVEY_LIVE_MAX_MIN - 5)
    assert WN.judge_round(tmp_path, inside, None, NOW, True) == ""
    past = missing_round(tmp_path, WN.SURVEY_LIVE_MAX_MIN + 5)
    assert WN.judge_round(tmp_path, past, None, NOW, True) == WN.WHY_NEVER_WRITTEN


def test_stop_hook_a_live_subagent_naming_the_survey_keeps_a_round_past_the_grace_counting(
    wl,
) -> None:
    """Finding ec1021d6.3: the agent-type branch (meta plus first prompt) through the Stop segment."""
    _stale_round(wl)
    wl.env["CLAUDE_CONFIG_DIR"] = str(wl.base / "claude")
    root = wl.base / "claude" / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(wl.proj))
    folder = root / wlfix.SID / "subagents"
    folder.mkdir(parents=True, exist_ok=True)
    tid = "a9999888877776666"
    (folder / ("agent-%s.meta.json" % tid)).write_text(
        json.dumps({"agentType": "Explore", "description": "survey", "spawnDepth": 1}),
        encoding="utf-8",
    )
    (folder / ("agent-%s.jsonl" % tid)).write_text(
        json.dumps(
            {"type": "user", "message": {"content": "Write the survey to /tmp/wn/%s" % SURVEY_NAME}}
        )
        + "\n",
        encoding="utf-8",
    )
    wl.bg = json.dumps(
        [{"id": tid, "type": "subagent", "status": "running", "description": "unrelated words"}]
    )
    wl.check_quiet("WRITERS-NOW DUE", "a live subagent is still writing the survey")


# ---- review findings of CL-W-HOOKS-STOP-4 -----------------------------------------------
# Each case names its finding. A positive case has a control that differs by one planted fact.

W = wlfix.import_wl("wl_worktrees")

# ---- wl_worktrees: hold owner tags (c9c88f05.1) -----------------------------------------


def test_a_short_lease_owner_agrees_with_its_own_full_tag_and_a_short_tag_agrees_with_no_one():
    assert W._tags_agree("abc", "abc12345")
    assert W._tags_agree("abc12345", "abc1")
    # Controls: the TAG stays at least TAG_MIN_CHARS long, an empty owner agrees with nothing, a stranger never agrees.
    assert not W._tags_agree("abc12345", "ab")
    assert not W._tags_agree("abc12345", "")
    assert not W._tags_agree("", "abc12345")
    assert not W._tags_agree("abc12345", "abd12345")
    # d798c543.1: a short owner (the lease record's own field) agrees only with tags it prefixes, never a stranger's.
    assert not W._tags_agree("abc", "abd12345")
    assert not W._tags_agree("a", "bcde1234")


def test_owner_problem_honours_a_short_owner_hold_and_still_refuses_a_peer():
    item = {"id": "ac6a4f6b", "owner": "abc12345"}
    assert W.owner_problem("abc12345", item, "abc") == ""
    assert "not the lease owner" in W.owner_problem("babe0000", item, "abc")


# ---- wl_writersnow: the survey witness (ec1021d6.4) -------------------------------------


def test_a_survey_witness_names_the_whole_file_not_the_tail_of_a_longer_one():
    row = {"survey": "/tmp/writers-now/1121-1-20261126T1723Z-r4.md", "round": "r"}
    mine = "write the survey to /tmp/writers-now/1121-1-20261126T1723Z-r4.md and return"
    longer = "write the survey to /tmp/writers-now/1121-1-20261126T1723Z-r4-b.md and return"
    tail = "write the survey to /tmp/writers-now/other-1121-1-20261126T1723Z-r4.md and return"
    assert WN.survey_live(row, {"t1": mine}, (), ())
    assert WN.survey_live(row, {"t1": "reads 1121-1-20261126T1723Z-r4.md."}, (), ())
    assert not WN.survey_live(row, {"t1": longer}, (), ())
    assert not WN.survey_live(row, {"t1": tail}, (), ())


# ---- wl_writersnow: the ticked count and an exhausted survey (7d036d68.1 and .2) ----------


def _cap(**over):
    cap = {
        "round": "r1",
        "read": True,
        "free": [],
        "live": 3,
        "floor": WN.CAPACITY_FLOOR,
        "ticked": 0,
        "age": WN.REFRESH_GAP_MIN + 1,
    }
    cap.update(over)
    return cap


OPEN = {"why": "", "open": 5}


def test_an_exhausted_survey_names_a_new_round_at_any_roster_size_once_it_is_old_enough():
    for live in (0, WN.CAPACITY_FLOOR, WN.CAPACITY_FLOOR + 8):
        kind, why = WN.assess(False, OPEN, _cap(live=live))
        assert kind == "due", live
        assert why == WN.WHY_EXHAUSTED % "r1"
    # Controls: a survey younger than the gap, and one that still holds a free cluster above the floor, stay silent.
    assert WN.assess(False, OPEN, _cap(live=20, age=WN.REFRESH_GAP_MIN - 1)) == ("", "")
    free = [{"id": "CL-A", "sigs": ["a" * 8], "head": "h"}]
    assert WN.assess(False, OPEN, _cap(live=20, free=free)) == ("", "")


def test_the_ticked_count_is_the_table_sigs_ticked_now_and_no_other_sig(tmp_path):
    survey = tmp_path / "s.md"
    survey.write_text(
        "| aaaaaaaa | A | CODE | none | n |\n| bbbbbbbb | B | CODE | none | n |\n"
        "## 4. CODE boxes clustered by shared files\n### Startable now\n"
        "- **CL-X (1)**: P A aaaaaaaa + B bbbbbbbb Files: f\n",
        encoding="utf-8",
    )
    rows = [
        {"round": "r1", "session": "deadbeef", "at": "2026-11-26T17:00:00Z", "survey": str(survey)}
    ]
    got = WN.capacity(rows, "deadbeef", tmp_path, [], 2, lambda: {"aaaaaaaa", "cccccccc"}, NOW)
    assert got["read"]
    assert got["ticked"] == 1
    got = WN.capacity(rows, "deadbeef", tmp_path, [], 2, lambda: {"cccccccc"}, NOW)
    assert got["ticked"] == 0


# ---- wl_writersnow: an unreadable Promoted plan (bd9a688e.1) ----------------------------


def test_promoted_open_raises_for_an_unreadable_plan_instead_of_adding_nothing(wl):
    plant_promoted(wl, "- [ ] B1 open\n")
    assert WN.promoted_open(wl.proj) == 1
    queue = wl.proj / "agent" / "plans" / "QUEUE.md"
    queue.write_text(
        queue.read_text(encoding="utf-8").replace(
            "## Promoted\n", "## Promoted\n\n2. agent/plans/PLAN-wn-gone.md\n", 1
        ),
        encoding="utf-8",
    )
    with pytest.raises(ValueError, match=r"PLAN-wn-gone\.md"):
        WN.promoted_open(wl.proj)


# ---- worklist.py: the landing-record twin and the wl_cli bind (1cd88702.4, abf92494.1, 5a1c6e01.1) ----

WLK = wlfix.import_wl("worklist")
WCLI = wlfix.import_wl("wl_cli")
WGIT = wlfix.import_wl("wl_git")


class _Policy:
    def __init__(self):
        self.calls = []

    def read_landing_record(self, tree):
        self.calls.append(tree)
        return {"path": tree, "branch": "1121-1"}, ""


def _landing_world(monkeypatch, tmp_path, policy):
    common = tmp_path / "common"
    common.mkdir(exist_ok=True)
    (common / WLK.LANDING_RECORD_NAME).write_text("{}", encoding="utf-8")
    monkeypatch.setattr(WLK, "_local_git_dirs", lambda _tree: (common / "wt", common))
    monkeypatch.setattr(WLK, "_local_commit_policy", policy)
    WLK._LANDING_READS.clear()
    for name in ("t1", "t2"):
        (tmp_path / name).mkdir(exist_ok=True)
        (tmp_path / name / ".git").write_text("gitdir: x\n", encoding="utf-8")
    return tmp_path / "t1", tmp_path / "t2"


def test_the_landing_read_is_cached_per_tree_and_record_version(monkeypatch, tmp_path):
    policy = _Policy()
    t1, t2 = _landing_world(monkeypatch, tmp_path, lambda: policy)
    assert WLK._local_read_landing_record(t1)[0]["branch"] == "1121-1"
    WLK._local_read_landing_record(t1)
    assert len(policy.calls) == 1, "the same tree and record are read once"
    WLK._local_read_landing_record(t2)
    assert len(policy.calls) == 2, "another tree over the same record is read again"
    WLK._LANDING_READS.clear()


def test_any_failure_loading_the_validator_is_a_problem_not_a_crash(monkeypatch, tmp_path):
    def broken():
        raise RuntimeError("boom")

    t1, _t2 = _landing_world(monkeypatch, tmp_path, broken)
    rec, why = WLK._local_read_landing_record(t1)
    assert rec is None
    assert "could not be loaded (RuntimeError: boom)" in why
    # Control: a loadable validator gives the record and no problem.
    _landing_world(monkeypatch, tmp_path, _Policy)
    rec, why = WLK._local_read_landing_record(t1)
    assert rec
    assert not why
    WLK._LANDING_READS.clear()


def _load_worklist_copy(monkeypatch, bind):
    monkeypatch.setattr(WCLI, "bind", bind)
    spec = importlib.util.spec_from_file_location("_wl_bind_copy", wlfix.HOOK)
    assert spec
    assert spec.loader
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def test_a_bind_that_fails_makes_wl_cli_a_broken_sibling_shim(monkeypatch):
    def bad(_host):
        raise KeyError("MISSING_GLOBAL")

    mod = _load_worklist_copy(monkeypatch, bad)
    assert mod._BROKEN["wl_cli"].startswith("bind: KeyError")
    with pytest.raises(RuntimeError, match="sibling module wl_cli is unusable"):
        _ = mod.CLI.anything
    # Control: a bind that succeeds leaves wl_cli whole.
    good = _load_worklist_copy(monkeypatch, lambda _host: None)
    assert "wl_cli" not in good._BROKEN


# ---- wl_cli: the tick's submodule probe (26dc7587.2) -------------------------------------


def test_the_commit_ref_probe_skips_a_submodule_that_is_not_checked_out(monkeypatch, tmp_path):
    root = tmp_path / "root"
    (root / "private" / "out").mkdir(parents=True)
    (root / "private" / "in" / ".git").mkdir(parents=True)
    (root / ".gitmodules").write_text(
        '[submodule "private/out"]\n\tpath = private/out\n\turl = x\n'
        '[submodule "private/in"]\n\tpath = private/in\n\turl = x\n',
        encoding="utf-8",
    )
    cwds = []

    def probe(*_args, cwd, **_kw):
        cwds.append(str(cwd))
        return 1, "", ""

    monkeypatch.setattr(WGIT, "run_git", probe)
    got = WCLI.commit_ref_problem(str(root), "commit:0123456789abcdef", None)
    assert got == ("unresolved", "0123456789abcdef")
    assert str(root / "private" / "in") in cwds, "the checked-out submodule is probed"
    assert str(root / "private" / "out") not in cwds, "a submodule with no .git is not"
    assert str(root) in cwds


# ---- wl_writersnow: the queue signature replaces HEAD time (PLAN-stop-hook-retro-20261202.md R20261202.2) ----

OPEN_SIGS = {"aaaaaaaa", "bbbbbbbb"}


def _exhausted_world(tmp_path, **row_extra):
    """A survey 10 minutes old whose one cluster is staffed by an item leased to a live agent (`_movement` passes it as `agents`), with 0 ticks since, in a git tree whose HEAD commit is newer than the survey."""
    tmp_path.mkdir(parents=True, exist_ok=True)
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@t",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@t",
    }
    git = ["git", "-C", str(tmp_path)]
    subprocess.run([*git, "init", "-q"], check=True, env=env)
    (tmp_path / "f").write_text("x", encoding="utf-8")
    subprocess.run([*git, "add", "f"], check=True, env=env)
    subprocess.run([*git, "commit", "-q", "--no-verify", "-m", "landing"], check=True, env=env)
    survey = tmp_path / "s.md"
    survey.write_text(
        "| aaaaaaaa | A | CODE | none | n |\n"
        "## 4. CODE boxes clustered by shared files\n### Startable now\n"
        "- **CL-X (1)**: P A aaaaaaaa Files: f\n",
        encoding="utf-8",
    )
    now = datetime.datetime.now(datetime.UTC)
    stamp = now.timestamp() - 600
    os.utime(survey, (stamp, stamp))
    head = subprocess.run(
        [*git, "log", "-1", "--format=%ct"], check=True, capture_output=True, text=True
    )
    assert float(head.stdout) > stamp, "the fixture's HEAD commit is newer than the survey"
    at = (now - datetime.timedelta(minutes=12)).strftime("%Y-%m-%dT%H:%M:%SZ")
    row = {"round": "r1", "session": "deadbeef", "at": at, "survey": str(survey), **row_extra}
    staffed = [
        {"id": "1", "state": ">", "owner": "deadbeef", "text": "CL-X aaaaaaaa", "worker": "a-live"}
    ]
    return [row], staffed, now


def _movement(tmp_path, sig_now, **row_extra):
    rows, items, now = _exhausted_world(tmp_path, **row_extra)
    cap = WN.capacity(
        rows,
        "deadbeef",
        tmp_path,
        items,
        2,
        set,
        now,
        sig_now=sig_now,
        mem_gb=lambda: None,
        agents=lambda: {"a-live"},
        bound=set,
    )
    assert cap["read"]
    assert cap["free"] == []
    assert cap["ticked"] == 0
    return WN.assess(False, OPEN, cap)


def test_an_unchanged_queue_signature_after_a_newer_landing_is_not_movement(tmp_path):
    sig = WN.queue_sig(OPEN_SIGS, ["e60d5609.1"])
    assert _movement(tmp_path, lambda: sig, open_sig=sig) == ("", "")


def test_one_new_open_finding_moves_the_queue(tmp_path):
    then = WN.queue_sig(OPEN_SIGS, ["e60d5609.1"])
    now_sig = WN.queue_sig(OPEN_SIGS, ["e60d5609.1", "7d8f46bb.2"])
    got = _movement(tmp_path, lambda: now_sig, open_sig=then)
    assert got == ("due", WN.WHY_EXHAUSTED % "r1")


def test_a_round_without_open_sig_counts_as_moved(tmp_path):
    sig = WN.queue_sig(OPEN_SIGS, [])
    assert _movement(tmp_path, lambda: sig) == ("due", WN.WHY_EXHAUSTED % "r1")
    # An unreadable current signature counts as moved too.
    assert _movement(tmp_path / "b", lambda: None, open_sig=sig)[0] == "due"


def test_the_queue_signature_reads_open_sigs_and_open_findings_only():
    base = WN.queue_sig({"bbbbbbbb", "aaaaaaaa"}, ["F1"])
    # Order-free on both halves.
    assert base == WN.queue_sig(["aaaaaaaa", "bbbbbbbb"], ["F1", "F1"])
    # A closed box, or a token moved across the separator, changes it.
    assert base != WN.queue_sig({"aaaaaaaa"}, ["F1"])
    assert WN.queue_sig({"F1"}, []) != WN.queue_sig(set(), ["F1"])
    # Only open findings count: a fixed one is not in the signature.
    assert WN.open_finding_ids([review(IN_WINDOW), review(BEFORE, "fixed | abc1234 | x")]) == ["F1"]
    assert WN.open_finding_ids([review(IN_WINDOW, "fixed | abc1234 | x")]) == []


def test_start_round_records_the_queue_signature(tmp_path):
    items, reviews, reports = fixture_world()
    survey = tmp_path / "wn" / "1121-1-20261203T1100Z.md"
    row, _text = WN.start_round(
        tmp_path,
        ME8,
        str(survey),
        NOW,
        items,
        reviews,
        lambda _s: reports,
        sig_now=lambda: "s" * 64,
    )
    assert row["open_sig"] == "s" * 64
    assert WN.read_rounds(tmp_path)[-1]["open_sig"] == "s" * 64
    # With no Promoted queue to read, the recorded signature is unknown (None), which `capacity` counts as moved.
    row, _text = WN.start_round(
        tmp_path, ME8, str(tmp_path / "wn" / "b.md"), NOW, items, reviews, lambda _s: reports
    )
    assert row["open_sig"] is None


# ---- the round skip (agent/plans/PLAN-stop-hook-retro-20261209.md R20261209.5) ----
#
# 171 turns re-ordered a round over an exhausted survey because any tick moved the queue signature. `start_round` now writes the round's sets beside the survey (`<survey stem>.sigs`: the open sigs, the open finding ids at or above the block threshold, the standing hold ids), and `capacity` calls the queue moved only on an added sig, an added threshold finding or a released hold. Ticks alone do not count; an unreadable sidecar does. Each case has a control.


def _sidecar(tmp_path, sigs=("aaaaaaaa", "bbbbbbbb"), findings=(), holds=()):
    path = tmp_path / "s.sigs"
    path.write_text(
        json.dumps({"sigs": list(sigs), "findings": list(findings), "holds": list(holds)}),
        encoding="utf-8",
    )
    return path


def _skip(tmp_path, now_sigs, now_findings=(), holds=(), extra_items=(), sidecar=True):
    """`assess` over the exhausted world whose round names a sidecar (`_sidecar` with `holds`), the queue now `now_sigs` and `now_findings`. The legacy signature reads as moved on every call, so only the sets decide."""
    tmp_path.mkdir(parents=True, exist_ok=True)
    path = _sidecar(tmp_path, holds=holds) if sidecar else tmp_path / "s.sigs"
    rows, items, now = _exhausted_world(tmp_path, open_sig="old", sets=str(path))
    cap = WN.capacity(
        rows,
        "deadbeef",
        tmp_path,
        items + list(extra_items),
        2,
        set,
        now,
        sig_now=lambda: "new",
        mem_gb=lambda: None,
        agents=lambda: {"a-live"},
        bound=set,
        red=dict,
        overlap=lambda _clusters: {},
        sets_now=lambda: {"sigs": list(now_sigs), "findings": list(now_findings)},
    )
    assert cap["read"]
    assert cap["free"] == []
    return WN.assess(False, OPEN, cap), cap


def test_ticks_alone_do_not_order_a_round(tmp_path):
    (got, cap) = _skip(tmp_path, ["aaaaaaaa"])
    assert got == ("", "")
    assert cap["moved"] is False


def test_an_added_sig_orders_a_round(tmp_path):
    (got, cap) = _skip(tmp_path, ["aaaaaaaa", "cccccccc"])
    assert got == ("due", WN.WHY_EXHAUSTED % "r1")
    assert "cccccccc" in cap["moved_why"]


def test_an_added_threshold_finding_orders_a_round(tmp_path):
    assert _skip(tmp_path, ["aaaaaaaa", "bbbbbbbb"], ["7d8f46bb.2"])[0][0] == "due"


def test_a_released_hold_orders_a_round_and_a_standing_one_does_not(tmp_path):
    first = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    hold = {
        "id": "h1",
        "state": " ",
        "owner": "deadbeef",
        "text": "runner-hold:CL-Z -- its files are in lease 1",
        "first": first,
        "upd": first,
    }
    standing = _skip(tmp_path / "a", OPEN_SIGS, holds=["CL-Z"], extra_items=[hold])
    assert standing[0] == ("", "")
    released = _skip(tmp_path / "b", OPEN_SIGS, holds=["CL-Z"])
    assert released[0][0] == "due"
    assert "CL-Z" in released[1]["moved_why"]


def _review_hold(cluster="CL-RF1"):
    first = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    return {
        "id": "h2",
        "state": " ",
        "owner": "deadbeef",
        "text": "runner-hold:%s -- review findings 3654f637.1 are fixed in lease 508" % cluster,
        "first": first,
        "upd": first,
    }


def test_an_added_finding_joining_a_held_review_cluster_orders_no_round(tmp_path):
    # #4153c185: rounds 1aab7ffe and a460d9a4 (2026-12-09) were ordered over an unchanged queue because a per-commit review had just filed a [high] finding (d88036e1.1, 16f71443.1), which the next compiled survey files under the held CL-RF1 again.
    got, cap = _skip(
        tmp_path, OPEN_SIGS, ["16f71443.1"], holds=["CL-RF1"], extra_items=[_review_hold()]
    )
    assert got == ("", "")
    assert cap["moved"] is False
    assert "16f71443.1 join held review cluster CL-RF1" in cap["moved_why"]


def test_an_added_finding_with_the_review_cluster_free_still_orders_a_round(tmp_path):
    # Control: with CL-RF1 unheld (or another cluster held) the finding is new startable work.
    got, cap = _skip(
        tmp_path, OPEN_SIGS, ["16f71443.1"], holds=["CL-Z"], extra_items=[_review_hold("CL-Z")]
    )
    assert got == ("due", WN.WHY_EXHAUSTED % "r1")
    assert "added threshold finding(s) 16f71443.1" in cap["moved_why"]


def test_an_added_sig_orders_a_round_while_the_review_cluster_is_held(tmp_path):
    # Control: the held review cluster absorbs findings only, never an added box.
    got, cap = _skip(
        tmp_path,
        [*OPEN_SIGS, "cccccccc"],
        ["16f71443.1"],
        holds=["CL-RF1"],
        extra_items=[_review_hold()],
    )
    assert got == ("due", WN.WHY_EXHAUSTED % "r1")
    assert "added sig(s) cccccccc" in cap["moved_why"]


def test_an_unreadable_sidecar_counts_as_moved(tmp_path):
    assert _skip(tmp_path / "missing", OPEN_SIGS, sidecar=False)[0][0] == "due"
    (tmp_path / "bad").mkdir()
    (tmp_path / "bad" / "s.sigs").write_text("{not json", encoding="utf-8")
    rows, items, now = _exhausted_world(tmp_path / "bad", sets=str(tmp_path / "bad" / "s.sigs"))
    cap = WN.capacity(
        rows,
        "deadbeef",
        tmp_path / "bad",
        items,
        2,
        set,
        now,
        mem_gb=lambda: None,
        agents=lambda: {"a-live"},
        bound=set,
        red=dict,
        overlap=lambda _clusters: {},
        sets_now=lambda: {"sigs": list(OPEN_SIGS), "findings": []},
    )
    assert cap["moved"] is True


def test_start_round_writes_the_sets_beside_the_survey(tmp_path):
    items, reviews, reports = fixture_world()
    items = [
        *items,
        {
            "id": "h1",
            "state": " ",
            "owner": ME8,
            "text": "runner-hold:CL-Z -- waits",
            "first": "2026-11-23T17:50:00Z",
            "upd": "2026-11-23T17:50:00Z",
        },
    ]
    survey = tmp_path / "wn" / "1121-1-20261209T1400Z.md"
    row, _text = WN.start_round(
        tmp_path,
        ME8,
        str(survey),
        NOW,
        items,
        reviews,
        lambda _s: reports,
        sig_now=lambda: "s" * 64,
        sets_now=lambda: {"sigs": ["bbbbbbbb", "aaaaaaaa"], "findings": ["F9.1"]},
    )
    sidecar = tmp_path / "wn" / "1121-1-20261209T1400Z.sigs"
    assert row["sets"] == str(sidecar)
    assert json.loads(sidecar.read_text(encoding="utf-8")) == {
        "sigs": ["aaaaaaaa", "bbbbbbbb"],
        "findings": ["F9.1"],
        "holds": ["CL-Z"],
    }

    # A sets read that raises writes no sidecar (and removes a stale one), so the round reads as moved.
    def boom():
        raise RuntimeError("no queue")

    row, _text = WN.start_round(
        tmp_path, ME8, str(survey), NOW, items, reviews, lambda _s: reports, sets_now=boom
    )
    assert not sidecar.exists()
    assert "no queue" in row["sets_error"]


def test_the_threshold_findings_are_the_blocking_open_ones():
    def finding(fid, severity, klass="bug", resolution="open"):
        return RV.Finding(
            id=fid,
            severity=severity,
            file="x.py",
            line=1,
            anchor="x",
            claim="c",
            resolution=resolution,
            klass=klass,
        )

    rec = (
        pathlib.Path("r.md"),
        RV.Review(
            sha="ab" * 20,
            reviewed_at=IN_WINDOW,
            findings=[
                finding("a.1", "high"),
                finding("a.2", "medium"),
                finding("a.3", "low", klass="security"),
                finding("a.4", "critical", resolution="fixed | abc1234 | x"),
            ],
        ),
    )
    assert WN.blocking_finding_ids([rec], {"block_at": "high"}) == ["a.1", "a.3"]
    assert WN.blocking_finding_ids([rec], {"block_at": "medium"}) == ["a.1", "a.2", "a.3"]


# ---- wl_writersnow: the REFILL demand reads host memory (hint 4ae3cc79) ----
#
# On 2026-12-03 a 9-agent wave in one 31 GB pane made systemd-oomd kill the desktop app, while the CAPACITY_FLOOR of 12 live writers still asked for more. The REFILL asks for at most (available GB - MEM_SPARE_GB) // WRITER_MEM_GB more writers (docs/workstation-resources.md section 9). Each case has a control that keeps the old demand.

MEM_NOW = datetime.datetime(2026, 12, 3, 11, 0, tzinfo=datetime.UTC)
MEM_OPEN = {"why": "", "open": 40}
MEM_ME = "d778be9d-0000-0000-0000-000000000000"
MEM_CLUSTERS = ["CL-%s" % c for c in "ABCDEFGH"]


def _mem_world(tmp_path):
    table = "".join(
        "| %08x | X [writer] | CODE | none | x |\n" % (0xA0000000 + i) for i in range(8)
    )
    run = "".join(
        "- **%s (sonnet)**: p %08x. Files: %s.py.\n" % (cl, 0xA0000000 + i, cl)
        for i, cl in enumerate(MEM_CLUSTERS)
    )
    survey = tmp_path / "s.md"
    survey.write_text(
        "# survey\n\n%s\n## 4. CODE boxes clustered by shared files\n\n### Startable now\n\n%s"
        % (table, run),
        encoding="utf-8",
    )
    at = (MEM_NOW - datetime.timedelta(minutes=4)).strftime("%Y-%m-%dT%H:%M:%SZ")
    return [{"round": "r1", "session": MEM_ME, "at": at, "survey": str(survey)}]


def _mem_cap(tmp_path, gb, live=2):
    return WN.capacity(
        _mem_world(tmp_path),
        MEM_ME,
        tmp_path,
        [],
        live,
        set,
        MEM_NOW,
        sig_now=lambda: None,
        mem_gb=lambda: gb,
        ready=list,
    )


def test_the_room_is_available_minus_spare_over_three():
    assert (WN.WRITER_MEM_GB, WN.MEM_SPARE_GB) == (3, 6)
    assert WN.mem_room(18.0) == 4
    assert WN.mem_room(8.9) == 0
    assert WN.mem_room(2.0) == 0
    assert WN.mem_room(None) is None


def test_low_memory_lowers_the_refill_demand(tmp_path):
    got = _mem_cap(tmp_path, 12.5)
    assert got["mem_room"] == 2
    assert WN.assess(False, MEM_OPEN, got) == ("refill", "")
    fields = WN.refill_fields(got, MEM_ME[:8])
    assert fields["n"] == 2
    assert fields["slots"] == 2
    assert fields["free"] == 8
    assert "  - CL-A " in fields["rows"]
    assert "  - CL-B " in fields["rows"]
    assert "  - CL-C " not in fields["rows"]
    assert "host memory: 12.5 GB available covers 2 more writer(s)" in fields["rows"]


def test_no_room_means_no_refill(tmp_path):
    got = _mem_cap(tmp_path, 7.0)
    assert got["mem_room"] == 0
    assert not WN.short(got)
    assert WN.assess(False, MEM_OPEN, got) == ("", "")


def test_control_ample_or_unknown_memory_keeps_every_free_cluster(tmp_path):
    for gb in (64.0, None):
        got = _mem_cap(tmp_path, gb)
        assert WN.assess(False, MEM_OPEN, got) == ("refill", ""), gb
        fields = WN.refill_fields(got, MEM_ME[:8])
        assert fields["n"] == 8, gb
        assert fields["slots"] == WN.CAPACITY_FLOOR - 2, gb
        assert "host memory" not in fields["rows"], gb


def test_control_at_the_floor_memory_changes_nothing(tmp_path):
    got = _mem_cap(tmp_path, 64.0, live=WN.CAPACITY_FLOOR)
    assert WN.assess(False, MEM_OPEN, got) == ("", "")


def test_meminfo_is_read_in_gb(tmp_path):
    path = tmp_path / "meminfo"
    path.write_text(
        "MemTotal:       32505856 kB\nMemFree:         1048576 kB\nMemAvailable:   12582912 kB\n",
        encoding="ascii",
    )
    assert WN.mem_available_gb(path) == 12.0
    # Controls: no MemAvailable line, and no file, are unknown (no cap), never zero.
    path.write_text("MemTotal:       32505856 kB\n", encoding="ascii")
    assert WN.mem_available_gb(path) is None
    assert WN.mem_available_gb(tmp_path / "gone") is None


def test_capacity_reads_the_host_by_default(tmp_path, monkeypatch):
    monkeypatch.setattr(WN, "mem_available_gb", lambda: 9.5)
    got = WN.capacity(
        _mem_world(tmp_path),
        MEM_ME,
        tmp_path,
        [],
        2,
        set,
        MEM_NOW,
        sig_now=lambda: None,
        ready=list,
    )
    assert (got["mem_gb"], got["mem_room"]) == (9.5, 1)


# ---- compiled rounds and skip rounds (operator ruling ASKED:2026-12-04T05:47Z, the writers-now survey compiler) ----
#
# A compiled round whose state is unchanged is recorded with no agent: its row reads `compiled: true, skip: true, state_sig, same_as, open_sig`, and its survey holds the previous round's bytes by construction. `judge_round` counts it when the survey file embeds the row's state_sig and the queue signature still equals the row's open_sig, for at most SKIP_CAP consecutive skip rows. Each case has a control that differs by one planted fact.

SIG_A = "a" * 64
SIG_B = "b" * 64
QUEUE = "c" * 64
SKIP_STEP_SEC = 60
# A step that leaves only the newest round inside the cadence window, so `due` reads that round alone.
WINDOW_STEP_SEC = WN.WINDOW_MIN * 60


def compiled_text(sig=SIG_A):
    """A compiled survey: the survey text with the state_sig line the compiler embeds, spelled out here so the reader is tested against the literal form."""
    return SURVEY_TEXT + "\nstate_sig: %s\n" % sig


def compiled_rounds(tmp_path, skips, last_ago=5, text=None, step=SKIP_STEP_SEC, **last_extra):
    """One compiled round, then `skips` skip rows `step` seconds apart, the newest `last_ago` minutes old; every survey holds the same bytes, written a second after its round started. `last_extra` overrides fields of the newest row."""
    text = compiled_text() if text is None else text
    start = NOW - datetime.timedelta(minutes=last_ago, seconds=step * skips)
    first = None
    for i in range(skips + 1):
        at = start + datetime.timedelta(seconds=step * i)
        survey = tmp_path / "wn" / ("c%d.md" % i)
        extra = {
            "compiled": True,
            "skip": i > 0,
            "state_sig": SIG_A,
            "same_as": first,
            "open_sig": QUEUE,
            "started": at.timestamp(),
        }
        if i == skips:
            extra.update(last_extra)
        row = WN.append_round(tmp_path, ME8, str(survey), at, **extra)
        first = first or row["round"]
        write_survey(survey, text, at + datetime.timedelta(seconds=1))
    return WN.read_rounds(tmp_path)


def judge_last(tmp_path, rows):
    return WN.judge_round(tmp_path, rows[-1], rows[-2], NOW)


def test_a_compiled_skip_row_counts(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    rows = compiled_rounds(tmp_path, 1)
    assert WN.survey_digest(rows[0]["survey"]) == WN.survey_digest(rows[1]["survey"])
    assert judge_last(tmp_path, rows) == ""
    assert WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)[0] is False


def test_a_skip_row_whose_queue_signature_moved_does_not_count(tmp_path, monkeypatch) -> None:
    rows = compiled_rounds(tmp_path, 1, step=WINDOW_STEP_SEC)
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: SIG_B)
    assert judge_last(tmp_path, rows) == WN.WHY_SKIP_MOVED
    # An unreadable queue is unknown, and unknown counts as moved.
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: None)
    assert judge_last(tmp_path, rows) == WN.WHY_SKIP_MOVED
    fires, facts = WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)
    assert fires
    assert WN.WHY_SKIP_MOVED in WN.due_fields(facts, ME8)["last"]
    # Control: the recorded signature again.
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    assert judge_last(tmp_path, rows) == ""
    assert WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)[0] is False


def test_a_skip_row_with_no_recorded_queue_signature_does_not_count(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: None)
    rows = compiled_rounds(tmp_path, 1, open_sig=None)
    assert judge_last(tmp_path, rows) == WN.WHY_SKIP_MOVED


def test_a_skip_row_whose_survey_lacks_its_state_sig_does_not_count(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    # The survey embeds another state_sig.
    rows = compiled_rounds(tmp_path / "other", 1, text=compiled_text(SIG_B))
    assert judge_last(tmp_path / "other", rows) == WN.WHY_STATE_SIG
    # The survey embeds none.
    rows = compiled_rounds(tmp_path / "none", 1, text=SURVEY_TEXT)
    assert judge_last(tmp_path / "none", rows) == WN.WHY_STATE_SIG
    # The row records none.
    rows = compiled_rounds(tmp_path / "row", 1, state_sig=None)
    assert judge_last(tmp_path / "row", rows) == WN.WHY_STATE_SIG
    # The survey was never written: a compiled round has no agent to wait for, so no grace applies.
    rows = compiled_rounds(tmp_path / "gone", 1)
    pathlib.Path(rows[-1]["survey"]).unlink()
    assert judge_last(tmp_path / "gone", rows) == WN.WHY_STATE_SIG
    # Control: the matching survey.
    rows = compiled_rounds(tmp_path / "ok", 1)
    assert judge_last(tmp_path / "ok", rows) == ""


def test_the_embedded_state_sig_is_read_whole() -> None:
    assert WN.state_sig_line(SIG_B) == "state_sig: %s" % SIG_B
    assert WN.embedded_state_sig(compiled_text(SIG_B)) == SIG_B
    assert WN.embedded_state_sig("<!-- state_sig: %s -->\n" % SIG_A) == SIG_A
    assert WN.embedded_state_sig("state_sig: `%s`\n" % SIG_A) == SIG_A
    assert WN.embedded_state_sig(SURVEY_TEXT) is None
    # A longer or shorter hex run is not a state_sig.
    assert WN.embedded_state_sig("state_sig: %s\n" % (SIG_A + "a")) is None
    assert WN.embedded_state_sig("state_sig: %s\n" % SIG_A[:-1]) is None


def test_a_copied_survey_of_a_non_compiled_round_is_still_a_copy(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    # The same world as the counting skip row, with `compiled` absent: the `skip` flag alone buys nothing.
    rows = compiled_rounds(tmp_path / "flag", 1, compiled=False)
    assert judge_last(tmp_path / "flag", rows) == WN.WHY_COPIED_SAME
    rows = compiled_rounds(tmp_path / "bare", 1, compiled=None, skip=None, state_sig=None)
    assert judge_last(tmp_path / "bare", rows) == WN.WHY_COPIED_SAME


def test_start_round_still_refuses_copied_bytes_for_a_non_compiled_round(tmp_path) -> None:
    items, reviews, reports = fixture_world()

    def start(name, **kw):
        path = write_survey(tmp_path / "wn" / name, compiled_text(), NOW)
        return WN.start_round(
            tmp_path,
            ME8,
            str(path),
            NOW,
            items,
            reviews,
            lambda _s: reports,
            sig_now=lambda: QUEUE,
            **kw,
        )

    fields = {"compiled": True, "skip": False, "state_sig": SIG_A, "same_as": None}
    first, _text = start("a.md", compiled=fields)
    assert (first["compiled"], first["skip"], first["state_sig"]) == (True, False, SIG_A)
    assert first["open_sig"] == QUEUE
    with pytest.raises(WN.CopiedSurveyError):
        start("b.md")
    assert len(WN.read_rounds(tmp_path)) == 1
    # The compiled round with the same bytes is recorded, with the contract's five fields.
    skip, _text = start("c.md", compiled={**fields, "skip": True, "same_as": first["round"]})
    got = WN.read_rounds(tmp_path)[-1]
    assert got["round"] == skip["round"]
    assert {k: got[k] for k in ("compiled", "skip", "state_sig", "same_as", "open_sig")} == {
        "compiled": True,
        "skip": True,
        "state_sig": SIG_A,
        "same_as": first["round"],
        "open_sig": QUEUE,
    }


def test_the_skip_cap_fires_after_nine_consecutive_skip_rows(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    assert WN.SKIP_CAP == 9
    # Nine skip rows: the ninth still counts.
    rows = compiled_rounds(tmp_path / "nine", WN.SKIP_CAP, step=WINDOW_STEP_SEC)
    assert WN.skip_run(rows) == WN.SKIP_CAP
    assert WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path / "nine")[0] is False
    # A tenth skip row does not: the round after nine skips is a judged one.
    rows = compiled_rounds(tmp_path / "ten", WN.SKIP_CAP + 1, step=WINDOW_STEP_SEC)
    fires, facts = WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path / "ten")
    assert fires
    assert WN.WHY_SKIP_CAP in WN.due_fields(facts, ME8)["last"]
    assert (
        WN.judge_round(tmp_path / "ten", rows[-1], rows[-2], NOW, before=rows[:-1])
        == WN.WHY_SKIP_CAP
    )
    # Control: the tenth row recorded as a judged compiled round (skip false) counts, with the same bytes.
    rows = compiled_rounds(tmp_path / "judged", WN.SKIP_CAP + 1, step=WINDOW_STEP_SEC, skip=False)
    assert WN.skip_run(rows) == 0
    assert WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path / "judged")[0] is False


def test_round_fields_skip_only_an_unchanged_quiet_state_under_the_cap(
    tmp_path, monkeypatch
) -> None:
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    # No earlier round: a first compiled round is never a skip.
    assert WN.round_fields(tmp_path / "empty", ME8, SIG_A, NOW) == {
        "compiled": True,
        "skip": False,
        "state_sig": SIG_A,
        "same_as": None,
    }
    root = tmp_path / "one"
    rows = compiled_rounds(root, 1)
    origin = rows[0]["round"]
    assert WN.round_fields(root, ME8, SIG_A, NOW) == {
        "compiled": True,
        "skip": True,
        "state_sig": SIG_A,
        "same_as": origin,
    }
    # Controls, one fact each: a moved state, a round with work to hand out, a peer's rounds, a moved queue.
    assert WN.round_fields(root, ME8, SIG_B, NOW)["skip"] is False
    assert WN.round_fields(root, ME8, SIG_A, NOW, quiet=False)["skip"] is False
    assert WN.round_fields(root, "bbbb2222", SIG_A, NOW)["skip"] is False
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: SIG_B)
    assert WN.round_fields(root, ME8, SIG_A, NOW)["skip"] is False
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    # The cap: after nine consecutive skip rows the next round is judged, and the one after may skip again.
    capped = tmp_path / "capped"
    compiled_rounds(capped, WN.SKIP_CAP)
    assert WN.round_fields(capped, ME8, SIG_A, NOW)["skip"] is False
    under = tmp_path / "under"
    compiled_rounds(under, WN.SKIP_CAP - 1)
    assert WN.round_fields(under, ME8, SIG_A, NOW)["skip"] is True
    after = tmp_path / "after"
    rows = compiled_rounds(after, WN.SKIP_CAP + 1, skip=False)
    got = WN.round_fields(after, ME8, SIG_A, NOW)
    # The skip after the judged round names that round, not the one nine skips back.
    assert (got["skip"], got["same_as"]) == (True, rows[-1]["round"])
    assert rows[-1]["round"] != rows[0]["round"]


def test_control_the_real_current_queue_sig_takes_one_argument_and_reads_unknown_as_none(tmp_path):
    """Reviews c072dbab.2 and .3: the one-argument calls in `_judge_compiled` and `round_fields` reach the real function (every other test patches it), and an unreadable queue is None (moved), never an exception out of due()."""
    assert WN.current_queue_sig(tmp_path) is None
    assert WN.current_queue_sig(tmp_path, []) is None
    rows = [
        {
            "round": "r1",
            "session": "s",
            "survey": "none.md",
            "at": "2026-12-04T00:00:00Z",
            "compiled": True,
            "skip": True,
            "state_sig": "x",
            "open_sig": "y",
        }
    ]
    assert WN.judge_round(tmp_path, rows[0], None, NOW) == WN.WHY_STATE_SIG
    # The unreadable queue never raises out of due(): the judged round does not count, so the check fires and names why.
    fires, facts = WN.due(rows, "s", NOW, 1, root=tmp_path)
    assert fires is True
    assert facts["not_counted"] == WN.WHY_STATE_SIG


# ---- `--writers-now-survey` and `--survey-judge` (operator ruling ASKED:2026-12-04T05:47Z, writer W4) ----
#
# The verbs are driven through the real CLI against a `wlfix` sandbox whose project holds one Promoted plan. The plan's boxes are an `[operator]` box (classed by rule, nothing to staff) and, where a case asks, an untagged box no rule decides (UNSURE). Every reader the compiler has (the queue, the dependency graph, the ready verdict, the lease bindings) is the real one.
SV = wlfix.import_wl("wl_survey")

FX_HEAD = (
    "# PLAN\nStatus: approved\nOwner: deadbeef\nDepends-On: no-dep -- stands alone in this fixture\n"
    "Priority: P2 -- seed\nConcurrency: parallel\nOwns: docs/fx/**\n\n## Boxes\n"
)
FX_OPERATOR = "- [ ] O1 [operator] decide the price of the second seat\n"
FX_UNTAGGED = "- [ ] U1 a thing nobody tagged\n"
FX_REWORDED = "- [ ] U1 a thing nobody tagged, now with a second clause\n"


def fx_plan(wl, *boxes) -> pathlib.Path:
    """Write the fixture plan with `boxes` and promote it in the sandbox's QUEUE.md (once)."""
    folder = wl.proj / "agent" / "plans"
    plan = folder / "PLAN-fx.md"
    plan.write_text(FX_HEAD + "".join(boxes), encoding="utf-8")
    queue = folder / "QUEUE.md"
    text = queue.read_text(encoding="utf-8")
    if "PLAN-fx.md" not in text:
        head, _, tail = text.partition("## Promoted\n")
        queue.write_text(
            head + "## Promoted\n\n1. agent/plans/PLAN-fx.md\n" + tail, encoding="utf-8"
        )
    return plan


def survey_cli(wl, name, *extra):
    path = wl.base / "wn" / name
    got = wl.cli("--writers-now-survey", wlfix.ME, str(path), *extra)
    return got, path


def unsure_rows(path) -> list[dict]:
    file = path.with_name(path.stem + "-unsure.jsonl")
    return [json.loads(line) for line in file.read_text(encoding="utf-8").splitlines()]


def test_the_survey_verb_twice_on_an_unchanged_state_writes_a_round_then_a_skip_round(wl) -> None:
    """The control of the compiler's cadence: the first run records a normal compiled round, the second run on the unchanged quiet state records a skip round, and `due` stays silent on it with no agent having read anything."""
    fx_plan(wl, FX_OPERATOR)
    first, a = survey_cli(wl, "a.md")
    assert first.rc == 0, first.err
    assert "round %s started" % ledger_rows(wl)[0]["round"] in first.out
    assert "UNSURE: 0" in first.out
    second, b = survey_cli(wl, "b.md")
    assert second.rc == 0, second.err
    rows = ledger_rows(wl)
    assert len(rows) == 2
    normal, skip = rows
    assert (normal["compiled"], normal["skip"], normal["same_as"]) == (True, False, None)
    assert (skip["compiled"], skip["skip"], skip["same_as"]) == (True, True, normal["round"])
    assert skip["state_sig"] == normal["state_sig"]
    assert normal["open_sig"]
    assert skip["open_sig"] == normal["open_sig"]
    assert "SKIP round" in second.out
    # The survey embeds the row's state_sig through the reader's own writer, and both files hold the same bytes.
    assert WN.embedded_state_sig(b.read_text(encoding="utf-8")) == skip["state_sig"]
    assert a.read_bytes() == b.read_bytes()
    # The seeds and ready files of `--writers-now-start` are written beside the survey.
    assert pathlib.Path(skip["seeds"]).is_file()
    assert pathlib.Path(skip["ready"]).is_file()
    now = WN.C.utcnow()
    fires, facts = WN.due(WN.read_rounds(wl.proj), wlfix.ME, now, 1, DEV, root=wl.proj)
    assert (fires, facts["not_counted"]) == (False, "")
    assert WN.judge_round(wl.proj, skip, normal, now, before=[normal]) == ""


def test_the_survey_verb_records_a_normal_round_when_the_state_moved(wl) -> None:
    """Control of the skip: a box added between the two runs moves the state_sig, so the second round is a normal one."""
    fx_plan(wl, FX_OPERATOR)
    first, _a = survey_cli(wl, "a.md")
    assert first.rc == 0, first.err
    fx_plan(wl, FX_OPERATOR, "- [ ] O2 [operator] decide the price of the third seat\n")
    second, _b = survey_cli(wl, "b.md")
    assert second.rc == 0, second.err
    normal, moved = ledger_rows(wl)
    assert moved["state_sig"] != normal["state_sig"]
    assert (moved["compiled"], moved["skip"], moved["same_as"]) == (True, False, None)


def test_an_unjudged_unsure_row_is_listed_and_the_round_is_never_a_skip(wl) -> None:
    fx_plan(wl, FX_OPERATOR, FX_UNTAGGED)
    first, a = survey_cli(wl, "a.md")
    assert first.rc == 0, first.err
    asked = unsure_rows(a)
    assert [(u["plan"], u["id"]) for u in asked] == [("PLAN-fx.md", "U1")]
    assert "a thing nobody tagged" in asked[0]["text"]
    assert asked[0]["check"]
    assert "UNSURE: 1 row(s)" in first.out
    assert "PLAN-fx.md %s U1" % asked[0]["sig"] in first.out
    assert "--survey-judge %s" % wlfix.ME[:8] in first.out
    # The same state again: an unjudged UNSURE row keeps the round from being a skip.
    second, _b = survey_cli(wl, "b.md")
    assert second.rc == 0, second.err
    assert [r["skip"] for r in ledger_rows(wl)] == [False, False]


def test_a_judged_unsure_box_is_not_listed_again_until_its_key_changes(wl) -> None:
    plan = fx_plan(wl, FX_OPERATOR, FX_UNTAGGED)
    first, a = survey_cli(wl, "a.md")
    assert first.rc == 0, first.err
    (ask,) = unsure_rows(a)
    unsure_file = str(a.with_name("a-unsure.jsonl"))
    judged = wl.cli(
        "--survey-judge",
        wlfix.ME,
        unsure_file,
        "PLAN-fx.md",
        ask["sig"],
        "OPERATOR",
        "the box asks for a price, which only the operator sets",
    )
    assert judged.rc == 0, judged.err
    assert "judged 1 row(s)" in judged.out
    (answer,) = SV.read_judgments(wl.proj)
    assert {k: answer[k] for k in ("plan", "sig", "block", "binding", "class")} == {
        "plan": "PLAN-fx.md",
        "sig": ask["sig"],
        "block": ask["block"],
        "binding": ask["binding"],
        "class": "OPERATOR",
    }
    # The final write onto the same path: the row carries the judged class and nothing is asked.
    final, _a = survey_cli(wl, "a.md")
    assert final.rc == 0, final.err
    assert unsure_rows(a) == []
    assert "UNSURE: 0" in final.out
    text = a.read_text(encoding="utf-8")
    assert WN.survey_rows(text)[ask["sig"]][0] == "OPERATOR"
    assert "judged" in text
    # And the round after it, unchanged and quiet, is a skip round.
    again, _c = survey_cli(wl, "c.md")
    assert again.rc == 0, again.err
    assert [r["skip"] for r in ledger_rows(wl)] == [False, False, True]
    # The key changes with the box block: the reworded box is asked about again.
    plan.write_text(FX_HEAD + FX_OPERATOR + FX_REWORDED, encoding="utf-8")
    moved, d = survey_cli(wl, "d.md")
    assert moved.rc == 0, moved.err
    (asked_again,) = unsure_rows(d)
    assert asked_again["id"] == "U1"
    assert asked_again["block"] != ask["block"]
    assert "UNSURE: 1 row(s)" in moved.out
    assert ledger_rows(wl)[-1]["skip"] is False


def test_survey_judge_refuses_a_row_the_compiler_did_not_ask_about_and_a_class_that_is_none(
    wl,
) -> None:
    fx_plan(wl, FX_OPERATOR, FX_UNTAGGED)
    first, a = survey_cli(wl, "a.md")
    assert first.rc == 0, first.err
    (ask,) = unsure_rows(a)
    unsure_file = str(a.with_name("a-unsure.jsonl"))
    evidence = "the box asks for a price, which only the operator sets"
    for argv, why in (
        (("PLAN-fx.md", "0" * 8, "OPERATOR", evidence), "is not a row of"),
        (("PLAN-fx.md", ask["sig"], "UNSURE", evidence), "is not a judged class"),
        (("PLAN-fx.md", ask["sig"], "OPERATOR", "short"), "the evidence is under"),
    ):
        got = wl.cli("--survey-judge", wlfix.ME, unsure_file, *argv)
        assert got.rc != 0
        assert why in got.err, got.err
    assert SV.read_judgments(wl.proj) == []
    # A batch is checked whole before any answer is written: one bad line leaves the ledger empty.
    answers = wl.base / "answers.jsonl"
    good = {"plan": "PLAN-fx.md", "sig": ask["sig"], "class": "OPERATOR", "evidence": evidence}
    answers.write_text(
        json.dumps(good) + "\n" + json.dumps({**good, "sig": "0" * 8}) + "\n", encoding="utf-8"
    )
    got = wl.cli("--survey-judge", wlfix.ME, unsure_file, "--from", str(answers))
    assert got.rc != 0
    assert SV.read_judgments(wl.proj) == []
    # Control: the good line alone is recorded.
    answers.write_text(json.dumps(good) + "\n", encoding="utf-8")
    got = wl.cli("--survey-judge", wlfix.ME, unsure_file, "--from", str(answers))
    assert got.rc == 0, got.err
    assert [j["class"] for j in SV.read_judgments(wl.proj)] == ["OPERATOR"]


def test_a_dry_run_writes_the_survey_and_records_no_round(wl) -> None:
    fx_plan(wl, FX_OPERATOR, FX_UNTAGGED)
    got, a = survey_cli(wl, "a.md", "--dry-run")
    assert got.rc == 0, got.err
    assert "dry run" in got.out
    assert WN.embedded_state_sig(a.read_text(encoding="utf-8"))
    assert len(unsure_rows(a)) == 1
    assert not (wl.proj / WN.LEDGER_REL).exists()
    assert not a.with_name("a-seeds.md").exists()


def test_the_survey_verb_refuses_a_missing_path_and_a_foreign_session(wl) -> None:
    got = wl.cli("--writers-now-survey", wlfix.ME)
    assert got.rc == 2
    assert "usage: --writers-now-survey" in got.err
    got = wl.cli("--writers-now-survey", "cafe1234", str(wl.base / "s.md"))
    assert got.rc != 0
    assert not (wl.proj / WN.LEDGER_REL).exists()
    got = wl.cli("--survey-judge", wlfix.ME)
    assert got.rc == 2
    assert "usage: --survey-judge" in got.err


def test_the_due_messages_name_the_compiler_verb_and_no_survey_agent() -> None:
    """The Stop hook's writers-now wording orders the compiler, which records an unchanged round with no agent."""
    msgs = wlfix.import_wl("worklist_messages")
    for name in ("V_WRITERS_NOW_DUE", "V_WRITERS_NOW_REFRESH"):
        text = getattr(msgs, name)
        assert "--writers-now-survey %(who)s <survey path>" in text, name
        assert "--writers-now-start" not in text, name
        assert "no agent" in text, name


# ---- the hold release (operator rulings ASKED:2026-12-04, staffing floor A) -------
#
# A `runner-hold:<target> until:<clause>[,<clause>] -- <reason>` item releases when every clause holds; a prose hold ages from the item's creation, so a note cannot keep it alive. Every positive case has a control that differs by one planted fact.

HOLD_SURVEY = """# survey

## Staffing

| target | startable | runner item or hold reason |
|---|---|---|
| bench | 3 | none |
| vm | 2 | none |
| hostinger | 0 | none |
| production | 0 | held |

## 1. Plan tables

| sig8 | box | group | needs | evidence |
|---|---|---|---|---|
| a1a1a1a1 | A1 [writer] first | CODE | none | x |
| b1b1b1b1 | B1 [writer] second | CODE | none | x |

## 4. CODE boxes clustered by shared files

### Startable now

| id | plan | boxes (sig8) | unlock | Owns (files) | accept |
|---|---|---|---|---|---|
| CL-A | PLAN-a.md | A1 `a1a1a1a1` | none | src/a.py, src/a_test.py | pytest a |
- **CL-B (sonnet)**: plan-b B1 b1b1b1b1. Files: src/b.py.

## 5. LIVE run order per target
"""


def ago(minutes):
    return (NOW - datetime.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")


def hold(iid, text, first_min, upd_min=None, state=" ", **extra):
    upd = first_min if upd_min is None else upd_min
    return {
        "id": iid,
        "state": state,
        "owner": ME8,
        "basetext": text,
        "text": text,
        "first": ago(first_min),
        "upd": ago(upd),
        **extra,
    }


def answers(table):
    return lambda kind, ref: table[(kind, ref)]


def hold_cap(items, resolve=None):
    targets = WN.live_targets(HOLD_SURVEY, set(), items, ME8, NOW, resolve=resolve)
    return {"targets": targets, "free": [], "round": "r1", "survey": "/tmp/s.md", "who": ME8}


LEASE_HOLD = "runner-hold:bench until:lease:320 -- the deploy rides lease 320"


def test_a_released_prod_hold_reads_released_like_any_target() -> None:
    """All of production (operator ruling ASKED:2026-12-17T05:50Z): a `runner-hold:prod` whose clauses all hold reads as released, as on every other target; prod has no held-by-default state."""
    items = [hold("h1", "runner-hold:prod until:lease:320 -- the release rides lease 320", 300)]
    cap = hold_cap(items, answers({("lease", "320"): True}))
    prod = next(t for t in cap["targets"] if t["target"] == "prod")
    assert prod["state"] == "released"
    assert "until lease:320 landed, hold released" in prod["note"]


def test_a_hold_whose_lease_landed_is_released_and_the_target_is_unstaffed() -> None:
    items = [hold("h1", LEASE_HOLD, 300)]
    got = WN.runner_status(items, ME8, NOW, resolve=answers({("lease", "320"): True}))
    assert got == {"bench": ("released", "#h1: until lease:320 landed, hold released")}
    cap = hold_cap(items, answers({("lease", "320"): True}))
    assert [t["target"] for t in WN.unstaffed(cap)] == ["bench", "vm"]
    order = WN.staffing_order(cap)
    assert "#h1: until lease:320 landed, hold released" in order
    assert "worklist.py --tick aaaa1111 h1 'until lease:320 landed, hold released'" in order


PROD_HOLD = "runner-hold:prod until:lease:320 -- production waits for lease 320"


def prod_cap(items, resolve=None):
    survey = HOLD_SURVEY.replace("| production | 0 | held |", "| production | 2 | held |")
    targets = WN.live_targets(survey, set(), items, ME8, NOW, resolve=resolve)
    return {"targets": targets, "free": [], "round": "r1", "survey": "/tmp/s.md", "who": ME8}


def test_a_released_prod_hold_orders_the_prod_cycle() -> None:
    """All of production (operator ruling ASKED:2026-12-17T05:50Z): a released `runner-hold:prod` frees production's startable boxes like any target's, so the staffing order names prod."""
    items = [hold("h1", PROD_HOLD, 300)]
    cap = prod_cap(items, answers({("lease", "320"): True}))
    row = {t["target"]: t for t in cap["targets"]}["prod"]
    assert row["state"] == "released"
    assert "prod" in [t["target"] for t in WN.unstaffed(cap)]


def test_control_a_standing_prod_hold_still_holds_production() -> None:
    """Silent control: a prod hold whose lease has not landed holds production, as on every target."""
    items = [hold("h1", LEASE_HOLD, 300), hold("h2", PROD_HOLD, 300)]
    cap = prod_cap(items, answers({("lease", "320"): False}))
    row = {t["target"]: t for t in cap["targets"]}["prod"]
    assert row["state"] == "held"
    assert "prod" not in [t["target"] for t in WN.unstaffed(cap)]


def test_a_prod_target_with_no_item_is_unstaffed() -> None:
    """With no runner or hold item, startable production boxes leave prod unstaffed: no held-by-default."""
    cap = prod_cap([])
    row = {t["target"]: t for t in cap["targets"]}["prod"]
    assert (row["state"], row["note"], row["startable"]) == ("unstaffed", "", 2)
    assert "prod" in [t["target"] for t in WN.unstaffed(cap)]


def test_control_a_hold_whose_lease_has_not_landed_still_holds_at_300_minutes() -> None:
    """One fact differs from the test above: the lease reads unlanded. The 120-minute age of a prose hold does not apply to a hold with `until:`."""
    items = [hold("h1", LEASE_HOLD, 300)]
    got = WN.runner_status(items, ME8, NOW, resolve=answers({("lease", "320"): False}))
    assert got["bench"][0] == "held"
    assert "lease:320 not landed" in got["bench"][1]
    cap = hold_cap(items, answers({("lease", "320"): False}))
    assert [t["target"] for t in WN.unstaffed(cap)] == ["vm"]


def test_an_unreadable_clause_keeps_the_hold_and_says_why() -> None:
    items = [hold("h1", LEASE_HOLD, 300)]
    for answer in (None, (None, "git status failed in .")):
        got = WN.runner_status(items, ME8, NOW, resolve=answers({("lease", "320"): answer}))
        assert got["bench"][0] == "held"
        assert "lease:320 unreadable" in got["bench"][1]
    assert "git status failed in ." in got["bench"][1]
    # No resolver at all is the pure reading: nothing is judged released.
    assert WN.runner_status(items, ME8, NOW)["bench"][0] == "held"


def test_every_clause_must_hold_before_the_release() -> None:
    text = "runner-hold:vm until:lease:320,item:#ab12cd34 -- the fleet waits for both"
    items = [hold("h2", text, 30)]
    both = answers({("lease", "320"): True, ("item", "ab12cd34"): True})
    one = answers({("lease", "320"): True, ("item", "ab12cd34"): False})
    assert WN.runner_status(items, ME8, NOW, resolve=both)["vm"] == (
        "released",
        "#h2: until lease:320 landed, item:ab12cd34 closed, hold released",
    )
    state, note = WN.runner_status(items, ME8, NOW, resolve=one)["vm"]
    assert state == "held"
    assert "item:ab12cd34 open" in note
    assert "lease:320" not in note


def test_a_hold_with_until_expires_after_24_hours() -> None:
    no = answers({("lease", "320"): False})
    inside = [hold("h1", LEASE_HOLD, WN.HOLD_UNTIL_MAX_MIN - 1)]
    outside = [hold("h1", LEASE_HOLD, WN.HOLD_UNTIL_MAX_MIN + 1)]
    assert WN.runner_status(inside, ME8, NOW, resolve=no)["bench"][0] == "held"
    assert WN.runner_status(outside, ME8, NOW, resolve=no) == {}


# Item #4eac7404: a hold whose name is no live target and no cluster id (`runner-hold:ciquick-measurements until:item:8f3901c5 -- ...`, item #53463464) was invisible to the reader. Any `runner-hold:<name>` now parses with the same `until:` semantics, and a named hold never staffs or holds a live target it does not name.

NAMED_HOLD = "runner-hold:ciquick-measurements until:item:8f3901c5 -- the timing runs wait for the proof cycle"


def test_a_non_target_hold_parses_with_the_until_grammar() -> None:
    assert WN.hold_tokens(NAMED_HOLD) == [
        ("ciquick-measurements", [("item", "8f3901c5")], "the timing runs wait for the proof cycle")
    ]


def test_a_non_target_hold_holds_and_releases_by_its_clauses() -> None:
    items = [hold("m1", NAMED_HOLD, 300)]
    held = WN.runner_status(items, ME8, NOW, resolve=answers({("item", "8f3901c5"): False}))
    assert held["ciquick-measurements"][0] == "held"
    assert "(until item:8f3901c5 open)" in held["ciquick-measurements"][1]
    released = WN.runner_status(items, ME8, NOW, resolve=answers({("item", "8f3901c5"): True}))
    assert released == {
        "ciquick-measurements": ("released", "#m1: until item:8f3901c5 closed, hold released")
    }


def test_a_non_target_hold_keeps_the_24_hour_cap_and_the_2_hour_prose_life() -> None:
    no = answers({("item", "8f3901c5"): False})
    inside = [hold("m1", NAMED_HOLD, WN.HOLD_UNTIL_MAX_MIN - 1)]
    outside = [hold("m1", NAMED_HOLD, WN.HOLD_UNTIL_MAX_MIN + 1)]
    assert WN.runner_status(inside, ME8, NOW, resolve=no)["ciquick-measurements"][0] == "held"
    assert WN.runner_status(outside, ME8, NOW, resolve=no) == {}
    prose = "runner-hold:ciquick-measurements -- the host is busy"
    young = [hold("m2", prose, WN.HOLD_MAX_MIN - 1)]
    old = [hold("m2", prose, WN.HOLD_MAX_MIN + 1)]
    assert WN.runner_status(young, ME8, NOW)["ciquick-measurements"][0] == "held"
    assert WN.runner_status(old, ME8, NOW) == {}


@pytest.mark.parametrize(
    "text",
    [
        NAMED_HOLD,
        "runner-hold:bench-proof until:item:8f3901c5 -- a name that starts with a target",
        "runner-hold:vmcheck -- a prose hold whose name starts with a target",
    ],
)
def test_a_non_target_hold_never_holds_a_live_target_or_a_cluster(text) -> None:
    items = [hold("m1", text, 30)]
    no = answers({("item", "8f3901c5"): False})
    cap = hold_cap(items, no)
    assert [t["target"] for t in WN.unstaffed(cap)] == ["bench", "vm"]

    # Review d673d86d.2: every live target, prod included, reads exactly as it does with no hold at all.
    def states(c):
        return [(t["target"], t["state"], t.get("note")) for t in c["targets"]]

    assert states(cap) == states(hold_cap([], no))
    assert WN.held_cluster_ids(WN.runner_status(items, ME8, NOW, resolve=no)) == {}


# Review d673d86d.1: a named hold one edit from a live target (a typo such as `bnech`, or `Bench`) holds nothing, so `--add` refuses it and names the target; a name that is no near miss, `bench-proof` among them, is still admitted.
@pytest.mark.parametrize(
    ("name", "target"),
    [
        ("bnech", "bench"),
        ("Bench", "bench"),
        ("hostinegr", "hostinger"),
        ("vn", "vm"),
        ("prd", "prod"),
    ],
)
def test_add_refuses_a_hold_one_edit_from_a_live_target(name, target) -> None:
    msgs = wlfix.import_wl("worklist_messages")
    refusal, _warnings = WCLI.hold_problems(
        "runner-hold:%s until:item:8f3901c5 -- a typo" % name,
        answers({("item", "8f3901c5"): (False, "")}),
    )
    assert refusal == msgs.CLI_HOLD_NEAR_TARGET % (name, target, target)


@pytest.mark.parametrize(
    "name", ["ciquick-measurements", "bench-proof", "vmcheck", "bench", "CL-A"]
)
def test_control_add_admits_a_hold_that_is_a_target_or_no_near_miss(name) -> None:
    refusal, _warnings = WCLI.hold_problems(
        "runner-hold:%s until:item:8f3901c5 -- a real name" % name,
        answers({("item", "8f3901c5"): (False, "")}),
    )
    assert refusal == ""


def test_control_a_target_hold_with_the_same_clause_still_holds_its_target() -> None:
    text = NAMED_HOLD.replace("ciquick-measurements", "bench")
    items = [hold("m1", text, 30)]
    no = answers({("item", "8f3901c5"): False})
    assert WN.hold_tokens(text)[0][0] == "bench"
    cap = hold_cap(items, no)
    assert [t["target"] for t in WN.unstaffed(cap)] == ["vm"]
    bench = next(t for t in cap["targets"] if t["target"] == "bench")
    assert bench["state"] == "held"
    assert (
        bench["note"] == "#m1: the timing runs wait for the proof cycle (until item:8f3901c5 open)"
    )


def test_a_prose_hold_holds_at_119_minutes_and_is_gone_at_121() -> None:
    prose = "runner-hold:bench -- load above nproc"
    assert WN.runner_status([hold("h3", prose, 119)], ME8, NOW)["bench"] == (
        "held",
        "#h3: load above nproc",
    )
    assert WN.runner_status([hold("h3", prose, 121)], ME8, NOW) == {}


def test_a_note_at_110_minutes_does_not_extend_a_prose_hold() -> None:
    """The item was created 121 minutes ago and noted 11 minutes ago: `upd` moved, the hold's age did not."""
    prose = "runner-hold:bench -- load above nproc"
    noted = hold("h3", prose, 121, upd_min=11, lastnote="still loaded")
    assert WN.runner_status([noted], ME8, NOW) == {}
    control = hold("h3", prose, 119, upd_min=11, lastnote="still loaded")
    assert WN.runner_status([control], ME8, NOW)["bench"][0] == "held"


def test_an_until_hold_written_in_a_note_ages_from_that_note() -> None:
    note = "runner-hold:bench until:lease:320 -- the deploy rides lease 320"
    rec = hold("h4", "the bench deploy", 3000, upd_min=20, lastnote=note)
    no = answers({("lease", "320"): False})
    assert WN.runner_status([rec], ME8, NOW, resolve=no)["bench"][0] == "held"
    prose = hold("h4", "the bench deploy", 3000, upd_min=20, lastnote="runner-hold:bench -- busy")
    assert WN.runner_status([prose], ME8, NOW) == {}


def test_a_clause_no_reader_knows_keeps_the_hold_as_unreadable() -> None:
    rec = hold("h5", "runner-hold:bench until:moon:full -- waits", 10)
    state, note = WN.runner_status([rec], ME8, NOW, resolve=lambda _k, _r: True)["bench"]
    assert state == "held"
    assert "moon:full unreadable" in note


def test_a_live_runner_wins_over_a_released_hold() -> None:
    items = [hold("h1", LEASE_HOLD, 30), hold("r1", "runner:bench the bench", 5)]
    got = WN.runner_status(items, ME8, NOW, resolve=answers({("lease", "320"): True}))
    assert got["bench"] == ("staffed", "#r1")


def _git(cwd, *args):
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
    }
    run = subprocess.run(
        ["git", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", *args],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    return run.stdout.strip()


@pytest.fixture
def hold_repo(tmp_path):
    """A branch with one own commit and one cherry-picked with `-x` from a side commit that is not an ancestor; a plan with one ticked and one open box."""
    _git(tmp_path, "init", "-q", "-b", "work")
    (tmp_path / "a").write_text("1\n", encoding="utf-8")
    _git(tmp_path, "add", "a")
    _git(tmp_path, "commit", "-q", "-m", "base")
    base = _git(tmp_path, "rev-parse", "HEAD")
    _git(tmp_path, "checkout", "-q", "-b", "side")
    (tmp_path / "b").write_text("1\n", encoding="utf-8")
    _git(tmp_path, "add", "b")
    _git(tmp_path, "commit", "-q", "-m", "side work")
    picked = _git(tmp_path, "rev-parse", "HEAD")
    (tmp_path / "c").write_text("1\n", encoding="utf-8")
    _git(tmp_path, "add", "c")
    _git(tmp_path, "commit", "-q", "-m", "side work not landed")
    unlanded = _git(tmp_path, "rev-parse", "HEAD")
    _git(tmp_path, "checkout", "-q", "work")
    _git(tmp_path, "cherry-pick", "-x", picked)
    plans = tmp_path / "agent" / "plans"
    plans.mkdir(parents=True)
    text = (
        "# PLAN\n\n## Boxes\n- [x] T1 [writer] the ticked box\n"
        "    (ticked) 2026-12-04T05:00:00Z by aaaa1111: commit:abc1234567 evidence\n"
        "- [ ] O1 [writer] the open box\n"
    )
    (plans / "PLAN-hold.md").write_text(text, encoding="utf-8")
    planrec = wlfix.import_wl("wl_planrec")
    return {
        "root": tmp_path,
        "base": base,
        "picked": picked,
        "unlanded": unlanded,
        "ticked": planrec.done_boxes(text)[0][3],
        "open": planrec.open_boxes(text)[0][3],
    }


def test_the_real_resolver_reads_a_commit_clause(hold_repo) -> None:
    resolve = WN.hold_resolver(hold_repo["root"], [], ME8)
    assert resolve("commit", hold_repo["base"])[0] is True
    assert resolve("commit", hold_repo["base"][:7])[0] is True
    # Not an ancestor, but a `cherry picked from commit` line on the branch names it.
    assert resolve("commit", hold_repo["picked"])[0] is True
    assert resolve("commit", hold_repo["picked"][:10])[0] is True
    assert resolve("commit", hold_repo["unlanded"])[0] is False
    assert resolve("commit", "0" * 40)[0] is False


def test_the_real_resolver_reads_an_item_clause(hold_repo) -> None:
    items = [
        item("ab12cd34", "x", "done"),
        item("ef56ab78", " ", "open"),
        item("0123abcd", "~", "t"),
    ]
    resolve = WN.hold_resolver(hold_repo["root"], items, ME8)
    assert resolve("item", "ab12cd34")[0] is True
    assert resolve("item", "#0123abcd")[0] is True
    assert resolve("item", "ef56ab78")[0] is False
    verdict, why = resolve("item", "99999999")
    assert verdict is None
    assert "99999999" in why


def test_the_real_resolver_reads_a_box_clause(hold_repo) -> None:
    resolve = WN.hold_resolver(hold_repo["root"], [], ME8)
    assert resolve("box", "PLAN-hold.md#%s" % hold_repo["ticked"])[0] is True
    assert resolve("box", "hold#%s" % hold_repo["ticked"])[0] is True
    assert resolve("box", "PLAN-hold.md#%s" % hold_repo["open"])[0] is False
    assert resolve("box", "PLAN-hold.md#00000000")[0] is None
    assert resolve("box", "PLAN-absent.md#%s" % hold_repo["ticked"])[0] is None


def test_the_real_resolver_reads_a_lease_clause_through_lease_landed(
    hold_repo, monkeypatch
) -> None:
    handover = wlfix.import_wl("wl_handover")
    asked = []

    def landed(_root, lease_id):
        asked.append(lease_id)
        return {"aaaa1111-320": True, "aaaa1111-321": False}.get(lease_id)

    monkeypatch.setattr(handover, "lease_landed", landed)
    monkeypatch.setattr(WN, "_lease_untouched", lambda _root, _lid: False)
    resolve = WN.hold_resolver(hold_repo["root"], [], "aaaa1111-full-session-id")
    assert resolve("lease", "320")[0] is True
    assert resolve("lease", "aaaa1111-321")[0] is False
    verdict, why = resolve("lease", "999")
    assert verdict is None
    assert "aaaa1111-999" in why
    assert resolve("lease", "320")[0] is True
    assert asked == ["aaaa1111-320", "aaaa1111-321", "aaaa1111-999"]


def test_a_lease_with_no_commit_yet_has_not_landed(hold_repo, monkeypatch) -> None:
    """`lease_landed` reads a freshly cut lease (clean, nothing unlanded) as True; a hold on it must not release before the writer commits."""
    handover = wlfix.import_wl("wl_handover")
    monkeypatch.setattr(handover, "lease_landed", lambda _root, _lid: True)
    monkeypatch.setattr(WN, "_lease_untouched", lambda _root, _lid: True)
    verdict, why = WN.hold_resolver(hold_repo["root"], [], ME8)("lease", "320")
    assert verdict is False
    assert "no commit" in why


def test_capacity_passes_the_real_resolver_and_names_the_session(hold_repo) -> None:
    root = hold_repo["root"]
    survey = root / "survey.md"
    survey.write_text(HOLD_SURVEY, encoding="utf-8")
    WN.append_round(root, ME8, str(survey), NOW - datetime.timedelta(minutes=10))
    closed = item("ab12cd34", "x", "the blocker")
    held = hold("h6", "runner-hold:bench until:item:ab12cd34 -- waits for the blocker", 30)
    runner = hold("r2", "runner:vm the fleet", 5)

    def cap(items):
        return WN.capacity(
            WN.read_rounds(root),
            ME8,
            root,
            items,
            2,
            set,
            now=NOW,
            sig_now=lambda: None,
            mem_gb=lambda: None,
            ready=list,
        )

    got = cap([closed, held, runner])
    assert got["who"] == ME8
    assert [(t["target"], t["state"]) for t in WN.unstaffed(got)] == [("bench", "released")]
    still_open = cap([{**closed, "state": " "}, held, runner])
    assert WN.unstaffed(still_open) == []


# ---- cluster holds (worklist #eac658ed): a cluster that cannot start takes a checkable hold ----------
#
# Since an open note no longer staffs a cluster, the `ready-unstaffed` check ordered writers for a cluster another lease owned, forever: `runner-hold:CL-RV5-29184be1 until:lease:d778be9d-207 -- ...` never parsed. The same grammar now holds a cluster, and a held cluster leaves `free`.

CLUSTER_HOLD = "runner-hold:CL-A until:lease:d778be9d-207 -- lease d778be9d-207 owns src/a.py"


def cluster_cap(hold_repo, items, resolve, verdict=lambda: {"verdict": "build"}):
    # The real verdict reads the host's free disk and load (a `drain` under 60 GB free held every cluster here), so the hold cases pin it to `build`.
    root = hold_repo["root"]
    survey = root / "survey.md"
    survey.write_text(HOLD_SURVEY, encoding="utf-8")
    WN.append_round(root, ME8, str(survey), NOW - datetime.timedelta(minutes=10))
    return WN.capacity(
        WN.read_rounds(root),
        ME8,
        root,
        items,
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        ready=list,
        resolve=resolve,
        agents=set,
        bound=set,
        verdict=verdict,
    )


def test_a_cluster_hold_parses_with_the_until_grammar() -> None:
    assert WN.hold_tokens(CLUSTER_HOLD) == [
        ("CL-A", [("lease", "d778be9d-207")], "lease d778be9d-207 owns src/a.py")
    ]
    ready = "runner-hold:READY-rmcp-docs until:item:#95b48c31 -- not doable in a lease"
    assert WN.hold_tokens(ready) == [
        ("READY-rmcp-docs", [("item", "95b48c31")], "not doable in a lease")
    ]


def test_a_cluster_word_that_is_no_cluster_id_parses_as_a_named_hold_but_holds_no_cluster() -> None:
    """Item #4eac7404: any `runner-hold:<name>` parses, so `cluster-a` is a named hold; it is no cluster id, so it never leaves a cluster out of `free`. A name ending in `-` is still no name."""
    assert WN.hold_tokens("runner-hold:cluster-a -- no such target") == [
        ("cluster-a", [], "no such target")
    ]
    status = WN.runner_status([hold("h9", "runner-hold:cluster-a -- no such target", 10)], ME8, NOW)
    assert status == {"cluster-a": ("held", "#h9: no such target")}
    assert WN.held_cluster_ids(status) == {}
    assert WN.hold_tokens("runner-hold:CL- -- an empty id") == []


def test_a_held_cluster_leaves_free(hold_repo) -> None:
    items = [hold("h7", CLUSTER_HOLD, 30)]
    got = cluster_cap(hold_repo, items, answers({("lease", "d778be9d-207"): False}))
    assert [cl["id"] for cl in got["free"]] == ["CL-B"]
    assert list(got["held_clusters"]) == ["CL-A"]
    assert "lease d778be9d-207 owns src/a.py" in got["held_clusters"]["CL-A"]
    assert [c["id"] for c in WN.staffing_clusters(got)] == ["CL-B"]


def test_control_with_no_hold_both_clusters_are_free(hold_repo) -> None:
    got = cluster_cap(hold_repo, [], answers({}))
    assert [cl["id"] for cl in got["free"]] == ["CL-A", "CL-B"]
    assert got["held_clusters"] == {}


def test_a_released_cluster_hold_puts_the_cluster_back(hold_repo) -> None:
    items = [hold("h7", CLUSTER_HOLD, 30)]
    got = cluster_cap(hold_repo, items, answers({("lease", "d778be9d-207"): True}))
    assert [cl["id"] for cl in got["free"]] == ["CL-A", "CL-B"]
    assert got["held_clusters"] == {}


def test_a_prose_cluster_hold_expires_after_hold_max_min(hold_repo) -> None:
    prose = "runner-hold:CL-A -- another lease owns src/a.py"
    young = cluster_cap(hold_repo, [hold("h8", prose, WN.HOLD_MAX_MIN - 1)], answers({}))
    assert [cl["id"] for cl in young["free"]] == ["CL-B"]
    old = cluster_cap(hold_repo, [hold("h8", prose, WN.HOLD_MAX_MIN + 1)], answers({}))
    assert [cl["id"] for cl in old["free"]] == ["CL-A", "CL-B"]


def test_a_cluster_hold_leaves_the_live_targets_alone() -> None:
    items = [hold("h7", CLUSTER_HOLD, 30)]
    cap = hold_cap(items, answers({("lease", "d778be9d-207"): False}))
    assert {t["target"] for t in cap["targets"]} == set(WN.LIVE_TARGETS)
    assert (
        WN.runner_status(items, ME8, NOW, resolve=answers({("lease", "d778be9d-207"): False}))[
            "CL-A"
        ][0]
        == "held"
    )


def test_add_still_warns_about_a_cluster_hold_with_no_until() -> None:
    msgs = wlfix.import_wl("worklist_messages")
    refusal, warnings = WCLI.hold_problems(
        "runner-hold:CL-A -- another lease owns src/a.py", answers({})
    )
    assert refusal == ""
    assert warnings == [msgs.CLI_HOLD_NO_UNTIL % "CL-A"]


def test_control_add_does_not_warn_about_a_cluster_hold_with_until() -> None:
    refusal, warnings = WCLI.hold_problems(
        CLUSTER_HOLD, answers({("lease", "d778be9d-207"): (False, "")})
    )
    assert (refusal, warnings) == ("", [])


def test_parse_survey_keeps_each_clusters_files() -> None:
    clusters, _table = WN.parse_survey(HOLD_SURVEY)
    assert [(c["id"], c["files"]) for c in clusters] == [
        ("CL-A", "src/a.py, src/a_test.py"),
        ("CL-B", "src/b.py."),
    ]


def order_cap(items=(), resolve=None, mem_room=None):
    clusters, _table = WN.parse_survey(HOLD_SURVEY)
    cap = hold_cap(list(items), resolve)
    cap.update(free=clusters, mem_room=mem_room, mem_gb=None if mem_room is None else 9.0)
    return cap


def test_staffing_order_names_each_cluster_each_target_and_the_two_exits() -> None:
    order = WN.staffing_order(order_cap())
    lines = order.splitlines()
    assert lines[0].startswith("STAFF READY WORK: 2 cluster(s) and 2 live target(s)")
    assert "round r1" in lines[0]
    assert "/tmp/s.md" in lines[0]
    assert "  - CL-A a1a1a1a1: " in order
    assert "    files: src/a.py, src/a_test.py" in order
    assert "  - CL-B b1b1b1b1: " in order
    assert "    files: src/b.py." in order
    assert order.count("./run.sh worktree lease") == 2
    assert (
        "  - bench: 3 startable box(es); "
        "./run.sh worktree proof cycle --me aaaa1111 --targets bench" in order
    )
    assert "--targets vm" in order
    assert "`runner:<target>`" in order
    assert "`runner-hold:<target> until:<clause>[,<clause>] -- <reason>`" in order
    for clause in ("lease:<id>", "commit:<sha>", "item:<id>", "box:<plan>#<sig8>"):
        assert clause in order


def test_staffing_order_is_empty_once_everything_is_staffed_or_held() -> None:
    items = [
        hold("r1", "runner:bench the bench", 5),
        hold("h7", "runner-hold:vm until:lease:320 -- waits", 5),
    ]
    cap = order_cap(items, answers({("lease", "320"): False}))
    cap["free"] = []
    assert WN.staffing_order(cap) == ""
    assert WN.staffing_subject(cap) == {"clusters": [], "targets": []}
    released = order_cap(items, answers({("lease", "320"): True}))
    released["free"] = []
    assert WN.staffing_subject(released) == {"clusters": [], "targets": ["vm"]}
    assert WN.staffing_order(released).startswith(
        "STAFF READY WORK: 0 cluster(s) and 1 live target"
    )


def test_staffing_order_caps_the_clusters_by_the_memory_room() -> None:
    one = WN.staffing_order(order_cap(mem_room=1))
    assert "CL-A" in one
    assert "  - CL-B" not in one
    assert "host memory" in one
    assert WN.staffing_subject(order_cap(mem_room=1))["clusters"] == ["CL-A"]
    none = order_cap(mem_room=0)
    assert WN.staffing_subject(none) == {"clusters": [], "targets": ["bench", "vm"]}


def test_staffing_order_takes_the_session_from_the_argument_first() -> None:
    order = WN.staffing_order(order_cap(), me8="bbbb2222")
    assert "--me bbbb2222" in order
    assert "aaaa1111" not in order


def test_a_collected_lease_older_than_a_known_one_reads_as_landed(hold_repo, monkeypatch) -> None:
    """Measured 2026-12-04: lease d778be9d-331 had landed and its tree and record were collected, so `lease_landed` answered None and a hold on it could never release. Only the collector removes a lease, and it keeps any tree with an unlanded commit or a dirty path, so a lease this session numbered below one still on record, with no tree and no record left, has landed. Control: a number above every known one is a lease that does not exist yet."""
    handover = wlfix.import_wl("wl_handover")
    worktrees = wlfix.import_wl("wl_worktrees")
    world = {"leases": {"aaaa1111-334": {}}, "records": {"aaaa1111-333": {}}, "dirs": []}
    monkeypatch.setattr(handover, "lease_landed", lambda _root, _lid: None)
    monkeypatch.setattr(worktrees, "read_world", lambda _root: world)
    resolve = WN.hold_resolver(hold_repo["root"], [], ME8)
    assert resolve("lease", "331")[0] is True
    assert resolve("lease", "335")[0] is None
    assert resolve("lease", "bbbb2222-331")[0] is None
    handover.UNREADABLE["aaaa1111-330"] = "OSError: unreadable"
    try:
        verdict, why = resolve("lease", "330")
    finally:
        handover.UNREADABLE.pop("aaaa1111-330", None)
    assert verdict is None
    assert "OSError: unreadable" in why


def test_a_collected_lease_whose_landing_still_runs_is_not_landed(hold_repo, monkeypatch) -> None:
    """27b482dc.1: the collected path of `_read_lease` answers through `_not_while_landing` too. A land-queue entry that still runs over a collected lease makes the clause False; control: with no entry running, the same lease reads as landed."""
    handover = wlfix.import_wl("wl_handover")
    monkeypatch.setattr(handover, "lease_landed", lambda _root, _lid: None)
    monkeypatch.setattr(WN, "_lease_collected", lambda _root, _lid: True)
    monkeypatch.setattr(WN, "_landed", lambda _root, _lid: (True, "commit:abc"))
    monkeypatch.setattr(WN, "landing_entry", lambda _root, _lid: 1254)
    verdict, why = WN._read_lease(hold_repo["root"], ME8, "aaaa1111-340")
    assert verdict is False
    assert "land-queue entry 1254" in why
    monkeypatch.setattr(WN, "landing_entry", lambda _root, _lid: None)
    assert WN._read_lease(hold_repo["root"], ME8, "aaaa1111-340") == (True, "commit:abc")


def test_a_collected_harness_lease_named_by_a_landed_commit_reads_landed(
    hold_repo, monkeypatch
) -> None:
    """2026-12-17: lease agent-a406bba01d6371011 landed (2524b589c4) and was collected; with no record and no number, `_lease_collected` cannot vouch for it and the bench hold on it starved as unreadable. A landed commit naming the lease now reads as landed; control: with no such commit the clause stays unreadable."""
    handover = wlfix.import_wl("wl_handover")
    monkeypatch.setattr(handover, "lease_landed", lambda _root, _lid: None)
    monkeypatch.setattr(WN, "_lease_collected", lambda _root, _lid: False)
    monkeypatch.setattr(WN, "landing_entry", lambda _root, _lid: None)
    monkeypatch.setattr(WN, "_lease_landed_sha", lambda _root, _lid: "2524b589c4ba")
    assert WN._read_lease(hold_repo["root"], ME8, "agent-a406bba01d6371011") == (
        True,
        "commit:2524b589c4ba",
    )
    monkeypatch.setattr(WN, "_lease_landed_sha", lambda _root, _lid: "")
    verdict, why = WN._read_lease(hold_repo["root"], ME8, "agent-a406bba01d6371011")
    assert verdict is None
    assert "no such lease is known" in why


# ---- review findings on c072dbab and dd8ff8db -----------------------------------------------------

CLI = wlfix.import_wl("wl_cli")


def test_the_compiled_flag_alone_does_not_buy_the_copy_bypass(tmp_path) -> None:
    """c072dbab.1: a compiled round may hold an earlier round's bytes only as the compiler's own output, the survey embedding the state_sig the round records. `compiled: true` over a file that embeds another state_sig, or none, is refused like any copy."""
    items, reviews, reports = fixture_world()

    def start(name, text, **kw):
        path = write_survey(tmp_path / "wn" / name, text, NOW)
        return WN.start_round(
            tmp_path,
            ME8,
            str(path),
            NOW,
            items,
            reviews,
            lambda _s: reports,
            sig_now=lambda: QUEUE,
            **kw,
        )

    fields = {"compiled": True, "skip": False, "state_sig": SIG_A, "same_as": None}
    start("a.md", SURVEY_TEXT, compiled=fields)
    # The same bytes, which embed no state_sig, passed as a compiled round.
    with pytest.raises(WN.CopiedSurveyError):
        start("b.md", SURVEY_TEXT, compiled=fields)
    # Bytes that embed another state_sig than the round records.
    start("c.md", compiled_text(SIG_B), compiled={**fields, "state_sig": SIG_B})
    with pytest.raises(WN.CopiedSurveyError):
        start("d.md", compiled_text(SIG_B), compiled=fields)
    assert len(WN.read_rounds(tmp_path)) == 2
    # CONTROL: the compiler's own output for the recorded state is taken, skip or not (the judged round after the skip cap holds the same bytes).
    start("e.md", compiled_text(SIG_B), compiled={**fields, "state_sig": SIG_B})
    start("f.md", compiled_text(SIG_B), compiled={**fields, "state_sig": SIG_B, "skip": True})
    assert len(WN.read_rounds(tmp_path)) == 4


def test_the_skip_judgment_calls_the_queue_reader_with_both_arguments(
    tmp_path, monkeypatch
) -> None:
    """c072dbab.2: `due` and `round_fields` call `current_queue_sig(root, records)` as `start_round` does, so a stub (or a reader) that requires the second argument works in every caller."""
    seen = []

    def reader(root, records):
        seen.append((root, records))
        return QUEUE

    monkeypatch.setattr(WN, "current_queue_sig", reader)
    rows = compiled_rounds(tmp_path, 1)
    assert WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)[0] is False
    assert WN.round_fields(tmp_path, ME8, SIG_A, NOW, rows=rows)["skip"] is True
    assert seen
    assert set(seen) == {(tmp_path, None)}


def test_a_queue_read_that_raises_is_unknown_and_counts_as_moved(tmp_path, monkeypatch) -> None:
    """c072dbab.3: an exception from the queue read does not leave `due` or `round_fields`; the signature is unknown, so the skip row does not count and the next round is not a skip."""

    def boom(_root, _records):
        raise RuntimeError("the queue is unreadable")

    monkeypatch.setattr(WN, "current_queue_sig", boom)
    rows = compiled_rounds(tmp_path, 1, step=WINDOW_STEP_SEC)
    assert judge_last(tmp_path, rows) == WN.WHY_SKIP_MOVED
    fires, facts = WN.due(rows, ME8, NOW, 4, DEV, root=tmp_path)
    assert fires
    assert WN.WHY_SKIP_MOVED in WN.due_fields(facts, ME8)["last"]
    normal = compiled_rounds(tmp_path / "normal", 0)
    assert WN.round_fields(tmp_path / "normal", ME8, SIG_A, NOW, rows=normal)["skip"] is False
    # CONTROL: the same rows with a reader that answers the recorded signature.
    monkeypatch.setattr(WN, "current_queue_sig", lambda _root, _records: QUEUE)
    assert judge_last(tmp_path, rows) == ""
    assert WN.round_fields(tmp_path / "normal", ME8, SIG_A, NOW, rows=normal)["skip"] is True


FX_LIVE = "- [ ] L2 [hostinger] run the timer once on the machine\n"
FX_HELD = "- [ ] W9 [writer] the summary in `docs/fx/w9.py`. Depends on: L2\n"


def test_a_dry_run_writes_no_armed_brief_draft(wl) -> None:
    """dd8ff8db.1: `--dry-run` writes the survey and the UNSURE file and nothing else; the armed brief drafts of the held clusters are the recorded round's."""
    fx_plan(wl, FX_OPERATOR, FX_LIVE, FX_HELD)
    got, a = survey_cli(wl, "a.md", "--dry-run")
    assert got.rc == 0, got.err
    assert a.is_file()
    assert not a.with_name("a-armed").exists()
    assert not (wl.proj / WN.LEDGER_REL).exists()
    # CONTROL: the same state recorded writes the drafts, so the fixture does hold a held cluster.
    got, b = survey_cli(wl, "b.md")
    assert got.rc == 0, got.err
    assert list(b.with_name("b-armed").glob("*.md")), got.out


def test_a_recorded_round_writes_its_pins_file_and_each_draft_quotes_a_pins_line(wl) -> None:
    """WC3: the round writes `<survey stem>-pins.json` before any writer starts, and every armed brief draft carries a `Pins:` line; a dry run writes neither."""
    fx_plan(wl, FX_OPERATOR, FX_LIVE, FX_HELD)
    got, a = survey_cli(wl, "a.md", "--dry-run")
    assert got.rc == 0, got.err
    assert not a.with_name("a-pins.json").exists()
    got, b = survey_cli(wl, "b.md")
    assert got.rc == 0, got.err
    assert b.with_name("b-pins.json").is_file()
    assert "pins: " in got.out
    drafts = list(b.with_name("b-armed").glob("*.md"))
    assert drafts
    assert all("\nPins: " in d.read_text(encoding="utf-8") for d in drafts)


def test_plan_words_over_an_unreadable_queue_fail_the_round(wl) -> None:
    """dd8ff8db.2: with plan words given, a QUEUE.md that cannot be read is an error, not an empty plan list: nothing compiles, no round is recorded, and the cadence check is not cleared."""
    fx_plan(wl, FX_OPERATOR)
    assert CLI._survey_plans(wl.proj, ()) is None
    assert CLI._survey_plans(wl.proj, ["fx"]) == ["agent/plans/PLAN-fx.md"]
    queue = wl.proj / "agent" / "plans" / "QUEUE.md"
    text = queue.read_text(encoding="utf-8")
    queue.unlink()
    queue.mkdir()
    try:
        with pytest.raises(IsADirectoryError):
            CLI._survey_plans(wl.proj, ["fx"])
        got, _a = survey_cli(wl, "a.md", "fx")
        assert got.rc == 1, (got.rc, got.out, got.err)
        assert "IsADirectoryError" in got.err, got.err
        assert not (wl.proj / WN.LEDGER_REL).exists()
    finally:
        queue.rmdir()
        queue.write_text(text, encoding="utf-8")
    # CONTROL: the readable queue compiles the named plan and records the round.
    got, _b = survey_cli(wl, "b.md", "fx")
    assert got.rc == 0, got.err
    assert len(ledger_rows(wl)) == 1


def test_start_round_takes_the_seeds_its_survey_was_compiled_from(tmp_path) -> None:
    """dd8ff8db.3: on a rerun onto the same survey path the verb hands `start_round` the seeds of the wider window, so the row's `seed_count` and the seeds file are the survey's own; without them the row kept the count of its narrower window."""
    items, reviews, reports = fixture_world()
    path = write_survey(tmp_path / "wn" / "a.md", compiled_text(), NOW)
    fields = {"compiled": True, "skip": False, "state_sig": SIG_A, "same_as": None}
    wide = WN.collect_seeds(items, reviews, reports, ME8, SINCE)
    assert len(wide) == 3
    row, text = WN.start_round(
        tmp_path,
        ME8,
        str(path),
        NOW,
        items,
        reviews,
        lambda _s: [],
        sig_now=lambda: QUEUE,
        compiled=fields,
        seeds_since=(wide, SINCE),
    )
    assert row["seed_count"] == 3
    assert WN.read_rounds(tmp_path)[-1]["seed_count"] == 3
    assert pathlib.Path(row["seeds"]).read_text(encoding="utf-8") == text
    assert text == WN.render_seeds(wide, row["round"], ME8, SINCE)
    # CONTROL: without the pair the round reads its own window, here one with no report.
    other = write_survey(tmp_path / "wn" / "b.md", compiled_text(SIG_B), NOW)
    row, _text = WN.start_round(
        tmp_path,
        ME8,
        str(other),
        NOW,
        items,
        reviews,
        lambda _s: [],
        sig_now=lambda: QUEUE,
        compiled={**fields, "state_sig": SIG_B},
    )
    assert row["seed_count"] < 3


def test_a_rerun_onto_the_same_path_records_the_seed_count_of_its_seeds_file(wl) -> None:
    """dd8ff8db.3 through the verb: the second run's row counts the seeds its seeds file lists."""
    fx_plan(wl, FX_OPERATOR)
    blocker = wl.cli("--add", wlfix.ME, "--id-only", "(%s) the blocker" % wlfix.ME).out.strip()
    assert (
        wl.cli("--add", wlfix.ME, "(%s) rerun the drill BLOCKED_BY:#%s" % (wlfix.ME, blocker)).rc
        == 0
    )
    assert (
        wl.cli("--tick", wlfix.ME, blocker, "the blocker closed, exit 0 nocommit:research").rc == 0
    )
    first, _a = survey_cli(wl, "a.md")
    assert first.rc == 0, first.err
    again, _a = survey_cli(wl, "a.md")
    assert again.rc == 0, again.err
    one, two = ledger_rows(wl)
    assert one["seed_count"] >= 1, "SETUP: the fixture produced no seed: %s" % first.out
    listed = pathlib.Path(two["seeds"]).read_text(encoding="utf-8").count("\n- [S")
    assert two["seed_count"] == listed == one["seed_count"]


def _lease_commit(root, name, trailer):
    (root / name).write_text("1\n", encoding="utf-8")
    _git(root, "add", name)
    _git(root, "commit", "-q", "-m", "fix: %s\n\n%s" % (name, trailer))
    return _git(root, "rev-parse", "HEAD")


def _tick_line(order):
    line = next(x for x in order.splitlines() if "close the hold:" in x)
    return line.split("'", 1)[1].rsplit("'", 1)[0]


def test_a_released_lease_hold_prints_a_close_line_that_names_the_landed_commit(
    hold_repo, monkeypatch
) -> None:
    """2026-12-07 misfire: the close line read `'until lease:<id> landed, hold released'`, which names no commit, so `--tick` refused the very line the hook printed. The landed commit (the `Lease: <id>` trailer the lander stamps) rides the line, and `--tick`'s own commit-ref reader accepts it."""
    landed = _lease_commit(hold_repo["root"], "l1", "Lease: aaaa1111-320\nWriter-Agent: lead")
    # A neighbour lease whose id shares the prefix, and a `Depends-On-Lease:` line, are not it.
    _lease_commit(hold_repo["root"], "l2", "Depends-On-Lease: aaaa1111-320\nLease: aaaa1111-3201")
    handover = wlfix.import_wl("wl_handover")
    monkeypatch.setattr(handover, "lease_landed", lambda _root, _lid: True)
    monkeypatch.setattr(WN, "_lease_untouched", lambda _root, _lid: False)
    resolve = WN.hold_resolver(hold_repo["root"], [], "aaaa1111-full-session-id")
    assert resolve("lease", "320") == (True, "commit:%s" % landed[:12])
    items = [hold("h1", LEASE_HOLD, 300)]
    order = WN.staffing_order(hold_cap(items, resolve))
    evidence = _tick_line(order)
    assert evidence == "until lease:320 landed (commit:%s), hold released" % landed[:12]
    cli = wlfix.import_wl("wl_cli")
    assert cli.commit_ref_problem(hold_repo["root"], evidence) is None
    ck = wlfix.import_wl("wl_checks")
    assert ck.completion_evidence(hold_repo["root"], evidence)


def test_control_a_released_lease_hold_with_no_landed_commit_still_orders_the_target(
    hold_repo, monkeypatch
) -> None:
    """Silent control: no commit carries the trailer (landed under another sha). The hold is still released, the target still ordered staffed, and the close line names what it lacks instead of printing a line `--tick` refuses as if it were ready."""
    handover = wlfix.import_wl("wl_handover")
    monkeypatch.setattr(handover, "lease_landed", lambda _root, _lid: True)
    monkeypatch.setattr(WN, "_lease_untouched", lambda _root, _lid: False)
    resolve = WN.hold_resolver(hold_repo["root"], [], "aaaa1111-full-session-id")
    assert resolve("lease", "320")[0] is True
    cap = hold_cap([hold("h1", LEASE_HOLD, 300)], resolve)
    assert [t["target"] for t in WN.unstaffed(cap)] == ["bench", "vm"]
    order = WN.staffing_order(cap)
    assert "close the hold:" in order
    assert "commit:<landed sha>" in _tick_line(order)


RF_SESSION = "d778be9d-0000-0000-0000-000000000000"
RF_SURVEY = """# s

## 1. Plan tables

| sig8 | box |
|---|---|
| a1a1a1a1 | x |

## 4. CODE boxes clustered by shared files

### Startable now

| id | plan | boxes (sig8) | unlock | Owns (files) | accept |
|---|---|---|---|---|---|
| CL-RF1 | review findings (box none) | 17dbf8ad 17dbf8ad.1, 17e4b410 17e4b410.1, 1a700145 1a700145.1 | none | the files the findings name | one `--review-mark` per finding |
"""
RF_ADD = "(d778be9d) review cluster review findings %s (cross-OS procfs scope too wide), writer in lease d778be9d-1130"


def _folded(add_text, closed=False):
    """The record the store folds from an add with the ids in its text, then a lease to an agent and no later note (the shape of worklist item #8c0c3377 on 2026-12-08)."""
    store = wlfix.import_wl("wl_store")
    base = datetime.datetime.now(datetime.UTC).replace(microsecond=0)

    def at(minutes):
        return (base + datetime.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")

    events = [
        {
            "ev": "add",
            "id": "8c0c3377",
            "s": " ",
            "o": RF_SESSION,
            "t": add_text,
            "at": at(0),
        },
        {
            "ev": "lease",
            "id": "8c0c3377",
            "w": "agent1",
            "worker": "agent1",
            "at": at(1),
        },
    ]
    if closed:
        events.append({"ev": "state", "id": "8c0c3377", "s": "x", "note": "", "at": at(2)})
    records = store._fold_events(events)[0]
    return list(records.values())


def _rf_cluster():
    clusters, _sigs = WN.parse_survey(RF_SURVEY)
    assert [c["id"] for c in clusters] == ["CL-RF1"]
    return clusters[0]


def _rf_staffed(items):
    cluster = _rf_cluster()
    since = WN.C.parse_stamp("2026-12-08T12:00:00Z")
    staffed = WN.review_staffed(items, RF_SESSION, since)
    return WN.review_cluster_staffed(staffed, items, RF_SESSION, cluster, ["CL-RF1"])


def test_an_in_flight_item_naming_every_finding_id_in_its_add_text_staffs_the_review_cluster() -> (
    None
):
    items = _folded(RF_ADD % "17e4b410.1 17dbf8ad.1 1a700145.1")
    assert items[0]["state"] == ">"
    assert items[0]["lastnote"] == ""
    assert _rf_staffed(items) is True


def test_control_an_item_naming_only_some_of_the_finding_ids_does_not_staff_it() -> None:
    assert _rf_staffed(_folded(RF_ADD % "17e4b410.1 17dbf8ad.1")) is False


def test_control_a_closed_item_naming_every_finding_id_does_not_staff_it() -> None:
    assert _rf_staffed(_folded(RF_ADD % "17e4b410.1 17dbf8ad.1 1a700145.1", closed=True)) is False


def test_capacity_and_the_shared_decision_agree_on_the_same_items(tmp_path) -> None:
    """The hook's `capacity` reads the cluster through the same function, so a staffed cluster is not in its free list."""
    survey = tmp_path / "survey.md"
    survey.write_text(RF_SURVEY, encoding="utf-8")
    now = datetime.datetime(2026, 12, 8, 13, 0, tzinfo=datetime.UTC)
    rows = [
        {
            "round": "feedf00d",
            "session": RF_SESSION,
            "at": "2026-12-08T12:58:00Z",
            "survey": str(survey),
        }
    ]

    def free(items):
        facts = WN.capacity(
            rows,
            RF_SESSION,
            str(tmp_path),
            items,
            2,
            set,
            now=now,
            sig_now=lambda: None,
            mem_gb=lambda: None,
            agents=lambda: {"agent1"},
            bound=set,
        )
        return [c["id"] for c in facts["free"]]

    assert free(_folded(RF_ADD % "17e4b410.1 17dbf8ad.1 1a700145.1")) == []
    assert free(_folded(RF_ADD % "17e4b410.1")) == ["CL-RF1"]


def _plan_header(root, name, owns, concurrency="parallel -- disjoint writers"):
    path = pathlib.Path(root) / "agent" / "plans" / name
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "# PLAN: %s\n\nStatus: approved\nConcurrency: %s\nOwns: %s\n\n## Boxes\n"
        % (name, concurrency, owns),
        encoding="utf-8",
    )


PLAN_STEER_CLUSTERS = [
    {"id": "CL-OVER", "sigs": ["61616161"], "head": "plan-o O1", "files": "packages/cli/src/x.ts"},
    {"id": "CL-FREE", "sigs": ["62626262"], "head": "plan-f F1", "files": "packages/www/src/y.ts"},
]


def _plan_steered(tmp_path, live):
    planconc = wlfix.import_wl("wl_planconc")
    _plan_header(tmp_path, "PLAN-live.md", "packages/cli/**")
    facts: dict = {}
    got = WN.steer_free(
        facts,
        list(PLAN_STEER_CLUSTERS),
        tmp_path,
        wlfix.ME,
        [],
        {},
        red=dict,
        overlap=lambda _clusters: {},
        plans_live=lambda: planconc.LivePlans(live),
    )
    return [c["id"] for c in got], facts


def test_a_cluster_a_live_plan_owns_is_dropped_and_the_free_one_listed(tmp_path):
    """Worklist item #5fdb441a: the survey drops the cluster `block_plan_concurrency` would refuse on a live plan's Owns, so the refusal happens before the start."""
    ids, facts = _plan_steered(tmp_path, {"PLAN-live.md": ["writer a1 (general-purpose)"]})
    assert ids == ["CL-FREE"], facts
    assert [row["id"] for row in facts["plan_steered"]] == ["CL-OVER"]
    assert "packages/cli/**" in facts["plan_steered"][0]["plans"]


def test_with_no_live_plan_both_clusters_are_listed(tmp_path):
    """Control of the test above: the same clusters with no live plan are both offered."""
    ids, facts = _plan_steered(tmp_path, {})
    assert ids == ["CL-OVER", "CL-FREE"], facts
    assert facts.get("plan_steered") == []


def test_an_agent_named_lease_parses_as_a_lease_clause() -> None:
    """A writer's lease named by the harness (`agent-<hex>`) is a lease clause, not an unknown one: refusing it left a cluster whose first part sat in such a lease with no checkable hold (2026-12-09)."""
    hold = (
        "runner-hold:CL-P until:lease:agent-a8a5588d30ea5caf7 -- the first part lands in that lease"
    )
    assert WN.hold_tokens(hold) == [
        ("CL-P", [("lease", "agent-a8a5588d30ea5caf7")], "the first part lands in that lease")
    ]
    assert WN.parse_until("lease:agent-zz") == [(WN.UNTIL_UNKNOWN, "lease:agent-zz")]


def _raising_verdict():
    raise RuntimeError("verdict module broken")


def test_control_a_drain_verdict_holds_every_cluster(hold_repo) -> None:
    got = cluster_cap(
        hold_repo, [], answers({}), verdict=lambda: {"verdict": "drain", "reasons": ["low disk"]}
    )
    assert got["free"] == []


def test_control_an_unknown_verdict_holds_nothing(hold_repo) -> None:
    got = cluster_cap(hold_repo, [], answers({}), verdict=lambda: {"verdict": "unknown"})
    assert [cl["id"] for cl in got["free"]] == ["CL-A", "CL-B"]


def test_control_a_verdict_read_that_raises_holds_every_cluster(hold_repo) -> None:
    got = cluster_cap(hold_repo, [], answers({}), verdict=_raising_verdict)
    assert got["free"] == []
    assert "verdict module broken" in got["steer_error"]


# ---- a hold that lapsed by age while its clause is open (retro of 2026-12-31, section 5) ----------


def _demand_over(hold_repo, items, level="proof"):
    root = hold_repo["root"]
    survey = root / "survey.md"
    survey.write_text(HOLD_SURVEY, encoding="utf-8")
    WN.append_round(root, ME8, str(survey), NOW - datetime.timedelta(minutes=10))
    model = WN.capacity(
        WN.read_rounds(root),
        ME8,
        root,
        items,
        2,
        set,
        now=NOW,
        sig_now=lambda: None,
        mem_gb=lambda: None,
        ready=list,
    )
    # One startable hand-run check on bench, whatever the survey's drill cell says.
    for row in model["targets"]:
        row["drill"] = 1 if row["target"] == "bench" else 0
    checks = wlfix.import_wl("wl_checks")
    return checks.staffing_demand(model, level, None, ME8)


RENEWED = "runner-hold:bench until:item:ab12cd34 -- %s"


def test_a_hold_lapsed_by_age_is_named_with_the_line_that_renews_it(hold_repo) -> None:
    blocker = hold("ab12cd34", "the blocker", 3000)
    lapsed = hold("h7", RENEWED % "waits for the blocker", 25 * 60)
    for level in ("proof", "on"):
        got = _demand_over(hold_repo, [blocker, lapsed], level)
        assert got is not None
        assert "#h7" in got["text"], got["text"]
        line = "worklist.py --update %s h7 '%s'" % (ME8, RENEWED % "<reason as of now>")
        assert line in got["text"], got["text"]
    # The printed note renews the old item: no new one is needed, and the demand is gone.
    renewed = {**lapsed, "upd": ago(1), "lastnote": RENEWED % "still open today"}
    status = WN.runner_status(
        [blocker, renewed], ME8, NOW, resolve=answers({("item", "ab12cd34"): False})
    )
    assert status["bench"][0] == "held"
    assert _demand_over(hold_repo, [blocker, renewed]) is None


def test_control_a_lapsed_hold_whose_clause_is_met_or_that_is_prose_prints_no_renewal(
    hold_repo,
) -> None:
    met = [
        hold("ab12cd34", "the blocker", 3000, state="x"),
        hold("h7", RENEWED % "waits for the blocker", 25 * 60),
    ]
    prose = [hold("h8", "runner-hold:bench -- busy", 25 * 60)]
    unread = [hold("h9", RENEWED % "waits for an item nobody knows", 25 * 60)]
    for items in (met, prose, unread):
        got = _demand_over(hold_repo, items)
        assert got is not None
        assert "--update" not in got["text"], got["text"]


def test_control_a_lapsed_hold_of_a_target_that_is_not_asked_for_is_not_named(hold_repo) -> None:
    items = [
        hold("ab12cd34", "the blocker", 3000),
        hold("h7", (RENEWED % "waits").replace(":bench", ":hostinger"), 25 * 60),
    ]
    got = _demand_over(hold_repo, items)
    assert got is not None
    assert "h7" not in got["text"], got["text"]
