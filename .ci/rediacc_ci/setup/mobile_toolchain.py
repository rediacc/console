"""The mobile toolchain `./run.sh setup` installs when MOBILE_TOOLCHAIN=1.

    MOBILE_TOOLCHAIN=1 ./run.sh setup
    PYTHONPATH=.ci python3 -m rediacc_ci.setup.mobile_toolchain install|verify|env|facts

Installs, in this order and one download at a time, the Temurin JDK, Gradle, the Maestro CLI (the e2e flow driver), the Android command-line tools, and the sdkmanager packages the Capacitor shell builds and tests against (platform-tools, the platform, the build-tools, the emulator and one emulator system image). Every version and every sha256 comes from `.devcontainer/toolchain.env` (the pins `npm run pins -- bump toolchain:jdk|gradle|maestro|android-cmdline-tools|android-build-tools` move); nothing here names one. The emulator binary is the one component with no pin, because sdkmanager can only install its newest build.

Everything lands under `.ci/cache/toolchain/mobile/` (in a lease that path is the main checkout's cache, so one install serves every tree), and no root and no system path is touched. `env` prints the exports (`eval "$(... env)"`) that put `java`, `gradle`, `maestro`, `sdkmanager`, `avdmanager`, `adb` and `emulator` on PATH.

The Android SDK licences are accepted by `sdkmanager --licenses` when this installs the packages: setting MOBILE_TOOLCHAIN=1 is the opt-in to that.
"""

from __future__ import annotations

import hashlib
import json
import os
import platform
import shlex
import shutil
import stat
import subprocess
import sys
import tarfile
import zipfile
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import https, toolchain

if TYPE_CHECKING:  # pragma: no cover - annotation only
    import pathlib

JDK_URL = (
    "https://github.com/adoptium/temurin21-binaries/releases/download/"
    "jdk-{version}/OpenJDK21U-jdk_{arch}_linux_hotspot_{file_version}.tar.gz"
)
GRADLE_URL = "https://services.gradle.org/distributions/gradle-{version}-bin.zip"
MAESTRO_URL = (
    "https://github.com/mobile-dev-inc/maestro/releases/download/cli-{version}/maestro.zip"
)
CMDLINE_TOOLS_URL = (
    "https://dl.google.com/android/repository/commandlinetools-linux-{version}_latest.zip"
)

# Temurin's arch word and the matching pin key; the emulator image abi follows the host as well.
LINUX_ARCH = {
    "x86_64": ("x64", "JDK_SHA256_LINUX_X86_64", "x86_64"),
    "aarch64": ("aarch64", "JDK_SHA256_LINUX_AARCH64", "arm64-v8a"),
}

DOWNLOAD_TIMEOUT = 600


class MobileToolchainError(Exception):
    """A refusal the caller prints; the message names the subject."""


def home(root: pathlib.Path) -> pathlib.Path:
    return root / ".ci" / "cache" / "toolchain" / "mobile"


def sdk_root(root: pathlib.Path) -> pathlib.Path:
    return home(root) / "android-sdk"


def jdk_home(root: pathlib.Path, pins: dict[str, str]) -> pathlib.Path:
    return home(root) / "jdk" / pins["JDK_VERSION"]


def gradle_home(root: pathlib.Path, pins: dict[str, str]) -> pathlib.Path:
    return home(root) / "gradle" / pins["GRADLE_VERSION"]


def maestro_home(root: pathlib.Path, pins: dict[str, str]) -> pathlib.Path:
    return home(root) / "maestro" / pins["MAESTRO_VERSION"]


def maestro(root: pathlib.Path, pins: dict[str, str]) -> pathlib.Path:
    return maestro_home(root, pins) / "bin" / "maestro"


def sdkmanager(root: pathlib.Path) -> pathlib.Path:
    return sdk_root(root) / "cmdline-tools" / "latest" / "bin" / "sdkmanager"


def host_arch() -> tuple[str, str, str]:
    """(temurin arch, jdk sha256 pin key, emulator abi) of this host, or a refusal."""
    if platform.system() != "Linux" or platform.machine() not in LINUX_ARCH:
        raise MobileToolchainError(
            "the mobile toolchain installs on Linux x86_64 and aarch64 only, not %s %s"
            % (platform.system(), platform.machine())
        )
    return LINUX_ARCH[platform.machine()]


def pins_of(root: pathlib.Path) -> dict[str, str]:
    table = toolchain.load_pins(root / ".devcontainer" / "toolchain.env")
    for key in (
        "JDK_VERSION",
        "GRADLE_VERSION",
        "GRADLE_SHA256",
        "MAESTRO_VERSION",
        "MAESTRO_SHA256",
        "ANDROID_CMDLINE_TOOLS_VERSION",
        "ANDROID_CMDLINE_TOOLS_SHA256_LINUX",
        "ANDROID_BUILD_TOOLS_VERSION",
        "ANDROID_PLATFORM",
        "ANDROID_SYSTEM_IMAGE_TAG",
    ):
        toolchain.pin(key, table)
    return table


