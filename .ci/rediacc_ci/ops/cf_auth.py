"""Port of `scripts/ops/lib/cf-auth.sh` (229 lines): Cloudflare authentication for the bench and backup operator scripts.

WHO USES IT: `backup_d1`, `reset_bench` and `deploy_bench` in this package. The bash library was sourced by exactly those three scripts, and `resolve_aws_auth` / the `--aws` half of `self_destruct_credentials` had no caller at all, so they are ported (the operator may still export the AWS admin pair) but nothing passes `delete_aws` today.

WHAT IT DOES. `resolve()` picks a Cloudflare credential: a ready scoped token in `CF_MANAGEMENT_TOKEN`, or the Global API Key pair `CF_GLOBAL_API_KEY` + `CF_EMAIL` from which it mints a scoped management token, or an interactive prompt for either. `self_destruct()` deletes that token at the end of a run so a deploy leaves no stale tokens in the account.

THE CURL CALLS ARE KEPT AS `curl -s -X <METHOD> <url> -H ...` SUBPROCESSES, with the request the bash built, so the differential compares the recorded call sequence of both sides against one fake `curl`. The credential headers (the token, or the Global API Key and its email) are the one difference: they reach curl as a `-K -` config on its stdin (`rediacc_ci.core.curl_stdin`), never on its argv, where the bash put them in `ps` for every request (worklist #a2d19f74).

RULE T: WHERE THIS DELIBERATELY DIFFERS FROM THE BASH, each one pinned by a test that fails on the bash behaviour (`tests/test_ops_cf_auth.py`).

  1. A FAILED TOKEN MINT NOW SAYS WHY, AND SAYS IT AT ALL. `CF_MANAGEMENT_TOKEN=$(_create_management_token)` under `set -e` ends the script on the substitution's own status, so when the user lookup returned nothing (a wrong key, a revoked email) the `log_error "Failed to create management token"` below it was unreachable and the operator got a silent exit 1. Here every failing step raises `CfAuthError` carrying Cloudflare's own `errors[].message`.
  2. AN EMPTY TOKEN IS REFUSED. Choosing option 2 and pressing Enter left `CF_AUTH_HEADERS=(-H "Authorization: Bearer ")` non-empty, so the "credentials are required" check passed and the first API call failed later with an authentication error naming nothing.
  3. SELF-DESTRUCT REPORTS THE DELETE'S OUTCOME. The bash sent the DELETE to /dev/null and logged "deleted (self-destruct)" whatever Cloudflare answered, and its callers wrapped the whole function in `2>/dev/null || true` so even the warnings vanished. A management token that stays alive after a run is exactly what the operator needs to hear about. The result is checked (`success` in the body) and any failure is a warning on stderr; it still never changes the exit status of the run.
  4. SELF-DESTRUCT RUNS ONCE. The bash trap was installed for EXIT, INT and TERM, so an interrupt ran the handler and then the EXIT trap ran it again, the second pass failing on a token that no longer existed. `Auth.destroyed` makes the second call a no-op.
  7. THE MINTED TOKEN CARRIES R2 STORAGE WRITE. The bash policy had no R2 group, so a bench deploy that minted its own token died at the bucket preflight (`wrangler r2 bucket list` -> Cloudflare API error, run live 2026-10-01), and the same token could not list or create the bucket `deploy-bench-eu` is meant to guarantee.
  6. A MINTED TOKEN IS AWAITED BEFORE ITS FIRST USE (`await_propagation`), BY PROBING, NOT BY SLEEPING. the retired bash deploy script carried a hand-written `sleep 5` for this; the retired reset script had none and failed every real run with `Authentication error` on its first D1 query (2026-10-01, twice, then reproduced in isolation: refused at 0 s, accepted at 6 s). A fixed 8 s replaced both and was itself a guess: measured 2026-10-07 over three mints, `/user/tokens/verify` accepts a new token at 0.3 s, Workers Scripts list at 1.2-1.4 s and D1 list/query at 2.0-4.4 s, and one accepted D1 request can be followed by another refusal. The wait now sends read-only GET probes, one per slow service the minted policies grant, until each has been accepted twice in a row, bounded at 60 s with a `CfAuthError` naming the service and Cloudflare's last error codes. Only a token minted here is awaited.
  8. A SPEND-GUARD SCRIPT MINTS ITS OWN NARROW TOKEN (`resolve_scoped`), NOT A WIDER `auto-rotation-management` (agent/plans/PLAN-cloudflare-spend-guard.md design item 3). `SCOPED_GROUPS` names, per caller, the account-scoped groups it needs; the names are resolved to ids from `/user/tokens/permission_groups` at mint time rather than hard-coded, and the token carries those plus the user-scoped API Tokens pair its self-destruct needs, nothing else. Pinned by `tests/test_ops_cf_auth.py`.
  5. MORE THAN FIFTY ZONES ARE NOT SILENTLY DROPPED. `zones?per_page=50` read the first page only, so a token minted for an account with fifty-one zones lacked Workers Routes Write on the last one. The first request is byte-identical to the bash; further pages are fetched only when `result_info.total_pages` says there are some.
"""

