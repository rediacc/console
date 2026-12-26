#!/usr/bin/env python3
"""Deploy `ai-costs-<region>`, the Worker that tells a company what its own AI calls cost (workers/proxy/src/ai-costs.ts).

    PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile deploy-ai-costs -- \\
        env PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_ai_costs --target eu|us|asia|bench-eu|bench-us|bench-asia [--record PATH] [--dry-run]

ONE PER GATEWAY USER GROUP. `ai-costs-<r>` reads the log of the region's AI gateway, `ai-costs-bench-<r>` the one all benches share (`proxy_configs.ai_gateway_id`). The names follow the region, so a company config can name its Worker without a lookup (`worker_name`).

BEFORE THE COMPANIES. A company's account config binds this Worker, and wrangler refuses to deploy a Worker whose binding names one that does not exist. So a region's `ai-costs` is deployed before the first company config that names it.

THE CONFIG. `workers/proxy/ai-costs.template.toml` is rendered into the gitignored `workers/proxy/.generated/`. A placeholder left over, an address of any kind (a route, a workers.dev host, a preview URL), a binding, an `[env.*]` table, another name or the token's name in the text refuses the run before anything is deployed (`refusals`).

THE SECRETS are read from the environment and uploaded with the version through a 0600 secrets file (`deploy_proxy.worker_secrets_file`), never argv. Without `AI_GATEWAY_LOGS_TOKEN` nothing is deployed: the Worker could answer nobody. `AI_LOG_CLEANUP_TOKEN`, which deletes, is uploaded when it is bound; without it Cloudflare keeps the one it has (wrangler: "Existing secrets not included in the file are preserved from the previous version"), and a Worker that never had one reports red. No GitHub workflow runs this module, and that token may never go there (operator, 2026-12-25).

THE NIGHTLY CLEAN-UP (`workers/proxy/src/ai-log-cleanup.ts`) is a cron of the Workers `cleans` names: each production region for its own gateway, and one bench for the gateway all benches share. WATCHER is the one that also looks at the rest of the account. They report to ops-health, so they need `OPS_HEALTH_INGEST_TOKEN`.

THE PROOF is that wrangler's newest deployment names the version just printed, at 100 percent. The Worker has no address to smoke; what it answers is seen through a company's binding. A new Worker is registered in the cloud inventory first, so that no cleanup takes it for a leftover.
"""

from __future__ import annotations

import argparse
import json
import os
import pathlib
import sys
import tomllib

from rediacc_ci import log, paths
from rediacc_ci.deploy import deploy_proxy, proxy_configs
from rediacc_ci.enterprise import configs
from rediacc_ci.housekeeping import cf_inventory

SELF = "rediacc_ci.deploy.deploy_ai_costs"
OWNER = ".ci/rediacc_ci/deploy/deploy_ai_costs.py"
TEMPLATE = "ai-costs.template.toml"
MAIN = "../src/ai-costs.ts"
ENTRYPOINT = "AiCosts"
LOGS_ENV = "AI_GATEWAY_LOGS_TOKEN"
CLEANUP_ENV = "AI_LOG_CLEANUP_TOKEN"
INGEST_ENV = "OPS_HEALTH_INGEST_TOKEN"
SECRET_NAMES = (LOGS_ENV, CLEANUP_ENV, INGEST_ENV)
# 05:43 UTC: away from the account Workers' 03:00, whose check of the costs reads the same log, their minute 17 and their every fifth.
CRON = "43 5 * * *"
WATCHER = "eu"
BENCH_CLEANER = "eu"
GATEWAYS_REL = (".ci", "config", "ai-gateway.json")
# The only top-level keys the config may carry: a binding would hold more than the log, and an address would let a caller in without props.
ALLOWED_KEYS = frozenset(
    {
        "name",
        "main",
        "compatibility_date",
        "compatibility_flags",
        "workers_dev",
        "preview_urls",
        "vars",
        "observability",
        "triggers",
    }
)


class RefusedError(Exception):
    """A run that must stop with exit 1; its text never carries a secret."""


def worker_name(region: str, *, bench: bool) -> str:
    """The Worker a company of `region` asks."""
    return configs.costs_worker_name(region, bench=bench)


