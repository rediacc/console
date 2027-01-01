"""Refuse a Bash command that writes a per-commit review record under `agent/reviews/` by hand.

WHY. The pre-bash half of the review record row of `block_guarded_path_edit` (agent/plans/PLAN-per-commit-review.md section 6): the Edit/Write tools are refused there, so the same hand edit through the shell is refused here. The shapes are the ones a session reaches for: an output redirection (`>`, `>>`, `>|`), `tee`, `sed -i`/`perl -i`, `cp`/`mv`/`install`/`rsync`/`ln` onto the directory, `truncate`, `dd of=`, and an
interpreter one-liner or heredoc (`python3 -c`, `python3 - <<EOF`, `node -e`) whose code names the directory and opens something for writing. A tool's own output option is a write too (`sort -o`, `git diff --output=`, `find -fprint`), and so is any word of a command `shellscan.output_landings` does not list as a reader (`curl -o`, `tar -cf`, `touch`): that reading is a table of non-writers, so a tool
nobody listed is refused when it names a review path rather than allowed.

READ BY THE LEXER, NOT BY A REGEX OVER THE TEXT. `shellscan` already knows where bash really redirects and which words are a command's operands, so `echo "agent/reviews"`, `cat agent/reviews/b/x.md`, `grep -rn x agent/reviews/` and a commit message naming the path all pass. The two sanctioned writers are named and pass too: the reviewer (`wl_review.py`) and the worklist verbs that
call it (`worklist.py --review-mark`, `--review-commit`, `--review-run`).

A LISTING NAMES REVIEW FILES WITHOUT THE WORD (d218ebf3). A write whose target comes from a listing over `agent/reviews` or an ancestor short of the repository root (`grep -rl ... agent/`, `glob.glob('agent/**')`, `Path('agent').rglob`, `os.walk('agent')`, `find agent | xargs sed -i`) is a review write; a listing over the repository root is the accepted limit, read in `_head_walks_reviews`.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_review_file_shell_write.py` beside it and against its own DEFECT, never against a golden.
"""

import ast
import collections
import contextlib
import fnmatch
import functools
import glob
import itertools
import os
import posixpath
import re
import shlex
import subprocess
import types
from typing import Any

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import _write_rules, tables

__getattr__ = tables("block_review_file_shell_write", "EDGE_CASES", "R")

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 53

# The path test every shell shape goes through. With it answering no, every redirect, tee, sed -i and copy onto a review file passes.
DEFECT = ("    if not word:\n        return False", "    if True:\n        return False")

REVIEW_TEXT = "agent/reviews/"
# A string literal that IS a review path (relative or absolute), as opposed to prose that mentions one: the quote is followed by path characters only. A URL (`https://.../agent/reviews/...`) names a web page, not a file on disk, so a literal opening with a scheme is not one.
REVIEW_LITERAL = re.compile(r"['\"](?![A-Za-z][A-Za-z0-9+.-]*://)(?:[^'\"\s]*/)?agent/reviews/")
REVIEW_WORD = re.compile(r"(\A|/)agent/reviews(/|\Z)")
SANCTIONED = ("wl_review.py", "worklist.py")
# Every interpreter `shellscan.interpreter_program` reads (#a2599946): this guard listed python, node, perl and ruby alone, so `deno eval`, `bun -e`, `tsx -e` and `deno run - <<EOF` wrote a review file unread (rc 0, 2026-10-15 at 2f3430b60).
INTERPRETERS = shellscan.INTERPRETER_NAMES
# Code that opens a file for writing, replaces or removes one. `.open('w')` is pathlib's spelling, whose mode is the FIRST argument (e30f1ad1.1).
WRITE_CODE = re.compile(
    r"open\([^)]*,\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|\.open\(\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|O_WRONLY|O_RDWR|O_APPEND|O_CREAT|O_TRUNC|write_text|write_bytes|os\.replace|os\.rename|shutil\.(copy|move)|unlink|writeFileSync|appendFileSync"
)
# Code that hands a string to a shell or starts a program (e30f1ad1.2): its string literals are commands, judged by this guard's own shell reading rather than by the line-scoped write test, which a redirect inside `os.system('echo x > ...')` never meets.
SHELL_CALL = re.compile(
    r"\b(system|popen|exec(Sync|File|FileSync)?|spawn(Sync)?|subprocess|check_output|check_call|getoutput|getstatusoutput|qx|Popen3?|Open3)\b|`"
)
_LITERAL = re.compile(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`([^`\n]*)`")
# How deep a command handed to a shell from inside a program is followed; a program that runs a program that runs a shell is two.
MAX_DEPTH = 4

# The refusal (and the edit half's path test and message) are one row of `_write_rules.ROWS`; the shell half keeps its own word test, REVIEW_WORD, since a directory word without the trailing slash is a review target here.
RULE = _write_rules.ROWS["review_file"]
MESSAGE = RULE.message[1]


def _is_review(word, cwd=None, base=None):
    if not word:
        return False
    # The directory is read with the word, so a glob in it counts as one in the word does: `cd agen? && tee revi*s/x.md` writes a review file, and joining the typed `agen?` onto the word's forms read `agen?/reviews/x.md` (rc 0). An absolute word is not joined (#e85553f0): bash opens it where it names, wherever the run executes, so `cd agent/reviews/b && ls x 2>/dev/null` redirects into `/dev/null`, not a review record, and was refused (rc 2) while the typed directory was joined onto it.
    joined = (
        [word, str(cwd).rstrip("/") + "/" + word] if cwd and not word.startswith("/") else [word]
    )
    return any(REVIEW_WORD.search(form) for w in joined for form in _review_forms(w)) or (
        _lands_in_reviews(word, base)
    )


# A WORD IS ALSO READ WHERE THE DISK PUTS IT (#816a7c93). With `lnk` a link to `agent/reviews/sub`, `cd lnk && tee x.md`, `echo x > lnk/x.md` and `cp /tmp/a lnk/` write review files while no word, and no directory text the walk keeps, spells the review directory: the lexical reading allowed all three (rc 0), logical `cd` or physical. `base` is the absolute directory the run executes in, and the word is resolved against it on disk.
# Read only for a word short enough to be a path: a heredoc body or a commit message is not one, and resolving it would only spend system calls.
_PATH_MAX = shellscan.PATH_MAX


_base = shellscan.run_base


def _lands_in_reviews(word, base):
    """True when `word`, resolved on disk from the absolute directory `base`, is inside the review directory: a symlink anywhere on the way is followed, and so is one the walk's text cannot see (the hook's own directory, a `..` after a link)."""
    if not base or not word or len(word) > _PATH_MAX or "\n" in word or "\0" in word:
        return False
    try:
        landed = os.path.realpath(os.path.join(base, word))
    except (OSError, ValueError):
        return False
    return REVIEW_WORD.search(landed.replace("\\", "/")) is not None


def _reaches_reviews(cmd, cwd):
    """The pre-filter's second question, for a command whose text names no review directory: does any directory it runs in, or any word or redirect target it names, resolve on disk into one (#816a7c93)? Each run's words, redirects, fed words and launch starts are read against the directory the run executes in, so a link reached by `cd`, `pushd`, `env -C` or inside a path word sends the command to the full check, and a command that touches no such link stays on the cheap path.

    SOUND FOR THE FULL CHECK'S DISK READING: every word `_offending` resolves on disk is one of a run's words, redirects or fed words joined to that run's directory, so a command answered no here holds nothing `_lands_in_reviews` would refuse.
    """
    if not cwd or not os.path.isabs(str(cwd)):
        return False
    if any(_lands_in_reviews(t, str(cwd)) for t in shellscan.write_targets(cmd)):
        return True
    for run in shellscan.every_run(cmd):
        base = _base(shellscan.write_directory(run.cwd, cwd), cwd)
        words = [".", *run.argv, *shellscan.redirect_targets(run), *(run.xargv or ())]
        words.extend(run.feed_words or ())
        if run.feed:
            words.extend(run.feed.split())
        if run.launch is not None:
            words.extend(run.launch.starts)
        # Each value a `for` loop gives a word (#b53f586d): `for D in lnk; do echo x > $D/y.md; done` writes through the link.
        words.extend(
            form
            for w in [*run.argv, *shellscan.redirect_targets(run)]
            for form, definite in _readings(w, run, cmd)
            if definite
        )
        # A program's code is one argv word, so a link it names (`python3 -c "open('lnk/x.md','w')"`) is read as each string literal it holds (review 84fdeff8.1).
        words.extend(lit for w in run.argv for lit in _literals(w))
        if any(_lands_in_reviews(w, base) for w in words):
            return True
    return False


# A WORD THE WALK CANNOT EXPAND IS READ BY WHERE ITS VALUE CAN COME FROM (#b53f586d). `for D in agent/reviews/x; do echo hi > $D/y.md; done` and `read D <<< agent/reviews/x; echo hi > $D/y.md` write the review file (bash 5.3), while the walk keeps `$D/y.md` as typed, since one value cannot stand for every
# iteration of a loop and a `read` takes what its input holds: both were allowed (rc 0). Each expansion in such a word is read as one of four things. A `for`/`select` variable is each word of the list it walks (`shellscan._Run.loop_vars`), so the word is read once per value, and a value that names a review path is a write to it. A variable the walk knows is its value, and `$#`,
# `$?`, `$$`, `$!` and `$((...))` are numbers. A value made ON THE LINE that the walk cannot know is read from the text it is made from: the value word of `NAME=$(...)`, the input of a `read`, `mapfile` or `readarray`, the words of a `printf -v`, of a `set` or of a call to a function the line defines for a positional parameter, the text of a substitution in the word itself (`_value_source`, `_positional_source`). When that text spells `reviews` as a path segment, or when no such text is readable (a `read` from a file, `getopts`, `${D:=x}`, every variable after `source`) and the line itself spells it, the value is read as a path into the review directory, and a write there is refused as unjudgeable.
# A value from OUTSIDE the line (a variable the session's environment holds, a substitution whose text does not name `reviews`) is one unknown path segment: it may complete a directory the literal text half spells (`agent/$X`, `$X/reviews/y.md`, `$X/y.md` under `cd agent`), but two of them never spell `agent/reviews` alone, so `echo > "$OUT/$NAME"` stays allowed.
_WORST = "agent/reviews/_"
# Text that spells `reviews` as a path segment could: `agent/reviews/x`, `reviews` alone under `cd agent`; never inside a longer name (`push_with_unrecorded_reviews`, `reviews-only`, `reviews.txt`), which no value turns into the directory.
_SPELLS_REVIEWS = re.compile(r"(?<![\w.-])reviews(?![\w.-])")
_OUTSIDE = "\x01"
_READINGS_CAP = 64


def _expansions(word):
    """`(start, end, kind, name)` for each outermost expansion in a quote-removed word: kind "var" (`$NAME`, `${NAME}`), "op" (`${NAME...}` with an operator), "positional" (`$1`, `$@`, `$*`), "number" (`$#`, `$?`, `$$`, `$!`, `$-`, `$0`, `$((...))`), "indirect" (`${!NAME}`, and with an empty name any other `${!...}` form) or "subst" (`$(...)`, a backquoted span)."""
    out = []
    i = 0
    while i < len(word):
        ch = word[i]
        if ch == "`":
            end = word.find("`", i + 1)
            end = len(word) if end < 0 else end + 1
            out.append((i, end, "subst", ""))
            i = end
            continue
        if ch != "$" or i + 1 >= len(word):
            i += 1
            continue
        nxt = word[i + 1]
        if nxt in "({":
            close = ")" if nxt == "(" else "}"
            depth, j = 0, i + 1
            while j < len(word):
                depth += word[j] == nxt
                depth -= word[j] == close
                j += 1
                if depth == 0:
                    break
            body = word[i + 2 : j - 1]
            if nxt == "(":
                out.append((i, j, "number" if body.startswith("(") else "subst", ""))
            elif body.startswith("!") and len(body) > 1:
                # `${!NAME}` is the value of the variable NAME names (8ef78586.1), not `$!`: `P=D; D=agent/reviews/x; echo hi > ${!P}/y.md` writes the review file (bash 5.3). Any other `${!...}` form (`${!P:-x}`, `${!pre*}`, `${!a[@]}`) keeps an empty name and is read as unknowable.
                m = re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", body[1:])
                out.append((i, j, "indirect", m.group(0) if m else ""))
            else:
                m = re.match(r"[A-Za-z_][A-Za-z0-9_]*|[0-9]+|[@*#?$!-]", body)
                name = m.group(0) if m else ""
                if not name or name in "#?$!-" or name == "0":
                    kind = "number"
                elif name[0].isdigit() or name in "@*":
                    kind = "positional"
                else:
                    kind = "var" if body == name else "op"
                out.append((i, j, kind, name))
            i = j
            continue
        m = re.match(r"[A-Za-z_][A-Za-z0-9_]*", word[i + 1 :])
        if m:
            out.append((i, i + 1 + m.end(), "var", m.group(0)))
            i += 1 + m.end()
        elif nxt.isdigit() or nxt in "@*":
            out.append((i, i + 2, "number" if nxt == "0" else "positional", nxt))
            i += 2
        elif nxt in "#?$!-":
            out.append((i, i + 2, "number", nxt))
            i += 2
        else:
            i += 1
    return out


