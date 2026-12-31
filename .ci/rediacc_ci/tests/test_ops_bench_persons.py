"""rediacc_ci.ops.bench_persons against an account server in memory: every verb, every refusal, and a break after each write followed by a second run.

The fake stands where the HTTP request leaves (`login_bench.AccountApi._call`), so the real client, its patience and its refresh run in the tests. It keeps the rules of the account server that the tool must live with: one seat on the free plan, one free organization per person, two-factor on both sides of an admin role and 24 hours before it counts, 5 sign-ups an hour, a mailbox that must be proven. No store, no bench and no mail is reached.
"""

from __future__ import annotations

import base64
import json
import re
from datetime import UTC, datetime
from email.message import Message
from typing import Any
from urllib.parse import parse_qs, urlsplit

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bao_env
from rediacc_ci.ops import bench_persons as bp
from rediacc_ci.ops import login_bench, totp
from rediacc_ci.well_known import (
    ACCOUNT_DEFAULT_ORIGIN,
    APEX_DOMAIN,
    BENCH_ORIGIN,
    PRODUCT_DOMAIN,
)

BENCH_HOST = str(urlsplit(BENCH_ORIGIN).hostname)
SERVING_HOST = str(urlsplit(ACCOUNT_DEFAULT_ORIGIN).hostname)
ROOT = "operator@rediacc.example"
ROOT_WORD = "root-Word-31337"
SEED = base64.b32encode(b"root-seed-0123456789").decode().rstrip("=")
START = 1_800_000_010.0
HOUR = 3600.0


class BrokenOffError(Exception):
    """The process dies here."""


def stamp(at: float) -> str:
    return datetime.fromtimestamp(at, UTC).isoformat()


