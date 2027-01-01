"""Tests for `rediacc_ci.testrun.onprem_stack` against a fake runtime: no docker, no account server, no network. One test drives the real process-group helpers with a real sleeping process tree."""

from __future__ import annotations

import base64
import contextlib
import json
import os
import pathlib
import socket
import ssl
import stat
import subprocess
import sys
import time
import types
from datetime import UTC, datetime, timedelta

import pytest

from rediacc_ci import paths
from rediacc_ci.core import ops_fleet, resource_lock
from rediacc_ci.release import renet_key_gate
from rediacc_ci.testrun import onprem_license, start_account
from rediacc_ci.testrun import onprem_stack as mod

TOKEN_VALUE = "rdc_secret_token_value"
MACHINE_SECRET = "machine-secret-value-xyz"
RECOVERY_CODE = "RC1-recovery-code-value"
DELEGATION_BEARER = "rdt_delegation_bearer_value"
SUBSCRIPTION = "0b7e0e64-6d2b-4a7e-9a55-1f6f0f5c1a01"


def _public(seed: int) -> str:
    """A well-formed public key that nobody holds the private half of."""
    return base64.b64encode(renet_key_gate.SPKI_ED25519_HEADER + bytes([seed]) * 32).decode()


ROOT_KEY, STACK_KEY = _public(1), _public(2)
SIGNING_HALF = "the-private-half-of-the-stack"


class FakeRuntime(mod.Runtime):
    """Replaces every side effect; `fail` names the step that raises."""

    def __init__(self, answering: set[int] | None = None, fail: str = "") -> None:
        self.answering = answering or set()
        self.listening: set[int] = set()
        self.fail = fail
        self.groups: list[tuple[list[str], dict[str, str]]] = []
        self.killed: list[int] = []
        self.starts: dict[int, str | None] = {}
        self.runs: list[tuple[list[str], dict[str, str] | None]] = []
        self.seeded: list[str] = []
        self.scopes: dict[str, list[str]] = {}
        self.rustfs_started = False
        self.rustfs_port = 0
        self.rustfs_up = False
        self.next_pid = 5000
        self.daemon_mode = "daemon"
        # The ops fleet as libvirt sees it: VM id -> [status, domain uuid]. `ops up --basic` starts 1 and 11 when absent; a recreated VM gets a new uuid.
        self.fleet: dict[int, list[str]] = {}
        self.uuids = 0
        self.locks = 0
        self.exit_status: int | None = None
        # The bench and the account server's certificate inbox. `bench_answer` replaces the issued certificate, `inbox` is the server's verdict ("" never answers).
        self.credentials_error = ""
        self.bench_answer: onprem_license.Answer | None = None
        self.asked: list[tuple[str, dict, str]] = []
        self.cert_fields: dict[str, object] = {}
        self.inbox = "applied"
        self.inbox_dir: pathlib.Path | None = None

    def boot(self, *ids: int, status: str = "running") -> FakeRuntime:
        for vm in ids:
            self.uuids += 1
            self.fleet[vm] = [status, "uuid-%d-%d" % (vm, self.uuids)]
        return self

    def _fleet_run(self, argv: list[str]) -> subprocess.CompletedProcess | None:
        if argv[1:] == ops_fleet.ops_argv("status", "-o", "json"):
            ids = sorted({1, 11} | set(self.fleet))
            vms = [
                {
                    "id": vm,
                    "name": "rediacc%d" % vm,
                    "ip": "192.168.111.%d" % vm,
                    "status": self.fleet.get(vm, ["not found"])[0],
                    "role": "bridge" if vm == 1 else "worker" if vm < 20 else "ceph",
                }
                for vm in ids
            ]
            return subprocess.CompletedProcess(
                argv, 0, json.dumps({"success": True, "data": {"vms": vms}}), ""
            )
        if argv[1:] == ops_fleet.ops_argv("up", "--basic"):
            self.boot(*[vm for vm in (1, 11) if vm not in self.fleet])
        if argv[1:] == ops_fleet.ops_argv("down"):
            self.fleet.clear()
        if argv[1:-1] == ["ops", "vm", "destroy"]:
            self.fleet.pop(int(argv[-1]), None)
        return None

    def fleet_lock(self):
        self.locks += 1
        return contextlib.nullcontext()

    def vm_uuid(self, name: str) -> str | None:
        found = self.fleet.get(int(name.removeprefix("rediacc")))
        return found[1] if found else None

    def exited(self, _pgid: int) -> int | None:
        return self.exit_status

    def port_answers(self, port: int) -> bool:
        return port in self.answering or port in self.listening

    def spawn_group(self, argv, env, *_unused) -> int:
        self.groups.append((argv, env))
        self.next_pid += 1
        return self.next_pid

    def group_start(self, pgid: int) -> str | None:
        return self.starts.get(pgid, "t%d" % pgid)

    def kill_group(self, pgid: int) -> None:
        self.killed.append(pgid)

    def run(self, argv, env=None, cwd=None, timeout=600) -> subprocess.CompletedProcess:
        del cwd, timeout  # the fake takes the real signature and ignores both
        self.runs.append((argv, env))
        joined = " ".join(argv)
        if argv[0] == "ssh-keygen":
            key = pathlib.Path(argv[-1])
            key.write_text("PRIVATE", encoding="utf-8")
            pathlib.Path(str(key) + ".pub").write_text("ssh-ed25519 AAAA test\n", encoding="utf-8")
        if argv[:2] == ["docker", "run"] and "-p" in argv:
            self.listening.add(int(argv[argv.index("-p") + 1].split(":")[1]))
        answer = self._fleet_run(argv)
        if self.fail and self.fail in joined:
            return subprocess.CompletedProcess(argv, 1, "refused: why", "boom")
        if answer is not None:
            return answer
        return subprocess.CompletedProcess(argv, 0, "", "")

    def http_get(self, url: str, *_unused) -> tuple[int, str]:
        if self.fail == "health" and url.endswith("/health"):
            return 0, ""
        if url.endswith("/v1/server-info"):
            return 200, json.dumps({"mode": self.daemon_mode})
        return 200, "{}"

    def sleep(self, _seconds: float) -> None:
        """The account server's poll of its inbox."""
        new = self.inbox_dir / "new.json" if self.inbox_dir else None
        if new is not None and new.exists() and self.inbox:
            new.rename(new.with_name("%s.json" % self.inbox))

    def token_scopes(self, _root: pathlib.Path) -> mod.TokenScopes:
        return super().token_scopes(paths.repo_root())

    def licence_credentials(self) -> onprem_license.Credentials:
        if self.credentials_error:
            raise onprem_license.LicenceError(self.credentials_error)
        return onprem_license.Credentials(DELEGATION_BEARER, SUBSCRIPTION)

    def production_key(self, root: pathlib.Path) -> str:
        self.inbox_dir = mod.Layout(root).licence_dir / "cert-inbox"
        return ROOT_KEY

    def bench_post(self, path: str, body: dict, bearer: str) -> onprem_license.Answer:
        self.asked.append((path, body, bearer))
        if self.bench_answer is not None:
            return self.bench_answer
        now = datetime.now(UTC)
        fields = {
            "subscriptionId": body["subscriptionId"],
            "delegatedPublicKey": body["delegatedPublicKey"],
            "validFrom": now.isoformat(),
            "validUntil": (now + timedelta(days=1)).isoformat(),
            **self.cert_fields,
        }
        signed = {
            "payload": base64.b64encode(json.dumps(fields).encode()).decode(),
            "signature": "c2ln",
            "publicKeyId": renet_key_gate.key_fingerprint(ROOT_KEY),
        }
        return onprem_license.Answer(
            201, {"id": "cert-1", "cert": signed, "autoRenewToken": "a-renew-bearer"}
        )

    def signature_holds(self, _key: str, _payload: str, _signature: str) -> bool:
        return self.fail != "signature"

    def seed(
        self,
        _port: int,
        email: str,
        wanted: dict[str, list[str]],
        _numbers: dict[str, int] | None = None,
    ) -> list[str]:
        if self.fail == "seed":
            raise mod.StackError("seeding failed")
        self.seeded.append(email)
        self.scopes.update(wanted)
        return ["%s-%s" % (TOKEN_VALUE, name) for name in wanted]

    def seed_store(self, _port: int, _email: str) -> dict:
        return {
            "machineSecretId": "ms-1",
            "machineSecret": MACHINE_SECRET,
            "recoveryCode": RECOVERY_CODE,
        }

    def rustfs_alive(self, port: int) -> bool:
        if self.fail == "rustfs":
            return False
        return self.rustfs_started or port in self.answering

    def start_rustfs(self, port: int) -> None:
        self.rustfs_started = True
        self.rustfs_port = port

    def free_port(self) -> int:
        return 9201

    def port_holder(self, port: int) -> str:
        return "docker container account-config-rustfs" if port in self.answering else ""

    def keys(self) -> dict[str, str]:
        return {"edPriv": SIGNING_HALF, "edPub": STACK_KEY, "xPriv": "c", "xPub": "d"}


