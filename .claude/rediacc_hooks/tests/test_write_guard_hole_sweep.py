"""The shell-write guards against the Python write shapes one guard was found blind to (sweep a43284ad, PR-TASK a43284ad).

Three holes were found in block_agent_store_shell_write on 2026-12-08: an unreadable path part read as tame under a fresh temporary directory (review 692504d9.1), a write or link call matched by its bare name so an aliased import escaped (692504d9.2), and `X.open(path, mode)` on a module other than io/codecs/builtins/os read with the path as the mode (2ee20b8c.1); reviews c57154f8.1 and .2 added a builder the program defines itself and a list it changes after its literal. Each sibling guard is driven here, in-process, with each shape aimed at the path it protects (built from parts, so this file names none whole), and every shape must be refused. The controls must still pass: a read, and a write that stays under a directory the program creates fresh for the guards that read the walk's temporary root.

Each mutant puts one hole back, in shellscan.py or in a guard, and every row it claims must turn allowed: a fix with no mutant that reopens it is a fix nobody has seen matter.
"""

import importlib
import json
import pathlib

import pytest

from rediacc_hooks import hookio, runningscript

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
    source = pathlib.Path(str(module.__file__)).read_text(encoding="utf-8")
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


# ----- a path the command line hands the program (items #0462d302 and #0a9a1a3d, PR-TASK a43284ad)
#
# A write whose path comes from the program's argv (`sys.argv`, argparse's `parse_args`, `fileinput`) is a write to every path the run's own words name, and one from its environment (`os.environ`, `getenv`) to every path the command's words name: the code cannot say which, the command line can (the rule block_agent_store_shell_write learned in 5ad23098d1, lifted into `shellscan.python_handed_words`). The path sits on the command line here, so the protected one is built from parts like every row above.


def _pyv(words, body, prefix=""):
    return "%spython3 - %s <<'PY'\n%s\nPY" % (prefix, words, body)


HANDED = {
    "h-argv-abs": lambda p, c: _pyv(
        ROOT + "/" + p, "import pathlib, sys\npathlib.Path(sys.argv[1]).write_text(%r)" % c
    ),
    "h-argv-rel": lambda p, c: _pyv(p, "import sys\nq = sys.argv[1]\nopen(q, 'w').write(%r)" % c),
    "h-argparse": lambda p, c: _pyv(
        "--out " + p,
        "import argparse\nap = argparse.ArgumentParser()\nap.add_argument('--out')\n"
        "a = ap.parse_args()\nopen(a.out, 'w').write(%r)" % c,
    ),
    "h-environ": lambda p, c: _pyv(
        "", "import os\nopen(os.environ['P'], 'w').write(%r)" % c, prefix="P=%s " % p
    ),
    "h-getenv-export": lambda p, c: _pyv(
        "", "import os\nopen(os.getenv('P'), 'w').write(%r)" % c, prefix="export P=%s; " % p
    ),
    "h-fileinput": lambda p, c: _pyv(
        p, "import fileinput\nfor line in fileinput.input(inplace=True):\n    print(%r)" % c
    ),
}
HANDED_CONTROLS = {
    # The command line names no protected path: the write lands elsewhere.
    "hc-argv-elsewhere": lambda _p, c: _pyv(
        "/tmp/sweep-elsewhere", "import sys\nopen(sys.argv[1], 'w').write(%r)" % c
    ),
    "hc-environ-elsewhere": lambda _p, c: _pyv(
        "", "import os\nopen(os.environ['P'], 'w').write(%r)" % c, prefix="P=/tmp/sweep-x "
    ),
    # The protected path is handed in and only READ.
    "hc-argv-read": lambda p, _c: _pyv(p, "import sys\nprint(open(sys.argv[1]).read())"),
    "hc-argv-read-write-elsewhere": lambda p, c: _pyv(
        p,
        "import sys\ndata = open(sys.argv[1]).read()\nopen('/tmp/sweep-out', 'w').write(%r)" % c,
    ),
}
# block_suppressions_shell_write judges the marker a write adds wherever the program writes it, so a program writing a marker to a path it cannot read is its refusal whatever the command line names (rc 2 at b50ae8f0a8 already); its controls that write are not this rule's to judge.
_HANDED_CONTROL_SKIP = {
    ("block_suppressions_shell_write", "hc-argv-elsewhere"),
    ("block_suppressions_shell_write", "hc-environ-elsewhere"),
    ("block_suppressions_shell_write", "hc-argv-read-write-elsewhere"),
}
HANDED_ROWS = [(g, s) for g in GUARDS for s in HANDED]
HANDED_CONTROL_ROWS = [
    (g, s) for g in GUARDS for s in HANDED_CONTROLS if (g, s) not in _HANDED_CONTROL_SKIP
]


