"""Refuse a Bash command that adds a deploy target the deploy inventory does not carry: the shell half of block_deploy_target_without_row, plus `enterprise add` while the Enterprise company family row is missing or undeclared.

WHY (agent/plans/PLAN-cloud-inventory.md, The hook). The edit half judges the text an Edit or Write would leave; a heredoc, a redirect, a `sed -i` or a copier reaches the same wrangler configs and workflows around it. `enterprise add` (.ci/rediacc_ci/enterprise/cli.py) creates a target the inventory carries only through its company family row, so it is refused until that row exists and declares every capability the matrix requires of an `enterprise-company` (the row is the promise the company's coverage is owed against; the gate then reds the new company's own cells until its evidence exists, which is the order's first proof).

WHAT COUNTS AS A WRITE is the chain's one walk (`shellscan.event_write_records`: a redirect, `tee`, an in-place `sed`/`perl`, a copier, `truncate`, a Python write call's target), judged where it lands, under the nearest checkout holding .ci/config/cloud-inventory.json:
  - a non-template wrangler config no target row names;
  - a cron the command's text spells as a schedule, beside a write landing on a wrangler config or workflow, that the file does not already hold and no cron row carries for that file: in a workflow only a `- cron: <expr>` entry outside a comment, in a config a quoted five-field string whose fields are cron tokens. Prose and comments that merely contain five words are no schedule.
A write is admitted when the same command runs `cf_inventory target add` or `target set` whose parsed arguments name exactly that config (`--config PATH`, or an add's `--ref config=PATH`), or, for a cron, a `target add cron` whose `--ref cron=` is that cron and whose `--ref config=`/`--ref workflow=` is that file; a path mentioned in any other argument (a purpose, another row's ref) admits nothing (review 7e3a3bcd.1): `cf_inventory` validates a row against the tree, so the row can only follow its subject, and one command carrying both is the order it accepts.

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


def _row_args(run):
    """(verb, subject, refs, configs) of a `cf_inventory target add|set` run, read the way its argparse reads them (`--ref KEY=VALUE` and `--config PATH`, spaced or `=`-joined), or None for any other run."""
    argv = list(run.argv)
    if INVENTORY_MODULE not in argv:
        return None
    rest = argv[argv.index(INVENTORY_MODULE) + 1 :]
    if len(rest) < 3 or rest[0] != "target" or rest[1] not in ("add", "set"):
        return None
    refs, configs = {}, []
    i = 3
    while i < len(rest):
        flag, value, step = rest[i], (rest[i + 1] if i + 1 < len(rest) else None), 2
        if flag.startswith("--") and "=" in flag:
            flag, value = flag.split("=", 1)
            step = 1
        if flag == "--":
            break  # argparse reads every later word as a positional, so no `--ref` or `--config` after it is an option
        if not flag.startswith("--"):
            i += 1
            continue
        if flag == "--ref" and value and "=" in value:
            key, _sep, val = value.partition("=")
            refs[key] = val
        elif flag == "--config" and value:
            configs.append(value)
        i += step
    return rest[1], rest[2], refs, configs


def _adds_config_row(runs, rel):
    """True when the command runs a `target add` or `target set` that names REL as a config the row owns (`--config REL`, or the `--ref config=REL` of an add)."""
    for run in runs:
        got = _row_args(run)
        if got is None:
            continue
        verb, _subject, refs, configs = got
        if rel in configs or (verb == "add" and refs.get("config") == rel):
            return True
    return False


def _adds_cron_row(runs, rel, cron):
    """True when the command runs `target add cron` whose refs name exactly REL (as its config or workflow) and CRON."""
    for run in runs:
        got = _row_args(run)
        if got is None:
            continue
        verb, subject, refs, _configs = got
        if (
            verb == "add"
            and subject == "cron"
            and refs.get("cron") == cron
            and rel in (refs.get("config"), refs.get("workflow"))
        ):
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


def _carried(path, kind):
    """The crons the file at PATH already holds: a command that only respells one adds nothing."""
    try:
        with open(path, encoding="utf-8") as fh:
            text = fh.read()
    except (OSError, UnicodeDecodeError):
        return set()
    found = rows.crons_of(kind, text)
    return rows.cron_strings(text, kind) if found is None else found


def _write_finding(cmd, records, runs):
    """(what, verb) for the first write that lands on a target the inventory does not carry, or (None, None)."""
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
            and not _adds_config_row(runs, rel)
        ):
            return "the wrangler config %s" % rel, rows.config_verb(rel)
        refs = rows.cron_refs(inventory)
        for cron in sorted(rows.cron_strings(cmd, kind) - _carried(write.path, kind)):
            if (rel, cron) not in refs and not _adds_cron_row(runs, rel, cron):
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
            continue
        gaps = rows.family_gaps(inventory)
        if gaps is None:
            why = "the inventory holds no company family row"
        elif gaps:
            why = "its family row declares none of: %s" % ", ".join(gaps)
        else:
            continue
        ev.warn_raw(ENTERPRISE % (why, rows.FAMILY_ID, rows.PLAN, rows.VERB, rows.FAMILY_ID))
        return hookio.DENY
    return hookio.ALLOW
