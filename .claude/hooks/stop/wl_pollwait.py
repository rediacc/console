"""What a background poll loop is waiting on, and whether that can still come true.

THE DEFECT (operator finding, 2026-12-05). Three background shells started by writers ran `for i in $(seq 1 60); do l=$(git -C <tree> log --grep 'Lease: d778be9d-500' --oneline | head -1); if [ -n "$l" ]; then ...; exit 0; fi; sleep 60; done` and waited 33-41 minutes on a trailer no landed commit carried. The pure-wait check-in labelled each one "silent but its OS process is VERIFIED ALIVE (a loop that prints only at the end is healthy)", and the lead confirmed them as fine. An alive process proves the loop is still looping, never that its wait can end.

So for a shell whose command is a poll loop (`for`/`while`/`until` with a `sleep`), this module names the condition the loop waits on, and past POLL_WAIT_MIN of silence the check-in row says POLL WAITING with that condition instead of "healthy". Where the condition is a read-only `git [-C <dir>] log --grep <pat>` or `grep -q <pat> <file>`, it is evaluated ONCE: the argv is rebuilt here from an allowlist (never the loop's own text, never a shell), the pattern is one argument, and the run is bounded by EVAL_TIMEOUT_S. Anything outside the allowlist is reported `unevaluated: <why>`, never as healthy.
"""

from __future__ import annotations

import os
import re
import shlex
import subprocess

# Silence past which a poll loop's row stops saying "healthy" (operator brief 2026-12-05: 20 minutes).
POLL_WAIT_MIN = int(os.environ.get("WORKLIST_POLL_WAIT_MIN", "20"))
EVAL_TIMEOUT_S = 2.0
CLIP = 120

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
    lex = shlex.shlex(command, posix=True, punctuation_chars=True)
    lex.whitespace_split = True
    try:
        tokens = list(lex)
    except ValueError:
        return []
    out, cur = [], []
    for tok in tokens:
        if tok and all(ch in "();<>|&" for ch in tok):
            if cur:
                out.append(cur)
            cur = []
            continue
        if not cur and tok in _KEYWORDS:
            continue
        if not cur and tok.endswith("=$"):
            continue  # `l=$` before a `$(` substitution
        cur.append(tok)
    if cur:
        out.append(cur)
    return out


def _git_log_grep(words: list[str], cwd: str | None):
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
    if gdir is None:
        gdir = cwd
    if not gdir or _EXPANSION.search(gdir) or not os.path.isabs(gdir):
        return None, "the repository directory is not a literal absolute path"
    argv = ["git", "-C", gdir, "log", "--oneline", "-1", *flags, "--grep=" + pats[0]]
    if refs:
        argv += ["--end-of-options", *refs]
    return argv, None


def _grep_q(words: list[str], cwd: str | None):
    """(argv, None) for an allowlisted `grep -q <pat> <file>`, (None, why) for another quiet grep, None when not one."""
    if not words or words[0] != "grep":
        return None
    flags, pats, rest, j = set(), [], [], 1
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
    unknown = sorted(f for f in flags if f not in set("qsFEiwx") | {"--quiet"})
    if unknown:
        return None, "grep option %r is outside the evaluable set" % unknown[0]
    if len(pats) != 1 or len(rest) != 1:
        return None, "grep needs exactly one pattern and one file to be evaluable"
    pat, path = pats[0], rest[0]
    if _EXPANSION.search(pat) or _EXPANSION.search(path) or _GLOB.search(path):
        return None, "the grep pattern or file carries a shell expansion"
    if not os.path.isabs(path):
        if not cwd or not os.path.isabs(cwd):
            return None, "relative file and no known working directory"
        path = os.path.join(cwd, path)
    opts = "-q" + "".join(sorted(f for f in flags if len(f) == 1 and f != "q"))
    return ["grep", opts, "-e", pat, "--", path], None


def condition(command: str, cwd: str | None = None) -> dict | None:
    """What a poll loop waits on: {"text", "argv", "why"}; None when `command` is not a poll loop.

    `argv` is set only for an allowlisted read-only probe; otherwise `why` says why the condition is not evaluated.
    """
    if not is_poll_loop(command):
        return None
    for words in _segments(command):
        for probe in (_git_log_grep, _grep_q):
            got = probe(words, cwd)
            if got is None:
                continue
            argv, why = got
            return {"text": _clip(shlex.join(words)), "argv": argv, "why": why}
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


def evaluate(cond: dict, timeout: float = EVAL_TIMEOUT_S) -> str:
    """`matches now`, `no match now`, or `unevaluated: <why>` for one `condition()` result."""
    argv = cond.get("argv")
    if not argv:
        return "unevaluated: %s" % (cond.get("why") or "no probe")
    env = dict(
        os.environ, GIT_PAGER="cat", PAGER="cat", GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0"
    )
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
    return "unevaluated: grep rc=%d %s" % (done.returncode, _clip(done.stderr or ""))


def overdue(task: dict, age_min) -> bool:
    """A running shell poll loop whose output has been silent for POLL_WAIT_MIN or longer."""
    return (
        isinstance(task, dict)
        and task.get("type") == "shell"
        and age_min is not None
        and age_min >= POLL_WAIT_MIN
        and is_poll_loop(task.get("command") or "")
    )


def any_overdue(live_bg, facts) -> bool:
    """True when some running shell is a poll loop silent past POLL_WAIT_MIN: its alive process no longer answers the wait."""
    ages = {str(tid): age for tid, _d, age, _s, _st in facts or []}
    return any(
        overdue(b, ages.get(str(b.get("id") or ""))) for b in live_bg or [] if isinstance(b, dict)
    )


def row_suffix(task: dict, age_min, cwd: str | None = None) -> str | None:
    """The check-in row text for a poll loop past POLL_WAIT_MIN, or None (the caller keeps its own wording)."""
    if not overdue(task, age_min):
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
