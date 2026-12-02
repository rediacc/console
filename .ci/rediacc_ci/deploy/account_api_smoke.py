"""The one account API smoke every stage calls (PLAN-account-api-health D-smoke, box S1).

On 2026-11-28 every `/account/api/v1/*` route answered 500 after an edge release while `/health` and server-info, both registered before the per-request service middleware, answered 200. This smoke probes four routes, two of them behind that middleware: health 200, server-info 200, `portal/me` 401 without a session and `telemetry/config` 200. A 5xx anywhere is red, and so is any other code than the expected one. A boot-matrix finding that `portal/me` answers another code changes the expected code here, never the test.

Each probe retries while a new version propagates (bounded, the attempt count printed), and a probe that stays red prints its status and the first 2 KB of the body.

Exit codes: 0 green, 1 red, 2 a bad argument.

    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.account_api_smoke --origin https://eu.rediacc.cloud [--attempts 5] [--json]
"""

from __future__ import annotations

import argparse
import http.client
import json
import sys
import time
from collections.abc import Callable, Sequence
from dataclasses import asdict, dataclass
from urllib.parse import urlsplit

API_ROOT = "/account/api/v1"
BODY_EXCERPT_BYTES = 2048
DEFAULT_ATTEMPTS = 5
DEFAULT_WAIT_S = 3.0
REQUEST_TIMEOUT_S = 15.0


@dataclass(frozen=True)
class Probe:
    name: str
    path: str
    expect: int


PROBES: tuple[Probe, ...] = (
    Probe("health", f"{API_ROOT}/health", 200),
    Probe("server-info", f"{API_ROOT}/.well-known/server-info", 200),
    Probe("portal-me", f"{API_ROOT}/portal/me", 401),
    Probe("telemetry-config", f"{API_ROOT}/telemetry/config", 200),
)

# One GET: the status (0 when nothing answered) and the first bytes of the body, or the transport error text when the status is 0.
Fetch = Callable[[str], tuple[int, str]]


@dataclass(frozen=True)
class Outcome:
    name: str
    route: str
    expect: int
    status: int
    attempts: int
    ok: bool
    excerpt: str


def http_fetch(url: str) -> tuple[int, str]:
    parts = urlsplit(url)
    host = parts.hostname or ""
    cls = http.client.HTTPSConnection if parts.scheme == "https" else http.client.HTTPConnection
    conn = cls(host, parts.port, timeout=REQUEST_TIMEOUT_S)
    try:
        conn.request("GET", parts.path or "/", headers={"User-Agent": "rediacc-account-api-smoke"})
        response = conn.getresponse()
        body = response.read(BODY_EXCERPT_BYTES).decode("utf-8", "replace")
        return int(response.status), body
    except (OSError, http.client.HTTPException) as exc:
        return 0, f"{type(exc).__name__}: {exc}"
    finally:
        conn.close()


def run(
    origin: str,
    *,
    attempts: int = DEFAULT_ATTEMPTS,
    wait_s: float = DEFAULT_WAIT_S,
    fetch: Fetch = http_fetch,
    sleep: Callable[[float], None] = time.sleep,
    probes: Sequence[Probe] = PROBES,
) -> list[Outcome]:
    """Every probe against ORIGIN, each retried up to ATTEMPTS times while its answer is not the expected one."""
    base = origin.rstrip("/")
    outcomes: list[Outcome] = []
    for probe in probes:
        status, body, used = 0, "", 0
        for used in range(1, max(attempts, 1) + 1):
            status, body = fetch(base + probe.path)
            if status == probe.expect:
                break
            if used < attempts:
                sleep(wait_s)
        ok = status == probe.expect
        outcomes.append(
            Outcome(
                probe.name,
                probe.path,
                probe.expect,
                status,
                used,
                ok,
                "" if ok else body[:BODY_EXCERPT_BYTES],
            )
        )
    return outcomes


def failures(outcomes: Sequence[Outcome]) -> list[str]:
    """One line per red probe: `<name> answered <status>, expected <code>`."""
    return [f"{o.name} answered {o.status}, expected {o.expect}" for o in outcomes if not o.ok]


def _report(origin: str, outcomes: Sequence[Outcome], as_json: bool) -> None:
    if as_json:
        print(
            json.dumps(
                {
                    "origin": origin,
                    "ok": all(o.ok for o in outcomes),
                    "probes": [asdict(o) for o in outcomes],
                }
            )
        )
        return
    for o in outcomes:
        verdict = "ok" if o.ok else "RED"
        print(
            f"account api smoke: {verdict} {o.route} answered {o.status} "
            f"(expected {o.expect}, {o.attempts} attempt(s))"
        )
        if not o.ok:
            print(f"  body: {o.excerpt}")


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="account_api_smoke", description="Probe the account API routes behind the middleware."
    )
    parser.add_argument("--origin", required=True, help="the Worker origin, https://host")
    parser.add_argument("--attempts", type=int, default=DEFAULT_ATTEMPTS)
    parser.add_argument(
        "--wait", type=float, default=DEFAULT_WAIT_S, help="seconds between attempts"
    )
    parser.add_argument("--json", action="store_true", help="print one JSON record")
    return parser


def main(
    argv: Sequence[str] | None = None,
    *,
    fetch: Fetch = http_fetch,
    sleep: Callable[[float], None] = time.sleep,
) -> int:
    try:
        args = _parser().parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return 2 if exc.code else 0
    parts = urlsplit(args.origin)
    if parts.scheme not in ("http", "https") or not parts.hostname or args.attempts < 1:
        print(
            f"account_api_smoke: a bad argument: --origin {args.origin!r} --attempts {args.attempts}",
            file=sys.stderr,
        )
        return 2
    outcomes = run(args.origin, attempts=args.attempts, wait_s=args.wait, fetch=fetch, sleep=sleep)
    _report(args.origin, outcomes, args.json)
    return 0 if all(o.ok for o in outcomes) else 1


if __name__ == "__main__":
    raise SystemExit(main())
