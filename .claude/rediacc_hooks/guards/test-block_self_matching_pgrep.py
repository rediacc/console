#!/usr/bin/env python3
"""Control harness for block_self_matching_pgrep's used-result rule, both directions.

2026-11-29: a writer followed the guard's own bracket advice and was refused. The refusal was right (the command also carried the unbracketed text), the message was not. The rows pin: the bracketed form the message recommends is admitted, an unbracketed `pkill -f` and a bracketed one beside its own literal are still refused, and the latter's message names the matched text instead of repeating the advice already followed.
"""

import json
import pathlib
import sys

import _hookpath

from rediacc_hooks.guards import _harness

DISPATCH = str(pathlib.Path(__file__).resolve().parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_self_matching_pgrep"]
P = "iperf3 -c 127.0.0.1 -p 5393"
B = "[i]perf3 -c 127.0.0.1 -p 5393"

CASES = [
    # (name, command, expect_blocked, stderr must contain)
    ("pkill, bracketed", "pkill -f '%s'" % B, False, None),
    ("pkill -9, bracketed", "pkill -9 -f '%s'" % B, False, None),
    ("pgrep into xargs kill, bracketed", "pgrep -f '%s' | xargs kill" % B, False, None),
    ("kill of a substitution, bracketed", "kill $(pgrep -f '%s')" % B, False, None),
    ("pgrep status used, bracketed", "pgrep -f '%s' && echo up" % B, False, None),
    (
        "pkill then pgrep check, bracketed",
        "pkill -f '%s'; pgrep -f '%s' || echo gone" % (B, B),
        False,
        None,
    ),
    ("bare pkill -f", "pkill -f '%s'" % P, True, None),
    ("pgrep status used, bare", "pgrep -f '%s' && echo up" % P, True, None),
    ("pgrep into kill, bare", "pgrep -f '%s' | xargs kill" % P, True, None),
    (
        "bracketed pkill beside its own literal",
        "pkill -f '%s'; %s -t 5" % (B, P),
        True,
        "ALREADY BRACKETED",
    ),
    (
        "bracketed pgrep|kill beside its own literal",
        "pgrep -f '%s' | xargs kill; %s" % (B, P),
        True,
        "matched text: " + P,
    ),
    ("bare pkill carries no bracket note", "pkill -f '%s'" % P, True, "Hide the pattern"),
]


def run(cmd):
    p = _harness.run(
        GUARD_ARGV,
        input=json.dumps({"tool_input": {"command": cmd}}),
        capture_output=True,
        text=True,
        check=False,
    )
    return p.returncode != 0, p.stderr


fails = 0
for name, cmd, want, needle in CASES:
    got, err = run(cmd)
    ok = got == want and (needle is None or needle in err)
    fails += not ok
    print(
        "%-46s want=%-9s got=%-9s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
# The bare case must not carry the bracket note.
_, err = run("pkill -f '%s'" % P)
if "ALREADY BRACKETED" in err:
    fails += 1
    print("*** FAIL *** bare pattern got the bracketed note")

# `[]]` is a class holding only a literal `]`, not the `[x]` trick (review 928ec814.2): still refused, but no bracket note (review 928ec814.2).
got, err = run("pkill -f 'a[]]'; echo 'a]'")
if not got or "ALREADY BRACKETED" in err:
    fails += 1
    print("*** FAIL *** empty bracket class got the bracketed note or was admitted")

print("\nFAILURES: %d" % fails)
sys.exit(1 if fails else 0)
