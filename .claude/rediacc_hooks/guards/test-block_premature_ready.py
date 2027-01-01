#!/usr/bin/env python3
"""Control harness for block_premature_ready's VM receipt arm (operator ruling ASKED:2026-12-05, worklist #c5ade565 (a)).

WHY A SUITE BESIDE THE GOLDEN. The differential corpus runs this guard under the harness's default `gh` stub, which answers nothing, so every flip stops at "verification failed" and the VM arm is never reached. This file puts a `gh` stub on PATH that answers `gh pr view` with a console PR whose CI Complete conclusion and head sha each case sets, over a console-shaped fixture built by the push guard's own `world()` and receipts written by its own `plant_receipt()`.

BOTH DIRECTIONS. A CLI-touched head with no receipt is refused with the VM message, and the same head with a VERIFIED receipt is admitted; a docs-only head needs no receipt and is admitted; a head sha missing from the answer is refused (fails closed); a red CI keeps the CI message; `--undo` stays allowed.

THE CONTROL. The arm's reader call is planted away (its `if` reads `if False:`) in a copy of the guard, and the no-receipt refusal must flip to allowed.

THE DEFERRED LEGS (agent/plans/PLAN-local-load-github-feed.md R3, box LG5). A VERIFIED receipt that left an external leg to GitHub under `vm_legs=github` is admitted only when the leg's mapped GitHub job is green on the head: the stub answers `gh api .../check-runs` from FX_RUNS. A red or unfinished job refuses; a job that did not run on the head refuses by naming the local leg's `--only` command (the no-deadlock fallback); unreadable check runs refuse. THE STAND-IN CONTROL drops the `stand_in` from `_vm_receipt._StoodIn.admit`, and the red-job refusal must flip to allowed.
"""

import importlib.util
import json
import os
import pathlib
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks import syspath
from rediacc_hooks.guards import _harness
from rediacc_hooks.guards import block_vm_unverified_push as G
from rediacc_hooks.wellknown import GH_REPO

HERE = pathlib.Path(__file__).resolve()
DISPATCH = str(HERE.parents[1] / "dispatch.py")
GUARD_ARGV = [sys.executable, DISPATCH, "block_premature_ready"]
GUARD_FILE = str(HERE.parent / "block_premature_ready.py")

_RUNTMP = importlib.util.spec_from_file_location(
    "runtmp", HERE.parents[3] / ".ci" / "rediacc_ci" / "runtmp.py"
)
if _RUNTMP is None or _RUNTMP.loader is None:
    raise SystemExit("%s: .ci/rediacc_ci/runtmp.py is missing" % __file__)
runtmp = importlib.util.module_from_spec(_RUNTMP)
_RUNTMP.loader.exec_module(runtmp)
RUN_TMP = runtmp.run_dir("guard-premature-ready-")

VM_MARK = "needs a VERIFIED vm:check receipt covering the PR head"
CI_MARK = "requires CI Complete = SUCCESS"
MOVED_MARK = "head moved"

GH_STUB = r"""#!/usr/bin/env python3
import json, os, sys
a = sys.argv[1:]
if a[:1] == ["api"] and any("/check-runs" in x for x in a):
    # The PR head's check runs, one JSON object per line as the guard's `--jq` asks; FX_RUNS is a JSON list, or `fail`.
    runs = os.environ.get("FX_RUNS", "[]")
    if runs == "fail":
        sys.stderr.write("HTTP 404: Not Found\n")
        sys.exit(1)
    for run in json.loads(runs):
        print(json.dumps(run))
    sys.exit(0)
if a[:2] == ["pr", "view"]:
    pr = {
        "number": 7,
        "statusCheckRollup": [{"name": "CI Complete", "conclusion": os.environ["FX_CI"]}],
        "headRefName": "1008-1",
    }
    if os.environ.get("FX_HEAD_OID"):
        pr["headRefOid"] = os.environ["FX_HEAD_OID"]
    if "--jq" in a:
        # The CI Complete conclusion and the head sha of the SAME read, as the guard's `--jq` filter asks for them; FX_CI_OID lets a case move the head between this read and the next.
        print(os.environ["FX_CI"], os.environ.get("FX_CI_OID") or os.environ.get("FX_HEAD_OID", ""))
    else:
        print(json.dumps(pr))
    sys.exit(0)
sys.exit(1)
"""
STUB_DIR = pathlib.Path(tempfile.mkdtemp(prefix="stub-", dir=RUN_TMP))
(STUB_DIR / "gh").write_text(GH_STUB, encoding="utf-8")
(STUB_DIR / "gh").chmod(0o755)


def world(name, cli, receipt):
    root = G.world(pathlib.Path(tempfile.mkdtemp(prefix=name + "-", dir=RUN_TMP)) / "repo", cli=cli)
    if receipt:
        G.plant_receipt(root)
    return root


