#!/usr/bin/env python3
"""Read-only tables for `/brief-tasks`: what is in flight, what holds finished work back, and how far the queue moves if it all lands.

    python3 scripts/dev/brief_tasks.py [--me <session prefix>]

Four tables, each from a source that already exists, nothing written:

1. Worktrees holding unlanded code (`./run.sh worktree leases`): the lease, how many commits wait, the plan boxes its commits serve (their `Plan-Box:` trailers), and its place in the land queue (`./run.sh worktree land --queue --status`).
2. Blockers: the finished worktrees grouped by what holds them (an open check area, a lease they depend on, a hand conflict resolution, a do-not-land hold, no queue entry).
3. Projection: the Promoted plans' done/total from `agent/plans/QUEUE.md` (the generated `queue:progress` block), and the same numbers if every queued worktree that names a box of that plan lands.
4. Tasks in flight: this session's `[>]` worklist items (`agent/worklist/<me>.jsonl`), each with its worker: a live agent, or a worktree waiting to land.

A source that cannot be read prints a line saying so and its table is skipped; the other tables still print.
"""

from __future__ import annotations

import argparse
import collections
import datetime
import json
import pathlib
import re
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
TIMEOUT_S = 240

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


def run(cmd: list[str]) -> tuple[int, str]:
    try:
        done = subprocess.run(
            cmd, cwd=ROOT, capture_output=True, text=True, timeout=TIMEOUT_S, check=False
        )
    except subprocess.TimeoutExpired:
        return 124, ""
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
    rc, out = run(["./run.sh", "worktree", "leases"])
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
        rows.append(
            {
                "id": m.group("id"),
                "owner": m.group("owner"),
                "commits": commits,
                "boxes": boxes,
                "held": h.group("why").strip() if h else "",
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


def open_boxes() -> tuple[dict[str, set[str]], str]:
    """Each plan's open box signatures from .ci/config/plan-boxes.json, keyed by plan file name."""
    path = ROOT / ".ci" / "config" / "plan-boxes.json"
    try:
        plans = json.loads(path.read_text(encoding="utf-8"))["plans"]
    except (OSError, ValueError, KeyError) as exc:
        return {}, "plan-boxes.json could not be read (%s): the projection counts no box" % exc
    return {pathlib.PurePath(k).name: set(v.get("open_sigs") or ()) for k, v in plans.items()}, ""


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


def cell(s: str, n: int) -> str:
    s = " ".join(str(s).split()).replace("|", "/")
    return s if len(s) <= n else s[: n - 1] + "…"


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--me", default="", help="session prefix whose in-flight items to list")
    a = ap.parse_args(argv)

    lrows, lerr = leases()
    q, qerr = queue()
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
                    cell(" ".join(short(i, a.me) for i in sorted(ids)), 80),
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

    if a.me:
        print("## Tasks in flight for %s" % a.me)
        trows, terr = tasks(a.me)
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
    return 0


if __name__ == "__main__":
    sys.exit(main())
