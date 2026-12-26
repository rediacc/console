"""What a background poll loop is waiting on, and whether that can still come true.

THE DEFECT (operator finding, 2026-12-05). Three background shells started by writers ran `for i in $(seq 1 60); do l=$(git -C <tree> log --grep 'Lease: d778be9d-500' --oneline | head -1); if [ -n "$l" ]; then ...; exit 0; fi; sleep 60; done` and waited 33-41 minutes on a trailer no landed commit carried. The pure-wait check-in labelled each one "silent but its OS process is VERIFIED ALIVE (a loop that prints only at the end is healthy)", and the lead confirmed them as fine. An alive process proves the loop is still looping, never that its wait can end.

So for a shell whose command is a poll loop (`for`/`while`/`until` with a `sleep`), this module names the condition the loop waits on, and past POLL_WAIT_MIN of silence the check-in row says POLL WAITING with that condition instead of "healthy". Where the condition is a read-only `git [-C <dir>] log --grep <pat>` or `grep -q <pat> <file>`, it is evaluated ONCE: the argv is rebuilt here from an allowlist (never the loop's own text, never a shell), the pattern is one argument, and the run is bounded by EVAL_TIMEOUT_S. Anything outside the allowlist is reported `unevaluated: <why>`, never as healthy.

A GREP FED BY A PIPE (2026-12-07). `grep -q <pat>` with no file reads the previous command of its pipeline. When that command is an allowlisted read-only reader of one literal file (`cat`, `head`, `tail`, `wc`; `_feed`), both are rebuilt here and run as one bounded pipeline. When it is any other command (`gh run view 5 | grep -q completed`, `... | wc -l | grep -qE '^ 480 '`), the evaluator does not run it, and the condition is HEALTHY-SILENT (`silent`): the row names it under the old VERIFIED ALIVE wording and the check-in is not fired for it. A pipeline whose producer is not a probe asks nothing the evaluator can answer, so reporting it POLL WAITING "unevaluated" accused a healthy loop every stop. `-v` (`grep -vq pending <file>`) is in the evaluable set: it inverts the match and reads nothing new.
"""

from __future__ import annotations

import os
import re
import shlex
import subprocess
from typing import Any, cast

# Silence past which a poll loop's row stops saying "healthy" (operator brief 2026-12-05: 20 minutes).
POLL_WAIT_MIN = int(os.environ.get("WORKLIST_POLL_WAIT_MIN", "20"))
EVAL_TIMEOUT_S = 2.0
CLIP = 120
# The `why` of a grep reading its pipeline's previous command when that command is no `_feed` reader: a healthy-silent condition, never POLL WAITING (module docstring).
SILENT_WHY = "its input is the output of a command the evaluator does not run"

_LOOP = re.compile(r"(?:^|[;&|(\s])(for|while|until)\s")
_DO = re.compile(r"(?:^|[;\s])do(?:\s|$)")
_SLEEP = re.compile(r"(?:^|[;&|(\s])sleep\s+\S")
_HEAD = re.compile(r"(?:^|[;&|(\s])(while|until)\s+(.*?)\s*;?\s*\bdo\b", re.DOTALL)
_IF = re.compile(r"(?:^|[;&|(\s])if\s+(.*?)\s*;?\s*\bthen\b", re.DOTALL)
_KEYWORDS = {"do", "then", "if", "elif", "while", "until", "!", "{", "else"}
_SAFE_REF = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/@^~-]*$")
_EXPANSION = re.compile(r"[$`]")
_GLOB = re.compile(r"[*?\[]")


def _clip(text: str) -> str:
    text = " ".join(text.split())
    return text if len(text) <= CLIP else text[: CLIP - 3] + "..."


def is_poll_loop(command: str) -> bool:
    """A `for`/`while`/`until` loop whose body sleeps: the shape that waits on a condition."""
    c = command or ""
    return bool(_LOOP.search(c) and _DO.search(c) and _SLEEP.search(c))


