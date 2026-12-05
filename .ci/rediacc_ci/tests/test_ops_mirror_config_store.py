"""Tests for `rediacc_ci.ops.mirror_config_store`.

The planner and the generated SQL run against two sqlite databases built from `private/account/drizzle/*.sql` (M1-M3). The apply path runs end to end against a fake `wrangler` on PATH that answers `wrangler d1 execute` from those same sqlite files and `wrangler r2 object get|put` from a scratch directory, recording every argv (M4). No Cloudflare credential and no network.
"""

from __future__ import annotations

import atexit
import dataclasses
import functools
import hashlib
import json
import os
import pathlib
import shlex
import shutil
import sqlite3
import stat
import subprocess
import tempfile
import typing
from urllib.parse import urlparse

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import cf_auth
from rediacc_ci.ops import mirror_config_store as mod
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN, BENCH_ORIGIN

EU_HOST = urlparse(ACCOUNT_DEFAULT_ORIGIN).netloc
BENCH_HOST = urlparse(BENCH_ORIGIN).netloc

ROOT = paths.repo_root()
DRIZZLE = ROOT / "private" / "account" / "drizzle"
NOW = "2026-10-27T10:00:00.000Z"

STORE = "store000-aaaa-4bbb-8ccc-000000000001"
ORG = "org00000-aaaa-4bbb-8ccc-000000000001"
CUST = "cust0000-aaaa-4bbb-8ccc-000000000001"
OWNER = "user0000-aaaa-4bbb-8ccc-00000000000a"
OTHER = "user0000-aaaa-4bbb-8ccc-00000000000b"
BENCH_USER = "benchuser-aaaa-4bbb-8ccc-00000000000e"
TEAM = "team0000-aaaa-4bbb-8ccc-000000000001"
TEAM_UNUSED = "team0000-aaaa-4bbb-8ccc-000000000002"
SUB = "sub00000-aaaa-4bbb-8ccc-000000000001"
SUB_OLD = "sub00000-aaaa-4bbb-8ccc-000000000002"
ENTRY_TEAM = "entry000-aaaa-4bbb-8ccc-000000000001"
ENTRY_ORG = "entry000-aaaa-4bbb-8ccc-000000000002"
VER_OWNER = "ver00000-aaaa-4bbb-8ccc-000000000001"
VER_OTHER = "ver00000-aaaa-4bbb-8ccc-000000000002"

EMAIL = "operator@example.com"
EMAIL_HASH = hashlib.sha256(EMAIL.encode()).hexdigest()
SECRETS = {
    "server_secret": "SERVER-SECRET-VALUE-zz",
    "sdk_master": "SDK-MASTER-VALUE-zz",
    "encrypted_org_passphrase": "ENC-PASSPHRASE-VALUE-zz",
    "server_recoverable_org_passphrase": "csk1.abcdef12.SRV-PASSPHRASE-VALUE-zz",
}
WRAPPED = {"passkey": "WRAPPED-PK-zz", "password": "WRAPPED-PW-zz", "recovery": "WRAPPED-RC-zz"}
BLOBS = {
    "s/%s/%s/cfg-1/v/3-a.enc" % (STORE, TEAM): b"blob-team-v3",
    "s/%s/_default/cfg-2/v/1-b.enc" % STORE: b"blob-org-v1",
    "s/%s/%s/cfg-1/v/2-c.enc" % (STORE, TEAM): b"blob-team-v2",
    "s/%s/_default/cfg-2/v/0-d.enc" % STORE: b"blob-org-v0",
}
KEYS = list(BLOBS)
NEVER_SHOWN = [*SECRETS.values(), *WRAPPED.values(), EMAIL, EMAIL_HASH, "PWHASH-zz"]

SRC = mod.End(
    "eu",
    "stable",
    "eu",
    "wrangler.eu.toml",
    "account-eu",
    "configs-eu",
    "eu",
    "account-eu",
)
DST = mod.End(
    "bench",
    "bench",
    "eu",
    "wrangler.bench-eu.toml",
    "account-bench",
    "configs-bench",
    "",
    "account-bench",
    BENCH_HOST,
)


# ---- sqlite fixtures ---------------------------------------------------------

OPENED: list[sqlite3.Connection] = []


@pytest.fixture(autouse=True)
def _close_connections() -> typing.Iterator[None]:
    yield
    while OPENED:
        OPENED.pop().close()


def connect(path: pathlib.Path) -> sqlite3.Connection:
    conn = sqlite3.connect(path)
    # No fsync: these are throwaway files. The baseline run sat in uninterruptible disk wait (45 CPU-seconds in 26 minutes), every statement of 90 migrations fsynced twice per test (PLAN-ciquick-cpu W6).
    conn.execute("PRAGMA synchronous = OFF")
    conn.row_factory = sqlite3.Row
    OPENED.append(conn)
    return conn


def _migrated(path: pathlib.Path) -> None:
    """Run every drizzle migration into a new sqlite file at `path`; the migration cost, paid once per module by `_schema_template`; `build_db` only copies the result."""
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA synchronous = OFF")
    files = sorted(DRIZZLE.glob("*.sql"))
    for f in files:
        conn.executescript(f.read_text(encoding="utf-8").replace("--> statement-breakpoint", ""))
    conn.execute(
        "CREATE TABLE d1_migrations "
        "(id integer PRIMARY KEY AUTOINCREMENT, name text UNIQUE, applied_at text)"
    )
    conn.executemany(
        "INSERT INTO d1_migrations (name, applied_at) VALUES (?, ?)", [(f.name, NOW) for f in files]
    )
    conn.commit()
    conn.close()


@functools.cache
def _template_dir() -> pathlib.Path:
    directory = pathlib.Path(tempfile.mkdtemp(prefix="mirror-config-store-template-"))
    atexit.register(shutil.rmtree, directory, ignore_errors=True)
    return directory


@functools.cache
def _schema_template() -> pathlib.Path:
    """The migrated, unseeded database, built once per module and copied per test."""
    path = _template_dir() / "schema.sqlite"
    _migrated(path)
    return path


@functools.cache
def _seeded_template() -> pathlib.Path:
    """The migrated database holding `seed_stable(conn)`'s default rows, built once per module."""
    path = _template_dir() / "seeded.sqlite"
    shutil.copyfile(_schema_template(), path)
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA synchronous = OFF")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    seed_stable(conn)
    conn.close()
    return path


def build_db(path: pathlib.Path, template: pathlib.Path | None = None) -> sqlite3.Connection:
    shutil.copyfile(template or _schema_template(), path)
    conn = connect(path)
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def ins(conn: sqlite3.Connection, table: str, **row: object) -> None:
    cols = list(row)
    conn.execute(
        mod.q(
            "INSERT INTO @T@ (@COLS@) VALUES (@MARKS@)",
            t=mod.ident(table),
            cols=", ".join(mod.ident(c) for c in cols),
            marks=", ".join("?" for _ in cols),
        ),
        [row[c] for c in cols],
    )


def user(conn: sqlite3.Connection, uid: str, email: str) -> None:
    ins(
        conn,
        "users",
        id=uid,
        email=email,
        email_hash=hashlib.sha256(email.encode()).hexdigest(),
        password_hash="PWHASH-zz",
        created_at=NOW,
        updated_at=NOW,
    )


def bench_org(conn: sqlite3.Connection, org_id: str, cust: str) -> None:
    ins(
        conn,
        "organizations",
        id=org_id,
        name="bench",
        owner_user_id="bench-owner",
        customer_id=cust,
        created_at=NOW,
        updated_at=NOW,
    )


def seed_stable(conn: sqlite3.Connection, **store_extra: object) -> None:
    user(conn, OWNER, EMAIL)
    user(conn, OTHER, "other@example.com")
    ins(
        conn,
        "organizations",
        id=ORG,
        name="Rediacc Ops",
        owner_user_id=OWNER,
        customer_id=CUST,
        created_at=NOW,
        updated_at=NOW,
    )
    ins(
        conn,
        "subscriptions",
        id=SUB,
        customer_id=CUST,
        type="subscription",
        status="active",
        max_activations=5,
        plan_code="BUSINESS",
        org_id=ORG,
        created_at=NOW,
        updated_at=NOW,
    )
    ins(
        conn,
        "subscriptions",
        id=SUB_OLD,
        customer_id=CUST,
        type="trial",
        status="expired",
        max_activations=1,
        created_at=NOW,
        updated_at=NOW,
    )
    for mid, uid, role in (("om-owner-0001", OWNER, "root"), ("om-other-0001", OTHER, "member")):
        ins(conn, "org_memberships", id=mid, org_id=ORG, user_id=uid, role=role, joined_at=NOW)
    for tid, slug in ((TEAM, "default"), (TEAM_UNUSED, "unused")):
        ins(conn, "teams", id=tid, org_id=ORG, name=slug, slug=slug, created_at=NOW, updated_at=NOW)
    for mid, uid in (("tm-owner-0001", OWNER), ("tm-other-0001", OTHER)):
        ins(
            conn, "team_memberships", id=mid, team_id=TEAM, user_id=uid, role="admin", joined_at=NOW
        )
    store = {
        "id": STORE,
        "org_id": ORG,
        "sdk_window_seconds": 300,
        "require_passkey": 1,
        "cek_generation": 2,
        "created_at": NOW,
        "updated_at": NOW,
        **SECRETS,
    }
    store.update(store_extra)
    ins(conn, "config_stores", **store)
    for uid, n in ((OWNER, "1"), (OTHER, "2")):
        ins(
            conn,
            "config_user_identities",
            id="ident-000" + n,
            config_store_id=STORE,
            user_id=uid,
            storage_key_id="SK-" + n,
            passkey_credential_id="CRED-" + n,
            passkey_public_key="PKPUB-" + n,
            passkey_counter=7,
            passkey_transports='["internal"]',
            passkey_device_type="multiDevice",
            passkey_backed_up=1,
            created_at=NOW,
        )
    slots = [("slot-owner-" + m, OWNER, m, WRAPPED[m]) for m in ("passkey", "password", "recovery")]
    slots.append(("slot-other-password", OTHER, "password", "WRAPPED-OTHER-zz"))
    for sid, uid, method, wrapped in slots:
        ins(
            conn,
            "config_key_slots",
            id=sid,
            config_store_id=STORE,
            user_id=uid,
            method=method,
            kdf_params='{"salt":"s-%s","iterations":600000}' % method,
            wrapped_cek=wrapped,
            cek_generation=2,
            created_at=NOW,
        )
    for eid, team, cfg, version, key, epoch in (
        (ENTRY_TEAM, TEAM, "cfg-1", 3, KEYS[0], 5901),
        (ENTRY_ORG, None, "cfg-2", 1, KEYS[1], 5902),
    ):
        ins(
            conn,
            "config_entries",
            id=eid,
            config_store_id=STORE,
            team_id=team,
            config_id=cfg,
            version=version,
            last_modified=NOW,
            r2_key=key,
            sdk_epoch=epoch,
            envelope_json='{"envelopeVersion":3,"id":"%s"}' % cfg,
            created_at=NOW,
        )
    for vid, eid, version, key, epoch, by in (
        (VER_OWNER, ENTRY_TEAM, 2, KEYS[2], 5800, OWNER),
        (VER_OTHER, ENTRY_ORG, 0, KEYS[3], 5700, OTHER),
    ):
        ins(
            conn,
            "config_versions",
            id=vid,
            config_entry_id=eid,
            version=version,
            r2_key=key,
            sdk_epoch=epoch,
            created_at=NOW,
            created_by_user_id=by,
        )
    ins(
        conn,
        "config_tokens",
        id="tok-1",
        user_id=OWNER,
        config_store_id=STORE,
        token_hash="TH",
        encrypted_org_passphrase="E",
        expires_at=NOW,
        created_at=NOW,
    )
    conn.commit()


