"""The live proof that backup maintenance starves no phase on a bench (agent/plans/PLAN-backup-critical-tier.md, box fb72dffd).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.backup_maintenance_proof --config eu-bench

The registry check `backup-maintenance` (.ci/config/proof-tiers.json `tiers.live.checks`) runs this through `rediacc_ci.ops.live_proof record`, which fills `--config` with the bench's rdc config (`eu-bench`, or `us-bench` and `asia-bench` for a `--region` run); the config names the bench region and nothing else.

WHAT IS READ. The bench D1 `event_log`, read only, by the `wrangler d1 execute` SELECT that `login_bench` already uses, under the `deploy-bench-<region>` profile (the run re-executes under it).

WHAT IS JUDGED, over the last 24 hours and each clause even after an earlier one failed:

  phase turns: for every subscription, store and phase of `STORE_PHASES` (private/account/src/services/backup-gc.service.ts), the turns, the longest gap and, for the store, the span of its visits. A turn is a visit that reached the phase: it ran, or it found nothing due. A phase is starved when the gap between two turns passes MAX_PHASE_GAP.
  runs: every phase ran for at least one subscription in the read, so a phase that is only ever not due proves nothing.
  deleted: a subscription with a `backup_data_deleted` event after its last turn is listed and not judged.
  span: at least one subscription's visits span 24 hours. A younger one is judged on its gaps and reported.
  audit sweep: the `retention_sweep` events (the 03:00 cron) come at least daily.
  budget and failures: a `backup_maintenance_budget_exceeded` or `backup_maintenance_subscription_failed` event is listed with its phase; a failed phase fails here.

THE RECORD. `BackupGcService.recordVisits` keeps one `backup_maintenance_run` system event per subscription, store and UTC day, and each later visit of the day updates it in place: `data.day`, `data.visits` and `data.phases.<phase>.<turn>` as minutes of that day, where the turn is `ran`, `notDue`, `budget` (refused before its first store call), `failed` or `unreached`. Turns closer than 15 minutes are kept once. A run that did not reach a subscription writes nothing for it, which the gap shows. The row's timestamp is that of the day's first visit, so the read reaches back three windows.

Exit 0: every clause held. 1: a clause failed (all are listed) or the read failed. 2: a refusal before anything ran.
"""

from __future__ import annotations

import datetime
import itertools
import json
import os
import subprocess
import sys
from collections.abc import Callable, Mapping, Sequence

from rediacc_ci import log
from rediacc_ci.ops import bench_preflight, login_bench
from rediacc_ci.ops.login_bench import LoginError

SELF = "rediacc_ci.ops.backup_maintenance_proof"
ARGC = 2
RUN_EVENT = "backup_maintenance_run"
BUDGET_EVENT = "backup_maintenance_budget_exceeded"
FAILED_EVENT = "backup_maintenance_subscription_failed"
SWEEP_EVENT = "retention_sweep"
# deleteSubscriptionBackups: the tenant leaves the visit list, so its records stop for good.
DELETED_EVENT = "backup_data_deleted"
EVENTS = (RUN_EVENT, BUDGET_EVENT, FAILED_EVENT, SWEEP_EVENT, DELETED_EVENT)
# backup-gc.service.ts STORE_PHASES, held equal by the test of this module.
STORE_PHASES = (
    "orphan-expiry",
    "retention-policy",
    "chunk-gc",
    "orphan-manifests",
    "verify-heads",
    "verify-sample",
    "verify-reconcile",
)
# backup-gc.service.ts PhaseTurn, held equal by the test of this module.
SERVED = ("ran", "notDue")
UNSERVED = ("budget", "failed", "unreached")
HOUR = datetime.timedelta(hours=1)
MINUTE = datetime.timedelta(minutes=1)
WINDOW = 24 * HOUR
# A day row is stamped with its first visit, so the day holding the window's start is up to two windows old.
READ_BACK = 72 * HOUR
# No plan states a figure beyond "no phase starved over 24 hours", so this one is derived from the code.
# The sweep cron is hourly (cloudflare.ts BACKUP_SWEEP_CRON) and a visit offers every phase a turn in one fixed order: a phase that spends its share stops and the next one starts, nothing rotates.
# One missed turn is by design: a failed phase starts the next visit past itself, and a run out of its 800 store calls or 5 minutes leaves a subscription to the next run. That is a 2 h gap, plus cron delay and the run's own 5 minutes.
# Two missed visits in a row (3 h) happen only when something keeps refusing the phase.
MAX_PHASE_GAP = 2.5 * HOUR
# The daily cron, with an hour of slack.
MAX_SWEEP_GAP = 25 * HOUR
ROW_LIMIT = 10000
SELECT_EVENTS = (
    "SELECT timestamp, type, subscription_id, data FROM event_log "
    "WHERE type IN (@NAMES@) AND timestamp >= '@SINCE@' ORDER BY timestamp DESC LIMIT @LIMIT@"
)

Query = Callable[[str], list[dict]]


