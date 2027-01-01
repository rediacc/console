#!/usr/bin/env python3
"""The proxy Worker's wrangler configs: three generated from one template, two hand-written, all held to one shape.

WHAT IT GENERATES. `workers/proxy/wrangler.template.toml` plus `regions.json` give `wrangler.<target>.toml` for the three shared regions, `eu`, `us` and `asia`: one Worker set per region, with no stable and edge pair since the product moved to rediacc.cloud (PLAN-product-domain-rename.md). Each names `proxy-<r>` (regions.json `proxyWorkerName`), routes the custom domain `proxy.<domain>` (the WK_PROXY_*_HOST values of .ci/config/well-known.env), carries `ENVIRONMENT = "edge"` like the account Workers (it picks the CLI's update channel), and binds both ACCOUNT (entrypoint CloudflareInternal) and ISSUER (entrypoint ExecutorIssuer) to the same target's account Worker (agent/plans/PLAN-proxy-cd-six-targets.md Design item 7).

WHAT IT REFUSES. `config_refusals(text, target)` is the generalization of `deploy_proxy.bench_refusals` to every target, the bench and dev configs included: the exact name, routes, `[vars]`, service bindings and their entrypoints, container blocks (the one `OrgExecutor` entry of the `durable_object` scheduling policy, which carries no `max_instances` or `instance_type`), the Durable Object bindings (`ORG_EXECUTOR`, `EXECUTOR_CAPACITY`, `SPENT_APPROVALS`), the migration list v1, v2, v3, v4 (v3 deletes the retired `ExecutorContainer` class, v4 adds the memory of used approvals), the `EXECUTOR_CAP` / `EXECUTOR_HEAVY_CAP` vars (caps at most 25 and 5; an `EXECUTOR_BACKEND` var is refused as one no config may carry, and `EGRESS_DRILL_PROBE` as one only bench may carry), telemetry destinations with `persist = false`, the top-level key allowlist, no `[env.*]` table, no EXECUTOR_TOKEN anywhere in the text, and a name, route, service or destination naming another region or channel refused by name (a us config can never carry an eu binding). `--check` runs it over every file, refuses a generated file that differs from what the template generates, a `wrangler*.toml` that is no known target, a WK_PROXY_*_HOST that disagrees with regions.json, and a workers/account config whose EXECUTOR binding is not the same target's proxy.

USAGE.
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.proxy_configs [generate]   write the three configs
    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.proxy_configs --check      exit 1 with every refusal, else 0
"""

from __future__ import annotations

import argparse
import dataclasses
import datetime
import ipaddress
import json
import pathlib
import re
import sys
import tomllib

from rediacc_ci import paths
from rediacc_ci.core import regions as region_reader
from rediacc_ci.well_known import (
    BENCH_ORIGIN,
    PROXY_ASIA_HOST,
    PROXY_BENCH_HOST,
    PROXY_EU_HOST,
    PROXY_US_HOST,
)

SELF = "rediacc_ci.deploy.proxy_configs"

PROXY_REL = ("workers", "proxy")
ACCOUNT_REL = ("workers", "account")
REGIONS_REL = "regions.json"
TEMPLATE = "wrangler.template.toml"
BENCH_CONFIG = "wrangler.bench-eu.toml"
DEV_CONFIG = "wrangler.dev.toml"
CONFIG_GLOB = "wrangler*.toml"

# The shared Workers keep ENVIRONMENT=edge: it picks the CLI's update channel (private/account/src/app.ts:234), and the account Workers carry the same value.
SHARED_ENVIRONMENT = "edge"

