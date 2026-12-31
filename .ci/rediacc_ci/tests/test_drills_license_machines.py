"""Legs g, h and i of the license drill in a simulated world: two machines, an account server and a clock. No VM, no network.

Each control breaks one thing the legs exist to prove, and the leg must fail; and whatever fails, the machines are put back.
"""

from __future__ import annotations

import hashlib
import io
import json
import os
import pathlib
import subprocess
import types
from typing import Any

import pytest

from rediacc_ci.drills import license as lic_mod
from rediacc_ci.drills import license_machines as lm
from rediacc_ci.drills import released_4_0_1, wire
from rediacc_ci.ops import machine_dates

VM1, VM2 = "192.168.111.11", "192.168.111.12"
SUB = "33333333-3333-4333-8333-333333333333"
OLD_FILE = b"the released file"


def guid(n: int) -> str:
    return "550e8400-e29b-41d4-a716-%012d" % n


class World(lic_mod.License):
    """The machines, the server and the drill object the legs talk to."""

    d: Any

    def __init__(self, tmp: pathlib.Path) -> None:
        self.tmp, self.broken = tmp, set[str]()
        self.on = {VM1: True, VM2: True}
        self.boots = 1
        self.ahead = False
        self.version = "0.0.0-dev"
        self.server = True
        self.over = False
        self.cap_full = False
        self.clock_steps: list[str] = []
        self.purged: list[str] = []
        # host -> name -> [guid, starts, note]
        self.apps: dict[str, dict[str, list[Any]]] = {VM1: {lm.APP: [guid(1), 0, ""]}, VM2: {}}
        self.next = 2
        self.renet = {VM1: "a" * 64, VM2: "a" * 64}
        # Starts of the drill's app that a power cut would still lose.
        self.unwritten = 0
        self.failed: list[str] = []
        self.passed: list[str] = []
        self.out: Any = {}
        work = tmp / "work"
        work.mkdir(exist_ok=True)
        opts = lic_mod.Options()
        opts.legs, opts.vm_ip, opts.vm2_ip = "g,h,i", VM1, VM2
        self.d = types.SimpleNamespace(
            root=tmp,
            work=work,
            code=0,
            host="bridge",
            step=lambda _t: None,
            note=lambda _t: None,
            cli_env=lambda: {"REDIACC_CONFIG": "drill-license"},
            assert_equal=self.judge,
            assert_exit=lambda want, what: self.judge(want, self.d.code, what),
            stop_gateway=lambda: setattr(self, "server", False),
            wait_gateway_down=lambda: None,
            restart_gateway=lambda: setattr(self, "server", True),
            server_url=lambda: self.server_url,
        )
        super().__init__(self.d, opts)
        self.repo_guid, self.server_url, self.rdc = guid(1), "http://bridge:4800", "rdc"
        self.api_token, self.subscription_id = "tok", SUB

    # -- the parts of the drill object the legs use

    def judge(self, want: object, got: object, what: str) -> None:
        (self.passed if want == got else self.failed).append(what)

    def capture(self, _what: str, _body: str) -> None:
        self.d.code = 0

    def cli(self, *args: str) -> None:
        if args[:2] == ("machine", "setup"):
            self.version = "0.0.0-dev"

    def patch_subscription(self, patch: dict) -> str:
        self.cap_full = patch.get("orderNewMachines") is not None
        return ""

    def new_machines(self) -> int:
        return 1

    def activate_repo_for(self, _machine: str) -> str:
        return "{}"

    def status_guids(self, host: str) -> set[str]:
        return {app[0] for app in self.apps[host].values()}

    def status_entries(self, host: str) -> list[dict]:
        ended = self.ahead and "licenses never end" not in self.broken
        return [
            {
                "repositoryGuid": app[0],
                "status": "expired" if ended and name == lm.COPY else "valid",
            }
            for name, app in self.apps[host].items()
        ]

    def mine(self, results: object) -> list[dict]:
        return results if isinstance(results, list) else []

    def stdout_field(self, _path: str) -> object:
        return self.out

    def ssh_run(self, _host: str, _command: str) -> None:
        self.d.code = 0
        refused = "old renewal refused" in self.broken and self.version == lm.OLD_VERSION
        self.out = [
            {"repositoryGuid": app[0], "outcome": "refused" if refused else "renewed"}
            for app in self.apps[VM1].values()
        ]

    def license_status(self) -> str:
        state = "extra" if self.over else "covered"
        return json.dumps(
            {
                "machines": {
                    "extra": 1,
                    "allWait": self.over and "nobody waits" not in self.broken,
                    "machines": [{"machineId": "m1", "state": state}],
                }
            }
        )

    def ssh_out(self, host: str, command: str, stdin: str | None = None) -> tuple[int, str]:
        if not self.on[host]:
            return 255, ""
        for app in self.apps[host].values():
            if app[0] in command and lm.LOG_FILE in command:
                return 0, str(app[1])
            if app[0] in command and lm.NOTE_FILE in command:
                return 0, app[2]
        if stdin and "set-time" in stdin:
            return self.set_clock(stdin)
        if stdin:
            self.purged += [g for g in map(guid, range(9)) if g in stdin]
            return 0, "PURGED"
        if "curl" in command:
            return (0 if self.server or "server answers" in self.broken else 7), ""
        if command.startswith("sha256sum"):
            return 0, "%s  /usr/bin/renet\n" % self.renet[host] if self.renet[host] else ""
        if command == "sudo sync":
            self.unwritten = 0
            return (1 if "no sync" in self.broken else 0), ""
        answers = {"boot_id": "boot-%d" % self.boots, "machine-id": "m1\n", "version": self.version}
        if command == "date +%s":
            now = lm.time.time() + (lm.CLOCK_DAYS * lm.DAY_S if self.ahead else 0)
            return 0, str(int(now))
        return 0, next((text for key, text in answers.items() if key in command), "")

    def set_clock(self, script: str) -> tuple[int, str]:
        back = "RESTORED" in script
        self.clock_steps.append("back" if back else "ahead")
        self.ahead = not back
        return 0, ""

    # -- the commands

    def start(self, host: str, name: str) -> None:
        self.apps[host][name][1] += 1
        if name == lm.APP:
            self.unwritten += 1

    def add(self, host: str, name: str, starts: int = 0, note: str = "") -> None:
        self.apps[host][name] = [guid(self.next), starts, note]
        self.next += 1

    def virsh(self, *args: str) -> str:
        verb = args[0]
        if verb == "domstate":
            return "running" if self.on[VM1] else "shut off"
        if verb == "destroy":
            self.on[VM1] = "power stays on" in self.broken
        if verb == "start":
            self.on[VM1] = True
        if verb == "reset":
            self.boots += 1
            self.apps[VM1][lm.APP][1] -= self.unwritten
            self.ahead = self.ahead and "clock is corrected" not in self.broken
            if "no start at boot" not in self.broken:
                self.start(VM1, lm.APP)
        return ""

    def call(self, argv: list[str], _env: dict, _stdin: str | None = None) -> tuple[int, str]:
        old, args = argv[0] != "rdc", argv[1:]
        verb = tuple(args[:2])
        if verb == ("machine", "setup") and old:
            self.version = lm.OLD_VERSION
        if verb == ("repo", "create"):
            return self.create(args)
        if verb == ("repo", "sync"):
            folder = pathlib.Path(args[args.index("--local") + 1])
            self.apps[VM1][args[3]][2] = (folder / lm.NOTE_FILE).read_text()
        if verb == ("repo", "fork"):
            self.add(VM1, lm.COPY, starts=1)
        if verb == ("repo", "up"):
            return self.up(args)
        if verb == ("repo", "delete"):
            for host in self.apps.values():
                host.pop(args[2], None)
        if verb == ("backup", "restore"):
            if "@" not in args[2]:
                return 2, "Error: <artifact-ref> must name where it lives: use repo@place"
            return self.restore()
        return 0, ""

    def answer(self, argv: list[str], _env: dict) -> object:
        assert argv[1:3] == ["backup", "manifests"]
        found = [] if "no backup" in self.broken else [{"snapshotId": "snap-1"}]
        return {"data": {"manifests": found}}

    def create(self, args: list[str]) -> tuple[int, str]:
        if args[2] == lm.REFUSED and "new work passes" not in self.broken:
            if self.over:
                waits = "waits" if self.version == lm.OLD_VERSION else "has been waiting"
                return 1, "New work %s on all\n  machines since 2027-01-01" % waits
            return (
                1,
                "You already have 1 new machines. Restoring your own data works here all the same.",
            )
        self.add(VM2 if lm.MACHINE2 in args else VM1, args[2])
        return 0, ""

    def up(self, args: list[str]) -> tuple[int, str]:
        offline = not self.server and "no start without a server" in self.broken
        names = [lm.APP, lm.COPY] if "--all" in args else [args[2]]
        for name in names:
            stuck = name == lm.COPY and self.ahead and "ended license stops the copy" in self.broken
            stuck |= name == lm.OLD_APP and self.over and "old app stays down" in self.broken
            if not stuck and not offline:
                self.start(VM1, name)
        return (1 if offline else 0), ""

    def restore(self) -> tuple[int, str]:
        if self.cap_full and "restore waits" in self.broken:
            return 1, "NEW_MACHINES_REACHED"
        _, starts, note = self.apps[VM1][lm.APP]
        wrong = "other data" in self.broken
        self.add(VM2, lm.RESTORED, starts + 1, "0" * 32 + "\n" if wrong else note)
        return 0, ""


