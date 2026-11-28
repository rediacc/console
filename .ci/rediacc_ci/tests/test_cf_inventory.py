"""rediacc_ci.housekeeping.cf_inventory: the owner registry and its create helper (agent/plans/PLAN-cloud-inventory.md, INV1).

Every test points the registry at a scratch tree (`cf_inventory.CODE_ROOT`), so the tracked file is never written.
"""

from __future__ import annotations

import datetime
import json
import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.core import wrangler
from rediacc_ci.housekeeping import cf_inventory as inv

if TYPE_CHECKING:
    import pathlib

T0 = datetime.datetime(2026, 11, 28, 12, 0, tzinfo=datetime.UTC)
ROW = {
    "kind": "bucket",
    "name": "drill-bucket",
    "owner": ".ci/rediacc_ci/drills/x.py",
    "purpose": "a drill bucket",
    "created_at": "2026-11-28T12:00:00Z",
    "ttl_hours": 24,
    "class": "drill",
}


@pytest.fixture
def scratch(tmp_path, monkeypatch) -> pathlib.Path:
    """A scratch tree: regions.json with eu and us, and an empty registry under .ci/config."""
    (tmp_path / "regions.json").write_text(
        json.dumps({"regions": [{"id": "eu"}, {"id": "us"}]}), encoding="utf-8"
    )
    path = tmp_path / ".ci" / "config" / "cloud-inventory.json"
    path.parent.mkdir(parents=True)
    path.write_text(inv.dump(inv.empty_doc()), encoding="utf-8")
    monkeypatch.setattr(inv, "CODE_ROOT", tmp_path)
    return path


def _rows(path: pathlib.Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))["resources"]


def test_create_registers_first_and_a_failing_create_leaves_the_row(scratch):
    seen: list[list[dict]] = []

    def run(argv):
        seen.append(_rows(scratch))
        assert argv == [*wrangler.ARGV, "queues", "create", "drill-q"]
        return subprocess.CompletedProcess(argv, 1, "", "boom")

    claim = inv.Claim(owner="x.py", purpose="a drill queue", ttl_hours=6, cls="drill")
    done = inv.create("queue", "drill-q", claim, run=run, now=T0)
    assert done.returncode == 1
    # The row was on disk before the create ran, and is still there after it failed.
    assert [r["name"] for r in seen[0]] == ["drill-q"]
    assert [r["name"] for r in _rows(scratch)] == ["drill-q"]
    row = inv.covering(inv.load(), "queue", "drill-q")
    assert row is not None
    assert row.expires_at() == T0 + datetime.timedelta(hours=6)


def test_a_create_that_raises_still_leaves_the_row(scratch):
    def run(_argv):
        raise OSError("wrangler vanished")

    with pytest.raises(OSError, match="vanished"):
        inv.create("d1", "drill-db", inv.Claim("x.py", "p", 6, "drill"), run=run, now=T0)
    assert [r["name"] for r in _rows(scratch)] == ["drill-db"]


@pytest.mark.parametrize("missing", ["owner", "ttl_hours", "purpose", "created_at", "class"])
def test_a_hand_shaped_row_without_a_required_field_is_refused(scratch, missing):
    row = dict(ROW)
    del row[missing]
    doc = inv.empty_doc()
    doc["resources"].append(row)
    scratch.write_text(json.dumps(doc), encoding="utf-8")
    with pytest.raises(inv.InventoryError, match=missing):
        inv.load()


def test_the_well_formed_row_beside_it_loads(scratch):
    doc = inv.empty_doc()
    doc["resources"].append(dict(ROW))
    scratch.write_text(json.dumps(doc), encoding="utf-8")
    assert inv.resources(inv.load())[0].name == "drill-bucket"


@pytest.mark.parametrize(
    ("key", "value", "rule"),
    [
        ("kind", "worker", "kind"),
        ("class", "prod", "class"),
        ("ttl_hours", 0, "ttl_hours"),
        ("ttl_hours", "forever", "ttl_hours"),
        ("created_at", "yesterday", "UTC stamp"),
        ("pattern", "x-<n>", "exactly one"),
        ("extra", 1, "unknown key"),
    ],
)
def test_each_shape_rule_refuses(key, value, rule):
    row = dict(ROW, **{key: value})
    with pytest.raises(inv.InventoryError, match=rule):
        inv.validate_row(row)


