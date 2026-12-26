"""Mint the short-lived OpenBao token pull-request jobs read pr-safe secrets with, and store it as the repository secret BAO_PR_TOKEN.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_pr_token

Run by `.github/workflows/ops-bao-pr-token.yml` on main, by dispatch until the rediacc-ci-cd App holds Secrets read and write and every 30 minutes after (worklist #c15040a7, agent/plans/PLAN-openbao-migration.md OB4). Pull-request jobs never get `id-token: write` (PLAN-pr-path-ephemeral-credentials.md D2), so they cannot log in to OpenBao themselves; this job logs in with its own GitHub OIDC token as the JWT role `pr-minter` on the `gha` mount, creates an orphan, non-renewable token on the token role `pr-safe` (policy: read `ci/data/pr-safe/*` only), writes it with `gh secret set BAO_PR_TOKEN`, and revokes its own login token.

ENVIRONMENT (all set by the workflow step):
  ACTIONS_ID_TOKEN_REQUEST_URL / _TOKEN  set by the runner only under `permissions: id-token: write`.
  GH_TOKEN                               a GitHub App installation token holding `secrets: write` on the repository.
  GH_REPO                                owner/name of the repository the secret is written to.
  BAO_ADDR                               default https://bao.rediacc.io; the OIDC audience is that same URL.
  BAO_ROLE, BAO_TOKEN_ROLE               default `pr-minter` and `pr-safe`.
  BAO_TTL_SECONDS                        default 7200.

LIFETIME. A 2 h token minted every 30 minutes leaves at least 90 minutes on a token read at the start of a job even when one scheduled run is skipped. The live `pr-safe` role capped tokens at 1 h when this was written, and the lead raised its max TTL to 2 h (decision 2026-12-08, recorded on the plan's OB4 box). OpenBao silently clamps a requested TTL to the role's max, so a granted `lease_duration` under the requested TTL is a refusal here (exit 1, no secret written): a 1 h token stored as if it were a 2 h one dies inside pull-request jobs.

NO VALUE IN ARGV OR LOGS. The OIDC JWT, the login token and the minted token are each masked (`::add-mask::`) the moment they exist; the minted token reaches `gh` on stdin; error messages name the step and the HTTP status, never a body.

Locally, with no OIDC request URL, the run refuses before any network call (exit 2): only the workflow can log in as `pr-minter`.

Exit 0 written, 1 a refusal from OpenBao or GitHub (a 4xx, a clamped TTL, `gh` failing), 2 wiring (no OIDC grant, a malformed reply) or an outage that outlived the retries (1, 2, 4, 8 s on a connection error, 429 or 5xx).
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.parse
from typing import TYPE_CHECKING, Any

from rediacc_ci.core import https
from rediacc_ci.well_known import BAO_ORIGIN

if TYPE_CHECKING:
    from collections.abc import Callable

DEFAULT_ADDR = BAO_ORIGIN
JWT_MOUNT = "gha"
TARGET_NAME = "BAO_PR_TOKEN"
DELAYS = (1.0, 2.0, 4.0, 8.0)


class MintError(Exception):
    """A step failed. `code` is the exit code: 1 refusal, 2 wiring or outage."""

    def __init__(self, message: str, code: int) -> None:
        super().__init__(message)
        self.code = code


def mask(value: str, out: Any = None) -> None:
    """Register a value with the runner's log masker before anything can print it."""
    print("::add-mask::" + value, file=out or sys.stdout, flush=True)


def _transient(exc: Exception) -> bool:
    if isinstance(exc, urllib.error.HTTPError):
        return exc.code == 429 or exc.code >= 500
    return isinstance(exc, (urllib.error.URLError, TimeoutError, ConnectionError))


def call(
    method: str,
    url: str,
    *,
    body: dict | None = None,
    headers: dict | None = None,
    what: str,
    opener: Callable[..., Any] = https.urlopen,
    sleep: Callable[[float], None] = time.sleep,
) -> dict:
    """One JSON request with retry on transient failures. Raises MintError naming `what`, never a body or a header."""
    data = json.dumps(body).encode("utf-8") if body is not None else None
    hdrs = {"Accept": "application/json", **(headers or {})}
    if data is not None:
        hdrs["Content-Type"] = "application/json"
    try:
        req = https.build_request(url, data=data, headers=hdrs, method=method)
    except urllib.error.URLError:
        raise MintError("%s: the URL scheme is refused (https only)" % what, 2) from None
    for attempt in range(len(DELAYS) + 1):
        try:
            with opener(req, timeout=20) as resp:
                raw = resp.read()
        except (urllib.error.URLError, TimeoutError, ConnectionError) as exc:
            if isinstance(exc, urllib.error.HTTPError):
                exc.close()
            if _transient(exc) and attempt < len(DELAYS):
                sleep(DELAYS[attempt])
                continue
            if isinstance(exc, urllib.error.HTTPError):
                raise MintError(
                    "%s failed: HTTP %d" % (what, exc.code), 2 if _transient(exc) else 1
                ) from None
            raise MintError("%s failed: %s" % (what, type(exc).__name__), 2) from None
        try:
            doc = json.loads(raw.decode("utf-8")) if raw else {}
        except ValueError:
            raise MintError("%s returned a reply that is not JSON" % what, 2) from None
        if not isinstance(doc, dict):
            raise MintError("%s returned JSON that is not an object" % what, 2)
        return doc
    raise MintError("%s: retries exhausted" % what, 2)


