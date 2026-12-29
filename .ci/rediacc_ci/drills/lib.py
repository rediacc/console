"""Port of `scripts/drills/lib.sh` (847 lines): the shared harness for the campaign drills.

A drill is a script with explicit setup, numbered assertions, teardown, and a non-zero exit on any failure. This module holds everything the drills share: the work directory and its teardown, command capture, the assertions, the summary table and its verdicts, the dev-gateway lifecycle, the offline shim and the account-server helpers.

    from rediacc_ci.drills import lib
    drill = lib.Drill("universe", selftest=False)

WHAT THE ASSERTIONS CAPTURE. Every command under test runs through `Drill.run`, which sends stdout and stderr to SEPARATE files and records the exit code. The separation is the point: this campaign's surfaces put the machine-readable answer on stdout and the human warning on stderr, so a merged capture cannot tell a correct implementation from one that writes the warning onto stdout and corrupts every `-o json` consumer.

THE TWO DEV-GATEWAY FOOTGUNS ARE BAKED IN. `npx tsx src/entry/dev-gateway.ts` does not hot-reload, so the drills restart the gateway themselves rather than trust one they find running (`restart_gateway`). A restart rotates every dev password and may land on a different port, so nothing here remembers a port or a credential between calls: `gateway_port()` re-reads `.account-state` on every call and the drills mint their own logins through the dev-only `/test` routes.

PROVE THE INSTRUMENT. Every drill accepts `--selftest`, which plants exactly one assertion that cannot pass. A selftest run MUST exit non-zero; if no assertion failed, `summary` fails the run for that reason specifically.

RULE T: WHERE THIS DELIBERATELY DIFFERS FROM THE BASH (each pinned by a test in `tests/test_drills_lib.py` that fails on the bash behaviour).

  1. THE GATEWAY DOES NOT INHERIT THE SANDBOX. `universe.sh` exported its throwaway `XDG_CONFIG_HOME` before restarting the gateway, and the gateway's secret loader (`bws_env`) looks for the Bitwarden bootstrap token under `${XDG_CONFIG_HOME}/rediacc/`: it found none and the drill died with "The dev gateway exited during startup" on every run since secrets moved to Bitwarden (run live 2026-10-01; the bash passes only when `BWS_ACCESS_TOKEN` happens to be exported). The sandbox applies to the `rdc` commands under test (`Drill.cli_env`); the gateway is started with the environment the drill itself was started with (`Drill.gateway_env`).
  2. JSON EXPRESSIONS ARE PATHS, NOT EVALUATED CODE. `drill_json` ran the caller's expression through node's `new Function`, and every failure inside it (a parse error, a typo) collapsed to an empty string indistinguishable from an absent field. `json_get` takes a path (`data.name`, `errors[0].code`) and distinguishes "absent" (empty string, the bash's answer) from "unparseable input" (`<unparseable>`), which an assertion reports as such.
  3. THE TEARDOWN REPORTS WHAT IT COULD NOT STOP. The bash swallowed every failure (`|| true`) so a surviving gateway left no trace; each step now records its failure on stderr and the teardown still completes.
  4. THE SWEEP NEVER KILLS A GATEWAY THE DRILL DID NOT START, AND THE TEARDOWN STOPS EVERY GATEWAY THE DRILL DID. `drill_gateway_stop` swept `lsof -ti:<port>` .. `<port>+2` with `kill -9` whenever `DRILL_GATEWAY_PORT` was set, and the `--no-restart` path sets it for a gateway the operator started: every `--no-restart` drill ended by SIGKILLing the gateway it had been told to reuse (or whatever else listened on those ports). The sweep now runs only after this run stopped a process group of its own. `restart_gateway` itself still stops a healthy gateway it finds (`stop_worktree_stack`) and starts the drill's own; the teardown stops that one too, whether or not another gateway was running first (it used to detach it, which left a replacement nobody owned running after every drill, 2026-12-09). The original process is not brought back. A caller that wants its gateway to outlive the run says so with `detach_gateway` (vm:check's A0).
  7. A STOPPING SIGNAL RUNS THE TEARDOWN. SIGTERM and SIGHUP end a Python process without running `finally`, so a drill stopped by the harness or a closed terminal left its gateway running. `exit_on_signals` turns them into `SystemExit(128 + signal)` for the drill's `main`, whose `finally` then stops what it started.
  5. STAYS OUT OF THE FAILURE REPORT. `drill_run env REDIACC_TOKEN=<token> REDIACC_MACHINE_SECRET=<secret> rdc ...` recorded the whole `env` line as the command, and every failed assertion printed it ("command : ...") to stderr, which in CI is a log: the account token and the machine secret landed there. `run_with` passes the variables through the child's environment and records only the command.
  6. `urllib`, NOT `curl` AND `node`. The API helpers, the port probe (`free_port`) and the offline shim (`Shim`, an in-process threaded TCP forwarder) no longer need curl, node or a generated `proxy.js`.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import os
import pathlib
import re
import shutil
import signal
import socket
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import weakref
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import https, resource_lock, terminal_question, terms_notice
from rediacc_ci.drills import wire
from rediacc_ci.ops import totp

if TYPE_CHECKING:
    import http.cookiejar
    from collections.abc import Iterator, Sequence

# The signals whose default action ends the process with no `finally` run; SIGINT already arrives as KeyboardInterrupt.
STOP_SIGNALS = (signal.SIGTERM, signal.SIGHUP)
GATEWAY_START_TIMEOUT = 300
# Health polls after `account stop` before the stack counts as still running.
STACK_STOP_POLLS = 10
GATEWAY_POLL_SECONDS = 2


def _colours(stream) -> tuple[str, str, str, str]:
    """GREEN, RED, YELLOW, NC: set only when the stream common.sh tests (stderr) is a terminal and NO_COLOR is unset."""
    try:
        tty = stream.isatty()
    except (AttributeError, ValueError):
        tty = False
    if tty and not os.environ.get("NO_COLOR"):
        return "\033[0;32m", "\033[0;31m", "\033[1;33m", "\033[0m"
    return "", "", "", ""


def running_ips(status_json: str) -> list[str]:
    """The `ip` of every VM whose status is `running` in `rdc ops status -o json` (the CLI envelope puts the array at `data.vms`; the bare renet shape is accepted too). `ops status` lists every CONFIGURED VM including absent ones, so the gate is on each entry's status, never on the array's length."""
    parsed = wire.parse(status_json)
    vms = wire.lookup(parsed, "data.vms")
    if not isinstance(vms, list):
        vms = wire.lookup(parsed, "vms")
    if not isinstance(vms, list):
        return []
    return [str(v.get("ip")) for v in vms if isinstance(v, dict) and v.get("status") == "running"]


LICENSE_ROOT = "/var/lib/rediacc/license"
_GUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


DRILL_RAW_READ = "REDIACC_DRILL_RAW_READ"


def raw_read_env(command: str) -> dict[str, str]:
    """The child environment that names `command` as a raw read the harness runs on purpose, for `rdc term connect -c`.

    The CLI refuses an agent's command that only wraps a read with a dedicated rdc command (`assertNotDedicatedWrapper`, packages/cli/src/utils/agent-guard.ts), and vm:check runs in an agent session.
    A step whose point is the raw read (V1.3: a repository session reaches its own daemon with `docker ps`; I1.4 and K2: container state no rdc command reports) passes this on that one call.
    The value is the sha256 hex of the exact command, so it names that command and nothing else (a stray or blanket export exempts nothing).
    It is a usability override like REDIACC_SKIP_FILE_WRITE_GUARD, not a security boundary: anyone can compute the digest, and the detector never refuses an opaque command anyway.
    A step whose read has a dedicated command uses that command instead (`rdc repo cat`, `rdc repo logs`)."""
    return {DRILL_RAW_READ: hashlib.sha256(command.encode()).hexdigest()}


def raw_read_argv(command: str) -> list[str]:
    """`env <marker>` for a runner that takes only an argv: the prefix of an `rdc term connect -c <command>` argv that names `command` as the raw read it runs on purpose (`raw_read_env`)."""
    return ["env", *("%s=%s" % kv for kv in raw_read_env(command).items())]


def strip_raw_read(argv: Sequence[str]) -> tuple[bool, list[str]]:
    """(marked, the argv without its `raw_read_argv` prefix). `marked` is True only when the prefix names the argv's own last word, the `-c` command; a prefix naming anything else raises ValueError, so a test's fake runner cannot pass a marker that would not exempt the command it carries."""
    argv = list(argv)
    if argv[:1] != ["env"]:
        return False, argv
    if argv[1:2] != raw_read_argv(argv[-1])[1:]:
        raise ValueError("the raw-read marker does not name the -c command: %r" % argv[:2])
    return True, argv[2:]


def is_repo_guid(value: str) -> bool:
    """True only for a lowercase UUID, the shape renet gives every repository."""
    return bool(_GUID.match(value))


def purge_license_state_script(guids: Sequence[str], renet: str = "renet") -> str:
    """The machine-side script that removes the installed licence state of repositories a drill created and has deleted: `<root>/repos/<guid>`, `<root>/datastores/*/repos/<guid>` and the blocked-backup marker `<root>/failed/<guid>.json`.

    WHY A DRILL HAS TO. renet keeps a repo's licence blobs after the repo is deleted (no code under private/renet/pkg/license removes a store entry), and `renet license renew` renews every blob in the store, so each deleted fixture left a blob that the next renewal tried, and failed, to renew (2026-10-20: 21 of 22 blobs on the ops worker belonged to vm:check forks deleted days earlier).

    PROOF BEFORE DELETION. A guid is purged only when `renet repository license-status --all-datastores`, renet's own enumeration of the repositories on every datastore, exits 0 and does not list it. A listed guid prints `KEPT <guid>` and the script exits 1; a failing enumeration purges nothing and exits 1. Each purged guid prints `PURGED <guid>`. Raises ValueError for anything that is not a lowercase UUID, so no caller can splice a path or a shell word in."""
    bad = [g for g in guids if not is_repo_guid(g)]
    if bad:
        raise ValueError("not a repository guid: %s" % ", ".join(repr(g) for g in bad))
    lines = [
        "set -u",
        "listed=$(sudo %s repository license-status --all-datastores --output json 2>/dev/null) "
        "|| { echo 'KEPT all: renet repository license-status failed, so nothing is proven dead'; exit 1; }"
        % renet,
        "fail=0",
    ]
    lines.extend(
        'case "$listed" in *\'"%(g)s"\'*) echo "KEPT %(g)s: renet still lists it"; fail=1 ;; '
        "*) sudo rm -rf %(root)s/repos/%(g)s %(root)s/datastores/*/repos/%(g)s %(root)s/failed/%(g)s.json "
        '&& echo "PURGED %(g)s" || { echo "KEPT %(g)s: rm failed"; fail=1; } ;; esac'
        % {"g": guid, "root": LICENSE_ROOT}
        for guid in guids
    )
    lines.append("exit $fail")
    return "\n".join(lines) + "\n"


