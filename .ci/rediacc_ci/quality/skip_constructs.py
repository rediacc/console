"""check:ci-skip-constructs -- a NEW test-hiding construct is refused unless it names an operator ruling.

WHY THIS EXISTS. Operator ruling 2026-11-29: "CI tests EVERYTHING. A skip that hides a red is not a fix ... Add an enforcement so this cannot recur, for example a guard or gate that refuses a new -skip, t.Skip or skipIf in CI test wrappers unless it names an operator ruling (ASKED:<minute>Z), with a control." The trigger was commit 9705f426d9, which added `-skip TestEBPF_Netaudit` to
`.ci/rediacc_ci/private/renet_ebpf_e2e.py`; nothing refused it, and a skipped test reports exactly like a passing one.

WHAT COUNTS, by class (the class name is the first field of every baseline key):

  go-flag   a `go test` `-skip`/`-run` (or a test binary's `-test.skip`/`-test.run`) in a CI wrapper: `.ci/rediacc_ci/**` (its `tests/` excepted: those assert the wrapper's argv, they do not run anything), `.github/workflows/**`, `scripts/ci-runner/**`. Only a file that invokes `go test` (or a `-test.` flag) is read for it, and only code: a Python comment or docstring, a YAML/shell `#` comment and a TS `//` line are prose. `-run` is in because a
            narrowing `-run` hides every test it does not name just as surely as `-skip` hides the one it does.
  go-skip   `t.Skip(`, `t.Skipf(`, `t.SkipNow(` (receiver `t`, `b`, `tb`, `f` or `<x>.T()`) in any `.go` file of console, private/renet or private/account.
  js-skip   `describe|it|test|suite|bench[.x].skip|skipIf|runIf|fixme`, `xit(`/`xdescribe(`/`xtest(`, `ctx.skip(` in a test-ish JS/TS file (a `.test.`/`.spec.` name, or under a `test/`, `tests/`, `__tests__/` or `e2e*/` directory). `runIf` and Playwright's `fixme` are in because each is a skip spelled the other way round.
  py-skip   read from the AST, so a string or comment that MENTIONS one is not one: `pytest.mark.skip`/`skipif`/`xfail`, `pytest.skip(`, `pytest.xfail(`, `pytest.importorskip(`, `<x>.skipTest(`, `unittest.skip`/`skipIf`/`skipUnless`/`expectedFailure`, in a test-ish Python file (`test_*.py`, `*_test.py`, `conftest.py`, or under a `test/`/`tests/` directory). `xfail` and `importorskip` are
            in because an expected failure hides a red and a missing-module skip IS the missing-tool skip.
  local-only  a `kind: 'local-only'` ci entry in scripts/ci-runner/manifest.ts, keyed on the entry's id: a gate CI never runs. An entry whose own block (its `id:` line down to the `kind: 'local-only'` line) declares `gate: false` AND whose id sits outside the check namespaces (`check:`, `test:`) is a command (a builder, a generator, a release entry), not a hidden test, and is not judged. Every other entry is judged: `gate: true`, no `gate:` field, or a `check:`/`test:` id with `gate: false`, since that field only keeps the scheduler from running a check (review 20f989a5.1).

NOT HERE, AND WHY: a blanket (`"findings": "*"`) entry in `.ci/config/carried-reds.json`. That file is a RECORD (`.ci/policy/record-paths.json`), and a gate whose traced inputs name a record is whole-tree under the gate contract, because manifest.ts citing it would make every manifest reader a reader of the record and a record-only commit could no longer advance a receipt. The one parser of that file is
`.claude/rediacc_hooks/guards/block_unverified_push.py` (`STAR_REASON_MIN` sits beside the rule an ASKED requirement would join), so that is where a blanket carry's ruling belongs. Nothing under the console's own `agent/` is read either: it is records and scratch, never a CI-tested tree. A submodule's `agent/` directory is read like any other path of that repository.

`continue-on-error` is NOT here: check:ci-workflows already bans it, and a second copy of a ban drifts from the first.

HOW A NEW ONE IS ADMITTED. `ASKED:<YYYY-MM-DDTHH:MM>Z` on the construct's own line, or on a comment line directly above it. Nothing else, except the platform shape below. The format is checked; whether the operator really answered at that minute is not (this gate reads no clock and no transcript), and the minute is there to be audited in review.

PLATFORM GUARDS ARE ALLOWLISTED BY SHAPE, EVERYTHING ELSE IS NOT, and that is the decision this gate makes. A skip whose ONLY condition is a literal OS-identity probe (`process.platform`, `os.platform()`, `sys.platform`, `os.name`, `platform.system()`, `runtime.GOOS`), compared to a string, with nothing else in the predicate (it must match that shape whole, so no `&&`, `||`, `|`, `^`, ternary or Go init statement can ride along), is admitted with no minute: the OS is a fixed property of the lane, and the test runs on the lane whose OS it names. The probe must be LITERAL and sit
in the construct's own predicate (the skipIf argument, the skipif condition) or in the `if` directly around it; an alias (`!isLinux`, `posixIt`) is not admitted, because a name can say "linux" while its value says "the tool is installed". NOT admitted, on purpose:
  * a missing-tool or missing-module skip (`shutil.which`, `exec.LookPath`, `importorskip`, `HAS_STRACE`): in CI the tool is supposed to be THERE, so a skip on its absence turns a broken runner image into a green run. That is the class the ruling targets.
  * a root or non-root check (`os.geteuid()`): the CI runner is one user, so a skip keyed on the user is a test CI either always or never runs, and "never" is a hidden red.
  * an environment-variable or topology skip (`!hasCeph`, `K8S_MODE`): the lane decides, and a lane that silently lacks the topology is the failure.
  * a compound predicate: `win32 || !hasTool` is a tool skip wearing a platform hat.
Every construct that predates the gate, of every shape, is in the baseline instead, so the allowlist needs no exceptions for history.

THE BASELINE (.ci/config/skip-constructs-baseline.json) is shrink-only and generated. A key is `<class>|<file>|<normalized line text>|#<n>`: whitespace-collapsed text of the construct's line (for a Python argv, the flag and the token after it), and n its occurrence index among identical unadmitted constructs in that file. No line number, so a move does not re-key an entry; an edit to the line does, and that is when a human should look again. A NEW key is red. A baselined key that is gone is red too, until `--write-baseline` drains it, which refuses to add (`shrink_only.write_verdict`). After a drain, diff old and new: the added side must be empty.

WHAT IT CANNOT SEE. A skip reached through `from pytest import *` or a re-exporting helper module (direct `import pytest as pt` and `from unittest import skip` aliases ARE resolved), a skip in a helper outside the test-ish paths above (a JS/Python helper module named like source), a skip computed at runtime (`test.skip(gate.skip)` where `gate` comes from elsewhere is keyed but its predicate is opaque), a swap (one baselined construct removed and an identical one added in the same file keeps its key), a CI step that is deleted outright, and a forged ASKED minute. It does not run tests either: check:ci-pytest's runtime skip keys are the other half.

---- gate ----
step: Test skip constructs need an operator ruling
needs: submodules
slow: true
lane: quality-code
selftest: true
why: a new skip, narrowing -run, skipIf, xfail or local-only entry hides a test CI no longer runs;
     operator ruling 2026-11-29 admits one only with ASKED:<minute>Z, and existing ones sit in a shrink-only baseline
---- end gate ----
"""