class Sqlite:
    """A `mod.Reader` over one sqlite connection, answering like D1's JSON."""

    def __init__(self, conn: sqlite3.Connection) -> None:
        self.conn = conn

    def query_many(self, sql: str) -> list[list[dict]]:
        return [
            [dict(r) for r in self.conn.execute(s).fetchall()] for s in sql.split(";") if s.strip()
        ]

    def query(self, sql: str) -> list[dict]:
        return [r for g in self.query_many(sql) for r in g]


class NoDefault(Sqlite):
    """Reports one column as having no default, the shape sqlite's ALTER TABLE cannot build."""

    def __init__(self, conn: sqlite3.Connection, column: str) -> None:
        super().__init__(conn)
        self.column = column

    def query_many(self, sql: str) -> list[list[dict]]:
        out = super().query_many(sql)
        if "table_info" in sql:
            for group in out:
                for r in group:
                    if r["name"] == self.column:
                        r["dflt_value"] = None
        return out


@pytest.fixture
def dbs(tmp_path: pathlib.Path) -> tuple[sqlite3.Connection, sqlite3.Connection]:
    src = build_db(tmp_path / "account-eu.sqlite", _seeded_template())
    dst = build_db(tmp_path / "account-bench.sqlite")
    return src, dst


def plan_for(src: sqlite3.Connection, dst: sqlite3.Connection) -> mod.Plan:
    source = mod.read_source(Sqlite(src), STORE, NOW)
    target = mod.read_target(Sqlite(dst), source)
    return mod.build_plan(source, target, SRC, DST, NOW, "evt0000000000001")


def apply_sql(conn: sqlite3.Connection, sql: str) -> None:
    """One transaction, as D1 runs a --file: any failing statement leaves nothing written."""
    try:
        conn.executescript("BEGIN;\n" + sql + "COMMIT;\n")
    except sqlite3.Error:
        conn.rollback()
        raise


def rows(conn: sqlite3.Connection, sql: str, *params: object) -> list[dict]:
    return [dict(r) for r in conn.execute(sql, params).fetchall()]


def count(conn: sqlite3.Connection, table: str) -> int:
    return rows(conn, mod.q("SELECT COUNT(*) AS n FROM @T@", t=mod.ident(table)))[0]["n"]


# ---- M1: the planner ---------------------------------------------------------


def test_plan_names_counts_and_prefixes_only(dbs) -> None:
    plan = plan_for(*dbs)
    text = "\n".join(plan.lines)
    for secret in [*NEVER_SHOWN, STORE, ORG, OWNER]:
        assert secret not in text
    assert mod.prefix(STORE) in text
    assert "identity: case A" in text
    assert "slots copied: password 1, recovery 1" in text
    assert (
        "passkey slots 1, other members' slots 1, other members' identities 1, other members 1"
        in text
    )
    assert "config_tokens 1" in text
    assert "require_passkey: 1 on eu, written 0 on bench" in text
    assert "r2: 4 object(s)" in text
    assert sorted(plan.r2_keys) == sorted(KEYS)
    assert [r["id"] for r in plan.rows("subscriptions")] == [SUB]
    assert [r["id"] for r in plan.rows("teams")] == [TEAM]
    assert [r["id"] for r in plan.rows("team_memberships")] == ["tm-owner-0001"]
    assert [r["id"] for r in plan.rows("org_memberships")] == ["om-owner-0001"]
    assert [r["id"] for r in plan.rows("users")] == [OWNER]


def test_list_stores_prints_prefixes_members_methods_and_no_org_name(dbs) -> None:
    (line,) = mod.list_stores(Sqlite(dbs[0]))
    assert line.startswith(mod.prefix(STORE))
    assert STORE not in line
    # A personal org is named after its owner's email, so the name never prints.
    assert "Rediacc Ops" not in line
    assert "@" not in line
    assert "  org %s  " % mod.prefix(ORG) in line
    assert ORG not in line
    assert "members 2" in line
    assert "slots passkey,password,recovery" in line


# ---- M2: pre-checks, each refusing -------------------------------------------


def test_pending_rotation_refuses(dbs) -> None:
    src, dst = dbs
    ins(
        src,
        "config_cek_rotations",
        id="rot-1",
        config_store_id=STORE,
        initiated_by_user_id=OWNER,
        status="pending",
        snapshot="[]",
        created_at=NOW,
        expires_at=NOW,
    )
    with pytest.raises(mod.RefusedError, match="pending CEK rotation"):
        plan_for(src, dst)


def test_operator_without_a_fresh_password_or_recovery_slot_refuses(dbs) -> None:
    src, dst = dbs
    src.execute(
        "UPDATE config_key_slots SET cek_generation = 1 WHERE user_id = ? AND method != 'passkey'",
        (OWNER,),
    )
    with pytest.raises(mod.RefusedError, match="no password or recovery slot at CEK generation 2"):
        plan_for(src, dst)


def test_missing_or_malformed_store_refuses(dbs) -> None:
    with pytest.raises(mod.RefusedError, match="does not exist"):
        mod.read_source(Sqlite(dbs[0]), "nostore-0000-0000", NOW)
    with pytest.raises(mod.RefusedError, match="full store id"):
        mod.read_source(Sqlite(dbs[0]), "short", NOW)
    with pytest.raises(mod.RefusedError, match="full store id"):
        mod.read_source(Sqlite(dbs[0]), "x' OR '1'='1", NOW)


def _seed_sub(conn: sqlite3.Connection) -> None:
    ins(
        conn,
        "subscriptions",
        id=SUB,
        customer_id="x-cust",
        type="trial",
        status="active",
        max_activations=1,
        created_at=NOW,
        updated_at=NOW,
    )


def _seed_team(conn: sqlite3.Connection) -> None:
    bench_org(conn, "bench-org-0001", "bench-cust-1")
    ins(
        conn,
        "teams",
        id=TEAM,
        org_id="bench-org-0001",
        name="t",
        slug="t",
        created_at=NOW,
        updated_at=NOW,
    )


def _seed_store(conn: sqlite3.Connection) -> None:
    bench_org(conn, "bench-org-0001", "bench-cust-1")
    ins(
        conn,
        "config_stores",
        id=STORE,
        org_id="bench-org-0001",
        sdk_master="m",
        server_secret="s",
        encrypted_org_passphrase="e",
        created_at=NOW,
        updated_at=NOW,
    )


CONFLICT = "bench holds identity rows that conflict with this copy: "
COLLISIONS = [
    (
        "org id, other customer",
        lambda c: bench_org(c, ORG, "other-cust-1"),
        CONFLICT + r"organizations row org00000 differs in owner_user_id",
    ),
    (
        "customer id under another org id",
        lambda c: bench_org(c, "bench-org-0001", CUST),
        CONFLICT + r"organizations \(customer_id\) is held by another bench row",
    ),
    (
        "subscription id, other org",
        _seed_sub,
        CONFLICT + r"subscriptions row sub00000 differs in org_id",
    ),
    ("team id, other org", _seed_team, CONFLICT + r"teams row team0000 differs in org_id, slug"),
    ("store id", _seed_store, r"bench already holds rows this copy would write: store id"),
]
VALUES_NEVER_SHOWN = ("other-cust-1", "x-cust", "bench-org-0001", "bench-owner", EMAIL_HASH)


@pytest.mark.parametrize(
    ("seed", "message"), [c[1:] for c in COLLISIONS], ids=[c[0] for c in COLLISIONS]
)
def test_collision_refuses_with_nothing_written(dbs, seed, message) -> None:
    src, dst = dbs
    seed(dst)
    dst.commit()
    before = {t: count(dst, t) for t in mod.TABLE_ORDER}
    with pytest.raises(mod.RefusedError, match=message) as caught:
        plan_for(src, dst)
    for value in VALUES_NEVER_SHOWN:
        assert value not in str(caught.value)
    assert {t: count(dst, t) for t in mod.TABLE_ORDER} == before


def test_case_a_user_id_taken_under_another_email_refuses(dbs) -> None:
    src, dst = dbs
    user(dst, OWNER, "someone-else@example.com")
    with pytest.raises(mod.RefusedError, match="under another email"):
        plan_for(src, dst)


LEGACY_ROW = "SRV-PASSPHRASE-VALUE-zz"
TAGGED_ROW = "csk1.abcdef12.SRV-PASSPHRASE-VALUE-zz"
ROW_KID = "abcdef12"
BENCH_KEY_ENV = "ACCOUNT_CONFIG_SERVER_KEY_BENCH"
NEW = {"ACCOUNT_CONFIG_SERVER_KEY"}


def _no_kid() -> tuple[str, str | None]:
    raise AssertionError("the bench kid must not be computed here")


def _bench(kid: str | None):
    return lambda: (BENCH_KEY_ENV, kid)


def _check(src_names: set[str], dst_names: set[str], value: object, kid=_no_kid) -> str:
    return mod.check_server_key(
        {SRC.worker: src_names, DST.worker: dst_names}, SRC, DST, value, kid
    )


def test_server_key_presence_mismatch_refuses() -> None:
    assert "sealed under the bench key" in _check(
        {"CONFIG_SERVER_KEY"}, {"CONFIG_SERVER_KEY"} | NEW, TAGGED_ROW, _bench(ROW_KID)
    )
    with pytest.raises(mod.RefusedError, match="CONFIG_SERVER_KEY is set on account-eu and absent"):
        _check({"CONFIG_SERVER_KEY"}, set(), LEGACY_ROW)
    with pytest.raises(mod.RefusedError, match="unknown"):
        mod.check_server_key({SRC.worker: set()}, SRC, DST, LEGACY_ROW, _no_kid)


