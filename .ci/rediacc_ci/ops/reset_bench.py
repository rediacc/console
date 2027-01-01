"""Port of the retired bash reset script (198 lines): wipe the bench environment back to a clean state.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.reset_bench [--region <eu|us|asia>] [--yes] [--d1-only] [--r2-only]

DESTRUCTIVE. It drops every table of one region's bench D1 database (`account-bench` for the default `--region eu`; the DB binding of `wrangler.bench-<region>.toml` for the others) and re-applies migrations, then deletes every object in that bench's R2 config bucket (`configs-bench`) and audit bucket (`audit-bench`). There is no `--region all`: a wipe names its region, and the confirmation names it too (`wipe bench`, `wipe bench-us`). The worker code and DNS are untouched; `deploy_bench` redeploys code. Without `--yes` one confirmation is asked: type `wipe bench`.

Auth is `cf_auth`. As in the bash, the credential is destroyed on the way out whether the run succeeded or not, a pre-supplied `CF_MANAGEMENT_TOKEN` included (the scoped token is treated as single-use for this script).

PRODUCTION GUARD, FAIL CLOSED. A wipe runs only when every positive condition holds, and each refusal exits 2 with nothing deleted:
  a. `.ci/config/bench-production.json` is readable and declares at least one protected subscription (an empty list is an unarmed guard: on 2026-11-27 it let `--yes` wipe the bench D1 holding hostinger's backups), and none of them in the chosen region (`bench_production.reset_refusal`);
  b. the database and every bucket the wipe empties are bench-named and bound by no production region's `wrangler.<region>.toml` (`bench_production.target_refusal`);
  c. the live D1 holds no `backup_manifests` row of any subscription, declared or not, and the read succeeds (`bench_production.d1_refusal`, after the token is minted and before the confirmation).
a and b run before the profile re-exec and before any credential is read. There is no override flag (agent/plans/PLAN-hostinger-to-bench.md Design 3): un-protecting a region, or clearing its manifests, is a reviewed or deliberate step of its own.

RULE T: WHERE THIS DELIBERATELY DIFFERS FROM THE BASH (each pinned by a test in `tests/test_ops_reset_bench.py` that fails on the bash behaviour).

  1. THE R2 WIPE USES THE S3 API, AND A FAILED LISTING IS A FAILURE. The listing was `curl -sS <CF REST .../r2/buckets/<b>/objects> 2>/dev/null || echo '{"result":[]}'` with jq errors discarded. Run live on 2026-10-01 that endpoint answers `Authentication error` to the minted management token (it carries no R2 permission group, and the REST API serves no object listing), so the bash read EVERY run as "Bucket is already empty (or listing API not available -- continuing)" and ended "bench has been reset" with the bucket untouched. The port lists and deletes through the S3-compatible endpoint (ListObjectsV2 with continuation tokens, then DELETE per key) signed with `CLOUDFLARE_R2_ENDPOINT` and the wipe-only pair `BENCH_WIPE_R2_ACCESS_KEY_ID` / `BENCH_WIPE_R2_SECRET_ACCESS_KEY` (rotation slug `cf-r2-bench-wipe`, scoped to every bench config and audit bucket; the shared `CLOUDFLARE_R2_*` pair reaches only releases and configs-bench and answered AccessDenied on the audit buckets) (bound by the reset-bench-eu profile, which the run re-executes under when it is not already bound), which are checked before anything is wiped; the credentials travel on curl's stdin, not argv. Any non-200 page stops the run.
  2. TABLE NAMES ARE QUOTED AS DATA. `DROP TABLE IF EXISTS "$t"` interpolated the name unescaped; an embedded double quote now doubles, as SQLite requires.
  8. THE DROP RUNS CHILDREN BEFORE PARENTS. Live against bench on 2026-10-01 the bash failed the drop every time (`no such table: main.organizations: SQLITE_ERROR`, 75 tables, nothing dropped): D1 enforces foreign keys, ignores `PRAGMA foreign_keys = OFF`, and the tables were dropped in name order. The port orders the drops by the `REFERENCES` in each table's `CREATE` text (`drop_order`) and uses `PRAGMA defer_foreign_keys = on`, D1's supported switch.
  3. A FAILED OBJECT DELETE IS NAMED, with the count already deleted (the bash loop ran `npx wrangler r2 object delete ... >/dev/null` under `set -e` and stopped with only wrangler's text).
  4. `jq` IS NOT REQUIRED. The bash demanded it up front; every JSON read is in-process here.
  5. `--help` PRINTS THIS MODULE'S USAGE TEXT, not the script's own comments selected with `grep '^# '` (which also printed every column-zero section comment from the body of the script).
  7. A MINTED TOKEN IS AWAITED before the first D1 query (`cf_auth.await_propagation`, GET probes until D1 and Workers Scripts each accept it twice in a row, at most 60 s). The bash had no wait and failed every real run with `Authentication error` while Cloudflare propagated the new token; a token still refused at the deadline is a named error and exit 1, never a traceback.
  6. END OF INPUT AT THE PROMPT ABORTS. `read -rp` returning non-zero under `set -e` exited with no message; the port prints `Aborted.` and exits 1.

A WIPE THAT STOPS PART WAY SAYS SO, AND LEAVES A RECORD (PR-TASK a43284ad, pinned by `tests/test_ops_reset_bench_partial_wipe.py`). On 2026-11-27 `timeout 100 python3 -m rediacc_ci.ops.reset_bench --yes 2>&1 | tail -4` wiped the bench D1, began deleting configs-bench one key at a time, and was killed by `timeout`'s SIGTERM part way through the bucket with its output discarded; a D1 Time Travel restore an hour later re-attached 585 rows to objects the loop had already deleted. So:
  9. A MARKER IS WRITTEN BEFORE ANYTHING IS WIPED and removed only when the whole wipe and the audit below have passed: `bench-<region>-partial-wipe.json`, beside the deploy records of the main checkout (`config_blob_audit.marker_path`). A run killed at any point, SIGKILL included, leaves it, so the D1 is never empty with the bucket half full without the marker saying so. deploy_bench and its D1 restore hint refuse while it exists. The D1 is still wiped first: a stop between the two leaves rows-less objects (harmless debt), where the other order would leave rows naming deleted objects.
  10. SIGTERM AND SIGINT STOP THE WIPE BETWEEN BATCHES: the handler only records the signal, the batch in flight finishes, and the run prints `PARTIAL <n> of <m> deleted from <bucket>` on stderr, writes the counts into the marker and exits 128 + the signal. A signal that also killed the child in flight (a terminal's Ctrl-C reaches the whole process group) is named as such: that batch may be partly applied.
  11. THE DELETE GOES IN BATCHES of up to 1000 keys (S3 DeleteObjects, `POST <bucket>?delete` with a Content-MD5), not one request per key, so the window a kill can land in is three requests for today's bench, not 2755. An `<Error>` in the answer names its key and the count deleted; an answer that is no DeleteResult is a failure, never a success.
  12. THE AUDIT RUNS LAST: `config_blob_audit` over the region's D1 and config bucket must find no row naming a missing object (an `--r2-only` wipe of a populated D1 does find them, and the run then fails with the marker kept). Its lines go to stderr, prefixed `config_blob_audit:`.
"""

