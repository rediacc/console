"""config_blob_audit (PR-TASK a43284ad, F1): every object an account D1 names is held by the config bucket, or the store is named and the run exits 1.

The 2026-11-27 shape: a reset killed mid-delete, then a D1 Time Travel restore, left 585 rows naming deleted objects, and nothing compared the two. Every Cloudflare read is a fake here; nothing reaches bench or production.
"""

from __future__ import annotations

import json
import re
import subprocess
import types

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import bench_preflight, cf_auth, config_blob_audit

STORE_A = "c7b1e776-1111-4111-8111-111111111111"
STORE_B = "159b9dbb-2222-4222-8222-222222222222"
ENTRY_A = "s/%s/_default/1880812c-aaaa/v/3-uuid.enc" % STORE_A
VERSION_A = "s/%s/_default/1880812c-aaaa/v/2-uuid.enc" % STORE_A
ENVELOPE_A = "s/%s/_default/1880812c-aaaa/e/2-uuid.json" % STORE_A
ENTRY_B = "s/%s/team-1/cfg-b/v/1-uuid.enc" % STORE_B
LEGACY_B = "team-1/cfg-b/v/0.enc"

ENTRIES = [{"store": STORE_A, "key": ENTRY_A}, {"store": STORE_B, "key": ENTRY_B}]
VERSIONS = [
    {"store": STORE_A, "key": VERSION_A, "envelope": ENVELOPE_A},
    {"store": STORE_B, "key": LEGACY_B, "envelope": None},
]
STORES = [{"store": STORE_A}, {"store": STORE_B}]
COMPLETE = [ENTRY_A, VERSION_A, ENVELOPE_A, ENTRY_B, LEGACY_B]


def _d1(entries=ENTRIES, versions=VERSIONS, stores=STORES, seen=None):
    """A fake D1: each audit SELECT answers its table, paged by the LIMIT/OFFSET the audit appends."""

    def query(sql):
        if seen is not None:
            seen.append(sql)
        table = (
            entries
            if "FROM config_entries" in sql
            else versions
            if "FROM config_versions" in sql
            else stores
            if "FROM config_stores" in sql
            else None
        )
        assert table is not None, sql
        page = re.search(r"LIMIT (\d+) OFFSET (\d+)$", sql)
        assert page is not None, sql
        limit, offset = (int(n) for n in page.groups())
        return [dict(r) for r in table[offset : offset + limit]]

    return query


def _listing(keys):
    return lambda: list(keys)


# --- the verdict


def test_a_complete_bucket_exits_0(capsys):
    report = config_blob_audit.audit(_d1(), _listing(COMPLETE), "bench eu")
    assert report.rc == 0
    out = capsys.readouterr().out
    assert "5 reference(s) (2 entries, 2 versions, 1 envelopes) in 2 store(s)" in out
    assert "5 object(s) listed" in out
    assert "OK every reference" in out


@pytest.mark.parametrize(
    ("missing", "store", "kind"),
    [
        (ENTRY_A, STORE_A, "1 entries"),
        (VERSION_A, STORE_A, "1 versions"),
        (ENVELOPE_A, STORE_A, "1 envelopes"),
        (LEGACY_B, STORE_B, "1 versions"),
    ],
)
def test_a_bucket_missing_one_referenced_key_exits_1_and_names_its_store(
    capsys, missing, store, kind
):
    report = config_blob_audit.audit(
        _d1(), _listing([k for k in COMPLETE if k != missing]), "bench eu"
    )
    assert report.rc == config_blob_audit.EXIT_DANGLING == 1
    out = capsys.readouterr().out
    assert "DANGLING 1 reference(s)" in out
    line = next(ln for ln in out.splitlines() if ln.startswith("  store "))
    assert "store %s..." % store[:8] in line
    assert kind in line
    # the other store is not named as dangling
    other = STORE_B if store == STORE_A else STORE_A
    assert "store %s" % other[:8] not in out


def test_a_legacy_key_outside_the_store_layout_is_attributed_by_its_row():
    """The account server reads the key a row recorded and never rebuilds it, so the store comes from the row."""
    report = config_blob_audit.audit(_d1(), _listing([k for k in COMPLETE if k != LEGACY_B]), "x")
    assert [r.store for r in report.dangling] == [STORE_B]
    assert config_blob_audit.store_of(LEGACY_B) is None


