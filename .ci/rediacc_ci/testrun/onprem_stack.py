"""The on-premise stack: RustFS, an account server, a seeded config store, `rdc serve --mode daemon` enrolled against it, and the machines (PLAN-rmcp-executor-hardening.md, Design 15, box EHOP1).

    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_stack up   [--machines container|vm] [--from-source] [--entry on-premise|node] [--certificate bench|throwaway] [--vm N] [--account-port N] [--daemon-port N] [--ssh-port N] [--rustfs-port N]
    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_stack down
    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_stack status

`up` starts, in order, and records each piece in `.onprem/stack.json` the moment it exists:

  1. RustFS, the config blob store, in its own container (`rediacc-onprem-rustfs`) on host port 9100 when free, else a free port (`--rustfs-port N` fixes it, and a busy fixed port is refused naming its holder; `ONPREM_RUSTFS_PORT` carries the choice). A RustFS that already answers on the chosen port is refused: `down` stops what `up` started, and a store this run did not start is not its to stop.
  2. The account server on the ON-PREMISE entry, as the `rediacc-server-onprem:dev` image (default; `rediacc_ci.ops.build_server onprem` builds it) or from source with `--from-source` (`tsx src/entry/on-premise.ts`, for fast iteration), with `TEST_MODE` on. The on-premise route factory mounts the `/test/*` seams under TEST_MODE (`private/account/src/routes/test-mount.ts`), so step 3 seeds the on-premise entry itself; `--entry node --from-source` runs the full-route entry (`src/entry/node.ts`) instead, for comparing the two. Seeding against a server that 404s a seam (an image built before the seams were mounted) is refused naming the seam.
  3. Seeding through the TEST_MODE seams `start_account` already drives (`/test/ensure-login`, `/test/ensure-subscription`, a minted API token) plus `/test/seed-config-store`, which makes a store with one org-level config (an agent grant is cut with the policy key of the org-level config, so a store without one refuses every grant) and returns the machine secret that enrolls a headless host (D46). Four tokens come out: the daemon's own, with the scopes the hosted issuer mints (`EXECUTOR_TOKEN_SCOPES`, read from the account server's source); the CALLER's, which stands for a person and carries the login base scopes, so it can ask for a licence, plus `proxy:exec` to speak to the daemon; an enrolment token; and the caller's token of a second org, which the `daemon` suite presents to the daemon to prove the org pin refuses it. The machine secret is written beside them (a suite that needs a second device enrols it with the same secret) and the env file names its id, its file and the state file.
     The licence chain comes next (`testrun/onprem_license.py`). The stack signs with an Ed25519 pair it made at step 2, asks the bench for a one-day delegation certificate for it, judges the answer by renet's rules, and drops it into the running server's inbox. It waits until here because applying it moves the first org's subscription to the certificate's id, which another seeding would undo. An unmodified release renet then accepts the licences of the stack's own org and refuses those of the second one. The private half exists in the environment of the account server only, never in a file. A bench that does not answer or refuses fails the run by name. `--certificate throwaway` signs the certificate with a root pair made for this stack instead and asks nobody, which is what the CI lane does: the bench binds its token to one address, admits only known addresses and holds one active certificate per subscription, so a hosted runner cannot ask it. No renet accepts a licence of such a stack, so it is refused with `--machines vm`, and `ONPREM_LICENCE_ROOT` in the env file says which of the two signed. `--entry node` has no certificate loader, so that stack says it signs no licence renet accepts and names `ONPREM_LICENCE_CERT_ID=none`.
  4. The machines: `--machines container` runs one sshd container (alpine, a throwaway key pair, published on 127.0.0.1 only), `--machines vm` uses the bridge and the first worker of the ops fleet, reached with the fleet's own login and staging key. A fleet that already runs is used as it is; only when one of the two is absent does `./rdc.sh --config dev ops up --basic` (`rediacc_ci.core.ops_fleet`) start it, and only the VMs that were absent are recorded.
  5. The daemon's config: a named local config enrolled with `rdc vault enable --machine-secret <id>` (the secret travels in `REDIACC_MACHINE_SECRET`, never argv), then the stack's machine and its SSH key added to it. The key travels into the store, so that call names `--allow-stored-key`: without it the CLI refuses the push with exit 2.
  6. `rdc serve --mode daemon` on 127.0.0.1 (Design 9) with the executor token, answering `/v1/server-info` as `daemon`.

`.onprem/stack.env` names every URL, port, file and config name a suite needs, one `KEY=value` per line. It carries no secret: tokens are files under `.onprem/` (mode 0600) and the env file names the paths. `down` and a failed `up` delete every one of them: the tokens, the machine's key pair and the certificate.

EVERY START IS UNDONE ON FAILURE. A step that raises tears down everything recorded so far (process groups by `killpg`, containers by `docker rm -f`, RustFS by `docker compose stop`) and the failure exits 1; `down` does the same from the state file, so a run killed halfway is still cleaned by the next `down`. A VM is stopped only when this stack started it: it was absent when `up` read the fleet, and its libvirt domain uuid is still the one recorded then. The whole-fleet `ops down` is never run (2026-12-22: it destroyed six VMs another run was working on). `up` over a state file that still records resources refuses and names `down`, and a port that already answers is refused before anything starts, as `start_account` refuses it.
"""

from __future__ import annotations

import contextlib
import dataclasses
import http.client
import json
import os
import pathlib
import re
import secrets
import shutil
import signal
import socket
import ssl
import subprocess
import sys
import time
import urllib.parse
from datetime import UTC, datetime
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import account, account_lifecycle, resource_lock, terminal_question
from rediacc_ci.core.ops_fleet import ops_argv, rdc_ops
from rediacc_ci.drills import vm_ssh, wire
from rediacc_ci.testrun import onprem_license, start_account

if TYPE_CHECKING:
    from contextlib import AbstractContextManager

SELF = "rediacc_ci.testrun.onprem_stack"
STATE_DIR = ".onprem"
ENV_NAME = "stack.env"
STATE_NAME = "stack.json"
DEFAULT_ACCOUNT_PORT = 4910
DEFAULT_DAEMON_PORT = 8480
DEFAULT_SSH_PORT = 2230
RUSTFS_PORT = account_lifecycle.RUSTFS_PORT
RUSTFS_CONTAINER = "rediacc-onprem-rustfs"
RUSTFS_IMAGE = "rustfs/rustfs:latest"
RUSTFS_BUCKET = "rediacc-configs"
RUSTFS_KEY = "configadmin"
IMAGE = "rediacc-server-onprem:dev"
MACHINE_IMAGE = "alpine:3.20"
ACCOUNT_CONTAINER = "rediacc-onprem-account"
MACHINE_CONTAINER = "rediacc-onprem-machine"
CONFIG_NAME = "onprem-stack"
MACHINE_NAME = "onprem-1"
# Not 11 when it runs: that worker carries a machine of the bench. A host with no fleet starts 11, the one worker of `ops up --basic`. `--vm` or ONPREM_VM names one.
DEFAULT_VM = 12
BASIC_WORKER = 11
WORKER_IP = "192.168.111.%d"
VM_RUNNING = "running"
VM_ABSENT = "not found"
LOG_TAIL = 600
EMAIL = "onprem-stack@rediacc.io"
OTHER_EMAIL = "onprem-other-org@rediacc.io"
# Where the account server keeps the scopes of an executor's token and of a person's login; the stack reads them there instead of keeping a copy.
EXECUTOR_SCOPES_SOURCE = "private/account/src/services/executor-issuer.service.ts"
LOGIN_SCOPES_SOURCE = "packages/shared/src/subscription/login-scopes.ts"
# What a caller needs beyond its login to be served by an executor.
PROXY_SCOPE = "proxy:exec"
QUOTED = re.compile(r"'([^']+)'")
LINE_COMMENT = re.compile(r"//[^\n]*")
# The certificate folder under the state directory, and the same folder inside the image's container.
LICENCE_DIR = "licence"
CONTAINER_LICENCE_DIR = "/data/" + LICENCE_DIR
INBOX_TRIES = 30
ENTRIES = ("on-premise", "node")
MACHINE_KINDS = ("container", "vm")
CERTIFICATES = ("bench", "throwaway")
HEALTH_TRIES = 60
HEALTH_INTERVAL = 2.0
TERM_WAIT_S = 10.0
USAGE = (
    "usage: PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_stack up [--machines container|vm] [--from-source] "
    "[--entry on-premise|node] [--certificate bench|throwaway] [--vm N] [--account-port N] [--daemon-port N] [--ssh-port N] [--rustfs-port N] | down | status"
)


