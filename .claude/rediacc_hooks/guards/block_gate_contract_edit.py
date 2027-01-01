"""Refuse an edit-tool write to scripts/ci-runner/manifest.ts that adds a gate without its contract, or strips the inputs of a gate that had them, and any edit-tool write to scripts/ci-runner/gates.lock.json.

WHY (agent/plans/PLAN-ciquick-gate-contract.md C2). Between 2026-11-24 and 2026-11-28 the count of gates hashing the whole tree grew from 86 to 108: 7 new gates arrived without inputs and 15 existing ones lost theirs, and nothing refused either change at the moment it was typed. check:ci-gate-contract (C1) refuses it at gate time; this guard refuses it at edit time, so another session meets the contract while it still has the context to meet it.

THE CONTRACT, per new `gate: true` entry in the manifest literal (an `id:` the file did not hold before the edit, or an existing entry that was not `gate: true` before it):
  - INPUTS: a `paths:`, `lists:` or `names:` field. A whole-tree gate cannot be new, because the whole-tree baseline only shrinks.
  - A REUSE KIND: a gate with an `env:` field never carries, so it needs a row with a `kind` in .ci/policy/carry-exempt.json of the same checkout before the entry is added.
  - A BUDGET: a `slow: true` entry carries `budgetS:`.
An edit to an EXISTING entry is refused only when it removes the last of `paths`, `lists` and `names` from a gate that had one: that is the drift the baseline exists to stop, and a re-trace that finds a whole-tree reason goes through path-trace.ts, which is a process and not an edit.

THE LOCK IS GENERATED. gates.lock.json is the projection of the manifest (`npm run gen:gates-lock`) plus path-trace's writes; a hand edit there is drift by definition, so every Edit, Write, MultiEdit and NotebookEdit landing on it is refused. The shell half is block_gate_contract_shell_write.

An entry is read by its indentation, the shape gen-manifest.ts and path-trace.ts both write: `  {` opens an entry, `  },` closes it, fields sit at four spaces. A literal this guard cannot split into entries is judged by nothing and passes, and check:ci-gate-contract still judges the lock.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_gate_contract_edit.py` beside it and against its own DEFECT, never against a golden.
"""

import json
import pathlib
import re
import sys

from rediacc_hooks import hookio, syspath
from rediacc_hooks.guards import _write_rules, tables

CHAIN = "pre-edit"
OWN_SUITE = True
ORDER = 16
__getattr__ = tables("block_gate_contract_edit", "EDGE_CASES")

# The new-entry contract is the guard's core: with the field test gone a new gate with no inputs passes.
DEFECT = ("            if not _scoped(fields):", "            if False:")

MANIFEST = "scripts/ci-runner/manifest.ts"
LOCK = "scripts/ci-runner/gates.lock.json"
EXEMPT = "carry-exempt.json"

MESSAGE = (
    "BLOCKED: this %s would %s.\n"
    "\n"
    "Every gate carries a contract (agent/plans/PLAN-ciquick-gate-contract.md, Design): inputs\n"
    "(`paths`, `lists` or `names`, traced with `npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write`),\n"
    "a reuse kind (an `env` gate needs a .ci/policy/carry-exempt.json row with a `kind`), and a budget\n"
    "(`budgetS` beside `slow: true`). gates.lock.json is generated: edit manifest.ts, then run\n"
    "`npm run gen:gates-lock`. The wiring rules are in .claude/agents/gate-author.md, and\n"
    "check:ci-gate-contract judges the same contract on the whole lock.\n"
)

_ID = re.compile(r"""^    id:\s*['"`]([^'"`]+)['"`],?\s*(?://.*)?$""", re.MULTILINE)
_GATE = re.compile(r"^    gate:\s*true,?\s*(?://.*)?$", re.MULTILINE)
_FIELD = re.compile(r"^    ([A-Za-z]+):", re.MULTILINE)