def _span_choices(span, word, run, cmd):
    """`(values, definite)` for one expansion of `word`: the texts it may stand for, and whether they are every value bash can give it."""
    start, end, kind, name = span
    text = word[start:end]
    on_line = _WORST if _SPELLS_REVIEWS.search(cmd) else _OUTSIDE
    loop = getattr(run, "loop_vars", None) or {}
    state = getattr(run, "vars", None) or {}
    if kind == "number":
        return ["0"], True
    if kind == "positional":
        source = _positional_source(cmd)
        if source is None:
            return [on_line], False
        return [_WORST if _names_reviews(source, _run_dir(run), (run, cmd)) else _OUTSIDE], False
    if kind == "subst":
        return [_WORST if _names_reviews(text, _run_dir(run), (run, cmd)) else _OUTSIDE], False
    if kind == "indirect":
        # Read through both names when the walk knows both (`P=D; D=x` gives `x`); a name it cannot know, or a value that is not a variable name, leaves the line's unknown.
        if name:
            targets, definite = _span_choices((start, end, "var", name), word, run, cmd)
            if definite and all(re.fullmatch(r"[A-Za-z_][A-Za-z0-9_]*", t) for t in targets):
                values = []
                for target in targets:
                    got, known = _span_choices((start, end, "var", target), word, run, cmd)
                    if not known:
                        break
                    values.extend(got)
                else:
                    return values, True
        return [on_line], False
    if kind == "op":
        # `${D:?msg}` is D's value; `${D:-x}` and `${D:=x}` are D's or `x`; `${D:+x}` is `x` or nothing; `${f#p}`, `${f##p}`, `${f%p}` and `${f%%p}` trim a known value. Any other operator (`${D/a/b}`, `${D:1}`) derives a value this reading does not compute.
        trim = re.match(r"[A-Za-z_][A-Za-z0-9_]*(##?|%%?)(.*)\Z", text[2:-1], re.DOTALL)
        if trim is not None and "$" not in trim.group(2) and "`" not in trim.group(2):
            own = _span_choices((start, end, "var", name), word, run, cmd)
            if own[1]:
                return [_trimmed(v, trim.group(1), trim.group(2)) for v in own[0]], True
        m = re.match(r"[A-Za-z_][A-Za-z0-9_]*(:?[-=?+])(.*)\Z", text[2:-1], re.DOTALL)
        if m is None:
            return [on_line], False
        op, alt = m.group(1).lstrip(":"), m.group(2)
        alt_choice = (
            ([alt], True)
            if "$" not in alt and "`" not in alt
            else (
                [_WORST if _SPELLS_REVIEWS.search(alt) else _OUTSIDE],
                False,
            )
        )
        if op == "+":
            return [*alt_choice[0], ""], alt_choice[1]
        own = _span_choices((start, end, "var", name), word, run, cmd)
        if op == "?":
            return own
        return own[0] + alt_choice[0], own[1] and alt_choice[1]
    if kind == "var" and name in loop:
        return list(loop[name]), True
    if name in state:
        value = state[name][0]
        if isinstance(value, str) and shellscan._UNRESOLVED not in value and kind == "var":
            return [value], True
        by_builtin = shellscan._CLOBBERED in str(value)
        if not by_builtin and _temp_only(name, cmd):
            return ["/tmp/_"], False
        source = _value_source(name, cmd, by_builtin)
        if source is None:
            return [on_line], False
        return [_WORST if _names_reviews(source, _run_dir(run), (run, cmd)) else _OUTSIDE], False
    if shellscan._OPAQUE_KEY in state:
        return [on_line], False
    return [_OUTSIDE], False


@functools.lru_cache(maxsize=64)
def _positional_source(cmd):
    """The text the positional parameters take their values from: the words of every `set` and of every call to a function the command defines (`shellscan._FN_KEY`), or None after `source`, which may set them from anywhere. The hook's own shell runs the command with none, so a command that sets none gives the empty text."""
    texts = []
    try:
        runs = list(shellscan.every_run(cmd))
    except Exception:
        return None
    for run in runs:
        base = run.name.rsplit("/", 1)[-1]
        if base in ("source", "."):
            return None
        state = getattr(run, "vars", None) or {}
        if base == "set" or shellscan._FN_KEY + run.name in state:
            texts.append(" ".join(run.argv))
    return "\n".join(texts)


def _assignment_values(name, cmd):
    """The text of every `NAME=value` (and `NAME+=`, `NAME:=`) the command spells, each value read to the first unquoted blank or control operator outside a substitution, as bash ends an assignment word."""
    out = []
    for m in re.finditer(r"(?<![\w$])%s:?\+?=" % re.escape(name), cmd):
        i, depth, quote = m.end(), 0, ""
        while i < len(cmd):
            ch = cmd[i]
            if quote:
                if ch == quote:
                    quote = ""
                elif ch == "\\" and quote == '"':
                    i += 1
            elif ch in "'\"`":
                quote = ch
            elif ch == "\\":
                i += 1
            elif ch in "({":
                depth += 1
            elif ch in ")}":
                if depth == 0:
                    break
                depth -= 1
            elif depth == 0 and (ch.isspace() or ch in ";&|<>"):
                break
            i += 1
        out.append(cmd[m.end() : i])
    return out


# A TEMP DIRECTORY CANNOT NAME THE STORE (#70289766). `D=$(mktemp -d); ...; shred -u "$D"/*` was refused (rc 2, 2026-12-08): `$D` read as one unknown segment and the glob as a second, `*/*`. A variable whose every `NAME=` value is `$(mktemp)` (flags only, or a slash-free template under `-t`/`--tmpdir`) or a literal under `/tmp` or `$TMPDIR` names the temp directory, unless the line itself spells `TMPDIR` as a name it may assign.
_TEMP_VALUE = re.compile(
    r"""(["']?)(\$\(mktemp(\s+-[dqu]+|\s+--(directory|quiet|dry-run))*((\s+-[dqu]*t|\s+--tmpdir)(\s+-[dqu]+)*(\s+[\w.-]+)?)?\s*\)|(/tmp|\$\{?TMPDIR\}?)(/(?!\.\.?(/|["']?\Z))[\w.@+-]*)*/?)\1\Z"""
)


def _temp_only(name, cmd):
    # A default assignment (`${TMPDIR:=x}`, `${TMPDIR=x}`) rebinds TMPDIR with no name word (review 2b3fb942.1).
    rebound = re.search(r"(?<![\w{$])TMPDIR|\$\{TMPDIR:?=", cmd)
    texts = [] if rebound else _assignment_values(name, cmd)
    return bool(texts) and all(_TEMP_VALUE.match(t) for t in texts)


@functools.lru_cache(maxsize=64)
def _value_source(name, cmd, by_builtin):
    """The text a variable the walk could not evaluate takes its value from, as near as the command spells it, or None where that is not readable: each `NAME=value` it spells, the input a `read`, `mapfile` or `readarray` of NAME reads (its here-string, heredoc or piped words) and the words of a `printf -v NAME`.

    None, read as any text the line holds, for an assignment no spelling here reaches: a `read` from a file, `getopts`, a function call, an arithmetic or `${NAME:=x}` assignment with no `NAME=` word, and every variable after `source`. Without this, `T=$(mktemp); cat agent/reviews/a.md > $T` read `$T` as the review directory.
    """
    if not by_builtin:
        # The walk keeps a builtin's assignment apart (`shellscan._CLOBBERED`), so a value it calls unresolved was last given by a `NAME=value` word.
        texts = _assignment_values(name, cmd)
        return "\n".join(texts) if texts else None
    texts = []
    try:
        runs = list(shellscan.every_run(cmd))
    except Exception:
        return None
    for run in runs:
        base = run.name.rsplit("/", 1)[-1]
        argv = list(run.argv)
        if base in ("read", "mapfile", "readarray") and name in argv:
            if run.feed is None:
                return None
            texts.append(run.feed)
        elif base == "printf" and name in argv and "-v" in argv:
            texts.append(" ".join(argv))
    if not texts and _only_unknown_names_clobber(name, cmd, runs):
        texts = _assignment_values(name, cmd)
    return "\n".join(texts) if texts else None


# A RUN WHOSE NAME THE WALK CANNOT SPELL CLOBBERS ONLY WHAT IT CAN NAME (#5170eeed, review 58f525f3.1). `R=$PWD/ruff; T=a.py; $R format -- $T` leaves every variable unknown (`shellscan._opaque`), since `$R` might be `read` or `eval`, so with a commit message on the line naming `agent/reviews/<branch>/` the operand `$T` read as a review path (rc 2). A command word that is a path is a file bash runs, never a builtin, so it assigns nothing; any other unknown word may be `source` or `eval` (`$R ./f`, `$R "$(cat f)"`) and assign anything. A path run is still held to naming NAME the way `printf -v D`, `printf -vD`, `read D`, `getopts ab D`, `wait -p D` and `eval "D=..."` do (a word, a bundled option, a name in a variable or from outside the line), and only when no run may assign NAME and none names it does NAME keep its `NAME=value` words.
_ASSIGNERS = frozenset(
    {"source", ".", "trap", "eval", "declare", "typeset", "local", "readonly", "export", "let"}
    | {"getopts", "wait", "coproc", "printf", "read", "mapfile", "readarray"}
)


def _spelled(text, cmd):
    """`text` with the `NAME=value` words of every name it expands appended, transitively, and the names among them the line never assigns."""
    seen: set[Any] = set()
    outside: set[Any] = set()
    while names := set(re.findall(r"\$\{?([A-Za-z_]\w*)", text)) - seen:
        seen |= (values := {n: _assignment_values(n, cmd) for n in sorted(names)}).keys()
        outside |= {n for n, v in values.items() if not v}
        text += " " + " ".join(v for vs in values.values() for v in vs)
    return text, outside


def _is_path(run, cmd):
    """Whether a run's command word is a path: a word with a `/`, or a variable whose every `NAME=value` word starts with one and holds no substitution (`R="$(echo eval D=x)"` may be any builtin)."""
    names = re.findall(r"\$\{?([A-Za-z_]\w*)", run.name)
    vals = [run.name] if "/" in run.name else [v for n in names for v in _assignment_values(n, cmd)]
    first = [(re.sub("[\"']", "", v).split() or [""])[0] for v in vals]
    return bool(vals) and not re.search(r"\$\(|`", " ".join(vals)) and all("/" in f for f in first)


def _only_unknown_names_clobber(name, cmd, runs):
    unknown = [r for r in runs if "$" in r.name or "`" in r.name]
    args, outside = _spelled(" ".join(" ".join([*r.argv, r.feed or ""]) for r in unknown), cmd)
    others = " ".join(" ".join([*r.argv, r.feed or ""]) for r in runs)
    return bool(unknown) and not (
        outside
        or re.search(r"(?<![\w${])%s\b|(?<!\S)-[A-Za-z]+%s\b" % (name, name), args)
        or not all(_is_path(r, cmd) for r in unknown)
        or re.search(r"\(\(|\$\[|\$\{%s:?=|\{%s\}[<>]" % (name, name), others)
        or any(
            r.name.rsplit("/", 1)[-1] in _ASSIGNERS
            or name in (getattr(r, "loop_vars", None) or {})
            or any(k.startswith(shellscan._FN_KEY) for k in (getattr(r, "vars", None) or {}))
            for r in runs
        )
    )


def _trimmed(value, op, pattern):
    """`${NAME#pattern}` and its siblings on a known `value`: `#` drops the shortest matching prefix, `##` the longest, `%` the shortest matching suffix, `%%` the longest, each matched as bash matches a pattern (`fnmatch`)."""
    cuts = range(len(value) + 1)
    if op.startswith("#"):
        hits = [i for i in cuts if fnmatch.fnmatchcase(value[:i], pattern)]
        if not hits:
            return value
        return value[max(hits) if op == "##" else min(hits) :]
    hits = [i for i in cuts if fnmatch.fnmatchcase(value[i:], pattern)]
    if not hits:
        return value
    return value[: min(hits) if op == "%%" else max(hits)]


