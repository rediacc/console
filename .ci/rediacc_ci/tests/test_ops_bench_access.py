"""rediacc_ci.ops.bench_access: the bench IP allowlist as one WAF custom rule, against a fake Cloudflare."""

import datetime
import http.client
import ipaddress
import json
import subprocess
from collections.abc import Callable
from typing import Any

import pytest

from rediacc_ci.ops import bench_access as ba
from rediacc_ci.ops import cf_auth
from rediacc_ci.well_known import BENCH_ORIGIN, PROXY_BENCH_HOST

BENCH_HOST = BENCH_ORIGIN.removeprefix("https://")
HOSTS = [BENCH_HOST, PROXY_BENCH_HOST]
SECRET = "tok-must-not-be-on-argv"


class FakeCloudflare:
    """The zone's http_request_firewall_custom entrypoint: GET/PUT entrypoint, POST/PATCH/DELETE rules."""

    def __init__(self, other_rules=None):
        self.ruleset: Any = None
        if other_rules:
            self.ruleset = {"id": "rs1", "rules": list(other_rules)}
        self.calls: list[tuple[str, str]] = []
        self.counter = 0

    def _rule(self, body):
        self.counter += 1
        return {**body, "id": "r%d" % self.counter}

    def request(self, method, path, body=None):
        self.calls.append((method, path))
        entry = "/zones/%s/rulesets/phases/%s/entrypoint" % (ba.ZONE_ID, ba.PHASE)
        base = "/zones/%s/rulesets/rs1/rules" % ba.ZONE_ID
        if (method, path) == ("GET", entry):
            if self.ruleset is None:
                return {"success": False, "errors": [{"code": 10003, "message": "no entrypoint"}]}
            return {"success": True, "result": self.ruleset}
        if (method, path) == ("PUT", entry):
            self.ruleset = {"id": "rs1", "rules": [self._rule(r) for r in body["rules"]]}
        elif (method, path) == ("POST", base):
            self.ruleset["rules"].append(self._rule(body))
        elif method == "PATCH" and path.startswith(base + "/"):
            rid = path.rsplit("/", 1)[1]
            rules = self.ruleset["rules"]
            rules[:] = [{**body, "id": rid} if r["id"] == rid else r for r in rules]
        elif method == "DELETE" and path.startswith(base + "/"):
            rid = path.rsplit("/", 1)[1]
            self.ruleset["rules"] = [r for r in self.ruleset["rules"] if r["id"] != rid]
        else:
            return {"success": False, "errors": [{"code": 1, "message": "unexpected call"}]}
        return {"success": True, "result": self.ruleset}

    def mine(self):
        return [
            r
            for r in (self.ruleset or {}).get("rules", [])
            if r["description"].startswith(ba.RULE_DESCRIPTION)
        ]


@pytest.fixture(autouse=True)
def _hosts(monkeypatch):
    monkeypatch.setattr(ba, "bench_hosts", lambda _root=None: HOSTS)


PIN4 = "72.61.137.225"
PIN6 = "2a02:4780:c:e9b5::/64"
PINS: list[str] = []
REAL_LOAD_PINNED = ba.load_pinned


@pytest.fixture(autouse=True)
def _pins(monkeypatch):
    """No pinned entries unless a test fills `PINS`; the shipped file is read by its own test."""
    PINS[:] = []
    monkeypatch.setattr(ba, "load_pinned", lambda _root=None: list(PINS))


class Clock:
    """A settable UTC clock for `ba.run`."""

    def __init__(self):
        self.reset()

    def reset(self):
        self.now = datetime.datetime(2026, 10, 27, 5, 0, tzinfo=datetime.UTC)

    def __call__(self):
        return self.now

    def advance(self, **kwargs):
        self.now += datetime.timedelta(**kwargs)


CLOCK = Clock()


@pytest.fixture(autouse=True)
def _clock():
    CLOCK.reset()


def _adder(added: list[int]) -> Callable[[], int]:
    """An `add` callback that records its call and reports success."""

    def add() -> int:
        added.append(1)
        return 0

    return add


def _explode() -> int:
    raise ZeroDivisionError


def _run(api, command, argument=None, detect=lambda: ["198.51.100.7"]):
    return ba.run(command, argument, api, detect=detect, clock=CLOCK)


def _stored(api):
    return ba.entries_of(api.mine()[0])


def test_first_add_creates_the_rule_holding_the_callers_ip(capsys):
    api = FakeCloudflare()
    assert _run(api, "add-current") == 0
    (rule,) = api.mine()
    assert rule["action"] == "block"
    assert ba.ips_of(rule["expression"]) == ["198.51.100.7"]
    assert "PUT" in [method for method, _ in api.calls]
    assert "198.51.100.7" in capsys.readouterr().out


def test_add_and_list_name_the_hosts_the_rule_covers(capsys):
    """Review 2026-11-13: a 403 on bench.rediacc.com (the retired host, frozen rule on the old zone) survived add-current with no hint that the live hosts are the .cloud ones."""
    api = FakeCloudflare()
    _run(api, "add-current")
    out = capsys.readouterr().out
    bench_host = BENCH_ORIGIN.removeprefix("https://")
    assert f"rule covers: {bench_host}, {PROXY_BENCH_HOST}" in out
    assert "bench.rediacc.com" not in out
    _run(api, "list")
    assert f"rule covers: {bench_host}, {PROXY_BENCH_HOST}" in capsys.readouterr().out


def test_list_without_a_rule_names_no_covered_hosts(capsys):
    """Control: with no rule there is nothing covered, only the open-bench line."""
    _run(FakeCloudflare(), "list")
    out = capsys.readouterr().out
    assert "rule covers" not in out
    assert "bench is open to every IP" in out


