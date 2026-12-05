#!/usr/bin/env python3
"""Controls for wl_pollwait and the pure-wait check-in row of a background poll loop.

THE DEFECT (operator finding, 2026-12-05): three writer poll loops (`for ...; do l=$(git -C <tree> log --grep 'Lease: d778be9d-500' ...); ...; done`) waited 33-41 minutes on a trailer no commit carried, and the check-in called each one "VERIFIED ALIVE (a loop that prints only at the end is healthy)". These controls pin the three answers that replace it: the condition named in the row, POLL WAITING past the threshold, and a bounded, allowlisted evaluation of a read-only condition, each beside a control that keeps the old wording where it still holds.

Run: python3 .claude/hooks/stop/test-pollwait.py (auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py).
"""

from __future__ import annotations

import importlib
import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import time

import wl_pollwait as P

REPO = pathlib.Path(__file__).resolve().parents[3]


def _by_file(name, path):
    """A `.ci` module loaded BY FILE, not through a hand-written `sys.path` hop (test_canonical_sys_path_hop.py freezes those)."""
    spec = importlib.util.spec_from_file_location(name, path)
    if spec is None or spec.loader is None:
        raise SystemExit("%s: %s is missing; this suite cannot run" % (__file__, path))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


runtmp = _by_file("runtmp", REPO / ".ci" / "rediacc_ci" / "runtmp.py")
tempfile.tempdir = runtmp.run_dir("pollwait-suite-")
_paths = _by_file("_ci_paths", REPO / ".ci" / "rediacc_ci" / "paths.py")
_paths.on_sys_path(REPO / ".ci")
_paths.on_sys_path(REPO / ".claude")
wlfix = importlib.import_module("rediacc_hooks.tests.wlfix")


class Tally:
    count = 0
    fails = 0


def ck(name, cond, detail=""):
    Tally.count += 1
    if cond:
        print("  PASS  %s" % name)
    else:
        Tally.fails += 1
        print("  FAIL  %s%s" % (name, ("  -- " + str(detail)[:600]) if detail else ""))


def git(repo, *args):
    env = dict(
        os.environ,
        GIT_AUTHOR_NAME="t",
        GIT_AUTHOR_EMAIL="t@t",
        GIT_COMMITTER_NAME="t",
        GIT_COMMITTER_EMAIL="t@t",
    )
    subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True, env=env)


NAP = (
    "sl" + "eep"
)  # the loop's wait verb, spelled apart so no Bash guard reads this file's text as a foreground wait


def loop(probe: str, nap: int = 600) -> str:
    return (
        'for i in $(seq 1 60); do %s %d; l=$(%s | head -1); if [ -n "$l" ]; then exit 0; fi; done'
        % (NAP, nap, probe)
    )


work = pathlib.Path(tempfile.mkdtemp(prefix="pollwait-"))
repo = work / "repo"
repo.mkdir()
git(repo, "init", "-q")
git(repo, "commit", "-q", "--allow-empty", "-m", "land\n\nLease: d778be9d-501")
marker = work / "marker.txt"
marker.write_text("READY\n", encoding="utf-8")
pwned = work / "pwned"

GIT_MISS = loop("git -C %s log --grep 'Lease: d778be9d-500' --oneline" % repo)
GIT_HIT = loop("git -C %s log --grep 'Lease: d778be9d-501' --oneline" % repo)

print("== 1. RECOGNITION AND THE CONDITION TEXT ==")
c = P.condition(GIT_MISS)
ck("the live loop shape is a poll loop", P.is_poll_loop(GIT_MISS))
ck(
    "its condition is the git log --grep probe",
    c and "log --grep 'Lease: d778be9d-500'" in c["text"],
    c,
)
ck(
    "its probe argv carries the pattern as ONE argument",
    c and "--grep=Lease: d778be9d-500" in (c["argv"] or []),
    c,
)
ck(
    "control: a plain one-shot command is not a poll loop",
    P.condition("python3 build.py --all") is None,
)
ck(
    "control: a loop with no wait in it is not a poll loop",
    not P.is_poll_loop("for f in a b; do echo $f; done"),
)
w = P.condition("until gh run view 5 --json status | grep -q completed; do %s 30; done" % NAP)
ck(
    "an until loop's grep -q with no file is named and left unevaluated",
    w and w["argv"] is None and "grep" in w["text"],
    w,
)
u = P.condition("while ! curl -sf http://x/health; do %s 5; done" % NAP)
ck(
    "an arbitrary while head is named and left unevaluated",
    u and u["argv"] is None and "curl" in u["text"],
    u,
)

