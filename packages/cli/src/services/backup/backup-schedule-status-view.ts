/**
 * The `backup status` table: per unit, scheduled or not, last run and result, next run and a
 * missed-run verdict, rendered from the `systemctl show` text a `backup-status` job returned (split
 * out of backup-schedule.ts, which re-exports `renderBackupScheduleStatus`).
 */

import { BACKUP_DEFAULTS } from '@rediacc/shared/config';
import { getOutputFormat } from '../../utils/errors.js';
import { sayBackupStatus, sayNoStrategy } from '../core/found-problems.js';
import { outputService } from '../core/output.js';
import {
  buildScheduleStatusRows,
  type ExpectedScheduleUnit,
  parseFoldedSystemctlShow,
  type ScheduleStatusRow,
  scheduleStatusExitCode,
} from './backup-schedule-status.js';
import { expandStatusRows, type StatusTargets } from './backup-store-pick.js';

/**
 * `backup status` render: per unit, scheduled or not, last run and result, next run, and a missed-run verdict, from
 * the `systemctl show` text a `backup-status` job returned. Prints the table and sets exit code 2 when any unit could
 * not be read, else 1 when any unit is unscheduled or missed a run ({@link scheduleStatusExitCode}).
 */
export function renderBackupScheduleStatus(
  machineName: string,
  expected: ExpectedScheduleUnit[],
  showOutput: string,
  targets?: StatusTargets
): ScheduleStatusRow[] {
  const unreadCause = showOutput.trim() === '' ? 'the read returned no output' : undefined;
  const rows = buildScheduleStatusRows(
    expected,
    parseFoldedSystemctlShow(showOutput),
    Date.now(),
    unreadCause
  );
  if (rows.length === 0) {
    outputService.warn(
      `No backup strategy is bound to ${machineName}, so this config schedules nothing there. Bind one with: rdc backup strategy bind <name> -m ${machineName}. Timers of a strategy that was bound before run on until: rdc backup schedule -m ${machineName}`
    );
    sayNoStrategy(machineName);
    if (getOutputFormat() !== 'table') outputService.print([], getOutputFormat());
    return rows;
  }
  // Set before the rows print, so a JSON envelope carrying them says success:false.
  const stopped = stoppedIn(rows, targets);
  const timers = sayWhatTimersLeaveOut(machineName, rows, targets);
  const code = Math.max(scheduleStatusExitCode(rows), timers, stopped.length > 0 ? 1 : 0);
  sayBackupStatus(code, {
    unreadUnits: rows.some((r) => r.unread),
    unreadTimers: timers === 2,
    notScheduled: rows.some((r) => !r.scheduled),
    missed: rows.some((r) => r.missed),
    stopped: stopped.length > 0,
    leftOut: (targets?.leftOut ?? []).length > 0,
  });
  // One row per destination store of each unit's strategy: the store, its newest snapshot, last verify and clean-up state ride beside the unit's own columns.
  outputService.print(
    expandStatusRows(
      rows.map((r) => ({
        strategy: r.strategy,
        unit: r.unit,
        status: statusLabel(r),
        lastRun: r.lastRun,
        result: r.result,
        nextRun: r.nextRun,
        missed: r.missed ? (r.reason ?? BACKUP_DEFAULTS.MISSED_REASON_FALLBACK) : '-',
      })),
      targets
    ),
    getOutputFormat()
  );
  if (stopped.length > 0) {
    outputService.warn(
      `The backup of ${stopped.join(', ')} has stopped, whatever the newest snapshot in the table is: that is of any repository its schedule covers on ${machineName}`
    );
  }
  sayWhatIsOptional(machineName, targets);
  sayWhatIsMissing(machineName, withoutBackup(rows, targets), targets?.doubt);
  const unread = rows.filter((r) => r.unread);
  if (unread.length > 0) {
    outputService.error(
      `Could not read the backup schedule status of ${unread.length} unit(s) on ${machineName}${unread[0].reason ? `: ${unread[0].reason}` : ''}. This is not a verdict that no timer exists.`
    );
  }
  return rows;
}

/**
 * Apps that the config schedules and the timers do not back up, said before the table so that a JSON answer has it in
 * `warnings`. Answers the exit code: 1 for such an app, 2 when nobody can tell.
 */