def test_the_add_command_names_the_covered_hosts_too(capsys):
    """81117cd2.1: `add <ip>` shares the print with add-current; dropping it from that path goes red."""
    api = FakeCloudflare()
    assert _run(api, "add", "198.51.100.9") == 0
    out = capsys.readouterr().out
    assert f"rule covers: {BENCH_ORIGIN.removeprefix('https://')}, {PROXY_BENCH_HOST}" in out


def test_the_rule_blocks_without_a_custom_response():
    """The Free plan refuses a custom response (live 2026-10-26: `not entitled to use a custom response`), so the rule is a plain block and the hint lives in the tooling."""
    api = FakeCloudflare()
    _run(api, "add-current")
    (rule,) = api.mine()
    assert rule["action"] == "block"
    assert "action_parameters" not in rule
    assert ba.HINT.endswith("bench_access add-current")
    expr = rule["expression"]
    for host in HOSTS:
        assert '"%s"' % host in expr
    # The exemption that keeps ops-telemetry-probe.yml working, and nothing wider.
    assert 'http.request.method eq "GET"' in expr
    assert '"/account/api/v1/health" "/v1/health" "/account/api/v1/portal/me"' in expr


def test_add_past_the_limit_evicts_the_oldest():
    api = FakeCloudflare()
    for n in range(1, 8):
        _run(api, "add", "203.0.113.%d" % n)
    (rule,) = api.mine()
    assert ba.ips_of(rule["expression"]) == ["203.0.113.%d" % n for n in range(3, 8)]
    assert len(ba.ips_of(rule["expression"])) == ba.MAX_IPS


def test_readding_an_ip_moves_it_to_the_end_without_eviction():
    api = FakeCloudflare()
    for n in range(1, 6):
        _run(api, "add", "203.0.113.%d" % n)
    _run(api, "add", "203.0.113.1")
    (rule,) = api.mine()
    assert ba.ips_of(rule["expression"]) == [
        "203.0.113.2",
        "203.0.113.3",
        "203.0.113.4",
        "203.0.113.5",
        "203.0.113.1",
    ]


def test_list_remove_and_clear(capsys):
    api = FakeCloudflare()
    _run(api, "add", "203.0.113.1")
    _run(api, "add", "2001:db8::1")
    capsys.readouterr()
    _run(api, "list")
    out = capsys.readouterr().out
    assert "203.0.113.1" in out
    assert "2001:db8::/64" in out
    _run(api, "remove", "203.0.113.1")
    assert ba.ips_of(api.mine()[0]["expression"]) == ["2001:db8::/64"]
    with pytest.raises(ba.AccessError, match="not in the allowlist"):
        _run(api, "remove", "203.0.113.1")
    _run(api, "clear")
    (rule,) = api.mine()
    assert ba.ips_of(rule["expression"]) == []
    assert "ip.src" not in rule["expression"]
    capsys.readouterr()
    _run(api, "list")
    assert "every IP but the health paths is blocked" in capsys.readouterr().out


def test_clear_without_a_rule_does_not_create_one():
    api = FakeCloudflare()
    with pytest.raises(ba.AccessError, match="nothing to clear"):
        _run(api, "clear")
    assert api.ruleset is None


def test_list_without_a_rule_says_bench_is_open(capsys):
    _run(FakeCloudflare(), "list")
    assert "bench is open to every IP" in capsys.readouterr().out


def test_disable_deletes_only_our_rule():
    other = {"id": "keep", "description": "someone else's rule", "action": "block"}
    api = FakeCloudflare(other_rules=[other])
    _run(api, "add", "203.0.113.1")
    assert len(api.ruleset["rules"]) == 2
    _run(api, "disable")
    assert api.ruleset["rules"] == [other]
    _run(api, "disable")  # no rule: a no-op


def test_add_current_uses_the_detected_addresses():
    api = FakeCloudflare()
    _run(api, "add-current", detect=lambda: ["198.51.100.7", "2001:db8::7"])
    assert ba.ips_of(api.mine()[0]["expression"]) == ["198.51.100.7", "2001:db8::/64"]


def test_detect_reads_each_family_and_skips_one_that_fails():
    def fetch(url):
        if "1.1.1.1" in url:
            return "fl=1\nip=198.51.100.7\nloc=XX\n"
        raise OSError("no v6")

    assert ba.detect_public_ips(fetch) == ["198.51.100.7"]


def test_detect_names_the_failure_when_no_family_answers():
    def fetch(_url):
        raise OSError("down")

    with pytest.raises(ba.AccessError, match="could not read this machine's public IP"):
        ba.detect_public_ips(fetch)


def test_a_cidr_or_garbage_is_not_an_address():
    for bad in ("not-an-ip", "1.2.3", "2001:db8::/zz"):
        with pytest.raises(ba.AccessError, match="not a single IP address"):
            ba.normalize_ip(bad)
    assert ba.normalize_ip("203.0.113.9/32") == "203.0.113.9"
    assert ba.normalize_ip(" 2001:0db8:0:0:0:0:0:1 ") == "2001:db8::/64"


def test_a_cloudflare_refusal_is_a_named_error():
    class Refusing(FakeCloudflare):
        def request(self, method, path, body=None):
            if method == "GET":
                return {"success": False, "errors": [{"code": 9109, "message": "Unauthorized"}]}
            return super().request(method, path, body)

    with pytest.raises(ba.AccessError, match="Unauthorized"):
        _run(Refusing(), "list")


def test_hosts_come_from_the_bench_wrangler_configs():
    found = ba.bench_hosts()
    assert BENCH_HOST in found
    assert PROXY_BENCH_HOST in found


def test_the_token_reaches_curl_on_stdin_never_argv(monkeypatch):
    seen: list[tuple[list[str], str | None]] = []

    def fake_run(argv, **kwargs):
        seen.append((argv, kwargs.get("input")))
        return subprocess.CompletedProcess(argv, 0, stdout=json.dumps({"success": True}), stderr="")

    monkeypatch.setattr(cf_auth.subprocess, "run", fake_run)
    api = ba.CloudflareApi(cf_auth.Auth(token=SECRET), sleep=lambda _s: None)
    assert api.request("GET", "/zones/z/rulesets")["success"] is True
    argv, stdin = seen[0]
    assert all(SECRET not in arg for arg in argv)
    assert SECRET in (stdin or "")


