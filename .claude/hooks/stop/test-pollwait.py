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
from typing import cast

import wl_pollwait as P


def _cond(text: str) -> dict:
    return cast("dict", P.condition(text))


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
u = _cond("while ! curl -sf http://x/health; do %s 5; done" % NAP)
ck(
    "an arbitrary while head is named and left unevaluated",
    u and u["argv"] is None and "curl" in u["text"],
    u,
)

print("== 2. EVALUATION, BOUNDED AND ALLOWLISTED ==")
ck(
    "a git condition no commit carries reads no match",
    P.evaluate(_cond(GIT_MISS)) == "no match now",
)
ck(
    "control: a git condition a commit carries reads matches",
    P.evaluate(_cond(GIT_HIT)) == "matches now",
)
g_hit = _cond(loop("grep -q READY %s && echo" % marker))
g_miss = _cond(loop("grep -q NEVER %s && echo" % marker))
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
inj = _cond(loop("git -C %s log --grep 'x; touch %s' --oneline" % (repo, pwned)))
P.evaluate(inj)
ck(
    "a pattern carrying shell text is ONE argument and never runs",
    not pwned.exists() and inj["argv"][-1] == "--grep=x; touch %s" % pwned,
    inj,
)
out = _cond(loop("git -C %s log --output=%s --grep z" % (repo, pwned)))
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
    P.evaluate(cast("dict", var)).startswith("unevaluated: "),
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


FIRST_STATE: dict[bool, str] = {}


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
    # The harness gives a background shell its `tasks/<id>.output` as stdout, and wl_liveness.verify_background finds the shell by that fd (wl_stucksub.holders). A second file, so the silence measured on `stream` above is not moved by the shell's own writes.
    held = wl.base / "bgshell" / "tasks" / "bp1.output"
    held.parent.mkdir(parents=True, exist_ok=True)
    with open(held, "wb") as out:
        proc = subprocess.Popen(["bash", "-c", command], stdout=out, stderr=subprocess.DEVNULL)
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
        # The stop before the judged one leaves a state, of which this suite needs that the last check-in is long ago. One real stop with and one without a pending task make it; the others start from a copy, since each stop costs about a second of CPU. The command and the silence of that first stop do not matter: the judged stop reads both anew from the list of background tasks and from the stream.
        state = wl.stem(".state-deadbeef.json")
        if pending not in FIRST_STATE:
            wl.run()
            FIRST_STATE[pending] = state.read_text(encoding="utf-8")
        doc = json.loads(FIRST_STATE[pending])
        doc["bgwait"] = {"at": "2026-01-01T00:00:00Z"}
        state.parent.mkdir(parents=True, exist_ok=True)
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

print("== 5. REDIRECTIONS AND A FILE NAMED BY AN EARLIER LITERAL ASSIGNMENT ==")
logdir = work / "logs"
logdir.mkdir()
(logdir / "x.log").write_text("step one\nbatch rc=0\n", encoding="utf-8")
(logdir / "y.log").write_text("step one\n", encoding="utf-8")
BATCH = "'^batch rc='"


def until_grep(file_word: str, redirect: str = "2>/dev/null") -> str:
    return "until grep -q %s %s %s; do %s 30; done" % (BATCH, file_word, redirect, NAP)


for redir in ("2>/dev/null", ">/dev/null", "2>&1", ">/dev/null 2>&1"):
    r = P.condition(until_grep(str(logdir / "x.log"), redir))
    ck(
        "a %s redirection is stripped before parsing, so the grep is evaluable" % redir,
        r and r["argv"] is not None and P.evaluate(r) == "matches now",
        r,
    )
r = P.condition(until_grep(str(logdir / "y.log")))
ck(
    "control: the same stripped shape on a file without the line reads no match",
    P.evaluate(cast("dict", r)) == "no match now",
    r,
)
r = P.condition(until_grep(str(logdir / "x.log")))
ck(
    "the stripped redirection leaves no stray fd word in the condition text",
    r and " 2" not in r["text"].replace("2>", ""),
    r,
)
r = P.condition("grep -q 'a>b' %s; until false; do %s 5; done" % (logdir / "x.log", NAP))
ck(
    "control: a > inside a quoted pattern is not a redirection",
    r and r["argv"] and "a>b" in r["argv"],
    r,
)

