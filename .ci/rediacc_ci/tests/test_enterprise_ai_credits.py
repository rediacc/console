"""`enterprise credits`, over in-memory control and account databases and a fake of the company's server that keeps the server's rules (private/account/tests/integration/ai-credits-routes.test.ts holds them against the real one)."""

from __future__ import annotations

import dataclasses
import datetime
import functools
import itertools
import json
import re
import sqlite3
import threading
from typing import Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.enterprise import ai_credits, cli, lifecycle, registry, secrets
from rediacc_ci.housekeeping import cf_inventory

NOW = "2026-12-24T18:00:00Z"
ACME = "c0123456789abcdef"
GLOBEX = "c1123456789abcdef"
KEY = "server-key-of-acme"
LEE = ["--by", "Lee"]
INVOICE = ["--invoice", "RDC-EU-2026-0012", "--line", "1", "--by", "Kim"]


def _account(credit=0, funding=()):
    db = sqlite3.connect(":memory:", check_same_thread=False)
    db.row_factory = sqlite3.Row
    db.executescript(
        "CREATE TABLE ai_credit_ledger (credits INTEGER);"
        "CREATE TABLE ai_funding (reference TEXT, amount_usd_milli INTEGER);"
        "CREATE TABLE ai_credit_lots (id TEXT, org_id TEXT);"
    )
    db.execute("INSERT INTO ai_credit_ledger VALUES (?)", (credit,))
    db.executemany("INSERT INTO ai_funding VALUES (?, ?)", funding)
    return db


class World:
    def __init__(self, bench=False):
        self.bench = bench
        self.dbs = {}
        for name in registry.databases(bench).values():
            db = sqlite3.connect(":memory:", check_same_thread=False)
            db.row_factory = sqlite3.Row
            db.executescript(registry.migration_sql())
            self.dbs[name] = db
        for cid, name, region, state in (
            (ACME, "acme", "eu", "active"),
            (GLOBEX, "globex", "us", "active"),
            ("c2123456789abcdef", "gone", "asia", "removed"),
        ):
            self.dbs[registry.control_database(region, bench)].execute(
                "INSERT INTO companies (id, name, region, state, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                (cid, name, region, state, NOW, NOW),
            )
        for name in ai_credits.shared_databases(bench):
            self.dbs[name] = _account()
        self.dbs["account-acme"], self.dbs["account-globex"] = _account(), _account()
        self.shared = ai_credits.shared_databases(bench)[0]
        self.fund(100_000)
        # The company server: key -> (lot, credits), and what each call was.
        self.lots: dict[str, tuple[str, int]] = {}
        self.lots_of_globex: dict[str, tuple[str, int]] = {}
        self.refunds: set[str] = set()
        self.calls: list[tuple[str, dict]] = []
        self.lose_answer = False
        # Whether the server says that Rediacc AI is on; None is a server from before the switch.
        self.available: bool | None = True
        self.country = "ok"
        self.now = NOW
        # An answer the server gives instead of its own, before it looks at the lot.
        self.refuses: tuple[int, dict] | None = None
        self.keys = {secrets.store_name(c, ai_credits.API_KEY_ENTRY): KEY for c in (ACME, GLOBEX)}

    def later(self, minutes):
        """The clock of whoever runs a command, that much later."""
        at = datetime.datetime.fromisoformat(self.now) + datetime.timedelta(minutes=minutes)
        self.now = at.strftime("%Y-%m-%dT%H:%M:%SZ")

    def state(self, value, company=ACME):
        for name in registry.databases(self.bench).values():
            self.dbs[name].execute("UPDATE companies SET state = ? WHERE id = ?", (value, company))

    def fund(self, milli, database=None, reference="top-up-1"):
        self.dbs[database or self.shared].execute(
            "INSERT INTO ai_funding VALUES (?, ?)", (reference, milli)
        )

    def query(self, database, sql, params):
        if database not in self.dbs:
            raise ConnectionError("no route")
        cur = self.dbs[database].execute(sql, params)
        return [dict(r) for r in cur.fetchall()] if cur.description else []

    def read(self, wanted):
        return {n: self.keys[n] for n in wanted if n in self.keys}

    def context(self, _module, *, bench, **_kw):
        assert bench == self.bench
        return lifecycle.Context(
            registry=registry.Registry(self.query, bench=bench),
            query=self.query,
            exporter=cast("Any", self),
            teardown=cast("Any", self),
            store=cast("Any", self),
            export_root=cast("Any", None),
            now=lambda: self.now,
        )

    def post(self, url, key, body):
        host, _, path = url.removeprefix("https://").partition("/")
        assert host.startswith({ACME: "acme.", GLOBEX: "globex."}[body["companyId"]])
        assert key == KEY
        self.calls.append((path.rsplit("/", 1)[1], body))
        if self.refuses:
            return self.refuses
        if path.endswith("/refund"):
            lot = body["lotId"]
            repeated = lot in self.refunds
            self.refunds.add(lot)
            return 200, {"lotId": lot, "refunded": 700, "repeated": repeated}
        # One server per company: neither knows what the other granted.
        lots = self.lots if body["companyId"] == ACME else self.lots_of_globex
        if body["key"] not in lots:
            name = host.split(".")[0]
            self.dbs["account-" + name].execute(
                "INSERT INTO ai_credit_lots VALUES (?, ?)",
                (ai_credits.lot_id("org-" + name, body["key"]), "org-" + name),
            )
        lot, had = lots.setdefault(body["key"], ("lot-%d" % len(lots), body["credits"]))
        if self.lose_answer:
            return 0, {}
        if had != body["credits"]:
            return 409, {"reason": "KEY_USED"}
        answer = {"lotId": lot, "credits": had, "expiresAt": "2027-12-24T18:00:00.000Z"}
        answer["country"] = self.country
        return 201, answer if self.available is None else {**answer, "available": self.available}

    def rows(self, region="eu"):
        db = self.dbs[registry.control_database(region, self.bench)]
        return [dict(r) for r in db.execute("SELECT * FROM audit ORDER BY id")]


@pytest.fixture
def world():
    return World()


@pytest.fixture
def run(world, capsys):
    def go(*argv, company="acme", w=world):
        """(exit status, everything printed) of one command."""
        flags = ["--bench"] if w.bench else []
        try:
            rc = cli.credits_main([company, *argv, *flags], context=w.context, post=w.post)
        except cli.EXPECTED_ERRORS as exc:
            capsys.readouterr()
            return 1, str(exc)
        done = capsys.readouterr()
        return rc, done.out + done.err

    return go


