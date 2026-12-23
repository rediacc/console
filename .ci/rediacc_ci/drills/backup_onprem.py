"""I7: the on-premise account server against RustFS, with the S3 conformance probe.

    PYTHONPATH=.ci python3 -m rediacc_ci.drills.backup_onprem [--selftest] [--keep-work]

WHAT IT IS FOR. The backup drill (`rediacc_ci.drills.backup`) drives the dev gateway, which is `src/entry/dev-gateway.ts`. An Elite customer runs `src/entry/on-premise.ts`, a different entry with its own route factory (no admin, no Stripe) and its own boot path (SQLite, a delegation-cert loader, `createBackupPlane` over the bundled RustFS). A backup plane that works under the dev gateway and is absent or misconfigured under the on-premise entry is exactly the defect the dev gateway cannot show, so this variant boots THAT entry and asks it the questions the elite deployment depends on. The result is the `onprem` half of the backup receipt (`backup_check_trigger.record(onprem=...)`).

WHAT IT DOES, one claim per row:
  1. `private/elite/scripts/s3-conformance-probe.sh` passes against the RustFS bucket (presigned round trip, create-only PUT refused with 412, HEAD, batch delete, multipart), and the same probe against a closed port FAILS (the planted control: a probe that cannot fail proves nothing).
  2. `src/entry/on-premise.ts` boots with `ON_PREMISE_MODE=true` and `ACCOUNT_BACKUP_S3_*` pointing at that bucket, over throwaway keys and a throwaway SQLite file, and answers `server-info`.
  3. Its boot log reports the configured chunk store (`Backup chunk storage: <endpoint>/<bucket>`), not `not configured`.
  4. The backup routes are mounted (`GET /backups/usage` without a credential answers 401, never 404 for a missing route and never 503 `BACKUP_NOT_CONFIGURED`).
  5. The on-premise factory still leaves the admin surface out: the dev-only `/test` seam answers 404, and so does `/admin`.
  6. The store conformance preflight (`src/services/backup-store-conformance.ts`) prints `passed` at boot against RustFS, with the 412 and the refused checksum in its line. Its planted controls boot the same entry over a local fake store: one that takes every PUT prints `FAILED`, one that enforces checksums but ignores If-None-Match prints `warning`, so the pass above can be anything else.

NOT PROVEN HERE, said plainly: the fake boots prove the boot line, not `BACKUP_STORE_NONCONFORMING` at grant time, which needs the session described next (`tests/integration/backup-store-conformance.test.ts` covers that refusal). A backup session needs a licence from a delegated deployment (a delegation cert from the upstream key), and this drill boots without one; the session, grant and restore legs run against the dev gateway in `rediacc_ci.drills.backup`. The recipe a live P14 run (PLAN-backup-program, the offline plane) proved for the delegated leg:
  a. Register an account on the dev gateway and give it a subscription that can hold a cert.
  b. Mint a throwaway Ed25519 pair (SPKI and PKCS8, base64) and `POST /account/api/v1/portal/delegation-certs` with `{subscriptionId, delegatedPublicKey: <SPKI>, validDays}` (`private/account/src/routes/portal-delegation-certs.ts`); the response's `cert` is the signed cert, signed by the gateway's key (the production key from the store).
  c. Boot `src/entry/on-premise.ts` with `ACCOUNT_ED25519_PRIVATE_KEY`/`ACCOUNT_ED25519_PUBLIC_KEY` AND `ON_PREMISE_PRIVATE_KEY`/`ON_PREMISE_PUBLIC_KEY` all set to that pair, `DELEGATION_CERT_PATH` set to `<dir>/delegation-cert.json`, the `cert` JSON dropped as `<dir>/cert-inbox/new.json` (`{"requestId": ..., "cert": ...}`) before the boot, and `UPSTREAM_PUBLIC_KEY` set to the gateway's public key. The boot scan applies the drop before the server serves and answers `<dir>/cert-inbox/applied.json` (`src/services/cert-inbox.service.ts`); the server reads no cert from the environment.
  d. Register on the on-premise server. Boot adopts the cert (`src/services/onprem-subscription.service.ts`): the first registration, or the root org's existing subscription, takes the cert's subscriptionId, plan and limits, so its licences are covered by the embedded cert and a licence-checking renet carrying that key accepts them.

NO NEW ENVIRONMENT READS. The child inherits this process's environment (the same one `./run.sh drill` gives the dev gateway); every value it adds is set here, and the store credentials reach it through that environment and never through an argv.
"""

