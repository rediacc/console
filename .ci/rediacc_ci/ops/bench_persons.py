"""Test persons on the three benches: nine accounts per region, one for each kind of account and role.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_persons [plan] --region eu|us|asia
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_persons apply --write --region eu|us|asia
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_persons check --region eu|us|asia
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_persons rotate --write --region eu|us|asia

`plan` prints per person what is missing. `apply` makes it, one step at a time, and a run after a break goes on where the last one ended. `check` signs each person in and compares its role and team with the table PERSONS. `rotate` gives each person a new password.

BENCH ONLY. The server is the bench host of the region in regions.json. A host that a region serves customers from, or one that is not named like a bench, is refused before any request, and no argument names a server.

THE VALUE. One OpenBao value per region, BENCH_PERSONS_<REGION>, holds a JSON object: person key to `address`, `password`, and where they apply `totp` (the seed of the authenticator) and `password_new` (a rotation that is not finished). OpenBao alone holds it. Both doors read it, the production door alone writes it (`rediacc_ci.ops.bao_door`). It is written before the server is told, so a break never leaves an account whose password nobody has.

WHOSE A PERSON IS. A person belongs to this tool when its address stands in the stored value. An address that the server knows and the value does not is refused by its key, before anything is written. Nothing is deleted.

ONLY EXISTING ROUTES. Persons sign up, prove the mailbox with the mailed code, accept the Terms, invite and accept as anybody does. Root does three things: it allows the owner one more free organization (the one of the sign-up cannot be renamed), it puts "Test persons" on a plan with seats (the free plan has one user), and it approves the application of "Test partner". No step-up here needs a mail.

WHAT TAKES TIME, and is not shortened. The server admits 5 sign-ups an hour from one network address, so nine persons take two runs. It gives an admin role on a code of the authenticator only after 24 hours, and both the owner and the admin need two-factor for it. `apply` ends cleanly with exit 3 and names the time from which a run goes on.

MAIL. The addresses are under a name of the product domain that takes no mail. The bench sends mail only to ALLOWED_EMAIL_DOMAINS of its wrangler file and copies every mail into its own database first, where the codes and invitations are read. `mail_refusal` reads both settings and stops a run when an address would fall inside the list or no copy would be made.

SECRETS. Passwords, seeds and codes travel in request bodies made in this process and on the stdin of the store writer. None is on argv, in the environment, in a file or in a message, and every line printed goes through `mask`.

EXIT. 0 done (`check`: every person is right), 1 a failure or a person that is wrong, 2 a refusal before any request, 3 only waiting is left.
"""

from __future__ import annotations

import argparse
import dataclasses
import json
import os
import re
import secrets
import subprocess
import sys
import time
import tomllib
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Any
from urllib.parse import quote, urlsplit

from rediacc_ci import log, paths
from rediacc_ci.core import bao_env, regions
from rediacc_ci.ops import bench_store, login_bench, root_grants, totp
from rediacc_ci.ops.login_bench import LoginError
from rediacc_ci.well_known import PRODUCT_DOMAIN

if TYPE_CHECKING:
    from collections.abc import Callable, Mapping, Sequence

SELF = "rediacc_ci.ops.bench_persons"
VERBS = ("plan", "apply", "check", "rotate")
WRITERS = ("apply", "rotate")
API = "/account/api/v1"
ORG_API = API + "/portal/org"
ADMIN_API = API + "/admin"
PARTNER_API = API + "/partner"

ORG, TEAM, PARTNER = "Test persons", "Test team", "Test partner"
# 25 seats, the smallest plan that holds the five persons of ORG.
SEAT_PLAN = "PROFESSIONAL"
ONE_SEAT_PLANS = ("COMMUNITY", "FREE")
MAIL_DOMAIN = "test-persons." + PRODUCT_DOMAIN
# The key of a held admin role in GET /portal/org/security/changes (HELD_ADMIN_ROLE_KEY of the account server).
HELD_ADMIN = "membership.adminRole"

# Longer than this, a refusal for too many requests ends the run instead of being waited out.
PATIENCE_S = 120
TRIES = 4
WAITING = 3
_KEPT = {"address", "password", "password_new", "totp"}


@dataclasses.dataclass(frozen=True)
class Person:
    """What the person is. `org` None: an organization of its own and neither of the two."""

    org: str | None
    role: str = "member"
    team: str | None = None
    partner: str | None = None
    two_factor: bool = False


