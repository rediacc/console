"""Retry a GitHub read through `gh` on a TRANSIENT failure only.

WHY NOT `ghx.gh(attempts=3)`: that retries on ANY non-zero exit (so a 404 or an auth failure costs the full backoff) and its 2 s / 4 s schedule spans six seconds, shorter than a typical GitHub 5xx blip. On 2026-10-06 `check:ci-budget-freshness` failed CI job 112158906504 (run 37429940875) on `gh: Server Error (HTTP 502)` for `.../actions/runs/37247747390/jobs`, after the three immediate attempts all landed inside one outage.

THE POLICY: a failure is retried when its output names a server-side or connection fault (`is_transient`); a 4xx, an auth failure, a rate limit, a timeout and any other failure raise at once. Three attempts, 5 s then 15 s between them. A call that never succeeds returns its LAST `GhResult`, so the caller's `.stdout`/`.json()` raises the typed error naming the final failure.

THE SEAM: `runner` is the one-attempt `gh` call (default `ghx.gh`, looked up at call time) and `sleep` is injectable; tests pass fakes and never touch the network.
"""

from __future__ import annotations

import re
import sys
import time
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, proc
from rediacc_ci.core import ghx

if TYPE_CHECKING:
    from collections.abc import Callable

ATTEMPTS = 3
DELAY_S = 5.0
FACTOR = 3.0

# `gh: Server Error (HTTP 502)` is gh's own rendering of any 5xx; the rest are the connection-level faults gh prints verbatim. `stream error` is the 2026-09-27 HTTP/2 CANCEL a budget refresh died on once.
_TRANSIENT_RE = re.compile(
    r"http 5\d\d|server error|bad gateway|service unavailable|gateway time-?out"
    r"|connection reset|stream error|unexpected eof|connection refused|tls handshake timeout|error connecting to",
    re.IGNORECASE,
)


def is_transient(stderr: str) -> bool:
    """True when `stderr` names a 5xx or a connection-level fault. 4xx text never matches."""
    return _TRANSIENT_RE.search(stderr or "") is not None


def retry_transient[T](
    call: Callable[[], T],
    failure_text: Callable[[T], str | None],
    *,
    attempts: int = ATTEMPTS,
    sleep: Callable[[float], None] | None = None,
) -> T:
    """Run `call()` until `failure_text(result)` is None (success) or names a non-transient failure, backing off between transient ones. Returns the last result."""

    nap = sleep or time.sleep
    schedule = proc.backoff_delays(attempts, DELAY_S, FACTOR)
    result = call()
    for pause in schedule:
        text = failure_text(result)
        if text is None or not is_transient(text):
            break
        nap(pause)
        result = call()
    return result


# What a call cut off by its own timeout reads as. gh prints nothing when it is killed, so without this the failure text was "failed", which matches no transient pattern, and the call was never retried: on 2026-10-13 two pre-push runs in a row lost check:ci-budget-freshness to one `gh api .../jobs` call that exceeded 30 s while the lane held every core.
TIMED_OUT_TEXT = "gateway timeout: gh did not answer within its time limit"


def _failure_text(result: ghx.GhResult) -> str | None:
    """None for success, else the text `is_transient` judges. A timeout is transient whatever gh printed before it was killed."""
    if result.ok:
        return None
    if result.failure == ghx.FAILURE_TIMED_OUT:
        return TIMED_OUT_TEXT
    return result.stderr or "failed"


def gh(
    args: list[str],
    *,
    env: dict[str, str] | None = None,
    repo: str | None = None,
    timeout: float | None = None,
    attempts: int = ATTEMPTS,
    sleep: Callable[[float], None] | None = None,
    runner: Callable[..., ghx.GhResult] | None = None,
) -> ghx.GhResult:
    """`gh <args>` with transient retry. Never raises for a non-zero exit; read `.stdout`/`.json()`. `env` reaches gh unchanged (review_budget passes a token). `repo` and `timeout` pass through to ghx.gh (PLAN-gh-retry G0): a call site that resolves `{owner}/{repo}` names the repo, and an artifact download needs more than ghx's 30 s default. Only the arguments a caller sets are passed, so a test runner that predates them still fits."""
    run = runner or ghx.gh
    extra: dict[str, Any] = {}
    if repo is not None:
        extra["repo"] = repo
    if timeout is not None:
        extra["timeout"] = timeout
    return retry_transient(
        lambda: run(args, env=env, attempts=1, **extra),
        _failure_text,
        attempts=attempts,
        sleep=sleep,
    )


def api_json(
    path: str,
    *,
    attempts: int = ATTEMPTS,
    sleep: Callable[[float], None] | None = None,
    runner: Callable[..., ghx.GhResult] | None = None,
) -> Any:
    """`gh api <path>`, retried on transient failure, then parsed. Raises the typed `ghx` error on failure."""
    return gh(["api", path], attempts=attempts, sleep=sleep, runner=runner).json()


USAGE = "usage: PYTHONPATH=.ci python3 -m rediacc_ci.core.gh_retry <what> -- <gh args...>"


def main(
    argv: list[str] | None = None,
    *,
    runner: Callable[..., ghx.GhResult] | None = None,
    sleep: Callable[[float], None] | None = None,
) -> int:
    """The shell-facing verb: `gh <args>` retried on a transient failure, its stdout printed on success.

    SUCCESS prints stdout with trailing newlines stripped (what `$(...)` would keep) and exits 0. Each transient retry logs one warn line naming `<what>`. A failure that is not transient, or the last transient one, logs `<what>: gh failed after N attempts (last exit RC).`, then gh's stderr indented four spaces on stderr, and exits 1: the caller sees `release not found` in that stderr and decides for itself.

    This replaces `gh_retry` in `.ci/scripts/lib/common.sh`, which retried every failure blindly three times (a "release not found" cost nine seconds) and could not tell a 404 from an outage.
    """
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) < 3 or args[1] != "--":
        print(USAGE, file=sys.stderr)
        return 2
    what, gh_args = args[0], args[2:]
    attempts_made = 0
    nap = sleep or time.sleep

    def noisy_sleep(pause: float) -> None:
        log.warn(
            "%s: gh call hit a transient failure (attempt %d/%d), retrying in %gs..."
            % (what, attempts_made, ATTEMPTS, pause)
        )
        nap(pause)

    run = runner or ghx.gh

    def counted(call_args: list[str], **kw: Any) -> ghx.GhResult:
        nonlocal attempts_made
        attempts_made += 1
        return run(call_args, **kw)

    result = gh(gh_args, runner=counted, sleep=noisy_sleep)
    if result.ok:
        text = result.stdout.rstrip("\n")
        if text:
            print(text)
        return 0
    log.error(
        "%s: gh failed after %d attempt%s (last exit %d)."
        % (what, attempts_made, "" if attempts_made == 1 else "s", result.returncode)
    )
    for line in (result.stderr or "").splitlines():
        print("    " + line, file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())
