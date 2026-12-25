"""Rediacc AI credits of an Enterprise company: grant, refund and list (agent/plans/PLAN-console-ai-credits.md, ruling RD3 of 2026-12-10).

    ./run.sh enterprise credits <company> --credits <n> --invoice <number> --line <n> --by <who> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --credits <n> --reason <text> [--again] --by <who> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --repeat <key> --by <who> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --refund <key> --reason <text> --by <who> --bao-path enterprise/<company>
    ./run.sh enterprise credits <company> --list

THE WAY IN is the company server's own API key, which we hold for every company (`ACCOUNT_SERVER_API_KEY`, as `enterprise add` uses it). No root user exists on a company's server, and none is needed.

ONCE PER INVOICE LINE. A grant has a key: `invoice:<number>:<line>`, or `hand:<8 hex>` for one with a reason and no invoice. The company's server grants a key once and answers a repeat with the first grant. This tool also refuses a line that any other company has, since one server cannot know of another. Whether the invoice is paid is not checked here.

ONCE PER REASON, unless a second one is meant. Each run of a grant by hand has a new key, so the server cannot tell the same command given twice from two grants. A grant of the same amount and reason to the same company is therefore refused: while the first is not finished always, with the `--repeat` that finishes it, and afterwards until `--again` says that another one is meant.

THE RECORD is the `audit` table of the company's control database, with who, how much, what for and the lot. Every run writes rows of its own, under an id of its own (`run`): `credits-claimed` before anything else, `credits-asked` right before the call, and then how it ended, `credits-granted`, `credits-refused` or `credits-yielded` (given up before the server was asked). The last row of a run is its state. Only what is described under WHAT CANNOT BE FINISHED ends a run of somebody else: such a row says which row of that run it saw (`saw`), and it counts only while that is still the run's last one. So it can end a dead run, and never hides what a live one did meanwhile. A run that dies leaves the line with its company, and the same command or `--repeat <key>` finishes it, as it was asked: another amount or term is refused here. Whatever fails between the claim and the call gives the claim up.

TWO RUNS AT ONCE for one line and two companies: each writes its claim and then reads all of them. A run that sees another claim gives its own up, but for the company whose id sorts first: it looks again for a few seconds and goes on when the other has given up. After its `credits-asked` row a run reads them all once more, and calls only when no other company has the line and nobody has ended this run in the meantime. Each run writes before it reads, so of two runs at least one sees the other, and no two ever call for one line.

WHAT CANNOT BE FINISHED: a company that is suspended or removed gets nothing new, and a server can refuse for good (`PLAN_NOT_ENTITLED`). Then the company's database is asked for the lot. With it the line stays where it is. Without it the line is free again, but only SETTLED_AFTER_S after the last run asked: a call that is still on its way could land after the look. A run calls within START_S of its row, so none is older than that. A removed company is named by its id; when its data was deleted the credits are gone with it. The customer reads the invoice line, or the reason, on the credit page of the portal, so a reason is written for them; who granted stays with us.

OUR PROVIDER BALANCE is checked after the claim and before the server is asked, over every customer of the environment: what the shared servers and all companies still hold, and what other runs claimed or asked for and did not finish, valued at what it costs us, plus this grant, may not pass 90 percent of the funding recorded on the shared servers (`ai_funding`; one top-up recorded on several of them counts once, by its reference). A database that cannot be read refuses the grant. A company's own server is told nothing of it.

WHILE REDIACC AI IS SWITCHED OFF on the company's server (`REDIACC_AI` in its config) a grant still works, and the printed line says that the credits cannot be used yet.

A REFUND returns the unused part of one grant, once. The line stays used, also when it was granted to the wrong company: what that company spent before the refund was paid for with it. The right company then gets its credits with `--reason`, which names the invoice line for the customer.
"""

from __future__ import annotations

