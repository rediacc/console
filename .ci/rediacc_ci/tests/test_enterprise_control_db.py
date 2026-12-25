"""enterprise.control_db: the regional control databases created and migrated through wrangler, driven by a fake wrangler over in-memory sqlite so nothing reaches Cloudflare."""

from __future__ import annotations

import json
import pathlib
import sqlite3
from typing import Any

import pytest

from rediacc_ci.core import wrangler
from rediacc_ci.enterprise import control_db, registry

CLAIM = control_db.CONTROL_CLAIM


@pytest.fixture(autouse=True)
def _two_deployable_benches(monkeypatch):
    """These tests place bench companies in eu and us; the real regions.json marks the us bench not deployable until box L1 of PLAN-multi-region-bench.md, so its control database is not in the registry yet."""
    monkeypatch.setattr(registry, "bench_region_ids", lambda: ["eu", "us"])


class FakeWrangler:
    """`wrangler d1 list|create|execute` over in-memory sqlite. Records every argv and cwd."""

    def __init__(self, existing: dict[str, str] | None = None, down: frozenset[str] = frozenset()):
        self.dbs: dict[str, sqlite3.Connection] = {}
        self.uuids: dict[str, str] = dict(existing or {})
        for name in self.uuids:
            self.dbs[name] = self._conn()
        self.down = down
        self.calls: list[list[str]] = []
        self.cwds: list[object] = []

    @staticmethod
    def _conn() -> sqlite3.Connection:
        conn = sqlite3.connect(":memory:")
        conn.row_factory = sqlite3.Row
        return conn

    def __call__(self, argv, *, cwd=None):
        self.calls.append(list(argv))
        self.cwds.append(cwd)
        assert argv[: len(wrangler.ARGV)] == wrangler.ARGV, argv
        rest = argv[len(wrangler.ARGV) :]
        if rest[:2] == ["d1", "list"]:
            body = [{"uuid": u, "name": n} for n, u in self.uuids.items()]
            return control_db.Completed(0, "wrangler banner\n" + json.dumps(body), "")
        if rest[:2] == ["d1", "create"]:
            name = rest[2]
            self.uuids[name] = "0000000%d-0000-4000-8000-000000000000" % len(self.uuids)
            self.dbs[name] = self._conn()
            return control_db.Completed(0, "created %s" % name, "")
        if rest[:2] == ["d1", "execute"]:
            name = rest[2]
            if name in self.down:
                return control_db.Completed(1, "", "authentication error")
            conn = self.dbs[name]
            if "--file" in rest:
                # D1 runs a file as one batch (one transaction, no BEGIN allowed in it), which is what holds `defer_foreign_keys` until the end.
                script = pathlib.Path(rest[rest.index("--file") + 1]).read_text(encoding="utf-8")
                conn.executescript("BEGIN;\n%s\nCOMMIT;" % script)
                return control_db.Completed(0, json.dumps([{"results": [], "success": True}]), "")
            sql = rest[rest.index("--command") + 1]
            try:
                rows = [dict(r) for r in conn.execute(sql).fetchall()]
            except sqlite3.Error as exc:
                return control_db.Completed(1, "", "SQLITE_ERROR: %s" % exc)
            conn.commit()
            return control_db.Completed(0, json.dumps([{"results": rows, "success": True}]), "")
        raise AssertionError("unexpected wrangler call: %r" % argv)


def test_bind_inlines_each_placeholder_as_a_literal():
    sql = control_db.bind("SELECT ? , '?' , ?, ?, ?", ["o'neil", None, 3, True])
    assert sql == "SELECT 'o''neil' , '?' , NULL, 3, 1"


def test_bind_refuses_a_count_mismatch():
    with pytest.raises(control_db.ControlDbError, match="2 placeholder"):
        control_db.bind("SELECT ?, ?", ["one"])


def test_bind_refuses_an_unsupported_value_type():
    with pytest.raises(control_db.ControlDbError, match="cannot bind"):
        control_db.bind("SELECT ?", [object()])


def test_parse_json_skips_a_banner():
    assert control_db.parse_json("wrangler 4\n---\n[1, 2]") == [1, 2]


def test_parse_json_refuses_no_document():
    with pytest.raises(control_db.ControlDbError, match="no JSON"):
        control_db.parse_json("nothing here")


