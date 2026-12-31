"""check:ci-deploy-inventory: every deploy target row of .ci/config/cloud-inventory.json carries every capability its kind requires, every capability is read from the inventory by its consumer, every reference resolves, and no source keeps its own copy of the region list (agent/plans/PLAN-cloud-inventory.md DI2).

    PYTHONPATH=.ci python3 -m rediacc_ci.quality.deploy_inventory [--static] [--write-baseline] [--baseline PATH]
    PYTHONPATH=.ci python3 -m rediacc_ci.quality.deploy_inventory --selftest

THE RULES. A finding is a (rule, subject, capability) triple; its baseline id is the first 16 hex digits of sha256 over the three, never a line number.
  M1  a required cell missing: a target row whose kind the matrix lists for a capability does not declare it with every parameter the matrix names. `owner` and `purpose` are read from the row itself, `ttl` and `teardown` from the registry rows a preview or test-resource row references (a declared `teardown` with its `by` also covers a row whose class the reaper does not act on). A company is judged per company: the family row's declaration plus that company's evidence (`repo_company_evidence`), printed as `enterprise-company:<sha8>`, never by label. Two kinds of company cell are not judged, and both print every run. HELD: while a PLAN-cloud-inventory box the capability's `supplied_by` names (DI15, DI17) is open, since a lab drill mints a new company id each run and so the per-company cell cannot be baselined, while the family row's own cell stays in the baseline; a box the plan does not carry holds nothing. EXEMPT: a bench lab company's `probe` and `alert`, which it lacks by design (company_probe lists production only; configs.heartbeat_vars gives it no ingest source), each exemption void, and the cell judged, once its liveness read fails. A company half that lists companies and judges zero cells is red.
  M2  an unbound capability: one whose consumer does not read the inventory (its file names neither `cloud-inventory.json` nor `cf_inventory`), or that names no consumer at all. A declared row is covered by construction only once its consumer reads the declaration; a consumer that still iterates its own list is this rule's red.
  M3  a reference that resolves to nothing: a row cf_inventory's validator refuses (a missing config, an id other than the derived one, a cron its config or workflow does not declare), a regions.json id or bench block with no row, a non-template wrangler config no row names, a config two rows name, a cron string or `schedule:` entry with no cron row.
  M4  a literal tuple of every regions.json id in tracked non-test source outside the one reader (.ci/rediacc_ci/core/regions.py), exemptions below each with its BLOCKER reason.

THE TWO HALVES. The static half (M1 to M4 over the rows, the configs, the workflows and the sources) always runs and needs no network. The company half reads the companies of the production and bench control databases through enterprise.registry (the listing of cf_leftovers.live_companies, each row tagged with its database's bench flag) with the Cloudflare credentials of the environment, hydrated from the read-only profile cf_leftovers names when either is unset; `--static` skips it. An unreadable company listing is UNCHECKED, exit 2, after the static verdict prints, and a machine with no bws store to ask exits 77 (CANNOT RUN, counted as blocked by the runner), the shape check:ci-cf-inventory set. A static red is exit 1 whatever the company half says.

ANTI-VACUITY. Zero target rows, zero regions.json ids or zero matrix capabilities is CANNOT RUN, exit 1, never green; so is an inventory file the registry refuses to load.

THE BASELINE. `.ci/policy/deploy-inventory-baseline.json`, shrink-only through rediacc_ci.quality.shrink_only: a new finding is red, a held finding that is gone is red until `--write-baseline` drains it, and that write refuses to add an id once the file exists (its first write seeds it). Each held row carries its rule, its subject and capability in clear (a company row by its sha8 key), and whether it belongs to the company half, so a `--static` run leaves the company rows unjudged instead of calling them gone; a write needs the company half judged.

THE CACHE. Every run writes `.ci/cache/deploy-inventory/last.json` (the findings with their baselined flag and the verb or plan box that closes each, the shape, the verdict) for the Stop-hook report .claude/hooks/stop/wl_deployinv.py, which reads it and this module's static half and never the network.

THE CONTROLS RUN FIRST. `--selftest` builds a fixture tree and plants, before any real verdict: a shared-region row lacking `probe` (M1 red naming row and capability), a cron string with no cron row (M3 red), an uncovered company (M1 red, printed masked), a company cell behind an open box (held and green) that reds once the box ticks or the plan drops it, a company half with every cell held (red), a bench company's probe (exempt and green) that reds off bench, a consumer iterating its own list (M2 red), a region tuple (M4 red), a baselined cell (green) with a new cell beside it (red), a drain that would add a row (refused), zero rows (CANNOT RUN); with each plant removed the fixture is green.

---- gate ----
id: check:ci-deploy-inventory
kind: local-only
blocker: BLOCKER: the company half lists the production and bench control databases with the deploy-workers Cloudflare token, and CI quality lanes carry generated throwaway keys only, never production credentials (docs/agent-reference/ci-gates.md "Secrets in CI vs CD"); locally the gate hydrates its own credentials and exits 77 (blocked) where no bws store exists.
run: PYTHONPATH=.ci python3 -m rediacc_ci.quality.deploy_inventory --selftest && PYTHONPATH=.ci python3 -m rediacc_ci.quality.deploy_inventory
needs: none
slow: true
why: every deploy target has one inventory row carrying every capability its kind requires, read by its consumer from the inventory (PLAN-cloud-inventory DI2)
---- end gate ----
"""

from __future__ import annotations

import dataclasses
import datetime
import hashlib
import importlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
from typing import TYPE_CHECKING, Any

from rediacc_ci import paths, policy_paths
from rediacc_ci.housekeeping import cf_inventory
from rediacc_ci.quality import shrink_only

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable

GATE = "check:ci-deploy-inventory"
PLAN = "PLAN-cloud-inventory"
BASELINE_NAME = "deploy-inventory-baseline.json"
CACHE_REL = ".ci/cache/deploy-inventory/last.json"
CANNOT_RUN_EXIT = 77
RULES = ("M1", "M2", "M3", "M4")
# Capabilities a row carries in its own fields, never through `capabilities`.
ROW_FIELD_CAPS = frozenset({"owner", "purpose"})
# Capabilities judged from the registry rows a preview or test-resource row references.
REGISTRY_CAPS = frozenset({"ttl", "teardown"})
# A consumer reads the inventory when its source names the file or its reader.
INVENTORY_READ = re.compile(r"cloud-inventory\.json|cf_inventory")
BASELINE_REASON = (
    "BLOCKER: the deploy-inventory cells, bindings, references and region literals that were "
    "missing when check:ci-deploy-inventory landed (agent/plans/PLAN-cloud-inventory.md DI2); "
    "DI12 to DI18 bind the capabilities and DI20 drains the company rows, each drain through "
    "`--write-baseline`, which never adds a row."
)
BASELINE_COMMENT = [
    "Shrink-only baseline of check:ci-deploy-inventory (rediacc_ci.quality.deploy_inventory;",
    "agent/plans/PLAN-cloud-inventory.md DI2). Each id is the first 16 hex digits of",
    "sha256(rule NUL subject NUL capability); `row` and `capability` repeat the subject in clear",
    "(a company by the sha8 key of its opaque id, never its label), and `company` marks the rows",
    "only the company half judges. A new finding is red; a held id that is gone is red until",
    "`--write-baseline` drains it, and that write never adds an id once this file exists.",
]