@pytest.mark.parametrize(
    ("src_names", "dst_names"), [(set(), set()), (set(), NEW), (NEW, set()), (NEW, NEW)]
)
def test_untagged_row_refuses_whatever_the_workers_hold(src_names, dst_names) -> None:
    """PLAN-config-server-key K6 removed the legacy path: no account server opens an untagged row."""
    with pytest.raises(mod.RefusedError, match=r"untagged .* K6 removed the legacy path"):
        _check(src_names, dst_names, LEGACY_ROW)


def test_tagged_row_without_the_key_on_either_worker_refuses() -> None:
    with pytest.raises(mod.RefusedError, match="does not hold ACCOUNT_CONFIG_SERVER_KEY"):
        _check(NEW, set(), "csk1.%s.Zm9v" % ROW_KID)


def test_a_row_not_sealed_under_the_bench_key_refuses() -> None:
    """Each channel holds its own key, so a row sealed under the stable key (any kid but bench's) cannot open on bench."""
    with pytest.raises(
        mod.RefusedError,
        match=r"kid 99999999, not the bench key's kid abcdef12: it would not open on account-bench, and the reseal \(reseal_server_key\) did not seal it",
    ):
        _check(NEW, NEW, "csk1.99999999.Zm9v", _bench(ROW_KID))


def test_a_row_sealed_under_the_bench_key_passes() -> None:
    line = _check(NEW, NEW, "csk1.%s.Zm9v" % ROW_KID, _bench(ROW_KID))
    assert "sealed under the bench key (kid abcdef12)" in line


def test_tagged_row_without_the_bench_key_in_the_environment_names_the_variable_read() -> None:
    with pytest.raises(
        mod.RefusedError, match="bench key is not in the environment.*" + BENCH_KEY_ENV
    ):
        _check(NEW, NEW, "csk1.%s.Zm9v" % ROW_KID, _bench(None))


def test_store_without_a_passphrase_needs_no_kid() -> None:
    assert "no server-recoverable passphrase" in _check(NEW, NEW, None)


def test_config_server_key_id_matches_the_worker_vector() -> None:
    """The same vector private/account/tests/unit/config-server-key.test.ts pins for configServerKeyId."""
    assert mod.config_server_key_id("kid-vector-key") == "9025a7ba"


def test_key_kid_is_the_kid_of_the_environment_key(monkeypatch) -> None:
    monkeypatch.setenv(BENCH_KEY_ENV, "kid-vector-key")
    assert mod.key_kid(paths.repo_root(), DST) == (BENCH_KEY_ENV, "9025a7ba")
    monkeypatch.delenv(BENCH_KEY_ENV)
    assert mod.key_kid(paths.repo_root(), DST) == (BENCH_KEY_ENV, None)


def test_key_kid_names_the_variable_from_the_region_secret_suffix(tmp_path, monkeypatch) -> None:
    """The name comes from regions.json secretSuffix, not from the upper-cased region id."""
    (tmp_path / "regions.json").write_text(
        json.dumps({"regions": [{"id": "eu", "secretSuffix": "EUR"}]}), encoding="utf-8"
    )
    monkeypatch.delenv("ACCOUNT_CONFIG_SERVER_KEY_EUR_STABLE", raising=False)
    assert mod.key_kid(tmp_path, SRC) == ("ACCOUNT_CONFIG_SERVER_KEY_EUR_STABLE", None)


def test_secret_names_reads_the_listing(monkeypatch) -> None:
    def fetch(_method, path, _token, _body=None):
        if DST.worker in path:
            return [{"name": "API_KEY", "type": "secret_text"}]
        return [{"name": "CONFIG_SERVER_KEY", "type": "secret_text"}]

    monkeypatch.setattr(mod.prune, "http_fetch", fetch)
    found = mod.secret_names("tok", "acct", [SRC.worker, DST.worker])
    assert found == {SRC.worker: {"CONFIG_SERVER_KEY"}, DST.worker: {"API_KEY"}}


def test_secret_names_refuses_when_the_listing_fails(monkeypatch) -> None:
    def fetch(_method, _path, _token, _body=None):
        raise mod.prune.ApiError("HTTP 403")

    monkeypatch.setattr(mod.prune, "http_fetch", fetch)
    with pytest.raises(mod.RefusedError, match="could not be read"):
        mod.secret_names("tok", "acct", [SRC.worker, DST.worker])


def test_schema_parity_passes_on_identical_schemas(dbs) -> None:
    (line,) = mod.schema_parity(Sqlite(dbs[0]), Sqlite(dbs[1]))
    assert "all applied on bench" in line


def test_schema_parity_refuses_a_stable_migration_bench_lacks(dbs) -> None:
    src, dst = dbs
    ins(src, "d1_migrations", name="9999_future.sql", applied_at=NOW)
    with pytest.raises(mod.RefusedError, match=r"not applied on bench.*9999_future"):
        mod.schema_parity(Sqlite(src), Sqlite(dst))


def test_schema_parity_refuses_a_stable_column_bench_lacks(dbs) -> None:
    src, dst = dbs
    src.execute("ALTER TABLE config_entries ADD COLUMN future_col text")
    with pytest.raises(mod.RefusedError, match=r"config_entries\.future_col is missing on bench"):
        mod.schema_parity(Sqlite(src), Sqlite(dst))


def test_schema_parity_refuses_a_bench_only_not_null_column_without_default(dbs) -> None:
    src, dst = dbs
    dst.execute("ALTER TABLE config_key_slots ADD COLUMN bench_only text NOT NULL DEFAULT 'x'")
    mod.schema_parity(Sqlite(src), Sqlite(dst))
    with pytest.raises(
        mod.RefusedError,
        match=r"config_key_slots\.bench_only is NOT NULL with no default on bench only",
    ):
        mod.schema_parity(Sqlite(src), NoDefault(dst, "bench_only"))


def test_ends_refuse_a_stable_write_target() -> None:
    src = mod.resolve_end(ROOT, "eu")
    dst = mod.resolve_end(ROOT, "bench")
    assert (src.database, src.bucket, src.jurisdiction) == (
        "account-eu",
        "configs-eu",
        "eu",
    )
    assert (dst.database, dst.bucket, dst.worker) == (
        "account-bench",
        "configs-bench",
        "account-bench",
    )
    mod.check_ends(ROOT, src, dst)
    with pytest.raises(mod.RefusedError, match="the target must be bench"):
        mod.check_ends(ROOT, src, src)
    with pytest.raises(mod.RefusedError, match="must be a stable end"):
        mod.check_ends(ROOT, dst, dst)
    with pytest.raises(mod.RefusedError, match="one region"):
        mod.check_ends(ROOT, src, dataclasses.replace(dst, region="us"))
    with pytest.raises(mod.RefusedError, match="the target must be bench"):
        mod.check_ends(ROOT, src, mod.resolve_end(ROOT, "us"))
    with pytest.raises(mod.RefusedError, match="stable bucket"):
        mod.check_ends(ROOT, src, dataclasses.replace(dst, bucket="configs-us"))
    with pytest.raises(mod.RefusedError, match="stable database"):
        mod.check_ends(ROOT, src, dataclasses.replace(dst, database="account-us"))
    with pytest.raises(mod.RefusedError, match="known region id or bench"):
        mod.resolve_end(ROOT, "mars")


# ---- M3: case A and case B on two sqlite databases --------------------------

STORE_COLS = (
    "id",
    "org_id",
    "sdk_master",
    "server_secret",
    "encrypted_org_passphrase",
    "server_recoverable_org_passphrase",
    "cek_generation",
    "sdk_window_seconds",
)


def _assert_mirrored(src: sqlite3.Connection, dst: sqlite3.Connection, bench_user: str) -> None:
    store_s = rows(src, "SELECT * FROM config_stores")[0]
    store_d = rows(dst, "SELECT * FROM config_stores")[0]
    for col in STORE_COLS:
        assert store_d[col] == store_s[col], col
    assert store_s["require_passkey"] == 1
    assert store_d["require_passkey"] == 0
    slots_s = {r["id"]: r for r in rows(src, "SELECT * FROM config_key_slots")}
    slots_d = rows(dst, "SELECT * FROM config_key_slots ORDER BY id")
    assert sorted(r["method"] for r in slots_d) == ["password", "recovery"]
    for r in slots_d:
        assert r["user_id"] == bench_user
        for col in ("wrapped_cek", "kdf_params", "cek_generation", "config_store_id"):
            assert r[col] == slots_s[r["id"]][col]
    (ident,) = rows(dst, "SELECT * FROM config_user_identities")
    assert ident["user_id"] == bench_user
    assert ident["storage_key_id"] == "SK-1"
    for col in (
        "passkey_credential_id",
        "passkey_public_key",
        "passkey_transports",
        "passkey_device_type",
    ):
        assert ident[col] is None, col
    assert ident["passkey_counter"] == 0
    assert ident["passkey_backed_up"] == 0
    entries = "SELECT * FROM config_entries ORDER BY id"
    assert rows(dst, entries) == rows(src, entries)
    vers = {r["id"]: r for r in rows(dst, "SELECT * FROM config_versions")}
    assert vers[VER_OWNER]["created_by_user_id"] == bench_user
    assert vers[VER_OTHER]["created_by_user_id"] is None
    for vid in (VER_OWNER, VER_OTHER):
        src_v = rows(src, "SELECT * FROM config_versions WHERE id = ?", vid)[0]
        src_v.pop("created_by_user_id")
        got = dict(vers[vid])
        got.pop("created_by_user_id")
        assert got == src_v
    assert rows(dst, "SELECT owner_user_id FROM organizations")[0]["owner_user_id"] == bench_user
    assert [r["user_id"] for r in rows(dst, "SELECT user_id FROM org_memberships")] == [bench_user]
    assert [r["user_id"] for r in rows(dst, "SELECT user_id FROM team_memberships")] == [bench_user]
    assert count(dst, "config_tokens") == 0
    assert rows(dst, "SELECT id FROM users WHERE id = ?", OTHER) == []
    (event,) = rows(dst, "SELECT * FROM event_log")
    assert event["type"] == "config.store.mirrored"
    assert STORE not in event["data"]
    assert rows(dst, "PRAGMA foreign_key_check") == []


def test_case_a_copies_the_operator_with_the_same_id(dbs) -> None:
    src, dst = dbs
    plan = plan_for(src, dst)
    assert plan.case == "A"
    sql = mod.plan_sql(plan)
    assert "OR REPLACE" not in sql
    assert "WRAPPED-PK-zz" not in sql
    assert "WRAPPED-OTHER-zz" not in sql
    apply_sql(dst, sql)
    _assert_mirrored(src, dst, OWNER)
    (u,) = rows(dst, "SELECT * FROM users")
    expected = rows(src, "SELECT * FROM users WHERE id = ?", OWNER)[0]
    assert u == {**expected, **mod.TOTP_CLEARED}
    mod.verify(plan, Sqlite(dst), set())


