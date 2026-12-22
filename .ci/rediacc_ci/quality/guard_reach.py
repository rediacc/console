"""Which files each hook guard's suite can reach, for the scope of check:ci-guard-mutations' hook arm.

`PYTHONPATH=.ci python3 -m rediacc_ci.quality.guard_reach <repo-root> [<changed-file>...]` prints one JSON document: `guards` maps each guard `guard_mutants.scan` reads a declaration from to `{"reach": [<repo-relative file>, ...], "wide": null | "<reason>"}`, and `unparsed` maps each reached or named `.py` file that does not parse to the error. `scopeGuards` (scripts/gates/check-guard-mutations.ts) runs a guard's suite for a changed file under `TREES` when its reach holds the file, or when the guard is WIDE, which means "this reader cannot decide, so any change runs it".

THE DIRECTION OF THE ERROR. A file listed that no run opens costs one suite run. A file a run opens that is NOT listed is a hole: a change to it would leave the guard unjudged. So every rule below over-counts, and a load it cannot read makes the guard wide.

BY UNIT, NOT BY FILE. By file every guard that can push reaches the whole Stop hook, because one function nobody calls imports it: 42 of 100 guards, with 97% of the suites' CPU (measured 2026-12-22), so a reader by file would save nothing. A unit is a module's own statements, one function, one method, one module constant, or the `if __name__ == "__main__"` block. A loaded file runs its statements; any other unit counts once a unit that counts names it: by a name of the same file, an attribute of an imported module, an attribute of anything else (every unit of that name in every loaded file; only methods for a name plain data has too, `DATA_METHODS`), or the name a `getattr` reads. A method also counts with its class when the class has a base this reader cannot follow, a function when its decorator is not one of `INERT_DECORATORS`, and everything in a file whose namespace is read as a mapping (`globals()`, `dir(mod)`).

WHAT A UNIT REACHES, from `guards/<stem>.py`, `guards/test-<stem>.py` and `tests/guard_cases/<stem>.py` on, all by `ast`:
  * static imports: package and relative imports with every `__init__.py` on the way, `from a import b` where b is a module, and the flat modules of a `sys.path` hop (`import wl_core`);
  * whole strings outside docstrings (a path, a file name such as `core_lease.py`, a dotted module, a `wl_*` module) and path expressions, exact when they start at `__file__`: the file alone, read as text. A guard's stem reaches the guard as an import does;
  * a path or a module named anywhere in a string of a guard, its suite or its case table, the file alone too: a payload names a script, and the guard reads that script's text;
  * the words handed to a process (`[sys.executable, SCRIPT]`, `["bash", "-c", "cd x && python3 -m rediacc_ci.x.y"]`), through the wrappers that pass them on: those files run as programs. An argv that cannot be read runs every file its unit names. The git hooks directory runs its hooks, and a program held as a string (`python3 -c "import wl_core"`) reaches what it imports;
  * dynamic loads (`import_module`, `__import__`, `spec_from_file_location`, `run_path`, `run_module`, `find_spec`), whose argument is evaluated: literals, `%`, `+`, f-strings, joins, module constants, loop variables over literals, and parameters, which take the value of every call of that function. A value with an unknown part reaches everything the known part can match (`"rediacc_ci.quality." + name` is that package). A value with no known part makes the guard wide, unless `NAMED_SITES` says why it is not;
  * directory listings (`glob`, `rglob`, `iterdir`, `walk`, `listdir`, `scandir`, `copytree`): one over a directory of the trees reaches every file it yields, and a recursive one over a tree, or `git ls-files` over this checkout, is wide.

NOT FOLLOWED: a string a value is only compared with (`base == "worklist.py"`), a file a message of another module mentions, and a listing of a directory nothing names (an argument, a payload's own directory) unless it looks for `.py` files.

THE GUARD REGISTRY. `guards/__init__.py`, `dispatch.py` and `_harness.py` load a guard by the stem they are handed, so the stem's holder reaches it, and a unit naming a whole-chain entry (`CHAIN_MARKERS`) reaches them all.

The comparison with what the suites really open is `.ci/rediacc_ci/tests/test_quality_guard_reach.py`.
"""

from __future__ import annotations

import ast
import dataclasses
import json
import os
import pathlib
import posixpath
import re
import sys
from typing import TYPE_CHECKING

from rediacc_ci.quality import guard_mutants

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Iterator

HOOKS = ".claude/rediacc_hooks"
GUARDS = HOOKS + "/guards"
CASES = HOOKS + "/tests/guard_cases"
GIT_HOOKS = HOOKS + "/git"
# The gate's SHARED_TREES, without the closing slash.
TREES = (HOOKS, ".claude/hooks", ".ci/rediacc_ci")
# Importable package -> the directory its parent is on sys.path as.
PACKAGES = {"rediacc_hooks": ".claude", "rediacc_ci": ".ci"}
# The recorder `sitecustomize` every interpreter under this repository loads through PYTHONPATH or a `.pth` file (guard_mutant_site.py chains it), so every suite reaches it with no import in sight.
AMBIENT = (".claude/hooks/profile/py/sitecustomize.py", ".claude/hooks/profile/pth_loader.py")

REGISTRY = (GUARDS + "/__init__.py", HOOKS + "/dispatch.py", GUARDS + "/_harness.py")
CHAIN_MARKERS = re.compile(
    r"--chain\b|\b(?:run_chain|_run_chain|run_chain_inprocess|by_chain|golden_backed|suite_only)\b"
)

HOLE = "\0"
# Leads a value that is an absolute path inside the repository; the rest is repo-relative.
ROOTED = "\1"
MAX_VALUES = 400
MAX_DEPTH = 14
# Ways the parameters of one dynamic site are bound before the rest counts as unknown.
MAX_CONTEXTS = 400

MODULE_LOADERS = frozenset(
    {"import_module", "__import__", "run_module", "find_spec", "resolve_name"}
)
PATH_LOADERS = {"spec_from_file_location": 1, "run_path": 0, "SourceFileLoader": 1}
LISTERS = frozenset(
    {"glob", "iglob", "rglob", "iterdir", "walk", "fwalk", "listdir", "scandir", "copytree"}
)
SPAWNERS = frozenset(
    {"run", "Popen", "call", "check_call", "check_output", "system", "popen", "getoutput"}
    | {"getstatusoutput", "execv", "execve", "execvp", "execvpe"}
)
RECURSIVE = frozenset({"rglob", "walk", "fwalk", "copytree"})
# Calls that hand back a module named by a literal, so a name bound to one stands for that module.
MODULE_GETTERS = frozenset({"import_module", "__import__", "import_from_ci"})
# Calls that read a namespace as a mapping: every name of it can be used with no name in sight.
NAMESPACE_READERS = frozenset({"globals", "vars", "dir", "getmembers"})
# A decorator that only wraps: the function still runs when it is called by name, never by being defined.
INERT_DECORATORS = frozenset(
    {"staticmethod", "classmethod", "property", "setter", "lru_cache", "cache", "cached_property"}
    | {"contextmanager", "wraps", "dataclass", "overload", "abstractmethod", "total_ordering"}
)
# A base whose code calls no method of the class by itself.
INERT_BASES = frozenset(
    {"object", "Exception", "BaseException", "RuntimeError", "ValueError", "NamedTuple", "Protocol"}
    | {"Enum", "StrEnum", "IntEnum", "TypedDict", "ABC", "SystemExit", "OSError", "KeyError"}
)
# Calls that open nothing, so a module constant built by them is only what its users make of it.
PURE_CALLS = frozenset(
    {"frozenset", "set", "tuple", "list", "dict", "sorted", "compile", "escape", "join", "resolve"}
    | {"str", "absolute", "joinpath", "with_name", "dirname", "abspath", "realpath", "format"}
    | {"items", "keys", "values", "union", "split", "strip", "namedtuple", "MappingProxyType"}
)

# The method names of plain data. `x.get(...)` on an unknown receiver is a dict far more often than a module, so it names methods of the classes that count and no module function; a module bound by an import or a literal loader is known, and its functions are.
DATA_METHODS = frozenset(
    name
    for kind in (str, bytes, list, dict, set, int, float, pathlib.Path, re.Match, re.Pattern)
    for name in dir(kind)
    if not name.startswith("__")
) | frozenset({"read", "write", "close", "flush", "communicate", "wait", "poll", "kill"})

PATH_WORD = re.compile(r"[\w.\-/]*[\w\-]\.[A-Za-z][\w]*|[\w.\-]+(?:/[\w.\-]+)+")
DOTTED = re.compile(r"\b(?:rediacc_ci|rediacc_hooks)(?:\.\w+)+")
# The file a shell command in a longer string runs: the operand of an interpreter in command position (`cd x && python3 -m rediacc_ci.x`), or a path run by itself.
SHELL_RUN = re.compile(
    r"(?:^|[\n;&|(`{])[ \t]*(?:\w+=\S*[ \t]+)*(?:(?:exec|sudo|env|timeout[ \t]+\S+)[ \t]+)*"
    r"(?:(?:\S*/)?(?:python[\d.]*|bash|sh|source|%s)[ \t]+(?:-\S+[ \t]+)*[\"']?([\w.\-/]*\.[\w.\-/]*\w)"
    r"|[\"']?([\w.\-]*/[\w.\-/]*\w))"
)
WL_WORD = re.compile(r"\bwl_\w+\b")
# An entry point held as a string (`ci:rediacc_ci.drills.x:fresh`, `wl_core:main`).
MODULE_SPEC = re.compile(r"(?:\w+:)?([A-Za-z_][\w.]*):([A-Za-z_]\w*)\Z")
CODE_IMPORT = re.compile(r"\b(?:import|from)\s+([\w.]+)(?:\s+import\s+([\w, ]+))?")


class NeedParamError(Exception):
    """The value depends on a parameter of `func`, so it is known only per call."""

    def __init__(self, func: Func) -> None:
        super().__init__(func.name)
        self.func = func


@dataclasses.dataclass(eq=False)
class Func:
    file: File
    node: ast.FunctionDef | ast.AsyncFunctionDef | ast.Lambda
    name: str
    params: list[str]
    unit: Unit
    scope: Scope | None = None