@pytest.mark.parametrize(("available", "said_off"), [(True, False), (False, True), (None, True)])
def test_a_grant_says_when_rediacc_ai_is_switched_off(world, run, available, said_off):
    world.available = available
    rc, said = run("--credits", "100000", *INVOICE)
    assert rc == 0, said
    assert ("switched off on this server" in said) is said_off


@pytest.mark.parametrize(
    ("country", "needle"),
    [("unknown", "enterprise country"), ("unsupported", "not offered in the country")],
)
def test_a_grant_says_when_the_country_stands_in_the_way(world, run, country, needle):
    world.country = country
    rc, said = run("--credits", "100000", *INVOICE)
    assert rc == 0, said
    assert needle in said


def test_a_bought_grant_is_recorded_with_who_how_much_and_what_for(world, run):
    rc, said = run("--credits", "100000", *INVOICE)
    assert rc == 0, said
    assert "100000 credits granted for RDC-EU-2026-0012, line 1, until 2027-12-24" in said
    assert world.calls == [
        (
            "ai-credits",
            {
                "companyId": ACME,
                "credits": 100000,
                "key": "invoice:RDC-EU-2026-0012:1",
                "reference": "RDC-EU-2026-0012, line 1",
                "expiresInMonths": 12,
            },
        )
    ]
    claimed, asked, granted = world.rows()
    assert [r["action"] for r in (claimed, asked, granted)] == [
        "credits-claimed",
        "credits-asked",
        "credits-granted",
    ]
    for row in (claimed, asked, granted):
        assert (row["company_id"], row["actor"], row["at"]) == (ACME, "Kim", NOW)
        assert json.loads(row["detail"])["credits"] == 100000
    assert json.loads(granted["detail"])["lot"] == "lot-0"
    rc, said = run("--list")
    assert "credits-granted" in said
    assert "by Kim: RDC-EU-2026-0012, line 1" in said


def test_an_invoice_line_is_granted_once_in_the_whole_registry(world, run):
    assert run("--credits", "1000", *INVOICE)[0] == 0
    rc, said = run(
        "--credits", "1000", "--invoice", "rdc-eu-2026-0012", "--line", "1", "--by", "Lee"
    )
    assert rc == 0
    assert "granted 1000 credits already, on %s by Kim; nothing changed" % NOW in said
    rc, said = run("--credits", "2000", *INVOICE)
    assert rc == 1
    assert "granted 1000 credits already, not 2000" in said
    rc, said = run("--credits", "1000", *INVOICE, company="globex")
    assert rc == 1
    assert "belongs to company %s already" % ACME in said
    assert (len(world.calls), len(world.rows()), world.rows("us")) == (1, 3, [])
    # Control: the next line of the same invoice is another grant.
    assert run("--credits", "1000", *INVOICE[:3], "2", "--by", "Kim")[0] == 0
    assert len(world.lots) == 2


def test_a_grant_without_an_invoice_needs_a_reason_and_somebody(world, run):
    rc, said = run("--credits", "500", "--reason", "Sorry for the outage", "--by", "Kim")
    assert rc == 0, said
    key = world.calls[0][1]["key"]
    assert re.fullmatch("hand:[0-9a-f]{8}", key)
    assert world.calls[0][1]["reference"] == "Sorry for the outage"
    for argv in (
        ["--credits", "500", "--by", "Kim"],
        ["--credits", "500", "--reason", "  ", "--by", "Kim"],
        ["--credits", "500", "--reason", "x"],
        ["--credits", "500", "--reason", "x", *INVOICE],
        ["--credits", "500", "--invoice", "RDC-EU-2026-0012", "--by", "Kim"],
        ["--credits", "500", "--reason", "x", "--line", "1", "--by", "Kim"],
        ["--credits", "0", *INVOICE],
        ["--credits", "1000001", *INVOICE],
        ["--credits", "5", *INVOICE, "--expires-in-months", "13"],
        ["--credits", "5", "--invoice", "a b", "--line", "1", "--by", "Kim"],
        ["--credits", "5", *INVOICE[:3], "0", "--by", "Kim"],
        ["--credits", "5", "--reason", "x" * 201, "--by", "Kim"],
    ):
        assert run(*argv)[0] != 0, argv
    assert run()[0] == cli.EXIT_USAGE
    assert (len(world.calls), len(world.rows())) == (1, 3)


def test_a_grant_whose_answer_was_lost_is_finished_and_not_doubled(world, run):
    world.lose_answer = True
    rc, said = run("--credits", "500", "--reason", "Welcome", "--by", "Kim")
    assert rc == 1
    key = world.calls[0][1]["key"]
    assert "may or may not have it" in said
    assert "./run.sh enterprise credits <company> --repeat %s" % key in said
    assert [r["action"] for r in world.rows()] == ["credits-claimed", "credits-asked"]
    world.lose_answer = False
    assert "names who finishes it" in run("--repeat", key)[1]
    rc, said = run("--repeat", key, *LEE)
    assert rc == 0, said
    assert world.calls[1] == world.calls[0]
    assert len(world.lots) == 1
    # Who finished it, and who began it.
    last = world.rows()[-1]
    assert (last["action"], last["actor"]) == ("credits-granted", "Lee")
    assert json.loads(last["detail"])["begun_by"] == "Kim"
    rc, said = run("--repeat", key, *LEE)
    assert (rc, "is settled (credits-granted)" in said) == (1, True)
    assert "nothing was asked under hand:x" in run("--repeat", "hand:x", *LEE)[1]


LINE = "invoice:RDC-EU-2026-0012:1"


