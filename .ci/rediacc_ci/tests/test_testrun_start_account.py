"""`rediacc_ci.testrun.start_account` against its bash twin `.ci/scripts/test/start-account-for-e2e.sh`.

A FAKE `npx` launches `testrun_stub_server.py` (a stub of the account server's test surface) on a free port, so both sides really start a process, poll `/health`, resolve the listener pid from the socket, seed over HTTP and mint a token. Compared: the request sequence the stub saw, `$GITHUB_ENV`, `$GITHUB_OUTPUT`, the recorded pid file, stdout (token masked) and exit code. The REAL account server is exercised by the live run recorded in the porting report, not here.

INTENTIONAL DELTAS (Rule T), each a `test_delta_*` failing on the bash behaviour: an HTTP 500 from the seed routes fails there; a failed leg does not leave its server running; a stale server on the port is refused; `--port` with no value is a usage error; the seeded user accepts the current Terms before `/portal/subscription` (the account gates every `/portal` route behind them since PLAN-terms-acceptance, so the retired twin's sequence would now answer 403). The twin comparisons read `twin_trace`, which leaves those two Terms requests out.
"""

from __future__ import annotations

import contextlib
import json
import os
import pathlib
import re
import signal
import subprocess
import time

import pytest

from rediacc_ci import xdist_groups
from rediacc_ci.testrun import account_e2e
from rediacc_ci.testrun import start_account as sa
from rediacc_ci.tests import differential as diff
from rediacc_ci.tests import testrun_support as ts

# THE HOST'S PORT SPACE IS SLICED PER WORKER (agent/plans/PLAN-prepush-full-cpu.md PF14, 2026-10-05). free_port() used to `bind(0)` and release the port before the server bound it, so two xdist workers could draw the same one (a 1-in-4 flake under load on 2026-10-01), and this module joined the `ports` group for it. It now draws from `xdist_groups.free_port_in_range()`, this worker's disjoint slice of 20000-30000, below the kernel's ephemeral range, so no other worker and no `bind(0)` can be handed it.

TWIN = ".ci/scripts/test/start-account-for-e2e.sh"
MODULE = "rediacc_ci.testrun.start_account"
STUB = pathlib.Path(__file__).with_name("testrun_stub_server.py")
NPX_BODY = f'#!/bin/bash\nexec python3 "{STUB}" "$PORT" "$STUB_LOG" "$STUB_MODE"\n'


def free_port() -> int:
    return xdist_groups.free_port_in_range()


def alive(pid: int) -> bool:
    try:
        os.kill(pid, 0)
    except OSError:
        return False
    return True


def reap(directory: pathlib.Path) -> None:
    pid_file = directory / "account-for-e2e.pid"
    if pid_file.exists():
        with contextlib.suppress(OSError, ValueError):
            os.kill(int(pid_file.read_text()), signal.SIGKILL)


def server_up(directory: pathlib.Path) -> bool:
    """Whether the server this side started is still running. The retired twin's answer is the frozen marker `bash-server-up`; the port's is read from its pid file."""
    marker = directory / "bash-server-up"
    if marker.exists():
        return marker.read_text() == "1"
    return alive(int((directory / "account-for-e2e.pid").read_text()))


def side(
    tmp_path: pathlib.Path, name: str, args: list[str], mode: str = "", port: int | None = None
) -> tuple[ts.Outcome, pathlib.Path, int]:
    directory = tmp_path / name
    directory.mkdir()
    port = port or free_port()
    env = {
        "RUNNER_TEMP": str(directory),
        "GITHUB_ENV": str(directory / "gh_env"),
        "GITHUB_OUTPUT": str(directory / "gh_output"),
        "GITHUB_ACTIONS": "true",
        "STUB_LOG": str(directory / "stub.jsonl"),
        "STUB_MODE": mode,
        "ACCOUNT_API_PORT": str(port),
    }
    if name == "bash":
        return bash_side(tmp_path, directory, args, mode, env, port), directory, port
    outcome = ts.run_side(
        ts.py_cmd(MODULE, *args),
        directory,
        ("npx",),
        ts.py_env(env),
        bodies={"npx": NPX_BODY},
        timeout=60,
    )
    return outcome, directory, port


def bash_side(
    tmp_path: pathlib.Path,
    directory: pathlib.Path,
    args: list[str],
    mode: str,
    env: dict[str, str],
    port: int,
) -> ts.Outcome:
    """The retired twin's run, from `goldens/twins/test.start-account-for-e2e.jsonl`.

    The port is random per run, so every record carries `<PORT>` and a replay puts this run's port back. The files the twin and its stub wrote, and whether its server outlived it, are records of their own: the files are rewritten into the directory so the assertions read them as they did live.
    """
    cell: dict[str, ts.Outcome] = {}
    unwanted = str(port)

    def sub(text: str) -> str:
        return text.replace(unwanted, "<PORT>")

    def go() -> tuple[int, str, str]:
        out = ts.run_side(
            ts.bash_cmd(TWIN, *args),
            directory,
            ("npx",),
            env,
            bodies={"npx": NPX_BODY},
            timeout=60,
        )
        cell["o"] = out
        return out.code, sub(out.out), sub(out.err)

    def text_of(name: str):
        def read() -> str:
            path = directory / name
            return sub(path.read_text()) if path.exists() else diff.ABSENT

        return read

    def up() -> str:
        pid_file = directory / "account-for-e2e.pid"
        return "1" if pid_file.exists() and alive(int(pid_file.read_text())) else "0"

    names = ("gh_env", "gh_output", "stub.jsonl")
    extras = {n: text_of(n) for n in names}
    extras["calls"] = lambda: sub(json.dumps(cell["o"].calls))
    extras["up"] = up
    rc, out, err, got = diff.twin_run(
        TWIN,
        ["args=%r" % (args,), "mode=%s" % mode],
        go,
        extras=extras,
        work=(str(tmp_path),),
    )
    if diff.regolden_mode(TWIN) is None:
        for n in names:
            if got[n] != diff.ABSENT:
                (directory / n).write_text(got[n].replace("<PORT>", unwanted))
        (directory / "bash-server-up").write_text(got["up"])
        calls = json.loads(got["calls"].replace("<PORT>", unwanted))
    else:
        calls = cell["o"].calls
    return ts.Outcome(rc, out.replace("<PORT>", unwanted), err.replace("<PORT>", unwanted), calls)