class World:
    """The server, the store and the mail reader. A route is the method `<verb>_<path with _>`, ids left out."""

    def __init__(self) -> None:
        self.at = START
        self.users: dict[str, dict[str, Any]] = {}
        self.orgs: dict[str, dict[str, Any]] = {}
        self.mails: dict[tuple[str, str], str] = {}
        self.held: list[dict[str, Any]] = []
        self.applications: list[dict[str, Any]] = []
        self.invites: list[dict[str, Any]] = []
        self.signups: list[float] = []
        self.signups_an_hour = 100
        self.store: dict[str, str] = {}
        self.saves = 0
        self.log: list[tuple[str, str, str]] = []
        self.hosts: set[str] = set()
        self.spent: set[tuple[str, str]] = set()
        self.break_after: int | None = None
        self.writes = 0
        self.serial = 0
        self.busy: list[str] = []
        self.expired: set[str] = set()
        self.add_user(ROOT, ROOT_WORD, proven=True, seed=SEED)

    # -- the edges --

    def now(self) -> float:
        return self.at

    def sleep(self, seconds: float) -> None:
        self.at += seconds

    def read(self, name: str) -> str | None:
        return self.store.get(name)

    def write(self, name: str, value: str) -> int:
        self.store[name] = value
        self.saves += 1
        self.wrote()
        return 0

    def wrote(self) -> None:
        self.writes += 1
        if self.break_after is not None and self.writes >= self.break_after:
            self.break_after = None
            raise BrokenOffError

    def capture(self, argv, env):
        """The child that reads a mail."""
        assert login_bench.PW_ENV not in env
        found = self.mails.get((env[login_bench.EMAIL_ENV], argv[-1]))
        return (0, found + "\n") if found else (1, "")

    # -- the state --

    def new_id(self) -> str:
        self.serial += 1
        return "00000000-0000-4000-8000-%012d" % self.serial

    def add_user(self, email, password=None, proven=False, seed=None) -> None:
        user = {"id": self.new_id(), "email": email, "password": password, "proven": proven}
        user.update(seed=seed, extra=0, terms=False)
        self.users[email] = user
        self.add_org(user, email)

    def add_org(self, user, name, partner=False) -> dict[str, Any]:
        org = {"id": self.new_id(), "sub": self.new_id(), "name": name, "plan": "COMMUNITY"}
        org["members"] = {user["id"]: "owner"}
        org["partners"] = {user["id"]: "admin"} if partner else {}
        org["teams"] = {}
        self.orgs[org["id"]] = org
        return org

    def by_id(self, user_id):
        return next(u for u in self.users.values() if u["id"] == user_id)

    def org(self, name):
        found = [o for o in self.orgs.values() if o["name"] == name]
        assert len(found) == 1, (name, len(found))
        return found[0]

    def due(self) -> None:
        for change in [c for c in self.held if c["due"] <= self.at]:
            self.held.remove(change)
            self.orgs[change["org"]]["members"][change["user"]] = "admin"

    def mail(self, email, want) -> str:
        self.serial += 1
        value = "%06d" % self.serial if want == "proof" else "token-%d" % self.serial
        self.mails[(email, want)] = value
        return value

    # -- the server --

    def call(self, api, method, route, payload):
        self.hosts.add(api.host)
        self.due()
        url = urlsplit(route)
        path = url.path.removeprefix(bp.API)
        who = api.cookies.get("access_token") or ""
        self.log.append((method, path, who))
        api.retry_after = None
        if path in self.busy:
            self.busy.remove(path)
            api.retry_after = 42
            return 429, {}
        if who in self.expired and path != "refresh":
            self.expired.discard(who)
            return 401, {}
        ids = re.findall(r"/([0-9a-f]{8}-[0-9a-f-]{27})(?=/|$)", path)
        name = re.sub(r"/[0-9a-f]{8}-[0-9a-f-]{27}(?=/|$)", "", path).strip("/")
        handler = getattr(self, method.lower() + "_" + re.sub(r"[/-]", "_", name))
        request = {"api": api, "ids": ids, "user": self.users.get(who)}
        request["q"] = (parse_qs(url.query).get("q") or [""])[0]
        request["org"] = self.orgs.get(getattr(api, "fake_org", ""))
        signed_out = ("login", "register", "forgot", "reset", "refresh", "2fa/verify")
        if request["user"] is None and path not in (*signed_out, "magic-link/code"):
            return 401, {}
        if path.startswith("/admin/") and who != ROOT:
            return 403, {}
        status, answer = handler(json.loads(payload) if payload else {}, **request)
        if method != "GET" and status < 300:
            self.wrote()
        return status, answer

    def session(self, api, user):
        api.cookies["access_token"] = user["email"]
        api.fake_org = next(o["id"] for o in self.orgs.values() if user["id"] in o["members"])
        return 200, {"user": {}}

    def code_ok(self, user, code) -> bool:
        good = code == totp.code(user["seed"], at=self.at)
        good = good and (user["email"], code) not in self.spent
        self.spent.add((user["email"], code))
        return good

    def post_refresh(self, _body, **_kw):
        return 200, {}

    def post_register(self, body, api, **_kw):
        self.signups = [t for t in self.signups if t > self.at - HOUR]
        if len(self.signups) >= self.signups_an_hour:
            api.retry_after = int(self.signups[0] + HOUR - self.at)
            return 429, {}
        self.signups.append(self.at)
        if body["email"] in self.users:
            return 409, {"code": "EMAIL_EXISTS"}
        self.add_user(body["email"])
        api.pending = (self.mail(body["email"], "proof"), body["password"])
        return 201, {}

    def post_login(self, body, api, **_kw):
        found = self.users.get(body["email"])
        if not found or found["password"] is None or found["password"] != body["password"]:
            return 401, {}
        if not found["proven"]:
            api.pending = (self.mail(body["email"], "proof"), body["password"])
            return 403, {"emailProofRequired": True}
        if found["seed"]:
            return 200, {"requiresTwoFactor": True, "challengeToken": body["email"]}
        return self.session(api, found)

    def post_2fa_verify(self, body, api, **_kw):
        found = self.users[body["challengeToken"]]
        return self.session(api, found) if self.code_ok(found, body["code"]) else (400, {})

    def post_magic_link_code(self, body, api, **_kw):
        code, password = getattr(api, "pending", ("", ""))
        if code != body["code"]:
            return 400, {}
        self.users[body["email"]].update(password=password, proven=True)
        return self.session(api, self.users[body["email"]])

    def post_forgot(self, body, **_kw):
        self.mail(body["email"], "reset")
        return 200, {}

    def post_reset(self, body, **_kw):
        email = next(e for (e, w), t in self.mails.items() if (w, t) == ("reset", body["token"]))
        self.users[email].update(password=body["password"], proven=True)
        return 200, {"reset": True}

    def post_reauth_password(self, body, api, user, **_kw):
        api.elevated = body["password"] == user["password"]
        return (200, {}) if api.elevated else (400, {})

    def get_2fa_status(self, _body, user, **_kw):
        return 200, {"enabled": bool(user["seed"])}

    def post_2fa_setup(self, _body, api, user, **_kw):
        if not getattr(api, "elevated", False):
            return 403, {}
        self.serial += 1
        raw = b"seed-of-a-person-%04d" % self.serial
        user["setup"] = base64.b32encode(raw).decode().rstrip("=")
        return 200, {"secret": user["setup"]}

    def post_2fa_enable(self, body, user, **_kw):
        if body["code"] != totp.code(user["setup"], at=self.at):
            return 400, {}
        self.spent.add((user["email"], body["code"]))
        user["seed"] = user["setup"]
        return 200, {}

    def get_portal_terms(self, _body, user, **_kw):
        current = {"version": "1", "sha256": "0" * 64}
        return 200, {"satisfied": user["terms"], "current": current, "consentVariant": "EU"}

    def post_portal_terms_accept(self, _body, user, **_kw):
        user["terms"] = True
        return 201, {}

    def put_portal_settings(self, body, api, user, **_kw):
        if not getattr(api, "elevated", False) or body["currentPassword"] != user["password"]:
            return 403, {}
        user["password"] = body["newPassword"]
        return 200, {}

    def get_portal_me(self, _body, user, org, **_kw):
        plan = {"id": org["sub"], "planCode": org["plan"]}
        return 200, {"user": {"id": user["id"]}, "subscription": plan}

    # root

    def get_admin_customers(self, _body, **_kw):
        return 200, {"customers": [{"email": e, "customerId": "x"} for e in self.users]}

    def get_admin_partner_applications(self, _body, q, **_kw):
        found = [a for a in self.applications if q in a["email"] and a["status"] == "new"]
        return 200, {"applications": found}

    def post_admin_abuse_users_extra_free_orgs(self, body, api, ids, **_kw):
        if not getattr(api, "elevated", False):
            return 403, {}
        self.by_id(ids[0])["extra"] = body["count"]
        return 200, {}

    def put_admin_subscriptions(self, body, api, ids, **_kw):
        if not getattr(api, "elevated", False):
            return 403, {}
        next(o for o in self.orgs.values() if o["sub"] == ids[0])["plan"] = body["planCode"]
        return 200, {}

    def post_admin_partner_applications_approve(self, _body, api, ids, **_kw):
        asked = next(a for a in self.applications if a["id"] == ids[0])
        if not getattr(api, "elevated", False) or asked["status"] != "new":
            return 409, {}
        asked["status"] = "approved"
        self.add_org(self.users[asked["email"]], asked["company"], partner=True)
        return 200, {}

    # organizations

    def get_portal_org_list(self, _body, user, **_kw):
        listed = []
        for org in self.orgs.values():
            if user["id"] in org["members"]:
                row = {"id": org["id"], "name": org["name"], "role": org["members"][user["id"]]}
                if user["id"] in org["partners"]:
                    row["partnerRole"] = org["partners"][user["id"]]
                listed.append(row)
        return 200, {"organizations": listed}

    def post_portal_org_create(self, body, user, **_kw):
        owned = [o for o in self.orgs.values() if o["members"].get(user["id"]) == "owner"]
        if len([o for o in owned if o["plan"] == "COMMUNITY"]) > user["extra"]:
            return 409, {"code": "FREE_ORG_LIMIT"}
        return 201, {"id": self.add_org(user, body["name"])["id"]}

    def post_portal_org_switch(self, body, api, **_kw):
        api.fake_org = body["orgId"]
        return 200, {}

    def people(self, ids, q):
        found = [(self.by_id(i), role) for i, role in ids.items()]
        return {
            "members": [
                {"userId": u["id"], "email": u["email"], "role": role}
                for u, role in found
                if q in u["email"]
            ]
        }

    def get_portal_org_members(self, _body, org, q, **_kw):
        return 200, self.people(org["members"], q)

    get_partner_members = get_portal_org_members

    def get_portal_org_invitations(self, _body, q, **_kw):
        return 200, {"invitations": [i for i in self.invites if i["email"] == q]}

    get_partner_invitations = get_portal_org_invitations

    def invite(self, body, org, want):
        seats = 1 if org["plan"] == "COMMUNITY" and not org["partners"] else 25
        if len(org["members"]) >= seats:
            return 403, {"code": "ORG_MEMBER_LIMIT_REACHED"}
        if any(i["email"] == body["email"] for i in self.invites):
            return 409, {}
        token = self.mail(body["email"], want)
        row = {**body, "org": org["id"], "token": token, "createdAt": stamp(self.at)}
        self.invites.append(row)
        return 201, {}

    def post_portal_org_invitations(self, body, org, **_kw):
        return self.invite(body, org, "org-invite")

    def post_partner_members_invite(self, body, org, **_kw):
        return self.invite(body, org, "partner-invite")

    def post_portal_org_accept_invitation(self, body, user, **_kw):
        invite = next(i for i in self.invites if i["token"] == body["token"])
        if invite["email"] != user["email"]:
            return 403, {}
        self.invites.remove(invite)
        org = self.orgs[invite["org"]]
        org["members"][user["id"]] = "member"
        if "partnerRole" in invite:
            org["partners"][user["id"]] = invite["partnerRole"]
        return 200, {}

    post_partner_invitations_accept = post_portal_org_accept_invitation

    def post_partner_apply(self, body, **_kw):
        row = {"id": self.new_id(), "email": body["email"], "status": "new"}
        self.applications.append({**row, "company": body["company"]})
        return 200, {}

    def get_portal_org_security_changes(self, _body, org, **_kw):
        listed = [
            {
                "applyAfter": stamp(c["due"]),
                "changes": [{"key": bp.HELD_ADMIN, "to": {"userId": c["user"]}}],
            }
            for c in self.held
            if c["org"] == org["id"]
        ]
        return 200, {"changes": listed}

    def post_portal_org_members_admin(self, body, user, org, ids, **_kw):
        if org["members"][user["id"]] != "owner" or not self.by_id(ids[0])["seed"]:
            return 409, {"code": "ADMIN_ROLE_NO_TWO_FACTOR"}
        if not self.code_ok(user, body["code"]):
            return 400, {}
        due = self.at + 24 * HOUR
        self.held.append({"org": org["id"], "user": ids[0], "due": due})
        return 202, {"applyAfter": stamp(due)}

    def get_portal_org_teams(self, _body, user, org, **_kw):
        sees_all = org["members"][user["id"]] in ("owner", "admin")
        found = [t for t in org["teams"].values() if sees_all or user["id"] in t["members"]]
        return 200, {"teams": [{"id": t["id"], "name": t["name"]} for t in found]}

    def post_portal_org_teams(self, body, org, **_kw):
        team = {"id": self.new_id(), "name": body["name"], "members": {}}
        org["teams"][team["id"]] = team
        return 201, {"id": team["id"], "name": team["name"]}

    def get_portal_org_teams_members(self, _body, org, ids, q, **_kw):
        return 200, self.people(org["teams"][ids[0]]["members"], q)

    def post_portal_org_teams_members(self, body, org, ids, **_kw):
        members = org["teams"][ids[0]]["members"]
        members.setdefault(body["userId"], body["role"])
        return 200, {"userId": body["userId"], "role": members[body["userId"]]}


