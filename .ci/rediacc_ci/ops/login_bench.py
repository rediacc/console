"""Headless login of a bench config (`eu-bench`, `us-bench` or `asia-bench`) into its bench origin with the operator's own bench account.

    npm run login:bench                      # the eu bench (`BENCH_ORIGIN`, config eu-bench)
    npm run login:bench -- --region us       # the us bench (host and D1 name from regions.json `bench`, config us-bench)
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.login_bench [--region eu|us|asia] [--server URL] [--config NAME]

    npm run login:bench -- --all-regions     # eu, us and asia in one run (the one action after an IP change)

`--region` picks the bench; `--server` and `--config` may only repeat that region's own values. The store entry each bench config attaches to is named by the scope of that bench's machine secret, never by `--config-id` (the CLI refuses the two together).

BENCH ONLY (operator order 2026-10-27). The run refuses, with a named error and exit 2, any server other than the selected region's bench origin and any rdc config other than that region's, before it reads a credential. The one exception is the internal `--mail-token` child entry, which the re-enrolment starts under its bench's deploy profile (`deploy-bench-<region>`, `deploy-bench-<region>`): it reads the Cloudflare keys to query that bench's D1 and prints one reauth token. Edge and stable keep human login; no profile binds an account for them.

THE STEPS, in order:

  1. Re-execute under the bench's own login profile (`rediacc_ci.core.bws_env exec`), unless it is already bound: `bench-login-<region>`, which maps that bench's `_<REGION>` store entries onto the names the tool reads. The profile binds ROOT_EMAIL, BENCH_ROOT_PASSWORD, BENCH_ROOT_TOTP_SEED, REDIACC_MACHINE_SECRET (the ONE machine secret every config enrolls with, operator ruling ASKED:2026-11-24T13:43Z) and REDIACC_MACHINE_SECRET_ID (that bench's own id for it, from `REDIACC_MACHINE_SECRET_ID_BENCH_<REGION>`: the account server gives each store's mint its own id). Another bench's login profile already bound is refused with exit 2, because `bws_env exec` never overwrites a name already set.
  2. Refuse a value that is unset or still the placeholder `PLACEHOLDER-operator-fills`, naming its Bitwarden entry, before anything else runs.
  3. Refresh the bench IP allowlist (`rediacc_ci.ops.bench_access add-current`, which binds its own `bench-access` profile). The bench values are removed from that child's environment.
  3b. Probe the account with its own password login (`POST /auth/login`, the same route the CLI uses). Three outcomes:
      - A TOTP challenge: the code from the seed is spent on `POST /auth/2fa/verify`; a first refusal (a 4xx) is retried once with the next window's code; a 429 or 5xx is a rate-limit or server fault and stops at once with a fault message, never the stale-seed one (the account refuses a code already spent, so a second run inside one window is refused with a good seed), and a second refusal is the STALE-SEED refusal (TOTP is on but the seed in `BENCH_ROOT_TOTP_SEED` is not the one the account holds, because the mirror cleared it and it was re-enrolled elsewhere), a LoginError that names the remedy and does not retry again.
      - No challenge, because TOTP is off (`mirror_config_store` copies the operator row with TOTP cleared, since `users.totp_secret` is sealed per Worker): the run RE-ENROLS through the account's own API with the session the probe just opened. `POST /auth/2fa/setup` and `/auth/2fa/enable` need an elevated session, and the only headless elevation is the reauth mail: `POST /auth/reauth`, the link read from the bench D1 `captured_emails` (kind `reauth`, a child under `bws_env exec --profile deploy-bench-<region>` (`deploy-bench-<region>` for another bench) that prints only the token to this process), `POST /auth/reauth/verify`. The new seed is written to that bench's own Bitwarden entry, `BENCH_ROOT_TOTP_SEED` for eu and `BENCH_ROOT_TOTP_SEED_<REGION>` for the others (`seed_entry`; `bws_env store-from-env`, the value in the writer's child environment as `BENCH_ROOT_TOTP_SEED_NEW`; argv names that variable and never holds the value) BEFORE `/auth/2fa/enable`, so a failed write leaves TOTP off and the next run enrols again, never an enabled account whose seed was lost. The backup codes the enable answers are dropped unread.
      - An unproven mailbox (HTTP 403 with `emailProofRequired`, since the ruling ASKED:2026-12-03): the right password has earned a mailed code, which is read from the bench's captured mail like the reauth link and typed in the same session. The mailbox is proven from then on.
  3c. In the same session, accept the current Terms of Service when the account's acceptance does not satisfy them (`GET`/`POST /portal/terms[/accept]`, the version and digest the server reports; operator ruling ASKED:2026-11-11T17:38Z, bench only).
  4. Compute the six-digit TOTP code in memory (`rediacc_ci.ops.totp`), waiting for the next 30 s window when fewer than `MIN_WINDOW_LEFT` seconds remain, then run `./rdc.sh --config eu-bench auth login --server <BENCH_ORIGIN>` with REDIACC_LOGIN_EMAIL, REDIACC_LOGIN_PASSWORD and REDIACC_LOGIN_TOTP in the child environment.
  5. Always run `./rdc.sh --config eu-bench vault enable --machine-secret <REDIACC_MACHINE_SECRET_ID> --api-url <BENCH_ORIGIN>` with REDIACC_MACHINE_SECRET in the child environment (the id rides argv, the secret never does; the login's api token carries the `config:enroll` scope the enrollment needs); `vault status` is not consulted, because it reports "connected" even when this device has lost its key for the store (the Linux kernel keyring is empty after a restart; measured 2026-11-10). Exit 0 is done: a first link, or this device enrolled again against the same store. Exit 2 is done only when the output says the config is linked and this device can already open it (the CLI's "this device can open it, so there is nothing to enable" refusal); any other failure exits 1 naming the step.
  4b. Before the auth login, run `./rdc.sh config init <config> --server <origin>` when the region's rdc config file does not exist yet.
  4a. When the config's `remote.apiUrl` names another origin (for instance the retired `https://bench.rediacc.cloud`, which no longer answers), run `vault disable --local -y` before the auth login and add `--force` to step 5: the store's copy replaces the local file (kept as `.bak`), never the reverse. The CLI refuses an agent a login to another server while the config is linked. It lets an agent unlink only a config of a bench server (`bench.host` and `bench.retiredHosts` of regions.json) or of this computer, and not where a policy governs the config: then a person runs it. A run that fails after the unlink says so, and the next run finishes the work.
  6. Print `./rdc.sh --config eu-bench vault status`.

ORG PIN (incident 84b38ccf). A user in several orgs is bound to the org of their newest session, and the headless CLI login cannot name one, so every login landed in the agent org. The login now sets `REDIACC_LOGIN_ORG` to the org that owns the region's config store (`.ci/config/bench-store-orgs.json`; a region with no entry pins nothing; an unreadable or malformed file is an error), and exits 1 before `vault enable` when `api-token-<config>.json` records another org. A stored token bound to another org is never reused.

CONCURRENT RUNS. Steps 2-6 run under an exclusive file lock on the shared bench root login (`<cache>/rediacc/bench-root-login.lock`, `flock`, also taken by `bench_store.sign_in`), so agents running the login at once wait for each other instead of colliding on the shared root login. Once the lock is held, a config whose token already answers `rdc auth status` is reused: steps 2 to 4b (the password probe, the terms, the auth login) are skipped and steps 5 and 6 (the store enrollment) still run, since the status answers 0 on a device whose key a restart emptied (`--force` logs in anyway). The wait for the lock is bounded (`LOCK_WAIT_S`); a holder that outlasts it is a named error naming the lock file. The lock file also records, per TOTP seed, the window of the last code this host submitted; a run never submits a second code from the same 30 s window and waits for the next one.

ALL REGIONS (operator ruling 2026-11-29: the operator is the only admin and user of the bench, so a new IP is registered for all three at once). `--all-regions` runs the login of eu, us and asia in turn, each as its own child (so each enters its own `bench-login-<region>` profile), continues past a failed region, and exits 1 naming every failed region. It takes no other argument. A single-region login also compares this machine's public IP (`bench_access.detect_public_ips`) with the one recorded by the last successful run in `.ci/cache/bench-login/ip.json` (untracked build state, one file per tree, addresses only, never a secret); when they differ, it logs in the other two regions as well, and records the new address only when every one of them succeeded, so a failed rerun repeats the fan-out. With no record there is nothing to compare, so no fan-out, and a single-region login does not seed the record (it would claim every region is bound to an address only one was logged in under); only `--all-regions` does. The children run with `BENCH_LOGIN_NO_FANOUT=1`, which skips this comparison, so the fan-out never recurses.

WHOSE STEP IT IS. Running this is an agent's own step, never an operator one: when an eu-bench command answers that its login is "tied to another network address", that the IP address changed, or "Not logged in", the remedy is `npm run login:bench` and a rerun, not a request for an authenticator code. `rediacc_ci.ops.live_proof` does that itself (`login_needed`, `targets_config`, `REMEDY_ARGV`). A changed IP alone needs no login at all: `./rdc.sh` exports `REDIACC_IP_REBIND_CODE_COMMAND` for a bench config, so the CLI moves the token with the code `rediacc_ci.ops.rebind_code` derives from this bench's seed and the command continues.

SECRETS. Every value travels by name in a child's environment: never on argv, never printed, never logged. Each `rdc` child gets only the values its own step needs, and `RDC_DEV`, `REDIACC_CONFIG`, `REDIACC_TOKEN` and `REDIACC_ACCOUNT_SERVER` are dropped from it, so an inherited dev selection cannot redirect the login to another server or config. A failed step exits 1 naming the step.
"""

