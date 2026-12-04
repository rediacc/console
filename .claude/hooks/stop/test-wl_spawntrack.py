#!/usr/bin/env python3
"""Controls for spawn tracking (bookkeeping rails, rail 1): `wl_spawntrack` and its PostToolUse member `.claude/hooks/post-tool/agent_spawn.py`.

    python3 .claude/hooks/stop/test-wl_spawntrack.py

Auto-discovered by TAILED in .claude/rediacc_hooks/tests/test_hooks_delegates.py (glob over test-*.py under .claude/hooks/stop/).

PLANTED MISS: a writer payload with an agentId and `CL-X` whose lease event is mutated away must read as untracked. TWINS: a payload without an agentId is a visible error (exit 1, named stderr line), and an id under exclusion wording is never leased while the same id on a claiming line is. The member is also driven end to end against a disposable store: a spawn adds and leases one item, a replay of the same payload changes nothing, and a SendMessage to the agent renews its lease.
"""

import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile

import wl_spawntrack as ST

_REAL = pathlib.Path(__file__).resolve()
_CI = _REAL.parents[3] / ".ci" / "rediacc_ci"
_spec = importlib.util.spec_from_file_location("controls", _CI / "controls.py")
if _spec is None or _spec.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/controls.py is missing" % __file__)
controls = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(controls)

T = controls.Controls("spawntrack", floor=40)
check = T.check

ME = "cafe0000"
SID = ME + "-0000-4000-8000-000000000000"
PEER = "beef0000"
AID = "a1b2c3d4e5f6a7b8c"
A = "a1a1a1a1"
B = "b2b2b2b2"
C = "c3c3c3c3"
D = "d4d4d4d4"
H = "e5e5e5e5"
MEMBER = _REAL.parents[1] / "post-tool" / "agent_spawn.py"


def owned(rec):
    return rec.get("owner") in (None, ME)


def rec(rid, state=" ", owner=ME, text=None, **extra):
    return dict(
        {"id": rid, "state": state, "owner": owner, "text": text or "item %s" % rid}, **extra
    )


ITEMS = [
    rec(A),
    rec(B),
    rec(C, owner=PEER),
    rec(D, state="x"),
    rec(H, text="hold runner-hold:prod -- later"),
]


def payload(prompt, description="writer wave", subagent_type="general-purpose", aid=AID):
    resp = {"agentId": aid, "isAsync": True, "status": "async_launched"} if aid else {"status": "x"}
    return {
        "session_id": SID,
        "tool_name": "Agent",
        "tool_input": {
            "description": description,
            "prompt": prompt,
            "subagent_type": subagent_type,
        },
        "tool_response": resp,
    }


def has_lease(events, aid):
    """Whether `events` lease some item to `aid`: the property every tracked spawn must have."""
    return any(ev.get("ev") == "lease" and ev.get("worker") == aid for ev in events)


def spawn(prompt, items=ITEMS, **kw):
    return ST.spawn_events(payload(prompt, **kw), items, owned, ME)


# ---- refs
found = ST.refs(
    "Take #%s.\nCluster CL-RF1, box PLAN-x.md#0123abcd, finding 0228ca2d.1.\n\nDo not touch #%s."
    % (A, B)
)
check("refs: a claimed item ref is read", found["items"], [A])
check("refs: an id under exclusion wording is dropped", B in found["items"], False)
check("refs: a cluster id is read", found["clusters"], ["CL-RF1"])
check("refs: a plan box ref is read", found["boxes"], ["PLAN-x.md#0123abcd"])
check("refs: a finding id is read", found["findings"], ["0228ca2d.1"])
check("refs: empty text names nothing", ST.refs("")["items"], [])

# ---- one owned open item named: leased, nothing added
evs, rid = spawn("Item #%s: fix it." % A)
check("one named item: it is the item ridden", rid, A)
check("one named item: exactly one event", [e["ev"] for e in evs], ["lease"])
check("one named item: leased to the agent id", evs[0]["worker"], AID)
check("one named item: lease written by this session", evs[0]["by"], ME)
check("one named item: until is minute-resolution Z", evs[0]["until"].endswith("Z"), True)
check("has_lease: a tracked spawn has its lease", has_lease(evs, AID), True)

# ---- planted miss: the lease event mutated away must read as untracked
_real_lease = ST.lease_event
ST.lease_event = lambda *_a, **_k: {"ev": "noop"}
try:
    mut_evs, _ = spawn("Work cluster CL-X.")
finally:
    ST.lease_event = _real_lease
