#!/usr/bin/env python3
"""Deploy one regional licence signer Worker, push its signing key, and verify what is live.

    PYTHONPATH=.ci python3 -m rediacc_ci.deploy.deploy_signer --target eu|us|asia|bench-eu|bench-us|bench-asia [--record PATH] [--dry-run]

THE TARGETS (agent/plans/PLAN-enterprise-isolation.md, Design "Signers" and "Scope data"). One signer per region of regions.json, `signer-<r>`, and one per bench region (every regions.json row with a `bench` object): `signer-bench-eu`, `signer-bench-us`, `signer-bench-asia`. Each binds two D1 databases: `CONTROL`, its own region's control database (`control-<r>`, `control-bench-<r>`), and `SHARED`, the shared account database the same region's account Worker binds as `DB`. The shared database's name and id, and the hosts a shared caller's renewalUrl may name, are read from that account Worker's own config (`workers/account/wrangler.<r>.toml`; bench: `wrangler.bench-eu.toml` for the home region and `wrangler.bench-<r>.toml` for the others), so nothing here repeats a database id or a host. Each bench signer reads its own region's bench account Worker. A bench region whose regions.json `bench.deployable` is false has no objects yet, so its signer is refused by name until the bench is marked deployable (a `--dry-run` still renders it).

THE CONFIG. `workers/signer/wrangler.template.toml` is rendered into the gitignored `workers/signer/.generated/wrangler.<target>.toml`. A token left unrendered, a route, a workers.dev host or a preview URL, a Worker name other than the target's, or the private key's name anywhere in the rendered text refuses the run before any credential is read: the signer has no route, and the key arrives only as a secret. The control database's id is looked up with `wrangler d1 list --json`; a missing control database refuses the run and names it, because creating and migrating it belongs to `enterprise add` and the live boxes, not to a deploy.

THE KEY. `ACCOUNT_ED25519_PRIVATE_KEY` and `ACCOUNT_ED25519_PUBLIC_KEY` are read from the environment (a Bitwarden profile binds them) and reach wrangler only as the JSON document on the stdin of `wrangler secret bulk`. No value is ever put in argv, printed, written to the record or carried by an exception: every line of wrangler output this module prints is first redacted of both key values and of the executor-certificate root when this deploy pushes one, and a missing value is refused by its name alone.

THE ORDER. `wrangler deploy`, whose `Current Version ID:` line is captured; then `wrangler secret bulk`; then the verification: `wrangler secret list --format json` must name exactly the two key names and, when this deploy pushed one, the executor-certificate root `EXECUTOR_CERT_ROOT` (read from bws `EXECUTOR_CERT_ROOT_<TARGET>`, `cert_root_name`; an unbound name pushes none and admits the root an earlier deploy put) and the ML-DSA-65 signing seed `ACCOUNT_MLDSA65_SEED` (read from the store's `SIGNER_MLDSA65_SEED_<TARGET>`, `mldsa_seed_name`, base64 of 32 bytes, agent/plans/PLAN-post-quantum.md cutover step 2; unbound admits the one an earlier deploy put the same way), so a signer never runs with an extra secret or without its key. A list that misses a key name (and names nothing else) is pushed again and re-read, `SECRET_SETTLE_S` apart, up to `SECRET_PUSHES` pushes, because one read straight after a push is not proof the push failed; an extra name is refused at once. The signer answers no internet request, so its `probe()` RPC is proven by its callers over their binding (live box V1, `./run.sh enterprise proof signer --bench`), not here.

THE WRANGLER. Every call runs from `workers/signer`, whose own lockfile pins wrangler (`npm ci --prefix workers/signer` installs it), with `--config` naming the rendered file; wrangler resolves `main` relative to the config.

A DRY RUN (`--dry-run`) renders with a placeholder control id and runs `wrangler deploy --dry-run`, which bundles the Worker and needs no credential or key.

THE LAB READERS AND DRIVERS (box S2's group in `rediacc_ci.enterprise.lab`, the `Lab` protocol of `rediacc_ci.enterprise.proof`). Seventeen module functions that `LiveLab` binds by name at call time. Each live call goes through an injectable seam, a keyword-only argument that defaults to the production transport: `run` (the wrangler `Runner` above), `api` (a Cloudflare account GET, `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from the environment), `companies` (the registry's rows) and `probe`. `bench=True` selects `signer-bench-<r>` and `account-bench`; `account_workers` also lists each non-removed company's `account-<name>` Worker, and `callers` each such Worker whose company has a control `scope` row (`scoped`, a read of every control database), while `unscoped_callers` names the rest, which the signer proof skips by name. `secret_names` is `wrangler secret list`; `signer_of` and `signer_props` read the caller's `LICENSE_SIGNER` service binding from the Workers settings API; `expected_props` is what S4's binding must carry (`{tier: shared, region}` from the account config's `vars.REGION`, `{tier: enterprise, companyId, region}` from the control row); `certificate_audited` reads the signer region's control `audit` table. A signer is stopped by `wrangler secret delete ACCOUNT_ED25519_PRIVATE_KEY` (the Worker and every caller's `LICENSE_SIGNER` binding stay; a signer without its private key refuses every signing call, which its callers answer as SIGNER_UNAVAILABLE) and started by this module's own `deploy`, which re-pushes the key. Deleting the Worker instead (`wrangler delete --force`) left account-bench's binding detached from the recreated Worker on 2026-11-12, so bench answered SIGNER_UNAVAILABLE after the restart until a full deploy_bench. `cut_region` stops that region's bench signer and does NOT delete or detach its control database, because D1 offers no unreachable state short of destroying the data, and the signer is the only Worker that reads it for signing. `issue`, `renew` and `current_licence_works` need the caller Worker to ask its signer, and no caller-side probe route exists yet (box S4 binds `LICENSE_SIGNER`); their default `probe` raises `LabError("not built yet: ...")`, never an answer, so a refused claim cannot pass on a missing route.

THE RECORD. `--record PATH` writes JSON: target, worker, region, config, version id, the previous version id, whether it could be read (`previous_known`), the secret names seen, and the rollback command (`wrangler rollback <previous>`, or null). The record is written, and the rollback line printed, right after `wrangler deploy` succeeds, with empty `secret_names`; it is rewritten once the secret list is verified, so a failure of the key push still leaves the way back on disk.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import dataclasses
import hashlib
import io
import json
import os
import pathlib
import re
import subprocess
import sys
import time
import tomllib
import typing

from rediacc_ci import paths
from rediacc_ci.core import wrangler
from rediacc_ci.enterprise import configs, control_db, proof, registry
from rediacc_ci.housekeeping import cf_leftovers
from rediacc_ci.ops import bench_production

SELF = "rediacc_ci.deploy.deploy_signer"

SIGNER_REL = ("workers", "signer")
ACCOUNT_REL = ("workers", "account")
TEMPLATE = "wrangler.template.toml"
GENERATED_DIR = ".generated"

PRIVATE_KEY = "ACCOUNT_ED25519_PRIVATE_KEY"
PUBLIC_KEY = "ACCOUNT_ED25519_PUBLIC_KEY"
SECRET_NAMES = (PRIVATE_KEY, PUBLIC_KEY)
# The executor-certificate root (docs/DESIGN-EXECUTOR-SIGNER.md): the Worker secret, read from bws `EXECUTOR_CERT_ROOT_<TARGET>`.
CERT_ROOT_VAR = "EXECUTOR_CERT_ROOT"
# The ML-DSA-65 signing seed (agent/plans/PLAN-post-quantum.md S6, cutover step 2): the Worker secret, base64 32 bytes, read from the store's `SIGNER_MLDSA65_SEED_<TARGET>`. A signer holds it beside the Ed25519 pair from cutover step 2 to step 6.
MLDSA_SEED_VAR = "ACCOUNT_MLDSA65_SEED"
# The ML-DSA-65 seed of the executor-certificate root (agent/plans/PLAN-post-quantum.md): the Worker secret, base64 32 bytes, read from the store's `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_<TARGET>`; an unbound name pushes none and keeps the one an earlier deploy put.
ROOT_MLDSA_SEED_VAR = "EXECUTOR_CERT_ROOT_MLDSA65_SEED"
# The Bitwarden profile a local run binds the two keys and the Cloudflare token under (added by box S4).
PROFILE = "deploy-signer"

BENCH_ACCOUNT_CONFIG_FMT = "wrangler.bench-%s.toml"
# The control database each target binds as CONTROL, declared rather than derived from the target key: a database created under a jurisdiction takes a `-j` name (PLAN-d1-eu-jurisdiction Design 1) and no rename exists, so a repoint changes one entry here. A test pins each entry against `enterprise.registry.control_database`, the name `control_db ensure` creates.
CONTROL_DATABASES: dict[str, str] = {
    "eu": "control-eu",
    "us": "control-us",
    "asia": "control-asia",
    "bench-eu": "control-bench-eu",
    "bench-us": "control-bench-us",
    "bench-asia": "control-bench-asia",
}
DRY_RUN_DB_ID = "00000000-0000-0000-0000-000000000000"
# How many times `deploy` pushes the key pair before it refuses a secret list that misses a key name, and the wait before each re-push.
SECRET_PUSHES = 3
SECRET_SETTLE_S = 10
# How many of the deploy's last output lines a failed `start_signer` carries in its LabError.
START_TAIL_LINES = 6
TOKEN_RE = re.compile(r"@[A-Z_]+@")
VERSION_ID_RE = re.compile(r"Current Version ID:\s*([0-9A-Za-z][0-9A-Za-z-]*)")
REDACTED = "[redacted]"
# What `wrangler deployments list` prints for a Worker that has never been deployed ("This Worker does not exist ... [code: 10007]"). The phrases name the Worker or the code: a bare "not found" or "does not exist" also appears in unrelated failures (a missing config, a missing binary) and must not read as a first deploy (review 759876e3.1).
NO_WORKER_RE = re.compile(r"\b10007\b|worker does not exist|no such worker", re.IGNORECASE)


class RefusedError(Exception):
    """A run that must stop with exit 1. Its lines never carry a secret value."""

    def __init__(self, *lines: str) -> None:
        super().__init__(lines[0] if lines else "")
        self.lines = lines


@dataclasses.dataclass(frozen=True)
class Target:
    key: str
    worker: str
    region: str
    control_db: str
    account_config: str


@dataclasses.dataclass(frozen=True)
class Result:
    rc: int
    stdout: str
    stderr: str


# (argv, cwd, stdin) -> Result. The tests swap it for a recording fake.
Runner = typing.Callable[[list[str], pathlib.Path, "str | None"], Result]


def run_process(argv: list[str], cwd: pathlib.Path, stdin: str | None) -> Result:
    proc = subprocess.run(
        argv,
        cwd=cwd,
        env=control_db.wrangler_env(),
        input=stdin,
        capture_output=True,
        text=True,
        check=False,
    )
    return Result(proc.returncode, proc.stdout, proc.stderr)


# ---- targets and config ------------------------------------------------------


def load_region_ids(repo_root: pathlib.Path) -> list[str]:
    data = json.loads((repo_root / "regions.json").read_text(encoding="utf-8"))
    return [str(r["id"]).lower() for r in data["regions"]]


def bench_account_regions(
    repo_root: pathlib.Path, *, deployable_only: bool = False
) -> dict[str, str]:
    """`{account Worker name: region id}` for every `bench` object of regions.json: the benches whose account Worker binds a shared signer. With `deployable_only`, only the benches whose objects exist."""
    data = json.loads((repo_root / "regions.json").read_text(encoding="utf-8"))
    return {
        str(r["bench"]["workerName"]): str(r["id"]).lower()
        for r in data["regions"]
        if isinstance(r.get("bench"), dict)
        and (r["bench"].get("deployable") or not deployable_only)
    }


def bench_region_ids(repo_root: pathlib.Path, *, deployable_only: bool = False) -> list[str]:
    """The region ids whose regions.json row carries a `bench` object: the benches that have a signer target. With `deployable_only`, only those whose `bench.deployable` is true, the ones whose objects exist."""
    data = json.loads((repo_root / "regions.json").read_text(encoding="utf-8"))
    return [
        str(r["id"]).lower()
        for r in data["regions"]
        if isinstance(r.get("bench"), dict)
        and (r["bench"].get("deployable") or not deployable_only)
    ]


def bench_account_config(region: str) -> str:
    """The account config of a region's bench Worker: `wrangler.bench-<r>.toml`."""
    return BENCH_ACCOUNT_CONFIG_FMT % region