def test_location_comes_from_regions_json():
    assert control_db.location("eu") == "eeur"
    assert control_db.location("us") == "enam"
    with pytest.raises(control_db.ControlDbError, match="no region"):
        control_db.location("mars")


def test_create_argv_prefers_the_jurisdiction_over_the_location_hint():
    assert control_db.create_argv("c", "eeur")[-2:] == ["--location", "eeur"]
    assert control_db.create_argv("c", "eeur", "eu")[-2:] == ["--jurisdiction", "eu"]
    assert "--location" not in control_db.create_argv("c", "eeur", "eu")


def _jurisdictional_root(tmp_path: pathlib.Path) -> pathlib.Path:
    rows = [
        {
            "id": "eu",
            "default": True,
            "d1": {"name": "account-eu-j", "location": "eeur", "jurisdiction": "eu"},
            "bench": {},
        },
        {
            "id": "us",
            "d1": {"name": "account-us", "location": "enam", "jurisdiction": None},
            "bench": {},
        },
        {"id": "asia", "d1": {"name": "account-asia", "location": "apac", "jurisdiction": None}},
    ]
    (tmp_path / "regions.json").write_text(json.dumps({"regions": rows}), encoding="utf-8")
    home = tmp_path.joinpath(*control_db.bench_preflight.config_rel("eu"))
    home.parent.mkdir(parents=True)
    home.write_text(
        '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-bench-j"\n'
        '[[r2_buckets]]\nbinding = "CONFIG_BUCKET"\nbucket_name = "configs-bench"\n'
        'jurisdiction = "eu"\n',
        encoding="utf-8",
    )
    # The us bench keeps its production placement: a location hint, no jurisdiction.
    (home.parent / "wrangler.bench-us.toml").write_text(
        '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-bench-us"\n'
        '[[r2_buckets]]\nbinding = "CONFIG_BUCKET"\nbucket_name = "configs-bench-us"\n',
        encoding="utf-8",
    )
    return tmp_path


def test_jurisdiction_comes_from_the_region_row_and_the_regions_own_bench_toml(tmp_path):
    root = _jurisdictional_root(tmp_path)
    assert control_db.jurisdiction("eu", root=root) == "eu"
    assert control_db.jurisdiction("us", root=root) == ""
    # Each bench takes the jurisdiction its own region's bench toml declares: eu's is eu, us's has none.
    assert control_db.jurisdiction("eu", bench=True, root=root) == "eu"
    assert control_db.jurisdiction("us", bench=True, root=root) == ""
    with pytest.raises(control_db.ControlDbError, match="no region"):
        control_db.jurisdiction("mars", root=root)
    with pytest.raises(control_db.ControlDbError, match="no bench object"):
        control_db.jurisdiction("asia", bench=True, root=root)


def test_bench_config_path_is_the_regions_own_toml(tmp_path):
    root = _jurisdictional_root(tmp_path)
    assert control_db.bench_config_path("eu", root).name == "wrangler.bench-eu.toml"
    assert control_db.bench_config_path("us", root).name == "wrangler.bench-us.toml"


def test_registry_bench_regions_are_the_deployable_benches_of_regions_json(tmp_path, monkeypatch):
    def write(us_deployable: bool) -> None:
        rows = [
            {"id": "eu", "bench": {"deployable": True}},
            {"id": "us", "bench": {"deployable": us_deployable}},
            {"id": "asia"},
        ]
        (tmp_path / "regions.json").write_text(json.dumps({"regions": rows}), encoding="utf-8")

    write(False)
    monkeypatch.undo()
    monkeypatch.setattr(registry.paths, "repo_root", lambda: tmp_path)
    assert registry.bench_region_ids() == ["eu"]
    assert registry.databases(True) == {"eu": "control-bench-eu"}
    write(True)
    assert registry.databases(True) == {"eu": "control-bench-eu", "us": "control-bench-us"}


def test_the_real_tree_creates_under_a_location_hint_until_the_repoint():
    assert control_db.jurisdiction("eu") == ""
    assert control_db.jurisdiction("us", bench=True) == ""


