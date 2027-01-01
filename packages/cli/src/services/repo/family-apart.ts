/**
 * The members of a family that are on another machine than the config says.
 *
 * The config has one place for an app and its forks. An app that comes back at its old home sets that place, and a fork at the other
 * machine stays where it is. Nothing is lost by that, but until somebody settles it no command finds the fork by its name.
 */

import type { RepositoryConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { isKnownFork } from '../config/grand-tag.js';
import { entryOf, listDeleted, sameGuid } from './deleted-week.js';
import { guidsOn, livesOn } from './kept-disks.js';
import { machineOf } from './machine-of.js';
import type { Returning } from './undelete.js';

/** One that is, or will be, away from the place of its family. */
export interface Apart {
  name: string;
  guid: string;
  /** Where it lives. */
  machine: string;
  /** A delete ends it at once. Anything but a fork is kept for the week. */
  isCopy: boolean;
  /** False when that machine could not be asked. */
  isSure: boolean;
  /** The old home still keeps a disk of it from before the move. */
  isKeptHere: boolean;
}

/** The copy that the app left behind at the place it was moved to. */
export type NewerCopy =
  | { is: 'kept'; machine: string; until: string | null }
  /** That machine could not be asked, so nobody knows. */
  | { is: 'unknown'; machine: string };

/** What does not come back with an app: the members of its family elsewhere, and the newer copy of itself. */
export interface Left {
  apart: Apart[];
  newer?: NewerCopy;
}

type Entry = { name: string; config: RepositoryConfig };

const familyOf = (name: string): string => name.split(':')[0];

/** What will be apart once `returning` is back: its forks, or itself when it is a fork whose app is elsewhere. */
export async function findApart(returning: Returning): Promise<Apart[]> {
  const { guid, name, machine } = returning;
  const all = await configService.listRepositories();
  const others = all.filter(
    (one) => familyOf(one.name) === familyOf(name) && !sameGuid(one.config.repositoryGuid, guid)
  );
  const [first] = others;
  const home = first && (await machineOf(first.config.placement));
  if (!first || home === undefined || home === machine) return [];
  const own = all.find((one) => sameGuid(one.config.repositoryGuid, guid))?.config;
  if (isKnownFork(own ?? returning.record ?? { repositoryGuid: guid })) {
    return [{ name, guid, machine, isCopy: true, isSure: true, isKeptHere: false }];
  }
  const kept = await listDeleted(machine, { asIs: true, olderHasNone: true }).catch(
    () => undefined
  );
  const asked = await Promise.all(others.map((one) => askAbout(one, home)));
  return asked.flatMap((one) =>
    one ? [{ ...one, isKeptHere: kept !== undefined && entryOf(kept, one.guid) !== undefined }] : []
  );
}

async function askAbout(
  { name, config }: Entry,
  machine: string
): Promise<Omit<Apart, 'isKeptHere'> | undefined> {
  const guid = config.repositoryGuid;
  const lives = await livesOn(guid, machine).catch(() => undefined);
  return lives === false
    ? undefined
    : { name, guid, machine, isCopy: isKnownFork(config), isSure: lives === true };
}

/** The copy that `to`, the target of the move, keeps of a repository that was deleted there. Undefined when it says that it has none. */
export async function newerCopyOn(to: string, guid: string): Promise<NewerCopy | undefined> {
  try {
    const list = await listDeleted(to, { repository: guid, asIs: true });
    const entry = entryOf(list, guid);
    if (entry) return { is: 'kept', machine: to, until: entry.earliestEnd ?? entry.until };
    return list.error === null ? undefined : { is: 'unknown', machine: to };
  } catch {
    return { is: 'unknown', machine: to };
  }
}

/** A repository that lives on another machine than `home`, where the config has it. */
export interface Stranger {
  name: string;
  home: string;
}

/** The repositories of the config that live on `machine` while their family has another place. Throws when `machine` is silent. */
export async function strangersOn(machine: string): Promise<string[]> {
  return (await strangersAmong(await guidsOn(machine), machine)).map(({ name }) => name);
}

/** The same for a caller that has the list of `machine` already. `here`: the GUIDs that live there, in lowercase. */
export async function strangersAmong(
  here: ReadonlySet<string>,
  machine: string
): Promise<Stranger[]> {
  const found: Stranger[] = [];
  for (const { name, config } of await configService.listRepositories()) {
    if (!here.has(config.repositoryGuid.toLowerCase())) continue;
    const home = await machineOf(config.placement);
    if (home === undefined || home === machine) continue;
    // A copy that a push has sent is no stranger while the repository is at home.
    if (await livesOn(config.repositoryGuid, home).catch(() => false)) continue;
    found.push({ name, home });
  }
  return found;
}
