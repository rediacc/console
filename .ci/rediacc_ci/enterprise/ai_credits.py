"""Rediacc AI credits of an Enterprise company: grant, refund and list (agent/plans/PLAN-console-ai-credits.md, ruling RD3 of 2026-12-10).

    ./run.sh enterprise credits <company> --credits <n> --invoice <number> --line <n> --by <who> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --credits <n> --reason <text> --by <who> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --repeat <key> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --refund <key> --reason <text> --by <who> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --list

THE WAY IN is the company server's own API key, which we hold for every company (`ACCOUNT_SERVER_API_KEY`, as `enterprise add` uses it). No root user exists on a company's server, and none is needed.

ONCE PER INVOICE LINE. A grant has a key: `invoice:<number>:<line>`, or `hand:<8 hex>` for one with a reason and no invoice. The company's server grants a key once and answers a repeat with the first grant. This tool also refuses a line that any other company has, since one server cannot know of another. Whether the invoice is paid is not checked here.

THE RECORD is the `audit` table of the company's control database, with who, how much, what for and the lot: `credits-claimed` before anything else, `credits-asked` right before the call, then `credits-granted` or `credits-refused`. A run that dies in between leaves the line with its company, and the same command or `--repeat <key>` finishes it, as it was asked: another amount or term is refused here. Once asked, the server may have granted, whatever a later call answers, so a refusal of a repeat (a wrong key, a rate limit) settles nothing.

TWO RUNS AT ONCE for one line and two companies: each writes its claim and then reads all of them. A run that sees another claim gives its own up (`credits-yielded`), but for the company whose id sorts first: it looks again for a few seconds and goes on when the other has given up. A run that asked its server saw no other claim, so a later one sees it and yields. At most one company gets the line, and one of the two does.

A COMPANY THAT IS NOT ACTIVE gets nothing new. `--repeat` then asks its database, not its server: a line that was never granted there is free again, and one that was stays with the company until it is active and the repeat finishes it. The customer reads the invoice line, or the reason, on the credit page of the portal, so a reason is written for them; who granted stays with us.

OUR PROVIDER BALANCE is checked after the claim and before the server is asked, over every customer of the environment: what the shared servers and all companies still hold, and what other runs claimed or asked for and did not finish, valued at what it costs us, plus this grant, may not pass 90 percent of the funding recorded on the shared servers (`ai_funding`; one top-up recorded on several of them counts once, by its reference). A database that cannot be read refuses the grant. A company's own server is told nothing of it.

WHILE REDIACC AI IS SWITCHED OFF on the company's server (`REDIACC_AI` in its config) a grant still works, and the printed line says that the credits cannot be used yet.

A REFUND returns the unused part of one grant, once.
"""

from __future__ import annotations

import hashlib
import json
import math
import re
import time
import uuid
from typing import TYPE_CHECKING, Any, NamedTuple

from rediacc_ci import paths
from rediacc_ci.deploy import proxy_configs as pc
from rediacc_ci.enterprise import (
    billing_country,
    company_report,
    names,
    onboarding,
    registry,
    secrets,
)
from rediacc_ci.housekeeping import cf_inventory
from rediacc_ci.well_known import PRODUCT_DOMAIN

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable, Sequence

    from rediacc_ci.enterprise import lifecycle

API_KEY_ENTRY = "ACCOUNT_SERVER_API_KEY"
CREDITS_PATH = onboarding.SUBSCRIPTIONS_PATH + "ai-credits"
REFUND_PATH = CREDITS_PATH + "/refund"
COUNTRY_PATH = onboarding.SUBSCRIPTIONS_PATH + "billing-country"
MAX_CREDITS = 1_000_000
SWITCHED_OFF = ". Rediacc AI is switched off on this server (REDIACC_AI), so the credits cannot be used yet; their end date stays as it is"
MAX_REFERENCE = 200
MONTHS = 12
# The twins of packages/shared/src/ai-credits/price-table.ts and of FUNDING_CAP_SHARE in private/account/src/services/ai-credits.service.ts; test_enterprise_ai_credits.py compares them.
PRICE_BUFFER = 1.05
THINNEST_MARGIN = 1.15
FUNDING_CAP_SHARE = 0.9
# What the server says of the country of the billing address, when the credits cannot be used for it.
COUNTRY_NOTES = {
    "unknown": ". The company has no billing country, so its server refuses Rediacc AI; set it with `./run.sh enterprise country`",
    "unsupported": ". Rediacc AI is not offered in the country of the company's billing address, so the credits cannot be used",
}