def test_an_unanswered_line_stays_with_its_company_whatever_is_asked_next(world, run):
    world.lose_answer = True
    assert run("--credits", "1000", *INVOICE)[0] == 1
    world.lose_answer = False
    # The server has 1000 under this line. Another amount or term is refused here, before the server is called.
    calls = len(world.calls)
    for argv in (["--credits", "900"], ["--credits", "1000", "--expires-in-months", "6"]):
        rc, said = run(*argv, *INVOICE)
        assert (rc, "was asked for already, with 1000 credits for 12 months" in said) == (1, True)
        assert "--repeat %s" % LINE in said
    assert len(world.calls) == calls
    # An answer that is about the call and not about the grant settles nothing, soon after the first call or late.
    for status in (400, 401, 403, 404, 408, 409, 429):
        world.refuses = (status, {"error": "no"})
        world.later(60)
        for argv in (["--repeat", LINE, *LEE], ["--credits", "1000", *INVOICE]):
            rc, said = run(*argv)
            want = "may or may not" if status == 408 else "has granted %s already" % LINE
            assert (rc, want in said or "may still arrive" in said) == (1, True), (status, said)
        assert "nothing was granted under" in run("--refund", LINE, "--reason", "r", "--by", "x")[1]
        rc, said = run("--credits", "1000", *INVOICE, company="globex")
        assert (rc, "belongs to company %s already" % ACME in said) == (1, True), status
    world.refuses = None
    assert run("--credits", "1000", *INVOICE)[0] == 0
    assert (len(world.lots), world.lots_of_globex) == (1, {})
    assert "settled (credits-granted)" in run("--repeat", LINE, *LEE)[1]


def test_a_refusal_of_the_first_call_frees_the_line(world, run):
    world.refuses = (403, {"reason": "PLAN_NOT_ENTITLED"})
    assert "its server refused the grant" in run("--credits", "1000", *INVOICE)[1]
    assert "settled (credits-refused)" in run("--repeat", LINE, *LEE)[1]
    world.refuses = None
    assert run("--credits", "900", *INVOICE, company="globex")[0] == 0
    assert "belongs to company %s" % GLOBEX in run("--credits", "1000", *INVOICE)[1]


def test_a_server_that_holds_another_amount_keeps_the_line_with_its_company(world, run):
    # Our record of the first grant is gone, the server's is not.
    world.lots[LINE] = ("lot-0", 700)
    assert "KEY_USED" in run("--credits", "1000", *INVOICE)[1]
    assert run("--credits", "1000", *INVOICE, company="globex")[0] == 1
    assert world.lots_of_globex == {}


def test_an_old_record_with_a_refused_other_amount_still_holds_the_line(world, run):
    """Before 2026-12-25 a lost answer could be followed by another amount and its refusal."""
    for action, amount in (("asked", 1000), ("asked", 900), ("refused", 900)):
        detail = ai_credits.invoice_grant(amount, "RDC-EU-2026-0012", 1)._asdict()
        world.dbs["control-eu"].execute(
            "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, 'Kim', ?, ?)",
            (NOW, ACME, "credits-" + action, json.dumps(detail)),
        )
    assert run("--credits", "1000", *INVOICE, company="globex")[0] == 1
    assert run("--repeat", LINE, *LEE)[0] == 0
    assert world.lots[LINE][1] == 1000


def _asked_and_lost(world, run, *argv, arrived, w=None):
    """A grant whose server did not answer, and got the call or not."""
    world.lose_answer, world.refuses = arrived, None if arrived else (0, {})
    assert run(*argv, w=w or world)[0] == 1
    world.lose_answer, world.refuses = False, None


SECOND = [*INVOICE[:3], "2", "--by", "Kim"]
KEY_2 = LINE[:-1] + "2"


def test_a_company_that_is_not_active_gets_nothing_new_and_blocks_no_line(world, run):
    # The server was asked and never had it: the line is free again, without a call, once none can arrive any more.
    _asked_and_lost(world, run, "--credits", "1000", *INVOICE, arrived=False)
    world.state("suspended")
    calls = len(world.calls)
    for minutes, freed in ((0, False), (14, False), (2, True)):
        world.later(minutes)
        rc, said = run("--repeat", LINE, *LEE)
        assert (rc, "and the line is free again" in said) == (1, freed), said
        assert freed or "may still arrive" in said
    last = world.rows()[-1]
    assert (last["action"], last["actor"]) == ("credits-refused", "Lee")
    assert run("--credits", "1000", *INVOICE, company="globex")[0] == 0
    # The server has it: the line stays, with a word on what to do, and is finished once the company is active.
    world.state("active")
    _asked_and_lost(world, run, "--credits", "500", *SECOND, arrived=True)
    world.state("suspended")
    world.later(60)
    rc, said = run("--repeat", KEY_2, *LEE)
    assert (rc, "run this again once it is active" in said) == (1, True)
    assert run("--credits", "500", *SECOND, company="globex")[0] == 1
    # A database that does not answer settles nothing.
    held = world.dbs.pop("account-acme")
    assert "cannot be read" in run("--repeat", KEY_2, *LEE)[1]
    world.dbs["account-acme"] = held
    world.state("active")
    assert run("--repeat", KEY_2, *LEE)[0] == 0
    assert len(world.calls) == calls + 3


@pytest.mark.parametrize("arrived", [False, True])
def test_a_line_of_a_removed_company_is_settled_by_the_id_of_the_company(world, run, arrived):
    _asked_and_lost(world, run, "--credits", "1000", *INVOICE, arrived=arrived)
    world.state("removed")
    world.later(60)
    assert "no company named acme" in run("--repeat", LINE, *LEE)[1]
    rc, said = run("--repeat", LINE, *LEE, company=ACME)
    assert rc == 1
    assert ("the line stays used" in said) is arrived, said
    assert ("the line is free again" in said) is not arrived
    assert "is settled" in run("--repeat", LINE, *LEE, company=ACME)[1]
    assert run("--credits", "1000", *INVOICE, company="globex")[0] == int(arrived)
    assert "credits-asked" in run("--list", company=ACME)[1]
    # It holds nothing in the balance any more.
    ctx = world.context(None, bench=False)
    target = lifecycle.load_company(ctx, "globex")
    other = ai_credits.hand_grant(1, "x")
    assert ai_credits._unfinished(ai_credits.rows_of(ctx), target, other) == 0


def test_a_removed_company_whose_database_is_deleted_or_not_its_own_any_more(world, run):
    _asked_and_lost(world, run, "--credits", "1000", *INVOICE, arrived=True)
    world.state("removed")
    world.later(60)
    # Another company took the name: its database says nothing about this one.
    world.dbs["control-us"].execute("UPDATE companies SET name = 'acme' WHERE id = ?", (GLOBEX,))
    assert "another company has its name now" in run("--repeat", LINE, *LEE, company=ACME)[1]
    detail = json.dumps({"data_deleted": True, "steps": 5})
    world.dbs["control-eu"].execute(
        "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, 'op', 'remove', ?)",
        (NOW, ACME, detail),
    )
    said = run("--repeat", LINE, *LEE, company=ACME)[1]
    assert "whether it ever got %s cannot be told" % LINE in said
    assert "never got" not in said
    assert "The line is free again" in said
    assert json.loads(world.rows()[-1]["detail"])["why"] == "unknown: its data was deleted"


