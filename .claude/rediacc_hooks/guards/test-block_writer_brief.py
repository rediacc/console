#!/usr/bin/env python3
"""Control harness for block_writer_brief, the spawn-time writer brief check (rail 6, operator rulings ASKED:2026-12-04T18:10Z).

LOAD-BEARING. The guard declares `OWN_SUITE = True`, so `test_guards_differential.py` requires this file beside it and `check:ci-guard-mutations` runs it with the guard's DEFECT planted, which must turn it red.

BOTH DIRECTIONS, each refusal beside an admission that differs by one planted fact: an accept line present or not, the overlapping lease still being written or finished, the overlapping path a shared generated file or not, the exception line's lease held never-land or not, `docs/*/x.md` against a file one directory deeper or at the depth `*` names.

THE PLANTED MISSES THE RULING NAMES: a brief with no accept exits 2; a brief owning a path changed in a fixture lease still being written exits 2 naming lease and path; a finished fixture lease admits with `land-after:`.

THE WORLD. Each case runs the guard through the dispatcher (`_harness.run`, in process) against a fixture project root under one pid-stamped directory removed on exit: a `.git` record store (the guard's `RECORD_DIR`, holding `<id>.json`, `.finished`, `.hold`), the lease snapshot `.ci/cache/leases-snapshot.json`, `.claude/config/shared-generated.json`, Follow brief files and two surveys (one table, one section format). TMPDIR is the fixture's, so the land-after note lands there.

THE CLAIM NOTE. `wl_planconc.note_depends` and `claim_gate` are driven in process: a noted spawn's claim carries `depends_on_lease`, another spawn's does not, and the note is consumed.
"""

import atexit
import importlib
import importlib.util
import json
import os
import pathlib
import re
import shutil
import sys
import tempfile
import time
from typing import Any

import _hookpath

from rediacc_hooks import syspath
from rediacc_hooks.guards import _harness

HERE = pathlib.Path(__file__).resolve().parent
GUARD = HERE / "block_writer_brief.py"
DISPATCH = str(HERE.parent / "dispatch.py")
STOP = HERE.parents[1] / "hooks" / "stop"
STEM = "block_writer_brief"
SID = "cafe0000-1111-2222-3333-444444444444"
SOURCE = GUARD.read_text(encoding="utf-8")
_RECORD = re.search(r'^RECORD_DIR = "([^"]+)"$', SOURCE, re.MULTILINE)
if _RECORD is None:
    raise SystemExit("*** FAIL *** the guard declares no RECORD_DIR")
RECORD_DIR = _RECORD.group(1)
BASE = pathlib.Path(tempfile.gettempdir()) / ("writerbriefcheck-%d" % os.getpid())
atexit.register(shutil.rmtree, BASE, ignore_errors=True)

TAGS = "\nPR-TASK: 29d3123a\nPlan-Box: none -- a fixture brief for the guard suite"
ACCEPT = "\nAccept: `python3 -m pytest c`"
WHOLE = ACCEPT + TAGS


def _write(path, text):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


# #56adf601: leases the snapshot calls writing, each with a writer transcript under the fixture config directory whose meta the guard re-reads before refusing. `fx-lagged`'s agent has finished since the snapshot was built, `fx-live`'s has not and its transcript moved just now, and `fx-badmeta`'s meta cannot be read.
LAGGED = {"fx-lagged": "finished", "fx-live": "running", "fx-badmeta": "unreadable"}


# #bebdfc5b: leases cut moments ago that no brief names (their writers cut their own lease), which the snapshot calls writing on the start grace alone. `fx-queued`'s writer has since queued it for landing, `fx-starting`'s has not.
STARTING = ("fx-queued", "fx-starting")
LAND_QUEUE = "rediacc-land-queue.jsonl"


def _agents(root):
    """One transcript per LAGGED lease whose brief names the lease path, under `<root>/config/projects/<munged root>/<SID>/subagents`, with its meta as LAGGED says."""
    sub = root / "config" / "projects" / re.sub(r"[^A-Za-z0-9]", "-", str(root)) / SID / "subagents"
    for n, (lease, state) in enumerate(sorted(LAGGED.items())):
        aid = "a%d%s" % (n, lease.replace("-", ""))
        brief = {
            "type": "user",
            "message": {
                "role": "user",
                "content": "Work ONLY in the lease tree %s" % (root / "leases" / lease),
            },
        }
        _write(sub / ("agent-%s.jsonl" % aid), json.dumps(brief) + "\n")
        meta: dict[str, Any] = {"agentType": "general-purpose", "description": aid}
        if state == "finished":
            meta["finished"] = True
        _write(
            sub / ("agent-%s.meta.json" % aid),
            "{not json" if state == "unreadable" else json.dumps(meta),
        )


