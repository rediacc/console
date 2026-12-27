"""check:ci-region-consistency, offline layer: the four account targets are one shape, modulo the documented per-target differences.

THE FOUR TARGETS. `eu`, `us`, `asia` (one shared set per `regions.json` region, no stable and edge pairs) and `bench`. Each is an account Worker, a proxy Worker, a D1 database, two R2 buckets (CONFIG_BUCKET, BACKUP_BUCKET) and a bws profile that feeds its secret push. Operator ask 2026-10-29: "a CI job to check consistency between regions", now 3+1 since the product moved to rediacc.cloud (PLAN-product-domain-rename.md).

WHY. Every per-target fact is written down more than once (regions.json, workers/account/wrangler.<t>.toml, workers/proxy/wrangler.<t>.toml, the `account-secrets-<r>` and `deploy-bench-eu` profiles of .ci/config/secret-supply.json) and each family was grown one target at a time. Siblings that check one slice exist and are not repeated here: check:ci-backup-bucket-conformance (BACKUP_BUCKET name and jurisdiction against regions.json), check:ci-proxy-configs (every proxy toml against its template), check:ci-builder-env-contract (CD's env exports against the pusher), check:ci-backup-credential-isolation (the backup key pairs). None of them asks the cross-target question: is target X missing something the other three have, or naming something that belongs to another target.

OFFLINE LAYER (this module, every CI run, no credential):
  regions    every regions.json name follows its pattern (`account-<r>` for the Worker and the D1, `{configs,backups}-<r>`, `proxy-<r>`, `<r>.rediacc.cloud`, suffix `<R>`), bench by the same pattern with `<r>` = bench for the home bench (`account-bench`) and `<name>-bench-<r>` for the others (`account-bench-us`, `proxy-bench-asia`, `configs-bench-us`);
  account    each account toml: name, route, D1 name (and a database_id no other target shares), both bucket names and jurisdictions, EXECUTOR service, REGION / WEBAUTHN vars, observability destinations, and a structural SHAPE (binding names per kind, crons, compatibility, assets and observability knobs) equal to the reference target, the first region, modulo `SHAPE_EXCEPTIONS`;
  proxy      each proxy toml: name, route, ACCOUNT and ISSUER services naming this target's account Worker, ACCOUNT_URL, REGION, ENVIRONMENT, destinations;
  profile    each regional profile binds exactly the store names the pusher reads for its region and channel (derived from set_account_worker_secrets' own constants and read_env source), no other target's name, and the three regions of a channel are equal modulo the suffix; bench's profile binds every per-target family under its `_BENCH` name; bench's push payload carries exactly the regional pusher's Worker keys.

BENCH OBJECTS. Each region row may carry a `bench` object (names, hosts, placement, queue, dataset, rate-limit ids, `deployable`): the home region's (`eu`) names the bench target of the four, the others become `extra_bench_targets`, whose tomls (`wrangler.bench-<r>.toml`) get the same account and proxy checks plus the signer, queue, dataset and rate-limit checks of `check_bench_object`. A non-home bench copies production placement, and a placeholder database id is allowed only while `deployable` is false.

LIVE LAYER (`--live`, rediacc_ci.quality.region_consistency_live; `main` is in rediacc_ci.quality.region_consistency): the same four targets against Cloudflare.

ANTI-VACUITY. Fewer than 4 targets, a missing toml or profile, or zero parsed bindings is exit 2. The success line prints the counts. `--selftest` plants one drift per class into a copy of the real inputs and requires each to go red, and plants benign changes that must stay green.

Exit 0 consistent, 1 drift, 2 no verdict.
"""

from __future__ import annotations

import dataclasses
import inspect
import json
import re
import tomllib
from typing import TYPE_CHECKING

from rediacc_ci.deploy import account_secrets_local as local_push
from rediacc_ci.deploy import proxy_configs
from rediacc_ci.deploy import set_account_worker_secrets as pusher
from rediacc_ci.ops import bench_preflight
from rediacc_ci.well_known import OPS_HEALTH_ORIGIN, PRODUCT_DOMAIN

if TYPE_CHECKING:
    import pathlib

SELF = "region-consistency"
# The schedules private/account/src/entry/cloudflare.ts `scheduled` dispatches on: the hourly backup and forensics pass, the 03:00 sweep and the five-minute forensics detector. A config without one never runs that duty.
CRONS = ("17 * * * *", "0 3 * * *", "*/5 * * * *")
EXPECTED_TARGETS = 4
REGIONS_REL = "regions.json"
SUPPLY_REL = ".ci/config/secret-supply.json"
BENCH_DEPLOY_REL = ".ci/rediacc_ci/ops/deploy_bench.py"
BENCH = "bench"
SHARED = "shared"
# The region whose live Cloudflare objects still carry the unsuffixed names (`account-bench`, `proxy-bench`, `configs-bench`) until PLAN-multi-region-bench M2 and PLAN-d1-eu-jurisdiction B1-B5 recreate them as `-eu`. Only the live-name pattern in bench_expected and the placement rule read it; files, profiles, store entries and record paths treat every region alike.
LIVE_UNSUFFIXED_REGION = "eu"
BENCH_KEYS = (
    "host",
    "proxyHost",
    "workerName",
    "proxyWorkerName",
    "signerWorkerName",
    "d1",
    "controlD1",
    "r2",
    "backupR2",
    "auditR2",
    "forensicsR2",
    "forensicsQueue",
    "r2Jurisdiction",
    "r2Location",
    "queue",
    "dataset",
    "rateLimits",
    "otlp",
    "config",
    "deployable",
)
CLASSES = ("regions", "account", "proxy", "profile")

