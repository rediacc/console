"""A bench config store the agent opens headlessly, with no operator step (operator ask 2026-11-30).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_store status [--region eu|us|asia]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_store provision [--region eu|us|asia] [--dry-run]

Config storage opens only with a slot secret (a passkey PRF output or a recovery code); no root or admin token opens a store. The bench login profile binds the store's recovery code as BENCH_STORE_RECOVERY_CODE (from `BENCH_STORE_RECOVERY_CODE_<REGION>`), which the UI crawl (private/account/e2e/tests/30-crawl) and agents use to unlock the portal. When that code stops opening the store, this tool provisions a NEW store whose code the agent holds, and never touches, rotates or deletes an existing one.

BENCH ONLY. The region must be a bench region (`login_bench.target_for`, regions.json `bench`); every request goes to that bench origin, and the run re-executes under that bench's `bench-login-<region>` profile when it is not bound yet (another bench's login profile bound is refused, exit 2).

STATUS signs in as the bench login user (password, then the TOTP code from the seed; TOTP off is refused with the `npm run login:bench` remedy, which enrols it) and reports whether the stored code opens a store that user can reach, and then whether every config of that store sits in the envelope version current clients read, with its content-key wrap (`private/account/e2e/scripts/bench-store-fixture.ts`, a `tsx` child fed the probe's own bootstrap answer on stdin, so the check adds no second recovery-code use and decrypts nothing). The store probed is the one `.ci/cache/bench-store/<region>.json` names when a provision recorded one, else every store of every org the user belongs to that holds a recovery slot for the user (`GET /configs/slots`, a read). The probe is `POST /configs/bootstrap-session` with `method: recovery`, and the unwrap of the CEK runs locally (HKDF-SHA256 and AES-256-GCM, the `@rediacc/shared/config-crypto` pipeline, in a `node` child that receives the code on stdin). The server records that request as a recovery-code use and tells every member of the store once per use (config-recovery-alert.service.ts): the one server-side mark of the probe; it changes no slot, key or config. Exit 0: the code opens a store and its configs are current. Exit 1: it opens none, no code is bound, or a config there is stale (an older envelope or no content-key wrap: the 2026-12-02 bench state, where the v5 clean break left the v4 fixture readable by no client and the agent-grant mint refused it as `config_key_missing`).

PROVISION runs the status probe first. When the code already opens a store, it runs the fixture check instead of creating anything: in the agent store `.ci/cache/bench-store/<region>.json` records, a stale console fixture (its own config id, org level) is pushed again as the next version in the current envelope, and the AI provider is seeded again (step 7), since the reseed replaces the config that carried it; a stale config of another id, or a stale config in any other store, is reported and exits 1 with nothing written. Otherwise:

  1. Refreshes the bench IP allowlist (`bench_access add-current`) and accepts the current Terms when they are not (`login_bench.accept_terms`, the bench-only ruling).
  2. Picks the agent org: the first org the user owns named `Agent bench` (then `Agent bench 2`, `Agent bench 3`, ...) that has NO store yet, or creates the next such name (`POST /portal/org/create`). An org that already has a store is skipped, never reused, so no existing store is ever touched. A refused create exits 3 ("no org slot left").
  3. Elevates the session through the reauth mail (`login_bench.elevate`; the token is read from the bench D1 `captured_emails` by a child under `deploy-bench-<region>`), because `POST /configs/setup` requires an elevated session.
  4. Runs the portal's own store setup in Chromium with the virtual authenticator WITH the PRF extension (`private/account/e2e/scripts/bench-store-setup.ts`): the passkey ceremony, the recovery kit and its save check, the authenticator code setup ends with (derived from the bound seed), and the removal of that passkey while its browser still holds it, so the bench owner is never asked for a tap nobody can give; it then seeds the new store with the console fixture config through the recovery slot (machines on 10.10.0.x that nothing reaches), so config-gated pages have content. The code comes back only through a 0600 file in a 0700 temp directory this process deletes.
  5. Writes the code to Bitwarden as `BENCH_STORE_RECOVERY_CODE_<REGION>` through `bws_env store-from-env` (the value rides the writer's environment as BENCH_STORE_RECOVERY_CODE_NEW, never argv).
  6. Records the org and store in `.ci/cache/bench-store/<region>.json` (untracked; the org id in full, because the crawl selects the org by it, the store id cut to 8 characters). The live crawl config reads that file and opens the portal in that org.
  7. Seeds the bench AI provider into the new store (`bench_ai_provider.seed_agent_store`, the same session and the new code), so the agent org's chat has a profile; an unset Anthropic credential skips it with a warning (`bench_ai_provider.seed_agent_store` logs it).

`--dry-run` signs in and reads (org list, store info, slots), prints what a provision would do, and writes nothing: no allowlist change, no Terms acceptance, no recovery-code probe (it records a use), no org, no store, no Bitwarden write, no state file.

SECRETS. The recovery code, the password, the seed and the session cookies travel only through child environments or stdin; nothing prints them. Output names ids cut to 8 characters, except the org id the state file must hold.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, datetime
from typing import NamedTuple
from urllib.parse import quote

from rediacc_ci import log, paths
from rediacc_ci.core import bws_env
from rediacc_ci.ops import bench_ai_provider, bench_preflight, login_bench, totp
from rediacc_ci.ops.login_bench import LoginError

PROFILE_ROLE = login_bench.PROFILE_ROLE
DEFAULT_REGION = login_bench.DEFAULT_REGION
CODE_ENV = login_bench.RECOVERY_CODE_ENV
CODE_NEW_ENV = "BENCH_STORE_RECOVERY_CODE_NEW"
AGENT_ORG_NAME = "Agent bench"
AGENT_ORG_PATTERN = re.compile(r"^Agent bench(?: (\d+))?$")
ORG_API = "/account/api/v1/portal/org/"
CONFIGS_API = "/account/api/v1/configs/"
STATE_PARTS = (".ci", "cache", "bench-store")
SETUP_SCRIPT_PARTS = ("scripts", "bench-store-setup.ts")
FIXTURE_SCRIPT_PARTS = ("scripts", "bench-store-fixture.ts")
FIXTURE_STORE_ENV = "BENCH_STORE_ID"
FIXTURE_TIMEOUT_S = 180
E2E_PARTS = ("private", "account", "e2e")
TSX_PARTS = ("private", "account", "node_modules", ".bin", "tsx")
SETUP_TIMEOUT_S = 600
UNWRAP_TIMEOUT_S = 30
HTTP_TOO_MANY = 429
# The setup child's own variables (bench-store-setup.ts).
SETUP_ORIGIN_ENV = "BENCH_STORE_ORIGIN"
SETUP_ORG_ENV = "BENCH_STORE_ORG_ID"
SETUP_COOKIES_ENV = "BENCH_STORE_COOKIES"
SETUP_SEED_ENV = "BENCH_STORE_TOTP_SEED"
SETUP_OUT_ENV = "BENCH_STORE_OUT"
SCRUBBED = (CODE_NEW_ENV, SETUP_COOKIES_ENV, SETUP_SEED_ENV)

# packages/shared/src/config-crypto: slots.ts (codes, recovery slot secret), cek.ts (wrapping key), aes.ts (base64(iv || ct || tag)).
CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
RECOVERY_PREFIX = "RC1"
CODE_CHARS = 32
UNWRAP_JS = r"""
const { hkdfSync, createDecipheriv } = require('node:crypto');
let raw = '';
process.stdin.on('data', (d) => { raw += d; });
process.stdin.on('end', () => {
  let m;
  try {
    m = JSON.parse(raw);
  } catch {
    process.exit(2);
  }
  // A missing or empty field is a malformed answer, a broken check (exit 2). A present but wrong code, salt or serverSecret only derives another key and fails the GCM authentication below (exit 1): no check can tell those from a wrong code.
  for (const field of ['code', 'salt', 'serverSecret', 'wrappedCek']) {
    if (typeof m[field] !== 'string' || m[field] === '') process.exit(2);
  }
  try {
    const slot = Buffer.from(hkdfSync('sha256', Buffer.from(m.code, 'utf8'),
      Buffer.from(m.salt, 'base64'), 'rediacc-recovery-slot-v1', 32));
    const ikm = Buffer.concat([slot, Buffer.from(m.serverSecret, 'base64')]);
    const key = Buffer.from(hkdfSync('sha256', ikm, Buffer.from('rediacc-wrapping-salt-v1', 'utf8'),
      'rediacc-config-wrapping-key-v1', 32));
    const all = Buffer.from(m.wrappedCek, 'base64');
    const d = createDecipheriv('aes-256-gcm', key, all.subarray(0, 12));
    d.setAuthTag(all.subarray(all.length - 16));
    const cek = Buffer.concat([d.update(all.subarray(12, all.length - 16)), d.final()]);
    process.exit(cek.length === 32 ? 0 : 1);
  } catch (err) {
    // Only an authentication failure of the wrapped key means the code is wrong.
    process.exit(/authenticate/i.test(String(err && err.message)) ? 1 : 2);
  }
});
"""

Runner = Callable[[Sequence[str], Mapping[str, str]], int]
Capture = Callable[[Sequence[str], Mapping[str, str]], tuple[int, str]]
Unwrap = Callable[[dict, str], bool]
RunSetup = Callable[[str, str, str, str, str, Mapping[str, str]], int]
Fixture = Callable[[str, str, str, dict, str, Mapping[str, str]], dict]


def usage() -> str:
    return "usage: bench_store status|provision [--region %s] [--dry-run]" % "|".join(
        login_bench.REGIONS
    )


def cut(value: object) -> str:
    return str(value or "")[:8]


def canonical_code(raw: str) -> str:
    """`parseRecoveryCode` of slots.ts: case-insensitive, dashes and spaces optional, prefix optional, Crockford aliases folded. A ValueError names the defect, never the code."""
    s = re.sub(r"[\s-]", "", raw.upper())
    s = s.removeprefix(RECOVERY_PREFIX)
    s = s.replace("O", "0").replace("I", "1").replace("L", "1")
    if len(s) != CODE_CHARS:
        raise ValueError(
            "a recovery code has %d characters (this one has %d)" % (CODE_CHARS, len(s))
        )
    if any(ch not in CROCKFORD for ch in s):
        raise ValueError("the recovery code holds a character outside Crockford base32")
    return "%s-%s" % (RECOVERY_PREFIX, "-".join(s[i : i + 8] for i in range(0, CODE_CHARS, 8)))


def _clean_env(env: Mapping[str, str]) -> dict[str, str]:
    child = login_bench.base_env(env)
    for name in SCRUBBED:
        child.pop(name, None)
    return child


def node_unwrap(material: dict, code: str) -> bool:
    """True when `code` unwraps the CEK of `material` (a bootstrap-session answer), False when the wrapped key refuses it; a malformed answer or a broken child raises LoginError rather than reading as a wrong code (review b3d576e4.1). The code reaches the node child on stdin only."""
    payload = json.dumps(
        {
            "code": code,
            "salt": (material.get("kdfParams") or {}).get("salt", ""),
            "serverSecret": material.get("serverSecret", ""),
            "wrappedCek": material.get("wrappedCek", ""),
        }
    )
    node = shutil.which("node")
    if not node:
        raise LoginError("node is not on PATH: the local CEK unwrap needs it", rc=2)
    done = subprocess.run(
        [node, "-e", UNWRAP_JS],
        input=payload,
        text=True,
        capture_output=True,
        timeout=UNWRAP_TIMEOUT_S,
        check=False,
        env=_clean_env(os.environ),
    )
    if done.returncode in (0, 1):
        return done.returncode == 0
    raise LoginError(
        "the CEK unwrap check could not run (exit %d): the server answer or the child is broken, "
        "so whether the stored code opens the store is unknown" % done.returncode,
        rc=2,
    )


def _subprocess_capture(argv: Sequence[str], env: Mapping[str, str]) -> tuple[int, str]:
    done = subprocess.run(list(argv), env=dict(env), capture_output=True, text=True, check=False)
    if done.stderr:
        sys.stderr.write(done.stderr)
    return done.returncode, done.stdout


def _subprocess_runner(argv: Sequence[str], env: Mapping[str, str]) -> int:
    return subprocess.run(list(argv), env=dict(env), check=False).returncode


def run_setup(
    origin: str, org_id: str, cookies: str, seed: str, out: str, env: Mapping[str, str]
) -> int:
    """The Playwright half (bench-store-setup.ts) in private/account/e2e; every value rides its environment."""
    root = paths.repo_root()
    child = _clean_env(env)
    child.update(
        {
            SETUP_ORIGIN_ENV: origin,
            SETUP_ORG_ENV: org_id,
            SETUP_COOKIES_ENV: cookies,
            SETUP_SEED_ENV: seed,
            SETUP_OUT_ENV: out,
        }
    )
    try:
        return subprocess.run(
            [str(root.joinpath(*TSX_PARTS)), os.path.join(*SETUP_SCRIPT_PARTS)],
            cwd=str(root.joinpath(*E2E_PARTS)),
            env=child,
            check=False,
            timeout=SETUP_TIMEOUT_S,
        ).returncode
    except subprocess.TimeoutExpired:
        log.error("bench-store-setup ran past %d s" % SETUP_TIMEOUT_S)
        return 1


# ── state ────────────────────────────────────────────────────────────────


def state_dir() -> str:
    return str(paths.repo_root().joinpath(*STATE_PARTS))


def state_path(region: str, directory: str) -> str:
    return os.path.join(directory, "%s.json" % region)


def read_state(region: str, directory: str) -> dict | None:
    try:
        with open(state_path(region, directory), encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) and isinstance(data.get("orgId"), str) else None


def write_state(region: str, directory: str, record: dict) -> None:
    os.makedirs(directory, exist_ok=True)
    path = state_path(region, directory)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(record, fh, indent=2, sort_keys=True)
        fh.write("\n")
    os.replace(tmp, path)


# ── account reads ────────────────────────────────────────────────────────


def _too_many(what: str, account: object) -> str:
    """The message of a 429: the server's limit on sign-in steps, which says nothing about the password or the code."""
    wait = getattr(account, "retry_after", None)
    named = "%d s" % wait if isinstance(wait, int) else "a minute"
    return "%s answered HTTP 429: too many tries, wait %s and run again" % (what, named)