def test_a_fresh_token_is_retried_while_cloudflare_propagates(monkeypatch):
    answers = [
        {"success": False, "errors": [{"code": 10000, "message": "Authentication error"}]},
        {"success": False, "errors": [{"code": 10000, "message": "Authentication error"}]},
        {"success": True, "result": {}},
    ]
    monkeypatch.setattr(cf_auth, "curl_json", lambda *_a, **_k: answers.pop(0))
    slept: list[float] = []
    api = ba.CloudflareApi(cf_auth.Auth(token="t"), sleep=slept.append)
    assert api.request("GET", "/x")["success"] is True
    assert slept == [ba.AUTH_RETRY_S, ba.AUTH_RETRY_S]


def test_main_rejects_unknown_verbs_and_wrong_arity():
    assert ba.main([]) == 2
    assert ba.main(["frobnicate"]) == 2
    assert ba.main(["add"]) == 2
    assert ba.main(["list", "extra"]) == 2


def test_main_mints_a_zone_scoped_token_and_destroys_it(monkeypatch):
    events: list[str] = []
    auth = cf_auth.Auth(token="t", created=True)
    monkeypatch.setenv("CF_MANAGEMENT_TOKEN", "x")

    def resolve(purpose, _account_id=cf_auth.DEFAULT_ACCOUNT_ID, zone_id=None):
        events.append("resolve %s %s" % (purpose, zone_id))
        return auth

    monkeypatch.setattr(cf_auth, "resolve_scoped", resolve)
    monkeypatch.setattr(cf_auth, "await_propagation", lambda _a: 0.0)
    monkeypatch.setattr(cf_auth, "self_destruct", lambda _a: events.append("destroy"))
    monkeypatch.setattr(ba, "run", lambda *_a, **_k: 0)
    assert ba.main(["list"]) == 0
    assert events == ["resolve bench-access %s" % ba.ZONE_ID, "destroy"]


def test_cf_auth_mints_the_zone_waf_group_on_the_zone_only(monkeypatch):
    posted: list[dict] = []

    def curl_json(_method, url, _headers, body=None, **_k):
        if url.endswith("/user"):
            return {"result": {"id": "u1"}}
        if url.endswith("/permission_groups"):
            return {
                "result": [
                    {"name": "Zone WAF Write", "id": "waf", "scopes": [cf_auth.ZONE_SCOPE]},
                    {"name": "API Tokens Write", "id": "ignored", "scopes": ["x"]},
                ]
            }
        posted.append(json.loads(body))
        return {"result": {"value": "minted"}}

    monkeypatch.setattr(cf_auth, "curl_json", curl_json)
    auth = cf_auth.create_scoped_token("k", "e@x", "bench-access", zone_id="zone9")
    policies = posted[0]["policies"]
    assert policies[0]["resources"] == {"%s.zone9" % cf_auth.ZONE_SCOPE: "*"}
    assert policies[0]["permission_groups"] == [{"id": "waf"}]
    assert len(policies) == 2  # the zone policy and the user-scoped self-destruct pair
    assert auth.token == "minted"
    with pytest.raises(cf_auth.CfAuthError, match="needs a zone id"):
        cf_auth.create_scoped_token("k", "e@x", "bench-access")


def test_each_ip_carries_its_add_time_in_the_rule_description():
    api = FakeCloudflare()
    _run(api, "add", "203.0.113.1")
    CLOCK.advance(hours=3)
    _run(api, "add", "203.0.113.2")
    (rule,) = api.mine()
    assert rule["description"] == (
        ba.RULE_DESCRIPTION
        + " | added 203.0.113.1=2026-10-27T05:00:00Z 203.0.113.2=2026-10-27T08:00:00Z"
    )
    assert [ip for ip, _ in _stored(api)] == ["203.0.113.1", "203.0.113.2"]


def test_an_ip_older_than_three_days_is_dropped_before_adding():
    api = FakeCloudflare()
    _run(api, "add", "203.0.113.1")
    CLOCK.advance(days=2, hours=23)
    _run(api, "add", "203.0.113.2")
    assert [ip for ip, _ in _stored(api)] == ["203.0.113.1", "203.0.113.2"]
    CLOCK.advance(hours=2)  # .1 is now 3d 1h old, .2 is 2h old
    _run(api, "add", "203.0.113.3")
    assert [ip for ip, _ in _stored(api)] == ["203.0.113.2", "203.0.113.3"]


def test_expiry_applies_to_remove_and_clear_runs_too():
    api = FakeCloudflare()
    _run(api, "add", "203.0.113.1")
    _run(api, "add", "203.0.113.2")
    CLOCK.advance(days=8)
    with pytest.raises(ba.AccessError, match="not in the allowlist"):
        _run(api, "remove", "203.0.113.1")  # already expired, so not live
    _run(api, "clear")
    assert _stored(api) == []


def test_readding_a_live_ip_refreshes_its_stamp():
    api = FakeCloudflare()
    _run(api, "add", "203.0.113.1")
    CLOCK.advance(days=2)
    _run(api, "add", "203.0.113.1")
    CLOCK.advance(days=2)  # 4 days after the first add, 2 after the refresh
    _run(api, "add", "203.0.113.2")
    stored = dict(_stored(api))
    assert set(stored) == {"203.0.113.1", "203.0.113.2"}
    assert stored["203.0.113.1"] == CLOCK.now - datetime.timedelta(days=2)