INVOICE_RE = re.compile(r"[A-Z0-9][A-Z0-9-]{2,39}")
CLAIMED, YIELDED = "credits-claimed", "credits-yielded"
ASKED, GRANTED, REFUSED = "credits-asked", "credits-granted", "credits-refused"
# How often, and with what pause, the first of two companies looks whether the other gave its claim up.
LOOKS, PAUSE_S = 5, 2.0
# Answers of the server that do not say "nothing was granted": it holds another amount under the key, or it gave up waiting.
KEY_USED, REQUEST_TIMEOUT = "KEY_USED", 408
COUNTRY_SET = "billing-country"
REFUND_ASKED, REFUNDED = "credits-refund-asked", "credits-refunded"
ROWS_SQL = (
    "SELECT id, at, company_id, actor, action, detail FROM audit"
    " WHERE action LIKE 'credits-%' ORDER BY id"
)
OUTSTANDING_SQL = "SELECT COALESCE(SUM(credits), 0) AS credits FROM ai_credit_ledger"
LOTS_SQL = "SELECT id, org_id FROM ai_credit_lots"
FUNDING_SQL = "SELECT reference, SUM(amount_usd_milli) AS milli FROM ai_funding GROUP BY reference"


class CreditsError(RuntimeError):
    """A refusal or a failed step; it names a company by its id or key and never a secret."""


class Grant(NamedTuple):
    key: str
    credits: int
    reference: str
    months: int


# --- what is asked ------------------------------------------------------------------


def invoice_grant(amount: int, invoice: str, line: int, months: int = MONTHS) -> Grant:
    number = invoice.strip().upper()
    if not INVOICE_RE.fullmatch(number):
        raise CreditsError("--invoice %r is not an invoice number" % invoice)
    if line < 1:
        raise CreditsError("--line counts from 1")
    return _checked(
        Grant("invoice:%s:%d" % (number, line), amount, "%s, line %d" % (number, line), months)
    )


def hand_grant(
    amount: int, reason: str, months: int = MONTHS, new_id: Callable[[], str] | None = None
) -> Grant:
    fresh = (new_id or (lambda: uuid.uuid4().hex[:8]))()
    return _checked(Grant("hand:" + fresh, amount, " ".join(reason.split()), months))


def _checked(grant: Grant) -> Grant:
    if not 1 <= grant.credits <= MAX_CREDITS:
        raise CreditsError("--credits is a whole number from 1 to %d" % MAX_CREDITS)
    if not 1 <= grant.months <= MONTHS:
        raise CreditsError("--expires-in-months is a whole number from 1 to %d" % MONTHS)
    if not 1 <= len(grant.reference) <= MAX_REFERENCE:
        raise CreditsError("a grant without an invoice needs a --reason of 1 to 200 characters")
    return grant


# --- our provider balance ------------------------------------------------------------


def cost_usd_milli(amount: int) -> int:
    """What credits can cost us at a provider, in 0.001 USD (`AiCreditsService.providerCostUsdMilli`)."""
    return math.ceil(amount / (PRICE_BUFFER * THINNEST_MARGIN))


def shared_databases(bench: bool, root: pathlib.Path | None = None) -> list[str]:
    """The account databases of the shared servers of one environment."""
    rows = pc.load_regions(root or paths.repo_root())
    if not bench:
        return [str(row["d1"]["name"]) for row in rows]
    benches = [(str(row["id"]), pc.bench_object(row)) for row in rows]
    live = registry.bench_region_ids()
    return [str(found["d1"]["name"]) for rid, found in benches if found and rid in live]


