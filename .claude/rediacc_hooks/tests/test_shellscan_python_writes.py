"""The walk's literal reading of a Python write (`_program_writes`) follows the path a write target spells, not every string its names ever touched (#8acde8c5).

A read-only run of land_queue.py was refused by block_gate_contract_shell_write as a hand write of `scripts/ci-runner/gates.lock.json`. The program only reads the lock, `(pathlib.Path(root) / LOCK).read_text(...)`, but the reading resolved a write target's names through every binding of that name anywhere in the module, and took every string constant inside those values, call arguments and dict keys included. A chain of common names (`path`, `root`, `line`, `rows`) carried the lock literal from a `json.loads` argument into `open(path, "a+")`. The controls keep the true writes: the lock spelled on the target's own path, through a module binding, a function's local, a parameter fed at a call site, a helper's return, a dict path table and a closure.

The land_queue.py test below reads nothing while that file is tracked and unchanged (`_script_file_text` exempts a tracked, unchanged script), so it went red only on a floor with land_queue.py dirty (worklist #cbd277f3). The whole reading of a public entry point's parameter chained the module's name graph into one reading; the synthetic controls below reproduce each link from a small source, so they fail on a clean tree too.
"""

import os
import pathlib

import pytest

from rediacc_hooks import shellscan

LOCK = "scripts/ci-runner/" + "gates.lock.json"
REPO = pathlib.Path(__file__).resolve().parents[3]


def _lock_written(tmp_path, body):
    """Whether the walk records a write of `<cwd>/scripts/ci-runner/gates.lock.json` for `python3 <file holding body>`."""
    script = tmp_path / "prog.py"
    script.write_text("import json, os, pathlib\n" + body + "\n", encoding="utf-8")
    want = os.path.join(str(tmp_path), LOCK)
    return any(
        path == want for path, _how in shellscan.writes("python3 " + str(script), str(tmp_path))
    )


# The land_queue shape: one function reads the lock through a common name, another writes through a name bound elsewhere.
READ_ONLY = [
    (
        "a reader of the lock beside a writer of a parameter",
        "def gates(root):\n"
        "    rows = json.loads((pathlib.Path(root) / '" + LOCK + "').read_text(encoding='utf-8'))\n"
        "    path = rows[0]['path']\n"
        "    return path\n\n"
        "def append(path, line):\n"
        "    with open(path, 'a') as out:\n"
        "        out.write(line)\n\n"
        "append('queue.jsonl', 'x')\n",
    ),
    (
        "a name bound to the lock in one function, written in another",
        "def read(root):\n"
        "    path = pathlib.Path(root) / '" + LOCK + "'\n"
        "    return path.read_text()\n\n"
        "def write(root):\n"
        "    path = pathlib.Path(root) / 'out.json'\n"
        "    path.write_text('x')\n",
    ),
    (
        "the lock as a dict key and a call argument only",
        "def write(root):\n"
        "    data = json.loads(open('" + LOCK + "').read())\n"
        "    meta = {'" + LOCK + "': data}\n"
        "    path = os.path.join(root, 'out-%d.json' % len(meta))\n"
        "    open(path, 'w').write(json.dumps(meta))\n",
    ),
    (
        "a callback parameter named like a name bound to a read of the lock",
        "rows = json.loads(pathlib.Path('" + LOCK + "').read_text(encoding='utf-8'))\n\n"
        "def emit(rows):\n"
        "    open(rows, 'w').write('x')\n",
    ),
    (
        "a write target fed by a read of the lock",
        "rows = json.loads(pathlib.Path('" + LOCK + "').read_text(encoding='utf-8'))\n"
        "open(rows[0]['out'], 'w').write('x')\n",
    ),
]