from __future__ import annotations

import contextlib
import dataclasses
import fcntl
import hashlib
import http.client
import importlib
import json
import os
import re
import subprocess
import sys
import threading
import time
from collections.abc import Callable, Iterator, Mapping, Sequence
from datetime import UTC, datetime, timedelta
from typing import Protocol
from urllib.parse import urlsplit

from rediacc_ci import log, paths
from rediacc_ci.core import bws_env, terms_notice, wrangler
from rediacc_ci.core import regions as region_reader
from rediacc_ci.ops import (
    bench_access,
    bench_ai_provider,
    bench_preflight,
    deploy_bench,
    login_lock_state,
    totp,
)
from rediacc_ci.well_known import BENCH_ORIGIN

PROFILE_ROLE = "login"
SERVER = BENCH_ORIGIN
CONFIG = "eu-bench"
DEFAULT_REGION = bench_preflight.DEFAULT_REGION
REGIONS = region_reader.Lazy(region_reader.region_ids)
# One rdc config per bench region; regions.json `bench.config` is the source and a test holds this table to it (hooks import this module and must not read regions.json at import).
REGION_CONFIGS = {"eu": CONFIG, "us": "us-bench", "asia": "asia-bench"}
# Every CLI config name that reaches bench, and the one place a consumer reads it from (ops_health's bench hint, the post-bash bench hint `.claude/hooks/stop/wl_benchblock.py`): the three regional configs and rdc.sh's `./rdc.sh --config bench <cmd>`.
BENCH_CONFIGS = (*REGION_CONFIGS.values(), "bench")
PLACEHOLDER = "PLACEHOLDER-operator-fills"
MIN_WINDOW_LEFT = 5

EMAIL_ENV = "ROOT_EMAIL"
PW_ENV = "BENCH_ROOT_PASSWORD"
TOTP_SEED_ENV = "BENCH_ROOT_TOTP_SEED"
SOURCE_NAMES = (EMAIL_ENV, PW_ENV, TOTP_SEED_ENV)
# The enrollment pair (operator ruling ASKED:2026-11-24T13:43Z: one shared machine secret for every config). The secret is read under the very name the CLI reads (packages/cli/src/commands/config-remote-machine-secret.ts MACHINE_SECRET_ENV); the id is per store, bound from `REDIACC_MACHINE_SECRET_ID_BENCH_<REGION>`. `read_values` leaves them out because root_grants and feedback sign in with it and enroll nothing.
MS_ID_ENV = "REDIACC_MACHINE_SECRET_ID"
MS_ENV = "REDIACC_MACHINE_SECRET"
ENROLL_NAMES = (MS_ID_ENV, MS_ENV)

# The names the CLI reads (packages/cli/src/services/account/subscription-password-auth.ts).
LOGIN_EMAIL_ENV = "REDIACC_LOGIN_EMAIL"
LOGIN_PW_ENV = "REDIACC_LOGIN_PASSWORD"
LOGIN_TOTP_ENV = "REDIACC_LOGIN_TOTP"
LOGIN_ORG_ENV = "REDIACC_LOGIN_ORG"
# The store's recovery code, bound optional by the bench-login profiles for an agent minting a machine secret; no child of this tool needs it.
RECOVERY_CODE_ENV = "BENCH_STORE_RECOVERY_CODE"
# The CLI refusal for a config that is linked and whose device can open it (no distinct error code exists).
# packages/cli/src/i18n/locales/en/cli.json `commands.config.remote.enable.alreadyEnabled`, with {{name}} as the quoted config name.
ENABLE_ALREADY_OPEN = re.compile(
    r'Config "[^"]+" is already linked to remote storage and this device can open it, so there is nothing to enable\.'
)
# The CLI reads configs from `$XDG_CONFIG_HOME/rediacc/<name>.json` (packages/cli/src/commands/config.ts).
CONFIG_DIR_NAME = "rediacc"
# The CLI refusal carries no error code, so its text is matched; the child's language is pinned to the English catalogue the template comes from (packages/cli/src/i18n/config.ts and config-base.ts `getLanguage` read this variable first).
CLI_LANG_ENV = "REDIACC_LANG"
CLI_LANG = "en"
CHILD_SECRET_NAMES = (
    *SOURCE_NAMES,
    *ENROLL_NAMES,
    LOGIN_EMAIL_ENV,
    LOGIN_PW_ENV,
    LOGIN_TOTP_ENV,
    RECOVERY_CODE_ENV,
)
# Inherited selections that would point `./rdc.sh` somewhere other than eu-bench on bench.
SCRUBBED_SELECTORS = (
    "RDC_DEV",
    "REDIACC_CONFIG",
    "REDIACC_TOKEN",
    "REDIACC_ACCOUNT_SERVER",
    "REDIACC_LOGIN_ORG",
)

TOTP_SEED_NEW_ENV = "BENCH_ROOT_TOTP_SEED_NEW"
API_PATH = "/account/api/v1/auth/"
HTTP_TIMEOUT_S = 30
# `<base>/account/reauth/verify?token=<raw>` (AuthService.createReauthToken).
REAUTH_TOKEN = re.compile(r"reauth/verify\?token=([A-Za-z0-9_\-]+)")
TOKEN_SHAPE = re.compile(r"[A-Za-z0-9_\-]+")
MAIL_ATTEMPTS = 6
MAIL_WAIT_S = 3.0
CLOCK_SKEW = timedelta(seconds=60)
MAIL_MODE = "--mail-token"
# The six digits of a sign-in mail, alone on their line (AuthService.sendEmailProofCode).
PROOF_CODE = re.compile(r"(?m)^\D*?(\d{3} ?\d{3})\D*$")
# What a mail is read for: its kind in captured_emails, and the pattern of the value in its text.
# The invitation links are `<base>/account/invite/accept?token=<raw>` (OrgService) and `<base>/account/partner/invite/accept?token=<raw>` (PartnerService).
INVITE_TOKEN = re.compile(r"invite/accept\?token=([A-Za-z0-9_\-]+)")
MAIL_FOR = {
    "reauth": ("reauth", REAUTH_TOKEN),
    "proof": ("magic-link", PROOF_CODE),
    "reset": ("password-reset", deploy_bench.RESET_TOKEN),
    "org-invite": ("org-invitation", INVITE_TOKEN),
    "partner-invite": ("partner-invitation", INVITE_TOKEN),
}
MAIL_QUERY = (
    "SELECT text_body FROM captured_emails WHERE recipient = %s AND kind = %s "
    "AND created_at >= %s ORDER BY created_at DESC LIMIT 1"
)
D1_PROFILE_ROLE = "deploy"


ALL_REGIONS_FLAG = "--all-regions"
FORCE_FLAG = "--force"
NO_FANOUT_ENV = "BENCH_LOGIN_NO_FANOUT"
IP_STATE_PARTS = (".ci", "cache", "bench-login", "ip.json")
REMEDY_ALL = "npm run login:bench -- --all-regions"


def usage() -> str:
    return (
        "usage: login_bench [--region %s] [--server URL] [--config NAME] [--force] | --all-regions"
        % "|".join(REGIONS)
    )


# THE LOGIN IS THE AGENT'S OWN STEP (operator order 2026-10-30). When an eu-bench command fails because the login is tied to another network address, the CLI tells a human to type an authenticator code in a terminal; an agent read that as an operator step and asked for the code. This run is the remedy, so callers that drive eu-bench (`rediacc_ci.ops.live_proof`) run it once and retry.
REMEDY = "npm run login:bench"
REMEDY_ARGV = ("npm", "run", "--silent", "login:bench")


def store_name(name: str, region: str) -> str:
    """The Bitwarden entry holding the value the tool reads as NAME for REGION's bench: `<NAME>_<REGION>` for the three bench entries, ROOT_EMAIL as is (the root address is the same on every environment)."""
    return name if name == EMAIL_ENV else "%s_%s" % (name, region.upper())


