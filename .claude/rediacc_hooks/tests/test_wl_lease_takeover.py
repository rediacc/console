"""`--lease` reads a holder as the Stop hook does: a worker the roster calls not live is taken over, never refused.

The harness snapshot can still list a worker as running while its transcript proves the turn ended. The roster (`wl_roster.roster`, the source of the hook's "LEASED TO A FINISHED WORKER") reads that worker as `leased_dead`; `--lease` must reach the same reading instead of refusing with "held fresh". Each case has a control that differs by one planted fact: the transcript's last record.
"""

from __future__ import annotations

import json

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_lease_replace import held_by, line_of
from rediacc_hooks.tests.test_wl_roster import mk_sub


def snapshot_running(fix, worker: str) -> None:
    """The harness's last event: `worker` listed as a running subagent, with the session id and cwd the roster reads."""
    task = {
        "id": worker,
        "type": "subagent",
        "status": "running",
        "description": "fixture %s" % worker,
        "agent_type": "general-purpose",
    }
    event = {
        "session_id": wlfix.SID,
        "cwd": str(fix.proj),
        "background_tasks": [task],
    }
    fix.stem(".lastevent-%s.json" % wlfix.ME[:8]).write_text(
        json.dumps(event) + "\n", encoding="utf-8"
    )


def test_a_holder_the_roster_reads_as_finished_is_taken_over(wl):
    item = held_by(wl, "w1done")
    mk_sub(wl, "w1done", "general-purpose", age_min=30, last="end_turn", running=False)
    snapshot_running(wl, "w1done")
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new", "second claim")
    assert got.rc == 0, (got.out, got.err[:400])
    assert "w1done" in got.err, got.err
    assert "taking the lease over" in got.err, got.err
    assert "worker:w2new" in line_of(wl, item)


def test_control_a_holder_the_roster_reads_as_live_still_refuses(wl):
    item = held_by(wl, "w1live")
    mk_sub(wl, "w1live", "general-purpose", age_min=0, last="tool_use", running=False)
    snapshot_running(wl, "w1live")
    got = wl.cli("--lease", wlfix.ME, item, "+60", "worker:w2new", "second claim")
    assert got.rc != 0, (got.out, got.err)
    assert "--replace" in got.err, got.err
    assert "worker:w1live" in line_of(wl, item)