def test_an_infra_row_must_be_permanent():
    with pytest.raises(inv.InventoryError, match="permanent"):
        inv.validate_row(dict(ROW, **{"class": "infra"}))
    assert (
        inv.validate_row(dict(ROW, **{"class": "infra", "ttl_hours": "permanent"})).cls == "infra"
    )


def test_a_duplicate_row_is_refused():
    doc = inv.empty_doc()
    doc["resources"] += [dict(ROW), dict(ROW)]
    with pytest.raises(inv.InventoryError, match="twice"):
        inv.parse_doc(doc)


def test_a_config_carried_name_writes_no_row_and_an_uncarried_one_is_refused_before_the_create(
    scratch, tmp_path
):
    cfg = tmp_path / "wrangler.bench-x.toml"
    cfg.write_text('[[r2_buckets]]\nbucket_name = "configs-bench-x"\n', encoding="utf-8")
    calls: list[list[str]] = []
    claim = inv.Claim("bench_preflight.py", "bench bucket", carried_by="config:%s" % cfg)
    inv.create("bucket", "configs-bench-x", claim, run=calls.append)
    assert calls == [[*wrangler.ARGV, "r2", "bucket", "create", "configs-bench-x"]]
    assert _rows(scratch) == []
    with pytest.raises(inv.InventoryError, match="does not name it"):
        inv.create("bucket", "stray-bucket", claim, run=calls.append)
    assert len(calls) == 1


def test_a_registry_carried_name_needs_a_covering_row(scratch):
    inv.register(
        "d1",
        pattern="control-<region>",
        owner="control_db.py",
        purpose="control",
        ttl_hours="permanent",
        cls="infra",
        now=T0,
    )
    calls: list[list[str]] = []
    claim = inv.Claim("control_db.py", "control", carried_by=inv.REGISTERED)
    inv.create("d1", "control-eu", claim, run=calls.append, extra=["--location", "weur"])
    assert calls == [[*wrangler.ARGV, "d1", "create", "control-eu", "--location", "weur"]]
    # `<region>` is the regions.json ids, so a company-shaped `control-<c>` is not covered.
    with pytest.raises(inv.InventoryError, match="no row or pattern"):
        inv.create("d1", "control-globex", claim, run=calls.append)
    assert len(calls) == 1
    assert len(_rows(scratch)) == 1


def test_a_company_resource_never_reaches_the_registry_and_a_lab_one_does(scratch):
    real = inv.company_claim("globex", False, "onboarding.py", "company bucket")
    bench_real = inv.company_claim("globex", True, "onboarding.py", "company bucket")
    lab = inv.company_claim("proof-loss-eu", True, "onboarding.py", "lab bucket")
    fake = inv.company_claim("acme", True, "onboarding.py", "lab bucket")
    calls: list[list[str]] = []
    for claim, name in ((real, "configs-globex"), (bench_real, "backups-globex")):
        inv.create("bucket", name, claim, run=calls.append)
    assert "globex" not in scratch.read_text(encoding="utf-8")
    inv.create("bucket", "configs-proof-loss-eu", lab, run=calls.append, now=T0)
    inv.create("bucket", "configs-acme", fake, run=calls.append, now=T0)
    rows = {r["name"]: r for r in _rows(scratch)}
    assert set(rows) == {"configs-proof-loss-eu", "configs-acme"}
    assert rows["configs-acme"]["class"] == "lab"
    assert rows["configs-acme"]["ttl_hours"] == inv.LAB_TTL_HOURS
    assert len(calls) == 4