def targets(regions: list[dict]) -> dict[str, tuple[str, bool]]:
    """Target key -> (region, bench): every region, and every bench regions.json gives one."""
    out: dict[str, tuple[str, bool]] = {}
    for row in regions:
        rid = str(row["id"])
        out[rid] = (rid, False)
        if proxy_configs.bench_object(row):
            out[proxy_configs.bench_key(rid)] = (rid, True)
    return out


def values(region: str, bench: bool, regions: list[dict]) -> dict[str, str]:
    """What the template's placeholders stand for."""
    key = proxy_configs.bench_key(region) if bench else region
    destinations = proxy_configs.targets(regions)[key].destinations
    if destinations is None:
        raise RefusedError("the target %s exports no logs" % key)
    return {
        "WORKER": worker_name(region, bench=bench),
        "OTLP_LOGS": destinations[0],
        "OTLP_TRACES": destinations[1],
        "CRONS": ", ".join('"%s"' % cron for cron in crons(region, bench)),
        **variables(region, bench),
    }


def cleans(region: str, bench: bool) -> bool:
    """Whether this Worker deletes old log entries at night: every production region, and one bench."""
    return not bench or region == BENCH_CLEANER


def variables(region: str, bench: bool, root: pathlib.Path | None = None) -> dict[str, str]:
    """The `[vars]` of the Worker."""
    watches = region == WATCHER and not bench
    config = (root or paths.repo_root()).joinpath(*GATEWAYS_REL)
    known = sorted(json.loads(config.read_text(encoding="utf-8"))["gateways"]) if watches else []
    return {
        "AI_GATEWAY_ACCOUNT_ID": proxy_configs.AI_GATEWAY_ACCOUNT_ID,
        "AI_GATEWAY_ID": proxy_configs.ai_gateway_id(region, bench=bench),
        "AI_LOG_KNOWN_GATEWAYS": ",".join(known),
        "REGION": region,
        "ENVIRONMENT": "bench" if bench else "production",
        "OPS_HEALTH_INGEST_URL": configs.OPS_HEALTH_INGEST_URL,
    }


def crons(region: str, bench: bool) -> list[str]:
    return [CRON] if cleans(region, bench) else []


def render(template: str, filled: dict[str, str]) -> str:
    text = template
    for name, value in filled.items():
        text = text.replace("@@%s@@" % name, value)
    return text


def refusals(text: str, region: str, bench: bool) -> list[str]:
    """Why a rendered config may not be deployed; empty when it may."""
    out = [
        "%s is left unfilled" % name
        for name in sorted(set(proxy_configs.PLACEHOLDER_RE.findall(text)))
    ]
    try:
        config = tomllib.loads(text)
    except tomllib.TOMLDecodeError as exc:
        return [*out, "does not parse as TOML: %s" % exc]
    out.extend(
        "the text names %s, which is a secret only" % name for name in SECRET_NAMES if name in text
    )
    out.extend(
        "%s is set; the Worker has no address, no binding and no second environment" % key
        for key in sorted(set(config) - ALLOWED_KEYS)
    )
    out.extend(
        "%s is %r, not false: the Worker would have a public address" % (key, config.get(key))
        for key in ("workers_dev", "preview_urls")
        if config.get(key) is not False
    )
    want = {
        "name": worker_name(region, bench=bench),
        "main": MAIN,
        "vars": variables(region, bench),
        # An empty list removes a cron; no list would leave it.
        "triggers": {"crons": crons(region, bench)},
    }
    out.extend(
        "%s is %r, not %r" % (key, config.get(key), value)
        for key, value in want.items()
        if config.get(key) != value
    )
    for section in ("logs", "traces"):
        block = (config.get("observability") or {}).get(section) or {}
        if block.get("persist") is not False or not block.get("destinations"):
            out.append("observability.%s must be exported and not kept at Cloudflare" % section)
    return out


