"""Refuse a Bash command that adds a deploy target the deploy inventory does not carry: the shell half of block_deploy_target_without_row, plus `enterprise add` while the Enterprise company family row is missing or undeclared.

WHY (agent/plans/PLAN-cloud-inventory.md, The hook). The edit half judges the text an Edit or Write would leave; a heredoc, a redirect, a `sed -i` or a copier reaches the same wrangler configs and workflows around it. `enterprise add` (.ci/rediacc_ci/enterprise/cli.py) creates a target the inventory carries only through its company family row, so it is refused until that row exists and declares every capability the matrix requires of an `enterprise-company` (the row is the promise the company's coverage is owed against; the gate then reds the new company's own cells until its evidence exists, which is the order's first proof).

WHAT COUNTS AS A WRITE is the chain's one walk (`shellscan.event_write_records`: a redirect, `tee`, an in-place `sed`/`perl`, a copier, `truncate`, a Python write call's target), judged where it lands, under the nearest checkout holding .ci/config/cloud-inventory.json:
  - a non-template wrangler config no target row names;
  - a cron string the command's text spells (quoted, or a bare `cron:` value) beside a write landing on a wrangler config or workflow, with no cron row for that file and cron.
A write is admitted when the same command runs `cf_inventory target add` or `target set` naming the config (or, for a cron, the cron string): `cf_inventory` validates a row against the tree, so the row can only follow its subject, and one command carrying both is the order it accepts.

RESIDUE: a path assembled from parts, and a tracked script edited to write the file and then run, are not read. check:ci-deploy-inventory still judges the tree.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_deploy_target_without_row_shell.py` beside it and against its own DEFECT, never against a golden.
"""

import os

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import _deploy_rows as rows
from rediacc_hooks.guards import tables

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 75
__getattr__ = tables("block_deploy_target_without_row_shell", "EDGE_CASES")

# The family-row test is the enterprise half's core: with it gone `enterprise add` always passes.
DEFECT = ("    gaps = rows.family_gaps(inventory)", "    gaps = []")

_WRITES = frozenset(
    ("redirect", "append", "tee", "in-place", "copy", "option", "truncate", "interpreter", "unread")
)
CLI_MODULE = "rediacc_ci.enterprise.cli"
INVENTORY_MODULE = "rediacc_ci.housekeeping.cf_inventory"

MESSAGE = (
    "BLOCKED: this command would add %s, and no deploy inventory row carries it.\n"
    "\n"
    "Every deploy target and cron has one row in .ci/config/cloud-inventory.json with the capabilities its\n"
    "kind requires (%s). Add the row in the SAME command, after the write (the verb validates the row\n"
    "against the tree, so it cannot come first):\n"
    "    <the write> && %s\n"
)
ENTERPRISE = (
    "BLOCKED: `enterprise add` creates an Enterprise company target, and %s.\n"
    "\n"
    "A company is carried by the family row %s of .ci/config/cloud-inventory.json, which must declare every\n"
    "capability the matrix requires of an enterprise-company (%s). Declare each one with its parameters:\n"
    "    %s target set %s --capability <name> --param <key>=<value>\n"
    "check:ci-deploy-inventory then reds the new company's own cells until its probe, smoke, preview,\n"
    "boot test and alert route exist.\n"
)


def _cwd(ev):
    try:
        return ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        return ev.cwd


def _adds_row(runs, needle):
    """True when a run of the command is `cf_inventory target add|set` whose argv names NEEDLE."""
    for run in runs:
        argv = list(run.argv)
        if INVENTORY_MODULE not in argv or "target" not in argv:
            continue
        at = argv.index("target")
        if at + 1 < len(argv) and argv[at + 1] in ("add", "set") and any(needle in a for a in argv):
            return True
    return False


def _is_enterprise_add(run):
    name = run.name.rsplit("/", 1)[-1]
    argv = list(run.argv)
    if name == "run.sh":
        return argv[:2] == ["enterprise", "add"]
    if name.startswith("python") and CLI_MODULE in argv:
        at = argv.index(CLI_MODULE)
        return argv[at + 1 : at + 2] == ["add"]
    return False


def _write_finding(cmd, records, runs):
    """(what, verb) for the first write that lands on a target the inventory does not carry, or (None, None)."""
    texts = rows.cron_strings(cmd)
    for write in records:
        if write.how not in _WRITES or not write.path or "\0" in write.path:
            continue
        root = rows.find_root(write.path)
        if root is None:
            continue
        rel = os.path.relpath(os.path.realpath(write.path), os.path.realpath(root)).replace(
            "\\", "/"
        )
        kind = rows.subject(rel)
        if kind is None:
            continue
        inventory = rows.load(root)
        if inventory is None:
            continue
        if (
            kind == "config"
            and rel not in rows.named_configs(inventory)
            and not _adds_row(runs, rel)
        ):
            return "the wrangler config %s" % rel, rows.config_verb(rel)
        refs = rows.cron_refs(inventory)
        for cron in sorted(texts):
            if (rel, cron) not in refs and not _adds_row(runs, "cron=%s" % cron):
                return "the cron %r to %s" % (cron, rel), rows.cron_verb(rel, cron, kind)
    return None, None


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    runs = shellscan.every_run(cmd)
    what, verb = _write_finding(cmd, shellscan.event_write_records(ev), runs)
    if what:
        ev.warn_raw(MESSAGE % (what, rows.PLAN, verb))
        return hookio.DENY
    for one in runs:
        if not _is_enterprise_add(one):
            continue
        base = one.cwd if one.cwd and os.path.isabs(one.cwd) else _cwd(ev)
        root = rows.find_root(os.path.join(base, "run.sh"))
        inventory = rows.load(root) if root else None
        if inventory is None:
            return hookio.ALLOW
        gaps = rows.family_gaps(inventory)
        if gaps is None:
            why = "the inventory holds no company family row"
        elif gaps:
            why = "its family row declares none of: %s" % ", ".join(gaps)
        else:
            return hookio.ALLOW
        ev.warn_raw(ENTERPRISE % (why, rows.FAMILY_ID, rows.PLAN, rows.VERB, rows.FAMILY_ID))
        return hookio.DENY
    return hookio.ALLOW
