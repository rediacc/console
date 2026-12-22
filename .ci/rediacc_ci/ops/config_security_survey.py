"""Read-only survey of config-storage security state across the shared and company D1s of one region (PLAN-config-unlock-security SV1).

    PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile deploy-workers -- \
        python3 -m rediacc_ci.ops.config_security_survey --region <r> [--bench]

The company list comes from the region's control registry (`control-<r>` or `control-bench-<r>`, read through `enterprise.registry` and `enterprise.control_db`). Each company D1 is `account-<name>`; the shared D1 is the region's `d1.name` (bench: `bench.d1.name`). Every database gets one row of counts.

READ-ONLY IS ENFORCED IN CODE. Every statement passes `assert_select` before it reaches the transport: a single SELECT (or WITH ... SELECT) with no `;` and none of the write or schema verbs, else `WriteRefusedError`.

NO PII. A row is labelled `shared` or `company:<8-char id prefix>`; the output holds counts, 8-char opaque store prefixes and role strings that match a short lowercase pattern. No email, user name, company name or full id is ever printed, and an error names only its exception type.

A column or table the deployed schema does not have yet (`passkey_prf_capable`, `passkey_key_role`, the member-key tables, `cek_seals`, `consumed_at`) is reported as null, never guessed. Exit codes: 0 all databases read, 2 registry or token unreadable, 3 at least one database unreadable (its row carries `error`).
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.enterprise import control_db, registry

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

EXIT_OK = 0
EXIT_REGISTRY = 2
EXIT_DATABASE = 3

PREFIX = 8
_FORBIDDEN = re.compile(
    r"\b(insert|update|delete|replace|drop|alter|create|attach|detach|vacuum|reindex|pragma|truncate)\b",
    re.IGNORECASE,
)
_START = re.compile(r"^\s*(select|with)\b", re.IGNORECASE)
_ROLE = re.compile(r"^[a-z][a-z0-9_-]{0,23}$")
# Member keys (migration 0156): a member with no key gets no seal at a key change, and a key with no
# wrap at its own generation cannot be opened by any slot.
MEMBERS_WITHOUT_KEY_SQL = (
    "SELECT COUNT(*) FROM config_user_identities i WHERE NOT EXISTS ("
    "SELECT 1 FROM member_keys k WHERE k.config_store_id = i.config_store_id "
    "AND k.user_id = i.user_id)"
)
KEYS_WITHOUT_WRAP_SQL = (
    "SELECT COUNT(*) FROM member_keys k WHERE NOT EXISTS ("
    "SELECT 1 FROM member_key_wraps w WHERE w.config_store_id = k.config_store_id "
    "AND w.user_id = k.user_id AND w.member_key_generation = k.generation)"
)
# A row is one member in one store with a current recovery slot and no passkey in ANY store, which is the account's own rule for the code path.
# Such a member proves a first passkey with the member key that the recovery code opens; without the key, or its wrap for that code, an owner has to invite again.
RECOVERY_ONLY_SQL = (
    "SELECT COUNT(*) AS members, "
    "COALESCE(SUM(CASE WHEN k.id IS NULL THEN 1 ELSE 0 END), 0) AS without_member_key, "
    "COALESCE(SUM(CASE WHEN k.id IS NOT NULL AND w.id IS NULL THEN 1 ELSE 0 END), 0) "
    "AS key_without_current_wrap "
    "FROM config_key_slots s "
    "JOIN config_stores st ON st.id = s.config_store_id AND s.cek_generation >= st.cek_generation "
    "LEFT JOIN member_keys k ON k.config_store_id = s.config_store_id AND k.user_id = s.user_id "
    "LEFT JOIN member_key_wraps w ON w.config_store_id = s.config_store_id "
    "AND w.user_id = s.user_id AND w.method = 'recovery' AND w.member_key_generation = k.generation "
    "AND w.slot_ref = 'recovery:' || json_extract(s.kdf_params, '$.salt') "
    "WHERE s.method = 'recovery' AND NOT EXISTS (SELECT 1 FROM config_user_identities i "
    "WHERE i.user_id = s.user_id "
    "AND (i.passkey_credential_id IS NOT NULL OR i.approval_credential_id IS NOT NULL))"
)
RECOVERY_ONLY_COLUMNS = {
    "config_user_identities": {"approval_credential_id"},
    "config_key_slots": {"cek_generation", "kdf_params"},
    "config_stores": {"cek_generation"},
    "member_keys": {"generation"},
    "member_key_wraps": {"method", "slot_ref"},
}
PRAGMA_SQL = {
    "config_user_identities": "SELECT name FROM pragma_table_info('config_user_identities')",
    "passkey_challenges": "SELECT name FROM pragma_table_info('passkey_challenges')",
    "config_key_slots": "SELECT name FROM pragma_table_info('config_key_slots')",
    "config_stores": "SELECT name FROM pragma_table_info('config_stores')",
    "member_keys": "SELECT name FROM pragma_table_info('member_keys')",
    "member_key_wraps": "SELECT name FROM pragma_table_info('member_key_wraps')",
}
CHALLENGES_SQL = {
    False: (
        None,
        "SELECT COUNT(*) FROM passkey_challenges WHERE expires_at > ?",
    ),
    True: (
        "SELECT COUNT(*) FROM passkey_challenges WHERE consumed_at IS NULL",
        "SELECT COUNT(*) FROM passkey_challenges WHERE consumed_at IS NULL AND expires_at > ?",
    ),
}
# A malformed transport answer (TypeError, AttributeError) is one unreadable database like a network fault (review ff6d4ebe.3).
_TRANSIENT = (OSError, RuntimeError, ValueError, LookupError, TypeError, AttributeError)


class WriteRefusedError(Exception):
    # Not a RuntimeError: a guard refusal is a bug in this module's own statement, so the per-database
    # handler must not read it as an unreadable database (review ff6d4ebe.2).

    """A statement that is not a single read-only SELECT."""


def assert_select(sql: str) -> str:
    body = sql.strip().rstrip(";").strip()
    if ";" in body or not _START.match(body) or _FORBIDDEN.search(body):
        raise WriteRefusedError("only a single SELECT is allowed")
    return sql


def read_only(query: registry.Query) -> registry.Query:
    def run(database: str, sql: str, params: list) -> list[dict]:
        return query(database, assert_select(sql), params)

    return run


def prefix(value: object) -> str:
    return str(value)[:PREFIX]


def _count(rows: list[dict]) -> int:
    return int(next(iter(rows[0].values()))) if rows else 0


def _role(value: object) -> str:
    if value is None or value == "":
        return "unset"
    text = str(value)
    return text if _ROLE.match(text) else "other"


def survey_database(query: registry.Query, database: str, now: str) -> dict:
    tables = {
        r["name"]
        for r in query(database, "SELECT name FROM sqlite_master WHERE type = 'table'", [])
    }

    def columns(table: str) -> set[str]:
        if table not in tables:
            return set()
        return {r["name"] for r in query(database, PRAGMA_SQL[table], [])}

    def one(sql: str, params: list | None = None) -> int:
        return _count(query(database, sql, params or []))

    out: dict = {}
    ident = columns("config_user_identities")
    if ident:
        out["passkey_credentials"] = one("SELECT COUNT(*) FROM config_user_identities")
        out["with_credential_id"] = one(
            "SELECT COUNT(*) FROM config_user_identities WHERE passkey_credential_id IS NOT NULL"
        )
        out["without_credential_id"] = one(
            "SELECT COUNT(*) FROM config_user_identities WHERE passkey_credential_id IS NULL"
        )
        out["prf_capable"] = (
            {
                str(r["v"]): int(r["n"])
                for r in query(
                    database,
                    "SELECT COALESCE(CAST(passkey_prf_capable AS TEXT), 'unset') AS v, COUNT(*) AS n "
                    "FROM config_user_identities GROUP BY 1",
                    [],
                )
            }
            if "passkey_prf_capable" in ident
            else None
        )
        if "passkey_key_role" in ident:
            roles: dict[str, int] = {}
            for r in query(
                database,
                "SELECT passkey_key_role AS v, COUNT(*) AS n FROM config_user_identities GROUP BY 1",
                [],
            ):
                label = _role(r["v"])
                roles[label] = roles.get(label, 0) + int(r["n"])
            out["key_role"] = roles
        else:
            out["key_role"] = None
        if {"member_keys", "member_key_wraps"} <= tables:
            out["members_without_member_key"] = one(MEMBERS_WITHOUT_KEY_SQL)
            out["member_keys_without_wrap"] = one(KEYS_WITHOUT_WRAP_SQL)
        else:
            out["members_without_member_key"] = None
            out["member_keys_without_wrap"] = None
        out["recovery_only"] = (
            {k: int(v) for k, v in query(database, RECOVERY_ONLY_SQL, [])[0].items()}
            if all(need <= columns(table) for table, need in RECOVERY_ONLY_COLUMNS.items())
            else None
        )
    if "config_key_slots" in tables:
        per: dict[str, dict[str, int]] = {}
        for r in query(
            database,
            "SELECT config_store_id AS s, method AS m, COUNT(*) AS n FROM config_key_slots GROUP BY 1, 2",
            [],
        ):
            per.setdefault(prefix(r["s"]), {})[str(r["m"])] = int(r["n"])
        out["slots_by_store"] = dict(sorted(per.items()))
        by_method: dict[str, int] = {}
        for methods in per.values():
            for method, n in methods.items():
                by_method[method] = by_method.get(method, 0) + n
        out["slots_by_method"] = dict(sorted(by_method.items()))
    if "config_stores" in tables:
        out["stores"] = one("SELECT COUNT(*) FROM config_stores")
    seals = one("SELECT COUNT(*) FROM cek_seals") if "cek_seals" in tables else None
    rotations = (
        one(
            "SELECT COUNT(*) FROM config_cek_rotations WHERE status = 'pending' AND expires_at > ?",
            [now],
        )
        if "config_cek_rotations" in tables
        else None
    )
    out["pending_seals"] = seals
    out["open_rotations"] = rotations
    chal = columns("passkey_challenges")
    if chal:
        total_sql, live_sql = CHALLENGES_SQL["consumed_at" in chal]
        # Without consumed_at the unconsumed count is unknowable: null, never the total (review ff6d4ebe.1).
        out["challenges_unconsumed"] = one(total_sql) if total_sql else None
        out["challenges_live"] = one(live_sql, [now])
    if "config_agent_grants" in tables:
        out["agent_grants"] = one("SELECT COUNT(*) FROM config_agent_grants")
        out["agent_grants_active"] = one(
            "SELECT COUNT(*) FROM config_agent_grants WHERE revoked_at IS NULL AND expires_at > ?",
            [now],
        )
    if "config_executor_grants" in tables:
        out["executor_grants"] = one("SELECT COUNT(*) FROM config_executor_grants")
        out["executor_grants_active"] = one(
            "SELECT COUNT(*) FROM config_executor_grants WHERE expires_at > ?", [now]
        )
    return out


def shared_database(region: str, bench: bool) -> str:
    for row in json.loads((paths.repo_root() / "regions.json").read_text())["regions"]:
        if row["id"] == region:
            if bench:
                return str(row["bench"]["d1"]["name"])
            return str(row["d1"]["name"])
    raise LookupError("unknown region %s" % region)


def survey(
    query: registry.Query, region: str, *, bench: bool = False, now: str | None = None
) -> tuple[list[dict], int]:
    """Rows (shared first, then companies by id prefix) and the exit code. A registry read failure raises `registry.RegistryUnreachableError`."""
    query = read_only(query)
    stamp = now or datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        companies = query(
            registry.control_database(region, bench),
            "SELECT id, name FROM companies WHERE state != 'removed' ORDER BY id",
            [],
        )
    except _TRANSIENT as exc:
        raise registry.RegistryUnreachableError([region], {region: type(exc).__name__}) from None
    targets = [("shared", shared_database(region, bench))] + [
        ("company:" + prefix(c["id"]), "account-%s" % c["name"]) for c in companies
    ]
    rows: list[dict] = []
    code = EXIT_OK
    for label, database in targets:
        try:
            rows.append({"database": label, **survey_database(query, database, stamp)})
        except _TRANSIENT as exc:
            code = EXIT_DATABASE
            rows.append({"database": label, "error": type(exc).__name__})
    return rows, code


def main(
    argv: Sequence[str] | None = None,
    *,
    transport: Callable[[], registry.Query] | None = None,
) -> int:
    parser = argparse.ArgumentParser(prog="config_security_survey")
    parser.add_argument("--region", required=True)
    parser.add_argument("--bench", action="store_true")
    args = parser.parse_args(argv)
    try:
        query = (transport or control_db.transport)()
    except control_db.ControlDbError as exc:  # the token refusal names a profile, never a value
        print("config_security_survey: %s" % exc, file=sys.stderr)
        return EXIT_REGISTRY
    try:
        rows, code = survey(query, args.region, bench=args.bench)
    except registry.RegistryUnreachableError:
        print(
            "config_security_survey: control registry unreadable for %s" % args.region,
            file=sys.stderr,
        )
        return EXIT_REGISTRY
    except (control_db.ControlDbError, LookupError) as exc:
        print("config_security_survey: %s" % type(exc).__name__, file=sys.stderr)
        return EXIT_REGISTRY
    print(json.dumps({"region": args.region, "bench": args.bench, "databases": rows}, indent=2))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
