/**
 * The volumes that the teardown of an older replica set would take. A set of an earlier rdc is labelled with its name alone, and a volume lies in no namespace: where two configs have an app of one name in a cluster, the teardown of the one takes the volumes of both. So the cluster is asked first whose they are.
 */

import type { ReplicaSet } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { parseCapturedJson } from '../executor/local-executor.js';
import { machineConnections } from '../machine/machine-connection.js';
import { REMOTE_RENET_PATH } from '../renet/renet-provisioner.js';
import { controlDatastoreMount } from './cluster-kube.js';
import { REPLICA_LABEL } from './repo-replicate.js';

interface Volumes {
  items: { spec?: { local?: { path?: string } } }[];
}

async function labelledVolumes(
  setName: string,
  set: ReplicaSet,
  control: string
): Promise<Volumes['items']> {
  const lease = await machineConnections.acquire(control);
  try {
    const sftp = await lease.ensure();
    const said = await sftp.exec(
      `sudo ${REMOTE_RENET_PATH} kube --mount-path ${shellQuote(controlDatastoreMount(set.cluster))} -- ` +
        `get persistentvolume --selector ${shellQuote(`${REPLICA_LABEL}=${setName}`)} -o json`
    );
    return parseCapturedJson<Volumes>(said).items;
  } finally {
    lease.release();
  }
}

/** Refuses, before anything is deleted, when a volume with the label of this set is not one of its app, or when nobody can say. */
export async function assertOnlyOwnVolumes(
  setName: string,
  set: ReplicaSet,
  control: string
): Promise<void> {
  let volumes: Volumes['items'];
  try {
    volumes = await labelledVolumes(setName, set, control);
    if (!Array.isArray(volumes)) throw new Error('no list of volumes');
  } catch (error) {
    throw stateMismatch(
      t('errors.cluster.oldSetUnknown', {
        set: setName,
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
  // The folder of an app on its datastore is its GUID (renderReplicaSet).
  const own = set.repoGuid && `/mounts/volumes/${set.repoGuid}/`;
  const others = volumes.filter(({ spec }) => !own || !spec?.local?.path?.includes(own));
  if (others.length === 0) return;
  throw stateMismatch(
    t('errors.cluster.oldSetShared', { set: setName, count: others.length, all: volumes.length })
  );
}
