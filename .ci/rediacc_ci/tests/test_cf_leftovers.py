"""check:ci-cf-inventory: `rediacc_ci.housekeeping.cf_leftovers --check` against fixture listings (agent/plans/PLAN-cloud-inventory.md, INV2).

A scratch tree holds one wrangler config owned by one shared-region row, a registry and (when a test wants one) a baseline; the Cloudflare listings are a fake `get`, so nothing reaches the network. The default listing deploys everything the row declares, so only the planted object is a finding.
"""

from __future__ import annotations

import datetime
import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.core import bws_env
from rediacc_ci.housekeeping import cf_inventory as inv
from rediacc_ci.housekeeping import cf_leftovers as cfl

if TYPE_CHECKING:
    import pathlib

T0 = datetime.datetime(2026, 11, 28, 12, 0, tzinfo=datetime.UTC)
TOKEN = "tok-SECRET-42"
DEPLOYED_SCRIPTS = ("account-test",)
DEPLOYED_BUCKETS = ("configs-test",)


def listing(
    scripts=DEPLOYED_SCRIPTS,
    buckets=(),
    queues=(),
    d1=(),
    deployed=DEPLOYED_BUCKETS,
    containers=(),
    namespaces=(),
):
    """A read-only fake of every listing `read_inventory` makes; BUCKETS are listed beside DEPLOYED."""
    every_bucket = (*deployed, *buckets)

    def get(path, token, jurisdiction=None):
        assert token == TOKEN
        base = path.split("?")[0]
        if base.endswith("/settings"):
            return {"success": True, "result": {"bindings": []}}
        if base.endswith("/r2/buckets"):
            names = [{"name": b} for b in every_bucket] if jurisdiction is None else []
            return {"success": True, "result": {"buckets": names}, "result_info": {}}
        if base.endswith("/containers/applications"):
            return {"success": True, "result": list(containers), "result_info": {"total_pages": 1}}
        res: list = []
        if base.endswith("/durable_objects/namespaces"):
            res = list(namespaces)
        if base.endswith("/workers/scripts"):
            res = [{"id": s} for s in scripts]
        elif base.endswith("/d1/database"):
            res = [{"name": n, "uuid": "u-" + n} for n in d1]
        elif base.endswith("/queues"):
            res = [{"queue_name": q, "queue_id": "q-" + q} for q in queues]
        return {"success": True, "result": res, "result_info": {"total_pages": 1}}

    return get


@pytest.fixture(autouse=True)
def no_real_store(monkeypatch):
    """No test reaches the real bws store: a hydration a test does not stub refuses, so a real credential never enters the test process or its output."""

    def refuse(profile):
        raise bws_env.RefusalError(["test: the real bws store is never read here (%s)" % profile])

    monkeypatch.setattr(cfl, "hydrate_credentials", refuse)


@pytest.fixture
def tree(tmp_path, monkeypatch) -> pathlib.Path:
    (tmp_path / "workers" / "account").mkdir(parents=True)
    (tmp_path / "workers" / "account" / "wrangler.test.toml").write_text(
        'name = "account-test"\n[[r2_buckets]]\nbinding = "B"\nbucket_name = "configs-test"\n',
        encoding="utf-8",
    )
    (tmp_path / "regions.json").write_text(json.dumps({"regions": [{"id": "eu"}]}), "utf-8")
    doc = inv.empty_doc()
    doc["targets"] = [
        {
            "id": "shared-region:eu",
            "kind": "shared-region",
            "ref": {"region": "eu"},
            "configs": ["workers/account/wrangler.test.toml"],
            "owner": "regions.json",
            "purpose": "the scratch region",
        }
    ]
    reg = inv.inventory_path(tmp_path)
    reg.parent.mkdir(parents=True)
    reg.write_text(inv.dump(doc), encoding="utf-8")
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", TOKEN)
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    monkeypatch.setattr(inv, "CODE_ROOT", tmp_path)
    return tmp_path


def gate(tree, get, *extra):
    return cfl.main(["--check", *extra], get=get, root=tree, now=T0, companies=list)


def seed(tree, *ids_kinds):
    cfl.write_baseline(tree / cfl.BASELINE_REL, cfl.Baseline(dict(ids_kinds), list(cfl.DIRECTIONS)))


