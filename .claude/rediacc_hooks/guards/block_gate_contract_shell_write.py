"""Refuse a Bash command that writes scripts/ci-runner/manifest.ts or scripts/ci-runner/gates.lock.json by hand: the shell half of block_gate_contract_edit.

WHY (agent/plans/PLAN-ciquick-gate-contract.md C2). The edit half judges the contract of a manifest entry from the text an Edit or Write would leave; a `sed -i`, a redirect or a Python heredoc reaches the same two files around it, and the lock is generated, so a hand write there is drift by definition. The generators are processes whose command words name neither file (`npm run gen:gates-lock`, `npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write`, `npx tsx scripts/gate-bind.ts --write`), so they pass without an exception list. An interpreter's argv is a write only where a Python write's path reaches it (`shellscan.python_handed_words`, item #0462d302): `python3 - <manifest> <<'PY'` with `pathlib.Path(sys.argv[1]).write_text(...)` writes the file its command line names, while a program that only reads its argv, and a generator whose words name neither file, write nothing here.

WHAT COUNTS AS A WRITE, read by the lexer and never by a regex over the raw text, so `cat`, `grep`, `jq`, `git diff` and `git commit -- <path>` all pass: every record of the chain's one walk (`shellscan.event_write_records`: a redirect, `tee`, an in-place `sed`/`perl`, a copier, `truncate`, `rm`, a Python write call's string target) judged where it lands, and interpreter code (node, perl, ruby, Python the walk does not parse) with a line naming either file beside write code.

A HOOK SUITE IS JUDGED BY WHAT ITS EDIT ADDS (#f71672a0, review f690564a.1). The script a run executes is `shellscan.script_target`'s answer, the one shared resolver. A tracked hook suite (`.claude/rediacc_hooks/guards/test-*.py`, `.claude/rediacc_hooks/tests/**/test_*.py`) builds a scratch world through a base the Python walk cannot know (`tempfile.mkdtemp()`), which the walk reads as relative, so `python3 .claude/rediacc_hooks/guards/test-block_gate_contract_edit.py` edited past HEAD was refused as a hand write of manifest.ts. Such a suite is judged against its own HEAD text: a write the committed version already makes is not counted again, and a write the edit adds is refused like any other. A suite git does not track is judged whole.

A LOADED SCRIPT IS A RUN. A Python program that loads a script by a literal path (`runpy.run_path`, `execfile`, `spec_from_file_location`, a literal inside `exec`/`compile`/`eval` such as `exec(open(p).read())`) is judged as `python3 <that script>` from the same directory, so `python3 -c "import runpy; runpy.run_path('w.py')"` is refused where `python3 w.py` is. So is `python3 -m w`, and a module the run imports from its first sys.path entry (the script's directory, else the working directory): `import w`, `from p import w`, `importlib.import_module('w')`, `__import__('w')` (review f690564a.3). An import runs only the module's top level, so an imported module is judged by its top-level statements, the functions they call by name and no `if __name__ == "__main__":` body (`_import_text`, #a43284ad: an import-only `python3 -c` of a module whose function writes gates.lock.json was refused).

A TARGET BEHIND A VARIABLE MAY LAND (operator ruling 2026-12-07). `for f in manifest.ts gates.lock.json; do git show :scripts/ci-runner/$f > scripts/ci-runner/$f; done` was allowed, because the walk hands the redirect target as typed and `scripts/ci-runner/$f` is neither file; it overwrote the manifest and corrupted the lock. A target holding an expansion is read by `_write_rules.may_land`: a `for` variable is each word of its list, an assigned one its value, and an unknown one any text, which may name either file when `scripts/` is spelled at a component boundary of the target. `echo > /tmp/$f` passes.

A PATH HANDED TO A FUNCTION OR A SCRIPT IS AN ARGUMENT (#2909ba0e). A command the tables do not list reads as "unread", every word of it a possible landing. A function the same command defines is judged by its body with the call's arguments bound in place of `$1`..`$9`, `$@` and `$*`, a call whose binding this cannot model (`shift`, `${1:-x}`, an argument holding an expansion) refusing on any body write to a positional parameter (review 9776d867.1: `w() { echo x > "$1"; }; w <lock>` was admitted) and a call one such function makes of another judged with its own arguments (review 7f28c55c.1), and a shell script whose text is readable is judged by what that text writes (a landing on either file, a write to a word holding an expansion, a program the walk cannot read); `measure scripts/ci-runner/gates.lock.json` and `bash m.sh <lock>` over a reader pass. A `strace` run is judged by its `-o` file and the command it traces (#a3948f56), so `strace -o /tmp/t tsx <reader> --lock <lock>` passes and `strace -o <lock> true` refuses. An unreadable script, and any other unlisted command, still refuse.

RESIDUE: a path assembled from parts in non-Python code, and a loader handed a computed path, are not read. check:ci-gate-contract and check:ci-gates-lock still judge the result.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_gate_contract_shell_write.py` beside it and against its own DEFECT, never against a golden.
"""

