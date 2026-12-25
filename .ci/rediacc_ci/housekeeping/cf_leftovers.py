"""Report-only listing of Cloudflare leftovers that no PR cleanup owns.

PLAN-cloudflare-spend-guard T7, widened for PLAN-product-domain-rename L11. Every listing is a GET, nothing is deleted or changed:

  script     a Workers script no deploy target owns and not a PR preview (`pr-<n>`, or the word-named `pv-<w>-<w>-<w>` and its `-signer`, which the PR-close cleanup and `cleanup_versions` Phase 5b own)
  d1         a D1 database matching `edge-*`, `*-bench` or the jurisdictional `*-bench-j` that no deploy target owns
  route      a Workers route in any zone whose script is absent from the account, or that names no script
  domain     a Workers custom domain whose service is absent from the account
  bucket     an R2 bucket, in the default jurisdiction or in `eu`, that no deploy target owns
  queue      a Queue no deploy target owns
  container  a container application whose Durable Object namespace belongs to no owned Worker, or to no Worker at all
  do         a Durable Object namespace whose Worker no deploy target owns
  pages      a Pages project no deploy target owns

Each row carries the object's id, `referenced:` (the tracked config files that still name it: `workers/*/wrangler*.toml`, `private/account/wrangler*.toml`, regions.json and `.ci/config/**`, the retired-terms record excepted, since naming a retired name is its job) and `bound:` (the custom domains, routes, service, D1, R2 and queue bindings of other Workers, and the queue producers and consumers that still point at it). A referenced or bound leftover is not safe to delete as it stands; `rediacc_ci.housekeeping.cf_retire` is the path that deletes, and it refuses both.

Masking (agent/plans/PLAN-enterprise-isolation.md, N2): the housekeeping log is public, and an Enterprise company's Workers, routes and hosts carry its name and are named by no tracked config, so every one of them would print here as a leftover. Each printed line goes through `rediacc_ci.quality.enterprise_leak.Masker`, which turns a company label into `<company-N>` and leaves every public name as it is; a company-shaped leftover says so in its line, since the control database, not a wrangler config, accounts for it. `--unmasked` prints real names for a local run and is refused under `GITHUB_ACTIONS`; a masker that cannot be built is exit 1, the same as an unreadable listing.

THE CARRYING SET IS THE DEPLOY INVENTORY (agent/plans/PLAN-cloud-inventory.md, DI4). An object is carried when a target of `.ci/config/cloud-inventory.json` owns it, as `cf_inventory.targets()` resolves it: the regions.json fields of each shared region and bench, the Workers, D1, buckets, queues, Durable Object namespaces and containers of the wrangler configs each row names, and, for the gate and the report, every company of the production and bench control databases (`live_companies`, read through enterprise.registry; removed companies excluded). A config no row names carries nothing. The reverse direction is judged too: an object a target owns that the account lacks is `declared, not deployed` (a `dev` target excepted, since it never deploys there), printed and hashed by its alias for a company object, so no company label is printed or hashed.

WAITING FOR A RELEASE. A new production object is declared on a branch and deployed only by the release that needs that branch green, so a declared object an `awaits_release` row of the inventory names exactly (kind and name, shape and 45-day limit in `cf_inventory`) is printed as `waits for the release until <date>` and is not red. The row excuses nothing else and cannot stay: it is red once expired, once its object is deployed (remove it, its work is done), with an `added_at` in the future, or when its object is not declared by shared regions alone, so a bench object cannot wait there.

THE OWNER REGISTRY (agent/plans/PLAN-cloud-inventory.md, INV2). An object a row of `.ci/config/cloud-inventory.json` carries (an exact name, or a name family such as `pr-<n>`) is owned and no leftover; a Worker the registry carries owns its container applications and Durable Object namespaces, as a configured one does.

THE GATE, `--check` (check:ci-cf-inventory). Both directions, judged against the shrink-only baseline `.ci/policy/cf-leftovers-baseline.json` (ids hash kind and name, so the file names nothing; `directions` lists the rule directions it holds): red on a finding of a held direction the baseline does not hold, on a held id that is gone (drain it with `--check --write-baseline`, which never adds an id to a held direction and seeds a direction only on its first write), on a direction no baseline holds yet, and on an exact registry row of a reapable class past its TTL (reap it, or `cf_inventory forget` it when the object is gone), and on an `awaits_release` row that may not wait. An unreadable listing, inventory, company listing or baseline, or credentials the store cannot supply, is UNCHECKED, exit 2; a listing with no Worker is CANNOT RUN, exit 1; neither is ever green.

WHERE THE CREDENTIALS COME FROM UNDER `--check`. The environment first; when either is unset, the gate hydrates itself through `rediacc_ci.core.bws_env` from the `cf-inventory` profile (the read-only CLOUDFLARE_INVENTORY_TOKEN the rotation tool mints as `cf-inventory-read`, bound as CLOUDFLARE_API_TOKEN), and from `deploy-workers` when the store cannot supply that one, because the ci-runner passes a gate no secret and a `${{ }}` env entry never reaches a local run. A machine with no bws token or no bws CLI cannot judge anything, so that one case is CANNOT RUN, exit 77, which the runner counts as blocked (scripts/ci-runner/pool.ts CANNOT_RUN) rather than red: an exit 2 there would stop every token-less ci:quick at the network preflight. A token the store refuses, or neither profile supplying both names, stays exit 2. In CI (ci-quality.yml, quality-security: the full gate on push and schedule, the read-only variant on a pull request from this repository; the token is same-repo in .ci/config/bws-pr-path.json) the step's environment carries the inventory token from bws-secrets and no store is asked.

Exit status of the report: 0 whatever was found (a finding is a report line, never a failure). 1 when a listing could not be read or the environment is incomplete: an unreadable listing printed as "nothing found" is the vacuity this report must not have. The gate: 0 green, 1 red, 2 unchecked.

Usage: PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_leftovers [--unmasked]
       PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_leftovers --check [--write-baseline] [--baseline PATH]
       PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_leftovers --check --read-only [--baseline PATH]

THE READ-ONLY VARIANT, `--check --read-only` (check:ci-cf-inventory-readonly, the pull-request step; operator ruling ASKED:2026-11-29T09:59Z "keep it local for reading & deletion and make it readonly on prs"). It judges the same two directions with the read-only inventory token and nothing else: it refuses `--write-baseline` and `--unmasked`, hydrates only the `cf-inventory` profile (never the write-capable deploy-workers token), and while it runs every request other than a GET raises, so no delete or prune path is reachable. Company names stay masked, as under every `--check`.
Environment: CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID. The token is sent in a header only and never printed.
"""

from __future__ import annotations

import dataclasses
import fnmatch
import hashlib
import importlib
import json
import math
import os
import pathlib
import re
import secrets
import sys
import time
import tomllib
import urllib.error
import urllib.parse
from typing import TYPE_CHECKING

from rediacc_ci import log, paths, policy_paths
from rediacc_ci.core import https
from rediacc_ci.deploy import preview_name
from rediacc_ci.housekeeping import cf_inventory
from rediacc_ci.quality import enterprise_leak as leak
from rediacc_ci.quality import shrink_only
from rediacc_ci.well_known import CF_API_BASE