def baseline(tree) -> cfl.Baseline:
    found = cfl.read_baseline(tree / cfl.BASELINE_REL)
    assert found is not None
    return found


def held(tree) -> dict[str, str]:
    return baseline(tree).ids


def test_an_unregistered_bucket_is_red(tree, capsys):
    seed(tree)
    assert gate(tree, listing(buckets=["stray-bucket"])) == 1
    out = capsys.readouterr().out
    assert "RED leftover bucket    stray-bucket" in out
    assert "configs-test" not in out.split("RED", 1)[1]
    assert TOKEN not in out


def test_the_same_bucket_registered_is_green(tree, capsys):
    seed(tree)
    inv.register(
        "bucket", "stray-bucket", owner="x.py", purpose="p", ttl_hours=48, cls="test", now=T0
    )
    assert gate(tree, listing(buckets=["stray-bucket"])) == 0
    assert "check:ci-cf-inventory: GREEN" in capsys.readouterr().out


def test_a_registered_row_past_its_ttl_is_red(tree, capsys):
    seed(tree)
    earlier = T0 - datetime.timedelta(hours=30)
    inv.register(
        "queue", "drill-q", owner="x.py", purpose="p", ttl_hours=24, cls="drill", now=earlier
    )
    assert gate(tree, listing(queues=["drill-q"])) == 1
    out = capsys.readouterr().out
    assert "RED past TTL queue     drill-q" in out
    # Review e5d06b96.1: the stamp is the row's own expiry (created_at + ttl), never the run's clock.
    assert "expired 2026-11-28T06:00:00Z" in out
    assert "reap it" in out


def test_an_expired_row_whose_object_is_gone_says_forget(tree, capsys):
    seed(tree)
    earlier = T0 - datetime.timedelta(hours=30)
    inv.register(
        "queue", "drill-q", owner="x.py", purpose="p", ttl_hours=24, cls="drill", now=earlier
    )
    assert gate(tree, listing()) == 1
    assert "cf_inventory forget queue drill-q" in capsys.readouterr().out


def test_an_expired_company_row_never_prints_the_company_name(tree, capsys):
    """Review 79c56ceb.1: the forget hint of an expired row whose object is gone printed row.name raw, so a company-shaped registry name reached the public log."""
    seed(tree)
    earlier = T0 - datetime.timedelta(hours=30)
    inv.register(
        "queue",
        "account-secretco",
        owner="x.py",
        purpose="p",
        ttl_hours=24,
        cls="drill",
        now=earlier,
    )
    assert (
        cfl.main(["--check"], get=listing(), root=tree, now=T0, companies=lambda: ["secretco"]) == 1
    )
    out = capsys.readouterr().out
    assert "secretco" not in out
    # Review 42d98193.1: the masked name would not match the row, so the hint names the row by its id, and that hint runs as printed.
    rid = inv.row_id("queue", "account-secretco")
    hint = "cf_inventory forget queue --id %s" % rid
    assert hint in out
    assert inv.main(hint.split()[1:]) == 0
    assert inv.resources(inv.load()) == []


def test_a_baselined_id_is_green_and_a_new_id_beside_it_is_red(tree, capsys):
    seed(tree, (cfl.leftover_id("bucket", "old-bucket"), "bucket"))
    assert gate(tree, listing(buckets=["old-bucket"])) == 0
    capsys.readouterr()
    assert gate(tree, listing(buckets=["old-bucket", "new-bucket"])) == 1
    out = capsys.readouterr().out
    assert "new-bucket" in out
    assert "old-bucket" not in out


def test_a_held_id_that_is_gone_is_red_until_drained(tree, capsys):
    seed(tree, (cfl.leftover_id("bucket", "old-bucket"), "bucket"))
    assert gate(tree, listing()) == 1
    assert "is gone" in capsys.readouterr().out
    assert gate(tree, listing(), "--write-baseline") == 0
    assert held(tree) == {}
    assert gate(tree, listing()) == 0


def test_a_baseline_write_never_adds_an_id_to_a_held_direction(tree, capsys):
    seed(tree, (cfl.leftover_id("bucket", "old-bucket"), "bucket"))
    assert gate(tree, listing(buckets=["old-bucket", "new-bucket"]), "--write-baseline") == 1
    assert "a held direction only shrinks" in capsys.readouterr().out
    assert set(held(tree)) == {cfl.leftover_id("bucket", "old-bucket")}


