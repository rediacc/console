"""enterprise.lifecycle_adapters: the production Exporter and Teardown, driven over recording fakes of wrangler, the R2 S3 endpoint, the Cloudflare API and OpenBao.

Nothing here reaches Cloudflare, AWS or OpenBao. The fakes keep the state a real account would (Workers, D1 databases, buckets, tokens, store paths), so a rerun after a failure is checked against what the first run already removed.
"""

from __future__ import annotations

import json
import pathlib
import sqlite3
import stat
import subprocess
import urllib.parse
from typing import Any

import pytest

from rediacc_ci.core import wrangler
from rediacc_ci.enterprise import lifecycle, registry, secrets
from rediacc_ci.enterprise import lifecycle_adapters as la
from rediacc_ci.ops import cf_auth, enterprise_lookup
from rediacc_ci.well_known import PRODUCT_DOMAIN

NOW = "2026-11-09T10:00:00Z"
ZONE = "z" * 32
ACME = "c0123456789abcdef"
ACCOUNT = "a" * 32
SECRET_VALUE = "s3cr3t-value-never-shown"
PEPPER = "pepper-never-shown"
PROJECT = "enterprise"
DOMAIN = "acme-corp.example"


def _company(unlisted: bool = False) -> lifecycle.Target:
    return lifecycle.Target(id=ACME, name="acme", region="eu", state="active", unlisted=unlisted)


# --- fakes -----------------------------------------------------------------------------


class FakeS3:
    """The R2 S3 endpoint: ListObjectsV2 pages of `page` keys, GET and DELETE per object. A missing bucket answers 404."""

    def __init__(self, buckets: dict[str, dict[str, bytes]], page: int = 1000) -> None:
        self.buckets = buckets
        self.page = page
        self.calls: list[tuple[str, str]] = []
        self.fail: set[tuple[str, str]] = set()

    def __call__(self, method: str, path: str) -> tuple[int, bytes]:
        self.calls.append((method, path))
        bucket, _, rest = path.partition("/")
        bucket, _, query = bucket.partition("?")
        if (method, bucket) in self.fail:
            return 500, b"<Error>internal</Error>"
        if bucket not in self.buckets:
            return 404, b"<Error><Code>NoSuchBucket</Code></Error>"
        objects = self.buckets[bucket]
        if method == "GET" and not rest:
            args = urllib.parse.parse_qs(query)
            keys = sorted(objects)
            start = int(args["continuation-token"][0]) if "continuation-token" in args else 0
            chunk = keys[start : start + self.page]
            more = start + self.page < len(keys)
            body = "<ListBucketResult>%s<IsTruncated>%s</IsTruncated>%s</ListBucketResult>" % (
                "".join("<Contents><Key>%s</Key></Contents>" % _xml(k) for k in chunk),
                "true" if more else "false",
                "<NextContinuationToken>%d</NextContinuationToken>" % (start + self.page)
                if more
                else "",
            )
            return 200, body.encode()
        key = urllib.parse.unquote(rest)
        if method == "GET":
            return (200, objects[key]) if key in objects else (404, b"")
        if method == "DELETE":
            objects.pop(key, None)
            return 204, b""
        raise AssertionError("unexpected S3 call %s %s" % (method, path))


