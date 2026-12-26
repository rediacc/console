"""What counts as a Cloudflare resource create outside the helper, shared by block_cf_create_outside_inventory (pre-edit) and block_cf_create_outside_inventory_shell (pre-bash) (agent/plans/PLAN-cloud-inventory.md, INV5).

Self-contained on purpose: a hook call imports no `.ci` module. The sanctioned places are `.ci/rediacc_ci/housekeeping/cf_inventory.py` (`create(kind, name, claim)` registers first and creates second) and the production deploy files below; every other file that adds a create form is a test, drill or lab creating a resource nothing owns.
"""

import collections
import os
import re
import tempfile

from rediacc_hooks import shellscan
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


def _local_run(argv):
    """True when the wrangler run with ARGV (the words after `wrangler`) touches no Cloudflare account: a bare local verb, or `d1 execute` and `d1 migrations apply` with an explicit `--local` (they then act on the SQLite file under `.wrangler/state` or `--persist-to`). A `--remote` flag, a first word that is no bare verb (`wrangler --config x dev`) and every other verb (`deploy`, `d1 create`, `d1 execute` with no `--local`) make it a run that may reach the account."""
    if not argv or any(_remote_flag(a) for a in argv):
        return False
    if argv[0] in LOCAL_VERBS:
        return True
    if argv[0] != "d1" or "--local" not in argv:
        return False
    return argv[1:2] == ["execute"] or argv[1:3] == ["migrations", "apply"]


def wrangler_runs(runs):
    """One bool per wrangler run among RUNS, in order: True for a run that touches no Cloudflare account (`_local_run`). Empty when the command runs no wrangler."""
    return [
        _local_run(list(run.argv or ()))
        for run in runs
        if run.name.rsplit("/", 1)[-1].split("@", 1)[0] == "wrangler"
    ]


# A standalone `wrangler` in the command's text, read with its quotes and backslashes removed (`pnpm w\rangler` and `pnpm "wr"angler` are the word the shell runs): a run the walk does not lift as a wrangler run (`pnpm wrangler deploy`, `yarn wrangler`, `bunx wrangler`, `node .../wrangler.js`) is still one mention. A config file name (`wrangler.toml`, `wrangler.bench-eu.toml`, `wrangler.jsonc`) and a longer word (`wrangler-lab`) are none. A `wrangler/` directory segment is one, on purpose: `node_modules/wrangler/bin/wrangler.js` must count, and an over-refusal costs a rewrite where an under-refusal costs an unowned Worker.
_WRANGLER_WORD = re.compile(r"(?<![\w-])wrangler(?![\w-]|[\w.-]*\.(?:toml|jsonc?)\b)")
_SPELLING = re.compile(r"[\\'\"]")


def only_local_wrangler(cmd, runs):
    """True when every `wrangler` the command spells is a walked run that touches no Cloudflare account (`_local_run`), and vacuously when it spells none. A mention the walk did not lift as a run (`pnpm wrangler deploy`) cannot be judged local, so it makes this False. Not read: a name built from parts at run time (`W=wrang; pnpm ${W}ler deploy`) and a deploy hidden in a package script (`npm run deploy`). A whole name held in a variable (`W=wrangler; pnpm $W deploy`) is read, since the assignment spells the word."""
    flags = wrangler_runs(runs)
    return all(flags) and len(_WRANGLER_WORD.findall(_SPELLING.sub("", cmd))) <= len(flags)


# THE TEMP DIRECTORY A COMMAND MAKES IS NO FILE OF THE CHECKOUT. `T=$(mktemp -d); cat > $T/wrangler.toml` was refused as a new Worker name in `private/account/$T/wrangler.toml` (2026-12-20): the walk places the typed word `$T/wrangler.toml` under the cwd, a path no checkout holds, and `relative` read it as a tracked scratch config. A write whose first expanded path segment is a variable every assignment of which is a temp directory, or a `$(mktemp -d)` itself, lands outside the checkout like the literal `/tmp/x/wrangler.toml` always did.
# A temp value: `$(mktemp)` (or its backtick form) with flags that keep it under the system temp dir (no `-p`, no `--tmpdir=DIR`, a template only after `-t`), or a literal path under a system temp root, each optionally followed by plain segments (no `.` or `..`, which could climb out of it).
TEMP_ROOTS = ("/tmp", "/var/tmp", "/dev/shm")
_SEGMENT = r"/(?!\.{1,2}(?![\w.@+-]))[\w.@+-]+"
_MKTEMP = r"(?:\$\([ \t]*|`[ \t]*)mktemp(?:[ \t]+(?:-[dqu]+|--directory|--quiet))*(?:[ \t]+-t[ \t]+[\w.-]+)?[ \t]*[)`]"
_TEMP_VALUE = re.compile(
    r"([\"']?)(?:%s|/(?:tmp|var/tmp|dev/shm)(?![\w.@+-]))(?:%s)*/?\1(?=[\s;&|)<>]|\Z)"
    % (_MKTEMP, _SEGMENT)
)
_VARIABLE = re.compile(r"\$(?:\{([A-Za-z_]\w*)\}|([A-Za-z_]\w*))\Z")
# A command that assigns TMPDIR moves where `mktemp` lands.
_TMPDIR_ASSIGNED = re.compile(r"(?<![\w$])TMPDIR\+?=|\$\{TMPDIR:?=")


