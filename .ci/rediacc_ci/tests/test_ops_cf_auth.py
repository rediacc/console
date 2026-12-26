"""The scoped mint `cf_auth.resolve_scoped` adds for the spend guard (agent/plans/PLAN-cloudflare-spend-guard.md design item 3, Rule T 8).

The bash differentials and the older Rule T deltas of `cf_auth` live in `test_ops_cf_family.py`; this file pins only the scoped mint: names resolved to ids by scope, a token carrying nothing beyond the caller's groups and the self-destruct pair, readiness awaited on the caller's own service, and no prompt. HTTP is faked at `cf_auth.curl_json`.
"""

from __future__ import annotations

import ast
import io
import json
import os
import pathlib

import pytest

from rediacc_ci.ops import cf_auth

ACCT = cf_auth.DEFAULT_ACCOUNT_ID
NOTIF_WRITE = "c3c847c5802d4ce3ba00e3e97b3c8555"
ANALYTICS_READ = "b89a480218d04ceb98b4fe57ca29dc1f"
OBS_WRITE = "82c075da3f4647a2a03becd0fe240f8a"
GROUPS = [
    {"id": NOTIF_WRITE, "name": "Notifications Write", "scopes": ["com.cloudflare.api.account"]},
    {
        "id": "ce18edbdcebf465e9d6d1d2fc80ffd42",
        "name": "Notifications Read",
        "scopes": ["com.cloudflare.api.account"],
    },
    {
        "id": ANALYTICS_READ,
        "name": "Account Analytics Read",
        "scopes": ["com.cloudflare.api.account"],
    },
    # The same display name on another scope must not be taken for the account group.
    {
        "id": "zone-analytics",
        "name": "Account Analytics Read",
        "scopes": ["com.cloudflare.api.account.zone"],
    },
    {
        "id": OBS_WRITE,
        "name": "Workers Observability Write",
        "scopes": ["com.cloudflare.api.account"],
    },
    {
        "id": "bf7481a1826f439697cb59a20b22293e",
        "name": "Workers R2 Storage Write",
        "scopes": ["com.cloudflare.api.account"],
    },
]


class FakeApi:
    """Stands in for `cf_auth.curl_json` and records every call."""

    def __init__(self, groups: list[dict] | None = None):
        self.calls: list[tuple[str, str, list[str], str | None]] = []
        self.groups = GROUPS if groups is None else groups

    def __call__(self, method, url, headers, body=None, **_curl_options):
        self.calls.append((method, url, list(headers), body))
        path = url[len(cf_auth.CF_API_BASE) :]
        if method == "GET" and path == "/user":
            return {"success": True, "result": {"id": "USER1"}}
        if method == "GET" and path == "/user/tokens/permission_groups":
            return {"success": True, "result": self.groups}
        if method == "POST" and path == "/user/tokens":
            return {"success": True, "result": {"value": "SCOPED-TOKEN"}}
        if method == "GET":
            return {"success": True, "result": {"id": "TID"}}
        return {"success": False, "errors": [{"message": "no fake route"}]}

    def minted_payload(self) -> dict:
        posts = [c for c in self.calls if c[0] == "POST" and c[1].endswith("/user/tokens")]
        assert len(posts) == 1
        body = posts[0][3]
        assert body is not None
        return json.loads(body)


def test_spend_guard_purposes_name_the_groups_the_plan_needs() -> None:
    assert cf_auth.SCOPED_GROUPS["cf-notifications"] == ("Notifications Write",)
    assert "Account Analytics Read" in cf_auth.SCOPED_GROUPS["cf-usage-report"]
    assert "Workers Observability Write" in cf_auth.SCOPED_GROUPS["observability-volume"]
    # The long-lived management token did not grow: neither group is in its fixed list.
    assert NOTIF_WRITE not in cf_auth.ACCOUNT_PERMISSION_GROUPS
    assert ANALYTICS_READ not in cf_auth.ACCOUNT_PERMISSION_GROUPS


