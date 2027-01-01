/**
 * A late result is merged into the newest settings.
 *
 * A run reads the config once and answers later, minutes or days after, with whole leaves: a repository family with every
 * tag, the runtime of every repository. Others write in between. So its leaves are never laid over the newest ones. Three
 * documents are compared: the one the run read, the one it ended with and the newest one, and only what the run itself
 * changed is carried over. The repositories, their runtime and the archive go by what an entry is (entries.ts); every other
 * leaf goes by its name, here. What cannot be merged is refused, and then nothing of the result is saved.
 */

import { leafPointer } from '../config-crypto/leaf-keys.js';
import { merge3 } from '../config-schema/merge3.js';
import {
  changedKeys,
  isPlainObject,
  isSame,
  type Json,
  objectOr,
  refuse,
  type Versions,
  withMine,
} from './entry-view.js';

const STATE = 'state';
const NEXT_NETWORK_ID = 'networkIds';
/** What commands note of the machines, each entry for itself. */
const OBSERVED: ReadonlySet<string> = new Set([STATE, 'leftCopies']);

/** The leaves entries.ts merges, all of them at once. */
export const isEntryLeaf = (section: string, child: string | undefined): boolean =>
  section === 'repositories' ||
  section === 'deletedRepositories' ||
  (section === STATE && child === 'repos');

/** Set or remove one child of a section, in place. A section left empty goes with its last child. */
function put(sections: Json, section: string, child: string, value: unknown): void {
  const parent: Json = { ...objectOr(sections[section]) };
  if (value === undefined) delete parent[child];
  else parent[child] = structuredClone(value);
  if (Object.keys(parent).length > 0) sections[section] = parent;
  else delete sections[section];
}

/** Observations: what a run saw last counts, and what others noted beside it stays. The next free ID never goes back. */
function mergeObserved(
  { read, mine, newest }: Versions,
  now: Json,
  section: string,
  child: string
): void {
  const [before, after, theirs] = [read, mine, newest].map((doc) => objectOr(doc[section])[child]);
  const merged = objectOr(withMine(merge3(objectOr(before), objectOr(after), objectOr(theirs))));
  if (child === NEXT_NETWORK_ID) {
    const next = [after, theirs]
      .map((ids) => objectOr(ids).next)
      .filter((id): id is number => typeof id === 'number');
    if (next.length > 0) merged.next = Math.max(...next);
  }
  // An empty one stays only when the run left it so.
  const isHeld = Object.keys(merged).length > 0 || after !== undefined;
  put(now, section, child, isHeld ? merged : undefined);
}

/** Any other entry (a machine, a storage, a key): one that others changed, removed or added meanwhile is not replaced. */
function mergeEntry(
  { read, mine, newest }: Versions,
  now: Json,
  section: string,
  child: string
): void {
  const [before, after, theirs] = [read, mine, newest].map((doc) => objectOr(doc[section])[child]);
  if (isSame(before, after) || isSame(after, theirs)) return;
  const subject = leafPointer(section, child).slice(1);
  const result = merge3(before, after, theirs);
  const isMadeTwice = before === undefined && theirs !== undefined;
  if (isMadeTwice || result.conflicts.length > 0) refuse(subject, changedKeys(before, after));
  put(now, section, child, result.merged);
}

/** A section that is one leaf (a list, a single value). */
function mergeSection({ read, mine, newest }: Versions, now: Json, section: string): void {
  // An empty section and an absent one mean the same.
  const [before, after, theirs] = [read, mine, newest].map((doc) =>
    isPlainObject(doc[section]) && Object.keys(doc[section]).length === 0 ? undefined : doc[section]
  );
  if (after === undefined && theirs === undefined) delete now[section];
  if (isSame(before, after) || isSame(after, theirs)) return;
  if (!isSame(before, theirs)) refuse(section);
  if (after === undefined) delete now[section];
  else now[section] = structuredClone(after);
}

/** Merge the change of a run to one leaf that is no repository's ({@link isEntryLeaf}) into `now`, in place. */
export function mergeLeaf(
  versions: Versions,
  now: Json,
  section: string,
  child: string | undefined
): void {
  if (child === undefined) mergeSection(versions, now, section);
  else if (OBSERVED.has(section)) mergeObserved(versions, now, section, child);
  else mergeEntry(versions, now, section, child);
}