def _literal_temp(value):
    """True when VALUE is an absolute path under a system temp root, with no `..` part."""
    roots = (*TEMP_ROOTS, tempfile.gettempdir())
    if not value.startswith("/") or ".." in value.split("/"):
        return False
    path = os.path.normpath(value)
    return any(path == root or path.startswith(root.rstrip("/") + "/") for root in roots)


def _only_temp_values(name, cmd):
    """True when the command gives NAME a value, and every `NAME=value` it spells is a temp value. A `NAME+=` append keeps a value the command may not hold (`T+=/tmp/x` on a `T` from outside), and a TMPDIR the command assigns moves where `mktemp` lands; both make it False. A value `read`, `for`, `printf -v`, `source`, `eval` or a function sets is `shellscan._CLOBBERED` and never reaches here."""
    given = list(re.finditer(r"(?<![\w$])%s(\+?)=" % re.escape(name), cmd))
    if not given or any(m.group(1) for m in given):
        return False
    moved = _TMPDIR_ASSIGNED.search(cmd) is not None
    values = [_TEMP_VALUE.match(cmd, m.end()) for m in given]
    return all(v is not None and not (moved and "mktemp" in v.group(0)) for v in values)


def _temp_variable(name, cmd, run):
    """True when the variable NAME names a temp directory where RUN (the run that writes) reads it: the walk knows its value and it is under a temp root, or the walk cannot evaluate it (`T=$(mktemp -d)`) and every assignment in CMD is a temp value."""
    held = (getattr(run, "vars", None) or {}).get(name)
    if held is None or not isinstance(held[0], str) or shellscan._CLOBBERED in held[0]:
        return False
    if shellscan._UNRESOLVED not in held[0]:
        return _literal_temp(held[0])
    return _only_temp_values(name, cmd)


def temp_rooted(write, cmd, cwd):
    """True when WRITE, a `shellscan.Write` of command CMD run from CWD, lands under a temp directory the command names with an expansion. The first path part under CWD must be that expansion, because `tools/$T` is a directory of the checkout whatever `$T` holds: `$T` or `${T}` for a variable `_temp_variable` proves, or a `$(mktemp -d)` the walk could not evaluate (`cd "$(mktemp -d)"`, then a relative write)."""
    base = os.path.normpath(cwd).rstrip("/") + "/"
    if not write.path.startswith(base):
        return False
    root = write.path[len(base) :].split("/")[0]
    named = _VARIABLE.match(root)
    if named:
        return _temp_variable(named.group(1) or named.group(2), cmd, write.run)
    made = _TEMP_VALUE.fullmatch(root)
    return made is not None and not _TMPDIR_ASSIGNED.search(cmd)


def exempt(kind, write, cmd, runs, cwd):
    """True when WRITE (a `shellscan.Write` of CMD run from CWD, whose walked runs are RUNS) of KIND needs no verdict. A Worker name in a wrangler config is admitted when the command runs wrangler and every wrangler it spells is local (`only_local_wrangler`): it creates nothing in the cloud, and with no wrangler run at all it stays judged. A write that lands under a temp directory (`temp_rooted`) is no tracked file, so it is judged only for a Worker name beside a wrangler that may reach the account (`deploy`, `d1 create`, `--remote`, or a run the walk cannot read)."""
    local = only_local_wrangler(cmd, runs)
    if kind == "wrangler" and local and wrangler_runs(runs):
        return True
    return temp_rooted(write, cmd, cwd) and (kind != "wrangler" or local)


def finding(kind, added):
    """The first create form ADDED holds for a file of KIND, as a short name, or None."""
    if kind == "wrangler":
        return "a new Worker name in a wrangler config" if WORKER_NAME.search(added) else None
    if CLI_CREATE.search(added) or ARGV_CREATE.search(added):
        return "a wrangler d1, r2 bucket or queues create"
    if API_HOST.search(added) and API_COLLECTION.search(added) and API_VERB.search(added):
        return "a Cloudflare create API call"
    return None