LEG_MARK = "--only multi-machine-11"


def defer_leg(root):
    """Rewrite the planted receipt as one that left the multi-vm external leg to GitHub under vm_legs=github, through the receipt module's own `write`."""
    receipt_mod = syspath.import_from_ci(G.RECEIPT_MOD)
    receipt = receipt_mod.read_latest(root)
    if receipt is None:
        raise SystemExit("the planted receipt did not read back")
    receipt["vmLegs"] = {
        "mode": "github",
        "deferred": [
            {
                "area": "multi-vm",
                "leg": "multi-machine-11",
                "ciJobs": ["e2e_workers"],
                "command": receipt_mod.only_command(receipt["head"], "multi-machine-11"),
            }
        ],
        "compared": [],
    }
    receipt_mod.write(root, receipt)
    return root


def runs(conclusion, status="completed"):
    return json.dumps(
        [
            {
                "id": 1,
                "name": "Tests + Infra / E2E Workers (ubuntu-24.04)",
                "status": status,
                "conclusion": conclusion,
            }
        ]
    )


CLI_NONE = world("cli-none", cli=True, receipt=False)
CLI_VERIFIED = world("cli-verified", cli=True, receipt=True)
DOCS_NONE = world("docs-none", cli=False, receipt=False)
CLI_DEFERRED = defer_leg(world("cli-deferred", cli=True, receipt=True))
READY = "gh pr ready 7 --repo %s" % GH_REPO

CASES = [
    # (name, command, root, CI conclusion, head sha known, want blocked, needle; "!" means absent)
    ("CLI head, no receipt", READY, CLI_NONE, "SUCCESS", True, True, VM_MARK),
    (
        "CLI head, no receipt: the run named",
        READY,
        CLI_NONE,
        "SUCCESS",
        True,
        True,
        "npm run vm:check -- --changed",
    ),
    ("CLI head, a VERIFIED receipt", READY, CLI_VERIFIED, "SUCCESS", True, False, ""),
    ("docs-only head, no receipt", READY, DOCS_NONE, "SUCCESS", True, False, ""),
    ("CLI head, the head sha unknown", READY, CLI_VERIFIED, "SUCCESS", False, True, VM_MARK),
    ("CI red keeps the CI refusal", READY, CLI_VERIFIED, "FAILURE", True, True, CI_MARK),
    ("CI red: no VM line", READY, CLI_NONE, "FAILURE", True, True, "!" + VM_MARK),
    (
        "--undo is always allowed",
        "gh pr ready 7 --undo --repo %s" % GH_REPO,
        CLI_NONE,
        "SUCCESS",
        True,
        False,
        "",
    ),
    # The guard's DEFECT reads `--undo` from the whole line, so the undo before a real flip admits that flip.
    (
        "an undo then a real flip: the flip is judged",
        "gh pr ready 7 --undo --repo %s; gh pr ready 7 --repo %s" % (GH_REPO, GH_REPO),
        CLI_NONE,
        "SUCCESS",
        True,
        True,
        VM_MARK,
    ),
]

BROKEN_RUNNER = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "src = open(%r, encoding='utf-8').read()\n"
    "old, new = %r\n"
    "assert src.count(old) == 1, 'the control no longer applies'\n"
    "ns = {'__name__': 'broken', '__file__': %r}\n"
    "exec(compile(src.replace(old, new), 'broken', 'exec'), ns)\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = ns['run'](ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
)
READER_AWAY = (
    'if RECEIPT.pr_vm_deny(ev, "gh pr ready", number or sel, MERGE._pr_tree(root, head), oid):',
    "if False:",
)


def run(command, root, ci, oid_known, argv=None, ci_oid="", fx_runs="[]"):
    env = dict(
        os.environ,
        PATH="%s:%s" % (STUB_DIR, os.environ["PATH"]),
        CLAUDE_PROJECT_DIR=str(root),
        FX_CI=ci,
        FX_RUNS=fx_runs,
        TMPDIR=tempfile.mkdtemp(prefix="tmp-", dir=RUN_TMP),
    )
    env.pop("FX_HEAD_OID", None)
    env.pop("FX_CI_OID", None)
    if ci_oid:
        env["FX_CI_OID"] = ci_oid
    if oid_known:
        env["FX_HEAD_OID"] = G._git(root, "rev-parse", "HEAD")
    payload = json.dumps(
        {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(root)}
    )
    if argv:
        proc = subprocess.run(
            argv, input=payload, capture_output=True, text=True, check=False, env=env
        )
    else:
        proc = _harness.run(
            GUARD_ARGV, input=payload, capture_output=True, text=True, check=False, env=env
        )
    if proc.returncode not in (0, 2):
        raise SystemExit("runner crashed (rc %d): %s" % (proc.returncode, proc.stderr[-800:]))
    return proc.returncode == 2, proc.stderr