@dataclasses.dataclass(eq=False)
class Scope:
    """One function (or the module) with its parent scope, its simple name bindings, and the unit it belongs to."""

    func: Func | None
    parent: Scope | None
    unit: Unit
    binds: dict[str, list[tuple[str, ast.expr]]] = dataclasses.field(default_factory=dict)


@dataclasses.dataclass(eq=False)
class Unit:
    """One piece of a file that runs together, and what running it reaches."""

    file: File
    # The names that make it count, or none for the module's own statements and the main block.
    names: tuple[str, ...]
    # Counts as soon as the file is loaded.
    always: bool = False
    main: bool = False
    # The class unit a method belongs to: a method counts only when its class does too.
    owner: Unit | None = None
    # A module constant: strings its users make something of.
    const: bool = False
    # A method something outside the trees can call: it counts with its class.
    hooked: bool = False
    # What it names: a name of its file, (receiver, attribute), a string that is a name.
    uses: set[str] = dataclasses.field(default_factory=set)
    attrs: set[tuple[str, str]] = dataclasses.field(default_factory=set)
    texts: set[str] = dataclasses.field(default_factory=set)
    strings: set[str] = dataclasses.field(default_factory=set)
    # Path expressions (`HERE / "x.py"`, `os.path.join(...)`) with the scope each is evaluated in.
    paths: list[tuple[ast.expr, Scope]] = dataclasses.field(default_factory=list)
    imports: list[ast.Import | ast.ImportFrom] = dataclasses.field(default_factory=list)
    calls: list[tuple[ast.Call, Scope]] = dataclasses.field(default_factory=list)
    # The calls among them that load, spawn, list or read an attribute by name.
    sites: list[tuple[ast.Call, Scope]] = dataclasses.field(default_factory=list)
    # Attributes read from the module a loader hands back (`import_module(name).main`).
    got: list[tuple[ast.Call, Scope, str]] = dataclasses.field(default_factory=list)
    # The files whose namespace it reads as a mapping.
    whole: set[str] = dataclasses.field(default_factory=set)
    # Filled by the reader. `imported` files run as a module, `run` ones as a program too, `leaves` are read as text and not followed.
    imported: set[str] = dataclasses.field(default_factory=set)
    run: set[str] = dataclasses.field(default_factory=set)
    leaves: set[str] = dataclasses.field(default_factory=set)
    wide: set[str] = dataclasses.field(default_factory=set)
    # (file, name) units and names in any loaded file that count with this one.
    targets: set[tuple[str, str]] = dataclasses.field(default_factory=set)
    loose: set[str] = dataclasses.field(default_factory=set)
    # Attribute names a plain value has too (`.get`, `.read`): they name methods, never a module's function.
    methods: set[str] = dataclasses.field(default_factory=set)
    # (file, position), so one tree is always read in one order.
    order: tuple[str, int] = ("", 0)

    def size(self) -> int:
        return (
            len(self.imported)
            + len(self.run)
            + len(self.wide)
            + len(self.loose)
            + len(self.targets)
        )


@dataclasses.dataclass(eq=False)
class File:
    rel: str
    units: list[Unit] = dataclasses.field(default_factory=list)
    top: Scope | None = None
    funcs: dict[str, list[Func]] = dataclasses.field(default_factory=dict)
    # Function names this file uses other than by calling them.
    refs: set[str] = dataclasses.field(default_factory=set)
    # Local name -> dotted module (or module.attribute) it was imported as.
    aliases: dict[str, str] = dataclasses.field(default_factory=dict)
    # Names bound to something else too, so an alias of the same name proves nothing.
    bound: set[str] = dataclasses.field(default_factory=set)
    # Names bound to the module a loader hands back for a name that is not a literal.
    getters: dict[str, list[tuple[ast.Call, Scope]]] = dataclasses.field(default_factory=dict)
    star: bool = False
    # Class unit -> its methods.
    methods: dict[Unit, list[Unit]] = dataclasses.field(default_factory=dict)

    by_name: dict[str, list[Unit]] = dataclasses.field(default_factory=dict)

    def named(self, name: str) -> list[Unit]:
        return self.by_name.get(name, [])


@dataclasses.dataclass(frozen=True, eq=False)
class Thunk:
    """An argument expression with the place it is evaluated in."""

    expr: ast.expr | None
    file: File
    scope: Scope | None
    env: Env


# A function's parameters bound by one call; keyed by the function.
Env = dict[int, dict[str, "Thunk"]]


class _Collector(ast.NodeVisitor):
    """One pass over a module: its units, each with its strings, imports, calls and names."""

    def __init__(self, file: File) -> None:
        self.file = file
        self.unit = self._new((), always=True)
        self.scope = Scope(None, None, self.unit)
        file.top = self.scope
        self.called: set[int] = set()
        self.in_path = 0
        # The class whose body is being read, and whether something outside the trees may call its methods.
        self.owner: Unit | None = None
        self.open_class = False

    def _new(self, names: tuple[str, ...], *, always: bool = False, main: bool = False) -> Unit:
        unit = Unit(self.file, names, always, main, order=(self.file.rel, len(self.file.units)))
        self.file.units.append(unit)
        return unit

    def _body(self, node: ast.AST) -> None:
        for child in ast.iter_child_nodes(node):
            self.visit(child)

    def _func(self, node: ast.FunctionDef | ast.AsyncFunctionDef | ast.Lambda, name: str) -> None:
        a = node.args
        params = [p.arg for p in [*a.posonlyargs, *a.args, *a.kwonlyargs]]
        params.extend(p.arg for p in (a.vararg, a.kwarg) if p is not None)
        self.file.bound.update(params)
        defaults = [*a.defaults, *(d for d in a.kw_defaults if d is not None)]
        # `def trigger(spawn=spawn_detached)` hands the function on only when `trigger` runs; a default that calls something runs now.
        for default in defaults:
            if not _pure(default):
                self.visit(default)
        decorators = getattr(node, "decorator_list", [])
        for deco in decorators:
            self.visit(deco)
        outer = (self.scope, self.unit, self.owner, self.open_class)
        if self.scope.func is None and not isinstance(node, ast.Lambda):
            called = any(_last_name(d) not in INERT_DECORATORS for d in decorators)
            called = called or name.startswith("__")
            self.unit = self._new((name,), always=called and self.owner is None)
            self.unit.owner = self.owner
            self.unit.hooked = self.owner is not None and (called or self.open_class)
        func = Func(self.file, node, name, params, self.unit)
        self.file.funcs.setdefault(name, []).append(func)
        self.scope = func.scope = Scope(func, self.scope, self.unit)
        self.owner, self.open_class = None, False
        for default in filter(_pure, defaults):
            self.visit(default)
        body = node.body if isinstance(node.body, list) else [node.body]
        for child in body:
            self.visit(child)
        self.scope, self.unit, self.owner, self.open_class = outer

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._func(node, node.name)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._func(node, node.name)

    def visit_Lambda(self, node: ast.Lambda) -> None:
        self._func(node, "<lambda>")

    def visit_ClassDef(self, node: ast.ClassDef) -> None:
        outer = (self.owner, self.open_class)
        for part in [*node.bases, *node.keywords, *node.decorator_list]:
            self.visit(part)
        if self.scope.func is None:
            self.owner = self._new((node.name,))
            self.owner.uses.update(_last_name(b) for b in node.bases)
        self.open_class = any(_last_name(b) not in INERT_BASES for b in node.bases)
        for child in node.body:
            self.visit(child)
        self.owner, self.open_class = outer

    def visit_If(self, node: ast.If) -> None:
        test = node.test
        main = (
            self.scope.func is None
            and isinstance(test, ast.Compare)
            and isinstance(test.left, ast.Name)
            and test.left.id == "__name__"
            and isinstance(test.comparators[0], ast.Constant)
            and test.comparators[0].value == "__main__"
        )
        if not main:
            self._body(node)
            return
        outer = (self.unit, self.scope)
        self.unit = self._new((), main=True)
        self.scope = dataclasses.replace(self.scope, unit=self.unit)
        for child in node.body:
            self.visit(child)
        self.unit, self.scope = outer
        for child in node.orelse:
            self.visit(child)

    def _bind(self, target: ast.expr, how: str, value: ast.expr) -> None:
        if isinstance(target, ast.Name):
            self.scope.binds.setdefault(target.id, []).append((how, value))
            module = _module_got(value) if how == "value" else ""
            known = self.file.aliases.get(target.id, module)
            if module and known == module:
                self.file.aliases[target.id] = module
            elif isinstance(value, ast.Call) and _callee(value) in MODULE_GETTERS and not module:
                self.file.getters.setdefault(target.id, []).append((value, self.scope))
            else:
                self.file.bound.add(target.id)
        elif isinstance(target, ast.Tuple | ast.List):
            for i, elt in enumerate(target.elts):
                self._bind(elt, "%s.%d" % (how, i), value)

    def _assign(self, targets: list[ast.expr], value: ast.expr) -> None:
        for target in targets:
            self._bind(target, "value", value)
            if not isinstance(target, ast.Name):
                self.visit(target)
        only = targets[0]
        if (
            self.scope.func is not None
            or self.owner is not None
            or self.unit.main
            or len(targets) != 1
            or not isinstance(only, ast.Name)
            or not _pure(value)
        ):
            self.visit(value)
            return
        # A module constant reaches nothing by being bound: `_LEASE_WEIGHT_PATH = "..."`, read only by `==`, opens no file. A class it builds runs now.
        outer = (self.unit, self.scope)
        self.unit.uses.update(
            n.func.id
            for n in ast.walk(value)
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)
        )
        self.unit = self._new((only.id,))
        self.unit.const = True
        self.scope = dataclasses.replace(self.scope, unit=self.unit)
        self.visit(value)
        self.unit, self.scope = outer

    def visit_Assign(self, node: ast.Assign) -> None:
        self._assign(node.targets, node.value)

    def visit_AnnAssign(self, node: ast.AnnAssign) -> None:
        if node.value is not None:
            self._assign([node.target], node.value)

    def visit_AugAssign(self, node: ast.AugAssign) -> None:
        self._bind(node.target, "value", node.value)
        self._body(node)

    def visit_NamedExpr(self, node: ast.NamedExpr) -> None:
        self._bind(node.target, "value", node.value)
        self._body(node)

    def visit_For(self, node: ast.For) -> None:
        self._bind(node.target, "each", node.iter)
        self._body(node)

    def visit_comprehension(self, node: ast.comprehension) -> None:
        self._bind(node.target, "each", node.iter)
        self._body(node)

    def visit_withitem(self, node: ast.withitem) -> None:
        if node.optional_vars is not None:
            self._bind(node.optional_vars, "with", node.context_expr)
        self._body(node)

    def visit_arg(self, node: ast.arg) -> None:
        """An annotation runs nothing."""

    def _alias(self, name: str, dotted: str) -> None:
        if self.file.aliases.setdefault(name, dotted) != dotted:
            self.file.bound.add(name)

    def visit_Import(self, node: ast.Import) -> None:
        self.unit.imports.append(node)
        for alias in node.names:
            top = alias.name.split(".")[0]
            self._alias(alias.asname or top, alias.name if alias.asname else top)

    def visit_ImportFrom(self, node: ast.ImportFrom) -> None:
        self.unit.imports.append(node)
        for alias in node.names:
            if alias.name == "*":
                self.file.star = True
                continue
            dotted = "%s%s.%s" % ("." * node.level, node.module or "", alias.name)
            self._alias(alias.asname or alias.name, dotted)

    def visit_Expr(self, node: ast.Expr) -> None:
        # A docstring (any bare string statement) opens nothing.
        if not (isinstance(node.value, ast.Constant) and isinstance(node.value.value, str)):
            self.visit(node.value)

    def visit_Constant(self, node: ast.Constant) -> None:
        self._constant(node, tested=bool(self.in_path))

    def _constant(self, node: ast.Constant, *, tested: bool) -> None:
        value = node.value.decode("utf-8", "replace") if isinstance(node.value, bytes) else None
        value = node.value if isinstance(node.value, str) else value
        if value is None:
            return
        self.unit.texts.add(value)
        if not tested:
            self.unit.strings.add(value)

    def visit_Name(self, node: ast.Name) -> None:
        if isinstance(node.ctx, ast.Load):
            self.unit.uses.add(node.id)
        if id(node) not in self.called:
            self.file.refs.add(node.id)

    def visit_Attribute(self, node: ast.Attribute) -> None:
        base = node.value.id if isinstance(node.value, ast.Name) else ""
        if isinstance(node.value, ast.Call) and _callee(node.value) in MODULE_GETTERS:
            self.unit.got.append((node.value, self.scope, node.attr))
        else:
            self.unit.attrs.add((base, node.attr))
        if id(node) not in self.called:
            self.file.refs.add(node.attr)
        self.visit(node.value)

    def visit_Call(self, node: ast.Call) -> None:
        self.called.add(id(node.func))
        self.unit.calls.append((node, self.scope))
        name = _callee(node)
        if name in ("startswith", "endswith"):
            self.visit(node.func)
            for arg in node.args:
                self._tested(arg)
        elif name in ("joinpath", "with_name") or (name == "join" and _is_os_path(node.func)):
            self._path(node)
        else:
            self._body(node)

    def visit_BinOp(self, node: ast.BinOp) -> None:
        if isinstance(node.op, ast.Div):
            self._path(node)
        else:
            self._body(node)

    def visit_Compare(self, node: ast.Compare) -> None:
        for side in [node.left, *node.comparators]:
            self._tested(side)

    def _tested(self, node: ast.expr) -> None:
        """One side of a test. A string or a constant a value is compared with names what the value may be, it is never the value: what is opened came from the other side."""
        if isinstance(node, ast.Tuple | ast.List | ast.Set):
            for elt in node.elts:
                self._tested(elt)
        elif isinstance(node, ast.Constant):
            self._constant(node, tested=True)
        elif not isinstance(node, ast.Name):
            self.visit(node)

    def _path(self, node: ast.expr) -> None:
        if not self.in_path:
            self.unit.paths.append((node, self.scope))
        self.in_path += 1
        self._body(node)
        self.in_path -= 1


