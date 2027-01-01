/**
 * What a command that only looks says with its exit code. It has done its work, so its answer never reads as a failed command:
 * `PROBLEMS_FOUND` when something is not well, and `NOT_CHECKED` when it could not look, or not everywhere. When both happen, the
 * second one is said, and what was found stays in the answer. Whoever has looked and seen something missing or false has found
 * something: `NOT_CHECKED` is only for what nobody could look at, and for a failure that cannot tell the two apart. Each message names a field that is in the answer. The exit codes are
 * those of the commands; nothing here changes one.
 */

import type { HealthFinding } from '@rediacc/shared/services/machine/findings';
import { t } from '../../i18n/index.js';
import { outputService } from './output.js';

/** Findings of machine health that say that something could not be read, not that it is bad. */
const UNREAD_FINDINGS: ReadonlySet<string> = new Set([
  'machine.status.unavailable',
  'repo.health.failed',
  'transfer.unreadable',
  'cert.store.unreadable',
  'acme.challenge.unknown',
]);

/** A note does not count: it does not raise the exit code either. */
const isUnread = (f: Pick<HealthFinding, 'code' | 'severity'>): boolean =>
  f.severity !== 'info' && UNREAD_FINDINGS.has(f.code);

function say(exitCode: number, isChecked: boolean, message: string): void {
  if (isChecked) outputService.found(exitCode, message);
  else outputService.notChecked(exitCode, message);
}

type Findings = readonly Pick<HealthFinding, 'code' | 'severity'>[];

export function sayMachineHealth(exitCode: number, findings: Findings): void {
  if (exitCode === 0) return;
  const isChecked = !findings.some(isUnread);
  say(
    exitCode,
    isChecked,
    t(isChecked ? 'problems.machineHealth' : 'problems.machineHealthUnread')
  );
}

/** `rdc machine repair`: a repair that failed is a failure, and what health still names afterwards is a finding. */
export function sayMachineRepair(
  exitCode: number,
  actions: readonly { result: string }[],
  findings: Findings
): void {
  if (exitCode === 0) return;
  if (actions.some((a) => a.result === 'failed')) {
    outputService.repairFailed(exitCode, t('problems.machineRepairFailed'));
    return;
  }
  const isChecked = !findings.some(isUnread);
  say(
    exitCode,
    isChecked,
    t(isChecked ? 'problems.machineRepair' : 'problems.machineRepairUnread')
  );
}

export function sayRepoHealth(exitCode: number): void {
  if (exitCode !== 0) outputService.found(exitCode, t('problems.repoHealth'));
}

export function sayRepoHealthNotRun(exitCode: number): void {
  outputService.notChecked(exitCode, t('problems.repoHealthNotRun'));
}

/** `rdc repo repair`: as with the machine. The level it ends at stands in `after`, and in `before` when nothing ran. */
export function sayRepoRepair(exitCode: number, report: { failed: number; after?: unknown }): void {
  if (exitCode === 0) return;
  if (report.failed > 0) {
    outputService.repairFailed(exitCode, t('problems.repoRepairFailed'));
    return;
  }
  outputService.found(
    exitCode,
    t('problems.repoRepair', { field: report.after ? 'after' : 'before' })
  );
}

export interface BackupStatusProblems {
  /** A unit whose state could not be read. */
  unreadUnits: boolean;
  /** Nobody can tell what the timers cover. */
  unreadTimers: boolean;
  notScheduled: boolean;
  missed: boolean;
  stopped: boolean;
  /** Apps that the config schedules and the timers leave out. */
  leftOut: boolean;
}

const fieldsOf = (pairs: [boolean, string][]): string =>
  pairs
    .filter(([is]) => is)
    .map(([, field]) => field)
    .join(', ');

export function sayBackupStatus(exitCode: number, p: BackupStatusProblems): void {
  if (exitCode === 0) return;
  if (p.unreadUnits || p.unreadTimers) {
    const fields = fieldsOf([
      [p.unreadUnits, 'status'],
      [p.unreadTimers, 'warnings'],
    ]);
    outputService.notChecked(exitCode, t('problems.backupStatusUnread', { fields }));
    return;
  }
  const fields = fieldsOf([
    [p.notScheduled, 'status'],
    [p.missed, 'missed'],
    [p.stopped, 'stopped'],
    [p.leftOut, 'warnings'],
  ]);
  outputService.found(exitCode, t('problems.backupStatus', { fields }));
}