def _auth_field(doc: dict, key: str) -> Any:
    auth = doc.get("auth")
    return auth.get(key) if isinstance(auth, dict) else None


def mint(
    env: dict,
    *,
    http: Callable[..., dict] = call,
    run: Callable[..., Any] = subprocess.run,
    out: Any = None,
) -> str:
    """Log in, create the token, write the secret, revoke the login token. Returns the summary line."""
    out = out or sys.stdout
    req_url = env.get("ACTIONS_ID_TOKEN_REQUEST_URL", "")
    req_token = env.get("ACTIONS_ID_TOKEN_REQUEST_TOKEN", "")
    if not req_url or not req_token:
        raise MintError("no OIDC request URL: the job needs `permissions: id-token: write`", 2)
    repo = env.get("GH_REPO", "")
    if not repo or not env.get("GH_TOKEN"):
        raise MintError("GH_REPO and GH_TOKEN (an App token with secrets: write) are required", 2)
    addr = (env.get("BAO_ADDR") or DEFAULT_ADDR).rstrip("/")
    role = env.get("BAO_ROLE") or "pr-minter"
    token_role = env.get("BAO_TOKEN_ROLE") or "pr-safe"
    try:
        ttl = int(env.get("BAO_TTL_SECONDS") or 7200)
    except ValueError:
        raise MintError("BAO_TTL_SECONDS is not an integer", 2) from None

    sep = "&" if "?" in req_url else "?"
    oidc_url = req_url + sep + "audience=" + urllib.parse.quote(addr, safe="")
    jwt = http(
        "GET", oidc_url, headers={"Authorization": "Bearer " + req_token}, what="GitHub OIDC token"
    ).get("value")
    if not isinstance(jwt, str) or not jwt:
        raise MintError("GitHub returned no OIDC token", 2)
    mask(jwt, out)

    login = http(
        "POST",
        "%s/v1/auth/%s/login" % (addr, JWT_MOUNT),
        body={"role": role, "jwt": jwt},
        what="OpenBao login as " + role,
    )
    minter = _auth_field(login, "client_token")
    if not isinstance(minter, str) or not minter:
        raise MintError("OpenBao login returned no client token", 2)
    mask(minter, out)
    auth = {"X-Vault-Token": minter}

    try:
        made = http(
            "POST",
            "%s/v1/auth/token/create/%s" % (addr, token_role),
            body={"ttl": "%ds" % ttl},
            headers=auth,
            what="token create on role " + token_role,
        )
        token = _auth_field(made, "client_token")
        if not isinstance(token, str) or not token:
            raise MintError("token create returned no client token", 2)
        mask(token, out)
        granted = _auth_field(made, "lease_duration")
        if not isinstance(granted, int) or granted < ttl:
            raise MintError(
                "role %s granted %s s, under the %d s requested: raise the role's token_max_ttl; a shorter token dies inside pull-request jobs"
                % (token_role, granted, ttl),
                1,
            )
        done = run(
            ["gh", "secret", "set", TARGET_NAME, "--repo", repo],
            input=token.encode("utf-8"),
            stdout=subprocess.DEVNULL,
            check=False,
        )
        if done.returncode != 0:
            raise MintError("gh secret set %s exited %d" % (TARGET_NAME, done.returncode), 1)
        return "%s written: role %s, %d s" % (TARGET_NAME, token_role, granted)
    finally:
        try:
            http(
                "POST",
                "%s/v1/auth/token/revoke-self" % addr,
                headers=auth,
                what="revoke the minter's login token",
            )
        except MintError as exc:
            print("::warning::%s (the login token expires on its own)" % exc, file=out, flush=True)


def main() -> int:
    try:
        print(mint(dict(os.environ)), flush=True)
    except MintError as exc:
        print("::error::%s" % exc, flush=True)
        return exc.code
    return 0


if __name__ == "__main__":
    sys.exit(main())