# Names a regional profile binds that the pusher does not read: account_secrets_local's own preflight (wrangler token and account, and the Turnstile drift check that compares the site key with the secret).
PREFLIGHT_NAMES = frozenset({"CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID", "TURNSTILE_SITE_KEY"})
# The secret families every bench shares, bound under the bare `_BENCH` store name (profile `F_BENCH > F`).
BENCH_FAMILIES = (
    "AWS_SES_ACCESS_KEY_ID",
    "AWS_SES_SECRET_ACCESS_KEY",
    "OBS_OTLP_CREDENTIALS",
    "CLOUDFLARE_TURNSTILE_SECRET_KEY",
)
# The families one bench owns, bound under its own `_BENCH_<REGION>` store name (profile `F_BENCH_<R> > F`).
BENCH_OWN_FAMILIES = (
    "ACCOUNT_CONFIG_SERVER_KEY",
    "ACCOUNT_BACKUP_STORE_KEK",
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY",
)
# The bench root login entries, bound under the bench's own `_<REGION>` store name by its login and deploy profiles (`F_<R> > F`).
BENCH_ROOT_FAMILIES = ("BENCH_ROOT_PASSWORD", "BENCH_ROOT_TOTP_SEED")
# The signing and session store names every regional profile binds and bench binds the same way, unaliased (production key, operator 2026-10-29). The licence private key is not among them since PLAN-enterprise-isolation S4: account Workers sign through LICENSE_SIGNER and the deploy-signer profile carries the key.
BENCH_UNALIASED = (
    "ACCOUNT_ED25519_PUBLIC_KEY",
    "ACCOUNT_X25519_PRIVATE_KEY",
    "ACCOUNT_X25519_PUBLIC_KEY",
    "ACCOUNT_SERVER_API_KEY",
    "ACCOUNT_JWT_SECRET",
)
# The licence private key stays out of the bench profile in any spelling, aliased or not: the bench account Worker signs through LICENSE_SIGNER (test_gate_region_consistency.py plants it bound and aliased).
BENCH_FORBIDDEN = ("ACCOUNT_ED25519_PRIVATE_KEY",)
OPS_HEALTH_INGEST_URL = OPS_HEALTH_ORIGIN + "/v1/ingest"
# Vars each channel's account toml carries beyond REGION / WEBAUTHN_RP_ID / WEBAUTHN_ORIGIN, with the value where it is fixed.
CHANNEL_VARS: dict[str, dict[str, str | None]] = {
    # ENVIRONMENT=edge stays on the shared Workers: it picks the CLI's update channel (private/account/src/app.ts:234).
    # OPS_HEALTH_INGEST_URL on every account Worker: the cron heartbeat's ingest endpoint (PLAN-cloud-inventory DI10, DI11).
    # REDIACC_AI is the switch of Rediacc AI: on on every bench, and in production what .ci/config/rediacc-ai.json says, which rediacc_ci.deploy.proxy_configs holds.
    SHARED: {
        "ENVIRONMENT": "edge",
        "OPS_HEALTH_INGEST_URL": OPS_HEALTH_INGEST_URL,
        "REDIACC_AI": None,
        "AI_STOPPED_CALLS": None,
    },
    # Bench-only switches, each documented in wrangler.bench-eu.toml as "never add to a production config".
    BENCH: {
        "ENVIRONMENT": "bench",
        "ALLOWED_EMAIL_DOMAINS": None,
        "TURNSTILE_ENABLED": "false",
        "EMAIL_CAPTURE_D1": "true",
        "REDIACC_AI": "on",
        "AI_STOPPED_CALLS": "trust",
        "CONFIG_OBJECT_SWEEP": "count",
        "REDIACC_MCP_APPROVALS": "on",
        "OPS_HEALTH_INGEST_URL": OPS_HEALTH_INGEST_URL,
    },
}
# Vars one target carries beyond its channel's. The home bench is the advisory authoring install that bench runs curate on (PLAN-ai-security-fixes-mobile Design F4); the other benches pull its feed.
TARGET_VARS: dict[str, dict[str, str | None]] = {
    "bench-eu": {"ADVISORY_AUTHORING": "true"},
}
# Service bindings one target carries beyond the reference's, each with the Worker it names. Declared here it is REQUIRED there, and the same binding on any other target is a finding.
TARGET_SERVICES: dict[str, dict[str, str]] = {
    # The one bench with a website of its own: the legal texts of the next release are public only after it (private/account/src/services/legal-site.ts reads the binding on a bench alone).
    "bench-eu": {"LEGAL_SITE": "www-bench"},
}
PROXY_ENVIRONMENT = {SHARED: "edge", BENCH: "bench"}
# (target, shape field) -> the reason it may differ from the reference. Printed every run, so an exemption stays visible.
SHAPE_EXCEPTIONS: dict[tuple[str, str], str] = {
    (BENCH, "assets.directory"): (
        "bench builds its keyless portal into ./bench/dist so a bench build can never ship to "
        "stable (wrangler.bench-eu.toml, 2026-10-28 incident)"
    ),
}


@dataclasses.dataclass(frozen=True)
class Target:
    """One of the four: every name derived from the pattern, plus where its declarations live."""

    id: str
    channel: str
    region: str
    suffix: str
    account_worker: str
    proxy_worker: str
    d1: str
    config_bucket: str
    backup_bucket: str
    domain: str
    jurisdiction: str | None
    otlp: str
    # The D1 database's own jurisdiction (creation-only on Cloudflare); None while the database sits under a location hint.
    d1_jurisdiction: str | None = None
    # The console audit bucket (AUDIT_BUCKET, same jurisdiction as the config bucket), the forensics evidence bucket (a var, since it lives in another Cloudflare account) and the forensics compaction queue.
    audit_bucket: str = ""
    forensics_bucket: str = ""
    forensics_queue: str = ""
    # The region a bench serves (its `[vars] REGION`); empty for a shared target, which serves its own id.
    serves: str = ""

    @property
    def account_toml(self) -> str:
        return "workers/account/wrangler.%s.toml" % self.file_stem

    @property
    def proxy_toml(self) -> str:
        return "workers/proxy/wrangler.%s.toml" % self.file_stem

    @property
    def file_stem(self) -> str:
        return self.id if self.channel == BENCH else self.region

    @property
    def profile(self) -> str:
        if self.channel == BENCH:
            return bench_preflight.profile_for("deploy", self.serves)
        return local_push.profile_name(self.region)