def sign_in(
    account: login_bench.Poster,
    values: Mapping[str, str],
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
    org_id: str | None = None,
) -> None:
    """A 2FA-verified session for the bench login user in `account`, bound to `org_id` when given (else the account's last-session org, which a route naming another org refuses with 403 ORG_SESSION_MISMATCH). TOTP off is refused: `npm run login:bench` enrols it."""
    # One sign-in at a time per host, serialized with `login_bench` (shared root login, shared TOTP windows).
    with login_bench.root_login_lock() as held:
        _sign_in_locked(account, values, now, sleep, org_id, held)


def _sign_in_locked(
    account: login_bench.Poster,
    values: Mapping[str, str],
    now: Callable[[], float],
    sleep: Callable[[float], None],
    org_id: str | None,
    held: login_bench.LoginLock,
) -> None:
    if org_id is not None:
        if not hasattr(account, "org_id"):
            # Skipping the bind would leave the last-session org and the ORG_SESSION_MISMATCH 403 on the first org route.
            raise LoginError(
                "cannot bind the bench session to org %s: %s has no org_id to carry X-Org-Id"
                % (org_id, type(account).__name__)
            )
        account.org_id = org_id
    status, answer = account.post(
        "login",
        {"email": values[login_bench.EMAIL_ENV], "password": values[login_bench.PW_ENV]},
    )
    if status == HTTP_TOO_MANY:
        raise LoginError(_too_many("POST /auth/login", account))
    if status != 200:
        raise LoginError(
            login_bench._refusal("POST /auth/login", status, "the bench password was refused")
        )
    challenge = answer.get("challengeToken")
    if not answer.get("requiresTwoFactor") or not isinstance(challenge, str):
        raise LoginError(
            "the bench account answered no two-factor challenge; config routes need a 2FA session, "
            "so run `npm run login:bench` (it enrols TOTP) and rerun"
        )
    seed = values[login_bench.TOTP_SEED_ENV]
    code, used = login_bench.unspent_code(seed, held, now, sleep)
    status, _ = account.post("2fa/verify", {"challengeToken": challenge, "code": code})
    if status == 200:
        held.record(seed, used)
    if status != 200 and not login_bench._is_fault(status):
        # A code spent by another login in this window is refused; the next window's code is not.
        asked = now()
        left = totp.STEP - (asked % totp.STEP)
        sleep(left + 0.5)
        status, _ = account.post(
            "2fa/verify",
            {"challengeToken": challenge, "code": totp.code(seed, at=asked + left + 0.5)},
        )
    if status == HTTP_TOO_MANY:
        raise LoginError(_too_many("POST /auth/2fa/verify", account))
    if status != 200:
        raise LoginError("POST /auth/2fa/verify answered HTTP %d" % status)
    held.record(seed, login_bench.window_of(now()))


