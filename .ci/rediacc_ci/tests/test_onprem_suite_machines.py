"""Tests for the `machines` on-premise suite against a small stand-in for the account server: no stack, no network.

The stand-in keeps the machines of one customer and answers by the machine rule. Each control switches one part of the rule off, and the scenario that claims it must fail.
"""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import pytest

from rediacc_ci.ops import machine_dates
from rediacc_ci.testrun import onprem_scenarios as scenarios
from rediacc_ci.testrun import onprem_stack, onprem_suites
from rediacc_ci.testrun.onprem_suites import machines

if TYPE_CHECKING:
    import pathlib

SUBSCRIPTION = "33333333-3333-4333-8333-333333333333"


class FakeServer(onprem_stack.Runtime):
    def __init__(self) -> None:
        super().__init__()
        self.covered, self.new_at_once = 2, 2
        self.ages: dict[str, int] = {}
        self.apps: set[str] = set()
        self.seeded: list[tuple[str, dict[str, int] | None]] = []
        self.all_wait_from: str | None = None
        self.off: set[str] = set()

    def seed(self, _port, email, wanted, numbers=None):
        self.seeded.append((email, numbers))
        return ["tok-machines" for _ in wanted]

    def state(self, machine: str) -> str:
        if self.ages[machine] < 7:
            return "new"
        counted = [m for m, age in self.ages.items() if age >= 7]
        return "covered" if counted.index(machine) < self.covered else "extra"

    def news(self) -> int:
        return sum(self.state(m) == "new" for m in self.ages)

    def http_get(self, _url, headers=None, _insecure_tls=False):
        # The daemon's token has no `license:read`.
        if headers == {"Authorization": "Bearer tok-executor"}:
            return 403, "{}"
        rows = [{"machineId": m, "state": self.state(m)} for m in self.ages]
        view = {"covered": self.covered, "newAtOnce": self.new_at_once, "machines": rows}
        view |= {"newMachines": self.news(), "allWaitFrom": self.all_wait_from}
        return 200, json.dumps({"subscriptionId": SUBSCRIPTION, "machines": view})

    def refusal(self, body: dict) -> str | None:
        machine = body["machineId"]
        own = body.get("restoredFrom") in self.apps or "any restore passes" in self.off
        if body["purpose"] == "restore" and own and "restores wait" not in self.off:
            return None
        if machine not in self.ages:
            full = self.news() >= self.new_at_once and "no cap" not in self.off
            return "NEW_MACHINES_REACHED" if full else None
        waits = self.state(machine) == "extra" and "nothing waits" not in self.off
        everywhere = "all wait" in self.off and "extra" in map(self.state, self.ages)
        return "MACHINE_OVER_PLAN" if waits or everywhere else None

    def http_post(self, url, body, headers=None, _timeout=60):
        if url.endswith("/introspect"):
            said = {} if "server is silent" in self.off else {"callerRoutes": True}
            return 200, json.dumps({"active": True, "tokenId": "id-caller", **said})
        named = (headers or {}).get("X-Rediacc-On-Behalf-Of") == "id-caller"
        if "/proxy/account/" in url and not named and "daemon asks for itself" not in self.off:
            return 403, json.dumps({"code": "ON_BEHALF_REQUIRED"})
        if url.endswith("/renew"):
            stopped = "renewals stop" in self.off and self.state(body["machineId"]) == "extra"
            answer = {"code": "SLOT"} if stopped else {"license": {"payload": "p"}}
            return (403 if stopped else 200), json.dumps(answer)
        if url.endswith("/remove"):
            if "removal keeps the place" not in self.off:
                self.ages.pop(url.split("/")[-2])
            return 200, json.dumps({"newMachines": self.news()})
        code = self.refusal(body)
        if code:
            if "refused is recorded" in self.off:
                self.ages.setdefault(body["machineId"], 0)
            return 403, json.dumps({"code": code})
        self.ages.setdefault(body["machineId"], 0)
        self.apps.add(body["repositoryGuid"])
        return 200, json.dumps({"license": {"payload": "p"}})


@pytest.fixture
def server(monkeypatch: pytest.MonkeyPatch) -> FakeServer:
    fake = FakeServer()

    def age(_rows: object, subscription_id: str, days: int) -> None:
        assert subscription_id == SUBSCRIPTION
        fake.ages = {machine: old + days for machine, old in fake.ages.items()}

    monkeypatch.setattr(machine_dates, "age", age)
    return fake