def _callee(node: ast.Call) -> str:
    if isinstance(node.func, ast.Name):
        return node.func.id
    return node.func.attr if isinstance(node.func, ast.Attribute) else ""


def _last_name(node: ast.expr) -> str:
    """`functools.lru_cache(maxsize=1)` -> `lru_cache`."""
    if isinstance(node, ast.Call):
        return _last_name(node.func)
    if isinstance(node, ast.Subscript):
        return _last_name(node.value)
    if isinstance(node, ast.Attribute):
        return node.attr
    return node.id if isinstance(node, ast.Name) else ""


def _program_names(text: str) -> set[str]:
    """The names a Python program held in a string uses; none for a string that is no program (a message that says `import`)."""
    # A template (`"import x; x.f(%r)"`) is a program with its values filled in.
    try:
        tree = ast.parse(re.sub(r"%[rsd]", "0", text).strip())
    except (SyntaxError, ValueError):
        return set()
    names = {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)}
    return names | {n.attr for n in ast.walk(tree) if isinstance(n, ast.Attribute)}


def _module_got(value: ast.expr) -> str:
    """The module a call like `import_module("wl_core")` hands back, or ''."""
    if isinstance(value, ast.Call) and _callee(value) in MODULE_GETTERS and value.args:
        first = value.args[0]
        if isinstance(first, ast.Constant) and isinstance(first.value, str):
            return first.value
    return ""


def _pure(value: ast.expr) -> bool:
    """Whether building `value` opens nothing: literals, names, and calls of PURE_CALLS or of a class."""
    for node in ast.walk(value):
        if isinstance(node, ast.Call):
            name = _callee(node)
            if name in SPAWNERS or name in PATH_LOADERS:
                return False
            if name not in PURE_CALLS and not name[:1].isupper():
                return False
        elif isinstance(node, ast.Await | ast.Yield | ast.YieldFrom):
            return False
    return True


class Index:
    """Every file of the trees, by path, by basename and by module name."""

    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        self.files: set[str] = set()
        for tree in TREES:
            for folder, dirs, names in os.walk(root / tree):
                dirs[:] = [d for d in dirs if d != "__pycache__"]
                base = pathlib.PurePosixPath(os.path.relpath(folder, root)).as_posix()
                self.files.update("%s/%s" % (base, n) for n in names if not n.endswith(".pyc"))
        self.by_name: dict[str, list[str]] = {}
        self.flat: dict[str, list[str]] = {}
        for rel in sorted(self.files):
            name = rel.rsplit("/", 1)[-1]
            self.by_name.setdefault(name, []).append(rel)
            if rel.startswith(".claude/") and name.endswith(".py"):
                self.flat.setdefault(name[:-3], []).append(rel)
        self.dirs = {posixpath.dirname(rel) for rel in self.files}

    def module(self, dotted: str) -> list[str]:
        """The files importing `dotted` runs: the longest prefix of it that is a module, with every package `__init__.py` on the way."""
        parts = dotted.split(".")
        if parts[0] not in PACKAGES:
            return []
        out: list[str] = []
        at = PACKAGES[parts[0]]
        for part in parts:
            at = "%s/%s" % (at, part)
            if at + ".py" in self.files:
                out.append(at + ".py")
                break
            if at + "/__init__.py" in self.files:
                out.append(at + "/__init__.py")
            elif at not in self.dirs and not any(f.startswith(at + "/") for f in self.files):
                break
        return out

    def flat_module(self, name: str, near: str) -> list[str]:
        """`import name` with a directory of `.claude` (or the importer's own) on sys.path."""
        own = "%s/%s.py" % (posixpath.dirname(near), name)
        found = [own] if own in self.files else []
        if name not in sys.stdlib_module_names:
            found.extend(self.flat.get(name, []))
        return found

    def path_word(self, word: str) -> list[str]:
        """The tree files a path or a file name in a string can mean: equal, or one the tail of the other."""
        word = posixpath.normpath(word.lstrip("/")) if word.strip("/.") else ""
        while word.startswith("../"):
            word = word[3:]
        return [
            rel
            for rel in self.by_name.get(word.rsplit("/", 1)[-1], [])
            if rel == word or rel.endswith("/" + word) or word.endswith("/" + rel)
        ]

    def matching(self, pattern: str) -> list[str]:
        """The tree files whose repo-relative path the pattern (HOLE is any text) matches."""
        rx = re.compile(".*".join(re.escape(p) for p in pattern.split(HOLE)) + r"\Z", re.DOTALL)
        return sorted(rel for rel in self.files if rx.match(rel))


# (file, function) of a load or a listing the reader cannot place, with the reason it reaches no file of the trees beyond the ones already listed. Any other one makes every guard that reaches it wide, and an entry whose site is gone fails test_quality_guard_reach.py.
NAMED_SITES: dict[tuple[str, str], str] = {
    (".claude/hooks/profile/pth_loader.py", "_run"): "loads the recorder AMBIENT names",
    (GUARDS + "/_push_receipts.py", "resolve"): "its modules are the `ci:<module>:<name>` and "
    "`stop:<module>:<name>` strings of the ROWS table, each an edge (MODULE_SPEC)",
    (".claude/hooks/stop/wl_review.py", "_stdlib_has"): "imports a module of "
    "sys.stdlib_module_names and nothing else",
    (".claude/hooks/stop/wl_checks.py", "sibling_repo_roots"): "walks the checkout's own "
    "`private/`, the submodules and the ignored repositories, which is outside the trees",
    (HOOKS + "/git/release_run.py", "package_refusal"): "reads the ctime of each package file, "
    "never its text",
    (".ci/rediacc_ci/quality/trap_registry.py", "run_resolves"): "asks for a module only after no "
    "file of that name was found under `.ci`",
    (".ci/rediacc_ci/quality/trap_registry.py", "loaded_shapes"): "loads SHAPES_DEFAULT, "
    "`trapguard/shapes.py`, or the fixture a test names",
    (".ci/rediacc_ci/quality/deploy_inventory.py", "source_files"): "the inventory gate's scan of "
    "the whole tree. The Stop hook's own run asks for it and no guard suite does: one that did "
    "would open every tracked file, and none of the 72 suites did (strace, 2026-12-22)",
    (".ci/rediacc_ci/quality/gh_retry_reads.py", "corpus"): "the gate's scan of the whole tree. "
    "Guards import the module for `classify`, a function of its arguments",
}