def list_orgs(account: login_bench.Poster) -> list[dict]:
    status, answer = account.get(ORG_API + "list")
    if status != 200:
        raise LoginError("GET /portal/org/list answered HTTP %d" % status)
    orgs = answer.get("organizations")
    if not isinstance(orgs, list):
        return []
    return [o for o in orgs if isinstance(o, dict) and isinstance(o.get("id"), str)]


def bind_org(account: login_bench.Poster, org_id: str) -> None:
    """Re-bind `account`'s session to `org_id` when it is bound to another or to an unknown one. A poster with no `org_id` attribute cannot carry the binding, so it is refused rather than read under the wrong org."""
    if not hasattr(account, "org_id"):
        raise LoginError(
            "the session poster carries no org_id, so it cannot be bound to org %s" % cut(org_id)
        )
    if account.org_id == org_id:
        return
    status, _ = account.post(ORG_API + "switch", {"orgId": org_id})
    if status != 200:
        raise LoginError(
            "POST /portal/org/switch for org %s answered HTTP %d" % (cut(org_id), status)
        )
    account.org_id = org_id


def store_of(account: login_bench.Poster, org_id: str) -> str | None:
    """The store id of `org_id`, None when the org has no store. A session is bound to one org and a route naming another answers 403 ORG_SESSION_MISMATCH, so the session is re-bound to `org_id` first (POST /portal/org/switch)."""
    bind_org(account, org_id)
    status, answer = account.get(CONFIGS_API + "store-info?orgId=" + quote(org_id))
    if status != 200:
        raise LoginError(
            "GET /configs/store-info for org %s answered HTTP %d" % (cut(org_id), status)
        )
    store = answer.get("storeId")
    return store if answer.get("configured") and isinstance(store, str) and store else None