def control_database(key: str) -> str:
    """The CONTROL database of target KEY (`eu`, `bench-us`). A key with no declared name is refused, never derived."""
    try:
        return CONTROL_DATABASES[key]
    except KeyError:
        raise RefusedError(
            "no control database is declared for target %r (CONTROL_DATABASES has %s)"
            % (key, ", ".join(CONTROL_DATABASES))
        ) from None


def targets(
    region_ids: typing.Iterable[str],
    bench_regions: typing.Iterable[str] = (),
) -> dict[str, Target]:
    """Every signer target: one per region, and one per bench region, each rendering from its own region's account config."""
    out: dict[str, Target] = {}
    for r in region_ids:
        out[r] = Target(r, "signer-%s" % r, r, control_database(r), "wrangler.%s.toml" % r)
    for r in bench_regions:
        key = "bench-%s" % r
        config = bench_account_config(r)
        out[key] = Target(key, "signer-%s" % key, r, control_database(key), config)
    return out


def repo_targets(repo_root: pathlib.Path) -> dict[str, Target]:
    return targets(load_region_ids(repo_root), bench_region_ids(repo_root))


def shared_binding(account_text: str, rel: str) -> tuple[str, str, list[str]]:
    """(database name, database id, route hosts) of an account Worker config's `DB` binding and routes."""
    try:
        doc = tomllib.loads(account_text)
    except tomllib.TOMLDecodeError as exc:
        raise RefusedError("%s: %s does not parse: %s" % (SELF, rel, exc)) from None
    db = [d for d in doc.get("d1_databases", []) if d.get("binding") == "DB"]
    if len(db) != 1 or not db[0].get("database_name") or not db[0].get("database_id"):
        raise RefusedError("%s: %s has no single DB d1 binding with a name and id" % (SELF, rel))
    hosts = [
        str(r["pattern"]) for r in doc.get("routes", []) if isinstance(r, dict) and r.get("pattern")
    ]
    if not hosts:
        raise RefusedError(
            "%s: %s names no route, so the shared renewal host is unknown" % (SELF, rel)
        )
    return str(db[0]["database_name"]), str(db[0]["database_id"]), hosts


def render(template: str, values: dict[str, str]) -> str:
    text = template
    for name, value in values.items():
        text = text.replace("@%s@" % name, value)
    return text


