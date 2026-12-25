/**
 * Cross-reference pruner for the local config file.
 *
 * The schema has a few directed edges between named resource buckets that
 * silently go stale when a target is renamed or removed:
 *
 *   resources.machines.<m>.backupStrategies[]      → backupStrategies keys
 *   resources.backupStrategies.<s>.exclude[]       → repository names
 *   resources.backupStrategies.<s>.include[]       → repository names
 *
 * This module walks each edge and produces a cleaned `RdcConfig` (mutating
 * the input is OK, the caller deep-clones before calling) plus a structured
 * report of what was dropped and what raised a soft warning.
 *
 * AN INCLUDE LIST IS NOT LIKE THE OTHERS. What it names is backed up, so a name that leaves it is an app without a backup, and
 * a list without a name means every repository. Nothing in the config records that an app was renamed (that is done by hand), so:
 *
 *   the app under the old name                      what happens to the name
 *   ----------------------------------------------  --------------------------------------------------------------
 *   goes on under one new name, proven by the       the new name takes its place, here, in excludes and in targets
 *   network id that the old name left behind
 *   was deleted here (it is in the archive)         it leaves the list
 *   was deleted, and another one is restored of it  stays, and the new name is suggested
 *   nobody can say                                  stays, unless a person has said that it goes
 *   any, and nothing else would be in the list      stays
 *
 * One that stays makes the next `backup schedule` refuse it by name, while the timers that are there go on.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { parseRepoRef } from '../../utils/config-schema.js';

export interface DroppedRef {
  path: string;
  value: string;
  reason: string;
}

/** A name that was replaced by the one its app has now. */
export interface FollowedRef {
  path: string;
  from: string;
  to: string;
}

/** A name in an include list that nothing in the config answers to, and that stays. */
export interface KeptRef {
  strategy: string;
  value: string;
}

export interface RefsPruneResult {
  cleaned: RdcConfig;
  dropped: DroppedRef[];
  followed: FollowedRef[];
  kept: KeptRef[];
  warnings: string[];
}

type Strategy = NonNullable<RdcConfig['resources']>['backupStrategies'] extends infer M | undefined
  ? M extends Record<string, infer V>
    ? V
    : never
  : never;

type Machine = NonNullable<RdcConfig['resources']>['machines'] extends infer M | undefined
  ? M extends Record<string, infer V>
    ? V
    : never
  : never;

function pruneMachineStrategies(
  machineName: string,
  machine: Machine,
  strategyNames: Set<string>,
  dropped: DroppedRef[]
): void {
  if (!machine.backupStrategies) return;
  const kept = machine.backupStrategies.filter((strategy) => {
    if (strategyNames.has(strategy)) return true;
    dropped.push({
      path: `resources.machines.${machineName}.backupStrategies`,
      value: strategy,
      reason: 'strategy not found in resources.backupStrategies',
    });
    return false;
  });
  if (kept.length !== machine.backupStrategies.length) {
    machine.backupStrategies = kept.length > 0 ? kept : undefined;
  }
}

type Archive = NonNullable<NonNullable<RdcConfig['resources']>['deletedRepositories']>;

/** What is known about the repositories that a name can mean. */
interface Known {
  config: RdcConfig;
  live: Set<string>;
  archive: Archive;
}

const familyOf = (ref: string): string => parseRepoRef(ref).name;

const networkIdsOf = ({ config }: Known, name: string): number[] =>
  Object.values(config.state?.repos?.[name] ?? {}).flatMap(({ networkId }) =>
    networkId === undefined ? [] : [networkId]
  );

/** The name an app goes on under. A network id belongs to one repository, and a rename by hand leaves it with the old name too. */
function newNameOf(known: Known, old: string): string | undefined {
  const ids = networkIdsOf(known, old);
  const same = [...known.live].filter((name) =>
    networkIdsOf(known, name).some((id) => ids.includes(id))
  );
  return same.length === 1 ? same[0] : undefined;
}

/** Apps that were restored from the deleted one of this name. */
function restoredOf({ config, archive }: Known, old: string): string[] {
  const guids = archive.filter((r) => familyOf(r.name) === old).map((r) => r.repositoryGuid);
  return Object.entries(config.resources?.repositories ?? {}).flatMap(([name, { tags }]) =>
    Object.values(tags).some(({ restored, restoredFrom }) =>
      guids.includes(restored?.from ?? restoredFrom ?? '')
    )
      ? [name]
      : []
  );
}

const isArchived = ({ archive }: Known, name: string): boolean =>
  archive.some((record) => familyOf(record.name) === name);

