"""config_security_survey: read-only, PII-free, and a registry failure exits non-zero."""

from __future__ import annotations

import json
import re
import sqlite3

import pytest

from rediacc_ci.enterprise import registry
from rediacc_ci.ops import config_security_survey as sv

NOW = "2026-12-01T00:00:00Z"
PAST = "2026-11-01T00:00:00Z"
FUTURE = "2027-01-01T00:00:00Z"
PII = ["acmecorp", "globexinc", "alice@example.com", "c0a1b2c3d4e5f6a7b8", "c1a2b3c4d5e6f7a8b9"]

SHARED = """
CREATE TABLE config_stores (id TEXT PRIMARY KEY, org_id TEXT);
CREATE TABLE config_user_identities (id TEXT, config_store_id TEXT, user_id TEXT,
  x25519_public_key TEXT, passkey_credential_id TEXT{extra});
CREATE TABLE config_key_slots (id TEXT, config_store_id TEXT, user_id TEXT, method TEXT);
CREATE TABLE config_cek_handoffs (id TEXT, expires_at TEXT);
CREATE TABLE config_cek_rotations (id TEXT, status TEXT, expires_at TEXT);
CREATE TABLE passkey_challenges (id TEXT, user_id TEXT, expires_at TEXT);
CREATE TABLE config_agent_grants (id TEXT, revoked_at TEXT, expires_at TEXT);
CREATE TABLE config_executor_grants (id TEXT, expires_at TEXT);
"""


def _d1(extra: str = "") -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.executescript(SHARED.format(extra=extra))
    conn.execute("INSERT INTO config_stores VALUES ('store0001zzzz', 'org')")
    conn.execute(
        "INSERT INTO config_user_identities "
        "(id, config_store_id, user_id, x25519_public_key, passkey_credential_id) "
        "VALUES ('i1', 'store0001zzzz', 'alice@example.com', 'pk', 'cred'), "
        "('i2', 'store0001zzzz', 'alice@example.com', 'pk', NULL)"
    )
    conn.execute(
        "INSERT INTO config_key_slots VALUES ('s1', 'store0001zzzz', 'u', 'passkey'), "
        "('s2', 'store0001zzzz', 'u', 'recovery'), ('s3', 'store0001zzzz', 'u', 'passkey')"
    )
    conn.execute("INSERT INTO config_cek_handoffs VALUES ('h1', ?), ('h2', ?)", (FUTURE, PAST))
    conn.execute(
        "INSERT INTO config_cek_rotations VALUES ('r1', 'pending', ?), ('r2', 'complete', ?)",
        (FUTURE, FUTURE),
    )
    conn.execute(
        "INSERT INTO passkey_challenges VALUES ('c1', 'u', ?), ('c2', 'u', ?)", (FUTURE, PAST)
    )
    conn.execute(
        "INSERT INTO config_agent_grants VALUES ('a1', NULL, ?), ('a2', ?, ?)",
        (FUTURE, PAST, FUTURE),
    )
    conn.execute("INSERT INTO config_executor_grants VALUES ('e1', ?)", (FUTURE,))
    return conn


def _control(companies: list[tuple[str, str, str]]) -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.executescript(registry.migration_sql())
    for cid, name, state in companies:
        conn.execute(
            "INSERT INTO companies (id, name, region, state, created_at, updated_at) "
            "VALUES (?,?,?,?,?,?)",
            (cid, name, "eu", state, NOW, NOW),
        )
    return conn


class World:
    def __init__(self, down: frozenset[str] = frozenset()):
        self.sent: list[str] = []
        self.down = down
        self.dbs = {
            "control-eu": _control(
                [
                    ("c0a1b2c3d4e5f6a7b8", "acmecorp", "active"),
                    ("c1a2b3c4d5e6f7a8b9", "globexinc", "active"),
                    ("c2a2b3c4d5e6f7a8b9", "gone", "removed"),
                ]
            ),
            "account-eu": _d1(", prf_capable INTEGER, key_role TEXT"),
            "account-acmecorp": _d1(),
            "account-globexinc": _d1(),
        }

    def query(self, database, sql, params):
        self.sent.append(sql)
        if database in self.down:
            raise ConnectionError("no route to %s" % database)
        return [dict(r) for r in self.dbs[database].execute(sql, params).fetchall()]