if TYPE_CHECKING:
    import datetime

# `*-bench-j` and `*-bench-*-j` are the bench databases created under a jurisdiction (`account-bench-j`, `control-bench-eu-j`).
D1_PATTERNS = ("edge-*", "*-bench", "*-bench-j", "*-bench-*-j")
CONFIG_GLOBS = ("workers/*/wrangler*.toml", "private/account/wrangler*.toml")
# The tracked files whose naming an object counts as a reference: the deploy configs, templates included (a template naming an object still deploys it), regions.json and .ci/config. The retired-terms record names retired objects by design, so it is no reference.
REF_GLOBS = ("workers/*/wrangler*.toml", "private/account/wrangler*.toml", "regions.json")
REF_DIR = ".ci/config"
REF_EXCLUDE = frozenset({".ci/config/retired-terms.json"})
REF_MAX_BYTES = 4 << 20
R2_JURISDICTIONS = ("default", "eu")
R2_JURISDICTION_HEADER = "cf-r2-jurisdiction"
PAGE = 100


class CfError(Exception):
    """A Cloudflare call that failed, a read or a DELETE; the message names the path and Cloudflare's own errors."""

    def __init__(
        self,
        message: str,
        status: int | None = None,
        retry_after: float | None = None,
        dropped: bool = False,
    ):
        super().__init__(message)
        self.status = status
        self.retry_after = retry_after
        # The connection broke: no answer of any status arrived.
        self.dropped = dropped


WORKER_DOMAIN_PATH = "/workers/domains/"
RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})
RETRY_PAUSES_S = (2.0, 5.0, 15.0)
# A throttle (429) backs off longer than a 5xx: twice the step, never less than the server's Retry-After (capped), plus jitter.
THROTTLE_FACTOR = 2.0
RETRY_AFTER_CAP_S = 120.0
JITTER_FRACTION = 0.25


def retry_after_s(raw: str | None) -> float | None:
    """The seconds a `Retry-After` header asks for (the delta-seconds form), or None when absent or not a number."""
    if raw is None:
        return None
    try:
        value = float(str(raw).strip())
    except ValueError:
        return None
    if not math.isfinite(value):
        return None
    return min(max(value, 0.0), RETRY_AFTER_CAP_S)


def backoff_s(exc: CfError, pause: float) -> float:
    """The seconds to wait before retrying `exc`: `pause` for a 5xx, a longer jittered wait for a 429 that honours Retry-After."""
    if exc.status != 429:
        return pause
    base = max(pause * THROTTLE_FACTOR, exc.retry_after or 0.0)
    return base + secrets.SystemRandom().uniform(0.0, base * JITTER_FRACTION)


def request(method: str, path: str, token: str, jurisdiction: str | None = None) -> dict:
    """`_request_once`, retried after a pause on a rate limit or a 5xx (Cloudflare throttles a bucket emptied many calls at a time, and its 429 page is not JSON), and a GET also when its connection broke before an answer. Every other failure raises at once. A DELETE retried after a 5xx may find its first attempt took effect (the gateway answered, the origin acted), so a 404 on such a retry reads as already deleted; a 429 was never processed and gets no such reading."""
    server_error_seen = False
    for pause in RETRY_PAUSES_S:
        try:
            return _request_once(method, path, token, jurisdiction)
        except CfError as exc:
            # No status: the connection broke before an answer. Only a GET is asked again, since nobody knows whether a write arrived.
            if exc.status not in RETRY_STATUSES and not (exc.dropped and method == "GET"):
                if method == "DELETE" and exc.status == 404 and server_error_seen:
                    return {"success": True, "result": None}
                raise
            server_error_seen = server_error_seen or exc.status not in (429, None)
            time.sleep(backoff_s(exc, pause))
    try:
        return _request_once(method, path, token, jurisdiction)
    except CfError as exc:
        if method == "DELETE" and exc.status == 404 and server_error_seen:
            return {"success": True, "result": None}
        raise


# Set by `main` for the length of a `--check --read-only` run: every request that is not a GET then raises before any socket is opened.
_RUN = {"read_only": False}


def _request_once(method: str, path: str, token: str, jurisdiction: str | None = None) -> dict:
    """One API call, returning the decoded body (a synthetic `{"success": True, "result": None}` for a Worker custom-domain DELETE that answers 2xx with an empty body) and raising CfError on any failure. The only network call here; `cf_retire` sends its DELETEs through it. `jurisdiction` sets the `cf-r2-jurisdiction` header an R2 call needs to see an `eu` bucket."""
    if _RUN["read_only"] and method != "GET":
        raise CfError("%s %s: refused, this run is read-only" % (method, path))
    retry_after = None
    headers = {"Authorization": "Bearer " + token}
    if jurisdiction is not None:
        headers[R2_JURISDICTION_HEADER] = jurisdiction
    try:
        req = https.build_request(CF_API_BASE + path, headers=headers, method=method)
        with https.urlopen(req, timeout=30) as resp:
            raw = resp.read()
            status = getattr(resp, "status", None)
            if status is None:
                raise CfError("%s %s: response carries no HTTP status" % (method, path))
    except urllib.error.HTTPError as exc:
        status = exc.code
        retry_after = retry_after_s(exc.headers.get("Retry-After") if exc.headers else None)
        try:
            raw = exc.read()
        except OSError as read_exc:
            raise CfError(
                "%s %s: HTTP %s, body unreadable: %s" % (method, path, exc.code, read_exc)
            ) from None
        finally:
            exc.close()
    except OSError as exc:
        # URLError, a timeout and a connection reset while reading the body are all OSErrors.
        raise CfError("%s %s: %s" % (method, path, exc), dropped=True) from None
    else:
        # The Worker custom-domain DELETE answers 200 with an empty body; that is success, not a garbled answer. Every other path keeps the JSON rule, so an empty answer there is still a failure.
        if (
            method == "DELETE"
            and WORKER_DOMAIN_PATH in path
            and 200 <= status < 300
            and not raw.strip()
        ):
            return {"success": True, "result": None}
    try:
        body = json.loads(raw)
    except ValueError:
        raise CfError(
            "%s %s: non-JSON answer (HTTP %s)" % (method, path, status), status, retry_after
        ) from None
    if not isinstance(body, dict) or body.get("success") is not True:
        errors = body.get("errors") if isinstance(body, dict) else None
        raise CfError("%s %s: %s" % (method, path, json.dumps(errors)), status, retry_after)
    return body


def fetch(path: str, token: str, jurisdiction: str | None = None) -> dict:
    """GET one API path (see `request`)."""
    return request("GET", path, token, jurisdiction)


def _get(get, path: str, token: str, jurisdiction: str | None = None) -> dict:
    """Call a `get` that may be a two-argument fake: the jurisdiction is passed only when one is set."""
    if jurisdiction is None:
        return get(path, token)
    return get(path, token, jurisdiction=jurisdiction)


def listing(path: str, token: str, get=fetch) -> list:
    """Every `result` item of a paginated path (`per_page` and `page` appended)."""
    sep = "&" if "?" in path else "?"
    items: list = []
    page = 1
    while True:
        body = get("%s%sper_page=%d&page=%d" % (path, sep, PAGE, page), token)
        chunk = body.get("result") or []
        items.extend(chunk)
        info = body.get("result_info") or {}
        total_pages = info.get("total_pages")
        if total_pages is not None:
            if page >= total_pages:
                break
        elif len(chunk) < PAGE:
            break
        page += 1
    return items


