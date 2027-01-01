/**
 * Cluster membership verbs (P2 §P2 items 4-5, spec 03 §5.5):
 *   - join <machine> --cluster <c>: adopt an EXISTING registered machine as a
 *     k3s agent node, riding the same CA-derived join token as anchor+rejoin.
 *   - evict <machine>: the codified drain -> delete-Node -> deregister sequence
 *     (02 §3 / 05 §4). It refuses a machine that still mounts a named datastore,
 *     teaching the operator to move the datastore first (single-mounter model).
 *
 * These sit above the renet kube_* / repository_* bridge primitives and set /
 * clear the machine's `cluster` membership backref (schema MachineClusterRef),
 * the same field `repo create --machine` refuses on (R2-F12). Final CLI naming
 * is P4; the command shapes here follow current conventions.
 */

import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { t } from '../../i18n/index.js';
import type { ClusterConfig, ClusterPool } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { getCluster } from '../config/config-cluster-ops.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { bindStepHandler, planStep } from '../jobs/steps.js';
import { evictLeftover, isLeftover, isNodeGone, recordedCluster } from './cluster-cleanup.js';
import { runClusterPhase } from './cluster-job.js';
import { allocateAgentNetworkId } from './cluster-kube.js';

const MOUNT_BASE = `${WK_DATASTORE_PATH}/mounts`;
const NAMED_DS_BASE = '/mnt/rediacc-ds';
const API_PORT = 6443;

/**
 * The agent's per-node k3s image (a disposable repo) is mounted here; the
 * control-plane data-dir instead rides the anchor `ds-control-<cluster>`
 * datastore (02 §1 / anchor model), whose mount the token read + node ops use.
 */
function clusterMount(clusterName: string): string {
  return `${MOUNT_BASE}/${clusterName}`;
}
function controlDatastoreMount(clusterName: string): string {
  return `${NAMED_DS_BASE}/ds-control-${clusterName}`;
}
function serverUrl(ip: string): string {
  return `https://${ip}:${API_PORT}`;
}

/** The first control-plane (k3s server / hyperconverged) member of a cluster. */
export function controlMember(clusterName: string, cluster: ClusterConfig): { name: string } {
  if (cluster.controlNode) return { name: cluster.controlNode };
  const pool = cluster.pools.find((p) => p.role === 'k8s-server' || p.role === 'hyperconverged');
  if (!pool) {
    throw new Error(
      `Cluster "${clusterName}" has no k8s-server or hyperconverged pool to host the control plane.`
    );
  }
  return { name: `${clusterName}-${pool.name}-1` };
}

/** The agent pool an adopted node is recorded against (the membership backref). */
function agentPool(clusterName: string, cluster: ClusterConfig): ClusterPool {
  const pool = cluster.pools.find((p) => p.role === 'k8s-agent');
  if (!pool) {
    throw new Error(
      `Cluster "${clusterName}" has no k8s-agent pool. Add one before adopting an agent node.`
    );
  }
  return pool;
}

// Carry-in 1 seam note: the datastore node label (rediacc.io/ds-<name>) is stamped/stripped through the renet `kube_node_label` renet function (control plane admin kubectl, node resolved by InternalIP). Because node labels persist in kine across a same-node reboot, only RELOCATION/failover re-stamps them (remove-before-add). The `datastore attach`/`detach` porcelain that wires this dispatch is P4; until then it is exercised via the renet primitive directly.

export interface JoinClusterOptions {
  cluster: string;
  debug?: boolean;
}

/**
 * Adopt an existing registered machine as a k3s agent node. Idempotent: a
 * machine already in THIS cluster is a success no-op (spec 03 §5.5).
 */