def _segments(command: str) -> list[list[str]]:
    """Simple commands of `command` as word lists, split on shell punctuation; [] when it does not tokenize."""
    return [words for _piped, words in _piped_segments(command)]


def _piped_segments(command: str) -> list[tuple[bool, list[str]]]:
    """`_segments` with, per segment, whether a bare `|` precedes it: its stdin is the previous segment's output."""
    lex = shlex.shlex(command, posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    try:
        tokens = list(lex)
    except ValueError:
        return []
    out: list[Any] = []
    cur: list[str] = []
    piped, sep = False, ""
    for tok in tokens:
        if tok and all(ch in "();<>|&" for ch in tok):
            if cur:
                out.append((piped, cur))
            cur, sep = [], tok
            continue
        if not cur and tok in _KEYWORDS:
            continue
        if not cur and tok.endswith("=$"):
            # `l=$` before a `$(` substitution: kept as its own segment so the assignment reads as non-literal.
            out.append((False, [tok]))
            sep = ""
            continue
        if not cur:
            piped, sep = sep == "|", ""
        cur.append(tok)
    if cur:
        out.append((piped, cur))
    return out


_REDIR = re.compile(
    r"\d*(?:&>>?|>>|>&|<&|>|<)(?:&?\d+-?|-|\s*(?:'[^']*'|\"[^\"]*\"|[^\s;&|()<>'\"]+))"
)
_VAR = re.compile(r"\$\{?([A-Za-z_][A-Za-z0-9_]*)\}?")
_ASSIGN = re.compile(r"([A-Za-z_][A-Za-z0-9_]*)=(.*)", re.DOTALL)


def strip_redirections(command: str) -> str:
    """`command` without its shell redirections (`2>/dev/null`, `>/dev/null`, `2>&1`, ...), outside quotes only.

    Live 2026-12-05: `until grep -q '^batch rc=' $L 2>/dev/null; ...` tokenized the `2` of `2>` as a second grep file, so the condition read `unevaluated: grep needs exactly one pattern and one file`.
    """
    out, i, quote, n = [], 0, "", len(command)
    while i < n:
        ch = command[i]
        if quote:
            out.append(ch)
            if ch == quote:
                quote = ""
            elif ch == "\\" and quote == '"' and i + 1 < n:
                out.append(command[i + 1])
                i += 1
            i += 1
            continue
        if ch in "'\"":
            quote = ch
            out.append(ch)
            i += 1
            continue
        if ch == "\\" and i + 1 < n:
            out.append(command[i : i + 2])
            i += 2
            continue
        prev = command[i - 1] if i else " "
        if prev.isspace() or prev in ";&|(":
            m = _REDIR.match(command, i)
            if m:
                out.append(" ")
                i = m.end()
                continue
        out.append(ch)
        i += 1
    return "".join(out)


class _Scope:
    """What the command has said by the segment being read: the literal assignments made earlier and the directory its `cd` moved to."""

    def __init__(self, cwd: str | None):
        self.base = cwd if cwd and os.path.isabs(cwd) else None
        self.base_why = "" if self.base else "relative path and no known working directory"
        self.vars: dict[str, str | None] = {}

    def read(self, words: list[str]) -> None:
        """Record a segment's assignments or `cd`, in command order."""
        if words and words[0] == "cd":
            target = words[1] if len(words) == 2 else ""
            if (
                not target
                or _EXPANSION.search(target)
                or _GLOB.search(target)
                or target.startswith("~")
            ):
                self.base, self.base_why = (
                    None,
                    "relative path after a cd to a non-literal directory",
                )
            elif os.path.isabs(target):
                self.base, self.base_why = target, ""
            elif self.base:
                self.base = os.path.normpath(os.path.join(self.base, target))
            return
        if words and all(_ASSIGN.fullmatch(w) for w in words):
            for w in words:
                name, value = cast("re.Match[str]", _ASSIGN.fullmatch(w)).groups()
                literal = value and not _EXPANSION.search(value) and not value.startswith("~")
                self.vars[name] = value if literal else None

    def path(self, word: str) -> tuple[str | None, str | None]:
        """(absolute path, None) for a literal or earlier-literal-assigned word, (None, why) otherwise."""
        m = _VAR.fullmatch(word)
        if m:
            name = m.group(1)
            if name not in self.vars:
                return None, "$%s is not assigned a literal earlier in the command" % name
            if self.vars[name] is None:
                return None, "$%s is assigned from a command substitution or expansion" % name
            word = cast("str", self.vars[name])
        if _EXPANSION.search(word) or _GLOB.search(word):
            return None, "the path %r carries a shell expansion" % word
        if os.path.isabs(word):
            return word, None
        if not self.base:
            return None, self.base_why
        return os.path.normpath(os.path.join(self.base, word)), None


def _git_log_grep(words: list[str], scope: _Scope):
    """(argv, None) for an allowlisted `git [-C dir] log ... --grep <pat>`, (None, why) for any other git log --grep, None when not one."""
    if not words or words[0] != "git":
        return None
    i, gdir = 1, None
    if i + 1 < len(words) and words[i] == "-C":
        gdir, i = words[i + 1], i + 2
    if i >= len(words) or words[i] != "log":
        return None
    rest = words[i + 1 :]
    if not any(w == "--grep" or w.startswith("--grep=") for w in rest):
        return None
    flags, pats, refs = [], [], []
    j = 0
    while j < len(rest):
        w = rest[j]
        if w == "--grep" and j + 1 < len(rest):
            pats.append(rest[j + 1])
            j += 2
            continue
        if w.startswith("--grep="):
            pats.append(w[len("--grep=") :])
        elif w in (
            "--all",
            "-i",
            "--regexp-ignore-case",
            "-E",
            "--extended-regexp",
            "-F",
            "--fixed-strings",
        ):
            flags.append(w)
        elif w in ("--oneline", "-1") or re.fullmatch(
            r"-n\d*|--max-count=\d+|--format=.*|--pretty=.*", w
        ):
            if w == "-n" and j + 1 < len(rest):
                j += 1
        elif not w.startswith("-") and _SAFE_REF.match(w):
            refs.append(w)
        else:
            return None, "git log argument %r is outside the evaluable set" % w
        j += 1
    if len(pats) != 1:
        return None, "%d --grep patterns (one is evaluable)" % len(pats)
    if _EXPANSION.search(pats[0]):
        return None, "the --grep pattern carries a shell expansion"
    gdir, why = scope.path(gdir if gdir is not None else ".")
    if why:
        return None, "repository directory: %s" % why
    argv = ["git", "-C", gdir, "log", "--oneline", "-1", *flags, "--grep=" + pats[0]]
    if refs:
        argv += ["--end-of-options", *refs]
    return argv, None


_FEED_PROGS = {"cat": set(), "head": {"-n"}, "tail": {"-n"}, "wc": set()}
_FEED_FLAG = re.compile(r"^-(?:[lcwm]+|n\d+|\d+)$")


def _feed(words: list[str], scope: _Scope) -> list[str] | None:
    """The argv of an allowlisted read-only reader of ONE literal file (`cat`, `head`/`tail` with `-n N` or `-N`, `wc -l|-c|-w|-m`), rebuilt from its words; None for any other command, a reader of stdin included."""
    if not words or words[0] not in _FEED_PROGS:
        return None
    prog, opts, files, j = words[0], [], [], 1
    while j < len(words):
        w = words[j]
        if w in _FEED_PROGS[prog] and j + 1 < len(words) and words[j + 1].isdigit():
            opts += [w, words[j + 1]]
            j += 2
            continue
        if w.startswith("-") and len(w) > 1:
            if not _FEED_FLAG.match(w) or (prog == "wc") != bool(re.match(r"^-[lcwm]+$", w)):
                return None
            opts.append(w)
        else:
            files.append(w)
        j += 1
    if len(files) != 1:
        return None
    path, why = scope.path(files[0])
    if why:
        return None
    return [prog, *opts, "--", cast("str", path)]


def _grep_q(words: list[str], scope: _Scope, feed: list[str] | None = None, piped: bool = False):
    """(argv, None) for an allowlisted `grep -q <pat> <file>`, (None, why) for another quiet grep, None when not one. `piped`: the grep reads its pipeline's previous segment, whose argv is `feed` when `_feed` allowlists it; with no file the argv then reads stdin, and a pipe from any other command answers (None, SILENT_WHY)."""
    if not words or words[0] != "grep":
        return None
    flags: set[str] = set()
    pats: list[str] = []
    rest: list[str] = []
    j = 1
    while j < len(words):
        w = words[j]
        if w == "--":
            rest += words[j + 1 :]
            break
        if w == "-e" and j + 1 < len(words):
            pats.append(words[j + 1])
            j += 2
            continue
        if w.startswith("-") and len(w) > 1 and not w.startswith("--"):
            flags.update(w[1:])
        elif w.startswith("--"):
            flags.add(w)
        else:
            rest.append(w)
        j += 1
    if "q" not in flags and "--quiet" not in flags:
        return None
    if not pats and rest:
        pats, rest = [rest[0]], rest[1:]
    unknown = sorted(f for f in flags if f not in set("qsFEiwxv") | {"--quiet"})
    if unknown:
        return None, "grep option %r is outside the evaluable set" % unknown[0]
    if piped and len(pats) == 1 and not rest:
        if feed is None:
            return None, SILENT_WHY
        if _EXPANSION.search(pats[0]):
            return None, "the grep pattern carries a shell expansion"
        opts = "-q" + "".join(sorted(f for f in flags if len(f) == 1 and f != "q"))
        return ["grep", opts, "-e", pats[0]], None
    if len(pats) != 1 or len(rest) != 1:
        return None, "grep needs exactly one pattern and one file to be evaluable"
    pat = pats[0]
    if _EXPANSION.search(pat):
        return None, "the grep pattern carries a shell expansion"
    path, why = scope.path(rest[0])
    if why:
        return None, "grep file: %s" % why
    opts = "-q" + "".join(sorted(f for f in flags if len(f) == 1 and f != "q"))
    return ["grep", opts, "-e", pat, "--", path], None


def condition(command: str, cwd: str | None = None) -> dict | None:
    """What a poll loop waits on: {"text", "argv", "why"}; None when `command` is not a poll loop.

    `argv` is set only for an allowlisted read-only probe; otherwise `why` says why the condition is not evaluated.
    """
    if not is_poll_loop(command):
        return None
    command = strip_redirections(command)
    scope = _Scope(cwd)
    prev: list[str] = []
    for piped, words in _piped_segments(command):
        scope.read(words)
        got = _git_log_grep(words, scope)
        feed = _feed(prev, scope) if piped else None
        if got is None:
            got = _grep_q(words, scope, feed, piped)
        if got is not None:
            argv, why = got
            text = shlex.join(words)
            if piped and prev:
                text = "%s | %s" % (shlex.join(prev), text)
            out = {"text": _clip(text), "argv": argv, "why": why}
            if argv and piped and feed:
                out["feed"] = feed
            if why == SILENT_WHY:
                out["silent"] = True
            return out
        prev = words
    head = _HEAD.search(command)
    if head:
        return {
            "text": _clip(head.group(2)),
            "argv": None,
            "why": "not a read-only git log --grep or grep -q probe",
        }
    head = _IF.search(command)
    if head:
        return {
            "text": _clip(head.group(1)),
            "argv": None,
            "why": "not a read-only git log --grep or grep -q probe",
        }
    return {
        "text": "(no while/until/if condition found)",
        "argv": None,
        "why": "no condition found in the loop",
    }


def _run_fed(feed: list[str], argv: list[str], timeout: float, env: dict) -> str:
    """Run `feed | argv` (no shell, both bounded by `timeout`) and read grep's exit code."""
    try:
        producer = subprocess.Popen(
            feed,
            shell=False,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            stdin=subprocess.DEVNULL,
            env=env,
        )
    except OSError as exc:
        return "unevaluated: %s: %s" % (type(exc).__name__, exc)
    try:
        done = subprocess.run(
            argv,
            shell=False,
            stdin=producer.stdout,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return "unevaluated: the probe ran past %gs" % timeout
    except OSError as exc:
        return "unevaluated: %s: %s" % (type(exc).__name__, exc)
    finally:
        if producer.stdout is not None:
            producer.stdout.close()
        producer.kill()
        producer.wait()
    if done.returncode == 0:
        return "matches now"
    if done.returncode == 1:
        if not os.path.exists(feed[-1]):
            return "no match now (the file does not exist yet)"
        return "no match now"
    return "unevaluated: grep rc=%d %s" % (done.returncode, _clip(done.stderr or ""))


def evaluate(cond: dict, timeout: float = EVAL_TIMEOUT_S) -> str:
    """`matches now`, `no match now`, or `unevaluated: <why>` for one `condition()` result."""
    argv = cond.get("argv")
    if not argv:
        return "unevaluated: %s" % (cond.get("why") or "no probe")
    env = dict(
        os.environ, GIT_PAGER="cat", PAGER="cat", GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0"
    )
    if cond.get("feed"):
        return _run_fed(cond["feed"], argv, timeout, env)
    try:
        done = subprocess.run(
            argv,
            shell=False,
            capture_output=True,
            text=True,
            timeout=timeout,
            env=env,
            stdin=subprocess.DEVNULL,
            check=False,
        )
    except subprocess.TimeoutExpired:
        return "unevaluated: the probe ran past %gs" % timeout
    except OSError as exc:
        return "unevaluated: %s: %s" % (type(exc).__name__, exc)
    if argv[0] == "git":
        if done.returncode != 0:
            return "unevaluated: git log rc=%d %s" % (done.returncode, _clip(done.stderr or ""))
        return "matches now" if done.stdout.strip() else "no match now"
    if done.returncode == 0:
        return "matches now"
    if done.returncode == 1:
        return "no match now"
    if not os.path.exists(argv[-1]):
        # A loop waiting for a log line usually starts before the log exists, so an absent file is a state, not a probe failure.
        return "no match now (the file does not exist yet)"
    return "unevaluated: grep rc=%d %s" % (done.returncode, _clip(done.stderr or ""))


def overdue(task: dict, age_min, cwd: str | None = None) -> bool:
    """A running shell poll loop whose output has been silent for POLL_WAIT_MIN or longer, unless its condition is healthy-silent (a grep fed by a command the evaluator does not run)."""
    if not (
        isinstance(task, dict)
        and task.get("type") == "shell"
        and age_min is not None
        and age_min >= POLL_WAIT_MIN
        and is_poll_loop(task.get("command") or "")
    ):
        return False
    return not (condition(task.get("command") or "", cwd) or {}).get("silent")


def any_overdue(live_bg, facts) -> bool:
    """True when some running shell is a poll loop silent past POLL_WAIT_MIN: its alive process no longer answers the wait."""
    ages = {str(tid): age for tid, _d, age, _s, _st in facts or []}
    return any(
        overdue(b, ages.get(str(b.get("id") or ""))) for b in live_bg or [] if isinstance(b, dict)
    )


def row_suffix(task: dict, age_min, cwd: str | None = None) -> str | None:
    """The check-in row text for a poll loop past POLL_WAIT_MIN, or None (the caller keeps its own wording)."""
    if not overdue(task, age_min, cwd):
        return None
    cond = condition(task.get("command") or "", cwd) or {}
    return (
        "  <- POLL WAITING %dm ON: %s (%s) -- check that the condition can still come true, or stop it"
        % (
            int(age_min),
            cond.get("text", "?"),
            evaluate(cond),
        )
    )


def waits_on(task: dict, cwd: str | None = None) -> str:
    """` [waits on: <condition>]` for a shell poll loop, else ""."""
    if not isinstance(task, dict) or task.get("type") != "shell":
        return ""
    cond = condition(task.get("command") or "", cwd)
    return "  [waits on: %s]" % cond["text"] if cond else ""
