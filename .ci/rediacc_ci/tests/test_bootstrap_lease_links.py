"""A bootstrap run inside a lease never leaves a link in the shared toolchain that points into the lease.

A lease's `.ci/cache/toolchain` is a symlink to the main checkout's, so `uv-tools/bin` and `aws-cli/<v>/bin` are ONE directory every tree reads. `uv tool install` and AWS's installer spell their links from the directory they are told to write to, without resolving it, so a run that was told the lease's spelling wrote `bin/ruff -> <lease>/.ci/cache/toolchain/uv-tools/ruff/bin/ruff`. When that lease was collected the link dangled and every ruff floor failed with "cannot execute" (2026-12-19, ten leases deferred as lint failures).

The real `bootstrap.sh` runs from a fake lease and a fake main checkout, with `uv`, `curl` and AWS's installer stubbed to write links the way the real ones do. Nothing here touches the real toolchain.
"""

from __future__ import annotations

import hashlib
import os
import platform
import re
import shutil
import stat
import subprocess
import sys
import zipfile
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths

if TYPE_CHECKING:
    import pathlib

REAL_ROOT = paths.repo_root()
LEASE_MARK = "/.claude/worktrees/"

# A stand-in for `uv`. `uv tool install` lays a tool out under UV_TOOL_DIR and links its executables
# from UV_TOOL_BIN_DIR with an ABSOLUTE target spelled from UV_TOOL_DIR as given, which is the
# behaviour behind the 2026-12-19 incident. The tool is named by the last argument (`name==version`).
UV_STUB = r"""#!/usr/bin/env bash
set -eu
if [ "${1:-}" != tool ] || [ "${2:-}" != install ]; then
    exit 0
fi
spec="${@: -1}"
name="${spec%%==*}"
dest="$UV_TOOL_DIR/$name/bin"
mkdir -p "$dest" "$UV_TOOL_BIN_DIR"
case "$name" in
    ruff)
        printf '#!/bin/sh\necho "ruff %s"\n' "$STUB_RUFF" >"$dest/ruff"
        links="ruff"
        ;;
    pytest)
        xdist=""
        case "$*" in *pytest-xdist==*) xdist="pytest-xdist-$STUB_XDIST at /stub" ;; esac
        # uv writes the console script with a shebang spelled from UV_TOOL_DIR, like the links.
        {
            printf '#!%s/python\n' "$dest"
            cat <<'BODY'
case "$*" in
    *-VV*) echo "pytest @PYTEST@"; echo "@XDIST@" ;;
    *) echo "pytest @PYTEST@" ;;
esac
BODY
        } >"$dest/pytest"
        sed -i -e "s|@PYTEST@|$STUB_PYTEST|g" -e "s|@XDIST@|$xdist|" "$dest/pytest"
        cat >"$dest/python" <<'PY'
#!/usr/bin/env bash
case "${1:-}" in
    -c)
        case "${2:-}" in *__version__*) echo "@PYYAML@" ;; esac
        exit 0
        ;;
esac
[ -f "${1:-}" ] || exit 0
script="$1"
shift
exec bash -c "$(tail -n +2 "$script")" "$script" "$@"
PY
        sed -i "s|@PYYAML@|$STUB_PYYAML|" "$dest/python"
        chmod 755 "$dest/python"
        links="pytest py.test"
        ;;
    *) exit 1 ;;
esac
chmod 755 "$dest/$name"
for link in $links; do
    ln -sf "$dest/$name" "$UV_TOOL_BIN_DIR/$link"
done
"""

CURL_STUB = r"""#!/usr/bin/env bash
out=""
while [ $# -gt 0 ]; do
    case "$1" in
        -o) out="$2"; shift 2 ;;
        *) shift ;;
    esac
done
cp "$STUB_AWS_ZIP" "$out"
"""

# AWS's `aws/install` writes an ABSOLUTE link in --bin-dir to <install-dir>/v2/current/bin/aws,
# spelled from the directories it is handed.
AWS_INSTALLER_STUB = """#!/usr/bin/env bash
set -eu
while [ $# -gt 0 ]; do
    case "$1" in
        --install-dir) dir="$2"; shift 2 ;;
        --bin-dir) bin="$2"; shift 2 ;;
        *) shift ;;
    esac
done
mkdir -p "$dir/v2/current/bin" "$bin"
printf '#!/bin/sh\\necho "aws-cli/%s Python/3 Linux/0 exe/stub"\\n' "$STUB_AWS" >"$dir/v2/current/bin/aws"
chmod 755 "$dir/v2/current/bin/aws"
ln -s "$dir/v2/current/bin/aws" "$bin/aws"
"""


def _pins() -> dict[str, str]:
    text = (REAL_ROOT / ".devcontainer" / "toolchain.env").read_text(encoding="utf-8")
    return dict(re.findall(r'^([A-Z][A-Z0-9_]*)="?([^"\s]*)"?\s*$', text, re.MULTILINE))


