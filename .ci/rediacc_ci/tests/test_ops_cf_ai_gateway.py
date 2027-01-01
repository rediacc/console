"""`cf_ai_gateway` against a recorded AI Gateway API fixture (agent/plans/PLAN-console-ai-credits.md AC8).

`cf_auth.curl_json` is replaced by an in-memory account that answers the list, create and update calls in the shape the API returned when recorded, and keeps every request.
"""

from __future__ import annotations

import io
import json
import pathlib

import pytest

from rediacc_ci.ops import cf_ai_budgets, cf_ai_gateway, cf_auth

ACCT = cf_auth.DEFAULT_ACCOUNT_ID
REAL_CONFIG = pathlib.Path(__file__).resolve().parents[2] / "config" / "ai-gateway.json"

KEYS = {
    "collect_logs",
    "cache_ttl",
    "cache_invalidate_on_update",
    "rate_limiting_interval",
    "rate_limiting_limit",
    "rate_limiting_technique",
    "authentication",
    "byok_only",
    "multiprovider_enabled",
    "retry_max_attempts",
}

# As Cloudflare returned it for a gateway this tool had just created (2026-12-24).
RECORDED_GATEWAY = {
    "authentication": True,
    "byok_only": True,
    "cache_invalidate_on_update": False,
    "cache_ttl": 0,
    "collect_logs": True,
    "created_at": "2026-12-24 09:57:05",
    "fedramp_level": None,
    "fedramp_mode": None,
    "id": "rediacc-eu",
    "internal": False,
    "internal_id": "bcb8b64b-fc5d-4e83-abdb-d1cac74eab8d",
    "is_default": False,
    "log_classification": False,
    "log_management": 10000000,
    "log_management_strategy": "DELETE_OLDEST",
    "logpush": False,
    "logpush_public_key": None,
    "modified_at": "2026-12-24 09:57:05",
    "multiprovider_enabled": False,
    "rate_limiting_interval": 60,
    "rate_limiting_limit": 600,
    "rate_limiting_technique": "sliding",
    "retry_backoff": None,
    "retry_delay": None,
    "retry_max_attempts": None,
    "secret_name_format": "id",
    "secret_name_prefix": "rediacc-eu_",
    "store_id": "",
    "wholesale": True,
    "workers_ai_billing_mode": "postpaid",
    "zdr": False,
}


class FakeAccount:
    def __init__(self, gateways: list[dict]):
        self.gateways = {g["id"]: dict(g) for g in gateways}
        self.calls: list[tuple[str, str, dict | None]] = []
        self.sent: list[tuple[list[str], dict]] = []

    def __call__(self, method, url, headers, body=None, **options):
        self.sent.append((headers, options))
        doc = json.loads(body) if body else None
        self.calls.append((method, url, doc))
        gid = url.partition("?")[0].rsplit("/", 1)[-1]
        if gid == "policies":
            return {"success": True, "result": []}
        if method == "GET":
            one = self.gateways.get(gid)
            return {"success": True, "result": one or list(self.gateways.values())}
        # A write always carries its body, in the tool and in this fake.
        if method == "POST":
            assert doc is not None, method
            self.gateways[doc["id"]] = doc
            return {"success": True, "result": doc}
        if method == "PUT":
            assert doc is not None, method
            # The harsh reading of a page that does not say: a field left out is gone, `store_id` excepted.
            fixed = ("id", "account_id", "created_at", "store_id")
            old = self.gateways[gid]
            self.gateways[gid] = {**{k: old[k] for k in fixed if k in old}, **doc}
            return {"success": True, "result": doc}
        return {"success": False, "errors": [{"code": 1, "message": "no fake route"}]}

    def writes(self) -> list[tuple[str, str, dict | None]]:
        return [c for c in self.calls if c[0] != "GET"]


@pytest.fixture
def wanted() -> dict[str, dict]:
    return {"rediacc-eu": {k: v for k, v in RECORDED_GATEWAY.items() if k in KEYS}}


def make_api(monkeypatch, gateways: list[dict]) -> tuple[cf_ai_gateway.Api, FakeAccount]:
    fake = FakeAccount(gateways)
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    return cf_ai_gateway.Api(cf_auth.Auth(token="T"), ACCT), fake


def test_list_follows_every_page(monkeypatch):
    pages = {
        None: {"success": True, "result": [{"id": "a"}], "result_info": {"total_pages": 2}},
        "2": {"success": True, "result": [{"id": "b"}], "result_info": {"total_pages": 2}},
    }
    urls: list[str] = []

    def paged(_method, url, *_args, **_options):
        urls.append(url)
        return pages[url.split("&page=")[1] if "&page=" in url else None]

    monkeypatch.setattr(cf_auth, "curl_json", paged)
    api = cf_ai_gateway.Api(cf_auth.Auth(token="T"), ACCT)
    assert sorted(api.list()) == ["a", "b"]
    assert len(urls) == 2


