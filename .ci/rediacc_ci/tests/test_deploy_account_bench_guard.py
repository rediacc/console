"""The destructive-migration guard of a `--company-bench` deploy: a bench company warns and records a D1 bookmark before the migrations run; a production company and a dry run with no credentials stay strict."""

from __future__ import annotations

import typing

import pytest

from rediacc_ci.deploy import console_executor, deploy_record, migration_guard
from rediacc_ci.deploy import deploy_account as port
from rediacc_ci.dev import git_bounded
from rediacc_ci.well_known import PRODUCT_DOMAIN

if typing.TYPE_CHECKING:
    import pathlib
import subprocess

ENV = {"CLOUDFLARE_API_TOKEN": "tok", "CLOUDFLARE_ACCOUNT_ID": "acct"}
BOOKMARK = "00000085-0000024c-00004c6d-8e61117bf38d7adb71b934ebbf891683"
ACCOUNT_FILE_REFUSALS = port.configs.account_file_refusals
CONFIG = "enterprise.acme.toml"
TOML = 'name = "account-acme"\n[[d1_databases]]\ndatabase_name = "acme-db"\n'
HELD = migration_guard.Guarded(
    "0218_drop_backup_exists_pins.sql",
    "requires PLAN-d1-scaling.md#LD1 (box LD1, sig 327ac9d3), which is still OPEN",
)


BUILD = "c" * 40


@pytest.fixture
def world(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch):
    """A company config in tmp, one pending guarded migration, and every remote seam recorded instead of run."""
    worker_dir = tmp_path / "workers" / "account"
    worker_dir.mkdir(parents=True)
    (worker_dir / CONFIG).write_text(TOML)
    events: list[str] = []
    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(migration_guard, "guarded", lambda _root, _dir: [HELD])
    monkeypatch.setattr(migration_guard, "read_applied", lambda _argv, _cwd: set())

    def bookmark(_cwd: pathlib.Path, database: str, config: str) -> str:
        events.append("bookmark %s %s" % (database, config))
        return BOOKMARK

    def run(argv: list[str]) -> int:
        events.append(" ".join(argv))
        return 0

    monkeypatch.setattr(deploy_record, "d1_bookmark", bookmark)
    monkeypatch.setattr(port, "_run", run)
    monkeypatch.setattr(port, "needs_npm_install", lambda *_a: False)
    monkeypatch.setattr(port, "portal_sitekey_refusal", lambda *_a: None)
    monkeypatch.setattr(port, "check_services", lambda *_a: None)
    # The cost binding has tests of its own; one below puts the real check back.
    monkeypatch.setattr(port.configs, "account_file_refusals", lambda *_a, **_k: [])
    monkeypatch.setattr(port, "check_queues", lambda *_a, **_k: [])
    monkeypatch.setattr(port, "portal_smoke", lambda *_a: None)
    monkeypatch.setattr(port, "build_commit", lambda _dir: BUILD)

    def company(bench: bool) -> None:
        target = console_executor.CompanyTarget(
            name="acme",
            company_id="cd33be6e4c499a226",
            region="eu",
            domain=PRODUCT_DOMAIN,
            account_config=worker_dir / CONFIG,
            bench=bench,
        )
        monkeypatch.setattr(port, "company_from_args", lambda _root, _args: target)

    return events, company


ARGV = ["--region", "eu", "--company", "acme"]


def _env(monkeypatch: pytest.MonkeyPatch, creds: bool) -> None:
    for key, value in ENV.items():
        if creds:
            monkeypatch.setenv(key, value)
        else:
            monkeypatch.delenv(key, raising=False)


@pytest.mark.parametrize("dry", [False, True])
@pytest.mark.parametrize("named", ["", "cfedcba9876543210", "cd33be6e4c499a226"])
def test_a_company_whose_cost_binding_names_another_company_is_not_deployed(
    world, monkeypatch, capsys, tmp_path, named, dry
) -> None:
    events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)
    path = tmp_path / CONFIG
    binding = (
        '[[services]]\nbinding = "AI_COSTS"\nservice = "ai-costs-bench-eu"\nentrypoint = "AiCosts"\n'
        'props = { companyId = "%s" }\n' % named
    )
    path.write_text(TOML + (binding if named else ""), encoding="utf-8")
    monkeypatch.setattr(
        port.configs,
        "account_file_refusals",
        lambda _path, *a, **k: ACCOUNT_FILE_REFUSALS(path, *a, **k),
    )
    own = named == "cd33be6e4c499a226"
    status = port.main([*ARGV, *(["--dry-run"] if dry else [])])
    assert (status == 0) is own
    if not own or not dry:
        assert bool(events) is own
    assert ("nothing was deployed: " in capsys.readouterr().err) is not own


def test_bench_company_warns_and_bookmarks_before_the_migrations(
    world, monkeypatch, capsys
) -> None:
    events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)
    assert port.main(ARGV) == 0
    assert events[0] == "bookmark acme-db %s" % CONFIG
    applied = [i for i, e in enumerate(events) if " d1 migrations apply " in e]
    assert applied
    assert applied[0] > 0
    out = capsys.readouterr().out
    assert "warning only" in out
    assert BOOKMARK in out
    assert "d1 time-travel restore" in out


