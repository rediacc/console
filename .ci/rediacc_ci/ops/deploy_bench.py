"""Port of the retired bash deploy script (293 lines): deploy the account worker to a regional bench (`bench-eu.rediacc.cloud` for the default `--region eu`).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench [--region <eu|us|asia|all>] [--drill-forensics-partial]

ONE BENCH PER REGION (agent/plans/PLAN-multi-region-bench.md W3). `--region` picks the regions.json row whose `bench` object names the host, Worker, config (`wrangler.bench-eu.toml` for eu, `wrangler.bench-<region>.toml` for the others), signer and control database; `--region all` deploys every row marked `deployable`, in file order, and names each one it skips. A region marked not deployable is refused before anything runs, because its config still carries the placeholder database id. The deploy record is `.ci/cache/live-deploys/bench-<region>.json`; the signer step ensures and deploys THAT region's signer and control database only. `--region eu` is the default and behaves as it always did, with one exception: it no longer deploys `signer-bench-us` (that signer deploys with the us bench).

Bench is the internal "real Cloudflare D1" environment, deliberately NOT wired into CI or CD: a deploy is an operator running this by hand. The steps are the bash's, in order: re-exec under the `deploy-bench-<region>` Bitwarden profile (`rediacc_ci.core.bws_env exec`), resolve Cloudflare auth (`cf_auth`), preflight (`bench_preflight`: lockfile and R2 bucket), build the account portal SPA with the bench Turnstile sitekey, apply D1 migrations to the config's DB binding (`account-bench` for eu), `wrangler deploy --config wrangler.bench-eu.toml`, run `rotation check --for=bench` directly from private/account (not through the `rotation` profile), then push the worker secrets with `wrangler secret bulk`.

THE ROTATION CHECK ALWAYS COMPARES, AND ANYTHING BUT "IN SYNC" REFUSES THE PUSH (operator ruling 2026-10-13). The check reads the observability host's OTLP basicauth user names over plain OpenSSH, through `private/account/scripts/rotation/lib/observability-reader.ts`, with the three `OBS_READER_SSH_*` values this profile binds: the base64 of the machine's existing private key, the pinned known_hosts lines and `user@host[:port]`. No `rdc` login is involved. Exit 1 is drift; exit 2 is a credential that could not be read, which is reported as such with its cause and refuses the push as well, because an unread value is an uncompared one.

A PARTIAL WIPE REFUSES THE DEPLOY (PR-TASK a43284ad). While `bench-<region>-partial-wipe.json` exists (reset_bench writes it before it wipes anything and removes it only after the whole wipe and `config_blob_audit` passed) every form of this run exits 2 before any credential, naming the marker and the audit command; the D1 bookmark printed before the migrations is then not printed as a restore either. A restore hint always names `config_blob_audit` as the step after the restore, because R2 keeps no history: on 2026-11-27 a restore re-attached 585 rows to objects a killed wipe had deleted.

Resources (eu): D1 `account-bench`, R2 `configs-bench`, worker `account-bench`, domain `bench-eu.rediacc.cloud`; the other regions' names are in their regions.json `bench` object. The cleanup of the Cloudflare token runs on every way out, a supplied `CF_MANAGEMENT_TOKEN` included, as in the bash.

RULE T: WHERE THIS DELIBERATELY DIFFERS FROM THE BASH (each pinned by a test in `tests/test_ops_deploy_bench.py` that fails on the bash behaviour).

  1. ARGUMENTS ARE REJECTED. The script took no arguments and ignored every one it was given, so the bash script run with `--dry-run` (the natural thing to type before a deploy to a shared environment) performed a real deploy. An argument now exits 2 before anything runs; `-h`/`--help` prints usage.
  2. THE TOKEN-PROPAGATION WAIT IS TAKEN ONLY FOR A TOKEN THIS RUN MINTED (`cf_auth.await_propagation`: GET probes until every slow service the token grants accepts it twice in a row, at most 60 s, then a named error and exit 1). The bash's unconditional `sleep 5` existed because a freshly created management token can race Cloudflare's propagation; an operator-supplied token cannot.
  3. NO `jq`. Every JSON read and the secrets payload are built in-process, so the `require_cmd jq` precondition is gone.
  4. THE SIX REQUIRED SIGNING KEYS REPORT THROUGH THE LOGGER with the same wording, instead of bash's `script: line N: NAME: message` text, which named a line number that no longer meant anything after any edit.
  5. THE SECRETS ARE VALIDATED BEFORE THE FIRST REMOTE WRITE. The six signing keys, the non-empty checks and the OTLP probe ran after the migrations and the deploy, so a missing value left bench on new code with the old secrets, the 2026-09-24 failure shape (state changed, then refused). Only the rotation drift check still runs after the deploy, as it did.
  6. A FAILED STEP NAMES ITSELF. Under `set -e` a failing `npm install`, `vite build`, migration or deploy ended the script silently with that command's status; each exits 1 with `<step> failed (exit N)`.
  7. THE BACKUP CREDENTIAL HAS NO FALLBACK, AND THE BUCKET COMES FROM THE BINDING (`bench_bucket`: `wrangler.bench-eu.toml`'s BACKUP_BUCKET, not an env override or a literal; a differing exported value or a missing binding is a DeployError). The bash filled each empty `ACCOUNT_BACKUP_S3_*` value from the account-wide R2 token, and the profile supplied only that token, so the public bench Worker held a key that reaches every bucket in the account. Only the three `ACCOUNT_BACKUP_S3_*` names are read now, bound from the bench-scoped store entries, and a missing one is a DeployError naming it before the first remote write (agent/plans/PLAN-backup-credential-isolation.md B2).

  8. THE ROOT PRINCIPAL IS SEEDED (`seed_root`, after the secrets push, or alone with `--seed-root`). `reset_bench` drops every table and the deploy sets ROOT_EMAIL as a Worker secret, but nothing created the user, so the console `ExecutorIssuer` refused with ISSUER_OWNER_UNKNOWN and the bench proxy readiness failed (found 2026-10-26, worked around by registering the user by hand). The seed calls the server's own `POST /account/api/v1/auth/register` (bench has no `/test/*` surface and the captcha is off): one atomic batch that creates the user, its org, the owner membership and a live `inactive` COMMUNITY subscription, which is everything `ExecutorIssuerService.issue` checks. The password is the stored secret `BENCH_ROOT_PASSWORD` (operator ruling 2026-10-26: "Store a bench root password"), bound by the deploy-bench-<region> profile and sent on curl's stdin, never on argv and never printed; an unset or too-short value is a named SeedError before anything is registered. An answer of 409 EMAIL_EXISTS is the idempotent no-op, since registration is atomic and the user can only exist with its org and subscription; any other answer is a named SeedError. A user registered earlier with another password keeps it: `--set-root-password` moves it to the stored one through the server's own password-reset flow (item 9).

  9. THE STORED PASSWORD IS SET ON AN EXISTING ROOT USER THROUGH THE RESET FLOW (`set_root_password`, `--set-root-password`). The account server has no root route that sets a password, but it has `POST /account/api/v1/auth/forgot` (mails a reset link, kind `password-reset`) and `POST /account/api/v1/auth/reset {token, password}` (sets it, clears the lockout, revokes every session). Bench copies each outgoing email into the D1 table `captured_emails` (EMAIL_CAPTURE_D1, bench only), so the run asks for the link, reads the newest `password-reset` row for ROOT_EMAIL through `wrangler d1 execute` and posts the token with the stored password. The token is extracted in process and never printed, logged or put on argv. Wrangler authenticates with the Global API Key pair, as the documented captured-email read does.

  10. BENCH BINDS THE PRODUCTION KEY (operator rulings 2026-10-27 and 2026-10-29). The deploy-bench-<region> profile binds the unsuffixed session names and the ED25519 PUBLIC key (`ACCOUNT_ED25519_PUBLIC_KEY`, `ACCOUNT_X25519_*`, `ACCOUNT_SERVER_API_KEY`, `ACCOUNT_JWT_SECRET`) that the edge and stable account-secrets profiles bind (ED25519 fingerprint fb37f1ae16f8b7c0 through `renet_key_gate.key_fingerprint`), so a released renet verifies a bench licence. The ED25519 PRIVATE key is not in the account Worker's secret list: `signer-bench-eu` and `signer-bench-us` hold it (the deploy-signer profile) and `account-bench` signs through its LICENSE_SIGNER binding (agent/plans/PLAN-enterprise-isolation.md S4). The values are still read by name from the environment; only the profile binding changed, and `tests/test_ops_deploy_bench.py` pins it.

  11. A DEPLOY FROM A CLEAN BENCH REPEATS (finding 87f7acb9, `tests/test_deploy_bench_repeatability.py`). `_ensure_signers` creates the control databases (`control_db ensure --bench`) and deploys the region's own signer, `signer-bench-eu` for the default run and `signer-bench-<region>` otherwise (under the deploy-signer profile, which binds the private key) before the migrations, since Cloudflare refuses the account deploy with error 10143 while the `LICENSE_SIGNER` target Worker is missing. `_remove_retired_secrets` deletes a leftover `ACCOUNT_ED25519_PRIVATE_KEY` from `account-bench` (the listed names are read first, nothing else is deleted), because `requireSignerOnly` makes a Worker holding it answer 500. `smoke` then GETs `/account/api/v1/.well-known/server-info` and a last status other than 200 exits 1 naming it, so a Worker serving 500 is never a green deploy.

  12. THE FORENSICS HALF-CONFIG DRILL IS ONE NAMED SWITCH (`--drill-forensics-partial`, PLAN-account-api-health.md L1). A real deploy refuses a partly set `ACCOUNT_FORENSICS_S3_*` triple, since the Worker's `forensicsStoreFromEnv` throws on it and every `/account/api/v1/*` request then answers 500; the box proves that answer (`edge_region_smoke --origin` exits 1, the emergency mail goes out) and needs bench in exactly that state. The switch admits the half-set triple and pushes it as it stands: the names the environment holds are pushed, the rest go empty, and a triple with all three set is refused as not the case being drilled. With none exported it pushes ONE real bound, non-secret value, the bench R2 endpoint (`ACCOUNT_BACKUP_S3_ENDPOINT`, already bound by the profile), as the forensics endpoint and leaves the key pair empty, so no secret value is invented (the bucket var alone would not do: the Worker counts only the three secrets, and with none set it answers as "forensics off"). Because the drilled Worker answers 500 by design, the drill deploy runs neither the smoke nor the root seed and still records the live version. It is valid for one bench region (`--region eu|us|asia`, never `all`, a production region id or an unknown name) and for the deploy form only, and it refuses before any profile bind or remote write. The way back is the same command without the switch: the default path pushes the triple empty (`python3 -m rediacc_ci.ops.deploy_bench --region <r>`), after which the smoke is green.

THE SECRET VALUES ARE READ BY NAME FROM THE ENVIRONMENT, as the bash read them, and are never logged; the `OBS_OTLP_CREDENTIALS` validity probe reports only that the value is not a JSON {user, pass} object, never the value.
"""

from __future__ import annotations

