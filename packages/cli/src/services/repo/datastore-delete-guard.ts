/**
 * What `datastore delete` asks before it changes anything: whether the datastore holds a repository image this config
 * does not name, or a copy that a transfer put aside. renet's own delete looks at the attach state and the loop
 * holders only, so `--force` does not cover this.
 */

import { t } from '../../i18n/index.js';
import { namedDatastoreMount } from '../cluster/cluster-target.js';
import { assertImagesNamed } from './orphan-repos.js';

/** Refuse while the datastore attached to `host` holds one. Before the detach, since a detached datastore cannot be listed. */
export async function assertDatastoreDeletable(
  ref: string,
  host: string,
  debug: boolean | undefined
): Promise<void> {
  await assertImagesNamed(
    host,
    {
      unnamed: (count, images) =>
        t('errors.datastore.deleteUnnamedImages', { ref, count, images, machine: host }),
      unnamedKube: (count, apps) =>
        t('errors.datastore.deleteUnnamedKube', { ref, count, apps, machine: host }),
      putAside: (count, copies, command) =>
        t('errors.datastore.deletePutAside', { ref, count, copies, command, machine: host }),
      unlisted: (error) =>
        t('errors.datastore.deleteImagesUnlisted', { ref, error, machine: host }),
    },
    { mount: namedDatastoreMount(ref), debug }
  );
}