def _enable_totp(conn: sqlite3.Connection) -> None:
    conn.execute(
        "UPDATE users SET totp_secret = ?, totp_backup_hashes = ?, totp_enabled = 1 WHERE id = ?",
        ("tsk1.abc.xxx", '["h1","h2"]', OWNER),
    )
    conn.commit()


def test_case_a_clears_totp_on_the_copied_operator_and_says_so(dbs) -> None:
    src, dst = dbs
    _enable_totp(src)
    plan = plan_for(src, dst)
    assert plan.case == "A"
    assert any(line.startswith("identity: TOTP cleared") for line in plan.lines)
    assert "tsk1.abc.xxx" not in "\n".join(plan.lines)
    apply_sql(dst, mod.plan_sql(plan))
    (u,) = rows(dst, "SELECT * FROM users")
    assert u["totp_secret"] is None
    assert u["totp_backup_hashes"] is None
    assert u["totp_enabled"] == 0
    source_row = rows(src, "SELECT * FROM users WHERE id = ?", OWNER)[0]
    assert source_row["totp_enabled"] == 1
    for col, value in source_row.items():
        if col not in mod.TOTP_CLEARED:
            assert u[col] == value, col
    assert count(dst, "config_key_slots") == 2
    assert count(dst, "organizations") == 1


def test_case_b_leaves_the_bench_users_totp_alone(dbs) -> None:
    src, dst = dbs
    _enable_totp(src)
    user(dst, BENCH_USER, EMAIL)
    dst.execute(
        "UPDATE users SET totp_secret = 'tsk1.bench.own', totp_enabled = 1 WHERE id = ?",
        (BENCH_USER,),
    )
    dst.commit()
    plan = plan_for(src, dst)
    assert plan.case == "B"
    assert not any("TOTP cleared" in line for line in plan.lines)
    apply_sql(dst, mod.plan_sql(plan))
    (u,) = rows(dst, "SELECT totp_secret, totp_enabled FROM users")
    assert u == {"totp_secret": "tsk1.bench.own", "totp_enabled": 1}


def test_case_b_remaps_the_operator_to_the_bench_user(dbs) -> None:
    src, dst = dbs
    user(dst, BENCH_USER, EMAIL)
    dst.commit()
    plan = plan_for(src, dst)
    assert plan.case == "B"
    assert plan.rows("users") == []
    assert any("case B" in line and mod.prefix(BENCH_USER) in line for line in plan.lines)
    sql = mod.plan_sql(plan)
    assert OWNER not in sql
    apply_sql(dst, sql)
    _assert_mirrored(src, dst, BENCH_USER)
    assert [r["id"] for r in rows(dst, "SELECT id FROM users")] == [BENCH_USER]
    mod.verify(plan, Sqlite(dst), set())


def test_require_passkey_off_on_stable_is_kept(tmp_path) -> None:
    src = build_db(tmp_path / "s.sqlite")
    dst = build_db(tmp_path / "d.sqlite")
    seed_stable(src, require_passkey=0)
    plan = plan_for(src, dst)
    assert not plan.require_passkey_reset
    assert not any("require_passkey" in line for line in plan.lines)


def test_a_collision_at_write_time_aborts_with_nothing_written(dbs) -> None:
    src, dst = dbs
    plan = plan_for(src, dst)
    # A row lands on bench between the plan and the write: plain INSERT fails and the batch writes nothing.
    bench_org(dst, "bench-org-0009", "bench-cust-9")
    ins(
        dst,
        "teams",
        id=TEAM,
        org_id="bench-org-0009",
        name="t",
        slug="t",
        created_at=NOW,
        updated_at=NOW,
    )
    dst.commit()
    with pytest.raises(sqlite3.IntegrityError):
        apply_sql(dst, mod.plan_sql(plan))
    assert count(dst, "config_stores") == 0
    assert count(dst, "users") == 0
    assert count(dst, "organizations") == 1


def test_verify_catches_a_differing_row(dbs) -> None:
    src, dst = dbs
    plan = plan_for(src, dst)
    apply_sql(dst, mod.plan_sql(plan))
    dst.execute("UPDATE config_key_slots SET wrapped_cek = 'tampered' WHERE method = 'password'")
    with pytest.raises(mod.RefusedError, match="differs after the write in wrapped_cek"):
        mod.verify(plan, Sqlite(dst), set())


def test_rollback_sql_undoes_the_mirror(dbs) -> None:
    src, dst = dbs
    plan = plan_for(src, dst)
    apply_sql(dst, mod.plan_sql(plan))
    apply_sql(dst, mod.rollback_sql(plan))
    for table in mod.TABLE_ORDER:
        assert count(dst, table) == 0, table


# ---- reuse on match, refuse on conflict (the identity tables) ---------------

CLONE_ORDER = (
    ("users", "id = ?", OWNER),
    ("organizations", "id = ?", ORG),
    ("subscriptions", "id = ?", SUB),
    ("org_memberships", "id = ?", "om-owner-0001"),
    ("teams", "id = ?", TEAM),
    ("team_memberships", "id = ?", "tm-owner-0001"),
)


def clone_identity(src: sqlite3.Connection, dst: sqlite3.Connection, tables: set[str]) -> None:
    """Copy the operator's identity rows of `tables` from stable to bench under the same ids, as an bench D1 once cloned from stable holds them."""
    for table, where, value in CLONE_ORDER:
        if table in tables:
            (row,) = rows(src, mod.q("SELECT * FROM @T@ WHERE ", t=mod.ident(table)) + where, value)
            ins(dst, table, **row)
    dst.commit()


ALL_IDENTITY = {t for t, _, _ in CLONE_ORDER}


def test_identity_rows_matching_on_bench_are_reused_not_written(dbs) -> None:
    src, dst = dbs
    clone_identity(src, dst, ALL_IDENTITY)
    before = {
        t: rows(dst, mod.q("SELECT * FROM @T@ ORDER BY id", t=mod.ident(t))) for t in ALL_IDENTITY
    }
    plan = plan_for(src, dst)
    assert plan.case == "B"
    assert plan.target_user_id == OWNER
    for table in ALL_IDENTITY:
        assert plan.rows(table) == [], table
    assert sorted(plan.reused) == sorted(
        [("users", OWNER), ("organizations", ORG), ("subscriptions", SUB),
         ("org_memberships", "om-owner-0001"), ("teams", TEAM), ("team_memberships", "tm-owner-0001")]
    )  # fmt: skip
    text = "\n".join(plan.lines)
    assert (
        "reused on bench (never updated): users 1, organizations 1, subscriptions 1, "
        "org_memberships 1, teams 1, team_memberships 1" in text
    )
    sql = mod.plan_sql(plan)
    for table in ALL_IDENTITY:
        assert "INSERT INTO %s " % mod.ident(table) not in sql
    apply_sql(dst, sql)
    after = {
        t: rows(dst, mod.q("SELECT * FROM @T@ ORDER BY id", t=mod.ident(t))) for t in ALL_IDENTITY
    }
    assert after == before
    assert count(dst, "config_stores") == 1
    assert rows(dst, "PRAGMA foreign_key_check") == []
    mod.verify(plan, Sqlite(dst), set())


MISMATCHES = [
    (
        "organizations",
        "owner_user_id",
        "UPDATE organizations SET owner_user_id = 'someone-else-0001'",
    ),
    ("subscriptions", "org_id", "UPDATE subscriptions SET org_id = 'someone-else-0001'"),
    ("org_memberships", "user_id", "UPDATE org_memberships SET user_id = 'someone-else-0001'"),
    ("teams", "slug", "UPDATE teams SET slug = 'renamed-slug'"),
    ("team_memberships", "user_id", "UPDATE team_memberships SET user_id = 'someone-else-0001'"),
]


@pytest.mark.parametrize(
    ("table", "column", "doctor"), MISMATCHES, ids=[m[0] + "." + m[1] for m in MISMATCHES]
)
def test_a_mismatched_identity_column_refuses_naming_table_and_column(
    dbs, table, column, doctor
) -> None:
    src, dst = dbs
    clone_identity(src, dst, ALL_IDENTITY)
    dst.execute("PRAGMA foreign_keys = OFF")
    dst.execute(doctor)
    dst.commit()
    with pytest.raises(mod.RefusedError) as caught:
        plan_for(src, dst)
    message = str(caught.value)
    assert message.startswith(CONFLICT)
    assert "%s row " % table in message
    assert column in message.split("%s row " % table, 1)[1]
    for value in ("someone-else-0001", "cust-other-0001", "renamed-slug", CUST, OWNER):
        assert value not in message
    assert count(dst, "config_stores") == 0


def test_a_unique_key_held_under_another_id_refuses(dbs) -> None:
    src, dst = dbs
    clone_identity(src, dst, {"users", "organizations"})
    ins(
        dst,
        "org_memberships",
        id="om-bench-other-id",
        org_id=ORG,
        user_id=OWNER,
        role="root",
        joined_at=NOW,
    )
    dst.commit()
    with pytest.raises(
        mod.RefusedError, match=r"org_memberships \(org_id, user_id\) is held by another bench row"
    ):
        plan_for(src, dst)


def test_a_mix_of_reused_and_inserted_identity_rows(dbs) -> None:
    src, dst = dbs
    clone_identity(src, dst, {"users", "organizations", "subscriptions", "org_memberships"})
    plan = plan_for(src, dst)
    assert {t for t, _ in plan.reused} == {
        "users",
        "organizations",
        "subscriptions",
        "org_memberships",
    }
    assert [r["id"] for r in plan.rows("teams")] == [TEAM]
    assert [r["id"] for r in plan.rows("team_memberships")] == ["tm-owner-0001"]
    assert plan.rows("organizations") == []
    text = "\n".join(plan.lines)
    assert "teams 1, team_memberships 1" in text
    assert (
        "reused on bench (never updated): users 1, organizations 1, subscriptions 1, org_memberships 1"
        in text
    )
    apply_sql(dst, mod.plan_sql(plan))
    assert count(dst, "teams") == 1
    assert count(dst, "organizations") == 1
    assert rows(dst, "PRAGMA foreign_key_check") == []
    mod.verify(plan, Sqlite(dst), set())


def test_rollback_deletes_only_inserted_rows_and_keeps_reused_ones(dbs) -> None:
    src, dst = dbs
    clone_identity(src, dst, {"users", "organizations", "subscriptions", "org_memberships"})
    kept = {
        t: rows(dst, mod.q("SELECT * FROM @T@", t=mod.ident(t)))
        for t in ("users", "organizations", "subscriptions", "org_memberships")
    }
    plan = plan_for(src, dst)
    rollback = mod.rollback_sql(plan)
    for table, rid in plan.reused:
        assert "'%s'" % rid not in rollback.replace(
            mod.q("DELETE FROM config_stores WHERE id = @ID@;", id=mod.lit(STORE)), ""
        ), table
    apply_sql(dst, mod.plan_sql(plan))
    apply_sql(dst, rollback)
    for table, before in kept.items():
        assert rows(dst, mod.q("SELECT * FROM @T@", t=mod.ident(table))) == before, table
    for table in ("config_stores", "config_entries", "config_versions", "config_key_slots",
                  "config_user_identities", "teams", "team_memberships", "event_log"):  # fmt: skip
        assert count(dst, table) == 0, table


