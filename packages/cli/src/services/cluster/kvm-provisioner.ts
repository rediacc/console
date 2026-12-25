/**
 * KVM (local libvirt) cluster provisioning.
 *
 * KVM is a pseudo-provider that never goes through OpenTofu; it boots VMs via
 * `renet ops`, threading a per-cluster group env so two clusters on one host
 * cannot address each other's VMs. It returns the same member shape the tofu path
 * produces, so createCluster stays provider-agnostic downstream.
 */

import { userInfo } from 'node:os';
import { DEFAULTS } from '@rediacc/shared/config';
import { t } from '../../i18n/index.js';
import type { ClusterConfig, ClusterKvm } from '../../types/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import {
  getClusterMemberIdsFromConfig,
  setClusterMemberIdsInStore,
} from '../config/config-cluster-logic.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import {
  foreignVms,
  type KvmGroup,
  kvmDomain,
  kvmGroup,
  markKvmGroup,
  noteKvmFinished,
  opsManagerFor,
  unmarkKvmGroup,
} from './kvm-group.js';
import { type KvmTopology, resolveKvmTopology } from './kvm-topology.js';

interface ProvisionedMember {
  pool: string;
  index: number;
  ip: string;
}

export interface KvmProvisionResult {
  members: ProvisionedMember[];
  /** The kvm block to persist, carrying the id allocation destroy/scale reuse. */
  kvm: ClusterKvm;
}

/** How long a freshly booted fleet gets to answer SSH before we give up. */
const VM_READY_TIMEOUT_MS = 300_000;

/** renet's promise to create no VM that exists. A renet that does not know the flag changes nothing. */
const KEEP_EXISTING = '--keep-existing';

/** The budget of `ops up`, a Ceph bootstrap included; the same knob as OpsVMLifecycle. */
const UP_TIMEOUT_MS = Number(process.env.OPS_RESET_TIMEOUT_MS) || 1_800_000;

/** renet writes its diagnostics to stderr, falling back to stdout when it is quiet. */
function failureDetail(result: { stdout: string; stderr: string }): string {
  return result.stderr.trim() === '' ? result.stdout : result.stderr;
}

/**
 * The ceph pool a cluster's ops phase should create, the cluster's own pool
 * (default `rbd`, what the datastore/fork path references), so ops and install
 * converge ONE pool. Undefined for a cluster with no ceph pool (nothing to name).
 */
export function clusterCephPool(config: ClusterConfig): string | undefined {
  if (!config.pools.some((p) => p.role === 'ceph')) return undefined;
  return config.ceph?.pool ?? DEFAULTS.CEPH.POOL;
}

/**
 * The account renet's cloud-init creates on a KVM VM and authorizes the host's key for (renet `opsconfig.VMUser`):
 * SUDO_USER, then USER, then the OS account, else root. A cloud image does not accept root over SSH, so the
 * machines materialized for a KVM cluster log in as this account.
 */
export function kvmVmUser(env: NodeJS.ProcessEnv = process.env): string {
  const named = env.SUDO_USER || env.USER;
  if (named) return named;
  try {
    return userInfo().username || DEFAULTS.CLOUD.SSH_USER;
  } catch {
    return DEFAULTS.CLOUD.SSH_USER;
  }
}

