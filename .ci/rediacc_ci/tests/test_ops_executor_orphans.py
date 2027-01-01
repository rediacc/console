"""Tests for `rediacc_ci.ops.executor_orphans`: the SQL runs against a seeded SQLite with executor and non-executor events, and the D1 path against a fake `npx` (wrangler) on a scratch PATH. No credential, no network."""

from __future__ import annotations

import contextlib
import json
import os
import sqlite3
import stat
import typing

import pytest

from rediacc_ci.ops import executor_orphans as mod

if typing.TYPE_CHECKING:
    import pathlib

ORG = "org12345678-aaaa-bbbb"
OTHER_ORG = "orgabcdefgh-cccc-dddd"

SCHEMA = (
    "CREATE TABLE event_log (id TEXT PRIMARY KEY, type TEXT NOT NULL, source TEXT NOT NULL, "
    "org_id TEXT, data TEXT, timestamp TEXT NOT NULL)"
)

# The GUID the executor ships on a fork event (audit.ts repositoryIdentity), passed through unchanged.
FORK_GUID = "e9304ffc-0c96-47f2-a2fb-6076c1df6f52"
EXECUTOR = {"commandPath": "repo create", "functionName": "x", "success": True}
# (id, type, source, org, data, timestamp)
SEED = [
    (
        "e1",
        "cli.repo.create",
        "cli",
        ORG,
        {"machineName": "m1", "repoName": "alpha", **EXECUTOR},
        "2026-11-20T10:00:00Z",
    ),
    (
        "e2",
        "cli.repo.fork",
        "cli",
        ORG,
        {"machineName": "m1", "repoName": "alpha", "guid": FORK_GUID, **EXECUTOR},
        "2026-11-20T11:00:00Z",
    ),
    (
        "e3",
        "cli.machine.provision",
        "cli",
        OTHER_ORG,
        {"machineName": "vm9", **EXECUTOR},
        "2026-11-20T12:00:00Z",
    ),
    # Controls that must not appear: a CLI's own event (no commandPath), a type outside the three, another source.
    (
        "c1",
        "cli.repo.create",
        "cli",
        ORG,
        {"machineName": "m1", "repoName": "own-cli"},
        "2026-11-20T09:00:00Z",
    ),
    (
        "c2",
        "cli.repo.up",
        "cli",
        ORG,
        {"machineName": "m1", "repoName": "alpha", **EXECUTOR},
        "2026-11-20T13:00:00Z",
    ),
    (
        "c3",
        "cli.repo.create",
        "portal",
        ORG,
        {"machineName": "m1", "repoName": "portal", **EXECUTOR},
        "2026-11-20T14:00:00Z",
    ),
]


def seed(path: pathlib.Path, rows: list[tuple] | None = None) -> pathlib.Path:
    with contextlib.closing(sqlite3.connect(path)) as conn:
        conn.execute(SCHEMA)
        for rid, kind, source, org, data, at in SEED if rows is None else rows:
            conn.execute(
                "INSERT INTO event_log VALUES (?, ?, ?, ?, ?, ?)",
                (rid, kind, source, org, json.dumps(data), at),
            )
        conn.commit()
    return path


@pytest.fixture
def db(tmp_path: pathlib.Path) -> pathlib.Path:
    return seed(tmp_path / "account.db")


def _run(*argv: str) -> int:
    return mod.main(list(argv))


def test_sql_selects_only_executor_events(db: pathlib.Path) -> None:
    events = [mod.to_event(r) for r in mod.read_sqlite(db)]
    assert [e["function"] for e in events] == [
        "repository_create",
        "repository_fork",
        "machine_provision",
    ]
    repos = {e["repo"] for e in events}
    assert "own-cli" not in repos
    assert "portal" not in repos