def test_the_cap_counts_after_expiry():
    api = FakeCloudflare()
    for n in range(1, 6):
        _run(api, "add", "203.0.113.%d" % n)
        CLOCK.advance(hours=12)
    CLOCK.advance(hours=13)  # .1 is 73h old and .2 is 61h old at the next run: .1 expires
    _run(api, "add", "203.0.113.9")
    ips = [ip for ip, _ in _stored(api)]
    assert ips == ["203.0.113.%d" % n for n in (2, 3, 4, 5, 9)]  # five, none evicted
    _run(api, "add", "203.0.113.10")
    ips = [ip for ip, _ in _stored(api)]
    assert ips == ["203.0.113.%d" % n for n in (3, 4, 5, 9, 10)]  # now the cap evicts the oldest


def test_a_legacy_ip_with_no_stamp_is_expired(capsys):
    legacy = {
        "id": "old",
        "description": ba.RULE_DESCRIPTION,
        "action": "block",
        "expression": ba.expression(HOSTS, ["192.0.2.1", "192.0.2.2"]),
    }
    api = FakeCloudflare(other_rules=[legacy])
    _run(api, "list")
    assert "no add time" in capsys.readouterr().out
    _run(api, "add", "203.0.113.1")
    assert [ip for ip, _ in _stored(api)] == ["203.0.113.1"]
    assert "192.0.2" not in api.mine()[0]["expression"]


def test_a_partly_stamped_description_expires_only_the_unstamped():
    api = FakeCloudflare()
    _run(api, "add", "203.0.113.1")
    rule = api.mine()[0]
    rule["expression"] = ba.expression(HOSTS, ["203.0.113.1", "192.0.2.5"])
    _run(api, "add", "203.0.113.2")
    assert [ip for ip, _ in _stored(api)] == ["203.0.113.1", "203.0.113.2"]


def test_a_clock_with_microseconds_still_reads_back_equal():
    api = FakeCloudflare()
    CLOCK.now = CLOCK.now.replace(microsecond=506870)
    assert _run(api, "add", "203.0.113.1") == 0
    assert _stored(api)[0][1] == CLOCK.now.replace(microsecond=0)


def test_an_ipv6_address_is_stored_as_its_slash_64_in_the_cloudflare_set():
    api = FakeCloudflare()
    _run(api, "add", "2001:a61:50d0:3b01:ccbd:c78c:8df7:242c")
    (rule,) = api.mine()
    assert "ip.src in {2001:a61:50d0:3b01::/64}" in rule["expression"]
    assert "=2026-10-27T05:00:00Z" in rule["description"]
    assert [ip for ip, _ in _stored(api)] == ["2001:a61:50d0:3b01::/64"]


def test_readding_inside_a_slash_64_refreshes_that_one_entry():
    api = FakeCloudflare()
    _run(api, "add", "2001:db8:1:2:aaaa::1")
    _run(api, "add", "203.0.113.1")
    CLOCK.advance(days=2)
    _run(api, "add", "2001:db8:1:2:bbbb::2")
    stored = dict(_stored(api))
    assert list(stored) == ["203.0.113.1", "2001:db8:1:2::/64"]
    assert stored["2001:db8:1:2::/64"] == CLOCK.now


def test_remove_by_address_removes_its_slash_64():
    api = FakeCloudflare()
    _run(api, "add", "2001:db8:1:2:aaaa::1")
    _run(api, "remove", "2001:db8:1:2:cccc::9")
    assert _stored(api) == []


def test_a_broad_ipv6_prefix_or_an_ipv4_range_is_refused():
    for bad in ("2001:db8::/32", "2001:db8:1:2::/63", "2001:db8::/1", "203.0.113.0/24"):
        with pytest.raises(ba.AccessError, match="refusing"):
            ba.normalize_ip(bad)
    assert ba.normalize_ip("2001:db8:1:2::5/128") == "2001:db8:1:2::5/128"
    assert ba.normalize_ip("2001:db8:1:2:3::/80") == "2001:db8:1:2:3::/80"
    assert ba.normalize_ip("2001:db8:1:2:9::7/64") == "2001:db8:1:2::/64"


def test_a_bare_ipv6_in_an_existing_rule_reads_as_its_slash_64():
    legacy = {
        "id": "old",
        "description": ba.RULE_DESCRIPTION + " | added 2001:db8::1=2026-10-27T04:00:00Z",
        "action": "block",
        "expression": ba.expression(HOSTS, ["2001:db8::1"]),
    }
    api = FakeCloudflare(other_rules=[legacy])
    _run(api, "add", "2001:db8::77")
    assert [ip for ip, _ in _stored(api)] == ["2001:db8::/64"]


def test_a_bare_ipv6_legacy_entry_keeps_its_stamp_under_the_slash_64():
    legacy = {
        "id": "old",
        "description": ba.RULE_DESCRIPTION + " | added 2001:db8::1=2026-10-27T04:00:00Z",
        "action": "block",
        "expression": ba.expression(HOSTS, ["2001:db8::1"]),
    }
    # the stamp was written under the bare address and applies to the same address read back as its /64
    (entry,) = ba.entries_of(legacy)
    assert entry[0] == "2001:db8::/64"
    assert entry[1] == datetime.datetime(2026, 10, 27, 4, tzinfo=datetime.UTC)


def test_a_malformed_stamp_pair_is_skipped_and_that_address_is_legacy():
    stamps = ba.stamps_of(
        ba.RULE_DESCRIPTION + ba.STAMP_MARK + "203.0.113.1=garbage 203.0.113.2=2026-10-27T04:00:00Z"
        " not-an-ip=2026-10-27T04:00:00Z"
    )
    assert list(stamps) == ["203.0.113.2"]
    rule = {
        "description": ba.RULE_DESCRIPTION + ba.STAMP_MARK + "203.0.113.1=garbage",
        "expression": ba.expression(HOSTS, ["203.0.113.1"]),
    }
    assert ba.entries_of(rule) == [("203.0.113.1", None)]
    # a legacy entry is dropped by the next mutating run (fail closed: an unreadable age never becomes an allowance)
    kept, dropped = ba.live_entries(ba.entries_of(rule), CLOCK.now)
    assert kept == []
    assert dropped == ["203.0.113.1"]


