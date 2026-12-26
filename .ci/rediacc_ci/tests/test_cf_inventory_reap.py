"""`cf_inventory reap`: the guarded reaper of expired registry rows (agent/plans/PLAN-cloud-inventory.md, INV3).

A fake Cloudflare client holds the account's objects and records every DELETE; the registry and the wrangler config live in a scratch tree, so nothing reaches the network or the tracked registry.
"""

from __future__ import annotations

import datetime
import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.housekeeping import cf_inventory as inv
from rediacc_ci.housekeeping import cf_leftovers as cfl
from rediacc_ci.quality import enterprise_leak as leak

if TYPE_CHECKING:
    import pathlib

T0 = datetime.datetime(2026, 11, 28, 12, 0, tzinfo=datetime.UTC)
OLD = T0 - datetime.timedelta(hours=48)


class FakeClient:
    """The account: Workers, buckets, queues and D1 databases, with the DELETEs that remove them."""

    def __init__(self, scripts=(), buckets=(), queues=(), d1=(), bindings=None, namespaces=()):
        self.scripts = set(scripts)
        self.namespaces = list(namespaces)
        self.buckets = set(buckets)
        self.queues = set(queues)
        self.d1 = set(d1)
        self.bindings = bindings or {}
        self.deletes: list[str] = []

    def get(self, path, jurisdiction=None):
        base = path.split("?")[0]
        if base.endswith("/settings"):
            return {
                "success": True,
                "result": {"bindings": self.bindings.get(base.split("/")[-2], [])},
            }
        if base.endswith("/r2/buckets"):
            names = [{"name": b} for b in sorted(self.buckets)] if jurisdiction is None else []
            return {"success": True, "result": {"buckets": names}, "result_info": {}}
        if "/r2/buckets/" in base and base.endswith("/objects"):
            return {"success": True, "result": []}
        if base.endswith("/containers/applications"):
            return {"success": True, "result": [], "result_info": {"total_pages": 1}}
        res: list = []
        if base.endswith("/workers/scripts"):
            res = [{"id": s} for s in sorted(self.scripts)]
        elif base.endswith("/d1/database"):
            res = [{"name": n, "uuid": "uuid-" + n} for n in sorted(self.d1)]
        elif base.endswith("/queues"):
            res = [{"queue_name": q, "queue_id": "qid-" + q} for q in sorted(self.queues)]
        elif base.endswith("/durable_objects/namespaces"):
            res = [n for n in self.namespaces if n["script"] in self.scripts]
        return {"success": True, "result": res, "result_info": {"total_pages": 1}}

    def delete(self, path, jurisdiction=None):
        del jurisdiction
        self.deletes.append(path)
        tail = path.split("?")[0].rsplit("/", 1)[-1]
        if "/workers/scripts/" in path:
            self.scripts.discard(tail)
        elif "/r2/buckets/" in path:
            self.buckets.discard(tail)
        elif "/queues/" in path:
            self.queues.discard(tail.removeprefix("qid-"))
        elif "/d1/database/" in path:
            self.d1.discard(tail.removeprefix("uuid-"))
        return {"success": True, "result": None}


@pytest.fixture
def tree(tmp_path, monkeypatch) -> pathlib.Path:
    (tmp_path / "workers" / "account").mkdir(parents=True)
    (tmp_path / "workers" / "account" / "wrangler.test.toml").write_text(
        'name = "account-test"\n[[r2_buckets]]\nbinding = "B"\nbucket_name = "configs-test"\n',
        encoding="utf-8",
    )
    (tmp_path / "regions.json").write_text(json.dumps({"regions": [{"id": "eu"}]}), "utf-8")
    reg = inv.inventory_path(tmp_path)
    reg.parent.mkdir(parents=True)
    reg.write_text(inv.dump(inv.empty_doc()), encoding="utf-8")
    monkeypatch.setattr(inv, "CODE_ROOT", tmp_path)
    return tmp_path


MASKER = leak.Masker.for_tree(paths.repo_root())


def register(name, kind="bucket", cls="test", ttl=24, when=OLD):
    inv.register(kind, name, owner="drill.py", purpose="p", ttl_hours=ttl, cls=cls, now=when)


