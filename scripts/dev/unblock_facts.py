#!/usr/bin/env python3
"""Read-only facts for `/unblock`: what holds the open work back, who placed each hold, and how far the queue moves once it lands.

    python3 scripts/dev/unblock_facts.py [--me <session prefix>]

Each table comes from a source that already exists; nothing is written unless `--record SEEN FIX`, `--mark-fixed SEEN SHA` or `--mark-run` asks for one ledger row:

1. Blind spots not yet covered: the entries of `agent/ledgers/unblock-blindspots.jsonl` with no `fixed_by`, which the command turns into gatherer extensions first.
2. Live targets: the startable boxes per target from the newest writers-now survey's `## Staffing` table (its path is the last row of `agent/ledgers/writers-now-rounds.jsonl`), with the staffing or hold state the hook derives from the worklist (`wl_writersnow.live_targets`); production is not held by default, since ruling ASKED:2026-12-08T05:52Z allows every live target. A line before it names this session's last run from `agent/ledgers/unblock-runs.jsonl`.
3. Holds this session placed: every open `runner-hold:` or `held:` item and every do-not-land lease hold, with its age and whether its release condition is moving. A hold older than STARVING_MIN minutes whose condition is not moving is STARVING; one whose condition already holds is RELEASABLE; a prose hold past its window is EXPIRED (it holds nothing but stays open).
4. Held code clusters by chain root: the survey's "Blocked behind" clusters, each followed through its `BOX:` blockers (then the per-plan `waits on` evidence) to the first box that no other box holds, grouped by that root and its class.
5. Staffed but stuck: `[>]` items whose worker is `land:<lease>` while that lease is deferred in the land queue, with the clusters they name.
5b. Land leases that expired: `[>]` items leased to `land:<lease>` whose `until` has passed, each with the ready `--lease` line that renews it.
6. Proof cycle timings: the `step <name> rc=<n>` lines of the newest saved cycle (the dated `steps-*.log` under `.ci/cache/proof-cycle`, or a land-queue proof-cycle log, whichever is newer; the table names the file it read, with a one-line notice when they carry no wall time) and the last cycles' totals from the box log stamps in that folder, for the proof-speed consultation. The Staff rows table before it quotes the exact `Plan-Box:` line `worklist.py --plan-boxes` prints per held cluster.
7. The worktree, blocker, projection and in-flight tables: worktrees holding unlanded code (`./run.sh worktree leases`) with their land-queue place (`./run.sh worktree land --queue --status`), the blockers grouped, the Promoted projection from `agent/plans/QUEUE.md`, and this session's `[>]` items.

A source that cannot be read prints a line saying so and its table is skipped; the other tables still print. `--holds-json` prints every hold with its item id and exits. Each section prints a `timing <section>: <s>s` line, and the run stays under the command expansion's 120 s limit: the slow listings run on background threads and `worktree leases` is cut off at LEASES_TIMEOUT_S.
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures
import datetime
import importlib
import json
import pathlib
import re
import subprocess
import sys
import time

ROOT = pathlib.Path(__file__).resolve().parents[2]
HOOKS = ROOT / ".claude" / "hooks" / "stop"
TIMEOUT_S = 240
# `/unblock` expands this script's output inside a command expansion that gives up after 120 s (the 2026-12-09 run printed no table at all), so every listing the run waits on is bounded: `worktree leases` (102 s measured with 100+ leases, run beside the other sections) stops here and its table says so instead of taking the whole run with it.
LEASES_TIMEOUT_S = 70
# Parallel `worklist.py --plan-boxes` calls (about 0.6 s each, one per plan of the survey's held clusters).
PLAN_BOX_WORKERS = 8
# A hold older than this whose release condition nothing is moving starves the work behind it.
STARVING_MIN = 60
# A prose hold (no `until:`) counts for this long after its creation, a clause hold for at most a day (wl_writersnow.HOLD_MAX_MIN, HOLD_UNTIL_MAX_MIN).
PROSE_HOLD_MIN = 120
UNTIL_HOLD_MIN = 24 * 60
BLINDSPOTS = ROOT / "agent" / "ledgers" / "unblock-blindspots.jsonl"
ROUNDS = ROOT / "agent" / "ledgers" / "writers-now-rounds.jsonl"
# One row per /unblock run (`--mark-run`); the Stop hook's `starving-hold` check stands down for 20 minutes after this session's newest row.
RUNS = ROOT / "agent" / "ledgers" / "unblock-runs.jsonl"
# The proof cycle's box logs (`<stamp>-<target>-<sig>.log`, stamp = start, mtime = end) in the main checkout and the proof tree, and the land queue's `--then proof-cycle` logs that hold its `step <name> rc=<n>` lines.
PROOF_LOG_REL = pathlib.PurePath(".ci", "cache", "proof-cycle")
# Box logs whose starts lie further apart than this belong to different cycles.
PROOF_GAP_MIN = 30
PROOF_CYCLES_SHOWN = 6
BOX_LOG = re.compile(r"^(\d{8}T\d{6}Z)-([a-z]+)-([0-9a-f]{8})\.log$")
STEP_LINE = re.compile(r"^step (\S+) rc=(-?\d+)(?:\s+(.*))?$")
STEP_WALL = re.compile(r"\bwall=(\d+(?:\.\d+)?)s\b")
# Operator ruling ASKED:2026-12-08T05:52Z: every live target is allowed, production included (no real customers yet).
LIVE_RULING = "ASKED:2026-12-08T05:52Z"
ROOT_ROWS = 25

LEASE_ROW = re.compile(
    r"^\s+(?P<id>(?:[0-9a-f]{8}-\d+|agent-[0-9a-f]+))\s+owner\s+(?P<owner>\S+)\s.*?unlanded:\s+(?P<unlanded>.*)$"
)
UNLANDED_COUNT = re.compile(r"(?:^|,\s*)(?P<repo>\S+)\s+(?P<n>\d+)\s+\(")
BOXES = re.compile(r"boxes:\s+(?P<boxes>.*?)(?:\s+\(trailer\)|$)")
BOX_REF = re.compile(r"(PLAN-[\w.-]+\.md)#([0-9a-f]{8})")
HELD = re.compile(r"held for (?P<why>[^()]*?)(?:\s+\(|$)")
QUEUE_DEFERRED = re.compile(
    r"^\s+(?P<id>(?:[0-9a-f]{8}-\d+|agent-[0-9a-f]+))\s+deferred\s+(?P<why>.*)$"
)
QUEUE_ENTRY = re.compile(
    r"^\s+(?P<entry>\d+)\s+(?P<state>running|pending)\s+(?P<leases>.*?)\s+\((?P<owner>[^)]*)\)(?P<rest>.*)$"
)
PROGRESS_ROW = re.compile(
    r"^\|\s*(?P<n>\d+)\s*\|\s*(?P<plan>PLAN-[\w.-]+\.md)\s*\|\s*(?P<done>\d+)/(?P<total>\d+)\s*\|"
)


def run(cmd: list[str], timeout: float | None = None) -> tuple[int, str]:
    limit = timeout or TIMEOUT_S
    try:
        done = subprocess.run(
            cmd, cwd=ROOT, capture_output=True, text=True, timeout=limit, check=False
        )
    except subprocess.TimeoutExpired:
        return 124, "timed out after %d s" % limit
    except OSError as exc:
        return 127, str(exc)
    return done.returncode, done.stdout + done.stderr


def blocker_of(why: str) -> str:
    """One short category for a deferral reason, so leases group by what holds them."""
    m = re.search(r"open area (\S+)", why)
    if m:
        return "check area " + m.group(1)
    m = re.search(r"depends on lease (\S+)", why)
    if m:
        return "waits for lease " + m.group(1).rstrip(" (`")
    if "needs-hand-resolution" in why:
        return "conflict needs a hand resolution"
    if why.startswith("is held for") or "do not land" in why:
        return "held (do not land)"
    if "uncommitted" in why:
        return "uncommitted work in the checkout"
    return why[:60]


def leases() -> tuple[list[dict], str]:
    rc, out = run(["./run.sh", "worktree", "leases"], LEASES_TIMEOUT_S)
    if rc != 0:
        return [], "worktree leases could not be read (rc %d): %s" % (
            rc,
            cell(out.strip().splitlines()[-1] if out.strip() else "no output", 160),
        )
    return parse_leases(out), ""


def parse_leases(out: str) -> list[dict]:
    """The worktrees of `worktree leases` output that hold unlanded commits."""
    rows = []
    for line in out.splitlines():
        m = LEASE_ROW.match(line)
        if not m:
            continue
        unl = m.group("unlanded")
        if unl.startswith("none"):
            continue
        commits = sum(
            int(c.group("n"))
            for c in UNLANDED_COUNT.finditer(unl.split("held for")[0].split("boxes:")[0])
        )
        b = BOXES.search(line)
        boxes = BOX_REF.findall(b.group("boxes")) if b else []
        h = HELD.search(line)
        full = line.split("held for ", 1)[1].split("  boxes:", 1)[0].strip() if h else ""
        rows.append(
            {
                "id": m.group("id"),
                "owner": m.group("owner"),
                "commits": commits,
                "boxes": boxes,
                "held": h.group("why").strip() if h else "",
                "held_text": full,
            }
        )
    return rows


def queue() -> tuple[dict, str]:
    rc, out = run(["./run.sh", "worktree", "land", "--queue", "--status"])
    if rc != 0:
        return {}, "land queue could not be read (rc %d): %s" % (
            rc,
            cell(out.strip().splitlines()[-1] if out.strip() else "no output", 160),
        )
    return parse_queue(out), ""


def parse_queue(out: str) -> dict:
    """Each lease's queue state from `worktree land --queue --status` output: (label, deferral reason)."""
    state: dict[str, tuple[str, str]] = {}
    summary = ""
    for line in out.splitlines():
        if line.startswith("land queue:"):
            summary = line.strip()
        m = QUEUE_ENTRY.match(line)
        if m:
            label = "%s (entry %s)" % (m.group("state"), m.group("entry"))
            rep = re.search(r"repairs (\S+)", m.group("rest"))
            if rep:
                label += ", repairs " + rep.group(1)
            for lid in m.group("leases").split():
                state[lid] = (label, "")
            continue
        m = QUEUE_DEFERRED.match(line)
        if m and m.group("id") not in state:
            state[m.group("id")] = ("deferred", m.group("why"))
    return {"state": state, "summary": summary}


