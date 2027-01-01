"""Port of `scripts/ops/backup-d1.sh` (148 lines): export the account D1 databases to `.backups/`.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.backup_d1 [--dry-run] [--self-destruct] [shared|bench|production|edge]

Writes `.backups/shared/account-<region>-<UTC stamp>.sql` (the default: the one shared database of each region), `.backups/bench/account-bench-<UTC stamp>.sql` (`bench`), and, for archiving the databases the rename retired before they are deleted, `.backups/production/account-db-<region>-<UTC stamp>.sql` (`production`) and `.backups/edge/edge-account-db-<region>-<UTC stamp>.sql` (`edge`), one `wrangler d1 export --remote` per region. One timestamp covers the whole run so a regional set groups as a unit. Auth is `cf_auth.resolve_scoped("backup-d1")`: the per-job token the `backup-d1` profile binds as `CF_JOB_TOKEN` (used as supplied, never deleted), else a supplied `CF_MANAGEMENT_TOKEN`, else a token minted from the Global API Key pair carrying D1 Write only (break-glass, `CF_BREAK_GLASS=1`). Run it under its own profile: `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile backup-d1 -- env PYTHONPATH=.ci python3 -m rediacc_ci.ops.backup_d1 [--dry-run] [shared|bench|production|edge]`.

RULE T: WHERE THIS DELIBERATELY DIFFERS FROM THE BASH (each pinned by a test in `tests/test_ops_backup_d1.py` that fails on the bash behaviour).

  1. A TOKEN THIS RUN MINTED IS ALWAYS DELETED. The bash resolved the Global API Key into a fresh scoped token, printed "will self-destruct after run", and then deleted it only under `--self-destruct`: every default run left a live management token behind, and any failed export left one behind even with the flag, because `set -e` ended the script before the cleanup line. Here a token the run created is destroyed in a `finally`; `--self-destruct` additionally destroys a token the operator supplied.
  2. A FAILED EXPORT IS REPORTED, NOT A SILENT EXIT. `wrangler ... 2>&1 | grep -v` under `set -eo pipefail` ended the script with no message of its own on a wrangler failure, and also ended it falsely when wrangler printed nothing but the filtered URL lines (`grep -v` exits 1 when it selects no line). The exit status of wrangler is read directly and named.
  3. THE SIZE IS THE FILE'S SIZE. `du -h` reports allocated blocks, so a 300-byte export logged as 4.0K.
  4. A MISSING OUTPUT FILE IS AN ERROR WITH A NAME. `wc -l <"$out_file"` on a file wrangler never wrote ended the script with the shell's own redirect error.

THE PRE-SIGNED URL FILTER IS KEPT. Wrangler prints a pre-signed R2 URL valid for an hour; every output line mentioning `r2.cloudflarestorage.com` or `valid for one hour` is dropped before it reaches the terminal. Wrangler's stdout and stderr are merged and the filtered text goes to this process's stdout, as the bash `2>&1 |` did.
"""

from __future__ import annotations

import dataclasses
import datetime
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import typing

from rediacc_ci import log, paths
from rediacc_ci.core import regions as region_reader
from rediacc_ci.core import wrangler
from rediacc_ci.deploy import set_account_worker_secrets
from rediacc_ci.drills import wire
from rediacc_ci.ops import bench_preflight, cf_auth, export_seal

ACCOUNT_ID = cf_auth.DEFAULT_ACCOUNT_ID
REGIONS = region_reader.Lazy(region_reader.region_ids)
# The shared set and bench are the live databases; the production and edge prefixes name the databases the rename retired, kept only so each can be archived before it is deleted.
PROD_DB_PREFIX = "account-db"
EDGE_DB_PREFIX = "edge-account-db"
USAGE = "Usage: PYTHONPATH=.ci python3 -m rediacc_ci.ops.backup_d1 [--dry-run] [--self-destruct] [shared|bench|production|edge]"
FILTERED = ("r2.cloudflarestorage.com", "valid for one hour")


def shared_databases() -> list[str]:
    """The live database of each region, as regions.json names it (`d1.name`: `account-<r>`, with `-j` once the database was created under a jurisdiction)."""
    return region_reader.database_names()