from __future__ import annotations

import ast
import collections
import io
import json
import pathlib
import re
import subprocess
import sys
import tokenize
from typing import NamedTuple

from rediacc_ci import paths
from rediacc_ci.quality import shrink_only

GATE = "check:ci-skip-constructs"
BASELINE_REL = ".ci/config/skip-constructs-baseline.json"
MANIFEST_REL = "scripts/ci-runner/manifest.ts"
# Never read: records (the gate contract's whole-tree rule) and scratch. See the docstring.
EXCLUDED_PREFIXES = ("agent/",)
SELF_RELS = (
    ".ci/rediacc_ci/quality/skip_constructs.py",
    ".ci/rediacc_ci/tests/gates/test_gate_skip_constructs.py",
)

# (label, path relative to the console root). Every one must be checked out: a missing submodule is a red with the fix, never a quieter scan.
SCOPE = (
    ("console", ""),
    ("private/renet", "private/renet"),
    ("private/account", "private/account"),
)
OUT_OF_SCOPE = ("private/bin", "private/elite", "private/homebrew-tap")

# ANTI-VACUITY FLOORS, measured 2026-11-29: 1,238 test-ish .py, 1,128 test-ish JS/TS, 1,967 .go in renet. A scan far below these has lost its file list and its silence would read as a clean tree.
MIN_FILES = {"py-skip": 600, "js-skip": 600, "go-skip": 1000, "go-flag": 5}

ASKED_RE = re.compile(r"ASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z")
COMMENT_OPENERS = ("#", "//", "/*", "*", "--")

WRAPPER_PREFIXES = (".ci/rediacc_ci/", ".github/workflows/", "scripts/ci-runner/")
WRAPPER_EXCLUDED = (".ci/rediacc_ci/tests/",)
GO_TEST_RE = re.compile(r"\bgo\b[\"',\s]+test\b|-test\.(?:run|skip)\b")
GO_FLAG_RE = re.compile(r"(?<![\w-])-(?:test\.)?(?:skip|run)(?=[\s=\"'\],]|$)")

GO_SKIP_RE = re.compile(r"(?:\b(?:t|b|tb|f)|\.T\(\))\.Skip(?:f|Now)?\(")
JS_SKIP_RE = re.compile(
    r"\b(?:describe|it|test|suite|bench)(?:\.\w+)*\.(?:skip|skipIf|runIf|fixme)\b"
    r"|\b(?:xit|xdescribe|xtest)\s*\("
    r"|\b(?:ctx|context)\.skip\s*\("
)
# PREFILTERS, each a strict superset of its detector's tokens, so a file without one is never parsed. Speed only: a token missing here would be a blind spot, which is why the selftest runs every detector case through them.
JS_PREFILTER_RE = re.compile(r"skip|runIf|fixme|\bx(?:it|describe|test)\b")
PY_PREFILTER_RE = re.compile(r"skip|xfail|expectedfailure", re.IGNORECASE)
JS_SUFFIX_RE = re.compile(r"\.[cm]?[jt]sx?$")
JS_TESTISH_RE = re.compile(r"\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|/)(?:tests?|__tests__|e2e[^/]*)/")
PY_TESTISH_RE = re.compile(r"(?:^|/)(?:test_[^/]*|[^/]*_test|conftest)\.py$|(?:^|/)tests?/")
LOCAL_ONLY_RE = re.compile(r"kind:\s*'local-only'")
MANIFEST_ID_RE = re.compile(r"^\s*id:\s*'([^']+)'")
MANIFEST_GATE_FALSE_RE = re.compile(r"^\s*gate:\s*false\s*,?\s*(//.*)?$")
MANIFEST_ENTRY_EDGE = ("{", "}", "},")
# The manifest's check namespaces: every gate id starts with one of these. An id in them is a check whatever its `gate:` field says, because `gate: false` only keeps the scheduler from running it, which is the hiding this class refuses (review 20f989a5.1).
MANIFEST_CHECK_NAMESPACES = ("check:", "test:")

# A platform predicate is a POSITIVE shape, matched whole after string literals are blanked to "": one literal OS probe compared to one string, optionally parenthesised, optionally negated, and nothing else. A blacklist of connectives missed `|`, `^` and a ternary (review 0b0b722b.2); a whole-string match leaves no room for a second operand of any spelling.
_JS_PROBE = r"(?:process\.platform|os\.platform\(\))"
_JS_CMP = r"(?:===|!==|==|!=)"
JS_PLATFORM_ONLY_RE = re.compile(
    r'^\s*!?\s*\(?\s*(?:%s\s*%s\s*""|""\s*%s\s*%s)\s*\)?\s*$'
    % (_JS_PROBE, _JS_CMP, _JS_CMP, _JS_PROBE)
)
GO_PLATFORM_ONLY_RE = re.compile(
    r'^\s*\(?\s*(?:runtime\.GOOS\s*(?:==|!=)\s*""|""\s*(?:==|!=)\s*runtime\.GOOS)\s*\)?\s*$'
)
STRING_LIT_RE = re.compile(r"'(?:\\.|[^'\\])*'|\"(?:\\.|[^\"\\])*\"|`(?:\\.|[^`\\])*`")

PY_MARK_ATTRS = frozenset(("skip", "skipif", "xfail"))
PY_PYTEST_CALLS = frozenset(("skip", "xfail", "importorskip"))
PY_UNITTEST_ATTRS = frozenset(("skip", "skipIf", "skipUnless", "expectedFailure"))

GREEN = "\033[0;32m"
RED = "\033[0;31m"
YELLOW = "\033[1;33m"
NC = "\033[0m"


class Construct(NamedTuple):
    cls: str
    path: str
    line: int
    text: str
    admitted: str  # "" (needs the baseline), "asked", or "platform"


class CannotRunError(Exception):
    """The gate cannot see what it judges; a red, never a pass."""


# --------------------------------------------------------------------------- shared line helpers


def normalize(text: str) -> str:
    return " ".join(text.split())


def asked_at(lines: list[str], index: int) -> bool:
    """ASKED on the construct's own line, or on the comment line directly above it (no blank between)."""
    if ASKED_RE.search(lines[index]):
        return True
    if index == 0:
        return False
    above = lines[index - 1].strip()
    return above.startswith(COMMENT_OPENERS) and bool(ASKED_RE.search(above))