def test_a_jurisdictional_region_creates_its_control_database_with_the_jurisdiction(
    monkeypatch, tmp_path
):
    root = _jurisdictional_root(tmp_path)
    monkeypatch.setattr(control_db.paths, "repo_root", lambda: root)
    fake = FakeWrangler()
    control_db.ensure_database("control-eu", "eu", runner=fake, claim=CLAIM)
    assert [*wrangler.ARGV, "d1", "create", "control-eu", "--jurisdiction", "eu"] in fake.calls
    bench = FakeWrangler()
    control_db.ensure_database("control-bench-eu", "eu", runner=bench, bench=True, claim=CLAIM)
    assert [
        *wrangler.ARGV,
        "d1",
        "create",
        "control-bench-eu",
        "--jurisdiction",
        "eu",
    ] in bench.calls
    # Per region (PLAN-multi-region-bench Q1): the us bench copies production placement, a location hint and no jurisdiction.
    us = FakeWrangler()
    control_db.ensure_database("control-bench-us", "us", runner=us, bench=True, claim=CLAIM)
    assert [*wrangler.ARGV, "d1", "create", "control-bench-us", "--location", "enam"] in us.calls
    assert not any("--jurisdiction" in c for c in us.calls)


def test_ensure_creates_migrates_and_reports_for_bench_eu():
    fake = FakeWrangler()
    result = control_db.ensure("eu", bench=True, runner=fake)
    assert result.database == "control-bench-eu"
    assert result.created
    assert result.migrated
    assert [*wrangler.ARGV, "d1", "create", "control-bench-eu", "--location", "eeur"] in fake.calls
    tables = {
        r["name"]
        for r in fake.dbs["control-bench-eu"].execute(
            "SELECT name FROM sqlite_master WHERE type='table'"
        )
    }
    assert {"companies", "scope", "onboarding", "audit", "rollout"} <= tables
    # Every call runs from a neutral directory, never a worker directory with a config.
    assert all(cwd is not None and "workers" not in str(cwd) for cwd in fake.cwds)


def test_ensure_again_changes_nothing():
    fake = FakeWrangler()
    control_db.ensure("us", bench=False, runner=fake)
    fake.calls.clear()
    again = control_db.ensure("us", bench=False, runner=fake)
    assert not again.created
    assert not again.migrated
    assert not any("create" in c for c in fake.calls)
    assert not any("--file" in c for c in fake.calls)


def test_ensure_all_covers_every_region_of_the_environment():
    fake = FakeWrangler()
    out = control_db.ensure_all(bench=True, runner=fake)
    assert [r.database for r in out] == ["control-bench-eu", "control-bench-us"]
    prod = control_db.ensure_all(bench=False, runner=FakeWrangler())
    assert [r.database for r in prod] == ["control-%s" % r for r in registry.region_ids()]


def test_a_failed_create_is_named_with_its_stderr_and_never_its_stdout():
    def runner(argv, *, cwd=None):
        del cwd
        if "list" in argv:
            return control_db.Completed(0, "[]", "")
        return control_db.Completed(1, "stdout-secret-ish", "token rejected")

    with pytest.raises(control_db.ControlDbError) as err:
        control_db.ensure_database("control-eu", "eu", runner=runner, claim=CLAIM)
    assert "control-eu" in str(err.value)
    assert "token rejected" in str(err.value)
    assert "secret-ish" not in str(err.value)


def test_a_create_that_lists_nothing_afterwards_is_refused():
    def runner(argv, *, cwd=None):
        del cwd
        if "list" in argv:
            return control_db.Completed(0, "[]", "")
        return control_db.Completed(0, "ok", "")

    with pytest.raises(control_db.ControlDbError, match="not listed"):
        control_db.ensure_database("control-eu", "eu", runner=runner, claim=CLAIM)


def test_query_returns_rows_and_the_transport_feeds_the_registry():
    fake = FakeWrangler()
    for region in ("eu", "us"):
        control_db.ensure(region, bench=True, runner=fake)
    query = control_db.transport(fake)
    query(
        "control-bench-us",
        "INSERT INTO companies (id, name, region, state, created_at, updated_at) VALUES (?,?,?,?,?,?)",
        ["c0123456789abcdef", "acme", "us", "active", "t", "t"],
    )
    reg = registry.Registry(query, bench=True)
    row = reg.find("acme")
    assert row is not None
    assert row["region"] == "us"
    assert reg.name_free("globex")


def test_an_unreachable_database_raises_and_the_registry_names_it():
    fake = FakeWrangler()
    control_db.ensure_all(bench=True, runner=fake)
    fake.down = frozenset({"control-bench-us"})
    reg = registry.Registry(control_db.transport(fake), bench=True)
    with pytest.raises(registry.RegistryUnreachableError) as err:
        reg.name_free("acme")
    assert err.value.regions == ["us"]