def _executable(path: pathlib.Path, text: str) -> pathlib.Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IXUSR)
    return path


def _checkout(root: pathlib.Path, extra_pins: str = "") -> None:
    """The files `bootstrap.sh` reads from the tree it runs in."""
    for rel in (".ci/bootstrap.sh", ".ci/scripts/lib/toolchain.sh"):
        target = root / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(REAL_ROOT / rel, target)
    pins = root / ".devcontainer" / "toolchain.env"
    pins.parent.mkdir(parents=True, exist_ok=True)
    pins.write_text(
        (REAL_ROOT / ".devcontainer" / "toolchain.env").read_text(encoding="utf-8") + extra_pins,
        encoding="utf-8",
    )
    lease_module = root / ".ci" / "rediacc_ci" / "core_lease.py"
    lease_module.parent.mkdir(parents=True, exist_ok=True)
    lease_module.write_text("", encoding="utf-8")


def _trees(tmp_path: pathlib.Path, extra_pins: str = "") -> tuple[pathlib.Path, pathlib.Path]:
    """A main checkout, and a lease under it whose `.ci/cache/toolchain` is a symlink to the main's."""
    main = tmp_path / "main"
    _checkout(main, extra_pins)
    (main / ".ci" / "cache" / "toolchain").mkdir(parents=True)
    lease = main / ".claude" / "worktrees" / "agent-0001"
    _checkout(lease, extra_pins)
    (lease / ".ci" / "cache").mkdir(parents=True)
    (lease / ".ci" / "cache" / "toolchain").symlink_to(main / ".ci" / "cache" / "toolchain")
    return main, lease


def _env(tmp_path: pathlib.Path) -> dict[str, str]:
    pins = _pins()
    stubs = tmp_path / "stubs"
    # `pytest` and `ruff` ahead of PATH answer the wrong version, so a host that carries the pinned
    # ones (the CI lanes do) cannot satisfy a rung before the install under test runs.
    for tool in ("pytest", "ruff"):
        _executable(stubs / tool, '#!/bin/sh\necho "%s 0.0.0"\n' % tool)
    _executable(stubs / "curl", CURL_STUB)
    env = {
        k: v
        for k, v in os.environ.items()
        if k not in {"PYTEST_BIN", "RUFF_BIN", "AWS_BIN", "AGG_BIN", "COSIGN_BIN", "CI"}
    }
    env.update(
        PATH="%s%s%s" % (stubs, os.pathsep, os.environ["PATH"]),
        HOME=str(tmp_path / "home"),
        NO_COLOR="1",
        UV_BIN=str(_executable(tmp_path / "uv", UV_STUB)),
        STUB_RUFF=pins["RUFF_VERSION"],
        STUB_PYTEST=pins["PYTEST_VERSION"],
        STUB_XDIST=pins["PYTEST_XDIST_VERSION"],
        STUB_PYYAML=pins["PYYAML_VERSION"],
        STUB_AWS=pins["AWSCLI_VERSION"],
    )
    return env


def _bootstrap(checkout: pathlib.Path, env: dict[str, str], *args: str) -> None:
    done = subprocess.run(
        ["bash", str(checkout / ".ci" / "bootstrap.sh"), *args],
        capture_output=True,
        text=True,
        env=env,
        cwd=checkout,
        timeout=120,
        check=False,
    )
    assert done.returncode == 0, done.stdout + done.stderr


def _links(directory: pathlib.Path) -> dict[str, str]:
    return {p.name: os.readlink(p) for p in sorted(directory.iterdir()) if p.is_symlink()}


def _assert_stand_alone(links: dict[str, str], lease: pathlib.Path | None) -> None:
    """No link names a lease tree, and each one still runs once the lease directory is gone."""
    assert links, "the install left no link to judge"
    for name, target in links.items():
        assert LEASE_MARK not in target, "%s -> %s names a lease tree" % (name, target)
    if lease is not None:
        shutil.rmtree(lease)


def _assert_no_lease_shebang(tools: pathlib.Path) -> None:
    """A console script's shebang is spelled like a link, so a lease's spelling dies with the lease too."""
    scripts = [p for p in tools.glob("*/bin/*") if p.is_file() and not p.is_symlink()]
    assert scripts, "the install left no console script to judge"
    for script in scripts:
        first = script.read_text(encoding="utf-8", errors="replace").splitlines()[0]
        assert LEASE_MARK not in first, "%s starts %r" % (script, first)


def _runs(link: pathlib.Path, expect: str) -> None:
    done = subprocess.run([str(link), "--version"], capture_output=True, text=True, check=False)
    assert done.returncode == 0, "%s did not run: %s" % (link, done.stderr)
    assert expect in done.stdout, done.stdout