import contextlib
import dataclasses
import functools
import json
import os
import pathlib
import re
import shutil
import string
import subprocess
import sys
import threading
import time
import tomllib
from datetime import UTC, datetime, timedelta
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import bws_env, resource_lock, wrangler
from rediacc_ci.deploy import (
    account_api_smoke,
    account_secret_set,
    deploy_account,
    deploy_record,
    deploy_signer,
    migration_guard,
    set_account_worker_secrets,
)
from rediacc_ci.enterprise import control_db
from rediacc_ci.ops import (
    bench_access,
    bench_preflight,
    cf_auth,
    config_blob_audit,
    push_backup_credentials,
)
from rediacc_ci.proof import live_tier, receipt
from rediacc_ci.proof import surfaces as proof_surfaces
from rediacc_ci.well_known import BENCH_ORIGIN, CONTACT_EMAIL, INFRA_DOMAIN, PRODUCT_DOMAIN

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping

BENCH_HOST = BENCH_ORIGIN.removeprefix("https://")

ACCOUNT_ID = cf_auth.DEFAULT_ACCOUNT_ID
WORKER_NAME = "account-bench"
CONFIG = bench_preflight.config_name(bench_preflight.DEFAULT_REGION)
DOMAIN = BENCH_HOST
# Bench is test-only (operator ruling 2026-10-13): the portal is built with NO site key, so the
# widget never renders, and wrangler.bench-eu.toml sets TURNSTILE_ENABLED=false for the API.
TURNSTILE_SITEKEY = ""
# The keyless bench portal is built OUTSIDE the production assets directory (`./dist` in every production and edge config), into the directory wrangler.bench-eu.toml's [assets] names. On 2026-10-28 this tool rebuilt workers/account/dist/account for bench and the next production deploy uploaded that keyless portal to stable eu/us/asia, so no login could pass the captcha. `bench_assets_refusal` and `check:ci-portal-sitekey-guard` hold the separation.
BENCH_ASSETS_REL = ("bench", "dist")
ALL_REGIONS = "all"
PRODUCTION_ASSETS_REL = ("dist",)
DEFAULT_REGION = bench_preflight.DEFAULT_REGION
PROFILE_ROLE = "deploy"
# The default region's deploy profile, for the callers that mean the default bench (live_proof, the drills); a deploy for another region names its own through bench_preflight.profile_for.
PROFILE = bench_preflight.profile_for(PROFILE_ROLE, DEFAULT_REGION)


@dataclasses.dataclass(frozen=True)
class Target:
    """One regional bench: the names a deploy of it uses, from the `bench` object of its regions.json row. The module constants above are the default region's names, pinned to that row by a test."""

    region: str
    config: str
    worker_name: str
    domain: str
    deployable: bool

    @property
    def signer_target(self) -> str:
        return "bench-%s" % self.region

    @property
    def record_rel(self) -> tuple[str, ...]:
        """`.ci/cache/live-deploys/bench-<region>.json`."""
        return (*VERSION_RECORD[:-1], "bench-%s.json" % self.region)


def target(region: str = DEFAULT_REGION, root=None) -> Target:
    """The bench of REGION. DeployError names an unknown region or a row without a bench object."""
    try:
        bench = bench_preflight.bench_object(region, root)
    except (OSError, ValueError, LookupError) as exc:
        raise DeployError(str(exc)) from None
    try:
        return Target(
            region,
            bench_preflight.config_name(region),
            str(bench["workerName"]),
            str(bench["host"]),
            bench["deployable"] is True,
        )
    except KeyError as exc:
        raise DeployError(
            "the bench object of region %r in regions.json has no %s" % (region, exc)
        ) from None


def deployable_regions(root=None) -> list[str]:
    """The regions `--region all` deploys: every bench row marked deployable, in regions.json order."""
    try:
        return [r for r in bench_preflight.bench_regions(root) if target(r, root).deployable]
    except (OSError, ValueError) as exc:
        raise DeployError("cannot read regions.json: %s" % exc) from None


MISSING = "%s missing from the deploy-bench-<region> profile"
HELP = (
    """Deploy the account worker to """
    + BENCH_HOST
    + """.

Usage:
  deploy_bench              deploy, then seed the root user
  deploy_bench --seed-root  only seed the root user (idempotent)
  deploy_bench --set-root-password
                            set BENCH_ROOT_PASSWORD on the existing root user (reset flow)
  deploy_bench --strict     deploy, refusing (not only warning) when a pending
                            migration's `-- requires:` plan box is still open
  deploy_bench --drill-forensics-partial
                            deploy with a half-set ACCOUNT_FORENSICS_S3_* triple on
                            purpose, so the Worker answers 500 (account-api-health L1
                            drill); one bench region only, no smoke and no seed. Redeploy
                            without it to restore

Every form takes --region <eu|us|asia> (default eu). --region all (deploy only)
deploys every region marked deployable in regions.json.

bench is IP-restricted (rediacc_ci.ops.bench_access): a 403 from bench means
run PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_access add-current first.

Credentials come from the deploy-bench-<region> Bitwarden profile; see
.ci/config/secret-supply.json. Cloudflare auth: CF_JOB_TOKEN (stored, never
deleted), CF_MANAGEMENT_TOKEN, or CF_GLOBAL_API_KEY + CF_EMAIL, or an interactive prompt.
"""
)


class DeployError(Exception):
    """A step failed; the message is printed and the run exits 1."""


# The three backup-plane values, read by these names and no others. The deploy-bench-<region> profile binds the two credential names from the bench-only store entries (`ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_BENCH_<REGION>`, `ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_BENCH_<REGION>`), a token scoped to object read and write on the bench backup bucket. There is NO fallback: the account-wide R2 token once filled these three slots whenever they were empty, which put an account-wide key on the public bench Worker (agent/plans/PLAN-backup-credential-isolation.md). `check:ci-backup-credential-isolation` refuses that fallback's return.
BACKUP_NAMES: tuple[str, ...] = (
    "ACCOUNT_BACKUP_S3_ENDPOINT",
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY",
)


# The sender the bench Worker mails from when AWS_SES_FROM is unset: the notify host of the product zone.
DEFAULT_SES_FROM = "noreply@notify.%s" % PRODUCT_DOMAIN

# The contact and alerts senders and recipients the bench Worker uses when the deploy-bench profile binds none: the same values production holds in the store (PLAN-email-sender-separation Design 2). An explicit environment value wins.
DEFAULT_CONTACT_FROM = "contact@notify.%s" % PRODUCT_DOMAIN
DEFAULT_ALERTS_FROM = "alerts@notify.%s" % PRODUCT_DOMAIN
DEFAULT_CONTACT_NOTIFY = CONTACT_EMAIL
DEFAULT_ALERTS_NOTIFY = "alerts@%s" % INFRA_DOMAIN


def db_name(region: str = DEFAULT_REGION) -> str:
    """The bench D1 database, as the DB binding of the region's bench config names it (the one declaration a repoint changes). Raises DeployError when the binding is missing."""
    config = target(region).config
    try:
        return bench_preflight.bench_names(
            paths.repo_root().joinpath(*push_backup_credentials.WORKER_DIR, config)
        ).database_name
    except (OSError, ValueError) as exc:
        raise DeployError("cannot read the bench D1 name from %s: %s" % (config, exc)) from exc


def __getattr__(name: str) -> str:
    """`deploy_bench.DB_NAME` (read by login_bench) stays the toml's name, resolved when read rather than frozen at import."""
    if name == "DB_NAME":
        return db_name()
    raise AttributeError("module %r has no attribute %r" % (__name__, name))


def _backup_values() -> tuple[str, str, str]:
    """The endpoint, key id and secret for the bench backup bucket. Raises DeployError naming the first one that is missing or empty."""
    endpoint = os.environ.get("ACCOUNT_BACKUP_S3_ENDPOINT") or ""
    key_id = os.environ.get("ACCOUNT_BACKUP_S3_ACCESS_KEY_ID") or ""
    secret = os.environ.get("ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY") or ""
    for name, value in zip(BACKUP_NAMES, (endpoint, key_id, secret), strict=True):
        if not value:
            raise DeployError(
                "%s is EMPTY for bench. The deploy-bench-<region> profile binds it (the key pair from "
                "the bench-scoped store entries, .ci/config/secret-supply.json); the "
                "account-wide R2 token is never a fallback for it" % name
            )
    return endpoint, key_id, secret


FORENSICS_NAMES = (
    "ACCOUNT_FORENSICS_S3_ENDPOINT",
    "ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID",
    "ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY",
)


DRILL_FORENSICS_PARTIAL = "--drill-forensics-partial"


def drill_forensics_refusal(region: str, root=None) -> str:
    """The empty string when REGION is one bench region the forensics half-config drill may break (a regions.json row with a bench object), else the refusal text naming the switch. `all`, a production region id and an unknown name are refused, because the switch deliberately leaves a Worker answering 500."""
    if region in bench_preflight.bench_regions(root):
        return ""
    return (
        "%s applies to one bench region (--region %s), not %r: it leaves the Worker answering 500 "
        "on purpose, so it names the bench it may break"
        % (DRILL_FORENSICS_PARTIAL, "|".join(bench_preflight.bench_regions(root)), region)
    )


def _forensics_values(drill_endpoint: str | None = None) -> tuple[str, str, str]:
    """The endpoint, key id and secret of the bench forensics bucket (PLAN-forensics-shipping FS12), read by these names. All three empty is valid: the Worker answers 503 FORENSICS_NOT_CONFIGURED until the profile binds them. The bucket and region are not secrets: the bench configs declare them as [vars] (the bucket is the `forensicsR2` name of the region's bench row), and the env schema refuses the secrets without the bucket, never the bucket without the secrets. A partly set triple is a DeployError, since the Worker throws on a half-configured store.

    `drill_endpoint` is a string only under `--drill-forensics-partial` (module docstring item 12): the half-set triple is then admitted as it stands, an all-empty triple takes `drill_endpoint` (a real bound, non-secret value) as its endpoint and nothing else, and an all-set triple is refused as not the case being drilled."""
    values = (
        os.environ.get("ACCOUNT_FORENSICS_S3_ENDPOINT") or "",
        os.environ.get("ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID") or "",
        os.environ.get("ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY") or "",
    )
    if drill_endpoint is not None:
        if all(values):
            raise DeployError(
                "%s: the forensics triple is fully set, which is not a half-set triple; deploy "
                "without the switch, or leave at least one of %s unset"
                % (DRILL_FORENSICS_PARTIAL, ", ".join(FORENSICS_NAMES))
            )
        if not any(values):
            values = (drill_endpoint, "", "")
        log.warn(
            "%s: pushing the half-set forensics triple (%s set); the Worker will answer 500 on "
            "every /account/api/v1 route until bench is deployed again without the switch"
            % (
                DRILL_FORENSICS_PARTIAL,
                ", ".join(n for n, v in zip(FORENSICS_NAMES, values, strict=True) if v),
            )
        )
        return values[0], values[1], values[2]
    if any(values) and not all(values):
        unset = [n for n, v in zip(FORENSICS_NAMES, values, strict=True) if not v]
        raise DeployError(
            "the bench forensics store is half configured, %s unset: bind all three names "
            "in the deploy-bench-<region> profile or none of them" % ", ".join(unset)
        )
    return values[0], values[1], values[2]


