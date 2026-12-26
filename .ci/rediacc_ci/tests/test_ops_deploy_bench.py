"""rediacc_ci.ops.deploy_bench.seed_root: the bench root principal is created once and confirmed after.

A real local HTTP server stands in for the account Worker's POST /account/api/v1/auth/register (and 404s any other path), so the curl the module runs is the curl under test.
"""

import inspect
import json
import subprocess
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from typing import Any

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import set_account_worker_secrets
from rediacc_ci.legal.entity import OPTIONAL_VAULT_NAMES, UNBOUND_VAULT_NAMES
from rediacc_ci.ops import deploy_bench, login_bench
from rediacc_ci.proof import live_tier
from rediacc_ci.tests.test_proof_surfaces import World, _write
from rediacc_ci.well_known import BENCH_ORIGIN, CONTACT_EMAIL, NOTIFY_NOREPLY_EMAIL

pytestmark = pytest.mark.usefixtures("regions_in_tmp")


REGISTER_PATH = "/account/api/v1/auth/register"
# The [assets] block deploy_bench requires before it builds the keyless portal (bench_assets_refusal).
BENCH_ASSETS_TOML = (
    '[assets]\ndirectory = "./bench/dist"\n'
    '\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-bench"\n'
    'database_id = "11111111-1111-4111-8111-111111111111"\n'
)


class _Server:
    def __init__(self, refuse=None):
        self.users: set[str] = set()
        self.bodies: list[dict] = []
        self.reset_with: list[dict] = []
        self.forgot_for: list[str] = []
        self.refuse = refuse
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
                outer.bodies.append(body)
                # The Worker serves its API under /account/api/v1 (private/account/src/routes/index.ts); any other path is the live 404 a bare /auth/register got on 2026-10-26.
                status: int
                answer: dict
                if self.path.endswith("/auth/forgot"):
                    outer.forgot_for.append(body["email"])
                    status, answer = 200, {"message": "sent"}
                elif self.path.endswith("/auth/reset"):
                    outer.reset_with.append(body)
                    ok = body["token"] == "tok_ABC-123"
                    status, answer = (200, {"reset": True}) if ok else (400, {"error": "bad"})
                elif self.path != REGISTER_PATH:
                    status, answer = 404, {}
                elif outer.refuse:
                    status, answer = outer.refuse
                elif body["email"] in outer.users:
                    status, answer = 409, {"error": "exists", "code": "EMAIL_EXISTS"}
                else:
                    outer.users.add(body["email"])
                    status, answer = 201, {"user": {"email": body["email"]}}
                data = json.dumps(answer).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        self.httpd = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = "http://127.0.0.1:%d" % self.httpd.server_port
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


PASSWORD = "stored-bench-root-pw"


@pytest.fixture(autouse=True)
def _stored_password(monkeypatch):
    monkeypatch.setenv(deploy_bench.ROOT_LOGIN_ENV, PASSWORD)


@pytest.fixture
def server():
    made = []

    def make(refuse=None):
        made.append(_Server(refuse))
        return made[-1]

    yield make
    for s in made:
        s.close()


def test_first_run_creates_and_second_is_a_noop(server):
    srv = server()
    slept: list[float] = []
    assert deploy_bench.seed_root(srv.url, "root@example.test", sleep=slept.append) == "created"
    assert deploy_bench.seed_root(srv.url, "root@example.test", sleep=slept.append) == "exists"
    assert srv.users == {"root@example.test"}
    assert slept == []
    # The stored value, on both runs: a run never invents a password the next run cannot know.
    assert [b["password"] for b in srv.bodies] == [PASSWORD, PASSWORD]


def test_refusal_is_a_named_error_without_the_password(server):
    srv = server(refuse=(400, {"error": "Validation error"}))
    with pytest.raises(deploy_bench.SeedError) as exc:
        deploy_bench.seed_root(srv.url, "root@example.test", sleep=lambda _: None)
    message = str(exc.value)
    assert "HTTP 400: Validation error" in message
    assert "ISSUER_OWNER_UNKNOWN" in message
    assert srv.bodies[0]["password"] not in message
    assert len(srv.bodies) == 1  # a 4xx is final, not retried


def test_server_errors_are_retried_then_named(server):
    srv = server(refuse=(503, {"error": "warming"}))
    slept: list[float] = []
    with pytest.raises(deploy_bench.SeedError, match="HTTP 503"):
        deploy_bench.seed_root(srv.url, "root@example.test", attempts=3, sleep=slept.append)
    assert len(srv.bodies) == 3
    assert slept == [5, 5]


def test_unreachable_server_is_named(server):
    srv = server()
    url = srv.url
    srv.close()
    with pytest.raises(deploy_bench.SeedError, match="no HTTP answer"):
        deploy_bench.seed_root(url, "root@example.test", attempts=1, sleep=lambda _: None)


def test_missing_root_email_is_named(monkeypatch):
    monkeypatch.delenv("ROOT_EMAIL", raising=False)
    with pytest.raises(deploy_bench.SeedError, match="ROOT_EMAIL is not set"):
        deploy_bench.seed_root("http://127.0.0.1:1")


def test_main_rejects_other_arguments_but_takes_seed_root(monkeypatch):
    assert deploy_bench.main(["--dry-run"]) == 2
    monkeypatch.setenv("REDIACC_BWS_PROFILES", deploy_bench.PROFILE)
    seen: list[int] = []

    def fake(*_a, **_k) -> str:
        seen.append(1)
        return "exists"

    monkeypatch.setattr(deploy_bench, "seed_root", fake)
    assert deploy_bench.main(["--seed-root"]) == 0
    assert seen == [1]


def test_curl_is_bounded_so_a_silent_worker_cannot_hang_the_seed(monkeypatch):
    seen: list[list[str]] = []

    def fake_run(argv, **_kwargs):
        seen.append(argv)
        return subprocess.CompletedProcess(argv, 28, stdout="", stderr="timed out")

    monkeypatch.setattr(deploy_bench.subprocess, "run", fake_run)
    with pytest.raises(deploy_bench.SeedError, match="no HTTP answer"):
        deploy_bench.seed_root(
            "http://x.test", "root@example.test", attempts=2, sleep=lambda _: None
        )
    assert len(seen) == 2
    argv = seen[0]
    assert argv[argv.index("--max-time") + 1] == str(deploy_bench.CURL_MAX_TIME_S)
    assert "--connect-timeout" in argv