@pytest.mark.parametrize(
    ("sql", "drops", "asked", "fails"),
    [
        ("SELECT id FROM companies", 1, 2, False),
        ("SELECT id FROM companies", 9, 3, True),
        ("UPDATE companies SET state = 'x'", 1, 1, True),
        ("SELECT 1; DELETE FROM companies", 1, 1, True),
    ],
)
def test_only_a_reading_statement_is_asked_again_after_a_dropped_connection(
    monkeypatch, sql, drops, asked, fails
):
    monkeypatch.setattr(control_db.time, "sleep", lambda _s: None)
    calls: list[list[str]] = []

    def runner(argv, *, cwd=None):
        del cwd
        calls.append(argv)
        if len(calls) <= drops:
            return control_db.Completed(1, "", "fetch failed")
        return control_db.Completed(0, '[{"results": [{"id": "a"}]}]', "")

    if fails:
        with pytest.raises(control_db.ControlDbError):
            control_db.query("control-asia", sql, [], runner=runner)
    else:
        assert control_db.query("control-asia", sql, [], runner=runner) == [{"id": "a"}]
    assert len(calls) == asked


def test_a_failed_statement_is_a_control_db_error():
    fake = FakeWrangler({"control-eu": "u"})
    with pytest.raises(control_db.ControlDbError, match="control-eu"):
        control_db.query("control-eu", "SELECT * FROM missing", [], runner=fake)


def test_main_ensure_bench_region(capsys):
    fake = FakeWrangler()
    assert control_db.main(["ensure", "--bench", "--region", "eu"], runner=fake) == 0
    out = capsys.readouterr().out
    assert "control-bench-eu: created, migrated" in out


def test_main_usage_is_rc_2():
    assert control_db.main(["bogus"], runner=FakeWrangler()) == 2


def test_main_refuses_a_region_outside_bench():
    assert control_db.main(["ensure", "--bench", "--region", "asia"], runner=FakeWrangler()) == 2


def _failing(stderr: str, rc: int = 1):
    def run(argv, *, cwd=None):
        del argv, cwd
        return control_db.Completed(rc, "STDOUT-ROW-acme", stderr)

    return run


NO_TOKEN = (
    "\x1b[31m\u2718 ERROR\x1b[0m In a non-interactive environment, it's necessary to set a "
    "CLOUDFLARE_API_TOKEN environment variable"
)


def test_a_failed_list_carries_wrangler_stderr_without_ansi_or_stdout():
    with pytest.raises(control_db.ControlDbError) as err:
        control_db.database_ids(_failing("banner\n\n" + NO_TOKEN + "\n\n"))
    text = str(err.value)
    assert "wrangler d1 list exited 1" in text
    assert "CLOUDFLARE_API_TOKEN environment variable" in text
    assert "\x1b" not in text
    assert "STDOUT-ROW" not in text


def test_every_wrangler_failure_site_carries_the_stderr_tail():
    run = _failing("l1\nl2\nl3\nreason four")
    calls = [
        lambda: control_db.query("control-eu", "SELECT 1", [], runner=run),
        lambda: control_db.apply_migration("control-eu", runner=run),
    ]
    for call in calls:
        with pytest.raises(control_db.ControlDbError, match="reason four") as err:
            call()
        assert "l1" not in str(err.value)


def test_a_failed_query_masks_the_values_it_bound_when_wrangler_echoes_the_sql():
    """D1 can echo the inlined SQL in its error: the bound label never reaches the message (review 51f22f73.2)."""
    run = _failing("near \"WHERE name = 'acme''corp'\": syntax error")
    with pytest.raises(control_db.ControlDbError) as err:
        control_db.query("control-eu", "SELECT 1 WHERE name = ?", ["acme'corp"], runner=run)
    assert "acme" not in str(err.value)
    assert "syntax error" in str(err.value)