real_evs, real_rid = spawn("Work cluster CL-X.")
check(
    "planted miss: with the lease mutated away the spawn is untracked",
    has_lease(mut_evs, AID),
    False,
)
check("control: the real code leases the CL-X spawn", has_lease(real_evs, AID), True)
check("CL-X spawn: add then lease", [e["ev"] for e in real_evs], ["add", "lease"])
check("CL-X spawn: the lease names the added item", real_evs[1]["id"], real_evs[0]["id"])
check("CL-X spawn: the ridden item is the added one", real_rid, real_evs[0]["id"])
check("CL-X spawn: the text carries the cluster", "CL-X" in real_evs[0]["t"], True)
check("CL-X spawn: the text names the agent", ("agent %s" % AID) in real_evs[0]["t"], True)
check("CL-X spawn: the text carries the session tag", ("(%s)" % ME) in real_evs[0]["t"], True)
check(
    "CL-X spawn: the text starts with the description",
    real_evs[0]["t"].startswith("writer wave"),
    True,
)
check("CL-X spawn: owned by this session", real_evs[0]["o"], ME)

# ---- twin: exclusion wording is never leased; the same id on a claiming line is
evs, rid = spawn("Survey the plans.\n\nDo not touch #%s." % A)
check("exclusion: the excluded item is not leased", any(e["id"] == A for e in evs), False)
check("exclusion: a new item is added instead", [e["ev"] for e in evs], ["add", "lease"])
check(
    "exclusion: the new item text does not cite the excluded id", ("#%s" % A) in evs[0]["t"], False
)
evs, rid = spawn("Excluded (in flight elsewhere):\n- #%s\n\nItem #%s: fix it." % (B, A))
check("exclusion twin: the claimed id beside an excluded list is leased", rid, A)

# ---- one line, read sentence by sentence (2026-12-04: a one-line brief "Finding #8488013f: ... invoke it the way the repo runs gen-docs elsewhere ..." added a new item, because "elsewhere" dropped the whole line and the claim with it)
evs, rid = spawn(
    "Follow the brief. Finding #%s: the gen step fails. Invoke it the way the repo runs it elsewhere; sweep siblings."
    % A
)
check("one-line brief: the claimed finding item is leased", (len(evs), rid), (1, A))
evs, rid = spawn("Take #%s. Do not touch #%s." % (A, B))
check("one-line twin: the excluding sentence still drops its id", (len(evs), rid), (1, A))
evs, rid = spawn("Excluded: #%s, #%s. Survey the plans." % (A, B))
check(
    "one-line twin: an excluded list in one sentence is never leased",
    any(e["id"] in (A, B) for e in evs),
    False,
)
evs, rid = spawn("Survey the callers.", description="Survey #%s" % A, subagent_type="Explore")
check("read-only, the description alone names one item: it is leased", (len(evs), rid), (1, A))

# ---- refusals and their twins
evs, rid = spawn("Take #%s and #%s." % (A, B))
check("two items named: neither is leased", any(e["id"] in (A, B) for e in evs), False)
check("two items named: a new item carries both ids", ("#%s #%s" % (A, B)) in evs[0]["t"], True)
evs, rid = spawn("Item #%s: fix it." % C)
check("a peer's item is not leased", any(e["id"] == C for e in evs), False)
evs, rid = spawn("Item #%s: fix it." % D)
check("a done item is not leased", any(e["id"] == D for e in evs), False)
evs, rid = spawn("Item #%s: fix it." % H)
check("a runner-hold item is not leased", any(e["id"] == H for e in evs), False)
evs, rid = spawn("Item #%s: fix it." % A[:8], items=[rec(A + "0000")])
check("a 12-hex item resolves from its 8-hex prefix", rid, A + "0000")

# ---- read-only types
evs, rid = spawn("Find every caller.", subagent_type="Explore")
check("read-only, nothing named: nothing written", (evs, rid), ([], None))
evs, rid = spawn("Survey #%s for the lead." % A, subagent_type="Explore")
check("read-only naming one item: it is leased", (len(evs), rid), (1, A))
evs, rid = spawn("Survey.\n\nDo not touch #%s." % A, subagent_type="Plan")
check("read-only, only an excluded id: nothing written", (evs, rid), ([], None))
evs, rid = spawn("Survey #%s and #%s." % (A, B), subagent_type="web-fetch")
check("read-only naming two items: no item is added", evs, [])

# ---- idempotent on the agent id
tracked = [rec(A, state=">", worker=AID, lease_workers=[AID]), *ITEMS[1:]]
evs, rid = spawn("Work cluster CL-X.", items=tracked)
check("replay: an agent already leased writes nothing", evs, [])
check("replay: it names the item it rides", rid, A)
hand = [rec("f0f0f0f0", text="hand-tracked writer agent %s" % AID), *ITEMS]
evs, rid = spawn("Work cluster CL-X.", items=hand)
check("replay: a hand --add naming the agent counts as tracked", (evs, rid), ([], "f0f0f0f0"))