def bench_bucket(region: str = DEFAULT_REGION) -> str:
    """The bench backup bucket, read from the BACKUP_BUCKET binding in the region's bench config, the bucket the Worker reads and sweeps. An exported ACCOUNT_BACKUP_S3_BUCKET that differs from it, or a config with no such binding, is a DeployError."""
    return bench_backup_binding(region)[0]


def bench_backup_binding(region: str = DEFAULT_REGION) -> tuple[str, str]:
    """(bucket, jurisdiction) of the BACKUP_BUCKET binding; the jurisdiction is "" for a default-jurisdiction bucket. The checks of `bench_bucket` apply."""
    config = target(region).config
    config_path = paths.repo_root().joinpath(*push_backup_credentials.WORKER_DIR, config)
    try:
        _, bucket, jurisdiction = push_backup_credentials._config_binding(config_path)
    except push_backup_credentials.PushError as exc:
        raise DeployError(str(exc)) from exc
    if not bucket:
        raise DeployError("%s binds %s with no bucket_name" % (config, "BACKUP_BUCKET"))
    override = os.environ.get("ACCOUNT_BACKUP_S3_BUCKET") or ""
    if override and override != bucket:
        raise DeployError(
            "ACCOUNT_BACKUP_S3_BUCKET is %r but %s binds %r: the presign signer and the Worker's "
            "binding must name one bucket. Unset the variable; the bucket comes from the binding"
            % (override, config, bucket)
        )
    return bucket, jurisdiction


def require_nonempty(name: str, value: str) -> None:
    """A secret that reached the push empty would be pushed empty and validated happily by the worker."""
    if not value:
        raise DeployError(
            "%s is EMPTY for bench. Check its entry in Bitwarden (deploy-bench-<region> profile, "
            ".ci/config/secret-supply.json)" % name
        )


def otlp_credentials_valid(value: str) -> bool:
    """True when the value is a JSON object whose `user` and `pass` are strings (the one value the worker JSON.parses)."""
    try:
        decoded = json.loads(value)
    except ValueError:
        return False
    return (
        isinstance(decoded, dict)
        and isinstance(decoded.get("user"), str)
        and isinstance(decoded.get("pass"), str)
    )


def _meets_account_secret_set(
    build: Callable[..., dict[str, str]],
) -> Callable[..., dict[str, str]]:
    """The account Worker's secret set has one home (`account_secret_set`): a key the shared pusher gained and the bench payload lacks refuses the deploy instead of being left off bench. A decorator, so the payload stays the one literal dict the region-consistency extractor reads."""

    @functools.wraps(build)
    def checked(*args: object, **kwargs: object) -> dict[str, str]:
        payload = build(*args, **kwargs)
        try:
            account_secret_set.check("bench", list(payload))
        except account_secret_set.SecretSetError as exc:
            raise DeployError(str(exc)) from None
        return payload

    return checked


@_meets_account_secret_set
def secrets_payload(
    region: str = DEFAULT_REGION, drill_forensics_partial: bool = False
) -> dict[str, str]:
    """The `wrangler secret bulk` body, keys in the order the bash emitted them. Raises DeployError on a missing or empty required value. Only the backup bucket and its endpoint follow REGION; every other value is the profile's. DRILL_FORENSICS_PARTIAL admits a half-set forensics triple (module docstring item 12) and nothing else."""
    signing = {
        "ACCOUNT_ED25519_PUBLIC_KEY": os.environ.get("ACCOUNT_ED25519_PUBLIC_KEY") or "",
        "ACCOUNT_X25519_PRIVATE_KEY": os.environ.get("ACCOUNT_X25519_PRIVATE_KEY") or "",
        "ACCOUNT_X25519_PUBLIC_KEY": os.environ.get("ACCOUNT_X25519_PUBLIC_KEY") or "",
        "ACCOUNT_SERVER_API_KEY": os.environ.get("ACCOUNT_SERVER_API_KEY") or "",
        "ACCOUNT_JWT_SECRET": os.environ.get("ACCOUNT_JWT_SECRET") or "",
        "FREE_LICENSE_HMAC_KEY": os.environ.get("FREE_LICENSE_HMAC_KEY") or "",
        # The HMAC key of the executor route's free-budget customerKey (agent/plans/PLAN-sma-executor-cost.md Design 5); unset, a free-eligible org's executor route is refused.
        "FREE_BUDGET_KEY": os.environ.get("FREE_BUDGET_KEY") or "",
        # The Analytics Engine read token the portal's telemetry reads use (agent/plans/PLAN-d1-scaling.md W2).
        "ACCOUNT_AE_READ_TOKEN": os.environ.get("ACCOUNT_AE_READ_TOKEN") or "",
        # The AI Gateway logs-read token the nightly AI credit reconcile calls Cloudflare with (agent/plans/PLAN-console-ai-credits.md D8). Empty refuses the whole push below, like every signing value, not only the reconcile.
        "AI_GATEWAY_LOGS_TOKEN": os.environ.get("AI_GATEWAY_LOGS_TOKEN") or "",
        # Layer 3 of the config store; the deploy-bench-<region> profile binds the bench-only vault entry under this name (agent/plans/PLAN-config-server-key.md K2).
        "ACCOUNT_CONFIG_SERVER_KEY": os.environ.get("ACCOUNT_CONFIG_SERVER_KEY") or "",
        # Seals customer backup store credentials; the deploy-bench-<region> profile binds the bench-only vault entry under this name.
        "ACCOUNT_BACKUP_STORE_KEK": os.environ.get("ACCOUNT_BACKUP_STORE_KEK") or "",
        # The report signing pair (FR12); the deploy-bench-<region> profile binds the bench entries `REPORT_ED25519_{PRIVATE,PUBLIC}_KEY_BENCH` under these names.
        "REPORT_ED25519_PRIVATE_KEY": os.environ.get("REPORT_ED25519_PRIVATE_KEY") or "",
        "REPORT_ED25519_PUBLIC_KEY": os.environ.get("REPORT_ED25519_PUBLIC_KEY") or "",
    }
    for name, value in signing.items():
        if not value:
            raise DeployError(MISSING % name)
    require_nonempty("ROOT_EMAIL", os.environ.get("ROOT_EMAIL") or "")
    require_nonempty("AWS_SES_ACCESS_KEY_ID", os.environ.get("AWS_SES_ACCESS_KEY_ID") or "")
    require_nonempty("AWS_SES_SECRET_ACCESS_KEY", os.environ.get("AWS_SES_SECRET_ACCESS_KEY") or "")
    require_nonempty(
        "CLOUDFLARE_TURNSTILE_SECRET_KEY", os.environ.get("CLOUDFLARE_TURNSTILE_SECRET_KEY") or ""
    )
    endpoint, backup_key, backup_secret = _backup_values()
    backup_bucket, backup_jurisdiction = bench_backup_binding(region)
    forensics_endpoint, forensics_key, forensics_secret = _forensics_values(
        endpoint if drill_forensics_partial else None
    )
    otlp = os.environ.get("OBS_OTLP_CREDENTIALS") or ""
    require_nonempty("OBS_OTLP_CREDENTIALS", otlp)
    if not otlp_credentials_valid(otlp):
        raise DeployError(
            'OBS_OTLP_CREDENTIALS is not a JSON {"user","pass"} object for bench: '
            "re-mint it with ./run.sh rotation rotate otlp-bench"
        )
    return {
        "ACCOUNT_ED25519_PUBLIC_KEY": signing["ACCOUNT_ED25519_PUBLIC_KEY"],
        "ACCOUNT_X25519_PRIVATE_KEY": signing["ACCOUNT_X25519_PRIVATE_KEY"],
        "ACCOUNT_X25519_PUBLIC_KEY": signing["ACCOUNT_X25519_PUBLIC_KEY"],
        "ACCOUNT_SERVER_API_KEY": signing["ACCOUNT_SERVER_API_KEY"],
        "ACCOUNT_JWT_SECRET": signing["ACCOUNT_JWT_SECRET"],
        "FREE_LICENSE_HMAC_KEY": signing["FREE_LICENSE_HMAC_KEY"],
        "FREE_BUDGET_KEY": signing["FREE_BUDGET_KEY"],
        "ACCOUNT_AE_READ_TOKEN": signing["ACCOUNT_AE_READ_TOKEN"],
        "AI_GATEWAY_LOGS_TOKEN": signing["AI_GATEWAY_LOGS_TOKEN"],
        # The account whose Analytics Engine datasets the SQL API reads; every regional Worker gets it from the pusher.
        "CLOUDFLARE_ACCOUNT_ID": ACCOUNT_ID,
        "ACCOUNT_CONFIG_SERVER_KEY": signing["ACCOUNT_CONFIG_SERVER_KEY"],
        "ACCOUNT_BACKUP_STORE_KEK": signing["ACCOUNT_BACKUP_STORE_KEK"],
        "REPORT_ED25519_PRIVATE_KEY": signing["REPORT_ED25519_PRIVATE_KEY"],
        "REPORT_ED25519_PUBLIC_KEY": signing["REPORT_ED25519_PUBLIC_KEY"],
        "ROOT_EMAIL": os.environ.get("ROOT_EMAIL") or "",
        "AWS_SES_ACCESS_KEY_ID": os.environ.get("AWS_SES_ACCESS_KEY_ID") or "",
        "AWS_SES_SECRET_ACCESS_KEY": os.environ.get("AWS_SES_SECRET_ACCESS_KEY") or "",
        "AWS_SES_REGION": os.environ.get("AWS_SES_REGION") or "eu-central-1",
        "AWS_SES_FROM": os.environ.get("AWS_SES_FROM") or DEFAULT_SES_FROM,
        "AWS_SES_CONFIGURATION_SET": os.environ.get("AWS_SES_CONFIGURATION_SET") or "",
        "CLOUDFLARE_TURNSTILE_SECRET_KEY": os.environ.get("CLOUDFLARE_TURNSTILE_SECRET_KEY") or "",
        # A jurisdictional bucket lives at `<account>.<jurisdiction>.r2.cloudflarestorage.com`; the raw endpoint cannot see it.
        "ACCOUNT_BACKUP_S3_ENDPOINT": set_account_worker_secrets.apply_jurisdiction(
            endpoint, backup_jurisdiction
        ),
        "ACCOUNT_BACKUP_S3_BUCKET": backup_bucket,
        "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID": backup_key,
        "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY": backup_secret,
        "ACCOUNT_FORENSICS_S3_ENDPOINT": forensics_endpoint,
        "ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID": forensics_key,
        "ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY": forensics_secret,
        "OBS_OTLP_CREDENTIALS": otlp,
        "SELLER_NAME": os.environ.get("SELLER_NAME") or "",
        "SELLER_VAT_NUMBER": os.environ.get("SELLER_VAT_NUMBER") or "",
        "SELLER_REGISTRATION_NUMBER": os.environ.get("SELLER_REGISTRATION_NUMBER") or "",
        "SELLER_REGISTER_NAME": os.environ.get("SELLER_REGISTER_NAME") or "",
        "SELLER_ADDRESS_LINE1": os.environ.get("SELLER_ADDRESS_LINE1") or "",
        "SELLER_ADDRESS_LINE2": os.environ.get("SELLER_ADDRESS_LINE2") or "",
        "SELLER_CITY": os.environ.get("SELLER_CITY") or "",
        "SELLER_POSTAL_CODE": os.environ.get("SELLER_POSTAL_CODE") or "",
        "SELLER_COUNTRY": os.environ.get("SELLER_COUNTRY") or "",
        "SELLER_EMAIL": os.environ.get("SELLER_EMAIL") or "",
        # The bank transfer details and the invoice foot line (operator decision 2026-12-17), optional like the entity fields above; an unset one is left off the invoice.
        "SELLER_PAYEE_NAME": os.environ.get("SELLER_PAYEE_NAME") or "",
        "SELLER_IBAN": os.environ.get("SELLER_IBAN") or "",
        "SELLER_BANK_NAME": os.environ.get("SELLER_BANK_NAME") or "",
        "SELLER_BIC": os.environ.get("SELLER_BIC") or "",
        "SELLER_INVOICE_FOOTER": os.environ.get("SELLER_INVOICE_FOOTER") or "",
        "SALES_NOTIFY_EMAIL": os.environ.get("SALES_NOTIFY_EMAIL") or "",
        "CONTACT_FROM_EMAIL": os.environ.get("CONTACT_FROM_EMAIL") or DEFAULT_CONTACT_FROM,
        "ALERTS_FROM_EMAIL": os.environ.get("ALERTS_FROM_EMAIL") or DEFAULT_ALERTS_FROM,
        "CONTACT_NOTIFY_EMAIL": os.environ.get("CONTACT_NOTIFY_EMAIL") or DEFAULT_CONTACT_NOTIFY,
        "ALERTS_NOTIFY_EMAIL": os.environ.get("ALERTS_NOTIFY_EMAIL") or DEFAULT_ALERTS_NOTIFY,
        # The cron heartbeat's ingest bearer (PLAN-cloud-inventory DI10, DI11). No deploy-bench profile binds it, so bench pushes "" and posts no heartbeat: a bench Worker reports REGION eu|us|asia, and its `cron-<region>-*` source would answer for the production Worker of that region.
        "OPS_HEALTH_INGEST_TOKEN": "",
        # Social sign-in clients (PLAN-identity-sso L8): the deploy-bench-<region> profile aliases each `OAUTH_<P>_CLIENT_<ID|SECRET>_BENCH_<REGION>` entry to the plain name, and an unbound provider is "" (button hidden, start route 404).
        "OAUTH_GOOGLE_CLIENT_ID": os.environ.get("OAUTH_GOOGLE_CLIENT_ID") or "",
        "OAUTH_GOOGLE_CLIENT_SECRET": os.environ.get("OAUTH_GOOGLE_CLIENT_SECRET") or "",
        "OAUTH_GITHUB_CLIENT_ID": os.environ.get("OAUTH_GITHUB_CLIENT_ID") or "",
        "OAUTH_GITHUB_CLIENT_SECRET": os.environ.get("OAUTH_GITHUB_CLIENT_SECRET") or "",
        "OAUTH_GITLAB_CLIENT_ID": os.environ.get("OAUTH_GITLAB_CLIENT_ID") or "",
        "OAUTH_GITLAB_CLIENT_SECRET": os.environ.get("OAUTH_GITLAB_CLIENT_SECRET") or "",
        "OAUTH_MICROSOFT_CLIENT_ID": os.environ.get("OAUTH_MICROSOFT_CLIENT_ID") or "",
        "OAUTH_MICROSOFT_CLIENT_SECRET": os.environ.get("OAUTH_MICROSOFT_CLIENT_SECRET") or "",
        # The optional seller names, the interview and the chatbot settings: only the ones that hold a value.
        **set_account_worker_secrets.optional_settings(os.environ),
    }


