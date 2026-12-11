"""Idle drill of one bench region's org executor (agent/plans/PLAN-sma-executor-cost.md, box EC4, Design 1).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.executor_idle_drill --region eu --origin URL --worker proxy-bench \\
        --chat-body chat.json --command-body command.json --approval-body approval.json [--wakes 20] [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.executor_idle_drill --recorded run.json [--json]

WHAT IT MEASURES. The seconds from the end of a chat turn to the container's stop line, the same after a command, whether an approval answered 3 minutes after it was issued still redeems, and the wake time of 20 stop-and-wake cycles (median and p90). The numbers decide whether the 45 s chat tail of Design 1 is safe to ship (a pause over 45 s pays a wake) and are rerun after EC2 deploys (box EC21).

THE VERDICT. The drill fails on: a missing stop line after the chat turn or the command, an approval that answers `AI_APPROVAL_UNKNOWN` (the card died with the container), and fewer wakes than asked.

THE STOP LINE. The `OrgExecutor` log line the drill reads is `org executor stop` with `reason=<why>` and, after EC5, `rssPeakMib=<n>`. `wrangler tail --format json` carries it in `logs[].message`.

THE BODIES. The chat, command and approval request bodies are files the caller supplies (a token and conversation id belong to the bench account), POSTed to `<origin>/v1/ai/chat` and `<origin>/v1/ai/approval`; the bearer is read from `REDIACC_EXECUTOR_TOKEN`, never argv. UNPROVEN UNTIL THE FIRST LIVE RUN: the pure functions below are what the unit test covers, the live driver is what the first live run proves.

Exit 0 verdict pass, 1 verdict fail, 2 refusal before any step.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import pathlib
import re
import statistics
import subprocess
import sys
import threading
import time
import urllib.error
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import https, wrangler

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Sequence

SELF = "rediacc_ci.ops.executor_idle_drill"
STOP_RE = re.compile(r"org executor stop(?:ped)?\b")
KV_RE = re.compile(r"(\w+)=(\S+)")
APPROVAL_UNKNOWN = "AI_APPROVAL_UNKNOWN"
APPROVAL_WAIT_S = 180
DEFAULT_WAKES = 20
BEARER_ENV = "REDIACC_EXECUTOR_TOKEN"
HTTP_ERROR = 400


class RefusedError(Exception):
    """A run that must stop before any step (exit 2)."""


def parse_tail(lines: Iterable[str]) -> list[dict]:
    """Events of `wrangler tail --format json` lines: `{at, message, fields}` with `at` in epoch seconds. A line that is not JSON, or has no logs, is skipped."""
    events: list[dict] = []
    for raw in lines:
        text = raw.strip()
        if not text.startswith("{"):
            continue
        try:
            row = json.loads(text)
        except ValueError:
            continue
        stamp = row.get("eventTimestamp", row.get("timestamp"))
        if not isinstance(stamp, int | float):
            continue
        for entry in row.get("logs") or []:
            parts = entry.get("message")
            message = " ".join(str(p) for p in parts) if isinstance(parts, list) else str(parts)
            events.append(
                {"at": stamp / 1000.0, "message": message, "fields": dict(KV_RE.findall(message))}
            )
    return events


def stop_events(events: Sequence[dict]) -> list[dict]:
    """The events that are an executor stop line."""
    return [e for e in events if STOP_RE.search(e["message"])]


def delay_to_stop(events: Sequence[dict], since: float) -> float | None:
    """Seconds from `since` to the first stop line at or after it, or None when none came."""
    later = [e["at"] for e in stop_events(events) if e["at"] >= since]
    return round(min(later) - since, 3) if later else None


def percentile(values: Sequence[float], pct: float) -> float:
    """Nearest-rank percentile of a non-empty list."""
    ordered = sorted(values)
    rank = max(1, math.ceil(pct / 100.0 * len(ordered)))
    return ordered[rank - 1]


def wake_stats(wakes: Sequence[float]) -> dict:
    """Median and p90 of the wake seconds."""
    if not wakes:
        return {"count": 0, "median_s": None, "p90_s": None}
    return {
        "count": len(wakes),
        "median_s": round(statistics.median(wakes), 3),
        "p90_s": round(percentile(wakes, 90), 3),
    }


def evaluate(run: dict, wakes_wanted: int = DEFAULT_WAKES) -> dict:
    """The verdict over one recorded run: `chat_stop_s`, `command_stop_s`, `approval` (`{waited_s, answer_code}`) and `wakes_s`."""
    failures: list[str] = []
    if run.get("chat_stop_s") is None:
        failures.append("no stop line after the chat turn")
    if run.get("command_stop_s") is None:
        failures.append("no stop line after the command")
    approval = run.get("approval") or {}
    if approval.get("answer_code") == APPROVAL_UNKNOWN:
        failures.append(
            "approval answered %s after %ss: the card died with the container"
            % (APPROVAL_UNKNOWN, approval.get("waited_s"))
        )
    elif not approval:
        failures.append("no approval answer recorded")
    elif approval.get("answer_code") != "OK":
        # Only an accepted answer passes: an error status names HTTP_<status>, and an error body names its own code.
        failures.append("approval was not accepted: %s" % approval.get("answer_code"))
    wakes = [w for w in run.get("wakes_s") or [] if w is not None]
    if len(wakes) < wakes_wanted:
        failures.append("%d of %d wakes measured" % (len(wakes), wakes_wanted))
    return {
        "verdict": "fail" if failures else "pass",
        "failures": failures,
        "chat_stop_s": run.get("chat_stop_s"),
        "command_stop_s": run.get("command_stop_s"),
        "approval": approval,
        "wake": wake_stats(wakes),
    }


class TailReader:
    """`wrangler tail <worker> --format json` in a child process, its lines collected on a thread."""

    def __init__(self, argv: Sequence[str]) -> None:
        self.lines: list[str] = []
        self.proc = subprocess.Popen(
            list(argv), stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True
        )
        self.thread = threading.Thread(target=self._pump, daemon=True)
        self.thread.start()

    def _pump(self) -> None:
        if self.proc.stdout is None:
            return
        for line in self.proc.stdout:
            self.lines.append(line)

    def events(self) -> list[dict]:
        """Every event the tail has delivered so far."""
        return parse_tail(list(self.lines))

    def close(self) -> None:
        """Stop the child."""
        self.proc.terminate()


def post(url: str, body_path: pathlib.Path, token: str, timeout: float = 120.0) -> tuple[int, dict]:
    """POST a body file; the answer's status and parsed JSON (an empty dict for a non-JSON body)."""
    request = https.build_request(
        url,
        data=body_path.read_bytes(),
        headers={"authorization": "Bearer " + token, "content-type": "application/json"},
        method="POST",
    )
    try:
        with https.urlopen(request, timeout=timeout) as answer:
            status, text = answer.status, answer.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as err:
        status, text = err.code, err.read().decode("utf-8", "replace")
    try:
        parsed = json.loads(text)
    except ValueError:
        parsed = {}
    return status, parsed if isinstance(parsed, dict) else {}


