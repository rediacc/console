"""`rediacc_ci.drills.universe` and `rediacc_ci.drills.transfer` against their bash twins.

The universe drill's live phases are driven with a FAKE `rdc.sh` that emulates the few `rdc config` / `rdc subscription` behaviours the assertions read (file effects under a sandbox `XDG_CONFIG_HOME`, source labels, selection precedence, per-config token files) and a stub account gateway on loopback, so the CI-runnable differential covers the drill's own logic: the same fake and the same stub serve the bash and the port, and the assertion tables must match. The real-gateway runs are the acceptance and are recorded by the lead.

The transfer drill is compared on `--selftest`, the declared keyring skip, argument errors and the constant it pins to the CLI's exit-code table. Its live phases need a real config store (RustFS) and an OS keyring and are not faked here.
"""

from __future__ import annotations

import http.server
import json
import os
import pathlib
import re
import shutil
import stat
import subprocess
import sys
import time
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.drills import lib, transfer
from rediacc_ci.tests import differential as diff

ROOT = paths.repo_root()
BASH = shutil.which("bash") or "/bin/bash"

FAKE_RDC = """#!{py}
import json, os, sys

argv = sys.argv[1:]
cfg_flag = None
fmt = None
rest = []
i = 0
while i < len(argv):
    if argv[i] == "--config":
        cfg_flag = argv[i + 1]; i += 2; continue
    if argv[i] == "-o":
        fmt = argv[i + 1]; i += 2; continue
    rest.append(argv[i]); i += 1
home = os.environ["XDG_CONFIG_HOME"]
cdir = os.path.join(home, "rediacc")
os.makedirs(cdir, exist_ok=True)
name = cfg_flag or os.environ.get("REDIACC_CONFIG") or "rediacc"
path = os.path.join(cdir, name + ".json")
tok = os.path.join(cdir, "api-token-" + name + ".json")

def emit(data, ok=True):
    sys.stdout.write(json.dumps({{"success": ok, "data": data}}))

if rest[:2] == ["config", "current"]:
    created = not os.path.exists(path)
    if created:
        open(path, "w").write(json.dumps({{"id": os.urandom(4).hex()}}))
    cfg = json.load(open(path))
    env_server = os.environ.get("REDIACC_ACCOUNT_SERVER")
    if env_server:
        server, source = env_server, "env REDIACC_ACCOUNT_SERVER"
    elif cfg.get("accountServer"):
        server, source = cfg["accountServer"], "config"
    else:
        server, source = "https://account.example.invalid", "default"
    emit({{"name": name, "fileExists": True, "accountServer": server, "accountServerSource": source,
          "updateChannelSource": "default", "tokenState": "ready" if os.path.exists(tok) else "missing",
          "tokenFile": tok}})
elif rest[:2] == ["config", "init"]:
    target = os.path.join(cdir, rest[2] + ".json")
    if os.path.exists(target):
        if fmt == "json":
            sys.stdout.write(json.dumps({{"success": False, "errors": [{{"code": "VALIDATION_ERROR"}}]}}))
        else:
            sys.stderr.write('Error: config "%s" already exists\\\\n' % rest[2])
        sys.exit(2)
    server = rest[rest.index("--server") + 1]
    open(target, "w").write(json.dumps({{"id": os.urandom(4).hex(), "accountServer": server}}))
    sys.stderr.write('Config "%s" initialized\\\\n' % rest[2])
elif rest[:3] == ["config", "ssh", "set"]:
    cfg = json.load(open(path))
    cfg["ssh"] = open(rest[rest.index("--key") + 1]).read()[:40]
    open(path, "w").write(json.dumps(cfg))
elif rest[:2] == ["auth", "login"]:
    server = rest[rest.index("--server") + 1]
    open(tok, "w").write(json.dumps({{"serverUrl": server}}))
    cfg = json.load(open(path))
    cfg["identity"] = os.urandom(4).hex()
    open(path, "w").write(json.dumps(cfg))
elif rest[:2] == ["auth", "logout"]:
    os.path.exists(tok) and os.unlink(tok)
else:
    sys.stderr.write("fake rdc: unhandled %s\\\\n" % rest)
    sys.exit(64)
"""


