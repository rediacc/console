#!/usr/bin/env python3
"""One-off cleanup of the unopenable production config stores (operator rulings ASKED:2026-12-03T13:15Z and 13:17Z, PR-TASK 79b7e92e, worklist #acca701e).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.store_cleanup [--target production|bench] [--region <r> ...] [--store <prefix> ...]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.store_cleanup --target production --apply --confirm-production [--region <r> ...]

THE RULINGS. Migration 0095 dropped every password slot and every production entry is envelope v3, so nine stores cannot be opened by any shipped client (agent/d778be9d/unopenable-stores-review.md). Six test orgs are DELETED entirely: us 37ad86dd and 00abae26 (live-console org A and B), asia 52ebf05b and 3d3bc8ca (the same pair), us 20e28b5a (org C) and eu 84422891 (T11 smoke). The operator's three stores (eu c7b1e776, us 9430e860, asia 78dc7483) are RESET to empty: the store row and everything under it goes, the org stays, and the next portal setup creates a fresh store. No D1 Time Travel restore is part of the ruling. The allowlist (`ENTRIES`) is fixed in code; a `--store` outside it exits 2 before any D1 call, and the statement builder refuses an id that did not come from an allowlisted entry.

RESOLUTION. The review records 8-character store prefixes. Each is resolved per region with `substr(id, 1, 8) = <prefix>` and must match exactly one store row (two refuse the run; none is reported `absent` and skipped, which is what a repeat run and the bench rehearsal see). Every write then names the FULL store and org id with `=`, never a prefix or a LIKE.

WHAT IS REMOVED, mirroring the account's own paths. `ConfigService.deleteStore` deletes the `config_stores` row and lets the foreign keys cascade (entries, versions, slots, identities, tokens, machine secrets, member keys, seals, rotations, agent grants and the rest); this script does the same and, defensively, also deletes by `config_store_id` from every table that carries that column. The account has no org erase path beyond `DELETE FROM organizations` (a discarded fresh org), whose cascade misses every org-keyed table that declares no foreign key (subscriptions, refresh tokens, console runs, AI rows, limit requests, ...), so a delete-org entry also deletes by `org_id`, `organization_id` and `customer_org_id` from every table carrying one of those columns, `event_log` excepted: the audit trail is kept, and one `event_log` row per store (`config.store.delete`) and per org (`org.deleted`) is appended, source `ops-store-cleanup`. The column inventory is read from the target database itself (`sqlite_master`, `pragma_table_info`), so the sweep follows the deployed schema rather than this checkout's. User rows are never deleted: an org owner keeps the account (and the dry run counts them as `users kept`).

GUARDS, each refusing the whole run before any bookmark or write: a delete-org entry whose org is a protected org (`PROTECTED_ORGS`, the operator's own), whose owner has the `root` role, which has more than `MAX_MEMBERS` members, is linked to an Enterprise company (`company_orgs`), holds a store other than the allowlisted one, or has a subscription in status active or grace; a reset entry whose org is not the expected one; an entry whose recorded org prefix differs from the resolved one; a target database other than `account-<region>` (production) or the region's bench database from regions.json (bench).

DRY RUN BY DEFAULT: per region, the database, then per entry its action, store and org prefixes, and one line per table and column with the count of rows the write would remove (cascade-only children are counted under `(cascade)`), then a total. Counts and 8-character id prefixes only; no email, name, secret or full id is printed.

THE APPLY (`--apply --confirm-production`, production only; `--target bench` is a dry-run rehearsal against the bench clone and refuses `--apply`). After every region's plan passed its guards, a D1 time-travel bookmark is recorded for EVERY regional database that has work (`wrangler d1 time-travel info`, `deploy_record.d1_bookmark`) and printed with its restore command; a failed bookmark stops the run with nothing written. Then, per region, one `wrangler d1 execute --file` holding `PRAGMA defer_foreign_keys = on` and the exact-id DELETEs and the audit INSERTs, which D1 applies as one batch; every DELETE is exact-id, named by the full ids held from the plan. The counts are re-read afterwards and must all be zero; a residue prints one `LEFT` line per table and exits 1.

NOT COVERED. The config blobs in the region's config bucket under `s/<storeId>/` are not deleted (a D1-only script; `deleteStore` deletes that prefix through the Worker's R2 binding). They are ciphertext under a CEK that no longer exists anywhere.

CREDENTIALS. wrangler needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID; when either is unset the run re-executes itself under `bws_env exec --profile deploy-proxy` (bench: `deploy-proxy-bench-eu`), the profiles `repair_org_customer_ids` and `executor_orgs` use for the same D1 calls. No value is printed.

Exit codes: 0 planned or applied and verified; 1 refused, failed or rows left after the write; 2 bad arguments (an id outside the allowlist included).
"""

