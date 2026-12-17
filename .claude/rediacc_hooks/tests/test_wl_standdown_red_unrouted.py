"""A red not routed to its writer still blocks while the session stands down (wl_standdown.CORE).

`red-unrouted` (wl_checks.red_unrouted_rows, operator ruling #c5ade565 (c)) names a repair brief whose writers got no SendMessage since it was written. wl_standdown's profiles are KEEP lists, so a key named in none of them stands down; under CONC_WAIT, the saturated wait, the red would then sit parked while the lead waits on writers, and only the lead's SendMessage reaches the writer that landed it. It stands beside `resume-dead-agent`, the same roster family.

WC7 (agent/plans/PLAN-writer-chains-and-floor.md): the same key routes a deferred land-queue lease and an open review finding on a landed commit back to the writer that made them, by a resume, never a respawn; the standing review-findings writer takes them when that author is no sub-agent of this session.
"""

from __future__ import annotations

import datetime
import json

import pytest

from rediacc_hooks.tests import wlfix

STD = wlfix.import_wl("wl_standdown")

KEY = "red-unrouted"
SIBLING = "resume-dead-agent"


def test_every_profile_keeps_an_unrouted_red_beside_a_dead_writer() -> None:
    assert len(STD.PROFILES) >= 3, "SETUP: wl_standdown lists only %d profile(s)" % len(
        STD.PROFILES
    )
    for profile in STD.PROFILES:
        assert STD.keeps(profile, SIBLING, False, False), (
            "SETUP: %s no longer keeps %s, the sibling this key stands beside"
            % (profile.name, SIBLING)
        )
        assert STD.keeps(profile, KEY, False, False), (
            "%s stands down %s: a red would be parked while its writer waits for no message"
            % (profile.name, KEY)
        )


def test_the_saturated_wait_still_raises_it() -> None:
    assert STD.keeps(STD.CONC_WAIT, KEY, False, False)
    assert KEY in STD.CORE
    assert KEY not in STD.PARKED_BY_DESIGN


def test_control_conc_wait_still_parks_a_key_it_does_not_keep() -> None:
    """keeps() must be able to say no, or the cases above prove nothing."""
    assert not STD.keeps(STD.CONC_WAIT, "no-such-check", False, False)


K = wlfix.import_wl("wl_checks")
RV = wlfix.import_wl("wl_review")
LQ = wlfix.import_wl("wl_landqueue")._land_queue()

SESSION = "d778be9d-0000-4000-8000-000000000000"
AUTHOR = "a0123456789abcdef"
REVIEWER = "afedcba9876543210"
LEASE = "d778be9d-9001"
SHA = "c" * 40
DEFERRED_AT = "2026-12-11T06:00:00Z"
REVIEWED_AT = "2026-12-11T06:10:00Z"
HAND = (
    "needs-hand-resolution: packages/cli/src/a.ts; ./run.sh worktree refresh %s --resolve" % LEASE
)


def _epoch(stamp):
    return datetime.datetime.fromisoformat(stamp).timestamp()


def _item(text, workers, state=">", iid="0cc89d0d"):
    return {
        "id": iid,
        "owner": SESSION[:8],
        "state": state,
        "text": text,
        "worker": workers[-1] if state == ">" else "",
        "lease_workers": list(workers),
        "lease_at": "2026-12-11T05:00:00Z",
    }


WRITER_ITEM = _item("WC7 resume check agent %s (d778be9d)" % AUTHOR, [AUTHOR, "land:%s" % LEASE])
STANDING_ITEM = _item(
    "standing review findings writer agent %s (d778be9d)" % REVIEWER, [REVIEWER], iid="11111111"
)


def _deferred(why=HAND, at=DEFERRED_AT):
    return {LEASE: {"n": 7, "why": why, "at": at, "prepick": False, "log": ""}}


def _finding(fid="%s.1" % SHA[:8], severity="high"):
    review = RV.Review(sha=SHA, subject="feat: x", reviewed_at=REVIEWED_AT, verdict="findings")
    finding = RV.Finding(fid, severity, "packages/cli/src/a.ts", 12, "in-diff", "a defect")
    return review, finding


def _rows(deferred=None, findings=(), items=(WRITER_ITEM,), own=(AUTHOR,), sends=None):
    return K.resume_author_rows(
        deferred or {},
        list(findings),
        {SHA: LEASE},
        list(items),
        set(own),
        dict(sends or {}),
        SESSION,
        LQ,
    )