def _dbs(node, dbs: set) -> None:
    if isinstance(node, dict):
        db = node.get("database_name")
        if isinstance(db, str):
            dbs.add(db)
        for value in node.values():
            _dbs(value, dbs)
    elif isinstance(node, list):
        for value in node:
            _dbs(value, dbs)


def configured(root) -> tuple[set, set]:
    """(Worker names, D1 database names) the repo's wrangler configs declare, `[env.*]` blocks included."""
    scripts: set = set()
    dbs: set = set()
    # A template carries bare @@ placeholders and is not TOML until rendered, so it is not a config: a tree holding only templates is as empty as one holding nothing.
    files = sorted({p for g in CONFIG_GLOBS for p in root.glob(g) if ".template." not in p.name})
    if not files:
        raise CfError("no wrangler config found under %s" % root)
    for path in files:
        try:
            data = tomllib.loads(path.read_text(encoding="utf-8"))
        except (tomllib.TOMLDecodeError, OSError) as exc:
            raise CfError("%s cannot be read: %s" % (path, exc)) from None
        top = data.get("name")
        if isinstance(top, str):
            scripts.add(top)
        for env in (data.get("env") or {}).values():
            if isinstance(env, dict) and isinstance(env.get("name"), str):
                scripts.add(env["name"])
        _dbs(data, dbs)
    return scripts, dbs


def _strings(node, out: set) -> None:
    if isinstance(node, str):
        out.add(node)
    elif isinstance(node, dict):
        for value in node.values():
            _strings(value, out)
    elif isinstance(node, list):
        for value in node:
            _strings(value, out)


def declared(root) -> set:
    """Every string a deploy config carries: each non-template wrangler config's values and regions.json's. An object whose name is among them is one the repo deploys."""
    out: set = set()
    files = sorted({p for g in CONFIG_GLOBS for p in root.glob(g) if ".template." not in p.name})
    for path in files:
        try:
            _strings(tomllib.loads(path.read_text(encoding="utf-8")), out)
        except (tomllib.TOMLDecodeError, OSError) as exc:
            raise CfError("%s cannot be read: %s" % (path, exc)) from None
    regions = root / "regions.json"
    if regions.is_file():
        try:
            _strings(json.loads(regions.read_text(encoding="utf-8")), out)
        except (ValueError, OSError) as exc:
            raise CfError("%s cannot be read: %s" % (regions, exc)) from None
    return out


def reference_texts(root) -> dict[str, str]:
    """The text of every file whose naming an object is a reference (REF_GLOBS and REF_DIR), keyed by repo-relative path."""
    files = {p for g in REF_GLOBS for p in root.glob(g)}
    ref_dir = root / REF_DIR
    if ref_dir.is_dir():
        files |= {p for p in ref_dir.rglob("*") if p.is_file()}
    texts: dict[str, str] = {}
    for path in sorted(files):
        rel = path.relative_to(root).as_posix()
        if rel in REF_EXCLUDE:
            continue
        try:
            if path.stat().st_size > REF_MAX_BYTES:
                raise CfError("%s is over %d bytes and cannot be searched" % (rel, REF_MAX_BYTES))
            texts[rel] = path.read_text(encoding="utf-8")
        except UnicodeDecodeError:
            continue
        except OSError as exc:
            raise CfError("%s cannot be read: %s" % (rel, exc)) from None
    return texts


def referenced_by(name: str, texts: dict[str, str], kind: str = "") -> list[str]:
    """The files of `texts` that name `name` as a whole token (a longer name that contains it does not count). A Pages project's name is often a plain word (`rediacc`), so for `pages` only the shapes that name a project count: `<name>.pages.dev`, `pages/projects/<name>` and `--project-name <name>`."""
    esc = re.escape(name)
    if kind == "pages":
        pat = re.compile(
            r"(?<![A-Za-z0-9_-])%s\.pages\.dev|pages/projects/%s(?![A-Za-z0-9_-])"
            r"|--project-name[= ]%s(?![A-Za-z0-9_-])" % (esc, esc, esc)
        )
    else:
        pat = re.compile(r"(?<![A-Za-z0-9_-])%s(?![A-Za-z0-9_-])" % esc)
    return [rel for rel, text in texts.items() if pat.search(text)]


_CURSOR_KEYS = frozenset({"next_page_token", "page_token", "cursor"})
_CONTINUATION_KEYS = _CURSOR_KEYS | {"next_cursor", "next", "next_page"}


def _is_zero(value: object) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value == 0


def _total_pages(body: dict, path: str = "listing") -> int:
    """The page count a listing names: `result_info.total_pages`, else `total_count` over `per_page`. A body with no `result_info` is the whole listing on one page (1); a `result_info` that names no usable count raises."""
    info = body.get("result_info")
    if info is None:
        return 1
    total = info.get("total_pages") if isinstance(info, dict) else None
    # An empty listing says so with a zero count (`total_pages: 0` or `total_count: 0`): one page, with nothing on it. A JSON `false` equals 0 in Python and is a malformed count, not an empty listing.
    if _is_zero(total) or (
        isinstance(info, dict) and total is None and _is_zero(info.get("total_count"))
    ):
        return 1
    # An unpaginated endpoint (no per_page, no page count, no continuation field) whose every stated item count (`count`, `total_count`) equals the number of items returned is a complete list.
    if (
        total is None
        and isinstance(info, dict)
        and "per_page" not in info
        and "page" not in info
        and not info.keys() & _CONTINUATION_KEYS
        and isinstance(body.get("result"), list)
    ):
        stated = [info[k] for k in ("count", "total_count") if info.get(k) is not None]
        if stated and all(
            isinstance(n, int) and not isinstance(n, bool) and n == len(body["result"])
            for n in stated
        ):
            return 1
    if (
        total is None
        and isinstance(info, dict)
        and info.get("total_count")
        and info.get("per_page")
    ):
        total = math.ceil(info["total_count"] / info["per_page"])
    if not isinstance(total, int) or isinstance(total, bool) or total < 1:
        raise CfError(
            "%s: result_info carries no usable total_pages, so the listing's end is unknown" % path
        )
    return total


def _is_cursor_info(info) -> bool:
    """A `result_info` object that is cursor pagination: it carries none of the count fields (`total_pages`, `total_count`, `count`, `page`) and is either empty (the end of the list, observed live) or names a cursor key (`next_page_token`, `page_token`, `cursor`). A bare `{"per_page": 20}` is neither, so `_total_pages` refuses it."""
    return (
        isinstance(info, dict)
        and not info.keys() & {"total_pages", "total_count", "count", "page"}
        and (not info or bool(info.keys() & _CURSOR_KEYS))
    )


def listing_by_page(path: str, token: str, get=fetch) -> list:
    """Every `result` item of a path that pages by `page` alone (Pages projects refuse `per_page`)."""
    sep = "&" if "?" in path else "?"
    items: list = []
    page = 1
    while True:
        body = get("%s%spage=%d" % (path, sep, page), token)
        items.extend(body.get("result") or [])
        if page >= _total_pages(body, path):
            return items
        page += 1


