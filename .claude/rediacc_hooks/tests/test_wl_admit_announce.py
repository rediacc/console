"""The announced-question gate must count a `[?]` deferral parked in an earlier turn.

Existing coverage: test_wl_cadence.py drives pending_ask through the whole stop (case 223 family, same-turn deferral only) and test_wl_silent_a.py covers defer_created's unreadable-store note. Neither covers a deferral parked in an earlier turn after the operator's last message, so this file does, driving defer_created and pending_ask directly.
"""

from __future__ import annotations

import json
import types

import wl_admit

ME = "sess1234"
OPERATOR_AT = "2026-12-09T10:00:00.000Z"
ANNOUNCE = "Two questions for you before I pick the branch."


def _fold(*rows):
    return types.SimpleNamespace(items=list(rows))


def _item(upd, state="?", owner=ME, id_="aaaa1111"):
    return {"id": id_, "state": state, "owner": owner, "first": upd, "upd": upd}


def _verdict(fold, operator_at=OPERATOR_AT):
    # A baseline signature equal to the current one: no deferral "appeared" since the previous stop, which is the shape of a deferral parked one turn earlier.
    doc = {"pendingask": {"defersig": wl_admit.defer_sig(fold, ME)}}
    deferred = wl_admit.defer_created(doc, fold, ME, operator_at)
    return wl_admit.pending_ask(ANNOUNCE, [], deferred)[0]


def test_open_deferral_parked_earlier_after_the_operator_admits_the_stop():
    assert _verdict(_fold(_item("2026-12-09T10:05:00Z"))) is False


def test_control_no_deferral_still_refuses():
    assert _verdict(_fold()) is True


def test_control_deferral_parked_before_the_operator_spoke_still_refuses():
    assert _verdict(_fold(_item("2026-12-09T09:59:00Z"))) is True


def test_control_closed_deferral_still_refuses():
    assert _verdict(_fold(_item("2026-12-09T10:05:00Z", state="x"))) is True


def test_control_another_sessions_deferral_still_refuses():
    assert _verdict(_fold(_item("2026-12-09T10:05:00Z", owner="other999"))) is True


def test_control_without_an_operator_stamp_the_clause_is_off():
    assert _verdict(_fold(_item("2026-12-09T10:05:00Z")), operator_at="") is True


def test_turn_scan_returns_the_operator_record_timestamp(tmp_path):
    p = tmp_path / "t.jsonl"
    recs = [
        {"type": "user", "timestamp": "2026-12-09T09:00:00.000Z", "message": {"content": "old"}},
        {"type": "user", "timestamp": OPERATOR_AT, "message": {"content": "go"}},
        {
            "type": "assistant",
            "timestamp": "2026-12-09T10:01:00.000Z",
            "message": {"content": [{"type": "tool_use", "name": "Bash"}]},
        },
    ]
    p.write_text("\n".join(json.dumps(r) for r in recs) + "\n")
    assert wl_admit.turn_scan(str(p)) == (["Bash"], "go", OPERATOR_AT)
    assert wl_admit.turn_tools(str(p)) == (["Bash"], "go")