@pytest.fixture
def world(tmp_path: pathlib.Path) -> World:
    return World(tmp_path)


@pytest.fixture
def legs(world: World, monkeypatch: pytest.MonkeyPatch) -> lm.MachineLegs:
    made = lm.MachineLegs(world)
    monkeypatch.setattr(made, "virsh", world.virsh)
    monkeypatch.setattr(made, "call", world.call)
    monkeypatch.setattr(made, "answer", world.answer)
    monkeypatch.setattr(made, "setup_store", lambda: None)
    monkeypatch.setattr(made, "rows", lambda _sql: [])
    monkeypatch.setattr(lm, "fetch_old_cli", lambda target, _sha: target)
    monkeypatch.setattr(lm.time, "sleep", lambda _s: None)
    clock = iter(range(0, 10**9, 100))
    monkeypatch.setattr(lm.time, "monotonic", lambda: next(clock))

    def age(_rows: object, subscription_id: str, days: int) -> None:
        assert subscription_id == SUB
        world.over = world.over or days > 30

    monkeypatch.setattr(machine_dates, "age", age)
    return made


def as_before(world: World) -> bool:
    return world.on[VM1] and not world.ahead and world.server and world.version != lm.OLD_VERSION


def test_all_three_legs_hold_and_leave_the_machines_as_they_were(
    world: World, legs: lm.MachineLegs
) -> None:
    legs.run()
    assert world.failed == []
    assert as_before(world)
    assert world.clock_steps == ["ahead", "back"]
    # Only the drill's own app is left, for the drill's own removal.
    assert {name for host in world.apps.values() for name in host} == {lm.APP}
    assert set(world.purged) == {legs.restored_guid, legs.old_guid, legs.copy_guid}


