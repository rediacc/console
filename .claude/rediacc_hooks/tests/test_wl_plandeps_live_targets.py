"""`_live_targets` reads the default only in a fixture tree: a real checkout that lost proof-tiers.json raises with the reason named, whether the hook file sits in it or a private hook copy reads it as the cwd's repository (review 127fe2cf.1, .2)."""

from __future__ import annotations

import json

import pytest

from rediacc_hooks.tests import wlfix

PT = (".ci", "config", "proof-tiers.json")
MARK = ("scripts", "ci-runner", "gates.lock.json")


def _tree(base, *, repo=True, mark=False, live=None):
    base.mkdir(parents=True, exist_ok=True)
    if repo:
        (base / ".git").mkdir(exist_ok=True)
    if mark:
        (base.joinpath(*MARK)).parent.mkdir(parents=True, exist_ok=True)
        base.joinpath(*MARK).write_text("{}", encoding="utf-8")
    if live is not None:
        base.joinpath(*PT).parent.mkdir(parents=True, exist_ok=True)
        base.joinpath(*PT).write_text(
            json.dumps({"surfaces": {"a": {"live": live}}}), encoding="utf-8"
        )
    return base


def _private_hook(tmp_path):
    hook = tmp_path / "private-hook" / "wl_plandeps.py"
    hook.parent.mkdir(parents=True)
    return hook


def test_a_private_hook_copy_on_a_real_checkout_without_the_map_raises(tmp_path):
    pd = wlfix.import_wl("wl_plandeps")
    repo = _tree(tmp_path / "repo", mark=True)
    with pytest.raises(FileNotFoundError) as exc:
        pd._live_targets(_private_hook(tmp_path), repo)
    assert "real checkout" in str(exc.value)
    assert str(repo) in str(exc.value)


def test_a_hook_inside_a_real_checkout_without_the_map_raises(tmp_path):
    pd = wlfix.import_wl("wl_plandeps")
    repo = _tree(tmp_path / "repo", mark=True)
    hook = repo / ".claude" / "hooks" / "stop" / "wl_plandeps.py"
    hook.parent.mkdir(parents=True)
    with pytest.raises(FileNotFoundError, match="real checkout"):
        pd._live_targets(hook, repo)


def test_a_fixture_tree_without_the_map_or_the_mark_reads_the_default(tmp_path):
    pd = wlfix.import_wl("wl_plandeps")
    repo = _tree(tmp_path / "repo")
    assert pd._live_targets(_private_hook(tmp_path), repo) == pd.DEFAULT_LIVE_TARGETS


def test_the_mark_of_another_repository_above_the_cwd_is_not_read(tmp_path):
    pd = wlfix.import_wl("wl_plandeps")
    outer = _tree(tmp_path / "outer", mark=True)
    inner = _tree(outer / "inner")
    assert pd._live_targets(_private_hook(tmp_path), inner) == pd.DEFAULT_LIVE_TARGETS


def test_a_present_map_is_read_not_the_default(tmp_path):
    pd = wlfix.import_wl("wl_plandeps")
    repo = _tree(tmp_path / "repo", mark=True, live=["bench", "edge-x"])
    assert pd._live_targets(_private_hook(tmp_path), repo) == ("bench", "edge-x")
