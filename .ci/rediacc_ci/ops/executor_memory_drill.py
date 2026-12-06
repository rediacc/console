"""Memory drill of one bench region's org executor (agent/plans/PLAN-sma-executor-cost.md, box EC6, Design 3).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.executor_memory_drill --region eu --conversations 1,2,6 \\
        --origin URL --worker proxy-bench --parent REPO --chat-body chat.json [--config eu-bench] [--out DIR] [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.executor_memory_drill --cleanup --parent REPO [--config eu-bench]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.executor_memory_drill --recorded runs.json [--json]

WHAT IT MEASURES. The peak resident memory of the executor's process tree (itself plus SSH, rsync and renet children) while N conversations run turns at once, read from the `rssPeakMib=<n>` field of the `org executor stop` line (EC5) through `wrangler tail`. One JSON object per N lands in `--out`, and the run prints the peak per N. EC7 right-sizes LIGHT from these numbers: the smallest custom size whose memory is at least 1.3 x the peak at the tier's conversation limit.

THE FORKS. Each N runs real `repo sync` and SSH reads, driven by the prompt in `--chat-body`, on a disposable fork `<parent>:memdrill-<stamp>-n<N>` that the run creates and removes (`rdc repo fork <parent> --tag ...`, `rdc repo delete <ref> --yes`). Forks are near-instant and constant-time, so one per N costs nothing. A fork a killed run left behind is a name carrying the `:memdrill-` marker: every run lists the config's repos first and removes each such fork before it makes its own, and `--cleanup` does only that.

THE BODY. `--chat-body` is a JSON file whose strings may carry `{conversationId}` and `{fork}`; each conversation gets its own id and the fork of its N. The bearer is read from `REDIACC_EXECUTOR_TOKEN`, never argv. UNPROVEN UNTIL THE FIRST LIVE RUN (box EC9): the pure functions are what the unit test covers; the `rdc` argv and the repo list parsing are what the first run proves.

THE VERDICT. A run fails when an N produced no stop line with a peak (the drill proved nothing for it) or a cleanup removal failed. Exit 0 pass, 1 fail, 2 refusal before any step.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
from concurrent.futures import ThreadPoolExecutor
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import wrangler
from rediacc_ci.ops import executor_idle_drill as idle

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

SELF = "rediacc_ci.ops.executor_memory_drill"
FORK_MARK = ":memdrill-"
FORK_RE = re.compile(r"[A-Za-z0-9_.@-]+%s[A-Za-z0-9_.-]+" % re.escape(FORK_MARK))
DEFAULT_CONVERSATIONS = (1, 2, 6)
STOP_WAIT_S = 600.0


def peaks_from_events(events: Sequence[dict]) -> list[int]:
    """The `rssPeakMib` of every stop line that carries one, in MiB."""
    peaks: list[int] = []
    for event in idle.stop_events(events):
        value = event["fields"].get("rssPeakMib")
        if value is not None and value.isdigit():
            peaks.append(int(value))
    return peaks


def leftover_forks(listing: str, parent: str) -> list[str]:
    """Drill forks of `parent` named in a `repo list` output (JSON or table: the names are found by their marker)."""
    found = {
        m
        for m in FORK_RE.findall(listing)
        if m.split(FORK_MARK, maxsplit=1)[0].split("@")[0] == parent
    }
    return sorted(found)


def cleanup_leftovers(
    list_repos: Callable[[], str], remove: Callable[[str], bool], parent: str
) -> dict:
    """Remove every drill fork the listing shows; `{removed, failed}`."""
    removed: list[str] = []
    failed: list[str] = []
    for ref in leftover_forks(list_repos(), parent):
        (removed if remove(ref) else failed).append(ref)
    return {"removed": removed, "failed": failed}


def summarise(per_n: dict[int, list[int]]) -> dict:
    """The result object per N: `{n, stop_lines, peak_mib}`; `peak_mib` is None when no stop line carried a peak."""
    return {
        str(n): {"n": n, "stop_lines": len(peaks), "peak_mib": max(peaks) if peaks else None}
        for n, peaks in sorted(per_n.items())
    }


def evaluate(per_n: dict[int, list[int]], cleanup: dict | None = None) -> dict:
    """The verdict: every N needs a stop line with a peak, and no cleanup removal may have failed."""
    failures = [
        "no stop line with rssPeakMib for N=%d" % n
        for n, peaks in sorted(per_n.items())
        if not peaks
    ]
    failures += [
        "could not remove leftover fork %s" % ref for ref in (cleanup or {}).get("failed", [])
    ]
    return {
        "verdict": "fail" if failures else "pass",
        "failures": failures,
        "results": summarise(per_n),
        "cleanup": cleanup or {"removed": [], "failed": []},
    }


def rdc_argv(config: str, *args: str) -> list[str]:
    """`./rdc.sh --config <config> <args>`, from the repository root."""
    return [str(paths.repo_root() / "rdc.sh"), "--config", config, *args]


def rdc_list(config: str) -> str:
    """The config's repo list as printed (stdout)."""
    done = subprocess.run(
        rdc_argv(config, "repo", "list"), capture_output=True, text=True, check=False
    )
    if done.returncode != 0:
        raise idle.RefusedError(
            "repo list rc=%d: %s" % (done.returncode, done.stderr.strip()[-200:])
        )
    return done.stdout


