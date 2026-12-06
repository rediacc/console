"""Tests for `rediacc_ci.ops.store_cleanup` against sqlite files built from `private/account/drizzle/*.sql`.

No Cloudflare credential and no network: `FakeD1` answers the script's real SQL from a migrated sqlite file with foreign keys on, applies the write file as one transaction (D1's batch), and records the bookmark, every query and the write in one ordered log.
"""

from __future__ import annotations

import argparse
import atexit
import functools
import itertools
import json
import pathlib
import re
import shutil
import sqlite3
import tempfile

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import store_cleanup as mod

ROOT = paths.repo_root()
DRIZZLE = ROOT / "private" / "account" / "drizzle"
NOW = "2026-12-03T14:00:00.000Z"
SERIAL = itertools.count()
D1_MAX_COMPOUND = 5
INSERT_SQL = "INSERT INTO @T@ (@COLS@) VALUES (@MARKS@)"
COUNT_SQL = 'SELECT COUNT(*) FROM "@T@"'
ORG_COUNT_SQL = "SELECT COUNT(*) FROM @T@ WHERE org_id = ?"

ROOT_ORG = "35eb74dc-0000-4000-8000-000000000001"
ROOT_USER = "8e574169-0000-4000-8000-000000000001"
OP_STORE = "c7b1e776-0000-4000-8000-000000000001"
T11_ORG = "86e61e8e-0000-4000-8000-000000000001"
T11_USER = "aaaa0001-0000-4000-8000-000000000001"
T11_STORE = "84422891-0000-4000-8000-000000000001"
KEEP_ORG = "bbbb0001-0000-4000-8000-000000000001"
KEEP_USER = "bbbb0002-0000-4000-8000-000000000001"
KEEP_STORE = "bbbb0003-0000-4000-8000-000000000001"


@functools.cache
def _schema() -> pathlib.Path:
    directory = pathlib.Path(tempfile.mkdtemp(prefix="store-cleanup-schema-"))
    atexit.register(shutil.rmtree, directory, ignore_errors=True)
    path = directory / "schema.sqlite"
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA synchronous = OFF")
    for f in sorted(DRIZZLE.glob("*.sql")):
        conn.executescript(f.read_text(encoding="utf-8").replace("--> statement-breakpoint", ""))
    conn.commit()
    conn.close()
    return path


def insert(conn: sqlite3.Connection, table: str, **values: object) -> None:
    """One row, every NOT NULL column without a default filled with a placeholder of its type."""
    for _cid, col, typ, notnull, default, _pk in conn.execute(
        "SELECT * FROM pragma_table_info(?)", (table,)
    ):
        if col in values or not notnull or default is not None:
            continue
        values[col] = 0 if "int" in (typ or "").lower() else "x-%s-%d" % (col, next(SERIAL))
    cols = ", ".join(values)
    marks = ", ".join("?" for _ in values)
    statement = INSERT_SQL.replace("@T@", table).replace("@COLS@", cols).replace("@MARKS@", marks)
    conn.execute(statement, list(values.values()))


def seed_org(conn, org, user, store, *, email, role="customer", sub_status="inactive", n=1):
    insert(
        conn,
        "users",
        id=user,
        email=email,
        email_hash="h-" + user,
        role=role,
        created_at=NOW,
        updated_at=NOW,
    )
    insert(
        conn,
        "organizations",
        id=org,
        name="org",
        owner_user_id=user,
        customer_id=user,
        created_at=NOW,
        updated_at=NOW,
    )
    insert(
        conn,
        "org_memberships",
        id="m-" + org,
        org_id=org,
        user_id=user,
        role="owner",
        joined_at=NOW,
    )
    team = "t-" + org
    insert(
        conn,
        "teams",
        id=team,
        org_id=org,
        name="Default",
        slug="default",
        created_at=NOW,
        updated_at=NOW,
    )
    insert(
        conn,
        "team_memberships",
        id="tm-" + org,
        team_id=team,
        user_id=user,
        role="team_admin",
        joined_at=NOW,
    )
    insert(
        conn,
        "subscriptions",
        id="s-" + org,
        customer_id=user,
        org_id=org,
        status=sub_status,
        type="x",
        plan_code="PROFESSIONAL",
        created_at=NOW,
        updated_at=NOW,
    )
    insert(conn, "refresh_tokens", token_hash="rt-" + org, user_id=user, org_id=org)
    insert(conn, "config_stores", id=store, org_id=org, created_at=NOW, updated_at=NOW)
    insert(
        conn,
        "config_key_slots",
        id="ks-" + store,
        config_store_id=store,
        user_id=user,
        method="recovery",
        created_at=NOW,
    )
    for i in range(n):
        entry = "e%d-%s" % (i, store)
        insert(
            conn,
            "config_entries",
            id=entry,
            config_store_id=store,
            team_id=team,
            config_id="c%d" % i,
            version=2,
            created_at=NOW,
        )
        for v in (1, 2):
            insert(
                conn,
                "config_versions",
                id="v%d-%s" % (v, entry),
                config_entry_id=entry,
                version=v,
                created_by_user_id=user,
                created_at=NOW,
            )
    insert(conn, "event_log", id="ev-" + org, type="x", source="x", timestamp=NOW, org_id=org)


