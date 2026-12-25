"""`rediacc_ci.ops.zaraz_config` over a recording transport: no network."""

from __future__ import annotations

import copy
import re

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import zaraz_config as zc

ENV = {
    "PUBLIC_GA4_MEASUREMENT_ID": "G-TEST000000",
    "PUBLIC_GOOGLE_ADS_ID": "AW-123456789",
    "GOOGLE_ADS_SIGNUP_LABEL": "AbC-label",
    "PUBLIC_LINKEDIN_PARTNER_ID": "1234567",
    "PUBLIC_META_PIXEL_ID": "123456789012345",
    "META_CONVERSIONS_ACCESS_TOKEN": "meta-secret-value",
    "CLOUDFLARE_ZARAZ_TOKEN": "zone-secret-value",
}
GA_ONLY = {k: ENV[k] for k in ("PUBLIC_GA4_MEASUREMENT_ID", "CLOUDFLARE_ZARAZ_TOKEN")}


def fresh() -> dict:
    """A zone nobody has configured, as the API answers it."""
    return {
        "dataLayer": True,
        "debugKey": "live-debug-key",
        "settings": {"autoInjectScript": True, "initPath": "/i"},
        "tools": {},
        "triggers": {},
        "variables": {},
        "zarazVersion": 43,
        "consent": {"enabled": False},
    }


class Zone:
    """The settings endpoints of one zone, in memory."""

    def __init__(self, live: dict | None = None, workflow: str = "preview"):
        self.live = live or fresh()
        self.workflow = workflow
        self.calls: list[tuple[str, str]] = []

    def __call__(self, method: str, leaf: str, body: dict | None = None):
        self.calls.append((method, leaf))
        if (method, leaf) == ("GET", "config"):
            return copy.deepcopy(self.live)
        if (method, leaf) == ("GET", "workflow"):
            return self.workflow
        if (method, leaf) == ("PUT", "config"):
            assert body is not None
            self.live = copy.deepcopy(body)
            return body
        assert (method, leaf) == ("POST", "publish")
        return "Config has been published successfully"

    def writes(self) -> list[tuple[str, str]]:
        return [c for c in self.calls if c[0] != "GET"]


def run(argv: list[str], zone: Zone, env: dict | None = None) -> int:
    return zc.run(argv, ENV if env is None else env, zone)


def test_only_tools_with_an_identifier_are_wanted():
    want = zc.wanted(zc.load(), zc.load_tools(), GA_ONLY)
    assert [t["component"] for t in want["tools"].values()] == ["google-analytics_v4"]
    assert "$when" not in str(want)


def test_the_google_ads_number_loses_its_prefix():
    tools = zc.wanted(zc.load(), zc.load_tools(), ENV)["tools"].values()
    ads = next(t for t in tools if t["component"] == "google-ads")
    assert ads["settings"]["conversionId"] == "123456789"


def actions(env: dict, component: str) -> dict[str, dict]:
    tools = zc.wanted(zc.load(), zc.load_tools(), env)["tools"].values()
    tool = next(t for t in tools if t["component"] == component)
    return {
        "%s %s" % (a["firingTriggers"][0], a["actionType"]): a["data"]
        for a in tool["actions"].values()
    }


@pytest.mark.parametrize(
    ("component", "name", "key"),
    [
        ("google-ads", "GOOGLE_ADS_QUOTE_LABEL", "label"),
        ("linkedin", "LINKEDIN_SIGNUP_CONVERSION_ID", "conversionId"),
        ("linkedin", "LINKEDIN_QUOTE_CONVERSION_ID", "conversionId"),
    ],
)
def test_a_conversion_exists_only_with_its_own_value(component, name, key):
    without = actions(ENV, component)
    with_it = actions({**ENV, name: "987"}, component)
    added = [data for at, data in with_it.items() if at not in without]
    assert [data[key] for data in added] == ["987"]


def test_meta_gets_what_a_website_event_must_carry():
    """Meta requires client_user_agent for website events; the component drops it together with the IP address."""
    want = zc.wanted(zc.load(), zc.load_tools(), ENV)
    meta = next(t for t in want["tools"].values() if t["component"] == "facebook-pixel")
    assert meta["settings"]["hideClientIP"] is False
    assert want["settings"]["hideIPAddress"] is True
    assert "client_network_requests" not in meta["permissions"]
    assert {"sgnp event", "qute event"} <= actions(ENV, "facebook-pixel").keys()


def test_a_tool_with_half_its_values_is_refused_by_name():
    env = {k: v for k, v in ENV.items() if k != "META_CONVERSIONS_ACCESS_TOKEN"}
    with pytest.raises(zc.ZarazError, match="META_CONVERSIONS_ACCESS_TOKEN"):
        zc.wanted(zc.load(), zc.load_tools(), env)