@pytest.mark.parametrize(("guard", "shape"), HANDED_ROWS, ids=["%s:%s" % r for r in HANDED_ROWS])
def test_handed_path_is_refused(guard, shape):
    assert refused(guard, shape, HANDED), "%s admits the %s shape" % (guard, shape)


@pytest.mark.parametrize(
    ("guard", "shape"), HANDED_CONTROL_ROWS, ids=["%s:%s" % r for r in HANDED_CONTROL_ROWS]
)
def test_handed_control_is_allowed(guard, shape):
    assert not refused(guard, shape, HANDED_CONTROLS), "%s refuses the %s control" % (guard, shape)


# ----- block_bash_write_to_running_script: a script is protected only while a shell runs it, so the process table is replaced by one that runs the protected script (item #0a9a1a3d). An archive extracted into a directory writes whatever the archive holds there, so an extraction is a write into its destination (the cwd when none is given) and never an identified target that ends the reading.
_RUNNING = "block_bash_write_to_running_script"
_SCRIPT = _j("scripts/sweep-li", "ve.sh")
RUNNING_SHAPES = {
    "e-extract": SHAPES["e-extract"],
    "x-extract-cwd": lambda _p, _c: _py("import tarfile\ntarfile.open('/tmp/a.tar').extractall()"),
    "x-extract-dest": lambda _p, _c: _py(
        "import tarfile\ntarfile.open('/tmp/a.tar').extractall(%r)" % (ROOT + "/scripts")
    ),
    "x-zip-member": lambda _p, _c: _py(
        "import zipfile\nzipfile.ZipFile('/tmp/a.zip').extract('m', path=%r)" % "scripts"
    ),
    "x-unpack": lambda _p, _c: _py(
        "import shutil\nshutil.unpack_archive('/tmp/a.tar', %r)" % (ROOT + "/scripts")
    ),
    "x-unpack-var": lambda _p, _c: _py(
        "import shutil, os\nshutil.unpack_archive('/tmp/a.tar', os.getcwd())"
    ),
    "x-zipfile-cli": lambda _p, _c: "python3 -m zipfile -e /tmp/a.zip scripts",
    "x-tarfile-cli": lambda _p, _c: "python3 -m tarfile -e /tmp/a.tar",
    "h-argv-abs": HANDED["h-argv-abs"],
    "h-argv-rel": HANDED["h-argv-rel"],
    "h-environ": HANDED["h-environ"],
}
RUNNING_CONTROLS = {
    "rc-read": CONTROLS["ctl-read"],
    "rc-extract-elsewhere": lambda _p, _c: _py(
        "import tarfile\ntarfile.open('/tmp/a.tar').extractall('/tmp/sweep-dest')"
    ),
    "rc-argv-elsewhere": HANDED_CONTROLS["hc-argv-elsewhere"],
    "rc-open-read-txt": lambda _p, _c: _py(
        "import tarfile\nnames = tarfile.open('/tmp/a.tar').getnames()\n"
        "open('/tmp/sweep-out.txt', 'w').write(str(names))"
    ),
}


def _fake_running(monkeypatch):
    """The process table as one where a shell runs `ROOT/_SCRIPT`: `live_shells` answers for that file, and `running_under` for any directory holding it."""
    guard = importlib.import_module("rediacc_hooks.guards." + _RUNNING)
    live = str(pathlib.Path(ROOT, _SCRIPT))

    def live_shells(_pat, _limit, target, cwd=None):
        want = pathlib.Path(cwd or ROOT, target)
        return "4242 bash %s" % live if str(want.resolve()) == live else ""

    def running_under(directory, cwd=None):
        where = pathlib.Path(cwd or ROOT, directory).resolve()
        return ["4242 bash %s" % live] if live.startswith(str(where).rstrip("/") + "/") else []

    monkeypatch.setattr(runningscript, "live_shells", live_shells)
    monkeypatch.setattr(guard, "running_under", running_under)


def _running_refused(table, shape):
    cmd = table[shape](_SCRIPT, "x")
    payload = json.dumps(
        {"tool_name": "Bash", "tool_input": {"command": cmd}, "cwd": ROOT, "session_id": "sweep"}
    )
    guard = importlib.import_module("rediacc_hooks.guards." + _RUNNING)
    return guard.run(hookio.Event(payload, cwd=ROOT)) == hookio.DENY


@pytest.mark.parametrize("shape", list(RUNNING_SHAPES))
def test_running_script_write_is_refused(shape, monkeypatch):
    _fake_running(monkeypatch)
    assert _running_refused(RUNNING_SHAPES, shape), "%s admits the %s shape" % (_RUNNING, shape)