def build_eu(path: pathlib.Path, *, t11_role: str = "customer") -> pathlib.Path:
    shutil.copyfile(_schema(), path)
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA foreign_keys = ON")
    seed_org(
        conn,
        ROOT_ORG,
        ROOT_USER,
        OP_STORE,
        email="root@example.invalid",
        role="root",
        sub_status="active",
        n=2,
    )
    seed_org(conn, T11_ORG, T11_USER, T11_STORE, email="t11@example.invalid", role=t11_role)
    seed_org(conn, KEEP_ORG, KEEP_USER, KEEP_STORE, email="keep@example.invalid")
    conn.commit()
    conn.close()
    return path


class FakeD1:
    def __init__(self, path: pathlib.Path, log: list[str], *, inert: bool = False) -> None:
        self.path = path
        self.database = "account-eu"
        self.log = log
        self.inert = inert
        self.writes: list[str] = []

    def _conn(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, isolation_level=None)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        return conn

    def query(self, sql: str) -> list[dict]:
        self.log.append("query")
        # D1 refuses a compound SELECT of more than five terms (measured on account-bench 2026-12-03).
        if len(re.findall(r"\bUNION\b", sql, re.IGNORECASE)) > D1_MAX_COMPOUND - 1:
            raise sqlite3.OperationalError("too many terms in compound SELECT")
        conn = self._conn()
        try:
            return [dict(r) for r in conn.execute(sql).fetchall()]
        finally:
            conn.close()

    def execute_file(self, sql: str) -> None:
        self.log.append("write")
        self.writes.append(sql)
        if self.inert:
            return
        conn = self._conn()
        try:
            conn.executescript("BEGIN;\n" + sql + "COMMIT;\n")
        finally:
            conn.close()

    def bookmark(self) -> str:
        self.log.append("bookmark")
        return "bm-0001"

    def restore_command(self, bookmark: str) -> str:
        return "restore %s %s" % (self.database, bookmark)


def rows(path: pathlib.Path, sql: str, *params: object) -> list[tuple]:
    conn = sqlite3.connect(path)
    try:
        return conn.execute(sql, params).fetchall()
    finally:
        conn.close()


def one(path: pathlib.Path, sql: str, *params: object) -> int:
    return int(rows(path, sql, *params)[0][0])


def snapshot(path: pathlib.Path) -> dict[str, int]:
    tables = [r[0] for r in rows(path, "SELECT name FROM sqlite_master WHERE type = 'table'")]
    return {t: one(path, COUNT_SQL.replace("@T@", t)) for t in tables}


def drive(argv: list[str], fake: FakeD1, capsys) -> tuple[int, str, str]:
    rc = mod.main(argv, d1_for=lambda _region: fake)
    out, err = capsys.readouterr()
    return rc, out, err


@pytest.fixture
def eu(tmp_path: pathlib.Path) -> pathlib.Path:
    return build_eu(tmp_path / "eu.sqlite")


