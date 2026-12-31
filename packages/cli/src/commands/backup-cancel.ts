/** `rdc backup cancel`. */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import type { ExecuteResult } from '../services/executor/types.js';
import {
  type CommandJobOutcome,
  pendingExitCode,
  runCommandJob,
} from '../services/jobs/command-job.js';
import { getOutputFormat } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import {
  appsDownIn,
  CANCEL_ANSWERS,
  type CancelAnswer,
  followsLive,
  readCancelAnswer,
  showCancelLine,
} from './backup-cancel-lines.js';
import { strategyUnitNames } from './backup-ops-unit-stage.js';

/** The follow of a cancel ended before its job did, so nothing is said of a success. How to follow it stands above. */
function reportStillCancelling(
  outcome: Extract<CommandJobOutcome, { kind: 'pending' }>,
  machine: string
): void {
  const code = pendingExitCode(outcome);
  if (code !== undefined) setExitCode(code);
  outputService.info(t('commands.backup.cancel.goesOn', { machine }));
}

/** One line for each unit that has ended. The strategies of which none has. */
function sayPerStrategy(
  unitsOf: ReadonlyMap<string, string[]>,
  { ended, withError }: CancelAnswer
): string[] {
  const without: string[] = [];
  for (const [strategy, names] of unitsOf) {
    const cancelled = names.filter((unit) => ended.has(unit));
    for (const unit of cancelled) {
      const name = `${unit}.service`;
      if (withError.has(unit)) {
        outputService.warn(t('commands.backup.cancel.endedWithError', { name }));
      } else {
        outputService.success(t('commands.backup.cancel.cancelled', { name }));
      }
    }
    if (cancelled.length === 0) without.push(strategy);
  }
  return without;
}

const services = (units: ReadonlySet<string>): string[] => [...units].map((u) => `${u}.service`);

/** The answer for a program. A person has read a line for each. */
function report(machine: string, { ended }: CancelAnswer, notRunning: string[]): void {
  const format = getOutputFormat();
  if (format === 'table') return;
  const cancelled = services(ended);
  outputService.print({ machine, cancelled, notRunning, changed: cancelled.length > 0 }, format);
}

/**
 * The job ended and not every backup with it as it should, or nobody can tell: an app can be down. What the machine printed was
 * shown as it came, and nobody else gets it (backup-cancel-lines.ts), so only the apps that stay down are named again, with what
 * starts them.
 */
function reportCancelFailed(result: ExecuteResult, answer: CancelAnswer, machine: string): void {
  const fallback = `Cancelling the backups failed on ${machine}`;
  if (!result.success && (result.jobId === undefined || result.busyWith)) {
    renderLocalExecutionFailure(result, fallback);
    return;
  }
  for (const app of appsDownIn(result.stdout)) {
    outputService.warn(t('commands.backup.cancel.appDown', { app }));
  }
  const error = result.success
    ? t('commands.backup.cancel.unclear', { machine })
    : t('commands.backup.cancel.failed', { machine, code: result.exitCode });
  const [cancelled, withError] = [services(answer.ended), services(answer.withError)];
  const data = { machine, cancelled, withError, changed: cancelled.length > 0 };
  renderLocalExecutionFailure({ ...result, error, data, outputEchoed: true }, fallback);
}

/**
 * `backup cancel`: ONE `backup-cancel` job stops every scheduled unit of the strategies (base, `.ds.`, `.repo.`) and
 * their ad-hoc units. renet stops only the units systemd has loaded and prints `cancelled <unit>.service` for each one
 * that was running, which is where the per-strategy messages come from. A unit ends only when the apps that it stopped run
 * again, so the wait can be long: a person at a terminal follows what the machine prints meanwhile.
 */
export async function cancelBackup(
  machineName: string,
  strategyFilter?: string,
  debug?: boolean
): Promise<void> {
  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) {
    throw new Error(`Machine "${machineName}" not found`);
  }

  const boundNames = machine.backupStrategies ?? [];
  const toCheck = strategyFilter ? [strategyFilter] : boundNames;

  if (toCheck.length === 0) {
    throw new Error(`No backup strategies bound to "${machineName}"`);
  }

  const unitsOf = new Map<string, string[]>();
  for (const name of toCheck) {
    const unitNames = new Set([name, ...(await strategyUnitNames(machineName, name))]);
    unitsOf.set(name, [
      ...[...unitNames].map((u) => `rediacc-backup-${u}`),
      `rediacc-backup-${name}-adhoc`,
    ]);
  }
  const units = [...new Set([...unitsOf.values()].flat())];

  outputService.info(t('commands.backup.cancel.waits'));
  const outcome = await runCommandJob(
    'backup cancel',
    {
      functionName: 'backup-cancel',
      machineName,
      commandKind: { name: 'backup-cancel', args: { units } },
      debug,
      captureOutput: true,
      answerLines: CANCEL_ANSWERS,
      ...(followsLive() && { onEvent: showCancelLine }),
    },
    []
  );
  if (outcome.kind === 'pending') {
    reportStillCancelling(outcome, machineName);
    return;
  }
  const { result } = outcome;
  const answer = readCancelAnswer(result.stdout);
  const without = sayPerStrategy(unitsOf, answer);
  if (!result.success || answer.isUnclear) {
    reportCancelFailed(result, answer, machineName);
    return;
  }
  for (const name of without) {
    outputService.info(t('commands.backup.cancel.notRunning', { name }));
  }
  report(machineName, answer, without);
}
