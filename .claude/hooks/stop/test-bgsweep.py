#!/usr/bin/env python3
"""Controls for wl_bgsweep: anchor resolution, the sibling-leak safety proof, age classification.

Run: python3 .claude/hooks/stop/test-bgsweep.py
"""

from __future__ import annotations

import os
import pathlib
import subprocess
import sys
import tempfile
import time
from typing import Any

import wl_bgsweep as B
import wl_roster as R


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


print("== 1. ANCHOR RESOLUTION ==")
os.environ["WORKLIST_HARNESS_PID"] = "4242"
ck("override wins outright", B.resolve_anchor([]) == 4242)
del os.environ["WORKLIST_HARNESS_PID"]

table = [(100, 1, "init"), (200, 100, "claude"), (300, 200, "sh")]
os.environ["CLAUDE_PID"] = "200"
orig_getpid, orig_comm = os.getpid, B._read_comm
os.getpid = lambda: 300
B._read_comm = lambda pid: "claude" if pid == 200 else ""
ck("CLAUDE_PID agrees with the comm-walk -> resolves", B.resolve_anchor(table) == 200)

os.environ["CLAUDE_PID"] = "999"
ck("CLAUDE_PID disagrees with the comm-walk -> refuses", B.resolve_anchor(table) is None)

del os.environ["CLAUDE_PID"]
ck("neither resolves -> refuses", B.resolve_anchor(table) is None)
os.getpid, B._read_comm = orig_getpid, orig_comm

print("== 2. THE SIBLING-LEAK SAFETY PROOF (RED/GREEN pair) ==")
# grandparent(1)=anchor's sibling, anchor(10), anchor's real child(11), sibling under grandparent but NOT under anchor(20)
fake_table_with_age = [
    (1, 0, "grandparent", 10000),
    (10, 1, "anchor", 9000),
    (11, 10, "anchor-child", 30 * 60),
    (20, 1, "sibling-under-grandparent", 30 * 60),
]
rooted_at_anchor = B.descendants(10, fake_table_with_age)
ck(
    "GREEN: rooted at the anchor, the real child is found",
    any(r[0] == 11 for r in rooted_at_anchor),
)
ck(
    "GREEN: rooted at the anchor, the sibling under the grandparent is NEVER found",
    not any(r[0] == 20 for r in rooted_at_anchor),
    rooted_at_anchor,
)
rooted_at_grandparent = B.descendants(1, fake_table_with_age)
ck(
    "RED CONTROL: rooting at the grandparent instead DOES leak the sibling -- proving the "
    "anchor choice is load-bearing, not just tidy",
    any(r[0] == 20 for r in rooted_at_grandparent),
)

print("== 3. AGE CLASSIFICATION ==")
os.environ["WORKLIST_HARNESS_PID"] = "1"
below = [(1, 0, "anchor", 0), (2, 1, "young", B.BGSWEEP_AGE_MIN * 60 - 1)]
ck(
    "just under the threshold: not flagged",
    B.sweep(below, [(p, pp, c) for p, pp, c, _a in below]) == [],
)
at = [(1, 0, "anchor", 0), (2, 1, "boundary", B.BGSWEEP_AGE_MIN * 60)]
ck(
    "exactly at the threshold: flagged (boundary)",
    any(r[0] == 2 for r in B.sweep(at, [(p, pp, c) for p, pp, c, _a in at])),
)
unknown = [(1, 0, "anchor", 0), (2, 1, "unaged", None)]
result = B.sweep(unknown, [(p, pp, c) for p, pp, c, _a in unknown])
ck(
    "an unreadable start time is flagged as unknown, never silently dropped, never zero",
    len(result) == 1 and result[0][0] == 2 and result[0][1] is None,
    result,
)
os.environ.pop("WORKLIST_HARNESS_PID", None)

print("== 4. THE _proc_table_with_age_ps() FALLBACK ==")
_orig_run = subprocess.run


class _FakeCompleted:
    returncode = 0
    stdout = (
        "  100     1  36000 claude --resume x\n"
        "  200   100    600 sh -c sleep\n"
        "  300   200  bogus /bin/bash -c broken-etimes\n"
    )


_sp: Any = subprocess
_sp.run = lambda *_a, **_k: _FakeCompleted()
rows = B._proc_table_with_age_ps()
subprocess.run = _orig_run
by_pid = {r[0]: r for r in rows}
ck("a well-formed etimes field parses to an int age", by_pid.get(200, (None,) * 4)[3] == 600)
ck(
    "an unparseable etimes field degrades to age=None, not a crash and not zero",
    300 in by_pid and by_pid[300][3] is None,
    by_pid.get(300),
)