from __future__ import annotations

import base64
import contextlib
import copy
import datetime
import hashlib
import html
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import urllib.parse
from xml.sax.saxutils import escape as xml_escape

from rediacc_ci import log, paths
from rediacc_ci.core import resource_lock, wrangler
from rediacc_ci.deploy import set_account_worker_secrets
from rediacc_ci.ops import bench_preflight, bench_production, cf_auth, config_blob_audit

ACCOUNT_ID = cf_auth.DEFAULT_ACCOUNT_ID
# The database, its id and the bucket come from wrangler.bench-eu.toml (`bench_preflight.bench_names`), the one declaration a repoint changes; a literal here read a stale database id.
CONFIRMATION = "wipe bench"
# The Bitwarden profile this re-executes under (.ci/config/secret-supply.json): the R2 endpoint and the wipe-only key pair the wipe signs with, and the Cloudflare global key that `cf_auth` mints a management token from. The trio left the deploy-bench-eu profile (agent/plans/PLAN-backup-credential-isolation.md B2), so a deploy no longer carries a key that reaches every bucket.
PROFILE = "reset-bench-eu"
TABLE_QUERY = (
    "SELECT name, sql FROM sqlite_master WHERE type='table' "
    "AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'"
)
HELP = """Wipe the bench environment back to a clean state.

Usage:
  reset_bench [--region <eu|us|asia>] [--yes] [--d1-only] [--r2-only]

  --region    which bench to wipe (default eu); the confirmation phrase names the region
  --yes, -y   skip the confirmation prompt
  --d1-only   skip the R2 wipe
  --r2-only   skip the D1 wipe

A run writes .ci/cache/live-deploys/bench-<region>-partial-wipe.json in the main checkout before it wipes
anything and removes it once the wipe and config_blob_audit have passed. A run that stops part way (SIGTERM,
SIGINT, a failed request) prints a PARTIAL line and keeps the marker; deploy_bench refuses until a wipe
finishes or `config_blob_audit --region <r> --bench` exits 0.

Resources: the DB and CONFIG_BUCKET bindings of the region's workers/account/wrangler.bench*.toml. The worker code and
DNS are not touched; rediacc_ci.ops.deploy_bench redeploys them.
"""


