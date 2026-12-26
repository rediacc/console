#!/usr/bin/env python3
"""Read-only facts for `/r-unblock`: what holds the open work back, who placed each hold, and how far the queue moves once it lands.

    python3 scripts/dev/unblock_facts.py [--me <session prefix>]
    python3 scripts/dev/unblock_facts.py --record-answers <file or -> | --check-bank
    python3 scripts/dev/unblock_facts.py --mark-run --me <prefix> [--top-fix <text>]

Each table comes from a source that already exists. Nothing is written unless asked: `--mark-run` appends one row to `agent/ledgers/unblock-runs.jsonl` (with the slice numbers and the run's top fix), `--mark-fixed SEEN SHA` closes one blind-spot entry, and `--record-answers` advances each question's history in the question bank `.claude/config/unblock-questions.json`. `--check-bank` checks the bank's guards (at least 20 active questions, a reason and 10 runs without a finding for each retirement, no question dropped without retiring it, at most five edits against the bank committed at HEAD):

1. Blind-spot history: the entries of `agent/ledgers/unblock-blindspots.jsonl` with no `fixed_by`, read-only; the question bank replaced new records.
2. Live targets: the startable boxes per target from the newest writers-now survey's `## Staffing` table (its path is the last row of `agent/ledgers/writers-now-rounds.jsonl`), with the staffing or hold state the hook derives from the worklist (`wl_writersnow.live_targets`); production is not held by default, since ruling ASKED:2026-12-08T05:52Z allows every live target. A line before it names this session's last run from `agent/ledgers/unblock-runs.jsonl`.
3. Holds this session placed: every open `runner-hold:` or `held:` item and every do-not-land lease hold, with its age and whether its release condition is moving. A hold older than STARVING_MIN minutes whose condition is not moving is STARVING; one whose condition already holds is RELEASABLE; a prose hold past its window is EXPIRED (it holds nothing but stays open).
4. Held code clusters by chain root: the survey's "Blocked behind" clusters, each followed through its `BOX:` blockers (then the per-plan `waits on` evidence) to the first box that no other box holds, grouped by that root and its class.
4b. Box notes to retry now: the open boxes whose newest `note` row of `agent/ledgers/plan-box-progress.jsonl` is older than STALE_NOTE_MIN minutes while its unblocker (a lease, an item, a box, a time) has moved since (`wl_planbox.note_wait` answers `moved`), so the box waits on nothing any more.
5. Staffed but stuck: `[>]` items whose worker is `land:<lease>` while that lease is deferred in the land queue, with the clusters they name.
5b. Land leases that expired: `[>]` items leased to `land:<lease>` whose `until` has passed, each with the ready `--lease` line that renews it.
6. Proof cycle timings: the `step <name> rc=<n>` lines of the newest saved cycle (the dated `steps-*.log` under `.ci/cache/proof-cycle`, or a land-queue proof-cycle log, whichever is newer; the table names the file it read, with a one-line notice when they carry no wall time) and the last cycles' totals from the box log stamps in that folder. The Staff rows table before it quotes the exact `Plan-Box:` line `worklist.py --plan-boxes` prints per held cluster.
7. The worktree, blocker, projection and in-flight tables: worktrees holding unlanded code (`./run.sh worktree leases`) with their land-queue place (`./run.sh worktree land --queue --status`), the blockers grouped, the Promoted projection from `agent/plans/QUEUE.md`, and this session's `[>]` items.
8. Raw slices for the question pass, each uninterpreted and under its own time limit (`slice_specs`): land-queue events, landing-log outcome lines, hook refusals by guard, receipts, ci:quick runs, unpushed commits, writers-now rounds against landings, every ledger's size and age, the command's cited paths, the question bank, and the change of every slice number since the last marked run.

A source that cannot be read prints a line saying so and its table is skipped; the other tables still print. `--holds-json` prints every hold with its item id and exits. Each section prints a `timing <section>: <s>s` line, and the run stays under the command expansion's 120 s limit: the slow listings run on background threads, `worktree leases` is cut off at LEASES_TIMEOUT_S, and each raw slice prints what it had and a CUT line when it hits its own limit.
"""

from __future__ import annotations

import argparse
import collections
import concurrent.futures
import contextlib
import datetime
import importlib
import importlib.util
import io
import json
import pathlib
import re
import subprocess
import sys
import threading
import time
from typing import Any

