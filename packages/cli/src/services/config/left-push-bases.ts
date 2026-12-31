/**
 * The base copies of pushes that are still on a machine, while the push record that named them is gone.
 *
 * A push keeps the sent image on both machines, so that the next one sends only the difference. The record of the push names it. When
 * the record goes first (an archived entry has none), its name comes here, so that `machine prune <machine> --push-bases` still knows
 * it for certain. One list serves the entries in use and the archived ones.
 */

import type { RdcConfig, RepositoryConfig } from '../../types/index.js';
import { editLeftCopies } from './left-copies.js';
import { placementMachine } from './machine-gone-repos.js';
import { reportStateWriteRefused } from './state-write-failure.js';

/** By the GUID of the base copy, as the config has it (`leftCopies.pushBases`). */
interface LeftPushBases {
  [base: string]: { repository: string; guid: string; machines: string[]; since: string };
}

/** The part of an entry that says where its base copies are. */
type Pushed = Pick<RepositoryConfig, 'repositoryGuid' | 'placement' | 'pushState'>;

export interface LeftBase {
  base: string;
  /** The app or the fork that was pushed: its name, and its GUID. */
  repository: string;
  guid: string;
  machines: readonly string[];
}

/** The list with these in it. One that is there already gets the machines of both. */
export function withLeftBases(
  list: LeftPushBases | undefined,
  bases: readonly LeftBase[]
): LeftPushBases {
  const next = { ...list };
  const since = new Date().toISOString();
  for (const { base, repository, guid, machines } of bases) {
    const known = next[base];
    next[base] = {
      ...{ repository, guid, since },
      ...known,
      machines: [...new Set([...(known?.machines ?? []), ...machines])],
    };
  }
  return next;
}

/** What the push records of an entry name, each on the machine of the entry and on the one that it was pushed to. */
export function basesNamedBy(
  config: Pick<RdcConfig, 'state'>,
  repository: string,
  { repositoryGuid: guid, placement, pushState }: Pushed,
  only?: readonly string[]
): LeftBase[] {
  const home = placementMachine(config, placement);
  return Object.entries(pushState ?? {}).flatMap(([machine, { verifiedBase: base }]) => {
    if (base === undefined || only?.includes(machine) === false) return [];
    const machines = [home, machine].filter((one): one is string => one !== undefined);
    return [{ base, repository, guid, machines }];
  });
}

/** Every base copy that a config names, by its GUID in lowercase: in the push records, and in the list. With the entry it was pushed for. */
export function basesIn(
  config: Pick<RdcConfig, 'state' | 'leftCopies'> | null
): Map<string, string> {
  const bases = Object.entries(config?.state?.repos ?? {}).flatMap(([family, tags]) =>
    Object.entries(tags).flatMap(([tag, { pushState }]) =>
      Object.values(pushState ?? {}).map(({ verifiedBase }) => [verifiedBase, `${family}:${tag}`])
    )
  );
  const left = Object.entries(config?.leftCopies?.pushBases ?? {}).map(([base, { repository }]) => [
    base,
    repository,
  ]);
  return new Map(
    [...bases, ...left].flatMap(([base, repository = '']) =>
      base ? [[base.toLowerCase(), repository]] : []
    )
  );
}

/** Change the list. False when the config could not be written. */
async function edit(
  configName: string,
  change: (list: LeftPushBases, config: RdcConfig) => LeftPushBases
): Promise<boolean> {
  try {
    await editLeftCopies(configName, 'pushBases', change);
    return true;
  } catch (error) {
    reportStateWriteRefused(error);
    return false;
  }
}

export const noteLeftBases = (configName: string, bases: readonly LeftBase[]): Promise<boolean> =>
  edit(configName, (list) => withLeftBases(list, bases));

/** Entries go to the archive, which has no push records: what these still name is written down. */
export async function noteBasesOf(
  configName: string,
  entries: readonly (readonly [name: string, record: Pushed])[]
): Promise<void> {
  if (entries.every(([name, record]) => basesNamedBy({}, name, record).length === 0)) return;
  await edit(configName, (list, config) =>
    withLeftBases(
      list,
      entries.flatMap(([name, record]) => basesNamedBy(config, name, record))
    )
  );
}

/** These are not on `machine` any more. One that is on no machine leaves the list. */
export async function dropLeftBases(
  configName: string,
  machine: string,
  bases: readonly string[]
): Promise<void> {
  const gone = new Set(bases);
  await edit(configName, (list) =>
    Object.fromEntries(
      Object.entries(list).flatMap(([base, one]) => {
        const machines = one.machines.filter((at) => at !== machine || !gone.has(base));
        return machines.length > 0 ? [[base, { ...one, machines }]] : [];
      })
    )
  );
}
