/**
 * Where a repository lives on its machine. A command that asks "is it deployed", "where is its mount" or "which datastore"
 * gets the answer here, so an app on a named datastore is found the same way by all of them.
 */
import { NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { namedDatastoreMount } from '../cluster/cluster-target.js';
import { configService } from '../config/config-resources.js';

/**
 * The mount path of the datastore a repo is RECORDED on, or undefined when it lives
 * on a machine's implicit default (#74).
 *
 * renet resolves a repo's datastore from the MACHINE VAULT (`p.Datastore()`), never
 * from the params bag, so a caller that says nothing gets the machine's default
 * docker datastore. Every verb in this family said nothing, so every one of them
 * dispatched against a datastore the repo does not live on while the config recorded
 * the right one: the config and the machine described two different places, silently.
 *
 * Deriving it HERE, once, is the point. The alternative, asking each of up, down,
 * status, validate, ownership, template and every future verb to remember to declare
 * it, is the obligation they had already all forgotten. A verb cannot forget what it
 * does not have to do.
 *
 * Placement lives on the repo FAMILY, not the per-tag record, so a fork resolves to
 * its parent's datastore, which is exactly where its reflinked data is.
 *
 * Exported for `repo fork`, which does NOT flow through executeRepoFunction below:
 * it drives the executor directly (two legs, streamed events, a shared lease), so
 * it was the one verb this derivation could not reach.
 */
export async function recordedDatastoreMount(repoKey: string): Promise<string | undefined> {
  const family = repoKey.split(':')[0];
  const config = await configService.getCurrent();
  const placement = config?.resources?.repositories?.[family]?.placement;
  if (!placement || !('datastore' in placement)) return undefined;
  return namedDatastoreMount(placement.datastore);
}

/** The datastore path a repo lives on: the one it is recorded on, else the machine's default. */
export async function repoDatastorePath(
  repoKey: string,
  machineDatastore: string | undefined
): Promise<string> {
  return (
    (await recordedDatastoreMount(repoKey)) ?? machineDatastore ?? NETWORK_DEFAULTS.DATASTORE_PATH
  );
}

/** The named datastores of a machine that hold docker apps: `attached` can be read now, `detached` belong to the machine but are not mounted. */
export async function machineNamedDatastores(
  machineName: string
): Promise<{ attached: { name: string; path: string }[]; detached: string[] }> {
  const config = await configService.getCurrent();
  const state = config?.state?.datastores ?? {};
  const attached: { name: string; path: string }[] = [];
  const detached: string[] = [];
  const named = Object.entries(config?.resources?.datastores ?? {});
  for (const [name, { backend, cluster }] of named.sort(([a], [b]) => a.localeCompare(b))) {
    if (cluster !== undefined) continue;
    if (state[name]?.attachedTo === machineName) {
      attached.push({ name, path: namedDatastoreMount(name) });
    } else if (backend.kind === 'local' && backend.machine === machineName) {
      detached.push(name);
    }
  }
  return { attached, detached };
}