import ast
import difflib
import io
import os
import re
import shlex
import tempfile
import tokenize
from typing import Any

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import _write_rules, tables

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 74
__getattr__ = tables("block_gate_contract_shell_write", "EDGE_CASES")

# The landing test is the whole guard: with it gone no record lands on either file.
DEFECT = (
    "    return os.path.exists(norm) or os.path.isdir(os.path.dirname(norm))",
    "    return False",
)

TARGET = re.compile(r"(\A|/)scripts/ci-runner/(manifest\.ts|gates\.lock\.json)\Z")
# The two files as repository paths, for a target whose name sits behind a variable (`_write_rules.may_land`).
PROTECTED = ("scripts/ci-runner/manifest.ts", "scripts/ci-runner/gates.lock.json")
TARGET_TEXT = re.compile(r"scripts/ci-runner/(manifest\.ts|gates\.lock\.json)")
INTERPRETERS = shellscan.INTERPRETER_NAMES
# The tracked hook suites, which build a scratch world and write only there.
HOOK_SUITE = re.compile(
    r"(\A|/)\.claude/rediacc_hooks/(guards/test-[^/\0]+|tests/(?:[^/\0]+/)*test_[^/\0]+)\.py\Z"
)
# Script loaders: a path one of these takes runs the script as `python3 <path>` would.
_PATH_LOADERS = frozenset(("run_path", "execfile", "spec_from_file_location"))
_CODE_LOADERS = frozenset(("exec", "compile", "eval"))
_MODULE_LOADERS = frozenset(("import_module", "__import__"))
_LOAD_DEPTH = 3
# Write code on a line an edit adds to a hook suite (review 85e5bda1.2).
ADDED_WRITE = re.compile(
    r"\bopen\s*\(|\.write(lines)?\s*\(|write_(text|bytes)|os\.(replace|rename)|shutil\."
)
WRITE_CODE = re.compile(
    r"open\([^)]*,\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|\.open\(\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]"
    r"|write_text|write_bytes|os\.replace|os\.rename|shutil\.(copy|move)|unlink|writeFileSync|appendFileSync|createWriteStream"
)
_STRING_TOKENS = frozenset(
    t
    for t in (
        tokenize.STRING,
        getattr(tokenize, "FSTRING_START", None),
        getattr(tokenize, "FSTRING_MIDDLE", None),
        getattr(tokenize, "FSTRING_END", None),
    )
    if t is not None
)
_WRITES = frozenset(
    (
        "redirect",
        "append",
        "tee",
        "in-place",
        "copy",
        "option",
        "truncate",
        "remove",
        "interpreter",
        "unread",
    )
)

MESSAGE = (
    "BLOCKED: this command writes %s by hand (%s).\n"
    "\n"
    "manifest.ts is edited with the Edit tool, where block_gate_contract_edit checks a new gate's\n"
    "contract (inputs, reuse kind, budget; agent/plans/PLAN-ciquick-gate-contract.md, Design), and\n"
    "gates.lock.json is generated: run `npm run gen:gates-lock`. Inputs are traced, never typed:\n"
    "`npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write`. See .claude/agents/gate-author.md.\n"
)


