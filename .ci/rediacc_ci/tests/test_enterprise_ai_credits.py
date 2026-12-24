"""`enterprise credits`, over in-memory control and account databases and a fake of the company's server that keeps the server's rules (private/account/tests/integration/ai-credits-routes.test.ts holds them against the real one)."""

from __future__ import annotations

import json
import re
import sqlite3
from typing import Any, cast

import pytest

from rediacc_ci import paths
from rediacc_ci.enterprise import ai_credits, cli, lifecycle, registry, secrets
from rediacc_ci.housekeeping import cf_inventory

NOW = "2026-12-24T18:00:00Z"
ACME = "c0123456789abcdef"
GLOBEX = "c1123456789abcdef"
KEY = "server-key-of-acme"
INVOICE = ["--invoice", "RDC-EU-2026-0012", "--line", "1", "--by", "Kim"]


def _account(credit=0, funding=()):
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.executescript(
        "CREATE TABLE ai_credit_ledger (credits INTEGER);"
        "CREATE TABLE ai_funding (reference TEXT, amount_usd_milli INTEGER);"
    )
    db.execute("INSERT INTO ai_credit_ledger VALUES (?)", (credit,))
    db.executemany("INSERT INTO ai_funding VALUES (?, ?)", funding)
    return db


class World:
    def __init__(self, bench=False):
        self.bench = bench
        self.dbs = {}
        for name in registry.databases(bench).values():
            db = sqlite3.connect(":memory:")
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
        self.refunds: set[str] = set()
        self.calls: list[tuple[str, dict]] = []
        self.lose_answer = False
        # Whether the server says that Rediacc AI is on; None is a server from before the switch.
        self.available: bool | None = True
        self.country = "ok"
        self.keys = {secrets.store_name(ACME, ai_credits.API_KEY_ENTRY): KEY}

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
            now=lambda: NOW,
        )

    def post(self, url, key, body):
        host, _, path = url.removeprefix("https://").partition("/")
        assert host.startswith("acme.")
        assert key == KEY
        assert body["companyId"] == ACME
        self.calls.append((path.rsplit("/", 1)[1], body))
        if path.endswith("/refund"):
            lot = body["lotId"]
            repeated = lot in self.refunds
            self.refunds.add(lot)
            return 200, {"lotId": lot, "refunded": 700, "repeated": repeated}
        lot, had = self.lots.setdefault(body["key"], ("lot-%d" % len(self.lots), body["credits"]))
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
    asked, granted = world.rows()
    assert (asked["action"], granted["action"]) == ("credits-asked", "credits-granted")
    for row in (asked, granted):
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
    assert (len(world.calls), len(world.rows()), world.rows("us")) == (1, 2, [])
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
    assert (len(world.calls), len(world.rows())) == (1, 2)


def test_a_grant_whose_answer_was_lost_is_finished_and_not_doubled(world, run):
    world.lose_answer = True
    rc, said = run("--credits", "500", "--reason", "Welcome", "--by", "Kim")
    assert rc == 1
    key = world.calls[0][1]["key"]
    assert "may or may not have it" in said
    assert "./run.sh enterprise credits <company> --repeat %s" % key in said
    assert [r["action"] for r in world.rows()] == ["credits-asked"]
    world.lose_answer = False
    rc, said = run("--repeat", key)
    assert rc == 0, said
    assert world.calls[1] == world.calls[0]
    assert len(world.lots) == 1
    assert [(r["action"], r["actor"]) for r in world.rows()][-1] == ("credits-granted", "Kim")
    rc, said = run("--repeat", key)
    assert (rc, "is settled (credits-granted)" in said) == (1, True)
    assert "nothing was asked under hand:x" in run("--repeat", "hand:x")[1]


def test_an_unanswered_invoice_line_is_not_given_to_another_company_and_a_refused_one_is(
    world, run
):
    world.lose_answer = True
    assert run("--credits", "1000", *INVOICE)[0] == 1
    assert "belongs to company" in run("--credits", "1000", *INVOICE, company="globex")[1]
    # The server has 1000 under this line, so another amount is refused by it and recorded as such.
    world.lose_answer = False
    rc, said = run("--credits", "900", *INVOICE)
    assert (rc, "KEY_USED" in said) == (1, True)
    assert world.rows()[-1]["action"] == "credits-refused"
    assert run("--credits", "1000", *INVOICE)[0] == 0
    assert len(world.lots) == 1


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
    # And the refunded line is not granted a second time.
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
        held.execute("UPDATE ai_credit_ledger SET credits = 0")
    assert (world.calls, world.rows()) == ([], [])
    assert run("--credits", str(most), *INVOICE)[0] == 0


def test_a_customer_whose_credits_cannot_be_read_stops_a_grant(world, run):
    del world.dbs["account-globex"]
    rc, said = run("--credits", "1", *INVOICE)
    assert rc == 1
    assert "company %s" % cf_inventory.company_id_key(GLOBEX) in said
    assert "globex" not in said
    assert (world.calls, world.rows()) == ([], [])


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


def test_the_verb_is_wired():
    assert cli.main(["credits", "acme"]) == cli.EXIT_USAGE
    assert "enterprise credits <company>" in cli.USAGE
