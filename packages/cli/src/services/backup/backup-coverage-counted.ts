/**
 * renet's backup coverage without the forks that no schedule covers. renet keeps the record of their earlier backups,
 * and that grows old, so without this every fork a schedule leaves out turns a machine to a warning.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { configService } from '../config/config-resources.js';
import {
  coverageByGuid,
  knownForks,
  machineUnitSpecs,
  type ScheduledStrategy,
} from './backup-schedule-targets.js';

/** The known forks that no enabled strategy of the machine covers. Throws when a strategy cannot be resolved. */
function forksOutOfSchedule(config: RdcConfig, machineName: string): Set<string> {
  const all = config.resources?.backupStrategies ?? {};
  const strategies = (config.resources?.machines?.[machineName]?.backupStrategies ?? [])
    .filter((name) => name in all && all[name].enabled !== false)
    .map((name): { name: string; config: ScheduledStrategy } => ({ name, config: all[name] }));
  const covered = coverageByGuid(
    machineUnitSpecs(strategies, config, machineName),
    config,
    machineName
  );
  return new Set([...knownForks(config)].filter((guid) => !covered.has(guid)));
}

/** The coverage whose repositories count in a verdict. Whenever nobody can tell what is covered, all of them do. */
export async function countedCoverage(
  machineName: string,
  coverage: ListResult['backup_coverage']
): Promise<ListResult['backup_coverage']> {
  if (!coverage) return coverage;
  try {
    const config = await configService.getCurrent();
    if (!config) return coverage;
    const optional = forksOutOfSchedule(config, machineName);
    return { ...coverage, repos: coverage.repos.filter(({ guid }) => !optional.has(guid)) };
  } catch {
    return coverage;
  }
}
