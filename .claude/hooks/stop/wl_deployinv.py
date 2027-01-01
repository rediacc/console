"""wl_deployinv: the Stop hook's report of the deploy inventory's missing cells (agent/plans/PLAN-cloud-inventory.md DI7, The Stop-hook report).

check:ci-deploy-inventory (DI2) judges every deploy target row against the capability matrix and writes `.ci/cache/deploy-inventory/last.json`; the guards (DI6) refuse a new target without its row. This report is the fourth point: at a stop it prints the missing cells grouped by row, each with the verb or plan box that closes it, so a session that never ran the gate still meets the gap.

WHAT IT READS, NEVER THE NETWORK. The gate's static half (rediacc_ci.quality.deploy_inventory.static_half, without the source scan of M4, against the shrink-only baseline) for the rows, bindings and references of this tree as it stands, and the cache for what only a gate run can know: the per-company cells of the company half. A company is printed as `enterprise-company:<sha8>` (the gate's own key of its opaque id); the cache never holds a label. With no cache the static half speaks alone and says so; with an unloadable inventory the gate's CANNOT RUN reason is the report.

THE VERDICT. Effort key `deploy-inventory` (.claude/config/effort.json, wired by DI8): a missing cell the baseline does not hold blocks at the key's block level (high) and advises below it; a report of baselined cells only is advice at most, never a block, because the baseline is debt the plan already owns. Nothing missing is silence.

Never raises into the Stop hook: an import failure or an unreadable file is silence, because "not measured" never becomes a refusal to stop.
"""

from __future__ import annotations

import json
import pathlib

import wl_effort
import wl_gh

KEY = "deploy-inventory"
CACHE_REL = ".ci/cache/deploy-inventory/last.json"
INVENTORY_REL = ".ci/config/cloud-inventory.json"
MAX_ROWS = 8
MAX_CELLS = 4

V_DEPLOY_INVENTORY = (
    "DEPLOY INVENTORY: %d missing cell(s) the baseline does not hold, %d held (%s).\n"
    "%s\n"
    "  Every deploy target carries the capabilities its kind requires (agent/plans/PLAN-cloud-inventory.md);\n"
    "  close each with the verb or box named, then run npm run check:ci-deploy-inventory."
)
V_DEPLOY_INVENTORY_CANNOT = (
    "DEPLOY INVENTORY: the gate cannot judge this tree (%s). Fix the inventory, then run\n"
    "  npm run check:ci-deploy-inventory."
)


def gate_module():
    return wl_gh.import_ci("rediacc_ci.quality.deploy_inventory")


def read_cache(root):
    """The gate's last run as a dict, or None when there is none or it does not parse."""
    try:
        doc = json.loads((pathlib.Path(root) / CACHE_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) else None


def static_findings(root, gate=None):
    """([finding dict, ...], error): the static half of this tree against its baseline, each with `baselined`; ([], reason) when the gate cannot run, (None, "") when the module cannot be imported."""
    root = pathlib.Path(root)
    # A tree with no inventory file (every Stop fixture, a checkout before INV1) is not measured, which is silence, never a CANNOT RUN block.
    if not (root / INVENTORY_REL).is_file():
        return None, ""
    try:
        gate = gate or gate_module()
    except ImportError:
        return None, ""
    try:
        static = gate.static_half(root, literals=False)
        held = gate.read_baseline(gate.policy_paths.policy_path(gate.BASELINE_NAME, root)) or {}
    except gate.CannotRunError as exc:
        return [], str(exc)
    except ValueError as exc:
        return [], str(exc)
    out = []
    for f in static.findings:
        row = gate.held_row(f)
        row.update(detail=f.detail, closes=f.closes, baselined=f.id in held)
        out.append(row)
    return out, ""


def findings(root, gate=None):
    """(findings, source, error): the static half's findings plus the cache's company cells, the source in words, and the CANNOT RUN reason when there is one. (None, "", "") when nothing could be read."""
    static, error = static_findings(root, gate)
    if static is None:
        return None, "", ""
    if error:
        return [], "", error
    cache = read_cache(root)
    if cache is None:
        return (
            static,
            "the static half alone: no gate run cached at %s, so no company cell is judged"
            % CACHE_REL,
            "",
        )
    company = [f for f in cache.get("findings") or [] if isinstance(f, dict) and f.get("company")]
    return (
        static + company,
        "the static half of this tree and the company half of the gate run at %s"
        % (cache.get("at") or "?"),
        "",
    )


def _row_lines(found, mask):
    by_row: dict[str, list[dict]] = {}
    for f in found:
        by_row.setdefault(str(f.get("row") or "?"), []).append(f)
    lines = []
    for row in sorted(by_row, key=lambda r: (-sum(not f.get("baselined") for f in by_row[r]), r))[
        :MAX_ROWS
    ]:
        cells = by_row[row]
        lines.append("  %s:" % mask(row))
        for f in cells[:MAX_CELLS]:
            cap = f.get("capability") or f.get("rule")
            mark = "held" if f.get("baselined") else "NEW"
            lines.append(
                "    %s %s %s: %s; closes with: %s"
                % (
                    mark,
                    f.get("rule"),
                    mask(str(cap)),
                    mask(str(f.get("detail"))),
                    mask(str(f.get("closes"))),
                )
            )
        if len(cells) > MAX_CELLS:
            lines.append("    (+%d more)" % (len(cells) - MAX_CELLS))
    if len(by_row) > MAX_ROWS:
        lines.append("  (+%d more row(s))" % (len(by_row) - MAX_ROWS))
    return lines


def masker(gate=None):
    """The mask every printed field goes through: the gate's company masker (rediacc_ci.quality.enterprise_leak.Masker, the one check:ci-cf-inventory prints through), with the company family's own id kept public. When it cannot be built, a mask that withholds the text, so a label never prints unmasked (review 236536d4.1)."""
    try:
        leak = wl_gh.import_ci("rediacc_ci.quality.enterprise_leak")
        m = leak.Masker.for_tree()
        family = (gate or gate_module()).cf_inventory.COMPANY_FAMILY
        m.public_names = m.public_names | {family}
        return m.mask
    except Exception as exc:  # an unbuildable masker withholds, never leaks
        # The exception TEXT is not printed: it can carry a path or a label the masker would have hidden (review 42222539.1); the type names the fault.
        why = type(exc).__name__
        return lambda s: "(withheld: the company masker cannot be built, %s)" % why if s else s


def text(root, gate=None):
    """(text, has_new), or (None, False) when nothing is missing or nothing could be read."""
    found, source, error = findings(root, gate)
    if error:
        return V_DEPLOY_INVENTORY_CANNOT % masker(gate)(error), True
    if not found:
        return None, False
    new = [f for f in found if not f.get("baselined")]
    held = [f for f in found if f.get("baselined")]
    mask = masker(gate)
    return (
        V_DEPLOY_INVENTORY
        % (len(new), len(held), mask(source), "\n".join(_row_lines(new + held, mask))),
        bool(new),
    )


def verdict(root, level, table=None, gate=None):
    """(`block`|`advise`|`off`, text), or (None, None) when nothing is missing. Only a new cell can block."""
    try:
        t, has_new = text(root, gate)
    except Exception:  # a report must never wedge a stop
        return None, None
    if t is None:
        return None, None
    v = wl_effort.verdict(KEY, level, table)
    if v == wl_effort.BLOCK and not has_new:
        # The block level is never below the advise level, so a held-only report at the block level is advice.
        v = wl_effort.ADVISE
    return v, t