class StackError(Exception):
    """The stack cannot be brought up or down; the message names why."""


@dataclasses.dataclass(frozen=True)
class TokenScopes:
    executor: list[str]
    caller: list[str]


@dataclasses.dataclass(frozen=True)
class Chain:
    """What the licence chain needs before anything starts: the subscription the certificate names, the public key it is signed under, and who signs it. Exactly one of `bearer` (the bench's token) and `root_private` (the private half of a throwaway root) is set."""

    subscription_id: str
    root_key: str
    bearer: str = dataclasses.field(default="", repr=False)
    root_private: str = dataclasses.field(default="", repr=False)

    @property
    def root(self) -> str:
        return "throwaway" if self.root_private else "production"


def scopes_of(root: pathlib.Path, source: str, name: str) -> list[str]:
    """The scope literals of the exported constant `name` of a TypeScript source; an unreadable file or an empty list is refused, never read as "no scopes"."""
    try:
        text = (root / source).read_text(encoding="utf-8")
    except OSError as exc:
        raise StackError("%s cannot be read: %s" % (source, exc.strerror or exc)) from None
    found = re.search(r"export const %s\b[^=]*=(.*?);" % name, text, re.DOTALL)
    scopes = QUOTED.findall(LINE_COMMENT.sub("", found.group(1))) if found else []
    if not scopes:
        raise StackError("%s names no scopes in %s" % (source, name))
    return scopes


@dataclasses.dataclass
class Options:
    machines: str = "container"
    from_source: bool = False
    entry: str = "on-premise"
    certificate: str = "bench"
    account_port: int = DEFAULT_ACCOUNT_PORT
    daemon_port: int = DEFAULT_DAEMON_PORT
    ssh_port: int = DEFAULT_SSH_PORT
    vm: int = 0  # 0: DEFAULT_VM when it runs, else BASIC_WORKER when that is absent
    rustfs_port: int = (
        0  # 0: RUSTFS_PORT when free, else a free port; a given port is used as is or refused
    )


@dataclasses.dataclass(frozen=True)
class Layout:
    """Where the stack keeps its files, under `<root>/.onprem`."""

    root: pathlib.Path

    @property
    def dir(self) -> pathlib.Path:
        return self.root / STATE_DIR

    @property
    def env_file(self) -> pathlib.Path:
        return self.dir / ENV_NAME

    @property
    def state_file(self) -> pathlib.Path:
        return self.dir / STATE_NAME

    @property
    def sqlite(self) -> pathlib.Path:
        return self.dir / "account.db"

    @property
    def daemon_home(self) -> pathlib.Path:
        return self.dir / "daemon-home"

    @property
    def cli_home(self) -> pathlib.Path:
        """The home directory of every CLI call: `machine add` writes an SSH alias under it, never under the operator's."""
        return self.dir / "cli-home"

    @property
    def ssh_key(self) -> pathlib.Path:
        return self.dir / "machine_key"

    @property
    def licence_dir(self) -> pathlib.Path:
        """The delegation certificate and the account server's inbox for it."""
        return self.dir / LICENCE_DIR

    def token_file(self, name: str) -> pathlib.Path:
        return self.dir / ("%s.token" % name)