def seed_entry(region: str) -> str:
    """The Bitwarden entry holding REGION's root TOTP seed, `BENCH_ROOT_TOTP_SEED_<REGION>` (the store name the `bench-login-<region>` profile maps onto TOTP_SEED_ENV). A re-enrolled seed goes to its own bench's entry, never over another bench's."""
    return "%s_%s" % (TOTP_SEED_ENV, region.upper())


def remedy_for(region: str) -> tuple[str, tuple[str, ...]]:
    """(display text, argv) of the login for `region`: the script with `-- --region <r>`."""
    return f"{REMEDY} -- --region {region}", (*REMEDY_ARGV, "--", "--region", region)


# What the CLI prints for a login bound to another IP (packages/cli/src/i18n/locales/en/cli.json `loginIpMismatch`, `errors.subscription.ipRebind.nonInteractive` and `reloginOnly`), and for no login at all (`errors.subscription.notLoggedIn`). `.claude/hooks/trapguard/dispatch.py` keeps a copy it cannot import.
LOGIN_NEEDED_MARKERS = (
    "tied to another network address",
    "Your IP address changed",
    "this login only works from the old one",
    "Not logged in. Humans should run",
)


def login_needed(text: str) -> bool:
    """True when `text` is the CLI saying the login must be redone or moved, which `npm run login:bench` does for eu-bench."""
    return any(marker in text for marker in LOGIN_NEEDED_MARKERS)


def config_region(argv: Sequence[str]) -> str | None:
    """The bench region whose config `argv` selects (`--config <name>` or `--config=<name>`), or None when it selects none of the three regional configs."""
    args = list(argv)
    by_config = {config: region for region, config in REGION_CONFIGS.items()}
    for i, a in enumerate(args):
        if a == "--config" and i + 1 < len(args) and args[i + 1] in by_config:
            return by_config[args[i + 1]]
        if a.startswith("--config=") and a[len("--config=") :] in by_config:
            return by_config[a[len("--config=") :]]
    return None


def targets_config(argv: Sequence[str]) -> bool:
    """True when `argv` is an rdc run against a regional bench config (`eu-bench`, `us-bench` or `asia-bench`, either `--config` spelling)."""
    return config_region(argv) is not None


# The login's own ceiling: it waits out a TOTP window and may enrol, so it outlasts an ordinary step.
LOGIN_TIMEOUT_S = 600


def config_name(argv: Sequence[str]) -> str:
    """The bench config name `argv` selects, `eu-bench` when none."""
    return ", ".join(a for a in argv if a in BENCH_CONFIGS) or "eu-bench"


def relogin_once(
    argv: Sequence[str],
    run_login: Callable[[list[str]], object],
    note: Callable[[str], None] | None = None,
) -> tuple[bool, str]:
    """Run the bench login for the region `argv` selects, once (agent-allowed, idempotent; operator order 2026-10-30): (True, "") when it exited 0, else (False, "login:bench exited N"). `run_login` runs the remedy argv and returns an object with `.rc`; `note` hears the line announcing the run. The login derives its own TOTP step, so a caller never types or computes a code."""
    text, remedy_argv = remedy_for(config_region(argv) or DEFAULT_REGION)
    if note is not None:
        note(
            f"the {config_name(argv)} login is tied to another address or absent: running `{text}` once"
        )
    rc = getattr(run_login(list(remedy_argv)), "rc", 1)
    return (True, "") if rc == 0 else (False, f"login:bench exited {rc}")


Runner = Callable[[Sequence[str], Mapping[str, str]], int]
Capture = Callable[[Sequence[str], Mapping[str, str]], tuple[int, str]]


class LoginError(RuntimeError):
    """A refusal or a failed step; `rc` is the exit status. The message never carries a secret."""

    def __init__(self, message: str, rc: int = 1):
        super().__init__(message)
        self.rc = rc


def _bws_entry(name: str) -> str:
    """`NAME (<uuid>)` from the vault map, for a refusal that names the entry to fill."""
    try:
        secrets = json.loads(
            paths.from_root(".ci", "config", "bws-secret-map.json").read_text(encoding="utf-8")
        )["secrets"]
        return "%s (%s)" % (name, secrets[name]["id"])
    except (OSError, ValueError, KeyError):
        return name


@dataclasses.dataclass(frozen=True)
class Target:
    """One bench region's login target: its account origin, rdc config, and the D1 database and wrangler config the re-enrolment reads captured mail from (None, None: the deploy_bench defaults of the home bench)."""

    region: str
    server: str
    config: str
    d1_name: str | None
    d1_config: str | None


def target_for(region: str) -> Target:
    """The target of `region`: its host and D1 name from regions.json `bench`, its wrangler config `wrangler.bench-<region>.toml`. LoginError (rc 2) for an unknown region or one with no bench object."""
    if region not in REGIONS:
        raise LoginError(
            "login:bench refuses region %r: the benches are %s" % (region, ", ".join(REGIONS)),
            rc=2,
        )
    try:
        rows = json.loads(paths.from_root("regions.json").read_text(encoding="utf-8"))["regions"]
        bench = next(r["bench"] for r in rows if r["id"] == region)
        host, d1_name = bench["host"], bench["d1"]["name"]
    except (OSError, ValueError, KeyError, TypeError, StopIteration) as exc:
        raise LoginError(
            "login:bench cannot read the %s bench from regions.json (%s)"
            % (region, exc.__class__.__name__),
            rc=2,
        ) from exc
    return Target(
        region,
        "https://" + host,
        REGION_CONFIGS[region],
        d1_name,
        "wrangler.bench-%s.toml" % region,
    )


def parse_target(argv: Sequence[str]) -> Target:
    """The target the arguments select. `--region` picks the bench (default: the one `--config` names, else eu); `--server` and `--config` may only repeat that region's own values. Anything else is a LoginError with rc 2, before any credential is read."""
    server = config = region = None
    rest = list(argv)
    while rest:
        arg = rest.pop(0)
        if arg == FORCE_FLAG:
            continue
        if arg in ("--server", "--config", "--region") and rest:
            value = rest.pop(0)
        elif arg.startswith(("--server=", "--config=", "--region=")):
            arg, value = arg.split("=", 1)
        else:
            raise LoginError("%s (unexpected argument %r)" % (usage(), arg), rc=2)
        if arg == "--server":
            server = value
        elif arg == "--config":
            config = value
        else:
            region = value
    if region is None and config is not None:
        region = config_region(["--config", config])
    target = target_for(region or DEFAULT_REGION)
    if server is not None and server.rstrip("/") != target.server:
        raise LoginError(
            "login:bench refuses server %r: the %s bench logs in to %s only; edge and stable keep human login"
            % (server, target.region, target.server),
            rc=2,
        )
    if config is not None and config != target.config:
        raise LoginError(
            "login:bench refuses config %r: the %s bench writes the %s config only"
            % (config, target.region, target.config),
            rc=2,
        )
    return target


def parse_args(argv: Sequence[str]) -> tuple[str, str]:
    """(server, config) of the selected bench; see `parse_target`."""
    target = parse_target(argv)
    return target.server, target.config


def _entry_of(name: str, region: str) -> str:
    """The Bitwarden entry the `bench-login-<region>` profile binds onto NAME: the per-store id entry for the machine-secret id, the shared entry for the secret, `store_name` for the rest."""
    if name == MS_ID_ENV:
        return "%s_BENCH_%s" % (MS_ID_ENV, region.upper())
    if name == MS_ENV:
        return MS_ENV
    return store_name(name, region)


def _read(env: Mapping[str, str], names: Sequence[str], region: str) -> dict[str, str]:
    values: dict[str, str] = {}
    for name in names:
        value = env.get(name) or ""
        if not value.strip():
            raise LoginError(
                "%s is not set: run under `bws_env exec --profile %s` (npm run login:bench does)"
                % (
                    _bws_entry(_entry_of(name, region)),
                    bench_preflight.profile_for(PROFILE_ROLE, region),
                ),
                rc=2,
            )
        if value.strip() == PLACEHOLDER:
            raise LoginError(
                "%s still holds the placeholder %r: the operator fills that Bitwarden entry first"
                % (_bws_entry(_entry_of(name, region)), PLACEHOLDER),
                rc=2,
            )
        values[name] = value.strip()
    return values


def read_enroll_values(env: Mapping[str, str], region: str = DEFAULT_REGION) -> dict[str, str]:
    """The machine-secret id and the shared machine secret `vault enable` takes; a missing one or the placeholder is a LoginError (rc 2) naming the Bitwarden entry."""
    return _read(env, ENROLL_NAMES, region)


