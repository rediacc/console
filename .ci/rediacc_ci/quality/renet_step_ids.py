"""The renet step-id scanner shared by the run-animation gate.

It lists every step id renet's non-test Go sources pass to a step timer's `Start` or `Record` (a string literal or a same-package string constant), with the `file:line` of each call. `check:ci-run-animation-coverage` (run_animation_coverage.py) reads it for rules R3 and R4; it moved here from the retired step-to-scene coverage gate (PLAN-run-animations RA17).
"""

from __future__ import annotations

import functools
import os
import re
import typing

from rediacc_ci import paths

if typing.TYPE_CHECKING:
    from collections.abc import Iterable

RENET_REL = "private/renet"
# The package that DEFINES StepTimer. Its own methods take `name` as a parameter, so it emits no id of its own and is not scanned.
TIMER_PKG_REL = "pkg/output"
# Floors for the REAL tree, measured 2026-11-25 against renet 7c5464c8: 1000+ non-test Go files, 47 timer calls, 29 distinct ids. Set well under each so routine churn never trips them and a collapse always does.
MIN_GO_FILES = 300
MIN_CALLS = 20
MIN_IDS = 15
SKIP_DIRS = frozenset({"vendor", "testdata", "node_modules", ".git"})


# One alternation so a `//` inside a string literal is never read as a comment, and a quote inside a comment never opens a string.
_TOKEN_RE = re.compile(
    r'"(?:\\.|[^"\\\n])*"'  # interpreted string
    r"|`[^`]*`"  # raw string
    r"|'(?:\\.|[^'\\\n])*'"  # rune
    r"|//[^\n]*"  # line comment
    r"|/\*.*?\*/",  # block comment
    re.DOTALL,
)
_CONST_BLOCK_RE = re.compile(r"\bconst\s*\((.*?)\n\s*\)", re.DOTALL)
_CONST_LINE_RE = re.compile(r'\bconst\s+(\w+)\s*(?:[\w.]+\s*)?=\s*"((?:\\.|[^"\\\n])*)"')
_CONST_ENTRY_RE = re.compile(r'^\s*(\w+)\s*(?:[\w.]+\s*)?=\s*"((?:\\.|[^"\\\n])*)"', re.MULTILINE)
_TYPED_NAME_RE = re.compile(r"\b(\w+)\s+\*output\.StepTimer\b")
_NEW_TIMER_RE = re.compile(r"\b(\w+)\s*:?=\s*output\.NewStepTimer\w*\s*\(")
# `func Name(...)` or a method `func (r *R) Name(...)`; either returns the timer.
_TIMER_FUNC_RE = re.compile(r"\bfunc\s+(?:\([^)]*\)\s*)?(\w+)\s*\([^)]*\)\s*\*output\.StepTimer\b")
# A declaration prefix right before an alias name: `func ` or a method `func (r *R) `.
_FUNC_DECL_TAIL_RE = re.compile(r"\bfunc\s*(?:\([^)]*\)\s*)?$")
_RECEIVER_CALL_RE = re.compile(r"\b(\w+)\.(Start|Record)\s*\(\s*")
_FIRST_ARG_RE = re.compile(r'"((?:\\.|[^"\\\n])*)"\s*[,)]|`([^`]*)`\s*[,)]|([A-Za-z_]\w*)\s*[,)]')


_NOT_NEWLINE_RE = re.compile(r"[^\n]")


def _blank(text: str) -> str:
    """`text` as spaces of the same length, newlines kept."""
    return _NOT_NEWLINE_RE.sub(" ", text) if "\n" in text else " " * len(text)


class CannotRunError(Exception):
    """The inputs could not be read; exit 77, never a verdict."""


def blank_comments(src: str) -> str:
    """`src` with every comment replaced by spaces of the same length, newlines kept, so offsets and line numbers survive."""

    def repl(m: re.Match[str]) -> str:
        tok = m.group(0)
        if tok.startswith(("//", "/*")):
            return _blank(tok)
        return tok

    return _TOKEN_RE.sub(repl, src)


