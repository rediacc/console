/**
 * What a schedule render needs of the config that a hosted run may not hold.
 *
 * A run through the hosted executor works on a slice of the config: the resources its command names and what those
 * reference (shared config-slices). The reconcile compares the machine with everything the config says about it and
 * REMOVES units it does not expect, so a render from a slice that lacks a repository a strategy names, or a datastore
 * of the machine, would fail on a name the config does hold, or delete that datastore's units. These checks name what
 * is missing instead, before the machine is touched. A run on a whole config is never checked.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { leafPointer } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { isForkConfig } from '../config/grand-tag.js';
import { outputService } from '../core/output.js';
import { currentRequestConfig } from '../core/request-context.js';
import { listRemoteUnitPaths, parseStrategyFromPath } from './backup-schedule-reconcile.js';
import { knownForks, type ScheduledStrategy } from './backup-schedule-targets.js';

type Section = 'backupStrategies' | 'repositories' | 'datastores';

/** A hosted run's view of one machine's schedule. */
export interface ScheduleSlice {
  config: RdcConfig;
  /** The names of the strategies the machine binds. */
  bound: string[];
  /** Pointers of the entries the units are rendered from that the slice does not carry, sorted. */
  missing: string[];
  /**
   * Whether a change of a repository this run carries can move a unit. The slice always carries the repository its
   * command names, so false means the schedule stays right as it is: no bound strategy names a carried one, and none
   * that covers every original has to leave a carried fork out.
   */
  mayMove: boolean;
}

/** The families a strategy's include and exclude lists and per-repo targets name. */
function namedFamilies(strategy: ScheduledStrategy): string[] {
  const refs = [
    ...(strategy.include ?? []),
    ...(strategy.exclude ?? []),
    ...Object.keys(strategy.repoTargets ?? {}),
  ];
  return refs.map((ref) => ref.split(':')[0]);
}

const sorted = (pointers: Iterable<string>): string[] =>
  [...new Set(pointers)].sort((a, b) => a.localeCompare(b));

/**
 * What the bound strategies need that the slice lacks, and whether the carried repositories can move a unit. A strategy
 * without an include list excludes every fork of the config, so only all of its repositories render it.
 */
function strategyGaps(
  bound: string[],
  strategies: Record<string, ScheduledStrategy> | undefined,
  carries: (section: Section, name: string) => boolean,
  hasFork: boolean
): { missing: string[]; mayMove: boolean } {
  const lost = bound.filter((name) => !carries('backupStrategies', name));
  const enabled = bound
    .filter((name) => !lost.includes(name))
    .map((name) => strategies?.[name])
    .filter((strategy) => strategy !== undefined && strategy.enabled !== false)
    .map((strategy) => strategy as ScheduledStrategy);
  const families = enabled.flatMap(namedFamilies);
  const leavesForksOut = enabled.some((s) => !s.include?.length && !s.includeForks);
  return {
    missing: [
      ...lost.map((name) => leafPointer('backupStrategies', name)),
      ...families
        .filter((family) => !carries('repositories', family))
        .map((family) => leafPointer('repositories', family)),
      ...(leavesForksOut ? ['/repositories'] : []),
    ],
    mayMove:
      lost.length > 0 ||
      families.some((family) => carries('repositories', family)) ||
      (leavesForksOut && hasFork),
  };
}

/**
 * Whether a carried repository is a fork, or was one: what is left when its original is deleted counts as the original,
 * and the timers still exclude it. A restored app looks the same and was never excluded, and is under `latest`.
 */
function carriesFork(config: RdcConfig): boolean {
  if (knownForks(config).size > 0) return true;
  return Object.values(config.resources?.repositories ?? {}).some(({ tags }) =>
    Object.entries(tags).some(
      ([tag, record]) => tag !== DEFAULTS.REPOSITORY.TAG && isForkConfig(record)
    )
  );
}

/** The slice this run renders `machineName`'s schedule from, or undefined for a run that holds its whole config. */
export async function scheduleSliceOf(machineName: string): Promise<ScheduleSlice | undefined> {
  const config = currentRequestConfig()?.config;
  if (!config) return undefined;
  // Loaded in a request only: a laptop run never opens a slice.
  const { sliceRecorderOf } = await import('../serve/sliced-config.js');
  const pointers = sliceRecorderOf(config)?.pointers;
  if (!pointers) return undefined;

  const resources = config.resources ?? {};
  // An entry the slice names but the document lacks is absent from the config itself: the render reports that one.
  const carries = (section: Section, name: string): boolean =>
    pointers.has(leafPointer(section, name)) || name in (resources[section] ?? {});

  const bound = resources.machines?.[machineName]?.backupStrategies ?? [];
  const { missing, mayMove } = strategyGaps(
    bound,
    resources.backupStrategies,
    carries,
    carriesFork(config)
  );
  // `backup schedule` names a machine only, so its slice may hold no repository at all, and the licence refresh before the push knows none of those it finds on the machine.
  const anyRepository =
    Object.keys(resources.repositories ?? {}).length > 0 ||
    [...pointers].some((pointer) => pointer.startsWith('/repositories/'));
  if (!anyRepository && missing.length === 0) missing.push('/repositories');
  const attached = Object.entries(config.state?.datastores ?? {})
    .filter(([key, state]) => state.attachedTo === machineName && !carries('datastores', key))
    .map(([key]) => leafPointer('datastores', key));
  missing.push(...attached);
  return { config, bound, missing: sorted(missing), mayMove };
}

/**
 * `backup status` in a hosted run whose slice lacks repositories the units are rendered from: whether the timers leave
 * out an app, or still take in a fork, cannot be compared there. Said as a warning, and the exit code stays as it is.
 */
export async function warnWhenExclusionsUnchecked(machineName: string): Promise<void> {
  const slice = await scheduleSliceOf(machineName);
  if (!slice?.missing.some((p) => p === '/repositories' || p.startsWith('/repositories/'))) return;
  outputService.warn(t('commands.backup.status.exclusionsNotChecked', { machine: machineName }));
}

/** The datastore part of a unit name after `<strategy>.ds.`, without the per-repo, verify and alert suffixes. */
function datastorePart(rest: string): string {
  return rest
    .split('.repo.')[0]
    .replace(/\.alert$/, '')
    .replace(/\.verify$/, '');
}

/**
 * The datastores that have deployed units of a bound strategy and that the slice does not carry. The slice cannot say
 * a machine has a named local datastore, so the machine's own units do.
 */
export function uncarriedUnitDatastores(slice: ScheduleSlice, unitPaths: string[]): string[] {
  const known = new Set(
    Object.keys(slice.config.resources?.datastores ?? {}).map((key) => key.replaceAll(':', '.'))
  );
  const missing: string[] = [];
  for (const path of unitPaths) {
    const unit = parseStrategyFromPath(path)?.strategy;
    const prefix = slice.bound.map((name) => `${name}.ds.`).find((p) => unit?.startsWith(p));
    if (unit === undefined || prefix === undefined) continue;
    const part = datastorePart(unit.slice(prefix.length));
    if (!known.has(part)) missing.push(leafPointer('datastores', part));
  }
  return sorted(missing);
}

/** {@link uncarriedUnitDatastores} over the units the machine holds. */
export async function readUncarriedDatastores(
  slice: ScheduleSlice,
  sftp: SFTPClient
): Promise<string[]> {
  return uncarriedUnitDatastores(slice, await listRemoteUnitPaths(sftp));
}