def json_get(raw: str, path: str) -> str:
    """The field at `path` in the JSON text `raw`, stringified the way node's `String(v)` did.

    `""` for an absent field (and for null), `"<unparseable>"` when `raw` is not JSON. Paths are `a.b`, `a[0].b` and `a.length`-free; booleans print `true`/`false`.
    """
    try:
        value: object = json.loads(raw or "{}")
    except ValueError:
        return "<unparseable>"
    for key, index in re.findall(r"([A-Za-z0-9_$-]+)|\[(\d+)\]", path):
        if key:
            if not isinstance(value, dict) or key not in value:
                return ""
            value = value[key]
        else:
            if not isinstance(value, list) or int(index) >= len(value):
                return ""
            value = value[int(index)]
    if value is None:
        return ""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (dict, list)):
        return json.dumps(value, separators=(",", ":"))
    return str(value)


def md5(path: str | os.PathLike) -> str:
    """A content fingerprint, or the sentinel `absent`. A distinct sentinel, not an empty string: isolation assertions compare two fingerprints, and a vanished file must not read as unchanged."""
    p = pathlib.Path(path)
    if not p.is_file():
        return "absent"
    return hashlib.md5(p.read_bytes(), usedforsecurity=False).hexdigest()


def run_email(name: str) -> str:
    """A per-run drill identity, `drill-<name>-<seconds>-<pid>-<4 hex>@rediacc.io` (PLAN-push-decoupling.md D1.7).

    Seconds alone let two runs started in one second share a user, and a fixed address let two concurrent runs share one outright; the pid separates two processes in one second, and the random hex makes a collision between two runs in one process (a frozen clock in a test, or a reused pid) improbable: one in 65536 for the same second and pid, not impossible."""
    return "drill-%s-%d-%d-%s@rediacc.io" % (
        name,
        int(time.time()),
        os.getpid(),
        os.urandom(2).hex(),
    )


def free_port() -> int:
    """A TCP port that is free right now (bind to 0, read, close)."""
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


