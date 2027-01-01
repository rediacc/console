"""Make the machines of ONE test account on bench older, so that day 7, 23 and 30 of the machine rule can be seen without waiting (PLAN-license-machines.md LM12).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.machine_dates --email lmt+<name>@rediacc.io --days <1..60> [--write]

A dry run is the default: it prints the dates as they are and as they would be. With `--write` it changes them, reads them back, and exits 0 only when every date moved by exactly the days asked for and nothing else changed.

WHAT MOVES. The dates the server works the rule out from: when a machine was added, the end of its free days, when it was removed, when its owner was told; since when the account is over its number and when the first mail about it went out; when a dispute was opened and answered. `licensed_until` and `last_seen_at` stay, because a machine that keeps running keeps renewing. No mail is sent and no notice counted: the server does that itself in its hourly pass. So go in steps and let the pass run between them. Moving 30 days at once skips the reminder of day 23, and without it the 30 days do not end.

WHAT IT REFUSES, each before any write:

  - an address that is not `lmt+<name>@rediacc.io`. No customer can have one: the domain is ours, and a person's account has no such name;
  - any server but bench. There is no option for one: the database is the bench one of `deploy_bench`;
  - an address with no account, or with more than one; an account with no subscription, or with more than one;
  - a subscription declared in .ci/config/bench-production.json, or one on another database than the one read here;
  - an account without a machine.

`age` works on any database it is given a reader for: the license drill and the on-premise suite use it on the database of their own test server, with their own account.
"""

from __future__ import annotations

import argparse
import contextlib
import os
import re
import sqlite3
import subprocess
import sys
from datetime import datetime, timedelta
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.ops import bench_production, deploy_bench
from rediacc_ci.ops.free_to_registered import UUID, Rows, q, sql_literal
from rediacc_ci.well_known import INFRA_DOMAIN

if TYPE_CHECKING:
    from collections.abc import Callable, Sequence

SELF = "rediacc_ci.ops.machine_dates"
PROFILE = "deploy-bench-eu"
ADDRESS = re.compile(r"lmt\+[a-z0-9][a-z0-9-]{0,40}@" + re.escape(INFRA_DOMAIN))
MAX_DAYS = 60

# (table, the column that names the subscription, the key, the dates that move, what must stay)
TABLES = (
    (
        "subscription_activations",
        "subscription_id",
        "machine_id",
        ("activated_at", "new_until", "removed_at", "new_notice_at"),
        ("licensed_until", "last_seen_at", "chosen_extra"),
    ),
    ("subscriptions", "id", "id", ("over_since", "over_notified_at"), ("over_notices", "status")),
    ("machine_count_disputes", "subscription_id", "id", ("opened_at", "answered_at"), ("source",)),
)
Snapshot = dict[tuple[str, str, str], object]


class RefusalError(Exception):
    """The request is refused; nothing was written."""


def sqlite_rows(path: str) -> Rows:
    """A reader and writer of a local test server's database file, one statement per call."""

    def rows(sql: str) -> list[dict]:
        with contextlib.closing(sqlite3.connect(path, timeout=30)) as db, db:
            db.row_factory = sqlite3.Row
            return [dict(row) for row in db.execute(sql).fetchall()]

    return rows


def _subscription(subscription_id: str) -> str:
    if not UUID.match(subscription_id):
        raise RefusalError("the subscription id %r is not a UUID" % subscription_id)
    return sql_literal(subscription_id)


def snapshot(rows: Rows, subscription_id: str) -> Snapshot:
    """Every value `age` moves or must leave alone, by table, row and column."""
    sub = _subscription(subscription_id)
    found: Snapshot = {}
    for table, owner, key, dates, fixed in TABLES:
        sql = q(
            "SELECT $columns FROM $table WHERE $owner = $sub",
            columns=", ".join(dict.fromkeys((key, *dates, *fixed))),
            table=table,
            owner=owner,
            sub=sub,
        )
        for row in rows(sql):
            for column in (*dates, *fixed):
                found[(table, str(row[key]), column)] = row[column]
    return found


def age_sql(subscription_id: str, days: int) -> list[str]:
    """One UPDATE per table, each bound to the one subscription. Only whole days move, so the time of day is kept as it is written; an empty date stays empty."""
    if isinstance(days, bool) or not isinstance(days, int) or not 1 <= days <= MAX_DAYS:
        raise RefusalError("days must be a whole number from 1 to %d" % MAX_DAYS)
    sub = _subscription(subscription_id)
    return [
        q(
            "UPDATE $table SET $moves WHERE $owner = $sub",
            table=table,
            moves=", ".join(
                "%s = date(%s, '-%d days') || substr(%s, 11)" % (c, c, days, c) for c in dates
            ),
            owner=owner,
            sub=sub,
        )
        for table, owner, _key, dates, _fixed in TABLES
    ]


