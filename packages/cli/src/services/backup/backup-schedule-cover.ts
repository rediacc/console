/**
 * What a deploy takes away from the scheduled backup of the originals. The cover of each original counts, not the number
 * of timers: a strategy that is unbound beside another one, a new exclusion or a destination that is switched off can
 * each be the end of an original's backups, while new destinations and names, or a fork that leaves, are not.
 *
 * A timer that hardly ever fires is as good as none, and the account server believes the time it is told, so how often an
 * original is backed up counts too: the longest time between two backups, and their number, by all its timers together and
 * at the times at which these really run. Another hour with the same rhythm changes nothing, and two timers that run at
 * the same time are one backup. Where the times of the old timers cannot be read, the gap that each names has to do.
 *
 * Everything short of proof counts against the deploy. A repository that this config does not know may be an original of
 * another config, and so may one that it records as a fork without having the original here. Timers that cannot be read
 * count as covering everything until now. A gap that they do not say counts as one day: a daily backup is no reason to
 * hold a deploy up, and one that hardly ever runs is; that nobody could compare is said all the same. A repository that
 * was deleted here, that lives on another machine, or whose datastore the config records as away has nothing left here
 * to back up.
 */

import { RPO_MAX_SECONDS } from '@rediacc/shared/backup/duration';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { namedDatastoreMount } from '../cluster/cluster-target.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { formatSpan } from './backup-schedule-coverage.js';
import {
  type DeployedSnapshot,
  leavingForks,
  parseSnapshots,
  readDeployedSnapshots,
  takesIn,
} from './backup-schedule-deployed.js';
import {
  promisedGapSeconds,
  type Rhythm as RealRhythm,
  rhythmOf,
} from './backup-schedule-interval.js';
import { isMadeByThisRun } from './backup-schedule-repo-change.js';
import { assertMayStopBackups } from './backup-schedule-stop.js';
import {
  coverageByGuid,
  forksWithoutOriginal,
  originalsByDatastore,
  repoRefs,
  type ScheduleUnitSpec,
  scheduleDatastoresFor,
} from './backup-schedule-targets.js';
import { cronToOnCalendar } from './backup-schedule-unit-generator.js';

/** One deploy: the timers before it, and the config and units after it. */
interface Deploy {
  /** Undefined: the timers could not be read. */
  deployed: DeployedSnapshot[] | undefined;
  /** The units that are written, which are those with a destination that is on (computeDesiredUnits). */
  written: ScheduleUnitSpec[];
  /** The schedules that cover each repository after the deploy. */
  covered: Map<string, string[]>;
  config: RdcConfig;
  machineName: string;
  /** The datastores on which the machine lists no repository: nothing there loses a backup. */
  empty: readonly string[];
}

const unknownOn = (datastore: string): string =>
  t('commands.backup.schedule.coverUnknown', { datastore });

/** A repository as a person reads it. */
function namesIn(config: RdcConfig): (guid: string) => string {
  const refs = new Map(repoRefs(config).map(({ ref, guid }) => [guid, ref]));
  return (guid) => `${refs.get(guid) ?? guid} (${guid})`;
}

/**
 * Whether the config records that the named datastore mounted at `path` is not on the machine now: detached, or attached
 * to another one. What the config does not know, or has no record of a place for, can still be here.
 */
function isRecordedAway(path: string, config: RdcConfig, machineName: string): boolean {
  if (scheduleDatastoresFor(config, machineName).some((ds) => ds.path === path)) return false;
  const known = config.resources?.datastores ?? {};
  return Object.entries(config.state?.datastores ?? {}).some(
    ([key, { attachedTo, lastHolder }]) =>
      key in known &&
      known[key].backend.kind !== 'local' &&
      namedDatastoreMount(key) === path &&
      attachedTo !== machineName &&
      (attachedTo ?? lastHolder) !== undefined
  );
}

/** The timers without a list on a datastore: they alone cover what this config does not know. */
const wideOn = (written: ScheduleUnitSpec[], path: string | undefined): ScheduleUnitSpec[] =>
  written.filter((s) => !s.scope.include && s.datastore.path === path);

/** The repositories that the timers name and this config does not record, with their datastores. */
function strangersOf({ deployed, config }: Deploy): Map<string, Set<string | undefined>> {
  const recorded = new Set([
    ...repoRefs(config).map(({ guid }) => guid),
    ...(config.resources?.deletedRepositories ?? []).map((r) => r.repositoryGuid),
  ]);
  const strangers = new Map<string, Set<string | undefined>>();
  for (const { include, datastore } of deployed ?? []) {
    for (const guid of include) {
      if (recorded.has(guid)) continue;
      strangers.set(guid, new Set([...(strangers.get(guid) ?? []), datastore]));
    }
  }
  return strangers;
}