def test_dry_run_lists_exactly_the_allowlisted_rows_and_writes_nothing(eu, capsys) -> None:
    before = snapshot(eu)
    log: list[str] = []
    rc, out, err = drive(["--region", "eu"], FakeD1(eu, log), capsys)
    assert rc == 0, err
    assert "reset-store store c7b1e776 org 35eb74dc" in out
    assert "delete-org store 84422891 org 86e61e8e" in out
    assert "bbbb" not in out
    assert "@" not in out
    assert "x-" not in out
    assert ROOT_ORG not in out
    assert T11_STORE not in out
    lines = {tuple(line.split()) for line in out.splitlines()}
    assert ("config_entries", "config_store_id", "2") in lines
    assert ("config_versions", "(cascade)", "4") in lines
    assert ("subscriptions", "org_id", "1") in lines
    assert ("organizations", "id", "1") in lines
    assert ("event_log", "org_id", "1") not in lines
    assert "dry run: nothing written" in out
    assert "bookmark" not in log
    assert "write" not in log
    assert snapshot(eu) == before


def test_apply_removes_only_the_allowlisted_rows(eu, capsys) -> None:
    before = snapshot(eu)
    log: list[str] = []
    rc, out, err = drive(
        ["--region", "eu", "--apply", "--confirm-production"], FakeD1(eu, log), capsys
    )
    assert rc == 0, err
    assert "region eu: applied; 0 row(s) still match" in out
    assert (
        one(eu, "SELECT COUNT(*) FROM config_stores WHERE id IN (?, ?)", OP_STORE, T11_STORE) == 0
    )
    assert one(eu, "SELECT COUNT(*) FROM organizations WHERE id = ?", T11_ORG) == 0
    for table in ("teams", "org_memberships", "subscriptions", "refresh_tokens"):
        assert one(eu, ORG_COUNT_SQL.replace("@T@", table), T11_ORG) == 0
    # The operator's org survives a reset with everything outside its store.
    assert one(eu, "SELECT COUNT(*) FROM organizations WHERE id = ?", ROOT_ORG) == 1
    for table in ("teams", "org_memberships", "subscriptions", "refresh_tokens"):
        assert one(eu, ORG_COUNT_SQL.replace("@T@", table), ROOT_ORG) == 1
    # The bystander org is untouched, users and the audit trail are kept.
    assert one(eu, "SELECT COUNT(*) FROM config_stores WHERE id = ?", KEEP_STORE) == 1
    assert one(eu, "SELECT COUNT(*) FROM config_versions") == 2
    assert one(eu, "SELECT COUNT(*) FROM users") == 3
    assert one(eu, "SELECT COUNT(*) FROM event_log WHERE id LIKE 'ev-%'") == 3
    events = rows(
        eu,
        "SELECT type, org_id, data FROM event_log WHERE source = ? ORDER BY type, org_id",
        mod.EVENT_SOURCE,
    )
    assert [(t, o) for t, o, _ in events] == [
        ("config.store.delete", ROOT_ORG),
        ("config.store.delete", T11_ORG),
        ("org.deleted", T11_ORG),
    ]
    assert json.loads(events[0][2])["ruling"] == mod.RULING
    after = snapshot(eu)
    changed = {t for t in before if before[t] != after[t]}
    assert changed <= {
        "config_stores",
        "config_entries",
        "config_versions",
        "config_key_slots",
        "organizations",
        "org_memberships",
        "teams",
        "team_memberships",
        "subscriptions",
        "refresh_tokens",
        "event_log",
    }
    assert after["event_log"] == before["event_log"] + 3
    assert rows(eu, "PRAGMA foreign_key_check") == []


def test_bookmark_is_recorded_before_any_write(eu, capsys) -> None:
    log: list[str] = []
    rc, out, _ = drive(
        ["--region", "eu", "--apply", "--confirm-production"], FakeD1(eu, log), capsys
    )
    assert rc == 0
    assert log.count("bookmark") == 1
    assert log.count("write") == 1
    assert log.index("bookmark") < log.index("write")
    assert "BOOKMARK account-eu bm-0001" in out
    assert "restore account-eu bm-0001" in out


def test_every_region_is_bookmarked_before_the_first_write(tmp_path, capsys) -> None:
    log: list[str] = []
    fakes = {r: FakeD1(build_eu(tmp_path / ("%s.sqlite" % r)), log) for r in ("eu", "us", "asia")}
    # us and asia hold none of their allowlisted stores: absent, so only eu has work.
    rc = mod.main(["--apply", "--confirm-production"], d1_for=lambda r: fakes[r])
    out = capsys.readouterr().out
    assert rc == 0
    assert "absent" in out
    assert log.index("bookmark") < log.index("write")