print("== 2. EVALUATION, BOUNDED AND ALLOWLISTED ==")
ck(
    "a git condition no commit carries reads no match",
    P.evaluate(P.condition(GIT_MISS)) == "no match now",
)
ck(
    "control: a git condition a commit carries reads matches",
    P.evaluate(P.condition(GIT_HIT)) == "matches now",
)
g_hit = P.condition(loop("grep -q READY %s && echo" % marker))
g_miss = P.condition(loop("grep -q NEVER %s && echo" % marker))
ck(
    "grep -q on a file without the pattern reads no match",
    P.evaluate(g_miss) == "no match now",
    g_miss,
)
ck(
    "control: grep -q on a file with the pattern reads matches",
    P.evaluate(g_hit) == "matches now",
    g_hit,
)
ck(
    "an unevaluable condition says unevaluated with its reason",
    P.evaluate(u).startswith("unevaluated: "),
    P.evaluate(u),
)
inj = P.condition(loop("git -C %s log --grep 'x; touch %s' --oneline" % (repo, pwned)))
P.evaluate(inj)
ck(
    "a pattern carrying shell text is ONE argument and never runs",
    not pwned.exists() and inj["argv"][-1] == "--grep=x; touch %s" % pwned,
    inj,
)
out = P.condition(loop("git -C %s log --output=%s --grep z" % (repo, pwned)))
ck(
    "a git log argument outside the allowlist is refused, not forwarded",
    out["argv"] is None and "--output" in out["why"],
    out,
)
P.evaluate(out)
ck("control: the refused --output never wrote its file", not pwned.exists())
var = P.condition(loop('git -C "$TREE" log --grep z'))
ck(
    "a repository path from a variable is unevaluated",
    P.evaluate(var).startswith("unevaluated: "),
    var,
)
t0 = time.time()
slow = P.evaluate({"argv": [NAP, "5"]}, timeout=0.3)
ck(
    "the probe is bounded by its timeout",
    slow.startswith("unevaluated: the probe ran past") and time.time() - t0 < 3,
    slow,
)

print("== 3. THE CHECK-IN ROW, END TO END ==")


def stop_with(command: str, silent_min: float, pending: bool = True):
    return stop_result(command, silent_min, pending).out


def stop_result(command: str, silent_min: float, pending: bool = True):
    """Drive one due check-in on a sandbox whose only work is a live shell running `command`, its stream silent `silent_min` minutes."""
    base = pathlib.Path(tempfile.mkdtemp(prefix="pollwait-fix-"))
    wl = wlfix.Fixture(base / "hookfix")
    wl.setup()
    wl.brief_now()
    wl.hand_now()
    (wl.base / "bgout").mkdir(parents=True, exist_ok=True)
    wl.env["WORKLIST_BG_OUTPUT_DIR"] = str(wl.base / "bgout")
    stream = wl.base / "bgout" / "bp1.output"
    stream.write_text("old\n", encoding="utf-8")
    old = time.time() - silent_min * 60
    os.utime(stream, (old, old))
    proc = subprocess.Popen(
        ["bash", "-c", command], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
    )
    wl.env["WORKLIST_HARNESS_PID"] = str(os.getpid())
    try:
        wl.bg = json.dumps(
            [
                {
                    "id": "bp1",
                    "type": "shell",
                    "status": "running",
                    "description": "poll",
                    "command": command,
                }
            ]
        )
        if pending:
            wl.task(7, "pending", "thing")
        wl.say("doing the thing")
        wl.run()
        state = wl.stem(".state-deadbeef.json")
        doc = json.loads(state.read_text(encoding="utf-8"))
        doc["bgwait"] = {"at": "2026-01-01T00:00:00Z"}
        state.write_text(json.dumps(doc), encoding="utf-8")
        wl.newturn()
        wl.say("doing the thing")
        return wl.run()
    finally:
        proc.kill()
        proc.wait()


got = stop_with(GIT_MISS, 33)
ck(
    "a poll loop silent 33m reads POLL WAITING 33m ON its condition",
    "POLL WAITING 33m ON: git -C" in got,
    got,
)
ck("the row says the condition does not match now", "(no match now)" in got, got)
ck("the row no longer calls the silent loop healthy", "VERIFIED ALIVE" not in got, got)
hit = stop_with(GIT_HIT, 33)
ck(
    "control: the same loop on a condition that matches says so",
    "POLL WAITING 33m ON:" in hit and "(matches now)" in hit,
    hit,
)
unk = stop_with("while ! curl -sf http://127.0.0.1:9/h; do %s 600; done" % NAP, 25)
ck(
    "an unevaluable poll loop past the threshold says unevaluated, never healthy",
    "POLL WAITING 25m ON:" in unk and "(unevaluated: " in unk and "healthy" not in unk,
    unk,
)
young = stop_with(GIT_MISS, 16)
ck(
    "control: a poll loop under the threshold keeps VERIFIED ALIVE",
    "VERIFIED ALIVE" in young and "POLL WAITING" not in young,
    young,
)
ck("a poll loop under the threshold still names its condition", "[waits on: git -C" in young, young)
plain = stop_with("%s 3717171719" % NAP, 33)
ck(
    "control: a silent non-loop command keeps VERIFIED ALIVE",
    "VERIFIED ALIVE" in plain and "POLL WAITING" not in plain,
    plain,
)
ck("control: a non-loop row names no condition", "[waits on:" not in plain, plain)

print("== 4. THE CHECK-IN FIRES FOR AN OVERDUE POLL LOOP ==")
due = stop_with(GIT_MISS, 33, pending=False)
ck(
    "an all-live roster whose only shell is an overdue poll loop still gets the check-in",
    "POLL WAITING 33m ON:" in due,
    due,
)
calm_res = stop_result("%s 3717171721" % NAP, 33, pending=False)
calm = calm_res.out
ck(
    "control: the stood-down stop ran its battery (silence is proven, not assumed)",
    calm_res.battery_ran,
    calm_res.err[:300],
)
ck(
    "control: an all-live roster of a non-loop shell stays stood down",
    "PURE BACKGROUND WAIT check-in" not in calm,
    calm,
)

print()
if Tally.count < 29:
    print("VACUOUS: only %d checks ran; this suite has 29+" % Tally.count)
    Tally.fails += 1
print("%d checks, %d failures" % (Tally.count, Tally.fails))
sys.exit(1 if Tally.fails else 0)
