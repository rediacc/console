"""The Cloudflare owner registry: every test, drill, lab and preview resource has an owner, a purpose and a TTL (agent/plans/PLAN-cloud-inventory.md, INV1).

    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory list [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory register KIND NAME --owner PATH --purpose TEXT --ttl-hours N|permanent --class CLASS
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory register KIND --pattern PATTERN --owner PATH --purpose TEXT --ttl-hours N|permanent --class CLASS
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory expire KIND NAME
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory forget KIND NAME|--id ROW_ID
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile deploy-workers -- \\
      env PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory reap [--write] [--only NAME ...] [--unmasked]

THE FILE. `.ci/config/cloud-inventory.json` is tracked and read at a tree, so a diff shows what was registered and the gate (`cf_leftovers --check`, check:ci-cf-inventory) reads the current set without folding a ledger. It is written only through these verbs (and the `create` helper below), never by hand, `awaits_release` and a kept row's `ttl_hours` excepted, which no verb writes: `load` refuses a hand-shaped row (an unknown kind or class, a missing owner, purpose, created_at or TTL, a row naming both or neither of `name` and `pattern`).

A ROW. `kind` (script, d1, bucket, queue, container, do, pages), `name` or `pattern` (a name family: `<n>` digits, `<w>` a lowercase word, `<region>` a regions.json id, `<run>` digits or `local` (a run off CI), `<attempt>` digits, `<sha8>` eight hex digits), `owner` (the repository path or plan that creates it), `purpose`, `created_at` (UTC, `%Y-%m-%dT%H:%M:%SZ`), `ttl_hours` (a positive integer, or `permanent`), `class` (`test`, `drill`, `preview`, `lab`, or `infra` for a permanent resource no deploy config carries), and `expired_at` once `expire` has run. An exact row expires at `created_at + ttl_hours` (or at `expired_at`); a pattern row never expires as a whole, because its instances are judged by their owner (the PR reaper for `pr-<n>`).

WAITING FOR A RELEASE. `awaits_release` lists the declared objects production gets only with a coming release, such as the Durable Object of a new Worker class: `cf_leftovers --check` prints one as waiting instead of red, since the release needs the green pull request that declares it. A row carries `kind`, `name` (exact, never a pattern), `reason` (what it is and which release brings it, at least 20 characters), `added_at` and `expires_at` (UTC, at most 45 days later). `load` refuses any other shape; the gate judges the rest: an expired row, a row whose object is deployed, and a row whose object is not declared by shared regions alone are each red. The list is edited by hand, and a row goes once its release has deployed the object.

THE CREATE HELPER. `create(kind, name, claim, run=...)` registers first and creates second, so a crash between the two leaves a registered row the reaper can expire, never an unregistered resource. A name a pattern or exact row already covers is not registered again. A `Claim` whose `carried_by` is `config:<rel>` is a name a deploy config carries (the bench buckets bench_preflight creates): the helper checks the config binds it as an object of that kind (`config_objects`: a bucket binding for a bucket, not a var or a D1 database of the same name) and writes no row, because the config is the row. `carried_by="registry"` is a name an existing row or pattern must already cover (a control database, a migration-test clone): nothing is written, and an uncovered name is refused before the create runs. `carried_by="control-d1"` is an Enterprise company resource the control database accounts for: no row is written and the name is never printed, because a company name must not reach a tracked file. `company_claim` picks between a lab row (a bench company labelled `proof-*` or the fake `acme`) and `control-d1`.

The argv is built here (`create_argv`) so the create commands of test, drill and lab code live in one file: a `git grep` for both spellings of a create, the prose `d1 create|r2 bucket create|queues create` and the argv list `"d1", "create"` (and its bucket and queue twins), over `.ci/rediacc_ci` names this file and the production deploy files only (deploy_www.py and d1_relocate.py), and test_cf_inventory.py asserts it.

THE DEPLOY INVENTORY (DI1). The same file holds `targets`, one row per deploy target, and `matrix`, the capability matrix of the plan's *Deploy inventory and capability matrix* as data (per capability: the target kinds that require it, who supplies it, the consumer that must read it, its parameters). A target row carries `id` (derived from its kind and reference, so a second row for one thing collides), `kind` (shared-region, bench, enterprise-company, ring-canary, preview, test-resource, global-service, dev, cron), `ref` (WHERE its names come from: a regions.json id or bench block, the control-database company family, a ring of rings.COMPANY_RINGS, a registry pattern or class, a wrangler config, a cron string of a config or a workflow, or a duty stamp with the writer that names it), `configs` (the wrangler configs the row owns), `owner`, `purpose` and `capabilities` (each declared with its parameters). A row never copies a name: one carrying a regions.json object or host name is refused, and `targets()` resolves every owned object at read time (regions.json fields, the configs' Workers, D1, buckets, queues, Durable Object namespaces, containers and crons, the registry rows, and the companies the caller reads from the control databases, keyed by a sha256 of the opaque id). Rows are written through `target add|set` and `matrix set`, validated against the tree on every write, and every read checks that each regions.json id and bench block has its row. A config in an unpopulated `private/` submodule is left unchecked.

    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory target add KIND --ref KEY=VALUE [--ref ...] [--config PATH ...] --owner PATH --purpose TEXT
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory target set ID [--capability NAME --param KEY=VALUE ...] [--drop-capability NAME] [--owner PATH] [--purpose TEXT]
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory target list [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory matrix set CAPABILITY --kinds K1,K2 --supplied-by TEXT [--consumer PATH] [--params P1,P2]

THE REAPER (INV3). `reap` takes the exact rows of class test, drill, lab or preview whose TTL has passed and deletes each through cf_retire's delete path (`cf_retire.run_action`, in cf_retire's order). DRY RUN IS THE DEFAULT: without `--write` it sends GETs only and lists what it would delete. It refuses, and under `--write` deletes nothing while any refusal stands: a name a deploy config carries (`cf_leftovers.configured` and `declared`), a company-shaped name on a row that is not test or lab (printed masked), a name `--only` asks for that no expired row carries (printed masked), an object still bound by a Worker outside the reap (a Worker whose Durable Object namespace another Worker binds included, since its forced delete takes the namespace), and a Durable Object namespace row (it goes with its Worker). Every refusal is printed through the masker. A row is forgotten only after a fresh listing no longer holds its object; an object already absent is forgotten without a delete. A pattern row is never reaped, because its owner judges its instances.

Exit status: 0 done, 1 a refused row or an unreadable file, 2 bad usage. The verbs read and write the registry of the tree this module is in.
"""

from __future__ import annotations

import argparse
import contextlib
import dataclasses
import datetime
import fcntl
import hashlib
import importlib
import json
import os
import pathlib
import re
import sys
import tempfile
import tomllib
from typing import TYPE_CHECKING, Any

from rediacc_ci import paths
from rediacc_ci.core import wrangler

if TYPE_CHECKING:
    from collections.abc import Callable, Iterator, Sequence

INVENTORY_REL = ".ci/config/cloud-inventory.json"
# The tree this module is in: .ci/rediacc_ci/housekeeping/cf_inventory.py -> the repository root.
CODE_ROOT = pathlib.Path(__file__).resolve().parents[3]
SCHEMA = 1
KINDS = ("script", "d1", "bucket", "queue", "container", "do", "pages")
CLASSES = ("test", "drill", "preview", "lab", "infra")
# The classes the reaper may delete once expired; `infra` is never reaped.
REAP_CLASSES = frozenset({"test", "drill", "preview", "lab"})
PERMANENT = "permanent"
STAMP_FMT = "%Y-%m-%dT%H:%M:%SZ"
ROW_KEYS = frozenset(
    {
        "kind",
        "name",
        "pattern",
        "owner",
        "purpose",
        "created_at",
        "ttl_hours",
        "class",
        "expired_at",
    }
)
AWAITS_KEYS = frozenset({"kind", "name", "reason", "added_at", "expires_at"})
AWAITS_MAX = datetime.timedelta(days=45)
AWAITS_REASON_MIN = 20
_EXACT_NAME = re.compile(r"[A-Za-z0-9._-]+")
PLACEHOLDERS = {
    "n": "[0-9]+",
    "w": "[a-z]+",
    "region": "",  # the regions.json ids, read at match time (`_region_alternation`)
    "run": "(?:[0-9]+|local)",  # a CI run id, or `local` (test_d1_migrations DEFAULT_RUN_ID) for a run off CI
    "attempt": "[0-9]+",
    "sha8": "[0-9a-f]{8}",
}
_PLACEHOLDER_RE = re.compile(r"<([a-z0-9]+)>")
# A lab company: a bench company the enterprise lab creates (proof.py `ensure_company` labels every one `proof-<what>`) or the fake `acme` (enterprise_leak.FAKE_LABELS).
LAB_PREFIX = "proof-"
LAB_FAKE_LABELS = frozenset({"acme"})
LAB_TTL_HOURS = 336
CREATE_NOUNS = {"d1": ("d1",), "bucket": ("r2", "bucket"), "queue": ("queues",)}


