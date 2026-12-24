"""The procwalk lint's own fetch: the pinned version, the right asset, a verified archive, and no half answer."""

from __future__ import annotations

import hashlib
import io
import pathlib
import tarfile
import zipfile

import pytest

from rediacc_ci import paths
from rediacc_ci.infra import procwalk_lint as lint

VERSION = "9.8.7"


def _zip(program: str = "golangci-lint.exe") -> bytes:
    raw = io.BytesIO()
    with zipfile.ZipFile(raw, "w") as packed:
        packed.writestr(f"golangci-lint-{VERSION}-windows-amd64/README.md", "read me")
        packed.writestr(f"golangci-lint-{VERSION}-windows-amd64/{program}", b"windows program")
    return raw.getvalue()


def _tar() -> bytes:
    raw = io.BytesIO()
    with tarfile.open(fileobj=raw, mode="w:gz") as packed:
        info = tarfile.TarInfo(f"golangci-lint-{VERSION}-darwin-arm64/golangci-lint")
        info.size = len(b"mac program")
        packed.addfile(info, io.BytesIO(b"mac program"))
    return raw.getvalue()


def _release(monkeypatch: pytest.MonkeyPatch, archive: str, data: bytes, digest: str = "") -> None:
    """A release that serves `data` as `archive` and names `digest`, its true one by default."""
    sums = f"{'0' * 64}  another-file\n{digest or hashlib.sha256(data).hexdigest()}  {archive}\n"

    def serve(url: str, target: pathlib.Path) -> None:
        assert f"/releases/download/v{VERSION}/" in url
        target.write_bytes(sums.encode() if url.endswith("-checksums.txt") else data)

    monkeypatch.setattr(lint, "download", serve)


@pytest.mark.parametrize(
    ("system", "machine", "archive", "data", "program", "content"),
    [
        (
            "Windows",
            "AMD64",
            f"golangci-lint-{VERSION}-windows-amd64.zip",
            _zip(),
            "golangci-lint.exe",
            b"windows program",
        ),
        (
            "Darwin",
            "arm64",
            f"golangci-lint-{VERSION}-darwin-arm64.tar.gz",
            _tar(),
            "golangci-lint",
            b"mac program",
        ),
    ],
)
def test_the_archive_of_the_platform_is_verified_and_unpacked(
    monkeypatch, tmp_path, system, machine, archive, data, program, content
):
    _release(monkeypatch, archive, data)
    got = lint.fetch_linter(VERSION, tmp_path, system, machine)
    assert got.name == program
    assert got.read_bytes() == content


def test_an_archive_with_another_checksum_is_refused_and_not_unpacked(monkeypatch, tmp_path):
    _release(monkeypatch, f"golangci-lint-{VERSION}-windows-amd64.zip", _zip(), digest="f" * 64)
    with pytest.raises(lint.LintSetupError, match=r"the release names f{64}"):
        lint.fetch_linter(VERSION, tmp_path, "Windows", "AMD64")
    assert not (tmp_path / "golangci-lint.exe").exists()


def test_an_asset_the_checksum_file_does_not_name_is_refused(monkeypatch, tmp_path):
    _release(monkeypatch, "golangci-lint-of-another-platform.zip", _zip())
    with pytest.raises(lint.LintSetupError, match="does not name"):
        lint.fetch_linter(VERSION, tmp_path, "Windows", "AMD64")


def test_an_archive_without_the_program_is_refused(monkeypatch, tmp_path):
    archive = f"golangci-lint-{VERSION}-windows-amd64.zip"
    _release(monkeypatch, archive, _zip("something-else.exe"))
    with pytest.raises(lint.LintSetupError, match=r"holds no golangci-lint\.exe"):
        lint.fetch_linter(VERSION, tmp_path, "Windows", "AMD64")


def test_an_unknown_platform_is_refused():
    with pytest.raises(lint.LintSetupError, match="Plan9/mips"):
        lint.archive_name(VERSION, "Plan9", "mips")


def test_the_version_is_the_one_renet_pins():
    text = pathlib.Path(paths.from_root(lint.LINT_SH)).read_text(encoding="utf-8")
    assert f'GOLANGCI_VERSION="{lint.pinned_version(text)}"' in text
    with pytest.raises(lint.LintSetupError, match="no GOLANGCI_VERSION"):
        lint.pinned_version("GOLANGCI_VERSION=latest\n")


def test_a_failed_setup_is_an_error_and_never_a_clean_lint(monkeypatch, capsys):
    def refuse(*_args: object) -> pathlib.Path:
        raise lint.LintSetupError("no network")

    monkeypatch.setattr(lint, "fetch_linter", refuse)
    assert lint.main() == 2
    assert "::error::procwalk lint: no network" in capsys.readouterr().err


def test_a_dead_connection_is_given_up_and_a_blip_is_tried_again():
    limits = dict(zip(lint.CURL, lint.CURL[1:], strict=False))
    assert limits["--connect-timeout"] == "10"
    assert limits["--retry"] == "5"
    assert "--retry-all-errors" in lint.CURL