def read_values(env: Mapping[str, str], region: str = DEFAULT_REGION) -> dict[str, str]:
    """The three sign-in values of REGION's bench (email, password, TOTP seed); a missing one or the placeholder is a LoginError (rc 2) naming the Bitwarden entry."""
    values = _read(env, SOURCE_NAMES, region)
    try:
        totp.decode_seed(values[TOTP_SEED_ENV])
    except totp.TotpError as exc:
        raise LoginError("%s: %s" % (_bws_entry(seed_entry(region)), exc), rc=2) from None
    return values


def base_env(env: Mapping[str, str]) -> dict[str, str]:
    """The inherited environment with every bench secret and every config or server selector removed."""
    child = {k: v for k, v in env.items() if k not in CHILD_SECRET_NAMES}
    for name in SCRUBBED_SELECTORS:
        child.pop(name, None)
    return child


def fresh_code(
    seed: str, now: Callable[[], float] = time.time, sleep: Callable[[float], None] = time.sleep
) -> str:
    """The current TOTP code, taken from the next window when the current one is about to close."""
    left = totp.STEP - (now() % totp.STEP)
    if left < MIN_WINDOW_LEFT:
        sleep(left + 0.5)
    return totp.code(seed, at=now())


class Poster(Protocol):
    def post(self, route: str, body: dict | None = None) -> tuple[int, dict]: ...

    def get(self, route: str) -> tuple[int, dict]: ...


class AccountApi:
    """The bench account's `/auth` routes under one cookie store: the probe login opens the session the enrolment then uses. `post` returns (HTTP status, decoded object); the passwords, tokens and seeds it carries are never printed."""

    def __init__(self, server: str):
        parts = urlsplit(server)
        self.host = parts.netloc
        self.base = API_PATH
        self.cookies: dict[str, str] = {}
        # The org a sign-in binds its session to (`X-Org-Id`, auth.ts signInBinding). Without it the session binds to the user's last-session org, and a route naming another org answers 403 ORG_SESSION_MISMATCH.
        self.org_id: str | None = None
        # The seconds a refusal asked to wait (`Retry-After` of the last answer), None when it named none.
        self.retry_after: int | None = None

    def post(self, route: str, body: dict | None = None) -> tuple[int, dict]:
        return self._call("POST", route, json.dumps(body or {}))

    def get(self, route: str) -> tuple[int, dict]:
        return self._call("GET", route, None)

    def _call(self, method: str, route: str, payload: str | None) -> tuple[int, dict]:
        """`route` is under `/auth/`, or an absolute API path when it starts with `/` (the portal Terms routes)."""
        headers = {"Content-Type": "application/json"}
        if self.org_id:
            headers["X-Org-Id"] = self.org_id
        if self.cookies:
            headers["Cookie"] = "; ".join("%s=%s" % kv for kv in self.cookies.items())
        path = route if route.startswith("/") else self.base + route
        conn = http.client.HTTPSConnection(self.host, timeout=HTTP_TIMEOUT_S)
        try:
            conn.request(method, path, payload, headers)
            resp = conn.getresponse()
            status, raw = resp.status, resp.read()
            blocked = bench_access.is_edge_block(status, dict(resp.headers.items()), raw)
            named = {k.lower(): v for k, v in resp.headers.items()}
            wait = str(named.get("retry-after", ""))
            self.retry_after = int(wait) if wait.isdecimal() else None
            for header in resp.headers.get_all("Set-Cookie") or []:
                name, _, rest = header.partition("=")
                self.cookies[name.strip()] = rest.partition(";")[0]
        except OSError as exc:
            raise LoginError(
                "%s %s reached no answer (%s)" % (method, path, type(exc).__name__)
            ) from None
        finally:
            conn.close()
        if blocked:
            raise LoginError(
                "%s %s answered HTTP %d: %s"
                % (method, path, status, bench_access.ALLOWLIST_MESSAGE)
            )
        try:
            decoded = json.loads(raw)
        except ValueError:
            decoded = {}
        return status, decoded if isinstance(decoded, dict) else {}


def _refusal(what: str, status: int, api_reading: str) -> str:
    """The message of a non-200 answer that was not recognised as Cloudflare's block (AccountApi raises that one): a 403 is read as the account API's own refusal, and says only that no block marker was seen, since a block page with other text would read the same."""
    if status == 403:
        return (
            "%s answered HTTP 403 with no Cloudflare block marker (no cf-mitigated header, no known block-page text), so it is read as the account API's own refusal, not the bench allowlist: %s"
            % (
                what,
                api_reading,
            )
        )
    return "%s answered HTTP %d: %s" % (what, status, api_reading)


def _sql_literal(value: str) -> str:
    return "'" + value.replace("'", "''") + "'"


def _d1_rows(sql: str, target: Target | None = None) -> list[dict]:
    """`wrangler d1 execute` against the bench D1 with the Bearer token in `CLOUDFLARE_API_TOKEN` (the Global API Key pair only when no token is set); stdout is never printed (it holds live links)."""
    key, mail = os.environ.get("CF_GLOBAL_API_KEY"), os.environ.get("CF_EMAIL")
    env = dict(os.environ)
    if not env.get("CLOUDFLARE_API_TOKEN") and env.get("CF_JOB_TOKEN"):
        # The deploy-bench profile binds its cf-job token as CF_JOB_TOKEN (PLAN-cf-token-hardening B5); wrangler reads CLOUDFLARE_API_TOKEN.
        env["CLOUDFLARE_API_TOKEN"] = env["CF_JOB_TOKEN"]
    if env.get("CLOUDFLARE_API_TOKEN"):
        # The Bearer token (the resolved Auth) authenticates; the global-key names must not shadow it.
        for name in ("CLOUDFLARE_API_KEY", "CLOUDFLARE_EMAIL", "CF_API_KEY"):
            env.pop(name, None)
    elif key and mail:
        env.pop("CF_API_KEY", None)
        env["CLOUDFLARE_API_KEY"], env["CLOUDFLARE_EMAIL"] = key, mail
    else:
        raise LoginError(
            "CLOUDFLARE_API_TOKEN or CF_JOB_TOKEN, or CF_GLOBAL_API_KEY and CF_EMAIL, are required to read the captured email"
        )
    env["CLOUDFLARE_ACCOUNT_ID"] = deploy_bench.ACCOUNT_ID
    argv = [
        *wrangler.ARGV,
        "d1",
        "execute",
        (target.d1_name if target and target.d1_name else deploy_bench.DB_NAME),
        "--remote",
        "--config",
        (target.d1_config if target and target.d1_config else deploy_bench.CONFIG),
        "--json",
        "--command",
        sql,
    ]
    proc = subprocess.run(
        argv,
        cwd=str(paths.repo_root() / "workers" / "account"),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        raise LoginError("wrangler d1 execute failed (exit %d)" % proc.returncode)
    try:
        rows = json.loads(proc.stdout)[0]["results"]
    except (ValueError, LookupError, TypeError):
        raise LoginError("wrangler d1 execute printed no result rows") from None
    return [r for r in rows if isinstance(r, dict)]


def mail_token_main(
    email: str, since: str, region: str = DEFAULT_REGION, want: str = "reauth"
) -> int:
    """`--mail-token`, run under its bench's deploy profile (`deploy-bench-<region>`): print the newest reauth token mailed to `email` since `since` (and nothing else), or exit 1. The stdout is read by the parent process only."""
    kind, pattern = MAIL_FOR[want]
    sql = MAIL_QUERY % (_sql_literal(email), _sql_literal(kind), _sql_literal(since))
    for attempt in range(MAIL_ATTEMPTS):
        if attempt:
            time.sleep(MAIL_WAIT_S)
        for row in _d1_rows(sql, target_for(region)):
            found = pattern.search(str(row.get("text_body") or ""))
            if found:
                print(found.group(1).replace(" ", ""))
                return 0
    return 1


def _with_ci_path(env: Mapping[str, str]) -> dict[str, str]:
    child = dict(env)
    ci = str(paths.repo_root() / ".ci")
    child["PYTHONPATH"] = ci + (os.pathsep + child["PYTHONPATH"] if child.get("PYTHONPATH") else "")
    return child


def _mail_token(
    email: str,
    since: str,
    env: Mapping[str, str],
    capture: Capture,
    region: str = DEFAULT_REGION,
    want: str = "reauth",
) -> str:
    """The reauth token, or with `want="proof"` the six-digit sign-in code, from the bench's captured mail, through a child under that bench's deploy profile."""
    child = _with_ci_path(env)
    child[EMAIL_ENV] = email
    rc, out = capture(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            bench_preflight.profile_for(D1_PROFILE_ROLE, region),
            "--",
            sys.executable,
            "-m",
            "rediacc_ci.ops.login_bench",
            MAIL_MODE,
            since,
            region,
            *([] if want == "reauth" else [want]),
        ],
        child,
    )
    token = out.strip()
    if rc != 0 or not TOKEN_SHAPE.fullmatch(token):
        raise LoginError(
            "no %s mail for the bench account reached captured_emails (exit %d)" % (want, rc)
        )
    return token


