"""The production `Exporter` and `Teardown` of enterprise.lifecycle, over wrangler, the R2 S3 endpoint, the Cloudflare API and OpenBao.

WHAT EACH CALL REACHES. `CloudflareExporter.dump_d1` runs `wrangler d1 export account-<company> --remote` (argv from `core.wrangler.ARGV`, the one spelling of a wrangler call) into a temporary file and returns its text; `bucket_keys` and `get_object` read the bucket over R2's S3 API, because the Cloudflare REST API serves no object listing (measured 2026-10-01, `ops/reset_bench.py` RULE T 1). `secrets.json` is written by `lifecycle.export` itself, at mode 0600, from the `Store` in the `Context` (the enterprise `BaoStore`), so the exporter holds no secret. `CloudflareTeardown` deletes the product zone's Worker Routes whose script is one of the company's Workers (`/zones/{id}/workers/routes`), then the two Workers (`proxy-<company>` first, since it binds `account-<company>`) and the D1 database `account-<company>` through the Cloudflare API, the lookup entry through `ops.enterprise_lookup.delete` (the namespace's one writer; the KV key is the HMAC of the domain, so neither the domain nor the pepper reaches argv), the bucket tokens `enterprise-<id>-backups`, `-configs` and `-audit` the `CloudflareMinter` created, each bucket (emptied over S3, then deleted through the API), and each store entry through a KV metadata delete.

EVERY STEP RESUMES. Each step but the lookup delete first reads whether its target still exists and skips it when it is gone (the lookup delete is repeated as such: a KV delete of an absent key is a no-op), so a rerun of `enterprise remove` after a failure repeats nothing destructive but that one idempotent delete and continues at the failed step. The teardown keeps a journal (`done`), and a failing step raises a `LifecycleError` naming the step, the opaque company id, the steps completed this run and that a rerun resumes. `lifecycle.remove` runs the steps in order and stops at the first raise, so nothing after the failed step runs and the company is not marked removed.

NO VALUE IN ARGV, A LOG LINE OR AN EXCEPTION. R2 credentials ride curl's stdin; Cloudflare auth headers ride curl's stdin through `cf_auth.curl_json`; the lookup pepper stays in the environment. No message carries a response body, a URL path, wrangler or curl output, or the company label: messages name the step, the opaque id, an HTTP status, a Cloudflare error code or an exception TYPE. Every translated exception is raised after its except block has closed, so it carries neither `__cause__` nor `__context__` (the secrets.py discipline).

EVERY EXTERNAL CALL IS A SEAM. `wrangler(argv) -> rc`, `s3(method, path) -> (status, body)`, `http(method, path, body=None, extra_headers=()) -> dict` and the `exists`/`delete` callables are constructor arguments; `live_wrangler`, `r2_s3_from_env`, `cloudflare_http` and `BaoDeleter.from_env` build the live ones. `tests/test_enterprise_lifecycle_adapters.py` drives all of it with fakes.
"""

from __future__ import annotations

import html
import os
import re
import subprocess
import tempfile
import urllib.parse
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any

from rediacc_ci.core import bao_env
from rediacc_ci.core import wrangler as wrangler_mod
from rediacc_ci.enterprise import names, secrets
from rediacc_ci.enterprise.lifecycle import (
    BucketMissingError,
    CloudflareRefusalError,
    LifecycleError,
    Target,
)
from rediacc_ci.ops import cf_auth, enterprise_lookup
from rediacc_ci.well_known import PRODUCT_DOMAIN

Wrangler = Callable[[list[str]], int]
S3 = Callable[[str, str], tuple[int, bytes]]
Http = Callable[..., dict]
LookupDomains = Callable[[Target], Sequence[str]]

GONE = "gone"
XML_KEY = re.compile(r"<Key>([^<]*)</Key>")
XML_NEXT_TOKEN = re.compile(r"<NextContinuationToken>([^<]*)</NextContinuationToken>")
S3_DELETED = (200, 204, 404)
# The environment variable NAMES of the operator's R2 S3 pair: (key id, its private half).
R2_ENV_NAMES = ("CLOUDFLARE_R2_ACCESS_KEY_ID", "CLOUDFLARE_R2_SECRET_ACCESS_KEY")
JURISDICTION_HEADER = "cf-r2-jurisdiction"


def d1_name(company: Target) -> str:
    return "account-%s" % company.name


