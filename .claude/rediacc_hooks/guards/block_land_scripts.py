"""Refuse a Bash command that runs a script under .ci/cache/ whose text calls `worktree land --batch`.

WHY (operator ruling #c5ade565 (c)). A session wrote its own chain script (`.ci/cache/pause/<session>/land-next53.sh`): wait on the previous script's log with `until grep -q '^batch rc='`, then `REDIACC_LAND_LOCK_WAIT=7200 ./run.sh worktree land --batch <ids> --all --me <session>`, then perhaps a proof cycle. Two sessions' chains raced for the land lock, and neither could be asked what it was waiting on. `./run.sh worktree land --queue <ids> --me <session> [--then proof-cycle[:<targets>]]` is the one general form: an ordered, locked queue with one detached drainer, one log per entry ending in a `batch rc=` line, and `--queue --status` to read it.

WHAT IS READ. The command's segments (split on `;`, `&`, `|`, newlines and parentheses) are walked for the script a segment runs: the first word, after env assignments and the wrappers `bash`, `sh`, `source`, `.`, `nohup`, `setsid`, `exec`, `env` (with its `-u`, `-C` and `-S` values), `time` and `timeout` (with its `-k`/`-s` values, `--kill-after=`, `--signal=` and the duration). A relative script is resolved against the `cd` (or `pushd`) segments before it in the same command, so `cd .ci/cache/pause/d && bash land-next.sh` reads `land-next.sh` in that directory (a `cd` inside a subshell is followed past its closing parenthesis, which can only over-refuse). When the resolved path contains `.ci/cache/` and names a file whose text holds `worktree land --batch` (or `--batch-all`), the command is refused. A text file there over 1 MiB cannot be read, and is refused by its own message (a binary over that size is not a script and passes). A script that is only read (`cat`, `grep`, `rm`), a script under `.ci/cache/` without the phrase, a script elsewhere, and `land --queue` itself all pass.

RESIDUE: a script that builds the phrase at run time, one that reaches the land verb through another script, one written by the same command that runs it (its text is not on disk yet), a `cd` whose target is a variable other than `$CLAUDE_PROJECT_DIR` or `~`, and a cwd changed by anything but `cd` and `pushd` are not read.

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
DEFECT = ('    return "yes" if LAND_BATCH.search(text) else "no"', '    return "no"')

CACHE_DIR = ".ci/cache/"
LAND_BATCH = re.compile(r"worktree\s+land\s+--batch(-all)?(\s|$)")
SEPARATORS = str.maketrans(dict.fromkeys(";&|()", "\n"))
WRAPPERS = frozenset(
    ("bash", "sh", "source", ".", "nohup", "setsid", "exec", "env", "time", "timeout", "command")
)
MAX_BYTES = 1 << 20
TEXT_PROBE = 8192
# `timeout` and `env` options that take the next word as their value.
VALUE_OPTIONS = {
    "timeout": frozenset(("-k", "-s", "--kill-after", "--signal")),
    "env": frozenset(("-u", "-C", "-S", "--unset", "--chdir", "--split-string")),
}
CD_WORDS = frozenset(("cd", "pushd"))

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

TOO_LARGE = (
    "BLOCKED: %s is a text script too large for this guard to read (over 1 MiB), so it cannot be\n"
    "shown not to call `worktree land --batch`.\n"
    "\n"
    "A landing chain script is a few lines. Split the script, or use the landing queue:\n"
    "\n"
    "  ./run.sh worktree land --queue <lease id>... --me <prefix> [--then proof-cycle[:<targets>]]\n"
)


def _words(segment):
    try:
        return shlex.split(segment)
    except ValueError:
        return segment.split()


def _script_of(segment):
    words = _words(segment)
    i = 0
    while i < len(words):
        word = words[i]
        i += 1
        if re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", word):
            continue
        if word in WRAPPERS:
            wrapper = word
            # A wrapper's own options come first; the ones that take a value swallow the next word too.
            while i < len(words) and words[i].startswith("-") and words[i] != "-":
                option = words[i]
                i += 1
                if option in VALUE_OPTIONS.get(wrapper, ()) and i < len(words):
                    i += 1
            if wrapper == "timeout" and i < len(words):
                i += 1  # the duration
            continue
        if word.startswith("-"):
            continue
        return word
    return None


def _cd_target(segment):
    """`(is_cd, target)` for a `cd`/`pushd` segment: the directory word, or None when it names none this guard can follow (`cd`, `cd -`, `$OLDPWD`)."""
    words = _words(segment)
    if not words or words[0] not in CD_WORDS:
        return False, None
    rest = [w for w in words[1:] if w not in ("-P", "-L", "-e", "-@", "--")]
    if (
        len(rest) != 1
        or rest[0] == "-"
        or "$" in rest[0].replace("${CLAUDE_PROJECT_DIR}", "").replace("$CLAUDE_PROJECT_DIR", "")
    ):
        return True, None
    return True, rest[0]


def _resolve(word, ev, cwd=None):
    expanded = word.replace("${CLAUDE_PROJECT_DIR}", ev.project_dir).replace(
        "$CLAUDE_PROJECT_DIR", ev.project_dir
    )
    expanded = os.path.expanduser(expanded)
    if not os.path.isabs(expanded):
        expanded = os.path.join(cwd or ev.field("cwd") or ev.cwd, expanded)
    return os.path.normpath(expanded)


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


def run(ev):
    cmd = ev.raw("tool_input", "command")
    if not cmd or "cache" not in cmd:
        return hookio.ALLOW
    cwd = None
    for segment in cmd.translate(SEPARATORS).splitlines():
        is_cd, target = _cd_target(segment)
        if is_cd:
            cwd = _resolve(target, ev, cwd) if target else None
            continue
        word = _script_of(segment)
        if not word:
            continue
        path = _resolve(word, ev, cwd)
        if CACHE_DIR not in path.replace(os.sep, "/") or not os.path.isfile(path):
            continue
        verdict = _reads_as_chain(path)
        if verdict == "yes":
            ev.warn(MESSAGE % path)
            return hookio.DENY
        if verdict == "big":
            ev.warn(TOO_LARGE % path)
            return hookio.DENY
    return hookio.ALLOW
