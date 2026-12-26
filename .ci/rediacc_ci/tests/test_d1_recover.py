"""`rediacc_ci.ops.d1_recover` over two local SQLite files standing in for production and the scratch copy.

Nothing here reaches Cloudflare: the module's `Backend` seam is driven by `SqliteBackend`, one file per database name.
"""

from __future__ import annotations

import hashlib
import json
import sqlite3
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.ops import d1_recover

if TYPE_CHECKING:
    import pathlib

SECRET = "SECRET-VALUE-9f3a71c2"
TOKEN_ROW = "INSERT INTO refresh_tokens VALUES ('t1','TOKEN-VALUE');"

SCHEMA = """
CREATE TABLE organizations (id TEXT PRIMARY KEY, name TEXT, purged_at TEXT);
CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT, totp_secret TEXT);
CREATE TABLE config_key_slots (
  id TEXT PRIMARY KEY, org_id TEXT REFERENCES organizations(id), user_id TEXT, wrapped TEXT);
CREATE TABLE refresh_tokens (id TEXT PRIMARY KEY, token TEXT);
"""


def _db(directory: pathlib.Path, name: str, script: str) -> pathlib.Path:
    path = directory / ("%s.sqlite" % name)
    con = sqlite3.connect(path)
    con.executescript(SCHEMA + script)
    con.commit()
    con.close()
    return path


def _rows(path: pathlib.Path, sql: str) -> list[tuple]:
    con = sqlite3.connect(path)
    try:
        return con.execute(sql).fetchall()
    finally:
        con.close()


def _slot(con: sqlite3.Connection, pk: str, wrapped: str) -> None:
    con.execute(
        "INSERT INTO config_key_slots VALUES (?,?,?,?)", (pk, "org-live-1", "user-aaaa-1", wrapped)
    )


def _fill(path: pathlib.Path, slots: list[tuple[str, str]]) -> None:
    con = sqlite3.connect(path)
    con.execute("INSERT INTO organizations VALUES ('org-live-1','Live',NULL)")
    con.execute("INSERT INTO users VALUES (?,?,?)", ("user-aaaa-1", "a@example.test", SECRET))
    for pk, wrapped in slots:
        _slot(con, pk, wrapped)
    con.commit()
    con.close()


@pytest.fixture
def world(tmp_path: pathlib.Path):
    prod = _db(tmp_path, "prod", "")
    _fill(prod, [("slot-keep-1", "w1")])
    scratch = _db(tmp_path, "recover-eu-test", "")
    _fill(scratch, [("slot-keep-1", "w1"), ("slot-lost-2", SECRET), ("slot-lost-3", "w3")])
    return tmp_path, prod, scratch, d1_recover.SqliteBackend(tmp_path)


def _diff(tmp_path, backend, table="config_key_slots", scratch="recover-eu-test"):
    rc = d1_recover.main(
        [
            "diff",
            "--scratch",
            scratch,
            "--production",
            "prod",
            "--table",
            table,
            "--out",
            str(tmp_path / "plans"),
        ],
        backend=backend,
    )
    plans = sorted((tmp_path / "plans").glob("*.json"))
    return rc, plans


