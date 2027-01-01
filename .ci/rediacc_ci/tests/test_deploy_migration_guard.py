"""`rediacc_ci.deploy.migration_guard` and the two apply steps that call it (deploy_account, deploy_bench).

The controls the destructive-migration guard was built on (operator ruling ASKED:2026-12-03T11:05Z): a pending migration whose `-- requires:` box is open refuses in a dry-run fixture, the same migration with the box ticked is admitted, an already-applied guarded migration is admitted with a note, an unreadable applied set refuses, and bench only warns unless `--strict`.
"""

from __future__ import annotations

import json
import os
import pathlib
import subprocess
import sys

import pytest

from rediacc_ci.deploy import migration_guard as G
from rediacc_ci.ops import deploy_bench
from rediacc_ci.release import legal_notice

ROOT = pathlib.Path(__file__).resolve().parents[3]

PLAN = """# PLAN fx

## Tasks

- [ ] K-M1 [operator] Re-enroll the stores before the migration runs anywhere.
- [ ] SK-M1 [operator] Re-encrypt the stores under envelope v4.
- [x] K5 [writer] Regression guard over the slot enum.
"""
OPEN_SIG = "6d539554"  # K-M1 of PLAN above, as wl_planrec signs it
DELETE = "DELETE FROM `config_key_slots` WHERE `method` = 'password';\n"


def _root(
    tmp_path: pathlib.Path, plan: str = PLAN, header: str = "-- requires: PLAN-fx.md#K-M1\n"
) -> pathlib.Path:
    root = tmp_path / "root"
    (root / "agent" / "plans").mkdir(parents=True)
    (root / "agent" / "plans" / "PLAN-fx.md").write_text(plan, encoding="utf-8")
    drizzle = root / "private" / "account" / "drizzle"
    drizzle.mkdir(parents=True)
    (drizzle / "0001_init.sql").write_text("CREATE TABLE `a` (`b` text);\n", encoding="utf-8")
    (drizzle / "0002_guarded.sql").write_text(header + DELETE, encoding="utf-8")
    # The deploy judges the notice of legal changes too; with none declared it asks no server.
    legal = root.joinpath(*legal_notice.DOCUMENTS_REL)
    legal.parent.mkdir(parents=True)
    legal.write_text('{"documents": {}}', encoding="utf-8")
    return root


def _drizzle(root: pathlib.Path) -> pathlib.Path:
    return root / "private" / "account" / "drizzle"


# ---- the header grammar ----------------------------------------------------


def test_header_reads_requires_by_sig_and_by_id() -> None:
    h = G.header_of(
        "-- prose\n-- requires: PLAN-a.md#5a78f987\n-- requires: PLAN-b.md#K-M1\n" + DELETE
    )
    assert [(r.plan, r.selector) for r in h.requires] == [
        ("PLAN-a.md", "5a78f987"),
        ("PLAN-b.md", "K-M1"),
    ]
    assert h.malformed == ()


@pytest.mark.parametrize(
    "text",
    [
        "-- destructive-ok: short\n" + DELETE,
        "-- requires: rmcp.md\n" + DELETE,
        DELETE + "-- requires: PLAN-a.md#K-M1\n",
    ],
)
def test_header_refuses_malformed_lines(text: str) -> None:
    assert len(G.header_of(text).malformed) == 1


def test_a_statement_breakpoint_is_not_a_header() -> None:
    assert G.header_of("--> statement-breakpoint\n" + DELETE).malformed == ()


# ---- box resolution through the plan-box tooling -----------------------------


def test_box_state_open_done_missing_and_exact_id(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path)
    km1 = G.box_state(root, G.Requires("PLAN-fx.md", "K-M1"))
    assert (km1.state, km1.label, km1.sig) == ("open", "K-M1", OPEN_SIG)  # never SK-M1
    assert G.box_state(root, G.Requires("PLAN-fx.md", OPEN_SIG)).label == "K-M1"
    assert G.box_state(root, G.Requires("PLAN-fx.md", "K5")).state == "done"
    assert G.box_state(root, G.Requires("PLAN-fx.md", "deadbeef")).state == "missing"
    assert G.box_state(root, G.Requires("PLAN-nope.md", "K5")).state == "missing"


# ---- judge ------------------------------------------------------------------


def _never() -> set[str]:
    raise AssertionError("the applied set must not be read when nothing is guarded")


def _unknown() -> set[str]:
    raise G.AppliedUnknownError("rate limited")


def test_open_box_pending_refuses_naming_the_box(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path)
    v = G.judge(root, _drizzle(root), lambda: {"0001_init.sql"}, target="db")
    assert v.refuse
    assert any("0002_guarded.sql" in line and "K-M1" in line and "OPEN" in line for line in v.lines)


