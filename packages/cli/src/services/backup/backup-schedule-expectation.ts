/**
 * What the account server is told after a deploy: which streams of the machine ended on purpose, and which it owes again.
 *
 * The server expects the next backup of a stream until a report says otherwise, so a fork that leaves the timers would be
 * mailed as overdue, under the lineage of its app. The error that must never happen is an original whose backup is no
 * longer expected. So a stream is named only when the config proves the repository to be a fork, no unit of this deploy
 * covers it, and the timers, read again AFTER the deploy, leave it out. A unit that a running backup kept as it was
 * therefore ends nothing. A deploy without changes asks again, which repairs a report that did not arrive.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { type AccountFetchError, accountServerFetch } from '../account/account-client.js';
import { machineCodesOf } from '../account/machine-codes.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { forksOutOfTimers, readDeployedSnapshots } from './backup-schedule-deployed.js';
import { cronMaxGapSeconds } from './backup-schedule-interval.js';
import {
  coverageByGuid,
  knownForksByDatastore,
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
  lastRunAt: string | null;
  lastRunStatus: string | null;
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

/** A stream that an earlier deploy ended: it has run, and neither a result nor a next run is there. */
const isEnded = (s: OwedStream): boolean =>
  s.lastRunAt !== null && s.lastRunStatus === null && !s.nextExpectedAt;

/** The streams in use that this machine has. */
async function ownStreams(code: string): Promise<OwedStream[]> {
  const status = await accountServerFetch<{ streams?: OwedStream[] } | undefined>(
    '/account/api/v1/backups/status'
  );
  return (status?.streams ?? []).filter((s) => s.machineId === code && !s.replaced);
}

/** Of the streams that may end, those whose repository the timers on the machine leave out now. */
async function reallyEnded(leaving: OwedStream[], config: RdcConfig, machineName: string) {
  if (leaving.length === 0) return [];
  const out = forksOutOfTimers(await readDeployedSnapshots(machineName), config, machineName);
  return leaving
    .filter((s) => out.has(s.repositoryGuid ?? ''))
    .map(({ repositoryGuid, storeId = HOME_STORE_ID, nextExpectedAt }) => ({
      ...{ repositoryGuid, storeId, nextExpectedAt },
    }));
}

/** Tell the server, and warn when it could not be told. The schedule is deployed either way, so nothing here throws. */
export async function reportExpectations(
  machineName: string,
  specs: ScheduleUnitSpec[]
): Promise<void> {
  let named: string[] = [];
  try {
    const config = await configService.getCurrent();
    if (!config) return;
    const refs = new Map(repoRefs(config).map(({ ref, guid }) => [guid, ref]));
    const namesOf = (guids: string[]) => [...new Set(guids)].map((g) => refs.get(g) ?? g);
    const covered = coverageByGuid(specs, config, machineName);
    const out = knownForksByDatastore(config, machineName)
      .flatMap(({ guids }) => guids)
      .filter((guid) => !covered.has(guid));

    const code = (await machineCodesOf(machineName)).at(0);
    if (code === undefined) {
      // Without a code nothing was ever ended for this machine, so only a fork can be reported by mistake.
      if (out.length === 0) return;
      named = namesOf(out);
      throw new Error(t('commands.backup.schedule.expectationNoCode', { machine: machineName }));
    }

    const own = await ownStreams(code);
    const leaving = own.filter((s) => s.nextExpectedAt && out.includes(s.repositoryGuid ?? ''));
    const back = own.filter((s) => covered.has(s.repositoryGuid ?? '') && isEnded(s));
    named = namesOf([...leaving, ...back].map((s) => s.repositoryGuid ?? ''));
    const ended = await reallyEnded(leaving, config, machineName);
    if (ended.length === 0 && back.length === 0) return;
    const scheduled = scheduledRepositories(specs, config, machineName);
    await accountServerFetch('/account/api/v1/backups/expectations', {
      method: 'POST',
      body: { machineId: code, scheduled, ended },
    });
  } catch (error) {
    warnNotTold(machineName, named, error);
  }
}