class Runtime:
    """Every side effect of the stack, in one place so a test replaces it whole."""

    def __init__(self) -> None:
        # The groups this process started, kept so a leader that exits is reaped rather than left a zombie that still answers `killpg(.., 0)`.
        self._children: dict[int, subprocess.Popen] = {}

    def port_answers(self, port: int) -> bool:
        """True when something accepts a TCP connection on 127.0.0.1:port."""
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=1):
                return True
        except OSError:
            return False

    def spawn_group(
        self, argv: list[str], env: dict[str, str], cwd: pathlib.Path, log_file: pathlib.Path
    ) -> int:
        """Start `argv` as the leader of its own session and return its pid, which is its process group id."""
        with open(log_file, "wb") as sink:
            proc = subprocess.Popen(
                argv,
                cwd=cwd,
                env=env,
                stdin=subprocess.DEVNULL,
                stdout=sink,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        self._children[proc.pid] = proc
        return proc.pid

    def signal_group(self, pgid: int, sig: int) -> None:
        """Send `sig` to a process group; a group that is gone raises ProcessLookupError."""
        os.killpg(pgid, sig)

    def group_start(self, pgid: int) -> str | None:
        """The start time (clock ticks since boot, /proc field 22) of the process whose pid is `pgid`, or None when it is gone or unreadable. A group started with its own session has its leader's pid as id, so a recycled id shows up as a different start time."""
        try:
            stat = pathlib.Path("/proc/%d/stat" % pgid).read_text(encoding="utf-8")
        except (OSError, ValueError):
            return None
        # The comm field may hold spaces and parentheses; everything after the last `)` is space-separated, with starttime as its 20th field.
        fields = stat.rpartition(")")[2].split()
        return fields[19] if len(fields) > 19 else None

    def kill_group(self, pgid: int) -> None:
        """SIGTERM the group, wait, then SIGKILL what is left; a group that is already gone is done."""
        try:
            os.killpg(pgid, signal.SIGTERM)
        except ProcessLookupError:
            return
        child = self._children.get(pgid)
        deadline = time.monotonic() + TERM_WAIT_S
        while time.monotonic() < deadline:
            if child is not None:
                child.poll()
            try:
                os.killpg(pgid, 0)
            except ProcessLookupError:
                return
            time.sleep(0.2)
        with contextlib.suppress(ProcessLookupError):
            os.killpg(pgid, signal.SIGKILL)
        if child is not None:
            child.wait(timeout=TERM_WAIT_S)

    def run(
        self,
        argv: list[str],
        env: dict[str, str] | None = None,
        cwd: pathlib.Path | None = None,
        timeout: float = 600,
    ) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            argv,
            env=env,
            cwd=cwd,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            check=False,
            timeout=timeout,
        )

    def http_post(
        self, url: str, body: dict, headers: dict[str, str] | None = None, timeout: float = 60
    ) -> tuple[int, str]:
        """(status, body) of a JSON POST to a loopback URL; a refused connection is (0, ""). The body travels in the request, never on argv."""
        parts = urllib.parse.urlsplit(url)
        connection = http.client.HTTPConnection(
            parts.hostname or "127.0.0.1", parts.port or 80, timeout=timeout
        )
        try:
            connection.request(
                "POST",
                parts.path or "/",
                body=json.dumps(body),
                headers={"content-type": "application/json", **(headers or {})},
            )
            response = connection.getresponse()
            return response.status, response.read().decode("utf-8", errors="replace")
        except (OSError, http.client.HTTPException):
            return 0, ""
        finally:
            connection.close()

    def http_get(
        self, url: str, headers: dict[str, str] | None = None, insecure_tls: bool = False
    ) -> tuple[int, str]:
        """(status, body) of a GET to a loopback URL; a refused connection is (0, ""). `insecure_tls` skips certificate checks for the throwaway pair of a TLS probe."""
        parts = urllib.parse.urlsplit(url)
        host = parts.hostname or "127.0.0.1"
        try:
            if parts.scheme == "https":
                context = ssl.create_default_context()
                if insecure_tls:
                    context.check_hostname = False
                    context.verify_mode = ssl.CERT_NONE
                connection: http.client.HTTPConnection = http.client.HTTPSConnection(
                    host, parts.port or 443, timeout=5, context=context
                )
            else:
                connection = http.client.HTTPConnection(host, parts.port or 80, timeout=5)
            try:
                connection.request("GET", parts.path or "/", headers=headers or {})
                response = connection.getresponse()
                return response.status, response.read().decode("utf-8", errors="replace")
            finally:
                connection.close()
        except (OSError, http.client.HTTPException):
            return 0, ""

    def exited(self, pgid: int) -> int | None:
        """The exit status of a group leader this process started, or None while it still runs (or is not this process's child)."""
        child = self._children.get(pgid)
        return None if child is None else child.poll()

    def fleet_lock(self) -> AbstractContextManager[object]:
        """The `fleet` lock `./rdc.sh ops up|down` takes, held across the read of the fleet and the act on it."""
        return resource_lock.held("fleet", purpose="on-premise stack")

    def vm_uuid(self, name: str) -> str | None:
        """The libvirt uuid of a domain, new each time a VM is created, or None when it cannot be read (no such domain, or no libvirt)."""
        try:
            done = self.run(["sudo", "-n", "virsh", "domuuid", name], timeout=30)
        except (OSError, subprocess.TimeoutExpired):
            return None
        return done.stdout.strip() or None if done.returncode == 0 else None

    def sleep(self, seconds: float) -> None:
        time.sleep(seconds)

    def seed(
        self,
        port: int,
        email: str,
        wanted: dict[str, list[str]],
        numbers: dict[str, int] | None = None,
    ) -> list[str]:
        """The API tokens of `email`, one per name and scopes of `wanted`, minted through the account server's TEST_MODE seams on one subscription: `/test/ensure-subscription` replaces the user's subscription, so seeding a user twice leaves the first tokens with none. `numbers` are an order's machine numbers for that subscription."""
        (name, scopes), *others = wanted.items()
        opts = start_account.Options()
        opts.port = str(port)
        opts.email = email
        opts.name = name
        opts.scopes = ",".join(scopes)
        opts.numbers = numbers or {}
        api = start_account.Api(str(port), "/account/api/v1")
        try:
            token, subscription = start_account.seed_and_mint(api, opts)
            # The stack enrols a vault config and runs gated commands on it with nobody at a terminal.
            terminal_question.turn_off(api.call, email)
            tokens = [token]
            for name, scopes in others:
                body = {"subscriptionId": subscription, "name": name, "scopes": scopes}
                code, raw = api.call("POST", "/api-tokens", body)
                minted = wire.lookup(wire.parse(raw), "token") if 200 <= code < 300 else None
                if not isinstance(minted, str) or not minted:
                    raise StackError("minting %s for %s answered HTTP %d" % (name, email, code))
                tokens.append(minted)
        except (start_account.LegError, terminal_question.QuestionError) as exc:
            raise StackError("seeding %s failed: %s" % (email, exc)) from None
        return tokens

    def seed_store(self, port: int, email: str) -> dict:
        """`/test/seed-config-store`: a store holding one org-level config; the answer carries the machine secret id and secret."""
        api = start_account.Api(str(port), "/account/api/v1")
        try:
            code, raw = api.call("POST", "/test/seed-config-store", {"email": email})
        except start_account.LegError as exc:
            raise StackError(str(exc)) from None
        if not 200 <= code < 300:
            raise StackError(
                "/test/seed-config-store answered HTTP %d (no config blob store, or no TEST_MODE seam): %s"
                % (code, raw[:200])
            )
        try:
            body = json.loads(raw)
        except ValueError:
            body = None
        if (
            not isinstance(body, dict)
            or not body.get("machineSecretId")
            or not body.get("machineSecret")
        ):
            raise StackError("/test/seed-config-store returned no machine secret")
        return body

    def rustfs_alive(self, port: int) -> bool:
        return account.rustfs_alive(port)

    def free_port(self) -> int:
        """A port the kernel hands out on loopback and nothing holds."""
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            return sock.getsockname()[1]

    def port_holder(self, port: int) -> str:
        """The docker container publishing `port`, or "" when it is not one (or docker cannot say)."""
        done = subprocess.run(
            ["docker", "ps", "--filter", "publish=%d" % port, "--format", "{{.Names}}"],
            capture_output=True,
            text=True,
            check=False,
            stdin=subprocess.DEVNULL,
        )
        names = done.stdout.split() if done.returncode == 0 else []
        return "docker container " + ", ".join(names) if names else ""

    def start_rustfs(self, port: int) -> None:
        """The stack's OWN RustFS container: the compose service is named `account-config-rustfs`, the dev account environment's, so starting it here would recreate that container on another port."""
        subprocess.run(
            ["docker", "rm", "-f", "-v", RUSTFS_CONTAINER],
            capture_output=True,
            check=False,
            stdin=subprocess.DEVNULL,
        )
        done = subprocess.run(
            [
                "docker",
                "run",
                "-d",
                "--name",
                RUSTFS_CONTAINER,
                "-p",
                "127.0.0.1:%d:9000" % port,
                "-e",
                "RUSTFS_VOLUMES=/data",
                "-e",
                "RUSTFS_ADDRESS=0.0.0.0:9000",
                # `-e NAME` with no value: docker copies it from its own environment, so no key sits on argv (the bucket call below does the same).
                "-e",
                "RUSTFS_ACCESS_KEY",
                "-e",
                "RUSTFS_SECRET_KEY",
                RUSTFS_IMAGE,
            ],
            capture_output=True,
            text=True,
            check=False,
            stdin=subprocess.DEVNULL,
            env={
                **os.environ,
                "RUSTFS_ACCESS_KEY": RUSTFS_KEY,
                "RUSTFS_SECRET_KEY": RUSTFS_KEY,
            },
        )
        if done.returncode != 0:
            raise StackError("docker run %s failed: %s" % (RUSTFS_IMAGE, done.stderr.strip()))
        for _ in range(30):
            if account.rustfs_alive(port):
                break
            time.sleep(1)
        else:
            return
        # `-e NAME` with no value: docker copies it from its own environment, so no key sits on argv.
        subprocess.run(
            [
                "docker",
                "run",
                "--rm",
                "--network",
                "host",
                "-e",
                "AWS_ACCESS_KEY_ID",
                "-e",
                "AWS_SECRET_ACCESS_KEY",
                "-e",
                "AWS_DEFAULT_REGION=us-east-1",
                "amazon/aws-cli",
                "s3api",
                "create-bucket",
                "--bucket",
                RUSTFS_BUCKET,
                "--endpoint-url",
                "http://127.0.0.1:%d" % port,
            ],
            capture_output=True,
            check=False,
            stdin=subprocess.DEVNULL,
            env={
                **os.environ,
                "AWS_ACCESS_KEY_ID": RUSTFS_KEY,
                "AWS_SECRET_ACCESS_KEY": RUSTFS_KEY,
            },
        )

    def keys(self) -> dict[str, str]:
        """Fresh pairs for every stack, never the ambient `ACCOUNT_ED25519_*` one: a run started under a profile that binds the production pair must not sign with it."""
        try:
            return start_account.generate_keys()
        except (start_account.LegError, OSError) as exc:
            raise StackError(str(exc)) from None

    def token_scopes(self, root: pathlib.Path) -> TokenScopes:
        executor = scopes_of(root, EXECUTOR_SCOPES_SOURCE, "EXECUTOR_TOKEN_SCOPES")
        login = scopes_of(root, LOGIN_SCOPES_SOURCE, "LOGIN_BASE_SCOPES")
        audit = scopes_of(root, LOGIN_SCOPES_SOURCE, "LOGIN_AUDIT_SCOPE")
        return TokenScopes(executor, [PROXY_SCOPE, *login, *audit])

    def licence_credentials(self) -> onprem_license.Credentials:
        return onprem_license.read_credentials()

    def production_key(self, root: pathlib.Path) -> str:
        return onprem_license.production_key(root)

    def bench_post(self, path: str, body: dict, bearer: str) -> onprem_license.Answer:
        return onprem_license.bench_post(path, body, bearer)

    def signature_holds(self, public_key: str, payload: str, signature: str) -> bool:
        return onprem_license.signature_holds(public_key, payload, signature)