@pytest.fixture
def layout(tmp_path: pathlib.Path) -> mod.Layout:
    return mod.Layout(tmp_path)


def _up(layout: mod.Layout, rt: FakeRuntime, *extra: str) -> int:
    return mod.main(["up", "--from-source", *extra], runtime=rt, root=layout.root)


def _env_of(layout: mod.Layout) -> dict[str, str]:
    lines = layout.env_file.read_text(encoding="utf-8").splitlines()
    return dict(line.split("=", 1) for line in lines)


def test_up_writes_an_env_file_naming_every_piece_and_no_secret(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    env = dict(
        line.split("=", 1) for line in layout.env_file.read_text(encoding="utf-8").splitlines()
    )
    assert env["ONPREM_ACCOUNT_URL"] == "http://127.0.0.1:4910"
    assert env["ONPREM_DAEMON_URL"] == "http://127.0.0.1:8480"
    assert env["ONPREM_CONFIG_NAME"] == mod.CONFIG_NAME
    assert env["ONPREM_MACHINES"] == "container"
    assert env["ONPREM_MACHINE_IP"] == "127.0.0.1"
    assert env["ONPREM_ACCOUNT_SQLITE"] == str(layout.sqlite)
    text = layout.env_file.read_text(encoding="utf-8")
    assert TOKEN_VALUE not in text
    assert MACHINE_SECRET not in text
    for key in ("EXECUTOR", "ENROLL", "OTHER"):
        token_path = pathlib.Path(env["ONPREM_%s_TOKEN_FILE" % key])
        assert token_path.read_text(encoding="utf-8").startswith(TOKEN_VALUE)
        assert stat.S_IMODE(token_path.stat().st_mode) == 0o600
    # The grants suite opens the store with the owner's recovery code, kept in a 0600 file like the tokens.
    assert RECOVERY_CODE not in text
    recovery = pathlib.Path(env["ONPREM_RECOVERY_CODE_FILE"])
    assert recovery.read_text(encoding="utf-8").strip() == RECOVERY_CODE
    assert stat.S_IMODE(recovery.stat().st_mode) == 0o600
    # The account server pushes a revoked agent grant to the stack's daemon.
    assert rt.groups[0][1]["EXECUTOR_URL"] == "http://127.0.0.1:8480"


def test_up_starts_the_pieces_in_order_and_records_them(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    names = [argv[0] for argv, _ in rt.groups]
    assert names == ["npx", str(layout.root / "rdc.sh")]
    assert rt.groups[0][0][-1] == "src/entry/on-premise.ts"
    assert rt.groups[0][1]["TEST_MODE"] == "true"
    assert rt.groups[0][1]["ON_PREMISE_MODE"] == "true"
    daemon_argv = rt.groups[1][0]
    assert daemon_argv[daemon_argv.index("--host") + 1] == "127.0.0.1"
    state = json.loads(layout.state_file.read_text(encoding="utf-8"))
    assert [g["name"] for g in state["groups"]] == ["account", "daemon"]
    assert state["containers"] == [mod.RUSTFS_CONTAINER, mod.MACHINE_CONTAINER]
    assert state["compose"] == []


def test_machine_secret_travels_in_the_environment_only(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    enable = [(a, e) for a, e in rt.runs if "enable" in a]
    assert len(enable) == 1
    argv, env = enable[0]
    assert MACHINE_SECRET not in " ".join(argv)
    assert env is not None
    assert env["REDIACC_MACHINE_SECRET"] == MACHINE_SECRET
    assert "ms-1" in argv


@pytest.mark.parametrize(
    "port", [mod.DEFAULT_ACCOUNT_PORT, mod.DEFAULT_DAEMON_PORT, mod.DEFAULT_SSH_PORT]
)
def test_a_port_that_answers_is_refused_before_anything_starts(
    layout: mod.Layout, port: int
) -> None:
    rt = FakeRuntime(answering={port})
    assert _up(layout, rt) == 1
    assert rt.groups == []
    assert rt.runs == []
    assert not rt.rustfs_started
    assert not layout.state_file.exists()


def test_a_busy_default_rustfs_port_moves_to_a_free_one(layout: mod.Layout) -> None:
    rt = FakeRuntime(answering={9100})
    assert _up(layout, rt) == 0
    assert rt.rustfs_port == 9201
    env = dict(
        line.split("=", 1) for line in layout.env_file.read_text(encoding="utf-8").splitlines()
    )
    assert env["ONPREM_RUSTFS_PORT"] == "9201"
    assert rt.groups[0][1]["CONFIG_R2_ENDPOINT"] == "http://127.0.0.1:9201"


def test_a_free_default_rustfs_port_stays_9100(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    assert rt.rustfs_port == 9100


def test_an_explicit_rustfs_port_is_used_and_a_busy_one_is_refused(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt, "--rustfs-port", "9333") == 0
    assert rt.rustfs_port == 9333
    busy = FakeRuntime(answering={9100})
    assert _up(layout, busy, "--rustfs-port", "9100") == 1
    assert not busy.rustfs_started


def test_a_stale_rustfs_listener_is_refused(layout: mod.Layout) -> None:
    rt = FakeRuntime(answering={mod.RUSTFS_PORT})
    assert _up(layout, rt, "--rustfs-port", str(mod.RUSTFS_PORT)) == 1
    assert not rt.rustfs_started
    assert rt.groups == []


def test_a_free_port_is_the_control_that_starts(layout: mod.Layout) -> None:
    assert _up(layout, FakeRuntime(answering={9})) == 0


@pytest.mark.parametrize(
    "fail",
    [
        "rustfs",
        "health",
        "seed",
        "ssh-keygen",
        "docker run",
        "config init",
        "machine add",
        "vault enable",
    ],
)
def test_every_failure_tears_down_everything_started(layout: mod.Layout, fail: str) -> None:
    rt = FakeRuntime(fail=fail)
    assert _up(layout, rt) == 1
    started = len(rt.groups)
    assert len(rt.killed) == started
    removed = [a for a, _ in rt.runs if a[:3] == ["docker", "rm", "-f"]]
    # The RustFS container is recorded first; the machine container just before its `docker run`, so it is removed from the machine step on.
    recorded_containers = 1 if fail in {"rustfs", "health", "seed", "ssh-keygen"} else 2
    assert len(removed) == recorded_containers
    assert not layout.env_file.exists()
    if fail == "rustfs":
        # The fake also fails `docker rm -f` of a name containing "rustfs", so that container stays recorded for a later `down` (review b7004c9a.1).
        assert json.loads(layout.state_file.read_text())["containers"] == [mod.RUSTFS_CONTAINER]
    else:
        assert not layout.state_file.exists()


def test_a_daemon_that_answers_as_a_container_fails_the_run(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    rt.daemon_mode = "container"
    assert _up(layout, rt) == 1
    assert len(rt.killed) == 2
    assert not layout.env_file.exists()


def test_an_interrupt_mid_up_still_tears_down(layout: mod.Layout) -> None:
    class Interrupted(FakeRuntime):
        def seed(self, *_unused):
            raise KeyboardInterrupt

    rt = Interrupted()
    with pytest.raises(KeyboardInterrupt):
        _up(layout, rt)
    assert len(rt.killed) == 1
    assert not layout.state_file.exists()


def test_down_stops_every_recorded_piece_and_clears_the_files(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    down_rt = FakeRuntime()
    assert mod.main(["down"], runtime=down_rt, root=layout.root) == 0
    assert len(down_rt.killed) == 2
    assert any(a[:3] == ["docker", "rm", "-f"] for a, _ in down_rt.runs)
    assert not layout.state_file.exists()
    assert not layout.env_file.exists()


def test_down_with_nothing_recorded_is_a_clean_no_op(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert mod.main(["down"], runtime=rt, root=layout.root) == 0
    assert rt.runs == []


def test_down_reports_a_container_that_will_not_go(layout: mod.Layout) -> None:
    assert _up(layout, FakeRuntime()) == 0
    rt = FakeRuntime(fail="docker rm")
    assert mod.main(["down"], runtime=rt, root=layout.root) == 1
    assert len(rt.killed) == 2
    # The container that would not go stays recorded, so a second `down` retries it (review b7004c9a.1).
    assert layout.state_file.exists()
    kept = json.loads(layout.state_file.read_text())
    assert kept["containers"]
    assert kept["groups"] == []
    assert mod.main(["down"], runtime=FakeRuntime(), root=layout.root) == 0
    assert not layout.state_file.exists()


def test_up_over_a_recorded_stack_is_refused(layout: mod.Layout) -> None:
    assert _up(layout, FakeRuntime()) == 0
    rt = FakeRuntime()
    assert _up(layout, rt) == 1
    assert rt.groups == []


def test_image_with_the_node_entry_is_refused(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert mod.main(["up", "--entry", "node"], runtime=rt, root=layout.root) == 1
    assert rt.groups == []


def test_image_run_passes_keys_by_name_never_by_value(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert mod.main(["up"], runtime=rt, root=layout.root) == 0
    (argv, _) = next((a, e) for a, e in rt.runs if a[:2] == ["docker", "run"] and mod.IMAGE in a)
    assert "ACCOUNT_ED25519_PRIVATE_KEY" in argv
    assert not any(part.startswith("ACCOUNT_ED25519_PRIVATE_KEY=") for part in argv)
    assert "DATABASE_PATH=/data/account.db" in argv


def test_the_rustfs_container_gets_its_keys_by_name_never_by_value(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """15d5c279.1: a key on the `docker run` argv is readable through `ps`, so the RustFS container names its variables and docker copies the values from the environment, as the bucket call does."""
    calls: list[tuple[list[str], dict[str, str] | None]] = []

    def fake_run(
        argv: list[str], env: dict[str, str] | None = None, **_kwargs: object
    ) -> subprocess.CompletedProcess:
        calls.append((list(argv), env))
        return subprocess.CompletedProcess(argv, 0, "", "")

    monkeypatch.setattr(mod.subprocess, "run", fake_run)
    monkeypatch.setattr(mod.account, "rustfs_alive", lambda _port: True)
    mod.Runtime().start_rustfs(9100)
    (argv, env) = next((a, e) for a, e in calls if a[:3] == ["docker", "run", "-d"])
    assert "RUSTFS_SECRET_KEY" in argv
    assert "RUSTFS_ACCESS_KEY" in argv
    assert not any(mod.RUSTFS_KEY in part for part in argv)
    assert env is not None
    assert env["RUSTFS_SECRET_KEY"] == mod.RUSTFS_KEY
    assert env["RUSTFS_ACCESS_KEY"] == mod.RUSTFS_KEY


def test_status_names_a_gone_group(layout: mod.Layout) -> None:
    layout.dir.mkdir()
    layout.state_file.write_text(
        json.dumps(
            {
                "groups": [{"name": "account", "pgid": 2**22 + 12345}],
                "containers": [],
                "compose": [],
            }
        ),
        encoding="utf-8",
    )
    assert mod.main(["status"], runtime=FakeRuntime(), root=layout.root) == 0


def test_status_without_a_stack_is_nonzero(layout: mod.Layout) -> None:
    assert mod.main(["status"], runtime=FakeRuntime(), root=layout.root) == 1


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["bogus"],
        ["up", "--machines", "metal"],
        ["up", "--certificate", "none"],
        ["up", "--certificate", "throwaway", "--machines", "vm"],
        ["up", "--certificate", "throwaway", "--entry", "node", "--from-source"],
        ["up", "--entry", "x"],
        ["up", "--account-port", "0"],
        ["up", "--ssh-port"],
        ["down", "--from-source"],
    ],
)
def test_bad_usage_exits_2(layout: mod.Layout, argv: list[str]) -> None:
    assert mod.main(argv, runtime=FakeRuntime(), root=layout.root) == 2


def test_kill_group_ends_the_whole_process_tree() -> None:
    """The real helpers: a leader that forks a sleeper is gone, children included, after kill_group."""
    runtime = mod.Runtime()
    log_file = pathlib.Path(os.devnull)
    pgid = runtime.spawn_group(
        [
            sys.executable,
            "-c",
            "import subprocess,time; subprocess.Popen(['sleep','60']); time.sleep(60)",
        ],
        dict(os.environ),
        pathlib.Path.cwd(),
        log_file,
    )
    time.sleep(0.5)
    os.killpg(pgid, 0)
    runtime.kill_group(pgid)
    with pytest.raises(ProcessLookupError):
        os.killpg(pgid, 0)


def test_kill_group_of_a_gone_group_is_done() -> None:
    mod.Runtime().kill_group(2**22 + 54321)


def test_port_answers_sees_a_real_listener() -> None:
    with socket.socket() as server:
        server.bind(("127.0.0.1", 0))
        server.listen(1)
        port = server.getsockname()[1]
        assert mod.Runtime().port_answers(port)
    assert not mod.Runtime().port_answers(port)


class _SlowKillRuntime(FakeRuntime):
    """kill_group of the named pgid raises what the real one raises when SIGKILL is ignored."""

    def __init__(self, slow: int, gone: int = -1) -> None:
        super().__init__()
        self.slow, self.gone = slow, gone

    def kill_group(self, pgid: int) -> None:
        super().kill_group(pgid)
        if pgid == self.slow:
            raise subprocess.TimeoutExpired("child", 10)
        if pgid == self.gone:
            raise ProcessLookupError


def _recorded(layout: mod.Layout, rt: FakeRuntime, *, pgids: tuple[int, ...]) -> mod.Stack:
    stack = mod.Stack(layout, rt)
    for n, pgid in enumerate(pgids):
        stack.record_group("g%d" % n, pgid)
    stack.record_container("c1")
    return stack


def test_a_group_that_ignores_sigkill_does_not_stop_the_rest_of_the_teardown(
    layout: mod.Layout,
) -> None:
    """Review b7004c9a.2: TimeoutExpired from kill_group is a recorded failure, not an escape."""
    rt = _SlowKillRuntime(slow=11)
    stack = _recorded(layout, rt, pgids=(10, 11, 12))
    failures = stack.teardown()
    assert rt.killed == [12, 11, 10]
    assert len(failures) == 1
    assert "process group 11" in failures[0]
    assert any(a[:3] == ["docker", "rm", "-f"] for a, _ in rt.runs)
    assert [g["pgid"] for g in stack.state["groups"]] == [11]


def test_a_group_that_is_already_gone_counts_as_stopped(layout: mod.Layout) -> None:
    """Review e52259aa.2: ProcessLookupError drops the group from the state with no failure."""
    rt = _SlowKillRuntime(slow=-1, gone=10)
    stack = _recorded(layout, rt, pgids=(10,))
    assert stack.teardown() == []
    assert stack.state["groups"] == []


def test_a_recycled_group_id_is_never_signalled(layout: mod.Layout) -> None:
    """Review b7004c9a.4/e52259aa.1: a pgid whose leader start time changed since it was recorded belongs to another process."""
    rt = FakeRuntime()
    stack = _recorded(layout, rt, pgids=(10, 11))
    rt.starts[10] = "recycled"
    assert stack.teardown() == []
    assert rt.killed == [11]
    assert stack.state["groups"] == []


def test_a_group_whose_leader_exited_is_still_signalled(layout: mod.Layout) -> None:
    """Review c49521fb.1: an exited leader reads as no start time; the group id stays reserved while members live, so the survivors are signalled."""
    rt = FakeRuntime()
    stack = _recorded(layout, rt, pgids=(10,))
    rt.starts[10] = None
    assert stack.teardown() == []
    assert rt.killed == [10]


def test_a_group_with_the_recorded_start_time_is_still_signalled(layout: mod.Layout) -> None:
    """Silent control for the recycled-id test: an unchanged start time reaches kill_group."""
    rt = FakeRuntime()
    stack = _recorded(layout, rt, pgids=(10,))
    assert stack.teardown() == []
    assert rt.killed == [10]


def test_group_start_reads_the_proc_start_time_of_a_live_process() -> None:
    """The real reader returns a tick count for this process and None for a pid that does not exist."""
    start = mod.Runtime().group_start(os.getpid())
    assert start is not None
    assert start.isdigit()
    assert mod.Runtime().group_start(2**22 + 999) is None


def _down(layout: mod.Layout, rt: FakeRuntime) -> int:
    return mod.main(["down"], runtime=rt, root=layout.root)


def _destroyed(rt: FakeRuntime) -> list[int]:
    return [int(a[-1]) for a, _ in rt.runs if a[1:-1] == ["ops", "vm", "destroy"]]


def _ran_ops_down(rt: FakeRuntime) -> bool:
    return any(a[1:] == ops_fleet.ops_argv("down") for a, _ in rt.runs)


FULL_FLEET = (1, 11, 12, 21, 22, 23)


def test_the_vms_the_stack_started_are_recorded_and_stopped_on_down(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt, "--machines", "vm") == 0
    # The VM verbs name the dev config, never the production default an unflagged ./rdc.sh reads.
    assert any(a[1:] == ops_fleet.ops_argv("up", "--basic") for a, _ in rt.runs)
    recorded = json.loads(layout.state_file.read_text())["vms"]
    assert [(vm["id"], bool(vm["uuid"])) for vm in recorded] == [(1, True), (11, True)]
    assert rt.locks == 1
    rt.runs.clear()
    assert _down(layout, rt) == 0
    assert _destroyed(rt) == [11, 1]
    assert not _ran_ops_down(rt)
    assert rt.locks == 2
    assert not layout.state_file.exists()


@pytest.mark.parametrize("fail", ["", "machine add", "vault enable", "daemon"])
def test_a_fleet_that_was_up_before_the_stack_is_never_stopped(
    layout: mod.Layout, fail: str
) -> None:
    """2026-12-22: a failed daemon step ran `ops down` and destroyed six VMs another run was working on."""
    rt = FakeRuntime(fail=fail).boot(*FULL_FLEET)
    if fail == "daemon":
        rt.daemon_mode = "container"
    before = dict(rt.fleet)
    assert _up(layout, rt, "--machines", "vm") == (1 if fail else 0)
    if not fail:
        assert json.loads(layout.state_file.read_text())["vms"] == []
        assert _down(layout, rt) == 0
    assert rt.fleet == before
    assert not _ran_ops_down(rt)
    assert _destroyed(rt) == []
    # A running fleet is used as it is: `ops up` would run its orchestration over the machines again.
    assert not any(a[1:] == ops_fleet.ops_argv("up", "--basic") for a, _ in rt.runs)


def test_only_the_missing_vm_of_a_partial_fleet_is_stopped(layout: mod.Layout) -> None:
    rt = FakeRuntime().boot(1, 12)
    assert _up(layout, rt, "--machines", "vm", "--vm", "11") == 0
    assert _down(layout, rt) == 0
    assert _destroyed(rt) == [11]
    assert set(rt.fleet) == {1, 12}


@pytest.mark.parametrize("status", ["shut off", "paused", "unknown"])
def test_a_vm_that_exists_but_does_not_run_is_refused(layout: mod.Layout, status: str) -> None:
    """`ops up` recreates a VM that is not running, which destroys its disk."""
    rt = FakeRuntime().boot(1).boot(11, status=status)
    assert _up(layout, rt, "--machines", "vm") == 1
    assert not any(a[1:] == ops_fleet.ops_argv("up", "--basic") for a, _ in rt.runs)
    assert set(rt.fleet) == {1, 11}


def test_a_vm_someone_else_recreated_since_is_left_running(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt, "--machines", "vm") == 0
    rt.fleet.clear()
    rt.boot(1, 11)
    assert _down(layout, rt) == 0
    assert _destroyed(rt) == []
    assert set(rt.fleet) == {1, 11}
    assert not layout.state_file.exists()


def test_a_vm_with_no_recorded_identity_is_left_running(layout: mod.Layout) -> None:
    rt = FakeRuntime().boot(1, 11)
    layout.dir.mkdir(parents=True)
    layout.state_file.write_text(
        json.dumps({"vms": ["ops-basic", {"id": 11, "name": "rediacc11", "uuid": ""}]}),
        encoding="utf-8",
    )
    assert _down(layout, rt) == 0
    assert _destroyed(rt) == []
    assert not _ran_ops_down(rt)


def test_a_vm_that_will_not_stop_stays_recorded(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt, "--machines", "vm") == 0
    rt.fail = "vm destroy 11"
    assert _down(layout, rt) == 1
    assert [vm["id"] for vm in json.loads(layout.state_file.read_text())["vms"]] == [11]


def test_a_failed_ops_up_stops_the_vms_it_had_started(layout: mod.Layout) -> None:
    rt = FakeRuntime(fail="ops up").boot(12)
    assert _up(layout, rt, "--machines", "vm", "--vm", "11") == 1
    assert _destroyed(rt) == [11, 1]
    assert set(rt.fleet) == {12}


@pytest.mark.parametrize(
    ("args", "ambient", "vm"), [((), "", 12), (("--vm", "11"), "", 11), ((), "11", 11)]
)
def test_a_running_fleet_gives_vm_12_unless_another_is_named(
    layout: mod.Layout, monkeypatch: pytest.MonkeyPatch, args: tuple, ambient: str, vm: int
) -> None:
    """VM 11 carries a machine of the bench (2026-12-23)."""
    monkeypatch.setenv("ONPREM_VM", ambient)
    rt = FakeRuntime().boot(*FULL_FLEET)
    assert _up(layout, rt, "--machines", "vm", *args) == 0
    assert "ONPREM_MACHINE_IP=192.168.111.%d\n" % vm in layout.env_file.read_text()


def test_a_named_vm_that_ops_up_would_not_start_is_refused(layout: mod.Layout) -> None:
    rt = FakeRuntime().boot(1, 11)
    assert _up(layout, rt, "--machines", "vm", "--vm", "12") == 1
    assert not any(a[1:] == ops_fleet.ops_argv("up", "--basic") for a, _ in rt.runs)


def test_down_removes_the_anonymous_volumes_of_its_containers(layout: mod.Layout) -> None:
    """The RustFS image declares its data directory a volume, so each stack left one behind (2026-12-23)."""
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    rt.runs.clear()
    assert _down(layout, rt) == 0
    removed = [a for a, _ in rt.runs if a[:2] == ["docker", "rm"]]
    assert removed
    assert all("-v" in a for a in removed)


def test_the_stack_names_its_public_address_and_keeps_the_cli_home_in_the_run(
    layout: mod.Layout,
) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    server = next(env for argv, env in rt.groups if "tsx" in argv)
    assert server["PUBLIC_SITE_URL"] == "http://localhost:%d" % mod.DEFAULT_ACCOUNT_PORT
    homes = {env["HOME"] for argv, env in rt.runs + rt.groups if env and argv[0].endswith("rdc.sh")}
    assert homes == {str(layout.cli_home)}


def test_an_unreadable_fleet_starts_nothing(layout: mod.Layout) -> None:
    rt = FakeRuntime(fail="ops status").boot(*FULL_FLEET)
    assert _up(layout, rt, "--machines", "vm") == 1
    assert not any(a[1:] == ops_fleet.ops_argv("up", "--basic") for a, _ in rt.runs)
    assert set(rt.fleet) == set(FULL_FLEET)


def test_the_fleet_lock_is_the_one_rdc_ops_takes(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("XDG_RUNTIME_DIR", str(tmp_path))
    with mod.Runtime().fleet_lock():
        assert "on-premise stack" in resource_lock.lock_path("fleet").read_text(encoding="utf-8")


def test_vm_uuid_asks_libvirt_and_reads_an_unknown_domain_as_none(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    runtime = mod.Runtime()
    answers = iter([(0, "0b1c\n\n"), (1, ""), (0, "\n")])
    asked: list[list[str]] = []

    def run(argv: list[str], **_unused) -> subprocess.CompletedProcess:
        asked.append(argv)
        rc, out = next(answers)
        return subprocess.CompletedProcess(argv, rc, out, "")

    monkeypatch.setattr(runtime, "run", run)
    assert [runtime.vm_uuid("rediacc11") for _ in range(3)] == ["0b1c", None, None]
    assert asked[0][-2:] == ["domuuid", "rediacc11"]


def _call(rt: FakeRuntime, *words: str) -> list[str]:
    return next(a for a, _ in rt.runs if all(word in a for word in words))


@pytest.mark.parametrize("machines", ["container", "vm"])
def test_enrolling_consents_to_the_stored_key_it_pushes(
    layout: mod.Layout, machines: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    """`config ssh set` on an enrolled config pushes the key into the store, which the CLI refuses with exit 2 without this flag."""
    monkeypatch.setenv("SSH_USER", "fleetuser")
    monkeypatch.setenv("SSH_KEY", "/keys/staging_rsa")
    rt = FakeRuntime()
    assert _up(layout, rt, "--machines", machines) == 0
    assert "--allow-stored-key" in _call(rt, "ssh", "set")
    key, user = _call(rt, "ssh", "set", "--key")[-1], _call(rt, "machine", "add")
    if machines == "vm":
        # The VMs authorize the fleet's own account and staging key; root is not one of their logins.
        assert key == "/keys/staging_rsa"
        assert user[user.index("--user") + 1] == "fleetuser"
        assert user[user.index("--ip") + 1] == "192.168.111.11"
    else:
        assert key == str(layout.ssh_key)


def test_each_user_is_seeded_once_for_all_its_tokens(layout: mod.Layout) -> None:
    """`/test/ensure-subscription` replaces the subscription, so a second seeding of a user kills the tokens of the first: the daemon then read its own token as not active."""
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    assert rt.seeded == [mod.EMAIL, mod.OTHER_EMAIL]
    # Without audit:write the daemon answers 503 to every write.
    assert rt.scopes["onprem-executor"] == ["proxy:exec", "audit:write"]


def test_the_executor_scopes_are_the_account_servers_own() -> None:
    """Parity: the daemon's token carries what the hosted issuer mints (`EXECUTOR_TOKEN_SCOPES`), read from its source. A scope added there reaches the stack, and this list then has to be looked at."""
    assert mod.Runtime().token_scopes(paths.repo_root()).executor == ["proxy:exec", "audit:write"]


def test_the_caller_carries_the_login_scopes_and_the_executor_does_not(layout: mod.Layout) -> None:
    """`repo create` and `repo fork` ask `/licenses/activate-repo` for a licence, which needs `license:activate`: a person's login holds it, an executor's token never does."""
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    caller = rt.scopes["onprem-caller"]
    for scope in (
        "license:activate",
        "license:read",
        "subscription:read",
        "backup:read",
        "config:enroll",
        "campaign:redeem",
        "audit:write",
        "proxy:exec",
    ):
        assert scope in caller, scope
    assert "license:activate" not in rt.scopes["onprem-executor"]
    # Another org's caller holds the same scopes, so a refusal is about its org.
    assert rt.scopes["onprem-other"] == caller
    env = _env_of(layout)
    held = pathlib.Path(env["ONPREM_CALLER_TOKEN_FILE"]).read_text(encoding="utf-8").strip()
    assert held == TOKEN_VALUE + "-onprem-caller"
    daemon = next(e for a, e in rt.groups if "serve" in a)
    assert daemon["REDIACC_TOKEN"] == TOKEN_VALUE + "-onprem-executor"


def test_a_scope_list_that_cannot_be_read_fails_by_name(tmp_path: pathlib.Path) -> None:
    with pytest.raises(mod.StackError, match="cannot be read"):
        mod.Runtime().token_scopes(tmp_path)
    source = tmp_path / mod.EXECUTOR_SCOPES_SOURCE
    source.parent.mkdir(parents=True)
    source.write_text(
        "export const LISTED: readonly S[] = [\n  'a:b', // not 'c:d'\n  'e:f-g',\n];",
        encoding="utf-8",
    )
    assert mod.scopes_of(tmp_path, mod.EXECUTOR_SCOPES_SOURCE, "LISTED") == ["a:b", "e:f-g"]
    with pytest.raises(mod.StackError, match="EXECUTOR_TOKEN_SCOPES"):
        mod.Runtime().token_scopes(tmp_path)


def test_the_account_server_pulls_no_production_feed(layout: mod.Layout) -> None:
    """The server's default advisory tick reads the hosted production feed at start; the image gets the switch by name."""
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    assert rt.groups[0][1]["ADVISORY_TICK_MS"] == "0"
    assert _down(layout, rt) == 0
    image = FakeRuntime()
    assert mod.main(["up"], runtime=image, root=layout.root) == 0
    assert "ADVISORY_TICK_MS" in _call(image, "run", mod.IMAGE)


def test_seeding_mints_every_token_on_one_subscription(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[str, str, dict | None]] = []

    class Api:
        def __init__(self, *_unused) -> None: ...

        def call(self, method: str, path: str, body: dict | None = None) -> tuple[int, str]:
            if path == mod.terminal_question.ROUTE:
                return 200, json.dumps({"orgId": "org-1", "on": False})
            calls.append((method, path, body))
            return 201, json.dumps({"token": "second"})

    monkeypatch.setattr(mod.start_account, "Api", Api)
    monkeypatch.setattr(mod.start_account, "seed_and_mint", lambda _api, _opts: ("first", "sub-1"))
    wanted = {"a": ["proxy:exec"], "b": ["config:enroll"]}
    assert mod.Runtime().seed(4910, "x@example.com", wanted) == ["first", "second"]
    minted = {"subscriptionId": "sub-1", "name": "b", "scopes": ["config:enroll"]}
    assert calls == [("POST", "/api-tokens", minted)]


def test_a_refused_second_token_fails_the_seeding(monkeypatch: pytest.MonkeyPatch) -> None:
    class Api:
        def __init__(self, *_unused) -> None: ...

        def call(self, _method: str, path: str, _body: dict | None = None) -> tuple[int, str]:
            if path == mod.terminal_question.ROUTE:
                return 200, json.dumps({"orgId": "org-1", "on": False})
            return 403, "no"

    monkeypatch.setattr(mod.start_account, "Api", Api)
    monkeypatch.setattr(mod.start_account, "seed_and_mint", lambda _api, _opts: ("first", "sub-1"))
    with pytest.raises(mod.StackError, match="403"):
        mod.Runtime().seed(4910, "x@example.com", {"a": ["proxy:exec"], "b": ["config:enroll"]})


def test_a_failed_cli_step_shows_what_the_cli_said_on_stdout(
    layout: mod.Layout, capsys: pytest.CaptureFixture[str]
) -> None:
    """The CLI prints its error envelope on stdout when stdout is not a terminal; stderr alone named no cause."""
    assert _up(layout, FakeRuntime(fail="vault enable")) == 1
    said = capsys.readouterr()
    assert "refused: why" in said.out + said.err


def test_a_daemon_that_exits_fails_at_once_with_its_log(
    layout: mod.Layout, capsys: pytest.CaptureFixture[str]
) -> None:
    class Dead(FakeRuntime):
        def spawn_group(self, argv, env, *rest) -> int:
            if "serve" in argv:
                self.exit_status = 2
                rest[1].write_text("the daemon could not learn its organization", encoding="utf-8")
            return super().spawn_group(argv, env)

        def http_get(self, url: str, *rest) -> tuple[int, str]:
            return (0, "") if url.endswith("/v1/server-info") else super().http_get(url, *rest)

        def sleep(self, seconds: float) -> None:
            if self.exit_status is not None:
                raise AssertionError("waited for a daemon that had already exited")
            super().sleep(seconds)

    assert _up(layout, Dead()) == 1
    said = capsys.readouterr()
    assert "exited 2" in said.out + said.err
    assert "could not learn its organization" in said.out + said.err


def test_exited_reports_a_started_leader_and_none_for_a_stranger() -> None:
    """Review d9974c2f.4: the real Runtime.exited, not the fake's."""
    runtime = mod.Runtime()
    pgid = runtime.spawn_group(
        [sys.executable, "-c", "import sys; sys.exit(3)"],
        dict(os.environ),
        pathlib.Path.cwd(),
        pathlib.Path(os.devnull),
    )
    for _ in range(50):
        status = runtime.exited(pgid)
        if status is not None:
            break
        time.sleep(0.1)
    assert status == 3
    assert runtime.exited(2**22 + 777) is None


def test_http_get_https_honours_insecure_tls(monkeypatch: pytest.MonkeyPatch) -> None:
    """Review d9974c2f.4: the https branch builds a verifying context unless insecure_tls is set."""
    seen: list[ssl.SSLContext] = []

    class _Conn:
        def __init__(
            self, _host: str, _port: int, *, context: ssl.SSLContext, **_kw: object
        ) -> None:
            seen.append(context)

        def request(self, *_a: object, **_k: object) -> None:
            return

        def getresponse(self) -> object:
            return types.SimpleNamespace(status=200, read=lambda: b"daemon")

        def close(self) -> None:
            return

    monkeypatch.setattr(mod.http.client, "HTTPSConnection", _Conn)
    assert mod.Runtime().http_get("https://127.0.0.1:1/x", insecure_tls=True) == (200, "daemon")
    assert mod.Runtime().http_get("https://127.0.0.1:1/x") == (200, "daemon")
    assert seen[0].verify_mode == ssl.CERT_NONE
    assert seen[0].check_hostname is False
    assert seen[1].verify_mode == ssl.CERT_REQUIRED


def _image_run_argv(layout: mod.Layout) -> list[str]:
    rt = FakeRuntime()
    assert mod.main(["up"], runtime=rt, root=layout.root) == 0
    return next(a for a, _ in rt.runs if a[:2] == ["docker", "run"] and mod.IMAGE in a)


def test_image_run_publishes_the_loopback_port_and_reaches_the_blob_store_by_name(
    tmp_path: pathlib.Path,
) -> None:
    """5f43b688.2: a regression to the host-network argv must fail. The blob store's port is published on the host's loopback only, so the container reaches the store itself."""
    argv = _image_run_argv(mod.Layout(tmp_path))
    port = mod.Options().account_port
    assert argv[argv.index("-p") + 1] == "127.0.0.1:%d:%d" % (port, port)
    assert "--network" not in argv
    assert argv[argv.index("--link") + 1] == mod.RUSTFS_CONTAINER
    assert "CONFIG_R2_ENDPOINT=http://%s:9000" % mod.RUSTFS_CONTAINER in argv


def test_the_image_server_finds_a_database_file_of_this_user(layout: mod.Layout) -> None:
    """The server in the image is root. SQLite keeps the owner of a file it finds, and a scenario moves dates in that file."""
    seen: list[tuple[int, int, int]] = []

    class Watching(FakeRuntime):
        def run(self, argv, *args, **kwargs):
            if argv[:2] == ["docker", "run"] and mod.IMAGE in argv:
                now = layout.sqlite.stat()
                seen.append((now.st_size, now.st_uid, now.st_mode & 0o777))
            return super().run(argv, *args, **kwargs)

    layout.dir.mkdir(parents=True, exist_ok=True)
    layout.sqlite.write_text("of an earlier run", encoding="utf-8")
    assert mod.main(["up"], runtime=Watching(), root=layout.root) == 0
    assert seen == [(0, os.getuid(), 0o600)]


def test_the_image_stack_names_its_portal_and_a_source_stack_has_none(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert mod.main(["up"], runtime=rt, root=layout.root) == 0
    argv = _call(rt, "run", mod.IMAGE)
    assert "127.0.0.1:9201:80" in argv
    assert "ACCOUNT_BACKEND=127.0.0.1:%d" % mod.DEFAULT_ACCOUNT_PORT in argv
    assert "ONPREM_PORTAL_URL=http://localhost:9201/account/\n" in layout.env_file.read_text()
    assert _down(layout, rt) == 0
    assert _up(layout, FakeRuntime()) == 0
    assert "ONPREM_PORTAL_URL" not in layout.env_file.read_text()


class _NoOpRuntime(mod.Runtime):
    def __init__(self) -> None:
        self.runs: list[list[str]] = []

    def run(
        self,
        argv: list[str],
        env: dict[str, str] | None = None,
        cwd: pathlib.Path | None = None,
        timeout: float = 600,
    ) -> subprocess.CompletedProcess:
        del env, cwd, timeout
        self.runs.append(list(argv))
        return subprocess.CompletedProcess(argv, 0, "", "")


def _seeded() -> mod.Seeded:
    return mod.Seeded("e", "n", "o", "ms-1", "secret")


def _machine() -> dict[str, str]:
    return {
        "ONPREM_MACHINE_IP": "127.0.0.1",
        "ONPREM_MACHINE_PORT": "2222",
        "ONPREM_MACHINE_USER": "root",
        "ONPREM_MACHINE_KEY": "/k/id",
    }


def test_enroll_sets_the_ssh_key_after_a_fresh_config_init(tmp_path: pathlib.Path) -> None:
    """5f43b688.2: the dropped-key regression and the stale config home are both visible in the argv and the tree."""
    layout = mod.Layout(tmp_path)
    layout.daemon_home.mkdir(parents=True)
    (layout.daemon_home / "stale.json").write_text("{}", encoding="utf-8")
    rt = _NoOpRuntime()
    machine = {
        "ONPREM_MACHINE_IP": "127.0.0.1",
        "ONPREM_MACHINE_PORT": "2222",
        "ONPREM_MACHINE_USER": "root",
        "ONPREM_MACHINE_KEY": "/k/id",
    }
    mod.Stack(layout, rt).enroll("http://127.0.0.1:1", _seeded(), machine)
    assert not (layout.daemon_home / "stale.json").exists()
    ssh = [a for a in rt.runs if "ssh" in a and "set" in a]
    assert len(ssh) == 1
    assert ssh[0][ssh[0].index("--key") + 1] == "/k/id"
    # d2b53f71.3: the key is set after `config init`, not before it.
    init = [i for i, a in enumerate(rt.runs) if "config" in a and "init" in a]
    assert len(init) == 1, rt.runs
    assert init[0] < rt.runs.index(ssh[0]), rt.runs


def test_enroll_refuses_a_config_home_it_cannot_clear(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """5f43b688.3: a failed removal is named, not swallowed, so a stale config cannot reach `config init`."""
    layout = mod.Layout(tmp_path)
    layout.daemon_home.mkdir(parents=True)

    def denied(_path: object) -> None:
        raise PermissionError("denied")

    monkeypatch.setattr(mod.shutil, "rmtree", denied)
    rt = _NoOpRuntime()
    with pytest.raises(mod.StackError, match="cannot clear the old config home"):
        mod.Stack(layout, rt).enroll("http://127.0.0.1:1", _seeded(), {})
    assert rt.runs == []


def test_a_missing_config_home_is_fine(tmp_path: pathlib.Path) -> None:
    rt = _NoOpRuntime()
    mod.Stack(mod.Layout(tmp_path), rt).enroll("http://127.0.0.1:1", _seeded(), _machine())
    assert rt.runs


# ── the licence chain ───────────────────────────────────────────────────────


def _files_holding(layout: mod.Layout, secret: str) -> list[str]:
    return [
        str(p.relative_to(layout.dir))
        for p in layout.dir.rglob("*")
        if p.is_file() and secret in p.read_text(encoding="utf-8", errors="replace")
    ]


@pytest.mark.parametrize("image", [False, True])
def test_the_stack_signs_with_its_own_key_under_a_certificate_of_the_bench(
    layout: mod.Layout, image: bool
) -> None:
    rt = FakeRuntime()
    assert (mod.main(["up"], runtime=rt, root=layout.root) if image else _up(layout, rt)) == 0
    assert rt.asked == [
        (
            onprem_license.ISSUE_PATH,
            {"subscriptionId": SUBSCRIPTION, "delegatedPublicKey": STACK_KEY, "validDays": 1},
            DELEGATION_BEARER,
        )
    ]
    if image:
        argv, server = next(
            (a, e) for a, e in rt.runs if a[:2] == ["docker", "run"] and mod.IMAGE in a
        )
        assert "DELEGATION_CERT_PATH=/data/licence/delegation-cert.json" in argv
        assert "UPSTREAM_PUBLIC_KEY" in argv
        assert SIGNING_HALF not in " ".join(argv)
    else:
        server = next(e for a, e in rt.groups if "tsx" in a)
        assert server["DELEGATION_CERT_PATH"] == str(layout.licence_dir / "delegation-cert.json")
    assert server is not None
    assert server["ACCOUNT_ED25519_PRIVATE_KEY"] == SIGNING_HALF
    assert server["ACCOUNT_ED25519_PUBLIC_KEY"] == STACK_KEY
    assert server["UPSTREAM_PUBLIC_KEY"] == ROOT_KEY
    env = _env_of(layout)
    assert env["ONPREM_LICENCE_SUBSCRIPTION_ID"] == SUBSCRIPTION
    assert env["ONPREM_LICENCE_CERT_ID"] == "cert-1"
    assert env["ONPREM_LICENCE_ROOT"] == "production"
    # The private half and both bearers are in no file, and the bench's bearer is in no child's environment or argv.
    for secret in (SIGNING_HALF, DELEGATION_BEARER, "a-renew-bearer"):
        assert _files_holding(layout, secret) == []
    for argv, child in [*rt.runs, *rt.groups]:
        assert DELEGATION_BEARER not in " ".join(argv)
        assert DELEGATION_BEARER not in (child or {}).values()


class _RealCrypto(FakeRuntime):
    """A host without the secret store and without the bench, whose keys and signatures are real."""

    def __init__(self) -> None:
        super().__init__()
        self.credentials_error = "the store cannot be read here"
        self.made: list[dict[str, str]] = []

    def keys(self) -> dict[str, str]:
        self.made.append(start_account.generate_keys())
        return self.made[-1]

    def production_key(self, _root: pathlib.Path) -> str:
        raise AssertionError("the production key has no part in a throwaway chain")

    def signature_holds(self, public_key: str, payload: str, signature: str) -> bool:
        return onprem_license.signature_holds(public_key, payload, signature)

    def spawn_group(self, argv, env, *rest) -> int:
        if "tsx" in argv:
            self.inbox_dir = pathlib.Path(env["DELEGATION_CERT_PATH"]).parent / "cert-inbox"
        return super().spawn_group(argv, env, *rest)


def test_a_throwaway_chain_needs_neither_the_store_nor_the_bench(
    layout: mod.Layout, capsys: pytest.CaptureFixture[str]
) -> None:
    rt = _RealCrypto()
    assert _up(layout, rt, "--certificate", "throwaway") == 0
    assert rt.asked == []
    root, own = rt.made
    server = next(e for a, e in rt.groups if "tsx" in a)
    assert server["UPSTREAM_PUBLIC_KEY"] == root["edPub"]
    assert server["ACCOUNT_ED25519_PUBLIC_KEY"] == own["edPub"]
    env = _env_of(layout)
    assert env["ONPREM_LICENCE_ROOT"] == "throwaway"
    assert env["ONPREM_LICENCE_MACHINES"] == "7"
    assert env["ONPREM_LICENCE_NEW_MACHINES"] == "4"
    # The root's private half is in no file, on no command line and in no child's environment.
    assert _files_holding(layout, root["edPriv"]) == []
    for argv, child in [*rt.runs, *rt.groups]:
        assert root["edPriv"] not in " ".join(argv)
        assert root["edPriv"] not in (child or {}).values()
    out = capsys.readouterr()
    assert "no release renet accepts" in out.out + out.err


def test_control_the_bench_stays_the_default(layout: mod.Layout) -> None:
    """Without the option an unreadable store still refuses the stack: no silent change to a chain renet refuses."""
    rt = _RealCrypto()
    assert _up(layout, rt) == 1
    assert rt.groups == []


def test_the_certificate_is_applied_after_the_seeding_and_before_the_daemon(
    layout: mod.Layout,
) -> None:
    """Adoption moves the ROOT org's subscription to the certificate's id; `/test/ensure-subscription` would replace it again, and the daemon reads its organization at start."""
    seen: list[str] = []

    class Ordered(FakeRuntime):
        def seed(self, *args) -> list[str]:
            seen.append("seed")
            return super().seed(*args)

        def bench_post(self, *args) -> onprem_license.Answer:
            seen.append("certificate")
            return super().bench_post(*args)

        def spawn_group(self, argv, env, *rest) -> int:
            seen.append("daemon" if "serve" in argv else "account")
            return super().spawn_group(argv, env, *rest)

    assert _up(layout, Ordered()) == 0
    assert seen == ["account", "seed", "seed", "certificate", "daemon"]


@pytest.mark.parametrize(
    ("answer", "said"),
    [
        (onprem_license.Answer(0, {}, "TimeoutError"), "bench did not answer"),
        (onprem_license.Answer(403, {"error": "Token subscription mismatch"}), "HTTP 403"),
        (
            onprem_license.Answer(
                409, {"code": "DELEGATION_CERT_ALREADY_ACTIVE", "existingCertId": "old-1"}
            ),
            "revoke",
        ),
    ],
)
def test_a_bench_that_does_not_issue_fails_the_run_and_leaves_no_key(
    layout: mod.Layout,
    capsys: pytest.CaptureFixture[str],
    answer: onprem_license.Answer,
    said: str,
) -> None:
    rt = FakeRuntime()
    rt.bench_answer = answer
    assert _up(layout, rt) == 1
    out = capsys.readouterr()
    assert said in out.out + out.err
    assert not any("serve" in argv for argv, _ in rt.groups)
    assert len(rt.killed) == len(rt.groups)
    assert _key_files(layout) == []


@pytest.mark.parametrize(
    ("fields", "said"),
    [
        ({"subscriptionId": "another"}, "names subscription another"),
        ({"validUntil": "2026-01-01T00:00:00+00:00"}, "expired at"),
        ({"delegatedPublicKey": ROOT_KEY}, "delegates to key"),
    ],
)
def test_a_certificate_renet_would_refuse_never_reaches_the_server(
    layout: mod.Layout,
    capsys: pytest.CaptureFixture[str],
    fields: dict[str, object],
    said: str,
) -> None:
    rt = FakeRuntime()
    rt.cert_fields = fields
    assert _up(layout, rt) == 1
    out = capsys.readouterr()
    assert said in out.out + out.err
    assert "cert-1" in out.out + out.err


def test_missing_credentials_start_nothing(
    layout: mod.Layout, capsys: pytest.CaptureFixture[str]
) -> None:
    rt = FakeRuntime()
    rt.credentials_error = "the secret store holds no ONPREM_DELEGATION_TOKEN"
    assert _up(layout, rt) == 1
    out = capsys.readouterr()
    assert "ONPREM_DELEGATION_TOKEN" in out.out + out.err
    assert rt.groups == []
    assert rt.runs == []
    assert not rt.rustfs_started


@pytest.mark.parametrize(("inbox", "said"), [("rejected", "refused"), ("", "did not answer")])
def test_a_server_that_does_not_apply_the_certificate_fails_the_run(
    layout: mod.Layout, capsys: pytest.CaptureFixture[str], inbox: str, said: str
) -> None:
    rt = FakeRuntime()
    rt.inbox = inbox
    assert _up(layout, rt) == 1
    out = capsys.readouterr()
    assert said in out.out + out.err
    assert _key_files(layout) == []


def test_a_refusal_the_image_wrote_as_root_is_read_inside_the_container(
    layout: mod.Layout, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    class Rooted(FakeRuntime):
        def run(self, argv, env=None, cwd=None, timeout=600) -> subprocess.CompletedProcess:
            done = super().run(argv, env, cwd, timeout)
            if argv[:2] == ["docker", "exec"]:
                assert argv[-1] == "/data/licence/cert-inbox/rejected.json"
                done.stdout = json.dumps({"reason": "wrong-key", "detail": "the detail"})
            return done

    real = pathlib.Path.read_text

    def read_text(self: pathlib.Path, *args: str, **kwargs: str) -> str:
        if self.name == "rejected.json":
            raise PermissionError
        return real(self, *args, **kwargs)

    monkeypatch.setattr(pathlib.Path, "read_text", read_text)
    rt = Rooted()
    rt.inbox = "rejected"
    assert mod.main(["up"], runtime=rt, root=layout.root) == 1
    out = capsys.readouterr()
    assert "wrong-key: the detail" in out.out + out.err


def test_an_answer_an_earlier_run_left_is_not_this_runs(layout: mod.Layout) -> None:
    stale = layout.licence_dir / "cert-inbox" / "applied.json"
    stale.parent.mkdir(parents=True)
    stale.write_text("{}", encoding="utf-8")
    rt = FakeRuntime()
    rt.inbox = ""
    assert _up(layout, rt) == 1


def _key_files(layout: mod.Layout) -> list[str]:
    """Every file of the run that holds a token, a key or the certificate."""
    names = [*layout.dir.glob("*.token"), *layout.dir.glob("machine_key*"), layout.licence_dir]
    return [str(p) for p in names if p.exists()]


def test_down_leaves_no_key_file(layout: mod.Layout) -> None:
    rt = FakeRuntime()
    assert mod.main(["up"], runtime=rt, root=layout.root) == 0
    assert len(_key_files(layout)) > 5
    assert _down(layout, rt) == 0
    assert _key_files(layout) == []
    # The container whose environment held the private half is gone with it.
    assert ["docker", "rm", "-f", "-v", mod.ACCOUNT_CONTAINER] in [a for a, _ in rt.runs]


def test_a_key_file_that_will_not_go_fails_down_and_the_next_one_retries(
    layout: mod.Layout, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    rt = FakeRuntime()
    assert _up(layout, rt) == 0
    with monkeypatch.context() as patched:

        def denied(*_unused: object, **_kw: object) -> None:
            raise PermissionError("denied")

        patched.setattr(mod.shutil, "rmtree", denied)
        assert _down(layout, rt) == 1
    said = capsys.readouterr()
    assert str(layout.licence_dir) in said.out + said.err
    assert _down(layout, rt) == 0
    assert _key_files(layout) == []


def test_the_node_entry_says_aloud_that_it_has_no_licence_chain(
    layout: mod.Layout, capsys: pytest.CaptureFixture[str]
) -> None:
    """The hosted route set has no certificate loader, so no licence it signs can chain; it is a comparison target only."""
    rt = FakeRuntime()
    assert _up(layout, rt, "--entry", "node") == 0
    assert rt.asked == []
    assert _env_of(layout)["ONPREM_LICENCE_CERT_ID"] == "none"
    out = capsys.readouterr()
    assert "no licence" in out.out + out.err


def test_the_signing_key_is_never_the_ambient_one(monkeypatch: pytest.MonkeyPatch) -> None:
    """A run started under a profile that binds the account pair must not sign with it."""
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", "ambient-private")
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", "ambient-public")
    keys = mod.Runtime().keys()
    assert keys["edPriv"] != "ambient-private"
    assert keys["edPub"] != "ambient-public"
