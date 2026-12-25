"""A gate MODULE that writes the real tree must say so: an exclusive `tree:` claim plus a `writesTree` reason.

THE HOLE THIS CLOSES. `check:ci-pool-writer-safety` (`rediacc_ci.quality.pool_writer_safety`) enforces "a tree writer holds an exclusive `tree:` claim" for GATE TESTS only: bash under `.ci/scripts/test/gates/` and the pytest ports that declare the real-tree xdist group. The gates themselves -- the TS/JS/Python/bash leaves `scripts/ci-runner/gates.lock.json` schedules -- were never
looked at. On 2026-09-24 the first cut of the Biome half of `.ci/scripts/quality/lint-rule-liveness.mjs` planted 7 files in the tree, 2 of them in `private/account`, and appended to the tracked `private/account/src/services/email.service.ts`, restoring it only in a `finally` that a hard kill skips. Its manifest entry never had a mutex and no gate could have noticed; worse, the entry's only
leaf is the Python wrapper `check_lint_rule_liveness.py`, which reaches the `.mjs` through `subprocess.run(["node", ...])`, so a scanner that read only declared leaves would have missed the exact file that did the damage. agent/plans/PLAN-ci-gate-write-taint-scanners.md is the design.

WHAT RUNS. For every lock entry the pool can schedule (`gate: true`, and `gate: false` entries a scheduled one `needs`), the entry's `run` is resolved to (leaf, argv) pairs by the SAME resolver `check:ci-parity` uses (`resolveInvocations`, called through `scripts/lib/tree-write-sites.ts --invocations`). From the leaves:
  - Python closure and sites: `rediacc_ci.quality.gate_tree_writes_py`.
  - TS/JS closure and sites: `scripts/lib/tree-write-sites.ts` (oxc-parser).
  - bash leaves: `pool_writer_safety.scan_text`, imported rather than copied.
  - a bare tool leaf in TOOL_CONFIGS (`astro`): the config module the tool executes joins the TS/JS closure, so a hook in it and every script the hook spawns are read.
  - spawn edges cross the languages in both directions until nothing new is reached, and the flags a spawn passes join the entry's invocations, between JS modules too.

EVERY SITE ENDS AS EXACTLY ONE OF:
  SAFE         TEMP, OUTSIDE or SCRATCH (`.ci/cache/`): silent, counted.
  MODE-GATED   dominated by a flag no registered invocation of the entry passes (`if "--write" in argv:`, an alias one hop away, an early exit, a function whose every call is gated): reported with the flag. It becomes TREE the moment an invocation passes that flag.
  DECLARED     UNRESOLVED with a `tree-write: safe <reason>` pragma on the line or the line above.
  TREE         the entry must hold an exclusive `tree:` claim (`mutex`; `reads` is rejected, as in pool_writer_safety) AND carry `writesTree: '<reason>'`.
  UNRESOLVED   red, unless a pragma declares it.
Pragma rules, all enforced: the reason is at least 20 characters; `safe` on a site resolved TEMP/SCRATCH is STALE and red; `safe` on a resolved TREE site is ignored and reported (a pragma cannot overrule a proven write); `tree-write: mode --flag <reason>` (or `--a|--b` for a write several flags reach) is honoured only while no registered invocation passes any flag it names (bash-scanner hits and guards the resolver does
not recognise). `tree-write: callers <file>|<file> <reason>` declares a site inside a function safe only while the listed repo-relative files are the function's only referrers outside test modules: a referrer the list omits turns the site UNRESOLVED again, and a listed file that no longer references the function is a BAD-PRAGMA.

REGISTRATION IS CHECKED BOTH WAYS on every lock entry: `writesTree` without an exclusive `tree:` claim is red, and an exclusive `tree:` claim without `writesTree` is red. The rule is otherwise one-directional, as pool_writer_safety's is: a `writesTree` entry with no TREE site is listed as `declared, no site found`, never red.

THE MUTEX IS THE WEAK FIX. It serialises the writer only against the other declared `tree:` claimants (the entries in scripts/ci-runner/manifest.ts that still declare one); the hundreds of scanners that read the tree declare nothing and still overlap it, and no claim helps with the residue a hard kill leaves. Writing to a temp copy is the real fix, and every red says so.

CONTROLS FIRST, both directions, on every run before the real verdict (PLAN section 4, C1-C10, plus C11-C12 for bash): a fixture tree is planted in a TemporaryDirectory, copied never symlinked, and driven through the same pipeline via `--root/--lock/--pkg`. REAL then asserts on the live tree: the lint-rule-liveness closure reaches the `.mjs`, at least one TEMP and one MODE-GATED site exist, and `check:ci-pytest`
carries both `tree:repo` and `writesTree`.

ANTI-VACUITY REFUSALS (exit 1, each named): the lock missing or unparseable; zero entries resolved to a scannable leaf; the lint-rule-liveness closure without its `.mjs`; the TS extractor exiting non-zero or printing non-JSON (never "no sites"); total sites under the floor; zero TEMP sites; zero TREE-or-MODE-GATED sites.

`--report` prints every site and exits 0; it is the measurement mode task 2.1 of the plan ran. Without it the gate enforces.

---- gate ----
step: Gates that write the real tree declare it
needs: node
lane: quality-code
selftest: true
why: A gate that writes the shared tree without an exclusive tree: claim runs beside its readers and leaves residue on a hard kill; check:ci-pool-writer-safety only sees gate tests
---- end gate ----
"""

from __future__ import annotations

import ast
import dataclasses
import io
import json
import os
import pathlib
import posixpath
import re
import shutil
import subprocess
import sys
import tempfile
import tokenize

from rediacc_ci import log, paths, record_dirs
from rediacc_ci.quality import pool_writer_safety
from rediacc_ci.quality.gate_tree_writes_py import Analyzer, Site, load_mutators

LOCK_REL = "scripts/ci-runner/gates.lock.json"
HELPER_REL = "scripts/lib/tree-write-sites.ts"
MUTATORS_REL = ".ci/config/tree-write-mutators.json"
TREE_PREFIX = "tree:"
PY_EXT = (".py",)
TS_EXT = (".ts", ".tsx", ".js", ".mjs", ".cjs")
SH_EXT = (".sh",)
MIN_REASON = 20
SAFE_ORIGINS = ("TEMP", "OUTSIDE", "SCRATCH")

# The spawn edges whose absence is a refusal. lint-rule-liveness.mjs is the file that wrote the tree in the incident this gate exists for; generate-search-index.js is the one `build:www` reached only through its astro config (see TOOL_CONFIGS), and rewrote 14 tracked files unseen until 2026-10-14.
REQUIRED_SPAWNS = {
    "check:ci-lint-rule-liveness": ".ci/scripts/quality/lint-rule-liveness.mjs",
    "build:www": "packages/www/scripts/generate-search-index.js",
}

# A bare TOOL leaf that loads and EXECUTES a module of the project is not opaque: that module is a scannable entry, followed as a TS/JS leaf of every entry invoking the tool. Until 2026-10-14 `build:www` (leaf `astro`) was a bare leaf, so `packages/www/astro.config.mjs` and the `execSync` in its `astro:build:start` hook were never read, while that hook deleted and rewrote the 14 tracked
# `packages/www/public/search-index*.json` files on every build. Followed for EVERY subcommand of the tool, not only `build`: `astro check` and `astro sync` load the same file and run its setup hooks, and over-reading a closure can only surface a site, never hide one.
#
# The config is FOUND, not named per entry: the invocation resolver keeps the leaf and its argv but not the workspace it ran in, so every config file of that name at the root or one or two directories down (`packages/www/`) is followed, skipping `node_modules` and dot directories. An entry invoking a listed tool where no config exists is a REFUSAL, since its hooks would go unread.
#
# Not listed, and why: tsc, biome and syncpack read data, not code; vitest and knip execute code (a vitest config, every test file, a `knip.ts`), which is a whole test tree rather than one hook file, and stays a bare leaf, printed every run under --report.
TOOL_CONFIGS: dict[str, tuple[str, ...]] = {
    "astro": (
        "astro.config.mjs",
        "astro.config.ts",
        "astro.config.mts",
        "astro.config.js",
        "astro.config.cjs",
    ),
}

# Floors at roughly 80% of the live counts measured 2026-09-24 after the resolver work of plan task 2.2 (Python 1069 sites, TS/JS 322; the first report-only run saw 1065 and 324). A scanner that stopped reading the tree falls under them long before it reads as clean.
FLOOR_PY = 855
FLOOR_TS = 257

# Every control in `run_controls`, plus the TS helper's selftest. A count under it means controls stopped executing.
SELFTEST_FLOOR = 38

PRAGMA_RE = re.compile(r"(?:#|//)\s*tree-write:\s*(safe|mode|callers)\b\s*(.*)$")
# `tree-write: callers <file>[|<file>] <reason>`: the function holding the site is safe only while the listed repo-relative files are its ONLY referrers (test modules excepted).
CALLERS_RE = re.compile(r"^(\S+(?:\|\S+)*)\s+(.*)$")
# `--a|--b` names every flag that reaches the write; the pragma holds only while no registered invocation passes ANY of them.
MODE_RE = re.compile(r"^(--?[A-Za-z0-9][\w-]*(?:\|--?[A-Za-z0-9][\w-]*)*)\s+(.*)$")
SEVERITY = {
    "TREE": 5,
    "UNRESOLVED": 4,
    "STALE": 4,
    "BAD-PRAGMA": 4,
    "COVERED": 3,
    "MODE-GATED": 2,
    "DECLARED": 1,
    "SAFE": 0,
}
MUTEX_ADVICE = (
    "Prefer writing to a temp copy (tempfile / os.tmpdir() / a mirror), which also survives a hard kill. The fallback is "
    "`mutex: ['tree:repo']` plus `writesTree: '<reason>'` on the entry in scripts/ci-runner/manifest.ts, and it is weak: it "
    "serialises only against the other declared tree: claimants (the entries in scripts/ci-runner/manifest.ts that still declare one)."
)