def _outside_forms(form):
    """`form` with each value from outside the line read as an unknown segment (`*`), a whole-segment one only one at a time, so two such segments never stand for `agent` and `reviews` together."""
    segments = form.split("/")
    whole = [i for i, seg in enumerate(segments) if seg == _OUTSIDE]
    if not whole:
        return [form.replace(_OUTSIDE, "*")]
    return [
        "/".join(
            ("*" if i == keep else "_") if i in whole else seg.replace(_OUTSIDE, "*")
            for i, seg in enumerate(segments)
        )
        for keep in whole
    ]


def _readings(word, run, cmd, depth=0, known=False):
    """`(form, definite)` for every path `word` may expand to that the walk did not expand (#b53f586d), [] for a word with no expansion. A definite form is one bash really produces (a loop value, a known variable); any other stands for a value this hook cannot know. `known` reads a word whose every value the walk knows too, for a word the walk never expanded (a listing root lexed apart from its line, `_root_forms`)."""
    if not word or ("$" not in word and "`" not in word):
        return []
    spans = _expansions(word)
    if not spans:
        return []
    state = getattr(run, "vars", None) or {}
    loop = getattr(run, "loop_vars", None) or {}
    if not known and all(
        kind == "number"
        or (
            kind in ("var", "op")
            and name not in loop
            and name in state
            and shellscan._UNRESOLVED not in str(state[name][0])
        )
        for _s, _e, kind, name in spans
    ):
        # Every value is one the walk knows, so a word it still left as typed is one bash splits, globs or drops (`D="a b"; echo > $D` is an ambiguous redirect), which the walk already judged.
        return []
    choices = [_span_choices(span, word, run, cmd) for span in spans]
    combos = 1
    for values, _definite in choices:
        combos *= max(1, len(values))
    if combos > _READINGS_CAP:
        # Past the cap every expansion is read as the line's unknown, which names the review directory exactly when the line does.
        worst = _WORST if _SPELLS_REVIEWS.search(cmd) else _OUTSIDE
        choices = [(["0"], True) if s[2] == "number" else ([worst], False) for s in spans]
    out: list[tuple[str, bool]] = []
    for pick in itertools.product(*[values or [""] for values, _d in choices]):
        form, last = [], 0
        for (start, end, _k, _n), value in zip(spans, pick, strict=True):
            form.append(word[last:start])
            form.append(value)
            last = end
        form.append(word[last:])
        text = "".join(form)
        definite = all(d for _v, d in choices)
        if depth == 0 and ("$" in text or "`" in text) and _OUTSIDE not in text:
            # A loop word may itself hold an expansion (`for D in $X`): read it once more.
            nested = _readings(text, run, cmd, depth + 1, known)
            if nested:
                out.extend((f, definite and d) for f, d in nested)
                continue
        out.extend((f, definite) for f in _outside_forms(text))
    return out


def _argv_readings(run, argv, cmd):
    """`(argv, definite)` with one word at a time replaced by each of its `_readings`, the others as typed: every operand reading checks one word, so a product across words adds nothing."""
    for at, word in enumerate(argv):
        for form, definite in _readings(word, run, cmd):
            yield [*argv[:at], form, *argv[at + 1 :]], definite


_UNKNOWN_NOTE = ", through a word this hook cannot expand (read as %s); spell the path literally"


_GLOB_OR_BRACE = frozenset("*?[{")


def _globs_reviews(cmd, cwd):
    """The pre-filter's glob question: does any word the full check reads hold a glob or brace that `_review_forms` reads as the review directory, alone or under the directory its run executes in? Each run's words as typed and as bash expands them, its redirects, what xargs feeds it (alone and in a marker's place) and what a `find -exec` walks, so `cp x agent/revi*s/` and `echo revi*s/x | xargs cp a` under `cd agent` reach the full check.

    A GLOB INSIDE PROGRAM TEXT IS NOT A PATH (#a1852a9e). Testing for any `*?[{` in the command sent `sed -i 's/a.*b/c/' x.py && python3 x.py` to the full check, whose unreadable-script refusal then fired on a command that names no review path at all (rc 2). `a.*b` is one segment no fnmatch reads as `agent` or `reviews`, so it stays on the cheap path; a sed or perl expression that does spell the directory through a glob (`s|x|agent/revi*s|`) still goes to the full check, which judges it as before.
    """

    def spells(word, where):
        return any(ch in word for ch in _GLOB_OR_BRACE) and _is_review(word, where)

    if any(spells(t, None) for t in shellscan.write_targets(cmd)):
        return True
    for run in shellscan.every_run(cmd):
        where = shellscan.write_directory(run.cwd, cwd)
        if where and spells(str(where), None):
            return True
        words = [*run.argv, *(run.xargv or ()), *shellscan.redirect_targets(run)]
        words.extend(run.feed_words or ())
        words = shellscan.xargs_fed_operands(run, words)
        if run.launch is not None:
            words.extend(run.launch.starts)
        if any(spells(w, where) for w in words):
            return True
        # A word the walk could not expand, read as the full check reads it (#b53f586d): a loop value, or an unknown segment that completes `agent/$X` or `$X/y.md` under `cd agent`.
        if any(
            _is_review(form, where)
            for w in [*run.argv, *shellscan.redirect_targets(run)]
            for form, _definite in _readings(w, run, cmd)
        ):
            return True
    return False


_literals = functools.partial(_write_rules.literals, pattern=_LITERAL)


def _code_writes_through_disk(code, base, program=None):
    """Interpreter code that writes, through a link, to a path inside the review directory that its text never spells: `open('lnk/x.md','w')` with `lnk` a link into it (review 84fdeff8.1). The shared reading, `_write_rules.code_writes_through_disk`, with this guard's spelling and landing tests."""
    return _write_rules.code_writes_through_disk(
        code,
        spells=REVIEW_WORD.search,
        lands=lambda value: _lands_in_reviews(value, base),
        write_code=WRITE_CODE,
        literal=_LITERAL,
        program=program,
    )


_GLOB = frozenset("*?[")


def _review_forms(word):
    """The word, and what bash may make of it on the way to a review path (#7094b75e): each brace alternative (`agent/{reviews,x}/`), with every globbed segment that could match `agent` or `reviews` read as that name (`agent/revi*s/`, `revie[w]s` under `cd agent`). Read by shape, never against the disk, so a glob that does not match yet still counts."""
    forms = [word]
    for alt in shellscan._brace_alternatives(word) if "{" in word else [word]:
        segments = alt.split("/")
        forms.append(alt)
        # LINEAR IN THE SEGMENTS, never a product of them: the review directory is one segment read as `reviews`, or two neighbours read as `agent` and `reviews`, and every other segment stays as typed. A capped product dropped the reading of `agent/revi*s/*/*/*/*/*/f.md` that sits past its 64th combination (review c6dc18ec.1).
        reads = [
            [
                n
                for n in ("agent", "reviews")
                if any(ch in seg for ch in _GLOB) and fnmatch.fnmatchcase(n, seg)
            ]
            for seg in segments
        ]
        for i, names in enumerate(reads):
            forms.extend("/".join([*segments[:i], name, *segments[i + 1 :]]) for name in names)
            if "agent" in names and i + 1 < len(reads) and "reviews" in reads[i + 1]:
                forms.append("/".join([*segments[:i], "agent", "reviews", *segments[i + 2 :]]))
    return forms


# Git verbs whose positional words are refs, refspecs, patterns or names, never a file the verb writes: a glob refspec such as `refs/heads/*/*:refs/heads/q/*/*` is two adjacent `*` segments, which `_review_forms` reads as `agent/reviews`. The first operand of the remote verbs stays judged (a remote may be a path); an option stays judged whatever it carries. The word after a separate-form value option (`--receive-pack X`, `-o X`) is judged for the REMOTE verbs only, because there it is a program or path the verb runs or writes, wherever it sits; for a ref verb that word is a message, a format or a ref (`update-ref -m X ref`, `tag -m X v1`) and is dropped with the other positionals.
_GIT_REF_VERBS = frozenset(
    {"branch", "tag", "for-each-ref", "show-ref", "update-ref", "symbolic-ref", "remote", "merge"}
    | {"rebase", "cherry-pick", "revert", "describe", "name-rev", "rev-parse", "reflog"}
)
_GIT_REMOTE_VERBS = frozenset(("push", "fetch", "pull", "ls-remote"))
# Options of the remote verbs that take their value as the NEXT word; that word is a program or path the verb may run or write, so it is read like the option.
_GIT_VALUE_OPTIONS = frozenset(
    {"--receive-pack", "--exec", "--upload-pack", "--repo", "--push-option", "--server-option"}
    | {"-o"}
)


_GIT_ARCHIVE_VALUE_OPTIONS = frozenset(("-o", "--output", "--remote", "--exec"))


def _archive_takes_value(word):
    """Does this `git archive` option word take the NEXT word as its value?

    git's parse-options accepts a unique prefix of a long option (`--outp` is `--output`) and a bundle of short flags whose last one takes a value (`-vo X` is `-v -o X`), so exact membership let `git archive --outp agent/reviews/... HEAD` through (review 58be8bbc.1). A `--name=value` word carries its value and takes nothing more, and so does `-oPATH`: the first `o` ends the bundle and the rest of the word is its value, so only a word whose ONLY `o` is its last letter (`-o`, `-vo`, `-9o`) takes the next word (`-oo` writes a file named `o`).
    """
    if word.startswith("--"):
        if "=" in word or len(word) < 3:
            return False
        return any(
            full.startswith(word) for full in _GIT_ARCHIVE_VALUE_OPTIONS if full.startswith("--")
        )
    return re.fullmatch(r"-[A-Za-np-z0-9]*o", word) is not None


def _without_ref_operands(run, argv):
    """`argv` with the positional words of a git ref verb dropped, so only its options and its remote are read as possible file writes; any other command comes back unchanged."""
    if run.name.rsplit("/", 1)[-1] != "git":
        return argv
    at, _ = shellscan._git_verb_at(argv)
    if at is None:
        return argv
    verb = argv[at]
    if verb == "archive":
        # `git archive <rev> -- <path>` streams a tar to stdout and writes no file it names; only `-o`/`--output` (and the `--remote`/`--exec` words, a repository and a program) take a path the verb can write or run. The positionals are a tree-ish and pathspecs: reading `git archive HEAD -- agent/reviews/b/x.md | tar -x -C /tmp/x` as a write to that pathspec refused a pure read (2026-10-20). `-o X` / `--output X` in the separate form keeps X.
        out = list(argv[: at + 1])
        takes_value = False
        for word in argv[at + 1 :]:
            value_of_option, takes_value = takes_value, False
            if word.startswith("-") and len(word) > 1:
                out.append(word)
                takes_value = _archive_takes_value(word)
            elif value_of_option:
                out.append(word)
        return out
    if verb not in _GIT_REF_VERBS and verb not in _GIT_REMOTE_VERBS:
        return argv
    keep = 1 if verb in _GIT_REMOTE_VERBS else 0
    out = list(argv[: at + 1])
    takes_value = False
    for word in argv[at + 1 :]:
        value_of_option, takes_value = takes_value, False
        if word.startswith("-") and len(word) > 1:
            out.append(word)
            takes_value = verb in _GIT_REMOTE_VERBS and word in _GIT_VALUE_OPTIONS
        elif value_of_option:
            out.append(word)
        elif keep:
            out.append(word)
            keep -= 1
    return out


_operands = shellscan.plain_operands


# How each `shellscan.run_word_writes` reading is named in the refusal, `%(name)s` the writing command and `%(word)s` the word. "remove" is not taken: `rm` keeps the verdict the reader table gives it (`shellscan._KEPT_VERDICT`), and refusing it is a separate policy decision. `dd of=` is the "option" record of a `dd` run, named as the operand arms name theirs.
_WORD_WRITES = {
    "tee": "tee into the review directory",
    "in-place": "%(name)s -i on a review file",
    "copy": "%(name)s onto the review directory",
    "truncate": "truncate of a review file",
}
_OUTPUT_WRITES = ("option", "unread")


def _word_write(run, name, word, how, where, base):
    """A description of the review file `run` writes through `word`, one `shellscan.run_word_writes` reading, or "". A `{}` a `find -exec` run holds is read as what the find walks (#503f0ba8): `find agent/reviews -exec sed -i ... {} +` edits files under `agent/reviews` (`shellscan.find_starts`)."""
    if not any(_is_review(form, where, base) for form in shellscan.find_starts(run, [word])):
        return ""
    if how == "option" and name == "dd":
        return "dd of= a review file"
    if how == "option":
        return "%s writing %s through its own output option" % (name, word)
    if how == "unread":
        return (
            "%s naming %s, and %s is not a command this guard reads as a reader; "
            "read a review file with cat, grep, head, sed -n, jq or git show, and call "
            "a command itself rather than through a shell function"
        ) % (name, word, name)
    return _WORD_WRITES[how] % {"name": name, "word": word}