# (file, whole string) of a mention that opens nothing, with the reason. An entry whose string is gone fails test_quality_guard_reach.py.
NAMED_ONLY: dict[tuple[str, str], str] = {
    (GUARDS + "/_harness.py", "dispatch.py"): "the argv label a TimeoutExpired carries; the "
    "dispatcher itself is the path DISPATCH, an edge of its own",
}


class Reader:
    def __init__(self, index: Index) -> None:
        self.index = index
        self.parsed: dict[str, File] = {}
        self.unparsed: dict[str, str] = {}
        # The units any root reaches; only their calls bind a parameter.
        self.counted: set[Unit] = set()
        self.callers: dict[str, list[tuple[File, ast.Call, Scope]]] = {}
        self.referenced: dict[str, set[str]] = {}
        # Module constant -> the files that bind it.
        self.constants: dict[str, list[File]] = {}
        # Dynamic sites that asked no caller, by the id of the call.
        self.settled: set[int] = set()
        self.contexts = 0
        self.open_sites = False
        self.nowhere = File("")
        # Unknown sites that NAMED_SITES excused, so a test can tell a stale entry.
        self.excused: set[tuple[str, str]] = set()
        # The hooks git runs from GIT_HOOKS: the files there with no suffix.
        self.git_hooks = {
            rel
            for rel in index.files
            if posixpath.dirname(rel) == GIT_HOOKS and "." not in rel.rsplit("/", 1)[-1]
        }
        self.stems: set[str] = {
            name[:-3]
            for rel in index.files
            if posixpath.dirname(rel) == GUARDS
            and (name := rel.rsplit("/", 1)[-1]).endswith(".py")
            and name.startswith(("block_", "warn_", "require_"))
        }

    # ---- one file -------------------------------------------------------------------------

    def parse(self, rel: str) -> File:
        """Read `rel` once, and fill what each of its units reaches by name; its dynamic sites come later (`resolve`)."""
        if rel in self.parsed:
            return self.parsed[rel]
        file = File(rel)
        self.parsed[rel] = file
        data = (self.index.root / rel).read_bytes()
        # A shebang hook (git/pre-push) is Python with no suffix; anything else opens nothing the reader can name.
        if not rel.endswith(".py") and not re.match(rb"#!.*python", data):
            return file
        try:
            tree = ast.parse(data)
        except (SyntaxError, ValueError, RecursionError) as exc:
            self.unparsed[rel] = str(exc)
            file.units.append(
                Unit(file, (), always=True, wide={"%s does not parse: %s" % (rel, exc)})
            )
            return file
        _Collector(file).visit(tree)
        for name in file.refs:
            self.referenced.setdefault(name, set()).add(rel)
        for unit in file.units:
            for name in unit.names:
                file.by_name.setdefault(name, []).append(unit)
        for unit in file.units:
            unit.sites = [c for c in unit.calls if self._is_site(c[0], file)]
            if unit.const:
                self.constants.setdefault(unit.names[0], []).append(file)
            if unit.owner is not None:
                file.methods.setdefault(unit.owner, []).append(unit)
            for call, scope in unit.calls:
                self.callers.setdefault(_callee(call), []).append((file, call, scope))
            self._fill(file, unit)
        return file

    def _fill(self, file: File, unit: Unit) -> None:
        rel = file.rel
        for node in unit.imports:
            unit.imported.update(self._static_import(file, node))
        for text in unit.strings:
            unit.leaves.update(self._string(file, text))
            if text in self.stems and rel not in REGISTRY:
                unit.imported.add("%s/%s.py" % (GUARDS, text))
            spec = MODULE_SPEC.match(text)
            if spec and spec[1] == "guard":
                # `guard:<name>`: a name of the guard module a _push_receipts row stands for.
                unit.loose.add(spec[2])
            if spec:
                for path in self._exact_module(file, spec[1]):
                    unit.imported.add(path)
                    unit.targets.add((path, spec[2]))
            if "import " in text:
                unit.imported.update(self._program_imports(file, text))
                unit.loose.update(_program_names(text))
        for expr, scope in unit.paths:
            unit.leaves.update(self._path_expr(file, expr, scope))
        # git runs the hooks of the directory a suite points it at.
        hooked = any(t.rstrip("/").endswith(GIT_HOOKS) for t in unit.strings)
        if hooked or not unit.leaves.isdisjoint(self.git_hooks):
            unit.run.update(self.git_hooks)
        if posixpath.dirname(rel) in (GUARDS, CASES):
            unit.leaves.update(self._mentioned(unit))
        if rel not in REGISTRY and self._runs_chains(unit):
            unit.imported.update("%s/%s.py" % (GUARDS, stem) for stem in self.stems)
        for name in unit.uses:
            if file.star and not file.named(name):
                unit.loose.add(name)
            unit.targets.add((rel, name))
        for base, attr in unit.attrs:
            self._attr_target(file, unit, base, attr)
        for call, _scope in unit.calls:
            if _callee(call) in NAMESPACE_READERS:
                unit.whole.add(rel)
                for arg in call.args:
                    if isinstance(arg, ast.Name) and arg.id in file.aliases:
                        unit.whole.update(self._module_files(file, file.aliases[arg.id])[-1:])
        if ("", "__dict__") in unit.attrs or any(a == "__dict__" for _b, a in unit.attrs):
            unit.whole.add(rel)

    def _attr_target(self, file: File, unit: Unit, base: str, attr: str) -> None:
        """What `base.attr` makes count: that name of the module `base` stands for, of this file for `self`, of every loaded file when the receiver is unknown, and nothing for a module outside the trees."""
        if base in ("self", "cls") and file.named(attr):
            unit.targets.add((file.rel, attr))
            return
        if base in file.aliases and base not in file.bound:
            dotted = self._absolute_name(file, file.aliases[base])
            exact = self._exact_module(file, dotted)
            if exact:
                unit.targets.update((rel, attr) for rel in exact)
                return
            top = dotted.split(".")[0]
            if top in sys.stdlib_module_names and not self.index.flat_module(top, file.rel):
                return
        if base in file.getters and base not in file.bound and base not in file.aliases:
            unit.got.extend((call, scope, attr) for call, scope in file.getters[base])
            return
        if attr in DATA_METHODS:
            unit.methods.add(attr)
        else:
            unit.loose.add(attr)

    def _absolute_name(self, file: File, dotted: str) -> str:
        if not dotted.startswith("."):
            return dotted
        level = len(dotted) - len(dotted.lstrip("."))
        return self._absolute(file.rel, level, dotted.lstrip("."))

    def _exact_module(self, file: File, dotted: str) -> list[str]:
        """The files `dotted` names when it is a module itself, not a name inside one."""
        parts = dotted.split(".")
        if parts[0] in PACKAGES:
            base = "%s/%s" % (PACKAGES[parts[0]], "/".join(parts))
            return [r for r in (base + ".py", base + "/__init__.py") if r in self.index.files]
        return self.index.flat_module(dotted, file.rel) if len(parts) == 1 else []

    def _absolute(self, rel: str, level: int, module: str) -> str:
        """The dotted name of a relative import made in `rel`."""
        base = rel.rsplit("/", level)[0]
        for package, parent in PACKAGES.items():
            if (base + "/").startswith("%s/%s/" % (parent, package)):
                dotted = base[len(parent) + 1 :].replace("/", ".")
                return "%s.%s" % (dotted, module) if module else dotted
        return module

    def _static_import(self, file: File, node: ast.Import | ast.ImportFrom) -> Iterator[str]:
        if isinstance(node, ast.Import):
            names = [(alias.name, "") for alias in node.names]
        else:
            base = node.module or ""
            if node.level:
                base = self._absolute(file.rel, node.level, base)
            names = [(base, alias.name) for alias in node.names]
        for module, attr in names:
            yield from self._module_name(file.rel, module, attr)

    def _module_name(self, near: str, module: str, attr: str = "") -> Iterator[str]:
        if module.split(".", maxsplit=1)[0] in PACKAGES:
            yield from self.index.module("%s.%s" % (module, attr) if attr else module)
        elif module:
            yield from self.index.flat_module(module.split(".", maxsplit=1)[0], near)

    def _module_files(self, file: File, dotted: str) -> list[str]:
        return list(self._module_name(file.rel, self._absolute_name(file, dotted)))

    def _string(self, file: File, text: str) -> Iterator[str]:
        """The files a whole string names. They are read there; one that is run or imported is so by the spawn or the load it is handed to (`_commands`, `_load`)."""
        whole = text.strip()
        if (file.rel, text) in NAMED_ONLY:
            return
        if PATH_WORD.fullmatch(whole):
            yield from self.index.path_word(whole)
        elif DOTTED.fullmatch(whole):
            yield from self.index.module(whole)
        elif WL_WORD.fullmatch(whole):
            yield from self.index.flat.get(whole, [])

    def _program_imports(self, file: File, text: str) -> Iterator[str]:
        for module, attrs in CODE_IMPORT.findall(text):
            for attr in attrs.split(",") if attrs else [""]:
                yield from self._module_name(file.rel, module, attr.strip().split(" ")[0])

    def _program(self, dotted: str) -> list[str]:
        """The files `python3 -m <dotted>` runs: the module, and a package's `__main__`."""
        found = self.index.module(dotted)
        if found and found[-1].endswith("/__init__.py"):
            main = found[-1].replace("/__init__.py", "/__main__.py")
            found += [main] if main in self.index.files else []
        return found

    @staticmethod
    def _tree_mentions(text: str) -> bool:
        return "/" in text or ".py" in text or "rediacc_" in text

    def _mentioned(self, unit: Unit) -> set[str]:
        """The files a guard, a suite or a case table names anywhere in a string: a payload command names a script, and the guard reads that script's text to judge it."""
        out: set[str] = set()
        for text in filter(self._tree_mentions, unit.texts):
            for word in PATH_WORD.findall(text):
                out.update(self.index.path_word(word))
            for dotted in DOTTED.findall(text):
                out.update(self.index.module(dotted))
        return out

    def _path_expr(self, file: File, expr: ast.expr, scope: Scope) -> Iterator[str]:
        """A path expression reaches the exact file when it starts at `__file__`, else every file its known tail names; its string parts one by one when it depends on a parameter."""
        try:
            values = self.values(Thunk(expr, file, scope, {}))
        except NeedParamError:
            values = {HOLE}
        for value in values:
            tail = _tail(value)
            if value.lstrip(ROOTED).endswith(GIT_HOOKS):
                yield from self.git_hooks
                continue
            if HOLE not in tail:
                yield from self._path_targets(value, file) or ()
                continue
            folder = posixpath.dirname(value)
            if folder.startswith(ROOTED) and HOLE not in folder and tail.endswith(".py"):
                yield from self._in_folder(posixpath.normpath(folder[1:]), tail)
                continue
            for node in ast.walk(expr):
                if isinstance(node, ast.Constant) and isinstance(node.value, str):
                    yield from self._string(file, node.value)

    def _in_folder(self, folder: str, tail: str) -> list[str]:
        """The files directly in `folder` whose name `tail` (a glob; HOLE is any text) matches."""
        rx = _glob_rx("", "%s/%s" % (folder, tail))
        return [f for f in self.index.files if posixpath.dirname(f) == folder and rx.match(f)]

    @staticmethod
    def _runs_chains(unit: Unit) -> bool:
        listed = "--list" in unit.texts and any("dispatch" in t.lower() for t in unit.uses)
        return (
            listed
            or any(CHAIN_MARKERS.search(t) for t in unit.texts)
            or any(CHAIN_MARKERS.fullmatch(n) for n in unit.uses)
            or any(
                CHAIN_MARKERS.fullmatch(attr)
                or (base.lower() == "guards" and attr in ("modules", "stems"))
                for base, attr in unit.attrs
            )
        )

    # ---- values ---------------------------------------------------------------------------

    def values(self, t: Thunk, depth: int = 0) -> set[str]:
        """Every string `t` can be, HOLE for an unknown part. Raises NeedParamError for an unbound parameter."""
        if t.expr is None or depth > MAX_DEPTH:
            return {HOLE}
        got = self._values(t.expr, t, depth + 1)
        return got if 0 < len(got) <= MAX_VALUES else {HOLE}

    def _at(self, expr: ast.expr, t: Thunk) -> Thunk:
        return Thunk(expr, t.file, t.scope, t.env)

    def _product(self, parts: list[set[str]]) -> set[str]:
        out = {""}
        for part in parts:
            out = {a + b for a in out for b in part}
            if len(out) > MAX_VALUES:
                return {HOLE}
        return out

    def _values(self, e: ast.expr, t: Thunk, depth: int) -> set[str]:
        def sub(x: ast.expr) -> set[str]:
            return self.values(self._at(x, t), depth)

        if isinstance(e, ast.Constant):
            return {str(e.value)} if isinstance(e.value, str | int) else {HOLE}
        if isinstance(e, ast.JoinedStr):
            return self._product([sub(v) for v in e.values])
        if isinstance(e, ast.FormattedValue):
            return sub(e.value)
        if isinstance(e, ast.IfExp):
            return sub(e.body) | sub(e.orelse)
        if isinstance(e, ast.BoolOp):
            return set().union(*(sub(v) for v in e.values))
        if isinstance(e, ast.NamedExpr | ast.Starred):
            return sub(e.value)
        if isinstance(e, ast.BinOp):
            if isinstance(e.op, ast.Add):
                return self._product([sub(e.left), sub(e.right)])
            if isinstance(e.op, ast.Div):
                return _join(sub(e.left), sub(e.right))
            if isinstance(e.op, ast.Mod):
                return self._percent(e, sub)
            return {HOLE}
        if isinstance(e, ast.Name):
            return self._name(e.id, t, depth)
        if isinstance(e, ast.Attribute):
            return self._attribute(e, t, depth, sub)
        if isinstance(e, ast.Subscript):
            if isinstance(e.value, ast.Attribute) and e.value.attr == "parents":
                n = e.slice.value if isinstance(e.slice, ast.Constant) else None
                if isinstance(n, int) and n >= 0:
                    return {_up(v, n + 1) for v in sub(e.value.value)}
            return {HOLE}
        if isinstance(e, ast.Call):
            return self._call_value(e, t, depth, sub)
        return {HOLE}

    def _percent(self, e: ast.BinOp, sub: Callable[[ast.expr], set[str]]) -> set[str]:
        args = e.right.elts if isinstance(e.right, ast.Tuple) else [e.right]
        if isinstance(e.right, ast.Dict):
            args = []
        out: set[str] = set()
        for template in sub(e.left):
            pieces = re.split(r"%(?:\(\w+\))?[-#0 +]*[\d.*]*([a-zA-Z%])", template)
            parts: list[set[str]] = []
            taken = 0
            for i, piece in enumerate(pieces):
                if i % 2 == 0:
                    parts.append({piece})
                elif piece == "%":
                    parts.append({"%"})
                else:
                    parts.append(sub(args[taken]) if taken < len(args) else {HOLE})
                    taken += 1
            out |= self._product(parts)
        return out

    def _attribute(
        self, e: ast.Attribute, t: Thunk, depth: int, sub: Callable[[ast.expr], set[str]]
    ) -> set[str]:
        if e.attr == "parent":
            return {_up(v, 1) for v in sub(e.value)}
        if e.attr in ("name", "stem"):
            names = {_tail(v) for v in sub(e.value)}
            return {n.rsplit(".", 1)[0] if e.attr == "stem" else n for n in names}
        if isinstance(e.value, ast.Name):
            holder = t.file.aliases.get(e.value.id)
            if holder is not None and e.value.id not in t.file.bound:
                return self._constant_of(t.file, holder, e.attr, depth)
        if e.attr.isupper():
            # `G.TRIGGER_MOD` off a module loaded by path: the constant of that name in every file that has one.
            owners = self.constants.get(e.attr, [])
            found = [
                self._name(e.attr, Thunk(None, file, file.top, {}), depth + 1) for file in owners
            ]
            return set().union(*found) if found else {HOLE}
        return {HOLE}

    def _constant_of(self, near: File, dotted: str, name: str, depth: int) -> set[str]:
        """A module-level constant of another tree module."""
        if dotted.startswith("."):
            level = len(dotted) - len(dotted.lstrip("."))
            dotted = self._absolute(near.rel, level, dotted.lstrip("."))
        files = list(self._module_name(near.rel, dotted))
        rel = files[-1] if files else ""
        if rel not in self.parsed or self.parsed[rel].top is None:
            return {HOLE}
        file = self.parsed[rel]
        if file.top is None or name not in file.top.binds:
            return {HOLE}
        return self._name(name, Thunk(None, file, file.top, {}), depth + 1)

    def _call_value(
        self, e: ast.Call, t: Thunk, depth: int, sub: Callable[[ast.expr], set[str]]
    ) -> set[str]:
        name = _callee(e)
        args: list[ast.expr] = []
        for arg in e.args:
            # `joinpath(*REL)` over a tuple literal of this module is its items.
            star = arg.value if isinstance(arg, ast.Starred) else None
            items = self._elements(self._at(star, t), depth) if star is not None else []
            args.extend(i.expr or arg for i in items) if star is not None else args.append(arg)
        full = not any(isinstance(a, ast.Starred) for a in args)
        if name in ("str", "fspath", "Path", "PurePath", "PurePosixPath", "join") and full and args:
            if name == "join" and not _is_os_path(e.func):
                return {HOLE}
            out = sub(args[0])
            for arg in args[1:]:
                out = _join(out, sub(arg))
            return out
        if name in ("realpath", "abspath", "normpath") and args:
            return sub(args[0])
        if name == "dirname" and args:
            return {_up(v, 1) for v in sub(args[0])}
        if name == "basename" and args:
            return {_tail(v) for v in sub(args[0])}
        if isinstance(e.func, ast.Attribute):
            recv = e.func.value
            if name in ("resolve", "absolute", "expanduser", "as_posix", "strip", "rstrip"):
                return sub(recv)
            if name == "joinpath" and full:
                out = sub(recv)
                for arg in args:
                    out = _join(out, sub(arg))
                return out
            if name == "with_name" and args:
                return _join({_up(v, 1) for v in sub(recv)}, sub(args[0]))
            if name == "with_suffix" and args:
                stems = {v if HOLE in _tail(v) else v.rsplit(".", 1)[0] for v in sub(recv)}
                return self._product([stems, sub(args[0])])
            if name == "format":
                return {re.sub(r"\{[^{}]*\}", HOLE, v) for v in sub(recv)}
        return self._returned(e, t, depth)

    def _returned(self, e: ast.Call, t: Thunk, depth: int) -> set[str]:
        """The value of a call of a function of the same file with one `return`."""
        if not isinstance(e.func, ast.Name):
            return {HOLE}
        funcs = t.file.funcs.get(e.func.id, [])
        if len(funcs) != 1 or isinstance(funcs[0].node, ast.Lambda):
            return {HOLE}
        func = funcs[0]
        returns = [n for n in ast.walk(func.node) if isinstance(n, ast.Return)]
        if len(returns) != 1 or returns[0].value is None:
            return {HOLE}
        scope = func.scope
        env = {**t.env, id(func): self._bindings(func, e, t)}
        return self.values(Thunk(returns[0].value, t.file, scope, env), depth)

    def _name(self, name: str, t: Thunk, depth: int) -> set[str]:
        if name == "__file__":
            return {ROOTED + t.file.rel}
        scope = t.scope
        while scope is not None:
            if name in scope.binds:
                out: set[str] = set()
                for how, value in scope.binds[name]:
                    at = Thunk(value, t.file, scope, t.env)
                    if how == "value":
                        out |= self.values(at, depth)
                    elif how.startswith("each"):
                        index = [int(p) for p in how.split(".")[1:]]
                        for item in self._elements(at, depth):
                            out |= self.values(_pick(item, index), depth)
                    else:
                        out |= self.values(_pick(at, [int(p) for p in how.split(".")[1:]]), depth)
                return out or {HOLE}
            if scope.func is not None and name in scope.func.params:
                bound = t.env.get(id(scope.func))
                if bound is None:
                    raise NeedParamError(scope.func)
                return self.values(bound[name], depth) if name in bound else {HOLE}
            scope = scope.parent
        holder = t.file.aliases.get(name)
        if holder and "." in holder:
            module, attr = holder.rsplit(".", 1)
            return self._constant_of(t.file, module or ".", attr, depth)
        return {HOLE}

    def _elements(self, t: Thunk, depth: int) -> list[Thunk]:
        """The items of an iterable expression; one unknown item when they cannot be listed."""
        unknown = [Thunk(None, t.file, t.scope, t.env)]
        e = t.expr
        if depth > MAX_DEPTH or e is None:
            return unknown
        if isinstance(e, ast.Tuple | ast.List | ast.Set):
            out: list[Thunk] = []
            for elt in e.elts:
                if isinstance(elt, ast.Starred):
                    out.extend(self._elements(self._at(elt.value, t), depth + 1))
                else:
                    out.append(self._at(elt, t))
            return out
        if isinstance(e, ast.Dict):
            return [self._at(k, t) for k in e.keys if k is not None]
        if isinstance(e, ast.BinOp) and isinstance(e.op, ast.Add):
            left = self._elements(self._at(e.left, t), depth + 1)
            return left + self._elements(self._at(e.right, t), depth + 1)
        if isinstance(e, ast.Call):
            name = _callee(e)
            if name in ("sorted", "tuple", "list", "set", "frozenset", "reversed") and e.args:
                return self._elements(self._at(e.args[0], t), depth + 1)
            if name == "items" and isinstance(e.func, ast.Attribute):
                holder = self._resolve(self._at(e.func.value, t), depth + 1)
                if isinstance(holder.expr, ast.Dict):
                    pairs = zip(holder.expr.keys, holder.expr.values, strict=True)
                    return [
                        self._at(ast.Tuple([k, v], ast.Load()), holder)
                        for k, v in pairs
                        if k is not None
                    ]
            return unknown
        if isinstance(e, ast.Name):
            got = self._resolve(t, depth + 1)
            if got.expr is not None and got.expr is not e:
                return self._elements(got, depth + 1)
            # Bound more than once (`argv = [...]`, then another): every list it can be.
            scope = t.scope
            while scope is not None and e.id not in scope.binds:
                scope = scope.parent
            binds = scope.binds[e.id] if scope is not None else []
            if len(binds) > 1 and all(how == "value" for how, _value in binds):
                return [
                    item
                    for _how, value in binds
                    for item in self._elements(Thunk(value, t.file, scope, t.env), depth + 1)
                ]
        return unknown

    def _resolve(self, t: Thunk, depth: int) -> Thunk:
        """The one expression a name stands for, or an unknown thunk."""
        e = t.expr
        if not isinstance(e, ast.Name) or depth > MAX_DEPTH:
            return t
        scope = t.scope
        while scope is not None:
            if e.id in scope.binds:
                binds = scope.binds[e.id]
                if len(binds) == 1 and binds[0][0] == "value":
                    return self._resolve(Thunk(binds[0][1], t.file, scope, t.env), depth + 1)
                break
            if scope.func is not None and e.id in scope.func.params:
                bound = t.env.get(id(scope.func))
                if bound is None:
                    raise NeedParamError(scope.func)
                if e.id in bound:
                    return self._resolve(bound[e.id], depth + 1)
                break
            scope = scope.parent
        return Thunk(None, t.file, t.scope, t.env)

    # ---- calls ----------------------------------------------------------------------------

    def _bindings(self, func: Func, call: ast.Call, t: Thunk) -> dict[str, Thunk]:
        """The parameters of `func` as `call`, evaluated at `t`, passes them; a parameter it leaves out takes its default."""
        a = func.node.args
        names = [p.arg for p in [*a.posonlyargs, *a.args]]
        out: dict[str, Thunk] = {}
        home = Thunk(None, func.file, func.file.top, {})
        for name, default in zip(reversed(names), reversed(a.defaults), strict=False):
            out[name] = self._at(default, home)
        for param, kw_default in zip(a.kwonlyargs, a.kw_defaults, strict=True):
            if kw_default is not None:
                out[param.arg] = self._at(kw_default, home)
        if names[:1] in (["self"], ["cls"]) and isinstance(call.func, ast.Attribute):
            names = names[1:]
        for i, arg in enumerate(call.args):
            if isinstance(arg, ast.Starred):
                for name in names[i:]:
                    out[name] = Thunk(None, t.file, t.scope, t.env)
                break
            if i < len(names):
                out[names[i]] = self._at(arg, t)
        for keyword in call.keywords:
            if keyword.arg is not None:
                out[keyword.arg] = self._at(keyword.value, t)
        return out

    def _may_call(self, func: Func, file: File, call: ast.Call) -> bool:
        """Whether `call`, in `file`, by its name can be a call of `func`."""
        target = call.func
        if isinstance(target, ast.Name):
            if target.id in file.funcs:
                return file is func.file
            holder = file.aliases.get(target.id, "")
            return func.file.rel in self._held(file, holder) or not holder
        if isinstance(target, ast.Attribute) and isinstance(target.value, ast.Name):
            bound = file.aliases.get(target.value.id)
            if bound is not None:
                return func.file.rel in self._held(file, bound)
        return True

    def _held(self, file: File, dotted: str) -> list[str]:
        if dotted.startswith("."):
            level = len(dotted) - len(dotted.lstrip("."))
            dotted = self._absolute(file.rel, level, dotted.lstrip("."))
        return list(self._module_name(file.rel, dotted))

    def _calls_of(self, func: Func) -> list[tuple[File, ast.Call, Scope]]:
        """The calls of `func` by its name, from the units some guard reaches."""
        return [
            c
            for c in self.callers.get(func.name, [])
            if c[2].unit in self.counted and self._may_call(func, c[0], c[1])
        ]

    def evaluate(
        self, t: Thunk, run: Callable[[Thunk], object], seen: tuple[int, ...] = ()
    ) -> Iterator[tuple[Unit, object]]:
        """`run(t)` for every way its open parameters are passed, each with the unit whose text settled it."""
        here = t.scope.unit if t.scope is not None else t.file.units[0]
        try:
            yield here, run(t)
        except NeedParamError as need:
            func = need.func
            self.open_sites = True
            if id(func) in seen or len(seen) > 6:
                yield func.unit, self._unbound(t, run)
                return
            if func.file.rel in self.referenced.get(func.name, set()) or func.name == "<lambda>":
                # Handed on as a value: a call this reader never sees can pass anything.
                yield func.unit, self._unbound(t, run)
            for file, call, scope in self._calls_of(func):
                self.contexts += 1
                if self.contexts > MAX_CONTEXTS:
                    yield func.unit, self._unbound(t, run)
                    return
                caller = Thunk(None, file, scope, {})
                yield from self.evaluate(caller, self._bound(t, run, func, call), (*seen, id(func)))

    def _bound(
        self, t: Thunk, run: Callable[[Thunk], object], func: Func, call: ast.Call
    ) -> Callable[[Thunk], object]:
        """`run(t)` with `func`'s parameters as `call`, evaluated where it is written, passes them."""

        def bound(at: Thunk) -> object:
            env = {**t.env, **at.env, id(func): self._bindings(func, call, at)}
            return run(Thunk(t.expr, t.file, t.scope, env))

        return bound

    @staticmethod
    def _unbound(t: Thunk, run: Callable[[Thunk], object]) -> object:
        """`run(t)` with every parameter it needs unknown, so the literal part of the value still counts."""
        env = dict(t.env)
        while True:
            try:
                return run(Thunk(t.expr, t.file, t.scope, env))
            except NeedParamError as need:
                env[id(need.func)] = {}

    @staticmethod
    def _is_site(call: ast.Call, file: File) -> bool:
        name = _callee(call)
        return (
            name in MODULE_LOADERS
            or name in PATH_LOADERS
            or name in LISTERS
            or name == "getattr"
            or (name in SPAWNERS and _spawns(call, file))
            or _git_listing(call)
        )

    # ---- dynamic sites --------------------------------------------------------------------

    def dynamic(self, unit: Unit) -> None:
        """Follow every dynamic load, spawn and listing written in `unit`."""
        for call, scope, attr in unit.got:
            if not call.args:
                continue
            t = Thunk(call.args[0], unit.file, scope, {})
            self.contexts = 0
            for asked, got in self.evaluate(t, self.values):
                for value in got if isinstance(got, set) else ():
                    if HOLE not in value:
                        # Read where the module was asked for, so only that module's own name counts.
                        asked.targets.update(
                            (rel, attr) for rel in self._exact_module(unit.file, value)
                        )
        for call, scope in unit.sites:
            if id(call) in self.settled:
                continue
            name = _callee(call)
            t = Thunk(None, unit.file, scope, {})
            where = "%s:%d" % (unit.file.rel, call.lineno)
            self.contexts = 0
            self.open_sites = False
            if name in MODULE_LOADERS:
                self._load(call, t, where, self._module_targets, 0, "name")
            elif name in PATH_LOADERS:
                self._load(call, t, where, self._path_targets, PATH_LOADERS[name], "location")
            elif name == "getattr" and len(call.args) > 1:
                self._attribute_read(call, t)
            elif name in SPAWNERS and _spawns(call, unit.file):
                self._commands(call, t)
            elif name in LISTERS:
                self._listing(call, t, where)
            if _git_listing(call):
                self._git_listing(call, t, where)
            if not self.open_sites:
                # It asked no caller, so no later caller can change its answer.
                self.settled.add(id(call))

    def _attribute_read(self, call: ast.Call, t: Thunk) -> None:
        """`getattr(x, "name")` names `name`; one whose name cannot be told names every identifier its own unit holds as a string, and the known part of a composed one every name of its file it can be (`"check_" + kind`)."""
        for unit, got in self.evaluate(self._at(call.args[1], t), self.values):
            for name in got if isinstance(got, set) else {HOLE}:
                if HOLE not in name:
                    unit.loose.add(name)
                    continue
                rx = _glob_rx("", name)
                here = t.scope.unit.strings if t.scope is not None else set()
                held = {x for x in here if x.isidentifier()}
                known = name.strip(HOLE)
                named = {n for u in t.file.units for n in u.names} if known else set()
                unit.loose.update(x for x in held | named if rx.match(x))

    def _commands(self, call: ast.Call, t: Thunk) -> None:
        """The files the words handed to a process run: a script, a module after `-m`, the commands of a shell string. An argument that cannot be read stands for every file its own unit names."""
        for arg in call.args:
            for unit, got in self.evaluate(self._at(arg, t), self._argv):
                for text in got if isinstance(got, set) else {HOLE}:
                    if text.strip(HOLE + "/ "):
                        unit.run.update(self._run_by(text))
                    elif t.scope is not None:
                        t.scope.unit.run.update(self._own_files(t.scope.unit))

    def _argv(self, t: Thunk) -> object:
        """The words of an argv expression, or of a command string."""
        e = t.expr.value if isinstance(t.expr, ast.Starred) else t.expr
        out: set[str] = set()
        for item in self._elements(self._at(e, t), 0) if e is not None else [t]:
            out |= self.values(t if item.expr is None else item)
        return out

    def _run_by(self, text: str) -> list[str]:
        whole = text.strip()
        if DOTTED.fullmatch(whole):
            return self._program(whole)
        if whole.startswith(ROOTED) or PATH_WORD.fullmatch(whole.rsplit(HOLE, 1)[-1].lstrip("/")):
            return self._path_targets(whole, self.nowhere) or []
        out: list[str] = []
        for operand, direct in SHELL_RUN.findall(text):
            name = operand or direct
            dotted = DOTTED.fullmatch(name)
            out += self._program(name) if dotted else self.index.path_word(name)
        return out

    def _own_files(self, unit: Unit) -> set[str]:
        """The `.py` files `unit` names itself, or through a constant of its file."""
        consts = [c for name in unit.uses for c in unit.file.named(name) if c.const]
        out: set[str] = set()
        for part in [unit, *consts]:
            for text in part.strings:
                out.update(self._string(unit.file, text))
            for expr, scope in part.paths:
                out.update(self._path_expr(unit.file, expr, scope))
        return {rel for rel in out if rel.endswith(".py")}

    def _load(
        self,
        call: ast.Call,
        t: Thunk,
        where: str,
        targets: Callable[[str, File], list[str] | None],
        position: int,
        keyword: str,
    ) -> None:
        expr = call.args[position] if len(call.args) > position else None
        for kw in call.keywords:
            if kw.arg in (keyword, "path_name", "mod_name", "path"):
                expr = kw.value
        if expr is None or isinstance(expr, ast.Starred):
            return
        shown = " ".join(ast.unparse(call).split())[:90]
        for unit, got in self.evaluate(self._at(expr, t), self.values):
            for value in got if isinstance(got, set) else {HOLE}:
                found = targets(value, t.file)
                if found is not None:
                    into = unit.run if _callee(call).startswith("run_") else unit.imported
                    into.update(found)
                elif not self._excused(t, unit):
                    unit.wide.add("%s loads a module the reader cannot name: %s" % (where, shown))

    def _git_listing(self, call: ast.Call, t: Thunk, where: str) -> None:
        """`git ls-files` over this checkout yields every file of the trees, for the code to open. One over another repository, which is what a guard asks about its payload's, does not."""
        words = _words(call)
        homes = [k.value for k in call.keywords if k.arg == "cwd"]
        for i, word in enumerate(words[:-1]):
            if isinstance(word, ast.Constant) and word.value == "-C":
                homes.append(words[i + 1])
        last = words[-1]
        if not (isinstance(last, ast.Constant) and last.value in ("ls-files", "ls-tree", "-z")):
            return
        for home in homes:
            try:
                here = any(
                    v.startswith(ROOTED) and posixpath.normpath("./" + v[1:]) == "."
                    for v in self.values(self._at(home, t))
                )
            except NeedParamError:
                here = False
            if here and not self._excused(t) and t.scope is not None:
                t.scope.unit.wide.add("%s lists every tracked file of this checkout" % where)

    def _excused(self, t: Thunk, unit: Unit | None = None) -> bool:
        """Whether NAMED_SITES names the function the site is written in, or the unit whose value it could not read."""
        keys = {(t.file.rel, _enclosing(t.scope))}
        if unit is not None:
            keys.update((unit.file.rel, name) for name in unit.names)
        named = keys & NAMED_SITES.keys()
        self.excused |= named
        return bool(named)

    def _module_targets(self, value: str, file: File) -> list[str] | None:
        """The files a module name reaches; None when the known part names no package."""
        if HOLE not in value:
            return list(self._module_name(file.rel, value))
        known = value.split(HOLE, 1)[0]
        if known in ("rediacc_hooks.guards.", "rediacc_hooks.tests.guard_cases."):
            # The stem is a string its holder reaches already, or a whole-chain run (`_runs_chains`).
            return []
        if known.split(".")[0] in PACKAGES and "." in known:
            package = known.split(".")[0]
            tail = value[len(package) :].replace(".", "/")
            return self.index.matching("%s/%s%s.py" % (PACKAGES[package], package, tail))
        if len(known) >= 3:
            rx = _glob_rx("", value)
            return [rel for name, rels in self.index.flat.items() if rx.match(name) for rel in rels]
        return None

    def _path_targets(self, value: str, _file: File) -> list[str] | None:
        """The files a script path reaches; None when its last part is unknown."""
        if value.startswith(ROOTED):
            rel = posixpath.normpath(value[1:])
            if HOLE not in rel:
                return [rel] if rel in self.index.files else []
            if rel.split(HOLE, 1)[0].strip("./"):
                return self.index.matching(rel)
        tail = _tail(value)
        if HOLE not in tail:
            known = value.rsplit(HOLE, 1)[-1] if HOLE in value else value
            return self.index.path_word(known.lstrip(ROOTED) or tail)
        if len(tail.replace(HOLE, "").removesuffix(".py")) >= 3:
            rx = _glob_rx("", tail)
            return [
                rel for name, rels in self.index.by_name.items() if rx.match(name) for rel in rels
            ]
        return None

    def _listing(self, call: ast.Call, t: Thunk, where: str) -> None:
        name = _callee(call)
        root, pattern = _listing_parts(call, t.file)
        if root is None and pattern is None:
            return

        def run(at: Thunk) -> object:
            roots = self.values(self._at(root, at)) if root is not None else {""}
            patterns = self.values(self._at(pattern, at)) if pattern is not None else {"*"}
            return {(r, p) for r in roots for p in patterns}

        for unit, got in self.evaluate(t, run):
            for folder, glob in got if isinstance(got, set) else {(HOLE, HOLE)}:
                path = glob if folder == "" else "%s/%s" % (folder, glob)
                why = self._listed(unit, path, recursive=name in RECURSIVE)
                if why and not self._excused(t, unit):
                    unit.wide.add("%s %s" % (where, why))

    def _listed(self, unit: Unit, path: str, *, recursive: bool) -> str:
        """Add the files a listing of `path` yields to `unit`, or say why they cannot be told."""
        last = _tail(path)
        if HOLE not in last and not _can_be_py(last):
            return ""
        directory = posixpath.dirname(path)
        shown = path.replace(HOLE, "?").replace(ROOTED, "<repo>/")
        if directory.startswith(ROOTED) and HOLE not in directory:
            rel = posixpath.normpath(directory[1:].strip("/") or ".")
            recursive = recursive or "**" in rel
            stem = rel.split("*", 1)[0].rstrip("/") if "*" in rel else rel
            over = [x for x in TREES if _within(stem, x) or (recursive and _within(x, stem))]
            if not over or (rel in (GUARDS, CASES) and not recursive):
                # A change to a file of those two directories is placed before the reach is read (scopeGuards rules 2 to 5).
                return ""
            if recursive or "*" in rel:
                return "walks a shared tree: %s" % shown
            unit.leaves.update(self._in_folder(rel, last))
            return ""
        if not self._can_be_shared(directory, recursive=recursive):
            return ""
        if directory.strip(HOLE + "/.") and not recursive:
            # Its known end is a directory of the trees: whatever the root, those files are what it can yield.
            rx = _glob_rx("(?:.*/)?", directory.strip("/" + HOLE) + "/" + last)
            unit.leaves.update(f for f in self.index.files if rx.match(f))
            return ""
        if not recursive and ".py" in last and len(last.split("*", 1)[0].strip(HOLE)) >= 3:
            # `wl_*.py` in a directory nothing names: whichever it is, only files of that name.
            rx = _glob_rx("(?:.*/)?", last)
            unit.leaves.update(f for f in self.index.files if rx.match(f))
            return ""
        if directory.strip(HOLE + "/.") or ".py" in last:
            return "lists a directory the reader cannot name: %s" % shown
        return ""

    def _can_be_shared(self, directory: str, *, recursive: bool) -> bool:
        """Whether a directory with an unknown part can be one of the trees': its known end must be the end of one of theirs (of an ancestor's too, for a walk)."""
        if HOLE not in directory:
            path = directory.lstrip(ROOTED)
            if path.startswith("/"):
                return path.startswith(str(self.index.root))
        rx = _glob_rx("(?:.*/)?", directory.rstrip("/"))
        base = "/" + str(self.index.root).strip("/") + "/"
        dirs = set(self.index.dirs)
        if recursive:
            dirs.update(str(up) for tree in TREES for up in pathlib.PurePosixPath(tree).parents)
        return any(rx.match(posixpath.normpath(base + d)) for d in dirs)

    # ---- closure --------------------------------------------------------------------------

    def resolve(self, roots: Iterable[str]) -> None:
        """Parse everything `roots` reach together and follow the dynamic sites of the units that count, until neither adds anything."""
        roots = list(roots)
        asked: set[Unit] = set()
        size = -1
        while True:
            self.counted = Walk(self, roots).units
            fresh = self.counted - asked
            # A unit is asked as soon as it counts, and all of them once more when nothing new does: a caller found late can pass a new value.
            for unit in sorted(fresh or self.counted, key=lambda u: u.order):
                self.dynamic(unit)
            asked |= fresh
            now = sum(u.size() for u in self.counted)
            if not fresh and now == size:
                return
            size = now if not fresh else -1