# The owner and the admin come first, so that the 24 hours of the admin role begin with the first run.
PERSONS: dict[str, Person] = {
    "owner": Person(ORG, "owner", two_factor=True),
    "admin": Person(ORG, "admin", two_factor=True),
    "member": Person(ORG),
    "team-admin": Person(ORG, team="team_admin"),
    "team-member": Person(ORG, team="member"),
    "partner-admin": Person(PARTNER, "owner", partner="admin"),
    "partner-sales": Person(PARTNER, partner="sales"),
    "partner-technical": Person(PARTNER, partner="technical"),
    "outsider": Person(None),
}


class LaterError(LoginError):
    """The server asks for a wait that this run does not sit out."""

    def __init__(self, message: str):
        super().__init__(message, rc=WAITING)


def store_name(region: str) -> str:
    return "BENCH_PERSONS_" + region.upper()


def address(key: str, region: str) -> str:
    return "person-%s-%s@%s" % (key, region, MAIL_DOMAIN)


def utc(at: float) -> str:
    return datetime.fromtimestamp(at, UTC).strftime("%Y-%m-%d %H:%M UTC")


def utc_of(stamp: object) -> str:
    try:
        return utc(datetime.fromisoformat(str(stamp)).timestamp())
    except ValueError:
        return "an unknown time"


def new_password() -> str:
    """32 characters, inside the server's 8 to 128."""
    return secrets.token_urlsafe(24)


# ── refusals before any request ──────────────────────────────────────────


def on_product_domain(host: str) -> bool:
    """Whether HOST is a bare host name under the product domain."""
    return bool(re.fullmatch(r"[a-z0-9.-]+", host)) and host.endswith("." + PRODUCT_DOMAIN)


def bench_server(region: str) -> str:
    """The bench origin of `region`. The host is judged here again, so a regions.json with a production host in a bench row is refused too."""
    server = login_bench.target_for(region).server
    host = urlsplit(server).hostname or ""
    serving = {str(row["domain"]) for row in regions.rows()}
    if host in serving or not (host.startswith("bench-") and on_product_domain(host)):
        raise LoginError(
            "test persons live on a bench only: the bench row of %s in regions.json names %s"
            % (region, host),
            rc=2,
        )
    return server


def mail_refusal(region: str) -> str | None:
    """Why the addresses do not fit the mail settings of the bench, None when they do."""
    rel = ("workers", "account", str(login_bench.target_for(region).d1_config))
    settings = tomllib.loads(paths.from_root(*rel).read_text(encoding="utf-8")).get("vars") or {}
    allowed = [d.strip().lower() for d in str(settings.get("ALLOWED_EMAIL_DOMAINS", "")).split(",")]
    allowed = [d for d in allowed if d]
    if not allowed:
        return "%s limits the mail to no domains, so mail to the test persons would leave" % rel[-1]
    if any(("." + MAIL_DOMAIN).endswith("." + d) for d in allowed):
        return "%s sends mail to %s, so mail to the test persons would leave" % (
            rel[-1],
            MAIL_DOMAIN,
        )
    if settings.get("EMAIL_CAPTURE_D1") != "true":
        return "%s keeps no copy of a mail, so no code could be read" % rel[-1]
    return None


# ── the stored value ─────────────────────────────────────────────────────


def store_read(name: str) -> str | None:
    doc = bao_env.load_map()
    path = doc["secrets"].get(name)
    if not path:
        raise LoginError("%s has no place in %s" % (name, bao_env.MAP_REL), rc=2)
    return bao_env.read_value(doc, bao_env.token_for("release", "test"), path, kind="release")


def store_write(name: str, value: str) -> int:
    """`bao_env store-from-env --stdin`, which reads the value back and prints the name with match or MISMATCH."""
    return subprocess.run(
        [sys.executable, "-m", "rediacc_ci.core.bao_env", "store-from-env", "--stdin", name],
        input=value,
        text=True,
        env=login_bench._with_ci_path(login_bench.base_env(os.environ)),
        check=False,
    ).returncode


