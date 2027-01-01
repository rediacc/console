/**
 * A machine that no enabled strategy is bound to any more: `rdc backup schedule` takes the timers off it. They go on otherwise, and
 * nothing in the config says so.
 *
 * What is found there need not be this config's. A unit records the account server it was deployed for and the name of its strategy,
 * and neither says which config that was: every config of one account has the same server, and `nightly` is everybody's first name.
 * So a unit whose name no strategy of this config has goes only with --adopt-origin, and for the others a person is asked
 * (backup-schedule-stop.ts). Units of another account server are refused before this is reached (assertOriginUnchanged).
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
import { assertMayStopBackups } from './backup-schedule-stop.js';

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
  const units = plan.toRemove.map(({ name }) => name);
  const again = `rdc backup schedule -m ${machineName}`;
  const foreign = options.adoptOrigin ? [] : await unitsOfNobody(units);
  if (foreign.length > 0) {
    throw new Error(
      `${reason}. But "${machineName}" has backup timers, and they still run: ${foreign.join(', ')}. No strategy in this config has that name, so they are probably those of another config. Nothing was changed. To take every timer off all the same: ${again} --adopt-origin`
    );
  }
  applyInFlightGate(plan, options.force ?? false);
  emitPlanSummary(plan);
  if (options.dryRun) return plan;
  const more = [options.adoptOrigin && ' --adopt-origin', options.force && ' --force'];
  await assertMayStopBackups({
    machineName,
    stops: `This stops every scheduled backup of "${machineName}", also those of its original repositories: ${units.join(', ')}. They may be those of another config, whose strategy has the same name: nothing on the machine tells the two apart`,
    command: again + more.filter(Boolean).join(''),
    isSaid: options.adoptOrigin === true,
  });
  return plan;
}

/**
 * What to take off a machine that has nothing of the schedule any more, although strategies are bound to it. No backup stops by that,
 * so nobody is asked. Units with a name of no strategy here stay, and undefined means that there is nothing to take off.
 */
export async function planToLeave(
  sftp: SFTPClient,
  options: ReconcileOptions
): Promise<ReconcilePlan | undefined> {
  const plan = computeReconcilePlan(new Map(), await readRemoteState(sftp, []));
  const foreign = new Set(await unitsOfNobody(plan.toRemove.map(({ name }) => name)));
  plan.toRemove = plan.toRemove.filter(({ name }) => !foreign.has(name));
  if (plan.toRemove.length === 0) return undefined;
  applyInFlightGate(plan, options.force ?? false);
  emitPlanSummary(plan);
  return plan;
}

export function sayNothingRuns(machineName: string): void {
  outputService.warn(
    `The backup timers are gone, and no backup runs on "${machineName}" by itself any more. What is stored stays. To schedule again: rdc backup strategy bind <name> -m ${machineName}, then rdc backup schedule -m ${machineName}`
  );
}
