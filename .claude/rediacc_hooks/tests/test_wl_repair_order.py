"""An open red area with no owner orders a repair writer (wl_checks.red_unowned_rows, worklist item #04927d5f).

The batch landing leaves an area open in the green marker's `open_delta` until a repair lands; with no item naming it, no queued repair entry and no leased writer, nothing moved it, and areas stayed open 20 to 42 hours. The Stop hook's `red-unrouted` key now carries a ready lease-writer brief for each such area. The stop cases run the real hook over the fixture world with the marker, the brief, the confirmation ledger and the land queue planted under the fixture repository's git dir.
"""

from __future__ import annotations

import json

from rediacc_hooks.tests import wlfix

CHECKS = wlfix.import_wl("wl_checks")

AREA = "pkg:packages/cli"
GATE = "check:test-cli"
HEADER = "OPEN RED AREA WITH NO OWNER"
BRIEF = (
    "repair brief: area %s\ngates: %s\nfindings %s: red-alone:d778-2:packages/cli/src/a.ts\n"
    "leases: d778-2\ncommits: abc123\nfiles: packages/cli/src/a.ts\nwriters: a0123456789abcdef\n"
    "cwd: .\nrerun: npm run ci -- --only %s\nrepair lease trailer: Land-Repair: %s\n"
    % (AREA, GATE, GATE, GATE, AREA)
)
LEDGER = {
    GATE: {
        "blamed": ["d778-1", "d778-2"],
        "kept": ["d778-2"],
        "cleared": ["d778-1"],
        "combination": False,
        "unjudged": {},
        "base": "abc",
    }
}


def _plant(common, *, open_delta=None, brief=BRIEF, queue=()):
    common.mkdir(parents=True, exist_ok=True)
    marker = {
        "sha": "",
        "known": {},
        "open_delta": {GATE: AREA} if open_delta is None else open_delta,
    }
    (common / CHECKS.RED_MARKER).write_text(json.dumps(marker), encoding="utf-8")
    if brief:
        folder = common / CHECKS.RED_BRIEFS_DIR
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "pkg-packages-cli.md").write_text(brief, encoding="utf-8")
    (common / CHECKS.RED_CONFIRM_LEDGER).write_text(json.dumps(LEDGER), encoding="utf-8")
    if queue:
        (common / "rediacc-land-queue.jsonl").write_text(
            "".join(json.dumps(row) + "\n" for row in queue), encoding="utf-8"
        )


def test_an_open_area_with_no_owner_orders_a_writer_with_its_brief(tmp_path):
    _plant(tmp_path)
    rows = CHECKS.red_unowned_rows(tmp_path, [])
    assert [row["area"] for row in rows] == [AREA], rows
    text = CHECKS.red_unowned_text(rows, "d778be9d")
    assert text.startswith(HEADER), text
    assert "REPAIR-pkg-packages-cli" in text, text
    assert "RESUME: SendMessage to=a0123456789abcdef" in text, text
    assert "Owns: packages/cli/src/a.ts" in text, text
    assert "Accept: npm run ci -- --only check:test-cli (from .) rc 0" in text, text
    assert "Land-Repair: pkg:packages/cli" in text, text
    assert (
        "confirmed: check:test-cli is red alone with d778-2; cleared (green alone): d778-1" in text
    )


def test_an_untied_brief_names_no_writer_to_resume(tmp_path):
    untied = BRIEF.replace(
        "writers: a0123456789abcdef",
        "writers: none -- the report ties no finding to a commit of the batch; no writer is resumed",
    )
    _plant(tmp_path, brief=untied)
    text = CHECKS.red_unowned_text(CHECKS.red_unowned_rows(tmp_path, []), "d778be9d")
    assert "RESUME:" not in text, text
    assert "BRIEF:" in text, text


def test_control_an_area_with_a_queued_repair_orders_nothing(tmp_path):
    _plant(
        tmp_path,
        queue=[
            {"event": "enqueue", "n": 1, "ids": ["d778-9"], "repairs": [AREA], "me": "d778be9d"}
        ],
    )
    assert CHECKS.red_unowned_rows(tmp_path, []) == []


def test_control_an_area_an_open_item_names_orders_nothing(tmp_path):
    _plant(tmp_path)
    items = [{"state": " ", "text": "(d778be9d) repair the open red area %s" % AREA}]
    assert CHECKS.red_unowned_rows(tmp_path, items) == []
    leased = [{"state": ">", "text": "REPAIR-pkg-packages-cli: writer at work"}]
    assert CHECKS.red_unowned_rows(tmp_path, leased) == []
    done = [{"state": "x", "text": "repair the open red area %s" % AREA}]
    assert len(CHECKS.red_unowned_rows(tmp_path, done)) == 1, "a closed item owns nothing"


def test_control_a_marker_with_nothing_open_orders_nothing(tmp_path):
    _plant(tmp_path, open_delta={})
    assert CHECKS.red_unowned_rows(tmp_path, []) == []
    assert CHECKS.red_unowned_rows(tmp_path / "absent", []) == []


def test_the_stop_orders_a_writer_for_an_open_area_with_no_owner(wl):
    """Red first: the same world gave no order before the check existed."""
    wl.reg_repo()
    _plant(wl.proj / ".git")
    got = wl.run()
    assert got.decision == "block", got.out
    assert HEADER in got.out, got.out


def test_control_the_stop_orders_nothing_for_an_area_with_a_queued_repair(wl):
    wl.reg_repo()
    _plant(
        wl.proj / ".git",
        queue=[
            {"event": "enqueue", "n": 1, "ids": ["d778-9"], "repairs": [AREA], "me": "d778be9d"}
        ],
    )
    got = wl.run()
    assert HEADER not in got.out, got.out