def parse_value(name: str, raw: str | None) -> dict[str, dict[str, str]]:
    """The persons in the stored value. A value in another shape is refused without a word of it."""
    if raw is None:
        return {}
    try:
        doc = json.loads(raw)
    except ValueError:
        doc = None
    good = isinstance(doc, dict) and all(
        key in PERSONS
        and isinstance(row, dict)
        and set(row) <= _KEPT
        and row.get("address")
        and row.get("password")
        and all(isinstance(v, str) for v in row.values())
        for key, row in doc.items()
    )
    if not good:
        raise LoginError("%s does not hold test persons in the known shape" % name)
    return doc


# ── requests ─────────────────────────────────────────────────────────────


class Api(login_bench.AccountApi):
    """The client of `login_bench` with a PUT, one refresh of a session that ran out, and patience for the limit of 5 sign-in requests a minute."""

    def __init__(self, server: str, sleep: Callable[[float], None], now: Callable[[], float]):
        super().__init__(server)
        self._sleep, self._now = sleep, now

    def put(self, route: str, body: dict) -> tuple[int, dict]:
        return self._call("PUT", route, json.dumps(body))

    def _call(self, method: str, route: str, payload: str | None) -> tuple[int, dict]:
        refreshed = False
        for _ in range(TRIES):
            status, answer = super()._call(method, route, payload)
            if status == 401 and route.startswith("/") and self.cookies and not refreshed:
                refreshed = True
                if super()._call("POST", "refresh", "{}")[0] == 200:
                    continue
                return status, answer
            if status != 429:
                return status, answer
            wait = self.retry_after or 60
            if wait > PATIENCE_S:
                raise LaterError(
                    "%s has reached the limit of the server. A run goes on from %s"
                    % (
                        "the number of sign-ups an hour" if route == "register" else route,
                        utc(self._now() + wait + 60),
                    )
                )
            if "code" in json.loads(payload or "{}"):
                # A code of the authenticator is stale after the wait, so its caller makes the next one.
                self._sleep(wait + 1)
                return status, answer
            self._sleep(wait + 1)
        return status, answer


def expect(what: str, status: int, answer: Mapping[str, Any], *good: int) -> None:
    """LoginError unless the status is one of `good` (200 by default). The server's code is named, never its text."""
    if status not in (good or (200,)):
        code = answer.get("code")
        raise LoginError(
            "%s answered HTTP %d%s"
            % (what, status, " (%s)" % code if isinstance(code, str) and code else "")
        )


def rows(answer: Mapping[str, Any], name: str) -> list[dict]:
    listed = answer.get(name)
    return [r for r in listed if isinstance(r, dict)] if isinstance(listed, list) else []


def by_address(listed: Sequence[dict], wanted: str) -> dict | None:
    return next((r for r in listed if str(r.get("email") or "").lower() == wanted), None)


# ── one run ──────────────────────────────────────────────────────────────