/** Every name of a strategy whose app has a proven new one takes that. */
function followRenames(
  strategyName: string,
  strategy: Strategy,
  known: Known,
  followed: FollowedRef[]
): void {
  const at = `resources.backupStrategies.${strategyName}`;
  const follow = (ref: string, path: string): string => {
    const old = familyOf(ref);
    const name = known.live.has(old) ? undefined : newNameOf(known, old);
    if (name === undefined) return ref;
    const to = `${name}${ref.slice(old.length)}`;
    followed.push({ path, from: ref, to });
    return to;
  };
  if (strategy.include) strategy.include = strategy.include.map((r) => follow(r, `${at}.include`));
  if (strategy.exclude) strategy.exclude = strategy.exclude.map((r) => follow(r, `${at}.exclude`));
  if (strategy.repoTargets) {
    strategy.repoTargets = Object.fromEntries(
      Object.entries(strategy.repoTargets).map(([ref, target]) => [
        follow(ref, `${at}.repoTargets`),
        target,
      ])
    );
  }
}

const NOT_FOUND = 'repository not found in resources.repositories';

/** A name that leaves an exclude list only makes a backup larger. */
function pruneExcludes(
  strategyName: string,
  strategy: Strategy,
  { live }: Known,
  dropped: DroppedRef[]
): void {
  const gone = (strategy.exclude ?? []).filter((ref) => !live.has(familyOf(ref)));
  if (gone.length === 0) return;
  const path = `resources.backupStrategies.${strategyName}.exclude`;
  dropped.push(...gone.map((value) => ({ path, value, reason: NOT_FOUND })));
  const kept = strategy.exclude?.filter((ref) => !gone.includes(ref)) ?? [];
  strategy.exclude = kept.length > 0 ? kept : undefined;
}

/** See the table at the top. The names that stay are answered, with what to say about them. */
function pruneIncludes(
  strategyName: string,
  strategy: Strategy,
  known: Known,
  dropIncludes: boolean,
  dropped: DroppedRef[]
): { kept: string[]; warnings: string[] } {
  const include = strategy.include ?? [];
  const live = include.filter((ref) => known.live.has(familyOf(ref)));
  const gone = include.filter((ref) => !live.includes(ref));
  if (gone.length === 0) return { kept: [], warnings: [] };
  const settle = (names: string[]) =>
    `rdc backup strategy set ${strategyName} --include ${[...live, ...names].join(',')}`;
  if (live.length === 0) {
    const names = gone.map((ref) => `"${ref}"`).join(', ');
    return {
      kept: gone,
      warnings: [
        `Strategy "${strategyName}" backs up only ${names}, and nothing of that is in this config. It is left as it is, because an empty list means every repository. If the app has a new name: ${settle(['<name>'])}. If the strategy is not needed any more: rdc backup strategy remove ${strategyName} --unbind`,
      ],
    };
  }
  const stays = (ref: string): boolean => {
    if (dropIncludes) return false;
    const old = familyOf(ref);
    return !isArchived(known, old) || restoredOf(known, old).length > 0;
  };
  const kept = gone.filter(stays);
  const path = `resources.backupStrategies.${strategyName}.include`;
  const leaves = gone.filter((ref) => !kept.includes(ref));
  dropped.push(...leaves.map((value) => ({ path, value, reason: NOT_FOUND })));
  strategy.include = include.filter((ref) => !leaves.includes(ref));
  const warnings = kept.map((ref) => {
    const next = restoredOf(known, familyOf(ref));
    const hint = next.map((name) => ` "${name}" was restored from it.`).join('');
    return `Strategy "${strategyName}" backs up "${ref}", which is not in this config any more.${hint} It stays in the list, because an app that was renamed would lose its backup without a word. To settle it: ${settle(next.length === 1 ? next : ['<name>'])}, or without the last name when nothing takes its place`;
  });
  return { kept, warnings };
}

/** `archive` is for a run that has already emptied the one of the config. */
export function pruneDanglingRefs(
  config: RdcConfig,
  { dropIncludes = false, archive }: { dropIncludes?: boolean; archive?: Archive } = {}
): RefsPruneResult {
  const dropped: DroppedRef[] = [];
  const followed: FollowedRef[] = [];
  const kept: KeptRef[] = [];
  const warnings: string[] = [];

  const strategies = config.resources?.backupStrategies ?? {};
  const known: Known = {
    ...{ config, archive: archive ?? config.resources?.deletedRepositories ?? [] },
    live: new Set(Object.keys(config.resources?.repositories ?? {}).map(familyOf)),
  };

  const strategyNames = new Set(Object.keys(strategies));
  for (const [name, machine] of Object.entries(config.resources?.machines ?? {})) {
    pruneMachineStrategies(name, machine, strategyNames, dropped);
  }

  for (const [name, strategy] of Object.entries(strategies)) {
    followRenames(name, strategy, known, followed);
    pruneExcludes(name, strategy, known, dropped);
    const stays = pruneIncludes(name, strategy, known, dropIncludes, dropped);
    kept.push(...stays.kept.map((value) => ({ strategy: name, value })));
    warnings.push(...stays.warnings);
  }

  return { cleaned: config, dropped, followed, kept, warnings };
}
