#!/usr/bin/env python3
"""Control harness for block_effort_line_shell_write, the shell half of the Stop hook off switch's ownership.

The cases and the world live in `test-block_effort_line_edit.py` beside this file, so the two halves are judged by one set of rules; this file runs the shell half alone through dispatch.py in both directions, then plants the guard's DEFECT and requires the run to fail.

    test-block_effort_line_shell_write.py
"""

import importlib.util
import pathlib
import sys

SHARED = pathlib.Path(__file__).resolve().with_name("test-block_effort_line_edit.py")


def _shared():
    spec = importlib.util.spec_from_file_location("effort_line_harness", SHARED)
    if spec is None or spec.loader is None:
        raise SystemExit("cannot load %s" % SHARED)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _copy_cases(shared):
    """Rows measured at d876f7b77d: the cp and mv of a source holding `effort: off` were allowed (rc 0), because a copy's source was never read in a command that does not name the word (#52a62529)."""
    staging = shared.REPO / "staging"
    staging.mkdir(exist_ok=True)
    off = shared.QUEUE_TEXT.replace("effort: on -- working", "effort: off -- pause: x")
    (staging / "off.txt").write_text(off, encoding="utf-8")
    (staging / "same.txt").write_text(shared.QUEUE_TEXT.replace("first", "1st"), encoding="utf-8")
    q = shared.QUEUE_REL
    return [
        ("cp of a source with an off line", shared._bash("cp staging/off.txt " + q), True),
        ("mv of a source with an off line", shared._bash("mv staging/off.txt " + q), True),
        (
            "cp through a variable",
            shared._bash("S=staging/off.txt; cp $S agent/plans/QUEUE.md"),
            True,
        ),
        (
            "cp of a source keeping the line (control)",
            shared._bash("cp staging/same.txt " + q),
            False,
        ),
        (
            "mv of a source keeping the line (control)",
            shared._bash("mv staging/same.txt " + q),
            False,
        ),
        ("cp of a missing source (control)", shared._bash("cp staging/absent.txt " + q), False),
    ]


if __name__ == "__main__":
    harness = _shared()
    harness.SHELL_CASES = [*harness.SHELL_CASES, *_copy_cases(harness)]
    sys.exit(harness.main(halves=("shell",)))
