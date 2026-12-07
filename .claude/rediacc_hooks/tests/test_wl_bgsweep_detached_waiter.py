"""wl_bgsweep: the only waiter on a job started detached is not a kill order while the file it polls still grows.

2026-12-07: a proof cycle ran under `setsid nohup ... > /tmp/wn-owed/proofcycle-1538.log`, with `/usr/bin/time -o proofcycle-1538.log.time` writing `rc=` at the end, and one background shell waited with `until grep -q '^rc=' /tmp/wn-owed/proofcycle-1538.log.time; do sleep 60; done`. The harness does not own a detached job and never reports it ending, so that loop was the session's one notification; `bg-orphan` ordered it killed as a pure wait loop once 20 minutes old. The exemption holds only for the ONLY waiter on its target and only while the polled file (or, while that is absent, the file it extends by a suffix) changed within the threshold.

Run: python3 -m pytest .claude/rediacc_hooks/tests/test_wl_bgsweep_detached_waiter.py -q
"""

from __future__ import annotations

import os
import time

import pytest

from rediacc_hooks.tests import wlfix

B = wlfix.import_wl("wl_bgsweep")
M = wlfix.import_wl("worklist_messages")

WRAP = (
    "/bin/bash -B -c source /home/u/.claude/shell-snapshots/snap.sh 2>/dev/null || true && "
    "eval '%s' < /dev/null && pwd -P >| /tmp/claude-1a2b-cwd /bin/bash"
)
LIM = B.BGSWEEP_AGE_MIN * 60


@pytest.fixture(autouse=True)
def _anchor(monkeypatch):
    monkeypatch.setenv("WORKLIST_HARNESS_PID", "1")


def run(rows, stdout, live):
    table = [(1, 0, "claude", 0), *rows]
    return B.findings(
        table,
        [(p, pp, c) for p, pp, c, _a in table],
        live_ids=set(live),
        stdout_task=stdout.get,
        pgid_of=lambda p: p,
        target_note=lambda _t: "target note",
    )


def kinds(found):
    return sorted((f.pid, f.kind) for f in found)


def waiter(path):
    return "until grep -q '^rc=' %s; do sleep 60; done" % path


def _age(path, minutes):
    stamp = time.time() - minutes * 60
    os.utime(path, (stamp, stamp))


def test_the_only_waiter_on_a_detached_job_whose_log_grows_is_not_killed(tmp_path):
    """The real shape: the `.log.time` file is absent until the end, the `.log` it extends grows."""
    log = tmp_path / "proofcycle-1538.log"
    log.write_text("step 3 of 9\n", encoding="utf-8")
    probe = waiter(str(log) + ".time")
    assert B.wait_target(probe), probe
    got = run([(2, 1, WRAP % probe, LIM * 3)], {2: "bwait1"}, {"bwait1"})
    assert got == [], got


def test_the_only_waiter_whose_polled_file_itself_grows_is_not_killed(tmp_path):
    out = tmp_path / "run.out"
    out.write_text("still going\n", encoding="utf-8")
    got = run([(2, 1, WRAP % waiter(str(out)), LIM * 3)], {2: "bwait1"}, {"bwait1"})
    assert got == [], got


def test_control_the_only_waiter_whose_file_stopped_is_still_a_kill_order(tmp_path):
    """Silent control: one fact differs, the log has not moved for twice the threshold."""
    log = tmp_path / "proofcycle-1538.log"
    log.write_text("step 3 of 9\n", encoding="utf-8")
    _age(log, B.BGSWEEP_AGE_MIN * 2)
    got = run([(2, 1, WRAP % waiter(str(log) + ".time"), LIM * 3)], {2: "bwait1"}, {"bwait1"})
    assert kinds(got) == [(2, B.WAIT_LOOP)], got
    assert B.is_kill_order(got[0])


def test_control_a_waiter_on_no_file_at_all_is_still_a_kill_order(tmp_path):
    got = run(
        [(2, 1, WRAP % waiter(str(tmp_path / "absent.log.time")), LIM * 3)],
        {2: "bwait1"},
        {"bwait1"},
    )
    assert kinds(got) == [(2, B.WAIT_LOOP)], got


def test_control_two_waiters_on_one_growing_target_are_both_still_reported(tmp_path):
    """The exemption is for the ONLY waiter: a second one on the same file is still owed a kill."""
    log = tmp_path / "proofcycle-1538.log"
    log.write_text("step 3 of 9\n", encoding="utf-8")
    probe = WRAP % waiter(str(log) + ".time")
    got = run(
        [(2, 1, probe, LIM * 3), (3, 1, probe, LIM * 2)],
        {2: "bwait1", 3: "bwait2"},
        {"bwait1", "bwait2"},
    )
    assert kinds(got) == [(2, B.WAIT_LOOP), (3, B.WAIT_LOOP)], got


def test_the_kill_order_names_the_wake_timer_as_a_detached_waiters_replacement():
    assert "wl_wake.py" in M.V_BG_ORPHAN
    assert "setsid nohup" in M.V_BG_ORPHAN