def without_public_key(text: str) -> str:
    """The text with its `ACCOUNT_ED25519_PUBLIC_KEY=` lines dropped (delta 7: the twin never published one)."""
    return "".join(
        line
        for line in text.splitlines(keepends=True)
        if not line.startswith("ACCOUNT_ED25519_PUBLIC_KEY=")
    )


def requests(directory: pathlib.Path) -> list[dict]:
    log = directory / "stub.jsonl"
    return [json.loads(line) for line in log.read_text().splitlines()] if log.exists() else []


def trace(directory: pathlib.Path) -> list[tuple]:
    """The seed requests without health probes, as (method, path, body)."""
    return [
        (r["method"], r["path"], r["body"]) for r in requests(directory) if r["path"] != "/health"
    ]


TERMS_PATHS = ("/portal/terms", "/portal/terms/accept")


def twin_trace(directory: pathlib.Path) -> list[tuple]:
    """`trace` without the Terms read and acceptance, the one step the retired twin never made (the Terms delta)."""
    return [t for t in trace(directory) if not t[1].endswith(TERMS_PATHS)]


@pytest.fixture
def cleanup(tmp_path: pathlib.Path):
    yield
    for name in ("bash", "py"):
        reap(tmp_path / name)


@pytest.mark.usefixtures("cleanup")
def test_success_matches_the_twin(tmp_path: pathlib.Path) -> None:
    old, od, op = side(
        tmp_path, "bash", ["--plan", "STARTER", "--email", "a@b.io", "--name", "tok"]
    )
    new, nd, np_ = side(tmp_path, "py", ["--plan", "STARTER", "--email", "a@b.io", "--name", "tok"])
    assert (old.code, new.code) == (0, 0), (old.err, new.err)
    assert twin_trace(od) == twin_trace(nd)
    seed = [r for r in requests(nd) if r["path"] != "/health"]
    assert seed[0]["test_mode"] == "true"
    assert seed[0]["key_lengths"] == {"ACCOUNT_SERVER_API_KEY": 64, "ACCOUNT_JWT_SECRET": 64}
    assert seed[0]["has_keys"]
    assert [t[1].rsplit("/", 1)[-1] for t in trace(nd)] == [
        "ensure-login",
        "ensure-subscription",
        "login",
        "terms",
        "accept",
        "subscription",
        "api-tokens",
    ]
    assert trace(nd)[-1][2]["scopes"] == ["license:read", "license:activate", "subscription:read"]
    # The token mint comes after the cookie login and the session cookie rides on it.
    assert [
        r["cookie"] for r in requests(nd) if r["path"].endswith(("/subscription", "/api-tokens"))
    ][-2:] == [True, True]
    for directory, port in ((od, op), (nd, np_)):
        # Delta 7: the port also publishes the public signing key; asserted apart below.
        env = without_public_key((directory / "gh_env").read_text()).splitlines()
        assert env == [
            f"REDIACC_ACCOUNT_SERVER=http://127.0.0.1:{port}",
            "E2E_ACCOUNT_API_TOKEN=rdt_stub_token_0123456789",
        ]
        assert (directory / "gh_output").read_text() == f"server-url=http://127.0.0.1:{port}\n"
        assert server_up(directory)

    def norm(out: ts.Outcome, directory: pathlib.Path, port: int) -> str:
        return without_public_key(ts.mask(out.out, directory)).replace(str(port), "<PORT>")

    assert norm(old, od, op) == norm(new, nd, np_)
    assert "::add-mask::rdt_stub_token_0123456789" in new.out

    # Delta 7 (a golden for a separate case would need a twin run that no longer exists, so it rides this one): the twin published no signing key, the port publishes the PUBLIC half once, unmasked, and never the private one.
    assert "ACCOUNT_ED25519_PUBLIC_KEY" not in (od / "gh_env").read_text() + old.out
    published = [
        line
        for line in (nd / "gh_env").read_text().splitlines()
        if line.startswith("ACCOUNT_ED25519_PUBLIC_KEY=")
    ]
    assert len(published) == 1
    # An SPKI-wrapped ED25519 key in base64: the 12-byte DER header always encodes to this prefix.
    assert published[0].startswith("ACCOUNT_ED25519_PUBLIC_KEY=MCowBQYDK2VwAyEA")
    assert published[0] + "\n" in new.out
    assert "ACCOUNT_ED25519_PRIVATE_KEY" not in (nd / "gh_env").read_text() + new.out + new.err


@pytest.mark.parametrize(
    ("mode", "needle"),
    [
        ("no-subscription", "no subscription id"),
        ("no-token", "could not mint an API token"),
        ("login-fails", "could not open a session"),
    ],
)
@pytest.mark.usefixtures("cleanup")
def test_failures_match_the_twin(tmp_path: pathlib.Path, mode: str, needle: str) -> None:
    old, od, _ = side(tmp_path, "bash", [], mode)
    new, nd, _ = side(tmp_path, "py", [], mode)
    assert (old.code, new.code) == (1, 1)
    assert needle in old.err
    assert needle in new.err
    assert twin_trace(od) == twin_trace(nd)
    assert not (nd / "gh_env").exists()
    assert not (od / "gh_env").exists()


def test_unknown_option_matches_the_twin(tmp_path: pathlib.Path) -> None:
    old, _, _ = side(tmp_path, "bash", ["--bogus"])
    new, _, _ = side(tmp_path, "py", ["--bogus"])
    assert (old.code, new.code) == (2, 2)
    assert "Unknown option: --bogus" in old.err
    assert "Unknown option: --bogus" in new.err


# ---- intentional deltas ----------------------------------------------------------------------------------------------------


@pytest.mark.usefixtures("cleanup")
def test_delta_http_500_from_a_seed_route_fails_there(tmp_path: pathlib.Path) -> None:
    old, od, _ = side(tmp_path, "bash", [], "ensure-login-500")
    new, nd, _ = side(tmp_path, "py", [], "ensure-login-500")
    assert old.code == 0, "bash read a 500 as success and carried on to mint a token"
    assert len(trace(od)) == 5
    assert new.code == 1
    assert "/test/ensure-login failed with HTTP 500" in new.err
    assert len(trace(nd)) == 1