@pytest.fixture
def world(monkeypatch, tmp_path):
    made = World()

    def call(self, method, route, payload):
        return made.call(self, method, route, payload)

    monkeypatch.setattr(login_bench, "lock_dir", lambda: str(tmp_path / "locks"))
    monkeypatch.setattr(login_bench.AccountApi, "_call", call)
    monkeypatch.setattr(login_bench, "_subprocess_capture", made.capture)
    monkeypatch.setattr(bp, "store_read", made.read)
    monkeypatch.setattr(bp, "store_write", made.write)
    monkeypatch.setenv("REDIACC_BWS_PROFILES", "bench-login-eu")
    monkeypatch.setenv(login_bench.EMAIL_ENV, ROOT)
    monkeypatch.setenv(login_bench.PW_ENV, ROOT_WORD)
    monkeypatch.setenv(login_bench.TOTP_SEED_ENV, SEED)
    return made


def drive(world, *argv):
    def never(*_a):
        raise AssertionError("a profile was entered")

    return bp.main([*argv, "--region", "eu"], runner=never, now=world.now, sleep=world.sleep)


def value(world) -> dict[str, dict[str, str]]:
    return json.loads(world.store["BENCH_PERSONS_EU"])


def make_all(world, capsys) -> None:
    """All nine persons, the admin role included."""
    assert drive(world, "apply", "--write") == bp.WAITING
    world.at += 25 * HOUR
    assert drive(world, "check") == 0
    capsys.readouterr()