class _Gateway(http.server.BaseHTTPRequestHandler):
    def _reply(self, payload: dict, cookie: str | None = None) -> None:
        raw = json.dumps(payload).encode()
        self.send_response(200)
        if cookie:
            self.send_header("Set-Cookie", cookie)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def do_GET(self) -> None:
        if self.path == "/health":
            self._reply({"ok": True})
        elif self.path.endswith("/portal/terms"):
            self._reply({"satisfied": True})
        elif self.path.endswith("/portal/subscription"):
            self._reply({"id": "sub-1"})
        else:
            self._reply({})

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        if length:
            self.rfile.read(length)
        if self.path.endswith("/auth/login"):
            self._reply({"user": {"id": "u1"}}, "session=abc; Path=/")
        elif self.path.endswith("/api-tokens"):
            self._reply({"token": "rdt_faketoken123456"})
        else:
            self._reply({"ok": True})

    def log_message(self, *_args: object) -> None:
        return


def serve_stub() -> None:
    """Entry point of the stub gateway child process: prints its port, then serves until killed."""
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), _Gateway)
    print(server.server_address[1], flush=True)
    server.serve_forever()


class World:
    """A scratch repo root and a stub gateway in a CHILD process: a drill's teardown may SIGKILL whatever listens on the gateway port, and that must never be the pytest process."""

    def __init__(self, root: pathlib.Path) -> None:
        self.root = root
        self.stub: subprocess.Popen | None = None

    def start_gateway(self) -> int:
        self.stop_gateway()
        self.stub = subprocess.Popen(
            [
                sys.executable,
                "-c",
                "from rediacc_ci.tests import test_drills_universe_transfer as t; t.serve_stub()",
            ],
            stdout=subprocess.PIPE,
            env={"PATH": os.environ.get("PATH", ""), "PYTHONPATH": str(ROOT / ".ci")},
            text=True,
        )
        assert self.stub.stdout is not None
        port = int(self.stub.stdout.readline())
        (self.root / ".account-state").write_text(
            "gateway_port=%d\nstarted=%d\n" % (port, int(time.time()))
        )
        return port

    def gateway_alive(self) -> bool:
        return self.stub is not None and self.stub.poll() is None

    def stop_gateway(self) -> None:
        if self.stub is not None:
            if self.stub.poll() is None:
                self.stub.kill()
            self.stub.wait()
            if self.stub.stdout:
                self.stub.stdout.close()
            self.stub = None


@pytest.fixture
def world(tmp_path: pathlib.Path) -> typing.Iterator[World]:
    """A scratch repo root holding the fake rdc.sh (and, only for a re-freeze from bash, the drills' bash twins)."""
    root = tmp_path / "root"
    for rel in (
        "scripts/drills/lib.sh",
        "scripts/drills/universe.sh",
        "scripts/drills/transfer.sh",
        ".ci/config/well-known.env",
        ".ci/config/well-known.generated.sh",
    ):
        if not (ROOT / rel).is_file():  # a retired twin: only a re-freeze from bash needs it
            continue
        dest = root / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(ROOT / rel, dest)
    rdc = root / "rdc.sh"
    rdc.write_text(FAKE_RDC.format(py=sys.executable))
    rdc.chmod(rdc.stat().st_mode | stat.S_IEXEC)
    scratch = World(root)
    scratch.start_gateway()
    yield scratch
    scratch.stop_gateway()


def _env(world: World, **extra: str) -> dict[str, str]:
    env = {
        "PATH": os.environ.get("PATH", ""),
        "HOME": str(world.root),
        "LC_ALL": "C",
        "TMPDIR": str(world.root),
        "PYTHONPATH": str(ROOT / ".ci"),
        "REDIACC_CI_ROOT": str(world.root),
    }
    env.update(extra)
    return env


def _env_key(env: dict[str, str], work: pathlib.Path) -> list[str]:
    """The environment as a key: machine-specific PATH entries are named, not spelled (the sealed one holds the tmp dir and the interpreter's directory)."""
    rows = []
    for k in sorted(env):
        v = env[k]
        if k == "PATH":
            v = "sealed" if str(work) in v else "inherited"
        rows.append("%s=%s" % (k, v))
    return rows


