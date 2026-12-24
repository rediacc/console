"""`cf_ai_budgets`: the spending limits of the AI gateways, against an in-memory account that answers the policy calls in the shape Cloudflare documents (features/policies, read 2026-12-24)."""

from __future__ import annotations

import io
import json
import pathlib
from typing import TYPE_CHECKING, cast

import pytest

from rediacc_ci.ops import cf_ai_budgets, cf_ai_gateway

if TYPE_CHECKING:
    from collections.abc import Sequence

REAL_CONFIG = pathlib.Path(__file__).resolve().parents[2] / "config" / "ai-gateway.json"
GID = "rediacc-eu"
RAW = [
    {"amount_usd": 2, "period": "daily", "alerts": [80, 50]},
    {"amount_usd": 20, "period": "monthly", "alerts": [50, 80]},
]


class FakePolicies:
    """One gateway's policies. `allowed` is what the test address answers, `lost` a field each write drops."""

    def __init__(self, stored: Sequence[dict] = (), allowed: bool = True, lost: str = ""):
        self.stored = {str(i): {"id": str(i), **p} for i, p in enumerate(stored)}
        self.allowed, self.lost = allowed, lost
        self.writes: list[tuple[str, str]] = []
        self.tested: list[str] = []

    def policies(self, _gid):
        return [dict(p, created_at="t", modified_at="t") for p in self.stored.values()]

    def policy_write(self, method, _gid, path, payload):
        if path == "/simulate":
            self.tested.append("%s/%s" % (payload["provider"], payload["model"]))
            drawn = [{"policy_name": p["name"], "exceeded": False} for p in self.stored.values()]
            return {"result": {"allowed": self.allowed, "budgets": drawn}}
        self.writes.append((method, (payload or {}).get("name") or path))
        pid = path.lstrip("/") or "new-%d" % len(self.writes)
        if method == "DELETE":
            del self.stored[pid]
            return {}
        fields = {k: v for k, v in payload.items() if k != self.lost}
        self.stored[pid] = {"id": pid, **self.stored.get(pid, {}), **fields}
        return {"result": self.stored[pid]}


def sync(fake, check=False, raw=RAW):
    out = io.StringIO()
    return cf_ai_budgets.sync(fake, GID, cf_ai_budgets.load(raw), check, out), out.getvalue()


def test_each_budget_is_for_everyone_and_all_models_in_a_bucket_of_its_own():
    daily, monthly = cf_ai_budgets.load(RAW)
    for policy in (daily, monthly):
        assert (policy["resource"], policy["condition"], policy["enabled"]) == ({}, "true", True)
    assert daily["actor"] != monthly["actor"]
    assert daily["action"] == {
        "type": "limit",
        "amount": 2,
        "period": "daily",
        "technique": "named-interval",
        "alerts": [{"percentage": 50}, {"percentage": 80}],
    }


@pytest.mark.parametrize(
    "entry",
    [
        {"amount_usd": 0, "period": "daily", "alerts": []},
        {"amount_usd": True, "period": "daily", "alerts": []},
        {"amount_usd": float("nan"), "period": "daily", "alerts": []},
        {"amount_usd": float("inf"), "period": "daily", "alerts": []},
        {"amount_usd": 2, "period": "yearly", "alerts": []},
        {"amount_usd": 2, "period": "daily", "alerts": [0]},
        {"amount_usd": 2, "period": "daily", "alerts": [50, 50]},
        {"amount_usd": 2, "period": "daily"},
        # What would lock out every other call.
        {"amount_usd": 2, "period": "daily", "alerts": [], "models": ["a"]},
    ],
)
def test_a_budget_that_is_not_one_is_refused(entry):
    with pytest.raises(cf_ai_budgets.BudgetError):
        cf_ai_budgets.load([entry])


@pytest.mark.parametrize("raw", [None, [], [RAW[0], RAW[0]]])
def test_no_budget_or_a_period_twice_is_refused(raw):
    with pytest.raises(cf_ai_budgets.BudgetError):
        cf_ai_budgets.load(raw)


def test_budgets_are_created_in_order_tested_and_then_left_alone():
    fake = FakePolicies()
    changes, text = sync(fake)
    assert changes == 2
    assert fake.writes == [("POST", "budget-daily"), ("POST", "budget-monthly")]
    assert "BUDGET CREATE rediacc-eu budget-daily: 2 USD" in text
    assert fake.tested == [
        "workers-ai/@cf/google/gemma-4-26b-a4b-it",
        "anthropic/claude-sonnet-5-6",
    ]
    assert sync(fake) == (0, "")
    assert len(fake.writes) == 2