class Run:
    def __init__(
        self,
        region: str,
        held: login_bench.LoginLock,
        now: Callable[[], float] = time.time,
        sleep: Callable[[float], None] = time.sleep,
    ):
        self.region, self.held, self.now, self.sleep = region, held, now, sleep
        self.server = bench_server(region)
        self.name = store_name(region)
        self.persons = parse_value(self.name, store_read(self.name))
        self.sessions: dict[str, Api] = {}
        self.root_password = ""
        self._root: Api | None = None

    # -- output and store --

    def hidden(self) -> list[str]:
        own = [v for p in self.persons.values() for k, v in p.items() if k != "address"]
        return [v for v in (*own, self.root_password) if v]

    def say(self, line: str) -> None:
        print(root_grants.mask(line, self.hidden()), flush=True)

    def save(self) -> None:
        rc = store_write(self.name, json.dumps(self.persons, sort_keys=True))
        if rc != 0:
            raise LoginError("writing %s failed (exit %d)" % (self.name, rc))

    def api(self) -> Api:
        return Api(self.server, self.sleep, self.now)

    def since(self) -> str:
        at = datetime.fromtimestamp(self.now(), UTC) - login_bench.CLOCK_SKEW
        return at.strftime("%Y-%m-%dT%H:%M:%S")

    def mailed(self, key: str, since: str, want: str) -> str:
        return login_bench._mail_token(
            self.persons[key]["address"],
            since,
            login_bench.base_env(os.environ),
            login_bench._subprocess_capture,
            self.region,
            want,
        )

    # -- root --

    def root(self) -> Api:
        if self._root is None:
            values = login_bench.read_values(os.environ, self.region)
            self.root_password = values[login_bench.PW_ENV]
            account = self.api()
            bench_store.sign_in(account, values, self.now, self.sleep)
            self._root = account
        return self._root

    def root_elevated(self) -> Api:
        account = self.root()
        self.elevate(account, self.root_password)
        return account

    def elevate(self, account: Api, password: str) -> None:
        """The step-up by password, which sends no mail."""
        status, answer = account.post("reauth/password", {"password": password})
        expect("POST /auth/reauth/password", status, answer)

    def known(self) -> set[str]:
        """The addresses of the test persons that have an account on the server."""
        status, answer = self.root().get(ADMIN_API + "/customers")
        expect("GET /admin/customers", status, answer)
        ours = {address(k, self.region) for k in PERSONS}
        ours |= {p["address"] for p in self.persons.values()}
        return ours & {str(r.get("email") or "").lower() for r in rows(answer, "customers")}

    def foreign(self, known: set[str]) -> list[str]:
        return [k for k in PERSONS if k not in self.persons and address(k, self.region) in known]

    # -- signing in --

    def second_factor(self, account: Api, key: str, answer: Mapping[str, Any]) -> None:
        if not answer.get("requiresTwoFactor"):
            return
        seed = self.persons[key].get("totp")
        if not seed:
            raise LoginError("the account asks for two-factor and the stored value has no seed")
        body = {"challengeToken": answer.get("challengeToken")}
        self.with_code(account, key, "2fa/verify", body)

    def with_code(
        self, account: Api, key: str, route: str, body: Mapping[str, Any], *good: int
    ) -> tuple[int, dict]:
        """POST with a fresh code of the person's authenticator, never one that this host sent before. A limit or a refused code (400, spent elsewhere) gets the next one, once."""
        seed = self.persons[key]["totp"]
        for _ in range(2):
            code, window = login_bench.unspent_code(seed, self.held, self.now, self.sleep)
            # Recorded first: a run that breaks off here must not leave a spent code unnamed.
            self.held.record(seed, window)
            status, answer = account.post(route, {**body, "code": code})
            if status not in (400, 429):
                break
        expect("POST %s" % route, status, answer, *good)
        return status, answer

    def sign_in(self, key: str, *, repair: bool = False) -> Api:
        """A session of the person. Both passwords of an unfinished rotation are tried. `repair` ends a sign-up that broke off; without it that is a LoginError."""
        if key in self.sessions:
            return self.sessions[key]
        person = self.persons[key]
        for field in ("password", "password_new"):
            if field not in person:
                continue
            account, since = self.api(), self.since()
            status, answer = account.post(
                "login", {"email": person["address"], "password": person[field]}
            )
            if status == 401:
                continue
            if status == 403 and answer.get("emailProofRequired"):
                if not repair:
                    raise LoginError("the sign-up is not finished: the mailbox is not proven")
                status, answer = self.prove(account, key, since)
            expect("POST /auth/login", status, answer)
            self.second_factor(account, key, answer)
            self.sessions[key] = account
            return account
        if not repair:
            raise LoginError("the stored password was refused, or the sign-up is not finished")
        self.reset(key)
        return self.sign_in(key)

    def prove(self, account: Api, key: str, since: str) -> tuple[int, dict]:
        code = self.mailed(key, since, "proof")
        body = {"email": self.persons[key]["address"], "code": code}
        status, answer = account.post("magic-link/code", body)
        if status == 429:
            status, answer = account.post("magic-link/code", body)
        expect("POST /auth/magic-link/code", status, answer)
        return status, answer

    def reset(self, key: str) -> None:
        """The stored password on an account that broke off between the sign-up and the proof of its mailbox."""
        account, since = self.api(), self.since()
        person = self.persons[key]
        status, answer = account.post("forgot", {"email": person["address"]})
        expect("POST /auth/forgot", status, answer)
        token = self.mailed(key, since, "reset")
        status, answer = account.post("reset", {"token": token, "password": person["password"]})
        expect("POST /auth/reset", status, answer)

    def register(self, key: str) -> None:
        account, since = self.api(), self.since()
        person = self.persons[key]
        body = {"email": person["address"], "password": person["password"], "workUse": True}
        status, answer = account.post("register", body)
        expect("POST /auth/register", status, answer, 201)
        _status, answer = self.prove(account, key, since)
        self.second_factor(account, key, answer)
        self.sessions[key] = account

    # -- the steps of apply --

    def account(self, key: str, known: set[str]) -> Api:
        if self.persons[key]["address"] in known:
            account = self.sign_in(key, repair=True)
        else:
            self.register(key)
            self.say("%s: signed up" % key)
            account = self.sessions[key]
        login_bench.accept_terms(account)
        if PERSONS[key].two_factor:
            self.two_factor(key, account)
        return account

    def two_factor(self, key: str, account: Api) -> None:
        status, answer = account.get("2fa/status")
        expect("GET /auth/2fa/status", status, answer)
        if answer.get("enabled") is True:
            return
        self.elevate(account, self.working_password(key))
        status, answer = account.post("2fa/setup")
        expect("POST /auth/2fa/setup", status, answer)
        seed = answer.get("secret")
        try:
            totp.decode_seed(str(seed or ""))
        except totp.TotpError:
            raise LoginError("POST /auth/2fa/setup answered no usable seed") from None
        # Stored first: two-factor is still off, so after a break the next run sets it up again.
        self.persons[key]["totp"] = str(seed)
        self.save()
        self.with_code(account, key, "2fa/enable", {})
        self.say("%s: two-factor is on" % key)

    def working_password(self, key: str) -> str:
        """The password that the account has. An unfinished rotation is ended first, so there is one only."""
        self.settle(key)
        return self.persons[key]["password"]

    def org_of(self, account: Api, name: str) -> dict | None:
        return next((o for o in bench_store.list_orgs(account) if o.get("name") == name), None)

    def bound(self, key: str, name: str) -> Api:
        """The person's session, working in the organization `name`."""
        account = self.sign_in(key)
        org = self.org_of(account, name)
        if org is None:
            raise LoginError("%s is not in the organization %r" % (key, name))
        bench_store.bind_org(account, str(org["id"]))
        return account

    def organization(self, account: Api) -> None:
        """ "Test persons" of the owner, on a plan with seats."""
        if self.org_of(account, ORG) is None:
            status, me = account.get(API + "/portal/me")
            expect("GET /portal/me", status, me)
            user = str((me.get("user") or {}).get("id"))
            route = "%s/abuse/users/%s/extra-free-orgs" % (ADMIN_API, quote(user))
            # The server sets the count, so a run after a break allows no second one.
            status, answer = self.root_elevated().post(route, {"count": 1})
            expect("POST /admin/abuse/users/:id/extra-free-orgs", status, answer)
            bench_store.create_org(account, ORG)
            self.say("owner: the organization %r is made" % ORG)
        self.bound("owner", ORG)
        status, me = account.get(API + "/portal/me")
        expect("GET /portal/me", status, me)
        plan = me.get("subscription") or {}
        if plan.get("planCode") in ONE_SEAT_PLANS:
            route = "%s/subscriptions/%s" % (ADMIN_API, quote(str(plan.get("id"))))
            status, answer = self.root_elevated().put(route, {"planCode": SEAT_PLAN})
            expect("PUT /admin/subscriptions/:id", status, answer)
            self.say("owner: %r is on the plan %s" % (ORG, SEAT_PLAN))

    def listed(self, account: Api, route: str, name: str, key: str) -> dict | None:
        """The row of the person in a list that is searched by address."""
        wanted = self.persons[key]["address"]
        status, answer = account.get("%s?limit=100&q=%s" % (route, quote(wanted)))
        expect("GET " + route.removeprefix(API), status, answer)
        return by_address(rows(answer, name), wanted)

    def join(self, key: str, host: Api, base: str, invite: str, accept: str, want: str) -> dict:
        """Invite and accept. An invitation that is open already is used, so a break in between costs nothing."""
        row = self.listed(host, base + "/members", "members", key)
        if row is not None:
            return row
        opened = self.listed(host, base + "/invitations", "invitations", key)
        since = str(opened.get("createdAt"))[:19] if opened else self.since()
        if opened is None:
            body = {"email": self.persons[key]["address"]}
            if PERSONS[key].partner:
                body["partnerRole"] = str(PERSONS[key].partner)
            status, answer = host.post(base + invite, body)
            expect("POST " + (base + invite).removeprefix(API), status, answer, 201)
        token = self.mailed(key, since, want)
        status, answer = self.sign_in(key).post(base + accept, {"token": token})
        expect("POST " + (base + accept).removeprefix(API), status, answer)
        self.say("%s: joined %r" % (key, PERSONS[key].org))
        row = self.listed(host, base + "/members", "members", key)
        if row is None:
            raise LoginError("%s accepted the invitation and is still no member" % key)
        return row

    def held_role(self, owner: Api, user_id: str) -> str | None:
        """Until when the admin role of the person waits, None when nothing waits."""
        status, answer = owner.get(ORG_API + "/security/changes")
        expect("GET /portal/org/security/changes", status, answer)
        for row in rows(answer, "changes"):
            for change in rows(row, "changes"):
                to = change.get("to") if change.get("key") == HELD_ADMIN else None
                if isinstance(to, dict) and to.get("userId") == user_id:
                    return utc_of(row.get("applyAfter"))
        return None

    def admin_role(self, row: Mapping[str, Any]) -> str | None:
        """Ask for the admin role once; the time it waits for, None when the person has it."""
        if row.get("role") == "admin":
            return None
        owner, user_id = self.bound("owner", ORG), str(row.get("userId"))
        waits = self.held_role(owner, user_id)
        if waits is None:
            route = "%s/members/%s/admin" % (ORG_API, quote(user_id))
            status, answer = self.with_code(owner, "owner", route, {}, 200, 202)
            waits = utc_of(answer.get("applyAfter")) if status == 202 else None
        return waits

    def team(self, key: str, row: Mapping[str, Any]) -> None:
        owner, wanted = self.bound("owner", ORG), PERSONS[key].team
        status, answer = owner.get(ORG_API + "/teams")
        expect("GET /portal/org/teams", status, answer)
        team = next((t for t in rows(answer, "teams") if t.get("name") == TEAM), None)
        if team is None:
            status, team = owner.post(ORG_API + "/teams", {"name": TEAM})
            expect("POST /portal/org/teams", status, team, 201)
            self.say("owner: %r is made" % TEAM)
        route = "%s/teams/%s/members" % (ORG_API, quote(str(team.get("id"))))
        have = self.listed(owner, route, "members", key)
        if have is None:
            status, have = owner.post(route, {"userId": row.get("userId"), "role": wanted})
            expect("POST /portal/org/teams/:teamId/members", status, have)
            self.say("%s: is in %r" % (key, TEAM))
        if have.get("role") != wanted:
            raise LoginError("%s has another role in %r, and no route changes it" % (key, TEAM))

    def partner(self, key: str, account: Api) -> None:
        """ "Test partner": the application of the partner-admin, and root's yes to it."""
        if self.org_of(account, PARTNER) is not None:
            return
        wanted = self.persons[key]["address"]

        def waiting() -> dict | None:
            route = "%s/partner/applications?status=new&limit=100&q=%s" % (ADMIN_API, quote(wanted))
            status, answer = self.root().get(route)
            expect("GET /admin/partner/applications", status, answer)
            return by_address(rows(answer, "applications"), wanted)

        asked = waiting()
        if asked is None:
            body = {"company": PARTNER, "contactName": PARTNER, "email": wanted, "lang": "en"}
            status, answer = account.post(PARTNER_API + "/apply", body)
            expect("POST /partner/apply", status, answer)
            asked = waiting()
        if asked is None:
            raise LoginError("the application of %r is not in the list of root" % PARTNER)
        route = "%s/partner/applications/%s/approve" % (ADMIN_API, quote(str(asked.get("id"))))
        status, answer = self.root_elevated().post(route, {})
        expect("POST /admin/partner/applications/:id/approve", status, answer)
        self.say("%s: %r is an approved partner" % (key, PARTNER))

    def place(self, key: str, account: Api) -> str | None:
        """Role and team of one person; the time its role waits for, or None."""
        want = PERSONS[key]
        if want.org == ORG:
            if want.role == "owner":
                self.organization(account)
                return None
            row = self.join(
                key,
                self.bound("owner", ORG),
                ORG_API,
                "/invitations",
                "/accept-invitation",
                "org-invite",
            )
            if want.role == "admin":
                return self.admin_role(row)
            if want.team:
                self.team(key, row)
        elif want.partner == "admin":
            self.partner(key, account)
        elif want.partner:
            self.join(
                key,
                self.bound("partner-admin", PARTNER),
                PARTNER_API,
                "/members/invite",
                "/invitations/accept",
                "partner-invite",
            )
        return None

    # -- comparing --

    def wrong(self, key: str) -> list[str]:
        """What differs from the table, read through the person's own session."""
        want, account = PERSONS[key], self.sign_in(key)
        orgs = {str(o.get("name")): o for o in bench_store.list_orgs(account)}
        out = [
            "is in the organization %r and does not belong there" % name
            for name in (ORG, PARTNER)
            if name in orgs and name != want.org
        ]
        if want.org is None:
            if not any(o.get("role") == "owner" for o in orgs.values()):
                out.append("has no organization of its own")
            return out
        org = orgs.get(want.org)
        if org is None:
            return [*out, "is not in the organization %r" % want.org]
        if org.get("role") != want.role:
            out.append("is %s in %r, not %s" % (org.get("role"), want.org, want.role))
        if org.get("partnerRole") != want.partner:
            out.append("has the partner role %s, not %s" % (org.get("partnerRole"), want.partner))
        # The owner and an admin see every team, so only the others are asked for theirs.
        if want.org == ORG and org.get("role") == "member":
            out += self.wrong_team(key, account, str(org["id"]))
        return out

    def wrong_team(self, key: str, account: Api, org_id: str) -> list[str]:
        want = PERSONS[key].team
        bench_store.bind_org(account, org_id)
        status, answer = account.get(ORG_API + "/teams")
        expect("GET /portal/org/teams", status, answer)
        team = next((t for t in rows(answer, "teams") if t.get("name") == TEAM), None)
        if team is None:
            return ["is not in %r" % TEAM] if want else []
        if want is None:
            return ["is in %r and does not belong there" % TEAM]
        route = "%s/teams/%s/members" % (ORG_API, quote(str(team.get("id"))))
        role = (self.listed(account, route, "members", key) or {}).get("role")
        return [] if role == want else ["is %s in %r, not %s" % (role, TEAM, want)]

    def waits(self, key: str) -> str | None:
        """Until when the role of the person waits, asked of the owner."""
        if PERSONS[key].role != "admin" or "owner" not in self.persons:
            return None
        try:
            owner = self.bound("owner", ORG)
            row = self.listed(owner, ORG_API + "/members", "members", key)
            if row and row.get("role") == "member":
                return self.held_role(owner, str(row.get("userId")))
        except LaterError:
            # The server is busy with a wait of its own: the run ends with its time, not with a verdict on the person.
            raise
        except LoginError:
            pass
        return None

    def verdict(self, key: str) -> tuple[str, str]:
        """("yes" | "waits" | "no", the reason)."""
        if key not in self.persons:
            return "no", "is not made yet"
        try:
            wrong = self.wrong(key)
        except LaterError:
            raise
        except LoginError as exc:
            return "no", str(exc)
        if not wrong:
            return "yes", ""
        until = self.waits(key) if len(wrong) == 1 else None
        if until:
            return (
                "waits",
                "the admin role waits until %s, then the server's next hourly run" % until,
            )
        return "no", "; ".join(wrong)

    # -- rotation --

    def settle(self, key: str) -> None:
        """End the rotation of one person: the password that signs in is the one that stays."""
        person = self.persons[key]
        fresh = person.get("password_new")
        if not fresh:
            return
        account = self.api()
        status, answer = account.post("login", {"email": person["address"], "password": fresh})
        if status == 401:
            return
        expect("POST /auth/login", status, answer)
        person["password"] = person.pop("password_new")
        self.save()