def _xml(text: str) -> str:
    return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class FakeCloudflare:
    """The Cloudflare API: Workers, D1 databases, R2 buckets and user tokens."""

    def __init__(self, s3: FakeS3) -> None:
        self.s3 = s3
        self.workers = {"proxy-acme", "account-acme", "account-eu"}
        # The product zone's Worker Routes: two of the company's, one of another Worker's, one scriptless.
        self.zones = [{"id": ZONE, "name": PRODUCT_DOMAIN}]
        self.routes = [
            {"id": "r-acct", "pattern": "acme.%s/*" % PRODUCT_DOMAIN, "script": "account-acme"},
            {
                "id": "r-proxy",
                "pattern": "acme-proxy.%s/*" % PRODUCT_DOMAIN,
                "script": "proxy-acme",
            },
            {"id": "r-eu", "pattern": "eu.%s/*" % PRODUCT_DOMAIN, "script": "account-eu"},
            {"id": "r-none", "pattern": "x.%s/*" % PRODUCT_DOMAIN},
        ]
        self.d1 = {"account-acme": "1111-uuid", "account-eu": "2222-uuid"}
        # Container applications: the company's executor application, and another company's.
        self.apps = {
            "app-acme": "proxy-acme-orgexecutor",
            "app-acme-two": "proxy-acme-two-orgexecutor",
            "app-eu": "proxy-eu-orgexecutor",
        }
        # The company's backup queue (consumed by its account Worker), its dead-letter queue, and another company's queue.
        self.queues: dict[str, dict[str, str | None]] = {
            "q-main": {"name": "backup-replicate-acme", "consumer": "account-acme"},
            "q-dlq": {"name": "backup-replicate-acme-dlq", "consumer": None},
            "q-forensics": {"name": "forensics-compact-acme", "consumer": "account-acme"},
            "q-forensics-eu": {"name": "forensics-compact-eu", "consumer": "account-eu"},
            "q-eu": {"name": "backup-replicate-eu", "consumer": "account-eu"},
        }
        self.tokens = [
            {"id": "t-own", "name": "enterprise-%s-backups" % ACME},
            {"id": "t-own-cfg", "name": "enterprise-%s-configs" % ACME},
            {"id": "t-own-audit", "name": "enterprise-%s-audit" % ACME},
            {"id": "t-own-forensics", "name": "enterprise-%s-forensics" % ACME},
            {"id": "t-other", "name": "enterprise-c1123456789abcdef-backups"},
            {"id": "t-other-cfg", "name": "enterprise-c1123456789abcdef-configs"},
            {"id": "t-other-audit", "name": "enterprise-c1123456789abcdef-audit"},
            {"id": "t-other-forensics", "name": "enterprise-c1123456789abcdef-forensics"},
            {"id": "t-mgmt", "name": "auto-rotation-management"},
        ]
        self.calls: list[tuple] = []
        self.fail: set[tuple[str, str]] = set()
        self.token_page = 2
        self.d1_page = 100
        self.apps_page = 100
        self.omit_info = False
        self.ignore_page = False

    def __call__(self, method, path, _body=None, headers=()):
        self.calls.append((method, path, tuple(headers)))
        for m, fragment in self.fail:
            if m == method and fragment in path:
                return {"success": False, "errors": [{"code": 7003, "message": "boom acme"}]}
        base = "/accounts/%s" % ACCOUNT
        if method == "GET" and path == "/zones?name=%s" % PRODUCT_DOMAIN:
            return {"success": True, "result": self.zones}
        routes = "/zones/%s/workers/routes" % ZONE
        if method == "GET" and path == routes:
            return {"success": True, "result": list(self.routes)}
        if method == "DELETE" and path.startswith(routes + "/"):
            rid = path.rsplit("/", 1)[1]
            self.routes = [r for r in self.routes if r["id"] != rid]
            return {"success": True, "result": {"id": rid}}
        if method == "GET" and path == base + "/workers/scripts":
            return {"success": True, "result": [{"id": w} for w in sorted(self.workers)]}
        if method == "DELETE" and path.startswith(base + "/workers/scripts/"):
            name = path.rsplit("/", 1)[1].split("?")[0]
            assert path.endswith("?force=true")
            if any(q["consumer"] == name for q in self.queues.values()):
                return {
                    "success": False,
                    "errors": [{"code": 10064, "message": "worker is a queue consumer"}],
                }
            self.workers.discard(name)
            return {"success": True, "result": None}
        if method == "GET" and path.startswith(base + "/containers/applications?"):
            args = urllib.parse.parse_qs(path.split("?", 1)[1])
            page = int(args.get("page", ["1"])[0])
            rows = [{"id": i, "name": n} for i, n in self.apps.items()]
            per = self.apps_page
            pages = max(1, -(-len(rows) // per))
            return {
                "success": True,
                "result": rows[(page - 1) * per : page * per],
                "result_info": {"total_pages": pages},
            }
        if method == "DELETE" and path.startswith(base + "/containers/applications/"):
            self.apps.pop(path.rsplit("/", 1)[1], None)
            return {"success": True, "result": None}
        if method == "GET" and path.startswith(base + "/queues?"):
            qrows = [
                {
                    "queue_id": qid,
                    "queue_name": q["name"],
                    "consumers": [{"script": q["consumer"], "consumer_id": "c-" + qid}]
                    if q["consumer"]
                    else [],
                }
                for qid, q in self.queues.items()
            ]
            return {"success": True, "result": qrows}
        if method == "DELETE" and "/queues/" in path:
            parts = path.split("/queues/", 1)[1].split("/")
            qid = parts[0]
            if len(parts) == 3:
                self.queues[qid]["consumer"] = None
            else:
                assert self.queues[qid]["consumer"] is None, "a consumed queue is not deleted"
                del self.queues[qid]
            return {"success": True, "result": None}
        if method == "GET" and path.startswith(base + "/d1/database?"):
            args = urllib.parse.parse_qs(path.split("?", 1)[1])
            wanted = args["name"][0]
            page = int(args.get("page", ["1"])[0])
            # Cloudflare's name filter is a substring match, so the adapter must check equality.
            rows = [{"uuid": u, "name": n} for n, u in self.d1.items() if wanted in n]
            per = self.d1_page
            pages = max(1, -(-len(rows) // per))
            result = rows[(page - 1) * per : page * per]
            if self.omit_info:
                return {"success": True, "result": result}
            return {"success": True, "result": result, "result_info": {"total_pages": pages}}
        if method == "DELETE" and path.startswith(base + "/d1/database/"):
            uuid = path.rsplit("/", 1)[1]
            self.d1 = {n: u for n, u in self.d1.items() if u != uuid}
            return {"success": True, "result": None}
        if method == "DELETE" and path.startswith(base + "/r2/buckets/"):
            bucket = path.rsplit("/", 1)[1]
            assert not self.s3.buckets.get(bucket), "a bucket is deleted only once empty"
            self.s3.buckets.pop(bucket, None)
            return {"success": True, "result": None}
        if method == "GET" and path.startswith("/user/tokens?"):
            args = urllib.parse.parse_qs(path.split("?", 1)[1])
            page = 1 if self.ignore_page else int(args["page"][0])
            per = self.token_page
            rows = self.tokens[(page - 1) * per : page * per]
            pages = max(1, -(-len(self.tokens) // per))
            if self.omit_info:
                return {"success": True, "result": rows}
            return {"success": True, "result": rows, "result_info": {"total_pages": pages}}
        if method == "DELETE" and path.startswith("/user/tokens/"):
            tid = path.rsplit("/", 1)[1]
            self.tokens = [t for t in self.tokens if t["id"] != tid]
            return {"success": True, "result": {"id": tid}}
        raise AssertionError("unexpected Cloudflare call %s %s" % (method, path))


FOREIGN = "enterprise/cfedcba9876543210/ACCOUNT_JWT_SECRET"


class FakeBao:
    """The OpenBao KV space: path -> value. A path of another company is never touched."""

    def __init__(self) -> None:
        names = sorted(
            secrets.store_name(ACME, k)
            for k in {*secrets.GENERATED, *secrets.OWNED, *secrets.PAIRS}
        )
        self.paths = [secrets.bao_path_of(PROJECT, n) for n in names]
        self.rows = dict.fromkeys(self.paths, SECRET_VALUE)
        self.rows[FOREIGN] = SECRET_VALUE
        self.deleted: list[str] = []
        self.rc = 0

    def exists(self, path: str) -> bool:
        return path in self.rows

    def delete(self, path: str) -> int:
        if self.rc:
            return self.rc
        self.deleted.append(path)
        self.rows.pop(path, None)
        return 0


class FakeWrangler:
    def __init__(self, dump: str = "CREATE TABLE t (x);\n", rc: int = 0, write: bool = True):
        self.dump = dump
        self.rc = rc
        self.write = write
        self.argvs: list[list[str]] = []

    def __call__(self, argv: list[str]) -> int:
        self.argvs.append(list(argv))
        out = next(a.split("=", 1)[1] for a in argv if a.startswith("--output="))
        if self.write:
            pathlib.Path(out).write_text(self.dump)
        return self.rc


class AccountScoped:
    """The account-level credential (CLOUDFLARE_API_TOKEN): Cloudflare answers a `/user/tokens` call with error 9109."""

    def __init__(self, inner: FakeCloudflare) -> None:
        self.inner = inner

    def __call__(self, method, path, body=None, extra_headers=()):
        if path.startswith("/user/tokens"):
            raise lifecycle.LifecycleError(
                "the token listing refused (error codes 9109: Valid user-level authentication not found)"
            )
        return self.inner(method, path, body, extra_headers)


class Rig:
    def __init__(self, monkeypatch, *, domains=(DOMAIN,)) -> None:
        monkeypatch.setenv(enterprise_lookup.PEPPER_ENV, PEPPER)
        self.s3 = FakeS3(
            {
                "configs-acme": {"a/one": b"1", "two & three": b"22"},
                "backups-acme": {"snap": b"333"},
                "audit-acme": {"e1": b"4444"},
                "audit-globex": {"keep": b"y"},
                "configs-globex": {"keep": b"x"},
            }
        )
        self.cf = FakeCloudflare(self.s3)
        self.bao = FakeBao()
        self.iam = FakeIam({OWN_MAIL_USER: ["AKIA1"]})
        self.kv: list[tuple[list[str], dict]] = []
        self.kv_rc = 0
        self.domains = list(domains)
        self.teardown = la.CloudflareTeardown(
            account_id=ACCOUNT,
            http=AccountScoped(self.cf),
            token_http=self.cf,
            aws=self.iam,
            s3=self.s3,
            secrets=la.BaoDeleter(PROJECT, exists=self.bao.exists, delete=self.bao.delete),
            lookup_domains=lambda _company: self.domains,
            lookup_run=self.kv_run,
            r2_jurisdiction="eu",
        )

    def kv_run(self, argv: list[str], env: dict) -> int:
        self.kv.append((list(argv), env))
        return self.kv_rc


# --- Exporter --------------------------------------------------------------------------


def test_dump_d1_runs_wrangler_export_through_the_pinned_argv_and_returns_the_file():
    fake = FakeWrangler(dump="INSERT INTO t VALUES (1);\n")
    exporter = la.CloudflareExporter(wrangler=fake, s3=FakeS3({}))
    assert exporter.dump_d1(_company()) == "INSERT INTO t VALUES (1);\n"
    (argv,) = fake.argvs
    assert argv[: len(wrangler.ARGV)] == wrangler.ARGV
    assert argv[len(wrangler.ARGV) : len(wrangler.ARGV) + 4] == [
        "d1",
        "export",
        "account-acme",
        "--remote",
    ]
    out = pathlib.Path(argv[-1].split("=", 1)[1])
    assert not out.exists(), "the temporary dump is removed once read"


def test_dump_d1_failure_names_the_company_id_and_withholds_wrangler_output():
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(rc=3), s3=FakeS3({}))
    with pytest.raises(lifecycle.LifecycleError) as caught:
        exporter.dump_d1(_company())
    assert ACME in str(caught.value)
    assert "exited 3" in str(caught.value)
    assert "acme " not in str(caught.value) + " "


def test_dump_d1_refuses_a_success_that_wrote_no_file():
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(write=False), s3=FakeS3({}))
    with pytest.raises(lifecycle.LifecycleError, match="wrote no dump"):
        exporter.dump_d1(_company())


def test_bucket_keys_follows_continuation_tokens_and_unescapes_keys():
    s3 = FakeS3({"configs-acme": {"k%02d" % i: b"" for i in range(5)} | {"a&b": b""}}, page=2)
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=s3)
    assert exporter.bucket_keys(_company(), "configs-acme") == sorted(
        ["a&b", *("k%02d" % i for i in range(5))]
    )
    assert len([c for c in s3.calls if c[0] == "GET"]) == 3


@pytest.mark.parametrize("status_bucket", ["nosuchbucket", "broken"])
def test_bucket_keys_refuses_a_missing_or_failing_bucket_naming_it(status_bucket):
    s3 = FakeS3({"broken": {}})
    s3.fail.add(("GET", "broken"))
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=s3)
    with pytest.raises(lifecycle.LifecycleError) as caught:
        exporter.bucket_keys(_company(), status_bucket)
    assert "company bucket %s " % status_bucket in str(caught.value)
    assert "HTTP" in str(caught.value)


def test_list_keys_names_the_bucket_in_a_non_200_and_in_a_malformed_answer():
    failing = FakeS3({"configs-acme": {}})
    failing.fail.add(("GET", "configs-acme"))
    with pytest.raises(lifecycle.LifecycleError, match="company bucket configs-acme answered HTTP"):
        la.list_keys(failing, "configs-acme")
    with pytest.raises(lifecycle.LifecycleError, match="company bucket backups-acme answered no"):
        la.list_keys(lambda _m, _p: (200, b"junk"), "backups-acme")


def test_both_company_buckets_are_read_with_the_company_key_and_not_the_shared_pair():
    shared = FakeS3({"configs-acme": {"c": b"1"}, "backups-acme": {"snap": b"3"}})
    backups = FakeS3({"backups-acme": {"snap": b"3"}})
    configs = FakeS3({"configs-acme": {"c": b"1"}})
    asked: list[tuple[str, str]] = []

    def company_s3(target, bucket):
        asked.append((target.id, bucket))
        return backups if bucket.startswith("backups") else configs

    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=shared, company_s3=company_s3)
    assert exporter.bucket_keys(_company(), "backups-acme") == ["snap"]
    assert exporter.get_object(_company(), "backups-acme", "snap") == b"3"
    assert exporter.bucket_keys(_company(), "configs-acme") == ["c"]
    assert exporter.get_object(_company(), "configs-acme", "c") == b"1"
    assert asked == [(ACME, "backups-acme")] * 2 + [(ACME, "configs-acme")] * 2
    assert shared.calls == []
    assert len(backups.calls) == 2
    assert len(configs.calls) == 2
    # control: a bucket that is not one of the company's two stays on the shared pair
    other = FakeS3({"releases": {"r": b"x"}})
    other_exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=other, company_s3=company_s3)
    assert other_exporter.bucket_keys(_company(), "releases") == ["r"]
    assert len(asked) == 4


