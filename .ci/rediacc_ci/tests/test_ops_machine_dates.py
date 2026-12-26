"""rediacc_ci.ops.machine_dates on a real SQLite file with the columns of the account server: one named test account moves, everything else is refused or untouched."""

from __future__ import annotations

import re
import sqlite3
from typing import TYPE_CHECKING

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import bench_production, machine_dates
from rediacc_ci.ops.free_to_registered import q, sql_literal

if TYPE_CHECKING:
    import pathlib

EMAIL = "lmt+over-plan@rediacc.io"
USER, OTHER_USER = "11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"
SUB, OTHER_SUB = "33333333-3333-4333-8333-333333333333", "44444444-4444-4444-8444-444444444444"
T = "2026-12-23T10:00:00.250Z"
SCHEMA = """
CREATE TABLE users (id text, email text);
CREATE TABLE subscriptions (id text, customer_id text, status text, over_since text, over_notified_at text, over_notices integer);
CREATE TABLE subscription_shards (subscription_id text, shard integer);
CREATE TABLE subscription_activations (id integer PRIMARY KEY, subscription_id text, machine_id text, activated_at text, new_until text, removed_at text, new_notice_at text, licensed_until text, last_seen_at text, chosen_extra integer);
CREATE TABLE machine_count_disputes (id text, subscription_id text, opened_at text, answered_at text, source text);
"""


@pytest.fixture
def db(tmp_path: pathlib.Path):
    path = str(tmp_path / "account.db")
    con = sqlite3.connect(path)
    con.executescript(SCHEMA)
    for user, email, sub in ((USER, EMAIL, SUB), (OTHER_USER, "shop@example.com", OTHER_SUB)):
        con.execute("INSERT INTO users VALUES (?, ?)", (user, email))
        con.execute("INSERT INTO subscriptions VALUES (?, ?, 'active', ?, NULL, 1)", (sub, user, T))
        con.execute(
            "INSERT INTO subscription_activations (subscription_id, machine_id, activated_at, new_until, licensed_until, last_seen_at, chosen_extra) VALUES (?, ?, ?, ?, ?, ?, 0)",
            (sub, "machine-" + sub[:4], T, "2026-12-30T10:00:00.250Z", T, T),
        )
        con.execute(
            "INSERT INTO machine_count_disputes VALUES (?, ?, ?, NULL, 'portal')", (sub, sub, T)
        )
    con.commit()
    con.close()
    return path


def write(path: str, sql: str) -> None:
    machine_dates.sqlite_rows(path)(sql)


def dates(path: str, sub: str) -> dict:
    return {
        k[2]: v for k, v in machine_dates.snapshot(machine_dates.sqlite_rows(path), sub).items()
    }


def run(path: str, *args: str) -> int:
    return machine_dates.main(list(args), machine_dates.sqlite_rows(path), lambda _argv: None)


def test_moves_the_dates_of_the_named_account_and_of_no_other(db: str) -> None:
    others = dates(db, OTHER_SUB)
    assert run(db, "--email", EMAIL, "--days", "7", "--write") == 0
    got = dates(db, SUB)
    earlier = "2026-12-16T10:00:00.250Z"
    assert (got["activated_at"], got["new_until"]) == (earlier, T)
    assert (got["over_since"], got["opened_at"]) == (earlier, earlier)
    assert (got["removed_at"], got["over_notified_at"], got["answered_at"]) == (None, None, None)
    # A machine that runs keeps renewing, so what its licenses last for does not move.
    assert (got["licensed_until"], got["last_seen_at"], got["over_notices"]) == (T, T, 1)
    assert dates(db, OTHER_SUB) == others


def test_a_dry_run_changes_nothing(db: str, capsys: pytest.CaptureFixture[str]) -> None:
    before = dates(db, SUB)
    assert run(db, "--email", EMAIL, "--days", "7") == 0
    assert dates(db, SUB) == before
    assert "dry run, nothing changed" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("email", "days"),
    [
        ("shop@example.com", "7"),
        ("shop@rediacc.io", "7"),
        ("lmt+x@rediacc.io.example.com", "7"),
        ("lmt+x@example.com", "7"),
        ("a-lmt+x@rediacc.io", "7"),
        ("lmt+%@rediacc.io", "7"),
        (EMAIL, "0"),
        (EMAIL, "-7"),
        (EMAIL, "61"),
    ],
)
def test_refuses_any_other_address_or_length_before_it_asks_for_a_secret(
    db: str, email: str, days: str
) -> None:
    asked: list[object] = []
    code = machine_dates.main(
        ["--email", email, "--days=" + days, "--write"],
        machine_dates.sqlite_rows(db),
        asked.append,
    )
    assert (code, asked) == (2, [])