def config_refusals(text: str, target: Target) -> list[str]:
    """Every reason a rendered signer config may not deploy; empty when it may."""
    reasons: list[str] = []
    leftover = sorted(set(TOKEN_RE.findall(text)))
    if leftover:
        reasons.append("unrendered token(s): %s" % ", ".join(leftover))
    reasons.extend(
        "%s is named in the config; the key is a secret only" % name
        for name in (PRIVATE_KEY, MLDSA_SEED_VAR, ROOT_MLDSA_SEED_VAR)
        if name in text
    )
    try:
        doc = tomllib.loads(text)
    except tomllib.TOMLDecodeError as exc:
        return [*reasons, "does not parse: %s" % exc]
    if doc.get("name") != target.worker:
        reasons.append("name is %r, not %r" % (doc.get("name"), target.worker))
    reasons.extend("has `%s`: a signer has no route" % k for k in ("route", "routes") if k in doc)
    if doc.get("workers_dev") is not False:
        reasons.append("workers_dev is not false")
    if doc.get("preview_urls") is not False:
        reasons.append("preview_urls is not false")
    if "env" in doc:
        reasons.append("has an [env.*] table")
    if doc.get("vars", {}).get("REGION") != target.region:
        reasons.append("vars.REGION is not %r" % target.region)
    names = [d.get("binding") for d in doc.get("d1_databases", [])]
    reasons.extend(
        "d1 binding %s is declared %d times" % (n, names.count(n))
        for n in sorted({n for n in names if names.count(n) > 1}, key=str)
    )
    bindings = {d.get("binding"): d.get("database_name") for d in doc.get("d1_databases", [])}
    if bindings.get("CONTROL") != target.control_db:
        reasons.append("CONTROL binds %r, not %r" % (bindings.get("CONTROL"), target.control_db))
    if set(bindings) != {"CONTROL", "SHARED"}:
        reasons.append("d1 bindings are %s, not CONTROL and SHARED" % sorted(map(str, bindings)))
    return reasons


# ---- argv builders -----------------------------------------------------------


def d1_list_argv() -> list[str]:
    return [*wrangler.ARGV, "d1", "list", "--json"]


def deploy_argv(config: pathlib.Path, *, dry_run: bool) -> list[str]:
    argv = [*wrangler.ARGV, "deploy", "--config", str(config)]
    if dry_run:
        argv += ["--dry-run", "--outdir", str(config.parent / "dry-run")]
    return argv


def deployments_argv(config: pathlib.Path) -> list[str]:
    return [*wrangler.ARGV, "deployments", "list", "--json", "--config", str(config)]


def secret_bulk_argv(config: pathlib.Path) -> list[str]:
    return [*wrangler.ARGV, "secret", "bulk", "--config", str(config)]


def secret_list_argv(config: pathlib.Path) -> list[str]:
    return [*wrangler.ARGV, "secret", "list", "--format", "json", "--config", str(config)]


def cert_root_name(target_key: str) -> str:
    """The bws name a target's executor-certificate root is read from: `EXECUTOR_CERT_ROOT_BENCH_EU` for `bench-eu`."""
    return "%s_%s" % (CERT_ROOT_VAR, target_key.upper().replace("-", "_"))


def cert_root_value(name: str) -> str:
    """The root bound under a target's name in the environment, "" when unbound; each name is read literally, so the env registry lists exactly these."""
    reads = {
        "EXECUTOR_CERT_ROOT_EU": os.environ.get("EXECUTOR_CERT_ROOT_EU"),
        "EXECUTOR_CERT_ROOT_US": os.environ.get("EXECUTOR_CERT_ROOT_US"),
        "EXECUTOR_CERT_ROOT_ASIA": os.environ.get("EXECUTOR_CERT_ROOT_ASIA"),
        "EXECUTOR_CERT_ROOT_BENCH_EU": os.environ.get("EXECUTOR_CERT_ROOT_BENCH_EU"),
        "EXECUTOR_CERT_ROOT_BENCH_US": os.environ.get("EXECUTOR_CERT_ROOT_BENCH_US"),
        "EXECUTOR_CERT_ROOT_BENCH_ASIA": os.environ.get("EXECUTOR_CERT_ROOT_BENCH_ASIA"),
    }
    if name not in reads:
        raise RefusedError("no executor certificate root is registered under the name %s" % name)
    return (reads[name] or "").strip()


def mldsa_seed_name(target_key: str) -> str:
    """The store name a target's ML-DSA-65 signing seed is read from: `SIGNER_MLDSA65_SEED_BENCH_EU` for `bench-eu`."""
    return "SIGNER_MLDSA65_SEED_%s" % target_key.upper().replace("-", "_")


def _checked_seed(name: str, value: str) -> str:
    """A bound seed must be the base64 of 32 bytes; the error names the variable and never the value."""
    value = value.strip()
    if value:
        try:
            raw = base64.b64decode(value, validate=True)
        except (binascii.Error, ValueError):
            raw = b""
        if len(raw) != 32:
            raise RefusedError("%s is not the base64 of a 32-byte ML-DSA-65 seed" % name)
    return value


def mldsa_seed_value(name: str) -> str:
    """The seed bound under a target's name in the environment, "" when unbound; each name is read literally, so the env registry lists exactly these. A bound value must be the base64 of 32 bytes."""
    reads = {
        "SIGNER_MLDSA65_SEED_EU": os.environ.get("SIGNER_MLDSA65_SEED_EU"),
        "SIGNER_MLDSA65_SEED_US": os.environ.get("SIGNER_MLDSA65_SEED_US"),
        "SIGNER_MLDSA65_SEED_ASIA": os.environ.get("SIGNER_MLDSA65_SEED_ASIA"),
        "SIGNER_MLDSA65_SEED_BENCH_EU": os.environ.get("SIGNER_MLDSA65_SEED_BENCH_EU"),
        "SIGNER_MLDSA65_SEED_BENCH_US": os.environ.get("SIGNER_MLDSA65_SEED_BENCH_US"),
        "SIGNER_MLDSA65_SEED_BENCH_ASIA": os.environ.get("SIGNER_MLDSA65_SEED_BENCH_ASIA"),
    }
    if name not in reads:
        raise RefusedError("no ML-DSA-65 signing seed is registered under the name %s" % name)
    return _checked_seed(name, reads[name] or "")


def root_mldsa_seed_name(target_key: str) -> str:
    """The store name a target's executor-certificate root ML-DSA-65 seed is read from: `SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_EU` for `bench-eu`."""
    return "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_%s" % target_key.upper().replace("-", "_")


def root_mldsa_seed_value(name: str) -> str:
    """The root seed bound under a target's name in the environment, "" when unbound; each name is read literally, so the env registry lists exactly these. A bound value must be the base64 of 32 bytes."""
    reads = {
        "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_EU": os.environ.get(
            "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_EU"
        ),
        "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_US": os.environ.get(
            "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_US"
        ),
        "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_ASIA": os.environ.get(
            "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_ASIA"
        ),
        "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_EU": os.environ.get(
            "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_EU"
        ),
        "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_US": os.environ.get(
            "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_US"
        ),
        "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_ASIA": os.environ.get(
            "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_ASIA"
        ),
    }
    if name not in reads:
        raise RefusedError("no executor-root ML-DSA-65 seed is registered under the name %s" % name)
    return _checked_seed(name, reads[name] or "")


def secrets_settled(
    names: list[str], *, with_root: bool, with_mldsa: bool = False, with_root_mldsa: bool = False
) -> bool:
    """The secret list a signer must hold: exactly the key pair, plus the certificate root, the ML-DSA-65 seed and the root ML-DSA-65 seed when this deploy pushed them; a deploy without one keeps the one an earlier deploy put."""
    if len(set(names)) != len(names):
        return False
    required = set(SECRET_NAMES)
    kept: set[str] = set()
    for pushed, name in (
        (with_root, CERT_ROOT_VAR),
        (with_mldsa, MLDSA_SEED_VAR),
        (with_root_mldsa, ROOT_MLDSA_SEED_VAR),
    ):
        (required if pushed else kept).add(name)
    return required <= set(names) <= required | kept