def _feed_stdin(popen: subprocess.Popen, stdin: str | None) -> threading.Thread | None:
    """Write `stdin` to the child on a thread, so the output is read meanwhile (a child that fills its stdout before reading its input cannot deadlock) and a child that exits without reading it (BrokenPipeError) leaves its own output and exit status to say why."""
    if stdin is None or popen.stdin is None:
        return None
    pipe = popen.stdin

    def feed() -> None:
        try:
            pipe.write(stdin)
            pipe.close()
        except (BrokenPipeError, OSError):
            pass

    thread = threading.Thread(target=feed, daemon=True)
    thread.start()
    return thread


class StepFailedError(DeployError):
    """One step's child ended non-zero; `returncode` is its exit status."""

    def __init__(self, message: str, returncode: int) -> None:
        super().__init__(message)
        self.returncode = returncode


# A child ended by SIGKILL (rc 137 through a shell, -9 direct) on a loaded host is systemd-oomd's pressure kill, not a step failure; one retry after this wait runs the step again.
OOM_KILL_RETURNCODES = (137, -9)
OOM_RETRY_WAIT_S = 30.0


def _run(
    argv: list[str],
    cwd,
    what: str,
    env: dict[str, str] | None = None,
    stdin: str | None = None,
    capture: bool = False,
) -> str:
    """Run one step, once more after `OOM_RETRY_WAIT_S` when the child was killed (rc 137 or -9); any other non-zero exit is never retried."""
    try:
        return _run_once(argv, cwd, what, env, stdin, capture)
    except StepFailedError as first:
        if first.returncode not in OOM_KILL_RETURNCODES:
            raise
        print(
            "%s was killed (exit %d), likely systemd-oomd memory pressure; retrying once after %gs"
            % (what, first.returncode, OOM_RETRY_WAIT_S),
            file=sys.stderr,
        )
        time.sleep(OOM_RETRY_WAIT_S)
        try:
            return _run_once(argv, cwd, what, env, stdin, capture)
        except StepFailedError as second:
            if second.returncode not in OOM_KILL_RETURNCODES:
                raise
            raise StepFailedError(
                "%s failed twice with a kill (attempt 1 exit %d, attempt 2 exit %d): systemd-oomd memory pressure on a loaded host"
                % (what, first.returncode, second.returncode),
                second.returncode,
            ) from second


def _run_once(
    argv: list[str],
    cwd,
    what: str,
    env: dict[str, str] | None = None,
    stdin: str | None = None,
    capture: bool = False,
) -> str:
    """Run one step. With `capture` the combined output is returned and echoed line by line as it arrives, else the return is empty."""
    if capture:
        lines: list[str] = []
        with subprocess.Popen(
            argv,
            cwd=str(cwd),
            env=env,
            stdin=subprocess.PIPE if stdin is not None else None,
            text=True,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
        ) as popen:
            feeder = _feed_stdin(popen, stdin)
            for line in popen.stdout or ():
                sys.stdout.write(line)
                sys.stdout.flush()
                lines.append(line)
            if feeder is not None:
                feeder.join()
        if popen.returncode != 0:
            raise StepFailedError(
                "%s failed (exit %d)" % (what, popen.returncode), popen.returncode
            )
        return "".join(lines)
    proc = subprocess.run(
        argv,
        cwd=str(cwd),
        env=env,
        input=stdin,
        text=True if stdin is not None else None,
        check=False,
    )
    if proc.returncode != 0:
        raise StepFailedError("%s failed (exit %d)" % (what, proc.returncode), proc.returncode)
    return (proc.stdout or "") if capture else ""


# The surfaces a bench deploy proves live (the one definition is `live_tier.DEPLOY_RECORD_SURFACES`, which `live_tier.admit_deploy_record` digests at HEAD), and where the recorder reads the deployed version.
BENCH_SURFACES = live_tier.DEPLOY_RECORD_SURFACES[live_tier.BENCH_CACHE]
# Held in `built_identity`'s result for the `refuse_moved` comparison only.
WORKTREE_INPUTS = "worktree_inputs"
VERSION_RECORD = (".ci", "cache", "live-deploys", "bench-%s.json" % DEFAULT_REGION)
VERSION_PATTERN = re.compile(r"Current Version ID:\s*([0-9a-fA-F][0-9a-fA-F-]{7,})")


def built_identity(root) -> dict:
    """`proof.receipt.identity` of the checkout over BENCH_SURFACES plus their worktree digest, taken before the build: the code the deploy ships, which `refuse_moved` compares with the checkout at record time."""
    ident = receipt.identity(root, BENCH_SURFACES)
    ident[WORKTREE_INPUTS] = proof_surfaces.inputs(root, None, BENCH_SURFACES)
    return ident


def _moved_since(root, built: dict) -> list[str]:
    """The build inputs that moved between `built` and now: the surfaces' digest committed or in the worktree, or the checkout of a submodule they ship. HEAD moving alone, or dirt outside the surfaces, is not a move."""
    now = built_identity(root)
    moved = [key for key in ("inputs", WORKTREE_INPUTS) if built.get(key) != now.get(key)]
    moved.extend(
        "submodules." + sub
        for sub in proof_surfaces.selection(BENCH_SURFACES).submodules
        if (built.get("submodules") or {}).get(sub) != (now.get("submodules") or {}).get(sub)
    )
    return moved


def refuse_moved(root, built: dict, region: str = DEFAULT_REGION) -> None:
    """DeployError, before any record is written, when a surface input moved between `built` (taken before the build) and now: the record would carry a digest of code the deploy did not ship, and `live_tier.admit_deploy_record` would admit a head bench does not serve (agent/plans/PLAN-proof-tree.md D3). The deploy itself stands and is not rolled back."""
    moved = _moved_since(root, built)
    if moved:
        raise DeployError(
            "the tree moved during the deploy (%s changed between the build and the record), so "
            "no deploy record ties the deployed version to one head: %s is not written (the deploy "
            "itself is done and not rolled back); deploy again from a still tree"
            % (", ".join(moved), "/".join(target(region).record_rel))
        )


LEDGER_ROOT_ENV = "REDIACC_LEDGER_ROOT"


def record_home(root) -> pathlib.Path:
    """The checkout whose `.ci/cache` holds the deploy record: `$REDIACC_LEDGER_ROOT` when set, else the main checkout of `root` when `root` is a linked worktree (the proof tree, which `live_proof --ledger-root` reads the record from), else `root` itself."""
    named = os.environ.get(LEDGER_ROOT_ENV)
    if named:
        return pathlib.Path(named)
    root = pathlib.Path(root)
    try:
        done = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
            capture_output=True,
            text=True,
            check=False,
            timeout=30,
        )
    except (OSError, subprocess.SubprocessError):
        return root
    common = pathlib.Path(done.stdout.strip()) if done.returncode == 0 else None
    if common is None or common.name != ".git" or common.parent.resolve() == root.resolve():
        return root
    return common.parent


