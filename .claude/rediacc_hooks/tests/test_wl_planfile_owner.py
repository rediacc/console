"""A plan whose Owner cannot be read counts as unowned, and says why (SF10 of the silent-failure sweep).

`wl_planfile._owner` answers None for any failure of the reader it is handed, which `wl_core.owned_by_me` treats as in scope: noisier, never quieter. The reason used to be dropped; it is now one stderr line naming the plan and the exception.
"""

from __future__ import annotations

import sys

from rediacc_hooks.tests import wlfix

PF = wlfix.import_wl("wl_planfile")
C = wlfix.import_wl("wl_core")
REL = "agent/plans/PLAN-x.md"


def boom(_root, _rel):
    raise ValueError("header-boom")


def test_an_unreadable_owner_is_named_and_the_plan_stays_in_scope(capsys, tmp_path):
    owner = PF._owner(boom, tmp_path, REL)
    assert owner is None
    assert C.owned_by_me(owner, "deadbeef"), "None is UNOWNED, which every session has in scope"
    assert (
        "wl_planfile: Owner of %s unreadable, counted as unowned (ValueError: header-boom)" % REL
        in capsys.readouterr().err
    )


def test_a_missing_stderr_keeps_the_answer(monkeypatch, tmp_path):
    monkeypatch.setattr(sys, "stderr", None)
    assert PF._owner(boom, tmp_path, REL) is None


def test_a_readable_owner_says_nothing(capsys, tmp_path):
    """CONTROL: the reader's own answer passes through untouched."""
    assert PF._owner(lambda _root, _rel: "cafef00d", tmp_path, REL) == "cafef00d"
    assert PF._owner(lambda _root, _rel: None, tmp_path, REL) is None
    assert "wl_planfile:" not in capsys.readouterr().err
