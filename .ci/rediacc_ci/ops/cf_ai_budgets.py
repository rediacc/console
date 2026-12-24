"""The spending limits of the AI gateways, held as gateway policies (`budgets` of `.ci/config/ai-gateway.json`), for `rediacc_ci.ops.cf_ai_gateway`.

WHY THE JSON HAS NO FIELD TO NARROW ONE. From the first policy on, a gateway answers every request that matches none with a 403 (https://developers.cloudflare.com/ai-gateway/features/policies/, read 2026-12-24). So each budget is written for everyone and all models, and the JSON can set only an amount, a period and the alert shares. Each has a bucket of its own (`actor`), since Cloudflare lets policies of one bucket share it.

A POLICY THIS TOOL DID NOT WRITE stops the run before any write, those to the gateways' settings included (`refuse_foreign`, asked of every gateway first): it may block what a budget lets through. Ours is known by the whole shape written here, name, bucket, resource, condition and a limit of the period its name says, never by the name alone, so a policy made in the dashboard is neither changed nor deleted for being called `budget-something`. An amount or an alert share changed by hand is drift of ours. A budget the JSON no longer names is deleted, last, when those it does name are in place.

AFTER A WRITE the policies are read again, and Cloudflare's test address, which sends nothing and spends nothing, must let a Standard and a Premium call through and name every budget for both. A change takes up to 15 minutes to reach every request, so that is no proof about traffic yet.
"""

from __future__ import annotations

import math
import typing

PERIODS = ("hourly", "daily", "weekly", "monthly")
MAX_ALERTS = 5
NAME_PREFIX = "budget-"
# (provider, model) of a Standard and a Premium call, as packages/shared/src/ai-credits/price-table.ts sells them.
SAMPLES = (
    ("workers-ai", "@cf/google/gemma-4-26b-a4b-it"),
    ("anthropic", "claude-sonnet-5-6"),
)


class BudgetError(Exception):
    """A budget is not as the JSON says; the message goes to stderr and the exit status is 1."""


class PolicyApi(typing.Protocol):
    def policies(self, gid: str) -> typing.Sequence[dict]: ...
    def policy_write(self, method: str, gid: str, path: str, payload: dict | None) -> dict: ...


def _is_number(value: object) -> bool:
    """A finite number: `json.loads` reads NaN and Infinity, and NaN is not even below zero."""
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def load(raw: object) -> list[dict]:
    """The policy of each entry of `budgets`, in order; BudgetError for an entry that is not one."""
    if not isinstance(raw, list) or not raw:
        raise BudgetError("`budgets` must be a non-empty list")
    out = []
    for entry in raw:
        if not isinstance(entry, dict) or set(entry) != {"amount_usd", "period", "alerts"}:
            raise BudgetError("a budget has exactly amount_usd, period and alerts: %r" % (entry,))
        amount, period, alerts = entry["amount_usd"], entry["period"], entry["alerts"]
        if not _is_number(amount) or amount <= 0:
            raise BudgetError("a budget's amount_usd is above zero, got %r" % (amount,))
        if period not in PERIODS:
            raise BudgetError(
                "a budget's period is one of %s, got %r" % (", ".join(PERIODS), period)
            )
        if (
            not isinstance(alerts, list)
            or len(alerts) > MAX_ALERTS
            or len(set(alerts)) != len(alerts)
            or not all(type(a) is int and 1 <= a <= 100 for a in alerts)
        ):
            raise BudgetError(
                "a budget's alerts are up to %d whole shares of 1 to 100" % MAX_ALERTS
            )
        out.append(
            {
                "name": NAME_PREFIX + period,
                "enabled": True,
                "actor": "everyone:%s" % period,
                "resource": {},
                "condition": "true",
                "action": {
                    "type": "limit",
                    "amount": amount,
                    "period": period,
                    "technique": "named-interval",
                    "alerts": [{"percentage": a} for a in sorted(alerts)],
                },
            }
        )
    names = [p["name"] for p in out]
    if len(set(names)) != len(names):
        raise BudgetError("`budgets` names a period twice")
    return out