def short(lease_id: str, me: str) -> str:
    """A lease id without the given session's own prefix, so a row of many leases stays readable."""
    return lease_id[len(me) + 1 :] if me and lease_id.startswith(me + "-") else lease_id


def open_boxes(path: pathlib.Path | None = None) -> tuple[dict[str, set[str]], str]:
    """Each plan's open box signatures from .ci/config/plan-boxes.json, keyed by plan file name. A plan entry with no `open_sigs` key is left out and named in the message (review ccac1bee.2), so its gain is never counted as zero silently."""
    path = path or ROOT / ".ci" / "config" / "plan-boxes.json"
    try:
        plans = json.loads(path.read_text(encoding="utf-8"))["plans"]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        return {}, "plan-boxes.json could not be read (%s): the projection counts no box" % exc
    out: dict[str, set[str]] = {}
    missing: list[str] = []
    for k, v in plans.items():
        name = pathlib.PurePath(k).name
        if not isinstance(v, dict) or "open_sigs" not in v:
            missing.append(name)
            continue
        out[name] = set(v.get("open_sigs") or ())
    err = ""
    if missing:
        err = "plan-boxes.json names no open_sigs for %d plan(s), their gain is not counted: %s" % (
            len(missing),
            " ".join(sorted(missing)),
        )
    return out, err


def project(lrows: list[dict], state: dict, open_sigs: dict[str, set[str]]) -> tuple[dict, dict]:
    """The still-open boxes each plan would gain: (from worktrees already in the queue, from every unlanded worktree not held do-not-land)."""
    queued: dict[str, set[str]] = collections.defaultdict(set)
    served: dict[str, set[str]] = collections.defaultdict(set)
    for r in lrows:
        if r["held"]:
            continue
        in_queue = state.get(r["id"], ("", ""))[0].startswith(("pending", "running"))
        for plan, sig in r["boxes"]:
            if sig not in open_sigs.get(plan, set()):
                continue
            served[plan].add(sig)
            if in_queue:
                queued[plan].add(sig)
    return queued, served


def progress() -> tuple[list[dict], str]:
    path = ROOT / "agent" / "plans" / "QUEUE.md"
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        return [], "QUEUE.md could not be read: %s" % exc
    block = text.split("<!-- queue:progress:begin -->", 1)[-1].split(
        "<!-- queue:progress:end -->", 1
    )[0]
    rows = [m.groupdict() for m in map(PROGRESS_ROW.match, block.splitlines()) if m]
    return rows, ""


def tasks(me: str) -> tuple[list[dict], str]:
    path = ROOT / "agent" / "worklist" / ("%s.jsonl" % me)
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError as exc:
        return [], "worklist %s could not be read: %s" % (path.name, exc)
    text: dict[str, str] = {}
    lease: dict[str, dict] = {}
    closed: set[str] = set()
    for raw in lines:
        try:
            e = json.loads(raw)
        except ValueError:
            continue
        i = e.get("id")
        if not i:
            continue
        ev = e.get("ev")
        if ev == "add":
            text[i] = e.get("t", "")
        elif ev == "lease":
            if e.get("worker") in (None, "", "release"):
                lease.pop(i, None)
            else:
                lease[i] = e
        elif ev in ("tick", "migrate", "close", "done", "remove"):
            closed.add(i)
    now = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%MZ")
    rows = []
    for i, e in lease.items():
        if i in closed or i not in text:
            continue
        rows.append(
            {
                "id": i,
                "text": re.sub(r"^\(\w+\)\s*(\(\w+\)\s*)?", "", text[i]),
                "worker": e.get("worker", ""),
                "note": e.get("note", ""),
                "expired": e.get("until", "") < now,
            }
        )
    return rows, ""


# ---- the blind-spot tables of /unblock ------------------------------------------------

PLAN_HEAD = re.compile(r"^###\s+(PLAN-[\w.-]+\.md)\s*$")
BOX_ROW = re.compile(
    r"^\|\s*([0-9a-f]{8})\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*$"
)
GROUP_CLS = re.compile(r"^([A-Z][A-Z-]*)(?:\s*\(([A-Z][A-Z-]*))?")
CLUSTER_ROW = re.compile(r"^\|\s*(CL-[A-Za-z0-9_.-]+)\s*\|\s*(.*?)\s*\|\s*(.*?)\s*\|\s*$")
CLUSTER_BOX = re.compile(r"(?:(PLAN-[\w.-]+\.md)\s+)?(\S+)\s+`([0-9a-f]{8})`")
BOX_BLOCKER = re.compile(
    r"BOX:(?:[^\s#]*/)?(PLAN-[\w.-]+\.md)#([0-9a-f]{8})\s*\(([^,()]*),\s*([^()]*)\)"
)
WAITS_ON = re.compile(r"waits on (.*)$")
WAIT_REF = re.compile(r"(?:(PLAN-[\w.-]+\.md)#)?([^\s,()]+)\s*\(([^()]*)\)")
H2 = re.compile(r"^##\s")
HOLD_ANY = re.compile(
    r"(?<![\w-])runner-hold:(\S+)(?:\s+until:(\S+))?\s+--\s+(\S[^\n]*?)(?=\s+runner(?:-hold)?:|$)",
    re.MULTILINE,
)
HELD_NOTE = re.compile(r"(?<![\w-])held:\s")
LEASE_IN_TEXT = re.compile(r"\blease\s+((?:[0-9a-f]{8}-\d+)|agent-[0-9a-f]+)")
CLUSTER_ID = re.compile(r"(?<![\w-])(?:CL|READY)-[A-Za-z0-9_.-]*[A-Za-z0-9]")
OPEN_STATES = (" ", "?", ">")
CLOSED_STATES = ("x", "-", "~")
ROOT_KIND = {
    "LIVE-BENCH": "live target bench",
    "LIVE-HOSTINGER": "live target hostinger",
    "LIVE-VM": "live target vm",
    "LIVE-PROD": "live target prod",
    "CODE-LEAD": "lead box",
    "IN-LEASE": "landing",
    "LANDED-UNTICKED": "landing",
    "PRESENT": "lead tick",
    "CODE-START": "startable code box",
    "OPERATOR": "operator decision",
    "GITHUB": "GitHub run",
    "TIME": "time window",
    "HELD": "held item",
    "open": "open box outside the round",
}