def test_a_missing_baseline_is_red_and_seeding_writes_every_current_id(tree, capsys):
    assert gate(tree, listing(buckets=["a-bucket"])) == 1
    assert "no baseline holds the leftover direction" in capsys.readouterr().err
    assert gate(tree, listing(buckets=["a-bucket"]), "--write-baseline") == 0
    assert held(tree) == {cfl.leftover_id("bucket", "a-bucket"): "bucket"}
    assert "a-bucket" not in (tree / cfl.BASELINE_REL).read_text(encoding="utf-8")


def test_a_baseline_without_directions_seeds_the_declared_direction_once(tree, capsys):
    """INV2's seed carried no `directions`: it holds leftovers only. The first write seeds the declared direction (DI4), and after that the direction only shrinks."""
    path = tree / cfl.BASELINE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"ids": []}), encoding="utf-8")
    undeployed = listing(deployed=())
    assert gate(tree, undeployed) == 1
    assert "no baseline holds the declared direction (1 finding(s))" in capsys.readouterr().err
    assert gate(tree, undeployed, "--write-baseline") == 0
    assert baseline(tree).directions == ["leftover", "declared"]
    assert set(held(tree).values()) == {"declared:bucket"}
    assert gate(tree, undeployed) == 0


def test_a_direction_with_no_finding_is_seeded_empty_on_the_first_write(tree, capsys):
    """Review efe4e637.1: a direction with no finding at the first write was never recorded, so a later finding in it was 'no baseline holds' and the next write accepted it."""
    path = tree / cfl.BASELINE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps({"ids": []}), encoding="utf-8")
    assert gate(tree, listing()) == 1
    assert "no baseline holds the declared direction (0 finding(s))" in capsys.readouterr().err
    assert gate(tree, listing(), "--write-baseline") == 0
    assert "direction(s) seeded: declared" in capsys.readouterr().out
    assert baseline(tree).directions == ["leftover", "declared"]
    assert held(tree) == {}
    undeployed = listing(deployed=())
    assert gate(tree, undeployed) == 1
    captured = capsys.readouterr()
    assert "RED declared bucket    configs-test" in captured.out
    assert "no baseline holds" not in captured.err
    assert gate(tree, undeployed, "--write-baseline") == 1
    assert "a held direction only shrinks" in capsys.readouterr().out
    assert held(tree) == {}


def test_each_red_names_its_own_key_and_a_green_run_names_none(tree, capsys):
    """A key per red lets `carried-reds.json` name a known one; the key holds a hash, never the name."""
    seed(tree)
    get = listing(scripts=(*DEPLOYED_SCRIPTS, "drill-worker"))
    assert gate(tree, get) == 1
    said = capsys.readouterr()
    keys = [ln for ln in (said.out + said.err).splitlines() if ln.startswith("::finding::")]
    assert keys == ["::finding::cf:new:%s" % cfl.leftover_id("script", "drill-worker")]
    inv.register(
        "script", "drill-worker", owner="x.py", purpose="p", ttl_hours=48, cls="test", now=T0
    )
    assert gate(tree, get) == 0
    said = capsys.readouterr()
    assert "::finding::" not in said.out + said.err


def test_a_gone_held_id_and_a_row_past_its_ttl_name_their_keys(tree, capsys):
    """Review c63b74c7.1: the `cf:gone:` and `cf:ttl:` keys are what `carried-reds.json` would carry."""

    def keys():
        said = capsys.readouterr()
        return [ln for ln in (said.out + said.err).splitlines() if ln.startswith("::finding::")]

    gone = cfl.leftover_id("bucket", "old-bucket")
    seed(tree, (gone, "bucket"))
    assert gate(tree, listing()) == 1
    assert keys() == ["::finding::cf:gone:%s" % gone]
    seed(tree)
    inv.register(
        "queue",
        "drill-q",
        owner="x.py",
        purpose="p",
        ttl_hours=24,
        cls="drill",
        now=T0 - datetime.timedelta(hours=30),
    )
    assert gate(tree, listing(queues=["drill-q"])) == 1
    assert keys() == ["::finding::cf:ttl:%s" % inv.row_id("queue", "drill-q")]