@pytest.mark.parametrize(
    ("change", "says"),
    [
        (q("DELETE FROM users WHERE id = $u", u=sql_literal(USER)), "0 accounts"),
        (q("INSERT INTO users VALUES ('x', $e)", e=sql_literal(EMAIL)), "2 accounts"),
        (q("DELETE FROM subscriptions WHERE id = $s", s=sql_literal(SUB)), "0 subscriptions"),
        (q("UPDATE subscriptions SET customer_id = $u", u=sql_literal(USER)), "2 subscriptions"),
        (q("INSERT INTO subscription_shards VALUES ($s, 1)", s=sql_literal(SUB)), "database 1"),
        ("DELETE FROM subscription_activations", "no machine"),
    ],
)
def test_refuses_an_account_that_is_not_clearly_the_one(
    db: str, change: str, says: str, capsys: pytest.CaptureFixture[str]
) -> None:
    write(db, change)
    before = dates(db, SUB)
    assert run(db, "--email", EMAIL, "--days", "7", "--write") == 1
    assert says in capsys.readouterr().err
    assert dates(db, SUB) == before


def test_refuses_a_subscription_declared_as_production(
    db: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    seen: list[list[str]] = []

    def refuse(ids: list[str]) -> None:
        seen.append(ids)
        raise bench_production.ProductionRefusalError("declared")

    monkeypatch.setattr(bench_production, "refuse_ids", refuse)
    before = dates(db, SUB)
    assert run(db, "--email", EMAIL, "--days", "7", "--write") == 1
    assert (seen, dates(db, SUB)) == ([[SUB]], before)


def test_a_move_that_did_not_arrive_is_a_failure(db: str) -> None:
    real = machine_dates.sqlite_rows(db)

    def lossy(sql: str) -> list[dict]:
        return [] if sql.startswith("UPDATE subscriptions") else real(sql)

    with pytest.raises(machine_dates.RefusalError, match="over_since"):
        machine_dates.age(lossy, SUB, 7)


@pytest.mark.parametrize("bad", ["' OR 1=1 --", "", "x"])
def test_a_subscription_id_that_is_none_is_refused(bad: str) -> None:
    with pytest.raises(machine_dates.RefusalError, match="not a UUID"):
        machine_dates.age_sql(bad, 7)


def test_every_column_exists_in_the_account_server() -> None:
    schema = (paths.repo_root() / "private/account/src/db/schema.ts").read_text(encoding="utf-8")
    for table, owner, key, moved, fixed in machine_dates.TABLES:
        start = re.search(r"sqliteTable\(\s*'%s'" % table, schema)
        assert start, table
        following = schema.find("sqliteTable(", start.end())
        body = schema[start.end() : following]
        for column in {owner, key, *moved, *fixed}:
            assert "'%s'" % column in body, (table, column)


def test_every_millisecond_of_a_time_stays(tmp_path: pathlib.Path) -> None:
    con = sqlite3.connect(tmp_path / "t.db")
    con.execute("CREATE TABLE subscriptions (id text, over_since text, over_notified_at text)")
    times = ["2026-03-01T23:59:59.%03dZ" % ms for ms in range(1000)]
    con.executemany("INSERT INTO subscriptions VALUES (?, ?, NULL)", [(SUB, t) for t in times])
    con.execute(machine_dates.age_sql(SUB, 1)[1])
    got = [row[0] for row in con.execute("SELECT over_since FROM subscriptions ORDER BY rowid")]
    con.close()
    assert got == [t.replace("03-01", "02-28") for t in times]


def test_the_account_is_checked_again_where_it_is_looked_up(db: str) -> None:
    with pytest.raises(machine_dates.RefusalError, match="not a test account"):
        machine_dates.find_subscription(machine_dates.sqlite_rows(db), "shop@example.com")