def label_of(box_cell: str) -> str:
    """The box id a survey row's box cell starts with (`**B1** [writer] ...` -> `B1`), or `box` when it names none."""
    first = box_cell.replace("*", "").split()
    if not first:
        return "box"
    lab = first[0].rstrip(":")
    return "box" if lab.startswith("[") else lab


def h2_body(text: str, head: str) -> str:
    """The body of the level-2 section whose heading starts with `head`, up to the next level-2 heading; "" when absent."""
    out, on = [], False
    for line in text.splitlines():
        if H2.match(line):
            if on:
                break
            on = line[3:].strip().startswith(head)
            continue
        if on:
            out.append(line)
    return "\n".join(out)


def parse_survey_boxes(text: str) -> dict[tuple[str, str], dict]:
    """{(plan, sig): {label, cls, evidence}} of the survey's section 1 plan tables; `cls` is the class in parentheses (`CODE (HELD)` -> HELD) or the group itself (`LIVE-BENCH`)."""
    out: dict[tuple[str, str], dict] = {}
    plan = ""
    for line in h2_body(text, "1.").splitlines():
        m = PLAN_HEAD.match(line)
        if m:
            plan = m.group(1)
            continue
        r = BOX_ROW.match(line)
        if not r or not plan:
            continue
        sig, box, group, _needs, evidence = r.groups()
        g = GROUP_CLS.match(group)
        if not g:
            continue
        out.setdefault(
            (plan, sig),
            {"label": label_of(box), "cls": g.group(2) or g.group(1), "evidence": evidence},
        )
    return out


def parse_held_clusters(text: str) -> list[dict]:
    """The clusters of the survey's "Blocked behind" table: {id, boxes [(plan, sig, label)], blockers [(plan, sig, label, cls)]}."""
    body = h2_body(text, "CODE boxes clustered")
    out, on = [], False
    for line in body.splitlines():
        if line.startswith("### "):
            on = "blocked behind" in line.lower()
            continue
        m = CLUSTER_ROW.match(line) if on else None
        if not m:
            continue
        cid, boxes_cell, blocker_cell = m.groups()
        boxes, plan = [], ""
        for b in CLUSTER_BOX.finditer(boxes_cell):
            plan = b.group(1) or plan
            boxes.append((plan, b.group(3), b.group(2)))
        blockers = [
            (b.group(1), b.group(2), b.group(3).strip(), b.group(4).strip())
            for b in BOX_BLOCKER.finditer(blocker_cell)
        ]
        out.append({"id": cid, "boxes": boxes, "blockers": blockers})
    return out


def _evidence_blockers(plan: str, evidence: str, labels: dict) -> list[tuple[str, str, str, str]]:
    """The `waits on X (CLS), PLAN-y.md#Z (CLS)` refs of a held box's evidence, each resolved by label within its plan."""
    m = WAITS_ON.search(evidence or "")
    if not m:
        return []
    out = []
    for ref in WAIT_REF.finditer(m.group(1)):
        p = ref.group(1) or plan
        lab, cls = ref.group(2), ref.group(3).strip()
        sig = labels.get((p, lab), "")
        out.append((p, sig, lab, cls))
    return out


def chain_roots(text: str) -> list[dict]:
    """The held clusters grouped by the root of their box chain: each cluster's blockers are followed (its own cluster row first, else the box's `waits on` evidence) through every HELD box to the first box no other box holds. One row per root: {plan, sig, label, kind, clusters [ids], boxes}, the most boxes first. A cluster with two roots counts under each; a chain that loops back roots at `cycle`."""
    boxes = parse_survey_boxes(text)
    clusters = parse_held_clusters(text)
    labels = {(p, v["label"]): sig for (p, sig), v in boxes.items()}
    by_box: dict[tuple[str, str], list] = {}
    for c in clusters:
        for p, sig, _lab in c["boxes"]:
            by_box.setdefault((p, sig), c["blockers"])

    def roots_of(ref: tuple[str, str, str, str], seen: frozenset) -> set[tuple]:
        plan, sig, lab, cls = ref
        info = boxes.get((plan, sig))
        cls = (info or {}).get("cls") or cls or "open"
        lab = (info or {}).get("label") or lab
        if (plan, sig) in seen:
            return {(plan, sig, lab, "cycle")}
        if cls != "HELD":
            return {(plan, sig, lab, ROOT_KIND.get(cls, cls.lower()))}
        nxt = by_box.get((plan, sig)) or _evidence_blockers(
            plan, (info or {}).get("evidence", ""), labels
        )
        if not nxt:
            why = (info or {}).get("evidence", "")
            kind = "held item"
            if "needs" in why.split(":", 1)[0] or why.startswith("7-held-needs"):
                kind = "held need"
            return {(plan, sig, lab, kind)}
        got: set[tuple] = set()
        for b in nxt:
            got |= roots_of(b, seen | {(plan, sig)})
        return got

    agg: dict[tuple, dict] = {}
    for c in clusters:
        own = frozenset((p, s) for p, s, _l in c["boxes"])
        found: set[tuple] = set()
        for b in c["blockers"]:
            found |= roots_of(b, own)
        for plan, sig, lab, kind in found:
            row = agg.setdefault(
                (plan, sig, kind),
                {"plan": plan, "sig": sig, "label": lab, "kind": kind, "clusters": [], "boxes": 0},
            )
            row["clusters"].append(c["id"])
            row["boxes"] += len(c["boxes"])
    return sorted(agg.values(), key=lambda r: (-r["boxes"], r["plan"], r["sig"]))


# What a hook module raises when its own state does not read: the gatherer prints the error line and skips that table.
HOOK_ERRORS = (ImportError, OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError)


def _hook(name: str):
    """One hook module from this checkout's .claude/hooks/stop, found by putting that directory on the path (the modules import each other by bare name)."""
    if str(HOOKS) not in sys.path:
        sys.path.insert(0, str(HOOKS))
    return importlib.import_module(name)


def _hooks():
    """The hook modules the live readers share: wl_core, wl_store, wl_writersnow."""
    return _hook("wl_core"), _hook("wl_store"), _hook("wl_writersnow")


def _parse_until(spec: str) -> list[tuple[str, str]]:
    _c, _s, w = _hooks()
    return w.parse_until(spec)


def _stamp_min(stamp: str, now: datetime.datetime) -> float | None:
    try:
        t = datetime.datetime.fromisoformat(str(stamp))
    except ValueError:
        return None
    if t.tzinfo is None:
        t = t.replace(tzinfo=datetime.UTC)
    return (now - t).total_seconds() / 60.0


def worker_live(rec: dict, now: datetime.datetime) -> bool:
    """A `[>]` item whose worker is an agent (not `land:<lease>`) and whose lease has not expired."""
    w = str(rec.get("worker") or "")
    if rec.get("state") != ">" or not w or w.startswith("land:"):
        return False
    until = str(rec.get("until") or "")
    return not until or until >= now.strftime("%Y-%m-%dT%H:%MZ")


def _queued(state: dict, lease: str) -> bool:
    return state.get(lease, ("", ""))[0].startswith(("pending", "running"))