def test_matching_gateway_is_left_alone(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [RECORDED_GATEWAY])
    out = io.StringIO()
    assert cf_ai_gateway.run(api, wanted, check=False, out=out) == 0
    assert "UNCHANGED rediacc-eu" in out.getvalue()
    assert "0 change(s)" in out.getvalue()
    assert fake.writes() == []
    assert fake.sent[0][0] == ["-H", "Authorization: Bearer T"]


def test_missing_gateway_is_created_then_second_run_writes_nothing(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [])
    assert cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO()) == 0
    assert [c[0] for c in fake.writes()] == ["POST"]
    first = fake.writes()[0][2]
    assert first is not None
    assert first["id"] == "rediacc-eu"
    before = len(fake.writes())
    out = io.StringIO()
    assert cf_ai_gateway.run(api, wanted, check=False, out=out) == 0
    assert len(fake.writes()) == before
    assert "0 change(s)" in out.getvalue()


def test_apply_puts_a_drifted_gateway(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [{**RECORDED_GATEWAY, "cache_ttl": 300}])
    out = io.StringIO()
    assert cf_ai_gateway.run(api, wanted, check=False, out=out) == 0
    assert [c[0] for c in fake.writes()] == ["PUT"]
    assert fake.writes()[0][1].endswith("/gateways/rediacc-eu")
    assert fake.gateways["rediacc-eu"]["cache_ttl"] == 0
    assert "cache_ttl 300 -> 0" in out.getvalue()


def test_a_switch_the_record_leaves_out_is_off(monkeypatch, wanted):
    record = {k: v for k, v in RECORDED_GATEWAY.items() if k != "multiprovider_enabled"}
    api, fake = make_api(monkeypatch, [record])
    assert cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO()) == 0
    assert fake.writes() == []
    # Control: a switch that must be on is a difference when the record leaves it out.
    del fake.gateways["rediacc-eu"]["byok_only"]
    out = io.StringIO()
    assert cf_ai_gateway.run(api, wanted, check=True, out=out) == 1
    assert "byok_only None -> True" in out.getvalue()


SPEND_LIMIT = {"enabled": True, "rules": [{"limit": 50, "limitType": "cost", "window": 86400}]}


def test_an_update_keeps_what_the_dashboard_set(monkeypatch, wanted):
    by_hand = {"spend_limits": SPEND_LIMIT, "log_management": 20000, "store_id": "store-1"}
    api, fake = make_api(monkeypatch, [{**RECORDED_GATEWAY, "byok_only": False, **by_hand}])
    assert cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO()) == 0
    after = fake.gateways["rediacc-eu"]
    assert {key: after[key] for key in by_hand} == by_hand
    assert after["byok_only"] is True
    sent = fake.writes()[0][2]
    assert sent is not None
    # Only fields the update page takes, and none that is null in the record.
    assert set(sent) == KEYS | {
        "log_classification",
        "log_management",
        "log_management_strategy",
        "logpush",
        "spend_limits",
        "workers_ai_billing_mode",
        "zdr",
    }
    # The record is read again after the write.
    assert [c[0] for c in fake.calls][-2:] == ["PUT", "GET"]


@pytest.mark.parametrize(
    ("lost", "message"),
    [
        ({"spend_limits": None}, "changed spend_limits, which"),
        ({"store_id": "other"}, "changed store_id, which"),
        ({"byok_only": False}, "still differs: byok_only False -> True"),
    ],
)
def test_an_update_that_did_not_end_as_sent_is_an_error(monkeypatch, wanted, lost, message):
    record = {**RECORDED_GATEWAY, "cache_ttl": 300, "spend_limits": SPEND_LIMIT, "store_id": "s"}
    api, fake = make_api(monkeypatch, [record])

    def losing(method, url, headers, body=None, **options):
        answer = fake(method, url, headers, body, **options)
        if method == "PUT":
            fake.gateways["rediacc-eu"].update(lost)
        return answer

    monkeypatch.setattr(cf_auth, "curl_json", losing)
    with pytest.raises(cf_ai_gateway.GatewayError, match=message) as caught:
        cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO())
    assert "86400" not in str(caught.value)


def test_a_field_the_tool_does_not_know_stops_the_write(monkeypatch, wanted):
    record = {**RECORDED_GATEWAY, "cache_ttl": 300, "new_limit": "HELD-VALUE", "new_switch": False}
    api, fake = make_api(monkeypatch, [record])
    with pytest.raises(cf_ai_gateway.GatewayError, match="new_limit and new_switch set") as caught:
        cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO())
    assert fake.writes() == []
    assert "nothing was written" in str(caught.value)
    assert "HELD-VALUE" not in str(caught.value)