def rollback_command(config_rel: str, version: str) -> str:
    return "npx --no-install wrangler rollback %s --config %s --yes" % (version, config_rel)


# ---- the run -----------------------------------------------------------------


class Redactor:
    """Replaces every secret value in text before it is printed or raised."""

    def __init__(self, values: typing.Iterable[str]) -> None:
        self.values = sorted({v for v in values if v}, key=len, reverse=True)

    def __call__(self, text: str) -> str:
        for v in self.values:
            text = text.replace(v, REDACTED)
        return text


def control_db_id(run: Runner, cwd: pathlib.Path, name: str) -> str:
    res = run(d1_list_argv(), cwd, None)
    if res.rc != 0:
        raise RefusedError("%s: wrangler d1 list failed (rc %d)" % (SELF, res.rc))
    try:
        rows = json.loads(res.stdout)
    except json.JSONDecodeError:
        raise RefusedError("%s: wrangler d1 list printed no JSON" % SELF) from None
    ids = [str(r.get("uuid", "")) for r in rows if isinstance(r, dict) and r.get("name") == name]
    if len(ids) != 1 or not ids[0]:
        raise RefusedError(
            "%s: the control database %s does not exist (or is named twice); "
            "it is created and migrated from private/account/control/migrations by `enterprise add` or the live boxes, never by a deploy"
            % (SELF, name)
        )
    return ids[0]


class DeploymentsUnreadableError(Exception):
    """The deployments list failed or printed something that is not a list, which is not the same as a first deploy."""


def newest_version(run: Runner, cwd: pathlib.Path, config: pathlib.Path) -> str | None:
    """The version id of the newest deployment at 100%, or None (a first deploy: an empty list, or wrangler saying the Worker does not exist). Raises `DeploymentsUnreadableError` for any other failure, so a rollback line never claims a first deploy it cannot know."""
    res = run(deployments_argv(config), cwd, None)
    if res.rc != 0:
        if NO_WORKER_RE.search(res.stdout + res.stderr):
            return None
        raise DeploymentsUnreadableError
    try:
        rows = json.loads(res.stdout)
    except json.JSONDecodeError:
        raise DeploymentsUnreadableError from None
    if not isinstance(rows, list):
        raise DeploymentsUnreadableError
    if not all(isinstance(d, dict) for d in rows):
        raise DeploymentsUnreadableError
    if not rows:
        return None
    newest = max(rows, key=lambda d: str(d.get("created_on", "")))
    versions = newest.get("versions", [])
    if not isinstance(versions, list) or not all(isinstance(v, dict) for v in versions):
        raise DeploymentsUnreadableError
    for v in versions:
        if v.get("percentage") == 100:
            return str(v.get("version_id"))
    return None


def write_config(
    repo_root: pathlib.Path, target: Target, control_id: str
) -> tuple[pathlib.Path, str]:
    """Render the target's config into the generated folder and return (its path, its path in the repository). Raises RefusedError for a config that may not be deployed."""
    signer_dir = repo_root.joinpath(*SIGNER_REL)
    account_dir = repo_root.joinpath(*ACCOUNT_REL)
    shared_db, shared_id, hosts = shared_binding(
        (account_dir / target.account_config).read_text(encoding="utf-8"),
        "/".join(ACCOUNT_REL) + "/" + target.account_config,
    )
    text = render(
        (signer_dir / TEMPLATE).read_text(encoding="utf-8"),
        {
            "WORKER": target.worker,
            "REGION": target.region,
            "SHARED_HOSTS": ",".join(hosts),
            "CONTROL_DB": target.control_db,
            "CONTROL_DB_ID": control_id,
            "SHARED_DB": shared_db,
            "SHARED_DB_ID": shared_id,
        },
    )
    reasons = config_refusals(text, target)
    if reasons:
        raise RefusedError(*("--target %s refused: %s" % (target.key, r) for r in reasons))
    config = signer_dir / GENERATED_DIR / ("wrangler.%s.toml" % target.key)
    config.parent.mkdir(parents=True, exist_ok=True)
    config.write_text(text, encoding="utf-8")
    return config, "/".join(SIGNER_REL) + "/%s/%s" % (GENERATED_DIR, config.name)


# ---- a bench signer that is what this tree would deploy ------------------------
# The profile of a deploy holds the production licence key, which the test door of the secret safe does not give out. A bench deploy needs the signer in place, not deployed again: after each full deploy of a bench signer its fingerprint and its live version are noted on this computer, and `--unchanged` compares both. Without a note, or with any difference, the answer is no and the deploy runs as before. Secrets are NOT compared, since nobody can read them back: after a rotation in the store the bench signer keeps the old value until `deploy_signer --target bench-<r>` runs under its profile, which always deploys in full.

UNCHANGED_RC = 0
CHANGED_RC = 3


def note_path(repo_root: pathlib.Path, target: Target) -> pathlib.Path:
    return repo_root / ".ci" / "cache" / "signer-deploys" / (target.key + ".json")


def fingerprint(run: Runner, config: pathlib.Path) -> str:
    """sha256 over the rendered config and the bundle that `wrangler deploy --dry-run` makes of this tree."""
    signer_dir = config.parent.parent
    res = run(deploy_argv(config, dry_run=True), signer_dir, None)
    bundle = config.parent / "dry-run" / "index.js"
    if res.rc != 0 or not bundle.is_file():
        raise RefusedError("%s: the bundle could not be made (rc %d)" % (SELF, res.rc))
    digest = hashlib.sha256(config.read_bytes())
    digest.update(b"\0" + bundle.read_bytes())
    return digest.hexdigest()


def note_deploy(repo_root: pathlib.Path, target: Target, config: pathlib.Path, run: Runner) -> bool:
    """Write the note after a full deploy. False, with no note left, when the live version or the bundle cannot be read: the next deploy is then a full one."""
    path = note_path(repo_root, target)
    path.unlink(missing_ok=True)
    try:
        version = newest_version(run, config.parent.parent, config)
        note = {"fingerprint": fingerprint(run, config), "version_id": version}
    except (DeploymentsUnreadableError, RefusedError):
        return False
    if not version:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(note) + "\n", encoding="utf-8")
    return True


def unchanged(repo_root: pathlib.Path, target_key: str, *, run: Runner) -> str:
    """ "" when the live bench signer is the one this tree would deploy, else why nobody can say so. It changes nothing at Cloudflare; on this computer it writes the generated config and the bundle that it compares."""
    target = repo_targets(repo_root).get(target_key)
    if target is None or not target_key.startswith("bench-"):
        return "%s is no bench signer" % target_key
    try:
        note = json.loads(note_path(repo_root, target).read_text(encoding="utf-8"))
        noted = (str(note["fingerprint"]), str(note["version_id"]))
    except (OSError, ValueError, TypeError, KeyError):
        return "no full deploy of %s is noted on this computer" % target.worker
    signer_dir = repo_root.joinpath(*SIGNER_REL)
    config, _rel = write_config(
        repo_root, target, control_db_id(run, signer_dir, target.control_db)
    )
    try:
        live = newest_version(run, signer_dir, config)
    except DeploymentsUnreadableError:
        return "the deployments of %s could not be read" % target.worker
    if live != noted[1]:
        return "%s runs another version than the noted one" % target.worker
    if fingerprint(run, config) != noted[0]:
        return "the code or the config of %s has changed" % target.worker
    return ""