def mask_strings(src: str) -> str:
    """`src` (already comment-blanked) with every string and rune BODY replaced by spaces, delimiters kept, so a call spelled inside a string literal is not a call site. Offsets match `src`, which is where the argument is then read from."""

    def repl(m: re.Match[str]) -> str:
        tok = m.group(0)
        if tok.startswith(("//", "/*")):
            return tok
        return tok[0] + _blank(tok[1:-1]) + tok[-1]

    return _TOKEN_RE.sub(repl, src)


def package_constants(sources: list[str]) -> dict[str, str]:
    """Every string constant one package's (comment-blanked) files declare, name -> value."""
    out: dict[str, str] = {}
    for src in sources:
        if "const" not in src:
            continue
        for block in _CONST_BLOCK_RE.findall(src):
            out.update(_CONST_ENTRY_RE.findall(block))
        out.update(_CONST_LINE_RE.findall(src))
    return out


def timer_names(sources: list[str]) -> set[str]:
    """The names a step timer is held under, across every file: typed declarations, NewStepTimer assignments, and assignments from a function returning *output.StepTimer."""
    names: set[str] = set()
    funcs: set[str] = set()
    for src in sources:
        # Every pattern below spells it, and most files do not.
        if "StepTimer" not in src:
            continue
        names.update(_TYPED_NAME_RE.findall(src))
        names.update(_NEW_TIMER_RE.findall(src))
        funcs.update(_TIMER_FUNC_RE.findall(src))
    for fn in funcs:
        pat = re.compile(r"\b(\w+)\s*:?=\s*(?:\w+\.)*" + re.escape(fn) + r"\s*\(")
        for src in sources:
            if fn in src:
                names.update(pat.findall(src))
    # A function's own name is not a holder, and `func` keyword captures are impossible by construction of the patterns above.
    return names - funcs


def timer_aliases(sources: list[str], names: set[str]) -> set[str]:
    """Names bound to a timer method VALUE (`mark: timer.Record`, `m := t.Start`); a call through one is a timer call."""
    if not names:
        return set()
    alt = "|".join(sorted(re.escape(n) for n in names))
    pat = re.compile(
        r"\b(\w+)\s*(?::=|=|:)\s*(?:\w+\.)*(?:" + alt + r")\.(?:Start|Record)\b(?!\s*\()"
    )
    out: set[str] = set()
    for src in sources:
        if ".Start" in src or ".Record" in src:
            out.update(pat.findall(src))
    return out


def _line_of(src: str, offset: int) -> int:
    return src.count("\n", 0, offset) + 1


def calls_in(
    src: str,
    names: set[str],
    aliases: set[str],
    consts: dict[str, str],
    masked: str | None = None,
):
    """Yield (line, id_or_None, raw_arg) for every timer call in one comment-blanked file. id is None when the argument does not resolve."""
    if masked is None:
        masked = mask_strings(src)
    sites: list[int] = [m.end() for m in _RECEIVER_CALL_RE.finditer(masked) if m.group(1) in names]
    if aliases:
        alt = "|".join(sorted(re.escape(a) for a in aliases))
        # The optional receiver is deliberate: an alias bound as a struct field (`mark: timer.Record`) is called as `d.mark(`, and a receiver's type is not knowable from the text. An unrelated method that shares an alias name and takes a string is therefore read as a call (an R1 or R4 finding the author clears by renaming one side), which a missed emitter would not give.
        for m in re.finditer(r"(?<![\w])(?:\w+\.)?(?:" + alt + r")\s*\(\s*", masked):
            # A declaration `func mark(` or a method `func (r *R) mark(` is not a call.
            before = masked[max(0, m.start() - 80) : m.start()]
            if _FUNC_DECL_TAIL_RE.search(before):
                continue
            sites.append(m.end())
    for end in sorted(set(sites)):
        arg = _FIRST_ARG_RE.match(src, end)
        line = _line_of(src, end)
        if arg is None:
            yield line, None, src[end : end + 60].split("\n", 1)[0]
        elif arg.group(1) is not None:
            yield line, arg.group(1), arg.group(1)
        elif arg.group(2) is not None:
            yield line, arg.group(2), arg.group(2)
        else:
            ident = arg.group(3)
            yield line, consts.get(ident), ident


