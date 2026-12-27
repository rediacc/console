/** The units that a machine should have by this config, for the schedule itself and for `backup status`. */

import type { RdcConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import type { ExpectedScheduleUnit } from './backup-schedule-status.js';
import {
  machineUnitSpecs,
  type ScheduledStrategy,
  type ScheduleUnitSpec,
  specRepoGuids,
} from './backup-schedule-targets.js';

/** The units of one strategy. One that covers nothing here, or that nobody can resolve, is listed under its own name. */
function unitsOf(
  name: string,
  strategy: ScheduledStrategy,
  config: RdcConfig,
  machineName: string
): ExpectedScheduleUnit[] {
  let specs: ScheduleUnitSpec[] | undefined;
  try {
    specs = machineUnitSpecs([{ name, config: strategy }], config, machineName);
  } catch {
    // It cannot be resolved, so nobody knows what it covers. One that covers nothing here is known to.
  }
  if (!specs || specs.length === 0) {
    const unit = { unitName: name, strategyName: name, schedule: strategy.schedule };
    return [{ ...unit, ...(specs && { repoGuids: [] }) }];
  }
  return specs.map((spec) => ({
    ...{ unitName: spec.unitName, strategyName: name, schedule: spec.schedule },
    repoGuids: specRepoGuids(spec, config, machineName),
  }));
}

/**
 * The units the config expects on a machine: its bound, enabled strategies rendered to unit specs.
 * A bound strategy whose specs cannot be resolved (an unknown repo name) is still listed under its
 * own name, so status reports it as not scheduled instead of dropping it.
 */
export async function expectedScheduleUnits(machineName: string): Promise<ExpectedScheduleUnit[]> {
  const config = await configService.getCurrent();
  const machine = config?.resources?.machines?.[machineName];
  if (!config || !machine) throw new Error(`Machine "${machineName}" not found`);
  const all: Record<string, ScheduledStrategy> = config.resources?.backupStrategies ?? {};
  return (machine.backupStrategies ?? [])
    .filter((name) => name in all && all[name].enabled !== false)
    .flatMap((name) => unitsOf(name, all[name], config, machineName));
}

/**
 * The units `backup status` reads: the machine's expected scheduled units, narrowed to one strategy. A named
 * strategy with no unit spec is still listed under its own name, so status reports it as not scheduled.
 */
export async function expectedStatusUnits(
  machineName: string,
  strategyFilter?: string
): Promise<ExpectedScheduleUnit[]> {
  const localConfig = await configService.getLocalConfig();
  if (!localConfig.machines[machineName]) throw new Error(`Machine "${machineName}" not found`);
  const expected = (await expectedScheduleUnits(machineName)).filter(
    (u) => strategyFilter === undefined || u.strategyName === strategyFilter
  );
  if (strategyFilter !== undefined && expected.length === 0) {
    const strategy = await configService.getBackupStrategy(strategyFilter);
    expected.push({
      unitName: strategyFilter,
      strategyName: strategyFilter,
      schedule: strategy?.schedule ?? '',
    });
  }
  return expected;
}