def is_comment_line(line: str, openers: tuple[str, ...]) -> bool:
    return line.strip().startswith(openers)


def first_argument(text: str, start: int) -> str | None:
    """The first top-level argument of the call whose `(` IMMEDIATELY follows `start` (whitespace allowed), or None when no call opens there.

    Only that group: a later `(...)` on the line is the test body, not the predicate (review 0b0b722b.1 found `it.skip('x', () => { if (process.platform === 'win32') return; })` admitted because the old helper took the first group anywhere). A call that does not close on this line returns what it has, and a `,`, `)` or end inside a string literal or a nested bracket does not end the argument.
    """
    match = re.compile(r"\s*\(").match(text, start)
    if not match:
        return None
    depth = 0
    quote = ""
    out = []
    pos = match.end()
    while pos < len(text):
        ch = text[pos]
        if quote:
            out.append(ch)
            if ch == "\\" and pos + 1 < len(text):
                out.append(text[pos + 1])
                pos += 2
                continue
            if ch == quote:
                quote = ""
        elif ch in "'\"`":
            quote = ch
            out.append(ch)
        elif ch in "([{":
            depth += 1
            out.append(ch)
        elif ch in ")]}":
            if depth == 0:
                break
            depth -= 1
            out.append(ch)
        elif ch == "," and depth == 0:
            break
        else:
            out.append(ch)
        pos += 1
    return "".join(out)


def text_predicate_is_platform(predicate: str, shape: re.Pattern[str]) -> bool:
    """The whole predicate, string literals blanked, matches the platform-only shape: nothing else may sit beside the probe."""
    return bool(shape.match(STRING_LIT_RE.sub('""', predicate)))


def enclosing_if(lines: list[str], index: int) -> str:
    """The condition of an `if` on the previous non-blank line, or ''."""
    for back in range(index - 1, -1, -1):
        prev = lines[back].strip()
        if not prev:
            continue
        match = re.match(r"^(?:\}\s*else\s+)?if\s*(.*?)\s*\{?\s*$", prev)
        return match.group(1) if match else ""
    return ""


# --------------------------------------------------------------------------- detectors (pure: path + text in, constructs out)


def go_skips(path: str, text: str) -> list[Construct]:
    if "Skip" not in text:
        return []
    lines = text.splitlines()
    found = []
    for index, line in enumerate(lines):
        if is_comment_line(line, ("//", "/*", "*")):
            continue
        for match in GO_SKIP_RE.finditer(line):
            admitted = ""
            if asked_at(lines, index):
                admitted = "asked"
            else:
                same = re.search(r"\bif\s+(.*?)\s*\{", line[: match.start()])
                cond = same.group(1) if same else enclosing_if(lines, index)
                if cond and text_predicate_is_platform(cond, GO_PLATFORM_ONLY_RE):
                    admitted = "platform"
            found.append(Construct("go-skip", path, index + 1, normalize(line), admitted))
    return found


def js_skips(path: str, text: str) -> list[Construct]:
    if not JS_PREFILTER_RE.search(text):
        return []
    lines = text.splitlines()
    found = []
    for index, line in enumerate(lines):
        if is_comment_line(line, ("//", "/*", "*")):
            continue
        for match in JS_SKIP_RE.finditer(line):
            admitted = ""
            if asked_at(lines, index):
                admitted = "asked"
            else:
                predicate = first_argument(line, match.end())
                if predicate is not None and not predicate.strip():
                    # `test.skip()` / `ctx.skip()` with no argument: its guard is the `if` around it.
                    predicate = enclosing_if(lines, index)
                if predicate and text_predicate_is_platform(predicate, JS_PLATFORM_ONLY_RE):
                    admitted = "platform"
            found.append(Construct("js-skip", path, index + 1, normalize(line), admitted))
    return found


def _dotted(node: ast.AST) -> str:
    parts = []
    while isinstance(node, ast.Attribute):
        parts.append(node.attr)
        node = node.value
    if isinstance(node, ast.Name):
        parts.append(node.id)
    elif isinstance(node, ast.Call):
        parts.append(_dotted(node.func) + "()")
    return ".".join(reversed(parts))


PY_PROBES = frozenset(("sys.platform", "os.name", "platform.system()"))


def py_is_platform(expr: ast.AST | None) -> bool:
    """`[not] <probe> <op> "<str>"` (either side), `<probe> in (...)`, or `[not] <probe>.startswith("<str>")`, and nothing compound."""
    if expr is None:
        return False
    if isinstance(expr, ast.UnaryOp) and isinstance(expr.op, ast.Not):
        return py_is_platform(expr.operand)
    if isinstance(expr, ast.Compare) and len(expr.ops) == 1:
        sides = [expr.left, expr.comparators[0]]
        probe = [s for s in sides if _dotted(s) in PY_PROBES]
        other = [s for s in sides if _dotted(s) not in PY_PROBES]
        if len(probe) != 1 or len(other) != 1:
            return False
        value = other[0]
        if isinstance(value, ast.Constant) and isinstance(value.value, str):
            return True
        return isinstance(value, (ast.Tuple, ast.List, ast.Set)) and all(
            isinstance(e, ast.Constant) and isinstance(e.value, str) for e in value.elts
        )
    if isinstance(expr, ast.Call) and isinstance(expr.func, ast.Attribute):
        return (
            expr.func.attr == "startswith"
            and _dotted(expr.func.value) in PY_PROBES
            and len(expr.args) == 1
            and isinstance(expr.args[0], ast.Constant)
        )
    return False


class PyNames(NamedTuple):
    """What this file's imports call pytest, unittest and pytest.mark, plus the bare names bound to a skip (review 0b0b722b.5: `import pytest as pt; pt.skip()` and `from unittest import skip` were invisible)."""

    pytest: frozenset[str]
    unittest: frozenset[str]
    mark: frozenset[str]
    bare: dict[str, str]


def py_names(tree: ast.AST) -> PyNames:
    pytest_names, unittest_names, mark_names = {"pytest"}, {"unittest"}, {"mark"}
    bare: dict[str, str] = {}
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                if alias.name == "pytest":
                    pytest_names.add(alias.asname or "pytest")
                elif alias.name == "unittest":
                    unittest_names.add(alias.asname or "unittest")
        elif isinstance(node, ast.ImportFrom) and node.module in (
            "pytest",
            "unittest",
            "_pytest.mark",
        ):
            for alias in node.names:
                local = alias.asname or alias.name
                if node.module == "unittest" and alias.name in PY_UNITTEST_ATTRS:
                    bare[local] = "unittest." + alias.name
                elif node.module != "unittest" and alias.name == "mark":
                    mark_names.add(local)
                elif node.module == "pytest" and alias.name in PY_PYTEST_CALLS:
                    bare[local] = "pytest." + alias.name
    return PyNames(frozenset(pytest_names), frozenset(unittest_names), frozenset(mark_names), bare)