# ── the verbs ────────────────────────────────────────────────────────────


def test_plan_names_what_is_missing_and_changes_nothing(world, capsys):
    assert drive(world) == 0
    out = capsys.readouterr().out
    assert "owner: missing: account, two-factor, owner in 'Test persons'" in out
    assert (
        "team-admin: missing: account, member in 'Test persons', team_admin in 'Test team'" in out
    )
    assert "partner-sales: missing: account, sales in 'Test partner'" in out
    assert "outsider: missing: account\n" in out
    assert world.saves == 0
    assert {path for method, path, _who in world.log if method != "GET"} == {"login", "2fa/verify"}


def test_apply_makes_every_person_and_check_agrees(world, capsys):
    assert drive(world, "apply", "--write") == bp.WAITING
    out = capsys.readouterr().out
    assert "admin: waits until 2027-01-16 " in out
    assert out.count(": done") == 8
    assert drive(world, "check") == bp.WAITING
    out = capsys.readouterr().out
    assert "admin waits: the admin role waits until 2027-01-16 " in out
    assert out.count(" yes\n") == 8
    # Nobody has to ask again: the server gives the role when its time has come.
    world.at += 25 * HOUR
    assert drive(world, "check") == 0
    assert capsys.readouterr().out.count(" yes\n") == 9
    assert drive(world) == 0
    assert capsys.readouterr().out.count("nothing is missing") == 9
    assert world.org(bp.ORG)["plan"] == bp.SEAT_PLAN
    assert len(world.org(bp.ORG)["members"]) == 5
    assert sorted(world.org(bp.PARTNER)["partners"].values()) == ["admin", "sales", "technical"]
    assert world.hosts == {BENCH_HOST}


