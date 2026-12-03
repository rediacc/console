"""The CLAIM CHECK advisory message format (reggate debt 4644d46510ca).

da19204f1b moved the `CLAIM CHECK:` label in front of the WHY/NEXT tip and removed the wrapping parenthetical, with no test; the bash twin was retired in 8eb33e7c12 and test_wl_continuity_surface.py only matches the label text. These cases render the real message through `apply_verdict`.
"""

from __future__ import annotations

from rediacc_hooks.tests import wlfix

CC = wlfix.import_wl("wl_claimcheck")


def render(supported="no", why="the cited line says nothing about the claim", nxt="cite the test"):
    out = {"claim_check": {"supported": supported, "why": why, "instruction": nxt}}
    return CC.apply_verdict(out, {"shape": "resolved"})


def test_the_label_comes_before_the_why_and_next_tip():
    kind, note = render()
    assert kind == "no"
    assert "CLAIM CHECK:" in note, note
    assert note.index("CLAIM CHECK:") < note.index("WHY:") < note.index("NEXT:"), note


def test_the_message_has_no_wrapping_parenthetical():
    _kind, note = render()
    assert "(advisory, never blocking)" not in note, note
    assert not note.startswith("CLAIM CHECK ("), note
    assert "CLAIM CHECK (" not in note, note


def test_control_a_supported_claim_carries_no_label_or_tip():
    kind, note = render(supported="yes")
    assert kind == "yes"
    assert "CLAIM CHECK:" not in note, note
    assert "NEXT:" not in note, note