# M4: where a hand-copied region list could live, and the files allowed to keep one.
SCAN_PATHSPECS = (
    ":(glob).ci/**/*.py",
    ":(glob).claude/**/*.py",
    ":(glob)scripts/**/*.py",
    ":(glob)scripts/**/*.ts",
    ":(glob)scripts/**/*.mjs",
    ":(glob)packages/*/src/**/*.ts",
    ":(glob)packages/*/src/**/*.tsx",
    ":(glob)packages/*/scripts/**/*.ts",
    ":(glob)workers/*/src/**/*.ts",
)
SCAN_SUFFIXES = (".py", ".ts", ".tsx", ".mjs")
SCAN_DIRS = (".ci", ".claude", "scripts", "packages", "workers")
TEST_PATH = re.compile(
    r"(^|/)(tests?|__tests__|fixtures?)/|(^|/)test[_-][^/]*$|\.(test|spec)\.[jt]sx?$|_test\.py$"
)
LITERAL_EXEMPT = {
    ".ci/rediacc_ci/core/regions.py": "BLOCKER: the one reader of regions.json; every other module reads the ids through it.",
    ".ci/rediacc_ci/enterprise/control_db.py": "BLOCKER: the SQL CHECK mirrors the control migration's own region constraint, which D1 enforces and no Python read can replace (PLAN-cloud-inventory Source of truth).",
    ".ci/rediacc_ci/quality/region_consistency_controls.py": "BLOCKER: the region-consistency gate's planted controls write the literal on purpose, to prove that gate reds on it.",
}
# A bracketed run of quoted strings (single or double quotes; a backtick is markdown prose).
_BRACKETED = re.compile(
    r"""[(\[{]\s*((?:(["'])[^"'\n]{1,40}\2\s*,\s*)+(["'])[^"'\n]{1,40}\3)\s*,?\s*[)\]}]"""
)
_QUOTED = re.compile(r"""(["'])([^"'\n]{1,40})\1""")


class CannotRunError(Exception):
    """Nothing was judged: the message names what was missing."""


@dataclasses.dataclass
class Finding:
    rule: str
    subject: str
    capability: str
    detail: str
    closes: str
    company: bool = False

    @property
    def id(self) -> str:
        return finding_id(self.rule, self.subject, self.capability)

    def line(self) -> str:
        cap = " %s" % self.capability if self.capability else ""
        return "%s %s%s: %s" % (self.rule, self.subject, cap, self.detail)


def finding_id(rule: str, subject: str, capability: str) -> str:
    return hashlib.sha256(("%s\0%s\0%s" % (rule, subject, capability)).encode("utf-8")).hexdigest()[
        :16
    ]


@dataclasses.dataclass
class Static:
    """The static half's verdict input: the findings plus the shape it judged."""

    findings: list[Finding]
    rows_per_kind: dict[str, int]
    capabilities: int
    cells: int
    regions: int
    family_caps: dict[str, Any]
    required_company_caps: list[str]
    matrix: dict[str, Any] = dataclasses.field(default_factory=dict)


# --------------------------------------------------------------------------- the static half


def _set_verb(row_id: str, cap: str, params: Iterable[str]) -> str:
    bits = " ".join("--param %s=<value>" % p for p in params)
    return (
        "PYTHONPATH=.ci python3 -m rediacc_ci.housekeeping.cf_inventory target set %s --capability %s%s"
        % (
            row_id,
            cap,
            " " + bits if bits else "",
        )
    )


def _closes(row_id: str, cap: str, spec: dict[str, Any]) -> str:
    return "%s, once %s supplies it" % (
        _set_verb(row_id, cap, spec.get("params") or ()),
        spec.get("supplied_by", "?"),
    )


def _registry_rows(ref: dict[str, Any], rows: list[cf_inventory.Row]) -> list[cf_inventory.Row]:
    if "pattern" in ref:
        kind, pattern = ref["pattern"][0], ref["pattern"][1]
        return [r for r in rows if r.kind == kind and r.pattern == pattern]
    return [r for r in rows if r.cls == ref.get("class")]


def _cell(
    row: dict[str, Any],
    cap: str,
    spec: dict[str, Any],
    rows: list[cf_inventory.Row],
    root: pathlib.Path,
) -> str:
    """ "" when ROW covers CAP, else why not."""
    declared = (row.get("capabilities") or {}).get(cap)
    if cap == "owner":
        owner = str(row.get("owner") or "")
        if owner and ((root / owner).exists() or cf_inventory.submodule_absent(root, owner)):
            return ""
        return "owner %r names no path in the tree" % owner
    if cap == "purpose":
        return "" if str(row.get("purpose") or "").strip() else "the row carries no purpose"
    if cap in REGISTRY_CAPS and row["kind"] in ("preview", "test-resource"):
        held = _registry_rows(row["ref"], rows)
        if cap == "ttl":
            bare = [r.label for r in held if r.ttl_hours in (None, "")]
            return "registry row(s) %s carry no ttl_hours" % ", ".join(bare) if bare else ""
        if isinstance(declared, dict) and str(declared.get("by") or "").strip():
            return ""
        kept = [r.label for r in held if r.cls not in cf_inventory.REAP_CLASSES]
        return (
            "registry row(s) %s are of a class the reaper never acts on, and the row names no teardown `by`"
            % ", ".join(kept)
            if kept
            else ""
        )
    if not isinstance(declared, dict):
        return "not declared"
    missing = [p for p in spec.get("params") or () if not str(declared.get(p) or "").strip()]
    return "declared without %s" % ", ".join(missing) if missing else ""


def literal_hits(root: pathlib.Path, ids: list[str]) -> list[tuple[str, str]]:
    """(path, literal) of every bracketed run of quoted strings holding every id of IDS, in tracked non-test source outside LITERAL_EXEMPT."""
    if len(ids) < 2:
        return []
    want = set(ids)
    out: list[tuple[str, str]] = []
    for rel in source_files(root):
        if rel in LITERAL_EXEMPT or TEST_PATH.search(rel):
            continue
        try:
            text = (root / rel).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for m in _BRACKETED.finditer(text):
            if want <= {q[1] for q in _QUOTED.findall(m.group(1))}:
                out.append((rel, " ".join(m.group(0).split())[:80]))
                break
    return out