from __future__ import annotations

import dataclasses
import getpass
import json
import os
import subprocess
import sys
import time
import typing

from rediacc_ci import log
from rediacc_ci.core import awscli, curl_stdin
from rediacc_ci.well_known import CF_API_BASE as WK_CF_API_BASE

CF_API_BASE = WK_CF_API_BASE
DEFAULT_ACCOUNT_ID = "fa51e4a18d553c30e1633288e9733d04"
# A new token answers `Authentication error [code: 10000]` for a few seconds, per service: measured 2026-10-07 over three mints, verify at 0.3 s, Workers Scripts at 1.2-1.4 s, D1 at 2.0-4.4 s.
# So readiness is probed, not slept: each slow service the token grants must accept `READY_CONSECUTIVE` GET probes in a row (propagation is per edge node, so one success does not promise the next), within `READY_DEADLINE_S`.
READY_DEADLINE_S = 60.0
READY_CONSECUTIVE = 2
READY_INTERVAL_S = 1.0
VERIFY_PROBE = ("verify", "/user/tokens/verify")
# Account-scoped permission group id -> (service name, read-only path template). Only services measured to lag behind verify are probed; a group absent here needs no probe beyond verify.
READY_PROBES = {
    # D1 Write, D1 Read
    "09b2857d1c31407795e75e3fed8617a1": ("D1", "/accounts/%s/d1/database?per_page=1"),
    "192192df92ee43ac90f2aeeffce67e35": ("D1", "/accounts/%s/d1/database?per_page=1"),
    # Workers Scripts Write, Workers Scripts Read
    "e086da7e2179491d91ee5f35b3ca210a": ("Workers Scripts", "/accounts/%s/workers/scripts"),
    "1a71c399035b4950a1bd1466bbe4f420": ("Workers Scripts", "/accounts/%s/workers/scripts"),
}
MINTED_NAME = "auto-rotation-management"

# Account-scoped permission groups: Account API Tokens Read + Write, Turnstile Sites Write, Workers Scripts Read + Write, D1 Write, Workers R2 Storage Write, Workers Observability Read.
ACCOUNT_PERMISSION_GROUPS = (
    "eb56a6953c034b9d97dd838155666f06",
    "5bc3f8b21c554832afc660159ab75fa4",
    "755c05aa014b4f9ab263aa80b8167bd8",
    "1a71c399035b4950a1bd1466bbe4f420",
    "e086da7e2179491d91ee5f35b3ca210a",
    "09b2857d1c31407795e75e3fed8617a1",
    # Workers R2 Storage Write: `wrangler r2 bucket list|create`, which `bench_preflight buckets` runs. The bash token lacked it.
    "bf7481a1826f439697cb59a20b22293e",
    # Workers Observability Read: the post-deploy `rotation check --for=bench` lists the otlp-bench Workers export destinations' jobStatus (scripts/rotation/commands/check.ts checkOtelDestinations). Without it the check reports could-not-check and the secret push is refused.
    "66c1ed49f4ed46098b75696a6d4ee3c9",
)
# Zone-scoped: Workers Routes Write, DNS Read (wrangler validates a custom domain's DNS before deploying).
ZONE_PERMISSION_GROUPS = (
    "28f4b596e7d643029c524985477ae49a",
    "82e64a83756745bbbb1c9c2701bf816b",
)
# User-scoped: API Tokens Read + Write (list permission groups, self-destruct).
USER_PERMISSION_GROUPS = (
    "0cc3a61731504c89b99ec1be78b77aa0",
    "686d18d5ac6c441c867cbf6771e58a0a",
)


