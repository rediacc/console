"""The export half of the destructive-migration guard (agent/plans/PLAN-d1-recovery-readiness.md Design 5, box DR2).

A pending migration carrying `-- destructive-ok:` is admitted only with an export of that database taken in this
run after the bookmark, sealed to at least two recipients and uploaded. Before DR2 such a migration was admitted
with nothing (the red-first test below).
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.deploy import console_executor, deploy_record
from rediacc_ci.deploy import deploy_account as port
from rediacc_ci.deploy import migration_guard as mg
from rediacc_ci.ops import backup_d1
from rediacc_ci.well_known import PRODUCT_DOMAIN

if TYPE_CHECKING:
    import pathlib

DESTRUCTIVE = "-- destructive-ok: drops the retired slots table on purpose\nDROP TABLE old_slots;\n"
PLAIN = "CREATE TABLE t (id INTEGER);\n"


def _dir(tmp_path: pathlib.Path) -> pathlib.Path:
    d = tmp_path / "migrations"
    d.mkdir()
    (d / "0001_init.sql").write_text(PLAIN)
    (d / "0002_drop.sql").write_text(DESTRUCTIVE)
    return d


def _record(**over: object) -> dict:
    rec = {
        "database": "account-eu",
        "bookmark": "bm-1",
        "object_key": "account-eu/2026-12-18T12-00-00Z.rdx",
        "sha256": "ab" * 32,
        "recipients": ["45cffceab73d867f", "0123456789abcdef"],
        "uploaded": True,
    }
    rec.update(over)
    return rec


def test_destructive_pending_lists_only_unapplied_destructive_migrations(
    tmp_path: pathlib.Path,
) -> None:
    d = _dir(tmp_path)
    assert mg.destructive_pending(d, set()) == ["0002_drop.sql"]
    assert mg.destructive_pending(d, {"0002_drop"}) == []


def test_a_destructive_pending_migration_with_no_export_is_refused(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)
    # Before DR2 the box-only guard admitted this tree: no `requires:` header, so nothing was guarded.
    assert mg.judge(tmp_path, d, set, target="account-eu").refuse is False
    v = mg.judge_export(
        d,
        lambda: {"0001_init"},
        target="account-eu",
        database="account-eu",
        bookmark="bm-1",
        record=None,
    )
    assert v.refuse is True
    assert any("0002_drop.sql" in line and "export" in line for line in v.lines)


def test_a_recorded_export_admits(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)
    v = mg.judge_export(
        d, set, target="account-eu", database="account-eu", bookmark="bm-1", record=_record()
    )
    assert v.refuse is False
    assert any("admitted" in line for line in v.lines)


def test_no_destructive_pending_reads_nothing_and_says_nothing(tmp_path: pathlib.Path) -> None:
    d = tmp_path / "m"
    d.mkdir()
    (d / "0001_init.sql").write_text(PLAIN)

    def never() -> set[str]:
        raise AssertionError("applied set read with no destructive migration")

    v = mg.judge_export(d, never, target="t", database="account-eu", bookmark="bm-1", record=None)
    assert (v.refuse, v.lines) == (False, [])


def test_export_problems_name_every_gap() -> None:
    assert mg.export_problems(_record(), database="account-eu", bookmark="bm-1") == []
    cases = {
        "another database": _record(database="account-us"),
        "bookmark": _record(bookmark="bm-0"),
        "not uploaded": _record(uploaded=False),
        "object key": _record(object_key=""),
        "sha256": _record(sha256="nope"),
        "recipients": _record(recipients=["45cffceab73d867f"]),
    }
    for word, rec in cases.items():
        problems = mg.export_problems(rec, database="account-eu", bookmark="bm-1")
        assert any(word in p for p in problems), (word, problems)


def test_an_unreadable_applied_set_refuses(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)

    def unknown() -> set[str]:
        raise mg.AppliedUnknownError("no Cloudflare credentials")

    v = mg.judge_export(
        d, unknown, target="t", database="account-eu", bookmark="bm-1", record=_record()
    )
    assert v.refuse is True


def test_bench_only_warns(tmp_path: pathlib.Path) -> None:
    d = _dir(tmp_path)
    v = mg.judge_export(
        d, set, target="t", database="account-eu", bookmark="bm-1", record=None, bench=True
    )
    assert v.refuse is False
    assert v.lines
    assert v.lines[0].startswith("! ")


# --- deploy_account: the export step before a destructive migration ---------------------------------------------

_TOML = """name = "account-acme"
[[d1_databases]]
database_name = "acme-db"
migrations_dir = "migrations"
[[services]]
binding = "AI_COSTS"
service = "ai-costs-bench-eu"
entrypoint = "AiCosts"
props = { companyId = "cd33be6e4c499a226" }
"""
_ENV = {"CLOUDFLARE_API_TOKEN": "tok", "CLOUDFLARE_ACCOUNT_ID": "acct"}
ARGV = ["--region", "eu", "--company", "acme"]


def _target(worker_dir: pathlib.Path, *, bench: bool) -> console_executor.CompanyTarget:
    return console_executor.CompanyTarget(
        name="acme",
        company_id="cd33be6e4c499a226",
        region="eu",
        domain=PRODUCT_DOMAIN,
        account_config=worker_dir / "enterprise.acme.toml",
        bench=bench,
    )


@pytest.fixture
def deploy(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch):
    worker_dir = tmp_path / "workers" / "account"
    worker_dir.mkdir(parents=True)
    (worker_dir / "enterprise.acme.toml").write_text(_TOML)
    _dir(worker_dir)
    events: list[str] = []
    for key, value in _ENV.items():
        monkeypatch.setenv(key, value)
    monkeypatch.setenv("D1_EXPORT_RECORD", str(tmp_path / "rec.json"))
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(mg, "read_applied", lambda _argv, _cwd: {"0001_init"})
    monkeypatch.setattr(deploy_record, "d1_bookmark", lambda *_a: "bm-1")

    def run_step(argv):
        events.append(" ".join(argv))
        return 0

    monkeypatch.setattr(port, "_run", run_step)
    monkeypatch.setattr(port, "needs_npm_install", lambda *_a: False)
    monkeypatch.setattr(port, "portal_sitekey_refusal", lambda *_a: None)
    monkeypatch.setattr(port, "check_services", lambda *_a: None)
    monkeypatch.setattr(port, "check_queues", lambda *_a, **_k: [])
    monkeypatch.setattr(port, "portal_smoke", lambda *_a: None)
    monkeypatch.setattr(port, "build_commit", lambda _dir: "c" * 40)
    target = _target(worker_dir, bench=True)
    monkeypatch.setattr(port, "company_from_args", lambda _root, _args: target)
    return events, tmp_path


def _fake_export(calls: list, **over: object):
    def export_sealed(_env, db, bookmark, _dir, *, region, **_k):
        calls.append((db, bookmark, region))
        return backup_d1.ExportRecord(
            database=db,
            bookmark=bookmark,
            region=region,
            bucket="b",
            object_key="acme-db/x.rdx",
            sha256="ab" * 32,
            recipients=("45cffceab73d867f", "0123456789abcdef"),
            stamp="s",
            local_path="/x",
            uploaded=bool(over.get("uploaded", True)),
        )

    return export_sealed


def _applied(events: list[str]) -> bool:
    return any(" d1 migrations apply " in e for e in events)


def test_deploy_exports_and_seals_before_a_destructive_migration(deploy, monkeypatch) -> None:
    events, tmp_path = deploy
    calls: list = []
    monkeypatch.setattr(backup_d1, "export_sealed", _fake_export(calls))
    assert port.main(ARGV) == 0
    assert calls == [("acme-db", "bm-1", "eu")]
    assert json.loads((tmp_path / "rec.json").read_text())["object_key"] == "acme-db/x.rdx"
    assert _applied(events)


def test_deploy_refuses_a_destructive_migration_when_the_export_is_not_uploaded(
    deploy, monkeypatch
) -> None:
    events, tmp_path = deploy
    target = _target(tmp_path / "workers" / "account", bench=False)
    monkeypatch.setattr(port, "company_from_args", lambda _root, _args: target)
    monkeypatch.setattr(port.export_seal, "holds_test_keys", lambda _p: False)
    monkeypatch.setattr(backup_d1, "export_sealed", _fake_export([], uploaded=False))
    assert port.main(ARGV) == 1
    assert not _applied(events)


def test_bench_only_warns_when_the_export_is_not_uploaded(deploy, monkeypatch, capsys) -> None:
    events, _ = deploy
    monkeypatch.setattr(backup_d1, "export_sealed", _fake_export([], uploaded=False))
    assert port.main(ARGV) == 0
    assert "export was not uploaded" in capsys.readouterr().out
    assert _applied(events)


def test_deploy_refuses_when_the_export_fails(deploy, monkeypatch) -> None:
    events, _ = deploy

    def boom(*_a, **_k):
        raise backup_d1.ExportError("wrangler d1 export failed")

    monkeypatch.setattr(backup_d1, "export_sealed", boom)
    assert port.main(ARGV) == 1
    assert not _applied(events)


def test_deploy_refuses_test_recipients_off_bench(deploy, monkeypatch) -> None:
    events, tmp_path = deploy
    calls: list = []
    monkeypatch.setattr(port.export_seal, "holds_test_keys", lambda _p: True)
    target = _target(tmp_path / "workers" / "account", bench=False)
    monkeypatch.setattr(port, "company_from_args", lambda _root, _args: target)
    monkeypatch.setattr(backup_d1, "export_sealed", _fake_export(calls))
    assert port.main(ARGV) == 1
    assert calls == []
    assert not _applied(events)


def test_deploy_without_a_destructive_migration_exports_nothing(deploy, monkeypatch) -> None:
    events, tmp_path = deploy
    (tmp_path / "workers" / "account" / "migrations" / "0002_drop.sql").write_text(PLAIN)
    calls: list = []
    monkeypatch.setattr(backup_d1, "export_sealed", _fake_export(calls))
    assert port.main(ARGV) == 0
    assert calls == []
    assert not (tmp_path / "rec.json").exists()
    assert _applied(events)


def test_dry_run_says_it_would_export(deploy, capsys) -> None:
    _ = deploy
    assert port.main([*ARGV, "--dry-run"]) == 0
    assert "would export and seal cd33be6e4c499a226-db" in capsys.readouterr().out