def verdict(server: FakeServer, tmp_path: pathlib.Path, name: str, **env: str) -> dict:
    for owner in ("executor", "caller"):
        (tmp_path / owner).write_text("tok-" + owner, encoding="utf-8")
    values = {
        "ONPREM_ACCOUNT_PORT": "4910",
        "ONPREM_ACCOUNT_URL": "http://127.0.0.1:4910",
        "ONPREM_ACCOUNT_SQLITE": str(tmp_path / "account.db"),
        "ONPREM_EXECUTOR_TOKEN_FILE": str(tmp_path / "executor"),
        "ONPREM_CALLER_TOKEN_FILE": str(tmp_path / "caller"),
        "ONPREM_LICENCE_CERT_ID": "cert-1",
        "ONPREM_LICENCE_MACHINES": "2",
        "ONPREM_LICENCE_NEW_MACHINES": "2",
        **env,
    }
    ctx = scenarios.Context("onprem", values, tmp_path, server)
    return scenarios.run_scenario(onprem_suites.load_all()["machines"][name], ctx)


@pytest.mark.parametrize("name", sorted(onprem_suites.load_all()["machines"]))
def test_every_scenario_passes_on_the_rule(
    server: FakeServer, tmp_path: pathlib.Path, name: str
) -> None:
    line = verdict(server, tmp_path, name)
    assert line["ok"], line["detail"]


@pytest.mark.parametrize(
    ("name", "off", "says"),
    [
        ("new_machines_at_once", "no cap", "a third new machine: HTTP 200"),
        ("new_machines_at_once", "refused is recorded", "not recorded"),
        ("new_machines_at_once", "removal keeps the place", "giving a new machine back"),
        ("new_machines_at_once", "any restore passes", "not theirs: HTTP 200"),
        ("new_machines_at_once", "restores wait", "own data restored"),
        ("license_in_the_callers_name", "server is silent", "asks for the caller's name"),
        ("license_in_the_callers_name", "daemon asks for itself", "without a caller"),
        ("over_the_plan", "nothing waits", "new work on the extra machine, at once: HTTP 200"),
        ("over_the_plan", "renewals stop", "the renewal of the extra machine, at once: HTTP 403"),
        ("over_the_plan", "restores wait", "own data restored to the extra machine, at once"),
        ("over_the_plan", "all wait", "new work on a covered machine, at once"),
    ],
)
def test_a_server_that_breaks_the_rule_fails_the_scenario(
    server: FakeServer, tmp_path: pathlib.Path, name: str, off: str, says: str
) -> None:
    server.off = {off}
    line = verdict(server, tmp_path, name)
    assert not line["ok"]
    assert says in line["detail"]


def test_an_end_date_for_all_machines_without_a_mail_is_a_failure(
    server: FakeServer, tmp_path: pathlib.Path
) -> None:
    server.all_wait_from = "2027-01-22T00:00:00.000Z"
    line = verdict(server, tmp_path, "over_the_plan")
    assert not line["ok"]
    assert "the 30 days never begin" in line["detail"]


@pytest.mark.parametrize(
    ("env", "ok"),
    [
        ({"ONPREM_LICENCE_MACHINES": "3"}, False),
        ({"ONPREM_LICENCE_NEW_MACHINES": "1"}, False),
        ({"ONPREM_LICENCE_NEW_MACHINES": ""}, True),
        ({"ONPREM_LICENCE_CERT_ID": "none"}, False),
    ],
)
def test_the_numbers_are_those_of_the_certificate(
    server: FakeServer, tmp_path: pathlib.Path, env: dict[str, str], ok: bool
) -> None:
    assert verdict(server, tmp_path, "certificate_numbers_apply", **env)["ok"] is ok


def test_each_scenario_has_a_customer_of_its_own_with_an_order(
    server: FakeServer, tmp_path: pathlib.Path
) -> None:
    verdict(server, tmp_path, "new_machines_at_once")
    server.ages.clear()
    verdict(server, tmp_path, "over_the_plan")
    (first, order), (second, _) = server.seeded
    assert first != second
    assert order == machines.ORDER
