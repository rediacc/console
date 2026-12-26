#!/usr/bin/env python3
"""Control harness for block_cf_create_outside_inventory (and, through `SHELL`, its shell half block_cf_create_outside_inventory_shell): agent/plans/PLAN-cloud-inventory.md INV5.

THE WORLD is a scratch checkout holding `.ci/config/cloud-inventory.json` (only its presence marks the checkout), a drill file that already spells one create, the helper `cf_inventory.py`, a production wrangler config and a scratch wrangler config. Every edit case names a file in it; every shell case runs with it as `cwd`.

Both directions, a floor of four each way, then each guard's DEFECT is planted in-process and at least one case must turn: a deny for each create form in a drill file (`wrangler d1 create`, `r2 bucket create`, `queues create`, the argv-list spelling, a Cloudflare create API call) and for a new Worker name in a scratch wrangler config; an allow for the same text in cf_inventory.py, in a test, in prose, a production wrangler config edit, a create the file already carried, and an unrelated edit.

    test-block_cf_create_outside_inventory.py
"""

import atexit
import pathlib
import shutil
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _edit_suite
from rediacc_hooks.wellknown import CF_API_BASE

_ = _hookpath
CF = CF_API_BASE
WORLD = pathlib.Path(tempfile.mkdtemp(prefix="test-cf-create-"))
atexit.register(shutil.rmtree, str(WORLD), True)

DRILL = ".ci/rediacc_ci/drills/lab_probe.py"
DRILL_CREATE = 'run("npx wrangler d1 create carried-db")'
DRILL_TEXT = "def go(run):\n    %s\n" % DRILL_CREATE
HELPER = ".ci/rediacc_ci/housekeeping/cf_inventory.py"
PROD = "workers/account/wrangler.toml"
PROD_TEXT = 'name = "account"\n'
SCRATCH = ".ci/rediacc_ci/drills/fixtures/wrangler.toml"
SCRATCH_TEXT = 'main = "src/index.ts"\n'
FILES = {
    ".ci/config/cloud-inventory.json": "{}\n",
    DRILL: DRILL_TEXT,
    HELPER: "# helper\n",
    PROD: PROD_TEXT,
    SCRATCH: SCRATCH_TEXT,
    "private/account/wrangler.toml": PROD_TEXT,
    "tools/notes.md": "notes\n",
}
for rel, text in FILES.items():
    target = WORLD / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")


def write(rel, content):
    return {"tool_name": "Write", "tool_input": {"file_path": str(WORLD / rel), "content": content}}


def edit(rel, old, new):
    return {
        "tool_name": "Edit",
        "tool_input": {"file_path": str(WORLD / rel), "old_string": old, "new_string": new},
    }


D1 = 'def go(run):\n    run("npx wrangler d1 create drill-db-1")\n'
BUCKET = "run: npx wrangler r2 bucket create drill-bucket-1\n"
QUEUE = "wrangler queues create drill-queue-1\n"
ARGV = 'argv = [*wrangler.ARGV, "r2", "bucket", "create", name]\n'
API = 'import requests\nrequests.post("' + CF + '/accounts/%s/d1/database", json={})\n'
API_CURL = "curl -X POST " + CF + "/accounts/$ACCT/r2/buckets -d '{}'\n"
API_READ = 'import requests\nrequests.get("' + CF + '/accounts/%s/d1/database")\n'
API_QUERY = 'import requests\nrequests.post(f"' + CF + '/accounts/{a}/d1/database/{db}/query")\n'
API_OBJECT = "curl -X PUT " + CF + "/accounts/$A/r2/buckets/b/objects/k\n"
API_WORKER = "curl -X PUT " + CF + "/accounts/$A/workers/scripts/lab-w\n"
# Review 0c5146da.2: the argv list one word per line, as ruff and biome lay a long one out.
ARGV_LINES = 'argv = [\n    *wrangler.ARGV,\n    "d1",\n    "create",\n    name,\n]\n'
# Review 0c5146da.3: the generic request call and curl's long option.
API_REQUEST = 'import requests\nrequests.request("POST", f"' + CF + '/accounts/{a}/queues")\n'
API_LONG = 'curl --request POST "' + CF + '/accounts/$A/storage/kv/namespaces"\n'
API_LONG_GET = 'curl --request GET "' + CF + '/accounts/$A/storage/kv/namespaces"\n'

