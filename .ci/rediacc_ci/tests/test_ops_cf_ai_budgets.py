"""`cf_ai_budgets`: the spending limits of the AI gateways, against an in-memory account that answers the policy calls in the shape Cloudflare documents (features/policies, read 2026-12-24)."""

from __future__ import annotations

import io
import json
import pathlib
import re
from typing import TYPE_CHECKING, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import proxy_configs
from rediacc_ci.enterprise import configs
from rediacc_ci.ops import cf_ai_budgets, cf_ai_gateway

if TYPE_CHECKING:
    from collections.abc import Sequence

REAL_CONFIG = pathlib.Path(__file__).resolve().parents[2] / "config" / "ai-gateway.json"
GID = "rediacc-eu"
RAW = [
    {"amount_usd": 2, "period": "daily", "alerts": [80, 50]},
    {"amount_usd": 20, "period": "monthly", "alerts": [50, 80]},
]
COMPANY = [{"amount_usd": 5, "period": "daily", "alerts": [80]}]


def load(everyone, per_company=None):
    entry = (
        {"everyone": everyone}
        if per_company is None
        else {
            "everyone": everyone,
            "per_company": per_company,
        }
    )
    return cf_ai_budgets.load({GID: entry}, [GID])[GID]


def serves(condition: str, company: str | None) -> bool:
    """Whether a policy's condition holds for a call of `company`, as Cloudflare answered for the same conditions on 2026-12-24."""
    if condition == "true":
        return True
    if company is None:
        # A missing field: a limit does not apply, a block does.
        return condition.startswith("!")
    known = re.fullmatch("c[0-9a-f]{6,}", company) is not None
    if condition == cf_ai_budgets.IS_COMPANY:
        return known
    return not (known or company in ("shared", "bench"))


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
            company = payload["identity"].get("metadata", {}).get("company_id")
            match = [p for p in self.stored.values() if serves(p["condition"], company)]
            blocked = any(p["action"]["type"] == "block" for p in match)
            drawn = [{"policy_name": p["name"], "exceeded": False} for p in match]
            return {
                "result": {
                    "allowed": self.allowed and not blocked,
                    "budgets": [] if blocked else drawn,
                }
            }
        self.writes.append((method, (payload or {}).get("name") or path))
        pid = path.lstrip("/") or "new-%d" % len(self.writes)
        if method == "DELETE":
            del self.stored[pid]
            return {}
        fields = {k: v for k, v in payload.items() if k != self.lost}
        self.stored[pid] = {"id": pid, **self.stored.get(pid, {}), **fields}
        return {"result": self.stored[pid]}


def sync(fake, check=False, raw=RAW, per_company=None):
    out = io.StringIO()
    return cf_ai_budgets.sync(fake, GID, load(raw, per_company), check, out), out.getvalue()


def test_each_budget_is_for_everyone_and_all_models_in_a_bucket_of_its_own():
    daily, monthly = load(RAW)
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
        load([entry])


@pytest.mark.parametrize("raw", [None, [], [RAW[0], RAW[0]]])
def test_no_budget_or_a_period_twice_is_refused(raw):
    with pytest.raises(cf_ai_budgets.BudgetError):
        load(raw)


def test_budgets_are_created_in_order_tested_and_then_left_alone():
    fake = FakePolicies()
    changes, text = sync(fake)
    assert changes == 2
    assert fake.writes == [("POST", "budget-daily"), ("POST", "budget-monthly")]
    assert "BUDGET CREATE rediacc-eu budget-daily: 2 USD" in text
    assert set(fake.tested) == {
        "workers-ai/@cf/google/gemma-4-26b-a4b-it",
        "anthropic/claude-sonnet-5-6",
    }
    assert sync(fake) == (0, "")
    assert len(fake.writes) == 2


def test_a_changed_amount_is_updated_and_a_dropped_budget_deleted_last():
    fake = FakePolicies(load([RAW[1], {**RAW[0], "period": "hourly"}]))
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
        {"action": {"type": "block"}},
        {"name": "company-daily"},
        {"actor": "company:{metadata.company_id}:daily"},
    ],
)
def test_a_dashboard_policy_that_only_looks_like_a_budget_is_neither_changed_nor_deleted(change):
    daily = load(RAW)[0]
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
        cf_ai_gateway.run(api, want, False, out, {"a": load(RAW), "b": load(RAW), "c": load(RAW)})
    assert account.writes == []
    assert out.getvalue() == ""


def test_check_writes_nothing_and_counts_every_difference():
    stored = load([{**RAW[0], "amount_usd": 5}, {**RAW[0], "period": "hourly"}])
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
    with pytest.raises(cf_ai_budgets.BudgetError, match="would not treat"):
        sync(FakePolicies(allowed=False))