def clause_moving(kind: str, ref: str, items: dict, qstate: dict, me: str, now) -> tuple[bool, str]:
    """(moving, why) of one unmet release clause: an item moves while it has a live worker, or a `land:<lease>` worker whose lease waits in the queue; a lease moves while it waits in the queue; a box moves while a live item names its sig; a commit has nothing tracking it."""
    if kind == "item":
        rec = items.get(ref) or next((r for i, r in items.items() if i.startswith(ref)), None)
        if rec is None:
            return False, "item #%s not found" % ref
        if worker_live(rec, now):
            return True, "#%s has worker %s" % (rec["id"], str(rec.get("worker"))[:12])
        w = str(rec.get("worker") or "")
        if rec.get("state") == ">" and w.startswith("land:") and _queued(qstate, w[5:]):
            return True, "#%s lands with %s" % (rec["id"], w[5:])
        return False, "#%s has no live worker" % rec["id"]
    if kind == "lease":
        lid = ref if "-" in ref else "%s-%s" % (me, ref)
        st = qstate.get(lid, ("not queued", ""))[0]
        return _queued(qstate, lid), "lease %s %s" % (lid, st)
    if kind == "box":
        sig = ref.rpartition("#")[2]
        for r in items.values():
            if worker_live(r, now) and sig in str(r.get("text") or ""):
                return True, "box %s worked by #%s" % (sig, r["id"])
        return False, "box %s has no live worker" % sig
    return False, "%s:%s is tracked by nothing" % (kind, ref)


def hold_rows(items, me: str, now, qstate: dict, resolve) -> list[dict]:
    """One row per open hold item of `me`: every `runner-hold:<target>` token (any target, a typo'd one included) and every `held:` note. Fields: id, target, age (minutes since creation), condition, met (True/False/None from `resolve`), moving, why, flag (RELEASABLE, EXPIRED, STARVING or "")."""
    by_id = {str(r.get("id")): r for r in items or ()}
    out = []
    for rec in items or ():
        if str(rec.get("owner") or "")[:8] != me[:8] or rec.get("state") not in OPEN_STATES:
            continue
        text = str(rec.get("basetext") or rec.get("text") or "")
        age = _stamp_min(rec.get("first") or rec.get("upd") or "", now)
        tokens = HOLD_ANY.findall(text)
        if not tokens and HELD_NOTE.search(text):
            leases_named = sorted(set(LEASE_IN_TEXT.findall(text)))
            tokens = [("note", ",".join("lease:%s" % x for x in leases_named), text)]
        for target, spec, reason in tokens:
            clauses = _parse_until(spec) if spec else []
            if clauses:
                waits = []
                for kind, ref in clauses:
                    # hold_resolver catches its own readers' errors and answers (None, why).
                    got = resolve(kind, ref)
                    v = got[0] if isinstance(got, tuple) else got
                    if v is not True:
                        waits.append((kind, ref))
                met = not waits
                moves = [clause_moving(k, r, by_id, qstate, me, now) for k, r in waits]
                moving = bool(moves) and all(m for m, _w in moves)
                why = "; ".join(w for _m, w in moves) or "every clause holds"
                cond = "until " + spec
                limit = UNTIL_HOLD_MIN
            else:
                met, moving, why, cond, limit = (
                    False,
                    False,
                    "no release condition",
                    "prose",
                    PROSE_HOLD_MIN,
                )
            flag = ""
            if met:
                flag = "RELEASABLE"
            elif age is not None and age >= limit:
                flag = "EXPIRED"
            elif age is not None and age > STARVING_MIN and not moving:
                flag = "STARVING"
            out.append(
                {
                    "id": str(rec.get("id")),
                    "target": target,
                    "age": age,
                    "condition": cond,
                    "met": met,
                    "moving": moving,
                    "why": why,
                    "reason": reason,
                    "flag": flag,
                }
            )
    order = {"STARVING": 0, "RELEASABLE": 1, "": 2, "EXPIRED": 3}
    return sorted(out, key=lambda r: (order[r["flag"]], -(r["age"] or 0)))


def lease_hold_rows(lrows: list[dict], items, now) -> list[dict]:
    """The do-not-land lease holds of `worktree leases` (`held for #<id>: <reason> (<until>)`), aged from the holding item's creation."""
    by_id = {str(r.get("id")): r for r in items or ()}
    out = []
    for r in lrows:
        if not r["held"]:
            continue
        text = r.get("held_text") or r["held"]
        m = re.match(r"#([0-9a-f]+):\s*(.*)", text)
        iid, why = (m.group(1), m.group(2)) if m else ("", text)
        rec = by_id.get(iid) or {}
        age = _stamp_min(rec.get("first") or "", now) if rec else None
        out.append({"lease": r["id"], "id": iid, "age": age, "why": why})
    return out


def stuck_rows(items, me: str, qstate: dict, running=None) -> list[dict]:
    """`[>]` items of `me` whose worker is `land:<lease>` while that lease is deferred in the land queue: the work counts as staffed, yet nothing moves it.

    A lease in `running` (the leases a live landing covers, `land_phase.running_leases`) is not stuck: a hand-run batch lists it and may land it, whatever an older queue entry says (the same reading as the Stop hook's starving-hold check, worklist #ce1c3987).
    """
    running = running or {}
    out = []
    for rec in items or ():
        if str(rec.get("owner") or "")[:8] != me[:8] or rec.get("state") != ">":
            continue
        w = str(rec.get("worker") or "")
        if not w.startswith("land:"):
            continue
        lid = w[5:]
        st, why = qstate.get(lid, ("not queued", ""))
        if st != "deferred" or lid in running:
            continue
        text = str(rec.get("basetext") or rec.get("text") or "")
        out.append(
            {
                "id": str(rec.get("id")),
                "lease": lid,
                "clusters": sorted(set(CLUSTER_ID.findall(text))),
                "blocker": blocker_of(why),
                "text": re.sub(r"^\(\w+\)\s*", "", text),
            }
        )
    return sorted(out, key=lambda r: (r["lease"], r["id"]))


def expired_land_rows(items, me: str, now) -> list[dict]:
    """`[>]` items of `me` leased to `land:<lease>` whose lease `until` has passed: the hook reads them as unstaffed again, and each row carries the ready `--lease` line that renews it (`ready`)."""
    stamp = now.strftime("%Y-%m-%dT%H:%MZ")
    out = []
    for rec in items or ():
        if str(rec.get("owner") or "")[:8] != me[:8] or rec.get("state") != ">":
            continue
        w = str(rec.get("worker") or "")
        until = str(rec.get("until") or "")
        if not w.startswith("land:") or not until or until >= stamp:
            continue
        i = str(rec.get("id"))
        text = str(rec.get("basetext") or rec.get("text") or "")
        out.append(
            {
                "id": i,
                "lease": w[5:],
                "until": until,
                "text": re.sub(r"^\(\w+\)\s*", "", text),
                "ready": "python3 .claude/hooks/stop/worklist.py --lease %s %s +60 worker:%s"
                % (me[:8], i, w),
            }
        )
    return sorted(out, key=lambda r: (r["lease"], r["id"]))


def open_blindspots(path: pathlib.Path | None = None) -> tuple[list[dict], str]:
    """The blind-spot ledger's open entries, oldest first. Rows fold by their `seen` text, the later row winning, so a `--mark-fixed` row closes the entry it names; an entry is open while its latest row carries no `fixed_by`. A missing ledger is no error (the first run creates it); an unparseable line is skipped."""
    path = path or BLINDSPOTS
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except FileNotFoundError:
        return [], ""
    except OSError as exc:
        return [], "the blind-spot ledger could not be read: %s" % exc
    latest: dict[str, dict] = {}
    for raw in lines:
        try:
            e = json.loads(raw)
        except ValueError:
            continue
        if isinstance(e, dict) and e.get("seen"):
            latest.pop(str(e["seen"]), None)
            latest[str(e["seen"])] = e
    return [e for e in latest.values() if not e.get("fixed_by")], ""


def append_blindspot(row: dict, path: pathlib.Path | None = None) -> None:
    """Append one row to the blind-spot ledger (the only write this script makes, and only when asked with --record or --mark-fixed)."""
    path = path or BLINDSPOTS
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, sort_keys=True) + "\n")


