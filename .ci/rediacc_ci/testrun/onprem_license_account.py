"""The bench side of the on-premise test stack's licence chain: the one test subscription, its token, and the end of its certificates (`testrun/onprem_license.py` is the stack's side).

    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_license_account provision
    PYTHONPATH=.ci python3 -m rediacc_ci.testrun.onprem_license_account revoke

EU BENCH ONLY. Both verbs sign in as the bench login user with the `bench-login-eu` profile, which the run binds itself (`ops.bench_store.sign_in`), and act on one organization, `On-premise test stack`, owned by that user.

PROVISION may be run again at any time:

  1. Finds the organization, or creates it. A person owns one no-charge organization, so a refused create raises the user's allowance to what the user owns (`POST /admin/abuse/users/<id>/extra-free-orgs`) and asks once more.
  2. Gives its subscription the PROFESSIONAL plan (the plan the stack seeds; the stack's own organization takes the plan of the certificate, and COMMUNITY has no web console), two machines, and certificates of one day, which is then also their ceiling.
  3. Mints a token with the single scope `delegation:issue`, for 90 days. The device key makes the account server revoke the earlier one. The token binds to the address of its first use, so a changed address needs a new `provision`.
  4. Writes the token and the subscription id to the secret store as `ONPREM_DELEGATION_TOKEN` and `ONPREM_DELEGATION_SUBSCRIPTION_ID` (`bws_env store-from-env --create`). The values ride the writer's environment: they are never printed, on argv, or in a file. `scripts/ops/bws-map-refresh.py` then records the two names in the map.

REVOKE ends every active certificate of that subscription, which the next `onprem_stack up` needs: the bench admits one active certificate per subscription, counts an expired one as active, and every stack brings a new key. It touches no other subscription.
"""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Callable, Mapping, Sequence
from typing import Protocol

from rediacc_ci import log
from rediacc_ci.core import bws_env
from rediacc_ci.ops import bench_preflight, bench_store, login_bench
from rediacc_ci.ops.login_bench import LoginError
from rediacc_ci.testrun import onprem_license

SELF = "rediacc_ci.testrun.onprem_license_account"
REGION = "eu"
API = "/account/api/v1"
ORG_NAME = "On-premise test stack"
PLAN = {
    "planCode": "PROFESSIONAL",
    "maxActivations": 2,
    "delegationCertDefaultDays": onprem_license.VALID_DAYS,
}
SCOPES = ["delegation:issue"]
DEVICE_KEY = "onprem-test-stack"
DAYS = 90
NEW_BEARER_ENV = "ONPREM_DELEGATION_TOKEN_NEW"
NEW_SUBSCRIPTION_ENV = "ONPREM_DELEGATION_SUBSCRIPTION_ID_NEW"
VERBS = ("provision", "revoke")
USAGE = "usage: PYTHONPATH=.ci python3 -m %s provision | revoke" % SELF

Capture = Callable[[Sequence[str], Mapping[str, str]], tuple[int, str]]


class Session(login_bench.Poster, Protocol):
    """A signed-in session that can also PUT, as `login_bench.AccountApi` is."""

    def _call(self, method: str, route: str, payload: str | None) -> tuple[int, dict]: ...


def _expect(what: str, answer: tuple[int, dict], *good: int) -> dict:
    status, body = answer
    if status not in good:
        raise LoginError(
            "%s answered HTTP %d: %s" % (what, status, body.get("error") or "no reason given")
        )
    return body


def _text(body: dict, field: str, what: str) -> str:
    value = body.get(field)
    if not isinstance(value, str) or not value:
        raise LoginError("%s answered no %s" % (what, field))
    return value


def find_org(account: login_bench.Poster) -> str | None:
    for org in bench_store.list_orgs(account):
        if org.get("name") == ORG_NAME and org.get("role") == "owner":
            return str(org["id"])
    return None


def create_org(account: login_bench.Poster, elevate: Callable[[], None]) -> str:
    route = API + "/portal/org/create"
    status, body = account.post(route, {"name": ORG_NAME})
    if (
        status == 409
        and body.get("code") == "FREE_ORG_LIMIT"
        and isinstance(body.get("owned"), int)
    ):
        user = _expect("GET /portal/me", account.get(API + "/portal/me"), 200).get("user") or {}
        user_id = _text(user, "id", "GET /portal/me")
        elevate()
        # The allowance is one plus this count, so the count of those owned leaves room for exactly one more.
        allowance = "%s/admin/abuse/users/%s/extra-free-orgs" % (API, user_id)
        _expect("raising the allowance", account.post(allowance, {"count": body["owned"]}), 200)
        status, body = account.post(route, {"name": ORG_NAME})
    return _text(_expect("POST /portal/org/create", (status, body), 200, 201), "id", "the create")


def subscription_of(account: login_bench.Poster) -> str:
    what = "GET /portal/subscription"
    return _text(_expect(what, account.get(API + "/portal/subscription"), 200), "id", what)


