"""The deploy inventory: target rows, the capability matrix and the one reader (agent/plans/PLAN-cloud-inventory.md, DI1).

The tracked `.ci/config/cloud-inventory.json` is read as it is; every mutation runs on a copy, so the tracked file is never written.
"""

from __future__ import annotations

import copy
import dataclasses
import datetime
import json

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_signer as ds
from rediacc_ci.housekeeping import cf_inventory as inv

ROOT = paths.repo_root()


@pytest.fixture
def doc() -> dict:
    return inv.load(inv.inventory_path(ROOT))


def regions() -> list[dict]:
    return json.loads((ROOT / "regions.json").read_text(encoding="utf-8"))["regions"]


def row(d, target_id) -> dict:
    return next(t for t in d["targets"] if t["id"] == target_id)


def test_the_tracked_inventory_validates_complete_and_leaves_no_config_or_cron_without_a_row(doc):
    rows = inv.validate_targets(doc, ROOT)
    assert rows
    assert inv.coverage_gaps(doc, ROOT) == []


def test_every_regions_id_and_bench_block_has_exactly_one_row(doc):
    ids = [t["id"] for t in doc["targets"]]
    for r in regions():
        assert ids.count("shared-region:%s" % r["id"]) == 1
        if isinstance(r.get("bench"), dict):
            assert ids.count("bench:%s" % r["id"]) == 1


def test_a_missing_region_row_is_refused(doc):
    broken = copy.deepcopy(doc)
    broken["targets"] = [t for t in broken["targets"] if t["id"] != "shared-region:us"]
    with pytest.raises(inv.InventoryError, match="'us' has no shared-region row"):
        inv.validate_targets(broken, ROOT)


def test_a_missing_bench_row_is_refused(doc):
    broken = copy.deepcopy(doc)
    broken["targets"] = [t for t in broken["targets"] if t["id"] != "bench:asia"]
    with pytest.raises(inv.InventoryError, match="bench block of 'asia'"):
        inv.validate_targets(broken, ROOT)


def test_a_second_row_for_one_target_is_refused(doc):
    broken = copy.deepcopy(doc)
    broken["targets"].append(copy.deepcopy(row(broken, "shared-region:eu")))
    with pytest.raises(inv.InventoryError, match="declared twice"):
        inv.validate_targets(broken, ROOT)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("purpose", "account-eu"),
        ("configs", ["workers/account/wrangler.eu.toml", "proxy-eu"]),
        ("capabilities", {"probe": {"route": "/x", "host": regions()[0]["domain"]}}),
    ],
)
def test_a_row_carrying_a_copied_regions_name_is_refused(doc, field, value):
    broken = copy.deepcopy(doc)
    row(broken, "shared-region:eu")[field] = value
    with pytest.raises(inv.InventoryError, match=r"regions\.json holds|no non-template"):
        inv.validate_targets(broken, ROOT)


def test_the_copied_name_rule_alone_refuses_a_name_in_the_purpose(doc):
    broken = copy.deepcopy(doc)
    row(broken, "shared-region:eu")["purpose"] = "account-eu"
    with pytest.raises(inv.InventoryError, match=r"account-eu, a name regions\.json holds"):
        inv.validate_targets(broken, ROOT)


@pytest.mark.parametrize(
    ("target", "ref", "rule"),
    [
        ("shared-region:eu", {"region": "mars"}, "not a regions.json id"),
        ("bench:eu", {"bench": "mars"}, "no regions.json bench block"),
        ("ring-canary:canary", {"ring": "huge"}, "not in rings.COMPANY_RINGS"),
        ("preview:script/pr-<n>", {"pattern": ["script", "zz-<n>"]}, "no registry pattern row"),
        (
            "global-service:workers/www/wrangler.toml",
            {"config": "workers/www/wrangler.nope.toml"},
            "no non-template",
        ),
        ("enterprise-company:control-d1", {"family": "a-file"}, "company family"),
    ],
)
def test_an_unresolvable_reference_is_refused(doc, target, ref, rule):
    broken = copy.deepcopy(doc)
    row(broken, target)["ref"] = ref
    with pytest.raises(inv.InventoryError, match=rule):
        inv.validate_targets(broken, ROOT)


def test_a_cron_row_naming_a_cron_its_config_does_not_declare_is_refused(doc):
    broken = copy.deepcopy(doc)
    cron = next(t for t in broken["targets"] if t["kind"] == "cron" and "config" in t["ref"])
    cron["ref"]["cron"] = "1 2 3 4 5"
    with pytest.raises(inv.InventoryError, match="declares no cron"):
        inv.validate_targets(broken, ROOT)


