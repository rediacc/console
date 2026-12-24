"""What legs a and b of the licensing drill make on the machines goes at the end of the run, also when it ends early (2026-12-24: the datastore, its fork, both images and a container unit stayed)."""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.drills import lib
from rediacc_ci.drills import license as lic
from rediacc_ci.well_known import DATASTORE_PATH

if TYPE_CHECKING:
    import pathlib

APP = "2185dc3e-5912-464f-89ea-f7b2c6b07818"
OTHER = "2fea131c-b85a-4e7b-8d8c-b5938177b1d8"
PARENT_ID = "11111111-1111-4111-8111-111111111111"
FORK_ID = "22222222-2222-4222-8222-222222222222"
MOUNT = "/mnt/rediacc-ds/drill-ds"
BASH = shutil.which("bash") or "/bin/bash"

# A machine in a JSON file: datastores, the apps in each, and the verbs `broken` refuses. The rules are renet's: a parent waits for its fork, a detach for its apps, an app's container unit goes with the app and the boot unit with the datastore.
FAKE_RENET = """#!%(py)s
import json, os, pathlib, sys
home = pathlib.Path(%(home)r)
state = json.loads((home / "state.json").read_text())
args = sys.argv[1:]
verb = " ".join(args[:2])
opt = lambda name: args[args.index(name) + 1]
with open(home / "calls", "a") as log:
    log.write(" ".join(args) + "\\n")
def fail(why):
    sys.exit("Error: " + why)
if verb in state["broken"]:
    fail(verb + " is broken")
stores = state["stores"]
at = lambda: next(s for s in stores.values() if s["mountPath"] == opt("--datastore"))
if verb == "datastore list":
    print(json.dumps([{"name": n, "state": s["state"], "mountPath": s["mountPath"]} for n, s in stores.items()]))
elif verb == "repository list":
    print(json.dumps([{"name": ".lock-x", "mounted": False}] + at()["apps"]))
elif verb == "repository license-status":
    print(json.dumps([{"repositoryGuid": a["name"]} for s in stores.values() for a in s["apps"]]))
elif verb == "repository unmount":
    for app in at()["apps"]:
        app["mounted"] = False
elif verb == "repository delete":
    if ":" in next(n for n, s in stores.items() if s is at()):
        fail("network belongs to another repository")
    at()["apps"] = [a for a in at()["apps"] if a["name"] != opt("--name")]
    (home / "units" / "rediacc-docker-131904.service").unlink(missing_ok=True)
elif verb == "datastore detach":
    store = stores[opt("--name")]
    if any(a["mounted"] for a in store["apps"]):
        fail("holders still present")
    store["state"] = "detached"
    if "--discard" in args:
        del stores[opt("--name")]
elif verb == "datastore delete":
    if len(stores) > 1 or stores[opt("--name")]["state"] == "attached":
        fail("still in use")
    del stores[opt("--name")]
    if "boot unit" not in state["broken"]:
        (home / "units" / "rediacc-ceph-mnt-rediacc-ds-drill-ds.service").unlink(missing_ok=True)
else:
    fail("unknown verb " + verb)
(home / "state.json").write_text(json.dumps(state))
"""
# Nothing outside the test's own directory is removed, and no unit of the test host is touched.
FAKE_SUDO = """#!/bin/sh
case "$1" in
systemctl) echo "$*" >> "%(home)s/calls"; exit 0 ;;
rm) case "$*" in *%(home)s*) ;; *) echo "$*" >> "%(home)s/calls"; exit 0 ;; esac ;;
esac
exec "$@"
"""


@pytest.fixture
def machine(tmp_path: pathlib.Path) -> pathlib.Path:
    for name in ("bin", "units", "licences/datastores/%s/repos" % PARENT_ID, "licences/repos"):
        (tmp_path / name).mkdir(parents=True)
    values = {"py": sys.executable, "home": str(tmp_path)}
    for name, text in (("renet", FAKE_RENET), ("sudo", FAKE_SUDO)):
        (tmp_path / "bin" / name).write_text(text % values)
        (tmp_path / "bin" / name).chmod(0o755)
    (tmp_path / "licences/repos" / OTHER).mkdir()
    units = tmp_path / "units"
    (units / "rediacc-docker-131904.service").write_text("--repo-mount-path %s/mounts/a\n" % MOUNT)
    (units / "rediacc-ceph-mnt-rediacc-ds-drill-ds.service").write_text("--path %s\n" % MOUNT)
    (units / "rediacc-docker-2816.service").write_text(
        "--repo-mount-path %s/mounts/b\n" % DATASTORE_PATH
    )
    put(
        tmp_path,
        {
            "drill-ds": {"state": "attached", "mountPath": MOUNT, "apps": [app(True)]},
            "drill-ds:remeter": {
                "state": "attached",
                "mountPath": MOUNT + "-remeter",
                "apps": [app(False)],
            },
        },
    )
    return tmp_path


