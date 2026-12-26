"""Refuse an edit-tool write that adds a Cloudflare resource create outside the inventory helper: `wrangler d1 create`, `r2 bucket create`, `queues create`, a Cloudflare create API call, or a new Worker name in a wrangler config that is no production deploy file.

WHY (agent/plans/PLAN-cloud-inventory.md, INV5). A test, drill or lab that creates a D1 database, bucket, queue or Worker nothing owns leaves a leftover the reaper cannot name. `cf_inventory.create(kind, name, claim)` registers the resource first and creates it second, so a crash between the two leaves a row the reaper can expire. The sanctioned spellings live in cf_inventory.py and the production deploy files (`_cf_create.ALLOWED`); check:ci-cf-inventory greps the tree for the same forms at gate time, and this guard refuses them while the session that typed them still has the context to call the helper.

WHAT IS JUDGED. The file the write lands on, under the nearest checkout holding .ci/config/cloud-inventory.json, and only the lines the write ADDS over the file's text before it (a rewrite that keeps a carried line is not a new create):
  - a code or workflow file outside the allowed set: a create in prose, shell or argv-list form, or an API call naming the Cloudflare host, a resource collection and a creating verb;
  - a wrangler config that is no production deploy file (`workers/*/wrangler*.toml`, `private/account/wrangler*.toml`): an added `name = "..."` line, which is a new Worker.
A file outside a checkout with an inventory, a prose file, a test and an unrelated write are judged by nothing and pass.

THE SHELL TWIN is block_cf_create_outside_inventory_shell (a heredoc, a redirect, an in-place sed or a copier reaches the same files).

THIS GUARD HAS ITS OWN SUITE (`OWN_SUITE = True`): `test-block_cf_create_outside_inventory.py` beside it and its own DEFECT, never a golden.
"""

import pathlib

from rediacc_hooks import hookio
from rediacc_hooks.guards import _cf_create as create
from rediacc_hooks.guards import _write_rules, tables

CHAIN = "pre-edit"
OWN_SUITE = True
ORDER = 18
__getattr__ = tables("block_cf_create_outside_inventory", "EDGE_CASES")

# The create-form test is the guard's core: with it gone every create passes.
DEFECT = ("    what = create.finding(kind, added)", "    what = None")

MESSAGE = (
    "BLOCKED: this %s would add %s to %s, outside the inventory helper.\n"
    "\n"
    "Every test, drill and lab resource has an owner, a purpose and a TTL in\n"
    ".ci/config/cloud-inventory.json. Create it through %s\n"
    "so the reaper can expire it. Only the helper and the production deploy files spell a create.\n"
    "Plan: %s\n"
)


def run(ev):
    doc = ev.doc
    if not isinstance(doc, dict):
        return hookio.ALLOW
    landing = _write_rules.edit_landing(ev)
    if landing is None:
        return hookio.ALLOW
    absolute = landing[0]
    rel = create.relative(absolute)
    if rel is None:
        return hookio.ALLOW
    kind = create.subject(rel)
    if kind is None:
        return hookio.ALLOW
    path = pathlib.Path(absolute)
    after, _why = _write_rules.result_text(doc, path)
    if after is None:
        return hookio.ALLOW
    try:
        before = path.read_text(encoding="utf-8")
    except (OSError, UnicodeDecodeError):
        before = ""
    added = create.added_lines(before, after)
    what = create.finding(kind, added)
    if not what:
        return hookio.ALLOW
    tool = ev.field("tool_name") or "edit"
    ev.warn_raw(MESSAGE % (tool, what, rel, create.HELPER, create.PLAN))
    return hookio.DENY