def test_survey_counts_and_covers_every_company():
    world = World()
    rows, code = sv.survey(world.query, "eu", now=NOW)
    assert code == 0
    assert [r["database"] for r in rows] == ["shared", "company:c0a1b2c3", "company:c1a2b3c4"]
    shared = rows[0]
    assert shared["passkey_credentials"] == 2
    assert shared["with_credential_id"] == 1
    assert shared["without_credential_id"] == 1
    assert shared["prf_capable"] == {"unset": 2}
    assert shared["key_role"] == {"unset": 2}
    assert shared["slots_by_method"] == {"passkey": 2, "recovery": 1}
    assert shared["slots_by_store"] == {"store000": {"passkey": 2, "recovery": 1}}
    assert shared["open_handoffs"] == 1
    assert shared["open_rotations"] == 1
    assert shared["challenges_unconsumed"] == 2
    assert shared["challenges_live"] == 1
    assert shared["agent_grants"] == 2
    assert shared["agent_grants_active"] == 1
    assert shared["executor_grants"] == 1
    assert shared["executor_grants_active"] == 1
    company = rows[1]
    assert company["prf_capable"] is None
    assert company["key_role"] is None
    assert company["stores_public_key_without_wrapped_private"] is None


def test_wrapped_private_half_counted_when_column_exists():
    world = World()
    world.dbs["account-eu"] = _d1(", wrapped_x25519_private TEXT")
    rows, _ = sv.survey(world.query, "eu", now=NOW)
    assert rows[0]["stores_public_key_without_wrapped_private"] == 1


def test_only_select_is_ever_sent():
    world = World()
    sv.survey(world.query, "eu", now=NOW)
    assert world.sent
    for sql in world.sent:
        assert re.match(r"^\s*SELECT\b", sql, re.IGNORECASE), sql
        assert not re.search(
            r"\b(insert|update|delete|drop|alter|create|replace)\b", sql, re.IGNORECASE
        ), sql


@pytest.mark.parametrize(
    "sql",
    [
        "INSERT INTO companies VALUES (1)",
        "UPDATE companies SET name = 'x'",
        "DELETE FROM companies",
        "SELECT 1; DROP TABLE companies",
        "WITH x AS (SELECT 1) DELETE FROM companies",
        "PRAGMA writable_schema = 1",
        "  delete from t",
    ],
)
def test_guard_refuses_writes_control(sql):
    sent: list[str] = []
    guarded = sv.read_only(lambda _d, s, _p: sent.append(s) or [])
    with pytest.raises(sv.WriteRefusedError):
        guarded("account-eu", sql, [])
    assert sent == []


def test_guard_admits_select():
    sent: list[str] = []
    sv.read_only(lambda _d, s, _p: sent.append(s) or [])("account-eu", "SELECT COUNT(*) FROM t", [])
    assert sent == ["SELECT COUNT(*) FROM t"]


def _leaks(text: str) -> list[str]:
    return [needle for needle in PII if needle in text]


def test_output_carries_no_pii(capsys):
    world = World()
    assert sv.main(["--region", "eu"], transport=lambda: world.query) == 0
    out = capsys.readouterr()
    text = out.out + out.err
    assert json.loads(out.out)["databases"]
    assert _leaks(text) == []
    assert "company:c0a1b2c3" in text


def test_pii_check_flags_a_leak_control():
    assert _leaks("company acmecorp owner alice@example.com") == ["acmecorp", "alice@example.com"]


def test_error_row_names_no_database_and_exits_3(capsys):
    world = World(down=frozenset({"account-acmecorp"}))
    assert sv.main(["--region", "eu"], transport=lambda: world.query) == 3
    out = capsys.readouterr().out
    assert _leaks(out) == []
    assert '"error": "ConnectionError"' in out


def test_registry_failure_exits_nonzero_and_does_not_report_shared_alone(capsys):
    world = World(down=frozenset({"control-eu"}))
    assert sv.main(["--region", "eu"], transport=lambda: world.query) == 2
    out = capsys.readouterr()
    assert out.out == ""
    assert "unreadable" in out.err
    assert _leaks(out.err) == []


def test_unreadable_registry_raises():
    world = World(down=frozenset({"control-eu"}))
    with pytest.raises(registry.RegistryUnreachableError):
        sv.survey(world.query, "eu", now=NOW)


def test_bench_reads_bench_control_and_shared():
    seen: list[str] = []

    def query(database, _sql, _params):
        seen.append(database)
        return []

    rows, code = sv.survey(query, "eu", bench=True, now=NOW)
    assert code == 0
    assert [r["database"] for r in rows] == ["shared"]
    assert seen[0] == "control-bench-eu"
    assert "account-bench" in seen
