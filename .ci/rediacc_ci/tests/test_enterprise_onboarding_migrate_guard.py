"""The onboarding `migrate` step runs the destructive-migration guard before `wrangler d1 migrations apply` (worklist #55dfdeff). Nothing here reaches Cloudflare: the runner seam answers every wrangler call."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.core import wrangler
from rediacc_ci.enterprise import onboarding
from rediacc_ci.enterprise.onboarding import Proc

if TYPE_CHECKING:
    import pathlib

T0 = "2026-12-18T00:00:00Z"
CID = "c0123456789abcdef"
PLAN = "# PLAN fx\n\n## Tasks\n\n- [ ] K-M1 [operator] Re-enroll the stores first.\n"
GUARDED = "-- requires: PLAN-fx.md#K-M1\nDELETE FROM `a`;\n"


def _tree(tmp_path: pathlib.Path, *, held: bool = False) -> pathlib.Path:
    """A repo root with one plan, an account drizzle dir holding a guarded migration (or holding it back), and the company config the configs step writes."""
    root = tmp_path / "repo"
    (root / "agent" / "plans").mkdir(parents=True)
    (root / "agent" / "plans" / "PLAN-fx.md").write_text(PLAN, encoding="utf-8")
    drizzle = root / "private" / "account" / "drizzle"
    drizzle.mkdir(parents=True)
    (drizzle / "0001_init.sql").write_text("CREATE TABLE `a` (`b` text);\n", encoding="utf-8")
    target = drizzle
    if held:
        target = root / "private" / "account" / "drizzle-held"
        target.mkdir()
    (target / "0002_guarded.sql").write_text(GUARDED, encoding="utf-8")
    worker = root.joinpath(*onboarding.pc.ACCOUNT_REL)
    worker.mkdir(parents=True)
    (worker / "enterprise.acme.toml").write_text(
        '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-acme"\n'
        'migrations_dir = "../../private/account/drizzle"\n',
        encoding="utf-8",
    )
    return root


def _ctx(bench: bool = False) -> onboarding.Context:
    req = onboarding.Request(
        name="acme", region="eu", owner="o@acme.example", storage_gb=10, bench=bench
    )
    return onboarding.Context(
        plan=onboarding.plan_for(req, CID), query=lambda *_a: [], details={}, now=T0
    )


def _runner(applied: list[str] | None):
    """Answers the applied-set read with `applied` (None: no migrations table) and records every call."""
    calls: list[list[str]] = []

    def run(argv, *, cwd=None):
        del cwd
        rest = argv[len(wrangler.ARGV) :]
        calls.append(rest)
        if rest[:2] == ["d1", "execute"]:
            if applied is None:
                return Proc(1, "", "no such table: d1_migrations")
            return Proc(
                0, json.dumps([{"success": True, "results": [{"name": n} for n in applied]}]), ""
            )
        return Proc(0, "", "")

    return run, calls


def _migrate(root: pathlib.Path, runner, bench: bool = False) -> None:
    onboarding.live_actions(runner=runner, out_root=root, root=root)["migrate"](_ctx(bench))


def _applies(calls) -> bool:
    return any(c[:3] == ["d1", "migrations", "apply"] for c in calls)


def test_a_pending_guarded_migration_refuses_before_the_apply(tmp_path: pathlib.Path) -> None:
    root = _tree(tmp_path)
    run, calls = _runner(["0001_init.sql"])
    with pytest.raises(
        onboarding.OnboardingError, match=r"migration guard refused.*0002_guarded\.sql.*K-M1"
    ):
        _migrate(root, run)
    assert not _applies(calls)


def test_the_held_migration_lets_the_apply_run_without_a_read(tmp_path: pathlib.Path) -> None:
    root = _tree(tmp_path, held=True)
    run, calls = _runner(["0001_init.sql"])
    _migrate(root, run)
    assert [c[:2] for c in calls] == [["d1", "migrations"]]


def test_a_fresh_company_database_admits_the_guarded_migration(tmp_path: pathlib.Path) -> None:
    root = _tree(tmp_path)
    run, calls = _runner(None)
    _migrate(root, run)
    assert calls[0][:2] == ["d1", "execute"]
    assert _applies(calls)


def test_an_unreadable_applied_set_refuses(tmp_path: pathlib.Path) -> None:
    root = _tree(tmp_path)

    def run(argv, *, cwd=None):
        del cwd
        return Proc(1, "", "rate limited") if "execute" in argv else Proc(0, "", "")

    with pytest.raises(onboarding.OnboardingError, match="UNCHECKED"):
        _migrate(root, run)


def test_a_bench_company_only_warns(
    tmp_path: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    root = _tree(tmp_path)
    run, calls = _runner(["0001_init.sql"])
    _migrate(root, run, bench=True)
    assert _applies(calls)
    out = capsys.readouterr().out
    assert "warning only" in out
    assert "acme" not in out
