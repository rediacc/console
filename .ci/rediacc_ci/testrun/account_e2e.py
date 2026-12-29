"""Port of `.ci/scripts/test/run-account-e2e.sh`: start a backend API (SQLite), install Playwright browsers, run the account portal suite, prove the `@webauthn` tests ran, and clean up.

Phases and every environment variable handed to the backend are the twin's. The paths come from `paths.repo_root()`, so a fixture tree selected with `$REDIACC_CI_ROOT` exercises the whole script without touching `private/account`.

Deliberate differences from the twin (Rule T), each with a test that fails on the bash behaviour:

  1. UNKNOWN AND MALFORMED ARGUMENTS. The twin's `parse_args` ignored anything it did not know (`--proejcts firefox` ran chromium) and read `--skip-setup <word>` as the value `<word>`, which is not `true`, so setup ran. Unknown flags are refused (exit 2) and `--skip-setup` is a plain switch.
  2. REQUIRED SECRETS ARE CHECKED FIRST. `${ACCOUNT_ED25519_PRIVATE_KEY:?}` and its siblings were expanded only when the backend's environment array was built, AFTER the twin's `stripe listen` (a step since removed with the Stripe integration) had been started. A missing secret is refused before anything starts. A half-supplied X25519 pair is refused too; the twin died on an unbound variable.
  3. THE BACKEND'S WHOLE PROCESS TREE IS STOPPED. `npx` forks, so `kill $BACKEND_PID` ended the wrapper and left the tsx server holding the port. The backend leads its own session and the group is signalled.
  4. A MISSING `private/account` IS A FAILURE UNDER CI. The twin logged a warning and exited 0, so a job that forgot `submodules: true` passed having run no test. Outside CI it still skips with exit 0.
  5. THE REAL-PROVIDER SPEC IS PROVEN TO HAVE RUN. The twin predates it. A spec file tagged `@real-provider` drives a real passkey provider (the pinned Bitwarden extension against a throwaway Vaultwarden vault), and a leg that holds one must report at least one such chromium test as `expected` and none skipped or failed. Whether a leg holds one is read from the files themselves, so a tree without the spec behaves exactly as the twin did.
"""

import contextlib
import dataclasses
import json
import os
import pathlib
import re
import signal
import subprocess
import sys
import time
import typing
import urllib.error
import urllib.request

from rediacc_ci import log, paths, proc
from rediacc_ci.core import common
from rediacc_ci.infra import apt_retry
from rediacc_ci.testrun import shard

MIN_WEBAUTHN_TESTS = 20
REAL_PROVIDER_TAG = "@real-provider"
MIN_REAL_PROVIDER_TESTS = 1
USAGE = 'usage: PYTHONPATH=.ci python3 -m rediacc_ci.testrun.account_e2e [--projects "chromium firefox"] [--grep TAG] [--skip-setup] [--workers N] [--shard-manifest PATH --shard I/N]'
REQUIRED_SECRETS = (
    "ACCOUNT_ED25519_PRIVATE_KEY",
    "ACCOUNT_ED25519_PUBLIC_KEY",
    "ACCOUNT_SERVER_API_KEY",
    "ACCOUNT_JWT_SECRET",
    "ROOT_EMAIL",
)
ED25519_PROGRAM = """
const crypto = require('crypto');
const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
console.log(JSON.stringify({
    private: privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),
    public: publicKey.export({type:'spki',format:'der'}).toString('base64')
}));
"""
DERIVE_REPORT_PUBLIC_PROGRAM = """
const crypto = require('crypto');
const priv = crypto.createPrivateKey({ key: Buffer.from(process.env.REPORT_ED25519_PRIVATE_KEY, 'base64'), format: 'der', type: 'pkcs8' });
process.stdout.write(crypto.createPublicKey(priv).export({ type: 'spki', format: 'der' }).toString('base64'));
"""
X25519_PROGRAM = """
const crypto = require('crypto');
const { privateKey, publicKey } = crypto.generateKeyPairSync('x25519');
console.log(JSON.stringify({
    private: privateKey.export({type:'pkcs8',format:'der'}).toString('base64'),
    public: publicKey.export({type:'spki',format:'der'}).toString('base64')
}));
"""