def worker_names(company: Target) -> tuple[tuple[str, str], ...]:
    """(journal label, Worker name), the proxy first because it binds the account Worker."""
    return (
        ("proxy worker", "proxy-%s" % company.name),
        ("account worker", "account-%s" % company.name),
    )


def backup_token_name(company: Target) -> str:
    """The name `secrets.r2_token_name` gives the bucket-scoped backup token."""
    return "enterprise-%s-backups" % company.id


def configs_token_name(company: Target) -> str:
    """The name `secrets.configs_token_name` gives the configs-bucket-only token."""
    return "enterprise-%s-configs" % company.id


def audit_token_name(company: Target) -> str:
    """The name `secrets.audit_token_name` gives the audit-bucket-only token."""
    return "enterprise-%s-audit" % company.id


def forensics_token_name(company: Target) -> str:
    """The name `secrets.forensics_token_name` gives the forensics-bucket-only token in the evidence account."""
    return "enterprise-%s-forensics" % company.id


def _codes(answer: Mapping[str, Any]) -> str:
    errors = answer.get("errors")
    if not isinstance(errors, list):
        return "none"
    return ",".join(str(e.get("code")) for e in errors if isinstance(e, dict)) or "none"


MAX_MESSAGE_CHARS = 200


def _messages(answer: Mapping[str, Any]) -> str:
    """Cloudflare's own error messages, one line and capped, so a refusal says why and not only which code."""
    errors = answer.get("errors")
    if not isinstance(errors, list):
        return ""
    texts = [str(e.get("message")) for e in errors if isinstance(e, dict) and e.get("message")]
    return " ".join("; ".join(texts).split())[:MAX_MESSAGE_CHARS]


def _ok(answer: object, what: str) -> Mapping[str, Any]:
    """The answer when Cloudflare reports success; otherwise a refusal naming its error codes and its message."""
    if not isinstance(answer, Mapping):
        raise LifecycleError("Cloudflare answered %s with a non-object" % what)
    if answer.get("success") is not True:
        text = _messages(answer)
        raise CloudflareRefusalError(
            "Cloudflare refused %s (error codes %s%s)"
            % (what, _codes(answer), ": " + text if text else "")
        )
    return answer


# A listing without a page count is walked until a short page; one still full on page MAX_LIST_PAGES + 1 is refused,
# so at most MAX_LIST_PAGES + 1 (1001) pages are fetched. The name is the last page that may be full and still be followed.
MAX_LIST_PAGES = 1000


def _rows(answer: Mapping[str, Any], what: str) -> list:
    rows = answer.get("result")
    if not isinstance(rows, list):
        raise LifecycleError("%s answered an unexpected shape" % what)
    return rows


def _pages(answer: Mapping[str, Any], rows: list, per_page: int, page: int) -> int:
    """How many pages the listing has: the answer's `total_pages`, or, when `result_info` is missing, one more than this page while the page came back full (a short page ends the listing). A missing count must not stop the walk after page 1, and a listing that keeps coming back full (one that ignores the page parameter) is refused once page `MAX_LIST_PAGES` + 1 is still full rather than walked forever."""
    info = answer.get("result_info")
    if isinstance(info, dict) and info.get("total_pages"):
        return int(info["total_pages"])
    if len(rows) < per_page:
        return page
    if page > MAX_LIST_PAGES:
        raise LifecycleError("a Cloudflare listing did not end after %d pages" % MAX_LIST_PAGES)
    return page + 1


def list_keys(s3: S3, bucket: str) -> list[str] | None:
    """Every key of `bucket` (ListObjectsV2, following continuation tokens), or None when the bucket does not exist. Any other non-200 page raises, naming the bucket."""
    keys: list[str] = []
    token = ""
    while True:
        query = "list-type=2&max-keys=1000"
        if token:
            query += "&continuation-token=%s" % urllib.parse.quote(token, safe="")
        status, raw = s3("GET", "%s?%s" % (bucket, query))
        if status == 404 and not token:
            return None
        if status != 200:
            raise LifecycleError("listing company bucket %s answered HTTP %d" % (bucket, status))
        body = raw.decode("utf-8", errors="replace")
        if "<ListBucketResult" not in body:
            raise LifecycleError("listing company bucket %s answered no ListBucketResult" % bucket)
        keys += [html.unescape(k) for k in XML_KEY.findall(body)]
        found = XML_NEXT_TOKEN.search(body)
        token = html.unescape(found.group(1)) if found else ""
        if "<IsTruncated>true</IsTruncated>" not in body or not token:
            return keys


