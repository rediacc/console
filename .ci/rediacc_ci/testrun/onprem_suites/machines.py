"""The `machines` suite: the machine rule on a customer's own account server (PLAN-license-machines.md LM10, LM12).

`certificate_numbers_apply` reads what the stack's own subscription may run and compares it with the certificate the server was given. `license_in_the_callers_name` is the license call of a served command (LM11): the daemon's token names the person who called. The other scenarios each seed a customer of their own whose order names 2 machines and 2 new ones at once, so that three made-up machines meet every limit without a change to the stack's own subscription, which the other suites use. A machine is made up as an id in an HTTP request: the claim is what the server counts, not what renet does.

A server without mail tells nobody, so the 30 days after which new work waits everywhere never begin there. `over_the_plan` proves that too: 60 days later only the extra machine waits.

Dates are moved with `ops.machine_dates.age` on the stack's own database file.
"""

from __future__ import annotations

import json
import secrets
import uuid
from typing import TYPE_CHECKING

from rediacc_ci.ops import machine_dates
from rediacc_ci.testrun.onprem_suites import Result, failed, passed, scenario

if TYPE_CHECKING:
    from rediacc_ci.testrun.onprem_scenarios import Context

LICENSES = "/account/api/v1/licenses"
SCOPES = ["license:read", "license:activate", "subscription:read"]
# packages/shared/src/subscription/constants.ts NEW_MACHINES_AT_ONCE_MAX
NEW_AT_ONCE_MAX = 100
ORDER = {"orderMachines": 2, "orderNewMachines": 2}
# Past the 7 free days, and far past the 30 days a mail would have started.
COUNTED_AFTER_DAYS = 8
LONG_AFTER_DAYS = 60


class UnexpectedError(RuntimeError):
    """An answer that is not the one the rule asks for; the runner reports it as the failed verdict."""


class Customer:
    """One customer of the stack's account server, with their token."""

    def __init__(self, ctx: Context) -> None:
        self.ctx = ctx
        email = "onprem-machines-%s@rediacc.io" % secrets.token_hex(4)
        port = int(ctx.value("ONPREM_ACCOUNT_PORT"))
        (token,) = ctx.rt.seed(port, email, {"onprem-machines": SCOPES}, ORDER)
        ctx.remember(token)
        self.headers = {"Authorization": "Bearer " + token}
        self.subscription_id = str(self.status().get("subscriptionId") or "")

    def status(self) -> dict:
        return read_status(self.ctx, self.headers)

    def machines(self) -> dict:
        return numbers_of(self.status())

    def state_of(self, machine: str) -> str:
        found = [m for m in self.machines().get("machines", []) if m.get("machineId") == machine]
        return str(found[0].get("state")) if found else "none"

    def post(self, path: str, body: dict) -> tuple[int, dict]:
        url = self.ctx.value("ONPREM_ACCOUNT_URL") + LICENSES + path
        status, text = self.ctx.http_post(url, body, self.headers)
        return status, _object(text)

    def ask(self, machine: str, restored_from: str = "") -> tuple[int, dict]:
        """Ask for the license of a new app, or of one restored from the app `restored_from`. The id of the app asked for is in the answer under `app`."""
        app = str(uuid.uuid4())
        body = {
            "machineId": machine,
            "repositoryGuid": app,
            "kind": "grand",
            "requestedSizeGb": 1,
            "purpose": "restore" if restored_from else "new",
            **({"restoredFrom": restored_from} if restored_from else {}),
        }
        status, answer = self.post("/activate-repo", body)
        return status, {**answer, "app": app}

    def licensed(self, machine: str, what: str, restored_from: str = "") -> dict:
        """The answer with the license the machine gets; anything else ends the scenario."""
        status, body = self.ask(machine, restored_from)
        if not 200 <= status < 300 or not isinstance(body.get("license"), dict):
            raise UnexpectedError("%s: HTTP %d %s" % (what, status, body.get("code") or ""))
        return body

    def refused(self, machine: str, code: str, what: str, restored_from: str = "") -> None:
        status, body = self.ask(machine, restored_from)
        if status != 403 or body.get("code") != code:
            raise UnexpectedError(
                "%s: HTTP %d %s, want 403 %s" % (what, status, body.get("code") or "", code)
            )

    def renewed(self, machine: str, license_blob: dict, what: str) -> None:
        status, body = self.post("/renew", {"license": license_blob, "machineId": machine})
        if status != 200 or not isinstance(body.get("license"), dict):
            raise UnexpectedError("%s: HTTP %d %s" % (what, status, body.get("code") or ""))

    def later(self, days: int) -> None:
        """Let `days` pass for this customer's machines, and for nobody else's."""
        rows = machine_dates.sqlite_rows(self.ctx.value("ONPREM_ACCOUNT_SQLITE"))
        try:
            for step in range(0, days, machine_dates.MAX_DAYS):
                part = min(machine_dates.MAX_DAYS, days - step)
                machine_dates.age(rows, self.subscription_id, part)
        except machine_dates.RefusalError as exc:
            raise UnexpectedError("the dates could not be moved: %s" % exc) from None


def _object(text: str) -> dict:
    try:
        body = json.loads(text)
    except ValueError:
        return {}
    return body if isinstance(body, dict) else {}