def has_recovery_slot(account: login_bench.Poster, store_id: str) -> bool:
    status, answer = account.get(CONFIGS_API + "slots?storeId=" + quote(store_id))
    if status != 200:
        raise LoginError(
            "GET /configs/slots for store %s answered HTTP %d" % (cut(store_id), status)
        )
    slots = answer.get("slots")
    return isinstance(slots, list) and any(
        isinstance(s, dict) and s.get("method") == "recovery" for s in slots
    )


def open_material(
    account: login_bench.Poster, store_id: str, code: str, unwrap: Unwrap
) -> dict | None:
    """POST /configs/bootstrap-session (method recovery), then the local unwrap; the answer (its config token unspent) when `code` opens the store, else None. The server records the request as one recovery-code use. Only a 404 (the store has no recovery slot to hand out) reads as "does not open"; a 403 is a refusal on a reachable store (not a member, passkeys required), so it raises instead of letting provision create a new org and overwrite the stored code (review b3d576e4.3)."""
    status, material = account.post(
        CONFIGS_API + "bootstrap-session", {"storeId": store_id, "method": "recovery"}
    )
    if status == 404:
        return None
    if status != 200:
        raise LoginError(
            "POST /configs/bootstrap-session for store %s answered HTTP %d"
            % (cut(store_id), status)
        )
    return material if unwrap(material, code) else None


