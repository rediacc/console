"""The judge is told which remaining items are finished in a lease and which wait on an open blocker (agent/plans/PLAN-stop-hook-retro-20261117.md R20261117.2).

  finished_in_lease  On 2026-11-17 the judge ordered W2.3, W2.4 and W10 four times (18:22:18 to 19:36:43) while their work sat committed in finished writers' lease trees. The survey cache (state_doc["worktrees"]) already held those trees; `_judge_facts` now joins it on `agent-<worker>` for every worker an item was leased to.
  blocked            The W2.6 item was ordered three times (17:39:09, 18:00:30, 18:03:58) while it carried BLOCKED_BY:#bd56a02f on a live lease. `_judge_facts` now names every open blocker of a remaining item, `[>]` included, with the note that introduced the token when the fold keeps it.

Each fact has its control that must stay silent.
"""

from __future__ import annotations

import datetime
import inspect

import pytest

from rediacc_hooks.tests import wlfix

J = wlfix.import_wl("wl_judge")
CK = wlfix.import_wl("wl_checks")
M = wlfix.import_wl("worklist_messages")

ME = wlfix.ME
PAST = "a79c195310d47dda4"
CURRENT = "b03d49xpf"
LEASE = "agent-" + PAST
SHAS = ["3f1c2a9b7d" + "0" * 30, "8e04b1c5aa" + "1" * 30]
W_ITEM = {
    "id": "042aa19e",
    "state": ">",
    "owner": ME,
    "worker": CURRENT,
    "lease_workers": [PAST, CURRENT],
    "text": "W2.3 ee3be061 hash contract",
}
CACHE = {LEASE: {"dirty": 0, "commits": {"console": SHAS}, "sig": "s"}}
BLOCKER = {
    "id": "bd56a02f",
    "state": " ",
    "owner": ME,
    "basetext": "W2.3+W2.5 and W2.4 on one tree",
    "text": "W2.3+W2.5 and W2.4 on one tree",
}
BLOCKED = {
    "id": "f0da7369",
    "state": ">",
    "owner": ME,
    "worker": "c1c1c1c1x",
    "text": "W2.6 drop the hand edits  BLOCKED_BY:#bd56a02f",
    "basetext": "W2.6 drop the hand edits",
    "blocked_note": "W2.6 needs W2.3+W2.5 and W2.4 on one tree BLOCKED_BY:#bd56a02f",
}


@pytest.fixture(autouse=True)
def _clean_failures():
    CK.READ_FAILURES.clear()
    yield
    CK.READ_FAILURES.clear()


def facts(recs, worktrees=None, by_id=None, hold="vm:check"):
    return CK._judge_facts(
        ME,
        recs,
        [],
        "/nonexistent",
        reports=[],
        read_only=frozenset({"Plan"}),
        worktrees=worktrees,
        by_id=by_id,
        hold=hold,
    )


# ---- finished_in_lease ---------------------------------------------------------------------------


def test_a_past_workers_lease_with_commits_is_finished_and_held_for_vm_check():
    got = facts([W_ITEM], CACHE)["finished_in_lease"]
    assert got == {
        "042aa19e": [
            {
                "lease": LEASE,
                "worker": PAST,
                "current": False,
                "commits": {"console": SHAS},
                "dirty": 0,
                "hold": "vm:check",
            }
        ]
    }
    text = J.render_facts(facts([W_ITEM], CACHE))
    assert "#042aa19e: lease %s (past worker %s)" % (LEASE, PAST) in text
    assert "console 3f1c2a9b7d 8e04b1c5aa" in text
    assert "held for vm:check" in text


def test_no_cache_entry_no_commits_or_no_cache_is_no_fact():
    """Controls: the current worker's tree is not in the cache (it is still held), an entry with only dirty paths, and no cache at all."""
    assert (
        facts([W_ITEM], {"agent-" + CURRENT: {"dirty": 0, "commits": {}}})["finished_in_lease"]
        == {}
    )
    assert facts([W_ITEM], {LEASE: {"dirty": 3, "commits": {}}})["finished_in_lease"] == {}
    assert facts([W_ITEM], None)["finished_in_lease"] == {}
    text = J.render_facts(facts([W_ITEM], {}))
    assert "(no remaining item has work waiting in a lease)" in text
    assert "held for" not in text


