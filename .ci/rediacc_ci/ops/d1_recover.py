"""Recover rows lost from a production D1 database out of a plaintext export (agent/plans/PLAN-d1-recovery-readiness.md, box DR3).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.d1_recover fetch    --region eu [--key <object> --out <dir>]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.d1_recover stage    --region eu --export <file> [--execute]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.d1_recover diff     --scratch <name> --table T [--production <db>] [--out <dir>]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.d1_recover apply    --plan <file> --plan-sha256 <hex> [--confirm-production]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.d1_recover teardown --scratch <name> [--execute]

THE VERBS. `fetch` lists the sealed exports in the region's private bucket, and with `--key` downloads one, still sealed, into `--out`. `stage` imports an export into a scratch database `recover-<region>-<stamp>` (the same jurisdiction as the region), empties the token and session tables, and registers a two-hour TTL with the inventory registry. `diff` lists the primary keys that the scratch copy holds and production lacks, and writes a plan file (table, primary-key columns, keys, the export's sha256, both database names) whose own sha256 it prints. `apply` checks that sha256, refuses rows of a purged org or user, takes a D1 bookmark, writes `rollback.sql`, runs plain INSERTs (never OR REPLACE), re-reads every row and runs `PRAGMA foreign_key_check`. `teardown` deletes the scratch database.

DRY RUN BY DEFAULT. `stage` and `teardown` change nothing without `--execute`, `apply` changes nothing without `--confirm-production`, and `diff` only reads and writes the plan file.

PURGED MEANS. An org is purged when production holds its row with `purged_at` set (the purge leaves that tombstone, `account-lifecycle/purge-plan.ts`). A user is purged when production no longer holds the user row of a `user_id` the recovered row names. A row of either is refused, and one refusal stops the whole apply with nothing written.

OUTPUT. Counts, table names and primary-key prefixes of 8 characters only. A row value reaches neither stdout nor stderr: wrangler's own output is captured and dropped, and a failure reports the step and its exit code.

THE OPENER SEAM. `EXPORT_OPENER` turns what `--export` names into a plaintext file. The default accepts a plaintext path; DR2 replaces it with the reader of sealed `.rdx` files, and nothing else here changes.

THE BACKEND SEAM. `Backend` is the whole of the database access: `WranglerBackend` drives `wrangler d1` through `deploy.clone_d1` and the inventory registry, `SqliteBackend` serves the tests from local files.

CREDENTIALS. `fetch` reads the key pair of the token that can only read the export buckets, which the profile `d1-recover` alone binds. The wrangler backend reads `CLOUDFLARE_API_TOKEN` from the environment, like `deploy.clone_d1`; the bench rehearsal (box DR6) supplies it through `bws_env exec`.
"""

from __future__ import annotations

import argparse
import contextlib
import datetime
import hashlib
import json
import os
import pathlib
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
from typing import TYPE_CHECKING, Any, Protocol

from rediacc_ci.deploy import clone_d1, deploy_record, deploy_signer
from rediacc_ci.housekeeping import cf_inventory
from rediacc_ci.ops import backup_d1

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator, Sequence

