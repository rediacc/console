/**
 * How rdc says the name of a repository, in a sentence and in a command that it prints.
 *
 * Every key in the config has a tag, and `latest` is left out where nothing else can be meant. An original can be under another tag,
 * with a fork under `latest`: then the bare name is the original, and the fork keeps its tag. So nobody cuts `:latest` off a key by
 * hand. The rule is in grand-tag.ts; here are the families that it needs. A request has them in its own config, and is never told
 * those of another one. Outside of a request they are the ones that were read or written last, by the name of the config.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { currentRequestConfig } from '../core/request-context.js';
import { getEffectiveConfigName } from './config-name.js';
import { type Names, namesOf, shortArchivedIn, shortIn } from './grand-tag.js';

const known = new Map<string, Names>();

function names(): Names {
  const scoped = currentRequestConfig();
  if (scoped) return namesOf(scoped.config.resources?.repositories);
  return known.get(getEffectiveConfigName()) ?? namesOf(undefined);
}

/** Whoever reads the active config, or writes its families, says so here. */
export function rememberFamilies(families: Parameters<typeof namesOf>[0]): void {
  if (!currentRequestConfig()) known.set(getEffectiveConfigName(), namesOf(families));
}

/** `shop` for `shop:latest`, unless the bare name means another one or could. Any other text stays as it is. */
export const shortName = (key: string): string => shortIn(names(), key);

/** The same for a record of the archive. */
export const shortArchived = (record: Parameters<typeof shortArchivedIn>[1]): string =>
  shortArchivedIn(names(), record);

/** The key that a name stands for: a bare one gets the tag of the repository that it means. */
export function fullName(name: string): string {
  return name.includes(':') ? name : `${name}:${names()[name]?.grand ?? DEFAULTS.REPOSITORY.TAG}`;
}

/** Whether a key is the one of an original. Without its family in the config it is by the tag. */
export function isOriginalKey(key: string): boolean {
  const [family, tag = DEFAULTS.REPOSITORY.TAG] = key.split(':');
  return names()[family]?.originals.has(tag) ?? tag === 'latest';
}