def test_the_committed_budgets_are_the_operators_amounts():
    config = json.loads(REAL_CONFIG.read_text())
    production = {"rediacc-eu", "rediacc-us", "rediacc-asia"}
    assert set(config["gateways"]) == production | {"rediacc-bench"}

    def amounts(gid: str, scope: str) -> dict[str, int]:
        return {b["period"]: b["amount_usd"] for b in config["budgets"][gid][scope]}

    for gid in config["gateways"]:
        assert amounts(gid, "everyone") == {"daily": 2, "monthly": 20}
        if "per_company" in config["budgets"][gid]:
            assert amounts(gid, "per_company") == {"daily": 5, "monthly": 50}
    assert "per_company" in config["budgets"]["rediacc-bench"]
    # Its block stops every call of a proxy that sends no company id, so a production gateway gets it only after a deploy of one that does.
    assert [gid for gid in production if "per_company" in config["budgets"][gid]] == []


def test_a_limit_per_company_brings_the_block_last_and_leaves_shared_servers_alone():
    fake = FakePolicies()
    changes, text = sync(fake, per_company=COMPANY)
    assert changes == 4
    assert [name for _, name in fake.writes] == [
        "budget-daily",
        "budget-monthly",
        "company-daily",
        "unknown-company",
    ]
    assert "BUDGET CREATE rediacc-eu unknown-company: block" in text
    split = next(p for p in fake.stored.values() if p["name"] == "company-daily")
    assert split["actor"] == "company:{metadata.company_id}:daily"
    assert split["action"]["amount"] == 5
    assert sync(fake, per_company=COMPANY) == (0, "")
    # Taken out of the JSON, both go again, and the calls without an id are let through.
    assert sync(fake)[0] == 2
    assert sorted(p["name"] for p in fake.stored.values()) == ["budget-daily", "budget-monthly"]


@pytest.mark.parametrize(
    ("lost", "said"),
    [
        ("unknown-company", r"company \(none\) as asked .*asked refused"),
        ("company-daily", "company c0123456789abcdef as asked .*asked .*company-daily"),
    ],
)
def test_a_policy_cloudflare_does_not_apply_is_an_error(monkeypatch, lost, said):
    fake = FakePolicies()
    real = serves
    dropped = next(p["condition"] for p in load(RAW, COMPANY) if p["name"] == lost)
    monkeypatch.setitem(
        globals(), "serves", lambda cond, company: cond != dropped and real(cond, company)
    )
    with pytest.raises(cf_ai_budgets.BudgetError, match=said):
        sync(fake, per_company=COMPANY)


@pytest.mark.parametrize(
    "raw",
    [
        None,
        [RAW[0]],
        {},
        {GID: {"everyone": RAW}, "rediacc-old": {"everyone": RAW}},
        {GID: RAW},
        {GID: {"per_company": COMPANY}},
        {GID: {"everyone": RAW, "per_team": COMPANY}},
        {GID: {"everyone": RAW, "per_company": []}},
    ],
)
def test_budgets_that_do_not_name_each_gateway_and_its_lists_are_refused(raw):
    with pytest.raises(cf_ai_budgets.BudgetError):
        cf_ai_budgets.load(raw, [GID])


def test_the_block_the_worker_and_the_configs_agree_on_what_a_company_is():
    worker = (paths.repo_root() / "workers" / "proxy" / "src" / "ai-egress.ts").read_text()
    words = (proxy_configs.SHARED_AI_COMPANY_ID, proxy_configs.BENCH_AI_COMPANY_ID)
    assert words == cf_ai_budgets.NO_SINGLE_COMPANY
    assert "/^(?:%s|c[0-9a-f]{6,})$/" % "|".join(words) in worker
    assert '"^%s$"' % "c[0-9a-f]{6,}" in cf_ai_budgets.IS_COMPANY
    assert configs.COMPANY_ID_RE.pattern == "^c[0-9a-f]{6,}$"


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

    budgets = {"a": load(RAW), "b": load(RAW)}
    out = io.StringIO()
    assert cf_ai_gateway.run(api, {"a": {}, "b": {}}, True, out, budgets) == 1
    # One difference is the missing gateway `b`, the other the budget of `a`.
    assert "2 difference(s)" in out.getvalue()
    # A budget that differs is enough on its own.
    seen.clear()
    assert cf_ai_gateway.run(api, {"a": {}}, True, io.StringIO(), budgets) == 1
    # `b` does not exist yet, so a check has no budgets of it to read.
    assert seen == [("a", True)]