def _offending(cmd, depth=0, cwd=None):
    """A short description of the first hand write to a review file in `cmd`, or "". `depth` counts the programs a shell command was handed down through (`os.system`, `subprocess.run`, `execSync`), so a command quoting itself cannot recurse forever.

    PAST THE CAP IT REFUSES. A command is only handed down when it names the review directory, so one nested deeper than MAX_DEPTH is a review path this guard stopped reading, and allowing it would let depth alone carry a write past the guard.
    """
    if depth > MAX_DEPTH:
        return (
            "a command nested more than %d programs deep that names the review directory"
            % MAX_DEPTH
        )
    hits = [t for t in shellscan.write_targets(cmd) if _is_review(t, cwd, _base(None, cwd))]
    if hits:
        return "redirect into %s" % hits[0]
    # THE LAUNCHED COMMANDS TOO (#503f0ba8): a `sed -i`, `cp` or interpreter that `find -exec` or `npx -c` starts writes the same review file, so the runs are `shellscan.every_run`.
    for run in shellscan.every_run(cmd):
        name = run.name.rsplit("/", 1)[-1]
        argv = list(run.argv)
        # A kept `<name>/..` pair is read where the disk resolves it (review 2925782e.1): `cd lnk && env -C .. tee x.md` writes into the parent of the directory `lnk` points to.
        where = shellscan.write_directory(run.cwd, cwd)
        # The absolute directory the run executes in, so each word is also read where the disk resolves it (#816a7c93).
        base = _base(where, cwd)
        if any(a.rsplit("/", 1)[-1] in SANCTIONED for a in [run.name, *argv[:2]]):
            continue
        # Each redirect target as typed and as bash expands it (#4deea064): under `cd agent`, `D=reviews/x; echo hi > $D/y.md` writes a review file that only the run's own directory joined to the expanded target names.
        for target in shellscan.redirect_targets(run):
            if _is_review(target, where, base):
                return "redirect into %s" % target
        # A target the walk could not expand (its expanded form is still the typed text) is read by where its value can come from (#b53f586d, `_readings`). One it expanded is already judged: a group's redirect is expanded before the body assigns (`D=plain; { D=x; } > $D/y.md`).
        typed = list(getattr(run, "writes", ()))
        expanded = list(getattr(run, "xwrites", ())) or typed
        for target, value in zip(typed, expanded, strict=False):
            if value != target:
                continue
            for form, definite in _readings(target, run, cmd):
                if _is_review(form, where, base):
                    return (
                        "redirect into %s" % form
                        if definite
                        else ("redirect into %s" % target + _UNKNOWN_NOTE % form)
                    )
        # THE WORDS ARE READ TWICE, as typed and as bash expands them (#f6334e52): `D=agent/reviews/x; tee $D/y.md`, `sudo tee $D/y.md` and `timeout 5 tee $D/y.md` write the review file while the typed operand reads `$D/y.md`, and each was allowed (rc 0). A word the walk cannot know stays unknown in the expanded form, so the typed form is still read beside it.
        variants = [(argv, "")]
        if run.xargv is not None and run.xargv != argv:
            variants.append((list(run.xargv), ""))
        # Each word the walk could not expand, read by where its value can come from (#b53f586d): `for D in agent/reviews/x; do tee $D/y.md; done` tees the review file.
        variants += [
            (words, "" if definite else _UNKNOWN_NOTE % shlex.join(words))
            for words, definite in _argv_readings(run, argv, cmd)
        ]
        # Each reading is `shellscan.run_word_writes`' (tee; an in-place sed or perl by its own option parse, review 3f53e99e.2, whose script is its program and not a file it writes; a copy's destination by `run_copies`' getopt reading, review cac47d16.1, placed the way the tool places it; truncate; `dd of=`; and `shellscan.output_landings` for every other command), over the words with a git ref verb's refs, refspecs and names dropped (`_without_ref_operands`). What a listing over the review directory or an ancestor feeds is review paths (d218ebf3): `grep -rl x agent/ | xargs sed -i ...` feeds the words `grep -rl x agent/`, none of them a review file, so the fed operands carry `_WORST`. A command a PROGRAM hands down is read with `cwd` None, since it runs wherever that program does: a copy's destination by its shape, and one a launcher starts (`find -exec`, `npx`) the same way (`shellscan._feed_directories`, review 9ed30a8a.1).
        # EVERY OTHER COMMAND IS READ BY `shellscan.output_landings` (worklist item ff3ab826): a command its table lists writes only through its own output spellings (`sort -o`, `git diff --output=`, `find -fprint`, `sed 'w ...'`, `uniq IN OUT`), and one it does not list is read as writing any word it names, since `curl -o`, `tar -cf`, `pandoc -o`, `touch` and `prettier --write` each spell
        # the write their own way. Each was allowed before (rc 0). The operand arms are asked of every reading before the output words are, so a command that writes through both is named by its operand.
        listing = (_WORST,) if _fed_a_listing(run) else ()
        readings = [
            (
                shellscan.run_word_writes(
                    run, _without_ref_operands(run, list(words)), cwd, listing
                ),
                note,
            )
            for words, note in variants
        ]
        for output in (False, True):
            for writes, note in readings:
                for word, how, _append in writes:
                    if how == "remove" or output != (
                        how in _OUTPUT_WRITES and not (how == "option" and name == "dd")
                    ):
                        continue
                    what = _word_write(run, name, word, how, where, base)
                    if what:
                        return what + note
        # A script run DIRECTLY by its shebang is the interpreter it names (review 05c4df4d.2): no interpreter word stands in the command.
        shebang = shellscan.shebang_interpreter(run, cwd)
        if shebang and shebang.startswith(INTERPRETERS) and not name.startswith(INTERPRETERS):
            name = shebang
        if name.startswith(INTERPRETERS):
            # The program is `shellscan.interpreter_program`'s reading (#c4542b69): the `-c` value, the heredocs only when it reads its program from stdin (a `cat > x.py <<EOF` earlier in the line is a file being written, not code being run), or a script passed BY PATH, which was not read at all before (rc 0 against rc 2 for the same program as a heredoc).
            text, kind = shellscan.interpreter_program(run, cmd, cwd)
            # A program this hook cannot read (review b922f15c.1, .4) is refused rather than run unread, when something names the review store (`_unjudgeable_names_store`).
            if kind == "unjudgeable":
                if _unjudgeable_names_store(cmd, cwd, base):
                    return "%s code this hook cannot read (%s)" % (
                        name,
                        shellscan.UNJUDGEABLE_REASON,
                    )
                continue
            code = " ".join(argv)
            if kind in ("stdin", "file"):
                code += "\n" + text
            # A PROGRAM RUN INSIDE THE REVIEW DIRECTORY writes there by any relative path (#816a7c93, as block_user_only_command_shell_write reads a command directory): `cd agent/reviews/b && python3 -c "open('a.md','w')"` named no review path in its code and was allowed (rc 0), through a link or not. Any write in its code is refused there.
            if _lands_in_reviews(".", base) and WRITE_CODE.search(code):
                return "%s code that writes inside the review directory" % name
            program = text if kind is not None and re.match(r"^python[0-9.]*$", name) else None
            if _code_writes_through_disk(code, base, program):
                return "%s code that writes through a link into the review directory" % name
            verdict = _python_writes_review(program, depth) if program is not None else None
            # A path the command line hands the program is the command line's words (`shellscan.python_handed_words`, item #0462d302).
            if program is not None and any(
                _is_review_string(w)
                for w in shellscan.python_program_handed_words(program, run, cmd)
            ):
                return "%s code writing a review path its command line hands it" % name
            # An edited tracked script is judged by what its edit adds (r92 seed S8).
            if verdict and kind == "file":
                added = _dirty_edit_adds_review_write(run, cwd, program, depth)
                verdict = verdict if added is None else added
            if verdict is None:
                verdict = _code_writes_review(code, depth)
                if verdict and kind == "file" and program is None:
                    verdict = _dirty_text_edit_may_write(run, cwd, text)
            if verdict:
                return "%s code that writes into the review directory" % name
    return ""


def _unjudgeable_names_store(cmd, cwd, base):
    """Does anything name the review store, for a program this hook cannot read: the command's text, a glob, a listing it feeds or a link it reaches (the pre-filter's own questions bar the one about programs), the directory the program runs in, or a source it may be made from (`_sources_write_review`)?

    A READABLE PROGRAM THAT ONLY MENTIONS THE DIRECTORY NAMES NOTHING (#49595e90). The pre-filter sends a command to this check when a program it runs by path has `reviews` in its text, and `scripts/ci-runner/run.ts` holds `agent/reviews/x.md` as selftest data, so `cp run.ts /tmp/m/ok.ts; python3 - <<EOF (edits run.ts) ...; npx tsx run.ts --selftest; cp /tmp/m/ok.ts run.ts; npx tsx run.ts --selftest` was refused as a review-record write (rc 2, 2026-12-08): the run after the restoring copy is unjudgeable, and nothing in the command, the program's sources or its directory names the store.
    """
    runs = list(shellscan.every_run(cmd))
    return bool(
        "reviews" in cmd
        or _computes_text(cmd, runs)
        or _lands_in_reviews(".", base)
        or _globs_reviews(cmd, cwd)
        or _feeds_listing(cmd)
        or _reaches_reviews(cmd, cwd)
        or _sources_write_review(runs, cwd)
    )


# A PATH THE COMMAND COMPUTES NAMES THE STORE WITHOUT THE WORD (review 669fb046.1). After #49595e90 an unreadable program ran unrefused when no word of the command spelled `reviews`, so `npx tsx run.ts --selftest; python3 -c "import base64; print(base64.b64decode('<open agent/reviews/... encoded>').decode())" > p.py; python3 p.py` wrote a review record (rc 0), and so did the same program joined from pieces (`'agent/rev' + 'iews/...'`, `"agent/rev" "iews/..."`) or written by `xxd -r -p`. So the command is read as naming the store, and the unreadable program is refused, when its text spells `reviews` once the quotes, `+` and `.` joining adjacent literals are gone, when it holds a decode, a character code or an evaluation (COMPUTED_TEXT), or when a run is a decoder (DECODERS), whose output no word of the line holds.
# OUT OF REACH, stated so a green is not read as more: a carried program that builds the path with plain string methods (`replace`, slicing, case changes), which the measured #49595e90 edit itself uses, and a program a script on disk prints (`python3 gen.py > p.py`), whose source `_sources_write_review` reads for writes only.
JOINED_LITERALS = re.compile(r"\\?['\"`]\s*[+.]?\s*\\?['\"`]")
COMPUTED_TEXT = re.compile(
    r"(?i)base(?:64|32|85)|b(?:64|32|16|85)decode|a85decode|\batob\b|fromCharCode|fromCodePoint"
    r"|fromhex|unhexlify|\bcodecs\b|rot.?13|\bchr\s*\(|\bzlib\b|\bgzip\b|\bbz2\b|\blzma\b"
    r"|\bmarshal\b|\bpickle\b|\beval\s*\(|\bexec\s*\(|__import__|importlib|decodeURI|\bunescape\s*\("
    r"|\\x[0-9a-f]{2}|\\u[0-9a-f{]|\\[0-7]{3}"
)
DECODERS = frozenset(
    (
        "base64",
        "base32",
        "basenc",
        "xxd",
        "openssl",
        "uudecode",
        "gzip",
        "gunzip",
        "zcat",
        "bzip2",
        "bunzip2",
        "bzcat",
        "xz",
        "unxz",
        "xzcat",
        "zstd",
        "unzstd",
        "zstdcat",
        "lz4",
        "tr",
        "rev",
        "iconv",
    )
)


def _computes_text(cmd, runs):
    """Does the command compute text a word of it does not spell: `reviews` across joined literals, a decode or character-code call (COMPUTED_TEXT), or a decoder run (DECODERS)? An unreadable program it runs may then be made from that text."""
    return bool(
        "reviews" in JOINED_LITERALS.sub("", cmd)
        or COMPUTED_TEXT.search(cmd)
        or any(r.name.rsplit("/", 1)[-1] in DECODERS for r in runs)
    )


def _code_writes_review(code, depth=0):
    """Interpreter code that writes a review path: a write on a line naming the directory, or through a name bound to such a path, or a shell command on a line that hands one to a shell.

    LINE-SCOPED, measured on its first live run: a python heredoc that patched an unrelated module, whose replacement text merely MENTIONED the directory in a comment, was refused when any write anywhere plus any mention anywhere was enough. A write and a path LITERAL (a quote followed by path characters, not prose) have to meet on one line, or through a variable assigned from such a literal.
    A SHELL CALL IS A THIRD WAY (e30f1ad1.2): on a line that hands a string to a shell (`system(...)`, `execSync(...)`, backticks), each string literal is read as a command by `_offending`, so `system("echo x > agent/reviews/a.md")` is the redirect it spells, while a literal that only names the directory is a command that writes nothing.
    """
    if REVIEW_TEXT not in code:
        return False
    for line in code.splitlines():
        if REVIEW_TEXT in line and SHELL_CALL.search(line):
            for m in _LITERAL.finditer(line):
                text = next(g for g in m.groups() if g is not None)
                if REVIEW_TEXT in text and _offending(text, depth + 1):
                    return True
    names = {
        m.group(1)
        for m in re.finditer(r"\b([A-Za-z_]\w*)\s*=\s*([^\n=]*)", code)
        if REVIEW_LITERAL.search(m.group(2))
    }
    for line in code.splitlines():
        if REVIEW_LITERAL.search(line) and WRITE_CODE.search(line):
            return True
        for name in names:
            if re.search(r"\b%s\b" % re.escape(name), line) and WRITE_CODE.search(line):
                return True
    return False