print("== 5. REAL SMOKE TEST: a genuine child, real /proc arithmetic, a mocked clock ==")
proc = subprocess.Popen(["sleep", "2"])
try:
    os.environ["WORKLIST_HARNESS_PID"] = str(os.getpid())
    real_table = B.proc_table_with_age()
    real_child = next((r for r in real_table if r[0] == proc.pid), None)
    ck("the real child is visible in a real /proc walk", real_child is not None, real_table[:3])
    if real_child is not None:
        # Inject an artificially large uptime so the SAME real starttime arithmetic reports the
        # child as 25 minutes old, without an actual 25-minute wait.
        with open("/proc/uptime", encoding="utf-8") as f:
            real_uptime = float(f.read().split()[0])
        aged_table = B._proc_table_with_age_linux(real_uptime + 25 * 60)
        aged_row = next((r for r in aged_table if r[0] == proc.pid), None)
        ck(
            "the SAME real starttime, read again, ages past threshold under an injected clock",
            aged_row is not None and aged_row[3] >= B.BGSWEEP_AGE_MIN * 60,
            aged_row,
        )
        anchor_table = [(p, pp, c) for p, pp, c, _a in aged_table]
        flagged = B.sweep(aged_table, anchor_table)
        ck(
            "sweep() finds the real child once its (mocked-clock) age clears the threshold",
            any(r[0] == proc.pid for r in flagged),
            flagged,
        )
finally:
    proc.wait()
    os.environ.pop("WORKLIST_HARNESS_PID", None)

print("== 7. A LISTED TASK'S PROCESS TREE IS BOOKKEPT ==")
os.environ["WORKLIST_HARNESS_PID"] = "1"
old_age = B.BGSWEEP_AGE_MIN * 60 + 60
tree = [
    (1, 0, "anchor", 0),
    (2, 1, "bash (task bgtask01)", old_age),
    (3, 2, "run-legacy.sh", old_age),
    (4, 3, "docker exec", old_age),
    (5, 1, "bash (forgotten)", old_age),
]
fake_stdout = {2: "bgtask01", 5: "gonetask"}.get
anchors = [(p, pp, c) for p, pp, c, _a in tree]
listed = B.sweep(tree, anchors, live_ids={"bgtask01"}, stdout_task=fake_stdout)
ck(
    "a running task's shell and every descendant are not orphans (2026-09-24: 21 false rows)",
    sorted(r[0] for r in listed) == [5],
    repr(listed),
)
ck(
    "RED CONTROL: without the live task ids the same tree is flagged, collapsed to each subtree's top",
    sorted(r[0] for r in B.sweep(tree, anchors, live_ids=None, stdout_task=fake_stdout)) == [2, 5],
)
ck(
    "a shell writing to a task the harness no longer lists is still an orphan",
    5 in [r[0] for r in listed],
)
os.environ.pop("WORKLIST_HARNESS_PID", None)

print("== 8. THE COMMAND AS TYPED, AND THE PURE WAIT LOOP SHAPE ==")
WRAP = (
    "/bin/bash -B -c source /home/u/.claude/shell-snapshots/snap.sh 2>/dev/null || true && "
    "eval '%s' < /dev/null && pwd -P >| /tmp/claude-1a2b-cwd /bin/bash"
)
POLL = "until [ -s /tmp/claude-1000/p/s/tasks/bd6uzch6r.output ]; do sleep 15; done"
ck("the harness wrapper is peeled to the typed command", B.inner_command(WRAP % POLL) == POLL)
ck(
    "the wrapper's quote escape is undone",
    B.inner_command(WRAP % "echo '\"'\"'hi'\"'\"'") == "echo 'hi'",
    B.inner_command(WRAP % "echo '\"'\"'hi'\"'\"'"),
)
ck("no wrapper: the cmdline itself", B.inner_command("node stub.mjs") == "node stub.mjs")
for cmd in (
    POLL,
    POLL + "; cat /tmp/claude-1000/p/s/tasks/bd6uzch6r.output",
    "cd /tmp && while ! curl -s localhost:8080; do sleep 2; done",
    "while true; do if [ -s /tmp/x ]; then break; fi; sleep 5; done",
    "until test -f /tmp/done\ndo\n  sleep 9\ndone",
    "until [ -s /tmp/ms-render-ar.log ]; do sleep 5; done",
    "until [ -s /tmp/pytest-of-developer/pytest-9/out.txt ]; do sleep 5; done; cat out.txt",
):
    ck("a pure wait loop: %r" % cmd[:60], B.wait_target(cmd) != "", cmd)
for cmd in (
    "until [ -s /tmp/x ]; do sleep 5; done; npm run build",
    "while read l; do process $l; done < list",
    "for l in ar de; do ./run.sh www tutorials video t --lang $l; done",
    "until [ -s /tmp/x ]; do make; sleep 5; done",
    "until python3 .ci/scripts/ci-trace.py --wait 123; do sleep 5; done",
    "python3 .claude/hooks/stop/wl_wake.py d778be9d --minutes 30",
    "sleep 7",
):
    ck(
        "NOT a pure wait loop (control): %r" % cmd[:60],
        B.wait_target(cmd) == "",
        B.wait_target(cmd),
    )