@dataclasses.dataclass
class Verdict:
    entry: str
    site: Site
    bucket: str
    note: str = ""


@dataclasses.dataclass
class Result:
    refusals: list[str]
    findings: list[str]
    verdicts: list[Verdict]
    closures: dict[str, set[str]]
    declared_unused: list[str]
    counts: dict[str, dict[str, int]]
    entries_scanned: int
    bare: list[str]
    product: set[str]
    pragmas: dict[str, int]
    # `<entry>: <tool> -> <config>` for every TOOL_CONFIGS leaf followed into its config module.
    followed: list[str] = dataclasses.field(default_factory=list)


# --------------------------------------------------------------------------- inputs


def _helper_cmd(repo: pathlib.Path) -> list[str]:
    tsx = repo / "node_modules" / ".bin" / "tsx"
    return [
        str(tsx) if tsx.is_file() else "npx",
        *([] if tsx.is_file() else ["--no-install", "tsx"]),
        str(repo / HELPER_REL),
    ]


def run_helper(
    repo: pathlib.Path, args: list[str], stdin: str | None = None
) -> tuple[object | None, str]:
    """The TS extractor. A non-zero exit or non-JSON output is an ERROR returned as text, never an empty result."""
    try:
        proc = subprocess.run(
            [*_helper_cmd(repo), *args],
            input=stdin,
            capture_output=True,
            text=True,
            cwd=str(repo),
            check=False,
            timeout=600,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        return None, "the TS extractor could not run: %s" % exc
    if proc.returncode != 0:
        return None, "the TS extractor exited %d: %s" % (
            proc.returncode,
            (proc.stderr or proc.stdout).strip()[-600:],
        )
    try:
        return json.loads(proc.stdout), ""
    except ValueError:
        return None, "the TS extractor printed non-JSON: %r" % proc.stdout[:200]


def tool_configs(root: pathlib.Path, tool: str) -> list[str]:
    """Every config module `tool` loads, as repo-relative paths: the TOOL_CONFIGS names at the root and one or two directories down, `node_modules`, dot directories and the record directories (`record_dirs.TOP_LEVEL`: no tool config lives among plans and reviews, and listing them made the path trace cite records) skipped."""
    names = TOOL_CONFIGS.get(tool, ())

    def subdirs(d: pathlib.Path, skip: tuple[str, ...] = ()) -> list[pathlib.Path]:
        # `scandir` knows a plain file from the listing itself (a symlink, or a file system that names no types, is still stat'ed). `Path.is_dir` stats every entry, and the path trace then reads a leftover report beside them as an input.
        try:
            with os.scandir(d) as entries:
                return sorted(
                    d / e.name
                    for e in entries
                    if e.name != "node_modules"
                    and not e.name.startswith(".")
                    and e.name not in skip
                    and e.is_dir()
                )
        except OSError:
            return []

    dirs = [root]
    for first in subdirs(root, record_dirs.TOP_LEVEL):
        dirs.append(first)
        dirs.extend(subdirs(first))
    return [(d / n).relative_to(root).as_posix() for d in dirs for n in names if (d / n).is_file()]


def scheduled(entries: list[dict]) -> list[dict]:
    """`gate: true`, plus the `gate: false` entries a scheduled entry `needs` (transitively)."""
    by_id = {e.get("id"): e for e in entries if isinstance(e, dict)}
    want = {i for i, e in by_id.items() if e.get("gate") is True}
    todo = list(want)
    while todo:
        for n in by_id.get(todo.pop(), {}).get("needs", []) or []:
            if n in by_id and n not in want:
                want.add(n)
                todo.append(n)
    return [e for i, e in by_id.items() if i in want]


def exclusive_tree(entry: dict) -> bool:
    return any(
        isinstance(r, str) and r.startswith(TREE_PREFIX) for r in entry.get("mutex", []) or []
    )


# --------------------------------------------------------------------------- caller allow-lists


def _py_files(root: pathlib.Path) -> list[str]:
    """Every Python file of the judged tree, repo-relative: `git ls-files` when the tree is a checkout (so sibling worktrees under `.claude/worktrees/` never count), else a walk that skips `.git` and `node_modules`. The record directories (record_dirs.TOP_LEVEL) are left out either way: the `.py` files there are effort-tuner proposals no gate runs. An empty answer is an error, never a pass."""
    try:
        proc = subprocess.run(
            ["git", "-C", str(root), "ls-files", "-z", "--", "*.py"],
            capture_output=True,
            text=True,
            check=False,
            timeout=120,
        )
        # Filtered here rather than by a `:(exclude)` pathspec, which the path trace can only read as the whole tracked name set.
        listed = (
            [f for f in proc.stdout.split("\0") if f and not record_dirs.under(f)]
            if proc.returncode == 0
            else []
        )
    except (OSError, subprocess.TimeoutExpired):
        listed = []
    if not listed:
        listed = sorted(
            p.relative_to(root).as_posix()
            for p in root.rglob("*.py")
            if not {".git", "node_modules"} & set(p.relative_to(root).parts)
            and not record_dirs.under(p.relative_to(root).as_posix())
        )
    if not listed:
        raise RuntimeError("no Python file found under %s: the caller scan would be vacuous" % root)
    return listed


def _enclosing_function(tree: ast.AST, line: int) -> str | None:
    best: tuple[int, str] | None = None
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            end = node.end_lineno or node.lineno
            if node.lineno <= line <= end and (best is None or node.lineno > best[0]):
                best = (node.lineno, node.name)
    return best[1] if best else None


def _module_file(root: pathlib.Path, dotted: str, from_rel: str, level: int) -> str | None:
    """The repo-relative `.py` a dotted import names from `from_rel`, resolved as `gate_tree_writes_py.Analyzer.resolve_module` does: `rediacc_ci.*` under `.ci/`, anything else beside the importing file."""
    if level > 0:
        base = posixpath.dirname(from_rel)
        for _ in range(level - 1):
            base = posixpath.dirname(base)
        cand = posixpath.join(base, *dotted.split(".")) if dotted else base
    elif dotted == "rediacc_ci" or dotted.startswith("rediacc_ci."):
        cand = posixpath.join(".ci", *dotted.split("."))
    elif dotted:
        cand = posixpath.join(posixpath.dirname(from_rel), *dotted.split("."))
    else:
        return None
    for c in (cand + ".py", cand + "/__init__.py"):
        if (root / c).is_file():
            return c
    return None


def referrers(root: pathlib.Path, file: str, line: int) -> tuple[list[str], str | None]:
    """The files OTHER than `file` that reference the function holding `file:line`, and that function's name (None when the line is in no function).

    A reference is any `<module>.<fn>` attribute or imported bare `<fn>` name, call or not, so passing the function as a value counts. Test modules (a path part named `tests`) are skipped: they drive the function on temp paths and are judged by check:ci-pool-writer-safety. An import resolves the way the analyzer resolves it (`_module_file`), so a same-named module in another directory is not a referrer.
    """
    try:
        tree = ast.parse((root / file).read_text(encoding="utf-8"))
    except (OSError, SyntaxError):
        return [], None
    fn = _enclosing_function(tree, line)
    if fn is None:
        return [], None
    out: list[str] = []
    for rel in _py_files(root):
        if rel == file or "tests" in pathlib.PurePosixPath(rel).parts:
            continue
        try:
            other = ast.parse((root / rel).read_text(encoding="utf-8"))
        except (OSError, SyntaxError, UnicodeDecodeError):
            # A file this gate cannot read may still call the function: when its text names it, it counts as a referrer, so an unlisted one makes the site UNRESOLVED instead of vanishing. A file that cannot be read AT ALL (a dangling link, a permission error) cannot be judged either way, so it counts as one too (per-commit review 47fc6711.1 and .3).
            try:
                text = (root / rel).read_text(encoding="utf-8", errors="replace")
            except OSError:
                out.append(rel)
                continue
            if re.search(r"\b%s\b" % re.escape(fn), text):
                out.append(rel)
            continue
        mods: set[str] = set()
        dotted: set[str] = set()
        names: set[str] = set()
        for node in ast.walk(other):
            if isinstance(node, ast.ImportFrom):
                base = node.module or ""
                for a in node.names:
                    sub = (base + "." if base else "") + a.name
                    if a.name == "*":
                        if _module_file(root, base, rel, node.level) == file:
                            names.add(fn)
                    elif _module_file(root, sub, rel, node.level) == file:
                        mods.add(a.asname or a.name)
                    elif a.name == fn and _module_file(root, base, rel, node.level) == file:
                        names.add(a.asname or a.name)
            elif isinstance(node, ast.Import):
                for a in node.names:
                    if _module_file(root, a.name, rel, 0) != file:
                        continue
                    if a.asname or "." not in a.name:
                        mods.add(a.asname or a.name)
                    else:
                        dotted.add(a.name)
        for node in ast.walk(other):
            if (
                isinstance(node, ast.Attribute)
                and node.attr == fn
                and (
                    (isinstance(node.value, ast.Name) and node.value.id in mods)
                    or ast.unparse(node.value) in dotted
                )
            ) or (isinstance(node, ast.Name) and node.id in names):
                out.append(rel)
                break
    return sorted(out), fn


# --------------------------------------------------------------------------- pragmas


class Pragmas:
    """`tree-write:` pragmas on a site's line or the line above, read once per file.

    ONLY A REAL COMMENT COUNTS. A pragma spelled inside a string literal -- this gate's own control fixtures carry several -- is text, not a declaration: in Python the comments come from `tokenize`, elsewhere the marker must open the line or follow code with balanced quotes.
    """

    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        self._lines: dict[str, list[str]] = {}

    def _comments(self, file: str) -> list[str]:
        lines = self._lines.get(file)
        if lines is not None:
            return lines
        try:
            text = (self.root / file).read_text(encoding="utf-8", errors="replace")
        except OSError:
            text = ""
        raw = text.split("\n")
        lines = [""] * len(raw)
        if file.endswith(".py"):
            try:
                for tok in tokenize.generate_tokens(io.StringIO(text).readline):
                    if tok.type == tokenize.COMMENT:
                        lines[tok.start[0] - 1] = tok.string
            except (tokenize.TokenError, SyntaxError):
                pass
        else:
            for i, ln in enumerate(raw):
                m = re.search(r"(?:#|//)\s*tree-write:", ln)
                if (
                    m
                    and ln[: m.start()].count("'") % 2 == 0
                    and ln[: m.start()].count('"') % 2 == 0
                    and ln[: m.start()].count("`") % 2 == 0
                ):
                    lines[i] = ln[m.start() :]
        self._lines[file] = lines
        return lines

    def at(self, file: str, line: int) -> tuple[str, str, str] | None:
        lines = self._comments(file)
        for n in (line, line - 1):
            if 0 < n <= len(lines):
                m = PRAGMA_RE.search(lines[n - 1])
                if m:
                    kind, rest = m.group(1), m.group(2).strip()
                    if kind == "mode":
                        mm = MODE_RE.match(rest)
                        return (
                            ("mode", mm.group(1), mm.group(2).strip()) if mm else ("mode", "", rest)
                        )
                    if kind == "callers":
                        cm = CALLERS_RE.match(rest)
                        return (
                            ("callers", cm.group(1), cm.group(2).strip())
                            if cm
                            else ("callers", "", rest)
                        )
                    return ("safe", "", rest)
        return None

    def count(self, file: str) -> int:
        return sum(1 for ln in self._comments(file) if PRAGMA_RE.search(ln))


def _holds(literal: str, argv: set[str]) -> bool:
    """A guard literal under one invocation: `--x` holds when passed, `!--x` when absent."""
    return literal[1:] not in argv if literal.startswith("!") else literal in argv


def gating(guard: list[list[str]], invocations: list[set[str]]) -> list[list[str]]:
    """The clauses that keep a site from running under EVERY registered invocation; empty when some invocation reaches it."""
    per = [
        [c for c in guard if not any(_holds(f, argv) for f in c)] for argv in invocations or [set()]
    ]
    return per[0] if all(per) else []


def classify(
    site: Site,
    invocations: list[set[str]],
    pragma: tuple[str, str, str] | None,
    *,
    needed: bool = False,
    referrers_found: list[str] | None = None,
) -> tuple[str, str]:
    """One site under one entry's registered invocations, to exactly one bucket, with a note.

    `needed` says the same line is NOT safe in some other calling context or entry: a `safe` pragma it carries is then doing work there and is not stale here. `referrers_found` is the referrer list a `callers` pragma is checked against (see `referrers`).
    """
    gated = gating(site.guard, invocations)
    passed = set().union(*invocations) if invocations else set()
    if pragma is not None and len(pragma[2]) < MIN_REASON:
        return "BAD-PRAGMA", "pragma reason %r is shorter than %d characters" % (
            pragma[2],
            MIN_REASON,
        )
    if site.origin in SAFE_ORIGINS:
        if pragma is not None and pragma[0] in ("safe", "callers") and not needed:
            return "STALE", "a `%s` pragma on a site the scanner resolves as %s" % (
                pragma[0],
                site.origin,
            )
        return "SAFE", site.origin
    if gated:
        return "MODE-GATED", "only under %s" % " / ".join("|".join(c) for c in gated)
    if pragma is not None and pragma[0] == "mode":
        flags = [f for f in pragma[1].split("|") if f]
        if flags and not passed.intersection(flags):
            return "MODE-GATED", "only under %s (pragma)" % pragma[1]
        return (
            site.origin if site.origin == "TREE" else "UNRESOLVED",
            "mode pragma names %r, which a registered invocation passes" % pragma[1],
        )
    if site.origin == "TREE":
        return (
            "TREE",
            "a `safe` pragma cannot overrule a proven tree write" if pragma is not None else "",
        )
    if pragma is not None and pragma[0] == "callers":
        listed = [f for f in pragma[1].split("|") if f]
        found = referrers_found or []
        unlisted = [f for f in found if f not in listed]
        if not listed:
            return "BAD-PRAGMA", "a `callers` pragma must name at least one file before its reason"
        if unlisted:
            return (
                "UNRESOLVED",
                "referenced by %s, which the `callers` pragma does not list" % ", ".join(unlisted),
            )
        gone = [f for f in listed if f not in found]
        if gone:
            return (
                "BAD-PRAGMA",
                "the `callers` pragma lists %s, which no longer references this function: drop it"
                % ", ".join(gone),
            )
        return "DECLARED", pragma[2]
    if pragma is not None and pragma[0] == "safe":
        return "DECLARED", pragma[2]
    return "UNRESOLVED", ""


# --------------------------------------------------------------------------- the pipeline


BASH_VAR_ASSIGN_RE = re.compile(
    r"^[ \t]*(?:local|declare|readonly|export|typeset)?[ \t]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$"
)
# A value rooted at another variable and continuing into `.ci/cache`, nothing else: `"$REPO_ROOT/.ci/cache/bin"`.
BASH_SCRATCH_VAL_RE = re.compile(
    r'^"?\$\{?[A-Za-z_][A-Za-z0-9_]*\}?/\.ci/cache(?:/[^"\s$`;|&<>]*)?"?[ \t]*$'
)
BASH_VAR_REF_RE = re.compile(r"\$\{?([A-Za-z_][A-Za-z0-9_]*)")


def bash_scratch_vars(lines: list[str]) -> set[str]:
    """Variables whose EVERY assignment in the file is `<root var>/.ci/cache[/...]` with no `..`.

    The bash scanner (pool_writer_safety) seeds taint from the repo root and never asks where under it a write lands, so `BIN_DIR="$REPO_ROOT/.ci/cache/bin"; mkdir -p "$BIN_DIR"` reads as a TREE write. The Python and TS halves already file `.ci/cache/` as SCRATCH; this is the same rule for bash, kept conservative: one reassignment elsewhere in the file to anything else disqualifies the variable.
    """
    seen: dict[str, bool] = {}
    for line in lines:
        m = BASH_VAR_ASSIGN_RE.match(line)
        if not m:
            continue
        name, val = m.group(1), m.group(2)
        ok = bool(BASH_SCRATCH_VAL_RE.match(val)) and ".." not in val
        seen[name] = seen.get(name, True) and ok
    return {n for n, ok in seen.items() if ok}


def bash_hit_is_scratch(body: str, scratch: set[str]) -> bool:
    """A bash hit is SCRATCH when every variable it references is a scratch variable, and it references at least one.

    Deliberately all-or-nothing: `cp "$BIN_DIR/x" "$OUT"` stays TREE when OUT is not scratch, and so does a line naming a variable this file never assigns, because its origin is unknown.
    """
    if ".." in body:
        return False
    refs = set(BASH_VAR_REF_RE.findall(body))
    return bool(refs) and refs <= scratch


def _bash_sites(root: pathlib.Path, rel: str) -> list[Site]:
    try:
        text = (root / rel).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    out: list[Site] = []
    lines = text.split("\n")
    scratch = bash_scratch_vars(lines)
    for hit in pool_writer_safety.scan_text(text, rel):
        m = re.match(r"^(.*?):(\d+): (.*)$", hit)
        if m:
            line = int(m.group(2))
            flag = bash_mode_flag(lines, line)
            origin = "SCRATCH" if bash_hit_is_scratch(m.group(3), scratch) else "TREE"
            out.append(Site(rel, line, "bash", m.group(3)[:100], origin, [[flag]] if flag else []))
    return out


BASH_TEST_RE = re.compile(
    r"^\s*(?:if|elif)\s+\[\[\s*\"?\$\{?(\w+)[^\"\s]*\"?\s*==\s*\"?([\w.-]+)\"?\s*\]\]"
)
BASH_ASSIGN_RE = re.compile(r"^\s*(\w+)=\"?([\w.-]+)\"?\s*$")


def _indent(line: str) -> int:
    return len(line) - len(line.lstrip())


def _enclosing_test(lines: list[str], line: int) -> tuple[str, str] | None:
    """The nearest `if/elif [[ "$VAR" == "value" ]]` whose body holds 1-based `line`, by indentation."""
    here = _indent(lines[line - 1]) if 0 < line <= len(lines) else 0
    for i in range(line - 2, -1, -1):
        text = lines[i]
        if not text.strip() or text.lstrip().startswith("#") or _indent(text) >= here:
            continue
        m = BASH_TEST_RE.match(text)
        if m:
            return m.group(1), m.group(2)
        if text.lstrip().startswith(
            ("if ", "elif ", "else", "case ", "for ", "while ", "function ")
        ) or re.match(r"^\s*\w+\s*\(\)", text):
            here = _indent(text)
    return None


def bash_mode_flag(lines: list[str], line: int) -> str | None:
    """The flag a bash write is gated by: `if [[ "$MODE" == "write" ]]` where `MODE="write"` is set only under `ARG_WRITE == "true"` (the `parse_args` shape), or directly `ARG_WRITE == "true"`. Mirrors the Python/TS guard recognition so a bash writer needs no pragma for the same shape."""
    test = _enclosing_test(lines, line)
    if test is None:
        return None
    var, value = test
    arg = re.match(r"^ARG_(\w+)$", var)
    if arg and value == "true":
        return "--" + arg.group(1).lower().replace("_", "-")
    for n, text in enumerate(lines, start=1):
        m = BASH_ASSIGN_RE.match(text)
        if m and m.group(1) == var and m.group(2) == value:
            inner = _enclosing_test(lines, n)
            if inner is not None:
                arg = re.match(r"^ARG_(\w+)$", inner[0])
                if arg and inner[1] == "true":
                    return "--" + arg.group(1).lower().replace("_", "-")
    return None


def analyze(
    root: pathlib.Path,
    lock_path: pathlib.Path,
    pkg_path: pathlib.Path | None,
    repo: pathlib.Path,
    required: dict[str, str],
) -> Result:
    """The whole pipeline over one tree. `repo` is where the TS helper lives; `root` is the tree being judged."""
    res = Result([], [], [], {}, [], {}, 0, [], set(), {})
    try:
        lock = json.loads(lock_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        res.refusals.append("the gate lock at %s is missing or unparseable (%s)" % (lock_path, exc))
        return res
    if not isinstance(lock, list):
        res.refusals.append("the gate lock at %s is not a JSON list" % lock_path)
        return res
    args = ["--invocations", "--lock", str(lock_path), "--root", str(root)]
    if pkg_path is not None:
        args += ["--pkg", str(pkg_path)]
    inv, err = run_helper(repo, args)
    if not isinstance(inv, dict):
        res.refusals.append(err or "the TS extractor returned no invocations")
        return res
    entries = scheduled(lock)
    py = Analyzer(root, load_mutators(root, repo))
    plan: dict[str, dict[str, set[str]]] = {}
    argvs: dict[str, list[set[str]]] = {}
    configs_of: dict[str, list[str]] = {}
    for e in entries:
        eid = e["id"]
        files: dict[str, set[str]] = {"py": set(), "ts": set(), "sh": set()}
        argvs[eid] = []
        for leaf in inv.get(eid, []):
            name = leaf.get("leaf", "")
            argvs[eid].append({a for a in leaf.get("argv", []) if isinstance(a, str)})
            if name in TOOL_CONFIGS and not (root / name).is_file():
                if name not in configs_of:
                    configs_of[name] = tool_configs(root, name)
                if not configs_of[name]:
                    res.refusals.append(
                        "%s runs `%s`, which executes its config module, and no %s was found "
                        "at the root or two directories down: the tool's hooks would go unread"
                        % (eid, name, " / ".join(TOOL_CONFIGS[name]))
                    )
                    continue
                files["ts"].update(configs_of[name])
                res.followed.extend("%s: %s -> %s" % (eid, name, f) for f in configs_of[name])
                continue
            if not (root / name).is_file():
                res.bare.append("%s: %s" % (eid, name))
                continue
            if name.endswith(PY_EXT):
                files["py"].add(name)
            elif name.endswith(TS_EXT):
                files["ts"].add(name)
            elif name.endswith(SH_EXT):
                files["sh"].add(name)
            else:
                res.bare.append("%s: %s" % (eid, name))
        if any(files.values()):
            plan[eid] = files
    res.entries_scanned = len(plan)
    if not plan:
        res.refusals.append("zero lock entries resolved to a scannable leaf")
        return res
    site_sets: dict[str, dict[tuple[str, int, str, str, str, str], tuple[Site, str]]] = {
        eid: {} for eid in plan
    }
    done_py: dict[str, set[str]] = {eid: set() for eid in plan}
    done_ts: dict[str, set[str]] = {eid: set() for eid in plan}
    for _round in range(6):
        changed = False
        for eid, files in plan.items():
            if files["py"] and files["py"] != done_py[eid]:
                done_py[eid] = set(files["py"])
                g = py.analyze_group(sorted(files["py"]))
                res.closures.setdefault(eid, set()).update(g.modules)
                for err_line in g.errors:
                    res.findings.append("%s: cannot parse %s" % (eid, err_line))
                for s in g.sites:
                    site_sets[eid][_key(s)] = (s, "py")
                for f, flags in g.spawns:
                    for argv in argvs[eid]:
                        argv.update(flags)
                    kind = (
                        "ts"
                        if f.endswith(TS_EXT)
                        else "sh"
                        if f.endswith(SH_EXT)
                        else "py"
                        if f.endswith(PY_EXT)
                        else ""
                    )
                    if kind and f not in files[kind]:
                        files[kind].add(f)
                        changed = True
        groups = {
            eid: sorted(files["ts"])
            for eid, files in plan.items()
            if files["ts"] and files["ts"] != done_ts[eid]
        }
        if groups:
            out, err = run_helper(
                repo, ["--batch"], json.dumps({"root": str(root), "groups": groups})
            )
            if not isinstance(out, dict):
                res.refusals.append(err or "the TS extractor returned no groups")
                return res
            for eid, g in out.items():
                done_ts[eid] = set(groups[eid])
                res.closures.setdefault(eid, set()).update(g.get("modules", []))
                res.product.update(g.get("product", []))
                for err_line in g.get("errors", []):
                    res.findings.append("%s: cannot parse %s" % (eid, err_line))
                for s in g.get("sites", []):
                    site = Site(
                        s["file"],
                        s["line"],
                        s["sink"],
                        s["target"],
                        s["origin"],
                        s.get("guard", []),
                    )
                    site_sets[eid][_key(site)] = (site, "ts")
                for sp in g.get("spawns", []):
                    f = sp["file"]
                    for argv in argvs[eid]:
                        argv.update(sp.get("argv", []))
                    kind = "sh" if f.endswith(SH_EXT) else "py" if f.endswith(PY_EXT) else ""
                    if kind and f not in plan[eid][kind]:
                        plan[eid][kind].add(f)
                        changed = True
        if not changed and not groups:
            break
    for eid, files in plan.items():
        res.closures.setdefault(eid, set()).update(files["sh"])
        for rel in files["sh"]:
            for s in _bash_sites(root, rel):
                site_sets[eid][_key(s)] = (s, "sh")
    _judge(root, lock, plan, site_sets, argvs, required, res)
    return res


def _key(s: Site) -> tuple[str, int, str, str, str, str]:
    return (s.file, s.line, s.sink, s.target, s.origin, json.dumps(s.guard))


def _judge(
    root: pathlib.Path,
    lock: list,
    plan: dict,
    site_sets: dict,
    argvs: dict,
    required: dict[str, str],
    res: Result,
) -> None:
    pragmas = Pragmas(root)
    by_id = {e.get("id"): e for e in lock if isinstance(e, dict)}
    worst: dict[tuple[str, int, str, str], tuple[str, str]] = {}
    # A pragma is stale only where its line is safe EVERYWHERE: in every calling context, under every entry that reaches it.
    unsafe_lines = {
        (site.file, site.line)
        for eid in plan
        for site, _lang in site_sets[eid].values()
        if site.origin not in SAFE_ORIGINS
    }
    for eid in sorted(plan):
        entry = by_id.get(eid, {})
        tree_sites: list[Verdict] = []
        # One site may arrive in several CALLING CONTEXTS (gate_tree_writes_py.Analyzer.sites_of); the worst context is the site's verdict.
        best: dict[tuple[str, int, str, str], tuple[Site, str, str, str]] = {}
        for _k, (site, lang) in sorted(site_sets[eid].items()):
            pragma = pragmas.at(site.file, site.line)
            found: list[str] | None = None
            if pragma is not None and pragma[0] == "callers":
                found = referrers(root, site.file, site.line)[0]
            bucket, note = classify(
                site,
                argvs[eid],
                pragma,
                needed=(site.file, site.line) in unsafe_lines,
                referrers_found=found,
            )
            base = (site.file, site.line, site.sink, site.target)
            prev_b = best.get(base)
            if prev_b is None or SEVERITY[bucket] > SEVERITY[prev_b[2]]:
                best[base] = (site, lang, bucket, note)
        declared = exclusive_tree(entry) and bool(entry.get("writesTree"))
        for key, (site, lang, bucket0, note) in sorted(best.items()):
            # An entry that already holds an exclusive tree: claim and says what it writes is serialised whatever the site resolves to, so an unresolved write inside it cannot overlap a reader: COVERED, reported, not red.
            bucket = "COVERED" if bucket0 == "UNRESOLVED" and declared else bucket0
            v = Verdict(eid, site, bucket, note)
            res.verdicts.append(v)
            prev = worst.get(key)
            if prev is None or SEVERITY[bucket] > SEVERITY[prev[1]]:
                worst[key] = (lang, bucket)
            if bucket == "TREE":
                tree_sites.append(v)
            elif bucket in ("UNRESOLVED", "STALE", "BAD-PRAGMA"):
                res.findings.append(
                    "%s: %s:%d: %s %s -> %s%s. %s"
                    % (
                        eid,
                        site.file,
                        site.line,
                        site.sink,
                        site.target,
                        bucket,
                        " (%s)" % note if note else "",
                        "Resolve it to a temp path, or declare it on the line or the line above with `# tree-write: safe <reason>` (`//` in TS/JS), or with `# tree-write: callers <file>|<file> <reason>` when only named files may reach it (add a file to that list only after reading its write)."
                        if bucket == "UNRESOLVED"
                        else "Fix the pragma.",
                    )
                )
        if tree_sites and not (exclusive_tree(entry) and entry.get("writesTree")):
            lines = "\n".join(
                "    %s:%d: %s %s%s"
                % (
                    v.site.file,
                    v.site.line,
                    v.site.sink,
                    v.site.target,
                    " (%s)" % v.note if v.note else "",
                )
                for v in tree_sites
            )
            res.findings.append(
                "%s writes the real tree but does not declare an exclusive tree: claim plus writesTree:\n%s\n  %s"
                % (eid, lines, MUTEX_ADVICE)
            )
        if entry.get("writesTree") and not tree_sites:
            res.declared_unused.append(eid)
    for e in lock:
        if not isinstance(e, dict):
            continue
        if e.get("writesTree") and not exclusive_tree(e):
            res.findings.append(
                "%s declares writesTree but holds no exclusive tree: claim (`mutex`, not `reads`)"
                % e.get("id")
            )
        if exclusive_tree(e) and not e.get("writesTree"):
            res.findings.append(
                "%s holds an exclusive tree: claim but no writesTree reason naming what it writes"
                % e.get("id")
            )
    for eid, want in required.items():
        if eid in plan and want not in res.closures.get(eid, set()):
            res.refusals.append(
                "the closure of %s does not contain %s: the spawn edge that reaches it broke"
                % (eid, want)
            )
    for lang, bucket in worst.values():
        res.counts.setdefault(lang, {}).setdefault(bucket, 0)
        res.counts[lang][bucket] += 1
    for f in {k[0] for k in worst}:
        n = pragmas.count(f)
        if n:
            res.pragmas[f] = n


def vacuity(res: Result, floor_py: int, floor_ts: int) -> list[str]:
    out: list[str] = []
    py_total = sum(res.counts.get("py", {}).values())
    ts_total = sum(res.counts.get("ts", {}).values())
    if py_total < floor_py:
        out.append(
            "only %d Python site(s) seen, under the floor of %d: the scanner stopped reading the tree"
            % (py_total, floor_py)
        )
    if ts_total < floor_ts:
        out.append(
            "only %d TS/JS site(s) seen, under the floor of %d: the scanner stopped reading the tree"
            % (ts_total, floor_ts)
        )
    safe = sum(c.get("SAFE", 0) for c in res.counts.values())
    if safe == 0:
        out.append("zero TEMP sites: the TEMP seeds died")
    live = sum(c.get("TREE", 0) + c.get("MODE-GATED", 0) for c in res.counts.values())
    if live == 0:
        out.append(
            "zero TREE-or-MODE-GATED sites: the TREE seeds died (the live tree has confirmed mode-gated writers)"
        )
    return out


# --------------------------------------------------------------------------- controls

FIXTURE: dict[str, str] = {
    "c1/a/b/gate.mjs": "import fs from 'node:fs';\nimport path from 'node:path';\nconst HERE = import.meta.dirname;\nconst ROOT = path.resolve(HERE, '../../..');\nfor (const fx of [{ file: 'x.ts' }]) fs.appendFileSync(path.join(ROOT, fx.file), 'code');\nfs.writeFileSync(path.join(ROOT, 'private/account/src/__x.ts'), '');\n",
    "c1m/gate.mjs": "import fs from 'node:fs';\nimport os from 'node:os';\nimport path from 'node:path';\nconst ROOT = path.resolve(import.meta.dirname, '..');\nconst mirrorRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'biome-plugin-liveness-'));\nfor (const fx of [{ file: 'x.ts' }]) fs.writeFileSync(path.join(mirrorRoot, fx.file, ROOT), '');\n",
    "c2/gate.py": 'import pathlib\n\nfrom rediacc_ci import paths\n\nprobe = pathlib.Path(paths.repo_root()) / "enum_probe.py"\nprobe.write_text("x")\n',
    "c2s/gate.py": 'import pathlib\nimport tempfile\n\nfrom rediacc_ci.quality import seams\n\nwith tempfile.TemporaryDirectory(dir=seams.system_temp_base()) as tmp:\n    root = pathlib.Path(tmp)\n    (root / "x").write_text("x")\n',
    "c2u/gate.py": 'import pathlib\nimport tempfile\n\nfrom elsewhere import seams\n\nwith tempfile.TemporaryDirectory(dir=seams.somewhere_else()) as tmp:\n    root = pathlib.Path(tmp)\n    (root / "x").write_text("x")\n',
    "c2v/gate.py": 'import pathlib\nimport tempfile\n\nfrom elsewhere import seams\n\nwith tempfile.TemporaryDirectory(dir=seams.system_temp_base()) as tmp:\n    root = pathlib.Path(tmp)\n    (root / "x").write_text("x")\n',
    "c2m/gate.py": 'import pathlib\nimport tempfile\n\nwith tempfile.TemporaryDirectory() as tmp:\n    root = pathlib.Path(tmp)\n    (root / ".github").mkdir(parents=True)\n',
    "c3/gate.py": 'import shutil\n\nfrom rediacc_ci import paths\n\n\ndef stage(root):\n    shutil.copyfile("a", root / "x")\n\n\nstage(paths.repo_root())\n',
    "c3m/gate.py": 'import shutil\nimport tempfile\n\n\ndef stage(root):\n    shutil.copyfile("a", root / "x")\n\n\nstage(tempfile.mkdtemp())\n',
    "c4/entry.py": 'import pathlib\nimport subprocess\n\nDRIVER = "d.mjs"\nsubprocess.run(["node", str(pathlib.Path(__file__).parent / DRIVER)], check=True)\n',
    "c4/d.mjs": "import fs from 'node:fs';\nimport path from 'node:path';\nconst ROOT = path.resolve(import.meta.dirname, '..');\nfs.writeFileSync(path.join(ROOT, 'f'), '');\n",
    "c4m/entry.py": 'import pathlib\nimport subprocess\n\nDRIVER = "missing.mjs"\nsubprocess.run(["node", str(pathlib.Path(__file__).parent / DRIVER)], check=True)\n',
    "c5/gate.py": 'import sys\n\nfrom rediacc_ci import paths\n\nargv = sys.argv[1:]\nroot = paths.repo_root()\nif "--reseed" in argv:\n    (root / "BASE").write_text("x")\n',
    "c7/g.ts": "import type { T } from './lib';\nexport const x: T | null = null;\n",
    "c7/lib.ts": "import fs from 'node:fs';\nexport type T = number;\nexport function save(): void {\n  fs.writeFileSync('packages/www/src/data/m.json', '');\n}\n",
    "c7m/g.ts": "import { save } from '../c7/lib.js';\nsave();\n",
    "c8/gate.py": 'import pathlib\nimport sys\n\n\ndef put(p):\n    p.write_text("x")  # tree-write: safe the caller hands a fixture path it built itself\n\n\nput(pathlib.Path(sys.argv[1]))\n',
    "c8b/gate.py": 'import pathlib\nimport tempfile\n\nroot = pathlib.Path(tempfile.mkdtemp())\n# tree-write: safe this pragma is stale because the target is a temp dir\n(root / "x").write_text("x")\n',
    "c8c/gate.py": 'from rediacc_ci import paths\n\n# tree-write: safe a pragma cannot overrule a write the scanner proved\n(paths.repo_root() / "x").write_text("x")\n',
    # callers pragma: cw lists its only referrer (green); cwm has a second, unlisted referrer (red); cws lists a file that never references put (red).
    "cw/lib.py": 'def put(p):\n    # tree-write: callers cw/ok.py only the listed writer may call put\n    p.write_text("x")\n',
    "cw/ok.py": "import sys\nimport pathlib\n\nimport lib\n\nlib.put(pathlib.Path(sys.argv[1]))\n",
    "cwm/lib.py": 'def put(p):\n    # tree-write: callers cwm/ok.py only the listed writer may call put\n    p.write_text("x")\n',
    "cwm/ok.py": "import sys\nimport pathlib\n\nimport lib\n\nlib.put(pathlib.Path(sys.argv[1]))\n",
    "cwm/bad.py": "import sys\nimport pathlib\n\nimport lib\n\nlib.put(pathlib.Path(sys.argv[1]))\n",
    "cws/lib.py": 'def put(p):\n    # tree-write: callers cws/ok.py|cws/gone.py only the listed writer may call put\n    p.write_text("x")\n',
    "cws/ok.py": "import sys\nimport pathlib\n\nimport lib\n\nlib.put(pathlib.Path(sys.argv[1]))\n",
    "c9/gate.py": 'import subprocess\n\nsubprocess.run(["git", "add", "-A"], check=True)\n',
    "c9m/gate.py": 'import subprocess\nimport tempfile\n\ntmp = tempfile.mkdtemp()\nsubprocess.run(["git", "add", "-A"], cwd=tmp, check=True)\n',
    "c9t/g.ts": "import { execSync } from 'node:child_process';\nimport path from 'node:path';\nconst ROOT = path.resolve(import.meta.dirname, '..');\nexecSync('sed -i s/a/b/ ' + path.join(ROOT, 'f'));\n",
    "c10/gate.py": 'from rediacc_ci import paths\n\n(paths.repo_root() / ".ci" / "cache" / "x").mkdir()\n',
    "c11/gate.sh": '#!/bin/bash\nREPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"\nMANIFEST="$REPO_ROOT/MANIFEST"\nMODE="verify"\nif [[ "${ARG_WRITE:-}" == "true" ]]; then\n    MODE="write"\nfi\nif [[ "$MODE" == "write" ]]; then\n    {\n        echo x\n    } >"$MANIFEST"\nfi\nprintf y >"$REPO_ROOT/always"\n',
    "c10m/gate.py": 'from rediacc_ci import paths\n\n(paths.repo_root() / "packages" / "www" / "dist").mkdir()\n',
    "c12/gate.sh": '#!/bin/bash\nREPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"\nBIN_DIR="$REPO_ROOT/.ci/cache/bin"\nmkdir -p "$BIN_DIR"\nchmod +x "$BIN_DIR/tool"\n',
    "c12m/gate.sh": '#!/bin/bash\nREPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"\nBIN_DIR="$REPO_ROOT/.ci/cache/bin"\nOUT="$REPO_ROOT/dist"\nESC="$REPO_ROOT/.ci/cache/../../dist"\nmkdir -p "$OUT"\ncp "$BIN_DIR/tool" "$OUT/tool"\nmkdir -p "$ESC"\n',
    # The build:www shape: a bare `astro` leaf whose config carries an inline hook spawning a generator. Line 4 of gen.js is gated by a flag the hook does not pass; line 5 writes the tree unconditionally.
    "c13/site/astro.config.mjs": "import { execFileSync } from 'node:child_process';\nexport default {\n  integrations: [{ name: 'gen', hooks: { 'astro:build:done': () => { execFileSync('node', ['scripts/gen.js', '--out', 'x']); } } }],\n};\n",
    "c13/site/scripts/gen.js": "import fs from 'node:fs';\nimport path from 'node:path';\nconst ROOT = path.resolve(import.meta.dirname, '..');\nif (process.argv.includes('--write-public')) fs.writeFileSync(path.join(ROOT, 'public', 'gated.json'), '');\nfs.writeFileSync(path.join(ROOT, 'public', 'always.json'), '');\n",
    # A flag one JS module passes to another it spawns: the child's write gated on it is reached through c14 and gated through c14m.
    "c14/a.mjs": "import { execFileSync } from 'node:child_process';\nexecFileSync('node', ['c14/b.mjs', '--write']);\n",
    "c14/b.mjs": "import fs from 'node:fs';\nif (process.argv.includes('--write')) fs.writeFileSync('b.json', '');\n",
    "c14m/a.mjs": "import { execFileSync } from 'node:child_process';\nexecFileSync('node', ['c14/b.mjs']);\n",
    # A module-level dispatch table of lambdas and bare references (the local_common `_BOOL_VERBS` shape): importing the module for another name does not make the table's writers live (c15); referencing the table does (c15m).
    "c15/lib.py": 'import pathlib\n\n\ndef write(rest):\n    pathlib.Path("tracked.txt").write_text("x")\n\n\ndef stamp():\n    pathlib.Path("stamp.txt").write_text("x")\n\n\ndef harmless():\n    return 1\n\n\nVERBS = {"write": write, "stamp": lambda _rest: stamp()}\n',
    "c15/gate.py": "import lib\n\nlib.harmless()\n",
    "c15m/lib.py": 'import pathlib\n\n\ndef write(rest):\n    pathlib.Path("tracked.txt").write_text("x")\n\n\ndef stamp():\n    pathlib.Path("stamp.txt").write_text("x")\n\n\ndef harmless():\n    return 1\n\n\nVERBS = {"write": write, "stamp": lambda _rest: stamp()}\n',
    "c15m/gate.py": "import sys\n\nimport lib\n\nlib.VERBS[sys.argv[1]]([])\n",
    # A parameter fed two different relative literals stays REL (neutral in a join), so a write under an unresolved dir is UNRESOLVED rather than a proven TREE write; the same literals as the whole target are still TREE.
    "c16/gate.py": 'import pathlib\nimport sys\n\n\ndef put(d, rel):\n    (pathlib.Path(d) / rel).write_text("x")\n\n\ndef wrap(d, name):\n    put(d, name + ".json")\n\n\ndef case(d):\n    wrap(d, "de")\n    wrap(d, "en")\n\n\ndef bare(rel):\n    pathlib.Path(rel).write_text("x")\n\n\nHANDLERS = {"case": case}\nHANDLERS[sys.argv[1]](sys.argv[2])\nbare("a")\nbare("b")\n',
    # The two literals of c16 plus a third call whose argument is unresolved, under a temp dir (review fc744064.1 and .2): a temp dir wins the join whichever origin the relative part has, so the unresolved argument cannot turn the write into a finding or hide one.
    "c17/gate.py": 'import pathlib\nimport sys\nimport tempfile\n\n\ndef put(d, rel):\n    (pathlib.Path(d) / rel).write_text("x")\n\n\ndef wrap(d, name):\n    put(d, name + ".json")\n\n\ndef case(d):\n    wrap(d, "de")\n    wrap(d, "en")\n    put(d, sys.argv[2])\n\n\ncase(tempfile.mkdtemp())\n',
}

CONTROL_LOCK: list[dict] = [
    {"id": "c1", "run": "node c1/a/b/gate.mjs", "gate": True},
    {"id": "c1m", "run": "node c1m/gate.mjs", "gate": True},
    {"id": "c2", "run": "c2/gate.py", "gate": True},
    {"id": "c2m", "run": "c2m/gate.py", "gate": True},
    {"id": "c2s", "run": "c2s/gate.py", "gate": True},
    {"id": "c2u", "run": "c2u/gate.py", "gate": True},
    {"id": "c2v", "run": "c2v/gate.py", "gate": True},
    {"id": "c3", "run": "c3/gate.py", "gate": True},
    {"id": "c3m", "run": "c3m/gate.py", "gate": True},
    {"id": "c4", "run": "c4/entry.py", "gate": True},
    {"id": "c4m", "run": "c4m/entry.py", "gate": True},
    {"id": "c5", "run": "c5/gate.py", "gate": True},
    {"id": "cw", "run": "cw/ok.py", "gate": True},
    {"id": "cwm", "run": "cwm/ok.py", "gate": True},
    {"id": "cwmb", "run": "cwm/bad.py", "gate": True},
    {"id": "cws", "run": "cws/ok.py", "gate": True},
    {"id": "c5m", "run": "c5/gate.py --reseed", "gate": True},
    {
        "id": "c6a",
        "run": "node c1/a/b/gate.mjs",
        "gate": True,
        "mutex": ["tree:repo"],
        "writesTree": "the fixture writes the root on purpose",
    },
    {
        "id": "c6b",
        "run": "node c1/a/b/gate.mjs",
        "gate": True,
        "reads": ["tree:repo"],
        "writesTree": "a shared claim is not a writer claim",
    },
    {"id": "c6c", "run": "node c1/a/b/gate.mjs", "gate": True, "mutex": ["tree:repo"]},
    {
        "id": "c6d",
        "run": "node c1m/gate.mjs",
        "gate": True,
        "writesTree": "a reason with no claim behind it",
    },
    {"id": "c7", "run": "tsx c7/g.ts", "gate": True},
    {"id": "c7m", "run": "tsx c7m/g.ts", "gate": True},
    {"id": "c8", "run": "c8/gate.py", "gate": True},
    {"id": "c8b", "run": "c8b/gate.py", "gate": True},
    {"id": "c8c", "run": "c8c/gate.py", "gate": True},
    {"id": "c9", "run": "c9/gate.py", "gate": True},
    {"id": "c9m", "run": "c9m/gate.py", "gate": True},
    {"id": "c9t", "run": "tsx c9t/g.ts", "gate": True},
    {"id": "c10", "run": "c10/gate.py", "gate": True},
    {"id": "c10m", "run": "c10m/gate.py", "gate": True},
    {"id": "c11", "run": "c11/gate.sh", "gate": True},
    {"id": "c11m", "run": "c11/gate.sh --write", "gate": True},
    {"id": "c12", "run": "c12/gate.sh", "gate": True},
    {"id": "c12m", "run": "c12m/gate.sh", "gate": True},
    {"id": "c13", "run": "astro build", "gate": True},
    {"id": "c13v", "run": "vitest run", "gate": True},
    {"id": "c14", "run": "node c14/a.mjs", "gate": True},
    {"id": "c14m", "run": "node c14m/a.mjs", "gate": True},
    {"id": "c15", "run": "c15/gate.py", "gate": True},
    {"id": "c15m", "run": "c15m/gate.py", "gate": True},
    {"id": "c16", "run": "c16/gate.py", "gate": True},
    {"id": "c17", "run": "c17/gate.py", "gate": True},
]
CONTROL_REQUIRED = {
    "c4": "c4/d.mjs",
    "c4m": "c4m/missing.mjs",
    "c13": "c13/site/scripts/gen.js",
}


def _red(res: Result, eid: str) -> list[str]:
    """Findings that name an entry, by the id at the start of the finding."""
    return [f for f in res.findings if f.startswith((eid + ":", eid + " "))]


def _buckets(res: Result, eid: str) -> list[str]:
    return sorted(v.bucket for v in res.verdicts if v.entry == eid)


def build_fixture(dest: pathlib.Path, repo: pathlib.Path) -> None:
    """Plant the control tree. Copied, never symlinked (pool_writer_safety.py records why)."""
    for rel, body in FIXTURE.items():
        p = dest / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(body, encoding="utf-8")
    (dest / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    shutil.copyfile(repo / MUTATORS_REL, dest / MUTATORS_REL)
    (dest / "lock.json").write_text(json.dumps(CONTROL_LOCK), encoding="utf-8")
    (dest / "package.json").write_text(json.dumps({"scripts": {}}), encoding="utf-8")


def run_controls(repo: pathlib.Path, check: object) -> None:
    """C1-C12 (PLAN section 4, and the bash controls after it) through the whole pipeline over a planted tree. `check(label, cond)` records each."""
    record = check  # a Checker-shaped callable
    with tempfile.TemporaryDirectory(prefix="gate-tree-writes-") as tmp:
        root = pathlib.Path(tmp)
        build_fixture(root, repo)
        res = analyze(root, root / "lock.json", root / "package.json", repo, CONTROL_REQUIRED)
        c1 = _red(res, "c1")
        _call(
            record,
            "C1: the TS tree writer is red and names both sites",
            len(c1) == 1 and "gate.mjs:5:" in c1[0] and "gate.mjs:6:" in c1[0],
        )
        _call(
            record,
            "C1': the temp mirror with a decoy ROOT in the join is green",
            not _red(res, "c1m") and set(_buckets(res, "c1m")) == {"SAFE"},
        )
        _call(record, "C2: the Python repo-root probe (V1 shape) is red", bool(_red(res, "c2")))
        _call(
            record,
            "C2': `root = pathlib.Path(tmp)` is green whatever it is called",
            not _red(res, "c2m") and _buckets(res, "c2m") == ["SAFE"],
        )
        _call(
            record,
            "C2 (seams): a temp dir under `seams.system_temp_base()` is green",
            not _red(res, "c2s") and set(_buckets(res, "c2s")) == {"SAFE"},
        )
        _call(
            record,
            "C2 (unknown base): a temp dir under a base this analyzer cannot resolve is still red",
            bool(_red(res, "c2u")),
        )
        _call(
            record,
            "C2 (same name, other module): `seams.system_temp_base()` from an unrelated module is still red (160a24a5.2)",
            bool(_red(res, "c2v")),
        )
        _call(
            record,
            "C3: a parameter called with repo_root() is red (V3 shape)",
            bool(_red(res, "c3")),
        )
        _call(record, "C3': the same body called only with mkdtemp is green", not _red(res, "c3m"))
        _call(
            record,
            "C4: the spawn edge reaches d.mjs and it is red",
            any("c4/d.mjs:4:" in f for f in _red(res, "c4")),
        )
        _call(
            record,
            "C4': a DRIVER naming a missing file is a closure refusal, not a green",
            any("c4m/missing.mjs" in r for r in res.refusals),
        )
        _call(
            record,
            "C5: a --reseed write with argv [] is green and MODE-GATED",
            not _red(res, "c5") and _buckets(res, "c5") == ["MODE-GATED"],
        )
        _call(
            record,
            "C5': the same write with --reseed registered is red",
            bool(_red(res, "c5m")),
        )
        _call(record, "C6: mutex tree:repo plus writesTree is green", not _red(res, "c6a"))
        _call(record, "C6: reads tree:repo is red", bool(_red(res, "c6b")))
        _call(record, "C6: mutex without writesTree is red", bool(_red(res, "c6c")))
        _call(record, "C6: writesTree without mutex is red", bool(_red(res, "c6d")))
        _call(
            record,
            "C7: a type-only import is green and does not enter lib.ts",
            not _red(res, "c7") and "c7/lib.ts" not in res.closures.get("c7", set()),
        )
        _call(record, "C7': a value import that calls the writer is red", bool(_red(res, "c7m")))
        _call(
            record,
            "C8: an UNRESOLVED site with a safe pragma is green (DECLARED)",
            not _red(res, "c8") and _buckets(res, "c8") == ["DECLARED"],
        )
        _call(
            record,
            "C8: the same pragma on a TEMP site is red (STALE)",
            any("STALE" in f for f in _red(res, "c8b")),
        )
        _call(record, "C8: the same pragma on a TREE site is still red", bool(_red(res, "c8c")))
        _call(
            record,
            "CW: a callers pragma whose only referrer is listed is green (DECLARED)",
            not _red(res, "cw") and _buckets(res, "cw") == ["DECLARED"],
        )
        _call(
            record,
            "CW': a second, unlisted referrer of the same function is red, for the listed one too",
            any("does not list" in f and "cwm/bad.py" in f for f in _red(res, "cwm"))
            and bool(_red(res, "cwmb")),
        )
        _call(
            record,
            "CW'': a listed file that no longer references the function is a red BAD-PRAGMA",
            any("BAD-PRAGMA" in f and "cws/gone.py" in f for f in _red(res, "cws")),
        )
        _call(record, "C9: git add -A with no cwd is red", bool(_red(res, "c9")))
        _call(record, "C9: git add -A with cwd=tmp is green", not _red(res, "c9m"))
        _call(
            record,
            "C9: execSync('sed -i ... ' + path.join(ROOT, f)) is red",
            bool(_red(res, "c9t")),
        )
        _call(
            record,
            "C10: repo_root()/.ci/cache/x is green (SCRATCH)",
            not _red(res, "c10") and _buckets(res, "c10") == ["SAFE"],
        )
        _call(record, "C10: repo_root()/packages/www/dist is red", bool(_red(res, "c10m")))
        c11 = [v for v in res.verdicts if v.entry == "c11"]
        _call(
            record,
            "C11: a bash write under MODE=write (ARG_WRITE) is MODE-GATED; the unguarded one is TREE",
            sorted((v.site.line, v.bucket) for v in c11) == [(11, "MODE-GATED"), (13, "TREE")],
        )
        _call(
            record,
            "C11': with --write registered the gated write is TREE too",
            sum(v.bucket == "TREE" for v in res.verdicts if v.entry == "c11m") == 2,
        )
        _call(
            record,
            "C12: bash writes to $REPO_ROOT/.ci/cache/... are green (SCRATCH), and are counted",
            not _red(res, "c12") and _buckets(res, "c12") == ["SAFE", "SAFE"],
        )
        _call(
            record,
            "C12': a non-cache target, a line mixing cache with tree, and a `..` escape out of the cache all stay red",
            sum(v.bucket == "TREE" for v in res.verdicts if v.entry == "c12m") == 3,
        )
        c13 = _red(res, "c13")
        _call(
            record,
            "C13: a bare `astro` leaf is followed into its config, through the hook's spawn, and the generator's unconditional write is red",
            "c13: astro -> c13/site/astro.config.mjs" in res.followed
            and len(c13) == 1
            and "gen.js:5:" in c13[0]
            and "gen.js:4:" not in c13[0],
        )
        _call(
            record,
            "C13': the generator's write gated by a flag the hook does not pass is MODE-GATED, not red",
            sorted((v.site.line, v.bucket) for v in res.verdicts if v.entry == "c13")
            == [(4, "MODE-GATED"), (5, "TREE")],
        )
        _call(
            record,
            "C13'': a tool with no TOOL_CONFIGS row (vitest) stays a bare leaf and reaches no config",
            "c13v: vitest" in res.bare and not any(f.startswith("c13v:") for f in res.followed),
        )
        _call(
            record,
            "C14: a JS module spawning another with --write reaches the child's --write-gated write, which is red",
            any("c14/b.mjs:2:" in f for f in _red(res, "c14")),
        )
        _call(
            record,
            "C14': the same child spawned without the flag stays MODE-GATED and green",
            not _red(res, "c14m")
            and [v.bucket for v in res.verdicts if v.entry == "c14m" and v.site.file == "c14/b.mjs"]
            == ["MODE-GATED"],
        )
        _call(
            record,
            "C15: a module imported for one name does not make its dispatch table's lambda and bare-reference writers live",
            not _red(res, "c15") and _buckets(res, "c15") == [],
        )
        _call(
            record,
            "C15': a gate that calls through the table reaches both writers, and is red",
            sorted(v.site.line for v in res.verdicts if v.entry == "c15m" and v.bucket == "TREE")
            == [5, 9],
        )
        _call(
            record,
            "C16: two relative literals into one parameter under an unresolved dir are UNRESOLVED, not TREE; as the whole target they are TREE",
            sorted((v.site.line, v.bucket) for v in res.verdicts if v.entry == "c16")
            == [(6, "UNRESOLVED"), (19, "TREE")],
        )
        _call(
            record,
            "C17: two relative literals plus an unresolved argument into one parameter, joined under a temp dir, are SAFE: the mix changes no bucket (review fc744064.1 and .2)",
            sorted((v.site.line, v.bucket) for v in res.verdicts if v.entry == "c17")
            == [(7, "SAFE")],
        )
    with tempfile.TemporaryDirectory(prefix="gate-tree-writes-noconf-") as tmp:
        root = pathlib.Path(tmp)
        (root / ".ci" / "config").mkdir(parents=True)
        shutil.copyfile(repo / MUTATORS_REL, root / MUTATORS_REL)
        (root / "lock.json").write_text(
            json.dumps([{"id": "c13n", "run": "astro build", "gate": True}]), encoding="utf-8"
        )
        (root / "package.json").write_text(json.dumps({"scripts": {}}), encoding="utf-8")
        res = analyze(root, root / "lock.json", root / "package.json", repo, {})
        _call(
            record,
            "C13n: an `astro` leaf with no astro config anywhere is a refusal, not a bare leaf",
            any(r.startswith("c13n runs `astro`") for r in res.refusals),
        )


def _call(record: object, label: str, cond: bool) -> None:
    fn = record
    if callable(fn):
        fn(label, cond)


def real_checks(res: Result, lock: list, check: object) -> None:
    """REAL: the live tree is not empty in the ways that matter."""
    lr = "check:ci-lint-rule-liveness"
    _call(
        check,
        "REAL: the lint-rule-liveness closure contains lint-rule-liveness.mjs",
        REQUIRED_SPAWNS[lr] in res.closures.get(lr, set()),
    )
    buckets = [v.bucket for v in res.verdicts]
    _call(check, "REAL: at least one SAFE (TEMP) site", "SAFE" in buckets)
    _call(check, "REAL: at least one MODE-GATED site", "MODE-GATED" in buckets)
    # The pairing still exists somewhere (check:ci-guard-mutations, check:ci-renet-types and others write the tree and claim it), so the rule this gate enforces is not vacuous on the live lock.
    _call(
        check,
        "REAL: at least one gate carries both tree:repo and writesTree",
        any(isinstance(e, dict) and exclusive_tree(e) and bool(e.get("writesTree")) for e in lock),
    )
    # check:ci-pytest stopped writing the tree (PLAN-prepush-full-cpu PF15/PF16: the writers plant into copies, a tripwire catches a new one), so it must claim NEITHER: a returned `tree:repo` would serialize the critical path against every other tree reader again.
    pytest = next((e for e in lock if isinstance(e, dict) and e.get("id") == "check:ci-pytest"), {})
    _call(
        check,
        "REAL: check:ci-pytest claims neither tree:repo nor writesTree",
        bool(pytest) and not exclusive_tree(pytest) and not pytest.get("writesTree"),
    )


# --------------------------------------------------------------------------- output


def print_report(res: Result, full: bool) -> None:
    langs = sorted(res.counts)
    print(
        "gate-tree-writes: %d entr(ies) scanned, %d bare leaf/leaves not scanned, %d product module(s) not entered"
        % (res.entries_scanned, len(res.bare), len(res.product))
    )
    # VISIBLE EVERY RUN: a tool leaf read through its config is a scan the leaf list alone does not show.
    for f in res.followed:
        print("  tool config followed: %s" % f)
    for lang in langs:
        c = res.counts[lang]
        print("  %-3s %s" % (lang, ", ".join("%s=%d" % (k, c[k]) for k in sorted(c))))
    print("  pragmas: %d across %d file(s)" % (sum(res.pragmas.values()), len(res.pragmas)))
    for f, n in sorted(res.pragmas.items()):
        print("    %s: %d" % (f, n))
    for eid in res.declared_unused:
        print("  declared, no site found: %s" % eid)
    if full:
        seen: set[tuple[str, str, int, str]] = set()
        for v in sorted(res.verdicts, key=lambda x: (x.bucket, x.site.file, x.site.line, x.entry)):
            if v.bucket == "SAFE":
                continue
            key = (v.bucket, v.site.file, v.site.line, v.site.sink)
            if key in seen:
                continue
            seen.add(key)
            entries = sorted(
                {
                    x.entry
                    for x in res.verdicts
                    if (x.site.file, x.site.line, x.site.sink) == key[1:] and x.bucket == v.bucket
                }
            )
            print(
                "  %-10s %s:%d: %s %s%s  [%s]"
                % (
                    v.bucket,
                    v.site.file,
                    v.site.line,
                    v.site.sink,
                    v.site.target,
                    " (%s)" % v.note if v.note else "",
                    ", ".join(entries[:4])
                    + (" +%d" % (len(entries) - 4) if len(entries) > 4 else ""),
                )
            )
        for b in res.bare:
            print("  bare-leaf, not scanned: %s" % b)


def _opt(argv: list[str], name: str) -> str | None:
    if name in argv:
        i = argv.index(name)
        return argv[i + 1] if i + 1 < len(argv) else None
    return None


class _Tally:
    """PASS lines only under `--selftest`; a gate run prints a count, and every FAIL."""

    def __init__(self, *, verbose: bool) -> None:
        self.ok = 0
        self.bad: list[str] = []
        self.verbose = verbose

    def __call__(self, label: str, cond: bool) -> None:
        if cond:
            self.ok += 1
            if self.verbose:
                print("  PASS  %s" % label)
        else:
            self.bad.append(label)
            print("  FAIL  %s" % label, file=sys.stderr)


def selftest(repo: pathlib.Path) -> int:
    """The controls alone, plus the TS helper's own selftest. Floor: every control must run."""
    tally = _Tally(verbose=True)
    run_controls(repo, tally)
    proc = subprocess.run(
        [*_helper_cmd(repo), "--selftest"],
        capture_output=True,
        text=True,
        cwd=str(repo),
        check=False,
    )
    tally(
        "TS helper --selftest exits 0 (%s)"
        % (proc.stdout.strip().split("\n")[-1] if proc.stdout else proc.stderr.strip()[-200:]),
        proc.returncode == 0,
    )
    total = tally.ok + len(tally.bad)
    if total < SELFTEST_FLOOR:
        print(
            "FAIL  only %d control(s) ran; the file is not being executed as written" % total,
            file=sys.stderr,
        )
        return 1
    if tally.bad:
        print("FAIL: %d of %d control(s) failed" % (len(tally.bad), total), file=sys.stderr)
        return 1
    print("%d control(s) passed" % total)
    return 0


def main(argv: list[str] | None = None) -> int:
    args = list(argv or [])
    repo = paths.repo_root()
    if "--selftest" in args:
        return selftest(repo)
    report = "--report" in args
    root = pathlib.Path(_opt(args, "--root") or repo)
    lock_path = pathlib.Path(_opt(args, "--lock") or root / LOCK_REL)
    pkg = _opt(args, "--pkg")

    # THE INPUTS FIRST, before a control needs them: against a tree with no lock, no package.json or no mutator table there is nothing to schedule and nothing to judge, and "judged nothing" must never read as "found nothing".
    missing = [
        str(p)
        for p in (
            lock_path,
            pathlib.Path(pkg) if pkg else root / "package.json",
            repo / MUTATORS_REL,
            repo / HELPER_REL,
        )
        if not p.is_file()
    ]
    if missing:
        log.error(
            "VACUOUS INPUT: %s missing, so no gate can be scheduled or judged" % ", ".join(missing)
        )
        return 1

    tally = _Tally(verbose=False)
    run_controls(repo, tally)
    if tally.bad:
        log.error(
            "CONTROL FAILED: %s. The scanner's verdict on the real tree would mean nothing."
            % "; ".join(tally.bad)
        )
        return 1

    res = analyze(root, lock_path, pathlib.Path(pkg) if pkg else None, repo, REQUIRED_SPAWNS)
    try:
        lock = json.loads(lock_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        lock = []
    refusals = list(res.refusals)
    # The floors and REAL describe THE LIVE TREE; a `--root` fixture (the differential proof of plan task 4.3) is judged on its findings alone.
    live = root.resolve() == repo.resolve()
    if not refusals and live:
        refusals += vacuity(res, 0 if report else FLOOR_PY, 0 if report else FLOOR_TS)
        real = _Tally(verbose=False)
        real_checks(res, lock, real)
        refusals += ["REAL control failed: %s" % b for b in real.bad]
    print_report(res, full=report)
    if report:
        for f in res.findings:
            print("  finding: %s" % f)
        for r in refusals:
            print("  refusal: %s" % r)
        return 0
    if refusals:
        for r in refusals:
            log.error("rediacc_ci.quality.gate_tree_writes: refusing to pass: %s" % r)
        return 1
    if res.findings:
        for f in res.findings:
            log.error(f)
        log.error(
            "%d finding(s). A gate that writes the shared tree without declaring it runs beside its readers and leaves residue on a hard kill."
            % len(res.findings)
        )
        return 1
    log.info(
        "every tree write reached by a scheduled gate is declared, gated, or temp (%d controls fired in both directions, so this verdict is real)"
        % tally.ok
    )
    return 0


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse(
        "check_gate_tree_writes.py",
        sys.argv[1:],
        switches=("--selftest", "--report"),
        valued=("--root", "--lock", "--pkg"),
    )
    raise SystemExit(main(sys.argv[1:]))