def test_configs_bucket_listing_with_the_shared_pair_alone_answers_403_naming_it():
    """The defect: without a company key the shared pair (releases and configs-bench only) is refused for configs-<name>."""
    shared = FakeS3({"configs-acme": {"c": b"1"}})
    shared.fail.add(("GET", "configs-acme"))
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=shared)
    with pytest.raises(lifecycle.LifecycleError, match="configs-acme answered HTTP"):
        exporter.bucket_keys(_company(), "configs-acme")


def test_backups_bucket_listing_with_the_shared_pair_alone_answers_403():
    """The defect: without a company key the shared pair (releases and configs-bench only) is refused."""
    shared = FakeS3({"backups-acme": {"snap": b"3"}})
    shared.fail.add(("GET", "backups-acme"))
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=shared)
    with pytest.raises(lifecycle.LifecycleError, match="HTTP"):
        exporter.bucket_keys(_company(), "backups-acme")


@pytest.mark.parametrize("bucket", ["backups-acme", "configs-acme"])
def test_delete_bucket_empties_the_company_bucket_with_the_company_key(monkeypatch, bucket):
    rig = Rig(monkeypatch)
    own = FakeS3(rig.s3.buckets)
    objects = len(rig.s3.buckets[bucket])
    teardown = la.CloudflareTeardown(
        account_id=ACCOUNT,
        http=rig.cf,
        s3=rig.s3,
        company_s3=lambda _company, _bucket: own,
        secrets=la.BaoDeleter(PROJECT, exists=rig.bao.exists, delete=rig.bao.delete),
        lookup_domains=lambda _company: rig.domains,
        lookup_run=rig.kv_run,
        r2_jurisdiction="eu",
    )
    teardown.delete_bucket(_company(), bucket)
    assert [m for m, _p in own.calls if m == "DELETE"] == ["DELETE"] * objects
    assert objects >= 1
    assert bucket not in rig.s3.buckets
    assert not any(p.startswith(bucket) for _m, p in rig.s3.calls)


def test_get_object_quotes_the_key_and_returns_bytes():
    s3 = FakeS3({"configs-acme": {"dir/a b&c": b"\x00\x01"}})
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=s3)
    assert exporter.get_object(_company(), "configs-acme", "dir/a b&c") == b"\x00\x01"
    assert s3.calls[-1] == ("GET", "configs-acme/dir/a%20b%26c")
    with pytest.raises(lifecycle.LifecycleError, match="HTTP 404"):
        exporter.get_object(_company(), "configs-acme", "gone")


def _control_world(tmp_path, exporter, teardown, store, unlisted=False):
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.executescript(registry.migration_sql())
    conn.execute(
        "INSERT INTO companies (id, name, region, state, unlisted, created_at, updated_at) VALUES (?,?,?,?,?,?,?)",
        (ACME, "acme", "eu", "active", 1 if unlisted else 0, NOW, NOW),
    )
    conn.execute(
        "INSERT INTO scope (company_id, subscription_id, renewal_host, max_machines, max_storage_gb, max_expiry_days) "
        "VALUES (?,?,?,?,?,?)",
        (ACME, "sub", "acme.example", 10, 100, 30),
    )
    conn.commit()
    empty: dict[str, Any] = {}

    def query(database, sql, params):
        target = conn if database == "control-eu" else empty.setdefault(database, _empty_db())
        cur = target.execute(sql, params)
        rows = [dict(r) for r in cur.fetchall()] if cur.description else []
        target.commit()
        return rows

    ctx = lifecycle.Context(
        registry=registry.Registry(query),
        query=query,
        exporter=exporter,
        teardown=teardown,
        store=store,
        export_root=tmp_path / "exports",
        now=lambda: NOW,
    )
    return ctx, conn