def check_balance(ctx: lifecycle.Context, amount: int, unfinished: int = 0) -> tuple[int, int]:
    """(what everything granted could cost us with this grant and the `unfinished` ones, the funding), in 0.001 USD; CreditsError when it would pass the cap or cannot be known."""
    companies = {
        "account-%s" % row["name"]: "company %s" % cf_inventory.company_id_key(str(row["id"]))
        for row in ctx.registry.companies()
        if row["state"] in ("active", "suspended")
    }
    shared = shared_databases(ctx.bench)
    outstanding = 0
    funding: dict[str, int] = {}
    for database in (*shared, *companies):
        try:
            outstanding += max(0, int(ctx.query(database, OUTSTANDING_SQL, [])[0]["credits"]))
            if database in shared:
                for row in ctx.query(database, FUNDING_SQL, []):
                    reference = str(row["reference"]).strip()
                    funding[reference] = max(funding.get(reference, 0), int(row["milli"]))
        except company_report.TRANSPORT_ERRORS as exc:
            raise CreditsError(
                "the credits of %s cannot be read (%s), so our provider balance is unknown; nothing was granted"
                % (companies.get(database, database), type(exc).__name__)
            ) from None
    cost, held = cost_usd_milli(outstanding + unfinished + amount), sum(funding.values())
    if cost > held * FUNDING_CAP_SHARE:
        raise CreditsError(
            "nothing was granted: all credits together could then cost us %.2f USD, and %d percent of the recorded funding is %.2f USD%s; record a provider top-up first (/account/admin/ai-credits)"
            % (
                cost / 1000,
                FUNDING_CAP_SHARE * 100,
                held * FUNDING_CAP_SHARE / 1000,
                " (%d credits of other grants are asked for and not finished)" % unfinished
                if unfinished
                else "",
            )
        )
    return cost, held


def lot_id(org_id: str, key: str) -> str:
    """The id a company's server gives the lot of a key (`AiCreditsService.grantCompany`)."""
    found = hashlib.sha256(("ai-credit-lot:%s:%s" % (org_id, key)).encode()).hexdigest()
    return "%s-%s-%s-%s-%s" % (found[:8], found[8:12], found[12:16], found[16:20], found[20:32])


# --- the record --------------------------------------------------------------------


def rows_of(ctx: lifecycle.Context) -> list[dict[str, Any]]:
    """Every credit row of the registry, all regions, with its detail decoded."""
    out: list[dict[str, Any]] = []
    for found in ctx.registry.read_all(ROWS_SQL).values():
        out.extend({**row, "detail": json.loads(row["detail"] or "{}")} for row in found)
    return out


def _of_key(rows: Sequence[dict], key: str, company_id: str) -> list[dict]:
    return [r for r in rows if r["company_id"] == company_id and r["detail"].get("key") == key]


class Hold(NamedTuple):
    """What one company has of a line: `state` is CLAIMED (its server was never asked), ASKED (it may have granted) or GRANTED."""

    company_id: str
    state: str
    grant: Grant
    row: dict[str, Any]


def holds_of(rows: Sequence[dict], key: str) -> list[Hold]:
    """Who has the line, or may have it. Claims and asks are counted, so that a run which gives up takes back its own alone; a grant is final."""
    seen: dict[tuple[str, Grant], dict[str, Any]] = {}
    for row in rows:
        detail = row["detail"]
        if detail.get("key") != key or row["action"] not in (
            CLAIMED,
            YIELDED,
            ASKED,
            REFUSED,
            GRANTED,
        ):
            continue
        grant = Grant(key, detail["credits"], detail["reference"], detail["months"])
        now = seen.setdefault(
            (row["company_id"], grant), {CLAIMED: 0, ASKED: 0, GRANTED: 0, "row": row}
        )
        # Never below none: a run that took over a dead run's claim can give up what was counted off already, and the next claim must show.
        if row["action"] == YIELDED:
            now[CLAIMED] = max(0, now[CLAIMED] - 1)
        elif row["action"] == REFUSED:
            now[ASKED] = max(0, now[ASKED] - 1)
        else:
            now[row["action"]] += 1
            # An ask follows the claim of the same run.
            now[CLAIMED] -= row["action"] == ASKED and now[CLAIMED] > 0
            now["row"] = row
    return [
        Hold(company_id, state, grant, now["row"])
        for (company_id, grant), now in seen.items()
        for state in [next((s for s in (GRANTED, ASKED, CLAIMED) if now[s] > 0), None)]
        if state
    ]