def test_only_the_exact_marker_or_the_marker_with_stamps_is_ours():
    assert ba.is_ours({"description": ba.RULE_DESCRIPTION})
    assert ba.is_ours({"description": ba.RULE_DESCRIPTION + ba.STAMP_MARK + "203.0.113.1=x"})
    assert not ba.is_ours({"description": ba.RULE_DESCRIPTION + " (copy for staging)"})
    assert not ba.is_ours({"description": "other"})
    assert not ba.is_ours({})


def test_host_detection_needs_wsl_and_asks_each_family(capsys):
    asked: list[str] = []

    def powershell(command):
        asked.append(command)
        if "api64" in command:
            return "2001:a61:50d0:3b01:ccbd:c78c:8df7:242c\r\n"
        raise OSError("no v4")

    assert ba.detect_host_ips(powershell, wsl=False) == []
    assert asked == []
    assert ba.detect_host_ips(powershell, wsl=True) == ["2001:a61:50d0:3b01:ccbd:c78c:8df7:242c"]
    assert len(asked) == 2
    assert "api.ipify.org; skipped" in capsys.readouterr().out


def test_wsl_is_detected_from_the_interop_marker_or_the_distro_name(monkeypatch):
    monkeypatch.setattr(ba.os.path, "exists", lambda _p: False)
    monkeypatch.delenv("WSL_DISTRO_NAME", raising=False)
    assert ba.in_wsl() is False
    monkeypatch.setenv("WSL_DISTRO_NAME", "Ubuntu")
    assert ba.in_wsl() is True
    monkeypatch.delenv("WSL_DISTRO_NAME")
    monkeypatch.setattr(ba.os.path, "exists", lambda p: p == ba.WSL_MARKER)
    assert ba.in_wsl() is True


def test_detect_current_merges_the_host_and_survives_a_dead_trace():
    both = ba.detect_current(lambda: ["62.0.0.1"], lambda: ["62.0.0.1", "2001:db8:1:2::9"])
    assert both == ["62.0.0.1", "2001:db8:1:2::9"]

    def dead():
        raise ba.AccessError("down")

    assert ba.detect_current(dead, lambda: ["2001:db8:1:2::9"]) == ["2001:db8:1:2::9"]
    with pytest.raises(ba.AccessError):
        ba.detect_current(dead, list)


def test_preflight_skips_when_bench_already_answers(capsys):
    added: list[int] = []
    rc = ba.preflight(probes=(lambda: 302, lambda: 200), add=_adder(added), environ={})
    assert rc == 0
    assert added == []
    assert "reachable (302, 200)" in capsys.readouterr().out


def test_preflight_adds_on_a_403_from_any_egress():
    added: list[int] = []
    rc = ba.preflight(probes=(lambda: 302, lambda: 403), add=_adder(added), environ={})
    assert rc == 0
    assert added == [1]


def test_preflight_a_failing_host_probe_does_not_hide_a_local_403():
    added: list[int] = []

    def host():
        raise ValueError("invalid literal for int(): 'err'")

    rc = ba.preflight(probes=(lambda: 403, host), add=_adder(added), environ={})
    assert rc == 0
    assert added == [1]
    rc = ba.preflight(probes=(host, lambda: 403), add=_adder(added), environ={})
    assert added == [1, 1]


@pytest.mark.parametrize(
    "error",
    [
        RuntimeError("no event loop"),
        ba.AccessError("no zone"),
        cf_auth.CfAuthError("token refused"),
        SystemExit(2),
        OSError("powershell exit 1"),
    ],
    ids=lambda e: type(e).__name__,
)
def test_preflight_no_probe_failure_type_hides_another_egress_403(error, capsys):
    """Review ffd17636.1: every type the outer handler skips is also caught per probe, so the other egress's 403 is still judged."""
    added: list[int] = []

    def host():
        raise error

    for probes in ((lambda: 403, host), (host, lambda: 403)):
        assert ba.preflight(probes=probes, add=_adder(added), environ={}) == 0
    assert added == [1, 1]
    assert "answered 403" in capsys.readouterr().out
    # Alone, the same failure is the printed skip, never a traceback.
    assert ba.preflight(probes=(host,), add=_explode, environ={}) == 0
    assert "skipped (%s" % type(error).__name__ in capsys.readouterr().out


def test_preflight_survives_a_malformed_http_reply(capsys):
    def bad_status():
        raise http.client.BadStatusLine("")

    assert ba.preflight(probes=(bad_status,), add=lambda: 0, environ={}) == 0
    assert "skipped (BadStatusLine" in capsys.readouterr().out


def test_preflight_does_nothing_under_ci(capsys):
    def boom():
        raise AssertionError("probed under CI")

    assert ba.preflight(probes=(boom,), add=boom, environ={"CI": "true"}) == 0
    assert "skipped under CI" in capsys.readouterr().out


def test_preflight_never_fails(capsys):
    def offline():
        raise OSError("offline")

    def bad_add():
        raise ba.AccessError("cloudflare said no")

    assert ba.preflight(probes=(offline,), add=lambda: 1, environ={}) == 0
    assert ba.preflight(probes=(lambda: 403,), add=bad_add, environ={}) == 0
    assert ba.preflight(probes=(lambda: 403,), add=lambda: 1, environ={}) == 0
    out = capsys.readouterr().out
    assert "skipped (OSError: offline)" in out
    assert "cloudflare said no" in out
    assert "add-current exited 1" in out


def test_main_preflight_returns_zero_without_credentials(monkeypatch):
    monkeypatch.setenv("CI", "true")
    assert ba.main(["preflight"]) == 0