def test_a_store_outside_the_allowlist_is_refused_before_any_d1_call(eu, capsys) -> None:
    log: list[str] = []
    rc, _, err = drive(["--store", "bbbb0003"], FakeD1(eu, log), capsys)
    assert rc == 2
    assert "not in the fixed allowlist" in err
    assert log == []


def test_an_allowlisted_prefix_of_another_region_is_refused(eu, capsys) -> None:
    log: list[str] = []
    rc, _, _err = drive(["--region", "eu", "--store", "37ad86dd"], FakeD1(eu, log), capsys)
    assert rc == 2
    assert log == []


def test_the_statement_builder_refuses_an_entry_outside_the_allowlist(eu) -> None:
    fake = FakeD1(eu, [])
    plan = mod.plan_region(fake, "eu", [e for e in mod.ENTRIES if e.region == "eu"])
    forged = mod.Entry("eu", "bbbb0003", mod.DELETE_ORG, None, "forged")
    plan.resolved.append(mod.Resolved(forged, KEEP_STORE, KEEP_ORG))
    with pytest.raises(mod.RefusedError, match="allowlist"):
        mod.write_sql(plan, NOW)


def test_a_root_owned_delete_org_is_refused_with_nothing_written(tmp_path, capsys) -> None:
    path = build_eu(tmp_path / "eu.sqlite", t11_role="root")
    before = snapshot(path)
    log: list[str] = []
    rc, _, err = drive(
        ["--region", "eu", "--apply", "--confirm-production"], FakeD1(path, log), capsys
    )
    assert rc == 1
    assert "root role" in err
    assert "bookmark" not in log
    assert "write" not in log
    assert snapshot(path) == before


def test_an_ambiguous_prefix_is_refused(eu, capsys) -> None:
    conn = sqlite3.connect(eu)
    conn.execute("PRAGMA foreign_keys = ON")
    insert(
        conn,
        "organizations",
        id="cccc0001-0000-4000-8000-000000000001",
        name="o",
        owner_user_id=KEEP_USER,
        customer_id="c",
        created_at=NOW,
        updated_at=NOW,
    )
    insert(
        conn,
        "config_stores",
        id="84422891-ffff-4000-8000-000000000009",
        org_id="cccc0001-0000-4000-8000-000000000001",
        created_at=NOW,
        updated_at=NOW,
    )
    conn.commit()
    conn.close()
    log: list[str] = []
    rc, _, err = drive(
        ["--region", "eu", "--apply", "--confirm-production"], FakeD1(eu, log), capsys
    )
    assert rc == 1
    assert "ambiguous" in err
    assert "write" not in log


def test_a_recorded_org_mismatch_is_refused(eu, capsys) -> None:
    other = "cccc0002-0000-4000-8000-000000000001"
    conn = sqlite3.connect(eu)
    insert(
        conn,
        "organizations",
        id=other,
        name="o",
        owner_user_id=KEEP_USER,
        customer_id="c",
        created_at=NOW,
        updated_at=NOW,
    )
    conn.execute("UPDATE config_stores SET org_id = ? WHERE id = ?", (other, T11_STORE))
    conn.commit()
    conn.close()
    rc, _, err = drive(["--region", "eu"], FakeD1(eu, []), capsys)
    assert rc == 1
    assert "not the recorded org" in err


def test_rows_left_after_the_write_exit_one(eu, capsys) -> None:
    rc, out, _ = drive(
        ["--region", "eu", "--apply", "--confirm-production"], FakeD1(eu, [], inert=True), capsys
    )
    assert rc == 1
    assert "still match" in out
    assert "LEFT store 84422891 organizations id 1" in out


def test_a_repeat_apply_finds_everything_absent(eu, capsys) -> None:
    assert (
        drive(["--region", "eu", "--apply", "--confirm-production"], FakeD1(eu, []), capsys)[0] == 0
    )
    log: list[str] = []
    rc, out, _ = drive(
        ["--region", "eu", "--apply", "--confirm-production"], FakeD1(eu, log), capsys
    )
    assert rc == 0
    assert "nothing to apply" in out
    assert "bookmark" not in log
    assert "write" not in log


@pytest.mark.parametrize(
    "argv",
    [
        ["--target", "bench", "--apply", "--confirm-production"],
        ["--apply"],
        ["--region", "mars"],
    ],
)
def test_bad_arguments_exit_two_before_any_d1_call(argv, eu, capsys) -> None:
    log: list[str] = []
    rc, _, _ = drive(argv, FakeD1(eu, log), capsys)
    assert rc == 2
    assert log == []