def _lands(path, cwd):
    if not path or len(path) > shellscan.PATH_MAX or "\n" in path or "\0" in path:
        return False
    joined = path if os.path.isabs(path) else os.path.join(cwd, path)
    try:
        norm = os.path.realpath(joined).replace("\\", "/")
    except (OSError, ValueError):
        norm = os.path.normpath(joined).replace("\\", "/")
    if not (TARGET.search(norm) and _write_rules.registry_tree(norm, cwd)):
        return False
    # A write cannot create a file under a directory that is not there: `cd .ci && echo x > scripts/ci-runner/<lock>` names a path no checkout holds, so it is not the registry (#0003ec58).
    return os.path.exists(norm) or os.path.isdir(os.path.dirname(norm))


def _suite_head(path):
    """The HEAD text of `path` when it is a hook suite its checkout tracks, else None: the committed version an edit is judged against."""
    if not path or not os.path.isfile(path):
        return None
    real = os.path.realpath(path)
    if not HOOK_SUITE.search(real.replace("\\", "/")):
        return None
    done = hookio.run(
        ["git", "--literal-pathspecs", "show", "HEAD:./" + os.path.basename(real)],
        cwd=os.path.dirname(real) or ".",
        capture_output=True,
        text=True,
        check=False,
    )
    return done.stdout if done.returncode == 0 else None


def _script_findings(script, base, depth, suites, follow=True):
    """Every hand write `python3 <script>` run from `base` would make, as a list of `(path, how)`; `follow` False leaves the scripts it loads unread."""
    direct = "python3 " + shlex.quote(script)
    records = shellscan.write_records(direct, base)
    return list(_findings(direct, base, records, depth + 1, suites, follow))


def _code_only(text):
    """`text` with every Python string literal blanked to spaces, line breaks kept, so write code quoted as data (a fixture's script text) is not read as code; the text unchanged when it does not tokenize (#a43284ad)."""
    lines = text.splitlines(keepends=True)
    try:
        tokens = list(tokenize.generate_tokens(io.StringIO(text).readline))
    except (tokenize.TokenError, SyntaxError, ValueError):
        return text
    rows = [list(line) for line in lines]
    for tok in tokens:
        if tok.type not in _STRING_TOKENS:
            continue
        (r1, c1), (r2, c2) = tok.start, tok.end
        for r in range(r1, r2 + 1):
            row = rows[r - 1] if r - 1 < len(rows) else []
            lo = c1 if r == r1 else 0
            hi = c2 if r == r2 else len(row)
            for k in range(lo, min(hi, len(row))):
                if row[k] not in "\r\n":
                    row[k] = " "
    return "".join("".join(row) for row in rows)


def _added_lines(head, now):
    """The lines of `now` an edit of `head` inserted or replaced, read with string literals blanked (`_code_only`)."""
    old, new = _code_only(head).splitlines(), _code_only(now).splitlines()
    matcher = difflib.SequenceMatcher(None, old, new, autojunk=False)
    return [
        new[k]
        for tag, _, _, j1, j2 in matcher.get_opcodes()
        if tag != "equal"
        for k in range(j1, j2)
    ]


def _suite_additions(script, head, base, depth):
    """The hand writes an edited hook suite adds to its HEAD text (reviews f690564a.1, 85e5bda1.2, 85e5bda1.4).

    The suite's own writes are compared as a SET against its HEAD copy, both read without following what they load, so where the copy sits does not change what it imports. The walk reads repeated writes once, so a set cannot see an added write identical to a committed one: an edit adding write code to a suite that already shows a registry write is refused for that alone. The scripts the edited suite loads are judged whole, from its real directory."""
    try:
        with open(script, encoding="utf-8", errors="replace") as handle:
            text = handle.read()
    except OSError:
        return []
    now = set(_script_findings(script, base, depth, False, follow=False))
    if now:
        with tempfile.TemporaryDirectory(prefix="gate-contract-head-") as scratch:
            committed = os.path.join(scratch, os.path.basename(script))
            with open(committed, "w", encoding="utf-8") as handle:
                handle.write(head)
            before = set(_script_findings(committed, base, depth, False, follow=False))
        added = sorted(now - before)
        if added:
            return added
        if any(ADDED_WRITE.search(line) for line in _added_lines(head, text)):
            path = min(now)[0]
            return [(path, "python3, write code added to a hook suite that already writes it")]
    home = os.path.dirname(os.path.realpath(script))
    return list(_loaded_scripts(text, "file", base, home, "python3", depth))