for cmd, name in (
    ("python3 .claude/hooks/stop/wl_wake.py d778be9d --minutes 30", "wake timer"),
    ("python3 .ci/scripts/ci-trace.py 123 --wait", "ci-trace --wait"),
    ("python3 .claude/hooks/stop/wl_prreview.py --check 9 --wait", "wl_prreview --wait"),
    ("python3 .claude/hooks/stop/wl_wait.py --timeout 60", "wl_wait"),
    ("./run.sh www tutorials video t --lang ar", "render"),
    ("python3 -m pytest .claude/rediacc_hooks/tests -q", "test run"),
):
    ck("the exemption is named: %s" % name, B.long_work(cmd) == name, B.long_work(cmd))
ck("control: a stub server is not long work", B.long_work("cd /tmp/pxprobe && node stub.mjs") == "")

print("== 9. DECLARED SHELLS: WAIT LOOPS, DUPLICATES, FINISHED AGENTS, EXEMPTIONS ==")
os.environ["WORKLIST_HARNESS_PID"] = "1"
LIM = B.BGSWEEP_AGE_MIN * 60


def run(rows, stdout, live, owners=None):
    table = [(1, 0, "claude", 0), *rows]
    return B.findings(
        table,
        [(p, pp, c) for p, pp, c, _a in table],
        live_ids=live,
        stdout_task=stdout.get,
        owners=owners,
        pgid_of=lambda _p: None,
        target_note=lambda _t: "target note",
    )


def kinds(found):
    return sorted((f.pid, f.kind) for f in found)


got = run([(2, 1, WRAP % POLL, LIM + 60), (3, 2, "sleep 15", 5)], {2: "bpoll1"}, {"bpoll1"})
ck(
    "a DECLARED pure wait loop past the threshold is reported (the 2026-10-24 gap)",
    kinds(got) == [(2, B.WAIT_LOOP)],
    got,
)
ck(
    "its target rides the finding",
    bool(got) and got[0].target.endswith("bd6uzch6r.output ]"),
    got,
)
ck(
    "RED CONTROL: the old sweep() still excuses the same declared loop",
    B.sweep(
        [(1, 0, "claude", 0), (2, 1, WRAP % POLL, LIM + 60)],
        [(1, 0, "claude"), (2, 1, "x")],
        live_ids={"bpoll1"},
        stdout_task={2: "bpoll1"}.get,
    )
    == [],
)
got = run(
    [(2, 1, "bashcov-sup -- " + WRAP % POLL, LIM + 60), (3, 2, WRAP % POLL, LIM + 60)],
    {2: "bpoll1", 3: "bpoll1"},
    {"bpoll1"},
)
ck(
    "a bash shim layer writing the same task is one finding, at its top",
    kinds(got) == [(2, B.WAIT_LOOP)],
    got,
)
got = run(
    [(2, 1, "python3 holder.py", 5), (3, 2, WRAP % POLL, LIM + 60)],
    {2: "bother", 3: "bpoll1"},
    {"bother", "bpoll1"},
)
ck(
    "a declared task below another task's process is still judged",
    kinds(got) == [(3, B.WAIT_LOOP)],
    got,
)
got = run([(2, 1, WRAP % POLL, LIM - 60)], {2: "bpoll1"}, {"bpoll1"})
ck("control: a lone wait loop under the threshold is not reported", got == [], got)
REN = WRAP % "./run.sh www tutorials video t --lang ar >/tmp/r.log 2>&1"
got = run([(2, 1, REN, LIM * 9)], {2: "brend1"}, {"brend1"})
ck("control: a declared render hours old is not reported", got == [], got)

# Ten waiters on one 0-byte file (3 min to 2h20m old) and a finished writer's stub: the 2026-10-24 shell list.
ages = [3, 9, 15, 19, 25, 40, 61, 90, 115, 140]
rows = [(10 + i, 1, WRAP % POLL, a * 60) for i, a in enumerate(ages)]
stdout = {10 + i: "bw%02d" % i for i in range(len(ages))}
rows.append((50, 1, WRAP % "cd /tmp/pxprobe && node stub.mjs", 102 * 60))
stdout[50] = "bstub1"
calls: list[dict] = []


def owners(ages_by_task):
    calls.append(dict(ages_by_task))
    return {"bstub1": "awriter1"}, {"awriter1"}, {"awriter1": 98}


