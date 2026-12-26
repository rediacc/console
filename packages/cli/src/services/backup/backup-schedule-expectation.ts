/**
 * What the account server is told after a deploy: which streams of the machine ended on purpose, and which it owes again.
 *
 * The server expects the next backup of a stream until a report says otherwise, so a fork that leaves the timers would be
 * mailed as overdue, under the lineage of its app. The error that must never happen is an original whose backup is no
 * longer expected. So a stream is named only when the config proves the repository to be a fork, no unit of this deploy
 * covers it, and the timers, read again AFTER the deploy, leave it out. A unit that a running backup kept as it was
 * therefore ends nothing. A deploy without changes asks again, which repairs a report that did not arrive.
 *
 * An app that was moved leaves an expectation on its old machine too. Here the config proves the move, and the timers name it no
 * more. The server is told where it lives now, and ends the old stream itself once the new machine has a backup, never before.
 *
 * Another deploy can cover the fork between that look and the report, and it saw nothing to repair. So config and timers
 * are read once more after the report, and what they cover then is expected again. A later deploy sees the end itself.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import { type AccountFetchError, accountServerFetch } from '../account/account-client.js';
import { machineCodesOf } from '../account/machine-codes.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import {
  forksOutOfTimers,
  parseSnapshots,
  readDeployedSnapshots,
} from './backup-schedule-deployed.js';
import { cronMaxGapSeconds } from './backup-schedule-interval.js';
import { enabledStrategiesOf } from './backup-schedule-repo-change.js';
import {
  coverageByGuid,
  knownForksByDatastore,
  machineUnitSpecs,
  repoRefs,
  type ScheduleUnitSpec,
  specRepoGuids,
} from './backup-schedule-targets.js';
import {
  destinationTarget,
  HOME_STORE_ID,
  uploadDestinations,
} from './backup-strategy-validate.js';

/** One stream of `GET /backups/status`, as far as it is needed here. */
interface OwedStream {
  storeId?: string;
  repositoryGuid?: string | null;
  machineId?: string | null;
  replaced?: boolean;
  nextExpectedAt?: string | null;
}

interface ScheduledRepository {
  repositoryGuid: string;
  storeIds: string[];
  nextExpectedAt: string;
}

/** The server's own refusal. A 404 without it comes from a server that does not have the route. */
const UNKNOWN_STREAM = 'BACKUP_EXPECTATION_UNKNOWN';

/** When a unit's next run is due at the latest, counted from now, as renet counts it for a report. */
function secondsToNextRun({ run, schedule }: ScheduleUnitSpec): number {
  const target = run?.rpoSeconds;
  return target === undefined
    ? cronMaxGapSeconds(schedule)
    : Math.ceil(target * 1.2) + Math.max(target, 300);
}

/** Every repository the units cover, with the stores its machine writes to. */
function scheduledRepositories(
  specs: ScheduleUnitSpec[],
  config: RdcConfig,
  machineName: string
): ScheduledRepository[] {
  const now = Date.now();
  return specs.flatMap((spec) => {
    const enabled = spec.strategy.destinations.filter((d) => d.enabled !== false);
    const storeIds = [...new Set(uploadDestinations(enabled).map(destinationTarget))];
    const nextExpectedAt = new Date(now + secondsToNextRun(spec) * 1000).toISOString();
    return specRepoGuids(spec, config, machineName).map((repositoryGuid) => ({
      ...{ repositoryGuid, storeIds, nextExpectedAt },
    }));
  });
}

function reasonOf(error: unknown): string {
  const { status, code } = error as Partial<AccountFetchError>;
  if (status === 404 && code !== UNKNOWN_STREAM) {
    return t('commands.backup.schedule.expectationOldServer');
  }
  return error instanceof Error ? error.message : String(error);
}