CASES = [
    # --- refused ---
    ("wrangler d1 create in a drill file", write(".ci/rediacc_ci/drills/new.py", D1), True),
    ("r2 bucket create in a workflow", write(".github/workflows/lab.yml", BUCKET), True),
    ("queues create in a shell script", write("scripts/lab-setup.sh", QUEUE), True),
    ("the argv-list spelling in a drill file", write(".ci/rediacc_ci/drills/argv.py", ARGV), True),
    ("a Cloudflare create API call in a drill", write(".ci/rediacc_ci/drills/api.py", API), True),
    ("a curl POST to the Cloudflare API", write("scripts/api.sh", API_CURL), True),
    ("a Worker script upload through the API", write("scripts/w.sh", API_WORKER), True),
    (
        "a create added to a drill file that carries another",
        edit(DRILL, DRILL_CREATE, DRILL_CREATE + '\n    run("npx wrangler queues create q-2")'),
        True,
    ),
    (
        "a new Worker name in a scratch wrangler config",
        write(SCRATCH, 'name = "lab-worker"\n'),
        True,
    ),
    (
        "a new scratch wrangler config with a name",
        write(".ci/rediacc_ci/drills/fixtures/wrangler.lab.toml", 'name = "lab-2"\n'),
        True,
    ),
    # Review 05fb6ea3.1: a JSON(C) wrangler config spells its Worker name as `"name": "..."`.
    (
        "a new Worker name in a scratch wrangler.jsonc",
        write(".ci/rediacc_ci/drills/fixtures/wrangler.jsonc", '{\n  "name": "lab-worker"\n}\n'),
        True,
    ),
    # Review 1000ab39.1: a one-line JSON(C) config puts the name after `{` or `,`, not at a line start.
    (
        "a new Worker name in a one-line scratch wrangler.jsonc",
        write(".ci/rediacc_ci/drills/fixtures/wrangler.one.jsonc", '{"name": "lab-worker"}\n'),
        True,
    ),
    (
        "a later key of a one-line scratch wrangler.jsonc",
        write(
            ".ci/rediacc_ci/drills/fixtures/wrangler.two.jsonc",
            '{"main": "src/index.ts", "name": "lab-worker"}\n',
        ),
        True,
    ),
    # Review 0c5146da.1: no directory is allowed whole, so a drill or script under .claude/, agent/ or docs/ is judged.
    (
        "a create in a hook drill under .claude/",
        write(".claude/rediacc_hooks/drills/lab.py", D1),
        True,
    ),
    ("a create in a script under agent/", write("agent/scripts/lab.sh", QUEUE), True),
    ("a create in an example under docs/", write("docs/examples/lab.py", D1), True),
    ("the argv list one word per line", write(".ci/rediacc_ci/drills/argv2.py", ARGV_LINES), True),
    (
        "a requests.request POST to the API",
        write(".ci/rediacc_ci/drills/api3.py", API_REQUEST),
        True,
    ),
    ("a curl --request POST to the API", write("scripts/api-long.sh", API_LONG), True),
    # Review 0c5146da.4: a package.json script, a TOML task, a PowerShell script and a Makefile recipe run as well.
    (
        "a create in a package.json script",
        write("tools/lab/package.json", '{"scripts": {"lab": "wrangler d1 create lab-db"}}\n'),
        True,
    ),
    (
        "a create in a TOML task",
        write("tools/tasks.toml", 'lab = "wrangler queues create q"\n'),
        True,
    ),
    ("a create in a PowerShell script", write("scripts/lab.ps1", BUCKET), True),
    ("a create in a Makefile recipe", write("tools/Makefile", "lab:\n\t" + QUEUE), True),
    # Review 0c5146da.5: a second copy of a carried create is added text.
    (
        "a second copy of the drill file's carried create",
        edit(DRILL, DRILL_CREATE, DRILL_CREATE + "\n    " + DRILL_CREATE),
        True,
    ),
    # --- allowed ---
    ("the same create in the helper", write(HELPER, D1), False),
    ("the same create in a hook test", write(".claude/rediacc_hooks/tests/test_lab.py", D1), False),
    ("the same create in prose under docs/", write("docs/lab.md", D1), False),
    ("a curl --request GET of the API", write("scripts/api-get.sh", API_LONG_GET), False),
    ("the same create in a test", write(".ci/rediacc_ci/tests/test_lab.py", D1), False),
    ("the same create in prose", write("tools/notes.md", "run wrangler d1 create x\n"), False),
    ("a production wrangler config edit", write(PROD, 'name = "account-renamed"\n'), False),
    (
        "the drill file's carried create respelled",
        edit(DRILL, "def go(run):", "def go(run):  # runs the lab"),
        False,
    ),
    ("a Cloudflare read call", write(".ci/rediacc_ci/drills/read.py", API_READ), False),
    ("a D1 query through the API", write(".ci/rediacc_ci/drills/q.py", API_QUERY), False),
    ("an R2 object upload through the API", write("scripts/obj.sh", API_OBJECT), False),
    ("a scratch wrangler config without a name", write(SCRATCH, SCRATCH_TEXT + "# note\n"), False),
    ("an unrelated edit", write("tools/other.py", "x = 1\n"), False),
    ("an Edit whose old_string is absent", edit(DRILL, "no such text", "x"), False),
]


