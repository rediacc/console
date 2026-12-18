"""What counts as a Cloudflare resource create outside the helper, shared by block_cf_create_outside_inventory (pre-edit) and block_cf_create_outside_inventory_shell (pre-bash) (agent/plans/PLAN-cloud-inventory.md, INV5).

Self-contained on purpose: a hook call imports no `.ci` module. The sanctioned places are `.ci/rediacc_ci/housekeeping/cf_inventory.py` (`create(kind, name, claim)` registers first and creates second) and the production deploy files below; every other file that adds a create form is a test, drill or lab creating a resource nothing owns.
"""

import collections
import os
import re

from rediacc_hooks.guards import _deploy_rows as rows

PLAN = "agent/plans/PLAN-cloud-inventory.md (INV5)"
HELPER = ".ci/rediacc_ci/housekeeping/cf_inventory.py (`create(kind, name, claim)` registers the resource, then creates it)"

# Files that may spell a create: the helper, the two production deploy scripts (the same set test_cf_inventory.CREATE_ALLOWED holds), the release workflows, the gate's tests, this guard pair with its suites and the hook tests (their rows spell the forms they refuse), and prose. The production wrangler configs are exempted in `subject` through `_deploy_rows.CONFIG`, not here. A directory is never allowed whole: a drill or script under `.claude/`, `agent/` or `docs/` runs like any other (review 0c5146da.1, 0c5146da.6).
ALLOWED = re.compile(
    r"\A(?:"
    r"\.ci/rediacc_ci/housekeeping/cf_inventory\.py"
    r"|\.ci/rediacc_ci/deploy/deploy_www\.py"
    r"|\.ci/rediacc_ci/ops/d1_relocate\.py"
    r"|\.ci/rediacc_ci/tests/.*"
    r"|\.github/workflows/cd-[^/]*\.ya?ml"
    r"|\.claude/rediacc_hooks/guards/(?:_cf_create|(?:test-)?block_cf_create_outside_inventory(?:_shell)?)\.py"
    r"|\.claude/rediacc_hooks/tests/.*"
    r"|.*\.md"
    r")\Z"
)
# A file that runs or holds a command that runs: a package.json script, a TOML task, a PowerShell or batch script, a Makefile recipe and a Dockerfile RUN spell a create as well as a script does (review 0c5146da.4). A wrangler config is judged for a Worker name instead.
CODE = re.compile(
    r"\.(?:py|ts|tsx|js|mjs|cjs|sh|bash|ya?ml|jsonc?|toml|ps1|psm1|bat|cmd|mk)\Z"
    r"|(?:\A|/)(?:run\.sh|Makefile|GNUmakefile|Dockerfile[^/]*)\Z"
)
# A wrangler config in TOML or JSON(C): all three spell a Worker name (review 05fb6ea3.1).
WRANGLER = re.compile(r"(?:\A|/)wrangler[^/]*\.(?:toml|jsonc?)\Z")