def _empty_db():
    conn = sqlite3.connect(":memory:", check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.executescript(registry.migration_sql())
    return conn


class MemoryStore:
    def __init__(self) -> None:
        self.values = {
            secrets.store_name(ACME, "ACCOUNT_CONFIG_SERVER_KEY"): SECRET_VALUE,
            secrets.store_name(ACME, "ACCOUNT_BACKUP_STORE_KEK"): "kek",
        }

    def read(self, names):
        return {n: self.values[n] for n in names if n in self.values}

    def create(self, _name, _value):
        raise AssertionError("never written")


def test_export_through_the_adapter_writes_dump_objects_and_a_0600_secrets_file(
    tmp_path, monkeypatch
):
    rig = Rig(monkeypatch)
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(dump="-- dump\n"), s3=rig.s3)
    ctx, _conn = _control_world(tmp_path, exporter, rig.teardown, MemoryStore())
    target = lifecycle.export(ctx, "acme")
    manifest = json.loads((target / lifecycle.MANIFEST).read_text())
    assert manifest["complete"] is True
    assert (target / lifecycle.DUMP).read_text() == "-- dump\n"
    keys = sorted((o["bucket"], o["key"]) for o in manifest["objects"])
    assert keys == [
        ("audit-acme", "e1"),
        ("backups-acme", "snap"),
        ("configs-acme", "a/one"),
        ("configs-acme", "two & three"),
    ]
    mode = stat.S_IMODE((target / lifecycle.SECRETS_FILE).stat().st_mode)
    assert mode == 0o600
    assert (
        json.loads((target / lifecycle.SECRETS_FILE).read_text())["ACCOUNT_CONFIG_SERVER_KEY"]
        == SECRET_VALUE
    )
    assert lifecycle.verify_export(ctx, _company()) == NOW


# --- Teardown, step by step --------------------------------------------------------------


def test_token_name_matches_the_minter():
    company = secrets.Company(id=ACME, name="acme", region="eu", cf_account_id=ACCOUNT)
    assert la.backup_token_name(_company()) == secrets.r2_token_name(company)
    assert la.configs_token_name(_company()) == secrets.configs_token_name(company)
    assert la.audit_token_name(_company()) == secrets.audit_token_name(company)
    assert la.forensics_token_name(_company()) == secrets.forensics_token_name(company)


