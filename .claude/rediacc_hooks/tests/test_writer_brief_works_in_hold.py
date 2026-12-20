"""Review 35a72d00.1: `Works-In-Lease:` naming a held lease is refused; the overlap check exempts the named lease, so the hold is read where the exception is verified."""

from __future__ import annotations

import json
import types

from rediacc_hooks import guards

G = guards.load("block_writer_brief")
LEASE = "feedf00d-001"


def _core(tmp_path):
    git_dir = tmp_path / "git"
    git_dir.mkdir()
    return types.SimpleNamespace(_git_dirs=lambda _p: (git_dir, git_dir)), git_dir / G.RECORD_DIR


def _lease(store, tree, held=None):
    store.mkdir(parents=True)
    (store / (LEASE + ".json")).write_text(json.dumps({"path": str(tree)}), encoding="utf-8")
    if held is not None:
        (store / (LEASE + ".hold")).write_text(json.dumps({"reason": held}), encoding="utf-8")


def test_works_in_a_held_lease_is_refused_and_an_unheld_one_admitted(tmp_path):
    core, store = _core(tmp_path)
    tree = tmp_path / "tree"
    tree.mkdir()
    _lease(store, tree, held="wait for the docs pass")
    got = G.exception_problems(str(tmp_path), core, None, LEASE)
    assert len(got) == 1
    assert "held lease" in got[0]
    # CONTROL: the same lease without a hold verifies.
    (store / (LEASE + ".hold")).unlink()
    assert G.exception_problems(str(tmp_path), core, None, LEASE) == []


def _hold_item(store, item, reason="split the migration", never=False):
    (store / (LEASE + ".hold")).write_text(
        json.dumps(
            {
                "reason": reason,
                "item": item,
                "until": "item:" + item,
                "state": "held",
                "never": never,
            }
        ),
        encoding="utf-8",
    )


def test_a_hold_until_the_briefs_own_item_admits_it(tmp_path):
    """2026-12-20: the lead held lease d778be9d-1770 until item #f00e3569 closed, to keep it out of the land queue while that item's writer split its migration inside it, and the brief naming #f00e3569 was refused. A hold that waits on the item the brief names admits the brief."""
    core, store = _core(tmp_path)
    tree = tmp_path / "tree"
    tree.mkdir()
    _lease(store, tree)
    _hold_item(store, "f00e3569")
    assert (
        G.exception_problems(str(tmp_path), core, None, LEASE, "Works-In-Lease: x\nfixes #f00e3569")
        == []
    )
    # CONTROL: a brief naming another item, or none, is still refused.
    assert (
        "held lease" in G.exception_problems(str(tmp_path), core, None, LEASE, "fixes #f00e3560")[0]
    )
    assert "held lease" in G.exception_problems(str(tmp_path), core, None, LEASE, "")[0]
    # CONTROL: an id that only starts with the item's id is not the item.
    assert (
        "held lease"
        in G.exception_problems(str(tmp_path), core, None, LEASE, "fixes #f00e3569ab")[0]
    )


def test_a_never_land_hold_refuses_even_when_the_brief_names_its_item(tmp_path):
    core, store = _core(tmp_path)
    tree = tmp_path / "tree"
    tree.mkdir()
    _lease(store, tree)
    _hold_item(store, "f00e3569", never=True)
    assert (
        "held lease" in G.exception_problems(str(tmp_path), core, None, LEASE, "fixes #f00e3569")[0]
    )
    _hold_item(store, "f00e3569", reason="do not land -- superseded")
    assert (
        "held lease" in G.exception_problems(str(tmp_path), core, None, LEASE, "fixes #f00e3569")[0]
    )


def test_a_hold_waiting_on_more_than_the_item_still_refuses(tmp_path):
    """Review d4abd0db.2: a hold whose `until` names another clause beside (or instead of) the item is not a hold for this brief's work."""
    core, store = _core(tmp_path)
    tree = tmp_path / "tree"
    tree.mkdir()
    _lease(store, tree)
    (store / (LEASE + ".hold")).write_text(
        json.dumps(
            {
                "reason": "wait",
                "item": "f00e3569",
                "until": "item:f00e3569,lease:other-1",
                "state": "held",
            }
        ),
        encoding="utf-8",
    )
    assert (
        "held lease" in G.exception_problems(str(tmp_path), core, None, LEASE, "fixes #f00e3569")[0]
    )
    # CONTROL: the same hold waiting on the item alone admits the brief.
    _hold_item(store, "f00e3569")
    assert G.exception_problems(str(tmp_path), core, None, LEASE, "fixes #f00e3569") == []
