"""`shellscan.python_temp_rooted` and the walk's literal reading of a Python write (`_program_writes`).

The walk read `open(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')` as a write of `<cwd>/agent/ledgers/x.jsonl` whatever `d` was, so a program writing a scratch world under `tempfile.TemporaryDirectory()` was refused by every guard reading the walk as a repo store write. A target rooted under a directory the program creates fresh now gives no literal record. Every other root keeps the cwd record (the controls below), because an unread root may be the working directory: a fix that dropped every joined literal would pass the first half alone.
"""

import os

import pytest

from rediacc_hooks import shellscan

STORE = "agent/ledgers/x.jsonl"


def _py(body):
    return "python3 - <<'EOF'\nimport os, sys, pathlib, tempfile\n" + body + "\nEOF"


def _placed(cmd, cwd, env_prefix=""):
    """Whether the walk records a write of `<cwd>/agent/ledgers/x.jsonl`."""
    want = os.path.join(str(cwd), STORE)
    return any(path == want for path, _how in shellscan.writes(env_prefix + cmd, str(cwd)))


TEMP = [
    (
        "a TemporaryDirectory join",
        "with tempfile.TemporaryDirectory() as d:\n    open(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a TemporaryDirectory's name",
        "t = tempfile.TemporaryDirectory()\nopen(os.path.join(t.name, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a mkdtemp Path divided by the literal",
        "W = pathlib.Path(tempfile.mkdtemp(prefix='w-'))\n(W / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "a loop over literal names",
        "W = pathlib.Path(tempfile.mkdtemp())\nfor rel in ['agent/ledgers/x.jsonl', 'a.txt']:\n    (W / rel).write_text('x')",
    ),
    (
        "a loop over a dict literal's items",
        "W = pathlib.Path(tempfile.mkdtemp())\nF = {'agent/ledgers/x.jsonl': '{}'}\nfor rel, body in F.items():\n    (W / rel).write_text(body)",
    ),
    (
        "a joinpath",
        "W = pathlib.Path(tempfile.mkdtemp())\nW.joinpath('agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "a concatenation that starts with a slash",
        "d = tempfile.mkdtemp()\nopen(d + '/agent/ledgers/x.jsonl', 'a')",
    ),
    (
        "a link that stays inside the directory",
        "W = pathlib.Path(tempfile.mkdtemp())\n(W / 'l').symlink_to(W / 'agent')\n(W / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "an environment read",
        "d = tempfile.mkdtemp()\nos.environ.get('HOME')\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    # The controls of reviews c57154f8.1 and .2 and of the escape reading: the stdlib reached under an alias, a named list nothing changes, and a move inside the directory stay temp-rooted.
    (
        "the stdlib under import aliases",
        "from tempfile import mkdtemp as mk\nfrom os.path import join as j\nd = mk()\nopen(j(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a named list nothing changes",
        "W = pathlib.Path(tempfile.mkdtemp())\nL = ['agent/ledgers/x.jsonl']\nfor rel in L:\n    (W / rel).write_text('x')",
    ),
    (
        "a move inside the directory",
        "W = pathlib.Path(tempfile.mkdtemp())\n(W / 'a').rename(W / 'b')\n(W / 'b' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
]


@pytest.mark.parametrize(("label", "body"), TEMP, ids=[c[0] for c in TEMP])
def test_temp_rooted_write_is_not_placed_under_cwd(tmp_path, label, body):
    assert not _placed(_py(body), tmp_path), label


# Every root the predicate cannot prove fresh keeps the cwd record: no new admit path for a write that may land in the checkout.
PLACED = [
    ("a root at the checkout", "d = '.'\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')"),
    ("a root from the cwd", "d = os.getcwd()\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')"),
    ("a root from argv", "d = sys.argv[1]\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')"),
    (
        "a parameter shadowing a temporary name",
        "def w(d):\n    open(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')\nwith tempfile.TemporaryDirectory() as d:\n    pass\nw('.')",
    ),
    (
        "a loop variable over unread values",
        "with tempfile.TemporaryDirectory() as d:\n    pass\nfor d in sys.argv:\n    open(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a name rebound to the checkout",
        "d = tempfile.mkdtemp()\nd = '.'\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a temporary directory made under agent/",
        "d = tempfile.mkdtemp(dir='agent')\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a positional dir",
        "d = tempfile.mkdtemp('', 'p', '.')\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a prefix holding a slash",
        "d = tempfile.mkdtemp(prefix='../')\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "TMPDIR written by the program",
        "os.environ['TMPDIR'] = '.'\nd = tempfile.mkdtemp()\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "an alias of the environment",
        "e = os.environ\ne['TMPDIR'] = '.'\nd = tempfile.mkdtemp()\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "tempfile.tempdir rebound",
        "tempfile.tempdir = '.'\nd = tempfile.mkdtemp()\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a link out of the directory",
        "W = pathlib.Path(tempfile.mkdtemp())\n(W / 'l').symlink_to(os.getcwd())\n(W / 'l' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "an os.symlink out of the directory",
        "d = tempfile.mkdtemp()\nos.symlink('.', os.path.join(d, 'l'))\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a climb with ..",
        "d = tempfile.mkdtemp()\nopen(os.path.join(d, '..', 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a later part from an unread name",
        "def w(p):\n    open(os.path.join(tempfile.mkdtemp(), p, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a later part from an attribute",
        "d = tempfile.mkdtemp()\nopen(os.path.join(d, sys.prefix, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a sibling of the directory",
        "d = tempfile.mkdtemp()\nopen(d + 'agent/ledgers/x.jsonl', 'a')",
    ),
    (
        "exec in the program",
        "exec('d = 1')\nd = tempfile.mkdtemp()\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a link function imported under another name",
        "from os import symlink as s\nW = pathlib.Path(tempfile.mkdtemp())\ns('/home', W / 'l')\n(W / 'l' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "a link function reached through getattr",
        "W = pathlib.Path(tempfile.mkdtemp())\ngetattr(os, 'symlink')('/home', W / 'l')\n(W / 'l' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "a later part read from argv",
        "W = pathlib.Path(tempfile.mkdtemp())\n(W / sys.argv[1] / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    # Review c57154f8.1: a builder or maker the program defines or rebinds itself is not the stdlib one.
    (
        "a local join",
        "def join(a, b):\n    return b\nd = tempfile.mkdtemp()\nopen(join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a local mkdtemp",
        "def mkdtemp():\n    return '.'\nd = mkdtemp()\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a lambda bound to Path",
        "Path = lambda *a: a[-1]\nd = tempfile.mkdtemp()\nopen(Path(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    (
        "a module root rebound",
        "class F:\n    def mkdtemp(self):\n        return '.'\ntempfile = F()\nd = tempfile.mkdtemp()\nopen(os.path.join(d, 'agent/ledgers/x.jsonl'), 'a')",
    ),
    # Review c57154f8.2: a list the program changes after its literal holds what was put in it.
    (
        "a list element stored by subscript",
        "W = pathlib.Path(tempfile.mkdtemp())\nL = ['x']\nL[0] = os.path.join(os.getcwd(), 'agent/ledgers/x.jsonl')\nfor rel in L:\n    (W / rel).write_text('x')",
    ),
    (
        "a list appended to",
        "W = pathlib.Path(tempfile.mkdtemp())\nL = ['x']\nL.append(os.path.join(os.getcwd(), 'agent/ledgers/x.jsonl'))\nfor rel in L:\n    (W / rel).write_text('x')",
    ),
    (
        "a list grown by augmented assignment",
        "W = pathlib.Path(tempfile.mkdtemp())\nL = ['x']\nL += [os.path.join(os.getcwd(), 'agent/ledgers/x.jsonl')]\nfor rel in L:\n    (W / rel).write_text('x')",
    ),
    (
        "a list bound twice",
        "W = pathlib.Path(tempfile.mkdtemp())\nL = ['x']\nif W:\n    L = [os.path.join(os.getcwd(), 'agent/ledgers/x.jsonl')]\nfor rel in L:\n    (W / rel).write_text('x')",
    ),
    # The escape reading moved from the store guard (5ad23098d1): a link or mover handed on uncalled, an entry moved in, an archive extracted.
    (
        "a link function handed to partial",
        "import functools\nW = pathlib.Path(tempfile.mkdtemp())\nfunctools.partial(os.symlink, os.getcwd(), W / 'l')()\n(W / 'l' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "a link function bound to a name",
        "W = pathlib.Path(tempfile.mkdtemp())\nf = os.symlink\nf(os.getcwd(), W / 'l')\n(W / 'l' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "an entry moved in from outside",
        "import shutil\nW = pathlib.Path(tempfile.mkdtemp())\nshutil.move(os.getcwd() + '/x', W / 'l')\n(W / 'l' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "an archive extracted",
        "import tarfile\nW = pathlib.Path(tempfile.mkdtemp())\ntarfile.open('/tmp/a.tar').extractall(W)\n(W / 'l' / 'agent/ledgers/x.jsonl').write_text('x')",
    ),
    (
        "a temporary world beside a real store write",
        "with tempfile.TemporaryDirectory() as d:\n    open(os.path.join(d, 'a.txt'), 'a')\nopen('agent/ledgers/x.jsonl', 'a')",
    ),
]


@pytest.mark.parametrize(("label", "body"), PLACED, ids=[c[0] for c in PLACED])
def test_unproven_root_keeps_the_cwd_record(tmp_path, label, body):
    assert _placed(_py(body), tmp_path), label


@pytest.mark.parametrize("name", ["TMPDIR", "TEMP", "TMP"])
def test_temp_variable_on_the_command_line_withdraws(tmp_path, name):
    body = TEMP[0][1]
    assert not _placed(_py(body), tmp_path)
    assert _placed(_py(body), tmp_path, env_prefix=name + "=. ")
    assert _placed(_py(body), tmp_path, env_prefix="export %s=.; " % name)


def test_absolute_temp_literal_keeps_its_record(tmp_path):
    # An absolute literal was never placed under the cwd; it keeps its own record, since the directory it names is not fresh.
    cmd = _py("open('/tmp/w/agent/ledgers/x.jsonl', 'a')")
    assert ("/tmp/w/agent/ledgers/x.jsonl", "interpreter") in shellscan.writes(cmd, str(tmp_path))