def test_ticked_box_admits_and_reads_nothing(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path, plan=PLAN.replace("- [ ] K-M1", "- [x] K-M1"))
    v = G.judge(root, _drizzle(root), _never, target="db")
    assert (v.refuse, v.lines) == (False, [])


def test_open_box_already_applied_is_admitted(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path)
    v = G.judge(root, _drizzle(root), lambda: {"0001_init.sql", "0002_guarded.sql"}, target="db")
    assert not v.refuse
    assert "already applied" in v.lines[0]


def test_unknown_applied_set_refuses(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path)
    v = G.judge(root, _drizzle(root), _unknown, target="db")
    assert v.refuse
    assert "UNCHECKED" in v.lines[0]


def test_missing_box_refuses(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path, header="-- requires: PLAN-fx.md#deadbeef\n")
    v = G.judge(root, _drizzle(root), set, target="db")
    assert v.refuse
    assert "does not resolve" in v.lines[0]


def test_bench_warns_unless_strict(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path)
    warn = G.judge(root, _drizzle(root), set, target="db", bench=True)
    assert not warn.refuse
    assert warn.lines[0].startswith("! ")
    strict = G.judge(root, _drizzle(root), set, target="db", bench=True, strict=True)
    assert strict.refuse


# ---- the applied-set reader ---------------------------------------------------


def test_parse_applied() -> None:
    out = json.dumps([{"results": [{"name": "0001_init.sql"}], "success": True}])
    assert G.parse_applied(0, out, "") == {"0001_init.sql"}
    assert G.parse_applied(1, "", "D1_ERROR: no such table: d1_migrations") == set()
    with pytest.raises(G.AppliedUnknownError):
        G.parse_applied(1, "", "Authentication error [code: 10000]")
    with pytest.raises(G.AppliedUnknownError):
        G.parse_applied(0, "Logged in as x\n", "")
    with pytest.raises(G.AppliedUnknownError):
        G.parse_applied(0, json.dumps([{"success": False}]), "")


# ---- deploy_account --dry-run on a fixture root -------------------------------

TOML = (
    '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-db-eu"\ndatabase_id = "x"\n'
    'migrations_dir = "../../private/account/drizzle"\n'
)

FAKE_NPX = """#!/usr/bin/python3
import json, os, sys
with open(os.environ["FAKE_CALL_LOG"], "a") as fh:
    fh.write(" ".join(sys.argv[1:]) + "\\n")
if "execute" in sys.argv:
    names = [n for n in os.environ.get("FAKE_APPLIED", "").split(",") if n]
    print(json.dumps([{"results": [{"name": n} for n in names], "success": True}]))
"""


def _dry_run(
    tmp_path: pathlib.Path, root: pathlib.Path, *, creds: bool, applied: str = ""
) -> subprocess.CompletedProcess[str]:
    worker = root / "workers" / "account"
    worker.mkdir(parents=True, exist_ok=True)
    (worker / "wrangler.eu.toml").write_text(TOML, encoding="utf-8")
    bindir = tmp_path / "bin"
    bindir.mkdir(exist_ok=True)
    npx = bindir / "npx"
    npx.write_text(FAKE_NPX, encoding="utf-8")
    npx.chmod(0o755)
    env = {
        "PATH": "%s:/usr/bin:/bin" % bindir,
        "PYTHONPATH": str(ROOT / ".ci"),
        "REDIACC_CI_ROOT": str(root),
        "FAKE_CALL_LOG": str(tmp_path / "calls.log"),
        "FAKE_APPLIED": applied,
        "HOME": str(tmp_path),
    }
    if creds:
        env |= {"CLOUDFLARE_API_TOKEN": "tok", "CLOUDFLARE_ACCOUNT_ID": "acct"}
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.deploy.deploy_account", "--region", "eu", "--dry-run"],
        env=env,
        capture_output=True,
        text=True,
        check=False,
        cwd=str(ROOT),
    )


def test_dry_run_refuses_a_pending_migration_whose_box_is_open(tmp_path: pathlib.Path) -> None:
    proc = _dry_run(tmp_path, _root(tmp_path), creds=True, applied="0001_init.sql")
    assert proc.returncode == 1, proc.stdout + proc.stderr
    assert "0002_guarded.sql" in proc.stderr
    assert "K-M1" in proc.stderr
    assert "would run" not in proc.stdout
    calls = (tmp_path / "calls.log").read_text(encoding="utf-8")
    assert "d1 execute account-db-eu --remote --config wrangler.eu.toml --json" in calls
    assert "migrations apply" not in calls