def run(tree, client, *, write, only=()):
    return inv.reap(tree, "acct", client, write=write, masker=MASKER, now=T0, only=only)


def names() -> set[str]:
    return {r.name for r in inv.resources(inv.load())}


def test_an_expired_test_row_is_only_listed_without_write(tree, capsys):
    register("drill-bucket")
    client = FakeClient(scripts=["account-test"], buckets=["drill-bucket"])
    assert run(tree, client, write=False) == 0
    out = capsys.readouterr().out
    assert "REAP    bucket    drill-bucket: would delete" in out
    assert "nothing deleted" in out
    assert client.deletes == []
    assert names() == {"drill-bucket"}


def test_an_expired_test_row_is_deleted_under_write_and_forgotten_once_absent(tree):
    register("drill-bucket")
    register("drill-q", kind="queue")
    client = FakeClient(scripts=["account-test"], buckets=["drill-bucket"], queues=["drill-q"])
    assert run(tree, client, write=True) == 0
    assert "/accounts/acct/queues/qid-drill-q" in client.deletes
    assert "/accounts/acct/r2/buckets/drill-bucket" in client.deletes
    # cf_retire's order: the queue before the bucket.
    assert client.deletes.index("/accounts/acct/queues/qid-drill-q") < client.deletes.index(
        "/accounts/acct/r2/buckets/drill-bucket"
    )
    assert names() == set()


def test_a_delete_that_does_not_read_back_keeps_the_row(tree, capsys):
    register("drill-bucket")

    class Sticky(FakeClient):
        def delete(self, path, jurisdiction=None):
            del jurisdiction
            self.deletes.append(path)
            return {"success": True, "result": None}

    client = Sticky(scripts=["account-test"], buckets=["drill-bucket"])
    assert run(tree, client, write=True) == 1
    assert "still listed after the delete" in capsys.readouterr().out
    assert names() == {"drill-bucket"}


def test_an_expired_row_whose_name_a_wrangler_config_carries_is_refused(tree, capsys):
    register("configs-test")
    client = FakeClient(scripts=["account-test"], buckets=["configs-test"])
    assert run(tree, client, write=True) == 1
    out = capsys.readouterr()
    assert "REFUSED bucket    configs-test: a deploy config carries this name" in out.out
    assert "nothing is deleted" in out.err
    assert client.deletes == []
    assert names() == {"configs-test"}


def test_a_company_shaped_unregistered_name_is_refused_and_masked(tree, capsys):
    register("drill-bucket")
    client = FakeClient(scripts=["account-test"], buckets=["drill-bucket", "configs-globex"])
    assert run(tree, client, write=True, only=["configs-globex"]) == 1
    out = capsys.readouterr().out
    assert "globex" not in out
    assert "REFUSED configs-<company-1>: no expired" in out
    assert client.deletes == []


def test_a_company_shaped_name_on_a_drill_row_is_refused_masked_and_on_a_lab_row_reaped(
    tree, capsys
):
    register("configs-globex", cls="drill")
    client = FakeClient(scripts=["account-test"], buckets=["configs-globex"])
    assert run(tree, client, write=True) == 1
    out = capsys.readouterr().out
    assert "globex" not in out
    assert "company-shaped name on a drill row" in out
    inv.forget("bucket", "configs-globex")
    register("configs-globex", cls="lab")
    assert run(tree, client, write=True) == 0
    assert client.buckets == set()


def test_an_unexpired_row_is_kept(tree, capsys):
    register("fresh-bucket", when=T0 - datetime.timedelta(hours=1))
    client = FakeClient(scripts=["account-test"], buckets=["fresh-bucket"])
    assert run(tree, client, write=True) == 0
    assert "fresh-bucket" not in capsys.readouterr().out
    assert client.deletes == []
    assert names() == {"fresh-bucket"}


def test_an_infra_or_pattern_row_is_never_reaped(tree):
    inv.register(
        "bucket",
        "infra-bucket",
        owner="x.py",
        purpose="p",
        ttl_hours="permanent",
        cls="infra",
        now=OLD,
    )
    inv.register(
        "script", pattern="pr-<n>", owner="cv.py", purpose="p", ttl_hours=1, cls="preview", now=OLD
    )
    client = FakeClient(scripts=["account-test", "pr-3"], buckets=["infra-bucket"])
    assert run(tree, client, write=True) == 0
    assert client.deletes == []


