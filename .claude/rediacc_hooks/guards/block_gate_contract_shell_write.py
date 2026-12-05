"""Refuse a Bash command that writes scripts/ci-runner/manifest.ts or scripts/ci-runner/gates.lock.json by hand: the shell half of block_gate_contract_edit.

WHY (agent/plans/PLAN-ciquick-gate-contract.md C2). The edit half judges the contract of a manifest entry from the text an Edit or Write would leave; a `sed -i`, a redirect or a Python heredoc reaches the same two files around it, and the lock is generated, so a hand write there is drift by definition. The generators are processes whose command words name neither file (`npm run gen:gates-lock`, `npx tsx scripts/ci-runner/path-trace.ts --gate <id> --write`, `npx tsx scripts/gate-bind.ts --write`), so they pass without an exception list: nothing below takes an interpreter's argv as a write.

WHAT COUNTS AS A WRITE, read by the lexer and never by a regex over the raw text, so `cat`, `grep`, `jq`, `git diff` and `git commit -- <path>` all pass: every record of the chain's one walk (`shellscan.event_write_records`: a redirect, `tee`, an in-place `sed`/`perl`, a copier, `truncate`, `rm`, a Python write call's string target) judged where it lands, and interpreter code (node, perl, ruby, Python the walk does not parse) with a line naming either file beside write code.

A SCRIPT IS JUDGED BY WHAT IT IS (#f71672a0). The script a run executes is `shellscan.script_target`'s answer, the one shared resolver: a tracked hook suite (`.claude/rediacc_hooks/guards/test-*.py`, `.claude/rediacc_hooks/tests/**/test_*.py`) builds a scratch world through a base the Python walk cannot know (`tempfile.mkdtemp()`), which the walk reads as relative, so `python3 .claude/rediacc_hooks/guards/test-block_gate_contract_edit.py` edited past HEAD was refused as a hand write of manifest.ts; such a suite passes, edited or not. A Python program that loads a script by a literal path (`runpy.run_path`, `execfile`, `spec_from_file_location`, a literal inside `exec`/`compile`/`eval` such as `exec(open(p).read())`) is judged as `python3 <that script>` from the same directory, so `python3 -c "import runpy; runpy.run_path('w.py')"` is refused where `python3 w.py` is.

RESIDUE: a path assembled from parts in non-Python code, a loader handed a computed path, and a tracked hook suite edited to write the real file, are not read. check:ci-gate-contract and check:ci-gates-lock still judge the result.

THIS GUARD HAS NO BASH TWIN (`OWN_SUITE = True`), so it is judged against `test-block_gate_contract_shell_write.py` beside it and against its own DEFECT, never against a golden.
"""

import ast
import os
import re
import shlex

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
LOADER_TEXT = re.compile(r"\b(run_path|execfile|spec_from_file_location|exec|compile|eval)\s*\(")
QUOTED = re.compile(r"(['\"])([^'\"\n]+)\1")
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


def _tracked(path):
    """Does the checkout holding `path` track it? Edited past HEAD or not: a hook suite is judged by what it is, not by whether it changed."""
    done = hookio.run(
        ["git", "--literal-pathspecs", "ls-files", "--error-unmatch", "--", os.path.basename(path)],
        cwd=os.path.dirname(path) or ".",
        capture_output=True,
        check=False,
    )
    return done.returncode == 0


def _sanctioned(path):
    """Is `path` (a script a run executes, links followed) a tracked hook suite? Those write only the scratch world they make, often through a base (`tempfile.mkdtemp()`) the Python walk cannot know and so reads as relative (#f71672a0)."""
    if not path or not os.path.isfile(path):
        return False
    return bool(HOOK_SUITE.search(os.path.realpath(path).replace("\\", "/"))) and _tracked(
        os.path.realpath(path)
    )