def test_a_server_that_refuses_for_good_gives_the_line_back(world, run):
    """The company left the plan after a call that never arrived: without this neither it nor anybody else gets the line."""
    _asked_and_lost(world, run, "--credits", "1000", *INVOICE, arrived=False)
    world.refuses = (403, {"reason": "PLAN_NOT_ENTITLED"})
    rc, said = run("--repeat", LINE, *LEE)
    assert (rc, "may still arrive" in said) == (1, True), said
    assert run("--credits", "1000", *INVOICE, company="globex")[0] == 1
    world.later(16)
    rc, said = run("--repeat", LINE, *LEE)
    assert "refused the grant: HTTP 403 PLAN_NOT_ENTITLED" in said
    assert "It never got %s, and the line is free again" % LINE in said
    world.refuses = None
    assert run("--credits", "1000", *INVOICE, company="globex")[0] == 0


# --- the same grant by hand --------------------------------------------------------------


def test_the_same_grant_by_hand_is_not_made_twice_by_accident(world, run):
    argv = ["--credits", "500", "--reason", "Welcome  back", "--by", "Kim"]
    _asked_and_lost(world, run, *argv, arrived=True)
    key = world.calls[0][1]["key"]
    for again in ([], ["--again"]):
        rc, said = run(*argv, *again)
        assert (rc, "--repeat %s" % key in said) == (1, True), said
    # Another amount, another reason or another company is another grant.
    assert run("--credits", "501", *argv[2:])[0] == 0
    assert run("--credits", "500", "--reason", "Sorry", "--by", "Kim")[0] == 0
    assert run(*argv, company="globex")[0] == 0
    assert run("--repeat", key, *LEE)[0] == 0
    # Done: a second one is made when it is meant.
    rc, said = run(*argv)
    assert (rc, "add --again" in said, key in said) == (1, True, True)
    assert run(*argv, "--again")[0] == 0
    assert len(world.lots) == 4


def test_the_lot_has_the_id_the_server_gives_it():
    """The twin is in ai-credits-routes.test.ts."""
    assert ai_credits.lot_id("org-1", LINE) == "a9e20de0-0113-3760-516c-3fed2ef99fc7"


def test_a_run_ends_itself_alone_and_a_grant_is_final():
    asked = ai_credits.Grant(LINE, 1000, "RDC-EU-2026-0012, line 1", 12)

    def states(*steps, **ends):
        """`ends`: which row (from 1) the row of that number saw when somebody else wrote it."""
        rows = [
            {
                "id": number,
                "company_id": ACME,
                "action": "credits-" + step,
                "actor": "Kim",
                "at": "",
                "detail": {
                    **asked._asdict(),
                    "run": run,
                    **({"saw": ends["row%d" % number]} if "row%d" % number in ends else {}),
                },
            }
            for number, (run, step) in enumerate(steps, 1)
        ]
        return [h.state.removeprefix("credits-") for h in ai_credits.holds_of(rows, LINE)]

    both = [("a", "claimed"), ("b", "claimed")]
    assert states(*both, ("a", "yielded")) == ["claimed"]
    assert states(*both, ("a", "asked"), ("b", "yielded")) == ["asked"]
    assert states(*both, ("a", "asked"), ("a", "refused"), ("b", "yielded")) == []
    assert states(*both, ("a", "asked"), ("a", "granted"), ("b", "asked"), ("b", "refused")) == [
        "granted"
    ]
    # Somebody else ends the run as it stood in the row they saw, and nothing that came after it.
    assert states(("a", "claimed"), ("a", "yielded"), row2=1) == []
    assert states(("a", "claimed"), ("a", "asked"), ("a", "yielded"), row3=1) == ["asked"]
    assert states(("a", "claimed"), ("a", "yielded"), ("a", "asked"), row2=1) == ["asked"]
    assert states(("a", "claimed"), ("a", "asked"), ("a", "refused"), row3=2) == []
    # Its own word counts as before: it met a rival after it had asked, and did not call.
    assert states(("a", "claimed"), ("a", "asked"), ("a", "yielded")) == []


# --- a run that dies ------------------------------------------------------------------


class Died(BaseException):
    """The process is gone; nothing of the run after this point happens."""


def _dying(call, state, after):
    """`call`, whose `state["left"]`-th use ends the run, before its effect or `after` it."""

    def wrapped(*args):
        state["left"] -= 1
        if state["left"] == 0 and not after:
            raise Died
        out = call(*args)
        if state["left"] == 0:
            raise Died
        return out

    return wrapped


def _every_death(argv, prepare):
    """A world for each point at which `argv` can die: every read, write and call, before and after its effect. Yields it dead, with the point."""
    for after in (False, True):
        for point in itertools.count(1):
            world = World()
            prepare(world)
            state = {"left": point}
            query, post = world.query, world.post
            seams = cast("Any", world)
            seams.query, seams.post = _dying(query, state, after), _dying(post, state, after)
            try:
                cli.credits_main(["acme", *argv], context=world.context, post=world.post)
            except Died:
                seams.query, seams.post = query, post
                yield world, (point, after)
            else:
                assert point > 5, "the run was never cut"
                break


def test_wherever_a_grant_dies_the_same_command_ends_it_once(run):
    argv = ["--credits", "1000", *INVOICE]
    points = 0
    for world, point in _every_death(argv, lambda _w: None):
        points += 1
        begun = bool(world.rows())
        # Meanwhile nobody else gets a line that was begun.
        rc, said = run(*argv, company="globex", w=world)
        assert (rc == 1) is begun, (point, said)
        if not begun:
            continue
        rc, said = run(*argv, w=world)
        assert rc == 0, (point, said)
        assert (world.lots, world.lots_of_globex) == ({LINE: ("lot-0", 1000)}, {}), point
        assert world.rows()[-1]["action"] == "credits-granted", point
        assert "credits already" in run(*argv, w=world)[1], point
    assert points > 20


