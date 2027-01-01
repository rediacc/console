/**
 * What `cluster destroy` checks before it touches anything: the servers it would delete are the ones this config has
 * under those names, and every repository image on the machines of the cluster is one this config names. No flag
 * overrides it. The state folder of a cloud cluster and the VM group of a KVM one are found by the cluster's name alone,
 * so another config with a cluster of that name would lose its servers.
 */

import { t } from '../../i18n/index.js';
import type { ClusterConfig } from '../../types/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { getClusterMemberIdsFromConfig } from '../config/config-cluster-logic.js';
import { configService } from '../config/config-resources.js';
import { assertImagesNamed, type DestroyRefusal } from '../repo/orphan-repos.js';
import { TofuExecutor } from '../tofu/executor.js';
import { isKvmProvider } from '../tofu/provider-resolver.js';
import { stateResources } from '../tofu/state-owner.js';
import { foreignVms, type KvmGroup, kvmDomain, kvmGroup, neverRecorded } from './kvm-group.js';
import { type KvmTopology, resolveKvmTopology } from './kvm-topology.js';

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The servers named by the address outputs: member name -> address. */
function addressedServers(
  cluster: string,
  outputs: Record<string, { value: unknown }>
): Map<string, string> {
  const servers = new Map<string, string>();
  for (const [output, { value }] of Object.entries(outputs)) {
    const member = /^ipv4_(.+)_(\d+)$/.exec(output);
    if (member && value) servers.set(`${cluster}-${member[1]}-${member[2]}`, String(value));
  }
  return servers;
}

/**
 * The servers the state of a cloud cluster holds: member name -> address. Undefined without a state, from which OpenTofu
 * would delete nothing.
 */
async function cloudServers(
  cluster: string,
  folder: string
): Promise<Map<string, string> | undefined> {
  let outputs: Record<string, { value: unknown }>;
  let resources: string[] | undefined;
  try {
    resources = await stateResources(folder);
    if (resources === undefined) return undefined;
    outputs = await new TofuExecutor(folder).getOutputs();
  } catch (error) {
    throw stateMismatch(
      t('commands.cluster.destroy.stateUnreadable', { cluster, folder, error: messageOf(error) })
    );
  }
  const servers = addressedServers(cluster, outputs);
  // A server is a resource under its member name. One without an address, or a state without any, cannot be looked into.
  const isMember = (name: string): boolean => name.startsWith(`${cluster}-`) && /-\d+$/.test(name);
  const unplaced = resources.filter((name) => isMember(name) && !servers.has(name));
  if (unplaced.length > 0 || (resources.length > 0 && servers.size === 0)) {
    throw stateMismatch(
      t('commands.cluster.destroy.stateIncomplete', {
        cluster,
        folder,
        names: [...new Set(unplaced.length > 0 ? unplaced : resources)].join(', '),
      })
    );
  }
  return servers;
}

/** Refuse when a server is not in this config, or is there under another address. */
function assertOwnServers(
  cluster: string,
  servers: Map<string, string>,
  addresses: Map<string, string>
): void {
  for (const [machine, found] of servers) {
    const ip = addresses.get(machine);
    if (ip === found) continue;
    throw stateMismatch(
      ip === undefined
        ? t('commands.cluster.destroy.memberNotInConfig', { cluster, machine, found })
        : t('commands.cluster.destroy.otherServer', { cluster, machine, ip, found })
    );
  }
}

/** `gone` says what helps when the server of the machine is gone for good. */
function refusalFor(cluster: string, machine: string, gone: string | undefined): DestroyRefusal {
  return {
    unnamed: (count, images) =>
      t('commands.cluster.destroy.unnamedImages', { cluster, machine, count, images }),
    deleted: (count, apps) =>
      t('commands.cluster.destroy.deletedApps', { cluster, machine, count, apps }),
    unnamedKube: (count, apps) =>
      t('commands.cluster.destroy.unnamedKube', { cluster, machine, count, apps }),
    putAside: (count, copies, command) =>
      t('commands.cluster.destroy.putAside', { cluster, machine, count, copies, command }),
    unlisted: (error) =>
      `${t('commands.cluster.destroy.imagesUnlisted', { cluster, machine, error })}${gone ? ` ${gone}` : ''}`,
  };
}

