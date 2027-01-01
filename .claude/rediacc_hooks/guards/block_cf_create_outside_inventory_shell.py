"""Refuse a Bash command that writes a Cloudflare resource create outside the inventory helper: the shell half of block_cf_create_outside_inventory.

WHY (agent/plans/PLAN-cloud-inventory.md, INV5). The edit half judges the text an Edit or Write would leave; a heredoc, a redirect, an in-place `sed` or a copier reaches the same drill, test and lab files around it. A create spelled that way registers no owner, purpose or TTL, so the reaper cannot name the leftover.

WHAT COUNTS AS A WRITE is the chain's one walk (`shellscan.event_write_records`: a redirect, `tee`, an in-place `sed`/`perl`, a copier, `truncate`, a Python write call's target), judged where it lands, under the nearest checkout holding .ci/config/cloud-inventory.json, by the same rules as the edit half (`_cf_create`): a create form the writing run's own text spells (its words and what is fed to it) that the file does not already hold (an append adds every line it writes), in a code or workflow file outside the allowed set, or a new `name = "..."` in a wrangler config that is no production deploy file. A command that only RUNS a create (no write onto a file) is not this guard's.

A new Worker name in a wrangler config is admitted when the command runs wrangler and every wrangler it spells is a local run (`dev` without `--remote`, `types`, `whoami`, and `d1 execute` or `d1 migrations apply` with `--local`): that creates nothing in the cloud, and a `deploy`, a `d1 create`, a `--remote` run or a wrangler the walk cannot read (`pnpm wrangler deploy`) beside it still refuses (`_cf_create.exempt`).

A write under a temp directory the command makes is no tracked file: a variable whose every assignment is `$(mktemp -d)` or a `/tmp` path, or a `cd "$(mktemp -d)"`, so `cat > $T/wrangler.toml` is admitted with or without a local wrangler run, unless a run that may reach the account (`deploy`, `d1 create`, `--remote`) sits beside a Worker name (`_cf_create.temp_rooted`).

RESIDUE: a path assembled from parts, a tracked script edited to write the file and then run, and a deploy hidden in a package script (`npm run deploy`) are not read. check:ci-cf-inventory still greps the tree.

THIS GUARD HAS ITS OWN SUITE (`OWN_SUITE = True`): the shell rows of `test-block_cf_create_outside_inventory.py`, run by `test-block_cf_create_outside_inventory_shell.py`.
"""

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import _cf_create as create
from rediacc_hooks.guards import tables

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 76
__getattr__ = tables("block_cf_create_outside_inventory_shell", "EDGE_CASES")

# The create-form test is the guard's core: with it gone every create passes.
DEFECT = ("        what = create.finding(kind, added)", "        what = None")

_WRITES = frozenset(
    ("redirect", "append", "tee", "in-place", "copy", "option", "truncate", "interpreter", "unread")
)

MESSAGE = (
    "BLOCKED: this command would write %s into %s, outside the inventory helper.\n"
    "\n"
    "Every test, drill and lab resource has an owner, a purpose and a TTL in\n"
    ".ci/config/cloud-inventory.json. Create it through %s\n"
    "so the reaper can expire it. Only the helper and the production deploy files spell a create.\n"
    "Plan: %s\n"
)


def _finding(cmd, records, cwd):
    """(what, rel) for the first write that lands a create outside the helper, or (None, None). CWD is the directory the command runs from."""
    runs = shellscan.every_run(cmd)
    for write in records:
        if write.how not in _WRITES or not write.path or "\0" in write.path:
            continue
        rel = create.relative(write.path)
        if rel is None:
            continue
        kind = create.subject(rel)
        if kind is None or create.exempt(kind, write, cmd, runs, cwd):
            continue
        added = create.shell_added(write, cmd)
        what = create.finding(kind, added)
        if what:
            return what, rel
    return None, None


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    what, rel = _finding(cmd, shellscan.event_write_records(ev), ev.field("cwd") or ev.cwd)
    if not what:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % (what, rel, create.HELPER, create.PLAN))
    return hookio.DENY
