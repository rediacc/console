"""cf_leftovers reconciles the deploy inventory and the live account in both directions (agent/plans/PLAN-cloud-inventory.md, DI4).

Live to inventory: an object no resolved target and no registry row carries is a leftover. Inventory to live: an object a resolved target owns that the account lacks is `declared, not deployed`. Company objects are masked both ways. Fixture listings only; nothing reaches the network.
"""

from __future__ import annotations

import datetime
import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.housekeeping import cf_inventory as inv
from rediacc_ci.housekeeping import cf_leftovers as cfl

if TYPE_CHECKING:
    import pathlib

T0 = datetime.datetime(2026, 11, 28, 12, 0, tzinfo=datetime.UTC)
TOKEN = "tok-SECRET-7"
COMPANY = {"id": "c0a1b2c3d4e5f6", "name": "globex", "state": "active"}
CONFIG = (
    'name = "account-test"\n'
    '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "test-account-db"\n'
    '[[r2_buckets]]\nbinding = "B"\nbucket_name = "configs-test"\n'
)


def listing(
    scripts=("account-test",), d1=("test-account-db",), buckets=("configs-test",), queues=()
):
    def get(path, token, jurisdiction=None):
        assert token == TOKEN
        base = path.split("?")[0]
        if base.endswith("/settings"):
            return {"success": True, "result": {"bindings": []}}
        if base.endswith("/r2/buckets"):
            names = [{"name": b} for b in buckets] if jurisdiction is None else []
            return {"success": True, "result": {"buckets": names}, "result_info": {}}
        if base.endswith("/containers/applications"):
            return {"success": True, "result": [], "result_info": {"total_pages": 1}}
        res: list = []
        if base.endswith("/workers/scripts"):
            res = [{"id": s} for s in scripts]
        elif base.endswith("/d1/database"):
            res = [{"name": n, "uuid": "u-" + n} for n in d1]
        elif base.endswith("/queues"):
            res = [{"queue_name": q, "queue_id": "q-" + q} for q in queues]
        return {"success": True, "result": res, "result_info": {"total_pages": 1}}

    return get


@pytest.fixture
def tree(tmp_path, monkeypatch) -> pathlib.Path:
    (tmp_path / "workers" / "account").mkdir(parents=True)
    (tmp_path / "workers" / "account" / "wrangler.test.toml").write_text(CONFIG, encoding="utf-8")
    (tmp_path / "regions.json").write_text(json.dumps({"regions": [{"id": "eu"}]}), "utf-8")
    (tmp_path / ".ci" / "rediacc_ci" / "enterprise").mkdir(parents=True)
    (tmp_path / ".ci" / "rediacc_ci" / "enterprise" / "onboarding.py").write_text("", "utf-8")
    doc = inv.empty_doc()
    doc["targets"] = [
        {
            "id": "shared-region:eu",
            "kind": "shared-region",
            "ref": {"region": "eu"},
            "configs": ["workers/account/wrangler.test.toml"],
            "owner": "regions.json",
            "purpose": "the scratch region",
        },
        {
            "id": "enterprise-company:control-d1",
            "kind": "enterprise-company",
            "ref": {"family": "control-d1"},
            "owner": ".ci/rediacc_ci/enterprise/onboarding.py",
            "purpose": "the company family",
        },
    ]
    reg = inv.inventory_path(tmp_path)
    reg.parent.mkdir(parents=True)
    reg.write_text(inv.dump(doc), encoding="utf-8")
    cfl.write_baseline(tmp_path / cfl.BASELINE_REL, cfl.Baseline({}, list(cfl.DIRECTIONS)))
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", TOKEN)
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    monkeypatch.setattr(inv, "CODE_ROOT", tmp_path)
    return tmp_path


def gate(tree, get, companies=list):
    return cfl.main(["--check"], get=get, root=tree, now=T0, companies=companies)


def company_objects(name: str) -> dict[str, list[str]]:
    out: dict[str, list[str]] = {"script": [], "d1": [], "bucket": [], "queue": []}
    for kind, fmt in inv.COMPANY_RESOURCES:
        out[kind].append(fmt % name)
    return out


def test_everything_declared_and_deployed_is_green(tree, capsys):
    assert gate(tree, listing()) == 0
    assert "0 leftover(s), 0 declared not deployed" in capsys.readouterr().out


def test_a_live_worker_no_row_carries_is_red(tree, capsys):
    assert gate(tree, listing(scripts=("account-test", "stray-worker"))) == 1
    assert "RED leftover script    stray-worker" in capsys.readouterr().out


def test_the_carrying_set_is_the_inventory_not_the_config_glob(tree, capsys):
    """A wrangler config no target row names carries nothing any more: its Worker is a leftover."""
    (tree / "workers" / "www").mkdir()
    (tree / "workers" / "www" / "wrangler.toml").write_text('name = "www-orphan"\n', "utf-8")
    assert gate(tree, listing(scripts=("account-test", "www-orphan"))) == 1
    assert "RED leftover script    www-orphan" in capsys.readouterr().out


def test_a_row_whose_d1_the_listing_lacks_is_red_declared_not_deployed(tree, capsys):
    assert gate(tree, listing(d1=())) == 1
    out = capsys.readouterr().out
    assert "RED declared d1        test-account-db" in out
    assert "declared by shared-region:eu, not deployed" in out


def test_a_company_worker_present_but_in_no_control_database_is_a_masked_leftover(tree, capsys):
    assert gate(tree, listing(scripts=("account-test", "account-globex"))) == 1
    out = capsys.readouterr().out
    assert "globex" not in out
    assert "RED leftover script    account-<company-1>" in out


