/**
 * The node-side half of a machine leaving its cluster: renet's `kube_uninstall` on the machine itself. `cluster evict`,
 * `cluster destroy` and `cluster scale` down all run it through this module.
 *
 * It stops the node's services and removes the cluster's processes, links, mounts and keys. An attached datastore stays
 * attached with its data, and no repository is addressed: the only directory it removes is an agent's own k3s data.
 *
 * A machine that could not be cleaned keeps its `cluster` membership in the config. That is all `cluster evict` needs to
 * clean it later: the machine's address, and the cluster name both mount paths derive from.
 */

import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { type ClusterConfig, EXIT_CODES } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { getCluster } from '../config/config-cluster-ops.js';
import { configService } from '../config/config-resources.js';
import { auditService } from '../core/audit.js';
import { outputService } from '../core/output.js';
import { JobDispatchedError } from '../jobs/command-job.js';
import { type PlannedStep, planStep } from '../jobs/steps.js';
import {
  ClusterPhaseFailedError,
  type ClusterPhaseOptions,
  ClusterPhasePendingError,
  type ClusterPhaseResult,
  runClusterPhase,
} from './cluster-job.js';
import { clusterMount, controlDatastoreMount } from './cluster-kube.js';

/** A machine that still holds files of the cluster, and why. */
export interface LeftoverMachine {
  machine: string;
  reason: string;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The 1-based index of `machine` in one of the cluster's k8s-agent pools (`<cluster>-<pool>-<n>`), with that pool's size. */
function agentSlot(
  clusterName: string,
  machine: string,
  cluster: ClusterConfig
): { index: number; count: number } | undefined {
  for (const pool of cluster.pools) {
    const prefix = `${clusterName}-${pool.name}-`;
    if (pool.role !== 'k8s-agent' || !machine.startsWith(prefix)) continue;
    const suffix = machine.slice(prefix.length);
    if (/^[1-9]\d*$/.test(suffix)) return { index: Number(suffix), count: pool.count };
  }
  return undefined;
}

/**
 * Where the node may keep its k3s state, likeliest first. `cluster create` joins its agents under the control
 * datastore's path, `cluster join` and `cluster scale` under the cluster's own. While the cluster runs, only an agent
 * of its pools is looked up under the control datastore's path: on any other machine that path is a control plane.
 */
function nodeMounts(clusterName: string, machine: string, cluster?: ClusterConfig): string[] {
  const own = clusterMount(clusterName);
  const control = controlDatastoreMount(clusterName);
  if (!cluster) return [own, control];
  return agentSlot(clusterName, machine, cluster) ? [control, own] : [own];
}

/**
 * Uninstall the cluster's node from `machine`. `cluster` is the running cluster's record; leave it out when the whole
 * cluster goes or is gone. renet refuses a path that holds no install, so the next one is tried after a failure; when
 * every path fails, the error carries each distinct reason.
 */
export async function uninstallClusterNode(
  clusterName: string,
  machine: string,
  cluster: ClusterConfig | undefined,
  options: ClusterPhaseOptions = {}
): Promise<ClusterPhaseResult> {
  const reasons = new Set<string>();
  for (const mount of nodeMounts(clusterName, machine, cluster)) {
    try {
      return await runClusterPhase('kube_uninstall', machine, { mount_path: mount }, options);
    } catch (error) {
      // The job exists on the machine: a second one must not start beside it.
      if (error instanceof ClusterPhasePendingError || error instanceof JobDispatchedError) {
        throw error;
      }
      reasons.add(messageOf(error));
    }
  }
  throw new Error([...reasons].join('; '));
}

/**
 * Uninstall every machine in `machines`, one after the other. A failure never stops the rest: it is warned about at once
 * and returned. A cleaned machine loses its membership, so a repeated command does not visit it again.
 */
export async function cleanClusterMachines(
  clusterName: string,
  machines: string[],
  cluster: ClusterConfig | undefined,
  debug?: boolean
): Promise<LeftoverMachine[]> {
  const leftovers: LeftoverMachine[] = [];
  for (const machine of machines) {
    outputService.info(t('commands.cluster.cleanup.cleaning', { cluster: clusterName, machine }));
    const reason = await cleanOne(clusterName, machine, cluster, debug);
    if (reason === undefined) continue;
    outputService.warn(t('commands.cluster.cleanup.failed', { machine, reason }));
    leftovers.push({ machine, reason });
  }
  return leftovers;
}

/** Clean one machine; returns why it is not known to be clean, or undefined. */
async function cleanOne(
  clusterName: string,
  machine: string,
  cluster: ClusterConfig | undefined,
  debug?: boolean
): Promise<string | undefined> {
  try {
    const { result, pending, unfinished } = await uninstallClusterNode(
      clusterName,
      machine,
      cluster,
      { debug, steps: [planStep('updateMachineCluster', { machine })] }
    );
    if (pending) {
      return t('commands.cluster.cleanup.stillRunning', { job: result.jobId ?? '-' });
    }
    return unfinished.length > 0 ? unfinished.join(', ') : undefined;
  } catch (error) {
    return messageOf(error);
  }
}

/** The failure a command ends with when machines still hold cluster files: each one named, with the command that cleans it. */
export function leftoverError(message: string, leftovers: LeftoverMachine[]): CliExitError {
  return new CliExitError(ERROR_CODES.INFRA_FAILED, message, {
    details: leftovers.map(({ machine, reason }) => `${machine}: ${reason}`),
    next: {
      summary: t('commands.cluster.cleanup.next'),
      options: leftovers.map(({ machine }) => ({
        description: t('commands.cluster.cleanup.nextClean', { machine }),
        run: `rdc cluster evict ${machine}`,
      })),
    },
  });
}

/** renet's exit code for "the control plane answered, and no node has this address" (kubeNodeNotFoundExit, cmd/renet/kube_node.go). */
const KUBE_NODE_NOT_FOUND_EXIT_CODE = 21;

/** Whether a failed node removal means the node is already gone, as after an eviction whose uninstall failed. A failed lookup, drain or delete has another code. */
export function isNodeGone(error: unknown): boolean {
  return (
    error instanceof ClusterPhaseFailedError &&
    error.functionName === 'kube_node_remove' &&
    error.exitCode === KUBE_NODE_NOT_FOUND_EXIT_CODE
  );
}

/** The cluster's record, or undefined when the config no longer holds it. */
export async function recordedCluster(clusterName: string): Promise<ClusterConfig | undefined> {
  try {
    return await getCluster(clusterName);
  } catch (error) {
    const clusters = (await configService.getCurrent())?.resources?.clusters ?? {};
    if (clusterName in clusters) throw error;
    return undefined;
  }
}

/** The control plane already let go of this member: its cluster is destroyed, or its pool was scaled below it. */
export function isLeftover(
  clusterName: string,
  machine: string,
  cluster: ClusterConfig | undefined
): boolean {
  if (!cluster) return true;
  const slot = agentSlot(clusterName, machine, cluster);
  return slot !== undefined && slot.index > slot.count;
}

/**
 * The node-side half of `cluster evict`, once the control plane holds no node of the machine: the uninstall, then the end
 * of the membership. A failure keeps the membership, so the command can be repeated; `force` lets go of a machine that
 * never comes back. Both write an audit record that says the eviction failed.
 */
export async function evictLeftover(
  clusterName: string,
  machine: string,
  cluster: ClusterConfig | undefined,
  options: { force?: boolean; debug?: boolean; startedAt?: string }
): Promise<void> {
  const startedAt = options.startedAt ?? new Date().toISOString();
  outputService.info(t('commands.cluster.cleanup.cleaning', { cluster: clusterName, machine }));
  const steps: PlannedStep[] = [
    planStep('updateMachineCluster', { machine }),
    planStep('recordClusterAudit', { function: 'cluster_evict', machine, startedAt }),
  ];
  let closing: ClusterPhaseResult;
  try {
    closing = await uninstallClusterNode(clusterName, machine, cluster, {
      debug: options.debug,
      label: 'Membership step',
      verb: 'cluster evict',
      steps,
    });
  } catch (error) {
    const reason = messageOf(error);
    auditService.recordOperation({
      functionName: 'cluster_evict',
      machineName: machine,
      // The machine may still hold files and keys: letting go of it is no successful eviction either.
      success: false,
      exitCode: EXIT_CODES.INFRA_FAILED,
      durationMs: Math.max(0, Date.now() - Date.parse(startedAt)),
    });
    if (!options.force) throw notCleanedError(clusterName, machine, reason);
    outputService.warn(
      t('commands.cluster.cleanup.letGo', { cluster: clusterName, machine, reason })
    );
    await configService.updateMachine(machine, { cluster: undefined });
    return;
  }
  if (closing.pending) return;
  if (closing.unfinished.length > 0) {
    throw notCleanedError(clusterName, machine, closing.unfinished.join(', '));
  }
  outputService.success(t('commands.cluster.cleanup.cleaned', { cluster: clusterName, machine }));
}

function notCleanedError(clusterName: string, machine: string, reason: string): CliExitError {
  const error = leftoverError(
    t('commands.cluster.cleanup.notCleaned', { cluster: clusterName, machine }),
    [{ machine, reason }]
  );
  error.next?.options?.push({
    description: t('commands.cluster.cleanup.nextForce', { machine }),
    run: `rdc cluster evict ${machine} --force`,
  });
  return error;
}