class Walk:
    """What one set of root files reaches: `files` (loaded or read), `units` that count, `wide` reasons."""

    def __init__(self, reader: Reader, roots: Iterable[str]) -> None:
        self.reader = reader
        self.units: set[Unit] = set()
        self.loaded: dict[str, bool] = {}
        self.leaves: set[str] = set()
        self.whole: set[str] = set()
        self.loose: set[str] = set()
        self.methods: set[str] = set()
        self.wanted: set[tuple[str, str]] = set()
        # Units of loaded files that do not count yet, by name.
        self.waiting: dict[str, list[Unit]] = {}
        self.todo: list[Unit] = []
        for rel in roots:
            self.load(rel, main=True)
            if posixpath.dirname(rel) == GUARDS:
                # The dispatcher's entry point, whoever starts it.
                self._want(rel, "run")
        while self.todo:
            self._follow(self.todo.pop())

    def load(self, rel: str, *, main: bool) -> None:
        was = self.loaded.get(rel)
        if was is not None and (was or not main):
            return
        self.loaded[rel] = main
        for unit in self.reader.parse(rel).units:
            if unit.always or (main and unit.main) or rel in self.whole:
                self._count(unit)
            elif was is None:
                for name in unit.names:
                    self.waiting.setdefault(name, []).append(unit)
                if self._named(rel, unit):
                    self._count(unit)

    def _named(self, rel: str, unit: Unit) -> bool:
        """Whether a unit that counts names `unit`; for a method, one of a class that counts too."""
        if unit.owner is not None:
            if unit.owner not in self.units:
                return False
            if unit.hooked or any(n in self.methods for n in unit.names):
                return True
        return any(n in self.loose or (rel, n) in self.wanted for n in unit.names)

    def _count(self, unit: Unit) -> None:
        if unit not in self.units:
            self.units.add(unit)
            self.todo.append(unit)
            for method in unit.file.methods.get(unit, ()):
                if self._named(unit.file.rel, method):
                    self._count(method)

    def _want(self, rel: str, name: str) -> None:
        if (rel, name) in self.wanted:
            return
        self.wanted.add((rel, name))
        file = self.reader.parse(rel)
        named = file.named(name)
        for unit in named if rel in self.loaded else ():
            if self._named(rel, unit):
                self._count(unit)
        if named or name not in file.aliases:
            return
        # A name the file only imports: the unit is in the module it came from.
        dotted = self.reader._absolute_name(file, file.aliases[name])
        module, _dot, attr = dotted.rpartition(".")
        for target in self.reader._exact_module(file, module) if module else ():
            self._want(target, attr)

    def _follow(self, unit: Unit) -> None:
        for rel in unit.imported:
            self.load(rel, main=False)
        for rel in unit.run:
            self.load(rel, main=True)
        self.leaves |= unit.leaves
        for names, known in ((unit.loose, self.loose), (unit.methods, self.methods)):
            for name in names - known:
                known.add(name)
                for waiting in self.waiting.get(name, ()):
                    if self._named(waiting.file.rel, waiting):
                        self._count(waiting)
        for rel, name in unit.targets:
            self._want(rel, name)
        for rel in unit.whole - self.whole:
            self.whole.add(rel)
            if rel in self.loaded:
                for other in self.reader.parse(rel).units:
                    if not other.main:
                        self._count(other)

    @property
    def files(self) -> set[str]:
        return self.loaded.keys() | self.leaves

    @property
    def wide(self) -> list[str]:
        return sorted({why for unit in self.units for why in unit.wide})


