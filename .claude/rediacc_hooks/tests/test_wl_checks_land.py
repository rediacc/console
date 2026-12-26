"""The big-batch landing trigger orders the land-queue drainer, not a hand `--batch-all` (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f).

Over 101 timed landings a batch of ten leases or more took about 25 minutes and about 30 gate runs per landed lease, a 69-lease `--batch-all` 50 to 106 minutes, and two landers at once voided each other's gate readings. The drainer lands at most 12 leases per batch and is the one lander, so the trigger queues the rows through it and says why.
"""

from __future__ import annotations

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_land_trigger import _drive, _repo, _row

CK = wlfix.import_wl("wl_checks")
WT = wlfix.import_wl("wl_worktrees")

ME = "abcd1234"
QUEUE = "./run.sh worktree land --queue w1 w2 w3 w4 --me %s" % ME


def test_the_due_trigger_queues_every_row_through_the_drainer(tmp_path, monkeypatch):
    rows = [_row("w%d" % n) for n in range(1, 5)]
    _queued, blocked = _drive(monkeypatch, _repo(tmp_path), rows, held=["w9"], queued_ids=[])
    assert [b[0] for b in blocked] == ["worktree-unlanded"]
    text = blocked[0][2]
    assert QUEUE in text, text
    assert text.count("worktree land --queue w") == 1, text
    assert "--batch-all --all" not in text, "a hand --batch-all is no longer the order"
    assert "at most 12" in text, "the message says why: the drainer's batch cap"
    assert "--batch-all is refused while the drainer runs" in text, text


def test_the_rows_name_the_queue_line_once_for_every_lease():
    got = {"unlanded": [_row("w1"), _row("w2")], "armed": []}
    text = WT.unlanded_lines(got, ME)
    assert text.splitlines()[-1].strip() == "./run.sh worktree land --queue w1 w2 --me %s" % ME


def test_control_the_running_land_note_keeps_the_rows_and_drops_the_order():
    """`_lease_rows_only` strips the landing order from the rows a running land's note lists; it must strip the queue line now that the rows end in one."""
    got = {"unlanded": [_row("w1"), _row("w2")], "armed": []}
    text = CK._lease_rows_only(WT.unlanded_lines(got, ME))
    assert "w1 (" in text, text
    assert "w2 (" in text, text
    assert "worktree land" not in text, text