def _sha(path: pathlib.Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_diff_lists_missing_primary_keys(world, capsys):
    tmp_path, _prod, _scratch, backend = world
    rc, plans = _diff(tmp_path, backend)
    assert rc == 0
    assert len(plans) == 1
    plan = json.loads(plans[0].read_text())
    assert plan["table"] == "config_key_slots"
    assert sorted(plan["pks"]) == [["slot-lost-2"], ["slot-lost-3"]]
    out = capsys.readouterr().out
    assert _sha(plans[0]) in out
    assert "missing 2" in out


def test_diff_records_export_sha256_from_stage(tmp_path, capsys):
    backend = d1_recover.SqliteBackend(tmp_path)
    export = tmp_path / "export.sql"
    export.write_text(f"{SCHEMA}\n{TOKEN_ROW}")
    _db(tmp_path, "prod", "")
    rc = d1_recover.main(
        ["stage", "--region", "eu", "--export", str(export), "--execute"],
        backend=backend,
        now=lambda: "20261218T100000Z",
    )
    assert rc == 0
    name = "recover-eu-20261218T100000Z"
    assert (tmp_path / (name + ".sqlite")).exists()
    # token and session tables are emptied in the scratch copy
    assert _rows(tmp_path / (name + ".sqlite"), "SELECT count(*) FROM refresh_tokens") == [(0,)]
    rc, plans = _diff(tmp_path, backend, table="organizations", scratch=name)
    assert rc == 0
    plan = json.loads(plans[0].read_text())
    assert plan["source_export_sha256"] == hashlib.sha256(export.read_bytes()).hexdigest()
    captured = capsys.readouterr()
    assert SECRET not in captured.out + captured.err


def test_stage_without_execute_creates_nothing(tmp_path, capsys):
    backend = d1_recover.SqliteBackend(tmp_path)
    export = tmp_path / "export.sql"
    export.write_text(SCHEMA)
    rc = d1_recover.main(
        ["stage", "--region", "eu", "--export", str(export)],
        backend=backend,
        now=lambda: "20261218T100000Z",
    )
    assert rc == 0
    assert not list(tmp_path.glob("recover-*"))
    assert "dry run" in capsys.readouterr().out


def test_apply_refuses_sha_mismatch(world):
    tmp_path, prod, _scratch, backend = world
    _rc, plans = _diff(tmp_path, backend)
    before = _rows(prod, "SELECT id FROM config_key_slots ORDER BY id")
    rc = d1_recover.main(
        ["apply", "--plan", str(plans[0]), "--plan-sha256", "0" * 64, "--confirm-production"],
        backend=backend,
    )
    assert rc != 0
    assert _rows(prod, "SELECT id FROM config_key_slots ORDER BY id") == before


def test_apply_refuses_purged_org_and_user(world):
    tmp_path, prod, scratch, backend = world
    con = sqlite3.connect(prod)
    con.execute("INSERT INTO organizations VALUES ('org-gone-9','Gone','2026-12-01T00:00:00Z')")
    con.commit()
    con.close()
    con = sqlite3.connect(scratch)
    con.execute("INSERT INTO organizations VALUES ('org-gone-9','Gone',NULL)")
    con.execute(
        "INSERT INTO config_key_slots VALUES ('slot-purged-org','org-gone-9','user-aaaa-1','w')"
    )
    con.commit()
    con.close()
    _rc, plans = _diff(tmp_path, backend)
    rc = d1_recover.main(
        ["apply", "--plan", str(plans[0]), "--plan-sha256", _sha(plans[0]), "--confirm-production"],
        backend=backend,
    )
    assert rc != 0
    assert _rows(prod, "SELECT count(*) FROM config_key_slots") == [(1,)]

    # a purged user: the user row is gone from production
    con = sqlite3.connect(scratch)
    con.execute("DELETE FROM config_key_slots WHERE id='slot-purged-org'")
    con.execute("INSERT INTO users VALUES ('user-purged-7','p@example.test','x')")
    con.execute(
        "INSERT INTO config_key_slots VALUES ('slot-purged-user','org-live-1','user-purged-7','w')"
    )
    con.commit()
    con.close()
    _rc, plans = _diff(tmp_path, backend)
    newest = max(plans, key=lambda p: p.stat().st_mtime_ns)
    rc = d1_recover.main(
        ["apply", "--plan", str(newest), "--plan-sha256", _sha(newest), "--confirm-production"],
        backend=backend,
    )
    assert rc != 0
    assert _rows(prod, "SELECT count(*) FROM config_key_slots") == [(1,)]


def test_apply_without_confirm_changes_nothing(world, capsys):
    tmp_path, prod, _scratch, backend = world
    _rc, plans = _diff(tmp_path, backend)
    rc = d1_recover.main(
        ["apply", "--plan", str(plans[0]), "--plan-sha256", _sha(plans[0])], backend=backend
    )
    assert rc == 0
    assert _rows(prod, "SELECT count(*) FROM config_key_slots") == [(1,)]
    assert "dry run" in capsys.readouterr().out
    assert not list(tmp_path.glob("**/rollback.sql"))


def test_apply_inserts_and_rollback_restores(world):
    tmp_path, prod, _scratch, backend = world
    _rc, plans = _diff(tmp_path, backend)
    rc = d1_recover.main(
        ["apply", "--plan", str(plans[0]), "--plan-sha256", _sha(plans[0]), "--confirm-production"],
        backend=backend,
    )
    assert rc == 0
    assert _rows(prod, "SELECT id FROM config_key_slots ORDER BY id") == [
        ("slot-keep-1",),
        ("slot-lost-2",),
        ("slot-lost-3",),
    ]
    rollback = list(tmp_path.glob("**/rollback.sql"))
    assert len(rollback) == 1
    assert "OR REPLACE" not in rollback[0].read_text()
    con = sqlite3.connect(prod)
    con.executescript(rollback[0].read_text())
    con.commit()
    con.close()
    assert _rows(prod, "SELECT id FROM config_key_slots ORDER BY id") == [("slot-keep-1",)]


def test_no_row_value_reaches_stdout_or_stderr(world, capsys):
    tmp_path, _prod, _scratch, backend = world
    _rc, plans = _diff(tmp_path, backend)
    d1_recover.main(
        ["apply", "--plan", str(plans[0]), "--plan-sha256", _sha(plans[0])], backend=backend
    )
    d1_recover.main(
        ["apply", "--plan", str(plans[0]), "--plan-sha256", _sha(plans[0]), "--confirm-production"],
        backend=backend,
    )
    d1_recover.main(
        ["apply", "--plan", str(plans[0]), "--plan-sha256", "f" * 64, "--confirm-production"],
        backend=backend,
    )
    d1_recover.main(["teardown", "--scratch", "recover-eu-test"], backend=backend)
    captured = capsys.readouterr()
    assert SECRET not in captured.out
    assert SECRET not in captured.err
    assert "a@example.test" not in captured.out + captured.err


def test_teardown_deletes_scratch_only_with_execute(world):
    _tmp, _prod, scratch, backend = world
    assert d1_recover.main(["teardown", "--scratch", "recover-eu-test"], backend=backend) == 0
    assert scratch.exists()
    assert (
        d1_recover.main(["teardown", "--scratch", "recover-eu-test", "--execute"], backend=backend)
        == 0
    )
    assert not scratch.exists()


def test_teardown_refuses_a_non_scratch_name(world):
    _tmp, prod, _scratch, backend = world
    assert d1_recover.main(["teardown", "--scratch", "prod", "--execute"], backend=backend) != 0
    assert prod.exists()


def test_fetch_lists_and_downloads_one_sealed_export(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    urls: list[str] = []

    def send(method: str, url: str, body: bytes | None, _headers: dict) -> tuple[int, bytes]:
        assert (method, body) == ("GET", None)
        urls.append(url)
        if "list-type" in url:
            return 200, b"<ListBucketResult><Key>account-eu/a-1.rdx</Key></ListBucketResult>"
        return 200, b"sealed"

    def fetch(*argv: str) -> int:
        return d1_recover.cmd_fetch(
            d1_recover.build_parser().parse_args(["fetch", "--region", "eu", *argv]), send
        )

    with pytest.raises(d1_recover.RecoverError, match="profile d1-recover"):
        fetch()
    monkeypatch.setenv("CLOUDFLARE_JOB_D1_EXPORT_READ_ACCESS_KEY_ID", "id-1")
    monkeypatch.setenv("CLOUDFLARE_JOB_D1_EXPORT_READ_SECRET_ACCESS_KEY", SECRET)
    assert fetch() == 0
    assert "account-eu/a-1.rdx" in capsys.readouterr().out
    out = tmp_path / "out"
    assert fetch("--key", "account-eu/a-1.rdx", "--out", str(out)) == 0
    assert (out / "a-1.rdx").read_bytes() == b"sealed"
    assert (out / "a-1.rdx").stat().st_mode & 0o777 == 0o600
    assert all(".eu.r2.cloudflarestorage.com/d1-exports-eu" in url for url in urls)
    with pytest.raises(d1_recover.RecoverError, match="not the name"):
        fetch("--key", "../a.rdx", "--out", str(out))
    assert SECRET not in capsys.readouterr().out