def _is_os_path(func: ast.expr) -> bool:
    return isinstance(func, ast.Attribute) and ast.unparse(func.value).endswith("path")


def _spawns(call: ast.Call, file: File) -> bool:
    """Whether a call named like a spawner is one of `subprocess` or `os`. Any other `run` is a function of its own, whose spawn is read there with what its callers pass."""
    func = call.func
    if isinstance(func, ast.Name):
        return file.aliases.get(func.id, "").startswith(("subprocess.", "os."))
    base = func.value if isinstance(func, ast.Attribute) else None
    return isinstance(base, ast.Name) and file.aliases.get(base.id) in ("subprocess", "os")


def _words(call: ast.Call) -> list[ast.expr]:
    """The arguments of a call, a list or tuple among them opened up."""
    return [n for a in call.args for n in (a.elts if isinstance(a, ast.List | ast.Tuple) else [a])]


def _tail(value: str) -> str:
    return value.lstrip(ROOTED).rsplit("/", 1)[-1]


def _up(value: str, n: int) -> str:
    """`value` as a path, `n` components up; an unknown last component leaves an unknown path."""
    for _ in range(n):
        if value.startswith(ROOTED):
            rest = value[1:].rstrip("/")
            if HOLE in rest.rsplit("/", 1)[-1] or rest == "":
                return HOLE
            value = ROOTED + (rest.rsplit("/", 1)[0] if "/" in rest else "")
            continue
        head, slash, last = value.rstrip("/").rpartition("/")
        if not slash or HOLE in last:
            return HOLE
        value = head
    return value