# ---- twin: no agentId is an error, never a silent pass
for label, doc in (
    ("absent", payload("x", aid="")),
    ("string response", dict(payload("x"), tool_response="done")),
):
    try:
        ST.spawn_events(doc, ITEMS, owned, ME)
        raised = False
    except ST.MissingAgentIdError:
        raised = True
    check("no agentId (%s): MissingAgentIdError" % label, raised, True)

# ---- SendMessage renewal
send = {"session_id": SID, "tool_name": "SendMessage", "tool_input": {"to": AID, "message": "go"}}
evs, rid = ST.resend_events(send, tracked, ME)
check(
    "send to a tracked agent: its item is re-leased", (rid, [e["ev"] for e in evs]), (A, ["lease"])
)
check("send to a tracked agent: same worker", evs[0]["worker"], AID)
evs, rid = ST.resend_events(send, ITEMS, ME)
check("send to an untracked agent: nothing", (evs, rid), ([], None))
done = [rec(A, state="x", lease_workers=[AID])]
check("send to an agent whose item is done: nothing", ST.resend_events(send, done, ME), ([], None))


# ---- the member, end to end against a disposable store
def run_member(tmp, doc):
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("CLAUDE_", "WORKLIST_", "GIT_")) and k != "TMPDIR"
    }
    env.update(
        CLAUDE_PROJECT_DIR=str(tmp / "root"),
        WORKLIST_STORE_DIR=str(tmp / "store"),
        WORKLIST_SESSION_ID=SID,
        TMPDIR=str(tmp / "t"),
        PYTHONDONTWRITEBYTECODE="1",
    )
    done = subprocess.run(
        [sys.executable, str(MEMBER)],
        input=json.dumps(doc),
        capture_output=True,
        text=True,
        env=env,
        check=False,
        timeout=60,
    )
    return done.returncode, done.stdout, done.stderr


def store_events(tmp):
    out = []
    for path in sorted((tmp / "store").glob("*.jsonl")):
        out += [json.loads(line) for line in path.read_text().splitlines() if line.strip()]
    return out


with tempfile.TemporaryDirectory() as td:
    tmp = pathlib.Path(td)
    (tmp / "root" / ".git").mkdir(parents=True)
    (tmp / "root" / ".claude" / "hooks" / "stop").mkdir(parents=True)
    (tmp / "store").mkdir()
    (tmp / "t").mkdir()

    rc, out, err = run_member(tmp, payload("Work cluster CL-X."))
    check("member: a spawn exits 0", (rc, err), (0, ""))
    ctx = json.loads(out)["hookSpecificOutput"]["additionalContext"] if out else ""
    check(
        "member: one spawn-track context line", ctx.startswith("spawn-track: %s -> #" % AID), True
    )
    evs = store_events(tmp)
    check("member: add and lease written", [e["ev"] for e in evs], ["add", "lease"])
    check("member: the lease is the agent's", has_lease(evs, AID), True)

    rc, out, err = run_member(tmp, payload("Work cluster CL-X."))
    check("member: a replayed spawn exits 0", rc, 0)
    check("member: a replay writes nothing", len(store_events(tmp)), 2)
    check("member: a replay says already tracked", "(already tracked)" in out, True)

    rc, out, err = run_member(
        tmp, {"session_id": SID, "tool_name": "SendMessage", "tool_input": {"to": AID}}
    )
    check(
        "member: a send to the agent renews the lease",
        [e["ev"] for e in store_events(tmp)][-1],
        "lease",
    )
    check("member: the renewal says so", "(lease renewed)" in out, True)

    rc, out, err = run_member(tmp, payload("x", aid=""))
    check("member: no agentId exits 1", rc, 1)
    check(
        "member: the stderr line names the member and the cause",
        "agent_spawn: spawn not tracked: MissingAgentIdError" in err,
        True,
    )
    check("member: no agentId writes nothing", len(store_events(tmp)), 3)

    rc, out, err = run_member(tmp, {"session_id": SID, "tool_name": "Read", "tool_input": {}})
    check("member: another tool is a silent no-op", (rc, out, err), (0, "", ""))

# ---- wiring: the member runs in the post-tool pattern and the summed timeout covers it
_lc_spec = importlib.util.spec_from_file_location(
    "lifecycle_t", _REAL.parents[2] / "rediacc_hooks" / "lifecycle.py"
)
lifecycle = importlib.util.module_from_spec(_lc_spec)
_lc_spec.loader.exec_module(lifecycle)
members = [m["command"] for m in lifecycle.PATTERNS["post-tool"]["members"]]
check(
    "wiring: agent_spawn.py is a post-tool member",
    any("post-tool/agent_spawn.py" in m for m in members),
    True,
)

T.exit()