from __future__ import annotations

import base64
import contextlib
import hashlib
import http.client
import http.server
import os
import re
import shutil
import socket
import subprocess
import sys
import threading
import time
import uuid
from typing import TYPE_CHECKING

from rediacc_ci import log, paths
from rediacc_ci.core import account
from rediacc_ci.core import account_lifecycle as lifecycle
from rediacc_ci.drills import backup_check_trigger, lib, wire

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable

STEP_LABEL = "I7"
PROBE_SCRIPT = ("private", "elite", "scripts", "s3-conformance-probe.sh")
S3_REGION = "us-east-1"
SERVER_INFO = "/account/api/v1/.well-known/server-info"
USAGE_PATH = "/account/api/v1/backups/usage"
BOOT_TRIES = 90
BOOT_INTERVAL_S = 1.0
HTTP_OK = 200
HTTP_FORBIDDEN = 403
HTTP_UNAUTHORIZED = 401
HTTP_NOT_FOUND = 404
# Names of the entry's own boot line and the refusal an unconfigured plane gives.
CONFIGURED_PREFIX = "Backup chunk storage: "
NOT_CONFIGURED = "not configured"
NOT_CONFIGURED_CODE = "BACKUP_NOT_CONFIGURED"
# Routes the on-premise factory must not carry, each with the reason it is expected absent.
ABSENT_ROUTES = ("/account/api/v1/test/ensure-login", "/account/api/v1/admin/subscriptions")
# The preflight's boot line, and how long it may take: the server does not wait for it.
PREFLIGHT_PREFIX = "Backup store preflight: "
PREFLIGHT_TRIES = 30
FAKE_BUCKET = "onprem-fake"
# The two capabilities leg u records, each as the query that asks and the marker only a real answer carries.
CAPABILITIES = (
    ("object-lock", "object-lock", "<ObjectLockEnabled>Enabled</ObjectLockEnabled>"),
    ("versioning", "versioning", "<Status>Enabled</Status>"),
)


def free_port() -> int:
    """A port nothing listens on right now (bound and released; the window before the server takes it is the same one every dev tool lives with)."""
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def onprem_overrides(
    *,
    port: int,
    db_path: str,
    endpoint: str,
    bucket: str,
    access_key: str,
    secret_key: str,
    keys: dict[str, str],
) -> dict[str, str]:
    """What this drill sets on top of the inherited environment for `src/entry/on-premise.ts`.

    `ON_PREMISE_MODE` selects the on-premise behavior; the five `ACCOUNT_*` key fields and the two secrets are the fields `envSchema` requires (throwaway values); the SMTP transport is the one the on-premise entry documents and is never contacted at boot; `BACKUP_MAINTENANCE_INTERVAL_MS=0` keeps the GC timer off. Everything a dev environment could pre-set that would redirect the store (`CONFIG_R2_*`, `UPSTREAM_*`) is blanked so the process under test reads only what this dict says.
    """
    return {
        "ON_PREMISE_MODE": "true",
        "PORT": str(port),
        "DATABASE_PATH": db_path,
        "ACCOUNT_ED25519_PRIVATE_KEY": keys["ed25519_priv"],
        "ACCOUNT_ED25519_PUBLIC_KEY": keys["ed25519_pub"],
        "ACCOUNT_X25519_PRIVATE_KEY": keys["x25519_priv"],
        "ACCOUNT_X25519_PUBLIC_KEY": keys["x25519_pub"],
        "ACCOUNT_SERVER_API_KEY": keys["api_key"],
        "ACCOUNT_JWT_SECRET": keys["jwt"],
        "EMAIL_TRANSPORT": "smtp",
        "SMTP_HOST": "127.0.0.1",
        "SMTP_FROM": "onprem-drill@rediacc.invalid",
        "ACCOUNT_BACKUP_S3_ENDPOINT": endpoint,
        "ACCOUNT_BACKUP_S3_BUCKET": bucket,
        "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID": access_key,
        "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY": secret_key,
        "BACKUP_MAINTENANCE_INTERVAL_MS": "0",
        "TEST_MODE": "",
        "UPSTREAM_API_KEY": "",
        "UPSTREAM_PUBLIC_KEY": "",
        "UPSTREAM_URL": "",
        "CONFIG_R2_ENDPOINT": "",
        "CONFIG_R2_BUCKET": "",
        "CONFIG_R2_ACCESS_KEY_ID": "",
        "CONFIG_R2_SECRET_ACCESS_KEY": "",
    }