/** List every machine, one after the other, and refuse at the first that is not safe. */
async function assertMachinesSafe(
  clusterName: string,
  cluster: ClusterConfig,
  machines: string[],
  options: { ifGone: CheckedPlan['ifGone']; debug?: boolean }
): Promise<void> {
  const attached = new Set<string>();
  const detached = new Set<string>();
  for (const machine of machines) {
    const refusal = refusalFor(clusterName, machine, options.ifGone(machine));
    const ceph = await assertImagesNamed(machine, refusal, { debug: options.debug });
    for (const name of ceph.attached) attached.add(name);
    for (const name of ceph.detached) detached.add(name);
  }
  // Its own Ceph goes with the cluster, and with it a datastore mounted nowhere, whose repositories nobody listed.
  const holdsCeph = cluster.pools.some((p) => p.role === 'ceph' || p.role === 'hyperconverged');
  const unread = [...detached].filter((name) => !attached.has(name));
  if (holdsCeph && unread.length > 0) {
    throw stateMismatch(
      t('commands.cluster.destroy.detachedDatastores', {
        cluster: clusterName,
        names: unread.join(', '),
      })
    );
  }
}

/** What a destroy that passed the check deletes. */
export interface DestroyPlan {
  /** Whether there is a KVM group or an OpenTofu state to tear down. */
  teardown: boolean;
  /** The machines whose servers go with it, one an earlier scale-down left in the state included. */
  servers: string[];
  /** Members whose VMs the hypervisor says do not exist. The person is asked before their records go. */
  gone: string[];
}

interface GuardOptions {
  folder: string;
  debug?: boolean;
}

interface CheckedPlan {
  plan: DestroyPlan;
  /** The addresses the servers have now, by machine name. */
  addresses: Map<string, string>;
  /** The advice for a machine that cannot be listed because its server is gone. */
  ifGone: (machine: string) => string | undefined;
  /** This config made the servers and never recorded them: they are in no config, and nothing was placed on them. */
  neverRecorded?: boolean;
}

const NOTHING_BUILT: CheckedPlan = {
  plan: { teardown: false, servers: [], gone: [] },
  addresses: new Map(),
  ifGone: () => undefined,
};

/** The VMs of the cluster on this computer, once none of them is another config's. */
async function ownGroup(
  cluster: string,
  topology: KvmTopology,
  configId: string
): Promise<KvmGroup> {
  let group: KvmGroup;
  let foreign: string[];
  try {
    group = await kvmGroup(topology);
    foreign = await foreignVms(topology, group, configId);
  } catch (error) {
    throw stateMismatch(
      t('commands.cluster.destroy.hypervisorSilent', { cluster, error: messageOf(error) })
    );
  }
  if (foreign.length > 0) {
    throw stateMismatch(
      t('commands.cluster.destroy.foreignVms', { cluster, names: foreign.join(', ') })
    );
  }
  // renet refuses these as well, but only after the machines that stay were cleaned.
  const held = [topology.network.bridgeId, ...topology.members.map((m) => m.vmId)]
    .map((id): [string, string[]] => [kvmDomain(topology, id), group.vms.get(id)?.snapshots ?? []])
    .filter(([, snapshots]) => snapshots.length > 0)
    .map(([name, snapshots]) => `${name} (${snapshots.join(', ')})`);
  if (held.length > 0) {
    throw stateMismatch(
      t('commands.cluster.destroy.snapshotsHeld', { cluster, names: held.join('; ') })
    );
  }
  return group;
}