def test_the_hold_is_read_from_the_hold_chain_only_when_a_lease_is_finished(monkeypatch):
    calls = []

    def vm(*_a, **_k):
        calls.append("vm")
        return True

    monkeypatch.setattr(CK, "vm_check_running", vm)
    got = facts([W_ITEM], CACHE, hold=None)["finished_in_lease"]
    assert got["042aa19e"][0]["hold"] == "vm:check"
    assert calls == ["vm"]
    calls.clear()
    # Control: nothing finished, so no hold reader runs at all.
    assert facts([W_ITEM], {}, hold=None)["finished_in_lease"] == {}
    assert calls == []


def test_no_hold_at_all_renders_the_land_command(monkeypatch):
    for name in (
        "vm_check_running",
        "release_local_running",
        "drill_running",
        "staged_index_paths",
        "green_receipt_on_unpushed_head",
    ):
        monkeypatch.setattr(CK, name, lambda *_a, **_k: False)
    got = facts([W_ITEM], CACHE, hold=None)
    assert got["finished_in_lease"]["042aa19e"][0]["hold"] is None
    text = J.render_facts(got)
    assert "no hold, it lands with ./run.sh worktree land %s" % LEASE in text
    assert "held for" not in text


def test_a_hold_reader_that_raises_is_recorded_and_never_reads_as_no_hold(monkeypatch):
    def boom(*_a, **_k):
        raise RuntimeError("lock unreadable")

    monkeypatch.setattr(CK, "vm_check_running", boom)
    got = facts([W_ITEM], CACHE, hold=None)["finished_in_lease"]
    assert got["042aa19e"][0]["hold"] == "unknown (the hold reading failed)"
    assert "lock unreadable" in CK.READ_FAILURES["judge-lease-hold"]


def test_a_cache_that_is_not_a_dict_is_recorded():
    assert facts([W_ITEM], ["not", "a", "dict"])["finished_in_lease"] == {}
    assert "worktree cache is list" in CK.READ_FAILURES["judge-worktrees"]
    # Control: a dict cache records nothing.
    CK.READ_FAILURES.clear()
    facts([W_ITEM], CACHE)
    assert "judge-worktrees" not in CK.READ_FAILURES


def test_a_lease_entry_that_is_not_a_dict_is_recorded_and_a_missing_one_is_not():
    """Review e0e66d69.1: a malformed entry hides finished work from the judge, so it leaves a read failure; a lease the cache simply lacks does not."""
    CK.READ_FAILURES.clear()
    assert facts([W_ITEM], {LEASE: ["not", "a", "dict"]})["finished_in_lease"] == {}
    assert "judge-worktrees" in CK.READ_FAILURES
    assert LEASE in CK.READ_FAILURES["judge-worktrees"]
    CK.READ_FAILURES.clear()
    assert facts([W_ITEM], {"agent-other": {"dirty": 0, "commits": {}}})["finished_in_lease"] == {}
    assert "judge-worktrees" not in CK.READ_FAILURES


# ---- blocked -------------------------------------------------------------------------------------


def test_a_live_lease_with_an_open_blocker_is_blocked_with_its_note():
    by_id = {r["id"]: r for r in (BLOCKER, BLOCKED)}
    got = facts([BLOCKED], by_id=by_id)["blocked"]
    assert got == {
        "f0da7369": [
            {
                "blocker": "bd56a02f",
                "state": " ",
                "text": "W2.3+W2.5 and W2.4 on one tree",
                "note": BLOCKED["blocked_note"],
            }
        ]
    }
    text = J.render_facts(facts([BLOCKED], by_id=by_id))
    assert "#f0da7369 BLOCKED_BY #bd56a02f [ ] W2.3+W2.5 and W2.4 on one tree" in text
    assert 'because: "W2.6 needs W2.3+W2.5 and W2.4 on one tree' in text


