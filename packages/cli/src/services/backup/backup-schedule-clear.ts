/**
 * A machine that no enabled strategy is bound to any more: `rdc backup schedule` takes the timers off it. They go on otherwise, and
 * nothing in the config says so.
 *
 * What is found there need not be this config's. Every unit records the account server it was deployed for, and one of another server
 * is refused before this is reached (assertOriginUnchanged). A unit that records none is this config's when it has the name of
 * one of its strategies, bound or not. For anything else a person says it, with --adopt-origin.
 */

import type { SFTPClient } from '../../remote/sftp/index.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { emitPlanSummary } from './backup-schedule-execute.js';
import {
  applyInFlightGate,
  computeReconcilePlan,
  type ReconcileOptions,
  type ReconcilePlan,
  readRemoteState,
} from './backup-schedule-reconcile.js';
import { readRecordedScheduleOrigins } from './backup-schedule-repo-change.js';

/** Units with a name that no strategy of this config has given: the strategy's own, or that and a part after a dot. */
async function unitsOfNobody(units: string[]): Promise<string[]> {
  const names = Object.keys(await configService.listBackupStrategies());
  return units.filter(
    (unit) => !names.some((name) => unit === name || unit.startsWith(`${name}.`))
  );
}

/** What to take off the machine. `reason` is why nothing is scheduled, and the error when there is nothing to take off either. */
export async function planToClear(
  machineName: string,
  sftp: SFTPClient,
  reason: string,
  options: ReconcileOptions
): Promise<ReconcilePlan> {
  const plan = computeReconcilePlan(new Map(), await readRemoteState(sftp, []));
  if (plan.toRemove.length === 0) throw new Error(reason);
  const isProven =
    options.adoptOrigin === true || (await readRecordedScheduleOrigins(sftp)).length > 0;
  const foreign = isProven ? [] : await unitsOfNobody(plan.toRemove.map(({ name }) => name));
  if (foreign.length > 0) {
    throw new Error(
      `${reason}. But "${machineName}" has backup timers, and they still run: ${foreign.join(', ')}. No strategy in this config has that name, and they do not say which account server they are for, so they may be those of another config. Nothing was changed. To take every one of them off: rdc backup schedule -m ${machineName} --adopt-origin`
    );
  }
  applyInFlightGate(plan, options.force ?? false);
  emitPlanSummary(plan);
  return plan;
}

export function sayNothingRuns(machineName: string): void {
  outputService.warn(
    `The backup timers are gone, and no backup runs on "${machineName}" by itself any more. What is stored stays. To schedule again: rdc backup strategy bind <name> -m ${machineName}, then rdc backup schedule -m ${machineName}`
  );
}