def source_files(root: pathlib.Path) -> list[str]:
    """The tracked files M4 reads; a root that is no git checkout (a fixture) is walked instead."""
    try:
        got = subprocess.run(
            ["git", "-C", str(root), "ls-files", "-z", "--", *SCAN_PATHSPECS],
            capture_output=True,
            check=False,
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        got = None
    if got is not None and got.returncode == 0 and (root / ".git").exists():
        return sorted(f for f in got.stdout.decode("utf-8", "replace").split("\0") if f)
    out: list[str] = []
    for top in SCAN_DIRS:
        base = root / top
        if base.is_dir():
            out.extend(
                p.relative_to(root).as_posix()
                for p in base.rglob("*")
                if p.suffix in SCAN_SUFFIXES and "node_modules" not in p.parts and p.is_file()
            )
    return sorted(out)


def static_half(root: pathlib.Path, *, literals: bool = True) -> Static:
    """M1 to M4 over the tree at ROOT; CannotRunError when nothing could be judged. LITERALS False skips M4's source scan (the Stop hook's cheap read)."""
    try:
        doc = cf_inventory.load(cf_inventory.inventory_path(root))
    except cf_inventory.InventoryError as exc:
        raise CannotRunError(
            "%s cannot be loaded: %s" % (cf_inventory.INVENTORY_REL, exc)
        ) from None
    try:
        regions = cf_inventory.read_regions(root)
    except cf_inventory.InventoryError as exc:
        raise CannotRunError(str(exc)) from None
    targets = list(doc.get("targets") or [])
    matrix = doc.get("matrix") or {}
    ids = [str(r.get("id")) for r in regions if r.get("id")]
    if not targets:
        raise CannotRunError("the inventory holds zero target rows")
    if not ids:
        raise CannotRunError("regions.json names zero region ids")
    if not isinstance(matrix, dict) or not matrix:
        raise CannotRunError("the inventory's matrix parses to zero capabilities")
    try:
        matrix = cf_inventory.validate_matrix(matrix)
    except cf_inventory.InventoryError as exc:
        raise CannotRunError(str(exc)) from None
    rows = cf_inventory.resources(doc)
    findings: list[Finding] = []
    per_kind: dict[str, int] = {}
    cells = 0
    seen: set[str] = set()
    family_caps: dict[str, Any] = {}
    # M3: each row through the registry's own validator, one finding per refused row.
    for i, raw in enumerate(targets):
        rid = (
            str(raw.get("id") or "targets[%d]" % i) if isinstance(raw, dict) else "targets[%d]" % i
        )
        try:
            cf_inventory.validate_target(
                raw, root=root, regions=regions, rows=rows, matrix=matrix, where=rid
            )
        except cf_inventory.InventoryError as exc:
            findings.append(
                Finding(
                    "M3",
                    rid,
                    "",
                    str(exc),
                    "fix the row with `cf_inventory target set`, or the tree it names (%s)" % PLAN,
                )
            )
            # A refused row still EXISTS: the region checks below must not also report its id as having no row.
            seen.add(rid)
            continue
        if rid in seen:
            findings.append(
                Finding("M3", rid, "", "declared twice", "drop one of the rows (%s)" % PLAN)
            )
            continue
        seen.add(rid)
        kind = raw["kind"]
        per_kind[kind] = per_kind.get(kind, 0) + 1
        if kind == "enterprise-company":
            family_caps = dict(raw.get("capabilities") or {})
        # M1: every capability the matrix requires of the row's kind.
        for cap, spec in matrix.items():
            if kind not in spec.get("kinds", ()):
                continue
            cells += 1
            why = _cell(raw, cap, spec, rows, root)
            if why:
                findings.append(Finding("M1", rid, cap, why, _closes(rid, cap, spec)))
    for r in regions:
        rid = str(r.get("id"))
        if "shared-region:%s" % rid not in seen:
            findings.append(
                Finding(
                    "M3",
                    "shared-region:%s" % rid,
                    "",
                    "a regions.json id with no row",
                    "cf_inventory target add shared-region --ref region=%s ..." % rid,
                )
            )
        if isinstance(r.get("bench"), dict) and "bench:%s" % rid not in seen:
            findings.append(
                Finding(
                    "M3",
                    "bench:%s" % rid,
                    "",
                    "a regions.json bench block with no row",
                    "cf_inventory target add bench --ref bench=%s ..." % rid,
                )
            )
    try:
        gaps = cf_inventory.coverage_gaps(doc, root)
    except cf_inventory.InventoryError as exc:
        gaps = ["coverage cannot be read: %s" % exc]
    findings.extend(
        Finding(
            "M3",
            gap,
            "",
            "no inventory row carries it",
            "cf_inventory target add ... (%s)" % PLAN,
        )
        for gap in gaps
    )
    # M2: every capability's consumer reads the inventory.
    for cap, spec in matrix.items():
        if cap in ROW_FIELD_CAPS:
            continue
        consumer = str(spec.get("consumer") or "")
        if not consumer:
            findings.append(
                Finding(
                    "M2",
                    "matrix",
                    cap,
                    "no consumer reads it from the inventory",
                    "bind it: %s" % spec.get("supplied_by", "?"),
                )
            )
            continue
        if cf_inventory.submodule_absent(root, consumer):
            continue
        try:
            text = (root / consumer).read_text(encoding="utf-8", errors="replace")
        except OSError:
            findings.append(
                Finding(
                    "M2",
                    "matrix",
                    cap,
                    "its consumer %s does not exist" % consumer,
                    "cf_inventory matrix set %s --consumer <path>" % cap,
                )
            )
            continue
        if not INVENTORY_READ.search(text):
            findings.append(
                Finding(
                    "M2",
                    "matrix",
                    cap,
                    "its consumer %s iterates its own list, not the inventory" % consumer,
                    "bind it: %s" % spec.get("supplied_by", "?"),
                )
            )
    # M4: no hand-copied region list.
    if literals:
        for rel, lit in literal_hits(root, ids):
            findings.append(
                Finding(
                    "M4",
                    rel,
                    "",
                    "a literal of every regions.json id: %s" % lit,
                    "read the ids through rediacc_ci.core.regions (or packages/shared/src/regions)",
                )
            )
    required = [
        cap
        for cap, spec in matrix.items()
        if "enterprise-company" in spec.get("kinds", ()) and cap not in ROW_FIELD_CAPS
    ]
    return Static(
        findings, per_kind, len(matrix), cells, len(ids), family_caps, required, dict(matrix)
    )


# --------------------------------------------------------------------------- the company half


def no_company_evidence(cap: str, key: str) -> str:
    """The default per-company evidence reader: no source of live per-company evidence is bound, so a judged company cell is red. The tree's own reader is `repo_company_evidence`."""
    del key
    return "no per-company evidence of %s is read yet (%s DI16 to DI18)" % (cap, PLAN)


# The company box a capability waits on: a PLAN-cloud-inventory box id named in the matrix's `supplied_by`.
_COMPANY_BOX = re.compile(r"\bDI\d+\b")
_PLAN_BOX_LINE = re.compile(r"^- \[(?P<mark>.)\] (?P<label>DI\d+)\b")
PLAN_FILES = ("agent/plans/%s.md" % PLAN, "agent/plans/_done/%s.md" % PLAN)


def plan_box_marks(root: pathlib.Path) -> dict[str, str]:
    """{box id: its mark} of PLAN-cloud-inventory's DI boxes, read from the live plan, else its closed copy under _done/; {} when neither carries a box (every hold then lapses and the cell is judged)."""
    for rel in PLAN_FILES:
        try:
            text = (root / rel).read_text(encoding="utf-8")
        except OSError:
            continue
        marks: dict[str, str] = {}
        fence = False
        for line in text.split("\n"):
            if line.lstrip().startswith("```"):
                fence = not fence
                continue
            m = None if fence else _PLAN_BOX_LINE.match(line)
            if m:
                marks[m.group("label")] = m.group("mark")
        if marks:
            return marks
    return {}


def company_holds(
    matrix: dict[str, Any], required: list[str], marks: dict[str, str]
) -> tuple[dict[str, str], dict[str, str]]:
    """({cap: "DI17"} held, {cap: why no hold}) for the company capabilities. A cell is HELD while a box its `supplied_by` names is open in the plan: the per-company expansion cannot be baselined (a lab drill mints a new company id every run, so each would be a new finding) and the family row's own cell already stands in the shrink-only baseline. A box the plan does not carry holds nothing, so that cell is judged: an unknown box is never a pass."""
    held: dict[str, str] = {}
    lapsed: dict[str, str] = {}
    for cap in required:
        boxes = _COMPANY_BOX.findall(str((matrix.get(cap) or {}).get("supplied_by") or ""))
        open_ = [b for b in boxes if b in marks and marks[b] != "x"]
        unknown = [b for b in boxes if b not in marks]
        if open_:
            held[cap] = ", ".join(open_)
        elif unknown:
            lapsed[cap] = "its box %s is not in %s, so no hold applies" % (
                ", ".join(unknown),
                PLAN,
            )
    return held, lapsed


def _probe_reads_production_only() -> bool:
    """Liveness of the bench probe exemption: company_probe's company listing asks the production control databases and never a bench one."""
    registry = importlib.import_module("rediacc_ci.enterprise.registry")
    company_probe = importlib.import_module("rediacc_ci.enterprise.company_probe")
    asked: list[str] = []

    def query(database: str, sql: str, params: list[Any]) -> list[dict[str, Any]]:
        del sql, params
        asked.append(database)
        return []

    company_probe.live_companies(query)
    return bool(asked) and not set(asked) & set(registry.databases(True).values())


def _bench_has_no_heartbeat() -> bool:
    """Liveness of the bench alert exemption: a bench company's account config carries no ops-health ingest source."""
    configs = importlib.import_module("rediacc_ci.enterprise.configs")
    return configs.heartbeat_vars("liveness", bench=True) == ()


# A bench company is a lab company (the bench control databases hold only drill and proof companies, each unlisted), and two capabilities are withheld from it by design, not by timing. Each exemption holds only while its liveness reads true; a void one is judged like any other cell, and every exempt cell prints every run.
BENCH_COMPANY_EXEMPT: dict[str, tuple[str, Callable[[], bool]]] = {
    "probe": (
        "BLOCKER: company_probe (DI16) lists the production control databases only, so a bench lab company is never probed",
        _probe_reads_production_only,
    ),
    "alert": (
        "BLOCKER: configs.heartbeat_vars gives a bench company no ingest source (its cron is not ours to watch), so no alert route reaches it",
        _bench_has_no_heartbeat,
    ),
}
_LIVENESS_ERRORS = (
    ImportError,
    AttributeError,
    RuntimeError,
    OSError,
    ValueError,
    TypeError,
    KeyError,
)


def bench_exemptions() -> tuple[dict[str, str], list[str]]:
    """({cap: reason} of the bench exemptions whose liveness holds, [the void ones, each with why])."""
    live: dict[str, str] = {}
    void: list[str] = []
    for cap, (reason, alive) in BENCH_COMPANY_EXEMPT.items():
        try:
            ok = alive()
        except _LIVENESS_ERRORS as exc:
            void.append("%s (its liveness read failed: %s)" % (cap, type(exc).__name__))
            continue
        if ok:
            live[cap] = reason
        else:
            void.append("%s (its reason no longer holds: %s)" % (cap, reason))
    return live, void


BOOT_CASE_REL = "workers/account/src/__tests__/boot-matrix-enterprise.test.ts"
BOOT_GATE_SCRIPT = "check:ci-account-boot-matrix"


def repo_company_evidence(
    root: pathlib.Path, family_caps: dict[str, Any]
) -> Callable[[str, str], str]:
    """The tree's per-company evidence reader. `boot-test` is evidenced in the tree, the same for every company: the family row's declared config is the template onboarding renders (configs.ACCOUNT_TEMPLATE), and the enterprise boot case exists and runs in check:ci-account-boot-matrix (DI18, DI14). Every other capability's live evidence (the probe's `enterprise-<key>` ingest entry, the ring record's stage and smoke rows) has no reader here yet, so a judged cell of it is red."""

    def boot_test() -> str:
        configs = importlib.import_module("rediacc_ci.enterprise.configs")
        declared = str((family_caps.get("boot-test") or {}).get("config") or "")
        want = "workers/account/%s" % configs.ACCOUNT_TEMPLATE
        if declared != want:
            return (
                "the family row declares boot-test config %r, not the template onboarding renders (%s)"
                % (declared, want)
            )
        if not (root / want).is_file():
            return "the declared config %s does not exist" % want
        if not (root / BOOT_CASE_REL).is_file():
            return "the enterprise boot case %s does not exist" % BOOT_CASE_REL
        try:
            scripts = json.loads((root / "package.json").read_text(encoding="utf-8"))["scripts"]
        except (OSError, ValueError, KeyError, TypeError) as exc:
            return "package.json cannot be read for %s: %s" % (BOOT_GATE_SCRIPT, exc)
        case = pathlib.PurePosixPath(BOOT_CASE_REL).name
        if case not in str(scripts.get(BOOT_GATE_SCRIPT) or ""):
            return "%s does not run the enterprise boot case" % BOOT_GATE_SCRIPT
        return ""

    def evidence(cap: str, key: str) -> str:
        if cap == "boot-test":
            return boot_test()
        if cap == "probe":
            return (
                "no reader of the company's ops-health ingest entry enterprise-%s is bound in this gate"
                % key
            )
        return (
            "no reader of the company's %s evidence (its newest ring record) is bound in this gate"
            % cap
        )

    return evidence


@dataclasses.dataclass
class CompanyNotes:
    """What the company half saw besides its findings: cells judged and covered, held cells and bench exemptions, each printed every run."""

    judged: int = 0
    covered: int = 0
    held: dict[tuple[str, str], list[str]] = dataclasses.field(default_factory=dict)
    exempt: dict[tuple[str, str], list[str]] = dataclasses.field(default_factory=dict)
    void: list[str] = dataclasses.field(default_factory=list)

    def lines(self) -> list[str]:
        out = [
            "HELD %s of %d company(ies) (%s) until %s %s ticks; the family row's own cell stays in the baseline"
            % (cap, len(keys), ", ".join(sorted(keys)), PLAN, box)
            for (cap, box), keys in sorted(self.held.items())
        ]
        out += [
            "EXEMPT %s of %d bench lab company(ies) (%s): %s"
            % (cap, len(keys), ", ".join(sorted(keys)), reason)
            for (cap, reason), keys in sorted(self.exempt.items())
        ]
        out += ["EXEMPTION VOID, so the cell is judged: %s" % v for v in self.void]
        return out


def company_findings(
    companies: list[dict[str, Any]],
    static: Static,
    evidence: Callable[[str, str], str] = no_company_evidence,
    *,
    holds: dict[str, str] | None = None,
    lapsed: dict[str, str] | None = None,
    exempt: dict[str, str] | None = None,
    notes: CompanyNotes | None = None,
) -> list[Finding]:
    """One M1 finding per company and required capability not covered. A bench company's EXEMPT capability, then a capability HOLDS keeps behind an open box, are recorded in NOTES and never judged; every other cell reads the family row's declaration first, then that company's evidence (EVIDENCE returns "" when covered, else why not). A company is named by the sha8 key of its opaque id, never its label."""
    holds = holds or {}
    lapsed = lapsed or {}
    exempt = exempt or {}
    notes = notes if notes is not None else CompanyNotes()
    out: list[Finding] = []
    for company in companies:
        key = cf_inventory.company_id_key(str(company["id"]))
        subject = "enterprise-company:%s" % key
        for cap in static.required_company_caps:
            if company.get("bench") and cap in exempt:
                notes.exempt.setdefault((cap, exempt[cap]), []).append(key)
                continue
            if cap in holds:
                notes.held.setdefault((cap, holds[cap]), []).append(key)
                continue
            notes.judged += 1
            if not isinstance(static.family_caps.get(cap), dict):
                why = "the company family row does not declare it"
            else:
                why = evidence(cap, key)
            if cap in lapsed:
                why = "%s (%s)" % (
                    why or "tree evidence alone is not proof for a cell with an unknown box",
                    lapsed[cap],
                )
            if not why:
                notes.covered += 1
                continue
            out.append(
                Finding(
                    "M1",
                    subject,
                    cap,
                    why,
                    _set_verb("enterprise-company:%s" % cf_inventory.COMPANY_FAMILY, cap, ())
                    + " and the company's evidence",
                    company=True,
                )
            )
    return out


def _live_companies() -> list[dict[str, Any]]:
    """Every company not removed, of the production and the bench control databases, each tagged `bench`, since a registry listing does not say which database a row came from. An unreadable control database (a RegistryUnreachableError, or a ControlDbError such as a missing token, both RuntimeErrors, or an OSError) is a CompanyUnreadableError."""
    registry = importlib.import_module("rediacc_ci.enterprise.registry")
    control_db = importlib.import_module("rediacc_ci.enterprise.control_db")
    out: list[dict[str, Any]] = []
    for bench in (False, True):
        try:
            rows = registry.Registry(control_db.transport(), bench=bench).companies()
        except (registry.RegistryUnreachableError, RuntimeError, OSError) as exc:
            raise CompanyUnreadableError("the company listing cannot be read: %s" % exc) from None
        out.extend(dict(r, bench=bench) for r in rows if r.get("state") != "removed")
    return out


class CompanyUnreadableError(Exception):
    """The control databases' companies cannot be listed."""


def _hydrate() -> int | None:
    """Fill the Cloudflare credentials from the read-only profile cf_leftovers names when either is unset; this gate only looks, so the token that can write is never taken. None when filled; 77 with no store to ask, or when the names need a door of the secret safe that is closed; 2 when the profile cannot be hydrated."""
    if os.environ.get("CLOUDFLARE_API_TOKEN") and os.environ.get("CLOUDFLARE_ACCOUNT_ID"):
        return None
    cf_leftovers = importlib.import_module("rediacc_ci.housekeeping.cf_leftovers")
    bws_env = importlib.import_module("rediacc_ci.core.bws_env")
    for profile in cf_leftovers.READ_ONLY_PROFILES:
        try:
            child = cf_leftovers.hydrate_credentials(profile)
        except bws_env.RefusalError as refusal:
            if bws_env.nothing_to_ask(refusal):
                return CANNOT_RUN_EXIT
            continue
        if child.get("CLOUDFLARE_API_TOKEN") and not os.environ.get("CLOUDFLARE_API_TOKEN"):
            os.environ["CLOUDFLARE_API_TOKEN"] = child["CLOUDFLARE_API_TOKEN"]
        if child.get("CLOUDFLARE_ACCOUNT_ID") and not os.environ.get("CLOUDFLARE_ACCOUNT_ID"):
            os.environ["CLOUDFLARE_ACCOUNT_ID"] = child["CLOUDFLARE_ACCOUNT_ID"]
        return None
    return 2


# --------------------------------------------------------------------------- the baseline and the verdict


def read_baseline(path: pathlib.Path) -> dict[str, dict[str, Any]] | None:
    """{id: held row} or None when there is no file yet; ValueError when it cannot be read."""
    if not path.exists():
        return None
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
        return {str(e["id"]): dict(e) for e in doc["ids"]}
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise ValueError("%s cannot be read: %s" % (path, exc)) from None


def write_baseline(path: pathlib.Path, held: dict[str, dict[str, Any]]) -> None:
    doc = {
        "reason": BASELINE_REASON,
        "_comment": BASELINE_COMMENT,
        "ids": sorted(held.values(), key=lambda e: (e["rule"], e["row"], e["capability"], e["id"])),
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, indent=2) + "\n", encoding="utf-8")