# Scopes the account refuses to mint for a session without 2FA (private/account/src/middleware/require-2fa.ts).
# Mirrors TWO_FACTOR_TOKEN_SCOPES in private/account/src/middleware/require-2fa.ts: the account refuses to mint a token with any of these unless the user has 2FA.
TWO_FACTOR_TOKEN_SCOPES = frozenset({"backup:manage", "backup:restore", "delegation:issue"})


class Shim:
    """An in-process TCP forwarder in front of the gateway.

    A config records the server URL it is bound to, and the dev gateway does not guarantee the same port twice, so the offline drills point their configs at this shim: going offline is stopping the shim, and a gateway that comes back elsewhere needs only `retarget`. The target port is re-read per connection.
    """

    def __init__(self, listen_port: int, target_port: int) -> None:
        self.listen_port = listen_port
        self.target_port = target_port
        self._server: socketserver.ThreadingTCPServer | None = None

    def start(self) -> None:
        shim = self

        class Handler(socketserver.BaseRequestHandler):
            def handle(self) -> None:
                try:
                    upstream = socket.create_connection(("127.0.0.1", shim.target_port), timeout=5)
                except OSError:
                    return
                _pipe_pair(self.request, upstream)

        socketserver.ThreadingTCPServer.allow_reuse_address = True
        self._server = socketserver.ThreadingTCPServer(("127.0.0.1", self.listen_port), Handler)
        self._server.daemon_threads = True
        threading.Thread(target=self._server.serve_forever, daemon=True).start()

    def stop(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()
            self._server = None


def _pipe_pair(a: socket.socket, b: socket.socket) -> None:
    def pump(src: socket.socket, dst: socket.socket) -> None:
        try:
            while data := src.recv(65536):
                dst.sendall(data)
        except OSError:
            pass
        finally:
            with contextlib.suppress(OSError):
                dst.shutdown(socket.SHUT_WR)

    t = threading.Thread(target=pump, args=(b, a), daemon=True)
    t.start()
    pump(a, b)
    t.join(timeout=5)
    a.close()
    b.close()


class Drill:
    """One drill run: work directory, captured command, assertion ledger, gateway and shim."""

    def __init__(
        self,
        name: str,
        selftest: bool = False,
        keep_work: bool | None = None,
        stdout=None,
    ) -> None:
        self.name = name
        self._original_env: dict[str, str] = dict(os.environ)
        self.selftest = selftest
        # The commit a receipt is pinned to (`--commit <sha>`); None records HEAD (backup_check_trigger.record_drill).
        self.commit: str | None = None
        self.keep_work = (
            bool(os.environ.get("DRILL_KEEP_WORK") == "1") if keep_work is None else keep_work
        )
        self.host = os.environ.get("DRILL_HOST") or "127.0.0.1"
        self.out = stdout if stdout is not None else sys.stdout
        self.root = paths.repo_root()
        self.work: pathlib.Path | None = None
        self.stdout_file: pathlib.Path | None = None
        self.stderr_file: pathlib.Path | None = None
        self.gateway_log: pathlib.Path | None = None
        # The log the CURRENT gateway writes: `gateway_log`, or the `log_path` its `restart_gateway` named.
        self.active_gateway_log: pathlib.Path | None = None
        self.gateway_proc: subprocess.Popen | None = None
        self.gateway_port_cached = ""
        # True once `restart_gateway` found a healthy gateway this run had not started and stopped it for the drill's own; a record for the run's output, the teardown stops the drill's gateway either way.
        self.gateway_preexisted = False
        self.shim: Shim | None = None
        self.shim_port = 0
        self.code = 0
        self.count = 0
        self.failures = 0
        self.rows: list[tuple[str, str, str]] = []
        self.last_cmd = ""
        self.started_at = 0
        self.twofa_used = False
        # Keyed by the jar object itself, weakly: an id() key could be reused by a later jar once the first was collected, and that jar would resolve to a stale email.
        self.session_emails: weakref.WeakKeyDictionary[http.cookiejar.CookieJar, str] = (
            weakref.WeakKeyDictionary()
        )
        self.extra_env: dict[str, str] = {}
        # The `fleet` resource lock while this drill drives the VMs (`hold_fleet`); released in teardown.
        self.fleet_lock: resource_lock.ResourceLock | None = None
        # Seconds the last `hold_fleet` waited for the lock: the license drill (`License.run_all`) re-checks the preflights it ran before the wait; other callers do not.
        self.fleet_waited = 0.0
        self.green, self.red, self.yellow, self.nc = _colours(sys.stderr)

    # ------------------------------------------------------------------ environment

    def cli_env(self) -> dict[str, str]:
        """The environment the commands under test run in: this process's, plus the drill's sandbox variables."""
        env = dict(os.environ)
        env.update(self.extra_env)
        return env

    def probe_env(self) -> dict[str, str]:
        """The environment of a fleet probe (`rdc ops status`) that runs before the sandbox exists: `cli_env` with a config home of its own under the work dir and no REDIACC_CONFIG. The probe reads no config, so the operator's default config (production-bound, possibly a remote config whose token cannot be renewed here) never decides whether the fleet is up, and the config the CLI auto-creates on startup lands in that home, never racing the drill's own `config init` (found live 2026-08-04 and 2026-11-27)."""
        if self.work is None:
            raise RuntimeError(
                "probe_env() before init(): the probe's config home lives under the work dir"
            )
        env = self.cli_env()
        home = self.work / "probe-home"
        home.mkdir(exist_ok=True)
        env["XDG_CONFIG_HOME"] = str(home)
        env.pop("REDIACC_CONFIG", None)
        return env

    def gateway_env(self) -> dict[str, str]:
        """The environment the dev gateway starts in: the one the drill itself was started with (Rule T 1)."""
        return dict(self._original_env)

    # ------------------------------------------------------------------ lifecycle

    def init(self) -> None:
        """Create the per-run work directory and print the header."""
        self.started_at = int(time.time())
        self.work = pathlib.Path(tempfile.mkdtemp(prefix="rediacc-drill-%s-" % self.name))
        self.stdout_file = self.work / "stdout.txt"
        self.stderr_file = self.work / "stderr.txt"
        self.gateway_log = self.work / "gateway.log"
        self.stdout_file.write_text("")
        self.stderr_file.write_text("")
        self._print("\n=== drill %s ===" % self.name)
        self._print("work dir : %s" % self.work)
        self._print(
            "selftest : %s\n" % ("ON (one planted failure expected)" if self.selftest else "off")
        )

    def hold_fleet(self, purpose: str) -> bool:
        """Take the `fleet` resource lock before the first VM command (PLAN-push-decoupling.md D1.5), held until teardown.

        The wait is `DRILL_FLEET_WAIT_S` seconds (default `resource_lock.DEFAULT_WAIT_S`). A drill vm:check itself runs finds its ancestor holding the lock and enters as nested. False, with the holder named on stderr, when the wait runs out: the caller stops before touching a machine."""
        if self.fleet_lock is not None:
            return True
        wait_s = float(os.environ.get("DRILL_FLEET_WAIT_S") or resource_lock.DEFAULT_WAIT_S)
        lock = resource_lock.ResourceLock("fleet")
        try:
            self.fleet_waited = lock.acquire("drill %s: %s" % (self.name, purpose), wait_s)
        except resource_lock.ResourceBusyError as exc:
            log.error("drill %s: the VM fleet is busy, so no VM command ran: %s" % (self.name, exc))
            return False
        self.fleet_lock = lock
        return True

    def release_fleet(self) -> None:
        if self.fleet_lock is not None:
            self.fleet_lock.release()
            self.fleet_lock = None

    def teardown(self) -> None:
        """Best-effort cleanup, every step reported if it fails: shim, gateway, work directory, then the fleet lock.

        The gateway stopped is the one this run started, also when `restart_gateway` replaced another (`gateway_preexisted`); a gateway handed over with `detach_gateway` is no longer this run's."""
        for label, action in (("shim", self.stop_shim), ("gateway", self.stop_gateway)):
            try:
                action()
            except Exception as exc:
                log.warn("teardown: stopping the %s failed: %s" % (label, exc))
        work = self.work
        if work and work.is_dir() and not self.keep_work:
            shutil.rmtree(work, ignore_errors=True)
        elif work:
            self._print("work dir kept: %s" % work)
        self.release_fleet()

    def _print(self, text: str = "") -> None:
        print(text, file=self.out)
        self.out.flush()

    def step(self, text: str) -> None:
        """A phase header, on stdout with the assertion stream."""
        self._print("\n-- %s" % text)

    def note(self, text: str) -> None:
        """An aside that is neither a phase nor an assertion."""
        self._print("   %s" % text)

    # ------------------------------------------------------------------ command execution

    def run(
        self, argv: list[str], env: dict[str, str] | None = None, stdin_text: str | None = None
    ) -> None:
        """Run a command with stdout and stderr captured to SEPARATE files; the exit code lands in `self.code`. Never aborts the drill.

        `stdin_text` is fed to the child's stdin, which is how a secret reaches a command (`rdc auth login --token -`) without entering its argv: every argument is readable through `ps` and `/proc/<pid>/cmdline` for the child's lifetime (worklist #773eccc5). Without it the child inherits this process's stdin, as before."""
        if self.stdout_file is None or self.stderr_file is None:
            raise RuntimeError("Drill.init() must run before Drill.run()")
        self.last_cmd = " ".join(argv)
        with self.stdout_file.open("wb") as out, self.stderr_file.open("wb") as err:
            try:
                self.code = subprocess.run(
                    argv,
                    stdout=out,
                    stderr=err,
                    env=env or self.cli_env(),
                    input=None if stdin_text is None else stdin_text.encode("utf-8"),
                    check=False,
                ).returncode
            except OSError as exc:
                err.write(("%s: %s\n" % (argv[0], exc.strerror or exc)).encode())
                self.code = 127

    def run_with(self, argv: list[str], *, stdin_text: str | None = None, **env: str) -> None:
        """`run` with per-command environment overrides (the bash `env K=V cmd ...`). The overrides are NOT part of `last_cmd`, so a token or password passed this way never reaches a failure report (Rule T: the bash printed the whole `env ...` line, secrets included)."""
        merged = self.cli_env()
        merged.update(env)
        self.run(argv, env=merged, stdin_text=stdin_text)

    def setup_run(
        self, argv: list[str], env: dict[str, str] | None = None, stdin_text: str | None = None
    ) -> None:
        """A SETUP command that must succeed: on failure both captured streams and the exit code are printed and the drill aborts with exit 2."""
        self.run(argv, env, stdin_text)
        if self.code != 0:
            log.error("setup command failed (exit %d): %s" % (self.code, self.last_cmd))
            log.error("--- captured stdout ---")
            sys.stderr.write(self.stdout_text())
            log.error("--- captured stderr ---")
            sys.stderr.write(self.stderr_text())
            raise SystemExit(2)

    def stdout_text(self) -> str:
        return self.stdout_file.read_text(errors="replace") if self.stdout_file else ""

    def stderr_text(self) -> str:
        return self.stderr_file.read_text(errors="replace") if self.stderr_file else ""

    # ------------------------------------------------------------------ assertions

    def _record(self, status: str, desc: str) -> None:
        self.count += 1
        self.rows.append(("%02d" % self.count, status, desc))
        if status == "PASS":
            self._print("  %02d  %sPASS%s  %s" % (self.count, self.green, self.nc, desc))
        else:
            self.failures += 1
            self._print("  %02d  %sFAIL%s  %s" % (self.count, self.red, self.nc, desc))

    def _fail(self, desc: str, *details: str) -> None:
        """Record a failure and dump the evidence to stderr, so a piped stdout stays a readable table."""
        self._record("FAIL", desc)
        err = sys.stderr
        err.write("\n--- assertion %02d FAILED: %s\n" % (self.count, desc))
        err.write("    command : %s\n" % (self.last_cmd or "<none>"))
        err.write("    exit    : %s\n" % self.code)
        for line in details:
            err.write("    %s\n" % line)
        for label, text in (("stdout", self.stdout_text()), ("stderr", self.stderr_text())):
            if text:
                err.write("    %s  |\n" % label)
                for line in text.splitlines()[-20:]:
                    err.write("    | %s\n" % line)
            else:
                err.write("    %s  | <empty>\n" % label)
        err.flush()

    def assert_exit(self, expected: int, desc: str) -> None:
        if str(self.code) == str(expected):
            self._record("PASS", desc)
        else:
            self._fail(desc, "expected exit %s, got %s" % (expected, self.code))

    def assert_stdout_contains(self, needle: str, desc: str) -> None:
        if needle in self.stdout_text():
            self._record("PASS", desc)
        else:
            self._fail(desc, "stdout does not contain: %s" % needle)

    def assert_stdout_not_contains(self, needle: str, desc: str) -> None:
        if needle in self.stdout_text():
            self._fail(desc, "stdout unexpectedly contains: %s" % needle)
        else:
            self._record("PASS", desc)

    def _stderr_has(self, needle: str) -> bool:
        """The CLI wraps stderr prose to the terminal width (80 columns when stderr is no TTY), so a sentence may span lines: match on whitespace-collapsed text, and on the raw text for a needle that itself spans lines."""
        text = self.stderr_text()
        if needle in text:
            return True
        # Interior whitespace runs collapse (the CLI hard-wraps); an edge space of the needle stays and needs a whitespace boundary (text start and end count as one).
        collapsed = " ".join(needle.split())
        if not collapsed:
            # A whitespace-only needle is one whitespace run after the collapse: any whitespace in the text matches it.
            return any(ch.isspace() for ch in text)
        lead = " " if needle[:1].isspace() else ""
        trail = " " if needle[-1:].isspace() else ""
        return lead + collapsed + trail in " " + " ".join(text.split()) + " "

    def assert_stderr_contains(self, needle: str, desc: str) -> None:
        if self._stderr_has(needle):
            self._record("PASS", desc)
        else:
            self._fail(desc, "stderr does not contain: %s" % needle)

    def assert_stderr_not_contains(self, needle: str, desc: str) -> None:
        if self._stderr_has(needle):
            self._fail(desc, "stderr unexpectedly contains: %s" % needle)
        else:
            self._record("PASS", desc)

    def assert_stdout_empty(self, desc: str) -> None:
        if self.stdout_text():
            self._fail(desc, "stdout is not empty")
        else:
            self._record("PASS", desc)

    def assert_stdout_json(self, path: str, expected: str, desc: str) -> None:
        actual = json_get(self.stdout_text(), path)
        if actual == expected:
            self._record("PASS", desc)
        else:
            self._fail(desc, 'd.%s: expected "%s", got "%s"' % (path, expected, actual))

    def assert_equal(self, expected: str, actual: str, desc: str) -> None:
        if expected == actual:
            self._record("PASS", desc)
        else:
            self._fail(desc, 'expected "%s", got "%s"' % (expected, actual))

    def assert_not_equal(self, unexpected: str, actual: str, desc: str) -> None:
        if unexpected != actual:
            self._record("PASS", desc)
        else:
            self._fail(desc, 'expected a value different from "%s"' % unexpected)

    def assert_file_exists(self, path: str | os.PathLike, desc: str) -> None:
        if pathlib.Path(path).is_file():
            self._record("PASS", desc)
        else:
            self._fail(desc, "file missing: %s" % path)

    def assert_file_absent(self, path: str | os.PathLike, desc: str) -> None:
        if pathlib.Path(path).exists():
            self._fail(desc, "file unexpectedly present: %s" % path)
        else:
            self._record("PASS", desc)

    def selftest_probe(self) -> None:
        """No-op unless `--selftest`; then plants exactly one assertion that cannot pass."""
        if not self.selftest:
            return
        self.step("selftest: planting one assertion that cannot pass")
        self.last_cmd = "<selftest control: no command>"
        self.assert_equal(
            "this-value-is-planted",
            "and-this-one-differs",
            "selftest control (planted failure: this drill MUST exit non-zero)",
        )

    # ------------------------------------------------------------------ summary

    def abort(self, reason: str) -> int:
        """Record the reason a run stopped before its assertions finished as a failure and print the table, so an aborted drill still ends in a summary line."""
        self._record("FAIL", reason)
        return self.summary()

    def summary(self) -> int:
        """Print the table and return the exit status: non-zero on any failure, and under selftest ALSO when nothing failed."""
        elapsed = int(time.time()) - self.started_at
        passed = self.count - self.failures
        self._print("\n=== drill %s summary ===" % self.name)
        self._print("  %-4s %-6s %s" % ("##", "RESULT", "ASSERTION"))
        for number, status, desc in self.rows:
            self._print("  %-4s %-6s %s" % (number, status, desc))
        self._print("  %s" % ("-" * 61))
        self._print(
            "  %d assertions: %d passed, %d failed  (%ds)"
            % (self.count, passed, self.failures, elapsed)
        )
        if self.selftest:
            if self.failures == 0:
                self._print(
                    "  %sSELFTEST DID NOT FIRE%s: a planted failure went unnoticed, so this"
                    % (self.red, self.nc)
                )
                self._print(
                    "  harness is not measuring anything. Fix the accounting before trusting a green run."
                )
                return 1
            self._print(
                "  %sselftest fired as designed%s (exit is non-zero on purpose)"
                % (self.green, self.nc)
            )
            return 1
        if self.failures > 0:
            self._print("  %sdrill %s FAILED%s" % (self.red, self.name, self.nc))
            return 1
        if self.count == 0:
            # A run that asserted nothing is not a pass: a declared skip exits 0, but must not print the word a dashboard greps for.
            self._print(
                "  %sdrill %s SKIPPED%s (0 assertions ran, so nothing was proven)"
                % (self.yellow, self.name, self.nc)
            )
            return 0
        self._print("  %sdrill %s PASSED%s" % (self.green, self.name, self.nc))
        return 0

    # ------------------------------------------------------------------ dev gateway

    def gateway_port(self) -> str:
        """The CURRENT port, re-read from `.account-state` every call; empty when there is none."""
        state = self.root / ".account-state"
        try:
            lines = state.read_text(errors="replace").splitlines()
        except OSError:
            return ""
        # The LAST line wins, as in rdc.sh (`grep ... | tail -1`), so a minted token and the dev config always name the same gateway.
        ports = [ln.split("=", 1)[1] for ln in lines if ln.startswith("gateway_port=")]
        return ports[-1] if ports else ""

    def _health(self, port: str | int, timeout: float = 2.0) -> bool:
        try:
            with https.urlopen(
                "http://127.0.0.1:%s/health" % port, timeout=timeout, http="loopback"
            ) as r:
                return 200 <= r.status < 300
        except (OSError, urllib.error.URLError, ValueError):
            return False

    def gateway_alive(self) -> bool:
        port = self.gateway_port()
        return bool(port) and self._health(port)

    def restart_gateway(self, log_path: pathlib.Path | None = None) -> None:
        """Stop what this run started and start a fresh `./run.sh account dev`, waiting until it is healthy.

        `log_path` puts THIS start's log there instead of in the work directory, so the log of a gateway that outlives the run (`detach_gateway`) survives the teardown. It applies to this call only: `gateway_log` (the work-directory default) is left as it was, so a later bare `restart_gateway()` logs to the work directory again (review a0dabc98.2). Its parent directory is created, and the log opened, BEFORE the running gateway is stopped, so an unwritable path fails with the old gateway still up (review a0dabc98.3).
        """
        self.step(
            "Restarting the dev gateway (tsx does not hot-reload, so a long-running gateway serves stale server code)"
        )
        target = pathlib.Path(log_path) if log_path is not None else self.gateway_log
        if target is None:
            raise RuntimeError("self.gateway_log is not set")
        target.parent.mkdir(parents=True, exist_ok=True)
        # Append mode: opening is the writability check, and nothing is truncated while the old gateway may still write to this same file.
        log_file = target.open("ab")
        self.active_gateway_log = target
        # Only a gateway this run did not start counts: a second restart would see the drill's own.
        if self.gateway_proc is None and self.gateway_alive():
            self.gateway_preexisted = True
        self.stop_gateway()
        self.stop_worktree_stack()
        log_file.truncate(0)
        started = int(time.time())
        # Its own process group (setsid): the tsx child must not survive a kill of the run.sh wrapper and keep the port bound.
        with log_file:
            self.gateway_proc = subprocess.Popen(
                [str(self.root / "run.sh"), "account", "dev"],
                stdout=log_file,
                stderr=subprocess.STDOUT,
                env=self.gateway_env(),
                start_new_session=True,
            )
        self.note("gateway log: %s" % self.active_gateway_log)
        self.wait_gateway_started(started)

    def stop_worktree_stack(self) -> None:
        """Stop a dev stack this worktree already runs that this run did not start, so the start below is fresh.

        `./run.sh account dev` reuses a live stack for the worktree (d681d61c2), which would hand this restart the stale server code it exists to replace. Only a recorded stack that answers health is stopped, through the documented `./run.sh account stop`; with no state file, or none healthy, nothing runs.
        """
        if not (self.root / ".account-state").is_file() or not self.gateway_alive():
            return
        outcome = "no answer"
        try:
            proc = subprocess.run(
                [str(self.root / "run.sh"), "account", "stop"],
                env=self.gateway_env(),
                capture_output=True,
                text=True,
                timeout=120,
                check=False,
            )
            outcome = "exit %d: %s" % (proc.returncode, (proc.stdout + proc.stderr).strip()[-300:])
        except (subprocess.TimeoutExpired, OSError) as exc:
            outcome = "%s: %s" % (type(exc).__name__, exc)
        # The stop is confirmed, not assumed: a stack still answering health would be reused by `account dev` and the drill would verify stale server code.
        for _ in range(STACK_STOP_POLLS):
            if not self.gateway_alive():
                return
            time.sleep(GATEWAY_POLL_SECONDS)
        if not self.gateway_alive():
            return
        raise GatewayError(
            "`./run.sh account stop` did not stop the worktree's dev stack (%s); it is still answering health, so a restart would reuse its stale server code"
            % outcome
        )

    def wait_gateway_started(self, since: int) -> None:
        """Wait for a state file NEWER than `since` (account_dev writes `started=` last), then for /health."""
        waited = 0
        while waited < GATEWAY_START_TIMEOUT:
            state = self.root / ".account-state"
            started = ""
            if state.is_file():
                for line in state.read_text(errors="replace").splitlines():
                    if line.startswith("started="):
                        started = line.split("=", 1)[1]
            if started.isdigit() and int(started) >= since and self.gateway_alive():
                self.gateway_port_cached = self.gateway_port()
                self.note(
                    "gateway healthy on port %s after %ds" % (self.gateway_port_cached, waited)
                )
                return
            if self.gateway_proc is not None and self.gateway_proc.poll() is not None:
                log.error(
                    "The dev gateway exited during startup. Last 40 lines of %s:"
                    % self.active_gateway_log
                )
                self._tail_gateway_log()
                raise GatewayError("the dev gateway exited during startup")
            time.sleep(GATEWAY_POLL_SECONDS)
            waited += GATEWAY_POLL_SECONDS
        log.error(
            "Dev gateway did not become healthy within %ds. Last 40 lines of %s:"
            % (waited, self.active_gateway_log)
        )
        self._tail_gateway_log()
        raise GatewayError("the dev gateway did not become healthy")

    def _tail_gateway_log(self) -> None:
        """Keep and show the logs of a gateway that failed to start.

        The work directory is deleted at teardown, so the gateway log is copied to `.ci/cache/drills/<drill>-<time>/` first. `run.sh account dev` only says that a server "failed to start": the cause (an Astro content-sync error, a Vite config error) is in `.account-logs/*.log`, so those are copied beside it and each tail is printed.
        """
        current = self.active_gateway_log or self.gateway_log
        sources = [current] if current else []
        logs_dir = self.root / ".account-logs"
        if logs_dir.is_dir():
            sources.extend(sorted(logs_dir.glob("*.log")))
        kept = self.root / ".ci/cache/drills" / ("%s-%d" % (self.name, int(time.time())))
        for src in sources:
            if not src.is_file():
                continue
            if src is not current:
                sys.stderr.write("--- last 40 lines of %s:\n" % src)
            for line in src.read_text(errors="replace").splitlines()[-40:]:
                sys.stderr.write(line + "\n")
            try:
                kept.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src, kept / src.name)
            except OSError as exc:
                sys.stderr.write("could not keep %s: %s\n" % (src, exc))
        if kept.is_dir():
            sys.stderr.write("gateway logs kept in %s\n" % kept)

    def stop_gateway(self) -> None:
        """Stop the gateway this run started, and only that one: its process group, then a port sweep for survivors of THAT group.

        A gateway this run merely reused (`--no-restart`) is never touched: the sweep runs only after this run stopped a process group of its own.
        """
        port = self.gateway_port_cached
        proc = self.gateway_proc
        if proc is None:
            return
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(proc.pid, signal.SIGTERM)
        with contextlib.suppress(subprocess.TimeoutExpired):
            proc.wait(timeout=15)
        with contextlib.suppress(ProcessLookupError, PermissionError):
            os.killpg(proc.pid, signal.SIGKILL)
        with contextlib.suppress(subprocess.TimeoutExpired):
            proc.wait(timeout=5)
        self.gateway_proc = None
        if port.isdigit() and shutil.which("lsof"):
            for offset in (0, 1, 2):
                listed = subprocess.run(
                    ["lsof", "-ti:%d" % (int(port) + offset)],
                    capture_output=True,
                    text=True,
                    check=False,
                )
                for pid in listed.stdout.split():
                    with contextlib.suppress(ProcessLookupError, PermissionError, ValueError):
                        os.kill(int(pid), signal.SIGKILL)

    def detach_gateway(self) -> None:
        """Hand the gateway this run started over to whoever runs next: forget the process group without stopping it, so `teardown` leaves it running and its port bound."""
        self.gateway_proc = None

    def wait_gateway_down(self) -> None:
        """Wait for the recorded port to stop answering, so the offline leg cannot race a draining socket."""
        for _ in range(30):
            if not self.gateway_alive():
                return
            time.sleep(1)
        log.error("Gateway port %s still answering after 30s" % (self.gateway_port_cached or "?"))
        raise GatewayError("the gateway kept answering")

    # ------------------------------------------------------------------ offline shim

    def shim_url(self) -> str:
        return "http://127.0.0.1:%d" % self.shim_port

    def retarget_shim(self) -> None:
        if self.shim is not None:
            self.shim.target_port = int(self.gateway_port())

    def start_shim(self) -> None:
        """Start (or restart) the shim on its stable port."""
        if not self.shim_port:
            self.shim_port = free_port()
        self.stop_shim()
        self.shim = Shim(self.shim_port, int(self.gateway_port()))
        self.shim.start()
        for _ in range(20):
            if self._health(self.shim_port):
                self.note(
                    "offline shim listening on %s -> gateway :%s"
                    % (self.shim_url(), self.gateway_port())
                )
                return
            time.sleep(1)
        log.error("Offline shim did not come up on port %d" % self.shim_port)
        raise GatewayError("the offline shim did not come up")

    def stop_shim(self) -> None:
        """Take the shim down; connections are then refused, the shape of "server unreachable"."""
        if self.shim is not None:
            self.shim.stop()
            self.shim = None

    # ------------------------------------------------------------------ account server

    def api_base(self) -> str:
        return "http://%s:%s/account/api/v1" % (self.host, self.gateway_port())

    def server_url(self) -> str:
        return "http://%s:%s" % (self.host, self.gateway_port())

    def api_post(
        self, path: str, body: dict | str, jar: http.cookiejar.CookieJar | None = None
    ) -> str:
        """POST JSON and return the response body. A transport failure raises; an HTTP error status does NOT, because the account server puts its reason in the body."""
        data = (body if isinstance(body, str) else json.dumps(body)).encode()
        return self._request("POST", self.api_base() + path, data, jar)

    def account_call(
        self,
        method: str,
        path: str,
        body: dict,
        jar: http.cookiejar.CookieJar | None,
        token: str = "",
    ) -> tuple[int, str]:
        """One JSON call to the account server, as the session of `jar` or with an API `token`: the status and the body."""
        return self._request_status(
            method, self.api_base() + path, json.dumps(body).encode(), jar, token
        )

    def _request(
        self,
        method: str,
        url: str,
        data: bytes | None,
        jar: http.cookiejar.CookieJar | None,
    ) -> str:
        return self._request_status(method, url, data, jar)[1]

    def _request_status(
        self,
        method: str,
        url: str,
        data: bytes | None,
        jar: http.cookiejar.CookieJar | None,
        token: str = "",
    ) -> tuple[int, str]:
        handlers: list[urllib.request.BaseHandler] = []
        if jar is not None:
            handlers.append(urllib.request.HTTPCookieProcessor(jar))
        opener = https.build_opener(*handlers, http="any")
        request = https.build_request(url, data=data, method=method, http="any")
        if data is not None:
            request.add_header("Content-Type", "application/json")
        if token:
            request.add_header("Authorization", "Bearer %s" % token)
        try:
            with opener.open(request, timeout=30) as response:
                return response.status, response.read().decode(errors="replace")
        except urllib.error.HTTPError as exc:
            with exc:
                return exc.code, exc.read().decode(errors="replace")

    def account_ensure_login(self, email: str, password: str) -> None:
        """Mint (or repoint) a dev login with a password the drill chooses; the banner's passwords rotate on every restart."""
        self.api_post("/test/ensure-login", {"email": email, "password": password})

    def account_ensure_subscription(
        self, email: str, plan: str, max_activations: int | None = None
    ) -> None:
        """Seed a subscription. A SEEDING lever only: it deletes the customer's existing subscriptions, so calling it mid-drill orphans every licence issued under the old one."""
        body: dict = {"email": email, "planCode": plan}
        if max_activations is not None:
            body["maxActivations"] = max_activations
        self.api_post("/test/ensure-subscription", body)

    def account_totp_code(self, email: str) -> str:
        """A code of the account's authenticator app that was not spent yet, from the dev-only `/test/totp-code`; empty when there is none."""
        query = urllib.parse.urlencode({"email": email})
        url = "%s/test/totp-code?%s" % (self.api_base(), query)
        status, body = self._request_status("GET", url, None, None)
        if status == 429:
            # Each login spends one 30 s step and the seam hands out at most the current and the next, so a third login inside a window is refused until the window turns. Wait it out and ask once more.
            time.sleep(30 - (time.time() % 30) + 1)
            status, body = self._request_status("GET", url, None, None)
        return json_get(body, "code")

    def account_session(self, email: str, password: str, jar: http.cookiejar.CookieJar) -> bool:
        """The headless auth chain: login, and when TOTP is enabled complete the challenge from the dev-only `/test/totp-code`. Sets `twofa_used`."""
        self.twofa_used = False
        self.session_emails[jar] = email
        body = self.api_post("/auth/login", {"email": email, "password": password}, jar)
        challenge = json_get(body, "challengeToken")
        if challenge:
            self.twofa_used = True
            code = self.account_totp_code(email)
            if not code:
                log.error("No TOTP code for %s (is the config store seeded?)" % email)
                return False
            body = self.api_post(
                "/auth/2fa/verify", {"challengeToken": challenge, "code": code}, jar
            )
        if not json_get(body, "user.id"):
            log.error("Headless login failed for %s: %s" % (email, body))
            return False
        self.account_accept_terms(jar)
        return True

    def account_accept_terms(self, jar: http.cookiejar.CookieJar) -> bool:
        """Accept the current Terms for the logged-in drill account, as the portal checkbox does. Returns True when it accepted, False when the account already satisfied them. The account gates every `/portal` route behind the Terms (403 TERMS_ACCEPTANCE_REQUIRED), and a drill account is a throwaway that has never seen them. A status or accept answer that is not the documented shape raises by name instead of being swallowed."""
        raw = self._request("GET", self.api_base() + "/portal/terms", None, jar)
        status = json_obj(raw)
        if not isinstance(status.get("satisfied"), bool):
            raise GatewayError("the Terms status read was refused: %s" % raw[:300])
        if status["satisfied"]:
            return False
        current = status.get("current")
        if not isinstance(current, dict) or not current.get("version") or not current.get("sha256"):
            raise GatewayError("the Terms status names no current version: %s" % raw[:300])
        answer = self.api_post(
            "/portal/terms/accept",
            terms_notice.accept_body(status),
            jar,
        )
        if json_obj(answer).get("accepted") is not True:
            raise GatewayError("the Terms acceptance was refused: %s" % answer[:300])
        self.note("accepted Terms %s for the drill account" % current["version"])
        return True

    def account_subscription_id(self, jar: http.cookiejar.CookieJar) -> str:
        return json_get(
            self._request("GET", self.api_base() + "/portal/subscription", None, jar), "id"
        )

    def _elevate(self, email: str) -> None:
        """The dev-only elevation of `email`'s session; a refused or unreadable answer raises here, at the step, instead of surfacing later as an unrelated 403."""
        answer = json_obj(self.api_post("/test/elevate", {"email": email}))
        if answer.get("elevated") is not True:
            raise GatewayError("the /test/elevate step was refused: %s" % json.dumps(answer)[:300])

    def account_ensure_two_factor(self, jar: http.cookiejar.CookieJar, email: str) -> bool:
        """Enrol TOTP 2FA for the logged-in drill account the way a user does: setup returns a secret, enable verifies a code computed from it. Returns True when it enrolled, False when the account already had 2FA. The account refuses to mint a token with backup-storage scopes without it, and that refusal stays in force. Setup and enable need an elevated session, which the dev-only `/test/elevate` grants. A refused step raises by name."""
        status = json_obj(self._request("GET", self.api_base() + "/auth/2fa/status", None, jar))
        if not isinstance(status.get("enabled"), bool):
            raise GatewayError("the 2FA status read was refused: %s" % json.dumps(status)[:300])
        if status["enabled"]:
            return False
        self._elevate(email)
        setup = json_obj(self.api_post("/auth/2fa/setup", {}, jar))
        secret = setup.get("secret")
        if not isinstance(secret, str) or not secret:
            raise GatewayError("the 2FA setup was refused: %s" % json.dumps(setup)[:300])
        answer = json_obj(self.api_post("/auth/2fa/enable", {"code": totp.code(secret)}, jar))
        if answer.get("enabled") is not True:
            raise GatewayError("the 2FA enable was refused: %s" % json.dumps(answer)[:300])
        self.note("enrolled 2FA for the drill account %s" % email)
        return True

    def session_email(self, jar: http.cookiejar.CookieJar, what: str) -> str:
        """The account `jar` is logged in as; a jar without a session raises, and names what needed it."""
        email = self.session_emails.get(jar)
        if not email:
            raise GatewayError("%s needs a jar that account_session logged in" % what)
        return email

    def account_terminal_question_off(self, jar: http.cookiejar.CookieJar) -> None:
        """Turn the terminal's passkey question off for the organization of the account `jar` is logged in as: a drill runs gated commands on a vault config with nobody at a terminal. A refused step raises by name."""

        def call(method: str, path: str, body: dict | None) -> tuple[int, str]:
            data = None if body is None else json.dumps(body).encode()
            return self._request_status(method, self.api_base() + path, data, jar)

        email = self.session_email(jar, "turning the terminal's passkey question off")
        try:
            changed = terminal_question.turn_off(call, email)
        except terminal_question.QuestionError as exc:
            raise GatewayError(str(exc)) from None
        if changed:
            self.note("turned the terminal's passkey question off for the drill organization")

    def account_mint_token(
        self, jar: http.cookiejar.CookieJar, subscription_id: str, name: str, scopes: list[str]
    ) -> str:
        """Mint an API token and return it; an empty answer raises. A token with a backup-storage scope first enrols 2FA for the session's account (idempotent), because the account requires it."""
        if TWO_FACTOR_TOKEN_SCOPES.intersection(scopes):
            self.account_ensure_two_factor(jar, self.session_email(jar, "a backup-scope token"))
        body = self.api_post(
            "/api-tokens",
            {"subscriptionId": subscription_id, "name": name, "scopes": scopes},
            jar,
        )
        token = json_get(body, "token")
        if not token:
            log.error("API token mint failed: %s" % body)
            raise GatewayError("API token mint failed")
        return token

    def account_admin_session(
        self, email: str, password: str, jar: http.cookiejar.CookieJar
    ) -> bool:
        """A root session with an elevated window, which the admin subscription routes require. Elevation is per session and `/test/elevate` plants it only on sessions that exist, so the login comes first."""
        self.api_post("/test/promote-admin", {"email": email})
        if not self.account_session(email, password, jar):
            return False
        self._elevate(email)
        return True

    def account_patch_subscription(
        self, jar: http.cookiejar.CookieJar, subscription_id: str, patch: dict
    ) -> str:
        """PUT the patch and return the body; a non-2xx answer raises here instead of passing a planted control vacuously."""
        status, body = self._request_status(
            "PUT",
            "%s/admin/subscriptions/%s" % (self.api_base(), subscription_id),
            json.dumps(patch).encode(),
            jar,
        )
        if not 200 <= status < 300:
            raise GatewayError(
                "the admin subscription patch was refused (%d): %s" % (status, body[:300])
            )
        return body