def _last(rows: Sequence[dict], *actions: str) -> dict | None:
    return next((r for r in reversed(rows) if r["action"] in actions), None)


def _record(
    ctx: lifecycle.Context, company: lifecycle.Target, action: str, by: str, detail: dict
) -> None:
    ctx.query(
        registry.control_database(company.region, ctx.bench),
        "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, ?, ?, ?)",
        [ctx.now(), company.id, by, action, json.dumps(detail, sort_keys=True)],
    )


# --- the company's server -----------------------------------------------------------


def _server_key(ctx: lifecycle.Context, company: lifecycle.Target) -> str:
    """The API key of the company's server, read before anything is recorded."""
    name = secrets.store_name(company.id, API_KEY_ENTRY)
    key = ctx.store.read([name]).get(name)
    if not key:
        raise CreditsError("company %s: its %s is not in the store" % (company.id, API_KEY_ENTRY))
    return key


def _call(
    company: lifecycle.Target, key: str, path: str, body: dict, post: Any
) -> tuple[int, dict]:
    host = names.hosts(company.name, PRODUCT_DOMAIN)[0]
    return post("https://%s%s" % (host, path), key, {"companyId": company.id, **body})


def _said(status: int, answer: dict) -> str:
    text = answer.get("reason") or answer.get("error") or answer.get("message") or ""
    return ("HTTP %d %s" % (status, str(text)[:200])).strip() if status else "no answer"


def repeat_command(key: str, bench: bool) -> str:
    return "./run.sh enterprise credits <company> --repeat %s --bao-path enterprise/<company>%s" % (
        key,
        " --bench" if bench else "",
    )


# --- the verbs ---------------------------------------------------------------------


def grant(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    asked: Grant,
    by: str,
    *,
    post: Any = onboarding.account_post,
) -> str:
    """Grant once and record it; the line to print."""
    if company.state != "active":
        raise CreditsError("company %s is %s, not active" % (company.id, company.state))
    if not by.strip():
        raise CreditsError("--by names who grants")
    holds = holds_of(rows_of(ctx), asked.key)
    for other in holds:
        # A line that is only claimed or asked counts as well: that company may have the credits.
        if other.company_id != company.id:
            raise CreditsError(
                "nothing was granted: %s belongs to company %s already (%s)"
                % (asked.key, other.company_id, other.state)
            )
    done = next((h for h in holds if h.state == GRANTED), None)
    if done and done.grant.credits != asked.credits:
        raise CreditsError(
            "nothing was granted: %s granted %d credits already, not %d"
            % (asked.key, done.grant.credits, asked.credits)
        )
    if done:
        return "company %s: %s granted %d credits already, on %s by %s; nothing changed" % (
            company.id,
            asked.key,
            asked.credits,
            done.row["at"],
            done.row["actor"],
        )
    if holds and asked not in [h.grant for h in holds]:
        had = holds[0].grant
        raise CreditsError(
            "nothing was granted: %s was asked for already, with %d credits for %d months, and is not finished; finish that with `%s`"
            % (asked.key, had.credits, had.months, repeat_command(asked.key, ctx.bench))
        )
    return _go(ctx, company, asked, by, holds, post)


def _go(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    asked: Grant,
    by: str,
    holds: Sequence[Hold],
    post: Any,
) -> str:
    """The way from the claim to the answer, or the rest of it when an earlier run began it."""
    server_key = _server_key(ctx, company)
    begun = next((h for h in holds if h.grant == asked), None)
    if begun and begun.state == ASKED:
        # Asked exactly as before, whoever finishes it. The balance was checked then, and the credits may count in it now.
        return _finish(ctx, company, server_key, asked, begun.row["actor"], post, resumed=True)
    # A claim that an earlier run left behind is taken over, so that a refusal frees the line.
    if not begun:
        _record(ctx, company, CLAIMED, by, asked._asdict())
    _hold_alone(ctx, company, asked, by)
    try:
        # The rows first: a grant that is finished meanwhile is then counted twice, and never not at all.
        unfinished = _unfinished(rows_of(ctx), company, asked)
        check_balance(ctx, asked.credits, unfinished)
    except CreditsError:
        _record(ctx, company, YIELDED, by, asked._asdict())
        raise
    _record(ctx, company, ASKED, by, asked._asdict())
    return _finish(ctx, company, server_key, asked, by, post, resumed=False)


