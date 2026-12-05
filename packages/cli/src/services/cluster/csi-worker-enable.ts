/**
 * Worker-node CSI enablement (PLAN-csi-staging-redesign W4). A worker holds no admin kubeconfig, so its sidecar
 * identity is minted in three hops: the worker keeps its key and sends only a CSR (`kube_csi_csr`), the control plane
 * signs that one node's subject (`kube_csi_sign`), and the worker assembles its kubeconfig from the signed grant and
 * installs the node units (`kube_csi_node_install`). A failed hop warns with its name and leaves the attach in place.
 */

import { t } from '../../i18n/index.js';
import { getCluster } from '../config/config-cluster-ops.js';
import { outputService } from '../core/output.js';
import { controlDatastoreMount, dispatch } from './cluster-kube.js';
import { controlMember } from './cluster-membership.js';

export type CsiWorkerStep =
  | 'cluster_lookup'
  | 'kube_csi_csr'
  | 'kube_csi_sign'
  | 'kube_csi_node_install';

export type CsiWorkerResult =
  | { enabled: true }
  | { enabled: false; reason: 'control-node' }
  | { enabled: false; reason: 'failed'; step: CsiWorkerStep; error: string };

export interface CsiWorkerOptions {
  /** The datastore ref (its StorageClass and node label are named after it). */
  datastore: string;
  cluster: string;
  /** The machine the datastore was just attached to; its k8s node name is the machine name. */
  machine: string;
  debug?: boolean;
}

/** True when the attach lands on a non-control node of a cluster datastore, the only case that needs the hops. */
export async function needsWorkerCsi(cluster: string, machine: string): Promise<boolean> {
  const config = await getCluster(cluster);
  return controlMember(cluster, config).name !== machine;
}

/**
 * The pre-attach lookup: a cluster the config cannot resolve must not refuse the attach itself, which
 * never needed the cluster before. A failed lookup warns with its name and attaches without the client hops.
 */
export async function resolveWorkerCsi(
  datastore: string,
  cluster: string,
  machine: string
): Promise<boolean> {
  try {
    return await needsWorkerCsi(cluster, machine);
  } catch (error) {
    outputService.warn(
      t('commands.datastore.attach.csiWorkerLookupFailed', {
        ref: datastore,
        machine,
        error: error instanceof Error ? error.message : String(error),
      })
    );
    return false;
  }
}

export async function enableCsiOnWorker(options: CsiWorkerOptions): Promise<CsiWorkerResult> {
  const { datastore, cluster, machine, debug } = options;
  let step: CsiWorkerStep = 'cluster_lookup';
  try {
    const control = controlMember(cluster, await getCluster(cluster)).name;
    if (control === machine) return { enabled: false, reason: 'control-node' };
    step = 'kube_csi_csr';
    const csr = await dispatch(
      'kube_csi_csr',
      machine,
      { node: machine, cluster },
      { debug, capture: true }
    );
    step = 'kube_csi_sign';
    const grant = await dispatch(
      'kube_csi_sign',
      control,
      {
        mount_path: controlDatastoreMount(cluster),
        node: machine,
        datastore,
        csr: csr.stdout ?? '',
      },
      { debug, capture: true }
    );
    step = 'kube_csi_node_install';
    await dispatch(
      'kube_csi_node_install',
      machine,
      // No mount: the worker's kubelet runs under the datastore it joined with, so renet reads the root-dir from
      // the node's own k3s unit (#da8abcc1).
      { node: machine, cluster, grant: (grant.stdout ?? '').trim() },
      { debug }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    outputService.warn(
      t('commands.datastore.attach.csiWorkerStepFailed', {
        ref: datastore,
        machine,
        step,
        error: message,
      })
    );
    return { enabled: false, reason: 'failed', step, error: message };
  }
  outputService.success(
    t('commands.datastore.attach.csiWorkerEnabled', { ref: datastore, machine })
  );
  return { enabled: true };
}