def test_row_less_objects_are_a_second_report_and_never_a_failure(capsys):
    deleted_store = "52ebf05b-3333-4333-8333-333333333333"
    extra = ["s/%s/_default/c/v/1.enc" % deleted_store, "s/%s/_default/x/e/9.json" % STORE_A]
    report = config_blob_audit.audit(
        _d1(), _listing([*COMPLETE, *extra, "ai/org/conv/m/1", "invoices/i.pdf"]), "x"
    )
    assert report.rc == 0
    out = capsys.readouterr().out
    assert "ROW-LESS (not a failure): 2 object(s) under s/" in out
    assert "s/52ebf05b...  1 object(s), store row: deleted" in out
    assert "s/c7b1e776...  1 object(s), store row: live" in out
    assert "OTHER: 2 object(s) outside s/, not judged" in out


def test_an_empty_d1_is_a_real_answer_and_needs_no_listing(capsys):
    report = config_blob_audit.audit(_d1([], [], []), None, "after a reset")
    assert report.rc == 0
    out = capsys.readouterr().out
    assert "0 reference(s)" in out
    assert "bucket not listed (no reference to check)" in out


def test_a_reference_with_no_listing_is_unchecked_not_present():
    with pytest.raises(config_blob_audit.AuditError, match="no bucket listing"):
        config_blob_audit.audit(_d1(), None, "x")


@pytest.mark.parametrize(
    ("entries", "versions"),
    [
        ([{"name": "users", "sql": "CREATE TABLE users(id)"}], []),
        ([{"store": STORE_A}], []),
        ([{"store": STORE_A, "key": ""}], []),
        ([], [{"store": STORE_A, "key": VERSION_A}]),
        ([], [{"store": STORE_A, "key": VERSION_A, "envelope": 7}]),
    ],
)
def test_a_row_without_the_columns_asked_for_is_unchecked(entries, versions):
    """A read that answered something else (another query's rows, a missing column) is not a clean D1."""
    with pytest.raises(config_blob_audit.AuditError):
        config_blob_audit.audit(_d1(entries, versions), _listing(COMPLETE), "x")


def test_every_page_of_the_d1_is_read(monkeypatch):
    monkeypatch.setattr(config_blob_audit, "PAGE_ROWS", 1)
    seen: list[str] = []
    report = config_blob_audit.audit(_d1(seen=seen), _listing(COMPLETE), "x")
    assert len(report.refs) == 5
    assert sum("FROM config_entries" in s for s in seen) == 3  # 2 full pages, then an empty one
    assert all(s.lstrip().startswith("SELECT") for s in seen)


def test_the_sample_key_carries_no_full_id(capsys):
    config_blob_audit.audit(_d1(), _listing([k for k in COMPLETE if k != ENVELOPE_A]), "x")
    out = capsys.readouterr().out
    assert STORE_A not in out
    assert "e.g. s/c7b1e776.../_default/1880812c.../e/2-uuid.j..." in out


# --- the Cloudflare readers


def _auth():
    return cf_auth.Auth(token="t")


def test_the_d1_reader_refuses_anything_but_a_select():
    with pytest.raises(config_blob_audit.AuditError, match="not a SELECT"):
        config_blob_audit._d1_reader(_auth(), "db")("DELETE FROM config_entries")


def test_the_lister_follows_the_cursor_and_a_failed_page_is_unchecked(monkeypatch):
    pages = [
        {
            "success": True,
            "result": [{"key": "a"}],
            "result_info": {"is_truncated": True, "cursor": "c1"},
        },
        {"success": True, "result": [{"key": "b"}], "result_info": {"is_truncated": False}},
    ]
    urls: list[str] = []

    def curl_json(_method, url, headers, *_a, **_k):
        urls.append(url)
        assert "cf-r2-jurisdiction: eu" in headers
        return pages.pop(0)

    monkeypatch.setattr(cf_auth, "curl_json", curl_json)
    assert config_blob_audit._r2_lister(_auth(), "configs-eu", "eu")() == ["a", "b"]
    assert "cursor=c1" in urls[1]
    pages[:] = [{"success": False, "errors": [{"message": "Authentication error"}]}]
    with pytest.raises(config_blob_audit.AuditError, match="Authentication error"):
        config_blob_audit._r2_lister(_auth(), "configs-eu", "eu")()
    pages[:] = [{"success": True, "result": [], "result_info": {"is_truncated": True}}]
    with pytest.raises(config_blob_audit.AuditError, match="no cursor"):
        config_blob_audit._r2_lister(_auth(), "configs-eu", "eu")()