def write_config(root: pathlib.Path, target: str) -> pathlib.Path:
    """The rendered config file of `target`, refused before it is written."""
    regions = proxy_configs.load_regions(root)
    known = targets(regions)
    if target not in known:
        raise RefusedError("--target %s is not one of %s" % (target, ", ".join(sorted(known))))
    region, bench = known[target]
    base = root.joinpath(*proxy_configs.PROXY_REL)
    text = render((base / TEMPLATE).read_text(encoding="utf-8"), values(region, bench, regions))
    reasons = refusals(text, region, bench)
    if reasons:
        raise RefusedError("%s: %s" % (TEMPLATE, "; ".join(reasons)))
    path = base / ".generated" / ("ai-costs.%s.toml" % target)
    path.parent.mkdir(exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def cleanup_secrets(region: str, bench: bool) -> dict[str, str]:
    """What the nightly clean-up needs, for a Worker that has it."""
    if not cleans(region, bench):
        return {}
    ingest = (os.environ.get("OPS_HEALTH_INGEST_TOKEN") or "").strip()
    if not ingest:
        raise RefusedError("%s is not set: nobody would hear of the nightly clean-up" % INGEST_ENV)
    deletes = (os.environ.get("AI_LOG_CLEANUP_TOKEN") or "").strip()
    if not deletes:
        log.warn("%s is not bound; the Worker keeps the one it has, or reports red" % CLEANUP_ENV)
        return {INGEST_ENV: ingest}
    return {INGEST_ENV: ingest, CLEANUP_ENV: deletes}


def deploy(root: pathlib.Path, target: str, config: str, record: pathlib.Path | None) -> int:
    """Upload the version with its secret, and prove that it is the one live; the exit status."""
    token = (os.environ.get("AI_GATEWAY_LOGS_TOKEN") or "").strip()
    if not token:
        raise RefusedError(
            "%s is not set: the Worker could answer nobody. Run under the profile deploy-ai-costs"
            % LOGS_ENV
        )
    if not os.environ.get("CLOUDFLARE_API_TOKEN"):
        raise RefusedError("CLOUDFLARE_API_TOKEN is not set; run under the profile deploy-ai-costs")
    region, bench = targets(proxy_configs.load_regions(root))[target]
    name = worker_name(region, bench=bench)
    uploaded = {LOGS_ENV: token, **cleanup_secrets(region, bench)}
    cf_inventory.claim_for(
        "script",
        name,
        cf_inventory.Claim(
            owner=OWNER, purpose="answers a company with the cost of its own AI calls"
        ),
    )
    previous = deploy_proxy.deployed_version(config)
    with deploy_proxy.worker_secrets_file(uploaded) as secrets:
        status, output = deploy_proxy._run_tee(
            deploy_proxy.deploy_argv(config, secrets_file=secrets), merge_stderr=True
        )
    if status != 0:
        log.error("wrangler deploy of %s failed (rc %d)" % (name, status))
        return status
    version = deploy_proxy.parse_version_id(output)
    live = deploy_proxy.deployed_version(config)
    back = deploy_proxy.rollback_command(config, previous)
    if record is not None:
        fields = {
            "target": target,
            "worker": name,
            "version_id": version,
            "live_version_id": live,
            "previous_version_id": previous,
            "rollback": back,
        }
        record.write_text(json.dumps(fields, indent=2) + "\n", encoding="utf-8")
    if version is None or live != version:
        log.error("%s was deployed as %s, but %s is live" % (name, version, live))
        return 1
    log.info("%s runs version %s; way back: %s" % (name, version, back))
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog=SELF, description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--target", required=True, help="a region, or bench-<region>")
    parser.add_argument("--record", type=pathlib.Path, default=None)
    parser.add_argument("--dry-run", action="store_true", help="compile; deploy nothing")
    args = parser.parse_args(argv)
    root = paths.repo_root()
    record = args.record.resolve() if args.record else None
    try:
        path = write_config(root, args.target)
        os.chdir(root.joinpath(*proxy_configs.PROXY_REL))
        config = str(path.relative_to(pathlib.Path.cwd()))
        if args.dry_run:
            return deploy_proxy._run(deploy_proxy.dry_run_argv(config))
        return deploy(root, args.target, config, record)
    except (RefusedError, proxy_configs.ConfigError, cf_inventory.InventoryError) as exc:
        log.error(str(exc))
        return 1


if __name__ == "__main__":
    sys.exit(main())