def _loaded(code):
    """`(paths, modules)` a Python program loads: the string literals it hands to a path loader (`runpy.run_path(p)`, `execfile(p)`, `spec_from_file_location(n, p)`, every literal inside an `exec`/`compile`/`eval` call such as `exec(open(p).read())`), and the dotted names it imports (`import m`, `from p import m`, `importlib.import_module('m')`, `__import__('m')`). Code that does not parse runs nothing, so it loads nothing."""
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError):
        return [], []
    paths: list[Any] = []
    modules: list[Any] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            modules.extend(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            modules.append(node.module)
            modules.extend("%s.%s" % (node.module, alias.name) for alias in node.names)
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
        if name in _MODULE_LOADERS:
            args, into = node.args[:1], modules
        elif name in _PATH_LOADERS:
            args = node.args[1:2] if name == "spec_from_file_location" else node.args[:1]
            named = [k.value for k in node.keywords if k.arg in ("path_name", "location")]
            args, into = args + named, paths
        elif name in _CODE_LOADERS:
            args, into = list(node.args) + [k.value for k in node.keywords], paths
        else:
            continue
        for arg in args:
            into.extend(
                leaf.value
                for leaf in ast.walk(arg)
                if isinstance(leaf, ast.Constant) and isinstance(leaf.value, str)
            )
    return paths, modules


def _module_files(names, home):
    """The files under `home` the dotted module `names` resolve to (`m.py` or `m/__init__.py`), as the import system finds them with `home` first on sys.path."""
    for name in names:
        if not name or not all(part.isidentifier() for part in name.split(".")):
            continue
        stem = os.path.join(home, *name.split("."))
        for found in (stem + ".py", os.path.join(stem, "__init__.py")):
            if os.path.isfile(found):
                yield found


def _run_dir(run, cwd):
    """The absolute directory `run` executes in: its own `cd`/`pushd`/`env -C` under the command's `cwd`."""
    if run.cwd is None:
        return cwd
    landed = shellscan.write_directory(run.cwd, cwd)
    return os.path.normpath(os.path.join(cwd, str(landed)))


def _is_main_guard(node):
    """Is `node` the `if __name__ == "__main__":` test, whose body an import does not run?"""
    test = node.test if isinstance(node, ast.If) else None
    return (
        isinstance(test, ast.Compare)
        and isinstance(test.left, ast.Name)
        and test.left.id == "__name__"
        and len(test.comparators) == 1
        and isinstance(test.comparators[0], ast.Constant)
        and test.comparators[0].value == "__main__"
    )


_DEFS = (ast.FunctionDef, ast.AsyncFunctionDef)


def _names(node):
    """Every name `node` could reach a definition by: a bare name, an attribute, an imported name, and a string literal (`globals()["f"]`, `getattr(m, "f")`)."""
    for sub in ast.walk(node):
        if isinstance(sub, ast.Name):
            yield sub.id
        elif isinstance(sub, ast.Attribute):
            yield sub.attr
        elif isinstance(sub, ast.alias):
            yield from (sub.name, sub.asname or "")
        elif isinstance(sub, ast.Constant) and isinstance(sub.value, str):
            yield sub.value


def _import_text(text, seeds=()):
    """The part of a module `import` runs, as Python text: its top-level statements, a class body without its methods unless the kept code or the importer (`seeds`) names the class, no `if __name__ == "__main__":` body, and each top-level function either one names (transitively, decorators included, string literals counted as names), since the importer or the import itself can call it. None when the text does not parse, which leaves the caller to read it whole (#a43284ad: `python3 -c "import rediacc_ci.dev.worktree_land_run"` was refused for a gates.lock.json write inside a function nothing at import time calls)."""
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError, RecursionError):
        return None
    functions = {node.name: node for node in tree.body if isinstance(node, _DEFS)}
    classes = {node.name: node for node in tree.body if isinstance(node, ast.ClassDef)}
    kept: list[ast.stmt] = []
    for node in tree.body:
        if isinstance(node, _DEFS):
            # The decorators and defaults run when the def runs; its body does not.
            kept.extend(ast.Expr(value=d) for d in node.decorator_list)
            kept.extend(ast.Expr(value=d) for d in node.args.defaults + node.args.kw_defaults if d)
            continue
        if isinstance(node, ast.ClassDef):
            body = [m for m in node.body if not isinstance(m, _DEFS)] or [ast.Pass()]
            for m in node.body:
                if isinstance(m, _DEFS):
                    body.extend(ast.Expr(value=d) for d in m.decorator_list)
            kept.append(
                ast.ClassDef(
                    name=node.name,
                    bases=node.bases,
                    keywords=node.keywords,
                    body=body,
                    decorator_list=node.decorator_list,
                    type_params=getattr(node, "type_params", []),
                )
            )
        elif _is_main_guard(node):
            if node.orelse:
                kept.append(ast.If(test=node.test, body=[ast.Pass()], orelse=node.orelse))
        else:
            kept.append(node)
    # A class the kept code names can be instantiated and its methods called at import (`GATE = Gate(); GATE.write()`, review e8851dda.2), so a named class is kept whole, methods included.
    # The importer reaches what it names too: `from m import f; f()`, `m.f()`, `getattr(m, "f")()` (review e8851dda.2 sibling).
    called: set[str] = set()
    pending, names = list(kept), set(seeds)
    while pending or names:
        names.update(_names(pending.pop()) if pending else ())
        for name in names - called:
            node = functions.get(name) or classes.get(name)
            if node is not None:
                called.add(name)
                pending.append(node)
        names = set()
    kept += [functions[name] for name in functions if name in called]
    kept += [classes[name] for name in classes if name in called]
    module = ast.fix_missing_locations(ast.Module(body=kept, type_ignores=[]))
    try:
        return ast.unparse(module)
    except (ValueError, RecursionError):
        return None