def mark_fixed(seen: str, sha: str, path: pathlib.Path | None = None) -> str:
    """Close the open entry whose `seen` text is `seen` (or starts with it, when only one does) with `fixed_by: sha`; "" on success, else why not."""
    rows, err = open_blindspots(path)
    if err:
        return err
    hits = [r for r in rows if r["seen"] == seen] or [
        r for r in rows if str(r["seen"]).startswith(seen)
    ]
    if len(hits) != 1:
        return "%s open blind spot matches %r" % ("no" if not hits else "more than one", seen)
    row = dict(hits[0])
    row["fixed_by"] = sha
    row["fixed_at"] = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%MZ")
    append_blindspot(row, path)
    return ""


def last_run(me: str, path: pathlib.Path | None = None) -> dict | None:
    """This session's newest row of the /unblock run ledger (a row's `me` and `me` match on their common 8-character prefix), or None when it has none."""
    path = path or RUNS
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except OSError:
        return None
    found = None
    for raw in lines:
        try:
            e = json.loads(raw)
        except ValueError:
            continue
        if isinstance(e, dict) and str(e.get("me") or "")[:8] == me[:8] and e.get("at"):
            found = e
    return found


def mark_run(me: str, path: pathlib.Path | None = None) -> dict:
    """Append this run's marker `{"at": <UTC second>, "me": <me>}` to the run ledger and return it."""
    path = path or RUNS
    row = {"at": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"), "me": me}
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(row, sort_keys=True) + "\n")
    return row


def apply_live_ruling(rows: list[dict]) -> list[dict]:
    """The live-target rows with production's held-by-default lifted: under ruling LIVE_RULING every target is allowed, so a prod row held only by the hook's default (no hold item) reads `unstaffed`. A real hold item and a staffed target are left as they are."""
    out = []
    for row in rows:
        r = dict(row)
        if (
            r["target"] == "prod"
            and r["state"] == "held"
            and str(r["note"]).startswith("held by default")
        ):
            r["state"] = "unstaffed"
            r["note"] = "allowed by ruling %s; no runner:prod item staffs it yet" % LIVE_RULING
        out.append(r)
    return out


def proof_cycles(dirs) -> list[dict]:
    """The proof cycles the box logs show, newest first: box logs sorted by start and split where two starts lie more than PROOF_GAP_MIN minutes apart. Each cycle: start, end (epoch seconds), wall (end minus start), boxes, targets {target: count}, slowest [(target, sig, seconds)] (top three)."""
    rows = []
    for d in dirs:
        try:
            names = sorted(p for p in pathlib.Path(d).iterdir() if BOX_LOG.match(p.name))
        except OSError:
            continue
        for p in names:
            stamp, target, sig = BOX_LOG.match(p.name).groups()
            start = (
                datetime.datetime.strptime(stamp, "%Y%m%dT%H%M%SZ")
                .replace(tzinfo=datetime.UTC)
                .timestamp()
            )
            try:
                end = max(p.stat().st_mtime, start)
            except OSError:
                continue
            rows.append((start, end, target, sig))
    rows.sort()
    cycles: list[list] = []
    for r in rows:
        if cycles and r[0] - cycles[-1][-1][0] <= PROOF_GAP_MIN * 60:
            cycles[-1].append(r)
        else:
            cycles.append([r])
    out = []
    for c in cycles:
        start, end = c[0][0], max(r[1] for r in c)
        targets: dict[str, int] = collections.Counter(r[2] for r in c)
        slow = sorted(((r[2], r[3], int(r[1] - r[0])) for r in c), key=lambda x: -x[2])[:3]
        out.append(
            {
                "start": start,
                "end": end,
                "wall": int(end - start),
                "boxes": len(c),
                "targets": dict(targets),
                "slowest": slow,
            }
        )
    return out[::-1]


def parse_step_lines(text: str) -> list[dict]:
    """The `step <name> rc=<n> [detail]` lines of a proof-cycle run, each with its wall seconds when the detail carries `wall=<n>s`, else None."""
    out = []
    for line in text.splitlines():
        m = STEP_LINE.match(line.strip())
        if not m:
            continue
        detail = m.group(3) or ""
        w = STEP_WALL.search(detail)
        out.append(
            {
                "name": m.group(1),
                "rc": int(m.group(2)),
                "detail": detail,
                "wall": int(float(w.group(1))) if w else None,
            }
        )
    return out


def step_time_notice(steps: list[dict]) -> str:
    """The one-line notice when no step line carries a wall time; "" when one does."""
    if any(s["wall"] is not None for s in steps):
        return ""
    return "per-step wall times are not recorded: the step lines carry rc and detail only; the cycle totals below come from the box log stamps"


def main_checkout() -> pathlib.Path:
    """The main checkout this tree belongs to (the parent of the git common dir), so a run from a lease reads the main checkout's land queue and proof logs; ROOT when git does not answer."""
    rc, out = run(["git", "rev-parse", "--path-format=absolute", "--git-common-dir"])
    path = pathlib.Path(out.strip().splitlines()[0]) if rc == 0 and out.strip() else None
    return path.parent if path and path.name == ".git" else ROOT


def proof_log_dirs(main: pathlib.Path) -> tuple[pathlib.Path, pathlib.Path]:
    """The box-log folders of the main checkout and of its proof tree (`<checkout>-proof`)."""
    return main / PROOF_LOG_REL, main.parent / (main.name + "-proof") / PROOF_LOG_REL


def newest_step_log(main: pathlib.Path | None = None) -> tuple[str, str]:
    """(path, text) of the newest file that holds `step <name> rc=<n>` lines; ("", "") when none does. The candidates are the dated `steps-<UTC stamp>.log` files `proof_cycle` writes under the proof-cycle cache folder of the main checkout and of its proof tree, and the land queue's `--then proof-cycle` logs, newest modification first, so a cycle run by hand is read as well as one the queue ran."""
    base = main or ROOT
    folders = [*proof_log_dirs(base), base / ".git" / "rediacc-land-queue"]
    found: list[tuple[float, pathlib.Path]] = []
    for folder in folders:
        for pattern in ("steps-*.log", "*.then.log"):
            try:
                found += [(p.stat().st_mtime, p) for p in folder.glob(pattern)]
            except OSError:
                continue
    for _mtime, p in sorted(found, key=lambda x: x[0], reverse=True):
        try:
            text = p.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        if STEP_LINE.search(text) or "\nstep " in text:
            return str(p), text
    return "", ""


def latest_survey() -> tuple[str, str]:
    """(path, text) of the newest writers-now survey, named by the last row of the rounds ledger; ("", error) when it does not read."""
    try:
        last = ROUNDS.read_text(encoding="utf-8").strip().splitlines()[-1]
        path = json.loads(last)["survey"]
        return path, pathlib.Path(path).read_text(encoding="utf-8")
    except (OSError, ValueError, KeyError, IndexError, TypeError) as exc:
        return "", "the newest writers-now survey could not be read (%s): run /writers-now" % exc


def load_items() -> tuple[list[dict], str]:
    try:
        c, st, _w = _hooks()
        return list(st.load(c.worklist_for(ROOT), sync=False).items), ""
    except HOOK_ERRORS as exc:  # the store is another component's; say why it did not read
        return [], "the worklist store could not be read (%s: %s)" % (type(exc).__name__, exc)


def fmt_age(age: float | None) -> str:
    if age is None:
        return "?"
    return "%dm" % age if age < 120 else "%.1fh" % (age / 60.0)


def cell(s: str, n: int) -> str:
    s = " ".join(str(s).split()).replace("|", "/")
    return s if len(s) <= n else s[: n - 1] + "…"


