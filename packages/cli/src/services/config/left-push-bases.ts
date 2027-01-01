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

/** These are not on the machine any more, or an app by now. */
interface Settled {
  machine: string;
  bases: readonly string[];
}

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

/** What all push records of a config name. One without an entry is that of the archived app with this name, where there is one. */
export function basesInRecords(config: Pick<RdcConfig, 'state' | 'resources'>): LeftBase[] {
  const { repositories, deletedRepositories = [] } = config.resources ?? {};
  return Object.entries(config.state?.repos ?? {}).flatMap(([family, tags]) =>
    Object.entries(tags).flatMap(([tag, { pushState }]) => {
      const entry = repositories?.[family]?.tags[tag];
      const { repositoryGuid = '', placement } = entry
        ? { ...entry, placement: repositories[family].placement }
        : (deletedRepositories.filter((one) => one.name === family && one.tag === tag).at(-1) ??
          {});
      return basesNamedBy(config, `${family}:${tag}`, { repositoryGuid, placement, pushState });
    })
  );
}

/** Every base copy that a config names, by its GUID in lowercase: in the push records, and in the list. With the entry it was pushed for. */
export function basesIn(
  config: Pick<RdcConfig, 'state' | 'resources' | 'leftCopies'> | null
): Map<string, string> {
  const bases = basesInRecords(config ?? {}).map(({ base, repository }) => [base, repository]);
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
  change: (list: LeftPushBases) => LeftPushBases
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

/**
 * Entries or their push records leave the config: what these still name is written down before. It throws when that cannot be written,
 * and then the caller takes nothing out.
 */
export async function noteBasesOf(
  configName: string,
  entries: readonly (readonly [name: string, record: Pushed])[]
): Promise<void> {
  if (entries.every(([name, record]) => basesNamedBy({}, name, record).length === 0)) return;
  await editLeftCopies(configName, 'pushBases', (list, config) =>
    withLeftBases(
      list,
      entries.flatMap(([name, record]) => basesNamedBy(config, name, record))
    )
  );
}

/** The list without what is settled. One that is on no machine leaves it. */
function withoutSettled(list: LeftPushBases, settled: readonly Settled[]): LeftPushBases {
  const isSettled = (base: string, at: string): boolean =>
    settled.some(
      ({ machine, bases }) =>
        machine === at && bases.some((one) => one.toLowerCase() === base.toLowerCase())
    );
  return Object.fromEntries(
    Object.entries(list).flatMap(([base, one]) => {
      const machines = one.machines.filter((at) => !isSettled(base, at));
      return machines.length > 0 ? [[base, { ...one, machines }]] : [];
    })
  );
}

/** Take out what is settled, and put in what stays. False when the config could not be written. */
export const settleLeftBases = (
  configName: string,
  settled: readonly Settled[],
  stays: readonly LeftBase[] = []
): Promise<boolean> =>
  edit(configName, (list) => withLeftBases(withoutSettled(list, settled), stays));

/** A prune of the config drops entries and push records. Every name that no record has any more goes to the list, in the same write. */
export function keepBaseNames(config: RdcConfig, before: readonly LeftBase[]): void {
  const named = new Set(basesInRecords(config).map(({ base }) => base));
  const lost = before.filter(({ base }) => !named.has(base));
  if (lost.length === 0) return;
  const pushBases = withLeftBases(config.leftCopies?.pushBases, lost);
  config.leftCopies = { ...config.leftCopies, pushBases };
}
