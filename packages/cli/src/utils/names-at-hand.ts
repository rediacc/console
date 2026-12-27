/**
 * The names of this config for what a machine says. renet knows a repository by its GUID only, and rdc shows its errors, its
 * warnings and the lines of a running job from places that cannot wait for the config. So the names are read before the call.
 */

import { areNamesHidden, currentRequestContext } from '../services/core/request-context.js';
import { createGuidResolver, createRepoNameResolver, loadGuidMap } from './guid-resolver.js';
import { withoutHubUser } from './hub-user-in-text.js';
import { withRepoNames } from './repo-names-in-text.js';

type InText = (text: string) => string;

const asItCame: InText = (text) => text;

/** A line of JSON, whole or a part of a longer one. Its ids stay. */
const DATA_LINE = /^\s*(?:\{|\[\s*(?:[[\]{"]|$)|"[^"]*"\s*:)/;

/** The name of a repository by its id, for a field or a cell. Without one, or for a connection as below, the id stays. */
export const appNamer = async (): Promise<InText> =>
  createGuidResolver(areNamesHidden() ? {} : await loadGuidMap());

/** What names the repositories of the config of now in a text. Without a readable config the text stays as it came. */
export async function repoNamesInText(): Promise<InText> {
  // A connection that may see only a part of the config is told the ids alone.
  if (areNamesHidden()) return asItCame;
  const nameOf = createRepoNameResolver(await loadGuidMap());
  const named = (guid: string): string | undefined => {
    const { name, source } = nameOf(guid);
    return source === 'config' ? name : undefined;
  };
  return (text) =>
    text
      .split('\n')
      .map((line) => (DATA_LINE.test(line) ? line : withRepoNames(line, named, (guid) => guid)))
      .join('\n');
}

/** Outside a dispatch the process is one invocation; inside one, each request has its own config. */
let ofProcess: InText = asItCame;
const ofRequest = new WeakMap<object, InText>();

/** Read the names for {@link namesAtHand}. */
export async function prepareNames(): Promise<void> {
  const context = currentRequestContext();
  const names = await repoNamesInText();
  if (context) ofRequest.set(context, names);
  else ofProcess = names;
}

/** `text` with the names that {@link prepareNames} has read, or as it came when nothing has been read. */
export function namesAtHand(text: string): string {
  const context = currentRequestContext();
  const names = context ? (ofRequest.get(context) ?? asItCame) : ofProcess;
  return names(withoutHubUser(text));
}