def test_a_second_apply_changes_nothing(world, capsys):
    make_all(world, capsys)
    before, saves = json.dumps(world.orgs), world.saves
    assert drive(world, "apply", "--write") == 0
    assert (json.dumps(world.orgs), world.saves) == (before, saves)


def test_the_stored_value_comes_before_the_first_sign_up(world):
    world.break_after = 3  # the login of root, its code, the store
    with pytest.raises(BrokenOffError):
        drive(world, "apply", "--write")
    assert world.saves == 1
    assert set(value(world)) == set(bp.PERSONS)
    assert set(world.users) == {ROOT}


def test_a_break_after_any_write_is_carried_on(world, capsys):
    """`apply` is cut after its first write, its second, and so on; each time the next run ends the work with nothing made twice."""
    assert drive(world, "apply", "--write") == bp.WAITING
    total = world.writes
    assert total > 60
    for at in range(1, total + 1):
        # A new server, later on the same clock: the lock file remembers the codes of the last round.
        vars(world).update(vars(World()), at=world.at + HOUR)
        world.break_after = at
        with pytest.raises(BrokenOffError):
            drive(world, "apply", "--write")
        assert drive(world, "apply", "--write") == bp.WAITING, at
        world.at += 25 * HOUR
        assert drive(world, "check") == 0, at
        # `org` refuses a second one of the name.
        assert len(world.org(bp.ORG)["members"]) == 5, at
        assert len(world.org(bp.PARTNER)["members"]) == 3, at
        assert len(world.applications) == 1, at
        assert len(world.users) == 10, at
    capsys.readouterr()


def test_the_hourly_limit_of_sign_ups_ends_the_run_with_the_time_to_go_on(world, capsys):
    world.signups_an_hour = 5
    assert drive(world, "apply", "--write") == bp.WAITING
    got = capsys.readouterr()
    assert "the number of sign-ups an hour has reached the limit of the server" in got.err
    again = re.search(r"A run goes on from (\S+ \d\d:\d\d) UTC", got.err)
    assert again
    # The owner and the admin came first, so the 24 hours run already.
    assert "admin: waits until" in got.out
    world.at = datetime.fromisoformat(again[1] + "+00:00").timestamp()
    assert world.at - START < 2 * HOUR
    assert drive(world, "apply", "--write") == bp.WAITING
    assert len(world.users) == 10


def test_a_short_limit_is_waited_out(world):
    world.busy = ["login", "/admin/customers", "magic-link/code", "2fa/enable"]
    assert drive(world, "apply", "--write") == bp.WAITING
    assert world.busy == []


def test_a_session_that_ran_out_is_refreshed_once(world):
    world.expired = {bp.address("owner", "eu")}
    assert drive(world, "apply", "--write") == bp.WAITING
    assert any(path == "refresh" for _method, path, _who in world.log)


def test_check_tells_wrong_from_waiting(world, capsys):
    make_all(world, capsys)
    org, users = world.org(bp.ORG), world.users
    team = next(iter(org["teams"].values()))["members"]
    ids = {k: users[bp.address(k, "eu")]["id"] for k in bp.PERSONS}
    org["members"][ids["admin"]] = "member"
    org["members"][ids["outsider"]] = "member"
    team[ids["member"]] = "member"
    team[ids["team-admin"]] = "member"
    del team[ids["team-member"]]
    world.org(bp.PARTNER)["partners"][ids["partner-sales"]] = "technical"
    users[bp.address("partner-technical", "eu")]["password"] = "changed-by-hand"
    assert drive(world, "check") == 1
    out = capsys.readouterr().out
    assert "admin no: is member in 'Test persons', not admin" in out
    assert "member no: is in 'Test team' and does not belong there" in out
    assert "team-admin no: is member in 'Test team', not team_admin" in out
    assert "team-member no: is not in 'Test team'" in out
    assert "partner-sales no: has the partner role technical, not sales" in out
    assert "partner-technical no: the stored password was refused" in out
    assert "outsider no: is in the organization 'Test persons' and does not belong there" in out
    assert "owner yes" in out


