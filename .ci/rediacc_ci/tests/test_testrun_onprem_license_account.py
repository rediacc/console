"""Tests for `rediacc_ci.testrun.onprem_license_account` against a stand-in of the bench's account API: nothing reaches the bench or the secret store."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.ops import login_bench
from rediacc_ci.testrun import onprem_license
from rediacc_ci.testrun import onprem_license_account as mod

if TYPE_CHECKING:
    from collections.abc import Mapping, Sequence

API = "/account/api/v1"
MINTED = "rdt_minted_value"
SUB = "0b7e0e64-6d2b-4a7e-9a55-1f6f0f5c1a01"
USER = "7a3c0e64-6d2b-4a7e-9a55-1f6f0f5c1a02"


class Account:
    """The bench's portal for one signed-in root user."""

    def __init__(self, *, has_org: bool = False, free_orgs: int = 1) -> None:
        self.org_id: str | None = None
        self.orgs = [{"id": "org-main", "name": "Main", "role": "owner"}]
        if has_org:
            self.orgs.append({"id": "org-stack", "name": mod.ORG_NAME, "role": "owner"})
        self.free_orgs, self.extra = free_orgs, 0
        self.calls: list[tuple[str, str, dict]] = []
        self.active = ["cert-old"]
        self.plan = "COMMUNITY"
        self.elevated = False

    def post(self, route: str, body: dict | None = None) -> tuple[int, dict]:
        return self._call("POST", route, json.dumps(body or {}))

    def get(self, route: str) -> tuple[int, dict]:
        return self._call("GET", route, None)

    def _call(self, method: str, route: str, payload: str | None) -> tuple[int, dict]:
        body = json.loads(payload) if payload else {}
        self.calls.append((method, route, body))
        path = route.removeprefix(API)
        if path.startswith("/admin/") and not self.elevated:
            return 403, {"error": "Re-authentication required"}
        if path == "/portal/org/list":
            return 200, {"organizations": self.orgs}
        if path == "/portal/org/create":
            if self.free_orgs >= 1 + self.extra:
                return 409, {"code": "FREE_ORG_LIMIT", "owned": self.free_orgs, "allowance": 1}
            self.orgs.append({"id": "org-stack", "name": body["name"], "role": "owner"})
            return 201, {"id": "org-stack"}
        if path == "/portal/org/switch":
            # The server opens a new session for the other org, and elevation belongs to the old one.
            self.elevated = False
            return 200, {}
        if path == "/portal/me":
            return 200, {"user": {"id": USER}}
        if path == "/admin/abuse/users/%s/extra-free-orgs" % USER:
            self.extra = body["count"]
            return 200, {}
        if path == "/portal/subscription":
            assert self.org_id == "org-stack"
            return 200, {"id": SUB, "planCode": self.plan}
        if (method, path) == ("PUT", "/admin/subscriptions/" + SUB):
            self.plan = body["planCode"]
            return 200, {"id": SUB}
        if path == "/api-tokens":
            return 201, {"token": MINTED}
        if path.startswith("/portal/delegation-certs?"):
            return 200, {"items": [{"id": c} for c in self.active]}
        if path.endswith("/revoke"):
            self.active.remove(path.split("/")[-2])
            return 200, {"revoked": True}
        raise AssertionError("unexpected call %s %s" % (method, route))


class Store:
    def __init__(self, rc: int = 0) -> None:
        self.rc = rc
        self.wrote: list[tuple[list[str], dict[str, str]]] = []

    def __call__(self, argv: Sequence[str], env: Mapping[str, str]) -> tuple[int, str]:
        self.wrote.append((list(argv), dict(env)))
        return self.rc, "MATCH\n"


def _paths(account: Account) -> list[str]:
    return [route.removeprefix(API) for _m, route, _b in account.calls]


def _body(account: Account, path: str) -> dict:
    return next(b for _m, route, b in account.calls if route == API + path)


def _provision(account: Account, store: Store) -> None:
    mod.provision(account, {}, lambda: setattr(account, "elevated", True), store)


