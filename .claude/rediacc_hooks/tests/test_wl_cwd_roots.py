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
