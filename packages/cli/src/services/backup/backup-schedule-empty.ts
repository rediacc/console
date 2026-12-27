/**
 * A machine that has nothing of its backup schedule any more, since the last app of it was moved away or deleted. A unit that names
 * the app, and one for a datastore without a repository, would fail at every start from then on.
 */

import { configService } from '../config/config-resources.js';
import { holdsNothing } from '../repo/orphan-repos.js';
import {
  machineUnitSpecs,
  type ScheduleUnitSpec,
  specRepoGuids,
} from './backup-schedule-targets.js';
import { enabledStrategiesOf } from './backup-schedule-repo-change.js';

/** Whether any of these units covers a repository that the config has on the machine. */
export async function coversOwn(
  machineName: string,
  specs: readonly ScheduleUnitSpec[]
): Promise<boolean> {
  const config = await configService.getCurrent();
  if (!config) return false;
  return specs.some((spec) => specRepoGuids(spec, config, machineName).length > 0);
}

/**
 * The units without those for a datastore that has no repository. Such a unit also covers what the config does not know, so the
 * machine decides. A datastore that is not mounted now can be full of apps, so it keeps its unit, as one that cannot be read does.
 */
export async function withoutEmptyDatastores(
  machineName: string,
  specs: readonly ScheduleUnitSpec[]
): Promise<ScheduleUnitSpec[]> {
  const kept: ScheduleUnitSpec[] = [];
  for (const spec of specs) {
    if ((await coversOwn(machineName, [spec])) || !(await isEmpty(machineName, spec))) {
      kept.push(spec);
    }
  }
  return kept;
}

const isEmpty = (machineName: string, { datastore }: ScheduleUnitSpec): Promise<boolean> =>
  holdsNothing(machineName, datastore.path).catch(() => false);

/**
 * Whether the bound strategies cover something on a machine. Asked when there is no unit on it: an app that comes to a machine whose
 * units went with the last one would have no backup, and nobody would hear of it.
 */
export async function isUnscheduled(machineName: string): Promise<boolean> {
  const config = await configService.getCurrent();
  if (!config) return false;
  const strategies = await enabledStrategiesOf(machineName);
  return await coversOwn(machineName, machineUnitSpecs(strategies, config, machineName));
}
