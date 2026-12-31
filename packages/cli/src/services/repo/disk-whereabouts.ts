/** Whether a machine has the disk of a repository, for a decision about the config entry that holds the key of it. */

import { configService } from '../config/config-resources.js';
import { listEverything } from './orphan-repos.js';
import { repoDatastorePath } from './repo-location.js';

export type Where = 'there' | 'gone' | 'unknown';

/**
 * Ask in the very datastore that the config has the repository on, apps of a cluster included. renet refuses the answer for a
 * datastore that is not mounted or cannot be read, so a list without the app says that it is not there, also when it is empty.
 * Whatever goes wrong here means that nobody knows.
 */
export async function whereIsDisk(key: string, guid: string, machine: string): Promise<Where> {
  try {
    const { datastore } = await configService.getLocalMachine(machine);
    const all = await listEverything(machine, await repoDatastorePath(key, datastore));
    return all.some((one) => one.guid.toLowerCase() === guid.toLowerCase()) ? 'there' : 'gone';
  } catch {
    return 'unknown';
  }
}