class ResetError(Exception):
    """A step failed; the message is printed and the run exits 1."""


class WipeStoppedError(ResetError):
    """SIGTERM or SIGINT arrived during the wipe; the run stops at the next step boundary and exits 128 + the signal."""

    def __init__(self, signum: int) -> None:
        self.signum = signum
        super().__init__("stopped by %s" % signal.Signals(signum).name)


# The signals a wipe stops on (`timeout`'s default, and a terminal's Ctrl-C), and the one each handler records.
STOP_SIGNALS = (signal.SIGTERM, signal.SIGINT)


class _Stop:
    signum: int | None = None


STOP = _Stop()


@contextlib.contextmanager
def _stop_on_signals():
    """Record a SIGTERM or SIGINT instead of dying where it lands, for the body; the previous handlers come back after."""
    STOP.signum = None

    def record(signum: int, _frame: object) -> None:
        STOP.signum = STOP.signum or signum

    previous = {sig: signal.signal(sig, record) for sig in STOP_SIGNALS}
    try:
        yield
    finally:
        for sig, handler in previous.items():
            signal.signal(sig, handler)


def _check_stop() -> None:
    """WipeStoppedError when a stop signal has arrived."""
    if STOP.signum:
        raise WipeStoppedError(STOP.signum)


def _reexec_under_profile(argv: list[str]) -> int | None:
    """Run the same entry point under the reset-bench-eu Bitwarden profile and return its exit status; None when already bound."""
    profiles = (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",")
    if PROFILE in profiles:
        return None
    env = dict(os.environ)
    ci = str(paths.repo_root() / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    return subprocess.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            PROFILE,
            "--",
            sys.executable,
            "-m",
            "rediacc_ci.ops.reset_bench",
            *argv,
        ],
        env=env,
        check=False,
    ).returncode


def confirmation(region: str = bench_preflight.DEFAULT_REGION) -> str:
    """The phrase that confirms a wipe: `wipe bench-<region>`, so no region's wipe is confirmed by another's phrase."""
    return "%s-%s" % (CONFIRMATION, region)


def _names(region: str = bench_preflight.DEFAULT_REGION) -> bench_preflight.BenchNames:
    config = bench_preflight.config_name(region)
    try:
        return bench_preflight.bench_names(region=region)
    except (OSError, ValueError) as exc:
        raise ResetError("cannot read the bench names from %s: %s" % (config, exc)) from None


def _query(auth: cf_auth.Auth, sql: str, region: str = bench_preflight.DEFAULT_REGION) -> dict:
    database_id = _names(region).database_id
    if not database_id:
        raise ResetError(
            "%s's DB binding carries no database_id" % bench_preflight.config_name(region)
        )
    url = "%s/accounts/%s/d1/database/%s/query" % (cf_auth.CF_API_BASE, ACCOUNT_ID, database_id)
    try:
        return cf_auth.curl_json("POST", url, auth.headers, json.dumps({"sql": sql}), flags="-sS")
    except cf_auth.CfAuthError as exc:
        raise ResetError(str(exc)) from None


def _rows(auth: cf_auth.Auth, sql: str, region: str = bench_preflight.DEFAULT_REGION) -> list[dict]:
    """The result rows of one D1 read; ResetError on a failed query or an unexpected shape."""
    answer = _query(auth, sql, region)
    if answer.get("success") is not True:
        raise ResetError("D1 query failed")
    try:
        return list(answer["result"][0]["results"])
    except (KeyError, IndexError, TypeError):
        raise ResetError("D1 query failed: unexpected response shape") from None


REFERENCES = re.compile(r'REFERENCES\s+[`"\[]?([A-Za-z0-9_]+)', re.IGNORECASE)


