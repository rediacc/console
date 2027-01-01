"""The spending limits of the AI gateways, held as gateway policies (`budgets` of `.ci/config/ai-gateway.json`), for `rediacc_ci.ops.cf_ai_gateway`.

PER GATEWAY, TWO LISTS. `everyone` limits all calls of the gateway together. `per_company` limits each company on its own: one policy splits its budget by the `company_id` the proxy puts in the call's metadata (workers/proxy/src/ai-egress.ts), whatever the number of companies. A shared server and a bench serve no single company, send `shared` or `bench`, and are under `everyone` alone. With `per_company` comes one more policy, which refuses a call that names neither a company nor one of those words. So a gateway gets `per_company` only when every proxy that uses it sends the id: until then the block stops all its calls.

WHAT A LIMIT IS NOT (seen on the bench gateway or read on Cloudflare's policies page, both 2026-12-24). It is not absolute: a call counts when it is over, so parallel calls overshoot, and a call goes through when Cloudflare cannot read the spend. The credit ledger is the real limit. One company cannot be given more than the others: a second, higher policy for its bucket changed nothing in 15 minutes. And it stops a company that still has paid credits.

WHY THE JSON HAS NO FIELD TO NARROW ONE. From the first policy on, a gateway answers every request that matches none with a 403 (https://developers.cloudflare.com/ai-gateway/features/policies/, read 2026-12-24). So the JSON can set only an amount, a period and the alert shares. Each limit has a bucket of its own (`actor`), since Cloudflare lets policies of one bucket share it.

A POLICY THIS TOOL DID NOT WRITE stops the run before any write, those to the gateways' settings included (`refuse_foreign`, asked of every gateway first): it may block what a budget lets through. Ours is known by the whole shape written here, name, bucket, resource, condition and action, never by the name alone, so a policy made in the dashboard is neither changed nor deleted for being called `budget-something`. An amount or an alert share changed by hand is drift of ours. A budget the JSON no longer names is deleted, last, when those it does name are in place.

AFTER A WRITE the policies are read again, and Cloudflare's test address, which sends nothing and spends nothing, must treat a Standard and a Premium call as asked: of a company, of a shared server, of a bench, of nobody and of an unknown name. A change takes up to 15 minutes to reach every request, so that is no proof about traffic yet.
"""

from __future__ import annotations

import math
import typing

PERIODS = ("hourly", "daily", "weekly", "monthly")
MAX_ALERTS = 5
# The two lists of limits a gateway's entry of `budgets` may hold.
EVERYONE, PER_COMPANY = "everyone", "per_company"
# A company's id as `company_id` of the call's metadata carries it, and the words of a proxy that serves no single company (proxy_configs.py `ai_variables`). Cloudflare's conditions have RE2 `matches` (tried 2026-12-24).
IS_COMPANY = 'metadata.company_id.matches("^c[0-9a-f]{6,}$")'
NO_SINGLE_COMPANY = ("shared", "bench")
# List -> (name prefix, budget bucket, condition) of its policies, by period.
SCOPES = {
    EVERYONE: ("budget-", "everyone:%s", "true"),
    PER_COMPANY: ("company-", "company:{metadata.company_id}:%s", IS_COMPANY),
}
# Refuses a call that names no company, or none known in shape. A limit per company passes such a call by, and Cloudflare blocks one whose metadata lacks the field, too.
BLOCK = {
    "name": "unknown-company",
    "actor": "unknown-company",
    "resource": {},
    "condition": "!(%s)"
    % " || ".join(
        [IS_COMPANY, *('metadata.company_id == "%s"' % word for word in NO_SINGLE_COMPANY)]
    ),
    "enabled": True,
    "action": {"type": "block"},
}
# Company ids the test address is asked about: one of a company, the two words, and two calls the block must stop.
A_COMPANY = "c0123456789abcdef"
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


def _limits(raw: object, scope: str) -> list[dict]:
    """The policy of each entry of one list of limits, in order; BudgetError for an entry that is not one."""
    if not isinstance(raw, list) or not raw:
        raise BudgetError("`%s` of a gateway's budgets must be a non-empty list" % scope)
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
                **_frame(scope, period),
                "enabled": True,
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
        raise BudgetError("`%s` names a period twice" % scope)
    return out