export async function joinCluster(machineName: string, options: JoinClusterOptions): Promise<void> {
  const startTime = Date.now();
  const machine = await configService.getLocalMachine(machineName);
  if (machine.cluster) {
    if (machine.cluster.cluster === options.cluster) {
      outputService.success(`"${machineName}" is already a member of "${options.cluster}".`);
      return;
    }
    throw new Error(
      `"${machineName}" is already a member of cluster "${machine.cluster.cluster}". ` +
        `Evict it first: rdc cluster evict ${machineName}.`
    );
  }

  const cluster = await getCluster(options.cluster);
  const control = controlMember(options.cluster, cluster);
  // The control machine has to exist before anything starts.
  const controlMachine = await configService.getLocalMachine(control.name);
  const pool = agentPool(options.cluster, cluster);
  const controlMount = controlDatastoreMount(options.cluster);

  outputService.info(
    `Joining "${machineName}" (${machine.ip}) to cluster "${options.cluster}" as an agent...`
  );

  // ★ #25: no per-node repo. An adopted agent's k3s state is a disposable cache;
  // `renet kube join` creates its own data-dir under the mount path. Only the networkID (its systemd unit + node interface) is allocated. See allocateAgentNetworkId in cluster-kube.ts for the full reasoning.
  const net = await allocateAgentNetworkId(machineName);

  // One `cluster_join` job on the member: renet reads the CA-derived join token from the control plane over ssh and joins with it, so the token reaches no client. The membership record (repo create --machine refuses on it, R2-F12) and the audit line are ticket steps, so a ticket handed back early still owes them.
  const { pending, unfinished } = await runClusterPhase(
    'cluster_join',
    machineName,
    {
      mount_path: clusterMount(options.cluster),
      to: control.name,
      control_mount_path: controlMount,
      network_id: net,
      role: 'agent',
      endpoint: serverUrl(controlMachine.ip),
      bind_ip: machine.ip,
    },
    {
      debug: options.debug,
      label: 'Membership step',
      verb: 'cluster join',
      steps: [
        planStep('updateMachineCluster', {
          machine: machineName,
          cluster: options.cluster,
          pool: pool.name,
        }),
        planStep('recordClusterAudit', {
          function: 'cluster_join',
          machine: machineName,
          startedAt: new Date(startTime).toISOString(),
        }),
      ],
    }
  );
  if (pending) return;
  if (unfinished.length > 0) {
    throw new Error(`"${machineName}" joined, but ${unfinished.join(', ')} did not finish.`);
  }
  outputService.success(`"${machineName}" joined cluster "${options.cluster}" as an agent.`);
}

/** What an eviction is about to do, for the question before its first change. */
export interface EvictionAhead {
  machine: string;
  cluster: string;
  /** The control plane has no node of it any more, so only the machine itself is cleaned. */
  isLeftover: boolean;
  /** The datastores it still mounts by this config; only `force` goes on with one. */
  held: string[];
}

export interface EvictClusterOptions {
  force?: boolean;
  debug?: boolean;
  /** Asked after every refusal and before the first change; false ends it with nothing done. */
  mayEvict?: (ahead: EvictionAhead) => Promise<boolean>;
}

/** Named datastores this machine currently mounts, per the state routing hint. */
async function attachedDatastoresOn(machineName: string): Promise<string[]> {
  const cfg = await configService.getCurrent();
  const datastores = cfg?.state?.datastores ?? {};
  return Object.entries(datastores)
    .filter(([, d]) => d.attachedTo === machineName)
    .map(([name]) => name);
}

/** The single-mounter refusal of `cluster evict`, and of a scale-down before it removes the machine; `force` turns it into a warning. */
export async function refuseHeldDatastores(machineName: string, force?: boolean): Promise<void> {
  const held = await attachedDatastoresOn(machineName);
  if (held.length > 0) {
    // Single-mounter safety (spec 03 §5.5): refuse a node that still mounts a named datastore, unless --force, the honest path for a DEAD node whose datastore must be recovered/fenced separately (it will not detach cleanly).
    if (force) {
      outputService.warn(
        `--force: evicting "${machineName}" despite held datastore(s) ${held.join(', ')}. ` +
          `They must be moved/fenced separately (rdc datastore attach <ds> --to <other> --force).`
      );
    } else {
      throw new Error(
        `"${machineName}" still mounts datastore(s) ${held.join(', ')}. Move them first: ` +
          `rdc datastore attach ${held[0]} --to <other-machine>, then evict (or --force for a dead node).`
      );
    }
  }
}

/**
 * Remove a node from its cluster via the codified drain -> delete-Node ->
 * deregister sequence (02 §3). The cluster is derived from the machine's
 * membership backref; there is no --cluster flag. Refuses a machine that still
 * mounts a named datastore (single-mounter: move it first, spec 03 §5.5).
 */