def _loaded_literals(code):
    """The string literals a Python program hands to a script loader: `runpy.run_path(p)`, `execfile(p)`, `spec_from_file_location(n, p)`, and every literal inside an `exec`/`compile`/`eval` call (`exec(open(p).read())`). Code that does not parse is read by LOADER_TEXT, a loader word and every quoted word on its line."""
    try:
        tree = ast.parse(code)
    except (SyntaxError, ValueError, RecursionError):
        out = []
        for line in code.splitlines():
            if LOADER_TEXT.search(line):
                out.extend(m.group(2) for m in QUOTED.finditer(line))
        return out
    out = []
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = node.func
        name = func.attr if isinstance(func, ast.Attribute) else getattr(func, "id", "")
        if name in _PATH_LOADERS:
            args = node.args[1:2] if name == "spec_from_file_location" else node.args[:1]
            args += [k.value for k in node.keywords if k.arg in ("path_name", "location")]
        elif name in _CODE_LOADERS:
            args = list(node.args) + [k.value for k in node.keywords]
        else:
            continue
        for arg in args:
            for leaf in ast.walk(arg):
                if isinstance(leaf, ast.Constant) and isinstance(leaf.value, str):
                    out.append(leaf.value)
    return out


def _run_dir(run, cwd):
    """The absolute directory `run` executes in: its own `cd`/`pushd`/`env -C` under the command's `cwd`."""
    if run.cwd is None:
        return cwd
    landed = shellscan.write_directory(run.cwd, cwd)
    return os.path.normpath(os.path.join(cwd, str(landed)))


def _loaded_script(run, code, cwd, depth):
    """The first hand write a script `code` loads by path would make, judged as a direct `python3 <script>` run from the same directory: `(path, how)`, or `(None, "")`."""
    if depth >= _LOAD_DEPTH:
        return None, ""
    base = _run_dir(run, cwd)
    for literal in _loaded_literals(code):
        if not literal or len(literal) > shellscan.PATH_MAX or "\n" in literal or "\0" in literal:
            continue
        script = literal if os.path.isabs(literal) else os.path.join(base, literal)
        if not os.path.isfile(script) or _sanctioned(script):
            continue
        direct = "python3 " + shlex.quote(os.path.realpath(script))
        path, how = _offending(direct, base, shellscan.write_records(direct, base), depth + 1)
        if how:
            return path, "%s, loaded through %s" % (how, run.name.rsplit("/", 1)[-1])
    return None, ""


def _offending(cmd, cwd, records, depth=0):
    for write in records:
        sanctioned = write.how == "interpreter" and write.run is not None
        if sanctioned and _sanctioned(shellscan.script_target(write.run, cwd, cmd)):
            continue
        if write.how in _WRITES and _lands(write.path, cwd):
            name = write.run.name.rsplit("/", 1)[-1] if write.run is not None else "a command"
            return write.path, "%s, %s" % (name, write.how)
    for run in shellscan.every_run(cmd):
        name = run.name.rsplit("/", 1)[-1]
        shebang = shellscan.shebang_interpreter(run, cwd, cmd)
        if shebang and not name.startswith(INTERPRETERS):
            name = shebang
        if not name.startswith(INTERPRETERS):
            continue
        if _sanctioned(shellscan.script_target(run, cwd, cmd)):
            continue
        text, kind = shellscan.interpreter_program(run, cmd, cwd)
        code = " ".join(run.argv) + "\n" + (text or "")
        if kind == "unjudgeable" and TARGET_TEXT.search(cmd) and WRITE_CODE.search(cmd):
            return "a gate registry file", "%s code this hook cannot read" % name
        for line in code.splitlines():
            m = TARGET_TEXT.search(line)
            if m and WRITE_CODE.search(line):
                return m.group(0), "%s code" % name
        if name.startswith("python") and text:
            path, how = _loaded_script(run, text, cwd, depth)
            if how:
                return path, how
    return None, ""


def run(ev):
    cmd = ev.field("tool_input", "command")
    if not cmd:
        return hookio.ALLOW
    try:
        cwd = ev.default(("cwd",), str(hookio.repo_root()))
    except RuntimeError:
        cwd = ev.cwd
    path, how = _offending(cmd, cwd, shellscan.event_write_records(ev))
    if not how:
        return hookio.ALLOW
    ev.warn_raw(MESSAGE % (path, how))
    return hookio.DENY