def _blocked(
    expr: str,
    *,
    method: str,
    path: str,
    ip: str,
    host: str = BENCH_HOST,
    at: datetime.datetime | None = None,
) -> bool:
    """Evaluate the rule expression for one request by its own clauses: the rule is `(host) and (not ip) and (not (...exempt...))`, and a request is blocked when every clause holds."""
    clauses = expr[1:-1].split(") and (")
    for clause in clauses:
        if clause.startswith("http.host in"):
            holds = '"%s"' % host in clause
        elif clause.startswith("not ip.src in"):
            holds = ip not in clause[clause.index("{") + 1 : clause.index("}")].split()
        elif clause.startswith("not (http.host eq"):
            assert at is not None, "a rule with a door is judged at a time"
            holds = not _through_the_door("(%s)" % clause, host=host, ip=ip, at=at)
        elif clause.startswith("not ("):
            exempt = False
            for alt in clause[len("not (") : -1].split(" or "):
                m = alt.split(" and ")
                want_method = m[0].split('"')[1]
                paths = (
                    m[1].split("{")[1].rstrip("}").replace('"', "").split()
                    if " in {" in m[1]
                    else [m[1].split('"')[1]]
                )
                exempt = exempt or (method == want_method and path in paths)
            holds = not exempt
        else:
            raise AssertionError("unknown clause: " + clause)
        if not holds:
            return False
    return True


def test_the_rule_exempts_only_a_get_of_the_health_paths():
    """ops-telemetry-probe.yml probes the health paths from runners with no fixed IP, so a GET of exactly those is open from any address and nothing broader is."""
    expr = ba.expression(HOSTS, ["198.51.100.7"])
    stranger = "203.0.113.9"
    assert not _blocked(expr, method="GET", path="/v1/health", ip=stranger)
    assert not _blocked(expr, method="GET", path="/account/api/v1/health", ip=stranger)
    assert not _blocked(expr, method="GET", path="/account/api/v1/portal/me", ip=stranger)
    assert _blocked(expr, method="POST", path="/account/api/v1/portal/me", ip=stranger)
    assert _blocked(expr, method="GET", path="/account/api/v1/portal/me/x", ip=stranger)
    assert _blocked(expr, method="POST", path="/v1/health", ip=stranger)
    assert _blocked(expr, method="GET", path="/v1/health/x", ip=stranger)
    assert _blocked(expr, method="POST", path="/account/api/v1/auth/login", ip=stranger)
    assert _blocked(expr, method="POST", path="/account/api/v1/webhooks/stripe", ip=stranger), (
        "the retired Stripe webhook route is no longer exempt"
    )
    # The rule covers both bench hosts with the same exemption.
    assert not _blocked(expr, method="GET", path="/v1/health", ip=stranger, host=PROXY_BENCH_HOST)


def test_an_allowlisted_ip_passes_login_and_root():
    expr = ba.expression(HOSTS, ["198.51.100.7"])
    for method, path in (("POST", "/account/api/v1/auth/login"), ("GET", "/")):
        assert not _blocked(expr, method=method, path=path, ip="198.51.100.7")


def test_with_no_ips_only_the_exempt_requests_pass():
    expr = ba.expression(HOSTS, [])
    assert not _blocked(expr, method="GET", path="/v1/health", ip="203.0.113.9")
    assert _blocked(expr, method="POST", path="/account/api/v1/auth/login", ip="203.0.113.9")


def test_the_shipped_pinned_file_names_hostinger_ipv4_and_ipv6():
    raw = json.loads(ba.paths.repo_root().joinpath(*ba.PINNED_FILE).read_text())
    assert {e["label"] for e in raw["entries"]} == {"hostinger"}
    assert {e["plan"] for e in raw["entries"]} == {"PLAN-hostinger-to-bench.md"}
    assert all(e["reason"] for e in raw["entries"])
    assert REAL_LOAD_PINNED() == [PIN4, PIN6]


def test_load_pinned_refuses_a_malformed_file(tmp_path):
    cfg = tmp_path / ".ci" / "config"
    cfg.mkdir(parents=True)
    (cfg / "bench-access-pinned.json").write_text('{"entries": [{"ip": "1.2.3.4"}]}')
    with pytest.raises(ba.AccessError, match=r"bench-access-pinned\.json"):
        REAL_LOAD_PINNED(tmp_path)


def _pinned_rule_api():
    PINS[:] = [PIN4, PIN6]
    api = FakeCloudflare()
    assert _run(api, "add-current", detect=lambda: ["198.51.100.7"]) == 0
    return api


def _stored_ips(api):
    return [ip for ip, _ in _stored(api)]


def test_a_first_write_includes_every_pin_first():
    assert _stored_ips(_pinned_rule_api()) == [PIN4, PIN6, "198.51.100.7"]


def test_a_pinned_entry_survives_fifteen_days_and_a_full_rotating_list():
    api = _pinned_rule_api()
    for day in range(30):
        CLOCK.advance(
            hours=12
        )  # two runs a day, so the newest five stay inside the three-day expiry
        assert _run(api, "add-current", detect=lambda d=day: ["203.0.113.%d" % d]) == 0
    stored = _stored_ips(api)
    assert stored[:2] == [PIN4, PIN6]
    assert len(stored) == 2 + ba.MAX_IPS
    assert "203.0.113.29" in stored


def test_pinned_entries_do_not_count_toward_the_cap():
    api = _pinned_rule_api()
    for n in range(ba.MAX_IPS - 1):
        _run(api, "add", "192.0.2.%d" % n)
    stored = _stored_ips(api)
    assert len(stored) == 2 + ba.MAX_IPS
    assert "198.51.100.7" in stored


def test_remove_refuses_a_pinned_entry_naming_the_file():
    api = _pinned_rule_api()
    with pytest.raises(ba.AccessError, match=r"bench-access-pinned\.json"):
        _run(api, "remove", PIN4)
    with pytest.raises(ba.AccessError, match=r"bench-access-pinned\.json"):
        _run(api, "remove", "2a02:4780:c:e9b5::7")  # inside the pinned /64
    assert PIN4 in _stored_ips(api)


