"""Tells the off-box alerter (workers/ops-health) the state of a company, and compares its list with the company registry.

WHY. ops-health can miss only a report it expects. The two writers of `companies.state` (`onboarding`, `lifecycle`) tell it every change at that moment, so a company whose reporting is broken from its first day is noticed. The registry stays the only source: what is told is read from the row, never typed.

WHAT IS TOLD. The masked key (`cf_inventory.company_id_key`), the region, the state and the time of the last change of state, which is `companies.updated_at` (nothing but a change of state writes that column). No name and no id. A company still `onboarding` is not told, and a bench company never.

A FAILURE IS LOUD AND REPEATABLE. `tell` raises `ReportError` naming the command that repeats it, `./run.sh enterprise report <id>`. A told state is recorded as an `audit` row of the control database. Telling a state twice is harmless, and ops-health keeps the later one.

THE COMPARISON (`differences`) names masked keys only. What it cannot see: a row changed by hand in a control database stays unseen until the next ring release compares.
"""

from __future__ import annotations

import json
import sqlite3
import time
import urllib.error
from typing import TYPE_CHECKING, Any, NamedTuple

from rediacc_ci.core import https
from rediacc_ci.housekeeping import cf_inventory
from rediacc_ci.well_known import OPS_HEALTH_ORIGIN

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Mapping

    from rediacc_ci.enterprise import registry

INGEST_ENV = "OPS_HEALTH_INGEST_TOKEN"
READ_ENV = "OPS_HEALTH_READ_TOKEN"
PROFILE = "ops-health"
TOLD_STATES = ("active", "suspended", "removed")
ONE_SQL = "SELECT id, region, state, updated_at FROM companies WHERE id = ?"
ALL_SQL = "SELECT id, region, state, updated_at FROM companies ORDER BY id"
RECORD_SQL = (
    "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, ?, 'report', ?)"
)
# What a control database query raises when it cannot be had (`registry.Registry.read_all`).
TRANSPORT_ERRORS = (OSError, RuntimeError, ValueError, LookupError, sqlite3.Error)
TRIES = 3
TIMEOUT_S = 20


class ReportError(RuntimeError):
    """ops-health was not told, or could not be asked. Names the company by its id or key, never a token."""


def live_send(method: str, url: str, token: str, body: dict | None) -> tuple[int, dict]:
    req = https.build_request(
        url,
        data=None if body is None else json.dumps(body).encode(),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        method=method,
    )
    try:
        with https.urlopen(req, timeout=TIMEOUT_S) as resp:
            status, raw = int(resp.status), resp.read()
    except urllib.error.HTTPError as exc:
        status, raw = int(exc.code), exc.read()
        exc.close()
    try:
        doc = json.loads(raw)
    except ValueError:
        doc = {}
    return status, doc if isinstance(doc, dict) else {}


def repeat_command(company_id: str) -> str:
    return "./run.sh enterprise report %s" % company_id


def entry(row: Mapping[str, Any]) -> dict[str, str]:
    """What ops-health is told of one registry row."""
    return {
        "key": cf_inventory.company_id_key(str(row["id"])),
        "region": str(row["region"]),
        "state": str(row["state"]),
        "since": str(row["updated_at"]),
    }


class Teller(NamedTuple):
    """The way to ops-health: the environment that holds its token, the transport and the wait between tries."""

    env: Mapping[str, str]
    send: Callable[[str, str, str, dict | None], tuple[int, dict]] = live_send
    sleep: Callable[[float], None] = time.sleep


# ops-health took nothing, since what it holds is dated later.
LATER = "it holds a later state of the company"