def test_control_an_unknown_field_without_a_value_stops_nothing(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [{**RECORDED_GATEWAY, "cache_ttl": 300, "new_limit": None}])
    assert cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO()) == 0
    assert [c[0] for c in fake.writes()] == ["PUT"]


@pytest.mark.parametrize(
    ("moved", "message"),
    [
        ({"modified_at": "2026-12-24 10:00:00", "is_default": True, "internal_id": "x"}, None),
        ({"new_limit": "HELD-VALUE"}, "changed new_limit, which"),
    ],
)
def test_the_record_read_back_is_compared_whole_but_for_read_only_fields(
    monkeypatch, wanted, moved, message
):
    api, fake = make_api(monkeypatch, [{**RECORDED_GATEWAY, "cache_ttl": 300}])

    def moving(method, url, headers, body=None, **options):
        answer = fake(method, url, headers, body, **options)
        if method == "PUT":
            fake.gateways["rediacc-eu"].update(moved)
        return answer

    monkeypatch.setattr(cf_auth, "curl_json", moving)
    if message is None:
        assert cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO()) == 0
        return
    with pytest.raises(cf_ai_gateway.GatewayError, match=message) as caught:
        cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO())
    assert "HELD-VALUE" not in str(caught.value)


def test_a_created_gateway_is_read_back(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [])

    def losing(method, url, headers, body=None, **options):
        answer = fake(method, url, headers, body, **options)
        if method == "POST":
            fake.gateways["rediacc-eu"]["byok_only"] = False
        return answer

    monkeypatch.setattr(cf_auth, "curl_json", losing)
    with pytest.raises(cf_ai_gateway.GatewayError, match="byok_only False -> True"):
        cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO())


@pytest.mark.parametrize(
    "held",
    [
        {"otel": [{"url": "https://o.example", "headers": {}, "authorization": "HELD-VALUE"}]},
        {"stripe": {"authorization": "HELD-VALUE", "usage_events": []}},
    ],
)
def test_a_gateway_that_may_hold_a_credential_is_not_written(monkeypatch, wanted, held):
    api, fake = make_api(monkeypatch, [{**RECORDED_GATEWAY, "cache_ttl": 300, **held}])
    with pytest.raises(cf_ai_gateway.GatewayError, match="nothing was written") as caught:
        cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO())
    assert fake.writes() == []
    assert next(iter(held)) in str(caught.value)
    assert "HELD-VALUE" not in str(caught.value)


def test_check_exits_1_on_a_hand_changed_setting_and_writes_nothing(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [{**RECORDED_GATEWAY, "collect_logs": False}])
    out = io.StringIO()
    assert cf_ai_gateway.run(api, wanted, check=True, out=out) == 1
    assert "DRIFT rediacc-eu" in out.getvalue()
    assert "collect_logs False -> True" in out.getvalue()
    assert fake.writes() == []


def test_check_exits_0_when_the_account_matches(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [RECORDED_GATEWAY])
    assert cf_ai_gateway.run(api, wanted, check=True, out=io.StringIO()) == 0
    assert fake.writes() == []


def test_check_exits_1_on_a_missing_gateway(monkeypatch, wanted):
    api, fake = make_api(monkeypatch, [])
    out = io.StringIO()
    assert cf_ai_gateway.run(api, wanted, check=True, out=out) == 1
    assert "MISSING rediacc-eu" in out.getvalue()
    assert fake.writes() == []


def test_a_refused_write_raises_with_cloudflare_text(monkeypatch, wanted):
    api, _ = make_api(monkeypatch, [])

    def refuse(method, *_args, **_options):
        if method == "GET":
            return {"success": True, "result": []}
        return {"success": False, "errors": [{"code": 7003, "message": "denied"}]}

    monkeypatch.setattr(cf_auth, "curl_json", refuse)
    with pytest.raises(cf_ai_gateway.GatewayError, match="denied"):
        cf_ai_gateway.run(api, wanted, check=False, out=io.StringIO())


def test_committed_config_merges_defaults_for_every_region():
    want = cf_ai_gateway.load_config(REAL_CONFIG)
    assert sorted(want) == ["rediacc-asia", "rediacc-bench", "rediacc-eu", "rediacc-us"]
    for settings in want.values():
        assert settings["collect_logs"] is True
        assert settings["cache_ttl"] == 0
        assert set(settings) == KEYS
        # Cloudflare's own billing never steps in, one provider per model, and no retry count.
        assert settings["byok_only"] is True
        assert settings["multiprovider_enabled"] is False
        assert settings["retry_max_attempts"] is None