/** Which members of a KVM cluster exist, and whether anything of it is left to tear down. */
async function kvmPlan(
  clusterName: string,
  cluster: ClusterConfig,
  isBuilt: boolean
): Promise<CheckedPlan> {
  const config = await configService.getCurrent();
  const ids = getClusterMemberIdsFromConfig(config, clusterName);
  if (!config || (!isBuilt && Object.keys(ids).length === 0)) {
    return NOTHING_BUILT;
  }
  const topology = resolveKvmTopology(clusterName, cluster, ids);
  const group = await ownGroup(clusterName, topology, config.id);
  const { bridgeId } = topology.network;
  const cephIds: number[] = topology.network.cephIds;
  const exists = (id: number): boolean => !group.proven || group.vms.has(id);
  // While a Ceph VM is left, the images a lost machine had mounted from it still exist: that machine stays to be listed.
  const holdsImages = cephIds.some(exists);
  const nameOf = (m: KvmTopology['members'][number]): string =>
    `${clusterName}-${m.pool}-${m.index}`;
  const lost = topology.members.filter((m) => !exists(m.vmId)).map(nameOf);
  const present = topology.members.filter((m) => holdsImages || exists(m.vmId));
  return {
    plan: {
      teardown: present.length > 0 || exists(bridgeId),
      servers: present.map(nameOf),
      gone: topology.members.filter((m) => !present.includes(m)).map(nameOf),
    },
    addresses: new Map(present.map((m) => [nameOf(m), m.ip])),
    neverRecorded: !isBuilt && (await neverRecorded(topology, config.id)),
    ifGone: (machine) =>
      lost.includes(machine)
        ? t('commands.cluster.destroy.cephLeft', {
            machine,
            names: cephIds
              .filter(exists)
              .map((id) => kvmDomain(topology, id))
              .join(', '),
          })
        : undefined,
  };
}

/** The servers in the state of a cloud cluster. Refused when the config has machines of it and the state is not here. */
async function cloudPlan(cluster: string, folder: string, built: string[]): Promise<CheckedPlan> {
  const addresses = await cloudServers(cluster, folder);
  if (addresses) {
    const ifGone = () => t('commands.cluster.destroy.serversGone', { cluster, folder });
    return {
      plan: { teardown: true, servers: [...addresses.keys()], gone: [] },
      addresses,
      ifGone,
    };
  }
  if (built.length === 0) return NOTHING_BUILT;
  throw stateMismatch(
    t('commands.cluster.destroy.stateMissing', { cluster, folder, machines: built.join(', ') })
  );
}

/**
 * Refuse a destroy that could take a repository of another config, or that would change things before it fails.
 *
 * @returns what the destroy deletes. Without a teardown there is no server to delete: this config never built the
 * cluster, or every VM of it is gone.
 */
export async function assertDestroysOwnCluster(
  clusterName: string,
  cluster: ClusterConfig,
  options: GuardOptions
): Promise<DestroyPlan> {
  const machines = await configService.listMachines();
  const recorded = new Map(machines.map((m) => [m.name, m.config.ip]));
  const declared = cluster.pools.flatMap((pool) =>
    Array.from({ length: pool.count }, (_, i) => `${clusterName}-${pool.name}-${i + 1}`)
  );
  const built = declared.filter((name) => recorded.has(name));

  const {
    plan,
    addresses,
    ifGone,
    neverRecorded: unrecorded,
  } = isKvmProvider(cluster.provider)
    ? await kvmPlan(clusterName, cluster, built.length > 0)
    : await cloudPlan(clusterName, options.folder, built);
  if (!plan.teardown) return plan;
  if (!unrecorded) assertOwnServers(clusterName, addresses, recorded);

  const joined = machines
    .filter((m) => m.config.cluster?.cluster === clusterName)
    .map((m) => m.name);
  const listed = new Set([...plan.servers, ...built, ...joined]);
  for (const name of unrecorded ? plan.servers : plan.gone) listed.delete(name);
  await assertMachinesSafe(clusterName, cluster, [...listed], {
    debug: options.debug,
    ifGone,
  });
  return plan;
}