def deploy(
    repo_root: pathlib.Path,
    target_key: str,
    *,
    env: typing.Mapping[str, str],
    run: Runner,
    dry_run: bool = False,
    record: pathlib.Path | None = None,
    out: typing.TextIO = sys.stdout,
    sleep: typing.Callable[[float], None] = time.sleep,
) -> dict[str, typing.Any]:
    all_targets = repo_targets(repo_root)
    if target_key not in all_targets:
        raise RefusedError(
            "--target %s is not a signer target (one of %s)"
            % (target_key, ", ".join(sorted(all_targets)))
        )
    target = all_targets[target_key]
    if (
        target_key.startswith("bench-")
        and not dry_run
        and target.region not in bench_region_ids(repo_root, deployable_only=True)
    ):
        raise RefusedError(
            "--target %s: regions.json marks the %s bench `deployable: false`, so its objects do not exist "
            "and %s would bind a placeholder database; create them (box L1 of PLAN-multi-region-bench.md) and mark it deployable, "
            "or use --dry-run" % (target_key, target.region, target.worker)
        )
    signer_dir = repo_root.joinpath(*SIGNER_REL)
    private_key = env.get(PRIVATE_KEY, "")
    public_key = env.get(PUBLIC_KEY, "")
    root_name = cert_root_name(target_key)
    cert_root = cert_root_value(root_name)
    seed_name = mldsa_seed_name(target_key)
    mldsa_seed = mldsa_seed_value(seed_name)
    root_seed_name = root_mldsa_seed_name(target_key)
    root_mldsa_seed = root_mldsa_seed_value(root_seed_name)
    redact = Redactor([private_key, public_key, cert_root, mldsa_seed, root_mldsa_seed])

    def say(text: str) -> None:
        if text:
            out.write(redact(text) if text.endswith("\n") else redact(text) + "\n")

    if not dry_run:
        missing = [n for n in ("CLOUDFLARE_API_TOKEN", *SECRET_NAMES) if not env.get(n)]
        if missing:
            raise RefusedError(
                "%s: a deploy needs %s set (bind with bws_env exec --profile %s)"
                % (SELF, ", ".join(missing), PROFILE)
            )
        wrangler.require(signer_dir, control_db.wrangler_env(env, repo_root))

    control_id = DRY_RUN_DB_ID if dry_run else control_db_id(run, signer_dir, target.control_db)
    config, config_rel = write_config(repo_root, target, control_id)

    if dry_run:
        res = run(deploy_argv(config, dry_run=True), signer_dir, None)
        say(res.stdout)
        say(res.stderr)
        if res.rc != 0:
            raise RefusedError("%s: wrangler deploy --dry-run failed (rc %d)" % (SELF, res.rc))
        say("Dry run passed: %s bundles with %s." % (target.worker, config_rel))
        return {"target": target.key, "worker": target.worker, "dry_run": True}

    previous_known = True
    try:
        previous = newest_version(run, signer_dir, config)
    except DeploymentsUnreadableError:
        previous, previous_known = None, False
    res = run(deploy_argv(config, dry_run=False), signer_dir, None)
    say(res.stdout)
    say(res.stderr)
    if res.rc != 0:
        raise RefusedError("%s: wrangler deploy failed (rc %d)" % (SELF, res.rc))
    found = VERSION_ID_RE.findall(res.stdout)
    if not found:
        raise RefusedError("%s: wrangler deploy printed no Current Version ID" % SELF)
    version = found[-1]

    # The version is live from here, so the record and the way back are written before the key is pushed.
    result: dict[str, typing.Any] = {
        "target": target.key,
        "worker": target.worker,
        "region": target.region,
        "config": config_rel,
        "version_id": version,
        "previous_version_id": previous,
        "previous_known": previous_known,
        "secret_names": [],
        "rollback": rollback_command(config_rel, previous) if previous else None,
    }
    if record is not None:
        record.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    say("Deployed %s version %s." % (target.worker, version))
    if result["rollback"]:
        say("Rollback: %s" % result["rollback"])
    elif previous_known:
        say("Rollback: none (first deploy)")
    else:
        say("Rollback: unknown (the deployments list could not be read before this deploy)")

    secrets = {PRIVATE_KEY: private_key, PUBLIC_KEY: public_key}
    if cert_root:
        secrets[CERT_ROOT_VAR] = cert_root
    else:
        say(
            "%s is unbound, so no executor certificate root is pushed and %s keeps the one an earlier deploy put (none: every certifyExecutorKey call is refused SIGNER_CERT_ROOT_UNSET)."
            % (root_name, target.worker)
        )
    if mldsa_seed:
        secrets[MLDSA_SEED_VAR] = mldsa_seed
    else:
        say(
            "%s is unbound, so no ML-DSA-65 seed is pushed and %s keeps the one an earlier deploy put (none: probe reports mldsaPublicKeyId null and every ML-DSA-65 call is refused SIGNER_ALG_UNAVAILABLE)."
            % (seed_name, target.worker)
        )
    if root_mldsa_seed:
        secrets[ROOT_MLDSA_SEED_VAR] = root_mldsa_seed
    else:
        say(
            "%s is unbound, so no executor root ML-DSA-65 seed is pushed and %s keeps the one an earlier deploy put (none: no ML-DSA-65 executor certificate is issued)."
            % (root_seed_name, target.worker)
        )
    document = json.dumps(secrets)
    want = sorted(secrets)

    def push(attempt: int) -> None:
        res = run(secret_bulk_argv(config), signer_dir, document)
        say(res.stdout)
        say(res.stderr)
        if res.rc != 0:
            raise RefusedError(
                "%s: wrangler secret bulk failed (rc %d, push %d)" % (SELF, res.rc, attempt)
            )

    def listed() -> list[str]:
        res = run(secret_list_argv(config), signer_dir, None)
        if res.rc != 0:
            raise RefusedError("%s: wrangler secret list failed (rc %d)" % (SELF, res.rc))
        try:
            return sorted(str(s.get("name")) for s in json.loads(res.stdout))
        except (json.JSONDecodeError, AttributeError, TypeError):
            raise RefusedError("%s: wrangler secret list printed no JSON list" % SELF) from None

    # Push, then verify. A list missing a key name is pushed again and re-read, SECRET_SETTLE_S apart, up to SECRET_PUSHES pushes in all: on 2026-11-13 the region-loss restore of signer-bench-eu read [] right after a bulk push that exited 0 (the public key the cut never touched was absent too), and the restore refused on that single read. An extra secret is refused at once, never pushed over.
    pushes = 1
    push(pushes)
    names = listed()
    while (
        not secrets_settled(
            names,
            with_root=bool(cert_root),
            with_mldsa=bool(mldsa_seed),
            with_root_mldsa=bool(root_mldsa_seed),
        )
        and set(names) <= set(want)
        and pushes < SECRET_PUSHES
    ):
        say(
            "%s lists secrets %s after push %d; waiting %d s and pushing again."
            % (target.worker, names, pushes, SECRET_SETTLE_S)
        )
        sleep(SECRET_SETTLE_S)
        pushes += 1
        push(pushes)
        names = listed()
    if not secrets_settled(
        names,
        with_root=bool(cert_root),
        with_mldsa=bool(mldsa_seed),
        with_root_mldsa=bool(root_mldsa_seed),
    ):
        raise RefusedError(
            "%s: %s holds secrets %s, not exactly %s (after %d push(es))"
            % (SELF, target.worker, names, want, pushes)
        )

    result["secret_names"] = names
    if record is not None:
        record.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    say("Secrets %s verified on %s." % (", ".join(names), target.worker))
    if target_key.startswith("bench-") and not note_deploy(repo_root, target, config, run):
        say(
            "The deploy could not be noted, so the next bench deploy deploys %s again."
            % target.worker
        )
    return result