def _unfinished(rows: Sequence[dict], company: lifecycle.Target, asked: Grant) -> int:
    """The credits that other runs claimed or asked for, of which no database may know yet."""
    keys = {r["detail"]["key"] for r in rows if r["action"] in (CLAIMED, ASKED)}
    return sum(
        h.grant.credits
        for key in keys
        for h in holds_of(rows, key)
        if h.state != GRANTED and (h.company_id, h.grant) != (company.id, asked)
    )


def _hold_alone(ctx: lifecycle.Context, company: lifecycle.Target, asked: Grant, by: str) -> None:
    """Return when no other run has the line; else give the claim up and raise (TWO RUNS AT ONCE, above). A second run of this company for the same grant is no other: the server takes a key once."""
    for look in range(LOOKS):
        if look:
            time.sleep(PAUSE_S)
        others = [
            h
            for h in holds_of(rows_of(ctx), asked.key)
            if (h.company_id, h.grant) != (company.id, asked)
        ]
        if not others:
            return
        mine = (company.id, asked)
        if any(h.state != CLAIMED or (h.company_id, h.grant) < mine for h in others):
            break
    _record(ctx, company, YIELDED, by, asked._asdict())
    raise CreditsError(
        "nothing was granted: %s is being granted to company %s at this moment (%s)"
        % (asked.key, others[0].company_id, others[0].state)
    )


def _finish(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    server_key: str,
    asked: Grant,
    by: str,
    post: Any,
    *,
    resumed: bool,
) -> str:
    """Ask the server and record what it says. `resumed`: an earlier call may have been granted, so only a grant settles it."""
    body = {
        "credits": asked.credits,
        "key": asked.key,
        "reference": asked.reference,
        "expiresInMonths": asked.months,
    }
    status, answer = _call(company, server_key, CREDITS_PATH, body, post)
    detail = asked._asdict()
    if status in (200, 201) and answer.get("lotId"):
        detail |= {"lot": answer["lotId"], "expires": answer.get("expiresAt")}
        _record(ctx, company, GRANTED, by, detail)
        line = "company %s: %d credits granted for %s, until %s; key %s" % (
            company.id,
            asked.credits,
            asked.reference,
            str(answer.get("expiresAt"))[:10],
            asked.key,
        )
        # Said for a server that does not know the field too: it is older than the switch, and cannot tell.
        if answer.get("available") is not True:
            line += SWITCHED_OFF
        return line + COUNTRY_NOTES.get(str(answer.get("country")), "")
    said = _said(status, answer)
    settled = 400 <= status < 500 and status != REQUEST_TIMEOUT and answer.get("reason") != KEY_USED
    if settled and not resumed:
        _record(ctx, company, REFUSED, by, {**detail, "why": said})
        raise CreditsError("company %s: its server refused the grant: %s" % (company.id, said))
    raise CreditsError(
        "company %s: its server did not confirm the grant (%s), so it may or may not have it; finish it with `%s`"
        % (company.id, said, repeat_command(asked.key, ctx.bench))
    )


def repeat(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    key: str,
    *,
    post: Any = onboarding.account_post,
) -> str:
    """Finish a grant that was begun and never answered, exactly as it was asked."""
    rows = rows_of(ctx)
    last = _last(_of_key(rows, key, company.id), CLAIMED, YIELDED, ASKED, GRANTED, REFUSED)
    if last is None:
        raise CreditsError("company %s: nothing was asked under %s" % (company.id, key))
    holds = [h for h in holds_of(rows, key) if h.company_id == company.id]
    open_ones = [h for h in holds if h.state != GRANTED]
    if len(open_ones) != len(holds) or not holds:
        state = GRANTED if holds else last["action"]
        raise CreditsError("company %s: %s is settled (%s)" % (company.id, key, state))
    # What the server was asked comes before a claim it never saw.
    first = next((h for h in open_ones if h.state == ASKED), open_ones[0])
    if company.state != "active":
        raise CreditsError(_without_the_server(ctx, company, first))
    return _go(ctx, company, first.grant, first.row["actor"], open_ones, post)


