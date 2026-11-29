"""Refuse a Bash command that writes scripts/ci-runner/manifest.ts or scripts/ci-runner/gates.lock.json by hand: the shell half of block_gate_contract_edit.

WHY (agent/plans/PLAN-ciquick-gate-contract.md C2). The edit half judges the contract of a manifest entry from the text an Edit or Write would leave; a `sed -i`, a redirect or a Python heredoc reaches the same two files around it, and the lock is generated, so a hand write there is drift by definition. The generators are processes whose command words name neither file (`npm run gen:gates-lock`, `npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write`, `npx tsx scripts/gate-bind.ts --write`), so they pass without an exception list: nothing below takes an interpreter's argv as a write.

WHAT COUNTS AS A WRITE, read by the lexer and never by a regex over the raw text, so `cat`, `grep`, `jq`, `git diff` and `git commit -- <path>` all pass: every record of the chain's one walk (`shellscan.event_write_records`: a redirect, `tee`, an in-place `sed`/`perl`, a copier, `truncate`, `rm`, a Python write call's string target) judged where it lands, and interpreter code (node, perl, ruby, Python the walk does not parse) with a line naming either file beside write code.

RESIDUE: a path assembled from parts in non-Python code, and a tracked script edited to write the file and then run, are not read. check:ci-gate-contract and check:ci-gates-lock still judge the result.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_gate_contract_shell_write.py` beside it and against its own DEFECT, never against a golden.
"""

import os
import re

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import tables

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 74
__getattr__ = tables("block_gate_contract_shell_write", "EDGE_CASES")

# The landing test is the whole guard: with it gone no record lands on either file.
DEFECT = ("    return bool(TARGET.search(norm))", "    return False")

TARGET = re.compile(r"(\A|/)scripts/ci-runner/(manifest\.ts|gates\.lock\.json)\Z")
TARGET_TEXT = re.compile(r"scripts/ci-runner/(manifest\.ts|gates\.lock\.json)")
INTERPRETERS = shellscan.INTERPRETER_NAMES
WRITE_CODE = re.compile(
    r"open\([^)]*,\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|\.open\(\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]"
    r"|write_text|write_bytes|os\.replace|os\.rename|shutil\.(copy|move)|unlink|writeFileSync|appendFileSync|createWriteStream"
)
_WRITES = frozenset(
    (
        "redirect",
        "append",
        "tee",
        "in-place",
        "copy",
        "option",
        "truncate",
        "remove",
        "interpreter",
        "unread",
    )
)

MESSAGE = (
    "BLOCKED: this command writes %s by hand (%s).\n"
    "\n"
    "manifest.ts is edited with the Edit tool, where block_gate_contract_edit checks a new gate's\n"
    "contract (inputs, reuse kind, budget; agent/plans/PLAN-ciquick-gate-contract.md, Design), and\n"
    "gates.lock.json is generated: run `npm run gen:gates-lock`. Inputs are traced, never typed:\n"
    "`npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write`. See .claude/agents/gate-author.md.\n"
)


def _lands(path, cwd):
    if not path or len(path) > shellscan.PATH_MAX or "\n" in path or "\0" in path:
        return False
    joined = path if os.path.isabs(path) else os.path.join(cwd, path)
    try:
        norm = os.path.realpath(joined).replace("\\", "/")
    except (OSError, ValueError):
        norm = os.path.normpath(joined).replace("\\", "/")
    return bool(TARGET.search(norm))


def _offending(cmd, cwd, records):
    for write in records:
        if write.how in _WRITES and _lands(write.path, cwd):
            name = write.run.name.rsplit("/", 1)[-1] if write.run is not None else "a command"
            return write.path, "%s, %s" % (name, write.how)
    for run in shellscan.every_run(cmd):
        name = run.name.rsplit("/", 1)[-1]
        if not name.startswith(INTERPRETERS):
            continue
        text, kind = shellscan.interpreter_program(run, cmd, cwd)
        code = " ".join(run.argv) + "\n" + (text or "")
        if kind == "unjudgeable" and TARGET_TEXT.search(cmd) and WRITE_CODE.search(cmd):
            return "a gate registry file", "%s code this hook cannot read" % name
        for line in code.splitlines():
            m = TARGET_TEXT.search(line)
            if m and WRITE_CODE.search(line):
                return m.group(0), "%s code" % name
    return None, ""


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    try:
        cwd = ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        cwd = ev.cwd
    path, how = _offending(cmd, cwd, shellscan.event_write_records(ev))
    if not how:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % (path, how))
    return hookio.DENY
