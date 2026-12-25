/**
 * The `backup status` table: per unit, scheduled or not, last run and result, next run and a
 * missed-run verdict, rendered from the `systemctl show` text a `backup-status` job returned (split
 * out of backup-schedule.ts, which re-exports `renderBackupScheduleStatus`).
 */

import { BACKUP_DEFAULTS } from '@rediacc/shared/config';
import { getOutputFormat } from '../../utils/errors.js';
import { outputService } from '../core/output.js';
import { setExitCode } from '../core/request-context.js';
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
    setExitCode(1);
    return rows;
  }
  // Set before the rows print, so a JSON envelope carrying them says success:false.
  const stopped = namedIn(rows, targets, 'stopped');
  const code = scheduleStatusExitCode(rows) || (stopped.length > 0 ? 1 : 0);
  if (code !== 0) setExitCode(code);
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
      `The backup of ${stopped.join(', ')} has stopped, whatever the newest snapshot in the table is: that is of any repository on ${machineName}`
    );
  }
  sayWhatIsMissing(machineName, namedIn(rows, targets, 'none'), targets?.doubt);
  const unread = rows.filter((r) => r.unread);
  if (unread.length > 0) {
    outputService.error(
      `Could not read the backup schedule status of ${unread.length} unit(s) on ${machineName}${unread[0].reason ? `: ${unread[0].reason}` : ''}. This is not a verdict that no timer exists.`
    );
  }
  return rows;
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
      `The config does not know the machine code of ${machineName} yet, so backups of the same repositories from another machine count here too, and can hide one that has stopped. rdc writes the code down with the next license for ${machineName}. Until then see "Backup Coverage" in: rdc machine status ${machineName}`
    );
  }
  if (doubt === 'unreadable') {
    outputService.warn(
      `The account server does not say what is stored, so nobody can tell here whether a backup has stopped. See "Backup Coverage" in: rdc machine status ${machineName}`
    );
  }
}

/** The repositories named in one of the two lists, for the stores these units write to. */
function namedIn(
  rows: ScheduleStatusRow[],
  targets: StatusTargets | undefined,
  list: 'stopped' | 'none'
): string[] {
  const stores = new Set(rows.flatMap((r) => targets?.byStrategy[r.strategy] ?? []));
  const names = [...stores].flatMap((store) =>
    (targets?.stores[store]?.[list] ?? []).map((name) => `"${name}" (${store})`)
  );
  return [...new Set(names)];
}

function statusLabel(r: ScheduleStatusRow): string {
  if (r.unread) return 'unreadable';
  return r.scheduled ? 'scheduled' : 'not scheduled';
}