def record_version(root, output: str, live_version: str, region: str = DEFAULT_REGION) -> dict:
    """Write the region's deploy record (`.ci/cache/live-deploys/bench-<region>.json`) from `proof.receipt.identity` plus the version bench serves, and return it. DeployError, with nothing written, when the deploy `output` carries no `Current Version ID:` or `live_version` is empty.

    `version_id` is `live_version`, the 100% version read after the secrets push, because `wrangler secret bulk` creates a newer version than the one `wrangler deploy` printed (measured 2026-10-28: deploy printed 0b4e20ac, bench served bb3e1ba3); `deployed_version_id` keeps the printed one. `live_version` is required: a blank one is an error, never a silent fallback to the printed id.

    The record's `inputs` is the digest of BENCH_SURFACES at the head it names, the value `live_tier.admit_deploy_record` compares with a later HEAD's; `_deploy` calls `refuse_moved` first, so that digest is the code the deploy shipped."""
    record_rel = target(region).record_rel
    if not (live_version or "").strip():
        raise DeployError("the live bench version is unknown, so no version is recorded")
    match = VERSION_PATTERN.search(output)
    if not match:
        raise DeployError(
            "the wrangler deploy output carries no 'Current Version ID:' line, so the deployed "
            "version is not recorded in %s (the deploy itself is done and not rolled back)"
            % "/".join(record_rel)
        )
    record = {
        "version_id": live_version,
        "deployed_version_id": match.group(1),
        **receipt.identity(root, BENCH_SURFACES),
        "at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    receipt.write_atomic(
        record_home(root).joinpath(*record_rel), json.dumps(record, indent=2) + "\n"
    )
    return record


# A D1 bookmark as `wrangler d1 time-travel info` prints it: three 8-hex groups and a long hex tail.
BOOKMARK_PATTERN = re.compile(r"\b[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{8}-[0-9a-f]{16,}\b")


def restore_command(bookmark: str, region: str = DEFAULT_REGION) -> str:
    return (
        "cd %s && npx --no-install wrangler d1 time-travel restore %s --bookmark=%s --config %s"
        % (
            "workers/account",
            db_name(region),
            bookmark,
            target(region).config,
        )
    )


def restore_hint(bookmark: str, region: str = DEFAULT_REGION) -> list[str]:
    """The lines a D1 restore is printed as: the restore and then `config_blob_audit`, the next step every restore owes, since R2 keeps no history and a restored row may name an object deleted since the bookmark (2026-11-27: 585 such rows). While a partial-wipe marker exists the restore is not printed at all: the refusal names the marker and the audit instead (PR-TASK a43284ad)."""
    refusal = config_blob_audit.marker_refusal(region, "the D1 restore hint")
    if refusal:
        return ["  restore: NOT PRINTED. %s" % refusal]
    return [
        "  restore: %s" % restore_command(bookmark, region),
        "  then:    %s  (a restored row may name an object deleted since the bookmark)"
        % config_blob_audit.audit_command(region),
    ]


def capture_bookmark(worker_dir, region: str = DEFAULT_REGION) -> str | None:
    """Print the D1 bookmark taken BEFORE the migrations, with the exact restore command: a Worker rollback does not undo a migration, so the bookmark is the rollback handle. A failed capture is reported loudly and returns None; the deploy goes on (the migrations are not blocked on a read-only query, and the bash had no bookmark at all)."""
    database, config = db_name(region), target(region).config
    try:
        proc = subprocess.run(
            [*wrangler.ARGV, "d1", "time-travel", "info", database, "--config", config],
            cwd=str(worker_dir),
            capture_output=True,
            text=True,
            check=False,
        )
        found = BOOKMARK_PATTERN.search(proc.stdout or "")
        failure = (
            ""
            if proc.returncode == 0 and found
            else "wrangler d1 time-travel info exited %d%s"
            % (proc.returncode, "" if found else " and printed no bookmark")
        )
        detail = (proc.stderr or "").strip()
    except OSError as exc:
        found, failure, detail = None, "wrangler d1 time-travel info could not run", str(exc)
    if failure or not found:
        log.warn(
            "NO D1 BOOKMARK CAPTURED for %s (%s%s): the migrations below cannot be rolled back "
            "to a known point. Continuing."
            % (database, failure, "; " + detail.splitlines()[-1] if detail else "")
        )
        return None
    bookmark = found.group(0)
    log.info("D1 bookmark before migrations: %s" % bookmark)
    for line in restore_hint(bookmark, region):
        print(line)
    return bookmark


class ForeignProfileError(DeployError):
    """Another bench region's deploy profile is already bound in this environment."""


def _reexec_under_profile(argv: list[str], region: str = DEFAULT_REGION) -> int | None:
    """Run the same entry point under REGION's deploy profile (`deploy-bench-<region>`) and return its exit status; None when that profile is already bound. ForeignProfileError when another bench region's profile is bound, because `bws_env exec` keeps a name already set and the run would push that bench's keys to this one."""
    profiles = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    profile = bench_preflight.profile_for(PROFILE_ROLE, region)
    foreign = bench_preflight.foreign_profiles(PROFILE_ROLE, region, profiles)
    if foreign:
        raise ForeignProfileError(
            "deploy_bench --region %s refuses to run under %s: that profile binds another bench's "
            "keys and bws_env exec never overwrites a name already set; run it from an unbound shell"
            % (region, ", ".join(foreign))
        )
    if profile in profiles:
        return None
    root = paths.repo_root()
    env = dict(os.environ)
    ci = str(root / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    return subprocess.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            profile,
            "--",
            sys.executable,
            "-m",
            "rediacc_ci.ops.deploy_bench",
            *argv,
        ],
        env=env,
        check=False,
    ).returncode


# `rotation check` exits 0 in sync, 1 on drift (a live value was read and differs), 2 when nothing drifted but a credential could not be checked (the query failed, so nothing was compared). Pinned to EXIT_COULD_NOT_CHECK in private/account/scripts/rotation/commands/check.ts.
ROTATION_COULD_NOT_CHECK_RC = 2
# The TypeScript check run directly from private/account with the deploy environment, as `core.account` does after its profile bind: `./run.sh rotation` would bind the `rotation` bws profile and refuse without its token file.
ROTATION_CHECK_ARGV = [
    "npx",
    "--no-install",
    "tsx",
    "scripts/rotation/index.ts",
    "check",
    "--for=bench",
]


def _could_not_check_lines(stderr: str) -> list[str]:
    """The `  <credential>: <cause>` lines under the check's "could not check" header, so the refusal names each credential and why."""
    lines: list[str] = []
    collecting = False
    for line in stderr.splitlines():
        if "could not check" in line:
            collecting = True
        elif collecting and line.startswith("  ") and line.strip():
            lines.append(line.strip())
        elif collecting:
            collecting = False
    return lines


def deploy_store(env: Mapping[str, str]) -> str:
    """The store the profiles bound in `env` are read from. The rotation check is told, since only that store's values are pushed. DeployError when the setting cannot be read."""
    bound = [p for p in env.get(bws_env.PROFILES_ENV, "").split(",") if p]
    try:
        return bws_env.chosen_store(bound, env)[0]
    except bws_env.RefusalError as exc:
        raise DeployError(str(exc)) from None


def _rotation_check_env() -> dict[str, str]:
    """The deploy environment plus the bootstrap token, read the way `bws_env` reads it (the environment, else the token file). The check reads the OTLP store through `bws`, and no deploy-bench profile passes the token on, so a region run from a shell without BWS_ACCESS_TOKEN exported failed there. The value is only handed to the child, never printed."""
    env = dict(os.environ)
    if not env.get("CLOUDFLARE_API_TOKEN") and env.get("CF_JOB_TOKEN"):
        # The check reads Turnstile and the OTLP destinations with the deploy's cf-job token: resolveCloudflare does not read CF_JOB_TOKEN, and the Global API Key is break-glass.
        env["CLOUDFLARE_API_TOKEN"] = env["CF_JOB_TOKEN"]
    env[bws_env.STORE_OVERRIDE_ENV] = store = deploy_store(env)
    if store == bws_env.BITWARDEN and not env.get(bws_env.ACCESS_ENV):
        try:
            token = bws_env.read_token(env)
        except bws_env.RefusalError as exc:
            raise DeployError(str(exc)) from None
        if token:
            env[bws_env.ACCESS_ENV] = token
    return env


def _rotation_check(root) -> None:
    """Refuse the secrets push unless the check read every credential and found it in sync. Drift (exit 1) and a check that could not read a credential (exit 2) both refuse, and are worded apart: an unread value is not drift, and rotating does not fix it."""
    log.step("Rotation preflight: ./run.sh rotation check --for=bench")
    # The check's progress goes to stderr; it is echoed as it arrives and kept to name what could not be checked.
    seen: list[str] = []
    with subprocess.Popen(
        ROTATION_CHECK_ARGV,
        cwd=str(root / "private" / "account"),
        env=_rotation_check_env(),
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    ) as proc:
        for line in proc.stderr or ():
            sys.stderr.write(line)
            seen.append(line)
    rc = proc.returncode
    if rc == 0:
        return
    if rc == ROTATION_COULD_NOT_CHECK_RC:
        unchecked = _could_not_check_lines("".join(seen)) or ["(the check named no credential)"]
        raise DeployError(
            "rotation check could NOT READ every credential, so refusing to push secrets to bench\n"
            + "\n".join("  not checked, " + line for line in unchecked)
            + "\nthis is NOT drift: nothing was compared for the credentials above, and a rotation does not help.\n"
            "fix: the cause named on each line, then deploy again"
        )
    if rc != 1:
        raise DeployError("rotation check failed with exit %d, so refusing to push secrets" % rc)
    unchecked = _could_not_check_lines("".join(seen))
    raise DeployError(
        "rotation drift detected, so refusing to push stale secrets to bench\n"
        + (
            "".join("  not checked, " + line + "\n" for line in unchecked)
            + "the credentials above were also NOT read, so nothing was compared for them\n"
            if unchecked
            else ""
        )
        + "fix: run `./run.sh rotation rotate <slug>` for the credentials that drifted"
    )


# A Worker that accepts the connection and never answers must read as "no HTTP answer" (retried, then a named SeedError), not hang the deploy.
CURL_CONNECT_TIMEOUT_S = 10
CURL_MAX_TIME_S = 30


class SeedError(DeployError):
    """The root principal could not be created or confirmed."""


def _post_json(url: str, body: dict[str, str]) -> tuple[int, dict]:
    """POST the JSON body on curl's stdin (the password is never on argv) and return (HTTP status, decoded object). Status 0 means no HTTP answer."""
    proc = subprocess.run(
        [
            "curl",
            "-sS",
            "--connect-timeout",
            str(CURL_CONNECT_TIMEOUT_S),
            "--max-time",
            str(CURL_MAX_TIME_S),
            "-X",
            "POST",
            url,
            "-H",
            "Content-Type: application/json",
            "--data",
            "@-",
            "-w",
            "\n%{http_code}",
        ],
        input=json.dumps(body),
        capture_output=True,
        text=True,
        check=False,
    )
    text, _, status = (proc.stdout or "").rpartition("\n")
    try:
        code = int(status)
    except ValueError:
        code = 0
    try:
        decoded = json.loads(text) if text.strip() else {}
    except ValueError:
        decoded = {}
    return code, decoded if isinstance(decoded, dict) else {}