_Q = "[\"']"
# The prose or shell spelling, and the argv-list spelling a Python or TypeScript call site builds, on one line or one word per line as a formatter lays a long list out (review 0c5146da.2).
CLI_CREATE = re.compile(r"\b(?:d1|queues)[ \t]+create\b|\br2[ \t]+bucket[ \t]+create\b")
ARGV_CREATE = re.compile(
    "|".join(
        r"\s*,\s*".join(_Q + word + _Q for word in words)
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
# The verb as curl (`-X POST`, `--request POST`), a client method (`.post(`), a generic request call (`requests.request("POST", ...)`), a `method` option or a raw request line spells it (review 0c5146da.3).
API_VERB = re.compile(
    r"-X[ \t]*[\"']?(?:POST|PUT)\b|--request(?:[ \t]+|=)[\"']?(?:POST|PUT)\b|\.(?:post|put)\("
    r"|\brequest\([ \t]*[\"'](?:POST|PUT)[\"']"
    r"|\bmethod\b[^\n]{0,12}[\"'](?:POST|PUT)[\"']|\b(?:POST|PUT)[ \t]+https?://",
    re.IGNORECASE,
)
# A TOML `name = "..."` at a line start, or a JSON(C) `"name": "..."` at a line start or after `{` or `,`, so a one-line
# `{"name": "lab-worker"}` is judged too (review 1000ab39.1).
WORKER_NAME = re.compile(
    r"^[ \t]*name[ \t]*=[ \t]*[\"'][^\"'\n]+[\"']"
    r"|(?:^|[{,])[ \t]*[\"']name[\"'][ \t]*:[ \t]*[\"'][^\"'\n]+[\"']",
    re.MULTILINE,
)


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
    """The lines of AFTER that BEFORE does not hold, as one text: a rewrite that keeps a carried line adds nothing, and a line is carried only as many times as BEFORE holds it, so a second copy of a carried create is added (review 0c5146da.5)."""
    carried = collections.Counter((before or "").splitlines())
    added = []
    for line in (after or "").splitlines():
        if carried[line] > 0:
            carried[line] -= 1
        else:
            added.append(line)
    return "\n".join(added)


def _carried(path):
    """The text the file at PATH already holds, or "" when it cannot be read."""
    try:
        with open(path, encoding="utf-8") as fh:
            return fh.read()
    except (OSError, UnicodeDecodeError):
        return ""


def _written(write, cmd):
    """The text WRITE's own run hands the file: its words as typed and as bash expands them, and the text fed to it (a heredoc, a piped producer). A create another run of the command only RUNS is no text this write lands (review 0c5146da.7); a record with no run falls back to the whole command CMD."""
    run = write.run
    if run is None:
        return cmd
    parts = [" ".join(run.argv or ())]
    if run.xargv is not None and list(run.xargv) != list(run.argv or ()):
        parts.append(" ".join(run.xargv))
    if run.feed:
        parts.append(run.feed)
    return "\n".join(parts)


def shell_added(write, cmd):
    """The text a shell WRITE record (`shellscan.Write`) of command CMD adds to its file: the run's own text less the lines the file already holds. An append keeps the file, so every line it writes is added, a copy of a carried one included."""
    return added_lines("" if write.append else _carried(write.path), _written(write, cmd))


# The wrangler verbs that create nothing in the cloud: `dev` runs the Worker locally (unless it reaches Cloudflare with `--remote`), `types` generates a .d.ts and `whoami` reads the login. A scratch config's Worker name is a name only a deploy or a remote dev run would create.
LOCAL_VERBS = frozenset({"dev", "types", "whoami"})


def _remote_flag(arg):
    return arg in ("--remote", "-r") or arg.startswith("--remote=")


def local_wrangler(runs):
    """True when the command runs wrangler and every wrangler run is a local verb with no `--remote` flag, so a scratch config it writes names no cloud resource. A `wrangler` run whose first word is not a bare verb (`wrangler --config x dev`) is not read as local, and a command with no wrangler run is not local."""
    seen = 0
    for run in runs:
        base = run.name.rsplit("/", 1)[-1].split("@", 1)[0]
        if base != "wrangler":
            continue
        argv = list(run.argv or ())
        if not argv or argv[0] not in LOCAL_VERBS or any(_remote_flag(a) for a in argv):
            return False
        seen += 1
    return seen > 0


def finding(kind, added):
    """The first create form ADDED holds for a file of KIND, as a short name, or None."""
    if kind == "wrangler":
        return "a new Worker name in a wrangler config" if WORKER_NAME.search(added) else None
    if CLI_CREATE.search(added) or ARGV_CREATE.search(added):
        return "a wrangler d1, r2 bucket or queues create"
    if API_HOST.search(added) and API_COLLECTION.search(added) and API_VERB.search(added):
        return "a Cloudflare create API call"
    return None