# ── verbs ────────────────────────────────────────────────────────────────


def plan(run: Run) -> int:
    known = run.known()
    foreign = run.foreign(known)
    for key, want in PERSONS.items():
        if key in foreign:
            line = "refused: the address exists on the server and not in %s" % run.name
        elif key not in run.persons or run.persons[key]["address"] not in known:
            parts = ["account", *(["two-factor"] if want.two_factor else [])]
            if want.org:
                parts.append("%s in %r" % (want.partner or want.role, want.org))
            if want.team:
                parts.append("%s in %r" % (want.team, TEAM))
            line = "missing: " + ", ".join(parts)
        else:
            state, why = run.verdict(key)
            line = {"yes": "nothing is missing", "waits": why, "no": "missing: " + why}[state]
        run.say("%s: %s" % (key, line))
    return 1 if foreign else 0


def apply(run: Run) -> int:
    refusal = mail_refusal(run.region)
    if refusal:
        raise LoginError(refusal, rc=2)
    known = run.known()
    foreign = run.foreign(known)
    if foreign:
        raise LoginError(
            "%s: the address exists on the server and not in %s. It is not taken over, and nothing was changed"
            % (", ".join(foreign), run.name)
        )
    missing = [k for k in PERSONS if k not in run.persons]
    if missing:
        for key in missing:
            run.persons[key] = {"address": address(key, run.region), "password": new_password()}
        run.save()
    waiting = 0
    for key in PERSONS:
        until = run.place(key, run.account(key, known))
        if until:
            waiting += 1
            run.say("%s: waits until %s, then the server's next hourly run" % (key, until))
        else:
            run.say("%s: done" % key)
    return WAITING if waiting else 0