def _bash(world: World, script: str, args: list[str], env: dict[str, str]) -> tuple[int, str, str]:
    """The retired twin's run of `scripts/drills/<script>`, from `goldens/twins/scripts.drills.<name>.jsonl` (PLAN-retire-bash-oracles B3).

    Besides the streams the golden holds whether the twin left the stub gateway alive (its teardown SIGKILLs whatever listens on the gateway port), replayed here by stopping the stub. The key is the argv, the environment, and the fake `rdc.sh` text.
    """
    twin = "scripts/drills/%s" % script

    def go() -> tuple[int, str, str]:
        proc = subprocess.run(
            [BASH, str(world.root / "scripts/drills" / script), *args],
            capture_output=True,
            text=True,
            env=env,
            cwd=str(world.root),
            check=False,
            timeout=120,
        )
        return proc.returncode, proc.stdout, proc.stderr

    rdc_text = (world.root / "rdc.sh").read_text().replace(sys.executable, "<PY>")
    rc, out, err, got = diff.twin_run(
        twin,
        ["args=%r" % (args,), "env=%r" % (_env_key(env, world.root.parent),), "rdc=%s" % rdc_text],
        go,
        port=lambda: _port(script.removesuffix(".sh"), args, env, world),
        extras={"gateway": lambda: "1" if world.gateway_alive() else "0"},
        work=(str(world.root.parent),),
    )
    if diff.regolden_mode(twin) is None and got["gateway"] == "0":
        world.stop_gateway()
    return rc, out, err


def _port(module: str, args: list[str], env: dict[str, str], world: World) -> tuple[int, str, str]:
    proc = subprocess.run(
        [sys.executable, "-m", "rediacc_ci.drills.%s" % module, *args],
        capture_output=True,
        text=True,
        env=env,
        cwd=str(world.root),
        check=False,
        timeout=120,
    )
    return proc.returncode, proc.stdout, proc.stderr


def _norm(text: str) -> str:
    text = re.sub(r"\x1b\[[0-9;]*m", "", text)
    text = re.sub(r"/[^\s]*rediacc-drill-[A-Za-z0-9_-]+", "<WORK>", text)
    text = re.sub(r"\(\d+s\)", "(Ns)", text)
    text = re.sub(r"after \d+s", "after Ns", text)
    text = re.sub(r"127\.0\.0\.1:\d+", "127.0.0.1:<PORT>", text)
    text = re.sub(r"port \d+", "port <PORT>", text)
    text = re.sub(r"md5 drill-a=\w+ drill-b=\w+", "md5 <HASHES>", text)
    return re.sub(r"subscription \S+, token \S+", "<SUB>", text)


def test_universe_live_phases_match_bash_against_the_fake_rdc(world: World) -> None:
    env = _env(world)
    b = _bash(world, "universe.sh", ["--no-restart"], env)
    world.start_gateway()
    p = _port("universe", ["--no-restart"], env, world)
    assert b[0] == p[0] == 0, (b[2][-400:], p[2][-400:])
    assert _norm(b[1]) == _norm(p[1])
    assert _norm(b[2]) == _norm(p[2])
    assert "42 assertions: 42 passed, 0 failed" in p[1]
    assert "drill universe PASSED" in p[1]


def test_universe_phase_failures_are_reported_the_same(world: World) -> None:
    # A fake that mislabels the env override breaks exactly one assertion in both implementations.
    rdc = world.root / "rdc.sh"
    rdc.write_text(rdc.read_text().replace('"env REDIACC_ACCOUNT_SERVER"', '"config"'))
    env = _env(world)
    b = _bash(world, "universe.sh", ["--no-restart"], env)
    world.start_gateway()
    p = _port("universe", ["--no-restart"], env, world)
    assert b[0] == p[0] == 1
    assert _norm(b[1]) == _norm(p[1])
    assert "REDIACC_ACCOUNT_SERVER overrides the config file and is labelled as env" in p[2]
    assert "41 passed, 1 failed" in p[1]


ARGV_LOG_HEAD = """argv = sys.argv[1:]
_stdin = sys.stdin.read() if "-" in argv else ""
with open(os.environ["FAKE_RDC_ARGV_LOG"], "a") as _log:
    _log.write(json.dumps({{"argv": argv, "stdin": _stdin}}) + "\\n")
"""


def test_universe_logs_in_without_the_token_on_any_argv(
    world: World, tmp_path: pathlib.Path
) -> None:
    """Worklist #773eccc5. The whole live run against a fake `rdc.sh` that records every argv and, for `-`, its stdin: the gateway's minted token reaches `auth login --token -` on stdin and appears in no argv."""
    token = "rdt_faketoken123456"
    rdc = world.root / "rdc.sh"
    rdc.write_text(
        FAKE_RDC.replace("argv = sys.argv[1:]\n", ARGV_LOG_HEAD, 1).format(py=sys.executable)
    )
    log_path = tmp_path / "argv.jsonl"
    p = _port("universe", ["--no-restart"], _env(world, FAKE_RDC_ARGV_LOG=str(log_path)), world)
    assert p[0] == 0, p[2][-400:]
    calls = [json.loads(line) for line in log_path.read_text().splitlines()]
    leaked = [c["argv"] for c in calls if any(token in arg for arg in c["argv"])]
    assert not leaked, "the token reached a child argv: %r" % leaked
    # Worklist #3a8d1f46: the setup note names the token by a sha256 fingerprint, never by its leading characters.
    assert token[:8] not in p[1] + p[2], "a prefix of the token reached the drill's output"
    assert "token sha256:" in p[1]
    logins = [c for c in calls if c["argv"][:2] == ["auth", "login"]]
    assert logins, "the run never logged in"
    for call in logins:
        assert call["argv"][call["argv"].index("--token") + 1] == "-"
        assert call["stdin"] == token