def app(mounted: bool) -> dict:
    return {"name": APP, "network_id": 131904, "mounted": mounted}


def put(home: pathlib.Path, stores: dict, broken: tuple[str, ...] = ()) -> None:
    (home / "state.json").write_text(json.dumps({"stores": stores, "broken": broken}))


def stores_of(home: pathlib.Path) -> dict:
    return json.loads((home / "state.json").read_text())["stores"]


def clean(home: pathlib.Path) -> tuple[int, str]:
    script = lic.cleanup_script(
        "renet", APP, [PARENT_ID, FORK_ID], str(home / "units"), str(home / "licences")
    )
    proc = subprocess.run(
        [BASH, "-s"],
        input=script,
        capture_output=True,
        text=True,
        env={"PATH": "%s:/usr/bin:/bin" % (home / "bin")},
        check=False,
    )
    return proc.returncode, proc.stderr


def test_everything_the_drill_made_goes_and_nothing_else(machine: pathlib.Path) -> None:
    assert clean(machine) == (0, "")
    assert stores_of(machine) == {}
    assert [u.name for u in (machine / "units").iterdir()] == ["rediacc-docker-2816.service"]
    assert not list((machine / "licences/datastores").iterdir())
    assert (machine / "licences/repos" / OTHER).is_dir()
    calls = (machine / "calls").read_text()
    wiped = [c for c in calls.splitlines() if c.startswith("rm ")]
    assert len(wiped) == 1, wiped
    assert OTHER not in wiped[0]
    assert all(APP in path for path in wiped[0].split()[2:])


def test_a_second_run_finds_nothing_to_do(machine: pathlib.Path) -> None:
    clean(machine)
    assert clean(machine) == (0, "")


@pytest.mark.parametrize(
    "broken",
    ["datastore detach", "datastore delete", "repository delete", "repository license-status"],
)
def test_a_step_that_fails_is_said(machine: pathlib.Path, broken: str) -> None:
    put(machine, stores_of(machine), (broken,))
    code, err = clean(machine)
    assert code == 1
    assert "CLEANUP FAILED" in err


def test_a_container_unit_without_its_app_is_said(machine: pathlib.Path) -> None:
    """The datastore moved away and was deleted elsewhere: this machine knows neither, and the unit is still here."""
    put(machine, {})
    (machine / "units/rediacc-ceph-mnt-rediacc-ds-drill-ds.service").unlink()
    code, err = clean(machine)
    assert code == 1
    assert "rediacc-docker-131904.service" in err
    assert "2816" not in err


def test_a_boot_unit_that_outlives_its_datastore_is_said(machine: pathlib.Path) -> None:
    """2026-12-24: `renet datastore delete` left it. The drill removes nothing renet should have removed."""
    put(machine, stores_of(machine), ("boot unit",))
    code, err = clean(machine)
    assert code == 1
    assert "rediacc-ceph-mnt-rediacc-ds-drill-ds.service" in err
    assert stores_of(machine) == {}


def test_an_id_that_is_none_never_reaches_a_shell() -> None:
    for guid, scopes in (("$(id)", []), (APP, ["../x"])):
        with pytest.raises(ValueError, match="not an id"):
            lic.cleanup_script("renet", guid, scopes)


class _Machines(lic.License):
    """Two machines: which holds the datastore, and what the cleanup did where."""

    def setup(self, monkeypatch: pytest.MonkeyPatch, legs: str, held: dict[str, str]) -> None:
        self.o.legs = legs
        self.o.vm_ip, self.o.vm2_ip = "one", "two"
        self.held = held
        self.did: list[str] = []
        self.fails: set[str] = set()
        self.datastore_made = True
        self.repo_guid = APP
        monkeypatch.setattr(lic.subprocess, "run", self.process)

    def datastore_entry(self, _name: str, host: str = "") -> dict:
        return {"state": self.held[host]} if host in self.held else {}

    def ssh_argv(self, host: str, *_command: str) -> list[str]:
        return ["ssh", host]

    def process(self, argv: list[str], **_kw: object) -> subprocess.CompletedProcess[str]:
        if argv[0] == "ssh":
            self.did.append(argv[1])
            return subprocess.CompletedProcess(argv, int(argv[1] in self.fails), "", "")
        self.did.append(" ".join(argv[1:]))
        if "attach" not in self.fails:
            self.held = {**dict.fromkeys(self.held, "detached"), "one": "attached"}
        return subprocess.CompletedProcess(argv, int("attach" in self.fails), "", "")