# PYTHON IS JUDGED BY ITS WRITE TARGETS (2026-10-09). The line-scoped reading below refused a heredoc that wrote only a scratchpad file, because a review path TEMPLATE flowed into the written content (`s = s.replace(..., 'agent/reviews/feat/%02d.md')` then `p.write_text(s)`): the name `s` was bound to a review literal, and a write named it. The content of a write is not where it lands.
# So a Python program that parses is read with `ast`: each write call's TARGET expression (the path `open` opens for writing, the receiver of `write_text`/`write_bytes`/`unlink`/`touch`, the destination of `os.replace`/`os.rename`/`shutil.copy*`/`shutil.move`, the path `os.remove` deletes) is refused when it holds a review path string or a name bound to one, transitively. Strings anywhere else are data. Node, perl, ruby and Python that does not parse keep the line-scoped regex.
_URL = re.compile(r"\A[A-Za-z][A-Za-z0-9+.-]*://")


def _is_review_string(value):
    return (
        isinstance(value, str) and not _URL.match(value) and REVIEW_WORD.search(value) is not None
    )


# Calls that hand a command to a shell or start a program (e30f1ad1.2), by qualified name: the first argument (or `args=`/`cmd=`) is the command, a string for a shell and a list for an argv.
_SHELL_CALLS = frozenset(
    {"os.system", "os.popen", "subprocess.run", "subprocess.call", "subprocess.check_call"}
    | {"subprocess.check_output", "subprocess.Popen", "subprocess.getoutput"}
    | {"subprocess.getstatusoutput"}
)
# Text standing in for a piece of a command the ast cannot spell: a name bound to a review path renders as one, anything else as an unknown path segment.
# The unknown ends in `/` so text glued after it still starts a segment: `f"{root}agent/reviews/a.md"` renders `_/agent/reviews/a.md`, which REVIEW_WORD matches. A bare `_` made it `_agent/reviews/a.md`, which it did not (review 071b7987.1).
_UNKNOWN = "_/"
_UNKNOWN_REVIEW = "agent/reviews/_"
# A printf-style conversion in a `%` template: `%s`, `%-10r`, `%(name)s`, `%%` (a literal percent).
_PERCENT_SPEC = re.compile(r"%(\([^)]*\))?[-#0 +]*(\*|\d+)?(\.(\*|\d+))?[a-zA-Z%]")
# A replacement field in a `str.format` template: `{}`, `{0}`, `{name!r:>10}`; `{{`/`}}` are literal braces.
_FORMAT_FIELD = re.compile(r"\{\{|\}\}|\{[^{}]*\}")
_PATH_CTORS = frozenset(("Path", "PurePath", "PosixPath", "PurePosixPath"))


def _is_path_join(func):
    """`os.path.join` or `posixpath.join`, spelled as the call names it."""
    if not (isinstance(func, ast.Attribute) and func.attr == "join"):
        return False
    owner = func.value
    if isinstance(owner, ast.Name):
        return owner.id == "posixpath"
    return (
        isinstance(owner, ast.Attribute)
        and owner.attr == "path"
        and isinstance(owner.value, ast.Name)
        and owner.value.id == "os"
    )


def _is_path_ctor(func):
    """`Path(...)` and its siblings, bare or as `pathlib.Path`."""
    if isinstance(func, ast.Name):
        return func.id in _PATH_CTORS
    return isinstance(func, ast.Attribute) and func.attr in _PATH_CTORS


def _str_dict(node, sub):
    """`{key: rendered value}` for a dict literal's constant string keys; {} for anything else."""
    if not isinstance(node, ast.Dict):
        return {}
    return {
        k.value: sub(v)
        for k, v in zip(node.keys, node.values, strict=True)
        if isinstance(k, ast.Constant) and isinstance(k.value, str)
    }


def _render(expr, bound, review_names, seen=frozenset()):
    """The text a string expression evaluates to, as near as the ast spells it: constants, f-strings, `+`, `%` and `str.format`, `os.path.join`, `Path(...)` and `/`, and names bound once to such an expression."""

    def sub(node):
        return _render(node, bound, review_names, seen)

    if isinstance(expr, ast.Constant):
        return expr.value if isinstance(expr.value, str) else str(expr.value)
    if isinstance(expr, ast.JoinedStr):
        return "".join(sub(v) for v in expr.values)
    if isinstance(expr, (ast.FormattedValue, ast.Starred)):
        return sub(expr.value)
    if isinstance(expr, ast.BinOp) and isinstance(expr.op, ast.Add):
        return sub(expr.left) + sub(expr.right)
    if isinstance(expr, ast.BinOp) and isinstance(expr.op, ast.Div):
        return sub(expr.left).rstrip("/") + "/" + sub(expr.right)
    if isinstance(expr, ast.BinOp) and isinstance(expr.op, ast.Mod):
        # Each conversion takes the next argument, after one more for each `*` width or precision; `%(key)s` takes the mapping's value; `%%` stays a percent (review 071b7987.1 sibling, 6dcf79c7.2).
        mapping = _str_dict(expr.right, sub)
        args = iter(
            [sub(e) for e in expr.right.elts]
            if isinstance(expr.right, ast.Tuple)
            else [sub(expr.right)]
        )

        def conversion(m):
            if m.group(0) == "%%":
                return "%"
            if m.group(1):
                return mapping.get(m.group(1)[1:-1], _UNKNOWN)
            for _star in range(m.group(0).count("*")):
                next(args, None)
            return next(args, _UNKNOWN)

        return _PERCENT_SPEC.sub(conversion, sub(expr.left))
    if isinstance(expr, ast.Call):
        func = expr.func
        if (
            isinstance(func, ast.Attribute)
            and func.attr in ("format", "format_map")
            and isinstance(func.value, ast.Constant)
            and isinstance(func.value.value, str)
        ):
            # A field names a positional by number or by order, or a keyword; `format_map` reads a dict (review 6dcf79c7.1). Attribute, index, conversion and spec (`{p.x}`, `{p[0]}`, `{p!r}`, `{p:>9}`) render the named value itself.
            if func.attr == "format":
                positional = [sub(a) for a in expr.args]
                named = {k.arg: sub(k.value) for k in expr.keywords if k.arg is not None}
            else:
                positional = []
                named = _str_dict(expr.args[0], sub) if expr.args else {}
            # Unbounded: a template may hold more auto-numbered fields than the call spells positionals (`'{} {} {}'.format(*row)`), and each extra one is an unknown value, never a StopIteration out of `re.sub` (review c093f0f3.1).
            order = itertools.count()

            def field(m):
                if m.group(0) in ("{{", "}}"):
                    return m.group(0)[0]
                key = re.split(r"[.\[!:]", m.group(0)[1:-1], maxsplit=1)[0]
                if key == "" or key.isdigit():
                    at = next(order) if key == "" else int(key)
                    return positional[at] if at < len(positional) else _UNKNOWN
                return named.get(key, _UNKNOWN)

            return _FORMAT_FIELD.sub(field, func.value.value)
        if _is_path_join(func) or _is_path_ctor(func):
            return "/".join(sub(a).rstrip("/") for a in expr.args) if expr.args else _UNKNOWN
        if isinstance(func, ast.Name) and func.id in ("str", "fspath") and len(expr.args) == 1:
            return sub(expr.args[0])
        if isinstance(func, ast.Attribute) and func.attr == "fspath" and len(expr.args) == 1:
            return sub(expr.args[0])
    if isinstance(expr, ast.Name):
        values = bound.get(expr.id, [])
        if len(values) == 1 and expr.id not in seen:
            return _render(values[0], bound, review_names, seen | {expr.id})
        return _UNKNOWN_REVIEW if expr.id in review_names else _UNKNOWN
    return _UNKNOWN


def _shell_commands(tree, imports, bound, review_names):
    """Every command a Python tree hands to a shell or starts, rendered as one shell line."""
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        if shellscan.python_qualified(node.func, imports) not in _SHELL_CALLS:
            continue
        arg = (
            node.args[0]
            if node.args
            else shellscan.python_keyword(node, "args") or shellscan.python_keyword(node, "cmd")
        )
        if arg is None:
            continue
        if isinstance(arg, (ast.List, ast.Tuple)):
            yield shlex.join(_render(e, bound, review_names) for e in arg.elts)
        else:
            yield _render(arg, bound, review_names)


def _python_writes_review(program, depth=0):
    """True or False for a Python program that parses, by its write targets and the shell commands it runs; None when it does not parse, so the regex reading answers instead.

    THE SHELL COMMANDS ARE ADDITIVE (e30f1ad1.2): a program whose only write is `os.system('echo x > agent/reviews/a.md')` names no write target, so each command it hands to a shell is rendered and judged by `_offending` as the shell line it is. A review path in written CONTENT is still data: only a string that reaches a shell is read as a command.
    """
    found = _python_review_writes(program, depth)
    return None if found is None else bool(found)


def _python_review_writes(program, depth=0):
    """The writes `_python_writes_review` refuses, as a multiset of line-free keys (`collections.Counter`), empty for none; None when the program does not parse.

    A key is what a write IS, never where it sits: the target as the ast spells it and as `_render` reads it, and for a target fed by a listing the rendered roots of every listing call too, so a comment or a moved block changes no key while a new target, a new value reaching an old one, or a listing re-rooted under the review directory does. `_dirty_edit_adds_review_write` compares the keys of a tracked script's working copy with its HEAD copy's.
    """
    found: collections.Counter = collections.Counter()
    if REVIEW_TEXT.rstrip("/") not in program and not _AGENT_SEGMENT.search(program):
        return found
    try:
        tree = ast.parse(program)
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        return None
    bound = shellscan.python_bindings(tree)
    review_names = shellscan.python_matching_names(bound, _is_review_string)

    def holds_review(expr):
        # A path object built a component at a time (`Path('r') / 'agent' / 'reviews' / 'x.md'`, spaces and quotes around each slash being the source's spelling only) holds no single literal naming the directory, so the rendered text is read as well.
        return shellscan.python_holds(expr, _is_review_string, review_names) or _is_review_string(
            _render(expr, bound, review_names)
        )

    def spelled(expr):
        return (ast.unparse(expr), _render(expr, bound, review_names))

    imports = shellscan.python_imports(tree)
    targets = list(shellscan.python_write_targets(tree, imports))
    found.update(("target", *spelled(t)) for t in targets if holds_review(t))
    # A target bound to what a listing over the review directory or an ancestor returns (d218ebf3), and a command handed to a shell with such a name in it, rendered as a review path.
    listed, calls = _python_listing_names(tree, imports, bound, review_names)
    if calls:
        roots = tuple(
            sorted(
                ast.unparse(n) + "\0" + "\0".join(_render(a, bound, review_names) for a in n.args)
                for n in ast.walk(tree)
                if isinstance(n, ast.Call) and id(n) in calls
            )
        )
        parents = {id(c): p for p in ast.walk(tree) for c in ast.iter_child_nodes(p)}
        found.update(
            ("listed", *spelled(t), *roots)
            for t in targets
            if _listing_target(t, listed, calls, bound, review_names, parents)
        )
    unbound = {k: v for k, v in bound.items() if k not in listed}
    found.update(
        ("shell", c)
        for c in _shell_commands(tree, imports, unbound, review_names | listed)
        if REVIEW_TEXT.rstrip("/") in c and _offending(c, depth + 1)
    )
    return found


