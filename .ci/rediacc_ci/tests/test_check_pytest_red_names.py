"""check_pytest names a red test the moment it fails, not when the suite has ended (operator order of 2026-12-24).

The gate runs a real pytest over a fixture tree whose first test fails and whose second waits for the first one's name to appear in the gate's own output. A gate that prints names only at the end leaves the second test waiting until it gives up, and it is red too.

THE PLANTED DEFECT: drop `red_args` or `announce` from the whole-suite call in `check_pytest.main`, or `red_args` from the `run_impact` one, and that run's case reds.
"""

import json
import pathlib
import subprocess
import sys
import time
import types

import pytest

from rediacc_ci import check_pytest, log, paths, pytest_impact, pytest_red_names
from rediacc_ci.policy_paths import policy_path

WAIT_S = 30
SUITE = (
    """
import os
import pathlib
import time


def test_a_red():
    raise AssertionError("planted")


def test_b_slow():
    end = time.monotonic() + %d
    while not pathlib.Path(os.environ["RED_NAME_SEEN"]).exists():
        assert time.monotonic() < end, "the red name was not printed while the suite ran"
        time.sleep(0.05)
"""
    % WAIT_S
)


class Screen:
    """The gate's stdout: marks `seen` once a printed line names the red test."""

    def __init__(self, seen: pathlib.Path) -> None:
        self.seen = seen
        self.text = ""

    def write(self, text: str) -> int:
        self.text += text
        if "pytest-red: t/test_one.py::test_a_red" in self.text:
            self.seen.touch()
        return len(text)

    def flush(self) -> None:
        pass

    def isatty(self) -> bool:
        return False


@pytest.fixture
def tree(tmp_path: pathlib.Path, monkeypatch) -> types.SimpleNamespace:
    root = tmp_path / "repo"
    (root / "t").mkdir(parents=True)
    (root / "pyproject.toml").write_text(
        '[tool.pytest.ini_options]\ntestpaths = ["t"]\n', encoding="utf-8"
    )
    (root / "t" / "test_one.py").write_text(SUITE, encoding="utf-8")
    body = "".join("def test_n%d():\n    pass\n" % i for i in range(check_pytest.MIN_TESTS))
    (root / "t" / "test_two.py").write_text(body, encoding="utf-8")
    allow = policy_path("pytest-slow-allow.json", root)
    allow.parent.mkdir(parents=True, exist_ok=True)
    allow.write_text('{"entries": []}', encoding="utf-8")
    (root / ".gitignore").write_text(".ci/cache/\n__pycache__/\n.pytest_cache/\n", encoding="utf-8")
    for args in (
        ["init", "-q", "-b", "main"],
        ["add", "-A"],
        ["config", "user.name", "fixture"],
        ["config", "user.email", "fixture@example.invalid"],
        ["config", "commit.gpgsign", "false"],
        ["commit", "-q", "-m", "fixture"],
    ):
        subprocess.run(["git", "-C", str(root), *args], check=True, capture_output=True)
    shim = tmp_path / "pytest"
    shim.write_text('#!/bin/sh\nexec "%s" -m pytest "$@"\n' % sys.executable, encoding="utf-8")
    shim.chmod(0o755)
    seen = tmp_path / "seen"
    screen = Screen(seen)
    monkeypatch.setenv("RED_NAME_SEEN", str(seen))
    monkeypatch.setenv("PYTHONPATH", str(paths.repo_root() / ".ci"))
    monkeypatch.delenv("CI", raising=False)
    monkeypatch.setattr(check_pytest.paths, "repo_root", lambda: root)
    monkeypatch.setattr(check_pytest, "resolve_pytest", lambda _root: str(shim))
    monkeypatch.setattr(check_pytest, "selftest", lambda *_a, **_k: True)
    monkeypatch.setattr(log, "emit_finding", lambda *_a, **_k: None)
    return types.SimpleNamespace(root=root, screen=screen, seen=seen)


def _judge(tree, argv: list[str]) -> int:
    """One gate run printing to the screen. Set here and not in the fixture: pytest's own capture swaps `sys.stdout` again between a test's setup and its call."""
    with pytest.MonkeyPatch.context() as patch:
        patch.setattr(sys, "stdout", tree.screen)
        return check_pytest.main(argv)