def _without_the_server(ctx: lifecycle.Context, company: lifecycle.Target, begun: Hold) -> str:
    """Settle an unfinished grant of a company that may get nothing new; what to say of it."""
    lead = "company %s is %s, not active, so it gets nothing new" % (company.id, company.state)
    detail = begun.grant._asdict()
    if begun.state == ASKED:
        try:
            lots = ctx.query("account-%s" % company.name, LOTS_SQL, [])
        except company_report.TRANSPORT_ERRORS as exc:
            return "%s, and whether it has %s already cannot be read (%s); run this again" % (
                lead,
                begun.grant.key,
                type(exc).__name__,
            )
        if any(row["id"] == lot_id(row["org_id"], begun.grant.key) for row in lots):
            return (
                "%s. Its server has granted %s already, so the line stays with it: run this again once it is active"
                % (lead, begun.grant.key)
            )
    action = REFUSED if begun.state == ASKED else YIELDED
    _record(ctx, company, action, begun.row["actor"], {**detail, "why": lead})
    return "%s. It never got %s, and the line is free again" % (lead, begun.grant.key)


def refund(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    key: str,
    reason: str,
    by: str,
    *,
    post: Any = onboarding.account_post,
) -> str:
    """Take back the unused part of one grant, once, and record it."""
    if not by.strip() or not reason.strip():
        raise CreditsError("a refund needs --by and --reason")
    mine = _of_key(rows_of(ctx), key, company.id)
    done = _last(mine, GRANTED)
    if done is None:
        raise CreditsError("company %s: nothing was granted under %s" % (company.id, key))
    before = _last(mine, REFUNDED)
    if before:
        return "company %s: %d credits of %s were refunded already, on %s; nothing changed" % (
            company.id,
            before["detail"]["refunded"],
            key,
            before["at"],
        )
    detail = {"key": key, "lot": done["detail"]["lot"], "reason": " ".join(reason.split())}
    server_key = _server_key(ctx, company)
    _record(ctx, company, REFUND_ASKED, by, detail)
    status, answer = _call(company, server_key, REFUND_PATH, {"lotId": detail["lot"]}, post)
    if status != 200 or not isinstance(answer.get("refunded"), int):
        raise CreditsError(
            "company %s: the refund of %s is not confirmed (%s); the same command can be run again"
            % (company.id, key, _said(status, answer))
        )
    _record(ctx, company, REFUNDED, by, {**detail, "refunded": answer["refunded"]})
    return "company %s: %d unused credits of %s refunded" % (company.id, answer["refunded"], key)


def set_country(
    ctx: lifecycle.Context, company: lifecycle.Target, country: str, by: str, *, post: Any
) -> str:
    """`enterprise country`: the billing country on the company's server, by which it refuses Rediacc AI, and its record; the line to print."""
    billing_country.check(country)
    if not by.strip():
        raise CreditsError("--by names who sets it; it stays in our registry")
    status, answer = _call(
        company, _server_key(ctx, company), COUNTRY_PATH, {"country": country}, post
    )
    if status != 200 or answer.get("country") != country:
        raise CreditsError(
            "company %s: its server did not take the country (%s); %s"
            % (
                company.id,
                _said(status, answer),
                "settle that first"
                if 400 <= status < 500 and status != REQUEST_TIMEOUT
                else "the same command can be run again",
            )
        )
    _record(ctx, company, COUNTRY_SET, by, {"country": country})
    return "company %s: billing country %s%s" % (company.id, country, billing_country.note(country))


def listing(ctx: lifecycle.Context, company: lifecycle.Target) -> list[str]:
    """What the registry knows of the company's credits, oldest first."""
    out = []
    for row in rows_of(ctx):
        if row["company_id"] != company.id:
            continue
        detail = row["detail"]
        amount = detail.get("refunded", detail.get("credits", ""))
        what = detail.get("reason") or detail.get("reference") or ""
        out.append(
            "%s  %-20s %9s  %-28s by %s: %s"
            % (row["at"], row["action"], amount, detail.get("key"), row["actor"], what)
        )
    return out or ["company %s: no credits were ever asked for" % company.id]