@dataclasses.dataclass(frozen=True)
class Finding:
    target: str
    cls: str
    message: str

    def line(self) -> str:
        return "  %-11s %-8s %s" % (self.target, self.cls, self.message)


class NoVerdictError(Exception):
    """The gate cannot rule: an input is missing or unreadable."""


def d1_name(rid: str, d1_jurisdiction: str | None) -> str:
    """`account-<r>`, plus `-j` exactly when the database was created under a jurisdiction (no rename exists, PLAN-d1-eu-jurisdiction Design 1)."""
    return "account-%s%s" % (rid, "-j" if d1_jurisdiction else "")


def pattern(
    channel: str,
    rid: str,
    jurisdiction: str | None,
    d1_jurisdiction: str | None = None,
) -> Target:
    """The target every regions.json row and the bench constants must equal."""
    domain = (
        "%s-%s.%s" % (BENCH, rid, PRODUCT_DOMAIN)
        if channel == BENCH
        else "%s.%s" % (rid, PRODUCT_DOMAIN)
    )
    return Target(
        id=bench_key(rid) if channel == BENCH else rid,
        channel=channel,
        region=rid,
        suffix=rid.upper(),
        account_worker="account-%s" % rid,
        proxy_worker="proxy-%s" % rid,
        d1=d1_name(rid, d1_jurisdiction),
        config_bucket="configs-%s" % rid,
        backup_bucket="backups-%s" % rid,
        domain=domain,
        jurisdiction=jurisdiction,
        otlp=rid,
        d1_jurisdiction=d1_jurisdiction,
        audit_bucket="audit-%s" % rid,
        forensics_bucket="forensics-%s" % rid,
        forensics_queue="forensics-compact-%s" % rid,
    )


def bench_key(rid: str) -> str:
    return "%s-%s" % (BENCH, rid)


def bench_expected(rid: str, d1_jurisdiction: str | None) -> dict[str, str]:
    """The names region `rid`'s bench `bench` object must carry: the host is `bench-<r>.<domain>` for every region; the Worker, bucket, queue and dataset names are the live ones, unsuffixed for LIVE_UNSUFFIXED_REGION and `-<r>` for the others."""
    home = rid == LIVE_UNSUFFIXED_REGION
    sfx = "" if home else "-" + rid
    host = "bench-%s.%s" % (rid, PRODUCT_DOMAIN)
    return {
        "host": host,
        "proxyHost": "proxy." + host,
        "workerName": "account-bench" + sfx,
        "proxyWorkerName": "proxy-bench" + sfx,
        "signerWorkerName": "signer-bench-" + rid,
        "d1": "account-bench%s%s" % (sfx, "-j" if d1_jurisdiction else ""),
        "controlD1": "control-bench-" + rid,
        "r2": "configs-bench" + sfx,
        "backupR2": "backups-bench" + sfx,
        "auditR2": "audit-bench" + sfx,
        "forensicsR2": "forensics-bench" + sfx,
        "forensicsQueue": "forensics-compact-bench" + sfx,
        "queue": "backup-replicate-bench" + sfx,
        "dataset": "telemetry_bench" + ("" if home else "_" + rid),
        "otlp": BENCH,
        "config": rid + "-bench",
    }


def _named(value: object) -> object:
    return value.get("name") if isinstance(value, dict) else value


def bench_target(row: dict) -> Target:
    """The Target of one region's bench, every name read from that row's `bench` object."""
    rid = str(row.get("id", ""))
    bench = row["bench"]
    d1 = bench.get("d1") if isinstance(bench.get("d1"), dict) else {}
    return Target(
        id=bench_key(rid),
        channel=BENCH,
        region=rid,
        suffix="%s_%s" % (BENCH.upper(), rid.upper()),
        account_worker=str(bench.get("workerName")),
        proxy_worker=str(bench.get("proxyWorkerName")),
        d1=str(d1.get("name")),
        config_bucket=str(_named(bench.get("r2"))),
        backup_bucket=str(_named(bench.get("backupR2"))),
        audit_bucket=str(_named(bench.get("auditR2"))),
        forensics_bucket=str(_named(bench.get("forensicsR2"))),
        forensics_queue=str(bench.get("forensicsQueue")),
        domain=str(bench.get("host")),
        jurisdiction=bench.get("r2Jurisdiction"),
        otlp=str(bench.get("otlp")),
        d1_jurisdiction=d1.get("jurisdiction"),
        serves=rid,
    )