def followed(path: str, token: str, get=fetch) -> list:
    """Every `result` item of a path read plainly first (the containers listing documents no paging parameters): when its `result_info` says more pages remain, they are read with `page` alone. A body without `result_info` is the whole listing."""
    body = get(path, token)
    items = list(body.get("result") or [])
    sep = "&" if "?" in path else "?"
    if _is_cursor_info(body.get("result_info")):
        # Cursor pagination (the containers applications listing: `next_page_token` / `page_token` / `per_page`, and a bare `{}` observed live 2026-11-26): the listing ends where the response names no next token.
        seen: set = set()
        while True:
            token_next = body["result_info"].get("next_page_token")
            if not token_next:
                return items
            if not isinstance(token_next, str) or token_next in seen:
                raise CfError("%s: result_info.next_page_token repeats or is malformed" % path)
            seen.add(token_next)
            body = get(
                "%s%spage_token=%s" % (path, sep, urllib.parse.quote(token_next, safe="")), token
            )
            items.extend(body.get("result") or [])
            if not _is_cursor_info(body.get("result_info")):
                raise CfError("%s: a cursor page answered without cursor result_info" % path)
    for page in range(2, _total_pages(body, path) + 1):
        items.extend(get("%s%spage=%d" % (path, sep, page), token).get("result") or [])
    return items


def r2_buckets(account: str, token: str, get=fetch) -> list[dict]:
    """Every R2 bucket as {name, jurisdiction}, across R2_JURISDICTIONS: one listing per jurisdiction, since a listing without the header never shows an `eu` bucket."""
    out: list[dict] = []
    for jur in R2_JURISDICTIONS:
        header = None if jur == "default" else jur
        cursor, seen = "", set()
        while True:
            path = "/accounts/%s/r2/buckets?per_page=1000" % account
            if cursor:
                path += "&cursor=" + urllib.parse.quote(cursor, safe="")
            body = _get(get, path, token, header)
            result = body.get("result") or {}
            out.extend(
                {"name": b["name"], "jurisdiction": jur}
                for b in result.get("buckets") or []
                if isinstance(b, dict) and isinstance(b.get("name"), str)
            )
            cursor = (body.get("result_info") or {}).get("cursor") or ""
            if not cursor or cursor in seen:
                break
            seen.add(cursor)
    return out


@dataclasses.dataclass
class Inventory:
    """One read of every Cloudflare object class the leftover report and `cf_retire` judge."""

    scripts: list[str]
    bindings: dict[str, list[dict]]
    d1: list[dict]
    routes: list[tuple[str, str, dict]]
    domains: list[dict]
    buckets: list[dict]
    queues: list[dict]
    containers: list[dict]
    namespaces: list[dict]
    pages: list[dict]

    def bound(self) -> dict[tuple[str, str], set[tuple[str, str]]]:
        """(kind, target) -> {(binder, description)}: `service`, `d1` (uuid), `r2` (bucket), `queue` (name) from Worker bindings, `durable_object` (the Worker that owns the class, by `script_name` or by the bound namespace's Worker) from another Worker's Durable Object binding, `queue` from producers and consumers, `script` from custom domains and routes. The binder is the Worker that holds the binding, or the empty string for a host."""
        out: dict[tuple[str, str], set[tuple[str, str]]] = {}
        ns_script = {n.get("id"): n.get("script") for n in self.namespaces if isinstance(n, dict)}

        def add(key: tuple[str, str], text: str, who: str = "") -> None:
            out.setdefault(key, set()).add((who, text))

        for script, items in self.bindings.items():
            for b in items:
                kind = b.get("type")
                if kind == "service" and b.get("service"):
                    add(("service", b["service"]), "service binding of %s" % script, script)
                elif kind == "d1" and b.get("id"):
                    add(("d1", b["id"]), "d1 binding of %s" % script, script)
                elif kind == "r2_bucket" and b.get("bucket_name"):
                    add(("r2", b["bucket_name"]), "r2 binding of %s" % script, script)
                elif kind == "queue" and b.get("queue_name"):
                    add(("queue", b["queue_name"]), "queue binding of %s" % script, script)
                elif kind == "durable_object_namespace":
                    owner = b.get("script_name") or ns_script.get(b.get("namespace_id"))
                    if owner and owner != script:
                        add(
                            ("durable_object", owner),
                            "durable object binding of %s" % script,
                            script,
                        )
        for q in self.queues:
            for role in ("producers", "consumers"):
                for p in q.get(role) or []:
                    who = p.get("script") or p.get("service") if isinstance(p, dict) else None
                    if who:
                        add(("queue", q.get("queue_name", "")), "%s %s" % (role[:-1], who), who)
        for dom in self.domains:
            if dom.get("service"):
                add(("script", dom["service"]), "custom domain %s" % dom.get("hostname", "?"))
        for _zid, zname, route in self.routes:
            if route.get("script"):
                add(
                    ("script", route["script"]),
                    "route %s (zone %s)" % (route.get("pattern"), zname),
                )
        return out


def _worker_gone(exc: CfError) -> bool:
    """True when Cloudflare answered code 10007 ("This Worker does not exist") for a settings read."""
    return '"code": 10007' in str(exc)


def read_inventory(account: str, token: str, get=fetch, with_bindings: bool = True) -> Inventory:
    """Read every object class. Raises CfError when any listing cannot be read."""
    scripts = sorted(
        {
            s["id"]
            for s in listing("/accounts/%s/workers/scripts" % account, token, get)
            if isinstance(s, dict) and isinstance(s.get("id"), str)
        }
    )
    bindings: dict[str, list[dict]] = {}
    gone: set[str] = set()
    if with_bindings:
        for name in scripts:
            try:
                body = get("/accounts/%s/workers/scripts/%s/settings" % (account, name), token)
            except CfError as exc:
                if _worker_gone(exc):
                    # Deleted between the list and the read: it has no bindings to hide, and is no longer a Worker.
                    gone.add(name)
                    continue
                raise
            items = (body.get("result") or {}).get("bindings") or []
            bindings[name] = [b for b in items if isinstance(b, dict)]
    scripts = [n for n in scripts if n not in gone]
    routes: list[tuple[str, str, dict]] = []
    # Only this account's zones: a route in another account's zone may name a script that lives here and is not a leftover of this account.
    for zone in listing("/zones?account.id=%s" % account, token, get):
        owner = (zone.get("account") or {}).get("id")
        if owner is not None and owner != account:
            continue
        zid, zname = zone.get("id"), zone.get("name", "?")
        routes.extend(
            (zid, zname, r) for r in listing("/zones/%s/workers/routes" % zid, token, get)
        )
    containers = followed("/accounts/%s/containers/applications" % account, token, get)
    return Inventory(
        scripts=scripts,
        bindings=bindings,
        d1=[
            d
            for d in listing("/accounts/%s/d1/database" % account, token, get)
            if isinstance(d, dict)
        ],
        routes=routes,
        domains=listing("/accounts/%s/workers/domains" % account, token, get),
        buckets=r2_buckets(account, token, get),
        queues=listing("/accounts/%s/queues" % account, token, get),
        containers=[c for c in containers if isinstance(c, dict)],
        namespaces=listing("/accounts/%s/workers/durable_objects/namespaces" % account, token, get),
        pages=listing_by_page("/accounts/%s/pages/projects" % account, token, get),
    )