import datetime
import hashlib
import json
import math
import re
import time
import unicodedata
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
# How long after its `credits-asked` row a run may still begin its call, and after which time no call can arrive any more: that, the 60 seconds account_post waits, and a wide margin for clocks that differ.
START_S, SETTLED_AFTER_S = 60, 900
# Answers of the server that do not say "nothing was granted": it holds another amount under the key, or it gave up waiting.
KEY_USED, REQUEST_TIMEOUT = "KEY_USED", 408
COUNTRY_SET = "billing-country"
STEPS = (CLAIMED, YIELDED, ASKED, REFUSED, GRANTED)
HAND = "hand:"
REFUND_ASKED, REFUNDED = "credits-refund-asked", "credits-refunded"
ROWS_SQL = (
    "SELECT id, at, company_id, actor, action, detail FROM audit"
    " WHERE action LIKE 'credits-%' ORDER BY id"
)
REMOVED_SQL = (
    "SELECT detail FROM audit WHERE company_id = ? AND action = 'remove' ORDER BY id DESC LIMIT 1"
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
    return _checked(Grant(HAND + fresh, amount, " ".join(reason.split()), months))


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
    """What one company has of a line: `state` is CLAIMED (its server was never asked), ASKED (it may have granted) or GRANTED; `runs` are the last rows of the runs that did not end, oldest first."""

    company_id: str
    state: str
    grant: Grant
    row: dict[str, Any]
    runs: tuple[dict[str, Any], ...] = ()


def _grant_of(row: dict[str, Any]) -> Grant:
    detail = row["detail"]
    return Grant(detail["key"], detail["credits"], detail["reference"], detail["months"])


def holds_of(rows: Sequence[dict], key: str) -> list[Hold]:
    """Who has the line, or may have it. A grant is final, whatever other runs did."""
    ends: dict[tuple[str, Grant], dict[str, dict[str, Any]]] = {}
    # Row ids count within one region, so a row is named together with its company.
    ended: set[tuple[str, int]] = set()
    granted: dict[tuple[str, Grant], dict[str, Any]] = {}
    for row in rows:
        if row["detail"].get("key") != key or row["action"] not in STEPS:
            continue
        who = (row["company_id"], _grant_of(row))
        if "saw" in row["detail"]:
            # Somebody else ended the run as it stood in that row. When it has gone on since, this ends nothing.
            ended.add((row["company_id"], row["detail"]["saw"]))
            continue
        # The last row of a run is its state.
        ends.setdefault(who, {})[row["detail"].get("run", "")] = row
        if row["action"] == GRANTED:
            granted.setdefault(who, row)
    out = []
    for who, runs in ends.items():
        begun = tuple(
            r
            for r in runs.values()
            if r["action"] in (CLAIMED, ASKED) and (who[0], r["id"]) not in ended
        )
        if who in granted:
            out.append(Hold(who[0], GRANTED, who[1], granted[who]))
        elif begun:
            # What a server was asked comes before a claim it never saw.
            first = next((r for r in begun if r["action"] == ASKED), begun[0])
            out.append(Hold(who[0], first["action"], who[1], first, begun))
    return out


def _by_hand_alike(rows: Sequence[dict], company: lifecycle.Target, asked: Grant) -> list[Hold]:
    """The grants by hand of the same amount and reason to the same company, under other keys."""
    if not asked.key.startswith(HAND):
        return []
    keys = {
        r["detail"]["key"]
        for r in rows
        if r["company_id"] == company.id
        and r["action"] in STEPS
        and r["detail"]["key"].startswith(HAND)
        and r["detail"]["key"] != asked.key
        and (r["detail"]["credits"], r["detail"]["reference"]) == (asked.credits, asked.reference)
    }
    return [h for key in sorted(keys) for h in holds_of(rows, key)]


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
    return (
        "./run.sh enterprise credits <company> --repeat %s --by <who> --bao-path enterprise/<company>%s"
        % (
            key,
            " --bench" if bench else "",
        )
    )


# --- the verbs ---------------------------------------------------------------------


def grant(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    asked: Grant,
    by: str,
    *,
    again: bool = False,
    post: Any = onboarding.account_post,
) -> str:
    """Grant once and record it; the line to print."""
    if company.state != "active":
        raise CreditsError("company %s is %s, not active" % (company.id, company.state))
    if not by.strip():
        raise CreditsError("--by names who grants")
    rows = rows_of(ctx)
    alike = _by_hand_alike(rows, company, asked)
    _refuse_alike(ctx, alike, again=again)
    holds = holds_of(rows, asked.key)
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
    return _go(ctx, company, asked, by, holds, post, seen=frozenset(h.grant.key for h in alike))


def _refuse_alike(ctx: lifecycle.Context, alike: Sequence[Hold], *, again: bool) -> None:
    """The same grant by hand a second time is refused: always while the first is not finished, and after it unless `again` says that another one is meant."""
    begun = next((h for h in alike if h.state != GRANTED), None)
    if begun:
        raise CreditsError(
            "nothing was granted: the same amount for the same reason was begun on %s by %s and is not finished; finish it with `%s`. If another one is meant, grant it after that"
            % (begun.row["at"], begun.row["actor"], repeat_command(begun.grant.key, ctx.bench))
        )
    if alike and not again:
        last = max(alike, key=lambda h: h.row["at"])
        raise CreditsError(
            "nothing was granted: the same amount for the same reason was granted on %s by %s (%s). If another one is meant, add --again"
            % (last.row["at"], last.row["actor"], last.grant.key)
        )


class Run(NamedTuple):
    """One run of a grant: it writes its rows under its own id, and `resumed` says that an earlier one asked the server already."""

    ctx: lifecycle.Context
    company: lifecycle.Target
    asked: Grant
    by: str
    id: str
    begun_by: str
    resumed: bool
    # The grants alike that were done before this run began, and that `--again` allows.
    seen: frozenset[str]

    def write(self, action: str, **more: Any) -> None:
        began = {} if self.begun_by == self.by else {"begun_by": self.begun_by}
        detail = {**self.asked._asdict(), "run": self.id, **began, **more}
        _record(self.ctx, self.company, action, self.by, detail)

    def rivals(self) -> list[Hold]:
        """Whoever else has the line now, or has begun the same grant by hand. Raises when somebody has ended this run: the line may be another's from then on."""
        rows = rows_of(self.ctx)
        ended = next(
            (r for r in rows if "saw" in r["detail"] and r["detail"].get("run") == self.id), None
        )
        if ended:
            raise CreditsError(
                "nothing was granted: %s ended this run at %s, with --repeat, while it was at work; look why before it is granted again"
                % (ended["actor"], ended["at"])
            )
        mine = (self.company.id, self.asked)
        others = [h for h in holds_of(rows, self.asked.key) if (h.company_id, h.grant) != mine]
        # An earlier run of this very grant is finished whatever else was begun.
        alike = [] if self.resumed else _by_hand_alike(rows, self.company, self.asked)
        return others + [h for h in alike if h.state != GRANTED or h.grant.key not in self.seen]


def _go(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    asked: Grant,
    by: str,
    holds: Sequence[Hold],
    post: Any,
    *,
    seen: frozenset[str] = frozenset(),
) -> str:
    """The way from the claim to the answer, or the rest of it when an earlier run asked already."""
    server_key = _server_key(ctx, company)
    begun = next((h for h in holds if h.grant == asked), None)
    run = Run(
        ctx,
        company,
        asked,
        by,
        uuid.uuid4().hex[:8],
        begun.row["actor"] if begun else by,
        resumed=begun is not None and begun.state == ASKED,
        seen=seen,
    )
    try:
        if not run.resumed:
            # What this person knew of, so that whoever finishes the run in their place knows no more.
            run.write(CLAIMED, seen=sorted(seen))
            _hold_alone(run)
            # The rows first: a grant that is finished meanwhile is then counted twice, and never not at all. A resumed one was checked when it was asked, and its credits may count already.
            unfinished = _unfinished(rows_of(ctx), company, asked)
            check_balance(ctx, asked.credits, unfinished)
        at = ctx.now()
        run.write(ASKED)
        rivals = run.rivals()
        if rivals:
            raise _given_way(rivals[0])
        if _seconds(at, ctx.now()) > START_S:
            raise CreditsError(
                "the server was not asked: more than %d seconds passed since the record said so; run it again"
                % START_S
            )
    except (Exception, KeyboardInterrupt) as exc:
        _give_up(run, exc)
        raise
    return _finish(run, server_key, post)


def _give_up(run: Run, exc: BaseException) -> None:
    """End a run that never called. A claim that cannot be taken back is said, since it holds the line and counts against other grants."""
    try:
        run.write(YIELDED, why=type(exc).__name__)
    except company_report.TRANSPORT_ERRORS as failed:
        raise CreditsError(
            "the server was not asked (%s), but the claim on %s could not be taken back (%s), so it may still hold the line; finish or free it with `%s`"
            % (
                exc if isinstance(exc, CreditsError) else type(exc).__name__,
                run.asked.key,
                type(failed).__name__,
                repeat_command(run.asked.key, run.ctx.bench),
            )
        ) from None
    if isinstance(exc, company_report.TRANSPORT_ERRORS) and not isinstance(exc, RuntimeError):
        raise CreditsError(
            "the server was not asked: the registry did not answer (%s); run it again"
            % type(exc).__name__
        ) from None


def _seconds(since: str, until: str) -> float:
    return (
        datetime.datetime.fromisoformat(until) - datetime.datetime.fromisoformat(since)
    ).total_seconds()


def _unfinished(rows: Sequence[dict], company: lifecycle.Target, asked: Grant) -> int:
    """The credits that other runs claimed or asked for, of which no database may know yet."""
    keys = {r["detail"]["key"] for r in rows if r["action"] in (CLAIMED, ASKED)}
    return sum(
        h.grant.credits
        for key in keys
        for h in holds_of(rows, key)
        if h.state != GRANTED and (h.company_id, h.grant) != (company.id, asked)
    )


def _given_way(other: Hold) -> CreditsError:
    return CreditsError(
        "nothing was granted: %s is being granted to company %s at this moment (%s)"
        % (other.grant.key, other.company_id, other.state)
    )


def _hold_alone(run: Run) -> None:
    """Return when no other run has the line; else raise (TWO RUNS AT ONCE, above). A second run of this company for the same grant is no other: the server takes a key once."""
    mine = (run.company.id, run.asked)
    for look in range(LOOKS):
        if look:
            time.sleep(PAUSE_S)
        others = run.rivals()
        if not others:
            return
        if any(h.state != CLAIMED or (h.company_id, h.grant) < mine for h in others):
            break
    raise _given_way(others[0])


def _finish(run: Run, server_key: str, post: Any) -> str:
    """Ask the server and record what it says."""
    asked, company = run.asked, run.company
    body = {
        "credits": asked.credits,
        "key": asked.key,
        "reference": asked.reference,
        "expiresInMonths": asked.months,
    }
    status, answer = _call(company, server_key, CREDITS_PATH, body, post)
    if status in (200, 201) and answer.get("lotId"):
        run.write(GRANTED, lot=answer["lotId"], expires=answer.get("expiresAt"))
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
        line += COUNTRY_NOTES.get(str(answer.get("country")), "")
        return line + _same_reason_elsewhere(run)
    said = _said(status, answer)
    if 400 <= status < 500 and status != REQUEST_TIMEOUT and answer.get("reason") != KEY_USED:
        # This call granted nothing. What an earlier one did is in the company's database.
        run.write(REFUSED, why=said)
        raise CreditsError(
            "company %s: its server refused the grant: %s. %s"
            % (company.id, said, _settle(run.ctx, company, asked, run.by))
        )
    raise CreditsError(
        "company %s: its server did not confirm the grant (%s), so it may or may not have it; finish it with `%s`"
        % (company.id, said, repeat_command(asked.key, run.ctx.bench))
    )


def _same_reason_elsewhere(run: Run) -> str:
    """A hint for the person who granted by hand: another company was given credits for the same reason. It may be the sign of a wrong company, and as well a reason two share, so nothing is refused. The customers of the shared servers are not in this registry. The grant is done by now, so a registry that does not answer costs the hint alone."""
    if not run.asked.key.startswith(HAND):
        return ""
    try:
        rows = rows_of(run.ctx)
    except company_report.TRANSPORT_ERRORS:
        return ""
    words = _bare(run.asked.reference)
    found = [
        r
        for r in rows
        if r["action"] == GRANTED
        and r["company_id"] != run.company.id
        and _bare(r["detail"]["reference"]) == words
    ]
    if not found:
        return ""
    last = max(found, key=lambda r: r["at"])
    return (
        ". Company %s was granted credits for the same reason on %s; if this was the wrong company, take them back with --refund %s"
        % (last["company_id"], last["at"][:10], run.asked.key)
    )


def _bare(text: str) -> str:
    """A reference without its spaces and capitals, as `sameReference` of the account server compares them."""
    return "".join(unicodedata.normalize("NFKC", text).split()).lower()


def repeat(
    ctx: lifecycle.Context,
    company: lifecycle.Target,
    key: str,
    by: str,
    *,
    post: Any = onboarding.account_post,
) -> str:
    """Finish a grant that was begun and never answered, exactly as it was asked, or free its line when it cannot be."""
    if not by.strip():
        raise CreditsError("--by names who finishes it")
    rows = rows_of(ctx)
    last = _last(_of_key(rows, key, company.id), *STEPS)
    if last is None:
        raise CreditsError("company %s: nothing was asked under %s" % (company.id, key))
    holds = [h for h in holds_of(rows, key) if h.company_id == company.id]
    if not holds or any(h.state == GRANTED for h in holds):
        state = GRANTED if holds else last["action"]
        raise CreditsError("company %s: %s is settled (%s)" % (company.id, key, state))
    first = next((h for h in holds if h.state == ASKED), holds[0])
    if company.state != "active":
        raise CreditsError(
            "company %s is %s, not active, so it gets nothing new. %s"
            % (company.id, company.state, _settle(ctx, company, first.grant, by))
        )
    # An equal grant that was finished before this one was begun is no rival: this one was meant beside it, with --again. The claim says which ones its run knew of.
    claim = next(r for r in _of_key(rows, key, company.id) if r["action"] in STEPS)
    seen = frozenset(claim["detail"].get("seen", ()))
    done = [h for h in _by_hand_alike(rows, company, first.grant) if h.state == GRANTED]
    rival = next((h for h in done if h.grant.key not in seen), None)
    if rival and not (first.state == ASKED and _lot_of(ctx, company, key)):
        raise CreditsError(
            "nothing was granted: the same amount for the same reason was granted on %s by %s (%s), which whoever began %s did not know. %s. If another one is meant, grant it with --again"
            % (
                rival.row["at"],
                rival.row["actor"],
                rival.grant.key,
                key,
                _settle(ctx, company, first.grant, by),
            )
        )
    return _go(ctx, company, first.grant, by, holds, post, seen=seen)


def _settle(ctx: lifecycle.Context, company: lifecycle.Target, asked: Grant, by: str) -> str:
    """Free a line whose runs cannot be finished, when the company has no lot of it and no call can still bring one; what to say of it. The one place that ends the runs of others."""
    rows = rows_of(ctx)
    hold = next(
        (h for h in holds_of(rows, asked.key) if (h.company_id, h.grant) == (company.id, asked)),
        None,
    )
    if hold is None:
        return "The line %s is free" % asked.key
    if hold.state == GRANTED:
        return "Another run got %s granted meanwhile" % asked.key
    newest = max(r["at"] for r in hold.runs)
    # Only an ask is waited for. A claim has no call on its way, and to wait for it would add nothing: a run still at work sees before it calls that it was ended, or it has asked by then, and what ends its claim does not count.
    if hold.state == ASKED and _seconds(newest, ctx.now()) < SETTLED_AFTER_S:
        return (
            "%s was asked for at %s, and that call may still arrive: the line stays with the company; run `%s` %d minutes after that"
            % (asked.key, newest, repeat_command(asked.key, ctx.bench), SETTLED_AFTER_S // 60)
        )
    lot = _lot_of(ctx, company, asked.key) if hold.state == ASKED else False
    if lot and company.state == "removed":
        # Nobody can finish it any more, and its database says how it ended.
        found = {"run": "database", "why": "found in its database after it was removed"}
        _record(ctx, company, GRANTED, by, {**asked._asdict(), **found})
        return "It had got %s before that, which is recorded now: the line stays used" % asked.key
    if lot:
        return (
            "Its server has granted %s already, so the line stays with it: run this again once it is active and its server answers"
            % asked.key
        )
    why = "never granted" if lot is False else "unknown: its data was deleted"
    for row in hold.runs:
        _record(
            ctx,
            company,
            REFUSED if row["action"] == ASKED else YIELDED,
            by,
            {
                **asked._asdict(),
                "run": row["detail"].get("run", ""),
                "saw": row["id"],
                "why": why,
            },
        )
    # A run still at work can have asked its server since the look: then its line is not free, whatever was written.
    if any(
        (h.company_id, h.grant) == (company.id, asked) for h in holds_of(rows_of(ctx), asked.key)
    ):
        return (
            "%s was asked for meanwhile, by a run that is still at work: the line stays with the company; run `%s` in %d minutes"
            % (asked.key, repeat_command(asked.key, ctx.bench), SETTLED_AFTER_S // 60)
        )
    if lot is None:
        return (
            "Its data was deleted, so whether it ever got %s cannot be told; unused credits are gone with it. The line is free again"
            % asked.key
        )
    return "It never got %s, and the line is free again" % asked.key


def _lot_of(ctx: lifecycle.Context, company: lifecycle.Target, key: str) -> bool | None:
    """Whether the company's database holds the lot of `key`, None when its data was deleted and nobody can tell any more. CreditsError when it can still be told, but not now; then nothing is settled."""
    try:
        if company.state == "removed":
            found = ctx.query(
                registry.control_database(company.region, ctx.bench), REMOVED_SQL, [company.id]
            )
            if found and json.loads(found[0]["detail"] or "{}").get("data_deleted"):
                return None
            if ctx.registry.find(company.name):
                raise CreditsError(
                    "company %s: another company has its name now, so its own database cannot be told apart, and whether it has %s is unknown"
                    % (company.id, key)
                )
        lots = ctx.query("account-%s" % company.name, LOTS_SQL, [])
    except CreditsError:
        raise
    except company_report.TRANSPORT_ERRORS as exc:
        raise CreditsError(
            "company %s: whether it has %s already cannot be read (%s), so the line stays with it; run this again"
            % (company.id, key, type(exc).__name__)
        ) from None
    return any(row["id"] == lot_id(row["org_id"], key) for row in lots)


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
