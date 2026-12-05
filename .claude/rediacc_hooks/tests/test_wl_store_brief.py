"""brief_text's blocked segment: the cap bounds the whole line, and each blocker keeps its own reason."""

from __future__ import annotations

import datetime

from rediacc_hooks.tests import wlfix

S = wlfix.import_wl("wl_store")
ME = wlfix.ME
RID = "f0da7369"


def folded(*notes, text="W2.6 " + "drop the hand edits " * 12):
    start = datetime.datetime.now(datetime.UTC).replace(second=0, microsecond=0)

    def stamp(minutes):
        return (start + datetime.timedelta(minutes=minutes)).strftime("%Y-%m-%dT%H:%M:%SZ")

    events = [{"ev": "add", "id": RID, "at": stamp(0), "by": "x", "s": ">", "o": ME, "t": text}]
    for n, note in enumerate(notes):
        events.append({"ev": "update", "id": RID, "at": stamp(n + 1), "by": "x", "note": note})
    return S._fold_events(events)[0][RID]


INTRO_A = "waits for the first gate " + "a" * 100 + " BLOCKED_BY:#aaaa1111"
INTRO_B = "also waits for the second gate " + "b" * 100 + " BLOCKED_BY:#bbbb2222"


def test_a_capped_line_with_a_blocked_segment_stays_within_the_cap():
    rec = folded(INTRO_A, "x" * 150)
    cap = 200
    line = S.brief_text(rec, cap=cap)
    assert "BLOCKED_BY #aaaa1111" in line
    # the "... LATEST: " joiner is the one fixed overhead the capped shape already carried
    assert len(line) <= cap + len(" ... LATEST: ")


def test_a_capped_line_without_a_block_is_unchanged_by_the_reservation():
    rec = folded("y" * 150, "x" * 150)
    line = S.brief_text(rec, cap=200)
    assert "BLOCKED_BY #" not in line
    assert len(line) <= 200 + len(" ... LATEST: ")


def test_a_later_blocker_does_not_inherit_the_earlier_blockers_reason():
    rec = folded(INTRO_A, INTRO_B, "still waiting")
    line = S.brief_text(rec)
    assert "BLOCKED_BY #aaaa1111: " + INTRO_A[:120] in line
    assert "BLOCKED_BY #bbbb2222: " + INTRO_B[:120] in line
    assert "#aaaa1111,#bbbb2222" not in line


def test_two_blockers_from_one_note_share_one_segment():
    both = "needs both BLOCKED_BY:#aaaa1111 BLOCKED_BY:#bbbb2222"
    line = S.brief_text(folded(both, "still waiting"))
    assert "BLOCKED_BY #aaaa1111,#bbbb2222: " in line