def _object_path(bucket: str, key: str) -> str:
    return "%s/%s" % (bucket, urllib.parse.quote(key, safe="/"))


def _bucket_s3(
    shared: S3, company_s3: Callable[[Target, str], S3] | None, company: Target, bucket: str
) -> S3:
    """The transport for one bucket: each of the company's three buckets (configs, backups, audit) is reached with the company's own key for that bucket, because the shared pair is scoped to the releases bucket and configs-bench since PLAN-backup-credential-isolation B8 and answers 403 for any of them; only a bucket that is not the company's goes to the shared pair. With no `company_s3` factory (an exporter built without per-company keys) every bucket goes to the shared pair, and the three company buckets then answer 403 naming the bucket."""
    if company_s3 is not None and bucket in company.buckets:
        return company_s3(company, bucket)
    return shared


# --- Exporter --------------------------------------------------------------------------


# The prefixes of the per-company buckets (lifecycle.Target.buckets): a name of this shape belongs to exactly one company.
_COMPANY_BUCKET_KINDS = frozenset({"configs", "backups", "audit"})


class CloudflareExporter:
    """`lifecycle.Exporter` over wrangler (the D1 dump) and the R2 S3 endpoint (the bucket objects)."""

    def __init__(
        self, *, wrangler: Wrangler, s3: S3, company_s3: Callable[[Target, str], S3] | None = None
    ) -> None:
        self._wrangler = wrangler
        self._s3 = s3
        self._company_s3 = company_s3

    def dump_d1(self, company: Target) -> str:
        with tempfile.TemporaryDirectory(prefix="enterprise-export-") as tmp:
            out = Path(tmp) / "d1.sql"
            argv = [*wrangler_mod.ARGV, "d1", "export", d1_name(company), "--remote"]
            rc = self._wrangler([*argv, "--output=%s" % out])
            if rc != 0:
                raise LifecycleError(
                    "the d1 export of company %s exited %d; wrangler's output is withheld because it names the database"
                    % (company.id, rc)
                )
            if not out.is_file():
                raise LifecycleError(
                    "the d1 export of company %s reported success but wrote no dump" % company.id
                )
            return out.read_text(encoding="utf-8")

    def _s3_for(self, company: Target, bucket: str) -> S3:
        """The S3 caller for `bucket`. A name shaped like a company bucket (`configs-`, `backups-`, `audit-`) that is not one of `company`'s own is refused before a credential is chosen, so an export never reads another company's data (the teardown's delete_bucket refuses the same way); a shared bucket such as `releases` stays on the shared pair."""
        if bucket.split("-", 1)[0] in _COMPANY_BUCKET_KINDS and bucket not in company.buckets:
            raise LifecycleError(
                "refusing to export a name that is not a bucket of company %s" % company.id
            )
        return _bucket_s3(self._s3, self._company_s3, company, bucket)

    def bucket_keys(self, company: Target, bucket: str) -> list[str]:
        keys = list_keys(self._s3_for(company, bucket), bucket)
        if keys is None:
            raise BucketMissingError(
                "listing company bucket %s answered HTTP 404; the bucket is missing" % bucket
            )
        return keys

    def get_object(self, company: Target, bucket: str, key: str) -> bytes:
        status, body = self._s3_for(company, bucket)("GET", _object_path(bucket, key))
        if status != 200:
            raise LifecycleError("reading a company object answered HTTP %d" % status)
        return body


# --- secrets deletion ------------------------------------------------------------------


class BaoDeleter:
    """Deletes enterprise store entries by name. `exists(path)` says whether the KV entry is there; `delete(path) -> rc` removes every version and the metadata (rc 0 is success)."""

    def __init__(
        self,
        base: str,
        *,
        exists: Callable[[str], bool],
        delete: Callable[[str], int],
    ) -> None:
        try:
            self.base = secrets.bao_base(base)
        except secrets.SecretsError as exc:
            raise LifecycleError(str(exc)) from None
        self._exists = exists
        self._delete = delete

    def delete(self, name: str) -> bool:
        """Delete the entry `name` names; False when none was left."""
        try:
            path = secrets.bao_path_of(self.base, name)
        except secrets.SecretsError as exc:
            raise LifecycleError(str(exc)) from None
        if not self._exists(path):
            return False
        rc = self._delete(path)
        if rc != 0:
            raise LifecycleError("deleting store entry %s failed (rc %d)" % (name, rc))
        return True

    @classmethod
    def from_env(cls, base: str) -> BaoDeleter:
        """The live deleter over OpenBao with the `admin` token."""
        exists, delete = live_kv(base)
        return cls(base, exists=exists, delete=delete)