ROOT = pathlib.Path(__file__).resolve().parents[2]
HOOKS = ROOT / ".claude" / "hooks" / "stop"
_SPEC = importlib.util.spec_from_file_location(
    "_rediacc_paths", ROOT / ".ci" / "rediacc_ci" / "paths.py"
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("cannot load the bootstrap module")
_PATHS = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(_PATHS)
TIMEOUT_S = 240
# `/r-unblock` expands this script's output inside a command expansion that gives up after 120 s (the 2026-12-09 run printed no table at all), so every listing the run waits on is bounded: `worktree leases` (102 s measured with 100+ leases, run beside the other sections) stops here and its table says so instead of taking the whole run with it.
LEASES_TIMEOUT_S = 90
# The lease listing is cached for a few minutes: it takes about 100 s with 100+ leases (102 s measured), which the 90 s limit cuts and never caches, so the cache serves a listing that finished under the limit; a second run inside the window (a re-run after an edit, `--mark-run` right after the gather) answers at once. A listing that failed or was cut is never cached, and a cut one is never served from an older cache: the tables say they are cut instead.
LEASES_CACHE = ROOT / ".ci" / "cache" / "unblock-leases.json"
LEASES_CACHE_TTL_S = 300
LEASES_STATE = {"source": "read now"}
# Parallel `worklist.py --plan-boxes` calls (about 0.6 s each, one per plan of the survey's held clusters): the calls are child processes, so the width is the cores this process was granted divided by CORES_PER_PLAN_BOX_WORKER, never a remote limit.
CORES_PER_PLAN_BOX_WORKER = 3  # one verb call is a short subprocess; 24 granted cores give the 8 workers the survey was measured at


def plan_box_workers() -> int:
    # An already-imported core_lease is reused (a test patches that one); otherwise it loads by path under the same name, with no sys.path hop.
    core_lease = sys.modules.get("rediacc_ci.core_lease")
    if core_lease is None:
        spec = importlib.util.spec_from_file_location(
            "rediacc_ci.core_lease", ROOT / ".ci" / "rediacc_ci" / "core_lease.py"
        )
        if spec is None or spec.loader is None:
            raise ImportError("cannot load core_lease")
        core_lease = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = core_lease
        try:
            spec.loader.exec_module(core_lease)
        except BaseException:
            # A half-initialised module must not stay behind for the next call to reuse.
            sys.modules.pop(spec.name, None)
            raise
    return max(1, core_lease.granted_cores() // CORES_PER_PLAN_BOX_WORKER)


# A hold older than this whose release condition nothing is moving starves the work behind it.
STARVING_MIN = 60
# A prose hold (no `until:`) counts for this long after its creation, a clause hold for at most a day (wl_writersnow.HOLD_MAX_MIN, HOLD_UNTIL_MAX_MIN).
PROSE_HOLD_MIN = 120
UNTIL_HOLD_MIN = 24 * 60
BLINDSPOTS = ROOT / "agent" / "ledgers" / "unblock-blindspots.jsonl"
ROUNDS = ROOT / "agent" / "ledgers" / "writers-now-rounds.jsonl"
# One row per /r-unblock run (`--mark-run`); the Stop hook's `starving-hold` check stands down for 20 minutes after this session's newest row.
RUNS = ROOT / "agent" / "ledgers" / "unblock-runs.jsonl"
# The proof cycle's box logs (`<stamp>-<target>-<sig>.log`, stamp = start, mtime = end) in the main checkout and the proof tree, and the land queue's `--then proof-cycle` logs that hold its `step <name> rc=<n>` lines.
PROOF_LOG_REL = pathlib.PurePath(".ci", "cache", "proof-cycle")
# Box logs whose starts lie further apart than this belong to different cycles.
PROOF_GAP_MIN = 30
PROOF_CYCLES_SHOWN = 6
BOX_LOG = re.compile(r"^(\d{8}T\d{6}Z)-([a-z]+)-([0-9a-f]{8})\.log$")
STEP_LINE = re.compile(r"^step (\S+) rc=(-?\d+)(?:\s+(.*))?$")
STEP_WALL = re.compile(r"\bwall=(\d+(?:\.\d+)?)s\b")
# The report stamps `proof_cycle` saves on each step line: the gap since the previous report, never the step's own wall.
STEP_STAMPS = re.compile(r"\bgap=\S+ start=(\S+) end=(\S+)")
# Operator ruling ASKED:2026-12-08T05:52Z: every live target is allowed, production included (no real customers yet).
LIVE_RULING = "ASKED:2026-12-08T05:52Z"
ROOT_ROWS = 25
# A box note older than this whose unblocker has moved reads "retry now".
STALE_NOTE_MIN = 24 * 60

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


def _cached_leases(now: float) -> str | None:
    """The cached `worktree leases` output when it is younger than LEASES_CACHE_TTL_S, else None."""
    try:
        rec = json.loads(LEASES_CACHE.read_text(encoding="utf-8"))
        age = now - float(rec["at"])
        out = rec["out"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not isinstance(out, str) or not 0 <= age <= LEASES_CACHE_TTL_S:
        return None
    LEASES_STATE["source"] = "cached %d s ago" % age
    return out


def leases() -> tuple[list[dict], str]:
    LEASES_STATE["source"] = "read now"
    got = _cached_leases(time.time())
    if got is not None:
        return parse_leases(got), ""
    rc, out = run(["./run.sh", "worktree", "leases"], LEASES_TIMEOUT_S)
    if rc == 0:
        try:
            LEASES_CACHE.parent.mkdir(parents=True, exist_ok=True)
            LEASES_CACHE.write_text(json.dumps({"at": time.time(), "out": out}), encoding="utf-8")
        except OSError:
            pass  # a cache that cannot be written only costs the next run a full read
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


# ---- the blind-spot tables of /r-unblock ------------------------------------------------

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
    _PATHS.on_sys_path(HOOKS)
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
    """Append one row to the blind-spot ledger (only `--mark-fixed` writes it now: the question bank replaced new blind-spot records, and the ledger stays readable for history)."""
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
    """This session's newest row of the /r-unblock run ledger (a row's `me` and `me` match on their common 8-character prefix; an empty `me` matches every row), or None when it has none."""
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
        if isinstance(e, dict) and (not me or str(e.get("me") or "")[:8] == me[:8]) and e.get("at"):
            found = e
    return found


def mark_run(
    me: str,
    path: pathlib.Path | None = None,
    numbers: dict | None = None,
    top_fix: str = "",
) -> dict:
    """Append this run's marker `{"at": <UTC second>, "me": <me>, "numbers": {...}, "top_fix": <text>}` to the run ledger and return it. `numbers` are the slices' numbers at marking time and `top_fix` names the run's top fix, so the next run's `change` slice measures both (wl_starve reads only `at` and `me` and ignores the rest)."""
    path = path or RUNS
    row: dict = {"at": datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ"), "me": me}
    if numbers:
        row["numbers"] = numbers
    if top_fix:
        row["top_fix"] = top_fix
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
            matched = BOX_LOG.match(p.name)
            if matched is None:
                continue
            stamp, target, sig = matched.groups()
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
        stamps = STEP_STAMPS.search(detail)
        if stamps:
            detail = (detail[: stamps.start()] + detail[stamps.end() :]).strip()
        out.append(
            {
                "name": m.group(1),
                "rc": int(m.group(2)),
                "detail": detail,
                "wall": int(float(w.group(1))) if w else None,
                "start": stamps.group(1) if stamps else "",
                "end": stamps.group(2) if stamps else "",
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
        return "", "the newest writers-now survey could not be read (%s): run /r-writers" % exc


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
    prog, perr = ([], "") if lerr else progress()
    state = q.get("state", {}) if q else {}

    print("## Worktrees holding unlanded code")
    if lerr:
        print(lerr)
        if "(rc 124)" in lerr:
            print(
                "CUT: worktree leases hit its %d s limit; the worktree and blocker tables are empty and the projection is suppressed rather than printed from no rows."
                % LEASES_TIMEOUT_S
            )
    else:
        print("lease listing: %s" % LEASES_STATE["source"])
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
    if lerr:
        print("suppressed: the lease listing did not read, so no projected row would be a fact.")
    elif perr:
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
        TABLE_NUMBERS["boxes_done"] = done_now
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
            for task in live:
                print(
                    "| %s | %s | agent %s | %s |"
                    % (
                        task["id"],
                        cell(task["text"], 70),
                        task["worker"][:12],
                        "lease expired" if task["expired"] else "running",
                    )
                )
            print()
            print(
                "%d items with a live worker, %d waiting on a worktree to land."
                % (len(live), len(landing))
            )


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


# Numbers the table sections record as they print, beside the raw slices' numbers: `print_slices` shows them in the change slice and `--mark-run` stores them.
TABLE_NUMBERS: dict = {}


def startable_held(rows: list[dict]) -> int:
    """Startable live boxes on targets that are not staffed (held or unstaffed)."""
    return sum(r["startable"] for r in rows if r["state"] != "staffed")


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
    TABLE_NUMBERS["startable_boxes_held"] = startable_held(rows)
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
    TABLE_NUMBERS["holds_starving"] = sum(r["flag"] == "STARVING" for r in rows)
    TABLE_NUMBERS["holds_releasable"] = sum(r["flag"] == "RELEASABLE" for r in rows)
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
            "see the id list below" if expired else "none",
        )
    )
    if expired:
        print("EXPIRED ids: " + " ".join(r["id"] for r in expired))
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
    with concurrent.futures.ThreadPoolExecutor(plan_box_workers()) as pool:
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


def stale_note_rows(root, notes, items, now, lease_tip=None, open_sigs_of=None) -> list[dict]:
    """The open boxes whose newest note is older than STALE_NOTE_MIN minutes and whose unblocker has moved since the note: `{plan, sig, age, state, reason, unblocker, why}`, oldest first. `notes` are the progress-ledger rows; `lease_tip` and `open_sigs_of` are `wl_planbox.note_wait`'s readers (None: the real lease trees and plan files)."""
    pb = _hook("wl_planbox")
    if open_sigs_of is None:

        def open_sigs_of(plan):
            try:
                got = pb.resolve_plan(root, plan)
            except pb.PlanBoxError:
                return None
            return pb.open_sigs(got[1]) if got else None

    out = []
    for (plan, sig), note in pb.newest_notes(notes).items():
        age = _stamp_min(str(note.get("at") or "").replace("Z", "+00:00"), now)
        if age is None or age < STALE_NOTE_MIN:
            continue
        if sig not in (open_sigs_of(plan) or ()):
            continue
        status, why = pb.note_wait(
            root,
            note,
            now=now,
            items=items,
            rows=notes,
            lease_tip=lease_tip,
            open_sigs_of=open_sigs_of,
        )
        if status != "moved":
            continue
        out.append(
            {
                "plan": plan,
                "sig": sig,
                "age": age,
                "state": note.get("state", ""),
                "reason": note.get("reason", ""),
                "unblocker": note.get("unblocker")
                or "retry_after %s" % note.get("retry_after", ""),
                "why": why,
            }
        )
    return sorted(out, key=lambda r: -r["age"])


def print_stale_notes(items, now) -> None:
    print("## Box notes to retry now")
    try:
        pb = _hook("wl_planbox")
        rows = stale_note_rows(ROOT, pb.read_progress(ROOT), items, now)
    except HOOK_ERRORS as exc:  # the ledger reader is another component's; say why it did not read
        print("the box notes could not be read (%s: %s)" % (type(exc).__name__, exc))
        print()
        return
    if not rows:
        print(
            "none: no note older than %dh names an unblocker that has moved."
            % (STALE_NOTE_MIN // 60)
        )
        print()
        return
    print("| Box | Note age | State | Reason | Unblocker | What moved |")
    print("|---|---|---|---|---|---|")
    for r in rows:
        print(
            "| %s#%s | %s | %s | %s | %s | %s |"
            % (
                r["plan"],
                r["sig"],
                fmt_age(r["age"]),
                r["state"],
                cell(r["reason"], 70),
                cell(r["unblocker"], 40),
                cell(r["why"], 50),
            )
        )
    print()
    print("%d box(es) wait on nothing any more: retry each and write a new --box-note." % len(rows))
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
    TABLE_NUMBERS["stuck_items"] = len(rows)
    TABLE_NUMBERS["stuck_leases"] = len({r["lease"] for r in rows})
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
    TABLE_NUMBERS["expired_land_leases"] = len(rows)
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


# ---- raw slices and the question bank (operator ruling ASKED:2026-12-09T15:17Z) ----
#
# A slice is one raw, uninterpreted view of a source, printed for the question pass of /r-unblock. Each runs on its own daemon thread from the start of the run with its own time limit, beside the lease listing, so the whole stays under the 120 s expansion limit. A slice writes rows into its Sink as it reads; one past its limit is cut (cooperatively at `Sink.check`, or by the backstop join) and prints what it had with a CUT line naming the cut. A slice that raises prints its rows and an ERROR line.

BANK = ROOT / ".claude" / "config" / "unblock-questions.json"
COMMAND = ROOT / ".claude" / "commands" / "r-unblock.md"
LEDGERS = ROOT / "agent" / "ledgers"
HOOK_LEDGER_REL = pathlib.PurePath(".ci", "cache", "hook-ledger")
RECEIPT_REL = pathlib.PurePath(".ci", "cache", "prepush-receipt.json")
CIQ_EVENTS_REL = pathlib.PurePath(".ci", "cache", "ci-quick-events")
# A receipt names no run, so it stands for the stream whose last write is within this many seconds of its `finishedAt`.
RECEIPT_MATCH_S = 120
EFFORT_OUTCOMES_REL = pathlib.PurePath("effort-outcomes.jsonl")
EFFORT_PROPOSALS_REL = pathlib.PurePath("effort-proposals.jsonl")
# The source names a bank question may cite: the gatherer's tables and slices, each with the heading it prints under.
SOURCES = {
    "live-targets": "Live targets",
    "holds": "Holds this session placed",
    "stuck": "Staffed but stuck",
    "expired-land-leases": "Land leases that expired",
    "chain-roots": "Held code clusters by chain root",
    "staff-rows": "Staff rows",
    "proof-timings": "Proof cycle timings",
    "worktrees": "Worktrees holding unlanded code / What holds them",
    "projection": "Projection: Promoted plans after landing",
    "tasks-in-flight": "Tasks in flight",
    "blind-spot-history": "Blind-spot history",
    "land-queue-events": "Slice land-queue-events",
    "lease-history": "Slice lease-history",
    "landing-logs": "Slice landing-logs",
    "hook-refusals": "Slice hook-refusals",
    "receipts": "Slice receipts",
    "ci-quick-runs": "Slice ci-quick-runs",
    "unpushed": "Slice unpushed",
    "rounds-vs-landings": "Slice rounds-vs-landings",
    "ledgers": "Slice ledgers",
    "effort-outcomes": "Slice effort-outcomes",
    "command-text": "Slice command-text",
    "question-bank": "Slice question-bank",
    "change": "Slice change",
}
VERDICTS = ("finding", "nothing", "unanswerable")
DAY_S = 86400
# Seconds the backstop waits past a slice's limit for it to notice its own cut before printing what it has.
CUT_GRACE_S = 0.5
OUTCOME_LINE = re.compile(r"^(batch|landed|deferred|unjudged|red|red-delta|apply-ticks)\b")
LANDING_LOG = re.compile(r"^\d+(?:\.[a-z]+)?\.log$")
CITED_PATH = re.compile(
    r"`((?:\.claude|\.ci|\.github|agent|docs|scripts|packages)/[\w./-]*[\w-])(?:[ `:]|$)"
)


class SliceCutError(Exception):
    """Raised by `Sink.check` once a slice passes its limit: the cooperative stop, not a failure."""


class Sink:
    """The rows and numbers one slice has gathered so far, and its deadline."""

    def __init__(self, limit_s: float) -> None:
        self.limit = limit_s
        self.deadline = time.monotonic() + limit_s
        self.lines: list[str] = []
        self.numbers: dict = {}

    def out(self, line: str) -> None:
        self.lines.append(line)

    def left(self) -> float:
        return max(self.deadline - time.monotonic(), 0.1)

    def check(self) -> None:
        if time.monotonic() > self.deadline:
            raise SliceCutError


def start_slice(name: str, fn, limit_s: float) -> dict:
    """Start `fn(sink)` on a daemon thread (a cut slice never holds the process open) and return its handle."""
    sink = Sink(limit_s)
    h: dict[str, Any] = {
        "name": name,
        "sink": sink,
        "state": "running",
        "error": "",
        "t0": time.monotonic(),
    }

    def body() -> None:
        try:
            fn(sink)
            h["state"] = "done"
        except SliceCutError:
            h["state"] = "cut"
        except (OSError, ValueError, KeyError, TypeError, IndexError, AttributeError) as exc:
            h["state"], h["error"] = "error", "%s: %s" % (type(exc).__name__, exc)
        h["secs"] = time.monotonic() - h["t0"]

    h["thread"] = threading.Thread(target=body, name="slice-" + name, daemon=True)
    h["thread"].start()
    return h


def collect(h: dict) -> dict:
    """Wait for a slice up to its limit (plus CUT_GRACE_S) and return {name, state, lines, numbers, limit, secs, error}; a slice still running then is reported `cut` with the rows it had."""
    sink = h["sink"]
    h["thread"].join(max(sink.deadline - time.monotonic(), 0) + CUT_GRACE_S)
    state = h["state"]
    if state == "running":
        state = "cut" if h["thread"].is_alive() else "error"
    return {
        "name": h["name"],
        "state": state,
        "lines": list(sink.lines),
        "numbers": dict(sink.numbers),
        "limit": sink.limit,
        "secs": h.get("secs", time.monotonic() - h["t0"]),
        "error": h["error"] or ("" if state != "error" else "the slice ended with no result"),
    }


def slice_text(got: dict) -> list[str]:
    """The printed form of a collected slice: its heading, its rows, and a CUT or ERROR line when it did not finish."""
    out = ["## Slice %s (limit %g s, took %.1f s)" % (got["name"], got["limit"], got["secs"])]
    out += got["lines"]
    if got["state"] == "cut":
        out.append(
            "CUT: slice %s hit its %g s limit after %d line(s); the rows above are partial."
            % (got["name"], got["limit"], len(got["lines"]))
        )
    elif got["state"] == "error":
        out.append("ERROR: slice %s failed: %s" % (got["name"], got["error"]))
    return out


def _iso(stamp: str) -> datetime.datetime | None:
    try:
        t = datetime.datetime.fromisoformat(str(stamp))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=datetime.UTC)


def _cut_iso(now: datetime.datetime, days: float) -> str:
    return (now - datetime.timedelta(days=days)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _event_at(e: dict) -> str:
    """The stamp of a land-queue event: `at`, or `enqueued_at` on an `enqueue` event, which carries no `at`."""
    return str(e.get("at") or e.get("enqueued_at") or "")


def _read_jsonl(sink: Sink, path: pathlib.Path) -> tuple[list[dict], int]:
    """(rows, unparseable count) of a JSONL file, checking the slice's limit every 2000 lines."""
    rows, bad = [], 0
    with path.open(encoding="utf-8", errors="replace") as fh:
        for n, raw in enumerate(fh):
            if n % 2000 == 0:
                sink.check()
            try:
                e = json.loads(raw)
            except ValueError:
                bad += 1
                continue
            if isinstance(e, dict):
                rows.append(e)
    return rows, bad


def _lease_and_entry_tables(sink: Sink, rows: list[dict], day: str, week: str) -> None:
    """The two small tables under the land-queue event counts: leases by 7-day deferrals, and the newest 8 finished entries (by their last `done` stamp) with the minutes from the latest `start` at or before that `done` to it (a restart still running does not move the pair), and the landed and red counts of every run of the entry."""
    lease: dict[str, list[int]] = collections.defaultdict(lambda: [0, 0, 0])
    entry: dict = collections.defaultdict(lambda: {"landed": 0, "red": 0})
    for e in rows:
        ev, at, lid, n = e.get("event"), _event_at(e), e.get("id"), e.get("n")
        if ev in ("deferred", "landed") and lid:
            c = lease[str(lid)]
            if ev == "deferred":
                c[0] += at >= day
                c[1] += at >= week
            else:
                c[2] += 1
        if n is None:
            continue
        en = entry[n]
        if ev in ("start", "done"):
            en.setdefault(ev, []).append(at)
        elif ev == "landed":
            en["landed"] += 1
        elif ev == "candidate" and e.get("ok") is False:
            en["red"] += 1
    sink.out("")
    sink.out("Leases by deferrals (top 8 by 7 d):")
    sink.out("| Lease | Deferred 24 h | Deferred 7 d | Landed events |")
    sink.out("|---|---|---|---|")
    for lid, (d24, d7, n_landed) in sorted(lease.items(), key=lambda kv: (-kv[1][1], kv[0]))[:8]:
        sink.out("| %s | %d | %d | %d |" % (lid, d24, d7, n_landed))
    done = []
    for n, en in entry.items():
        last_done = max(en.get("done", [""]))
        starts = [t for t in en.get("start", []) if t <= last_done]
        t0, t1 = _iso(max(starts, default="")), _iso(last_done)
        if t0 and t1:
            done.append((last_done, str(n), n, (t1 - t0).total_seconds() / 60, en))
    sink.out("")
    sink.out("Entries by wall time (newest 8 with a start and a done event):")
    sink.out("| Entry | Minutes | Leases landed | Red |")
    sink.out("|---|---|---|---|")
    for _d, _s, n, mins, en in sorted(done, key=lambda r: r[:2], reverse=True)[:8]:
        sink.out("| %s | %.1f | %d | %d |" % (n, mins, en["landed"], en["red"]))


def slice_land_queue_events(
    sink: Sink, path: pathlib.Path, now: datetime.datetime, tail: int = 30
) -> None:
    """Event counts per kind of the land queue's event log over 24 h, 7 d and all time; per lease the deferrals in 24 h and 7 d and the `landed` events (top 8 by 7-day deferrals); per entry the wall minutes from its `start` to its `done` event with the leases it landed and the candidates that read red (newest 8); then its last `tail` lines raw."""
    try:
        rows, bad = _read_jsonl(sink, path)
    except OSError as exc:
        sink.out("%s does not read: %s" % (path, exc))
        return
    day, week = _cut_iso(now, 1), _cut_iso(now, 7)
    count: dict[str, list[int]] = collections.defaultdict(lambda: [0, 0, 0])
    for e in rows:
        c = count[str(e.get("event"))]
        at = _event_at(e)
        c[0] += at >= day
        c[1] += at >= week
        c[2] += 1
    sink.out("Events of %s (%d rows, %d unparseable):" % (path, len(rows), bad))
    sink.out("| Event | 24 h | 7 d | All |")
    sink.out("|---|---|---|---|")
    for ev, (n_day, n_week, n_all) in sorted(count.items(), key=lambda kv: -kv[1][2]):
        sink.out("| %s | %d | %d | %d |" % (ev, n_day, n_week, n_all))
        if ev in ("landed", "deferred", "batch", "enqueue"):
            sink.numbers["%s_24h" % ev] = n_day
    _lease_and_entry_tables(sink, rows, day, week)
    sink.out("")
    sink.out("raw tail (last %d lines):" % tail)
    for e in rows[-tail:]:
        sink.out("    " + cell(json.dumps(e, sort_keys=True), 240))


def slice_lease_history(sink: Sink, path: pathlib.Path, now: datetime.datetime) -> None:
    """From the land queue's event log only: each lease with no `landed` event after its last enqueue (first enqueue, enqueue, same-head, deferred and landed counts, last landed time, last deferral reason), then the queue entries enqueued and never started with their age and the batch starts since, and above the table the count of enqueues at the same lease head as the lease's previous enqueue beside the count of enqueues that record no head."""
    try:
        rows, _bad = _read_jsonl(sink, path)
    except OSError as exc:
        sink.out("%s does not read: %s" % (path, exc))
        return
    lease: dict[str, dict] = {}
    entries: dict = {}
    heads: dict[str, str] = {}  # each lease's head at its previous enqueue
    same_head = headless = enqueued = 0
    started: set = set()  # entry numbers with a start row after their enqueue row
    starts: list[tuple[int, object]] = []  # (row index, entry n) of each start event
    for i, e in enumerate(rows):
        kind, n = e.get("event"), e.get("n")
        if kind == "enqueue":
            entries[n] = {"at": _event_at(e), "ids": list(e.get("ids") or ()), "idx": i}
            by_lease = e.get("heads")
            named = by_lease if isinstance(by_lease, dict) else {}
            for lid in e.get("ids") or ():
                enqueued += 1
                head = str(named.get(lid) or e.get("head") or "")
                if not head:
                    headless += 1
                elif heads.get(lid) == head:
                    same_head += 1
                    lease[lid]["same"] += 1
                if head:
                    heads[lid] = head
                d = lease.setdefault(
                    lid,
                    {
                        "first": _event_at(e),
                        "enq": 0,
                        "def": 0,
                        "landed": 0,
                        "last_landed": "",
                        "why": "",
                        "settled": False,
                        "same": 0,
                    },
                )
                d["enq"] += 1
                d["settled"] = False
        elif kind == "start":
            if n in entries:
                started.add(n)
            starts.append((i, n))
        elif kind in ("deferred", "landed") and e.get("id") in lease:
            d = lease[e["id"]]
            if kind == "deferred":
                d["def"] += 1
                d["why"] = str(e.get("why") or "")
            else:
                d["landed"] += 1
                d["last_landed"] = _event_at(e)
                d["settled"] = True
    open_ids = {k: v for k, v in lease.items() if not v["settled"]}
    sink.out(
        "Enqueues at the same lease head as the lease's previous enqueue: %d (%d of %d lease enqueue(s) record no head: the enqueue row carries `heads` or `head` only when the queue writer records it)."
        % (same_head, headless, enqueued)
    )
    sink.numbers["enqueues_at_same_head"] = same_head
    sink.out("Leases with no landed event after their last enqueue (%d):" % len(open_ids))
    sink.out(
        "| Lease | First enqueue | Enqueued | Same head | Deferred | Landed | Last landed | Last deferral reason |"
    )
    sink.out("|---|---|---|---|---|---|---|---|")
    for lid, d in sorted(open_ids.items(), key=lambda kv: kv[1]["first"]):
        sink.out(
            "| %s | %s | %d | %d | %d | %d | %s | %s |"
            % (
                lid,
                d["first"],
                d["enq"],
                d["same"],
                d["def"],
                d["landed"],
                d["last_landed"] or "-",
                cell(d["why"] or "-", 100),
            )
        )
    sink.numbers["leases_unsettled"] = len(open_ids)
    never = {n: v for n, v in entries.items() if n not in started}
    sink.out("")
    sink.out("Queue entries enqueued and never started (%d):" % len(never))
    sink.out("| Entry | Leases | Age | Batch starts since |")
    sink.out("|---|---|---|---|")
    for n, v in sorted(never.items(), key=lambda kv: kv[1]["idx"]):
        age = _age_min(_iso(v["at"]), now)
        since = sum(1 for idx, _n in starts if idx > v["idx"])
        sink.out(
            "| %s | %s | %s | %d |"
            % (n, cell(" ".join(v["ids"]), 60), "? min" if age is None else "%d min" % age, since)
        )
    sink.numbers["entries_never_started"] = len(never)


def slice_landing_logs(
    sink: Sink, folder: pathlib.Path, newest: int = 6, per_file: int = 25
) -> None:
    """The outcome lines (batch, landed, deferred, unjudged, red, red-delta, apply-ticks) of the newest `newest` numbered land-queue logs, each prefixed with its file name."""
    try:
        logs = sorted(
            (p for p in folder.iterdir() if LANDING_LOG.match(p.name)),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )[:newest]
    except OSError as exc:
        sink.out("%s does not read: %s" % (folder, exc))
        return
    if not logs:
        sink.out("no numbered landing log under %s" % folder)
        return
    unjudged = red = 0
    for p in logs:
        sink.check()
        try:
            lines = p.read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError as exc:
            sink.out("%s: does not read: %s" % (p.name, exc))
            continue
        hits = [ln for ln in lines if OUTCOME_LINE.match(ln)]
        unjudged += sum(ln.startswith("unjudged") for ln in hits)
        red += sum(ln.startswith("red") for ln in hits)
        sink.out("%s (%s, %d outcome lines):" % (p.name, _utc(p.stat().st_mtime), len(hits)))
        for ln in hits[:per_file]:
            sink.out("    %s: %s" % (p.name, cell(ln, 220)))
        if len(hits) > per_file:
            sink.out("    %s: +%d more outcome lines" % (p.name, len(hits) - per_file))
    sink.numbers["unjudged_lines"] = unjudged
    sink.numbers["red_lines"] = red


FIXTURE_SESSIONS = ("0000cafe", "cafe0000", "idx")


def _session_kind(session: str, me: str) -> str:
    """`mine` (the `me` prefix), `fixture` (a test id), `none` (no session field) or `other`; with no `me` every real session counts as `mine`."""
    if not session:
        return "none"
    if session.startswith(FIXTURE_SESSIONS):
        return "fixture"
    return "mine" if not me or session.startswith(me) else "other"


def slice_hook_refusals(
    sink: Sink, folder: pathlib.Path, now: datetime.datetime, me: str = ""
) -> None:
    """Refusals per guard of the hook chain ledger (`dispatch.py` LEDGER_REL and its rotated `chains-*.jsonl` files written in the last 7 days) over 24 h and 7 d, with the guards cut off at their budget and the ones that crashed. The guard ranking counts only the rows whose `session` field starts with `me` (every real session when `me` is empty); one line gives the refusal totals of the other sessions, of rows with no session, and of fixture ids (`FIXTURE_SESSIONS`). The timeout and crash table reads every row. The Stop hook's own `stop` rows are skipped."""
    day, week = _cut_iso(now, 1), _cut_iso(now, 7)
    try:
        files = sorted(
            (
                p
                for p in folder.glob("chains*.jsonl")
                if p.stat().st_mtime >= now.timestamp() - 7 * DAY_S
            ),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
    except OSError as exc:
        sink.out("%s does not read: %s" % (folder, exc))
        return
    if not files:
        sink.out("no chain ledger under %s written in the last 7 days" % folder)
        return
    ref: dict[tuple[str, str], list] = {}
    other: dict[tuple[str, str], list[int]] = collections.defaultdict(lambda: [0, 0])
    split: collections.Counter[str] = collections.Counter()
    oldest, rows_read = "", 0
    for p in files:
        rows, _bad = _read_jsonl(sink, p)
        for e in rows:
            ts = str(e.get("ts") or "")
            if e.get("chain") == "stop" or ts < week:
                continue
            rows_read += 1
            oldest = min(oldest or ts, ts)
            kind = _session_kind(str(e.get("session") or ""), me)
            if e.get("refused_by"):
                split[kind] += 1
            if e.get("refused_by") and kind == "mine":
                r = ref.setdefault((str(e["refused_by"]), str(e.get("chain"))), [0, 0, ""])
                r[0] += ts >= day
                r[1] += 1
                r[2] = max(r[2], ts)
            for t in e.get("timed_out") or ():
                other[("timed out", str(t[0] if isinstance(t, list) else t))][ts < day] += 1
            for c in e.get("crashed") or ():
                other[("crashed", str(c))][ts < day] += 1
    sink.out(
        "%d chain rows since %s across %s:"
        % (rows_read, oldest or "?", ", ".join(p.name for p in files))
    )
    sink.out(
        "Refusals in 7 d by session: this session %d, other sessions %d, no session %d, fixture ids %d."
        % (split["mine"], split["other"], split["none"], split["fixture"])
    )
    sink.out("| Guard | Chain | Refusals 24 h | Refusals 7 d | Last |")
    sink.out("|---|---|---|---|---|")
    for (g, ch), (a, b, last) in sorted(ref.items(), key=lambda kv: -kv[1][1])[:30]:
        sink.out("| %s | %s | %d | %d | %s |" % (g, ch, a, b, last))
    if other:
        sink.out("")
        sink.out("| Kind | Guard | 24 h | Older, within 7 d |")
        sink.out("|---|---|---|---|")
        for (kind, g), (a, b) in sorted(other.items(), key=lambda kv: -sum(kv[1])):
            sink.out("| %s | %s | %d | %d |" % (kind, g, a, b))
    sink.numbers["refusals_24h"] = sum(v[0] for v in ref.values())
    sink.numbers["guard_timeouts_24h"] = sum(
        v[0] for (k, _g), v in other.items() if k == "timed out"
    )


def _age_min(then: datetime.datetime | None, now: datetime.datetime) -> int | None:
    return None if then is None else int((now - then).total_seconds() // 60)


def slice_receipts(sink: Sink, trees, now: datetime.datetime) -> None:
    """Age, branch, head, exit code and failed-gate count of each tree's ci:quick push receipt (`.ci/cache/prepush-receipt.json`)."""
    sink.out("| Tree | Age | Branch | Head | Exit | Failed | Advances |")
    sink.out("|---|---|---|---|---|---|---|")
    first = True
    for tree in trees:
        sink.check()
        p = pathlib.Path(tree) / RECEIPT_REL
        try:
            r = json.loads(p.read_text(encoding="utf-8"))
        except FileNotFoundError:
            sink.out("| %s | no receipt | | | | | |" % tree)
            continue
        except (OSError, ValueError) as exc:
            sink.out("| %s | does not read: %s | | | | | |" % (tree, cell(str(exc), 60)))
            continue
        age = _age_min(_iso(r.get("finishedAt") or ""), now)
        sink.out(
            "| %s | %s | %s | %s | %s | %d | %d |"
            % (
                tree,
                "?" if age is None else fmt_age(age),
                r.get("branch", "?"),
                str(r.get("head") or "?")[:12],
                r.get("exitCode", "?"),
                len(r.get("failed") or ()),
                len(r.get("advances") or ()),
            )
        )
        if first and age is not None:
            sink.numbers["receipt_age_min"] = age
        first = False


def _run_head(rows: list[dict], mtime: float, receipt: tuple[float, str] | None) -> str:
    """The 12-character tree head a ci:quick run started on: the `head` its run-start (or run-end) event names, else the head of the tree's latest receipt when that receipt was finished within RECEIPT_MATCH_S of the stream's last write (the receipt does not name its run, so that head is inferred and carries a trailing `~`), else `?`."""
    for e in rows:
        if e.get("ev") in ("run-start", "run-end") and isinstance(e.get("head"), str) and e["head"]:
            return e["head"][:12]
    if receipt and abs(receipt[0] - mtime) <= RECEIPT_MATCH_S:
        return receipt[1][:12] + "~"
    return "?"


def _receipt_head(tree) -> tuple[float, str] | None:
    """(finishedAt epoch, head) of a tree's latest pre-push receipt, or None when it does not read."""
    try:
        r = json.loads((pathlib.Path(tree) / RECEIPT_REL).read_text(encoding="utf-8"))
        at = _iso(str(r.get("finishedAt") or ""))
        head = r.get("head")
    except (OSError, ValueError, AttributeError):
        return None
    return (at.timestamp(), head) if at and isinstance(head, str) and head else None


def slice_ci_quick_runs(sink: Sink, trees, now: datetime.datetime, newest: int = 5) -> None:
    """The newest `newest` ci:quick event streams per tree (`.ci/cache/ci-quick-events/*.jsonl`): run id, age, and the run-end line's exit, receipt, red count and reason, or the last event when no run-end was written."""
    sink.out("| Tree | Run | Head | Age | Exit | Receipt | Reds | Why |")
    sink.out("|---|---|---|---|---|---|---|---|")
    first = True
    receipt_of = {str(t): _receipt_head(t) for t in trees}
    for tree in trees:
        folder = pathlib.Path(tree) / CIQ_EVENTS_REL
        try:
            runs = sorted(folder.glob("*.jsonl"), key=lambda p: p.stat().st_mtime, reverse=True)
        except OSError as exc:
            sink.out("| %s | does not read: %s | | | | | | |" % (tree, cell(str(exc), 60)))
            continue
        for p in runs[:newest]:
            sink.check()
            rows, _bad = _read_jsonl(sink, p)
            end = next((e for e in reversed(rows) if e.get("ev") == "run-end"), None)
            age = fmt_age((now.timestamp() - p.stat().st_mtime) / 60.0)
            head = _run_head(rows, p.stat().st_mtime, receipt_of.get(str(tree)))
            if end is None:
                last = rows[-1].get("ev", "?") if rows else "none"
                sink.out(
                    "| %s | %s | %s | %s | | | | no run-end (killed or still running), last event %s |"
                    % (tree, p.stem, head, age, last)
                )
                continue
            sink.out(
                "| %s | %s | %s | %s | %s | %s | %d | %s |"
                % (
                    tree,
                    p.stem,
                    head,
                    age,
                    "?" if end.get("exit") is None else end["exit"],
                    end.get("receipt") or "?",
                    len(end.get("reds") or ()),
                    cell(end.get("why") or "", 80),
                )
            )
            if first:
                sink.numbers["ci_quick_last_exit"] = end.get("exit")
                first = False


def slice_unpushed(sink: Sink, root: pathlib.Path, now: datetime.datetime, runner=None) -> None:
    """Commits ahead of and behind the local `origin/<branch>` ref (as last fetched; nothing is fetched here) for the console and each submodule, with the age of that ref's tip."""
    runner = runner or run
    repos = ["."]
    rc, out = runner(
        ["git", "-C", str(root), "config", "-f", ".gitmodules", "--get-regexp", r"\.path$"],
        timeout=sink.left(),
    )
    if rc == 0:
        repos += [ln.split()[1] for ln in out.splitlines() if len(ln.split()) == 2]
    sink.out(
        "Read against the local origin/<branch> refs as last fetched; nothing is fetched here."
    )
    sink.out("| Repo | Branch | Unpushed | Behind origin | Pushed tip age |")
    sink.out("|---|---|---|---|---|")
    for repo in repos:
        sink.check()
        path = str(root / repo)
        rc, branch = runner(["git", "-C", path, "branch", "--show-current"], timeout=sink.left())
        branch = branch.strip()
        if rc != 0 or not branch:
            sink.out("| %s | (no branch) | | | |" % repo)
            continue
        rc, counts = runner(
            ["git", "-C", path, "rev-list", "--left-right", "--count", "origin/%s...HEAD" % branch],
            timeout=sink.left(),
        )
        if rc != 0:
            sink.out(
                "| %s | %s | origin/%s does not read: %s | | |"
                % (repo, branch, branch, cell(counts, 80))
            )
            continue
        behind, ahead = (int(x) for x in counts.split()[:2])
        rc, tip = runner(
            ["git", "-C", path, "log", "-1", "--format=%cI", "origin/%s" % branch],
            timeout=sink.left(),
        )
        age = _age_min(_iso(tip.strip()), now) if rc == 0 else None
        sink.out(
            "| %s | %s | %d | %d | %s |"
            % (repo, branch, ahead, behind, "?" if age is None else fmt_age(age))
        )
        if repo == ".":
            sink.numbers["unpushed_commits"] = ahead


def slice_rounds_vs_landings(
    sink: Sink,
    rounds: pathlib.Path,
    queue_log: pathlib.Path,
    now: datetime.datetime,
    days: int = 7,
) -> None:
    """Per UTC day: writers-now rounds (agent/ledgers/writers-now-rounds.jsonl) beside the land queue's enqueue, batch, landed and deferred events."""
    per: dict[str, list[int]] = collections.defaultdict(lambda: [0, 0, 0, 0, 0])
    col = {"enqueue": 1, "batch": 2, "landed": 3, "deferred": 4}
    for path, kind in ((rounds, "rounds"), (queue_log, "queue")):
        try:
            rows, _bad = _read_jsonl(sink, path)
        except OSError as exc:
            sink.out("%s does not read: %s" % (path, exc))
            continue
        for e in rows:
            d = _event_at(e)[:10]
            if kind == "rounds":
                per[d][0] += 1
            elif e.get("event") in col:
                per[d][col[e["event"]]] += 1
    sink.out("| Day (UTC) | Rounds | Enqueued | Batches | Landed | Deferred |")
    sink.out("|---|---|---|---|---|---|")
    for i in range(days):
        d = (now - datetime.timedelta(days=i)).strftime("%Y-%m-%d")
        sink.out("| %s | %s |" % (d, " | ".join(str(x) for x in per[d])))
    today = per[now.strftime("%Y-%m-%d")]
    sink.numbers["rounds_today"] = today[0]
    sink.numbers["landed_today"] = today[3]


def _line_count(path: pathlib.Path) -> int:
    n = 0
    with path.open("rb") as fh:
        while chunk := fh.read(1 << 20):
            n += chunk.count(b"\n")
    return n


def slice_ledgers(sink: Sink, folder: pathlib.Path, now: datetime.datetime) -> None:
    """Size, line count and last-write age of every file under agent/ledgers/, the quietest first."""
    try:
        files = [p for p in folder.iterdir() if p.is_file()]
    except OSError as exc:
        sink.out("%s does not read: %s" % (folder, exc))
        return
    rows = []
    for p in files:
        sink.check()
        st = p.stat()
        rows.append((st.st_mtime, p.name, st.st_size, _line_count(p)))
    sink.out("| Ledger | Bytes | Lines | Last write |")
    sink.out("|---|---|---|---|")
    for mtime, name, size, lines in sorted(rows):
        sink.out(
            "| %s | %d | %d | %s |" % (name, size, lines, fmt_age((now.timestamp() - mtime) / 60.0))
        )
    sink.numbers["ledgers_quiet_24h"] = sum(now.timestamp() - r[0] > DAY_S for r in rows)


def _counts(c: collections.Counter) -> str:
    return " ".join("%s:%d" % kv for kv in sorted(c.items())) or "-"


def slice_effort_outcomes(
    sink: Sink, outcomes: pathlib.Path, proposals: pathlib.Path, now: datetime.datetime
) -> None:
    """Per key of the effort-outcomes ledger: its rows over 24 h and 7 d, split by outcome and (7 d) by level, beside the newest row of the effort-proposals ledger that names the key (its kind, stamp and reason or direction)."""
    day, week = _cut_iso(now, 1), _cut_iso(now, 7)
    try:
        rows, _bad = _read_jsonl(sink, outcomes)
    except OSError as exc:
        sink.out("%s does not read: %s" % (outcomes, exc))
        return
    per: dict[str, dict] = {}
    for e in rows:
        at, key = _event_at(e), e.get("key")
        if not key or at < week:
            continue
        d = per.setdefault(
            str(key),
            {"d": collections.Counter(), "w": collections.Counter(), "lv": collections.Counter()},
        )
        out, lvl = str(e.get("outcome") or "?"), str(e.get("level") or "?")
        d["w"][out] += 1
        d["lv"][lvl] += 1
        if at >= day:
            d["d"][out] += 1
    newest: dict[str, dict] = {}
    try:
        prop, _bad2 = _read_jsonl(sink, proposals)
    except OSError as exc:
        prop = []
        sink.out("%s does not read: %s" % (proposals, exc))
    for e in prop:
        k = e.get("key")
        if k and (str(k) not in newest or _event_at(e) >= _event_at(newest[str(k)])):
            newest[str(k)] = e
    sink.out("| Key | 24 h | 7 d | Outcomes 24 h | Outcomes 7 d | Newest tuner row | Levels 7 d |")
    sink.out("|---|---|---|---|---|---|---|")
    for key, d in sorted(per.items(), key=lambda kv: (-sum(kv[1]["w"].values()), kv[0])):
        sink.check()
        t = newest.get(key)
        tuner = (
            "%s %s (%s)"
            % (
                t.get("kind"),
                _event_at(t),
                cell(str(t.get("reason") or t.get("direction") or "-"), 60),
            )
            if t
            else "none"
        )
        sink.out(
            "| %s | %d | %d | %s | %s | %s | %s |"
            % (
                key,
                sum(d["d"].values()),
                sum(d["w"].values()),
                _counts(d["d"]),
                _counts(d["w"]),
                tuner,
                _counts(d["lv"]),
            )
        )
    sink.numbers["effort_keys"] = len(per)
    sink.numbers["effort_outcomes_24h"] = sum(sum(d["d"].values()) for d in per.values())


def slice_command_text(
    sink: Sink, path: pathlib.Path, root: pathlib.Path, now: datetime.datetime, runner=None
) -> None:
    """The command file's last commit age and line count, and every repo path it cites in backticks that does not exist."""
    runner = runner or run
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        sink.out("%s does not read: %s" % (path, exc))
        return
    rc, out = runner(
        ["git", "-C", str(root), "log", "-1", "--format=%cI", "--", str(path)],
        timeout=sink.left(),
    )
    age = _age_min(_iso(out.strip()), now) if rc == 0 and out.strip() else None
    cited = sorted(set(CITED_PATH.findall(text)))
    missing = [c for c in cited if not (root / c).exists() and not any(root.glob(c))]
    sink.out(
        "%s: %d lines, last committed %s ago, %d repo paths cited, %d missing."
        % (
            path,
            len(text.splitlines()),
            "?" if age is None else fmt_age(age),
            len(cited),
            len(missing),
        )
    )
    for c in missing:
        sink.out("    MISSING: %s" % c)


def load_bank(path: pathlib.Path | None = None) -> tuple[dict, str]:
    path = path or BANK
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return {}, "%s does not read: %s" % (path, exc)
    if not isinstance(doc, dict) or not isinstance(doc.get("questions"), list):
        return {}, "%s holds no questions list" % path
    return doc, ""


def _qkey(q: dict) -> tuple:
    return (q.get("text"), q.get("group"), tuple(q.get("sources") or ()))


def bank_edits(base: dict, doc: dict) -> list[str]:
    """The edits of `doc` against `base`: a question added, retired, removed or changed (text, group or sources). A history change is no edit."""
    old = {q.get("id"): q for q in base.get("questions", ())}
    new = {q.get("id"): q for q in doc.get("questions", ())}
    retired = {q.get("id") for q in doc.get("retired", ())} - {
        q.get("id") for q in base.get("retired", ())
    }
    out = ["added %s" % i for i in new if i not in old]
    out += ["retired %s" % i for i in old if i not in new and i in retired]
    out += ["removed %s without retiring it" % i for i in old if i not in new and i not in retired]
    out += ["changed %s" % i for i in new if i in old and _qkey(new[i]) != _qkey(old[i])]
    return out


def bank_problems(doc: dict, base: dict | None = None) -> list[str]:
    """Every guard the bank breaks: fewer active questions than `guards.min_active`, a duplicate id, a question missing a field, a retirement with no reason or before `retire_after_runs_without_finding` runs without a finding, and (against `base`, the committed bank) more edits than `guards.max_edits_per_run` or a question removed without being retired."""
    g = doc.get("guards") or {}
    lo, cap = int(g.get("min_active", 20)), int(g.get("max_edits_per_run", 5))
    after = int(g.get("retire_after_runs_without_finding", 10))
    qs, retired = doc.get("questions") or [], doc.get("retired") or []
    out = []
    if len(qs) < lo:
        out.append("%d active questions, fewer than %d" % (len(qs), lo))
    ids = [q.get("id") for q in qs] + [q.get("id") for q in retired]
    dup = sorted({str(i) for i in ids if ids.count(i) > 1})
    if dup:
        out.append("duplicate id(s): %s" % " ".join(dup))
    for q in qs:
        miss = [k for k in ("id", "text", "group", "sources", "added") if not q.get(k)]
        if not isinstance(q.get("history"), dict):
            miss.append("history")
        if miss:
            out.append("%s lacks %s" % (q.get("id", "?"), ", ".join(miss)))
    base_retired = {q.get("id") for q in (base or {}).get("retired", ())}
    for q in retired:
        if not str(q.get("reason") or "").strip():
            out.append("retired %s has no reason" % q.get("id", "?"))
        since = int((q.get("history") or {}).get("since_finding", 0))
        if q.get("id") not in base_retired and since < after:
            out.append(
                "retired %s at since_finding %d, before %d runs without a finding"
                % (q.get("id", "?"), since, after)
            )
    if base is not None:
        edits = bank_edits(base, doc)
        if len(edits) > cap:
            out.append(
                "%d edits in one run, more than %d: %s" % (len(edits), cap, "; ".join(edits))
            )
        out += [e for e in edits if e.startswith("removed")]
    return out


def record_answers(doc: dict, answers: dict, today: str) -> tuple[dict, list[str]]:
    """The bank with each active question's history advanced by its verdict (`finding` resets `since_finding`, `nothing` and `unanswerable` add one to it), or the problems when an active question has no answer, an answer names no active question, or a verdict is unknown."""
    ids = [q.get("id") for q in doc.get("questions", ())]
    probs = ["no answer for %s" % i for i in ids if i not in answers]
    probs += [
        "%s: unknown verdict %r (one of %s)" % (i, v, ", ".join(VERDICTS))
        for i, v in answers.items()
        if v not in VERDICTS
    ]
    probs += ["%s is no active question" % i for i in answers if i not in ids]
    probs += [
        "%s holds a history that is no object" % q.get("id")
        for q in doc.get("questions", ())
        if not isinstance(q.get("history", {}), dict)
    ]
    if probs:
        return doc, probs
    out = json.loads(json.dumps(doc))
    for q in out["questions"]:
        h = q.setdefault("history", {})
        h["asked"] = int(h.get("asked", 0)) + 1
        h["findings"] = int(h.get("findings", 0))
        if answers[q["id"]] == "finding":
            h["findings"] += 1
            h["since_finding"] = 0
        else:
            h["since_finding"] = int(h.get("since_finding", 0)) + 1
        h["last_asked"] = today
    return out, []


def committed_bank(ref: str = "HEAD") -> tuple[dict | None, str]:
    """The bank as committed at `ref`; (None, "") when that commit does not hold the file yet."""
    rel = BANK.relative_to(ROOT).as_posix()
    rc, out = run(["git", "show", "%s:%s" % (ref, rel)])
    if rc != 0:
        absent = "does not exist" in out or "exists on disk" in out
        return None, "" if absent else "git show %s:%s failed: %s" % (ref, rel, cell(out, 160))
    try:
        return json.loads(out), ""
    except ValueError as exc:
        return None, "%s:%s does not parse: %s" % (ref, rel, exc)


def slice_question_bank(sink: Sink, path: pathlib.Path) -> None:
    """Every active question with its group, sources and history, the retired ones with their reasons, and the bank's guard problems."""
    doc, err = load_bank(path)
    if err:
        sink.out(err)
        return
    sink.out("| Id | Group | Question | Sources | Asked | Findings | Runs since a finding |")
    sink.out("|---|---|---|---|---|---|---|")
    for q in doc["questions"]:
        h = q.get("history") or {}
        sink.out(
            "| %s | %s | %s | %s | %s | %s | %s |"
            % (
                q.get("id"),
                q.get("group"),
                cell(q.get("text", ""), 120),
                " ".join(q.get("sources") or ()),
                h.get("asked", 0),
                h.get("findings", 0),
                h.get("since_finding", 0),
            )
        )
    unknown = sorted(
        {s for q in doc["questions"] for s in q.get("sources") or () if s not in SOURCES}
    )
    if unknown:
        sink.out("Sources no table or slice gathers yet: %s" % " ".join(unknown))
    for q in doc.get("retired") or ():
        sink.out(
            "Retired %s (%s): %s"
            % (q.get("id"), q.get("retired", "?"), cell(q.get("reason", ""), 160))
        )
    for p in bank_problems(doc):
        sink.out("BANK PROBLEM: %s" % p)
    sink.numbers["active_questions"] = len(doc["questions"])


def change_lines(prev: dict | None, numbers: dict) -> list[str]:
    """Each slice number now beside the last /r-unblock run's (from its `--mark-run` row), and the top fix that run named."""
    if not prev or not isinstance(prev.get("numbers"), dict):
        head = "no earlier run recorded numbers (a run marked with --mark-run stores them); every number below is new:"
        return [head] + ["| %s | - | %s | new |" % (k, v) for k, v in sorted(numbers.items())]
    old = prev["numbers"]
    out = [
        "Last run %s by %s, its top fix: %s"
        % (prev.get("at"), prev.get("me"), prev.get("top_fix") or "none named"),
        "| Number | Last run | Now | Delta |",
        "|---|---|---|---|",
    ]
    for k in sorted(set(old) | set(numbers)):
        a, b = old.get(k), numbers.get(k)
        if a is None:
            delta = "new"
        elif b is None:
            delta = "not read now"
        elif isinstance(a, int | float) and isinstance(b, int | float):
            delta = "%+d" % (b - a) if b != a else "0"
        else:
            delta = "changed" if a != b else "0"
        out.append(
            "| %s | %s | %s | %s |" % (k, "-" if a is None else a, "-" if b is None else b, delta)
        )
    return out


def slice_specs(
    main: pathlib.Path, now: datetime.datetime, me: str = ""
) -> list[tuple[str, object, float]]:
    """(name, fn(sink), limit seconds) of every raw slice, reading the main checkout `main` and its sibling trees."""
    common = main / ".git"
    trees = [main, main.parent / (main.name + "-landing"), main.parent / (main.name + "-proof")]
    qlog = common / "rediacc-land-queue.jsonl"
    return [
        ("land-queue-events", lambda s: slice_land_queue_events(s, qlog, now), 10.0),
        ("lease-history", lambda s: slice_lease_history(s, qlog, now), 10.0),
        ("landing-logs", lambda s: slice_landing_logs(s, common / "rediacc-land-queue"), 10.0),
        ("hook-refusals", lambda s: slice_hook_refusals(s, main / HOOK_LEDGER_REL, now, me), 25.0),
        ("receipts", lambda s: slice_receipts(s, trees, now), 10.0),
        ("ci-quick-runs", lambda s: slice_ci_quick_runs(s, trees, now), 10.0),
        ("unpushed", lambda s: slice_unpushed(s, main, now), 20.0),
        ("rounds-vs-landings", lambda s: slice_rounds_vs_landings(s, ROUNDS, qlog, now), 10.0),
        ("ledgers", lambda s: slice_ledgers(s, LEDGERS, now), 10.0),
        (
            "effort-outcomes",
            lambda s: slice_effort_outcomes(
                s,
                main / "agent" / "ledgers" / EFFORT_OUTCOMES_REL,
                main / "agent" / "ledgers" / EFFORT_PROPOSALS_REL,
                now,
            ),
            15.0,
        ),
        ("command-text", lambda s: slice_command_text(s, COMMAND, ROOT, now), 10.0),
        ("question-bank", lambda s: slice_question_bank(s, BANK), 5.0),
    ]


def gather_numbers(me: str = "") -> dict:
    """The numbers of every raw slice, read now, for `--mark-run` to store."""
    now = datetime.datetime.now(datetime.UTC)
    handles = [start_slice(n, f, lim) for n, f, lim in slice_specs(main_checkout(), now, me)]
    numbers: dict = {}
    for h in handles:
        numbers.update(collect(h)["numbers"])
    return numbers


def gather_table_numbers(me: str) -> dict:
    """The table sections' numbers (startable_boxes_held, stuck_items, stuck_leases, expired_land_leases, holds_starving, holds_releasable, boxes_done), read now for `--mark-run`: the section printers run with their output discarded, so the numbers are the ones a printed run shows. A table that cannot be read, or that prints no progress rows, leaves its numbers out."""
    TABLE_NUMBERS.clear()
    now = datetime.datetime.now(datetime.UTC)
    items, ierr = load_items()
    q, _qerr = queue()
    survey_path, text = latest_survey()
    with contextlib.redirect_stdout(io.StringIO()):
        if me and not ierr:
            print_live_targets(me, survey_path, text, items, now)
            print_stuck(me, items, q.get("state", {}) if q else {})
            print_expired_land(me, items, now)
            print_holds(me, items, now, q.get("state", {}) if q else {}, [])
    prog, perr = progress()
    if not perr and prog:
        TABLE_NUMBERS["boxes_done"] = sum(int(r["done"]) for r in prog)
    return dict(TABLE_NUMBERS)


def print_blindspot_history() -> None:
    print("## Blind-spot history (agent/ledgers/unblock-blindspots.jsonl, read-only)")
    rows, err = open_blindspots()
    if err:
        print(err)
    elif not rows:
        print("none open: every recorded blind spot names its fixed_by commit.")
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
            "%d entry(ies) still open from before the question bank; close one with --mark-fixed '<seen prefix>' <sha> once a slice or fix covers it."
            % len(rows)
        )
    print()


def print_slices(handles: list[dict], me: str) -> None:
    """Every raw slice as collected (a slice cut at its limit prints what it had and names the cut), then the change slice: every slice number beside the last marked run's."""
    numbers: dict = {}
    for h in handles:
        got = collect(h)
        numbers.update(got["numbers"])
        print("\n".join(slice_text(got)))
        print()
    numbers.update(TABLE_NUMBERS)
    print("## Slice change (the slice numbers now against the last run marked with --mark-run)")
    print("\n".join(change_lines(last_run(me), numbers)))
    print()


def bank_main(answers_src: str) -> int:
    """`--check-bank` (empty `answers_src`) and `--record-answers <file or ->`: the per-run history update, then the bank's guards against the bank committed at HEAD."""
    doc, err = load_bank()
    if err:
        print(err, file=sys.stderr)
        return 1
    if answers_src:
        try:
            raw = (
                sys.stdin.read()
                if answers_src == "-"
                else pathlib.Path(answers_src).read_text(encoding="utf-8")
            )
            answers = json.loads(raw)
        except (OSError, ValueError) as exc:
            print("the answers do not read: %s" % exc, file=sys.stderr)
            return 1
        if not isinstance(answers, dict):
            print('the answers are no {"<id>": "<verdict>"} object', file=sys.stderr)
            return 1
        today = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%d")
        doc, probs = record_answers(doc, answers, today)
        if probs:
            print("\n".join(probs), file=sys.stderr)
            return 1
        BANK.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")
        print("recorded %d answers in %s" % (len(answers), BANK.relative_to(ROOT)))
    base, berr = committed_bank()
    if berr:
        print(berr, file=sys.stderr)
        return 1
    probs = bank_problems(doc, base)
    edits = bank_edits(base, doc) if base else ["the bank is not committed yet"]
    print(
        "bank: %d active, %d retired; edits against HEAD: %s"
        % (len(doc["questions"]), len(doc.get("retired") or ()), "; ".join(edits) or "none")
    )
    for p in probs:
        print("BANK PROBLEM: %s" % p, file=sys.stderr)
    return 1 if probs else 0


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
        "--top-fix",
        default="",
        help="with --mark-run: the run's top fix, which the next run's change slice quotes",
    )
    ap.add_argument(
        "--check-bank",
        action="store_true",
        help="check the question bank's guards against the bank committed at HEAD and exit",
    )
    ap.add_argument(
        "--record-answers",
        metavar="FILE",
        default="",
        help='advance each question\'s history from {"<id>": "finding|nothing|unanswerable"} in FILE (- reads stdin), then check the bank, and exit',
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
        row = mark_run(
            a.me,
            numbers={**gather_numbers(a.me[:8]), **gather_table_numbers(a.me[:8])},
            top_fix=" ".join(a.top_fix.split()),
        )
        print(
            "marked /r-unblock run at %s for %s with %d numbers"
            % (row["at"], row["me"], len(row.get("numbers") or ()))
        )
        return 0
    if a.check_bank or a.record_answers:
        return bank_main(a.record_answers)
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
    # The two slow listings run on background threads while the other sections read; each is awaited where its table needs it. The raw slices start beside them, each on its own daemon thread under its own limit.
    slow_listings = (leases, queue)
    pool = concurrent.futures.ThreadPoolExecutor(len(slow_listings))
    f_leases, f_queue = (pool.submit(clocked, listing) for listing in slow_listings)
    slices = [start_slice(n, f, lim) for n, f, lim in slice_specs(main_checkout(), now, me)]
    timed("blind-spot history", print_blindspot_history)
    print_away()
    if me:
        run_row = last_run(me)
        print(
            "Last /r-unblock run of %s: %s (the starving-hold check stands down for 20 minutes after it; mark this run with --mark-run)."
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
    timed("box notes", print_stale_notes, items, now)
    timed("proof timings", print_proof_timings)
    (lrows, lerr), lsecs = f_leases.result()
    note_timing("worktree leases (background)", lsecs)
    if me and not ierr:
        timed("holds", print_holds, me, items, now, state, lrows)
    timed("worktree tables", print_worktree_tables, me, (lrows, lerr, q, qerr))
    timed("raw slices", print_slices, slices, me)
    pool.shutdown(wait=False)
    print("timing total: %.1fs" % (time.monotonic() - t_start))
    return 0


if __name__ == "__main__":
    sys.exit(main())