function warnNotTold(machine: string, repos: string[], error: unknown): void {
  const key = repos.length > 0 ? 'expectationNotTold' : 'expectationUnread';
  outputService.warn(
    t(`commands.backup.schedule.${key}`, {
      ...{ machine, repos: repos.join(', '), reason: reasonOf(error) },
    })
  );
}

/** The streams in use that this machine has. */
async function ownStreams(code: string): Promise<OwedStream[]> {
  const status = await accountServerFetch<{ streams?: OwedStream[] } | undefined>(
    '/account/api/v1/backups/status'
  );
  return (status?.streams ?? []).filter((s) => s.machineId === code && !s.replaced);
}

/** What the active config schedules on the machine now. */
async function readSchedule(machineName: string) {
  const config = await configService.getCurrent();
  if (!config) throw new Error('No active config');
  const specs = machineUnitSpecs(await enabledStrategiesOf(machineName), config, machineName);
  return { config, specs, covered: coverageByGuid(specs, config, machineName) };
}

/** The known forks that neither the config nor the timers on the machine take in. */
async function forksLeftOut(
  { config, covered }: Awaited<ReturnType<typeof readSchedule>>,
  machineName: string
): Promise<Set<string>> {
  const out = forksOutOfTimers(await readDeployedSnapshots(machineName), config, machineName);
  return new Set([...out].filter((guid) => !covered.has(guid)));
}

interface EndedStream {
  repositoryGuid: string;
  storeId: string;
  nextExpectedAt: string;
}

/** Of the streams that may end, those whose repository the timers on the machine leave out now. */
async function reallyEnded(
  leaving: OwedStream[],
  schedule: Awaited<ReturnType<typeof readSchedule>>,
  machineName: string
): Promise<EndedStream[]> {
  if (leaving.length === 0) return [];
  const out = await forksLeftOut(schedule, machineName);
  return leaving.flatMap(({ repositoryGuid, storeId = HOME_STORE_ID, nextExpectedAt }) =>
    repositoryGuid && nextExpectedAt && out.has(repositoryGuid)
      ? [{ repositoryGuid, storeId, nextExpectedAt }]
      : []
  );
}

interface ExpectationAnswer {
  refused?: { repositoryGuid: string }[];
}

interface MovedRepository {
  repositoryGuid: string;
  toMachineId: string;
}

const send = (
  machineId: string,
  scheduled: ScheduledRepository[],
  ended: EndedStream[],
  moved: MovedRepository[] = []
) =>
  accountServerFetch<ExpectationAnswer | undefined>('/account/api/v1/backups/expectations', {
    method: 'POST',
    body: { machineId, scheduled, ended, ...(moved.length > 0 && { moved }) },
  });

/**
 * The repositories of which this machine still owes a backup, and that the config has on another one. Not while a timer here
 * names one, and not before the new machine has a code, which its first license gives it. A timer for a whole datastore names
 * none: where it still finds a copy it runs, and the server takes the move back.
 */
async function movedAway(
  own: OwedStream[],
  { config, covered }: Awaited<ReturnType<typeof readSchedule>>,
  machineName: string
): Promise<MovedRepository[]> {
  const owed = new Set(own.flatMap((s) => (s.nextExpectedAt && s.repositoryGuid) || []));
  const gone = Object.values(config.resources?.repositories ?? {}).flatMap((family) => {
    const to = family.placement && 'machine' in family.placement ? family.placement.machine : '';
    if (!to || to === machineName) return [];
    return Object.values(family.tags).flatMap(({ repositoryGuid }) =>
      owed.has(repositoryGuid) && !covered.has(repositoryGuid) ? [{ repositoryGuid, to }] : []
    );
  });
  if (gone.length === 0) return [];
  const timers = parseSnapshots(await readDeployedSnapshots(machineName));
  const left = gone.filter(({ repositoryGuid }) =>
    timers.every(({ include }) => !include.has(repositoryGuid))
  );
  const moved = await Promise.all(
    left.map(async ({ repositoryGuid, to }) => {
      const toMachineId = (await machineCodesOf(to)).at(0);
      return toMachineId === undefined ? [] : [{ repositoryGuid, toMachineId }];
    })
  );
  return moved.flat();
}