def live_kv(base: str = "enterprise") -> tuple[Callable[[str], bool], Callable[[str], int]]:
    """`(exists, delete)` over OpenBao KV v2 with the `admin` token: `delete` removes every version and the metadata, and answers 0 or 1 without quoting the server's text."""
    try:
        secrets.bao_base(base)
        doc, token = secrets.bao_session()
    except secrets.SecretsError as exc:
        raise LifecycleError(str(exc)) from None
    bc = bao_env.client()

    def exists(path: str) -> bool:
        try:
            return bao_env.read_value(doc, token, path) is not None
        except bao_env.RefusalError as exc:
            raise LifecycleError("reading a store entry failed: %s" % exc) from None

    def delete(path: str) -> int:
        mount, rest = bc.split_path(path, tuple(doc.get("mounts") or bc.DEFAULT_MOUNTS))
        url = "%s/v1/%s/metadata/%s" % (bao_env.addr(doc).rstrip("/"), mount, rest)
        try:
            bc.request("DELETE", url, token=token, what=path)
        except bc.BaoError:
            return 1
        return 0

    return exists, delete


# --- Teardown --------------------------------------------------------------------------


class CloudflareTeardown:
    """`lifecycle.Teardown` over the Cloudflare API, the R2 S3 endpoint, the lookup writer and OpenBao. `done` journals each completed step; `lookup_domains(company)` names the company's lookup domains, which the control row does not hold."""

    def __init__(
        self,
        *,
        account_id: str,
        http: Http,
        s3: S3,
        company_s3: Callable[[Target, str], S3] | None = None,
        secrets: BaoDeleter,
        lookup_domains: LookupDomains,
        lookup_run: enterprise_lookup.Runner | None = None,
        lookup_namespace: str = enterprise_lookup.NAMESPACE_ID,
        r2_jurisdiction: str | None = None,
        token_http: Http | None = None,
        aws: secrets.Aws | None = None,
    ) -> None:
        if not account_id:
            raise LifecycleError("no Cloudflare account id")
        self.account_id = account_id
        self._http = http
        self._token_http = token_http
        self._aws = aws
        self._s3 = s3
        self._company_s3 = company_s3
        self._secrets = secrets
        self._lookup_domains = lookup_domains
        self._lookup_run = lookup_run
        self._lookup_namespace = lookup_namespace
        self._jurisdiction = r2_jurisdiction
        self.done: list[str] = []

    def _do(self, label: str, company_id: str, fn: Callable[[], str | None]) -> None:
        """Run one step and journal it; a failure names the step, what ran before it, and that a rerun resumes. Raised outside the except block."""
        try:
            note = fn()
        except LifecycleError as exc:
            reason = str(exc)
        except secrets.SEAM_ERRORS as exc:
            reason = type(exc).__name__
        else:
            self.done.append(label + (" (already gone)" if note == GONE else ""))
            return
        raise LifecycleError(
            "%s failed for company %s (%s); completed this run: %s; rerun `enterprise remove` to resume from this step"
            % (label, company_id, reason, "; ".join(self.done) or "nothing")
        )

    def _account(self, rest: str) -> str:
        return "/accounts/%s%s" % (self.account_id, rest)

    def undeploy(self, company: Target) -> None:
        listed: list[set[str]] = []

        def present() -> set[str]:
            if not listed:
                what = "the Worker listing"
                rows = _rows(_ok(self._http("GET", self._account("/workers/scripts")), what), what)
                listed.append({str(r.get("id")) for r in rows if isinstance(r, dict)})
            return listed[0]

        def step_for(worker: str, queues: bool) -> Callable[[], str | None]:
            def step() -> str | None:
                # A Worker that consumes a queue cannot be deleted (Cloudflare error 10064), so its consumers go first and the queues after it.
                found = self._company_queues(company) if queues else []
                for queue in found:
                    for consumer in queue["consumers"]:
                        if consumer.get("script") == worker and consumer.get("consumer_id"):
                            path = "/queues/%s/consumers/%s" % (
                                urllib.parse.quote(queue["queue_id"]),
                                urllib.parse.quote(str(consumer["consumer_id"])),
                            )
                            _ok(
                                self._http("DELETE", self._account(path)),
                                "the queue consumer delete",
                            )
                deleted = worker in present()
                if deleted:
                    path = "/workers/scripts/%s?force=true" % urllib.parse.quote(worker)
                    _ok(self._http("DELETE", self._account(path)), "the Worker delete")
                for queue in found:
                    path = "/queues/%s" % urllib.parse.quote(queue["queue_id"])
                    _ok(self._http("DELETE", self._account(path)), "the queue delete")
                return None if deleted or found else GONE

            return step

        self._do("undeploy zone routes", company.id, lambda: self._drop_routes(company))
        for label, worker in worker_names(company):
            self._do("undeploy %s" % label, company.id, step_for(worker, label == "account worker"))
            if label == "proxy worker":
                self._do(
                    "undeploy proxy container application",
                    company.id,
                    lambda: self._drop_container_app(company),
                )

    def _drop_container_app(self, company: Target) -> str | None:
        """Delete the company's container application by id, matched on its exact name; deleting the Worker leaves it behind, bound to a Durable Object namespace that no longer exists. `GONE` when it is not listed on any page of the listing."""
        wanted = names.proxy_container_app(company.name)
        what = "the container application listing"
        ids: list[str] = []
        page, pages = 1, 1
        while page <= pages:
            path = "/containers/applications?per_page=100&page=%d" % page
            answer = _ok(self._http("GET", self._account(path)), what)
            rows = _rows(answer, what)
            ids += [
                str(r["id"])
                for r in rows
                if isinstance(r, dict) and r.get("name") == wanted and r.get("id")
            ]
            pages = _pages(answer, rows, 100, page)
            page += 1
        for app_id in ids:
            path = "/containers/applications/%s" % urllib.parse.quote(app_id)
            _ok(self._http("DELETE", self._account(path)), "the container application delete")
        return None if ids else GONE

    def _company_queues(self, company: Target) -> list[dict[str, Any]]:
        """The company's backup queue, its dead-letter queue and its forensics compaction queue as `{queue_id, consumers}`, matched by exact name."""
        names = {
            "backup-replicate-%s" % company.name,
            "backup-replicate-%s-dlq" % company.name,
            "forensics-compact-%s" % company.name,
        }
        what = "the queue listing"
        found: list[dict[str, Any]] = []
        page, pages = 1, 1
        while page <= pages:
            answer = _ok(
                self._http("GET", self._account("/queues?per_page=100&page=%d" % page)), what
            )
            rows = _rows(answer, what)
            for row in rows:
                if isinstance(row, dict) and row.get("queue_name") in names and row.get("queue_id"):
                    consumers = row.get("consumers")
                    found.append(
                        {
                            "queue_id": str(row["queue_id"]),
                            "consumers": [c for c in consumers if isinstance(c, dict)]
                            if isinstance(consumers, list)
                            else [],
                        }
                    )
            pages = _pages(answer, rows, 100, page)
            page += 1
        return found

    def _drop_routes(self, company: Target) -> str | None:
        """Delete every Worker Route of the product zone whose script is one of the company's Workers; `GONE` when none is left."""
        what = "the zone listing"
        zones = _rows(
            _ok(self._http("GET", "/zones?name=%s" % urllib.parse.quote(PRODUCT_DOMAIN)), what),
            what,
        )
        if len(zones) != 1 or not isinstance(zones[0], Mapping) or not zones[0].get("id"):
            raise LifecycleError("the product zone was found %d times, not once" % len(zones))
        base = "/zones/%s/workers/routes" % urllib.parse.quote(str(zones[0]["id"]))
        what = "the zone route listing"
        scripts = {worker for _label, worker in worker_names(company)}
        owned = [
            str(r["id"])
            for r in _rows(_ok(self._http("GET", base), what), what)
            if isinstance(r, Mapping) and r.get("script") in scripts and r.get("id")
        ]
        if not owned:
            return GONE
        for route_id in owned:
            path = "%s/%s" % (base, urllib.parse.quote(route_id))
            _ok(self._http("DELETE", path), "the zone route delete")
        return None

    def drop_lookup(self, company: Target) -> None:
        def step() -> None:
            domains = [d for d in self._lookup_domains(company) if d]
            if not domains:
                raise LifecycleError(
                    "the lookup domain of company %s is unknown; name it so its entry can be deleted"
                    % company.id
                )
            for domain in domains:
                rc, failed = self._lookup_delete(domain)
                if failed:
                    raise LifecycleError("the lookup entry could not be deleted (%s)" % failed)
                if rc != 0:
                    raise LifecycleError("the lookup delete exited %d" % rc)

        self._do("drop lookup", company.id, step)

    def _lookup_delete(self, domain: str) -> tuple[int, str]:
        """(wrangler rc, refusal type); a refusal's text quotes the domain, so only its type leaves."""
        try:
            if self._lookup_run is None:
                return enterprise_lookup.delete(domain, self._lookup_namespace), ""
            return enterprise_lookup.delete(domain, self._lookup_namespace, self._lookup_run), ""
        except enterprise_lookup.LookupRefusedError as exc:
            failed = type(exc).__name__
        return 1, failed

    def revoke_tokens(self, company: Target) -> None:
        names = {
            backup_token_name(company),
            configs_token_name(company),
            audit_token_name(company),
            # Minted only when the region has a forensics store; revoked whenever it exists, so it never outlives the company.
            forensics_token_name(company),
        }
        token_http = self._token_http

        def step() -> str | None:
            if token_http is None:
                raise LifecycleError(
                    "CF_MANAGEMENT_TOKEN is not set (bound by --profile %s); the company tokens are user-level, so the account token cannot list them"
                    % secrets.MINT_PROFILE
                )
            stale: list[str] = []
            page, pages = 1, 1
            while page <= pages:
                what = "the token listing"
                path = "/user/tokens?page=%d&per_page=50" % page
                answer = _ok(token_http("GET", path), what)
                rows = _rows(answer, what)
                stale += [
                    str(r["id"])
                    for r in rows
                    if isinstance(r, dict) and r.get("name") in names and r.get("id")
                ]
                pages = _pages(answer, rows, 50, page)
                page += 1
            for token_id in stale:
                _ok(token_http("DELETE", "/user/tokens/%s" % token_id), "the token delete")
            return None if stale else GONE

        self._do("revoke backup token", company.id, step)

    def delete_mail_user(self, company: Target) -> None:
        aws = self._aws

        def step() -> str | None:
            if aws is None:
                raise LifecycleError(
                    "AWS_ACCESS_KEY_ID is not set (bound by --profile %s); without it the mail user of the company stays at Amazon with a live key"
                    % secrets.MINT_PROFILE
                )
            gone = not secrets.delete_ses_user(aws, "rediacc-ses-%s" % company.id)
            return GONE if gone else None

        self._do("delete mail user", company.id, step)

    def delete_bucket(self, company: Target, bucket: str) -> None:
        if bucket not in company.buckets:
            raise LifecycleError(
                "refusing to delete a name that is not a bucket of company %s" % company.id
            )
        kind = bucket.split("-", 1)[0]

        def step() -> str | None:
            s3 = _bucket_s3(self._s3, self._company_s3, company, bucket)
            keys = list_keys(s3, bucket)
            if keys is None:
                return GONE
            for index, key in enumerate(keys):
                status, _body = s3("DELETE", _object_path(bucket, key))
                if status not in S3_DELETED:
                    raise LifecycleError(
                        "deleting an object answered HTTP %d; %d of %d objects deleted"
                        % (status, index, len(keys))
                    )
            extra = (
                ("%s: %s" % (JURISDICTION_HEADER, self._jurisdiction),)
                if self._jurisdiction
                else ()
            )
            path = self._account("/r2/buckets/%s" % urllib.parse.quote(bucket))
            _ok(self._http("DELETE", path, None, extra), "the bucket delete")
            return None

        self._do("delete %s bucket" % kind, company.id, step)

    def delete_d1(self, company: Target) -> None:
        name = d1_name(company)

        def step() -> str | None:
            what = "the D1 listing"
            uuids: list[str] = []
            page, pages = 1, 1
            while page <= pages:
                query = urllib.parse.urlencode({"name": name, "per_page": 100, "page": page})
                answer = _ok(self._http("GET", self._account("/d1/database?%s" % query)), what)
                rows = _rows(answer, what)
                # The name filter matches substrings, so only an exact name is this company's database.
                uuids += [
                    str(r["uuid"])
                    for r in rows
                    if isinstance(r, dict) and r.get("name") == name and r.get("uuid")
                ]
                pages = _pages(answer, rows, 100, page)
                page += 1
            for uuid in uuids:
                _ok(self._http("DELETE", self._account("/d1/database/%s" % uuid)), "the D1 delete")
            return None if uuids else GONE

        self._do("delete d1", company.id, step)

    def delete_secret(self, name: str) -> None:
        company_id = name.split("_", 1)[0] if secrets.STORE_NAME.fullmatch(name) else "?"

        def step() -> str | None:
            return None if self._secrets.delete(name) else GONE

        self._do("delete secret %s" % name, company_id, step)


