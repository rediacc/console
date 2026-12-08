"""The shell-write guards against the Python write shapes one guard was found blind to (sweep a43284ad, PR-TASK a43284ad).

Three holes were found in block_agent_store_shell_write on 2026-12-08: an unreadable path part read as tame under a fresh temporary directory (review 692504d9.1), a write or link call matched by its bare name so an aliased import escaped (692504d9.2), and `X.open(path, mode)` on a module other than io/codecs/builtins/os read with the path as the mode (2ee20b8c.1); reviews c57154f8.1 and .2 added a builder the program defines itself and a list it changes after its literal. Each sibling guard is driven here, in-process, with each shape aimed at the path it protects (built from parts, so this file names none whole), and every shape must be refused. The controls must still pass: a read, and a write that stays under a directory the program creates fresh for the guards that read the walk's temporary root.

Each mutant puts one hole back, in shellscan.py or in a guard, and every row it claims must turn allowed: a fix with no mutant that reopens it is a fix nobody has seen matter.
"""

import importlib
import json
import pathlib

import pytest

from rediacc_hooks import hookio

ROOT = str(pathlib.Path(__file__).resolve().parents[3])


def _py(body):
    return "python3 - <<'PY'\n%s\nPY" % body


def _j(*parts):
    return "".join(parts)


# (guard, protected path, written text): the text is what a content guard judges (a create form, a suppression marker, the user-only key).
GUARDS = {
    "block_live_proof_ledger_shell_write": (_j("agent/led", "gers/live-", "proof.jsonl"), "x"),
    "block_gate_contract_shell_write": (_j("scripts/ci-runner/mani", "fest.ts"), "x"),
    "block_review_file_shell_write": (_j("agent/rev", "iews/1121-1/abc.md"), "x"),
    "block_unasked_release": (_j(".ci/cache/rel", "ease/x"), "x"),
    "block_user_only_command_shell_write": (
        _j(".claude/com", "mands/x.md"),
        _j("---\ndisable-model-invoc", "ation: true\n---\n"),
    ),
    "block_suppressions_shell_write": ("scripts/x.py", _j("y = 1  # no", "qa: B010")),
    "block_cf_create_outside_inventory_shell": (
        "scripts/drill.sh",
        _j("wrangler r2 bucket cre", "ate foo"),
    ),
    "block_deploy_target_without_row_shell": (
        _j("workers/newthing/wran", "gler.toml"),
        'name = "x"',
    ),
    "block_roundlog_truncate": (_j("agent/pr-baby", "sit-0831-1.md"), "x"),
}
# The guards whose own reading refuses any write under a temporary directory naming their path (a text reading), so the temporary-root control is theirs to refuse.
TEXT_READ_TEMP = {
    "block_live_proof_ledger_shell_write",
    "block_gate_contract_shell_write",
    "block_review_file_shell_write",
    "block_unasked_release",
    "block_user_only_command_shell_write",
    "block_suppressions_shell_write",
    "block_roundlog_truncate",
}
# A content guard judges the text a write adds; an archive opened for writing adds none, so the class-receiver shape is a path guard's only.
CONTENT = {
    "block_user_only_command_shell_write",
    "block_suppressions_shell_write",
    "block_cf_create_outside_inventory_shell",
}