# --- the entry


@pytest.fixture
def marker_dir(tmp_path, monkeypatch):
    monkeypatch.setattr(config_blob_audit, "marker_root", lambda: tmp_path)
    return tmp_path


def _entry(monkeypatch, listing, minted=False):
    destroyed: list[object] = []
    monkeypatch.setenv("CF_JOB_TOKEN", "job")
    monkeypatch.setattr(
        cf_auth, "resolve_scoped", lambda _purpose, _a: cf_auth.Auth(token="t", created=minted)
    )
    monkeypatch.setattr(cf_auth, "await_propagation", lambda _a: None)
    monkeypatch.setattr(cf_auth, "self_destruct", destroyed.append)
    monkeypatch.setattr(config_blob_audit, "_d1_reader", lambda _auth, _db: _d1())
    monkeypatch.setattr(config_blob_audit, "_r2_lister", lambda _auth, _b, _j: _listing(listing))
    return destroyed


@pytest.mark.usefixtures("marker_dir")
def test_main_exits_1_naming_the_store_and_keeps_the_marker(monkeypatch, capsys):
    _entry(monkeypatch, [k for k in COMPLETE if k != ENTRY_B])
    config_blob_audit.write_marker("eu", {"state": "stopped"})
    assert config_blob_audit.main(["--region", "eu", "--bench"]) == 1
    out = capsys.readouterr().out
    assert "bench eu: account-bench" in out
    assert "store 159b9dbb..." in out
    assert config_blob_audit.read_marker("eu") == {"state": "stopped"}


@pytest.mark.usefixtures("marker_dir")
def test_main_exits_0_on_a_complete_bucket_and_clears_the_bench_marker(monkeypatch, capsys):
    destroyed = _entry(monkeypatch, COMPLETE, minted=True)
    config_blob_audit.write_marker("eu", {"state": "stopped"})
    assert config_blob_audit.main(["--region", "eu", "--bench"]) == 0
    assert config_blob_audit.read_marker("eu") is None
    assert "removed" in capsys.readouterr().err
    assert len(destroyed) == 1  # a token minted here is destroyed


@pytest.mark.usefixtures("marker_dir")
def test_a_production_audit_reads_the_production_config_and_never_clears_a_marker(
    monkeypatch, capsys
):
    _entry(monkeypatch, COMPLETE)
    config_blob_audit.write_marker("us", {"state": "stopped"})
    assert config_blob_audit.main(["--region", "us"]) == 0
    assert "production us: account-us" in capsys.readouterr().out
    assert config_blob_audit.read_marker("us") == {"state": "stopped"}


@pytest.mark.usefixtures("marker_dir")
def test_main_turns_a_failed_read_into_unchecked(monkeypatch, capsys):
    _entry(monkeypatch, COMPLETE)

    def failing():
        raise config_blob_audit.AuditError("listing configs-bench failed: Authentication error")

    monkeypatch.setattr(config_blob_audit, "_r2_lister", lambda *_a: failing)
    config_blob_audit.write_marker("eu", {"state": "stopped"})
    assert config_blob_audit.main(["--region", "eu", "--bench"]) == config_blob_audit.EXIT_UNCHECKED
    assert "UNCHECKED" in capsys.readouterr().err
    assert config_blob_audit.read_marker("eu") is not None


@pytest.mark.parametrize("argv", [[], ["--region", "mars"], ["--region", "eu", "--nope"]])
def test_bad_arguments_exit_2_before_any_credential(monkeypatch, argv):
    monkeypatch.setattr(cf_auth, "resolve_scoped", lambda *_a: pytest.fail("a credential was read"))
    assert config_blob_audit.main(argv) == config_blob_audit.EXIT_USAGE