@pytest.mark.parametrize("purpose", [None, "", "gone"])
def test_a_tool_without_a_purpose_is_refused(purpose):
    doc = zc.load()
    tool = next(iter(doc["tools"].values()))
    tool.pop("defaultPurpose")
    if purpose is not None:
        tool["defaultPurpose"] = purpose
    with pytest.raises(zc.ZarazError, match="purpose"):
        zc.wanted(doc, zc.load_tools(), ENV)


@pytest.mark.parametrize(
    ("block", "key", "value"),
    [("settings", "autoInjectScript", True), ("consent", "enabled", False)],
)
def test_a_configuration_that_skips_consent_is_refused(block, key, value):
    doc = zc.load()
    doc[block][key] = value
    with pytest.raises(zc.ZarazError, match=key if block == "settings" else "consent"):
        zc.wanted(doc, zc.load_tools(), ENV)


def test_the_default_shows_the_difference_and_writes_nothing(capsys):
    zone = Zone()
    assert run([], zone) == 0
    assert zone.writes() == []
    out = capsys.readouterr().out
    assert "settings.autoInjectScript: true -> false" in out
    assert "nothing was written" in out


def test_no_secret_is_printed(capsys):
    zone = Zone()
    run([], zone)
    run(["apply", "--write"], zone)
    zone.live["tools"]["mePx"]["settings"]["accessToken"] = "older-secret"
    run(["check"], zone)
    run(["render"], zone)
    shown = "".join(capsys.readouterr())
    for secret in ("meta-secret-value", "zone-secret-value", "older-secret", "live-debug-key"):
        assert secret not in shown


def test_apply_needs_the_flag():
    zone = Zone()
    assert run(["apply"], zone) == 0
    assert zone.writes() == []


def test_write_keeps_what_git_does_not_name_and_does_not_publish():
    zone = Zone()
    assert run(["apply", "--write"], zone) == 0
    assert zone.writes() == [("PUT", "config")]
    assert zone.live["debugKey"] == "live-debug-key"
    assert zone.live["zarazVersion"] == 43
    assert zone.live["settings"]["initPath"] == "/i"
    assert run(["check"], zone) == 0


def test_publish_is_a_second_word():
    zone = Zone()
    assert run(["apply", "--write", "--publish"], zone) == 0
    assert zone.writes() == [("PUT", "config"), ("POST", "publish")]


def test_a_zone_that_publishes_at_once_needs_the_publish_flag():
    zone = Zone(workflow="realtime")
    assert run(["apply", "--write"], zone) == 2
    assert zone.writes() == []
    assert run(["apply", "--write", "--publish"], zone) == 0
    assert zone.writes() == [("PUT", "config")]


def test_check_is_red_for_a_tool_added_in_the_dashboard(capsys):
    zone = Zone()
    run(["apply", "--write"], zone)
    zone.live["tools"]["nEwT"] = {"name": "Chat", "enabled": True, "settings": {"key": "typed-in"}}
    assert run(["check"], zone) == 1
    out = capsys.readouterr().out
    assert "tools.nEwT" in out
    assert "typed-in" not in out
    assert "before the visitor agrees" in out


def test_an_unknown_word_is_refused():
    zone = Zone()
    assert run(["publish"], zone) == 2
    assert run(["check", "--write"], zone) == 2
    assert zone.calls == []


def test_another_purpose_than_the_visitor_is_asked_for_is_refused():
    tools = zc.load_tools()
    tools["meta"]["category"] = "statistics"
    with pytest.raises(zc.ZarazError, match="meta"):
        zc.wanted(zc.load(), tools, ENV)


def test_a_tool_that_is_off_is_not_wanted_even_with_an_identifier():
    tools = zc.load_tools()
    tools["linkedin"]["on"] = False
    want = zc.wanted(zc.load(), tools, ENV)
    assert "linkedin" not in [t["component"] for t in want["tools"].values()]


def test_check_is_red_for_a_tool_that_is_on_and_not_live(capsys):
    zone = Zone()
    run(["apply", "--write"], zone)
    gone = next(k for k, t in zone.live["tools"].items() if t["component"] == "linkedin")
    del zone.live["tools"][gone]
    assert run(["check"], zone) == 1
    assert "LinkedIn Insight Tag is on for visitors and does not run" in capsys.readouterr().out


def test_a_tool_that_is_on_without_an_identifier_is_named_and_keeps_check_red(capsys):
    env = {k: v for k, v in ENV.items() if "GOOGLE_ADS" not in k}
    zone = Zone()
    assert run(["apply", "--write"], zone, env) == 0
    assert run(["check"], zone, env) == 1
    out = capsys.readouterr().out
    assert out.count("Google Ads is on for visitors and PUBLIC_GOOGLE_ADS_ID is not set") == 2


def test_every_event_of_the_site_has_a_trigger():
    source = (paths.repo_root() / "packages/www/src/scripts/consent.ts").read_text("utf-8")
    sent = set(re.findall(r"\.track\('(\w+)'\)", source))
    triggers = zc.load()["triggers"].values()
    assert sent == {rule["value"] for t in triggers for rule in t["loadRules"]}
