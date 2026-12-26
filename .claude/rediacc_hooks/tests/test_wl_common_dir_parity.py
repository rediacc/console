"""The no-git common dir of the stop path equals `git rev-parse --git-common-dir` (review d106a534.1).

`test_wl_stop_speed_git.py` only proves git is not spawned; a wrong answer (a linked worktree resolving to its own git dir) would pass it.
"""

from __future__ import annotations

import pathlib
import subprocess

import wl_core as C

from rediacc_hooks.tests import wlfix

LQ = wlfix.import_wl("wl_landqueue")


def _git_common(root):
    out = subprocess.run(
        ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
        check=True,
        capture_output=True,
        text=True,
    ).stdout.strip()
    return pathlib.Path(out).resolve()


def test_the_hook_tree_resolves_to_the_common_dir_git_names():
    """This test runs in the main checkout or in a linked lease tree; both must agree with git."""
    assert LQ._common_dir() == _git_common(pathlib.Path(LQ.__file__).resolve().parents[3])


def test_a_plain_repository_resolves_to_its_git_dir(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    dirs = C._repo_git_dirs(tmp_path)
    assert dirs is not None
    assert pathlib.Path(dirs[1]).resolve() == _git_common(tmp_path)
