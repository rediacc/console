#!/usr/bin/env python3
"""Control harness for block_effort_line_edit and block_effort_line_shell_write: the two halves that keep the Stop hook's off switch in the `--queue-set` verb's hands (operator ruling 2026-12-09 on review finding 631de287.1).

Both directions, because a one-sided control is satisfiable by a broken hook: one that always refuses passes the refusal cases, one that never refuses passes the allowed ones. The world is a throwaway checkout holding an agent/plans/QUEUE.md with an `effort: on` line. Then each guard's declared DEFECT is planted in-process and the run MUST fail, which is the proof the cases can.

    test-block_effort_line_edit.py            both halves
    test-block_effort_line_shell_write.py     the shell half alone, from SHELL_CASES here
"""

import atexit
import pathlib
import shutil
import subprocess
import sys
import tempfile

import _hookpath

from rediacc_hooks.guards import _edit_suite

EDIT_STEM = "block_effort_line_edit"
SHELL_STEM = "block_effort_line_shell_write"
NEEDLE = "--queue-set"

QUEUE_REL = "agent/plans/QUEUE.md"
QUEUE_TEXT = (
    "# Queue\n\n## Settings\n\n```stop-hook\neffort: on -- working\n```\n\n"
    "## Promoted\n\n1. agent/plans/PLAN-a.md -- first plan\n"
)

_WORLD = pathlib.Path(tempfile.mkdtemp(prefix="test-effort-line-"))
atexit.register(shutil.rmtree, str(_WORLD), True)
REPO = _WORLD / "repo"
(REPO / "agent" / "plans").mkdir(parents=True)
(REPO / QUEUE_REL).write_text(QUEUE_TEXT, encoding="utf-8")
subprocess.run(["git", "init", "-q", str(REPO)], check=True)
QUEUE = REPO / QUEUE_REL
MARKER = REPO / ".git" / "rediacc-stop-off.json"
# The verb is run by its path in this checkout, the way the /r-pause command spells it.
VERB = pathlib.Path(_hookpath.__file__).resolve().parents[2] / "hooks" / "stop" / "worklist.py"


def _write(path, content, cwd=None):
    payload: dict = {
        "tool_name": "Write",
        "tool_input": {"file_path": str(path), "content": content},
    }
    if cwd is not None:
        payload["cwd"] = str(cwd)
    return payload


def _edit(path, old, new):
    return {
        "tool_name": "Edit",
        "tool_input": {"file_path": str(path), "old_string": old, "new_string": new},
    }


def _bash(command):
    return {"tool_name": "Bash", "tool_input": {"command": command}, "cwd": str(REPO)}


EDIT_CASES = [
    # (name, payload, refused?)
    (
        "Edit turning effort on into off",
        _edit(QUEUE, "effort: on -- working", "effort: off -- pause: x"),
        True,
    ),
    ("Edit changing only the note", _edit(QUEUE, "-- working", "-- other"), True),
    ("Edit deleting the effort line", _edit(QUEUE, "effort: on -- working\n", ""), True),
    (
        "Write of the whole file with an off line",
        _write(QUEUE, QUEUE_TEXT.replace("effort: on -- working", "effort: off -- pause: x")),
        True,
    ),
    (
        "MultiEdit whose second edit adds an off line",
        {
            "tool_name": "MultiEdit",
            "tool_input": {
                "file_path": str(QUEUE),
                "edits": [
                    {"old_string": "first plan", "new_string": "first"},
                    {"old_string": "## Promoted", "new_string": "effort: off\n## Promoted"},
                ],
            },
        },
        True,
    ),
    (
        "a relative path judged from the call's cwd",
        _write(QUEUE_REL, "effort: off\n", REPO),
        True,
    ),
    ("Write of the marker", _write(MARKER, '{"line_sha256": "x"}\n'), True),
    # --- allowed: the effort line is untouched, or the file is another ---
    ("Edit of a Promoted line", _edit(QUEUE, "first plan", "the first plan"), False),
    (
        "Write of the whole file with the same effort line",
        _write(QUEUE, QUEUE_TEXT + "2. agent/plans/PLAN-b.md -- second\n"),
        False,
    ),
    ("Edit whose old_string is absent", _edit(QUEUE, "no such text", "effort: off"), False),
    ("Write of another file naming effort", _write(REPO / "notes.md", "effort: off\n"), False),
    (
        "Write with no path",
        {"tool_name": "Write", "tool_input": {"content": "effort: off"}},
        False,
    ),
]

SHELL_CASES = [
    (
        "sed -i turning effort on into off",
        _bash("sed -i 's/^effort: on/effort: off/' agent/plans/QUEUE.md"),
        True,
    ),
    ("echo appending an off line", _bash("echo 'effort: off' >> agent/plans/QUEUE.md"), True),
    (
        "python heredoc rewriting the effort line",
        _bash(
            "python3 - <<'EOF'\n"
            "p = 'agent/plans/QUEUE.md'\n"
            "s = open(p).read().replace('effort: on', 'effort: off')\n"
            "open(p, 'w').write(s)\n"
            "EOF"
        ),
        True,
    ),
    ("echo into the marker", _bash("echo '{}' > .git/rediacc-stop-off.json"), True),
    ("cp onto the marker", _bash("cp /tmp/m.json .git/rediacc-stop-off.json"), True),
    ("tee into the marker", _bash("printf x | tee .git/rediacc-stop-off.json"), True),
    # --- allowed: no effort line or marker is written ---
    (
        "sed -i of a Promoted line",
        _bash("sed -i 's/first plan/the first plan/' agent/plans/QUEUE.md"),
        False,
    ),
    ("grep of the effort line", _bash("grep -n '^effort:' agent/plans/QUEUE.md"), False),
    ("cat of the marker", _bash("cat .git/rediacc-stop-off.json"), False),
    (
        "the --queue-set verb",
        _bash("python3 %s --queue-set abcdef12 effort=off -- 'pause: x'" % VERB),
        False,
    ),
    ("git add of QUEUE.md", _bash("git add agent/plans/QUEUE.md"), False),
]

STYLE = _edit_suite.Style(says=NEEDLE, width=52)


def main(halves=("edit", "shell")):
    total = 0
    if "edit" in halves:
        total += _edit_suite.judge(EDIT_STEM, EDIT_CASES, STYLE)
    if "shell" in halves:
        total += _edit_suite.judge(SHELL_STEM, SHELL_CASES, STYLE)
    return _edit_suite.finish(total)


if __name__ == "__main__":
    sys.exit(main())