got = run(rows, stdout, set(stdout.values()), owners)
k = dict(kinds(got))
ck(
    "every waiter past the threshold is a wait-loop",
    sorted(p for p, v in k.items() if v == B.WAIT_LOOP) == [14, 15, 16, 17, 18, 19],
    k,
)
ck(
    "every younger waiter but the newest is a duplicate-wait",
    sorted(p for p, v in k.items() if v == B.DUPLICATE_WAIT) == [11, 12, 13],
    k,
)
ck("control: the newest waiter alone is not reported", 10 not in k, k)
ck("the finished writer's stub is a finished-agent shell", k.get(50) == B.FINISHED_AGENT, k)
ck("the owner lookup was asked about the stub alone", calls == [{"bstub1": 102 * 60}], calls)
f50 = next((f for f in got if f.pid == 50), None)
ck(
    "the finding names the agent and its quiet time",
    f50 is not None and "awriter1" in B.describe(f50) and "98 min" in B.describe(f50),
    f50,
)
got = run(
    [(2, 1, WRAP % POLL, 60), (3, 1, WRAP % POLL.replace("bd6uzch6r", "other1"), 120)],
    {2: "ba", 3: "bb"},
    {"ba", "bb"},
)
ck("control: two young waiters on different targets are not duplicates", got == [], got)

stub = [(50, 1, WRAP % "cd /tmp/pxprobe && node stub.mjs", 102 * 60)]
got = run(stub, {50: "bstub1"}, {"bstub1"}, lambda _a: ({"bstub1": "awriter1"}, set(), {}))
ck("control: the same stub under an agent that is still live is not reported", got == [], got)
got = run(stub, {50: "bstub1"}, {"bstub1"}, lambda _a: ({}, set(), {}))
ck(
    "control: a shell no agent launched (the lead's own) is not a finished-agent shell",
    got == [],
    got,
)
PYT = WRAP % "python3 -m pytest .claude/rediacc_hooks/tests -q"
calls.clear()
got = run([(50, 1, PYT, 102 * 60)], {50: "bt1"}, {"bt1"}, owners)
ck(
    "control: a finished agent's test run is exempt, and no transcript is read",
    got == [] and calls == [],
    (got, calls),
)

WAKE = WRAP % "python3 .claude/hooks/stop/wl_wake.py d778be9d --minutes 30"
got = run([(2, 1, WAKE, LIM * 2)], {2: "bwake1"}, set())
ck(
    "the wake timer is never an orphan (the hook splits it out of the declared ids)",
    got == [],
    got,
)
got = run([(2, 1, WRAP % "tail -f /dev/null", LIM * 2)], {2: "bgone1"}, set())
ck(
    "control: the same undeclared shape that is not the timer is an orphan",
    kinds(got) == [(2, B.ORPHAN)],
    got,
)
LONGRUN = WRAP % "python3 .ci/scripts/ci-trace.py 123 --wait"
got = run([(2, 1, LONGRUN, LIM * 2), (3, 2, "sleep 15", LIM * 2)], {}, set())
ck(
    "an UNDECLARED LONG_WORK run, and its sleep child, are not orphans (8b10b204.1)",
    got == [],
    got,
)
ck(
    "a redirecting echo does not make a pure wait loop (8b10b204.4)",
    B.wait_target("until [ -s /tmp/x ]; do echo tick >> /tmp/log; sleep 5; done") == "",
)
ck(
    "control: a plain echo in the body still does",
    B.wait_target("until [ -s /tmp/x ]; do echo tick; sleep 5; done") != "",
)

print("== 10. THE KILL COMMAND AND THE TARGET NOTE ==")
F = B.Finding
ck(
    "a group leader is killed by group",
    B.kill_command(F(77, 77, 30.0, "x", B.WAIT_LOOP, "", "")) == "kill -- -77",
)
ck(
    "control: a non-leader is killed by pid",
    B.kill_command(F(77, 70, 30.0, "x", B.WAIT_LOOP, "", "")) == "kill 77",
)
ck(
    "control: an unknown group is killed by pid",
    B.kill_command(F(77, None, 30.0, "x", B.ORPHAN, "", "")) == "kill 77",
)
with tempfile.TemporaryDirectory() as d:
    empty = os.path.join(d, "tasks", "bd6uzch6r.output")
    os.makedirs(os.path.dirname(empty))
    open(empty, "w").close()
    note = B._target_note("[ -s %s ]" % empty, now=os.stat(empty).st_mtime + 7200)
    ck(
        "the note says the polled file is empty and unchanged",
        note == "%s: 0 bytes, unchanged 120 min" % empty,
        note,
    )
    ck(
        "control: a missing file says absent",
        B._target_note("[ -s %s/nope ]" % d).endswith("absent"),
    )
os.environ.pop("WORKLIST_HARNESS_PID", None)