# ---- the lab readers and drivers (box S2's method group) ----------------------

SIGNER_BINDING = "LICENSE_SIGNER"
COMPANY_WORKER_PREFIX = "account-"

# (path under /accounts/<id>) -> the decoded `result`. The tests swap it for a dict lookup.
Api = typing.Callable[[str], typing.Any]
Companies = typing.Callable[[bool], list[dict]]
# bench -> (region, company id) of every control scope row. The tests swap it for a set.
Scoped = typing.Callable[[bool], set[tuple[str, str]]]
# (caller, action in issue|renew|current, kind) -> Answer.
Probe = typing.Callable[[str, str, str], proof.Answer]
# The names of the account's deployed Workers. The tests swap it for a set.
Present = typing.Callable[[], set[str]]


def _no_probe(caller: str, action: str, kind: str) -> proof.Answer:
    raise proof.LabError(
        "not built yet: S4 (no caller-side signing probe: %s cannot be asked to %s %s, "
        "and nothing was signed)" % (caller, action, kind)
    )


def _root() -> pathlib.Path:
    return pathlib.Path(paths.repo_root())


def _signer_dir() -> pathlib.Path:
    return _root().joinpath(*SIGNER_REL)


def _all_targets() -> dict[str, Target]:
    return repo_targets(_root())


def default_api() -> Api:
    token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    if not token or not account:
        raise proof.LabError(
            "CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required (bws_env exec --profile %s)"
            % PROFILE
        )

    def get(path: str) -> typing.Any:
        try:
            return cf_leftovers.fetch("/accounts/%s%s" % (account, path), token).get("result")
        except cf_leftovers.CfError as exc:
            raise proof.LabError(str(exc)) from None

    return get


def default_companies(bench: bool) -> list[dict]:
    try:
        rows = registry.Registry(control_db.transport(), bench=bench).companies()
    except registry.RegistryUnreachableError as exc:
        raise proof.LabError(str(exc)) from None
    return [r for r in rows if r.get("state") != "removed"]


def _wrangler(run: Runner, argv: list[str], stdin: str | None = None) -> Result:
    cwd = _signer_dir()
    try:
        wrangler.require(cwd, control_db.wrangler_env(os.environ))
    except wrangler.WranglerNotInstalledError as exc:
        raise proof.LabError(str(exc)) from None
    return run(argv, cwd, stdin)


def _shared_workers(bench: bool) -> list[str]:
    return (
        list(bench_account_regions(_root(), deployable_only=True))
        if bench
        else [COMPANY_WORKER_PREFIX + r for r in load_region_ids(_root())]
    )


def default_present() -> set[str]:
    """The names of the deployed Workers (`GET /accounts/{id}/workers/scripts`)."""
    rows = default_api()("/workers/scripts")
    if not isinstance(rows, list):
        raise proof.LabError("the Workers listing answered no list")
    return {str(r["id"]) for r in rows if isinstance(r, dict) and r.get("id")}


def _live_rows(
    bench: bool, companies: Companies, present: Present | None
) -> tuple[list[dict], list[str]]:
    """(the live companies whose account Worker exists, the account Workers that no longer do). A company row outlives its Worker while `enterprise remove` runs, and a Worker that is gone has no secret list to read."""
    rows = companies(bench)
    if not rows:
        return [], []
    deployed = (present or default_present)()
    live: list[dict] = []
    gone: list[str] = []
    for r in rows:
        worker = COMPANY_WORKER_PREFIX + str(r["name"])
        if worker in deployed:
            live.append(r)
        else:
            gone.append(worker)
    return live, gone


def account_workers(
    *, bench: bool, companies: Companies = default_companies, present: Present | None = None
) -> list[str]:
    """Every account Worker whose secret list must hold no private key: the shared ones, then each live company's whose Worker still exists (`gone_callers` names the rest)."""
    live, _ = _live_rows(bench, companies, present)
    return [*_shared_workers(bench), *(COMPANY_WORKER_PREFIX + str(r["name"]) for r in live)]


def gone_callers(
    *, bench: bool, companies: Companies = default_companies, present: Present | None = None
) -> list[str]:
    """Each company row's account Worker that no longer exists (a removal deleted the Worker before the row turned `removed`)."""
    return _live_rows(bench, companies, present)[1]


SCOPED_SQL = "SELECT company_id FROM scope"


def default_scoped(bench: bool) -> set[tuple[str, str]]:
    """(region, company id) of every `scope` row in the control databases. The regional signer joins `companies` to `scope` in its own region's control database before it signs anything for a company, so a company without a row there is answered SIGNER_UNKNOWN_COMPANY whatever it asks."""
    try:
        rows = registry.Registry(control_db.transport(), bench=bench).read_all(SCOPED_SQL)
    except registry.RegistryUnreachableError as exc:
        raise proof.LabError(str(exc)) from None
    return {(region, str(r["company_id"])) for region, found in rows.items() for r in found}


def _company_callers(
    bench: bool, companies: Companies, scoped: Scoped, present: Present | None = None
) -> tuple[list[str], list[str]]:
    """Each live company's deployed account Worker, split into those whose company has a control scope row and those without one."""
    rows, _ = _live_rows(bench, companies, present)
    held = scoped(bench) if rows else set()
    with_row: list[str] = []
    without: list[str] = []
    for r in rows:
        worker = COMPANY_WORKER_PREFIX + str(r["name"])
        (with_row if (str(r["region"]), str(r["id"])) in held else without).append(worker)
    return with_row, without


def callers(
    *,
    bench: bool,
    companies: Companies = default_companies,
    scoped: Scoped | None = None,
    present: Present | None = None,
) -> list[str]:
    """The Workers that ask a signer: every shared account Worker, and each live company's whose control database holds its scope row. A company without one is never asked, since every answer would be SIGNER_UNKNOWN_COMPANY; `unscoped_callers` names those."""
    with_row, _ = _company_callers(bench, companies, scoped or default_scoped, present)
    return [*_shared_workers(bench), *with_row]


def unscoped_callers(
    *,
    bench: bool,
    companies: Companies = default_companies,
    scoped: Scoped | None = None,
    present: Present | None = None,
) -> list[str]:
    """Each live company's account Worker whose control database holds no scope row (a company onboarded before onboarding wrote it)."""
    _, without = _company_callers(bench, companies, scoped or default_scoped, present)
    return without


def signers(*, bench: bool) -> list[str]:
    """The signer Workers regions.json names (`signerWorkerName` of each production row, or of each deployable bench block), the one inventory of signer names (agent/plans/PLAN-cloud-inventory.md, DI1). A name that disagrees with the target's derived Worker is refused, so the deploy and the inventory cannot drift."""
    data = json.loads((_root() / "regions.json").read_text(encoding="utf-8"))
    out: list[str] = []
    targets_by_key = _all_targets()
    for row in data["regions"]:
        region = str(row["id"]).lower()
        if bench:
            block = row.get("bench")
            if not isinstance(block, dict) or not block.get("deployable"):
                continue
            name, key = block.get("signerWorkerName"), "bench-%s" % region
        else:
            name, key = row.get("signerWorkerName"), region
        if not isinstance(name, str) or name != targets_by_key[key].worker:
            raise RefusedError(
                "regions.json names signer %r for target %s, and the target deploys %r"
                % (name, key, targets_by_key[key].worker)
            )
        out.append(name)
    return out


def bench_company_regions() -> list[str]:
    """The regions a bench company can be placed in: those whose bench is deployable, the regions `enterprise add --bench --region R` accepts (`registry.bench_region_ids`)."""
    return bench_region_ids(_root(), deployable_only=True)


