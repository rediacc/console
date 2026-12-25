/**
 * What `cluster destroy` checks before it touches anything: the servers it would delete are the ones this config has
 * under those names, and every repository image on the machines of the cluster is one this config names. No flag
 * overrides it. The state folder of a cloud cluster and the VM group of a KVM one are found by the cluster's name alone,
 * so another config with a cluster of that name would lose its servers.
 */

import { existsSync } from 'node:fs';
import { t } from '../../i18n/index.js';
import type { ClusterConfig } from '../../types/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { getClusterMemberIdsFromConfig } from '../config/config-cluster-logic.js';
import { configService } from '../config/config-resources.js';
import { assertImagesNamed, type DestroyRefusal } from '../repo/orphan-repos.js';
import { TofuExecutor } from '../tofu/executor.js';
import { isKvmProvider } from '../tofu/provider-resolver.js';
import { resolveKvmTopology } from './kvm-topology.js';

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The servers the state of a cloud cluster holds: member name -> address. */
async function cloudServers(cluster: string, folder: string): Promise<Map<string, string>> {
  let outputs: Record<string, { value: unknown }>;
  try {
    outputs = await new TofuExecutor(folder).getOutputs();
  } catch (error) {
    throw stateMismatch(
      t('commands.cluster.destroy.stateUnreadable', { cluster, folder, error: messageOf(error) })
    );
  }
  const servers = new Map<string, string>();
  for (const [output, { value }] of Object.entries(outputs)) {
    const member = /^ipv4_(.+)_(\d+)$/.exec(output);
    if (member && value) servers.set(`${cluster}-${member[1]}-${member[2]}`, String(value));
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

function refusalFor(cluster: string, machine: string, folder: string | undefined): DestroyRefusal {
  const gone =
    folder === undefined
      ? ''
      : ` ${t('commands.cluster.destroy.serversGone', { cluster, folder })}`;
  return {
    unnamed: (count, images) =>
      t('commands.cluster.destroy.unnamedImages', { cluster, machine, count, images }),
    unlisted: (error) =>
      `${t('commands.cluster.destroy.imagesUnlisted', { cluster, machine, error })}${gone}`,
  };
}

/** List every machine, one after the other, and refuse at the first that is not safe. */
async function assertMachinesSafe(
  clusterName: string,
  cluster: ClusterConfig,
  machines: string[],
  options: { folder?: string; debug?: boolean }
): Promise<void> {
  const attached = new Set<string>();
  const detached = new Set<string>();
  for (const machine of machines) {
    const refusal = refusalFor(clusterName, machine, options.folder);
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

/**
 * Refuse a destroy that could take a repository of another config.
 *
 * @returns false when this config never built the cluster, so there is no server of it to delete.
 */
export async function assertDestroysOwnCluster(
  clusterName: string,
  cluster: ClusterConfig,
  options: { folder: string; debug?: boolean }
): Promise<boolean> {
  const machines = await configService.listMachines();
  const addresses = new Map(machines.map((m) => [m.name, m.config.ip]));
  const declared = cluster.pools.flatMap((pool) =>
    Array.from({ length: pool.count }, (_, i) => `${clusterName}-${pool.name}-${i + 1}`)
  );
  const built = declared.filter((name) => addresses.has(name));

  const kvm = isKvmProvider(cluster.provider);
  let servers = new Map<string, string>();
  if (kvm) {
    const ids = getClusterMemberIdsFromConfig(await configService.getCurrent(), clusterName);
    if (built.length === 0 && Object.keys(ids).length === 0) return false;
    const { members } = resolveKvmTopology(clusterName, cluster, ids);
    servers = new Map(members.map((m) => [`${clusterName}-${m.pool}-${m.index}`, m.ip]));
  } else {
    // Without its state folder OpenTofu deletes nothing.
    if (!existsSync(options.folder)) return built.length > 0;
    servers = await cloudServers(clusterName, options.folder);
  }
  assertOwnServers(clusterName, servers, addresses);

  const joined = machines
    .filter((m) => m.config.cluster?.cluster === clusterName)
    .map((m) => m.name);
  await assertMachinesSafe(
    clusterName,
    cluster,
    [...new Set([...servers.keys(), ...built, ...joined])],
    { debug: options.debug, ...(!kvm && { folder: options.folder }) }
  );
  return true;
}