def _entries(text):
    """`{id: field-name set}` for every top-level entry of the literal, read by indentation."""
    out = {}
    start = None
    lines = text.split("\n")
    for i, line in enumerate(lines):
        if line == "  {":
            start = i
        elif line == "  }," and start is not None:
            body = "\n".join(lines[start + 1 : i])
            m = _ID.search(body)
            if m:
                fields = set(_FIELD.findall(body))
                if _GATE.search(body):
                    fields.add("@gate")
                out[m.group(1)] = fields
            start = None
    return out


def _scoped(fields):
    return bool(fields & {"paths", "lists", "names"})


def _policy_path(name, root):
    """`rediacc_ci.policy_paths.policy_path(name, root)`, the one seam that knows where a policy file lives (check:ci-policy-inventory), imported from this checkout's `.ci` with the insert scoped and removed, the shape block_host_toolchain_run uses."""
    cipath = str(hookio.repo_root() / ".ci")
    inserted = syspath.on_sys_path(cipath)
    try:
        from rediacc_ci.policy_paths import policy_path
    finally:
        if inserted and cipath in sys.path:
            sys.path.remove(cipath)
    return policy_path(name, root)


def _exempt_kinds(path):
    """id -> kind from the carry-exempt file of the checkout holding `path`, or {} when the file cannot be read. A policy seam that cannot be imported or resolved (ImportError, RuntimeError) propagates, so the caller names it instead of reading it as a missing row."""
    root = path.parent.parent.parent
    exempt = _policy_path(EXEMPT, root)
    try:
        doc = json.loads(exempt.read_text(encoding="utf-8"))
        return {r.get("id"): r.get("kind") for r in doc.get("exempt", []) if isinstance(r, dict)}
    except (OSError, ValueError, AttributeError):
        return {}


def _violation(before, after, path):
    """A short description of the first contract break the edit introduces, or ""."""
    old = _entries(before)
    new = _entries(after)
    kinds = None
    for gid, fields in new.items():
        if "@gate" not in fields:
            continue
        if gid not in old or "@gate" not in old[gid]:
            if not _scoped(fields):
                return (
                    "add gate %s with no paths, lists or names (its input would be the whole tree)"
                    % gid
                )
            if "env" in fields:
                if kinds is None:
                    try:
                        kinds = _exempt_kinds(path)
                    except (ImportError, RuntimeError) as exc:
                        return (
                            "add gate %s with an env entry whose reuse kind cannot be checked: the policy seam rediacc_ci.policy_paths failed (%s)"
                            % (gid, exc)
                        )
                if not kinds.get(gid):
                    return (
                        "add gate %s with an env entry and no reuse kind (no %s row with a kind)"
                        % (gid, EXEMPT)
                    )
            if "slow" in fields and "budgetS" not in fields:
                return "add slow gate %s with no budgetS" % gid
        elif _scoped(old[gid]) and not _scoped(fields):
            return "strip every input (paths, lists, names) from gate %s" % gid
    return ""


def run(ev):
    doc = ev.doc
    if not isinstance(doc, dict):
        return hookio.ALLOW
    given = ev.first(("tool_input", "file_path"), ("tool_input", "notebook_path"))
    if not given or given == "null":
        return hookio.ALLOW
    absolute, _judged, shown = hookio.landing(given, ev.field("cwd") or None)
    norm = str(absolute).replace("\\", "/")
    tool = ev.field("tool_name") or "edit"
    if _write_rules.in_tree(norm, LOCK, ev.field("cwd") or ev.cwd, ev.project_dir):
        ev.warn_raw(MESSAGE % (tool, "hand-edit %s, which is generated" % shown))
        return hookio.DENY
    if not norm.endswith("/" + MANIFEST):
        return hookio.ALLOW
    path = pathlib.Path(absolute)
    after, _why = _write_rules.result_text(doc, path)
    if after is None:
        return hookio.ALLOW
    try:
        before = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        before = ""
    what = _violation(before, after, path)
    if not what:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % (tool, what))
    return hookio.DENY