def _names(screen: Screen) -> list[str]:
    return [ln for ln in screen.text.splitlines() if ln.startswith("pytest-red: ")]


@pytest.mark.parametrize("workers", ["1", "2"])
def test_a_red_test_is_named_while_the_suite_still_runs(tree, monkeypatch, workers: str):
    monkeypatch.setenv("PYTEST_JOBS", workers)
    _leave_old_names(tree, "junit")
    assert _judge(tree, ["--full"]) == check_pytest.EXIT_FAIL
    assert _names(tree.screen) == ["pytest-red: t/test_one.py::test_a_red"], tree.screen.text
    # The last-judged record reads a real pytest's output and junit here, serial and parallel, where its own tests feed it a written one.
    record = tree.root / str(check_pytest.LAST_JUDGED_RELPATH)
    assert json.loads(record.read_text(encoding="utf-8"))["files"] == ["t/test_one.py"]


def _leave_old_names(tree, stem: str) -> None:
    old = tree.root / ".ci/cache/quality-pytest" / (stem + ".red.txt")
    old.parent.mkdir(parents=True, exist_ok=True)
    old.write_text("an/earlier/run.py::test_x\n", encoding="utf-8")


def test_an_impact_run_names_it_too(tree, monkeypatch):
    _leave_old_names(tree, "junit")
    monkeypatch.setenv("PYTEST_JOBS", "1")
    chosen = pytest_impact.Selection(
        "impact", "1 changed file(s)", files=["t/test_one.py"], total=10
    )
    monkeypatch.setattr(check_pytest, "select_impact", lambda _r, _b=None: chosen)
    assert _judge(tree, []) == check_pytest.EXIT_FAIL
    assert _names(tree.screen) == ["pytest-red: t/test_one.py::test_a_red"], tree.screen.text


def test_a_shard_leg_names_it_too(tree, monkeypatch):
    _leave_old_names(tree, "junit-shard-1")
    monkeypatch.setenv("PYTEST_JOBS", "1")
    (tree.root / "m.json").write_text(
        '{"lane": "quality-pytest", "of": 1, "legs": [{"index": 1, "ids": ["pytest:t/test_one.py"]}]}',
        encoding="utf-8",
    )
    monkeypatch.setattr(check_pytest, "MIN_TESTS", 2)
    leg = ["--shard-manifest", "m.json", "--shard", "1/1"]
    assert _judge(tree, leg) == check_pytest.EXIT_FAIL
    assert _names(tree.screen) == ["pytest-red: t/test_one.py::test_a_red"], tree.screen.text


def test_the_lines_are_capped_and_the_rest_is_counted(tmp_path):
    names = tmp_path / "junit.red.txt"
    said: list[str] = []
    total = pytest_red_names.CAP + 7
    with pytest_red_names.announce(names, said.append):
        names.write_text("".join("t.py::test_%d\n" % i for i in range(total)), encoding="utf-8")
    assert len(said) == 51
    assert said[0] == "pytest-red: t.py::test_0"
    assert said[-1] == "pytest-red: and 7 more, all named in %s" % names


def test_an_unreadable_names_file_is_said_once_and_ends_nothing(tmp_path):
    said: list[str] = []
    names = tmp_path / "names"
    names.mkdir()  # reading a directory raises an OSError that is no FileNotFoundError
    with pytest_red_names.announce(names, said.append):
        time.sleep(pytest_red_names.POLL_S * 2.5)
    assert len(said) == 1
    assert said[0].startswith("pytest-red: the names cannot be read")


def test_a_green_run_says_nothing(tmp_path):
    said: list[str] = []
    with pytest_red_names.announce(tmp_path / "none.red.txt", said.append):
        pass
    assert said == []


def test_a_test_red_in_two_phases_is_named_once(tmp_path):
    out = tmp_path / "names.txt"
    plugin = pytest_red_names.RedNames(out)
    red = types.SimpleNamespace(failed=True, nodeid="t.py::test_x")
    plugin.pytest_runtest_logreport(red)
    plugin.pytest_runtest_logreport(red)
    plugin.pytest_runtest_logreport(types.SimpleNamespace(failed=False, nodeid="t.py::test_y"))
    plugin.pytest_collectreport(types.SimpleNamespace(failed=True, nodeid="t/test_bad.py"))
    assert out.read_text(encoding="utf-8") == "t.py::test_x\nt/test_bad.py\n"