def test_a_worker_the_registry_carries_owns_its_containers_and_namespaces(tree, capsys):
    """Review 79c56ceb.2: a registered Worker owns its container applications and Durable Object namespaces, as a configured one does."""
    seed(tree)
    get = listing(
        scripts=(*DEPLOYED_SCRIPTS, "drill-worker"),
        namespaces=[
            {
                "id": "ns-room",
                "name": "drill-worker_Room",
                "script": "drill-worker",
                "class": "Room",
            }
        ],
        containers=[
            {
                "name": "drill-worker-room",
                "id": "c-1",
                "durable_objects": {"namespace_id": "ns-room"},
            }
        ],
    )
    assert gate(tree, get) == 1
    out = capsys.readouterr().out
    for kind, name in (
        ("script", "drill-worker"),
        ("container", "drill-worker-room"),
        ("do", "drill-worker_Room"),
    ):
        assert "RED leftover %-9s %s" % (kind, name) in out
    inv.register(
        "script", "drill-worker", owner="x.py", purpose="p", ttl_hours=48, cls="test", now=T0
    )
    assert gate(tree, get) == 0
    assert "check:ci-cf-inventory: GREEN" in capsys.readouterr().out


def test_an_unreadable_baseline_is_unchecked(tree, capsys):
    """Review 79c56ceb.3: a baseline that does not parse is exit 2, never green and never red."""
    path = tree / cfl.BASELINE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    for text in ("{not json", json.dumps({"ids": [{"kind": "bucket"}]})):
        path.write_text(text, encoding="utf-8")
        assert gate(tree, listing()) == 2
        err = capsys.readouterr().err
        assert "UNCHECKED" in err
        assert "cannot be read" in err


def test_the_baseline_option_reads_and_writes_the_named_file(tree, tmp_path, capsys):
    """Review 79c56ceb.3: `--baseline PATH` replaces the tracked baseline for both the read and the drain."""
    other = tmp_path / "other-baseline.json"
    cfl.write_baseline(
        other,
        cfl.Baseline({cfl.leftover_id("bucket", "old-bucket"): "bucket"}, list(cfl.DIRECTIONS)),
    )
    assert not (tree / cfl.BASELINE_REL).exists()
    assert gate(tree, listing(buckets=["old-bucket"]), "--baseline", str(other)) == 0
    assert gate(tree, listing(), "--baseline", str(other), "--write-baseline") == 0
    assert cfl.read_baseline(other) == cfl.Baseline({}, list(cfl.DIRECTIONS))
    assert not (tree / cfl.BASELINE_REL).exists()
    capsys.readouterr()
    assert gate(tree, listing(), "--baseline") == 2
    assert "--baseline needs a path" in capsys.readouterr().err


def test_a_missing_token_is_unchecked_never_green(tree, monkeypatch, capsys):
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    assert gate(tree, listing()) == 2
    assert "UNCHECKED" in capsys.readouterr().err


def test_an_unreadable_listing_is_unchecked(tree, capsys):
    seed(tree)

    def broken(path, *_args, **_kwargs):
        raise cfl.CfError("GET %s: HTTP 500" % path, 500)

    assert gate(tree, broken) == 2
    assert "UNCHECKED" in capsys.readouterr().err


def test_an_empty_listing_cannot_run_and_is_never_green(tree, capsys):
    seed(tree)
    assert gate(tree, listing(scripts=(), deployed=())) == 1
    assert "CANNOT RUN" in capsys.readouterr().err


def test_a_missing_registry_is_unchecked(tree, capsys):
    seed(tree)
    inv.inventory_path(tree).unlink()
    assert gate(tree, listing()) == 2
    assert "cloud-inventory.json does not exist" in capsys.readouterr().err


def test_a_company_shaped_leftover_is_printed_masked(tree, capsys):
    seed(tree)
    assert gate(tree, listing(buckets=["configs-globex"])) == 1
    out = capsys.readouterr().out
    assert "globex" not in out
    assert "configs-<company-1>" in out


def test_the_report_mode_exits_zero_with_findings(tree, capsys):
    assert cfl.main([], get=listing(buckets=["stray-bucket"]), root=tree, companies=list) == 0
    assert "LEFTOVER bucket stray-bucket" in capsys.readouterr().out


def test_write_baseline_outside_check_is_usage(tree):
    assert cfl.main(["--write-baseline"], get=listing(), root=tree, companies=list) == 2