MAIN = "src/index.ts"
VERSION_BINDING = "CF_VERSION_METADATA"
# The stub issuer Worker check:ci-proxy-wrangler-dev-e2e runs beside the dev Worker.
DEV_ISSUER_SERVICE = "rediacc-executor-issuer-dev"
DEV_ACCOUNT_URL = "http://127.0.0.1:9"
# The class migration v1 created and v3 deletes; no config binds or exports it any more.
CONTAINER_CLASS = "ExecutorContainer"
DURABLE_CLASS = "OrgExecutor"
CAPACITY_CLASS = "ExecutorCapacity"
# The memory of the approvals to delete an original that were used already (src/spent-approvals.ts).
SPENT_CLASS = "SpentApprovals"
SCHEDULING_POLICY = "durable_object"
DURABLE_IMAGE_KEY = "executor"
DURABLE_IMAGE = {"dockerfile": "./Dockerfile", "build_context": "../.."}
# The ceilings the Worker enforces in src/capacity.ts (HARD_CAP, HARD_HEAVY_CAP); a var above either is refused here too.
MAX_EXECUTOR_CAP = 25
MAX_EXECUTOR_HEAVY_CAP = 5
ACCOUNT_BINDING = ("ACCOUNT", "CloudflareInternal")
ISSUER_BINDING = ("ISSUER", "ExecutorIssuer")
# The credit ledger entrypoint AiEgress reserves and commits through (workers/account/src/credit-ledger.ts, PLAN-console-ai-credits.md D4).
CREDITS_BINDING = ("CREDITS", "CreditLedgerGate")
# The Cloudflare account that owns the AI Gateways of .ci/config/ai-gateway.json (the same account cf_auth defaults to).
AI_GATEWAY_ACCOUNT_ID = "fa51e4a18d553c30e1633288e9733d04"
BENCH_AI_GATEWAY_ID = "rediacc-bench"
# What a Worker that serves no single company names in the company's place (workers/proxy/src/ai-egress.ts); a company id is `c<hex>`, so it is never one of these.
SHARED_AI_COMPANY_ID = "shared"
BENCH_AI_COMPANY_ID = "bench"
FORBIDDEN_TEXT = "EXECUTOR_TOKEN"
# The switch of Rediacc AI in an account config, and the file that says what production carries (packages/shared/src/ai-credits/switch.ts).
AI_SWITCH_VAR = "REDIACC_AI"
AI_SWITCH_REL = (".ci", "config", "rediacc-ai.json")
AI_SWITCH_VALUES = ("off", "on")
#: How far the nightly cost check trusts the log for a stopped call. The benches trust it, so that a measurement there sees what the night would do.
STOPPED_CALLS_VAR = "AI_STOPPED_CALLS"
STOPPED_CALLS_VALUES = ("trust", "floor")
BENCH_STOPPED_CALLS = "trust"
# The text an organization accepts before it uses Rediacc AI: the file that says which version is in force.
AI_CONSENT_REL = ("packages", "shared", "src", "ai-credits", "consent.ts")
AI_CONSENT_VERSION_RE = re.compile(r"^export const AI_CONSENT_VERSION = (\d+);$", re.MULTILINE)
# The date, who confirmed it and what: the line under which production may switch Rediacc AI on, for the contracts and for the consent text.
CONFIRMED_RE = re.compile(r"\d{4}-\d{2}-\d{2} [^:]{2,}: \S.{4,}")
# How old the look at the log clean-up may be on the day production switches Rediacc AI on.
CLEANUP_SEEN_DAYS = 7
# Per target, the two vars that bound the executor (PLAN-executor-durable-object-policy.md Design item 2): the caps are decimal strings the Worker parses.
TARGET_KEYS = region_reader.Lazy(region_reader.proxy_target_keys)
CAP = "25"
HEAVY_CAP = "5"
EXECUTOR_VARS = ("EXECUTOR_CAP", "EXECUTOR_HEAVY_CAP")
# The bench config alone may carry the reachability drill's probe redirect (PLAN-org-executor-connect-timeout-relocate box E15); any other target carrying it is refused as a var it may not carry.
# AI_BENCH_TIERS offers an AI tier on that bench and on a bench company before customers get it; the Worker reads it only beside the AI Gateway of bench (workers/proxy/src/ai-egress.ts).
BENCH_OPTIONAL_VARS = frozenset({"AI_BENCH_TIERS", "EGRESS_DRILL_PROBE"})
AI_TIERS = ("standard", "premium")
# A company config may carry the opt-in IP allowlist (workers/proxy/src/ip-allowlist.ts) and reports the stable channel (PLAN-enterprise-isolation.md ruling 12).
COMPANY_OPTIONAL_VARS = frozenset({"ALLOW_IPS"})
BENCH_COMPANY_OPTIONAL_VARS = COMPANY_OPTIONAL_VARS | {"AI_BENCH_TIERS"}
# The tiers a bench company tries, the ones the shared eu bench tries.
BENCH_COMPANY_TIERS = "standard"
COMPANY_ENVIRONMENT = "stable"
# The drill var's shape as workers/proxy/src/drill.ts reads it: `<host:port>=<host:port>`, a host bare or an IPv6 literal in brackets, a decimal port up to 65535. The Worker falls back silently on anything else, so a typo is refused here; whether an address is one the probe admits stays the Worker's own check.
DRILL_SIDE = r"(?:\[[0-9a-fA-F:.]+\]|[^\s:\[\]=]+):\d{1,5}"
DRILL_PROBE_RE = re.compile(r"^%s=%s$" % (DRILL_SIDE, DRILL_SIDE))
PLACEHOLDER_RE = re.compile(r"@@[A-Z_]+@@")

# The region whose bench keeps the unsuffixed target key `bench` (today's single bench, hand-written); the other regions' benches are `bench-<r>` and generated from the template.
# The one bench whose proxy config is hand-written, because it carries the reachability drill var (BENCH_OPTIONAL_VARS); every other bench is generated from the template.
HAND_WRITTEN_BENCH_REGION = "eu"
# The database id a bench account config carries until its objects exist (box L1 of PLAN-multi-region-bench.md); regions.json `bench.deployable` says whether that is still allowed.
PLACEHOLDER_D1_ID = "TO-BE-CREATED"

# The WK_PROXY_*_HOST value for each region; --check holds each equal to proxy.<domain> from regions.json.
HOSTS: dict[str, str] = {
    "eu": PROXY_EU_HOST,
    "us": PROXY_US_HOST,
    "asia": PROXY_ASIA_HOST,
}

# Tokens of a name, route, service or destination (split on `.`, `-`, `_`) that name a region or a channel. A target owns some of them; any other is foreign and refused by name.
CHANNEL_TOKENS = frozenset({"edge", "prod", "production", "stable", "bench", "dev"})
NAME_TOKEN_SPLIT = re.compile(r"[.\-_]")

# The only top-level keys a proxy config may carry: anything else (an `account_id` naming another Cloudflare account, a `workers_dev` or `zone_id` switch) could point the deploy elsewhere. `env` is refused separately.
ALLOWED_KEYS = frozenset(
    {
        "name",
        "main",
        "compatibility_date",
        "compatibility_flags",
        "upload_source_maps",
        "routes",
        "vars",
        "services",
        "version_metadata",
        "containers",
        "durable_objects",
        "migrations",
        "observability",
    }
)

HEADER = (
    "GENERATED by `PYTHONPATH=.ci python3 -m %s` from wrangler.template.toml and regions.json;"
    " edit those and regenerate. `--check` refuses a hand edit." % SELF
)


#: The compatibility flags of every proxy.
BASE_FLAGS = ("nodejs_compat",)
#: `request.signal` tells the AI egress that its caller has gone (workers/proxy/src/ai-egress.ts). On the shared benches alone until it has been seen to work there: what else changes in a Worker that hears its callers leave is not known from the outside. Production is a step of its own.
CALLER_SIGNAL_FLAG = "enable_request_signal"
CALLER_SIGNAL_KEYS = frozenset({"bench-eu", "bench-us", "bench-asia"})


def compatibility_flags(key: str) -> list[str]:
    """The exact `compatibility_flags` of the target `key`."""
    return [*BASE_FLAGS, *((CALLER_SIGNAL_FLAG,) if key in CALLER_SIGNAL_KEYS else ())]


def _flags_text(key: str) -> str:
    line = "compatibility_flags = [%s]" % ", ".join('"%s"' % f for f in compatibility_flags(key))
    if key not in CALLER_SIGNAL_KEYS:
        return line
    return "# %s is on the benches alone: rediacc_ci.deploy.proxy_configs says why.\n%s" % (
        CALLER_SIGNAL_FLAG,
        line,
    )


