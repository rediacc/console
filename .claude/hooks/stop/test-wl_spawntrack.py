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
from typing import Any, cast

import wl_checks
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
for abbr in ("e.g.", "i.e.", "E.g.", "cf.", "vs."):
    evs, rid = spawn("Take #%s. Do not touch the gen step, %s Finding #%s." % (A, abbr, B))
    check("abbreviation: %s does not end the excluding sentence" % abbr, (len(evs), rid), (1, A))
# wl_checks.claimed_text splits a line itself, so the abbreviation rule lives in ONE splitter both read (c52b8fba-class residual of 9435cbf5.1)
for abbr in ("e.g.", "i.e.", "cf.", "vs."):
    check(
        "claimed_text: %s does not end the excluding sentence" % abbr,
        B in wl_checks.claimed_text("Do not touch the gen step, %s Finding #%s." % (abbr, B)),
        False,
    )
check(
    "claimed_text: a plain period ends it, so the next sentence is a claim",
    B in wl_checks.claimed_text("Do not touch the gen step. Finding #%s." % B),
    True,
)
evs, rid = spawn("Take #%s. Do not touch the gen step. Finding #%s." % (A, B))
check(
    "abbreviation twin: a plain period ends it, so the next sentence is a claim and two items are named",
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
# The harness answered `success: false` for an agent whose worktree was gone (2026-12-23), and the dead agent's item was leased to it again.
undelivered = {"success": False, "message": "could not be resumed: its worktree no longer exists"}
for label, answer in (
    ("an object", undelivered),
    ("a JSON text", json.dumps(undelivered)),
    ("a text block", [{"type": "text", "text": json.dumps(undelivered)}]),
):
    check(
        "a send that reached nobody (%s) renews nothing" % label,
        ST.resend_events({**send, "tool_response": answer}, tracked, ME),
        ([], None),
    )
for label, control in (
    ("delivered", {"success": True}),
    ("no JSON", "queued"),
    ("no answer", None),
):
    check(
        "CONTROL: a send answered with %s still renews" % label,
        ST.resend_events({**send, "tool_response": control}, tracked, ME)[1],
        A,
    )


# ---- the member, end to end against a disposable store
def run_member(tmp, doc, project=None):
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("CLAUDE_", "WORKLIST_", "GIT_")) and k != "TMPDIR"
    }
    env.update(
        CLAUDE_PROJECT_DIR=str(project or tmp / "root"),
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

# ---- one store across the rails: the spawn tracker, the report fold and the wake timer resolve the same worklist from different cwds (regression gate for d778be9d-422: wl_wake passed an already-resolved root to `C.worklist_for`, and the wake timer's root is the hook file's own repo, not the project; the fold case only pins that wl_report's fold reaches the spawn tracker's store, since its root was already right). No WORKLIST_STORE_DIR here, so the store each one reaches is the one its own path resolution names.
RAIL_PROBE = r"""
import json, os, pathlib, sys
sys.path.insert(0, sys.argv[1])
import wl_core as C
import wl_store as S

mode, me, aid = sys.argv[2], sys.argv[3], sys.argv[4]
seen = []
real_load = S.load


def spy(wl, *a, **k):
    seen.append(str(wl))
    return real_load(wl, *a, **k)


S.load = spy
out = {"cwd": os.getcwd()}
if mode == "spawn-path":
    out["path"] = str(C.worklist_for(C.project_start()))
elif mode in ("fold", "stop"):
    import wl_report as WR

    if mode == "fold":
        # The call wl_report makes after a subagent stops: its own `_fold` wrapper over the project root of the event's cwd.
        root = C.project_root(C.project_start({"cwd": os.getcwd()}))
        out["err"] = WR._fold(str(root), me, aid, "Finished; nothing is left.", "", "", False)
    else:
        # The whole SubagentStop handler: it derives the root itself from the event's cwd, so a regression in that derivation moves the fold to another store.
        real_fold = WR._fold

        def spy_fold(root, *a, **k):
            out["fold_root"] = str(root)
            return real_fold(root, *a, **k)

        WR._fold = spy_fold
        WR.handle_subagent_stop(
            {"cwd": os.getcwd(), "agent_id": aid, "session_id": me, "last_assistant_message": "Finished; nothing is left."}
        )
        out["err"] = ""
    out["items"] = [
        {"id": r["id"], "state": r["state"], "lastnote": r.get("lastnote") or ""}
        for r in real_load(C.worklist_for(C.project_start()), sync=False).items
    ]
elif mode == "wake":
    import wl_wake

    wl_wake._ready_unstaffed(me, pathlib.Path(wl_wake.__file__).resolve().parents[3])
out["seen"] = seen
print(json.dumps(out))
"""


def rail_env(project, tmpdir):
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("CLAUDE_", "WORKLIST_", "GIT_")) and k != "TMPDIR"
    }
    env.update(
        CLAUDE_PROJECT_DIR=str(project),
        WORKLIST_SESSION_ID=SID,
        TMPDIR=str(tmpdir),
        PYTHONDONTWRITEBYTECODE="1",
    )
    return env


