/**
 * The VMs a KVM cluster has on the hypervisor of this computer, and whose they are. The VM names carry only the cluster's
 * name and a number, so two configs with a cluster of the same name reach the same VMs.
 */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { buildGroupEnv, OpsManager } from '@rediacc/provisioning';
import { getConfigDir } from '@rediacc/shared/paths';
import { opsExecutorService } from '../executor/ops-executor.js';
import { recordStateOwner, stateOwner } from '../tofu/state-owner.js';
import type { KvmTopology } from './kvm-topology.js';

interface GroupVm {
  running: boolean;
  /** The libvirt network it is on; undefined when the hypervisor did not say. */
  network?: string;
  /** Its libvirt snapshots, which are destroyed with it. */
  snapshots?: string[];
}

export interface KvmGroup {
  /** VM id -> the VM, for each one that exists. */
  vms: Map<number, GroupVm>;
  /** Whether a VM missing from `vms` is known not to exist, rather than not found. */
  proven: boolean;
}

/**
 * Resolve renet the way every other CLI command does. The provisioning package's
 * own resolver walks up from __dirname, which is meaningless once the CLI is a
 * bundled single-file executable.
 */
export async function opsManagerFor(topology: KvmTopology, cephPool?: string): Promise<OpsManager> {
  const binaryPath = await opsExecutorService.getRenetPath();
  const groupEnv = buildGroupEnv(topology.network);
  // Finding #17: make the ops phase create the SAME pool the cluster/datastore path uses (default `rbd`) instead of its own `rediacc_rbd_pool`. Otherwise ops makes `rediacc_rbd_pool` and installCeph makes `rbd`, a non-idempotent double pool that also blows the pg budget on small topologies. One pool named what downstream references keeps create/install idempotent and pg-safe.
  if (cephPool) groupEnv.CEPH_POOL_NAME = cephPool;
  return new OpsManager({
    network: topology.network,
    renet: { binaryPath, rootPath: dirname(binaryPath) },
    groupEnv,
  });
}

/** Ask libvirt, as renet does. A failed command throws, so an answer is never taken for "no VM". */
async function virsh(...args: string[]): Promise<string[]> {
  const { stdout } = await promisify(execFile)('sudo', ['virsh', ...args], {
    env: { ...process.env, LC_ALL: 'C' },
  });
  return stdout.split('\n').map((line) => line.trim());
}

/** The Source column of the first interface of type `network` in `virsh domiflist`. */
async function networkOf(domain: string): Promise<string | undefined> {
  const rows = (await virsh('domiflist', domain)).map((line) => line.split(/\s+/));
  return rows.find((columns) => columns[1] === 'network')?.[2];
}

async function libvirtGroup(group: string): Promise<KvmGroup> {
  const prefix = `rediacc-${group}-`;
  const domains = (await virsh('list', '--all', '--name')).filter(
    (name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length))
  );
  const running = new Set(await virsh('list', '--state-running', '--name'));
  const vms = new Map<number, GroupVm>();
  for (const name of domains) {
    vms.set(Number(name.slice(prefix.length)), {
      running: running.has(name),
      network: await networkOf(name),
      snapshots: (await virsh('snapshot-list', name, '--name')).filter(Boolean),
    });
  }
  return { vms, proven: true };
}

/** The other backends are asked through renet, which reports a hypervisor that did not answer as "not found" too. */
async function reportedGroup(topology: KvmTopology): Promise<KvmGroup> {
  const result = await (await opsManagerFor(topology)).runOpsCommand(
    ['status'],
    ['--json'],
    30_000
  );
  if (result.code !== 0) throw new Error(result.stderr.trim() || `exit ${result.code}`);
  const { vms = [] } = JSON.parse(result.stdout) as { vms?: { id: number; status: string }[] };
  const found = vms.filter((vm) => vm.status !== 'not found');
  return {
    vms: new Map(found.map((vm) => [vm.id, { running: vm.status === 'running' }])),
    proven: false,
  };
}

/** The VMs of the cluster that exist on this computer. Throws when the hypervisor does not answer. */
export function kvmGroup(topology: KvmTopology): Promise<KvmGroup> {
  const libvirt = process.platform === 'linux' && (process.env.REDIACC_INFRA || 'kvm') === 'kvm';
  return libvirt && topology.network.group
    ? libvirtGroup(topology.network.group)
    : reportedGroup(topology);
}

/** The libvirt name of a VM of the cluster. */
export const kvmDomain = (topology: KvmTopology, id: number): string =>
  `rediacc-${topology.network.group}-${id}`;

const markFolder = (topology: KvmTopology): string =>
  join(getConfigDir(), 'kvm', topology.network.group ?? '');

/** Note on this computer which config creates the VMs. Written before the first one. */
export function markKvmGroup(topology: KvmTopology, configId: string): Promise<void> {
  return recordStateOwner(markFolder(topology), configId);
}

/** In the mark folder once every VM of the first create was up, right before the machines enter the config. */
const FINISHED = 'finished';

/** Note that the VMs are about to be recorded as machines, so that repositories may be placed on them. */
export async function noteKvmFinished(topology: KvmTopology): Promise<void> {
  await writeFile(join(markFolder(topology), FINISHED), '');
}

/**
 * Whether this config made the VMs and its create never got as far as recording them: no repository was ever placed on
 * one. A machine that was recorded and then taken out of the config does not count.
 */
export async function neverRecorded(topology: KvmTopology, configId: string): Promise<boolean> {
  const folder = markFolder(topology);
  return (await stateOwner(folder)) === configId && !existsSync(join(folder, FINISHED));
}

export async function unmarkKvmGroup(topology: KvmTopology): Promise<void> {
  await rm(markFolder(topology), { recursive: true, force: true });
}

/**
 * The names of VMs with an id of this cluster that are not this config's: another config is noted as their creator, or
 * they are on another network. With `known`, a VM without a note counts as this config's only when its id is in there.
 */
export async function foreignVms(
  topology: KvmTopology,
  group: KvmGroup,
  configId: string,
  known?: Set<number>
): Promise<string[]> {
  const owner = await stateOwner(markFolder(topology));
  const isForeign = (id: number): boolean => {
    const network = group.vms.get(id)?.network;
    if (network !== undefined && network !== topology.network.netName) return true;
    if (owner !== undefined) return owner !== configId;
    return known !== undefined && !known.has(id);
  };
  return [topology.network.bridgeId, ...topology.members.map((m) => m.vmId)]
    .filter((id) => group.vms.has(id) && isForeign(id))
    .map((id) => kvmDomain(topology, id));
}
