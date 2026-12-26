"""The Enterprise company probe (agent/plans/PLAN-cloud-inventory.md DI16): the account API smoke of PLAN-account-api-health.md S1 against every live company host, one ingest entry per company.

Every 15 minutes (`.github/workflows/ops-enterprise-probe.yml`) the registry's active companies are read from every region's control database, and `account_api_smoke` probes each company's account host: health 200, server-info 200, `portal/me` 401 without a session and `telemetry/config` 200. A 500 on any route posts `red`, so a company whose service build throws (the 2026-11-28 shape) pages like a shared region. A 401 from the portal route is the expected answer and posts green.

THE SOURCE NAME. `enterprise-<key>`, where `<key>` is the masked key of the company's opaque id (`configs.company_key`, 8 hex digits). The detail names the failing probes and their statuses, never the host, the company label or a response body, so the ingest, its mail and its status page never carry a company name. A host that answers nothing is `red` with status 0.

THE LIVENESS ENTRY. After every company is posted the probe posts `enterprise-probe` green with the company count, so a probe that stopped running goes stale at the ingest like any other source (`ingest.expected` in `.ci/config/ops-health.json`).

Exit codes: 0 every entry posted (a red company is posted, not a failure of the probe), 1 an ingest post failed, 2 the registry could not be read in full (an unreachable region names the region and nothing is posted: a partial list would read as a company that vanished) or the arguments are bad.

    PYTHONPATH=.ci python3 -m rediacc_ci.enterprise.company_probe [--attempts 3] [--wait 3]
"""

from __future__ import annotations

import argparse
import sys
import time
from collections.abc import Callable, Sequence

from rediacc_ci import well_known
from rediacc_ci.deploy import account_api_smoke
from rediacc_ci.enterprise import configs, control_db, names, registry
from rediacc_ci.release import emergency_mail, ops_health_post

SOURCE_PREFIX = "enterprise-"
LIVENESS_SOURCE = "enterprise-probe"
LIVE_STATE = "active"
DEFAULT_ATTEMPTS = 3

# (source, state, detail) -> the ingest exit code.
Poster = Callable[[str, str, str], int]
# (region, route, status, excerpt, rollback) -> the notify record, as `emergency_mail.notify` returns it.
Notifier = Callable[..., dict]


def source_for(company_id: str) -> str:
    """The ingest source of one company, the masked key of its opaque id."""
    return SOURCE_PREFIX + configs.company_key(company_id)


def verdict(outcomes: Sequence[account_api_smoke.Outcome]) -> tuple[str, str]:
    """(state, detail) of one company's smoke: green, or red naming each failing probe and its status."""
    bad = account_api_smoke.failures(outcomes)
    if not bad:
        return "green", "%d probes ok" % len(outcomes)
    return "red", "%d of %d probes red: %s" % (len(bad), len(outcomes), "; ".join(bad))


def live_companies(query: registry.Query) -> list[dict]:
    """The active companies of every region. An unreachable region raises RegistryUnreachableError."""
    rows = registry.Registry(query).companies()
    return [r for r in rows if r.get("state") == LIVE_STATE]


def probe_all(
    companies: Sequence[dict],
    *,
    post: Poster,
    attempts: int = DEFAULT_ATTEMPTS,
    wait_s: float = account_api_smoke.DEFAULT_WAIT_S,
    fetch: account_api_smoke.Fetch = account_api_smoke.http_fetch,
    sleep: Callable[[float], None] = time.sleep,
) -> tuple[int, int]:
    """Smoke every company and post one entry each, then the liveness entry; returns (red count, failed posts)."""
    red = failed = 0
    for row in companies:
        account_host = names.hosts(row["name"], well_known.PRODUCT_DOMAIN)[0]
        outcomes = account_api_smoke.run(
            "https://%s" % account_host, attempts=attempts, wait_s=wait_s, fetch=fetch, sleep=sleep
        )
        state, detail = verdict(outcomes)
        red += state == "red"
        failed += post(source_for(row["id"]), state, detail) != 0
    failed += post(LIVENESS_SOURCE, "green", "%d active companies probed" % len(companies)) != 0
    return red, failed