def test_a_closed_blocker_or_no_token_is_not_blocked():
    closed = dict(BLOCKER, state="x")
    assert facts([BLOCKED], by_id={"bd56a02f": closed, "f0da7369": BLOCKED})["blocked"] == {}
    assert facts([W_ITEM], by_id={"042aa19e": W_ITEM, "bd56a02f": BLOCKER})["blocked"] == {}
    text = J.render_facts(facts([W_ITEM], by_id={"042aa19e": W_ITEM}))
    assert "(no remaining item waits on an open blocker)" in text


def test_a_blocked_item_without_a_kept_note_renders_without_one():
    bare = {k: v for k, v in BLOCKED.items() if k != "blocked_note"}
    text = J.render_facts(facts([bare], by_id={"bd56a02f": BLOCKER, "f0da7369": bare}))
    assert "#f0da7369 BLOCKED_BY #bd56a02f [ ]" in text
    assert "because:" not in text


def test_the_stop_hook_passes_the_survey_cache_and_every_record():
    """The facts read the cache worktree_check rewrote in this stop and the whole fold, not the remaining records alone."""
    body = inspect.getsource(CK._stop_judge)
    call = body[body.index("facts=_judge_facts(") :]
    call = call[: call.index("store_first=_ss_first,") + 400]
    call = call[: call.index("\n                ),")]
    assert 'worktrees=state_doc.get("worktrees") or {}' in call
    assert "by_id=fold.by_id" in call
    # The cache is this stop's own survey: run_stop runs the roster stage (worktree_check) before the judge.
    driver = inspect.getsource(CK.run_stop)
    assert driver.index("_stop_roster(ns)") < driver.index("_stop_judge(ns)")
    assert "worktree_check(" in inspect.getsource(CK._stop_roster)


def test_the_facts_template_carries_both_sections():
    assert "%(finished)s" in M.JUDGE_FACTS
    assert "%(blocked)s" in M.JUDGE_FACTS


# ---- the fold keeps the note that introduced a block, and the display line shows it ---------------

S = wlfix.import_wl("wl_store")
INTRO = "W2.6 needs W2.3+W2.5 and W2.4 on one tree BLOCKED_BY:#bd56a02f"