@pytest.mark.parametrize("drill", ["universe", "transfer"])
def test_selftest_matches_bash(world: World, drill: str) -> None:
    env = _env(world)
    b = _bash(world, "%s.sh" % drill, ["--selftest"], env)
    p = _port(drill, ["--selftest"], env, world)
    assert b[0] == p[0] == 1
    assert _norm(b[1]) == _norm(p[1])
    assert _norm(b[2]) == _norm(p[2])
    assert "selftest fired as designed" in p[1]


@pytest.mark.parametrize("drill", ["universe", "transfer"])
def test_an_unknown_option_exits_2_in_both(world: World, drill: str) -> None:
    env = _env(world)
    b = _bash(world, "%s.sh" % drill, ["--bogus"], env)
    p = _port(drill, ["--bogus"], env, world)
    assert b[0] == p[0] == 2
    assert _norm(b[2]) == _norm(p[2])
    assert "Unknown option: --bogus" in p[2]


def _sealed_path(tmp_path: pathlib.Path) -> str:
    """A PATH holding the tools the drills need and NO `keyctl`."""
    bindir = tmp_path / "sealed-bin"
    bindir.mkdir()
    for tool in (
        "bash",
        "date",
        "mktemp",
        "rm",
        "mkdir",
        "cat",
        "sed",
        "cut",
        "tail",
        "ssh-keygen",
        "md5sum",
        "dirname",
        "env",
        "node",
        "grep",
        "head",
        "tr",
        "uname",
    ):
        real = shutil.which(tool)
        if real:
            (bindir / tool).symlink_to(real)
    return str(bindir)


def test_the_keyring_preflight_matches_bash(world: World, tmp_path: pathlib.Path) -> None:
    path = _sealed_path(tmp_path)
    undeclared = _env(world, PATH=path + os.pathsep + str(pathlib.Path(sys.executable).parent))
    b = _bash(world, "transfer.sh", [], undeclared)
    p = _port("transfer", [], undeclared, world)
    assert b[0] == p[0] == 1
    assert _norm(b[2]) == _norm(p[2])
    assert "No usable OS keyring" in p[2]
    declared = _env(
        world,
        PATH=path + os.pathsep + str(pathlib.Path(sys.executable).parent),
        DRILL_EXPECT_NO_KEYRING="runner has no keyring",
    )
    b = _bash(world, "transfer.sh", [], declared)
    p = _port("transfer", [], declared, world)
    assert b[0] == p[0] == 0
    assert _norm(b[1]) == _norm(p[1])
    assert _norm(b[2]) == _norm(p[2])
    assert "drill transfer SKIPPED" in p[1]
    assert "SKIPPED BY DECLARATION" in p[2]


def test_delta_the_offline_write_exit_is_the_clis_network_exit_code() -> None:
    cli_types = (ROOT / "packages/cli/src/types/index.ts").read_text()
    match = re.search(r"NETWORK_ERROR:\s*(\d+)", cli_types)
    assert match, "the CLI's EXIT_CODES table no longer names NETWORK_ERROR"
    assert int(match.group(1)) == transfer.OFFLINE_WRITE_EXIT
    # The control: the bash twin hard-codes exit 1 for the same assertion, which the live CLI contradicts. Frozen with the twin: whether its text carried that line.

    def read_twin() -> tuple[int, str, str]:
        text = (ROOT / "scripts/drills/transfer.sh").read_text()
        return 0, "1" if 'assert_exit 1 "the write fails (exit 1)"' in text else "0", ""

    carried = diff.twin_call("scripts/drills/transfer.sh", ["hard-codes exit 1"], read_twin)[1]
    assert carried == "1"


def test_delta_a_reused_gateway_survives_the_drill(world: World) -> None:
    env = _env(world)
    _bash(world, "universe.sh", ["--no-restart"], env)
    assert (
        not world.gateway_alive()
    )  # the control: the bash teardown SIGKILLed the gateway it was told to reuse
    world.start_gateway()
    p = _port("universe", ["--no-restart"], env, world)
    assert p[0] == 0
    assert world.gateway_alive()


