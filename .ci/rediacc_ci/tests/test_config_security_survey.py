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
  passkey_credential_id TEXT{extra});
CREATE TABLE config_key_slots (id TEXT, config_store_id TEXT, user_id TEXT, method TEXT);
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
        "(id, config_store_id, user_id, passkey_credential_id) "
        "VALUES ('i1', 'store0001zzzz', 'alice@example.com', 'cred'), "
        "('i2', 'store0001zzzz', 'u2', NULL)"
    )
    conn.execute(
        "INSERT INTO config_key_slots VALUES ('s1', 'store0001zzzz', 'u', 'passkey'), "
        "('s2', 'store0001zzzz', 'u', 'recovery'), ('s3', 'store0001zzzz', 'u', 'passkey')"
    )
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
            "account-eu": _d1(", passkey_prf_capable INTEGER, passkey_key_role TEXT"),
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
    assert shared["pending_seals"] is None
    assert shared["open_rotations"] == 1
    assert shared["challenges_unconsumed"] is None  # no consumed_at column: null, not the total
    assert shared["challenges_live"] == 1
    assert shared["agent_grants"] == 2
    assert shared["agent_grants_active"] == 1
    assert shared["executor_grants"] == 1
    assert shared["executor_grants_active"] == 1
    company = rows[1]
    assert company["prf_capable"] is None
    assert company["key_role"] is None
    assert company["members_without_member_key"] is None
    assert company["member_keys_without_wrap"] is None


MEMBER_KEYS = """
CREATE TABLE member_keys (id TEXT, config_store_id TEXT, user_id TEXT, generation INTEGER);
CREATE TABLE member_key_wraps (id TEXT, config_store_id TEXT, user_id TEXT,
  member_key_generation INTEGER);
CREATE TABLE cek_seals (id TEXT, config_store_id TEXT, target_user_id TEXT);
"""


def test_member_keys_counted_when_the_tables_exist():
    world = World()
    conn = _d1()
    conn.executescript(MEMBER_KEYS)
    # alice holds a key wrapped at generation 2 for a key at generation 2; bob holds no key; a
    # third key (carol) has only a wrap of an older generation.
    conn.execute(
        "INSERT INTO member_keys VALUES ('k1', 'store0001zzzz', 'alice@example.com', 2), "
        "('k3', 'store0001zzzz', 'carol', 2)"
    )
    conn.execute(
        "INSERT INTO member_key_wraps VALUES ('w1', 'store0001zzzz', 'alice@example.com', 2), "
        "('w3', 'store0001zzzz', 'carol', 1)"
    )
    conn.execute("INSERT INTO cek_seals VALUES ('s1', 'store0001zzzz', 'carol')")
    world.dbs["account-eu"] = conn
    rows, _ = sv.survey(world.query, "eu", now=NOW)
    assert rows[0]["members_without_member_key"] == 1
    assert rows[0]["member_keys_without_wrap"] == 1
    assert rows[0]["pending_seals"] == 1


RECOVERY_ONLY = """
CREATE TABLE config_stores (id TEXT, org_id TEXT, cek_generation INTEGER);
CREATE TABLE config_user_identities (id TEXT, config_store_id TEXT, user_id TEXT,
  passkey_credential_id TEXT, approval_credential_id TEXT);
CREATE TABLE config_key_slots (id TEXT, config_store_id TEXT, user_id TEXT, method TEXT,
  cek_generation INTEGER, kdf_params TEXT);
CREATE TABLE member_keys (id TEXT, config_store_id TEXT, user_id TEXT, generation INTEGER);
CREATE TABLE member_key_wraps (id TEXT, config_store_id TEXT, user_id TEXT, method TEXT,
  member_key_generation INTEGER, slot_ref TEXT);
INSERT INTO config_stores VALUES ('st', 'org', 3);
INSERT INTO config_key_slots VALUES
  ('s1', 'st', 'ready', 'recovery', 3, '{"salt":"a"}'),
  ('s2', 'st', 'nokey', 'recovery', 3, '{"salt":"b"}'),
  ('s3', 'st', 'oldwrap', 'recovery', 3, '{"salt":"c"}'),
  ('s4', 'st', 'haspasskey', 'recovery', 3, '{"salt":"d"}'),
  ('s5', 'st', 'oldslot', 'recovery', 2, '{"salt":"e"}');
INSERT INTO config_user_identities VALUES ('i1', 'st', 'haspasskey', 'cred', NULL);
INSERT INTO member_keys VALUES ('k1', 'st', 'ready', 1), ('k3', 'st', 'oldwrap', 2);
INSERT INTO member_key_wraps VALUES
  ('w1', 'st', 'ready', 'recovery', 1, 'recovery:a'),
  ('w3', 'st', 'oldwrap', 'recovery', 1, 'recovery:c');
"""


def test_recovery_only_members_are_split_by_what_they_can_prove():
    world = World()
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.executescript(RECOVERY_ONLY)
    world.dbs["account-eu"] = conn
    rows, code = sv.survey(world.query, "eu", now=NOW)
    assert code == 0
    # Neither the passkey holder nor the slot of an older generation counts.
    assert rows[0]["recovery_only"] == {
        "members": 3,
        "without_member_key": 1,
        "key_without_current_wrap": 1,
    }
    # Control: a schema without these columns reports null, never zero.
    assert rows[1]["recovery_only"] is None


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

    def record(_d, s, _p):
        sent.append(s)
        return []

    guarded = sv.read_only(record)
    with pytest.raises(sv.WriteRefusedError):
        guarded("account-eu", sql, [])
    assert sent == []


def test_guard_admits_select():
    sent: list[str] = []

    def record(_d, s, _p):
        sent.append(s)
        return []

    sv.read_only(record)("account-eu", "SELECT COUNT(*) FROM t", [])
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


def test_a_guard_refusal_is_not_an_unreadable_database():
    """Review ff6d4ebe.2: a write refused mid-read propagates instead of becoming an error row with exit 3."""
    world = World()

    def refusing(database, sql, params):
        if database == "account-eu" and "FROM config_user_identities" in sql:
            raise sv.WriteRefusedError("planted")
        return world.query(database, sql, params)

    with pytest.raises(sv.WriteRefusedError):
        sv.survey(refusing, "eu", now=NOW)


def test_a_malformed_transport_answer_is_one_error_row():
    """Review ff6d4ebe.3: a TypeError from the transport is that database's error row, exit 3."""
    world = World()

    def broken(database, sql, params):
        if database == "account-eu" and "FROM config_user_identities" in sql:
            raise TypeError("planted")
        return world.query(database, sql, params)

    rows, code = sv.survey(broken, "eu", now=NOW)
    assert code == sv.EXIT_DATABASE
    assert rows[0] == {"database": "shared", "error": "TypeError"}
    assert len(rows) == 3
