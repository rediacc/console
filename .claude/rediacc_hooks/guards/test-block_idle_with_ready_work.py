#!/usr/bin/env python3
"""Control harness for block_idle_with_ready_work: a `Yield` is refused while the session owes staffing, and passes with nothing owed, under a pause, in the landing tree, on a fresh `--owed-ok` record, and when the staffing read fails.

Each payload runs through the real dispatcher in a subprocess, the guard alone and then the whole `pre-yield` chain, with `WL_STAFFING_STATE` pointed at a scratch file so the live queue, survey and roster are never read, and `TMPDIR` at a scratch directory so the owed-ok sidecar is this test's own.
"""

from __future__ import annotations

import importlib
import json
import math
import os
import pathlib
import sys
import tempfile
import time
from typing import Any

import _hookpath

from rediacc_hooks import syspath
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
# A background writer's wait: the harness puts `agent_id` and `agent_type` on a sub-agent's tool call only.
SUBAGENT = {
    "tool_name": "Yield",
    "tool_input": {},
    "session_id": SESSION,
    "agent_id": "a1b2c3d4e5f6",
    "agent_type": "general-purpose",
}
# The same payload with the sub-agent marker removed is the lead's wait, still refused.
LEAD = {k: v for k, v in SUBAGENT.items() if k not in ("agent_id", "agent_type")}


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
CASES: list[Any] = [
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
    ("a sub-agent's wait with staffing owed", {"order": ORDER}, False, "", {"payload": SUBAGENT}),
    (
        "the same wait without the sub-agent marker",
        {"order": ORDER},
        True,
        "STAFF READY WORK",
        {"payload": LEAD},
    ),
]


def _escape_through_wake_guard():
    """The escape the refusal prints, run as printed with a reason filled in, through block_short_wake_timeout: refused in the foreground with a suggested form that keeps `--owed-ok` and its reason, admitted as its own background call at wl_wake's timeout."""
    fails = []
    with tempfile.TemporaryDirectory() as tmp:
        proc = _run(tmp, {"order": ORDER})
    lines = [ln.strip() for ln in proc.stderr.splitlines() if "--owed-ok '<reason>'" in ln]
    if not lines:
        return ["the refusal prints no `--owed-ok '<reason>'` escape: %s" % proc.stderr[-300:]]
    command = lines[-1].replace("'<reason>'", "'waiting on the gate run'")
    syspath.on_sys_path(syspath.STOP_DIR)
    wl_wake = importlib.import_module("wl_wake")

    timeout = math.ceil(wl_wake.harness_timeout_ms(wl_wake.WAKE_DEFAULT_MIN))
    for label, extra, refuse in (
        ("foreground", {}, True),
        ("background", {"run_in_background": True, "timeout": timeout}, False),
    ):
        payload = {"tool_name": "Bash", "tool_input": dict({"command": command}, **extra)}
        got = _harness.run(
            ["python3", str(DISPATCH), "block_short_wake_timeout"],
            input=json.dumps(payload),
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        where = "the printed escape %r, %s" % (command, label)
        if got.returncode != (2 if refuse else 0):
            fails.append("%s: rc=%d %s" % (where, got.returncode, got.stderr[-300:]))
        if refuse and "--owed-ok 'waiting on the gate run'" not in got.stderr:
            fails.append("%s: the suggested form drops --owed-ok: %s" % (where, got.stderr[-400:]))
    return fails


def main():
    fails = _escape_through_wake_guard()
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
    print("%d case(s) and 2 escape case(s) passed; FAILURES: 0" % (2 * len(CASES)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