/** What loses its scheduled backup. */
function lostCover(deploy: Deploy): string[] {
  const { deployed, written, covered, config, machineName, empty } = deploy;
  const originals = originalsByDatastore(config, machineName);
  const wasCovered = (path: string, guid: string): boolean =>
    deployed?.some((snapshot) => takesIn(snapshot, path, guid)) ?? true;
  const known = originals.flatMap(({ path, guids }) =>
    guids.filter((guid) => !covered.has(guid) && wasCovered(path, guid))
  );

  const strangers = [...strangersOf(deploy)]
    .filter(([, paths]) => ![...paths].some((path) => wideOn(written, path).length > 0))
    .map(([guid]) => guid);

  const wereWide = deployed
    ? deployed.flatMap(({ include, datastore }) =>
        include.size === 0 && datastore !== undefined ? [datastore] : []
      )
    : originals.map(({ path }) => path);
  const narrowed = wereWide.filter(
    (path) =>
      wideOn(written, path).length === 0 &&
      !empty.includes(path) &&
      !isRecordedAway(path, config, machineName)
  );
  return [
    ...new Set(known.map(namesIn(config))),
    ...strangers,
    ...[...new Set(narrowed)].map(unknownOn),
  ];
}

/** How often one original was backed up, and how often it is from now on. */
interface Rhythm {
  name: string;
  /** Undefined: the timers could not be read. */
  before: DeployedSnapshot[] | undefined;
  /** One schedule for each timer. */
  schedules: string[];
}

/** Everything that a timer covered and covers still. */
function rhythms(deploy: Deploy): Rhythm[] {
  const { deployed, written, covered, config, machineName } = deploy;
  const nameOf = namesIn(config);
  const all = originalsByDatastore(config, machineName).flatMap(({ path, guids }) => [
    ...guids.map((guid) => ({
      name: nameOf(guid),
      before: deployed?.filter((snapshot) => takesIn(snapshot, path, guid)),
      schedules: covered.get(guid) ?? [],
    })),
    {
      name: unknownOn(path),
      before: deployed?.filter((s) => s.include.size === 0 && s.datastore === path),
      schedules: wideOn(written, path).map(({ schedule }) => schedule),
    },
  ]);
  const strangers = [...strangersOf(deploy)].map(([guid, paths]) => ({
    name: guid,
    before: deployed?.filter((s) => [...paths].some((path) => takesIn(s, path ?? '', guid))),
    schedules: [...paths].flatMap((path) => wideOn(written, path).map(({ schedule }) => schedule)),
  }));
  return [...all, ...strangers].filter(
    ({ before, schedules }) => before?.length !== 0 && schedules.length > 0
  );
}

const span = (gap = Number.POSITIVE_INFINITY): string =>
  Number.isFinite(gap) ? formatSpan(gap) : t('commands.backup.schedule.coverGapUnknown');

/** The calendar lines of a new timer, and none for a cron that makes no timer. */
function calendarOf(schedule: string): string[] {
  try {
    return cronToOnCalendar(schedule).split('\nOnCalendar=');
  } catch {
    return [];
  }
}

/** All timers of before and all of the new ones, each as one rhythm. Undefined where the old calendars cannot be read. */
function bothRhythms({ before, schedules }: Rhythm): [RealRhythm, RealRhythm] | undefined {
  if (!before || before.some(({ calendar }) => calendar.length === 0)) return undefined;
  const old = rhythmOf(before.flatMap(({ calendar }) => calendar));
  const isNever = schedules.every((schedule) => calendarOf(schedule).length === 0);
  const now = isNever
    ? { gapSeconds: Number.POSITIVE_INFINITY, perWeek: 0 }
    : rhythmOf(schedules.flatMap(calendarOf));
  return old && now ? [old, now] : undefined;
}

/** A turn of a week or a year inside the counted time is no loss. */
const SAME_COUNT = 0.99;

/** What is backed up less often than until now, by the times at which its timers really run. */
function thinnedByTimes(name: string, [old, now]: [RealRhythm, RealRhythm]): string[] {
  if (now.gapSeconds > old.gapSeconds) {
    const vars = { name, before: span(old.gapSeconds), after: span(now.gapSeconds) };
    return [t('commands.backup.schedule.coverGap', vars)];
  }
  if (now.perWeek >= old.perWeek * SAME_COUNT) return [];
  const count = (perWeek: number) => String(Number(perWeek.toFixed(1)));
  const vars = { name, before: count(old.perWeek), after: count(now.perWeek) };
  return [t('commands.backup.schedule.coverRarer', vars)];
}

/**
 * The same where the times of the old timers are not known, by the gap that each of them names. Several of them are taken
 * as evenly spread, so that fewer timers need a gap that is shorter by as much. What stays open then: as many timers as
 * before that all move to one hour, and one that runs less often inside its longest gap. Both are said, not refused.
 */