print("== 11. THE OWNER LINK READS THE AGENT TRANSCRIPT ==")
with tempfile.TemporaryDirectory() as d:
    sub = pathlib.Path(d)
    done = sub / "agent-adone.jsonl"
    done.write_text('{"toolUseResult":{"backgroundTaskId":"bstub1"}}\n', encoding="utf-8")
    live = sub / "agent-alive.jsonl"
    live.write_text('{"toolUseResult":{"backgroundTaskId":"blive1"}}\n', encoding="utf-8")
    old = time.time() - 60 * 60
    os.utime(done, (old, old))
    os.utime(live, (old, old))
    saved = (R.load_metas, R.session_subagents_dir, R.proven_finished)
    R.session_subagents_dir = lambda _c, _s: sub
    R.load_metas = lambda _d: {
        "adone": {"jsonl": done, "name": ""},
        "alive": {"jsonl": live, "name": ""},
    }
    R.proven_finished = lambda *_a, **_k: True
    try:
        ev = {"background_tasks": [{"id": "alive", "type": "subagent", "status": "running"}]}
        own, fin, quiet = B.owner_context(ev, d, "s", {"bstub1": 7200, "blive1": 7200})
        ck(
            "each shell maps to the agent whose transcript launched it",
            own == {"bstub1": "adone", "blive1": "alive"},
            own,
        )
        ck("an agent the event lists as running is not finished (control)", fin == {"adone"}, fin)
        ck("the quiet time is the transcript's", quiet.get("adone") == 60, quiet)
        own, fin, quiet = B.owner_context(ev, d, "s", {"bstub1": 600})
        ck(
            "control: a transcript older than the shell is never read as its launcher",
            own == {},
            own,
        )
    finally:
        R.load_metas, R.session_subagents_dir, R.proven_finished = saved

print("== 12. sweep() ROWS ARE NEVER KILL TARGETS (review f493c5be.2) ==")
os.environ["WORKLIST_HARNESS_PID"] = "1"
LIVE_TABLE = [
    (1, 0, "claude", 0),
    (2, 1, WRAP % "tail -f /dev/null", LIM * 2),
    (3, 2, "python3 -m rediacc_ci.housekeeping.cf_retire archive media", LIM * 2),
]
LIVE_ANCHORS = [(p, pp, c) for p, pp, c, _a in LIVE_TABLE]
swept = B.sweep(LIVE_TABLE, LIVE_ANCHORS)
ck("sweep() lists an undeclared shell carrying live work", [r[0] for r in swept] == [2], swept)
live_f = [f for f in B.findings(LIVE_TABLE, LIVE_ANCHORS, pgid_of=lambda _p: 2) if f.pid == 2]
ck(
    "the same shell is live work, never a kill order, and gets no kill command",
    len(live_f) == 1
    and live_f[0].kind == B.LIVE_WORK
    and not B.is_kill_order(live_f[0])
    and B.kill_command(live_f[0]) == "",
    live_f,
)
idle_f = B.findings(LIVE_TABLE[:2], LIVE_ANCHORS[:2], pgid_of=lambda _p: 2)
ck(
    "control: without the live descendant the shell is an orphan with a kill command",
    [(f.kind, B.kill_command(f)) for f in idle_f] == [(B.ORPHAN, "kill -- -2")],
    idle_f,
)
os.environ.pop("WORKLIST_HARNESS_PID", None)

print("== 13. STDIN-STARVED AND STALLED SHELLS (operator ruling 2026-11-29T05:00Z) ==")
os.environ["WORKLIST_HARNESS_PID"] = "1"
NOW = 2_000_000_000.0


def run13(rows, stdout, live, **kw):
    table = [(1, 0, "claude", 0), *rows]
    kw.setdefault("stdin_blocked", lambda _p: None)
    kw.setdefault("fd0_of", lambda _p: None)
    kw.setdefault("cpu_of", lambda _p: None)
    kw.setdefault("out_mtime", lambda _p: None)
    return B.findings(
        table,
        [(p, pp, c) for p, pp, c, _a in table],
        live_ids=live,
        stdout_task=stdout.get,
        pgid_of=lambda p: p,
        target_note=lambda _t: "",
        now=NOW,
        **kw,
    )