# --- live transports -------------------------------------------------------------------


def live_wrangler(
    cwd: Path,
    env: Mapping[str, str],
    *,
    runner: Callable[..., Any] = subprocess.run,
    require: Callable[..., Any] = wrangler_mod.require,
) -> Wrangler:
    """A wrangler runner in `cwd` (a worker directory with the pinned install) under `env` (`cf_auth.wrangler_env`). Both streams are captured and dropped: wrangler prints the database name and a pre-signed URL."""
    require(cwd, env)

    def run(argv: list[str]) -> int:
        proc = runner(argv, cwd=cwd, env=dict(env), capture_output=True, text=True, check=False)
        return int(proc.returncode)

    return run


def _curl_quote(value: str) -> str:
    """`value` escaped for a double-quoted curl config parameter."""
    return value.replace("\\", "\\\\").replace('"', '\\"')


def r2_s3(
    endpoint: str, key_id: str, private_key: str, *, runner: Callable[..., Any] = subprocess.run
) -> S3:
    """SigV4-signed requests to R2's S3 endpoint (the `secrets.Company.backup_endpoint` shape); the credentials travel on curl's stdin, never argv."""
    base = endpoint.rstrip("/")
    if any(c in value for value in (key_id, private_key) for c in "\r\n"):
        raise LifecycleError("an R2 S3 credential holds a line break; it cannot ride curl's config")
    config = ('user = "%s:%s"\n' % (_curl_quote(key_id), _curl_quote(private_key))).encode()

    def call(method: str, path: str) -> tuple[int, bytes]:
        proc = runner(
            [
                *("curl", "-sS", "-X", method, "--aws-sigv4", "aws:amz:auto:s3"),
                *("-K", "-", "-w", "\n%{http_code}", "%s/%s" % (base, path)),
            ],
            input=config,
            capture_output=True,
            check=False,
        )
        if proc.returncode != 0:
            raise LifecycleError(
                "an R2 request failed (curl exit %d); its output is withheld" % proc.returncode
            )
        body, _, status = bytes(proc.stdout).rpartition(b"\n")
        return (int(status) if status.isdigit() else 0), body

    return call