def test_a_reused_subscription_not_live_on_bench_is_noted(dbs) -> None:
    src, dst = dbs
    clone_identity(src, dst, {"users", "organizations", "subscriptions"})
    dst.execute("UPDATE subscriptions SET status = 'cancelled' WHERE id = ?", (SUB,))
    dst.commit()
    plan = plan_for(src, dst)
    assert ("subscriptions", SUB) in plan.reused
    assert any(
        "subscriptions: reused %s is cancelled on bench (not live)" % mod.prefix(SUB) in line
        for line in plan.lines
    )
    apply_sql(dst, mod.plan_sql(plan))
    assert rows(dst, "SELECT status FROM subscriptions")[0]["status"] == "cancelled"


def test_bench_subscriptions_of_the_customer_without_the_org_refuse(dbs) -> None:
    src, dst = dbs
    ins(dst, "subscriptions", id="sub-bench-stray-0001", customer_id=CUST, type="trial", status="active",
        max_activations=1, created_at=NOW, updated_at=NOW)  # fmt: skip
    dst.commit()
    with pytest.raises(mod.RefusedError, match=r"subscriptions \(customer_id\) has 1 bench row"):
        plan_for(src, dst)


# ---- M4: the apply path against a fake wrangler -----------------------------------

FAKE_WRANGLER = r"""#!/usr/bin/env python3
import json, os, pathlib, shutil, sqlite3, sys
argv = sys.argv[1:]
with open(os.environ["FAKE_LOG"], "a") as f:
    # two filler words keep the logged argv indices of the old `npx --no-install wrangler` prefix
    f.write(json.dumps(["wrangler", "-", "-"] + argv) + "\n")
args = argv
def opt(name):
    return args[args.index(name) + 1]
dbdir = pathlib.Path(os.environ["FAKE_DB_DIR"])
if args[:2] == ["d1", "time-travel"]:
    if os.environ.get("FAKE_NO_BOOKMARK"):
        sys.exit(1)
    print(json.dumps({"bookmark": "00000001-00000002-00000003-0123456789abcdef"}))
    sys.exit(0)
if args[:2] == ["d1", "execute"]:
    conn = sqlite3.connect(dbdir / (args[2] + ".sqlite"))
    conn.execute("PRAGMA synchronous = OFF")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    if "--file" in args:
        if os.environ.get("FAKE_FILE_FAIL"):
            sys.stderr.write(os.environ.get("FAKE_FILE_ERR", "D1_ERROR: simulated") + "\n")
            sys.exit(1)
        try:
            conn.executescript("BEGIN;\n" + open(opt("--file")).read() + "COMMIT;\n")
        except sqlite3.Error as exc:
            conn.rollback()
            sys.stderr.write("D1_ERROR: %s\n" % exc)
            sys.exit(1)
        print(json.dumps([{"success": True, "results": []}]))
        sys.exit(0)
    out = []
    for stmt in [s for s in opt("--command").split(";") if s.strip()]:
        out.append({"success": True, "results": [dict(r) for r in conn.execute(stmt).fetchall()]})
    print(json.dumps(out))
    sys.exit(0)
if args[:2] == ["r2", "object"]:
    verb, path = args[2], args[3]
    bucket, key = path.split("/", 1)
    if "--jurisdiction" in args:
        bucket = opt("--jurisdiction") + "__" + bucket
    obj = pathlib.Path(os.environ["FAKE_R2_DIR"]) / bucket / key
    if verb == "get":
        if os.environ.get("FAKE_R2_GET_FAIL"):
            sys.stderr.write(os.environ.get("FAKE_R2_GET_ERR", "Authentication error [code: 10000]") + "\n")
            sys.exit(1)
        if not obj.is_file():
            sys.stderr.write("The specified key does not exist.\n")
            sys.exit(1)
        shutil.copyfile(obj, opt("--file"))
    elif verb == "put":
        obj.parent.mkdir(parents=True, exist_ok=True)
        data = open(opt("--file"), "rb").read()
        if os.environ.get("FAKE_R2_CORRUPT"):
            data += b"!"
        obj.write_bytes(data)
    sys.exit(0)
sys.exit(2)
"""


@pytest.fixture
def fake(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, dbs) -> dict:
    for conn in dbs:
        conn.close()
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    # `wrangler.require` returns the absolute path of the wrangler it found (npx reads no PATH); the Pytest lane
    # installs no workers/account node_modules, so the fake is the `wrangler` on PATH and is run by that path.
    stub = bin_dir / "wrangler"
    stub.write_text(FAKE_WRANGLER, encoding="utf-8")
    stub.chmod(stub.stat().st_mode | stat.S_IXUSR)
    # A seeded checkout has a real workers/account install, which `binary` prefers over PATH and would reach Cloudflare.
    monkeypatch.setattr(mod.wrangler_cmd, "local_binary", lambda _cwd: None)
    r2 = tmp_path / "r2"
    for key, data in BLOBS.items():
        obj = r2 / "eu__configs-eu" / key
        obj.parent.mkdir(parents=True, exist_ok=True)
        obj.write_bytes(data)
    log = tmp_path / "calls.jsonl"
    log.write_text("", encoding="utf-8")
    monkeypatch.setenv("PATH", str(bin_dir) + os.pathsep + os.environ["PATH"])
    monkeypatch.setenv("FAKE_LOG", str(log))
    monkeypatch.setenv("FAKE_DB_DIR", str(tmp_path))
    monkeypatch.setenv("FAKE_R2_DIR", str(r2))
    monkeypatch.setenv("CF_MANAGEMENT_TOKEN", "cf-token-secret-value")
    for name in ("CF_GLOBAL_API_KEY", "CF_EMAIL", "REDIACC_BWS_PROFILES"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(mod, "secret_names", lambda _t, _a, workers: {w: set(NEW) for w in workers})
    # The row is sealed under kid abcdef12; both targets read it back as their own key's kid.
    monkeypatch.setattr(mod, "key_kid", lambda _root, _end: (BENCH_KEY_ENV, ROW_KID))
    return {"log": log, "r2": r2, "dir": tmp_path}


def _calls(log: pathlib.Path) -> list[list]:
    return [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]


def _db(fake: dict, name: str) -> sqlite3.Connection:
    return connect(fake["dir"] / (name + ".sqlite"))


BASE = ["--from", "eu", "--to", "bench"]


def _apply_argv(fake: dict) -> list[str]:
    return [
        *BASE,
        "--store",
        STORE,
        "--apply",
        "--i-understand-bench-write",
        "--out-dir",
        str(fake["dir"] / "out"),
    ]


def _kind(call: list) -> str:
    if "time-travel" in call:
        return "bookmark"
    if call[3:5] == ["r2", "object"]:
        return "r2-" + call[5]
    if "--file" in call:
        return "file"
    return "read"


def test_dry_run_reads_only(fake, capsys) -> None:
    assert mod.main([*BASE, "--store", STORE]) == 0
    kinds = {_kind(c) for c in _calls(fake["log"])}
    # The bench-object probe is a read-only get; nothing is put, bookmarked or written.
    assert kinds == {"read", "r2-get"}
    out = capsys.readouterr()
    text = out.out + out.err
    assert "r2: none of the 4 object(s) exists on configs-bench yet" in text
    assert "dry run: nothing written" in text
    for secret in [*NEVER_SHOWN, "cf-token-secret-value"]:
        assert secret not in text
    assert count(_db(fake, "account-bench"), "config_stores") == 0


def test_apply_takes_the_bookmark_first_then_r2_then_one_file(fake, capsys) -> None:
    assert mod.main(_apply_argv(fake)) == 0
    calls = _calls(fake["log"])
    kinds = [_kind(c) for c in calls]
    writes = [k for k in kinds if k not in ("read", "r2-get")]
    assert writes[0] == "bookmark"
    assert kinds.index("bookmark") < kinds.index("r2-put") < kinds.index("file")
    assert kinds.count("file") == 1
    assert kinds.count("r2-put") == len(BLOBS)
    for c in calls:
        if _kind(c) == "r2-put":
            assert c[6].startswith("configs-bench/")
            assert "--jurisdiction" not in c
            assert c[c.index("--config") + 1] == "wrangler.bench-eu.toml"
            assert "--remote" in c
        if _kind(c) == "file":
            assert c[5] == "account-bench"
            assert "--remote" in c
    for key, data in BLOBS.items():
        assert (fake["r2"] / "configs-bench" / key).read_bytes() == data
    _assert_mirrored(_db(fake, "account-eu"), _db(fake, "account-bench"), OWNER)
    out = fake["dir"] / "out"
    assert (out / "rollback.sh").is_file()
    assert not (out / "insert.sql").exists()
    assert (out / "rollback.sql").stat().st_mode & 0o777 == 0o600
    sh = (out / "rollback.sh").read_text(encoding="utf-8")
    assert sh.count("r2 object delete configs-bench/") == len(BLOBS)
    assert " configs-eu/" not in sh
    assert "--jurisdiction" not in sh
    assert "--config wrangler.bench-eu.toml" in sh
    text = capsys.readouterr()
    shown = text.out + text.err
    assert (
        "time-travel restore account-bench --bookmark=00000001-00000002-00000003-0123456789abcdef"
        in shown
    )
    assert "verified:" in shown
    for secret in [*NEVER_SHOWN, "cf-token-secret-value"]:
        assert secret not in shown


def test_no_bookmark_writes_nothing(fake, monkeypatch) -> None:
    monkeypatch.setenv("FAKE_NO_BOOKMARK", "1")
    assert mod.main(_apply_argv(fake)) == 1
    kinds = {_kind(c) for c in _calls(fake["log"])}
    assert "r2-put" not in kinds
    assert "file" not in kinds


def test_r2_read_back_mismatch_stops_before_d1(fake, monkeypatch) -> None:
    monkeypatch.setenv("FAKE_R2_CORRUPT", "1")
    assert mod.main(_apply_argv(fake)) == 1
    assert "file" not in {_kind(c) for c in _calls(fake["log"])}
    assert count(_db(fake, "account-bench"), "config_stores") == 0


def test_bad_arguments_touch_nothing(fake) -> None:
    assert mod.main([*BASE, "--store", STORE, "--apply"]) == 2
    assert (
        mod.main([*BASE, "--store", STORE, "--apply", "--dry-run", "--i-understand-bench-write"])
        == 2
    )
    assert mod.main(BASE) == 2
    assert mod.main(["--from", "bench", "--to", "eu", "--store", STORE]) == 1
    assert _calls(fake["log"]) == []


def test_list_stores_is_read_only(fake, capsys) -> None:
    assert mod.main([*BASE, "--list-stores"]) == 0
    (call,) = _calls(fake["log"])
    assert call[5] == "account-eu"
    text = capsys.readouterr()
    assert mod.prefix(STORE) in text.out + text.err
    assert STORE not in text.out + text.err


def test_a_minted_token_is_destroyed_in_finally_when_the_write_fails(fake, monkeypatch) -> None:
    monkeypatch.delenv("CF_MANAGEMENT_TOKEN")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "gk")
    monkeypatch.setenv("CF_EMAIL", "ops@example.com")
    minted = cf_auth.Auth(token="minted-token-value", created=True)
    seen: dict[str, object] = {}

    def resolve_scoped(purpose, *_args, **_kwargs):
        seen["purpose"] = purpose
        return minted

    monkeypatch.setattr(cf_auth, "resolve_scoped", resolve_scoped)
    monkeypatch.setattr(cf_auth, "await_propagation", lambda _auth: 0.0)
    monkeypatch.setattr(cf_auth, "self_destruct", lambda auth: seen.setdefault("destroyed", auth))
    monkeypatch.setenv("FAKE_FILE_FAIL", "1")
    assert mod.main(_apply_argv(fake)) == 1
    assert seen["purpose"] == "mirror-config-store"
    assert seen["destroyed"] is minted
    assert "file" in {_kind(c) for c in _calls(fake["log"])}