def secret_names(worker: str, *, run: Runner = run_process) -> list[str]:
    res = _wrangler(run, [*wrangler.ARGV, "secret", "list", "--format", "json", "--name", worker])
    if res.rc != 0:
        raise proof.LabError("wrangler secret list for %s exited %d" % (worker, res.rc))
    try:
        return sorted(str(s["name"]) for s in json.loads(res.stdout))
    except (json.JSONDecodeError, KeyError, TypeError):
        raise proof.LabError("wrangler secret list for %s printed no JSON list" % worker) from None


def _binding(caller: str, api: Api | None) -> dict:
    result = (api or default_api())("/workers/scripts/%s/settings" % caller)
    rows = result.get("bindings", []) if isinstance(result, dict) else []
    found = [
        b
        for b in rows
        if isinstance(b, dict) and b.get("type") == "service" and b.get("name") == SIGNER_BINDING
    ]
    if len(found) != 1:
        raise proof.LabError(
            "%s has %d %s service binding(s), not 1" % (caller, len(found), SIGNER_BINDING)
        )
    return found[0]


def signer_of(caller: str, *, api: Api | None = None) -> str:
    return str(_binding(caller, api).get("service", ""))


def _prop_text(value: object) -> str:
    """A prop as text: a list (a company's `hosts`) comma-joined in order, anything else `str`."""
    return ",".join(str(v) for v in value) if isinstance(value, list) else str(value)


def signer_props(caller: str, *, api: Api | None = None) -> dict[str, str]:
    props = _binding(caller, api).get("props")
    return {str(k): _prop_text(v) for k, v in props.items()} if isinstance(props, dict) else {}


def expected_props(caller: str, *, companies: Companies = default_companies) -> dict[str, str]:
    """The props S4's binding must carry for `caller`: shared `{tier, region}`, a company's `{tier, companyId, region, hosts}` with `hosts` comma-joined as `signer_props` reads it."""
    name = caller[len(COMPANY_WORKER_PREFIX) :] if caller.startswith(COMPANY_WORKER_PREFIX) else ""
    if name in load_region_ids(_root()):
        return {"tier": "shared", "region": name}
    bench_region = bench_account_regions(_root()).get(caller)
    if bench_region:
        return {"tier": "shared", "region": bench_region}
    for bench in (True, False):
        for row in companies(bench):
            if str(row["name"]) == name:
                return {
                    "tier": "enterprise",
                    "companyId": str(row["id"]),
                    "region": str(row["region"]),
                    "hosts": ",".join(configs.company_hosts(name)),
                }
    raise proof.LabError("no shared Worker or company is named by %s" % caller)


def issue(caller: str, kind: str, *, probe: Probe = _no_probe) -> proof.Answer:
    return probe(caller, "issue", kind)


def certificate_audited(
    signer: str, certificate_id: str, *, run: control_db.Runner = control_db.run_wrangler
) -> bool:
    """A `delegation_cert.signed` row naming the certificate's subscription id sits in the signer region's control audit table."""
    if not signer.startswith("signer-"):
        raise proof.LabError("%r is not a signer Worker" % signer)
    try:
        database = control_database(signer[len("signer-") :])
    except RefusedError as exc:
        raise proof.LabError(str(exc)) from None
    try:
        rows = control_db.query(
            database,
            # instr, not LIKE: D1 refuses a LIKE pattern over 50 bytes ("LIKE or GLOB pattern too complex"), which a quoted subscription id passes. instr matches the id exactly, case included, where LIKE folded ASCII case: an id is an exact token.
            "SELECT COUNT(*) AS n FROM audit WHERE action = ? AND instr(detail, ?) > 0",
            ["delegation_cert.signed", '"subscriptionId":%s' % json.dumps(certificate_id)],
            runner=run,
        )
    except control_db.ControlDbError as exc:
        raise proof.LabError(str(exc)) from None
    return bool(rows) and int(rows[0].get("n", 0)) > 0


def current_licence_works(caller: str, *, probe: Probe = _no_probe) -> bool:
    return probe(caller, "current", "licence").ok


def renew(caller: str, *, probe: Probe = _no_probe) -> proof.Answer:
    return probe(caller, "renew", "licence")


def _bench_signer_names() -> set[str]:
    return {"signer-bench-%s" % r for r in bench_region_ids(_root())}


def _require_bench_signer(signer: str) -> None:
    """The lab drivers act on bench signers only: a production signer is never deleted or redeployed from here (review c0ce889a.1)."""
    if signer not in _bench_signer_names():
        raise proof.LabError(
            "%r is not a bench signer Worker (one of %s); the lab never touches a production signer"
            % (signer, ", ".join(sorted(_bench_signer_names())))
        )


BENCH_SIGNER_PREFIX = "signer-bench-"


def stop_refusal(
    signer: str,
    *,
    asked: str = "",
    protected: typing.Callable[[], typing.Sequence[bench_production.Protected]] | None = None,
    now: typing.Callable[[], float] | None = None,
    timers: typing.Callable[[str, str], tuple[int, str]] | None = None,
) -> str:
    """Why `signer` must not be stopped or cut, or "" when it may. The declaration (`.ci/config/bench-production.json`, or `protected`) is read first, whatever the name: `bench_production.signer_stop_refusal` over it refuses a signer whose region holds a declared subscription and refuses every signer while the declaration is empty, and an unreadable declaration is a refusal too (the guard fails closed).
    The name prefix never short-circuits that read (review b7ad4251.1). A declared-subscription refusal of a bench signer (`signer-bench-*`) is lifted by the standing operator ruling `bench_production.STANDING_STOP_RULING` (ASKED:2026-12-16T08:40Z), with no answer of the day, no transcript proof and no age limit, for a stop and a region cut alike, only while `bench_production.backup_window_refusal` finds every declared machine of the region clear of its scheduled backups for a `STOP_BUDGET_S` stop (read through `timers`, default `bench_production.read_backup_timers`; a failed read refuses). `asked` is not read for a bench signer.
    Any other name keeps the fresh-answer path (operator rulings ASKED:2026-12-08T13:33Z and ASKED:2026-12-13T08:02Z): `asked` must pass `proof.asked_refusal` (well formed, a bench signer, its minute proven in this session's transcript) and `bench_production.asked_age_refusal` (at most a day old at `now`, default the host clock). Neither path ever lifts an empty or unreadable declaration's refusal.
    With no refusal declared, a bench signer may be stopped briefly for enterprise fail-over checks (operator ruling ASKED:2026-12-08T11:36Z), and any other signer is a production signer and stays refused, whatever `asked` says."""
    try:
        entries = (protected or bench_production.load)()
        reason = bench_production.signer_stop_refusal(signer, entries) or ""
    except bench_production.ProductionRefusalError as exc:
        return str(exc)
    if reason and entries and signer.startswith(BENCH_SIGNER_PREFIX):
        return bench_production.standing_stop_refusal(signer, entries, timers) or ""
    if reason and entries and asked:
        try:
            why = bench_production.override_refusal(
                signer,
                asked,
                entries,
                now=(now or bench_production.clock)(),
                prove=proof.asked_refusal,
                timers=timers,
            )
        except bench_production.ProductionRefusalError as exc:
            why = str(exc)
        if not why:
            return ""
        reason = "%s; %s" % (reason, why)
    if reason or signer.startswith(BENCH_SIGNER_PREFIX):
        return reason
    return "%s is a production signer and is never stopped or cut" % signer


