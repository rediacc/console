"""`_land_holder_landed` fails closed on the errors a lease read can raise, and an unrepo'd hook copy's default live targets equal the map's."""

from __future__ import annotations

import importlib.util
import json
import shutil
import sys

import pytest
from rediacc_ci import paths

from rediacc_hooks.tests import wlfix


@pytest.mark.parametrize("exc", [OSError("x"), ValueError("x"), KeyError("x"), RuntimeError("x")])
def test_a_failing_lease_read_keeps_the_holder(monkeypatch, tmp_path, exc):
    cli = wlfix.import_wl("wl_cli")
    lc = wlfix.import_wl("wl_landclaim")

    class R:
        def __init__(self, _root):
            raise exc

    monkeypatch.setattr(lc, "Reader", R)
    wlfile = tmp_path / "agent" / "worklist" / "x.jsonl"
    assert cli._land_holder_landed(wlfile, "land:L1") is False


def test_an_unexpected_error_is_not_swallowed(monkeypatch, tmp_path):
    cli = wlfix.import_wl("wl_cli")
    lc = wlfix.import_wl("wl_landclaim")

    class R:
        def __init__(self, _root):
            raise ZeroDivisionError("bug")

    monkeypatch.setattr(lc, "Reader", R)
    with pytest.raises(ZeroDivisionError):
        cli._land_holder_landed(tmp_path / "agent" / "worklist" / "x.jsonl", "land:L1")


def test_default_live_targets_equal_the_map():
    pd = wlfix.import_wl("wl_plandeps")
    surfaces = json.loads(
        (paths.repo_root() / ".ci" / "config" / "proof-tiers.json").read_text(encoding="utf-8")
    )["surfaces"]
    live = tuple(dict.fromkeys(t for s in surfaces.values() for t in s["live"]))
    assert live == pd.DEFAULT_LIVE_TARGETS


def _load_copy(monkeypatch, tmp_path, real_checkout):
    """Import a copy of wl_plandeps.py from a tree holding no proof-tiers.json; `real_checkout` plants the file a real checkout carries."""

    pd = wlfix.import_wl("wl_plandeps")
    hooks = tmp_path / "tree" / ".claude" / "hooks" / "stop"
    hooks.mkdir(parents=True)
    copy = hooks / "wl_plandeps.py"
    shutil.copy(pd.__file__, copy)
    if real_checkout:
        gates = tmp_path / "tree" / "scripts" / "ci-runner"
        gates.mkdir(parents=True)
        (gates / "gates.lock.json").write_text("{}", encoding="utf-8")
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(tmp_path / "tree"))
    monkeypatch.chdir(tmp_path / "tree")
    spec = importlib.util.spec_from_file_location("wl_plandeps_copy", copy)
    assert spec is not None
    assert spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    monkeypatch.setitem(sys.modules, "wl_plandeps_copy", mod)
    spec.loader.exec_module(mod)
    return mod


def test_a_fixture_tree_without_the_map_reads_the_default(monkeypatch, tmp_path):
    mod = _load_copy(monkeypatch, tmp_path, real_checkout=False)
    assert mod.LIVE_TARGETS == mod.DEFAULT_LIVE_TARGETS


def test_a_real_checkout_that_lost_the_map_still_raises(monkeypatch, tmp_path):
    with pytest.raises(FileNotFoundError):
        _load_copy(monkeypatch, tmp_path, real_checkout=True)


def test_plan_boxes_item_store_is_the_one_the_notes_root_resolves_to(monkeypatch, tmp_path):
    """`_plan_boxes_cli` reads notes from project_root(project_start()); `worklist_for` applies project_root to its start, so both name one tree."""
    core = wlfix.import_wl("wl_core")
    (tmp_path / ".git").mkdir()
    monkeypatch.setenv("CLAUDE_PROJECT_DIR", str(tmp_path))
    root = core.project_root(core.project_start())
    assert core.worklist_for(core.project_start()) == core.worklist_for(root)