def rdc_ok(config: str, *args: str) -> bool:
    """Whether one `rdc` call exits 0."""
    return subprocess.run(rdc_argv(config, *args), capture_output=True, check=False).returncode == 0


def fill(template: object, values: dict[str, str]) -> object:
    """The body with `{conversationId}` and `{fork}` replaced in every string."""
    if isinstance(template, str):
        for key, value in values.items():
            template = template.replace("{%s}" % key, value)
        return template
    if isinstance(template, list):
        return [fill(item, values) for item in template]
    if isinstance(template, dict):
        return {key: fill(item, values) for key, item in template.items()}
    return template


def run_n(
    n: int, stamp: str, args: argparse.Namespace, tail: idle.TailReader, token: str
) -> list[int]:
    """One N: a fork, N conversations at once, the stop line's peaks, the fork removed."""
    tag = "memdrill-%s-n%d" % (stamp, n)
    fork = "%s:%s" % (args.parent, tag)
    if not rdc_ok(args.config, "repo", "fork", args.parent, "--tag", tag):
        raise idle.RefusedError("could not fork %s" % fork)
    try:
        template = json.loads(args.chat_body.read_text())
        since = time.time()
        with tempfile.TemporaryDirectory() as scratch, ThreadPoolExecutor(max_workers=n) as pool:
            bodies = []
            for index in range(n):
                body = fill(
                    template,
                    {"conversationId": "memdrill-%s-%d-%d" % (stamp, n, index), "fork": fork},
                )
                path = pathlib.Path(scratch) / ("body-%d.json" % index)
                path.write_text(json.dumps(body))
                bodies.append(path)
            list(
                pool.map(
                    lambda p: idle.post(args.origin.rstrip("/") + "/v1/ai/chat", p, token), bodies
                )
            )
        idle.wait_for_stop(tail, since, STOP_WAIT_S)
        return peaks_from_events([e for e in tail.events() if e["at"] >= since])
    finally:
        rdc_ok(args.config, "repo", "delete", fork, "--yes")


