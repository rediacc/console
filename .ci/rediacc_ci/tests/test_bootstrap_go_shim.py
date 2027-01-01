"""The `go` shim `.ci/bootstrap.sh` writes over `~/.local/bin/go`: which verbs it leases, which checkout's engine it runs, and when the installer may write it.

The shim text and the installer are taken from the real `go_shim_text` and `write_go_shim` in `bootstrap.sh` and run against a fake HOME, so the operator's own `~/.local/bin/go` is never touched. A stand-in interpreter prints what it was handed, so a case can tell "ran the real go" from "ran go_lease.py" without a pool.
"""

from __future__ import annotations

import os
import re
import subprocess
from typing import TYPE_CHECKING

from rediacc_ci import paths

if TYPE_CHECKING:
    import pathlib

BOOTSTRAP = paths.repo_root() / ".ci" / "bootstrap.sh"
MARK = "# rediacc core-lease go shim"


def _functions() -> str:
    source = BOOTSTRAP.read_text(encoding="utf-8")
    out = []
    for name in ("is_go_shim", "go_shim_text", "write_go_shim"):
        match = re.search(r"^%s\(\) \{\n.*?^\}\n" % name, source, re.MULTILINE | re.DOTALL)
        assert match, "%s left bootstrap.sh" % name
        out.append(match.group(0))
    return "\n".join(out)


def _world(tmp_path: pathlib.Path) -> dict[str, pathlib.Path]:
    home = tmp_path / "home"
    bindir = home / ".local" / "bin"
    bindir.mkdir(parents=True)
    real = tmp_path / "goroot" / "bin" / "go"
    real.parent.mkdir(parents=True)
    real.write_text('#!/bin/sh\necho "REAL $*"\n', encoding="utf-8")
    real.chmod(0o755)
    python = tmp_path / "python"
    python.write_text('#!/bin/sh\necho "LEASE $1 $2 $3 $4 $5"\n', encoding="utf-8")
    python.chmod(0o755)
    baked = tmp_path / "installed" / "go_lease.py"
    baked.parent.mkdir()
    baked.write_text("", encoding="utf-8")
    return {"home": home, "bindir": bindir, "real": real, "python": python, "baked": baked}


def _install(world: dict[str, pathlib.Path], **env_extra: str) -> subprocess.CompletedProcess[str]:
    script = (
        'GO_SHIM_MARK="%s"\nREAL_PYTHON="$1" GO_LEASE_PY="$2"\nRED="" GREEN="" YELLOW="" NC=""\n'
        % MARK
        + _functions()
        + "write_go_shim\n"
    )
    env = {k: v for k, v in os.environ.items() if k != "CI"}
    env["HOME"] = str(world["home"])
    env.update(env_extra)
    return subprocess.run(
        ["bash", "-c", script, "bash", str(world["python"]), str(world["baked"])],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )


def _go(world: dict[str, pathlib.Path], cwd: pathlib.Path, *args: str) -> str:
    env = {
        k: v for k, v in os.environ.items() if k not in {"CI_CORE_LEASE_HELD", "CI_RUNNER_CORES"}
    }
    done = subprocess.run(
        [str(world["bindir"] / "go"), *args],
        capture_output=True,
        text=True,
        cwd=cwd,
        env=env,
        check=True,
    )
    return done.stdout.strip()


def _linked(world: dict[str, pathlib.Path]) -> None:
    (world["bindir"] / "go").symlink_to(world["real"])


def test_the_installer_replaces_the_symlink_with_a_marked_shim(tmp_path):
    world = _world(tmp_path)
    _linked(world)
    done = _install(world)
    assert done.returncode == 0, done.stderr
    shim = world["bindir"] / "go"
    assert not shim.is_symlink()
    assert MARK in shim.read_text(encoding="utf-8")
    assert os.access(shim, os.X_OK)


def test_a_rerun_keeps_the_real_go_and_changes_nothing(tmp_path):
    world = _world(tmp_path)
    _linked(world)
    assert _install(world).returncode == 0
    shim = world["bindir"] / "go"
    first = shim.read_text(encoding="utf-8")
    inode = shim.stat().st_ino
    done = _install(world)
    assert done.returncode == 0, done.stderr
    assert shim.read_text(encoding="utf-8") == first
    assert shim.stat().st_ino == inode
    assert _go(world, tmp_path, "version") == "REAL version"


def test_non_building_verbs_run_the_real_go_directly(tmp_path):
    world = _world(tmp_path)
    _linked(world)
    assert _install(world).returncode == 0
    for args in (["version"], ["env", "GOPATH"], ["mod", "tidy"], ["fmt", "./..."], ["run", "."]):
        assert _go(world, tmp_path, *args) == "REAL " + " ".join(args)


def test_building_verbs_run_the_lease_engine_of_the_invoking_checkout(tmp_path):
    world = _world(tmp_path)
    _linked(world)
    assert _install(world).returncode == 0
    clone = tmp_path / "clone"
    engine = clone / ".ci" / "rediacc_ci" / "go_lease.py"
    engine.parent.mkdir(parents=True)
    engine.write_text("", encoding="utf-8")
    subprocess.run(["git", "init", "-q", str(clone)], check=True)
    for verb in ("build", "test", "vet", "install"):
        got = _go(world, clone, verb, "./...")
        assert got == "LEASE %s --real %s -- %s" % (engine.resolve(), world["real"], verb), got


def test_outside_a_checkout_the_installed_engine_is_the_fallback(tmp_path):
    world = _world(tmp_path)
    _linked(world)
    assert _install(world).returncode == 0
    bare = tmp_path / "bare"
    bare.mkdir()
    assert _go(world, bare, "test", "./...") == "LEASE %s --real %s -- test" % (
        world["baked"],
        world["real"],
    )


def test_a_foreign_go_file_is_never_overwritten(tmp_path):
    """Control: only uv-style ownership counts; a regular file the installer did not write is left alone."""
    world = _world(tmp_path)
    foreign = world["bindir"] / "go"
    foreign.write_text("#!/bin/sh\necho mine\n", encoding="utf-8")
    foreign.chmod(0o755)
    done = _install(world)
    assert done.returncode == 0, done.stderr
    assert foreign.read_text(encoding="utf-8") == "#!/bin/sh\necho mine\n"


def test_no_go_at_all_writes_nothing(tmp_path):
    world = _world(tmp_path)
    done = _install(world)
    assert done.returncode == 0, done.stderr
    assert not (world["bindir"] / "go").exists()


def test_ci_writes_nothing(tmp_path):
    world = _world(tmp_path)
    _linked(world)
    done = _install(world, CI="true")
    assert done.returncode == 0, done.stderr
    assert (world["bindir"] / "go").is_symlink()


def test_a_shim_whose_real_go_is_gone_exits_127(tmp_path):
    world = _world(tmp_path)
    _linked(world)
    assert _install(world).returncode == 0
    world["real"].unlink()
    done = subprocess.run(
        [str(world["bindir"] / "go"), "version"], capture_output=True, text=True, check=False
    )
    assert done.returncode == 127
    assert "bootstrap.sh install" in done.stderr