def test_undeploy_deletes_proxy_then_account_and_skips_an_absent_worker(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.workers.discard("proxy-acme")
    rig.cf.routes = [r for r in rig.cf.routes if not str(r.get("script", "")).endswith("-acme")]
    rig.teardown.undeploy(_company())
    deletes = [c[1] for c in rig.cf.calls if c[0] == "DELETE" and "/workers/" in c[1]]
    assert deletes == ["/accounts/%s/workers/scripts/account-acme?force=true" % ACCOUNT]
    assert rig.cf.workers == {"account-eu"}
    assert rig.teardown.done == [
        "undeploy zone routes (already gone)",
        "undeploy proxy worker (already gone)",
        "undeploy proxy container application",
        "undeploy account worker",
    ]


def test_undeploy_finds_a_container_application_on_a_later_page(monkeypatch):
    """Review 95a4308f.4: an application past the first page is deleted, not reported as already gone."""
    rig = Rig(monkeypatch)
    rig.cf.apps_page = 1
    rig.teardown.undeploy(_company())
    deletes = [c[1] for c in rig.cf.calls if c[0] == "DELETE" and "/containers/" in c[1]]
    assert deletes == ["/accounts/%s/containers/applications/app-acme" % ACCOUNT]
    assert "undeploy proxy container application" in rig.teardown.done
    pages = [c[1] for c in rig.cf.calls if c[0] == "GET" and "/containers/applications?" in c[1]]
    assert len(pages) == 3


def test_undeploy_deletes_the_container_application_after_the_proxy_worker_and_only_that_one(
    monkeypatch,
):
    rig = Rig(monkeypatch)
    rig.teardown.undeploy(_company())
    deletes = [c[1] for c in rig.cf.calls if c[0] == "DELETE" and "/containers/" in c[1]]
    assert deletes == ["/accounts/%s/containers/applications/app-acme" % ACCOUNT]
    order = [c[1] for c in rig.cf.calls if c[0] == "DELETE"]
    proxy = next(i for i, p in enumerate(order) if "scripts/proxy-acme?" in p)
    assert proxy < order.index(deletes[0])
    # The control: another company's application, and one whose name merely starts with this one's, stay.
    assert rig.cf.apps == {
        "app-acme-two": "proxy-acme-two-orgexecutor",
        "app-eu": "proxy-eu-orgexecutor",
    }


def test_a_rerun_with_the_container_application_gone_deletes_nothing_and_says_so(monkeypatch):
    rig = Rig(monkeypatch)
    del rig.cf.apps["app-acme"]
    rig.teardown.undeploy(_company())
    assert not [c for c in rig.cf.calls if c[0] == "DELETE" and "/containers/" in c[1]]
    assert "undeploy proxy container application (already gone)" in rig.teardown.done


def test_a_refused_container_application_delete_carries_cloudflares_message(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.fail.add(("DELETE", "/containers/applications/"))
    with pytest.raises(lifecycle.LifecycleError, match="container application delete") as err:
        rig.teardown.undeploy(_company())
    assert "boom acme" in str(err.value)


def test_undeploy_deletes_only_the_companys_zone_routes_before_its_workers(monkeypatch):
    rig = Rig(monkeypatch)
    rig.teardown.undeploy(_company())
    deletes = [c[1] for c in rig.cf.calls if c[0] == "DELETE"]
    routes = "/zones/%s/workers/routes/" % ZONE
    assert deletes[:2] == [routes + "r-acct", routes + "r-proxy"]
    assert all(
        "/workers/scripts/" in d or "/queues/" in d or "/containers/applications/" in d
        for d in deletes[2:]
    )
    assert [r["id"] for r in rig.cf.routes] == ["r-eu", "r-none"]
    assert rig.teardown.done[0] == "undeploy zone routes"


def test_a_missing_product_zone_stops_undeploy_before_any_delete(monkeypatch):
    """Control: an unreadable zone is a refusal, never 'no routes left'."""
    rig = Rig(monkeypatch)
    rig.cf.zones = []
    with pytest.raises(lifecycle.LifecycleError, match="undeploy zone routes failed"):
        rig.teardown.undeploy(_company())
    assert [c for c in rig.cf.calls if c[0] == "DELETE"] == []
    assert len(rig.cf.routes) == 4


def test_a_refused_route_delete_names_its_codes_and_keeps_the_workers(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.fail.add(("DELETE", "/workers/routes/"))
    with pytest.raises(lifecycle.LifecycleError) as caught:
        rig.teardown.undeploy(_company())
    assert "7003" in str(caught.value)
    assert {"proxy-acme", "account-acme"} <= rig.cf.workers


def test_undeploy_detaches_the_queue_consumer_before_the_account_worker_and_drops_the_queues(
    monkeypatch,
):
    """Remove on 2026-11-13 failed at the account Worker with 10064: the Worker still consumed backup-replicate-<name>."""
    rig = Rig(monkeypatch)
    rig.teardown.undeploy(_company())
    deletes = [c[1] for c in rig.cf.calls if c[0] == "DELETE"]
    base = "/accounts/%s" % ACCOUNT
    consumer = deletes.index(base + "/queues/q-main/consumers/c-q-main")
    worker = deletes.index(base + "/workers/scripts/account-acme?force=true")
    assert consumer < worker
    assert base + "/queues/q-main" in deletes[worker:]
    assert base + "/queues/q-dlq" in deletes[worker:]
    assert base + "/queues/q-forensics" in deletes[worker:]
    assert base + "/queues/q-forensics/consumers/c-q-forensics" in deletes[:worker]
    assert rig.cf.workers == {"account-eu"}
    assert sorted(rig.cf.queues) == ["q-eu", "q-forensics-eu"]
    assert rig.cf.queues["q-eu"]["consumer"] == "account-eu"


def test_undeploy_without_the_company_queues_still_deletes_the_worker(monkeypatch):
    """Control: no company queue means no queue call, and the Worker delete is the same single call."""
    rig = Rig(monkeypatch)
    rig.cf.queues = {k: v for k, v in rig.cf.queues.items() if k in ("q-eu", "q-forensics-eu")}
    rig.teardown.undeploy(_company())
    deletes = [c[1] for c in rig.cf.calls if c[0] == "DELETE"]
    assert not any("/queues/" in d for d in deletes)
    assert rig.cf.workers == {"account-eu"}


def test_a_rerun_after_the_worker_went_still_drops_the_leftover_queues(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.workers.discard("account-acme")
    rig.cf.queues["q-main"]["consumer"] = None
    rig.teardown.undeploy(_company())
    assert sorted(rig.cf.queues) == ["q-eu", "q-forensics-eu"]
    assert "undeploy account worker" in rig.teardown.done


def test_drop_lookup_deletes_the_hmac_key_and_puts_neither_domain_nor_pepper_in_argv(monkeypatch):
    rig = Rig(monkeypatch)
    rig.teardown.drop_lookup(_company())
    ((argv, _env),) = rig.kv
    key = enterprise_lookup.lookup_key(PEPPER, DOMAIN)
    assert argv[:4] == ["kv", "key", "delete", key]
    assert "--namespace-id" in argv
    assert argv[argv.index("--namespace-id") + 1] == enterprise_lookup.NAMESPACE_ID
    assert DOMAIN not in " ".join(argv)
    assert PEPPER not in " ".join(argv)


def test_drop_lookup_refuses_when_no_domain_is_known(monkeypatch):
    rig = Rig(monkeypatch, domains=())
    with pytest.raises(lifecycle.LifecycleError, match="lookup domain of company %s" % ACME):
        rig.teardown.drop_lookup(_company())
    assert rig.kv == []


def test_drop_lookup_refusal_withholds_the_domain(monkeypatch):
    rig = Rig(monkeypatch, domains=("not a domain",))
    with pytest.raises(lifecycle.LifecycleError) as caught:
        rig.teardown.drop_lookup(_company())
    assert "not a domain" not in str(caught.value)
    assert "LookupRefusedError" in str(caught.value)
    assert caught.value.__context__ is None
    assert caught.value.__cause__ is None


def test_drop_lookup_nonzero_wrangler_exit_fails(monkeypatch):
    rig = Rig(monkeypatch)
    rig.kv_rc = 1
    with pytest.raises(lifecycle.LifecycleError, match="exited 1"):
        rig.teardown.drop_lookup(_company())


class FakeIam:
    """The IAM verbs a delete uses, over users with keys and one policy each."""

    def __init__(self, users: dict[str, list[str]]) -> None:
        self.users = users
        self.policies = set(users)
        self.refuse = ""
        self.calls: list[list[str]] = []

    def __call__(self, argv: list[str]) -> tuple[int, str]:
        self.calls.append(argv[2:])
        verb, user = argv[2], argv[argv.index("--user-name") + 1]
        if verb == self.refuse:
            return 254, "AccessDenied"
        if user not in self.users:
            return 254, "NoSuchEntity"
        if verb == "list-access-keys":
            keys = [{"AccessKeyId": k} for k in self.users[user]]
            return 0, json.dumps({"AccessKeyMetadata": keys})
        if verb == "delete-access-key":
            self.users[user].remove(argv[argv.index("--access-key-id") + 1])
        elif verb == "delete-user-policy":
            if user not in self.policies:
                return 254, "NoSuchEntity"
            self.policies.discard(user)
        elif verb == "delete-user":
            if self.users[user] or user in self.policies:
                return 254, "DeleteConflict"
            del self.users[user]
        return 0, ""


OWN_MAIL_USER = "rediacc-ses-%s" % ACME


def _mail_rig(monkeypatch, iam) -> Rig:
    rig = Rig(monkeypatch)
    rig.teardown._aws = iam
    return rig


def test_the_mail_user_of_a_removed_company_goes_with_its_keys_and_no_other_user_does(monkeypatch):
    iam = FakeIam({OWN_MAIL_USER: ["AKIA1", "AKIA2"], "rediacc-ses-eu": ["AKIA3"]})
    rig = _mail_rig(monkeypatch, iam)
    rig.teardown.delete_mail_user(_company())
    assert iam.users == {"rediacc-ses-eu": ["AKIA3"]}
    assert rig.teardown.done == ["delete mail user"]
    rig.teardown.delete_mail_user(_company())
    assert rig.teardown.done[-1] == "delete mail user (already gone)"


def test_a_cut_off_delete_of_the_mail_user_goes_on_at_the_next_run(monkeypatch):
    iam = FakeIam({OWN_MAIL_USER: ["AKIA1"]})
    iam.refuse = "delete-user"
    rig = _mail_rig(monkeypatch, iam)
    with pytest.raises(lifecycle.LifecycleError, match="delete mail user failed"):
        rig.teardown.delete_mail_user(_company())
    assert iam.users == {OWN_MAIL_USER: []}
    iam.refuse = ""
    rig.teardown.delete_mail_user(_company())
    assert iam.users == {}


def test_without_the_amazon_key_the_removal_says_so_instead_of_leaving_the_user(monkeypatch):
    rig = _mail_rig(monkeypatch, None)
    with pytest.raises(lifecycle.LifecycleError, match="AWS_ACCESS_KEY_ID is not set"):
        rig.teardown.delete_mail_user(_company())


@pytest.mark.parametrize("name", ["rediacc-ses-eu", "rediacc-ops-automation", OWN_MAIL_USER + "x"])
def test_only_the_mail_user_of_a_company_is_ever_deleted(name):
    iam = FakeIam({name: []})
    with pytest.raises(secrets.SecretsError, match="refusing"):
        secrets.delete_ses_user(iam, name)
    assert iam.calls == []


def test_revoke_tokens_deletes_only_this_companys_backup_token_across_pages(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.tokens.insert(0, {"id": "t-pad", "name": "unrelated"})
    rig.teardown.revoke_tokens(_company())
    assert sorted(t["id"] for t in rig.cf.tokens) == [
        "t-mgmt",
        "t-other",
        "t-other-audit",
        "t-other-cfg",
        "t-other-forensics",
        "t-pad",
    ]
    assert [c[1] for c in rig.cf.calls if c[0] == "DELETE"] == [
        "/user/tokens/t-own",
        "/user/tokens/t-own-cfg",
        "/user/tokens/t-own-audit",
        "/user/tokens/t-own-forensics",
    ]


def test_revoke_tokens_revokes_the_forensics_token_so_it_does_not_outlive_the_company(
    monkeypatch,
):
    """The forensics token writes to forensics-<company> in the evidence account; a removed company keeps no key to it."""
    rig = Rig(monkeypatch)
    rig.teardown.revoke_tokens(_company())
    left = {t["name"] for t in rig.cf.tokens}
    assert "enterprise-%s-forensics" % ACME not in left
    assert "enterprise-c1123456789abcdef-forensics" in left


def test_revoke_tokens_lists_with_the_user_level_credential_not_the_account_one(monkeypatch):
    """2026-11-13: the listing went out under the account token and Cloudflare answered 9109 for all five companies."""
    rig = Rig(monkeypatch)
    rig.teardown.revoke_tokens(_company())
    gets = [c[1] for c in rig.cf.calls if c[0] == "GET" and c[1].startswith("/user/tokens")]
    assert gets, "no token listing reached the user-level transport"
    # control: the account-level transport alone cannot list them
    account_only = la.CloudflareTeardown(
        account_id=ACCOUNT,
        http=AccountScoped(rig.cf),
        token_http=AccountScoped(rig.cf),
        s3=rig.s3,
        secrets=la.BaoDeleter(PROJECT, exists=rig.bao.exists, delete=rig.bao.delete),
        lookup_domains=lambda _company: rig.domains,
        lookup_run=rig.kv_run,
        r2_jurisdiction="eu",
    )
    with pytest.raises(lifecycle.LifecycleError, match="9109"):
        account_only.revoke_tokens(_company())


def test_revoke_tokens_names_the_missing_management_token(monkeypatch):
    rig = Rig(monkeypatch)
    rig.teardown._token_http = None
    with pytest.raises(lifecycle.LifecycleError, match="CF_MANAGEMENT_TOKEN is not set"):
        rig.teardown.revoke_tokens(_company())


def test_revoke_tokens_follows_a_full_page_when_the_answer_omits_result_info(monkeypatch):
    """Review 7b8701ca.2: the token walk keeps going past page 1 while the page came back full."""
    rig = Rig(monkeypatch)
    rig.cf.tokens = [{"id": "t-pad-%02d" % i, "name": "unrelated"} for i in range(50)] + [
        {"id": "t-own", "name": "enterprise-%s-backups" % ACME}
    ]
    rig.cf.token_page = 50
    rig.cf.omit_info = True
    rig.teardown.revoke_tokens(_company())
    assert [t["id"] for t in rig.cf.tokens if t["id"] == "t-own"] == []
    assert [c[1] for c in rig.cf.calls if c[0] == "DELETE"] == ["/user/tokens/t-own"]


def test_a_listing_that_never_ends_is_refused_not_walked_forever(monkeypatch):
    """Review 7b8701ca.3: a listing that ignores the page parameter stops at the page cap."""
    monkeypatch.setattr(la, "MAX_LIST_PAGES", 3)
    rig = Rig(monkeypatch)
    rig.cf.tokens = [{"id": "t-%02d" % i, "name": "unrelated"} for i in range(50)]
    rig.cf.token_page = 50
    rig.cf.omit_info = True
    rig.cf.ignore_page = True
    with pytest.raises(lifecycle.LifecycleError, match="did not end"):
        rig.teardown.revoke_tokens(_company())
    # Pages 1 to MAX_LIST_PAGES are followed while full, and the full page MAX_LIST_PAGES + 1 is the refusal.
    assert len([c for c in rig.cf.calls if c[0] == "GET"]) == 4


def test_delete_bucket_empties_it_then_deletes_it_with_the_jurisdiction_header(monkeypatch):
    rig = Rig(monkeypatch)
    rig.teardown.delete_bucket(_company(), "configs-acme")
    assert "configs-acme" not in rig.s3.buckets
    assert "configs-globex" in rig.s3.buckets
    s3_deletes = [p for m, p in rig.s3.calls if m == "DELETE"]
    assert s3_deletes == ["configs-acme/a/one", "configs-acme/two%20%26%20three"]
    (call,) = [c for c in rig.cf.calls if c[0] == "DELETE"]
    assert call[1] == "/accounts/%s/r2/buckets/configs-acme" % ACCOUNT
    assert call[2] == ("cf-r2-jurisdiction: eu",)


def test_delete_bucket_refuses_a_bucket_of_another_company(monkeypatch):
    rig = Rig(monkeypatch)
    with pytest.raises(lifecycle.LifecycleError, match="not a bucket of company"):
        rig.teardown.delete_bucket(_company(), "configs-globex")
    assert rig.s3.calls == []


def test_delete_d1_matches_the_exact_name_and_deletes_by_uuid(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.d1["account-acme-old"] = "3333-uuid"
    rig.teardown.delete_d1(_company())
    assert rig.cf.d1 == {"account-eu": "2222-uuid", "account-acme-old": "3333-uuid"}
    rig.teardown.delete_d1(_company())
    assert rig.teardown.done[-1] == "delete d1 (already gone)"


def test_delete_d1_pages_through_the_listing_before_deciding(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.d1 = {"account-acme-%02d" % i: "u%02d" % i for i in range(3)} | {
        "account-acme": "1111-uuid"
    }
    rig.cf.d1_page = 1
    rig.teardown.delete_d1(_company())
    assert "account-acme" not in rig.cf.d1
    assert len(rig.cf.d1) == 3
    assert rig.teardown.done[-1] == "delete d1"
    pages = [c[1] for c in rig.cf.calls if c[0] == "GET" and "/d1/database?" in c[1]]
    assert len(pages) == 4


def test_delete_d1_follows_a_full_page_when_the_answer_omits_result_info(monkeypatch):
    """Review b2640774.1: a missing page count must not end the walk after page 1 while the page came back full."""
    rig = Rig(monkeypatch)
    rig.cf.d1 = {"account-acme-%03d" % i: "u%03d" % i for i in range(100)} | {
        "account-acme": "1111-uuid"
    }
    rig.cf.omit_info = True
    rig.teardown.delete_d1(_company())
    assert "account-acme" not in rig.cf.d1
    assert rig.teardown.done[-1] == "delete d1"


def test_delete_secret_deletes_only_the_companys_own_path(monkeypatch):
    rig = Rig(monkeypatch)
    path = rig.bao.paths[0]
    name = "%s_%s" % (ACME, path.rsplit("/", 1)[1])
    rig.teardown.delete_secret(name)
    assert rig.bao.deleted == [path]
    assert FOREIGN in rig.bao.rows
    rig.teardown.delete_secret(name)
    assert rig.bao.deleted == [path]
    assert rig.teardown.done[-1].endswith("(already gone)")


def test_bao_deleter_refuses_a_non_opaque_name_and_an_empty_path():
    bao = FakeBao()
    with pytest.raises(lifecycle.LifecycleError, match="non-opaque"):
        la.BaoDeleter(PROJECT, exists=bao.exists, delete=bao.delete).delete("ACME_KEY")
    with pytest.raises(lifecycle.LifecycleError, match="--bao-path"):
        la.BaoDeleter("", exists=bao.exists, delete=bao.delete)


def test_bao_delete_failure_is_value_free(monkeypatch):
    rig = Rig(monkeypatch)
    rig.bao.rc = 2
    name = "%s_%s" % (ACME, rig.bao.paths[0].rsplit("/", 1)[1])
    with pytest.raises(lifecycle.LifecycleError) as caught:
        rig.teardown.delete_secret(name)
    assert SECRET_VALUE not in str(caught.value)
    assert "rc 2" in str(caught.value)


def test_a_seam_exception_keeps_only_its_type_and_chains_nothing(monkeypatch):
    rig = Rig(monkeypatch)

    def boom(*_a, **_k):
        raise ValueError(SECRET_VALUE)

    rig.teardown._http = boom
    with pytest.raises(lifecycle.LifecycleError) as caught:
        rig.teardown.undeploy(_company())
    assert SECRET_VALUE not in str(caught.value)
    assert "ValueError" in str(caught.value)
    assert caught.value.__context__ is None
    assert caught.value.__cause__ is None


def test_a_cloudflare_refusal_reports_its_codes_and_its_message(monkeypatch):
    rig = Rig(monkeypatch)
    rig.cf.fail.add(("DELETE", "/workers/scripts/proxy-acme"))
    with pytest.raises(lifecycle.LifecycleError) as caught:
        rig.teardown.undeploy(_company())
    assert "7003" in str(caught.value)
    assert "boom acme" in str(caught.value)


# --- Teardown under remove: a midway failure stops the rest and a rerun resumes ----------


def _remove_ctx(tmp_path, rig, unlisted=False):
    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=rig.s3)
    ctx, conn = _control_world(tmp_path, exporter, rig.teardown, MemoryStore(), unlisted)
    lifecycle.export(ctx, "acme")
    return ctx, conn


def _state(conn) -> str:
    return conn.execute("SELECT state FROM companies WHERE id=?", (ACME,)).fetchone()[0]


def test_full_remove_with_delete_data_tears_down_everything(tmp_path, monkeypatch):
    rig = Rig(monkeypatch)
    ctx, conn = _remove_ctx(tmp_path, rig)
    result = lifecycle.remove(ctx, "acme", delete_data=True, confirm="acme")
    assert result.data_deleted
    assert rig.cf.workers == {"account-eu"}
    assert rig.cf.d1 == {"account-eu": "2222-uuid"}
    assert set(rig.s3.buckets) == {"configs-globex", "audit-globex"}
    assert sorted(t["id"] for t in rig.cf.tokens) == [
        "t-mgmt",
        "t-other",
        "t-other-audit",
        "t-other-cfg",
        "t-other-forensics",
    ]
    assert list(rig.bao.rows) == [FOREIGN]
    assert len(rig.kv) == 1
    assert _state(conn) == "removed"
    assert [r["id"] for r in rig.cf.routes] == ["r-eu", "r-none"]
    assert rig.teardown.done[:5] == [
        "undeploy zone routes",
        "undeploy proxy worker",
        "undeploy proxy container application",
        "undeploy account worker",
        "drop lookup",
    ]
    assert rig.cf.apps == {
        "app-acme-two": "proxy-acme-two-orgexecutor",
        "app-eu": "proxy-eu-orgexecutor",
    }


def test_remove_without_delete_data_keeps_d1_buckets_tokens_and_secrets(tmp_path, monkeypatch):
    rig = Rig(monkeypatch)
    ctx, _conn = _remove_ctx(tmp_path, rig)
    lifecycle.remove(ctx, "acme", delete_data=False)
    assert "account-acme" in rig.cf.d1
    assert "configs-acme" in rig.s3.buckets
    assert any(t["id"] == "t-own" for t in rig.cf.tokens)
    assert rig.bao.deleted == []


def test_unlisted_company_never_touches_the_lookup(tmp_path, monkeypatch):
    rig = Rig(monkeypatch, domains=())
    ctx, _conn = _remove_ctx(tmp_path, rig, unlisted=True)
    lifecycle.remove(ctx, "acme", delete_data=False)
    assert rig.kv == []


def test_a_failing_step_stops_the_rest_names_what_ran_and_a_rerun_resumes(tmp_path, monkeypatch):
    rig = Rig(monkeypatch)
    ctx, conn = _remove_ctx(tmp_path, rig)
    rig.cf.fail.add(("DELETE", "/d1/database/"))
    with pytest.raises(lifecycle.LifecycleError) as caught:
        lifecycle.remove(ctx, "acme", delete_data=True, confirm="acme")
    message = str(caught.value)
    assert "delete d1 failed" in message
    for done in (
        "undeploy proxy worker",
        "undeploy account worker",
        "drop lookup",
        "revoke backup token",
        "delete configs bucket",
        "delete backups bucket",
    ):
        assert done in message
    assert "rerun" in message
    # Nothing after the failed step ran, and the company is not marked removed.
    assert rig.bao.deleted == []
    assert "account-acme" in rig.cf.d1
    assert _state(conn) == "active"

    rig.cf.fail.clear()
    rig2 = la.CloudflareTeardown(
        account_id=ACCOUNT,
        aws=rig.iam,
        http=rig.cf,
        token_http=rig.cf,
        s3=rig.s3,
        secrets=la.BaoDeleter(PROJECT, exists=rig.bao.exists, delete=rig.bao.delete),
        lookup_domains=lambda _c: [DOMAIN],
        lookup_run=rig.kv_run,
        r2_jurisdiction="eu",
    )
    ctx.teardown = rig2
    before = len(rig.cf.calls)
    lifecycle.remove(ctx, "acme", delete_data=True, confirm="acme")
    assert _state(conn) == "removed"
    assert rig2.done[:4] == [
        "undeploy zone routes (already gone)",
        "undeploy proxy worker (already gone)",
        "undeploy proxy container application (already gone)",
        "undeploy account worker (already gone)",
    ]
    assert "revoke backup token (already gone)" in rig2.done
    assert "delete configs bucket (already gone)" in rig2.done
    assert "delete d1" in rig2.done
    deletes = [c[1] for c in rig.cf.calls[before:] if c[0] == "DELETE"]
    assert deletes == ["/accounts/%s/d1/database/1111-uuid" % ACCOUNT]
    assert list(rig.bao.rows) == [FOREIGN]


def test_a_failing_bucket_step_stops_before_d1_and_secrets(tmp_path, monkeypatch):
    rig = Rig(monkeypatch)
    ctx, _conn = _remove_ctx(tmp_path, rig)
    rig.s3.fail.add(("DELETE", "backups-acme"))
    with pytest.raises(lifecycle.LifecycleError) as caught:
        lifecycle.remove(ctx, "acme", delete_data=True, confirm="acme")
    assert "delete backups bucket failed" in str(caught.value)
    assert "delete configs bucket" in str(caught.value)
    assert "backups-acme" not in str(caught.value)
    assert "account-acme" in rig.cf.d1
    assert rig.bao.deleted == []


# --- live transports, with their runners injected ---------------------------------------


def test_r2_s3_puts_credentials_on_stdin_and_splits_status_from_a_binary_body():
    seen = {}

    def runner(argv, **kw):
        seen["argv"] = argv
        seen["input"] = kw["input"]
        return subprocess.CompletedProcess(argv, 0, stdout=b"\x00\xff\n200", stderr=b"")

    s3 = la.r2_s3("https://acct.eu.r2.cloudflarestorage.com", "KEYID", SECRET_VALUE, runner=runner)
    assert s3("GET", "configs-acme/x") == (200, b"\x00\xff")
    assert SECRET_VALUE not in " ".join(seen["argv"])
    assert "KEYID" not in " ".join(seen["argv"])
    assert SECRET_VALUE.encode() in seen["input"]
    assert seen["argv"][-1] == "https://acct.eu.r2.cloudflarestorage.com/configs-acme/x"


def test_r2_s3_escapes_quote_and_backslash_in_the_config_line_and_refuses_a_newline():
    seen = {}

    def runner(argv, **kw):
        seen["input"] = kw["input"]
        return subprocess.CompletedProcess(argv, 0, stdout=b"\n200", stderr=b"")

    s3 = la.r2_s3("https://e", 'k"id', "s\\e", runner=runner)
    s3("GET", "b")
    assert seen["input"] == b'user = "k\\"id:s\\\\e"\n'
    with pytest.raises(lifecycle.LifecycleError, match="line break"):
        la.r2_s3("https://e", "k", "s\nuser = x", runner=runner)


def test_r2_s3_curl_failure_withholds_stderr():
    def runner(argv, **_kw):
        return subprocess.CompletedProcess(argv, 6, stdout=b"", stderr=b"host acme leaked")

    s3 = la.r2_s3("https://e", "k", "s", runner=runner)
    with pytest.raises(lifecycle.LifecycleError) as caught:
        s3("GET", "b")
    assert "acme" not in str(caught.value)
    assert "curl exit 6" in str(caught.value)


def test_r2_s3_from_env_refuses_missing_credentials():
    with pytest.raises(lifecycle.LifecycleError, match="CLOUDFLARE_R2_SECRET_ACCESS_KEY"):
        la.r2_s3_from_env("https://e", {"CLOUDFLARE_R2_ACCESS_KEY_ID": "k"})


def test_live_wrangler_captures_output_and_runs_in_the_worker_dir(tmp_path):
    seen: dict[str, Any] = {}

    def runner(argv, **kw):
        seen.update(kw, argv=argv)
        return subprocess.CompletedProcess(
            argv, 0, stdout="url r2.cloudflarestorage.com", stderr=""
        )

    run = la.live_wrangler(tmp_path, {"PATH": ""}, runner=runner, require=lambda *_a: None)
    assert run([*wrangler.ARGV, "d1", "export"]) == 0
    assert seen["cwd"] == tmp_path
    assert seen["capture_output"] is True


def test_cloudflare_http_failure_withholds_the_path(monkeypatch):
    def broken(*_a, **_k):
        raise cf_auth.CfAuthError(
            "GET /accounts/x/workers/scripts/account-acme did not return JSON"
        )

    monkeypatch.setattr(cf_auth, "curl_json", broken)
    http = la.cloudflare_http(["-H", "Authorization: Bearer t"])
    with pytest.raises(lifecycle.LifecycleError) as caught:
        http("GET", "/accounts/x/workers/scripts/account-acme")
    assert "acme" not in str(caught.value)
    assert caught.value.__context__ is None


def test_a_cloudflare_refusal_is_the_type_the_lifecycle_masks():
    """Review 668a96ec.1: _ok quotes Cloudflare's own message, which can name the company. It raises CloudflareRefusalError, the one LifecycleError that lifecycle._step masks, so a refusal that reverted to a plain LifecycleError would print the company name again. CONTROL: a success answer passes through, and a non-object stays a plain LifecycleError, since it quotes nothing."""
    with pytest.raises(lifecycle.CloudflareRefusalError, match="error codes 7003: no worker acme"):
        la._ok(
            {"success": False, "errors": [{"code": 7003, "message": "no worker acme"}]},
            "the undeploy",
        )
    company = _company()
    with pytest.raises(lifecycle.CloudflareRefusalError) as caught:
        lifecycle._step(
            "undeploy",
            lambda _c: la._ok(
                {
                    "success": False,
                    "errors": [{"code": 7003, "message": "no worker %s" % company.name}],
                },
                "the undeploy",
            ),
            company,
        )
    assert company.name not in str(caught.value)
    assert "no worker <name>" in str(caught.value)
    assert la._ok({"success": True, "result": 1}, "x") == {"success": True, "result": 1}
    with pytest.raises(lifecycle.LifecycleError) as plain:
        la._ok(["not", "an", "object"], "x")
    assert type(plain.value) is lifecycle.LifecycleError


def test_delete_bucket_empties_the_audit_bucket_with_the_audit_key_and_leaves_another_company(
    monkeypatch,
):
    """Review a5c0581a.1: the shared pair answers 403 for audit-<name>, so the audit bucket is emptied with the company's audit key."""
    rig = Rig(monkeypatch)
    asked: list[str] = []
    own = FakeS3(rig.s3.buckets)

    def company_s3(_company, bucket):
        asked.append(bucket)
        return own

    teardown = la.CloudflareTeardown(
        account_id=ACCOUNT,
        http=rig.cf,
        s3=rig.s3,
        company_s3=company_s3,
        secrets=la.BaoDeleter(PROJECT, exists=rig.bao.exists, delete=rig.bao.delete),
        lookup_domains=lambda _company: rig.domains,
        lookup_run=rig.kv_run,
        r2_jurisdiction="eu",
    )
    teardown.delete_bucket(_company(), "audit-acme")
    assert asked == ["audit-acme"]
    assert [m for m, _p in own.calls if m == "DELETE"] == ["DELETE"]
    assert not [c for c in rig.s3.calls if c[1].startswith("audit-acme")]
    assert "audit-acme" not in rig.s3.buckets
    assert rig.s3.buckets["audit-globex"] == {"keep": b"y"}


def test_audit_bucket_is_read_with_the_audit_key_and_not_the_shared_pair():
    shared = FakeS3({"audit-acme": {"e1": b"4"}})
    shared.fail.add(("GET", "audit-acme"))
    audit = FakeS3({"audit-acme": {"e1": b"4"}})
    asked: list[str] = []

    def company_s3(_target, bucket):
        asked.append(bucket)
        return audit

    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=shared, company_s3=company_s3)
    assert exporter.bucket_keys(_company(), "audit-acme") == ["e1"]
    assert exporter.get_object(_company(), "audit-acme", "e1") == b"4"
    assert asked == ["audit-acme"] * 2
    assert shared.calls == []


def test_delete_bucket_refuses_another_companys_audit_bucket(monkeypatch):
    rig = Rig(monkeypatch)
    with pytest.raises(lifecycle.LifecycleError, match="not a bucket of company"):
        rig.teardown.delete_bucket(_company(), "audit-globex")
    assert rig.s3.buckets["audit-globex"] == {"keep": b"y"}


def test_export_refuses_another_companys_audit_bucket():
    """The exporter reads only the company's own buckets: another company's audit bucket is refused before any credential or read, as the teardown refuses it (test_delete_bucket_refuses_another_companys_audit_bucket)."""
    shared = FakeS3({"audit-globex": {"e1": b"secret"}})
    asked: list[str] = []

    def company_s3(_target, bucket):
        asked.append(bucket)
        return shared

    exporter = la.CloudflareExporter(wrangler=FakeWrangler(), s3=shared, company_s3=company_s3)
    with pytest.raises(lifecycle.LifecycleError, match="not a bucket of company"):
        exporter.bucket_keys(_company(), "audit-globex")
    with pytest.raises(lifecycle.LifecycleError, match="not a bucket of company"):
        exporter.get_object(_company(), "audit-globex", "e1")
    assert asked == []
    assert shared.calls == []