def test_bench_company_refuses_when_no_bookmark_can_be_taken(world, monkeypatch) -> None:
    events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)

    def no_bookmark(*_a: object) -> str:
        raise deploy_record.RecordError("NO D1 BOOKMARK for acme-db")

    monkeypatch.setattr(deploy_record, "d1_bookmark", no_bookmark)
    assert port.main(ARGV) == 1
    assert not [e for e in events if " d1 migrations apply " in e]


def test_production_company_stays_strict(world, monkeypatch) -> None:
    events, company = world
    company(bench=False)
    _env(monkeypatch, creds=True)
    assert port.main(ARGV) == 1
    assert events == []


def test_bench_dry_run_without_credentials_stays_strict(world, monkeypatch) -> None:
    events, company = world
    company(bench=True)
    _env(monkeypatch, creds=False)
    assert port.main([*ARGV, "--dry-run"]) == 1
    assert events == []


def test_bench_dry_run_with_credentials_names_the_bookmark_and_takes_none(
    world, monkeypatch, capsys
) -> None:
    events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)
    monkeypatch.setattr(port, "_has_credentials", lambda _env: True)
    assert port.main([*ARGV, "--dry-run"]) == 0
    assert events == []
    assert "would take a D1 bookmark" in capsys.readouterr().out


def test_a_company_deploy_records_its_build_commit_in_the_wrangler_message(
    world, monkeypatch
) -> None:
    events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)
    assert port.main(ARGV) == 0
    deploys = [e for e in events if " deploy --config " in e]
    assert len(deploys) == 1, events
    assert deploys[0].endswith("--message build:%s" % BUILD)


def test_a_company_deploy_whose_build_commit_is_unreadable_deploys_nothing(
    world, monkeypatch
) -> None:
    events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)
    monkeypatch.setattr(port, "build_commit", lambda _dir: "")
    assert port.main(ARGV) == 1
    assert events == []


def test_build_commit_reads_the_head_of_a_git_tree_and_nothing_elsewhere(tmp_path) -> None:
    assert port.build_commit(tmp_path / "absent") == ""
    repo = tmp_path / "repo"
    repo.mkdir()
    git = ["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@example.com"]
    for argv in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "x"]):
        subprocess.run([*git, *argv], check=True, capture_output=True)
    head = subprocess.run([*git, "rev-parse", "HEAD"], check=True, capture_output=True, text=True)
    assert port.build_commit(repo) == head.stdout.strip()
    assert port.deploy_argv("c.toml", "d" * 40)[-2:] == ["--message", "build:" + "d" * 40]
    assert "--message" not in port.deploy_argv("c.toml")


def test_build_commit_reads_a_checkout_whose_path_holds_a_space(tmp_path) -> None:
    repo = tmp_path / "My Projects" / "account"
    repo.mkdir(parents=True)
    git = ["git", "-C", str(repo), "-c", "user.name=t", "-c", "user.email=t@example.com"]
    for argv in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "x"]):
        subprocess.run([*git, *argv], check=True, capture_output=True)
    head = subprocess.run([*git, "rev-parse", "HEAD"], check=True, capture_output=True, text=True)
    assert port.build_commit(repo) == head.stdout.strip()


def test_build_commit_refuses_a_directory_inside_another_git_tree(tmp_path) -> None:
    outer = tmp_path / "outer"
    inner = outer / "private" / "account"
    inner.mkdir(parents=True)
    git = ["git", "-C", str(outer), "-c", "user.name=t", "-c", "user.email=t@example.com"]
    for argv in (["init", "-q"], ["commit", "-q", "--allow-empty", "-m", "x"]):
        subprocess.run([*git, *argv], check=True, capture_output=True)
    # control: the outer tree itself still reads.
    assert port.build_commit(outer) != ""
    assert port.build_commit(inner) == ""


def test_a_dry_run_company_deploy_does_not_need_a_readable_build_commit(
    world, monkeypatch, capsys
) -> None:
    _events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)
    monkeypatch.setattr(port, "_has_credentials", lambda _env: True)
    monkeypatch.setattr(port, "build_commit", lambda _dir: "")
    assert port.main([*ARGV, "--dry-run"]) == 0
    assert "cannot be read" not in capsys.readouterr().err
    # control: the same unreadable commit on a real deploy is refused.
    assert port.main(ARGV) == 1


def test_a_stub_company_deploy_does_not_need_a_readable_build_commit(
    world, monkeypatch, capsys, tmp_path
) -> None:
    _events, company = world
    company(bench=True)
    _env(monkeypatch, creds=True)
    monkeypatch.setattr(port, "build_commit", lambda _dir: "")
    (tmp_path / "workers" / "account" / CONFIG).write_text(
        'compatibility_date = "2026-01-01"\n' + TOML
    )
    assert port.main([*ARGV, "--stub", "--dry-run"]) == 0
    assert "cannot be read" not in capsys.readouterr().err
    # control: the refusal does reach stderr, so the absence above means something.
    assert port.main(ARGV) == 1
    assert "cannot be read" in capsys.readouterr().err


def test_build_commit_is_empty_when_git_outlives_its_bound(monkeypatch, tmp_path) -> None:
    def run(argv, **_kwargs):
        return git_bounded.GitResult(argv, git_bounded.TIMEOUT_RC, "", "timed out", timed_out=True)

    monkeypatch.setattr(port.git_bounded, "run", run)
    assert port.build_commit(tmp_path) == ""