def opens(account: login_bench.Poster, store_id: str, code: str, unwrap: Unwrap) -> bool:
    """`open_material` as a yes or no."""
    return open_material(account, store_id, code, unwrap) is not None


# ── the fixture envelope ─────────────────────────────────────────────────


def run_fixture(
    mode: str, origin: str, store_id: str, material: dict, code: str, env: Mapping[str, str]
) -> dict:
    """bench-store-fixture.ts in private/account/e2e: `check` reads every config's envelope, `reseed` also pushes the console fixture over a stale one. The bootstrap answer (its config token) rides stdin, the code the environment; the child answers one JSON line. A failed child raises LoginError."""
    root = paths.repo_root()
    child = _clean_env(env)
    child.pop(CODE_ENV, None)
    child.update({SETUP_ORIGIN_ENV: origin, FIXTURE_STORE_ENV: store_id})
    if mode == "reseed":
        child[CODE_ENV] = code
    try:
        done = subprocess.run(
            [str(root.joinpath(*TSX_PARTS)), os.path.join(*FIXTURE_SCRIPT_PARTS)],
            cwd=str(root.joinpath(*E2E_PARTS)),
            env=child,
            input=json.dumps({"mode": mode, "material": material}),
            capture_output=True,
            text=True,
            check=False,
            timeout=FIXTURE_TIMEOUT_S,
        )
    except subprocess.TimeoutExpired:
        raise LoginError(
            "bench-store-fixture %s ran past %d s" % (mode, FIXTURE_TIMEOUT_S)
        ) from None
    if done.stderr:
        sys.stderr.write(done.stderr)
    answer = None
    for line in reversed(done.stdout.splitlines()):
        if line.startswith("{"):
            try:
                answer = json.loads(line)
            except ValueError:
                continue
            break
    if done.returncode != 0 or not isinstance(answer, dict):
        raise LoginError(
            "bench-store-fixture %s for store %s failed (exit %d)"
            % (mode, cut(store_id), done.returncode)
        )
    return answer


def stale_configs(answer: dict) -> list[dict]:
    """The configs of a fixture answer that no current client reads (another envelope version, or no content-key wrap)."""
    configs = answer.get("configs")
    if not isinstance(configs, list):
        raise LoginError("bench-store-fixture answered no config list")
    return [c for c in configs if not isinstance(c, dict) or c.get("stale") is not False]


def report_fixture(answer: dict, label: str) -> list[dict]:
    """Log one line per config of `answer` and return the stale ones. An empty store is stale too: nothing a grant could be cut from."""
    current = answer.get("current")
    stale = stale_configs(answer)
    configs = answer.get("configs") or []
    if not configs:
        log.step("%s holds no config: the console fixture is missing" % label)
        return [{"config": "", "stale": True}]
    for entry in configs:
        if not isinstance(entry, dict):
            log.step(
                "%s holds a malformed config entry %r: STALE, no current client reads it"
                % (label, entry)
            )
            continue
        line = "%s config %s%s: envelope v%s (current v%s), %s, version %s%s" % (
            label,
            cut(entry.get("config")),
            " (team)" if entry.get("team") else "",
            entry.get("envelopeVersion"),
            current,
            "content key wrapped" if entry.get("wrapped") else "NO content-key wrap",
            entry.get("version"),
            ", reseeded" if entry.get("reseeded") else "",
        )
        if entry in stale:
            log.step(line + ": STALE, no current client reads it")
        else:
            log.step(line)
    return stale


def candidates(account: login_bench.Poster, state: dict | None) -> list[tuple[str, str, str]]:
    """(org id, org name, store id) of every store the probe may try: the recorded one, else every store of the user's orgs."""
    if state is not None:
        store = store_of(account, state["orgId"])
        return [(state["orgId"], str(state.get("orgName") or ""), store)] if store else []
    found = []
    for org in list_orgs(account):
        store = store_of(account, org["id"])
        if store:
            found.append((org["id"], str(org.get("name") or ""), store))
    return found


def shown_name(name: str) -> str:
    """` 'Agent bench N'` for an agent org; nothing for any other org, whose name may be an address."""
    return " %r" % name if AGENT_ORG_PATTERN.match(name) else ""