# b6vztq9yn's shape: bashcov-sup -> bash (writes the task output) -> cat (fd 1 a file, fd 0 the harness socket).
STARVE_ROWS = [
    (2, 1, "bashcov-sup -- /bin/bash -B -c " + WRAP % "cat > /tmp/m/e.ts; npx vitest", 600 * 60),
    (3, 2, "/bin/bash -B -c " + WRAP % "cat > /tmp/m/e.ts; npx vitest", 600 * 60),
    (4, 3, "cat ", 600 * 60),
]
STARVE_OUT = {2: "bstarve", 3: "bstarve"}
SOCK = {2: "socket:[9]", 3: "socket:[9]", 4: "socket:[9]"}
starve_kw = {"stdin_blocked": {4: "socket:[9]"}.get, "fd0_of": SOCK.get, "cpu_of": {4: 0}.get}
for live13, label in (({"bstarve"}, "declared"), (None, "undeclared")):
    got = run13(STARVE_ROWS, STARVE_OUT, live13, **starve_kw)
    ck(
        "a %s starved cat is one stdin-starved finding at the task's top" % label,
        kinds(got) == [(2, B.STDIN_STARVED)],
        got,
    )
    fnd = got[0] if got else None
    ck(
        "%s: it is a kill order whose move is TaskStop on the task" % label,
        fnd is not None and B.is_kill_order(fnd) and B.kill_command(fnd) == "TaskStop bstarve",
        fnd and B.kill_command(fnd),
    )
    ck(
        "%s: it names the blocked cat, its shell and the harness stdin" % label,
        fnd is not None
        and "`cat` (pid 4, under shell 3)" in fnd.target
        and "socket:[9]" in fnd.target,
        fnd and B.describe(fnd),
    )
ck(
    "RED CONTROL: without the stdin read the declared starved shell is not reported (the 2026-11-29 gap)",
    run13(STARVE_ROWS, STARVE_OUT, {"bstarve"}, fd0_of=SOCK.get, cpu_of={4: 0}.get) == [],
)
got = run13(STARVE_ROWS, {}, None, **starve_kw)
ck(
    "no task maps: the kill falls back to the group",
    [(f.kind, B.kill_command(f)) for f in got] == [(B.STDIN_STARVED, "kill -- -2")],
    got,
)
# Review ba79b18f.1: TaskStop ends the whole task, so a busy sibling of the blocked cat keeps the task alive and no stdin-starved finding is made.
busy_rows = [*STARVE_ROWS, (5, 3, "node build.mjs", 600 * 60)]
got = run13(busy_rows, STARVE_OUT, {"bstarve"}, **starve_kw)
ck(
    "control: a busy sibling beside the blocked cat means the task is not starved",
    all(f.kind != B.STDIN_STARVED for f in got),
    got,
)
ck(
    "control: the same rows without the busy sibling are starved",
    kinds(run13(STARVE_ROWS, STARVE_OUT, {"bstarve"}, **starve_kw)) == [(2, B.STDIN_STARVED)],
)
ck(
    "control: CPU spent, not starved",
    run13(
        STARVE_ROWS,
        STARVE_OUT,
        {"bstarve"},
        stdin_blocked={4: "socket:[9]"}.get,
        fd0_of=SOCK.get,
        cpu_of={4: 3}.get,
    )
    == [],
)
ck(
    "control: a pipe the command built itself (`producer | cat`) is not the harness stdin",
    run13(
        STARVE_ROWS,
        STARVE_OUT,
        {"bstarve"},
        stdin_blocked={4: "pipe:[5]"}.get,
        fd0_of={**SOCK, 4: "pipe:[5]"}.get,
        cpu_of={4: 0}.get,
    )
    == [],
)
young = [(p, pp, c, LIM - 60) for p, pp, c, _a in STARVE_ROWS]
ck(
    "control: under the threshold, not starved",
    run13(young, STARVE_OUT, {"bstarve"}, **starve_kw) == [],
)

