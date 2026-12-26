"""The land-queue numbers PLAN-land-queue-speed.md is judged by, read from `<git-common-dir>/rediacc-land-queue.jsonl`.

An entry whose `done` event says `merged into entry <n>` rode another entry's batch, so it is not a batch of its own: counting it once per entry made the same batch look like several empty ones (on 2026-12-19 a first reading said 120 of 144 batches landed nothing; merged entries counted once, it was 30 of 55). Every batch number here counts the batch once, under the entry that ran it.

Usage: python3 scripts/dev/land_queue_stats.py [--since <ISO8601Z>] [--log <path>] [--json]
"""

import argparse
import collections
import datetime
import json
import pathlib
import re
import subprocess
import sys
from typing import Any

MERGED_RE = re.compile(r"^merged into entry \d+")
AREA_RE = re.compile(r"touches the open area (\S+?)(?:[ ,;(]|$)")
# Lines of a batch log that name a lease the batch did not land clean: its run left no verdict (`unjudged:`), a red held its ticks (`red:`), or its picks committed nothing.
WITHHELD_RE = re.compile(r"^(?:unjudged|red|withheld): lease (\S+?):", re.MULTILINE)
NO_COMMIT_RE = re.compile(r"^note: lease (\S+) landed no commit", re.MULTILINE)
GATES_RE = re.compile(r"^step gates rc=\d+ (\d+)s (\d+) gate\(s\)", re.MULTILINE)
SLOWEST_RE = re.compile(r"slowest gate:? (\S+) (\d+(?:\.\d+)?)s", re.IGNORECASE)
# The line LS2's floor receipt writes when the queue skips a lease's floor.
REUSED_EVENT = "floor-reused"


def distinct_deferrals(deferred):
    """`deferred` events with the unnumbered twins dropped: the queue writes some deferrals twice, once with `n: null` and once under the entry that deferred the lease, with the same lease and reason (2026-12-19: 40 of 147), so counting both inflated every deferral figure (worklist #bd70e762, PLAN-land-queue-speed-2.md QS8). An unnumbered event with no numbered twin is kept."""
    numbered = {(str(e.get("id")), str(e.get("why"))) for e in deferred if e.get("n") is not None}
    return [
        e
        for e in deferred
        if e.get("n") is not None or (str(e.get("id")), str(e.get("why"))) not in numbered
    ]


def default_log():
    """The queue log under this checkout's git common dir."""
    out = subprocess.run(
        ["git", "rev-parse", "--git-common-dir"], capture_output=True, text=True, check=True
    ).stdout.strip()
    return pathlib.Path(out).resolve() / "rediacc-land-queue.jsonl"


def read_events(path):
    """Every JSON object line of the log; a line that is not one is an error naming its number."""
    events = []
    for number, line in enumerate(pathlib.Path(path).read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            event = json.loads(line)
        except ValueError as exc:
            raise SystemExit("%s:%d: not a JSON line (%s)" % (path, number, exc)) from exc
        if not isinstance(event, dict):
            raise SystemExit("%s:%d: not a JSON object line" % (path, number))
        events.append(event)
    return events


def _time(stamp):
    return datetime.datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=datetime.UTC)


def deferral_class(why):
    """The class of one deferral reason, the classes the plan's Context counts."""
    why = why or ""
    if "open area" in why:
        return "open area"
    if "floor red" in why:
        return "floor red"
    if "needs-hand" in why or "hand resolution" in why:
        return "hand resolution"
    if "conflict" in why:
        return "pick conflict"
    if "picks are taken back" in why:
        return "picks taken back"
    if "Depends-On-Lease" in why:
        return "depends on a lease"
    if any(k in why for k in ("uncommitted", "staged", "dirty", "local changes")):
        return "dirty main checkout"
    return "other"


def default_logs_dir(log):
    """The batch logs sit in the directory named like the queue log without its suffix (`rediacc-land-queue/<n>.log`)."""
    return pathlib.Path(log).with_suffix("")


def read_batch_log(logs_dir, n):
    """What the batch log `<n>.log` says: the leases it did not land clean, its gate count and the slowest gate when it names one. None when the log is absent."""
    path = pathlib.Path(logs_dir) / ("%s.log" % n) if logs_dir else None
    if path is None or not path.is_file():
        return None
    text = path.read_text(encoding="utf-8", errors="replace")
    gates = GATES_RE.search(text)
    slow = SLOWEST_RE.search(text)
    return {
        "not_clean": set(WITHHELD_RE.findall(text)) | set(NO_COMMIT_RE.findall(text)),
        "no_commit": set(NO_COMMIT_RE.findall(text)),
        "gates": int(gates.group(2)) if gates else None,
        "slowest": "%s %ss" % slow.groups() if slow else None,
    }


