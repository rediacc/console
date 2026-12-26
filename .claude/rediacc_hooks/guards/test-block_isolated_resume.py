#!/usr/bin/env python3
"""Control harness for block_isolated_resume, the SendMessage check that keeps a worktree-isolated agent inside its own tree (#a53de37c).

LOAD-BEARING. The guard declares `OWN_SUITE = True`, so `test_guards_differential.py` requires this file beside it and `check:ci-guard-mutations` runs it with the guard's DEFECT planted, which must turn it red.

BOTH DIRECTIONS. Each refusal (a `Works-In-Lease:` line, another `.claude/worktrees/<id>`, a new lease asked for) sent to an isolated agent sits beside an admission that differs by one fact: the same message to an agent spawned without isolation, a message about the agent's own tree, a negated lease line, an agent the record does not know.

THE WORLD. A fixture project root (a `.git` directory, so it is its own root) holding the isolation record `wl_spawntrack.ISOLATED_REL`, written through `wl_spawntrack.record_isolation` from real spawn payloads; each case runs the guard through the dispatcher with CLAUDE_PROJECT_DIR pointed at it.
"""

import atexit
import importlib
import json
import os
import pathlib
import re
import shutil
import sys
import tempfile

import _hookpath

from rediacc_hooks import syspath
from rediacc_hooks.guards import _harness

HERE = pathlib.Path(__file__).resolve().parent
GUARD = HERE / "block_isolated_resume.py"
DISPATCH = str(HERE.parent / "dispatch.py")
STOP = HERE.parents[1] / "hooks" / "stop"
STEM = "block_isolated_resume"
SID = "cafe0000-1111-2222-3333-444444444444"
ISO, PLAIN = "aiso0000000000001", "aplain00000000002"
BASE = pathlib.Path(tempfile.gettempdir()) / ("isolatedresume-%d" % os.getpid())
atexit.register(shutil.rmtree, BASE, ignore_errors=True)


def world():
    root = BASE / "root"
    if root.exists():
        return root
    (root / ".git").mkdir(parents=True)
    syspath.on_sys_path(STOP)
    st = importlib.import_module("wl_spawntrack")
    for aid, isolation, name in ((ISO, "worktree", "iso-writer"), (PLAIN, None, "plain-writer")):
        tin = {"subagent_type": "general-purpose", "prompt": "p", "name": name}
        if isolation:
            tin["isolation"] = isolation
        st.record_isolation(
            root, st.isolation_record({"tool_input": tin, "tool_response": {"agentId": aid}})
        )
    return root


def send(to, message):
    return {
        "tool_name": "SendMessage",
        "session_id": SID,
        "cwd": "/nonexistent-isolated-resume-fixture",
        "tool_input": {"to": to, "message": message},
    }


def env_for(root):
    tmp = BASE / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    return dict(os.environ, CLAUDE_PROJECT_DIR=str(root), TMPDIR=str(tmp))


def drive(payload, root):
    proc = _harness.run(
        [sys.executable, DISPATCH, STEM],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        env=env_for(root),
        check=False,
    )
    return proc.returncode, proc.stdout, proc.stderr


OWN = ".claude/worktrees/agent-%s" % ISO
OTHER = "/home/x/console/.claude/worktrees/d778be9d-1688"