function thinnedByGaps({ name, before, schedules }: Rhythm): string[] {
  const old = (before ?? [{ gapSeconds: undefined }]).map(({ gapSeconds }) => gapSeconds);
  const was = Math.min(...old.map((gap) => gap ?? RPO_MAX_SECONDS));
  const willBe = Math.min(...schedules.map(promisedGapSeconds));
  if (willBe > was) {
    const vars = {
      before: span(old.some((gap) => gap !== undefined) ? was : undefined),
      after: span(willBe),
    };
    return [t('commands.backup.schedule.coverGap', { name, ...vars })];
  }
  const timers = new Set(before?.map(({ unit }) => unit)).size;
  if (schedules.length >= timers || willBe <= was / timers) return [];
  const vars = { before: timers, after: schedules.length };
  return [t('commands.backup.schedule.coverFewer', { name, ...vars })];
}

function thinned(rhythm: Rhythm): string[] {
  const both = bothRhythms(rhythm);
  return both ? thinnedByTimes(rhythm.name, both) : thinnedByGaps(rhythm);
}

/** Whether nobody can tell at which times it was backed up, and so not for sure whether this is less often. */
const isUnread = (rhythm: Rhythm): boolean => bothRhythms(rhythm) === undefined;

/** The forks that the timers stop taking in although this config cannot tell whose original they are. */
function doubtfulForks(answer: string, { covered, config, machineName }: Deploy): string[] {
  const leaving = leavingForks(answer, new Set(covered.keys()), config, machineName)
    .map(({ guid }) => guid)
    .filter((guid) => !isMadeByThisRun(guid));
  return [...forksWithoutOriginal(new Set(leaving), config, machineName)].map(namesIn(config));
}

/**
 * Before a deploy changes anything: an agent is refused when an original loses its last scheduled backup or gets it less
 * often. A person is not asked, and the result names what it is. Warnings, so that a JSON answer has them. The forks have
 * a warning of their own (warnOfForksLeftOut), so only the refusal names them here.
 */
export async function guardOriginalsCover(
  machineName: string,
  specs: ScheduleUnitSpec[],
  options: { dryRun?: boolean; adoptOrigin?: boolean; force?: boolean },
  empty: readonly string[] = []
): Promise<void> {
  const config = await configService.getCurrent();
  if (!config) return;
  const answer = await readDeployedSnapshots(machineName).catch(() => undefined);
  const written = specs.filter((s) => s.strategy.destinations.some((d) => d.enabled !== false));
  const deploy: Deploy = {
    deployed: answer === undefined ? undefined : parseSnapshots(answer),
    ...{ written, covered: coverageByGuid(written, config, machineName), config, machineName },
    empty,
  };
  type Loss = 'coverEnds' | 'coverEndsUnread' | 'coverThins' | 'coverThinsUnread' | 'coverForkEnds';
  const say = (key: Loss, repos: string[]): string[] =>
    repos.length === 0
      ? []
      : [
          t(`commands.backup.schedule.${key}`, {
            ...{ machine: machineName, repos: repos.join(', ') },
          }),
        ];
  const isRead = answer !== undefined;
  const ends = say(isRead ? 'coverEnds' : 'coverEndsUnread', lostCover(deploy));
  const compared = rhythms(deploy).map((r) => ({ ...r, thinned: thinned(r) }));
  const less = compared.flatMap((r) => r.thinned);
  const thins = say(isRead ? 'coverThins' : 'coverThinsUnread', less);
  // Those that are named as rarer say it themselves.
  const unread = compared.filter((r) => r.thinned.length === 0 && isUnread(r));
  const sayUnread = (): void => {
    if (unread.length === 0) return;
    const repos = unread.map(({ name }) => name).join(', ');
    outputService.warn(t('commands.backup.schedule.coverUnread', { machine: machineName, repos }));
  };
  const forks = say('coverForkEnds', isRead ? doubtfulForks(answer, deploy) : []);
  const all = [...ends, ...thins, ...forks];
  if (all.length === 0) {
    sayUnread();
    return;
  }

  const again = `rdc backup schedule -m ${machineName}`;
  if (!options.dryRun) {
    const more = [options.adoptOrigin && ' --adopt-origin', options.force && ' --force'];
    await assertMayStopBackups({
      ...{ machineName, stops: all.join('. '), command: again + more.filter(Boolean).join('') },
      ...{ isSaid: false, personIsTold: true },
    });
  }
  const warn = (key: 'coverEnded' | 'coverThinned', [stops]: string[]): void => {
    if (stops) {
      outputService.warn(t(`commands.backup.schedule.${key}`, { stops, command: again }));
    }
  };
  warn('coverEnded', ends);
  warn('coverThinned', thins);
  sayUnread();
}