def stats(events, since="", logs_dir=None):
    """The metrics of the window from `since` (an ISO prefix; empty takes all): the batches whose `done` falls in it, each read from all its events so its start before the window still counts, and the deferrals and reused floors recorded in it."""
    window = [e for e in events if str(e.get("at") or "") >= since]
    # A batch is read from all its events and counted when its `done` falls in the window, so a batch that started before `since` keeps its start (review 5e30117e.1).
    by_entry = collections.defaultdict(list)
    for e in events:
        by_entry[str(e.get("n"))].append(e)
    batches: list[dict[str, Any]] = []
    for n, rows in by_entry.items():
        done = [r for r in rows if r.get("event") == "done"]
        if not done or not any(r.get("event") == "batch" for r in rows):
            continue
        if str(done[-1].get("at") or "") < since:
            continue
        if MERGED_RE.match(str(done[-1].get("why") or "")):
            continue
        start = [r for r in rows if r.get("event") == "start"]
        minutes = (
            (_time(done[-1]["at"]) - _time(start[0]["at"])).total_seconds() / 60 if start else 0.0
        )
        picked = {str(r.get("id")) for r in rows if r.get("event") == "landed"}
        info = read_batch_log(logs_dir, n)
        clean = picked - info["not_clean"] if info else picked
        batches.append(
            {
                "n": n,
                "minutes": round(minutes, 1),
                "picks": len(picked),
                "landed": len(clean),
                "committed": len(picked - info["no_commit"] if info else picked),
                "gates": info["gates"] if info else None,
                "slowest_gate": info["slowest"] if info else None,
            }
        )
    picked_total = sum(b["picks"] for b in batches)
    landed_total = sum(b["landed"] for b in batches)
    batch_minutes = sum(b["minutes"] for b in batches)
    empty = [b for b in batches if b["committed"] == 0]
    # These batches put commits on the branch, and every lease of them was red or left without a verdict.
    none_clean = [b for b in batches if b["committed"] and b["landed"] == 0]
    deferred = distinct_deferrals([e for e in window if e.get("event") == "deferred"])
    per_lease = collections.Counter(str(e.get("id")) for e in deferred)
    areas = collections.defaultdict(list)
    for e in deferred:
        for area in AREA_RE.findall(str(e.get("why") or "")):
            areas[area].append(str(e.get("at") or ""))
    return {
        "since": since or None,
        "batches": len(batches),
        "batches_landing_nothing": len(empty),
        "hours_landing_nothing": round(sum(b["minutes"] for b in empty) / 60, 1),
        "batches_landing_none_clean": len(none_clean),
        "hours_landing_none_clean": round(sum(b["minutes"] for b in none_clean) / 60, 1),
        "batch_hours": round(batch_minutes / 60, 1),
        "leases_picked": picked_total,
        "leases_landed": landed_total,
        "per_batch": batches,
        "batch_minutes_per_landed_lease": round(batch_minutes / landed_total, 1)
        if landed_total
        else None,
        "deferrals": len(deferred),
        "deferrals_by_class": dict(
            collections.Counter(deferral_class(e.get("why")) for e in deferred).most_common()
        ),
        "leases_deferred": len(per_lease),
        "leases_deferred_3_or_more": sum(1 for v in per_lease.values() if v >= 3),
        "floor_runs_reused": sum(1 for e in window if e.get("event") == REUSED_EVENT),
        "areas": {
            a: {"deferrals": len(at), "first": min(at), "last": max(at)}
            for a, at in sorted(areas.items(), key=lambda kv: -len(kv[1]))
        },
    }


def render(s):
    lines = [
        "window: %s" % (s["since"] or "all"),
        "batches: %d, landing nothing: %d (%.1f of %.1f batch-hours), landing work but none clean: %d (%.1f)"
        % (
            s["batches"],
            s["batches_landing_nothing"],
            s["hours_landing_nothing"],
            s["batch_hours"],
            s["batches_landing_none_clean"],
            s["hours_landing_none_clean"],
        ),
        "leases picked: %d, landed clean: %d, batch-minutes per clean landing: %s"
        % (s["leases_picked"], s["leases_landed"], s["batch_minutes_per_landed_lease"]),
        "deferrals: %d over %d leases, %d leases deferred 3+ times"
        % (s["deferrals"], s["leases_deferred"], s["leases_deferred_3_or_more"]),
    ]
    lines += ["  %4d %s" % (v, k) for k, v in s["deferrals_by_class"].items()]
    lines.append("per batch (wall minutes, picks, clean, gates, slowest gate):")
    lines += [
        "  %s %7.1f %3d %3d %4s %s"
        % (
            b["n"],
            b["minutes"],
            b["picks"],
            b["landed"],
            b["gates"] or "-",
            b["slowest_gate"] or "-",
        )
        for b in s["per_batch"]
    ]
    lines.append("floor runs reused by receipt: %d" % s["floor_runs_reused"])
    lines.append("open areas by deferrals (first and last deferral they caused):")
    lines += [
        "  %4d %s %s .. %s" % (v["deferrals"], a, v["first"], v["last"])
        for a, v in list(s["areas"].items())[:10]
    ]
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--since", default="", help="ISO8601Z prefix; events before it are left out"
    )
    parser.add_argument(
        "--log", default=None, help="the queue log (default: under the git common dir)"
    )
    parser.add_argument(
        "--logs",
        default=None,
        help="the batch logs directory (default: the queue log's name without its suffix)",
    )
    parser.add_argument("--json", action="store_true", help="print the metrics as JSON")
    args = parser.parse_args(argv)
    log = args.log or default_log()
    result = stats(read_events(log), args.since, args.logs or default_logs_dir(log))
    print(json.dumps(result, indent=2) if args.json else render(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
