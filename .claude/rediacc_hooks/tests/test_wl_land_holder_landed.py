"""`_land_holder_landed` fails closed on the errors a lease read can raise, and an unrepo'd hook copy's default live targets equal the map's."""

from __future__ import annotations

import json

import pytest
from rediacc_ci import paths

from rediacc_hooks.tests import wlfix


@pytest.mark.parametrize("exc", [OSError("x"), ValueError("x"), KeyError("x"), RuntimeError("x")])
def test_a_failing_lease_read_keeps_the_holder(monkeypatch, tmp_path, exc):
    cli = wlfix.import_wl("wl_cli")
    lc = wlfix.import_wl("wl_landclaim")

    class R:
        def __init__(self, _root):
            raise exc

    monkeypatch.setattr(lc, "Reader", R)
    wlfile = tmp_path / "agent" / "worklist" / "x.jsonl"
    assert cli._land_holder_landed(wlfile, "land:L1") is False


def test_an_unexpected_error_is_not_swallowed(monkeypatch, tmp_path):
    cli = wlfix.import_wl("wl_cli")
    lc = wlfix.import_wl("wl_landclaim")

    class R:
        def __init__(self, _root):
            raise ZeroDivisionError("bug")

    monkeypatch.setattr(lc, "Reader", R)
    with pytest.raises(ZeroDivisionError):
        cli._land_holder_landed(tmp_path / "agent" / "worklist" / "x.jsonl", "land:L1")


def test_default_live_targets_equal_the_map():
    pd = wlfix.import_wl("wl_plandeps")
    surfaces = json.loads(
        (paths.repo_root() / ".ci" / "config" / "proof-tiers.json").read_text(encoding="utf-8")
    )["surfaces"]
    live = tuple(dict.fromkeys(t for s in surfaces.values() for t in s["live"]))
    assert live == pd.DEFAULT_LIVE_TARGETS