@dataclasses.dataclass
class Seeded:
    """What seeding produced: the tokens the stack itself uses, and the machine secret that enrolls the daemon's host."""

    executor: str
    enroll: str
    other: str
    machine_secret_id: str
    machine_secret: str


class Stack:
    def __init__(self, layout: Layout, runtime: Runtime | None = None) -> None:
        self.layout = layout
        self.rt = runtime or Runtime()
        self.portal = 0
        # Set by `up` on the on-premise entry; None is a server with no licence chain.
        self.chain: Chain | None = None
        self.signing_key = ""
        self.state: dict[str, list] = {"groups": [], "containers": [], "compose": [], "vms": []}

    # ── state file ──────────────────────────────────────────────────────────

    def save(self) -> None:
        self.layout.dir.mkdir(parents=True, exist_ok=True)
        self.layout.state_file.write_text(json.dumps(self.state, indent=2) + "\n", encoding="utf-8")

    def load(self) -> bool:
        """True when a state file exists and was read into `self.state`."""
        try:
            data = json.loads(self.layout.state_file.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return False
        except (OSError, ValueError) as exc:
            raise StackError("%s cannot be read: %s" % (self.layout.state_file, exc)) from None
        for key in self.state:
            self.state[key] = list(data.get(key, []))
        return True

    def recorded(self) -> bool:
        return any(self.state[key] for key in self.state)

    def record_group(self, name: str, pgid: int) -> None:
        """Record a started group with its leader's start time. A leader whose start time cannot be read here is recorded as `start` None (unreadable, not necessarily exited), and teardown then signals the group without the recycled-id check, because there is no start time to compare."""
        self.state["groups"].append(
            {"name": name, "pgid": pgid, "start": self.rt.group_start(pgid)}
        )
        self.save()

    def record_container(self, name: str) -> None:
        self.state["containers"].append(name)
        self.save()

    def record_compose(self, services: list[str]) -> None:
        self.state["compose"].append(services)
        self.save()

    # ── teardown ────────────────────────────────────────────────────────────

    def teardown(self) -> list[str]:
        """Stop everything recorded, newest first, and return the failures; one that fails does not stop the rest.

        The state keeps only the pieces that failed to stop, so a later `down` retries exactly those instead of forgetting them."""
        failures: list[str] = []
        left_groups: list[dict] = []
        for entry in reversed(self.state["groups"]):
            # A leader start time that differs from the recorded one means the id was recycled: signalling it would hit an unrelated process. A leader that has exited (None) is not proof of recycling: the group id stays reserved while any member lives, so the survivors are still signalled (finding c49521fb.1).
            recorded_start = entry.get("start")
            current_start = (
                self.rt.group_start(int(entry["pgid"])) if recorded_start is not None else None
            )
            if current_start is not None and current_start != recorded_start:
                continue
            try:
                self.rt.kill_group(int(entry["pgid"]))
            except ProcessLookupError:
                pass
            except (OSError, subprocess.TimeoutExpired) as exc:
                failures.append("process group %s (%s): %s" % (entry["pgid"], entry["name"], exc))
                left_groups.insert(0, entry)
        left_containers: list[str] = []
        for name in reversed(self.state["containers"]):
            done = self.rt.run(["docker", "rm", "-f", "-v", name])
            if done.returncode != 0 and "No such container" not in done.stderr:
                failures.append("container %s: %s" % (name, done.stderr.strip()))
                left_containers.insert(0, name)
        left_compose: list[list[str]] = []
        for services in reversed(self.state["compose"]):
            done = self.rt.run(
                ["docker", "compose", "stop", *services],
                cwd=self.layout.root / "private" / "account",
            )
            if done.returncode != 0:
                failures.append("compose %s: %s" % (" ".join(services), done.stderr.strip()))
                left_compose.insert(0, services)
        left_vms = self.stop_vms(failures)
        # Last, and whatever else failed: a piece that did not stop keeps no key on disk.
        failures.extend(self.delete_key_files())
        self.state["groups"], self.state["containers"], self.state["compose"] = (
            left_groups,
            left_containers,
            left_compose,
        )
        self.state["vms"] = left_vms
        return failures

    def delete_key_files(self) -> list[str]:
        """Delete the tokens, the machine's key pair and the certificate folder; the failures, one per path."""
        failures: list[str] = []
        key = self.layout.ssh_key
        for path in (*self.layout.dir.glob("*.token"), key, key.with_name(key.name + ".pub")):
            try:
                path.unlink(missing_ok=True)
            except OSError as exc:
                failures.append("key file %s: %s" % (path, exc))
        try:
            shutil.rmtree(self.layout.licence_dir)
        except FileNotFoundError:
            pass
        except OSError as exc:
            failures.append("certificate folder %s: %s" % (self.layout.licence_dir, exc))
        return failures

    def stop_vms(self, failures: list[str]) -> list[dict]:
        """Destroy the recorded VMs, newest first, and return those that would not go. A VM whose uuid is not the recorded one was recreated by somebody else, and one recorded without a uuid cannot be shown to be this stack's: both are left running, and forgotten."""
        if not self.state["vms"]:
            return []
        left: list[dict] = []
        try:
            with self.rt.fleet_lock():
                for vm in reversed(self.state["vms"]):
                    uuid = vm.get("uuid") if isinstance(vm, dict) else None
                    if not uuid:
                        log.warn("left running, not proven to be this stack's: ops VM %s" % (vm,))
                        continue
                    if self.rt.vm_uuid(vm["name"]) != uuid:
                        log.info(
                            "ops VM %s is gone or was recreated since; left alone" % vm["name"]
                        )
                        continue
                    done = self.rt.run(
                        [self.renet(), "ops", "vm", "destroy", str(vm["id"])], timeout=1800
                    )
                    if done.returncode != 0:
                        failures.append("ops VM %s: %s" % (vm["name"], done.stderr.strip()[-300:]))
                        left.insert(0, vm)
        except resource_lock.ResourceBusyError as exc:
            failures.append("ops VMs: %s" % exc)
            return list(self.state["vms"])
        return left

    def renet(self) -> str:
        """The binary `./rdc.sh ops` drives; the CLI has no verb for one VM."""
        return str(self.layout.root / "private" / "renet" / "bin" / "renet")

    def forget_or_keep(self, failures: list[str]) -> None:
        """Remove the state and env files after a clean teardown; keep the state (now only what failed to stop) after a failed one, so `down` can retry it."""
        if failures:
            self.save()
            log.error(
                "%s keeps %d piece(s) that did not stop; run `%s down` again"
                % (self.layout.state_file, len(failures), SELF)
            )
            return
        self.layout.state_file.unlink(missing_ok=True)
        self.layout.env_file.unlink(missing_ok=True)

    def down(self) -> int:
        had = self.load()
        # Without a state file there is nothing to stop, but a run killed early may have left a key.
        failures = self.teardown()
        self.forget_or_keep(failures)
        if failures:
            for line in failures:
                log.error("down: " + line)
            return 1
        log.info("stack down" if had else "no stack recorded; nothing to stop")
        return 0

    # ── up ──────────────────────────────────────────────────────────────────

    def up(self, opts: Options) -> int:
        if self.load() and self.recorded():
            raise StackError(
                "%s records a running stack; run `%s down` first" % (self.layout.state_file, SELF)
            )
        busy = [
            p
            for p in (opts.account_port, opts.daemon_port, opts.ssh_port)
            if self.rt.port_answers(p)
        ]
        if opts.rustfs_port == 0:
            opts.rustfs_port = RUSTFS_PORT
            if self.rt.port_answers(RUSTFS_PORT) or self.rt.rustfs_alive(RUSTFS_PORT):
                opts.rustfs_port = self.rt.free_port()
                log.info(
                    "RustFS port %d is held (%s); using free port %d"
                    % (
                        RUSTFS_PORT,
                        self.rt.port_holder(RUSTFS_PORT) or "holder unknown",
                        opts.rustfs_port,
                    )
                )
        elif self.rt.port_answers(opts.rustfs_port) or self.rt.rustfs_alive(opts.rustfs_port):
            busy.append(opts.rustfs_port)
        if busy:
            raise StackError(
                "port(s) %s already answer (%s); refusing to start a stack over a listener this run did not start"
                % (
                    ", ".join(str(p) for p in busy),
                    "; ".join(
                        "%d: %s" % (p, self.rt.port_holder(p) or "holder unknown") for p in busy
                    ),
                )
            )
        if opts.entry == "on-premise":
            # Read before anything starts: a stack that cannot have a licence chain is refused at once.
            try:
                self.chain = self.licence_chain(opts)
            except onprem_license.LicenceError as exc:
                raise StackError(str(exc)) from None
        self.layout.dir.mkdir(parents=True, exist_ok=True)
        try:
            env = self.start_all(opts)
        except BaseException:
            failures = self.teardown()
            for line in failures:
                log.error("teardown after a failed up: " + line)
            self.forget_or_keep(failures)
            raise
        self.write_env(env)
        log.info("stack up; env file %s" % self.layout.env_file)
        return 0

    def licence_chain(self, opts: Options) -> Chain:
        if opts.certificate == "throwaway":
            pair = self.rt.keys()
            return Chain(
                onprem_license.throwaway_subscription(),
                pair["edPub"],
                root_private=pair["edPriv"],
            )
        credentials = self.rt.licence_credentials()
        return Chain(
            credentials.subscription_id,
            self.rt.production_key(self.layout.root),
            bearer=credentials.bearer,
        )

    def issue_certificate(self, chain: Chain) -> tuple[str, dict[str, str]]:
        """The id and the signed certificate for the key this stack signs with, from the chain's own signer."""
        if chain.root_private:
            log.step("Signing a one-day delegation certificate with a root key of this stack...")
            return onprem_license.issue_throwaway(
                chain.root_private,
                chain.root_key,
                chain.subscription_id,
                self.signing_key,
                datetime.now(UTC),
            )
        log.step("Asking the bench for a one-day delegation certificate...")
        return onprem_license.request(
            self.rt.bench_post,
            onprem_license.Credentials(chain.bearer, chain.subscription_id),
            self.signing_key,
        )

    def start_all(self, opts: Options) -> dict[str, str]:
        self.start_rustfs(opts)
        account_url = self.start_account(opts)
        seeded = self.seed(opts)
        licence = self.install_certificate(opts)
        machine = self.start_machine(opts)
        self.enroll(account_url, seeded, machine)
        daemon_url = self.start_daemon(opts, account_url, seeded.executor)
        return {
            "ONPREM_RUSTFS_PORT": str(opts.rustfs_port),
            "ONPREM_ACCOUNT_URL": account_url,
            "ONPREM_ACCOUNT_PORT": str(opts.account_port),
            **(
                {"ONPREM_PORTAL_URL": "http://localhost:%d/account/" % self.portal}
                if self.portal
                else {}
            ),
            "ONPREM_ACCOUNT_SQLITE": str(self.layout.sqlite),
            "ONPREM_ACCOUNT_ENTRY": opts.entry,
            "ONPREM_DAEMON_URL": daemon_url,
            "ONPREM_DAEMON_PORT": str(opts.daemon_port),
            "ONPREM_DAEMON_HOME": str(self.layout.daemon_home),
            "ONPREM_CONFIG_NAME": CONFIG_NAME,
            "ONPREM_USER_EMAIL": EMAIL,
            "ONPREM_OTHER_EMAIL": OTHER_EMAIL,
            "ONPREM_EXECUTOR_TOKEN_FILE": str(self.layout.token_file("executor")),
            "ONPREM_ENROLL_TOKEN_FILE": str(self.layout.token_file("enroll")),
            "ONPREM_CALLER_TOKEN_FILE": str(self.layout.token_file("caller")),
            "ONPREM_OTHER_TOKEN_FILE": str(self.layout.token_file("other")),
            "ONPREM_MACHINE_SECRET_ID": seeded.machine_secret_id,
            "ONPREM_MACHINE_SECRET_FILE": str(self.layout.token_file("machine-secret")),
            "ONPREM_RECOVERY_CODE_FILE": str(self.layout.token_file("recovery-code")),
            "ONPREM_STATE_FILE": str(self.layout.state_file),
            "ONPREM_MACHINES": opts.machines,
            "ONPREM_MACHINE_NAME": MACHINE_NAME,
            **licence,
            **machine,
        }

    def start_rustfs(self, opts: Options) -> None:
        log.step("Starting RustFS on port %d..." % opts.rustfs_port)
        self.record_container(RUSTFS_CONTAINER)
        self.rt.start_rustfs(opts.rustfs_port)
        if not self.rt.rustfs_alive(opts.rustfs_port):
            raise StackError("RustFS did not answer on port %d" % opts.rustfs_port)

    def account_env(self, opts: Options) -> dict[str, str]:
        keys = self.rt.keys()
        self.signing_key = keys["edPub"]
        for stale in self.layout.dir.glob("account.db*"):
            stale.unlink()
        env = {
            **os.environ,
            "ACCOUNT_ED25519_PRIVATE_KEY": keys["edPriv"],
            "ACCOUNT_ED25519_PUBLIC_KEY": keys["edPub"],
            "ACCOUNT_X25519_PRIVATE_KEY": keys["xPriv"],
            "ACCOUNT_X25519_PUBLIC_KEY": keys["xPub"],
            "ACCOUNT_SERVER_API_KEY": secrets.token_hex(32),
            "ACCOUNT_JWT_SECRET": secrets.token_hex(32),
            "ACCOUNT_CONFIG_SERVER_KEY": secrets.token_hex(32),
            "ROOT_EMAIL": "root@rediacc.invalid",
            "PORT": str(opts.account_port),
            "TEST_MODE": "true",
            # The address the portal is opened at: passkeys, and so the config store setup, bind to it.
            "PUBLIC_SITE_URL": "http://localhost:%d"
            % (opts.account_port if opts.from_source else self.portal_port()),
            # Off: the default pulls the advisory feed of the hosted production server at start.
            "ADVISORY_TICK_MS": "0",
            "DATABASE_PATH": str(self.layout.sqlite),
            # The single-org fallback of the per-org executor resolver: a revoked agent grant is pushed to this daemon (PLAN-rmcp-agent-grants.md Design 8).
            "EXECUTOR_URL": "http://127.0.0.1:%d" % opts.daemon_port,
            # The blob store the stack started, at the port it chose (never the ambient 9100).
            "CONFIG_R2_ENDPOINT": "http://127.0.0.1:%d" % opts.rustfs_port,
            "CONFIG_R2_BUCKET": RUSTFS_BUCKET,
            "CONFIG_R2_ACCESS_KEY_ID": RUSTFS_KEY,
            "CONFIG_R2_SECRET_ACCESS_KEY": RUSTFS_KEY,
        }
        if opts.entry == "on-premise":
            env["ON_PREMISE_MODE"] = "true"
        if self.chain is not None:
            # The key the server checks a certificate against, and where it keeps the one in force; its inbox is the folder beside that file.
            env["UPSTREAM_PUBLIC_KEY"] = self.chain.root_key
            env["DELEGATION_CERT_PATH"] = str(self.layout.licence_dir / onprem_license.CERT_NAME)
            # A folder an earlier run left would answer for this one: its `applied.json` reads as this certificate's.
            with contextlib.suppress(FileNotFoundError):
                shutil.rmtree(self.layout.licence_dir)
            onprem_license.make_inbox(self.layout.licence_dir)
        return env

    def start_account(self, opts: Options) -> str:
        log.step("Starting the account server (%s entry)..." % opts.entry)
        env = self.account_env(opts)
        log_file = self.layout.dir / "account.log"
        if opts.from_source:
            pgid = self.rt.spawn_group(
                ["npx", "--no-install", "tsx", "src/entry/%s.ts" % opts.entry],
                env,
                self.layout.root / "private" / "account",
                log_file,
            )
            self.record_group("account", pgid)
        else:
            if opts.entry != "on-premise":
                raise StackError(
                    "--entry node needs --from-source: the image bundles the on-premise entry"
                )
            # The server in the image runs as root. SQLite gives the files beside a database the owner of the database, so a file of this user stays one that a scenario can write to.
            self.layout.sqlite.touch(mode=0o600)
            self.record_container(ACCOUNT_CONTAINER)
            # `-e NAME` with no value: docker copies NAME from its own environment, so no key sits on argv.
            passthrough = [
                n
                for n in env
                if (n.startswith(("ACCOUNT_", "CONFIG_R2_")) and n != "CONFIG_R2_ENDPOINT")
                or n
                in {
                    "ROOT_EMAIL",
                    "PORT",
                    "TEST_MODE",
                    "ON_PREMISE_MODE",
                    "PUBLIC_SITE_URL",
                    "EXECUTOR_URL",
                    "ADVISORY_TICK_MS",
                    "UPSTREAM_PUBLIC_KEY",
                }
            ]
            # The port is PUBLISHED on loopback rather than sharing the host network: on Docker Desktop a host-network container binds inside the VM, so the stack's own health check never reached it (measured 2026-11-24, `curl 127.0.0.1:4910` refused while the server answered inside the container). The blob store is reached by its container name over a link: its own port is published on the host's loopback, which on Linux no container can reach (measured 2026-12-22, the config seed answered 500).
            port = opts.account_port
            argv = ["docker", "run", "-d", "--name", ACCOUNT_CONTAINER]
            argv += ["-p", "127.0.0.1:%d:%d" % (port, port)]
            # The portal: the image's nginx on port 80, which forwards the API to its own account server.
            argv += ["-p", "127.0.0.1:%d:80" % self.portal_port()]
            argv += ["-e", "ACCOUNT_BACKEND=127.0.0.1:%d" % port]
            argv += ["--link", RUSTFS_CONTAINER]
            argv += ["-v", "%s:/data" % self.layout.dir, "-e", "DATABASE_PATH=/data/account.db"]
            if self.chain is not None:
                cert = "%s/%s" % (CONTAINER_LICENCE_DIR, onprem_license.CERT_NAME)
                argv += ["-e", "DELEGATION_CERT_PATH=" + cert]
            argv += ["-e", "CONFIG_R2_ENDPOINT=http://%s:9000" % RUSTFS_CONTAINER]
            for name in passthrough:
                argv += ["-e", name]
            argv.append(IMAGE)
            done = self.rt.run(argv, env=env)
            if done.returncode != 0:
                raise StackError("docker run %s failed: %s" % (IMAGE, done.stderr.strip()))
        url = "http://127.0.0.1:%d" % opts.account_port
        self.wait_http(url + "/health", "the account server")
        return url

    def portal_port(self) -> int:
        """The loopback port of the image's portal, chosen once per stack; a from-source server serves the API only."""
        if self.portal == 0:
            self.portal = self.rt.free_port()
        return self.portal

    def wait_http(
        self, url: str, what: str, accept: str | None = None, pgid: int | None = None
    ) -> str:
        """The body of the first 2xx answer of `url` (containing `accept` when given); refused after the health window, or as soon as the leader of `pgid`, the group that should answer, has exited."""
        for _ in range(HEALTH_TRIES):
            code, body = self.rt.http_get(url)
            if 200 <= code < 300 and (accept is None or accept in body):
                return body
            status = None if pgid is None else self.rt.exited(pgid)
            if status is not None:
                raise StackError("%s exited %d before it answered %s" % (what, status, url))
            self.rt.sleep(HEALTH_INTERVAL)
        raise StackError(
            "%s never answered %s within %ds" % (what, url, int(HEALTH_TRIES * HEALTH_INTERVAL))
        )

    def write_token(self, name: str, token: str) -> None:
        fd = os.open(self.layout.token_file(name), os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as handle:
            handle.write(token + "\n")

    def seed(self, opts: Options) -> Seeded:
        log.step("Seeding the account server...")
        port = opts.account_port
        scopes = self.rt.token_scopes(self.layout.root)
        executor, caller, enroll = self.rt.seed(
            port,
            EMAIL,
            {
                "onprem-executor": scopes.executor,
                "onprem-caller": scopes.caller,
                "onprem-enroll": ["config:enroll"],
            },
        )
        # The second org's token is a caller's too, so the daemon's refusal of it is about the org and nothing else.
        (other,) = self.rt.seed(port, OTHER_EMAIL, {"onprem-other": scopes.caller})
        store = self.rt.seed_store(port, EMAIL)
        # A suite that needs a second device enrols it with the same machine secret, so it is a file like the tokens.
        for name, token in (
            ("executor", executor),
            ("caller", caller),
            ("enroll", enroll),
            ("other", other),
            ("machine-secret", str(store["machineSecret"])),
        ):
            self.write_token(name, token)
        # The owner's recovery code opens the store's CEK for the `grants` suite's seeded grants.
        if store.get("recoveryCode"):
            self.write_token("recovery-code", str(store["recoveryCode"]))
        return Seeded(
            executor, enroll, other, str(store["machineSecretId"]), str(store["machineSecret"])
        )

    def install_certificate(self, opts: Options) -> dict[str, str]:
        """Give the running account server a one-day certificate for the key it signs with, and return the env lines that name it."""
        if self.chain is None:
            log.warn(
                "the %s entry holds no delegation certificate: no licence this stack signs is accepted by a release renet"
                % opts.entry
            )
            return {"ONPREM_LICENCE_CERT_ID": "none"}
        chain = self.chain
        cert_id = ""
        try:
            cert_id, signed = self.issue_certificate(chain)
            until = onprem_license.check(
                signed,
                chain.root_key,
                chain.subscription_id,
                self.signing_key,
                datetime.now(UTC),
                self.rt.signature_holds,
            )
        except onprem_license.LicenceError as exc:
            raise StackError(
                "certificate %s: %s" % (cert_id, exc) if cert_id else str(exc)
            ) from None
        if chain.root_private:
            log.info(
                "certificate %s runs until %s under a root key of this stack: no release renet accepts a licence it signs"
                % (cert_id, until)
            )
        else:
            log.info(
                "certificate %s runs until %s; `%s revoke` frees the test subscription for the next `up`"
                % (cert_id, until, onprem_license.ACCOUNT_TOOL)
            )
        onprem_license.drop(self.layout.licence_dir, signed)
        self.wait_applied(opts, cert_id)
        machines, new = onprem_license.machine_numbers(signed)
        return {
            "ONPREM_LICENCE_CERT_ID": cert_id,
            "ONPREM_LICENCE_ROOT": chain.root,
            "ONPREM_LICENCE_SUBSCRIPTION_ID": chain.subscription_id,
            "ONPREM_LICENCE_MACHINES": str(machines or ""),
            "ONPREM_LICENCE_NEW_MACHINES": str(new or ""),
            "ONPREM_LICENCE_VALID_UNTIL": until,
        }

    def wait_applied(self, opts: Options, cert_id: str) -> None:
        """Wait for the account server's inbox to take the certificate; it polls every two seconds."""
        for _ in range(INBOX_TRIES):
            said = onprem_license.answered(self.layout.licence_dir)
            if said == "applied":
                return
            if said == "rejected":
                raise StackError(
                    "the account server refused certificate %s: %s"
                    % (cert_id, self.inbox_refusal(opts))
                )
            self.rt.sleep(HEALTH_INTERVAL)
        raise StackError(
            "the account server did not answer certificate %s within %ds"
            % (cert_id, int(INBOX_TRIES * HEALTH_INTERVAL))
        )

    def inbox_refusal(self, opts: Options) -> str:
        """`reason: detail` of the server's refusal. The image writes the file as root and private to it, so it is read inside the container."""
        path = self.layout.licence_dir / onprem_license.INBOX_NAME / "rejected.json"
        if opts.from_source:
            text = path.read_text(encoding="utf-8")
        else:
            inside = "%s/%s/rejected.json" % (CONTAINER_LICENCE_DIR, onprem_license.INBOX_NAME)
            text = self.rt.run(["docker", "exec", ACCOUNT_CONTAINER, "cat", inside]).stdout
        try:
            answer = json.loads(text)
            return "%s: %s" % (answer["reason"], answer["detail"])
        except (ValueError, KeyError, TypeError):
            return "its refusal could not be read: %s" % text[:200]

    def start_machine(self, opts: Options) -> dict[str, str]:
        if opts.machines == "vm":
            return self.start_vms(opts)
        log.step("Starting the container machine...")
        key = self.layout.ssh_key
        pub = pathlib.Path(str(key) + ".pub")
        key.unlink(missing_ok=True)
        pub.unlink(missing_ok=True)
        done = self.rt.run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", str(key)])
        if done.returncode != 0:
            raise StackError("ssh-keygen failed: %s" % done.stderr.strip())
        script = (
            "apk add --no-cache openssh >/dev/null && ssh-keygen -A >/dev/null && "
            "sed -i 's/^root:!:/root:*:/' /etc/shadow && mkdir -p /root/.ssh && "
            'echo "$AUTHORIZED_KEY" > /root/.ssh/authorized_keys && chmod 600 /root/.ssh/authorized_keys && '
            "exec /usr/sbin/sshd -D -e"
        )
        self.record_container(MACHINE_CONTAINER)
        done = self.rt.run(
            [
                "docker", "run", "-d", "--name", MACHINE_CONTAINER,
                "-p", "127.0.0.1:%d:22" % opts.ssh_port,
                "-e", "AUTHORIZED_KEY=" + pub.read_text(encoding="utf-8").strip(),
                MACHINE_IMAGE, "sh", "-c", script,
            ]
        )  # fmt: skip
        if done.returncode != 0:
            raise StackError("docker run %s failed: %s" % (MACHINE_IMAGE, done.stderr.strip()))
        for _ in range(HEALTH_TRIES):
            if self.rt.port_answers(opts.ssh_port):
                break
            self.rt.sleep(HEALTH_INTERVAL)
        else:
            raise StackError("the container machine never answered on port %d" % opts.ssh_port)
        return {
            "ONPREM_MACHINE_IP": "127.0.0.1",
            "ONPREM_MACHINE_PORT": str(opts.ssh_port),
            "ONPREM_MACHINE_USER": "root",
            "ONPREM_MACHINE_KEY": str(key),
        }

    def fleet(self, vm_id: int) -> list[dict]:
        """The bridge and the worker VM `vm_id` (0 picks one, see Options), as `ops status` reports them; an answer that does not name both is refused, since an unread fleet must never look like an absent one."""
        done = self.rt.run([str(self.layout.root / "rdc.sh"), *ops_argv("status", "-o", "json")])
        vms = wire.lookup(wire.parse(done.stdout), "data.vms") if done.returncode == 0 else None
        read = [vm for vm in vms if isinstance(vm, dict)] if isinstance(vms, list) else []
        bridge = next((vm for vm in read if vm.get("role") == "bridge"), None)
        workers = {vm.get("id"): vm for vm in read if vm.get("role") == "worker"}
        if vm_id == 0:
            running = workers.get(DEFAULT_VM, {}).get("status") == VM_RUNNING
            absent = workers.get(BASIC_WORKER, {}).get("status") == VM_ABSENT
            vm_id = BASIC_WORKER if absent and not running else DEFAULT_VM
        worker = workers.get(vm_id)
        if bridge is None or worker is None:
            raise StackError(
                "ops status exited %d and names no bridge and worker VM %d (--vm or ONPREM_VM takes another): %s"
                % (done.returncode, vm_id, (done.stderr.strip() or done.stdout.strip())[-300:])
            )
        return [bridge, worker]

    def start_vms(self, opts: Options) -> dict[str, str]:
        vms = self.fleet(opts.vm)
        if all(vm.get("status") == VM_RUNNING for vm in vms):
            log.step("Using the ops VMs that already run; `down` leaves them running...")
        else:
            try:
                with self.rt.fleet_lock():
                    # Read again under the lock: another run may have started the fleet while this one waited.
                    vms = self.start_absent_vms(self.fleet(opts.vm))
            except resource_lock.ResourceBusyError as exc:
                raise StackError(str(exc)) from None
        return {
            "ONPREM_MACHINE_IP": str(vms[1].get("ip") or WORKER_IP % vms[1]["id"]),
            "ONPREM_MACHINE_PORT": "22",
            "ONPREM_MACHINE_USER": vm_ssh.default_user(),
            "ONPREM_MACHINE_KEY": vm_ssh.default_key(),
        }

    def start_absent_vms(self, vms: list[dict]) -> list[dict]:
        """`ops up --basic` for the absent VMs of `vms`, each recorded with its uuid, and the fleet read after it."""
        for vm in vms:
            if vm.get("status") not in {VM_RUNNING, VM_ABSENT}:
                raise StackError(
                    "ops VM %s exists and is %r; `ops up` would recreate it and lose its disk, so start or remove it first"
                    % (vm["id"], vm.get("status"))
                )
        absent = [vm["id"] for vm in vms if vm["status"] == VM_ABSENT]
        if not absent:
            return vms
        worker = vms[1]["id"]
        if worker in absent and worker != BASIC_WORKER:
            raise StackError(
                "ops VM %d does not run, and `ops up --basic` starts only VM %d: start the fleet first, or pass --vm %d"
                % (worker, BASIC_WORKER, BASIC_WORKER)
            )
        log.step("Bringing up the ops VMs (%s)..." % rdc_ops("up", "--basic"))
        self.state["vms"] = [{"id": vm, "name": "", "uuid": ""} for vm in absent]
        self.save()
        done = self.rt.run(
            [str(self.layout.root / "rdc.sh"), *ops_argv("up", "--basic")], timeout=3600
        )
        # Also after a failed `ops up`: what it did start is this stack's to stop.
        after = self.fleet(worker)
        self.state["vms"] = [
            {"id": vm["id"], "name": vm["name"], "uuid": self.rt.vm_uuid(vm["name"]) or ""}
            for vm in after
            if vm["id"] in absent and vm.get("status") != VM_ABSENT
        ]
        self.save()
        if done.returncode != 0:
            raise StackError(
                "ops up --basic exited %d: %s" % (done.returncode, done.stderr.strip()[-300:])
            )
        return after

    def cli_env(self, account_url: str, token: str) -> dict[str, str]:
        self.layout.daemon_home.mkdir(parents=True, exist_ok=True)
        return {
            **os.environ,
            "XDG_CONFIG_HOME": str(self.layout.daemon_home),
            "HOME": str(self.layout.cli_home),
            "REDIACC_ACCOUNT_SERVER": account_url,
            "REDIACC_TOKEN": token,
        }

    def rdc(self, env: dict[str, str], *args: str) -> None:
        argv = [str(self.layout.root / "rdc.sh"), *args]
        done = self.rt.run(argv, env=env, cwd=self.layout.root)
        if done.returncode != 0:
            raise StackError(
                "rdc %s exited %d: %s\n%s"
                % (
                    " ".join(args[:4]),
                    done.returncode,
                    done.stderr.strip()[-300:],
                    # The CLI prints its error envelope on stdout when stdout is not a terminal.
                    done.stdout.strip()[-LOG_TAIL:],
                )
            )

    def enroll(self, account_url: str, seeded: Seeded, machine: dict[str, str]) -> None:
        log.step("Enrolling the daemon's config...")
        # A config left by an earlier `up` makes `config init` refuse, so every start begins from an empty config home, as it begins from an empty account database.
        try:
            shutil.rmtree(self.layout.daemon_home)
        except FileNotFoundError:
            pass
        except OSError as exc:
            raise StackError(
                "cannot clear the old config home %s: %s" % (self.layout.daemon_home, exc)
            ) from None
        env = self.cli_env(account_url, seeded.enroll)
        self.rdc(env, "config", "init", CONFIG_NAME)
        # The secret reaches the CLI through its environment, never argv.
        self.rdc(
            {**env, "REDIACC_MACHINE_SECRET": seeded.machine_secret},
            "--config", CONFIG_NAME, "vault", "enable",
            "--machine-secret", seeded.machine_secret_id,
            "--api-url", account_url,
        )  # fmt: skip
        self.rdc(
            env, "--config", CONFIG_NAME, "machine", "add", MACHINE_NAME,
            "--ip", machine["ONPREM_MACHINE_IP"],
            "--user", machine["ONPREM_MACHINE_USER"],
            "--port", machine["ONPREM_MACHINE_PORT"],
        )  # fmt: skip
        # This key is the only one the machine's sshd accepts; without it the CLI answers SSH_AUTH_FAILED. It travels into the store with the push, which the CLI refuses with exit 2 unless the call consents.
        self.rdc(
            env, "--config", CONFIG_NAME, "--allow-stored-key", "config", "ssh", "set",
            "--key", machine["ONPREM_MACHINE_KEY"],
        )  # fmt: skip

    def start_daemon(self, opts: Options, account_url: str, executor_token: str) -> str:
        log.step("Starting the daemon executor...")
        argv = [
            str(self.layout.root / "rdc.sh"), "--config", CONFIG_NAME,
            "serve", "--mode", "daemon", "--host", "127.0.0.1", "--port", str(opts.daemon_port),
        ]  # fmt: skip
        log_file = self.layout.dir / "daemon.log"
        pgid = self.rt.spawn_group(
            argv, self.cli_env(account_url, executor_token), self.layout.root, log_file
        )
        self.record_group("daemon", pgid)
        url = "http://127.0.0.1:%d" % opts.daemon_port
        try:
            body = self.wait_http(url + "/v1/server-info", "the daemon", accept="daemon", pgid=pgid)
        except StackError as exc:
            said = ""
            if log_file.is_file():
                said = log_file.read_text(encoding="utf-8", errors="replace")[-LOG_TAIL:]
            raise StackError("%s\n%s" % (exc, said)) from None
        try:
            mode = json.loads(body).get("mode")
        except (ValueError, AttributeError):
            mode = None
        if mode != "daemon":
            raise StackError("the executor answered /v1/server-info as %r, not 'daemon'" % mode)
        return url

    def write_env(self, values: dict[str, str]) -> None:
        text = "".join("%s=%s\n" % (k, v) for k, v in values.items())
        self.layout.env_file.write_text(text, encoding="utf-8")

    def status(self) -> int:
        if not self.load() or not self.recorded():
            log.info("no stack recorded")
            return 1
        for entry in self.state["groups"]:
            try:
                os.killpg(int(entry["pgid"]), 0)
                alive = "running"
            except ProcessLookupError:
                alive = "gone"
            log.info("group %s pgid %s %s" % (entry["name"], entry["pgid"], alive))
        for name in self.state["containers"]:
            log.info("container %s" % name)
        for vm in self.state["vms"]:
            log.info("ops VM %s" % (vm,))
        return 0


def _vm_id(value: str, source: str) -> int:
    if not value.isdigit() or int(value) < 1:
        raise ValueError("%s needs the number of an ops VM" % source)
    return int(value)


def parse(argv: list[str]) -> tuple[str, Options]:
    if not argv or argv[0] not in ("up", "down", "status"):
        raise ValueError(USAGE)
    action, rest = argv[0], argv[1:]
    opts = Options()
    values = {
        "--machines": "machines",
        "--entry": "entry",
        "--certificate": "certificate",
        "--account-port": "account_port",
        "--daemon-port": "daemon_port",
        "--ssh-port": "ssh_port",
        "--rustfs-port": "rustfs_port",
        "--vm": "vm",
    }
    i = 0
    while i < len(rest):
        flag = rest[i]
        if flag == "--from-source" and action == "up":
            opts.from_source = True
            i += 1
            continue
        if action != "up" or flag not in values:
            raise ValueError("Unknown option: %s\n%s" % (flag, USAGE))
        if i + 1 >= len(rest) or not rest[i + 1]:
            raise ValueError("%s needs a value" % flag)
        value: str | int = rest[i + 1]
        if values[flag].endswith("_port"):
            if not str(value).isdigit() or not 0 < int(value) < 65536:
                raise ValueError("%s needs a port number" % flag)
            value = int(value)
        elif flag == "--vm":
            value = _vm_id(str(value), flag)
        setattr(opts, values[flag], value)
        i += 2
    if opts.vm == 0 and os.environ.get("ONPREM_VM"):
        opts.vm = _vm_id(os.environ["ONPREM_VM"], "ONPREM_VM")
    if opts.machines not in MACHINE_KINDS:
        raise ValueError("--machines is one of %s" % ", ".join(MACHINE_KINDS))
    if opts.entry not in ENTRIES:
        raise ValueError("--entry is one of %s" % ", ".join(ENTRIES))
    if opts.certificate not in CERTIFICATES:
        raise ValueError("--certificate is one of %s" % ", ".join(CERTIFICATES))
    if opts.certificate == "throwaway" and (opts.machines == "vm" or opts.entry == "node"):
        raise ValueError(
            "--certificate throwaway is for the on-premise entry with a container machine: the renet of a VM accepts no licence under it, and the node entry loads no certificate"
        )
    return action, opts


def main(argv: list[str], runtime: Runtime | None = None, root: pathlib.Path | None = None) -> int:
    try:
        action, opts = parse(argv)
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    if runtime is None and action == "up" and shutil.which("docker") is None:
        log.error("docker is not on PATH; the stack needs it for RustFS and the machine")
        return 1
    stack = Stack(Layout(root or paths.repo_root()), runtime)
    try:
        if action == "up":
            return stack.up(opts)
        if action == "down":
            return stack.down()
        return stack.status()
    except StackError as exc:
        log.error(str(exc))
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