def test_check_ends_with_the_wait_when_the_server_asks_for_one_beside_a_waiting_role(
    world, capsys, monkeypatch
):
    assert drive(world, "apply", "--write") == bp.WAITING
    capsys.readouterr()

    def later(*_a):
        raise bp.LaterError("the server asks for a wait until 2027-01-15 12:00 UTC")

    monkeypatch.setattr(bp.Run, "held_role", later)
    assert drive(world, "check") == bp.WAITING
    said = capsys.readouterr()
    assert "admin no" not in said.out
    assert "2027-01-15 12:00 UTC" in said.out + said.err


def test_check_and_rotate_need_no_login_of_root(world, capsys, monkeypatch):
    make_all(world, capsys)
    monkeypatch.delenv("REDIACC_BWS_PROFILES")
    monkeypatch.delenv(login_bench.PW_ENV)
    world.log.clear()
    assert drive(world, "check") == 0
    assert drive(world, "rotate", "--write") == 0
    assert not any(who == ROOT for _method, _path, who in world.log)


def test_check_says_who_is_not_made(world, capsys):
    assert drive(world, "check") == 1
    assert capsys.readouterr().out.count("no: is not made yet") == 9


def test_rotate_gives_each_person_a_new_password(world, capsys):
    make_all(world, capsys)
    before = value(world)
    assert drive(world, "rotate", "--write") == 0
    after = value(world)
    for key, person in after.items():
        assert person["password"] != before[key]["password"]
        assert "password_new" not in person
        assert world.users[person["address"]]["password"] == person["password"]
        assert person.get("totp") == before[key].get("totp")
    assert drive(world, "check") == 0


def test_a_break_in_a_rotation_loses_no_login(world, capsys):
    make_all(world, capsys)
    ready = json.dumps([world.users, world.orgs, world.store])
    start = world.writes
    assert drive(world, "rotate", "--write") == 0
    total = world.writes - start
    assert total > 27
    for at in range(1, total + 1):
        world.users, world.orgs, world.store = json.loads(ready)
        world.at += HOUR
        world.writes, world.break_after = 0, at
        with pytest.raises(BrokenOffError):
            drive(world, "rotate", "--write")
        # Whatever the server took, one of the two stored passwords is it.
        for person in value(world).values():
            has = world.users[person["address"]]["password"]
            assert has in (person["password"], person.get("password_new")), at
        assert drive(world, "check") == 0, at
        assert drive(world, "rotate", "--write") == 0, at
        assert not any("password_new" in person for person in value(world).values()), at
        assert drive(world, "check") == 0, at
    capsys.readouterr()


def test_rotate_goes_on_past_a_person_that_fails(world, capsys):
    make_all(world, capsys)
    world.users[bp.address("member", "eu")]["password"] = "changed-by-hand"
    assert drive(world, "rotate", "--write") == 1
    out = capsys.readouterr().out
    assert "member: no new password: neither stored password signs in" in out
    assert out.count(": new password") == 8


# ── the refusals ─────────────────────────────────────────────────────────


def test_an_address_that_the_store_does_not_hold_is_not_taken_over(world, capsys):
    world.add_user(bp.address("team-member", "eu"), "of-somebody-else", proven=True)
    assert drive(world) == 1
    assert "team-member: refused: the address exists on the server" in capsys.readouterr().out
    assert drive(world, "apply", "--write") == 1
    assert "team-member: the address exists on the server" in capsys.readouterr().err
    assert world.saves == 0
    assert len(world.users) == 2


def test_an_account_that_no_list_shows_is_refused_at_the_sign_up(world, monkeypatch, capsys):
    world.add_user(bp.address("owner", "eu"), "of-somebody-else", proven=True)
    monkeypatch.setattr(bp.Run, "known", lambda _self: set())
    for _ in range(2):
        assert drive(world, "apply", "--write") == 1
        assert "POST /auth/register answered HTTP 409 (EMAIL_EXISTS)" in capsys.readouterr().err
    assert world.users[bp.address("owner", "eu")]["password"] == "of-somebody-else"


@pytest.mark.parametrize("verb", [["plan"], ["apply", "--write"], ["check"], ["rotate", "--write"]])
@pytest.mark.parametrize("host", [SERVING_HOST, "bench-eu.example.net", "www." + PRODUCT_DOMAIN])
def test_a_host_that_is_no_bench_is_refused_before_any_request(
    world, monkeypatch, capsys, verb, host
):
    target = login_bench.Target("eu", "https://" + host, "eu-bench", None, None)
    monkeypatch.setattr(login_bench, "target_for", lambda _region: target)
    monkeypatch.setattr(bp, "store_read", lambda _name: pytest.fail("the store was read"))
    assert drive(world, *verb) == 2
    assert "test persons live on a bench only" in capsys.readouterr().err
    assert world.log == []


