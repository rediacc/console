/**
 * Worker-node CSI enablement (PLAN-csi-staging-redesign W4). A worker holds no admin kubeconfig, so its sidecar
 * identity is minted in three hops: the worker keeps its key and sends only a CSR (`kube_csi_csr`), the control plane
 * signs that one node's subject (`kube_csi_sign`), and the worker assembles its kubeconfig from the signed grant and
 * installs the node units (`kube_csi_node_install`). Every hop names the node as Kubernetes knows it, which is asked first.
 * A failed step warns with its name and leaves the attach in place; the caller ends with an error code.
 */

import { t } from '../../i18n/index.js';
import { getCluster } from '../config/config-cluster-ops.js';
import { outputService } from '../core/output.js';
import { fetchMachineStatus } from '../machine/machine-status.js';
import { controlDatastoreMount, dispatch } from './cluster-kube.js';
import { controlMember } from './cluster-membership.js';

export type CsiWorkerStep =
  'cluster_lookup' | 'node_name' | 'kube_csi_csr' | 'kube_csi_sign' | 'kube_csi_node_install';

export type CsiWorkerResult =
  | { enabled: true }
  | { enabled: false; reason: 'control-node' }
  | { enabled: false; reason: 'failed'; step: CsiWorkerStep; error: string };

export interface CsiWorkerOptions {
  /** The datastore ref (its StorageClass and node label are named after it). */
  datastore: string;
  cluster: string;
  /** The machine the datastore was just attached to, by its config name. */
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

/**
 * The name the machine's node has in its cluster. k3s registers a node by the machine's hostname in lower case (renet's
 * selfNodeName), whatever the config calls the machine, so the machine at the configured address is asked. The control plane
 * then signs only for a node it holds under that name.
 */
async function workerNodeName(machine: string, debug?: boolean): Promise<string> {
  const { system } = await fetchMachineStatus(machine, { sections: ['system'], debug });
  const name = (system as { hostname?: string } | undefined)?.hostname?.trim().toLowerCase();
  // renet reports "unknown" for a hostname it could not read.
  if (!name || name === 'unknown') throw new Error(`${machine} did not report its hostname.`);
  return name;
}

export async function enableCsiOnWorker(options: CsiWorkerOptions): Promise<CsiWorkerResult> {
  const { datastore, cluster, machine, debug } = options;
  let step: CsiWorkerStep = 'cluster_lookup';
  try {
    const control = controlMember(cluster, await getCluster(cluster)).name;
    if (control === machine) return { enabled: false, reason: 'control-node' };
    step = 'node_name';
    const node = await workerNodeName(machine, debug);
    step = 'kube_csi_csr';
    const csr = await dispatch(
      'kube_csi_csr',
      machine,
      { node, cluster },
      { debug, capture: true }
    );
    step = 'kube_csi_sign';
    const grant = await dispatch(
      'kube_csi_sign',
      control,
      {
        mount_path: controlDatastoreMount(cluster),
        node,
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
      { node, cluster, grant: (grant.stdout ?? '').trim() },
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