def folded(*notes):
    """The record `_fold_events` builds for one item that takes each note as an --update, in order."""
    start = datetime.datetime.now(datetime.UTC).replace(second=0, microsecond=0)

    def stamp(minutes):
        return (start + datetime.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")

    add = {
        "ev": "add",
        "id": "f0da7369",
        "at": stamp(0),
        "by": "x",
        "s": ">",
        "o": ME,
    }
    events = [dict(add, t="W2.6 drop the hand edits")]
    for n, note in enumerate(notes):
        at = stamp(n + 1)
        events.append({"ev": "update", "id": "f0da7369", "at": at, "by": "x", "note": note})
    return S._fold_events(events)[0]["f0da7369"]


def test_the_fold_keeps_the_note_that_introduced_the_block():
    rec = folded(INTRO, "still waiting")
    assert rec["blocked_note"] == INTRO
    assert "BLOCKED_BY:#bd56a02f" in rec["text"]


def test_an_in_flight_item_shows_the_blocking_note_in_its_display_line():
    rec = folded(INTRO, "still waiting")
    line = S.brief_text(rec)
    assert "LATEST: still waiting" in line
    assert "BLOCKED_BY #bd56a02f: " + INTRO[:120] in line


def test_a_capped_display_line_counts_the_blocked_segment_against_the_cap():
    """Review df4adb0a.2: the blocked suffix no longer lets the line run past the cap by its own length."""
    rec = folded(INTRO, "still waiting")
    uncapped = S.brief_text(rec)
    capped = S.brief_text(rec, cap=120)
    assert "BLOCKED_BY #" in capped
    assert len(capped) < len(uncapped)
    assert len(capped) <= 120


def test_a_capped_display_line_never_exceeds_its_cap_at_any_size():
    """Review e1707ee5.1/.2/.3: a small cap bounds the whole line, blocked segment included, and a third of it is the segment's limit."""
    rec = folded(INTRO, "still waiting")
    for cap in (20, 45, 60, 89, 90, 120, 300):
        assert len(S.brief_text(rec, cap=cap)) <= cap, cap
    # CONTROL: the segment is still shown once the cap leaves room for it.
    assert "BLOCKED_BY #" in S.brief_text(rec, cap=120)


def test_a_blocking_note_equal_to_the_latest_note_adds_nothing():
    assert "BLOCKED_BY #" not in S.brief_text(folded(INTRO))


def test_an_item_without_a_block_adds_nothing():
    assert "BLOCKED_BY #" not in S.brief_text(folded("progress", "more progress"))


def test_the_judges_blocked_fact_carries_the_folded_reason():
    rec = folded(INTRO, "still waiting")
    by_id = {"bd56a02f": BLOCKER, "f0da7369": rec}
    got = facts([rec], by_id=by_id)["blocked"]["f0da7369"][0]
    assert got["note"] == INTRO


# ---- settle_finished_reraise (R20261117.3) --------------------------------------------------------

W_ITEM2 = dict(W_ITEM, id="e67fef60aa", text="W2.4 e67fef60 other contract", lease_workers=[PAST])
OPEN_ITEM = {"id": "11112222", "state": " ", "owner": ME, "text": "W9 open work"}


def reraise_facts(recs, by_id=None, prior=None, worktrees=None):
    got = facts(recs, worktrees if worktrees is not None else CACHE, by_id=by_id)
    got["prior_blocked_ask"] = prior
    return got


def order(text):
    return {"verdict": "continue", "reason": "work remains", "next_action": text}


def test_an_order_naming_only_finished_items_by_sig_or_box_token_reads_as_stop():
    two = reraise_facts([W_ITEM, W_ITEM2])
    # the 19:36:43 order of 2026-11-17: bare plan sigs from the items' base text
    got = J.settle_finished_reraise(order("Start a Plan agent for ee3be061 and e67fef60"), two)
    assert got["verdict"] == "stop"
    assert got["next_action"] == ""
    assert "finished in a lease" in got["reason"]
    assert got["finished_reraise"]
    assert J.settle_finished_reraise(order("Redo W2.3 now"), two)["verdict"] == "stop"
    assert J.settle_finished_reraise(order("Redo #042aa19e now"), two)["verdict"] == "stop"


def test_an_order_naming_a_finished_and_an_open_item_stays_continue():
    got = reraise_facts([W_ITEM, OPEN_ITEM])
    assert J.settle_finished_reraise(order("Do W2.3 and W9"), got)["verdict"] == "continue"
    assert J.settle_finished_reraise(order("Do W9"), got)["verdict"] == "continue"
    assert J.settle_finished_reraise(order("Do something unrelated"), got)["verdict"] == "continue"


def test_no_finished_lease_leaves_the_order_alone():
    got = reraise_facts([W_ITEM], worktrees={})
    assert J.settle_finished_reraise(order("Redo W2.3"), got)["verdict"] == "continue"


def test_a_stop_verdict_is_never_touched():
    got = reraise_facts([W_ITEM])
    stop = {"verdict": "stop", "reason": "r", "next_action": "Redo W2.3"}
    assert J.settle_finished_reraise(stop, got) == stop


def test_an_order_naming_only_blocked_items_stands_once_and_reads_as_stop_on_the_repeat():
    by_id = {r["id"]: r for r in (BLOCKER, BLOCKED)}
    first = J.settle_finished_reraise(
        order("Start W2.6 now"), reraise_facts([BLOCKED], by_id=by_id, worktrees={})
    )
    assert first["verdict"] == "continue"
    assert first["blocked_ask"]
    again = J.settle_finished_reraise(
        order("Start W2.6 now"),
        reraise_facts([BLOCKED], by_id=by_id, prior=first["blocked_ask"], worktrees={}),
    )
    assert again["verdict"] == "stop"
    assert "same open blocker" in again["reason"]


def test_a_changed_blocker_resets_the_blocked_repeat():
    by_id = {r["id"]: r for r in (BLOCKER, BLOCKED)}
    first = J.settle_finished_reraise(
        order("Start W2.6 now"), reraise_facts([BLOCKED], by_id=by_id, worktrees={})
    )
    moved = {**by_id, "bd56a02f": dict(BLOCKER, text="W2.3 reworked", basetext="W2.3 reworked")}
    got = J.settle_finished_reraise(
        order("Start W2.6 now"),
        reraise_facts([BLOCKED], by_id=moved, prior=first["blocked_ask"], worktrees={}),
    )
    assert got["verdict"] == "continue"


def test_the_stop_hook_banks_the_blocked_ask_and_queues_the_reraise(tmp_path, monkeypatch):
    """Review 5be72e80.2: the banking and the queue, driven rather than grepped. An answered stop banks the blocked-ask signature the next stop's facts read back; an unanswered one keeps the old one; a settled reraise is queued under `judge-finished-reraise`."""
    by_id = {r["id"]: r for r in (BLOCKER, BLOCKED)}
    first = J.settle_finished_reraise(
        order("Start W2.6 now"), reraise_facts([BLOCKED], by_id=by_id, worktrees={})
    )
    state_doc: dict = {}
    CK.bank_judge_answer(state_doc, first, None)
    assert state_doc["judge_blocked_ask"] == first["blocked_ask"]
    CK.bank_judge_answer(state_doc, None, "judge timed out after 240s")
    assert state_doc["judge_blocked_ask"] == first["blocked_ask"]
    again = J.settle_finished_reraise(
        order("Start W2.6 now"),
        reraise_facts([BLOCKED], by_id=by_id, prior=state_doc["judge_blocked_ask"], worktrees={}),
    )
    assert again["verdict"] == "stop"
    monkeypatch.setenv("WORKLIST_STORE_DIR", str(tmp_path / "store"))
    CK.queue_judge_settled(tmp_path / "wl.md", ME, state_doc, again)
    items = CK._outq(state_doc)["items"]
    assert [e["key"] for e in items] == ["judge-finished-reraise"]
    assert items[0]["text"] == again["finished_reraise"]
    # CONTROL: an answered stop that names no blocked item clears the bank.
    CK.bank_judge_answer(state_doc, {"verdict": "stop"}, None)
    assert state_doc["judge_blocked_ask"] == ""
    # The stop segment hands both through.
    body = inspect.getsource(CK._stop_judge)
    assert "prior_blocked_ask=state_doc.get" in body
    assert "bank_judge_answer(state_doc, verdict, err)" in body


def test_a_generic_box_id_of_another_plan_does_not_name_a_finished_item():
    """Review 5be72e80.1: `V2` or `W2.3` is not unique across plans, so an order naming another plan's box is not read as the finished item's."""
    two = reraise_facts([W_ITEM, OPEN_ITEM])
    other = J.settle_finished_reraise(order("Start W2.3 of PLAN-pricing-coupons.md"), two)
    assert other["verdict"] == "continue"
    # CONTROLS: the bare box id, the item's own plan, and its 8-hex sig still name it.
    assert J.settle_finished_reraise(order("Redo W2.3 now"), two)["verdict"] == "stop"
    mine = reraise_facts([dict(W_ITEM, text="W2.3 ee3be061 hash contract, PLAN-hash.md")])
    assert J.settle_finished_reraise(order("Redo W2.3 of PLAN-hash.md"), mine)["verdict"] == "stop"
    sig = J.settle_finished_reraise(order("Redo ee3be061 of PLAN-pricing-coupons.md"), two)
    assert sig["verdict"] == "stop"


def test_an_unreadable_hold_is_not_rendered_as_a_named_hold():
    """A hold whose reader failed must not read as a legitimate reason to wait (review e0e66d69.2); a real hold still does."""
    text = J.render_facts(facts([W_ITEM], CACHE, hold="unknown (the hold reading failed)"))
    assert "held for unknown" not in text
    assert "hold unreadable (the reading failed" in text
    assert "./run.sh worktree land %s" % LEASE in text
    named = J.render_facts(facts([W_ITEM], CACHE))
    assert "held for vm:check" in named
    assert "hold unreadable" not in named