@pytest.mark.parametrize("missing", ["owner", "purpose"])
def test_a_hand_shaped_row_without_owner_or_purpose_is_refused(doc, missing):
    broken = copy.deepcopy(doc)
    del row(broken, "global-service:workers/www/wrangler.toml")[missing]
    with pytest.raises(inv.InventoryError, match=missing):
        inv.validate_targets(broken, ROOT)


def test_an_owner_that_names_no_path_is_refused(doc):
    broken = copy.deepcopy(doc)
    row(broken, "global-service:workers/www/wrangler.toml")["owner"] = "somebody"
    with pytest.raises(inv.InventoryError, match="names no path"):
        inv.validate_targets(broken, ROOT)


def test_an_id_other_than_the_derived_one_is_refused(doc):
    broken = copy.deepcopy(doc)
    row(broken, "shared-region:eu")["id"] = "shared-region:europe"
    with pytest.raises(inv.InventoryError, match="not the derived"):
        inv.validate_targets(broken, ROOT)


def test_a_capability_outside_the_matrix_is_refused(doc):
    broken = copy.deepcopy(doc)
    row(broken, "shared-region:eu")["capabilities"] = {"teleport": {}}
    with pytest.raises(inv.InventoryError, match="not in the matrix"):
        inv.validate_targets(broken, ROOT)


def test_the_matrix_carries_every_capability_of_the_plan(doc):
    assert set(doc["matrix"]) == {
        "owner",
        "probe",
        "release-smoke",
        "preview-stage",
        "boot-test",
        "alert",
        "config-parity",
        "ttl",
        "teardown",
        "purpose",
        "stale-alarm",
    }
    assert doc["matrix"]["config-parity"]["kinds"] == ["bench"]
    assert doc["matrix"]["stale-alarm"]["kinds"] == ["cron"]


def test_the_reader_resolves_each_region_from_regions_json(doc):
    resolved = {t.id: t for t in inv.targets(ROOT, doc=doc)}
    for r in regions():
        eu = resolved["shared-region:%s" % r["id"]].resources
        assert ("script", r["workerName"]) in eu
        assert ("script", r["signerWorkerName"]) in eu
        assert ("d1", r["d1"]["name"]) in eu
        assert ("queue", r["forensicsQueue"]) in eu
        bench = resolved["bench:%s" % r["id"]].resources
        assert ("d1", r["bench"]["controlD1"]) in bench
        assert ("script", r["bench"]["signerWorkerName"]) in bench
    assert resolved["preview:script/pv-<w>-<w>-<w>"].patterns == {("script", "pv-<w>-<w>-<w>")}
    assert any(t.kind == "cron" for t in resolved.values())


def test_a_fourth_region_reaches_the_reader_without_an_edit_to_the_inventory(
    tmp_path, doc, monkeypatch
):
    """The rows reference regions.json, so a region added there needs its own row and nothing else: the reader refuses until the row exists."""
    for rel in ("regions.json", *inv.config_files(ROOT)):
        target = tmp_path / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((ROOT / rel).read_bytes())
    data = json.loads((tmp_path / "regions.json").read_text(encoding="utf-8"))
    extra = copy.deepcopy(data["regions"][1])
    extra.pop("bench")
    extra.update(id="sa", workerName="account-sa", signerWorkerName="signer-sa")
    data["regions"].append(extra)
    (tmp_path / "regions.json").write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(inv, "CODE_ROOT", tmp_path)
    for t in doc["targets"]:
        target = tmp_path / t["owner"]
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            target.write_bytes(
                (ROOT / t["owner"]).read_bytes() if (ROOT / t["owner"]).is_file() else b""
            )
    (tmp_path / ".github" / "workflows").mkdir(parents=True, exist_ok=True)
    for t in doc["targets"]:
        if "workflow" in t["ref"]:
            (tmp_path / t["ref"]["workflow"]).write_bytes(
                (ROOT / t["ref"]["workflow"]).read_bytes()
            )
    with pytest.raises(inv.InventoryError, match="'sa' has no shared-region row"):
        inv.targets(tmp_path, doc=doc)
    grown = copy.deepcopy(doc)
    grown["targets"].append(
        {
            "id": "shared-region:sa",
            "kind": "shared-region",
            "ref": {"region": "sa"},
            "owner": ".ci/rediacc_ci/release/local.py",
            "purpose": "a fourth region",
        }
    )
    sa = {t.id: t for t in inv.targets(tmp_path, doc=grown)}["shared-region:sa"]
    assert ("script", "signer-sa") in sa.resources


