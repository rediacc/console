"""The per-lease TMPDIR block of .claude/hooks/profile/bash_env.sh (agent/plans/PLAN-host-temp-disposal.md D1).

BASH_ENV points at the file, so a shell that starts inside `*/.claude/worktrees/<id>` gets the lease's own temp directory. Every child shell runs with HOME and TMPDIR inside the test's own directory.
"""

from __future__ import annotations

import os
import pathlib
import shutil
import subprocess

import pytest

REPO = pathlib.Path(__file__).resolve().parents[3]
PROFILE = REPO / ".claude" / "hooks" / "profile"


def child_env(tmp: pathlib.Path, **extra: str) -> dict[str, str]:
    env = {
        k: v
        for k, v in os.environ.items()
        if not k.startswith(("WORKLIST_", "_WL_", "PYTHON", "BASH_ENV"))
    }
    (tmp / "t").mkdir(exist_ok=True)
    env.update(HOME=str(tmp / "home"), TMPDIR=str(tmp / "t"))
    env.update(extra)
    return env


def run_tmpdir_shell(tmp, cwd, *, tmpdir=None, path=None, base=None):
    """`bash -c 'printf %s "$TMPDIR"'` under BASH_ENV in `cwd`."""
    env = child_env(tmp, BASH_ENV=str(PROFILE / "bash_env.sh"))
    env["REDIACC_LEASE_TMP_BASE"] = str(tmp / "base") if base is None else base
    env["CLAUDE_CODE_TMPDIR"] = str(tmp / "harness")
    if tmpdir is None:
        del env["TMPDIR"]
    else:
        env["TMPDIR"] = tmpdir
    if path is not None:
        env["PATH"] = path
    bash = shutil.which("bash") or "bash"
    return subprocess.run(
        [bash, "-c", 'printf %s "${TMPDIR-unset}"'],
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
        check=False,
    )


def lease_cwd(tmp):
    cwd = tmp / "tree" / ".claude" / "worktrees" / "agent-0123456789abcdef" / "sub"
    cwd.mkdir(parents=True)
    (tmp / "base" / "01234567").mkdir(parents=True)
    return cwd


def test_lease_tmpdir_is_exported_in_a_lease_cwd(tmp_path):
    out = run_tmpdir_shell(tmp_path, lease_cwd(tmp_path))
    assert out.stdout == str(tmp_path / "base" / "01234567"), out.stderr


def test_lease_tmpdir_replaces_the_harness_value(tmp_path):
    out = run_tmpdir_shell(tmp_path, lease_cwd(tmp_path), tmpdir=str(tmp_path / "harness"))
    assert out.stdout == str(tmp_path / "base" / "01234567"), out.stderr


def test_lease_tmpdir_is_not_exported_in_the_main_checkout(tmp_path):
    main = tmp_path / "console"
    main.mkdir()
    (tmp_path / "base" / "01234567").mkdir(parents=True)
    out = run_tmpdir_shell(tmp_path, main)
    assert out.stdout == "unset", out.stderr


def test_lease_tmpdir_kept_when_a_run_narrowed_it(tmp_path):
    narrowed = str(tmp_path / "pytest-of-x")
    out = run_tmpdir_shell(tmp_path, lease_cwd(tmp_path), tmpdir=narrowed)
    assert out.stdout == narrowed, out.stderr


def test_lease_tmpdir_missing_directory_is_never_exported(tmp_path):
    cwd = tmp_path / "tree" / ".claude" / "worktrees" / "agent-0123456789abcdef"
    cwd.mkdir(parents=True)
    out = run_tmpdir_shell(tmp_path, cwd)
    assert out.stdout == "unset", out.stderr


def test_lease_tmpdir_symlinked_lease_dir_is_never_exported(tmp_path):
    """Review 6d1a26a3.1: a lease dir planted as a symlink (to a directory another user chose) is refused; `test_lease_tmpdir_is_exported_in_a_lease_cwd` is the control."""
    cwd = tmp_path / "tree" / ".claude" / "worktrees" / "agent-0123456789abcdef"
    cwd.mkdir(parents=True)
    theirs = tmp_path / "theirs"
    theirs.mkdir()
    (tmp_path / "base").mkdir()
    (tmp_path / "base" / "01234567").symlink_to(theirs)
    out = run_tmpdir_shell(tmp_path, cwd)
    assert out.stdout == "unset", out.stderr