class UsageError(Exception):
    """Bad command line. Exit 2."""


class RefusedError(Exception):
    """The run cannot proceed; the message is the diagnostic. Exit 1."""


# `playwright install-deps` runs `apt-get update` as root. On 2026-11-11 (run 43043942649, job 130614077193) the ubuntu 26.04 runner image could not resolve security.ubuntu.com and the step sat on 20 s `Ign:` lines for about 10 minutes before global-setup began, with stderr discarded. The runner image already carries the libraries, so apt is skipped when every package Playwright would install is present, and otherwise it is bounded and fails by name.
SYSTEM_DEPS_TIMEOUT_S = 120


ALL_PRESENT_LINE = "All system dependencies are installed."
MISSING_HEADER = "Missing system dependencies"
PACKAGE_NAME = re.compile(r"[a-z0-9][a-z0-9+.:-]*")


def dry_run_packages(dry_run_output: str) -> list[str]:
    """Package names `playwright install-deps --dry-run` lists under its `Missing system dependencies (N):` header (Playwright 1.65, which exits 1 when any are missing); empty when it prints no such list. Raises RefusedError for a listed line that is not a package name."""
    packages: list[str] = []
    listing = False
    for line in dry_run_output.splitlines():
        if line.startswith(MISSING_HEADER):
            listing = True
        elif listing and line.startswith((" ", "\t")) and line.strip():
            name = line.strip()
            # A package name only: an option-looking line must never reach dpkg-query or apt-get as an argument, and a listed line that is not a name is refused rather than dropped, so a missing library is not found only at browser launch.
            if not PACKAGE_NAME.fullmatch(name):
                raise RefusedError(
                    f"playwright install-deps --dry-run lists {name[:80]!r}, which is not a package name; cannot tell which system packages are missing"
                )
            packages.append(name)
        elif listing:
            break
    return packages


def packages_missing(packages: list[str], runner: typing.Callable[..., typing.Any]) -> list[str]:
    """The subset of `packages` dpkg does not report installed."""
    missing = []
    for package in packages:
        result = runner(
            ["dpkg-query", "-W", "-f=${Status}", package],
            capture_output=True,
            text=True,
            check=False,
        )
        if result.returncode != 0 or "install ok installed" not in (result.stdout or ""):
            missing.append(package)
    return missing


