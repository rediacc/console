#!/usr/bin/env python3
"""Control harness for block_wrapped_bench_wipe.

WHY THIS FILE IS LOAD-BEARING. The guard declares `OWN_SUITE = True` (it was never bash: the wrapper it refuses killed a live bench wipe on 2026-11-27), so it has no golden and `test_guards_differential.py` REQUIRES a `test-<stem>.py` beside it.

IT DRIVES THE LIVE GUARD THROUGH THE DISPATCHER, so the module that actually runs is the one judged. Each refusing case names the rule it exercises by a needle from that rule's own sentence, so a case refused for some OTHER reason does not count as the rule firing. The first row is the 2026-11-27 command exactly as it ran; the admitting rows are the brief's (a plain run, output to a file, a `--dry-run` under timeout) and the commands that only name the module.

NO FIXTURE NEEDED. The guard reads the command text alone; it touches no file and no lock.
"""

import json
import pathlib
import shlex
import sys

import _hookpath

from rediacc_hooks.guards import _harness

DISPATCH = str(pathlib.Path(__file__).resolve().parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_wrapped_bench_wipe"]

WIPE = "PYTHONPATH=.ci python3 -m rediacc_ci.ops.reset_bench --yes"
INCIDENT = "PYTHONPATH=.ci timeout 100 python3 -m rediacc_ci.ops.reset_bench --yes 2>&1 | tail -4"
BWS = "python3 -m rediacc_ci.core.bws_env exec --profile reset-bench-eu -- "


def bws_nested(depth, inner):
    """INNER behind DEPTH `bws_env exec --` layers."""
    for _ in range(depth):
        inner = BWS + inner
    return inner


def nested(depth, inner):
    """INNER wrapped in DEPTH `bash -c` layers."""
    for _ in range(depth):
        inner = "bash -c " + shlex.quote(inner)
    return inner


TIMEOUT = "runs under `timeout`"
PIPE = "its output feeds"
NULL = "/dev/null, so nothing"
FORM = "reset_bench --yes > reset-bench.log 2>&1"

CASES = [
    # (name, command, needles the refusal must carry; [] means admitted)
    # ---- the refusing direction ----
    ("the 2026-11-27 command, as run", INCIDENT, [TIMEOUT, PIPE, "`tail -4`", FORM]),
    ("timeout alone", "timeout 100 " + WIPE, [TIMEOUT]),
    (
        "timeout with a kill delay and env",
        "timeout -k 5 100 env PYTHONPATH=.ci " + WIPE[15:],
        [TIMEOUT],
    ),
    ("tail alone", WIPE + " 2>&1 | tail -n 4", [PIPE, "last"]),
    ("head alone", WIPE + " | head -3", [PIPE, "first"]),
    ("tail behind a tee", WIPE + " 2>&1 | tee w.log | tail -2", [PIPE]),
    ("output to /dev/null", WIPE + " > /dev/null 2>&1", [NULL]),
    (
        "a region wipe keeps its arguments in the form",
        "PYTHONPATH=.ci timeout 9 python3 -m rediacc_ci.ops.reset_bench --yes --region us",
        [TIMEOUT, "reset_bench --yes --region us >"],
    ),
    (
        "the file run by path",
        "timeout 100 python3 .ci/rediacc_ci/ops/reset_bench.py --yes",
        [TIMEOUT],
    ),
    ("a bash -c payload under timeout", 'timeout 100 bash -c "' + WIPE + '"', [TIMEOUT]),
    ("timeout inside a bash -c payload", "bash -c 'timeout 100 " + WIPE + "'", [TIMEOUT]),
    ("through bws_env exec, piped to head", BWS + WIPE[15:] + " | head -3", [PIPE]),
    ("bws_env exec under timeout", "timeout 50 " + BWS + WIPE[15:], [TIMEOUT]),
    (
        "a wipe with no --yes still deletes once confirmed",
        "echo 'wipe bench-eu' | timeout 60 python3 -m rediacc_ci.ops.reset_bench",
        [TIMEOUT],
    ),
    # Review 466e4fd5.1: a script run by its bare name from inside the ops directory is the wipe too.
    (
        "the file run from inside the ops directory",
        "cd .ci/rediacc_ci/ops && timeout 100 python3 reset_bench.py --yes",
        [TIMEOUT],
    ),
    (
        "the file run by a relative name, piped to tail",
        "cd .ci/rediacc_ci/ops && python3 ./reset_bench.py --yes | tail -3",
        [PIPE],
    ),
    # Review 466e4fd5.2: a wipe nested past the walk's depth cap is refused, not admitted.
    (
        "a wipe seven bws_env exec layers deep under timeout",
        "timeout 100 " + bws_nested(7, WIPE),
        [TIMEOUT],
    ),
    ("after an unrelated command", "git status; " + INCIDENT, [TIMEOUT, PIPE]),
    # ---- the admitting direction ----
    ("a plain run", WIPE, []),
    ("a plain region run", WIPE + " --region us", []),
    (
        "the file run from the ops directory with --dry-run",
        "cd .ci/rediacc_ci/ops && timeout 9 python3 reset_bench.py --dry-run",
        [],
    ),
    ("a deep bash -c nest with no wipe in it", "timeout 9 " + nested(12, "echo hi"), []),
    (
        "output to a file, read as a second command",
        WIPE + " > /var/tmp/w.log 2>&1; tail -4 /var/tmp/w.log",
        [],
    ),
    (
        "a --dry-run under timeout",
        "timeout 100 python3 -m rediacc_ci.ops.reset_bench --dry-run | tail -3",
        [],
    ),
    ("--help under timeout", "timeout 10 python3 -m rediacc_ci.ops.reset_bench --help | head", []),
    ("a grep naming the module", "grep -n reset_bench .ci/rediacc_ci/ops/*.py | head -3", []),
    ("an echo of the incident", "echo '" + INCIDENT + "'", []),
    ("a heredoc read by cat", "cat <<'E'\n" + INCIDENT + "\nE", []),
    (
        "its tests under timeout",
        "timeout 300 python3 -m pytest .ci/rediacc_ci/tests/test_ops_reset_bench_region.py -q | tail -3",
        [],
    ),
    (
        "another module under timeout",
        "timeout 100 python3 -m rediacc_ci.ops.deploy_bench --region eu | tail -4",
        [],
    ),
    ("no wipe at all", "git status", []),
    ("an empty command", "", []),
]


def run(command):
    payload = {"tool_name": "Bash", "tool_input": {"command": command}}
    proc = _harness.run(
        GUARD_ARGV,
        input=json.dumps(payload),
        capture_output=True,
        text=True,
        check=False,
    )
    return proc.returncode, proc.stderr


fails = 0
blocked = 0
for name, command, needles in CASES:
    rc, err = run(command)
    want = bool(needles)
    got = rc == 2
    blocked += got
    missing = [n for n in needles if n not in err]
    ok = got == want and not missing and rc in (0, 2)
    fails += not ok
    print(
        "%-56s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else ("allowed" if rc == 0 else "rc=%d" % rc),
            "ok" if ok else "*** FAIL ***",
        )
    )
    if missing:
        print("    the refusal does not name: %s" % missing)
    if not ok and err:
        print("    stderr: %s" % err.strip().splitlines()[:4])

print()
# ANTI-VACUITY: a guard that answers one way on every input passes half of any suite.
if blocked == 0 or blocked == len(CASES):
    print(
        "*** FAIL *** %d of %d cases blocked: the guard answered the same way on every "
        "input, so this suite compared it against a constant." % (blocked, len(CASES)),
        file=sys.stderr,
    )
    fails += 1
print("%d case(s), %d blocked, %d allowed" % (len(CASES), blocked, len(CASES) - blocked))
print("FAILURES: %d" % fails)
sys.exit(1 if fails else 0)