def test_clear_refuses_while_anything_is_pinned_and_works_without_pins():
    api = _pinned_rule_api()
    with pytest.raises(ba.AccessError, match=r"bench-access-pinned\.json"):
        _run(api, "clear")
    assert len(_stored(api)) == 3
    PINS[:] = []
    assert _run(api, "clear") == 0
    assert _stored(api) == []


def test_disable_with_pins_deletes_the_rule_and_the_next_add_writes_the_pins_back():
    """e3c2d2ef.2: `disable` is the one verb that drops pins, on purpose; they return with the next mutating run."""
    api = _pinned_rule_api()
    assert _run(api, "disable") == 0
    assert api.ruleset["rules"] == []
    assert _run(api, "add-current", detect=lambda: ["198.51.100.9"]) == 0
    assert _stored_ips(api) == [PIN4, PIN6, "198.51.100.9"]


def test_after_disable_add_writes_the_pins_back_and_remove_refuses():
    """a251284d.2: the module doc names `add` and `remove` after `disable`; `add` restores the pins, `remove` has no rule to edit."""
    api = _pinned_rule_api()
    assert _run(api, "disable") == 0
    with pytest.raises(ba.AccessError, match="not in the allowlist"):
        _run(api, "remove", "198.51.100.7")
    assert api.ruleset["rules"] == []
    assert _run(api, "add", "198.51.100.9") == 0
    assert _stored_ips(api) == [PIN4, PIN6, "198.51.100.9"]


def test_a_hand_deleted_pin_returns_on_the_next_add_current():
    api = _pinned_rule_api()
    api.mine()[0]["expression"] = ba.expression(HOSTS, ["198.51.100.7"])
    assert PIN4 not in _stored_ips(api)
    _run(api, "add-current", detect=lambda: ["198.51.100.7"])
    assert _stored_ips(api)[:2] == [PIN4, PIN6]


def test_an_unstamped_pin_is_kept_not_dropped_as_legacy():
    PINS[:] = [PIN4]
    api = FakeCloudflare()
    _run(api, "add", "198.51.100.7")
    api.mine()[0]["description"] = ba.RULE_DESCRIPTION  # strip every stamp
    _run(api, "add", "198.51.100.8")
    assert PIN4 in _stored_ips(api)


def test_list_marks_pinned_entries(capsys):
    api = _pinned_rule_api()
    capsys.readouterr()
    _run(api, "list")
    out = capsys.readouterr().out
    assert out.count("pinned (never expires") == 2
    assert "198.51.100.7  added" in out


def test_verify_pinned_exits_1_when_a_pin_is_absent_and_0_when_present(capsys):
    api = _pinned_rule_api()
    assert _run(api, "verify-pinned") == 0
    api.mine()[0]["expression"] = ba.expression(HOSTS, [PIN4])
    assert _run(api, "verify-pinned") == 1
    assert PIN6 in capsys.readouterr().out


def test_verify_pinned_exits_1_without_a_rule_and_writes_nothing():
    PINS[:] = [PIN4]
    api = FakeCloudflare()
    assert _run(api, "verify-pinned") == 1
    assert [m for m, _ in api.calls if m != "GET"] == []


def test_verify_pinned_is_a_known_verb_of_arity_zero():
    assert ba.VERBS["verify-pinned"] == 0


REAL_BENCH_HOSTS = ba.bench_hosts


def _bench_tree(root, files: dict[str, str]):
    """A `workers/` tree under `root` holding one wrangler file per `workers/<dir>/<name>` key."""
    for rel, host in files.items():
        path = root / "workers" / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('routes = [{ pattern = "%s", custom_domain = true }]\n' % host)


def test_hosts_include_every_regional_bench_toml(tmp_path):
    _bench_tree(
        tmp_path,
        {
            "account/wrangler.bench-eu.toml": "bench.example.test",
            "account/wrangler.bench-us.toml": "bench-us.example.test",
            "account/wrangler.bench-asia.toml": "bench-asia.example.test",
            "proxy/wrangler.bench-us.toml": "proxy.bench-us.example.test",
        },
    )
    assert REAL_BENCH_HOSTS(tmp_path) == [
        "bench-asia.example.test",
        "bench-us.example.test",
        "bench.example.test",
        "proxy.bench-us.example.test",
    ]


def test_hosts_ignore_a_non_bench_wrangler_file(tmp_path):
    _bench_tree(
        tmp_path,
        {
            "account/wrangler.bench-us.toml": "bench-us.example.test",
            "account/wrangler.eu.toml": "eu.example.test",
            "account/wrangler.toml": "stable.example.test",
        },
    )
    assert REAL_BENCH_HOSTS(tmp_path) == ["bench-us.example.test"]


def test_the_committed_tree_lists_every_regional_account_and_proxy_host():
    found = REAL_BENCH_HOSTS()
    for region in ("us", "asia"):
        assert f"bench-{region}.rediacc.cloud" in found
        assert f"proxy.bench-{region}.rediacc.cloud" in found


def test_a_stored_job_token_skips_the_profile_reexec(monkeypatch):
    for name in ("CF_MANAGEMENT_TOKEN", "CF_GLOBAL_API_KEY", "CF_EMAIL", "REDIACC_BWS_PROFILES"):
        monkeypatch.delenv(name, raising=False)
    monkeypatch.setenv("CF_JOB_TOKEN", "stored")
    assert ba._reexec_under_profile(["list"]) is None


def test_is_edge_block_tells_cloudflares_block_from_an_api_refusal():
    assert ba.is_edge_block(403, {}, "<title>Attention Required! | Cloudflare</title>")
    assert ba.is_edge_block(403, {"CF-Mitigated": "block"}, b"")
    assert ba.is_edge_block(403, {}, b"error code: 1020")
    assert not ba.is_edge_block(403, {}, '{"error": "Not your organization"}')
    assert not ba.is_edge_block(401, {"cf-mitigated": "block"}, "")
    assert not ba.is_edge_block(403, None, b"")