@pytest.mark.parametrize(
    ("leg", "broken", "says"),
    [
        ("g", "no backup", "the backup is in the store"),
        ("g", "new work passes", "a new app on the second machine is refused"),
        ("g", "power stays on", "the first machine is off"),
        ("g", "restore waits", "`backup restore drill-repo@drill-lic-1` succeeds"),
        ("g", "other data", "it holds the same data"),
        ("h", "old renewal refused", "its license is renewed"),
        ("h", "old app stays down", "its app stops and starts"),
        ("h", "new work passes", "made with the old version is refused"),
        ("h", "nobody waits", "it is past day 30"),
        ("i", "new work passes", "a new app is refused"),
        ("i", "server answers", "the machine reaches no account server"),
        ("i", "licenses never end", "the license of the copy has ended"),
        ("i", "no start without a server", "`repo up --all` succeeds"),
        ("i", "ended license stops the copy", "its copy stops and starts"),
        ("i", "clock is corrected", "its clock is still ahead"),
        ("i", "no start at boot", "the app starts by itself"),
        ("i", "no sync", "the starts so far are on the disk"),
    ],
)
def test_what_must_never_fail_fails_its_leg_and_the_machines_are_put_back(
    world: World, legs: lm.MachineLegs, leg: str, broken: str, says: str
) -> None:
    world.o.legs = leg
    world.broken = {broken}
    legs.run()
    assert len(world.failed) == 1, world.failed
    assert says in world.failed[0]
    assert as_before(world)
    # Nothing a leg made is left, however early it ended: the seeded app is the drill's own to remove.
    assert {name for host in world.apps.values() for name in host} == {lm.APP}