def drop_order(rows: list[dict]) -> list[str]:
    """Table names ordered so every table is dropped before the tables it references.

    D1 enforces foreign keys, does not honour `PRAGMA foreign_keys = OFF`, and refuses `pragma_foreign_key_list` (`SQLITE_AUTH`), so the references are read from each table's `CREATE` text. Dropping a parent first makes the child's implicit delete fail with `no such table: main.<parent>`. Tables in a reference cycle keep their listed order after the acyclic ones; `defer_foreign_keys` covers them.
    """
    names = [r["name"] for r in rows]
    parents = {
        r["name"]: {
            m for m in REFERENCES.findall(r.get("sql") or "") if m in names and m != r["name"]
        }
        for r in rows
    }
    ordered: list[str] = []
    remaining = list(names)
    while remaining:
        # A table is droppable once nothing still remaining references it.
        free = [n for n in remaining if not any(n in parents[o] for o in remaining if o != n)]
        if not free:
            ordered += remaining
            break
        ordered += free
        remaining = [n for n in remaining if n not in free]
    return ordered


def quote_identifier(name: str) -> str:
    """A SQLite double-quoted identifier."""
    return '"%s"' % name.replace('"', '""')


def _wipe_d1(
    auth: cf_auth.Auth, env: dict[str, str], region: str = bench_preflight.DEFAULT_REGION
) -> None:
    log.step("Querying D1 table list (%s)" % _names(region).database_name)
    listed = _query(auth, TABLE_QUERY, region)
    if listed.get("success") is not True:
        print(json.dumps(listed, indent=2))
        raise ResetError("D1 query failed")
    try:
        tables = drop_order([row for row in listed["result"][0]["results"] if row.get("name")])
    except (KeyError, IndexError, TypeError):
        print(json.dumps(listed, indent=2))
        raise ResetError("D1 query failed: unexpected response shape") from None
    if not tables:
        log.info("No user tables to drop")
    else:
        log.step("Dropping %d tables: %s" % (len(tables), " ".join(tables)))
        sql = "PRAGMA defer_foreign_keys = on;"
        for table in tables:
            sql += " DROP TABLE IF EXISTS %s;" % quote_identifier(table)
        sql += ' DROP TABLE IF EXISTS "__drizzle_migrations";'
        result = _query(auth, sql, region)
        if result.get("success") is not True:
            print(json.dumps(result, indent=2))
            raise ResetError("Drop tables failed")
        log.info("All tables dropped")
    log.step("Re-applying migrations to %s" % _names(region).database_name)
    worker_dir = paths.repo_root() / "workers" / "account"
    _npm_install_if_needed(worker_dir, env)
    _run(
        [
            *wrangler.ARGV,
            "d1",
            "migrations",
            "apply",
            _names(region).database_name,
            "--remote",
            "--config",
            bench_preflight.config_name(region),
        ],
        worker_dir,
        env,
        "wrangler d1 migrations apply",
    )
    log.info("Schema recreated")


def _npm_install_if_needed(worker_dir, env: dict[str, str]) -> None:
    if not (worker_dir / "node_modules").is_dir():
        _run(["npm", "install"], worker_dir, env, "npm install")


def _run(argv: list[str], cwd, env: dict[str, str], what: str, quiet: bool = False) -> None:
    proc = subprocess.run(
        argv,
        cwd=str(cwd),
        env=env,
        check=False,
        stdout=subprocess.DEVNULL if quiet else None,
    )
    if proc.returncode != 0:
        raise ResetError("%s failed (exit %d)" % (what, proc.returncode))


XML_KEY = re.compile(r"<Key>([^<]*)</Key>")
XML_NEXT_TOKEN = re.compile(r"<NextContinuationToken>([^<]*)</NextContinuationToken>")


WIPE_KEY_ID_ENV = "BENCH_WIPE_R2_ACCESS_KEY_ID"
WIPE_KEY_VALUE_ENV = "BENCH_WIPE_R2_SECRET_ACCESS_KEY"