function sayWhatTimersLeaveOut(
  machineName: string,
  rows: ScheduleStatusRow[],
  targets: StatusTargets | undefined
): number {
  const { leftOut = [], timersUnread } = targets ?? {};
  // A unit without a timer has its own row that says so.
  const unseen = rows.filter((r) => r.scheduled && targets?.unseen?.includes(r.unit));
  if (leftOut.length > 0) {
    const names = leftOut.map(({ name, strategy }) => `"${name}" (${strategy})`).join(', ');
    outputService.warn(
      `NOT BACKED UP: ${names}. This config schedules it, and the timers on ${machineName} leave it out. That happens when a fork became an original. Run: rdc backup schedule -m ${machineName}`
    );
  }
  const unknown =
    timersUnread ??
    (unseen.length > 0 ? `no command of ${unseen.map((r) => r.unit).join(', ')}` : undefined);
  if (unknown !== undefined) {
    outputService.warn(
      `What the backup timers on ${machineName} cover could not be read: ${unknown}. An app that they leave out would not be shown here`
    );
    return 2;
  }
  return leftOut.length > 0 ? 1 : 0;
}

/** Forks that no schedule covers, which is no finding, and those that the timers of an older schedule still back up. */
function sayWhatIsOptional(machineName: string, targets: StatusTargets | undefined): void {
  const list = (names: string[]) => names.map((name) => `"${name}"`).join(', ');
  const { olderSchedule = [], optional = [] } = targets ?? {};
  if (olderSchedule.length > 0) {
    outputService.warn(
      `The timers on ${machineName} still back up forks that this config leaves out: ${list(olderSchedule)}. Run \`rdc backup schedule -m ${machineName}\` once after the update. It takes the forks out, and says how to keep them`
    );
  }
  if (optional.length > 0) {
    outputService.info(`Not scheduled (fork, optional): ${list(optional)}`);
  }
}

/** Said each time, and no error: a schedule may leave a repository out on purpose. */
function sayWhatIsMissing(
  machineName: string,
  none: string[],
  doubt: StatusTargets['doubt']
): void {
  if (none.length > 0) {
    outputService.warn(
      `NO BACKUP of its own from ${machineName}: ${none.join(', ')}. The exit code does not count this, because a schedule may leave a repository out on purpose`
    );
  }
  if (doubt === 'machine-unknown') {
    outputService.warn(
      `The config does not know the machine code of ${machineName} yet, so backups of the same repositories from another machine count here too, and can hide one that has stopped. The config gets the code by itself with the next license for ${machineName}. Until then see "Backup Coverage" in: rdc machine status ${machineName}`
    );
  }
  if (doubt === 'unreadable') {
    outputService.warn(
      `The account server does not say what is stored, so nobody can tell here whether a backup has stopped. See "Backup Coverage" in: rdc machine status ${machineName}`
    );
  }
}

const quoted = (names: string[] | undefined, store: string): string[] =>
  (names ?? []).map((name) => `"${name}" (${store})`);

/**
 * What has stopped in the stores a unit writes to, of the repositories it covers. A repository that was given to another store is overdue
 * for ever in the one it left, and nothing is wrong. A ticket of an older rdc does not say what a unit covers: then it is any of the machine.
 */
function stoppedIn(rows: ScheduleStatusRow[], targets: StatusTargets | undefined): string[] {
  const names = rows.flatMap((row) => {
    const here = targets?.units?.[row.unit] ?? targets?.stores;
    const stores = targets?.byStrategy[row.strategy] ?? [];
    return stores.flatMap((store) => quoted(here?.[store]?.stopped, store));
  });
  return [...new Set(names)];
}

/** What has no backup at all in one of the stores: of any repository of the machine, for one that no unit covers is the worst case. */
function withoutBackup(rows: ScheduleStatusRow[], targets: StatusTargets | undefined): string[] {
  const stores = new Set(rows.flatMap((r) => targets?.byStrategy[r.strategy] ?? []));
  return [...stores].flatMap((store) => quoted(targets?.stores[store]?.none, store));
}

function statusLabel(r: ScheduleStatusRow): string {
  if (r.unread) return 'unreadable';
  return r.scheduled ? 'scheduled' : 'not scheduled';
}