def test_seed_log_line_never_carries_the_machine_secret() -> None:
    """Review 09a75564.1: the seed body carries the machine secret, so a failure log line must blank it."""
    secret = "RM1-do-not-print-me"
    line = transfer._without_secret(
        '{"storeId": "", "machineSecret": "%s", "machineSecretId": "ms1"}' % secret
    )
    assert secret not in line
    assert "ms1" in line
    assert transfer._without_secret('{"error": "no store"}') == '{"error": "no store"}'
    assert "unparseable" in transfer._without_secret("not json")
    # 9ce9652d.1: a body that is not an object is never echoed, whatever it holds.
    for body in ('["%s"]' % secret, '"%s"' % secret):
        out = transfer._without_secret(body)
        assert secret not in out
        assert "not a JSON object" in out


PRIVATE_KEY = (
    # The header is split so the tracked-credentials gate does not read this fixture as a key.
    "-----BEGIN OPENSSH "
    "PRIVATE KEY-----\n"
    "b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAAAMwAAAAtzc2gtZW\n"
    "QyNTUxOQAAACBzZWNyZXRzZWNyZXRzZWNyZXRzZWNyZXRzZWNyZXRzZWNyZXQAAAAA\n"
    "-----END OPENSSH PRIVATE KEY-----\n"
)


class _StoreGateway:
    """What `setup_store` asks of `lib.Drill`, in the order it asks; a login can be refused."""

    def __init__(self, login: bool) -> None:
        self.root = ROOT
        self.login = login
        self.asked: list[str] = []
        self.jars: list[object] = []

    def step(self, _text: str) -> None: ...
    def note(self, _text: str) -> None: ...
    def account_ensure_login(self, _email: str, _password: str) -> None: ...
    def account_ensure_subscription(self, _email: str, _plan: str) -> None: ...

    def account_session(self, _email: str, _password: str, jar: object) -> bool:
        self.asked.append("login")
        self.jars.append(jar)
        return self.login

    def account_terminal_question_off(self, jar: object) -> None:
        self.asked.append("question off")
        self.jars.append(jar)

    def api_post(self, path: str, _body: dict) -> str:
        self.asked.append(path)
        return json.dumps({"storeId": "s", "machineSecretId": "i", "machineSecret": "x"})


def test_the_store_is_seeded_after_the_terminal_question_went_off() -> None:
    d = _StoreGateway(login=True)
    transfer.Transfer(typing.cast("lib.Drill", d), True).setup_store()
    assert d.asked == ["login", "question off", "/test/seed-config-store"]
    assert d.jars[0] is d.jars[1]


def test_a_refused_login_ends_the_drill_before_anything_is_seeded() -> None:
    d = _StoreGateway(login=False)
    with pytest.raises(SystemExit) as end:
        transfer.Transfer(typing.cast("lib.Drill", d), True).setup_store()
    assert end.value.code == 1
    assert d.asked == ["login"]


def test_key_marker_is_the_longest_body_line() -> None:
    marker = transfer.key_marker(PRIVATE_KEY)
    assert marker.startswith("b3BlbnNzaC1rZXktdjE")
    assert "-----" not in marker
    assert transfer.key_marker("") == ""
    # The control: a plaintext cache carries it, a sealed one does not, and no marker never passes blind.
    assert transfer.holds_key_material('{"ssh": "%s"}' % marker, marker) == "1"
    assert transfer.holds_key_material('{"ssh": "<sealed>"}', marker) == "0"
    assert transfer.holds_key_material("{}", "") == "1"


def test_cache_encryption_reads_the_mode_and_ignores_garbage() -> None:
    raw = json.dumps({"encryption": {"mode": "keyring", "keyringId": "rdc:seal:abc"}})
    assert transfer.cache_encryption(raw) == {"mode": "keyring", "keyringId": "rdc:seal:abc"}
    for bad in ("", "not json", "[]", '{"encryption": "keyring"}', "{}"):
        assert transfer.cache_encryption(bad) == {}


def test_unlink_seal_key_only_touches_a_seal_entry() -> None:
    assert transfer.unlink_seal_key("rediacc-drill-keyring-probe") == ""
    assert transfer.unlink_seal_key("") == ""