def test_dry_run_admits_once_the_box_is_ticked(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path, plan=PLAN.replace("- [ ] K-M1", "- [x] K-M1"))
    proc = _dry_run(tmp_path, root, creds=True)
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "would run: npx --no-install wrangler d1 migrations apply account-db-eu" in proc.stdout
    assert not (tmp_path / "calls.log").exists()  # nothing guarded, nothing asked


def test_dry_run_admits_an_applied_guarded_migration(tmp_path: pathlib.Path) -> None:
    proc = _dry_run(tmp_path, _root(tmp_path), creds=True, applied="0001_init.sql,0002_guarded.sql")
    assert proc.returncode == 0, proc.stdout + proc.stderr
    assert "already applied" in proc.stdout


def test_dry_run_without_credentials_is_unchecked_not_green(tmp_path: pathlib.Path) -> None:
    proc = _dry_run(tmp_path, _root(tmp_path), creds=False)
    assert proc.returncode == 1, proc.stdout + proc.stderr
    assert "UNCHECKED" in proc.stderr
    assert "no Cloudflare credentials" in proc.stderr


# ---- deploy_bench: warning by default, refusal under --strict ------------------


def _bench_fixture(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, applied: set[str]):
    root = _root(tmp_path)
    worker = root / "workers" / "account"
    worker.mkdir(parents=True)
    (worker / "wrangler.bench-eu.toml").write_text(TOML, encoding="utf-8")
    monkeypatch.setattr(G, "read_applied", lambda *_args: set(applied))
    return root, worker


def test_bench_warns_and_proceeds(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    root, worker = _bench_fixture(tmp_path, monkeypatch, {"0001_init.sql"})
    deploy_bench.migration_guard_check(
        root, worker, "wrangler.bench-eu.toml", "account-bench-eu", strict=False
    )
    assert "warning only" in capsys.readouterr().out


def test_bench_strict_refuses(tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch) -> None:
    root, worker = _bench_fixture(tmp_path, monkeypatch, {"0001_init.sql"})
    with pytest.raises(deploy_bench.DeployError, match="--strict"):
        deploy_bench.migration_guard_check(
            root, worker, "wrangler.bench-eu.toml", "account-bench-eu", strict=True
        )


def test_bench_strict_admits_an_applied_migration(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, worker = _bench_fixture(tmp_path, monkeypatch, {"0001_init.sql", "0002_guarded.sql"})
    deploy_bench.migration_guard_check(
        root, worker, "wrangler.bench-eu.toml", "account-bench-eu", strict=True
    )


def test_bench_rejects_strict_on_a_non_deploy_form() -> None:
    assert deploy_bench.main(["--seed-root", "--strict"]) == 2


# ---- the real tree -------------------------------------------------------------


def test_0095_names_the_k_m1_box() -> None:
    head = G.header_of(
        (ROOT / "private/account/drizzle/0095_key_slot_methods.sql").read_text(encoding="utf-8")
    )
    assert [(r.plan, r.selector) for r in head.requires] == [
        ("PLAN-rmcp-policy-record.md", "5a78f987")
    ]
    assert G.box_state(ROOT, head.requires[0]).label == "K-M1"


def test_every_requires_box_on_the_real_tree_resolves() -> None:
    """THE BOX-EXISTENCE HALF OF check:ci-destructive-migrations. A `requires:` naming a plan or box that does not resolve would read as an open prerequisite forever, so it is refused here, under check:ci-pytest (already a plan reader): the gate itself reads no plan, which keeps its traced input set scoped (a plan is a record, and a new record reader is a whole-tree gate the contract refuses)."""
    rows = G.scan(ROOT, ROOT / "private/account/drizzle")
    assert len(rows) >= 150
    refs = [(name, r) for name, row in rows.items() for r in row["requires"]]
    assert refs, "no migration carries a requires: header; 0095 must"
    unresolved = [
        "%s: %s#%s %s" % (n, r["plan"], r["selector"], r["why"])
        for n, r in refs
        if r["state"] == "missing"
    ]
    assert unresolved == []


def test_every_requires_box_check_fires_on_a_missing_box(tmp_path: pathlib.Path) -> None:
    """The control for the test above: the same scan over a migration naming a box its plan lacks reports it missing."""
    root = _root(tmp_path, header="-- requires: PLAN-fx.md#deadbeef\n")
    rows = G.scan(root, _drizzle(root))
    assert rows["0002_guarded.sql"]["requires"][0]["state"] == "missing"
    assert (
        G.scan(root, _drizzle(root), boxes=False)["0002_guarded.sql"]["requires"][0]["state"] == ""
    )


def test_scan_cli_lists_every_migration() -> None:
    proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.deploy.migration_guard",
            "scan",
            "private/account/drizzle",
        ],
        env={**os.environ, "PYTHONPATH": str(ROOT / ".ci")},
        capture_output=True,
        text=True,
        check=False,
        cwd=str(ROOT),
    )
    assert proc.returncode == 0, proc.stderr
    assert len(json.loads(proc.stdout)) >= 150