def r2_s3_from_env(endpoint: str, env: Mapping[str, str] | None = None) -> S3:
    """`r2_s3` with the shared R2 S3 pair read by name from `env`. That pair is scoped to the releases bucket and configs-bench, so it does not reach a company's `backups-<name>` bucket: that one is read with the company's own key from the enterprise store."""
    source = os.environ if env is None else env
    missing = [n for n in R2_ENV_NAMES if not source.get(n)]
    if missing:
        raise LifecycleError("missing R2 S3 credentials: %s" % ", ".join(missing))
    return r2_s3(endpoint, source[R2_ENV_NAMES[0]], source[R2_ENV_NAMES[1]])


def cloudflare_http(headers: list[str]) -> Http:
    """The live API transport over `cf_auth.curl_json`, which moves the auth headers to curl's stdin. A failure names the method only, because the path carries the company label."""

    def http(
        method: str, path: str, body: str | None = None, extra_headers: Sequence[str] = ()
    ) -> dict:
        argv_headers = [*headers]
        for header in extra_headers:
            argv_headers += ["-H", header]
        try:
            return cf_auth.curl_json(method, cf_auth.CF_API_BASE + path, argv_headers, body)
        except cf_auth.CfAuthError:
            pass
        raise LifecycleError("a Cloudflare %s request failed" % method)

    return http