fails = 0
seen = set()
for name, command, root, ci, oid_known, want, needle in CASES:
    got, err = run(command, root, ci, oid_known)
    seen.add(got)
    if needle.startswith("!"):
        ok = got == want and needle[1:] not in err
    else:
        ok = got == want and (not needle or needle in err)
    fails += not ok
    print(
        "%-48s want=%-8s got=%-8s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok:
        print("    needle %r; stderr: %s" % (needle, err.strip().splitlines()[:6]))

# The head moved between the CI read and the head read: the SUCCESS belongs to another sha, so the flip is refused whatever the receipt says.
moved, moved_err = run(READY, CLI_VERIFIED, "SUCCESS", True, ci_oid="0" * 40)
if moved and MOVED_MARK in moved_err:
    print("head moved between the two reads                 want=BLOCKED  got=BLOCKED  ok")
else:
    print(
        "*** FAIL *** head moved between the reads: blocked=%s stderr=%s"
        % (moved, moved_err.strip().splitlines()[:3])
    )
    fails += 1
same, same_err = run(
    READY, CLI_VERIFIED, "SUCCESS", True, ci_oid=G._git(CLI_VERIFIED, "rev-parse", "HEAD")
)
if same:
    print("*** FAIL *** unmoved head refused: %s" % same_err.strip().splitlines()[:3])
    fails += 1

# The deferred legs: (name, FX_RUNS, want blocked, needle).
DEFERRED_CASES = [
    ("deferred leg, its mapped job green", runs("success"), False, ""),
    ("deferred leg, its mapped job red", runs("failure"), True, "ran red on this head"),
    ("deferred leg, red: the local command named", runs("failure"), True, LEG_MARK),
    (
        "deferred leg, its mapped job unfinished",
        runs(None, status="in_progress"),
        True,
        "have not finished on this head",
    ),
    (
        "deferred leg, the job skipped: local leg demanded",
        runs("skipped"),
        True,
        "the local leg is its proof: run `npm run vm:check -- --commit",
    ),
    ("deferred leg, no check run at all: local leg", "[]", True, LEG_MARK),
    ("deferred leg, check runs unreadable", "fail", True, "could not be read"),
]
for name, fx_runs, want, needle in DEFERRED_CASES:
    got, err = run(READY, CLI_DEFERRED, "SUCCESS", True, fx_runs=fx_runs)
    seen.add(got)
    ok = got == want and (not needle or needle in err)
    fails += not ok
    print(
        "%-48s want=%-8s got=%-8s %s"
        % (
            name,
            "BLOCKED" if want else "allowed",
            "BLOCKED" if got else "allowed",
            "ok" if ok else "*** FAIL ***",
        )
    )
    if not ok:
        print("    needle %r; stderr: %s" % (needle, err.strip().splitlines()[:6]))

STAND_IN_AWAY = (
    "import sys; sys.path.insert(0, %r)\n"
    "from rediacc_hooks import hookio\n"
    "from rediacc_hooks.guards import _vm_receipt\n"
    "_vm_receipt._StoodIn.admit = lambda self, *a, **k: self._mod.admit(*a, **k)\n"
    "from rediacc_hooks.guards import block_premature_ready\n"
    "ev = hookio.Event(sys.stdin.read())\n"
    "rc = block_premature_ready.run(ev)\n"
    "sys.stderr.write(ev.result(rc)[2])\n"
    "sys.exit(rc)\n"
) % str(HERE.parents[2])
red_away, _err = run(
    READY,
    CLI_DEFERRED,
    "SUCCESS",
    True,
    argv=[sys.executable, "-c", STAND_IN_AWAY],
    fx_runs=runs("failure"),
)
if red_away:
    print("*** FAIL *** STAND_IN_AWAY control: with no stand_in the red-job flip stayed refused")
    fails += 1
else:
    print("STAND_IN_AWAY control: no stand_in given; the red-job flip turned allowed")

broken = [
    sys.executable,
    "-c",
    BROKEN_RUNNER % (str(HERE.parents[2]), GUARD_FILE, READER_AWAY, GUARD_FILE),
]
flipped, _err = run(READY, CLI_NONE, "SUCCESS", True, argv=broken)
if flipped:
    print(
        "*** FAIL *** READER_AWAY control: with %r planted, the no-receipt flip stayed refused"
        % (READER_AWAY[1],)
    )
    fails += 1
else:
    print("READER_AWAY control: planted %r; the no-receipt flip turned allowed" % READER_AWAY[1])

if len(seen) < 2:
    print("*** FAIL *** every case got %s: the suite compared the guard against a constant" % seen)
    fails += 1
print("%d case(s)" % (len(CASES) + len(DEFERRED_CASES)))
print("FAILURES: %d" % fails)
sys.exit(1 if fails else 0)