def expected(before: Snapshot, days: int) -> Snapshot:
    """`before` with every date that moves `days` earlier."""
    moving = {(table, column) for table, _o, _k, dates, _f in TABLES for column in dates}
    return {
        key: _earlier(value, days) if (key[0], key[2]) in moving and value is not None else value
        for key, value in before.items()
    }


def _earlier(value: object, days: int) -> str:
    moment = datetime.fromisoformat(str(value)) - timedelta(days=days)
    return moment.strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (moment.microsecond // 1000)


def age(rows: Rows, subscription_id: str, days: int) -> None:
    """Make the subscription's machines `days` older; RefusalError when the dates are not exactly those afterwards."""
    statements = age_sql(subscription_id, days)
    want = expected(snapshot(rows, subscription_id), days)
    for sql in statements:
        rows(sql)
    got = snapshot(rows, subscription_id)
    wrong = sorted(str(key) for key in want.keys() | got.keys() if want.get(key) != got.get(key))
    if wrong:
        raise RefusalError(
            "%d value(s) are not what the move should have left: %s"
            % (len(wrong), ", ".join(wrong[:5]))
        )


def find_subscription(rows: Rows, email: str) -> str:
    """The subscription of the one test account `email`, or RefusalError."""
    if not ADDRESS.fullmatch(email):
        raise RefusalError(
            "%s is not a test account of this tool: its address must be lmt+<name>@%s"
            % (email, INFRA_DOMAIN)
        )
    users = rows(q("SELECT id FROM users WHERE email = $e", e=sql_literal(email)))
    if len(users) != 1:
        raise RefusalError("%d accounts have the address %s, want exactly 1" % (len(users), email))
    owner = sql_literal(str(users[0]["id"]))
    subs = rows(q("SELECT id FROM subscriptions WHERE customer_id = $u", u=owner))
    if len(subs) != 1:
        raise RefusalError("%s has %d subscriptions, want exactly 1" % (email, len(subs)))
    subscription_id = str(subs[0]["id"])
    sub = _subscription(subscription_id)
    bench_production.refuse_ids([subscription_id])
    shard = rows(q("SELECT shard FROM subscription_shards WHERE subscription_id = $s", s=sub))
    if shard and str(shard[0].get("shard") or "0") != "0":
        raise RefusalError(
            "the subscription lives on database %s, not on the one read here" % shard[0]["shard"]
        )
    if not rows(
        q("SELECT id FROM subscription_activations WHERE subscription_id = $s LIMIT 1", s=sub)
    ):
        raise RefusalError("%s has no machine whose dates could move" % email)
    return subscription_id


def run(email: str, days: int, write: bool, rows: Rows, say: Callable[[str], None] = print) -> None:
    subscription_id = find_subscription(rows, email)
    age_sql(subscription_id, days)
    before = snapshot(rows, subscription_id)
    after = expected(before, days)
    say("%s, subscription %s, %d day(s) older:" % (email, subscription_id, days))
    for key, value in before.items():
        if after[key] != value:
            say("  %s %s %s: %s -> %s" % (key[0], key[1][:12], key[2], value, after[key]))
    if not write:
        say("dry run, nothing changed; add --write to move the dates")
        return
    age(rows, subscription_id, days)
    say("moved and read back. The notices follow with the server's next hourly pass.")


def _reexec_under_profile(argv: Sequence[str]) -> int | None:
    if PROFILE in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(","):
        return None
    env = dict(os.environ)
    ci = str(paths.repo_root() / ".ci")
    env["PYTHONPATH"] = ci + (os.pathsep + env["PYTHONPATH"] if env.get("PYTHONPATH") else "")
    exe = sys.executable
    wrapped = [exe, "-m", "rediacc_ci.core.bws_env", "exec", "--profile", PROFILE, "--"]
    return subprocess.run([*wrapped, exe, "-m", SELF, *argv], env=env, check=False).returncode


def main(
    argv: Sequence[str] | None = None,
    rows: Rows = deploy_bench._d1_rows,
    reexec: Callable[[Sequence[str]], int | None] = _reexec_under_profile,
) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    parser = argparse.ArgumentParser(prog=SELF, description=(__doc__ or "").split("\n", 1)[0])
    parser.add_argument("--email", required=True)
    parser.add_argument("--days", required=True, type=int)
    parser.add_argument("--write", action="store_true")
    opts = parser.parse_args(args)
    if not ADDRESS.fullmatch(opts.email) or not 1 <= opts.days <= MAX_DAYS:
        # Refused before any secret is fetched.
        print(
            "refused: --email must be lmt+<name>@%s and --days 1 to %d" % (INFRA_DOMAIN, MAX_DAYS),
            file=sys.stderr,
        )
        return 2
    code = reexec(args)
    if code is not None:
        return code
    try:
        run(opts.email, opts.days, opts.write, rows)
    except (
        RefusalError,
        bench_production.ProductionRefusalError,
        deploy_bench.SeedError,
    ) as exc:
        print("refused: %s" % exc, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