def test_a_deferred_lease_whose_author_got_no_message_names_the_author() -> None:
    rows = _rows(deferred=_deferred())
    assert [(r["subject"], r["target"], r["alive"]) for r in rows] == [
        ("lease:%s" % LEASE, AUTHOR, True)
    ], rows
    text = K.resume_author_text(rows)
    assert "SendMessage to=%s" % AUTHOR in text, text
    assert LEASE in text, text


def test_control_a_resumed_author_does_not_block() -> None:
    after = {AUTHOR: [_epoch(DEFERRED_AT) + 60]}
    assert _rows(deferred=_deferred(), sends=after) == []
    before = {AUTHOR: [_epoch(DEFERRED_AT) - 600]}
    assert len(_rows(deferred=_deferred(), sends=before)) == 1, (
        "a send before the deferral answers nothing"
    )


def test_an_open_finding_on_a_landed_commit_names_its_author() -> None:
    rows = _rows(findings=[_finding()])
    assert [(r["subject"], r["target"]) for r in rows] == [("finding:%s.1" % SHA[:8], AUTHOR)], rows
    assert "Fixes-Review: %s.1" % SHA[:8] in K.resume_author_text(rows)
    assert _rows(findings=[_finding()], sends={AUTHOR: [_epoch(REVIEWED_AT)]}) == []


def test_an_author_gone_from_the_session_routes_to_the_standing_review_writer() -> None:
    rows = _rows(
        deferred=_deferred(),
        findings=[_finding()],
        items=(WRITER_ITEM, STANDING_ITEM),
        own=(REVIEWER,),
    )
    assert [(r["target"], r["alive"], r["author"]) for r in rows] == [(REVIEWER, False, AUTHOR)] * 2
    assert "standing review writer" in K.resume_author_text(rows)
    lone = _rows(findings=[_finding()], own=())
    assert [r["target"] for r in lone] == [""], lone
    assert "START:" in K.resume_author_text(lone)


def test_control_deferrals_the_author_does_not_cure_stay_quiet() -> None:
    area = "touches the open area pkg:packages/cli (gate(s) check:x) and waits for that area's repair batch"
    assert _rows(deferred=_deferred(why=area)) == []
    assert _rows(deferred=_deferred(why="is held for item #1234")) == []
    assert _rows(deferred=_deferred(why="it depends on lease d778be9d-808 (`x`)")) == []
    batch = "the batch exited 1 before picking it: stop: conflict in private/account/a.ts"
    assert _rows(deferred=_deferred(why=batch)) == []
    own = "the batch exited 1 before picking it: refused: lease %s has no Plan-Box" % LEASE
    assert len(_rows(deferred=_deferred(why=own))) == 1, "a refusal naming the lease is its own"
    dirty = "uncommitted work (1 .M N... packages/cli/src/a.ts)"
    assert len(_rows(deferred=_deferred(why=dirty))) == 1, "work left in the lease is the author's"


def test_control_a_finding_a_leased_item_names_and_a_peer_lease_stay_quiet() -> None:
    held = _item("fixing %s.1 now agent %s" % (SHA[:8], REVIEWER), [REVIEWER], iid="22222222")
    assert _rows(findings=[_finding()], items=(WRITER_ITEM, held)) == []
    peer = dict(WRITER_ITEM, owner="e0f36861")
    assert (
        K.resume_author_rows(
            {"e0f36861-1": _deferred()[LEASE]}, [], {}, [peer], {AUTHOR}, {}, SESSION, LQ
        )
        == []
    )


def test_an_unreadable_ledger_raises_naming_it(tmp_path) -> None:
    (tmp_path / "rediacc-lease-collected.jsonl").write_text(
        '{"id": "x", "landed": ["%s"]}\nnot json\n' % SHA
    )
    with pytest.raises(ValueError, match=r"rediacc-lease-collected\.jsonl line 2"):
        K.collected_landed(tmp_path)
    assert K.collected_landed(tmp_path / "absent") == {}
    with pytest.raises(ValueError, match="no readable time"):
        _rows(deferred=_deferred(at="yesterday"))


def _stop_root(tmp_path, monkeypatch):
    root = tmp_path / "repo"
    git = root / ".git"
    (git / "rediacc-worktrees").mkdir(parents=True)
    (git / "HEAD").write_text("ref: refs/heads/b1\n")
    (git / "rediacc-worktrees" / ("%s.json" % LEASE)).write_text("{}")
    (root / ".claude" / "worktrees" / LEASE).mkdir(parents=True)
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(root))
    monkeypatch.setenv("TMPDIR", str(tmp_path / "tmp"))
    return root, git


