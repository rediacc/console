"""`rediacc_ci.testrun.ios_sim_smoke`: the simulator boot, install and launch smoke of ci-mobile.yml (box MO7).

`xcrun` exists only on macOS, so `simctl` is replaced by a scripted fake; the device pick, the bundle id read and the launch parsing are the parts that run here.
"""

from __future__ import annotations

import json
import plistlib
import subprocess
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.testrun import ios_sim_smoke as smoke

if TYPE_CHECKING:  # pragma: no cover - annotation only
    import pathlib

LISTING = {
    "devices": {
        "com.apple.CoreSimulator.SimRuntime.iOS-17-5": [
            {"udid": "OLD", "name": "iPhone 15", "isAvailable": True},
        ],
        "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [
            {"udid": "IPAD", "name": "iPad Air", "isAvailable": True},
            {"udid": "GONE", "name": "iPhone 16", "isAvailable": False},
            {"udid": "NEW", "name": "iPhone 16 Pro", "isAvailable": True},
        ],
        "com.apple.CoreSimulator.SimRuntime.watchOS-11-2": [
            {"udid": "WATCH", "name": "iPhone-looking watch", "isAvailable": True},
        ],
    }
}


def test_the_newest_ios_runtime_and_an_available_iphone_win() -> None:
    assert smoke.pick_device(LISTING) == "NEW"


def test_no_iphone_is_a_refusal() -> None:
    with pytest.raises(smoke.SmokeError):
        smoke.pick_device(
            {
                "devices": {
                    "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [{"udid": "X", "name": "iPad"}]
                }
            }
        )


def test_an_older_runtime_is_used_when_the_newest_has_no_available_iphone() -> None:
    listing = {
        "devices": {
            "com.apple.CoreSimulator.SimRuntime.iOS-17-5": [
                {"udid": "OLD", "name": "iPhone 15", "isAvailable": True}
            ],
            "com.apple.CoreSimulator.SimRuntime.iOS-18-2": [
                {"udid": "IPAD", "name": "iPad Air", "isAvailable": True}
            ],
        }
    }
    assert smoke.pick_device(listing) == "OLD"


def test_liveness_needs_the_launched_pid_on_a_line_for_the_bundle() -> None:
    sibling = "55\t0\tUIKitApplication:com.rediacc.app.widget[1a2b]\n"
    assert not smoke.is_alive(sibling, "com.rediacc.app", 99)
    other_pid = "55\t0\tUIKitApplication:com.rediacc.app[1a2b]\n"
    assert not smoke.is_alive(other_pid, "com.rediacc.app", 99)
    listed_dead = "-\t0\tUIKitApplication:com.rediacc.app[1a2b]\n"
    assert not smoke.is_alive(listed_dead, "com.rediacc.app", 99)
    assert smoke.is_alive(
        "1\t0\tcom.apple.springboard\n99\t0\tUIKitApplication:com.rediacc.app[1a2b]\n",
        "com.rediacc.app",
        99,
    )


def _app(tmp_path: pathlib.Path, bundle: str = "com.rediacc.app") -> pathlib.Path:
    app = tmp_path / "App.app"
    app.mkdir()
    with open(app / "Info.plist", "wb") as handle:
        plistlib.dump({"CFBundleIdentifier": bundle} if bundle else {}, handle)
    return app


def test_the_bundle_id_comes_from_the_build(tmp_path: pathlib.Path) -> None:
    assert smoke.bundle_id(str(_app(tmp_path))) == "com.rediacc.app"


def test_a_build_without_a_bundle_id_is_refused(tmp_path: pathlib.Path) -> None:
    with pytest.raises(smoke.SmokeError):
        smoke.bundle_id(str(_app(tmp_path, bundle="")))


def test_the_launch_pid_is_parsed() -> None:
    assert smoke.launched_pid("com.rediacc.app: 4242\n", "com.rediacc.app") == 4242
    with pytest.raises(smoke.SmokeError):
        smoke.launched_pid("An error was encountered\n", "com.rediacc.app")


def _fake_simctl(
    monkeypatch: pytest.MonkeyPatch, running: bool, *, sibling_only: bool = False
) -> list[tuple[str, ...]]:
    calls: list[tuple[str, ...]] = []

    def fake(*args: str, **_kw: int) -> subprocess.CompletedProcess[str]:
        calls.append(args)
        out = ""
        if args[:2] == ("list", "devices"):
            out = json.dumps(LISTING)
        elif args[0] == "launch":
            out = "com.rediacc.app: 99\n"
        elif args[:2] == ("spawn", "NEW"):
            if sibling_only:
                out = "77\t0\tUIKitApplication:com.rediacc.app.widget[3c4d]\n"
            elif running:
                out = "99\t0\tUIKitApplication:com.rediacc.app[1a2b]\n"
            else:
                out = "1\t0\tcom.apple.springboard\n"
        return subprocess.CompletedProcess(list(args), 0, out, "")

    monkeypatch.setattr(smoke, "simctl", fake)
    monkeypatch.setattr(smoke, "SETTLE_SECONDS", 0)
    return calls


def test_a_running_app_passes_and_the_simulator_shuts_down(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _fake_simctl(monkeypatch, running=True)
    assert smoke.main([str(_app(tmp_path)), str(tmp_path / "shot.png")]) == 0
    verbs = [c[0] for c in calls]
    assert verbs == ["list", "boot", "bootstatus", "install", "launch", "spawn", "io", "shutdown"]


def test_an_app_gone_after_launch_fails_and_still_shuts_down(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = _fake_simctl(monkeypatch, running=False)
    assert smoke.main([str(_app(tmp_path)), str(tmp_path / "shot.png")]) == 1
    assert calls[-1][0] == "shutdown"


def test_a_sibling_service_with_the_bundle_prefix_does_not_pass_the_smoke(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    calls = _fake_simctl(monkeypatch, running=False, sibling_only=True)
    assert smoke.main([str(_app(tmp_path)), str(tmp_path / "shot.png")]) == 1
    assert "(pid 99) is not running" in capsys.readouterr().err
    assert calls[-1][0] == "shutdown"


@pytest.mark.parametrize(
    ("state", "rc"), [("Booting", 0), ("Booted", 0), ("Shutting Down", 1), ("Creating", 1)]
)
def test_a_device_that_boots_already_is_waited_for(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, state: str, rc: int
) -> None:
    calls = _fake_simctl(monkeypatch, running=True)
    fake = smoke.simctl

    def answers(*args: str, **kw: int) -> subprocess.CompletedProcess[str]:
        done = fake(*args, **kw)
        if args[0] == "boot":
            done.returncode, done.stderr = 149, "Unable to boot device in current state: " + state
        return done

    monkeypatch.setattr(smoke, "simctl", answers)
    assert smoke.main([str(_app(tmp_path)), str(tmp_path / "shot.png")]) == rc
    assert ("bootstatus" in [c[0] for c in calls]) is (rc == 0)


def test_boot_alone_waits_and_leaves_the_device_running(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = _fake_simctl(monkeypatch, running=True)
    assert smoke.main(["boot"]) == 0
    assert [c[0] for c in calls] == ["list", "boot", "bootstatus"]


def test_a_missing_app_is_refused(tmp_path: pathlib.Path) -> None:
    assert smoke.main([str(tmp_path / "nope.app"), str(tmp_path / "shot.png")]) == 1
    assert smoke.main([]) == 2