from __future__ import annotations

import argparse
import dataclasses
import datetime
import json
import pathlib
import re
import subprocess
import sys
import tempfile
import uuid
from typing import TYPE_CHECKING, Protocol

from rediacc_ci import paths
from rediacc_ci.core import regions
from rediacc_ci.core import wrangler as wrangler_cmd
from rediacc_ci.deploy import console_executor as target_mod
from rediacc_ci.deploy import deploy_record
from rediacc_ci.enterprise import control_db
from rediacc_ci.ops import executor_orgs

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

SELF = "rediacc_ci.ops.store_cleanup"

PRODUCTION = "production"
BENCH = "bench"
TARGETS = (PRODUCTION, BENCH)
REGIONS = tuple(regions.region_ids())

DELETE_ORG = "delete-org"
RESET_STORE = "reset-store"

PREFIX = 8
MAX_MEMBERS = 1
# The operator's own org (the same id in every region): never deleted, only its store reset.
PROTECTED_ORGS = ("35eb74dc",)
EVENT_SOURCE = "ops-store-cleanup"
RULING = "ASKED:2026-12-03T13:15Z,ASKED:2026-12-03T13:17Z"

STORE_COLUMNS = ("config_store_id",)
ORG_COLUMNS = ("org_id", "organization_id", "customer_org_id")
# The audit trail survives the delete; the org's rows in it keep naming the deleted org id.
KEPT_TABLES = ("event_log",)
SAFE_ID = re.compile(r"^[A-Za-z0-9_-]{8,128}\Z")
SAFE_PREFIX = re.compile(r"^[0-9a-f]{8}\Z")
SAFE_NAME = re.compile(r"^[A-Za-z][A-Za-z0-9_]{0,127}\Z")
# D1 refuses a compound SELECT of more than five terms ("too many terms in compound SELECT", measured on account-bench 2026-12-03), so the counts are scalar subqueries, one result column each, at most COLUMN_CHUNK per statement.
COLUMN_CHUNK = 50
# The statements: `?` is bound as a quoted literal by `sql` (control_db.bind), `@T@` and `@C@` take a checked name.
RESOLVE_SQL = "SELECT id, org_id FROM config_stores WHERE substr(id, 1, 8) = ?"
OWNER_SQL = (
    "SELECT u.role AS role FROM organizations o LEFT JOIN users u ON u.id = o.owner_user_id "
    "WHERE o.id = ?"
)
MEMBERS_SQL = "SELECT COUNT(*) AS n FROM org_memberships WHERE org_id = ?"
COMPANY_SQL = "SELECT COUNT(*) AS n FROM company_orgs WHERE org_id = ?"
OTHER_STORES_SQL = "SELECT COUNT(*) AS n FROM config_stores WHERE org_id = ? AND id <> ?"
LIVE_SUBSCRIPTIONS_SQL = (
    "SELECT COUNT(*) AS n FROM subscriptions WHERE (org_id = ? OR organization_id = ?) "
    "AND status IN ('active', 'grace')"
)
# D1 answers SQLITE_AUTH to `pragma_table_info('_cf_KV')`, so its internal tables are filtered
# before the pragma runs.
COLUMNS_SQL = (
    "SELECT m.name AS t, p.name AS c FROM sqlite_master m JOIN pragma_table_info(m.name) p "
    "WHERE m.type = 'table' AND m.name NOT LIKE '\\_cf\\_%' ESCAPE '\\' "
    "AND m.name NOT LIKE 'sqlite\\_%' ESCAPE '\\' AND m.name <> 'd1_migrations' "
    "AND p.name IN (?, ?, ?, ?) ORDER BY 1, 2"
)
COUNT_HEAD = "SELECT "
COUNT_TERM = '(SELECT COUNT(*) FROM "@T@" WHERE "@C@" = ?)'
CASCADE_VERSIONS_SQL = (
    "SELECT COUNT(*) AS n FROM config_versions WHERE config_entry_id IN "
    "(SELECT id FROM config_entries WHERE config_store_id = ?)"
)
CASCADE_TEAM_MEMBERS_SQL = (
    "SELECT COUNT(*) AS n FROM team_memberships WHERE team_id IN "
    "(SELECT id FROM teams WHERE org_id = ?)"
)
USERS_KEPT_SQL = (
    "SELECT COUNT(DISTINCT user_id) AS n FROM org_memberships WHERE org_id IN (@HOLES@)"
)
DEFER_SQL = "PRAGMA defer_foreign_keys = on;"
DELETE_SQL = 'DELETE FROM "@T@" WHERE "@C@" = ?;'
EVENT_SQL = (
    "INSERT INTO event_log (id, type, source, data, timestamp, actor_role, org_id) "
    "VALUES (?, ?, ?, ?, ?, 'root', ?);"
)