def bench_object_findings(rows: list[dict]) -> list[Finding]:
    """Every regions.json `bench` object held to its pattern, to production's placement for a non-home region, and to its siblings' rate-limit ids."""
    found: list[Finding] = []
    seen_limits: dict[str, str] = {}
    for row in rows:
        rid = str(row.get("id", ""))
        tid = bench_key(rid)
        bench = row.get("bench")
        if not isinstance(bench, dict):
            continue
        missing = [k for k in BENCH_KEYS if k not in bench]
        if missing:
            found.append(
                Finding(tid, "regions", "regions.json bench object lacks %s" % ", ".join(missing))
            )
            continue
        d1 = bench["d1"] if isinstance(bench["d1"], dict) else {}
        want = bench_expected(rid, d1.get("jurisdiction"))
        got = {k: _named(bench.get(k)) for k in want}
        got["d1"] = d1.get("name")
        for field, expect in want.items():
            if got[field] != expect:
                found.append(
                    Finding(
                        tid,
                        "regions",
                        "regions.json bench.%s is %r, the pattern says %r"
                        % (field, got[field], expect),
                    )
                )
        if not isinstance(bench["deployable"], bool):
            found.append(
                Finding(tid, "regions", "regions.json bench.deployable is not true or false")
            )
        if rid != LIVE_UNSUFFIXED_REGION:
            row_d1 = row.get("d1")
            prod_d1: dict = row_d1 if isinstance(row_d1, dict) else {}
            placement = (
                ("d1.location", d1.get("location"), prod_d1.get("location")),
                ("d1.jurisdiction", d1.get("jurisdiction"), prod_d1.get("jurisdiction")),
                ("r2Location", bench["r2Location"], prod_d1.get("location")),
                ("r2Jurisdiction", bench["r2Jurisdiction"], row.get("r2Jurisdiction")),
            )
            for field, have, prod in placement:
                if have != prod:
                    found.append(
                        Finding(
                            tid,
                            "regions",
                            "regions.json bench.%s is %r, production %s places it at %r"
                            % (field, have, rid, prod),
                        )
                    )
        limits = bench["rateLimits"] if isinstance(bench["rateLimits"], dict) else {}
        for name in ("audit", "config"):
            ident = limits.get(name)
            if not isinstance(ident, str) or not ident:
                found.append(
                    Finding(
                        tid, "regions", "regions.json bench.rateLimits.%s is %r" % (name, ident)
                    )
                )
            elif ident in seen_limits:
                found.append(
                    Finding(
                        tid,
                        "regions",
                        "regions.json bench.rateLimits.%s %r is also %s's"
                        % (name, ident, seen_limits[ident]),
                    )
                )
            else:
                seen_limits[ident] = tid
    return found


def extra_bench_targets(doc: dict) -> list[Target]:
    """The benches beyond the home one: one Target per other region row that carries a `bench` object."""
    return [
        bench_target(r)
        for r in doc.get("regions", [])
        if isinstance(r.get("bench"), dict) and r.get("id") != LIVE_UNSUFFIXED_REGION
    ]


def targets_from(doc: dict) -> tuple[list[Target], list[Finding]]:
    """The four targets, and every regions.json value that disagrees with its pattern.

    The bench target is read from the home region's `bench` object, whose jurisdiction makes the bench D1 name carry `-j` the way a `d1.jurisdiction` does; the other regions' benches come from `extra_bench_targets`, and their objects are held to the same patterns here.
    """
    rows = doc.get("regions") if isinstance(doc, dict) else None
    if not isinstance(rows, list) or not rows:
        raise NoVerdictError("regions.json has no `regions` list; nothing to compare")
    out: list[Target] = []
    found: list[Finding] = []
    for row in rows:
        rid = row.get("id", "")
        jur = row.get("r2Jurisdiction")
        d1_row = row.get("d1")
        d1_jur = d1_row.get("jurisdiction") if isinstance(d1_row, dict) else None
        fields = (
            "workerName",
            "proxyWorkerName",
            "d1",
            "r2",
            "backupR2",
            "auditR2",
            "forensicsR2",
            "forensicsQueue",
            "domain",
        )
        t = pattern(SHARED, rid, jur, d1_jur)
        want = (
            t.account_worker,
            t.proxy_worker,
            t.d1,
            t.config_bucket,
            t.backup_bucket,
            t.audit_bucket,
            t.forensics_bucket,
            t.forensics_queue,
            t.domain,
        )
        for field, expect in zip(fields, want, strict=True):
            got = row.get(field)
            got = got.get("name") if isinstance(got, dict) else got
            if got != expect:
                found.append(
                    Finding(
                        t.id,
                        "regions",
                        "regions.json %s is %r, the pattern says %r" % (field, got, expect),
                    )
                )
        out.append(t)
        if row.get("secretSuffix") != rid.upper():
            found.append(
                Finding(
                    rid,
                    "regions",
                    "secretSuffix %r is not %r" % (row.get("secretSuffix"), rid.upper()),
                )
            )
        if not isinstance(d1_row, dict) or "jurisdiction" not in d1_row:
            found.append(
                Finding(
                    rid,
                    "regions",
                    "regions.json d1 carries no jurisdiction key (null is a value; absent is not)",
                )
            )
        if "r2Jurisdiction" not in row:
            found.append(
                Finding(
                    rid,
                    "regions",
                    "regions.json carries no r2Jurisdiction key (null is a value; absent is not)",
                )
            )
    home = next((r for r in rows if r.get("id") == LIVE_UNSUFFIXED_REGION), None)
    if not home or not isinstance(home.get("bench"), dict):
        raise NoVerdictError(
            "regions.json %s carries no bench object; a bench with no declaration is unchecked"
            % LIVE_UNSUFFIXED_REGION
        )
    found += bench_object_findings(rows)
    out.append(bench_target(home))
    return out, found


def blocks(doc: dict, kind: str) -> dict[str, dict]:
    return {
        str(b.get("binding") or b.get("name") or ""): b
        for b in doc.get(kind, [])
        if isinstance(b, dict)
    }


def account_shape(doc: dict) -> dict[str, object]:
    """The structural facts that must be equal across the four account tomls."""
    obs = doc.get("observability", {})
    assets = doc.get("assets", {})
    return {
        "top-level keys": sorted(doc),
        "main": doc.get("main"),
        "compatibility_date": doc.get("compatibility_date"),
        "compatibility_flags": doc.get("compatibility_flags"),
        "upload_source_maps": doc.get("upload_source_maps"),
        "triggers.crons": doc.get("triggers", {}).get("crons"),
        "d1 bindings": sorted(blocks(doc, "d1_databases")),
        "d1 migrations_dir": sorted({b.get("migrations_dir") for b in doc.get("d1_databases", [])}),
        "r2 bindings": sorted(blocks(doc, "r2_buckets")),
        "service bindings": sorted(blocks(doc, "services")),
        "var keys (base)": sorted(
            k for k in doc.get("vars", {}) if k in ("REGION", "WEBAUTHN_RP_ID", "WEBAUTHN_ORIGIN")
        ),
        "assets.binding": assets.get("binding"),
        "assets.directory": assets.get("directory"),
        "assets.not_found_handling": assets.get("not_found_handling"),
        "assets.run_worker_first": assets.get("run_worker_first"),
        "observability.enabled": obs.get("enabled"),
        "observability.logs.enabled": obs.get("logs", {}).get("enabled"),
        "observability.logs.invocation_logs": obs.get("logs", {}).get("invocation_logs"),
        "observability.logs.persist": obs.get("logs", {}).get("persist"),
        "observability.traces.enabled": obs.get("traces", {}).get("enabled"),
        "observability.traces.persist": obs.get("traces", {}).get("persist"),
    }