@pytest.fixture
def drill(monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path):
    monkeypatch.setenv("TMPDIR", str(tmp_path))
    made = lib.Drill("license", selftest=False, keep_work=False)
    made.init()
    yield made
    monkeypatch.undo()
    made.teardown()


HOME = "datastore attach drill-ds --to %s" % lic.MACHINE_NAME


@pytest.mark.parametrize(
    ("legs", "held", "fails", "did"),
    [
        ("a", {"one": "attached"}, set(), ["one"]),
        ("a,b", {"one": "attached", "two": "detached"}, set(), ["one", "two"]),
        # Leg b ended with the datastore on the other machine, or on none: it comes home first.
        ("a,b", {"one": "detached", "two": "attached"}, set(), [HOME, "one", "two"]),
        ("a,b", {"one": "detached", "two": "detached"}, set(), [HOME, "one", "two"]),
        # It does not come: the machine that holds it goes first.
        ("a,b", {"one": "detached", "two": "attached"}, {"attach"}, [HOME, "two", "one"]),
        ("a", {}, set(), ["one"]),
    ],
)
def test_the_machine_that_holds_the_datastore_goes_first(
    drill, monkeypatch, legs, held, fails, did
) -> None:
    lab = _Machines(drill, lic.Options())
    lab.setup(monkeypatch, legs, held)
    lab.fails = fails
    assert lab.remove_datastore() == []
    assert lab.did == did
    assert lab.remove_datastore() == [], "a second call has nothing to do"
    assert lab.did == did


def test_what_stays_fails_the_run_and_is_named(drill, monkeypatch, capsys) -> None:
    lab = _Machines(drill, lic.Options())
    lab.setup(monkeypatch, "a,b", {"one": "attached"})
    lab.fails = {"two"}
    lab.clear_datastore()
    assert drill.failures == 1
    assert "LEFT BEHIND: the drill's datastore on two" in capsys.readouterr().err


def test_a_clean_end_passes_and_a_run_without_leg_a_asserts_nothing(drill, monkeypatch) -> None:
    lab = _Machines(drill, lic.Options())
    lab.setup(monkeypatch, "a", {"one": "attached"})
    lab.clear_datastore()
    assert (drill.count, drill.failures) == (1, 0)
    lab.clear_datastore()
    assert drill.count == 1


def test_an_early_end_cleans_up_too(drill, monkeypatch) -> None:
    """The create itself fails, and the run stops: the teardown still visits the machine."""
    lab = _Machines(drill, lic.Options())
    lab.setup(monkeypatch, "a", {"one": "attached"})
    lab.datastore_made = False
    monkeypatch.setattr(lab, "leg_a_preclean", lambda: None)

    def stop(_argv: list[str]) -> None:
        raise OSError("the connection is gone")

    monkeypatch.setattr(drill, "run", stop)
    with pytest.raises(OSError, match="connection"):
        lab.leg_a_fork_remeters()
    lab.teardown_hook()
    assert lab.did == ["one"]


def test_the_run_ends_with_the_cleanup(drill, monkeypatch) -> None:
    lab = _Machines(drill, lic.Options())
    lab.setup(monkeypatch, "f", {})
    order: list[str] = []
    for name in dir(lab):
        if name.startswith(("preflight_", "setup_")) or name in {"announce_cost", "leg_f_dto_boundary", "clear_datastore"}:  # fmt: skip
            monkeypatch.setattr(lab, name, lambda n=name: order.append(n))
    monkeypatch.setattr(lab.machine_legs, "preflight", lambda: None)
    monkeypatch.setattr(lab.machine_legs, "run", lambda: order.append("machine legs"))

    def summary() -> int:
        order.append("summary")
        return 0

    monkeypatch.setattr(drill, "summary", summary)
    lab.run_all()
    assert order[-4:] == ["leg_f_dto_boundary", "machine legs", "clear_datastore", "summary"]