def test_a_bound_value_straddling_the_line_cut_is_masked_before_the_cut():
    """Review 11150eee.1: the mask runs on the whole line, then the line is cut, so no prefix of a value survives."""
    value = "acme'corp"
    lead = 'near "'
    # The value starts 4 characters before the cut, so the cut keeps only `acme` of it: the old cut-then-mask order leaves that prefix unmasked.
    pad = "x" * (control_db.TAIL_WIDTH - 4 - len(lead))
    run = _failing(lead + pad + value.replace("'", "''") + '": syntax error')
    with pytest.raises(control_db.ControlDbError) as err:
        control_db.query("control-eu", "SELECT 1 WHERE name = ?", [value], runner=run)
    assert "acme" not in str(err.value)
    assert "'corp" not in str(err.value)


def test_the_bare_raw_form_of_a_long_bound_value_is_masked_too():
    """Review 11150eee.3: a value echoed bare (its quote not doubled) is masked by the raw form."""
    run = _failing("bad value acme'corp in the statement")
    with pytest.raises(control_db.ControlDbError) as err:
        control_db.query("control-eu", "SELECT 1 WHERE name = ?", ["acme'corp"], runner=run)
    assert "acme" not in str(err.value)
    assert "bad value <value> in the statement" in str(err.value)


def test_a_short_bound_value_does_not_rewrite_ordinary_words():
    """Review 11150eee.2: a one-letter value masks only its quoted literal, never the letters inside words."""
    run = _failing("no such table: companies near 's'")
    with pytest.raises(control_db.ControlDbError) as err:
        control_db.query("control-eu", "SELECT 1 WHERE name = ?", ["s"], runner=run)
    assert "no such table: companies near <value>" in str(err.value)


def test_a_short_bound_value_echoed_bare_is_masked_as_a_whole_token():
    """Review 9fa7b56d.2: a value under MASK_RAW_MIN characters that D1 echoes unquoted is masked where it stands alone."""
    run = _failing("no row for ab in table companies, about ab")
    with pytest.raises(control_db.ControlDbError) as err:
        control_db.query("control-eu", "SELECT 1 WHERE name = ?", ["ab"], runner=run)
    # control: the same letters inside `about` stay
    assert "no row for <value> in table companies, about <value>" in str(err.value)


def test_a_unique_on_another_column_is_not_the_inline_name_unique():
    """Review cff65af6.2: only a UNIQUE on `name` selects the rebuild."""
    sql = "CREATE TABLE companies (id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE)"

    def runner(argv, *, cwd=None):
        del argv, cwd
        return control_db.Completed(0, json.dumps([{"results": [{"sql": sql}]}]), "")

    assert not control_db.name_unique_inline("control-eu", runner=runner)
    sql = "CREATE TABLE companies (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, slug TEXT)"
    assert control_db.name_unique_inline("control-eu", runner=runner)


def test_a_failed_query_leaves_a_cause_that_quotes_no_bound_value_alone():
    """THE CONTROL: the masking touches only what was bound."""
    run = _failing("no such table: companies")
    with pytest.raises(control_db.ControlDbError, match="no such table: companies"):
        control_db.query("control-eu", "SELECT 1 WHERE name = ?", ["acme"], runner=run)


def test_a_failed_create_carries_the_stderr_tail():
    state = {"n": 0}

    def run(argv, *, cwd=None):
        del cwd
        if argv[len(wrangler.ARGV) : len(wrangler.ARGV) + 2] == ["d1", "list"]:
            return control_db.Completed(0, "[]", "")
        state["n"] += 1
        return control_db.Completed(1, "", "quota exceeded")

    with pytest.raises(control_db.ControlDbError, match="quota exceeded"):
        control_db.ensure_database("control-eu", "eu", runner=run, claim=CLAIM)


def test_a_silent_failure_keeps_the_bare_message():
    with pytest.raises(control_db.ControlDbError) as err:
        control_db.database_ids(_failing(""))
    assert str(err.value) == "wrangler d1 list exited 1"


def test_stderr_tail_is_trimmed():
    assert control_db.stderr_tail("a\n\n  b  \nc\nd") == "b | c | d"
    assert len(control_db.stderr_tail("x" * 900)) == control_db.TAIL_WIDTH


def test_a_missing_token_is_refused_up_front_naming_the_profile(monkeypatch, capsys):
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    with pytest.raises(control_db.ControlDbError, match="--profile enterprise"):
        control_db.transport()
    with pytest.raises(control_db.ControlDbError, match="--profile enterprise"):
        control_db.ensure("eu", bench=True)
    assert control_db.main(["ensure", "--bench"]) == 1
    assert "--profile enterprise" in capsys.readouterr().err