def test_lease_tmpdir_symlinked_base_is_never_exported(tmp_path):
    """The same refusal one level up: a base that is a symlink is refused even when the lease dir under it is a real directory."""
    cwd = tmp_path / "tree" / ".claude" / "worktrees" / "agent-0123456789abcdef"
    cwd.mkdir(parents=True)
    theirs = tmp_path / "theirs"
    (theirs / "01234567").mkdir(parents=True)
    (tmp_path / "base").symlink_to(theirs)
    out = run_tmpdir_shell(tmp_path, cwd)
    assert out.stdout == "unset", out.stderr


def test_lease_tmpdir_base_owned_by_another_uid_is_never_exported(tmp_path):
    """The BASE owner check without a chown: base `/` is root's, so the block refuses at `-O $__lt_base` before it reaches the lease dir `/usr`."""
    if os.getuid() == 0:
        pytest.skip("root owns /usr, so the owner check cannot refuse it")
    cwd = tmp_path / "tree" / ".claude" / "worktrees" / "agent-usr"
    cwd.mkdir(parents=True)
    assert os.path.isdir("/usr"), "fixture control: /usr is no directory"
    assert not os.path.islink("/usr"), "fixture control: /usr is a symlink"
    out = run_tmpdir_shell(tmp_path, cwd, base="/")
    assert out.stdout == "unset", out.stderr


def _sudo_works():
    """Whether a passwordless `sudo -n` runs here, which the lease-dir owner case needs to make a root-owned dir."""
    sudo = shutil.which("sudo")
    if sudo is None:
        return False
    probe = subprocess.run([sudo, "-n", "true"], capture_output=True, timeout=30, check=False)
    return probe.returncode == 0


def test_lease_tmpdir_lease_dir_owned_by_another_uid_is_never_exported(tmp_path):
    """Review 2fe49baf.1: the LEASE DIR owner check, under a base this uid owns, so only `-O $__lt_dir` can refuse; `test_lease_tmpdir_is_exported_in_a_lease_cwd` is the control with the same layout owned by this uid."""
    if os.getuid() == 0:
        pytest.skip("root owns the planted dir, so the owner check cannot refuse it")
    if not _sudo_works():
        pytest.skip("no passwordless sudo to make a root-owned lease dir")
    cwd = tmp_path / "tree" / ".claude" / "worktrees" / "agent-0123456789abcdef"
    cwd.mkdir(parents=True)
    base = tmp_path / "base"
    base.mkdir()
    planted = base / "01234567"
    made = subprocess.run(
        [shutil.which("sudo") or "sudo", "-n", "mkdir", "-m", "0700", str(planted)],
        capture_output=True,
        text=True,
        timeout=30,
        check=False,
    )
    assert made.returncode == 0, made.stderr
    try:
        assert base.stat().st_uid == os.getuid(), "fixture control: the base is not this uid's"
        assert planted.stat().st_uid == 0, "fixture control: the lease dir is not root's"
        out = run_tmpdir_shell(tmp_path, cwd)
        assert out.stdout == "unset", out.stderr
    finally:
        planted.rmdir()


def test_lease_tmpdir_steady_state_forks_nothing(tmp_path):
    """The BASH_ENV cost contract: with every external command on PATH a logging stub, the block runs none."""
    stubs = tmp_path / "stubs"
    stubs.mkdir()
    log = tmp_path / "forks.log"
    for name in ("python3", "cp", "mv", "mkdir", "date", "cat", "sed", "id", "dirname", "basename"):
        stub = stubs / name
        stub.write_text('#!/bin/sh\necho "%s $*" >> "%s"\n' % (name, log), encoding="utf-8")
        stub.chmod(0o755)
    out = run_tmpdir_shell(tmp_path, lease_cwd(tmp_path), path=str(stubs))
    assert out.stdout == str(tmp_path / "base" / "01234567"), out.stderr
    assert not log.exists(), log.read_text(encoding="utf-8")