def _imported_findings(script, base, home, loader, depth, seeds=()):
    """The hand writes an `import` of `script` makes: what `_import_text` keeps, judged as a script run from `base`, and the modules that text imports in turn, found under `home`. A module tracked and unchanged from HEAD is reviewed code and is not read, as `shellscan.interpreter_program` skips such a script run by path."""
    try:
        if shellscan._tracked_unchanged(script):
            return
    except (OSError, ValueError):
        pass
    try:
        with open(script, encoding="utf-8", errors="replace") as handle:
            text = _import_text(handle.read(), seeds)
    except OSError:
        # A module this reading cannot open may be opened before Python imports it (`chmod 644 m.py && python3 -c 'import m'`), so it refuses (review e8851dda.5).
        yield "a gate registry file", "python3 import of a module this hook cannot read"
        return
    if text is None:
        yield from _script_findings(script, base, depth, True)
        return
    with tempfile.TemporaryDirectory(prefix="gate-contract-import-") as scratch:
        kept = os.path.join(scratch, os.path.basename(script))
        with open(kept, "w", encoding="utf-8") as handle:
            handle.write(text)
        found = _script_findings(kept, base, depth, True, follow=False)
    yield from found
    yield from _loaded_scripts(text, "import", base, home, loader, depth + 1)


def _loaded_scripts(text, kind, base, home, loader, depth):
    """Every hand write a script a Python program loads would make (a literal path, an import, a `-m` module), judged as a direct `python3 <script>` run from `base`, its imports found under `home` (review f690564a.3). A path loader and a `-m` module run the whole file; an `import` runs only what `_import_text` keeps."""
    if depth >= _LOAD_DEPTH:
        return
    paths, modules = ([], [text]) if kind == "module" else _loaded(text)
    scripts = [p if os.path.isabs(p) else os.path.join(base, p) for p in paths if _plain(p)]
    whole = scripts + (list(_module_files(modules, home)) if kind == "module" else [])
    imported = [] if kind == "module" else list(_module_files(modules, home))
    try:
        seeds = set(_names(ast.parse(text))) if imported else set()
    except (SyntaxError, ValueError, RecursionError):
        seeds = set()
    for script in whole:
        if not os.path.isfile(script):
            continue
        for path, how in _script_findings(os.path.realpath(script), base, depth, True):
            yield path, "%s, loaded through %s" % (how, loader)
    for script in imported:
        if not os.path.isfile(script):
            continue
        real = os.path.realpath(script)
        for path, how in _imported_findings(real, base, home, loader, depth, seeds):
            yield path, "%s, imported through %s" % (how, loader)


