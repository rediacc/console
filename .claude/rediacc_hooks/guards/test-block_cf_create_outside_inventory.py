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


def shell(cmd):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": str(WORLD)}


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
