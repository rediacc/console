"""`.ci/rediacc_ci/quality/guard_reach.py`: what each hook guard's suite can reach, which decides the suites check:ci-guard-mutations runs for a changed module.

THREE LAYERS. Planted checkouts pin each route the reader follows and each thing it refuses to decide. One reading of the real tree pins the numbers the scope is for, and that no exemption outlives its site. The last layer compares the reader with Python itself: it runs three real suites under an audit hook that records every file each interpreter opens, and a file opened that the reader does not list is a HOLE, the one error that costs a verdict. All 72 suites were compared under strace on 2026-12-22 (4,224 files seen, none missed by a guard that is not wide); the three here are the bounded standing check: a plain guard, one whose suite runs git and its hooks, and one that imports the Stop hook's `wl_*` modules.
"""

import importlib
import os
import pathlib
import re
import subprocess
import sys

import pytest

gr = importlib.import_module("rediacc_ci.quality.guard_reach")
REPO = pathlib.Path(__file__).resolve().parents[3]
DEFECT = 'DEFECT = ("return 1", "return 0")\n'
HOOKIO = gr.HOOKS + "/hookio.py"


# --------------------------------------------------------------------------- planted checkouts


def _reach(root: pathlib.Path, guard: str, files: dict[str, str]) -> dict:
    """The reach of one guard whose body is `guard`, in a checkout holding `files` too."""
    planted = {
        gr.HOOKS + "/__init__.py": "",
        gr.GUARDS + "/__init__.py": "",
        ".ci/rediacc_ci/__init__.py": "",
        gr.GUARDS + "/block_x.py": DEFECT + guard,
        **files,
    }
    for rel, text in planted.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding="utf-8")
    return gr.read(root)["guards"]["block_x"]


CI = ".ci/rediacc_ci/"
STOP = ".claude/hooks/stop/"
LEAF = "X = 1\n"
RUN = "def run(ev):\n    "


@pytest.mark.parametrize(
    ("guard", "files", "want"),
    [
        pytest.param(
            "from rediacc_ci import a\n", {CI + "a.py": LEAF}, CI + "a.py", id="from-import"
        ),
        pytest.param(
            "import rediacc_ci.a as z\n", {CI + "a.py": LEAF}, CI + "a.py", id="import-as"
        ),
        pytest.param(
            "from rediacc_ci import a\n",
            {
                CI + "a.py": "from .sub import b\n",
                CI + "sub/__init__.py": "",
                CI + "sub/b.py": LEAF,
            },
            CI + "sub/b.py",
            id="relative-import-two-hops",
        ),
        pytest.param(
            "from rediacc_ci import a\n",
            {CI + "a.py": "from rediacc_ci.sub import b\n", CI + "sub/__init__.py": ""},
            CI + "sub/__init__.py",
            id="package-init-on-the-way",
        ),
        pytest.param(RUN + "import wl_y\n", {STOP + "wl_y.py": LEAF}, STOP + "wl_y.py", id="flat"),
        pytest.param(
            RUN + "_help()\ndef _help():\n    from rediacc_ci import a\n",
            {CI + "a.py": LEAF},
            CI + "a.py",
            id="function-level-import",
        ),
        pytest.param(
            "import subprocess, sys\n"
            + RUN
            + 'subprocess.run([sys.executable, "-m", "rediacc_ci.a"])\n',
            {
                CI + "a.py": 'if __name__ == "__main__":\n    from rediacc_ci import b\n',
                CI + "b.py": LEAF,
            },
            CI + "b.py",
            id="python-m-runs-its-main-block",
        ),
        pytest.param(
            "import subprocess\n"
            + RUN
            + 'subprocess.run("cd x && python3 -m rediacc_ci.a -v", shell=True)\n',
            {CI + "a.py": "import rediacc_ci.b\n", CI + "b.py": LEAF},
            CI + "b.py",
            id="shell-string",
        ),
        pytest.param(
            "import subprocess\n"
            "def _sh(argv):\n    return subprocess.run(argv)\n"
            + RUN
            + '_sh(["python3", "tool.py"])\n',
            {CI + "tool.py": "import rediacc_ci.b\n", CI + "b.py": LEAF},
            CI + "b.py",
            id="script-through-a-wrapper",
        ),
        pytest.param(
            "import importlib.util, pathlib\nHERE = pathlib.Path(__file__).resolve().parent\n"
            "def _load(name, path):\n    return importlib.util.spec_from_file_location(name, path)\n"
            + RUN
            + '_load("m", HERE.parent / "mod.py")\n',
            {gr.HOOKS + "/mod.py": "import rediacc_ci.b\n", CI + "b.py": LEAF},
            CI + "b.py",
            id="load-by-path-through-a-helper",
        ),
        pytest.param(
            'import importlib\nNAMES = ("a", "b")\n'
            + RUN
            + 'for n in NAMES:\n        importlib.import_module("rediacc_ci." + n)\n',
            {CI + "a.py": LEAF, CI + "b.py": LEAF},
            CI + "b.py",
            id="name-composed-from-literals",
        ),
        pytest.param(
            "import importlib, os\n"
            + RUN
            + 'importlib.import_module("rediacc_ci.sub.%s" % os.environ["N"])\n',
            {CI + "sub/__init__.py": "", CI + "sub/b.py": LEAF},
            CI + "sub/b.py",
            id="unknown-tail-reaches-the-package",
        ),
        pytest.param(
            "import pathlib\n"
            + RUN
            + 'list((pathlib.Path(__file__).resolve().parents[3] / ".ci/rediacc_ci/sub").glob("*.py"))\n',
            {CI + "sub/b.py": LEAF},
            CI + "sub/b.py",
            id="listing-of-a-known-directory",
        ),
        pytest.param(
            RUN + "import rediacc_ci.a as a\n    return getattr(a, 'late')()\n",
            {CI + "a.py": "def late():\n    import rediacc_ci.b\n", CI + "b.py": LEAF},
            CI + "b.py",
            id="function-named-by-getattr",
        ),
    ],
)
def test_the_route_is_followed(tmp_path, guard: str, files: dict[str, str], want: str) -> None:
    row = _reach(tmp_path, guard, {**files, CI + "nobody.py": LEAF})
    assert want in row["reach"]
    assert row["wide"] is None
    assert CI + "nobody.py" not in row["reach"], "CONTROL: a module nothing names is not reached"