ROOT_LOGIN_ENV = "BENCH_ROOT_PASSWORD"
# The server's own bounds on a password (private/account/src/types/user.ts: min 8, max 128).
PASSWORD_MIN, PASSWORD_MAX = 8, 128


def root_password() -> str:
    """The stored bench root password, read by name from the environment (the deploy-bench-<region> profile binds it). SeedError naming the variable when it is unset or outside the server's length bounds; the value is never part of a message."""
    value = os.environ.get(ROOT_LOGIN_ENV) or ""
    if not value:
        raise SeedError(
            "%s is not set: the deploy-bench-<region> profile binds it from the store entry of the same "
            "name (.ci/config/secret-supply.json), written once with `bws_env store-from-env` "
            "(usage in rediacc_ci/core/bws_env.py)" % ROOT_LOGIN_ENV
        )
    if not PASSWORD_MIN <= len(value) <= PASSWORD_MAX:
        raise SeedError(
            "%s must be %d to %d characters (the server's bounds), not %d"
            % (ROOT_LOGIN_ENV, PASSWORD_MIN, PASSWORD_MAX, len(value))
        )
    return value


def _blocked_hint(status: int) -> str:
    """The fix a 403 from bench most likely needs: the zone rule of `bench_access` answered it."""
    return "; " + bench_access.HINT if status == 403 else ""


def seed_root(
    base_url: str | None = None,
    email: str | None = None,
    attempts: int = 6,
    sleep: Callable[[float], None] = time.sleep,
    region: str = DEFAULT_REGION,
) -> str:
    """Create the ROOT_EMAIL user with its org, membership and subscription through POST /account/api/v1/auth/register; return "created" or "exists". The password is `BENCH_ROOT_PASSWORD` (`root_password`). A 409 with code EMAIL_EXISTS is the no-op, and leaves an existing user's password alone (`set_root_password` changes that). A fresh deploy may still be warming up, so no HTTP answer or a 5xx is retried (`attempts`, 5 s apart); every other answer raises SeedError naming the status and the server's message, never the password."""
    root_email = email if email is not None else os.environ.get("ROOT_EMAIL") or ""
    if not root_email:
        raise SeedError("ROOT_EMAIL is not set, so there is no root user to seed on bench")
    password = root_password()
    base_url = base_url or "https://" + target(region).domain
    # The Worker serves its API under /account/api/v1 (private/account/src/routes/index.ts mounts /auth there); a bare /auth/register is a 404.
    url = base_url.rstrip("/") + "/account/api/v1/auth/register"
    last = "no HTTP answer"
    for attempt in range(attempts):
        if attempt:
            sleep(5)
        status, answer = _post_json(url, {"email": root_email, "password": password})
        if status == 201:
            return "created"
        if status == 409 and answer.get("code") == "EMAIL_EXISTS":
            return "exists"
        last = "HTTP %d: %s" % (status, answer.get("error") or "no error text") if status else last
        if 0 < status < 500:
            last += _blocked_hint(status)
            break
    raise SeedError(
        "seeding the bench root user %s failed (%s): the console ExecutorIssuer refuses with "
        "ISSUER_OWNER_UNKNOWN until it exists" % (root_email, last)
    )


# The reset link in the captured email: `<base>/account/reset-password?token=<raw>` (AuthService.createPasswordReset).
RESET_TOKEN = re.compile(r"reset-password\?token=([A-Za-z0-9_\-]+)")
EMAIL_SHAPE = re.compile(r"^[^\s'\"\\;]+@[^\s'\"\\;]+$")
# How long the mail is waited for: the Worker writes the capture before it answers /auth/forgot, so a short window covers D1 read lag.
MAIL_ATTEMPTS = 6
MAIL_WAIT_S = 3.0
CLOCK_SKEW = timedelta(seconds=60)
# wrangler d1 execute has no bind parameters, so the two values are quoted by `_sql_literal` into a fixed template.
MAIL_QUERY = string.Template(
    "SELECT text_body FROM captured_emails WHERE recipient = $recipient AND kind = 'password-reset' "
    "AND created_at >= $since ORDER BY created_at DESC LIMIT 1"
)


def _sql_literal(value: str) -> str:
    """A SQL string literal for `value`: single quotes doubled."""
    return "'" + value.replace("'", "''") + "'"


