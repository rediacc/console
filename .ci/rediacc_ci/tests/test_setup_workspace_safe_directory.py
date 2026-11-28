"""The container lane's `safe-directory` step of .github/actions/setup-workspace (review findings d45ccf4c.1, d45ccf4c.2, d45ccf4c.3).

The step's own script runs under bash against a scratch workspace, with git's global config pointed at a scratch file, so each case reads the safe.directory entries the step really wrote: the workspace and each submodule path from .gitmodules, a path that leaves the workspace refused, an unparsable .gitmodules refused, and a workspace without submodules trusted alone.
"""

from __future__ import annotations

import os
import subprocess
from typing import TYPE_CHECKING

import yaml

from rediacc_ci import paths

if TYPE_CHECKING:
    import pathlib

ACTION = paths.repo_root() / ".github" / "actions" / "setup-workspace" / "action.yml"


def _script() -> str:
    steps = yaml.safe_load(ACTION.read_text(encoding="utf-8"))["runs"]["steps"]
    return next(st["run"] for st in steps if st.get("id") == "safe-directory")


def _run(
    tmp_path: pathlib.Path, gitmodules: str | None
) -> tuple[subprocess.CompletedProcess, list[str]]:
    workspace = tmp_path / "ws"
    workspace.mkdir(parents=True)
    subprocess.run(["git", "init", "-q", str(workspace)], check=True)
    if gitmodules is not None:
        (workspace / ".gitmodules").write_text(gitmodules, encoding="utf-8")
    config = tmp_path / "global.gitconfig"
    config.write_text("", encoding="utf-8")
    env = {
        **os.environ,
        "GITHUB_WORKSPACE": str(workspace),
        "GIT_CONFIG_GLOBAL": str(config),
        "GIT_CONFIG_NOSYSTEM": "1",
    }
    done = subprocess.run(
        ["bash", "--noprofile", "--norc", "-eo", "pipefail", "-c", _script()],
        cwd=tmp_path,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    listed = subprocess.run(
        ["git", "config", "-f", str(config), "--get-all", "safe.directory"],
        capture_output=True,
        text=True,
        check=False,
    ).stdout.split("\n")
    return done, [line for line in listed if line]


def test_the_workspace_and_every_submodule_path_are_trusted(tmp_path: pathlib.Path) -> None:
    done, trusted = _run(
        tmp_path,
        '[submodule "a"]\n\tpath = private/a\n\turl = x\n[submodule "b"]\n\tpath = private/b c\n\turl = y\n',
    )
    assert done.returncode == 0, done.stderr
    ws = str(tmp_path / "ws")
    assert trusted == [ws, ws + "/private/a", ws + "/private/b c"]


def test_a_workspace_without_submodules_trusts_the_workspace_alone(tmp_path: pathlib.Path) -> None:
    for gitmodules in (None, '[submodule "a"]\n\turl = x\n'):
        done, trusted = _run(tmp_path / ("none" if gitmodules is None else "nopath"), gitmodules)
        assert done.returncode == 0, done.stderr
        assert len(trusted) == 1


def test_an_unparsable_gitmodules_fails_the_step(tmp_path: pathlib.Path) -> None:
    """d45ccf4c.1: a .gitmodules git cannot parse is a failure, never an empty submodule list."""
    done, _trusted = _run(tmp_path, '[submodule "a"\n\tpath = private/a\n')
    assert done.returncode != 0
    assert ".gitmodules" in done.stdout + done.stderr


def test_a_submodule_path_leaving_the_workspace_is_refused(tmp_path: pathlib.Path) -> None:
    """d45ccf4c.2: .gitmodules comes from the checkout a PR can edit, so a path with a `..` segment or an absolute path is refused, and nothing outside the workspace is trusted."""
    for i, bad in enumerate(("../x", "private/../../x", "/etc")):
        done, trusted = _run(tmp_path / str(i), '[submodule "a"]\n\tpath = %s\n\turl = x\n' % bad)
        assert done.returncode != 0, bad
        assert "leaves the workspace" in done.stdout + done.stderr, bad
        assert not any(bad in entry for entry in trusted), (bad, trusted)