@pytest.mark.parametrize(
    ("guard", "why"),
    [
        ("import importlib, os\n" + RUN + 'importlib.import_module(os.environ["N"])\n', "loads"),
        ("import runpy, sys\n" + RUN + "runpy.run_path(sys.argv[1])\n", "loads"),
        (
            "import os, pathlib\n"
            + RUN
            + "list(os.walk(pathlib.Path(__file__).resolve().parents[3]))\n",
            "walks a shared tree",
        ),
        (
            "import pathlib\n" + RUN + 'list(pathlib.Path(ev.cwd).glob("*.py"))\n',
            "lists a directory",
        ),
        (
            "import pathlib, subprocess\nREPO = pathlib.Path(__file__).resolve().parents[3]\n"
            + RUN
            + 'subprocess.run(["git", "-C", str(REPO), "ls-files"])\n',
            "every tracked file",
        ),
        ("from rediacc_ci import broken\n", "does not parse"),
    ],
)
def test_what_cannot_be_decided_is_wide(tmp_path, guard: str, why: str) -> None:
    row = _reach(tmp_path, guard, {CI + "broken.py": "def (:\n", CI + "a.py": LEAF})
    assert why in (row["wide"] or "")


def test_a_mention_that_opens_nothing_is_not_followed(tmp_path) -> None:
    """The other direction: a compared name, a docstring and a function nobody calls reach nothing, or every guard would reach every module."""
    row = _reach(
        tmp_path,
        '"""rediacc_ci.doc"""\nfrom rediacc_ci import a\n' + RUN + "return a.used(ev)\n",
        {
            CI + "a.py": 'NAME = "tested.py"\n'
            "def used(ev):\n    return ev.base == NAME or ev.base.endswith('tested.py')\n"
            "def unused():\n    import rediacc_ci.late\n",
            CI + "tested.py": LEAF,
            CI + "late.py": LEAF,
            CI + "doc.py": LEAF,
        },
    )
    assert CI + "a.py" in row["reach"]
    assert {CI + "tested.py", CI + "late.py", CI + "doc.py"}.isdisjoint(row["reach"])
    assert row["wide"] is None


def test_a_changed_file_that_does_not_parse_is_reported(tmp_path) -> None:
    _reach(tmp_path, LEAF, {CI + "broken.py": "def (:\n"})
    assert gr.read(tmp_path)["unparsed"] == {}, "CONTROL: nothing reaches it"
    assert list(gr.read(tmp_path, [CI + "broken.py"])["unparsed"]) == [CI + "broken.py"]


# --------------------------------------------------------------------------- the real tree