def _join(left: set[str], right: set[str]) -> set[str]:
    out = set()
    for a in left:
        for b in right:
            if b.startswith((ROOTED, "/")):
                out.add(b)
            elif a in (ROOTED, ""):
                out.add(a + b)
            else:
                out.add("%s/%s" % (a.rstrip("/"), b))
    return out


def _pick(t: Thunk, index: list[int]) -> Thunk:
    """Item `index` of a tuple literal; unknown for anything else."""
    e = t.expr
    for i in index:
        if not isinstance(e, ast.Tuple | ast.List) or i >= len(e.elts):
            return Thunk(None, t.file, t.scope, t.env)
        e = e.elts[i]
    return Thunk(e, t.file, t.scope, t.env)


def _within(path: str, tree: str) -> bool:
    return path == tree or path.startswith(tree + "/") or path in (".", "")


def _can_be_py(pattern: str) -> bool:
    """Whether a name the glob `pattern` matches can end in `.py`."""
    literal = re.split(r"[*?\]]", pattern)[-1]
    return literal == "" or ".py".endswith(literal) or literal.endswith(".py")


def _enclosing(scope: Scope | None) -> str:
    while scope is not None:
        if scope.func is not None and scope.func.name != "<lambda>":
            return scope.func.name
        scope = scope.parent
    return "<module>"