def test_a_serving_host_is_refused_even_with_the_name_of_a_bench(world, monkeypatch):
    monkeypatch.setattr(bp.regions, "rows", lambda: [{"domain": BENCH_HOST}])
    assert drive(world, "check") == 2
    assert world.log == []


@pytest.mark.parametrize(
    "argv",
    [
        ["check"],
        ["check", "--region", "edge"],
        ["check", "--region", ACCOUNT_DEFAULT_ORIGIN],
        ["check", "--region", "eu", "--server", ACCOUNT_DEFAULT_ORIGIN],
        ["delete", "--region", "eu"],
        ["check", "--region", "eu", "S3cret-on-argv"],
        ["apply", "--region", "eu"],
        ["rotate", "--region", "eu"],
        ["plan", "--region", "eu", "--write"],
        ["check", "--region", "eu", "--write"],
    ],
)
def test_other_arguments_are_refused_and_not_repeated(world, capsys, argv):
    assert bp.main(argv, now=world.now, sleep=world.sleep) == 2
    got = capsys.readouterr()
    assert "S3cret-on-argv" not in got.out + got.err
    assert SERVING_HOST not in got.out + got.err
    assert world.log == []


@pytest.mark.parametrize(
    "raw",
    [
        "S3cret-raw",
        '["S3cret-raw"]',
        '{"owner": "S3cret-raw"}',
        '{"owner": {"address": "a@b", "password": ""}}',
        '{"owner": {"address": "a@b", "password": "S3cret-raw", "other": "x"}}',
        '{"stranger": {"address": "a@b", "password": "S3cret-raw"}}',
        '{"owner": {"address": "a@b", "password": 7}}',
    ],
)
def test_a_value_in_another_shape_is_refused_without_a_word_of_it(world, capsys, raw):
    world.store["BENCH_PERSONS_EU"] = raw
    assert drive(world, "check") == 1
    got = capsys.readouterr()
    assert "does not hold test persons in the known shape" in got.err
    assert "S3cret-raw" not in got.out + got.err
    assert world.log == []


def test_a_value_that_would_be_printed_is_masked(world, monkeypatch, capsys):
    """The server repeats a password in the code of an error; neither a line nor the error of a run shows it."""
    make_all(world, capsys)
    word = value(world)["member"]["password"]
    real = world.post_login

    def leaky(body, **kw):
        if body["password"] == word:
            return 500, {"code": "BAD_" + word, "error": word}
        return real(body, **kw)

    monkeypatch.setattr(world, "post_login", leaky)
    assert drive(world, "check") == 1
    assert drive(world, "apply", "--write") == 1
    got = capsys.readouterr()
    assert "BAD_<withheld>" in got.out
    assert "BAD_<withheld>" in got.err
    assert word not in got.out + got.err


def test_nothing_secret_is_printed_by_any_verb(world, capsys):
    values: set[str] = {ROOT_WORD, SEED}
    apply, rotate = ["apply", "--write"], ["rotate", "--write"]
    for step in (["plan"], apply, ["check"], rotate, ["check"], ["plan"]):
        drive(world, *step)
        for person in value(world).values() if world.store else ():
            values |= {v for k, v in person.items() if k != "address"}
        got = capsys.readouterr()
        assert not [v for v in values if v in got.out + got.err], step
    assert len(values) > 20


def test_a_write_that_fails_ends_the_run_before_the_server_is_told(world, monkeypatch, capsys):
    monkeypatch.setattr(bp, "store_write", lambda _name, _value: 1)
    assert drive(world, "apply", "--write") == 1
    assert "writing BENCH_PERSONS_EU failed" in capsys.readouterr().err
    assert set(world.users) == {ROOT}


def test_a_name_without_a_place_in_the_map_is_refused(monkeypatch):
    monkeypatch.setattr(bao_env, "load_map", lambda: {"secrets": {}})
    with pytest.raises(login_bench.LoginError, match="BENCH_PERSONS_EU has no place"):
        bp.store_read("BENCH_PERSONS_EU")


def test_the_value_is_read_through_the_test_door(monkeypatch):
    asked = []

    def token(kind, door):
        asked.append((kind, door))
        return "token"

    monkeypatch.setattr(bao_env, "token_for", token)
    monkeypatch.setattr(bao_env, "read_value", lambda _doc, _token, path, kind: path + " " + kind)
    assert bp.store_read("BENCH_PERSONS_EU") == "ci/local/BENCH_PERSONS_EU release"
    assert asked == [("release", "test")]