# Account-scoped permission group NAMES per spend-guard caller (agent/plans/PLAN-cloudflare-spend-guard.md design item 3), resolved to ids by `permission_group_ids`. Names read live 2026-10-23 from /user/tokens/permission_groups, each with scope `com.cloudflare.api.account`.
SCOPED_GROUPS = {
    # T1: POST/PUT/DELETE .../alerting/v3/policies (the API docs accept Notifications Write or Account Settings Write).
    "cf-notifications": ("Notifications Write",),
    # T3: `wrangler r2 bucket lifecycle add|list`.
    "r2-lifecycle": ("Workers R2 Storage Write",),
    # `backup_d1`: `wrangler d1 export --remote` of the account databases.
    "backup-d1": ("D1 Write",),
    # `backup_d1.export_sealed` (PLAN-d1-recovery-readiness Design 4): object write on d1-exports-{eu,us,asia} only, a per-bucket R2 token of the deploy profile (`cf-job-d1-export-write`); the token is created by box DR4, not here.
    "d1-export-write": ("Workers R2 Storage Write",),
    # `ops/d1_recover.py` (Design 6): object read on the same three buckets only (`cf-job-d1-export-read`), bound to the `d1-recover` profile alone.
    "d1-recover": ("Workers R2 Storage Read",),
    # `cf_ai_gateway`: create, read and update the AI gateways, nothing else (the dashboard calls it AI Gateway Edit).
    "ai-gateway": ("AI Gateway Write",),
    # T4: POST .../workers/observability/telemetry/query names Workers Observability Write.
    "observability-volume": ("Workers Observability Write",),
    # T6: the GraphQL Analytics datasets (R2, D1, Workers invocations) take Account Analytics Read; the telemetry query fallback takes Workers Observability Write.
    "cf-usage-report": (
        "Account Analytics Read",
        "Workers Observability Write",
        "Workers Containers Read",
    ),
    # `mirror_config_store`: `wrangler d1 execute|time-travel info` on both account databases, `wrangler r2 object get|put` on the config buckets, and the Workers secrets list (names only) for the CONFIG_SERVER_KEY presence check.
    "mirror-config-store": ("D1 Write", "Workers R2 Storage Write", "Workers Scripts Read"),
}
ACCOUNT_SCOPE = "com.cloudflare.api.account"
# Zone-scoped group names per caller, for the callers whose work is on one zone (`create_scoped_token(..., zone_id=...)`). Name read live 2026-10-26 from /user/tokens/permission_groups, scope `com.cloudflare.api.account.zone`; the Rulesets API lists it among the permissions that update a zone ruleset rule.
ZONE_SCOPE = "com.cloudflare.api.account.zone"
ZONE_SCOPED_GROUPS = {
    # `bench_access`: the zone's http_request_firewall_custom ruleset (the bench IP allowlist rule).
    "bench-access": ("Zone WAF Write",),
}
# Group name -> (service, read-only path template) a scoped token is awaited on, beside verify. Only GETs measured to answer on this account are listed; a group absent here is awaited on verify alone.
SCOPED_PROBES = {
    "Notifications Write": ("Notifications", "/accounts/%s/alerting/v3/policies"),
    "Workers R2 Storage Write": ("R2", "/accounts/%s/r2/buckets?per_page=1"),
}


class CfAuthError(Exception):
    """A credential could not be resolved; the message is what the operator sees."""


BREAK_GLASS_VALUE = "1"


def _require_break_glass(what: str) -> None:
    """The Global API Key fallbacks run only under `CF_BREAK_GLASS=1` (PLAN-cf-token-hardening C); anything else, `true` included, refuses. Mirrors `credentials.ts`."""
    if os.environ.get("CF_BREAK_GLASS") != BREAK_GLASS_VALUE:
        raise CfAuthError(
            "%s needs the Global API Key, which is break-glass only: bind CF_JOB_TOKEN (the cf-job slug for this purpose) or CF_MANAGEMENT_TOKEN, or set CF_BREAK_GLASS=1 for one deliberate run"
            % what
        )