def distinct_code(
    seed: str,
    avoid: str | None,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
) -> str:
    """The current code, taken from a later window when it equals `avoid` (the account refuses a spent code)."""
    started = now()
    code = fresh_code(seed, now, sleep)
    if avoid is None or code != avoid:
        return code
    left = totp.STEP - (started % totp.STEP)
    sleep(left + 0.5)
    return totp.code(seed, at=started + left + 0.5)


def prove_mailbox(
    api: Poster,
    email: str,
    since: str,
    env: Mapping[str, str],
    capture: Capture,
    region: str = DEFAULT_REGION,
) -> tuple[int, dict]:
    """Finish a sign-in whose right password met an unproven mailbox (`emailProofRequired`): the server has mailed a code, it is read from the bench's captured mail and typed in the same session, `POST /auth/magic-link/code`. The answer is that of a sign-in: a TOTP challenge or a session. The mailbox stays proven, so this runs once for an account."""
    log.step("The mailbox of the bench account is not proven yet: entering the mailed code")
    code = _mail_token(email, since, env, capture, region, want="proof")
    status, answer = api.post("magic-link/code", {"email": email, "code": code})
    if status != 200:
        raise LoginError("POST /auth/magic-link/code answered HTTP %d" % status)
    return status, answer


def elevate(
    api: Poster,
    email: str,
    env: Mapping[str, str],
    capture: Capture,
    now: Callable[[], float] = time.time,
    region: str = DEFAULT_REGION,
) -> None:
    """Elevate the session in `api` through the reauth mail, the one headless step-up: `POST /auth/reauth`, the token read from the bench's captured mail, `POST /auth/reauth/verify`."""
    since = (datetime.fromtimestamp(now(), UTC) - CLOCK_SKEW).strftime("%Y-%m-%dT%H:%M:%S")
    status, _ = api.post("reauth")
    if status != 200:
        raise LoginError("POST /auth/reauth answered HTTP %d" % status)
    token = _mail_token(email, since, env, capture, region)
    status, _ = api.post("reauth/verify", {"token": token})
    if status != 200:
        raise LoginError("POST /auth/reauth/verify answered HTTP %d" % status)


def reenrol(
    api: Poster,
    email: str,
    env: Mapping[str, str],
    capture: Capture,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
    region: str = DEFAULT_REGION,
) -> tuple[str, str, str]:
    """Turn TOTP on for the bench account and store the new seed. Returns (seed, the code `enable` spent, what is left to do about the stores, or ""). The session in `api` is the one the probe login opened."""
    elevate(api, email, env, capture, now, region)
    status, answer = api.post("2fa/setup")
    secret = answer.get("secret")
    if status != 200 or not isinstance(secret, str) or not secret:
        raise LoginError("POST /auth/2fa/setup answered HTTP %d with no secret" % status)
    try:
        totp.decode_seed(secret)
    except totp.TotpError as exc:
        raise LoginError("POST /auth/2fa/setup answered an unusable secret: %s" % exc) from None
    # Stored first: a failed write leaves TOTP off, so the next run enrols again.
    write_env = _with_ci_path(env)
    write_env[TOTP_SEED_NEW_ENV] = secret
    entry = seed_entry(region)
    log.step("Storing the new TOTP seed as %s (bws_env store-from-env)" % entry)
    rc, out = capture(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "store-from-env",
            "%s > %s" % (entry, TOTP_SEED_NEW_ENV),
        ],
        write_env,
    )
    note = bws_env.stored_note(rc)
    if note is None:
        raise LoginError(
            "writing %s failed: %s. TOTP stays off on the account, so the next run enrols again"
            % (_bws_entry(entry), bws_env.unstored_note(rc))
        )
    if out:
        print(out, end="" if out.endswith("\n") else "\n")
    if rc == bws_env.MISMATCH_RC:
        # Enabled now, the account would ask for codes of a seed Bitwarden does not hold.
        raise LoginError(
            "%s: %s. TOTP stays off on the account; once Bitwarden holds that value, run this again, which enrols again"
            % (entry, note)
        )
    if note:
        # Bitwarden holds the seed, so the enrolment goes on.
        log.error("%s: %s" % (entry, note))
    code = fresh_code(secret, now, sleep)
    status, _ = api.post("2fa/enable", {"code": code})
    if status != 200:
        raise LoginError(
            "POST /auth/2fa/enable answered HTTP %d; the new seed is already stored, so a rerun "
            "enrols again" % status
        )
    return secret, code, note


def _subprocess_runner(argv: Sequence[str], env: Mapping[str, str]) -> int:
    return subprocess.run(
        list(argv), env=dict(env), cwd=str(paths.repo_root()), check=False
    ).returncode


def _subprocess_capture(argv: Sequence[str], env: Mapping[str, str]) -> tuple[int, str]:
    proc = subprocess.run(
        list(argv),
        env=dict(env),
        cwd=str(paths.repo_root()),
        stdout=subprocess.PIPE,
        text=True,
        check=False,
    )
    return proc.returncode, proc.stdout or ""


def enable_settled(rc: int, out: str) -> bool:
    """True when `vault enable` left this device able to open the store: exit 0 (enrolled, or enrolled again after the device lost its key), or exit 2 with the CLI's refusal that the config is linked and this device can already open it. The refusal is a plain ValidationError with no distinct error code (packages/cli/src/commands/config-remote.ts, `commands.config.remote.enable.alreadyEnabled`), so its text is the only handle."""
    return rc == 0 or (rc == 2 and any(ENABLE_ALREADY_OPEN.search(m) for m in _error_messages(out)))


def _is_json(out: str) -> bool:
    try:
        json.loads(out)
    except ValueError:
        return False
    return True


def _error_messages(out: str) -> list[str]:
    """errors[].message of a JSON envelope on stdout; nothing when stdout is not one, so plain text never counts as the refusal."""
    try:
        envelope = json.loads(out)
    except ValueError:
        return []
    errors = envelope.get("errors") if isinstance(envelope, dict) else None
    if not isinstance(errors, list):
        return []
    return [
        e["message"] for e in errors if isinstance(e, dict) and isinstance(e.get("message"), str)
    ]


def _config_path(config: str, env: Mapping[str, str]) -> str | None:
    """`$XDG_CONFIG_HOME/rediacc/<config>.json` (`$HOME/.config` when unset); None when neither variable is set, since a relative base would read a stray file in the working directory."""
    base = env.get("XDG_CONFIG_HOME") or (
        os.path.join(env["HOME"], ".config") if env.get("HOME") else ""
    )
    return os.path.join(base, CONFIG_DIR_NAME, config + ".json") if base else None


def config_file_exists(config: str, env: Mapping[str, str]) -> bool:
    """True when the rdc config `config` has its file (see `_config_path`)."""
    path = _config_path(config, env)
    return path is not None and os.path.isfile(path)


def linked_api_url(config: str, env: Mapping[str, str]) -> str | None:
    """The `remote.apiUrl` the rdc config `config` is linked to, read from its file beside `config_file_exists`'s; None when the file is absent, unlinked, or carries no apiUrl. An unreadable or malformed file raises LoginError naming the path, never reads as unlinked."""
    path = _config_path(config, env)
    if path is None or not os.path.isfile(path):
        return None
    try:
        with open(path, encoding="utf-8") as handle:
            data = json.load(handle)
    except (OSError, ValueError) as exc:
        raise LoginError("cannot read the remote link of %s: %s" % (path, exc), rc=1) from exc
    remote = data.get("remote") if isinstance(data, dict) else None
    url = remote.get("apiUrl") if isinstance(remote, dict) else None
    return url if isinstance(url, str) and url else None


def _rdc(config: str, *args: str) -> list[str]:
    return [str(paths.repo_root() / "rdc.sh"), "--config", config, *args]


def _step(run: Runner, label: str, argv: Sequence[str], env: Mapping[str, str]) -> None:
    log.step(label)
    rc = run(argv, env)
    if rc != 0:
        raise LoginError("%s failed (exit %d)" % (label, rc), rc=1)


TERMS_STATUS = "/account/api/v1/portal/terms"
TERMS_ACCEPT = "/account/api/v1/portal/terms/accept"


def _is_fault(status: int) -> bool:
    """A 429 or 5xx from /2fa/verify is a rate-limit or server fault, not the account refusing the code."""
    return status == 429 or status >= 500


def _fault_message(status: int) -> str:
    return (
        "POST /auth/2fa/verify answered HTTP %d: a rate-limit or server fault, not a refusal of the code, so the seed is not blamed; rerun later"
        % status
    )