class R2Credentials:
    """The R2 S3-API credentials, read by name from the environment (the reset-bench-eu Bitwarden profile binds them)."""

    def __init__(self, region: str = bench_preflight.DEFAULT_REGION) -> None:
        self.config = bench_preflight.config_name(region)
        self.endpoint = (os.environ.get("CLOUDFLARE_R2_ENDPOINT") or "").rstrip("/")
        # The wipe-only pair (rotation slug `cf-r2-bench-wipe`): the shared CLOUDFLARE_R2_* pair is scoped to releases and configs-bench and answers AccessDenied on the audit buckets.
        self.key_id = os.environ.get(WIPE_KEY_ID_ENV) or ""
        self.secret = os.environ.get(WIPE_KEY_VALUE_ENV) or ""
        # The bucket and its jurisdiction are the CONFIG_BUCKET binding's; a jurisdictional bucket is only reachable through the `.<jurisdiction>.` host.
        try:
            names = bench_preflight.bench_names(region=region)
            self.bucket, self.jurisdiction = names.config_bucket, names.config_jurisdiction
            self.audit_bucket, self.audit_jurisdiction = (
                names.audit_bucket,
                names.audit_jurisdiction,
            )
        except (OSError, ValueError):
            self.bucket, self.jurisdiction = "", ""
            self.audit_bucket, self.audit_jurisdiction = "", ""

    def audit(self) -> R2Credentials:
        """The same credentials aimed at the AUDIT_BUCKET binding's bucket (console audit objects, PLAN-console-audit-r2 AU3)."""
        other = copy.copy(self)
        other.bucket, other.jurisdiction = self.audit_bucket, self.audit_jurisdiction
        return other

    def host(self) -> str:
        """The S3 endpoint for the bound bucket, through `apply_jurisdiction` like every other R2 endpoint."""
        return set_account_worker_secrets.apply_jurisdiction(self.endpoint, self.jurisdiction)

    def missing(self) -> list[str]:
        names = {
            "CONFIG_BUCKET in %s" % self.config: self.bucket,
            "CLOUDFLARE_R2_ENDPOINT": self.endpoint,
            WIPE_KEY_ID_ENV: self.key_id,
            WIPE_KEY_VALUE_ENV: self.secret,
        }
        return [n for n, v in names.items() if not v]


def _s3(
    creds: R2Credentials,
    method: str,
    path: str,
    body: str | None = None,
    headers: tuple[str, ...] = (),
) -> tuple[int, str]:
    """One SigV4-signed request to the R2 S3 endpoint; the credentials travel on curl's stdin, never argv, and a BODY through a private temporary file (stdin already carries the credentials). Returns (HTTP status, answer)."""
    config = 'user = "%s:%s"\n' % (creds.key_id, creds.secret)
    argv = ["curl", "-sS", "-X", method, "--aws-sigv4", "aws:amz:auto:s3", "-K", "-"]
    for header in headers:
        argv += ["-H", header]
    with tempfile.TemporaryDirectory(prefix="reset-bench-s3-") as tmp:
        if body is not None:
            payload = os.path.join(tmp, "body.xml")
            with open(payload, "w", encoding="utf-8") as fh:
                fh.write(body)
            argv += ["--data-binary", "@" + payload]
        argv += ["-w", "\n%{http_code}", "%s/%s" % (creds.host(), path)]
        proc = subprocess.run(argv, input=config, capture_output=True, text=True, check=False)
    if proc.returncode != 0:
        raise ResetError(
            "R2 request failed (curl exit %d): %s" % (proc.returncode, proc.stderr.strip()[:300])
        )
    answer, _, status = proc.stdout.rpartition("\n")
    try:
        return int(status or 0), answer
    except ValueError:
        raise ResetError("R2 request answered no HTTP status: %r" % proc.stdout[-200:]) from None


def list_bucket_keys(creds: R2Credentials) -> list[str]:
    """Every object key in the bench bucket (ListObjectsV2, following continuation tokens); a failed page raises."""
    keys: list[str] = []
    token = ""
    while True:
        query = "list-type=2&max-keys=1000"
        if token:
            query += "&continuation-token=%s" % urllib.parse.quote(token, safe="")
        status, body = _s3(creds, "GET", "%s?%s" % (creds.bucket, query))
        if status != 200:
            raise ResetError(
                "listing %s failed: HTTP %d %s" % (creds.bucket, status, body.strip()[:200])
            )
        if "<ListBucketResult" not in body:
            raise ResetError(
                "listing %s failed: the answer was not a ListBucketResult" % creds.bucket
            )
        # The answer is machine-generated and flat; a regex read avoids an XML parser on a network answer.
        keys += [html.unescape(k) for k in XML_KEY.findall(body)]
        truncated = "true" if "<IsTruncated>true</IsTruncated>" in body else "false"
        found = XML_NEXT_TOKEN.search(body)
        token = html.unescape(found.group(1)) if found else ""
        if truncated != "true" or not token:
            return keys


# S3 DeleteObjects takes at most 1000 keys per request.
BATCH = 1000
XML_DELETE_ERROR = re.compile(r"<Error>(.*?)</Error>", re.DOTALL)
XML_CODE = re.compile(r"<Code>([^<]*)</Code>")