@pytest.mark.usefixtures("cleanup")
def test_delta_the_seeded_user_accepts_the_terms_before_the_portal(tmp_path: pathlib.Path) -> None:
    # Python side only: the golden holds no bash run for a new case, and test_success_matches_the_twin already pins the twin's sequence without the Terms requests.
    new, nd, _ = side(tmp_path, "py", [])
    assert new.code == 0, new.err
    paths = [t[1] for t in trace(nd)]
    accept = next(t for t in trace(nd) if t[1].endswith("/portal/terms/accept"))
    assert accept[2] == {
        "version": "2026-11-11",
        "sha256": "f" * 64,
        "locale": "en",
        "method": "web-checkbox",
        "shownNoticeSha256": "cd52069c14030320154e0fe39938241e17f9ed31db8a2687b78137ac28f65bd4",
    }
    assert paths.index(accept[1]) < next(
        i for i, p in enumerate(paths) if p.endswith("/portal/subscription")
    )


@pytest.mark.usefixtures("cleanup")
def test_a_backup_scope_enrols_two_factor_before_the_mint(tmp_path: pathlib.Path) -> None:
    new, nd, _ = side(tmp_path, "py", ["--scopes", "license:read,backup:manage"])
    assert new.code == 0, new.err
    names = ["/".join(t[1].rsplit("/", 2)[-2:]) for t in trace(nd)]
    for step in ("2fa/status", "test/elevate", "2fa/setup", "2fa/enable"):
        assert step in names, (step, names)
    enable = next(t for t in trace(nd) if t[1].endswith("/auth/2fa/enable"))
    assert isinstance(enable[2]["code"], str)
    assert len(enable[2]["code"]) == 6
    mint_at = next(i for i, t in enumerate(trace(nd)) if t[1].endswith("/api-tokens"))
    enable_at = next(i for i, t in enumerate(trace(nd)) if t[1].endswith("/auth/2fa/enable"))
    assert enable_at < mint_at


@pytest.mark.usefixtures("cleanup")
def test_the_default_scopes_make_no_two_factor_calls(tmp_path: pathlib.Path) -> None:
    new, nd, _ = side(tmp_path, "py", [])
    assert new.code == 0, new.err
    assert not [t for t in trace(nd) if "/2fa/" in t[1] or t[1].endswith("/test/elevate")]


@pytest.mark.usefixtures("cleanup")
def test_a_refused_two_factor_enrol_fails_the_leg(tmp_path: pathlib.Path) -> None:
    new, nd, _ = side(tmp_path, "py", ["--scopes", "backup:manage"], "2fa-refused")
    assert new.code == 1
    assert "the 2FA enable was refused" in new.err
    assert not [t for t in trace(nd) if t[1].endswith("/api-tokens")]


@pytest.mark.usefixtures("cleanup")
def test_a_refused_terms_acceptance_fails_the_leg(tmp_path: pathlib.Path) -> None:
    new, nd, _ = side(tmp_path, "py", [], "terms-refused")
    assert new.code == 1
    assert "the Terms acceptance was refused" in new.err
    assert not [t for t in trace(nd) if t[1].endswith("/portal/subscription")]


def test_delta_a_failed_leg_does_not_leave_its_server_running(tmp_path: pathlib.Path) -> None:
    old, od, _ = side(tmp_path, "bash", [], "no-token")
    new, nd, _ = side(tmp_path, "py", [], "no-token")
    try:
        assert old.code == new.code == 1
        assert server_up(od), "bash left the server holding the port"
        assert not server_up(nd)
    finally:
        reap(od)


