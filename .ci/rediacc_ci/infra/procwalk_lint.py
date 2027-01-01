"""Lint renet's procwalk package on the machine this runs on (ci-build-renet.yml, job `platform-tests`).

    PYTHONPATH=.ci python3 -m rediacc_ci.infra.procwalk_lint

golangci-lint comes as the release archive of the version renet's `lint.sh` pins, checked against the release's own checksum file before it is unpacked. Python unpacks it, because the release's installer calls `unzip` on Windows and the Windows image carries none (run 51509993074). No environment variable is read; `curl` has to be on PATH, and `go`, which golangci-lint itself calls.
"""

from __future__ import annotations

import pathlib
import platform
import re
import subprocess
import sys
import tarfile
import tempfile
import zipfile

from rediacc_ci import paths, well_known
from rediacc_ci.core.toolchain import sha256_of

RENET = "private/renet"
LINT_SH = f"{RENET}/.ci/scripts/quality/lint.sh"
VERSION_RE = re.compile(r'^GOLANGCI_VERSION="([0-9]+\.[0-9]+\.[0-9]+)"$', re.MULTILINE)
SYSTEMS = {"Windows": "windows", "Darwin": "darwin", "Linux": "linux"}
MACHINES = {"amd64": "amd64", "x86_64": "amd64", "arm64": "arm64", "aarch64": "arm64"}
CURL = (
    "curl",
    "-sSfL",
    "--connect-timeout",
    "10",
    "--retry",
    "5",
    "--retry-all-errors",
    "--retry-delay",
    "2",
)
RUN_ARGS = (
    "run",
    "--timeout=10m",
    "--max-issues-per-linter=0",
    "--max-same-issues=0",
    "./pkg/procwalk/...",
)


class LintSetupError(RuntimeError):
    """golangci-lint could not be had: nothing was linted."""


def pinned_version(lint_sh: str) -> str:
    """The golangci-lint version `lint.sh` pins, so this step cannot lag it."""
    found = VERSION_RE.search(lint_sh)
    if found is None:
        raise LintSetupError(f"no GOLANGCI_VERSION in {LINT_SH}")
    return found.group(1)


def archive_name(version: str, system: str, machine: str) -> str:
    """The release asset for one platform."""
    os_key = SYSTEMS.get(system)
    arch = MACHINES.get(machine.lower())
    if os_key is None or arch is None:
        raise LintSetupError(f"golangci-lint has no asset named here for {system}/{machine}")
    suffix = "zip" if os_key == "windows" else "tar.gz"
    return f"golangci-lint-{version}-{os_key}-{arch}.{suffix}"


def expected_sha(checksums: str, archive: str) -> str:
    """The sha256 the release names for `archive`."""
    for line in checksums.splitlines():
        digest, _, name = line.partition("  ")
        if name.strip() == archive:
            return digest
    raise LintSetupError(f"the release's checksum file does not name {archive}")


def download(url: str, target: pathlib.Path) -> None:
    done = subprocess.run([*CURL, "-o", str(target), url], check=False)
    if done.returncode != 0:
        raise LintSetupError(f"could not download {url} (curl exit {done.returncode})")


def unpack_binary(archive: pathlib.Path, into: pathlib.Path) -> pathlib.Path:
    """The one program of the archive, written to `into`; no other member is unpacked."""
    program = "golangci-lint.exe" if archive.suffix == ".zip" else "golangci-lint"
    data: bytes | None = None
    if archive.suffix == ".zip":
        with zipfile.ZipFile(archive) as packed:
            for name in packed.namelist():
                if name.rsplit("/", 1)[-1] == program:
                    data = packed.read(name)
    else:
        with tarfile.open(archive) as packed_tar:
            for member in packed_tar.getmembers():
                if member.isfile() and member.name.rsplit("/", 1)[-1] == program:
                    source = packed_tar.extractfile(member)
                    data = source.read() if source else None
    if not data:
        raise LintSetupError(f"{archive.name} holds no {program}")
    target = into / program
    target.write_bytes(data)
    target.chmod(0o755)
    return target


def fetch_linter(
    version: str, into: pathlib.Path, system: str = "", machine: str = ""
) -> pathlib.Path:
    """golangci-lint for this machine, verified against the release's checksums."""
    archive = archive_name(version, system or platform.system(), machine or platform.machine())
    base = f"{well_known.GH_ORIGIN}/golangci/golangci-lint/releases/download/v{version}"
    sums = into / "checksums.txt"
    packed = into / archive
    download(f"{base}/golangci-lint-{version}-checksums.txt", sums)
    want = expected_sha(sums.read_text(encoding="utf-8"), archive)
    download(f"{base}/{archive}", packed)
    got = sha256_of(packed)
    if got != want:
        raise LintSetupError(f"{archive}: sha256 {got}, the release names {want}")
    return unpack_binary(packed, into)


def main() -> int:
    renet = pathlib.Path(paths.from_root(RENET))
    try:
        version = pinned_version(pathlib.Path(paths.from_root(LINT_SH)).read_text(encoding="utf-8"))
        with tempfile.TemporaryDirectory(prefix="procwalk-lint-") as tmp:
            linter = fetch_linter(version, pathlib.Path(tmp))
            return subprocess.run([str(linter), *RUN_ARGS], cwd=renet, check=False).returncode
    except LintSetupError as exc:
        print(f"::error::procwalk lint: {exc}", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