def _routes(doc: dict) -> list[tuple[object, object]]:
    return [
        (r.get("pattern"), r.get("custom_domain"))
        for r in doc.get("routes", [])
        if isinstance(r, dict)
    ]


def _destinations(doc: dict) -> tuple[object, object]:
    obs = doc.get("observability", {})
    return obs.get("logs", {}).get("destinations"), obs.get("traces", {}).get("destinations")


def forensics_queue_findings(t: Target, doc: dict) -> list[str]:
    """The forensics compaction queue of one account toml: the FORENSICS_COMPACT_QUEUE producer on `forensics-compact-<r>` and a consumer on the same queue, and the three crons `scheduled` dispatches on (the five-minute detector among them)."""
    out: list[str] = []
    queues = doc.get("queues", {})
    producers = {
        p.get("binding"): p.get("queue") for p in queues.get("producers", []) if isinstance(p, dict)
    }
    if producers.get("FORENSICS_COMPACT_QUEUE") != t.forensics_queue:
        out.append(
            "FORENSICS_COMPACT_QUEUE producer queue %r, expected %r"
            % (producers.get("FORENSICS_COMPACT_QUEUE"), t.forensics_queue)
        )
    consumers = [c.get("queue") for c in queues.get("consumers", []) if isinstance(c, dict)]
    if t.forensics_queue not in consumers:
        out.append("no queue consumer on %r (consumers %r)" % (t.forensics_queue, consumers))
    crons = doc.get("triggers", {}).get("crons")
    if crons != list(CRONS):
        out.append(
            "triggers.crons %r, the `scheduled` dispatch handles exactly %r" % (crons, list(CRONS))
        )
    return out


def check_account(t: Target, doc: dict, ref: dict[str, object]) -> list[Finding]:
    f: list[Finding] = []

    def bad(msg: str) -> None:
        f.append(Finding(t.id, "account", "%s: %s" % (t.account_toml, msg)))

    if doc.get("name") != t.account_worker:
        bad("name %r, expected %r" % (doc.get("name"), t.account_worker))
    want_routes = [(t.domain, True)]
    if _routes(doc) != want_routes:
        bad("routes %r, expected the custom domains %r" % (_routes(doc), want_routes))
    db = blocks(doc, "d1_databases").get("DB", {})
    if db.get("database_name") != t.d1:
        bad("DB database_name %r, expected %r" % (db.get("database_name"), t.d1))
    r2 = blocks(doc, "r2_buckets")
    for binding, want in (
        ("CONFIG_BUCKET", t.config_bucket),
        ("BACKUP_BUCKET", t.backup_bucket),
        ("AUDIT_BUCKET", t.audit_bucket),
    ):
        got = r2.get(binding, {})
        if got.get("bucket_name") != want:
            bad("%s bucket_name %r, expected %r" % (binding, got.get("bucket_name"), want))
        if got.get("jurisdiction") != t.jurisdiction:
            bad(
                "%s jurisdiction %r, regions.json says %r"
                % (binding, got.get("jurisdiction"), t.jurisdiction)
            )
    ex = blocks(doc, "services").get("EXECUTOR", {})
    if ex.get("service") != t.proxy_worker:
        bad("EXECUTOR service %r, expected %r" % (ex.get("service"), t.proxy_worker))
    revoker = blocks(doc, "services").get("AGENT_GRANT_REVOKER", {})
    if (revoker.get("service"), revoker.get("entrypoint")) != (t.proxy_worker, "GrantRevoker"):
        bad(
            "AGENT_GRANT_REVOKER service %r entrypoint %r, expected %r and 'GrantRevoker'"
            % (revoker.get("service"), revoker.get("entrypoint"), t.proxy_worker)
        )
    for msg in forensics_queue_findings(t, doc):
        bad(msg)
    want_vars: dict[str, str | None] = {
        "REGION": t.serves or t.region,
        "WEBAUTHN_RP_ID": t.domain,
        "WEBAUTHN_ORIGIN": "https://" + t.domain,
        **CHANNEL_VARS[t.channel],
        **TARGET_VARS.get(t.id, {}),
    }
    # Bench carries the bucket and region as vars too (PLAN-account-api-health B2): the env schema refuses the connection secrets without the bucket, never the bucket without the secrets, and deploy_bench pushes only the endpoint and keys.
    want_vars["ACCOUNT_FORENSICS_S3_BUCKET"] = t.forensics_bucket
    want_vars["ACCOUNT_FORENSICS_S3_REGION"] = "auto"
    got_vars = doc.get("vars", {})
    if sorted(got_vars) != sorted(want_vars):
        bad(
            "[vars] keys %s, the %s channel carries %s"
            % (sorted(got_vars), t.channel, sorted(want_vars))
        )
    for key, value in want_vars.items():
        if value is not None and key in got_vars and got_vars[key] != value:
            bad("[vars] %s=%r, expected %r" % (key, got_vars[key], value))
    want_dest = (["otlp-%s-logs" % t.otlp], ["otlp-%s-traces" % t.otlp])
    if _destinations(doc) != want_dest:
        bad("observability destinations %r, expected %r" % (_destinations(doc), want_dest))
    shape = account_shape(doc)
    own = TARGET_SERVICES.get(t.id, {})
    services = blocks(doc, "services")
    for binding, worker in own.items():
        named = services.get(binding, {}).get("service")
        if named != worker:
            bad("service binding %s names %r, expected %r" % (binding, named, worker))
    shape["service bindings"] = sorted(b for b in services if b not in own)
    for field, actual in shape.items():
        exempt = (BENCH if t.channel == BENCH else t.id, field) in SHAPE_EXCEPTIONS
        if actual != ref[field] and not exempt:
            bad("%s is %r where the reference target has %r" % (field, actual, ref[field]))
    return f