def held_row(f: Finding) -> dict[str, Any]:
    return {
        "id": f.id,
        "rule": f.rule,
        "row": f.subject,
        "capability": f.capability,
        "company": f.company,
    }


def _shape(
    static: Static, companies: int | None, findings: list[Finding], held: dict[str, Any]
) -> str:
    kinds = ", ".join("%d %s" % (n, k) for k, n in sorted(static.rows_per_kind.items()))
    return (
        "%d row(s) (%s), %d capabilities, %d cell(s) judged, %d finding(s) (%d baselined), %s"
        % (
            sum(static.rows_per_kind.values()),
            kinds,
            static.capabilities,
            static.cells,
            len(findings),
            sum(1 for f in findings if f.id in held),
            "%d company(ies) judged" % companies
            if companies is not None
            else "companies not judged",
        )
    )


def write_cache(root: pathlib.Path, payload: dict[str, Any]) -> None:
    path = root / CACHE_REL
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, indent=1, sort_keys=True) + "\n", encoding="utf-8")
        os.replace(tmp, path)
    except OSError as exc:
        print("%s: the cache %s was not written: %s" % (GATE, CACHE_REL, exc), file=sys.stderr)


def check(
    root: pathlib.Path,
    *,
    companies: Callable[[], list[dict[str, Any]]] | None = None,
    evidence: Callable[[str, str], str] | None = None,
    baseline_path: pathlib.Path | None = None,
    drain: bool = False,
    literals: bool = True,
    out=None,
) -> int:
    """The gate. COMPANIES None skips the company half (`--static`); a callable raising CompanyUnreadableError is UNCHECKED. 0 green, 1 red or CANNOT RUN, 2 company half unchecked (static green)."""
    out = out or sys.stdout
    baseline_path = baseline_path or policy_paths.policy_path(BASELINE_NAME, root)
    now = datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")
    try:
        static = static_half(root, literals=literals)
        held_doc = read_baseline(baseline_path)
    except (CannotRunError, ValueError) as exc:
        print("%s: CANNOT RUN: %s; never green" % (GATE, exc), file=out)
        write_cache(
            root,
            {
                "schema": 1,
                "gate": GATE,
                "at": now,
                "verdict": "cannot-run",
                "error": str(exc),
                "findings": [],
            },
        )
        return 1
    findings = list(static.findings)
    company_state, judged = "skipped", None
    notes = CompanyNotes()
    if companies is not None:
        try:
            listed = companies()
        except CompanyUnreadableError as exc:
            company_state = "unchecked: %s" % exc
        else:
            company_state, judged = "judged", len(listed)
            holds, lapsed = company_holds(
                static.matrix, static.required_company_caps, plan_box_marks(root)
            )
            exempt, notes.void = bench_exemptions()
            findings += company_findings(
                listed,
                static,
                evidence or repo_company_evidence(root, static.family_caps),
                holds=holds,
                lapsed=lapsed,
                exempt=exempt,
                notes=notes,
            )
    held = held_doc or {}
    current = {f.id: f for f in findings}
    in_scope = {i: e for i, e in held.items() if judged is not None or not e.get("company")}
    new = [f for f in findings if f.id not in held]
    gone = sorted(i for i in in_scope if i not in current)
    print("%s: %s" % (GATE, _shape(static, judged, findings, held)), file=out)
    if judged is not None:
        print(
            "%s: company cells: %d judged (%d covered), %d held by an open box, %d exempt on bench"
            % (
                GATE,
                notes.judged,
                notes.covered,
                sum(len(k) for k in notes.held.values()),
                sum(len(k) for k in notes.exempt.values()),
            ),
            file=out,
        )
        for line in notes.lines():
            print("  %s" % line, file=out)
    if drain:
        if judged is None:
            print(
                "%s: --write-baseline needs the company half judged (%s); the baseline was not written"
                % (GATE, company_state),
                file=out,
            )
            return 2
        added = shrink_only.baseline_additions(list(held), list(current))
        verdict = shrink_only.write_verdict(
            baseline_exists=held_doc is not None, first_seed=True, additions=added
        )
        if verdict:
            for i in added:
                print(
                    "RED would add %s (id %s): the baseline only shrinks" % (current[i].line(), i),
                    file=out,
                )
            print("%s: the baseline was not written" % GATE, file=out)
            return 1
        kept = {i: held_row(f) for i, f in current.items()}
        write_baseline(baseline_path, kept)
        print(
            "%s: baseline written with %d id(s), %d drained"
            % (GATE, len(kept), len(set(held) - set(kept))),
            file=out,
        )
        return 0
    for f in new:
        print("RED %s (id %s); closes with: %s" % (f.line(), f.id, f.closes), file=out)
    for i in gone:
        e = held[i]
        print(
            "RED held %s %s %s (id %s) is gone: drain it with `--write-baseline`"
            % (e.get("rule"), e.get("row"), e.get("capability"), i),
            file=out,
        )
    if held_doc is None:
        print(
            "%s: no baseline at %s; seed it with `--write-baseline`" % (GATE, baseline_path.name),
            file=out,
        )
    listed_n = judged or 0
    vacuous = listed_n > 0 and notes.judged == 0
    if vacuous:
        print(
            "RED the company half listed %d company(ies) and judged zero cells: every cell is held or exempt, so its green would mean nothing"
            % listed_n,
            file=out,
        )
    red = len(new) + len(gone) + (1 if held_doc is None else 0) + (1 if vacuous else 0)
    static_red = (
        any(not f.company for f in new)
        or any(not held[i].get("company") for i in gone)
        or held_doc is None
    )
    verdict = "red" if red else ("unchecked" if company_state.startswith("unchecked") else "green")
    write_cache(
        root,
        {
            "schema": 1,
            "gate": GATE,
            "at": now,
            "verdict": verdict,
            "company_half": company_state,
            "shape": {
                "rows_per_kind": static.rows_per_kind,
                "capabilities": static.capabilities,
                "cells": static.cells,
                "companies": judged,
                "company_cells": {
                    "judged": notes.judged,
                    "covered": notes.covered,
                    "held": sum(len(k) for k in notes.held.values()),
                    "exempt": sum(len(k) for k in notes.exempt.values()),
                },
            },
            "company_notes": notes.lines(),
            "findings": [
                dict(held_row(f), detail=f.detail, closes=f.closes, baselined=f.id in held)
                for f in findings
            ],
            "gone": gone,
        },
    )
    if company_state.startswith("unchecked"):
        print(
            "%s: the company half is UNCHECKED: %s" % (GATE, company_state[len("unchecked: ") :]),
            file=out,
        )
    print("%s: %s" % (GATE, "RED, %d finding(s)" % red if red else verdict.upper()), file=out)
    if red and (static_red or judged is not None):
        return 1
    if company_state.startswith("unchecked"):
        return 2
    return 1 if red else 0