def _row_detail(base: str, oid, name: str, texts: dict[str, str], bound, kind: str = "") -> str:
    refs = referenced_by(name, texts, kind)
    return "%s; id %s; referenced: %s; bound: %s" % (
        base,
        oid or "?",
        ", ".join(refs) if refs else "no",
        ", ".join(sorted(text for _who, text in bound)) if bound else "no",
    )


def registry_rows(root) -> list[cf_inventory.Row]:
    """The owner registry of ROOT (.ci/config/cloud-inventory.json), or no rows when ROOT has none; a registry that exists and does not parse raises CfError."""
    path = cf_inventory.inventory_path(root)
    if not path.exists():
        return []
    try:
        return cf_inventory.resources(cf_inventory.load(path))
    except cf_inventory.InventoryError as exc:
        raise CfError("the owner registry cannot be read: %s" % exc) from None


def _registered(rows: list[cf_inventory.Row], kind: str, name: str) -> bool:
    return any(row.matches(kind, name) for row in rows)


def resolved_targets(root, companies=None) -> list[cf_inventory.Resolved]:
    """The deploy inventory's targets with their owned objects (`cf_inventory.targets`), the carrying set of both directions; an inventory that cannot be read or resolved raises CfError."""
    try:
        return cf_inventory.targets(root, companies=companies)
    except cf_inventory.InventoryError as exc:
        raise CfError("the deploy inventory cannot be resolved: %s" % exc) from None


def carried_objects(resolved: list[cf_inventory.Resolved]) -> set[tuple[str, str]]:
    return {obj for t in resolved for obj in t.resources}


def find_leftovers(
    root,
    account: str,
    token: str,
    get=fetch,
    scanned: dict | None = None,
    registry: list[cf_inventory.Row] | None = None,
    inventory: Inventory | None = None,
    targets: list[cf_inventory.Resolved] | None = None,
) -> list[tuple[str, str, str]]:
    """Every (kind, name, detail) leftover: an object neither a resolved deploy target (`cf_inventory.targets()`, which reads regions.json, the wrangler configs each row names and, when the caller expanded it, the company family) nor a row of the owner registry carries (agent/plans/PLAN-cloud-inventory.md, INV2 and DI4). Raises CfError when any listing cannot be read."""
    carried = carried_objects(resolved_targets(root) if targets is None else targets)
    known_scripts = {n for k, n in carried if k == "script"}
    known_dbs = {n for k, n in carried if k == "d1"}
    names = {n for k, n in carried if k in ("bucket", "queue", "pages")}
    texts = reference_texts(root)
    rows = registry_rows(root) if registry is None else registry
    inv = inventory if inventory is not None else read_inventory(account, token, get)
    # A Worker the registry carries owns its container applications and Durable Object namespaces, the same as a configured one.
    known_scripts = known_scripts | {s for s in inv.scripts if _registered(rows, "script", s)}
    bound = inv.bound()
    live_set = set(inv.scripts)
    counts = {
        "scripts": len(live_set),
        "d1": len(inv.d1),
        "routes": len(inv.routes),
        "domains": len(inv.domains),
        "buckets": len(inv.buckets),
        "queues": len(inv.queues),
        "containers": len(inv.containers),
        "do": len(inv.namespaces),
        "pages": len(inv.pages),
    }
    out: list[tuple[str, str, str]] = []

    out.extend(
        (
            "script",
            name,
            _row_detail(
                "named by no wrangler config",
                name,
                name,
                texts,
                bound.get(("script", name), set()) | bound.get(("service", name), set()),
            ),
        )
        for name in sorted(live_set)
        if name not in known_scripts and not preview_name.is_preview_worker(name)
    )

    for db in inv.d1:
        name = db.get("name", "")
        if _registered(rows, "d1", name):
            continue
        if any(fnmatch.fnmatchcase(name, pat) for pat in D1_PATTERNS) and name not in known_dbs:
            out.append(("d1", name, "bound by no wrangler config (uuid %s)" % db.get("uuid", "?")))

    for _zid, zname, route in inv.routes:
        script = route.get("script")
        pattern = route.get("pattern", "?")
        if not script:
            out.append(("route", pattern, "zone %s: names no script" % zname))
        elif script not in live_set:
            out.append(("route", pattern, "zone %s: script %s does not exist" % (zname, script)))

    for dom in inv.domains:
        service = dom.get("service")
        if service not in live_set:
            out.append(("domain", dom.get("hostname", "?"), "service %s does not exist" % service))

    for b in inv.buckets:
        if b["name"] not in names and not _registered(rows, "bucket", b["name"]):
            base = "jurisdiction %s, carried by no deploy config" % b["jurisdiction"]
            out.append(
                (
                    "bucket",
                    b["name"],
                    _row_detail(base, b["name"], b["name"], texts, bound.get(("r2", b["name"]))),
                )
            )

    for q in inv.queues:
        name = q.get("queue_name", "?")
        if name not in names and not _registered(rows, "queue", name):
            out.append(
                (
                    "queue",
                    name,
                    _row_detail(
                        "carried by no wrangler config",
                        q.get("queue_id"),
                        name,
                        texts,
                        bound.get(("queue", name)),
                    ),
                )
            )

    ns_script = {n.get("id"): n.get("script") for n in inv.namespaces}
    for app in inv.containers:
        name = app.get("name", "?")
        if _registered(rows, "container", name):
            continue
        ns = (app.get("durable_objects") or {}).get("namespace_id")
        script = ns_script.get(ns)
        if script is None:
            base = "its Durable Object namespace %s exists no more" % ns
        elif script not in known_scripts:
            base = "its Worker %s is named by no wrangler config" % script
        else:
            continue
        out.append(("container", name, _row_detail(base, app.get("id"), name, texts, None)))

    for n in inv.namespaces:
        script = n.get("script")
        if script not in known_scripts and not _registered(rows, "do", n.get("name", "")):
            base = "class %s of Worker %s, named by no wrangler config" % (n.get("class"), script)
            out.append(
                (
                    "do",
                    n.get("name", "?"),
                    _row_detail(base, n.get("id"), n.get("name", "?"), texts, None),
                )
            )

    for proj in inv.pages:
        name = proj.get("name", "?")
        if name not in names and not _registered(rows, "pages", name):
            base = "domains %s" % (", ".join(proj.get("domains") or []) or "none")
            out.append(
                ("pages", name, _row_detail(base, proj.get("id"), name, texts, None, "pages"))
            )

    if scanned is not None:
        scanned.update(counts)
    return out


# A `dev` target's config never reaches the production account (workers/proxy/wrangler.dev.toml, private/account/wrangler.toml), so its objects being absent there is no finding; a dev object that IS live is still carried.
NEVER_DEPLOYED = frozenset({"dev"})