def test_permission_groups_resolve_by_name_on_the_account_scope(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(cf_auth, "curl_json", FakeApi())
    ids = cf_auth.permission_group_ids([], ["Account Analytics Read", "Notifications Write"])
    assert ids == [ANALYTICS_READ, NOTIF_WRITE]


def test_an_unknown_or_ambiguous_group_name_is_refused_by_name(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    doubled = [
        *GROUPS,
        {"id": "dup", "name": "Notifications Write", "scopes": ["com.cloudflare.api.account"]},
    ]
    monkeypatch.setattr(cf_auth, "curl_json", FakeApi(doubled))
    with pytest.raises(cf_auth.CfAuthError) as exc:
        cf_auth.permission_group_ids([], ["Notifications Write", "No Such Group"])
    assert "Notifications Write (2 account-scoped matches)" in str(exc.value)
    assert "No Such Group (0 account-scoped matches)" in str(exc.value)


def test_the_scoped_token_carries_only_the_callers_groups(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeApi()
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    auth = cf_auth.create_scoped_token("gk", "ops@example.invalid", "cf-notifications", ACCT)
    assert auth.token == "SCOPED-TOKEN"
    assert auth.created is True
    payload = fake.minted_payload()
    assert payload["name"] == "auto-scoped-cf-notifications"
    account, user = payload["policies"]
    assert account["resources"] == {"com.cloudflare.api.account.%s" % ACCT: "*"}
    assert account["permission_groups"] == [{"id": NOTIF_WRITE}]
    assert user["resources"] == {"com.cloudflare.api.user.USER1": "*"}
    assert [g["id"] for g in user["permission_groups"]] == list(cf_auth.USER_PERMISSION_GROUPS)
    assert auth.probes == [("Notifications", "/accounts/%s/alerting/v3/policies" % ACCT)]
    # The Global API Key travels as a header handed to curl_json, never in the URL or body.
    for _method, url, _headers, body in fake.calls:
        assert "gk" not in url.split("/")
        assert body is None or '"gk"' not in body


def test_an_unknown_purpose_is_refused(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cf_auth, "curl_json", FakeApi())
    with pytest.raises(cf_auth.CfAuthError, match="no scoped permission set named 'nope'"):
        cf_auth.create_scoped_token("gk", "e", "nope", ACCT)


def test_a_scoped_token_is_awaited_on_its_own_service(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = FakeApi()
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    auth = cf_auth.create_scoped_token("gk", "e", "cf-notifications", ACCT)
    fake.calls.clear()
    cf_auth.await_propagation(auth, sleep=lambda _s: None)
    paths = [url[len(cf_auth.CF_API_BASE) :] for _m, url, _h, _b in fake.calls]
    want = "/accounts/%s/alerting/v3/policies" % ACCT
    assert (
        paths
        == ["/user/tokens/verify"] * cf_auth.READY_CONSECUTIVE + [want] * cf_auth.READY_CONSECUTIVE
    )


def test_resolve_scoped_prefers_a_supplied_token_and_never_prompts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeApi()
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    monkeypatch.setattr("builtins.input", lambda *_a: pytest.fail("prompted"))
    for name in ("CF_MANAGEMENT_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL"):
        monkeypatch.delenv(name, raising=False)
    with pytest.raises(cf_auth.CfAuthError, match="credentials are required"):
        cf_auth.resolve_scoped("cf-notifications")
    monkeypatch.setenv("CF_MANAGEMENT_TOKEN", "supplied")
    auth = cf_auth.resolve_scoped("cf-notifications")
    assert (auth.token, auth.created, fake.calls) == ("supplied", False, [])
    monkeypatch.delenv("CF_MANAGEMENT_TOKEN")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "gk")
    monkeypatch.setenv("CF_EMAIL", "ops@example.invalid")
    monkeypatch.setenv("CF_BREAK_GLASS", "1")
    auth = cf_auth.resolve_scoped("cf-notifications")
    assert (auth.token, auth.created) == ("SCOPED-TOKEN", True)


@pytest.mark.parametrize("value", [None, "", "true", "0", "yes"])
def test_the_global_key_fallbacks_refuse_without_break_glass_one(
    monkeypatch: pytest.MonkeyPatch, value: str | None
) -> None:
    fake = FakeApi()
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    monkeypatch.setattr("builtins.input", lambda *_a: pytest.fail("prompted"))
    for name in ("CF_JOB_TOKEN", "CF_MANAGEMENT_TOKEN", "CF_BREAK_GLASS"):
        monkeypatch.delenv(name, raising=False)
    if value is not None:
        monkeypatch.setenv("CF_BREAK_GLASS", value)
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "gk")
    monkeypatch.setenv("CF_EMAIL", "ops@example.invalid")
    with pytest.raises(cf_auth.CfAuthError, match="break-glass"):
        cf_auth.resolve_scoped("cf-notifications")
    with pytest.raises(cf_auth.CfAuthError, match="break-glass"):
        cf_auth.resolve()
    assert fake.calls == []


def test_a_supplied_token_needs_no_break_glass(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("CF_BREAK_GLASS", raising=False)
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "gk")
    monkeypatch.setenv("CF_EMAIL", "ops@example.invalid")
    monkeypatch.setenv("CF_MANAGEMENT_TOKEN", "supplied")
    assert cf_auth.resolve().token == "supplied"
    assert cf_auth.resolve_scoped("cf-notifications").token == "supplied"


def test_resolve_without_a_credential_on_a_non_tty_raises_naming_the_env_vars(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in ("CF_MANAGEMENT_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setattr("builtins.input", lambda *_a: pytest.fail("prompted"))
    monkeypatch.setattr("sys.stdin", io.StringIO(""))
    with pytest.raises(cf_auth.CfAuthError, match="CF_MANAGEMENT_TOKEN"):
        cf_auth.resolve()


def test_a_stored_job_token_wins_and_is_never_minted_or_deleted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    fake = FakeApi()
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    monkeypatch.setenv("CF_JOB_TOKEN", "stored")
    monkeypatch.setenv("CF_MANAGEMENT_TOKEN", "other")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "gk")
    monkeypatch.setenv("CF_EMAIL", "ops@example.invalid")
    for auth in (cf_auth.resolve(), cf_auth.resolve_scoped("cf-notifications")):
        assert (auth.token, auth.created) == ("stored", False)
        cf_auth.self_destruct(auth)
        assert not auth.destroyed
    assert fake.calls == []


def test_a_minted_token_is_still_deleted_by_self_destruct(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[tuple[str, str]] = []

    def fake(method, url, *_a, **_o):
        calls.append((method, url))
        if method == "GET":
            return {"success": True, "result": {"id": "TID"}}
        return {"success": True}

    monkeypatch.setattr(cf_auth, "curl_json", fake)
    auth = cf_auth.Auth(token="minted", created=True)
    cf_auth.self_destruct(auth)
    assert auth.destroyed
    assert ("DELETE", "%s/user/tokens/TID" % cf_auth.CF_API_BASE) in calls


# PLAN-cf-token-hardening B6: these two ops modules mint their own narrow token; an unscoped `cf_auth.resolve` in them fails.
SCOPED_ONLY_MODULES = ("r2_lifecycle", "backup_d1")


def _auth_uses(source: str) -> tuple[list[int], list[object]]:
    """Line numbers of unscoped `cf_auth.resolve(...)` calls, and the first argument of each `cf_auth.resolve_scoped(...)` call."""
    unscoped: list[int] = []
    purposes: list[object] = []
    for node in ast.walk(ast.parse(source)):
        if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute)):
            continue
        base = node.func.value
        if not (isinstance(base, ast.Name) and base.id == "cf_auth"):
            continue
        if node.func.attr == "resolve":
            unscoped.append(node.lineno)
        elif node.func.attr == "resolve_scoped":
            first = node.args[0] if node.args else None
            purposes.append(first.value if isinstance(first, ast.Constant) else None)
    return unscoped, purposes


def test_the_scoped_only_gate_fails_on_a_planted_unscoped_resolve() -> None:
    planted = "from rediacc_ci.ops import cf_auth\nauth = cf_auth.resolve(ACCOUNT_ID)\n"
    assert _auth_uses(planted) == ([2], [])
    clean = 'auth = cf_auth.resolve_scoped("r2-lifecycle", ACCOUNT_ID)\n'
    assert _auth_uses(clean) == ([], ["r2-lifecycle"])


@pytest.mark.parametrize("module", SCOPED_ONLY_MODULES)
def test_scoped_only_modules_never_use_the_unscoped_resolver(module: str) -> None:
    source = (pathlib.Path(cf_auth.__file__).parent / (module + ".py")).read_text()
    unscoped, purposes = _auth_uses(source)
    assert unscoped == [], "%s.py calls cf_auth.resolve at line(s) %s" % (module, unscoped)
    assert purposes, "%s.py never calls cf_auth.resolve_scoped" % module
    assert all(p in cf_auth.SCOPED_GROUPS for p in purposes), purposes


JOB_TOKENS = (
    pathlib.Path(__file__).resolve().parents[3]
    / "private/account/scripts/rotation/cf-job-tokens.json"
)


def _job_token_pairs(tokens: dict, scoped: dict) -> list[tuple[str, str]]:
    """(job-token slug, SCOPED_GROUPS key) for every slug that has a counterpart: `cf-job-<x>` pairs with `<x>` or `cf-<x>`."""
    pairs = []
    for slug in sorted(tokens):
        base = slug.removeprefix("cf-job-")
        for key in (base, "cf-" + base):
            if key in scoped:
                pairs.append((slug, key))
                break
    return pairs


def _drift(tokens: dict, scoped: dict) -> list[str]:
    return [
        "%s account %s != SCOPED_GROUPS[%s] %s"
        % (slug, sorted(tokens[slug]["account"]), key, sorted(scoped[key]))
        for slug, key in _job_token_pairs(tokens, scoped)
        if set(tokens[slug]["account"]) != set(scoped[key])
    ]


def test_job_token_groups_and_scoped_groups_agree() -> None:
    """The per-job token and the minted scoped token are two paths to one job; a group on only one of them is a 403 on the other (the usage report lost Workers Containers Read on the scoped path)."""
    tokens = json.loads(JOB_TOKENS.read_text())["tokens"]
    pairs = _job_token_pairs(tokens, cf_auth.SCOPED_GROUPS)
    assert ("cf-job-usage-report", "cf-usage-report") in pairs, pairs
    assert len(pairs) >= 5, "the pairing sees %d jobs; the comparison would be vacuous: %s" % (
        len(pairs),
        pairs,
    )
    assert _drift(tokens, cf_auth.SCOPED_GROUPS) == []


def test_the_drift_check_fails_on_the_pre_fix_pair() -> None:
    tokens = json.loads(JOB_TOKENS.read_text())["tokens"]
    pre_fix = dict(cf_auth.SCOPED_GROUPS)
    pre_fix["cf-usage-report"] = ("Account Analytics Read", "Workers Observability Write")
    drift = _drift(tokens, pre_fix)
    assert len(drift) == 1, drift
    assert "Workers Containers Read" in drift[0], drift


def test_wrangler_env_never_hands_the_break_glass_switch_to_a_child(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The child environment is read directly, not through the fake npx harness (which filters the name out of what it records)."""
    monkeypatch.setenv("CF_BREAK_GLASS", "1")
    monkeypatch.setenv("CF_EMAIL", "ops@example.invalid")
    env = cf_auth.wrangler_env(cf_auth.Auth(token="minted", created=True), "acct")
    assert "CF_BREAK_GLASS" not in env
    assert env["CLOUDFLARE_API_TOKEN"] == "minted"
    assert env["CLOUDFLARE_ACCOUNT_ID"] == "acct"
    assert env["CF_EMAIL"] == "ops@example.invalid", "control: other names pass through"
    assert os.environ["CF_BREAK_GLASS"] == "1", "this process keeps its own switch"


AIG_RUN = "aig-run-id"
AIG_READ = "aig-read-id"
AIG_GROUPS = [
    *GROUPS,
    {"id": AIG_RUN, "name": "AI Gateway Run", "scopes": ["com.cloudflare.api.account"]},
    {"id": AIG_READ, "name": "AI Gateway Read", "scopes": ["com.cloudflare.api.account"]},
]


class FakeMintApi(FakeApi):
    """FakeApi whose token create answers with an id beside the value, as Cloudflare does."""

    def __call__(self, method, url, headers, body=None, **curl_options):
        if method == "POST" and url == "%s/accounts/%s/tokens" % (cf_auth.CF_API_BASE, ACCT):
            self.calls.append((method, url, list(headers), body))
            if self.answer_id:
                return {"success": True, "result": {"id": "NEWID", "value": "LONG-LIVED"}}
            return {"success": True, "result": {"value": "LONG-LIVED"}}
        return super().__call__(method, url, headers, body, **curl_options)

    answer_id = True

    def account_payload(self) -> dict:
        posts = [c for c in self.calls if c[0] == "POST"]
        assert len(posts) == 1, posts
        assert posts[0][1].endswith("/accounts/%s/tokens" % ACCT), "an account-owned token"
        body = posts[0][3]
        assert body is not None
        return json.loads(body)


def test_a_long_lived_token_carries_exactly_its_named_groups(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """AC13 (PLAN-console-ai-credits.md): a Worker token holds one AI Gateway group on the account and nothing else, so no user-scoped API Tokens pair rides along and nothing self-destructs it."""
    fake = FakeMintApi(AIG_GROUPS)
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    token_id, value = cf_auth.create_long_lived_token(
        "gk", "ops@example.invalid", "ai-gateway-run-bench", ("AI Gateway Run",), ACCT
    )
    assert (token_id, value) == ("NEWID", "LONG-LIVED")
    payload = fake.account_payload()
    assert payload["name"] == "ai-gateway-run-bench"
    assert payload["policies"] == [
        {
            "effect": "allow",
            "resources": {"com.cloudflare.api.account.%s" % ACCT: "*"},
            "permission_groups": [{"id": AIG_RUN}],
        }
    ]
    assert not [c for c in fake.calls if c[0] == "DELETE"]
    for _method, url, _headers, body in fake.calls:
        assert "gk" not in url.split("/")
        assert body is None or '"gk"' not in body


def test_a_long_lived_token_needs_a_group_and_an_answered_id(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(cf_auth, "curl_json", FakeMintApi(AIG_GROUPS))
    with pytest.raises(cf_auth.CfAuthError, match="at least one permission group"):
        cf_auth.create_long_lived_token("gk", "e", "x", (), ACCT)
    # A create answered with a value but no id could not be recorded, so it is refused.
    no_id = FakeMintApi(AIG_GROUPS)
    no_id.answer_id = False
    monkeypatch.setattr(cf_auth, "curl_json", no_id)
    with pytest.raises(cf_auth.CfAuthError, match="creating the x token failed"):
        cf_auth.create_long_lived_token("gk", "e", "x", ("AI Gateway Read",), ACCT)