def system_image(pins: dict[str, str], abi: str) -> str:
    return "system-images;%s;%s;%s" % (
        pins["ANDROID_PLATFORM"],
        pins["ANDROID_SYSTEM_IMAGE_TAG"],
        abi,
    )


def packages(pins: dict[str, str], abi: str) -> list[str]:
    """The sdkmanager packages, in install order."""
    return [
        "platform-tools",
        "platforms;%s" % pins["ANDROID_PLATFORM"],
        "build-tools;%s" % pins["ANDROID_BUILD_TOOLS_VERSION"],
        "emulator",
        system_image(pins, abi),
    ]


def download(url: str, sha256: str, dest: pathlib.Path) -> None:
    """Fetch `url` into `dest`, refusing unless its sha256 is the pinned one. The partial file never stays."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    part = dest.with_name(dest.name + ".part")
    try:
        with (
            https.urlopen(url, timeout=DOWNLOAD_TIMEOUT) as res,
            part.open("wb") as out,
        ):
            while True:
                chunk = res.read(1 << 20)
                if not chunk:
                    break
                digest.update(chunk)
                out.write(chunk)
    except (OSError, ValueError) as exc:
        part.unlink(missing_ok=True)
        raise MobileToolchainError("download of %s failed: %s" % (url, exc)) from exc
    if digest.hexdigest() != sha256:
        part.unlink(missing_ok=True)
        raise MobileToolchainError(
            "sha256 of %s is %s, the pin is %s; nothing was installed"
            % (url, digest.hexdigest(), sha256)
        )
    part.replace(dest)


def _inside(base: pathlib.Path, target: pathlib.Path) -> bool:
    return target == base or base in target.parents


def extract_zip(archive: pathlib.Path, dest: pathlib.Path) -> None:
    """Unpack a zip with its executable bits kept (zipfile drops them) and no member outside `dest`."""
    base = dest.resolve()
    with zipfile.ZipFile(archive) as zf:
        for info in zf.infolist():
            target = (dest / info.filename).resolve()
            if not _inside(base, target):
                raise MobileToolchainError(
                    "%s holds a member outside its directory: %s" % (archive.name, info.filename)
                )
            if info.is_dir():
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, target.open("wb") as out:
                shutil.copyfileobj(src, out)
            mode = (info.external_attr >> 16) & 0o777
            if mode & stat.S_IXUSR:
                target.chmod(0o755)


def extract_tar(archive: pathlib.Path, dest: pathlib.Path) -> None:
    with tarfile.open(archive) as tf:
        tf.extractall(dest, filter="data")


def _single_dir(parent: pathlib.Path) -> pathlib.Path:
    entries = [p for p in parent.iterdir() if p.is_dir()]
    if len(entries) != 1:
        raise MobileToolchainError(
            "expected one top directory in %s, found %d" % (parent, len(entries))
        )
    return entries[0]


def _stage(root: pathlib.Path, name: str) -> pathlib.Path:
    """An empty directory under the toolchain home, for one archive and its extraction."""
    stage = home(root) / "stage" / name
    shutil.rmtree(stage, ignore_errors=True)
    stage.mkdir(parents=True)
    return stage


def install_jdk(root: pathlib.Path, pins: dict[str, str], say) -> None:
    target = jdk_home(root, pins)
    if (target / "bin" / "java").is_file():
        say("JDK %s already installed" % pins["JDK_VERSION"])
        return
    arch, sha_key, _abi = host_arch()
    version = pins["JDK_VERSION"]
    stage = _stage(root, "jdk")
    archive = stage / "jdk.tar.gz"
    say("Downloading Temurin JDK %s" % version)
    download(
        JDK_URL.format(version=version, arch=arch, file_version=version.replace("+", "_")),
        pins[sha_key],
        archive,
    )
    out = stage / "out"
    out.mkdir()
    extract_tar(archive, out)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(target, ignore_errors=True)
    _single_dir(out).rename(target)
    shutil.rmtree(stage, ignore_errors=True)


def install_gradle(root: pathlib.Path, pins: dict[str, str], say) -> None:
    target = gradle_home(root, pins)
    if (target / "bin" / "gradle").is_file():
        say("Gradle %s already installed" % pins["GRADLE_VERSION"])
        return
    stage = _stage(root, "gradle")
    archive = stage / "gradle.zip"
    say("Downloading Gradle %s" % pins["GRADLE_VERSION"])
    download(GRADLE_URL.format(version=pins["GRADLE_VERSION"]), pins["GRADLE_SHA256"], archive)
    out = stage / "out"
    out.mkdir()
    extract_zip(archive, out)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(target, ignore_errors=True)
    _single_dir(out).rename(target)
    shutil.rmtree(stage, ignore_errors=True)


def install_maestro(root: pathlib.Path, pins: dict[str, str], say) -> None:
    target = maestro_home(root, pins)
    if maestro(root, pins).is_file():
        say("Maestro %s already installed" % pins["MAESTRO_VERSION"])
        return
    stage = _stage(root, "maestro")
    archive = stage / "maestro.zip"
    say("Downloading Maestro %s" % pins["MAESTRO_VERSION"])
    download(MAESTRO_URL.format(version=pins["MAESTRO_VERSION"]), pins["MAESTRO_SHA256"], archive)
    out = stage / "out"
    out.mkdir()
    extract_zip(archive, out)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(target, ignore_errors=True)
    _single_dir(out).rename(target)
    shutil.rmtree(stage, ignore_errors=True)


def install_cmdline_tools(root: pathlib.Path, pins: dict[str, str], say) -> None:
    build = pins["ANDROID_CMDLINE_TOOLS_VERSION"]
    marker = sdk_root(root) / "cmdline-tools" / ".pinned-build"
    if sdkmanager(root).is_file() and marker.is_file() and marker.read_text().strip() == build:
        say("Android command-line tools %s already installed" % build)
        return
    stage = _stage(root, "cmdline-tools")
    archive = stage / "cmdline-tools.zip"
    say("Downloading Android command-line tools %s" % build)
    download(
        CMDLINE_TOOLS_URL.format(version=build), pins["ANDROID_CMDLINE_TOOLS_SHA256_LINUX"], archive
    )
    out = stage / "out"
    out.mkdir()
    extract_zip(archive, out)
    latest = sdk_root(root) / "cmdline-tools" / "latest"
    latest.parent.mkdir(parents=True, exist_ok=True)
    shutil.rmtree(latest, ignore_errors=True)
    (out / "cmdline-tools").rename(latest)
    marker.write_text(build + "\n", encoding="utf-8")
    shutil.rmtree(stage, ignore_errors=True)


def tool_env(
    root: pathlib.Path, pins: dict[str, str], base: dict[str, str] | None = None
) -> dict[str, str]:
    """The environment sdkmanager and the build tools run in."""
    env = dict(os.environ if base is None else base)
    sdk = sdk_root(root)
    env["JAVA_HOME"] = str(jdk_home(root, pins))
    env["ANDROID_HOME"] = str(sdk)
    env["ANDROID_SDK_ROOT"] = str(sdk)
    env["PATH"] = os.pathsep.join(
        [
            str(jdk_home(root, pins) / "bin"),
            str(gradle_home(root, pins) / "bin"),
            str(maestro_home(root, pins) / "bin"),
            str(sdk / "cmdline-tools" / "latest" / "bin"),
            str(sdk / "platform-tools"),
            str(sdk / "emulator"),
            env.get("PATH", ""),
        ]
    )
    return env


def install_sdk_packages(root: pathlib.Path, pins: dict[str, str], say) -> None:
    _arch, _key, abi = host_arch()
    env = tool_env(root, pins)
    manager = str(sdkmanager(root))
    say("Accepting the Android SDK licences")
    # `yes` is a stream; sdkmanager reads one answer per licence and stops asking once all are accepted.
    licences = subprocess.run(
        [manager, "--sdk_root=%s" % sdk_root(root), "--licenses"],
        input="y\n" * 64,
        env=env,
        text=True,
        capture_output=True,
        check=False,
        timeout=600,
    )
    if licences.returncode != 0:
        raise MobileToolchainError(
            "sdkmanager --licenses failed (rc=%d): %s"
            % (licences.returncode, licences.stderr[-400:])
        )
    wanted = packages(pins, abi)
    say("Installing %s (sdkmanager downloads them one after another)" % ", ".join(wanted))
    done = subprocess.run(
        [manager, "--sdk_root=%s" % sdk_root(root), "--install", *wanted],
        env=env,
        text=True,
        check=False,
        timeout=3600,
    )
    if done.returncode != 0:
        raise MobileToolchainError("sdkmanager --install failed (rc=%d)" % done.returncode)


def installed_packages(root: pathlib.Path, pins: dict[str, str]) -> list[str]:
    """The package ids `sdkmanager --list_installed` names."""
    result = subprocess.run(
        [str(sdkmanager(root)), "--sdk_root=%s" % sdk_root(root), "--list_installed"],
        env=tool_env(root, pins),
        text=True,
        capture_output=True,
        check=False,
        timeout=300,
    )
    if result.returncode != 0:
        raise MobileToolchainError(
            "sdkmanager --list_installed failed (rc=%d): %s"
            % (result.returncode, result.stderr[-400:])
        )
    ids = []
    for line in result.stdout.splitlines():
        # The current sdkmanager prints `build-tools/36.1.0   36.1.0   <name>` (path with slashes, columns by spaces); older ones print `build-tools;36.1.0 | 36.1.0 | <name>`. Both reduce to the `;` package id.
        cell = line.split("|", 1)[0].split()
        if not cell or cell[0] in ("Installed", "Path", "-------"):
            continue
        pkg = cell[0].replace("/", ";")
        if ";" in pkg or pkg in ("platform-tools", "emulator"):
            ids.append(pkg)
    return ids


def verify(root: pathlib.Path, say) -> None:
    """Refuse unless the pinned JDK, Gradle and every sdkmanager package are present at the pins."""
    pins = pins_of(root)
    _arch, _key, abi = host_arch()
    java = jdk_home(root, pins) / "bin" / "java"
    gradle = gradle_home(root, pins) / "bin" / "gradle"
    for tool in (java, gradle, maestro(root, pins), sdkmanager(root)):
        if not tool.is_file():
            raise MobileToolchainError(
                "%s is missing; run: MOBILE_TOOLCHAIN=1 ./run.sh setup" % tool
            )
    have = set(installed_packages(root, pins))
    missing = [p for p in packages(pins, abi) if p not in have]
    if missing:
        raise MobileToolchainError("sdkmanager --list_installed lacks %s" % ", ".join(missing))
    say(
        "mobile toolchain at the pins: JDK %s, Gradle %s, Maestro %s, %s"
        % (
            pins["JDK_VERSION"],
            pins["GRADLE_VERSION"],
            pins["MAESTRO_VERSION"],
            ", ".join(packages(pins, abi)),
        )
    )


def install(root: pathlib.Path, say) -> None:
    pins = pins_of(root)
    host_arch()
    install_jdk(root, pins, say)
    install_gradle(root, pins, say)
    install_maestro(root, pins, say)
    install_cmdline_tools(root, pins, say)
    install_sdk_packages(root, pins, say)
    verify(root, say)


def env_lines(root: pathlib.Path) -> list[str]:
    pins = pins_of(root)
    env = tool_env(root, pins, {"PATH": "$PATH"})
    keys = ("JAVA_HOME", "ANDROID_HOME", "ANDROID_SDK_ROOT", "PATH")
    # Every value is shell-quoted (a checkout path may hold a quote or $(...)); PATH keeps its trailing $PATH live.
    return ["export %s=%s" % (k, _shell_value(env[k])) for k in keys]


def _shell_value(value: str) -> str:
    return os.pathsep.join(
        '"$PATH"' if part == "$PATH" else shlex.quote(part) for part in value.split(os.pathsep)
    )


def facts(root: pathlib.Path) -> dict[str, str]:
    """What the e2e runner (packages/mobile/scripts/android-e2e.ts) needs to know of the pins, as one JSON object."""
    pins = pins_of(root)
    _arch, _key, abi = host_arch()
    return {
        "system_image": system_image(pins, abi),
        "build_tools": pins["ANDROID_BUILD_TOOLS_VERSION"],
        "android_user_home": str(home(root) / "android-user"),
    }


def run_install(ctx) -> int:
    """The `./run.sh setup` hook: 0 when the toolchain is installed and verified, 1 with the reason printed."""
    ctx.step("Mobile toolchain (MOBILE_TOOLCHAIN=1)")
    try:
        install(ctx.root, ctx.info)
    except (
        MobileToolchainError,
        toolchain.PinError,
        subprocess.TimeoutExpired,
        OSError,
        tarfile.TarError,
        zipfile.BadZipFile,
    ) as exc:
        ctx.error("mobile toolchain: %s" % exc)
        return 1
    ctx.say()
    return 0


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    verbs = ("install", "verify", "env", "facts")
    if len(args) != 1 or args[0] not in verbs:
        print(
            "usage: PYTHONPATH=.ci python3 -m rediacc_ci.setup.mobile_toolchain install|verify|env|facts",
            file=sys.stderr,
        )
        return 2
    root = paths.repo_root()
    printer = log.Logger()
    try:
        if args[0] == "install":
            install(root, lambda m: printer.emit("info", m))
        elif args[0] == "verify":
            verify(root, lambda m: printer.emit("info", m))
        elif args[0] == "facts":
            print(json.dumps(facts(root), sort_keys=True))
        else:
            print("\n".join(env_lines(root)))
    except (MobileToolchainError, toolchain.PinError) as exc:
        printer.emit("error", "mobile toolchain: %s" % exc)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