def test_an_absent_object_is_forgotten_without_a_delete(tree, capsys):
    register("gone-bucket")
    client = FakeClient(scripts=["account-test"])
    assert run(tree, client, write=False) == 0
    assert "would forget" in capsys.readouterr().out
    assert names() == {"gone-bucket"}
    assert run(tree, client, write=True) == 0
    assert client.deletes == []
    assert names() == set()


def test_a_bucket_bound_by_a_worker_outside_the_reap_is_refused(tree, capsys):
    register("drill-bucket")
    bindings = {"account-test": [{"type": "r2_bucket", "bucket_name": "drill-bucket"}]}
    client = FakeClient(scripts=["account-test"], buckets=["drill-bucket"], bindings=bindings)
    assert run(tree, client, write=True) == 1
    assert "still bound by r2 binding of account-test" in capsys.readouterr().out
    assert client.deletes == []


def test_a_worker_reaped_with_the_bucket_it_binds_is_not_a_foreign_binder(tree):
    register("drill-worker", kind="script")
    register("drill-bucket")
    bindings = {"drill-worker": [{"type": "r2_bucket", "bucket_name": "drill-bucket"}]}
    client = FakeClient(
        scripts=["account-test", "drill-worker"], buckets=["drill-bucket"], bindings=bindings
    )
    assert run(tree, client, write=True) == 0
    assert client.deletes[0] == "/accounts/acct/workers/scripts/drill-worker?force=true"
    assert names() == set()


def test_a_company_shaped_foreign_binder_is_printed_masked(tree, capsys):
    """Review bec5450f.1: the refusal named the binding Worker unmasked."""
    register("drill-bucket")
    bindings = {"account-globex": [{"type": "r2_bucket", "bucket_name": "drill-bucket"}]}
    client = FakeClient(
        scripts=["account-test", "account-globex"], buckets=["drill-bucket"], bindings=bindings
    )
    assert run(tree, client, write=True) == 1
    out = capsys.readouterr().out
    assert "globex" not in out
    assert "REFUSED bucket    drill-bucket: still bound by r2 binding of account-<company-1>" in out
    assert client.deletes == []


@pytest.mark.parametrize(
    "binding",
    [
        {"type": "durable_object_namespace", "class_name": "Room", "script_name": "drill-worker"},
        {"type": "durable_object_namespace", "class_name": "Room", "namespace_id": "ns-room"},
    ],
    ids=["by-script-name", "by-namespace-id"],
)
def test_a_worker_whose_namespace_another_worker_binds_is_refused(tree, capsys, binding):
    """Review bec5450f.2: the Worker's delete runs with ?force=true, which takes its Durable Object namespaces with it, so a namespace another Worker binds holds the Worker."""
    register("drill-worker", kind="script")
    namespace = {
        "id": "ns-room",
        "name": "drill-worker_Room",
        "script": "drill-worker",
        "class": "Room",
    }
    client = FakeClient(
        scripts=["account-test", "drill-worker", "other-worker"],
        bindings={"other-worker": [dict(binding, name="ROOM")]},
        namespaces=[namespace],
    )
    assert run(tree, client, write=True) == 1
    out = capsys.readouterr().out
    assert (
        "REFUSED script    drill-worker: still bound by durable object binding of other-worker"
        in out
    )
    assert client.deletes == []


def test_a_worker_reaped_with_its_own_namespace_binding_is_not_refused(tree):
    """A Worker binding its own class (no script_name) is no foreign binder: the namespace goes with it."""
    register("drill-worker", kind="script")
    namespace = {
        "id": "ns-room",
        "name": "drill-worker_Room",
        "script": "drill-worker",
        "class": "Room",
    }
    client = FakeClient(
        scripts=["account-test", "drill-worker"],
        bindings={
            "drill-worker": [
                {
                    "type": "durable_object_namespace",
                    "name": "ROOM",
                    "class_name": "Room",
                    "namespace_id": "ns-room",
                }
            ]
        },
        namespaces=[namespace],
    )
    assert run(tree, client, write=True) == 0
    assert client.deletes == ["/accounts/acct/workers/scripts/drill-worker?force=true"]


