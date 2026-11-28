"""The Cloudflare owner registry: every test, drill, lab and preview resource has an owner, a purpose and a TTL (agent/plans/PLAN-cloud-inventory.md, INV1).

    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory list [--json]
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory register KIND NAME --owner PATH --purpose TEXT --ttl-hours N|permanent --class CLASS
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory register KIND --pattern PATTERN --owner PATH --purpose TEXT --ttl-hours N|permanent --class CLASS
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory expire KIND NAME
    PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory forget KIND NAME
    PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile deploy-workers -- \\
      python3 -m rediacc_ci.housekeeping.cf_inventory reap [--write] [--only NAME ...] [--unmasked]

THE FILE. `.ci/config/cloud-inventory.json` is tracked and read at a tree, so a diff shows what was registered and the gate (`cf_leftovers --check`, check:ci-cf-inventory) reads the current set without folding a ledger. It is written only through these verbs (and the `create` helper below), never by hand: `load` refuses a hand-shaped row (an unknown kind or class, a missing owner, purpose, created_at or TTL, a row naming both or neither of `name` and `pattern`).

A ROW. `kind` (script, d1, bucket, queue, container, do, pages), `name` or `pattern` (a name family: `<n>` digits, `<w>` a lowercase word, `<region>` a regions.json id, `<run>` and `<attempt>` digits, `<sha8>` eight hex digits), `owner` (the repository path or plan that creates it), `purpose`, `created_at` (UTC, `%Y-%m-%dT%H:%M:%SZ`), `ttl_hours` (a positive integer, or `permanent`), `class` (`test`, `drill`, `preview`, `lab`, or `infra` for a permanent resource no deploy config carries), and `expired_at` once `expire` has run. An exact row expires at `created_at + ttl_hours` (or at `expired_at`); a pattern row never expires as a whole, because its instances are judged by their owner (the PR reaper for `pr-<n>`).

THE CREATE HELPER. `create(kind, name, claim, run=...)` registers first and creates second, so a crash between the two leaves a registered row the reaper can expire, never an unregistered resource. A name a pattern or exact row already covers is not registered again. A `Claim` whose `carried_by` is `config:<rel>` is a name a deploy config carries (the bench buckets bench_preflight creates): the helper checks the config names it and writes no row, because the config is the row. `carried_by="registry"` is a name an existing row or pattern must already cover (a control database, a migration-test clone): nothing is written, and an uncovered name is refused before the create runs. `carried_by="control-d1"` is an Enterprise company resource the control database accounts for: no row is written and the name is never printed, because a company name must not reach a tracked file. `company_claim` picks between a lab row (a bench company labelled `proof-*` or the fake `acme`) and `control-d1`.

The argv is built here (`create_argv`) so the create commands of test, drill and lab code live in one file: `git grep -nE 'd1 create|r2 bucket create|queues create' -- .ci/rediacc_ci` names this file and the production deploy files only (deploy_www.py and d1_relocate.py), and test_cf_inventory.py asserts it.

THE REAPER (INV3). `reap` takes the exact rows of class test, drill, lab or preview whose TTL has passed and deletes each through cf_retire's delete path (`cf_retire.run_action`, in cf_retire's order). DRY RUN IS THE DEFAULT: without `--write` it sends GETs only and lists what it would delete. It refuses, and under `--write` deletes nothing while any refusal stands: a name a deploy config carries (`cf_leftovers.configured` and `declared`), a company-shaped name on a row that is not test or lab (printed masked), a name `--only` asks for that no expired row carries (printed masked), an object still bound by a Worker outside the reap, and a Durable Object namespace (it goes with its Worker). A row is forgotten only after a fresh listing no longer holds its object; an object already absent is forgotten without a delete. A pattern row is never reaped, because its owner judges its instances.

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
PLACEHOLDERS = {
    "n": "[0-9]+",
    "w": "[a-z]+",
    "region": "",  # the regions.json ids, read at match time (`_region_alternation`)
    "run": "[0-9]+",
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


def inventory_path(root: pathlib.Path | None = None) -> pathlib.Path:
    """The registry of ROOT; without one, the registry of the tree this module is in (not `paths.repo_root()`): the rows describe the code beside them, so a run from a scratch root (`REDIACC_CI_ROOT`) still reads the registry its own create sites are covered by."""
    return (root or CODE_ROOT) / INVENTORY_REL


def empty_doc() -> dict[str, Any]:
    return {"schema": SCHEMA, "resources": [], "targets": [], "matrix": {}}


def parse_doc(doc: object, where: str = INVENTORY_REL) -> dict[str, Any]:
    """The validated document: every resource row checked, a duplicate (kind, name or pattern) refused."""
    if not isinstance(doc, dict) or doc.get("schema") != SCHEMA:
        raise InventoryError("%s: not a schema %d inventory" % (where, SCHEMA))
    rows = doc.get("resources")
    if not isinstance(rows, list):
        raise InventoryError("%s: 'resources' is not a list" % where)
    seen: set[tuple[str, str]] = set()
    for i, raw in enumerate(rows):
        row = validate_row(raw, "%s resources[%d]" % (where, i))
        key = (row.kind, row.label)
        if key in seen:
            raise InventoryError("%s: %s %s is registered twice" % (where, row.kind, row.label))
        seen.add(key)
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


def forget(kind: str, name: str, *, path: pathlib.Path | None = None) -> Row:
    """Drop a row (the reaper does it once the delete reads back as absent)."""
    with editing(path) as doc:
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


def _config_strings(rel: str, root: pathlib.Path) -> set[str]:
    path = pathlib.Path(rel)
    if not path.is_absolute():
        path = root / rel
    try:
        data = tomllib.loads(path.read_text(encoding="utf-8"))
    except (OSError, tomllib.TOMLDecodeError) as exc:
        raise InventoryError("the carrying config %s cannot be read: %s" % (rel, exc)) from None
    out: set[str] = set()

    def walk(node: object) -> None:
        if isinstance(node, str):
            out.add(node)
        elif isinstance(node, dict):
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(data)
    return out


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
        if name not in _config_strings(rel, root or paths.repo_root()):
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


# --- the reaper (INV3) ----------------------------------------------------------------------------

# The cf_retire step that deletes each kind, in cf_retire's order (Workers before what they bind). A Durable Object namespace has no delete of its own: it goes with its Worker (`?force=true`).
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
    return holders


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
            print("REFUSED %s: %s" % (shown, "; ".join(item.refusals)))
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
            failed += 1
    after = live_index(cfl.read_inventory(account, "", get))
    forgotten = 0
    for item in items:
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
    rp = sub.add_parser("reap")
    rp.add_argument("--write", action="store_true")
    rp.add_argument("--only", nargs="+", default=[])
    rp.add_argument("--unmasked", action="store_true")
    for verb in ("expire", "forget"):
        v = sub.add_parser(verb)
        v.add_argument("kind", choices=KINDS)
        v.add_argument("name")
    return p


def _print_rows(rows: list[Row], now: datetime.datetime) -> None:
    for row in rows:
        at = row.expires_at()
        state = "expired" if row.expired(now) else ("expires %s" % stamp(at) if at else "no expiry")
        print(
            "%-9s %-40s %-7s %s  (%s; owner %s)"
            % (row.kind, row.label, row.cls, state, row.purpose, row.owner)
        )


def main_reap(args: argparse.Namespace, client: Any = None) -> int:
    """The `reap` verb: credentials, the masker, then `reap` over this tree's registry. 2 when it cannot start or cannot read."""
    cfl, retire = _module("cf_leftovers"), _module("cf_retire")
    leak = importlib.import_module("rediacc_ci.quality.enterprise_leak")
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID", "")
    if client is None:
        token = os.environ.get("CLOUDFLARE_API_TOKEN", "")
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
        if args.verb == "reap":
            return main_reap(args)
        if args.verb == "expire":
            row = expire(args.kind, args.name)
            print("cf_inventory: %s %s expired at %s" % (row.kind, row.label, row.expired_at))
            return 0
        if args.verb == "forget":
            row = forget(args.kind, args.name)
            print("cf_inventory: %s %s forgotten" % (row.kind, row.label))
            return 0
    except InventoryError as exc:
        print("cf_inventory: %s" % exc, file=sys.stderr)
        return 1
    return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