def _uv_tools(main: pathlib.Path) -> pathlib.Path:
    return main / ".ci" / "cache" / "toolchain" / "uv-tools"


def _assert_tools_stand_alone(main: pathlib.Path, lease: pathlib.Path | None) -> None:
    """Every link and console script of the shared uv tools, after the lease is gone."""
    tools = _uv_tools(main)
    links = _links(tools / "bin")
    assert "ruff" in links, links
    _assert_stand_alone(links, lease)
    _assert_no_lease_shebang(tools)
    pins = _pins()
    _runs(tools / "bin" / "ruff", "ruff %s" % pins["RUFF_VERSION"])
    # The console script itself, which runs through the interpreter its shebang names.
    _runs(tools / "pytest" / "bin" / "pytest", "pytest %s" % pins["PYTEST_VERSION"])


def test_a_lease_install_links_no_tool_into_the_lease(tmp_path):
    main, lease = _trees(tmp_path)
    _bootstrap(lease, _env(tmp_path), "install")
    _assert_tools_stand_alone(main, lease)


def test_the_main_checkout_install_still_writes_working_links(tmp_path):
    """Control: the checkout that owns the toolchain gets its own links, running and under its own directory."""
    main, _lease = _trees(tmp_path)
    _bootstrap(main, _env(tmp_path), "install")
    assert _links(_uv_tools(main) / "bin")["ruff"] == str(
        main.resolve() / ".ci/cache/toolchain/uv-tools/ruff/bin/ruff"
    )
    _assert_tools_stand_alone(main, None)


def test_a_lease_install_replaces_a_dangling_ruff_link(tmp_path):
    """Review c5fdbd61.1: a link left dangling by a collected lease is repaired by a lease-run install."""
    main, lease = _trees(tmp_path)
    bin_dir = _uv_tools(main) / "bin"
    bin_dir.mkdir(parents=True)
    (bin_dir / "ruff").symlink_to(
        main / ".claude" / "worktrees" / "agent-gone" / ".ci/cache/toolchain/uv-tools/ruff/bin/ruff"
    )
    assert not (bin_dir / "ruff").exists()
    _bootstrap(lease, _env(tmp_path), "install")
    _assert_tools_stand_alone(main, lease)


def _aws_pins(tmp_path: pathlib.Path) -> tuple[str, pathlib.Path]:
    """The pin lines that make the fake zip the one the checksum names, and the zip."""
    archive = tmp_path / "aws.zip"
    entry = zipfile.ZipInfo("aws/install")
    entry.external_attr = 0o755 << 16
    with zipfile.ZipFile(archive, "w") as z:
        z.writestr(entry, AWS_INSTALLER_STUB)
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    arch = {"x86_64": "X86_64", "amd64": "X86_64", "aarch64": "AARCH64", "arm64": "AARCH64"}[
        platform.machine().lower()
    ]
    return "\nAWSCLI_SHA256_LINUX_%s=%s\n" % (arch, digest), archive


needs_linux_aws = pytest.mark.skipif(
    sys.platform != "linux"
    or platform.machine().lower() not in {"x86_64", "amd64", "aarch64", "arm64"},
    reason="bootstrap.sh installs the aws CLI through AWS's Linux installer only on x86_64 and aarch64 Linux",
)


@needs_linux_aws
def test_a_lease_aws_install_links_nothing_into_the_lease(tmp_path):
    pin_lines, archive = _aws_pins(tmp_path)
    main, lease = _trees(tmp_path, pin_lines)
    env = _env(tmp_path)
    env["STUB_AWS_ZIP"] = str(archive)
    _bootstrap(lease, env, "install", "aws")
    version = _pins()["AWSCLI_VERSION"]
    aws_bin = main / ".ci" / "cache" / "toolchain" / "aws-cli" / version / "bin"
    links = _links(aws_bin)
    assert "aws" in links, links
    _assert_stand_alone(links, lease)
    _runs(aws_bin / "aws", "aws-cli/%s" % version)


@needs_linux_aws
def test_the_main_checkout_aws_install_still_writes_a_working_link(tmp_path):
    """Control for the aws installer, run in the checkout that owns the toolchain."""
    pin_lines, archive = _aws_pins(tmp_path)
    main, _lease = _trees(tmp_path, pin_lines)
    env = _env(tmp_path)
    env["STUB_AWS_ZIP"] = str(archive)
    _bootstrap(main, env, "install", "aws")
    version = _pins()["AWSCLI_VERSION"]
    aws_bin = main / ".ci" / "cache" / "toolchain" / "aws-cli" / version / "bin"
    links = _links(aws_bin)
    assert links["aws"].startswith(str(main.resolve() / ".ci/cache/toolchain/aws-cli")), links
    _assert_stand_alone(links, None)
    _runs(aws_bin / "aws", "aws-cli/%s" % version)