def rail_probe(mode, cwd, env):
    done = subprocess.run(
        [sys.executable, "-c", RAIL_PROBE, str(_REAL.parent), mode, ME, AID],
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=120,
    )
    if done.returncode != 0:
        return {"rc": done.returncode, "stderr": done.stderr[-600:]}
    return json.loads(done.stdout)


with tempfile.TemporaryDirectory() as td:
    tmp = pathlib.Path(td)
    project, elsewhere, tdir = tmp / "proj", tmp / "elsewhere", tmp / "t"
    for repo in (project, elsewhere):
        repo.mkdir()
        subprocess.run(["git", "init", "-q", str(repo)], check=True, capture_output=True)
    tdir.mkdir()
    env = rail_env(project, tdir)
    spawned = subprocess.run(
        [sys.executable, str(MEMBER)],
        input=json.dumps(payload("Work cluster CL-RAIL.")),
        cwd=str(project),
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=60,
    )
    check("rails: the spawn tracker exits 0", (spawned.returncode, spawned.stderr), (0, ""))
    ctx = spawned.stdout and json.loads(spawned.stdout)["hookSpecificOutput"]["additionalContext"]
    rid = str(ctx).rsplit("#", 1)[-1].split()[0] if ctx else ""
    check("rails: the spawn tracker names the item it added", len(rid) >= 8, True)
    spawn_path = rail_probe("spawn-path", project, env).get("path")

    fold = rail_probe("fold", elsewhere, env)
    check("rails: the fold runs from a different cwd", fold.get("cwd"), str(elsewhere))
    check("rails: the fold raised nothing", fold.get("err"), "")
    check(
        "rails: the fold loads the spawn tracker's store file",
        sorted(set(fold.get("seen") or [None])),
        [spawn_path],
    )
    folded = {r["id"]: r for r in fold.get("items") or []}.get(rid) or {}
    check(
        "rails: the fold updated the spawned item",
        ("report fold: agent %s" % AID) in folded.get("lastnote", ""),
        True,
    )
    check("rails: the fold released the spawned item", folded.get("state"), " ")

    wake = rail_probe("wake", elsewhere, env)
    check(
        "rails: the wake timer's store lookup is the same store file",
        sorted(set(wake.get("seen") or [None])),
        [spawn_path],
    )

    stop = rail_probe("stop", elsewhere, env)
    check(
        "rails: the whole SubagentStop handler runs from a different cwd",
        (stop.get("cwd"), stop.get("err")),
        (str(elsewhere), ""),
    )
    check(
        "rails: the handler hands the fold the project root, not the stray cwd",
        pathlib.Path(stop.get("fold_root") or "/").resolve(),
        project.resolve(),
    )
    check(
        "rails: the handler's own root derivation reaches the spawn tracker's store file",
        sorted(set(stop.get("seen") or [None])),
        [spawn_path],
    )