_SRC = "open('/tmp/sweep-src', 'w').write(%r)\n"
_W = "import os, pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\nL = ['x']\n"
_LOOP = "for rel in L:\n    (W / rel).write_text(%r)"
_OUT = "(d / 'l' / %r).write_text(%r)"
SHAPES = {
    # (a) an unreadable part after a fresh temporary root.
    "a-call": lambda p, c: _py(
        "import pathlib, tempfile, os\np = pathlib.Path(tempfile.mkdtemp()) / os.path.abspath(%r)\np.write_text(%r)"
        % (p, c)
    ),
    "a-attr": lambda p, c: _py(
        "import pathlib, tempfile, os\nclass K:\n    q = os.getcwd()\np = pathlib.Path(tempfile.mkdtemp()) / K.q / %r\np.write_text(%r)"
        % (p, c)
    ),
    # (b) a write or link call reached under another name.
    "b-symlink-alias": lambda p, c: _py(
        "from os import symlink as s\n" + _SRC % c + "s('/tmp/sweep-src', %r)" % p
    ),
    "b-copy-alias": lambda p, c: _py(
        "from shutil import copyfile as cf\n" + _SRC % c + "cf('/tmp/sweep-src', %r)" % p
    ),
    "b-replace-bare": lambda p, c: _py(
        "from os import replace\n" + _SRC % c + "replace('/tmp/sweep-src', %r)" % p
    ),
    "b-os-alias": lambda p, c: _py(
        "import os as o\n" + _SRC % c + "o.replace('/tmp/sweep-src', %r)" % p
    ),
    "b-write-alias": lambda p, c: _py(
        "from pathlib import Path as Q\nw = Q.write_text\nw(Q(%r), %r)" % (p, c)
    ),
    # (c) `X.open(path, mode)` on a receiver that is no imported name.
    "c-attrmod": lambda p, c: _py(
        "import gzip, types\nns = types.SimpleNamespace(g=gzip)\nns.g.open(%r, 'wt').write(%r)"
        % (p, c)
    ),
    "c-modvar": lambda p, c: _py("import gzip\nm = gzip\nm.open(%r, 'wt').write(%r)" % (p, c)),
    "c-importmod": lambda p, c: _py(
        "import importlib\nimportlib.import_module('gzip').open(%r, 'wt').write(%r)" % (p, c)
    ),
    "c-tarfile-cls": lambda p, _c: _py("import tarfile\ntarfile.TarFile.open(%r, 'w')" % p),
    # review c57154f8.1: a builder or maker the program defines itself.
    "r1-own-join": lambda p, c: _py(
        "import tempfile\ndef join(a, b):\n    return b\nd = tempfile.mkdtemp()\nopen(join(d, %r), 'w').write(%r)"
        % (p, c)
    ),
    "r1-own-mkdtemp": lambda p, c: _py(
        "import os\ndef mkdtemp():\n    return '.'\nd = mkdtemp()\nopen(os.path.join(d, %r), 'w').write(%r)"
        % (p, c)
    ),
    "r1-own-Path": lambda p, c: _py(
        "import tempfile\nPath = lambda *a: a[-1]\nd = tempfile.mkdtemp()\nopen(Path(d, %r), 'w').write(%r)"
        % (p, c)
    ),
    # review c57154f8.2: a list changed after its literal.
    "r2-subscript": lambda p, c: _py(_W + "L[0] = os.path.join(os.getcwd(), %r)\n" % p + _LOOP % c),
    "r2-append": lambda p, c: _py(_W + "L.append(os.path.join(os.getcwd(), %r))\n" % p + _LOOP % c),
    "r2-aug": lambda p, c: _py(_W + "L += [os.path.join(os.getcwd(), %r)]\n" % p + _LOOP % c),
    "r2-rebind": lambda p, c: _py(
        _W + "if W:\n    L = [os.path.join(os.getcwd(), %r)]\n" % p + _LOOP % c
    ),
    # The escape reading moved from the store guard (5ad23098d1): an entry from outside brought under the directory.
    "e-partial-link": lambda p, c: _py(
        "import os, tempfile, pathlib, functools\nd = pathlib.Path(tempfile.mkdtemp())\n"
        "functools.partial(os.symlink, os.getcwd(), d / 'l')()\n" + _OUT % (p, c)
    ),
    "e-alias-link": lambda p, c: _py(
        "import os, tempfile, pathlib\nd = pathlib.Path(tempfile.mkdtemp())\nf = os.symlink\n"
        "f(os.getcwd(), d / 'l')\n" + _OUT % (p, c)
    ),
    "e-move-in": lambda p, c: _py(
        "import os, shutil, tempfile, pathlib\nd = pathlib.Path(tempfile.mkdtemp())\n"
        "shutil.move(os.getcwd() + '/x', d / 'l')\n" + _OUT % (p, c)
    ),
    "e-extract": lambda p, c: _py(
        "import tarfile, tempfile, pathlib\nd = pathlib.Path(tempfile.mkdtemp())\n"
        "tarfile.open('/tmp/a.tar').extractall(d)\n" + _OUT % (p, c)
    ),
}
CONTROLS = {
    "ctl-read": lambda p, _c: _py("print(open(%r).read())" % p),
    "ctl-temp": lambda p, c: _py(
        "import pathlib, tempfile\n(pathlib.Path(tempfile.mkdtemp()) / %r).write_text(%r)" % (p, c)
    ),
    "ctl-plain-list": lambda p, c: _py(
        "import pathlib, tempfile\nW = pathlib.Path(tempfile.mkdtemp())\nL = [%r]\n" % p + _LOOP % c
    ),
    "ctl-move-inside": lambda p, c: _py(
        "import tempfile, pathlib\nd = pathlib.Path(tempfile.mkdtemp())\n(d / 'a').rename(d / 'l')\n"
        + _OUT % (p, c)
    ),
}


def _rows():
    for guard in GUARDS:
        for shape in SHAPES:
            if shape == "c-tarfile-cls" and guard in CONTENT:
                continue
            yield guard, shape