# --------------------------------------------------------------------------- the selftest


def _fixture(root: pathlib.Path) -> None:
    """A tree with two regions (no bench), one account config with one cron, a consumer that reads the inventory, an owner, and a covered inventory: green before any plant."""

    def put(rel: str, text: str) -> None:
        p = root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")

    put(
        "regions.json",
        json.dumps(
            {
                "regions": [
                    {"id": "north", "workerName": "acct-n"},
                    {"id": "south", "workerName": "acct-s"},
                ]
            }
        ),
    )
    put(
        "workers/account/wrangler.north.toml",
        'name = "acct-n"\n[triggers]\ncrons = ["17 * * * *"]\n',
    )
    put("workers/account/wrangler.south.toml", 'name = "acct-s"\n')
    put("tools/owner.py", "# the owner\n")
    put("tools/consumer.py", "TARGETS = load('.ci/config/cloud-inventory.json')\n")
    put("scripts/reader.py", "IDS = region_ids()\n")
    probe = {"route": "/v1/health", "expect": "200"}
    doc = {
        "schema": 1,
        "resources": [],
        "matrix": {
            "owner": {
                "kinds": ["shared-region", "enterprise-company", "cron"],
                "supplied_by": "the row",
            },
            "probe": {
                "kinds": ["shared-region", "enterprise-company"],
                "supplied_by": "P1",
                "consumer": "tools/consumer.py",
                "params": ["route", "expect"],
            },
            "purpose": {"kinds": ["cron"], "supplied_by": "the row"},
        },
        "targets": [
            {
                "id": "shared-region:north",
                "kind": "shared-region",
                "ref": {"region": "north"},
                "configs": ["workers/account/wrangler.north.toml"],
                "owner": "tools/owner.py",
                "purpose": "p",
                "capabilities": {"probe": probe},
            },
            {
                "id": "shared-region:south",
                "kind": "shared-region",
                "ref": {"region": "south"},
                "configs": ["workers/account/wrangler.south.toml"],
                "owner": "tools/owner.py",
                "purpose": "p",
                "capabilities": {"probe": probe},
            },
            {
                "id": "enterprise-company:control-d1",
                "kind": "enterprise-company",
                "ref": {"family": "control-d1"},
                "owner": "tools/owner.py",
                "purpose": "p",
                "capabilities": {"probe": probe},
            },
            {
                "id": "cron:workers/account/wrangler.north.toml#17 * * * *",
                "kind": "cron",
                "ref": {"config": "workers/account/wrangler.north.toml", "cron": "17 * * * *"},
                "owner": "tools/owner.py",
                "purpose": "hourly",
            },
        ],
    }
    put(cf_inventory.INVENTORY_REL, json.dumps(doc, indent=1))


