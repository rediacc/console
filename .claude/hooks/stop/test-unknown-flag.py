#!/usr/bin/env python3
"""Controls for the unknown-flag refusal of the plan verbs (worklist item #29f114ad).

The defect: `--plan-tick ... --write --investigate present ... --note "<text>"` is refused for `--note`, but the refusal was followed by the whole usage, which ends in "Without --write nothing is written.". That tail read as the verdict, so the caller concluded `--write` had been lost. The refusal now names the flag first and carries only the synopsis. Each refusal has a passing twin: the valid order (evidence before --investigate, --write anywhere) is not refused as an unknown flag, and the dry run and the write run reach the same answer.

    python3 .claude/hooks/stop/test-unknown-flag.py
"""

import atexit
import os
import pathlib
import shutil
import subprocess
import sys
import tempfile

# ONE PRIVATE TMPDIR (the hook modules read it at call time): a standalone suite leaves nothing in the shared one (test_hooks_delegates orphan_control).
_SCRATCH = tempfile.mkdtemp(prefix="unknown-flag-")
atexit.register(shutil.rmtree, _SCRATCH, True)
os.environ["TMPDIR"] = _SCRATCH
tempfile.tempdir = _SCRATCH


HERE = pathlib.Path(__file__).resolve().parent
WORKLIST = HERE / "worklist.py"
TAIL = "Without --write nothing is written"
ME = "d778be9d"

# The judge caches and the worklist state of the hook code this suite drives land under `$TMPDIR/claude-worklist/`. A standalone suite deletes what it created, and removing that directory by name from the inherited TMPDIR would take a live session's state with it, so the suite works in a private TMPDIR of its own and removes that whole directory at exit.
_PRIVATE_TMP = tempfile.mkdtemp(prefix="suite-private-")
os.environ["TMPDIR"] = _PRIVATE_TMP
tempfile.tempdir = None
atexit.register(shutil.rmtree, _PRIVATE_TMP, ignore_errors=True)


class Tally:
    fails = 0
    count = 0


def control(label, ok, detail=""):
    Tally.count += 1
    if not ok:
        Tally.fails += 1
        print("FAIL  %s %s" % (label, detail), file=sys.stderr)


def run(root, *args):
    # The worklist writes its legacy mirror and judge caches under $TMPDIR/claude-worklist; a private TMPDIR inside the fixture root goes away with it.
    scratch = pathlib.Path(root) / ".tmp"
    scratch.mkdir(exist_ok=True)
    env = dict(os.environ, CLAUDE_PROJECT_DIR=str(root), TMPDIR=str(scratch))
    return subprocess.run(
        [sys.executable, str(WORKLIST), *args],
        cwd=root,
        env=env,
        check=False,
        capture_output=True,
        text=True,
    )


with tempfile.TemporaryDirectory() as td:
    root = pathlib.Path(td)
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    (root / "agent" / "plans").mkdir(parents=True)
    (root / "agent" / "plans" / "PLAN-x.md").write_text(
        "# PLAN x\n\n- [ ] [writer] box one thing\n", encoding="utf-8"
    )
    plan = "agent/plans/PLAN-x.md"
    ptr = ["commit:abc1234", "fileline:scripts/x.py:1"]

    bad = run(
        root,
        "--plan-tick",
        ME,
        plan,
        "box one",
        "--write",
        "--investigate",
        "present",
        *ptr,
        "--note",
        "t",
    )
    control("--note is refused", bad.returncode == 2, bad.returncode)
    control("--note is named first", bad.stderr.startswith("unknown flag --note"), bad.stderr[:80])
    control(
        "--note refusal says where the evidence goes",
        "evidence goes before --investigate" in bad.stderr,
    )
    control(
        "--note refusal does not end in the --write sentence",
        TAIL not in bad.stderr,
        bad.stderr[-120:],
    )

    other = run(root, "--plan-tick", ME, plan, "box one", "some evidence text", "--bogus")
    control(
        "another unknown flag is named",
        other.stderr.startswith("unknown flag --bogus"),
        other.stderr[:80],
    )
    control("another unknown flag has no --write tail", TAIL not in other.stderr)

    for verb, tail in (
        ("--plan-new", ["box one"]),
        ("--plan-investigate", ["box one", "absent", *ptr]),
    ):
        r = run(root, verb, ME, plan, *tail, "--bogus")
        control("%s names --bogus" % verb, "unknown flag --bogus" in r.stderr, r.stderr[:100])
        control("%s refusal has no --write tail" % verb, TAIL not in r.stderr)

    # CONTROL: the valid order is not refused as an unknown flag, --write first or last.
    for order in (("--write",), ()):
        args = ["--plan-tick", ME, plan, "box one", "ran true rc 0 in scripts/x.py"]
        if order:
            args.insert(4, "--write")
        good = run(root, *args)
        control(
            "valid order is not an unknown-flag refusal %s" % (order,),
            "unknown flag" not in good.stderr + good.stdout,
        )

if Tally.fails:
    print("FAIL: %d of %d control(s) failed" % (Tally.fails, Tally.count), file=sys.stderr)
    sys.exit(1)
print("%d control(s) passed" % Tally.count)