class InventoryError(Exception):
    """A row the registry refuses, or a file it cannot read or write; the message names the rule."""


def utc_now() -> datetime.datetime:
    return datetime.datetime.now(datetime.UTC).replace(microsecond=0)


def stamp(when: datetime.datetime) -> str:
    return when.astimezone(datetime.UTC).strftime(STAMP_FMT)


def parse_stamp(text: str) -> datetime.datetime:
    try:
        return datetime.datetime.strptime(text, STAMP_FMT).replace(tzinfo=datetime.UTC)
    except (TypeError, ValueError):
        raise InventoryError("%r is not a UTC stamp of the form %s" % (text, STAMP_FMT)) from None


def _region_alternation() -> str:
    """`(?:eu|us|asia)` from the regions.json of the registry's own tree, so `control-<region>` never covers a company's `control-<c>`."""
    regions = inventory_path().parents[2] / "regions.json"
    try:
        data = json.loads(regions.read_text(encoding="utf-8"))
        ids = [str(r["id"]) for r in data["regions"]]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise InventoryError("regions.json cannot be read for <region>: %s" % exc) from None
    if not ids:
        raise InventoryError("regions.json names no region for <region>")
    return "(?:%s)" % "|".join(re.escape(i) for i in sorted(ids, key=len, reverse=True))


def pattern_regex(pattern: str) -> re.Pattern[str]:
    """The full-match regex of a name family; an unknown `<placeholder>` is refused."""
    out: list[str] = []
    pos = 0
    for m in _PLACEHOLDER_RE.finditer(pattern):
        out.append(re.escape(pattern[pos : m.start()]))
        word = m.group(1)
        if word not in PLACEHOLDERS:
            raise InventoryError(
                "pattern %r uses <%s>; known: %s" % (pattern, word, ", ".join(sorted(PLACEHOLDERS)))
            )
        out.append(_region_alternation() if word == "region" else PLACEHOLDERS[word])
        pos = m.end()
    out.append(re.escape(pattern[pos:]))
    return re.compile("".join(out))


@dataclasses.dataclass(frozen=True)
class Row:
    kind: str
    owner: str
    purpose: str
    created_at: str
    ttl_hours: int | str
    cls: str
    name: str = ""
    pattern: str = ""
    expired_at: str = ""

    @property
    def label(self) -> str:
        return self.name or self.pattern

    def matches(self, kind: str, name: str) -> bool:
        if kind != self.kind:
            return False
        if self.name:
            return name == self.name
        return pattern_regex(self.pattern).fullmatch(name) is not None

    def expires_at(self) -> datetime.datetime | None:
        """When an exact row expires; None for a pattern row or a permanent one."""
        if self.pattern:
            return None
        if self.expired_at:
            return parse_stamp(self.expired_at)
        if self.ttl_hours == PERMANENT:
            return None
        return parse_stamp(self.created_at) + datetime.timedelta(hours=int(self.ttl_hours))

    def expired(self, now: datetime.datetime) -> bool:
        at = self.expires_at()
        return at is not None and at <= now

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"kind": self.kind}
        if self.name:
            out["name"] = self.name
        else:
            out["pattern"] = self.pattern
        out.update(
            owner=self.owner,
            purpose=self.purpose,
            created_at=self.created_at,
            ttl_hours=self.ttl_hours,
        )
        out["class"] = self.cls
        if self.expired_at:
            out["expired_at"] = self.expired_at
        return out


def _text(raw: dict, key: str, where: str) -> str:
    value = raw.get(key)
    if not isinstance(value, str) or not value.strip():
        raise InventoryError("%s: %r is missing or empty" % (where, key))
    return value


def validate_row(raw: object, where: str = "row") -> Row:
    """A Row from its JSON form, or InventoryError naming the first rule the row breaks."""
    if not isinstance(raw, dict):
        raise InventoryError("%s is not an object" % where)
    extra = set(raw) - ROW_KEYS
    if extra:
        raise InventoryError("%s carries unknown key(s) %s" % (where, ", ".join(sorted(extra))))
    kind = _text(raw, "kind", where)
    if kind not in KINDS:
        raise InventoryError("%s: kind %r is not one of %s" % (where, kind, ", ".join(KINDS)))
    name, pattern = raw.get("name", ""), raw.get("pattern", "")
    if bool(name) == bool(pattern):
        raise InventoryError("%s: exactly one of 'name' and 'pattern' is required" % where)
    if not isinstance(name, str) or not isinstance(pattern, str):
        raise InventoryError("%s: 'name' and 'pattern' are strings" % where)
    if pattern:
        pattern_regex(pattern)
    owner = _text(raw, "owner", where)
    purpose = _text(raw, "purpose", where)
    created = _text(raw, "created_at", where)
    parse_stamp(created)
    if "ttl_hours" not in raw:
        raise InventoryError("%s: 'ttl_hours' is missing" % where)
    ttl = raw["ttl_hours"]
    if ttl != PERMANENT and (isinstance(ttl, bool) or not isinstance(ttl, int) or ttl <= 0):
        raise InventoryError(
            "%s: ttl_hours %r is neither a positive integer nor %r" % (where, ttl, PERMANENT)
        )
    cls = _text(raw, "class", where)
    if cls not in CLASSES:
        raise InventoryError("%s: class %r is not one of %s" % (where, cls, ", ".join(CLASSES)))
    if cls == "infra" and ttl != PERMANENT:
        raise InventoryError("%s: an infra row is permanent" % where)
    expired_at = raw.get("expired_at", "")
    if expired_at:
        parse_stamp(expired_at)
    return Row(
        kind=kind,
        owner=owner,
        purpose=purpose,
        created_at=created,
        ttl_hours=ttl,
        cls=cls,
        name=name,
        pattern=pattern,
        expired_at=expired_at,
    )


@dataclasses.dataclass(frozen=True)
class Awaiting:
    """One `awaits_release` row: a declared object the account gets with a coming release."""

    kind: str
    name: str
    reason: str
    added_at: str
    expires_at: str


def validate_awaiting(raw: object, where: str = "awaits_release") -> Awaiting:
    """An Awaiting from its JSON form, or InventoryError naming the first rule the row breaks."""
    if not isinstance(raw, dict):
        raise InventoryError("%s is not an object" % where)
    extra = set(raw) - AWAITS_KEYS
    if extra:
        raise InventoryError("%s carries unknown key(s) %s" % (where, ", ".join(sorted(extra))))
    kind = _text(raw, "kind", where)
    if kind not in KINDS:
        raise InventoryError("%s: kind %r is not one of %s" % (where, kind, ", ".join(KINDS)))
    name = _text(raw, "name", where)
    if not _EXACT_NAME.fullmatch(name):
        raise InventoryError("%s: %r is no exact name; a pattern cannot wait" % (where, name))
    reason = _text(raw, "reason", where)
    if len(reason.strip()) < AWAITS_REASON_MIN:
        raise InventoryError(
            "%s: 'reason' says what the object is and which release brings it, in at least %d characters"
            % (where, AWAITS_REASON_MIN)
        )
    added, expires = _text(raw, "added_at", where), _text(raw, "expires_at", where)
    wait = parse_stamp(expires) - parse_stamp(added)
    if wait <= datetime.timedelta(0):
        raise InventoryError("%s: expires_at must lie after added_at" % where)
    if wait > AWAITS_MAX:
        raise InventoryError(
            "%s: expires_at lies at most %d days after added_at" % (where, AWAITS_MAX.days)
        )
    return Awaiting(kind=kind, name=name, reason=reason, added_at=added, expires_at=expires)


def awaiting(doc: dict[str, Any], where: str = INVENTORY_REL) -> list[Awaiting]:
    """The validated `awaits_release` rows of DOC (none when the list is absent), an object named twice refused."""
    raws = doc.get("awaits_release", [])
    if not isinstance(raws, list):
        raise InventoryError("%s: 'awaits_release' is not a list" % where)
    out: list[Awaiting] = []
    for i, raw in enumerate(raws):
        row = validate_awaiting(raw, "%s awaits_release[%d]" % (where, i))
        if any((r.kind, r.name) == (row.kind, row.name) for r in out):
            raise InventoryError(
                "%s: %s %s is in awaits_release twice" % (where, row.kind, row.name)
            )
        out.append(row)
    return out


