"""Refuse an Edit, Write, MultiEdit or NotebookEdit that changes the `effort:` line of agent/plans/QUEUE.md, or that writes the Stop hook's off marker: the edit-tool half of the off switch's ownership.

WHY (operator ruling 2026-12-09 on review finding 631de287.1). `effort: off` in agent/plans/QUEUE.md makes the Stop hook exit at once and run no check, the FLOOR included, so one hand edit silenced every Stop check. The line is now honoured only when `worklist.py --queue-set <me> effort=...` wrote it: that verb refuses `off` without a `pause: <why>` note and leaves `<git-common-dir>/rediacc-stop-off.json` holding the off line's sha256, which the hook's `_effort_off` compares. This guard refuses the two hand routes around the verb: an edit that changes the line, and a write of the marker. Every other QUEUE.md edit passes, so promoting a plan or editing the prose is untouched.

WHAT IS JUDGED. The `effort:` lines (any line starting `effort:`) of the text the call would leave (`_write_rules.result_text`) against the file on disk; a call that leaves them as they were passes, and so does an Edit the tool itself would reject. The QUEUE.md landing is any path ending `agent/plans/QUEUE.md`, in this checkout or another (a lease, the landing tree), and the marker any file named `rediacc-stop-off.json`, both read where the write lands (`hookio.landing`).

THE SHELL HALF is `block_effort_line_shell_write` (pre-bash). A guard declares one chain, so the pair is two modules.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_effort_line_edit.py` beside it, which drives both halves, and against its own DEFECT, never against a golden.
"""

import os
import pathlib
import re

from rediacc_hooks import hookio
from rediacc_hooks.guards import _write_rules, tables

__getattr__ = tables("block_effort_line_edit", "EDGE_CASES")

CHAIN = "pre-edit"
OWN_SUITE = True
ORDER = 19

# The line comparison is the guard's QUEUE.md half: with it gone an edit turning `effort: on` into `effort: off` passes.
DEFECT = ("    if _effort_lines(after) != _effort_lines(before):", "    if False:")

QUEUE = re.compile(r"(?:\A|/)agent/plans/QUEUE\.md\Z")
MARKER_NAME = "rediacc-stop-off.json"
EFFORT_LINE = re.compile(r"(?m)^effort:.*$")

VERB = "python3 .claude/hooks/stop/worklist.py --queue-set <me> effort=<on|proof|off> [-- pause: <why>]"

MESSAGE = (
    "BLOCKED: this %s would %s.\n"
    "\n"
    "`effort: off` in agent/plans/QUEUE.md turns the Stop hook off, every check and the FLOOR\n"
    "included, so the line is written only by the verb, which refuses `off` without a pause note\n"
    "and leaves the marker the hook checks; a hand-written line or marker is not honoured and is\n"
    "refused here (operator ruling 2026-12-09, review finding 631de287.1). Every other QUEUE.md\n"
    "edit is allowed.\n"
    "\n"
    "  set the level:  " + VERB + "\n"
    "  pause:          /r-pause\n"
)


def _effort_lines(text):
    return EFFORT_LINE.findall(text or "")


def _current(path):
    try:
        return path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return ""
    except (OSError, UnicodeDecodeError):
        return None


def run(ev):
    doc = ev.doc
    if not isinstance(doc, dict):
        return hookio.ALLOW
    given = ev.first(("tool_input", "file_path"), ("tool_input", "notebook_path"))
    if not given or given == "null":
        return hookio.ALLOW
    absolute, _judged, shown = hookio.landing(given, ev.field("cwd") or None)
    tool = ev.field("tool_name") or "edit"
    if os.path.basename(absolute) == MARKER_NAME:
        ev.warn_raw(MESSAGE % (tool, "write the Stop hook's off marker %s" % shown))
        return hookio.DENY
    if not QUEUE.search(absolute.replace("\\", "/")):
        return hookio.ALLOW
    path = pathlib.Path(absolute)
    after, _why = _write_rules.result_text(doc, path)
    if after is None:
        return hookio.ALLOW
    before = _current(path)
    if before is None:
        # A QUEUE.md this hook cannot read is judged against no line, so a write that leaves any `effort:` line is refused rather than passed unread.
        before = ""
    if _effort_lines(after) != _effort_lines(before):
        ev.warn_raw(MESSAGE % (tool, "change the `effort:` line of %s" % shown))
        return hookio.DENY
    return hookio.ALLOW