def _module_operand(argv):
    """The module `python -m <name>` runs: options are read as CPython reads them, `-W`/`-X` taking a value, and `m` taking the rest of its bundle or the next word."""
    k = 0
    while k < len(argv):
        arg = argv[k]
        k += 1
        if not arg.startswith("-") or arg in ("-", "--") or arg.startswith("--"):
            return None
        for i, letter in enumerate(arg[1:], 1):
            if letter in "WX":
                k += 0 if arg[i + 1 :] else 1
                break
            if letter == "m":
                if arg[i + 1 :]:
                    return arg[i + 1 :]
                return argv[k] if k < len(argv) else None
    return None


def _plain(path):
    return bool(path) and len(path) <= shellscan.PATH_MAX and "\n" not in path and "\0" not in path


def _defines_function(name, cmd):
    """Does `cmd` define the shell function `name` (`name() {`, `function name`)? The walk judged the body's writes as typed, so a write through a positional parameter is judged again with a call's arguments bound (`_function_call_writes`)."""
    word = re.escape(name)
    return bool(
        re.search(r"(?:\A|[;&|(){}\n]\s*)(?:function\s+%s\b|%s\s*\(\s*\))" % (word, word), cmd)
    )


# The spellings of a positional parameter `_bound_body` cannot model (`shift`, `set --`, `${1:-x}`, `${@:2}`, `$#`, `${!n}`), which leave the call a write.
_POSITIONAL_UNMODELED = re.compile(
    r"\$\{[#!@*]|\$\{[0-9]+[^0-9}]|\$\{[0-9]{2,}|\$#|(?:\A|[\s;&|(){}])(?:shift|set\s+--)(?=\Z|[\s;&|)])"
)
_SAFE_ARGUMENT = re.compile(r"\A[A-Za-z0-9_./:@%+=,~-]*\Z")


def _positional():
    """The positional parameters `_bound_body` substitutes: `$1`..`$9`, `${1}`..`${9}`, `$@`, `$*` and the quoted `"$@"`/`"$*"`. A pattern over text a function body holds, not a command matcher, so it is built here rather than kept as a module constant guard_mention_anchoring would probe as one."""
    return re.compile(r'"\$[@*]"|\$\{[1-9]\}|\$[1-9@*]')


def _bound_body(cmd, argv):
    """`cmd` with every positional parameter replaced by the call's `argv` (`$1`..`$9`, `${1}`, `$@`, `$*`, `"$@"`), so the writes a defined function's body makes through its arguments are read where they land; None when a parameter is spelled in a form this cannot model or an argument holds an expansion or a character a raw substitution would change (#a43284ad, review 9776d867.1: `w() { echo x > "$1"; }; p=<lock>; w $p` binds `$p` before the walk has assigned it)."""
    if _POSITIONAL_UNMODELED.search(cmd) or not all(_SAFE_ARGUMENT.match(a) for a in argv):
        return None

    def value(match):
        text = match.group(0)
        if text.strip('"') in ("$@", "$*"):
            return " ".join(argv)
        k = int(text.strip("${}")) - 1
        return argv[k] if k < len(argv) else ""

    return _positional().sub(value, cmd)


def _unbound_write(records):
    """Is one of `records` a program the walk cannot read, or a write to a word holding a positional parameter?"""
    return any(
        r.how == "unknown" or (r.how in _WRITES and _positional().search(r.path or ""))
        for r in records
    )


def _function_call_writes(run, cwd, cmd, depth, judging=frozenset()):
    """Does a call `run` of a function `cmd` defines write either file through its arguments? The body is judged with the call's arguments bound (`_bound_body`): any write that lands, a program the walk cannot read, or a write to a word still holding a positional parameter is a write. A call of a function `cmd` defines that the bound text holds is judged again here with its own arguments against the unbound `cmd`, never the outer call's binding, and is skipped only when it repeats a call already being judged (review 7f28c55c.1: `a() { echo x > "$1"; }; b() { a "$2"; }; b /tmp/x <lock>` bound a's `$1` to /tmp/x and dropped `a "<lock>"` unjudged)."""
    if depth >= _LOAD_DEPTH:
        return True
    bound = _bound_body(cmd, list(run.argv))
    if bound is None:
        return _unbound_write(shellscan.write_records(cmd, cwd))
    judging = judging | {(run.name, tuple(run.argv))}
    records = []
    for r in shellscan.write_records(bound, cwd):
        call = r.how == "unread" and r.run is not None and "/" not in r.run.name
        if not (call and _defines_function(r.run.name, cmd)):
            records.append(r)
        elif (r.run.name, tuple(r.run.argv)) not in judging and _function_call_writes(
            r.run, cwd, cmd, depth + 1, judging
        ):
            return True
    if _unbound_write(records):
        return True
    return any(True for _ in _findings(bound, cwd, records, depth + 1, False, False))


