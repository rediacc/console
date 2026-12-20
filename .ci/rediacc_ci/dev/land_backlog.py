"""One verdict for the whole pipeline: repair the tip, drain the queue, or build (agent/plans/PLAN-lease-backlog.md LB1).

WHY (2026-12-20). The disk filled to 0 MB with 163 lease trees and 89 leases set aside, while `/brief` printed prompts that started more code and the writers-now refill asked for writers whatever the queue held. Nothing read the queue and said "stop starting work, land what exists". This module is that reading, shared by `scripts/dev/brief_facts.py` (LB2) and the writers-now refill (LB3).

THE VERDICT, in order:
- `repair`: the green marker holds an open area, a check red on the tip; one red holds back every lease that touches its area, so fixing it frees the most work.
- `drain`: the set-aside leases reach DRAIN_SET_ASIDE, the open queue entries reach DRAIN_OPEN, or free disk falls under DISK_MIN_GB; landing what exists comes before starting anything new.
- `build`: none of those; new work may start.
- `unknown`: a read failed; it never reads as `build` to a caller that gates on it, and never as a reason to stop either (the caller decides; the refill treats it as before this plan).

Load is reported but decides nothing: it swings by the minute, and the queue's own floors raise it.
"""

from __future__ import annotations

import json
import os
import pathlib
import shutil
import subprocess
import sys
from typing import Any

from rediacc_ci.dev import land_delta, land_queue, worktree_land_run

# Set-aside leases at or past this many make the verdict `drain` (89 on the morning of 2026-12-20; the queue lands about 35 a day).
DRAIN_SET_ASIDE = 25
# Open queue entries (pending or running) at or past this many make the verdict `drain`.
DRAIN_OPEN = 30
# Free disk under this many GB makes the verdict `drain`: a lease tree with its dependencies costs about 4 GB, and floors write scratch output beside it.
DISK_MIN_GB = 60

VERDICTS = ("repair", "drain", "build", "unknown")


def _common_dir(root):
    out = subprocess.run(
        ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
        capture_output=True,
        text=True,
        check=False,
        timeout=30,
    )
    if out.returncode != 0 or not out.stdout.strip():
        raise RuntimeError(
            "git rev-parse --git-common-dir failed in %s: %s" % (root, out.stderr.strip())
        )
    return pathlib.Path(out.stdout.strip())


def read_state(root) -> dict[str, Any]:
    """The facts the verdict reads: `open` queue entries, `set_aside` leases, `areas` ({gate: area} red on the tip), `disk_free_gb`, `load1` and `cpus`. Raises when the queue or the marker cannot be read."""
    common = _common_dir(root)
    entries = land_queue.fold(common)
    open_n = sum(1 for e in entries.values() if e.get("state") in ("pending", "running"))
    set_aside = len(land_queue.deferred_leases(common))
    marker_path = common / worktree_land_run.GREEN_MARKER
    try:
        text = marker_path.read_text(encoding="utf-8")
    except FileNotFoundError:
        # No marker written yet: the tip's reds are unknown, not absent (review fc63d919.1).
        text = None
    areas = None if text is None else dict(land_delta.parse_marker(text).open_delta or {})
    usage = shutil.disk_usage(str(root))
    load1 = os.getloadavg()[0]
    return {
        "open": open_n,
        "set_aside": set_aside,
        "areas": areas,
        "disk_free_gb": round(usage.free / 1e9, 1),
        "load1": round(load1, 1),
        "cpus": os.cpu_count() or 0,
    }


def verdict(state) -> tuple[str, list[str]]:
    """`(verdict, reasons)` for the facts `state` (as `read_state` returns them); None reads as `unknown`."""
    if state is None:
        return "unknown", ["the pipeline state could not be read"]
    missing = [
        k
        for k in ("open", "set_aside", "disk_free_gb")
        if not isinstance(state.get(k), (int, float))
    ]
    if missing:
        # A partial state fails closed (review fc63d919.3): a field that was not read is not a healthy zero.
        return "unknown", ["the pipeline state lacks %s" % ", ".join(missing)]
    reasons = []
    if state["set_aside"] >= DRAIN_SET_ASIDE:
        reasons.append("%d leases set aside (limit %d)" % (state["set_aside"], DRAIN_SET_ASIDE))
    if state["open"] >= DRAIN_OPEN:
        reasons.append("%d queue entries open (limit %d)" % (state["open"], DRAIN_OPEN))
    if state["disk_free_gb"] < DISK_MIN_GB:
        reasons.append("%.1f GB disk free (floor %d)" % (state["disk_free_gb"], DISK_MIN_GB))
    areas = state.get("areas")
    if areas is None:
        # The green marker is missing, so a red on the tip cannot be ruled out: drain when a limit says so, else unknown, never build.
        if reasons:
            return "drain", reasons
        return "unknown", ["no green marker is written, so the checks red on the tip are unknown"]
    if areas:
        names = sorted(set(areas.values()))
        # The drain reasons ride along: a repair comes first, and the backlog it leaves still needs draining.
        head = "%d check(s) red on the tip hold area(s) %s: %s" % (
            len(areas),
            ", ".join(names),
            ", ".join(sorted(areas)),
        )
        return "repair", [head, *reasons]
    if reasons:
        return "drain", reasons
    return "build", []


def assess(root) -> dict[str, Any]:
    """`{"verdict", "reasons", "state", "error"}` for the checkout `root`; a read that raises answers `unknown` with the error named."""
    try:
        state = read_state(root)
    except (
        OSError,
        RuntimeError,
        ValueError,
        KeyError,
        TypeError,
        subprocess.SubprocessError,
    ) as exc:
        # A read failure names itself and never passes as `build`.
        return {
            "verdict": "unknown",
            "reasons": ["the pipeline state could not be read: %s: %s" % (type(exc).__name__, exc)],
            "state": None,
            "error": "%s: %s" % (type(exc).__name__, exc),
        }
    v, reasons = verdict(state)
    return {"verdict": v, "reasons": reasons, "state": state, "error": ""}


def render(result) -> str:
    """The one-line health summary and its reasons, for `/brief`."""
    s = result.get("state") or {}
    head = "pipeline: %s" % result["verdict"].upper()
    if s:
        # A missing green marker leaves the tip's reds unknown, so the line says so instead of a count (review b8de5213.1).
        areas = s.get("areas")
        tip = (
            "%d red area(s) on the tip" % len(set(areas.values()))
            if areas is not None
            else "tip reds unknown (no green marker)"
        )
        head += (
            " -- %d queue entries open, %d leases set aside, %s, %.1f GB disk free, load %.1f on %d cpus"
            % (
                s["open"],
                s["set_aside"],
                tip,
                s["disk_free_gb"],
                s["load1"],
                s["cpus"],
            )
        )
    lines = [head]
    lines += ["  why: %s" % r for r in result.get("reasons") or []]
    return "\n".join(lines)


def main(argv=None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    root = pathlib.Path(__file__).resolve().parents[3]
    result = assess(root)
    if "--json" in argv:
        print(json.dumps(result, sort_keys=True))
    else:
        print(render(result))
    return 0 if result["verdict"] != "unknown" else 1


if __name__ == "__main__":
    sys.exit(main())