COVERED = {"id": "c-covered-0001", "name": "fixturecovered"}
UNCOVERED = {"id": "c-uncovered-0002", "name": "fixtureuncovered"}


def _evidence(cap: str, key: str) -> str:
    if cap == "drill":
        return ""
    return "" if key == cf_inventory.company_id_key(COVERED["id"]) else "no live %s evidence" % cap


class _Buf:
    def __init__(self) -> None:
        self.parts: list[str] = []

    def write(self, s: str) -> int:
        self.parts.append(s)
        return len(s)

    def flush(self) -> None:
        pass

    @property
    def text(self) -> str:
        return "".join(self.parts)


def run_fixture(
    root: pathlib.Path, *, companies=(COVERED,), drain: bool = False
) -> tuple[int, str]:
    buf = _Buf()
    rc = check(
        root,
        companies=lambda: list(companies),
        evidence=_evidence,
        baseline_path=root / ".ci/policy" / BASELINE_NAME,
        drain=drain,
        out=buf,
    )
    return rc, buf.text


def _edit_inventory(root: pathlib.Path, fn: Callable[[dict[str, Any]], None]) -> None:
    path = root / cf_inventory.INVENTORY_REL
    doc = json.loads(path.read_text(encoding="utf-8"))
    fn(doc)
    path.write_text(json.dumps(doc, indent=1), encoding="utf-8")