def declared_not_deployed(
    resolved: list[cf_inventory.Resolved], inv: Inventory
) -> list[tuple[str, str, str]]:
    """Every (target id, kind, shown name) a resolved target owns that the account does not hold: the inventory-to-live direction (DI4). A company object is shown, and hashed into a baseline id, by its alias (`<company:<key>>` in place of the label), never by its name."""
    from_live = live_objects(inv)
    out: list[tuple[str, str, str]] = []
    for target in resolved:
        if target.kind in NEVER_DEPLOYED:
            continue
        for kind, name in sorted(target.resources):
            if (kind, name) not in from_live:
                out.append((target.id, kind, target.aliases.get((kind, name), name)))
    return out


BASELINE_REL = policy_paths.policy_rel("cf-leftovers-baseline.json")
DIRECTIONS = ("leftover", "declared")
GATE = "check:ci-cf-inventory"
BASELINE_REASON = (
    "BLOCKER: the Cloudflare leftovers that existed when check:ci-cf-inventory landed "
    "(agent/plans/PLAN-cloud-inventory.md INV2); INV4 triages each one, deletes the test ones "
    "through the reaper and registers the real ones, which drains this file to empty."
)
BASELINE_COMMENT = [
    "Shrink-only baseline of check:ci-cf-inventory (rediacc_ci.housekeeping.cf_leftovers --check;",
    "agent/plans/PLAN-cloud-inventory.md INV2 and DI4). Each id is the first 16 hex digits of",
    "sha256(kind NUL name): a leftover's kind, or `declared:<kind>` for an object a deploy target owns",
    "that the account lacks (a company object hashed by its alias, never its name), so no name is",
    "written here. `directions` lists the rule directions this file holds. A new id of a held direction",
    "is red; a held id that is gone is red until `--check --write-baseline` drains it, and that write",
    "adds ids only for a direction the file does not hold yet (its first run seeds it). INV4 drains it.",
]


def leftover_id(kind: str, name: str) -> str:
    """The baseline id of a finding: a hash of its kind and name, so the tracked baseline names nothing."""
    return hashlib.sha256(("%s\0%s" % (kind, name)).encode("utf-8")).hexdigest()[:16]


def live_objects(inv: Inventory) -> set[tuple[str, str]]:
    """Every (kind, name) the account holds, in the registry's kinds."""
    out: set[tuple[str, str]] = {("script", s) for s in inv.scripts}
    out |= {("d1", d.get("name", "")) for d in inv.d1}
    out |= {("bucket", b["name"]) for b in inv.buckets}
    out |= {("queue", q.get("queue_name", "")) for q in inv.queues}
    out |= {("container", c.get("name", "")) for c in inv.containers}
    out |= {("do", n.get("name", "")) for n in inv.namespaces}
    out |= {("pages", p.get("name", "")) for p in inv.pages}
    return out


@dataclasses.dataclass
class Baseline:
    """{id: kind} of the held findings, and the rule directions the file holds."""

    ids: dict[str, str]
    directions: list[str]


def direction_of(kind: str) -> str:
    return "declared" if kind.startswith("declared:") else "leftover"


def read_baseline(path) -> Baseline | None:
    """The baseline at PATH, or None when there is none yet. A file without `directions` holds the leftover direction (INV2's seed)."""
    if not path.exists():
        return None
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        ids = {str(e["id"]): str(e["kind"]) for e in doc["ids"]}
        directions = [str(d) for d in doc.get("directions", ["leftover"])]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise CfError("%s cannot be read: %s" % (path, exc)) from None
    return Baseline(ids, directions)