@dataclasses.dataclass(frozen=True)
class Entry:
    region: str
    store: str  # 8-character store id prefix from the review
    action: str
    org: str | None  # 8-character org id prefix when the review recorded it
    label: str


ENTRIES: tuple[Entry, ...] = (
    Entry("eu", "c7b1e776", RESET_STORE, "35eb74dc", "operator store"),
    Entry("eu", "84422891", DELETE_ORG, "86e61e8e", "T11 smoke org"),
    Entry("us", "9430e860", RESET_STORE, "35eb74dc", "operator store"),
    Entry("us", "37ad86dd", DELETE_ORG, None, "live-console org A"),
    Entry("us", "00abae26", DELETE_ORG, None, "live-console org B"),
    Entry("us", "20e28b5a", DELETE_ORG, None, "live-console org C"),
    Entry("asia", "78dc7483", RESET_STORE, "35eb74dc", "operator store"),
    Entry("asia", "52ebf05b", DELETE_ORG, None, "live-console org A"),
    Entry("asia", "3d3bc8ca", DELETE_ORG, None, "live-console org B"),
)


class RefusedError(Exception):
    """A run that must stop with exit 1 before (or instead of) the next write."""


class UsageError(Exception):
    """Bad arguments, an id outside the allowlist included: exit 2."""


class D1(Protocol):
    database: str

    def query(self, sql: str) -> list[dict]: ...

    def execute_file(self, sql: str) -> None: ...

    def bookmark(self) -> str: ...

    def restore_command(self, bookmark: str) -> str: ...


@dataclasses.dataclass
class Resolved:
    entry: Entry
    store_id: str
    org_id: str


@dataclasses.dataclass
class RegionPlan:
    region: str
    database: str
    resolved: list[Resolved]
    absent: list[Entry]
    columns: dict[str, list[str]]  # column name -> tables carrying it
    counts: list[tuple[str, str, str, int]]  # (store prefix, table, column, rows)
    users_kept: int

    @property
    def total(self) -> int:
        return sum(n for *_, n in self.counts)


def prefix(value: object) -> str:
    return str(value)[:PREFIX]


def checked_id(value: str) -> str:
    if not SAFE_ID.match(value):
        raise RefusedError("an id is not safe to put in SQL")
    return value


def checked_name(value: str) -> str:
    if not SAFE_NAME.match(value):
        raise RefusedError("a table or column name is not safe to put in SQL")
    return value


def sql(template: str, params: Sequence[object] = (), **names: str) -> str:
    """`template` with each `@NAME@` replaced by a checked table or column name and each `?` bound to its parameter as a quoted literal (`control_db.bind`, single quotes doubled)."""
    for key, value in names.items():
        template = template.replace("@%s@" % key.upper(), checked_name(value))
    try:
        return control_db.bind(template, list(params))
    except control_db.ControlDbError as exc:
        raise RefusedError(str(exc)) from None


def allowlisted(region: str, store_prefix: str) -> Entry | None:
    for entry in ENTRIES:
        if entry.region == region and entry.store == store_prefix:
            return entry
    return None


def select_entries(regions: Sequence[str], stores: Sequence[str]) -> list[Entry]:
    """The allowlisted entries of `regions`, narrowed to `stores` when given; a store prefix the allowlist does not hold (in those regions) is a UsageError."""
    for value in stores:
        if not any(allowlisted(r, value) for r in regions):
            raise UsageError(
                "store %r is not in the fixed allowlist for %s" % (value, ", ".join(regions))
            )
    return [e for e in ENTRIES if e.region in regions and (not stores or e.store in stores)]