@dataclasses.dataclass
class Auth:
    """The resolved Cloudflare credential. `token` is always a scoped bearer token once `resolve` returns."""

    token: str
    created: bool = False
    # True for a long-lived token read from `CF_JOB_TOKEN`: `self_destruct` never deletes it.
    stored: bool = False
    destroyed: bool = False
    # The policies a token minted here carries; `await_propagation` chooses its probes from them.
    policies: list[dict] = dataclasses.field(default_factory=list)
    # Extra (service, path) GET probes a scoped mint is awaited on, after the ones `ready_probes` derives from `policies`.
    probes: list[tuple[str, str]] = dataclasses.field(default_factory=list)

    @property
    def headers(self) -> list[str]:
        """The curl arguments that authenticate a request."""
        return ["-H", "Authorization: Bearer %s" % self.token]


def curl_json(
    method: str,
    url: str,
    headers: list[str],
    body: str | None = None,
    flags: str = "-s",
    content_type: bool = True,
) -> dict:
    """Run `curl <flags> -X <method>` and return the decoded JSON object; raise CfAuthError on a non-JSON answer."""
    argv = ["curl", flags, "-X", method, url, *headers]
    if content_type:
        argv += ["-H", "Content-Type: application/json"]
    if body is not None:
        argv += ["-d", body]
    argv, config = curl_stdin.stdin_headers(argv)
    proc = subprocess.run(argv, input=config, capture_output=True, text=True, check=False)
    try:
        decoded = json.loads(proc.stdout)
    except ValueError:
        raise CfAuthError(
            "%s %s did not return JSON (curl exit %d)" % (method, url, proc.returncode)
        ) from None
    if not isinstance(decoded, dict):
        raise CfAuthError("%s %s returned a non-object JSON body" % (method, url))
    return decoded


def _errors(body: dict) -> str:
    """Cloudflare's own error text from a response body, or a placeholder when it sent none."""
    errors = body.get("errors")
    if isinstance(errors, list) and errors:
        return "; ".join(
            str(e.get("message", e)) if isinstance(e, dict) else str(e) for e in errors
        )
    return "no error detail in the response"


def _global_headers(global_key: str, email: str) -> list[str]:
    return ["-H", "X-Auth-Key: %s" % global_key, "-H", "X-Auth-Email: %s" % email]


def _zone_ids(headers: list[str], account_id: str) -> list[str]:
    ids: list[str] = []
    page = 1
    while True:
        url = "%s/zones?account.id=%s&per_page=50" % (CF_API_BASE, account_id)
        if page > 1:
            url += "&page=%d" % page
        body = curl_json("GET", url, headers)
        result = body.get("result")
        if not isinstance(result, list):
            raise CfAuthError("listing zones failed: %s" % _errors(body))
        ids += [z["id"] for z in result if isinstance(z, dict) and "id" in z]
        info = body.get("result_info")
        total = info.get("total_pages", 1) if isinstance(info, dict) else 1
        if not isinstance(total, int) or page >= total:
            return ids
        page += 1


def token_policies(account_id: str, user_id: str, zone_ids: list[str]) -> list[dict]:
    """The policy list for the management token: account, then (when any zone exists) zones, then user.

    Cloudflare rejects a policy with an empty `resources` map (400 invalid_request), so the zone policy is omitted outright for an account with no zones.
    """
    policies: list[dict] = [
        {
            "effect": "allow",
            "resources": {"com.cloudflare.api.account.%s" % account_id: "*"},
            "permission_groups": [{"id": g} for g in ACCOUNT_PERMISSION_GROUPS],
        }
    ]
    if zone_ids:
        policies.append(
            {
                "effect": "allow",
                "resources": {"com.cloudflare.api.account.zone.%s" % z: "*" for z in zone_ids},
                "permission_groups": [{"id": g} for g in ZONE_PERMISSION_GROUPS],
            }
        )
    policies.append(
        {
            "effect": "allow",
            "resources": {"com.cloudflare.api.user.%s" % user_id: "*"},
            "permission_groups": [{"id": g} for g in USER_PERMISSION_GROUPS],
        }
    )
    return policies