def _frame(scope: str, period: str) -> dict:
    """What a limit's policy says besides its amount: its name, whose spend it counts, and for which calls."""
    prefix, actor, condition = SCOPES[scope]
    return {
        "name": prefix + period,
        "actor": actor % period,
        "resource": {},
        "condition": condition,
    }


def load(raw: object, gateways: typing.Collection[str]) -> dict[str, list[dict]]:
    """Gateway id -> the policies its entry of `budgets` asks for, in the order they are written; every gateway needs one. The block comes last, when the limits are in place."""
    if not isinstance(raw, dict) or set(raw) != set(gateways):
        raise BudgetError(
            "`budgets` must name exactly the gateways: %s" % ", ".join(sorted(gateways))
        )
    out = {}
    for gid, entry in raw.items():
        if not isinstance(entry, dict) or not {EVERYONE} <= set(entry) <= set(SCOPES):
            raise BudgetError(
                "the budgets of %s are `%s` and, where every proxy names its company, `%s`"
                % (gid, EVERYONE, PER_COMPANY)
            )
        out[gid] = _limits(entry[EVERYONE], EVERYONE)
        if PER_COMPANY in entry:
            out[gid] += [*_limits(entry[PER_COMPANY], PER_COMPANY), dict(BLOCK)]
    return out


def differences(have: dict, want: dict) -> dict:
    """The fields of `want` that `have` holds otherwise."""
    return {key: value for key, value in want.items() if have.get(key) != value}


def is_ours(policy: dict) -> bool:
    """Whether a policy has the shape `load` writes, whatever a limit's amount and alerts say."""
    action = policy.get("action")
    if not isinstance(action, dict):
        return False
    if action.get("type") == "block":
        return not differences(policy, {k: v for k, v in BLOCK.items() if k != "enabled"})
    period = action.get("period")
    return (
        action.get("type") == "limit"
        and period in PERIODS
        and any(not differences(policy, _frame(scope, period)) for scope in SCOPES)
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
        amount = policy["action"].get("amount")
        what = "%s %s: %s" % (gid, name, "block" if amount is None else "%s USD" % amount)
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
    everyone = {p["name"] for p in want if p["condition"] == "true"}
    limits = {p["name"] for p in want if p["action"]["type"] == "limit"}
    blocks = any(p["action"]["type"] == "block" for p in want)
    # The company a call names (None: none at all), and the limits it must draw on, or None when it must be refused.
    cases: list[tuple[str | None, set[str] | None]] = [
        (A_COMPANY, limits),
        *((word, everyone) for word in NO_SINGLE_COMPANY),
        *((word, None if blocks else everyone) for word in (None, "unknown")),
    ]
    for provider, model in SAMPLES:
        for company, expected in cases:
            identity = {} if company is None else {"metadata": {"company_id": company}}
            sample = {"identity": identity, "provider": provider, "model": model}
            _require_verdict(api, gid, sample, company, expected)


def _require_verdict(
    api: PolicyApi, gid: str, sample: dict, company: str | None, expected: set[str] | None
) -> None:
    """BudgetError unless Cloudflare's test address lets the call through under exactly `expected`, or refuses it when that is None."""
    verdict = api.policy_write("POST", gid, "/simulate", sample).get("result")
    verdict = verdict if isinstance(verdict, dict) else {}
    drawn = {b.get("policy_name") for b in verdict.get("budgets") or [] if isinstance(b, dict)}
    allowed = verdict.get("allowed")
    if (allowed is False) if expected is None else (allowed is True and drawn == expected):
        return
    raise BudgetError(
        "gateway %s would not treat a call to %s from company %s as asked (allowed %r, budgets %s; asked %s)"
        % (
            gid,
            sample["model"],
            company or "(none)",
            allowed,
            ", ".join(sorted(map(str, drawn))) or "none",
            "refused" if expected is None else ", ".join(sorted(expected)),
        )
    )