def _one_int(rows: list[dict]) -> int:
    return int(next(iter(rows[0].values()))) if rows else 0


def resolve(d1: D1, entry: Entry) -> Resolved | None:
    if not SAFE_PREFIX.match(entry.store):
        raise RefusedError("allowlist entry %s is not an 8-character hex prefix" % entry.store)
    rows = d1.query(sql(RESOLVE_SQL, [entry.store]))
    if not rows:
        return None
    if len(rows) > 1:
        raise RefusedError(
            "%s store prefix %s matches %d stores; refusing an ambiguous id"
            % (entry.region, entry.store, len(rows))
        )
    store_id = checked_id(str(rows[0]["id"]))
    org_id = checked_id(str(rows[0]["org_id"]))
    if prefix(store_id) != entry.store:
        raise RefusedError("%s store %s resolved to another prefix" % (entry.region, entry.store))
    if entry.org is not None and prefix(org_id) != entry.org:
        raise RefusedError(
            "%s store %s belongs to org %s, not the recorded org %s"
            % (entry.region, entry.store, prefix(org_id), entry.org)
        )
    return Resolved(entry, store_id, org_id)


def guard(d1: D1, r: Resolved) -> None:
    """Refuse a delete-org entry whose org must not be deleted, and a reset entry whose org is not the expected one."""
    where = "%s store %s org %s" % (r.entry.region, r.entry.store, prefix(r.org_id))
    if r.entry.action == RESET_STORE:
        if prefix(r.org_id) not in PROTECTED_ORGS:
            raise RefusedError("%s: a reset entry must belong to a protected org" % where)
        return
    if r.entry.action != DELETE_ORG:
        raise RefusedError("%s: unknown action %s" % (where, r.entry.action))
    if prefix(r.org_id) in PROTECTED_ORGS:
        raise RefusedError("%s: the org is protected and is never deleted" % where)
    owner = d1.query(sql(OWNER_SQL, [r.org_id]))
    if not owner:
        raise RefusedError("%s: the store's org row is missing" % where)
    if owner[0].get("role") == "root":
        raise RefusedError("%s: the org owner has the root role" % where)
    members = _one_int(d1.query(sql(MEMBERS_SQL, [r.org_id])))
    if members > MAX_MEMBERS:
        raise RefusedError("%s: %d members, more than %d" % (where, members, MAX_MEMBERS))
    if _one_int(d1.query(sql(COMPANY_SQL, [r.org_id]))):
        raise RefusedError("%s: the org is linked to an Enterprise company" % where)
    if _one_int(d1.query(sql(OTHER_STORES_SQL, [r.org_id, r.store_id]))):
        raise RefusedError("%s: the org holds another config store" % where)
    live = _one_int(d1.query(sql(LIVE_SUBSCRIPTIONS_SQL, [r.org_id, r.org_id])))
    if live:
        raise RefusedError("%s: the org has %d live subscription(s)" % (where, live))


def inventory(d1: D1) -> dict[str, list[str]]:
    """Column name -> the tables of the deployed schema carrying it, for the store and org columns."""
    wanted = [*STORE_COLUMNS, *ORG_COLUMNS]
    found: dict[str, list[str]] = {c: [] for c in wanted}
    for row in d1.query(sql(COLUMNS_SQL, wanted)):
        table, column = str(row["t"]), str(row["c"])
        if (
            SAFE_NAME.match(table)
            and not table.startswith(("sqlite_", "_cf_"))
            and table != "d1_migrations"
            and column in found
        ):
            found[column].append(table)
    return {c: sorted(ts) for c, ts in found.items()}


def targets(r: Resolved, columns: dict[str, list[str]]) -> list[tuple[str, str, str]]:
    """(table, column, full id) for every exact-id DELETE of one entry, the entry's own rows last."""
    out: list[tuple[str, str, str]] = []
    for col in STORE_COLUMNS:
        out += [(t, col, r.store_id) for t in columns.get(col, [])]
    out.append(("config_stores", "id", r.store_id))
    if r.entry.action == DELETE_ORG:
        # The store row went by id above, and `guard` refused an org holding any other store.
        for col in ORG_COLUMNS:
            out += [
                (t, col, r.org_id)
                for t in columns.get(col, [])
                if t not in KEPT_TABLES and t != "config_stores"
            ]
        out.append(("organizations", "id", r.org_id))
    return out