def test_a_present_token_passes_the_guard(monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "t")
    control_db.require_token()
    assert callable(control_db.transport())


def test_the_enterprise_profile_binds_the_token_the_guard_names():
    root = pathlib.Path(__file__).resolve().parents[3]
    spec = json.loads((root / ".ci/config/secret-supply.json").read_text(encoding="utf-8"))
    profile = spec["consumers"][control_db.PROFILE]
    assert control_db.AUTH_ENV in profile["required"]
    assert "CLOUDFLARE_ACCOUNT_ID" in profile["required"]


def test_a_json_mode_error_on_stdout_is_named_and_the_deprecation_notice_dropped():
    body = {
        "error": {
            "text": "A request to the Cloudflare API failed.",
            "notes": [{"text": "no such table: audit [code: 7500]"}],
        }
    }

    def run(argv, *, cwd=None):
        del argv, cwd
        return control_db.Completed(
            1,
            json.dumps(body),
            'Using "CF_EMAIL" environment variable. This is deprecated. Please use "CLOUDFLARE_EMAIL", instead.\n',
        )

    with pytest.raises(control_db.ControlDbError) as err:
        control_db.query("control-eu", "SELECT 1", [], runner=run)
    text = str(err.value)
    assert "no such table: audit" in text
    assert "A request to the Cloudflare API failed." in text
    assert "CF_EMAIL" not in text


def _insert(conn: sqlite3.Connection, cid: str, name: str, state: str = "active") -> None:
    conn.execute(
        "INSERT INTO companies (id, name, region, state, unlisted, created_at, updated_at) "
        "VALUES (?, ?, 'eu', ?, 0, 't', 't')",
        (cid, name, state),
    )
    conn.commit()


def _legacy_migration_sql() -> str:
    """The pre-change 0001: the current file with the partial index swapped back for the inline UNIQUE."""
    sql = registry.migration_sql()
    index = "CREATE UNIQUE INDEX companies_live_name ON companies(name) WHERE state <> 'removed';"
    assert index in sql
    assert "name TEXT NOT NULL,\n" in sql
    return sql.replace(index, "").replace(
        "name TEXT NOT NULL,\n", "name TEXT NOT NULL UNIQUE,\n", 1
    )


def _legacy_database() -> tuple[FakeWrangler, sqlite3.Connection]:
    """A control database at the 0001 schema (inline UNIQUE on name) holding one live and one removed company with a child row."""
    fake = FakeWrangler({"control-bench-eu": "00000000-0000-4000-8000-000000000001"})
    conn = fake.dbs["control-bench-eu"]
    conn.executescript(_legacy_migration_sql())
    _insert(conn, "caaa1", "live-co")
    _insert(conn, "cbbb2", "gone-co", "removed")
    conn.execute("INSERT INTO onboarding VALUES ('cbbb2', 'd1', 'done', NULL, 't')")
    conn.commit()
    return fake, conn


def test_ensure_rebuilds_a_legacy_companies_table_and_keeps_its_rows():
    fake, conn = _legacy_database()
    result = control_db.ensure("eu", bench=True, runner=fake)
    assert result.migrated
    rows = {r["id"]: (r["name"], r["state"]) for r in conn.execute("SELECT * FROM companies")}
    assert rows == {"caaa1": ("live-co", "active"), "cbbb2": ("gone-co", "removed")}
    assert conn.execute("SELECT count(*) FROM onboarding").fetchone()[0] == 1
    assert not control_db.name_unique_inline("control-bench-eu", runner=fake)
    index = conn.execute(
        "SELECT sql FROM sqlite_master WHERE name = ?", (control_db.LIVE_NAME_INDEX,)
    ).fetchone()
    assert index is not None
    assert "WHERE state <> 'removed'" in index["sql"]


def test_the_rebuild_keeps_foreign_keys_whole_with_enforcement_on():
    fake, conn = _legacy_database()
    conn.execute("PRAGMA foreign_keys = ON")
    control_db.ensure("eu", bench=True, runner=fake)
    assert conn.execute("PRAGMA foreign_key_check").fetchall() == []
    with pytest.raises(sqlite3.IntegrityError):
        conn.execute("INSERT INTO onboarding VALUES ('cnone', 'd1', 'done', NULL, 't')")