def test_seed_only_needs_curl_but_not_npx(monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", deploy_bench.PROFILE)
    monkeypatch.setattr(
        deploy_bench.shutil, "which", lambda cmd: None if cmd == "npx" else "/bin/x"
    )
    monkeypatch.setattr(deploy_bench, "seed_root", lambda *_a, **_k: "exists")
    assert deploy_bench.main(["--seed-root"]) == 0


def test_seed_step_names_the_address(monkeypatch):
    monkeypatch.setenv("ROOT_EMAIL", "root@example.test")
    steps: list[str] = []
    monkeypatch.setattr(deploy_bench.log, "step", steps.append)
    monkeypatch.setattr(deploy_bench.log, "info", lambda _m: None)
    monkeypatch.setattr(deploy_bench, "seed_root", lambda *_a, **_k: "created")
    deploy_bench._seed_and_report()
    assert "root@example.test" in steps[0]
    assert "(ROOT_EMAIL)" not in steps[0]


def test_unset_or_short_stored_password_is_a_named_error_before_any_request(monkeypatch, server):
    srv = server()
    monkeypatch.delenv(deploy_bench.ROOT_LOGIN_ENV)
    with pytest.raises(deploy_bench.SeedError, match="BENCH_ROOT_PASSWORD is not set"):
        deploy_bench.seed_root(srv.url, "root@example.test")
    monkeypatch.setenv(deploy_bench.ROOT_LOGIN_ENV, "short")
    with pytest.raises(deploy_bench.SeedError, match=r"8 to 128 characters .*not 5"):
        deploy_bench.seed_root(srv.url, "root@example.test")
    assert srv.bodies == []


def test_a_403_names_the_bench_access_fix(server):
    srv = server(refuse=(403, {}))
    with pytest.raises(deploy_bench.SeedError) as exc:
        deploy_bench.seed_root(srv.url, "root@example.test", sleep=lambda _: None)
    assert "HTTP 403" in str(exc.value)
    assert "rediacc_ci.ops.bench_access add-current" in str(exc.value)


def test_deploy_refuses_an_unset_password_before_the_first_remote_write(monkeypatch, tmp_path):
    worker = tmp_path / "workers" / "account"
    worker.mkdir(parents=True)
    (worker / deploy_bench.CONFIG).write_text(BENCH_ASSETS_TOML)
    monkeypatch.delenv(deploy_bench.ROOT_LOGIN_ENV)
    ran: list[str] = []
    monkeypatch.setattr(deploy_bench, "secrets_payload", lambda *_a, **_k: {"K": "v"})
    monkeypatch.setattr(deploy_bench, "_run", lambda argv, *_a, **_k: ran.append(argv[0]))
    with pytest.raises(deploy_bench.SeedError, match="BENCH_ROOT_PASSWORD"):
        deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    assert ran == []


def test_set_root_password_runs_the_reset_flow_from_the_captured_mail(server):
    srv = server()
    queries: list[str] = []

    def rows(sql):
        queries.append(sql)
        link = f"Reset: {BENCH_ORIGIN}/account/reset-password?token=tok_ABC-123 ok"
        return [{"text_body": link}]

    deploy_bench.set_root_password(srv.url, "root@example.test", rows=rows)
    assert srv.forgot_for == ["root@example.test"]
    assert srv.reset_with == [{"token": "tok_ABC-123", "password": PASSWORD}]
    assert "recipient = 'root@example.test'" in queries[0]
    assert "kind = 'password-reset'" in queries[0]


def test_set_root_password_waits_for_the_mail_then_names_its_absence(server):
    srv = server()
    slept: list[float] = []
    with pytest.raises(deploy_bench.SeedError, match="no password-reset mail") as exc:
        deploy_bench.set_root_password(
            srv.url, "root@example.test", sleep=slept.append, rows=lambda _s: []
        )
    assert len(slept) == deploy_bench.MAIL_ATTEMPTS - 1
    assert srv.reset_with == []
    assert PASSWORD not in str(exc.value)


def test_set_root_password_refuses_an_address_that_is_not_plain():
    with pytest.raises(deploy_bench.SeedError, match="not a plain address"):
        deploy_bench.set_root_password(
            "http://127.0.0.1:1", "x'; DROP TABLE users;--@e.test", rows=lambda _s: []
        )


def test_main_takes_set_root_password(monkeypatch):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", deploy_bench.PROFILE)
    seen: list[int] = []
    monkeypatch.setattr(deploy_bench, "set_root_password", lambda **_k: seen.append(1))
    monkeypatch.setenv("ROOT_EMAIL", "root@example.test")
    assert deploy_bench.main(["--set-root-password"]) == 0
    assert seen == [1]


def test_deploy_seeds_the_root_after_the_secrets_push(monkeypatch, tmp_path):
    worker = tmp_path / "workers" / "account"
    worker.mkdir(parents=True)
    (worker / deploy_bench.CONFIG).write_text(BENCH_ASSETS_TOML)
    (worker / "node_modules").mkdir()
    web = tmp_path / "private" / "account" / "web"
    (web / "node_modules").mkdir(parents=True)
    for name in (
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
        "CF_GLOBAL_API_KEY",
        "CF_API_KEY",
        "CF_EMAIL",
    ):
        monkeypatch.setenv(name, "x")
    events: list[str] = []
    monkeypatch.setattr(deploy_bench, "secrets_payload", lambda *_a, **_k: {"K": "v"})
    monkeypatch.setattr(deploy_bench.cf_auth, "await_propagation", lambda _a: None)
    monkeypatch.setattr(deploy_bench.bench_preflight, "lockfile", lambda _p: 0)
    monkeypatch.setattr(deploy_bench.bench_preflight, "buckets", lambda _c: 0)
    monkeypatch.setattr(deploy_bench, "capture_bookmark", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench, "_rotation_check", lambda _r: events.append("rotation"))
    monkeypatch.setattr(deploy_bench, "_remove_retired_secrets", lambda *_a, **_k: [])
    monkeypatch.setattr(deploy_bench, "smoke", lambda *_a, **_k: None)

    def fake_run(argv, *_a, **_k):
        events.append(" ".join(argv[:5]))
        return "Current Version ID: " + VID

    monkeypatch.setattr(deploy_bench, "_run", fake_run)
    monkeypatch.setattr(deploy_bench, "_seed_and_report", lambda *_a, **_k: events.append("seed"))
    recorded: list[tuple[str, str]] = []

    def fake_record(_r, out, live, *_a):
        events.append("record")
        recorded.append((out, live))

    monkeypatch.setattr(deploy_bench, "record_version", fake_record)
    monkeypatch.setattr(deploy_bench.deploy_record, "worker_version", lambda *_a: (True, "live"))
    deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    assert recorded == [("Current Version ID: " + VID, "live")]
    assert events[-1] == "record"
    assert events[-2] == "seed"
    assert events[-3] == "npx --no-install wrangler secret bulk"
    assert events.count("seed") == 1


VID = "0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"


def _fake_identity(_root, surfaces):
    return {
        "tree": "t",
        "head": "h",
        "dirty": [],
        "inputs": "i",
        "surfaces": sorted(surfaces),
        "submodules": {},
        "renet": None,
    }


def test_a_parsed_version_id_writes_bench_json(monkeypatch, tmp_path):
    monkeypatch.setattr(deploy_bench.receipt, "identity", _fake_identity)
    out = "Uploaded\nDeployed rediacc-account-bench\nCurrent Version ID: %s\n" % VID
    got = deploy_bench.record_version(tmp_path, out, VID)
    written = json.loads((tmp_path / ".ci/cache/live-deploys/bench-eu.json").read_text())
    assert written == got
    assert written["version_id"] == VID
    assert written["head"] == "h"
    assert written["surfaces"] == ["account", "account-worker"]
    assert written["at"].endswith("Z")
    assert set(written) >= {"version_id", "head", "tree", "dirty", "submodules", "at"}


def test_the_live_version_after_the_secrets_push_is_the_recorded_one(monkeypatch, tmp_path):
    monkeypatch.setattr(deploy_bench.receipt, "identity", _fake_identity)
    live = "bb3e1ba3-ef59-4a56-9926-1e6a6ec47cec"
    got = deploy_bench.record_version(tmp_path, "Current Version ID: " + VID, live)
    assert got["version_id"] == live
    assert got["deployed_version_id"] == VID


def test_output_without_a_version_id_is_a_named_error_and_writes_nothing(monkeypatch, tmp_path):
    monkeypatch.setattr(deploy_bench.receipt, "identity", _fake_identity)
    with pytest.raises(deploy_bench.DeployError, match="Current Version ID"):
        deploy_bench.record_version(tmp_path, "Deployed rediacc-account-bench\n", VID)
    assert not (tmp_path / ".ci/cache/live-deploys/bench-eu.json").exists()


def test_an_existing_bench_json_is_overwritten(monkeypatch, tmp_path):
    monkeypatch.setattr(deploy_bench.receipt, "identity", _fake_identity)
    path = tmp_path / ".ci/cache/live-deploys/bench-eu.json"
    path.parent.mkdir(parents=True)
    path.write_text('{"version_id": "old"}')
    deploy_bench.record_version(tmp_path, "Current Version ID: " + VID, VID)
    assert json.loads(path.read_text())["version_id"] == VID


def test_a_blank_live_version_is_refused_not_replaced_by_the_printed_id(monkeypatch, tmp_path):
    monkeypatch.setattr(deploy_bench.receipt, "identity", _fake_identity)
    blanks: tuple[Any, ...] = ("", "  ", None)
    for blank in blanks:
        with pytest.raises(deploy_bench.DeployError, match="live bench version"):
            deploy_bench.record_version(tmp_path, "Current Version ID: " + VID, blank)
    assert not (tmp_path / ".ci/cache/live-deploys/bench-eu.json").exists()


def test_a_missing_live_version_after_the_deploy_fails_the_deploy(monkeypatch, tmp_path):
    worker = tmp_path / "workers" / "account"
    worker.mkdir(parents=True)
    (worker / deploy_bench.CONFIG).write_text(BENCH_ASSETS_TOML)
    (worker / "node_modules").mkdir()
    (tmp_path / "private/account/web/node_modules").mkdir(parents=True)
    for name in (
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_ACCOUNT_ID",
        "CF_GLOBAL_API_KEY",
        "CF_API_KEY",
        "CF_EMAIL",
    ):
        monkeypatch.setenv(name, "x")
    monkeypatch.setattr(deploy_bench, "secrets_payload", lambda *_a, **_k: {"K": "v"})
    monkeypatch.setattr(deploy_bench.cf_auth, "await_propagation", lambda _a: None)
    monkeypatch.setattr(deploy_bench.bench_preflight, "lockfile", lambda _p: 0)
    monkeypatch.setattr(deploy_bench.bench_preflight, "buckets", lambda _c: 0)
    monkeypatch.setattr(deploy_bench, "capture_bookmark", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench, "_rotation_check", lambda _r: None)
    monkeypatch.setattr(deploy_bench, "_remove_retired_secrets", lambda *_a, **_k: [])
    monkeypatch.setattr(deploy_bench, "smoke", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench, "_run", lambda *_a, **_k: "Current Version ID: " + VID)
    monkeypatch.setattr(deploy_bench, "_seed_and_report", lambda *_a, **_k: None)
    wrote: list[str] = []
    monkeypatch.setattr(deploy_bench, "record_version", lambda *_a, **_k: wrote.append("x"))
    for answer in ((False, None), (True, None)):
        monkeypatch.setattr(deploy_bench.deploy_record, "worker_version", lambda *_a, a=answer: a)
        with pytest.raises(deploy_bench.DeployError, match="no live version"):
            deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    assert wrote == []


def test_captured_output_is_echoed_as_it_arrives_and_returned(capsys, tmp_path):
    out = deploy_bench._run(
        ["python3", "-c", "import sys; print('a'); print('b', file=sys.stderr)"],
        tmp_path,
        "echo",
        capture=True,
    )
    assert sorted(out.splitlines()) == ["a", "b"]
    assert sorted(capsys.readouterr().out.splitlines()) == ["a", "b"]
    with pytest.raises(deploy_bench.DeployError, match="exit 3"):
        deploy_bench._run(["python3", "-c", "raise SystemExit(3)"], tmp_path, "x", capture=True)


def test_captured_run_whose_child_exits_without_reading_stdin_reports_its_own_failure(
    capsys, tmp_path
):
    """c7233ce0.1: a child that exits before consuming stdin raises DeployError (not BrokenPipeError) and its output is still echoed."""
    script = "import sys; print('wrangler: bad token'); sys.exit(4)"
    with pytest.raises(deploy_bench.DeployError, match="exit 4"):
        deploy_bench._run(
            ["python3", "-c", script],
            tmp_path,
            "secret put",
            stdin="x" * (8 * 1024 * 1024),
            capture=True,
        )
    assert "wrangler: bad token" in capsys.readouterr().out


def test_captured_run_feeds_stdin_to_a_child_that_reads_it(tmp_path):
    out = deploy_bench._run(
        ["python3", "-c", "import sys; print(sys.stdin.read().upper())"],
        tmp_path,
        "echo",
        stdin="abc",
        capture=True,
    )
    assert out.strip() == "ABC"


def _bench_env(monkeypatch, **overrides):
    values = {
        "ACCOUNT_ED25519_PUBLIC_KEY": "e2",
        "ACCOUNT_X25519_PRIVATE_KEY": "x1",
        "ACCOUNT_X25519_PUBLIC_KEY": "x2",
        "ACCOUNT_SERVER_API_KEY": "ak",
        "ACCOUNT_JWT_SECRET": "jw",
        "FREE_LICENSE_HMAC_KEY": "hm",
        "FREE_BUDGET_KEY": "fb",
        "ACCOUNT_AE_READ_TOKEN": "ae-read",
        "AI_GATEWAY_LOGS_TOKEN": "ai-logs",
        "ACCOUNT_CONFIG_SERVER_KEY": "ck",
        "ACCOUNT_BACKUP_STORE_KEK": "kk",
        "REPORT_ED25519_PRIVATE_KEY": "rp",
        "REPORT_ED25519_PUBLIC_KEY": "rq",
        "ROOT_EMAIL": "root@example.invalid",
        "AWS_SES_ACCESS_KEY_ID": "sk",
        "AWS_SES_SECRET_ACCESS_KEY": "ss",
        "CLOUDFLARE_TURNSTILE_SECRET_KEY": "ts",
        "OBS_OTLP_CREDENTIALS": '{"user":"u","pass":"p"}',
        **overrides,
    }
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(deploy_bench, "_backup_values", lambda: ("https://e", "bk", "bs"))
    monkeypatch.setattr(deploy_bench, "bench_bucket", lambda *_a, **_k: "bucket")


def test_the_payload_carries_the_config_server_key(monkeypatch):
    """Layer 3 of the config store: the bench key reaches the Worker under its Worker name (PLAN-config-server-key K2)."""
    _bench_env(monkeypatch)
    payload = deploy_bench.secrets_payload()
    assert payload["ACCOUNT_CONFIG_SERVER_KEY"] == "ck"
    assert "CONFIG_SERVER_KEY" not in payload


def test_the_payload_sender_defaults_to_the_product_zone_notify_host(monkeypatch):
    """Without AWS_SES_FROM the bench Worker sends from noreply@notify.rediacc.cloud, and an explicit value wins."""
    _bench_env(monkeypatch)
    monkeypatch.delenv("AWS_SES_FROM", raising=False)
    assert deploy_bench.secrets_payload()["AWS_SES_FROM"] == NOTIFY_NOREPLY_EMAIL
    monkeypatch.setenv("AWS_SES_FROM", "x@example.test")
    assert deploy_bench.secrets_payload()["AWS_SES_FROM"] == "x@example.test"


SENDER_KEYS = {
    "CONTACT_FROM_EMAIL": "contact@notify.rediacc.cloud",
    "ALERTS_FROM_EMAIL": "alerts@notify.rediacc.cloud",
    "CONTACT_NOTIFY_EMAIL": CONTACT_EMAIL,
    "ALERTS_NOTIFY_EMAIL": "alerts@rediacc.io",
}


def test_the_contact_default_is_the_well_known_address() -> None:
    """The contact form's default recipient is the well-known CONTACT_EMAIL itself; its value is pinned once, in .ci/config/well-known.env, which check:ci-literal-sources keeps the single source."""
    assert deploy_bench.DEFAULT_CONTACT_NOTIFY == CONTACT_EMAIL
    assert "@" in CONTACT_EMAIL


def test_the_payload_carries_the_four_sender_defaults_and_an_explicit_value_wins(monkeypatch):
    """The bench Worker gets the contact and alerts senders and recipients of Design 2 when the profile binds none; one explicit value overrides only its own key (PLAN-email-sender-separation E1)."""
    _bench_env(monkeypatch)
    for name in SENDER_KEYS:
        monkeypatch.delenv(name, raising=False)
    payload = deploy_bench.secrets_payload()
    assert {name: payload[name] for name in SENDER_KEYS} == SENDER_KEYS
    monkeypatch.setenv("ALERTS_NOTIFY_EMAIL", "ops@example.test")
    payload = deploy_bench.secrets_payload()
    assert payload["ALERTS_NOTIFY_EMAIL"] == "ops@example.test"
    assert {n: payload[n] for n in SENDER_KEYS if n != "ALERTS_NOTIFY_EMAIL"} == {
        n: v for n, v in SENDER_KEYS.items() if n != "ALERTS_NOTIFY_EMAIL"
    }


def test_the_bench_payload_never_carries_the_production_ingest_token(monkeypatch):
    """Review 6897a98b.1/.2: bench pushes an empty OPS_HEALTH_INGEST_TOKEN even when a job-level env exports the production bearer, so its `cron-<region>-*` source cannot answer for the production Worker."""
    _bench_env(monkeypatch)
    monkeypatch.delenv("OPS_HEALTH_INGEST_TOKEN", raising=False)
    assert deploy_bench.secrets_payload()["OPS_HEALTH_INGEST_TOKEN"] == ""
    monkeypatch.setenv("OPS_HEALTH_INGEST_TOKEN", "production-bearer")
    payload = deploy_bench.secrets_payload()
    assert payload["OPS_HEALTH_INGEST_TOKEN"] == ""
    assert "production-bearer" not in json.dumps(payload)


def test_the_payload_carries_the_backup_store_kek(monkeypatch):
    """The bench KEK reaches the Worker under its Worker name, and an empty one refuses the push."""
    _bench_env(monkeypatch)
    assert deploy_bench.secrets_payload()["ACCOUNT_BACKUP_STORE_KEK"] == "kk"
    _bench_env(monkeypatch, ACCOUNT_BACKUP_STORE_KEK="")
    with pytest.raises(deploy_bench.DeployError, match="ACCOUNT_BACKUP_STORE_KEK"):
        deploy_bench.secrets_payload()


def test_the_payload_carries_the_ae_read_token(monkeypatch):
    """PLAN-d1-scaling W2: the bench Worker gets the Analytics Engine read token; an empty one refuses the push."""
    _bench_env(monkeypatch)
    assert deploy_bench.secrets_payload()["ACCOUNT_AE_READ_TOKEN"] == "ae-read"
    _bench_env(monkeypatch, ACCOUNT_AE_READ_TOKEN="")
    with pytest.raises(deploy_bench.DeployError, match="ACCOUNT_AE_READ_TOKEN"):
        deploy_bench.secrets_payload()


def test_the_payload_carries_the_free_license_hmac_key(monkeypatch):
    """The free-licence HMAC key reaches the bench Worker under its own name, and an empty one refuses the push."""
    _bench_env(monkeypatch)
    assert deploy_bench.secrets_payload()["FREE_LICENSE_HMAC_KEY"] == "hm"
    _bench_env(monkeypatch, FREE_LICENSE_HMAC_KEY="")
    with pytest.raises(deploy_bench.DeployError, match="FREE_LICENSE_HMAC_KEY"):
        deploy_bench.secrets_payload()


def test_an_empty_config_server_key_refuses_the_bench_push(monkeypatch):
    _bench_env(monkeypatch, ACCOUNT_CONFIG_SERVER_KEY="")
    with pytest.raises(deploy_bench.DeployError, match="ACCOUNT_CONFIG_SERVER_KEY"):
        deploy_bench.secrets_payload()


def _deploy_bench_profile() -> dict:
    supply = json.loads(paths.from_root(".ci", "config", "secret-supply.json").read_text("utf-8"))
    return supply["consumers"]["deploy-bench-eu"]


FIVE = (
    "ACCOUNT_ED25519_PUBLIC_KEY",
    "ACCOUNT_X25519_PRIVATE_KEY",
    "ACCOUNT_X25519_PUBLIC_KEY",
    "ACCOUNT_SERVER_API_KEY",
    "ACCOUNT_JWT_SECRET",
)


def test_bench_binds_the_five_unaliased_production_names():
    """Operator rulings 2026-10-27 and 2026-10-29: bench binds the unsuffixed production session names and the ED25519 public key, never a `_DEV` one and never the ED25519 private key (the signers hold it)."""
    required = _deploy_bench_profile()["required"]
    for name in FIVE:
        assert name in required
    assert not any(line.startswith(FIVE) and "_DEV" in line for line in required)
    assert "ACCOUNT_ED25519_PRIVATE_KEY" not in required


# --------------------------------------------------------------------------- The keyless bench portal never lands where production uploads from (2026-10-28) ---------------------------------------------------------------------------


def test_the_real_bench_config_builds_outside_the_production_assets():
    worker = paths.repo_root() / "workers" / "account"
    assert deploy_bench.bench_assets_refusal(worker) is None
    out = deploy_bench.portal_out_dir(worker)
    assert worker / "dist" not in out.parents
    assert out == worker / "bench" / "dist" / "account"


@pytest.mark.parametrize(
    ("toml", "needle"),
    [
        # The 2026-10-28 shape: bench serving, and so building, the production directory.
        ('[assets]\ndirectory = "./dist"\n', "not ./bench/dist"),
        ('[assets]\ndirectory = "./dist/bench"\n', "not ./bench/dist"),
        ("", "not ./bench/dist"),
        ("[assets\n", "cannot be read"),
    ],
)
def test_a_bench_config_that_points_at_production_assets_is_refused(tmp_path, toml, needle):
    (tmp_path / deploy_bench.CONFIG).write_text(toml)
    refusal = deploy_bench.bench_assets_refusal(tmp_path)
    assert refusal is not None
    assert needle in refusal


def _deploy_world(monkeypatch, tmp_path, toml, events):
    worker = tmp_path / "workers" / "account"
    worker.mkdir(parents=True)
    (worker / deploy_bench.CONFIG).write_text(toml)
    (worker / "node_modules").mkdir()
    (tmp_path / "private/account/web/node_modules").mkdir(parents=True)
    for name in ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"):
        monkeypatch.setenv(name, "x")
    monkeypatch.setattr(deploy_bench, "secrets_payload", lambda *_a, **_k: {"K": "v"})
    monkeypatch.setattr(deploy_bench, "root_password", lambda: "p")
    monkeypatch.setattr(deploy_bench.cf_auth, "await_propagation", lambda _a: None)
    monkeypatch.setattr(deploy_bench.bench_preflight, "lockfile", lambda _p: 0)
    monkeypatch.setattr(deploy_bench.bench_preflight, "buckets", lambda _c: 0)
    monkeypatch.setattr(deploy_bench, "capture_bookmark", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench, "_rotation_check", lambda _r: None)
    monkeypatch.setattr(deploy_bench, "_remove_retired_secrets", lambda *_a, **_k: [])
    monkeypatch.setattr(deploy_bench, "smoke", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench, "_seed_and_report", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench, "record_version", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench.deploy_record, "worker_version", lambda *_a: (True, "live"))
    monkeypatch.setattr(
        deploy_bench,
        "_run",
        lambda argv, *_a, **_k: events.append(list(argv)) or "Current Version ID: " + VID,
    )
    return worker


def test_the_bench_build_writes_into_bench_dist_and_never_dist(monkeypatch, tmp_path):
    events: list[list[str]] = []
    worker = _deploy_world(monkeypatch, tmp_path, BENCH_ASSETS_TOML, events)
    deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    builds = [e for e in events if "vite" in e]
    assert len(builds) == 1
    out = builds[0][builds[0].index("--outDir") + 1]
    assert out == str(worker / "bench" / "dist" / "account")
    assert str(worker / "dist") not in out


def test_a_bench_config_on_production_assets_stops_before_any_build_or_write(monkeypatch, tmp_path):
    events: list[list[str]] = []
    _deploy_world(monkeypatch, tmp_path, '[assets]\ndirectory = "./dist"\n', events)
    with pytest.raises(deploy_bench.DeployError, match=r"not \./bench/dist"):
        deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    assert events == []


def test_a_queue_preflight_failure_refuses_before_any_build_or_write(monkeypatch, tmp_path):
    """The replicate queues the bench Worker binds are checked (and created) before the build, the migrations and the deploy."""
    events: list[list[str]] = []
    _deploy_world(monkeypatch, tmp_path, BENCH_ASSETS_TOML, events)
    seen: list[str] = []

    def refuse(config, _env):
        seen.append(config.name)
        raise deploy_bench.deploy_account.QueuePreflightError("queue create failed")

    monkeypatch.setattr(deploy_bench.deploy_account, "check_queues", refuse)
    with pytest.raises(deploy_bench.DeployError, match="queue create failed"):
        deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    assert seen == [deploy_bench.CONFIG]
    assert events == []


def _declare(directory, *deps, dev=()):
    directory.mkdir(parents=True, exist_ok=True)
    doc = {"dependencies": dict.fromkeys(deps, "1.0.0"), "devDependencies": dict.fromkeys(dev, "1")}
    (directory / "package.json").write_text(json.dumps(doc))


def _install(node_modules, name):
    (node_modules / name).mkdir(parents=True)
    (node_modules / name / "package.json").write_text("{}")


def test_a_declared_dependency_missing_from_node_modules_is_refused_before_any_build(
    monkeypatch, tmp_path
):
    """2026-11-25: the lockfile preflight passed while tw-animate-css, declared in private/account/web/package.json, was absent from node_modules, and vite then failed `Can't resolve 'tw-animate-css'`. The preflight now names it and the exact fix before anything builds."""
    events: list[list[str]] = []
    _deploy_world(monkeypatch, tmp_path, BENCH_ASSETS_TOML, events)
    web = tmp_path / "private" / "account" / "web"
    _declare(web, "react", "tw-animate-css")
    _install(web / "node_modules", "react")
    with pytest.raises(deploy_bench.DeployError) as raised:
        deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    assert "declares tw-animate-css," in str(raised.value)
    assert str(raised.value).endswith("fix: npm ci --prefix %s" % web)
    assert events == []


def test_every_declared_dependency_installed_passes_the_preflight(monkeypatch, tmp_path):
    """Control: the same world with tw-animate-css installed builds."""
    events: list[list[str]] = []
    _deploy_world(monkeypatch, tmp_path, BENCH_ASSETS_TOML, events)
    web = tmp_path / "private" / "account" / "web"
    _declare(web, "react", "tw-animate-css")
    _install(web / "node_modules", "react")
    _install(web / "node_modules", "tw-animate-css")
    deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path)
    assert any("vite" in e for e in events)