def cascade_counts(r: Resolved) -> list[tuple[str, str]]:
    """(label, SELECT) for children reached only through a foreign key cascade."""
    out = [("config_versions", sql(CASCADE_VERSIONS_SQL, [r.store_id]))]
    if r.entry.action == DELETE_ORG:
        out.append(("team_memberships", sql(CASCADE_TEAM_MEMBERS_SQL, [r.org_id])))
    return out


def count(
    d1: D1, resolved: list[Resolved], columns: dict[str, list[str]]
) -> list[tuple[str, str, str, int]]:
    rows: list[tuple[str, str, str, int]] = []
    for r in resolved:
        planned = targets(r, columns)
        for start in range(0, len(planned), COLUMN_CHUNK):
            chunk = planned[start : start + COLUMN_CHUNK]
            terms = [
                "%s AS n%d" % (sql(COUNT_TERM, [v], t=t, c=c), i)
                for i, (t, c, v) in enumerate(chunk)
            ]
            answer = d1.query(COUNT_HEAD + ", ".join(terms))
            if len(answer) != 1:
                raise RefusedError("a count query answered %d rows, not 1" % len(answer))
            rows.extend(
                (r.entry.store, t, c, int(answer[0]["n%d" % i]))
                for i, (t, c, _v) in enumerate(chunk)
            )
        rows.extend(
            (r.entry.store, label, "(cascade)", _one_int(d1.query(statement)))
            for label, statement in cascade_counts(r)
        )
    return rows


def users_kept(d1: D1, resolved: list[Resolved]) -> int:
    orgs = [r.org_id for r in resolved if r.entry.action == DELETE_ORG]
    if not orgs:
        return 0
    holes = ", ".join("?" for _ in orgs)
    return _one_int(d1.query(sql(USERS_KEPT_SQL.replace("@HOLES@", holes), orgs)))


def plan_region(d1: D1, region: str, entries: Sequence[Entry]) -> RegionPlan:
    resolved: list[Resolved] = []
    absent: list[Entry] = []
    for entry in entries:
        found = resolve(d1, entry)
        if found is None:
            absent.append(entry)
            continue
        guard(d1, found)
        resolved.append(found)
    columns = inventory(d1) if resolved else {}
    return RegionPlan(
        region=region,
        database=d1.database,
        resolved=resolved,
        absent=absent,
        columns=columns,
        counts=count(d1, resolved, columns) if resolved else [],
        users_kept=users_kept(d1, resolved),
    )


def _allowed_ids(plan: RegionPlan) -> set[str]:
    ids: set[str] = set()
    for r in plan.resolved:
        if allowlisted(plan.region, prefix(r.store_id)) is not r.entry:
            raise RefusedError("store %s is not in the fixed allowlist" % prefix(r.store_id))
        ids.add(r.store_id)
        if r.entry.action == DELETE_ORG:
            ids.add(r.org_id)
    return ids


def _uuid() -> str:
    return str(uuid.uuid4())


def write_sql(plan: RegionPlan, now: str, event_id: Callable[[], str] = _uuid) -> str:
    """The region's batch: deferred foreign keys, the exact-id DELETEs, the audit rows."""
    allowed = _allowed_ids(plan)
    lines = [DEFER_SQL]
    events: list[str] = []
    for r in plan.resolved:
        for table, column, value in targets(r, plan.columns):
            if value not in allowed:
                raise RefusedError("an id outside the allowlist reached the statement builder")
            lines.append(sql(DELETE_SQL, [checked_id(value)], t=table, c=column))
        data = json.dumps(
            {"store": prefix(r.store_id), "action": r.entry.action, "ruling": RULING},
            sort_keys=True,
        )
        kinds = ["config.store.delete"] + (["org.deleted"] if r.entry.action == DELETE_ORG else [])
        events.extend(
            sql(EVENT_SQL, [event_id(), kind, EVENT_SOURCE, data, now, r.org_id]) for kind in kinds
        )
    return "\n".join(lines + events) + "\n"