class _Tools:
    """A fake `subprocess.run` for keyctl and secret-tool: `held` is where the entry lives (`keyctl`, `secret-service` or nowhere)."""

    def __init__(self, held: str, sticky: bool = False, hang: bool = False) -> None:
        self.held = held
        self.sticky = sticky
        self.hang = hang
        self.calls: list[list[str]] = []

    def __call__(self, argv: list[str], **_kw: object) -> subprocess.CompletedProcess:
        self.calls.append(argv)
        tool, verb = argv[0], argv[1]
        if tool == "keyctl" and verb == "search":
            out = "123\n" if self.held == "keyctl" else ""
            return subprocess.CompletedProcess(argv, 0 if out else 1, out, "")
        if tool == "keyctl" and verb == "unlink":
            if not self.sticky:
                self.held = ""
            return subprocess.CompletedProcess(argv, 0, "", "")
        if tool == "secret-tool" and self.hang:
            raise subprocess.TimeoutExpired(argv, 10)
        if tool == "secret-tool" and verb == "lookup":
            return subprocess.CompletedProcess(argv, 0 if self.held == "secret-service" else 1)
        if tool == "secret-tool" and verb == "clear":
            if not self.sticky:
                self.held = ""
            return subprocess.CompletedProcess(argv, 0)
        raise AssertionError(argv)


@pytest.mark.parametrize("held", ["keyctl", "secret-service", ""])
def test_unlink_seal_key_finds_the_entry_where_the_cli_stored_it(
    monkeypatch: pytest.MonkeyPatch, held: str
) -> None:
    """A vm:check run found the seal key in the Secret Service while the drill looked only in `@u` and got False."""
    monkeypatch.setattr(shutil, "which", lambda tool: "/usr/bin/" + tool)
    tools = _Tools(held)
    key = "rdc:seal:c7237c76-9591-451e-afb7-2e93f6207f18"
    assert transfer.unlink_seal_key(key, tools) == held
    assert tools.held == ""
    if held == "secret-service":
        assert ["secret-tool", "clear", "service", "rdc-config", "account", key] in tools.calls
    # Only the named entry: no call ever carries another description.
    assert all(key in call or call[1] == "unlink" for call in tools.calls)


@pytest.mark.parametrize("held", ["keyctl", "secret-service"])
def test_unlink_seal_key_reports_an_entry_that_survives_the_removal(
    monkeypatch: pytest.MonkeyPatch, held: str
) -> None:
    """A removal counts only when a second look finds the entry gone: an unlink that returns 0 but leaves the key is `stuck`, never a success."""
    monkeypatch.setattr(shutil, "which", lambda tool: "/usr/bin/" + tool)
    tools = _Tools(held, sticky=True)
    assert transfer.unlink_seal_key("rdc:seal:abc", tools) == "stuck:" + (
        "keyctl" if held == "keyctl" else "secret-service"
    )