def test_missing_installs_resolves_upward_scoped_and_dev_names(tmp_path):
    """A dependency hoisted into a parent node_modules resolves (as Node and vite resolve it); a scoped name and a devDependency are checked too; nothing above the root counts."""
    root = tmp_path / "repo"
    web = root / "private" / "account" / "web"
    _declare(web, "hoisted", "@scope/pkg", dev=("vite",))
    (web / "node_modules").mkdir()
    _install(root / "private" / "account" / "node_modules", "hoisted")
    _install(tmp_path / "node_modules", "vite")
    assert deploy_bench.missing_installs(web, root) == ["@scope/pkg", "vite"]
    _install(web / "node_modules", "@scope/pkg")
    _install(root / "node_modules", "vite")
    assert deploy_bench.missing_installs(web, root) == []


def test_a_package_json_that_is_not_an_object_is_a_named_refusal(tmp_path):
    web = tmp_path / "web"
    web.mkdir()
    (web / "package.json").write_text("[]", encoding="utf-8")
    with pytest.raises(deploy_bench.DeployError, match="not a JSON object"):
        deploy_bench.missing_installs(web, tmp_path)


def test_a_package_without_node_modules_is_left_to_the_install_step(tmp_path):
    web = tmp_path / "web"
    _declare(web, "react")
    assert deploy_bench.installs_refusal([web], tmp_path) is None
    (web / "node_modules").mkdir()
    refusal = deploy_bench.installs_refusal([web], tmp_path)
    assert refusal is not None
    assert "declares react, but node_modules does not hold it" in refusal