def json_obj(text: str) -> dict:
    """The body as a JSON object; anything else is an empty one."""
    try:
        value = json.loads(text)
    except ValueError:
        return {}
    return value if isinstance(value, dict) else {}


@contextlib.contextmanager
def exit_on_signals() -> Iterator[None]:
    """Turn SIGTERM and SIGHUP into `SystemExit(128 + signal)` while the block runs, so the `finally` blocks and `Drill.teardown` of a stopped drill run (Rule T 7).

    A second signal during the unwinding is ignored: it must not cut the teardown short. The previous handlers are restored on exit. Off the main thread nothing is installed (Python allows handlers there only)."""
    if threading.current_thread() is not threading.main_thread():
        yield
        return
    seen: list[int] = []

    def handler(signum: int, _frame: object) -> None:
        if seen:
            return
        seen.append(signum)
        raise SystemExit(128 + signum)

    previous = {sig: signal.signal(sig, handler) for sig in STOP_SIGNALS}
    try:
        yield
    finally:
        for sig, old in previous.items():
            signal.signal(sig, old)


class GatewayError(RuntimeError):
    """The dev gateway (or something this run needed from it) could not be brought up."""


def parse_common_args(argv: list[str]) -> tuple[bool, bool, list[str]]:
    """Consume the flags every drill shares: returns (selftest, keep_work, remaining arguments)."""
    selftest = False
    keep_work = os.environ.get("DRILL_KEEP_WORK") == "1"
    rest: list[str] = []
    for arg in argv:
        if arg == "--selftest":
            selftest = True
        elif arg == "--keep-work":
            keep_work = True
        else:
            rest.append(arg)
    return selftest, keep_work, rest
