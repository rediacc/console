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

_ = _hookpath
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
API = (
    "import requests\n"
    'requests.post("https://api.cloudflare.com/client/v4/accounts/%s/d1/database", json={})\n'
)
API_CURL = "curl -X POST https://api.cloudflare.com/client/v4/accounts/$ACCT/r2/buckets -d '{}'\n"
API_READ = (
    "import requests\n"
    'requests.get("https://api.cloudflare.com/client/v4/accounts/%s/d1/database")\n'
)
API_QUERY = (
    "import requests\n"
    'requests.post(f"https://api.cloudflare.com/client/v4/accounts/{a}/d1/database/{db}/query")\n'
)
API_OBJECT = "curl -X PUT https://api.cloudflare.com/client/v4/accounts/$A/r2/buckets/b/objects/k\n"
API_WORKER = "curl -X PUT https://api.cloudflare.com/client/v4/accounts/$A/workers/scripts/lab-w\n"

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
    # --- allowed ---
    ("the same create in the helper", write(HELPER, D1), False),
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
    # --- allowed ---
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