def test_the_payload_carries_the_cloudflare_account_id(monkeypatch):
    """The AE SQL reads need the account id the regional pusher also sends; the region-consistency gate compares the two key sets (review c5be449f.2)."""
    _bench_env(monkeypatch)
    assert deploy_bench.secrets_payload()["CLOUDFLARE_ACCOUNT_ID"] == deploy_bench.ACCOUNT_ID


def _legal_entity_names() -> set[str]:
    supply = json.loads(paths.from_root(".ci", "config", "secret-supply.json").read_text("utf-8"))
    # An optional value of the record is optional in the profile and still belongs to the contracting party.
    bound = set(OPTIONAL_VAULT_NAMES) - set(UNBOUND_VAULT_NAMES)
    return set(supply["consumers"]["legal-entity"]["required"]) | bound


# The bank transfer details and the invoice foot line (operator decision 2026-12-17).
SELLER_BANK = (
    "SELLER_PAYEE_NAME",
    "SELLER_IBAN",
    "SELLER_BANK_NAME",
    "SELLER_BIC",
    "SELLER_INVOICE_FOOTER",
)


def test_the_payload_carries_the_whole_legal_entity(monkeypatch):
    """PLAN-terms-acceptance E2: the bench Worker gets every one of the ten separate SELLER_* entries the `legal-entity` profile requires, the commercial register's name among them, so bench renders the same contracting party as production. A seller map one name short is red here, by that name."""
    _bench_env(monkeypatch, SELLER_REGISTER_NAME="Register X")
    payload = deploy_bench.secrets_payload()
    entity = _legal_entity_names()
    assert len(entity) == 10
    # The bank and invoice-footer keys are SELLER_* by name but not the contracting party.
    seller = {k for k in payload if k.startswith("SELLER_") and k not in SELLER_BANK}
    assert set(SELLER_BANK) <= set(payload)
    assert not set(SELLER_BANK) & entity
    assert seller == entity, "missing: %s, extra: %s" % (
        sorted(entity - seller),
        sorted(seller - entity),
    )
    assert payload["SELLER_REGISTER_NAME"] == "Register X"
    assert set(_deploy_bench_profile()["optional"]) >= entity