def create_management_token(
    global_key: str, email: str, account_id: str = DEFAULT_ACCOUNT_ID
) -> tuple[str, list[dict]]:
    """Mint a scoped management token from the Global API Key; return its value and the policies it carries, or raise CfAuthError naming the failing step."""
    headers = _global_headers(global_key, email)
    user = curl_json("GET", "%s/user" % CF_API_BASE, headers)
    result = user.get("result")
    user_id = result.get("id") if isinstance(result, dict) else None
    if not user_id:
        raise CfAuthError(
            "Cloudflare did not accept the Global API Key for %s: %s" % (email, _errors(user))
        )
    zone_ids = _zone_ids(headers, account_id)
    policies = token_policies(account_id, user_id, zone_ids)
    payload = {"name": MINTED_NAME, "policies": policies}
    created = curl_json("POST", "%s/user/tokens" % CF_API_BASE, headers, json.dumps(payload))
    result = created.get("result")
    value = result.get("value") if isinstance(result, dict) else None
    if not value:
        raise CfAuthError("creating the management token failed: %s" % _errors(created))
    return str(value), policies


def permission_group_ids(
    headers: list[str], names: typing.Iterable[str], scope: str = ACCOUNT_SCOPE
) -> list[str]:
    """The permission group id of `scope` (account by default) for each of `names`, in order; CfAuthError naming every name Cloudflare does not list exactly once."""
    body = curl_json("GET", "%s/user/tokens/permission_groups" % CF_API_BASE, headers)
    result = body.get("result")
    if not isinstance(result, list):
        raise CfAuthError("listing permission groups failed: %s" % _errors(body))
    found: dict[str, list[str]] = {}
    for group in result:
        if not isinstance(group, dict) or scope not in (group.get("scopes") or []):
            continue
        found.setdefault(str(group.get("name")), []).append(str(group.get("id")))
    ids, bad = [], []
    for name in names:
        hits = found.get(name, [])
        if len(hits) == 1:
            ids.append(hits[0])
        else:
            kind = "account" if scope == ACCOUNT_SCOPE else "zone"
            bad.append("%s (%d %s-scoped matches)" % (name, len(hits), kind))
    if bad:
        raise CfAuthError("permission groups not resolvable by name: %s" % ", ".join(bad))
    return ids


def create_scoped_token(
    global_key: str,
    email: str,
    purpose: str,
    account_id: str = DEFAULT_ACCOUNT_ID,
    zone_id: str | None = None,
) -> Auth:
    """Mint a token carrying only the `SCOPED_GROUPS[purpose]` groups on `account_id` and the `ZONE_SCOPED_GROUPS[purpose]` groups on `zone_id`, plus the user-scoped API Tokens pair its self-destruct needs; CfAuthError naming the failing step."""
    names = SCOPED_GROUPS.get(purpose, ())
    zone_names = ZONE_SCOPED_GROUPS.get(purpose, ())
    if not names and not zone_names:
        raise CfAuthError(
            "no scoped permission set named %r (known: %s)"
            % (purpose, ", ".join(sorted({*SCOPED_GROUPS, *ZONE_SCOPED_GROUPS})))
        )
    if zone_names and not zone_id:
        raise CfAuthError("the %s token is zone-scoped and needs a zone id" % purpose)
    headers = _global_headers(global_key, email)
    user = curl_json("GET", "%s/user" % CF_API_BASE, headers)
    result = user.get("result")
    user_id = result.get("id") if isinstance(result, dict) else None
    if not user_id:
        raise CfAuthError(
            "Cloudflare did not accept the Global API Key for %s: %s" % (email, _errors(user))
        )
    policies: list[dict] = []
    if names:
        policies.append(
            {
                "effect": "allow",
                "resources": {"%s.%s" % (ACCOUNT_SCOPE, account_id): "*"},
                "permission_groups": [
                    {"id": g} for g in permission_group_ids(headers, names, ACCOUNT_SCOPE)
                ],
            }
        )
    if zone_names:
        policies.append(
            {
                "effect": "allow",
                "resources": {"%s.%s" % (ZONE_SCOPE, zone_id): "*"},
                "permission_groups": [
                    {"id": g} for g in permission_group_ids(headers, zone_names, ZONE_SCOPE)
                ],
            }
        )
    policies.append(
        {
            "effect": "allow",
            "resources": {"com.cloudflare.api.user.%s" % user_id: "*"},
            "permission_groups": [{"id": g} for g in USER_PERMISSION_GROUPS],
        }
    )
    payload = {"name": "auto-scoped-%s" % purpose, "policies": policies}
    created = curl_json("POST", "%s/user/tokens" % CF_API_BASE, headers, json.dumps(payload))
    result = created.get("result")
    value = result.get("value") if isinstance(result, dict) else None
    if not value:
        raise CfAuthError("creating the %s token failed: %s" % (purpose, _errors(created)))
    probes = [
        (SCOPED_PROBES[n][0], SCOPED_PROBES[n][1] % account_id) for n in names if n in SCOPED_PROBES
    ]
    return Auth(token=str(value), created=True, policies=policies, probes=probes)