export function sayNoStrategy(machine: string): void {
  outputService.found(1, t('problems.backupStatusNoStrategy', { machine }), {
    summary: t('problems.noStrategyNext', { machine }),
    options: [
      {
        description: t('problems.noStrategySet'),
        run: 'rdc backup strategy set <strategy> --destination <name> --cron "0 3 * * *" --mode hot --enable',
      },
      {
        description: t('problems.noStrategyBind'),
        run: `rdc backup strategy bind <strategy> -m ${machine}`,
      },
    ],
  });
}

/**
 * `rdc machine status --health-check`. `isEachKnown` is false when a Docker did not tell its containers or an app could not be read whole:
 * then `unhealthy` counts those among the others.
 */
export function sayContainerHealth(unhealthy: number, isEachKnown: boolean): void {
  if (isEachKnown) {
    if (unhealthy > 0) outputService.found(2, t('problems.containers', { count: unhealthy }));
    return;
  }
  const message =
    unhealthy > 0
      ? t('problems.containersUnread', { count: unhealthy })
      : t('commands.machine.status.containersNotKnown');
  outputService.notChecked(2, message);
}

export function sayUnstableServices(count: number): void {
  if (count > 0) outputService.found(2, t('problems.services', { count }));
}

export function sayHealthDrift(count: number): void {
  if (count > 0) outputService.found(2, t('problems.healthDrift', { count }));
}

/**
 * `rdc backup check`: `isChecked` when a file came back, and when the listing was read and has nothing to read back. A listing that
 * did not open and a file that did not come back may be the fault of the backup, the store or the machine.
 */
export function sayBackupCheck(result: { status: string; repo: string }, isChecked: boolean): void {
  if (result.status === 'proven') return;
  if (result.status === 'no-index') {
    outputService.notChecked(1, t('problems.backupCheckNoListing', { name: result.repo }));
    return;
  }
  say(1, isChecked, t(isChecked ? 'problems.backupCheck' : 'problems.backupCheckNotDone'));
}

/** `rdc backup verify --restore-test`: found when the copy differs, its passphrase is refused or the server holds the snapshot as bad. */
export function sayRestoreTest(result: {
  status: string;
  compare?: { status: string };
  passphraseCheck?: string;
  verificationState?: string;
}): void {
  if (result.status === 'proven') return;
  const isChecked =
    result.compare?.status === 'different' ||
    result.passphraseCheck === 'refused' ||
    result.verificationState !== undefined;
  say(1, isChecked, t(isChecked ? 'problems.restoreTest' : 'problems.restoreTestNotDone'));
}

/** `rdc backup verify --store`: the server has read the store by now, so nothing of the app in it is a finding too. */
export function sayStoreVerify(verdict: {
  checked: number;
  missing: readonly unknown[];
  corrupt: readonly unknown[];
}): void {
  const fields = fieldsOf([
    [verdict.missing.length > 0, 'missing'],
    [verdict.corrupt.length > 0, 'corrupt'],
  ]);
  if (fields !== '') outputService.found(1, t('problems.storeVerify', { fields }));
  else if (verdict.checked === 0) outputService.found(1, t('problems.storeVerifyEmpty'));
}

/** `rdc backup reconcile --check`: a lineage that was skipped was never compared. */
export function sayReconcileCheck(isDrifting: boolean, isSkipping: boolean): void {
  if (isSkipping) outputService.notChecked(1, t('problems.reconcileSkipped'));
  else if (isDrifting) outputService.found(1, t('problems.reconcile'));
}

/** `rdc forensics verify --report`: only a file that cannot be read as a report was not checked. Another key is what the check is there to find. */
export function sayReportVerify(
  verdict: { valid: true } | { valid: false; reason: 'unreadable' | 'hash' | 'signature' | 'key' }
): void {
  if (verdict.valid) return;
  const isChecked = verdict.reason !== 'unreadable';
  say(1, isChecked, t(isChecked ? 'problems.reportVerify' : 'problems.reportVerifyNotDone'));
}

export function sayEvidenceVerify(report: {
  clean: boolean;
  gaps: readonly unknown[];
  edits: readonly unknown[];
}): void {
  if (report.clean) return;
  const fields = fieldsOf([
    [report.gaps.length > 0, 'gaps'],
    [report.edits.length > 0, 'edits'],
  ]);
  outputService.found(1, t('problems.evidenceVerify', { fields }));
}

export function sayServerStatus(health: number): void {
  if (health !== 200) outputService.found(1, t('problems.serverStatus'));
}