@pytest.mark.usefixtures("fake")
def test_a_supplied_token_is_not_destroyed(monkeypatch) -> None:
    called: list[typing.Any] = []
    monkeypatch.setattr(cf_auth, "self_destruct", called.append)
    assert mod.main([*BASE, "--list-stores"]) == 0
    assert called == []


# ---- M5: wiring --------------------------------------------------------------


def test_cf_auth_group_and_secret_supply_consumer_are_wired() -> None:
    assert cf_auth.SCOPED_GROUPS["mirror-config-store"] == (
        "D1 Write",
        "Workers R2 Storage Write",
        "Workers Scripts Read",
    )
    spec = json.loads((ROOT / ".ci" / "config" / "secret-supply.json").read_text(encoding="utf-8"))
    consumer = spec["consumers"]["mirror-config-store"]
    assert consumer["required"] == ["CLOUDFLARE_JOB_MIRROR_CONFIG_STORE_TOKEN > CF_JOB_TOKEN"]
    # Review 6247005b.2: a csk1 row makes check_server_key read the target's own key.
    assert (
        "ACCOUNT_CONFIG_SERVER_KEY_BENCH_EU > ACCOUNT_CONFIG_SERVER_KEY_BENCH"
        in consumer["optional"]
    )
    assert mod.PURPOSE == mod.PROFILE == "mirror-config-store"
    assert "python3 -m rediacc_ci.ops.mirror_config_store --from eu --to bench" in (
        mod.__doc__ or ""
    )


def test_read_source_resolves_the_listed_prefix(dbs) -> None:
    source = mod.read_source(Sqlite(dbs[0]), mod.prefix(STORE), NOW)
    assert source["store"]["id"] == STORE


def test_an_ambiguous_prefix_refuses(dbs) -> None:
    src = dbs[0]
    # One store per org is a unique index, so the second store with this prefix belongs to another org.
    bench_org(src, "org-other", "cus_other")
    ins(src, "config_stores", id=mod.prefix(STORE) + "-second-store", org_id="org-other", sdk_master="m",
        server_secret="s", encrypted_org_passphrase="e", created_at=NOW, updated_at=NOW)  # fmt: skip
    with pytest.raises(mod.RefusedError, match="matches 2 stores on the source"):
        mod.read_source(Sqlite(src), mod.prefix(STORE), NOW)
    # The full id still names exactly one store.
    assert mod.read_source(Sqlite(src), STORE, NOW)["store"]["id"] == STORE


@pytest.mark.parametrize("typed", ["store_00", "STORE000"])
def test_a_prefix_is_exact_and_case_sensitive(dbs, typed) -> None:
    # LIKE would read `_` as a wildcard and ignore case, so each of these resolved to STORE before; `%` never passes the id pattern.
    with pytest.raises(mod.RefusedError, match="does not exist on the source"):
        mod.read_source(Sqlite(dbs[0]), typed, NOW)


def test_wrangler_json_error_shows_its_message_not_the_closing_brace() -> None:
    out = '{\n  "error": {\n    "text": "D1_ERROR: no such column: foo",\n    "notes": [{"text": "at offset 7"}]\n  }\n}\n'
    assert mod._wrangler_error(out) == "D1_ERROR: no such column: foo | at offset 7"
    assert mod._wrangler_error("plain failure\n") == "plain failure"


def test_wrangler_json_error_survives_a_banner_holding_a_brace() -> None:
    out = 'Using config {wrangler.bench-eu.toml}\n{\n  "error": {"text": "D1_ERROR: boom"}\n}\n'
    assert mod._wrangler_error(out) == "D1_ERROR: boom"


@pytest.mark.parametrize("notes", ["7", '"a string"', "null", '{"text": "x"}'])
def test_wrangler_json_error_tolerates_notes_that_are_not_a_list(notes) -> None:
    out = '{"error": {"text": "D1_ERROR: boom", "notes": %s}}' % notes
    assert mod._wrangler_error(out) == "D1_ERROR: boom"


def test_a_failed_write_never_shows_a_secret(tmp_path) -> None:
    wrangler = mod.Wrangler(tmp_path, {})
    wrangler.mask = ["SERVER-SECRET-VALUE-zz", "WRAPPED-PW-zz"]
    wrangler.redact = [STORE]
    echoed = 'D1_ERROR: UNIQUE constraint failed: INSERT INTO "config_stores" VALUES (\'SERVER-SECRET-VALUE'
    assert "SERVER-SECRET" not in wrangler._shown(echoed)
    assert "withheld" in wrangler._shown(echoed)
    shown = wrangler._shown('{"error": {"text": "bad slot WRAPPED-PW-zz in store %s"}}' % STORE)
    assert "WRAPPED-PW-zz" not in shown
    assert "<redacted>" in shown
    assert STORE not in shown
    assert mod.prefix(STORE) in shown


def test_secret_values_cover_the_store_the_operator_and_every_slot(dbs) -> None:
    values = set(mod.secret_values(mod.read_source(Sqlite(dbs[0]), STORE, NOW)))
    assert set(SECRETS.values()) <= values
    assert set(WRAPPED.values()) | {"WRAPPED-OTHER-zz"} <= values
    assert {EMAIL, EMAIL_HASH, "PWHASH-zz"} <= values


def test_a_failed_write_echoing_sql_prints_no_secret(fake, monkeypatch, capsys) -> None:
    monkeypatch.setenv("FAKE_FILE_FAIL", "1")
    monkeypatch.setenv(
        "FAKE_FILE_ERR", "D1_ERROR: INSERT INTO config_stores VALUES ('SERVER-SECRET-VALUE-zz')"
    )
    assert mod.main(_apply_argv(fake)) == 1
    text = capsys.readouterr()
    for secret in NEVER_SHOWN:
        assert secret not in text.out + text.err
    assert "withheld" in text.out + text.err


def test_write_private_creates_the_file_with_its_mode_from_the_first_byte(
    tmp_path, monkeypatch
) -> None:
    seen = []
    real_open = os.open

    def spy(path, flags, mode=0o777, **kwargs):
        seen.append(mode)
        return real_open(path, flags, mode, **kwargs)

    monkeypatch.setattr(mod.os, "open", spy)
    old = os.umask(0)
    try:
        mod.write_private(tmp_path / "insert.sql", "secret", 0o600)
    finally:
        os.umask(old)
    assert seen == [0o600]
    assert (tmp_path / "insert.sql").stat().st_mode & 0o777 == 0o600
    (tmp_path / "wide").write_text("x", encoding="utf-8")
    (tmp_path / "wide").chmod(0o644)
    mod.write_private(tmp_path / "wide", "secret", 0o600)
    assert (tmp_path / "wide").stat().st_mode & 0o777 == 0o600


def test_rollback_sh_quotes_and_uses_an_absolute_sql_path(dbs, tmp_path, monkeypatch) -> None:
    plan = plan_for(*dbs)
    monkeypatch.chdir(tmp_path)
    sh = mod.rollback_sh(plan, DST, mod.pathlib.Path("out dir/rollback.sql"))
    (d1_line,) = [ln for ln in sh.splitlines() if " d1 execute " in ln]
    words = shlex.split(d1_line)
    assert words[words.index("--file") + 1] == str(tmp_path / "out dir" / "rollback.sql")


def test_an_object_already_on_bench_refuses_before_any_write(fake, capsys) -> None:
    key = KEYS[0]
    obj = fake["r2"] / "configs-bench" / key
    obj.parent.mkdir(parents=True, exist_ok=True)
    obj.write_bytes(b"pre-existing")
    assert mod.main(_apply_argv(fake)) == 1
    kinds = {_kind(c) for c in _calls(fake["log"])}
    assert not kinds & {"bookmark", "r2-put", "file"}
    assert obj.read_bytes() == b"pre-existing"
    text = capsys.readouterr()
    assert "already holds 1 of the 4 object(s)" in text.out + text.err


def test_an_unclassifiable_r2_probe_refuses(fake, monkeypatch) -> None:
    monkeypatch.setenv("FAKE_R2_GET_FAIL", "1")
    assert mod.main([*BASE, "--store", STORE]) == 1
    assert not {_kind(c) for c in _calls(fake["log"])} & {"r2-put", "file"}


def test_a_missing_bench_bucket_refuses_instead_of_reading_as_absent(
    fake, monkeypatch, capsys
) -> None:
    monkeypatch.setenv("FAKE_R2_GET_FAIL", "1")
    monkeypatch.setenv("FAKE_R2_GET_ERR", "The specified bucket does not exist. [code: 10006]")
    assert mod.main([*BASE, "--store", STORE]) == 1
    assert not {_kind(c) for c in _calls(fake["log"])} & {"r2-put", "file"}
    text = capsys.readouterr()
    assert "bucket configs-bench does not exist" in text.out + text.err