def test_delta_a_server_already_on_the_port_is_refused(tmp_path: pathlib.Path) -> None:
    port = free_port()
    stale = subprocess.Popen(
        [
            "python3",
            "-c",
            "import http.server,sys\nclass H(http.server.BaseHTTPRequestHandler):\n  def do_GET(s):\n    s.send_response(200);s.end_headers();s.wfile.write(b'ok')\nhttp.server.HTTPServer(('127.0.0.1',int(sys.argv[1])),H).serve_forever()",
            str(port),
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        time.sleep(1)
        new, nd, _ = side(tmp_path, "py", [], port=port)
        assert new.code == 1
        assert "already answers /health" in new.err
        assert not new.calls
        assert not requests(nd)
    finally:
        stale.kill()
        stale.wait()


def test_a_server_this_tool_recorded_is_stopped_and_the_run_goes_on(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    port = str(free_port())
    stale = subprocess.Popen(
        [
            "python3",
            "-c",
            "import http.server,sys\nclass H(http.server.BaseHTTPRequestHandler):\n  def do_GET(s):\n    s.send_response(200);s.end_headers();s.wfile.write(b'ok')\nhttp.server.HTTPServer(('127.0.0.1',int(sys.argv[1])),H).serve_forever()",
            port,
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        for _ in range(40):
            if sa.healthy(port):
                break
            time.sleep(0.1)
        assert sa.healthy(port), "CONTROL: the stale listener never answered"
        pid_file = tmp_path / "account-for-e2e.pid"
        pid_file.write_text(f"{stale.pid}\n")
        monkeypatch.setattr(
            sa, "listener_pid", lambda _port: str(stale.pid) if stale.poll() is None else ""
        )
        assert sa.reap_recorded(port, pid_file) is True
        stale.wait(timeout=5)
        assert not sa.healthy(port)
        assert not pid_file.exists()
    finally:
        if stale.poll() is None:
            stale.kill()
            stale.wait()


def test_the_port_is_not_free_while_a_listener_still_holds_the_socket(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """/health has stopped answering but the socket is still held: the next server could not bind, so the port is not reported free."""
    pid_file = tmp_path / "account-for-e2e.pid"
    pid_file.write_text("4242\n")
    monkeypatch.setattr(sa, "listener_pid", lambda _port: "4242")
    monkeypatch.setattr(sa, "healthy", lambda _port: False)
    monkeypatch.setattr(sa.os, "kill", lambda _pid, _sig: None)
    assert sa.reap_recorded("4999", pid_file, wait_s=0.5) is False
    assert pid_file.exists()


def test_run_reaps_a_recorded_server_and_then_starts_its_own(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The wiring in run(): an occupied port whose listener the pid file names is reaped, and the run goes on to start a server instead of refusing."""
    (tmp_path / "private" / "account").mkdir(parents=True)
    (tmp_path / "private" / "account" / "package.json").write_text("{}")
    monkeypatch.setattr(sa.paths, "repo_root", lambda: tmp_path)
    monkeypatch.setenv("RUNNER_TEMP", str(tmp_path))
    state = {"up": True, "started": 0}
    monkeypatch.setattr(sa, "healthy", lambda _port: state["up"])
    monkeypatch.setattr(sa, "server_keys", lambda _pair=False: {"edPub": "pub"})

    def fake_reap(_port: str, _pid_file: pathlib.Path) -> bool:
        state["up"] = False
        return True

    def fake_start(*_args: object) -> object:
        state["started"] += 1
        state["up"] = True
        return object()

    published: list[tuple] = []
    monkeypatch.setattr(sa, "reap_recorded", fake_reap)
    monkeypatch.setattr(sa, "start_server", fake_start)
    monkeypatch.setattr(sa, "listener_pid", lambda _port: "")
    monkeypatch.setattr(sa, "seed_and_mint", lambda _api, _opts: ("rdt_unit_token", "sub1"))
    monkeypatch.setattr(sa, "publish", lambda *args: published.append(args))
    monkeypatch.setattr(sa.time, "sleep", lambda _s: None)
    assert sa.run(sa.parse([])) == 0
    assert state["started"] == 1
    assert published


def test_a_listener_the_pid_file_does_not_name_is_left_alone(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    pid_file = tmp_path / "account-for-e2e.pid"
    pid_file.write_text("999999\n")
    monkeypatch.setattr(sa, "listener_pid", lambda _port: "12345")
    killed: list[int] = []
    monkeypatch.setattr(sa.os, "kill", lambda pid, _sig: killed.append(pid))
    assert sa.reap_recorded("4999", pid_file) is False
    assert not killed
    assert pid_file.exists()


def test_delta_port_without_a_value_is_a_usage_error(tmp_path: pathlib.Path) -> None:
    old, _, _ = side(tmp_path, "bash", ["--port"])
    new, _, _ = side(tmp_path, "py", ["--port"])
    assert old.code == 1
    assert "--port needs a value" in old.err
    assert new.code == 2
    assert "--port needs a value" in new.err


class FakeApi(sa.Api):
    """Answers the seed/mint sequence and records the mint request."""

    def __init__(self) -> None:
        super().__init__("0", "")
        self.mint: dict | None = None

    def call(self, _method: str, path: str, body: dict | None = None) -> tuple[int, str]:
        if path == "/auth/login":
            return 200, json.dumps({"user": {"id": "u1"}})
        if path == "/portal/terms":
            return 200, json.dumps({"satisfied": True})
        if path == "/portal/subscription":
            return 200, json.dumps({"id": "sub1"})
        if path == "/api-tokens":
            self.mint = body
            return 200, json.dumps({"token": "rdt_unit"})
        return 200, "{}"


def test_scopes_default_is_unchanged() -> None:
    opts = sa.parse([])
    assert sa.token_scopes(opts) == ["license:read", "license:activate", "subscription:read"]
    assert opts.advertise_host == "127.0.0.1"
    api = FakeApi()
    assert sa.seed_and_mint(api, opts) == ("rdt_unit", "sub1")
    assert api.mint is not None
    assert api.mint["scopes"] == ["license:read", "license:activate", "subscription:read"]


def test_scopes_option_reaches_the_mint_request() -> None:
    opts = sa.parse(["--scopes", "license:read, backup:read"])
    api = FakeApi()
    sa.seed_and_mint(api, opts)
    assert api.mint is not None
    assert api.mint["scopes"] == ["license:read", "backup:read"]


def test_scopes_without_a_scope_is_a_usage_error() -> None:
    with pytest.raises(ValueError, match="at least one scope"):
        sa.parse(["--scopes", ","])
    with pytest.raises(ValueError, match="--scopes needs a value"):
        sa.parse(["--scopes"])


def test_advertise_host_names_the_published_url(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    opts = sa.parse(["--advertise-host", "192.168.111.254", "--port", "4911"])
    assert opts.advertise_host == "192.168.111.254"
    gh_env, gh_out = tmp_path / "env", tmp_path / "out"
    monkeypatch.setenv("GITHUB_ENV", str(gh_env))
    monkeypatch.setenv("GITHUB_OUTPUT", str(gh_out))
    started: list[str] = []
    monkeypatch.delenv("ACCOUNT_ED25519_PRIVATE_KEY", raising=False)
    monkeypatch.delenv("ACCOUNT_ED25519_PUBLIC_KEY", raising=False)
    monkeypatch.setattr(sa, "generate_keys", lambda: dict(FAKE_KEYS))
    monkeypatch.setattr(sa, "start_server", lambda *_a: started.append("x"))
    monkeypatch.setattr(sa, "seed_and_mint", lambda _api, _o: ("rdt_unit", "sub1"))
    monkeypatch.setattr(sa, "listener_pid", lambda _port: "")
    # The readiness loop needs one healthy answer after the (stubbed) start.
    answers = iter([False, True])
    monkeypatch.setattr(sa, "healthy", lambda _port: next(answers))
    monkeypatch.setenv("RUNNER_TEMP", str(tmp_path))
    assert sa.run(opts) == 0
    assert "REDIACC_ACCOUNT_SERVER=http://192.168.111.254:4911\n" in gh_env.read_text()
    assert gh_out.read_text() == "server-url=http://192.168.111.254:4911\n"


FAKE_KEYS = {
    "edPriv": "GEN-PRIV",
    "edPub": "GEN-PUB",
    "xPriv": "GEN-XPRIV",
    "xPub": "GEN-XPUB",
    "reportPriv": "GEN-RPRIV",
    "reportPub": "GEN-RPUB",
}


def drive_run(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, *, github_env: bool
) -> tuple[dict, pathlib.Path]:
    """`run()` with the server, the seed and the health probe stubbed; returns the keys handed to the server and the `$GITHUB_ENV` path."""
    seen: dict = {}
    gh_env = tmp_path / "env"
    if github_env:
        monkeypatch.setenv("GITHUB_ENV", str(gh_env))
    else:
        monkeypatch.delenv("GITHUB_ENV", raising=False)
    monkeypatch.delenv("GITHUB_OUTPUT", raising=False)
    monkeypatch.setenv("RUNNER_TEMP", str(tmp_path))
    monkeypatch.setattr(sa, "generate_keys", lambda: dict(FAKE_KEYS))
    monkeypatch.setattr(sa, "start_server", lambda _o, _a, _l, _d, keys: seen.update(keys))
    monkeypatch.setattr(sa, "seed_and_mint", lambda _api, _o: ("rdt_unit", "sub1"))
    monkeypatch.setattr(sa, "listener_pid", lambda _port: "")
    answers = iter([False, True])
    monkeypatch.setattr(sa, "healthy", lambda _port: next(answers))
    assert sa.run(sa.parse(["--port", "4911"])) == 0
    return seen, gh_env


def test_env_signing_pair_is_reused_and_only_its_public_half_published(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", "ENV-PRIVATE-SENTINEL")
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", "ENV-PUB")
    monkeypatch.setattr(sa, "derived_public_key", lambda: "ENV-PUB")
    seen, gh_env = drive_run(tmp_path, monkeypatch, github_env=True)
    assert seen["edPriv"] == "ENV-PRIVATE-SENTINEL"
    assert seen["edPub"] == "ENV-PUB"
    # The x25519 pair still comes from the generator.
    assert (seen["xPriv"], seen["xPub"]) == ("GEN-XPRIV", "GEN-XPUB")
    written = gh_env.read_text()
    assert "ACCOUNT_ED25519_PUBLIC_KEY=ENV-PUB\n" in written
    out = capsys.readouterr()
    assert "ACCOUNT_ED25519_PUBLIC_KEY=ENV-PUB\n" in out.out
    # Not masked: it is public, and the renet build step reads it back.
    assert "::add-mask::ENV-PUB" not in out.out
    for text in (written, out.out, out.err):
        assert "ENV-PRIVATE-SENTINEL" not in text
        assert "ACCOUNT_ED25519_PRIVATE_KEY" not in text


@pytest.mark.parametrize("actions", [True, False])
def test_the_token_mask_line_prints_only_under_actions(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys, actions: bool
) -> None:
    if actions:
        monkeypatch.setenv("GITHUB_ACTIONS", "true")
    else:
        monkeypatch.delenv("GITHUB_ACTIONS", raising=False)
    _seen, gh_env = drive_run(tmp_path, monkeypatch, github_env=True)
    out = capsys.readouterr().out
    assert ("::add-mask::rdt_unit" in out) is actions
    # The $GITHUB_ENV write does not depend on it.
    assert "E2E_ACCOUNT_API_TOKEN=rdt_unit\n" in gh_env.read_text()


def test_a_mismatched_env_pair_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sa, "generate_keys", lambda: dict(FAKE_KEYS))
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", "ENV-PRIVATE-SENTINEL")
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", "ENV-PUB")
    monkeypatch.setattr(sa, "derived_public_key", lambda: "SOME-OTHER-PUB")
    with pytest.raises(sa.LegError, match="not one pair"):
        sa.server_keys()


def test_derived_public_key_matches_a_real_generated_pair(monkeypatch: pytest.MonkeyPatch) -> None:
    """Real node, no fake: the derivation reads the private key from the environment and returns its SPKI half; another pair's private key derives a different one."""
    first, second = sa.generate_keys(), sa.generate_keys()
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", first["edPriv"])
    assert sa.derived_public_key() == first["edPub"]
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", second["edPriv"])
    assert sa.derived_public_key() != first["edPub"]
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", "not-a-key")
    with pytest.raises(sa.LegError, match="could not derive"):
        sa.derived_public_key()


def test_a_public_key_with_trailing_whitespace_still_matches(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(sa, "generate_keys", lambda: dict(FAKE_KEYS))
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", "ENV-PRIVATE-SENTINEL")
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", "ENV-PUB\n")
    monkeypatch.setattr(sa, "derived_public_key", lambda: "ENV-PUB")
    keys = sa.server_keys()
    # Both halves are stored stripped, so the published key and the one a renet build bakes carry no newline.
    assert keys["edPriv"] == "ENV-PRIVATE-SENTINEL"
    assert keys["edPub"] == "ENV-PUB"


def test_node_that_cannot_run_is_named_not_called_a_mismatch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def missing(*_a, **_k):
        raise FileNotFoundError("node")

    monkeypatch.setattr(sa.subprocess, "run", missing)
    with pytest.raises(sa.LegError, match="node could not run"):
        sa.derived_public_key()


@pytest.mark.parametrize(
    "present",
    [(), ("ACCOUNT_ED25519_PUBLIC_KEY",), ("ACCOUNT_ED25519_PRIVATE_KEY",)],
    ids=["none", "public-only", "private-only"],
)
def test_without_both_env_halves_the_keys_are_generated(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys, present: tuple[str, ...]
) -> None:
    for name in ("ACCOUNT_ED25519_PRIVATE_KEY", "ACCOUNT_ED25519_PUBLIC_KEY"):
        monkeypatch.delenv(name, raising=False)
    for name in present:
        monkeypatch.setenv(name, "HALF-SENTINEL")
    seen, _ = drive_run(tmp_path, monkeypatch, github_env=False)
    assert seen == FAKE_KEYS
    out = capsys.readouterr()
    assert "ACCOUNT_ED25519_PUBLIC_KEY=GEN-PUB\n" in out.out
    assert "GEN-PRIV" not in out.out + out.err
    # The twin's last two stdout lines are unchanged, so `tail -2` callers still read them.
    assert out.out.splitlines()[-2:] == [
        "REDIACC_ACCOUNT_SERVER=http://127.0.0.1:4911",
        "E2E_ACCOUNT_API_TOKEN=rdt_unit",
    ]


def test_delta_8_require_env_pair_is_gone() -> None:
    """Delta 8: the flag that demanded the production pair is a usage error, so no workflow can still ask for it and pass."""
    with pytest.raises(ValueError, match="Unknown option: --require-env-pair"):
        sa.parse(["--require-env-pair", "--port", "4911"])
    assert "--require-env-pair" not in sa.USAGE
    assert sa.main(["--require-env-pair"]) == 2


def test_delta_8_a_leg_with_no_env_pair_mints_and_publishes_its_own(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    """The normal CI case: nothing in the environment, a minted pair, and its PUBLIC half in $GITHUB_ENV for the renet build that follows."""
    for name in ("ACCOUNT_ED25519_PRIVATE_KEY", "ACCOUNT_ED25519_PUBLIC_KEY"):
        monkeypatch.delenv(name, raising=False)
    seen, _ = drive_run(tmp_path, monkeypatch, github_env=False)
    assert (seen["edPriv"], seen["edPub"]) == ("GEN-PRIV", "GEN-PUB")
    out = capsys.readouterr()
    assert "ACCOUNT_ED25519_PUBLIC_KEY=GEN-PUB\n" in out.out
    assert "GEN-PRIV" not in out.out + out.err


def test_an_env_pair_still_signs_when_both_halves_match(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """start_backup_plane hands its own pair in; a matching pair is used as given."""
    monkeypatch.setattr(sa, "generate_keys", lambda: dict(FAKE_KEYS))
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", "ENV-PRIVATE-SENTINEL")
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", "ENV-PUB")
    monkeypatch.setattr(sa, "derived_public_key", lambda: "ENV-PUB")
    keys = sa.server_keys()
    assert (keys["edPriv"], keys["edPub"]) == ("ENV-PRIVATE-SENTINEL", "ENV-PUB")
    # The x25519 pair is not the signing pair and still comes from the generator.
    assert (keys["xPriv"], keys["xPub"]) == ("GEN-XPRIV", "GEN-XPUB")


def test_a_mismatched_env_pair_is_still_refused(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The one refusal kept: a private half whose public half is not the one published would sign licences no renet built with that key accepts."""
    monkeypatch.setattr(sa, "generate_keys", lambda: dict(FAKE_KEYS))
    monkeypatch.setenv("ACCOUNT_ED25519_PRIVATE_KEY", "ENV-PRIVATE-SENTINEL")
    monkeypatch.setenv("ACCOUNT_ED25519_PUBLIC_KEY", "ENV-PUB")
    monkeypatch.setattr(sa, "derived_public_key", lambda: "OTHER-PUB")
    with pytest.raises(sa.LegError, match="not one pair"):
        sa.server_keys()


def test_delta_8_emit_pair_prints_two_exports_and_starts_nothing(
    monkeypatch: pytest.MonkeyPatch, capsys
) -> None:
    calls: list[str] = []
    monkeypatch.setattr(sa, "generate_keys", lambda: dict(FAKE_KEYS))

    def fake_run(_opts) -> int:
        calls.append("run")
        return 0

    monkeypatch.setattr(sa, "run", fake_run)
    assert sa.main(["--emit-pair"]) == 0
    assert calls == []
    out = capsys.readouterr().out
    assert out.splitlines() == [
        "export ACCOUNT_ED25519_PRIVATE_KEY=GEN-PRIV",
        "export ACCOUNT_ED25519_PUBLIC_KEY=GEN-PUB",
    ]


def test_delta_8_emit_pair_output_evaluates_to_a_real_pair_in_bash(tmp_path: pathlib.Path) -> None:
    """The workflow form, run for real: the assignment, the eval, then the two variables are set and the public half is the private half's."""
    script = (
        "set -e\n"
        'pair="$(python3 -m rediacc_ci.testrun.start_account --emit-pair)"\n'
        'eval "$pair"\n'
        'test -n "$ACCOUNT_ED25519_PRIVATE_KEY"\n'
        'node -e \'const c=require("crypto");const k=c.createPrivateKey({key:Buffer.from(process.env.ACCOUNT_ED25519_PRIVATE_KEY,"base64"),format:"der",type:"pkcs8"});process.exit(c.createPublicKey(k).export({type:"spki",format:"der"}).toString("base64")===process.env.ACCOUNT_ED25519_PUBLIC_KEY?0:1)\'\n'
    )
    env = {**os.environ, "PYTHONPATH": str(pathlib.Path(sa.__file__).resolve().parents[2])}
    done = subprocess.run(
        ["bash", "-c", script], env=env, cwd=tmp_path, capture_output=True, text=True, check=False
    )
    assert done.returncode == 0, done.stderr


def test_delta_8_a_failed_emit_pair_is_fatal_in_the_workflow_form(tmp_path: pathlib.Path) -> None:
    """Control for the assignment form: a mint that exits 1 stops `bash -e` before the eval."""
    fake = tmp_path / "bin"
    fake.mkdir()
    (fake / "node").write_text("#!/bin/sh\nexit 1\n")
    (fake / "node").chmod(0o755)
    script = (
        "set -e\n"
        'pair="$(python3 -m rediacc_ci.testrun.start_account --emit-pair)"\n'
        'eval "$pair"\n'
        "echo REACHED\n"
    )
    env = {
        **os.environ,
        "PATH": f"{fake}:{os.environ['PATH']}",
        "PYTHONPATH": str(pathlib.Path(sa.__file__).resolve().parents[2]),
    }
    done = subprocess.run(
        ["bash", "-c", script], env=env, cwd=tmp_path, capture_output=True, text=True, check=False
    )
    assert done.returncode != 0
    assert "REACHED" not in done.stdout


def _captured_server_env(monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path) -> dict[str, str]:
    seen: dict[str, str] = {}

    def fake_popen(_argv, **kwargs):
        seen.update(kwargs["env"])
        return object()

    monkeypatch.setattr(sa.subprocess, "Popen", fake_popen)
    sa.start_server(
        sa.Options(), tmp_path, tmp_path / "log", tmp_path / "db.sqlite", dict(FAKE_KEYS)
    )
    return seen


def test_delta_9_a_caller_supplied_api_key_reaches_the_server(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review 047cc812.2: renet's subscription system tests send their own X-API-Key, so the server must run with it."""
    monkeypatch.setenv("ACCOUNT_SERVER_API_KEY", "k" * 64)
    assert _captured_server_env(monkeypatch, tmp_path)["ACCOUNT_SERVER_API_KEY"] == "k" * 64


def test_delta_9_without_a_caller_key_a_fresh_one_is_minted(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("ACCOUNT_SERVER_API_KEY", raising=False)
    key = _captured_server_env(monkeypatch, tmp_path)["ACCOUNT_SERVER_API_KEY"]
    assert re.fullmatch(r"[0-9a-f]{64}", key)
    assert key != "k" * 64


def test_delta_10_the_server_always_holds_a_config_server_key(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Run 41348962671, E2E Backup Browse-At: RustFS exports CONFIG_R2_*, and the node entry then refuses to boot without ACCOUNT_CONFIG_SERVER_KEY."""
    monkeypatch.delenv("ACCOUNT_CONFIG_SERVER_KEY", raising=False)
    key = _captured_server_env(monkeypatch, tmp_path)["ACCOUNT_CONFIG_SERVER_KEY"]
    assert re.fullmatch(r"[0-9a-f]{64}", key)


def test_delta_10_a_caller_config_server_key_is_kept(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("ACCOUNT_CONFIG_SERVER_KEY", "c" * 40)
    assert _captured_server_env(monkeypatch, tmp_path)["ACCOUNT_CONFIG_SERVER_KEY"] == "c" * 40


class ScriptApi(sa.Api):
    """Answers each path from a script of (HTTP code, body) and records the paths called."""

    def __init__(self, script: dict[str, tuple[int, str]]) -> None:
        super().__init__("0", "")
        self.script = script
        self.paths: list[str] = []

    def call(self, _method: str, path: str, body: dict | None = None) -> tuple[int, str]:
        del body
        self.paths.append(path)
        return self.script.get(path, (200, "{}"))


TERMS_OPEN = json.dumps(
    {
        "satisfied": False,
        "current": {"version": "v1", "sha256": "abc"},
        "consentVariant": "DEFAULT",
    }
)


@pytest.mark.parametrize(
    ("status", "needle"),
    [
        ((500, "boom"), "/portal/terms answered HTTP 500"),
        ((200, "[]"), "/portal/terms answered HTTP 200"),
        ((200, json.dumps({"satisfied": "yes"})), "/portal/terms answered HTTP 200"),
        ((200, json.dumps({"satisfied": False})), "names no current version"),
        (
            (200, json.dumps({"satisfied": False, "current": {"version": "v1"}})),
            "names no current version",
        ),
    ],
    ids=["non-200", "not-a-dict", "satisfied-not-bool", "no-current", "no-sha"],
)
def test_accept_terms_refuses_an_unreadable_status_by_name(
    status: tuple[int, str], needle: str
) -> None:
    """Review 5139a19b.1: each guard raises, and nothing is accepted."""
    api = ScriptApi({"/portal/terms": status})
    with pytest.raises(sa.LegError, match=needle):
        sa.accept_terms(api)
    assert "/portal/terms/accept" not in api.paths


def test_accept_terms_refuses_a_2xx_answer_without_accepted_true() -> None:
    """Review 5139a19b.2: HTTP 2xx alone is not an acceptance."""
    api = ScriptApi(
        {"/portal/terms": (200, TERMS_OPEN), "/portal/terms/accept": (200, json.dumps({}))}
    )
    with pytest.raises(sa.LegError, match="acceptance was refused"):
        sa.accept_terms(api)


def test_accept_terms_accepts_when_the_answer_says_accepted() -> None:
    """THE CONTROL of the two tests above: the same script with `accepted: true` passes."""
    api = ScriptApi(
        {
            "/portal/terms": (200, TERMS_OPEN),
            "/portal/terms/accept": (200, json.dumps({"accepted": True})),
        }
    )
    sa.accept_terms(api)
    assert api.paths == ["/portal/terms", "/portal/terms/accept"]


@pytest.mark.parametrize(
    ("script", "needle"),
    [
        ({"/auth/2fa/status": (403, "no")}, "2FA status read was refused"),
        ({"/auth/2fa/status": (200, json.dumps({}))}, "2FA status read was refused"),
        (
            {"/auth/2fa/status": (200, json.dumps({"enabled": False})), "/test/elevate": (403, "")},
            "/test/elevate step was refused",
        ),
        (
            {
                "/auth/2fa/status": (200, json.dumps({"enabled": False})),
                "/test/elevate": (200, json.dumps({"elevated": True})),
                "/auth/2fa/setup": (500, "x"),
            },
            "2FA setup was refused",
        ),
    ],
    ids=["status-refused", "status-no-bool", "elevate-refused", "setup-refused"],
)
def test_ensure_two_factor_refuses_each_failed_step_by_name(
    script: dict[str, tuple[int, str]], needle: str
) -> None:
    """Review 9eee93a6.1: the status, elevate and setup guards each raise."""
    api = ScriptApi(script)
    with pytest.raises(sa.LegError, match=needle):
        sa.ensure_two_factor(api, "owner@example.test")
    assert "/auth/2fa/enable" not in api.paths


def test_ensure_two_factor_does_nothing_when_already_enabled() -> None:
    """THE CONTROL: an enabled account is left alone."""
    api = ScriptApi({"/auth/2fa/status": (200, json.dumps({"enabled": True}))})
    sa.ensure_two_factor(api, "owner@example.test")
    assert api.paths == ["/auth/2fa/status"]


def test_the_server_holds_a_report_signing_pair_that_verifies(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """TEST_MODE report generation stopped at REPORT_KEY_NOT_CONFIGURED: the server needs both REPORT_ED25519_* names, PKCS8/SPKI base64, and a signature by the private half must verify under the public one."""
    for name in (
        "REPORT_ED25519_PRIVATE_KEY",
        "REPORT_ED25519_PUBLIC_KEY",
        "ACCOUNT_ED25519_PRIVATE_KEY",
        "ACCOUNT_ED25519_PUBLIC_KEY",
    ):
        monkeypatch.delenv(name, raising=False)
    keys = sa.server_keys()
    seen: dict[str, str] = {}
    with monkeypatch.context() as patch:
        patch.setattr(sa.subprocess, "Popen", lambda _a, **kw: seen.update(kw["env"]))
        sa.start_server(sa.Options(), tmp_path, tmp_path / "log", tmp_path / "db.sqlite", keys)
    priv, pub = seen["REPORT_ED25519_PRIVATE_KEY"], seen["REPORT_ED25519_PUBLIC_KEY"]
    assert priv != seen["ACCOUNT_ED25519_PRIVATE_KEY"]
    program = (
        'const c=require("crypto");'
        'const k=c.createPrivateKey({key:Buffer.from(process.env.P,"base64"),format:"der",type:"pkcs8"});'
        'const u=c.createPublicKey({key:Buffer.from(process.env.U,"base64"),format:"der",type:"spki"});'
        'const m=Buffer.from("report");const s=c.sign(null,m,k);'
        "process.exit(c.verify(null,m,u,s)?0:1)"
    )
    done = subprocess.run(
        ["node", "-e", program],
        env={**os.environ, "P": priv, "U": pub},
        capture_output=True,
        text=True,
        check=False,
    )
    assert done.returncode == 0, done.stderr
    assert sa.server_keys()["reportPriv"] != keys["reportPriv"]


def _clear_signing_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in (
        "REPORT_ED25519_PRIVATE_KEY",
        "REPORT_ED25519_PUBLIC_KEY",
        "ACCOUNT_ED25519_PRIVATE_KEY",
        "ACCOUNT_ED25519_PUBLIC_KEY",
    ):
        monkeypatch.delenv(name, raising=False)


def test_a_caller_report_pair_is_passed_on_as_given(monkeypatch: pytest.MonkeyPatch) -> None:
    """The caller's REPORT_ED25519_* pair (real node, a matching pair) replaces the minted one, whitespace stripped."""
    _clear_signing_env(monkeypatch)
    pair = sa.generate_keys()
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", pair["edPriv"] + "\n")
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", pair["edPub"])
    keys = sa.server_keys()
    assert (keys["reportPriv"], keys["reportPub"]) == (pair["edPriv"], pair["edPub"])
    # control: with no caller pair a throwaway is minted, so equality above is the pass-through
    _clear_signing_env(monkeypatch)
    assert sa.server_keys()["reportPriv"] != pair["edPriv"]


def test_account_e2e_strips_a_whitespace_padded_caller_report_pair(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """c097d824.1: start_account strips both halves, so account_e2e must too: a matching pair padded with a newline or space is passed on trimmed, not refused as not one pair."""
    _clear_signing_env(monkeypatch)
    pair = sa.generate_keys()
    run = account_e2e.Run.__new__(account_e2e.Run)
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", pair["edPriv"] + "\n")
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", " " + pair["edPub"] + "\n")
    assert run.report_pair() == (pair["edPriv"], pair["edPub"])
    # control: a padded public half of a different key is still refused
    other = sa.generate_keys()
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", other["edPub"] + "\n")
    with pytest.raises(account_e2e.RefusedError, match="not one pair"):
        run.report_pair()


def test_account_e2e_treats_a_whitespace_only_report_half_as_unset(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Review 7d609282.1: a blank REPORT_ED25519_* name is unset, as in start_account's server_keys, so a throwaway pair is minted; a real pair beside it is still checked."""
    _clear_signing_env(monkeypatch)
    pair = sa.generate_keys()
    run = account_e2e.Run.__new__(account_e2e.Run)
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", " \n")
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", "\t ")
    minted = run.report_pair()
    assert minted[0].strip()
    assert minted[1].strip()
    # a blank half beside a real one is half a pair: ignored, never passed on
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", pair["edPriv"])
    assert run.report_pair()[0] != pair["edPriv"]
    # control: both halves real and matching are passed on
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", pair["edPub"])
    assert run.report_pair() == (pair["edPriv"], pair["edPub"])


def test_a_mismatched_caller_report_pair_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_signing_env(monkeypatch)
    first, second = sa.generate_keys(), sa.generate_keys()
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", first["edPriv"])
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", second["edPub"])
    with pytest.raises(
        sa.LegError, match="REPORT_ED25519_PRIVATE_KEY and REPORT_ED25519_PUBLIC_KEY"
    ):
        sa.server_keys()


def test_half_a_caller_report_pair_is_ignored(monkeypatch: pytest.MonkeyPatch) -> None:
    _clear_signing_env(monkeypatch)
    pair = sa.generate_keys()
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", pair["edPriv"])
    keys = sa.server_keys()
    assert keys["reportPriv"] != pair["edPriv"]


def _report_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(sa, "generate_keys", lambda: {"edPriv": "g", "edPub": "g"})
    for name in ("ACCOUNT_ED25519_PRIVATE_KEY", "ACCOUNT_ED25519_PUBLIC_KEY"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", "REPORT-PRIV")
    monkeypatch.setenv("REPORT_ED25519_PUBLIC_KEY", "REPORT-PUB")


def test_a_matching_report_pair_is_taken(monkeypatch: pytest.MonkeyPatch) -> None:
    """153d0c38.4: the report key's own value is what gets derived."""
    _report_env(monkeypatch)
    seen: list[str | None] = []

    def derive(private: str | None = None, label: str = "signing") -> str:
        del label
        seen.append(private)
        return "REPORT-PUB"

    monkeypatch.setattr(sa, "derived_public_key", derive)
    keys = sa.server_keys()
    assert seen == ["REPORT-PRIV"]
    assert (keys["reportPriv"], keys["reportPub"]) == ("REPORT-PRIV", "REPORT-PUB")


def test_a_mismatched_report_pair_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    _report_env(monkeypatch)

    def derive(private: str | None = None, label: str = "signing") -> str:
        del private, label
        return "OTHER"

    monkeypatch.setattr(sa, "derived_public_key", derive)
    with pytest.raises(sa.LegError, match="REPORT_ED25519_PRIVATE_KEY and REPORT_ED25519_PUBLIC"):
        sa.server_keys()


def test_an_underivable_report_key_is_named_as_the_report_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """153d0c38.5: the error names the report key, not the signing key."""
    _report_env(monkeypatch)
    monkeypatch.setenv("REPORT_ED25519_PRIVATE_KEY", "not-a-key")
    with pytest.raises(sa.LegError, match="report signing private key"):
        sa.server_keys()