def print_worktree_tables(me: str = "", got: tuple | None = None) -> None:
    """The four tables of the former `/brief-tasks`: worktrees, what holds them, the projection, and the tasks in flight. `got` is (lrows, lerr, q, qerr) when the caller already read the listings."""
    lrows, lerr, q, qerr = got if got is not None else (*leases(), *queue())
    prog, perr = progress()
    state = q.get("state", {}) if q else {}

    print("## Worktrees holding unlanded code")
    if lerr:
        print(lerr)
    else:
        print("| Worktree | Commits | Plan boxes served | Queue state | Why it has not landed |")
        print("|---|---|---|---|---|")
        for r in sorted(
            lrows,
            key=lambda r: (
                blocker_of(state.get(r["id"], ("", ""))[1]) if r["id"] in state else "~",
                r["id"],
            ),
        ):
            st, why = state.get(r["id"], ("not queued", ""))
            if r["held"] and not why:
                why = "held: " + r["held"]
            boxes = (
                ", ".join(
                    "%s#%s" % (p.replace("PLAN-", "").replace(".md", ""), s) for p, s in r["boxes"]
                )
                or "none"
            )
            print(
                "| %s | %d | %s | %s | %s |"
                % (
                    r["id"],
                    r["commits"],
                    cell(boxes, 50),
                    cell(st, 60),
                    cell(why, 90)
                    or ("waiting its turn" if st.startswith(("pending", "running")) else ""),
                )
            )
        print()
        print(
            "%d worktrees hold unlanded code. %s"
            % (len(lrows), q.get("summary", "") if q else qerr)
        )
    print()

    print("## What holds them")
    if not lerr:
        groups: dict[str, list[str]] = collections.defaultdict(list)
        for r in lrows:
            st, why = state.get(r["id"], ("not queued", ""))
            if st.startswith(("pending", "running")):
                key = "in the landing queue, " + st.split(" (")[0]
            elif st == "deferred":
                key = blocker_of(why)
            elif r["held"]:
                key = "held (do not land)"
            else:
                key = "not in the landing queue"
            groups[key].append(r["id"])
        print("| Blocker | Worktrees | Which |")
        print("|---|---|---|")
        for key, ids in sorted(groups.items(), key=lambda kv: -len(kv[1])):
            print(
                "| %s | %d | %s |"
                % (
                    cell(key, 60),
                    len(ids),
                    cell(" ".join(short(i, me) for i in sorted(ids)), 80),
                )
            )
    print()

    print("## Projection: Promoted plans after landing")
    if perr:
        print(perr)
    elif not prog:
        print("no queue:progress rows in agent/plans/QUEUE.md")
    else:
        open_sigs, oerr = open_boxes()
        if oerr:
            print(oerr)
        queued, served = project(lrows, state, open_sigs)
        done_now = sum(int(r["done"]) for r in prog)
        total = sum(int(r["total"]) for r in prog)
        print(
            "| Plan | Done now | After the queue lands | After every unlanded worktree lands (do-not-land holds excluded) | Open then | Open boxes named |"
        )
        print("|---|---|---|---|---|---|")
        gain_q = gain_a = 0
        fin_now = fin_q = fin_a = 0
        for r in prog:
            d, t = int(r["done"]), int(r["total"])
            gq = min(len(queued.get(r["plan"], ())), t - d)
            ga = min(len(served.get(r["plan"], ())), t - d)
            gain_q += gq
            gain_a += ga
            fin_now += d == t
            fin_q += d + gq == t
            fin_a += d + ga == t
            if ga:
                print(
                    "| %s | %d/%d | %d/%d | %d/%d | %d | %s |"
                    % (
                        r["plan"],
                        d,
                        t,
                        d + gq,
                        t,
                        d + ga,
                        t,
                        t - d - ga,
                        cell(" ".join(sorted(served[r["plan"]])), 50),
                    )
                )
        print()

        def pct(n: int) -> int:
            return 100 * n // max(total, 1)

        print("| Promoted | Plans done | Boxes done |")
        print("|---|---|---|")
        print(
            "| Now | %d of %d | %d of %d (%d%%) |"
            % (fin_now, len(prog), done_now, total, pct(done_now))
        )
        print(
            "| After the queue lands | %d of %d | %d of %d (%d%%) |"
            % (fin_q, len(prog), done_now + gain_q, total, pct(done_now + gain_q))
        )
        print(
            "| After every unlanded worktree lands (do-not-land holds excluded) | %d of %d | %d of %d (%d%%) |"
            % (fin_a, len(prog), done_now + gain_a, total, pct(done_now + gain_a))
        )
        print(
            "Projection counts each box a queued worktree names in a Plan-Box trailer as ticked once it lands; a box judged partial after landing stays open."
        )
    print()

    if me:
        print("## Tasks in flight for %s" % me)
        trows, terr = tasks(me)
        if terr:
            print(terr)
        else:
            live = [t for t in trows if not t["worker"].startswith("land:")]
            landing = [t for t in trows if t["worker"].startswith("land:")]
            print("| Item | What | Worker | State |")
            print("|---|---|---|---|")
            for t in live:
                print(
                    "| %s | %s | agent %s | %s |"
                    % (
                        t["id"],
                        cell(t["text"], 70),
                        t["worker"][:12],
                        "lease expired" if t["expired"] else "running",
                    )
                )
            print()
            print(
                "%d items with a live worker, %d waiting on a worktree to land."
                % (len(live), len(landing))
            )


def print_blindspots() -> None:
    print("## Blind spots not yet covered (agent/ledgers/unblock-blindspots.jsonl)")
    rows, err = open_blindspots()
    if err:
        print(err)
    elif not rows:
        print(
            "none open: every recorded blind spot names its fixed_by commit, or none is recorded yet."
        )
    else:
        print("| At | Seen | Fix |")
        print("|---|---|---|")
        for r in rows:
            print(
                "| %s | %s | %s |"
                % (cell(r.get("at", ""), 20), cell(r["seen"], 90), cell(r.get("fix", ""), 90))
            )
        print()
        print(
            "%d open blind spot(s): extend this gatherer for each in a lease writer, then record fixed_by."
            % len(rows)
        )
    print()


def print_away() -> None:
    try:
        flag = _hook("wl_away").read()
    except HOOK_ERRORS as exc:  # the flag is another component's; say why it did not read
        print("Away mode: the flag could not be read (%s)." % exc)
        return
    if flag:
        print(
            "Away mode: ON since %s (%s): park each operator decision as a [?] with DEFAULT; the pre-ask guard refuses AskUserQuestion."
            % (flag.get("since", "?"), cell(flag.get("note", "") or "no note", 60))
        )
    else:
        print("Away mode: off: ask the operator with AskUserQuestion.")
    print()


def print_live_targets(me: str, survey_path: str, text: str, items, now) -> None:
    print("## Live targets")
    if not survey_path:
        print(text)
        print()
        return
    try:
        _c, _s, w = _hooks()
        rows = apply_live_ruling(
            w.live_targets(text, set(), items, me, now, resolve=w.hold_resolver(ROOT, items, me))
        )
    except HOOK_ERRORS as exc:  # the staffing reader is the hook's; say why it did not read
        print("the staffing state could not be derived (%s: %s)" % (type(exc).__name__, exc))
        print()
        return
    print("| Target | Startable boxes | State | Item or reason |")
    print("|---|---|---|---|")
    for r in rows:
        print(
            "| %s | %d | %s | %s |"
            % (r["target"], r["startable"], r["state"], cell(r["note"], 110))
        )
    print()
    print(
        "%d startable live boxes across %d targets, %d of them on held or unstaffed targets. Survey: %s"
        % (
            sum(r["startable"] for r in rows),
            len(rows),
            sum(r["startable"] for r in rows if r["state"] != "staffed"),
            survey_path,
        )
    )
    print()


def holds_json(rows: list[dict]) -> str:
    """Every hold row (EXPIRED included) as a JSON list of `{id, flag, condition, target, age_min}`, so a step that acts on many holds reads the item ids without patching `hold_rows`."""
    return json.dumps(
        [
            {
                "id": r["id"],
                "flag": r["flag"] or "-",
                "condition": r["condition"],
                "target": r["target"],
                "age_min": None if r["age"] is None else round(r["age"], 1),
            }
            for r in rows
        ],
        indent=1,
    )