def test_a_short_secret_is_masked_as_a_whole_token_only(dbs) -> None:
    """Review 73939061.1: a 3-character secret stays hidden, and a 1-character value no longer redacts every matching character."""
    source = mod.read_source(Sqlite(dbs[0]), STORE, NOW)
    source["operator"]["totp_secret"] = "k9Z"
    source["operator"]["password_salt"] = "1"
    values = mod.secret_values(source)
    assert {"k9Z", "1"} <= set(values)
    assert "" not in values
    w = mod.Wrangler.__new__(mod.Wrangler)
    w.mask, w.redact = values, []
    shown = w._shown("failed: k9Z rejected; 10 rows, code 1")
    assert "k9Z" not in shown
    assert "10 rows" in shown
    assert shown.endswith("code <redacted>")


def test_a_legacy_key_name_on_both_workers_still_checks_the_kid() -> None:
    names = {"CONFIG_SERVER_KEY"} | NEW
    with pytest.raises(mod.RefusedError, match="not the bench key's kid abcdef12"):
        _check(names, names, "csk1.99999999.Zm9v", _bench(ROW_KID))


def test_read_source_tolerates_a_source_without_the_newest_tables(dbs) -> None:
    dbs[0].execute("DROP TABLE config_executor_grants")
    dbs[0].commit()
    source = mod.read_source(Sqlite(dbs[0]), STORE, NOW)
    assert source["store"]["id"] == STORE


def test_bench_billing_ids_differ_and_the_identity_rows_are_still_reused(dbs) -> None:
    """Bench bills through a separate Stripe account, so the same org and subscription carry another customer_id there."""
    src, dst = dbs
    clone_identity(src, dst, ALL_IDENTITY)
    dst.execute("PRAGMA foreign_keys = OFF")
    dst.execute("UPDATE organizations SET customer_id = 'cust-bench-0001'")
    dst.execute("UPDATE subscriptions SET customer_id = 'cust-bench-0001'")
    dst.commit()
    plan = plan_for(src, dst)
    assert not plan.rows("organizations")
    assert not plan.rows("subscriptions")


# ---- bench as a target -------------------------------------------------------

BENCH = mod.End(
    "bench",
    "bench",
    "eu",
    "wrangler.bench-eu.toml",
    "account-bench",
    "configs-bench",
    "",
    "account-bench",
    BENCH_HOST,
)
BENCH_KEY_ENV = "ACCOUNT_CONFIG_SERVER_KEY_BENCH"
BENCH_KID = "bbbbbbbb"
SRC_RP = dataclasses.replace(SRC, rp_id=EU_HOST)


def test_bench_resolves_from_its_own_wrangler_config() -> None:
    """regions.json does not list bench: its database, bucket, Worker, REGION and RP ID come from wrangler.bench-eu.toml."""
    assert mod.resolve_end(ROOT, "bench") == BENCH
    src = mod.resolve_end(ROOT, "eu")
    assert src == SRC_RP
    mod.check_ends(ROOT, src, BENCH)
    with pytest.raises(mod.RefusedError, match="must be a stable end"):
        mod.check_ends(ROOT, BENCH, BENCH)
    with pytest.raises(mod.RefusedError, match="one region"):
        mod.check_ends(ROOT, mod.resolve_end(ROOT, "us"), BENCH)
    with pytest.raises(mod.RefusedError, match="stable bucket"):
        mod.check_ends(ROOT, src, dataclasses.replace(BENCH, bucket="configs-eu"))
    with pytest.raises(mod.RefusedError, match="stable database"):
        mod.check_ends(ROOT, src, dataclasses.replace(BENCH, database="account-eu"))
    with pytest.raises(mod.RefusedError, match="names no Worker"):
        mod.check_ends(ROOT, src, dataclasses.replace(BENCH, worker=""))
    with pytest.raises(mod.RefusedError, match="known region id or bench"):
        mod.resolve_end(ROOT, "eu-bench")


def bench_plan(src: sqlite3.Connection, dst: sqlite3.Connection) -> mod.Plan:
    source = mod.read_source(Sqlite(src), STORE, NOW)
    target = mod.read_target(Sqlite(dst), source)
    return mod.build_plan(source, target, SRC_RP, BENCH, NOW, "evt0000000000001")


def test_a_bench_plan_names_bench_and_both_rp_ids(dbs) -> None:
    plan = bench_plan(*dbs)
    text = "\n".join(plan.lines)
    assert "mirror eu -> bench" in text
    assert "require_passkey: 1 on eu, written 0 on bench (bench is password/recovery only)" in text
    assert (
        "passkeys do not carry over: WebAuthn RP ID %s on eu, %s on bench" % (EU_HOST, BENCH_HOST)
        in text
    )
    assert "r2: 4 object(s) configs-eu -> configs-bench (no jurisdiction)" in text
    assert "customer_id copied from eu as it is" in text
    assert all(r["passkey_credential_id"] is None for r in plan.rows("config_user_identities"))
    assert {r["method"] for r in plan.rows("config_key_slots")} == {"password", "recovery"}
    for secret in [*NEVER_SHOWN, STORE, ORG, OWNER, CUST]:
        assert secret not in text


def test_bench_customer_ids_are_not_compared_and_the_rows_are_reused(dbs) -> None:
    """Bench runs without Stripe, so a reused org may carry a bench customer_id; it is noted, never compared."""
    src, dst = dbs
    clone_identity(src, dst, ALL_IDENTITY)
    dst.execute("PRAGMA foreign_keys = OFF")
    dst.execute("UPDATE organizations SET customer_id = 'cust-bench-0001'")
    dst.execute("UPDATE subscriptions SET customer_id = 'cust-bench-0001'")
    dst.commit()
    plan = bench_plan(src, dst)
    assert not plan.rows("organizations")
    assert not plan.rows("subscriptions")
    text = "\n".join(plan.lines)
    assert "reused on bench (never updated): users 1, organizations 1" in text
    assert "organizations: reused %s carries its own bench customer_id" % mod.prefix(ORG) in text
    assert "customer_id copied from" not in text
    assert "cust-bench-0001" not in text


def test_bench_conflicts_name_bench(dbs) -> None:
    src, dst = dbs
    bench_org(dst, ORG, "other-cust-1")
    with pytest.raises(
        mod.RefusedError,
        match=r"bench holds identity rows that conflict with this copy: organizations row",
    ):
        bench_plan(src, dst)


def test_bench_schema_parity_names_bench(dbs) -> None:
    src, dst = dbs
    assert "all applied on bench" in mod.schema_parity(Sqlite(src), Sqlite(dst), "bench")[0]
    ins(src, "d1_migrations", name="9999_future.sql", applied_at=NOW)
    with pytest.raises(mod.RefusedError, match=r"not applied on bench.*deploy bench first"):
        mod.schema_parity(Sqlite(src), Sqlite(dst), "bench")


def _bench_check(src_names: set[str], dst_names: set[str], value: object, kid=_no_kid) -> str:
    return mod.check_server_key(
        {SRC.worker: src_names, BENCH.worker: dst_names}, SRC, BENCH, value, kid
    )


def _bench_kid() -> tuple[str, str | None]:
    return BENCH_KEY_ENV, BENCH_KID


def test_bench_server_key_checks_read_the_bench_worker_and_key() -> None:
    with pytest.raises(mod.RefusedError, match=r"untagged .* hand account-bench a store"):
        _bench_check(NEW, NEW, LEGACY_ROW)
    line = _bench_check(NEW, NEW, "csk1.%s.Zm9v" % BENCH_KID, _bench_kid)
    assert "sealed under the bench key (kid bbbbbbbb)" in line
    with pytest.raises(
        mod.RefusedError,
        match="not the bench key's kid bbbbbbbb: it would not open on account-bench, and the reseal",
    ):
        _bench_check(NEW, NEW, "csk1.99999999.Zm9v", _bench_kid)
    with pytest.raises(
        mod.RefusedError, match="bench key is not in the environment.*" + BENCH_KEY_ENV
    ):
        _bench_check(NEW, NEW, "csk1.%s.Zm9v" % BENCH_KID, lambda: (BENCH_KEY_ENV, None))


def test_key_kid_for_bench_reads_the_bench_variable(monkeypatch) -> None:
    monkeypatch.setenv(BENCH_KEY_ENV, "kid-vector-key")
    assert mod.key_kid(ROOT, BENCH) == (BENCH_KEY_ENV, "9025a7ba")
    monkeypatch.delenv(BENCH_KEY_ENV)
    assert mod.key_kid(ROOT, BENCH) == (BENCH_KEY_ENV, None)


BENCH_BASE = ["--from", "eu", "--to", "bench"]


def test_a_bench_apply_without_the_ack_names_the_target(fake, capsys) -> None:
    assert mod.main([*BENCH_BASE, "--store", STORE, "--apply"]) == 2
    assert "--apply writes the bench database and bucket" in "".join(capsys.readouterr())
    assert _calls(fake["log"]) == []


# ---- R1: the reseal of config layer 3 (PLAN-config-mirror-reseal) ------------

SRC_KEY_ENV = "ACCOUNT_CONFIG_SERVER_KEY_EU_STABLE"
SRC_KEY_VALUE = "SOURCE-KEY-MATERIAL-zz"
DST_KEY_VALUE = "TARGET-KEY-MATERIAL-zz"
TARGET_KID = "0fbf017a"
RESEALED_ROW = "csk1.%s.RESEALED-BODY-zz" % TARGET_KID
KIDS = {SRC.name: (SRC_KEY_ENV, ROW_KID), DST.name: (BENCH_KEY_ENV, TARGET_KID)}


def _kids(**override: tuple[str, str | None]):
    table = {**KIDS, **override}
    return lambda _root, end: table[end.name]


class FakeReseal:
    """Stands in for `reseal_proc` (the account script): records each call, checks the keys reach it only through the environment, and seals under the target kid unless told to refuse."""

    def __init__(self, code: int = 0, answer: dict | None = None, err: str = "") -> None:
        self.calls: list[tuple[tuple[str, str], dict]] = []
        self.code, self.answer, self.err = code, answer, err

    def __call__(self, _root, names, payload):
        assert os.environ.get(names[0]) == SRC_KEY_VALUE
        assert os.environ.get(names[1]) == DST_KEY_VALUE
        doc = json.loads(payload)
        self.calls.append((names, doc))
        if self.code:
            return self.code, "", self.err
        answer = self.answer or {
            "source_kid": ROW_KID,
            "target_kid": TARGET_KID,
            "rows": [{"id": r["id"], "old_kid": ROW_KID, "new": RESEALED_ROW} for r in doc["rows"]],
        }
        return 0, json.dumps(answer), ""


@pytest.fixture
def keys(monkeypatch: pytest.MonkeyPatch) -> FakeReseal:
    monkeypatch.setenv(SRC_KEY_ENV, SRC_KEY_VALUE)
    monkeypatch.setenv(BENCH_KEY_ENV, DST_KEY_VALUE)
    monkeypatch.setattr(mod, "key_kid", _kids())
    proc = FakeReseal()
    monkeypatch.setattr(mod, "reseal_proc", proc)
    return proc