def delete_body(keys: list[str]) -> str:
    """The DeleteObjects request for KEYS, quiet (only failures are answered), every key escaped as XML text."""
    return (
        '<?xml version="1.0" encoding="UTF-8"?><Delete><Quiet>true</Quiet>'
        + "".join("<Object><Key>%s</Key></Object>" % xml_escape(k) for k in keys)
        + "</Delete>"
    )


def _delete_batch(creds: R2Credentials, keys: list[str]) -> list[tuple[str, str]]:
    """Delete KEYS with one DeleteObjects request; `(key, code)` for every key the answer reports as not deleted. ResetError on a non-200 answer or one that is no DeleteResult."""
    body = delete_body(keys)
    md5 = base64.b64encode(hashlib.md5(body.encode("utf-8"), usedforsecurity=False).digest())
    status, answer = _s3(
        creds,
        "POST",
        "%s?delete" % creds.bucket,
        body=body,
        headers=("Content-Type: application/xml", "Content-MD5: %s" % md5.decode("ascii")),
    )
    if status != 200:
        raise ResetError(
            "deleting a batch of %d objects from %s failed: HTTP %d %s"
            % (len(keys), creds.bucket, status, answer.strip()[:200])
        )
    if "<DeleteResult" not in answer:
        raise ResetError(
            "deleting a batch of %d objects from %s failed: the answer was not a DeleteResult"
            % (len(keys), creds.bucket)
        )
    failed = []
    for block in XML_DELETE_ERROR.findall(answer):
        key = XML_KEY.search(block)
        code = XML_CODE.search(block)
        failed.append((html.unescape(key.group(1)) if key else "?", code.group(1) if code else "?"))
    return failed


def _wipe_r2(creds: R2Credentials, progress=None) -> None:
    """Empty the bucket in batches. PROGRESS(bucket, deleted, total) is called after the listing and after every batch; a stop or a failure prints the PARTIAL line before it propagates."""
    log.step("Listing objects in %s (S3 API)" % creds.bucket)
    _check_stop()
    keys = list_bucket_keys(creds)
    if progress:
        progress(creds.bucket, 0, len(keys))
    if not keys:
        log.info("Bucket is already empty")
        return
    log.step(
        "Deleting %d objects from %s in batches of up to %d" % (len(keys), creds.bucket, BATCH)
    )
    deleted = 0
    batch: list[str] = []
    try:
        for start in range(0, len(keys), BATCH):
            _check_stop()
            batch = keys[start : start + BATCH]
            failed = _delete_batch(creds, batch)
            deleted += len(batch) - len(failed)
            batch = []
            if progress:
                progress(creds.bucket, deleted, len(keys))
            if failed:
                key, code = failed[0]
                raise ResetError(
                    "deleting %s failed: %s (%d key(s) of that batch not deleted); %d of %d objects deleted"
                    % (key, code, len(failed), deleted, len(keys))
                )
    except ResetError as exc:
        signum = STOP.signum
        if signum and not isinstance(exc, WipeStoppedError):
            # The signal also reached the child in flight (a terminal's Ctrl-C goes to the whole group).
            why = "stopped by %s while a batch of %d was in flight, which may be partly deleted" % (
                signal.Signals(signum).name,
                len(batch),
            )
            exc = WipeStoppedError(signum)
        else:
            if "objects deleted" not in str(exc):
                exc = ResetError("%s; %d of %d objects deleted" % (exc, deleted, len(keys)))
            why = str(exc)
        sys.stderr.write(
            "PARTIAL %d of %d deleted from %s (%s)\n" % (deleted, len(keys), creds.bucket, why)
        )
        sys.stderr.flush()
        raise exc from None
    log.info("Objects deleted")


def _audit_after_wipe(auth: cf_auth.Auth, r2: R2Credentials, region: str) -> int:
    """`config_blob_audit` over the region's D1 and config bucket, its lines on stderr; the exit code it would give. The bucket is listed only when a row names an object, so a `--d1-only` run without the R2 pair is still judged."""
    log.step(
        "config_blob_audit: every config row of %s against %s"
        % (_names(region).database_name, r2.bucket)
    )
    lister = None if r2.missing() else (lambda: list_bucket_keys(r2))
    lines: list[str] = []
    try:
        report = config_blob_audit.audit(
            lambda sql: _rows(auth, sql, region),
            lister,
            "bench %s after the wipe" % region,
            with_stores=False,
            out=lines.append,
            list_when=bool,
        )
    except (config_blob_audit.AuditError, ResetError) as exc:
        log.error("config_blob_audit: UNCHECKED: %s" % exc)
        return config_blob_audit.EXIT_UNCHECKED
    finally:
        for line in lines:
            sys.stderr.write("config_blob_audit: %s\n" % line)
    return report.rc