def _listing_parts(call: ast.Call, file: File) -> tuple[ast.expr | None, ast.expr | None]:
    """The directory and the pattern of a listing call; (None, None) for a call that is no listing."""
    name = _callee(call)
    first = call.args[0] if call.args else None
    over = {k.arg: k.value for k in call.keywords}
    func = call.func
    holder = ""
    if isinstance(func, ast.Name):
        holder = file.aliases.get(func.id, "")
        if "." not in holder:
            return None, None
        module = holder.rsplit(".", 1)[0]
    elif isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name):
        module = file.aliases.get(func.value.id, "")
    else:
        module = ""
    if name in ("glob", "iglob", "rglob", "iterdir") and module != "glob":
        if module == "ast" or not isinstance(func, ast.Attribute):
            return None, None
        return func.value, first
    if name in ("glob", "iglob"):
        return over.get("root_dir"), first or over.get("pathname")
    if module in ("os", "shutil"):
        return first or over.get("top") or over.get("path") or ast.Constant("."), None
    return None, None


def _glob_rx(lead: str, pattern: str) -> re.Pattern[str]:
    """`pattern` as an expression: `**` and an unknown part are any text, `*` any text of one component."""
    parts = re.split(r"(\*\*|\*|%s)" % HOLE, pattern.replace(ROOTED, ""))
    text = "".join({"**": ".*", "*": "[^/]*", HOLE: ".*"}.get(p) or re.escape(p) for p in parts)
    return re.compile(lead + text + r"\Z", re.DOTALL)


def _git_listing(call: ast.Call) -> bool:
    return any(
        isinstance(w, ast.Constant) and w.value in ("ls-files", "ls-tree") for w in _words(call)
    )


def roots_of(stem: str, index: Index) -> list[str]:
    own = (GUARDS + "/%s.py", GUARDS + "/test-%s.py", CASES + "/%s.py")
    return [rel for rel in [*(o % stem for o in own), *AMBIENT] if rel in index.files]


def read(root: pathlib.Path, changed: Iterable[str] = ()) -> dict:
    """The reach of every declaring guard under `root`, and the files, reached or `changed`, that do not parse."""
    return read_with(Reader(Index(root)), changed)


def read_with(reader: Reader, changed: Iterable[str] = ()) -> dict:
    index = reader.index
    stems = [row["stem"] for row in guard_mutants.scan(str(index.root / GUARDS))]
    roots = {stem: roots_of(stem, index) for stem in stems}
    reader.resolve(r for rs in roots.values() for r in rs)
    out = {}
    for stem in stems:
        walk = Walk(reader, roots[stem])
        out[stem] = {"reach": sorted(walk.files), "wide": "; ".join(walk.wide[:3]) or None}
    for rel in changed:
        if rel.endswith(".py") and rel in index.files:
            reader.parse(rel)
    return {"guards": out, "unparsed": reader.unparsed}


def main(argv: list[str]) -> int:
    if not argv:
        sys.stderr.write(
            "usage: PYTHONPATH=.ci python3 -m rediacc_ci.quality.guard_reach <repo-root> [<changed-file>...]\n"
        )
        return 2
    root = pathlib.Path(argv[0]).resolve()
    if not (root / GUARDS).is_dir():
        sys.stderr.write("guard_reach: %s has no %s\n" % (root, GUARDS))
        return 2
    json.dump(read(root, argv[1:]), sys.stdout)
    sys.stdout.write("\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
