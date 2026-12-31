/** `rdc backup cancel`. */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { getOutputFormat } from '../utils/errors.js';
import { renderLocalExecutionFailure } from '../utils/local-execution-failures.js';
import { strategyUnitNames } from './backup-ops-unit-stage.js';

/** The units that the machine has stopped, by their names. */
const readStopped = (stdout: string | undefined): ReadonlySet<string> =>
  new Set(
    (stdout ?? '')
      .split('\n')
      .map((line) => /^cancelled (.+)\.service$/.exec(line.trim())?.[1])
      .filter((u) => u !== undefined)
  );

/** A line for each unit that was stopped. The strategies of which nothing ran. */
function sayPerStrategy(
  unitsOf: ReadonlyMap<string, string[]>,
  stopped: ReadonlySet<string>
): string[] {
  const notRunning: string[] = [];
  for (const [name, names] of unitsOf) {
    const cancelled = names.filter((u) => stopped.has(u));
    for (const unit of cancelled) {
      outputService.success(t('commands.backup.cancel.cancelled', { name: `${unit}.service` }));
    }
    if (cancelled.length === 0) {
      outputService.info(t('commands.backup.cancel.notRunning', { name }));
      notRunning.push(name);
    }
  }
  return notRunning;
}

/** The answer for a program. A person has read a line for each. */
function report(machine: string, stopped: ReadonlySet<string>, notRunning: string[]): void {
  const format = getOutputFormat();
  if (format === 'table') return;
  const cancelled = [...stopped].map((unit) => `${unit}.service`);
  outputService.print({ machine, cancelled, notRunning, changed: cancelled.length > 0 }, format);
}

/**
 * `backup cancel`: ONE `backup-cancel` job stops every scheduled unit of the strategies (base, `.ds.`, `.repo.`) and
 * their ad-hoc units. renet stops only the units systemd has loaded and prints `cancelled <unit>.service` for each one
 * that was running, which is where the per-strategy messages come from.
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

  const outcome = await runCommandJob(
    'backup cancel',
    {
      functionName: 'backup-cancel',
      machineName,
      commandKind: { name: 'backup-cancel', args: { units } },
      debug,
      captureOutput: true,
    },
    []
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return;
  }
  if (!outcome.result.success) {
    renderLocalExecutionFailure(outcome.result, `Cancelling the backups failed on ${machineName}`);
    return;
  }
  const stopped = readStopped(outcome.result.stdout);
  report(machineName, stopped, sayPerStrategy(unitsOf, stopped));
}
