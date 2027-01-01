"""`rediacc_ci.setup.mobile_toolchain`: the opt-in JDK, Gradle and Android SDK install of `./run.sh setup`.

Nothing downloads here. The pins are the real `.devcontainer/toolchain.env`, so a renamed or emptied key turns these red, and the archives are built in a scratch directory.
"""

from __future__ import annotations

import hashlib
import io
import stat
import subprocess
import tarfile
import zipfile
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.setup import mobile_toolchain
from rediacc_ci.setup.ctx import Ctx

if TYPE_CHECKING:  # pragma: no cover - annotation only
    import pathlib


def _pins() -> dict[str, str]:
    return mobile_toolchain.pins_of(paths.repo_root())


def test_the_pins_name_every_component() -> None:
    pins = _pins()
    assert pins["JDK_VERSION"].startswith("21.")
    assert len(pins["JDK_SHA256_LINUX_X86_64"]) == 64
    assert pins["ANDROID_PLATFORM"].startswith("android-")
    assert pins["ANDROID_CMDLINE_TOOLS_VERSION"].isdigit()


def test_packages_follow_the_pins_and_the_host_abi() -> None:
    pins = _pins()
    wanted = mobile_toolchain.packages(pins, "arm64-v8a")
    assert "platforms;%s" % pins["ANDROID_PLATFORM"] in wanted
    assert "build-tools;%s" % pins["ANDROID_BUILD_TOOLS_VERSION"] in wanted
    assert wanted[-1] == "system-images;%s;%s;arm64-v8a" % (
        pins["ANDROID_PLATFORM"],
        pins["ANDROID_SYSTEM_IMAGE_TAG"],
    )