def bench_database() -> str:
    """The bench database, as wrangler.bench-eu.toml's DB binding names it."""
    return bench_preflight.bench_names().database_name


def export_plan(target: str) -> list[tuple[str, str]]:
    """The (set, database) pairs one run exports. No target (or `shared`) is the live shared set only: the retired `production` and `edge` sets are archived by naming them."""
    plan: list[tuple[str, str]] = []
    if target in ("", "shared"):
        plan += [("shared", name) for name in shared_databases()]
    if target == "bench":
        plan.append(("bench", bench_database()))
    if target == "production":
        plan += [("production", "%s-%s" % (PROD_DB_PREFIX, r)) for r in REGIONS]
    if target == "edge":
        plan += [("edge", "%s-%s" % (EDGE_DB_PREFIX, r)) for r in REGIONS]
    return plan


def _human_size(size: int) -> str:
    value = float(size)
    for unit in ("B", "K", "M", "G"):
        if value < 1024 or unit == "G":
            return "%d%s" % (value, unit) if unit == "B" else "%.1f%s" % (value, unit)
        value /= 1024
    return "%dB" % size


def _export(env: dict[str, str], db_name: str, out_file: str, *, quiet: bool = False) -> int:
    """Run the wrangler export, echoing its output minus the pre-signed URL lines (none at all with `quiet`, the sealed path's mode); return its exit status. It starts in `workers/account`, the install `npx --no-install` finds (finding e69747ea)."""
    proc = subprocess.Popen(
        [*wrangler.ARGV, "d1", "export", db_name, "--remote", "--output=%s" % out_file],
        env=env,
        cwd=paths.repo_root() / "workers" / "account",
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    if proc.stdout is None:
        return proc.wait()
    for line in proc.stdout:
        if not quiet and not any(marker in line for marker in FILTERED):
            sys.stdout.write(line)
    sys.stdout.flush()
    return proc.wait()


def _backup_database(
    env: dict[str, str], backup_dir, stamp: str, env_name: str, db_name: str, dry_run: bool
) -> bool:
    out_dir = backup_dir / env_name
    out_file = out_dir / ("%s-%s.sql" % (db_name, stamp))
    log.step("Backing up %s: %s" % (env_name, db_name))
    if dry_run:
        log.warn("[DRY-RUN] Would export %s to %s" % (db_name, out_file))
        return True
    out_dir.mkdir(parents=True, exist_ok=True)
    rc = _export(env, db_name, str(out_file))
    if rc != 0:
        log.error("wrangler d1 export of %s failed (exit %d)" % (db_name, rc))
        return False
    if not out_file.is_file():
        log.error("wrangler reported success but wrote no file: %s" % out_file)
        return False
    data = out_file.read_bytes()
    log.info("Exported %d lines (%s) -> %s" % (data.count(b"\n"), _human_size(len(data)), out_file))
    return True


# ---------------------------------------------------------------- sealed export (PLAN-d1-recovery-readiness Design 3-4, box DR2)

# The private export bucket per region; EU data stays in the EU jurisdiction (ruling R4). The buckets are created by box DR4.
EXPORT_BUCKETS = {
    "eu": ("d1-exports-eu", "eu"),
    "us": ("d1-exports-us", None),
    "asia": ("d1-exports-asia", None),
}
STAGE_ROOT = pathlib.Path("/dev/shm")
S3_TIMEOUT_S = 600.0
# (method, url, body, headers) -> (status, body bytes); raises OSError on a transport failure.
Transport = typing.Callable[[str, str, bytes | None, dict[str, str]], tuple[int, bytes]]


class ExportError(Exception):
    pass


@dataclasses.dataclass(frozen=True)
class ExportRecord:
    """What the deploy record and the migration guard read about one sealed export: never a row value, never a key."""

    database: str
    bookmark: str
    region: str
    bucket: str
    object_key: str
    sha256: str
    recipients: tuple[str, ...]
    stamp: str
    local_path: str
    uploaded: bool

    def as_dict(self) -> dict:
        return {**dataclasses.asdict(self), "recipients": list(self.recipients)}


def export_bucket(region: str) -> tuple[str, str | None]:
    """(bucket, jurisdiction) of the export bucket for `region`."""
    try:
        return EXPORT_BUCKETS[region]
    except KeyError:
        raise ExportError("no export bucket for region %r" % region) from None


def _send(method: str, url: str, body: bytes | None, headers: dict[str, str]) -> tuple[int, bytes]:
    return wire.http_bytes(method, url, body, headers, json_body=False, timeout=S3_TIMEOUT_S)


def s3_request(
    method: str,
    bucket: str,
    path: str,
    pair: tuple[str, str],
    body: bytes | None = None,
    *,
    transport: Transport = _send,
) -> bytes:
    """One signed request to an export bucket on R2's S3 endpoint, the only API that takes a token limited to buckets. `path` is an object key or a `?query`; `pair` is (access key id, secret). One attempt: the buckets are locked, so a repeat of an upload whose answer was lost would be refused as an overwrite. A failure names the status and R2's error code, never the key pair."""
    jurisdiction = next((j for b, j in EXPORT_BUCKETS.values() if b == bucket), None)
    base = set_account_worker_secrets.apply_jurisdiction(
        "https://%s%s" % (ACCOUNT_ID, set_account_worker_secrets.R2_HOST), jurisdiction or ""
    )
    url = "%s/%s%s" % (base, bucket, path if path.startswith("?") else "/" + path)
    headers = wire.sigv4_headers(method, url, body or b"", "auto", *pair)
    if body is not None:
        headers["Content-Type"] = "application/octet-stream"
    try:
        status, answer = transport(method, url, body, headers)
    except OSError as exc:
        raise ExportError(
            "%s on %s got no answer (%s)" % (method, bucket, type(exc).__name__)
        ) from None
    if not 200 <= status < 300:
        code = re.search(rb"<Code>(\w+)</Code>", answer)
        raise ExportError(
            "%s on %s answered HTTP %d%s"
            % (method, bucket, status, " " + code.group(1).decode() if code else "")
        )
    return answer


def write_pair() -> tuple[str, str] | None:
    """The key pair of the token limited to the export buckets (`cf-job-d1-export-write`), or None when this process has none. Half a pair is an error: falling back would hide a broken binding."""
    key_id = os.environ.get("CLOUDFLARE_JOB_D1_EXPORT_WRITE_ACCESS_KEY_ID", "")
    secret = os.environ.get("CLOUDFLARE_JOB_D1_EXPORT_WRITE_SECRET_ACCESS_KEY", "")
    if bool(key_id) != bool(secret):
        raise ExportError(
            "only one of CLOUDFLARE_JOB_D1_EXPORT_WRITE_ACCESS_KEY_ID and CLOUDFLARE_JOB_D1_EXPORT_WRITE_SECRET_ACCESS_KEY is set"
        )
    return (key_id, secret) if key_id else None


def upload_export(
    bucket: str,
    object_key: str,
    path: pathlib.Path,
    env: dict[str, str],
    *,
    transport: Transport = _send,
) -> None:
    """Upload one sealed file into its private bucket: over S3 with the token limited to the export buckets when this process has its key pair, else `wrangler r2 object put` with the token of `env`, which needs R2 rights on the whole account. Wrangler's output is not echoed; a failure names the status only."""
    pair = write_pair()
    if pair:
        s3_request("PUT", bucket, object_key, pair, path.read_bytes(), transport=transport)
        return
    jurisdiction = next((j for b, j in EXPORT_BUCKETS.values() if b == bucket), None)
    argv = [*wrangler.ARGV, "r2", "object", "put", "%s/%s" % (bucket, object_key)]
    argv += ["--file=%s" % path, "--remote", "--content-type=application/octet-stream"]
    if jurisdiction:
        argv.append("--jurisdiction=%s" % jurisdiction)
    proc = subprocess.run(
        argv,
        env=env,
        cwd=paths.repo_root() / "workers" / "account",
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise ExportError("upload of %s to %s exited %d" % (object_key, bucket, proc.returncode))


def export_sealed(
    env: dict[str, str],
    db_name: str,
    bookmark: str,
    backup_dir: pathlib.Path,
    *,
    region: str,
    recipients: pathlib.Path | None = None,
    stage_root: pathlib.Path = STAGE_ROOT,
    export: typing.Callable[..., int] = _export,
    upload: typing.Callable[[str, str, pathlib.Path], None] | None = None,
) -> ExportRecord:
    """Export `db_name` into a 0700 directory under `stage_root` (tmpfs), seal it to `.rdx` under `backup_dir/sealed/`, unlink the plaintext in a `finally`, and upload the `.rdx` to the region's private bucket. Only the `.rdx` ever reaches `backup_dir`; wrangler's output is never echoed. Raises ExportError (or export_seal.SealError) on any failure, leaving no plaintext behind."""
    bucket, _ = export_bucket(region)
    recipients = recipients or paths.repo_root() / export_seal.RECIPIENTS_REL
    stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H-%M-%SZ")
    object_key = "%s/%s-%s.rdx" % (db_name, db_name, stamp)
    out_dir = backup_dir / "sealed"
    out_dir.mkdir(parents=True, exist_ok=True)
    rdx = out_dir / ("%s-%s.rdx" % (db_name, stamp))
    stage_root.mkdir(parents=True, exist_ok=True)
    stage = pathlib.Path(tempfile.mkdtemp(prefix="d1-export-", dir=stage_root))
    try:
        os.chmod(stage, 0o700)
        plain = stage / "export.sql"
        rc = export(env, db_name, str(plain), quiet=True)
        if rc != 0:
            raise ExportError("wrangler d1 export of %s failed (exit %d)" % (db_name, rc))
        if not plain.is_file():
            raise ExportError("wrangler reported success but wrote no export of %s" % db_name)
        sealed = export_seal.seal(plain, rdx, recipients, database=db_name, bookmark=bookmark)
    finally:
        shutil.rmtree(stage, ignore_errors=True)
    log.info(
        "Sealed %s (%s plaintext) -> %s, sha256 %s"
        % (db_name, _human_size(sealed.bytes_in), rdx, sealed.sha256[:16])
    )
    put = upload or (lambda b, k, p: upload_export(b, k, p, env))
    put(bucket, object_key, rdx)
    return ExportRecord(
        database=db_name,
        bookmark=bookmark,
        region=region,
        bucket=bucket,
        object_key=object_key,
        sha256=sealed.sha256,
        recipients=sealed.recipients,
        stamp=sealed.stamp,
        local_path=str(rdx),
        uploaded=True,
    )


def main(argv: list[str]) -> int:
    dry_run = False
    self_destruct = False
    target = ""
    for arg in argv:
        if arg == "--dry-run":
            dry_run = True
        elif arg == "--self-destruct":
            self_destruct = True
        elif arg == "shared":
            target = "shared"
        elif arg == "bench":
            target = "bench"
        elif arg in ("production", "prod"):
            target = "production"
        elif arg == "edge":
            target = "edge"
        else:
            log.error("Unknown argument: %s" % arg)
            log.error(USAGE)
            return 1

    if shutil.which("npx") is None:
        log.error("Required command 'npx' is not available")
        return 1

    try:
        auth = cf_auth.resolve_scoped("backup-d1", ACCOUNT_ID)
    except cf_auth.CfAuthError as exc:
        log.error(str(exc))
        return 1

    try:
        if self_destruct:
            try:
                cf_auth.require_self_destruct_capable(auth)
            except cf_auth.CfAuthError as exc:
                for line in str(exc).splitlines():
                    log.error(line)
                return 1
        env = cf_auth.wrangler_env(auth, ACCOUNT_ID)
        backup_dir = paths.repo_root() / ".backups"
        stamp = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H-%M-%S")

        log.step("D1 Database Backup (per-region)")
        if dry_run:
            log.warn("DRY-RUN mode: no exports will be performed")
        plan = export_plan(target)
        for env_name, db_name in plan:
            if not _backup_database(env, backup_dir, stamp, env_name, db_name, dry_run):
                return 1
        log.info("Backup complete")
        if self_destruct and dry_run:
            log.warn("[DRY-RUN] Would delete CF management token")
        return 0
    finally:
        if auth.created or (self_destruct and not dry_run):
            cf_auth.self_destruct(auth)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