def test_portal_build_rebuilds_shared_packages_first():
    """The portal bundles @rediacc/shared from packages/shared/dist, so the deploy builds it before vite runs; a stale dist shipped an empty consent notice to bench on 2026-11-11."""
    src = inspect.getsource(deploy_bench._deploy)
    build = src.index("local_common.ensure_packages_built()")
    vite = src.index('"vite build",')
    assert build < vite
    # Control: the vite step is the one the portal build runs, so the order above is the order at run time.
    assert src.count('"vite build",') == 1
    assert src.count("local_common.ensure_packages_built()") == 1


def test_a_failed_shared_build_refuses_the_deploy_before_vite():
    """A False from the shared build raises DeployError ahead of the vite step, so a stale packages/shared/dist is never bundled."""
    src = inspect.getsource(deploy_bench._deploy)
    guard = src.index("if not local_common.ensure_packages_built():")
    refusal = src.index("raise DeployError(", guard)
    assert refusal < src.index('"vite build",')
    assert "stale dist" in src[guard : refusal + 160]


FORENSICS_BENCH = {
    "ACCOUNT_FORENSICS_S3_ENDPOINT": "https://evidence.example.invalid",
    "ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID": "fk",
    "ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY": "fs",
}


def test_the_payload_carries_the_forensics_triple(monkeypatch):
    """The bench forensics connection triple reaches the Worker under its Worker names (PLAN-forensics-shipping FS12), and an unbound triple is pushed empty; the bucket and region are [vars]."""
    for name in FORENSICS_BENCH:
        monkeypatch.delenv(name, raising=False)
    _bench_env(monkeypatch)
    payload = deploy_bench.secrets_payload()
    assert [payload[name] for name in FORENSICS_BENCH] == ["", "", ""]
    _bench_env(monkeypatch, **FORENSICS_BENCH)
    payload = deploy_bench.secrets_payload()
    assert {name: payload[name] for name in FORENSICS_BENCH} == FORENSICS_BENCH
    assert "ACCOUNT_FORENSICS_S3_BUCKET" not in payload
    assert "ACCOUNT_FORENSICS_S3_REGION" not in payload


def test_the_bucket_and_region_never_travel_as_secrets_bound_or_not(monkeypatch):
    """Cloudflare refuses a [vars] key named like a secret, and the bench configs declare both as vars."""
    for name in FORENSICS_BENCH:
        monkeypatch.delenv(name, raising=False)
    _bench_env(monkeypatch)
    payload = deploy_bench.secrets_payload()
    assert not {"ACCOUNT_FORENSICS_S3_BUCKET", "ACCOUNT_FORENSICS_S3_REGION"} & set(payload)


@pytest.mark.parametrize("region", ["eu", "us", "asia"])
def test_every_bench_config_carries_the_forensics_bucket_and_region_as_vars(region):
    """The bucket is the `forensicsR2` name of the region's bench row in regions.json and the region is `auto`; the env schema refuses secrets without the bucket, never the bucket without secrets."""
    path = (
        deploy_bench.paths.repo_root() / "workers" / "account" / ("wrangler.bench-%s.toml" % region)
    )
    doc = deploy_bench.tomllib.loads(path.read_text(encoding="utf-8"))
    bench = deploy_bench.bench_preflight.bench_object(region)
    assert doc["vars"]["ACCOUNT_FORENSICS_S3_BUCKET"] == bench["forensicsR2"]["name"]
    assert doc["vars"]["ACCOUNT_FORENSICS_S3_REGION"] == "auto"


@pytest.mark.parametrize("missing", sorted(FORENSICS_BENCH))
def test_a_half_configured_forensics_triple_refuses_the_bench_push(monkeypatch, missing):
    """A partly bound triple is refused by name, since the Worker throws on a half-configured store."""
    for name in FORENSICS_BENCH:
        monkeypatch.delenv(name, raising=False)
    _bench_env(monkeypatch, **{k: v for k, v in FORENSICS_BENCH.items() if k != missing})
    with pytest.raises(deploy_bench.DeployError, match="half configured.*%s" % missing):
        deploy_bench.secrets_payload()


DRILL = "--drill-forensics-partial"


def _forensics_env(monkeypatch, **set_names):
    """The forensics triple exported as SET_NAMES says and nothing else, over the bench environment of `_bench_env`."""
    for name in FORENSICS_BENCH:
        monkeypatch.delenv(name, raising=False)
    _bench_env(monkeypatch, **set_names)


def test_without_the_drill_flag_a_half_set_triple_is_still_refused(monkeypatch):
    """CONTROL for the drill switch: the same environment the drill admits refuses on the default path, one name set or two."""
    for kept in (1, 2):
        _forensics_env(monkeypatch, **dict(list(FORENSICS_BENCH.items())[:kept]))
        with pytest.raises(deploy_bench.DeployError, match="half configured"):
            deploy_bench.secrets_payload()
        with pytest.raises(deploy_bench.DeployError, match="half configured"):
            deploy_bench.secrets_payload("eu", drill_forensics_partial=False)


@pytest.mark.parametrize("kept", [1, 2])
def test_the_drill_flag_pushes_the_half_set_triple_the_environment_holds(monkeypatch, kept):
    """`--drill-forensics-partial` admits exactly the half-set case: the names exported are pushed as they are and the rest go empty, the shape the Worker answers 500 to."""
    held = dict(list(FORENSICS_BENCH.items())[-kept:])
    _forensics_env(monkeypatch, **held)
    payload = deploy_bench.secrets_payload("eu", drill_forensics_partial=True)
    assert {name: payload[name] for name in FORENSICS_BENCH} == {
        name: held.get(name, "") for name in FORENSICS_BENCH
    }
    assert 0 < sum(bool(payload[name]) for name in FORENSICS_BENCH) < len(FORENSICS_BENCH)


def test_the_drill_flag_with_nothing_exported_pushes_the_bound_endpoint_alone(monkeypatch):
    """No value is invented: with the triple unset the drill pushes the one real bound, non-secret value (the bench R2 endpoint the profile already binds for the backup plane) as the forensics endpoint, and leaves the key pair empty."""
    _forensics_env(monkeypatch)
    payload = deploy_bench.secrets_payload("eu", drill_forensics_partial=True)
    assert payload["ACCOUNT_FORENSICS_S3_ENDPOINT"] == "https://e"
    assert payload["ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID"] == ""
    assert payload["ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY"] == ""


def test_the_drill_flag_refuses_a_complete_triple(monkeypatch):
    """A fully set triple is a real configuration, not the half-set case: the drill names it and pushes nothing."""
    _forensics_env(monkeypatch, **FORENSICS_BENCH)
    with pytest.raises(deploy_bench.DeployError, match="not a half-set triple"):
        deploy_bench.secrets_payload("eu", drill_forensics_partial=True)


@pytest.mark.parametrize("region", ["eu", "us", "asia"])
def test_the_drill_flag_is_admitted_for_every_bench_region(region):
    assert deploy_bench.drill_forensics_refusal(region) == ""


@pytest.mark.parametrize("region", ["production", "prod", "all", "", "eu-bench"])
def test_the_drill_flag_is_refused_for_anything_but_one_bench_region(region):
    """The switch deliberately breaks a Worker, so it names the bench row it may break: a production region id, `all` and an unknown name are refused."""
    refusal = deploy_bench.drill_forensics_refusal(region)
    assert DRILL in refusal
    assert "bench" in refusal


@pytest.mark.parametrize("region", ["production", "all"])
def test_main_refuses_the_drill_flag_for_a_non_bench_region_before_anything_runs(
    monkeypatch, region
):
    """The refusal is exit 2 and comes before the profile re-exec, the lock, the credentials and every remote write."""
    seen: list[str] = []

    def boom(*_a, **_k):
        seen.append("ran")
        raise AssertionError("a step ran after the refusal")

    monkeypatch.setattr(deploy_bench, "_reexec_under_profile", boom)
    monkeypatch.setattr(deploy_bench.cf_auth, "resolve", boom)
    monkeypatch.setattr(deploy_bench, "_deploy", boom)
    errors: list[str] = []
    monkeypatch.setattr(deploy_bench.log, "error", errors.append)
    assert deploy_bench.main(["--region", region, DRILL]) == 2
    assert seen == []
    assert errors == [deploy_bench.drill_forensics_refusal(region)]


def test_main_refuses_the_drill_flag_when_regions_json_cannot_be_read(monkeypatch):
    """A missing regions.json is the named exit-2 refusal, not a traceback."""

    def unreadable(_root=None):
        raise FileNotFoundError("no regions.json")

    monkeypatch.setattr(deploy_bench.bench_preflight, "bench_regions", unreadable)
    errors: list[str] = []
    monkeypatch.setattr(deploy_bench.log, "error", errors.append)
    assert deploy_bench.main(["--region", "eu", DRILL]) == 2
    assert len(errors) == 1
    assert errors[0].startswith("%s: cannot read regions.json:" % DRILL)


def test_the_unknown_argument_message_lists_the_drill_flag(monkeypatch):
    errors: list[str] = []
    monkeypatch.setattr(deploy_bench.log, "error", errors.append)
    assert deploy_bench.main(["--wat"]) == 2
    assert DRILL in errors[-1]


@pytest.mark.parametrize("other", ["--seed-root", "--set-root-password"])
def test_main_takes_the_drill_flag_with_the_deploy_form_only(monkeypatch, other):
    monkeypatch.setattr(
        deploy_bench,
        "_reexec_under_profile",
        lambda *_a, **_k: pytest.fail("a step ran after the refusal"),
    )
    errors: list[str] = []
    monkeypatch.setattr(deploy_bench.log, "error", errors.append)
    assert deploy_bench.main([DRILL, other]) == 2
    assert errors == ["%s applies to the deploy form only, not to %s" % (DRILL, other)]


