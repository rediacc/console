"""Refuse a Bash command that writes scripts/ci-runner/manifest.ts or scripts/ci-runner/gates.lock.json by hand: the shell half of block_gate_contract_edit.

WHY (agent/plans/PLAN-ciquick-gate-contract.md C2). The edit half judges the contract of a manifest entry from the text an Edit or Write would leave; a `sed -i`, a redirect or a Python heredoc reaches the same two files around it, and the lock is generated, so a hand write there is drift by definition. The generators are processes whose command words name neither file (`npm run gen:gates-lock`, `npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write`, `npx tsx scripts/gate-bind.ts --write`), so they pass without an exception list: nothing below takes an interpreter's argv as a write.

WHAT COUNTS AS A WRITE, read by the lexer and never by a regex over the raw text, so `cat`, `grep`, `jq`, `git diff` and `git commit -- <path>` all pass: every record of the chain's one walk (`shellscan.event_write_records`: a redirect, `tee`, an in-place `sed`/`perl`, a copier, `truncate`, `rm`, a Python write call's string target) judged where it lands, and interpreter code (node, perl, ruby, Python the walk does not parse) with a line naming either file beside write code.

A HOOK SUITE IS JUDGED BY WHAT ITS EDIT ADDS (#f71672a0, review f690564a.1). The script a run executes is `shellscan.script_target`'s answer, the one shared resolver. A tracked hook suite (`.claude/rediacc_hooks/guards/test-*.py`, `.claude/rediacc_hooks/tests/**/test_*.py`) builds a scratch world through a base the Python walk cannot know (`tempfile.mkdtemp()`), which the walk reads as relative, so `python3 .claude/rediacc_hooks/guards/test-block_gate_contract_edit.py` edited past HEAD was refused as a hand write of manifest.ts. Such a suite is judged against its own HEAD text: a write the committed version already makes is not counted again, and a write the edit adds is refused like any other. A suite git does not track is judged whole.

A LOADED SCRIPT IS A RUN. A Python program that loads a script by a literal path (`runpy.run_path`, `execfile`, `spec_from_file_location`, a literal inside `exec`/`compile`/`eval` such as `exec(open(p).read())`) is judged as `python3 <that script>` from the same directory, so `python3 -c "import runpy; runpy.run_path('w.py')"` is refused where `python3 w.py` is. So is a module the run imports from its first sys.path entry (the script's directory, else the working directory): `import w`, `from p import w`, `importlib.import_module('w')`, `__import__('w')` and `python3 -m w` (review f690564a.3).

RESIDUE: a path assembled from parts in non-Python code, and a loader handed a computed path, are not read. check:ci-gate-contract and check:ci-gates-lock still judge the result.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_gate_contract_shell_write.py` beside it and against its own DEFECT, never against a golden.
"""

import ast
import collections
import os
import re
import shlex
import tempfile

from rediacc_hooks import hookio, shellscan
from rediacc_hooks.guards import tables

CHAIN = "pre-bash"
OWN_SUITE = True
ORDER = 74
__getattr__ = tables("block_gate_contract_shell_write", "EDGE_CASES")

# The landing test is the whole guard: with it gone no record lands on either file.
DEFECT = ("    return bool(TARGET.search(norm))", "    return False")

TARGET = re.compile(r"(\A|/)scripts/ci-runner/(manifest\.ts|gates\.lock\.json)\Z")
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
WRITE_CODE = re.compile(
    r"open\([^)]*,\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]|\.open\(\s*(mode\s*=\s*)?['\"][^'\"]*[wax+]"
    r"|write_text|write_bytes|os\.replace|os\.rename|shutil\.(copy|move)|unlink|writeFileSync|appendFileSync|createWriteStream"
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
    return bool(TARGET.search(norm))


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


def _script_findings(script, base, depth, suites):
    """Every hand write `python3 <script>` run from `base` would make, as a list of `(path, how)`."""
    direct = "python3 " + shlex.quote(script)
    return list(_findings(direct, base, shellscan.write_records(direct, base), depth + 1, suites))


def _suite_additions(script, head, base, depth):
    """The hand writes an edited hook suite makes that its HEAD text does not (review f690564a.1)."""
    now = collections.Counter(_script_findings(script, base, depth, False))
    if not now:
        return []
    with tempfile.TemporaryDirectory(prefix="gate-contract-head-") as scratch:
        committed = os.path.join(scratch, os.path.basename(script))
        with open(committed, "w", encoding="utf-8") as handle:
            handle.write(head)
        before = collections.Counter(_script_findings(committed, base, depth, False))
    return list((now - before).elements())


def _loaded(code):
    """`(paths, modules)` a Python program loads: the string literals it hands to a path loader (`runpy.run_path(p)`, `execfile(p)`, `spec_from_file_location(n, p)`, every literal inside an `exec`/`compile`/`eval` call such as `exec(open(p).read())`), and the dotted names it imports (`import m`, `from p import m`, `importlib.import_module('m')`, `__import__('m')`). Code that does not parse runs nothing, so it loads nothing."""
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError):
        return [], []
    paths, modules = [], []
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
            args, into = args + [k.value for k in node.keywords if k.arg == "location"], paths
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


def _loaded_scripts(run, text, kind, cwd, depth):
    """Every hand write a script the Python run loads would make (a literal path, an import, a `-m` module), judged as a direct `python3 <script>` run from the same directory (review f690564a.3)."""
    if depth >= _LOAD_DEPTH:
        return
    base = _run_dir(run, cwd)
    loader = run.name.rsplit("/", 1)[-1]
    if kind == "module":
        paths, modules = [], [text]
    else:
        paths, modules = _loaded(text)
    target = shellscan.script_target(run, cwd) if kind == "file" else None
    # sys.path[0] is the script's own directory for a file, the working directory otherwise.
    home = os.path.dirname(os.path.realpath(target)) if target else base
    scripts = [p if os.path.isabs(p) else os.path.join(base, p) for p in paths if _plain(p)]
    scripts += list(_module_files(modules, home))
    for script in scripts:
        if not os.path.isfile(script):
            continue
        for path, how in _script_findings(os.path.realpath(script), base, depth, True):
            yield path, "%s, loaded through %s" % (how, loader)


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


def _findings(cmd, cwd, records, depth=0, suites=True):
    """Every hand write in `cmd` as `(path, how)`. With `suites`, a tracked hook suite's run yields only the writes its edit adds."""
    suite_runs = set()
    for write in records:
        of_run = write.how == "interpreter" and write.run is not None and suites
        if of_run and _suite_head(shellscan.script_target(write.run, cwd, cmd)) is not None:
            continue
        if write.how in _WRITES and _lands(write.path, cwd):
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
        code = " ".join(run.argv) + "\n" + (text or "")
        if kind == "unjudgeable" and TARGET_TEXT.search(cmd) and WRITE_CODE.search(cmd):
            yield "a gate registry file", "%s code this hook cannot read" % name
        for line in code.splitlines():
            m = TARGET_TEXT.search(line)
            if m and WRITE_CODE.search(line):
                yield m.group(0), "%s code" % name
        if name.startswith("python"):
            module = _module_operand(run.argv)
            if shellscan.program_parse(name, list(run.argv))[0] == "module" and module:
                yield from _loaded_scripts(run, module, "module", cwd, depth)
            elif text:
                yield from _loaded_scripts(run, text, kind, cwd, depth)


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    try:
        cwd = ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        cwd = ev.cwd
    path, how = next(_findings(cmd, cwd, shellscan.event_write_records(ev)), (None, ""))
    if not how:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % (path, how))
    return hookio.DENY