def _post(body: dict[str, str], teller: Teller) -> str:
    """Tell one state; "" when it was taken, else why not."""
    token = (teller.env.get(INGEST_ENV) or "").strip()
    if not token:
        return "%s is not set (the profile %s binds it)" % (INGEST_ENV, PROFILE)
    why = ""
    for attempt in range(1, TRIES + 1):
        try:
            status, answer = teller.send("POST", OPS_HEALTH_ORIGIN + "/v1/companies", token, body)
        except OSError as exc:
            why = "no answer (%s)" % type(exc).__name__
        else:
            if status == 200 and answer.get("ok") is True:
                # A later state is held already: the registry row is older than what was told.
                return LATER if answer.get("kept") else ""
            why = "HTTP %d %s" % (status, str(answer.get("error") or "")[:200])
            if 400 <= status < 500:
                break
        if attempt < TRIES:
            teller.sleep(2.0 * attempt)
    return why.strip()


def tell(
    query: registry.Query,
    database: str,
    company_id: str,
    *,
    teller: Teller,
    now: str,
    actor: str,
) -> str:
    """Tell ops-health the state the registry holds of one company, record it, and return that state; ReportError otherwise."""

    def fail(why: str) -> ReportError:
        return ReportError(
            "company %s: ops-health was not told its state: %s; repeat it with `%s`"
            % (company_id, why, repeat_command(company_id))
        )

    try:
        rows = query(database, ONE_SQL, [company_id])
    except TRANSPORT_ERRORS as exc:
        raise fail("the registry cannot be read (%s)" % type(exc).__name__) from None
    if len(rows) != 1:
        raise fail("the registry holds %d rows of it" % len(rows))
    told = entry(rows[0])
    if told["state"] not in TOLD_STATES:
        raise fail("it is still %s" % told["state"])
    why = _post(told, teller)
    if why == LATER and told["since"] < now:
        # The registry decides, and it was read after `now`: a change since then carries a later time and wins. So what ops-health holds came from a clock that ran ahead or from before a restore of the registry, and the state is told as of now, or no repeat could ever pass.
        told = {**told, "since": now}
        why = _post(told, teller)
    if why:
        raise fail(why)
    detail = json.dumps({"state": told["state"], "since": told["since"]})
    try:
        query(database, RECORD_SQL, [now, company_id, actor, detail])
    except TRANSPORT_ERRORS as exc:
        raise ReportError(
            "company %s: ops-health was told its state, but that could not be recorded (%s); repeat it with `%s`"
            % (company_id, type(exc).__name__, repeat_command(company_id))
        ) from None
    return told["state"]


def held(teller: Teller) -> list[dict]:
    """The list of companies ops-health holds; ReportError when it cannot be read, which is never an empty list."""
    token = (teller.env.get(READ_ENV) or "").strip()
    if not token:
        raise ReportError("%s is not set (the profile %s binds it)" % (READ_ENV, PROFILE))
    try:
        status, doc = teller.send("GET", OPS_HEALTH_ORIGIN + "/v1/status", token, None)
    except OSError as exc:
        raise ReportError("ops-health gave no answer (%s)" % type(exc).__name__) from None
    rows = doc.get("companies")
    if status != 200 or not isinstance(rows, list) or not all(isinstance(r, dict) for r in rows):
        raise ReportError("ops-health answered HTTP %d without a list of companies" % status)
    return rows


def differences(
    rows: Iterable[Mapping[str, Any]], listed: Iterable[Mapping[str, Any]], unread: Iterable[str]
) -> list[str]:
    """Each company the registry and the list do not agree on, by masked key, in either direction. A removed company is as good as none, one still onboarding was not told yet, and the regions of `unread` could not be compared."""
    skip = set(unread)
    live = ("active", "suspended")
    want = {e["key"]: e for e in map(entry, rows) if e["state"] in live}
    have = {
        str(r.get("key")): r
        for r in listed
        if r.get("state") in live and r.get("region") not in skip
    }

    def say(of: Mapping[str, Any] | None) -> str:
        return "%s in %s" % (of["state"], of["region"]) if of else "nothing"

    return [
        "company %s: the registry says %s, ops-health %s" % (key, say(a), say(b))
        for key in sorted({*want, *have})
        for a, b in [(want.get(key), have.get(key))]
        if say(a) != say(b)
    ]