def write_baseline(path, baseline: Baseline) -> None:
    doc = {
        "reason": BASELINE_REASON,
        "_comment": BASELINE_COMMENT,
        "directions": sorted(baseline.directions, key=DIRECTIONS.index),
        "ids": [
            {"id": i, "kind": k}
            for i, k in sorted(baseline.ids.items(), key=lambda e: (e[1], e[0]))
        ],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def expired_rows(
    rows: list[cf_inventory.Row], now: datetime.datetime
) -> list[tuple[cf_inventory.Row, datetime.datetime]]:
    """(row, when it expired) of each exact registry row of a reapable class whose TTL has passed."""
    out: list[tuple[cf_inventory.Row, datetime.datetime]] = []
    for row in rows:
        at = row.expires_at()
        if row.name and row.cls in cf_inventory.REAP_CLASSES and at is not None and at <= now:
            out.append((row, at))
    return out


def awaiting_rows(root) -> list[cf_inventory.Awaiting]:
    """The `awaits_release` rows of ROOT's inventory; one that does not parse raises CfError."""
    try:
        return cf_inventory.awaiting(cf_inventory.load(cf_inventory.inventory_path(root)))
    except cf_inventory.InventoryError as exc:
        raise CfError("the awaits_release list cannot be read: %s" % exc) from None


def judge_awaiting(
    rows: list[cf_inventory.Awaiting],
    resolved: list[cf_inventory.Resolved],
    live: set[tuple[str, str]],
    now: datetime.datetime,
) -> tuple[list[cf_inventory.Awaiting], list[tuple[cf_inventory.Awaiting, str]]]:
    """(the rows whose object waits for its release, each other row with why it is red). A red row excuses nothing."""
    waits: list[cf_inventory.Awaiting] = []
    red: list[tuple[cf_inventory.Awaiting, str]] = []
    for row in rows:
        obj = (row.kind, row.name)
        owners = [t for t in resolved if obj in t.resources]
        others = [t.id for t in owners if t.kind != "shared-region"]
        if others:
            why = "%s declares it, and only an object of shared regions alone may wait" % (
                ", ".join(others)
            )
        elif not owners:
            why = "no shared region declares it"
        elif obj in live:
            why = "is deployed, so the row has done its work"
        elif cf_inventory.parse_stamp(row.expires_at) <= now:
            why = "expired %s, and the object is still not deployed" % row.expires_at
        elif cf_inventory.parse_stamp(row.added_at) > now:
            why = "added_at %s lies in the future" % row.added_at
        else:
            waits.append(row)
            continue
        red.append((row, why))
    return waits, red


def live_companies() -> list[dict]:
    """Every company not removed, of the production and the bench control databases (enterprise.registry over control_db's transport); an unreachable region raises CfError."""
    registry = importlib.import_module("rediacc_ci.enterprise.registry")
    control_db = importlib.import_module("rediacc_ci.enterprise.control_db")
    out: list[dict] = []
    for bench in (False, True):
        try:
            rows = registry.Registry(control_db.transport(), bench=bench).companies()
        except (registry.RegistryUnreachableError, RuntimeError, OSError) as exc:
            raise CfError("the company listing cannot be read: %s" % exc) from None
        out.extend(r for r in rows if r.get("state") != "removed")
    return out


def check(
    root,
    account: str,
    token: str,
    masker,
    *,
    get=fetch,
    baseline_path=None,
    now: datetime.datetime | None = None,
    drain: bool = False,
    companies=live_companies,
) -> int:
    """check:ci-cf-inventory, both directions. 0 green; 1 red (a finding the baseline does not hold, a held id that is gone, a registered row past its TTL, an `awaits_release` row that may not wait, a direction with no baseline, a baseline write that would add an id to a held direction, or a listing with no Worker); 2 UNCHECKED (an unreadable listing, inventory, company listing or baseline)."""
    baseline_path = baseline_path or policy_paths.policy_path("cf-leftovers-baseline.json", root)
    now = now or cf_inventory.utc_now()
    try:
        if not cf_inventory.inventory_path(root).exists():
            raise CfError("%s does not exist" % cf_inventory.INVENTORY_REL)
        rows = registry_rows(root)
        awaited = awaiting_rows(root)
        baseline = read_baseline(baseline_path)
        resolved = resolved_targets(root, companies)
        inv = read_inventory(account, token, get)
        scanned: dict = {}
        found = find_leftovers(
            root, account, token, get, scanned, registry=rows, inventory=inv, targets=resolved
        )
    except CfError as exc:
        print("%s: UNCHECKED: %s" % (GATE, masker.mask(str(exc))), file=sys.stderr)
        return 2
    if not scanned.get("scripts"):
        print(
            "%s: CANNOT RUN: the listing holds no Worker, so nothing was judged; never green"
            % GATE,
            file=sys.stderr,
        )
        return 1
    current: dict[str, tuple[str, str, str]] = {}
    for kind, name, detail in found:
        shown = masker.mask(name)
        why = masker.mask(detail) + ("" if shown == name else "; company-shaped name, masked")
        current[leftover_id(kind, name)] = (kind, shown, why)
    live = live_objects(inv)
    waits, stale_awaits = judge_awaiting(awaited, resolved, live, now)
    # Only an object of shared regions alone waits, so its shown name is its real one and no company alias can match.
    waiting = {(row.kind, row.name) for row in waits}
    missing = [m for m in declared_not_deployed(resolved, inv) if (m[1], m[2]) not in waiting]
    for target_id, kind, shown in missing:
        current[leftover_id("declared:" + kind, shown)] = (
            "declared:" + kind,
            masker.mask(shown),
            "declared by %s, not deployed" % target_id,
        )
    held = baseline.ids if baseline else {}
    directions = baseline.directions if baseline else []
    new = sorted(i for i in current if i not in held and direction_of(current[i][0]) in directions)
    # Every direction the file does not hold, a direction with no finding today included: the first write seeds it (empty or not), and from then on it only shrinks.
    unseeded = [d for d in DIRECTIONS if d not in directions]
    gone = sorted(i for i in held if i not in current)
    stale_rows = expired_rows(rows, now)
    companies_judged = sum(1 for t in resolved if t.company)
    print("%s: scanned %s" % (GATE, ", ".join("%d %s" % (v, k) for k, v in scanned.items())))
    print(
        "%s: %d target(s) (%d company), %d registry row(s); %d leftover(s), %d declared not deployed; %d held, %d new, %d held and gone, %d row(s) past TTL, %d waiting for a release"
        % (
            GATE,
            len(resolved),
            companies_judged,
            len(rows),
            len(found),
            len(missing),
            sum(1 for i in current if i in held),
            len(new),
            len(gone),
            len(stale_rows),
            len(waits),
        )
    )
    for waiter in waits:
        print(
            "WAITS declared %-9s %s: waits for the release until %s (%s)"
            % (
                waiter.kind,
                masker.mask(waiter.name),
                waiter.expires_at,
                masker.mask(waiter.reason),
            )
        )
    if drain:
        # THE ADD DECISION IS `shrink_only`'s, shared by every Python shrink-only baseline. A direction the file does not hold yet is seeded on this first write (`unseeded`), so only the held directions are compared.
        added = shrink_only.baseline_additions(
            list(held),
            [i for i in current if direction_of(current[i][0]) in directions],
        )
        if shrink_only.write_verdict(
            baseline_exists=baseline is not None, first_seed=True, additions=added
        ):
            for i in added:
                kind, shown, _why = current[i]
                print(
                    "RED would add %s %s (id %s): a held direction only shrinks" % (kind, shown, i)
                )
            print("%s: the baseline was not written" % GATE, file=sys.stderr)
            return 1
        kept = {i: k for i, k in held.items() if i in current}
        kept.update({i: v[0] for i, v in current.items() if direction_of(v[0]) in unseeded})
        write_baseline(baseline_path, Baseline(kept, sorted(set(directions) | set(unseeded))))
        print(
            "%s: baseline written with %d id(s): %d drained, direction(s) seeded: %s"
            % (GATE, len(kept), len(set(held) - set(kept)), ", ".join(unseeded) or "none")
        )
        return 0
    # One `::finding::` key per red, so `.ci/config/carried-reds.json` can name a known one and nothing else rides along. The ids hash kind and name, so a key names no company.
    keys: list[str] = []
    red = 0
    for i in new:
        keys.append("cf:new:%s" % i)
        kind, shown, why = current[i]
        label = "declared" if kind.startswith("declared:") else "leftover"
        print("RED %s %-9s %s (id %s): %s" % (label, kind.removeprefix("declared:"), shown, i, why))
        red += 1
    for i in gone:
        keys.append("cf:gone:%s" % i)
        print(
            "RED held %-18s id %s is gone: drain the baseline with `--check --write-baseline`"
            % (held[i], i)
        )
        red += 1
    for row, expired_at in stale_rows:
        keys.append("cf:ttl:%s" % cf_inventory.row_id(row.kind, row.name))
        is_live = (row.kind, row.name) in live
        shown = masker.mask(row.name)
        # A masked name matches no row, so the hint names a company-shaped row by its id (`cf_inventory forget KIND --id ID`).
        forget_ref = (
            row.name if shown == row.name else "--id %s" % cf_inventory.row_id(row.kind, row.name)
        )
        print(
            "RED past TTL %-9s %s (class %s, owner %s, expired %s): %s"
            % (
                row.kind,
                shown,
                row.cls,
                row.owner,
                cf_inventory.stamp(expired_at),
                "still live; reap it with `cf_inventory reap --write`"
                if is_live
                else "absent from the account; drop the row with `cf_inventory forget %s %s`"
                % (row.kind, forget_ref),
            )
        )
        red += 1
    for stale, why in stale_awaits:
        stale_id = cf_inventory.row_id(stale.kind, stale.name)
        keys.append("cf:await:%s" % stale_id)
        print(
            "RED awaits   %-9s %s (id %s): %s; remove or correct its awaits_release row in %s"
            % (stale.kind, masker.mask(stale.name), stale_id, why, cf_inventory.INVENTORY_REL)
        )
        red += 1
    for direction in unseeded:
        count = sum(1 for v in current.values() if direction_of(v[0]) == direction)
        print(
            "%s: no baseline holds the %s direction (%d finding(s)); seed it with `--check --write-baseline`"
            % (GATE, direction, count),
            file=sys.stderr,
        )
        red += 1
    for key in keys:
        log.emit_finding(key)
    print("%s: %s" % (GATE, "RED, %d finding(s)" % red if red else "GREEN"))
    return 1 if red else 0


def credentials() -> tuple[str, str]:
    """(CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID), each "" when unset: the one read of the two, which `cf_inventory reap` shares."""
    return os.environ.get("CLOUDFLARE_API_TOKEN", ""), os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")


# The read-only inventory token first (`cf-inventory` binds CLOUDFLARE_INVENTORY_TOKEN as CLOUDFLARE_API_TOKEN; minted by `./run.sh rotation rotate cf-inventory-read`), then the deploy-workers token, for a store or a tree that does not carry the first yet.
CREDENTIAL_PROFILES = ("cf-inventory", "deploy-workers")
CANNOT_RUN = 77
# The only profile a read-only run hydrates: the deploy-workers token can write.
READ_ONLY_PROFILES = CREDENTIAL_PROFILES[:1]


def hydrate_credentials(profile: str) -> dict[str, str]:
    """The environment `bws_env exec --profile <profile>` would hand a child. Raises `bws_env.RefusalError`."""
    bws_env = importlib.import_module("rediacc_ci.core.bws_env")
    child, _carried = bws_env.hydrate([profile])
    return child


def _gate_credentials(hydrate, profiles: tuple[str, ...] = CREDENTIAL_PROFILES) -> int | None:
    """Fill CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID for `--check` when the environment lacks either, trying each of CREDENTIAL_PROFILES in turn until both names are set.

    Returns an exit status only for the two refusals decided here: 77 when there is no store to ask, 2 when no profile could be hydrated, or the last one refused after an earlier one hydrated without both names. None otherwise, including when a profile hydrated and the names are STILL unset: the caller's own `credentials()` check then produces the exit 2, so None never means "both are set".
    """
    if all(credentials()):
        return None
    bws_env = importlib.import_module("rediacc_ci.core.bws_env")
    hydrated: list[str] = []
    for at, profile in enumerate(profiles):
        try:
            child = hydrate(profile)
        except bws_env.RefusalError as refusal:
            lines = list(refusal.lines)
            for line in lines:
                print(line, file=sys.stderr)
            if bws_env.nothing_to_ask(refusal):
                print(
                    "%s: CANNOT RUN: no Cloudflare credentials and no secret store to fetch them from; never green"
                    % GATE,
                    file=sys.stderr,
                )
                return CANNOT_RUN
            if at + 1 < len(profiles):
                print(
                    "%s: the %s profile cannot be hydrated; trying %s"
                    % (GATE, profile, profiles[at + 1]),
                    file=sys.stderr,
                )
                continue
            if hydrated:
                print(
                    "%s: UNCHECKED: the %s profile hydrated without both names and the %s profile cannot be hydrated"
                    % (GATE, ", ".join(hydrated), profile),
                    file=sys.stderr,
                )
            else:
                print(
                    "%s: UNCHECKED: none of the %s profiles can be hydrated"
                    % (GATE, ", ".join(profiles)),
                    file=sys.stderr,
                )
            return 2
        hydrated.append(profile)
        # One literal per name, never a loop variable: the env registry (check:ci-env-registry) records each name at its call site and reads a computed one as `*name`.
        if child.get("CLOUDFLARE_API_TOKEN") and not os.environ.get("CLOUDFLARE_API_TOKEN"):
            os.environ["CLOUDFLARE_API_TOKEN"] = child["CLOUDFLARE_API_TOKEN"]
        if child.get("CLOUDFLARE_ACCOUNT_ID") and not os.environ.get("CLOUDFLARE_ACCOUNT_ID"):
            os.environ["CLOUDFLARE_ACCOUNT_ID"] = child["CLOUDFLARE_ACCOUNT_ID"]
        if all(credentials()):
            break
    return None


def _read_only_main(args, get, root, now, companies, hydrate) -> int:
    """`main`'s `--check` with every non-GET request refused for its whole length, and only the read-only credential profile hydrated."""
    _RUN["read_only"] = True
    try:
        return main(
            args,
            get=get,
            root=root,
            now=now,
            companies=companies,
            hydrate=hydrate,
            profiles=READ_ONLY_PROFILES,
        )
    finally:
        _RUN["read_only"] = False


def main(
    argv: list[str],
    get=fetch,
    root=None,
    now: datetime.datetime | None = None,
    companies=None,
    hydrate=None,
    profiles: tuple[str, ...] = CREDENTIAL_PROFILES,
) -> int:
    """The report, or the gate under `--check`. COMPANIES lists the control databases' companies: the gate reads them live (`live_companies`) unless a caller passes a list; the report expands the company family only when given one, and otherwise prints company objects as masked leftovers, so it stays a Cloudflare-only read."""
    args = list(argv)
    gate = "--check" in args
    drain = "--write-baseline" in args
    baseline_path = None
    if "--baseline" in args:
        at = args.index("--baseline")
        if at + 1 >= len(args):
            print("cf_leftovers: --baseline needs a path", file=sys.stderr)
            return 2
        baseline_path = pathlib.Path(args[at + 1])
        del args[at : at + 2]
    readonly = "--read-only" in args
    args = [a for a in args if a not in ("--check", "--write-baseline", "--read-only")]
    if readonly and (not gate or drain or "--unmasked" in args):
        print(
            "cf_leftovers: --read-only belongs to --check alone and refuses --write-baseline and --unmasked",
            file=sys.stderr,
        )
        return 2
    if readonly:
        return _read_only_main(
            [a for a in argv if a != "--read-only"], get, root, now, companies, hydrate
        )
    if drain and not gate:
        print("cf_leftovers: --write-baseline belongs to --check", file=sys.stderr)
        return 2
    if gate:
        # Resolved at call time, so a test's monkeypatch of hydrate_credentials holds and no test reaches the real store.
        held = _gate_credentials(hydrate or hydrate_credentials, profiles)
        if held is not None:
            return held
    token, account = credentials()
    if not token or not account:
        print("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required", file=sys.stderr)
        if gate:
            print("%s: UNCHECKED: no Cloudflare credentials" % GATE, file=sys.stderr)
            return 2
        return 1
    try:
        masker, refusal = leak.report_masker(args, os.environ, "cf_leftovers")
    except leak.LeakSetupError as exc:
        print("cf_leftovers: names cannot be masked: %s" % exc, file=sys.stderr)
        return 2 if gate else 1
    if masker is None:
        print(refusal, file=sys.stderr)
        return 2 if gate else 1
    root = root or paths.repo_root()
    if gate:
        return check(
            root,
            account,
            token,
            masker,
            get=get,
            baseline_path=baseline_path,
            now=now,
            drain=drain,
            companies=companies or live_companies,
        )
    try:
        scanned: dict = {}
        found = find_leftovers(
            root, account, token, get, scanned, targets=resolved_targets(root, companies)
        )
    except CfError as exc:
        print("cf_leftovers: cannot read: %s" % exc, file=sys.stderr)
        return 1
    for kind, name, detail in found:
        shown = masker.mask(name)
        why = detail if shown == name else detail + "; company-shaped name, masked"
        print("LEFTOVER %-6s %s  (%s)" % (kind, shown, masker.mask(why)))
    print("cf_leftovers: scanned %s" % ", ".join("%d %s" % (v, k) for k, v in scanned.items()))
    print(
        "cf_leftovers: %d leftover(s); report only, nothing deleted; %d company label(s) masked%s"
        % (len(found), masker.masked, "" if masker.enabled else " (--unmasked: names shown)")
    )
    return 0


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse(
        "cf_leftovers.py",
        sys.argv[1:],
        switches=("--check", "--write-baseline", "--unmasked", "--read-only"),
        valued=("--baseline",),
    )
    raise SystemExit(main(sys.argv[1:]))