def inventory_path(root: pathlib.Path | None = None) -> pathlib.Path:
    """The registry of ROOT; without one, the registry of the tree this module is in (not `paths.repo_root()`): the rows describe the code beside them, so a run from a scratch root (`REDIACC_CI_ROOT`) still reads the registry its own create sites are covered by."""
    return (root or CODE_ROOT) / INVENTORY_REL


def empty_doc() -> dict[str, Any]:
    return {"schema": SCHEMA, "resources": [], "targets": [], "matrix": {}}


def parse_doc(doc: object, where: str = INVENTORY_REL) -> dict[str, Any]:
    """The validated document: every resource row checked, a duplicate (kind, name or pattern) refused, and the `awaits_release` rows (`awaiting`)."""
    if not isinstance(doc, dict) or doc.get("schema") != SCHEMA:
        raise InventoryError("%s: not a schema %d inventory" % (where, SCHEMA))
    rows = doc.get("resources")
    if not isinstance(rows, list):
        raise InventoryError("%s: 'resources' is not a list" % where)
    if not isinstance(doc.get("targets", []), list) or not isinstance(doc.get("matrix", {}), dict):
        raise InventoryError("%s: 'targets' is a list and 'matrix' an object" % where)
    seen: set[tuple[str, str]] = set()
    for i, raw in enumerate(rows):
        row = validate_row(raw, "%s resources[%d]" % (where, i))
        key = (row.kind, row.label)
        if key in seen:
            raise InventoryError("%s: %s %s is registered twice" % (where, row.kind, row.label))
        seen.add(key)
    awaiting(doc, where)
    doc.setdefault("targets", [])
    doc.setdefault("matrix", {})
    return doc