def test_main_hands_the_drill_flag_to_the_deploy_of_a_bench_region(monkeypatch):
    """The flag reaches `_deploy` as a keyword for a bench region, `--strict` beside it still works, and the default run passes False."""
    monkeypatch.setenv("REDIACC_BWS_PROFILES", deploy_bench.PROFILE)
    monkeypatch.setattr(deploy_bench.shutil, "which", lambda _c: "/bin/x")
    monkeypatch.setattr(
        deploy_bench.cf_auth, "resolve", lambda _id: deploy_bench.cf_auth.Auth(token="t")
    )
    monkeypatch.setattr(deploy_bench.cf_auth, "self_destruct", lambda _a: None)
    monkeypatch.setattr(deploy_bench.resource_lock, "bench_held", lambda *_a, **_k: _NullContext())
    got: list[dict] = []
    monkeypatch.setattr(
        deploy_bench, "_deploy", lambda _auth, _root, region, **kw: got.append({"r": region, **kw})
    )
    assert deploy_bench.main(["--region", "eu", DRILL, "--strict"]) == 0
    assert deploy_bench.main(["--region", "eu"]) == 0
    assert got[0] == {"r": "eu", "strict": True, "drill_forensics_partial": True}
    assert got[1] == {"r": "eu", "strict": False, "drill_forensics_partial": False}


class _NullContext:
    def __enter__(self):
        return self

    def __exit__(self, *_a):
        return False


def test_the_drill_deploy_skips_the_smoke_and_the_seed_but_records_the_version(
    monkeypatch, tmp_path
):
    """A half-configured Worker answers 500 on the smoke's routes and on the register route by design, so the drill deploy runs neither (the runner's `edge_region_smoke --origin` is the proof) and still records the live version."""
    events: list[str] = []
    _deploy_with_events(monkeypatch, tmp_path, events, drill_forensics_partial=True)
    assert "smoke" not in events
    assert "seed" not in events
    assert events[-2:] == ["refuse_moved", "record"]


def test_the_default_deploy_still_runs_the_smoke_and_the_seed(monkeypatch, tmp_path):
    """CONTROL: without the flag the same run goes through the smoke and the seed, in that order, before the record."""
    events: list[str] = []
    _deploy_with_events(monkeypatch, tmp_path, events)
    assert events.index("smoke") < events.index("seed") < events.index("record")


def test_the_drill_deploy_hands_the_flag_to_the_secrets_payload(monkeypatch, tmp_path):
    seen: list[dict] = []
    events: list[str] = []

    def secrets_payload(*_a, **k):
        seen.append(k)
        return {"K": "v"}

    monkeypatch.setattr(deploy_bench, "secrets_payload", secrets_payload)
    _deploy_with_events(
        monkeypatch, tmp_path, events, drill_forensics_partial=True, keep_payload=True
    )
    assert seen == [{"drill_forensics_partial": True}]


def test_the_payload_carries_the_ai_gateway_logs_token(monkeypatch):
    """PLAN-console-ai-credits D8: the bench Worker gets the AI Gateway logs-read token; an empty one refuses the push."""
    _bench_env(monkeypatch)
    assert deploy_bench.secrets_payload()["AI_GATEWAY_LOGS_TOKEN"] == "ai-logs"
    _bench_env(monkeypatch, AI_GATEWAY_LOGS_TOKEN="")
    with pytest.raises(deploy_bench.DeployError, match="AI_GATEWAY_LOGS_TOKEN"):
        deploy_bench.secrets_payload()


def test_the_payload_carries_the_interview_and_chat_settings_that_are_set(monkeypatch):
    """Optional on every Worker: a set value is pushed, a missing, blank or placeholder one is left out and refuses nothing."""
    names = set_account_worker_secrets.PARTNER_PROGRAM_KEYS
    for name in names:
        monkeypatch.delenv(name, raising=False)
    _bench_env(monkeypatch)
    assert not set(names) & set(deploy_bench.secrets_payload())
    _bench_env(
        monkeypatch,
        INTERVIEW_SORT_URL="https://sort.example.invalid",
        INTERVIEW_SORT_KEY=login_bench.PLACEHOLDER,
        INTERVIEW_VOICE_KEY_EU="  ",
        PARTNER_CHAT_KEY="chat",
        PARTNER_CHAT_REGION="us",
    )
    payload = deploy_bench.secrets_payload()
    assert {k: payload[k] for k in names if k in payload} == {
        "INTERVIEW_SORT_URL": "https://sort.example.invalid",
        "PARTNER_CHAT_KEY": "chat",
        "PARTNER_CHAT_REGION": "us",
    }


def test_the_payload_carries_the_shop_day_and_the_phone_of_the_seller_only_when_set(monkeypatch):
    names = set_account_worker_secrets.SELLER_OPTIONAL_KEYS
    assert names == ("SELLER_OSS_FROM", "SELLER_PHONE")
    for name in names:
        monkeypatch.delenv(name, raising=False)
    _bench_env(monkeypatch)
    assert not set(names) & set(deploy_bench.secrets_payload())
    _bench_env(monkeypatch, SELLER_OSS_FROM="2027-01-01", SELLER_PHONE="+000 000 0000")
    payload = deploy_bench.secrets_payload()
    assert [payload[name] for name in names] == ["2027-01-01", "+000 000 0000"]


def test_the_optional_seller_names_live_in_openbao_only():
    config = paths.from_root(".ci", "config")
    names = list(set_account_worker_secrets.SELLER_OPTIONAL_KEYS)
    supply = json.loads((config / "secret-supply.json").read_text("utf-8"))
    bao = json.loads((config / "bao-secret-map.json").read_text("utf-8"))
    bws = json.loads((config / "bws-secret-map.json").read_text("utf-8"))
    assert supply["consumers"]["seller-optional"]["optional"] == names
    assert [bao["secrets"].get(name) for name in names] == ["admin/%s" % name for name in names]
    assert not set(names) & set(bws["secrets"])


@pytest.mark.parametrize("region", ["eu", "us", "asia"])
def test_the_bench_sorting_key_comes_from_the_existing_bench_entry_and_is_optional(region):
    supply = json.loads(paths.from_root(".ci", "config", "secret-supply.json").read_text("utf-8"))
    profile = supply["consumers"]["deploy-bench-%s" % region]
    assert "ANTHROPIC_API_KEY_BENCH > INTERVIEW_SORT_KEY" in profile["optional"]


def test_the_rotation_check_runs_directly_off_the_rotation_profile(monkeypatch, tmp_path):
    seen = {}

    class Proc:
        returncode = 0
        stderr = None

        def __init__(self, argv, **kw):
            seen["argv"], seen["cwd"] = argv, kw.get("cwd")

        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

    monkeypatch.setattr(deploy_bench.subprocess, "Popen", Proc)
    deploy_bench._rotation_check(tmp_path)
    assert seen["argv"] == [
        "npx",
        "--no-install",
        "tsx",
        "scripts/rotation/index.ts",
        "check",
        "--for=bench",
    ]
    assert seen["cwd"] == str(tmp_path / "private" / "account")


def test_the_rotation_check_hands_its_env_to_the_child(monkeypatch, tmp_path):
    """The bootstrap token reaches the child through env=, not only through the helper."""
    seen: dict[str, Any] = {}

    class Proc:
        returncode = 0
        stderr = None

        def __init__(self, _argv, **kw):
            seen["env"] = kw.get("env")

        def __enter__(self):
            return self

        def __exit__(self, *_a):
            return False

    monkeypatch.setenv("BWS_ACCESS_TOKEN", "tok-for-child")
    monkeypatch.setattr(deploy_bench.subprocess, "Popen", Proc)
    deploy_bench._rotation_check(tmp_path)
    assert seen["env"]["BWS_ACCESS_TOKEN"] == "tok-for-child"


@pytest.mark.parametrize("store", ["openbao", "bitwarden", "neither"])
def test_a_deploy_whose_store_nobody_knows_is_refused_before_its_first_step(monkeypatch, store):
    """The rotation check runs after the migrations and the Worker deploy: a refusal there left new code without its secrets, so the store is settled first. Both stores deploy."""
    monkeypatch.setenv("REDIACC_BWS_PROFILES", deploy_bench.PROFILE)
    monkeypatch.setenv("REDIACC_PROFILE_STORE", store)
    monkeypatch.setattr(deploy_bench.shutil, "which", lambda _c: "/bin/x")
    monkeypatch.setattr(deploy_bench.resource_lock, "bench_held", lambda *_a, **_k: _NullContext())
    called: list[str] = []

    def resolve(_account):
        called.append("resolve")
        return deploy_bench.cf_auth.Auth(token="t")

    monkeypatch.setattr(deploy_bench.cf_auth, "resolve", resolve)
    monkeypatch.setattr(deploy_bench.cf_auth, "self_destruct", lambda _a: called.append("drop"))
    monkeypatch.setattr(deploy_bench, "_deploy", lambda *_a, **_k: called.append("deploy"))
    errors: list[str] = []
    monkeypatch.setattr(deploy_bench.log, "error", errors.append)
    rc = deploy_bench.main(["--region", "eu"])
    if store != "neither":
        assert (rc, called, errors) == (0, ["resolve", "deploy", "drop"], [])
        return
    assert rc == 1
    assert called == []
    assert "REDIACC_PROFILE_STORE" in errors[0]