def _repo(tmp_path: pathlib.Path, eu_db: str) -> pathlib.Path:
    root = tmp_path / "repo"
    (root / "workers" / "account").mkdir(parents=True)
    shutil.copyfile(ROOT / "regions.json", root / "regions.json")
    (root / "workers" / "account" / "wrangler.eu.toml").write_text(
        '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "%s"\n' % eu_db
    )
    (root / "workers" / "account" / "wrangler.bench-eu.toml").write_text(
        '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-bench"\n'
    )
    return root


def test_production_must_name_account_region(tmp_path) -> None:
    good = mod.wrangler_d1(_repo(tmp_path / "a", "account-eu"), mod.PRODUCTION, "eu")
    assert good.database == "account-eu"
    assert good.config == "wrangler.eu.toml"
    with pytest.raises(mod.RefusedError, match="must be account-eu"):
        mod.wrangler_d1(_repo(tmp_path / "b", "account-bench"), mod.PRODUCTION, "eu")
    bench = mod.wrangler_d1(_repo(tmp_path / "c", "account-eu"), mod.BENCH, "eu")
    assert bench.database == "account-bench"
    assert bench.config == "wrangler.bench-eu.toml"


def test_the_real_config_files_name_the_production_databases() -> None:
    for region in mod.REGIONS:
        assert mod.wrangler_d1(ROOT, mod.PRODUCTION, region).database == "account-%s" % region


def test_the_allowlist_matches_the_rulings() -> None:
    deletes = {(e.region, e.store) for e in mod.ENTRIES if e.action == mod.DELETE_ORG}
    resets = {(e.region, e.store) for e in mod.ENTRIES if e.action == mod.RESET_STORE}
    assert deletes == {
        ("us", "37ad86dd"),
        ("us", "00abae26"),
        ("asia", "52ebf05b"),
        ("asia", "3d3bc8ca"),
        ("us", "20e28b5a"),
        ("eu", "84422891"),
    }
    assert resets == {("eu", "c7b1e776"), ("us", "9430e860"), ("asia", "78dc7483")}
    assert all(e.org in mod.PROTECTED_ORGS for e in mod.ENTRIES if e.action == mod.RESET_STORE)


def test_regions_default_to_all_three_in_order() -> None:
    args = mod.parse([])
    assert isinstance(args, argparse.Namespace)
    assert args.region == ["eu", "us", "asia"]
    assert args.target == mod.PRODUCTION


APPLY = ["--region", "eu", "--apply", "--confirm-production"]


def _mutate(path: pathlib.Path, statement: str, *params: object) -> None:
    conn = sqlite3.connect(path)
    conn.execute(statement, params)
    conn.commit()
    conn.close()


def _refused_with_nothing_written(path: pathlib.Path, capsys, needle: str) -> None:
    before = snapshot(path)
    log: list[str] = []
    rc, _, err = drive(APPLY, FakeD1(path, log), capsys)
    assert rc == 1
    assert needle in err
    assert "bookmark" not in log
    assert "write" not in log
    assert snapshot(path) == before


def test_a_protected_org_is_never_deleted(eu, monkeypatch, capsys) -> None:
    monkeypatch.setattr(mod, "PROTECTED_ORGS", ("35eb74dc", "86e61e8e"))
    _refused_with_nothing_written(eu, capsys, "protected and is never deleted")


def test_an_org_with_extra_members_is_refused(eu, capsys) -> None:
    conn = sqlite3.connect(eu)
    insert(
        conn,
        "org_memberships",
        id="m2",
        org_id=T11_ORG,
        user_id=KEEP_USER,
        role="member",
        joined_at=NOW,
    )
    conn.commit()
    conn.close()
    _refused_with_nothing_written(eu, capsys, "members, more than")


def test_an_enterprise_linked_org_is_refused(eu, capsys) -> None:
    conn = sqlite3.connect(eu)
    insert(conn, "company_orgs", company_id="co-1", org_id=T11_ORG, created_at=NOW)
    conn.commit()
    conn.close()
    _refused_with_nothing_written(eu, capsys, "Enterprise company")