/** The members a growing pool gets: those above its present count. */
export interface KvmGrowth {
  pool: string;
  above: number;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * The VMs of the cluster that do not exist yet: the only ones `renet ops up` is given, beside the control VM. renet wipes
 * the disks of the Ceph VMs it sets up, so a Ceph that is partly there is refused.
 */
function newVms(
  clusterName: string,
  topology: KvmTopology,
  group: KvmGroup,
  growth: KvmGrowth | undefined
): KvmTopology {
  const { network } = topology;
  const workerIds: number[] = network.workerIds;
  const cephIds: number[] = network.cephIds;
  const isWanted = (m: KvmTopology['members'][number]): boolean =>
    !growth || (m.pool === growth.pool && m.index > growth.above);
  const wanted = topology.members.filter(isWanted).map((m) => m.vmId);

  if (growth && !topology.members.some((m) => !isWanted(m) && group.vms.has(m.vmId))) {
    throw stateMismatch(t('commands.cluster.scale.notHere', { cluster: clusterName }));
  }
  const stopped = [topology.kvm.controlId, ...wanted].filter(
    (id) => group.vms.get(id)?.running === false
  );
  if (stopped.length > 0) {
    const names = stopped.map((id) => kvmDomain(topology, id)).join(', ');
    throw stateMismatch(t('commands.cluster.create.vmsStopped', { cluster: clusterName, names }));
  }
  const ceph = cephIds.filter((id) => wanted.includes(id));
  const missing = ceph.filter((id) => !group.vms.has(id));
  if (missing.length > 0 && !group.proven) {
    throw stateMismatch(t('commands.cluster.create.cephUnproven', { cluster: clusterName }));
  }
  if (missing.length > 0 && missing.length < ceph.length) {
    const names = missing.map((id) => kvmDomain(topology, id)).join(', ');
    throw stateMismatch(t('commands.cluster.create.cephPartial', { cluster: clusterName, names }));
  }
  return {
    ...topology,
    network: {
      ...network,
      workerIds: workerIds.filter((id) => wanted.includes(id) && !group.vms.has(id)),
      cephIds: missing,
    },
  };
}

/** The ids each pool ever had: a VM a scale-down took out of the cluster still exists, and stays this config's. */
function keptIds(
  persisted: Record<string, number[]>,
  now: Record<string, number[]>
): Record<string, number[]> {
  const ledger = { ...persisted };
  for (const [pool, ids] of Object.entries(now)) {
    ledger[pool] = [...ids, ...(persisted[pool] ?? []).slice(ids.length)];
  }
  return ledger;
}

/**
 * Boot a cluster's pool members on local KVM and return their private IPs. A VM that exists is never made anew: a
 * repeated create goes on with it, and a growing pool (`growth`) boots its new members only.
 */
export async function provisionKvmCluster(
  clusterName: string,
  config: ClusterConfig,
  growth?: KvmGrowth
): Promise<KvmProvisionResult> {
  const current = await configService.getCurrent();
  if (!current) throw new Error('No active config');
  // Reuse the persisted id ledger so growing a pool never renumbers running VMs.
  const persisted = getClusterMemberIdsFromConfig(current, clusterName);
  const topology = resolveKvmTopology(clusterName, config, persisted);

  let group: KvmGroup;
  try {
    group = await kvmGroup(topology);
  } catch (error) {
    throw stateMismatch(
      t('commands.cluster.create.hypervisorSilent', {
        cluster: clusterName,
        error: messageOf(error),
      })
    );
  }
  const known = new Set(Object.values(persisted).flat());
  if (known.size > 0) known.add(topology.network.bridgeId);
  const foreign = await foreignVms(topology, group, current.id, known);
  if (foreign.length > 0) {
    throw stateMismatch(
      t('commands.cluster.create.foreignVms', { cluster: clusterName, names: foreign.join(', ') })
    );
  }
  const fresh = newVms(clusterName, topology, group, growth);
  const ops = await opsManagerFor(fresh, clusterCephPool(config));

  // Both before the first VM exists: a run that stops halfway leaves VMs only these two records can place.
  await markKvmGroup(topology, current.id, group.proven && group.vms.size === 0);
  // The id ledger lives in state.clusters[*].memberIds (Carry-in 5) so `ops down` and later scale-ups address the SAME VMs.
  await setClusterMemberIdsInStore(
    configService.getEffectiveConfigName(),
    clusterName,
    keptIds(persisted, topology.memberIds)
  );

  outputService.info(
    `Provisioning ${fresh.network.workerIds.length + fresh.network.cephIds.length} new KVM VM(s) for "${clusterName}" on ${topology.network.netName}...`
  );
  // renet judges again under a lock of the group: a VM that exists by now ends its run before the first change.
  const started = await ops.runOpsCommand(['up'], [KEEP_EXISTING, '--parallel'], UP_TIMEOUT_MS);
  if (started.code !== 0) {
    const detail = failureDetail(started);
    if (detail.includes(`unknown flag: ${KEEP_EXISTING}`)) {
      throw stateMismatch(t('commands.cluster.create.renetTooOld', { cluster: clusterName }));
    }
    throw new Error(`renet ops up failed for cluster "${clusterName}": ${detail}`);
  }

  if (!(await ops.waitForAllVMs(VM_READY_TIMEOUT_MS))) {
    throw new Error(
      `Cluster "${clusterName}" VMs did not become SSH-reachable within ${VM_READY_TIMEOUT_MS / 1000}s.`
    );
  }

  await noteKvmFinished(topology);
  return {
    members: topology.members.map((m) => ({ pool: m.pool, index: m.index, ip: m.ip })),
    kvm: topology.kvm,
  };
}

/** The topology of a cluster as it was booted. */
async function bootedTopology(clusterName: string, config: ClusterConfig): Promise<KvmTopology> {
  const persisted = getClusterMemberIdsFromConfig(await configService.getCurrent(), clusterName);
  return resolveKvmTopology(clusterName, config, persisted);
}

/**
 * Destroy a cluster's KVM VMs. `ops down` addresses them by the ids in the group
 * env, which is why the allocation is persisted rather than recomputed.
 */
export async function teardownKvmCluster(
  clusterName: string,
  config: ClusterConfig
): Promise<void> {
  const topology = await bootedTopology(clusterName, config);
  const stopped = await (await opsManagerFor(topology)).stopVMs();
  if (!stopped.success) {
    throw new Error(
      `renet ops down failed for cluster "${clusterName}": ${failureDetail(stopped)}`
    );
  }
  await unmarkKvmGroup(topology);
}

/** Forget whose the VMs of a cluster were, once none exists. */
export async function forgetKvmCluster(clusterName: string, config: ClusterConfig): Promise<void> {
  await unmarkKvmGroup(await bootedTopology(clusterName, config));
}