def test_wherever_a_refund_dies_the_same_command_ends_it_once(run):
    argv = ["--refund", LINE, "--reason", "Contract ended", "--by", "Lee"]

    def granted(world):
        assert run("--credits", "1000", *INVOICE, w=world)[0] == 0

    for world, point in _every_death(argv, granted):
        rc, said = run(*argv, w=world)
        assert (rc, "700" in said) == (0, True), (point, said)
        assert world.refunds == {"lot-0"}
        done = [r for r in world.rows() if r["action"] == "credits-refunded"]
        assert [json.loads(r["detail"])["refunded"] for r in done] == [700], point


BY_HAND = ["--credits", "500", "--reason", "Welcome", "--by", "Kim"]


def _earlier(run, count):
    """That many equal grants, done before."""

    def prepare(world):
        for _ in range(count):
            assert run(*BY_HAND, "--again", w=world)[0] == 0

    return prepare


@pytest.mark.parametrize("earlier", [0, 1, 2])
def test_wherever_a_grant_by_hand_dies_the_same_command_makes_no_second_one(run, earlier):
    """Also beside equal grants that were finished before, where --again says that one more is meant."""
    argv = [*BY_HAND, "--again"] if earlier else BY_HAND
    for world, point in _every_death(argv, _earlier(run, earlier)):
        begun = [json.loads(r["detail"])["key"] for r in world.rows()][3 * earlier :]
        rc, said = run(*argv, w=world)
        if "is not finished" in said:
            assert rc == 1
            rc, said = run("--repeat", begun[0], *LEE, w=world)
            assert rc == 0, (point, said)
        elif not begun:
            assert rc == 0, (point, said)
        elif not earlier:
            assert "add --again" in said, (point, said)
        # The run that died after its last row was done, and --again made the next one.
        done = earlier + 1 + (bool(earlier) and len(begun) == 3)
        assert len(world.lots) == done, point


def _overtaken(run, point, after):
    """Kim looked and saw nothing; before the claim is written Lee is done with the same grant; and Kim's run dies at its `point`-th read or write from there. The world, or None when the run got to its end."""
    world = World()
    query, seams = world.query, cast("Any", world)
    dying = _dying(query, {"left": point}, after)
    now = [query]

    def step(database, sql, params):
        if now[0] is query and ai_credits.CLAIMED in params:
            seams.query = query
            assert run("--credits", "500", "--reason", "Welcome", *LEE, w=world)[0] == 0
            now[0] = dying
        return now[0](database, sql, params)

    seams.query = step
    try:
        cli.credits_main(["acme", *BY_HAND], context=world.context, post=world.post)
    except Died:
        return world
    except cli.EXPECTED_ERRORS:
        return None
    finally:
        seams.query = query
    raise AssertionError("a second grant was made without --again")


def test_a_dead_grant_by_hand_is_no_second_one_beside_what_its_run_did_not_know(run, monkeypatch):
    """Whoever repeats a dead run makes no second grant of what somebody else has finished meanwhile."""
    _quiet(monkeypatch)
    given_up = 0
    for after in (False, True):
        for point in itertools.count(1):
            world = _overtaken(run, point, after)
            if world is None:
                break
            assert len(world.lots) == 1, (point, after)
            kims = {json.loads(r["detail"])["key"] for r in world.rows() if r["actor"] == "Kim"}
            for key in kims:
                rc, said = run("--repeat", key, *LEE, w=world)
                assert rc == 1, (point, after, said)
                given_up += "grant it with --again" in said and "is free again" in said
            assert len(world.lots) == 1, (point, after)
            # And nothing is stuck: another one is granted when it is meant.
            assert run(*BY_HAND, "--again", w=world)[0] == 0, (point, after)
            assert len(world.lots) == 2
    assert given_up > 3


def test_a_grant_by_hand_says_when_another_company_got_the_same_reason(world, run):
    assert "same reason" not in run(*BY_HAND)[1]
    world.later(60 * 24)
    rc, said = run("--credits", "9", "--reason", "WEL come", "--by", "Kim", company="globex")
    assert rc == 0
    assert "Company %s was granted credits for the same reason on 2026-12-24" % ACME in said
    assert "--refund hand:" in said
    assert "acme" not in said
    # An invoice line belongs to one company anyway.
    assert "same reason" not in run(*THOUSAND, company="globex")[1]


# --- a run that goes on --------------------------------------------------------------------


def _interrupted(world, argv, point, after, meanwhile, *, in_call=True):
    """Run `argv` for acme with `meanwhile` done at its `point`-th read, write or call, before or `after` its effect; whether the point was reached. Without `in_call` nothing happens inside the call itself."""
    query, post, seams = world.query, world.post, cast("Any", world)
    left = [point]

    def at(call):
        def wrapped(*args):
            left[0] -= 1
            now = left[0] == 0
            if now:
                seams.query, seams.post = query, post
            if now and not after:
                meanwhile()
            out = call(*args)
            if now and after:
                meanwhile()
            return out

        return wrapped

    seams.query, seams.post = at(query), at(post) if in_call else post
    try:
        cli.credits_main(["acme", *argv], context=world.context, post=seams.post)
    except cli.EXPECTED_ERRORS:
        pass
    finally:
        seams.query, seams.post = query, post
    return left[0] <= 0


def _every_point(argv, prepare, meanwhile, check, *, in_call=True):
    """`check` a fresh world for every point of `argv` at which `meanwhile` can happen."""
    reached = 0
    for after in (False, True):
        for point in itertools.count(1):
            world = World()
            prepare(world)
            step = functools.partial(meanwhile, world)
            if not _interrupted(world, argv, point, after, step, in_call=in_call):
                break
            reached += 1
            check(world, (point, after))
    assert reached > 20


def _quiet(monkeypatch):
    monkeypatch.setattr(ai_credits, "PAUSE_S", 0)


THOUSAND = ["--credits", "1000", *INVOICE]


def _one_company_has_it(run):
    def check(world, point):
        had = (len(world.lots), len(world.lots_of_globex))
        assert sum(had) <= 1, point
        # Whatever happened, the line can still be had, and by one of them.
        for company in ("acme", "globex"):
            run(*THOUSAND, company=company, w=world)
        assert len(world.lots) + len(world.lots_of_globex) == 1, point
        assert had in ((0, 0), (len(world.lots), len(world.lots_of_globex))), point

    return check