def print_holds(me: str, items, now, state: dict, lrows: list[dict]) -> None:
    print("## Holds this session placed")
    try:
        _c, _s, w = _hooks()
        resolve = w.hold_resolver(ROOT, items, me)
    except HOOK_ERRORS as exc:  # the clause reader is the hook's; say why it did not read
        print("the hold clause reader could not load (%s: %s)" % (type(exc).__name__, exc))
        print()
        return
    rows = hold_rows(items, me, now, state, resolve)
    live = [r for r in rows if r["flag"] != "EXPIRED"]
    expired = [r for r in rows if r["flag"] == "EXPIRED"]
    print("| Flag | Item | Target | Age | Condition | Moving | Why | Reason |")
    print("|---|---|---|---|---|---|---|---|")
    for r in live:
        print(
            "| %s | %s | %s | %s | %s | %s | %s | %s |"
            % (
                r["flag"] or "-",
                r["id"],
                cell(r["target"], 30),
                fmt_age(r["age"]),
                cell(r["condition"], 40),
                "yes" if r["moving"] else "no",
                cell(r["why"], 60),
                cell(r["reason"], 70),
            )
        )
    print()
    print(
        "%d STARVING (older than %d minutes, release condition not moving), %d RELEASABLE (condition met, item still open), %d EXPIRED (past the window, hold nothing, still open: %s)."
        % (
            sum(r["flag"] == "STARVING" for r in rows),
            STARVING_MIN,
            sum(r["flag"] == "RELEASABLE" for r in rows),
            len(expired),
            cell(" ".join("#" + r["id"] for r in expired), 200) or "none",
        )
    )
    lh = lease_hold_rows(lrows, items, now)
    if lh:
        print()
        print("| Lease held do-not-land | Item | Age | Reason |")
        print("|---|---|---|---|")
        for r in lh:
            print(
                "| %s | %s | %s | %s |"
                % (short(r["lease"], me), r["id"] or "?", fmt_age(r["age"]), cell(r["why"], 90))
            )
    print()


def _utc(epoch: float) -> str:
    return datetime.datetime.fromtimestamp(epoch, datetime.UTC).strftime("%Y-%m-%dT%H:%MZ")


def stale_step_notice(log_mtime: float, cycles: list[dict]) -> str:
    """The one-line warning when the saved step lines are older than the newest cycle in the box logs: a cycle that left no `steps-*.log` (one that predates the dated step file, or died before its first step line) leaves the newest saved lines to an earlier cycle. "" when the log is not older than the newest cycle."""
    if not cycles or cycles[0]["start"] <= log_mtime:
        return ""
    return (
        "STALE: these step lines were saved at %s, before the newest cycle started at %s; that cycle's step lines were not saved (no steps-*.log of it exists: it predates the dated step file or died before its first step line), so read its wall from the cycle table below."
        % (_utc(log_mtime), _utc(cycles[0]["start"]))
    )


def print_proof_timings() -> None:
    print("## Proof cycle timings")
    main = main_checkout()
    dirs = proof_log_dirs(main)
    path, text = newest_step_log(main)
    cycles = proof_cycles(dirs)
    if path:
        steps = parse_step_lines(text)
        print("Step lines of the newest saved cycle, read from %s:" % path)
        print()
        print("| Step | rc | Wall | Detail |")
        print("|---|---|---|---|")
        for s in steps:
            print(
                "| %s | %d | %s | %s |"
                % (
                    s["name"],
                    s["rc"],
                    "%ds" % s["wall"] if s["wall"] is not None else "-",
                    cell(s["detail"], 90),
                )
            )
        print()
        try:
            stale = stale_step_notice(pathlib.Path(path).stat().st_mtime, cycles)
        except OSError:
            stale = ""
        if stale:
            print(stale)
            print()
        notice = step_time_notice(steps)
        if notice:
            print(notice + ".")
            print()
    else:
        print(
            "no steps-*.log under the proof-cycle cache folders and no land-queue proof-cycle log holds step lines."
        )
        print()
    if not cycles:
        print(
            "VACUOUS: no box logs under %s, so no cycle timing was read"
            % ", ".join(str(d) for d in dirs)
        )
        print()
        return
    print("| Cycle start | Wall | Boxes | Per target | Slowest boxes |")
    print("|---|---|---|---|---|")
    for c in cycles[:PROOF_CYCLES_SHOWN]:
        print(
            "| %s | %s | %d | %s | %s |"
            % (
                _utc(c["start"]),
                fmt_age(c["wall"] / 60.0),
                c["boxes"],
                " ".join("%s %d" % kv for kv in sorted(c["targets"].items())),
                cell(", ".join("%s#%s %ds" % s for s in c["slowest"]), 80),
            )
        )
    print()
    print(
        "%d cycles in the box logs (a cycle is box logs whose starts lie at most %d minutes apart; its wall runs from the first box start to the last box end and leaves out freeze, preflight and prepare)."
        % (len(cycles), PROOF_GAP_MIN)
    )
    print()


def plan_box_line(plan: str, sig: str, printed: dict[str, str] | None = None) -> str:
    """The `Plan-Box:` trailer line for one box, in the form `worklist.py --plan-boxes <plan>` prints (`Plan-Box: PLAN-x.md#<sig8> clauses=all`): the plan's bare file name, never an `agent/plans/` path, which the spawn guard refuses. `printed` maps sig8 to the line the verb printed; a sig it does not hold gets the same form built here."""
    if printed and sig in printed:
        return printed[sig]
    return "Plan-Box: %s#%s clauses=all" % (pathlib.PurePosixPath(plan).name, sig)


def parse_plan_box_lines(out: str) -> dict[str, str]:
    """{sig8: line} of the `Plan-Box: ...` lines `worklist.py --plan-boxes <plan>` prints."""
    got = {}
    for line in out.splitlines():
        m = re.match(r"Plan-Box: \S+#([0-9a-f]{8})\b", line.strip())
        if m:
            got[m.group(1)] = line.strip()
    return got


def staff_rows(text: str, printed_for=None) -> list[dict]:
    """One row per held cluster of the survey: {cluster, lines [Plan-Box line per box], unverified [plan files whose verb did not answer]}. `printed_for(plan)` returns that plan's `parse_plan_box_lines` map, or None when the verb failed (None for `printed_for` reads the verb); a line of an unverified plan is built here and may be refused by the spawn guard."""
    reader = printed_for or plan_box_printed
    clusters = parse_held_clusters(text)
    plans = list(dict.fromkeys(p for c in clusters for p, _s, _l in c["boxes"]))
    # One verb call per plan (not per cluster), run side by side: about 140 plans at 0.6 s each took 80 s one after the other.
    with concurrent.futures.ThreadPoolExecutor(PLAN_BOX_WORKERS) as pool:
        printed = dict(zip(plans, pool.map(reader, plans), strict=True))
    rows = []
    for c in clusters:
        maps = {p: printed[p] for p in dict.fromkeys(p for p, _s, _l in c["boxes"])}
        rows.append(
            {
                "cluster": c["id"],
                "lines": [plan_box_line(p, sig, maps[p]) for p, sig, _lab in c["boxes"]],
                "unverified": [pathlib.PurePosixPath(p).name for p, m in maps.items() if m is None],
            }
        )
    return rows


def plan_box_printed(plan: str) -> dict[str, str] | None:
    """What `python3 .claude/hooks/stop/worklist.py --plan-boxes <plan>` prints for one plan; None when the verb exits non-zero."""
    name = pathlib.PurePosixPath(plan).name
    rc, out = run([sys.executable, str(HOOKS / "worklist.py"), "--plan-boxes", name])
    return parse_plan_box_lines(out) if rc == 0 else None


def print_staff_rows(text: str) -> None:
    print("## Staff rows (quote these Plan-Box lines in the spawn brief)")
    rows = staff_rows(text)
    if not rows:
        print("no held cluster in the survey")
        print()
        return
    for r in rows:
        print("- %s" % r["cluster"])
        for plan in r["unverified"]:
            print(
                "  WARNING: worklist.py --plan-boxes %s did not answer; its lines below are built here, not printed by the verb, and the spawn guard may refuse them"
                % plan
            )
        for line in r["lines"]:
            print("  %s" % line)
    print()