def _target_refusal(region: str) -> str | None:
    """Why REGION's wipe target is not a bench (`bench_production.target_refusal` over the database and the buckets the wipe empties, against every production region's config), or None. An unreadable bench config or regions.json refuses."""
    try:
        bench = _names(region)
        rows = json.loads((paths.repo_root() / "regions.json").read_text(encoding="utf-8"))
        regions = [str(r["id"]) for r in rows["regions"]]
    except (ResetError, OSError, ValueError, KeyError, TypeError) as exc:
        return "the wipe target check cannot run (%s); reset_bench fails closed" % exc
    return bench_production.target_refusal(
        [
            ("database_name", bench.database_name),
            ("database_id", bench.database_id),
            ("config bucket", bench.config_bucket),
            ("audit bucket", bench.audit_bucket),
        ],
        regions,
    )


def _now() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _wipe(
    auth: cf_auth.Auth,
    env: dict[str, str],
    region: str,
    bench: bench_preflight.BenchNames,
    r2: R2Credentials,
    do_d1: bool,
    do_r2: bool,
) -> int:
    """The destructive part, under the partial-wipe marker and the stop handlers: the D1, then each bucket, then the audit. 0 when everything passed and the marker is removed; otherwise the marker stays, naming what was done."""
    buckets: dict[str, dict[str, int]] = {}
    marker: dict[str, object] = {
        "region": region,
        "started_at": _now(),
        "pid": os.getpid(),
        "database": bench.database_name,
        "d1": do_d1,
        "r2": do_r2,
        "phase": "d1" if do_d1 else "r2",
        "state": "running",
        "buckets": buckets,
    }

    def save(**changes: object) -> None:
        marker.update(changes, updated_at=_now())
        config_blob_audit.write_marker(region, marker)

    def progress(bucket: str, deleted: int, total: int) -> None:
        buckets[bucket] = {"deleted": deleted, "of": total}
        # The marker already exists from the first save, which is what refuses a deploy; a count that cannot be written (a full disk) must not stop a wipe half way.
        try:
            save()
        except OSError as exc:
            log.warn("could not update %s: %s" % (config_blob_audit.marker_path(region), exc))

    with _stop_on_signals():
        try:
            save()
            log.info(
                "Wrote %s; it stays until the wipe and the audit finish"
                % config_blob_audit.marker_path(region)
            )
            if do_d1:
                _wipe_d1(auth, env, region)
                _check_stop()
            if do_r2:
                save(phase="r2")
                _wipe_r2(r2, progress)
                if r2.audit_bucket:
                    _wipe_r2(r2.audit(), progress)
                else:
                    # The skip is by design (a config without the binding has no audit bucket), but "bench has been reset" must not read as if one was emptied.
                    log.warn(
                        "the %s bench config binds no AUDIT_BUCKET, so no audit bucket was wiped"
                        % region
                    )
            save(phase="audit")
            _check_stop()
            rc = _audit_after_wipe(auth, r2, region)
            # A stop that arrived during the audit is a stop too: the run does not call the bench reset.
            _check_stop()
        except ResetError as exc:
            signum = exc.signum if isinstance(exc, WipeStoppedError) else STOP.signum
            if signum and marker["phase"] == "d1":
                sys.stderr.write(
                    "PARTIAL 0 objects deleted: the D1 wipe of %s was stopped by %s before the R2 "
                    "wipe began\n" % (bench.database_name, signal.Signals(signum).name)
                )
            reason = "stopped by %s" % signal.Signals(signum).name if signum else str(exc)
            save(state="stopped" if signum else "failed", reason=reason)
            if not signum:
                log.error(str(exc))
            log.error(
                "the wipe of bench %s did not finish (%s); %s records it. %s"
                % (
                    region,
                    reason,
                    config_blob_audit.marker_path(region),
                    "Finish it with this command again, or check the bench with `%s`."
                    % config_blob_audit.audit_command(region),
                )
            )
            return 128 + signum if signum else 1
    if rc != 0:
        save(state="audit-failed", reason="config_blob_audit exit %d" % rc)
        log.error(
            "the wipe finished but config_blob_audit exited %d: a row still names an object the "
            "bucket no longer holds, or the check could not run; %s is kept"
            % (rc, config_blob_audit.marker_path(region))
        )
        return 1
    config_blob_audit.clear_marker(region)
    log.info("Removed %s: the wipe and the audit finished" % config_blob_audit.marker_path(region))
    return 0