def test_a_rerun_renews_a_lab_row_instead_of_adding_a_second(scratch):
    lab = inv.company_claim("acme", True, "onboarding.py", "lab bucket")
    inv.create("bucket", "configs-acme", lab, run=lambda a: a, now=T0)
    inv.expire("bucket", "configs-acme", now=T0)
    later = T0 + datetime.timedelta(hours=1)
    inv.create("bucket", "configs-acme", lab, run=lambda a: a, now=later)
    rows = _rows(scratch)
    assert len(rows) == 1
    assert rows[0]["created_at"] == inv.stamp(later)
    assert "expired_at" not in rows[0]


def test_a_name_a_pattern_covers_is_not_registered_again(scratch):
    inv.register(
        "script", pattern="pr-<n>", owner="cv.py", purpose="p", ttl_hours=720, cls="preview", now=T0
    )
    row = inv.register("script", "pr-42", owner="x.py", purpose="p", ttl_hours=1, cls="test")
    assert row.pattern == "pr-<n>"
    assert len(_rows(scratch)) == 1


def test_expire_and_forget(scratch):
    inv.register("queue", "q1", owner="x.py", purpose="p", ttl_hours=48, cls="test", now=T0)
    fresh = inv.covering(inv.load(), "queue", "q1")
    assert fresh is not None
    assert not fresh.expired(T0)
    inv.expire("queue", "q1", now=T0)
    expired = inv.covering(inv.load(), "queue", "q1")
    assert expired is not None
    assert expired.expired(T0)
    inv.forget("queue", "q1")
    assert _rows(scratch) == []
    with pytest.raises(inv.InventoryError, match="no queue row"):
        inv.forget("queue", "q1")


@pytest.mark.usefixtures("scratch")
def test_the_verbs_exit_codes(capsys):
    base = ["--owner", "x.py", "--purpose", "p", "--class", "test", "--ttl-hours"]
    assert inv.main(["register", "queue", "q2", *base, "12"]) == 0
    assert inv.main(["register", "queue", "q3", *base, "never"]) == 2
    assert inv.main(["register", "queue", *base, "12"]) == 2
    assert inv.main(["list", "--json"]) == 0
    listed = json.loads(capsys.readouterr().out.split("\n", 1)[1])
    assert [r["name"] for r in listed] == ["q2"]
    assert inv.main(["expire", "queue", "q2"]) == 0
    assert inv.main(["forget", "queue", "nope"]) == 1
    assert inv.main(["forget", "queue", "q2"]) == 0


def test_the_tracked_registry_loads_and_carries_the_preview_families():
    doc = inv.load(paths.repo_root() / inv.INVENTORY_REL)
    rows = inv.resources(doc)
    patterns = {(r.kind, r.pattern): r for r in rows if r.pattern}
    for key in (
        ("script", "pr-<n>"),
        ("script", "pv-<w>-<w>-<w>"),
        ("script", "pv-<w>-<w>-<w>-signer"),
    ):
        assert patterns[key].owner == ".ci/rediacc_ci/housekeeping/cleanup_versions.py"
        assert patterns[key].cls == "preview"
    for row in rows:
        assert (paths.repo_root() / row.owner).exists(), row.owner
    assert inv.covering(doc, "d1", "migration-test-eu-123-1") is not None
    assert inv.covering(doc, "d1", "control-bench-asia") is not None


def test_only_the_helper_and_the_production_deploy_files_spell_a_create():
    """The `git grep` of the box: every test, drill and lab create runs through `cf_inventory.create`."""
    done = subprocess.run(
        ["git", "grep", "-lE", "d1 create|r2 bucket create|queues create", "--", ".ci/rediacc_ci"],
        cwd=paths.repo_root(),
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode in (0, 1), done.stderr
    files = {f for f in done.stdout.split() if not f.startswith(".ci/rediacc_ci/tests/")}
    allowed = {
        ".ci/rediacc_ci/housekeeping/cf_inventory.py",
        ".ci/rediacc_ci/deploy/deploy_www.py",
        ".ci/rediacc_ci/ops/d1_relocate.py",
    }
    assert files <= allowed, sorted(files - allowed)
    assert ".ci/rediacc_ci/deploy/deploy_www.py" in files  # the grep is live, not empty