def store(bearer: str, subscription: str, env: Mapping[str, str], capture: Capture) -> None:
    child = login_bench._with_ci_path(login_bench.base_env(env))
    child[NEW_BEARER_ENV], child[NEW_SUBSCRIPTION_ENV] = bearer, subscription
    rc, out = capture(
        [
            sys.executable,
            "-m",
            "rediacc_ci.core.bws_env",
            "store-from-env",
            "--create",
            "%s > %s" % (onprem_license.BEARER_ENTRY, NEW_BEARER_ENV),
            "%s > %s" % (onprem_license.SUBSCRIPTION_ENTRY, NEW_SUBSCRIPTION_ENV),
        ],
        child,
    )
    if out:
        print(out.rstrip("\n"))
    note = bws_env.stored_note(rc)
    if note:
        raise LoginError("the token is stored; do not run provision again. %s" % note)
    if note is None:
        after = (
            "Wait until Bitwarden answers and start the stack: when it holds the new token, that one works. "
            "Run provision again only when the token is refused, since that revokes the present one"
            if rc == bws_env.UNKNOWN_RC
            else "Run provision again, which replaces the token"
        )
        raise LoginError("writing the token failed: %s. %s" % (bws_env.unstored_note(rc), after))


def provision(
    account: Session,
    env: Mapping[str, str],
    elevate: Callable[[], None],
    capture: Capture = login_bench._subprocess_capture,
) -> None:
    org_id = find_org(account)
    if org_id is None:
        log.step("Creating the organization %r" % ORG_NAME)
        org_id = create_org(account, elevate)
    bench_store.bind_org(account, org_id)
    subscription = subscription_of(account)
    # After the switch, which opens a new session: elevation belongs to the session that proved it.
    elevate()
    route = "%s/admin/subscriptions/%s" % (API, subscription)
    _expect("PUT /admin/subscriptions", account._call("PUT", route, json.dumps(PLAN)), 200)
    minted = account.post(
        API + "/api-tokens",
        {
            "subscriptionId": subscription,
            "name": "on-premise test stack",
            "scopes": SCOPES,
            "deviceKey": DEVICE_KEY,
            "expiresInDays": DAYS,
        },
    )
    bearer = _text(_expect("POST /api-tokens", minted, 200, 201), "token", "POST /api-tokens")
    store(bearer, subscription, env, capture)
    log.success(
        "subscription %s is ready; record the two names with `python3 scripts/ops/bws-map-refresh.py`"
        % subscription
    )


def revoke(account: login_bench.Poster) -> list[str]:
    """The ids of the certificates this call ended."""
    org_id = find_org(account)
    if org_id is None:
        raise LoginError("the bench has no organization %r; run provision first" % ORG_NAME)
    bench_store.bind_org(account, org_id)
    subscription = subscription_of(account)
    base = API + "/portal/delegation-certs"
    listed = account.get("%s?subscriptionId=%s&status=active" % (base, subscription))
    items = _expect("GET /portal/delegation-certs", listed, 200).get("items") or []
    ended = []
    for item in items:
        cert_id = _text(item, "id", "GET /portal/delegation-certs")
        _expect("the revoke of " + cert_id, account.post("%s/%s/revoke" % (base, cert_id)), 200)
        ended.append(cert_id)
    return ended


def login_env() -> dict[str, str]:
    """This environment with the bench login bound. What an outer profile bound is dropped first, since `hydrate` never replaces a name that is set and another bench's login would win."""
    clean = login_bench.base_env(os.environ)
    clean.pop(bws_env.PROFILES_ENV, None)
    profile = bench_preflight.profile_for(bench_store.PROFILE_ROLE, REGION)
    try:
        return bws_env.hydrate([profile], env=clean)[0]
    except bws_env.RefusalError as exc:
        raise LoginError(" ".join(line.strip() for line in exc.lines), rc=2) from None


def main(argv: Sequence[str] | None = None, bind: Callable[[], dict[str, str]] = login_env) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args in (["-h"], ["--help"]):
        print((__doc__ or "").strip())
        return 0
    if len(args) != 1 or args[0] not in VERBS:
        print(USAGE, file=sys.stderr)
        return 2
    try:
        env = bind()
        values = login_bench.read_values(env, REGION)
        account = login_bench.AccountApi(login_bench.target_for(REGION).server)
        bench_store.sign_in(account, values)
        if args[0] == "revoke":
            ended = revoke(account)
            log.success("revoked: %s" % (", ".join(ended) or "nothing was active"))
            return 0

        def elevate() -> None:
            email = values[login_bench.EMAIL_ENV]
            login_bench.elevate(account, email, env, login_bench._subprocess_capture, region=REGION)

        provision(account, env, elevate)
    except LoginError as exc:
        log.error(str(exc))
        return exc.rc
    return 0


if __name__ == "__main__":
    sys.exit(main())
