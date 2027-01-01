#!/usr/bin/env python3
"""Control harness for block_missing_npm_script.

Both directions, because a one-sided control is satisfiable by a broken guard: one that always refuses passes the missing-name cases, one that never refuses passes the controls. The last section plants the plan's mutation (the lookup always says "present") in-process and requires the missing-name case to stop being refused, so this harness can tell a working guard from a constant.
"""

import json
import pathlib
import sys

import _hookpath

from rediacc_hooks import hookio
from rediacc_hooks.guards import _harness
from rediacc_hooks.guards import block_missing_npm_script as guard

HERE = pathlib.Path(__file__).resolve()
ROOT = HERE.parents[3]
DISPATCH = str(HERE.parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_missing_npm_script"]
MISSING = "does-not-exist-example"

CASES = [
    # (name, command, expect_blocked)
    ("a name no package.json defines", "npm run " + MISSING, True),
    ("run-script spelling", "npm run-script " + MISSING, True),
    ("a manifest id with no root script", "npm run test:write-once-guard", True),
    ("a root script typed into a package", "cd packages/cli && npm run gen:gates", True),
    ("--prefix governs", "npm --prefix packages/cli run gen:gates", True),
    ("-w by path governs", "npm -w packages/cli run gen:gates", True),
    ("behind a pipe and a redirect", "npm run --silent " + MISSING + " 2>&1 | tail -5", True),
    ("inside bash -c", "bash -c 'npm run " + MISSING + "'", True),
    # #bf5218fc: the capped wrapper starts the same npm run.
    (
        "lease_weight --heavy wrapping a missing script",
        "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npm run -s check:ci-gen-gates",
        True,
    ),
    (
        "lease_weight without --heavy wrapping a missing script",
        "python3 .ci/rediacc_ci/dev/lease_weight.py . npm run " + MISSING,
        True,
    ),
    # --- controls: each must be allowed ---
    (
        "lease_weight --heavy wrapping a real script",
        "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npm run gen:gates",
        False,
    ),
    (
        "a --heavy past the root is the wrapped command, not the flag (6bec9319.1)",
        "python3 .ci/rediacc_ci/dev/lease_weight.py . --heavy npm run " + MISSING,
        False,
    ),
    (
        "lease_weight wrapping a non-npm command",
        "python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . pytest " + MISSING,
        False,
    ),
    ("a real script in the cd'd package", "cd packages/cli && npm run test", False),
    ("a computed name fails open", 'npm run "$GATE"', False),
    ("a real root script", "npm run gen:gates", False),
    ("a real script under -w by name", "npm -w @rediacc/cli run test", False),
    ("--if-present exits 0 on a miss", "npm run --if-present " + MISSING, False),
    ("--workspaces fails open", "npm run --workspaces " + MISSING, False),
    ("an unresolvable directory fails open", "cd /nonexistent-dir && npm run " + MISSING, False),
    ("a backtick name fails open", "npm run `echo x`", False),
    ("prose is not a run", "echo 'npm run " + MISSING + "'", False),
    ("a commit message is not a run", 'git commit -m "npm run ' + MISSING + '"', False),
    ("a remote operand is not this tree", "ssh host 'npm run " + MISSING + "'", False),
    ("a bare npm run only lists", "npm run", False),
]


def answer(cmd):
    p = _harness.run(
        GUARD_ARGV,
        input=json.dumps({"tool_input": {"command": cmd}, "cwd": str(ROOT)}),
        capture_output=True,
        text=True,
        check=False,
        cwd=str(ROOT),
    )
    return p.returncode, p.stderr


fails = 0
for name, cmd, want in CASES:
    rc, err = answer(cmd)
    got = rc == 2
    ok = got == want and rc in (0, 2)
    fails += not ok
    print(
        "%-42s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed (rc=%d)" % rc,
            "ok" if ok else "*** FAIL ***",
        )
    )

# The refusal must name the resolved file and a real neighbour, or it is a silent red with extra steps.
rc, err = answer("npm run test:write-once-guard")
HEADER = "Nearest real scripts in that file: "
scripts = json.loads((ROOT / "package.json").read_text())["scripts"]
after = err.partition(HEADER)[2].split("\n", 1)[0]
# At least one name after the header must be a script the file really defines; the header alone, or a made-up neighbour, is a refusal naming nothing.
named = "package.json" in err and any(n.strip(", ") in scripts for n in after.split())
fails += not named
print("%-42s %s" % ("message names file and nearest script", "ok" if named else "*** FAIL ***"))

# MUTATION: the lookup always answers "present". The missing-name case must stop being refused, or the cases above never depended on the lookup at all.

real = guard.lookup
guard.lookup = lambda pkg, name: (True, real(pkg, name)[1])
try:
    event = hookio.Event(
        json.dumps({"tool_input": {"command": "npm run " + MISSING}, "cwd": str(ROOT)}),
        cwd=str(ROOT),
    )
    mutated = guard.run(event)
finally:
    guard.lookup = real
red = mutated == hookio.ALLOW
fails += not red
print("%-42s %s" % ("mutation: lookup stubbed present goes red", "ok" if red else "*** FAIL ***"))

print()
print("FAILURES: %d" % fails)
sys.exit(1 if fails else 0)