def report(plan: RegionPlan, out: Callable[[str], None]) -> None:
    out("region %s database %s" % (plan.region, plan.database))
    for entry in plan.absent:
        out("  %s store %s (%s): absent, nothing to do" % (entry.action, entry.store, entry.label))
    for r in plan.resolved:
        out(
            "  %s store %s org %s (%s)"
            % (r.entry.action, prefix(r.store_id), prefix(r.org_id), r.entry.label)
        )
        for store, table, column, n in plan.counts:
            if store == r.entry.store and n:
                out("    %-40s %-18s %d" % (table, column, n))
    out("  rows to remove: %d; users kept: %d" % (plan.total, plan.users_kept))


def verify(d1: D1, plan: RegionPlan) -> list[tuple[str, str, str, int]]:
    """The (store prefix, table, column, rows) still matching after the write, nonzero only."""
    return [row for row in count(d1, plan.resolved, plan.columns) if row[3]]


# ---- the wrangler transport -----------------------------------------------------------------


class WranglerD1:
    def __init__(self, worker_dir: pathlib.Path, config: str, database: str) -> None:
        self.worker_dir = worker_dir
        self.config = config
        self.database = database

    def _run(self, argv: list[str]) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            argv,
            cwd=self.worker_dir,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
        )

    def query(self, sql: str) -> list[dict]:
        proc = self._run(executor_orgs.d1_argv(self.database, self.config, sql))
        if proc.returncode != 0:
            raise RefusedError(
                "wrangler d1 execute on %s exited %d%s"
                % (self.database, proc.returncode, executor_orgs.d1_cause(proc.stdout))
            )
        rows = executor_orgs.parse_rows(proc.stdout)
        if rows is None:
            raise RefusedError(
                "UNVERIFIED: wrangler d1 execute on %s did not report every statement a success"
                % self.database
            )
        return rows

    def execute_file(self, sql: str) -> None:
        with tempfile.TemporaryDirectory(prefix="store-cleanup-") as tmp:
            path = pathlib.Path(tmp) / "cleanup.sql"
            path.write_text(sql, encoding="utf-8")
            argv = [
                *wrangler_cmd.ARGV,
                "d1",
                "execute",
                self.database,
                "--remote",
                "--json",
                "--yes",
                "--file",
                str(path),
                "--config",
                self.config,
            ]
            proc = self._run(argv)
        if proc.returncode != 0:
            raise RefusedError(
                "wrangler d1 execute --file on %s exited %d%s"
                % (self.database, proc.returncode, executor_orgs.d1_cause(proc.stdout))
            )
        if executor_orgs.parse_rows(proc.stdout) is None:
            raise RefusedError(
                "UNVERIFIED: wrangler d1 execute --file on %s did not report every statement a success"
                % self.database
            )

    def bookmark(self) -> str:
        try:
            return deploy_record.d1_bookmark(self.worker_dir, self.database, self.config)
        except deploy_record.RecordError as exc:
            raise RefusedError(str(exc)) from None

    def restore_command(self, bookmark: str) -> str:
        return deploy_record.restore_command(self.database, bookmark, self.config)


def expected_database(root: pathlib.Path, target: str, region: str) -> str:
    """The only database a target may name: `account-<region>` for production (and regions.json must agree), the region's bench D1 for bench."""
    doc = json.loads((root / "regions.json").read_text(encoding="utf-8"))
    for row in doc["regions"]:
        if str(row["id"]) == region:
            if target == BENCH:
                return str(row["bench"]["d1"]["name"])
            if str(row["d1"]["name"]) != "account-%s" % region:
                raise RefusedError(
                    "regions.json names %s for %s, not account-%s"
                    % (row["d1"]["name"], region, region)
                )
            return "account-%s" % region
    raise RefusedError("regions.json has no region %s" % region)


def wrangler_d1(root: pathlib.Path, target: str, region: str) -> WranglerD1:
    worker_dir = root.joinpath(*target_mod.ACCOUNT_SUBDIR)
    config = target_mod.account_config(BENCH if target == BENCH else "stable", region)
    try:
        database = executor_orgs.database_name(worker_dir / config)
    except executor_orgs.RefusedError as exc:
        raise RefusedError(str(exc)) from None
    expected = expected_database(root, target, region)
    if database != expected:
        raise RefusedError(
            "%s names database %s; the %s target of %s must be %s"
            % (config, database, target, region, expected)
        )
    return WranglerD1(worker_dir, config, database)