# (name, payload, want rc, needles on stderr, needles not on stderr)
CASES = [
    (
        "r1 Works-In-Lease sent to an isolated agent refuses and names both exits",
        send(ISO, "Next box.\nWorks-In-Lease: d778be9d-1688\nOwns: a.py"),
        2,
        [ISO, "Works-In-Lease", "inside its own tree", "without isolation"],
        [],
    ),
    (
        "r2 another lease tree sent to an isolated agent refuses",
        send(ISO, "Continue in %s and commit there." % OTHER),
        2,
        ["d778be9d-1688", "its own tree is agent-%s" % ISO],
        [],
    ),
    (
        "r3 a new lease asked of an isolated agent refuses",
        send(ISO, "Cut a new lease for the follow-up and work there."),
        2,
        ["new lease"],
        [],
    ),
    (
        "r4 the lease command sent to an isolated agent refuses",
        send(ISO, "Run `./run.sh worktree lease` and take the follow-up."),
        2,
        ["new lease"],
        [],
    ),
    (
        "r5 an isolated agent addressed by name with its ref refuses",
        send("iso-writer [3fa9c1]", "Works-In-Lease: d778be9d-1688"),
        2,
        ["iso-writer"],
        [],
    ),
    (
        "c1 a resume of an isolated agent about its own tree admits",
        send(ISO, "Fix the review finding in %s and commit there." % OWN),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c2 the same Works-In-Lease resume of a non-isolated agent admits",
        send(PLAIN, "Next box.\nWorks-In-Lease: d778be9d-1688\nOwns: a.py"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c3 a non-isolated agent told to cut a new lease admits",
        send("plain-writer", "Cut a new lease for the follow-up."),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c4 a negated lease line to an isolated agent admits",
        send(ISO, "Never cut a new lease; do not run ./run.sh worktree lease."),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "r6 a negation word earlier in the sentence does not exempt a new lease",
        send(ISO, "No problem, cut a new lease for the follow-up."),
        2,
        ["new lease"],
        [],
    ),
    (
        "r7 a negation far ahead of the lease command does not exempt it",
        send(ISO, "Not urgent at all but please run ./run.sh worktree lease for it."),
        2,
        ["new lease"],
        [],
    ),
    (
        "c7 a negation bound to the verb admits (do not cut)",
        send(ISO, "Do not cut a new lease; keep working here."),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c5 an agent the record does not know admits",
        send("a-stranger", "Works-In-Lease: d778be9d-1688"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c6 an Agent spawn is not this guard's tool",
        {
            "tool_name": "Agent",
            "session_id": SID,
            "tool_input": {"prompt": "Works-In-Lease: x", "isolation": "worktree"},
        },
        0,
        [],
        ["BLOCKED"],
    ),
]


def check_cases():
    root = world()
    fails = 0
    for name, payload, want, needles, absent in CASES:
        rc, out, err = drive(payload, root)
        problems = []
        if rc != want:
            problems.append("rc=%d, want %d" % (rc, want))
        if out.strip():
            problems.append("stdout must stay empty: %r" % out[:200])
        problems.extend("stderr lacks %r" % n for n in needles if n not in err)
        problems.extend("stderr carries %r" % n for n in absent if n in err)
        fails += bool(problems)
        print("%-78s %s" % (name, "*** FAIL ***" if problems else "ok"))
        if problems:
            print("    %s\n    stderr: %s" % ("; ".join(problems), err.strip()[:900]))
    return fails


def check_unreadable_record():
    """ba8be7ff.1: a record that exists but cannot be read REFUSES with a stderr line; only a missing one admits."""
    root = BASE / "unreadable"
    (root / ".git").mkdir(parents=True, exist_ok=True)
    syspath.on_sys_path(STOP)
    st = importlib.import_module("wl_spawntrack")
    (root / st.ISOLATED_REL).mkdir(parents=True, exist_ok=True)
    rc, _o, err = drive(send(ISO, "Works-In-Lease: d778be9d-1688"), root)
    missing = BASE / "missing"
    (missing / ".git").mkdir(parents=True, exist_ok=True)
    rc_missing, _o, err_missing = drive(send(ISO, "Works-In-Lease: d778be9d-1688"), missing)
    ok = (
        rc == 2
        and "isolated-agents.jsonl" in err
        and rc_missing == 0
        and "BLOCKED" not in err_missing
    )
    print(
        "%-78s %s"
        % (
            "u1 an unreadable record refuses, a missing one admits",
            "ok" if ok else "*** FAIL *** rc %d/%d %s" % (rc, rc_missing, err[:300]),
        )
    )
    return 0 if ok else 1


def check_wiring():
    """The pre-agent pattern reaches SendMessage, in the table and in the settings file alike."""
    lifecycle = importlib.import_module("rediacc_hooks.lifecycle")
    matcher = lifecycle.PATTERNS["pre-agent"]["matcher"]
    settings = json.loads((HERE.parents[1] / "settings.json").read_text(encoding="utf-8"))
    wired = [
        block.get("matcher")
        for block in settings["hooks"]["PreToolUse"]
        if any("pre-agent" in h.get("command", "") for h in block.get("hooks", []))
    ]
    ok = (
        all(re.fullmatch(matcher, t) for t in ("Agent", "Task", "SendMessage"))
        and not re.fullmatch(matcher, "SendMessages")
        and wired == [matcher]
    )
    print(
        "%-78s %s"
        % (
            "w1 the pre-agent matcher covers SendMessage in lifecycle.py and settings.json",
            "ok" if ok else "*** FAIL *** table %r, settings %r" % (matcher, wired),
        )
    )
    return 0 if ok else 1


def _outside_defect(src):
    return "\n".join(ln for ln in src.split("\n") if not ln.startswith("DEFECT = "))


def check_defect():
    """The declared DEFECT, planted in process: every refusal case must turn into an admission."""
    if not GUARD.exists():
        print("*** FAIL *** %s does not exist" % GUARD.name)
        return 1
    hookio = importlib.import_module("rediacc_hooks.hookio")
    source = GUARD.read_text(encoding="utf-8")
    good: dict = {"__name__": "good_guard", "__file__": str(GUARD)}
    exec(compile(source, str(GUARD), "exec"), good)
    old, new = good["DEFECT"]
    if old not in _outside_defect(source):
        print(
            "*** FAIL *** the declared DEFECT no longer applies outside its declaration: %r" % old
        )
        return 1
    bad: dict = {"__name__": "broken_guard", "__file__": str(GUARD)}
    exec(compile(source.replace(old, new), str(GUARD), "exec"), bad)
    root = world()
    flipped = refusals = 0
    saved = dict(os.environ)
    try:
        os.environ.clear()
        os.environ.update(env_for(root))
        for _name, payload, want, _n, _a in CASES:
            if want != 2:
                continue
            refusals += 1
            answers = [
                ns["run"](hookio.Event(json.dumps(payload), cwd=str(root))) for ns in (good, bad)
            ]
            flipped += answers == [2, 0]
    finally:
        os.environ.clear()
        os.environ.update(saved)
    ok = refusals and flipped == refusals
    print(
        "%-78s %s"
        % (
            "d1 the planted DEFECT admits all %d refusal case(s)" % refusals,
            "ok" if ok else "*** FAIL *** %d flipped" % flipped,
        )
    )
    return 0 if ok else 1


def main():
    fails = check_cases() + check_unreadable_record() + check_wiring() + check_defect()
    print("%d failure(s)" % fails)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