def test_a_delete_that_raises_is_counted_once_masked_and_keeps_the_row(tree, capsys):
    """Review bec5450f.3: the FAILED branch, and a failed delete is not counted a second time as still listed."""
    register("drill-bucket")

    class Failing(FakeClient):
        def delete(self, path, jurisdiction=None):
            del jurisdiction
            self.deletes.append(path)
            raise cfl.CfError("DELETE %s: HTTP 500 near configs-globex" % path, 500)

    client = Failing(scripts=["account-test"], buckets=["drill-bucket"])
    assert run(tree, client, write=True) == 1
    out = capsys.readouterr().out
    assert "FAILED  bucket drill-bucket: DELETE" in out
    assert "globex" not in out
    assert "PRESENT" not in out
    assert "0 deleted or absent and forgotten, 1 failed" in out
    assert names() == {"drill-bucket"}


@pytest.mark.usefixtures("tree")
def test_the_verb_without_credentials_cannot_start(monkeypatch):
    monkeypatch.delenv("CLOUDFLARE_API_TOKEN", raising=False)
    assert inv.main(["reap"]) == 2


def test_an_expired_lab_database_a_company_config_still_names_is_refused(tree, capsys):
    # The company configs (workers/*/enterprise.<name>.toml) are not wrangler*.toml, so the carrying set alone never saw them.
    (tree / "workers" / "account" / "enterprise.proof-ring-canary.toml").write_text(
        'name = "account-proof-ring-canary"\n'
        '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-proof-ring-canary"\n'
        'database_id = "b5c2ac8d-33ce-477a-a011-cc579fc3c3db"\n',
        encoding="utf-8",
    )
    register("account-proof-ring-canary", kind="d1", cls="lab")
    client = FakeClient(scripts=["account-test"], d1=["account-proof-ring-canary"])
    assert run(tree, client, write=True) == 1
    out = capsys.readouterr()
    assert "a registered company config still names this" in out.out
    assert "nothing is deleted" in out.err
    assert client.deletes == []
    assert names() == {"account-proof-ring-canary"}


def test_a_company_config_naming_only_the_database_id_still_refuses(tree, capsys):
    (tree / "workers" / "account" / "enterprise.proof-x.toml").write_text(
        '[[d1_databases]]\nbinding = "DB"\ndatabase_id = "uuid-account-proof-x"\n',
        encoding="utf-8",
    )
    register("account-proof-x", kind="d1", cls="lab")
    client = FakeClient(scripts=["account-test"], d1=["account-proof-x"])
    assert run(tree, client, write=True) == 1
    assert "a registered company config still names this" in capsys.readouterr().out
    assert client.deletes == []


def test_an_unreadable_company_config_names_itself_and_aborts_the_plan(tree):
    """Review 88d7378c.1: a company config that cannot be parsed raises CfError naming the file, never an empty carrying set."""
    cfl = inv._module("cf_leftovers")
    bad = tree / "workers" / "account" / "enterprise.broken.toml"
    bad.write_text("name = = nope\n", encoding="utf-8")
    with pytest.raises(cfl.CfError, match=r"enterprise\.broken\.toml cannot be read"):
        inv.company_config_strings(tree)
    bad.write_text('name = "account-ok"\n', encoding="utf-8")
    assert "account-ok" in inv.company_config_strings(tree)


def test_a_template_company_config_is_not_a_carrying_registration(tree):
    """Review 88d7378c.2: `enterprise.template.toml` is skipped (even malformed, it is not read), a registered file beside it is read."""
    (tree / "workers" / "account" / "enterprise.template.toml").write_text(
        'name = "account-from-template"\nnot valid = = toml\n', encoding="utf-8"
    )
    (tree / "workers" / "account" / "enterprise.acme.toml").write_text(
        'name = "account-acme"\n', encoding="utf-8"
    )
    strings = inv.company_config_strings(tree)
    assert "account-acme" in strings
    assert "account-from-template" not in strings