def _py_kind(node: ast.AST, names: PyNames) -> str:
    """The construct an Attribute or a bare Name node names, or ''."""
    if isinstance(node, ast.Name):
        return names.bare.get(node.id, "") if isinstance(node.ctx, ast.Load) else ""
    if not isinstance(node, ast.Attribute):
        return ""
    owner = _dotted(node.value)
    if node.attr in PY_MARK_ATTRS and (owner in names.mark or owner.endswith(".mark")):
        return "mark." + node.attr
    if node.attr in PY_PYTEST_CALLS and owner in names.pytest:
        return "pytest." + node.attr
    if node.attr == "skipTest":
        return "skipTest"
    if node.attr in PY_UNITTEST_ATTRS and owner in names.unittest:
        return "unittest." + node.attr
    return ""


def py_skips(path: str, text: str) -> list[Construct]:
    if not PY_PREFILTER_RE.search(text):
        return []
    lines = text.splitlines()
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        # Over-count, the safe direction: an unparsable test file is scanned as text.
        # Any skip-family word, owner or alias unknown, since an unparsable file names no imports.
        rough = re.compile(
            r"\b(?:skip|skipif|xfail|importorskip|skipTest|skipIf|skipUnless|expectedFailure)\b"
        )
        return [
            Construct(
                "py-skip", path, i + 1, normalize(line), "asked" if asked_at(lines, i) else ""
            )
            for i, line in enumerate(lines)
            if rough.search(line)
        ]
    parents: dict[ast.AST, ast.AST] = {}
    for parent in ast.walk(tree):
        for child in ast.iter_child_nodes(parent):
            parents[child] = parent
    names = py_names(tree)
    found = []
    for node in ast.walk(tree):
        kind = _py_kind(node, names)
        if not kind:
            continue
        lineno = getattr(node, "lineno", None)
        if not isinstance(lineno, int) or lineno < 1:
            # Review 74ddc5f6.1: a fallback of 0 made lines[-1] read the file's last line; a kind on a node with no line is a detector defect, so it fails loudly.
            raise ValueError("skip construct %r has no line number" % kind)
        index = lineno - 1
        admitted = ""
        if asked_at(lines, index):
            admitted = "asked"
        else:
            call = parents.get(node)
            condition = None
            if (
                isinstance(call, ast.Call)
                and call.func is node
                and call.args
                and kind.endswith(("skipif", "xfail", "skipIf", "skipUnless"))
            ):
                condition = call.args[0]
            else:
                # The statement holding the construct, then the `if` whose body holds that statement.
                stmt: ast.AST | None = node
                while stmt is not None and not isinstance(stmt, ast.stmt):
                    stmt = parents.get(stmt)
                holder = parents.get(stmt) if stmt is not None else None
                if isinstance(holder, ast.If) and stmt in holder.body:
                    condition = holder.test
            if py_is_platform(condition):
                admitted = "platform"
        found.append(Construct("py-skip", path, lineno, normalize(lines[index]), admitted))
    return sorted(found, key=lambda c: c.line)


def _py_docstring_lines(text: str) -> set[int]:
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return set()
    skip: set[int] = set()
    for node in ast.walk(tree):
        if (
            isinstance(node, ast.Expr)
            and isinstance(node.value, ast.Constant)
            and isinstance(node.value.value, str)
        ):
            skip.update(range(node.lineno, (node.end_lineno or node.lineno) + 1))
    return skip


def go_flags(path: str, text: str) -> list[Construct]:
    """`-skip`/`-run` in a wrapper that invokes go test, in CODE only."""
    if not GO_TEST_RE.search(text):
        return []
    lines = text.splitlines()
    found = []
    if path.endswith(".py"):
        docstrings = _py_docstring_lines(text)
        try:
            tokens = [
                t
                for t in tokenize.generate_tokens(io.StringIO(text).readline)
                if t.type
                not in (
                    tokenize.NL,
                    tokenize.NEWLINE,
                    tokenize.COMMENT,
                    tokenize.INDENT,
                    tokenize.DEDENT,
                )
            ]
        except (tokenize.TokenError, SyntaxError, IndentationError):
            # FAIL CLOSED (review 0b0b722b.3): a wrapper tokenize cannot read is scanned as plain lines below, which over-counts (a flag inside a docstring then counts too). Returning nothing here was the one path on which a `-skip` could hide.
            return _go_flag_lines(path, lines, ("#",))
        for pos, tok in enumerate(tokens):
            if tok.type != tokenize.STRING or tok.start[0] in docstrings:
                continue
            for match in GO_FLAG_RE.finditer(tok.string):
                line_no = tok.start[0] + tok.string.count("\n", 0, match.start())
                following = next((t.string for t in tokens[pos + 1 :] if t.string != ","), "")
                if (
                    '"' not in tok.string[1:-1]
                    and "'" not in tok.string[1:-1]
                    and len(tok.string) < 24
                ):
                    text_key = normalize("%s %s" % (tok.string, following))
                else:
                    text_key = normalize(lines[line_no - 1])
                admitted = "asked" if asked_at(lines, line_no - 1) else ""
                found.append(Construct("go-flag", path, line_no, text_key, admitted))
        return found
    openers = ("//", "/*", "*") if path.endswith((".ts", ".js", ".mjs")) else ("#",)
    return _go_flag_lines(path, lines, openers)


def _go_flag_lines(path: str, lines: list[str], openers: tuple[str, ...]) -> list[Construct]:
    """The line-based go-flag scan: every flag outside a comment line (and, for `#` comments, outside a trailing one)."""
    found = []
    for index, line in enumerate(lines):
        if is_comment_line(line, openers):
            continue
        code = re.split(r"\s#", line, maxsplit=1)[0] if openers == ("#",) else line
        for _ in GO_FLAG_RE.finditer(code):
            admitted = "asked" if asked_at(lines, index) else ""
            found.append(Construct("go-flag", path, index + 1, normalize(line), admitted))
    return found


def declares_gate_false(lines: list[str], id_line: int, kind_line: int) -> bool:
    """True when the entry's OWN block, from its `id:` line down to its `kind: 'local-only'` line, declares `gate: false`.

    A `gate:` line of a neighbouring entry never counts: an entry edge (a bare `{`, `}` or `},` indented less than the `id:` line) between the two lines means the `id:` found belongs to another entry, and then nothing is skipped. Absent `gate:` keeps the entry judged.
    """
    id_indent = len(lines[id_line]) - len(lines[id_line].lstrip())
    gate_false = False
    for line in lines[id_line + 1 : kind_line]:
        indent = len(line) - len(line.lstrip())
        if line.strip() in MANIFEST_ENTRY_EDGE and indent < id_indent:
            return False
        if indent == id_indent and MANIFEST_GATE_FALSE_RE.match(line):
            gate_false = True
    return gate_false