export async function evictCluster(
  machineName: string,
  options: EvictClusterOptions
): Promise<void> {
  const startTime = Date.now();
  const machine = await configService.getLocalMachine(machineName);
  if (!machine.cluster) {
    throw new Error(`"${machineName}" is not a member of any cluster.`);
  }
  const clusterName = machine.cluster.cluster;

  const cluster = await recordedCluster(clusterName);
  // While the cluster runs, a datastore mounted here serves its workloads, so it moves first. Once the cluster is destroyed no node is left to move it to, and the uninstall detaches nothing: the refusal would only keep the keys on the machine.
  if (cluster) await refuseHeldDatastores(machineName, options.force);
  // A machine `cluster destroy` or `cluster scale` could not clean: the control plane holds no node of it any more.
  const leftover = isLeftover(clusterName, machineName, cluster);
  const held = cluster ? await attachedDatastoresOn(machineName) : [];
  const ahead = { machine: machineName, cluster: clusterName, isLeftover: leftover, held };
  if ((await options.mayEvict?.(ahead)) === false) return;
  if (!cluster || leftover) {
    await evictLeftover(clusterName, machineName, cluster, options);
    return;
  }

  const control = controlMember(clusterName, cluster);

  outputService.info(`Evicting "${machineName}" (${machine.ip}) from cluster "${clusterName}"...`);

  uninstallFailures.set(machineName, undefined);
  try {
    await runEviction(clusterName, machineName, machine.ip, control.name, startTime, options);
  } catch (error) {
    if (!isNodeGone(error)) throw error;
    outputService.warn(
      t('commands.cluster.cleanup.nodeGone', {
        cluster: clusterName,
        ip: machine.ip,
        machine: machineName,
      })
    );
    await evictLeftover(clusterName, machineName, cluster, options);
  } finally {
    uninstallFailures.delete(machineName);
  }
}

/** The two phases of an eviction; throws when either failed. */
async function runEviction(
  clusterName: string,
  machineName: string,
  ip: string,
  controlName: string,
  startTime: number,
  options: EvictClusterOptions
): Promise<void> {
  // Drain + delete the Node object on the control plane, resolving the node by its InternalIP (k3s names nodes by hostname, not the config name). renet's kube_node_remove already force-drains (--force --delete-emptydir-data), so a reachable node always drains; an unreachable one is deleted regardless. Two jobs, one per phase: the node removal on the control plane, then (a ticket step) the node-side uninstall and the deregistration.
  const { pending, unfinished } = await runClusterPhase(
    'kube_node_remove',
    controlName,
    { mount_path: controlDatastoreMount(clusterName), node_ip: ip },
    {
      debug: options.debug,
      label: 'Membership step',
      verb: 'cluster evict',
      steps: [
        planStep('evictClusterTail', {
          member: machineName,
          cluster: clusterName,
          startedAt: new Date(startTime).toISOString(),
          ...(options.force && { force: true }),
          ...(options.debug && { debug: true }),
        }),
      ],
    }
  );
  const failure = uninstallFailures.get(machineName);
  if (failure) throw failure;
  if (pending) return;
  if (unfinished.length > 0) {
    throw new Error(`Evicting "${machineName}" from "${clusterName}" did not finish.`);
  }
}

/** The second-phase failure of an eviction that waits for its second phase, by machine; a machine without an entry has no waiting command. */
const uninstallFailures = new Map<string, Error | undefined>();

/**
 * The second phase of `cluster evict`, once the control plane dropped the Node (★ #20): that is only HALF an eviction, since
 * the machine still runs its own k3s agent and would try to rejoin on reboot. The step throws nothing, whatever failed (the
 * uninstall, a config write): a failed step stays on its ticket and would run again later, on a machine that may have joined
 * a cluster again by then. The waiting command throws the failure instead; with none waiting (`rdc job wait`, the finished-while-away notice) it is a warning with the command.
 */
bindStepHandler('evictClusterTail', async ({ params }) => {
  const machineName = String(params.member);
  const clusterName = String(params.cluster);
  try {
    await evictLeftover(clusterName, machineName, await recordedCluster(clusterName), {
      force: params.force === true,
      debug: params.debug === true,
      startedAt: String(params.startedAt),
    });
  } catch (error) {
    const failure = error instanceof Error ? error : new Error(String(error));
    if (uninstallFailures.has(machineName)) {
      uninstallFailures.set(machineName, failure);
      return;
    }
    const { details = [], next } = failure instanceof CliExitError ? failure : {};
    const commands = next?.options?.map((o) => `${o.description} ${o.run}`) ?? [];
    outputService.warn([failure.message, ...details, ...commands].join('\n'));
  }
});
