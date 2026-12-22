"""The live proof that backup maintenance starves no phase on a bench (agent/plans/PLAN-backup-critical-tier.md, box fb72dffd).

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.backup_maintenance_proof --config eu-bench

The registry check `backup-maintenance` (.ci/config/proof-tiers.json `tiers.live.checks`) runs this through `rediacc_ci.ops.live_proof record`, which fills `--config` with the bench's rdc config (`eu-bench`, or `us-bench` and `asia-bench` for a `--region` run); the config names the bench region and nothing else.

WHAT IS READ. The bench D1 `event_log`, read only, by the `wrangler d1 execute` SELECT that `login_bench` already uses, under the `deploy-bench-<region>` profile (the run re-executes under it).

WHAT IS JUDGED, over the last 24 hours and each clause even after an earlier one failed:

  phase runs: for every subscription and every phase of `STORE_PHASES` (private/account/src/services/backup-gc.service.ts), the runs, the longest gap and the time span. A phase is starved when its longest gap passes MAX_PHASE_GAP (three hourly crons: a phase that stops on its budget resumes on the next one), and the span of its records must reach 24 hours.
  audit sweep: the `retention_sweep` events (the 03:00 cron) come at least daily.
  budget and failures: a `backup_maintenance_budget_exceeded` or `backup_maintenance_subscription_failed` event is listed with its phase; a phase that stopped on its budget on every run of the window counts as starved through the run records, a failed phase fails here.

WHAT THE ACCOUNT DOES NOT RECORD YET. A maintenance run that finishes writes no event: the report `runMaintenance` returns is dropped by the cron, and the event log holds only the runs that hit a budget or failed. So no existing read shows a phase's runs, and the phase clause fails until the account writes one system event per subscription visit, `backup_maintenance_run` with `subscriptionId` and `data.phases` (the store phases that ran), from `BackupGcService.runMaintenance`. That is the whole change: the read above already serves it, and no route is needed. The absence of budget and failure events is never read as proof that a phase ran.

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
EVENTS = (RUN_EVENT, BUDGET_EVENT, FAILED_EVENT, SWEEP_EVENT)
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
HOUR = datetime.timedelta(hours=1)
WINDOW = 24 * HOUR
# The read reaches back twice the window, so the run before the window is there to measure the first gap and the span.
READ_BACK = 48 * HOUR
MAX_PHASE_GAP = 3 * HOUR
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


def gaps(times: Sequence[datetime.datetime], now: datetime.datetime) -> tuple[list, object, object]:
    """(the runs inside the window, the longest gap, the span) of `times`: the gaps run from the last run before the window, through the runs in it, to `now`; the span runs from that first run to the last."""
    ordered = sorted(times)
    before = [t for t in ordered if t < now - WINDOW]
    inside = [t for t in ordered if t >= now - WINDOW]
    chain = before[-1:] + inside
    if not chain:
        return inside, None, datetime.timedelta()
    edges = [*chain, now]
    longest = max(b - a for a, b in itertools.pairwise(edges))
    return inside, longest, chain[-1] - chain[0]


def hours(delta: datetime.timedelta) -> str:
    return "%.1f h" % (delta / HOUR)


def judge_phases(events: Sequence[tuple], now: datetime.datetime) -> tuple[list[str], list[str]]:
    """(report lines, failures) of the phase runs."""
    runs: dict[str, dict[str, list[datetime.datetime]]] = {}
    for at, kind, sub, data in events:
        if kind != RUN_EVENT:
            continue
        phases = runs.setdefault(sub, {})
        for phase in data.get("phases") or []:
            phases.setdefault(str(phase), []).append(at)
    if not runs:
        return [], [
            "no run of any phase is recorded: the account writes no `%s` event, so whether a phase was starved cannot be read"
            % RUN_EVENT
        ]
    report: list[str] = []
    failed: list[str] = []
    for sub, phases in sorted(runs.items()):
        for phase in STORE_PHASES:
            inside, longest, span = gaps(phases.get(phase, []), now)
            name = "subscription %s phase %s" % (sub[:8], phase)
            if longest is None:
                failed.append("%s never ran in the window: starved" % name)
                continue
            report.append(
                "%s: %d runs, longest gap %s, span %s"
                % (name, len(inside), hours(longest), hours(span))
            )
            if longest > MAX_PHASE_GAP:
                failed.append(
                    "%s starved: longest gap %s, over %s"
                    % (name, hours(longest), hours(MAX_PHASE_GAP))
                )
            if span < WINDOW:
                failed.append("%s: the records span %s, shorter than 24 h" % (name, hours(span)))
    return report, failed


def judge_sweep(events: Sequence[tuple], now: datetime.datetime) -> tuple[list[str], list[str]]:
    times = [at for at, kind, _, _ in events if kind == SWEEP_EVENT]
    inside, longest, _ = gaps(times, now)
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
