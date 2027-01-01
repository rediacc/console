"""Refuse a Bash command that runs a script under .ci/cache/ whose text calls `worktree land --batch`.

WHY (operator ruling #c5ade565 (c)). A session wrote its own chain script (`.ci/cache/pause/<session>/land-next53.sh`): wait on the previous script's log with `until grep -q '^batch rc='`, then `REDIACC_LAND_LOCK_WAIT=7200 ./run.sh worktree land --batch <ids> --all --me <session>`, then perhaps a proof cycle. Two sessions' chains raced for the land lock, and neither could be asked what it was waiting on. `./run.sh worktree land --queue <ids> --me <session> [--then proof-cycle[:<targets>]]` is the one general form: an ordered, locked queue with one detached drainer, one log per entry ending in a `batch rc=` line, and `--queue --status` to read it.

WHAT IS READ. Every command bash would run (`shellscan.every_run`: behind any prefix command such as `timeout -k 5 600`, `env -i`, `nice -n 5`, `nohup`, `setsid`, `stdbuf -oL`, `exec -a n`, `sudo`, inside `bash -c`, `eval` and a substitution) is asked which script file it executes (`shellscan.script_target`: a shell's script operand past its options, `source`/`.`, an interpreter's file, or a command run by path), resolved against the run's own directory after every literal `cd`, `pushd` and `env -C`, with `$CLAUDE_PROJECT_DIR` and `~` expanded. A `cd` inside a subshell stays there. When that file, as typed or as it resolves through links, lies under `.ci/cache/` and its text holds `worktree land --batch` (or `--batch-all`), the command is refused. A text file there over 1 MiB cannot be read, and is refused by its own message (a binary over that size is not a script and passes). A script that is only read (`cat`, `grep`, `rm`), a syntax check (`bash -n`), a script under `.ci/cache/` without the phrase, a script elsewhere, and `land --queue` itself all pass.

RESIDUE: a script that builds the phrase at run time, one that reaches the land verb through another script, one written by the same command that runs it (its text is not on disk yet), one fed by `xargs`, and a directory named through a variable other than `$CLAUDE_PROJECT_DIR` are not read.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); `test-block_land_scripts.py` beside it is its suite, and its DEFECT is planted there.
"""

import os
import re

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import tables

__getattr__ = tables("block_land_scripts", "EDGE_CASES", "ENVS", "FIXTURES", "WORLD")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 77

# The match on the script's text is the whole guard: with it gone no chain script is refused.
DEFECT = ('    return "yes" if LAND_BATCH.search(text) else "no"', '    return "no"')

CACHE_DIR = ".ci/cache/"
LAND_BATCH = re.compile(r"worktree\s+land\s+--batch(-all)?(\s|$)")
MAX_BYTES = 1 << 20
TEXT_PROBE = 8192

MESSAGE = (
    "BLOCKED: %s is a session-local landing chain script (it calls `worktree land --batch`).\n"
    "\n"
    "Chain scripts that wait on a previous log and then land race each other for the land lock and\n"
    "cannot be listed or ordered. Use the landing queue instead:\n"
    "\n"
    "  ./run.sh worktree land --queue <lease id>... --me <prefix> [--repair <area>|all] [--then proof-cycle[:<targets>]]\n"
    "  ./run.sh worktree land --queue --status\n"
    "\n"
    "It appends the entry under a lock, starts one detached drainer when none runs, lands the entries\n"
    "in order under the land lock (REDIACC_LAND_LOCK_WAIT 7200 s), and writes one log per entry under\n"
    "<git-common-dir>/rediacc-land-queue/<n>.log ending in a `batch rc=` line.\n"
)

TOO_LARGE = (
    "BLOCKED: %s is a text script too large for this guard to read (over 1 MiB), so it cannot be\n"
    "shown not to call `worktree land --batch`.\n"
    "\n"
    "A landing chain script is a few lines. Split the script, or use the landing queue:\n"
    "\n"
    "  ./run.sh worktree land --queue <lease id>... --me <prefix> [--repair <area>|all] [--then proof-cycle[:<targets>]]\n"
)


def _reads_as_chain(path):
    """`"yes"` when the script's text calls the batch verb, `"big"` when it is a text file too large to read, else `"no"`."""
    try:
        if os.path.getsize(path) > MAX_BYTES:
            with open(path, "rb") as handle:
                return "no" if b"\x00" in handle.read(TEXT_PROBE) else "big"
        with open(path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except OSError:
        return "no"
    return "yes" if LAND_BATCH.search(text) else "no"


def _in_cache(path):
    """Is `path`, as typed or as it resolves through links, under `.ci/cache/`?"""
    return any(CACHE_DIR in p.replace(os.sep, "/") for p in (path, os.path.realpath(path)))


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    cwd = ev.field("cwd") or ev.cwd
    for one in shellscan.every_run(cmd):
        path = shellscan.script_target(one, cwd, cmd, project_dir=ev.project_dir)
        if not path or not _in_cache(path) or not os.path.isfile(path):
            continue
        verdict = _reads_as_chain(path)
        if verdict == "yes":
            ev.warn(MESSAGE % path)
            return hookio.DENY
        if verdict == "big":
            ev.warn(TOO_LARGE % path)
            return hookio.DENY
    return hookio.ALLOW