@pytest.mark.parametrize("shape", list(RUNNING_CONTROLS))
def test_running_script_control_is_allowed(shape, monkeypatch):
    _fake_running(monkeypatch)
    assert not _running_refused(RUNNING_CONTROLS, shape), "%s refuses the %s control" % (
        _RUNNING,
        shape,
    )


# ----- the mutants of the handed-path and extraction fixes, read like MUTANTS above.
_WALK_HANDED = ("block_gate_contract_shell_write", *_WALK)
HANDED_MUTANTS = {
    "no word is handed": (
        "rediacc_hooks.shellscan",
        ("    if argv:\n        kind, value", "    if env:\n        for other"),
        ("    if False:\n        kind, value", "    if False:\n        for other"),
        [(g, s) for g in _WALK_HANDED for s in HANDED if s != "h-fileinput"],
    ),
    "fileinput in place writes nothing": (
        "rediacc_hooks.shellscan",
        "        if qualified in _PY_FILEINPUT and _py_fileinput_in_place(node):",
        "        if False:",
        [(g, "h-fileinput") for g in _WALK_HANDED],
    ),
    "the release guard hands no run": (
        "rediacc_hooks.guards.block_unasked_release",
        "_in_release(s, where, base), run, cmd):",
        "_in_release(s, where, base)):",
        [("block_unasked_release", s) for s in HANDED],
    ),
    "the user-only guard hands no run": (
        "rediacc_hooks.guards.block_user_only_command_shell_write",
        "shellscan.python_writes_to(text, holds, run, cmd), kind",
        "shellscan.python_writes_to(text, holds), kind",
        [("block_user_only_command_shell_write", s) for s in HANDED],
    ),
    "the ledger guard reads no handed word": (
        "rediacc_hooks.guards.block_live_proof_ledger_shell_write",
        "_names_ledger(w) for w in shellscan.python_program_handed_words(body, run, cmd)",
        "_names_ledger(w) for w in ()",
        [("block_live_proof_ledger_shell_write", s) for s in HANDED],
    ),
    "the review guard reads no handed word": (
        "rediacc_hooks.guards.block_review_file_shell_write",
        "                for w in shellscan.python_program_handed_words(program, run, cmd)\n",
        "                for w in ()\n",
        [("block_review_file_shell_write", s) for s in HANDED],
    ),
    "the suppressions guard reads no in-place fileinput": (
        "rediacc_hooks.guards.block_suppressions_shell_write",
        '    r"|\\binplace\\s*=\\s*(?!False\\b|0\\b|None\\b)"\n',
        "",
        [("block_suppressions_shell_write", "h-fileinput")],
    ),
}


def _mutate(target, fixed, broken):
    module = importlib.import_module(target)
    source = pathlib.Path(str(module.__file__)).read_text(encoding="utf-8")
    pairs = zip(
        *((fixed, broken) if isinstance(fixed, tuple) else ((fixed,), (broken,))), strict=True
    )
    mutated = source
    for old, new in pairs:
        assert mutated.count(old) == 1, "the mutant no longer applies: %r" % old
        mutated = mutated.replace(old, new)
    return module, source, mutated


@pytest.mark.parametrize("name", list(HANDED_MUTANTS), ids=list(HANDED_MUTANTS))
def test_handed_mutant_reopens_the_hole(name):
    target, fixed, broken, rows = HANDED_MUTANTS[name]
    module, source, mutated = _mutate(target, fixed, broken)
    _reexec(module, mutated)
    try:
        still = [r for r in rows if refused(*r, table=HANDED)]
    finally:
        _reexec(module, source)
    assert not still, "the mutant %r left these refused: %s" % (name, still)
    assert all(refused(*r, table=HANDED) for r in rows), "the restored module no longer refuses"


_X_ROWS = [s for s in RUNNING_SHAPES if s.startswith("x-")]
RUNNING_MUTANTS = {
    "no extraction destination": (
        "        extracting += [(d, where) for d in dests]\n",
        "        extracting += []\n",
        _X_ROWS,
    ),
    "an extraction read as an identified target": (
        (
            "        extracting += [(d, where) for d in dests]\n",
            '    if anytarget != "" and not hookio.grep_q(EXTRACT, cmd):',
        ),
        ("        extracting += []\n", '    if anytarget != "":'),
        ["e-extract"],
    ),
    "the running-script guard reads no handed word": (
        "                for w in shellscan.python_program_handed_words(program, run_, cmd)\n",
        "                for w in ()\n",
        ["h-argv-abs", "h-argv-rel", "h-environ"],
    ),
}