def stored_code(env: Mapping[str, str]) -> str | None:
    raw = (env.get(CODE_ENV) or "").strip()
    if not raw or raw == login_bench.PLACEHOLDER:
        return None
    return raw


class Opened(NamedTuple):
    org_id: str
    store_id: str
    material: dict
    code: str


def probe(
    account: login_bench.Poster,
    env: Mapping[str, str],
    region: str,
    state: dict | None,
    unwrap: Unwrap,
    try_unlock: bool,
) -> Opened | None:
    """The store the stored code opens (org id, store id, the bootstrap answer with its config token unspent, the canonical code), or None. Without `try_unlock` only the reads run, and None is returned."""
    entry = login_bench.store_name(CODE_ENV, region)
    raw = stored_code(env)
    if raw is None:
        log.step("%s is not bound (or holds the placeholder): no stored code to probe" % entry)
        return None
    try:
        code = canonical_code(raw)
    except ValueError as exc:
        log.step("%s is malformed: %s" % (entry, exc))
        return None
    for org_id, name, store_id in candidates(account, state):
        label = "store %s (org %s%s)" % (cut(store_id), cut(org_id), shown_name(name))
        if not has_recovery_slot(account, store_id):
            log.step("%s: the bench login user holds no recovery slot there" % label)
            continue
        if not try_unlock:
            log.step("%s: holds a recovery slot; the unlock probe is skipped" % label)
            continue
        material = open_material(account, store_id, code, unwrap)
        if material is not None:
            log.success("%s opens %s" % (entry, label))
            return Opened(org_id, store_id, material, code)
        log.step("%s does not open %s" % (entry, label))
    return None


def pick_agent_org(account: login_bench.Poster) -> tuple[str | None, str]:
    """(id, name) of the first owned `Agent bench[ N]` org with no store, or (None, the next free name) to create."""
    numbers = []
    for org in list_orgs(account):
        found = AGENT_ORG_PATTERN.match(str(org.get("name") or ""))
        if not found:
            continue
        numbers.append(int(found.group(1) or 1))
        if org.get("role") != "owner":
            continue
        if store_of(account, org["id"]) is None:
            return org["id"], str(org["name"])
        log.step("org %s %r already has a store: not reused" % (cut(org["id"]), org["name"]))
    nxt = max(numbers, default=0) + 1
    return None, AGENT_ORG_NAME if nxt == 1 else "%s %d" % (AGENT_ORG_NAME, nxt)


def create_org(account: login_bench.Poster, name: str) -> str:
    status, answer = account.post(ORG_API + "create", {"name": name})
    org_id = answer.get("id")
    if status not in (200, 201) or not isinstance(org_id, str):
        raise LoginError(
            "POST /portal/org/create %r answered HTTP %d: the bench login user has no org slot left "
            "or the create was refused" % (name, status),
            rc=3,
        )
    return org_id


def cookie_header(account: login_bench.Poster) -> str:
    cookies = getattr(account, "cookies", {}) or {}
    return "; ".join("%s=%s" % kv for kv in cookies.items())


def write_code(region: str, code: str, env: Mapping[str, str], capture: Capture) -> bool:
    """Store the code; True when it is stored and something is left to do about the stores, which is said here."""
    entry = login_bench.store_name(CODE_ENV, region)
    child = login_bench._with_ci_path(_clean_env(env))
    child[CODE_NEW_ENV] = code
    log.step("Storing the new recovery code as %s (bws_env store-from-env)" % entry)
    rc, out = capture(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "store-from-env",
            "%s > %s" % (entry, CODE_NEW_ENV),
        ],
        child,
    )
    if out:
        print(out, end="" if out.endswith("\n") else "\n")
    note = bws_env.stored_note(rc)
    if note is None:
        # Only a write that is known to be lost leaves the new store without its code.
        after = (
            "Wait until Bitwarden answers, then run provision again: it uses the new store when "
            "Bitwarden holds its code, and creates the next agent org when it does not"
            if rc == bws_env.UNKNOWN_RC
            else "Nothing else holds the new store's code, so the next provision creates the next agent org"
        )
        raise LoginError(
            "writing %s failed: %s. %s"
            % (login_bench._bws_entry(entry), bws_env.unstored_note(rc), after)
        )
    if rc == bws_env.MISMATCH_RC:
        # Recorded now, the state would name a store that the code in Bitwarden does not open.
        raise LoginError(
            "%s: %s. The new store exists and is not recorded; once Bitwarden holds that value, run provision again, which uses it"
            % (entry, note)
        )
    if note:
        log.error("%s: %s" % (entry, note))
    return bool(note)


# ── verbs ────────────────────────────────────────────────────────────────


def _session(
    region: str,
    env: Mapping[str, str],
    api: login_bench.Poster | None,
    now: Callable[[], float],
    sleep: Callable[[float], None],
) -> tuple[login_bench.Target, dict[str, str], login_bench.Poster]:
    target = login_bench.target_for(region)
    values = login_bench.read_values(env, region)
    account = api if api is not None else login_bench.AccountApi(target.server)
    log.step("Signing in to %s as the bench login user" % target.server)
    sign_in(account, values, now, sleep)
    return target, values, account