class ProofError(RuntimeError):
    """A refused step; `rc` is the exit status."""

    def __init__(self, message: str, rc: int = 1) -> None:
        super().__init__(message)
        self.rc = rc


def parse_time(value: object) -> datetime.datetime:
    stamp = datetime.datetime.fromisoformat(str(value))
    return stamp if stamp.tzinfo else stamp.replace(tzinfo=datetime.UTC)


def stamp(moment: datetime.datetime) -> str:
    return moment.astimezone(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def sql_for(now: datetime.datetime) -> str:
    """One SELECT over fixed event names and a timestamp this module formats; nothing from outside goes into it."""
    names = ", ".join("'%s'" % n for n in EVENTS)
    return (
        SELECT_EVENTS.replace("@NAMES@", names)
        .replace("@SINCE@", stamp(now - READ_BACK))
        .replace("@LIMIT@", str(ROW_LIMIT))
    )


def decode(rows: Sequence[Mapping[str, object]]) -> list[tuple[datetime.datetime, str, str, dict]]:
    out = []
    for row in rows:
        data = row.get("data")
        if isinstance(data, str):
            data = json.loads(data)
        out.append(
            (
                parse_time(row["timestamp"]),
                str(row["type"]),
                str(row.get("subscription_id") or ""),
                data if isinstance(data, dict) else {},
            )
        )
    return out


def gaps(
    times: Sequence[datetime.datetime],
    now: datetime.datetime,
    since: datetime.datetime | None = None,
) -> tuple[list, datetime.timedelta | None]:
    """(the times inside the window, the longest gap) of `times`: the gaps run from the last one before the window, or from `since` when there is none, through those in the window, to `now`."""
    ordered = sorted(times)
    before = [t for t in ordered if t < now - WINDOW]
    inside = [t for t in ordered if t >= now - WINDOW]
    start = before[-1:] or ([max(since, now - WINDOW)] if since else [])
    chain = start + inside
    if not chain:
        return inside, None
    edges = [*chain, now]
    return inside, max(b - a for a, b in itertools.pairwise(edges))


def hours(delta: datetime.timedelta) -> str:
    return "%.1f h" % (delta / HOUR)


def turn_times(
    events: Sequence[tuple], now: datetime.datetime
) -> dict[tuple[str, str], dict[tuple[str, str], list[datetime.datetime]]]:
    """(subscription, store) -> (phase, turn) -> the instants of the day rows, up to `now`."""
    out: dict[tuple[str, str], dict[tuple[str, str], list[datetime.datetime]]] = {}
    for _, kind, sub, data in events:
        if kind != RUN_EVENT:
            continue
        day = parse_time(data["day"])
        store = out.setdefault((sub, str(data.get("storeId") or "home")), {})
        for phase, turns in data["phases"].items():
            for turn, minutes in turns.items():
                instants = (day + datetime.timedelta(minutes=m) for m in minutes)
                store.setdefault((str(phase), str(turn)), []).extend(
                    t for t in instants if t <= now
                )
    return out


def judge_phases(events: Sequence[tuple], now: datetime.datetime) -> tuple[list[str], list[str]]:
    """(report lines, failures) of the phase turns."""
    stores = turn_times(events, now)
    if not any(times for turns in stores.values() for times in turns.values()):
        return [], [
            "no run of any phase is recorded: no `%s` event, so whether a phase was starved cannot be read"
            % RUN_EVENT
        ]
    report: list[str] = []
    failed: list[str] = []
    spans: list[datetime.timedelta] = []
    ran: set[str] = set()
    deleted = {sub: at for at, kind, sub, _ in events if kind == DELETED_EVENT}
    for (sub, store), turns in sorted(stores.items()):
        visits = sorted(t for times in turns.values() for t in times)
        if not visits:
            continue
        owner = "subscription %s store %s" % (sub[:8], store)
        # A minute of slack: a turn is recorded to the minute, the deletion to the second.
        if sub in deleted and deleted[sub] >= visits[-1] - MINUTE:
            report.append(
                "%s: backup data deleted at %s, not judged" % (owner, stamp(deleted[sub]))
            )
            continue
        spans.append(visits[-1] - visits[0])
        report.append("%s: visits span %s" % (owner, hours(spans[-1])))
        for phase in STORE_PHASES:
            count = {
                turn: sum(1 for t in turns.get((phase, turn), []) if t >= now - WINDOW)
                for turn in (*SERVED, *UNSERVED)
            }
            if turns.get((phase, "ran")):
                ran.add(phase)
            served = [t for turn in SERVED for t in turns.get((phase, turn), [])]
            name = "%s phase %s" % (owner, phase)
            if not served:
                failed.append("%s never had a turn: starved" % name)
                continue
            _, longest = gaps(served, now, since=visits[0])
            if longest is None:
                failed.append("%s: no gap could be measured over its turns" % name)
                continue
            report.append(
                "%s: %d ran, %d not due, %d refused, %d failed, %d unreached, longest gap %s"
                % (
                    name,
                    count["ran"],
                    count["notDue"],
                    count["budget"],
                    count["failed"],
                    count["unreached"],
                    hours(longest),
                )
            )
            if longest > MAX_PHASE_GAP:
                failed.append(
                    "%s starved: longest gap %s, over %s"
                    % (name, hours(longest), hours(MAX_PHASE_GAP))
                )
    failed += [
        "phase %s ran for no subscription in the read" % phase
        for phase in STORE_PHASES
        if phase not in ran
    ]
    if spans and max(spans) < WINDOW:
        failed.append("no subscription's visits span 24 h: the longest is %s" % hours(max(spans)))
    return report, failed


def judge_sweep(events: Sequence[tuple], now: datetime.datetime) -> tuple[list[str], list[str]]:
    times = [at for at, kind, _, _ in events if kind == SWEEP_EVENT]
    inside, longest = gaps(times, now)
    if longest is None:
        return [], ["the audit sweep (retention_sweep) is not recorded at all"]
    line = "audit sweep: %d runs in the window, longest gap %s" % (len(inside), hours(longest))
    if not inside or longest > MAX_SWEEP_GAP:
        return [line], ["the audit sweep did not run daily: longest gap %s" % hours(longest)]
    return [line], []


def judge_events(events: Sequence[tuple], now: datetime.datetime) -> tuple[list[str], list[str]]:
    report: list[str] = []
    failed: list[str] = []
    for at, kind, sub, data in sorted(events, key=lambda e: e[0]):
        if at < now - WINDOW or kind not in (BUDGET_EVENT, FAILED_EVENT):
            continue
        line = "%s subscription %s phase %s" % (stamp(at), sub[:8], data.get("phase"))
        if kind == FAILED_EVENT:
            failed.append("%s failed" % line)
        else:
            report.append("%s stopped on its budget" % line)
    return report, failed


def judge(
    rows: Sequence[Mapping[str, object]], now: datetime.datetime
) -> tuple[list[str], list[str]]:
    events = decode(rows)
    report = ["read window %s to %s" % (stamp(now - WINDOW), stamp(now))]
    failed: list[str] = []
    if len(rows) >= ROW_LIMIT:
        failed.append("the read returned %d rows, its limit: the oldest are cut off" % len(rows))
    for part in (judge_phases, judge_sweep, judge_events):
        lines, bad = part(events, now)
        report += lines
        failed += bad
    return report, failed


# ── entry ────────────────────────────────────────────────────────────────


def parse_args(argv: Sequence[str]) -> str:
    args = list(argv)
    if len(args) != ARGC or args[0] != "--config":
        raise ProofError("usage: backup_maintenance_proof --config <bench config>", rc=2)
    by_config = {config: region for region, config in login_bench.REGION_CONFIGS.items()}
    region = by_config.get(args[1])
    if region is None:
        raise ProofError(
            "%s names no bench config (one of %s)" % (args[1], ", ".join(sorted(by_config))), rc=2
        )
    return region


def _reexec(argv: Sequence[str], region: str) -> int | None:
    """This entry point under REGION's deploy profile, which holds the D1 credentials; None when it is already bound."""
    bound = [p for p in (os.environ.get("REDIACC_BWS_PROFILES") or "").split(",") if p]
    role = login_bench.D1_PROFILE_ROLE
    foreign = bench_preflight.foreign_profiles(role, region, bound)
    if foreign:
        raise ProofError(
            "backup_maintenance_proof for %s refuses to run under %s: another bench's credentials"
            % (region, ", ".join(foreign)),
            rc=2,
        )
    profile = bench_preflight.profile_for(role, region)
    if profile in bound:
        return None
    command = [sys.executable, "-m", "rediacc_ci.core.bws_env", "exec", "--profile", profile]
    return subprocess.run(
        [*command, "--", sys.executable, "-m", SELF, *argv],
        env=login_bench._with_ci_path(os.environ),
        check=False,
    ).returncode


def bench_query(region: str) -> Query:
    target = login_bench.target_for(region)
    return lambda sql: login_bench._d1_rows(sql, target)


def main(
    argv: Sequence[str] | None = None,
    query: Query | None = None,
    now: datetime.datetime | None = None,
) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if args and args[0] in ("-h", "--help"):
        print((__doc__ or "").strip())
        return 0
    try:
        region = parse_args(args)
        if query is None:
            rebound = _reexec(args, region)
            if rebound is not None:
                return rebound
            query = bench_query(region)
        moment = now or datetime.datetime.now(datetime.UTC)
        report, failed = judge(query(sql_for(moment)), moment)
    except (ProofError, LoginError) as exc:
        log.error(str(exc))
        return exc.rc
    for line in report:
        log.step(line)
    if failed:
        log.error("backup-maintenance proof failed (%d):" % len(failed))
        for line in failed:
            log.error("  %s" % line)
        return 1
    log.success("backup-maintenance proof held on the %s bench" % region)
    return 0


if __name__ == "__main__":
    sys.exit(main())