def local_only_entries(path: str, text: str) -> list[Construct]:
    lines = text.splitlines()
    found = []
    for index, line in enumerate(lines):
        if not LOCAL_ONLY_RE.search(line) or is_comment_line(line, ("//", "*", "/*")):
            continue
        gate_id = "?"
        id_line = -1
        for back in range(index, -1, -1):
            match = MANIFEST_ID_RE.match(lines[back])
            if match:
                gate_id = match.group(1)
                id_line = back
                break
        if (
            id_line >= 0
            and not gate_id.startswith(MANIFEST_CHECK_NAMESPACES)
            and declares_gate_false(lines, id_line, index)
        ):
            continue
        admitted = "asked" if asked_at(lines, index) else ""
        found.append(Construct("local-only", path, index + 1, "id:%s" % gate_id, admitted))
    return found


# --------------------------------------------------------------------------- routing and keys


def classes_for(path: str, *, console: bool = True) -> list[str]:
    """Which detectors read this path, relative to its own repository. Pure, so the selftest pins the routing.

    `agent/` is console's records and scratch; a submodule's own `agent/` directory is ordinary code and is read (review 0b0b722b.4).
    """
    out: list[str] = []
    if console and path.startswith(EXCLUDED_PREFIXES):
        return out
    if path.endswith(".go"):
        out.append("go-skip")
    if JS_SUFFIX_RE.search(path) and JS_TESTISH_RE.search(path):
        out.append("js-skip")
    if path.endswith(".py") and PY_TESTISH_RE.search(path):
        out.append("py-skip")
    if (
        path.startswith(WRAPPER_PREFIXES)
        and not path.startswith(WRAPPER_EXCLUDED)
        and path not in SELF_RELS
        and path.endswith((".py", ".sh", ".yml", ".yaml", ".ts", ".js", ".mjs"))
    ):
        out.append("go-flag")
    if path == MANIFEST_REL:
        out.append("local-only")
    return out


DETECTORS = {
    "go-skip": go_skips,
    "js-skip": js_skips,
    "py-skip": py_skips,
    "go-flag": go_flags,
    "local-only": local_only_entries,
}


def keys_for(constructs: list[Construct]) -> list[str]:
    """Baseline keys for the UNADMITTED constructs, occurrence-indexed among identical ones in a file, in the given order."""
    seen: collections.Counter[tuple[str, str, str]] = collections.Counter()
    keys = []
    for item in constructs:
        if item.admitted:
            continue
        ident = (item.cls, item.path, item.text)
        seen[ident] += 1
        keys.append("%s|%s|%s|#%d" % (item.cls, item.path, item.text, seen[ident]))
    return keys


def split_key(key: str) -> tuple[str, str, str]:
    """(class, path, text) of a key. The TEXT may itself hold `|` (a `go test ... | tee` line), so the class and path come off the left and the occurrence off the right; a plain split cut such a line short and printed its location as line 0."""
    cls, _, rest = key.partition("|")
    path, _, rest = rest.partition("|")
    text = rest.rsplit("|", 1)[0] if "|#" in rest else rest
    return cls, path, text


def judge(baseline: list[str], current: list[str]) -> tuple[list[str], list[str]]:
    """(new, gone): keys not in the baseline, and baselined keys no longer found."""
    known = set(current)
    return shrink_only.baseline_additions(baseline, current), [
        k for k in baseline if k not in known
    ]


# --------------------------------------------------------------------------- the tree


def _ls_files(repo: pathlib.Path) -> list[str]:
    result = subprocess.run(
        ["git", "-C", str(repo), "ls-files", "-z"], capture_output=True, text=True, check=False
    )
    if result.returncode != 0:
        raise CannotRunError("git ls-files failed in %s: %s" % (repo, result.stderr.strip()))
    return [p for p in result.stdout.split("\0") if p]


def scan(root: pathlib.Path) -> tuple[list[Construct], collections.Counter[str], list[str]]:
    """Every construct in scope, the per-class file counts, and the per-repo summary lines."""
    missing = [label for label, rel in SCOPE if rel and not (root / rel / ".git").exists()]
    if missing:
        raise CannotRunError(
            "%s not checked out, so its tests would go unjudged. Fix: git submodule update --init %s"
            % (", ".join(missing), " ".join(missing))
        )
    constructs: list[Construct] = []
    files: collections.Counter[str] = collections.Counter()
    summary = []
    for label, rel in SCOPE:
        repo = root / rel if rel else root
        listed = _ls_files(repo)
        read = 0
        for name in listed:
            full_rel = "%s/%s" % (rel, name) if rel else name
            # A submodule path is routed on its own repo-relative name, and only the language detectors apply there: the wrapper and manifest classes are console's.
            classes = classes_for(name, console=not rel)
            if rel:
                classes = [c for c in classes if c in ("go-skip", "js-skip", "py-skip")]
            if not classes:
                continue
            path = repo / name
            if not path.is_file() or path.is_symlink():
                continue
            text = path.read_text(encoding="utf-8", errors="replace")
            read += 1
            for cls in classes:
                files[cls] += 1
                constructs.extend(DETECTORS[cls](full_rel, text))
        summary.append("%s %d" % (label, read))
    if not (root / MANIFEST_REL).is_file():
        raise CannotRunError(
            "%s is missing; the gate cannot judge what it cannot read" % MANIFEST_REL
        )
    return constructs, files, summary


def read_baseline(root: pathlib.Path) -> list[str] | None:
    path = root / BASELINE_REL
    if not path.is_file():
        return None
    doc = json.loads(path.read_text(encoding="utf-8"))
    entries = doc.get("entries")
    if not isinstance(entries, list) or not all(isinstance(e, str) for e in entries):
        raise CannotRunError("%s has no list of string `entries`" % BASELINE_REL)
    return entries


def write_baseline(root: pathlib.Path, current: list[str], *, first_seed: bool) -> int:
    previous = read_baseline(root)
    exists = previous is not None
    additions = shrink_only.baseline_additions(previous or [], current) if exists else []
    verdict = shrink_only.write_verdict(
        baseline_exists=exists, first_seed=first_seed, additions=additions
    )
    if verdict == "missing-baseline":
        print(
            "%s✗ %s is missing; a deleted baseline is not a clean tree. Restore it from history, or pass "
            "--first-seed only when the gate itself is new.%s" % (RED, BASELINE_REL, NC),
            file=sys.stderr,
        )
        return 1
    if verdict == "would-grow":
        print(
            "%s✗ --write-baseline refused: it would ADD %d construct(s). The baseline only shrinks; add "
            "ASKED:<YYYY-MM-DDTHH:MM>Z naming the operator's ruling, or remove the skip. Do not add it to the baseline.%s"
            % (RED, len(additions), NC),
            file=sys.stderr,
        )
        for key in additions:
            print("    + %s" % key, file=sys.stderr)
        return 1
    doc = {
        "note": (
            "SHRINK-ONLY, AND GENERATED by `PYTHONPATH=.ci python3 -m rediacc_ci.quality.skip_constructs "
            "--write-baseline`; do not hand-edit except to re-key one entry whose line was edited. Every "
            "entry is a test-hiding construct (a Go -skip/-run in a CI wrapper, t.Skip, skip/skipIf/"
            "fixme, pytest skip/xfail/importorskip, a local-only manifest entry) "
            "that predates check:ci-skip-constructs (operator ruling 2026-11-29). Key: "
            "<class>|<file>|<normalized line>|#<occurrence>. This list may only lose members; a new "
            "construct needs ASKED:<YYYY-MM-DDTHH:MM>Z on its line or the comment line above."
        ),
        "version": 1,
        "entries": sorted(current),
    }
    path = root / BASELINE_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    # ensure_ascii: a key copies its source line verbatim, and an em dash in a renet test message must not land in this repository's authored text.
    path.write_text(json.dumps(doc, indent=2, ensure_ascii=True) + "\n", encoding="utf-8")
    removed = len(set(previous or []) - set(current))
    print("✓ wrote %s: %d entr(ies), %d drained, 0 added" % (BASELINE_REL, len(current), removed))
    return 0