def test_the_value_goes_to_the_store_on_stdin_alone(monkeypatch):
    seen: dict[str, Any] = {}

    def fake(argv, **kw):
        seen.update(kw, argv=argv)
        return bp.subprocess.CompletedProcess(argv, 0)

    monkeypatch.setattr(bp.subprocess, "run", fake)
    monkeypatch.setenv(login_bench.PW_ENV, ROOT_WORD)
    assert bp.store_write("BENCH_PERSONS_EU", "S3cret") == 0
    assert seen["input"] == "S3cret"
    assert "S3cret" not in " ".join(seen["argv"])
    assert "S3cret" not in " ".join(seen["env"].values())
    assert ROOT_WORD not in seen["env"].values()


def test_plan_and_apply_enter_the_login_profile_of_the_region(world, monkeypatch):
    monkeypatch.delenv("REDIACC_BWS_PROFILES")
    seen = []

    def runner(argv, _env):
        seen.append(list(argv))
        return 7

    assert bp.main(["apply", "--write", "--region", "us"], runner=runner) == 7
    assert seen[0][seen[0].index("--profile") + 1] == "bench-login-us"
    assert seen[0][-5:] == [bp.SELF, "apply", "--write", "--region", "us"]
    assert world.log == []


# ── the mail settings and the passwords ──────────────────────────────────


@pytest.mark.parametrize("region", list(login_bench.REGIONS))
def test_no_mail_leaves_and_a_copy_is_kept_on_every_bench(region):
    assert bp.mail_refusal(region) is None
    assert bp.address("owner", region) == "person-owner-%s@test-persons.rediacc.cloud" % region


@pytest.mark.usefixtures("regions_in_tmp")
@pytest.mark.parametrize(
    ("allowed", "copy", "why"),
    [
        ("", "true", "to no domains"),
        ("a.b, " + PRODUCT_DOMAIN, "true", "would leave"),
        (APEX_DOMAIN, "false", "no copy"),
    ],
)
def test_apply_is_refused_when_mail_would_leave_or_no_copy_is_kept(
    world, monkeypatch, tmp_path, capsys, allowed, copy, why
):
    home = tmp_path / "workers" / "account"
    home.mkdir(parents=True)
    text = '[vars]\nALLOWED_EMAIL_DOMAINS = "%s"\nEMAIL_CAPTURE_D1 = "%s"\n' % (allowed, copy)
    (home / "wrangler.bench-eu.toml").write_text(text, encoding="utf-8")
    monkeypatch.setattr(bp.paths, "from_root", tmp_path.joinpath)
    assert drive(world, "apply", "--write") == 2
    assert why in capsys.readouterr().err
    assert world.log == []


def test_the_domain_is_none_that_the_server_drops():
    text = (paths.repo_root() / "private/account/src/utils/email-domain.ts").read_text("utf-8")
    dropped = re.findall(r"'([a-z.]+)'", text.split("export function")[0])
    assert "example.com" in dropped
    assert not [d for d in dropped if ("." + bp.MAIL_DOMAIN).endswith("." + d)]


def test_a_password_is_long_and_never_the_same():
    several = {bp.new_password() for _ in range(50)}
    assert len(several) == 50
    assert {len(p) for p in several} == {32}


@pytest.mark.parametrize(("header", "seconds"), [("3541", 3541), ("", None), ("soon", None)])
def test_the_client_keeps_the_wait_that_a_refusal_names(monkeypatch, header, seconds):
    class Answer:
        status = 429

        def __init__(self):
            self.headers = Message()
            self.headers["Retry-After"] = header

        def read(self):
            return b"{}"

    class Line:
        def __init__(self, *_a, **_kw):
            pass

        def request(self, *_a):
            pass

        def getresponse(self):
            return Answer()

        def close(self):
            pass

    monkeypatch.setattr(login_bench.http.client, "HTTPSConnection", Line)
    api = login_bench.AccountApi(BENCH_ORIGIN)
    assert api.post("register") == (429, {})
    assert api.retry_after == seconds


@pytest.mark.parametrize(
    ("want", "text", "token"),
    [
        ("org-invite", "https://b/account/invite/accept?token=Ab_-9\n", "Ab_-9"),
        ("partner-invite", "https://b/account/partner/invite/accept?token=Cd_-8\n", "Cd_-8"),
        ("reset", "https://b/account/reset-password?token=Ef_-7\n", "Ef_-7"),
    ],
)
def test_the_mail_reader_finds_the_link(monkeypatch, capsys, want, text, token):
    asked = []

    def d1(sql, _target):
        asked.append(sql)
        return [{"text_body": text}]

    monkeypatch.setattr(login_bench, "_d1_rows", d1)
    assert login_bench.mail_token_main("a@b", "2027-01-01T00:00:00", "eu", want) == 0
    assert capsys.readouterr().out == token + "\n"
    assert "kind = '%s'" % login_bench.MAIL_FOR[want][0] in asked[0]