def print_roots(survey_path: str, text: str) -> None:
    print("## Held code clusters by chain root")
    if not survey_path:
        print(text)
        print()
        return
    rows = chain_roots(text)
    if not rows:
        print("no held cluster in the survey's Blocked behind table")
        print()
        return
    n_clusters = len(parse_held_clusters(text))
    kinds: dict[str, list] = collections.defaultdict(lambda: [set(), 0])
    for r in rows:
        kinds[r["kind"]][0].update(r["clusters"])
        kinds[r["kind"]][1] += r["boxes"]
    print("| Root class | Clusters held | Boxes held (a box under two roots counts twice) |")
    print("|---|---|---|")
    for k, (cl, bx) in sorted(kinds.items(), key=lambda kv: -kv[1][1]):
        print("| %s | %d | %d |" % (k, len(cl), bx))
    print()
    print("| Root box | Class | Clusters held | Boxes held |")
    print("|---|---|---|---|")
    for r in rows[:ROOT_ROWS]:
        print(
            "| %s %s `%s` | %s | %d | %d |"
            % (
                r["plan"].replace("PLAN-", "").replace(".md", ""),
                r["label"],
                r["sig"] or "?",
                r["kind"],
                len(r["clusters"]),
                r["boxes"],
            )
        )
    print()
    print(
        "%d held clusters, %d distinct roots (top %d shown)."
        % (n_clusters, len(rows), min(ROOT_ROWS, len(rows)))
    )
    print()


def print_stuck(me: str, items, state: dict) -> None:
    print("## Staffed but stuck")
    try:
        running, problem = _hook("wl_starve").running_leases()
    except HOOK_ERRORS as exc:
        running, problem = {}, f"{type(exc).__name__}: {exc}"
    if problem:
        print(
            f"(running landings could not be read, so a lease a live batch covers may show as stuck: {problem})"
        )
    rows = stuck_rows(items, me, state, running)
    if not rows:
        print("none: no in-flight item waits on a deferred lease.")
        print()
        return
    print("| Item | Clusters named | Lease | What holds the lease | What |")
    print("|---|---|---|---|---|")
    for r in rows:
        print(
            "| %s | %s | %s | %s | %s |"
            % (
                r["id"],
                cell(" ".join(r["clusters"]) or "none named", 40),
                short(r["lease"], me),
                cell(r["blocker"], 50),
                cell(r["text"], 60),
            )
        )
    print()
    print(
        "%d item(s) count as staffed through %d deferred lease(s); their work moves only once the lease's blocker clears."
        % (len(rows), len({r["lease"] for r in rows}))
    )
    print()


def print_expired_land(me: str, items, now) -> None:
    print("## Land leases that expired")
    rows = expired_land_rows(items, me, now)
    if not rows:
        print("none: every `[>]` item leased to a land worktree holds a live lease.")
        print()
        return
    print("| Item | Lease | Expired | What | Renew with |")
    print("|---|---|---|---|---|")
    for r in rows:
        print(
            "| %s | %s | %s | %s | `%s` |"
            % (r["id"], short(r["lease"], me), r["until"], cell(r["text"], 50), r["ready"])
        )
    print()
    print(
        "%d item(s) lost their land lease (renewing a lease whose worktree already landed is refused: tick that item with the landed sha instead)."
        % len(rows)
    )
    print()


# One `timing <section>: <s>s` line per section, so a run that nears the command expansion's 120 s limit shows which section took the time.
TIMINGS: list[tuple[str, float]] = []


def note_timing(name: str, secs: float) -> None:
    TIMINGS.append((name, secs))
    print("timing %s: %.1fs" % (name, secs))
    print()


def timed(name: str, fn, *args):
    """Run one section and print its timing line right after it."""
    t0 = time.monotonic()
    try:
        return fn(*args)
    finally:
        note_timing(name, time.monotonic() - t0)


def clocked(fn):
    """`(result, seconds)` of `fn()`, for a listing read on a background thread."""
    t0 = time.monotonic()
    got = fn()
    return got, time.monotonic() - t0


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument(
        "--me", default="", help="session prefix whose holds and in-flight items to read"
    )
    ap.add_argument(
        "--mark-run",
        action="store_true",
        help="append this run's marker to agent/ledgers/unblock-runs.jsonl (needs --me) and exit",
    )
    ap.add_argument(
        "--holds-json",
        action="store_true",
        help="print every hold of --me (EXPIRED included) as JSON with its item id, flag and condition, and exit",
    )
    ap.add_argument(
        "--record",
        nargs=2,
        metavar=("SEEN", "FIX"),
        help="append one blind spot to agent/ledgers/unblock-blindspots.jsonl and exit",
    )
    ap.add_argument(
        "--mark-fixed",
        nargs=2,
        metavar=("SEEN", "SHA"),
        help="close the open blind spot whose seen text matches with fixed_by SHA and exit",
    )
    a = ap.parse_args(argv)
    if a.mark_run:
        if not a.me:
            print("--mark-run needs --me <session id or prefix>", file=sys.stderr)
            return 2
        row = mark_run(a.me)
        print("marked /unblock run at %s for %s" % (row["at"], row["me"]))
        return 0
    if a.record:
        seen, fix = (" ".join(x.split()) for x in a.record)
        if not seen or not fix:
            print("--record needs a non-empty SEEN and FIX", file=sys.stderr)
            return 2
        stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%MZ")
        append_blindspot({"at": stamp, "seen": seen, "fix": fix})
        print("recorded blind spot at %s: %s" % (stamp, seen))
        return 0
    if a.mark_fixed:
        why = mark_fixed(a.mark_fixed[0], a.mark_fixed[1])
        if why:
            print(why, file=sys.stderr)
            return 1
        print("marked fixed by %s: %s" % (a.mark_fixed[1], a.mark_fixed[0]))
        return 0
    me = a.me[:8]
    now = datetime.datetime.now(datetime.UTC)
    if a.holds_json:
        if not me:
            print("--holds-json needs --me <session id or prefix>", file=sys.stderr)
            return 2
        items, ierr = load_items()
        if ierr:
            print(ierr, file=sys.stderr)
            return 1
        q, _qerr = queue()
        try:
            _c, _s, w = _hooks()
            resolve = w.hold_resolver(ROOT, items, me)
        except HOOK_ERRORS as exc:
            print(
                "the hold clause reader could not load (%s: %s)" % (type(exc).__name__, exc),
                file=sys.stderr,
            )
            return 1
        print(holds_json(hold_rows(items, me, now, q.get("state", {}) if q else {}, resolve)))
        return 0

    t_start = time.monotonic()
    TIMINGS.clear()
    # The two slow listings run on background threads while the other sections read; each is awaited where its table needs it.
    pool = concurrent.futures.ThreadPoolExecutor(2)
    f_leases = pool.submit(clocked, leases)
    f_queue = pool.submit(clocked, queue)
    timed("blind spots", print_blindspots)
    print_away()
    if me:
        run_row = last_run(me)
        print(
            "Last /unblock run of %s: %s (the starving-hold check stands down for 20 minutes after it; mark this run with --mark-run)."
            % (me, run_row["at"] if run_row else "none recorded")
        )
        print()
    survey_path, text = latest_survey()
    t0 = time.monotonic()
    items, ierr = load_items()
    note_timing("worklist read", time.monotonic() - t0)
    (q, qerr), qsecs = f_queue.result()
    note_timing("land queue (background)", qsecs)
    state = q.get("state", {}) if q else {}
    if me:
        if ierr:
            print(ierr)
            print()
        else:
            timed("live targets", print_live_targets, me, survey_path, text, items, now)
            timed("stuck", print_stuck, me, items, state)
            timed("expired land leases", print_expired_land, me, items, now)
    timed("chain roots", print_roots, survey_path, text)
    if survey_path:
        timed("staff rows", print_staff_rows, text)
    timed("proof timings", print_proof_timings)
    (lrows, lerr), lsecs = f_leases.result()
    note_timing("worktree leases (background)", lsecs)
    if me and not ierr:
        timed("holds", print_holds, me, items, now, state, lrows)
    timed("worktree tables", print_worktree_tables, me, (lrows, lerr, q, qerr))
    pool.shutdown(wait=False)
    print("timing total: %.1fs" % (time.monotonic() - t_start))
    return 0


if __name__ == "__main__":
    sys.exit(main())