def test_a_foreign_kid_row_is_resealed_and_then_passes_the_kid_check(keys) -> None:
    value, line = mod.reseal_server_key(ROOT, SRC, DST, STORE, TAGGED_ROW)
    assert value == RESEALED_ROW
    assert keys.calls == [
        ((SRC_KEY_ENV, BENCH_KEY_ENV), {"rows": [{"id": STORE, "value": TAGGED_ROW}]})
    ]
    assert line is not None
    assert "opened under the stable key (%s, kid %s)" % (SRC_KEY_ENV, ROW_KID) in line
    assert "sealed under the bench key (%s, kid %s)" % (BENCH_KEY_ENV, TARGET_KID) in line
    # The unresealed row still refuses; the resealed one passes the same check.
    with pytest.raises(mod.RefusedError, match="not the bench key's kid %s" % TARGET_KID):
        _check(NEW, NEW, TAGGED_ROW, _bench(TARGET_KID))
    assert "sealed under the bench key (kid %s)" % TARGET_KID in _check(
        NEW, NEW, value, _bench(TARGET_KID)
    )


def test_a_row_whose_kid_is_not_the_source_keys_refuses_before_the_script(
    keys, monkeypatch
) -> None:
    monkeypatch.setattr(mod, "key_kid", _kids(eu=(SRC_KEY_ENV, "77777777")))
    with pytest.raises(
        mod.RefusedError,
        match=r"sealed under kid abcdef12, but the stable key \(%s\) is kid 77777777: the row does not open under the source key"
        % SRC_KEY_ENV,
    ):
        mod.reseal_server_key(ROOT, SRC, DST, STORE, TAGGED_ROW)
    assert keys.calls == []


@pytest.mark.usefixtures("keys")
def test_a_row_the_script_cannot_open_under_the_source_key_refuses_without_key_material(
    monkeypatch,
) -> None:
    proc = FakeReseal(
        code=1,
        err="reseal-config-server-key: store %s (kid %s) does not open under the source key %s\n"
        % (STORE[:8], ROW_KID, SRC_KEY_VALUE),
    )
    monkeypatch.setattr(mod, "reseal_proc", proc)
    with pytest.raises(mod.RefusedError) as info:
        mod.reseal_server_key(ROOT, SRC, DST, STORE, TAGGED_ROW)
    text = str(info.value)
    assert "refused (exit 1)" in text
    assert "does not open under the source key" in text
    for secret in (SRC_KEY_VALUE, DST_KEY_VALUE, TAGGED_ROW):
        assert secret not in text


def test_a_missing_source_key_refuses_naming_the_variable(keys, monkeypatch) -> None:
    monkeypatch.setattr(mod, "key_kid", _kids(eu=(SRC_KEY_ENV, None)))
    with pytest.raises(
        mod.RefusedError, match=r"stable key is not in the environment \(%s\)" % SRC_KEY_ENV
    ):
        mod.reseal_server_key(ROOT, SRC, DST, STORE, TAGGED_ROW)
    assert keys.calls == []


@pytest.mark.parametrize(
    ("value", "dst_kid"),
    [
        (None, TARGET_KID),
        (LEGACY_ROW, TARGET_KID),
        ("csk1.%s.Zm9v" % TARGET_KID, TARGET_KID),
        (TAGGED_ROW, None),
    ],
    ids=["no-row", "untagged", "already-target", "no-target-key"],
)
def test_nothing_to_reseal_leaves_the_row_for_the_kid_check(
    keys, monkeypatch, value, dst_kid
) -> None:
    monkeypatch.setattr(mod, "key_kid", _kids(bench=(BENCH_KEY_ENV, dst_kid)))
    assert mod.reseal_server_key(ROOT, SRC, DST, STORE, value) == (value, None)
    assert keys.calls == []


@pytest.mark.parametrize(
    "answer",
    [
        {
            "source_kid": ROW_KID,
            "target_kid": "11111111",
            "rows": [{"id": STORE, "new": "csk1.11111111.x"}],
        },
        {
            "source_kid": ROW_KID,
            "target_kid": TARGET_KID,
            "rows": [{"id": "other-store", "new": RESEALED_ROW}],
        },
        {
            "source_kid": ROW_KID,
            "target_kid": TARGET_KID,
            "rows": [{"id": STORE, "new": TAGGED_ROW}],
        },
        {"source_kid": ROW_KID, "target_kid": TARGET_KID},
    ],
    ids=["wrong-target-kid", "wrong-row", "not-resealed", "no-rows"],
)
@pytest.mark.usefixtures("keys")
def test_a_reseal_answer_that_does_not_hold_up_refuses(monkeypatch, answer) -> None:
    monkeypatch.setattr(mod, "reseal_proc", FakeReseal(answer=answer))
    with pytest.raises(mod.RefusedError, match="the reseal of store store000"):
        mod.reseal_server_key(ROOT, SRC, DST, STORE, TAGGED_ROW)


def test_a_resealing_dry_run_writes_nothing_and_prints_no_key(fake, keys, capsys) -> None:
    assert mod.main([*BASE, "--store", STORE]) == 0
    assert {_kind(c) for c in _calls(fake["log"])} == {"read", "r2-get"}
    assert len(keys.calls) == 1
    out = capsys.readouterr()
    text = out.out + out.err
    assert "reseal: server_recoverable_org_passphrase opened under the stable key" in text
    assert "the store's row is sealed under the bench key (kid %s)" % TARGET_KID in text
    assert "dry run: nothing written" in text
    for secret in [
        *NEVER_SHOWN,
        RESEALED_ROW,
        SRC_KEY_VALUE,
        DST_KEY_VALUE,
        "cf-token-secret-value",
    ]:
        assert secret not in text
    assert count(_db(fake, "account-bench"), "config_stores") == 0


def test_a_resealing_apply_writes_the_resealed_row(fake, keys, capsys) -> None:
    # `keys` after `fake`: it replaces the fixture's single-kid key_kid with the per-end one.
    assert mod.main(_apply_argv(fake)) == 0
    assert len(keys.calls) == 1
    got = rows(
        _db(fake, "account-bench"),
        "SELECT server_recoverable_org_passphrase AS v FROM config_stores WHERE id = ?",
        STORE,
    )
    assert got == [{"v": RESEALED_ROW}]
    out = capsys.readouterr()
    for secret in (RESEALED_ROW, SRC_KEY_VALUE, DST_KEY_VALUE):
        assert secret not in out.out + out.err


SEAL_HELPER = """import { sealServerSecret } from %s;
const sealed = await sealServerSecret(process.env.SEAL_KEY!, new TextEncoder().encode(process.env.SEAL_PLAIN!), process.env.SEAL_STORE!);
process.stdout.write(sealed);
"""


def test_the_real_reseal_script_round_trips_under_the_workers_crypto(tmp_path, monkeypatch) -> None:
    """The account's own script end to end: a row sealed by the Worker's own `sealServerSecret` under one key comes back sealed under the other, and a body sealed under a third key refuses. Skipped only where private/account has no node_modules (the Pytest lane installs none)."""
    tsx = ROOT.joinpath(*mod.RESEAL_TSX)
    if not tsx.is_file():
        pytest.skip("private/account has no node_modules")
    # .mts: an ES module wherever it lands, so its top-level await compiles outside any package.json.
    helper = tmp_path / "seal.mts"
    module = ROOT / "private" / "account" / "src" / "services" / "config-server-key.ts"
    helper.write_text(SEAL_HELPER % json.dumps(str(module)), encoding="utf-8")

    def seal(key: str, plain: str) -> str:
        env = {**os.environ, "SEAL_KEY": key, "SEAL_PLAIN": plain, "SEAL_STORE": STORE}
        proc = subprocess.run(
            [str(tsx), str(helper)],
            cwd=ROOT / "private" / "account",
            env=env,
            capture_output=True,
            text=True,
            check=True,
        )
        return proc.stdout.strip()

    monkeypatch.setenv(SRC_KEY_ENV, SRC_KEY_VALUE)
    monkeypatch.setenv(BENCH_KEY_ENV, DST_KEY_VALUE)
    row = seal(SRC_KEY_VALUE, "org-passphrase-plaintext")
    assert row.startswith("csk1.%s." % mod.config_server_key_id(SRC_KEY_VALUE))
    value, line = mod.reseal_server_key(ROOT, SRC, DST, STORE, row)
    assert isinstance(value, str)
    assert value.startswith("csk1.%s." % mod.config_server_key_id(DST_KEY_VALUE))
    assert line is not None
    assert "org-passphrase-plaintext" not in line
    # 15e396bf.1: the body opens under the TARGET key, not just the right kid prefix: resealing it back (target as source) succeeds, and a body sealed under a wrong key under the right kid is refused.
    monkeypatch.setenv(SRC_KEY_ENV, DST_KEY_VALUE)
    monkeypatch.setenv(BENCH_KEY_ENV, SRC_KEY_VALUE)
    back, _ = mod.reseal_server_key(ROOT, SRC, DST, STORE, value)
    assert isinstance(back, str)
    assert back.startswith("csk1.%s." % mod.config_server_key_id(SRC_KEY_VALUE))
    wrong_body = "csk1.%s.%s" % (
        mod.config_server_key_id(DST_KEY_VALUE),
        seal("SOME-OTHER-KEY", "x").split(".", 2)[2],
    )
    # 707bbb8f.1: pinned to the open failure, so a refusal for another reason (a parse failure, a kid mismatch) does not pass for it.
    with pytest.raises(mod.RefusedError, match="does not open under the source key"):
        mod.reseal_server_key(ROOT, SRC, DST, STORE, wrong_body)
    monkeypatch.setenv(SRC_KEY_ENV, SRC_KEY_VALUE)
    monkeypatch.setenv(BENCH_KEY_ENV, DST_KEY_VALUE)
    forged = "csk1.%s.%s" % (
        mod.config_server_key_id(SRC_KEY_VALUE),
        seal("SOME-OTHER-KEY", "x").split(".", 2)[2],
    )
    with pytest.raises(mod.RefusedError, match="does not open under the source key") as info:
        mod.reseal_server_key(ROOT, SRC, DST, STORE, forged)
    for secret in (SRC_KEY_VALUE, DST_KEY_VALUE, forged):
        assert secret not in str(info.value)


def test_reexec_is_skipped_when_a_per_job_token_is_bound(monkeypatch) -> None:
    for name in ("CF_MANAGEMENT_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL", "CF_JOB_TOKEN"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr(mod.target_mod, "profile_bound", lambda _p: False)

    def no_reexec(*_args, **_kwargs):
        raise AssertionError("re-exec")

    monkeypatch.setattr(mod.subprocess, "run", no_reexec)
    monkeypatch.setenv("CF_JOB_TOKEN", "j")
    assert mod._reexec(["--dry-run"]) is None