def test_json_contract_is_one_line_per_event(
    db: pathlib.Path, capsys: pytest.CaptureFixture
) -> None:
    assert _run("list", "--target", "onprem", "--sqlite", str(db), "--json") == 0
    out = capsys.readouterr()
    lines = out.out.splitlines()
    assert len(lines) == 3
    first = json.loads(lines[0])
    assert list(first) == ["org", "machine", "repo", "guid", "at", "function"]
    assert first == {
        "org": "org12345",
        "machine": "m1",
        "repo": "alpha",
        "guid": None,
        "at": "2026-11-20T10:00:00Z",
        "function": "repository_create",
    }
    assert json.loads(lines[1])["guid"] == FORK_GUID
    assert json.loads(lines[2])["repo"] is None
    assert ORG not in out.out
    assert ORG not in out.err


def test_table_has_a_header_and_a_row_per_event(
    db: pathlib.Path, capsys: pytest.CaptureFixture
) -> None:
    assert _run("list", "--target", "onprem", "--sqlite", str(db)) == 0
    lines = capsys.readouterr().out.splitlines()
    assert lines[0].split() == list(mod.FIELDS)
    assert len(lines) == 4
    assert "repository_fork" in lines[2]


def test_no_events_prints_no_stdout(tmp_path: pathlib.Path, capsys: pytest.CaptureFixture) -> None:
    empty = seed(tmp_path / "empty.db", [SEED[3]])
    assert _run("list", "--target", "onprem", "--sqlite", str(empty), "--json") == 0
    out = capsys.readouterr()
    assert out.out == ""
    assert "0 executor event" in out.err


def test_env_file_names_the_sqlite(
    db: pathlib.Path, tmp_path: pathlib.Path, capsys: pytest.CaptureFixture
) -> None:
    env = tmp_path / "stack.env"
    env.write_text("OTHER=1\n%s=%s\n" % (mod.SQLITE_ENV_KEY, db), encoding="utf-8")
    assert _run("list", "--target", "onprem", "--env", str(env), "--json") == 0
    assert len(capsys.readouterr().out.splitlines()) == 3


def test_env_file_without_the_key_is_refused(tmp_path: pathlib.Path) -> None:
    env = tmp_path / "stack.env"
    env.write_text("OTHER=1\n", encoding="utf-8")
    assert _run("list", "--target", "onprem", "--env", str(env)) == 1


def test_missing_or_foreign_sqlite_is_refused(tmp_path: pathlib.Path) -> None:
    assert _run("list", "--target", "onprem", "--sqlite", str(tmp_path / "none.db")) == 1
    other = tmp_path / "other.db"
    with contextlib.closing(sqlite3.connect(other)) as conn:
        conn.execute("CREATE TABLE t (a)")
    assert _run("list", "--target", "onprem", "--sqlite", str(other)) == 1


def test_onprem_needs_exactly_one_source(db: pathlib.Path) -> None:
    assert _run("list", "--target", "onprem") == 1
    assert _run("list", "--target", "onprem", "--sqlite", str(db), "--env", "x") == 1


def test_sqlite_flag_on_a_remote_target_is_refused(db: pathlib.Path) -> None:
    assert _run("list", "--target", "stable", "--region", "eu", "--sqlite", str(db)) == 1


def test_the_source_is_opened_read_only(db: pathlib.Path) -> None:
    before = db.read_bytes()
    mod.read_sqlite(db)
    assert db.read_bytes() == before
    assert not list(db.parent.glob("account.db-*"))


FAKE_NPX = """#!/usr/bin/env python3
import json, os, sys
with open(os.environ["FAKE_LOG"], "a") as f:
    f.write(json.dumps(["npx"] + sys.argv[1:]) + "\\n")
sys.stdout.write(os.environ.get("FAKE_NPX_OUT", ""))
sys.exit(int(os.environ.get("FAKE_NPX_RC", "0")))
"""