def shell(cmd, sub=""):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": str(WORLD / sub)}


# A scratch wrangler config named by a variable the command points at a directory: the walk places the typed `$T/wrangler.toml` under the cwd, which is no file of the checkout.
NAME_LAB = 'name = "lab-worker"\n'


def temp_config(assign, run, name=NAME_LAB):
    """A command that assigns the directory variable with ASSIGN, writes a scratch config named NAME into `$T/wrangler.toml`, then runs RUN (empty for none)."""
    return "%s\ncat > $T/wrangler.toml <<'EOF'\n%sEOF\n%s" % (assign, name, run)


SHELL = [
    # --- refused ---
    (
        "a heredoc writing a d1 create into a drill file",
        shell("cat > .ci/rediacc_ci/drills/sh1.py <<'EOF'\n%sEOF" % D1),
        True,
    ),
    (
        "an appended r2 bucket create in a workflow",
        shell("printf '%s' >> .github/workflows/lab.yml" % BUCKET.strip()),
        True,
    ),
    (
        "a redirect of a queues create into a script",
        shell("echo 'npx wrangler queues create q9' > scripts/lab.sh"),
        True,
    ),
    (
        "a sed adding a create to the carried drill file",
        shell("sed -i 's/go(run):/go(run):\\n    run(\"wrangler d1 create other\")/' %s" % DRILL),
        True,
    ),
    (
        "a tee of a Cloudflare create API call",
        shell("printf '%s' | tee .ci/rediacc_ci/drills/api2.py" % API_CURL.strip()),
        True,
    ),
    (
        "a heredoc writing a new Worker name into a scratch config",
        shell("cat > %s <<'EOF'\nname = \"lab-worker\"\nEOF" % SCRATCH),
        True,
    ),
    (
        "an appended copy of the drill file's carried create",
        shell("echo '    %s' >> %s" % (DRILL_CREATE, DRILL)),
        True,
    ),
    (
        "a redirect of a create into a script under .claude/",
        shell("echo 'npx wrangler d1 create x' > .claude/rediacc_hooks/drills/lab.sh"),
        True,
    ),
    (
        "a scratch config name beside wrangler deploy",
        shell(
            "cat > %s <<'EOF'\nname = \"lab-worker\"\nEOF\nnpx wrangler deploy --config %s"
            % (SCRATCH, SCRATCH)
        ),
        True,
    ),
    (
        "a scratch config name beside wrangler dev --remote",
        shell(
            "cat > %s <<'EOF'\nname = \"lab-worker\"\nEOF\nnpx wrangler dev --remote --config %s"
            % (SCRATCH, SCRATCH)
        ),
        True,
    ),
    (
        "a scratch config name beside a local dev and a deploy",
        shell(
            "cat > %s <<'EOF'\nname = \"lab-worker\"\nEOF\nnpx wrangler dev --config %s && npx wrangler deploy"
            % (SCRATCH, SCRATCH)
        ),
        True,
    ),
    (
        "a create in a script beside a local wrangler dev",
        shell("echo 'npx wrangler d1 create x' > scripts/lab.sh && npx wrangler dev"),
        True,
    ),
    # The remote and the create forms of d1 are no local run: a scratch config name beside one still refuses.
    (
        "a scratch config name beside a remote d1 execute",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler d1 execute DB --remote --config %s"
            % (SCRATCH, NAME_LAB, SCRATCH)
        ),
        True,
    ),
    (
        "a scratch config name beside a d1 execute that names no side",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler d1 execute DB --config %s"
            % (SCRATCH, NAME_LAB, SCRATCH)
        ),
        True,
    ),
    (
        "a scratch config name beside a d1 execute naming both sides",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler d1 execute DB --local --remote --config %s"
            % (SCRATCH, NAME_LAB, SCRATCH)
        ),
        True,
    ),
    (
        "a scratch config name beside a local d1 execute and a d1 create",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler d1 execute DB --local && npx wrangler d1 create lab-db"
            % (SCRATCH, NAME_LAB)
        ),
        True,
    ),
    (
        "a scratch config name beside a d1 create naming --local",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler d1 create lab-db --local --config %s"
            % (SCRATCH, NAME_LAB, SCRATCH)
        ),
        True,
    ),
    # Review 404cba36.1: a quoted or backslash-split spelling is the same word to the shell.
    (
        "a temp config name beside a backslash-split pnpm wrangler deploy",
        shell(temp_config("T=$(mktemp -d)", "pnpm w\\rangler deploy --config $T/wrangler.toml")),
        True,
    ),
    (
        "a temp config name beside a quote-split pnpm wrangler deploy",
        shell(
            temp_config("T=$(mktemp -d)", 'pnpm "wr"\'\'"angler" deploy --config $T/wrangler.toml')
        ),
        True,
    ),
    # Review 7946b431.1: a whole name held in a variable is spelled by its assignment, so it is a mention the walk did not lift.
    (
        "a temp config name beside a pnpm deploy through a variable holding wrangler",
        shell(
            temp_config("T=$(mktemp -d)", "W=wrangler; pnpm $W deploy --config $T/wrangler.toml")
        ),
        True,
    ),
    # Review 58160dc2.1: a run the walk does not lift as a wrangler run (a package runner's, or node's) is no local run.
    (
        "a temp config name beside a pnpm wrangler deploy",
        shell(temp_config("T=$(mktemp -d)", "pnpm wrangler deploy --config $T/wrangler.toml")),
        True,
    ),
    (
        "a temp config name beside a node-run wrangler.js deploy",
        shell(
            temp_config(
                "T=$(mktemp -d)",
                "node node_modules/wrangler/bin/wrangler.js deploy --config $T/wrangler.toml",
            )
        ),
        True,
    ),
    (
        "a scratch config name beside a local dev and a pnpm wrangler deploy",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler dev --config %s && pnpm wrangler deploy"
            % (SCRATCH, NAME_LAB, SCRATCH)
        ),
        True,
    ),
    # A directory variable proves the write is outside the checkout only when every assignment of it is a temp directory.
    (
        "a temp config name beside wrangler deploy",
        shell(temp_config("T=$(mktemp -d)", "npx wrangler deploy --config $T/wrangler.toml")),
        True,
    ),
    (
        "a temp config name beside a local d1 execute and a deploy",
        shell(
            temp_config(
                "T=$(mktemp -d)",
                "npx wrangler d1 execute DB --local --config $T/wrangler.toml && npx wrangler deploy",
            )
        ),
        True,
    ),
    (
        "a config name under a variable that is a tracked directory",
        shell(temp_config("T=tools/lab", "")),
        True,
    ),
    (
        "a config name under a variable nothing in the command assigns",
        shell(temp_config("true", "")),
        True,
    ),
    (
        "a config name under a variable reassigned to a tracked directory",
        shell(temp_config("T=$(mktemp -d)\nT=tools/lab", "")),
        True,
    ),
    (
        "a config name under a variable that an append can walk out of the temp dir",
        shell(temp_config("T=$(mktemp -d)\nT+=/../../tools", "")),
        True,
    ),
    (
        "a config name under a variable that is only appended to",
        shell(temp_config("T+=/tmp/lab", "")),
        True,
    ),
    (
        "a config name under a temp variable a read rebinds",
        shell(temp_config("T=$(mktemp -d)\nread T < tools/notes.md", "")),
        True,
    ),
    (
        "a config name under a variable a sourced file may set",
        shell(temp_config("T=$(mktemp -d)\nsource tools/env.sh", "")),
        True,
    ),
    (
        "a config name under a mktemp that creates in a tracked directory",
        shell(temp_config("T=$(mktemp -d -p tools)", "")),
        True,
    ),
    (
        "a config name under a mktemp template that creates in the cwd",
        shell(temp_config("T=$(mktemp -d labXXXX)", "")),
        True,
    ),
    (
        "a config name under a mktemp whose TMPDIR the command moves into the checkout",
        shell(temp_config("TMPDIR=tools\nT=$(mktemp -d)", "")),
        True,
    ),
    (
        "a config name under a cd into a mktemp that creates in a tracked directory",
        shell("cd \"$(mktemp -d -p tools)\" && cat > wrangler.toml <<'EOF'\n%sEOF" % NAME_LAB),
        True,
    ),
    (
        "a config name under a tracked directory that holds a temp variable",
        shell("T=$(mktemp -d)\ncat > tools/$T/wrangler.toml <<'EOF'\n%sEOF" % NAME_LAB),
        True,
    ),
    # The path is outside the cwd (`private/account`), and `tools/fixtures1/` is as long as it, so a slice by the cwd's length lands on `$T`.
    (
        "a config name under a temp variable inside a tracked directory above the cwd",
        shell(
            "T=$(mktemp -d)\ncat > ../../tools/fixtures1/$T/wrangler.toml <<'EOF'\n%sEOF"
            % NAME_LAB,
            sub="private/account",
        ),
        True,
    ),
    (
        "a config name under a variable that climbs out of the temp dir",
        shell(temp_config("T=$(mktemp -d)/../../tools", "")),
        True,
    ),
    (
        "a config name under a variable that climbs out of /tmp",
        shell(temp_config("T=/tmp/../tools", "")),
        True,
    ),
    (
        "a config name under a variable that names a sibling of /tmp",
        shell(temp_config("T=/tmpx/lab", "")),
        True,
    ),
    (
        "a config name under a variable that is a tracked directory, run from private/account",
        shell(temp_config("T=tools/lab", ""), sub="private/account"),
        True,
    ),
    # --- allowed ---
    (
        "a scratch config name beside a local wrangler dev",
        shell(
            "cat > %s <<'EOF'\nname = \"lab-worker\"\nEOF\nnpx wrangler dev --config %s"
            % (SCRATCH, SCRATCH)
        ),
        False,
    ),
    (
        "a scratch config name beside wrangler types",
        shell("cat > %s <<'EOF'\nname = \"lab-worker\"\nEOF\nnpx wrangler types" % SCRATCH),
        False,
    ),
    # A wrangler d1 run with --local touches no Cloudflare account, so a scratch config name beside one creates nothing.
    (
        "a scratch config name beside a local d1 execute",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler d1 execute DB --local --config %s --command 'select 1'"
            % (SCRATCH, NAME_LAB, SCRATCH)
        ),
        False,
    ),
    (
        "a scratch config name beside a local d1 migrations apply",
        shell(
            "cat > %s <<'EOF'\n%sEOF\nnpx wrangler d1 migrations apply DB --local --config %s"
            % (SCRATCH, NAME_LAB, SCRATCH)
        ),
        False,
    ),
    # The reported refusal: a config copied into a mktemp directory, a local d1 run from private/account.
    (
        "a mktemp config name beside a local d1 migrations apply, run from private/account",
        shell(
            temp_config(
                "T=$(mktemp -d)",
                "npx wrangler d1 migrations apply DB --local --config $T/wrangler.toml --persist-to $T",
            ),
            sub="private/account",
        ),
        False,
    ),
    # A committed config named in the command is no wrangler run: `wrangler.bench-eu.toml` is a file name.
    (
        "a mktemp config copied from a committed config, beside a local d1 migrations apply",
        shell(
            temp_config(
                "T=$(mktemp -d)\ncp wrangler.bench-eu.toml $T/wrangler.toml",
                "npx wrangler d1 migrations apply DB --local --config $T/wrangler.toml --persist-to $T",
            ),
            sub="private/account",
        ),
        False,
    ),
    # Review 404cba36.3: a `.jsonc` config name and a longer word are no wrangler mention.
    (
        "a mktemp config copied from a committed jsonc config, beside a local d1 execute",
        shell(
            temp_config(
                "T=$(mktemp -d)\ncp wrangler.dev.jsonc $T/wrangler.jsonc",
                "npx wrangler d1 execute DB --local --config $T/wrangler.toml",
            )
        ),
        False,
    ),
    (
        "a mktemp config named wrangler-lab, beside a local d1 execute",
        shell(
            temp_config(
                "T=$(mktemp -d)",
                "npx wrangler d1 execute DB --local --config $T/wrangler.toml",
                name='name = "wrangler-lab"\n',
            )
        ),
        False,
    ),
    # No wrangler run in the command at all: the directory is outside the checkout, so no tracked config changes.
    (
        "a mktemp config name with no wrangler run in the command",
        shell(temp_config("T=$(mktemp -d)", "bash scripts/run-local-d1.sh $T")),
        False,
    ),
    (
        "a mktemp config name written from private/account with no wrangler run",
        shell(
            temp_config("T=$(mktemp -d)", "bash scripts/run-local-d1.sh $T"), sub="private/account"
        ),
        False,
    ),
    (
        "a braced and quoted mktemp variable",
        shell('T=$(mktemp -d) && printf \'name = "lab-worker"\\n\' > "${T}/wrangler.toml"'),
        False,
    ),
    (
        "a quoted mktemp variable",
        shell(temp_config('T="$(mktemp -d)"', "")),
        False,
    ),
    (
        "a backtick mktemp variable",
        shell(temp_config("T=`mktemp -d`", "")),
        False,
    ),
    (
        "a mktemp -t variable with a suffix directory",
        shell(temp_config("T=$(mktemp -d -t lab.XXXX)/sub", "")),
        False,
    ),
    (
        "a variable assigned a literal path under /tmp",
        shell(temp_config("T=/tmp/lab-d1", "")),
        False,
    ),
    (
        "a variable assigned twice, both temp directories",
        shell(temp_config("T=$(mktemp -d)\nT=/tmp/lab-d1", "")),
        False,
    ),
    (
        "a config name written after a cd into a mktemp directory",
        shell("cd \"$(mktemp -d)\" && cat > wrangler.toml <<'EOF'\n%sEOF" % NAME_LAB),
        False,
    ),
    (
        "a create form written into a script under a mktemp directory",
        shell("T=$(mktemp -d)\necho 'npx wrangler d1 create x' > $T/lab.sh"),
        False,
    ),
    # Review 0c5146da.7: the create is only RUN, by another run than the one that writes the script.
    (
        "an unrelated script write beside a run-only create",
        shell("echo 'echo ok' > scripts/lab.sh && npx wrangler d1 create run-only-db"),
        False,
    ),
    (
        "a heredoc writing the create into the helper",
        shell("cat > %s <<'EOF'\n%sEOF" % (HELPER, D1)),
        False,
    ),
    (
        "a heredoc writing the create into a test",
        shell("cat > .ci/rediacc_ci/tests/test_lab.py <<'EOF'\n%sEOF" % D1),
        False,
    ),
    (
        "a redirect writing the create into notes",
        shell("echo 'wrangler d1 create x' > tools/notes.md"),
        False,
    ),
    (
        "a heredoc editing a production wrangler config",
        shell("cat > %s <<'EOF'\nname = \"account-2\"\nEOF" % PROD),
        False,
    ),
    ("running a create without writing it", shell("npx wrangler d1 create run-only-db"), False),
    ("cat of the drill file", shell("cat %s" % DRILL), False),
    ("an unrelated redirect", shell("echo x > tools/other.txt"), False),
]


def main():
    total = _edit_suite.judge(
        "block_cf_create_outside_inventory", CASES, _edit_suite.Style(says="BLOCKED", width=60)
    )
    total += _edit_suite.judge(
        "block_cf_create_outside_inventory_shell",
        SHELL,
        _edit_suite.Style(says="BLOCKED", width=60, rc=True),
    )
    return _edit_suite.finish(total)


if __name__ == "__main__":
    sys.exit(main())