def live_run(args: argparse.Namespace) -> tuple[dict[int, list[int]], dict]:
    """Clean up, then drive every N; the peaks per N and the cleanup report."""
    token = os.environ.get(idle.BEARER_ENV, "")
    if not token:
        raise idle.RefusedError("%s is not set" % idle.BEARER_ENV)
    if args.chat_body is None or not args.chat_body.is_file():
        raise idle.RefusedError("--chat-body must name an existing file")
    cleanup = cleanup_leftovers(
        lambda: rdc_list(args.config),
        lambda ref: rdc_ok(args.config, "repo", "delete", ref, "--yes"),
        args.parent,
    )
    stamp = time.strftime("%Y%m%dT%H%M%S", time.gmtime())
    cwd = paths.repo_root() / "workers" / "proxy"
    tail = idle.TailReader([*wrangler.require(cwd), "tail", args.worker, "--format", "json"])
    per_n: dict[int, list[int]] = {}
    try:
        time.sleep(5.0)
        for n in args.conversations:
            per_n[n] = run_n(n, stamp, args, tail, token)
            if args.out:
                args.out.mkdir(parents=True, exist_ok=True)
                (args.out / ("memory-n%d.json" % n)).write_text(
                    json.dumps(summarise({n: per_n[n]})["%d" % n])
                )
    finally:
        tail.close()
    return per_n, cleanup


def parse_conversations(text: str) -> tuple[int, ...]:
    """`1,2,6` as a tuple of positive ints."""
    try:
        values = tuple(int(part) for part in text.split(",") if part.strip())
    except ValueError as err:
        raise idle.RefusedError("--conversations is a comma list of integers: %s" % text) from err
    if not values or any(v < 1 for v in values):
        raise idle.RefusedError("--conversations needs positive integers: %s" % text)
    return values


def main(argv: Sequence[str] | None = None) -> int:
    """Entry point."""
    parser = argparse.ArgumentParser(
        prog=SELF, description=(__doc__ or "").split("\n", maxsplit=1)[0]
    )
    parser.add_argument("--region", default="eu")
    parser.add_argument("--conversations", default=",".join(map(str, DEFAULT_CONVERSATIONS)))
    parser.add_argument("--origin")
    parser.add_argument("--worker")
    parser.add_argument("--parent")
    parser.add_argument("--config", default="eu-bench")
    parser.add_argument("--chat-body", type=pathlib.Path)
    parser.add_argument("--out", type=pathlib.Path)
    parser.add_argument("--cleanup", action="store_true", help="only remove leftover drill forks")
    parser.add_argument(
        "--recorded", type=pathlib.Path, help="evaluate recorded peaks ({N: [MiB, ...]})"
    )
    parser.add_argument("--json", action="store_true")
    args = parser.parse_args(argv)
    try:
        args.conversations = parse_conversations(args.conversations)
        cleanup = None
        if args.recorded:
            raw = json.loads(args.recorded.read_text())
            per_n = {int(n): [int(p) for p in peaks] for n, peaks in raw.items()}
        elif args.cleanup:
            if not args.parent:
                raise idle.RefusedError("--cleanup needs --parent")
            cleanup = cleanup_leftovers(
                lambda: rdc_list(args.config),
                lambda ref: rdc_ok(args.config, "repo", "delete", ref, "--yes"),
                args.parent,
            )
            per_n = {}
        else:
            missing = [n for n in ("origin", "worker", "parent") if getattr(args, n) is None]
            if missing:
                raise idle.RefusedError("missing --" + ", --".join(missing))
            per_n, cleanup = live_run(args)
    except idle.RefusedError as err:
        log.error("%s: refused: %s" % (SELF, err))
        return 2
    result = evaluate(per_n, cleanup)
    if args.json:
        sys.stdout.write(json.dumps(result, sort_keys=True) + "\n")
    else:
        for key, row in result["results"].items():
            sys.stdout.write(
                "N=%s peak=%s MiB stop_lines=%d\n" % (key, row["peak_mib"], row["stop_lines"])
            )
        sys.stdout.write("verdict %s\n" % result["verdict"])
        for failure in result["failures"]:
            sys.stdout.write("FAIL " + failure + "\n")
    return 0 if result["verdict"] == "pass" else 1


if __name__ == "__main__":
    sys.exit(main())