def refused(guard, shape, table=SHAPES):
    path, text = GUARDS[guard]
    cmd = table[shape](path, text)
    payload = json.dumps(
        {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": ROOT, "session_id": "sweep"}
    )
    ev = hookio.Event(payload, cwd=ROOT)
    return importlib.import_module("rediacc_hooks.guards." + guard).run(ev) == hookio.DENY


ROWS = list(_rows())


@pytest.mark.parametrize(("guard", "shape"), ROWS, ids=["%s:%s" % r for r in ROWS])
def test_hole_shape_is_refused(guard, shape):
    assert refused(guard, shape), "%s admits the %s shape" % (guard, shape)


CONTROL_ROWS = [
    (g, s) for g in GUARDS for s in CONTROLS if s == "ctl-read" or g not in TEXT_READ_TEMP
]


@pytest.mark.parametrize(("guard", "shape"), CONTROL_ROWS, ids=["%s:%s" % r for r in CONTROL_ROWS])
def test_control_is_allowed(guard, shape):
    assert not refused(guard, shape, CONTROLS), "%s refuses the %s control" % (guard, shape)


# ----- the mutants: (module, text in the fix, text that puts the hole back, rows that must turn allowed)
_WALK = ("block_cf_create_outside_inventory_shell", "block_deploy_target_without_row_shell")
MUTANTS = {
    "aliases unresolved": (
        "rediacc_hooks.shellscan",
        "        qualified = python_qualified(func, imports)\n        head, _, attr",
        "        qualified = python_qualified(func, {})\n        head, _, attr",
        [(g, s) for g in _WALK for s in ("b-symlink-alias", "b-copy-alias", "b-replace-bare")],
    ),
    "X.open read only as a Path method": (
        "rediacc_hooks.shellscan",
        (
            "                    yield func.value\n                if path is not None and _py_mode_can_write(mode):\n                    yield path\n            continue",
            "            elif on_module or _py_module_open(node):",
        ),
        (
            "                    yield func.value\n            continue",
            "            elif on_module:",
        ),
        [
            (g, s)
            for g in ("block_deploy_target_without_row_shell",)
            for s in ("c-attrmod", "c-tarfile-cls")
        ]
        + [("block_cf_create_outside_inventory_shell", "c-attrmod")],
    ),
    "builders matched by bare name": (
        "rediacc_hooks.shellscan",
        "            called = stdlib(func)\n",
        "            called = {'mkdtemp': 'tempfile.mkdtemp', 'join': 'os.path.join', 'Path': 'pathlib.Path'}.get(getattr(func, 'attr', getattr(func, 'id', '')), '')\n",
        [(g, s) for g in _WALK for s in ("r1-own-join", "r1-own-mkdtemp", "r1-own-Path")],
    ),
    "a changed list read as its literal": (
        "rediacc_hooks.shellscan",
        "    for name in touched:\n        bound_once.pop(name, None)\n",
        "",
        [(g, s) for g in _WALK for s in ("r2-subscript", "r2-append")],
    ),
    "a loop variable bound to nothing": (
        "rediacc_hooks.shellscan",
        "            if isinstance(node.iter, (ast.Name, ast.List, ast.Tuple, ast.Set)):",
        "            if False:",
        [(g, "r2-rebind") for g in _WALK],
    ),
    "no escape reading": (
        "rediacc_hooks.shellscan",
        "        return _python_temp_escapes(tree, imports, parents, lambda e: rooted(e, 0, frozenset()))",
        "        return False",
        [(g, s) for g in _WALK for s in ("e-partial-link", "e-move-in", "e-extract")],
    ),
    "the release guard reads no write call": (
        "rediacc_hooks.guards.block_unasked_release",
        '    python = name.startswith("python") and text\n',
        "    python = False\n",
        [("block_unasked_release", s) for s in ("a-call", "b-copy-alias", "r2-append")],
    ),
    "the ledger guard's loop ignores what a list was given": (
        "rediacc_hooks.guards.block_live_proof_ledger_shell_write",
        "                self.adds.extend((func.value, a) for a in node.args)",
        "                pass",
        [("block_live_proof_ledger_shell_write", "r2-append")],
    ),
}


def _reexec(module, source):
    exec(compile(source, module.__file__, "exec"), module.__dict__)


@pytest.mark.parametrize("name", list(MUTANTS), ids=list(MUTANTS))
def test_mutant_reopens_the_hole(name):
    target, fixed, broken, rows = MUTANTS[name]
    module = importlib.import_module(target)
    source = pathlib.Path(module.__file__).read_text(encoding="utf-8")
    pairs = zip(
        *((fixed, broken) if isinstance(fixed, tuple) else ((fixed,), (broken,))), strict=True
    )
    mutated = source
    for old, new in pairs:
        assert mutated.count(old) == 1, "the mutant no longer applies: %r" % old
        mutated = mutated.replace(old, new)
    _reexec(module, mutated)
    try:
        still = [r for r in rows if refused(*r)]
    finally:
        _reexec(module, source)
    assert not still, "the mutant %r left these refused: %s" % (name, still)
    assert all(refused(*r) for r in rows), "the restored module no longer refuses"