def test_the_company_family_expands_per_company_keyed_by_a_hash_never_a_name(doc):
    companies = [
        {"id": "c0123456789ab", "name": "globex"},
        {"id": "c99887766aa", "name": "initech"},
    ]
    resolved = [t for t in inv.targets(ROOT, doc=doc, companies=lambda: companies) if t.company]
    assert len(resolved) == 2
    ids = {t.id for t in resolved}
    assert ids == {"enterprise-company:%s" % inv.company_id_key(c["id"]) for c in companies}
    assert all("globex" not in i and "initech" not in i for i in ids)
    one = next(t for t in resolved if t.id.endswith(inv.company_id_key("c0123456789ab")))
    assert ("script", "account-globex") in one.resources
    assert ("bucket", "configs-globex") in one.resources
    family = [t for t in inv.targets(ROOT, doc=doc) if t.kind == "enterprise-company"]
    assert [t.id for t in family] == ["enterprise-company:control-d1"]


def test_the_signer_names_come_from_regions_json(monkeypatch, tmp_path):
    assert ds.signers(bench=False) == [r["signerWorkerName"] for r in regions()]
    data = json.loads((ROOT / "regions.json").read_text(encoding="utf-8"))
    data["regions"][0]["signerWorkerName"] = "signer-elsewhere"
    (tmp_path / "regions.json").write_text(json.dumps(data), encoding="utf-8")
    monkeypatch.setattr(ds, "_root", lambda: tmp_path)
    monkeypatch.setattr(ds, "_all_targets", lambda: ds.repo_targets(ROOT))
    with pytest.raises(ds.RefusedError, match="signer-elsewhere"):
        ds.signers(bench=False)


def test_the_two_region_copies_carry_the_production_signer_names():
    shared = json.loads(
        (ROOT / "packages/shared/src/regions/data.json").read_text(encoding="utf-8")
    )
    assert shared == json.loads((ROOT / "regions.json").read_text(encoding="utf-8"))
    assert all(r["signerWorkerName"] == "signer-%s" % r["id"] for r in shared["regions"])


def test_the_verbs_write_through_validation(tmp_path, monkeypatch, doc):
    scratch = tmp_path / "inv.json"
    scratch.write_text(inv.dump(doc), encoding="utf-8")
    with pytest.raises(inv.InventoryError, match="already exists"):
        inv.target_add(
            "shared-region",
            {"region": "eu"},
            owner=".ci/rediacc_ci/release/local.py",
            purpose="p",
            path=scratch,
            root=ROOT,
        )
    inv.target_set(
        "shared-region:eu",
        capability="probe",
        params={"route": "/account/api/v1/health", "expect": "200"},
        path=scratch,
        root=ROOT,
    )
    assert row(json.loads(scratch.read_text(encoding="utf-8")), "shared-region:eu")["capabilities"][
        "probe"
    ] == {"route": "/account/api/v1/health", "expect": "200"}
    with pytest.raises(inv.InventoryError, match=r"regions\.json holds"):
        inv.target_set("shared-region:eu", purpose="proxy-eu", path=scratch, root=ROOT)
    # A refused write leaves the file as it was.
    assert (
        row(json.loads(scratch.read_text(encoding="utf-8")), "shared-region:eu")["purpose"]
        != "proxy-eu"
    )
    monkeypatch.setattr(inv, "CODE_ROOT", ROOT)


def test_every_tracked_awaits_row_names_an_object_only_a_shared_region_declares(doc):
    """The offline half of the gate's rule: a row of a bench object or a misspelled name is red without a listing. Whether the object is deployed yet is the gate's to judge."""
    declared: dict[tuple[str, str], set[str]] = {}
    for target in inv.targets(ROOT, doc=doc):
        for obj in target.resources:
            declared.setdefault(obj, set()).add(target.kind)
    for awaited in inv.awaiting(doc):
        assert declared.get((awaited.kind, awaited.name)) == {"shared-region"}, awaited.name


ACME_CREATED = "2026-12-08T12:00:43Z"


@pytest.mark.parametrize(
    ("kind", "name"),
    [
        ("container", "proxy-acme-orgexecutor"),
        ("script", "account-acme"),
        ("script", "proxy-acme"),
    ],
)
def test_the_bench_test_company_is_kept_until_the_end_of_january(doc, kind, name):
    """The rows end on 2027-01-31, counted from the creation they were registered with. A redeploy renews `created_at`, so the count here starts at the recorded one. When the company is reaped, this test goes with its rows."""
    kept = next(r for r in inv.resources(doc) if (r.kind, r.name) == (kind, name))
    assert "AI demonstration" in kept.purpose
    kept = dataclasses.replace(kept, created_at=ACME_CREATED)
    assert not kept.expired(datetime.datetime(2027, 1, 30, tzinfo=datetime.UTC))
    assert kept.expired(datetime.datetime(2027, 2, 1, tzinfo=datetime.UTC))