def test_the_rotation_check_gets_the_token_from_the_file_when_not_exported(monkeypatch, tmp_path):
    token_file = tmp_path / "bws-release-token"
    token_file.write_text("0.client.secret:key\n", encoding="utf-8")
    token_file.chmod(0o600)
    tmp_path.chmod(0o700)
    monkeypatch.delenv("BWS_ACCESS_TOKEN", raising=False)
    monkeypatch.setenv("BWS_RELEASE_TOKEN_FILE", str(token_file))
    monkeypatch.setenv(deploy_bench.bws_env.STORE_OVERRIDE_ENV, "bitwarden")
    assert deploy_bench._rotation_check_env()["BWS_ACCESS_TOKEN"] == "0.client.secret:key"
    monkeypatch.setenv("BWS_ACCESS_TOKEN", "exported")
    assert deploy_bench._rotation_check_env()["BWS_ACCESS_TOKEN"] == "exported"


@pytest.mark.parametrize("store", ["openbao", "bitwarden"])
def test_the_rotation_check_is_told_the_store_the_deploy_reads(monkeypatch, tmp_path, store):
    """Under OpenBao the check compares OpenBao's value, and needs no Bitwarden token; until 2026-12-25 it knew Bitwarden alone, and the deploy refused."""
    token_file = tmp_path / "bws-release-token"
    monkeypatch.setenv("BWS_RELEASE_TOKEN_FILE", str(token_file))
    monkeypatch.delenv("BWS_ACCESS_TOKEN", raising=False)
    monkeypatch.setenv(deploy_bench.bws_env.STORE_OVERRIDE_ENV, store)
    if store == "bitwarden":
        token_file.write_text("0.client.secret:key\n", encoding="utf-8")
        token_file.chmod(0o600)
        tmp_path.chmod(0o700)
    env = deploy_bench._rotation_check_env()
    assert env[deploy_bench.bws_env.STORE_OVERRIDE_ENV] == store
    assert ("BWS_ACCESS_TOKEN" in env) == (store == "bitwarden")


def test_the_rotation_check_and_the_d1_reader_take_the_cf_job_token_as_the_bearer(monkeypatch):
    """The deploy-bench profile binds its cf-job token as CF_JOB_TOKEN (PLAN-cf-token-hardening B5); both children read CLOUDFLARE_API_TOKEN."""
    for name in ("CLOUDFLARE_API_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL", "CF_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("BWS_ACCESS_TOKEN", "bws")
    monkeypatch.setenv("CF_JOB_TOKEN", "job")
    assert deploy_bench._rotation_check_env()["CLOUDFLARE_API_TOKEN"] == "job"
    seen = {}

    class Done:
        returncode = 0
        stdout = '[{"results": []}]'

    def fake_run(_argv, **kw):
        seen["env"] = kw["env"]
        return Done()

    monkeypatch.setattr(deploy_bench.subprocess, "run", fake_run)
    deploy_bench._d1_rows("SELECT 1")
    assert seen["env"]["CLOUDFLARE_API_TOKEN"] == "job"
    assert "CLOUDFLARE_API_KEY" not in seen["env"]
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "explicit")
    assert deploy_bench._rotation_check_env()["CLOUDFLARE_API_TOKEN"] == "explicit"


def test_the_d1_reader_falls_back_to_the_key_pair_and_refuses_with_neither(monkeypatch):
    for name in ("CLOUDFLARE_API_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL", "CF_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(deploy_bench.SeedError, match="CF_GLOBAL_API_KEY and CF_EMAIL"):
        deploy_bench._d1_rows("SELECT 1")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "k")
    monkeypatch.setenv("CF_EMAIL", "e@example.invalid")
    seen = {}

    class Done:
        returncode = 0
        stdout = '[{"results": []}]'

    def run(*_a, **kw):
        seen.update(kw["env"])
        return Done()

    monkeypatch.setattr(deploy_bench.subprocess, "run", run)
    deploy_bench._d1_rows("SELECT 1")
    assert seen["CLOUDFLARE_API_KEY"] == "k"
    assert seen["CLOUDFLARE_EMAIL"] == "e@example.invalid"
    assert "CLOUDFLARE_API_TOKEN" not in seen


def test_the_payload_binds_no_stripe_secret(monkeypatch):
    """The Worker reads no Stripe secret, so the push carries no STRIPE_ name and no stale value needs resetting."""
    _bench_env(monkeypatch)
    assert not [name for name in deploy_bench.secrets_payload() if name.startswith("STRIPE")]


def test_the_rotation_check_env_refuses_an_unreadable_token_file_as_a_deploy_error(
    monkeypatch, tmp_path
):
    """Review 851b6d63.3: a token file group or other can read is a RefusalError in bws_env and a DeployError here; the child never starts."""
    token_file = tmp_path / "bws-release-token"
    token_file.write_text("0.client.secret:key\n", encoding="utf-8")
    token_file.chmod(0o644)
    tmp_path.chmod(0o700)
    monkeypatch.delenv("BWS_ACCESS_TOKEN", raising=False)
    monkeypatch.setenv("BWS_RELEASE_TOKEN_FILE", str(token_file))
    monkeypatch.setenv(deploy_bench.bws_env.STORE_OVERRIDE_ENV, "bitwarden")
    with pytest.raises(deploy_bench.bws_env.RefusalError):
        deploy_bench.bws_env.read_token()
    with pytest.raises(deploy_bench.DeployError):
        deploy_bench._rotation_check_env()

    def no_child(*_a, **_kw):
        raise AssertionError("the rotation check started despite the refused token")

    monkeypatch.setattr(deploy_bench.subprocess, "Popen", no_child)
    with pytest.raises(deploy_bench.DeployError):
        deploy_bench._rotation_check(tmp_path)


def test_the_d1_reader_prefers_the_bearer_token_over_the_key_pair(monkeypatch):
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "tok")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "k")
    monkeypatch.setenv("CF_EMAIL", "e@example.invalid")
    seen = {}

    class Done:
        returncode = 0
        stdout = '[{"results": []}]'

    def run(*_a, **kw):
        seen.update(kw["env"])
        return Done()

    monkeypatch.setattr(deploy_bench.subprocess, "run", run)
    deploy_bench._d1_rows("SELECT 1")
    assert seen["CLOUDFLARE_API_TOKEN"] == "tok"
    assert "CLOUDFLARE_API_KEY" not in seen
    assert "CLOUDFLARE_EMAIL" not in seen


# ---- the record's digest is the shipped code (PLAN-proof-tree.md D3, PT5) ----


def test_the_record_surfaces_are_the_admitting_rules_surfaces():
    assert live_tier.DEPLOY_RECORD_SURFACES[live_tier.BENCH_CACHE] == deploy_bench.BENCH_SURFACES


def test_a_real_record_carries_the_digest_the_admitting_rule_compares(tmp_path):
    world = World(tmp_path / "console")
    got = deploy_bench.record_version(world.root, "Current Version ID: " + VID, VID)
    assert got["surfaces"] == sorted(deploy_bench.BENCH_SURFACES)
    verdict = live_tier.admit_deploy_record(
        world.root, got, deploy_bench.BENCH_SURFACES, got["head"]
    )
    assert verdict.ok, verdict.message


def test_refuse_moved_refuses_a_surface_input_that_moved_after_the_build(tmp_path):
    world = World(tmp_path / "console")
    built = deploy_bench.built_identity(world.root)
    deploy_bench.refuse_moved(world.root, built)
    # Control: dirt outside the bench surfaces is not a move.
    _write(world.root, "docs/notes.md", "outside the surfaces\n")
    deploy_bench.refuse_moved(world.root, built)
    _write(world.root, "workers/account/src/edited.ts", "export {};\n")
    with pytest.raises(deploy_bench.DeployError, match="worktree_inputs") as exc:
        deploy_bench.refuse_moved(world.root, built)
    assert "bench-eu.json is not written" in str(exc.value)
    assert not (world.root / ".ci/cache/live-deploys/bench-eu.json").exists()


def test_refuse_moved_refuses_an_account_checkout_that_moved(tmp_path):
    world = World(tmp_path / "console")
    built = deploy_bench.built_identity(world.root)
    world.account_commit({"src/moved.ts": "export const moved = 1;\n"})
    with pytest.raises(deploy_bench.DeployError, match=r"submodules\.private/account"):
        deploy_bench.refuse_moved(world.root, built)