def accept_terms(account: Poster) -> None:
    """Accept the current Terms of Service for the bench account when its acceptance does not satisfy them, in the session the probe opened.

    Operator ruling ASKED:2026-11-11T17:38Z, "Agents use the flag on bench": agents accept the Terms on bench only, and this module refuses every other server before it reads a credential. A registered account accepts only through the portal route (`RDC_ACCEPT_TERMS=1` does not reach `repo create`), and the mirror and a fresh version both leave the bench account unaccepted, after which every eu-bench `repo create` is refused. The acceptance names the version and digest the server itself reports as current, so it never accepts a text the server does not publish.
    """
    status, answer = account.get(TERMS_STATUS)
    if status != 200:
        raise LoginError(
            "GET %s answered HTTP %d: the Terms status is unreadable" % (TERMS_STATUS, status)
        )
    satisfied = answer.get("satisfied")
    if not isinstance(satisfied, bool):
        raise LoginError(
            "GET %s answered no boolean `satisfied`: the Terms status is unreadable" % TERMS_STATUS
        )
    if satisfied:
        log.step("The bench account's Terms acceptance satisfies the current version")
        return
    current = answer.get("current") or {}
    version, digest = current.get("version"), current.get("sha256")
    if not isinstance(version, str) or not isinstance(digest, str):
        raise LoginError("GET %s named no current version and digest" % TERMS_STATUS)
    log.step(
        "Accepting the Terms of Service %s for the bench account (operator ruling 2026-11-11)"
        % version
    )
    status, _ = account.post(
        TERMS_ACCEPT,
        terms_notice.accept_body(answer),
    )
    # The route answers 201 Created for a recorded acceptance (measured on bench 2026-11-12).
    if status not in (200, 201):
        raise LoginError(
            "POST %s answered HTTP %d: the acceptance was refused" % (TERMS_ACCEPT, status)
        )
    # The status is read again, so an answer that recorded nothing never passes as an acceptance.
    status, answer = account.get(TERMS_STATUS)
    if status != 200:
        raise LoginError(
            "POST %s answered but the re-read GET %s answered HTTP %d"
            % (TERMS_ACCEPT, TERMS_STATUS, status)
        )
    reread = (answer.get("current") or {}).get("version")
    if answer.get("satisfied") is not True or reread != version:
        raise LoginError(
            "POST %s answered but GET %s does not report version %s satisfied (it reports %r)"
            % (TERMS_ACCEPT, TERMS_STATUS, version, reread)
        )


def lock_dir() -> str:
    """The user cache directory holding the per-region login locks."""
    base = os.environ.get("XDG_CACHE_HOME") or os.path.join(os.path.expanduser("~"), ".cache")
    return os.path.join(base, "rediacc")


