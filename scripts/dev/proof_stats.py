"""The numbers the automatic proof runs are judged by: time per cycle, steps proven per hour, and quiet hours in which no proof ran.

Read-only but for `--record`. The sources are the proof cycle's step logs and command logs (`.ci/cache/proof-cycle/`), the live-proof ledger and the host's own CPU history (`sadf`). A source that cannot be read prints as unknown, never as 0.

`--record <improvement>` ends a proof cycle: it measures from the previous record to now, appends the numbers to `.ci/cache/proof-auto/cycles.jsonl` with the improvement that was live, and prints each number beside the previous one. `--history <n>` prints the last records.

Usage: python3 scripts/dev/proof_stats.py [--since <ISO8601Z>] [--until <ISO8601Z>] [--json | --record <improvement> | --history <n>]
"""

import argparse
import collections
import datetime
import json
import pathlib
import re
import shutil
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
UTC = datetime.UTC
# The detail text before the stamps is free prose, so only the line's tail is read.
STEP_RE = re.compile(r"^step (\S+) rc=(-?\d+) .*\bstart=(\S+Z) end=(\S+Z)\s*$")
COMMAND_RE = re.compile(r"^(\d{8}T\d{6}Z)-(.+)\.log$")
# The performance threads of this host (docs/workstation-resources.md); the panes run on others.
P_CORES = "0-15"
QUIET_BUSY = 30.0  # percent
SAMPLE_CAP = 1200  # seconds; a longer hole in the CPU history is not counted as quiet time


def stamp(text):
    """Epoch seconds of an ISO8601Z text."""
    when = datetime.datetime.fromisoformat(text)
    return (when if when.tzinfo else when.replace(tzinfo=UTC)).timestamp()


def cycles(cache, since, until):
    """One row per step log whose first step starts in the window: `start`, `end`, `red`. The lanes run in parallel, so a cycle's time is first start to last end, never the sum of its steps."""
    out = []
    for path in sorted(pathlib.Path(cache).glob("steps-*.log")):
        lines = path.read_text(errors="replace").splitlines()
        steps = [m for m in map(STEP_RE.match, lines) if m]
        if not steps:
            continue
        start = min(stamp(m[3]) for m in steps)
        if since <= start < until:
            end = max(stamp(m[4]) for m in steps)
            out.append({"start": start, "end": end, "red": any(m[2] != "0" for m in steps)})
    return out


def command_costs(cache, since, until):
    """Wall time per command the cycle ran, dearest first: the stamp in the log's name to its last write."""
    total: collections.defaultdict[str, list[float]] = collections.defaultdict(lambda: [0, 0.0])
    for path in pathlib.Path(cache).glob("*.log"):
        m = COMMAND_RE.match(path.name)
        if not m:
            continue
        start = datetime.datetime.strptime(m[1], "%Y%m%dT%H%M%SZ").replace(tzinfo=UTC).timestamp()
        if since <= start < until:
            total[m[2]][0] += 1
            total[m[2]][1] += max(0.0, path.stat().st_mtime - start)
    rows = [{"name": n, "runs": c, "minutes": round(s / 60, 1)} for n, (c, s) in total.items()]
    return sorted(rows, key=lambda r: -r["minutes"])


def proven(ledger, since, until):
    """When each step whose FIRST verified live row falls in the window was proven; a repeat proves nothing new."""
    first: dict[tuple, float] = {}
    for line in pathlib.Path(ledger).read_text().splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if row.get("status") != "VERIFIED" or row.get("tier") != "live" or not row.get("box"):
            continue
        key, when = (row["plan"], row["box"]), stamp(row["at"])
        first[key] = min(when, first.get(key, when))
    return sorted(when for when in first.values() if since <= when < until)


