"""Box ST1 of agent/plans/PLAN-landing-all.md (D8): zdiff3 and the land-resolver drivers in the `git-hooks-path` setup phase, against a synthetic console with one nested repository."""

from __future__ import annotations

import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.setup import githooks as gh

if TYPE_CHECKING:
    import pathlib

SUB = "private/account"


class _NoBackup:
    @staticmethod
    def install(_root, **_kwargs):
        return 0


def _git(cwd, *args):
    return subprocess.run(
        ["git", "-C", str(cwd), *args], capture_output=True, text=True, check=True
    ).stdout.strip()


def _console(tmp_path: pathlib.Path) -> pathlib.Path:
    root = tmp_path / "console"
    hooks = gh.hooks_dir(root)
    hooks.mkdir(parents=True)
    for name in gh.HOOK_NAMES:
        (hooks / name).write_text("#!/bin/sh\n")
        (hooks / name).chmod(0o755)
    _git(tmp_path, "init", "-q", "-b", "main", str(root))
    (root / ".gitmodules").write_text('[submodule "a"]\n\tpath = %s\n' % SUB)
    sub = root / SUB
    sub.mkdir(parents=True)
    _git(tmp_path, "init", "-q", "-b", "main", str(sub))
    return root


def _install(monkeypatch, root, say=None):
    monkeypatch.setattr(gh, "_backup_remotes", lambda: _NoBackup)
    return gh.install(root, say=say or (lambda *_: None))


def test_install_sets_style_and_drivers_in_both_stores(tmp_path, monkeypatch):
    root = _console(tmp_path)
    assert _install(monkeypatch, root) == 0
    for repo in (root, root / SUB):
        assert _git(repo, "config", "--local", "merge.conflictStyle") == "zdiff3"
        for name in gh.DEFAULT_RESOLVERS:
            cmd = _git(repo, "config", "--local", "merge.rediacc-%s.driver" % name)
            assert cmd.endswith("driver %s %%O %%A %%B %%P" % name)
            assert "land_resolvers.py" in cmd


def test_submodule_attributes_block_written(tmp_path, monkeypatch):
    root = _console(tmp_path)
    _install(monkeypatch, root)
    text = gh._attributes_path(root / SUB).read_text()
    assert gh.ATTR_BEGIN in text
    assert "drizzle/meta/_journal.json merge=rediacc-drizzle-journal" in text


def test_second_run_changes_nothing_and_says_nothing(tmp_path, monkeypatch):
    root = _console(tmp_path)
    said = []
    assert _install(monkeypatch, root, said.append) == 0
    assert said  # control: the first run spoke
    path = gh._attributes_path(root / SUB)
    before = path.read_text()
    again = []
    assert _install(monkeypatch, root, again.append) == 0
    assert again == []
    assert path.read_text() == before


def test_different_value_replaced_and_named(tmp_path, monkeypatch):
    root = _console(tmp_path)
    _install(monkeypatch, root)
    _git(root, "config", "--local", "merge.conflictStyle", "diff3")
    said = []
    _install(monkeypatch, root, said.append)
    assert _git(root, "config", "--local", "merge.conflictStyle") == "zdiff3"
    assert any("merge.conflictStyle diff3 -> zdiff3" in s for s in said)


def test_foreign_attributes_kept_and_stale_block_replaced(tmp_path, monkeypatch):
    root = _console(tmp_path)
    _install(monkeypatch, root)
    path = gh._attributes_path(root / SUB)
    path.write_text("*.bin binary\n" + gh.ATTR_BEGIN + "\nstale merge=x\n" + gh.ATTR_END + "\n")
    _install(monkeypatch, root)
    text = path.read_text()
    assert "*.bin binary" in text
    assert "stale" not in text
    assert text.count(gh.ATTR_BEGIN) == 1


def test_check_row_reports_missing_driver_as_pending(tmp_path, monkeypatch):
    root = _console(tmp_path)
    _install(monkeypatch, root)
    row, is_pending = gh.check_row(root)
    assert not is_pending  # control
    assert "installed" in row
    _git(root, "config", "--local", "--unset", "merge.rediacc-union.driver")
    row, is_pending = gh.check_row(root)
    assert is_pending
    assert "merge drivers NOT installed" in row


def test_names_come_from_the_table_when_present(tmp_path, monkeypatch):
    root = _console(tmp_path)
    cfg = root / ".ci" / "config"
    cfg.mkdir(parents=True)
    (cfg / "land-resolvers.json").write_text(
        '{"schema":1,"rules":[{"repo":"%s","glob":"x.json","resolver":"json-3way"}]}' % SUB
    )
    assert gh.resolver_names(root) == ["identical", "json-3way"]
    _install(monkeypatch, root)
    assert "x.json merge=rediacc-json-3way" in gh._attributes_path(root / SUB).read_text()


def test_driver_command_refuses_a_name_with_shell_text(tmp_path):
    assert "driver json-3way" in gh.driver_command(tmp_path, "json-3way")
    with pytest.raises(ValueError, match="not a lowercase slug"):
        gh.driver_command(tmp_path, "x; touch /tmp/pwned")