def _d1_rows(sql: str, region: str = DEFAULT_REGION) -> list[dict]:
    """`wrangler d1 execute <the region's bench database> --remote --json --command SQL` from the worker dir, authenticated with the Bearer token in `CLOUDFLARE_API_TOKEN` (the Global API Key pair only when no token is set), and the result rows. The stdout is never printed: it holds live links."""
    key, mail = os.environ.get("CF_GLOBAL_API_KEY"), os.environ.get("CF_EMAIL")
    env = dict(os.environ)
    if not env.get("CLOUDFLARE_API_TOKEN") and env.get("CF_JOB_TOKEN"):
        # The deploy-bench profile binds its cf-job token as CF_JOB_TOKEN (PLAN-cf-token-hardening B5); wrangler reads CLOUDFLARE_API_TOKEN.
        env["CLOUDFLARE_API_TOKEN"] = env["CF_JOB_TOKEN"]
    if env.get("CLOUDFLARE_API_TOKEN"):
        # The Bearer token (the resolved Auth) authenticates; the global-key names must not shadow it.
        for name in ("CLOUDFLARE_API_KEY", "CLOUDFLARE_EMAIL", "CF_API_KEY"):
            env.pop(name, None)
    elif key and mail:
        env.pop("CF_API_KEY", None)
        env["CLOUDFLARE_API_KEY"], env["CLOUDFLARE_EMAIL"] = key, mail
    else:
        raise SeedError(
            "CLOUDFLARE_API_TOKEN or CF_JOB_TOKEN, or CF_GLOBAL_API_KEY and CF_EMAIL, are required to read the captured email"
        )
    env["CLOUDFLARE_ACCOUNT_ID"] = ACCOUNT_ID
    argv = [
        *wrangler.ARGV,
        "d1",
        "execute",
        db_name(region),
        "--remote",
        "--config",
        target(region).config,
    ]
    argv.extend(["--json", "--command", sql])
    proc = subprocess.run(
        argv,
        cwd=str(paths.repo_root() / "workers" / "account"),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise SeedError("wrangler d1 execute failed (exit %d)" % proc.returncode)
    try:
        decoded = json.loads(proc.stdout)
        rows = decoded[0]["results"]
    except (ValueError, LookupError, TypeError):
        raise SeedError("wrangler d1 execute printed no result rows") from None
    return [r for r in rows if isinstance(r, dict)]


def set_root_password(
    base_url: str | None = None,
    email: str | None = None,
    sleep: Callable[[float], None] = time.sleep,
    rows: Callable[[str], list[dict]] | None = None,
    region: str = DEFAULT_REGION,
) -> None:
    """Set `BENCH_ROOT_PASSWORD` on the existing root user through the server's reset flow: POST /auth/forgot, read the `password-reset` mail bench copies into `captured_emails`, POST /auth/reset with the token and the stored password. SeedError names the failing step; neither the token nor the password is printed."""
    root_email = email if email is not None else os.environ.get("ROOT_EMAIL") or ""
    if not root_email:
        raise SeedError("ROOT_EMAIL is not set, so there is no root user to update on bench")
    if not EMAIL_SHAPE.match(root_email):
        raise SeedError("ROOT_EMAIL is not a plain address, so it is not put into a query")
    password = root_password()
    base_url = base_url or "https://" + target(region).domain
    rows = rows or functools.partial(_d1_rows, region=region)
    api = base_url.rstrip("/") + "/account/api/v1/auth/"
    since = (datetime.now(UTC) - CLOCK_SKEW).strftime("%Y-%m-%dT%H:%M:%S")
    status, answer = _post_json(api + "forgot", {"email": root_email})
    if status != 200:
        raise SeedError(
            "POST /auth/forgot answered HTTP %d: %s%s"
            % (status, answer.get("error") or "no error text", _blocked_hint(status))
        )
    sql = MAIL_QUERY.substitute(recipient=_sql_literal(root_email), since=_sql_literal(since))
    token = ""
    for attempt in range(MAIL_ATTEMPTS):
        if attempt:
            sleep(MAIL_WAIT_S)
        for row in rows(sql):
            found = RESET_TOKEN.search(str(row.get("text_body") or ""))
            token = found.group(1) if found else token
        if token:
            break
    if not token:
        raise SeedError(
            "no password-reset mail for %s reached captured_emails (is ROOT_EMAIL a registered "
            "user, and the address inside the bench email allowlist?)" % root_email
        )
    status, answer = _post_json(api + "reset", {"token": token, "password": password})
    if status != 200 or answer.get("reset") is not True:
        raise SeedError(
            "POST /auth/reset answered HTTP %d: %s"
            % (status, answer.get("error") or "no error text")
        )


def _set_password_and_report(region: str = DEFAULT_REGION) -> None:
    log.step(
        "Setting the stored root password on %s at https://%s"
        % (os.environ.get("ROOT_EMAIL") or "ROOT_EMAIL (unset)", target(region).domain)
    )
    set_root_password(region=region)
    log.info("root password set to %s (every root session was revoked)" % ROOT_LOGIN_ENV)


def _seed_and_report(region: str = DEFAULT_REGION) -> None:
    log.step(
        "Seeding the root user (%s) on https://%s"
        % (os.environ.get("ROOT_EMAIL") or "ROOT_EMAIL (unset)", target(region).domain)
    )
    outcome = seed_root(region=region)
    log.info(
        "root user created with its org and subscription"
        if outcome == "created"
        else "root user already present, nothing to do"
    )


def portal_out_dir(worker_dir) -> pathlib.Path:
    """Where the keyless bench portal is built: `<worker>/bench/dist/account`, served at /account/ by the bench config's assets."""
    return worker_dir.joinpath(*BENCH_ASSETS_REL, "account")


DECLARED_FIELDS = ("dependencies", "devDependencies")


def missing_installs(directory: pathlib.Path, root: pathlib.Path) -> list[str]:
    """The top-level dependencies `directory/package.json` declares that no `node_modules/<name>/package.json` resolves, looking in `directory` and each parent up to `root`, the way Node and vite resolve a bare import. `npm ls` against the lockfile passed while `tw-animate-css`, declared in private/account/web/package.json and its lockfile, was absent from node_modules, and vite then failed `Can't resolve 'tw-animate-css'` (2026-11-25)."""
    try:
        doc = json.loads((directory / "package.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return []
    except (OSError, ValueError) as exc:
        raise DeployError("%s cannot be read: %s" % (directory / "package.json", exc)) from None
    if not isinstance(doc, dict):
        raise DeployError("%s is not a JSON object" % (directory / "package.json"))
    names = sorted({name for field in DECLARED_FIELDS for name in (doc.get(field) or {}) if name})
    top = root.resolve()
    here = directory.resolve()
    bases = [here, *(p for p in here.parents if p == top or top in p.parents)]
    return [
        name
        for name in names
        if not any((base / "node_modules" / name / "package.json").is_file() for base in bases)
    ]


def installs_refusal(dirs: list[pathlib.Path], root: pathlib.Path) -> str | None:
    """None when every built package with a node_modules resolves each dependency it declares, else the refusal with the exact fix. A package with no node_modules yet is installed by the build step that follows."""
    for directory in dirs:
        if not (directory / "node_modules").is_dir():
            continue
        missing = missing_installs(directory, root)
        if missing:
            return (
                "%s declares %s, but node_modules does not hold %s (a build cannot resolve %s); fix: npm ci --prefix %s"
                % (
                    directory / "package.json",
                    ", ".join(missing),
                    "it" if len(missing) == 1 else "them",
                    "it" if len(missing) == 1 else "them",
                    directory,
                )
            )
    return None


def bench_assets_refusal(worker_dir, region: str = DEFAULT_REGION) -> str | None:
    """None when the region's bench config's [assets] directory is the bench build root and lies outside the production assets directory, else the refusal. Checked before the build, so a config edit can never steer the keyless build back into the directory a production deploy uploads."""
    config = target(region).config
    try:
        with open(worker_dir / config, "rb") as fh:
            directory = (tomllib.load(fh).get("assets") or {}).get("directory", "")
    except (OSError, tomllib.TOMLDecodeError) as exc:
        return "%s cannot be read for its [assets] directory: %s" % (config, exc)
    assets = (worker_dir / directory).resolve() if directory else None
    want = worker_dir.joinpath(*BENCH_ASSETS_REL).resolve()
    production = worker_dir.joinpath(*PRODUCTION_ASSETS_REL).resolve()
    if assets != want:
        return (
            "%s [assets] directory is %r, not ./%s: the bench portal is built there and nowhere else"
            % (
                config,
                directory,
                "/".join(BENCH_ASSETS_REL),
            )
        )
    if want == production or production in want.parents or want in production.parents:
        return "the bench portal build root %s overlaps the production assets %s" % (
            want,
            production,
        )
    return None


# Secrets the account Worker must never hold: `requireSignerOnly` (private/account/src/entry/cloudflare.ts) refuses to serve, HTTP 500 "Server misconfiguration", while the retired private key is present.
RETIRED_SECRETS = (deploy_signer.PRIVATE_KEY,)
# Names the bench configs declare as [vars]. Cloudflare refuses a deploy whose [vars] key shares a name with a secret the Worker holds, and earlier pushes left both as secrets, so they are deleted before the deploy that declares them.
SHADOWED_SECRETS = ("ACCOUNT_FORENSICS_S3_BUCKET", "ACCOUNT_FORENSICS_S3_REGION")
SMOKE_ATTEMPTS = 5
SMOKE_WAIT_S = 3.0


def _child_env(root) -> dict[str, str]:
    env = dict(os.environ)
    ci = str(root / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    return env


def _ensure_signers(root, run=None, region: str = DEFAULT_REGION) -> None:
    """Create and migrate the region's bench control database, then deploy the region's bench signer, before the account deploy.

    A signer that is already what this tree would deploy stays (`deploy_signer --unchanged`): its deploy needs the licence key of production, which the test door of the secret safe does not give out.
    """
    run = run or _run
    env = _child_env(root)
    signer = target(region).signer_target
    log.step("Ensuring the bench control database of region %s" % region)
    run(
        [sys.executable, "-m", control_db.SELF, "ensure", "--bench", "--region", region],
        root,
        "control_db ensure --bench --region %s" % region,
        env=env,
    )
    for signer_target in (signer,):
        try:
            run(
                [
                    sys.executable,
                    "-m",
                    deploy_signer.SELF,
                    "--target",
                    signer_target,
                    "--unchanged",
                ],
                root,
                "deploy_signer --target %s --unchanged" % signer_target,
                env=env,
            )
        except StepFailedError:
            pass
        else:
            log.info("signer-%s stays: it is what this tree would deploy" % signer_target)
            continue
        log.step("Deploying the signer Worker signer-%s (LICENSE_SIGNER binding)" % signer_target)
        run(
            [
                sys.executable,
                "-m",
                "rediacc_ci.core.bws_env",
                "exec",
                "--profile",
                deploy_signer.PROFILE,
                "--",
                sys.executable,
                "-m",
                deploy_signer.SELF,
                "--target",
                signer_target,
            ],
            root,
            "deploy_signer --target %s" % signer_target,
            env=env,
        )


def _remove_retired_secrets(
    worker_dir,
    run=None,
    region: str = DEFAULT_REGION,
    names: tuple[str, ...] | None = None,
    missing_ok: bool = False,
) -> list[str]:
    """Delete each of `names` (default RETIRED_SECRETS) that the region's account Worker still holds (names listed first; nothing else is touched). Returns the names removed. `missing_ok` reads a failed list as a Worker not deployed yet, the first deploy of a region, and removes nothing."""
    run = run or _run
    worker = target(region).worker_name
    try:
        listing = run(
            [*wrangler.ARGV, "secret", "list", "--format", "json", "--name", worker],
            worker_dir,
            "wrangler secret list",
            capture=True,
        )
    except DeployError:
        if missing_ok:
            return []
        raise
    try:
        rows = control_db.parse_json(listing)
    except control_db.ControlDbError as exc:
        raise DeployError("wrangler secret list printed no JSON list: %s" % exc) from None
    if not isinstance(rows, list):
        raise DeployError("wrangler secret list did not print a list")
    held = {str(r.get("name")) for r in rows if isinstance(r, dict)}
    removed = [name for name in (RETIRED_SECRETS if names is None else names) if name in held]
    for name in removed:
        run(
            [*wrangler.ARGV, "secret", "delete", name, "--name", worker],
            worker_dir,
            "wrangler secret delete %s" % name,
            stdin="y\n",
        )
        log.info("Removed the secret %s from %s" % (name, worker))
    return removed


def _run_curl(url: str) -> subprocess.CompletedProcess[str]:
    """One curl GET of `url` printing only the status code."""
    return subprocess.run(
        [
            "curl",
            "-sS",
            "-o",
            os.devnull,
            "--connect-timeout",
            str(CURL_CONNECT_TIMEOUT_S),
            "--max-time",
            str(CURL_MAX_TIME_S),
            "-w",
            "%{http_code}",
            url,
        ],
        capture_output=True,
        text=True,
        check=False,
    )


def _http_status(url: str) -> int:
    """GET `url` with curl; 0 means no HTTP answer, a missing curl included."""
    try:
        proc = _run_curl(url)
    except OSError:
        return 0
    try:
        return int(proc.stdout.strip())
    except ValueError:
        return 0


def _refresh_allowlist() -> bool:
    """`bench_access add-current` in a child that binds its own `bench-access` profile (the deploy profile's Cloudflare names are removed from its environment); True when it exits 0."""
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in ("CF_JOB_TOKEN", "CF_MANAGEMENT_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL")
        and not k.startswith("CLOUDFLARE_")
    }
    ci = str(paths.repo_root() / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    done = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.ops.bench_access", "add-current"], env=env, check=False
    )
    return done.returncode == 0


def smoke(
    fetch: account_api_smoke.Fetch | None = None,
    sleep: Callable[[float], None] = time.sleep,
    region: str = DEFAULT_REGION,
    unblock: Callable[[], bool] | None = None,
) -> None:
    """The deployed Worker must serve its API: the account API smoke (health, server-info, portal/me 401, telemetry/config) retried while the new version propagates. A 403 is the bench IP restriction: `unblock` (default `_refresh_allowlist`, the step of `bench_access add-current`) runs once and the smoke is retried once. A route still red is a DeployError naming each, and a 403 carries the block hint."""
    origin = "https://%s" % target(region).domain

    def probe() -> list[account_api_smoke.Outcome]:
        return account_api_smoke.run(
            origin,
            attempts=SMOKE_ATTEMPTS,
            wait_s=SMOKE_WAIT_S,
            fetch=fetch or account_api_smoke.http_fetch,
            sleep=sleep,
        )

    outcomes = probe()
    if any(o.status == 403 for o in outcomes):
        log.warn("bench smoke: 403 from the bench IP restriction; refreshing the allowlist once")
        if (unblock or _refresh_allowlist)():
            outcomes = probe()
        else:
            log.warn("bench smoke: the allowlist refresh failed")
    red = account_api_smoke.failures(outcomes)
    if not red:
        log.info("bench smoke: %s answered every probe as expected" % origin)
        return
    hint = _blocked_hint(403) if any(o.status == 403 for o in outcomes) else ""
    raise DeployError("bench smoke failed: %s: %s%s" % (origin, "; ".join(red), hint))


def _require_deployable(region: str, root) -> Target:
    """The target of REGION, or a DeployError when regions.json marks it not deployable."""
    bench = target(region, root)
    if not bench.deployable:
        raise DeployError(
            "bench %s is marked not deployable in regions.json (%s still carries the placeholder "
            "database id): its objects are created first (agent/plans/PLAN-multi-region-bench.md L1/L2)"
            % (region, bench.config)
        )
    return bench


def migration_guard_check(root, worker_dir, config: str, database: str, strict: bool) -> None:
    """The destructive-migration guard on bench (`rediacc_ci.deploy.migration_guard`): a pending migration whose `-- requires:` box is open, or an applied set that cannot be read, is a printed WARNING, because bench data is disposable; `--strict` makes either refuse before anything is migrated."""
    try:
        directory, table = migration_guard.d1_block(worker_dir / config)
    except migration_guard.AppliedUnknownError as exc:
        if strict:
            raise DeployError("migration guard: %s; nothing was migrated" % exc) from None
        log.warn("migration guard not run (bench, warning only): %s" % exc)
        return

    def applied() -> set[str]:
        argv = migration_guard.applied_argv(wrangler.ARGV, database, config, table)
        return migration_guard.read_applied(argv, worker_dir)

    verdict = migration_guard.judge(
        root, directory, applied, target=database, bench=True, strict=strict
    )
    for line in verdict.lines:
        print(line, flush=True)
    if verdict.refuse:
        raise DeployError("migration guard refused under --strict; nothing was migrated")


def _deploy(
    auth: cf_auth.Auth,
    root,
    region: str = DEFAULT_REGION,
    strict: bool = False,
    drill_forensics_partial: bool = False,
) -> None:
    bench = _require_deployable(region, root)
    config, worker_name, domain = bench.config, bench.worker_name, bench.domain
    worker_dir = root / "workers" / "account"
    if not (worker_dir / config).is_file():
        raise DeployError("%s missing" % (worker_dir / config))

    # Validate the secrets before the first remote write: a missing key found after the migrations and the deploy leaves bench on new code with old secrets.
    body = json.dumps(secrets_payload(region, drill_forensics_partial=drill_forensics_partial))
    # The seed after the push needs it, and a refusal there would leave the deploy done and the root user unseeded.
    root_password()

    # The wrangler children (and bench_preflight's) inherit this process's environment.
    os.environ["CLOUDFLARE_API_TOKEN"] = auth.token
    os.environ["CLOUDFLARE_ACCOUNT_ID"] = ACCOUNT_ID
    for name in ("CF_GLOBAL_API_KEY", "CF_API_KEY", "CF_EMAIL"):
        os.environ.pop(name, None)
    cf_auth.await_propagation(auth)

    log.step("Preflight: installed dependencies match the lockfiles")
    if bench_preflight.lockfile([str(root), str(root / "private" / "account")]) != 0:
        raise DeployError("preflight failed")
    web_dir = root / "private" / "account" / "web"
    refusal = installs_refusal([web_dir, worker_dir], root)
    if refusal:
        raise DeployError(refusal)
    log.step("Preflight: every R2 bucket bound in %s exists" % config)
    cwd = os.getcwd()
    os.chdir(worker_dir)
    try:
        if bench_preflight.buckets(config) != 0:
            raise DeployError("preflight failed")
    finally:
        os.chdir(cwd)

    log.step("Preflight: every queue bound in %s exists (missing ones are created)" % config)
    try:
        for name in deploy_account.check_queues(worker_dir / config, os.environ):
            log.info("Created queue %s" % name)
    except deploy_account.QueuePreflightError as exc:
        raise DeployError(str(exc)) from None

    # The identity of the code this deploy ships, taken before the build: the record carries it, and a surface input that moves before the record refuses the record.
    built = built_identity(root)
    log.step("Building account portal SPA (captcha disabled on bench: no Turnstile sitekey)")
    refusal = bench_assets_refusal(worker_dir, region)
    if refusal:
        raise DeployError(refusal)
    out_dir = portal_out_dir(worker_dir)
    if not (web_dir / "node_modules").is_dir():
        _run(["npm", "install"], web_dir, "npm install")
    # The portal imports @rediacc/shared as a file: dependency, so vite bundles whatever packages/shared/dist holds. Without this build a deploy shipped a stale dist: on 2026-11-11 the bench consent page rendered with an empty notice and no Terms link, because dist predated the regenerated consent notices.
    # Imported here, not at module level: local_common writes the checkout (stamps, gypi, key cache), and every gate that imports deploy_bench (login_bench, ops_health, portal_sitekey_guard) would then be judged a tree writer by check:ci-gate-tree-writes.
    from rediacc_ci.core import local_common

    if not local_common.ensure_packages_built():
        raise DeployError("building packages/shared failed; the portal would bundle a stale dist")
    build_env = dict(os.environ)
    build_env["VITE_TURNSTILE_SITE_KEY"] = TURNSTILE_SITEKEY
    build_env["VITE_CI_MODE"] = "false"
    _run(
        ["npx", "--no-install", "vite", "build", "--outDir", str(out_dir)],
        web_dir,
        "vite build",
        env=build_env,
    )
    log.info("Account portal built → %s" % out_dir)

    if not (worker_dir / "node_modules").is_dir():
        _run(["npm", "install"], worker_dir, "npm install")
    _ensure_signers(root, region=region)
    capture_bookmark(worker_dir, region)
    database = db_name(region)
    migration_guard_check(root, worker_dir, config, database, strict)
    log.step("Applying D1 migrations to %s (remote)" % database)
    _run(
        [*wrangler.ARGV, "d1", "migrations", "apply", database, "--remote", "--config", config],
        worker_dir,
        "wrangler d1 migrations apply",
    )
    log.info("Migrations applied")

    _remove_retired_secrets(worker_dir, region=region, names=SHADOWED_SECRETS, missing_ok=True)
    log.step("Deploying %s → https://%s" % (worker_name, domain))
    deploy_output = _run(
        [*wrangler.ARGV, "deploy", "--config", config], worker_dir, "wrangler deploy", capture=True
    )
    log.info("Worker deployed")

    _rotation_check(root)
    _remove_retired_secrets(worker_dir, region=region)
    _run(
        [*wrangler.ARGV, "secret", "bulk", "--name", worker_name],
        worker_dir,
        "wrangler secret bulk",
        stdin=body,
    )
    log.info("Worker secrets pushed")
    smoke_failure: DeployError | None = None
    if drill_forensics_partial:
        # The drilled Worker answers 500 on the smoke's routes and on the register route by design; the runner's `edge_region_smoke --origin` is the proof, and the redeploy without the switch is the way back.
        log.warn(
            "%s: the smoke and the root seed are skipped; %s answers 500 until bench is deployed "
            "again without the switch" % (DRILL_FORENSICS_PARTIAL, domain)
        )
    else:
        try:
            smoke(region=region)
        except DeployError as exc:
            # The Worker is already pushed and live: the record is written below, and only this step fails.
            smoke_failure = exc
        else:
            _seed_and_report(region)
    # After the whole deploy, so a missing id fails a finished deploy rather than leaving secrets unpushed.
    exists, live_version = deploy_record.worker_version(worker_dir, config, worker_name)
    if not exists or not live_version:
        raise DeployError(
            "wrangler reports no live version of %s after the deploy, so none is recorded"
            % worker_name
        )
    refuse_moved(root, built, region)
    record_version(root, deploy_output, live_version, region)
    log.info("Bench version recorded in %s" % "/".join(bench.record_rel))
    if smoke_failure is not None:
        raise DeployError(
            "the Worker %s is deployed and its version is recorded, but the smoke step failed "
            "and the root seed did not run: %s" % (worker_name, smoke_failure)
        )

    print()
    log.info("bench is live: https://%s" % domain)
    names = bench_preflight.bench_names(root.joinpath(*push_backup_credentials.WORKER_DIR, config))
    print("  D1:     %s (%s)" % (names.database_name, names.database_id))
    print("  R2:     %s" % names.config_bucket)
    print("  Worker: %s" % worker_name)
    print()
    print("Test it:")
    print("  npm run login:bench -- --region %s" % region)
    print("  ./rdc.sh --config %s-bench repo create --name my-app -m my-server --size 2G" % region)


def _regions_to_run(region: str, root) -> list[str]:
    """The regions one run touches: REGION itself, or for `all` every deployable one (each skipped region is named). DeployError for an unknown or not deployable region, or an empty `all`; main() reads it before any credential or remote step, seeding and password setting included."""
    if region != ALL_REGIONS:
        _require_deployable(region, root)
        return [region]
    chosen = deployable_regions(root)
    for skipped in (r for r in bench_preflight.bench_regions(root) if r not in chosen):
        log.warn("skipping bench %s: marked not deployable in regions.json" % skipped)
    if not chosen:
        raise DeployError("no bench region is marked deployable in regions.json")
    return chosen


def main(argv: list[str]) -> int:
    # The stack holds the bench region lock `_main` takes, until the run returns.
    with contextlib.ExitStack() as stack:
        return _main(argv, stack)


def _main(argv: list[str], stack: contextlib.ExitStack) -> int:
    if argv and argv[0] in ("-h", "--help"):
        sys.stdout.write(HELP)
        return 0
    original = list(argv)
    try:
        region, argv = bench_preflight.take_region(argv)
    except ValueError as exc:
        log.error(str(exc))
        return 2
    strict = "--strict" in argv
    drill = DRILL_FORENSICS_PARTIAL in argv
    argv = [a for a in argv if a not in ("--strict", DRILL_FORENSICS_PARTIAL)]
    if strict and argv:
        log.error("--strict applies to the deploy form only, not to %s" % argv[0])
        return 2
    if drill and argv:
        log.error(
            "%s applies to the deploy form only, not to %s" % (DRILL_FORENSICS_PARTIAL, argv[0])
        )
        return 2
    if drill:
        try:
            refusal = drill_forensics_refusal(region, paths.repo_root())
        except (OSError, ValueError) as exc:
            refusal = "%s: cannot read regions.json: %s" % (DRILL_FORENSICS_PARTIAL, exc)
        if refusal:
            log.error(refusal)
            return 2
    seed_only = argv == ["--seed-root"]
    password_only = argv == ["--set-root-password"]
    if argv and not (seed_only or password_only):
        log.error("Unknown argument: %s" % argv[0])
        log.error(
            "deploy_bench takes no arguments but --region, --strict, %s, --seed-root and "
            "--set-root-password; run with --help for usage." % DRILL_FORENSICS_PARTIAL
        )
        return 2
    if region == ALL_REGIONS and (seed_only or password_only):
        log.error("--region all deploys every deployable bench; seed or set a password per region")
        return 2
    try:
        regions = _regions_to_run(region, paths.repo_root())
    except DeployError as exc:
        log.error(str(exc))
        return 2
    # A wipe that did not finish leaves the D1 and the bucket out of step; nothing is deployed onto that, before any credential (PR-TASK a43284ad).
    for each in regions:
        partial = config_blob_audit.marker_refusal(each, "deploy_bench")
        if partial:
            log.error(partial)
            return 2
    # The seed path only runs curl; npx is for the deploy and the captured-email read.
    for cmd in ("curl",) if seed_only else ("curl", "npx"):
        if shutil.which(cmd) is None:
            log.error("Required command '%s' is not available" % cmd)
            return 1
    try:
        if len(regions) > 1:
            # One child per region, each under that bench's own profile: one environment cannot hold two benches' keys.
            bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
            held = bench_preflight.foreign_profiles(PROFILE_ROLE, "", bound)
            if held:
                raise ForeignProfileError(
                    "deploy_bench --region all starts one child per bench under its own profile and "
                    "refuses to run under %s; run it from an unbound shell" % ", ".join(held)
                )
            worst = 0
            for each in regions:
                log.step("Bench region %s" % each)
                rc = _reexec_under_profile(
                    ["--region", each, *(["--strict"] if strict else [])], each
                )
                worst = worst or (rc or 0)
            return worst
        rebound = _reexec_under_profile(original, regions[0])
    except ForeignProfileError as exc:
        log.error(str(exc))
        return 2
    if rebound is not None:
        return rebound
    # One region per process from here (a multi-region run is one child per region): its bench lock is taken before any credential, so a reset or a proof on the region cannot interleave (PLAN-push-decoupling.md D1.6).
    try:
        stack.enter_context(
            resource_lock.bench_held(regions[0], "deploy_bench%s" % (" " + argv[0] if argv else ""))
        )
    except resource_lock.ResourceBusyError as exc:
        log.error("deploy_bench: %s" % exc)
        return 1
    if seed_only or password_only:
        try:
            _set_password_and_report(region) if password_only else _seed_and_report(region)
        except DeployError as exc:
            log.error(str(exc))
            return 1
        return 0
    root = paths.repo_root()
    try:
        # Here and not beside the rotation check, which runs after the migrations and the Worker deploy: a refusal there leaves new code without its secrets.
        deploy_store(os.environ)
    except DeployError as exc:
        log.error(str(exc))
        return 1
    try:
        auth = cf_auth.resolve(ACCOUNT_ID)
    except cf_auth.CfAuthError as exc:
        log.error(str(exc))
        return 1
    try:
        _deploy(auth, root, regions[0], strict=strict, drill_forensics_partial=drill)
    except (DeployError, cf_auth.CfAuthError) as exc:
        for line in str(exc).splitlines():
            log.error(line)
        return 1
    finally:
        cf_auth.self_destruct(auth)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