# ---- the run --------------------------------------------------------------------------------


def _now() -> str:
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def run(
    args: argparse.Namespace,
    d1_for: Callable[[str], D1],
    out: Callable[[str], None] = print,
    now: Callable[[], str] = _now,
) -> int:
    entries = select_entries(args.region, args.store)
    plans: list[tuple[RegionPlan, D1]] = []
    for region in args.region:
        mine = [e for e in entries if e.region == region]
        if not mine:
            continue
        d1 = d1_for(region)
        plan = plan_region(d1, region, mine)
        report(plan, out)
        plans.append((plan, d1))
    total = sum(p.total + len(p.resolved) for p, _ in plans)
    out(
        "target %s: %d row(s) in %d region(s)"
        % (args.target, sum(p.total for p, _ in plans), len(plans))
    )
    if not args.apply:
        out("dry run: nothing written (--apply --confirm-production applies it)")
        return 0
    work = [(p, d1) for p, d1 in plans if p.resolved]
    if not total or not work:
        out("nothing to apply: no allowlisted store is present")
        return 0
    stamp = now()
    # Every region's batch is built before any bookmark or write: a refusal in region two must not follow a write in region one.
    batches = [write_sql(plan, stamp) for plan, _ in work]
    for plan, d1 in work:
        mark = d1.bookmark()
        out("BOOKMARK %s %s" % (plan.database, mark))
        out("  restore: %s" % d1.restore_command(mark))
    left = 0
    for (plan, d1), batch in zip(work, batches, strict=True):
        d1.execute_file(batch)
        residue = verify(d1, plan)
        remaining = sum(n for *_, n in residue)
        out("region %s: applied; %d row(s) still match" % (plan.region, remaining))
        for store, table, column, n in residue:
            out("    LEFT store %s %s %s %d" % (store, table, column, n))
        left += remaining
    return 1 if left else 0


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog=SELF, description=(__doc__ or "").splitlines()[0])
    parser.add_argument("--target", choices=TARGETS, default=PRODUCTION)
    parser.add_argument("--region", action="append", choices=REGIONS, default=None)
    parser.add_argument(
        "--store", action="append", default=None, help="an allowlisted 8-character store prefix"
    )
    parser.add_argument(
        "--apply", action="store_true", help="bookmark, delete and verify (default: dry run)"
    )
    parser.add_argument("--confirm-production", action="store_true", help="required with --apply")
    return parser


def parse(argv: Sequence[str]) -> argparse.Namespace:
    try:
        args = _parser().parse_args(list(argv))
    except SystemExit as exc:
        raise UsageError("bad arguments") from exc
    args.region = sorted(set(args.region or REGIONS), key=REGIONS.index)
    args.store = list(dict.fromkeys(args.store or []))
    if args.apply and args.target != PRODUCTION:
        raise UsageError("--target bench is a dry-run rehearsal; --apply is refused")
    if args.apply and not args.confirm_production:
        raise UsageError("--apply needs --confirm-production")
    select_entries(args.region, args.store)
    return args


def main(
    argv: Sequence[str] | None = None,
    *,
    d1_for: Callable[[str], D1] | None = None,
    root: pathlib.Path | None = None,
) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    try:
        args = parse(argv)
    except UsageError as exc:
        print("%s: %s" % (SELF, exc), file=sys.stderr)
        return 2
    base = root or paths.repo_root()
    if d1_for is None:
        missing = target_mod.missing_env()
        if missing:
            profile = target_mod.profile_for(BENCH if args.target == BENCH else "stable")
            if not target_mod.profile_bound(profile):
                return subprocess.run(
                    target_mod.reexec_argv(profile, argv, SELF),
                    check=False,
                    env=target_mod.package_env(),
                ).returncode
            print(
                "%s: %s must be set (bws_env exec --profile %s)"
                % (SELF, " and ".join(missing), profile),
                file=sys.stderr,
            )
            return 1

        def d1_for(region: str) -> D1:
            return wrangler_d1(base, args.target, region)

    try:
        return run(args, d1_for)
    except (RefusedError, executor_orgs.RefusedError) as exc:
        print("%s: REFUSED: %s" % (SELF, exc), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