def probe_env(endpoint: str, bucket: str, access_key: str, secret_key: str) -> dict[str, str]:
    """The environment the conformance probe reads (`S3_*`), so no credential is on its argv."""
    return {
        "S3_ENDPOINT": endpoint,
        "S3_BUCKET": bucket,
        "S3_ACCESS_KEY_ID": access_key,
        "S3_SECRET_ACCESS_KEY": secret_key,
        "S3_REGION": S3_REGION,
    }


def boot_line(log_text: str) -> str:
    """The entry's `Backup chunk storage:` line, or the empty string when it never printed one."""
    for line in log_text.splitlines():
        if line.startswith(CONFIGURED_PREFIX):
            return line
    return ""


def plane_configured(line: str, endpoint: str, bucket: str) -> bool:
    """True when the boot line names this run's store, which is what separates a configured plane from `not configured (ACCOUNT_BACKUP_S3_* unset)`."""
    return bool(line) and NOT_CONFIGURED not in line and "%s/%s" % (endpoint, bucket) in line


def preflight_line(log_text: str) -> str:
    """The entry's preflight line, or the empty string when it has not printed one."""
    for line in log_text.splitlines():
        if line.startswith(PREFLIGHT_PREFIX):
            return line
    return ""


def preflight_verdict(line: str) -> str:
    """`passed`, `failed`, `warning`, `could-not-check` or `none`, from the one line the boot prints."""
    rest = line[len(PREFLIGHT_PREFIX) :] if line.startswith(PREFLIGHT_PREFIX) else ""
    for word, verdict in (
        ("passed", "passed"),
        ("FAILED", "failed"),
        ("warning", "warning"),
        ("could not check", "could-not-check"),
    ):
        if rest.startswith(word):
            return verdict
    return "none"


class FakeStore(http.server.ThreadingHTTPServer):
    """A store that says yes where a conforming one says no: every PUT lands, and `enforce_checksum` alone decides whether a body has to match its signed checksum. It never checks a signature, and it holds no bytes, only which keys it has seen."""

    def __init__(self, enforce_checksum: bool) -> None:
        super().__init__(("127.0.0.1", 0), FakeStoreHandler)
        self.enforce_checksum = enforce_checksum
        self.keys: set[str] = set()


class FakeStoreHandler(http.server.BaseHTTPRequestHandler):
    server: FakeStore

    def log_message(self, *_args: object) -> None:
        """Silent: the drill's stdout is its table."""

    def answer(self, status: int, body: bytes = b"") -> None:
        self.send_response(status)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD" and body:
            self.wfile.write(body)

    def do_PUT(self) -> None:
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        signed = self.headers.get("x-amz-checksum-sha256")
        actual = base64.b64encode(hashlib.sha256(body).digest()).decode()
        if self.server.enforce_checksum and signed and signed != actual:
            self.answer(400)
            return
        self.server.keys.add(self.path.split("?", 1)[0])
        self.answer(200)

    def do_HEAD(self) -> None:
        self.answer(200 if self.path.split("?", 1)[0] in self.server.keys else 404)

    def do_DELETE(self) -> None:
        self.server.keys.discard(self.path.split("?", 1)[0])
        self.answer(204)

    def do_POST(self) -> None:
        # The batch delete. Answering with nothing deleted leaves the keys for HEAD to report, which is not what this control is about, so the fake forgets them all.
        self.rfile.read(int(self.headers.get("Content-Length") or 0))
        self.server.keys.clear()
        self.answer(200, b"<DeleteResult></DeleteResult>")

    def do_GET(self) -> None:
        self.answer(200, b"<ListBucketResult></ListBucketResult>")


def route_verdict(status: int, body: str) -> str:
    """`mounted`, `missing` or `unconfigured` for an unauthenticated GET on a backup route. A mounted route refuses the missing credential (401); a missing one answers 404; an unconfigured plane answers `BACKUP_NOT_CONFIGURED`."""
    if NOT_CONFIGURED_CODE in body:
        return "unconfigured"
    if status == HTTP_UNAUTHORIZED:
        return "mounted"
    if status == HTTP_NOT_FOUND:
        return "missing"
    return "other-%d" % status


def capability_verdict(status: int, body: str, marker: str) -> str:
    """`supported`, `unsupported`, `unreachable` or `denied` for one S3 capability query. `supported` needs a 200 whose body carries the capability's own marker (an answer that merely exists proves nothing); status 0 means nothing answered; a 403 is `denied`, the key lacking the read permission, which says nothing about the store; any other answer is `unsupported`, which covers a store that returns NotImplemented or an empty configuration."""
    if status == 0:
        return "unreachable"
    if status == HTTP_FORBIDDEN:
        return "denied"
    if status == HTTP_OK and marker in body:
        return "supported"
    return "unsupported"