def test_an_org_holding_another_store_is_refused(eu, capsys) -> None:
    # Migration 0199 (private/account/drizzle/0199_config_modes_isolation.sql:6) makes (org_id, coalesce(team_id, '')) unique, so two stores with a NULL team_id collide as well.
    # The guard is the second line, so the index is dropped to reach it.
    _mutate(eu, "DROP INDEX idx_config_stores_org_team")
    conn = sqlite3.connect(eu)
    insert(
        conn,
        "config_stores",
        id="dddd0001-0000-4000-8000-000000000001",
        org_id=T11_ORG,
        created_at=NOW,
        updated_at=NOW,
    )
    conn.commit()
    conn.close()
    _refused_with_nothing_written(eu, capsys, "another config store")


@pytest.mark.parametrize("status", ["active", "grace"])
def test_an_org_with_a_live_subscription_is_refused(eu, capsys, status) -> None:
    _mutate(eu, "UPDATE subscriptions SET status = ? WHERE org_id = ?", status, T11_ORG)
    _refused_with_nothing_written(eu, capsys, "live subscription")


class BookmarkFails(FakeD1):
    def bookmark(self) -> str:
        self.log.append("bookmark")
        raise mod.RefusedError("bookmark failed")


def test_a_failed_bookmark_stops_the_run_with_nothing_written(eu, capsys) -> None:
    before = snapshot(eu)
    log: list[str] = []
    fake = BookmarkFails(eu, log)
    rc, _, err = drive(APPLY, fake, capsys)
    assert rc == 1
    assert "bookmark failed" in err
    assert "write" not in log
    assert fake.writes == []
    assert snapshot(eu) == before


def test_the_wrangler_bookmark_failure_is_a_refusal(monkeypatch) -> None:
    def boom(*_a, **_k):
        raise mod.deploy_record.RecordError("no bookmark")

    monkeypatch.setattr(mod.deploy_record, "d1_bookmark", boom)
    d1 = mod.WranglerD1(pathlib.Path("."), "wrangler.toml", "account-eu")
    with pytest.raises(mod.RefusedError, match="no bookmark"):
        d1.bookmark()


def test_every_regions_sql_is_built_before_the_first_write(eu, monkeypatch, capsys) -> None:
    entry = next(e for e in mod.ENTRIES if e.store == "84422891")
    twin = mod.Entry("us", entry.store, entry.action, entry.org, "twin")
    monkeypatch.setattr(mod, "ENTRIES", (*mod.ENTRIES, twin))
    real = mod.write_sql
    calls: list[int] = []

    def second_refuses(plan, now, *a, **k):
        calls.append(1)
        if len(calls) == 2:
            raise mod.RefusedError("builder refused region two")
        return real(plan, now, *a, **k)

    monkeypatch.setattr(mod, "write_sql", second_refuses)
    before = snapshot(eu)
    log: list[str] = []
    fake = FakeD1(eu, log)
    rc = mod.main(
        ["--region", "eu", "--region", "us", "--apply", "--confirm-production"],
        d1_for=lambda _r: fake,
    )
    _, err = capsys.readouterr()
    assert rc == 1
    assert "builder refused region two" in err
    assert "write" not in log
    assert snapshot(eu) == before


class FakeProc:
    def __init__(self, rc: int, stdout: str) -> None:
        self.returncode = rc
        self.stdout = stdout
        self.stderr = ""


@pytest.mark.parametrize(
    "stdout",
    ['[{"success": false, "results": []}]', "not json at all", "[]"],
)
def test_execute_file_refuses_an_unverified_statement_result(monkeypatch, stdout) -> None:
    d1 = mod.WranglerD1(pathlib.Path("."), "wrangler.toml", "account-eu")
    monkeypatch.setattr(d1, "_run", lambda _argv: FakeProc(0, stdout))
    with pytest.raises(mod.RefusedError, match="UNVERIFIED"):
        d1.execute_file("DELETE FROM x;\n")


def test_execute_file_accepts_every_statement_a_success(monkeypatch) -> None:
    d1 = mod.WranglerD1(pathlib.Path("."), "wrangler.toml", "account-eu")
    ok = '[{"success": true, "results": []}, {"success": true, "results": []}]'
    monkeypatch.setattr(d1, "_run", lambda _argv: FakeProc(0, ok))
    d1.execute_file("DELETE FROM x;\n")