def go_files(renet: str) -> list[str]:
    """Non-test Go sources under renet, repo-relative to renet, outside the timer's own package."""
    out: list[str] = []
    for dirpath, dirnames, filenames in paths.walk_tree(renet, exclude_dirs=SKIP_DIRS):
        dirnames.sort()
        for fn in sorted(filenames):
            if not fn.endswith(".go") or fn.endswith("_test.go"):
                continue
            rel = os.path.relpath(os.path.join(dirpath, fn), renet).replace(os.sep, "/")
            if os.path.dirname(rel) == TIMER_PKG_REL:
                continue
            out.append(rel)
    return out


def emitted_ids(renet: str) -> dict:
    """{'ids': {id: [rel:line]}, 'unresolved': [finding], 'files': n, 'calls': n} for a renet tree.

    Blanking comments and strings is the cost of this scan, so a file is blanked only when its raw text holds a word one of the patterns needs: a blanked text never holds a word its raw text lacks.
    """
    files = go_files(renet)
    raws: dict[str, str] = {}
    for rel in files:
        with open(os.path.join(renet, rel), encoding="utf-8", errors="replace") as fh:
            raws[rel] = fh.read()

    @functools.cache
    def text(rel: str) -> str:
        return blank_comments(raws[rel])

    @functools.cache
    def masked(rel: str) -> str:
        return mask_strings(text(rel))

    @functools.cache
    def consts(pkg: str) -> dict[str, str]:
        return package_constants([text(r) for r in files if os.path.dirname(r) == pkg])

    def holding(words: Iterable[str]) -> set[str]:
        alt = "|".join(sorted(re.escape(w) for w in words))
        pat = re.compile(r"(?<!\w)(?:" + alt + r")(?!\w)") if alt else None
        return {rel for rel in files if pat is not None and pat.search(raws[rel])}

    near = {r for r in files if any(w in raws[r] for w in ("StepTimer", ".Start", ".Record"))}
    # A file may take its timer from a helper and spell none of the three.
    near |= holding(fn for rel in near for fn in _TIMER_FUNC_RE.findall(masked(rel)))
    ordered = [masked(rel) for rel in files if rel in near]
    names = timer_names(ordered)
    aliases = timer_aliases(ordered, names)
    callers = near | holding(aliases)
    ids: dict[str, list[str]] = {}
    unresolved: list[str] = []
    calls = 0
    for rel in files:
        if rel not in callers:
            continue
        for line, literal, raw in calls_in(text(rel), names, aliases, {}, masked(rel)):
            sid = consts(os.path.dirname(rel)).get(raw) if literal is None else literal
            calls += 1
            where = "%s/%s:%d" % (RENET_REL, rel, line)
            if sid is None:
                unresolved.append(
                    "%s: the step id argument `%s` is neither a string literal nor a same-package string constant,"
                    " so this gate cannot read it; pass a literal or a `const` (R4)"
                    % (where, raw.strip())
                )
            else:
                ids.setdefault(sid, []).append(where)
    return {
        "ids": ids,
        "unresolved": unresolved,
        "files": len(files),
        "calls": calls,
        "names": names,
        "aliases": aliases,
    }


FIX_OUTPUT = (
    "package output\n"
    "type StepTimer struct{}\n"
    "func (t *StepTimer) Start(name string) {}\n"
    'func (t *StepTimer) Record(name string, d int, detail string) { t.Start("never_read") }\n'
)
