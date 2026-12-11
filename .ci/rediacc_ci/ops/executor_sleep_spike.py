"""Sleep-while-streaming spike (agent/plans/PLAN-sma-executor-cost.md, box EC8, Design 4, ruling R51).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.executor_sleep_spike --recorded spike-inputs.json [--json]

THE QUESTION. Would the executor save enough by parking while the model streams (container asleep during a model wait, woken for the answer)? R51 sets the bar: the design joins the program only when the net saving per active HEAVY hour exceeds 40% after wake costs.

THE INPUTS, one JSON file recorded on bench (EC20 records them; the live collection is that box's run):

    {
      "wakes_s":  [3.1, 2.9, ...],                       // forced idle stop to usable session, 20 wakes
      "turns":    [{"state_bytes": 48211, "serialise_ms": 4.2}, ...],  // messages + result store + ledgers of recorded turns
      "tiers": {"premium": {"wait_s": 940, "awake_s": 1000, "waits": 31},
                "light":   {...}, "heavy": {...}}           // model-wait seconds, awake seconds, count of waits
    }

THE ARITHMETIC. Per active hour of a tier, the wait share is `wait_s / awake_s`. Parking every wait saves the whole wait and pays, per wait, one wake plus one state serialisation, both billed as awake time: `net = wait_per_hour - waits_per_hour * (wake_s + serialise_s)`, and the saving is `net / 3600`. The wake is the median of `wakes_s`; the p90 gives the pessimistic reading. The verdict is `pass` when HEAVY's median-based saving is over 40%, else `fail`; a negative net is a fail by the same rule, so a long wake kills the design however large the wait share.

THE SPIKE'S END. Delete this script and its test after EC20 records the verdict as a ruling row in agent/programs/small-model-ai/02-decisions.md. Exit 0 pass, 1 fail, 2 refusal.
"""

from __future__ import annotations

import argparse
import json
import pathlib
import statistics
import sys
from typing import TYPE_CHECKING, Any

from rediacc_ci import log
from rediacc_ci.ops import executor_idle_drill as idle

if TYPE_CHECKING:
    from collections.abc import Sequence

SELF = "rediacc_ci.ops.executor_sleep_spike"
BAR = 0.40
HOUR_S = 3600.0
TIERS = ("premium", "light", "heavy")


class SpikeError(Exception):
    """Inputs the arithmetic cannot use (exit 2)."""


def wait_share(tier: dict) -> float:
    """Model-wait share of the tier's awake time."""
    awake = float(tier.get("awake_s") or 0)
    if awake <= 0:
        raise SpikeError("a tier needs awake_s > 0")
    return float(tier.get("wait_s") or 0) / awake


def net_saving(tier: dict, wake_s: float, serialise_s: float) -> dict:
    """Seconds saved per active hour of `tier` by parking every wait, and that as a fraction of the hour."""
    awake = float(tier["awake_s"])
    share = wait_share(tier)
    waits_per_hour = float(tier.get("waits") or 0) / awake * HOUR_S
    wait_per_hour = share * HOUR_S
    cost = waits_per_hour * (wake_s + serialise_s)
    net = wait_per_hour - cost
    return {
        "wait_share": round(share, 4),
        "waits_per_hour": round(waits_per_hour, 2),
        "wait_s_per_hour": round(wait_per_hour, 1),
        "wake_cost_s_per_hour": round(cost, 1),
        "net_s_per_hour": round(net, 1),
        "net_saving": round(net / HOUR_S, 4),
    }


def state_stats(turns: Sequence[dict]) -> dict:
    """Parked-state size in bytes and serialisation time over the recorded turns."""
    sizes = [float(t["state_bytes"]) for t in turns]
    times = [float(t["serialise_ms"]) for t in turns]
    if not sizes:
        raise SpikeError("no recorded turns")
    return {
        "turns": len(sizes),
        "state_bytes_median": statistics.median(sizes),
        "state_bytes_max": max(sizes),
        "serialise_ms_median": statistics.median(times),
        "serialise_ms_max": max(times),
    }


def evaluate(data: dict) -> dict:
    """The spike's report and verdict over one recorded input."""
    wakes = [float(w) for w in data.get("wakes_s") or []]
    if not wakes:
        raise SpikeError("no wakes recorded")
    tiers = data.get("tiers") or {}
    missing = [t for t in TIERS if t not in tiers]
    if missing:
        raise SpikeError("missing tier(s): " + ", ".join(missing))
    state = state_stats(data.get("turns") or [])
    wake = idle.wake_stats(wakes)
    serialise_s = state["serialise_ms_median"] / 1000.0
    per_tier: dict[str, dict[str, Any]] = {
        name: {
            "wait_share": round(wait_share(tiers[name]), 4),
            "median": net_saving(tiers[name], wake["median_s"], serialise_s),
            "p90": net_saving(tiers[name], wake["p90_s"], serialise_s),
        }
        for name in TIERS
    }
    heavy = per_tier["heavy"]["median"]["net_saving"]
    return {
        "verdict": "pass" if heavy > BAR else "fail",
        "bar": BAR,
        "heavy_net_saving": heavy,
        "heavy_net_saving_p90": per_tier["heavy"]["p90"]["net_saving"],
        "wake": wake,
        "state": state,
        "tiers": per_tier,
    }


def render(result: dict) -> str:
    """A short table."""
    rows = [
        "wake      median=%ss p90=%ss (n=%d)"
        % (result["wake"]["median_s"], result["wake"]["p90_s"], result["wake"]["count"]),
        "state     median=%d B, max=%d B; serialise median=%.1f ms"
        % (
            result["state"]["state_bytes_median"],
            result["state"]["state_bytes_max"],
            result["state"]["serialise_ms_median"],
        ),
    ]
    for name, row in result["tiers"].items():
        rows.append(
            "%-9s wait share %.0f%%, net saving %.1f%% (p90 wake %.1f%%)"
            % (
                name,
                row["wait_share"] * 100,
                row["median"]["net_saving"] * 100,
                row["p90"]["net_saving"] * 100,
            )
        )
    rows.append(
        "verdict   %s: HEAVY net saving %.1f%% against the %.0f%% bar"
        % (result["verdict"], result["heavy_net_saving"] * 100, result["bar"] * 100)
    )
    return "\n".join(rows)


def main(argv: Sequence[str] | None = None) -> int:
    """Entry point."""
    parser = argparse.ArgumentParser(
        prog=SELF, description=(__doc__ or "").split("\n", maxsplit=1)[0]
    )
    parser.add_argument("--recorded", type=pathlib.Path, required=True)
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        result = evaluate(json.loads(args.recorded.read_text()))
    except (SpikeError, OSError, ValueError, KeyError) as err:
        log.error("%s: refused: %s" % (SELF, err))
        return 2
    sys.stdout.write((json.dumps(result, sort_keys=True) if args.json else render(result)) + "\n")
    return 0 if result["verdict"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