class StampDroppingCloudflare(FakeCloudflare):
    """A Cloudflare that stores the expression whole but cuts the description back to its marker."""

    def request(self, method, path, body=None):
        if body is not None and "description" in body:
            body = {**body, "description": ba.RULE_DESCRIPTION}
        elif body is not None and "rules" in body:
            body = {"rules": [{**r, "description": ba.RULE_DESCRIPTION} for r in body["rules"]]}
        return super().request(method, path, body)


def test_a_write_whose_ips_read_back_is_a_success_even_when_stamps_are_not_kept(capsys, caplog):
    PINS[:] = [PIN4, PIN6]
    api = StampDroppingCloudflare()
    assert _run(api, "add-current") == 0
    assert set(ba.ips_of(api.mine()[0]["expression"])) == {PIN4, PIN6, "198.51.100.7"}
    assert "after writing" not in capsys.readouterr().err + caplog.text


def test_a_write_whose_ips_do_not_read_back_is_still_a_failure():
    class Lossy(FakeCloudflare):
        def request(self, method, path, body=None):
            answer = super().request(method, path, body)
            if method == "PUT":
                self.ruleset["rules"][0]["expression"] = ba.expression(HOSTS, ["192.0.2.1"])
            return answer

    with pytest.raises(ba.AccessError, match="after writing"):
        _run(Lossy(), "add-current")


MCP = "mcp.bench-eu.rediacc.cloud"
START = datetime.datetime(2026, 12, 25, 7, 0, tzinfo=datetime.UTC)


def _minutes(n: int) -> Callable[[], datetime.datetime]:
    return lambda: START + datetime.timedelta(minutes=n)


def _through_the_door(expr: str, *, host: str, ip: str, at: datetime.datetime) -> bool:
    """Whether the rule's own door clause lets this request pass, read clause by clause as Cloudflare does."""
    found = ba.DOOR_RE.search(expr)
    return (
        found is not None
        and host == found.group(1)
        and any(ipaddress.ip_address(ip) in ipaddress.ip_network(r) for r in found.group(2).split())
        and at.timestamp() < int(found.group(3))
    )


@pytest.fixture
def door_api(monkeypatch):
    monkeypatch.setattr(ba, "bench_hosts", lambda _root=None: [*HOSTS, MCP])
    api = FakeCloudflare()
    ba.run("add", "198.51.100.7", api, clock=_minutes(0))
    return api


def test_the_door_lets_one_client_reach_one_host_for_a_time(door_api, capsys):
    assert ba.run("open-door", "claude", door_api, clock=_minutes(0)) == 0
    (rule,) = door_api.mine()
    expr = rule["expression"]
    inside, outside = "160.79.104.9", "203.0.113.9"
    soon = START + datetime.timedelta(minutes=ba.DOOR_MINUTES - 1)
    late = START + datetime.timedelta(minutes=ba.DOOR_MINUTES)
    call = {"method": "POST", "path": "/g/abc"}
    assert not _blocked(expr, host=MCP, ip=inside, at=soon, **call)
    assert _blocked(expr, host=MCP, ip=inside, at=late, **call), "it shuts itself"
    assert _blocked(expr, host=MCP, ip=outside, at=soon, **call)
    assert _blocked(expr, host=BENCH_HOST, ip=inside, at=soon, **call)
    assert not _blocked(expr, host=BENCH_HOST, ip="198.51.100.7", at=soon, **call)
    assert ba.ips_of(expr) == [ip for ip, _ in ba.current_entries(door_api) or []]
    assert ba.ips_of(expr)[-1] == "198.51.100.7"
    assert ba.ips_of(expr)[:-1] == ba.load_pinned()
    assert "until 2026-12-25T09:00:00Z" in capsys.readouterr().out


def test_close_door_leaves_the_rule_as_it_was_before(door_api):
    before = door_api.mine()[0]["expression"]
    ba.run("open-door", "claude", door_api, clock=_minutes(1))
    assert door_api.mine()[0]["expression"] != before
    ba.run("close-door", None, door_api, clock=_minutes(2))
    assert door_api.mine()[0]["expression"] == before


@pytest.mark.parametrize(("minute", "still"), [(30, True), (ba.DOOR_MINUTES + 1, False)])
def test_another_verb_keeps_an_open_door_and_drops_one_that_ran_out(door_api, minute, still):
    ba.run("open-door", "claude", door_api, clock=_minutes(0))
    ba.run("add", "198.51.100.8", door_api, clock=_minutes(minute))
    expr = door_api.mine()[0]["expression"]
    assert (ba.DOOR_RE.search(expr) is not None) is still
    assert ba.ips_of(expr)[-2:] == ["198.51.100.7", "198.51.100.8"]


def test_the_door_is_refused_for_an_unknown_client_and_without_the_rule(door_api):
    with pytest.raises(ba.AccessError, match="known: claude"):
        ba.run("open-door", "cursor", door_api, clock=_minutes(0))
    for verb, argument in (("open-door", "claude"), ("close-door", None)):
        with pytest.raises(ba.AccessError, match="no bench allowlist rule"):
            ba.run(verb, argument, FakeCloudflare(), clock=_minutes(0))


def test_a_door_that_cloudflare_did_not_store_is_an_error(door_api, monkeypatch):
    real = door_api.request

    def forgetful(method, path, body=None):
        if body and "expression" in body:
            body = {
                **body,
                "expression": body["expression"].split(") and (not (http.host")[0] + ")",
            }
        return real(method, path, body)

    monkeypatch.setattr(door_api, "request", forgetful)
    with pytest.raises(ba.AccessError, match="not as intended"):
        ba.run("open-door", "claude", door_api, clock=_minutes(0))