def http_status(port: int, method: str, path: str) -> tuple[int, str]:
    """(status, body) of one request to the local server; (0, error) when nothing answered."""
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
    try:
        conn.request(method, path)
        response = conn.getresponse()
        return response.status, response.read().decode("utf-8", errors="replace")
    except (OSError, http.client.HTTPException) as exc:
        return 0, str(exc)
    finally:
        conn.close()


class OnPrem:
    """One run. `spawn` and `probe` are the seams: the real ones start processes, the tests' do not."""

    def __init__(
        self,
        drill: lib.Drill,
        *,
        spawn: Callable[..., subprocess.Popen] | None = None,
        runner: Callable[..., subprocess.CompletedProcess] | None = None,
    ) -> None:
        self.d = drill
        self.root = drill.root
        self.spawn = spawn or subprocess.Popen
        self.runner = runner or subprocess.run
        self.port = 0
        self.server: subprocess.Popen | None = None
        self.bucket = "rediacc-onprem-probe-%s" % uuid.uuid4().hex[:8]
        self.endpoint = "http://127.0.0.1:%d" % lifecycle.RUSTFS_PORT
        self.access_key = os.environ.get("CONFIG_R2_ACCESS_KEY_ID") or "configadmin"
        self.secret_key = os.environ.get("CONFIG_R2_SECRET_ACCESS_KEY") or "configadmin"
        self.server_log: pathlib.Path | None = None
        self.fake_factory = FakeStore

    @property
    def work(self) -> pathlib.Path:
        if self.d.work is None:
            raise RuntimeError("Drill.init() must run first")
        return self.d.work

    # ------------------------------------------------------------------ preflight and setup

    def preflight(self) -> None:
        d = self.d
        d.step("%s preflight: the entry file, the probe script and the tools" % STEP_LABEL)
        entry = self.root / "private" / "account" / "src" / "entry" / "on-premise.ts"
        probe = self.root.joinpath(*PROBE_SCRIPT)
        problems = []
        if not entry.is_file():
            problems.append("%s is missing (private/account is not checked out)" % entry)
        if not probe.is_file():
            problems.append("%s is missing" % probe)
        problems.extend(
            "%s is not on PATH" % tool
            for tool in ("npx", "curl", "openssl")
            if not shutil.which(tool)
        )
        if problems:
            for line in problems:
                log.error(line)
            raise SystemExit(1)

    def setup_store(self) -> None:
        """RustFS on the account-dev port (reused when it already serves, started through the same compose service when it does not) and a bucket of this run's own."""
        d = self.d
        d.step("%s setup: RustFS and a bucket of its own" % STEP_LABEL)
        if not account.rustfs_alive(lifecycle.RUSTFS_PORT):
            lifecycle.start_rustfs()
        if not account.rustfs_alive(lifecycle.RUSTFS_PORT):
            log.error(
                "RustFS does not answer on :%d; start it with ./run.sh account dev (or docker)."
                % lifecycle.RUSTFS_PORT
            )
            raise SystemExit(1)
        url = "%s/%s" % (self.endpoint, self.bucket)
        headers = wire.sigv4_headers("PUT", url, b"", S3_REGION, self.access_key, self.secret_key)
        code, _ = wire.http_call("PUT", url, b"", headers, json_body=False)
        if code != HTTP_OK:
            log.error("creating bucket %s failed (HTTP %d)" % (self.bucket, code))
            raise SystemExit(1)
        d.note("bucket ready: %s" % url)

    # ------------------------------------------------------------------ the rows

    def probe_row(self) -> None:
        d = self.d
        d.step("%s: the S3 conformance probe, against the bucket and against nothing" % STEP_LABEL)
        script = str(self.root.joinpath(*PROBE_SCRIPT))
        good = probe_env(self.endpoint, self.bucket, self.access_key, self.secret_key)
        d.run(["bash", script], env={**os.environ, **good})
        d.assert_exit(0, "the conformance probe passes against RustFS")
        dead = probe_env(
            "http://127.0.0.1:%d" % free_port(), self.bucket, self.access_key, self.secret_key
        )
        d.run(["bash", script], env={**os.environ, **dead})
        d.assert_not_equal(
            "0",
            str(d.code),
            "planted control: the same probe against a closed port FAILS, so a pass above can be a fail",
        )

    def capability_row(self) -> None:
        """Leg u: record whether the store offers Object Lock and versioning. Recorded and never asserted, since a store without them is a valid on-prem store; the planted control is the verdict function itself, which must tell a real answer from a bare 200 and from a dead port."""
        d = self.d
        d.step("%s: Object Lock and versioning, recorded and not asserted" % STEP_LABEL)
        d.assert_equal(
            "supported",
            capability_verdict(
                HTTP_OK, "<ObjectLockEnabled>Enabled</ObjectLockEnabled>", CAPABILITIES[0][2]
            ),
            "planted control: an Enabled configuration reads as supported",
        )
        d.assert_equal(
            "unsupported",
            capability_verdict(HTTP_OK, "", CAPABILITIES[0][2]),
            "planted control: a bare 200 with no configuration reads as unsupported",
        )
        d.assert_equal(
            "unreachable",
            capability_verdict(0, "connection refused", CAPABILITIES[0][2]),
            "planted control: a dead port reads as unreachable, never as a verdict on the store",
        )
        for name, query, marker in CAPABILITIES:
            url = "%s/%s?%s" % (self.endpoint, self.bucket, query)
            headers = wire.sigv4_headers(
                "GET", url, b"", S3_REGION, self.access_key, self.secret_key
            )
            code, body = wire.http_call("GET", url, b"", headers, json_body=False)
            verdict = capability_verdict(code, str(body), marker)
            d.note("STORE-CAPABILITY %s: %s (HTTP %d)" % (name, verdict, code))

    def start_server(
        self, endpoint: str = "", bucket: str = "", log_name: str = "onprem-server.log"
    ) -> bool:
        d = self.d
        d.step("%s: boot src/entry/on-premise.ts against that bucket" % STEP_LABEL)
        self.port = free_port()
        keys = account.generate_crypto_keys(strict=True)
        overrides = onprem_overrides(
            port=self.port,
            db_path=str(self.work / "onprem-account.db"),
            endpoint=endpoint or self.endpoint,
            bucket=bucket or self.bucket,
            access_key=self.access_key,
            secret_key=self.secret_key,
            keys={
                "ed25519_priv": keys.ed25519_priv,
                "ed25519_pub": keys.ed25519_pub,
                "x25519_priv": keys.x25519_priv,
                "x25519_pub": keys.x25519_pub,
                "api_key": keys.api_key,
                "jwt": keys.jwt,
            },
        )
        self.server_log = self.work / log_name
        with self.server_log.open("wb") as sink:
            self.server = self.spawn(
                ["npx", "--no-install", "tsx", "src/entry/on-premise.ts"],
                cwd=str(self.root / "private" / "account"),
                env={**os.environ, **overrides},
                stdin=subprocess.DEVNULL,
                stdout=sink,
                stderr=subprocess.STDOUT,
                start_new_session=True,
            )
        for _ in range(BOOT_TRIES):
            if self.server.poll() is not None:
                break
            if http_status(self.port, "GET", SERVER_INFO)[0] == HTTP_OK:
                d.last_cmd = "GET %s" % SERVER_INFO
                d.assert_equal("200", "200", "the on-premise entry boots and answers server-info")
                return True
            time.sleep(BOOT_INTERVAL_S)
        d.last_cmd = "wait for %s" % SERVER_INFO
        d.assert_equal("200", "0", "the on-premise entry boots and answers server-info")
        log.error(self.log_tail())
        return False

    def log_text(self) -> str:
        if self.server_log is None:
            return ""
        try:
            return self.server_log.read_text(errors="replace")
        except OSError:
            return ""

    def log_tail(self, count: int = 30) -> str:
        return "\n".join(self.log_text().splitlines()[-count:])

    def server_rows(self) -> None:
        d = self.d
        line = boot_line(self.log_text())
        d.last_cmd = "the entry's boot log"
        d.assert_equal(
            "True",
            str(plane_configured(line, self.endpoint, self.bucket)),
            "the boot line reports the configured chunk store (%s)" % (line or "no such line"),
        )
        status, body = http_status(self.port, "GET", USAGE_PATH)
        d.last_cmd = "GET %s (no credential)" % USAGE_PATH
        d.assert_equal(
            "mounted",
            route_verdict(status, body),
            "the backup routes are mounted: a missing credential is refused 401, not 404 or BACKUP_NOT_CONFIGURED",
        )
        for path in ABSENT_ROUTES:
            status, _ = http_status(self.port, "POST", path)
            d.last_cmd = "POST %s" % path
            d.assert_equal(
                str(HTTP_NOT_FOUND),
                str(status),
                "the on-premise factory leaves %s out" % path.rsplit("/account/api/v1", 1)[-1],
            )

    def await_preflight(self) -> str:
        """The preflight's verdict once the boot has printed it; `none` after the wait."""
        for _ in range(PREFLIGHT_TRIES):
            line = preflight_line(self.log_text())
            if line:
                self.d.note(line)
                return preflight_verdict(line)
            time.sleep(BOOT_INTERVAL_S)
        return "none"

    def preflight_row(self) -> None:
        """The boot in hand is RustFS's: a conforming store passes, with what it answered in the line."""
        d = self.d
        verdict = self.await_preflight()
        d.last_cmd = "the entry's preflight line (RustFS)"
        d.assert_equal("passed", verdict, "the store preflight passes against RustFS")
        d.assert_equal(
            "True",
            str("duplicate PUT 412" in preflight_line(self.log_text())),
            "and its line names the 412",
        )
        d.assert_equal(
            "True",
            str(re.search(r"wrong checksum 4\d\d\b", preflight_line(self.log_text())) is not None),
            "and its line names the refused checksum",
        )

    def fake_store_row(self, enforce_checksum: bool, want: str, desc: str) -> None:
        """The same entry over a fake store: the planted control that the verdict above can be something else. A boot failure is the row's own failure."""
        fake = self.fake_factory(enforce_checksum)
        thread = threading.Thread(target=fake.serve_forever, daemon=True)
        thread.start()
        try:
            endpoint = "http://127.0.0.1:%d" % fake.server_address[1]
            if self.start_server(endpoint, FAKE_BUCKET, "onprem-fake-%s.log" % want):
                verdict = self.await_preflight()
                self.d.last_cmd = "the entry's preflight line (%s)" % desc
                self.d.assert_equal(want, verdict, "planted control: %s" % desc)
        finally:
            self.stop_server()
            fake.shutdown()
            fake.server_close()

    # ------------------------------------------------------------------ main

    def stop_server(self) -> None:
        server = self.server
        if server is None or server.poll() is not None:
            return
        with contextlib.suppress(OSError, ProcessLookupError):
            os.killpg(server.pid, 15)
        try:
            server.wait(timeout=10)
        except subprocess.TimeoutExpired:
            with contextlib.suppress(OSError, ProcessLookupError):
                os.killpg(server.pid, 9)

    def run_all(self) -> int:
        d = self.d
        d.selftest_probe()
        if d.selftest:
            d.note("selftest mode: stopping before any server or store work")
            return d.summary()
        self.preflight()
        self.setup_store()
        try:
            self.probe_row()
            self.capability_row()
            if self.start_server():
                self.server_rows()
                self.preflight_row()
        finally:
            self.stop_server()
        self.fake_store_row(False, "failed", "a store that takes any body fails the preflight")
        self.fake_store_row(
            True, "warning", "a store that ignores If-None-Match only draws the warning"
        )
        return d.summary()


