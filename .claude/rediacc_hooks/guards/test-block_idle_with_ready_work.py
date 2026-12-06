#!/usr/bin/env python3
"""Control harness for block_idle_with_ready_work: a `Yield` is refused while the session owes staffing, and passes with nothing owed, under a pause, in the landing tree, on a fresh `--owed-ok` record, and when the staffing read fails.

Each payload runs through the real dispatcher in a subprocess, the guard alone and then the whole `pre-yield` chain, with `WL_STAFFING_STATE` pointed at a scratch file so the live queue, survey and roster are never read, and `TMPDIR` at a scratch directory so the owed-ok sidecar is this test's own.
"""

from __future__ import annotations

import json
import os
import pathlib
import sys
import tempfile
import time

import _hookpath

from rediacc_hooks.guards import _harness

DISPATCH = pathlib.Path(__file__).resolve().parents[1] / "dispatch.py"
STEM = "block_idle_with_ready_work"
SESSION = "0000cafe-1111-2222-3333-444455556666"
ME = SESSION[:8]
ORDER = (
    "READY WORK UNSTAFFED (blocks at every effort level).\n"
    "STAFF READY WORK: 1 cluster(s) and 1 live target(s) of round feedf00d's survey s.md have "
    "ready work.\n"
    "  - CL-A a1a1a1a1: plan-a A1"
)
NO_SESSION = {"tool_name": "Yield", "tool_input": {}}


def _run(tmp, state, argv=(STEM,), payload=None, owed_ok_age_s=None):
    tmp = pathlib.Path(tmp)
    seam = tmp / "staffing.json"
    seam.write_text("{not json" if state is None else json.dumps(state))
    if owed_ok_age_s is not None:
        wake = tmp / "claude-worklist" / "wake"
        wake.mkdir(parents=True, exist_ok=True)
        (wake / ("%s.owed-ok.json" % ME)).write_text(
            json.dumps({"at": time.time() - owed_ok_age_s, "reason": "waiting on the gate run"})
        )
    if payload is None:
        payload = {"tool_name": "Yield", "tool_input": {}, "session_id": SESSION}
    env = dict(os.environ, WL_STAFFING_STATE=str(seam), TMPDIR=str(tmp), HOME=str(tmp))
    return _harness.run(
        ["python3", str(DISPATCH), *argv],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        env=env,
        timeout=60,
        check=False,
    )


# (label, state, refused, stderr needle, extra arguments)
CASES = [
    ("staffing owed", {"order": ORDER}, True, "STAFF READY WORK", {}),
    ("nothing owed", {"order": ""}, False, "", {}),
    ("paused", {"order": ORDER, "paused": True}, False, "", {}),
    ("the landing tree", {"order": ORDER, "stood": "the landing tree"}, False, "", {}),
    (
        "a fresh owed-ok record",
        {"order": ORDER},
        False,
        "recorded --owed-ok",
        {"owed_ok_age_s": 60},
    ),
    ("an expired owed-ok record", {"order": ORDER}, True, "--owed-ok", {"owed_ok_age_s": 31 * 60}),
    ("an unreadable staffing state", None, False, "STAFFING READ FAILED", {}),
    (
        "a read note beside the order",
        {"order": ORDER, "notes": ["roster blind"]},
        True,
        "STAFFING READ FAILED: roster blind",
        {},
    ),
    ("no session id", {"order": ORDER}, False, "", {"payload": NO_SESSION}),
]


def main():
    fails = []
    for argv in ((STEM,), ("--chain", "pre-yield")):
        for label, state, refuse, needle, kw in CASES:
            with tempfile.TemporaryDirectory() as tmp:
                proc = _run(tmp, state, argv=argv, **kw)
            where = "%s / %s" % (" ".join(argv), label)
            if refuse and proc.returncode != 2:
                fails.append(
                    "%s: admitted (rc=%d) %s" % (where, proc.returncode, proc.stderr[-300:])
                )
            elif not refuse and proc.returncode != 0:
                fails.append(
                    "%s: refused (rc=%d) %s" % (where, proc.returncode, proc.stderr[-300:])
                )
            if needle and needle not in proc.stderr:
                fails.append("%s: stderr lacks %r: %s" % (where, needle, proc.stderr[-300:]))
            exits = "wl_wake.py %s --owed-ok" % ME
            if refuse and ("runner-hold:" not in proc.stderr or exits not in proc.stderr):
                fails.append("%s: the refusal lacks its exits: %s" % (where, proc.stderr[-400:]))
    if fails:
        print("FAILURES: %d" % len(fails))
        for f in fails:
            print("  " + f)
        return 1
    print("%d case(s) passed; FAILURES: 0" % (2 * len(CASES)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