# ---- the isolation record (#a53de37c): every spawn says whether it was started isolated, and in which tree
iso_doc = payload("Work cluster CL-X.")
iso_doc["tool_input"]["isolation"] = "worktree"
row = ST.isolation_record(iso_doc)
check("isolation: an isolated spawn is recorded isolated", row["isolated"], True)
check(
    "isolation: its tree defaults to the lease hook's agent-<id> tree",
    row["tree"],
    ".claude/worktrees/agent-%s" % AID,
)
iso_doc["tool_response"]["worktreePath"] = "/r/.claude/worktrees/agent-x"
check(
    "isolation: a worktreePath the harness returns wins",
    ST.isolation_record(iso_doc)["tree"],
    "/r/.claude/worktrees/agent-x",
)
plain = ST.isolation_record(payload("Work cluster CL-X."))
check(
    "isolation: a plain spawn is recorded not isolated",
    (plain["isolated"], plain["tree"]),
    (False, ""),
)
check("isolation: a ref suffix is dropped from a to", ST.addressee("worker [3fa9c1]"), "worker")
with tempfile.TemporaryDirectory() as td:
    named = payload("x", aid="a0")
    named["tool_input"].update(name="w", isolation="worktree")
    ST.record_isolation(td, ST.isolation_record(named))
    renamed = payload("x", aid="a1")
    renamed["tool_input"]["name"] = "w"
    ST.record_isolation(td, ST.isolation_record(renamed))
    with open(ST.isolated_path(td), "a", encoding="utf-8") as fh:
        fh.write("{torn\n")
    folded = ST.isolated_agents(td)
    check("isolation: the first agent stays isolated by id", folded["a0"]["isolated"], True)
    check("isolation: the latest spawn under a name wins", folded["w"]["agent"], "a1")
    check("isolation: no record reads as empty", ST.isolated_agents(td + "/none"), {})
    # ba8be7ff.1: only a MISSING record reads as empty; a record that exists but cannot be read raises.
    pathlib.Path(td, "dir-root", ST.ISOLATED_REL).mkdir(parents=True)
    try:
        ST.isolated_agents(pathlib.Path(td, "dir-root"))
        unreadable = "read as empty"
    except OSError as exc:
        unreadable = type(exc).__name__
    check(
        "isolation: an unreadable record raises, never reads as empty",
        unreadable != "read as empty",
        True,
    )

with tempfile.TemporaryDirectory() as td:
    tmp = pathlib.Path(td)
    (tmp / "root" / ".git").mkdir(parents=True)
    (tmp / "root" / ".claude" / "hooks" / "stop").mkdir(parents=True)
    (tmp / "store").mkdir()
    (tmp / "t").mkdir()
    member_doc = payload("Work cluster CL-X.")
    member_doc["tool_input"]["isolation"] = "worktree"
    rc, out, err = run_member(tmp, member_doc)
    check("member: an isolated spawn exits 0", (rc, err), (0, ""))
    check(
        "member: the spawn wrote its isolation row under the project root",
        ST.isolated_agents(tmp / "root").get(AID, {}).get("isolated"),
        True,
    )
    # ba8be7ff.3: an isolation row that cannot be written still tracks the spawn, then exits 1 naming the failure.
    blocked = tmp / "blocked"
    (blocked / ".git").mkdir(parents=True)
    (blocked / ".claude" / "hooks" / "stop").mkdir(parents=True)
    (blocked / ".ci").write_text("a file where the cache directory goes\n")
    blocked_doc = payload("Work cluster CL-Y.", aid="a9b8c7d6e5f4a3b2c")
    blocked_doc["tool_input"]["isolation"] = "worktree"
    before = len(store_events(tmp))
    rc, out, err = run_member(tmp, blocked_doc, project=blocked)
    check("member: a failed isolation-row write exits 1", rc, 1)
    check(
        "member: the stderr line names the member and the failed row",
        "agent_spawn: isolation row not written:" in err,
        True,
    )
    check("member: the spawn is still tracked", len(store_events(tmp)) - before, 2)

effort = json.loads((_REAL.parents[2] / "config" / "effort.json").read_text(encoding="utf-8"))
check(
    "effort: the plain-words row is an `advise` row (the digest, operator ruling 2026-12-18)",
    effort["checks"].get("plain-words"),
    {"block": "advise"},
)

# ---- wiring: the member runs in the post-tool pattern and the summed timeout covers it
_lc_spec = importlib.util.spec_from_file_location(
    "lifecycle_t", _REAL.parents[2] / "rediacc_hooks" / "lifecycle.py"
)
lifecycle = importlib.util.module_from_spec(cast("importlib.machinery.ModuleSpec", _lc_spec))
cast("Any", _lc_spec).loader.exec_module(lifecycle)
members = [m["command"] for m in lifecycle.PATTERNS["post-tool"]["members"]]
check(
    "wiring: agent_spawn.py is a post-tool member",
    any("post-tool/agent_spawn.py" in m for m in members),
    True,
)

T.exit()
