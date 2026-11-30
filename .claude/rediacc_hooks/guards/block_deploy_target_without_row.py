"""Refuse an edit-tool write that adds a deploy target the deploy inventory does not carry: a new non-template wrangler config no target row names, a new cron string in a wrangler config, or a new `schedule:` entry in a workflow, each with no cron row.

WHY (agent/plans/PLAN-cloud-inventory.md, The hook; operator order ASKED:2026-11-28T13:41Z: "a hook refusing a new target (wrangler config, enterprise add, cron) without its row"). check:ci-deploy-inventory reds the same gap at gate time (M3); this guard refuses it while the session that typed it still has the context to add the row, so "remember to also do X for enterprise / bench / previews" stops depending on memory.

WHAT IS JUDGED. The file the write lands on, under the nearest checkout holding .ci/config/cloud-inventory.json:
  - `workers/*/wrangler*.toml` or `private/account/wrangler*.toml`, not a `.template.` one: a write that CREATES the file needs a target row naming it (`configs`, or the `ref.config` of a global-service or dev row); any write is refused for a cron string the text after the edit holds and the text before did not, with no cron row for that config and cron.
  - `.github/workflows/*.yml`: a `- cron:` entry under `schedule:` that the text after the edit holds and the text before did not, with no cron row for that workflow and cron.
A config text that does not parse is scanned textually for quoted cron strings; an inventory that cannot be read and a file outside a checkout with an inventory are judged by nothing and pass; the gate still judges the tree.

THE ORDER THE INVENTORY ACCEPTS. `cf_inventory target add` validates a row against the tree, so the row cannot come first; the refusal names the one-command shape (the write and the verb in one Bash call) that the shell half admits.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_deploy_target_without_row.py` beside it and against its own DEFECT, never against a golden.
"""

import os
import pathlib

from rediacc_hooks import hookio
from rediacc_hooks.guards import _deploy_rows as rows
from rediacc_hooks.guards import _write_rules, tables

CHAIN = "pre-edit"
OWN_SUITE = True
ORDER = 17
__getattr__ = tables("block_deploy_target_without_row", "EDGE_CASES")

# The row lookup is the guard's core: with it gone every new target passes.
DEFECT = ("    return [c for c in sorted(added) if (rel, c) not in refs]", "    return []")

MESSAGE = (
    "BLOCKED: this %s would add %s, and no deploy inventory row carries it.\n"
    "\n"
    "Every deploy target and cron has one row in .ci/config/cloud-inventory.json with the capabilities its\n"
    "kind requires (%s). The row is added by the verb, never by hand:\n"
    "    %s\n"
    "The verb validates the row against the tree, so write the file and add the row in ONE Bash command\n"
    "(`<the write> && %s`), which the shell half of this guard admits. check:ci-deploy-inventory judges\n"
    "the result.\n"
)


def missing_crons(kind, rel, before, after, refs):
    """The cron strings AFTER adds over BEFORE that no cron row of REL carries; a text that does not parse is scanned for cron strings instead."""
    now = rows.crons_of(kind, after)
    then = rows.crons_of(kind, before) if before else set()
    # A text that does not parse is read textually (every quoted five-field cron string), never skipped: an edit that broke the config must not let the next one add an uncarried cron (review 7e3a3bcd.2). When either side needs the textual read BOTH get it, so a quoted string the parsed side never counted as a trigger is not "added" by an edit that merely broke the syntax (review 8ae913ed.1).
    if now is None or then is None:
        now = rows.cron_strings(after, kind)
        then = rows.cron_strings(before, kind) if before else set()
    added = now - then
    return [c for c in sorted(added) if (rel, c) not in refs]


def run(ev):
    doc = ev.doc
    if not isinstance(doc, dict):
        return hookio.ALLOW
    landing = _write_rules.edit_landing(ev)
    if landing is None:
        return hookio.ALLOW
    absolute = landing[0]
    root = rows.find_root(absolute)
    if root is None:
        return hookio.ALLOW
    rel = os.path.relpath(absolute, root).replace("\\", "/")
    kind = rows.subject(rel)
    if kind is None:
        return hookio.ALLOW
    inventory = rows.load(root)
    if inventory is None:
        return hookio.ALLOW
    path = pathlib.Path(absolute)
    after, _why = _write_rules.result_text(doc, path)
    if after is None:
        return hookio.ALLOW
    tool = ev.field("tool_name") or "edit"
    if kind == "config" and not path.exists() and rel not in rows.named_configs(inventory):
        verb = rows.config_verb(rel)
        ev.warn_raw(MESSAGE % (tool, "the wrangler config %s" % rel, rows.PLAN, verb, verb))
        return hookio.DENY
    try:
        before = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        before = ""
    missing = missing_crons(kind, rel, before, after, rows.cron_refs(inventory))
    if not missing:
        return hookio.ALLOW
    what = "the %s %r to %s" % ("cron" if kind == "config" else "schedule: entry", missing[0], rel)
    verb = rows.cron_verb(rel, missing[0], kind)
    ev.warn_raw(MESSAGE % (tool, what, rows.PLAN, verb, verb))
    return hookio.DENY