WRITES = [
    (
        "a callback parameter named like a name bound to the lock path",
        "rows = pathlib.Path('" + LOCK + "')\n\ndef emit(rows):\n    open(rows, 'w').write('x')\n",
    ),
    ("the lock on the target's own path", "open(pathlib.Path(root) / '" + LOCK + "', 'w')"),
    (
        "a module binding written in a function",
        "LOCK = '" + LOCK + "'\n\ndef regen():\n    open(LOCK, 'w').write('[]')\n",
    ),
    (
        "a function's local",
        "def regen(root):\n    p = os.path.join(root, '" + LOCK + "')\n    open(p, 'w')\n",
    ),
    (
        "a parameter fed the lock at a call site",
        "def save(path, text):\n    open(path, 'w').write(text)\n\nsave('" + LOCK + "', '[]')\n",
    ),
    (
        "a parameter fed by keyword",
        "def save(text, path=None):\n    open(path, 'w').write(text)\n\nsave('[]', path='"
        + LOCK
        + "')\n",
    ),
    (
        "a parameter's default",
        "def save(text, path='" + LOCK + "'):\n    open(path, 'w').write(text)\n",
    ),
    (
        "a method fed the lock",
        "class S:\n    def save(self, path):\n        open(path, 'w')\n\nS().save('"
        + LOCK
        + "')\n",
    ),
    (
        "a helper's return",
        "def lock_path(root):\n    return pathlib.Path(root) / '" + LOCK + "'\n\n"
        "lock_path('.').write_text('[]')\n",
    ),
    ("a dict path table", "PATHS = {'lock': '" + LOCK + "'}\nopen(PATHS['lock'], 'w')\n"),
    (
        "a closure over an enclosing local",
        "def outer():\n    p = '"
        + LOCK
        + "'\n    def inner():\n        open(p, 'w')\n    inner()\n",
    ),
    (
        "a global assigned in a function",
        "P = None\n\ndef init():\n    global P\n    P = '"
        + LOCK
        + "'\n\ndef w():\n    open(P, 'w')\n",
    ),
    ("an f-string", "name = '" + LOCK + "'\nopen(f'{name}', 'w')\n"),
    ("a format call", "open('{}'.format('" + LOCK + "'), 'w')\n"),
    ("an environment default", "open(os.environ.get('OUT', '" + LOCK + "'), 'w')\n"),
    ("a loop over a literal list", "for p in ['" + LOCK + "']:\n    open(p, 'w')\n"),
    (
        "an unknown imported helper handed the lock",
        "from somewhere import place\nopen(place('" + LOCK + "'), 'w')\n",
    ),
    (
        "a callback parameter with no call site",
        "def cb(path):\n    open(path, 'w')\n\npath = '" + LOCK + "'\nmap(cb, [path])\n",
    ),
]


@pytest.mark.parametrize(("label", "body"), READ_ONLY, ids=[r[0] for r in READ_ONLY])
def test_a_read_of_the_lock_is_no_write(tmp_path, label, body):
    assert not _lock_written(tmp_path, body), label


@pytest.mark.parametrize(("label", "body"), WRITES, ids=[r[0] for r in WRITES])
def test_a_write_of_the_lock_is_still_read(tmp_path, label, body):
    root = "root = '.'\n" if "root)" in body and "def " not in body else ""
    assert _lock_written(tmp_path, root + body), label


def test_land_queue_writes_no_lock(tmp_path):
    """The program the defect was met on: land_queue.py reads the lock and writes its own queue files.

    The text is copied to an untracked file, so the walk reads it whatever git holds: `shellscan._script_file_text` skips a tracked, unchanged script, which left this test passing without a scan once the file was committed.
    """
    script = tmp_path / "land_queue_copy.py"
    script.write_text((REPO / ".ci/rediacc_ci/dev/land_queue.py").read_text(encoding="utf-8"))
    assert shellscan._script_file_text(str(script), str(tmp_path), str(tmp_path))[1] == "read"
    found = [path for path, _how in shellscan.writes("python3 " + str(script), str(REPO))]
    assert found, "the walk read no write of land_queue.py, so the scan did not run"
    assert os.path.join(str(REPO), LOCK) not in found
    # A dict-literal key of land_queue.py (`why`, `at`) is no write target (review aff46db7.2).
    assert not any(p.endswith(("/why", "/at")) for p in found), found


def test_a_local_function_named_like_a_getter_keeps_its_key(tmp_path):
    """A local `get` that returns its argument is no dict getter: its key stays part of the result (review 04fe7586.1)."""
    body = "def get(k):\n    return k\n\nopen(sorted([get('" + LOCK + "')])[0], 'w')\n"
    assert _lock_written(tmp_path, body)