def test_applied_argv_refuses_a_table_that_is_not_an_identifier() -> None:
    assert (
        G.applied_argv(["npx"], "db", "c.toml", "d1_migrations")[-1]
        == "SELECT name FROM d1_migrations"
    )
    with pytest.raises(G.AppliedUnknownError):
        G.applied_argv(["npx"], "db", "c.toml", "x; DROP TABLE users")


# ---- the held directory (worklist #55dfdeff) ----------------------------------


def _hold(root: pathlib.Path) -> pathlib.Path:
    """Move the fixture's guarded migration into the held directory; returns that directory."""
    held = root / "private" / "account" / "drizzle-held"
    held.mkdir()
    (_drizzle(root) / "0002_guarded.sql").rename(held / "0002_guarded.sql")
    return held


def test_a_guarded_migration_in_the_applied_directory_is_refused_with_the_move(
    tmp_path: pathlib.Path,
) -> None:
    root = _root(tmp_path)
    v = G.judge(root, _drizzle(root), lambda: {"0001_init.sql"}, target="db")
    assert v.refuse
    assert any("Move it to drizzle-held/" in line for line in v.lines), v.lines
    rc, lines = G.check(root, _drizzle(root))
    assert rc == 1
    assert lines[0].startswith("x drizzle/0002_guarded.sql")
    assert "drizzle-held/" in lines[0]


def test_a_held_migration_is_not_applied_and_reads_nothing(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path)
    held = _hold(root)
    assert held == G.held_dir(_drizzle(root))
    assert [p.name for p in G.migration_files(_drizzle(root))] == ["0001_init.sql"]
    v = G.judge(root, _drizzle(root), _never, target="db")
    assert (v.refuse, v.lines) == (False, [])
    rc, lines = G.check(root, _drizzle(root))
    assert rc == 0
    assert (
        lines[1]
        == "  held drizzle-held/0002_guarded.sql until PLAN-fx.md#K-M1 (sig %s) closes" % OPEN_SIG
    )


def test_a_held_migration_whose_box_closed_is_reported_ready(tmp_path: pathlib.Path) -> None:
    root = _root(tmp_path, plan=PLAN.replace("- [ ] K-M1", "- [x] K-M1"))
    _hold(root)
    assert G.ready_to_return(root, _drizzle(root)) == ["0002_guarded.sql"]
    v = G.judge(root, _drizzle(root), _never, target="db")
    assert not v.refuse
    assert len(v.lines) == 1
    assert "held drizzle-held/0002_guarded.sql has its box closed" in v.lines[0]
    rc, lines = G.check(root, _drizzle(root))
    assert rc == 0
    assert lines[1].startswith("  ready drizzle-held/0002_guarded.sql")


def test_a_fresh_database_admits_a_guarded_migration_only_when_asked(
    tmp_path: pathlib.Path,
) -> None:
    root = _root(tmp_path)
    assert G.judge(root, _drizzle(root), set, target="db").refuse
    v = G.judge(root, _drizzle(root), set, target="db", fresh_ok=True)
    assert not v.refuse
    assert "fresh database" in v.lines[0]
    # a database with anything applied is no fresh one
    assert G.judge(
        root, _drizzle(root), lambda: {"0001_init.sql"}, target="db", fresh_ok=True
    ).refuse


def test_the_check_cli_refuses_a_guarded_migration_in_the_applied_directory(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root = _root(tmp_path)
    monkeypatch.setattr(G.paths, "repo_root", lambda: root)
    assert G.main(["check", "private/account/drizzle"]) == 1
    _hold(root)
    assert G.main(["check", "private/account/drizzle"]) == 0
    assert G.main(["check", "--headers-only", "private/account/drizzle"]) == 2


def test_0218_waits_in_the_held_directory_with_no_journal_entry() -> None:
    account = ROOT / "private/account"
    assert (account / "drizzle-held/0218_drop_backup_exists_pins.sql").is_file()
    assert not (account / "drizzle/0218_drop_backup_exists_pins.sql").exists()
    tags = [
        e["tag"]
        for e in json.loads((account / "drizzle/meta/_journal.json").read_text())["entries"]
    ]
    assert "0218_drop_backup_exists_pins" not in tags
    assert "0218_drop_backup_exists_pins.sql" not in [
        g.name for g in G.guarded(ROOT, account / "drizzle")
    ]