# The real reader against real processes: a cat blocked on a pipe is starved; a sleeper on /dev/null or a file is not.
NAP = ["sleep", "1" + "9"]
if os.path.isdir("/proc"):
    blocked = subprocess.Popen(["cat"], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL)
    with tempfile.NamedTemporaryFile() as tf, open(tf.name, "rb") as tfh:
        on_null = subprocess.Popen(NAP, stdin=subprocess.DEVNULL)
        on_file = subprocess.Popen(NAP, stdin=tfh)
        try:
            hit = None
            for _ in range(40):
                hit = B._stdin_blocked(blocked.pid)
                if hit:
                    break
                time.sleep(0.05)
            ck(
                "real: cat blocked reading a pipe on fd 0 is read as blocked",
                isinstance(hit, str) and hit.startswith("pipe:"),
                hit,
            )
            ck(
                "real control: fd 0 = /dev/null is not starved",
                B._stdin_blocked(on_null.pid) is None,
            )
            # Review ba79b18f.3: a write-only descriptor of the same kind does not make the read ambiguous; a read one does.
            wr = os.open(os.devnull, os.O_WRONLY)
            ck("real: a write-only fd is not a reader", B._fd_reads(os.getpid(), wr) is False)
            os.close(wr)
            rd = os.open(os.devnull, os.O_RDONLY)
            ck("real control: a read-only fd is a reader", B._fd_reads(os.getpid(), rd) is True)
            os.close(rd)
            ck(
                "real control: an unreadable fdinfo counts as a reader",
                B._fd_reads(2**22 + 7, 0) is True,
            )
            ck("real control: fd 0 = a file is not starved", B._stdin_blocked(on_file.pid) is None)
            ck(
                "real: a fresh cat has spent no CPU",
                B._cpu_ticks(blocked.pid) == 0,
                B._cpu_ticks(blocked.pid),
            )
            ck(
                "real: a vanished pid answers nothing",
                B._stdin_blocked(2**22 + 7) is None and B._cpu_ticks(2**22 + 7) is None,
            )
            got = run13(
                [(2, 1, "bash -c x", LIM * 3), (blocked.pid, 2, "cat", LIM * 3)],
                {},
                None,
                stdin_blocked=B._stdin_blocked,
                fd0_of=lambda _p: B._fd0(blocked.pid),
                cpu_of=B._cpu_ticks,
            )
            ck(
                "real: the sweep reports the blocked cat as stdin-starved",
                kinds(got) == [(2, B.STDIN_STARVED)],
                got,
            )
            got = run13(
                [(2, 1, "bash -c x", LIM * 3), (on_null.pid, 2, " ".join(NAP), LIM * 3)],
                {},
                None,
                stdin_blocked=B._stdin_blocked,
                fd0_of=lambda _p: "/dev/null",
                cpu_of=B._cpu_ticks,
            )
            ck(
                "real control: the /dev/null sleeper stays an orphan, never starved",
                kinds(got) == [(2, B.ORPHAN)],
                got,
            )
        finally:
            for pr in (blocked, on_null, on_file):
                pr.kill()
                pr.wait()

STALL_AGE = 150 * 60
STALL_ROWS = [(2, 1, WRAP % "node serve.mjs", STALL_AGE), (3, 2, "node serve.mjs", STALL_AGE)]
STALL_OUT = {2: "bstall", 3: "bstall"}
quiet_out = {2: NOW - 70 * 60}.get
zero_cpu = {2: 0, 3: 0}.get
with tempfile.TemporaryDirectory() as d:
    import json as _json

    st = os.path.join(d, "cpu.json")
    got = run13(
        STALL_ROWS, STALL_OUT, {"bstall"}, out_mtime=quiet_out, cpu_of=zero_cpu, cpu_state=st
    )
    ck(
        "a declared task with a still output and a zero-CPU tree is stalled",
        kinds(got) == [(2, B.STALLED)],
        got,
    )
    stall_f = got[0] if got else None
    ck(
        "stalled is advice, never a kill order",
        stall_f is not None and not B.is_kill_order(stall_f) and B.kill_command(stall_f) == "",
    )
    rep = B.live_work_report(got)
    ck(
        "it rides the bg-live-work report, naming the task and its age",
        "STALLED" in rep and "bstall" in rep and "2 h old" in rep,
        rep,
    )
    ck(
        "RED CONTROL: without the output and CPU reads, nothing is reported",
        run13(STALL_ROWS, STALL_OUT, {"bstall"}, cpu_state=st) == [],
    )
    with open(st, "w") as fh:
        _json.dump({"bstall:2": {"cpu": 5, "since": NOW - 2 * 3600}}, fh)
    busy = {2: 4, 3: 5}.get
    got = run13(STALL_ROWS, STALL_OUT, {"bstall"}, out_mtime=quiet_out, cpu_of=busy, cpu_state=st)
    ck("control: a tree that spent CPU since the last sample is not stalled", got == [], got)
    with open(st) as fh:
        saved = _json.load(fh)
    ck(
        "the new sample is persisted, dated now",
        saved.get("bstall:2") == {"cpu": 9, "since": NOW},
        saved,
    )
    # Review ba79b18f.2: a sample of a task this stop skipped survives while its pid lives; a dead pid's sample is dropped.
    with open(st, "w") as fh:
        _json.dump(
            {
                "bstall:2": {"cpu": 9, "since": NOW},
                "kept:%d" % os.getpid(): {"cpu": 1, "since": NOW - 5},
                "gone:%d" % (2**22 + 7): {"cpu": 1, "since": NOW - 5},
            },
            fh,
        )
    run13(STALL_ROWS, STALL_OUT, {"bstall"}, out_mtime=quiet_out, cpu_of=busy, cpu_state=st)
    with open(st) as fh:
        saved = _json.load(fh)
    ck(
        "a skipped task's live sample is kept and a dead pid's is dropped",
        "kept:%d" % os.getpid() in saved
        and "gone:%d" % (2**22 + 7) not in saved
        and "bstall:2" in saved,
        saved,
    )
    with open(st, "w") as fh:
        _json.dump({"bstall:2": {"cpu": 9, "since": NOW - 61 * 60}}, fh)
    got = run13(STALL_ROWS, STALL_OUT, {"bstall"}, out_mtime=quiet_out, cpu_of=busy, cpu_state=st)
    ck(
        "a tree whose CPU has not moved since a sample 61 min old is stalled",
        kinds(got) == [(2, B.STALLED)],
        got,
    )
    got = run13(
        STALL_ROWS,
        STALL_OUT,
        {"bstall"},
        out_mtime={2: NOW - 10 * 60}.get,
        cpu_of=zero_cpu,
        cpu_state=st,
    )
    ck("control: output written 10 min ago, not stalled", got == [], got)
    young = [(p, pp, c, 100 * 60) for p, pp, c, _a in STALL_ROWS]
    got = run13(young, STALL_OUT, {"bstall"}, out_mtime=quiet_out, cpu_of=zero_cpu, cpu_state=st)
    ck("control: 100 min old, not stalled", got == [], got)
    for cmd, name in (
        ("python3 .ci/scripts/ci-trace.py 123 --wait", "ci-trace --wait"),
        ("python3 .claude/hooks/stop/wl_wake.py d778be9d --minutes 30", "wake timer"),
    ):
        got = run13(
            [(2, 1, WRAP % cmd, STALL_AGE)],
            {2: "bex"},
            {"bex"},
            out_mtime=quiet_out,
            cpu_of={2: 0}.get,
            cpu_state=st,
        )
        ck("control: an exempt %s is not stalled" % name, got == [], got)
    # Review ba79b18f.6: a symlink planted at the old predictable temp name is never written through.
    victim = os.path.join(d, "victim")
    with open(victim, "w") as fh:
        fh.write("keep")
    plant_path = os.path.join(d, "plant.json")
    os.symlink(victim, "%s.%d.tmp" % (plant_path, os.getpid()))
    B._save_state(plant_path, {"k": {"cpu": 1, "since": 2}})
    with open(victim) as fh:
        victim_text = fh.read()
    with open(plant_path) as fh:
        plant_saved = _json.load(fh)
    ck(
        "a planted symlink at the old temp name is not written through",
        victim_text == "keep" and plant_saved == {"k": {"cpu": 1, "since": 2}},
        (victim_text, plant_saved),
    )
    blocked_dir = os.path.join(d, "afile")
    with open(blocked_dir, "w") as fh:
        fh.write("x")
    got = run13(
        STALL_ROWS,
        STALL_OUT,
        {"bstall"},
        out_mtime=quiet_out,
        cpu_of=zero_cpu,
        cpu_state=os.path.join(blocked_dir, "cpu.json"),
    )
    ck(
        "an unwritable sample file fails soft and still judges from process start",
        kinds(got) == [(2, B.STALLED)],
        got,
    )