@dataclasses.dataclass(frozen=True)
class Target:
    """What one proxy config must name, exactly."""

    key: str
    config: str
    name: str
    routes: tuple[str, ...]
    account_url: str
    variables: tuple[tuple[str, str], ...]
    services: tuple[tuple[str, str, str], ...]
    destinations: tuple[str, str] | None
    version_metadata: bool
    generated: bool
    own_tokens: frozenset[str]
    executor_vars: tuple[tuple[str, str], ...] = ()
    # Vars this target may carry but need not: the bench-only reachability drill seam (workers/proxy/src/drill.ts). Every other target leaves it empty, so the var is refused there by name.
    optional_variables: frozenset[str] = frozenset()
    # A company target routes through a Worker Route in this zone (no certificate of its own, so no name in certificate logs); the shared targets leave it None and keep their custom domain.
    zone: str | None = None


class ConfigError(Exception):
    """regions.json or the template cannot produce the configs."""


def load_regions(root: pathlib.Path) -> list[dict]:
    try:
        data = json.loads((root / REGIONS_REL).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise ConfigError("%s cannot be read: %s" % (REGIONS_REL, exc)) from None
    regions = data.get("regions") if isinstance(data, dict) else None
    if not isinstance(regions, list) or not regions:
        raise ConfigError("%s carries no regions list" % REGIONS_REL)
    return regions


def _region_tokens(regions: list[dict]) -> frozenset[str]:
    return frozenset(str(r.get("id", "")).lower() for r in regions)


def executor_vars(key: str) -> tuple[tuple[str, str], ...]:
    """The executor cap vars a target's config carries, from the two per-target tables."""
    if key not in TARGET_KEYS:
        raise KeyError(key)
    return (
        ("EXECUTOR_CAP", CAP),
        ("EXECUTOR_HEAVY_CAP", HEAVY_CAP),
    )


def ai_gateway_id(rid: str, *, bench: bool) -> str:
    """The gateway of .ci/config/ai-gateway.json a target uses: its region's, or the one all benches and bench companies share, so that a test neither uses up production's spending limit nor shows in its log. `aiGatewayId` of private/account/src/services/ai-reconcile.service.ts names the same ones."""
    return BENCH_AI_GATEWAY_ID if bench else "rediacc-%s" % rid


def ai_variables(
    rid: str, *, bench: bool, company_id: str | None = None
) -> tuple[tuple[str, str], ...]:
    """The AI Gateway vars of a target serving region `rid`: the owning account, the gateway, and the company every call is counted for, or the fixed word of a Worker that serves no single one."""
    return (
        ("AI_GATEWAY_ACCOUNT_ID", AI_GATEWAY_ACCOUNT_ID),
        ("AI_GATEWAY_ID", ai_gateway_id(rid, bench=bench)),
        (
            "AI_COMPANY_ID",
            company_id or (BENCH_AI_COMPANY_ID if bench else SHARED_AI_COMPANY_ID),
        ),
    )


def bench_key(rid: str) -> str:
    """The target key of region `rid`'s bench: `bench-<r>`."""
    return "bench-%s" % rid


def bench_object(region: dict) -> dict | None:
    """The regions.json `bench` object of one region row, or None when the row carries none."""
    bench = region.get("bench")
    return bench if isinstance(bench, dict) else None


def _bench_target(region: dict) -> Target:
    """The bench proxy target of one region, every name read from its regions.json `bench` object. The eu bench's config is hand-written (it carries the reachability drill var); the others are generated from the template."""
    rid = str(region["id"])
    bench = bench_object(region)
    if bench is None:
        raise ConfigError("%s region %s carries no bench object" % (REGIONS_REL, rid))
    try:
        host, proxy_host = str(bench["host"]), str(bench["proxyHost"])
        account, name = str(bench["workerName"]), str(bench["proxyWorkerName"])
        otlp = str(bench["otlp"])
    except KeyError as exc:
        raise ConfigError("%s region %s bench object lacks %s" % (REGIONS_REL, rid, exc)) from None
    key = bench_key(rid)
    hand_written = rid == HAND_WRITTEN_BENCH_REGION
    account_url = "https://" + host
    return Target(
        key=key,
        config="wrangler.%s.toml" % key,
        name=name,
        routes=(proxy_host,),
        account_url=account_url,
        variables=(
            ("ACCOUNT_URL", account_url),
            ("REGION", rid),
            ("ENVIRONMENT", "bench"),
            *ai_variables(rid, bench=True),
        ),
        services=(
            (ACCOUNT_BINDING[0], account, ACCOUNT_BINDING[1]),
            (ISSUER_BINDING[0], account, ISSUER_BINDING[1]),
            (CREDITS_BINDING[0], account, CREDITS_BINDING[1]),
        ),
        destinations=("otlp-%s-logs" % otlp, "otlp-%s-traces" % otlp),
        version_metadata=True,
        generated=not hand_written,
        own_tokens=frozenset({"bench", rid}),
        executor_vars=executor_vars(key),
        optional_variables=BENCH_OPTIONAL_VARS if hand_written else frozenset(),
    )


def targets(regions: list[dict]) -> dict[str, Target]:
    """Every proxy config target, keyed by its config suffix: the three generated ones, the benches and dev."""
    out: dict[str, Target] = {}
    for region in regions:
        rid = str(region["id"])
        domain = str(region["domain"])
        account = str(region["workerName"])
        name = region.get("proxyWorkerName")
        if not name:
            raise ConfigError("%s region %s names no proxyWorkerName" % (REGIONS_REL, rid))
        host = HOSTS.get(rid)
        if host is None:
            raise ConfigError("region %s has no WK_PROXY_*_HOST in .ci/config/well-known.env" % rid)
        account_url = "https://" + domain
        out[rid] = Target(
            key=rid,
            config="wrangler.%s.toml" % rid,
            name=str(name),
            routes=(host,),
            account_url=account_url,
            variables=(
                ("ACCOUNT_URL", account_url),
                ("REGION", rid),
                ("ENVIRONMENT", SHARED_ENVIRONMENT),
                *ai_variables(rid, bench=False),
            ),
            services=(
                (ACCOUNT_BINDING[0], account, ACCOUNT_BINDING[1]),
                (ISSUER_BINDING[0], account, ISSUER_BINDING[1]),
                (CREDITS_BINDING[0], account, CREDITS_BINDING[1]),
            ),
            destinations=("otlp-%s-logs" % rid, "otlp-%s-traces" % rid),
            version_metadata=True,
            generated=True,
            own_tokens=frozenset({rid}),
            executor_vars=executor_vars(rid),
        )
    for region in regions:
        rid = str(region["id"])
        if rid == HAND_WRITTEN_BENCH_REGION or bench_object(region) is not None:
            out[bench_key(rid)] = _bench_target(region)
    out["dev"] = Target(
        key="dev",
        config=DEV_CONFIG,
        name="rediacc-proxy-dev",
        routes=(),
        account_url=DEV_ACCOUNT_URL,
        variables=(("ACCOUNT_URL", DEV_ACCOUNT_URL),),
        services=((ISSUER_BINDING[0], DEV_ISSUER_SERVICE, ISSUER_BINDING[1]),),
        destinations=None,
        version_metadata=True,
        generated=False,
        own_tokens=frozenset({"dev"}),
        executor_vars=executor_vars("dev"),
    )
    return out


def allow_ips_refusal(raw: object) -> str | None:
    """Why `raw` is no ALLOW_IPS value the Worker reads (workers/proxy/src/ip-allowlist.ts), or None."""
    if not isinstance(raw, str):
        return "vars.ALLOW_IPS is %r, not a string" % (raw,)
    for entry in (e.strip() for e in raw.split(",")):
        base, slash, prefix = entry.partition("/")
        try:
            addr = ipaddress.ip_address(base)
        except ValueError:
            return "vars.ALLOW_IPS entry %r is not an address or a.b.c.d/n range" % entry
        if slash and not (
            addr.version == 4 and prefix.isascii() and prefix in {str(n) for n in range(1, 33)}
        ):
            return "vars.ALLOW_IPS entry %r is not an IPv4 range with a prefix of 1 to 32" % entry
    return None


def company_target(
    company: str,
    region_id: str,
    regions: list[dict],
    domain: str,
    *,
    company_id: str,
    bench: bool = False,
) -> Target:
    """The proxy target of one Enterprise company: `proxy-<company>` on `<company>-proxy.<domain>`, bound to `account-<company>`, exporting to its region's destinations."""
    if not company_id:
        raise ConfigError("company %s has no company id for its AI calls" % company)
    region = next((r for r in regions if str(r.get("id")) == region_id), None)
    if region is None:
        raise ConfigError("no region %r in %s" % (region_id, REGIONS_REL))
    account = "account-%s" % company
    account_url = "https://%s.%s" % (company, domain)
    return Target(
        key=company,
        config="enterprise.%s.toml" % company,
        name="proxy-%s" % company,
        routes=("%s-proxy.%s/*" % (company, domain),),
        account_url=account_url,
        variables=(
            ("ACCOUNT_URL", account_url),
            ("REGION", region_id),
            ("ENVIRONMENT", COMPANY_ENVIRONMENT),
            *ai_variables(region_id, bench=bench, company_id=company_id),
        ),
        services=(
            (ACCOUNT_BINDING[0], account, ACCOUNT_BINDING[1]),
            (ISSUER_BINDING[0], account, ISSUER_BINDING[1]),
            (CREDITS_BINDING[0], account, CREDITS_BINDING[1]),
        ),
        destinations=("otlp-%s-logs" % region_id, "otlp-%s-traces" % region_id),
        version_metadata=True,
        generated=True,
        own_tokens=frozenset({region_id}),
        executor_vars=(
            ("EXECUTOR_CAP", str(MAX_EXECUTOR_CAP)),
            ("EXECUTOR_HEAVY_CAP", str(MAX_EXECUTOR_HEAVY_CAP)),
        ),
        optional_variables=BENCH_COMPANY_OPTIONAL_VARS if bench else COMPANY_OPTIONAL_VARS,
        zone=domain,
    )


def render(template: str, target: Target, extra_vars: tuple[tuple[str, str], ...] = ()) -> str:
    """The generated config text for one target; `extra_vars` are appended to `[vars]` (a company's ALLOW_IPS)."""
    if not target.generated or target.destinations is None:
        raise ConfigError("%s is hand-written, not generated" % target.config)
    account = target.services[0][1]
    if target.zone:
        route = '{ pattern = "%s", zone_name = "%s" }' % (target.routes[0], target.zone)
    else:
        route = '{ pattern = "%s", custom_domain = true }' % target.routes[0]
    values = {
        "HEADER": HEADER,
        "NAME": target.name,
        "COMPATIBILITY_FLAGS": _flags_text(target.key),
        "ROUTE_ENTRY": route,
        "EXTRA_VARS": "".join('\n%s = "%s"' % kv for kv in extra_vars),
        "ACCOUNT_URL": target.account_url,
        "REGION": dict(target.variables)["REGION"],
        "ENVIRONMENT": dict(target.variables)["ENVIRONMENT"],
        "AI_GATEWAY_ACCOUNT_ID": dict(target.variables)["AI_GATEWAY_ACCOUNT_ID"],
        "AI_GATEWAY_ID": dict(target.variables)["AI_GATEWAY_ID"],
        "AI_COMPANY_ID": dict(target.variables)["AI_COMPANY_ID"],
        "ACCOUNT_SERVICE": account,
        "OTLP_LOGS": target.destinations[0],
        "OTLP_TRACES": target.destinations[1],
        **dict(target.executor_vars),
    }
    text = template
    for key, value in values.items():
        text = text.replace("@@%s@@" % key, value)
    left = sorted(set(PLACEHOLDER_RE.findall(text)))
    if left:
        raise ConfigError("%s leaves %s unfilled" % (TEMPLATE, ", ".join(left)))
    return text


def _routes(config: dict) -> list:
    raw = config.get("routes")
    entries = list(raw) if isinstance(raw, list) else []
    if "route" in config:
        entries.append(config["route"])
    return entries


def _pattern(entry) -> str:
    return str(entry.get("pattern", "")) if isinstance(entry, dict) else str(entry)


def _executor_var_refusals(variables: dict) -> list[str]:
    out: list[str] = []
    for name, ceiling in (
        ("EXECUTOR_CAP", MAX_EXECUTOR_CAP),
        ("EXECUTOR_HEAVY_CAP", MAX_EXECUTOR_HEAVY_CAP),
    ):
        raw = variables.get(name)
        if not (isinstance(raw, str) and raw.isascii() and raw.isdecimal()):
            out.append("vars.%s is %r, not a decimal string" % (name, raw))
        elif int(raw) > ceiling:
            out.append("vars.%s is %r, over the ceiling of %d" % (name, raw, ceiling))
    return out


def _optional_var_refusals(variables: dict, optional: frozenset[str]) -> list[str]:
    out: list[str] = []
    raw = variables.get("EGRESS_DRILL_PROBE")
    if "ALLOW_IPS" in optional and "ALLOW_IPS" in variables:
        reason = allow_ips_refusal(variables["ALLOW_IPS"])
        if reason:
            out.append(reason)
    if "AI_BENCH_TIERS" in optional and "AI_BENCH_TIERS" in variables:
        tiers = variables["AI_BENCH_TIERS"]
        if not isinstance(tiers, str) or any(t not in AI_TIERS for t in tiers.split(",")):
            out.append(
                "vars.AI_BENCH_TIERS is %r, not a comma-separated list of %s"
                % (tiers, " and ".join(AI_TIERS))
            )
    if "EGRESS_DRILL_PROBE" in optional and "EGRESS_DRILL_PROBE" in variables:
        valid = (
            isinstance(raw, str)
            and DRILL_PROBE_RE.fullmatch(raw) is not None
            and all(int(p.rsplit(":", 1)[1]) <= 65535 for p in raw.split("="))
        )
        if not valid:
            out.append(
                "vars.EGRESS_DRILL_PROBE is %r, not <host:port>=<host:port> with ports up to 65535"
                % (raw,)
            )
    return out


def _executor_refusals(config: dict) -> list[str]:
    """The container, Durable Object and migration blocks: the one `OrgExecutor` entry, the three bindings, and v1 to v4."""
    out: list[str] = []
    raw = config.get("containers")
    # A non-table element of an inline `containers = [...]` array stays in the count, so it matches no entry and refuses.
    containers = raw if isinstance(raw, list) else []
    durable = [
        c for c in containers if isinstance(c, dict) and c.get("class_name") == DURABLE_CLASS
    ]
    if len(containers) != 1 or len(durable) != 1:
        out.append(
            "[[containers]] is %r, not exactly the one %s entry"
            % (
                [c.get("class_name") if isinstance(c, dict) else c for c in containers],
                DURABLE_CLASS,
            )
        )
    for entry in durable:
        if entry.get("scheduling_policy") != SCHEDULING_POLICY:
            out.append(
                "[[containers]] %s scheduling_policy is %r, not %r"
                % (DURABLE_CLASS, entry.get("scheduling_policy"), SCHEDULING_POLICY)
            )
        out.extend(
            "[[containers]] %s sets %s; wrangler refuses it under %s, and the cap lives in capacity.ts"
            % (DURABLE_CLASS, key, SCHEDULING_POLICY)
            for key in ("max_instances", "instance_type")
            if key in entry
        )
        if entry.get("images") != {DURABLE_IMAGE_KEY: DURABLE_IMAGE}:
            out.append(
                "[[containers]] %s images is %r, not exactly {%r: %r}"
                % (DURABLE_CLASS, entry.get("images"), DURABLE_IMAGE_KEY, DURABLE_IMAGE)
            )
        extra = sorted(set(entry) - {"class_name", "scheduling_policy", "images"})
        if extra:
            out.append("[[containers]] %s carries %s, which it may not" % (DURABLE_CLASS, extra))

    bindings = (config.get("durable_objects") or {}).get("bindings")
    wanted = [
        {"name": "ORG_EXECUTOR", "class_name": DURABLE_CLASS},
        {"name": "EXECUTOR_CAPACITY", "class_name": CAPACITY_CLASS},
        {"name": "SPENT_APPROVALS", "class_name": SPENT_CLASS},
    ]
    if bindings != wanted:
        out.append("[[durable_objects.bindings]] is %r, not %r" % (bindings, wanted))

    wanted_migrations = [
        {"tag": "v1", "new_sqlite_classes": [CONTAINER_CLASS]},
        {"tag": "v2", "new_sqlite_classes": [DURABLE_CLASS, CAPACITY_CLASS]},
        {"tag": "v3", "deleted_classes": [CONTAINER_CLASS]},
        {"tag": "v4", "new_sqlite_classes": [SPENT_CLASS]},
    ]
    migrations = config.get("migrations")
    if migrations != wanted_migrations:
        out.append("[[migrations]] is %r, not %r" % (migrations, wanted_migrations))
    return out


def config_refusals(text: str, target: Target, all_regions: frozenset[str]) -> list[str]:
    """Why this text must not stand as `target`'s proxy config; empty when it may.

    `all_regions` is every region id in regions.json, so a token naming any region or channel the target does not own is refused by name.
    """
    try:
        config = tomllib.loads(text)
    except tomllib.TOMLDecodeError as exc:
        return ["does not parse as TOML: %s" % exc]
    out: list[str] = []
    foreign = (all_regions | CHANNEL_TOKENS) - target.own_tokens

    def foreign_hits(label: str, value: str) -> None:
        hits = [t for t in NAME_TOKEN_SPLIT.split(value.lower()) if t in foreign]
        if hits:
            out.append(
                "%s %r names %s, which is not %s" % (label, value, "/".join(hits), target.key)
            )

    if FORBIDDEN_TEXT in text:
        out.append(
            "the text names %s; the token comes from the ISSUER binding, never a secret or var"
            % FORBIDDEN_TEXT
        )

    name = config.get("name")
    if name != target.name:
        out.append("name is %r, not %r" % (name, target.name))
    foreign_hits("name", str(name or ""))

    out.extend(
        "top-level key %r is not one a proxy config may carry" % key
        for key in sorted(set(config) - ALLOWED_KEYS - {"env"})
    )
    flags = compatibility_flags(target.key)
    if config.get("compatibility_flags") != flags:
        out.append("compatibility_flags is %r, not %r" % (config.get("compatibility_flags"), flags))
    if "env" in config:
        out.append("an [env.*] table can rename the Worker or its routes; a config carries none")
    if config.get("main") != MAIN:
        out.append("main is %r, not %r" % (config.get("main"), MAIN))

    routes = _routes(config)
    patterns = [_pattern(r) for r in routes]
    if patterns != list(target.routes):
        out.append("routes are %r, not exactly %r" % (patterns, list(target.routes)))
    for entry in routes:
        if target.zone:
            if not (
                isinstance(entry, dict)
                and entry.get("zone_name") == target.zone
                and "custom_domain" not in entry
                and set(entry) == {"pattern", "zone_name"}
            ):
                out.append(
                    "route %r is not a Worker Route in zone %r (a custom domain issues a certificate that names the company)"
                    % (entry, target.zone)
                )
        elif not (isinstance(entry, dict) and entry.get("custom_domain") is True):
            out.append("route %r is not a custom domain" % _pattern(entry))
        foreign_hits("route", _pattern(entry))

    variables = config.get("vars") or {}
    want = dict(target.variables)
    for key, value in want.items():
        if variables.get(key) != value:
            out.append("vars.%s is %r, not %r" % (key, variables.get(key), value))
    out.extend(
        "vars.%s is not one a %s config may carry" % (key, target.key)
        for key in sorted(
            set(variables) - set(want) - set(EXECUTOR_VARS) - target.optional_variables
        )
    )
    out.extend(_executor_var_refusals(variables))
    out.extend(_optional_var_refusals(variables, target.optional_variables))

    services = config.get("services") or []
    seen: dict[str, list[dict]] = {}
    for entry in services:
        if not isinstance(entry, dict):
            out.append("[[services]] entry %r is not a table" % (entry,))
            continue
        seen.setdefault(str(entry.get("binding", "")), []).append(entry)
        foreign_hits(
            "[[services]] %s service" % entry.get("binding"), str(entry.get("service", ""))
        )
    for binding, service, entrypoint in target.services:
        got = seen.get(binding, [])
        if [e.get("service") for e in got] != [service]:
            out.append(
                "the %s service binding is %r, not exactly one binding to %r"
                % (binding, [e.get("service") for e in got], service)
            )
        elif got[0].get("entrypoint") != entrypoint:
            out.append(
                "the %s service binding's entrypoint is %r, not %r"
                % (binding, got[0].get("entrypoint"), entrypoint)
            )
    out.extend(
        "[[services]] binding %r is not one a %s config may carry" % (binding, target.key)
        for binding in sorted(set(seen) - {b for b, _, _ in target.services})
    )

    if target.version_metadata and config.get("version_metadata") != {"binding": VERSION_BINDING}:
        out.append(
            "[version_metadata] is %r, not exactly binding = %r"
            % (config.get("version_metadata"), VERSION_BINDING)
        )

    out.extend(_executor_refusals(config))

    observability = config.get("observability")
    if target.destinations is None:
        if observability is not None:
            out.append("[observability] is set; the %s config exports nothing" % target.key)
    else:
        obs = observability if isinstance(observability, dict) else {}
        if obs.get("enabled") is not True:
            out.append("observability.enabled is %r, not true" % obs.get("enabled"))
        for section, dest in zip(("logs", "traces"), target.destinations, strict=True):
            raw_block = obs.get(section)
            block: dict = raw_block if isinstance(raw_block, dict) else {}
            dests = block.get("destinations")
            if dests != [dest]:
                out.append("observability.%s.destinations is %r, not [%r]" % (section, dests, dest))
            for d in dests if isinstance(dests, list) else []:
                foreign_hits("observability.%s destination" % section, str(d))
            if block.get("persist") is not False:
                out.append(
                    "observability.%s.persist is %r; Cloudflare keeps no copy, so it is false"
                    % (section, block.get("persist"))
                )
            if block.get("enabled") is not True:
                out.append(
                    "observability.%s.enabled is %r, not true" % (section, block.get("enabled"))
                )
    return out


def _is_own_signer(value: str, key: str, region: object) -> bool:
    """Is `value` the licence signer Worker this target signs through: `signer-<region>` for a shared region, and for bench `signer-bench-<region>` with the region the config itself serves (`[vars] REGION`), so bench cannot bind another region's bench signer."""
    if key.startswith("bench"):
        return isinstance(region, str) and bool(region) and value == "signer-bench-%s" % region
    return value == "signer-%s" % key


def account_refusals(
    text: str,
    proxy_name: str,
    key: str,
    all_regions: frozenset[str],
    own: frozenset[str],
    region: str | None = None,
) -> list[str]:
    """Why a workers/account config does not bind EXECUTOR to exactly its own target's proxy, and, when `region` is given, does not serve that region (`[vars] REGION`)."""
    try:
        config = tomllib.loads(text)
    except tomllib.TOMLDecodeError as exc:
        return ["does not parse as TOML: %s" % exc]
    want_region = region
    out: list[str] = []
    services = [s for s in config.get("services") or [] if isinstance(s, dict)]
    executor = [s.get("service") for s in services if s.get("binding") == "EXECUTOR"]
    if executor != [proxy_name]:
        out.append(
            "the EXECUTOR service binding is %r, not exactly one binding to %r"
            % (executor, proxy_name)
        )
    foreign = (all_regions | CHANNEL_TOKENS) - own
    variables = config.get("vars")
    region = variables.get("REGION") if isinstance(variables, dict) else None
    if want_region is not None and region != want_region:
        out.append("[vars] REGION is %r, not %r" % (region, want_region))
    for entry in services:
        value = str(entry.get("service", ""))
        signer = entry.get("binding") == "LICENSE_SIGNER"
        if signer and _is_own_signer(value, key, region):
            continue
        hits = [t for t in NAME_TOKEN_SPLIT.split(value.lower()) if t in foreign]
        if hits:
            out.append(
                "[[services]] %s service %r names %s, which is not %s"
                % (entry.get("binding"), value, "/".join(hits), key)
            )
        elif signer:
            out.append(
                "[[services]] LICENSE_SIGNER service %r is not the signer of %s (REGION %r)"
                % (value, key, region)
            )
    return out


def _day(text: object) -> datetime.date | None:
    """`text` as a day, only in the form YYYY-MM-DD."""
    if not isinstance(text, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return None
    try:
        return datetime.date.fromisoformat(text)
    except ValueError:
        return None


def cleanup_refusal(doc: dict, regions: list[str], today: datetime.date | None = None) -> str:
    """Why `log_cleanup_seen` and `production_since` do not carry production's `on`; empty when they do.

    The consent text promises that the gateways' logs are deleted, and ops-health judges a source from its first report on, so a clean-up that never ran is silent there. Its age is counted to the day of the switch (`production_since`) and never to today: a deploy weeks after the switch reads the same two lines and passes."""
    today = today or datetime.datetime.now(datetime.UTC).date()
    seen, since = doc.get("log_cleanup_seen"), doc.get("production_since")
    words = "seen green in %s and %s" % (", ".join(regions[:-1]), regions[-1])
    head, _, what = seen.partition(": ") if isinstance(seen, str) else ("", "", "")
    day = _day(head[:10])
    if day is None or not CONFIRMED_RE.fullmatch(str(seen)) or what != words:
        return "log_cleanup_seen is %r, not `YYYY-MM-DD <who>: %s`" % (seen, words)
    start = _day(since)
    if start is None:
        return "production_since is %r, not the day of the switch as YYYY-MM-DD" % (since,)
    if start > today:
        return "production_since is %s, a day that has not come" % start
    if not 0 <= (start - day).days <= CLEANUP_SEEN_DAYS:
        return (
            "the log clean-up was seen on %s, which is not within the %d days before the switch on %s"
            % (day, CLEANUP_SEEN_DAYS, start)
        )
    return ""


def production_stopped_calls(root: pathlib.Path) -> str:
    """What every production account config carries as AI_STOPPED_CALLS, from .ci/config/rediacc-ai.json; empty while nobody has decided."""
    rel = "/".join(AI_SWITCH_REL)
    try:
        doc = json.loads(root.joinpath(*AI_SWITCH_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ConfigError("%s cannot be read: %s" % (rel, exc)) from None
    value = doc.get("stopped_calls") if isinstance(doc, dict) else None
    if value not in ("", *STOPPED_CALLS_VALUES):
        raise ConfigError("%s stopped_calls is %r, not trust, floor or empty" % (rel, value))
    return value


def stopped_calls_refusals(variables: object, *, bench: bool, root: pathlib.Path) -> list[str]:
    """Why an account config's AI_STOPPED_CALLS may not stand: `trust` on bench, and elsewhere what .ci/config/rediacc-ai.json says."""
    value = variables.get(STOPPED_CALLS_VAR) if isinstance(variables, dict) else None
    try:
        want = BENCH_STOPPED_CALLS if bench else production_stopped_calls(root)
    except ConfigError as exc:
        return [str(exc)]
    if value == want:
        return []
    return ["vars.%s is %r, not %r" % (STOPPED_CALLS_VAR, value, want)]


def production_ai_switch(root: pathlib.Path) -> str:
    """What every production account config carries as REDIACC_AI, from .ci/config/rediacc-ai.json: `on` only beside a line that says the contracts with the model companies are in place, and only once the consent text is the final one."""
    rel = "/".join(AI_SWITCH_REL)
    try:
        doc = json.loads(root.joinpath(*AI_SWITCH_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ConfigError("%s cannot be read: %s" % (rel, exc)) from None
    value = doc.get("production") if isinstance(doc, dict) else None
    if value not in AI_SWITCH_VALUES:
        raise ConfigError("%s production is %r, not off or on" % (rel, value))
    contracts = doc.get("contracts_in_place")
    if value == "on" and not (isinstance(contracts, str) and CONFIRMED_RE.fullmatch(contracts)):
        raise ConfigError(
            "%s switches Rediacc AI on in production, but contracts_in_place is %r: it must name the date, who confirmed the contracts with the model companies, and which"
            % (rel, contracts)
        )
    if value == "on" and not production_stopped_calls(root):
        raise ConfigError(
            "%s switches Rediacc AI on in production, but stopped_calls is empty: somebody has to decide between %s first"
            % (rel, " and ".join(STOPPED_CALLS_VALUES))
        )
    if value == "on":
        reason = cleanup_refusal(doc, [str(r["id"]) for r in load_regions(root)])
        if reason:
            raise ConfigError("%s switches Rediacc AI on in production, but %s" % (rel, reason))
        consent = "/".join(AI_CONSENT_REL)
        try:
            text = root.joinpath(*AI_CONSENT_REL).read_text(encoding="utf-8")
        except OSError as exc:
            raise ConfigError("%s cannot be read: %s" % (consent, exc)) from None
        version = AI_CONSENT_VERSION_RE.search(text)
        texts = doc.get("consent_texts")
        entry = texts.get(version[1]) if version and isinstance(texts, dict) else None
        final = entry.get("final") if isinstance(entry, dict) else None
        if not (isinstance(final, str) and CONFIRMED_RE.fullmatch(final)):
            raise ConfigError(
                "%s switches Rediacc AI on in production, but its consent_texts does not say that version %s of the text in %s is final: the date, who confirmed it, and what"
                % (rel, version[1] if version else "?", consent)
            )
    return value


def ai_switch_refusals(variables: object, *, bench: bool, root: pathlib.Path) -> list[str]:
    """Why an account config's switch of Rediacc AI may not stand: it says in words `on` or `off`, and outside bench what .ci/config/rediacc-ai.json says for production."""
    value = variables.get(AI_SWITCH_VAR) if isinstance(variables, dict) else None
    if value not in AI_SWITCH_VALUES:
        return ["vars.%s is %r, not off or on" % (AI_SWITCH_VAR, value)]
    if bench:
        return []
    try:
        want = production_ai_switch(root)
    except ConfigError as exc:
        return [str(exc)]
    if value == want:
        return []
    return [
        "vars.%s is %r, but %s says %r for production"
        % (AI_SWITCH_VAR, value, "/".join(AI_SWITCH_REL), want)
    ]


def deployable_refusals(config: dict, bench: dict) -> list[str]:
    """Why a parsed bench account config and its regions.json `bench.deployable` disagree: a placeholder database id is allowed only while the bench is marked not deployable, and a real one only once it is marked deployable."""
    dbs = [d for d in config.get("d1_databases") or [] if isinstance(d, dict)]
    ids = [str(d.get("database_id", "")) for d in dbs if d.get("binding") == "DB"]
    placeholder = any(i.startswith(PLACEHOLDER_D1_ID) for i in ids)
    deployable = bench.get("deployable")
    if not isinstance(deployable, bool):
        return ["bench.deployable is %r, not true or false" % (deployable,)]
    if placeholder and deployable:
        return [
            "the bench is marked deployable but its DB database_id %r is a placeholder" % (ids,)
        ]
    if not placeholder and not deployable:
        return [
            "the bench is marked not deployable but its DB database_id %r is not a placeholder"
            % (ids,)
        ]
    return []


def generate(root: pathlib.Path) -> dict[str, str]:
    """`{config file name: text}` for the generated targets: the three regions and the generated benches."""
    template = (root.joinpath(*PROXY_REL) / TEMPLATE).read_text(encoding="utf-8")
    return {
        t.config: render(template, t) for t in targets(load_regions(root)).values() if t.generated
    }


def check(root: pathlib.Path) -> list[str]:
    """Every refusal over the tree at `root`; empty when the configs hold."""
    out: list[str] = []
    try:
        regions = load_regions(root)
        all_targets = targets(regions)
        rendered = generate(root)
    except (ConfigError, OSError, KeyError) as exc:
        return ["%s: %s" % (SELF, exc)]
    all_regions = _region_tokens(regions)
    proxy_dir = root.joinpath(*PROXY_REL)
    rel = "/".join(PROXY_REL)

    for region in regions:
        host = HOSTS[str(region["id"])]
        if host != "proxy." + region["domain"]:
            out.append(
                ".ci/config/well-known.env: the %s proxy host is %r, not %r"
                % (region["id"], host, "proxy." + region["domain"])
            )

    for region in regions:
        bench = bench_object(region)
        if bench is not None and region["id"] == HAND_WRITTEN_BENCH_REGION:
            if bench.get("host") != BENCH_ORIGIN.removeprefix("https://"):
                out.append(
                    ".ci/config/well-known.env: WK_BENCH_ORIGIN is %r, regions.json %s bench host is %r"
                    % (BENCH_ORIGIN, region["id"], bench.get("host"))
                )
            if bench.get("proxyHost") != PROXY_BENCH_HOST:
                out.append(
                    ".ci/config/well-known.env: WK_PROXY_BENCH_HOST is %r, regions.json %s bench proxyHost is %r"
                    % (PROXY_BENCH_HOST, region["id"], bench.get("proxyHost"))
                )

    known = {TEMPLATE} | {t.config for t in all_targets.values()}
    out.extend(
        "%s/%s is no known proxy target; the configs are %s"
        % (rel, path.name, ", ".join(sorted(known - {TEMPLATE})))
        for path in sorted(proxy_dir.glob(CONFIG_GLOB))
        if path.name not in known
    )

    for target in all_targets.values():
        path = proxy_dir / target.config
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as exc:
            out.append("%s/%s cannot be read: %s" % (rel, target.config, exc.strerror or exc))
            continue
        if target.generated:
            if text != rendered[target.config]:
                out.append(
                    "%s/%s is stale: it differs from what %s and %s generate; run `PYTHONPATH=.ci python3 -m %s`"
                    % (rel, target.config, TEMPLATE, REGIONS_REL, SELF)
                )
            out.extend(
                "%s/%s (as generated): %s" % (rel, target.config, r)
                for r in config_refusals(rendered[target.config], target, all_regions)
            )
        out.extend(
            "%s/%s: %s" % (rel, target.config, r)
            for r in config_refusals(text, target, all_regions)
        )

    account_dir = root.joinpath(*ACCOUNT_REL)
    for target in all_targets.values():
        if target.key == "dev":
            continue
        path = account_dir / target.config
        arel = "/".join(ACCOUNT_REL) + "/" + target.config
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as exc:
            out.append("%s cannot be read: %s" % (arel, exc.strerror or exc))
            continue
        out.extend(
            "%s: %s" % (arel, r)
            for r in account_refusals(
                text,
                target.name,
                target.key,
                all_regions,
                target.own_tokens,
                dict(target.variables).get("REGION"),
            )
        )
        on_bench = target.key.startswith("bench")
        try:
            parsed = tomllib.loads(text)
        except tomllib.TOMLDecodeError:
            parsed = {}
        out.extend(
            "%s: %s" % (arel, r)
            for r in (
                *ai_switch_refusals(parsed.get("vars"), bench=on_bench, root=root),
                *stopped_calls_refusals(parsed.get("vars"), bench=on_bench, root=root),
            )
        )
        if on_bench:
            row = next(r for r in regions if bench_key(str(r["id"])) == target.key)
            out.extend(
                "%s: %s" % (arel, r) for r in deployable_refusals(parsed, bench_object(row) or {})
            )
    return out


def write(root: pathlib.Path) -> list[str]:
    proxy_dir = root.joinpath(*PROXY_REL)
    written = []
    for name, text in generate(root).items():
        path = proxy_dir / name
        if not path.exists() or path.read_text(encoding="utf-8") != text:
            path.write_text(text, encoding="utf-8")
            written.append(name)
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog=SELF, description=__doc__.splitlines()[0])
    parser.add_argument("command", nargs="?", choices=["generate"], default="generate")
    parser.add_argument(
        "--check", action="store_true", help="refuse drift and bad shapes; write nothing"
    )
    parser.add_argument("--root", type=pathlib.Path, default=None, help="repository root (tests)")
    args = parser.parse_args(argv)
    root = args.root or paths.repo_root()
    if args.check:
        reasons = check(root)
        for reason in reasons:
            print("%s: %s" % (SELF, reason), file=sys.stderr)
        if reasons:
            print("%s: %d refusal(s)" % (SELF, len(reasons)), file=sys.stderr)
            return 1
        print("%s: %d proxy configs hold" % (SELF, len(targets(load_regions(root)))))
        return 0
    try:
        written = write(root)
    except (ConfigError, OSError, KeyError) as exc:
        print("%s: %s" % (SELF, exc), file=sys.stderr)
        return 1
    print("%s: wrote %s" % (SELF, ", ".join(written) if written else "nothing (all current)"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