def test_a_company_whose_objects_all_exist_is_carried(tree, capsys):
    objs = company_objects("globex")
    get = listing(
        scripts=("account-test", *objs["script"]),
        d1=("test-account-db", *objs["d1"]),
        buckets=("configs-test", *objs["bucket"]),
        queues=tuple(objs["queue"]),
    )
    assert gate(tree, get, companies=lambda: [COMPANY]) == 0
    out = capsys.readouterr().out
    assert "1 company" in out
    assert "globex" not in out


def test_a_company_worker_absent_is_declared_not_deployed_and_masked(tree, capsys):
    objs = company_objects("globex")
    get = listing(
        scripts=("account-test", "proxy-globex"),
        d1=("test-account-db", *objs["d1"]),
        buckets=("configs-test", *objs["bucket"]),
        queues=tuple(objs["queue"]),
    )
    assert gate(tree, get, companies=lambda: [COMPANY]) == 1
    out = capsys.readouterr().out
    assert "globex" not in out
    key = inv.company_id_key(COMPANY["id"])
    assert "RED declared script    account-<company:%s>" % key in out
    assert "declared by enterprise-company:%s, not deployed" % key in out
    # Review efe4e637.2: the printed id is the hash of the alias, never of the label.
    alias_id = cfl.leftover_id("declared:script", "account-<company:%s>" % key)
    label_id = cfl.leftover_id("declared:script", "account-globex")
    assert "(id %s)" % alias_id in out
    assert label_id not in out


@pytest.mark.usefixtures("tree")
def test_a_removed_company_is_not_carried(capsys, monkeypatch):
    removed = dict(COMPANY, state="removed")
    monkeypatch.setattr(cfl, "importlib", _FakeImportlib([removed]))
    assert cfl.live_companies() == []
    capsys.readouterr()


def test_an_unreadable_company_listing_is_unchecked(tree, capsys):
    def broken() -> list[dict]:
        raise cfl.CfError("the company listing cannot be read: eu unreachable")

    assert gate(tree, listing(), companies=broken) == 2
    assert "UNCHECKED" in capsys.readouterr().err


def test_an_empty_listing_exits_one_never_green(tree, capsys):
    assert gate(tree, listing(scripts=(), d1=(), buckets=())) == 1
    assert "CANNOT RUN" in capsys.readouterr().err


class _FakeImportlib:
    """Stands in for importlib inside cf_leftovers: the registry answers ROWS for every control database."""

    def __init__(self, rows):
        self.rows = rows

    def import_module(self, name):
        rows = self.rows

        class _Registry:
            def __init__(self, _query, bench=False):
                self.bench = bench

            def companies(self):
                return list(rows) if not self.bench else []

        class Mod:
            RegistryUnreachableError = RuntimeError
            Registry = _Registry

            @staticmethod
            def transport():
                return None

        del name
        return Mod()


def read_only(tree, get, companies=list):
    return cfl.main(["--check", "--read-only"], get=get, root=tree, now=T0, companies=companies)


def test_read_only_run_is_green_on_a_carried_tree(tree, capsys):
    assert read_only(tree, listing()) == 0
    assert "0 leftover(s), 0 declared not deployed" in capsys.readouterr().out


def test_read_only_run_never_prints_a_planted_company_name(tree, capsys):
    """Control: a planted company with live and missing objects is judged, and its name reaches neither stream."""
    objs = company_objects("globex")
    get = listing(
        scripts=("account-test", "proxy-globex", "account-initech"),
        d1=("test-account-db", *objs["d1"]),
        buckets=("configs-test", *objs["bucket"]),
        queues=tuple(objs["queue"]),
    )
    assert read_only(tree, get, companies=lambda: [COMPANY]) == 1
    seen = capsys.readouterr()
    assert "RED" in seen.out
    for stream in (seen.out, seen.err):
        assert "globex" not in stream
        assert "initech" not in stream


def test_read_only_refuses_to_combine_with_a_write_or_unmasking(tree, capsys):
    for flag in ("--write-baseline", "--unmasked"):
        assert cfl.main(["--check", "--read-only", flag], get=listing(), root=tree, now=T0) == 2
        assert "refuses" in capsys.readouterr().err
    assert cfl.main(["--read-only"], get=listing(), root=tree, now=T0) == 2


def test_read_only_run_refuses_every_non_get_request_and_restores_afterwards(tree, monkeypatch):
    opened = []
    monkeypatch.setattr(cfl.https, "urlopen", lambda *a, **_k: opened.append(a))

    def probe(method):
        with pytest.raises(cfl.CfError, match="read-only"):
            cfl._request_once(method, "/accounts/acct/workers/scripts/x", TOKEN)

    def seen_get(path, token, jurisdiction=None):
        probe("DELETE")
        probe("PUT")
        probe("POST")
        return listing()(path, token, jurisdiction)

    cfl.main(["--check", "--read-only"], get=seen_get, root=tree, now=T0, companies=list)
    assert opened == []
    assert cfl._RUN["read_only"] is False


def test_read_only_run_hydrates_only_the_read_only_profile(tree, monkeypatch):
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN")
    asked = []

    def hydrate(profile):
        asked.append(profile)
        raise cfl.importlib.import_module("rediacc_ci.core.bws_env").RefusalError(["no"])

    assert (
        cfl.main(["--check", "--read-only"], get=listing(), root=tree, now=T0, hydrate=hydrate) == 2
    )
    assert asked == ["cf-inventory"]
