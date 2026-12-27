/**
 * Which replica and canary sets belong to an app. A set is recorded under a name that comes from the name the app was called by, and one
 * app can be called by two: `desk` and `desk:live` where the bare name means the original `live`. Which app a bare name means can change
 * as well, so a set that has the id of its app is found by the id and by nothing else.
 */

import { configService } from '../config/config-resources.js';

const isSameId = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();

/** Every name that means this app when it is typed: the one that was given, its key, and the bare name where that is this app. */
export async function namesOfApp(repoKey: string): Promise<string[]> {
  const key = (await configService.getRepositoryKey(repoKey)) ?? repoKey;
  const family = key.split(':')[0];
  const isBare = (await configService.getRepositoryKey(family)) === key;
  return [...new Set([repoKey, key, ...(isBare ? [family] : [])])];
}

/**
 * The recorded sets of an app with their names, the one under the typed name first. A set without an id is an older one, or a canary, and
 * is found under every name of the app. Two sets of one app stay two.
 */
export async function setsOfApp<T extends object>(
  sets: Readonly<Record<string, T>>,
  repoKey: string,
  nameFor: (key: string) => string
): Promise<[name: string, set: T][]> {
  const names = (await namesOfApp(repoKey)).map(nameFor);
  const guid = (await configService.getRepository(repoKey))?.repositoryGuid;
  const isOwn = ([name, set]: [string, T]): boolean => {
    const id = 'repoGuid' in set ? set.repoGuid : undefined;
    return typeof id === 'string' ? guid !== undefined && isSameId(id, guid) : names.includes(name);
  };
  const typed = nameFor(repoKey);
  return Object.entries(sets)
    .filter(isOwn)
    .sort(([one], [other]) => Number(other === typed) - Number(one === typed));
}
