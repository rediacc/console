"""`wl_boxaudit._lease_status` keeps a `do not land` hold when it is handed no worklist items.

`bindings(root)` (the writer-spawn box check's reader) passes no items, so an item hold's open-item check never found its item and every hold read as absent; a lease held `do not land` then looked unheld and a `Supersedes-Lease:` brief was refused. Lease ids and items here are synthetic.
"""

from __future__ import annotations

from rediacc_hooks.tests import wlfix

BA = wlfix.import_wl("wl_boxaudit")

LEASE = "feedf00d-777"


def status(tmp_path, reason):
    world = {
        "holds": {
            LEASE: {
                "item": "0badc0de",
                "reason": reason,
                "session": "feedf00d",
                "state": "held",
                "until": "item:0badc0de",
            }
        }
    }
    record = {"owner": "feedf00d"}
    return BA._lease_status(tmp_path, LEASE, record, world, None, (), False)


def test_a_do_not_land_hold_is_kept_without_items(tmp_path):
    _status, hold = status(tmp_path, "do not land -- superseded by a synthetic redo")
    assert hold is not None
    assert hold["item"] == "0badc0de"


def test_an_ordinary_item_hold_still_needs_its_open_item(tmp_path):
    """Control: a hold that is not never-land parks nothing when its item is not among the items handed in."""
    _status, hold = status(tmp_path, "waits for the gate fix")
    assert hold is None