def _dead(world, point):
    """A run of acme that died at `point`, if it has so many."""
    state = {"left": point}
    query, post, seams = world.query, world.post, cast("Any", world)
    seams.query, seams.post = _dying(query, state, True), _dying(post, state, True)
    try:
        cli.credits_main(["acme", *THOUSAND], context=world.context, post=world.post)
    except Died:
        pass
    finally:
        seams.query, seams.post = query, post


@pytest.mark.parametrize("company", ["acme", "globex"])
@pytest.mark.parametrize("died_at", [0, 7, 8, 11, 16, 17, 18, 21, 22, 23, 24])
def test_a_whole_run_between_any_two_steps_never_makes_a_second_grant(
    run, monkeypatch, company, died_at
):
    """The second run is of the same company or of another one, and the first is fresh or takes over from one that died."""
    _quiet(monkeypatch)
    _every_point(
        THOUSAND,
        lambda w: _dead(w, died_at) if died_at else None,
        lambda w: run(*THOUSAND, company=company, w=w),
        _one_company_has_it(run),
    )


def test_a_run_that_takes_over_writes_a_claim_of_its_own(run):
    """What it does then rests on no row of the dead run, which somebody else may end at any time."""
    dead = World()
    _dead(dead, 7)
    assert [r["action"] for r in dead.rows()] == ["credits-claimed"]
    assert run(*THOUSAND, w=dead)[0] == 0
    rows = [(json.loads(r["detail"])["run"], r["action"]) for r in dead.rows()]
    assert len({who for who, _ in rows}) == 2
    assert [step for who, step in rows if who == rows[-1][0]] == [
        "credits-claimed",
        "credits-asked",
        "credits-granted",
    ]


def test_a_run_that_slept_after_its_record_does_not_call_any_more(run, monkeypatch):
    """The company was suspended, its line freed and granted to another one, while a run stood between two steps for an hour. A call itself never takes that long: account_post waits 60 seconds."""
    _quiet(monkeypatch)

    def meanwhile(world):
        world.state("suspended")
        world.later(60)
        run("--repeat", LINE, *LEE, w=world)
        run(*THOUSAND, company="globex", w=world)
        world.state("active")

    _every_point(THOUSAND, lambda _w: None, meanwhile, _one_company_has_it(run), in_call=False)


class Stepped:
    """A command that stops before each of its reads, writes and calls, and goes on when it is told to."""

    def __init__(self, world, work):
        self.world, self.said = world, ""
        # Whether the work ended by itself: another exception leaves it False, and no test may read an empty `said` as an answer.
        self.ended = False
        self._go, self._stood = threading.Semaphore(0), threading.Semaphore(0)
        self.done = False
        ctx = world.context(None, bench=False)

        def step(call):
            def wrapped(*args):
                self._stood.release()
                assert self._go.acquire(timeout=20)
                return call(*args)

            return wrapped

        query = step(world.query)
        ctx = dataclasses.replace(ctx, query=query, registry=registry.Registry(query, bench=False))

        def main():
            try:
                self.said = work(ctx, step(world.post))
            except ai_credits.CreditsError as exc:
                self.said = str(exc)
                self.ended = True
            else:
                self.ended = True
            finally:
                self.done = True
                self._stood.release()

        self._thread = threading.Thread(target=main, daemon=True)
        self._thread.start()
        assert self._stood.acquire(timeout=20)

    def on(self, steps=10**6):
        """Go on for that many steps, or to the end."""
        for _ in range(steps):
            if self.done:
                break
            self._go.release()
            assert self._stood.acquire(timeout=20)
        if self.done:
            self._thread.join(20)
            assert self.ended, (
                "the command crashed in its thread; pytest names the exception among the warnings"
            )
        return self


def _kims_grant(ctx, post):
    asked = ai_credits.invoice_grant(1000, "RDC-EU-2026-0012", 1)
    return ai_credits.grant(ctx, lifecycle.load_company(ctx, "acme"), asked, "Kim", post=post)


def _lees_repeat(ctx, post):
    return ai_credits.repeat(ctx, lifecycle.load_company(ctx, "acme"), LINE, "Lee", post=post)


def test_a_repeat_beside_a_live_run_never_gives_the_line_away_under_it(run, monkeypatch):
    """The company is suspended while Kim's run is at work, and Lee repeats: he reads at one step of it and writes at a later one, and then another company asks for the line."""
    _quiet(monkeypatch)
    freed = kept = 0
    for before in range(3, 40):
        for reads in (3, 6, 7, 9, 10):
            for between in (0, 1, 2, 3):
                world = World()
                kim = Stepped(world, _kims_grant).on(before)
                if kim.done:
                    break
                world.state("suspended")
                lee = Stepped(world, _lees_repeat).on(reads)
                kim.on(between)
                said = lee.on().said
                globex = run(*THOUSAND, company="globex", w=world)
                kim.on()
                where = (before, reads, between, said, globex, kim.said)
                assert len(world.lots) + len(world.lots_of_globex) <= 1, where
                if "is free again" in said:
                    freed += 1
                    assert (globex[0], world.lots) == (0, {}), where
                    assert "ended this run" in kim.said or "being granted to" in kim.said, where
                kept += "still at work" in said
                # Whatever happened, one of them has the line or can have it.
                world.state("active")
                world.later(60)
                for company in ("acme", "globex"):
                    run(*THOUSAND, company=company, w=world)
                assert len(world.lots) + len(world.lots_of_globex) == 1, where
    assert freed > 20
    assert kept > 0


def test_a_live_run_that_was_ended_calls_no_server_even_when_nobody_took_the_line(monkeypatch):
    """Lee was told that the line is free, so it must be."""
    _quiet(monkeypatch)
    freed = 0
    for before in range(3, 40):
        world = World()
        kim = Stepped(world, _kims_grant).on(before)
        if kim.done:
            break
        world.state("suspended")
        said = Stepped(world, _lees_repeat).on().said
        kim.on()
        if "is free again" in said:
            freed += 1
            assert world.calls == [], (before, said)
            assert "Lee ended this run" in kim.said, (before, kim.said)
    assert freed > 5