def test_dry_run_reads_no_secret_and_makes_no_request(monkeypatch, capsys):
    monkeypatch.delenv("CF_MANAGEMENT_TOKEN", raising=False)
    monkeypatch.delenv("CF_GLOBAL_API_KEY", raising=False)

    def boom(*_args, **_options):
        raise AssertionError("dry run made a request")

    monkeypatch.setattr(cf_auth, "curl_json", boom)
    assert cf_ai_gateway.main(["--dry-run", "--config", str(REAL_CONFIG)]) == 0
    out = capsys.readouterr().out
    assert "WOULD SET rediacc-eu" in out
    assert "4 gateway(s) configured" in out


def test_check_without_a_token_fails_before_any_request(monkeypatch, capsys):
    for name in ("CF_JOB_TOKEN", "CF_MANAGEMENT_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL"):
        monkeypatch.delenv(name, raising=False)
    assert cf_ai_gateway.main(["--check", "--config", str(REAL_CONFIG)]) == 1
    assert "CF_MANAGEMENT_TOKEN" in capsys.readouterr().err


def test_the_job_token_is_used_as_supplied_and_never_deleted(monkeypatch, capsys):
    fake = FakeAccount(
        [{**RECORDED_GATEWAY, "id": "rediacc-%s" % r} for r in ("eu", "us", "asia", "bench")]
    )
    monkeypatch.setattr(cf_auth, "curl_json", fake)
    monkeypatch.setattr(cf_auth, "self_destruct", lambda _auth: pytest.fail("deleted"))
    # The budgets have tests of their own (test_ops_cf_ai_budgets.py).
    monkeypatch.setattr(cf_ai_budgets, "sync", lambda *_args: 0)
    monkeypatch.setenv("CF_JOB_TOKEN", "JOB")
    monkeypatch.setenv("CF_GLOBAL_API_KEY", "GLOBAL")
    monkeypatch.setenv("CF_EMAIL", "ops@example.invalid")
    assert cf_ai_gateway.main(["--check", "--config", str(REAL_CONFIG)]) == 0
    assert {tuple(headers) for headers, _ in fake.sent} == {("-H", "Authorization: Bearer JOB")}
    assert fake.writes() == []
    assert "JOB" not in "".join(capsys.readouterr())


def test_the_job_profile_binds_its_own_token_and_nothing_else():
    config = REAL_CONFIG.parent
    profile = json.loads((config / "secret-supply.json").read_text())["consumers"]["ai-gateway"]
    assert profile["required"] == ["CLOUDFLARE_JOB_AI_GATEWAY_TOKEN > CF_JOB_TOKEN"]
    assert profile["optional"] == []
    assert cf_auth.SCOPED_GROUPS["ai-gateway"] == ("AI Gateway Write",)


def test_config_without_gateways_is_refused(tmp_path):
    bad = tmp_path / "c.json"
    bad.write_text('{"settings_defaults": {}, "gateways": {}}')
    with pytest.raises(cf_ai_gateway.GatewayError):
        cf_ai_gateway.load_config(bad)


def _recording_curl(monkeypatch, body: str = '{"success": true, "result": []}') -> list[dict]:
    """Replace subprocess.run under the real cf_auth.curl_json; keep the argv and stdin of each curl."""
    seen: list[dict] = []

    def fake_run(argv, **kw):
        seen.append({"argv": list(argv), "stdin": kw.get("input")})
        return type("P", (), {"stdout": body, "returncode": 0})()

    monkeypatch.setattr(cf_auth.subprocess, "run", fake_run)
    return seen


def test_the_token_reaches_curl_on_stdin_and_never_on_argv(monkeypatch):
    """Review 502a1020.1: the module's 'never argv' claim, through the real curl_json and the real Api."""
    seen = _recording_curl(monkeypatch)
    api = cf_ai_gateway.Api(cf_auth.Auth(token="SECRET-TOKEN-VALUE"), ACCT)
    api.list()
    assert len(seen) == 1
    assert not any("SECRET-TOKEN-VALUE" in arg for arg in seen[0]["argv"]), seen[0]["argv"]
    assert "SECRET-TOKEN-VALUE" in (seen[0]["stdin"] or "")


def test_control_a_token_left_on_argv_is_seen_by_the_pin(monkeypatch):
    """CONTROL: with the stdin hop disabled the argv check sees the token, so the pin above can fail."""
    seen = _recording_curl(monkeypatch)
    monkeypatch.setattr(cf_auth.curl_stdin, "stdin_headers", lambda argv: (argv, None))
    api = cf_ai_gateway.Api(cf_auth.Auth(token="SECRET-TOKEN-VALUE"), ACCT)
    api.list()
    assert any("SECRET-TOKEN-VALUE" in arg for arg in seen[0]["argv"])