def require_floors(files: collections.Counter[str]) -> None:
    """Both the verdict and a --write-baseline pass through here: a drain over a tree the scan cannot see would empty the baseline, a shrink the write rule allows."""
    for cls, floor in MIN_FILES.items():
        if files[cls] < floor:
            raise CannotRunError(
                "only %d file(s) read for %s (floor %d): the gate is not seeing the tree, and its green would mean nothing"
                % (files[cls], cls, floor)
            )


def report(root: pathlib.Path, constructs: list[Construct], summary: list[str]) -> int:
    baseline = read_baseline(root)
    if baseline is None:
        raise CannotRunError(
            "%s is missing; a deleted baseline would make every construct new or none of them judged"
            % BASELINE_REL
        )
    current = keys_for(constructs)
    new, gone = judge(baseline, current)
    by_line: dict[tuple[str, str, str], list[int]] = {}
    for item in constructs:
        if not item.admitted:
            by_line.setdefault((item.cls, item.path, item.text), []).append(item.line)

    admitted = [c for c in constructs if c.admitted]
    per_class = collections.Counter(c.cls for c in constructs)
    print(
        "skip constructs: %d file(s) read (%s; out of scope, printed every run: %s); %d construct(s): %s"
        % (
            sum(int(s.rsplit(" ", 1)[1]) for s in summary),
            ", ".join(summary),
            ", ".join(OUT_OF_SCOPE),
            len(constructs),
            ", ".join("%s %d" % (k, per_class[k]) for k in DETECTORS),
        )
    )
    print("  exempt by name (they hold the patterns as data): %s" % ", ".join(SELF_RELS))
    for item in admitted:
        print("  admitted (%s): %s:%d %s" % (item.admitted, item.path, item.line, item.text[:140]))

    if new:
        print(
            "%s✗ %d NEW test-hiding construct(s) without an operator ruling:%s"
            % (RED, len(new), NC),
            file=sys.stderr,
        )
        for key in new:
            cls, path, text = split_key(key)
            lines = by_line.get((cls, path, text), [0])
            print(
                "  %s:%s [%s] %s" % (path, ",".join(map(str, lines)), cls, text[:200]),
                file=sys.stderr,
            )
        print(
            "  Fix the test so it runs in CI, or, when the operator ruled the skip, put ASKED:<YYYY-MM-DDTHH:MM>Z on "
            "that line or the comment line directly above it. "
            "A platform skip is admitted only as one literal OS probe compared to one string, and nothing else. Do not add it to the baseline.",
            file=sys.stderr,
        )
    if gone:
        print(
            "%s✗ %d baselined construct(s) are gone; drain them:%s" % (RED, len(gone), NC),
            file=sys.stderr,
        )
        for key in gone:
            print("  - %s" % key, file=sys.stderr)
        print(
            "  Run `PYTHONPATH=.ci python3 -m rediacc_ci.quality.skip_constructs --write-baseline` and commit %s. "
            "If the line was only edited, the construct re-keyed: hand-edit that one entry rather than reseeding."
            % BASELINE_REL,
            file=sys.stderr,
        )
    if new or gone:
        return 1
    print(
        "%s✓ no new test-hiding construct: %d baselined, %d admitted (asked %d, platform %d)%s"
        % (
            GREEN,
            len(current),
            len(admitted),
            sum(1 for c in admitted if c.admitted == "asked"),
            sum(1 for c in admitted if c.admitted == "platform"),
            NC,
        )
    )
    return 0


# --------------------------------------------------------------------------- selftest: both directions, per detector

ASK = "ASKED:" + "2026-11-29T10:00Z"
# Assembled from halves so this module holds no literal invocation: gate-spec.ts `inferredNeeds` reads a `go test` or `npx` in code as a runtime need, and this gate runs neither.
GO_TEST = "go" + " test"