def status(
    region: str,
    env: Mapping[str, str],
    *,
    api: login_bench.Poster | None = None,
    unwrap: Unwrap = node_unwrap,
    fixture: Fixture | None = None,
    directory: str | None = None,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
) -> int:
    # Read at call time, so a test's stand-in for run_fixture is the one run.
    fixture = fixture or run_fixture
    target, _values, account = _session(region, env, api, now, sleep)
    state = read_state(region, directory or state_dir())
    opened = probe(account, env, region, state, unwrap, try_unlock=True)
    if opened is None:
        return 1
    answer = fixture("check", target.server, opened.store_id, opened.material, opened.code, env)
    stale = report_fixture(answer, "store %s" % cut(opened.store_id))
    if stale:
        log.error(
            "the code opens store %s, but %d config(s) there are in no envelope a current client "
            "reads, so no agent grant can be cut from them; `bench_store provision --region %s` "
            "reseeds the console fixture" % (cut(opened.store_id), len(stale), region)
        )
        return 1
    return 0


def refresh_fixture(
    target: login_bench.Target,
    env: Mapping[str, str],
    account: login_bench.Poster,
    opened: Opened,
    state: dict | None,
    directory: str,
    fixture: Fixture,
    seed_ai: Callable[..., str],
) -> int:
    """The provision step for a store the code already opens: reseed a stale console fixture, then restore the AI provider the reseed dropped. Only the agent store this tool recorded is written; any other store is checked and reported. A recorded store whose fixture is stale is reseeded even when another config there is also stale: that other config is reported and the exit is 1, after the provider is restored."""
    label = "store %s" % cut(opened.store_id)
    ours = state is not None and state.get("orgId") == opened.org_id
    answer = fixture(
        "reseed" if ours else "check",
        target.server,
        opened.store_id,
        opened.material,
        opened.code,
        env,
    )
    stale = report_fixture(answer, label)
    reseeded = any(isinstance(c, dict) and c.get("reseeded") for c in answer.get("configs") or [])
    if reseeded:
        # The reseed already wrote the fixture and dropped its AI provider, so the provider is restored even when another config stays stale: leaving the store half-provisioned would be the worse state.
        log.success("%s: the console fixture was reseeded in the current envelope" % label)
        ai = seed_ai(target, env, account=account, code=opened.code, directory=directory)
        log.info("AI provider of the reseeded store: %s" % ai)
    if stale:
        log.error(
            "%s still holds %d config(s) no current client reads%s"
            % (
                label,
                len(stale),
                ""
                if ours
                else ": it is not the agent store recorded in %s, so nothing was written"
                % state_path(target.region, directory),
            )
        )
        return 1
    if not reseeded:
        log.success("Nothing to provision: the stored code opens a store whose configs are current")
    return 0


