"""Refuse a Bash command that runs a script under .ci/cache/ whose text calls `worktree land --batch`.

WHY (operator ruling #c5ade565 (c)). A session wrote its own chain script (`.ci/cache/pause/<session>/land-next53.sh`): wait on the previous script's log with `until grep -q '^batch rc='`, then `REDIACC_LAND_LOCK_WAIT=7200 ./run.sh worktree land --batch <ids> --all --me <session>`, then perhaps a proof cycle. Two sessions' chains raced for the land lock, and neither could be asked what it was waiting on. `./run.sh worktree land --queue <ids> --me <session> [--then proof-cycle[:<targets>]]` is the one general form: an ordered, locked queue with one detached drainer, one log per entry ending in a `batch rc=` line, and `--queue --status` to read it.

WHAT IS READ. The command's segments (split on `;`, `&`, `|`, newlines and parentheses) are walked for the script a segment runs: the first word, after env assignments and the wrappers `bash`, `sh`, `source`, `.`, `nohup`, `setsid`, `exec`, `env`, `time` and `timeout <n>`. When that word is a path containing `.ci/cache/` and names a file whose text holds `worktree land --batch` (or `--batch-all`), the command is refused. A script that is only read (`cat`, `grep`, `rm`), a script under `.ci/cache/` without the phrase, a script elsewhere, and `land --queue` itself all pass.

RESIDUE: a script that builds the phrase at run time, one that reaches the land verb through another script, and one written by the same command that runs it (its text is not on disk yet) are not read.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`); `test-block_land_scripts.py` beside it is its suite, and its DEFECT is planted there.
"""

import os
import re
import shlex

from rediacc_hooks import hookio
from rediacc_hooks.guards import tables

__getattr__ = tables("block_land_scripts", "EDGE_CASES", "ENVS", "FIXTURES", "WORLD")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 77

# The match on the script's text is the whole guard: with it gone no chain script is refused.
DEFECT = ("    return bool(LAND_BATCH.search(text))", "    return False")

CACHE_DIR = ".ci/cache/"
LAND_BATCH = re.compile(r"worktree\s+land\s+--batch(-all)?(\s|$)")
SEPARATORS = str.maketrans(dict.fromkeys(";&|()", "\n"))
WRAPPERS = frozenset(
    ("bash", "sh", "source", ".", "nohup", "setsid", "exec", "env", "time", "timeout", "command")
)
MAX_BYTES = 1 << 20

MESSAGE = (
    "BLOCKED: %s is a session-local landing chain script (it calls `worktree land --batch`).\n"
    "\n"
    "Chain scripts that wait on a previous log and then land race each other for the land lock and\n"
    "cannot be listed or ordered. Use the landing queue instead:\n"
    "\n"
    "  ./run.sh worktree land --queue <lease id>... --me <prefix> [--then proof-cycle[:<targets>]]\n"
    "  ./run.sh worktree land --queue --status\n"
    "\n"
    "It appends the entry under a lock, starts one detached drainer when none runs, lands the entries\n"
    "in order under the land lock (REDIACC_LAND_LOCK_WAIT 7200 s), and writes one log per entry under\n"
    "<git-common-dir>/rediacc-land-queue/<n>.log ending in a `batch rc=` line.\n"
)


def _script_of(segment):
    try:
        words = shlex.split(segment)
    except ValueError:
        words = segment.split()
    skipping_timeout_value = False
    for word in words:
        if skipping_timeout_value:
            skipping_timeout_value = False
            if word.isdigit() or word[:1].isdigit():
                continue
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", word) or word.startswith("-"):
            continue
        if word in WRAPPERS:
            skipping_timeout_value = word == "timeout"
            continue
        return word
    return None


def _resolve(word, ev):
    expanded = word.replace("${CLAUDE_PROJECT_DIR}", ev.project_dir).replace(
        "$CLAUDE_PROJECT_DIR", ev.project_dir
    )
    expanded = os.path.expanduser(expanded)
    if not os.path.isabs(expanded):
        expanded = os.path.join(ev.field("cwd") or ev.cwd, expanded)
    return os.path.normpath(expanded)


def _calls_land_batch(path):
    try:
        if os.path.getsize(path) > MAX_BYTES:
            return False
        with open(path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except OSError:
        return False
    return bool(LAND_BATCH.search(text))


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if not cmd or CACHE_DIR not in cmd:
        return hookio.ALLOW
    for segment in cmd.translate(SEPARATORS).splitlines():
        word = _script_of(segment)
        if not word or CACHE_DIR not in word:
            continue
        path = _resolve(word, ev)
        if os.path.isfile(path) and _calls_land_batch(path):
            ev.warn(MESSAGE % path)
            return hookio.DENY
    return hookio.ALLOW
