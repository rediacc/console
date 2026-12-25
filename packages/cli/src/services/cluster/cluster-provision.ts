/**
 * Cluster provisioning lifecycle.
 *
 * createCluster mirrors createCloudMachine but for a set of pool members on a
 * private LAN. The cloud path provisions via OpenTofu; KVM boots VMs through
 * `renet ops`. Ceph pool growth remains a seam (grow it via cephadm directly).
 * Members materialize into resources.machines so every existing `-m` command
 * works on them.
 */

import { readFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { DEFAULTS } from '@rediacc/shared/config';
import { getConfigDir } from '@rediacc/shared/paths';
import { t } from '../../i18n/index.js';
import { type ClusterConfig, type ClusterPool, EXIT_CODES } from '../../types/index.js';
import { askConfirm, askInPerson } from '../../utils/prompt.js';
import { removeMachineAndPlace } from '../account/licensed-machines.js';
import {
  getCluster,
  materializeClusterMachines,
  resolveControlNode,
} from '../config/config-cluster-ops.js';
import { configService } from '../config/config-resources.js';
import { auditService } from '../core/audit.js';
import { outputService } from '../core/output.js';
import {
  ensureClusterDnsRecords,
  pushInfraConfig,
  removeClusterDnsRecords,
} from '../provision/infra-provision.js';
import { bootstrapMachine, scanHostKeys, waitForSSH } from '../renet/machine-bootstrap.js';
import { generateClusterTfJson } from '../tofu/cluster-tf-generator.js';
import { TofuExecutor } from '../tofu/executor.js';
import { assertPlanKeepsServers } from '../tofu/plan-judge.js';
import { isKvmProvider, resolveProviderMapping } from '../tofu/provider-resolver.js';
import { assertStateFolderOwn, recordStateOwner } from '../tofu/state-owner.js';
import { distributeCephClientConfig, installCeph } from './cluster-ceph-install.js';
import { cleanClusterMachines, type LeftoverMachine, leftoverError } from './cluster-cleanup.js';
import { assertDestroysOwnCluster, type DestroyPlan } from './cluster-destroy-guard.js';
import type { ControlDatastoreOptions } from './cluster-kube.js';
import { installK8s, leavingMachines, scaleK8sPool } from './cluster-kube.js';
import { refuseHeldDatastores } from './cluster-membership.js';
import {
  forgetKvmCluster,
  kvmVmUser,
  provisionKvmCluster,
  teardownKvmCluster,
} from './kvm-provisioner.js';

const TOFU_CLUSTER_DIR = join(getConfigDir(), 'tofu', 'clusters');

export interface CreateClusterOptions {
  sshUser?: string;
  /** Base domain for the cluster's public DNS (else inherited from a sibling machine). */
  baseDomain?: string;
  /** Anchor control datastore knobs (spec 02 §1); backend defaults to the cluster's storage. */
  controlDs?: ControlDatastoreOptions;
  /** Enable the k3s embedded (Spegel) registry on the control plane (`--embedded-registry`). */
  embeddedRegistry?: boolean;
  debug?: boolean;
}

interface ResolvedMember {
  pool: string;
  index: number;
  ip: string;
}

function clusterTofuDir(clusterName: string): string {
  return join(TOFU_CLUSTER_DIR, clusterName);
}

async function loadSSHPublicKey(): Promise<string> {
  const localConfig = await configService.getLocalConfig();
  let sshPublicKey = localConfig.sshPublicKey;
  if (!sshPublicKey && localConfig.ssh.publicKeyPath) {
    sshPublicKey = (await readFile(localConfig.ssh.publicKeyPath, 'utf-8')).trim();
  }
  if (!sshPublicKey) {
    throw new Error(
      'SSH public key required for cluster provisioning. Set with: rdc config init <name> --ssh-key <path>'
    );
  }
  return sshPublicKey;
}

/**
 * Boot the new members of a growing pool and record them. Booting first is what
 * keeps kube_join from binding to an empty address: a materialized member with no
 * IP is worse than a refusal.
 */
async function growPool(
  clusterName: string,
  cluster: ClusterConfig,
  pool: ClusterPool,
  targetCount: number,
  currentCount: number,
  debug?: boolean
): Promise<void> {
  if (!isKvmProvider(cluster.provider)) {
    throw new Error(
      `Scaling UP a "${cluster.provider}" pool needs the new instances provisioned first ` +
        `(cloud scale-up provisioning is a follow-up; scale-down works today).`
    );
  }
  const grown: ClusterConfig = {
    ...cluster,
    pools: cluster.pools.map((p) => (p.name === pool.name ? { ...p, count: targetCount } : p)),
  };
  const provisioned = await provisionKvmCluster(clusterName, grown, {
    pool: pool.name,
    above: currentCount,
  });
  await configService.updateCluster(clusterName, { kvm: provisioned.kvm });
  const members = provisioned.members.filter((m) => m.pool === pool.name && m.index > currentCount);
  const user = kvmVmUser();
  await materializeClusterMachines(
    clusterName,
    members.map((m) => ({ pool: m.pool, index: m.index, ip: m.ip, user }))
  );
  // A VM an interrupted run left behind is kept as it is, so its setup is made up for here.
  await bootstrapMembers(clusterName, members, user, debug);
}

/** Provision pool members on a cloud provider via OpenTofu; return their IPs. */
async function provisionCloud(
  clusterName: string,
  cluster: ClusterConfig,
  debug?: boolean
): Promise<ResolvedMember[]> {
  const current = await configService.getCurrent();
  const providerConfig = current?.resources?.cloudProviders?.[cluster.provider];
  if (!providerConfig) {
    throw new Error(
      `Cluster "${clusterName}" references cloud provider "${cluster.provider}", which is not configured. Add it with: rdc provider add`
    );
  }

  const folder = clusterTofuDir(clusterName);
  const addresses = Object.entries(current.resources?.machines ?? {})
    .filter(([, machine]) => machine.cluster?.cluster === clusterName)
    .map(([, machine]) => machine.ip);
  await assertStateFolderOwn(folder, { configId: current.id, addresses }, (found) =>
    t('commands.cluster.create.foreignState', { cluster: clusterName, found, folder })
  );

  const mapping = resolveProviderMapping(providerConfig);
  const sshPublicKey = await loadSSHPublicKey();
  await TofuExecutor.resolveBinary();

  const tfConfig = generateClusterTfJson({
    clusterName,
    mapping,
    apiToken: providerConfig.apiToken,
    sshPublicKey,
    network: cluster.network,
    pools: cluster.pools,
  });

  const executor = new TofuExecutor(folder);
  await executor.writeConfig(tfConfig);
  await recordStateOwner(folder, current.id);
  outputService.info(`Provisioning cluster "${clusterName}" on ${cluster.provider}...`);
  await executor.init({ debug });
  await executor.apply(
    (changes) =>
      assertPlanKeepsServers(changes, {
        mapping,
        lost: (resources) =>
          t('commands.cluster.create.wouldReplace', { cluster: clusterName, resources }),
        unknown: (resources) =>
          t('services.planGuard.unknownProvider', { provider: mapping.source, resources }),
        ask: (resources) => askConfirm(t('services.planGuard.confirm', { resources })),
        declined: t('services.planGuard.declined'),
      }),
    { debug }
  );

  // Widen to `| undefined` so the per-member lookup below is legitimately guarded (a missing output means tofu produced no IP for that member).
  const outputs: Record<string, { value: unknown } | undefined> = await executor.getOutputs();
  const members: ResolvedMember[] = [];
  for (const pool of cluster.pools) {
    for (let i = 1; i <= pool.count; i++) {
      const ip = String(outputs[`ipv4_${pool.name}_${i}`]?.value ?? '');
      if (!ip) {
        throw new Error(`OpenTofu apply produced no IPv4 for member ${pool.name}-${i}`);
      }
      members.push({ pool: pool.name, index: i, ip });
    }
  }
  return members;
}

/** Wait for SSH, record host keys, and run renet setup on every member. */
async function bootstrapMembers(
  clusterName: string,
  members: ResolvedMember[],
  sshUser: string,
  debug?: boolean
): Promise<void> {
  const sshPort = DEFAULTS.SSH.PORT;
  for (const m of members) {
    const machineName = `${clusterName}-${m.pool}-${m.index}`;
    outputService.info(`Waiting for SSH on ${machineName} (${m.ip})...`);
    await waitForSSH(m.ip, sshPort);
    try {
      const keyscan = await scanHostKeys(m.ip, sshPort);
      await configService.updateMachine(machineName, { knownHosts: keyscan });
    } catch (error) {
      outputService.warn(
        `No host key recorded for ${machineName}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    outputService.info(`Setting up ${machineName}...`);
    await bootstrapMachine(machineName, { debug });
  }
  void sshUser;
}

/**
 * Install cluster components in dependency order: CEPH POOL FIRST (storage sits
 * below the k8s control plane), then k8s pools.
 *
 * Ceph install dispatches the internal ceph_* renet functions to the ceph-pool
 * members. The k8s branch remains the wave-5 seam (pending the renet kube
 * contract); it reports the pending work rather than pretending to install.
 */
async function installComponents(
  clusterName: string,
  cluster: ClusterConfig,
  options: { debug?: boolean; controlDs?: ControlDatastoreOptions; embeddedRegistry?: boolean } = {}
): Promise<void> {
  const cephPools = cluster.pools.filter((p) => p.role === 'ceph');
  const k8sPools = cluster.pools.filter(
    (p) => p.role === 'k8s-server' || p.role === 'k8s-agent' || p.role === 'hyperconverged'
  );
  if (cephPools.length > 0) {
    await installCeph(clusterName, cephPools, cluster, options.debug);
    // Before k8s bring-up: give the k8s nodes ceph client access so the control node can create the rbd ds-control and peers can attach fork clones.
    if (k8sPools.length > 0) {
      await distributeCephClientConfig(clusterName, cephPools, k8sPools, options.debug);
    }
  }
  if (k8sPools.length > 0) {
    await installK8s(clusterName, cluster, k8sPools, {
      debug: options.debug,
      controlDs: options.controlDs,
      embeddedRegistry: options.embeddedRegistry,
    });
  }
}

/** Install cluster components (ceph first) on an already-provisioned cluster. */
export async function installCluster(clusterName: string): Promise<void> {
  const cluster = await getCluster(clusterName);
  await installComponents(clusterName, cluster);
}

/** Base domain from a non-cluster-member machine, for public DNS inheritance. */
async function findSiblingBaseDomain(excludeControlNode: string): Promise<string | undefined> {
  const machines = await configService.listMachines();
  for (const m of machines) {
    if (m.name !== excludeControlNode && m.config.infra?.baseDomain) {
      return m.config.infra.baseDomain;
    }
  }
  return undefined;
}

/**
 * Push infra to the control node and publish the cluster's wildcard DNS
 * (`*.{cluster}.{controlNode}.{base}`) so k8s-repo URLs resolve. Best-effort and
 * cloud-only: KVM control nodes sit on a private LAN with no public DNS. The
 * DNS calls are the wave-4 seam (ensureClusterDnsRecords).
 */
async function configureControlNodeDns(
  clusterName: string,
  cluster: ClusterConfig,
  options: CreateClusterOptions
): Promise<void> {
  if (isKvmProvider(cluster.provider)) return;
  try {
    const controlNode = await resolveControlNode(clusterName);
    const machine = await configService.getLocalMachine(controlNode);
    const baseDomain = options.baseDomain ?? (await findSiblingBaseDomain(controlNode));
    if (!baseDomain) {
      outputService.info(
        `Cluster "${clusterName}": no base domain available; skipping public DNS. Set infra on a machine or pass --base-domain to publish cluster URLs.`
      );
      return;
    }
    await configService.setMachineInfra(controlNode, { baseDomain, publicIPv4: machine.ip });
    await pushInfraConfig(controlNode, { debug: options.debug });
    const local = await configService.getLocalConfig();
    const updated = await configService.getLocalMachine(controlNode);
    await ensureClusterDnsRecords(controlNode, clusterName, updated.infra ?? { baseDomain }, {
      cfDnsApiToken: local.cfDnsApiToken,
      cfDnsZoneId: local.cfDnsZoneId,
    });
  } catch (error) {
    outputService.warn(
      `Cluster "${clusterName}" DNS/infra setup skipped: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

/** Remove the cluster's public DNS during teardown (best-effort, cloud-only). */
async function removeControlNodeDns(clusterName: string, cluster: ClusterConfig): Promise<void> {
  if (isKvmProvider(cluster.provider)) return;
  try {
    const controlNode = await resolveControlNode(clusterName);
    const machine = await configService.getLocalMachine(controlNode);
    if (!machine.infra) return;
    const local = await configService.getLocalConfig();
    await removeClusterDnsRecords(controlNode, clusterName, machine.infra, {
      cfDnsApiToken: local.cfDnsApiToken,
      cfDnsZoneId: local.cfDnsZoneId,
    });
  } catch {
    // DNS cleanup is best-effort.
  }
}

/**
 * Create a cluster: provision pool members, materialize them into machines,
 * bootstrap renet on each, then install components (ceph first).
 */
export async function createCluster(
  clusterName: string,
  options: CreateClusterOptions = {}
): Promise<void> {
  const startTime = Date.now();
  const cluster = await getCluster(clusterName);
  // A KVM VM has the account renet created for the host's key, the same one renet's VMUser names (root only when the CLI itself runs as root with no SUDO_USER); a cloud one has the cloud default.
  const sshUser =
    options.sshUser ?? (isKvmProvider(cluster.provider) ? kvmVmUser() : DEFAULTS.CLOUD.SSH_USER);

  let members: ResolvedMember[];
  if (isKvmProvider(cluster.provider)) {
    const provisioned = await provisionKvmCluster(clusterName, cluster);
    members = provisioned.members;
    // Persist the id allocation before anything else can fail: destroy and scale address these VMs by id, so losing it strands them.
    await configService.updateCluster(clusterName, {
      kvm: provisioned.kvm,
    });
  } else {
    members = await provisionCloud(clusterName, cluster, options.debug);
  }

  await materializeClusterMachines(
    clusterName,
    members.map((m) => ({ pool: m.pool, index: m.index, ip: m.ip, user: sshUser }))
  );

  await bootstrapMembers(clusterName, members, sshUser, options.debug);
  await configureControlNodeDns(clusterName, cluster, options);
  await installComponents(clusterName, cluster, {
    debug: options.debug,
    controlDs: options.controlDs,
    embeddedRegistry: options.embeddedRegistry,
  });

  auditService.recordOperation({
    functionName: 'cluster_create',
    machineName: clusterName,
    success: true,
    exitCode: 0,
    durationMs: Date.now() - startTime,
  });
  outputService.success(
    `Cluster "${clusterName}" provisioned (${members.length} members). Install components when their wave lands.`
  );
}

export interface DestroyClusterOptions {
  force?: boolean;
  debug?: boolean;
}

/** Run a destroy step, letting --force downgrade its failure to a warning. */
async function destroyStep(step: () => Promise<void>, force: boolean | undefined): Promise<void> {
  try {
    await step();
  } catch (error) {
    if (!force) throw error;
    outputService.warn(
      `Cluster destroy failed but continuing (--force): ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

/** Tear down provisioned infrastructure for a cluster (cloud via tofu, KVM via renet ops). */
async function teardownInfra(
  clusterName: string,
  cluster: ClusterConfig,
  options: DestroyClusterOptions
): Promise<void> {
  if (isKvmProvider(cluster.provider)) {
    await destroyStep(() => teardownKvmCluster(clusterName, cluster), options.force);
    return;
  }
  const executor = new TofuExecutor(clusterTofuDir(clusterName));
  await destroyStep(() => executor.destroy({ debug: options.debug }), options.force);
  await executor.cleanup();
}

/** The names of the members the pools declare. */
function declaredMembers(clusterName: string, cluster: ClusterConfig): string[] {
  return cluster.pools.flatMap((pool) =>
    Array.from({ length: pool.count }, (_, i) => `${clusterName}-${pool.name}-${i + 1}`)
  );
}

/** Remove the machines whose servers are gone (best-effort per machine). */
async function removeClusterMachines(names: Set<string>): Promise<void> {
  for (const name of names) {
    try {
      await removeMachineAndPlace(name);
    } catch {
      // Member may not have been materialized (partial create).
    }
  }
}

/**
 * The members that outlive the cluster. Membership is the machine's own `cluster` record; the provider deletes
 * the machines in `deleted`, so every other member stays: one joined by hand, or a KVM one an earlier scale-down could not
 * clean.
 */
async function stayingMembers(clusterName: string, deleted: Set<string>): Promise<string[]> {
  return (await configService.listMachines())
    .filter((m) => m.config.cluster?.cluster === clusterName && !deleted.has(m.name))
    .map((m) => m.name);
}

/** Ask before the records of machines go whose VMs are not on this computer: they may be on another one, which --yes cannot know. */
function confirmGone(clusterName: string, plan: DestroyPlan): Promise<boolean> {
  return askInPerson(
    t(
      plan.teardown
        ? 'commands.cluster.destroy.confirmGone'
        : 'commands.cluster.destroy.confirmAllGone',
      {
        cluster: clusterName,
        machines: plan.gone.join(', '),
        host: hostname(),
      }
    )
  );
}

/** Uninstall the members that stay. With every VM gone the command touches no machine, and names them for `cluster evict`. */
function releaseStaying(
  clusterName: string,
  staying: string[],
  plan: DestroyPlan,
  debug: boolean | undefined
): Promise<LeftoverMachine[]> {
  if (plan.teardown || plan.gone.length === 0) {
    return cleanClusterMachines(clusterName, staying, undefined, debug);
  }
  const reason = t('commands.cluster.destroy.notTouched');
  return Promise.resolve(staying.map((machine) => ({ machine, reason })));
}

/**
 * Destroy a cluster: uninstall the machines that stay, tear the infrastructure down, remove the materialized machines and
 * the record. A machine that could not be cleaned stops nothing; it is named in the error the command ends with. Before all
 * of it every machine is checked (`assertDestroysOwnCluster`), and one that fails the check, or cannot be listed, stops the run.
 */
export async function destroyCluster(
  clusterName: string,
  options: DestroyClusterOptions = {}
): Promise<void> {
  const startTime = Date.now();
  const cluster = await getCluster(clusterName);
  const plan = await assertDestroysOwnCluster(clusterName, cluster, {
    folder: clusterTofuDir(clusterName),
    debug: options.debug,
  });
  // --force does not answer this one: it only skips the question about the destroy itself.
  if (plan.gone.length > 0 && !(await confirmGone(clusterName, plan))) {
    outputService.info(t('commands.cluster.destroy.aborted'));
    return;
  }

  const deleted = new Set([...declaredMembers(clusterName, cluster), ...plan.servers]);
  const leftovers = await releaseStaying(
    clusterName,
    await stayingMembers(clusterName, deleted),
    plan,
    options.debug
  );

  // Remove DNS before the machines (removeClusterDnsRecords reads the control node's infra, which disappears with the machine records).
  await removeControlNodeDns(clusterName, cluster);
  if (plan.teardown) await teardownInfra(clusterName, cluster, options);
  else if (plan.gone.length > 0) await forgetKvmCluster(clusterName, cluster);
  else outputService.warn(t('commands.cluster.destroy.neverBuilt', { cluster: clusterName }));
  await removeClusterMachines(deleted);
  await configService.removeCluster(clusterName);

  auditService.recordOperation({
    functionName: 'cluster_destroy',
    machineName: clusterName,
    success: leftovers.length === 0,
    exitCode: leftovers.length === 0 ? 0 : EXIT_CODES.INFRA_FAILED,
    durationMs: Date.now() - startTime,
  });
  if (leftovers.length > 0) {
    throw leftoverError(
      t('commands.cluster.cleanup.destroyedWithLeftovers', {
        cluster: clusterName,
        machines: leftovers.map((l) => l.machine).join(', '),
      }),
      leftovers
    );
  }
  outputService.success(`Cluster "${clusterName}" destroyed.`);
}

export interface ScaleClusterOptions {
  pool: string;
  count: number;
  debug?: boolean;
}

/**
 * Scale a pool up or down: materialize/remove members, then per pool role add
 * k8s agents (join) or remove them (drain + node remove, then the uninstall on
 * the machine: a scale-down deletes no machine, so each one stays). Ceph pool scaling
 * (cephadm orch host add/OSD) is reported as a follow-up.
 */
export async function scaleCluster(
  clusterName: string,
  options: ScaleClusterOptions
): Promise<void> {
  const startTime = Date.now();
  const cluster = await getCluster(clusterName);
  const pool = cluster.pools.find((p) => p.name === options.pool);
  if (!pool) {
    throw new Error(`Cluster "${clusterName}" has no pool named "${options.pool}".`);
  }
  const currentCount = pool.count;
  const targetCount = options.count;
  if (targetCount === currentCount) {
    outputService.info(`Pool "${options.pool}" is already at ${targetCount} node(s).`);
    return;
  }

  if (pool.role === 'ceph') {
    throw new Error(
      `Ceph pool scaling (cephadm orch host add / OSD add) is a follow-up. Scale k8s-agent pools now; grow ceph via cephadm directly.`
    );
  }
  if (pool.role !== 'k8s-agent') {
    throw new Error(
      `Only k8s-agent pools scale in place. Pool "${options.pool}" has role "${pool.role}".`
    );
  }

  // Materialize new member machine records before joining (scale-up); a scale-down drops them at the end.
  if (targetCount > currentCount) {
    await growPool(clusterName, cluster, pool, targetCount, currentCount, options.debug);
  }
  // Before the first machine: a removed member leaves the config, and with it the record of where its datastore is mounted.
  const leaving = await leavingMachines(clusterName, pool.name, targetCount, currentCount);
  for (const { name } of leaving.members) await refuseHeldDatastores(name);
  const removed = await scaleK8sPool(clusterName, pool, targetCount, currentCount, options.debug);

  // Persist the new pool count.
  await configService.updateCluster(clusterName, {
    pools: cluster.pools.map((p) => (p.name === pool.name ? { ...p, count: targetCount } : p)),
  });

  // After the count is recorded: from here a removed node is out of the cluster whatever its machine answers, and `cluster evict` can still clean it.
  const leftovers = await cleanClusterMachines(clusterName, removed, cluster, options.debug);
  if (targetCount < currentCount) {
    await removeClusterMembersAbove(
      clusterName,
      pool.name,
      targetCount,
      currentCount,
      leftovers.map((l) => l.machine)
    );
  }

  auditService.recordOperation({
    functionName: 'cluster_scale',
    machineName: clusterName,
    success: leftovers.length === 0,
    exitCode: leftovers.length === 0 ? 0 : EXIT_CODES.INFRA_FAILED,
    durationMs: Date.now() - startTime,
  });
  if (leftovers.length > 0) {
    throw leftoverError(
      t('commands.cluster.cleanup.scaledWithLeftovers', {
        cluster: clusterName,
        pool: pool.name,
        count: targetCount,
        machines: leftovers.map((l) => l.machine).join(', '),
      }),
      leftovers
    );
  }
  outputService.success(
    `Cluster "${clusterName}" pool "${options.pool}" scaled ${currentCount} -> ${targetCount}.`
  );
}

/** Remove materialized member records for drained scale-down nodes, but not a leftover's or one another cluster holds now. */
async function removeClusterMembersAbove(
  clusterName: string,
  poolName: string,
  targetCount: number,
  currentCount: number,
  leftovers: string[]
): Promise<void> {
  for (let i = currentCount; i > targetCount; i--) {
    const name = `${clusterName}-${poolName}-${i}`;
    if (leftovers.includes(name)) continue;
    try {
      const holder = (await configService.getLocalMachine(name)).cluster?.cluster;
      if (holder !== undefined && holder !== clusterName) continue;
      await removeMachineAndPlace(name);
    } catch {
      // Member record may not exist; ignore.
    }
  }
}