def stop_signer(
    signer: str,
    *,
    asked: str = "",
    run: Runner = run_process,
    env: typing.Mapping[str, str] | None = None,
    protected: typing.Callable[[], typing.Sequence[bench_production.Protected]] | None = None,
) -> None:
    """Stop a bench signer by deleting its private-key secret; `start_signer` redeploys it, which re-pushes the key. Bench only.

    The Worker is not deleted: a caller's `LICENSE_SIGNER` service binding does not reattach to a recreated Worker (account-bench answered SIGNER_UNAVAILABLE after the 2026-11-12 restart until a full deploy_bench). A signer without its private key refuses with SIGNER_KEY_UNSET, which its callers read as SIGNER_UNAVAILABLE. The secret list is read back after the delete, and a list still naming the key is a LabError.

    A bench signer is admitted by `stop_refusal` when the declaration refuses nothing in its region (ASKED:2026-12-08T11:36Z), or under the standing ruling `bench_production.STANDING_STOP_RULING` (ASKED:2026-12-16T08:40Z) when its region's declared machines are clear of their scheduled backups, which is printed to stderr once the stop held; `asked` is passed through and never needed for a bench signer, and a production signer stays refused. Refused before the delete unless every name the redeploy refuses without (`deploy`'s check: CLOUDFLARE_API_TOKEN and both key names) is bound: on 2026-11-12 `proof signer --bench` without the deploy-signer profile stopped signer-bench-eu, failed the restart on the missing key and left bench signing down (SIGNER_UNAVAILABLE). A restart can still fail on Cloudflare's side; this refuses only what is knowable before the delete.

    A stop that fails once the delete was sent (wrangler exits non-zero, the read-back fails or still names the key) restarts the signer before it raises, and the LabError says whether the restarted signer holds its key again: a raised stop never leaves bench signing down for the caller to notice."""
    _require_bench_signer(signer)
    refusal = stop_refusal(signer, asked=asked, protected=protected)
    if refusal:
        raise proof.LabError(refusal)
    # Admitted, so the declaration read cleanly; a declared region means the standing ruling admitted it.
    standing = bool(
        bench_production.signer_stop_refusal(signer, (protected or bench_production.load)())
    )
    source = os.environ if env is None else env
    missing = [n for n in ("CLOUDFLARE_API_TOKEN", *SECRET_NAMES) if not source.get(n)]
    if missing:
        raise proof.LabError(
            "%s is not stopped: its restart needs %s set (bind with bws_env exec --profile %s)"
            % (signer, ", ".join(missing), PROFILE)
        )
    try:
        res = _wrangler(
            run, [*wrangler.ARGV, "secret", "delete", PRIVATE_KEY, "--name", signer], stdin="y\n"
        )
        if res.rc != 0:
            raise proof.LabError(
                "wrangler secret delete %s --name %s exited %d" % (PRIVATE_KEY, signer, res.rc)
            )
        if PRIVATE_KEY in secret_names(signer, run=run):
            raise proof.LabError(
                "%s still holds %s after wrangler secret delete" % (signer, PRIVATE_KEY)
            )
    except proof.LAB_ERRORS as exc:
        raise proof.LabError(
            "%s; %s" % (exc, _restart_after_failed_stop(signer, run, source))
        ) from None
    if standing:
        # Printed only once the stop held (review 646208e7.2): a refused or failed stop never reads as a stopped signer.
        print(
            "%s is protected and was stopped under the standing operator ruling %s, clear of the scheduled backups"
            % (signer, bench_production.STANDING_STOP_RULING),
            file=sys.stderr,
        )


def _restart_after_failed_stop(signer: str, run: Runner, env: typing.Mapping[str, str]) -> str:
    """Start `signer` again after a stop that failed past its delete, and say whether it holds its private key once more. Never raises: it runs on the way out of a failure."""
    redeploy = "run deploy_signer --target %s" % signer.removeprefix("signer-")
    try:
        start_signer(signer, run=run, env=env)
    except proof.LAB_ERRORS as exc:
        return "the restart failed (%s: %s); %s" % (type(exc).__name__, exc, redeploy)
    try:
        held = PRIVATE_KEY in secret_names(signer, run=run)
    except proof.LAB_ERRORS as exc:
        return "%s was restarted but its secrets could not be read back (%s: %s); %s" % (
            signer,
            type(exc).__name__,
            exc,
            redeploy,
        )
    if held:
        return "%s was restarted and holds %s again" % (signer, PRIVATE_KEY)
    return "%s was restarted but lists no %s; %s" % (signer, PRIVATE_KEY, redeploy)


def start_signer(
    signer: str, *, run: Runner = run_process, env: typing.Mapping[str, str] | None = None
) -> None:
    _require_bench_signer(signer)
    keys = [k for k, t in _all_targets().items() if t.worker == signer]
    if not keys:
        raise proof.LabError("%r is not a signer Worker" % signer)
    out = io.StringIO()
    try:
        deploy(
            _root(),
            keys[0],
            env=os.environ if env is None else env,
            run=run,
            out=out,
        )
    except (RefusedError, wrangler.WranglerNotInstalledError) as exc:
        # The deploy's own lines are redacted of both key values before they reach `out`; their tail says what wrangler answered.
        tail = [line for line in out.getvalue().splitlines() if line.strip()][-START_TAIL_LINES:]
        detail = "; ".join(getattr(exc, "lines", (str(exc),)))
        if tail:
            detail += " (wrangler said: %s)" % " | ".join(tail)
        raise proof.LabError(detail) from None


def _bench_signer(region: str) -> str:
    deployable = bench_region_ids(_root(), deployable_only=True)
    if region not in deployable:
        raise proof.LabError(
            "bench has no signer in %r (one of %s; a region marked `deployable: false` in regions.json has none yet)"
            % (region, ", ".join(deployable))
        )
    return "signer-bench-%s" % region


def cut_region(
    region: str,
    *,
    asked: str = "",
    run: Runner = run_process,
    env: typing.Mapping[str, str] | None = None,
    protected: typing.Callable[[], typing.Sequence[bench_production.Protected]] | None = None,
) -> None:
    """Bench only: stop the region's bench signer, under `stop_signer`'s refusals and the same standing ruling (`bench_production.STANDING_STOP_RULING`: no answer needed, a clear backup window still required). Its control database is not cut (see the module docstring)."""
    stop_signer(_bench_signer(region), asked=asked, run=run, env=env, protected=protected)


def restore_region(
    region: str, *, run: Runner = run_process, env: typing.Mapping[str, str] | None = None
) -> None:
    start_signer(_bench_signer(region), run=run, env=env)


def main(argv: list[str] | None = None, *, run: Runner = run_process) -> int:
    parser = argparse.ArgumentParser(
        prog="python3 -m %s" % SELF, description=__doc__.split("\n\n")[0]
    )
    parser.add_argument("--target", required=True)
    parser.add_argument("--record", type=pathlib.Path)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--unchanged",
        action="store_true",
        help="deploy nothing: exit %d when the live bench signer is what this tree would deploy, else %d"
        % (UNCHANGED_RC, CHANGED_RC),
    )
    args = parser.parse_args(argv)
    try:
        if args.unchanged:
            why = unchanged(pathlib.Path(paths.repo_root()), args.target, run=run)
            print("%s: %s" % (args.target, why or "unchanged"), flush=True)
            return CHANGED_RC if why else UNCHANGED_RC
        deploy(
            pathlib.Path(paths.repo_root()),
            args.target,
            env=os.environ,
            run=run,
            dry_run=args.dry_run,
            record=args.record,
        )
    except (RefusedError, wrangler.WranglerNotInstalledError) as exc:
        for line in getattr(exc, "lines", (str(exc),)):
            print("ERROR: %s" % line, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
