/**
 * What `datastore delete` asks before it changes anything: whether the datastore holds a repository image this config
 * does not name, or a copy that a transfer put aside. renet's own delete looks at the attach state and the loop
 * holders only, so `--force` does not cover this.
 */

import { t } from '../../i18n/index.js';
import { namedDatastoreMount } from '../cluster/cluster-target.js';
import { shortName } from '../config/short-name.js';
import { assertImagesNamed } from './orphan-repos.js';

/** What a datastore holds, as far as a question names it. */
export interface DatastoreHolds {
  names: string[];
  more: number;
}

/** So many names stand in the question; the others are counted. */
const NAMED = 5;

/** The words for what lies in it. `undefined`: nobody wrote it down, which is not the same as an empty one. */
export function sayHolds(holds: DatastoreHolds | undefined): string {
  if (!holds) return t('commands.datastore.delete.holdsUnknown');
  if (holds.names.length === 0) return t('commands.datastore.delete.holdsNothing');
  const names = holds.names.join(', ');
  const listed =
    holds.more > 0
      ? t('commands.datastore.delete.holdsMore', { names, more: holds.more })
      : t('commands.datastore.delete.holds', { names });
  return `${listed} ${t('commands.datastore.delete.holdsBackups')}`;
}

/** What a step has carried of it, or undefined for one that carries nothing readable. */
export function readHolds(value: unknown): DatastoreHolds | undefined {
  if (typeof value !== 'string') return undefined;
  try {
    const { names, more } = JSON.parse(value) as Partial<DatastoreHolds>;
    return Array.isArray(names) && typeof more === 'number' ? { names, more } : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Refuse while the datastore attached to `host` holds one, and answer what else it holds, by the machine's own list. Before the
 * detach, since a detached datastore cannot be listed.
 */
export async function assertDatastoreDeletable(
  ref: string,
  host: string,
  debug: boolean | undefined
): Promise<DatastoreHolds> {
  const { holds } = await assertImagesNamed(
    host,
    {
      unnamed: (count, images) =>
        t('errors.datastore.deleteUnnamedImages', { ref, count, images, machine: host }),
      deleted: (count, apps) =>
        t('errors.datastore.deleteDeletedApps', { ref, count, apps, machine: host }),
      unnamedKube: (count, apps) =>
        t('errors.datastore.deleteUnnamedKube', { ref, count, apps, machine: host }),
      putAside: (count, copies, command) =>
        t('errors.datastore.deletePutAside', { ref, count, copies, command, machine: host }),
      unlisted: (error) =>
        t('errors.datastore.deleteImagesUnlisted', { ref, error, machine: host }),
    },
    { mount: namedDatastoreMount(ref), debug }
  );
  const names = holds.map(shortName);
  return { names: names.slice(0, NAMED), more: Math.max(0, names.length - NAMED) };
}
