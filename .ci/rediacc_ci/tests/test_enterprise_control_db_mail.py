"""The company recipient columns (`companies.contact_email`, `companies.alerts_email`) reach every control database through `control_db.ensure`: a fresh database, one already at 0001 holding companies, and a legacy one that still needs the name rebuild. Driven by the fake wrangler over in-memory sqlite."""

from __future__ import annotations

import pathlib
import sqlite3

import pytest

from rediacc_ci import paths
from rediacc_ci.enterprise import control_db, registry
from rediacc_ci.tests.test_enterprise_control_db import (
    FakeWrangler,
    _insert,
    _legacy_database,
)

DB = "control-bench-eu"


@pytest.fixture(autouse=True)
def _two_deployable_benches(monkeypatch):
    monkeypatch.setattr(registry, "bench_region_ids", lambda: ["eu", "us"])


def _columns(conn: sqlite3.Connection) -> set[str]:
    return {r[1] for r in conn.execute("PRAGMA table_info(companies)")}


def _base_database() -> tuple[FakeWrangler, sqlite3.Connection]:
    """A control database at 0001 alone (the current partial index, no recipient columns) holding a live and a removed company with a child row."""
    fake = FakeWrangler({DB: "00000000-0000-4000-8000-000000000001"})
    conn = fake.dbs[DB]
    conn.executescript((pathlib.Path(paths.repo_root()) / registry.MIGRATION_REL).read_text())
    _insert(conn, "caaa1", "live-co")
    _insert(conn, "cbbb2", "gone-co", "removed")
    conn.execute("INSERT INTO onboarding VALUES ('caaa1', 'd1', 'done', NULL, 't')")
    conn.commit()
    return fake, conn


def test_the_migration_applies_cleanly_to_an_existing_schema_and_keeps_its_rows():
    fake, conn = _base_database()
    assert not set(registry.MAIL_COLUMNS) & _columns(conn)
    assert not control_db.mail_columns_present(DB, runner=fake)
    result = control_db.ensure("eu", bench=True, runner=fake)
    assert result.migrated
    assert set(registry.MAIL_COLUMNS) <= _columns(conn)
    rows = conn.execute(
        "SELECT id, name, state, contact_email, alerts_email FROM companies ORDER BY id"
    ).fetchall()
    assert [tuple(r) for r in rows] == [
        ("caaa1", "live-co", "active", "", ""),
        ("cbbb2", "gone-co", "removed", "", ""),
    ]
    assert conn.execute("SELECT count(*) FROM onboarding").fetchone()[0] == 1
    assert control_db.mail_columns_present(DB, runner=fake)


def test_ensure_adds_the_columns_once():
    fake, conn = _base_database()
    control_db.ensure("eu", bench=True, runner=fake)
    before = conn.execute("SELECT name, sql FROM sqlite_master ORDER BY name").fetchall()
    fake.calls.clear()
    again = control_db.ensure("eu", bench=True, runner=fake)
    assert not again.migrated
    assert not any("--file" in c for c in fake.calls)
    assert conn.execute("SELECT name, sql FROM sqlite_master ORDER BY name").fetchall() == before


def test_a_fresh_database_carries_the_columns_and_takes_a_recipient():
    fake = FakeWrangler()
    control_db.ensure("eu", bench=True, runner=fake)
    conn = fake.dbs[DB]
    assert set(registry.MAIL_COLUMNS) <= _columns(conn)
    conn.execute(
        "INSERT INTO companies (id, name, region, state, unlisted, created_at, updated_at, contact_email, alerts_email) "
        "VALUES ('caaa1', 'x-co', 'eu', 'active', 0, 't', 't', 'a@x.example', 'b@x.example')"
    )
    assert tuple(conn.execute("SELECT contact_email, alerts_email FROM companies").fetchone()) == (
        "a@x.example",
        "b@x.example",
    )


def test_a_legacy_database_is_rebuilt_then_given_the_columns():
    fake, conn = _legacy_database()
    control_db.ensure("eu", bench=True, runner=fake)
    assert not control_db.name_unique_inline(DB, runner=fake)
    assert set(registry.MAIL_COLUMNS) <= _columns(conn)
    rows = {r["id"]: r["contact_email"] for r in conn.execute("SELECT * FROM companies")}
    assert rows == {"caaa1": "", "cbbb2": ""}


def test_the_name_rebuild_never_runs_over_a_table_carrying_the_columns():
    """The rebuild recreates `companies` from its own column list, so running it over a migrated table would drop both recipients; it runs only over the inline-UNIQUE form, which predates the columns."""
    fake = FakeWrangler()
    control_db.ensure("eu", bench=True, runner=fake)
    conn = fake.dbs[DB]
    conn.execute(
        "INSERT INTO companies (id, name, region, state, unlisted, created_at, updated_at, contact_email) "
        "VALUES ('caaa1', 'x-co', 'eu', 'active', 0, 't', 't', 'a@x.example')"
    )
    conn.commit()
    assert not control_db.apply_name_rebuild(DB, runner=fake)
    assert tuple(conn.execute("SELECT contact_email FROM companies").fetchone()) == ("a@x.example",)


def test_the_full_schema_carries_the_columns():
    conn = sqlite3.connect(":memory:")
    conn.executescript(registry.migration_sql())
    assert set(registry.MAIL_COLUMNS) <= _columns(conn)