def cpu_samples(since, until):
    """`(epoch, percent busy)` of the performance cores per sample, or None when the host keeps no readable history."""
    if not shutil.which("sadf"):
        return None
    by_time = collections.defaultdict(list)
    day = datetime.datetime.fromtimestamp(since, UTC).astimezone().date()
    last = datetime.datetime.fromtimestamp(until, UTC).astimezone().date()
    while day <= last:
        name = pathlib.Path(f"/var/log/sysstat/sa{day:%d}")
        day += datetime.timedelta(days=1)
        if not name.exists():
            continue
        done = subprocess.run(
            ["sadf", "-dU", str(name), "--", "-u", "-P", P_CORES],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
        for line in done.stdout.splitlines():
            cols = line.split(";")
            if line.startswith("#") or len(cols) < 5 or not cols[2].isdigit():
                continue
            if since <= int(cols[2]) < until:
                by_time[int(cols[2])].append(100.0 - float(cols[-1]))
    return sorted((t, sum(v) / len(v)) for t, v in by_time.items()) or None


def quiet_seconds(samples, runs):
    """Seconds under QUIET_BUSY with no proof cycle running. A sample describes the stretch before it."""
    total = 0.0
    step = 600.0
    for i, (when, busy) in enumerate(samples):
        if i:
            step = min(when - samples[i - 1][0], SAMPLE_CAP)
        if busy >= QUIET_BUSY:
            continue
        begin = when - step
        covered = sum(max(0.0, min(when, r["end"]) - max(begin, r["start"])) for r in runs)
        total += max(0.0, step - covered)
    return total


CYCLES_REL = pathlib.PurePath(".ci", "cache", "proof-auto", "cycles.jsonl")
# What a record keeps and compares, in print order.
COMPARED = (
    "cycles",
    "red_cycles",
    "minutes_per_cycle",
    "proven",
    "proven_per_cycle_hour",
    "quiet_hours_without_proof",
)


def read_records(path):
    """The readable rows of the cycle record, oldest first."""
    rows: list[dict] = []
    try:
        lines = path.read_text().splitlines()
    except OSError:
        return rows
    for line in lines:
        try:
            rows.append(json.loads(line))
        except ValueError:
            continue
    return rows


def record(path, result, change):
    """Append this window's numbers and return them beside the previous record's."""
    before = (read_records(path) or [None])[-1]
    top = result["commands"][0] if result["commands"] else None
    row = {"since": result["since"], "at": result["until"], "change": change, "top_cost": top}
    row.update({key: result[key] for key in COMPARED})
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a") as out:
        out.write(json.dumps(row) + "\n")
    lines = ["recorded; live improvement: %s" % change]
    if before is None:
        return "\n".join(
            [*lines, "no earlier record to compare with", *(f"{k}: {row[k]}" for k in COMPARED)]
        )
    return "\n".join([*lines, *(f"{k}: {before.get(k)} -> {row[k]}" for k in COMPARED)])


def history(path, count):
    """One line per record, newest last."""
    rows = read_records(path)[-count:] if count > 0 else []
    if not rows:
        return "no cycle recorded yet"
    return "\n".join(
        f"{datetime.datetime.fromtimestamp(r['at'], UTC):%Y-%m-%dT%H:%MZ}  {r['minutes_per_cycle']} min per cycle, {r['proven']} proven, {r['red_cycles']} of {r['cycles']} red; improvement: {r['change']}"
        for r in rows
    )


def stats(cache, ledger, samples, since, until):
    runs = cycles(cache, since, until)
    minutes = sum(r["end"] - r["start"] for r in runs) / 60
    times = proven(ledger, since, until)
    count = len(times)
    in_cycles = sum(any(r["start"] <= t <= r["end"] for r in runs) for t in times)
    hours = (until - since) / 3600
    quiet = None if samples is None else round(quiet_seconds(samples, runs) / 3600, 1)
    return {
        "since": since,
        "until": until,
        "window_hours": round(hours, 1),
        "cycles": len(runs),
        "red_cycles": sum(r["red"] for r in runs),
        "cycle_minutes": round(minutes, 1),
        "minutes_per_cycle": round(minutes / len(runs), 1) if runs else None,
        "proven": count,
        "proven_by_cycles": in_cycles,
        "proven_per_cycle_hour": round(in_cycles / (minutes / 60), 2) if minutes else None,
        "proven_per_day": round(count / (hours / 24), 2) if hours else None,
        "quiet_hours_without_proof": quiet,
        "commands": command_costs(cache, since, until)[:8],
    }


def render(s):
    def show(value, unit=""):
        return "unknown" if value is None else f"{value}{unit}"

    def when(t):
        return datetime.datetime.fromtimestamp(t, UTC).strftime("%Y-%m-%dT%H:%MZ")

    per_cycle = show(s["minutes_per_cycle"], " min")
    lines = [
        f"proof stats {when(s['since'])} to {when(s['until'])} ({s['window_hours']} h)",
        f"cycles: {s['cycles']} ({s['red_cycles']} red), {s['cycle_minutes']} min in total, {per_cycle} per cycle",
        f"steps proven for the first time: {s['proven']}, {show(s['proven_per_day'])} per day; {s['proven_by_cycles']} of them by a cycle, {show(s['proven_per_cycle_hour'])} per cycle hour",
        f"quiet hours with no proof running (performance cores under {QUIET_BUSY:.0f}% busy): {show(s['quiet_hours_without_proof'])}",
        "dearest commands:",
    ]
    lines += [
        f"  {c['minutes']:7.1f} min  {c['runs']:3d} run(s)  {c['name']}" for c in s["commands"]
    ]
    return "\n".join(lines)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    now = datetime.datetime.now(UTC).timestamp()
    parser.add_argument(
        "--since",
        type=stamp,
        default=None,
        help="default: 4 days ago, or the previous record with --record",
    )
    parser.add_argument("--until", type=stamp, default=now, help="default: now")
    parser.add_argument("--root", type=pathlib.Path, default=ROOT, help="the main checkout")
    parser.add_argument("--json", action="store_true", help="print the numbers as JSON")
    parser.add_argument(
        "--record", metavar="IMPROVEMENT", help="end a proof cycle: append its numbers"
    )
    parser.add_argument("--history", type=int, metavar="N", help="print the last N recorded cycles")
    args = parser.parse_args(argv)
    path = args.root / CYCLES_REL
    if args.history is not None:
        print(history(path, args.history))
        return 0
    if args.since is None:
        earlier = read_records(path) if args.record is not None else []
        args.since = earlier[-1]["at"] if earlier else args.until - 4 * 86400
    cache = args.root / ".ci" / "cache" / "proof-cycle"
    if next(cache.glob("steps-*.log"), None) is None:
        print(
            "VACUOUS: no proof cycle log under %s, so there is nothing to count" % cache,
            file=sys.stderr,
        )
        return 2
    result = stats(
        cache,
        args.root / "agent" / "ledgers" / "live-proof.jsonl",
        cpu_samples(args.since, args.until),
        args.since,
        args.until,
    )
    if args.record is not None:
        print(record(path, result, args.record))
        return 0
    print(json.dumps(result, indent=2) if args.json else render(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