def test_the_stop_reader_finds_a_landed_commits_open_finding(tmp_path, monkeypatch) -> None:
    root, git = _stop_root(tmp_path, monkeypatch)
    (git / "rediacc-lease-collected.jsonl").write_text(
        json.dumps({"id": LEASE, "landed": [SHA]}) + "\n"
    )
    review, finding = _finding()
    # Control: an advisory finding (under `block_at`, not of a blocking class) rides the review note, not this block.
    _same, advisory = _finding(fid="%s.2" % SHA[:8], severity="low")
    review.findings = [finding, advisory]
    folder = RV.branch_dir(root, "b1")
    folder.mkdir(parents=True)
    (folder / ("%s.md" % SHA)).write_text(RV.render(review))
    event = {"cwd": str(root), "transcript_path": ""}
    rows = K.resume_author_stop_rows(event, SESSION, root, [WRITER_ITEM])
    assert [r["subject"] for r in rows] == ["finding:%s" % finding.id], rows


def test_the_stop_reader_raises_on_an_unreadable_queue(tmp_path, monkeypatch) -> None:
    root, git = _stop_root(tmp_path, monkeypatch)
    (git / "rediacc-land-queue.jsonl").write_text("{broken\n")
    event = {"cwd": str(root), "transcript_path": ""}
    with pytest.raises(RuntimeError, match=r"rediacc-land-queue\.jsonl line 1"):
        K.resume_author_stop_rows(event, SESSION, root, [WRITER_ITEM])


def _deferred_event(git, lease):
    (git / "rediacc-land-queue.jsonl").write_text(
        json.dumps(
            {
                "event": "deferred",
                "id": lease,
                "n": 7,
                "why": "floor red (verify-changed rc=1): no tip compare",
                "at": "2026-12-12T20:00:00Z",
            }
        )
        + "\n"
    )


def test_a_lease_held_never_is_not_routed(tmp_path, monkeypatch) -> None:
    root, git = _stop_root(tmp_path, monkeypatch)
    _deferred_event(git, LEASE)
    (git / "rediacc-worktrees" / ("%s.hold" % LEASE)).write_text(
        json.dumps({"never": True, "reason": "superseded by a re-cut lease", "session": SESSION})
    )
    event = {"cwd": str(root), "transcript_path": ""}
    assert K.resume_author_stop_rows(event, SESSION, root, [WRITER_ITEM]) == []


def test_control_the_same_deferral_without_a_hold_is_routed(tmp_path, monkeypatch) -> None:
    root, git = _stop_root(tmp_path, monkeypatch)
    _deferred_event(git, LEASE)
    event = {"cwd": str(root), "transcript_path": ""}
    rows = K.resume_author_stop_rows(event, SESSION, root, [WRITER_ITEM])
    assert [r["subject"] for r in rows] == ["lease:%s" % LEASE], rows


def test_a_deferred_lease_whose_tree_was_collected_is_not_routed(tmp_path, monkeypatch) -> None:
    """2026-12-17: agent-a32c2ab4235522f8d's one commit emptied on a rebase and GC collected its tree, yet its old deferral still asked for its author. GC collects only a tree holding nothing unlanded, so no work is owed; the control above, with the tree present, stays routed."""
    root, git = _stop_root(tmp_path, monkeypatch)
    _deferred_event(git, LEASE)
    (root / ".claude" / "worktrees" / LEASE).rmdir()
    event = {"cwd": str(root), "transcript_path": ""}
    assert K.resume_author_stop_rows(event, SESSION, root, [WRITER_ITEM]) == []


def test_a_report_fold_names_the_author_over_the_items_own_worker() -> None:
    """Lease d778be9d-1457's report was folded into another writer's item; the resume went to that item's worker (2026-12-13)."""
    other = "a65add120fbc27a6"
    item = dict(
        _item("shape seed writer agent %s (d778be9d)" % other, [other]),
        lastnote="report fold: agent %s | leases=%s | sha:abc" % (AUTHOR, LEASE),
    )
    assert K.lease_authors([item], [LEASE], SESSION)[LEASE][0] == AUTHOR