def create_long_lived_token(
    global_key: str,
    email: str,
    name: str,
    group_names: typing.Iterable[str],
    account_id: str = DEFAULT_ACCOUNT_ID,
) -> tuple[str, str]:
    """Mint a token a Worker keeps (PLAN-console-ai-credits.md AC13): account-owned (`/accounts/<id>/tokens`, so it outlives any one user, like the AI Gateway logs token of 2026-11-26), exactly `group_names` on `account_id` and nothing else, so no user-scoped API Tokens pair and no self-destruct. Return (token id, value); CfAuthError naming the failing step. The caller records the id and passes the value on stdin only."""
    names = tuple(group_names)
    if not names:
        raise CfAuthError("the %s token needs at least one permission group" % name)
    headers = _global_headers(global_key, email)
    policies = [
        {
            "effect": "allow",
            "resources": {"%s.%s" % (ACCOUNT_SCOPE, account_id): "*"},
            "permission_groups": [
                {"id": g} for g in permission_group_ids(headers, names, ACCOUNT_SCOPE)
            ],
        }
    ]
    payload = {"name": name, "policies": policies}
    created = curl_json(
        "POST", "%s/accounts/%s/tokens" % (CF_API_BASE, account_id), headers, json.dumps(payload)
    )
    result = created.get("result")
    token_id = result.get("id") if isinstance(result, dict) else None
    value = result.get("value") if isinstance(result, dict) else None
    if not (token_id and value):
        raise CfAuthError("creating the %s token failed: %s" % (name, _errors(created)))
    return str(token_id), str(value)


def resolve_scoped(
    purpose: str, account_id: str = DEFAULT_ACCOUNT_ID, zone_id: str | None = None
) -> Auth:
    """A token for one spend-guard caller: the stored `CF_JOB_TOKEN` or `CF_MANAGEMENT_TOKEN` as supplied, else one minted from `CF_GLOBAL_API_KEY` + `CF_EMAIL` with `SCOPED_GROUPS[purpose]` only. Never prompts: these run unattended."""
    job = os.environ.get("CF_JOB_TOKEN")
    if job:
        return Auth(token=job, created=False, stored=True)
    token = os.environ.get("CF_MANAGEMENT_TOKEN")
    if token:
        return Auth(token=token)
    global_key = os.environ.get("CF_GLOBAL_API_KEY")
    email = os.environ.get("CF_EMAIL")
    if not (global_key and email):
        raise CfAuthError(
            "Cloudflare authentication credentials are required: set CF_MANAGEMENT_TOKEN or CF_GLOBAL_API_KEY + CF_EMAIL"
        )
    _require_break_glass("the %s token mint" % purpose)
    log.step("Creating a %s token from the Global API Key..." % purpose)
    auth = create_scoped_token(global_key, email, purpose, account_id, zone_id)
    log.info("%s token created (will self-destruct after run)" % purpose)
    return auth


def _mint(global_key: str, email: str, account_id: str) -> Auth:
    _require_break_glass("the management token mint")
    log.step("Creating scoped management token from Global API Key...")
    token, policies = create_management_token(global_key, email, account_id)
    log.info("Management token created (will self-destruct after run)")
    return Auth(token=token, created=True, policies=policies)