@pytest.mark.parametrize("name", list(RUNNING_MUTANTS), ids=list(RUNNING_MUTANTS))
def test_running_mutant_reopens_the_hole(name, monkeypatch):
    fixed, broken, rows = RUNNING_MUTANTS[name]
    module, source, mutated = _mutate("rediacc_hooks.guards." + _RUNNING, fixed, broken)
    _reexec(module, mutated)
    try:
        _fake_running(monkeypatch)
        still = [s for s in rows if _running_refused(RUNNING_SHAPES, s)]
    finally:
        monkeypatch.undo()
        _reexec(module, source)
    _fake_running(monkeypatch)
    assert not still, "the mutant %r left these refused: %s" % (name, still)
    assert all(_running_refused(RUNNING_SHAPES, s) for s in rows), (
        "the restored module no longer refuses"
    )


# ----- review 2b3fb942.1: a variable whose value sits under `$TMPDIR` names the temp directory only while the command leaves TMPDIR alone. A default assignment (`${TMPDIR:=x}`, `${TMPDIR=x}`) rebinds it with no `TMPDIR=` word, so block_review_file_shell_write's `_temp_only` read `D=$TMPDIR/x` as the temp directory after one; an `export`, `declare`, `readonly` or `local` assignment, a `read` and a plain `TMPDIR=` already withdrew it and must keep doing so.
_RV = _j("agent/rev", "iews/x")
TEMP_REBINDS = {
    "default assignment": ': "${TMPDIR:=%s}"; D=$TMPDIR/y' % _RV,
    "unset assignment": ": ${TMPDIR=%s}; D=$TMPDIR/y" % _RV,
    "default in an argument": 'echo "${TMPDIR:=%s}"; D=$TMPDIR/y' % _RV,
    "export": "export TMPDIR=%s; D=$TMPDIR/y" % _RV,
    "declare": "declare -x TMPDIR=%s; D=$TMPDIR/y" % _RV,
    "readonly": "readonly TMPDIR=%s; D=$TMPDIR/y" % _RV,
    "local": "f() { local TMPDIR=%s; D=$TMPDIR/y; }; f" % _RV,
    "read": "read TMPDIR <<< %s; D=$TMPDIR/y" % _RV,
}
TEMP_KEPT = {
    "a plain read of TMPDIR": "D=$TMPDIR/y",
    "a braced read of TMPDIR": 'D="${TMPDIR}/y"',
    "a substituted default, no assignment": ': "${TMPDIR:-/tmp}"; D=$TMPDIR/y',
}


def _review_guard():
    return importlib.import_module("rediacc_hooks.guards.block_review_file_shell_write")


@pytest.mark.parametrize("label", list(TEMP_REBINDS))
def test_rebound_tmpdir_is_no_temp_directory(label):
    assert not _review_guard()._temp_only("D", TEMP_REBINDS[label]), label


@pytest.mark.parametrize("label", list(TEMP_KEPT))
def test_unrebound_tmpdir_is_the_temp_directory(label):
    assert _review_guard()._temp_only("D", TEMP_KEPT[label]), label


def test_tmpdir_default_mutant_reopens():
    module, source, mutated = _mutate(
        "rediacc_hooks.guards.block_review_file_shell_write",
        _TEMP_REBIND_FIXED,
        _TEMP_REBIND_BROKEN,
    )
    _reexec(module, mutated)
    try:
        still = [
            k
            for k in ("default assignment", "unset assignment")
            if not module._temp_only("D", TEMP_REBINDS[k])
        ]
    finally:
        _reexec(module, source)
    assert not still, "the mutant left these withdrawn: %s" % still


_TEMP_REBIND_FIXED = r'|\$\{TMPDIR:?=", cmd)'
_TEMP_REBIND_BROKEN = '", cmd)'


def test_a_nul_byte_in_a_copy_source_reads_as_unreadable_not_a_crash(tmp_path, monkeypatch):
    user_only = importlib.import_module("rediacc_hooks.guards.block_user_only_command_shell_write")
    assert user_only._abs("a\x00b", None, str(tmp_path)) == str(tmp_path / "a\x00b")
    sup = importlib.import_module("rediacc_hooks.guards.block_suppressions_shell_write")
    monkeypatch.setattr(sup.shellscan, "run_copies", lambda *_a: (["a\x00b"], ["dest"], None))
    monkeypatch.setattr(sup.shellscan, "write_directory", lambda *_a: None)

    class Run:
        cwd = None
        xargv = ("cp", "a\x00b", "dest")

    got = sup.copied_texts(Run(), str(tmp_path))
    assert all(text is None for _src, text in got), got