def _head_text(target):
    """The text HEAD holds for `target` in the checkout that tracks it, or None when no checkout tracks it there (untracked, staged only, outside any checkout, unreadable)."""
    try:
        done = subprocess.run(
            ["git", "--literal-pathspecs", "show", "HEAD:./" + os.path.basename(target)],
            cwd=os.path.dirname(target) or ".",
            capture_output=True,
            check=False,
            timeout=10,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if done.returncode != 0:
        return None
    return done.stdout.decode("utf-8", "replace")


def _dirty_edit_adds_review_write(run, cwd, text, depth):
    """For a TRACKED Python script with uncommitted edits: False when every write the working copy is refused for is one its HEAD copy already makes, True when the edit adds one, None when the comparison does not apply (the program is not that file on disk, git holds no HEAD copy, or either copy does not parse).

    A TRACKED SCRIPT IS REVIEWED CODE, AND ITS EDIT IS THE DELTA (r92 seed S8). `shellscan` exempts a tracked script only while it matches HEAD (review b922f15c.3), so an edit as small as a comment sent `.ci/scripts/quality/check_plan_record.py` to the full reading, which reads a write of `git ls-files agent` entries into a scratch view as a write of listed review paths, and `python3 .ci/scripts/quality/check_plan_record.py --rendered-only --update` was refused (rc 2) once the script was dirty and allowed (rc 0) while it was clean. What HEAD already does is what the exemption trusts; what the edit adds is judged. A residue: an edit that makes an old target land elsewhere while it spells and renders the same is read as that old write.
    """
    target = shellscan.script_target(run, cwd)
    if target is None:
        return None
    try:
        with open(target, encoding="utf-8", errors="replace") as handle:
            if handle.read() != text:
                return None
    except OSError:
        return None
    head = _head_text(target)
    if head is None:
        return None
    now = _python_review_writes(text, depth)
    was = _python_review_writes(head, depth)
    if now is None or was is None:
        return None
    return bool(now - was)


# The name a line binds, in TypeScript or shell: `const x =`, `let x: T =`, `x=`.
ASSIGNED_NAME = re.compile(r"\b([A-Za-z_$][\w$]*)\s*(?::[^=;]*)?=(?![=>])")


def _dirty_text_edit_may_write(run, cwd, text):
    """For a script this hook does not parse (TypeScript, shell): False only when it is a tracked file whose uncommitted edit adds no line that writes, names a review or uses a name that holds one, True otherwise.

    The same rule as for Python (`_dirty_edit_adds_review_write`), read line by line. On 2026-12-30 an edit of two functions in `scripts/ci-runner/path-trace.ts` sent every `npx tsx` run of it to the refusal until it was committed, while the committed copy ran.
    """
    target = shellscan.script_target(run, cwd)
    if target is None:
        return True
    try:
        with open(target, encoding="utf-8", errors="replace") as handle:
            if handle.read() != text:
                return True
    except OSError:
        return True
    head = _head_text(target)
    if head is None:
        return True
    left = collections.Counter(head.splitlines())
    added = []
    for line in text.splitlines():
        if left[line] > 0:
            left[line] -= 1
        else:
            added.append(line)
    # A name that holds a review path, or is made from one that does, stands for it wherever the edit hands it on (`put(skip + '/y.md')`, review 8d1ee48e.1).
    names = {"review"}
    while True:
        more = {
            m.group(1).lower()
            for line in text.splitlines()
            for m in [ASSIGNED_NAME.search(line)]
            if m and any(n in line[m.end() :].lower() for n in names)
        }
        if more <= names:
            break
        names |= more
    return any(
        WRITE_CODE.search(line) is not None or any(n in line.lower() for n in names)
        for line in added
    )


def _is_python_run(run, cwd):
    """Is this run a Python interpreter, named or by a script's shebang?"""
    name = run.name.rsplit("/", 1)[-1]
    if not name.startswith(INTERPRETERS):
        name = shellscan.shebang_interpreter(run, cwd) or ""
    return re.match(r"^python[0-9.]*$", name) is not None


def _programs_name_reviews(cmd, cwd):
    """The pre-filter's program question: does a script `cmd` runs by path name `reviews` in its text (#c4542b69), does a Python program it runs write what a listing over an ancestor of the directory returns (d218ebf3), or does a program it runs have text this hook cannot read whose sources may (#b53f586d)?

    AN UNJUDGEABLE PROGRAM IS JUDGED BY WHAT IT CAN BE MADE FROM. `mkdir -p "$(echo n)" && cp rv.py n && python3 n/rv.py` runs `rv.py`, which writes a review file, while the walk cannot say where the copy landed: the line names no review word, so the pre-filter allowed it (rc 0), and the same line with one was refused. Refusing every such program instead turns the planting loop this repository runs (`sed -i ... x.py && python3 x.py`: 522 of 158,263 distinct Bash commands in this repository's session transcripts on 2026-10-15 run an unjudgeable program, 518 of them naming no review word) into review-record refusals.
    So the program is read through its possible sources: every file a word of the line names (each run's words, as typed and as expanded, joined to the run's directory), and the command goes to the full check, which refuses the program as unjudgeable, when one of those files is larger than a script read or holds code the full check reads as a write into the review directory (`_source_writes_review`), or when `curl`/`wget` fetches a URL or an archive is extracted, whose content no file on disk holds as code.
    Testing a source for the bare word `reviews` instead sent 55 of those 518 to the refusal, on scripts that only mention the directory; the code reading sends 1, and changes the verdict on none of the 158,263. A program generated by a command whose own files never write there (`python3 gen.py > n.py` where `gen.py` imports what does), and one downloaded by a tool other than curl or wget, are the residue this reading cannot see.
    """
    if not shellscan.PROGRAM_PREFILTER.search(cmd):
        return False
    runs = list(shellscan.every_run(cmd))
    unjudgeable = False
    for run in runs:
        text, kind = shellscan.interpreter_program(run, cmd, cwd)
        if kind == "file" and "reviews" in (text or ""):
            return True
        # A Python program that writes what a listing over an ancestor of the directory returns names no `reviews` at all (d218ebf3).
        if (
            text
            and _AGENT_SEGMENT.search(text)
            and _is_python_run(run, cwd)
            and _python_writes_review(text)
        ):
            return True
        unjudgeable = unjudgeable or kind == "unjudgeable"
    return unjudgeable and _sources_write_review(runs, cwd)


def _sources_write_review(runs, cwd):
    """Does a source an unjudgeable program of `runs` may be made from write into the review directory (`_programs_name_reviews`' reading): a URL a fetcher downloads, an extracted archive, or a file a word names that `_source_writes_review` reads as one?"""
    for run in runs:
        words = {*run.argv, *(run.xargv or ())}
        if run.name.rsplit("/", 1)[-1] in _FETCHERS and any("://" in w for w in words):
            return True
        # An archive extraction writes files whose text no file on disk holds as code either (#63109cf2): `tar -xf x.tar && python3 a.py`.
        if shellscan._tool_outputs(run)[1]:
            return True
        base = _base(shellscan.write_directory(run.cwd, cwd), cwd)
        for word in words:
            if base is None or not word or len(word) > _PATH_MAX or "\0" in word or "\n" in word:
                continue
            if _source_writes_review(os.path.join(base, word)):
                return True
    return False


# Commands whose output is a download: a program written from one has no source on disk to read.
_FETCHERS = frozenset(("curl", "wget"))


def _source_writes_review(path):
    """True when the file at `path` is larger than a script read, or holds code the full check reads as a write into the review directory (`_python_writes_review`, else the line-scoped `_code_writes_review`): a source an unjudgeable program may be made from."""
    try:
        if not os.path.isfile(path):
            return False
        if os.path.getsize(path) > shellscan._SCRIPT_MAX:
            return True
        with open(path, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except (OSError, ValueError):
        return False
    if REVIEW_TEXT.rstrip("/") not in text and not _AGENT_SEGMENT.search(text):
        return False
    verdict = _python_writes_review(text)
    return bool(_code_writes_review(text) if verdict is None else verdict)


# A LISTING OVER AN ANCESTOR OF THE REVIEW DIRECTORY NAMES REVIEW FILES (d218ebf3). Measured 2026-11-10: a python heredoc bound `files` to `subprocess.run(['grep','-rlE',...,'agent/'], ...).stdout.split()`, looped `for f in files` and ran `open(f,'w')`, rewriting a review record (rc 0): no review literal ever reached the target, and the command never spelled `reviews`, so the pre-filter allowed it unread.
# So a LISTING is read as a source of review paths when its root is `agent/reviews`, a directory under it, or one of its ancestors short of the repository root: `agent`, `agent/`, `./agent`, `../x/agent`, an absolute or `~` path ending in `/agent`. The listings are a subprocess or shell run of grep -l/-L/-r/-R, rg, find, ls, fd or git ls-files; `glob.glob`/`glob.iglob` (with `root_dir`); a path's `.glob`/`.rglob`/`.iterdir`/`.walk`; `os.walk`, `os.fwalk`, `os.scandir`, `os.listdir`.
# In Python a name is bound to one through an assignment, a walrus, a `for` or comprehension target, or a `with ... as`, transitively and through any call, attribute or index on the way (`.split()`, `.splitlines()`, `list(...)`, `[0]`), and a write target holding such a name is a review write unless what it renders to starts at a literal directory that is no ancestor (`'/tmp/out/' + basename(f)` is a copy out). In the shell the listing's output reaches a command through xargs, a `$(...)` substitution, a `for` list or a `read`.
# THE ACCEPTED LIMIT: a listing over the repository root (`.`, `**/*.md`, a bare `git ls-files`, a root that is an unknown value) is not read as one. It covers every file in the tree, so refusing its writes would refuse every repo-wide rewrite; a write that reaches the review directory that way is not seen by this reading.
_AGENT_SEGMENT = re.compile(r"(?<![\w.-])agent(?![\w.-])")
_ANCESTOR_CHAIN = ("agent", "reviews")


def _head_walks_reviews(segs):
    """Do path segments, read from their start, name `agent`, `agent/reviews` or a directory under it? A glob segment counts as a name it matches, and a `**` past the first segment walks everything below; a bare `*` or `**` FIRST is the repository root, the accepted limit."""
    for i, want in enumerate(_ANCESTOR_CHAIN):
        if i >= len(segs):
            return i > 0
        seg = segs[i]
        if i == 0 and seg in ("*", "**"):
            return False
        if seg == "**":
            return True
        if seg != want and not (any(ch in seg for ch in _GLOB) and fnmatch.fnmatchcase(want, seg)):
            return False
    return True


def _root_walks_reviews(path):
    """Is a listing rooted at `path` (a directory or a glob pattern) one that walks the review directory? A relative path is read from its start; an absolute one, a `~` one, one holding `..` and one that starts at an unknown value (`_UNKNOWN`) are read at every `agent` segment they hold, so `/srv/console/agent` counts and `/srv/agent-tools` does not."""
    text = str(path).replace("\\", "/")
    segs = [s for s in text.split("/") if s not in ("", ".")]
    anchored = not (text.startswith(("/", "~")) or ".." in segs or segs[:1] == ["_"])
    starts = [0] if anchored else range(len(segs))
    if any(_head_walks_reviews(segs[i:]) for i in starts):
        return True
    # A `..` is also read as the text cancels it (#6fdc7136): `agent/plans/..`, the root `grep -rl x ..` gets under `cd agent/plans`, is `agent`, while the reading above, kept for a `..` after a link, met `plans` and stopped. A root climbing above the start (`../x`) stays as read above.
    folded = posixpath.normpath(text)
    if ".." not in segs or folded == text or folded.startswith(("..", "/..")):
        return False
    return _root_walks_reviews(folded)


# Short options whose value is the rest of the bundle or the next word, for each searcher; `e` and `f` give the pattern. rg's `-r` is `--replace`, so its listing flags are not grep's.
_SEARCH_VALUE_LETTERS = {"grep": "efmABCdD", "rg": "efgrtTmABCjM"}
_SEARCH_LISTING_LETTERS = {"grep": frozenset("lLrRH"), "rg": frozenset("lH")}
_FILE_SUFFIX = re.compile(r"\A[^.].*\.[A-Za-z0-9]+\Z")
_SEARCH_LISTING_LONG = frozenset(
    (
        "--files-with-matches",
        "--files-without-match",
        "--recursive",
        "--dereference-recursive",
        "--files",
        "--with-filename",
    )
)


def _search_roots(name, argv, where=None):
    """The roots grep or rg walks when it prints file names, or None when it prints none: grep needs -l, -L, -r, -R or -H (or their long forms) or more than one root; rg needs -l, -H or their long forms, `--files`, more than one root, or a root that is a directory (`_names_a_directory`, read from `where`, the directory the run executes in), so a single file root (`rg -o x agent/reviews/a/b.jsonl`) prints its lines and lists nothing (727fc4a4.2). The pattern operand is dropped unless -e, -f or `--files` gives it.

    GREP NAMES FILES WITH -H AND OVER TWO ROOTS (ffbd9211.3). Its listing letters omitted `-H`, so `grep -H x <review file> | cut -d: -f1 | xargs sed -i ...` fed review paths to sed and was allowed (rc 0, measured 2026-11-10), and grep over two file roots prefixes each line with its file the same way. grep -r over one file root prints no name (GNU grep 3.12, measured 2026-11-10); it is still read as a listing, the fail-safe direction."""
    family = "rg" if name == "rg" else "grep"
    lists, operands = _search_operands(family, argv)
    if family == "rg" and not lists:
        lists = len(operands) != 1 or _names_a_directory(operands[0], where)
    if family == "grep" and not lists:
        lists = len(operands) > 1
    if not lists:
        return None
    return operands or ["."]


def _search_operands(family, argv):
    """`(lists, operands)` for a grep (`family` "grep") or rg argv: whether a listing option is given, and the operands past the pattern, which are the files or directories it reads."""
    values = _SEARCH_VALUE_LETTERS[family]
    lists = False
    pattern_given = False
    operands = []
    skip = ended = False
    for w in argv:
        if skip:
            skip = False
            continue
        if ended or not w.startswith("-") or w == "-":
            operands.append(w)
            continue
        if w == "--":
            ended = True
            continue
        if w.startswith("--"):
            key = w.split("=", 1)[0]
            lists = lists or key in _SEARCH_LISTING_LONG
            if key in ("--regexp", "--file", "--files"):
                pattern_given = True
                skip = key != "--files" and "=" not in w
            continue
        for at, letter in enumerate(w[1:]):
            if letter in values:
                pattern_given = pattern_given or letter in "ef"
                skip = at == len(w) - 2
                break
            lists = lists or letter in _SEARCH_LISTING_LETTERS[family]
    if not pattern_given:
        operands = operands[1:]
    return lists, operands


def _names_a_directory(root, where=None):
    """Can an rg root be a directory, so rg prints the names of the files it finds there? Only a word that ends in a segment with a file suffix (`b.jsonl`), holds no glob character, and is no directory on disk reads as a file; anything else is read as a directory, the fail-safe direction.

    THE DISK IS READ WHERE THE RUN IS (ffbd9211.2). The word was tested against the guard process's own directory, so under `cd agent/reviews` a directory `1104-1.v2` there read as a file and its listing was missed. A relative word is tested joined to `where` (the run's directory, as `_listing_roots` joins it, a glob in it expanded), and each reading is tested from the process's directory and from the repository root; a directory under any of them counts.
    """
    text = str(root)
    last = "" if text.endswith("/") else text.rsplit("/", 1)[-1]
    looks_like_file = (
        bool(_FILE_SUFFIX.search(last))
        and not any(ch in text for ch in _GLOB_OR_BRACE)
        and "$" not in text
    )
    if not looks_like_file:
        return True
    return any(os.path.isdir(path) for path in _disk_readings(text, where))


def _expanded(path):
    """`path` as the shell expands a glob in it (a run directory `agent/revi*s`), or itself when it holds none or matches nothing."""
    if not any(ch in path for ch in "*?["):
        return [path]
    return glob.glob(path) or [path]


def _disk_readings(text, where):
    """The paths a relative shell word `text` can name on disk: joined to `where` when it is known, and as typed, each from the process's directory and from the repository root. An absolute or `~` word is its one reading."""
    if text.startswith(("/", "~")):
        return [os.path.expanduser(text)]
    words = [text]
    if where:
        words.insert(0, os.path.join(os.path.expanduser(str(where)), text))
    bases = [""]
    with contextlib.suppress(RuntimeError):
        bases.append(str(hookio.repo_root()))
    return [p for w in words for base in bases for p in _expanded(os.path.join(base, w))]


def _listing_roots(run, outer=None, scope=None):
    """The roots a shell run walks when it prints file names (grep and rg as `_search_roots` reads them, find, ls, fd, git ls-files), joined to the run's own directory; None for any other run. `outer` is the directory the text runs in when it is known (`_text_lists_reviews`), which a relative run directory sits under, and `scope` the `(run, command)` pair of the line the text sits in: the run whose variables a root holding an expansion is read through, and the command text `_root_forms` checks past its depth cap."""
    name = run.name.rsplit("/", 1)[-1]
    argv = [str(a) for a in run.argv]
    if name in ("grep", "egrep", "fgrep", "rg"):
        here = _run_dir(run)
        if outer and (not here or not here.startswith(("/", "~"))):
            here = os.path.join(str(outer), here) if here else str(outer)
        roots = _search_roots(name, argv, here)
    elif name == "find":
        at = 0
        while at < len(argv) and (
            argv[at] in ("-H", "-L", "-P", "-D") or argv[at].startswith("-O")
        ):
            at += 2 if argv[at] == "-D" else 1
        roots = []
        for w in argv[at:]:
            if w.startswith("-") or w in ("(", "!", ")"):
                break
            roots.append(w)
        roots = roots or ["."]
    elif name == "ls":
        roots = _operands(argv) or ["."]
    elif name in ("fd", "fdfind"):
        roots = _operands(argv)[1:] or ["."]
    elif name == "git":
        at, here = shellscan._git_verb_at(argv)
        if at is None or argv[at] != "ls-files":
            return None
        roots = [os.path.join(here, r) if here else r for r in _operands(argv[at + 1 :])]
        roots = roots or [here or "."]
    else:
        return None
    # A search that prints lines, not names, lists nothing; joining its None crashed the guard on `grep x agent/plans/a.md | xargs sed -i ...` (TypeError, measured 2026-11-10), so the guard decided nothing.
    if roots is None:
        return None
    roots = [form for r in roots for form in _root_forms(r, run, scope)]
    where = str(run.cwd) if isinstance(run.cwd, str) and run.cwd else ""
    return [r if not where or r.startswith(("/", "~")) else where + "/" + r for r in roots]


# A LISTING ROOT HOLDING A VARIABLE IS READ AS ITS VALUE (#8638dd20). A feed stage and a substitution are lexed as text of their own, so the line's variables were lost and the root stayed the literal `$D`: `D=agent; grep -rl x $D | xargs sed -i s/a/b/`, `D=agent; sed -i s/a/b/ $(grep -rl x $D)` and `for D in agent; do grep -rl x $D | xargs sed -i s/a/b/; done` edit review files and were allowed (rc 0, measured 2026-11-10 at 4c9b439aac).
# Each root is read through the variables of the run its output reaches, joined with any the text assigns itself, the way `_readings` reads an operand: an assignment or `export` is its value, a loop variable each word it walks, a `read` from a listing over the directory the review directory itself, and a value from outside the line one unknown segment. An unknown root alone is the repository root, the accepted limit; under `cd agent` it is `agent/*`, an ancestor.
_SCOPE_DEPTH_CAP = 4


def _root_forms(root, inner, scope):
    """The paths a listing root may stand for: `root` itself, and when it holds an expansion and `scope` (`(run, command)`) is known, each of its readings (`_readings`) through the variables `inner` (the listing's own run, lexed apart) assigns over those of the scope's run. Past `_SCOPE_DEPTH_CAP` nested readings (a value made from a listing over itself) the root is read as `_readings` reads the line's unknown: the review directory when the line spells `reviews`."""
    if scope is None or ("$" not in root and "`" not in root):
        return [root]
    outer, cmd = scope
    depth = getattr(outer, "scope_depth", 0)
    if depth >= _SCOPE_DEPTH_CAP:
        return [root, _WORST] if _SPELLS_REVIEWS.search(cmd) else [root]
    merged = types.SimpleNamespace(
        vars={**(getattr(outer, "vars", None) or {}), **(getattr(inner, "vars", None) or {})},
        loop_vars={
            **(getattr(outer, "loop_vars", None) or {}),
            **(getattr(inner, "loop_vars", None) or {}),
        },
        cwd=getattr(outer, "cwd", None),
        command=cmd,
        scope_depth=depth + 1,
    )
    return [root, *(form for form, _definite in _readings(root, merged, cmd, known=True))]


def _text_lists_reviews(text, where=None, scope=None):
    """Does shell text run a listing over the review directory or an ancestor of it (`_root_walks_reviews`)? `where` is the directory it runs in, when known, and `scope` the `(run, command)` its output reaches, whose variables its roots are read through (`_root_forms`). Text that spells no `agent` segment is never lexed, unless an expansion in it may stand for one."""
    if not text:
        return False
    expands = scope is not None and ("$" in text or "`" in text)
    if not expands and not _AGENT_SEGMENT.search(text + " " + str(where or "")):
        return False
    for run in shellscan.every_run(text):
        roots = _listing_roots(run, where, scope)
        if roots and any(
            _root_walks_reviews(
                r if not where or r.startswith(("/", "~")) else "%s/%s" % (where, r)
            )
            for r in roots
        ):
            return True
    return False


def _names_reviews(text, where=None, scope=None):
    """Text a value is made from that names the review directory: it spells `reviews` as a path segment, or it runs a listing over the directory or an ancestor of it, whose output is review paths (d218ebf3), read alone and under `where` (`_lists_under`), its roots read through the variables of `scope`."""
    return bool(_SPELLS_REVIEWS.search(text)) or _lists_under(text, where, scope)


def _run_dir(run):
    """The directory a run executes in as the walk's `cd` state spells it (`_Run.cwd`), or None for the starting directory."""
    return run.cwd if isinstance(run.cwd, str) and run.cwd else None


def _lists_under(text, where, scope=None):
    """Does shell text list the review directory or an ancestor, read alone or with its relative roots joined to `where`, the directory of the run its output reaches?

    THE LISTING'S ROOT IS READ WHERE ITS OUTPUT IS USED (#6fdc7136). A substitution or a feed is lexed as text of its own, so the `cd` before it was lost: `cd agent/plans && sed -i s/a/b/ $(grep -rl x ..)` and `cd agent && grep -rl x . | xargs sed -i s/a/b/` edit review files and were allowed (rc 0, measured 2026-11-10). A listing prints its roots as typed, and the command it feeds opens those words from its own directory, so that directory is joined. The bare reading stays beside it, which over-reads a text that carries its own `cd`, the fail-safe direction.
    """
    return _text_lists_reviews(text, None, scope) or bool(
        where and _text_lists_reviews(text, where, scope)
    )


def _fed_a_listing(run):
    """Does xargs feed this run the output of a listing over the review directory or an ancestor (`grep -rl x agent/ | xargs sed -i ...`, or `grep -rl x . | xargs sed -i ...` under `cd agent`)?

    THE STAGE THAT PRODUCES THE INPUT IS READ, NOT THE BAG OF EVERY STAGE (#3661517d). The whole feed was lexed as one command, so in `grep -o x README.md | grep -v agent | xargs sed -i ...` the second grep's words read as more roots of the first, a grep over two roots names files, and the edit was refused (rc 2, measured 2026-11-10); `echo README.md | grep -rl x agent/ | xargs sed -i ...` read as one `echo` and was allowed. The stages are read nearest first (`shellscan._Run.feed_stages`): a stage that lists the review directory or an ancestor answers yes, and a stage that ignores its stdin (`_ignores_stdin`) or is data (a here-string, a heredoc) ends the walk, since what lies in front of it never reaches xargs. Any other stage (`sort`, `cut`, `grep -v`, `sed -n`, `awk`, a program this cannot read) passes what is in front of it through, the over-reading direction.
    """
    if "xargs" not in run.via:
        return False
    where = _run_dir(run)
    scope = (run, getattr(run, "command", None) or "")
    for stage in reversed(run.feed_stages):
        if _lists_under(stage.text, where, scope):
            return True
        if stage.kind == "data" or _ignores_stdin(stage.text):
            return False
    return False


# Commands whose output never holds what arrives on their stdin. A search or a `cat` counts only with a file operand (`_reads_files`), and an `echo` or a `printf` only with no expansion in its words, since its value may be what a `read` in an enclosing loop took from the stage in front (`grep -rl x agent/ | while read f; do echo $f | xargs sed -i ...; done`).
_STDIN_BLIND = frozenset(("find", "ls", "fd", "fdfind"))


def _reads_files(name, argv):
    """Does a grep, rg or cat run read files named by its operands rather than its stdin? `-`, a stdin device (`/dev/stdin`, `/dev/fd/0`, `/proc/self/fd/0`) and an operand whose value is unknown (`$x`, a backtick) may all be stdin, so any of them means the run passes its stdin through (review b3ef7ca3.1)."""
    if name in ("grep", "egrep", "fgrep", "rg"):
        operands = _search_operands("rg" if name == "rg" else "grep", argv)[1]
    elif name == "cat":
        operands = _operands(argv)
    else:
        return False
    return bool(operands) and not any(_may_be_stdin(o) for o in operands)


# The procfs spelling is a RECOGNISED path, never read (the worktree-stdin-anchor precedent in .ci/rediacc_ci/quality/hook_cross_os.py): the root is named once, from REDIACC_REVIEW_STDIN_PROCFS, so a machine whose procfs is not at /proc still recognises its own spelling of stdin.
_PROCFS_ENV = "REDIACC_REVIEW_STDIN_PROCFS"
_PROCFS_ROOT = (os.environ.get(_PROCFS_ENV) or "/proc").rstrip("/") or "/proc"
_STDIN_DEVICES = frozenset(
    (
        "-",
        "/dev/stdin",
        "/dev/fd/0",
        _PROCFS_ROOT + "/self/fd/0",
        _PROCFS_ROOT + "/thread-self/fd/0",
    )
)


def _may_be_stdin(operand):
    """An operand that is, or may expand to, the run's stdin: one of `_STDIN_DEVICES` under any spelling the kernel resolves to it (repeated slashes, a `.` segment), a trailing slash too (the kernel answers ENOTDIR for `/dev/stdin/`, but `normpath` strips it and the read stays the over-reading, blocking direction), or a word the shell still expands."""
    if "$" in operand or "`" in operand:
        return True
    if not operand.startswith("/"):
        return operand in _STDIN_DEVICES
    spelled = posixpath.normpath(re.sub(r"/+", "/", operand))
    return spelled in _STDIN_DEVICES


def _ignores_stdin(text):
    """Is every command a pipeline stage's shell text runs (`shellscan.FeedStage`) one whose output holds nothing from its stdin? A command run by xargs reads its words from stdin, so it never is; a stage that lexes to no command is not either."""
    runs = list(shellscan.every_run(text))
    if not runs:
        return False
    for run in runs:
        name = run.name.rsplit("/", 1)[-1]
        argv = [str(a) for a in run.argv]
        if "xargs" in run.via:
            return False
        if name in ("echo", "printf"):
            if any("$" in a or "`" in a for a in argv):
                return False
        elif name == "git":
            at, _here = shellscan._git_verb_at(argv)
            if at is None or argv[at] != "ls-files":
                return False
        elif name not in _STDIN_BLIND and not _reads_files(name, argv):
            return False
    return True


def _feeds_listing(cmd):
    """The pre-filter's listing question for the shell: does xargs feed any run the output of a listing over the review directory or an ancestor? A substitution, a `for` list and a `read` are read by `_globs_reviews` through `_readings`."""
    # A variable may spell the ancestor in pieces (`A=age; B=nt; grep -rl x $A$B | xargs ...`, #8638dd20), so a line feeding xargs through an expansion is read too.
    if not _AGENT_SEGMENT.search(cmd) and not ("xargs" in cmd and ("$" in cmd or "`" in cmd)):
        return False
    return any(_fed_a_listing(run) for run in shellscan.every_run(cmd))


_PY_LISTING_FUNCS = frozenset(("os.walk", "os.fwalk", "os.scandir", "os.listdir"))
_PY_LISTING_METHODS = frozenset(("glob", "rglob", "iterdir", "walk"))


def _python_listing_call(node, imports, bound, review_names):
    """Is this Python call a listing over the review directory or an ancestor of it (`_root_walks_reviews`), its root rendered by `_render`?"""

    def render(expr):
        return _render(expr, bound, review_names)

    func = node.func
    qualified = shellscan.python_qualified(func, imports)
    if qualified in ("glob.glob", "glob.iglob"):
        pattern = node.args[0] if node.args else shellscan.python_keyword(node, "pathname")
        if pattern is None:
            return False
        root_dir = shellscan.python_keyword(node, "root_dir")
        text = render(pattern)
        if root_dir is not None and not text.startswith("/"):
            text = render(root_dir).rstrip("/") + "/" + text
        return _root_walks_reviews(text)
    if qualified in _PY_LISTING_FUNCS:
        root = node.args[0] if node.args else None
        root = root if root is not None else shellscan.python_keyword(node, "top")
        root = root if root is not None else shellscan.python_keyword(node, "path")
        return _root_walks_reviews(render(root) if root is not None else ".")
    if qualified in _SHELL_CALLS:
        arg = (
            node.args[0]
            if node.args
            else shellscan.python_keyword(node, "args") or shellscan.python_keyword(node, "cmd")
        )
        if arg is None:
            return False
        if isinstance(arg, (ast.List, ast.Tuple)):
            line = shlex.join(render(e) for e in arg.elts)
        else:
            line = render(arg)
        cwd = shellscan.python_keyword(node, "cwd")
        return _text_lists_reviews(line, render(cwd) if cwd is not None else None)
    if (
        isinstance(func, ast.Attribute)
        and func.attr in _PY_LISTING_METHODS
        and not qualified.startswith(("glob.", "os."))
    ):
        text = render(func.value)
        # `rglob` walks every directory below its receiver; `glob` and `walk` are read by their own pattern and root.
        if func.attr in ("glob", "rglob") and node.args:
            text = (
                text.rstrip("/") + ("/**/" if func.attr == "rglob" else "/") + render(node.args[0])
            )
        return _root_walks_reviews(text)
    return False


def _python_listing_names(tree, imports, bound, review_names):
    """`(names, calls)`: the names bound, transitively, to a value carrying a listing over the review directory or an ancestor, and the ids of the listing calls themselves. A binding is an assignment, a walrus, a `for` or comprehension target, a `with ... as` and a `match` capture of its subject (ffbd9211.1 sweep); a value carries a listing when any node in it is such a call or such a name."""
    calls = {
        id(n)
        for n in ast.walk(tree)
        if isinstance(n, ast.Call) and _python_listing_call(n, imports, bound, review_names)
    }
    if not calls:
        return set(), calls
    # An annotation with no value (`x: list`) binds nothing; its None value carries nothing below.
    pairs: list[tuple[ast.AST, ast.expr | None]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Assign):
            pairs.extend((t, node.value) for t in node.targets)
        elif isinstance(node, (ast.NamedExpr, ast.AnnAssign, ast.AugAssign)):
            pairs.append((node.target, node.value))
        elif isinstance(node, (ast.For, ast.AsyncFor, ast.comprehension)):
            pairs.append((node.target, node.iter))
        elif isinstance(node, ast.withitem) and node.optional_vars is not None:
            pairs.append((node.optional_vars, node.context_expr))
        elif isinstance(node, ast.Match):
            pairs.extend((case.pattern, node.subject) for case in node.cases)
    names: set = set()

    def carries(expr):
        return any(
            (isinstance(n, ast.Name) and n.id in names) or id(n) in calls for n in ast.walk(expr)
        )

    changed = True
    while changed:
        changed = False
        for target, value in pairs:
            if value is None or not carries(value):
                continue
            for n in ast.walk(target):
                bound_name = n.id if isinstance(n, ast.Name) else None
                if isinstance(n, (ast.MatchAs, ast.MatchStar)):
                    bound_name = n.name
                elif isinstance(n, ast.MatchMapping):
                    bound_name = n.rest
                if bound_name and bound_name not in names:
                    names.add(bound_name)
                    changed = True
    return names, calls


_SCOPES = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda, ast.Module)


def _binds(node, name):
    """Does anything inside `node` bind `name`: a store to it, an import, `def` or `class` of it, an `except ... as` of it, or a `match` capture of it?"""
    for n in ast.walk(node):
        if isinstance(n, ast.Name) and n.id == name and isinstance(n.ctx, ast.Store):
            return True
        if isinstance(n, ast.alias) and (n.asname or n.name.split(".", 1)[0]) == name:
            return True
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n.name == name:
            return True
        if isinstance(n, (ast.ExceptHandler, ast.MatchAs, ast.MatchStar)) and n.name == name:
            return True
        if isinstance(n, ast.MatchMapping) and n.rest == name:
            return True
    return False


def _straight_line_value(node, name, parents):
    """The value of the plain assignment (`name = value`, `name: T = value`) that binds `name` last before `node` on a straight line through the enclosing blocks, or None when the binding reaching it is anything else: a loop or compound statement binding it, a binding inside the statement itself, or none before the enclosing function or module.

    A REBINDING CLEARS A LISTING NAME (727fc4a4.3). The listing names are bound flow-insensitively, so after `for f in glob.glob('agent/**/*.md', recursive=True): ...` a later `f = '/tmp/x'; open(f, 'w')` was refused. A name whose reaching binding is a plain assignment of a value carrying no listing is cleared.

    ONLY THE WRITE'S OWN BLOCKS CLEAR IT (ffbd9211.1). The walk up took a step only from a statement, so a write in an `except`, `else` or `finally` block stepped from the handler, which is no statement, past the `try` to the plain assignment before it: `f = '/tmp/x'` then a `try` binding `f` to a listing and raising, and `open(f, 'w')` in its handler, read `'/tmp/x'` and was allowed (rc 0, measured 2026-11-10). Each block from the write outward is now searched for the nearest earlier binding, and the search stops with None at the first compound statement or clause around the write (`if`, `for`, `while`, `with`, `try` and its handlers, `match` and its cases) that binds the name anywhere in it, its test, target, pattern, other branches and later statements included. A loop's back edge and an exception's jump both reach the write from such a binding, and an `if`'s other branch is read the same way, the fail-safe direction.
    """
    cur = node
    innermost = True
    while True:
        parent = parents.get(id(cur))
        if parent is None:
            return None
        if isinstance(cur, ast.stmt):
            # A walrus or comprehension in the write's own statement (`[open(f, 'w') for f in listing]`) binds before the write reads.
            if innermost and _binds(cur, name):
                return None
            innermost = False
            for field in ("body", "orelse", "finalbody"):
                block = getattr(parent, field, None)
                if not isinstance(block, list) or not any(s is cur for s in block):
                    continue
                for earlier in reversed(block[: [id(s) for s in block].index(id(cur))]):
                    if not _binds(earlier, name):
                        continue
                    if isinstance(earlier, ast.Assign) and all(
                        isinstance(t, ast.Name) for t in earlier.targets
                    ):
                        return earlier.value
                    if (
                        isinstance(earlier, ast.AnnAssign)
                        and isinstance(earlier.target, ast.Name)
                        and earlier.value is not None
                    ):
                        return earlier.value
                    return None
                break
        if isinstance(parent, _SCOPES):
            return None
        if _binds(parent, name):
            return None
        cur = parent


def _listing_target(expr, names, calls, bound, review_names, parents):
    """Is a write target a path a listing over the review directory produced? It must hold a listing name whose reaching binding is a listing (`_straight_line_value`), or a listing call; it is cleared only when it renders (a live listing name as `agent/reviews/_`, a cleared one as its reaching value) to a path whose literal head, before the first value the ast cannot spell, is a directory that is no ancestor of the review directory: `'/tmp/out/' + basename(f)` is a copy out, and `f`, `f.with_suffix(...)`, `'agent/' + relpath(f)` and `os.path.join(ROOT, f)` with ROOT the repository are not."""

    def carries(value):
        return any(
            (isinstance(n, ast.Name) and n.id in names) or id(n) in calls for n in ast.walk(value)
        )

    live: set = set()
    cleared: dict = {}
    for n in ast.walk(expr):
        if isinstance(n, ast.Name) and n.id in names:
            value = _straight_line_value(n, n.id, parents)
            if value is None or carries(value):
                live.add(n.id)
            else:
                cleared[n.id] = [value]
    if not live and not any(id(n) in calls for n in ast.walk(expr)):
        return False
    unbound = {k: v for k, v in bound.items() if k not in names}
    unbound.update((k, v) for k, v in cleared.items() if k not in live)
    text = _render(expr, unbound, review_names | live)
    if REVIEW_WORD.search(text):
        return True
    segs = text.split("/")
    if "_" not in segs:
        return False
    head = "/".join(segs[: segs.index("_")])
    if head in ("", ".", "./") or _root_walks_reviews(head):
        return True
    return os.path.isabs(head) and os.path.isdir(os.path.join(head, "agent", "reviews"))


def run(ev):
    cmd = ev.field("tool_input", "command")
    try:
        cwd = ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        cwd = ev.cwd
    # A script run by path names the directory in its own text, not the command's (#c4542b69), so the pre-filter reads those scripts too; the lexer starts only when an interpreter is named. A glob or brace can spell the directory without the word (`echo revi*s/... | xargs cp ...` under `cd agent`, #7094b75e), so a command with a word the full check would read as one is read too (`_globs_reviews`).
    # A LINK SPELLS THE DIRECTORY WITHOUT THE WORD (#816a7c93): with `lnk` a link into `agent/reviews`, `cd lnk && tee x.md` names neither, so a command the text test passes is read once more against the disk, and only one whose directories and words stay outside the review directory takes the cheap path.
    # A LISTING SPELLS THE DIRECTORY WITHOUT THE WORD (d218ebf3): `grep -rl x agent/ | xargs sed -i ...` names an ancestor, and so does a Python program writing what one returns (`_programs_name_reviews`).
    if (
        "reviews" not in cmd
        and not _globs_reviews(cmd, cwd)
        and not _programs_name_reviews(cmd, cwd)
        and not _feeds_listing(cmd)
        and not _reaches_reviews(cmd, cwd)
    ):
        return hookio.ALLOW
    what = _offending(cmd, cwd=cwd)
    if not what:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % what)
    return hookio.DENY