def selftest() -> int:
    cases: list[
        tuple[str, tuple[int, int], tuple[int, int]]
    ] = []  # (name, expected (unadmitted, admitted), got)

    def expect(name: str, found: list[Construct], unadmitted: int, admitted: int = 0) -> None:
        got_u = sum(1 for c in found if not c.admitted)
        got_a = sum(1 for c in found if c.admitted)
        cases.append((name, (unadmitted, admitted), (got_u, got_a)))

    expect(
        "go -skip in a py argv fires",
        go_flags("w.py", 'cmd = [\n "go",\n "test",\n "-skip",\n "TestX",\n]\n'),
        1,
    )
    expect("go -run in yaml fires", go_flags("w.yml", "run: %s ./pkg -run TestA\n" % GO_TEST), 1)
    expect(
        "go flag in a yaml comment does not fire",
        go_flags("w.yml", "run: %s ./pkg\n# a -run here is prose\n" % GO_TEST),
        0,
    )
    expect(
        "go flag in a py docstring does not fire",
        go_flags("w.py", '"""%s -skip X"""\ncmd = ["go", "test"]\n' % GO_TEST),
        0,
    )
    expect(
        "--run (vitest) does not fire",
        go_flags("w.yml", "run: %s ./x && vitest --run\n" % GO_TEST),
        0,
    )
    expect("a file that runs no Go tests is not read", go_flags("w.yml", "run: tool -run x\n"), 0)
    expect(
        "ASKED on the line above admits a go flag",
        go_flags("w.py", 'cmd = ["go", "test",\n  # %s\n  "-skip", "X"]\n' % ASK),
        0,
        1,
    )
    expect(
        "t.Skip fires", go_skips("a_test.go", 'func TestA(t *testing.T) {\n\tt.Skip("x")\n}\n'), 1
    )
    expect("s.T().Skipf fires", go_skips("a_test.go", '\ts.T().Skipf("x %d", 1)\n'), 1)
    expect(
        "p.SkipAnswer does not fire",
        go_skips("dns.go", "\tif err := p.SkipAnswer(); err != nil {\n"),
        0,
    )
    expect(
        "a GOOS guard admits t.Skip",
        go_skips("a_test.go", 'if runtime.GOOS == "windows" {\n\tt.Skip("posix")\n}\n'),
        0,
        1,
    )
    expect(
        "a LookPath guard does not admit",
        go_skips(
            "a_test.go", 'if _, err := exec.LookPath("x"); err != nil {\n\tt.Skip("no x")\n}\n'
        ),
        1,
    )
    expect(
        "a Geteuid guard does not admit",
        go_skips("a_test.go", 'if os.Geteuid() != 0 {\n\tt.Skip("root")\n}\n'),
        1,
    )
    expect(
        "a compound GOOS guard does not admit",
        go_skips("a_test.go", 'if runtime.GOOS == "windows" || noTool {\n\tt.Skip("x")\n}\n'),
        1,
    )
    expect(
        "it.skipIf(!tool) fires",
        js_skips("a.test.ts", "it.skipIf(!rsyncAvailable)('x', () => {});\n"),
        1,
    )
    expect("test.fixme fires", js_skips("a.spec.ts", "test.fixme('broken', async () => {});\n"), 1)
    expect("xit fires", js_skips("a.test.js", "xit('x', () => {});\n"), 1)
    expect(
        "a platform skipIf is admitted",
        js_skips("a.test.ts", "it.skipIf(process.platform === 'win32')('x', () => {});\n"),
        0,
        1,
    )
    expect(
        "an alias platform skip is not admitted",
        js_skips("a.test.ts", "it.skipIf(!isLinux)('x', () => {});\n"),
        1,
    )
    expect(
        "a platform-or-tool skip is not admitted",
        js_skips(
            "a.test.ts", "it.skipIf(process.platform === 'win32' || !hasSsh)('x', () => {});\n"
        ),
        1,
    )
    expect("a commented skip does not fire", js_skips("a.test.ts", "// it.skip('x')\n"), 0)
    expect(
        "ASKED on the same line admits a js skip",
        js_skips("a.test.ts", "test.skip(!hasCeph, 'x'); // %s\n" % ASK),
        0,
        1,
    )
    expect(
        "a malformed ASKED does not admit",
        js_skips("a.test.ts", "test.skip(!hasCeph, 'x'); // ASKED:2026-11-29\n"),
        1,
    )
    expect(
        "mark.skipif(tool) fires",
        py_skips(
            "test_a.py",
            "import pytest\n@pytest.mark.skipif(not HAS_X, reason='no x')\ndef test_a():\n    pass\n",
        ),
        1,
    )
    expect(
        "importorskip fires",
        py_skips("test_a.py", "import pytest\nm = pytest.importorskip('m')\n"),
        1,
    )
    expect(
        "xfail fires",
        py_skips("test_a.py", "import pytest\n@pytest.mark.xfail\ndef test_a():\n    pass\n"),
        1,
    )
    expect(
        "a string mentioning pytest.skip does not fire",
        py_skips("test_a.py", "X = 'pytest.skip(\"y\")'\n"),
        0,
    )
    expect(
        "a sys.platform skipif is admitted",
        py_skips(
            "test_a.py",
            "import pytest, sys\n@pytest.mark.skipif(sys.platform != 'linux', reason='fork')\ndef test_a():\n    pass\n",
        ),
        0,
        1,
    )
    expect(
        "an if-platform pytest.skip is admitted",
        py_skips(
            "test_a.py",
            "import pytest, sys\ndef test_a():\n    if sys.platform == 'win32':\n        pytest.skip('posix')\n",
        ),
        0,
        1,
    )
    expect(
        "a geteuid skipif is not admitted",
        py_skips(
            "test_a.py",
            "import pytest, os\n@pytest.mark.skipif(os.geteuid() == 0, reason='root')\ndef test_a():\n    pass\n",
        ),
        1,
    )
    expect(
        "a which() skipif is not admitted",
        py_skips(
            "test_a.py",
            "import pytest, shutil\n@pytest.mark.skipif(shutil.which('jq') is None, reason='jq')\ndef test_a():\n    pass\n",
        ),
        1,
    )
    expect(
        "ASKED above admits a py skip",
        py_skips(
            "test_a.py", "import pytest\ndef test_a():\n    # %s\n    pytest.skip('x')\n" % ASK
        ),
        0,
        1,
    )
    expect(
        "local-only fires",
        local_only_entries(
            "m.ts", "  {\n    id: 'check:x',\n    ci: { kind: 'local-only', reason: 'r' },\n  },\n"
        ),
        1,
    )
    expect(
        "step kind does not fire",
        local_only_entries("m.ts", "  {\n    id: 'check:x',\n    ci: { kind: 'step' },\n  },\n"),
        0,
    )
    # A local-only entry is judged only when it is a gate: `gate: false` in its own block (id line to kind line) is a command.
    expect(
        "local-only with gate: false in its own block does not fire",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'mobile',\n    gate: false,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
        ),
        0,
    )
    expect(
        "local-only with gate: true still fires",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'check:x',\n    gate: true,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
        ),
        1,
    )
    expect(
        "a neighbouring entry's gate: false does not exempt a gate entry",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'gen:x',\n    gate: false,\n    ci: { kind: 'step' },\n  },\n"
            "  {\n    id: 'check:x',\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
        ),
        1,
    )
    expect(
        "an id-less entry after a gate: false entry is not exempted through it",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'gen:x',\n    gate: false,\n    ci: { kind: 'step' },\n  },\n"
            "  {\n    run: 'x',\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
        ),
        1,
    )
    # Review 20f989a5.1: `gate: false` exempts only an entry outside the check namespaces; a `check:`/`test:` id is a check whatever its gate field says.
    expect(
        "a check: id with gate: false and local-only still fires",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'check:x',\n    gate: false,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
        ),
        1,
    )
    expect(
        "a test: id with gate: false and local-only still fires",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'test:x',\n    gate: false,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
        ),
        1,
    )
    expect(
        "a command id that only contains check after its own prefix stays exempt with gate: false",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'vm:check',\n    gate: false,\n    ci: {\n      kind: 'local-only',\n    },\n  },\n",
        ),
        0,
    )
    expect(
        "a check: id with gate: false, local-only and ASKED is admitted",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'check:x',\n    gate: false,\n    ci: {\n      // ASKED:2026-12-06T19:00Z kept local\n      kind: 'local-only',\n    },\n  },\n",
        ),
        0,
        1,
    )
    expect(
        "a gate: false nested inside the ci block is not the entry's gate field",
        local_only_entries(
            "m.ts",
            "  {\n    id: 'check:x',\n    ci: {\n      gate: false,\n      kind: 'local-only',\n    },\n  },\n",
        ),
        1,
    )

    # Review 0b0b722b, one control per finding.
    expect(
        ".1 a platform check inside the test body does not admit it.skip",
        js_skips(
            "a.test.ts", "it.skip('x', () => { if (process.platform === 'win32') return; });\n"
        ),
        1,
    )
    expect(
        ".1 a skipIf whose platform check sits in the body does not admit",
        js_skips(
            "a.test.ts",
            "it.skipIf(!hasTool)('x', () => { if (process.platform === 'win32') return; });\n",
        ),
        1,
    )
    expect(
        ".1 a platform test.skip(cond, reason) is admitted",
        js_skips("a.spec.ts", "test.skip(process.platform === 'win32', 'posix only');\n"),
        0,
        1,
    )
    expect(
        ".1 an empty test.skip() inside a platform if is admitted",
        js_skips("a.spec.ts", "if (process.platform === 'win32') {\n  test.skip();\n}\n"),
        0,
        1,
    )
    expect(
        ".2 a bitwise | does not admit a tool skip",
        js_skips(
            "a.test.ts", "it.skipIf(process.platform === 'win32' | !hasTool)('x', () => {});\n"
        ),
        1,
    )
    expect(
        ".2 a ^ does not admit a tool skip",
        js_skips(
            "a.test.ts", "it.skipIf(process.platform === 'win32' ^ hasTool)('x', () => {});\n"
        ),
        1,
    )
    expect(
        ".2 a ternary does not admit a tool skip",
        js_skips(
            "a.test.ts",
            "it.skipIf(hasTool ? false : process.platform === 'win32')('x', () => {});\n",
        ),
        1,
    )
    expect(
        ".2 a Go | does not admit",
        go_skips("a_test.go", 'if runtime.GOOS == "windows" | noTool {\n\tt.Skip("x")\n}\n'),
        1,
    )
    expect(
        ".2 a Go init statement does not admit",
        go_skips(
            "a_test.go",
            'if _, err := exec.LookPath("x"); runtime.GOOS == "linux" {\n\tt.Skip("x")\n}\n',
        ),
        1,
    )
    expect(
        ".3 an untokenizable wrapper still reports its -skip",
        go_flags("w.py", 'CMD = ["go", "test", "-skip", "X"]\nbroken = """never closed\n'),
        1,
    )
    expect(
        ".5 an aliased pytest skip fires",
        py_skips("test_a.py", "import pytest as pt\ndef test_a():\n    pt.skip('x')\n"),
        1,
    )
    expect(
        ".5 a bare skip from unittest fires",
        py_skips("test_a.py", "from unittest import skip\n@skip('x')\ndef test_a():\n    pass\n"),
        1,
    )
    expect(
        ".5 a bare importorskip from pytest fires",
        py_skips("test_a.py", "from pytest import importorskip\nm = importorskip('m')\n"),
        1,
    )
    expect(
        ".5 an aliased mark fires",
        py_skips(
            "test_a.py",
            "from pytest import mark as m\n@m.skipif(not HAS_X, reason='x')\ndef test_a():\n    pass\n",
        ),
        1,
    )
    expect(
        ".5 a local function named skip with no import does not fire",
        py_skips("test_a.py", "def skip(x):\n    return x\nskip(1)\n"),
        0,
    )

    routing = [
        ("packages/cli/src/x.test.ts", ["js-skip"]),
        ("packages/cli/src/x.ts", []),
        (".ci/rediacc_ci/tests/test_a.py", ["py-skip"]),
        (".ci/rediacc_ci/private/renet_x.py", ["go-flag"]),
        (".ci/rediacc_ci/quality/skip_constructs.py", []),
        (".github/workflows/ci.yml", ["go-flag"]),
        ("cmd/renet/a_test.go", ["go-skip"]),
        (MANIFEST_REL, ["go-flag", "local-only"]),
        ("agent/d778be9d/x/test_judge.py", []),
    ]
    failures = [c for c in cases if c[1] != c[2]]
    route_fail = [(p, want, classes_for(p)) for p, want in routing if classes_for(p) != want]
    sub_route = classes_for("agent/tools/x_test.go", console=False)
    if sub_route != ["go-skip"]:
        route_fail.append(("(submodule) agent/tools/x_test.go", ["go-skip"], sub_route))  # .4

    keys = keys_for(
        [
            Construct("js-skip", "f", 1, "same", ""),
            Construct("js-skip", "f", 9, "same", ""),
            Construct("js-skip", "f", 5, "same", "asked"),
        ]
    )
    key_ok = keys == ["js-skip|f|same|#1", "js-skip|f|same|#2"]
    split_ok = split_key("js-skip|f.test.ts|it.skipIf(a | b)('x')|#2") == (
        "js-skip",
        "f.test.ts",
        "it.skipIf(a | b)('x')",
    )
    key_ok = key_ok and split_ok
    new, gone = judge(["a", "b"], ["b", "c"])
    judge_ok = new == ["c"] and gone == ["a"]

    for name, want, got in failures:
        print(
            "%s✗ selftest: %s: want (unadmitted, admitted) %s, got %s%s"
            % (RED, name, want, got, NC),
            file=sys.stderr,
        )
    for path, want_classes, got_classes in route_fail:
        print(
            "%s✗ selftest routing: %s: want %s, got %s%s"
            % (RED, path, want_classes, got_classes, NC),
            file=sys.stderr,
        )
    if not key_ok:
        print("%s✗ selftest keys: %s%s" % (RED, keys, NC), file=sys.stderr)
    if not judge_ok:
        print("%s✗ selftest judge: new %s gone %s%s" % (RED, new, gone, NC), file=sys.stderr)
    if failures or route_fail or not key_ok or not judge_ok:
        return 1
    print(
        "✓ selftest: %d detector cases, %d routing cases, keys and judge pass"
        % (len(cases), len(routing))
    )
    return 0


def main(argv: list[str], root: pathlib.Path | None = None) -> int:
    if "--selftest" in argv:
        return selftest()
    if selftest() != 0:
        print(
            "✗ the instrument's own control failed; any verdict below would be meaningless",
            file=sys.stderr,
        )
        return 2
    root = root or paths.repo_root()
    if "--root" in argv:
        root = pathlib.Path(argv[argv.index("--root") + 1]).resolve()
    try:
        constructs, files, summary = scan(root)
        require_floors(files)
        if "--write-baseline" in argv:
            return write_baseline(root, keys_for(constructs), first_seed="--first-seed" in argv)
        return report(root, constructs, summary)
    except CannotRunError as exc:
        print(
            "%s✗ CANNOT RUN, which is a red and not a pass: %s%s" % (RED, exc, NC), file=sys.stderr
        )
        return 1


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse(
        "skip_constructs.py",
        sys.argv[1:],
        switches=("--selftest", "--write-baseline", "--first-seed"),
        valued=("--root",),
    )
    raise SystemExit(main(sys.argv[1:]))
