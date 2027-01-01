/**
 * A repeated `cluster create` or a growing pool must not make an existing VM anew (finding #dc29a962). `renet ops up`
 * recreates every VM that does not run and wipes each Ceph VM it is given, so what counts is what it is given.
 */

import { rmSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClusterConfig } from '../../../types/index.js';

const h = vi.hoisted(() => ({
  root: '',
  ids: {} as Record<string, number[]>,
  id: 'mine',
  /** Domain -> its state and network; undefined when libvirt does not answer. */
  domains: undefined as Record<string, [running: boolean, network: string]> | undefined,
  ups: [] as { env: Record<string, string>; args: string[] }[],
  /** What renet writes to stderr; empty for a run that succeeds. */
  upError: '',
  /** What `renet ops status` lists on the backends other than libvirt. */
  reported: [] as { id: number; status: string }[],
}));

vi.mock('@rediacc/shared/paths', async (original) => {
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  h.root = mkdtempSync(join(tmpdir(), 'kvm-existing-'));
  return {
    ...(await original<typeof import('@rediacc/shared/paths')>()),
    getConfigDir: () => h.root,
  };
});
vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  execFile: (
    _sudo: string,
    [, command, ...args]: string[],
    _options: unknown,
    done: (error: Error | null, out?: { stdout: string }) => void
  ) => {
    const { domains } = h;
    if (!domains) return done(new Error('failed to connect to the hypervisor'));
    if (command === 'snapshot-list') return done(null, { stdout: '\n' });
    if (command === 'domiflist') {
      const row = `vnet0  network  ${domains[args[0]][1]}  virtio  52:54:00:00:00:0b`;
      return done(null, { stdout: ` Interface Type Source Model MAC\n-----\n ${row}\n` });
    }
    const names = Object.keys(domains).filter((d) => args.includes('--all') || domains[d][0]);
    return done(null, { stdout: `${names.join('\n')}\n\n` });
  },
}));
vi.mock('@rediacc/provisioning', async (original) => ({
  buildGroupEnv: (await original<typeof import('@rediacc/provisioning')>()).buildGroupEnv,
  OpsManager: class {
    constructor(private readonly config: { groupEnv: Record<string, string> }) {}
    runOpsCommand = (subcommands: string[], args: string[]) => {
      if (subcommands[0] === 'status') {
        const stdout = JSON.stringify({ success: true, vms: h.reported });
        return Promise.resolve({ code: 0, stdout, stderr: '' });
      }
      h.ups.push({ env: this.config.groupEnv, args: [...subcommands, ...args] });
      return Promise.resolve({ code: h.upError ? 1 : 0, stdout: '', stderr: h.upError });
    };
    waitForAllVMs = () => Promise.resolve(true);
  },
}));
vi.mock('../../executor/ops-executor.js', () => ({
  opsExecutorService: { getRenetPath: () => Promise.resolve('/bin/renet') },
}));
vi.mock('../../config/config-cluster-logic.js', () => ({
  getClusterMemberIdsFromConfig: () => h.ids,
  setClusterMemberIdsInStore: (_c: string, _n: string, ids: Record<string, number[]>) => {
    h.ids = ids;
    return Promise.resolve();
  },
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({ id: h.id }),
    listMachines: () => Promise.resolve([]),
    getEffectiveConfigName: () => 'c',
  },
}));
vi.mock('../../core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../repo/orphan-repos.js', () => ({
  assertImagesNamed: () => Promise.resolve({ attached: [], detached: [] }),
}));

import { assertDestroysOwnCluster } from '../cluster-destroy-guard.js';
import { neverRecorded } from '../kvm-group.js';
import { provisionKvmCluster } from '../kvm-provisioner.js';
import { resolveKvmTopology } from '../kvm-topology.js';

const cluster = (workers: number, ceph = 0): ClusterConfig => ({
  provider: 'kvm',
  kvm: { netName: 'net12', netBase: '10.0.0', controlId: 1 },
  pools: [
    { name: 'w', role: 'k8s-agent', count: workers },
    ...(ceph ? [{ name: 's', role: 'ceph' as const, count: ceph }] : []),
  ],
});
const running = (...ids: number[]) =>
  Object.fromEntries(
    ids.map((id): [string, [boolean, string]] => [`rediacc-prod-${id}`, [true, 'net12']])
  );
