/**
 * Which originals a deploy takes the scheduled backup off. The cover of each original counts, not the number of timers:
 * a strategy that is unbound beside another one, a new exclusion or a destination that is switched off can each be the
 * end of an original's backups, while new times, destinations and names, or a fork that leaves, are not.
 *
 * Everything short of proof counts against the deploy. A repository that this config does not know may be an original of
 * another config, and timers that cannot be read count as covering everything until now. A repository that was deleted
 * here, or that lives on another machine, has nothing left here to back up.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import {
  type DeployedSnapshot,
  parseSnapshots,
  readDeployedSnapshots,
} from './backup-schedule-deployed.js';
import { assertMayStopBackups } from './backup-schedule-stop.js';
import {
  coverageByGuid,
  originalsByDatastore,
  repoRefs,
  type ScheduleUnitSpec,
} from './backup-schedule-targets.js';

/** What loses its scheduled backup, as a person reads it. `deployed` undefined: the timers could not be read. */
function lostCover(
  deployed: DeployedSnapshot[] | undefined,
  specs: ScheduleUnitSpec[],
  config: RdcConfig,
  machineName: string
): string[] {
  // A unit without a destination that is on is not written (computeDesiredUnits).
  const written = specs.filter((s) => s.strategy.destinations.some((d) => d.enabled !== false));
  const covered = new Set(coverageByGuid(written, config, machineName).keys());
  const refs = new Map(repoRefs(config).map(({ ref, guid }) => [guid, ref]));
  const originals = originalsByDatastore(config, machineName);

  const wasCovered = (path: string, guid: string): boolean =>
    deployed?.some(({ datastore, include, exclude }) =>
      include.size > 0 ? include.has(guid) : datastore === path && !exclude.has(guid)
    ) ?? true;
  const known = originals.flatMap(({ path, guids }) =>
    guids.filter((guid) => !covered.has(guid) && wasCovered(path, guid))
  );

  const deleted = new Set(config.resources?.deletedRepositories?.map((r) => r.repositoryGuid));
  const strangers = (deployed ?? [])
    .flatMap(({ include }) => [...include])
    .filter((guid) => !refs.has(guid) && !deleted.has(guid));

  // Only a unit without a list covers what this config does not know.
  const wide = new Set(written.filter((s) => !s.scope.include).map((s) => s.datastore.path));
  const wereWide = deployed
    ? deployed.filter(({ include }) => include.size === 0).map(({ datastore }) => datastore)
    : originals.map(({ path }) => path);
  const narrowed = wereWide.filter((path) => path !== undefined && !wide.has(path));

  return [
    ...new Set(known.map((guid) => `${refs.get(guid) ?? guid} (${guid})`)),
    ...new Set(strangers),
    ...[...new Set(narrowed)].map((datastore) =>
      t('commands.backup.schedule.coverUnknown', { datastore })
    ),
  ];
}

/**
 * Before a deploy changes anything: an agent is refused when an original loses its last scheduled backup. A person is
 * not asked, and the result names what loses it. Warnings, so that a JSON answer has them.
 */
export async function guardOriginalsCover(
  machineName: string,
  specs: ScheduleUnitSpec[],
  options: { dryRun?: boolean; adoptOrigin?: boolean; force?: boolean }
): Promise<void> {
  const config = await configService.getCurrent();
  if (!config) return;
  const deployed = await readDeployedSnapshots(machineName).then(parseSnapshots, () => undefined);
  const lost = lostCover(deployed, specs, config, machineName);
  if (lost.length === 0) return;
  const key = deployed ? 'coverEnds' : 'coverEndsUnread';
  const stops = t(`commands.backup.schedule.${key}`, {
    ...{ machine: machineName, repos: lost.join(', ') },
  });
  const again = `rdc backup schedule -m ${machineName}`;
  if (!options.dryRun) {
    const more = [options.adoptOrigin && ' --adopt-origin', options.force && ' --force'];
    await assertMayStopBackups({
      ...{ machineName, stops, command: again + more.filter(Boolean).join('') },
      ...{ isSaid: false, personIsTold: true },
    });
  }
  outputService.warn(t('commands.backup.schedule.coverEnded', { stops, command: again }));
}