def test_with_no_credential_bound_it_re_executes_under_its_profile(monkeypatch):
    seen: list[list[str]] = []
    monkeypatch.delenv("CF_JOB_TOKEN", raising=False)
    monkeypatch.delenv("CF_MANAGEMENT_TOKEN", raising=False)
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "")

    def fake_run(argv, **_kwargs):
        seen.append(list(argv))
        return types.SimpleNamespace(returncode=5)

    monkeypatch.setattr(config_blob_audit.subprocess, "run", fake_run)
    assert config_blob_audit.main(["--region", "eu", "--bench"]) == 5
    assert seen[0][1:6] == [
        "-m",
        "rediacc_ci.core.bws_env",
        "exec",
        "--profile",
        "mirror-config-store",
    ]
    assert seen[0][-4:] == [config_blob_audit.SELF, "--region", "eu", "--bench"]


def test_the_committed_configs_name_a_database_and_a_bucket_for_every_target():
    for region in config_blob_audit.regions.region_ids():
        names, _ = config_blob_audit.names_for(region, bench=False)
        assert names.database_id
        assert names.config_bucket
        assert "bench" not in names.config_bucket
    for region in bench_preflight.bench_regions():
        names, _ = config_blob_audit.names_for(region, bench=True)
        assert names.database_id
        assert "bench" in names.config_bucket


# --- the marker


def test_the_marker_refusal_names_the_marker_and_the_audit_command(marker_dir):
    assert config_blob_audit.marker_refusal("eu", "deploy_bench") is None
    config_blob_audit.write_marker(
        "eu",
        {
            "state": "stopped",
            "started_at": "2026-11-27T03:33:27Z",
            "buckets": {"configs-bench": {"deleted": 1000, "of": 2755}},
        },
    )
    refusal = config_blob_audit.marker_refusal("eu", "deploy_bench")
    assert refusal is not None
    assert str(marker_dir / ".ci/cache/live-deploys/bench-eu-partial-wipe.json") in refusal
    assert "configs-bench 1000 of 2755 deleted" in refusal
    assert "python3 -m rediacc_ci.ops.config_blob_audit --region eu --bench" in refusal
    assert config_blob_audit.marker_refusal("us", "deploy_bench") is None


@pytest.mark.usefixtures("marker_dir")
def test_an_unreadable_marker_still_refuses():
    path = config_blob_audit.marker_path("eu")
    path.parent.mkdir(parents=True)
    path.write_text("{half", encoding="utf-8")
    assert "unreadable" in (config_blob_audit.marker_refusal("eu", "x") or "")


def test_the_marker_lives_in_the_main_checkout_every_tree_shares(monkeypatch, tmp_path):
    main = tmp_path / "console"
    (main / ".git").mkdir(parents=True)
    lease = tmp_path / "lease"
    lease.mkdir()
    monkeypatch.delenv(paths.ROOT_ENV, raising=False)
    monkeypatch.setattr(paths, "repo_root", lambda: lease)
    monkeypatch.setattr(
        config_blob_audit.subprocess,
        "run",
        lambda argv, **_k: subprocess.CompletedProcess(argv, 0, str(main / ".git") + "\n", ""),
    )
    assert config_blob_audit.marker_root() == main
    # control: REDIACC_CI_ROOT pins it to that root, as it pins every other path
    monkeypatch.setenv(paths.ROOT_ENV, str(lease))
    assert config_blob_audit.marker_root() == lease
    # and a checkout git cannot answer for keeps its own root
    monkeypatch.delenv(paths.ROOT_ENV)
    monkeypatch.setattr(
        config_blob_audit.subprocess,
        "run",
        lambda argv, **_k: subprocess.CompletedProcess(argv, 128, "", "not a git repository"),
    )
    assert config_blob_audit.marker_root() == lease


@pytest.mark.usefixtures("marker_dir")
def test_the_marker_write_is_whole_json():
    path = config_blob_audit.write_marker("asia", {"state": "running", "buckets": {}})
    assert json.loads(path.read_text(encoding="utf-8")) == {"buckets": {}, "state": "running"}
    assert config_blob_audit.clear_marker("asia") is True
    assert config_blob_audit.clear_marker("asia") is False