BENCH_VAR_FORENSICS = frozenset({"ACCOUNT_FORENSICS_S3_BUCKET", "ACCOUNT_FORENSICS_S3_REGION"})


def check_proxy(t: Target, doc: dict) -> list[Finding]:
    f: list[Finding] = []

    def bad(msg: str) -> None:
        f.append(Finding(t.id, "proxy", "%s: %s" % (t.proxy_toml, msg)))

    if doc.get("name") != t.proxy_worker:
        bad("name %r, expected %r" % (doc.get("name"), t.proxy_worker))
    want_routes = [("proxy." + t.domain, True)]
    if _routes(doc) != want_routes:
        bad("routes %r, expected the custom domains %r" % (_routes(doc), want_routes))
    services = blocks(doc, "services")
    for binding in ("ACCOUNT", "ISSUER"):
        if services.get(binding, {}).get("service") != t.account_worker:
            bad(
                "%s service %r, expected this target's account Worker %r"
                % (binding, services.get(binding, {}).get("service"), t.account_worker)
            )
    v = doc.get("vars", {})
    for key, want in (
        ("ACCOUNT_URL", "https://" + t.domain),
        ("REGION", t.serves or t.region),
        ("ENVIRONMENT", PROXY_ENVIRONMENT[t.channel]),
    ):
        if v.get(key) != want:
            bad("[vars] %s=%r, expected %r" % (key, v.get(key), want))
    want_dest = (["otlp-%s-logs" % t.otlp], ["otlp-%s-traces" % t.otlp])
    if _destinations(doc) != want_dest:
        bad("observability destinations %r, expected %r" % (_destinations(doc), want_dest))
    return f


def check_bench_object(t: Target, bench: dict, doc: dict) -> list[Finding]:
    """What a bench account toml carries that the `bench` object of its region row decides: the signer binding and its props, the replicate queue pair, the telemetry dataset, the rate-limit namespaces, and whether a placeholder database id is allowed."""
    f: list[Finding] = []

    def bad(msg: str) -> None:
        f.append(Finding(t.id, "account", "%s: %s" % (t.account_toml, msg)))

    signer = blocks(doc, "services").get("LICENSE_SIGNER", {})
    if signer.get("service") != bench.get("signerWorkerName"):
        bad(
            "LICENSE_SIGNER service %r, regions.json bench says %r"
            % (signer.get("service"), bench.get("signerWorkerName"))
        )
    want_props = {"tier": "shared", "region": t.serves}
    if signer.get("props") != want_props:
        bad("LICENSE_SIGNER props %r, expected %r" % (signer.get("props"), want_props))
    queue = str(bench.get("queue"))
    queues = doc.get("queues", {})
    producers = [p.get("queue") for p in queues.get("producers", []) if isinstance(p, dict)]
    consumers = [c for c in queues.get("consumers", []) if isinstance(c, dict)]
    producers = [p for p in producers if p != bench.get("forensicsQueue")]
    consumers = [c for c in consumers if c.get("queue") != bench.get("forensicsQueue")]
    if producers != [queue]:
        bad("queue producers %r, regions.json bench says [%r]" % (producers, queue))
    if [(c.get("queue"), c.get("dead_letter_queue")) for c in consumers] != [
        (queue, queue + "-dlq")
    ]:
        bad(
            "queue consumers %r, expected one on %r with dead letter %r"
            % (
                [(c.get("queue"), c.get("dead_letter_queue")) for c in consumers],
                queue,
                queue + "-dlq",
            )
        )
    datasets = [
        d.get("dataset") for d in doc.get("analytics_engine_datasets", []) if isinstance(d, dict)
    ]
    if datasets != [bench.get("dataset")]:
        bad("analytics dataset %r, regions.json bench says [%r]" % (datasets, bench.get("dataset")))
    limits = {n: b.get("namespace_id") for n, b in blocks(doc, "ratelimits").items()}
    raw_rate = bench.get("rateLimits")
    rate: dict = raw_rate if isinstance(raw_rate, dict) else {}
    want_limits = {"AUDIT_WRITE_LIMIT": rate.get("audit"), "CONFIG_WRITE_LIMIT": rate.get("config")}
    if limits != want_limits:
        bad("ratelimits %r, regions.json bench says %r" % (limits, want_limits))
    f.extend(
        Finding(t.id, "account", "%s: %s" % (t.account_toml, r))
        for r in proxy_configs.deployable_refusals(doc, bench)
    )
    return f


def check_d1_ids(targets: list[Target], docs: dict[str, dict]) -> list[Finding]:
    """Two targets sharing a database_id would write one database from two Workers: a copy-paste shape."""
    seen: dict[str, str] = {}
    f: list[Finding] = []
    for t in targets:
        uuid = blocks(docs[t.id], "d1_databases").get("DB", {}).get("database_id")
        if not uuid:
            f.append(Finding(t.id, "account", "%s: DB carries no database_id" % t.account_toml))
        elif str(uuid).startswith(proxy_configs.PLACEHOLDER_D1_ID):
            continue
        elif uuid in seen:
            f.append(
                Finding(
                    t.id,
                    "account",
                    "%s: DB database_id is also %s's" % (t.account_toml, seen[uuid]),
                )
            )
        else:
            seen[uuid] = t.id
    return f