def world(name, snapshot="fresh", modules=False, released=False):
    """A fixture project root. `snapshot` is fresh, stale or missing; `modules` gives the root (the main checkout) a `node_modules`, so a lease tree without one reads as needing its seed."""
    root = BASE / name
    if root.exists():
        return root
    store = root / ".git" / RECORD_DIR
    store.mkdir(parents=True)
    if modules:
        (root / "node_modules").mkdir(parents=True)
    for lease in (
        "fx-writing",
        *STARTING,
        "fx-finished",
        "fx-held",
        "fx-never",
        "fx-slim",
        "fx-seeded",
        *LAGGED,
    ):
        tree = root / "leases" / lease
        tree.mkdir(parents=True)
        record: dict[str, Any] = {"id": lease, "path": str(tree), "owner": "cafe0000"}
        if lease == "fx-slim":
            # The mark `./run.sh worktree gc --slim --write` leaves (lease_slim.mark) before it deletes the seed.
            record["slimmed"] = {"at": "2026-12-08T07:00:00Z", "bytes": 1, "dirs": ["node_modules"]}
        if lease in ("fx-slim", "fx-seeded"):
            (tree / "node_modules").mkdir()
        _write(store / (lease + ".json"), json.dumps(record))
    _write(store / "fx-finished.finished", json.dumps({"agent": "a2", "finished_at": 1}))
    # A record whose tree was removed: nowhere for a Works-In-Lease writer to work.
    _write(
        store / "fx-gone.json",
        json.dumps(
            {"id": "fx-gone", "path": str(root / "leases" / "fx-gone"), "owner": "cafe0000"}
        ),
    )
    if not released:  # `released`: `worktree unhold` removed the file after the snapshot was built
        _write(
            store / "fx-held.hold",
            json.dumps({"item": "abcd1234", "reason": "wait for the docs pass"}),
        )
    _write(
        store / "fx-never.hold",
        json.dumps({"item": "abcd1235", "reason": "do not land -- redone in a new lease"}),
    )
    now = time.time()
    leases = {
        "fx-writing": {
            "owner": "cafe0000",
            "status": "writing",
            "why": "agent a1 has no finished mark",
            "changed": ["a/w.py", "agent/plans/QUEUE.md", "docs/de/sub/x.md", "docs/de/y.md"],
            "dirty": ["a/dirty.py"],
            "hold": None,
        },
        "fx-finished": {
            "owner": "cafe0000",
            "status": "finished",
            "why": "mark",
            "changed": ["b/f.py"],
            "dirty": [],
            "hold": None,
        },
        "fx-held": {
            "owner": "0fee0fee",
            "status": "finished",
            "why": "mark",
            "changed": ["h/h.py"],
            "dirty": [],
            "hold": {"item": "abcd1234", "reason": "wait for the docs pass", "never": False},
        },
        "fx-never": {
            "owner": "cafe0000",
            "status": "idle",
            "why": "no writer names it",
            "changed": [],
            "dirty": ["n/n.py"],
            "hold": {
                "item": "abcd1235",
                "reason": "do not land -- redone in a new lease",
                "never": True,
            },
        },
    }
    for lease in LAGGED:
        leases[lease] = {
            "owner": "cafe0000",
            "status": "writing",
            "why": "agent a0 has no finished mark",
            "changed": ["l/%s.py" % lease],
            "dirty": [],
            "hold": None,
        }
    for lease in STARTING:
        leases[lease] = {
            "owner": "cafe0000",
            "status": "writing",
            "why": "cut 30s ago, its writer may still be starting",
            "changed": ["q/%s.py" % lease],
            "dirty": [],
            "hold": None,
        }
    _write(
        root / ".git" / LAND_QUEUE,
        json.dumps({"event": "enqueue", "ids": ["fx-queued"], "n": 1, "me": "cafe0000"}) + "\n",
    )
    _agents(root)
    if snapshot != "missing":
        written = now - 3600 if snapshot == "stale" else now
        _write(
            root / ".ci" / "cache" / "leases-snapshot.json",
            json.dumps({"version": 1, "written_at": written, "leases": leases}),
        )
    _write(
        root / ".claude" / "config" / "shared-generated.json",
        json.dumps({"paths": ["agent/plans/QUEUE.md", ".ci/config/shards/*.json"]}),
    )
    _write(
        root / "briefs" / "rules.md",
        "1. Commit with trailers `PR-TASK: 29d3123a` and the box line.\n",
    )
    _write(
        root / "briefs" / "cluster.md",
        "Follow %s/briefs/rules.md rules 2-8.\n\nYour cluster row is in %s/surveys/s1.md.\n"
        % (root, root),
    )
    _write(
        root / "surveys" / "s1.md",
        "## CODE\n\n| id | plan | boxes (sig8) | unlock | Owns (files) | accept | model |\n|---|---|---|---|---|---|---|\n"
        "| CL-T1 | PLAN-fx.md | T1 `0123abcd` | none | c/t1.py (the parser only), its test c/test_t1.py | `pytest c/test_t1.py` rc 0 | sonnet |\n"
        "| CL-W | PLAN-fx.md | T2 `0123abce` | none | a/w.py | `pytest a` rc 0 | sonnet |\n"
        "| CL-NOACC | PLAN-fx.md | T3 `0123abcf` | none | c/t3.py |  | sonnet |\n",
    )
    _write(
        root / "surveys" / "s2.md",
        "### CL-S1 (PLAN-fx.md)\n\n- box S1 `0123abd0`: the box text\n  - accept: `pytest c/s1` rc 0\n- Owns: c/s1.py, c/test_s1.py\n\n### CL-S2 (PLAN-fx.md)\n",
    )
    return root