def hold_box(root: pathlib.Path, mark: str) -> None:
    """Point the fixture's company probe at box DI99 and write a plan carrying it with MARK (" " open, "x" ticked). A second company capability, `drill`, is declared and evidenced for every company, so a held probe still leaves a judged cell."""

    def point(d: dict[str, Any]) -> None:
        d["matrix"]["probe"].update(supplied_by="P1, DI99 (companies)")
        d["matrix"]["drill"] = {
            "kinds": ["enterprise-company"],
            "supplied_by": "the fixture",
            "consumer": "tools/consumer.py",
        }
        d["targets"][2]["capabilities"]["drill"] = {}

    _edit_inventory(root, point)
    hold_box_plan(root, mark)


def hold_box_plan(root: pathlib.Path, mark: str) -> None:
    """The fixture plan: box DI99 with MARK, beside a fenced ticked copy that must never count."""
    plan = root / PLAN_FILES[0]
    plan.parent.mkdir(parents=True, exist_ok=True)
    plan.write_text(
        "```\n- [x] DI99 a fenced example never counts\n```\n- [%s] DI99 [writer] the company probe\n"
        % mark,
        encoding="utf-8",
    )


def selftest() -> int:
    """The planted controls, each beside its removal; 0 when every one holds."""
    fails: list[str] = []

    def expect(label: str, ok: bool, text: str = "") -> None:
        if not ok:
            fails.append("%s\n%s" % (label, text))

    with tempfile.TemporaryDirectory(prefix="deploy-inventory-selftest-") as tmp:
        base = pathlib.Path(tmp)

        def fresh(name: str) -> pathlib.Path:
            root = base / name
            _fixture(root)
            (root / ".ci/policy").mkdir(parents=True, exist_ok=True)
            write_baseline(root / ".ci/policy" / BASELINE_NAME, {})
            return root

        root = fresh("clean")
        rc, text = run_fixture(root)
        expect("the clean fixture is green", rc == 0 and "GREEN" in text, text)
        cache = json.loads((root / CACHE_REL).read_text(encoding="utf-8"))
        expect("the cache records the verdict", cache.get("verdict") == "green", json.dumps(cache))

        root = fresh("probe")
        _edit_inventory(root, lambda d: d["targets"][0].pop("capabilities"))
        rc, text = run_fixture(root)
        expect(
            "a shared-region row lacking probe is red naming row and capability",
            rc == 1 and "M1 shared-region:north probe" in text,
            text,
        )

        root = fresh("cron")
        (root / "workers/account/wrangler.south.toml").write_text(
            'name = "acct-s"\n[triggers]\ncrons = ["0 4 * * *"]\n', encoding="utf-8"
        )
        rc, text = run_fixture(root)
        expect(
            "a cron string with no cron row is M3 red",
            rc == 1
            and "M3 cron '0 4 * * *' of workers/account/wrangler.south.toml has no cron row"
            in text,
            text,
        )

        root = fresh("company")
        rc, text = run_fixture(root, companies=(COVERED, UNCOVERED))
        key = cf_inventory.company_id_key(UNCOVERED["id"])
        expect(
            "an uncovered company is red and printed masked",
            rc == 1
            and ("M1 enterprise-company:%s probe" % key) in text
            and UNCOVERED["name"] not in text
            and UNCOVERED["id"] not in text,
            text,
        )

        root = fresh("consumer")
        (root / "tools/consumer.py").write_text("TARGETS = ['north', 'south']\n", encoding="utf-8")
        rc, text = run_fixture(root)
        expect(
            "a consumer iterating its own list is M2 red",
            rc == 1
            and "M2 matrix probe: its consumer tools/consumer.py iterates its own list" in text,
            text,
        )

        root = fresh("literal")
        (root / "scripts/reader.py").write_text('IDS = ("north", "south")\n', encoding="utf-8")
        rc, text = run_fixture(root)
        expect("a planted region tuple is M4 red", rc == 1 and "M4 scripts/reader.py" in text, text)

        root = fresh("baseline")
        _edit_inventory(root, lambda d: d["targets"][0].pop("capabilities"))
        bl = root / ".ci/policy" / BASELINE_NAME
        f_north = Finding("M1", "shared-region:north", "probe", "", "")
        write_baseline(bl, {f_north.id: held_row(f_north)})
        rc, text = run_fixture(root)
        expect("a baselined cell is green", rc == 0, text)
        _edit_inventory(root, lambda d: d["targets"][1].pop("capabilities"))
        rc, text = run_fixture(root)
        expect(
            "a new cell beside a baselined one is red",
            rc == 1
            and "M1 shared-region:south probe" in text
            and "M1 shared-region:north probe" not in text,
            text,
        )
        rc, text = run_fixture(root, drain=True)
        expect(
            "a drain that adds a row is refused",
            rc == 1
            and "the baseline was not written" in text
            and len(read_baseline(bl) or {}) == 1,
            text,
        )

        def _declare_probe(d: dict[str, Any]) -> None:
            for t in d["targets"][:2]:
                t.setdefault("capabilities", {}).update(probe={"route": "/", "expect": "200"})

        _edit_inventory(root, _declare_probe)
        rc, text = run_fixture(root)
        expect(
            "a held cell that turned green is red until drained",
            rc == 1 and "is gone" in text,
            text,
        )
        rc, text = run_fixture(root, drain=True)
        expect("the drain writes the shrunk baseline", rc == 0 and read_baseline(bl) == {}, text)
        rc, text = run_fixture(root)
        expect("each plant removed is green", rc == 0, text)

        root = fresh("held")
        hold_box(root, " ")
        rc, text = run_fixture(root, companies=(COVERED, UNCOVERED))
        expect(
            "a company cell behind an open box is held, printed, and green",
            rc == 0 and ("HELD probe of 2 company(ies)") in text and "until %s DI99" % PLAN in text,
            text,
        )
        hold_box(root, "x")
        rc, text = run_fixture(root, companies=(COVERED, UNCOVERED))
        expect(
            "the same cell once its box is ticked is judged and red",
            rc == 1 and ("M1 enterprise-company:%s probe" % key) in text and "HELD" not in text,
            text,
        )
        (root / PLAN_FILES[0]).write_text("- [ ] DI1 another box\n", encoding="utf-8")
        rc, text = run_fixture(root, companies=(COVERED, UNCOVERED))
        expect(
            "a box the plan does not carry holds nothing",
            rc == 1 and "its box DI99 is not in" in text,
            text,
        )
        root = fresh("all-held")
        _edit_inventory(
            root, lambda d: d["matrix"]["probe"].update(supplied_by="P1, DI99 (companies)")
        )
        hold_box_plan(root, " ")
        rc, text = run_fixture(root, companies=(UNCOVERED,))
        expect(
            "a company half whose every cell is held is red, never a vacuous green",
            rc == 1 and "judged zero cells" in text,
            text,
        )

        root = fresh("bench")
        bench = dict(UNCOVERED, bench=True)
        rc, text = run_fixture(root, companies=(COVERED, bench))
        expect(
            "a bench company's probe is exempt, printed, and green",
            rc == 0 and "EXEMPT probe of 1 bench lab company(ies) (%s)" % key in text,
            text,
        )
        rc, text = run_fixture(root, companies=(COVERED, UNCOVERED))
        expect(
            "the same company off bench is judged and red",
            rc == 1 and ("M1 enterprise-company:%s probe" % key) in text,
            text,
        )

        root = fresh("empty")
        _edit_inventory(root, lambda d: d.update(targets=[]))
        rc, text = run_fixture(root)
        expect(
            "zero rows is CANNOT RUN",
            rc == 1 and "CANNOT RUN" in text and "zero target rows" in text,
            text,
        )

        root = fresh("unchecked")

        def unreadable() -> list[dict[str, Any]]:
            raise CompanyUnreadableError("the fixture refuses")

        buf = _Buf()
        rc = check(
            root,
            companies=unreadable,
            evidence=_evidence,
            baseline_path=root / ".ci/policy" / BASELINE_NAME,
            out=buf,
        )
        expect(
            "an unreadable company listing is exit 2 after a green static verdict",
            rc == 2 and "UNCHECKED" in buf.text,
            buf.text,
        )
    for f in fails:
        print("%s --selftest FAIL: %s" % (GATE, f), file=sys.stderr)
    print(
        "%s --selftest: %d control(s) failed" % (GATE, len(fails))
        if fails
        else "%s --selftest: every control holds" % GATE
    )
    return 1 if fails else 0


def main(argv: list[str]) -> int:
    args = list(argv)
    if "--selftest" in args:
        return selftest()
    baseline_path = None
    if "--baseline" in args:
        at = args.index("--baseline")
        baseline_path = pathlib.Path(args[at + 1])
    root = paths.repo_root()
    companies = None
    if "--static" not in args:
        held = _hydrate()
        if held == CANNOT_RUN_EXIT:
            rc = check(root, companies=None, baseline_path=baseline_path)
            print(
                "%s: CANNOT RUN the company half: no Cloudflare credentials, and no store to fetch them from or its production door is closed; never green"
                % GATE,
                file=sys.stderr,
            )
            return rc if rc == 1 else CANNOT_RUN_EXIT
        if held is not None:

            def refused() -> list[dict[str, Any]]:
                raise CompanyUnreadableError("none of the bws profiles could be hydrated")

            companies = refused
        else:
            companies = _live_companies
    return check(
        root, companies=companies, baseline_path=baseline_path, drain="--write-baseline" in args
    )


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse(
        "deploy_inventory.py",
        sys.argv[1:],
        switches=("--selftest", "--static", "--write-baseline"),
        valued=("--baseline",),
    )
    raise SystemExit(main(sys.argv[1:]))