def read_status(ctx: Context, headers: dict[str, str]) -> dict:
    status, text = ctx.http_get(ctx.value("ONPREM_ACCOUNT_URL") + LICENSES + "/status", headers)
    if status != 200:
        raise UnexpectedError("the license status answered HTTP %d" % status)
    return _object(text)


def numbers_of(status: dict) -> dict:
    machines = status.get("machines")
    if not isinstance(machines, dict):
        raise UnexpectedError("the license status names no machines")
    return machines


def machine() -> str:
    return secrets.token_hex(32)


def want(actual: object, expected: object, what: str) -> None:
    if actual != expected:
        raise UnexpectedError("%s: %r, want %r" % (what, actual, expected))


@scenario("machines", "certificate_numbers_apply")
def certificate_numbers_apply(ctx: Context) -> Result:
    """What the server lets its own subscription run is what its certificate says."""
    if ctx.value("ONPREM_LICENCE_CERT_ID") == "none":
        return failed("the stack runs without a certificate, so its numbers cannot be compared")
    covered = int(ctx.value("ONPREM_LICENCE_MACHINES"))
    # A certificate from before the number of new machines names none; the plan's own rule applies then.
    named = ctx.value("ONPREM_LICENCE_NEW_MACHINES")
    new_at_once = int(named) if named else min(covered, NEW_AT_ONCE_MAX)
    # A person of the organization asks; the daemon's own token carries no license scope.
    machines = numbers_of(read_status(ctx, {"Authorization": "Bearer " + ctx.token("caller")}))
    want(machines.get("covered"), covered, "machines covered")
    want(machines.get("newAtOnce"), new_at_once, "new machines at once")
    return passed("%d covered, %d new at once" % (covered, new_at_once))


@scenario("machines", "license_in_the_callers_name")
def license_in_the_callers_name(ctx: Context) -> Result:
    """The daemon gets a license for its caller, who can give the new machine back; without a caller it gets none."""
    base = ctx.value("ONPREM_ACCOUNT_URL") + "/account/api/v1/proxy"
    daemon = {"Authorization": "Bearer " + ctx.token("executor")}
    status, text = ctx.http_post(base + "/introspect", {"token": ctx.token("caller")}, daemon)
    caller = _object(text)
    want((status, caller.get("callerRoutes")), (200, True), "the server asks for the caller's name")
    new = machine()
    body = {
        "machineId": new,
        "repositoryGuid": str(uuid.uuid4()),
        "kind": "grand",
        "requestedSizeGb": 1,
        "purpose": "new",
    }
    licenses = base + "/account/licenses"
    status, text = ctx.http_post(licenses + "/activate-repo", body, daemon)
    want((status, _object(text).get("code")), (403, "ON_BEHALF_REQUIRED"), "without a caller")
    named = {**daemon, "X-Rediacc-On-Behalf-Of": str(caller.get("tokenId"))}
    status, text = ctx.http_post(licenses + "/activate-repo", body, named)
    want((status, "license" in _object(text)), (200, True), "a license for the caller")
    status, _ = ctx.http_post("%s/machines/%s/remove" % (licenses, new), {}, named)
    want(status, 200, "the caller gives the machine back")
    return passed()


@scenario("machines", "new_machines_at_once")
def new_machines_at_once(ctx: Context) -> Result:
    """A third new machine is refused by name, own data is restored to it all the same, and giving one back frees its place."""
    customer = Customer(ctx)
    first, second, third, fourth = machine(), machine(), machine(), machine()
    own = customer.licensed(first, "the first new machine")["app"]
    customer.licensed(second, "the second new machine")
    customer.refused(third, "NEW_MACHINES_REACHED", "a third new machine")
    want(customer.state_of(third), "none", "the refused machine is not recorded")
    status, body = customer.post("/machines/%s/remove" % second, {})
    want((status, body.get("newMachines")), (200, 1), "giving a new machine back")
    customer.licensed(third, "the refused machine, now that a place is free")
    customer.refused(fourth, "NEW_MACHINES_REACHED", "one more")
    customer.refused(
        fourth, "NEW_MACHINES_REACHED", "a restore of an app that is not theirs", str(uuid.uuid4())
    )
    customer.licensed(fourth, "own data restored to one more machine", own)
    return passed()


@scenario("machines", "over_the_plan")
def over_the_plan(ctx: Context) -> Result:
    """The third machine counts after its free days: new work waits there and nowhere else, however long; renewals and restores go on."""
    customer = Customer(ctx)
    old, other, extra = machine(), machine(), machine()
    own = customer.licensed(old, "the first machine")["app"]
    customer.licensed(other, "the second machine")
    customer.later(COUNTED_AFTER_DAYS)
    held = customer.licensed(extra, "a new machine beside two counted ones")
    want(customer.state_of(extra), "new", "the added machine")
    customer.later(COUNTED_AFTER_DAYS)
    want(customer.state_of(extra), "extra", "the added machine after its free days")
    for days in (0, LONG_AFTER_DAYS):
        if days:
            customer.later(days)
        when = "%d days later" % days if days else "at once"
        customer.refused(extra, "MACHINE_OVER_PLAN", "new work on the extra machine, " + when)
        customer.renewed(extra, held["license"], "the renewal of the extra machine, " + when)
        customer.licensed(extra, "own data restored to the extra machine, " + when, own)
        customer.licensed(old, "new work on a covered machine, " + when)
    want(customer.machines().get("allWaitFrom"), None, "without mail the 30 days never begin")
    return passed()