def spawn(prompt, kind="general-purpose", desc="fixture", isolation=None):
    tool_input = {"subagent_type": kind, "description": desc, "prompt": prompt}
    if isolation is not None:
        tool_input["isolation"] = isolation
    return {
        "tool_name": "Agent",
        "session_id": SID,
        "cwd": "/nonexistent-writer-brief-check-fixture",
        "tool_input": tool_input,
    }


def env_for(root):
    tmp = BASE / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    return dict(
        os.environ,
        CLAUDE_PROJECT_DIR=str(root),
        TMPDIR=str(tmp),
        CLAUDE_CONFIG_DIR=str(root / "config"),
    )


def drive(payload, root):
    proc = _harness.run(
        [sys.executable, DISPATCH, STEM],
        input=payload if isinstance(payload, str) else json.dumps(payload),
        capture_output=True,
        text=True,
        env=env_for(root),
        check=False,
    )
    return proc.returncode, proc.stdout, proc.stderr


# (name, world kwargs, payload builder, want rc, needles that must be on stderr, needles that must not)
CASES = [
    (
        "c1 not a spawn is silent",
        {},
        lambda _r: {"tool_name": "Bash", "tool_input": {"command": "true"}},
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c2 Explore with nothing is silent",
        {},
        lambda _r: spawn("read the code", "Explore"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c3 claude-code-guide with nothing is silent",
        {},
        lambda _r: spawn("how do hooks work", "claude-code-guide"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c4 fork with nothing is silent",
        {},
        lambda _r: spawn("carry on", "fork"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c5 a runner briefed Owns: none passes",
        {},
        lambda _r: spawn("Owns: none -- a live runner that records evidence"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c6 a whole brief on free files passes silently",
        {},
        lambda _r: spawn("Owns: c/new.py" + WHOLE),
        0,
        [],
        ["BLOCKED", "land-after"],
    ),
    # ---- planted miss 1: no accept ----
    (
        "r1 a brief with no accept is refused",
        {},
        lambda _r: spawn("Owns: c/new.py" + TAGS),
        2,
        ["Accept: <the one command"],
        ["PR-TASK: <", "Owns: <"],
    ),
    (
        "r2 an empty brief lists every missing line in one refusal",
        {},
        lambda _r: spawn("fix the thing"),
        2,
        ["Owns: <", "Accept: <", "PR-TASK: <", "Plan-Box: <"],
        [],
    ),
    (
        "r3 a template Plan-Box line is no tag",
        {},
        lambda _r: spawn(
            "Owns: c/new.py"
            + ACCEPT
            + "\nPR-TASK: 29d3123a\nPlan-Box: PLAN-<x>.md#<sig8> clauses=all"
        ),
        2,
        ["Plan-Box: <"],
        ["Accept: <"],
    ),
    # #f09bb14a: a Plan-Box naming the plan by its repo path (the form briefs and plan text use) was refused as missing.
    (
        "c6b a Plan-Box naming the plan by its repo path passes",
        {},
        lambda _r: spawn(
            "Owns: c/new.py"
            + ACCEPT
            + "\nPR-TASK: 29d3123a\nPlan-Box: agent/plans/PLAN-sma-foundation.md#21276730 clauses=all"
        ),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c7 Fixes-Review stands for Plan-Box",
        {},
        lambda _r: spawn(
            "Owns: c/new.py" + ACCEPT + "\nPR-TASK: 29d3123a\nFixes-Review: 1234abcd.2"
        ),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "r4 a prose Owns line is not read",
        {},
        lambda _r: spawn("Owns: the guard, its table and suite" + WHOLE),
        2,
        ["Owns: <", "the Owns line was not read"],
        [],
    ),
    (
        "c8 an inline accept command in backticks counts",
        {},
        lambda _r: spawn(
            "Owns: c/new.py" + TAGS + "\nRun the accept command `pytest c` and read its rc."
        ),
        0,
        [],
        ["BLOCKED"],
    ),
    # ---- planted miss 2: overlap with a lease still being written ----
    (
        "r5 overlap with a writing lease is refused naming lease and path",
        {},
        lambda _r: spawn("Owns: a/**" + WHOLE),
        2,
        ["fx-writing", "still being written", "a/w.py"],
        ["land-after"],
    ),
    # ---- #56adf601: the snapshot lags the agent's finished mark, so a WRITING row is re-read before it refuses ----
    (
        "c20 a writing row whose agent has finished since is admitted with land-after",
        {},
        lambda _r: spawn("Owns: l/fx-lagged.py" + WHOLE),
        0,
        ["land-after: fx-lagged", "l/fx-lagged.py"],
        ["BLOCKED", "still being written"],
    ),
    (
        "r20 a writing row whose agent is unfinished and moved recently stays refused",
        {},
        lambda _r: spawn("Owns: l/fx-live.py" + WHOLE),
        2,
        ["fx-live", "still being written", "has no finished mark", "l/fx-live.py"],
        ["land-after"],
    ),
    # ---- #bebdfc5b: a lease its writer queued for landing is written, though it was cut inside the start grace ----
    (
        "c21 a writing row inside the start grace whose lease is queued for landing is admitted with land-after",
        {},
        lambda _r: spawn("Owns: q/fx-queued.py" + WHOLE),
        0,
        ["land-after: fx-queued", "q/fx-queued.py"],
        ["BLOCKED", "still being written"],
    ),
    (
        "r22 a writing row inside the start grace with nothing queued stays refused",
        {},
        lambda _r: spawn("Owns: q/fx-starting.py" + WHOLE),
        2,
        ["fx-starting", "still being written", "may still be starting", "q/fx-starting.py"],
        ["land-after"],
    ),
    (
        "r21 a writing row whose agent meta cannot be read stays refused",
        {},
        lambda _r: spawn("Owns: l/fx-badmeta.py" + WHOLE),
        2,
        ["fx-badmeta", "still being written", "l/fx-badmeta.py"],
        ["land-after"],
    ),
    (
        "r6 a dirty path counts as overlap",
        {},
        lambda _r: spawn("Owns: a/dirty.py" + WHOLE),
        2,
        ["fx-writing", "a/dirty.py"],
        [],
    ),
    (
        "c9 a shared generated file is no overlap",
        {},
        lambda _r: spawn("Owns: agent/plans/QUEUE.md" + WHOLE),
        0,
        [],
        ["BLOCKED", "fx-writing"],
    ),
    (
        "c10 docs/*/x.md does not reach a file one directory deeper",
        {},
        lambda _r: spawn("Owns: docs/*/x.md" + WHOLE),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "r7 docs/*/y.md reaches docs/de/y.md",
        {},
        lambda _r: spawn("Owns: docs/*/y.md" + WHOLE),
        2,
        ["fx-writing", "docs/de/y.md"],
        [],
    ),
    # ---- planted miss 3: a finished lease admits with land-after ----
    (
        "c11 overlap with a finished lease admits with land-after",
        {},
        lambda _r: spawn("Owns: b/f.py" + WHOLE, desc="land-after-fixture"),
        0,
        ["land-after: fx-finished", "Depends-On-Lease: fx-finished"],
        ["BLOCKED"],
    ),
    (
        "c12 a declared Depends-On-Lease is not repeated",
        {},
        lambda _r: spawn("Owns: b/f.py" + WHOLE + "\nDepends-On-Lease: fx-finished"),
        0,
        [],
        ["BLOCKED", "land-after"],
    ),
    (
        "r8 a held lease refuses, naming the hold",
        {},
        lambda _r: spawn("Owns: h/h.py" + WHOLE),
        2,
        ["fx-held", "wait for the docs pass", "0fee0fee"],
        [],
    ),
    (
        "c12b a hold released after the snapshot was built admits as land-after",
        {"released": True},
        lambda _r: spawn("Owns: h/h.py" + WHOLE),
        0,
        ["land-after"],
        ["BLOCKED", "wait for the docs pass"],
    ),
    # ---- the exception lines ----
    (
        "c13 Owns: tbd admits with no file list and says what its commits owe",
        {},
        lambda _r: spawn("Owns: tbd -- the release lane" + WHOLE),
        0,
        ["Owns-Reported:"],
        ["BLOCKED"],
    ),
    (
        "r9 Owns: tbd still needs an accept",
        {},
        lambda _r: spawn("Owns: tbd -- the release lane" + TAGS),
        2,
        ["Accept: <"],
        ["Owns: <"],
    ),
    (
        "c14 Supersedes-Lease on a never-land lease exempts its overlap",
        {},
        lambda _r: spawn("Owns: n/n.py" + WHOLE + "\nSupersedes-Lease: fx-never"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "c15 an overlap with only a never-land lease is admitted without the line (#9428761d)",
        {},
        lambda _r: spawn("Owns: n/n.py" + WHOLE),
        0,
        [],
        ["BLOCKED", "fx-never"],
    ),
    (
        "r11 Supersedes-Lease on a lease not held never-land refuses",
        {},
        lambda _r: spawn("Owns: a/w.py" + WHOLE + "\nSupersedes-Lease: fx-writing"),
        2,
        ["Supersedes-Lease: fx-writing", "not held never-land"],
        [],
    ),
    (
        "r12 Supersedes-Lease on an unknown lease refuses",
        {},
        lambda _r: spawn("Owns: c/new.py" + WHOLE + "\nSupersedes-Lease: fx-nowhere"),
        2,
        ["fx-nowhere", "no lease with a record"],
        [],
    ),
    (
        "c15 Works-In-Lease on an unfinished lease exempts its overlap and its tags",
        {},
        lambda _r: spawn("Owns: a/w.py" + ACCEPT + "\nWorks-In-Lease: fx-writing"),
        0,
        [],
        ["BLOCKED", "--reseed"],
    ),
    (
        "r18 Works-In-Lease on a slimmed lease refuses with the reseed command",
        {},
        lambda _r: spawn("Owns: s/s.py" + ACCEPT + "\nWorks-In-Lease: fx-slim"),
        2,
        ["fx-slim", "slimmed", "./run.sh worktree lease --reseed fx-slim"],
        [],
    ),
    (
        "r19 Works-In-Lease on a lease missing node_modules the main checkout has refuses",
        {"modules": True},
        lambda _r: spawn("Owns: a/w.py" + ACCEPT + "\nWorks-In-Lease: fx-writing"),
        2,
        ["fx-writing", "node_modules", "./run.sh worktree lease --reseed fx-writing"],
        [],
    ),
    (
        "c21 Works-In-Lease on a seeded lease beside a main node_modules admits, no reseed",
        {"modules": True},
        lambda _r: spawn("Owns: s/s.py" + ACCEPT + "\nWorks-In-Lease: fx-seeded"),
        0,
        [],
        ["BLOCKED", "--reseed"],
    ),
    (
        "r25 Works-In-Lease with isolation worktree refuses and names the fix",
        {},
        lambda _r: spawn(
            "Owns: a/w.py" + ACCEPT + "\nWorks-In-Lease: fx-writing", isolation="worktree"
        ),
        2,
        ["fx-writing", "isolation", "without isolation"],
        [],
    ),
    (
        "c26 the same Works-In-Lease brief without isolation admits",
        {},
        lambda _r: spawn("Owns: a/w.py" + ACCEPT + "\nWorks-In-Lease: fx-writing"),
        0,
        [],
        ["BLOCKED", "isolation"],
    ),
    (
        "c27 an isolated whole brief with no Works-In-Lease admits",
        {},
        lambda _r: spawn("Owns: c/new.py" + WHOLE, isolation="worktree"),
        0,
        [],
        ["BLOCKED", "isolation"],
    ),
    (
        "c15b Works-In-Lease on a finished lease with its tree admits (follow-ups go into the same lease)",
        {},
        lambda _r: spawn("Owns: b/f.py" + ACCEPT + "\nWorks-In-Lease: fx-finished"),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "r13 Works-In-Lease on a lease whose tree is gone refuses",
        {},
        lambda _r: spawn("Owns: b/f.py" + ACCEPT + "\nWorks-In-Lease: fx-gone"),
        2,
        ["fx-gone", "tree is gone"],
        [],
    ),
    # ---- a survey row the brief names ----
    (
        "c16 a CL row in a survey a Follow file names resolves Owns, accept and box",
        {},
        lambda _r: spawn("Follow %s/briefs/cluster.md for cluster CL-T1." % _r),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "r14 a CL row whose files a writing lease holds refuses",
        {},
        lambda _r: spawn("Follow %s/briefs/cluster.md for cluster CL-W." % _r),
        2,
        ["fx-writing", "a/w.py", "CL-W in"],
        [],
    ),
    (
        "r15 a CL row with an empty accept cell is refused",
        {},
        lambda _r: spawn("Follow %s/briefs/cluster.md for cluster CL-NOACC." % _r),
        2,
        ["Accept: <"],
        ["Owns: <", "Plan-Box: <"],
    ),
    (
        "c17 a section-format CL row resolves",
        {},
        lambda _r: spawn("Cluster CL-S1 of %s/surveys/s2.md.%s" % (_r, TAGS)),
        0,
        [],
        ["BLOCKED"],
    ),
    (
        "r16 a CL id no named survey holds is refused",
        {},
        lambda _r: spawn("Cluster CL-ZZ of %s/surveys/s1.md." % _r + WHOLE),
        2,
        ["CL-ZZ is named but no survey"],
        [],
    ),
    # ---- the snapshot fails open, loudly, and only for the overlap ----
    (
        "c18 no snapshot admits an overlap with a named note",
        {"snapshot": "missing"},
        lambda _r: spawn("Owns: a/w.py" + WHOLE),
        0,
        ["OVERLAP NOT CHECKED", "no lease snapshot"],
        ["BLOCKED"],
    ),
    (
        "c19 a stale snapshot admits an overlap with a named note",
        {"snapshot": "stale"},
        lambda _r: spawn("Owns: a/w.py" + WHOLE),
        0,
        ["OVERLAP NOT CHECKED", "s old"],
        ["BLOCKED"],
    ),
    (
        "r17 no snapshot still refuses a missing field",
        {"snapshot": "missing"},
        lambda _r: spawn("Owns: a/w.py" + TAGS),
        2,
        ["Accept: <", "OVERLAP NOT CHECKED"],
        [],
    ),
]

WORLD_NAMES = {"": "w-fresh", "missing": "w-missing", "stale": "w-stale"}


def root_of(kw):
    name = (
        WORLD_NAMES[kw.get("snapshot", "")]
        + ("-modules" if kw.get("modules") else "")
        + ("-released" if kw.get("released") else "")
    )
    return world(name, **kw)


def _record_bytes(root):
    return {p.name: p.read_bytes() for p in sorted((root / ".git" / RECORD_DIR).glob("*.json"))}


def check_reseed_untouched():
    """The guard refuses and names the reseed; it re-seeds nothing itself: a slimmed lease keeps its record mark and gains no `node_modules`, and an unslimmed lease's record and tree are left as they were."""
    root = world("w-untouched", modules=True)
    shutil.rmtree(root / "leases" / "fx-slim" / "node_modules")
    before = _record_bytes(root)
    rc_slim, _o, err_slim = drive(
        spawn("Owns: s/s.py" + ACCEPT + "\nWorks-In-Lease: fx-slim"), root
    )
    rc_seeded, _o, err_seeded = drive(
        spawn("Owns: s/s.py" + ACCEPT + "\nWorks-In-Lease: fx-seeded"), root
    )
    ok = (
        rc_slim == 2
        and "--reseed fx-slim" in err_slim
        and rc_seeded == 0
        and "--reseed" not in err_seeded
        and _record_bytes(root) == before
        and not (root / "leases" / "fx-slim" / "node_modules").exists()
        and (root / "leases" / "fx-seeded" / "node_modules").is_dir()
    )
    print(
        "%-78s %s"
        % (
            "n4 the reseed refusal touches no record or tree, slimmed or not",
            "ok"
            if ok
            else "*** FAIL *** rc %d/%d %s | %s"
            % (rc_slim, rc_seeded, err_slim[:300], err_seeded[:300]),
        )
    )
    return 0 if ok else 1


def check_cases():
    fails = 0
    for name, kw, build, want, needles, absent in CASES:
        root = root_of(kw)
        payload = build(root)
        rc, out, err = drive(payload, root)
        problems = []
        if rc != want:
            problems.append("rc=%d, want %d" % (rc, want))
        if out.strip():
            problems.append("stdout must stay empty (warn_writer_brief owns it): %r" % out[:200])
        problems.extend("stderr lacks %r" % n for n in needles if n not in err)
        problems.extend("stderr carries %r" % n for n in absent if n in err)
        ok = not problems
        fails += not ok
        print("%-78s %s" % (name, "ok" if ok else "*** FAIL ***"))
        if not ok:
            print("    %s\n    stderr: %s" % ("; ".join(problems), err.strip()[:900]))
    return fails


def check_land_after_note():
    """c11 left one note for its description under the fixture TMPDIR; c12's declared lease is noted too."""
    note = BASE / "tmp" / "claude-worklist"
    found = sorted(note.glob("*.spawnclaims.depends"))
    rows = []
    for path in found:
        rows += [
            json.loads(ln) for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip()
        ]
    mine = [r for r in rows if r.get("desc") == "land-after-fixture"]
    ok = (
        len(mine) == 1
        and mine[0].get("leases") == ["fx-finished"]
        and mine[0].get("session") == SID
    )
    print(
        "%-78s %s"
        % (
            "n1 the land-after lease is left for the spawn claim",
            "ok" if ok else "*** FAIL *** %r" % rows,
        )
    )
    return 0 if ok else 1


def check_stale_note_overridden():
    """A spawn that was noted for a land-after lease and then refused later leaves its note; the same description spawned again with no overlap must supersede it with an empty note, so the claim inherits nothing."""
    root = root_of({})
    desc = "stale-note-fixture"
    drive(spawn("Owns: b/f.py" + WHOLE, desc=desc), root)
    rc, _out, err = drive(spawn("Owns: z/unshared.py" + WHOLE, desc=desc), root)
    rows = []
    for path in sorted((BASE / "tmp" / "claude-worklist").glob("*.spawnclaims.depends")):
        rows += [
            json.loads(ln) for ln in path.read_text(encoding="utf-8").splitlines() if ln.strip()
        ]
    mine = sorted((r for r in rows if r.get("desc") == desc), key=lambda r: r["at"])
    ok = rc == 0 and len(mine) == 2 and mine[0].get("leases") and mine[-1].get("leases") == []
    print(
        "%-78s %s"
        % (
            "n3 a later spawn of the same description supersedes a stale land-after note",
            "ok" if ok else "*** FAIL *** rc=%d %r %s" % (rc, mine, err[:200]),
        )
    )
    return 0 if ok else 1


def check_claim_note():
    """`note_depends` then `claim_gate`: the noted spawn's claim carries the leases, another's does not, the note is consumed."""
    syspath.on_sys_path(STOP)
    planconc = importlib.import_module("wl_planconc")
    claims = BASE / "claims" / "w.spawnclaims"
    claims.parent.mkdir(parents=True, exist_ok=True)
    allow = planconc.Verdict(True, "unjudged")
    planconc.note_depends(claims, SID, "noted", ["fx-finished", "fx-b"], 5)
    planconc.note_depends(claims, SID, "expired", ["fx-old"], 5, now=time.time() - 3600)
    planconc.claim_gate(
        claims, lambda _c: allow, planconc.claim_row(SID, (), None, "other", False, 0), 5
    )
    planconc.claim_gate(
        claims, lambda _c: allow, planconc.claim_row(SID, (), None, "noted", False, 0), 5
    )
    planconc.claim_gate(
        claims, lambda _c: allow, planconc.claim_row(SID, (), None, "expired", False, 0), 5
    )
    rows = {r["desc"]: r for r in planconc.read_claims(claims, time.time())}
    note = claims.with_name(claims.name + planconc.DEPENDS_SUFFIX)
    ok = (
        rows["noted"].get("depends_on_lease") == ["fx-b", "fx-finished"]
        and "depends_on_lease" not in rows["other"]
        and "depends_on_lease" not in rows["expired"]
        and not note.exists()
    )
    print(
        "%-78s %s"
        % (
            "n2 the noted spawn's claim carries depends_on_lease, once",
            "ok" if ok else "*** FAIL *** %r" % rows,
        )
    )
    return 0 if ok else 1


def _outside_defect(src):
    return "\n".join(ln for ln in src.split("\n") if not ln.startswith("DEFECT = "))


def check_defect():
    """The declared DEFECT, planted in process: every refusal case must turn into an admission."""
    hookio = importlib.import_module("rediacc_hooks.hookio")
    good: dict = {"__name__": "good_guard", "__file__": str(GUARD)}
    exec(compile(SOURCE, str(GUARD), "exec"), good)
    old, new = good["DEFECT"]
    if old not in _outside_defect(SOURCE):
        print(
            "*** FAIL *** the declared DEFECT no longer applies outside its declaration: %r" % old
        )
        return 1
    bad: dict = {"__name__": "broken_guard", "__file__": str(GUARD)}
    exec(compile(SOURCE.replace(old, new), str(GUARD), "exec"), bad)
    flipped, refusals = 0, 0
    saved = dict(os.environ)
    try:
        for _name, kw, build, want, _n, _a in CASES:
            if want != 2:
                continue
            refusals += 1
            root = root_of(kw)
            os.environ.clear()
            os.environ.update(env_for(root))
            answers = [
                ns["run"](hookio.Event(json.dumps(build(root)), cwd=str(root)))
                for ns in (good, bad)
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


def check_released_store_missing():
    """A missing record store clears no hold; a present store without the file does (review 75724584.1)."""

    spec = importlib.util.spec_from_file_location(
        "bwb_mod", pathlib.Path(__file__).with_name("block_writer_brief.py")
    )
    if spec is None or spec.loader is None:
        raise ImportError("no loader for block_writer_brief.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    hold_dir = BASE / "w-store-check" / "holds"
    hold_dir.mkdir(parents=True, exist_ok=True)
    (hold_dir / "kept.hold").write_text("{}")
    (hold_dir / "marked.hold").write_text('{"reason": "wait", "state": "released"}')
    (hold_dir / "held.hold").write_text('{"reason": "wait", "state": "held"}')
    (hold_dir / "garbled.hold").write_text("not json")
    gone_missing = mod.hold_released(BASE / "w-store-check" / "nowhere")("any")
    gone_present = mod.hold_released(hold_dir)("released")
    kept = mod.hold_released(hold_dir)("kept")
    marked = mod.hold_released(hold_dir)("marked")
    held = mod.hold_released(hold_dir)("held")
    garbled = mod.hold_released(hold_dir)("garbled")
    works_in_marked = mod._hold(hold_dir, "marked")
    ok = (
        gone_missing is False
        and gone_present is True
        and kept is False
        and marked is True
        and held is False
        and garbled is False
        and works_in_marked is None
    )
    print(
        "%-78s %s"
        % (
            "h1 a missing store clears no hold; a store without the file does",
            "ok"
            if ok
            else "*** FAIL *** %r %r %r %r %r %r %r"
            % (gone_missing, gone_present, kept, marked, held, garbled, works_in_marked),
        )
    )
    return 0 if ok else 1


def main():
    fails = check_cases()
    fails += check_released_store_missing()
    fails += check_land_after_note()
    fails += check_stale_note_overridden()
    fails += check_claim_note()
    fails += check_reseed_untouched()
    fails += check_defect()
    print("%d failure(s)" % fails)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