def window_of(at: float) -> int:
    return int(at // totp.STEP)


ROOT_LOGIN_LOCK = "bench-root-login.lock"
LOCK_WAIT_S = 300.0
LOCK_POLL_S = 0.2


def seed_key(seed: str) -> str:
    """A short key naming one TOTP seed in the lock file (never the seed itself)."""
    return hashlib.sha256(seed.encode("utf-8")).hexdigest()[:8]


class LoginLock:
    """The held bench-root login lock: its file also records, per TOTP seed, the window of the last code this host submitted, so two runs never send the same 30 s code (the account refuses a replay)."""

    def __init__(self, fd: int):
        self.fd = fd
        self.waited = False
        self.windows = self._read()

    def _read(self) -> dict[str, int]:
        os.lseek(self.fd, 0, os.SEEK_SET)
        try:
            raw = json.loads(os.read(self.fd, 65536).decode("utf-8") or "{}")["windows"]
        except (ValueError, KeyError, TypeError):
            return {}
        if not isinstance(raw, dict):
            return {}
        return {k: v for k, v in raw.items() if isinstance(k, str) and isinstance(v, int)}

    def last_window(self, seed: str) -> int | None:
        return self.windows.get(seed_key(seed))

    def record(self, seed: str, window: int) -> None:
        key = seed_key(seed)
        if key in self.windows and window <= self.windows[key]:
            return
        self.windows[key] = window
        os.lseek(self.fd, 0, os.SEEK_SET)
        os.ftruncate(self.fd, 0)
        os.write(self.fd, json.dumps({"windows": self.windows}).encode("utf-8"))


# Shared by every copy of this module (see login_lock_state): a per-copy holder blocked the reentrant lock on itself.
_HOLDER: dict[str, tuple[int, LoginLock]] = login_lock_state.HOLDER


@contextlib.contextmanager
def root_login_lock() -> Iterator[LoginLock]:
    """Hold the exclusive lock of the shared bench root login for the whole run (`login_bench` and the Python tools' `bench_store.sign_in` alike); a second run waits here instead of colliding on the shared root login. Reentrant within one thread, since a login ends by seeding the AI provider, which signs in again."""
    mine = _HOLDER.get(ROOT_LOGIN_LOCK)
    if mine is not None and mine[0] == threading.get_ident():
        yield mine[1]
        return
    directory = lock_dir()
    os.makedirs(directory, exist_ok=True)
    fd = os.open(os.path.join(directory, ROOT_LOGIN_LOCK), os.O_RDWR | os.O_CREAT, 0o600)
    try:
        waited = False
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            waited = True
            log.info("another bench login is running on this host: waiting for it")
            deadline = time.monotonic() + LOCK_WAIT_S
            while True:
                time.sleep(LOCK_POLL_S)
                try:
                    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except OSError:
                    if time.monotonic() >= deadline:
                        raise LoginError(
                            "the bench root login lock %s is still held by another run after %d s; "
                            "stop that run (the holder has the file open) and rerun"
                            % (os.path.join(directory, ROOT_LOGIN_LOCK), LOCK_WAIT_S)
                        ) from None
        held = LoginLock(fd)
        held.waited = waited
        _HOLDER[ROOT_LOGIN_LOCK] = (threading.get_ident(), held)
        try:
            yield held
        finally:
            _HOLDER.pop(ROOT_LOGIN_LOCK, None)
    finally:
        os.close(fd)  # closing the descriptor releases the flock


def unspent_code(
    seed: str, held: LoginLock, now: Callable[[], float], sleep: Callable[[float], None]
) -> tuple[str, int]:
    """(code, window): the current code, from the next window when the current one is nearly closed or this host already submitted a code in it."""
    at = now()
    left = totp.STEP - (at % totp.STEP)
    if left < MIN_WINDOW_LEFT or held.last_window(seed) == window_of(at):
        sleep(left + 0.5)
        at += left + 0.5
    return totp.code(seed, at=at), window_of(at)


def store_org(region: str) -> str | None:
    """The org that owns REGION's config store, from `.ci/config/bench-store-orgs.json` (read only). A region with no entry pins nothing (None, by design); a missing or malformed file, or an entry without a usable `org_id`, is a LoginError, since a silent None would pin nothing and let the login land in another org."""
    path = paths.from_root(".ci", "config", "bench-store-orgs.json")
    try:
        stores = json.loads(path.read_text(encoding="utf-8"))["stores"]
    except (OSError, ValueError, KeyError, TypeError) as exc:
        raise LoginError(
            "%s is unreadable or malformed (%s): the org that owns the config store cannot be pinned"
            % (path, type(exc).__name__)
        ) from None
    if not isinstance(stores, dict):
        raise LoginError("%s: `stores` is not an object" % path)
    if region not in stores:
        return None
    row = stores[region]
    org = row.get("org_id") if isinstance(row, dict) else None
    if not isinstance(org, str) or not org:
        raise LoginError("%s: the entry for region %r has no org_id" % (path, region))
    return org


def token_file_org(config: str, env: Mapping[str, str]) -> str | None:
    """The `orgId` recorded in `api-token-<config>.json` beside the config file; None when unreadable or absent."""
    path = _config_path("api-token-" + config, env)
    try:
        with open(path or "", encoding="utf-8") as handle:
            org = json.load(handle).get("orgId")
    except (OSError, ValueError, AttributeError):
        return None
    return org if isinstance(org, str) else None


def token_reusable(
    config: str,
    env: Mapping[str, str],
    capture: Capture,
    config_exists: Callable[[str, Mapping[str, str]], bool],
    pin: str | None = None,
) -> bool:
    """True when CONFIG exists, `rdc auth status` answers 0 and, when the store's org is PINned, the token is bound to it: the stored login is still usable."""
    if not config_exists(config, env):
        return False
    rc, _ = capture(_rdc(config, "auth", "status"), base_env(env))
    return rc == 0 and (pin is None or token_file_org(config, env) == pin)


def login(
    argv: Sequence[str],
    env: Mapping[str, str],
    run: Runner = _subprocess_runner,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
    capture: Capture = _subprocess_capture,
    api: Poster | None = None,
    config_exists: Callable[[str, Mapping[str, str]], bool] = config_file_exists,
    linked_url: Callable[[str, Mapping[str, str]], str | None] = linked_api_url,
) -> None:
    """Steps 2-6 of the module docstring, with the profile already bound, under the region's exclusive lock; when the config's token already answers `auth status` (unless `--force`), steps 2 to 4b are skipped and steps 5 and 6 still run. Raises LoginError."""
    target = parse_target(argv)
    with root_login_lock() as held:
        if FORCE_FLAG not in argv and token_reusable(
            target.config, env, capture, config_exists, store_org(target.region)
        ):
            log.info(
                "%s already answers `auth status`: its token is reused, so steps 2 to 4 are skipped and the store is enabled for this device (--force logs in anyway)"
                % target.config
            )
            # `auth status` answers 0 on a device whose keyring a restart emptied, so the reuse still runs step 5: it gives this device the store's key back.
            enroll = read_enroll_values(env, target.region)
            unlinked = _unlink_foreign(target, env, run, config_exists, linked_url)
            with _names_the_rerun(target, unlinked):
                _enable_store(
                    target,
                    env,
                    run,
                    capture,
                    config_exists,
                    linked_url,
                    base_env(env),
                    enroll,
                    unlinked is not None,
                )
            return
        _login_locked(target, env, run, now, sleep, capture, api, config_exists, linked_url, held)


def _login_locked(
    target: Target,
    env: Mapping[str, str],
    run: Runner,
    now: Callable[[], float],
    sleep: Callable[[float], None],
    capture: Capture,
    api: Poster | None,
    config_exists: Callable[[str, Mapping[str, str]], bool],
    linked_url: Callable[[str, Mapping[str, str]], str | None],
    held: LoginLock,
) -> None:
    server, config = target.server, target.config
    values = read_values(env, target.region)
    enroll = read_enroll_values(env, target.region)
    clean = base_env(env)

    ci = str(paths.repo_root() / ".ci")
    access_env = dict(clean)
    access_env["PYTHONPATH"] = ci + (
        os.pathsep + access_env["PYTHONPATH"] if access_env.get("PYTHONPATH") else ""
    )
    _step(
        run,
        "Refreshing the bench IP allowlist (bench_access add-current)",
        [sys.executable, "-m", "rediacc_ci.ops.bench_access", "add-current"],
        access_env,
    )

    log.step("Probing the bench account's two-factor state (POST /auth/login)")
    account = api if api is not None else AccountApi(server)
    since = (datetime.fromtimestamp(now(), UTC) - CLOCK_SKEW).strftime("%Y-%m-%dT%H:%M:%S")
    status, answer = account.post("login", {"email": values[EMAIL_ENV], "password": values[PW_ENV]})
    if status == 403 and answer.get("emailProofRequired") is True:
        status, answer = prove_mailbox(
            account, values[EMAIL_ENV], since, clean, capture, target.region
        )
    if status != 200:
        raise LoginError(_refusal("POST /auth/login", status, "the bench password was refused"))
    seed, note = values[TOTP_SEED_ENV], ""
    challenge = answer.get("challengeToken")
    if answer.get("requiresTwoFactor") and not isinstance(challenge, str):
        # TOTP is on but the answer carries no challenge: re-enrolling would replace the account's secret.
        raise LoginError(
            "POST /auth/login reported two-factor but named no challengeToken; not re-enrolling an account that has TOTP on"
        )
    if answer.get("requiresTwoFactor"):
        spent, used = unspent_code(seed, held, now, sleep)
        status, _ = account.post("2fa/verify", {"challengeToken": challenge, "code": spent})
        if status == 200:
            held.record(seed, used)
        else:
            # The account refuses a code it already spent (replay protection), so a run inside the window of an earlier run is refused with a good seed. The challenge survives a refused verify (it only counts an attempt), so wait for the next window and retry once.
            refused = status
            if _is_fault(refused):
                raise LoginError(_fault_message(refused))
            asked = now()
            left = totp.STEP - (asked % totp.STEP)
            log.step(
                "The code was refused (HTTP %d); retrying once with the next window's code"
                % refused
            )
            sleep(left + 0.5)
            spent = totp.code(seed, at=asked + left + 0.5)
            status, _ = account.post("2fa/verify", {"challengeToken": challenge, "code": spent})
            if status == 200:
                held.record(seed, window_of(asked + left + 0.5))
        if status != 200:
            if _is_fault(status):
                raise LoginError(_fault_message(status))
            raise LoginError(
                "TOTP is on for the bench account but the code from %s was refused in two "
                "consecutive 30 s windows (HTTP %d, then HTTP %d): the seed is stale, most likely "
                "because the mirror cleared TOTP and it was enrolled again elsewhere. Clear "
                "totp_secret, totp_backup_hashes and totp_enabled on the bench user (or disable 2FA "
                "with a backup code) and rerun to enrol a fresh seed; not retrying."
                % (_bws_entry(seed_entry(target.region)), refused, status)
            )
    else:
        log.step("TOTP is off on the bench account: enrolling a new seed")
        seed, spent, note = reenrol(
            account, values[EMAIL_ENV], clean, capture, now, sleep, target.region
        )
        # The account has accepted this code: record its window before any later step can fail.
        held.record(seed, window_of(now()))

    accept_terms(account)

    if not config_exists(config, env):
        # A regional bench's rdc config does not exist until something creates it.
        _step(
            run,
            "Creating the rdc config %s (config init)" % config,
            [
                str(paths.repo_root() / "rdc.sh"),
                "--config",
                config,
                "config",
                "init",
                config,
                "--server",
                server,
            ],
            dict(clean),
        )

    unlinked = _unlink_foreign(target, env, run, config_exists, linked_url)
    with _names_the_rerun(target, unlinked):
        login_env = dict(clean)
        login_env[LOGIN_EMAIL_ENV] = values[EMAIL_ENV]
        login_env[LOGIN_PW_ENV] = values[PW_ENV]
        login_env[LOGIN_TOTP_ENV] = distinct_code(seed, spent, now, sleep)
        # Recorded before the CLI step: the CLI may spend the code and then fail, and a rerun must not resubmit it.
        held.record(seed, window_of(now()))
        pin = store_org(target.region)
        if pin:
            login_env[LOGIN_ORG_ENV] = pin
        _step(
            run,
            "Logging %s in to %s (auth login)" % (config, server),
            _rdc(config, "auth", "login", "--server", server),
            login_env,
        )
        if pin:
            bound = token_file_org(config, env)
            if bound != pin:
                raise LoginError(
                    "%s logged in to org %s, not the org %s that owns its config store: stopping before vault enable"
                    % (config, bound or "(none recorded)", pin),
                    rc=1,
                )

        _enable_store(
            target,
            env,
            run,
            capture,
            config_exists,
            linked_url,
            clean,
            enroll,
            unlinked is not None,
        )
    if note:
        raise LoginError("logged in, but %s: %s" % (seed_entry(target.region), note), rc=1)


def _unlink_foreign(
    target: Target,
    env: Mapping[str, str],
    run: Runner,
    config_exists: Callable[[str, Mapping[str, str]], bool],
    linked_url: Callable[[str, Mapping[str, str]], str | None],
) -> str | None:
    """Step 4a: unlink a config that is linked to another origin (for instance the retired `https://bench.rediacc.cloud`), and return that origin; None when nothing was unlinked. `disable --local` touches no server data. It runs before the login, because the CLI lets an agent log in to another server only where the config has no store link. A bench address that is retired goes into `bench.retiredHosts` of regions.json, or the CLI refuses an agent this step."""
    if not config_exists(target.config, env):
        return None
    linked = linked_url(target.config, env)
    if linked is None or linked.rstrip("/") == target.server.rstrip("/"):
        return None
    _step(
        run,
        "%s is linked to %s, not %s: unlinking it locally (vault disable --local)"
        % (target.config, linked, target.server),
        _rdc(target.config, "vault", "disable", "--local", "-y"),
        base_env(env),
    )
    return linked


@contextlib.contextmanager
def _names_the_rerun(target: Target, unlinked: str | None):
    """A failure after the unlink leaves a config without a store link: say so, and that a second run finishes the work (it finds the config unlinked, logs in and enables with `--force`)."""
    try:
        yield
    except LoginError as error:
        if unlinked is None:
            raise
        raise LoginError(
            "%s. %s was unlinked from %s in this run, so it can be a local config now; run `npm run login:bench -- --region %s` again, which logs in and links it to %s"
            % (error, target.config, unlinked, target.region, target.server),
            rc=error.rc,
        ) from error


def _enable_store(
    target: Target,
    env: Mapping[str, str],
    run: Runner,
    capture: Capture,
    config_exists: Callable[[str, Mapping[str, str]], bool],
    linked_url: Callable[[str, Mapping[str, str]], str | None],
    clean: Mapping[str, str],
    enroll: Mapping[str, str],
    unlinked: bool,
) -> None:
    """Steps 5 and 6 and the AI provider seed of the module docstring: the remote config store is enabled for this device, then its status is printed. Runs after a login and after a reused token alike. Raises LoginError."""
    server, config = target.server, target.config
    enable_env = dict(clean)
    enable_env[CLI_LANG_ENV] = CLI_LANG
    enable_env[MS_ENV] = enroll[MS_ENV]
    # `--force` only skips the confirmation before the local file is replaced by the store's copy (packages/cli/src/commands/config-remote-enable.ts, finalizeEnable): the server copy stays authoritative and is never overwritten, and the CLI keeps the replaced file as `<config>.json.bak`. A config already linked to the target does not get it. One that is not linked (`_unlink_foreign` ran, or an earlier run stopped after it) gets it, so a rerun does not hit the confirmation.
    force = unlinked or (config_exists(config, env) and linked_url(config, env) is None)
    enable_argv = _rdc(
        config,
        "-o",
        "json",
        "vault",
        "enable",
        "--machine-secret",
        enroll[MS_ID_ENV],
        *(["--force"] if force else []),
        "--api-url",
        server,
    )

    log.step("Enabling the remote config store (vault enable --machine-secret)")
    enable_rc, enable_out = capture(enable_argv, enable_env)
    if enable_rc == 2 and enable_settled(enable_rc, enable_out):
        log.info("%s is already linked and this device can open it: nothing to enable" % config)
    elif enable_out:
        print(enable_out, end="" if enable_out.endswith("\n") else "\n")
    if not enable_settled(enable_rc, enable_out):
        detail = ""
        if enable_rc == 2 and not _is_json(enable_out):
            detail = "; stdout was not a JSON envelope: %r" % enable_out[:300]
        raise LoginError(
            "Enabling the remote config store (vault enable) failed (exit %d)%s"
            % (enable_rc, detail),
            rc=1,
        )

    _step(
        run,
        "Remote config store status",
        _rdc(config, "vault", "status"),
        dict(clean),
    )
    log.success("%s is logged in to %s" % (config, server))
    # The bench's AI provider is part of the seeded account (bench_ai_provider); an unset token only warns.
    bench_ai_provider.seed(target, env)


def _reexec_under_profile(
    argv: Sequence[str],
    run: Runner,
    region: str = DEFAULT_REGION,
    module: str = "rediacc_ci.ops.login_bench",
) -> int | None:
    """`module` (this entry point by default) under REGION's login profile (`bench-login-<region>`); None when that profile is already bound. LoginError rc 2 when another bench's login profile is bound: `bws_env exec` keeps a name already set, so the run would sign in to this bench with that bench's password and seed."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    profile = bench_preflight.profile_for(PROFILE_ROLE, region)
    foreign = bench_preflight.foreign_profiles(PROFILE_ROLE, region, bound)
    if foreign:
        raise LoginError(
            "login:bench --region %s refuses to run under %s: that profile binds another bench's "
            "credentials and bws_env exec never overwrites a name already set; run it from an "
            "unbound shell" % (region, ", ".join(foreign)),
            rc=2,
        )
    if profile in bound:
        return None
    env = _with_ci_path(os.environ)
    # The outer run owns the IP comparison and the fan-out; the inner one only logs this region in.
    env[NO_FANOUT_ENV] = "1"
    return run(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "exec",
            "--profile",
            profile,
            "--",
            sys.executable,
            "-m",
            module,
            *argv,
        ],
        env,
    )


def ip_state_path() -> str:
    return str(paths.repo_root().joinpath(*IP_STATE_PARTS))


def read_recorded_ips(path: str) -> list[str] | None:
    """The addresses the last fully successful login recorded; None when there is no usable record."""
    try:
        with open(path, encoding="utf-8") as handle:
            ips = json.load(handle)["ips"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    return sorted(ips) if isinstance(ips, list) and all(isinstance(i, str) for i in ips) else None


def write_recorded_ips(path: str, ips: Sequence[str]) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        json.dump({"ips": sorted(ips)}, handle)
        handle.write("\n")


def _login_child(region: str, run: Runner) -> int:
    env = _with_ci_path(os.environ)
    env[NO_FANOUT_ENV] = "1"
    return run([sys.executable, "-m", "rediacc_ci.ops.login_bench", "--region", region], env)


def login_regions(regions: Sequence[str], run: Runner) -> list[str]:
    """Log each region in as its own child, continuing past a failure; the regions whose login did not exit 0, as `<region> (exit N)`."""
    failed: list[str] = []
    for region in regions:
        log.step("Logging in the %s bench (%s)" % (region, ", ".join(regions)))
        rc = _login_child(region, run)
        if rc != 0:
            log.error("login of the %s bench exited %d; continuing with the others" % (region, rc))
            failed.append("%s (exit %d)" % (region, rc))
    return failed


def _failed_message(failed: Sequence[str]) -> str:
    return "login:bench failed for: %s; rerun `%s`" % (", ".join(failed), REMEDY_ALL)


def main(
    argv: Sequence[str] | None = None,
    run: Runner = _subprocess_runner,
    detect_ips: Callable[[], list[str]] = bench_access.detect_public_ips,
    state_path: Callable[[], str] = ip_state_path,
) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) in (2, 3, 4) and args[0] == MAIL_MODE and (args[3:] or ["reauth"])[0] in MAIL_FOR:
        email = os.environ.get(EMAIL_ENV) or ""
        return mail_token_main(email, *args[1:]) if email else 2
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    if ALL_REGIONS_FLAG in args:
        if args != [ALL_REGIONS_FLAG]:
            log.error("%s (%s takes no other argument)" % (usage(), ALL_REGIONS_FLAG))
            return 2
        failed = login_regions(list(REGIONS), run)
        if failed:
            log.error(_failed_message(failed))
            return 1
        _record_ip(detect_ips, state_path)
        return 0
    try:
        # The bench-only refusal runs before the profile is entered, so a wrong target never reads a credential.
        target = parse_target(args)
        fan_out = not os.environ.get(NO_FANOUT_ENV)
        changed, current = _ip_changed(detect_ips, state_path) if fan_out else (False, None)
        rebound = _reexec_under_profile(args, run, target.region)
        rc = rebound if rebound is not None else _login_in_place(args, run)
        if rc != 0 or not fan_out:
            return rc
        if changed:
            log.step(
                "This machine's public IP changed since the last bench login: logging in the "
                "other regions too (operator ruling 2026-11-29)"
            )
            failed = login_regions([r for r in REGIONS if r != target.region], run)
            if failed:
                log.error(_failed_message(failed))
                return 1
        # The record means "every region is bound to these addresses". With no record, one region's login proves nothing about the others, so only `--all-regions` seeds it (review cb483b54.2).
        if current is not None and (changed or read_recorded_ips(state_path()) is not None):
            write_recorded_ips(state_path(), current)
    except LoginError as exc:
        log.error(str(exc))
        return exc.rc
    return 0


def _login_in_place(args: Sequence[str], run: Runner) -> int:
    login(args, os.environ, run)
    return 0


def _current_ips(detect_ips: Callable[[], list[str]]) -> list[str] | None:
    try:
        return sorted(detect_ips())
    except bench_access.AccessError as exc:
        log.warn("the public IP is unreadable (%s); the IP-change fan-out is skipped" % exc)
        return None


def _ip_changed(
    detect_ips: Callable[[], list[str]], state_path: Callable[[], str]
) -> tuple[bool, list[str] | None]:
    """(changed, current): changed only when a record exists and differs from the current addresses."""
    current = _current_ips(detect_ips)
    if current is None:
        return False, None
    recorded = read_recorded_ips(state_path())
    return recorded is not None and recorded != current, current


def _record_ip(detect_ips: Callable[[], list[str]], state_path: Callable[[], str]) -> None:
    current = _current_ips(detect_ips)
    if current is not None:
        write_recorded_ips(state_path(), current)


if __name__ == "__main__":
    # `python3 -m rediacc_ci.ops.login_bench` runs this file as `__main__`, a second copy beside the module `bench_ai_provider` and `bench_store` import by name. The login's last step (the AI-provider seed) signs in through that imported copy, whose `_HOLDER` is empty, so its `root_login_lock` would wait on the flock this copy holds, for ever (DEFECT-1, 2026-12-20). The run therefore goes through the imported copy, which makes one `_HOLDER` serve the whole process.
    sys.exit(importlib.import_module("rediacc_ci.ops.login_bench").main())