def _deploy_with_events(
    monkeypatch,
    tmp_path,
    events,
    refuse=None,
    keep_payload=False,
    smoke_error=None,
    **deploy_kwargs,
):
    worker = tmp_path / "workers" / "account"
    worker.mkdir(parents=True)
    (worker / deploy_bench.CONFIG).write_text(BENCH_ASSETS_TOML)
    (worker / "node_modules").mkdir()
    (tmp_path / "private" / "account" / "web" / "node_modules").mkdir(parents=True)
    for name in ("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"):
        monkeypatch.setenv(name, "x")
    if not keep_payload:
        monkeypatch.setattr(deploy_bench, "secrets_payload", lambda *_a, **_k: {"K": "v"})
    monkeypatch.setattr(deploy_bench.cf_auth, "await_propagation", lambda _a: None)
    monkeypatch.setattr(deploy_bench.bench_preflight, "lockfile", lambda _p: 0)
    monkeypatch.setattr(deploy_bench.bench_preflight, "buckets", lambda _c: 0)
    monkeypatch.setattr(deploy_bench, "capture_bookmark", lambda *_a, **_k: None)
    monkeypatch.setattr(deploy_bench, "_rotation_check", lambda _r: None)
    monkeypatch.setattr(deploy_bench, "_remove_retired_secrets", lambda *_a, **_k: [])

    def fake_smoke(*_a, **_k):
        events.append("smoke")
        if smoke_error:
            raise deploy_bench.DeployError(smoke_error)

    monkeypatch.setattr(deploy_bench, "smoke", fake_smoke)
    monkeypatch.setattr(deploy_bench, "_seed_and_report", lambda *_a, **_k: events.append("seed"))
    monkeypatch.setattr(deploy_bench.deploy_record, "worker_version", lambda *_a: (True, "live"))
    monkeypatch.setattr(
        deploy_bench, "_run", lambda argv, *_a, **_k: events.append(" ".join(argv[:5])) or VID
    )
    monkeypatch.setattr(
        deploy_bench, "built_identity", lambda _r: events.append("built") or {"inputs": "x"}
    )

    def fake_refuse(_r, built, _region="eu"):
        events.append("refuse_moved")
        assert built == {"inputs": "x"}, "the guard compares the identity taken before the build"
        if refuse:
            raise deploy_bench.DeployError(refuse)

    monkeypatch.setattr(deploy_bench, "refuse_moved", fake_refuse)
    monkeypatch.setattr(deploy_bench, "record_version", lambda *_a, **_k: events.append("record"))
    deploy_bench._deploy(deploy_bench.cf_auth.Auth(token="t"), tmp_path, **deploy_kwargs)


def test_the_identity_is_taken_before_the_build_and_judged_before_the_record(monkeypatch, tmp_path):
    events: list[str] = []
    _deploy_with_events(monkeypatch, tmp_path, events)
    vite = next(i for i, e in enumerate(events) if e.startswith("npx --no-install vite build"))
    assert events.index("built") < vite
    assert events[-2:] == ["refuse_moved", "record"]


def test_a_moved_tree_writes_no_record(monkeypatch, tmp_path):
    events: list[str] = []
    with pytest.raises(deploy_bench.DeployError, match="moved"):
        _deploy_with_events(monkeypatch, tmp_path, events, refuse="the tree moved")
    assert "record" not in events
    assert events[-1] == "refuse_moved"


OAUTH_KEYS = tuple(
    "OAUTH_%s_CLIENT_%s" % (provider, part)
    for provider in ("GOOGLE", "GITHUB", "GITLAB", "MICROSOFT")
    for part in ("ID", "SECRET")
)


def test_the_payload_pushes_each_aliased_oauth_value_and_empty_when_unbound(monkeypatch):
    """The profile's aliased `OAUTH_<P>_CLIENT_*` values reach the Worker under their plain names, and an unbound one is "" (button hidden)."""
    _bench_env(monkeypatch, **{name: "v-" + name for name in OAUTH_KEYS})
    payload = deploy_bench.secrets_payload()
    assert {name: payload[name] for name in OAUTH_KEYS} == {
        name: "v-" + name for name in OAUTH_KEYS
    }
    for name in OAUTH_KEYS:
        monkeypatch.delenv(name)
    payload = deploy_bench.secrets_payload()
    assert {name: payload[name] for name in OAUTH_KEYS} == dict.fromkeys(OAUTH_KEYS, "")


def test_the_payload_carries_the_free_budget_key(monkeypatch):
    """PLAN-sma-executor-cost EC11: the bench Worker gets the free-budget HMAC key the executor route meters a free-eligible org with; an empty one refuses the push, since the Worker would refuse every free-eligible route."""
    _bench_env(monkeypatch)
    assert deploy_bench.secrets_payload()["FREE_BUDGET_KEY"] == "fb"
    _bench_env(monkeypatch, FREE_BUDGET_KEY="")
    with pytest.raises(deploy_bench.DeployError, match="FREE_BUDGET_KEY"):
        deploy_bench.secrets_payload()


def _scripted_once(monkeypatch, codes):
    calls: list[int] = []
    waits: list[float] = []

    def fake_once(*_a, **_k):
        code = codes[len(calls)]
        calls.append(code)
        if code != 0:
            raise deploy_bench.StepFailedError("step failed (exit %d)" % code, code)
        return "ok"

    monkeypatch.setattr(deploy_bench, "_run_once", fake_once)
    monkeypatch.setattr(deploy_bench.time, "sleep", waits.append)
    return calls, waits


def test_step_killed_once_by_oomd_is_retried_after_the_wait(monkeypatch, tmp_path):
    calls, waits = _scripted_once(monkeypatch, [137, 0])
    assert deploy_bench._run(["x"], tmp_path, "build") == "ok"
    assert calls == [137, 0]
    assert waits == [deploy_bench.OOM_RETRY_WAIT_S]


def test_step_killed_twice_fails_naming_both_attempts_and_oomd(monkeypatch, tmp_path):
    calls, waits = _scripted_once(monkeypatch, [137, -9])
    with pytest.raises(
        deploy_bench.DeployError, match="attempt 1 exit 137, attempt 2 exit -9"
    ) as err:
        deploy_bench._run(["x"], tmp_path, "build")
    assert "oomd" in str(err.value)
    assert len(calls) == 2
    assert len(waits) == 1


def test_step_with_another_failure_is_never_retried_and_does_not_wait(monkeypatch, tmp_path):
    calls, waits = _scripted_once(monkeypatch, [1, 0])
    with pytest.raises(deploy_bench.DeployError, match="exit 1"):
        deploy_bench._run(["x"], tmp_path, "build")
    assert calls == [1]
    assert waits == []


def test_a_failed_smoke_still_records_the_pushed_worker_and_then_fails(monkeypatch, tmp_path):
    """The Worker is live once `wrangler deploy` and the secrets push are done, so a red smoke writes the deploy record before the deploy exits 1 (2026-12-22: a 403 smoke left no record and every later receipt read not-live)."""
    events: list[str] = []
    with pytest.raises(deploy_bench.DeployError, match="bench smoke failed"):
        _deploy_with_events(monkeypatch, tmp_path, events, smoke_error="bench smoke failed: 403")
    assert events[-2:] == ["refuse_moved", "record"]
    assert "seed" not in events


def _fetch_403_then_ok(calls):
    def fetch(url):
        path = url.split(deploy_bench.DOMAIN)[1]
        if not calls["unblocked"]:
            return 403, ""
        return (401 if path.endswith("/portal/me") else 200), ""

    return fetch


def test_a_403_smoke_refreshes_the_allowlist_and_retries_once():
    calls = {"unblocked": False, "n": 0}

    def unblock():
        calls["n"] += 1
        calls["unblocked"] = True
        return True

    deploy_bench.smoke(_fetch_403_then_ok(calls), lambda _s: None, unblock=unblock)
    assert calls["n"] == 1


def test_a_403_that_the_refresh_does_not_cure_still_fails_the_smoke_with_the_hint():
    calls = {"unblocked": False, "n": 0}

    def unblock():
        calls["n"] += 1
        return True

    with pytest.raises(deploy_bench.DeployError, match="bench smoke failed") as exc:
        deploy_bench.smoke(_fetch_403_then_ok(calls), lambda _s: None, unblock=unblock)
    assert calls["n"] == 1
    assert "bench_access" in str(exc.value)


def test_a_500_smoke_never_touches_the_allowlist():
    def unblock():
        raise AssertionError("a 500 is not an IP block")

    with pytest.raises(deploy_bench.DeployError, match="answered 500"):
        deploy_bench.smoke(lambda _u: (500, ""), lambda _s: None, unblock=unblock)


def test_the_record_lands_in_the_ledger_root_a_proof_tree_names(monkeypatch, tmp_path):
    """`proof_cycle` runs `deploy_bench` from the proof tree while `live_proof` reads the main checkout's cache, so the record follows REDIACC_LEDGER_ROOT (2026-12-22: receipts failed until a hand copy)."""
    world = World(tmp_path / "console")
    main = tmp_path / "main"
    main.mkdir()
    monkeypatch.setenv("REDIACC_LEDGER_ROOT", str(main))
    deploy_bench.record_version(world.root, "Current Version ID: " + VID, VID)
    assert (main / ".ci/cache/live-deploys/bench-eu.json").is_file()
    assert not (world.root / ".ci/cache/live-deploys/bench-eu.json").exists()


def test_a_proof_tree_without_the_env_records_in_the_main_checkout(monkeypatch, tmp_path):
    """The proof tree is a linked worktree of the main checkout, so its git common dir names the ledger root with no env."""
    monkeypatch.delenv("REDIACC_LEDGER_ROOT", raising=False)
    main = tmp_path / "main"
    subprocess.run(["git", "init", "-q", str(main)], check=True)
    subprocess.run(
        ["git", "-C", str(main), "config", "user.email", "t@example.invalid"], check=True
    )
    subprocess.run(["git", "-C", str(main), "config", "user.name", "t"], check=True)
    subprocess.run(["git", "-C", str(main), "commit", "-q", "--allow-empty", "-m", "x"], check=True)
    tree = tmp_path / "proof"
    subprocess.run(
        ["git", "-C", str(main), "worktree", "add", "-q", "--detach", str(tree)], check=True
    )
    assert deploy_bench.record_home(tree) == main.resolve()
    assert deploy_bench.record_home(main) == main
    assert deploy_bench.record_home(tmp_path / "not-a-repo") == tmp_path / "not-a-repo"