def check(run: Run) -> int:
    seen = set()
    for key in PERSONS:
        state, why = run.verdict(key)
        seen.add(state)
        run.say("%s %s%s" % (key, state, ": " + why if why else ""))
    return 1 if "no" in seen else WAITING if "waits" in seen else 0


def rotate(run: Run) -> int:
    if not run.persons:
        raise LoginError("%s holds no persons; make them with apply --write" % run.name)
    fresh = [k for k in run.persons if "password_new" not in run.persons[k]]
    for key in fresh:
        run.persons[key]["password_new"] = new_password()
    if fresh:
        run.save()
    failed = []
    for key in [k for k in PERSONS if k in run.persons]:
        person = run.persons[key]
        try:
            account = run.api()
            body = {"email": person["address"], "password": person["password"]}
            status, answer = account.post("login", body)
            # 401: an earlier run got as far as the server, and `settle` signs in with the new one.
            if status != 401:
                expect("POST /auth/login", status, answer)
                run.second_factor(account, key, answer)
                run.elevate(account, person["password"])
                body = {
                    "currentPassword": person["password"],
                    "newPassword": person["password_new"],
                }
                status, answer = account.put(API + "/portal/settings", body)
                expect("PUT /portal/settings", status, answer)
            run.settle(key)
            if "password_new" in person:
                raise LoginError("neither stored password signs in")
        except LaterError:
            raise
        except LoginError as exc:
            failed.append(key)
            run.say("%s: no new password: %s" % (key, exc))
        else:
            run.say("%s: new password" % key)
    return 1 if failed else 0