const booted = () => h.ups.map(({ env }) => [env.VM_WORKERS, env.VM_CEPH_NODES]);

beforeEach(() => {
  rmSync(`${h.root}/kvm`, { recursive: true, force: true });
  Object.assign(h, { ids: {}, id: 'mine', domains: {}, ups: [], upError: '', reported: [] });
});

describe.skipIf(process.platform !== 'linux')('a KVM cluster that exists', () => {
  it('control: a new one boots every VM, next to a cluster with a similar name', async () => {
    h.domains = { 'rediacc-prod-eu-11': [true, 'net9'], rediacc11: [true, 'net11'] };
    await provisionKvmCluster('prod', cluster(2, 2));
    expect(booted()).toEqual([['11 12', '21 22']]);
    expect(h.ids).toEqual({ w: [11, 12], s: [21, 22] });
  });

  it('is never made anew by a repeated create, which goes on where the first one stopped', async () => {
    h.upError = 'killed';
    await expect(provisionKvmCluster('prod', cluster(2, 2))).rejects.toThrow(/ops up failed/);
    h.upError = '';
    h.domains = running(1, 11, 21, 22);
    await provisionKvmCluster('prod', cluster(2, 2));
    // Only the VM that is missing is named: renet makes a VM anew that it does not see running, and wipes a Ceph VM.
    expect(booted().at(-1)).toEqual(['12', '']);
    for (const { args } of h.ups) expect(args).toEqual(['up', '--keep-existing', '--parallel']);
  });

  it('gets only its new VMs when a pool grows, and keeps the ids of VMs a scale-down left', async () => {
    h.ids = { w: [11, 12], x: [13, 14], s: [21] };
    h.domains = running(1, 11, 12, 13, 14, 21);
    await provisionKvmCluster('prod', cluster(3, 1), { pool: 'w', above: 2 });
    expect(booted()).toEqual([['15', '']]);
    expect(h.ids).toEqual({ w: [11, 12, 15], x: [13, 14], s: [21] });
  });

  const refused = async (reason: RegExp, config = cluster(2), growth?: object): Promise<void> => {
    await expect(provisionKvmCluster('prod', config, growth as never)).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(reason),
    });
    expect(h.ups).toEqual([]);
  };

  it('is refused while a VM of it is stopped, which renet would make anew', async () => {
    h.ids = { w: [11, 12] };
    h.domains = { ...running(1, 11), 'rediacc-prod-12': [false, 'net12'] };
    await refused(/rediacc-prod-12.*sudo virsh start/);
    h.domains = { ...running(11, 12), 'rediacc-prod-1': [false, 'net12'] };
    await refused(/rediacc-prod-1 of/);
  });

  it('counts as never recorded until every VM of the first create was up', async () => {
    const unrecorded = (id: string) =>
      neverRecorded(resolveKvmTopology('prod', cluster(1), h.ids), id);
    await expect(unrecorded('mine')).resolves.toBe(false);
    h.upError = 'killed';
    await expect(provisionKvmCluster('prod', cluster(1))).rejects.toThrow(/killed/);
    await expect(unrecorded('mine')).resolves.toBe(true);
    await expect(unrecorded('theirs')).resolves.toBe(false);
    h.upError = '';
    h.domains = running(1);
    await provisionKvmCluster('prod', cluster(1));
    await expect(unrecorded('mine')).resolves.toBe(false);
    // A pool that fails to grow later changes nothing about that.
    h.domains = running(1, 11);
    h.upError = 'killed';
    const growth = provisionKvmCluster('prod', cluster(2), { pool: 'w', above: 1 });
    await expect(growth).rejects.toThrow(/killed/);
    await expect(unrecorded('mine')).resolves.toBe(false);
  });

  it('destroys unrecorded VMs only on the note of their own unfinished create', async () => {
    const destroy = () => assertDestroysOwnCluster('prod', cluster(1), { folder: '' });
    h.upError = 'killed';
    await expect(provisionKvmCluster('prod', cluster(1))).rejects.toThrow(/killed/);
    h.domains = running(1, 11);
    await expect(destroy()).resolves.toMatchObject({ teardown: true, servers: ['prod-w-1'] });
    // The same cluster from an rdc before the note, whose machines were taken out of the config: they may hold anything.
    rmSync(`${h.root}/kvm/prod/unfinished`);
    await expect(destroy()).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(/"prod-w-1"\) of cluster "prod" is not in this config/),
    });
    // Creating it again over VMs that exist writes no such note.
    h.upError = '';
    await provisionKvmCluster('prod', cluster(1));
    h.upError = 'killed';
    await expect(provisionKvmCluster('prod', cluster(1))).rejects.toThrow(/killed/);
    await expect(destroy()).rejects.toThrow(/not in this config/);
  });

  it('is refused by a renet too old to promise that it keeps what exists', async () => {
    h.upError = 'Error: unknown flag: --keep-existing';
    await expect(provisionKvmCluster('prod', cluster(1))).rejects.toMatchObject({
      exitCode: 12,
      message: expect.stringMatching(/too old.*rdc update/),
    });
  });

  it('is refused when some of its Ceph VMs are missing', async () => {
    h.ids = { w: [11], s: [21, 22] };
    h.domains = running(1, 11, 21);
    await refused(/rediacc-prod-22 do not exist.*wipe the others/, cluster(1, 2));
  });

  it("is refused when the VMs are not this config's", async () => {
    h.domains = running(11);
    await refused(/rediacc-prod-11 carry.*did not create/);
    h.ids = { w: [11, 12] };
    h.domains = { 'rediacc-prod-11': [true, 'net9'] };
    await refused(/did not create/);
    // The other config of this computer created them, on the same network and with the same ids.
    h.domains = {};
    h.id = 'theirs';
    await provisionKvmCluster('prod', cluster(2));
    h.ups = [];
    h.id = 'mine';
    h.domains = running(1, 11, 12);
    await refused(/did not create/);
  });

  it('is refused when libvirt does not answer, and a growth where no VM of it is', async () => {
    h.ids = { w: [11, 12] };
    await refused(/none of the VMs/, cluster(3), { pool: 'w', above: 2 });
    h.domains = undefined;
    await refused(/failed to connect/);
  });
});