def differences(have: dict, want: dict) -> dict:
    """The fields of `want` that `have` holds otherwise."""
    return {key: value for key, value in want.items() if have.get(key) != value}


def is_ours(policy: dict) -> bool:
    """Whether a policy has the shape `load` writes, whatever its amount and alerts say."""
    action = policy.get("action")
    period = action.get("period") if isinstance(action, dict) else None
    return (
        period in PERIODS
        and isinstance(action, dict)
        and action.get("type") == "limit"
        and policy.get("name") == NAME_PREFIX + period
        and policy.get("actor") == "everyone:%s" % period
        and policy.get("resource") == {}
        and policy.get("condition") == "true"
    )


def refuse_foreign(gid: str, have: typing.Sequence[dict]) -> None:
    """BudgetError when the gateway has a policy this tool did not write."""
    foreign = sorted(str(p.get("name")) for p in have if not is_ours(p))
    if foreign:
        raise BudgetError(
            "gateway %s has a policy this tool did not write: %s; look at it in the dashboard"
            % (gid, ", ".join(foreign))
        )


def _plan(
    gid: str, have: typing.Sequence[dict], want: typing.Sequence[dict]
) -> tuple[dict[str, dict], list[dict]]:
    """The policies of the gateway by name, and the budgets the JSON no longer names; BudgetError for a policy that is not a budget of ours."""
    refuse_foreign(gid, have)
    by_name = {str(p.get("name")): p for p in have}
    if len(by_name) != len(have):
        raise BudgetError(
            "gateway %s has two budgets of one name; delete one in the dashboard" % gid
        )
    wanted = {p["name"] for p in want}
    return by_name, [p for name, p in by_name.items() if name not in wanted]


def sync(api: PolicyApi, gid: str, want: list[dict], check: bool, out: typing.TextIO) -> int:
    """Make the budgets of `gid` match `want` (or only report, with `check`); return how many differed."""
    by_name, extra = _plan(gid, api.policies(gid), want)
    changes = 0
    for policy in want:
        name = policy["name"]
        have = by_name.get(name)
        diff = differences(have, policy) if have else policy
        if not diff:
            continue
        changes += 1
        what = "%s %s: %s USD" % (gid, name, policy["action"]["amount"])
        if check:
            print("BUDGET %s %s" % ("DRIFT" if have else "MISSING", what), file=out)
        elif have:
            print("BUDGET UPDATE %s" % what, file=out)
            api.policy_write("PATCH", gid, "/%s" % have["id"], diff)
        else:
            print("BUDGET CREATE %s" % what, file=out)
            api.policy_write("POST", gid, "", policy)
    for policy in extra:
        changes += 1
        print("BUDGET %s %s %s" % ("EXTRA" if check else "DELETE", gid, policy["name"]), file=out)
        if not check:
            api.policy_write("DELETE", gid, "/%s" % policy["id"], None)
    if changes and not check:
        _require_written(api, gid, want)
    return changes


def _require_written(api: PolicyApi, gid: str, want: list[dict]) -> None:
    by_name, extra = _plan(gid, api.policies(gid), want)
    wrong = [p["name"] for p in want if differences(by_name.get(p["name"], {}), p)]
    wrong += [p["name"] for p in extra]
    if wrong:
        raise BudgetError("gateway %s was written, but still differs: %s" % (gid, ", ".join(wrong)))
    names = {p["name"] for p in want}
    for provider, model in SAMPLES:
        sample = {"identity": {}, "provider": provider, "model": model}
        verdict = api.policy_write("POST", gid, "/simulate", sample).get("result")
        verdict = verdict if isinstance(verdict, dict) else {}
        drawn = {b.get("policy_name") for b in verdict.get("budgets") or [] if isinstance(b, dict)}
        if verdict.get("allowed") is not True or not names <= drawn:
            raise BudgetError(
                "gateway %s would not serve %s under all its budgets (allowed %r, budgets %s)"
                % (gid, model, verdict.get("allowed"), ", ".join(sorted(map(str, drawn))) or "none")
            )