def provision(
    region: str,
    env: Mapping[str, str],
    *,
    dry_run: bool = False,
    api: login_bench.Poster | None = None,
    unwrap: Unwrap = node_unwrap,
    capture: Capture = _subprocess_capture,
    run: Runner = _subprocess_runner,
    setup: RunSetup = run_setup,
    seed_ai: Callable[..., str] | None = None,
    fixture: Fixture | None = None,
    directory: str | None = None,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
) -> int:
    # Read at call time, so a test's stand-in for bench_ai_provider.seed_agent_store (or run_fixture) is the one run.
    seed_ai = seed_ai or bench_ai_provider.seed_agent_store
    fixture = fixture or run_fixture
    directory = directory or state_dir()
    target, values, account = _session(region, env, api, now, sleep)
    entry = login_bench.store_name(CODE_ENV, region)
    state = read_state(region, directory)
    opened = probe(account, env, region, state, unwrap, try_unlock=not dry_run)
    if opened is not None:
        return refresh_fixture(target, env, account, opened, state, directory, fixture, seed_ai)
    org_id, name = pick_agent_org(account)
    if dry_run:
        org_line = (
            "use org %s %r (no store yet)" % (cut(org_id), name)
            if org_id
            else "create the org %r (POST /portal/org/create)" % name
        )
        for line in (
            "probe %s against the stores above (POST /configs/bootstrap-session, skipped in a dry run)"
            % entry,
            "when it opens the recorded agent store, check every config's envelope and reseed a stale console fixture (bench-store-fixture.ts)",
            "then, when it opens none, refresh the bench IP allowlist and accept the current Terms",
            org_line,
            "elevate the session through the reauth mail (deploy-bench-%s child)" % region,
            "run the portal store setup with the PRF virtual authenticator (bench-store-setup.ts) and seed the console fixture",
            "write the recovery code to %s (bws_env store-from-env)" % entry,
            "record the org and store in %s" % state_path(region, directory),
        ):
            log.info("dry run: would %s" % line)
        log.success("dry run: nothing was written")
        return 0

    clean = _clean_env(env)
    login_bench._step(
        run,
        "Refreshing the bench IP allowlist (bench_access add-current)",
        [sys.executable, "-m", "rediacc_ci.ops.bench_access", "add-current"],
        login_bench._with_ci_path(clean),
    )
    login_bench.accept_terms(account)
    if org_id is None:
        org_id = create_org(account, name)
        log.step("Created org %s %r" % (cut(org_id), name))
    log.step("Elevating the session through the reauth mail")
    login_bench.elevate(account, values[login_bench.EMAIL_ENV], clean, capture, now, region)

    tmp = tempfile.mkdtemp(prefix="bench-store-")
    try:
        out = os.path.join(tmp, "outcome.json")
        log.step("Running the portal store setup for org %s (bench-store-setup.ts)" % cut(org_id))
        seed = values[login_bench.TOTP_SEED_ENV]
        # Setup ends with an authenticator code the browser half derives itself, so no other run on this host may send one meanwhile; the last window it can have used is recorded for the next.
        with login_bench.root_login_lock() as held:
            rc = setup(target.server, org_id, cookie_header(account), seed, out, env)
            held.record(seed, login_bench.window_of(now()) + 1)
        try:
            with open(out, encoding="utf-8") as fh:
                outcome = json.load(fh)
        except (OSError, ValueError):
            outcome = {}
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    if not isinstance(outcome, dict):
        outcome = {}
    code = outcome.get("code")
    if not outcome.get("setupComplete") or not isinstance(code, str) or not code:
        raise LoginError(
            "the store setup for org %s did not complete (exit %d); the store may already exist (the "
            "setup can fail after creating it), and then the next provision skips the org and "
            "creates another" % (cut(org_id), rc)
        )
    behind = write_code(region, code, env, capture)
    store_id = str(outcome.get("storeId") or "")
    write_state(
        region,
        directory,
        {
            "region": region,
            "origin": target.server,
            "orgId": org_id,
            "orgName": name,
            "store": cut(store_id),
            "entry": entry,
            "seeded": bool(outcome.get("seeded")),
            "provisionedAt": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        },
    )
    log.success(
        "store %s of org %s %r opens with %s; recorded in %s"
        % (cut(store_id), cut(org_id), name, entry, state_path(region, directory))
    )
    if not outcome.get("passkeyRemoved"):
        log.error(
            "the setup passkey is still bound to the new store (setup exit %d), and nothing holds it any more: "
            "a key change there now asks for a tap nobody can give" % rc
        )
        return 1
    if not outcome.get("seeded"):
        log.error("the new store was not seeded with the console fixture (setup exit %d)" % rc)
        return 1
    ai = seed_ai(target, env, account=account, code=code, directory=directory)
    log.info("AI provider of the new store: %s" % ai)
    if behind:
        log.error("the new code is stored, but not checked in both stores; do what is said above")
        return 1
    return 0


# ── entry ────────────────────────────────────────────────────────────────


def parse_args(argv: Sequence[str]) -> tuple[str, str, bool]:
    args = list(argv)
    if not args or args[0] not in ("status", "provision"):
        raise LoginError(usage(), rc=2)
    verb, rest = args[0], args[1:]
    region, dry_run = DEFAULT_REGION, False
    while rest:
        arg = rest.pop(0)
        if arg == "--region" and rest:
            region = rest.pop(0)
        elif arg.startswith("--region="):
            region = arg.split("=", 1)[1]
        elif arg == "--dry-run" and verb == "provision":
            dry_run = True
        else:
            raise LoginError("%s (unexpected argument %r)" % (usage(), arg), rc=2)
    login_bench.target_for(region)
    return verb, region, dry_run


def _reexec(argv: Sequence[str], region: str, run: Runner) -> int | None:
    """This entry point under REGION's login profile; None when it is already bound."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    profile = bench_preflight.profile_for(PROFILE_ROLE, region)
    foreign = bench_preflight.foreign_profiles(PROFILE_ROLE, region, bound)
    if foreign:
        raise LoginError(
            "bench_store --region %s refuses to run under %s: that profile binds another bench's "
            "credentials" % (region, ", ".join(foreign)),
            rc=2,
        )
    if profile in bound:
        return None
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
            "rediacc_ci.ops.bench_store",
            *argv,
        ],
        login_bench._with_ci_path(os.environ),
    )


def main(argv: Sequence[str] | None = None, run: Runner = _subprocess_runner) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    try:
        verb, region, dry_run = parse_args(args)
        rebound = _reexec(args, region, run)
        if rebound is not None:
            return rebound
        if verb == "status":
            return status(region, os.environ)
        return provision(region, os.environ, dry_run=dry_run)
    except LoginError as exc:
        log.error(str(exc))
        return exc.rc


if __name__ == "__main__":
    sys.exit(main())