/**
 * Read config and timers again, and give each ended stream that is covered now the time it had. A look that fails
 * gives all of them back: a needless mail is better than an original that nobody expects.
 */
async function restoreCovered(
  code: string,
  ended: EndedStream[],
  machineName: string
): Promise<void> {
  let out = new Set<string>();
  let failure: unknown;
  try {
    configFileStorage.clearCache();
    configService.resetResourceView();
    out = await forksLeftOut(await readSchedule(machineName), machineName);
  } catch (error) {
    failure = error;
  }
  const back = ended.filter(({ repositoryGuid }) => !out.has(repositoryGuid));
  if (back.length > 0) {
    const scheduled = back.map(({ repositoryGuid, storeId, nextExpectedAt }) => ({
      ...{ repositoryGuid, storeIds: [storeId], nextExpectedAt },
    }));
    await send(code, scheduled, []);
  }
  if (failure !== undefined) throw failure;
}

/** Report, and look again after it, also when its answer was lost: the server may have ended the streams all the same. */
async function sendAndCheck(
  code: string,
  scheduled: ScheduledRepository[],
  ended: EndedStream[],
  machineName: string,
  moved: MovedRepository[]
): Promise<string[]> {
  try {
    const answer = await send(code, scheduled, ended, moved);
    return (answer?.refused ?? []).map(({ repositoryGuid }) => repositoryGuid);
  } finally {
    if (ended.length > 0) await restoreCovered(code, ended, machineName);
  }
}

/** Tell the server, and warn when it could not be told. The schedule is deployed either way, so nothing here throws. */
export async function reportExpectations(machineName: string): Promise<void> {
  let named: string[] = [];
  try {
    const schedule = await readSchedule(machineName);
    const { config, specs, covered } = schedule;
    const refs = new Map(repoRefs(config).map(({ ref, guid }) => [guid, ref]));
    const namesOf = (guids: string[]) => [...new Set(guids)].map((g) => refs.get(g) ?? g);
    const forks = knownForksByDatastore(config, machineName)
      .flatMap(({ guids }) => guids)
      .filter((guid) => !covered.has(guid));

    const code = (await machineCodesOf(machineName)).at(0);
    if (code === undefined) {
      // Without a code nothing was ever ended for this machine, so only a fork can be reported by mistake.
      if (forks.length === 0) return;
      named = namesOf(forks);
      throw new Error(t('commands.backup.schedule.expectationNoCode', { machine: machineName }));
    }

    const own = await ownStreams(code);
    const scheduled = scheduledRepositories(specs, config, machineName);
    const isWritten = ({ repositoryGuid, storeId = HOME_STORE_ID }: OwedStream): boolean =>
      scheduled.some((s) => s.repositoryGuid === repositoryGuid && s.storeIds.includes(storeId));
    const leaving = own.filter((s) => s.nextExpectedAt && forks.includes(s.repositoryGuid ?? ''));
    // Whatever the last run says: a backup by hand reports a result, and not when the next one is due.
    const back = own.filter((s) => !s.nextExpectedAt && isWritten(s));
    named = namesOf([...leaving, ...back].map((s) => s.repositoryGuid ?? ''));
    const ended = await reallyEnded(leaving, schedule, machineName);
    const moved = await movedAway(own, schedule, machineName);
    if (ended.length === 0 && back.length === 0 && moved.length === 0) return;
    const refused = namesOf(await sendAndCheck(code, scheduled, ended, machineName, moved));
    if (refused.length === 0) return;
    outputService.warn(
      t('commands.backup.schedule.expectationKept', {
        ...{ machine: machineName, repos: refused.join(', ') },
      })
    );
  } catch (error) {
    warnNotTold(machineName, named, error);
  }
}