def pusher_reads() -> frozenset[str]:
    """The names set_account_worker_secrets.read_env reads: its literals, from its own source, plus the bank names it reads in a loop over `SELLER_BANK_KEYS`."""
    literal = re.findall(
        r'os\.environ\.get\(\s*"([A-Z][A-Z0-9_]*)"', inspect.getsource(pusher.read_env)
    )
    return frozenset([*literal, *pusher.SELLER_BANK_KEYS])


def expected_store_names(t: Target, reads: frozenset[str], suffixes: set[str]) -> set[str]:
    """What the profile of a regional target must bind: what the pusher reads for it, minus what regions.json derives."""
    # The pusher still reads BACKUP_BUCKET_EDGE as a public bucket variable; the shared Worker never gets one, and it is no vault entry.
    derived = DERIVED_NAMES | {pusher.BUCKET_VAR_EDGE}
    own = pusher.BACKUP_PAIR_STABLE
    other = pusher.BACKUP_PAIR_EDGE
    names = set(reads) - derived - set(other)
    names -= {
        n for n in names if any(n.endswith("_" + s) for s in suffixes)
    }  # region literals, re-added below
    names |= set(own)
    for prefix in pusher.SUFFIXED_PREFIXES:
        names.add("%s_%s" % (prefix, t.suffix))
    if t.suffix == pusher.ASIA:
        names |= set(pusher.ASIA_BORROWS)
    channel = pusher.CHANNEL_STABLE
    for prefix in pusher.SUFFIXED_CHANNEL_PREFIXES:
        names.add("%s_%s_%s" % (prefix, t.suffix, channel))
    return names


# The non-secret inputs account_secrets_local.derive() takes from regions.json; never a store name. The selftest holds this set equal to derive()'s keys.
DERIVED_NAMES = frozenset(
    {
        "WORKER_NAME",
        "TARGET",
        "SUFFIX",
        "AWS_SES_REGION",
        "BACKUP_BUCKET_STABLE",
        "R2_JURISDICTION",
    }
)


def _store_names(profile: dict) -> list[str]:
    specs = list(profile.get("required", [])) + list(profile.get("optional", []))
    # `store > local`: the pusher reads the local name, and us and asia bind their `_EDGE` vault entries under the `_STABLE` local name.
    return [s.split(">")[-1].strip() for s in specs]


def normalize(name: str, t: Target) -> str:
    channel = pusher.CHANNEL_STABLE
    name = re.sub(r"_%s_%s$" % (t.suffix, channel), "_{R}_{C}", name)
    name = re.sub(r"_%s$" % t.suffix, "_{R}", name)
    return re.sub(r"_%s$" % channel, "_{C}", name)


def check_profiles(
    targets: list[Target], consumers: dict, bench_payload: list[str]
) -> list[Finding]:
    f: list[Finding] = []
    reads = pusher_reads()
    suffixes = {t.suffix for t in targets}
    norm: dict[str, set[str]] = {}
    for t in targets:
        prof = consumers.get(t.profile)
        if not isinstance(prof, dict):
            f.append(
                Finding(
                    t.id, "profile", "secret-supply.json has no consumer profile %r" % t.profile
                )
            )
            continue
        names = _store_names(prof)
        if t.channel == BENCH:
            f.extend(_check_bench_profile(t, prof, suffixes))
            continue
        want = expected_store_names(t, reads, suffixes)
        have = set(names)
        f.extend(
            Finding(
                t.id,
                "profile",
                "%s does not bind %s, which the pusher reads for this target" % (t.profile, n),
            )
            for n in sorted(want - have)
        )
        f.extend(
            Finding(
                t.id, "profile", "%s binds %s, which nothing reads for this target" % (t.profile, n)
            )
            for n in sorted(have - want - PREFLIGHT_NAMES)
        )
        norm[t.id] = {
            normalize(n, t)
            for n in have
            if not (t.suffix == pusher.ASIA and n in pusher.ASIA_BORROWS)
        }
    union = set().union(*norm.values()) if norm else set()
    f.extend(
        Finding(tid, "profile", "binds no %s where another region does" % n)
        for tid, s in sorted(norm.items())
        for n in sorted(union - s)
    )
    pushed = {k for k, _var, _src in pusher.KEYS}
    # The forensics bucket and region are bench [vars], so deploy_bench pushes neither; the pusher does push them to the shared regions.
    payload = set(bench_payload)
    pushed -= BENCH_VAR_FORENSICS
    if len(bench_payload) < len(pushed) // 2:
        raise NoVerdictError(
            "read %d key(s) from deploy_bench.secrets_payload(); the extractor lost the payload"
            % len(bench_payload)
        )
    f.extend(
        Finding(
            bench_key(LIVE_UNSUFFIXED_REGION),
            "profile",
            "deploy_bench.secrets_payload() does not push %s, which every regional Worker gets" % n,
        )
        for n in sorted(pushed - payload)
    )
    f.extend(
        Finding(
            bench_key(LIVE_UNSUFFIXED_REGION),
            "profile",
            "deploy_bench.secrets_payload() pushes %s, which no regional Worker gets" % n,
        )
        for n in sorted(payload - pushed)
    )
    return f


