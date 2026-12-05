#!/usr/bin/env python3
"""Control harness for block_gate_contract_shell_write, the shell half of block_gate_contract_edit (agent/plans/PLAN-ciquick-gate-contract.md C2).

The world and the rows are `test-block_gate_contract_edit.py`'s `SHELL`, imported so the two halves are judged against one scratch checkout; this file runs the shell rows alone, both directions with a floor of four each way, then plants the guard's DEFECT, which must turn at least one case.

SCRIPT ROWS (#f71672a0) run in a git checkout of their own: a tracked hook suite edited past HEAD that writes a scratch world through a base the Python walk cannot know, two copies of it the sanction does not cover, and a script that writes the manifest by hand, each run directly and through a loader (`runpy.run_path`, `exec(open(...).read())`). Before the fix the suite run was refused as a hand write of manifest.ts, and every loader form of the hand-writing script was allowed.

    test-block_gate_contract_shell_write.py
"""

import atexit
import importlib.util
import pathlib
import shutil
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _edit_suite

_SPEC = importlib.util.spec_from_file_location(
    "gate_contract_edit_suite", pathlib.Path(__file__).with_name("test-block_gate_contract_edit.py")
)
if _SPEC is None or _SPEC.loader is None:
    raise ImportError("test-block_gate_contract_edit.py cannot be loaded beside this suite")
EDIT_SUITE = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(EDIT_SUITE)
_ = _hookpath

CHECKOUT = pathlib.Path(tempfile.mkdtemp(prefix="test-gate-contract-scripts-"))
atexit.register(shutil.rmtree, str(CHECKOUT), True)
SUITE = ".claude/rediacc_hooks/guards/test-block_scratch_world.py"
SUITE_TEXT = """import pathlib, tempfile
WORLD = pathlib.Path(tempfile.mkdtemp())
(WORLD / "scripts/ci-runner/manifest.ts").write_text("x")
(WORLD / "scripts/ci-runner/gates.lock.json").write_text("[]")
"""
OUTSIDE = "scratch/test-block_scratch_world.py"
UNTRACKED = ".claude/rediacc_hooks/guards/test-untracked.py"
HAND = "scripts/hand.py"
HAND_TEXT = "open('scripts/ci-runner/" + "manifest.ts', 'w').write('')\n"


def _checkout():
    """A git checkout holding the hook suite tracked at HEAD and then edited, two uncovered copies of it, and a hand-writing script."""
    for rel, text in ((SUITE, "# at HEAD\n"), (HAND, HAND_TEXT)):
        (CHECKOUT / rel).parent.mkdir(parents=True, exist_ok=True)
        (CHECKOUT / rel).write_text(text, encoding="utf-8")
    git = ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false"]
    for argv in (
        ["git", "init", "-q", str(CHECKOUT)],
        [*git, "-C", str(CHECKOUT), "add", "--", SUITE],
        [*git, "-C", str(CHECKOUT), "commit", "-q", "--no-verify", "-m", "seed"],
    ):
        subprocess.run(argv, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for rel in (SUITE, OUTSIDE, UNTRACKED):
        (CHECKOUT / rel).parent.mkdir(parents=True, exist_ok=True)
        (CHECKOUT / rel).write_text(SUITE_TEXT, encoding="utf-8")


def here(cmd):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": str(CHECKOUT)}


def runpy_of(path):
    return "python3 -c \"import runpy; runpy.run_path('%s')\"" % path


SCRIPTS = [
    ("a tracked hook suite edited past HEAD", here("python3 " + SUITE), False),
    ("the same suite by absolute path", here("python3 %s/%s" % (CHECKOUT, SUITE)), False),
    ("the same suite through runpy", here(runpy_of(SUITE)), False),
    ("the suite text outside the hook suites", here("python3 " + OUTSIDE), True),
    ("an untracked suite beside the hook suites", here("python3 " + UNTRACKED), True),
    ("an untracked suite through runpy", here(runpy_of(UNTRACKED)), True),
    ("a script writing the manifest by hand", here("python3 " + HAND), True),
    ("that script through runpy", here(runpy_of(HAND)), True),
    ("that script through runpy, absolute", here(runpy_of("%s/%s" % (CHECKOUT, HAND))), True),
    (
        "that script through exec(open().read())",
        here("python3 -c \"exec(open('%s').read())\"" % HAND),
        True,
    ),
    (
        "that script through runpy from cd'd run",
        here("cd scripts && " + runpy_of("hand.py")),
        True,
    ),
    (
        "that script through runpy in a stdin program",
        here("python3 - <<'EOF'\nimport runpy\nrunpy.run_path('%s')\nEOF" % HAND),
        True,
    ),
    (
        "a hand write of the manifest (control)",
        here("python3 -c \"open('scripts/ci-runner/" + "manifest.ts','w').write('')\""),
        True,
    ),
    ("runpy of a script that does not exist", here(runpy_of("scripts/none.py")), False),
    ("a reader of the hand script", here("cat " + HAND), False),
]


def main():
    _checkout()
    style = _edit_suite.Style(says="BLOCKED", width=58, rc=True)
    return _edit_suite.finish(
        _edit_suite.judge("block_gate_contract_shell_write", EDIT_SUITE.SHELL + SCRIPTS, style)
    )


if __name__ == "__main__":
    sys.exit(main())