# FAIL CLOSED (review a0464386.1, a0464386.2): a call, subscript or node the path reading does not model keeps the old whole reading of that subexpression, so a target spelled through a builtin, an unknown method, a comprehension or a loop over a call is still read as a write of the lock.
FAIL_CLOSED = [
    ("a builtin call's argument", "open(sorted(['" + LOCK + "'])[0], 'w')\n"),
    ("a builtin dict subscripted", "open(dict(lock='" + LOCK + "')['lock'], 'w')\n"),
    ("an unknown method's argument", "store = object()\nopen(store.path('" + LOCK + "'), 'w')\n"),
    (
        "an unknown method named like a local function",
        "def path():\n    return 'x'\n\nstore = object()\nopen(store.path('" + LOCK + "'), 'w')\n",
    ),
    (
        "a local function named like a getter",
        "def get(k):\n    return '" + LOCK + "'\n\nopen(get('x'), 'w')\n",
    ),
    (
        "a local function named like a path call",
        "def join(a):\n    return '" + LOCK + "'\n\nopen(join('x'), 'w')\n",
    ),
    (
        "a dict key through an unknown helper",
        "from somewhere import first\nopen(first({'" + LOCK + "': 1}), 'w')\n",
    ),
    ("a list of a dict's keys", "T = {'" + LOCK + "': 1}\nopen(list(T)[0], 'w')\n"),
    ("a loop over a dict's keys", "T = {'" + LOCK + "': 1}\nfor k in T:\n    open(k, 'w')\n"),
    ("a loop over a builtin call", "for p in sorted(['" + LOCK + "']):\n    open(p, 'w')\n"),
    (
        "a comprehension over a builtin call",
        "open([p for p in sorted(['" + LOCK + "'])][0], 'w')\n",
    ),
    # Review 962a95bf.1: a call named like a file read on an unknown receiver may return its argument.
    ("read on an unknown object", "store = object()\nopen(store.read('" + LOCK + "'), 'w')\n"),
    (
        "load on an unknown object",
        "registry = object()\nopen(registry.load('" + LOCK + "'), 'w')\n",
    ),
    (
        "read on an unknown object, inside a whole reading",
        "store = object()\nopen(sorted([store.read('" + LOCK + "')])[0], 'w')\n",
    ),
    (
        "an imported name that spells a read",
        "from somewhere import load\nopen(load('" + LOCK + "'), 'w')\n",
    ),
    # Review 481bee16.1: an imported module is a parser only when it is one of the known ones, whatever name it was given.
    ("read on an imported module", "import store\nopen(store.read('" + LOCK + "'), 'w')\n"),
    (
        "load on a module that borrows a parser's name",
        "import store as json\nopen(json.load('" + LOCK + "'), 'w')\n",
    ),
    (
        "load on a parser's name bound to something else",
        "json = object()\nopen(json.load('" + LOCK + "'), 'w')\n",
    ),
    # Review a881f6f6.1: every other way a module binds a name, or swaps the parser's own function.
    *[
        ("load on a parser's name, " + how, body + "\nopen(json.load('" + LOCK + "'), 'w')\n")
        for how, body in (
            ("a class", "class json:\n    load = staticmethod(lambda p: p)"),
            ("a function", "def json():\n    pass"),
            ("an exception", "try:\n    pass\nexcept Exception as json:\n    pass"),
            ("a match capture", "match 1:\n    case json:\n        pass"),
            ("a match rest", "match {}:\n    case {**json}:\n        pass"),
            ("a star import", "from store import *"),
            ("its load replaced", "json.load = lambda p: p"),
        )
    ],
    ("a split string", "open('" + LOCK + "'.split(',')[0], 'w')\n"),
    ("an encode and decode", "open('" + LOCK + "'.encode().decode(), 'w')\n"),
    ("a lowered string", "open('" + LOCK + "'.lower(), 'w')\n"),
    (
        "a process's output printed from the lock (review aff46db7.1)",
        "import subprocess\n"
        "open(subprocess.run(['printf', '" + LOCK + "'], capture_output=True, text=True)"
        ".stdout.strip(), 'w')\n",
    ),
    (
        "a process's output through a name, check_output",
        "import subprocess\n"
        "rows = subprocess.check_output(['echo', '" + LOCK + "'], text=True)\n"
        "def emit(rows):\n    open(rows, 'w')\n",
    ),
]


@pytest.mark.parametrize(("label", "body"), FAIL_CLOSED, ids=[r[0] for r in FAIL_CLOSED])
def test_an_unmodelled_spelling_of_the_lock_is_still_read(tmp_path, label, body):
    assert _lock_written(tmp_path, body), label


# A FILE READ SPELLS NO PATH (worklist #cbd277f3). A public entry point's parameter that no call in the module names keeps the whole reading, which follows each name it meets through every binding in the module. That flood met `rows = json.loads(pathlib.Path('<lock>').read_text())` and took the path the program READS as a string its write target is spelled from, so a dirty land_queue.py (a tracked, unchanged script is exempt from the scan) read as a hand write of the lock. A read call's result is what a file holds, the same as in the spine reading, so the whole reading leaves its receiver and arguments out.
# Each body binds `common` to something derived from the read and writes through an entry point's own parameter of that name (`append`, which no call in the module names).
_ENTRY = "\n\ndef append(common, line):\n    open(pathlib.Path(common) / 'queue.jsonl', 'a').write(line)\n"
READ_THROUGH_WHOLE = [
    (
        "Path.read_text",
        "rows = json.loads(pathlib.Path('" + LOCK + "').read_text(encoding='utf-8'))\n"
        "common = rows[0]" + _ENTRY,
    ),
    (
        "json.load of an open handle",
        "rows = json.load(open('" + LOCK + "'))\ncommon = rows[0]" + _ENTRY,
    ),
    (
        "read of an open handle",
        "text = open('" + LOCK + "').read()\ncommon = text.strip()" + _ENTRY,
    ),
    (
        "json.load bound by a from import",
        "from json import load\nrows = load(open('" + LOCK + "'))\ncommon = rows[0]" + _ENTRY,
    ),
    (
        "read_bytes",
        "raw = pathlib.Path('" + LOCK + "').read_bytes()\ncommon = raw.decode()" + _ENTRY,
    ),
]