@pytest.fixture(scope="module")
def reader():
    return gr.Reader(gr.Index(REPO))


@pytest.fixture(scope="module")
def live(reader) -> dict:
    return gr.read_with(reader)["guards"]


def _runs(live: dict, rel: str) -> int:
    return sum(1 for row in live.values() if rel in row["reach"] or row["wide"])


def test_the_real_tree_is_scoped(live: dict) -> None:
    few, all_of_them = _runs(live, CI + "dev/land_queue.py"), _runs(live, HOOKIO)
    shared = _runs(live, STOP + "wl_core.py")
    print("land_queue %d, wl_core %d, hookio %d of %d" % (few, shared, all_of_them, len(live)))
    assert len(live) > 80
    assert 0 < few < len(live) / 2
    assert few < shared < len(live)
    assert all_of_them == len(live)


def test_every_guard_reaches_its_own_files(live: dict) -> None:
    for stem, row in live.items():
        own = {"%s/%s.py" % (gr.GUARDS, stem), "%s/test-%s.py" % (gr.GUARDS, stem)}
        assert {rel for rel in own if (REPO / rel).is_file()} <= set(row["reach"]), stem


def test_no_exemption_outlives_its_site(reader, live: dict) -> None:
    assert live
    assert sorted(set(gr.NAMED_SITES) - reader.excused) == []
    for rel, text in gr.NAMED_ONLY:
        texts = {t for unit in reader.parse(rel).units for t in unit.texts}
        assert text in texts, "%s no longer holds %r" % (rel, text)


# --------------------------------------------------------------------------- the reader against what Python opens

RECORDER = """
import os, sys
_FD = os.open(os.environ["REACH_LOG"], os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600)
def _record(event, args):
    if event == "open" and args and isinstance(args[0], (str, bytes)):
        path = os.path.abspath(os.fsdecode(args[0]))
        os.write(_FD, (path + "\\n").encode("utf-8", "surrogateescape"))
sys.addaudithook(_record)
"""
CACHED = re.compile(r"/__pycache__/([^/]+)\.cpython-\d+(?:\.opt-\d)?\.pyc(?:\.\d+)?$")


def _opened(stem: str, tmp: pathlib.Path) -> set[str]:
    """Every `.py` file of the trees some interpreter of `stem`'s suite opened, its cached bytecode counted as the source."""
    site, log = tmp / "site", tmp / "opens.log"
    site.mkdir()
    (tmp / "run").mkdir()
    (site / "sitecustomize.py").write_text(RECORDER, encoding="utf-8")
    env = {
        **os.environ,
        "PYTHONPATH": str(site),
        "REACH_LOG": str(log),
        "TMPDIR": str(tmp / "run"),
    }
    done = subprocess.run(
        [sys.executable, str(REPO / gr.GUARDS / ("test-%s.py" % stem))],
        cwd=REPO,
        env=env,
        capture_output=True,
        text=True,
        check=False,
        timeout=300,
    )
    assert done.returncode == 0, done.stdout[-2000:] + done.stderr[-2000:]
    out = set()
    for line in log.read_text(encoding="utf-8", errors="surrogateescape").splitlines():
        path = CACHED.sub(r"/\1.py", line)
        if path.startswith(str(REPO) + "/"):
            rel = path[len(str(REPO)) + 1 :]
            if rel.endswith(".py") and rel.startswith(tuple(t + "/" for t in gr.TREES)):
                out.add(rel)
    return out


def _holes(opened: set[str], row: dict) -> list[str]:
    return [] if row["wide"] else sorted(opened - set(row["reach"]))


@pytest.mark.parametrize(
    ("stem", "seen"),
    [
        ("block_git_amend", HOOKIO),
        ("block_commit_meta", gr.GIT_HOOKS + "/githooks.py"),
        ("block_commit_of_live_writer_file", STOP + "wl_core.py"),
    ],
)
def test_a_suite_opens_nothing_the_reader_does_not_list(
    tmp_path, live: dict, stem: str, seen: str
) -> None:
    opened = _opened(stem, tmp_path)
    row = live[stem]
    assert len(opened) > 10, "the recorder saw %d file(s), so its silence means nothing" % len(
        opened
    )
    assert seen in opened, "the recorder no longer sees the file this row was chosen for"
    assert row["wide"] is None, "a wide guard proves nothing here; choose another"
    assert _holes(opened, row) == []
    # CONTROL: the same comparison names a file the reader failed to list.
    lost = {**row, "reach": [rel for rel in row["reach"] if rel != seen]}
    assert _holes(opened, lost) == [seen]