def load(path: pathlib.Path | None = None) -> dict[str, Any]:
    target = path or inventory_path()
    try:
        raw = json.loads(target.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise InventoryError("%s does not exist" % target) from None
    except (OSError, ValueError) as exc:
        raise InventoryError("%s cannot be read: %s" % (target, exc)) from None
    return parse_doc(raw, str(target))


def resources(doc: dict[str, Any]) -> list[Row]:
    return [validate_row(r) for r in doc.get("resources") or []]


def dump(doc: dict[str, Any]) -> str:
    doc = dict(doc)
    doc["resources"] = sorted(
        doc.get("resources") or [],
        key=lambda r: (r["kind"], r.get("name") or r.get("pattern") or ""),
    )
    return json.dumps(doc, indent=2, sort_keys=False) + "\n"


def save(doc: dict[str, Any], path: pathlib.Path | None = None) -> None:
    target = path or inventory_path()
    parse_doc(json.loads(json.dumps(doc)), str(target))
    target.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".cloud-inventory.", dir=str(target.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            fh.write(dump(doc))
        os.replace(tmp, target)
    except BaseException:
        with contextlib.suppress(OSError):
            os.unlink(tmp)
        raise


@contextlib.contextmanager
def editing(path: pathlib.Path | None = None) -> Iterator[dict[str, Any]]:
    """Load, yield, save, under an exclusive lock keyed by the file, so two writers never lose a row."""
    target = path or inventory_path()
    target.parent.mkdir(parents=True, exist_ok=True)
    # The lock lives in the temporary directory, keyed by the file's resolved path: beside a tracked file it would be an untracked one.
    key = hashlib.sha256(str(target.resolve()).encode("utf-8")).hexdigest()[:16]
    lock = pathlib.Path(tempfile.gettempdir()) / ("cloud-inventory-%s.lock" % key)
    with open(lock, "a", encoding="utf-8") as fh:
        fcntl.flock(fh, fcntl.LOCK_EX)
        try:
            doc = load(target) if target.exists() else empty_doc()
            yield doc
            save(doc, target)
        finally:
            fcntl.flock(fh, fcntl.LOCK_UN)


def covering(doc: dict[str, Any], kind: str, name: str) -> Row | None:
    """The row that carries (kind, name): its exact row first, else the first pattern row that matches."""
    rows = resources(doc)
    for row in rows:
        if row.name and row.matches(kind, name):
            return row
    for row in rows:
        if row.pattern and row.matches(kind, name):
            return row
    return None


def register(
    kind: str,
    name: str = "",
    *,
    owner: str,
    purpose: str,
    ttl_hours: int | str,
    cls: str,
    pattern: str = "",
    path: pathlib.Path | None = None,
    now: datetime.datetime | None = None,
    refresh: bool = False,
) -> Row:
    """Add a row, or return the one that already carries the name (an exact row's `created_at` is renewed under `refresh`, and its `expired_at` cleared)."""
    raw: dict[str, Any] = {
        "kind": kind,
        "owner": owner,
        "purpose": purpose,
        "created_at": stamp(now or utc_now()),
        "ttl_hours": ttl_hours,
        "class": cls,
    }
    if pattern:
        raw["pattern"] = pattern
    else:
        raw["name"] = name
    row = validate_row(raw, "%s %s" % (kind, name or pattern))
    with editing(path) as doc:
        for i, existing in enumerate(resources(doc)):
            if existing.kind == kind and existing.label == row.label:
                if refresh and existing.name:
                    fresh = dataclasses.replace(existing, created_at=row.created_at, expired_at="")
                    doc["resources"][i] = fresh.to_json()
                    return fresh
                return existing
        if not pattern:
            carried = covering(doc, kind, name)
            if carried is not None:
                return carried
        doc["resources"].append(row.to_json())
    return row


def _index(doc: dict[str, Any], kind: str, name: str) -> int:
    for i, row in enumerate(resources(doc)):
        if row.kind == kind and row.label == name:
            return i
    raise InventoryError("no %s row %r is registered" % (kind, name))


def expire(
    kind: str, name: str, *, path: pathlib.Path | None = None, now: datetime.datetime | None = None
) -> Row:
    """Mark an exact row expired now, so the reaper takes it on its next run."""
    with editing(path) as doc:
        i = _index(doc, kind, name)
        row = resources(doc)[i]
        if row.pattern:
            raise InventoryError("%s %s is a pattern row; patterns do not expire" % (kind, name))
        row = dataclasses.replace(row, expired_at=stamp(now or utc_now()))
        doc["resources"][i] = row.to_json()
    return row


def row_id(kind: str, label: str) -> str:
    """A row's id: the first 16 hex digits of sha256(kind NUL label), so a printed hint names a company-shaped row without its name."""
    return hashlib.sha256(("%s\0%s" % (kind, label)).encode("utf-8")).hexdigest()[:16]


def forget(kind: str, name: str, *, path: pathlib.Path | None = None, by_id: bool = False) -> Row:
    """Drop a row (the reaper does it once the delete reads back as absent); under BY_ID, NAME is the row's `row_id`."""
    with editing(path) as doc:
        if by_id:
            hits = [
                i
                for i, r in enumerate(resources(doc))
                if r.kind == kind and row_id(kind, r.label) == name
            ]
            if not hits:
                raise InventoryError("no %s row has id %s" % (kind, name))
            i = hits[0]
        else:
            i = _index(doc, kind, name)
        row = resources(doc)[i]
        del doc["resources"][i]
    return row


# --- the create helper ----------------------------------------------------------------------------


@dataclasses.dataclass(frozen=True)
class Claim:
    """Who creates a resource and why: the row `create` registers, or `carried_by` when something else already carries the name."""

    owner: str
    purpose: str
    ttl_hours: int | str = PERMANENT
    cls: str = "infra"
    carried_by: str = ""


CONTROL_D1 = "control-d1"
REGISTERED = "registry"
# The caller already claimed the name through `claim_for` (onboarding, before control_db.ensure_database creates it).
PRECLAIMED = "preclaimed"


def create_argv(kind: str, name: str, extra: Sequence[str] = ()) -> list[str]:
    """`wrangler d1 create NAME`, `wrangler r2 bucket create NAME` or `wrangler queues create NAME`, then EXTRA (`--jurisdiction`, `--location`)."""
    try:
        noun = CREATE_NOUNS[kind]
    except KeyError:
        raise InventoryError(
            "no create command for kind %r (known: %s)" % (kind, ", ".join(CREATE_NOUNS))
        ) from None
    return [*wrangler.ARGV, *noun, "create", name, *extra]


def claim_for(
    kind: str,
    name: str,
    claim: Claim,
    *,
    path: pathlib.Path | None = None,
    now: datetime.datetime | None = None,
    root: pathlib.Path | None = None,
) -> Row | None:
    """The registration half of `create`: the row now carrying the name, or None when a config or the control database carries it."""
    if claim.carried_by in (CONTROL_D1, PRECLAIMED):
        return None
    if claim.carried_by == REGISTERED:
        row = covering(load(path), kind, name)
        if row is None:
            raise InventoryError(
                "%s %s is claimed as carried by a registry row, and no row or pattern of %s covers it"
                % (kind, name, INVENTORY_REL)
            )
        return row
    if claim.carried_by.startswith("config:"):
        rel = claim.carried_by[len("config:") :]
        objects, _crons = config_objects(root or paths.repo_root(), rel)
        if (kind, name) not in objects:
            raise InventoryError(
                "%s %s is claimed as carried by %s, which does not name it" % (kind, name, rel)
            )
        return None
    if claim.carried_by:
        raise InventoryError(
            "unknown carried_by %r (config:<rel>, %s or %s)"
            % (claim.carried_by, REGISTERED, CONTROL_D1)
        )
    return register(
        kind,
        name,
        owner=claim.owner,
        purpose=claim.purpose,
        ttl_hours=claim.ttl_hours,
        cls=claim.cls,
        path=path,
        now=now,
        refresh=True,
    )


def create[T](
    kind: str,
    name: str,
    claim: Claim,
    *,
    run: Callable[[list[str]], T],
    extra: Sequence[str] = (),
    path: pathlib.Path | None = None,
    now: datetime.datetime | None = None,
    root: pathlib.Path | None = None,
) -> T:
    """Register NAME (unless a config or the control database carries it), then run the create through RUN and return what RUN returned. The caller judges RUN's result; a failing create leaves the row registered, for the reaper to expire."""
    argv = create_argv(kind, name, extra)
    claim_for(kind, name, claim, path=path, now=now, root=root)
    return run(argv)


def is_lab_company(name: str, bench: bool) -> bool:
    """A bench company the lab creates: labelled `proof-*` or the fake `acme`."""
    return bench and (name.startswith(LAB_PREFIX) or name in LAB_FAKE_LABELS)


def company_claim(name: str, bench: bool, owner: str, purpose: str) -> Claim:
    """A lab row for a lab company's resource; every other company's resource is carried by the control database, so its name never reaches the registry."""
    if is_lab_company(name, bench):
        return Claim(owner=owner, purpose=purpose, ttl_hours=LAB_TTL_HOURS, cls="lab")
    return Claim(owner=owner, purpose=purpose, carried_by=CONTROL_D1)


# --- the deploy inventory (DI1) -------------------------------------------------------------------

TARGET_KINDS = (
    "shared-region",
    "bench",
    "enterprise-company",
    "ring-canary",
    "preview",
    "test-resource",
    "global-service",
    "dev",
    "cron",
)
TARGET_KEYS = frozenset({"id", "kind", "ref", "configs", "owner", "purpose", "capabilities"})
MATRIX_KEYS = frozenset({"kinds", "supplied_by", "consumer", "params"})
CONFIG_GLOBS = ("workers/*/wrangler*.toml", "private/account/wrangler*.toml")
WORKFLOW_GLOB = ".github/workflows/*.yml"
# The regions.json fields that name a Cloudflare object or host. A target row that carries one of their values copied a name, which the row must reference instead (`ref`).
REGION_NAME_KEYS = frozenset(
    {
        "workerName",
        "proxyWorkerName",
        "mcpWorkerName",
        "signerWorkerName",
        "name",
        "controlD1",
        "forensicsQueue",
        "queue",
        "host",
        "proxyHost",
        "domain",
        "dataset",
    }
)
# (field, kind) of each owned object a regions.json row names; a `name` field is read inside its object.
REGION_SCRIPTS = ("workerName", "proxyWorkerName", "mcpWorkerName", "signerWorkerName")
REGION_BUCKETS = ("r2", "backupR2", "auditR2", "forensicsR2")
COMPANY_FAMILY = "control-d1"
COMPANY_RESOURCES = (
    ("script", "account-%s"),
    ("script", "proxy-%s"),
    ("d1", "account-%s"),
    ("bucket", "configs-%s"),
    ("bucket", "backups-%s"),
    ("bucket", "audit-%s"),
    ("queue", "backup-replicate-%s"),
    ("queue", "backup-replicate-%s-dlq"),
    ("queue", "forensics-compact-%s"),
)
# `- cron: '<x>'`, `- cron: "<x>"` or the unquoted `- cron: <x>` (valid YAML), with an optional trailing comment.
_CRON_LINE = re.compile(
    r"""^\s*-\s*cron:\s*(?:'([^']+)'|"([^"]+)"|([^\s'"#][^#]*?))\s*(?:\#.*)?$"""
)


def _walk_strings(node: object, out: list[str]) -> None:
    if isinstance(node, str):
        out.append(node)
    elif isinstance(node, dict):
        for value in node.values():
            _walk_strings(value, out)
    elif isinstance(node, list):
        for value in node:
            _walk_strings(value, out)


def read_regions(root: pathlib.Path) -> list[dict[str, Any]]:
    try:
        data = json.loads((root / "regions.json").read_text(encoding="utf-8"))
        rows = data["regions"]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise InventoryError("regions.json cannot be read: %s" % exc) from None
    if not isinstance(rows, list) or not rows:
        raise InventoryError("regions.json names no region")
    return rows


def region_names(regions: list[dict[str, Any]]) -> frozenset[str]:
    """Every value of a regions.json field that names an object or host (REGION_NAME_KEYS), anywhere in a row."""
    out: set[str] = set()

    def walk(node: object) -> None:
        if isinstance(node, dict):
            for key, value in node.items():
                if key in REGION_NAME_KEYS and isinstance(value, str) and value:
                    out.add(value)
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(regions)
    return frozenset(out)


def config_files(root: pathlib.Path) -> list[str]:
    """Every non-template wrangler config of the tree, repo-relative."""
    return sorted(
        {
            p.relative_to(root).as_posix()
            for g in CONFIG_GLOBS
            for p in root.glob(g)
            if ".template." not in p.name
        }
    )


def _toml(root: pathlib.Path, rel: str) -> dict[str, Any]:
    try:
        return tomllib.loads((root / rel).read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise InventoryError("%s cannot be read: %s" % (rel, exc)) from None


def config_objects(root: pathlib.Path, rel: str) -> tuple[set[tuple[str, str]], list[str]]:
    """((kind, name) the config deploys: its Worker names, D1 databases, buckets, queues, Durable Object namespaces and container applications; its cron strings)."""
    doc = _toml(root, rel)
    blocks = [doc] + [e for e in (doc.get("env") or {}).values() if isinstance(e, dict)]
    out: set[tuple[str, str]] = set()
    crons: list[str] = []
    for block in blocks:
        script = block.get("name") if isinstance(block.get("name"), str) else doc.get("name")
        if isinstance(block.get("name"), str):
            out.add(("script", block["name"]))
        for db in block.get("d1_databases") or []:
            if isinstance(db, dict) and isinstance(db.get("database_name"), str):
                out.add(("d1", db["database_name"]))
        for b in block.get("r2_buckets") or []:
            if isinstance(b, dict) and isinstance(b.get("bucket_name"), str):
                out.add(("bucket", b["bucket_name"]))
        queues = block.get("queues") or {}
        for role in ("producers", "consumers"):
            for q in queues.get(role) or [] if isinstance(queues, dict) else []:
                if isinstance(q, dict) and isinstance(q.get("queue"), str):
                    out.add(("queue", q["queue"]))
                if isinstance(q, dict) and isinstance(q.get("dead_letter_queue"), str):
                    out.add(("queue", q["dead_letter_queue"]))
        dos = (block.get("durable_objects") or {}).get("bindings") or []
        for d in dos:
            if isinstance(d, dict) and isinstance(script, str) and not d.get("script_name"):
                out.add(("do", "%s_%s" % (script, d.get("class_name"))))
        for c in block.get("containers") or []:
            if (
                isinstance(c, dict)
                and isinstance(script, str)
                and isinstance(c.get("class_name"), str)
            ):
                out.add(("container", "%s-%s" % (script, c["class_name"].lower())))
        crons.extend(
            c for c in (block.get("triggers") or {}).get("crons") or [] if isinstance(c, str)
        )
    return out, crons


def workflow_crons(root: pathlib.Path, rel: str) -> list[str]:
    """The `- cron: <x>` entries (quoted or not) under a workflow's `schedule:` key."""
    try:
        lines = (root / rel).read_text(encoding="utf-8").splitlines()
    except OSError as exc:
        raise InventoryError("%s cannot be read: %s" % (rel, exc)) from None
    out: list[str] = []
    inside = False
    indent = 0
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        lead = len(line) - len(line.lstrip())
        if stripped == "schedule:":
            inside, indent = True, lead
            continue
        if inside and lead <= indent:
            inside = False
        m = _CRON_LINE.match(line) if inside else None
        if m:
            out.append(next(g for g in m.groups() if g))
    return out


def scheduled_workflows(root: pathlib.Path) -> list[str]:
    return sorted(
        p.relative_to(root).as_posix()
        for p in root.glob(WORKFLOW_GLOB)
        if workflow_crons(root, p.relative_to(root).as_posix())
    )


def company_rings() -> tuple[str, ...]:
    return tuple(importlib.import_module("rediacc_ci.release.rings").COMPANY_RINGS)


def target_id(kind: str, ref: dict[str, Any]) -> str:
    """The id a row of KIND with REF must carry: one row per thing, so a second row for it collides."""
    if kind in ("shared-region", "bench"):
        return "%s:%s" % (kind, ref.get("region") or ref.get("bench"))
    if kind == "enterprise-company":
        return "%s:%s" % (kind, ref.get("family"))
    if kind == "ring-canary":
        return "%s:%s" % (kind, ref.get("ring"))
    if kind in ("preview", "test-resource"):
        if "pattern" in ref:
            return "%s:%s/%s" % (kind, ref["pattern"][0], ref["pattern"][1])
        return "%s:class/%s" % (kind, ref.get("class"))
    if kind in ("global-service", "dev"):
        return "%s:%s" % (kind, ref.get("config"))
    where = ref.get("config") or ref.get("workflow") or ref.get("stamp")
    return "cron:%s#%s" % (where, ref.get("cron", "daily"))


def submodule_absent(root: pathlib.Path, rel: str) -> bool:
    """True when REL lives in a `private/<sm>` submodule that this checkout has not populated (a public clone): its configs cannot be read, so a row naming one is left unchecked rather than refused."""
    parts = pathlib.PurePosixPath(rel).parts
    if len(parts) < 3 or parts[0] != "private":
        return False
    sub = root / parts[0] / parts[1]
    return not sub.is_dir() or not any(sub.iterdir())


def _owner_resolves(root: pathlib.Path, owner: str) -> bool:
    return bool(owner) and (root / owner).exists()


def validate_target(
    raw: object,
    *,
    root: pathlib.Path,
    regions: list[dict[str, Any]],
    rows: list[Row],
    matrix: dict[str, Any],
    where: str = "target",
) -> dict[str, Any]:
    """The row, or InventoryError naming the first rule it breaks: an unknown key or kind, a missing owner or purpose, an owner that names no path, an id other than the derived one, a reference that resolves to nothing, a template or missing config, a capability the matrix does not define, or a copied regions.json name."""
    if not isinstance(raw, dict):
        raise InventoryError("%s is not an object" % where)
    extra = set(raw) - TARGET_KEYS
    if extra:
        raise InventoryError("%s carries unknown key(s) %s" % (where, ", ".join(sorted(extra))))
    kind = _text(raw, "kind", where)
    if kind not in TARGET_KINDS:
        raise InventoryError(
            "%s: kind %r is not one of %s" % (where, kind, ", ".join(TARGET_KINDS))
        )
    owner = _text(raw, "owner", where)
    _text(raw, "purpose", where)
    if not _owner_resolves(root, owner) and not submodule_absent(root, owner):
        raise InventoryError("%s: owner %r names no path in the tree" % (where, owner))
    ref = raw.get("ref")
    if not isinstance(ref, dict) or not ref:
        raise InventoryError("%s: 'ref' is missing" % where)
    ids = [str(r.get("id")) for r in regions]
    if kind == "shared-region" and ref.get("region") not in ids:
        raise InventoryError("%s: region %r is not a regions.json id" % (where, ref.get("region")))
    if kind == "bench":
        benched = [str(r.get("id")) for r in regions if isinstance(r.get("bench"), dict)]
        if ref.get("bench") not in benched:
            raise InventoryError(
                "%s: bench %r is no regions.json bench block" % (where, ref.get("bench"))
            )
    if kind == "enterprise-company" and ref.get("family") != COMPANY_FAMILY:
        raise InventoryError("%s: the company family is read from %r" % (where, COMPANY_FAMILY))
    if kind == "ring-canary" and ref.get("ring") not in company_rings():
        raise InventoryError("%s: ring %r is not in rings.COMPANY_RINGS" % (where, ref.get("ring")))
    if kind in ("preview", "test-resource"):
        if "pattern" in ref:
            pat = ref["pattern"]
            if not (isinstance(pat, list) and len(pat) == 2) or not any(
                r.kind == pat[0] and r.pattern == pat[1] for r in rows
            ):
                raise InventoryError("%s: no registry pattern row %r" % (where, pat))
        elif ref.get("class") not in REAP_CLASSES:
            raise InventoryError(
                "%s: a registry reference needs 'pattern' or a reapable 'class'" % where
            )
    if (
        kind in ("global-service", "dev", "cron")
        and "config" in ref
        and not submodule_absent(root, ref["config"])
    ):
        rel = ref["config"]
        if rel not in config_files(root):
            raise InventoryError("%s: config %r is no non-template wrangler config" % (where, rel))
        if kind == "cron" and ref.get("cron") not in config_objects(root, rel)[1]:
            raise InventoryError("%s: %s declares no cron %r" % (where, rel, ref.get("cron")))
    if kind == "cron" and "workflow" in ref:
        rel = ref["workflow"]
        if not (root / rel).is_file() or ref.get("cron") not in workflow_crons(root, rel):
            raise InventoryError(
                "%s: %s declares no schedule cron %r" % (where, rel, ref.get("cron"))
            )
    if kind == "cron" and "stamp" in ref:
        writer = ref.get("writer", "")
        if not (root / writer).is_file() or ref["stamp"] not in (root / writer).read_text("utf-8"):
            raise InventoryError(
                "%s: writer %r does not name the stamp %r" % (where, writer, ref["stamp"])
            )
    if kind == "cron" and not ({"config", "workflow", "stamp"} & set(ref)):
        raise InventoryError("%s: a cron row references a config, a workflow or a stamp" % where)
    if kind in ("global-service", "dev") and "config" not in ref:
        raise InventoryError("%s: a %s row references its config" % (where, kind))
    for rel in raw.get("configs") or []:
        if rel not in config_files(root) and not submodule_absent(root, rel):
            raise InventoryError("%s: config %r is no non-template wrangler config" % (where, rel))
    if raw.get("id") != target_id(kind, ref):
        raise InventoryError(
            "%s: id %r is not the derived %r" % (where, raw.get("id"), target_id(kind, ref))
        )
    caps = raw.get("capabilities") or {}
    if not isinstance(caps, dict) or any(not isinstance(v, dict) for v in caps.values()):
        raise InventoryError("%s: 'capabilities' maps a capability to its parameters" % where)
    unknown = sorted(set(caps) - set(matrix))
    if unknown:
        raise InventoryError("%s: capability %s is not in the matrix" % (where, ", ".join(unknown)))
    copied = sorted(set(_strings_of(raw)) & region_names(regions))
    if copied:
        raise InventoryError(
            "%s carries %s, a name regions.json holds; reference it through 'ref' instead"
            % (where, ", ".join(copied))
        )
    return raw


def _strings_of(raw: dict[str, Any]) -> list[str]:
    out: list[str] = []
    _walk_strings(raw, out)
    return out


def validate_matrix(matrix: object) -> dict[str, Any]:
    if not isinstance(matrix, dict):
        raise InventoryError("'matrix' is not an object")
    for cap, spec in matrix.items():
        if not isinstance(spec, dict) or set(spec) - MATRIX_KEYS:
            raise InventoryError("matrix %s: keys are %s" % (cap, ", ".join(sorted(MATRIX_KEYS))))
        kinds = spec.get("kinds")
        if not isinstance(kinds, list) or not kinds or set(kinds) - set(TARGET_KINDS):
            raise InventoryError("matrix %s: 'kinds' is a non-empty list of target kinds" % cap)
        if not isinstance(spec.get("supplied_by"), str) or not spec["supplied_by"].strip():
            raise InventoryError("matrix %s: 'supplied_by' is missing" % cap)
    return matrix


def validate_targets(
    doc: dict[str, Any], root: pathlib.Path | None = None, *, complete: bool = True
) -> list[dict[str, Any]]:
    """Every target row validated against the tree and a duplicate id refused; with COMPLETE (every read), every regions.json id and bench block held by a row. A verb writing the inventory row by row validates without COMPLETE."""
    root = root or CODE_ROOT
    regions = read_regions(root)
    rows = resources(doc)
    matrix = validate_matrix(doc.get("matrix") or {})
    seen: set[str] = set()
    out = []
    for i, raw in enumerate(doc.get("targets") or []):
        row = validate_target(
            raw, root=root, regions=regions, rows=rows, matrix=matrix, where="targets[%d]" % i
        )
        if row["id"] in seen:
            raise InventoryError("target %s is declared twice" % row["id"])
        seen.add(row["id"])
        out.append(row)
    if not complete:
        return out
    for r in regions:
        rid = str(r.get("id"))
        if "shared-region:%s" % rid not in seen:
            raise InventoryError("regions.json id %r has no shared-region row" % rid)
        if isinstance(r.get("bench"), dict) and "bench:%s" % rid not in seen:
            raise InventoryError("the bench block of %r has no bench row" % rid)
    return out


def coverage_gaps(doc: dict[str, Any], root: pathlib.Path | None = None) -> list[str]:
    """What the inventory leaves without a row: a non-template wrangler config no row names, a cron string or `schedule:` entry with no cron row, a config two rows name."""
    root = root or CODE_ROOT
    named: dict[str, int] = {}
    cron_refs: set[tuple[str, str]] = set()
    for row in doc.get("targets") or []:
        for rel in (row.get("configs") or []) + (
            [row["ref"]["config"]] if row["kind"] in ("global-service", "dev") else []
        ):
            named[rel] = named.get(rel, 0) + 1
        if row["kind"] == "cron":
            ref = row["ref"]
            cron_refs.add(
                (
                    ref.get("config") or ref.get("workflow") or ref.get("stamp"),
                    ref.get("cron", "daily"),
                )
            )
    gaps = ["config %s has no row" % rel for rel in config_files(root) if rel not in named]
    gaps += [
        "config %s is named by %d rows" % (rel, n) for rel, n in sorted(named.items()) if n > 1
    ]
    for rel in config_files(root):
        gaps += [
            "cron %r of %s has no cron row" % (c, rel)
            for c in config_objects(root, rel)[1]
            if (rel, c) not in cron_refs
        ]
    for rel in scheduled_workflows(root):
        gaps += [
            "schedule %r of %s has no cron row" % (c, rel)
            for c in workflow_crons(root, rel)
            if (rel, c) not in cron_refs
        ]
    return gaps


@dataclasses.dataclass
class Resolved:
    """A target row with its owned objects resolved from their sources at read time."""

    id: str
    kind: str
    owner: str
    capabilities: dict[str, Any]
    resources: set[tuple[str, str]] = dataclasses.field(default_factory=set)
    patterns: set[tuple[str, str]] = dataclasses.field(default_factory=set)
    crons: list[str] = dataclasses.field(default_factory=list)
    company: bool = False
    # A company target's printable name of each object: the company label replaced by `<company:<key>>`, so a report or a baseline id never carries the label.
    aliases: dict[tuple[str, str], str] = dataclasses.field(default_factory=dict)


def _region_objects(entry: dict[str, Any], bench: bool) -> set[tuple[str, str]]:
    out: set[tuple[str, str]] = set()
    for key in REGION_SCRIPTS:
        if isinstance(entry.get(key), str):
            out.add(("script", entry[key]))
    d1 = entry.get("d1")
    if isinstance(d1, dict) and isinstance(d1.get("name"), str):
        out.add(("d1", d1["name"]))
    for key in REGION_BUCKETS:
        obj = entry.get(key)
        if isinstance(obj, dict) and isinstance(obj.get("name"), str):
            out.add(("bucket", obj["name"]))
    if isinstance(entry.get("forensicsQueue"), str):
        out.add(("queue", entry["forensicsQueue"]))
    if bench:
        if isinstance(entry.get("controlD1"), str):
            out.add(("d1", entry["controlD1"]))
        if isinstance(entry.get("queue"), str):
            out.add(("queue", entry["queue"]))
    return out


def company_id_key(company_id: str) -> str:
    """The key a company row carries in a tracked file: the sha256 of its opaque id, first 8 hex digits."""
    return hashlib.sha256(company_id.encode("utf-8")).hexdigest()[:8]


def targets(
    root: pathlib.Path | None = None,
    *,
    doc: dict[str, Any] | None = None,
    companies: Callable[[], list[dict[str, Any]]] | None = None,
) -> list[Resolved]:
    """Every target with its owned objects, resolved from regions.json, the wrangler configs, the registry and, for the company family, COMPANIES (rows with `id` and `name`, read at call time from the control databases through enterprise.registry; None leaves the family unexpanded). Names are never copied into the inventory, so this is the one reader."""
    root = root or CODE_ROOT
    doc = doc if doc is not None else load(inventory_path(root))
    by_id = {str(r["id"]): r for r in read_regions(root)}
    rows = resources(doc)
    out: list[Resolved] = []
    for row in validate_targets(doc, root):
        kind, ref = row["kind"], row["ref"]
        res = Resolved(row["id"], kind, row["owner"], dict(row.get("capabilities") or {}))
        if kind == "shared-region":
            res.resources |= _region_objects(by_id[ref["region"]], False)
        elif kind == "bench":
            res.resources |= _region_objects(by_id[ref["bench"]]["bench"], True)
        elif kind in ("preview", "test-resource"):
            if "pattern" in ref:
                res.patterns.add((ref["pattern"][0], ref["pattern"][1]))
            else:
                res.resources |= {
                    (r.kind, r.name) for r in rows if r.name and r.cls == ref["class"]
                }
                res.patterns |= {
                    (r.kind, r.pattern) for r in rows if r.pattern and r.cls == ref["class"]
                }
        elif kind == "cron":
            res.crons.append(ref.get("cron", "daily"))
        configs = list(row.get("configs") or [])
        if kind in ("global-service", "dev"):
            configs.append(ref["config"])
        for rel in configs:
            if submodule_absent(root, rel):
                continue
            objs, crons = config_objects(root, rel)
            res.resources |= objs
            if kind != "cron":
                res.crons.extend(crons)
        if kind == "enterprise-company" and companies is not None:
            for company in companies():
                name, cid = str(company["name"]), str(company["id"])
                one = Resolved(
                    "enterprise-company:%s" % company_id_key(cid),
                    kind,
                    row["owner"],
                    res.capabilities,
                    company=True,
                )
                one.resources = {(k, fmt % name) for k, fmt in COMPANY_RESOURCES}
                alias = "<company:%s>" % company_id_key(cid)
                one.aliases = {(k, fmt % name): fmt % alias for k, fmt in COMPANY_RESOURCES}
                out.append(one)
            continue
        out.append(res)
    return out


def _kv(pairs: Sequence[str]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for pair in pairs:
        key, sep, value = pair.partition("=")
        if not sep or not key:
            raise InventoryError("%r is not key=value" % pair)
        out[key] = value
    return out


def target_add(
    kind: str,
    ref: dict[str, Any],
    *,
    owner: str,
    purpose: str,
    configs: Sequence[str] = (),
    path: pathlib.Path | None = None,
    root: pathlib.Path | None = None,
) -> dict[str, Any]:
    """Add a target row; its id is derived from KIND and REF, and the whole inventory is re-validated before it is written."""
    row: dict[str, Any] = {"id": target_id(kind, ref), "kind": kind, "ref": ref}
    if configs:
        row["configs"] = list(configs)
    row.update(owner=owner, purpose=purpose)
    with editing(path) as doc:
        if any(t.get("id") == row["id"] for t in doc["targets"]):
            raise InventoryError(
                "target %s already exists; change it with `target set`" % row["id"]
            )
        doc["targets"].append(row)
        doc["targets"].sort(key=lambda t: (TARGET_KINDS.index(t["kind"]), t["id"]))
        validate_targets(doc, root, complete=False)
    return row


def target_set(
    target: str,
    *,
    owner: str = "",
    purpose: str = "",
    configs: Sequence[str] = (),
    capability: str = "",
    params: dict[str, Any] | None = None,
    drop: str = "",
    path: pathlib.Path | None = None,
    root: pathlib.Path | None = None,
) -> dict[str, Any]:
    """Change a target row: its owner, purpose or configs, declare a capability with its parameters, or drop one."""
    with editing(path) as doc:
        match = [t for t in doc["targets"] if t.get("id") == target]
        if not match:
            raise InventoryError("no target %s" % target)
        row = match[0]
        if owner:
            row["owner"] = owner
        if purpose:
            row["purpose"] = purpose
        if configs:
            row["configs"] = list(configs)
        if capability:
            row.setdefault("capabilities", {})[capability] = dict(params or {})
        if drop:
            (row.get("capabilities") or {}).pop(drop, None)
        validate_targets(doc, root, complete=False)
    return row


def matrix_set(
    capability: str,
    *,
    kinds: Sequence[str],
    supplied_by: str,
    consumer: str = "",
    params: Sequence[str] = (),
    path: pathlib.Path | None = None,
) -> dict[str, Any]:
    spec: dict[str, Any] = {"kinds": list(kinds), "supplied_by": supplied_by}
    if consumer:
        spec["consumer"] = consumer
    if params:
        spec["params"] = list(params)
    with editing(path) as doc:
        doc["matrix"][capability] = spec
        validate_matrix(doc["matrix"])
    return spec


# --- the reaper (INV3) ----------------------------------------------------------------------------

# The cf_retire step that deletes each kind, in cf_retire's order (Workers before what they bind). A Durable Object namespace has no delete of its own: the Worker's delete runs with `?force=true`, which takes the Worker's own namespaces with it, so a namespace another Worker binds (`durable_object` in `Inventory.bound`) holds the Worker as a foreign binder.
REAP_STEPS = {
    "script": "worker",
    "container": "container",
    "queue": "queue",
    "d1": "d1",
    "bucket": "r2",
    "pages": "pages",
}
REAP_ORDER = ("worker", "container", "queue", "d1", "r2", "pages")
# The binding key `cf_leftovers.Inventory.bound` files each kind under.
BOUND_KEYS = {"script": "script", "d1": "d1", "bucket": "r2", "queue": "queue"}


def _module(name: str) -> Any:
    """cf_leftovers and cf_retire, imported when the reaper runs: cf_leftovers imports this module, so a top-level import would be a cycle, and the create sites that import this module never need either."""
    return importlib.import_module("rediacc_ci.housekeeping.%s" % name)


@dataclasses.dataclass
class Reap:
    """One expired row the reaper judged: its delete action (None when the object is absent), and why it is refused, if it is."""

    row: Row
    action: Any = None
    refusals: list[str] = dataclasses.field(default_factory=list)


def live_index(inv: Any) -> dict[tuple[str, str], dict[str, Any]]:
    """(kind, name) -> {oid, jurisdiction} of every live object in the registry's kinds."""
    out: dict[tuple[str, str], dict[str, Any]] = {}
    for name in inv.scripts:
        out[("script", name)] = {"oid": name}
    for d in inv.d1:
        out[("d1", d.get("name", ""))] = {"oid": d.get("uuid", "")}
    for b in inv.buckets:
        out[("bucket", b["name"])] = {"oid": b["name"], "jurisdiction": b.get("jurisdiction")}
    for q in inv.queues:
        out[("queue", q.get("queue_name", ""))] = {"oid": q.get("queue_id", "")}
    for c in inv.containers:
        out[("container", c.get("name", ""))] = {"oid": c.get("id", "")}
    for n in inv.namespaces:
        out[("do", n.get("name", ""))] = {"oid": n.get("id", "")}
    for pg in inv.pages:
        out[("pages", pg.get("name", ""))] = {"oid": pg.get("name", "")}
    return out


def _holders(row: Row, found: dict[str, Any], bound: dict) -> set[tuple[str, str]]:
    key = BOUND_KEYS.get(row.kind)
    if key is None:
        return set()
    target = found["oid"] if row.kind == "d1" else row.name
    holders = set(bound.get((key, target), set()))
    if row.kind == "script":
        holders |= bound.get(("service", row.name), set())
        holders |= bound.get(("durable_object", row.name), set())
    return holders


COMPANY_CONFIG_GLOB = "workers/*/enterprise.*.toml"


def company_config_strings(root: pathlib.Path) -> set[str]:
    """Every string the registered company configs (`workers/*/enterprise.<name>.toml`, templates excepted) carry: their Worker, D1 and bucket names and the D1 uuids. Those files are gitignored and outside `configured`'s wrangler globs, so the carrying set never saw them."""
    cfl = _module("cf_leftovers")
    out: set[str] = set()
    for path in sorted(root.glob(COMPANY_CONFIG_GLOB)):
        if ".template." in path.name:
            continue
        try:
            cfl._strings(tomllib.loads(path.read_text(encoding="utf-8")), out)
        except (tomllib.TOMLDecodeError, OSError) as exc:
            raise cfl.CfError("%s cannot be read: %s" % (path, exc)) from None
    return out


def plan_reap(
    rows: list[Row],
    inv: Any,
    *,
    root: pathlib.Path,
    now: datetime.datetime,
    masker: Any,
    only: Sequence[str] = (),
) -> tuple[list[Reap], list[str]]:
    """(the expired rows of a reapable class with their actions and refusals, refusals of `only` names no such row carries). Nothing is deleted here."""
    cfl, retire = _module("cf_leftovers"), _module("cf_retire")
    scripts, dbs = cfl.configured(root)
    carried = scripts | dbs | cfl.declared(root)
    company_named = company_config_strings(root)
    live = live_index(inv)
    bound = inv.bound()
    expired = [r for r in rows if r.name and r.cls in REAP_CLASSES and r.expired(now)]
    refused: list[str] = []
    if only:
        wanted = set(only)
        refused = [
            "%s: no expired test, drill, lab or preview row carries it; the reaper deletes registered rows only"
            % masker.mask(name)
            for name in sorted(wanted - {r.name for r in expired})
        ]
        expired = [r for r in expired if r.name in wanted]
    reaped_scripts = {r.name for r in expired if r.kind == "script"}
    out: list[Reap] = []
    for row in expired:
        item = Reap(row)
        if row.name in carried:
            item.refusals.append("a deploy config carries this name")
        if masker.mask(row.name) != row.name and row.cls not in ("test", "lab"):
            item.refusals.append(
                "company-shaped name on a %s row (only a test or lab row reaps one)" % row.cls
            )
        step = REAP_STEPS.get(row.kind)
        if step is None:
            item.refusals.append(
                "a %s goes with its Worker; register and reap the Worker" % row.kind
            )
        found = live.get((row.kind, row.name))
        if row.name in company_named or (found is not None and found["oid"] in company_named):
            item.refusals.append(
                "a registered company config still names this; remove the company first"
            )
        if found is not None and step is not None:
            foreign = sorted(
                text
                for who, text in _holders(row, found, bound)
                if who and who not in reaped_scripts and who != row.name
            )
            if foreign:
                item.refusals.append("still bound by %s" % ", ".join(foreign))
            item.action = retire.Action(
                step,
                row.name,
                found["oid"],
                "expired %s row of %s" % (row.cls, row.owner),
                jurisdiction=found.get("jurisdiction"),
            )
        out.append(item)
    out.sort(
        key=lambda r: (
            REAP_ORDER.index(r.action.step) if r.action else -1,
            r.row.kind,
            r.row.name,
        )
    )
    return out, refused


def reap(
    root: pathlib.Path,
    account: str,
    client: Any,
    *,
    write: bool,
    masker: Any,
    now: datetime.datetime | None = None,
    only: Sequence[str] = (),
    path: pathlib.Path | None = None,
) -> int:
    """Delete the expired test, drill, lab and preview rows through cf_retire's delete path (`write`), or list them (the default). A row whose delete reads back as absent is forgotten. 0: a dry run, or every delete read back; 1: a refusal or a failed delete under `write`."""
    cfl, retire = _module("cf_leftovers"), _module("cf_retire")
    now = now or utc_now()
    reg = path or inventory_path(root)
    rows = resources(load(reg))
    get = retire._getter(client)
    items, refused = plan_reap(
        rows, cfl.read_inventory(account, "", get), root=root, now=now, masker=masker, only=only
    )
    verb = "delete" if write else "would delete"
    for line in refused:
        print("REFUSED %s" % line)
    for item in items:
        shown = "%-9s %s" % (item.row.kind, masker.mask(item.row.name))
        if item.refusals:
            print("REFUSED %s: %s" % (shown, masker.mask("; ".join(item.refusals))))
        elif item.action is None:
            print(
                "ABSENT  %s: not in the account; %s the row"
                % (shown, "forget" if write else "would forget")
            )
        else:
            print("REAP    %s: %s (%s)" % (shown, verb, item.action.reason))
    refusals = len(refused) + sum(1 for i in items if i.refusals)
    if not write:
        print(
            "cf_inventory reap: dry run; %d expired row(s), %d refused; nothing deleted"
            % (len(items), refusals)
        )
        return 0
    if refusals:
        print("cf_inventory reap: a refusal stands, so nothing is deleted", file=sys.stderr)
        return 1
    failed = 0
    raised: set[tuple[str, str]] = set()
    for item in items:
        if item.action is None:
            continue
        try:
            retire.run_action(client, account, item.action)
        except cfl.CfError as exc:
            print(
                "FAILED  %s %s: %s"
                % (item.row.kind, masker.mask(item.row.name), masker.mask(str(exc)))
            )
            raised.add((item.row.kind, item.row.name))
            failed += 1
    after = live_index(cfl.read_inventory(account, "", get))
    forgotten = 0
    for item in items:
        if (item.row.kind, item.row.name) in raised:
            continue
        if (item.row.kind, item.row.name) in after:
            print(
                "PRESENT %s %s: still listed after the delete; the row stays"
                % (item.row.kind, masker.mask(item.row.name))
            )
            failed += 1
            continue
        forget(item.row.kind, item.row.name, path=reg)
        forgotten += 1
    print("cf_inventory reap: %d deleted or absent and forgotten, %d failed" % (forgotten, failed))
    return 1 if failed else 0


# --- the verbs ------------------------------------------------------------------------------------


def _ttl(text: str) -> int | str:
    if text == PERMANENT:
        return PERMANENT
    try:
        return int(text)
    except ValueError:
        raise argparse.ArgumentTypeError(
            "%r is neither an integer nor %r" % (text, PERMANENT)
        ) from None


def parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="cf_inventory", description=__doc__.splitlines()[0])
    sub = p.add_subparsers(dest="verb", required=True)
    ls = sub.add_parser("list")
    ls.add_argument("--json", action="store_true")
    reg = sub.add_parser("register")
    reg.add_argument("kind", choices=KINDS)
    reg.add_argument("name", nargs="?", default="")
    reg.add_argument("--pattern", default="")
    reg.add_argument("--owner", required=True)
    reg.add_argument("--purpose", required=True)
    reg.add_argument("--ttl-hours", required=True, type=_ttl)
    reg.add_argument("--class", dest="cls", required=True, choices=CLASSES)
    tg = sub.add_parser("target")
    tsub = tg.add_subparsers(dest="target_verb", required=True)
    ta = tsub.add_parser("add")
    ta.add_argument("kind", choices=TARGET_KINDS)
    ta.add_argument(
        "--ref", action="append", default=[], help="key=value; pattern=<kind>:<pattern>"
    )
    ta.add_argument("--config", action="append", default=[])
    ta.add_argument("--owner", required=True)
    ta.add_argument("--purpose", required=True)
    ts = tsub.add_parser("set")
    ts.add_argument("id")
    ts.add_argument("--owner", default="")
    ts.add_argument("--purpose", default="")
    ts.add_argument("--config", action="append", default=[])
    ts.add_argument("--capability", default="")
    ts.add_argument("--param", action="append", default=[])
    ts.add_argument("--drop-capability", default="")
    tl = tsub.add_parser("list")
    tl.add_argument("--json", action="store_true")
    mx = sub.add_parser("matrix")
    msub = mx.add_subparsers(dest="matrix_verb", required=True)
    ms = msub.add_parser("set")
    ms.add_argument("capability")
    ms.add_argument("--kinds", required=True)
    ms.add_argument("--supplied-by", required=True)
    ms.add_argument("--consumer", default="")
    ms.add_argument("--params", default="")
    rp = sub.add_parser("reap")
    rp.add_argument("--write", action="store_true")
    rp.add_argument("--only", nargs="+", default=[])
    rp.add_argument("--unmasked", action="store_true")
    ex = sub.add_parser("expire")
    ex.add_argument("kind", choices=KINDS)
    ex.add_argument("name")
    fg = sub.add_parser("forget")
    fg.add_argument("kind", choices=KINDS)
    fg.add_argument("name", nargs="?", default="")
    fg.add_argument("--id", dest="row_id", default="")
    return p


def _print_rows(rows: list[Row], now: datetime.datetime) -> None:
    for row in rows:
        at = row.expires_at()
        state = "expired" if row.expired(now) else ("expires %s" % stamp(at) if at else "no expiry")
        print(
            "%-9s %-40s %-7s %s  (%s; owner %s)"
            % (row.kind, row.label, row.cls, state, row.purpose, row.owner)
        )


def _ref(pairs: Sequence[str]) -> dict[str, Any]:
    ref = _kv(pairs)
    if "pattern" in ref:
        kind, _sep, pattern = ref["pattern"].partition(":")
        ref["pattern"] = [kind, pattern]
    return ref


def main_target(args: argparse.Namespace) -> int:
    if args.target_verb == "add":
        row = target_add(
            args.kind, _ref(args.ref), owner=args.owner, purpose=args.purpose, configs=args.config
        )
        print("cf_inventory: target %s added" % row["id"])
        return 0
    if args.target_verb == "set":
        row = target_set(
            args.id,
            owner=args.owner,
            purpose=args.purpose,
            configs=args.config,
            capability=args.capability,
            params=_kv(args.param),
            drop=args.drop_capability,
        )
        print("cf_inventory: target %s set" % row["id"])
        return 0
    resolved = targets()
    if args.json:
        print(
            json.dumps(
                [
                    {
                        "id": r.id,
                        "kind": r.kind,
                        "owner": r.owner,
                        "capabilities": r.capabilities,
                        "resources": sorted(r.resources),
                        "patterns": sorted(r.patterns),
                        "crons": r.crons,
                    }
                    for r in resolved
                ],
                indent=2,
            )
        )
    else:
        for r in resolved:
            print(
                "%-50s %3d object(s) %d pattern(s) %d cron(s)"
                % (r.id, len(r.resources), len(r.patterns), len(r.crons))
            )
        print("cf_inventory: %d target row(s)" % len(resolved))
    return 0


def main_reap(args: argparse.Namespace, client: Any = None) -> int:
    """The `reap` verb: credentials, the masker, then `reap` over this tree's registry. 2 when it cannot start or cannot read."""
    cfl, retire = _module("cf_leftovers"), _module("cf_retire")
    leak = importlib.import_module("rediacc_ci.quality.enterprise_leak")
    token, account = cfl.credentials()
    if client is None:
        if not token or not account:
            print(
                "cf_inventory reap: CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are required",
                file=sys.stderr,
            )
            return 2
        client = retire.Client(token)
    try:
        masker, refusal = leak.report_masker(
            ["--unmasked"] if args.unmasked else [], os.environ, "cf_inventory reap"
        )
    except leak.LeakSetupError as exc:
        print("cf_inventory reap: names cannot be masked: %s" % exc, file=sys.stderr)
        return 2
    if masker is None:
        print(refusal, file=sys.stderr)
        return 2
    try:
        return reap(CODE_ROOT, account, client, write=args.write, masker=masker, only=args.only)
    except cfl.CfError as exc:
        print("cf_inventory reap: cannot read: %s" % masker.mask(str(exc)), file=sys.stderr)
        return 2


def main(argv: list[str]) -> int:
    try:
        args = parser().parse_args(argv)
    except SystemExit as exc:
        return 2 if exc.code else 0
    try:
        if args.verb == "list":
            doc = load()
            rows = resources(doc)
            if args.json:
                print(json.dumps([r.to_json() for r in rows], indent=2))
            else:
                _print_rows(rows, utc_now())
                print("cf_inventory: %d resource row(s)" % len(rows))
            return 0
        if args.verb == "register":
            if bool(args.name) == bool(args.pattern):
                print("cf_inventory: give exactly one of NAME and --pattern", file=sys.stderr)
                return 2
            row = register(
                args.kind,
                args.name,
                pattern=args.pattern,
                owner=args.owner,
                purpose=args.purpose,
                ttl_hours=args.ttl_hours,
                cls=args.cls,
            )
            print("cf_inventory: %s %s registered (class %s)" % (row.kind, row.label, row.cls))
            return 0
        if args.verb == "target":
            return main_target(args)
        if args.verb == "matrix":
            spec = matrix_set(
                args.capability,
                kinds=[k for k in args.kinds.split(",") if k],
                supplied_by=args.supplied_by,
                consumer=args.consumer,
                params=[p for p in args.params.split(",") if p],
            )
            print(
                "cf_inventory: matrix %s set for %s" % (args.capability, ", ".join(spec["kinds"]))
            )
            return 0
        if args.verb == "reap":
            return main_reap(args)
        if args.verb == "expire":
            row = expire(args.kind, args.name)
            print("cf_inventory: %s %s expired at %s" % (row.kind, row.label, row.expired_at))
            return 0
        if args.verb == "forget":
            if bool(args.name) == bool(args.row_id):
                print("cf_inventory: give exactly one of NAME and --id", file=sys.stderr)
                return 2
            if args.row_id:
                row = forget(args.kind, args.row_id, by_id=True)
                print("cf_inventory: %s row %s forgotten" % (row.kind, args.row_id))
                return 0
            row = forget(args.kind, args.name)
            print("cf_inventory: %s %s forgotten" % (row.kind, row.label))
            return 0
    except InventoryError as exc:
        print("cf_inventory: %s" % exc, file=sys.stderr)
        return 1
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