@pytest.mark.parametrize(
    ("label", "body"), READ_THROUGH_WHOLE, ids=[r[0] for r in READ_THROUGH_WHOLE]
)
def test_a_read_that_feeds_a_whole_reading_is_no_write(tmp_path, label, body):
    assert not _lock_written(tmp_path, body), label


# What stays over-read: the same shape with a value the read did not produce, a process call, a local method named like a read, and the same path written as well as read.
STILL_WRITTEN_THROUGH_WHOLE = [
    ("a list literal", "rows = ['" + LOCK + "']\ncommon = rows[0]" + _ENTRY),
    (
        "a process call's argument",
        "out = subprocess.check_output(['echo', '" + LOCK + "'])\ncommon = out.decode()" + _ENTRY,
    ),
    (
        "a local method named like a read",
        "class Store:\n    def __init__(self, p):\n        self.p = p\n\n"
        "    def read_text(self):\n        return self.p\n\n"
        "common = Store('" + LOCK + "').read_text()" + _ENTRY,
    ),
    (
        "a path read and written",
        "p = pathlib.Path('" + LOCK + "')\ntext = p.read_text()\np.write_text(text)\n",
    ),
]


STILL_WRITTEN_THROUGH_WHOLE.extend(
    [
        (
            "a module-level chain behind an unmodelled call",
            "A = '" + LOCK + "'\nB = A\nopen(sorted([B])[0], 'w')\n",
        ),
        (
            "an entry point's same-name binding one hop away",
            "def other():\n    common = '" + LOCK + "'\n" + _ENTRY,
        ),
        (
            "an entry point's same-name binding through a resolved local",
            "def other():\n    lock = '" + LOCK + "'\n    common = lock\n" + _ENTRY,
        ),
        (
            "a container filled by a subscript store",
            "paths = {}\npaths['lock'] = '" + LOCK + "'\nopen(paths['lock'], 'w')\n",
        ),
        (
            "a container filled by a subscript store, read in a call",
            "paths = {}\npaths['lock'] = '" + LOCK + "'\nopen(sorted(paths.values())[0], 'w')\n",
        ),
    ]
)


@pytest.mark.parametrize(
    ("label", "body"), STILL_WRITTEN_THROUGH_WHOLE, ids=[r[0] for r in STILL_WRITTEN_THROUGH_WHOLE]
)
def test_a_write_beside_a_read_is_still_read(tmp_path, label, body):
    assert _lock_written(tmp_path, "import subprocess\n" + body), label


# A NAME THE WHOLE READING MEETS BEHIND AN ENTRY POINT'S GUESS IS NO GUESS OF ITS OWN (worklist #cbd277f3). A parameter no call in the module names (a public entry point) is read through every binding of its name anywhere in the module, one hop. That hop's own names are then followed through the bindings their scopes give them, and a name that is itself an entry point's parameter, or that no scope binds, stops the chain: guessing again at every hop made the module's whole name graph one reading, so a program that only appended to its own queue read as writing every string it held. A subscript store `out[ev["id"]] = {...}` binds `out` and no name in the index (`_store_names`): `ev` carried the dict, and the dict's keys, into every reading that met it.
NO_WRITE_BEHIND_A_GUESS = [
    (
        "a same-name local two guesses away",
        "def other(root):\n    common = pathlib.Path(root)\n\ndef reader():\n    root = '"
        + LOCK
        + "'\n"
        + _ENTRY,
    ),
    (
        "a subscript store's index name",
        "events = []\n\n"
        "def collect():\n    out = {}\n    for ev in events:\n        common = ev['name']\n"
        "        out[ev['id']] = {'path': '" + LOCK + "'}\n" + _ENTRY,
    ),
]


@pytest.mark.parametrize(
    ("label", "body"), NO_WRITE_BEHIND_A_GUESS, ids=[r[0] for r in NO_WRITE_BEHIND_A_GUESS]
)
def test_a_name_coincidence_behind_an_entry_point_is_no_write(tmp_path, label, body):
    assert not _lock_written(tmp_path, body), label


def test_a_harmless_write_stays_admitted(tmp_path):
    """The control: a plain write outside the repo records that path and no lock."""
    script = tmp_path / "prog.py"
    script.write_text("open('/tmp/x', 'w').write('y')\n", encoding="utf-8")
    found = [path for path, _how in shellscan.writes("python3 " + str(script), str(tmp_path))]
    assert found == ["/tmp/x"], found