@pytest.fixture
def fake(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> pathlib.Path:
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    path = bin_dir / "npx"
    path.write_text(FAKE_NPX, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    log = tmp_path / "calls.jsonl"
    log.write_text("", encoding="utf-8")
    monkeypatch.setenv("PATH", str(bin_dir) + os.pathsep + os.environ["PATH"])
    monkeypatch.setenv("FAKE_LOG", str(log))
    # The real configs all bind TELEMETRY; this fixture stands for a config that does not, which reads D1.
    monkeypatch.setattr(mod, "telemetry_dataset", lambda _path: None)
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "cf-token-secret-value")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    row = {
        "org_id": ORG,
        "type": "cli.repo.create",
        "at": "2026-11-20T10:00:00Z",
        "machine": "m1",
        "repo": "alpha",
        "guid": None,
    }
    monkeypatch.setenv("FAKE_NPX_OUT", json.dumps([{"success": True, "results": [row]}]))
    return log


def test_d1_read_is_one_select_and_prints_the_contract(
    fake: pathlib.Path, capsys: pytest.CaptureFixture
) -> None:
    assert _run("list", "--target", "stable", "--region", "eu", "--json") == 0
    out = capsys.readouterr()
    assert json.loads(out.out)["org"] == "org12345"
    assert ORG not in out.out + out.err
    (call,) = [json.loads(line) for line in fake.read_text().splitlines()]
    assert call[:6] == ["npx", "--no-install", "wrangler", "d1", "execute", "account-eu"]
    assert "--remote" in call
    command = call[call.index("--command") + 1]
    assert command.startswith("SELECT ")
    assert "commandPath" in command
    assert "INSERT" not in command.upper()
    assert "cf-token-secret-value" not in " ".join(call)


@pytest.mark.usefixtures("fake")
def test_d1_failure_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FAKE_NPX_RC", "1")
    assert _run("list", "--target", "stable", "--region", "eu") == 1


@pytest.mark.usefixtures("fake")
def test_d1_output_without_rows_is_unverified(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("FAKE_NPX_OUT", "no json here")
    assert _run("list", "--target", "stable", "--region", "eu") == 1


def test_stable_without_a_region_reads_every_region(fake: pathlib.Path) -> None:
    assert _run("list", "--target", "stable", "--json") == 0
    calls = [json.loads(line) for line in fake.read_text().splitlines()]
    assert {c[5] for c in calls} == {"account-eu", "account-us", "account-asia"}


def test_missing_credentials_under_a_bound_profile_are_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    monkeypatch.setenv("REDIACC_BWS_PROFILES", mod.PROFILE)
    assert _run("list", "--target", "stable", "--region", "eu") == 1


def test_a_sqlite_path_with_uri_metacharacters_is_opened_read_only(
    db: pathlib.Path, tmp_path: pathlib.Path
) -> None:
    """Review 8ce79813.1: `?` and `#` in the path are percent-encoded, not read as the query or fragment."""
    odd = tmp_path / "w?x#y.db"
    odd.write_bytes(db.read_bytes())
    assert [e["repo"] for e in map(mod.to_event, mod.read_sqlite(odd))] == [
        e["repo"] for e in map(mod.to_event, mod.read_sqlite(db))
    ]
    with pytest.raises(mod.RefusedError):
        mod.read_sqlite(tmp_path / "missing?mode=rw.db")


def test_a_region_with_the_onprem_target_is_refused(db: pathlib.Path) -> None:
    """Review 8ce79813.3."""
    assert _run("list", "--target", "onprem", "--sqlite", str(db), "--region", "eu") == 1
    assert _run("list", "--target", "onprem", "--sqlite", str(db)) == 0


def test_missing_credentials_with_no_bound_profile_reexecute_under_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Review 8ce79813.2: no credentials and the profile not bound re-runs the same argv under the profile."""
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID", raising=False)
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    seen: list[list[str]] = []

    def reexec(_args: object, argv: list[str] | None) -> int:
        seen.append(list(argv or []))
        return 7

    monkeypatch.setattr(mod, "_reexec", reexec)
    argv = ["list", "--target", "stable", "--region", "eu"]
    assert _run(*argv) == 7
    assert seen == [argv]


AE_ROW = {
    "at": "2026-11-20 10:00:00",
    "type": "cli.repo.create",
    "org_id": ORG,
    "data": json.dumps({"machineName": "m1", "repoName": "alpha", **EXECUTOR}),
}
AE_OWN_CLI_ROW = {**AE_ROW, "data": json.dumps({"machineName": "m1", "repoName": "own-cli"})}


@pytest.fixture
def ae(monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path) -> list[tuple[str, str]]:
    """Real wrangler configs (they bind TELEMETRY), a faked AE SQL API, and a PATH npx that reports when D1 is touched."""
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    npx = bin_dir / "npx"
    npx.write_text("#!/bin/sh\necho D1 TOUCHED >&2\nexit 9\n", encoding="utf-8")
    npx.chmod(npx.stat().st_mode | stat.S_IXUSR)
    monkeypatch.setenv("PATH", str(bin_dir) + os.pathsep + os.environ["PATH"])
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "cf-token-secret-value")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    calls: list[tuple[str, str]] = []

    def client(account: str, sql: str) -> list[dict]:
        calls.append((account, sql))
        return [AE_ROW, AE_OWN_CLI_ROW]

    monkeypatch.setattr(mod, "ae_client", lambda: client)
    return calls


def test_bench_reads_analytics_engine_and_finds_the_orphan(
    ae: list[tuple[str, str]], capsys: pytest.CaptureFixture
) -> None:
    assert _run("list", "--target", "bench", "--json") == 0
    out = capsys.readouterr()
    (event,) = [json.loads(line) for line in out.out.splitlines()]
    assert event == {
        "org": "org12345",
        "machine": "m1",
        "repo": "alpha",
        "guid": None,
        "at": "2026-11-20T10:00:00Z",
        "function": "repository_create",
    }
    assert "D1 TOUCHED" not in out.err
    ((account, sql),) = ae
    assert account == "acct"
    assert " FROM telemetry_bench " in sql
    assert "commandPath" in sql
    assert ORG not in out.out + out.err


def test_the_analytics_engine_read_orders_by_a_selected_column() -> None:
    """The SQL API answers 422 ("unable to find type of column") for an ORDER BY on a column the SELECT renames."""
    selected, rest = mod.EVENTS_AE_SQL.removeprefix("SELECT ").split(" FROM ", 1)
    names = {column.split(" AS ")[-1].strip() for column in selected.split(",")}
    order = rest.split("ORDER BY ", 1)[1]
    assert {key.split()[0] for key in order.split(",")} <= names


def test_stable_reads_every_region_dataset_from_analytics_engine(
    ae: list[tuple[str, str]],
) -> None:
    assert _run("list", "--target", "stable", "--json") == 0
    assert [sql.split(" FROM ")[1].split(" ")[0] for _, sql in ae] == [
        "telemetry_asia",
        "telemetry_eu",
        "telemetry_us",
    ]


@pytest.mark.usefixtures("ae")
def test_an_unreachable_sql_api_is_an_error_not_zero_orphans(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture
) -> None:
    def client(_account: str, _sql: str) -> list[dict]:
        raise mod.d1_size_report.RegionError("analytics engine unreachable")

    monkeypatch.setattr(mod, "ae_client", lambda: client)
    assert _run("list", "--target", "bench", "--json") == 1
    out = capsys.readouterr()
    assert out.out == ""
    assert mod.AE_CODE in out.err


@pytest.mark.usefixtures("ae")
@pytest.mark.parametrize(
    "bad",
    [
        {**AE_ROW, "data": "{trunc"},
        {**AE_ROW, "data": "[1]"},
        {k: v for k, v in AE_ROW.items() if k != "at"},
    ],
    ids=["truncated-json", "not-an-object", "missing-at"],
)
def test_an_unparsable_ae_row_is_an_error(
    monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture, bad: dict
) -> None:
    monkeypatch.setattr(mod, "ae_client", lambda: lambda _a, _s: [bad])
    assert _run("list", "--target", "bench") == 1
    err = capsys.readouterr().err
    assert mod.AE_CODE in err
    assert "cannot be parsed" in err
    assert "cannot be read" not in err
