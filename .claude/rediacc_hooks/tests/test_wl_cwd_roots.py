"""A hook module resolves its project root through `project_start`, never its own cwd (class sweep after the wake timer read the wrong tree).

Each case runs the lookup from a directory that is NOT the project (the shape of a lease or a nested repo) with `CLAUDE_PROJECT_DIR` unset, so only the hook file's own repo can answer: a cwd-derived answer lands in the stranger directory and fails.
"""

from __future__ import annotations

import os
import pathlib

import pytest

from rediacc_hooks.tests import wlfix

RU = wlfix.import_wl("wl_ruling")
RL = wlfix.import_wl("wl_rules")
SD = wlfix.import_wl("wl_shapedup")
C = wlfix.import_wl("wl_core")


@pytest.fixture
def stranger(tmp_path, monkeypatch):
    monkeypatch.delenv("CLAUDE_PROJECT_DIR", raising=False)
    monkeypatch.delenv("WORKLIST_STORE_DIR", raising=False)
    monkeypatch.chdir(tmp_path)
    return tmp_path


def _project() -> pathlib.Path:
    return pathlib.Path(C.project_root(C.project_start()))


def test_rulings_dir_follows_project_start(stranger):
    got = RU.rulings_dir()
    assert got == _project() / "agent" / RU.RULINGS_DIR_NAME
    assert stranger not in got.parents


def test_demand_marker_is_one_file_from_any_cwd(stranger):
    here = RL.Demand("cwdroots", 10, 2).path()
    os.chdir(stranger.parent)
    assert RL.Demand("cwdroots", 10, 2).path() == here


@pytest.mark.usefixtures("stranger")
def test_shapedup_default_root_is_the_project():
    assert SD.harness_is_real(".claude/hooks/stop/wl_core.py") is True


def _fake_project(tmp_path, name="proj"):
    proj = tmp_path / name
    (proj / ".git").mkdir(parents=True)
    return proj


def test_instances_import_default_root_reads_the_project_not_the_cwd(tmp_path, monkeypatch):
    """Review 53e84110.1: with no `root`, the instance paths resolve under the project start, from a cwd whose own copy of the first path does not import the module."""
    proj = _fake_project(tmp_path)
    (proj / "a.py").write_text("import harness\n", encoding="utf-8")
    elsewhere = tmp_path / "elsewhere"
    elsewhere.mkdir()
    (elsewhere / "a.py").write_text("x = 1\n", encoding="utf-8")
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(proj))
    monkeypatch.chdir(elsewhere)
    assert SD.instances_import("harness.py", ["a.py:3"]) is True
    # Silent control: the project's copy no longer imports the module, so the same call answers no.
    (proj / "a.py").write_text("x = 1\n", encoding="utf-8")
    assert SD.instances_import("harness.py", ["a.py:3"]) is False


def test_rulings_dir_honours_an_explicit_claude_project_dir(tmp_path, monkeypatch):
    """Review 53e84110.2: an explicit CLAUDE_PROJECT_DIR still selects the ledger root, from a cwd in another repo."""
    monkeypatch.delenv("WORKLIST_STORE_DIR", raising=False)
    proj = _fake_project(tmp_path, "proj")
    other = _fake_project(tmp_path, "other")
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(proj))
    monkeypatch.chdir(other)
    assert RU.rulings_dir() == proj.resolve() / "agent" / RU.RULINGS_DIR_NAME
    # Silent control: the same call with the variable pointing at the other repo follows it.
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(other))
    assert RU.rulings_dir() == other.resolve() / "agent" / RU.RULINGS_DIR_NAME