def test_ensure_is_idempotent_over_the_rebuild():
    fake, conn = _legacy_database()
    control_db.ensure("eu", bench=True, runner=fake)
    before = [dict(r) for r in conn.execute("SELECT * FROM companies ORDER BY id")]
    fake.calls.clear()
    again = control_db.ensure("eu", bench=True, runner=fake)
    assert not again.migrated
    assert not any("--file" in c for c in fake.calls)
    assert [dict(r) for r in conn.execute("SELECT * FROM companies ORDER BY id")] == before


def test_a_fresh_database_ends_without_the_inline_unique():
    fake = FakeWrangler()
    control_db.ensure("eu", bench=True, runner=fake)
    assert not control_db.name_unique_inline("control-bench-eu", runner=fake)


def test_a_removed_name_can_be_added_again_but_a_live_duplicate_is_refused():
    fake, conn = _legacy_database()
    # Control: before the rebuild the removed name is held forever.
    with pytest.raises(sqlite3.IntegrityError, match="UNIQUE"):
        _insert(conn, "cccc3", "gone-co", "onboarding")
    control_db.ensure_all(bench=True, runner=fake)
    _insert(conn, "cccc3", "gone-co", "onboarding")
    with pytest.raises(sqlite3.IntegrityError, match="UNIQUE"):
        _insert(conn, "cddd4", "gone-co", "active")
    with pytest.raises(sqlite3.IntegrityError, match="UNIQUE"):
        _insert(conn, "ceee5", "live-co", "onboarding")
    # The registry sees the live row only.
    reg = registry.Registry(control_db.transport(fake), bench=True)
    found = reg.find("gone-co")
    assert found is not None
    assert found["id"] == "cccc3"
    # The removed row keeps its name: the full read (what `list --all` shows) holds both.
    held = [(r["id"], r["state"]) for r in reg.companies() if r["name"] == "gone-co"]
    assert sorted(held) == [("cbbb2", "removed"), ("cccc3", "onboarding")]


def test_the_migration_alone_creates_the_partial_unique_index():
    conn = sqlite3.connect(":memory:")
    conn.executescript(registry.migration_sql())
    _insert(conn, "caaa1", "same-co", "active")
    with pytest.raises(sqlite3.IntegrityError, match="UNIQUE"):
        _insert(conn, "cbbb2", "same-co", "onboarding")
    _insert(conn, "cccc3", "gone-co", "removed")
    _insert(conn, "cddd4", "gone-co", "active")
    _insert(conn, "ceee5", "gone-co", "removed")


def test_a_fresh_database_needs_no_rebuild_and_ensure_is_a_noop_on_it():
    fake = FakeWrangler()
    control_db.ensure("eu", bench=True, runner=fake)
    conn = fake.dbs["control-bench-eu"]
    before = conn.execute("SELECT name, sql FROM sqlite_master ORDER BY name").fetchall()
    fake.calls.clear()
    again = control_db.ensure("eu", bench=True, runner=fake)
    assert not again.migrated
    assert not any("--file" in c for c in fake.calls)
    assert conn.execute("SELECT name, sql FROM sqlite_master ORDER BY name").fetchall() == before
    _insert(conn, "c5eed", "seed-co", "active")
    snapshot = conn.execute("SELECT name, sql FROM sqlite_master ORDER BY name").fetchall()
    rows = conn.execute("SELECT * FROM companies ORDER BY id").fetchall()
    control_db.apply_name_rebuild("control-bench-eu", runner=fake)
    assert conn.execute("SELECT name, sql FROM sqlite_master ORDER BY name").fetchall() == snapshot
    assert conn.execute("SELECT * FROM companies ORDER BY id").fetchall() == rows
    _insert(conn, "caaa1", "x-co", "removed")
    _insert(conn, "cbbb2", "x-co", "active")
    with pytest.raises(sqlite3.IntegrityError, match="UNIQUE"):
        _insert(conn, "cccc3", "x-co", "active")


def test_ensure_database_has_no_default_claim():
    """Review 0d383cfd.1: a caller that names no claim is refused before any wrangler call, so a D1 database is never created with no registry row or coverage check by omission."""
    fake = FakeWrangler()
    unchecked: Any = control_db.ensure_database
    with pytest.raises(TypeError, match="claim"):
        unchecked("control-eu", "eu", runner=fake)
    assert fake.calls == []