def test_provision_makes_the_org_shapes_its_plan_and_stores_the_token() -> None:
    account, store = Account(), Store()
    _provision(account, store)
    # The root person already owns its one free organization, so the allowance is raised to what it owns, once.
    assert account.extra == 1
    assert _body(account, "/admin/subscriptions/" + SUB) == {
        "planCode": "PROFESSIONAL",
        "maxActivations": 2,
        "delegationCertDefaultDays": 1,
    }
    minted = _body(account, "/api-tokens")
    assert minted["scopes"] == ["delegation:issue"]
    assert minted["subscriptionId"] == SUB
    ((argv, env),) = store.wrote
    assert argv[-2:] == [
        "%s > %s" % (onprem_license.BEARER_ENTRY, mod.NEW_BEARER_ENV),
        "%s > %s" % (onprem_license.SUBSCRIPTION_ENTRY, mod.NEW_SUBSCRIPTION_ENV),
    ]
    assert "--create" in argv
    assert MINTED not in " ".join(argv)
    assert env[mod.NEW_BEARER_ENV] == MINTED
    assert env[mod.NEW_SUBSCRIPTION_ENV] == SUB


def test_a_second_provision_reuses_the_org_and_replaces_the_token() -> None:
    account = Account(has_org=True)
    _provision(account, Store())
    assert "/portal/org/create" not in _paths(account)
    # The account server revokes the earlier live token of the same device key.
    assert _body(account, "/api-tokens")["deviceKey"] == mod.DEVICE_KEY
    assert len(mod.DEVICE_KEY) >= 16


def test_a_store_that_refuses_the_write_fails_without_the_token(
    capsys: pytest.CaptureFixture[str],
) -> None:
    with pytest.raises(login_bench.LoginError, match="does not hold the new value") as refused:
        _provision(Account(), Store(rc=1))
    out = capsys.readouterr()
    assert MINTED not in str(refused.value) + out.out + out.err


def test_revoke_ends_every_active_certificate_of_the_test_subscription_only() -> None:
    account = Account(has_org=True)
    account.active = ["cert-a", "cert-b"]
    assert mod.revoke(account) == ["cert-a", "cert-b"]
    assert account.active == []
    listed = next(p for p in _paths(account) if p.startswith("/portal/delegation-certs?"))
    assert listed.endswith("subscriptionId=%s&status=active" % SUB)


def test_revoke_without_the_test_org_touches_nothing() -> None:
    account = Account()
    with pytest.raises(login_bench.LoginError, match="provision"):
        mod.revoke(account)
    assert _paths(account) == ["/portal/org/list"]


@pytest.mark.parametrize("argv", [[], ["issue"], ["revoke", "--region", "us"]])
def test_bad_usage_exits_2_before_any_login(argv: list[str]) -> None:
    assert mod.main(argv, bind=lambda: pytest.fail("bound the login")) == 2


def test_the_bench_login_is_bound_afresh_whatever_the_caller_carries(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A run started under another bench's login must not sign in with it."""
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-us")
    monkeypatch.setenv(login_bench.PW_ENV, "the-us-password")
    asked: list[tuple[list[str], dict[str, str]]] = []

    def hydrate(names: list[str], env: dict[str, str]) -> tuple[dict[str, str], list[str]]:
        asked.append((names, env))
        return {login_bench.PW_ENV: "the-eu-password"}, names

    monkeypatch.setattr(mod.bws_env, "hydrate", hydrate)
    assert mod.login_env() == {login_bench.PW_ENV: "the-eu-password"}
    ((names, env),) = asked
    assert names == ["bench-login-eu"]
    assert login_bench.PW_ENV not in env
    assert "REDIACC_BWS_PROFILES" not in env


def test_a_login_that_cannot_be_bound_is_named(capsys: pytest.CaptureFixture[str]) -> None:
    def bind() -> dict[str, str]:
        raise login_bench.LoginError("no token file", rc=2)

    assert mod.main(["revoke"], bind=bind) == 2
    said = capsys.readouterr()
    assert "no token file" in said.out + said.err