def test_a_leg_that_ends_early_does_not_stop_the_next(world: World, legs: lm.MachineLegs) -> None:
    world.broken = {"other data", "old renewal refused"}
    legs.run()
    assert len(world.failed) == 2
    assert "the app starts by itself" in world.passed


def test_a_machine_that_cannot_be_put_right_ends_the_run_by_name(
    world: World, legs: lm.MachineLegs, monkeypatch: pytest.MonkeyPatch
) -> None:
    def dead(*args: str) -> str:
        return "" if args[0] == "start" else World.virsh(world, *args)

    world.broken = {"other data"}
    monkeypatch.setattr(legs, "virsh", dead)
    legs.run()
    assert world.failed[-1] == "the machine is as it was before"
    assert "the app starts by itself" not in world.passed


def test_an_app_that_cannot_be_deleted_is_named(
    world: World,
    legs: lm.MachineLegs,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    def stuck(argv: list[str], env: dict, stdin: str | None = None) -> tuple[int, str]:
        return (1, "") if argv[1:3] == ["repo", "delete"] else world.call(argv, env, stdin)

    world.o.legs, world.broken = "i", {"no start at boot"}
    monkeypatch.setattr(legs, "call", stuck)
    legs.run()
    assert "LEFT BEHIND: app %s on %s" % (legs.copy_guid, VM1) in capsys.readouterr().err
    assert world.failed[-1] == "every app a leg made is gone"


@pytest.mark.parametrize("host", [VM1, VM2])
def test_another_renet_at_the_end_fails_the_run(
    world: World, legs: lm.MachineLegs, monkeypatch: pytest.MonkeyPatch, host: str
) -> None:
    seen: list[tuple[object, object]] = []

    def judge(want: object, got: object, what: str) -> None:
        if "renet this run named" in what:
            seen.append((want, got))
        world.judge(want, got, what)

    def rebuilt(argv: list[str], env: dict, stdin: str | None = None) -> tuple[int, str]:
        world.renet[host] = "b" * 64
        return world.call(argv, env, stdin)

    world.d.assert_equal = judge
    monkeypatch.setattr(legs, "call", rebuilt)
    legs.run()
    assert world.failed == ["%s runs the renet this run named" % host]
    assert ("a" * 64, "b" * 64) in seen


def test_a_renet_without_a_hash_starts_no_leg(world: World, legs: lm.MachineLegs) -> None:
    world.renet[VM1] = ""
    legs.run()
    assert world.failed == ["the renet under test has a sha256 to name"]
    assert world.apps[VM1][lm.APP][1] == 0


def test_the_words_of_a_failed_read_are_no_hash(
    legs: lm.MachineLegs, monkeypatch: pytest.MonkeyPatch
) -> None:
    said = (127, "bash: line 1: renet: command not found")
    monkeypatch.setattr(legs.lic, "ssh_out", lambda *_a, **_k: said)
    assert legs.renet_sha(VM1) == lm.NO_ANSWER
    said = (0, "%s  /usr/bin/renet" % ("a" * 64))
    assert legs.renet_sha(VM1) == "a" * 64


def test_an_answer_is_read_from_stdout_and_progress_from_neither(
    world: World, tmp_path: pathlib.Path
) -> None:
    rdc = tmp_path / "rdc"
    rdc.write_text(
        '#!/bin/bash\necho \'→ Starting CLI\' >&2\necho \'{"data":[{"snapshotId":"s1"}]}\'\nexit ${RC:-0}\n'
    )
    rdc.chmod(0o755)
    legs = lm.MachineLegs(world)
    assert lm.snapshot_ids(legs.answer([str(rdc)], dict(os.environ))) == ["s1"]
    assert legs.answer([str(rdc)], {**os.environ, "RC": "1"}) is wire.MISSING
    code, both = legs.call([str(rdc)], dict(os.environ))
    assert code == 0
    assert "Starting CLI" in both


@pytest.mark.parametrize(
    ("change", "says"),
    [
        ({"vm_ip": "10.0.0.5"}, "not an ops VM"),
        ({"vm2_ip": "192.168.111.12.example.com"}, "not an ops VM"),
        ({"restart_gateway": False}, "--no-restart"),
    ],
)
def test_the_legs_refuse_any_other_machine_or_a_shared_server(
    world: World, legs: lm.MachineLegs, change: dict, says: str, capsys: pytest.CaptureFixture[str]
) -> None:
    for name, value in change.items():
        setattr(world.o, name, value)
    with pytest.raises(SystemExit):
        legs.preflight()
    assert says in capsys.readouterr().err


def test_a_machine_that_is_not_the_named_domain_is_refused(
    world: World, legs: lm.MachineLegs, monkeypatch: pytest.MonkeyPatch
) -> None:
    def virsh(verb: str, name: str) -> str:
        on = name != "rediacc12" or second_runs
        return "uuid-1" if verb == "domuuid" else "running" if on else "shut off"

    second_runs = True
    monkeypatch.setattr(legs, "virsh", virsh)
    monkeypatch.setattr(world, "ssh_out", lambda *_a, **_k: (0, "UUID-1\n"))
    legs.preflight()
    second_runs = False
    with pytest.raises(SystemExit):
        legs.preflight()
    second_runs = True
    monkeypatch.setattr(world, "ssh_out", lambda *_a, **_k: (0, "uuid-2\n"))
    with pytest.raises(SystemExit):
        legs.preflight()


def test_the_legs_run_only_when_named() -> None:
    opts = lic_mod.Options()
    assert not any(opts.enabled(leg) for leg in lm.LEGS)
    assert set(lm.LEGS) < set(lic_mod.KNOWN_LEGS)


def test_only_these_legs_give_the_server_a_database_of_its_own(
    world: World, legs: lm.MachineLegs
) -> None:
    assert legs.gateway_extra()["DATABASE_PATH"].startswith(str(world.work))
    world.o.legs = "a,b,c,d,e,f"
    assert legs.gateway_extra() == {}


# -- the released file


def test_a_released_file_with_another_checksum_is_never_kept(tmp_path: pathlib.Path) -> None:
    target = tmp_path / "rdc"
    with pytest.raises(lm.LegError, match="not the released"):
        lm.fetch_old_cli(target, "0" * 64, lambda *_a, **_k: io.BytesIO(OLD_FILE))
    assert not target.exists()


def test_the_released_file_is_fetched_once(tmp_path: pathlib.Path) -> None:
    asked: list[str] = []

    def answer(url: str, **_k: object) -> io.BytesIO:
        asked.append(url)
        return io.BytesIO(OLD_FILE)

    good = hashlib.sha256(OLD_FILE).hexdigest()
    for _ in range(2):
        assert os.access(lm.fetch_old_cli(tmp_path / "rdc", good, answer), os.X_OK)
    assert len(asked) == 1
    assert asked[0].endswith("/cli/v4.0.1/rdc-linux-x64")


# -- the scripts, run by a real shell


@pytest.fixture
def shell(tmp_path: pathlib.Path):
    """Runs a script with `sudo` and `timedatectl` as stand-ins; the paths of the machine lie under `tmp_path`."""
    tools = tmp_path / "bin"
    tools.mkdir()
    for name, body in (("sudo", 'exec "$@"'), ("timedatectl", 'echo "$@" >> "$CALLS"')):
        (tools / name).write_text("#!/bin/bash\n%s\n" % body)
        (tools / name).chmod(0o755)
    root = tmp_path / "root"
    (root / "var/lib/rediacc/license").mkdir(parents=True)
    calls = tmp_path / "calls"

    def run(script: str) -> list[str]:
        calls.write_text("")
        env = {**os.environ, "PATH": "%s:%s" % (tools, os.environ["PATH"]), "CALLS": str(calls)}
        local = script.replace("/var/lib/rediacc", str(root / "var/lib/rediacc"))
        subprocess.run(["bash", "-c", local], check=True, env=env, capture_output=True)
        return calls.read_text().splitlines()

    return run, root / "var/lib/rediacc/license/chain-state.json", root / "var/lib/rediacc"


def test_the_clock_goes_ahead_and_back_and_the_chain_state_with_it(shell: Any) -> None:
    run, chain, base = shell
    chain.write_text("before")
    ahead = run(lm.clock_ahead_script(45))
    assert ahead[0] == "set-ntp false"
    assert ahead[1].startswith("set-time ")
    # renet raised the mark meanwhile; and an interrupted run is started again.
    chain.write_text("45 days on")
    run(lm.clock_ahead_script(45))
    back = run(lm.clock_back_script(1_800_000_000))
    assert back[-1] == "set-ntp true"
    assert back[1].startswith("set-time 2027-01-15")
    assert chain.read_text() == "before"
    assert not (base / "drill-clock").exists()


def test_a_chain_state_that_was_not_there_is_gone_again(shell: Any) -> None:
    run, chain, _ = shell
    run(lm.clock_ahead_script(45))
    chain.write_text("45 days on")
    run(lm.clock_back_script(1_800_000_000))
    assert not chain.exists()


def test_a_clock_no_leg_moved_is_left_alone(shell: Any) -> None:
    run, chain, _ = shell
    chain.write_text("before")
    assert run(lm.clock_back_script(1_800_000_000)) == []
    assert chain.read_text() == "before"


def test_each_start_of_the_app_is_one_line(tmp_path: pathlib.Path) -> None:
    (tmp_path / "Rediaccfile").write_text(lm.rediaccfile())
    env = {**os.environ, "REDIACC_WORKING_DIR": str(tmp_path)}
    script = "cd %s && . ./Rediaccfile && up && down && up" % tmp_path
    subprocess.run(["bash", "-c", script], check=True, env=env)
    assert (tmp_path / lm.LOG_FILE).read_text().count("up ") == 2


def test_the_words_of_the_released_version_are_its_login_and_nothing_else():
    """check:ci-vocabulary-parity leaves this one file out of its scan, so nothing else may stand in it."""
    words = {k: v for k, v in vars(released_4_0_1).items() if not k.startswith("__")}
    words.pop("annotations")
    assert words == {"LOGIN": ("subscription", "login")}