# strace 6 (#a3948f56): the short options that take a value, and the ones that take none. `-o` (`--output`) is its one file write; every other word from the first operand on is the traced command.
_STRACE_VALUE = frozenset("abeEIoOpPsSuUX")
_STRACE_FLAG = frozenset("cCdDfFhikn qrtTvVwxyYzZ".replace(" ", ""))


def _strace_run(argv):
    """`(outputs, command)` for a strace argv, or None when an option is one this does not know or the output is a pipe (`-o '|cmd'`)."""
    outputs, k = [], 0
    while k < len(argv) and argv[k].startswith("-") and argv[k] != "-":
        arg = argv[k]
        if arg == "--":
            k += 1
            break
        if arg.startswith("--"):
            key, eq, value = arg[2:].partition("=")
            if not eq:
                return None
            # getopt_long takes an unambiguous prefix (`--out=`), so any key that is a prefix of `output` or extends it (`--output-append-mode`) is read as an output file.
            if key and ("output".startswith(key) or key.startswith("output")):
                outputs.append(value)
            k += 1
            continue
        at, value = 1, None
        while at < len(arg) and arg[at] in _STRACE_FLAG:
            at += 1
        if at < len(arg):
            if arg[at] not in _STRACE_VALUE:
                return None
            value = arg[at + 1 :] or (argv[k + 1] if k + 1 < len(argv) else None)
            if value is None:
                return None
            k += 1 if arg[at + 1 :] else 2
            if arg[at] == "o":
                outputs.append(value)
            continue
        k += 1
    if any(o.startswith(("|", "!")) for o in outputs):
        return None
    return outputs, argv[k:]


def _traced_only(run, cwd, depth):
    """Is a strace run a reader: its `-o` file lands on neither registry file and the command it traces writes neither?"""
    parsed = _strace_run(list(run.argv)) if depth < _LOAD_DEPTH else None
    if parsed is None:
        return False
    outputs, inner = parsed
    if any(
        _lands(o, cwd) or _write_rules.may_land(o, run, PROTECTED, lambda p: _lands(p, cwd))
        for o in outputs
    ):
        return False
    if not inner:
        return True
    traced = shlex.join(inner)
    records = shellscan.write_records(traced, cwd)
    return not any(True for _ in _findings(traced, cwd, records, depth + 1))


def _argument_only(write, cwd, cmd, depth=0):
    """Is an "unread" landing only an argument (#2909ba0e)? The command is a function this command defines whose body, with the call's arguments bound, writes neither file (`_function_call_writes`), or a shell script whose own text is readable and writes nothing a handed path could reach: no landing on either file, no write to a word holding an expansion (`$1`, `$@`), and no program the walk cannot read. A script this hook cannot read stays a write, as does any command the tables do not list."""
    run = write.run
    if run is None:
        return False
    base = run.name.rsplit("/", 1)[-1]
    if base == "strace" and not _defines_function(base, cmd):
        return _traced_only(run, cwd, depth)
    if "/" not in run.name and _defines_function(base, cmd):
        return not _function_call_writes(run, cwd, cmd, depth)
    if not (base in shellscan.SHELL_NAMES or "/" in run.name):
        return False
    target = shellscan.script_target(run, cwd, cmd)
    if not target or not os.path.isfile(target):
        return False
    try:
        if os.path.getsize(target) > shellscan.PATH_MAX * 64:
            return False
        with open(target, encoding="utf-8") as handle:
            text = handle.read()
    except (OSError, UnicodeDecodeError):
        return False
    here = os.path.dirname(target)
    records = shellscan.write_records(text, here)
    if any(r.how == "unknown" or (r.how in _WRITES and "$" in (r.path or "")) for r in records):
        return False
    return not any(True for _ in _findings(text, here, records, _LOAD_DEPTH, False, False))