SCRATCH_PREFIX = "recover-"
TTL_HOURS = 2
META_TABLE = "_recover_meta"
PLAN_VERSION = 1
PK_PREFIX = 8
CHUNK = 20
OWNER = ".ci/rediacc_ci/ops/d1_recover.py"
# Tables whose rows are credentials of live sessions; a staged copy never holds them.
SENSITIVE_TABLES = (
    "refresh_tokens",
    "config_tokens",
    "reauth_tokens",
    "api_tokens",
    "root_api_tokens",
    "elevated_sessions",
    "backup_sessions",
    "forensics_sessions",
    "two_factor_challenges",
)
ORG_COLUMNS = ("org_id",)
USER_COLUMNS = ("user_id", "owner_user_id")
IDENT = re.compile(r"\A[A-Za-z_][A-Za-z0-9_]*\Z")
REGION = re.compile(r"\A[a-z][a-z0-9-]*\Z")
EXPORT_KEY = re.compile(r"\A[A-Za-z0-9-]+/[A-Za-z0-9-]+\.rdx\Z")
HEX64 = re.compile(r"\A[0-9a-f]{64}\Z")
CREATE_TABLE = re.compile(
    r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[\"`\[]?([A-Za-z_][A-Za-z0-9_]*)", re.IGNORECASE
)


class RecoverError(Exception):
    """A refusal or failure; the message never carries a row value."""


# ---- output ------------------------------------------------------------------


def say(text: str) -> None:
    print(text)


def warn(text: str) -> None:
    print(text, file=sys.stderr)


def short(pk: Sequence[Any]) -> str:
    return "/".join(str(part)[:PK_PREFIX] for part in pk)


# ---- SQL helpers -------------------------------------------------------------


def fmt(template: str, *values: str) -> str:
    """A statement from a template and values that `ident`, `q` or `literal` already vetted."""
    return template % values


def ident(name: str) -> str:
    if not IDENT.fullmatch(name):
        raise RecoverError("not a plain SQL identifier: %r" % name[:40])
    return name


def q(name: str) -> str:
    return '"%s"' % ident(name)


def literal(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return repr(value)
    if isinstance(value, (bytes, bytearray)):
        return "X'%s'" % bytes(value).hex()
    if isinstance(value, list) and all(isinstance(b, int) for b in value):
        return "X'%s'" % bytes(value).hex()
    return "'%s'" % str(value).replace("'", "''")


def where_pk(columns: Sequence[str], pk: Sequence[Any]) -> str:
    return " AND ".join("%s = %s" % (q(c), literal(v)) for c, v in zip(columns, pk, strict=True))


# ---- backends ----------------------------------------------------------------


class Backend(Protocol):
    def create_database(self, name: str, region: str) -> None: ...
    def import_dump(self, name: str, dump: pathlib.Path, drop_tables: Sequence[str]) -> None: ...
    def delete_database(self, name: str) -> None: ...
    def query(self, db: str, sql: str) -> list[dict[str, Any]]: ...
    def script(self, db: str, sql: str) -> None: ...
    def bookmark(self, db: str) -> str: ...
    def production_db(self, region: str) -> str: ...


def _split(sql: str) -> list[str]:
    """Statements of a script this module generated, split where SQLite says a statement is complete."""
    out: list[str] = []
    current = ""
    for line in sql.splitlines(keepends=True):
        current += line
        if sqlite3.complete_statement(current):
            out.append(current.strip())
            current = ""
    if current.strip():
        out.append(current.strip())
    return out


class SqliteBackend:
    """One SQLite file per database name under `root`; the stand-in the tests drive."""

    def __init__(self, root: pathlib.Path) -> None:
        self.root = pathlib.Path(root)

    def path(self, name: str) -> pathlib.Path:
        return self.root / ("%s.sqlite" % name)

    @contextlib.contextmanager
    def _con(self, name: str) -> Iterator[sqlite3.Connection]:
        con = sqlite3.connect(self.path(name))
        con.row_factory = sqlite3.Row
        try:
            yield con
        finally:
            con.close()

    def create_database(self, name: str, region: str) -> None:
        del region
        self.path(name).touch()

    def import_dump(self, name: str, dump: pathlib.Path, drop_tables: Sequence[str]) -> None:
        with self._con(name) as con:
            con.executescript(dump.read_text(encoding="utf-8"))
            for table in drop_tables:
                con.execute(fmt("DELETE FROM %s", q(table)))
            con.commit()

    def delete_database(self, name: str) -> None:
        self.path(name).unlink()

    def query(self, db: str, sql: str) -> list[dict[str, Any]]:
        with self._con(db) as con:
            return [dict(row) for row in con.execute(sql).fetchall()]

    def script(self, db: str, sql: str) -> None:
        with self._con(db) as con:
            con.isolation_level = None
            con.execute("BEGIN")
            try:
                for statement in _split(sql):
                    con.execute(statement)
            except sqlite3.Error:
                con.execute("ROLLBACK")
                raise RecoverError("the statements failed and were rolled back") from None
            con.execute("COMMIT")

    def bookmark(self, db: str) -> str:
        return "local-%s" % db

    def production_db(self, region: str) -> str:
        del region
        return "prod"


class WranglerBackend:
    """`wrangler d1` through the clone_d1 argv builders; every child's output is captured and dropped."""

    def __init__(self) -> None:
        self.clone = clone_d1

    def _run(self, argv: list[str], what: str) -> str:
        proc = subprocess.run(
            argv,
            cwd=self.clone.wrangler_cwd(),
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode:
            raise RecoverError("%s failed (exit %d)" % (what, proc.returncode))
        return proc.stdout

    def create_database(self, name: str, region: str) -> None:

        extra = ("--jurisdiction", "eu") if region.startswith("eu") else ()
        claim = cf_inventory.Claim(
            owner=OWNER,
            purpose="scratch copy of an export for row recovery in %s" % region,
            ttl_hours=TTL_HOURS,
            cls="preview",
        )
        cf_inventory.create(
            "d1",
            name,
            claim,
            run=lambda argv: self._run(argv, "scratch database creation"),
            extra=extra,
        )

    def import_dump(self, name: str, dump: pathlib.Path, drop_tables: Sequence[str]) -> None:
        tmp = tempfile.mkdtemp(prefix="d1-recover-")
        try:
            shutil.copyfile(dump, os.path.join(tmp, "export.sql"))
            try:
                self.clone.build_import_sql(tmp, list(drop_tables))
            except self.clone.BashExitError as exc:
                raise RecoverError("preparing the import failed (exit %d)" % exc.code) from None
            self._run(
                self.clone.execute_file_argv(name, [], os.path.join(tmp, "import.sql")),
                "scratch import",
            )
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def delete_database(self, name: str) -> None:

        self._run(
            [*self.clone.wrangler.ARGV, "d1", "delete", name, "--skip-confirmation"],
            "scratch database deletion",
        )
        with contextlib.suppress(cf_inventory.InventoryError):
            cf_inventory.forget("d1", name)

    def query(self, db: str, sql: str) -> list[dict[str, Any]]:
        out = self._run(self.clone.query_argv(db, [], sql), "query on %s" % db)
        try:
            return list(json.loads(out)[0]["results"])
        except (ValueError, LookupError, TypeError):
            raise RecoverError("the query on %s returned no result set" % db) from None

    def script(self, db: str, sql: str) -> None:
        tmp = tempfile.mkdtemp(prefix="d1-recover-")
        try:
            path = os.path.join(tmp, "apply.sql")
            fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w", encoding="utf-8") as handle:
                handle.write(sql)
            self._run(self.clone.execute_file_argv(db, [], path), "script on %s" % db)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def bookmark(self, db: str) -> str:

        out = self._run(
            [*self.clone.wrangler.ARGV, "d1", "time-travel", "info", db, "--json"],
            "time-travel info on %s" % db,
        )
        found = deploy_record.parse_bookmark(out)
        if not found:
            raise RecoverError("no D1 bookmark for %s; nothing is written" % db)
        return found

    def production_db(self, region: str) -> str:

        config = (
            self.clone.common.repo_root()
            / "workers"
            / "account"
            / ("wrangler.%s.toml" % region.split("-", maxsplit=1)[0])
        )
        name, _id, _hosts = deploy_signer.shared_binding(
            config.read_text(encoding="utf-8"), config.name
        )
        return name


# ---- the opener seam ---------------------------------------------------------


def open_plain_export(source: str, workdir: pathlib.Path) -> pathlib.Path:
    """The plaintext SQL file for `--export`; DR2 replaces this with the sealed-file reader."""
    del workdir
    path = pathlib.Path(source)
    if path.suffix == ".rdx":
        raise RecoverError(
            "sealed .rdx exports are opened by the DR2 reader, which is not wired yet"
        )
    if not path.is_file():
        raise RecoverError("the export file does not exist")
    return path


EXPORT_OPENER: Callable[[str, pathlib.Path], pathlib.Path] = open_plain_export


# ---- helpers over a backend --------------------------------------------------


def _sha256_file(path: pathlib.Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def _utc_stamp() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y%m%dT%H%M%SZ")


def pk_columns(backend: Backend, db: str, table: str) -> list[str]:
    rows = backend.query(
        db,
        fmt("SELECT name FROM pragma_table_info('%s') WHERE pk > 0 ORDER BY pk", ident(table)),
    )
    cols = [str(r["name"]) for r in rows]
    if not cols:
        raise RecoverError("table %s has no primary key in %s; it cannot be diffed" % (table, db))
    return cols


def _pks(backend: Backend, db: str, table: str, cols: Sequence[str]) -> set[tuple[Any, ...]]:
    sql = fmt("SELECT %s FROM %s", ", ".join(q(c) for c in cols), q(table))
    return {tuple(row[c] for c in cols) for row in backend.query(db, sql)}


def _fetch_rows(
    backend: Backend, db: str, table: str, cols: Sequence[str], pks: Sequence[Sequence[Any]]
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for start in range(0, len(pks), CHUNK):
        clause = " OR ".join("(%s)" % where_pk(cols, pk) for pk in pks[start : start + CHUNK])
        rows.extend(backend.query(db, fmt("SELECT * FROM %s WHERE %s", q(table), clause)))
    return rows


def _has_table(backend: Backend, db: str, table: str) -> bool:
    found = backend.query(
        db, fmt("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '%s'", ident(table))
    )
    return bool(found)


# ---- verbs -------------------------------------------------------------------


def cmd_fetch(args: argparse.Namespace, transport: backup_d1.Transport | None = None) -> int:
    pair = (
        os.environ.get("CLOUDFLARE_JOB_D1_EXPORT_READ_ACCESS_KEY_ID", ""),
        os.environ.get("CLOUDFLARE_JOB_D1_EXPORT_READ_SECRET_ACCESS_KEY", ""),
    )
    if not all(pair):
        raise RecoverError("the read key pair is not set; run under the profile d1-recover")
    send = transport or backup_d1._send
    try:
        bucket, _ = backup_d1.export_bucket(args.region)
        if not args.key:
            answer = backup_d1.s3_request(
                "GET", bucket, "?list-type=2", pair, transport=send
            ).decode()
            keys = re.findall(r"<Key>([^<]+)</Key>", answer)
            for key in keys:
                say(key)
            more = "<IsTruncated>true</IsTruncated>" in answer
            say("fetch: %s: %d export(s)%s" % (bucket, len(keys), ", and more" if more else ""))
            return 0
        if not EXPORT_KEY.fullmatch(args.key):
            raise RecoverError("--key is not the name of a sealed export")
        body = backup_d1.s3_request("GET", bucket, args.key, pair, transport=send)
    except backup_d1.ExportError as exc:
        raise RecoverError(str(exc)) from None
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    path = out / args.key.rsplit("/", maxsplit=1)[1]
    with os.fdopen(os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as handle:
        handle.write(body)
    say("fetch: %s, sha256 %s" % (path, hashlib.sha256(body).hexdigest()))
    return 0


def cmd_stage(args: argparse.Namespace, backend: Backend, now: Callable[[], str]) -> int:
    if not REGION.fullmatch(args.region):
        raise RecoverError("--region is not a region name")
    name = "%s%s-%s" % (SCRATCH_PREFIX, args.region, now())
    work = pathlib.Path(tempfile.mkdtemp(prefix="d1-recover-open-"))
    try:
        os.chmod(work, 0o700)
        dump = EXPORT_OPENER(args.export, work)
        digest = _sha256_file(dump)
        tables = set(CREATE_TABLE.findall(dump.read_text(encoding="utf-8", errors="replace")))
        drop = [t for t in SENSITIVE_TABLES if t in tables]
        say(
            "stage: scratch %s, export sha256 %s, %d table(s), %d credential table(s) emptied"
            % (name, digest, len(tables), len(drop))
        )
        if not args.execute:
            say("dry run: nothing created; add --execute to create the scratch database and import")
            return 0
        backend.create_database(name, args.region)
        say("stage: created %s with a %d-hour TTL registration" % (name, TTL_HOURS))
        backend.import_dump(name, dump, drop)
        backend.script(
            name,
            fmt(
                "CREATE TABLE IF NOT EXISTS %s (k TEXT PRIMARY KEY, v TEXT);\n"
                "INSERT OR REPLACE INTO %s VALUES ('source_export_sha256', %s);\n",
                META_TABLE,
                META_TABLE,
                literal(digest),
            ),
        )
        say("stage: imported; scratch database is %s" % name)
        return 0
    finally:
        shutil.rmtree(work, ignore_errors=True)


def cmd_diff(args: argparse.Namespace, backend: Backend) -> int:
    scratch = args.scratch
    if not scratch.startswith(SCRATCH_PREFIX):
        raise RecoverError("--scratch must name a %s* database" % SCRATCH_PREFIX)
    table = ident(args.table)
    region = scratch[len(SCRATCH_PREFIX) :].rsplit("-", maxsplit=1)[0]
    production = args.production or backend.production_db(region)
    cols = pk_columns(backend, scratch, table)
    have = _pks(backend, scratch, table, cols)
    there = _pks(backend, production, table, cols)
    missing = sorted(have - there, key=lambda t: [str(x) for x in t])
    meta = (
        backend.query(scratch, fmt("SELECT v FROM %s WHERE k = 'source_export_sha256'", META_TABLE))
        if _has_table(backend, scratch, META_TABLE)
        else []
    )
    plan = {
        "version": PLAN_VERSION,
        "table": table,
        "pk_columns": cols,
        "pks": [list(pk) for pk in missing],
        "source_export_sha256": str(meta[0]["v"]) if meta else "",
        "scratch": scratch,
        "production": production,
    }
    out = pathlib.Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    body = json.dumps(plan, indent=2, sort_keys=True).encode("utf-8")
    digest = hashlib.sha256(body).hexdigest()
    path = out / ("plan-%s-%s.json" % (table, digest[:12]))
    path.write_bytes(body)
    say(
        "diff: %s: scratch %d row(s), production %d, missing %d"
        % (table, len(have), len(there), len(missing))
    )
    for pk in missing[:10]:
        say("  missing %s" % short(pk))
    if len(missing) > 10:
        say("  ... and %d more" % (len(missing) - 10))
    say("plan: %s" % path)
    say("plan sha256: %s" % digest)
    return 0


def _purge_refusals(
    backend: Backend, plan: dict[str, Any], rows: list[dict[str, Any]], cols: Sequence[str]
) -> list[str]:
    prod = plan["production"]
    table = plan["table"]
    refused: dict[str, set[str]] = {}

    def mark(reason: str, row: dict[str, Any]) -> None:
        refused.setdefault(reason, set()).add(short([row[c] for c in cols]))

    def ids_in(sql_table: str, values: set[str], extra: str = "") -> set[str]:
        found: set[str] = set()
        listed = sorted(values)
        for start in range(0, len(listed), CHUNK):
            chunk = ", ".join(literal(v) for v in listed[start : start + CHUNK])
            sql = fmt("SELECT id AS v FROM %s WHERE id IN (%s)%s", q(sql_table), chunk, extra)
            found.update(str(r["v"]) for r in backend.query(prod, sql))
        return found

    org_of: dict[int, str] = {}
    for i, row in enumerate(rows):
        if table == "organizations":
            org_of[i] = str(row["id"])
            if row.get("purged_at"):
                mark("org purged", row)
        else:
            for column in ORG_COLUMNS:
                if row.get(column) is not None:
                    org_of[i] = str(row[column])
    if org_of and _has_table(backend, prod, "organizations"):
        purged = ids_in("organizations", set(org_of.values()), " AND purged_at IS NOT NULL")
        for i, org in org_of.items():
            if org in purged:
                mark("org purged in production", rows[i])
    if table != "users" and _has_table(backend, prod, "users"):
        users = {
            (i, str(row[c]))
            for i, row in enumerate(rows)
            for c in USER_COLUMNS
            if row.get(c) is not None
        }
        present = ids_in("users", {u for _i, u in users})
        for i, user in users:
            if user not in present:
                mark("user purged in production", rows[i])
    return [
        "%s: %d row(s) (%s)" % (reason, len(keys), ", ".join(sorted(keys)[:5]))
        for reason, keys in sorted(refused.items())
    ]


def cmd_apply(args: argparse.Namespace, backend: Backend, now: Callable[[], str]) -> int:
    plan_path = pathlib.Path(args.plan)
    body = plan_path.read_bytes()
    digest = hashlib.sha256(body).hexdigest()
    if not HEX64.fullmatch(args.plan_sha256) or digest != args.plan_sha256:
        raise RecoverError(
            "the plan file's sha256 does not match --plan-sha256; nothing is applied"
        )
    plan = json.loads(body)
    if plan.get("version") != PLAN_VERSION:
        raise RecoverError("unknown plan version")
    table, cols = ident(plan["table"]), [ident(c) for c in plan["pk_columns"]]
    scratch, prod = plan["scratch"], plan["production"]
    if not scratch.startswith(SCRATCH_PREFIX) or prod.startswith(SCRATCH_PREFIX):
        raise RecoverError("the plan names a scratch or production database that does not fit")
    pks = plan["pks"]
    rows = _fetch_rows(backend, scratch, table, cols, pks)
    if len(rows) != len(pks):
        raise RecoverError(
            "the scratch copy holds %d of the plan's %d row(s)" % (len(rows), len(pks))
        )
    refusals = _purge_refusals(backend, plan, rows, cols)
    if refusals:
        for line in refusals:
            warn("refused: " + line)
        raise RecoverError("rows of purged orgs or users are not restored; nothing is applied")
    already = _pks(backend, prod, table, cols)
    clash = [pk for pk in pks if tuple(pk) in already]
    if clash:
        raise RecoverError("%d plan row(s) already exist in production; rerun diff" % len(clash))
    say("apply: %s: %d row(s) from %s into %s" % (table, len(rows), scratch, prod))
    if not args.confirm_production:
        say("dry run: nothing written; add --confirm-production to apply")
        return 0
    bookmark = backend.bookmark(prod)
    out_dir = (
        pathlib.Path(args.out_dir)
        if args.out_dir
        else plan_path.parent / ("recover-%s-%s" % (digest[:12], now()))
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    rollback = out_dir / "rollback.sql"
    fd = os.open(rollback, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as handle:
        for pk in pks:
            handle.write(fmt("DELETE FROM %s WHERE %s;\n", q(table), where_pk(cols, pk)))
    say("bookmark: %s" % bookmark)
    say("rollback: %s (a time-travel restore to the bookmark undoes the whole run)" % rollback)
    fk_before = len(backend.query(prod, "PRAGMA foreign_key_check"))
    names = list(rows[0].keys()) if rows else cols
    statements = ["PRAGMA defer_foreign_keys = ON;\n"]
    statements.extend(
        fmt(
            "INSERT INTO %s (%s) VALUES (%s);\n",
            q(table),
            ", ".join(q(c) for c in names),
            ", ".join(literal(row[c]) for c in names),
        )
        for row in rows
    )
    backend.script(prod, "".join(statements))
    back = {tuple(r[c] for c in cols): r for r in _fetch_rows(backend, prod, table, cols, pks)}
    wrong = [row for row in rows if back.get(tuple(row[c] for c in cols)) != row]
    say("verify: %d of %d row(s) read back identical" % (len(rows) - len(wrong), len(rows)))
    fk_after = len(backend.query(prod, "PRAGMA foreign_key_check"))
    say("foreign_key_check: %d violation(s) before, %d after" % (fk_before, fk_after))
    if wrong or fk_after > fk_before:
        warn(
            "apply: read-back or foreign key check failed; run rollback.sql or restore the bookmark"
        )
        return 1
    say("apply: done")
    return 0


def cmd_teardown(args: argparse.Namespace, backend: Backend) -> int:
    if not args.scratch.startswith(SCRATCH_PREFIX):
        raise RecoverError(
            "--scratch must name a %s* database; production is never deleted here" % SCRATCH_PREFIX
        )
    if not args.execute:
        say("teardown: dry run; would delete %s (add --execute)" % args.scratch)
        return 0
    backend.delete_database(args.scratch)
    say("teardown: deleted %s" % args.scratch)
    return 0


# ---- entry -------------------------------------------------------------------


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="d1_recover", description=(__doc__ or "").split("\n", maxsplit=1)[0]
    )
    sub = p.add_subparsers(dest="verb", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--region", required=True)
    f.add_argument("--key")
    f.add_argument("--out", default=".backups/d1-recover")
    s = sub.add_parser("stage")
    s.add_argument("--region", required=True)
    s.add_argument("--export", required=True)
    s.add_argument("--execute", action="store_true")
    d = sub.add_parser("diff")
    d.add_argument("--scratch", required=True)
    d.add_argument("--production")
    d.add_argument("--table", required=True)
    d.add_argument("--out", default=".backups/d1-recover")
    a = sub.add_parser("apply")
    a.add_argument("--plan", required=True)
    a.add_argument("--plan-sha256", required=True)
    a.add_argument("--confirm-production", action="store_true")
    a.add_argument("--out-dir")
    t = sub.add_parser("teardown")
    t.add_argument("--scratch", required=True)
    t.add_argument("--execute", action="store_true")
    return p


def main(
    argv: Sequence[str] | None = None,
    *,
    backend: Backend | None = None,
    now: Callable[[], str] = _utc_stamp,
) -> int:
    try:
        args = build_parser().parse_args(argv)
    except SystemExit as exc:
        return int(exc.code) if isinstance(exc.code, int) else 2
    try:
        if args.verb == "fetch":
            return cmd_fetch(args)
        be = backend or WranglerBackend()
        if args.verb == "stage":
            return cmd_stage(args, be, now)
        if args.verb == "diff":
            return cmd_diff(args, be)
        if args.verb == "apply":
            return cmd_apply(args, be, now)
        return cmd_teardown(args, be)
    except RecoverError as exc:
        warn("d1_recover: %s" % exc)
        return 1
    except (OSError, ValueError, KeyError, sqlite3.Error) as exc:
        warn("d1_recover: %s" % type(exc).__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())