def install_system_deps(
    browser: str,
    cwd: pathlib.Path | str,
    runner: typing.Callable[..., typing.Any] = subprocess.run,
    sleep: typing.Callable[[float], None] = time.sleep,
    fallback: typing.Callable[[], typing.Any] = apt_retry.system_fallback,
) -> bool:
    """True when apt ran, False when every system package was already installed. Raises RefusedError naming the step when the dry run is unreadable or apt fails or passes SYSTEM_DEPS_TIMEOUT_S."""
    base = ["npx", "--no-install", "playwright", "install-deps", browser]
    try:
        dry = runner(
            [*base, "--dry-run"],
            cwd=cwd,
            capture_output=True,
            text=True,
            check=False,
            timeout=SYSTEM_DEPS_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired as exc:
        raise RefusedError(
            f"playwright install-deps --dry-run {browser} timed out after {SYSTEM_DEPS_TIMEOUT_S}s"
        ) from exc
    out = dry.stdout or ""
    if dry.returncode == 0 and ALL_PRESENT_LINE in out:
        log.info(f"Playwright system deps for {browser} already present; skipping apt")
        return False
    packages = dry_run_packages(out)
    if dry.returncode not in (0, 1) or (dry.returncode == 1 and not packages):
        # rc=1 is how Playwright 1.65 reports missing packages; rc=1 with no list is a real failure, and stdout is where it speaks.
        raise RefusedError(
            f"playwright install-deps --dry-run {browser} failed (rc={dry.returncode}): {((dry.stderr or '').strip() or out.strip())[-300:]}"
        )
    if not packages:
        # An unparseable dry run (an output-format change) must not read as "nothing missing": the libraries would then be found absent only at browser launch.
        raise RefusedError(
            f"playwright install-deps --dry-run {browser} printed no `Missing system dependencies` list; cannot tell which system packages are missing"
        )
    missing = packages_missing(packages, runner)
    if not missing:
        log.info(
            f"Playwright system deps for {browser} already present ({len(packages)} packages); skipping apt"
        )
        return False
    log.info(f"Installing Playwright system deps for {browser}; missing: {' '.join(missing)}")
    try:
        apt_retry.run_with_retry(
            base,
            timeout=SYSTEM_DEPS_TIMEOUT_S,
            runner=runner,
            sleep=sleep,
            fallback=fallback,
            cwd=cwd,
        )
    except apt_retry.AptRetryError as exc:
        raise RefusedError(f"playwright install-deps {browser}: {exc}") from exc
    return True


@dataclasses.dataclass
class Options:
    projects: str = "chromium"
    grep: str = ""
    skip_setup: bool = False
    workers: str = "1"
    shard_manifest: str = ""
    shard: str = ""


def parse(argv: list[str]) -> Options:
    opts = Options()
    value_flags = {
        "--projects": "projects",
        "--grep": "grep",
        "--workers": "workers",
        "--shard-manifest": "shard_manifest",
        "--shard": "shard",
    }
    i = 0
    while i < len(argv):
        arg = argv[i]
        flag, eq, inline = arg.partition("=")
        if arg == "--skip-setup":
            opts.skip_setup = True
            i += 1
        elif flag in value_flags:
            if eq:
                value, step = inline, 1
            elif i + 1 < len(argv) and not argv[i + 1].startswith("--"):
                value, step = argv[i + 1], 2
            else:
                raise UsageError(f"{flag} needs a value")
            setattr(opts, value_flags[flag], value)
            i += step
        else:
            raise UsageError(f"unknown argument: {arg}")
    if bool(opts.shard_manifest) != bool(opts.shard):
        raise RefusedError("--shard-manifest and --shard must both be given, or neither")
    return opts


def grep_has(path: pathlib.Path, needle: str) -> bool:
    try:
        return needle in path.read_text(errors="replace")
    except OSError:
        return False


def has_webauthn_files(files: list[str], tests_dir: pathlib.Path) -> bool:
    """Whether the leg holds an `@webauthn` spec: always when unsharded, else derived from the leg's own files."""
    if not files:
        return True
    return bool(webauthn_files(files, tests_dir))


def webauthn_files(files: list[str], tests_dir: pathlib.Path) -> list[str]:
    """The `@webauthn` specs of a leg. The live specs are left out: playwright.config.ts runs none of them here."""
    return [
        name for name in files if "-live-" not in name and grep_has(tests_dir / name, "@webauthn")
    ]


def has_real_provider(files: list[str], tests_dir: pathlib.Path) -> bool:
    """Whether this run holds a `@real-provider` spec: the leg's own files when sharded, else every spec under `tests_dir`."""
    if files:
        return any(grep_has(tests_dir / name, REAL_PROVIDER_TAG) for name in files)
    return any(grep_has(path, REAL_PROVIDER_TAG) for path in sorted(tests_dir.rglob("*.ts")))


def webauthn_report(report: dict) -> tuple[dict[str, int], list[str]]:
    """Count `@webauthn` chromium tests by status, the twin's embedded node program as Python."""
    return tag_report(report, "webauthn")


def tag_report(report: dict, tag: str) -> tuple[dict[str, int], list[str]]:
    """Count the chromium tests tagged `@<tag>` by status, with every one that is not `expected` named."""
    counts = {"expected": 0, "skipped": 0, "other": 0}
    bad: list[str] = []

    def walk(suite: dict, trail: list[str]) -> None:
        here = [*trail, suite["title"]] if suite.get("title") else trail
        for spec in suite.get("specs") or []:
            title = " > ".join([*here, spec.get("title", "")])
            tagged = f"@{tag}" in title or any(
                str(t).lstrip("@") == tag for t in spec.get("tags") or []
            )
            if not tagged:
                continue
            for test in spec.get("tests") or []:
                if test.get("projectName") != "chromium":
                    continue
                status = test.get("status")
                if status == "expected":
                    counts["expected"] += 1
                else:
                    counts["skipped" if status == "skipped" else "other"] += 1
                    bad.append(f"{status}: {title}")
        for child in suite.get("suites") or []:
            walk(child, here)

    for suite in report.get("suites") or []:
        walk(suite, [])
    return counts, bad


def webauthn_specs_without_a_pass(report: dict, files: list[str]) -> list[str]:
    """The specs of `files` from which no `@webauthn` chromium test of the report passed."""
    passed: set[str] = set()
    for file_suite in report.get("suites") or []:
        counts, _ = webauthn_report({"suites": [file_suite]})
        if counts["expected"] > 0:
            passed.add(str(file_suite.get("file") or file_suite.get("title") or ""))
    return [name for name in files if name not in passed]


def check_webauthn(results_json: pathlib.Path, floor: int, files: list[str] | None = None) -> bool:
    """None skipped or failed, and at least `floor` ran. A leg gives its `@webauthn` specs as `files`: each of them must have passed a test."""
    if not results_json.exists():
        print(f"no Playwright JSON report at {results_json}", file=sys.stderr)
        return False
    report = json.loads(results_json.read_text(encoding="utf-8"))
    counts, bad = webauthn_report(report)
    print(
        f"@webauthn chromium tests: {counts['expected']} expected, {counts['skipped']} skipped, {counts['other']} other"
    )
    for line in bad:
        print(f"  {line}", file=sys.stderr)
    if counts["skipped"] > 0 or counts["other"] > 0 or counts["expected"] < floor:
        print(f"need >= {floor} expected and none skipped or failed", file=sys.stderr)
        return False
    silent = webauthn_specs_without_a_pass(report, files or [])
    for name in silent:
        print(f"  no @webauthn test of {name} ran", file=sys.stderr)
    return not silent


def check_real_provider(results_json: pathlib.Path) -> bool:
    """True when the `@real-provider` chromium tests ran: at least one `expected`, none skipped, none failed."""
    if not results_json.exists():
        print(f"no Playwright JSON report at {results_json}", file=sys.stderr)
        return False
    counts, bad = tag_report(
        json.loads(results_json.read_text(encoding="utf-8")), REAL_PROVIDER_TAG.lstrip("@")
    )
    print(
        f"{REAL_PROVIDER_TAG} chromium tests: {counts['expected']} expected, {counts['skipped']} skipped, {counts['other']} other"
    )
    for line in bad:
        print(f"  {line}", file=sys.stderr)
    if counts["skipped"] > 0 or counts["other"] > 0 or counts["expected"] < MIN_REAL_PROVIDER_TESTS:
        print(
            f"need >= {MIN_REAL_PROVIDER_TESTS} expected and none skipped or failed",
            file=sys.stderr,
        )
        return False
    return True


class Run:
    """One invocation: the processes it owns and the cleanup that stops them."""

    def __init__(self, opts: Options) -> None:
        self.opts = opts
        self.backend: subprocess.Popen | None = None
        root = paths.repo_root()
        self.root = root
        self.account_dir = root / "private" / "account"
        self.e2e_dir = self.account_dir / "e2e"
        self.api_port = os.environ.get("ACCOUNT_API_PORT") or "3001"
        self.e2e_port = os.environ.get("E2E_PORT") or "5173"

    @staticmethod
    def _stop(process: subprocess.Popen) -> None:
        with contextlib.suppress(OSError):
            os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            with contextlib.suppress(OSError):
                os.killpg(process.pid, signal.SIGKILL)

    def cleanup(self) -> None:
        log.step("Cleaning up...")
        if self.backend is not None and self.backend.poll() is None:
            log.info(f"Stopping backend API (PID {self.backend.pid})")
            self._stop(self.backend)
        db = self.account_dir / "e2e-account.db"
        if not self.opts.skip_setup and db.is_file():
            log.info("Removing E2E database...")
            for suffix in ("", "-wal", "-shm"):
                pathlib.Path(str(db) + suffix).unlink(missing_ok=True)
        log.info("Cleanup complete")

    def install_dependencies(self) -> None:
        log.step("Installing account dependencies...")
        for directory in (self.account_dir, self.account_dir / "web", self.e2e_dir):
            if (
                not (directory / "node_modules").is_dir()
                and subprocess.run(["npm", "ci"], cwd=directory, check=False).returncode != 0
            ):
                raise RefusedError(f"npm ci failed in {directory}")

    def x25519_pair(self) -> tuple[str, str]:
        private = os.environ.get("ACCOUNT_X25519_PRIVATE_KEY") or ""
        public = os.environ.get("ACCOUNT_X25519_PUBLIC_KEY") or ""
        if private and public:
            return private, public
        if private or public:
            raise RefusedError(
                "ACCOUNT_X25519_PRIVATE_KEY and ACCOUNT_X25519_PUBLIC_KEY must be set together, or neither"
            )
        done = subprocess.run(
            ["node", "-e", X25519_PROGRAM],
            capture_output=True,
            text=True,
            check=False,
            stdin=subprocess.DEVNULL,
        )
        if done.returncode != 0:
            raise RefusedError(f"node could not generate the X25519 keys: {done.stderr.strip()}")
        pair = json.loads(done.stdout)
        return pair["private"], pair["public"]

    def check_report_pair(self, private: str, public: str) -> None:
        """Refuse a caller's REPORT_ED25519_* pair whose halves do not match: reports signed by the server would not verify under the published key."""
        done = subprocess.run(
            ["node", "-e", DERIVE_REPORT_PUBLIC_PROGRAM],
            env={**os.environ, "REPORT_ED25519_PRIVATE_KEY": private},
            capture_output=True,
            text=True,
            check=False,
            stdin=subprocess.DEVNULL,
        )
        if done.returncode != 0:
            raise RefusedError(
                f"node could not derive the public half of REPORT_ED25519_PRIVATE_KEY: {done.stderr.strip()}"
            )
        if done.stdout.strip() != public:
            raise RefusedError(
                "REPORT_ED25519_PRIVATE_KEY and REPORT_ED25519_PUBLIC_KEY are not one pair: reports would not verify under the published key"
            )

    def report_pair(self) -> tuple[str, str]:
        """The incident-report signing pair (`REPORT_ED25519_*`, PKCS8 and SPKI base64): the caller's when both names are set, else a throwaway minted per start-up, so TEST_MODE report generation does not stop at REPORT_KEY_NOT_CONFIGURED. The private half goes to the backend's environment only."""
        private = (os.environ.get("REPORT_ED25519_PRIVATE_KEY") or "").strip()
        public = (os.environ.get("REPORT_ED25519_PUBLIC_KEY") or "").strip()
        if private and public:
            self.check_report_pair(private, public)
            return private, public
        done = subprocess.run(
            ["node", "-e", ED25519_PROGRAM],
            capture_output=True,
            text=True,
            check=False,
            stdin=subprocess.DEVNULL,
        )
        if done.returncode != 0:
            raise RefusedError(
                f"node could not generate the report signing keys: {done.stderr.strip()}"
            )
        pair = json.loads(done.stdout)
        return pair["private"], pair["public"]

    def start_backend(self) -> None:
        x_private, x_public = self.x25519_pair()
        report_private, report_public = self.report_pair()
        log.step(f"Starting backend API on port {self.api_port}...")
        env = {
            **os.environ,
            "ACCOUNT_ED25519_PRIVATE_KEY": os.environ.get("ACCOUNT_ED25519_PRIVATE_KEY", ""),
            "ACCOUNT_ED25519_PUBLIC_KEY": os.environ.get("ACCOUNT_ED25519_PUBLIC_KEY", ""),
            "ACCOUNT_X25519_PRIVATE_KEY": x_private,
            "ACCOUNT_X25519_PUBLIC_KEY": x_public,
            "REPORT_ED25519_PRIVATE_KEY": report_private,
            "REPORT_ED25519_PUBLIC_KEY": report_public,
            "ACCOUNT_SERVER_API_KEY": os.environ.get("ACCOUNT_SERVER_API_KEY", ""),
            "ACCOUNT_JWT_SECRET": os.environ.get("ACCOUNT_JWT_SECRET", ""),
            "ROOT_EMAIL": os.environ.get("ROOT_EMAIL", ""),
            "DATABASE_PATH": "e2e-account.db",
            "PUBLIC_SITE_URL": f"http://localhost:{self.e2e_port}",
            # WebAuthn/passkey ceremonies: the origin must equal the BROWSER origin (the Vite e2e port) or the ceremony's origin check fails.
            "WEBAUTHN_RP_ID": "localhost",
            "WEBAUTHN_RP_NAME": "Rediacc",
            "WEBAUTHN_ORIGIN": f"http://localhost:{self.e2e_port}",
            "PORT": self.api_port,
            # TEST_MODE is the only opener for the /test/* seed and email-capture routes; deployed Workers never set it.
            "TEST_MODE": "true",
            # The Terms gate (private/account src/middleware/terms.ts, on by default) answers 403 TERMS_ACCEPTANCE_REQUIRED to every signed-in call of a user who has not accepted the Terms, and the e2e users never do; TERMS_GATE=false is honoured only under TEST_MODE, as in tests/integration/helpers/test-db.ts.
            "TERMS_GATE": "false",
            # Off, as in onprem_stack.py: outside CI the server pulls the advisory feed of the hosted production server at start, and no spec may depend on that server.
            "ADVISORY_TICK_MS": "0",
            # The contracting company of the partner agreements and statements (private/account 27-partner-program): an invented one, whatever the shell holds.
            "SELLER_NAME": "Example Seller OU",
            "SELLER_COUNTRY": "EE",
            "SELLER_REGISTRATION_NUMBER": "12345678",
            "SELLER_VAT_NUMBER": "EE123456789",
            "SELLER_ADDRESS_LINE1": "Example 1",
            "SELLER_CITY": "Tallinn",
            "SELLER_POSTAL_CODE": "10111",
            # The partner chat counts as set up only with all four, and its page asks at once whether it is. The address is a name that never exists (RFC 2606), so a question sent by mistake reaches nobody; an answer of a model is the business of the unit tests.
            "PARTNER_CHAT_URL": "https://partner-chat.invalid",
            "PARTNER_CHAT_KEY": "e2e-no-key",
            "PARTNER_CHAT_MODEL": "claude-sonnet-5-6",
            "PARTNER_CHAT_REGION": "eu",
        }
        self.backend = subprocess.Popen(
            ["npx", "--no-install", "tsx", "src/entry/node.ts"],
            cwd=self.account_dir,
            env=env,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
        )
        time.sleep(2)
        if self.backend.poll() is not None:
            raise RefusedError(f"Backend API process exited immediately (PID {self.backend.pid})")
        log.step("Waiting for the backend API...")
        outcome = proc.retry_with_backoff(
            self.healthy,
            attempts=6,
            delay=2,
            on_retry=lambda attempt, attempts, pause, _r: log.warn(
                f"Attempt {attempt}/{attempts} failed, retrying in {int(pause)}s..."
            ),
        )
        if not outcome.ok:
            log.error("Command failed after 6 attempts")
            raise RefusedError(f"Backend API failed to start on port {self.api_port}")
        log.info("Backend API is healthy")

    def healthy(self) -> bool:
        try:
            with urllib.request.urlopen(
                f"http://localhost:{self.api_port}/health", timeout=5
            ) as response:
                return 200 <= response.status < 300
        except (urllib.error.URLError, OSError, ValueError):
            return False

    def install_browsers(self, projects: list[str]) -> None:
        log.step(f"Installing Playwright browsers: {self.opts.projects}")
        for browser in projects:
            if (
                subprocess.run(
                    ["npx", "--no-install", "playwright", "install", browser],
                    cwd=self.e2e_dir,
                    check=False,
                ).returncode
                != 0
            ):
                raise RefusedError(f"npx playwright install {browser} failed")
            if common.is_ci():
                install_system_deps(browser, self.e2e_dir)

    def run_tests(self, projects: list[str], files: list[str]) -> bool:
        log.step("Running Account Portal E2E tests...")
        cmd = [
            "npx",
            "--no-install",
            "playwright",
            "test",
            *[f"--project={p}" for p in projects],
            f"--workers={self.opts.workers}",
            "--timeout=60000",
        ]
        if self.opts.grep:
            cmd += ["--grep", self.opts.grep]
        cmd += files
        env = {**os.environ, "VITE_API_URL": f"http://localhost:{self.api_port}"}
        return subprocess.run(cmd, cwd=self.e2e_dir, env=env, check=False).returncode == 0


def main(argv: list[str]) -> int:
    try:
        opts = parse(argv)
    except UsageError as exc:
        log.error(str(exc))
        print(USAGE, file=sys.stderr)
        return 2
    except RefusedError as exc:
        log.error(str(exc))
        return 1

    run = Run(opts)
    files: list[str] = []
    if opts.shard_manifest:
        try:
            for unit in shard.leg_ids(opts.shard_manifest, opts.shard):
                name = unit.removeprefix("account-e2e:")
                if name == unit:
                    log.error(f"shard manifest id '{unit}' is not an account-e2e unit")
                    return 1
                files.append(name)
        except shard.ShardError as exc:
            print(exc, file=sys.stderr)
            return 1
    has_webauthn = has_webauthn_files(files, run.e2e_dir / "tests")
    real_provider = has_real_provider(files, run.e2e_dir / "tests")

    if not (run.account_dir / "package.json").is_file():
        if common.is_ci():
            log.error(
                "Account submodule not available; the job must check out with submodules: true"
            )
            return 1
        log.warn("Account submodule not available, skipping E2E tests")
        return 0
    if not run.e2e_dir.is_dir():
        log.warn("Account E2E directory not found, skipping")
        return 0

    projects = opts.projects.split()
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    try:
        os.chdir(run.root)
        if not opts.skip_setup:
            missing = [name for name in REQUIRED_SECRETS if not os.environ.get(name)]
            if missing:
                raise RefusedError(f"{', '.join(missing)} must be set")
        run.install_dependencies()
        if not opts.skip_setup:
            run.start_backend()
        run.install_browsers(projects)
        if not run.run_tests(projects, files):
            log.error("Account Portal E2E tests failed")
            return 1
        log.info("Account Portal E2E tests passed")
        # Phase 5: prove the WebAuthn virtual-authenticator tests RAN. They skip on any browser but Chromium, so a green run is no evidence on its own.
        if "chromium" in projects and (not opts.grep or "webauthn" in opts.grep) and has_webauthn:
            results = run.e2e_dir / "reports" / "e2e" / "results.json"
            # The 5 legs share the specs, so the number for the whole suite is no measure for one of them.
            specs = webauthn_files(files, run.e2e_dir / "tests")
            floor = len(specs) if files else MIN_WEBAUTHN_TESTS
            log.step(f"Checking @webauthn coverage in {results} (floor: {floor})")
            if not check_webauthn(results, floor, specs):
                log.error("WebAuthn virtual-authenticator coverage check failed")
                return 1
            log.info("WebAuthn virtual-authenticator tests ran")
        # Phase 6: prove the real-provider spec RAN. It never skips by design, and this is what keeps a later skip, or a filter that drops it, from reading as green.
        if (
            "chromium" in projects
            and (not opts.grep or "real-provider" in opts.grep)
            and real_provider
        ):
            results = run.e2e_dir / "reports" / "e2e" / "results.json"
            log.step(f"Checking {REAL_PROVIDER_TAG} coverage in {results}")
            if not check_real_provider(results):
                log.error("Real-provider coverage check failed")
                return 1
            log.info("Real-provider tests ran")
        return 0
    except RefusedError as exc:
        if str(exc):
            log.error(str(exc))
        return 1
    finally:
        run.cleanup()


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
