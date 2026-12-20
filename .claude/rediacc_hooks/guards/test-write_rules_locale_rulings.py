#!/usr/bin/env python3
"""Controls for the locale rulings file on the agent_store row of `_write_rules.ROWS` (review d0f97b0d.1).

check:ci-i18n-locale-only admits a ruling entry its base copy lacks on a well-formed `asked: ASKED:<minute>Z` alone, because CI has no transcript to check the minute against. `worklist.py --locale-ruling` is where the minute is matched to an operator answer, so it must be the file's one writer: a hand edit with a copied minute is the forgery. The row is read by both halves, `block_guarded_path_edit` (Edit/Write/MultiEdit/NotebookEdit) and `block_agent_store_shell_write` (redirect, tee, copy, in-place edit, remove), so both are driven here through dispatch.py, each way.

THE PLANTS. Each half is run again with the locale alternative removed from the row (the row as it stood before this file existed), and at least one refusal case of each half must turn: a suite that stays green without the alternative is not testing it. The guards' own DEFECT and MUTANTS are judged by their own suites.

    python3 .claude/rediacc_hooks/guards/test-write_rules_locale_rulings.py
"""

import importlib
import json
import pathlib
import re
import sys

import _hookpath

from rediacc_hooks import hookio
from rediacc_hooks.guards import _edit_suite, _write_rules

REPO = pathlib.Path(__file__).resolve().parents[3]
RULINGS = "scripts/data/locale-only-rulings.json"
SAYS = "--locale-ruling"
EDIT = "block_guarded_path_edit"
SHELL = "block_agent_store_shell_write"


def edit(tool, rel):
    tin = {"file_path": str(REPO / rel)}
    if tool == "Write":
        tin["content"] = "{}\n"
    else:
        tin.update({"old_string": "{", "new_string": "{ "})
    return {"tool_name": tool, "tool_input": tin, "cwd": str(REPO)}


def bash(cmd):
    return {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": str(REPO)}


EDIT_CASES = [
    ("Write of the rulings file", edit("Write", RULINGS), True),
    ("Edit of the rulings file", edit("Edit", RULINGS), True),
    ("MultiEdit of the rulings file", edit("MultiEdit", RULINGS), True),
    (
        "Write of the rulings file through a .. detour",
        edit("Write", "scripts/x/../data/locale-only-rulings.json"),
        True,
    ),
    ("Write of another data file", edit("Write", "scripts/data/doc-registry-preport.json"), False),
    ("Write of a sibling named like a backup", edit("Write", RULINGS + ".bak"), False),
    (
        "Edit of a translation file",
        edit("Edit", "packages/www/src/i18n/translations/tr.json"),
        False,
    ),
    (
        "Edit of the gate that reads the file",
        edit("Edit", "scripts/gates/check-locale-only-edits.ts"),
        False,
    ),
]

SHELL_CASES = [
    ("redirect onto the rulings file", bash("echo '{}' > %s" % RULINGS), True),
    ("tee onto the rulings file", bash("printf x | tee %s" % RULINGS), True),
    ("copy onto the rulings file", bash("cp /tmp/forged.json %s" % RULINGS), True),
    ("in-place edit of the rulings file", bash("sed -i 's/a/b/' %s" % RULINGS), True),
    ("remove of the rulings file", bash("rm %s" % RULINGS), True),
    ("reading the file with cat", bash("cat %s" % RULINGS), False),
    ("reading the file with jq", bash("jq '.rulings | length' %s" % RULINGS), False),
    ("staging the file", bash("git add -- %s" % RULINGS), False),
    ("redirect onto another data file", bash("echo x > scripts/data/other-notes.json"), False),
]

STYLE = _edit_suite.Style(says=SAYS, width=56)

# The row as it stood before the locale alternative: the plant both halves are run against.
_BEFORE = re.compile(
    r"(\A|/)agent/(?:(?:reggate|worklist|ledgers)/?\Z|reggate/[^/]"
    r"|worklist/[^/]+\.jsonl\Z|ledgers/(?!live-proof\.jsonl\Z)[^/]+\.jsonl\Z)"
)


def without_alternative(stem):
    """A runner over `stem` in-process, with the agent_store row's path swapped for `_BEFORE` wherever the guard bound it."""
    guard = importlib.import_module("rediacc_hooks.guards.%s" % stem)
    row = _write_rules.ROWS["agent_store"]
    planted = row._replace(path=_BEFORE)
    saved = {
        name: getattr(guard, name)
        for name in ("AGENT_STORE", "RULE", "STORE_PATH")
        if hasattr(guard, name)
    }

    def run(_stem, payload):
        for name in saved:
            setattr(guard, name, _BEFORE if name == "STORE_PATH" else planted)
        try:
            event = hookio.Event(json.dumps(payload))
            rc = guard.run(event)
            _rc, out, err = event.result(rc)
            return rc, out + err
        finally:
            for name, value in saved.items():
                setattr(guard, name, value)

    return run


total = 0
for stem, cases in ((EDIT, EDIT_CASES), (SHELL, SHELL_CASES)):
    print("== %s" % stem)
    total += _edit_suite.run_cases(stem, cases, _edit_suite.via_dispatch, STYLE)
    refusals = sum(1 for c in cases if c[2])
    if refusals < _edit_suite.FLOOR or len(cases) - refusals < _edit_suite.FLOOR:
        print("FLOOR: at least %d cases of each direction" % _edit_suite.FLOOR)
        total += 1
    turned = _edit_suite.run_cases(
        stem, [c for c in cases if c[2]], without_alternative(stem), STYLE, quiet=True
    )
    print(
        "the locale alternative removed from the row: %d of %d refusal(s) turn%s"
        % (turned, refusals, "" if turned else "  *** the suite cannot fail ***")
    )
    total += turned == 0

sys.exit(_edit_suite.finish(total))