def approval_code(status: int, answer: dict) -> str:
    """The approval answer's code: the error code the body names, else `HTTP_<status>` for an error status (a non-JSON error body parses to {}), else OK."""
    error = answer.get("error")
    if not isinstance(error, dict):
        error = {}
    code = error.get("code") or answer.get("code")
    if code:
        return str(code)
    return "HTTP_%d" % status if status >= HTTP_ERROR else "OK"


def wait_for_stop(
    tail: TailReader, since: float, limit_s: float, sleep: Callable[[float], None] = time.sleep
) -> float | None:
    """Poll the tail until a stop line follows `since` or `limit_s` passes."""
    deadline = since + limit_s
    while time.time() < deadline:
        found = delay_to_stop(tail.events(), since)
        if found is not None:
            return found
        sleep(1.0)
    return delay_to_stop(tail.events(), since)


def live_run(args: argparse.Namespace) -> dict:
    """Drive the bench region and return the recorded run."""
    token = os.environ.get(BEARER_ENV, "")
    if not token:
        raise RefusedError("%s is not set" % BEARER_ENV)
    for path in (args.chat_body, args.command_body, args.approval_body):
        if not path.is_file():
            raise RefusedError("body file %s does not exist" % path)
    origin = args.origin.rstrip("/")
    tail = TailReader(
        wrangler.resolve(
            [*wrangler.ARGV, "tail", args.worker, "--format", "json"],
            paths.repo_root() / "workers" / "proxy",
        )
    )
    try:
        time.sleep(5.0)
        run: dict = {"region": args.region}
        post(origin + "/v1/ai/chat", args.chat_body, token)
        run["chat_stop_s"] = wait_for_stop(tail, time.time(), args.limit)
        post(origin + "/v1/ai/chat", args.command_body, token)
        run["command_stop_s"] = wait_for_stop(tail, time.time(), args.limit)
        # The approval: a turn that raises the card, a wait, then the answer.
        post(origin + "/v1/ai/chat", args.command_body, token)
        time.sleep(APPROVAL_WAIT_S)
        status, answer = post(origin + "/v1/ai/approval", args.approval_body, token)
        run["approval"] = {
            "waited_s": APPROVAL_WAIT_S,
            "answer_code": approval_code(status, answer),
        }
        wakes: list[float | None] = []
        for _ in range(args.wakes):
            if wait_for_stop(tail, time.time(), args.limit) is None:
                # No stop line before this wake: a timed request now would be warm, not a wake.
                wakes.append(None)
                continue
            began = time.time()
            status, _body = post(origin + "/v1/ai/chat", args.chat_body, token)
            wakes.append(round(time.time() - began, 3) if status < HTTP_ERROR else None)
        run["wakes_s"] = wakes
        return run
    finally:
        tail.close()


