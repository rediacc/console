/**
 * The name of a repository as a printed command has it.
 *
 * `repo delete` and `repo promote` refuse a bare name while more than one entry has it, so that none of them hits a fork by mistake.
 * A command that rdc prints is to be typed as it stands. So the name comes from here: bare where the strict resolver takes it bare,
 * else with its tag. The type keeps any other text out of the two commands.
 */

import { isValidGuid } from '@rediacc/shared/validation';
import { configService } from '../config/config-resources.js';
import { grandTagsOf, printableRef } from '../config/config-resources-resolve.js';

declare const exact: unique symbol;
export type ExactRef = string & { readonly [exact]: true };

/** The names for more than one command at once. A name that this config does not have, or a GUID, stays as it is. */
export async function exactRefs(): Promise<(name: string) => ExactRef> {
  try {
    const grandTags = grandTagsOf((await configService.getCurrent())?.resources?.repositories);
    const all = await configService.listRepositories();
    const repos = Object.fromEntries(all.map(({ name, config }) => [name, config]));
    return (name) => (printableRef(repos, name, grandTags) ?? name) as ExactRef;
  } catch {
    // Without a config that can be read, the name is still said.
    return (name) => name as ExactRef;
  }
}

export const exactRef = async (name: string): Promise<ExactRef> => (await exactRefs())(name);

/**
 * A GUID, or the key of an entry, for a place that cannot wait for the config. Every key has a tag, also in a config of
 * an older rdc (`flattenRepositories`), and where rdc says a name it leaves out `latest` alone. So a bare one is `latest`, and an
 * original under another tag comes with that tag.
 */
export const keyRef = (key: string): ExactRef =>
  (key.includes(':') || isValidGuid(key) ? key : `${key}:latest`) as ExactRef;

/** A ref that rdc has just taken for the same command. */
export const typedRef = (ref: string): ExactRef => ref as ExactRef;

/** `rdc repo delete <ref>`. With the machine where another one could be meant. */
export const deleteCommand = (ref: ExactRef, machine?: string, options = ''): string =>
  `rdc repo delete ${ref}${machine === undefined ? '' : `@${machine}`}${options && ` ${options}`}`;

/** `rdc repo promote <ref>`. */
export const promoteCommand = (ref: ExactRef): string => `rdc repo promote ${ref}`;