def test_a_changed_amount_is_updated_and_a_dropped_budget_deleted_last():
    fake = FakePolicies(cf_ai_budgets.load([RAW[1], {**RAW[0], "period": "hourly"}]))
    changes, _ = sync(fake, raw=[RAW[0], {**RAW[1], "amount_usd": 30}])
    assert changes == 3
    assert [method for method, _ in fake.writes] == ["POST", "PATCH", "DELETE"]
    assert sorted(p["name"] for p in fake.stored.values()) == ["budget-daily", "budget-monthly"]


def test_a_policy_of_somebody_else_stops_everything():
    fake = FakePolicies([{"name": "Block Opus", "action": {"type": "block"}}])
    with pytest.raises(cf_ai_budgets.BudgetError, match="did not write: Block Opus"):
        sync(fake)
    assert fake.writes == []


@pytest.mark.parametrize(
    "change",
    [
        {"name": "budget-team"},
        {"name": "budget-weekly"},
        {"actor": "company:{metadata.company_id}"},
        {"resource": {"providers": ["openai"]}},
        {"condition": 'metadata.team == "x"'},
        {"action": {"type": "deny", "period": "daily"}},
    ],
)
def test_a_dashboard_policy_that_only_looks_like_a_budget_is_neither_changed_nor_deleted(change):
    daily = cf_ai_budgets.load(RAW)[0]
    fake = FakePolicies([{**daily, **change}])
    for check in (True, False):
        with pytest.raises(cf_ai_budgets.BudgetError, match="did not write"):
            sync(fake, check=check)
    assert fake.writes == []


def test_a_foreign_policy_on_any_gateway_stops_the_run_before_the_first_write_to_one():
    class Account(FakePolicies):
        def list(self):
            return {"a": {"id": "a"}, "b": {"id": "b"}}

        def policies(self, gid):
            return [{"name": "Block Opus"}] if gid == "b" else []

    account = Account()
    api = cast("cf_ai_gateway.Api", account)
    # `a` differs in its settings and lacks its budgets, and `c` does not exist: all of that would be written.
    want: dict[str, dict] = {"a": {"collect_logs": True}, "b": {}, "c": {}}
    out = io.StringIO()
    with pytest.raises(cf_ai_budgets.BudgetError, match="gateway b has a policy"):
        cf_ai_gateway.run(api, want, False, out, cf_ai_budgets.load(RAW))
    assert account.writes == []
    assert out.getvalue() == ""


def test_check_writes_nothing_and_counts_every_difference():
    stored = cf_ai_budgets.load([{**RAW[0], "amount_usd": 5}, {**RAW[0], "period": "hourly"}])
    fake = FakePolicies(stored)
    changes, text = sync(fake, check=True)
    assert changes == 3
    assert [line.split()[1] for line in text.splitlines()] == ["DRIFT", "MISSING", "EXTRA"]
    assert fake.writes == []
    assert fake.tested == []


def test_a_write_that_did_not_take_is_an_error():
    with pytest.raises(cf_ai_budgets.BudgetError, match="still differs: budget-daily"):
        sync(FakePolicies(lost="enabled"))


def test_a_budget_that_would_lock_calls_out_is_an_error():
    with pytest.raises(cf_ai_budgets.BudgetError, match="would not serve"):
        sync(FakePolicies(allowed=False))


def test_the_committed_budgets_stay_inside_what_the_operator_allowed():
    config = json.loads(REAL_CONFIG.read_text())
    amounts = {b["period"]: b["amount_usd"] for b in config["budgets"]}
    assert amounts == {"daily": 2, "monthly": 20}
    # Production's three together, and the one of bench on its own.
    production = set(config["gateways"]) - {"rediacc-bench"}
    assert amounts["monthly"] * len(production) <= 60
    assert len(config["gateways"]) == len(production) + 1


def test_the_run_puts_the_budgets_on_every_gateway(monkeypatch):
    seen: list[tuple[str, bool]] = []

    def one_open(_api, gid, _want, check, _out):
        seen.append((gid, check))
        return 1

    monkeypatch.setattr(cf_ai_budgets, "sync", one_open)

    class Gateways:
        def list(self):
            return {"a": {"id": "a"}}

        def policies(self, _gid):
            return []

    api = cast("cf_ai_gateway.Api", Gateways())

    budgets = cf_ai_budgets.load(RAW)
    out = io.StringIO()
    assert cf_ai_gateway.run(api, {"a": {}, "b": {}}, True, out, budgets) == 1
    # One difference is the missing gateway `b`, the other the budget of `a`.
    assert "2 difference(s)" in out.getvalue()
    # A budget that differs is enough on its own.
    seen.clear()
    assert cf_ai_gateway.run(api, {"a": {}}, True, io.StringIO(), budgets) == 1
    # `b` does not exist yet, so a check has no budgets of it to read.
    assert seen == [("a", True)]