def render(result: dict, *, as_json: bool) -> str:
    """The result as one JSON line or a short table."""
    if as_json:
        return json.dumps(result, sort_keys=True)
    wake = result["wake"]
    rows = [
        "verdict   %s" % result["verdict"],
        "chat stop %s s" % result["chat_stop_s"],
        "cmd stop  %s s" % result["command_stop_s"],
        "approval  %s" % (result["approval"] or "none"),
        "wake      n=%s median=%s p90=%s" % (wake["count"], wake["median_s"], wake["p90_s"]),
    ]
    rows += ["FAIL      " + f for f in result["failures"]]
    return "\n".join(rows)


def main(argv: Sequence[str] | None = None) -> int:
    """Entry point."""
    parser = argparse.ArgumentParser(
        prog=SELF, description=(__doc__ or "").split("\n", maxsplit=1)[0]
    )
    parser.add_argument("--region", default="eu")
    parser.add_argument("--origin")
    parser.add_argument("--worker")
    parser.add_argument("--chat-body", type=pathlib.Path)
    parser.add_argument("--command-body", type=pathlib.Path)
    parser.add_argument("--approval-body", type=pathlib.Path)
    parser.add_argument("--wakes", type=int, default=DEFAULT_WAKES)
    parser.add_argument(
        "--limit", type=float, default=300.0, help="seconds to wait for a stop line"
    )
    parser.add_argument(
        "--recorded", type=pathlib.Path, help="evaluate a recorded run instead of driving one"
    )
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        if args.recorded:
            run = json.loads(args.recorded.read_text())
        else:
            names = ("origin", "worker", "chat_body", "command_body", "approval_body")
            missing = [n for n in names if getattr(args, n) is None]
            if missing:
                raise RefusedError("missing --" + ", --".join(m.replace("_", "-") for m in missing))
            run = live_run(args)
    except RefusedError as err:
        log.error("%s: refused: %s" % (SELF, err))
        return 2
    result = evaluate(run, args.wakes)
    sys.stdout.write(render(result, as_json=args.json) + "\n")
    return 0 if result["verdict"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