// Every platform takes this path with another backend than libvirt, where a silent hypervisor reads as one without VMs.
describe('a KVM cluster on a backend that proves nothing', () => {
  beforeEach(() => {
    vi.stubEnv('REDIACC_INFRA', 'hyperv');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['none is listed', []],
    ['they are listed as not found', [21, 22].map((id) => ({ id, status: 'not found' }))],
  ])(
    'hands Ceph VMs over only with the promise to keep existing ones, when %s',
    async (_what, reported) => {
      h.reported = reported;
      // renet finds one that exists after all, and ends its run before the first change.
      h.upError = 'The VM rediacc-prod-21 exists and is not made anew';
      await expect(provisionKvmCluster('prod', cluster(1, 2))).rejects.toThrow(
        /rediacc-prod-21 exists/
      );
      // A renet that does not know the promise changes nothing either.
      h.upError = 'Error: unknown flag: --keep-existing';
      await expect(provisionKvmCluster('prod', cluster(1, 2))).rejects.toMatchObject({
        exitCode: 12,
        message: expect.stringMatching(/too old/),
      });
      // Control: a cluster with Ceph can be created here.
      h.upError = '';
      await provisionKvmCluster('prod', cluster(1, 2));
      expect(booted()).toEqual(Array.from({ length: 3 }, () => ['11', '21 22']));
      for (const { args } of h.ups) expect(args).toEqual(['up', '--keep-existing', '--parallel']);
    }
  );

  it('control: goes on without Ceph, or with one that exists, and takes a create for unfinished in no case', async () => {
    h.upError = 'killed';
    await expect(provisionKvmCluster('prod', cluster(1))).rejects.toThrow(/killed/);
    expect(booted()).toEqual([['11', '']]);
    const topology = resolveKvmTopology('prod', cluster(1), h.ids);
    await expect(neverRecorded(topology, 'mine')).resolves.toBe(false);
    h.upError = '';
    h.ids = { w: [11], s: [21] };
    h.reported = [1, 11, 21].map((id) => ({ id, status: 'running' }));
    await provisionKvmCluster('prod', cluster(1, 1));
    expect(booted().at(-1)).toEqual(['', '']);
  });
});