def resolve(account_id: str = DEFAULT_ACCOUNT_ID) -> Auth:
    """Resolve Cloudflare authentication from the environment, prompting when no credential is set. A stored `CF_JOB_TOKEN` wins and is never deleted by `self_destruct`."""
    job = os.environ.get("CF_JOB_TOKEN")
    if job:
        return Auth(token=job, created=False, stored=True)
    token = os.environ.get("CF_MANAGEMENT_TOKEN")
    global_key = os.environ.get("CF_GLOBAL_API_KEY")
    email = os.environ.get("CF_EMAIL")
    if token:
        return Auth(token=token)
    if global_key and email:
        return _mint(global_key, email, account_id)
    if not sys.stdin.isatty():
        raise CfAuthError(
            "Cloudflare authentication credentials are required and stdin is not a terminal: set CF_MANAGEMENT_TOKEN or CF_GLOBAL_API_KEY + CF_EMAIL"
        )
    print("Authentication method:")
    print("  1) Global API Key + Email (auto-creates scoped token)")
    print("  2) Scoped API Token (if you have one ready)")
    choice = input("Choose [1/2]: ")
    if choice == "1":
        email = input("Enter email: ")
        global_key = getpass.getpass("Enter Global API Key: ")
        if not email or not global_key:
            raise CfAuthError("Cloudflare authentication credentials are required")
        return _mint(global_key, email, account_id)
    token = getpass.getpass("Enter API Token: ")
    if not token:
        raise CfAuthError("Cloudflare authentication credentials are required")
    return Auth(token=token)


def ready_probes(policies: list[dict]) -> list[tuple[str, str]]:
    """The (service, path) GET probes a token minted with `policies` must pass: verify first, then one per slow service an account policy grants, slowest (D1) first, in `READY_PROBES` order."""
    rank = {probe: i for i, probe in enumerate(dict.fromkeys(READY_PROBES.values()))}
    granted: list[tuple[str, str]] = []
    order: list[int] = []
    for policy in policies:
        if policy.get("effect") != "allow":
            continue
        prefix = "com.cloudflare.api.account."
        accounts = [
            r[len(prefix) :]
            for r in policy.get("resources", {})
            if r.startswith(prefix) and not r.startswith(prefix + "zone.")
        ]
        for group in policy.get("permission_groups", []):
            probe = READY_PROBES.get(group.get("id", "") if isinstance(group, dict) else "")
            if probe is None:
                continue
            for account in accounts:
                entry = (probe[0], probe[1] % account)
                if entry not in granted:
                    granted.append(entry)
                    order.append(rank[probe])
    return [VERIFY_PROBE] + [
        e for _, e in sorted(zip(order, granted, strict=True), key=lambda x: x[0])
    ]


def _error_codes(body: dict) -> list:
    errors = body.get("errors")
    if not isinstance(errors, list):
        return []
    return [e.get("code") if isinstance(e, dict) else e for e in errors]


def await_propagation(
    auth: Auth,
    deadline_s: float | None = None,
    consecutive: int | None = None,
    interval_s: float | None = None,
    sleep: typing.Callable[[float], None] | None = None,
    clock: typing.Callable[[], float] | None = None,
) -> float:
    """Block until every service a token this run minted is granted has accepted it `consecutive` times in a row; return the seconds waited.

    A supplied token needs no wait and returns 0 at once. Every probe is a GET. Past `deadline_s` a `CfAuthError` names the service, the path and Cloudflare's last error codes.
    """
    if not auth.created:
        return 0.0
    # Read at call time, so the module constants stay the one place the bounds are set.
    deadline_s = READY_DEADLINE_S if deadline_s is None else deadline_s
    consecutive = READY_CONSECUTIVE if consecutive is None else consecutive
    interval_s = READY_INTERVAL_S if interval_s is None else interval_s
    sleep = time.sleep if sleep is None else sleep
    clock = time.monotonic if clock is None else clock
    start = clock()
    probes = ready_probes(auth.policies)
    probes += [p for p in auth.probes if p not in probes]
    for service, path in probes:
        url = CF_API_BASE + path
        streak, last = 0, []
        while True:
            try:
                body = curl_json("GET", url, auth.headers, content_type=False)
            except CfAuthError as exc:
                body = {"success": False, "errors": [{"code": str(exc)}]}
            if body.get("success") is True:
                streak += 1
                if streak >= consecutive:
                    break
            else:
                streak, last = 0, _error_codes(body)
            if clock() - start > deadline_s:
                raise CfAuthError(
                    "the minted token was not accepted by %s (GET %s) within %.0f s; last error codes %s"
                    % (service, path.split("?")[0], deadline_s, last)
                )
            sleep(interval_s)
    waited = clock() - start
    log.info("Management token accepted by every service it grants after %.1f s" % waited)
    return waited