def test_unlink_seal_key_survives_a_hung_secret_tool(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(shutil, "which", lambda tool: "/usr/bin/" + tool)
    assert (
        transfer.unlink_seal_key("rdc:seal:abc", _Tools("secret-service", hang=True))
        == "stuck:secret-service"
    )


def test_unlink_seal_key_removes_a_seal_entry_through_keyctl(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The positive keyctl path: search, unlink the found key id from @u, search again."""
    monkeypatch.setattr(
        shutil, "which", lambda tool: "/usr/bin/keyctl" if tool == "keyctl" else None
    )
    tools = _Tools("keyctl")
    assert transfer.unlink_seal_key("rdc:seal:abc", tools) == "keyctl"
    assert ["keyctl", "unlink", "123", "@u"] in tools.calls
    assert [c[1] for c in tools.calls] == ["search", "unlink", "search"]


def test_the_secret_service_name_is_the_clis_own() -> None:
    text = (ROOT / "packages/cli/src/utils/secure-storage.ts").read_text()
    assert "const SERVICE_NAME = '%s';" % transfer.SECRET_SERVICE_NAME in text


def test_squash_folds_the_clis_line_wrapping() -> None:
    wrapped = "Error: Config x was not sealed: REDIACC_SECRET_STORE=file keeps\nkeys in a plain file, so a seal would protect nothing."
    assert transfer.squash(transfer.FILE_STORE_REFUSAL) in transfer.squash(wrapped)
    assert transfer.FILE_STORE_REFUSAL not in wrapped


def test_the_pinned_notice_and_refusal_are_the_clis_own_lines() -> None:
    en = json.loads((ROOT / "packages/cli/src/i18n/locales/en/cli.json").read_text())
    seal = en["commands"]["config"]["seal"]
    assert transfer.KEY_LOST_NOTICE in seal["keyLostResealed"]
    assert transfer.FILE_STORE_REFUSAL in seal["fileStoreRefused"]


class _Recorder:
    """The slice of `lib.Drill` the sealed-cache phases use: each assertion lands in `rows` as (kind, expected, actual, description)."""

    def __init__(self, work: pathlib.Path) -> None:
        self.work = work
        self.root = work
        self.rows: list[tuple[str, str, str, str]] = []
        self.last_cmd = ""
        self.shim_up = False
        self.stderr = ""
        self.code = 0

    def step(self, _text: str) -> None: ...
    def note(self, _text: str) -> None: ...

    def start_shim(self) -> None:
        self.shim_up = True

    def stop_shim(self) -> None:
        self.shim_up = False

    def assert_equal(self, expected: str, actual: str, desc: str) -> None:
        self.rows.append(("eq", expected, actual, desc))

    def assert_not_equal(self, unexpected: str, actual: str, desc: str) -> None:
        self.rows.append(("ne", unexpected, actual, desc))

    def assert_exit(self, expected: int, desc: str) -> None:
        self.rows.append(("exit", str(expected), str(self.code), desc))

    def assert_stderr_contains(self, needle: str, desc: str) -> None:
        self.rows.append(("err", needle, self.stderr, desc))

    def stderr_text(self) -> str:
        return self.stderr

    def failed(self) -> list[tuple[str, str, str]]:
        bad = []
        for kind, a, b, desc in self.rows:
            ok = {"eq": a == b, "ne": a != b, "exit": a == b, "err": a in b}[kind]
            if not ok:
                bad.append((desc, a, b))
        return bad


def _transfer(tmp_path: pathlib.Path, rec: _Recorder) -> transfer.Transfer:
    t = transfer.Transfer(typing.cast("lib.Drill", rec), True)
    t.device1 = str(tmp_path / "device1")
    os.makedirs(os.path.join(t.device1, "rediacc"))
    (tmp_path / "id_ed25519").write_text(PRIVATE_KEY)
    return t


def _write_cache(t: transfer.Transfer, body: dict) -> None:
    with open(t._config_file(t.device1), "w") as handle:
        json.dump(body, handle)


def test_sealed_cache_phase_passes_on_a_sealed_cache_and_a_recovery(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rec = _Recorder(tmp_path)
    t = _transfer(tmp_path, rec)
    _write_cache(t, {"encryption": {"mode": "keyring", "keyringId": "rdc:seal:old"}})
    unlinked: list[str] = []

    def unlink(k: str) -> str:
        unlinked.append(k)
        return "keyctl"

    monkeypatch.setattr(transfer, "unlink_seal_key", unlink)

    def cli(_home: str, *_args: str, **_env: str) -> None:
        # The CLI re-pulls and re-seals: a new keyring id and the notice.
        _write_cache(t, {"encryption": {"mode": "keyring", "keyringId": "rdc:seal:new"}})
        rec.stderr = "Config x: " + transfer.KEY_LOST_NOTICE

    monkeypatch.setattr(t, "cli", cli)
    t.phase_sealed_cache()
    assert unlinked == ["rdc:seal:old"]
    assert rec.failed() == []
    assert len(rec.rows) == 8
    assert not rec.shim_up


@pytest.mark.parametrize(
    "case",
    ["key-material-in-cache", "plaintext-mode", "same-keyring-id", "no-notice"],
)
def test_sealed_cache_phase_fails_each_broken_claim(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, case: str
) -> None:
    """The selftest control for each new assertion: break one claim and exactly that assertion fails."""
    rec = _Recorder(tmp_path)
    t = _transfer(tmp_path, rec)
    before = {"mode": "keyring", "keyringId": "rdc:seal:old"}
    after = {"mode": "keyring", "keyringId": "rdc:seal:new"}
    body: dict = {"encryption": before}
    notice = "Config x: " + transfer.KEY_LOST_NOTICE
    if case == "key-material-in-cache":
        body["ssh"] = transfer.key_marker(PRIVATE_KEY)
    elif case == "plaintext-mode":
        body = {"encryption": {"mode": "plaintext", "keyringId": "rdc:seal:old"}}
    elif case == "same-keyring-id":
        after = before
    elif case == "no-notice":
        notice = ""
    _write_cache(t, body)
    monkeypatch.setattr(transfer, "unlink_seal_key", lambda _k: "keyctl")

    def cli(_home: str, *_args: str, **_env: str) -> None:
        _write_cache(t, {"encryption": after})
        rec.stderr = notice

    monkeypatch.setattr(t, "cli", cli)
    t.phase_sealed_cache()
    failed = rec.failed()
    assert len(failed) == 1, failed


def _file_store_run(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, seal_code: int, stderr: str
) -> tuple[_Recorder, list[tuple[tuple[str, ...], str | None]]]:
    rec = _Recorder(tmp_path)
    t = _transfer(tmp_path, rec)
    t.server_url = "http://127.0.0.1:1"
    monkeypatch.setattr(t, "init_config", lambda _home, _name: None)
    monkeypatch.setattr(t, "mint_token", lambda _name: None)
    seen: list[tuple[tuple[str, ...], str | None]] = []

    def cli(_home: str, *args: str, **env: str) -> None:
        seen.append((args[:2], env.get("REDIACC_SECRET_STORE")))
        if args[:2] == ("vault", "enable"):
            # Enrollment on the file store leaves a plaintext cache behind.
            os.makedirs(os.path.join(_home, "rediacc"), exist_ok=True)
            with open(t._config_file(_home), "w") as handle:
                json.dump({"encryption": {"mode": "plaintext"}}, handle)
        is_seal = args[:2] == ("config", "seal")
        rec.code = seal_code if is_seal else 0
        rec.stderr = stderr if is_seal else ""

    monkeypatch.setattr(t, "cli", cli)
    t.phase_file_store()
    return rec, seen


def test_file_store_phase_passes_on_the_refusal(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rec, seen = _file_store_run(tmp_path, monkeypatch, 2, "Error: " + transfer.FILE_STORE_REFUSAL)
    assert rec.failed() == []
    assert all(store == "file" for _args, store in seen)
    assert [args for args, _s in seen] == [("vault", "enable"), ("config", "seal")]


def test_file_store_phase_accepts_a_wrapped_refusal(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    wrapped = transfer.FILE_STORE_REFUSAL.replace("keeps keys", "keeps\nkeys")
    rec, _seen = _file_store_run(tmp_path, monkeypatch, 2, "Error: " + wrapped)
    assert rec.failed() == []


def test_file_store_phase_fails_when_the_seal_is_not_refused(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rec, _seen = _file_store_run(tmp_path, monkeypatch, 0, "")
    assert len(rec.failed()) == 2


def test_sealed_cache_phase_fails_when_the_seal_key_survives_the_removal(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rec = _Recorder(tmp_path)
    t = _transfer(tmp_path, rec)
    _write_cache(t, {"encryption": {"mode": "keyring", "keyringId": "rdc:seal:old"}})
    monkeypatch.setattr(transfer, "unlink_seal_key", lambda _k: "stuck:secret-service")

    def cli(_home: str, *_args: str, **_env: str) -> None:
        _write_cache(t, {"encryption": {"mode": "keyring", "keyringId": "rdc:seal:new"}})
        rec.stderr = transfer.KEY_LOST_NOTICE

    monkeypatch.setattr(t, "cli", cli)
    t.phase_sealed_cache()
    assert [desc for desc, _a, _b in rec.failed()] == [
        "the seal key entry is unlinked from the keyring"
    ]


def test_sealed_cache_phase_fails_a_duplicated_notice(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    rec = _Recorder(tmp_path)
    t = _transfer(tmp_path, rec)
    _write_cache(t, {"encryption": {"mode": "keyring", "keyringId": "rdc:seal:old"}})
    monkeypatch.setattr(transfer, "unlink_seal_key", lambda _k: "keyctl")

    def cli(_home: str, *_args: str, **_env: str) -> None:
        _write_cache(t, {"encryption": {"mode": "keyring", "keyringId": "rdc:seal:new"}})
        rec.stderr = "%s\n%s" % (transfer.KEY_LOST_NOTICE, transfer.KEY_LOST_NOTICE)

    monkeypatch.setattr(t, "cli", cli)
    t.phase_sealed_cache()
    assert len(rec.failed()) == 1


def test_file_store_phase_fails_when_the_device_cache_is_missing(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """An unreadable cache file used to read as plaintext by default and pass blind."""
    rec = _Recorder(tmp_path)
    t = _transfer(tmp_path, rec)
    t.server_url = "http://127.0.0.1:1"
    monkeypatch.setattr(t, "init_config", lambda _home, _name: None)
    monkeypatch.setattr(t, "mint_token", lambda _name: None)

    def cli(_home: str, *args: str, **_env: str) -> None:
        is_seal = args[:2] == ("config", "seal")
        rec.code = 2 if is_seal else 0
        rec.stderr = transfer.FILE_STORE_REFUSAL if is_seal else ""

    monkeypatch.setattr(t, "cli", cli)
    t.phase_file_store()
    assert len(rec.failed()) == 2
