#!/usr/bin/env python3
"""Control harness for block_land_scripts, driven through the live dispatcher in a scratch project.

Rows are (name, command, expect_blocked). The scratch project holds a chain script under .ci/cache/ that calls the batch landing verb, a script under .ci/cache/ that does not, and one outside .ci/cache/ that does. The guard's DEFECT is planted over the guard (restored in a finally) and must turn at least one row, and the rows must answer both ways, so a guard that stopped running cannot leave this green.
"""

import importlib
import json
import os
import pathlib
import shutil
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _harness

HERE = pathlib.Path(__file__).resolve().parent
DISPATCH = str(HERE.parent / "dispatch.py")
GUARD = HERE / "block_land_scripts.py"
_ = _hookpath

CHAIN_TEXT = (
    "#!/usr/bin/env bash\n"
    "until grep -q '^batch rc=' prev.log; do sleep 5; done\n"
    "REDIACC_LAND_LOCK_WAIT=7200 ./run.sh worktree land --batch d-1 --all --me d\n"
)
QUEUE_TEXT = "#!/usr/bin/env bash\n./run.sh worktree land --queue d-1 --me d\n"

ROWS = [
    ("chain script run by relative path", "bash .ci/cache/pause/d/land-next.sh", True),
    ("chain script run directly", "./.ci/cache/pause/d/land-next.sh", True),
    (
        "chain script behind env and nohup",
        "FOO=1 nohup bash .ci/cache/pause/d/land-next.sh > out.log 2>&1 &",
        True,
    ),
    (
        "chain script after a cd and &&",
        "cd /tmp && bash /ROOT/.ci/cache/pause/d/land-next.sh",
        True,
    ),
    ("chain script behind timeout", "timeout 600 bash .ci/cache/pause/d/land-next.sh", True),
    (
        "chain script by project dir variable",
        'bash "$CLAUDE_PROJECT_DIR/.ci/cache/pause/d/land-next.sh"',
        True,
    ),
    ("batch-all spelling", "bash .ci/cache/pause/d/land-all.sh", True),
    ("the queue verb itself", "./run.sh worktree land --queue d-1 --me d", False),
    ("the queue status", "./run.sh worktree land --queue --status", False),
    ("a cache script that only queues", "bash .ci/cache/pause/d/queue-it.sh", False),
    ("reading the chain script", "cat .ci/cache/pause/d/land-next.sh", False),
    ("grepping the chain script", "grep -n batch .ci/cache/pause/d/land-next.sh", False),
    ("removing the chain script", "rm .ci/cache/pause/d/land-next.sh", False),
    ("a landing script outside .ci/cache", "bash scripts/land-elsewhere.sh", False),
    ("a missing cache script", "bash .ci/cache/pause/d/not-there.sh", False),
    ("the verb typed directly", "./run.sh worktree land --batch d-1 --all --me d", False),
]


def world():
    root = pathlib.Path(tempfile.mkdtemp(prefix="land-scripts-"))
    cache = root / ".ci" / "cache" / "pause" / "d"
    cache.mkdir(parents=True)
    (cache / "land-next.sh").write_text(CHAIN_TEXT)
    (cache / "land-all.sh").write_text(CHAIN_TEXT.replace("--batch d-1", "--batch-all"))
    (cache / "queue-it.sh").write_text(QUEUE_TEXT)
    (root / "scripts").mkdir()
    (root / "scripts" / "land-elsewhere.sh").write_text(CHAIN_TEXT)
    return root


def run(command, root):
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(root))
    payload = {
        "tool_name": "Bash",
        "cwd": str(root),
        "tool_input": {"command": command.replace("/ROOT", str(root))},
    }
    proc = _harness.run(
        [sys.executable, DISPATCH, "block_land_scripts"],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
        env=env,
        cwd=str(root),
    )
    return proc.returncode != 0, proc.stderr


def judge(root):
    fails = blocked = 0
    for name, command, want in ROWS:
        got, err = run(command, root)
        blocked += got
        ok = got == want
        fails += not ok
        print(
            "%-44s want=%-9s got=%-9s %s"
            % (
                name,
                "BLOCKED" if want else "allowed",
                "BLOCKED" if got else "allowed",
                "ok" if ok else "*** FAIL ***",
            )
        )
        if not ok and err:
            print("    stderr: %s" % err.strip().splitlines()[:3])
    return fails, blocked


def main():
    root = world()
    try:
        fails, blocked = judge(root)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    if blocked == 0 or blocked == len(ROWS):
        print(
            "*** FAIL *** %d of %d rows blocked: the guard answered the same way on every input"
            % (blocked, len(ROWS)),
            file=sys.stderr,
        )
        fails += 1
    old, new = importlib.import_module("rediacc_hooks.guards.block_land_scripts").DEFECT
    source = GUARD.read_text()
    if source.count(old) != 2:
        print(
            "*** FAIL *** the DEFECT text must be in the guard twice, once as the declaration and once as the code",
            file=sys.stderr,
        )
        return 1
    head, _sep, tail = source.rpartition(old)
    root = world()
    GUARD.write_text(head + new + tail)
    try:
        planted_fails, _ = judge(root)
    finally:
        GUARD.write_text(source)
        shutil.rmtree(root, ignore_errors=True)
    if planted_fails == 0:
        print("*** FAIL *** the planted DEFECT turned no row", file=sys.stderr)
        fails += 1
    print("FAILURES: %d" % fails)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
