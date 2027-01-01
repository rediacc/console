"""The real-edge smoke of one region (PLAN-account-api-health D-edge, box S2).

`--region R` runs D-smoke (`account_api_smoke`) against the production origin of region R, read from regions.json, right after that region's account deploy. A red answer:

  1. prints the rollback commands of the deploy record (`--record`, the file `deploy_record before` wrote, its `rollback` object), before anything that can fail,
  2. mails the operator through `emergency_mail.notify` (one send per red run, with the region, the first failing route, the status and the body excerpt; every red route is on the printed RED line, not in the mail),
  3. exits 1, which stops the release before the next region once the release order is region-major (PLAN-preprod-simulation W1).

It never rolls back: a Worker rollback can break on rows the new code wrote and a D1 restore erases customer writes, so the choice stays with the operator. A green origin sends nothing.

`--origin https://host` replaces the region lookup, for the bench drill (PLAN-account-api-health L1) and for a stub in a test.

Exit codes: 0 green, 1 red, 2 a bad argument.

    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.edge_region_smoke --region eu [--record FILE] [--attempts 5]
"""

from __future__ import annotations

import argparse
import json
import pathlib
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from typing import Any
from urllib.parse import urlsplit

from rediacc_ci import paths
from rediacc_ci.deploy import account_api_smoke as smoke
from rediacc_ci.release import emergency_mail

NO_RECORD_ROLLBACK = (
    "no deploy record was given (--record): read the rollback commands from the `deploy_record before` "
    "record of this release, the `rollback` object, and run them in order only after reading the failure"
)

Notify = Callable[..., dict[str, Any]]


class SmokeSetupError(Exception):
    """A region or a record that cannot be read."""


def region_origin(region: str, root: pathlib.Path | None = None) -> str:
    """`https://<domain>` of the regions.json row whose id is REGION."""
    path = (root or paths.repo_root()) / "regions.json"
    try:
        rows = json.loads(path.read_text(encoding="utf-8"))["regions"]
    except (OSError, ValueError, KeyError) as exc:
        raise SmokeSetupError(f"regions.json cannot be read: {exc}") from None
    for row in rows:
        if row.get("id") == region and row.get("domain"):
            return f"https://{row['domain']}"
    raise SmokeSetupError(f"no region {region!r} in regions.json")


def rollback_from_record(record: pathlib.Path | None) -> dict[str, str] | str:
    """The `rollback` object of a deploy record, or the pointer text when there is no record."""
    if record is None:
        return NO_RECORD_ROLLBACK
    try:
        data = json.loads(record.read_text(encoding="utf-8"))
        rollback = data["rollback"]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise SmokeSetupError(f"the deploy record {record} cannot be read: {exc}") from None
    if not isinstance(rollback, dict):
        raise SmokeSetupError(f"the deploy record {record} has no rollback object")
    return {str(name): str(command) for name, command in rollback.items()}


def check(
    region: str,
    origin: str,
    rollback: Mapping[str, str] | str,
    *,
    attempts: int = smoke.DEFAULT_ATTEMPTS,
    wait_s: float = smoke.DEFAULT_WAIT_S,
    fetch: smoke.Fetch = smoke.http_fetch,
    sleep: Callable[[float], None] = time.sleep,
    notify: Notify = emergency_mail.notify,
) -> int:
    """0 green; 1 red after the mail and the printed rollback commands. Nothing is rolled back."""
    outcomes = smoke.run(origin, attempts=attempts, wait_s=wait_s, fetch=fetch, sleep=sleep)
    smoke.report(origin, outcomes, False)
    red = [o for o in outcomes if not o.ok]
    if not red:
        print(f"edge region smoke: {region} green")
        return 0
    first = red[0]
    print(
        f"edge region smoke: {region} RED ({len(red)} route(s)): {'; '.join(smoke.failures(outcomes))}"
    )
    print("edge region smoke: NO rollback was run; the commands, in order:")
    if isinstance(rollback, str):
        print(f"  {rollback}")
    else:
        for name, command in rollback.items():
            print(f"  {name}: {command}")
    try:
        record = notify(region, first.route, first.status, first.excerpt, rollback)
    except (
        OSError,
        ValueError,
        RuntimeError,
    ) as exc:  # the red path must reach its exit code when the mailer or the ingest post raises
        record = {"sent": False, "error": f"{type(exc).__name__}: {exc}"}
    if record.get("sent"):
        print(f"edge region smoke: emergency mail sent (MessageId {record.get('message_id', '')})")
    else:
        print(f"edge region smoke: emergency mail NOT sent: {record.get('error', '')}")
    return 1


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="edge_region_smoke", description="D-smoke on one region's production origin."
    )
    parser.add_argument("--region", required=True, help="a regions.json id (eu, us, asia)")
    parser.add_argument("--origin", help="override the origin, https://host (bench drill, tests)")
    parser.add_argument(
        "--record", type=pathlib.Path, help="the deploy record with the rollback object"
    )
    parser.add_argument("--attempts", type=int, default=smoke.DEFAULT_ATTEMPTS)
    parser.add_argument("--wait", type=float, default=smoke.DEFAULT_WAIT_S)
    return parser


def main(
    argv: Sequence[str] | None = None,
    *,
    fetch: smoke.Fetch = smoke.http_fetch,
    sleep: Callable[[float], None] = time.sleep,
    notify: Notify = emergency_mail.notify,
    root: pathlib.Path | None = None,
) -> int:
    try:
        args = _parser().parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return 2 if exc.code else 0
    if args.attempts < 1:
        print(f"edge_region_smoke: a bad argument: --attempts {args.attempts}", file=sys.stderr)
        return 2
    try:
        origin = args.origin or region_origin(args.region, root)
        parts = urlsplit(origin)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise SmokeSetupError(f"--origin {origin!r} is not an http(s) origin")
        rollback = rollback_from_record(args.record)
    except SmokeSetupError as exc:
        print(f"edge_region_smoke: {exc}", file=sys.stderr)
        return 2
    return check(
        args.region,
        origin,
        rollback,
        attempts=args.attempts,
        wait_s=args.wait,
        fetch=fetch,
        sleep=sleep,
        notify=notify,
    )


if __name__ == "__main__":
    raise SystemExit(main())
