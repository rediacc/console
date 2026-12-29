#!/usr/bin/env python3
"""Controls for wl_wake: a duplicate start waits for the live timer instead of exiting at once.

The harness wakes the session on ANY background exit, so a duplicate start that returned at once woke the session early (operator 2026-12-11).

Run: python3 .claude/hooks/stop/test-wl_wake.py
"""

from __future__ import annotations

import atexit
import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

import wl_wake as W

# The judge caches and the worklist state of the hook code this suite drives land under `$TMPDIR/claude-worklist/`. A standalone suite deletes what it created, and removing that directory by name from the inherited TMPDIR would take a live session's state with it, so the suite works in a private TMPDIR of its own and removes that whole directory at exit.
_PRIVATE_TMP = tempfile.mkdtemp(prefix="suite-private-")
os.environ["TMPDIR"] = _PRIVATE_TMP
tempfile.tempdir = None
atexit.register(shutil.rmtree, _PRIVATE_TMP, ignore_errors=True)

ME = "abcdef12"


class Tally:
    count = 0
    fails = 0


def ck(name, cond, detail=""):
    Tally.count += 1
    if cond:
        print("  PASS  %s" % name)
    else:
        Tally.fails += 1
        print("  FAIL  %s%s" % (name, ("  -- " + str(detail)) if detail else ""))


def run_main(minutes):
    """(rc, stdout, seconds) of a start in this process."""
    out = io.StringIO()
    t0 = time.time()
    with contextlib.redirect_stdout(out):
        rc = W.main(["wl_wake.py", ME, "--minutes", str(minutes)])
    return rc, out.getvalue(), time.time() - t0


def spawn_holder(lifetime, until_in, release_lock):
    """A live stand-in timer: a process whose cmdline names wl_wake, holding the lock until `until_in` seconds from now."""
    path = W.lock_path(ME)
    code = "import os,sys,time\ntime.sleep(float(sys.argv[2]))\nif sys.argv[3] == '1':\n    os.unlink(sys.argv[1])\n"
    proc = subprocess.Popen(
        [
            sys.executable,
            "-c",
            code,
            str(path),
            str(lifetime),
            "1" if release_lock else "0",
            "wl_wake",
        ]
    )
    # On a busy machine the command line of a process that has just started can still read as empty.
    ready = time.time() + 20
    while not W.is_waker_pid(proc.pid):
        if time.time() > ready:
            proc.kill()
            proc.wait()
            raise SystemExit("the stand-in timer (pid %d) did not start within 20 s" % proc.pid)
        time.sleep(0.01)
    now = time.time()
    path.write_text(
        json.dumps(
            {"pid": proc.pid, "start": now, "until": now + until_in, "minutes": until_in / 60}
        ),
        encoding="utf-8",
    )
    return proc


# The upper bounds stay below what a missing bound would take (a holder that lives 30 s or 60 s) and leave a loaded host room: beside a full check run a start alone can take seconds.
saved = (
    tempfile.tempdir,
    W.staffing_owed,
    getattr(W, "JOIN_GRACE_S", None),
    getattr(W, "JOIN_POLL_S", None),
)
saved_report = W.wake_report
holder = None
try:
    with tempfile.TemporaryDirectory() as tmp:
        tempfile.tempdir = tmp
        W.staffing_owed = lambda *_a, **_k: {}
        W.wake_report = lambda *_a, **_k: "WAKE REPORT"
        W.JOIN_GRACE_S = 1.0
        W.JOIN_POLL_S = 0.2

        print("== 1. A DUPLICATE START WAITS FOR THE LIVE TIMER ==")
        # The duplicate asks for 6 s, later than the holder's 3 s, so the earliest-wake rule (2026-12-17) leaves the holder's time alone: a shorter request would bring the lock forward, which this stand-in holder never re-reads.
        holder = spawn_holder(lifetime=3.0, until_in=3.0, release_lock=True)
        rc, out, secs = run_main(0.1)
        holder.wait()
        ck("rc 0", rc == 0, rc)
        ck(
            "did not return before the holder exited (>= 2.5 s)",
            secs >= 2.5,
            "returned after %.2f s: %r" % (secs, out),
        )
        ck(
            "returned within the grace after the holder exited (< 20 s)",
            secs < 20.0,
            "%.2f s" % secs,
        )
        ck(
            "one short JOINED line, no second wake report",
            "JOINED" in out and "WAKE REPORT" not in out,
            out,
        )

        print("== 2. CONTROL: NO LIVE HOLDER, A START ARMS AND FIRES AT ITS OWN DEADLINE ==")
        W.lock_path(ME).unlink(missing_ok=True)
        rc, out, secs = run_main(0.05)
        ck("rc 0", rc == 0, rc)
        ck("armed, then fired the wake report", "ARMED" in out and "WAKE REPORT" in out, out)
        ck(
            "fired near its own deadline (3 s, upper bound 20 s for a loaded host)",
            2.5 <= secs < 20.0,
            "%.2f s" % secs,
        )

        print(
            "== 3. UPPER BOUND: A LINGERING HOLDER DOES NOT HOLD THE DUPLICATE PAST until + grace =="
        )
        # 3 s requested against the holder's 1 s, so the lock keeps the holder's time (earliest wake wins).
        holder = spawn_holder(lifetime=30.0, until_in=1.0, release_lock=False)
        rc, out, secs = run_main(0.05)
        ck("rc 0", rc == 0, rc)
        ck(
            "returned at about until + grace (>= 1.5 s, < 20 s)",
            1.5 <= secs < 20.0,
            "%.2f s" % secs,
        )
        ck(
            "the holder is still alive (the bound, not its exit, ended the wait)",
            holder.poll() is None,
        )

        print("== 4. LIMIT: A HOLDER ARMED LONGER THAN THE DUPLICATE'S OWN HARNESS TIMEOUT ==")
        holder.kill()
        holder.wait()
        holder = spawn_holder(lifetime=60.0, until_in=3600.0, release_lock=False)
        t0 = time.time()
        W.join(ME, json.loads(W.lock_path(ME).read_text(encoding="utf-8")), limit=t0 + 1.0)
        secs = time.time() - t0
        ck(
            "join returned at its own limit (>= 0.9 s, < 20 s), not early and not at the holder's until",
            0.9 <= secs < 20.0,
            "%.2f s" % secs,
        )
finally:
    if holder is not None and holder.poll() is None:
        holder.kill()
        holder.wait()
    # main() registers `release(me)` at exit; with tempdir restored below it would run against the suite's real TMPDIR and plant a lock guard there, which the leak check counts.
    atexit.unregister(W.release)
    tempfile.tempdir, W.staffing_owed, W.wake_report = saved[0], saved[1], saved_report
    for name, val in (("JOIN_GRACE_S", saved[2]), ("JOIN_POLL_S", saved[3])):
        if val is not None:
            setattr(W, name, val)
        elif hasattr(W, name):
            delattr(W, name)

print()
print("%d checks, %d failures" % (Tally.count, Tally.fails))
sys.exit(1 if Tally.fails else 0)
