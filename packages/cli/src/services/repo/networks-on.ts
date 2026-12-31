/**
 * The networks of the apps on a machine, as that machine says it. The config has the number of an app for its own place alone: a pushed
 * copy on another machine has one of its own there, and the number of the config can belong to another app.
 */

import { namedMountsOn } from './kept-disks.js';
import { listRepos } from './repo-mount-check.js';

/**
 * The app of each network by its GUID in lowercase, from every datastore that the config knows there. Undefined for a number that two
 * apps claim. Throws when a list cannot be read.
 */
export async function appsByNetwork(
  machine: string,
  debug?: boolean
): Promise<ReadonlyMap<number, string | undefined>> {
  const apps = new Map<number, string | undefined>();
  for (const datastore of [undefined, ...(await namedMountsOn(machine))]) {
    for (const { guid, networkId } of await listRepos(machine, { datastore, debug })) {
      if (networkId === undefined) continue;
      const isShared = apps.has(networkId) && apps.get(networkId) !== guid;
      apps.set(networkId, isShared ? undefined : guid);
    }
  }
  return apps;
}

/** The networks of one app on a machine. Empty when the machine names none for it. Throws when a list cannot be read. */
export async function networksOf(
  guid: string,
  machine: string,
  debug?: boolean
): Promise<number[]> {
  const apps = await appsByNetwork(machine, debug);
  return [...apps].filter(([, app]) => app === guid.toLowerCase()).map(([network]) => network);
}
