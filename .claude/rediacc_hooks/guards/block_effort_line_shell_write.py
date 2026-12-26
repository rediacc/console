"""Refuse a Bash command that writes the `effort:` line of agent/plans/QUEUE.md by hand, or writes the Stop hook's off marker: the shell half of `block_effort_line_edit`.

WHY (operator ruling 2026-12-09 on review finding 631de287.1). `effort: off` in agent/plans/QUEUE.md turns the Stop hook off, every check and the FLOOR included. The hook honours the line only when `worklist.py --queue-set` wrote it and left `<git-common-dir>/rediacc-stop-off.json` with the line's sha256; the edit tools are judged by `block_effort_line_edit`, and the same writes through the shell are judged here.

THE SHAPES, read from `shellscan.event_write_records` (the chain's one walk: redirects, `tee`, `sed -i`/`perl -i`, copies, removes, a Python program's write calls, and the writes it cannot read):

  1. A write that lands on agent/plans/QUEUE.md (in any checkout) while the command, or a script it runs by path, names `effort`. A shell write cannot be read for the line it leaves the way an Edit can, so the word is the test: `sed -i 's/^effort: on/effort: off/' agent/plans/QUEUE.md` is refused, `sed -i 's/old plan/new plan/' agent/plans/QUEUE.md` passes.
  2. Any write of a file named `rediacc-stop-off.json`: the marker is the verb's alone.
  3. A write this walk cannot read (`unknown`) in a command naming the marker, or naming QUEUE.md and `effort`.
  4. A copy (`cp`/`mv`/`install`/`ln`/`rsync`) onto QUEUE.md whose source's `effort:` lines differ from the file's (#52a62529), read by block_suppressions_shell_write's `copied_texts` and judged by the edit half's `_effort_lines`. A source this hook cannot read FAILS OPEN, as shape 1 already refuses any such copy in a command naming `effort`. RESIDUE: a path assembled at run time is not read; it cannot turn the hook off, which still compares the line with the marker the verb wrote.

THE VERB PASSES WITHOUT AN EXCEPTION LIST: `python3 .claude/hooks/stop/worklist.py --queue-set <me> effort=off -- pause: <why>` names neither QUEUE.md nor the marker on its command line, and the paths it writes are built inside wl_cli, which no reading here follows.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); its cases live in `test-block_effort_line_edit.py` (the harness for both halves), run alone by `test-block_effort_line_shell_write.py`, and it is judged against its own DEFECT.
"""

import os
import pathlib
import re

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import block_suppressions_shell_write, tables
from rediacc_hooks.guards.block_effort_line_edit import _current, _effort_lines

__getattr__ = tables("block_effort_line_shell_write", "EDGE_CASES")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 79

# The marker test is the guard's shape 2: with it gone `echo '{}' > .git/rediacc-stop-off.json` passes.
DEFECT = ("        if marker:\n", "        if False:\n")

# A command naming neither file cannot write either, and most commands do not, so the walk is read for nothing else.
_PREFILTER = re.compile(r"QUEUE\.md|rediacc-stop-off")
QUEUE = re.compile(r"(?:\A|/)agent/plans/QUEUE\.md\Z")
MARKER_NAME = "rediacc-stop-off.json"
EFFORT = re.compile(r"\beffort\b", re.IGNORECASE)

VERB = "python3 .claude/hooks/stop/worklist.py --queue-set <me> effort=<on|proof|off> [-- pause: <why>]"

MESSAGE = (
    "BLOCKED: this command %s.\n"
    "\n"
    "`effort: off` in agent/plans/QUEUE.md turns the Stop hook off, every check and the FLOOR\n"
    "included, so the line is written only by the verb, which refuses `off` without a pause note\n"
    "and leaves the marker the hook checks; a hand-written line or marker is not honoured and is\n"
    "refused here (operator ruling 2026-12-09, review finding 631de287.1). Other QUEUE.md edits\n"
    "through the shell pass when the command does not name `effort`; the Edit tool judges the\n"
    "line exactly.\n"
    "\n"
    "  set the level:  " + VERB + "\n"
    "  pause:          /r-pause\n"
)


def _offending(cmd, cwd, records):
    """A short description of the first hand write of the effort line or the marker in `cmd`, or ""."""
    texts = [cmd, *shellscan.interpreter_scripts(cmd, cwd)]
    if not any(_PREFILTER.search(t) for t in texts):
        return ""
    names_effort = any(EFFORT.search(t) for t in texts)
    names_marker = any(MARKER_NAME in t for t in texts)
    names_queue = any("QUEUE.md" in t for t in texts)
    for write in records:
        path = os.path.normpath(write.path.replace("\\", "/")) if write.path else ""
        marker = bool(path) and os.path.basename(path) == MARKER_NAME
        if marker:
            return "writes the Stop hook's off marker %s (%s)" % (write.word or path, write.how)
        if path and QUEUE.search(path) and names_effort:
            return "writes %s and names `effort` (%s)" % (write.word or path, write.how)
        if path and QUEUE.search(path) and write.how == "copy":
            before = _effort_lines(_current(pathlib.Path(path)))
            for source, text in block_suppressions_shell_write.copied_texts(write.run, cwd):
                if text is not None and _effort_lines(text) != before:
                    return "copies %s onto %s, changing its `effort:` line" % (source, write.word)
        if write.how == "unknown" and (names_marker or (names_queue and names_effort)):
            return "makes a write this hook cannot read (%s) beside %s" % (
                shellscan.UNJUDGEABLE_REASON,
                "the off marker" if names_marker else "QUEUE.md and `effort`",
            )
    return ""


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    cwd = ev.default(("cwd",), str(hookio.repo_root()))
    what = _offending(cmd, cwd, shellscan.event_write_records(ev))
    if not what:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % what)
    return hookio.DENY