os.environ.pop("WORKLIST_HARNESS_PID", None)

SWEEP_CALL_RE = r"\b%s\.sweep\("


def sweep_callers(paths):
    """Every non-test module that imports wl_bgsweep and calls its sweep(): such a caller could read live work as a kill target."""
    import re as _re

    hits = []
    for path in paths:
        name = path.name
        if name.startswith(("test-", "test_")) or "tests" in path.parts:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for m in _re.finditer(r"^\s*import wl_bgsweep(?: as (\w+))?", text, _re.MULTILINE):
            alias = m.group(1) or "wl_bgsweep"
            if _re.search(SWEEP_CALL_RE % _re.escape(alias), text):
                hits.append(str(path))
    return hits


HOOKS = pathlib.Path(__file__).resolve().parents[1]
REPO = HOOKS.parents[1]
scanned = [*HOOKS.rglob("*.py"), *(REPO / ".claude" / "rediacc_hooks").rglob("*.py")]
ck(
    "no module of the hook tree calls wl_bgsweep.sweep(), so none reads its rows as kill targets",
    sweep_callers(scanned) == [],
    sweep_callers(scanned),
)
checks_src = (HOOKS / "stop" / "wl_checks.py").read_text(encoding="utf-8")
ck(
    "the Stop hook's kill rows pass through is_kill_order",
    "wl_bgsweep.is_kill_order(" in checks_src,
)
with tempfile.TemporaryDirectory() as d:
    planted = pathlib.Path(d) / "wl_planted.py"
    planted.write_text("import wl_bgsweep as BG\nfor pid, _a, _c in BG.sweep():\n    pass\n")
    ck(
        "control: a planted module that kills from sweep() rows is caught",
        sweep_callers([planted]) == [str(planted)],
    )

print()
if Tally.count < 60:
    print("VACUOUS: only %d checks ran; this suite has 60+" % Tally.count)
    Tally.fails += 1
print("%d checks, %d failures" % (Tally.count, Tally.fails))
sys.exit(1 if Tally.fails else 0)