def test_a_download_with_the_wrong_digest_is_refused(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The served bytes arrive, so the failure is the sha256 comparison and not a network error (review 7d80840e.1)."""
    monkeypatch.setattr(mobile_toolchain.https, "urlopen", lambda *_a, **_k: io.BytesIO(b"payload"))
    with pytest.raises(mobile_toolchain.MobileToolchainError, match="the pin is"):
        mobile_toolchain.download("https://host.invalid/x.zip", "0" * 64, tmp_path / "x.zip")
    assert list(tmp_path.iterdir()) == []


def test_a_download_with_the_pinned_digest_lands(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(mobile_toolchain.https, "urlopen", lambda *_a, **_k: io.BytesIO(b"payload"))
    pin = hashlib.sha256(b"payload").hexdigest()
    mobile_toolchain.download("https://host.invalid/x.zip", pin, tmp_path / "x.zip")
    assert (tmp_path / "x.zip").read_bytes() == b"payload"


@pytest.mark.parametrize("exc", [FileNotFoundError("rename"), tarfile.ReadError("bad tar")])
def test_run_install_reports_an_os_or_archive_error_as_rc_1(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, exc: Exception
) -> None:
    """Review 7d80840e.2: an unlisted exception type must not escape the documented rc 1."""

    def fail(*_args: object) -> None:
        raise exc

    monkeypatch.setattr(mobile_toolchain, "install", fail)
    assert mobile_toolchain.run_install(Ctx(root=tmp_path, env={})) == 1


def test_env_lines_quote_a_hostile_root_and_keep_path_live(tmp_path: pathlib.Path) -> None:
    """Review 7d80840e.3: eval of `env` must not run a command smuggled in the checkout path."""
    root = tmp_path / 'we"ird $(touch pwned)'
    (root / ".devcontainer").mkdir(parents=True)
    real = paths.repo_root() / ".devcontainer" / "toolchain.env"
    (root / ".devcontainer" / "toolchain.env").write_text(real.read_text())
    lines = mobile_toolchain.env_lines(root)
    done = subprocess.run(
        ["bash", "-c", "\n".join(lines) + '\nprintf %s "$JAVA_HOME"'],
        capture_output=True,
        text=True,
        cwd=tmp_path,
        check=True,
    )
    assert 'we"ird $(touch pwned)' in done.stdout
    assert not (tmp_path / "pwned").exists()
    assert any(line.startswith("export PATH=") and '"$PATH"' in line for line in lines)


def test_extract_zip_keeps_the_executable_bit_and_refuses_a_traversal(
    tmp_path: pathlib.Path,
) -> None:
    good = tmp_path / "good.zip"
    with zipfile.ZipFile(good, "w") as zf:
        info = zipfile.ZipInfo("tool/bin/run")
        info.external_attr = (stat.S_IFREG | 0o755) << 16
        zf.writestr(info, "#!/bin/sh\n")
    out = tmp_path / "out"
    out.mkdir()
    mobile_toolchain.extract_zip(good, out)
    assert (out / "tool" / "bin" / "run").stat().st_mode & stat.S_IXUSR

    bad = tmp_path / "bad.zip"
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("../escape", "x")
    bad.write_bytes(buf.getvalue())
    with pytest.raises(mobile_toolchain.MobileToolchainError):
        mobile_toolchain.extract_zip(bad, out)
    assert not (tmp_path / "escape").exists()


def test_run_install_reports_a_refusal_as_rc_1(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def refuse(*_args: object) -> None:
        raise mobile_toolchain.MobileToolchainError("sha256 mismatch")

    monkeypatch.setattr(mobile_toolchain, "install", refuse)
    assert mobile_toolchain.run_install(Ctx(root=tmp_path, env={})) == 1


def test_run_install_is_rc_0_when_the_install_completes(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(mobile_toolchain, "install", lambda *_args: None)
    assert mobile_toolchain.run_install(Ctx(root=tmp_path, env={})) == 0


@pytest.mark.parametrize(
    "listing",
    [
        "Installed packages:\n  build-tools/36.1.0   36.1.0   Build-Tools\n  emulator   37.3.10   Emulator\n  system-images/android-36/google_apis/x86_64   7.0.0   Image\n",
        "Installed packages:\n  Path | Version | Description\n  -------\n  build-tools;36.1.0 | 36.1.0 | Build-Tools\n  emulator | 37.3.10 | Emulator\n  system-images;android-36;google_apis;x86_64 | 7.0.0 | Image\n",
    ],
)
def test_installed_packages_reads_both_sdkmanager_listings(
    tmp_path: pathlib.Path, listing: str
) -> None:
    manager = mobile_toolchain.sdkmanager(tmp_path)
    manager.parent.mkdir(parents=True)
    manager.write_text("#!/bin/sh\ncat <<'EOF'\n%sEOF\n" % listing, encoding="utf-8")
    manager.chmod(0o755)
    got = mobile_toolchain.installed_packages(tmp_path, _pins())
    assert got == ["build-tools;36.1.0", "emulator", "system-images;android-36;google_apis;x86_64"]


def test_maestro_is_pinned_and_on_the_tool_path(tmp_path: pathlib.Path) -> None:
    pins = _pins()
    assert pins["MAESTRO_VERSION"][0].isdigit()
    assert len(pins["MAESTRO_SHA256"]) == 64
    want = mobile_toolchain.maestro_home(tmp_path, pins) / "bin"
    path = mobile_toolchain.tool_env(tmp_path, pins, {"PATH": ""})["PATH"]
    assert str(want) in path.split(":")


def test_install_maestro_skips_a_present_install(tmp_path: pathlib.Path) -> None:
    pins = _pins()
    tool = mobile_toolchain.maestro(tmp_path, pins)
    tool.parent.mkdir(parents=True)
    tool.write_text("#!/bin/sh\n", encoding="utf-8")
    said: list[str] = []
    mobile_toolchain.install_maestro(tmp_path, pins, said.append)
    assert said == ["Maestro %s already installed" % pins["MAESTRO_VERSION"]]


def test_verify_refuses_without_maestro(tmp_path: pathlib.Path) -> None:
    pins = _pins()
    for tool in (
        mobile_toolchain.jdk_home(tmp_path, pins) / "bin" / "java",
        mobile_toolchain.gradle_home(tmp_path, pins) / "bin" / "gradle",
        mobile_toolchain.sdkmanager(tmp_path),
    ):
        tool.parent.mkdir(parents=True, exist_ok=True)
        tool.write_text("", encoding="utf-8")
    (tmp_path / ".devcontainer").mkdir()
    (tmp_path / ".devcontainer" / "toolchain.env").write_text(
        (paths.repo_root() / ".devcontainer" / "toolchain.env").read_text(encoding="utf-8"),
        encoding="utf-8",
    )
    with pytest.raises(mobile_toolchain.MobileToolchainError, match="maestro"):
        mobile_toolchain.verify(tmp_path, lambda _m: None)


def test_facts_name_the_pinned_image_and_build_tools(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        mobile_toolchain, "host_arch", lambda: ("x64", "JDK_SHA256_LINUX_X86_64", "x86_64")
    )
    pins = _pins()
    got = mobile_toolchain.facts(paths.repo_root())
    assert got["system_image"] == mobile_toolchain.system_image(pins, "x86_64")
    assert got["build_tools"] == pins["ANDROID_BUILD_TOOLS_VERSION"]
    assert got["android_user_home"].endswith("toolchain/mobile/android-user")
