#!/usr/bin/env python3
"""Control harness for block_land_scripts, driven through the live dispatcher in a scratch project.

Rows are (name, command, expect_blocked[, stderr text a refusal must carry]). The scratch project holds a chain script under .ci/cache/ that calls the batch landing verb, a script under .ci/cache/ that does not, one outside .ci/cache/ that does, and two oversize files (a text script and a binary). The guard's DEFECT is planted in a COPY the dispatcher-less runner execs (never over the guard file, and never through the module the mutation gate redirects: planting in place under `check:ci-guard-mutations` was ignored by its redirect, which made this suite PRISTINE-RED there), and must turn at least one row, and the rows must answer both ways, so a guard that stopped running cannot leave this green.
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
OVERSIZE = (1 << 20) + 4096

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
    # Review 6efeeb9a.4: timeout's own options carry values of their own.
    ("timeout with -k and its value", "timeout -k 5 600 bash .ci/cache/pause/d/land-next.sh", True),
    (
        "timeout with --kill-after=",
        "timeout --kill-after=5 600 bash .ci/cache/pause/d/land-next.sh",
        True,
    ),
    (
        "timeout with -s and a signal",
        "timeout -s KILL 600 bash .ci/cache/pause/d/land-next.sh",
        True,
    ),
    (
        "timeout -k around a harmless script",
        "timeout -k 5 600 bash .ci/cache/pause/d/queue-it.sh",
        False,
    ),
    # Review 6efeeb9a.2: a relative script is resolved against the cd before it.
    (
        "cd into the cache, then a relative script",
        "cd .ci/cache/pause/d && bash land-next.sh",
        True,
    ),
    ("cd into the cache, then ./script", "cd .ci/cache/pause/d; ./land-next.sh", True),
    ("absolute cd into the cache", "cd /ROOT/.ci/cache/pause/d && bash land-next.sh", True),
    (
        "cd by the project dir variable",
        'cd "$CLAUDE_PROJECT_DIR/.ci/cache/pause/d" && bash land-next.sh',
        True,
    ),
    ("two cds that end in the cache", "cd .ci && cd cache/pause/d && bash land-next.sh", True),
    ("cd into the cache, a harmless script", "cd .ci/cache/pause/d && bash queue-it.sh", False),
    (
        "cd out of the cache again",
        "cd .ci/cache/pause/d && cd /ROOT/scripts && bash land-elsewhere.sh",
        False,
    ),
    ("cd elsewhere, a script of the same name", "cd scripts && bash land-next.sh", False),
    # Class sweep of item 29d3123a: the shapes the hand parser missed, now read by the shared walk (`shellscan.script_target`). Each was rc 0 before.
    ("behind nice -n", "nice -n 5 bash .ci/cache/pause/d/land-next.sh", True),
    ("behind stdbuf", "stdbuf -oL bash .ci/cache/pause/d/land-next.sh", True),
    ("behind exec -a", "exec -a name bash .ci/cache/pause/d/land-next.sh", True),
    ("a shell option with a value", "bash -o pipefail .ci/cache/pause/d/land-next.sh", True),
    ("env -C into the cache", "env -C .ci/cache/pause/d bash land-next.sh", True),
    ("pushd with a redirect", "pushd .ci/cache/pause/d >/dev/null; bash land-next.sh", True),
    ("inside bash -c", "bash -c 'cd .ci/cache/pause/d && bash land-next.sh'", True),
    ("inside eval", "eval 'cd .ci/cache/pause/d && bash land-next.sh'", True),
    ("a cd through CDPATH", "CDPATH=.ci/cache/pause; cd d && bash land-next.sh", True),
    ("a quote-split cache path", 'cd .ci/ca""che/pause/d && bash land-next.sh', True),
    ("a syntax check runs nothing", "bash -n .ci/cache/pause/d/land-next.sh", False),
    ("a cd scoped to a subshell", "(cd .ci/cache/pause/d); bash land-next.sh", False),
    ("nice -n around a harmless script", "nice -n 5 bash .ci/cache/pause/d/queue-it.sh", False),
    # Review 6efeeb9a.5: a text script too big to read is refused by name, a big binary is not a script.
    ("an oversize text script", "bash .ci/cache/pause/d/big.sh", True, "too large"),
    ("an oversize binary under the cache", ".ci/cache/pause/d/big.bin --version", False),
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
    (cache / "big.sh").write_text(
        "#!/usr/bin/env bash\n" + "# padding\n" * (OVERSIZE // 10) + CHAIN_TEXT.split("\n", 1)[1]
    )
    (cache / "big.bin").write_bytes(b"\x7fELF\x00" * (OVERSIZE // 5))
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


# The planted copy: the guard's source with DEFECT applied, exec'd in a process of its own, so neither the guard file nor the module the mutation gate redirects is involved.
BROKEN_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "old, new = %r\n"
    "head, sep, tail = src.rpartition(old)\n"
    "assert sep, 'DEFECT no longer applies'\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(head + new + tail, 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)


def run_broken(command, root, defect):
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(root))
    payload = {
        "tool_name": "Bash",
        "cwd": str(root),
        "tool_input": {"command": command.replace("/ROOT", str(root))},
    }
    code = BROKEN_RUNNER % (str(HERE.parents[1]), str(GUARD), defect, str(GUARD))
    proc = _harness.run(
        [sys.executable, "-c", code],
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
        env=env,
        cwd=str(root),
    )
    if proc.returncode not in (0, 2):
        raise SystemExit("broken-copy runner crashed: %s" % proc.stderr[-800:])
    return proc.returncode != 0, proc.stderr


def judge(root, runner=None, defect=None):
    fails = blocked = 0
    for name, command, want, *needle in ROWS:
        got, err = run(command, root) if runner is None else runner(command, root, defect)
        blocked += got
        ok = got == want and (runner is not None or not want or all(n in err for n in needle))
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
    defect = importlib.import_module("rediacc_hooks.guards.block_land_scripts").DEFECT
    old = defect[0]
    source = GUARD.read_text()
    if source.count(old) != 2:
        print(
            "*** FAIL *** the DEFECT text must be in the guard twice, once as the declaration and once as the code",
            file=sys.stderr,
        )
        return 1
    root = world()
    try:
        planted_fails, _ = judge(root, run_broken, defect)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    if planted_fails == 0:
        print("*** FAIL *** the planted DEFECT turned no row", file=sys.stderr)
        fails += 1
    print("FAILURES: %d" % fails)
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