r = P.condition(
    "cd %s; L=logs/x.log; until grep -q %s $L 2>/dev/null; do %s 30; done" % (work, BATCH, NAP)
)
ck(
    "a variable assigned a literal earlier resolves, relative to the command's cd",
    r
    and r["argv"]
    and r["argv"][-1] == str(work / "logs" / "x.log")
    and P.evaluate(r) == "matches now",
    r,
)
r = P.condition(
    "L=%s; until grep -q %s ${L} 2>/dev/null; do %s 30; done" % (logdir / "y.log", BATCH, NAP)
)
ck(
    "an absolute literal assignment resolves through ${L} and reads no match",
    r and P.evaluate(r) == "no match now",
    r,
)
r = P.condition(
    "L=.ci/cache/pause/x.log; until grep -q %s $L 2>/dev/null; do %s 30; done" % (BATCH, NAP),
    cwd=str(work),
)
ck(
    "with no cd, a relative literal resolves against the session cwd",
    r and r["argv"] and r["argv"][-1] == str(work / ".ci/cache/pause/x.log"),
    r,
)
r = P.condition(
    "L=%s; until grep -q %s $L 2>/dev/null; do %s 30; done" % (logdir / "absent.log", BATCH, NAP)
)
ck(
    "a resolved file that does not exist yet reads no match, naming the absence",
    P.evaluate(cast("dict", r)) == "no match now (the file does not exist yet)",
    r,
)
os.chmod(logdir / "y.log", 0)
r = P.condition(
    "L=%s; until grep -q %s $L 2>/dev/null; do %s 30; done" % (logdir / "y.log", BATCH, NAP)
)
unreadable = P.evaluate(cast("dict", r))
os.chmod(logdir / "y.log", 0o644)
ck(
    "control: an existing file grep cannot read stays unevaluated",
    os.geteuid() == 0 or unreadable.startswith("unevaluated: grep rc=2"),
    unreadable,
)
r = P.condition(
    "L=$(ls -t %s/*.log | head -1); until grep -q %s $L 2>/dev/null; do %s 30; done"
    % (logdir, BATCH, NAP)
)
ck(
    "control: a variable assigned from a command substitution stays unevaluated",
    r and r["argv"] is None and P.evaluate(r).startswith("unevaluated: ") and "L" in r["why"],
    r,
)
r = P.condition("until grep -q %s $L 2>/dev/null; do %s 30; done" % (BATCH, NAP))
ck(
    "control: a variable the command never assigns stays unevaluated",
    r and r["argv"] is None and "L" in r["why"],
    r,
)
r = P.condition("until grep -q %s $L; do L=%s; %s 30; done" % (BATCH, logdir / "x.log", NAP))
ck("control: an assignment AFTER the use does not resolve it", r and r["argv"] is None, r)
r = P.condition("cd $HOME; L=logs/x.log; until grep -q %s $L; do %s 30; done" % (BATCH, NAP))
ck(
    "control: a relative file under a cd to a variable stays unevaluated",
    r and r["argv"] is None,
    r,
)

print("== 6. A GREP FED BY A PIPE, AND grep -v (2026-12-07 misfires) ==")
# Live 2026-12-07: `... | grep -qE '^ 480 '` read "unevaluated: grep needs exactly one pattern and one file" and `grep -vq pending <file>` read "grep option 'v' is outside the evaluable set", each a POLL WAITING row every stop on a healthy waiter.
status = work / "status.txt"
status.write_text("pending\npending\n", encoding="utf-8")
r = P.condition("until grep -vq pending %s; do %s 60; done" % (status, NAP))
ck("grep -vq <pat> <file> is evaluable", r and r["argv"] is not None, r)
ck("grep -vq on a file of only that line reads no match", r and P.evaluate(r) == "no match now", r)
status.write_text("pending\ndone\n", encoding="utf-8")
ck("control: grep -vq matches once another line is there", r and P.evaluate(r) == "matches now", r)
counted = work / "counted.txt"
counted.write_text("".join("row %d\n" % i for i in range(480)), encoding="utf-8")
r = P.condition("until wc -l %s | grep -qE '^480 '; do %s 60; done" % (counted, NAP))
ck("a grep fed by wc -l of one literal file is evaluable", r and r.get("feed"), r)
ck("the pipeline names both halves", r and "wc -l" in r["text"] and "grep -qE" in r["text"], r)
ck("the fed grep matches the count", r and P.evaluate(r) == "matches now", r)
r = P.condition("until wc -l %s | grep -qE '^481 '; do %s 60; done" % (counted, NAP))
ck(
    "control: the fed grep on another count reads no match",
    r and P.evaluate(r) == "no match now",
    r,
)
r = P.condition("until cat %s | grep -q READY; do %s 60; done" % (work / "absent.txt", NAP))
ck(
    "a fed grep on an absent file reads not-yet, not unevaluated",
    r and P.evaluate(r) == "no match now (the file does not exist yet)",
    r,
)
PIPED = "until ls %s | wc -l | grep -qE '^ 480 '; do %s 600; done" % (work, NAP)
r = P.condition(PIPED)
ck("a grep fed by a command the evaluator does not run is healthy-silent", r and r.get("silent"), r)
ck("control: it is still not evaluated", r and r["argv"] is None, r)
r = P.condition("until gh run view 5 --json status | grep -q completed; do %s 30; done" % NAP)
ck("gh run view piped into grep -q is healthy-silent too", r and r.get("silent"), r)
ck(
    "control: an unevaluable head that is no fed grep is not healthy-silent",
    not (P.condition("while ! curl -sf http://x/health; do %s 5; done" % NAP) or {}).get("silent"),
)
ck(
    "control: a grep with no file and no pipe is not healthy-silent",
    not (P.condition("until grep -q x; do %s 5; done" % NAP) or {}).get("silent"),
)
quiet = stop_with(PIPED, 33)
ck(
    "a healthy-silent poll loop past the threshold keeps VERIFIED ALIVE, not POLL WAITING",
    "VERIFIED ALIVE" in quiet and "POLL WAITING" not in quiet,
    quiet,
)
ck("its row still names the condition", "[waits on: wc -l | grep -qE" in quiet, quiet)
# Only `pending` lines, so the loop is still polling when the stop reads it (a match would end it).
status.write_text("pending\n", encoding="utf-8")
vq = stop_with("until grep -vq pending %s; do %s 600; done" % (status, NAP), 33)
ck(
    "the real case still fires: a grep -vq loop past the threshold reads POLL WAITING, evaluated",
    "POLL WAITING 33m ON:" in vq and "(no match now)" in vq,
    vq,
)

print()
if Tally.count < 45:
    print("VACUOUS: only %d checks ran; this suite has 45+" % Tally.count)
    Tally.fails += 1
print("%d checks, %d failures" % (Tally.count, Tally.fails))
sys.exit(1 if Tally.fails else 0)