def _findings(cmd, cwd, records, depth=0, suites=True, follow=True):
    """Every hand write in `cmd` as `(path, how)`. With `suites`, a tracked hook suite's run yields only the writes its edit adds."""
    suite_runs = set()
    # One answer per run: `_argument_only` reads nothing of the write but its run, and an unlisted command has one "unread" record per word (R20261223.4: 71 walks of one script for one command ran past the guard's time budget). `records` keeps every run alive, so an id names one run.
    argument_runs: dict[int, bool] = {}
    for write in records:
        of_run = write.how == "interpreter" and write.run is not None and suites
        if of_run and _suite_head(shellscan.script_target(write.run, cwd, cmd)) is not None:
            continue
        if write.how == "unread":
            key = id(write.run)
            if key not in argument_runs:
                argument_runs[key] = _argument_only(write, cwd, cmd, depth)
            if argument_runs[key]:
                continue
        if write.how in _WRITES and (
            _lands(write.path, cwd)
            or _write_rules.may_land(write.path, write.run, PROTECTED, lambda p: _lands(p, cwd))
        ):
            name = write.run.name.rsplit("/", 1)[-1] if write.run is not None else "a command"
            yield write.path, "%s, %s" % (name, write.how)
    for run in shellscan.every_run(cmd):
        name = run.name.rsplit("/", 1)[-1]
        shebang = shellscan.shebang_interpreter(run, cwd, cmd)
        if shebang and not name.startswith(INTERPRETERS):
            name = shebang
        if not name.startswith(INTERPRETERS):
            continue
        target = shellscan.script_target(run, cwd, cmd)
        head = _suite_head(target) if suites else None
        if head is not None:
            if target not in suite_runs:
                suite_runs.add(target)
                yield from _suite_additions(target, head, _run_dir(run, cwd), depth)
            continue
        text, kind = shellscan.interpreter_program(run, cmd, cwd)
        if kind == "stdin" and run.feed_stages:
            # `interpreter_program` hands a stdin program every heredoc body of the command, so a `cat > /tmp/x <<'EOF'` body that merely names a registry file beside write words read as this run's code. The program is what THIS run's own stdin carries.
            text = "\n".join(stage.text for stage in run.feed_stages)
        code = " ".join(run.argv) + "\n" + (text or "")
        if kind == "unjudgeable" and TARGET_TEXT.search(cmd) and WRITE_CODE.search(cmd):
            yield "a gate registry file", "%s code this hook cannot read" % name
        for line in code.splitlines():
            m = TARGET_TEXT.search(line)
            # An inline program names its path relative to where the interpreter runs, so it counts only when that resolved path lands on a registry file: a `cd` into a directory with no such tree is no hand write of the registry. A script file keeps the text match, since the directory it was written for is not the one it is run from.
            if (
                m
                and WRITE_CODE.search(line)
                and (kind != "inline" or _lands(m.group(0), _run_dir(run, cwd)))
            ):
                yield m.group(0), "%s code" % name
        if name.startswith("python") and follow:
            base, loader = _run_dir(run, cwd), run.name.rsplit("/", 1)[-1]
            # sys.path[0] is the script's own directory for a file, the working directory otherwise.
            home = os.path.dirname(os.path.realpath(target)) if target and kind == "file" else base
            module = _module_operand(run.argv)
            if shellscan.program_parse(name, list(run.argv))[0] == "module" and module:
                yield from _loaded_scripts(module, "module", base, home, loader, depth)
            elif text:
                yield from _loaded_scripts(text, kind, base, home, loader, depth)


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    try:
        cwd = ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        cwd = ev.cwd
    # Text past the walk's nesting cap is unread, so a write behind it is unseen: refused (shellscan.not_fully_read).
    if shellscan.not_fully_read(cmd):
        path, how = "a gate registry file", "text nested past the shell walk's depth cap"
    else:
        path, how = next(_findings(cmd, cwd, shellscan.event_write_records(ev)), ("", ""))
    if not how:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % (path, how))
    return hookio.DENY