def test_a_row_is_named_by_its_company_too(world, run):
    """Each region counts its rows from 1: an end in one of them ends nothing in another."""
    detail = {**ai_credits.invoice_grant(1000, "RDC-EU-2026-0012", 1)._asdict(), "run": "a"}
    for database, company, action, more in (
        ("control-eu", ACME, "credits-claimed", {}),
        ("control-us", GLOBEX, "credits-claimed", {"run": "b"}),
        ("control-eu", ACME, "credits-yielded", {"saw": 1}),
    ):
        world.dbs[database].execute(
            "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, 'Kim', ?, ?)",
            (NOW, company, action, json.dumps({**detail, **more})),
        )
    rc, said = run(*THOUSAND)
    assert (rc, "belongs to company %s already" % GLOBEX in said) == (1, True), said


def test_a_call_that_is_on_its_way_keeps_the_line(run, monkeypatch):
    """D: the company is suspended while its first call still runs, and somebody repeats."""
    _quiet(monkeypatch)
    said = []

    def meanwhile(world):
        world.state("suspended")
        world.later(14)
        said.append(run("--repeat", LINE, *LEE, w=world)[1])
        said.append(run(*THOUSAND, company="globex", w=world)[1])
        world.state("active")

    _every_point(THOUSAND, lambda _w: None, meanwhile, _one_company_has_it(run))
    assert any("may still arrive" in s for s in said)


@pytest.mark.parametrize("earlier", [0, 1])
def test_two_equal_grants_by_hand_at_once_make_one(run, monkeypatch, earlier):
    _quiet(monkeypatch)
    argv = [*BY_HAND, "--again"] if earlier else BY_HAND

    def check(world, point):
        assert len(world.lots) <= earlier + 1, point
        if len(world.lots) == earlier:
            assert run(*argv, w=world)[0] == 0, point
        assert len(world.lots) == earlier + 1, point

    # One after the other --again allows both, since it is two commands then. So the second one comes in between.
    def meanwhile(world):
        steps = [r["action"] for r in world.rows()][3 * earlier :]
        if not earlier or (steps and steps[-1] != "credits-granted"):
            run(*argv, w=world)

    _every_point(argv, _earlier(run, earlier), meanwhile, check)


# --- a step that fails ----------------------------------------------------------------------


@pytest.mark.parametrize("error", [ConnectionError("x"), RuntimeError("x"), sqlite3.Error("x")])
def test_a_failure_before_the_call_gives_the_claim_up(run, monkeypatch, error):
    _quiet(monkeypatch)
    failed = 0
    for point in itertools.count(1):
        world = World()

        def fail(error=error):
            raise error

        try:
            reached = _interrupted(world, THOUSAND, point, False, fail, in_call=False)
        except type(error):
            reached = True
        if not reached:
            break
        if world.calls:
            continue
        failed += 1
        begun = [r["action"] for r in world.rows()]
        assert not begun or begun[-1] == "credits-yielded", (point, begun)
        assert run(*THOUSAND, company="globex", w=world)[0] == 0, point
    assert failed > 15


def test_a_claim_that_cannot_be_given_up_is_said_with_the_way_out(world, run):
    query, dead = world.query, []

    def broken(database, sql, params):
        if ai_credits.CLAIMED in params:
            dead.append(True)
            return query(database, sql, params)
        if dead:
            raise ConnectionError("no route")
        return query(database, sql, params)

    cast("Any", world).query = broken
    rc, said = run(*THOUSAND)
    assert (rc, "could not be taken back" in said, "--repeat %s" % LINE in said) == (1, True, True)
    cast("Any", world).query = query
    assert run("--repeat", LINE, *LEE)[0] == 0


# --- two runs for one line --------------------------------------------------------------


def test_of_two_companies_at_the_same_moment_exactly_one_gets_the_line(monkeypatch):
    """Both find the line free, and both claim before either looks again, which is the worst order."""
    monkeypatch.setattr(ai_credits, "PAUSE_S", 0.5)
    world = World()
    lock, both = threading.Lock(), threading.Barrier(2)
    query, looked = world.query, set()

    def slow(database, sql, params):
        with lock:
            out = query(database, sql, params)
        me = threading.current_thread()
        first_look = sql == ai_credits.ROWS_SQL and database == "control-asia" and me not in looked
        if first_look:
            looked.add(me)
        if first_look or ai_credits.CLAIMED in params:
            both.wait(10)
        return out

    cast("Any", world).query = slow
    said: dict[str, str] = {}

    def go(company):
        try:
            ctx = world.context(None, bench=False)
            asked = ai_credits.invoice_grant(1000, "RDC-EU-2026-0012", 1)
            target = lifecycle.load_company(ctx, company)
            said[company] = ai_credits.grant(ctx, target, asked, "Kim", post=world.post)
        except ai_credits.CreditsError as exc:
            said[company] = str(exc)

    runs = [threading.Thread(target=go, args=(c,)) for c in ("acme", "globex")]
    for each in runs:
        each.start()
    for each in runs:
        each.join(20)
    # The company whose id sorts first goes on, once the other has given up.
    assert "1000 credits granted" in said["acme"], said
    assert "being granted to company %s" % ACME in said["globex"], said
    assert (len(world.lots), world.lots_of_globex) == (1, {})
    assert world.rows("us")[-1]["action"] == "credits-yielded"


@pytest.mark.parametrize("state", ["credits-claimed", "credits-asked"])
def test_a_run_gives_way_to_one_that_does_not_give_up(world, run, monkeypatch, state):
    """The other company claimed after the first look of this run and before its own claim was read."""
    monkeypatch.setattr(ai_credits, "PAUSE_S", 0)
    query, detail = world.query, ai_credits.invoice_grant(1000, "RDC-EU-2026-0012", 1)._asdict()

    def with_rival(database, sql, params):
        if ai_credits.CLAIMED in params:
            world.dbs["control-us"].execute(
                "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, 'Lee', ?, ?)",
                (NOW, GLOBEX, state, json.dumps(detail)),
            )
        return query(database, sql, params)

    cast("Any", world).query = with_rival
    rc, said = run("--credits", "1000", *INVOICE)
    assert (rc, "being granted to company %s" % GLOBEX in said) == (1, True)
    cast("Any", world).query = query
    assert (world.calls, world.rows()[-1]["action"]) == ([], "credits-yielded")
    # The other one is finished by its own command.
    assert run("--repeat", LINE, *LEE, company="globex")[0] == 0
    assert (world.lots, len(world.lots_of_globex)) == ({}, 1)


