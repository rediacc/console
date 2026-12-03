"""What counts as a Cloudflare resource create outside the helper, shared by block_cf_create_outside_inventory (pre-edit) and block_cf_create_outside_inventory_shell (pre-bash) (agent/plans/PLAN-cloud-inventory.md, INV5).

Self-contained on purpose: a hook call imports no `.ci` module. The sanctioned places are `.ci/rediacc_ci/housekeeping/cf_inventory.py` (`create(kind, name, claim)` registers first and creates second) and the production deploy files below; every other file that adds a create form is a test, drill or lab creating a resource nothing owns.
"""

import os
import re

from rediacc_hooks.guards import _deploy_rows as rows

PLAN = "agent/plans/PLAN-cloud-inventory.md (INV5)"
HELPER = ".ci/rediacc_ci/housekeeping/cf_inventory.py (`create(kind, name, claim)` registers the resource, then creates it)"

# Files that may spell a create: the helper, the two production deploy scripts (the same set test_cf_inventory.CREATE_ALLOWED holds), the production wrangler configs, the release workflows, tests, and prose.
ALLOWED = re.compile(
    r"\A(?:"
    r"\.ci/rediacc_ci/housekeeping/cf_inventory\.py"
    r"|\.ci/rediacc_ci/deploy/deploy_www\.py"
    r"|\.ci/rediacc_ci/ops/d1_relocate\.py"
    r"|\.ci/rediacc_ci/tests/.*"
    r"|\.github/workflows/cd-[^/]*\.ya?ml"
    r"|\.claude/.*"
    r"|agent/.*"
    r"|docs/.*"
    r"|.*\.md"
    r")\Z"
)
# A file that runs: only these can spell a create that executes. A wrangler config is judged for a Worker name instead.
CODE = re.compile(r"\.(?:py|ts|tsx|js|mjs|cjs|sh|bash|ya?ml)\Z|\A(?:.*/)?run\.sh\Z")
WRANGLER = re.compile(r"(?:\A|/)wrangler[^/]*\.toml\Z")

_Q = "[\"']"
# The prose or shell spelling, and the argv-list spelling a Python or TypeScript call site builds.
CLI_CREATE = re.compile(r"\b(?:d1|queues)[ \t]+create\b|\br2[ \t]+bucket[ \t]+create\b")
ARGV_CREATE = re.compile(
    "|".join(
        r"[ \t]*,[ \t]*".join(_Q + word + _Q for word in words)
        for words in (("d1", "create"), ("r2", "bucket", "create"), ("queues", "create"))
    )
)
# A Cloudflare create API call: the API host or account path, a resource collection, and a creating verb, all in the added text.
API_HOST = re.compile(r"api\.cloudflare\.com|/client/v4/accounts")
# The collection itself (a POST there creates one) or one Worker script (a PUT there uploads it), never a path below either: `/d1/database/<id>/query`, an R2 object or a KV value is a call on a resource that already exists.
API_COLLECTION = re.compile(
    r"/(?:d1/database|r2/buckets|queues|storage/kv/namespaces|workers/scripts/[^/\s\"'`?]+)"
    r"(?=[\"'`?\s)]|\Z)",
    re.MULTILINE,
)
API_VERB = re.compile(
    r"-X[ \t]*(?:POST|PUT)\b|\.(?:post|put)\(|\bmethod\b[^\n]{0,12}[\"'](?:POST|PUT)[\"']|\b(?:POST|PUT)[ \t]+https?://",
    re.IGNORECASE,
)
WORKER_NAME = re.compile(r"^[ \t]*name[ \t]*=[ \t]*[\"'][^\"'\n]+[\"']", re.MULTILINE)


def relative(absolute):
    """The checkout-relative path of ABSOLUTE under the nearest checkout holding the inventory, or None outside one."""
    root = rows.find_root(absolute)
    if root is None:
        return None
    return os.path.relpath(os.path.realpath(absolute), os.path.realpath(root)).replace("\\", "/")


def subject(rel):
    """The kind of REL: `code` for a file whose added text can run a create, `wrangler` for a Worker config outside the production deploy files, or None for a file this guard never judges."""
    if ALLOWED.match(rel):
        return None
    if WRANGLER.search(rel):
        return None if rows.CONFIG.match(rel) else "wrangler"
    return "code" if CODE.search(rel) else None


def added_lines(before, after):
    """The lines of AFTER that BEFORE does not hold, as one text: a rewrite that keeps a carried line adds nothing."""
    carried = set((before or "").splitlines())
    return "\n".join(line for line in (after or "").splitlines() if line not in carried)


def finding(kind, added):
    """The first create form ADDED holds for a file of KIND, as a short name, or None."""
    if kind == "wrangler":
        return "a new Worker name in a wrangler config" if WORKER_NAME.search(added) else None
    if CLI_CREATE.search(added) or ARGV_CREATE.search(added):
        return "a wrangler d1, r2 bucket or queues create"
    if API_HOST.search(added) and API_COLLECTION.search(added) and API_VERB.search(added):
        return "a Cloudflare create API call"
    return None