def resolve_aws() -> None:
    """Export the AWS admin pair under the names the aws CLI reads."""
    key_id = os.environ.get("AWS_SES_ADMIN_KEY_ID")
    secret = os.environ.get("AWS_SES_ADMIN_SECRET")
    if not key_id or not secret:
        raise CfAuthError("AWS_SES_ADMIN_KEY_ID and AWS_SES_ADMIN_SECRET are required")
    os.environ["AWS_ACCESS_KEY_ID"] = key_id
    os.environ["AWS_SECRET_ACCESS_KEY"] = secret
    os.environ["AWS_DEFAULT_REGION"] = os.environ.get("AWS_SES_ADMIN_REGION") or "eu-central-1"


def require_self_destruct_capable(auth: Auth | None) -> None:
    """Refuse a self-destruct run that has no token to destroy."""
    if auth is None or not auth.token:
        raise CfAuthError(
            "Self-destruct requires Cloudflare authentication\n"
            "Set CF_MANAGEMENT_TOKEN or CF_GLOBAL_API_KEY + CF_EMAIL"
        )


def self_destruct(auth: Auth | None, delete_aws: bool = False) -> None:
    """Delete the credentials this run used, except a stored job token (`Auth.stored`), which is never deleted. Never raises: a failure is a warning, the run's exit status stands."""
    if auth is not None and auth.destroyed:
        return
    log.step("=== Self-destruct: destroying credentials used for this run ===")
    aws_key = os.environ.get("AWS_SES_ADMIN_KEY_ID")
    if delete_aws and aws_key:
        log.step("Deleting AWS admin key: %s" % aws_key)
        try:
            proc = awscli.run(
                [awscli.AWS, "iam", "delete-access-key", "--access-key-id", aws_key],
                capture_output=True,
                text=True,
            )
            status = proc.returncode
        except (OSError, awscli.AwsCliMissingError) as exc:
            # No aws CLI at all used to escape this function as FileNotFoundError, against its "never raises" contract.
            log.warn("aws CLI unavailable: %s" % exc)
            status = 127
        if status != 0:
            log.warn("Failed to delete AWS admin key: %s" % aws_key)
            log.warn(
                "Manually delete it from: https://us-east-1.console.aws.amazon.com/iam/home#/security_credentials"
            )
        else:
            log.info("AWS admin key deleted")
    if auth is None or not auth.token or auth.stored:
        return
    auth.destroyed = True
    log.step("Deleting CF management token...")
    try:
        verify = curl_json("GET", "%s/user/tokens/verify" % CF_API_BASE, auth.headers)
        result = verify.get("result")
        token_id = result.get("id") if isinstance(result, dict) else None
        if not token_id:
            log.warn("Could not determine CF token ID for self-destruct")
            return
        deleted = curl_json("DELETE", "%s/user/tokens/%s" % (CF_API_BASE, token_id), auth.headers)
    except CfAuthError as exc:
        log.warn("CF management token was NOT deleted: %s" % exc)
        return
    if deleted.get("success") is True:
        log.info("CF management token deleted (self-destruct)")
    else:
        log.warn("CF management token was NOT deleted: %s" % _errors(deleted))


def wrangler_env(auth: Auth, account_id: str, scrub_global_key: bool = False) -> dict[str, str]:
    """The environment a wrangler child runs in: token and account id set, optionally without the Global API Key names.

    `CF_API_KEY` is wrangler's own deprecated alias for the Global API Key, so clearing it alongside `CF_GLOBAL_API_KEY` and `CF_EMAIL` stops wrangler warning about a variable the run does not use. The scrub applies to the child only; this process's environment is left alone.
    """
    env = dict(os.environ)
    env["CLOUDFLARE_API_TOKEN"] = auth.token
    env["CLOUDFLARE_ACCOUNT_ID"] = account_id
    # The break-glass switch is for this process's mint only; a child never inherits it.
    env.pop("CF_BREAK_GLASS", None)
    if scrub_global_key:
        for name in ("CF_GLOBAL_API_KEY", "CF_API_KEY", "CF_EMAIL"):
            env.pop(name, None)
    return env