def test_a_refund_takes_back_the_unused_part_once(world, run):
    run("--credits", "1000", *INVOICE)
    key = "invoice:RDC-EU-2026-0012:1"
    assert run("--refund", key)[0] == 1
    assert (
        "nothing was granted under" in run("--refund", "hand:x", "--reason", "r", "--by", "Lee")[1]
    )
    argv = ("--refund", key, "--reason", "Contract ended", "--by", "Lee")
    rc, said = run(*argv)
    assert (rc, "700 unused credits" in said) == (0, True)
    assert world.calls[-1] == ("refund", {"companyId": ACME, "lotId": "lot-0"})
    last = world.rows()[-1]
    assert (last["action"], last["actor"]) == ("credits-refunded", "Lee")
    assert json.loads(last["detail"])["refunded"] == 700
    calls = len(world.calls)
    assert "were refunded already" in run(*argv)[1]
    # And the refunded line is not granted a second time, to nobody: the right company gets a grant with a reason.
    assert run("--credits", "1000", *INVOICE, company="globex")[0] == 1
    why = ["--credits", "1000", "--reason", "RDC-EU-2026-0012, line 1", "--by", "Kim"]
    assert run(*why, company="globex")[0] == 0
    calls += 1
    assert "granted 1000 credits already" in run("--credits", "1000", *INVOICE)[1]
    assert len(world.calls) == calls


# --- our provider balance -----------------------------------------------------------


def test_the_provider_balance_counts_every_customer_and_each_top_up_once(world, run):
    shared = ai_credits.shared_databases(False)
    assert shared == ["account-eu", "account-us", "account-asia"]
    # 100 USD of funding, recorded on two servers under one reference: 90 USD may be out.
    world.fund(100_000, shared[1])
    most = next(n for n in range(108_700, 108_600, -1) if ai_credits.cost_usd_milli(n) <= 90_000)
    for database in (shared[2], "account-globex", "account-acme"):
        held = world.dbs[database]
        held.execute("UPDATE ai_credit_ledger SET credits = 1")
        rc, said = run("--credits", str(most), *INVOICE)
        assert rc == 1, database
        assert "nothing was granted" in said
        assert "90 percent of the recorded funding is 90.00 USD" in said
        assert world.rows()[-1]["action"] == "credits-yielded"
        held.execute("UPDATE ai_credit_ledger SET credits = 0")
    assert world.calls == []
    assert run("--credits", str(most), *INVOICE)[0] == 0


@pytest.mark.parametrize("state", ["claimed", "asked"])
def test_what_another_run_has_not_finished_counts_in_the_balance(world, run, state):
    """Two grants that fit alone and not together: the other one is in no database yet."""
    other = ai_credits.hand_grant(60_000, "Welcome", new_id=lambda: "0" * 8)
    row = (NOW, GLOBEX, "credits-" + state, json.dumps(other._asdict()))
    db = world.dbs["control-us"]
    db.execute(
        "INSERT INTO audit (at, company_id, actor, action, detail) VALUES (?, ?, 'Lee', ?, ?)", row
    )
    rc, said = run("--credits", "60000", *INVOICE)
    assert (rc, "nothing was granted" in said) == (1, True)
    assert "60000 credits of other grants are asked for and not finished" in said
    assert (world.calls, world.rows()[-1]["action"]) == ([], "credits-yielded")
    # Control: alone it fits, and the line was not kept by the refusal.
    db.execute("DELETE FROM audit")
    assert run("--credits", "60000", *INVOICE)[0] == 0


def test_a_customer_whose_credits_cannot_be_read_stops_a_grant(world, run):
    del world.dbs["account-globex"]
    rc, said = run("--credits", "1", *INVOICE)
    assert rc == 1
    assert "company %s" % cf_inventory.company_id_key(GLOBEX) in said
    assert "globex" not in said
    assert (world.calls, world.rows()[-1]["action"]) == ([], "credits-yielded")


def test_the_figures_are_the_ones_of_the_product():
    root = paths.repo_root()
    prices = (root / "packages/shared/src/ai-credits/price-table.ts").read_text(encoding="utf-8")
    margins = re.search(r"TIER_MARGIN[^{]*\{([^}]*)\}", prices)
    assert margins
    assert min(map(float, re.findall(r": ([\d.]+)", margins[1]))) == ai_credits.THINNEST_MARGIN
    assert "PRICE_BUFFER = %s;" % ai_credits.PRICE_BUFFER in prices
    assert re.search(r"CREDIT_USD = 0\.001;", prices)
    service = root / "private/account/src/services/ai-credits.service.ts"
    text = service.read_text(encoding="utf-8")
    assert "FUNDING_CAP_SHARE = %s;" % ai_credits.FUNDING_CAP_SHARE in text
    assert "MAX_GRANT_CREDITS = %s;" % format(ai_credits.MAX_CREDITS, "_") in text


# --- who may and where ----------------------------------------------------------------


def test_only_an_active_company_with_a_key_in_the_store_is_served(world, run):
    world.keys.clear()
    rc, said = run("--credits", "5", *INVOICE)
    assert (rc, "its ACCOUNT_SERVER_API_KEY is not in the store" in said) == (1, True)
    assert world.rows() == []
    world.dbs["control-eu"].execute("UPDATE companies SET state = 'suspended'")
    assert "is suspended, not active" in run("--credits", "5", *INVOICE)[1]
    assert run("--credits", "5", *INVOICE, company="nobody")[0] == 1
    assert world.calls == []


def test_a_bench_company_is_paid_from_the_bench_funding(run):
    bench = World(bench=True)
    assert bench.shared == "account-bench"
    assert run("--credits", "5", *INVOICE, w=bench)[0] == 0
    bench.dbs[bench.shared].execute("DELETE FROM ai_funding")
    rc, said = run("--credits", "5", *INVOICE[:3], "2", "--by", "Kim", w=bench)
    assert (rc, "funding is 0.00 USD" in said) == (1, True)


def test_the_verb_is_wired(monkeypatch):
    asked: list = []

    def credits_main(rest, **_k):
        asked.append(rest)
        return 7

    with monkeypatch.context() as patched:
        patched.setattr(cli, "credits_main", credits_main)
        assert cli.main(["credits", "acme", "--list"]) == 7
    assert asked == [["acme", "--list"]]
    assert cli.main(["credits", "acme"]) == cli.EXIT_USAGE
    assert "enterprise credits <company>" in cli.USAGE