def main(argv: list[str]) -> int:
    selftest, keep_work, rest = lib.parse_common_args(argv)
    commit: str | None = None
    if len(rest) == 2 and rest[0] == "--commit":
        commit, rest = rest[1], []
    if rest:
        log.error("Unknown option: %s" % rest[0])
        print(
            "Usage: ./run.sh drill backup-onprem [--selftest] [--keep-work] [--commit <sha>]",
            file=sys.stderr,
        )
        return 2
    if commit and not selftest:
        pinned = backup_check_trigger.pinned_run(paths.repo_root(), "backup-onprem", argv, commit)
        if pinned is not None:
            return pinned
    drill = lib.Drill("backup-onprem", selftest=selftest, keep_work=keep_work)
    drill.commit = commit
    with lib.exit_on_signals():
        drill.init()
        rc = 1
        try:
            rc = OnPrem(drill).run_all()
        except SystemExit as exc:
            rc = int(exc.code) if isinstance(exc.code, int) else 1
            if rc != 0:
                drill.abort("the drill stopped before its assertions finished (exit %d)" % rc)
        except OSError as exc:
            log.error(str(exc))
            rc = drill.abort("the drill stopped before its assertions finished: %s" % exc)
        finally:
            drill.teardown()
    # The on-premise half of the backup receipt (box J4).
    backup_check_trigger.record_drill(drill, backup_check_trigger.ONPREM_HALF, rc)
    return rc


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