def release_smoke(
    company: str,
    company_id: str,
    region: str,
    *,
    attempts: int = DEFAULT_ATTEMPTS,
    wait_s: float = account_api_smoke.DEFAULT_WAIT_S,
    fetch: account_api_smoke.Fetch = account_api_smoke.http_fetch,
    sleep: Callable[[float], None] = time.sleep,
    notify: Notifier = emergency_mail.notify,
) -> int:
    """The S1 smoke of one company host right after its deploy (the ring runner's `account-smoke` row). Exit 0 green, 1 red (the emergency mail went first, naming the company by its masked key), 2 a bad argument. The host, the label and any body stay out of the mail and the output."""
    if not (company and company_id and region):
        print(
            "company_probe: --release-smoke needs --company, --company-id and --region",
            file=sys.stderr,
        )
        return 2
    try:
        host = names.hosts(company, well_known.PRODUCT_DOMAIN)[0]
    except names.CompanyNameError:
        print("company_probe: the company name is not a valid label", file=sys.stderr)
        return 2
    outcomes = account_api_smoke.run(
        "https://%s" % host, attempts=attempts, wait_s=wait_s, fetch=fetch, sleep=sleep
    )
    bad = [o for o in outcomes if not o.ok]
    key = configs.company_key(company_id)
    if not bad:
        print("company_probe: company %s smoke green (%d probes)" % (key, len(outcomes)))
        return 0
    first = bad[0]
    record = notify(
        "%s (company %s)" % (region, key),
        first.name,
        first.status,
        "",
        "No automatic rollback ran. The ring release is stopped; read the release record and roll back by hand.",
    )
    print(
        "company_probe: company %s smoke RED: %s; mail sent=%s"
        % (key, "; ".join(account_api_smoke.failures(outcomes)), record.get("sent")),
        file=sys.stderr,
    )
    return 1


def _post_live(source: str, state: str, detail: str) -> int:
    return ops_health_post.post(source=source, state=state, detail=detail)


def main(
    argv: Sequence[str] | None = None,
    *,
    query: registry.Query | None = None,
    post: Poster = _post_live,
    fetch: account_api_smoke.Fetch = account_api_smoke.http_fetch,
    sleep: Callable[[float], None] = time.sleep,
    notify: Notifier = emergency_mail.notify,
) -> int:
    parser = argparse.ArgumentParser(
        prog="company_probe", description="Smoke every active Enterprise company host."
    )
    parser.add_argument("--attempts", type=int, default=DEFAULT_ATTEMPTS)
    parser.add_argument("--wait", type=float, default=account_api_smoke.DEFAULT_WAIT_S)
    parser.add_argument(
        "--release-smoke",
        action="store_true",
        help="the ring runner's row: smoke one company host after its deploy, mail on red",
    )
    parser.add_argument("--company", default="", help="with --release-smoke: the company label")
    parser.add_argument("--company-id", default="", help="with --release-smoke: its opaque id")
    parser.add_argument("--region", default="", help="with --release-smoke: its region")
    try:
        args = parser.parse_args(list(argv) if argv is not None else None)
    except SystemExit as exc:
        return 2 if exc.code else 0
    if args.attempts < 1:
        print("company_probe: --attempts must be at least 1", file=sys.stderr)
        return 2
    if args.release_smoke:
        return release_smoke(
            args.company,
            args.company_id,
            args.region,
            attempts=args.attempts,
            wait_s=args.wait,
            fetch=fetch,
            sleep=sleep,
            notify=notify,
        )
    try:
        companies = live_companies(query or control_db.transport())
    except registry.RegistryUnreachableError as exc:
        print(
            "company_probe: the registry is unreadable in %s" % ", ".join(exc.regions),
            file=sys.stderr,
        )
        return 2
    except control_db.ControlDbError as exc:
        print("company_probe: the registry is unreadable: %s" % type(exc).__name__, file=sys.stderr)
        return 2
    red, failed = probe_all(
        companies, post=post, attempts=args.attempts, wait_s=args.wait, fetch=fetch, sleep=sleep
    )
    print(
        "company_probe: %d active company(ies), %d red, %d post(s) failed"
        % (len(companies), red, failed)
    )
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