class _Quiet(argparse.ArgumentParser):
    """argparse quotes what it does not know, and that could be a password."""

    def error(self, _message: str) -> Any:
        raise LoginError(
            "usage: bench_persons [%s] --region %s [--write]"
            % ("|".join(VERBS), "|".join(login_bench.REGIONS)),
            rc=2,
        )


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = _Quiet(prog="bench_persons", allow_abbrev=False, description="Bench test persons.")
    parser.add_argument("verb", nargs="?", default="plan", choices=VERBS)
    parser.add_argument("--region", required=True, choices=list(login_bench.REGIONS))
    parser.add_argument("--write", action="store_true", help="needed by apply and rotate")
    args = parser.parse_args(argv)
    if args.write != (args.verb in WRITERS):
        raise LoginError(
            "%s changes the bench and needs --write" % args.verb
            if not args.write
            else "%s changes nothing and takes no --write" % args.verb,
            rc=2,
        )
    return args


def main(
    argv: Sequence[str] | None = None,
    runner: login_bench.Runner = login_bench._subprocess_runner,
    now: Callable[[], float] = time.time,
    sleep: Callable[[float], None] = time.sleep,
) -> int:
    given = list(sys.argv[1:] if argv is None else argv)
    run: Run | None = None
    try:
        args = parse_args(given)
        bench_server(args.region)
        if args.verb in ("plan", "apply"):
            # Root's login comes from the login profile of the bench; the other two verbs need no root.
            rebound = login_bench._reexec_under_profile(given, runner, args.region, SELF)
            if rebound is not None:
                return rebound
        with login_bench.root_login_lock() as held:
            run = Run(args.region, held, now, sleep)
            verbs = {"plan": plan, "apply": apply, "check": check, "rotate": rotate}
            return verbs[args.verb](run)
    except (LoginError, bao_env.RefusalError) as exc:
        log.error(root_grants.mask(str(exc), run.hidden() if run else []))
        return exc.rc if isinstance(exc, LoginError) else 2


if __name__ == "__main__":
    sys.exit(main())
