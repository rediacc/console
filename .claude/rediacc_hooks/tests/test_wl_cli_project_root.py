"""The hook modules root reads at the project start, never the bare process cwd (item #6954cbf2).

Each test starts the process in a DIFFERENT directory from CLAUDE_PROJECT_DIR (the lease or subdirectory shape) and asserts the root a site reads is the project's. The controls assert the same site still answers when both agree.
"""

from __future__ import annotations

import importlib
import json
import os
import re
import subprocess
import sys
from typing import Any

import pytest

STOP = os.path.join(os.path.dirname(__file__), "..", "..", "hooks", "stop")


def _munge(p):
    return re.sub(r"[^A-Za-z0-9]", "-", str(p))


@pytest.fixture
def two_dirs(tmp_path, monkeypatch):
    proj = tmp_path / "proj"
    other = tmp_path / "other"
    proj.mkdir()
    other.mkdir()
    subprocess.run(["git", "init", "-q", str(proj)], check=True)
    monkeypatch.syspath_prepend(os.path.abspath(STOP))
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(proj))
    monkeypatch.chdir(other)
    importlib.import_module("worklist")  # binds wl_cli's host names (C and the siblings)
    return proj.resolve(), other.resolve()


def test_wl_cli_live_plans_here_uses_project_start(two_dirs, monkeypatch):
    wl_cli = importlib.import_module("wl_cli")
    wl_planconc = importlib.import_module("wl_planconc")

    seen: list[Any] = []
    monkeypatch.setattr(wl_planconc, "live_plans", lambda cwd, *_a: (seen.__iadd__([cwd]), {})[1])
    wl_cli._live_plans_here(object(), "sid")
    assert seen == [str(two_dirs[0])], (
        "live_plans must start at the project, not the process cwd %s" % two_dirs[1]
    )


def test_wl_cli_task_root_names_the_project_not_cwd(two_dirs):
    wl_cli = importlib.import_module("wl_cli")

    root = wl_cli._task_root_here()
    proj, other = two_dirs
    assert os.path.basename(root) == _munge(proj)
    assert _munge(other) not in root


@pytest.mark.usefixtures("two_dirs")
def test_the_strict_task_root_compare_rejects_a_longer_munged_path(monkeypatch):
    """Reviews a5c6db18.1, 23dec0e2.1-.2: the task root names the whole munged project path.

    The root of `/a/home/dev/repo` is not the root of `/home/dev/repo`, though the longer munged name ends with the shorter one (the old suffix check passed it).
    """
    wl_cli = importlib.import_module("wl_cli")

    roots = {}
    for start in ("/home/dev/repo", "/a/home/dev/repo"):
        monkeypatch.setattr(wl_cli.C, "project_start", lambda start=start: start)
        roots[start] = os.path.basename(wl_cli._task_root_here())
    assert roots["/home/dev/repo"] == _munge("/home/dev/repo")
    assert roots["/a/home/dev/repo"] == _munge("/a/home/dev/repo")
    assert roots["/a/home/dev/repo"].endswith(roots["/home/dev/repo"])
    assert roots["/a/home/dev/repo"] != roots["/home/dev/repo"]


def test_wl_cli_task_root_control_same_dir(two_dirs, monkeypatch):
    wl_cli = importlib.import_module("wl_cli")

    monkeypatch.chdir(two_dirs[0])
    assert os.path.basename(wl_cli._task_root_here()) == _munge(two_dirs[0])


def test_wl_git_repo_root_uses_project_start(two_dirs):
    wl_git = importlib.import_module("wl_git")

    assert os.path.realpath(wl_git.repo_root()) == str(two_dirs[0])


def test_wl_git_repo_root_control_same_dir(two_dirs, monkeypatch):
    wl_git = importlib.import_module("wl_git")

    monkeypatch.chdir(two_dirs[0])
    assert os.path.realpath(wl_git.repo_root()) == str(two_dirs[0])


def test_wl_cli_source_has_no_bare_cwd_root():
    with open(os.path.join(STOP, "wl_cli.py")) as fh:
        src = fh.read()
    assert "live_plans(os.getcwd()" not in src
    assert "project_root(os.getcwd())" not in src
    assert 'project_start({"cwd": os.getcwd()})' not in src
    assert "session_subagents_dir(os.getcwd()" not in src


_PROBE = """
import json, os, sys
sys.path.insert(0, %r)
import worklist  # binds wl_cli's host names, as the CLI entry point does
import wl_cli, wl_planconc
seen = []
wl_planconc.live_plans = lambda cwd, *_a: seen.append(cwd) or {}
wl_cli._live_plans_here(object(), "sid")
print(json.dumps({"plans": seen, "task": wl_cli._task_root_here(), "cwd": os.getcwd(), "exe": sys.executable}))
"""


def test_wl_cli_reads_start_at_repo_in_a_subprocess_from_a_foreign_cwd(tmp_path):
    """The worklist CLI run as a real process from a directory that is not the repo, with CLAUDE_PROJECT_DIR unset (a shell), roots both reads at the repo that holds the hook files."""
    stop = os.path.abspath(STOP)
    repo = os.path.realpath(os.path.join(stop, "..", "..", ".."))
    foreign = tmp_path / "foreign"
    foreign.mkdir()
    env = {k: v for k, v in os.environ.items() if k != "CLAUDE_PROJECT_DIR"}
    # A stub `python3` first on PATH: a probe launched by bare name runs it and fails, so only the suite's own interpreter passes.
    stub = tmp_path / "bin"
    stub.mkdir()
    (stub / "python3").write_text("#!/bin/sh\necho wrong interpreter >&2\nexit 99\n")
    (stub / "python3").chmod(0o755)
    env["PATH"] = str(stub) + os.pathsep + env.get("PATH", "")
    run = subprocess.run(
        [sys.executable, "-c", _PROBE % stop],
        check=False,
        cwd=foreign,
        env=env,
        capture_output=True,
        text=True,
    )
    assert run.returncode == 0, run.stderr
    got = json.loads(run.stdout.strip().splitlines()[-1])
    assert os.path.realpath(got["cwd"]) == str(foreign.resolve())
    assert [os.path.realpath(p) for p in got["plans"]] == [repo]
    assert os.path.basename(got["task"]) == _munge(repo)
    assert os.path.realpath(got["exe"]) == os.path.realpath(sys.executable)
    assert _munge(foreign.resolve()) not in got["task"]