def test_a_fold_that_merely_lists_a_lease_does_not_make_its_agent_the_author() -> None:
    """Agent a74930244a5b3d1e5 listed d778be9d-1451 beside its own 1695; the resume went to it (2026-12-15)."""
    other = "a74930244a5b3d1e5"
    note = "report fold: agent %s | leases=%s,d778be9d-1695 | own=d778be9d-1695 | sha:abc" % (
        other,
        LEASE,
    )
    item = dict(WRITER_ITEM, lastnote=note)
    assert K.lease_authors([item], [LEASE], SESSION)[LEASE][0] == AUTHOR
    assert K.lease_authors([item], ["d778be9d-1695"], SESSION)["d778be9d-1695"][0] == other
    listed_only = dict(
        WRITER_ITEM, lastnote="report fold: agent %s | leases=%s,d778be9d-1695" % (other, LEASE)
    )
    assert K.lease_authors([listed_only], [LEASE], SESSION)[LEASE][0] == AUTHOR


def test_an_item_that_only_mentions_a_lease_does_not_take_it_from_its_land_worker() -> None:
    """A misfire report naming d778be9d-1451 in its text, leased later to writer a7231288a942a97a4 of lease 1710, became 1451's author and got its deferral twice (2026-12-15), and lease 1436's a fourth time with no land: item at all (2026-12-17). An item that holds the lease as its `land:` worker decides; a text mention names no author agent, only the item."""
    other = "a7231288a942a97a4"
    mention = dict(
        _item(
            "hook misfire: the check named the wrong author for lease %s" % LEASE,
            [other],
            iid="19e2814b",
        ),
        lease_at="2026-12-11T05:30:00Z",
    )
    assert K.lease_authors([WRITER_ITEM, mention], [LEASE], SESSION)[LEASE][0] == AUTHOR
    assert K.lease_authors([mention], [LEASE], SESSION)[LEASE] == ("", "19e2814b"), (
        "with no land: item, a mention names the item but no author agent"
    )


def test_a_background_shell_holding_the_item_is_no_author() -> None:
    """The lead leased the landing-wait item to its own background land run `bqbbu96mt`, and the check routed lease 1536's deferral to that shell as its author (2026-12-15). A writer id is `a` plus 16 hex digits; a shell id is no agent."""
    shell_item = dict(
        _item("landing-wait lease %s direct land, lead" % LEASE, ["land:%s" % LEASE, "bqbbu96mt"]),
        lease_at="2026-12-11T05:30:00Z",
    )
    assert K.lease_authors([WRITER_ITEM, shell_item], [LEASE], SESSION)[LEASE][0] == AUTHOR
    assert K.lease_authors([shell_item], [LEASE], SESSION)[LEASE][0] == "", (
        "a shell id alone names no author"
    )


def test_control_without_a_fold_the_items_worker_stays_the_author() -> None:
    assert K.lease_authors([WRITER_ITEM], [LEASE], SESSION)[LEASE][0] == AUTHOR


def test_a_send_just_before_the_deferral_answers_nothing() -> None:
    """Review 9fdda41f.1: only a send at or after the deferral silences its row."""
    just_before = {AUTHOR: [_epoch(DEFERRED_AT) - 0.5]}
    assert len(_rows(deferred=_deferred(), sends=just_before)) == 1
    assert _rows(deferred=_deferred(), sends={AUTHOR: [_epoch(DEFERRED_AT)]}) == []


def test_a_collected_row_with_a_path_like_sha_or_no_id_raises(tmp_path) -> None:
    """Reviews 9fdda41f.2 and .3: the sha names a file under the review folder, and a row with no id would drop its commits unseen."""
    ledger = tmp_path / "rediacc-lease-collected.jsonl"
    ledger.write_text('{"id": "x", "landed": ["../../etc/passwd"]}\n')
    with pytest.raises(ValueError, match="not hex"):
        K.collected_landed(tmp_path)
    ledger.write_text('{"landed": ["%s"]}\n' % SHA)
    with pytest.raises(ValueError, match="no lease id"):
        K.collected_landed(tmp_path)
    ledger.write_text('{"id": "x", "landed": ["%s"]}\n' % SHA)
    assert K.collected_landed(tmp_path) == {SHA: "x"}


def test_a_deferred_lease_queued_again_is_not_routed(tmp_path, monkeypatch) -> None:
    """#e655c614: a deferral the lead answered by queueing the lease again (pending or running in the live queue) owes its author nothing."""
    root, git = _stop_root(tmp_path, monkeypatch)
    _deferred_event(git, LEASE)
    lq = wlfix.import_wl("wl_landqueue")
    monkeypatch.setattr(lq, "queued_alive_at", lambda _root: {LEASE})
    event = {"cwd": str(root), "transcript_path": ""}
    assert K.resume_author_stop_rows(event, SESSION, root, [WRITER_ITEM]) == []