def check_with(tree, hydrate):
    return cfl.main(["--check"], get=listing(), root=tree, now=T0, companies=list, hydrate=hydrate)


def test_a_missing_token_the_store_does_not_supply_is_unchecked_never_green(
    tree, monkeypatch, capsys
):
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    assert check_with(tree, lambda _profile: {}) == 2
    assert "UNCHECKED" in capsys.readouterr().err


def test_a_missing_token_is_hydrated_from_the_inventory_profile_first(tree, monkeypatch):
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    asked = []

    def hydrate(profile):
        asked.append(profile)
        return {"CLOUDFLARE_API_TOKEN": TOKEN, "CLOUDFLARE_ACCOUNT_ID": "other"}

    assert check_with(tree, hydrate) == 0
    assert asked == ["cf-inventory"]
    # The shell wins: the account id already set is never replaced by the store's.
    assert cfl.credentials() == (TOKEN, "acct")


def test_a_store_without_the_inventory_token_falls_back_to_deploy_workers(
    tree, monkeypatch, capsys
):
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    asked = []

    def hydrate(profile):
        asked.append(profile)
        if profile == "cf-inventory":
            raise bws_env.RefusalError(["test: CLOUDFLARE_INVENTORY_TOKEN absent in the store"])
        return {"CLOUDFLARE_API_TOKEN": TOKEN}

    assert check_with(tree, hydrate) == 0
    assert asked == ["cf-inventory", "deploy-workers"]
    assert cfl.credentials() == (TOKEN, "acct")
    assert "trying deploy-workers" in capsys.readouterr().err


def test_a_profile_that_hydrates_without_the_token_falls_through_to_deploy_workers(
    tree, monkeypatch
):
    """Review f7a31299.1: a profile that hydrated but left the token unset ended the loop, so deploy-workers was never tried."""
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    asked = []

    def hydrate(profile):
        asked.append(profile)
        return {} if profile == "cf-inventory" else {"CLOUDFLARE_API_TOKEN": TOKEN}

    assert check_with(tree, hydrate) == 0
    assert asked == ["cf-inventory", "deploy-workers"]
    assert cfl.credentials() == (TOKEN, "acct")


def test_neither_profile_supplying_is_unchecked(tree, monkeypatch, capsys):
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    asked = []

    def hydrate(profile):
        asked.append(profile)
        raise bws_env.RefusalError(list(bws_env.LIST_FAILED))

    assert check_with(tree, hydrate) == 2
    assert asked == list(cfl.CREDENTIAL_PROFILES)
    assert "UNCHECKED" in capsys.readouterr().err


def test_set_credentials_never_ask_the_store(tree):
    seed(tree)

    def hydrate(_profile):
        raise AssertionError("the store was asked with both credentials set")

    assert check_with(tree, hydrate) == 0


@pytest.mark.parametrize("which", ["NO_TOKEN", "NO_BINARY"])
def test_no_store_to_ask_cannot_run_and_is_never_green(tree, monkeypatch, capsys, which):
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    asked = []

    def hydrate(profile):
        asked.append(profile)
        raise bws_env.RefusalError(list(getattr(bws_env, which)))

    assert check_with(tree, hydrate) == cfl.CANNOT_RUN == 77
    # No store means no second profile is worth asking.
    assert asked == ["cf-inventory"]
    assert "CANNOT RUN" in capsys.readouterr().err


def test_a_store_that_refuses_is_unchecked(tree, monkeypatch, capsys):
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_ACCOUNT_ID")

    def hydrate(_profile):
        raise bws_env.RefusalError(list(bws_env.LIST_FAILED))

    assert check_with(tree, hydrate) == 2
    assert "UNCHECKED" in capsys.readouterr().err


def test_a_refusal_after_a_tokenless_hydrate_does_not_claim_no_profile_could_be_hydrated(
    tree, monkeypatch, capsys
):
    """Review 461b5b68.1: the first profile hydrated without the token, the last refused, so the message names that and not 'none of the profiles'."""
    seed(tree)
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")

    def hydrate(profile):
        if profile == cfl.CREDENTIAL_PROFILES[0]:
            return {}
        raise bws_env.RefusalError(list(bws_env.LIST_FAILED))

    assert check_with(tree, hydrate) == 2
    err = capsys.readouterr().err
    assert "none of the" not in err
    assert "hydrated without both names" in err