def main(argv: list[str]) -> int:
    # The stack holds the bench region lock `_main` takes, until the run returns.
    with contextlib.ExitStack() as stack:
        return _main(argv, stack)


def _main(argv: list[str], stack: contextlib.ExitStack) -> int:
    original = list(argv)
    try:
        region, argv = bench_preflight.take_region(argv)
        bench_preflight.bench_object(region)
    except (ValueError, OSError) as exc:
        log.error("%s (reset_bench takes one region, never `all`)" % exc)
        return 2
    assume_yes = False
    do_d1 = True
    do_r2 = True
    for arg in argv:
        if arg in ("--yes", "-y"):
            assume_yes = True
        elif arg == "--d1-only":
            do_r2 = False
        elif arg == "--r2-only":
            do_d1 = False
        elif arg in ("-h", "--help"):
            sys.stdout.write(HELP)
            return 0
        else:
            log.error("Unknown argument: %s" % arg)
            log.error("Run with --help for usage.")
            return 2

    # The production guard runs before the profile re-exec and before any credential is read; there is no override flag.
    try:
        protected = bench_production.load()
        refusal = bench_production.reset_refusal(protected, region)
    except bench_production.ProductionRefusalError as exc:
        refusal = str(exc)
    if refusal:
        log.error(refusal)
        return bench_production.REFUSAL_EXIT
    refusal = _target_refusal(region)
    if refusal:
        log.error(refusal)
        return bench_production.REFUSAL_EXIT

    for cmd in ("curl", "npx"):
        if shutil.which(cmd) is None:
            log.error("Required command '%s' is not available" % cmd)
            return 1
    rebound = _reexec_under_profile(original)
    if rebound is not None:
        return rebound
    # The region's bench lock before any credential, so a wipe never lands under a deploy or a proof (PLAN-push-decoupling.md D1.6).
    try:
        stack.enter_context(resource_lock.bench_held(region, "reset_bench"))
    except resource_lock.ResourceBusyError as exc:
        log.error("reset_bench: %s" % exc)
        return 1

    try:
        bench = _names(region)
    except ResetError as exc:
        log.error(str(exc))
        return 1
    r2 = R2Credentials(region)
    if do_r2 and r2.missing():
        log.error(
            "the R2 wipe needs %s in the environment; nothing was wiped. "
            "The wipe-only pair is minted with `./run.sh rotation rotate cf-r2-bench-wipe`."
            % ", ".join(r2.missing())
        )
        return 1
    try:
        auth = cf_auth.resolve(ACCOUNT_ID)
    except cf_auth.CfAuthError as exc:
        log.error(str(exc))
        return 1
    try:
        env = cf_auth.wrangler_env(auth, ACCOUNT_ID, scrub_global_key=True)
        cf_auth.await_propagation(auth)
        try:
            held = bench_production.d1_refusal(lambda sql: _rows(auth, sql, region), protected)
        except (ResetError, bench_production.ProductionRefusalError) as exc:
            held = "the bench production D1 check could not run: %s" % exc
        if held:
            log.error(held)
            return bench_production.REFUSAL_EXIT
        if not assume_yes:
            print()
            log.warn("About to wipe the bench environment (region %s):" % region)
            if do_d1:
                print("  D1: drop all rows from %s, then re-apply migrations" % bench.database_name)
            if do_r2:
                print(
                    "  R2: delete all objects from %s"
                    % " and ".join(filter(None, (r2.bucket, r2.audit_bucket)))
                )
            print()
            # `read -rp` semantics: the prompt goes to stderr, and only when stdin is a terminal.
            if sys.stdin.isatty():
                sys.stderr.write("Type '%s' to continue: " % confirmation(region))
                sys.stderr.flush()
            try:
                confirm = input()
            except EOFError:
                confirm = ""
            if confirm != confirmation(region):
                log.error("Aborted.")
                return 1
        rc = _wipe(auth, env, region, bench, r2, do_d1, do_r2)
        if rc != 0:
            return rc
        print()
        log.info("bench has been reset")
        print(
            "  Worker code is unchanged. To redeploy fresh code: "
            "PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench%s "
            "(it also seeds the ROOT_EMAIL user the reset removed)" % (" --region " + region)
        )
        return 0
    except cf_auth.CfAuthError as exc:
        log.error(str(exc))
        return 1
    finally:
        cf_auth.self_destruct(auth)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
