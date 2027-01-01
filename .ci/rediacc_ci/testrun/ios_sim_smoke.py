"""Boot an iOS simulator, install the simulator build, launch it and screenshot it (PLAN-ai-security-fixes-mobile, box MO7).

    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.ios_sim_smoke <App.app> <screenshot.png>
    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.ios_sim_smoke boot   # only boot, so that it can go on beside the build

macOS only (`xcrun simctl`). The device is the first available iPhone on the newest installed iOS runtime that has one (an older runtime is used when the newest lists no available iPhone), so a runner image refresh moves the device with it rather than failing on a hard-coded model name. The bundle id is read from the build's own Info.plist, never typed here. A launch that exits non-zero, or a launched pid that no `launchctl list` line for the bundle carries a few seconds after launch (a crash at start), fails the smoke. The simulator is shut down on every path.
"""

from __future__ import annotations

import json
import os
import plistlib
import re
import subprocess
import sys
import time

SETTLE_SECONDS = 8


class SmokeError(Exception):
    """A failure the caller prints."""


def simctl(*args: str, timeout: int = 600) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["xcrun", "simctl", *args], capture_output=True, text=True, check=False, timeout=timeout
    )


def _runtime_key(runtime: str) -> tuple[int, ...]:
    """`com.apple.CoreSimulator.SimRuntime.iOS-18-2` -> (18, 2); anything else sorts first."""
    found = re.search(r"\.iOS-([0-9-]+)$", runtime)
    if found is None:
        return ()
    return tuple(int(p) for p in found.group(1).split("-") if p)


def pick_device(listing: dict) -> str:
    """The udid of the first available iPhone on the newest iOS runtime in `simctl list devices available -j`."""
    devices = listing.get("devices", {})
    for runtime in sorted(devices, key=_runtime_key, reverse=True):
        if not _runtime_key(runtime):
            continue
        for device in devices[runtime]:
            if device.get("isAvailable", True) and device.get("name", "").startswith("iPhone"):
                return device["udid"]
    raise SmokeError("no available iPhone simulator on any iOS runtime")


def bundle_id(app: str) -> str:
    with open(os.path.join(app, "Info.plist"), "rb") as handle:
        info = plistlib.load(handle)
    value = info.get("CFBundleIdentifier", "")
    if not value:
        raise SmokeError("%s/Info.plist has no CFBundleIdentifier" % app)
    return value


def launched_pid(stdout: str, bundle: str) -> int:
    """`simctl launch` prints `<bundle>: <pid>`."""
    found = re.search(r"%s: (\d+)" % re.escape(bundle), stdout)
    if found is None:
        raise SmokeError("simctl launch printed no pid: %r" % stdout.strip())
    return int(found.group(1))


def is_alive(launchctl_list: str, bundle: str, pid: int) -> bool:
    """True when a `launchctl list` line (`<pid>\\t<status>\\t<label>`) carries the launched pid and a label naming the bundle exactly (`UIKitApplication:<bundle>[...]`), so a sibling service whose label merely starts with the bundle id does not count."""
    for line in launchctl_list.splitlines():
        parts = line.split("\t")
        if len(parts) >= 3 and parts[0].strip() == str(pid) and ("%s[" % bundle) in parts[2]:
            return True
    return False


def _must(result: subprocess.CompletedProcess[str], what: str) -> str:
    if result.returncode != 0:
        raise SmokeError(
            "%s failed (rc=%d): %s" % (what, result.returncode, result.stderr.strip()[-600:])
        )
    return result.stdout


def device() -> str:
    """The same device for `boot` and for the smoke after it."""
    return pick_device(
        json.loads(_must(simctl("list", "devices", "available", "-j"), "simctl list"))
    )


def boot(udid: str) -> None:
    """Boot the device, or go on with one that boots or has booted already, and wait until it is ready."""
    began = time.monotonic()
    booted = simctl("boot", udid)
    if booted.returncode != 0 and "current state: Boot" not in booted.stderr:
        _must(booted, "simctl boot")
    _must(simctl("bootstatus", udid, "-b", timeout=900), "simctl bootstatus")
    print("device %s ready after %ds" % (udid, time.monotonic() - began), flush=True)


def run(app: str, screenshot: str) -> None:
    if not os.path.isdir(app):
        raise SmokeError("%s is not a directory (expected the simulator .app)" % app)
    bundle = bundle_id(app)
    udid = device()
    print("device %s, bundle %s" % (udid, bundle))
    try:
        boot(udid)
        _must(simctl("install", udid, app), "simctl install")
        pid = launched_pid(_must(simctl("launch", udid, bundle), "simctl launch"), bundle)
        print("launched pid %d" % pid)
        time.sleep(SETTLE_SECONDS)
        alive = simctl("spawn", udid, "launchctl", "list")
        if not is_alive(_must(alive, "launchctl list"), bundle, pid):
            raise SmokeError(
                "%s (pid %d) is not running %ds after launch" % (bundle, pid, SETTLE_SECONDS)
            )
        _must(simctl("io", udid, "screenshot", screenshot), "simctl io screenshot")
        print("screenshot %s" % screenshot)
    finally:
        simctl("shutdown", udid)


def main(argv: list[str]) -> int:
    if argv != ["boot"] and len(argv) != 2:
        print(
            "usage: PYTHONPATH=.ci python3 -m rediacc_ci.testrun.ios_sim_smoke <App.app> <screenshot.png>",
            file=sys.stderr,
        )
        return 2
    try:
        if argv == ["boot"]:
            boot(device())
        else:
            run(argv[0], argv[1])
    except (SmokeError, OSError, subprocess.TimeoutExpired, ValueError) as exc:
        print("ios smoke: %s" % exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