def _check_bench_profile(t: Target, prof: dict, suffixes: set[str]) -> list[Finding]:
    specs = [s.replace(" ", "") for s in [*prof.get("required", []), *prof.get("optional", [])]]
    f = [
        Finding(
            t.id, "profile", "%s does not bind `%s_%s > %s`" % (t.profile, family, suffix, family)
        )
        for suffix, families in ((BENCH.upper(), BENCH_FAMILIES), (t.suffix, BENCH_OWN_FAMILIES))
        for family in families
        if "%s_%s>%s" % (family, suffix, family) not in specs
    ]
    f.extend(
        Finding(t.id, "profile", "%s does not bind %s unaliased" % (t.profile, n))
        for n in BENCH_UNALIASED
        if n not in specs
    )
    f.extend(
        Finding(
            t.id,
            "profile",
            "%s binds `%s`, which must be the unaliased production name" % (t.profile, spec),
        )
        for spec in specs
        if ">" in spec and spec.split(">")[1] in BENCH_UNALIASED
    )
    f.extend(
        Finding(
            t.id, "profile", "%s binds `%s`, which no bench profile may carry" % (t.profile, spec)
        )
        for spec in specs
        if any(forbidden in spec for forbidden in BENCH_FORBIDDEN)
    )
    foreign = [*sorted(suffixes - {t.suffix}), pusher.CHANNEL_STABLE, pusher.CHANNEL_EDGE]
    stores = [s.split(">")[0] for s in specs]
    own = {"%s_%s" % (n, t.suffix) for n in BENCH_OWN_FAMILIES} | {
        "%s_%s" % (n, t.serves.upper()) for n in BENCH_ROOT_FAMILIES
    }
    # A store under this bench's own `_BENCH_<R>` suffix is its own even outside the listed families (the social
    # sign-in clients, 77d70b1771); it also ends in the production `_<R>` suffix, which alone would read as foreign.
    f.extend(
        Finding(t.id, "profile", "%s binds %s, another target's name" % (t.profile, store))
        for store in stores
        if store not in own
        and not store.endswith("_" + t.suffix)
        and any(store.endswith("_" + x) for x in foreign)
    )
    return f


def bench_payload_keys(text: str) -> list[str]:
    """The keys of the dict deploy_bench.secrets_payload() returns (the slice check:ci-worker-secret-names reads)."""
    start = text.find("\ndef secrets_payload(")
    body_start = text.find("\n    return {\n", start) if start >= 0 else -1
    end = text.find("\n    }\n", body_start) if body_start >= 0 else -1
    if end < 0:
        return []
    return re.findall(r'^\s+"([A-Z][A-Z0-9_]*)":', text[body_start:end], re.MULTILINE)


@dataclasses.dataclass
class Inputs:
    regions: dict
    account: dict[str, dict]
    proxy: dict[str, dict]
    consumers: dict
    bench_payload: list[str]
    # The benches beyond the home one: (target, account toml, proxy toml), one per other region row with a `bench` object.
    bench_regions: list[tuple[Target, dict, dict]] = dataclasses.field(default_factory=list)


def load(root: pathlib.Path) -> tuple[Inputs, list[Target], list[Finding]]:
    def read(rel: str) -> str:
        path = root / rel
        if not path.is_file():
            raise NoVerdictError(
                "%s does not exist; a target with no declaration is not consistent, it is unchecked"
                % rel
            )
        return path.read_text(encoding="utf-8")

    regions = json.loads(read(REGIONS_REL))
    targets, found = targets_from(regions)
    if len(targets) != EXPECTED_TARGETS:
        raise NoVerdictError(
            "built %d target(s), expected %d (3 shared regions, plus bench)"
            % (len(targets), EXPECTED_TARGETS)
        )
    account = {t.id: tomllib.loads(read(t.account_toml)) for t in targets}
    proxy = {t.id: tomllib.loads(read(t.proxy_toml)) for t in targets}
    consumers = json.loads(read(SUPPLY_REL)).get("consumers", {})
    payload = bench_payload_keys(read(BENCH_DEPLOY_REL))
    extras = [
        (t, tomllib.loads(read(t.account_toml)), tomllib.loads(read(t.proxy_toml)))
        for t in extra_bench_targets(regions)
    ]
    return Inputs(regions, account, proxy, consumers, payload, extras), targets, found


def offline(inputs: Inputs, targets: list[Target], found: list[Finding]) -> list[Finding]:
    ref_target = next(t for t in targets if t.channel == SHARED)
    ref = account_shape(inputs.account[ref_target.id])
    if not ref["r2 bindings"] or not ref["d1 bindings"]:
        raise NoVerdictError(
            "the reference toml %s parsed to zero R2 or D1 bindings" % ref_target.account_toml
        )
    out = list(found)
    for t in targets:
        out += check_account(t, inputs.account[t.id], ref)
        out += check_proxy(t, inputs.proxy[t.id])
    bench_rows = {r.get("id"): r.get("bench") for r in inputs.regions.get("regions", [])}
    for t in targets:
        if t.channel == BENCH and isinstance(bench_rows.get(t.serves), dict):
            out += check_bench_object(t, bench_rows[t.serves], inputs.account[t.id])
    docs = dict(inputs.account)
    for t, account_doc, proxy_doc in inputs.bench_regions:
        docs[t.id] = account_doc
        out += check_account(t, account_doc, ref)
        out += check_proxy(t, proxy_doc)
        out += check_bench_object(t, bench_rows[t.serves], account_doc)
    out += check_d1_ids([*targets, *(t for t, _a, _p in inputs.bench_regions)], docs)
    out += check_profiles(targets, inputs.consumers, inputs.bench_payload)
    return out


def report(
    targets: list[Target],
    findings: list[Finding],
    classes: tuple[str, ...],
    unchecked: tuple[tuple[str, str | None, str], ...] | list[tuple[str, str | None, str]] = (),
) -> list[str]:
    """One row per target, one column per class: ok, DRIFT, or UNCHECKED (a class whose listing failed is never ok)."""
    bad = {(f.target, f.cls) for f in findings}
    blind = {(cls, tid) for cls, tid, _why in unchecked}

    def cell(t: Target, c: str) -> str:
        if (t.id, c) in bad:
            return "DRIFT"
        return "UNCHECKED" if (c, None) in blind or (c, t.id) in blind else "ok"

    head = "  %-11s " % "target" + " ".join("%-9s" % c for c in classes)
    return [
        head,
        *("  %-11s " % t.id + " ".join("%-9s" % cell(t, c) for c in classes) for t in targets),
    ]
