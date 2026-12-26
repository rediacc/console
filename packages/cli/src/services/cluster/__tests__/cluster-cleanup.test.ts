/**
 * `cluster destroy` and `cluster scale` down clean the machines that stay (renet `kube_uninstall`), keep the way to clean
 * the ones that could not be reached, and never touch a machine outside the cluster.
 */
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from '../../../commands/__tests__/job-deps.js';
import {
  type ClusterConfig,
  EXIT_CODES,
  type MachineConfig,
  type RdcConfig,
} from '../../../types/index.js';
import type { CliExitError } from '../../../utils/cli-exit-error.js';
import { configService } from '../../config/config-resources.js';
import { auditService } from '../../core/audit.js';
import { outputService } from '../../core/output.js';
import { resolveStepHandler } from '../../jobs/steps.js';
import { evictCluster } from '../cluster-membership.js';
import { destroyCluster, scaleCluster } from '../cluster-provision.js';
import { provisionKvmCluster } from '../kvm-provisioner.js';

const events = vi.hoisted(() => [] as string[]);
const teardown = vi.hoisted(() => vi.fn());
vi.mock('../kvm-provisioner.js', () => ({
  kvmVmUser: () => 'root',
  provisionKvmCluster: vi.fn(),
  teardownKvmCluster: teardown,
}));
// The check before a destroy has its own test (cluster-destroy-guard.test.ts); here every cluster passes it.
vi.mock('../cluster-destroy-guard.js', () => ({
  assertDestroysOwnCluster: () => Promise.resolve({ teardown: true, servers: [], gone: [] }),
}));
vi.mock('../../account/licensed-machines.js', () => ({
  removeMachineAndPlace: (name: string) => configService.removeMachine(name),
}));

const JOINED_MOUNT = `${WK_DATASTORE_PATH}/mounts/prod`;
const CREATED_MOUNT = '/mnt/rediacc-ds/ds-control-prod';

const member = (ip: string, cluster?: string, pool = 'w'): MachineConfig => ({
  ip,
  user: 'root',
  ...(cluster ? { cluster: { cluster, pool } } : {}),
});

let machines: Record<string, MachineConfig>;
let clusters: Record<string, ClusterConfig>;
let calls: { fn: string; machine: string; mount: unknown }[];
/** Every uninstall the fake refuses: a machine name, or `machine mount` for one mount only. */
let refused: Set<string>;
/** Machines whose uninstall outlives the attach window. */
let running: Set<string>;
/** What `kube_node_remove` fails with; undefined lets it pass. */
let removalError: { exitCode: number; error: string } | undefined;
/** What the step runner reports for a step that threw, and so stays on its ticket. */
let stepFailures: string[];
/** `state.datastores`: which machine mounts which named datastore. */
let datastores: Record<string, { attachedTo?: string }>;
let restoreJobDeps: () => void;

const warnings = () => vi.mocked(outputService.warn).mock.calls.map(([line]) => String(line));
const uninstalls = () => calls.filter((c) => c.fn === 'kube_uninstall');
const caught = (run: Promise<void>) =>
  run.then(
    () => undefined,
    (e: unknown) => e as CliExitError
  );

beforeEach(() => {
  events.length = 0;
  calls = [];
  refused = new Set();
  running = new Set();
  removalError = undefined;
  stepFailures = [];
  datastores = {};
  clusters = {
    prod: {
      provider: 'kvm',
      pools: [
        { name: 'cp', role: 'k8s-server', count: 1 },
        { name: 'w', role: 'k8s-agent', count: 3 },
      ],
    },
  };
  machines = {
    'prod-cp-1': member('10.0.0.1', 'prod', 'cp'),
    'prod-w-1': member('10.0.0.11', 'prod'),
    'prod-w-2': member('10.0.0.12', 'prod'),
    'prod-w-3': member('10.0.0.13', 'prod'),
    own1: member('10.0.1.1', 'prod'),
    own2: member('10.0.1.2', 'prod'),
    own3: member('10.0.1.3', 'prod'),
    other1: member('10.0.2.1', 'other'),
    single: member('10.0.2.2'),
  };
  vi.spyOn(outputService, 'info').mockReturnValue(undefined);
  vi.spyOn(outputService, 'success').mockReturnValue(undefined);
  vi.spyOn(outputService, 'warn').mockReturnValue(undefined);
  vi.spyOn(auditService, 'recordOperation').mockReturnValue(undefined);
  vi.spyOn(configService, 'getCurrent').mockImplementation(() => {
    const cfg: RdcConfig = createEmptyRdcConfig();
    cfg.resources = { machines, clusters };
    cfg.state = { ...cfg.state, datastores };
    return Promise.resolve(cfg);
  });
  vi.spyOn(configService, 'listMachines').mockImplementation(() =>
    Promise.resolve(Object.entries(machines).map(([name, config]) => ({ name, config })))
  );
  vi.spyOn(configService, 'getLocalMachine').mockImplementation((name) =>
    name in machines
      ? Promise.resolve(machines[name])
      : Promise.reject(new Error(`Machine "${name}" not found`))
  );
  vi.spyOn(configService, 'updateMachine').mockImplementation((name, updates) => {
    machines[name] = { ...machines[name], ...updates };
    return Promise.resolve();
  });
  vi.spyOn(configService, 'removeMachine').mockImplementation((name) => {
    delete machines[name];
    return Promise.resolve();
  });
  vi.spyOn(configService, 'updateCluster').mockImplementation((name, updates) => {
    clusters[name] = { ...clusters[name], ...updates };
    return Promise.resolve();
  });
  vi.spyOn(configService, 'removeCluster').mockImplementation((name) => {
    events.push('record');
    delete clusters[name];
    return Promise.resolve();
  });
  teardown.mockImplementation(() => {
    events.push('teardown');
    return Promise.resolve();
  });
  restoreJobDeps = installJobDeps(
    (o) => {
      const mount = (o.params as { mount_path?: string }).mount_path;
      calls.push({ fn: o.functionName, machine: o.machineName, mount });
      events.push(`${o.functionName} ${o.machineName}`);
      if (running.has(o.machineName)) {
        return Promise.resolve({ success: true, state: 'running', jobId: 'job-7' } as never);
      }
      if (o.functionName === 'kube_node_remove' && removalError) {
        return Promise.resolve({ success: false, ...removalError } as never);
      }
      const fails =
        o.functionName === 'kube_uninstall' &&
        (refused.has(o.machineName) || refused.has(`${o.machineName} ${mount}`));
      return Promise.resolve(
        (fails
          ? { success: false, exitCode: 1, error: 'no route to host' }
          : { success: true }) as never
      );
    },
    (line) => stepFailures.push(line)
  );
});

afterEach(() => {
  restoreJobDeps();
  vi.restoreAllMocks();
});

describe('cluster destroy cleans the machines that stay', () => {
  it('uninstalls every joined machine before the infrastructure and the record go, and ends its membership', async () => {
    await destroyCluster('prod');

    expect(uninstalls()).toEqual(
      ['own1', 'own2', 'own3'].map((machine) => ({
        fn: 'kube_uninstall',
        machine,
        mount: JOINED_MOUNT,
      }))
    );
    expect(events).toEqual([
      'kube_uninstall own1',
      'kube_uninstall own2',
      'kube_uninstall own3',
      'teardown',
      'record',
    ]);
    expect(machines.own1).toMatchObject({ ip: '10.0.1.1' });
    expect(machines.own1.cluster).toBeUndefined();
  });

  it('control: machines the provider deletes get no uninstall, and their records go', async () => {
    for (const own of ['own1', 'own2', 'own3']) delete machines[own];
    await destroyCluster('prod');
    expect(calls).toEqual([]);
    expect(Object.keys(machines)).toEqual(['other1', 'single']);
  });

  it('control: a machine of another cluster, or of none, is never touched', async () => {
    await destroyCluster('prod');
    expect(calls.map((c) => c.machine)).not.toContain('other1');
    expect(calls.map((c) => c.machine)).not.toContain('single');
    expect(machines.other1.cluster).toEqual({ cluster: 'other', pool: 'w' });
  });

  it.each([{ force: false }, { force: true }])(
    'one unreachable machine of three: the others are clean, it is named with its command, and it keeps its membership ($force)',
    async (options) => {
      refused.add('own2');
      const error = await caught(destroyCluster('prod', options));

      expect(new Set(uninstalls().map((c) => c.machine))).toEqual(
        new Set(['own1', 'own2', 'own3'])
      );
      expect(events.slice(-2)).toEqual(['teardown', 'record']);
      expect(error?.exitCode).toBeGreaterThan(0);
      expect(error?.message).toContain('own2');
      expect(error?.message).not.toContain('own1');
      expect(error?.next?.options?.map((o) => o.run)).toEqual(['rdc cluster evict own2']);
      expect(error?.details?.join()).toContain('no route to host');
      expect(clusters).not.toHaveProperty('prod');
      expect(machines.own1.cluster).toBeUndefined();
      expect(machines.own2.cluster).toEqual({ cluster: 'prod', pool: 'w' });
      expect(outputService.success).not.toHaveBeenCalled();
    }
  );

  it('the named command cleans the machine later, with the cluster record gone', async () => {
    refused.add('own2');
    await caught(destroyCluster('prod'));

    // Still unreachable: the membership, the only way back to it, stays.
    const again = await caught(evictCluster('own2', {}));
    expect(again?.exitCode).toBeGreaterThan(0);
    expect(machines.own2.cluster).toEqual({ cluster: 'prod', pool: 'w' });

    refused.clear();
    calls = [];
    await evictCluster('own2', {});
    expect(calls).toEqual([{ fn: 'kube_uninstall', machine: 'own2', mount: JOINED_MOUNT }]);
    expect(machines.own2.cluster).toBeUndefined();
  });

  it('evict --force lets go of a machine that never comes back', async () => {
    refused.add('own2');
    await caught(destroyCluster('prod'));
    await evictCluster('own2', { force: true });
    expect(machines.own2.cluster).toBeUndefined();
    expect(outputService.warn).toHaveBeenCalled();
    // The machine still holds files and keys, so the record is no success.
    expect(auditService.recordOperation).toHaveBeenLastCalledWith(
      expect.objectContaining({
        functionName: 'cluster_evict',
        machineName: 'own2',
        success: false,
        exitCode: EXIT_CODES.INFRA_FAILED,
      })
    );
  });

  it('a leftover of a destroyed cluster is cleaned with its datastore mounted: no cluster is left to move it to', async () => {
    refused.add('own2');
    await caught(destroyCluster('prod'));
    refused.clear();
    datastores = { 'ds-alpha': { attachedTo: 'own2' } };
    calls = [];
    await evictCluster('own2', {});
    expect(calls.map((c) => c.fn)).toEqual(['kube_uninstall']);
    expect(machines.own2.cluster).toBeUndefined();
  });

  it('an uninstall still running on a machine is named, and no second one starts beside it', async () => {
    running.add('own2');
    const error = await caught(destroyCluster('prod'));
    expect(uninstalls().filter((c) => c.machine === 'own2')).toHaveLength(1);
    expect(error?.message).toContain('own2');
    expect(error?.details?.join()).toContain('job-7');
    expect(machines.own2.cluster).toEqual({ cluster: 'prod', pool: 'w' });
  });

  it('a failed teardown keeps the cluster record, and the next run skips what is already clean', async () => {
    teardown.mockRejectedValueOnce(new Error('ops down failed'));
    await expect(destroyCluster('prod')).rejects.toThrow('ops down failed');
    expect(clusters).toHaveProperty('prod');
    calls = [];
    await destroyCluster('prod');
    expect(calls).toEqual([]);
  });
});

describe('cluster scale down cleans the machines that leave', () => {
  const shrink = (count: number) => scaleCluster('prod', { pool: 'w', count });

  it('removes each node on the control plane by address, then uninstalls on the machine, then drops the record', async () => {
    await shrink(1);
    expect(calls).toEqual([
      { fn: 'kube_node_remove', machine: 'prod-cp-1', mount: CREATED_MOUNT },
      { fn: 'kube_node_remove', machine: 'prod-cp-1', mount: CREATED_MOUNT },
      { fn: 'kube_uninstall', machine: 'prod-w-3', mount: CREATED_MOUNT },
      { fn: 'kube_uninstall', machine: 'prod-w-2', mount: CREATED_MOUNT },
    ]);
    expect(machines).not.toHaveProperty('prod-w-3');
    expect(machines).not.toHaveProperty('prod-w-2');
    expect(machines).toHaveProperty('prod-w-1');
    expect(clusters.prod.pools[1].count).toBe(1);
  });

  it('an agent that was joined again keeps its files under the other mount, and that one is uninstalled', async () => {
    refused.add(`prod-w-3 ${CREATED_MOUNT}`);
    await shrink(2);
    expect(uninstalls().map((c) => c.mount)).toEqual([CREATED_MOUNT, JOINED_MOUNT]);
    expect(machines).not.toHaveProperty('prod-w-3');
  });

  it('one unreachable machine of three: the others are clean, it is named and keeps its record', async () => {
    refused.add('prod-w-2');
    const error = await caught(shrink(0));

    expect(error?.exitCode).toBeGreaterThan(0);
    expect(error?.message).toContain('prod-w-2');
    expect(error?.next?.options?.map((o) => o.run)).toEqual(['rdc cluster evict prod-w-2']);
    expect(machines).not.toHaveProperty('prod-w-3');
    expect(machines).not.toHaveProperty('prod-w-1');
    expect(machines['prod-w-2'].cluster).toEqual({ cluster: 'prod', pool: 'w' });
    expect(clusters.prod.pools[1].count).toBe(0);

    refused.clear();
    calls = [];
    await evictCluster('prod-w-2', {});
    // The control plane already dropped this node.
    expect(calls).toEqual([{ fn: 'kube_uninstall', machine: 'prod-w-2', mount: CREATED_MOUNT }]);
    expect(machines['prod-w-2'].cluster).toBeUndefined();
  });

  it('a leftover of a running cluster that still mounts a datastore is refused until it moves', async () => {
    refused.add('prod-w-3');
    await caught(shrink(2));
    refused.clear();
    calls = [];
    datastores = { 'ds-alpha': { attachedTo: 'prod-w-3' } };
    await expect(evictCluster('prod-w-3', {})).rejects.toThrow(/still mounts datastore/);
    expect(calls).toEqual([]);
    expect(machines['prod-w-3'].cluster).toEqual({ cluster: 'prod', pool: 'w' });

    datastores = { 'ds-alpha': { attachedTo: 'prod-w-1' } };
    await evictCluster('prod-w-3', {});
    expect(machines['prod-w-3'].cluster).toBeUndefined();
  });

  it.each(['prod-w-3', 'prod-w-2', 'prod-w-1'])(
    'a pool member without a config record (%s) is no member: the others leave and the count is recorded',
    async (missing) => {
      delete machines[missing];
      await shrink(0);
      const others = ['prod-w-3', 'prod-w-2', 'prod-w-1'].filter((name) => name !== missing);
      expect(uninstalls().map((c) => c.machine)).toEqual(others);
      expect(calls.filter((c) => c.fn === 'kube_node_remove')).toHaveLength(2);
      expect(clusters.prod.pools[1].count).toBe(0);
      expect(warnings()).toContainEqual(expect.stringContaining(missing));
      expect(warnings().join()).toContain('kubectl delete node');
    }
  );

  it('control: a machine that left for another cluster is neither uninstalled nor dropped from the config', async () => {
    machines['prod-w-3'] = member('10.0.0.13', 'other');
    await shrink(2);
    expect(calls).toEqual([]);
    expect(machines['prod-w-3'].cluster?.cluster).toBe('other');
    expect(warnings()).toEqual([expect.stringContaining('prod-w-3')]);
    expect(clusters.prod.pools[1].count).toBe(2);
  });

  it('a member that still mounts a datastore stops the scale-down before any machine is touched', async () => {
    datastores = { 'ds-alpha': { attachedTo: 'prod-w-2' } };
    await expect(shrink(1)).rejects.toThrow(/"prod-w-2" still mounts datastore\(s\) ds-alpha/);
    expect(calls).toEqual([]);
    expect(clusters.prod.pools[1].count).toBe(3);
    expect(Object.keys(machines)).toContain('prod-w-3');
  });

  it('control: a datastore on a member that stays does not stop it', async () => {
    datastores = { 'ds-alpha': { attachedTo: 'prod-w-1' } };
    await shrink(1);
    expect(uninstalls()).toHaveLength(2);
    expect(warnings()).toEqual([]);
  });

  it('control: machines that stay in the pool, and machines joined by hand, are not touched', async () => {
    await shrink(2);
    expect(uninstalls().map((c) => c.machine)).toEqual(['prod-w-3']);
    expect(machines.own1.cluster).toEqual({ cluster: 'prod', pool: 'w' });
  });
});

describe('cluster evict finds the files of an agent cluster create made', () => {
  it('uninstalls under the control datastore path, where create joined it', async () => {
    await evictCluster('prod-w-1', {});
    expect(calls).toEqual([
      { fn: 'kube_node_remove', machine: 'prod-cp-1', mount: CREATED_MOUNT },
      { fn: 'kube_uninstall', machine: 'prod-w-1', mount: CREATED_MOUNT },
    ]);
  });

  it('control: a machine outside the agent pools is never uninstalled at the control plane path', async () => {
    refused.add('own1');
    await caught(evictCluster('own1', {}));
    expect(uninstalls()).toEqual([{ fn: 'kube_uninstall', machine: 'own1', mount: JOINED_MOUNT }]);
  });
});

describe('cluster evict whose uninstall fails', () => {
  const lastAudit = () => vi.mocked(auditService.recordOperation).mock.lastCall?.[0];

  it('keeps the membership, names the command, and the repeated command finishes the job', async () => {
    refused.add('own1');
    const error = await caught(evictCluster('own1', {}));
    expect(error?.exitCode).toBe(EXIT_CODES.INFRA_FAILED);
    expect(error?.details?.join()).toContain('no route to host');
    expect(error?.next?.options?.map((o) => o.run)).toEqual([
      'rdc cluster evict own1',
      'rdc cluster evict own1 --force',
    ]);
    expect(machines.own1.cluster).toEqual({ cluster: 'prod', pool: 'w' });
    expect(lastAudit()).toMatchObject({ functionName: 'cluster_evict', success: false });
    expect(outputService.success).not.toHaveBeenCalled();

    // The control plane dropped the node the first time, so renet finds none at this address now.
    refused.clear();
    calls = [];
    removalError = { exitCode: 21, error: 'no cluster node has InternalIP 10.0.1.1' };
    await evictCluster('own1', {});
    expect(calls.map((c) => [c.fn, c.machine])).toEqual([
      ['kube_node_remove', 'prod-cp-1'],
      ['kube_uninstall', 'own1'],
    ]);
    expect(machines.own1.cluster).toBeUndefined();
  });

  it('--force lets go of the machine, and the audit record is no success', async () => {
    refused.add('own1');
    await evictCluster('own1', { force: true });
    expect(machines.own1.cluster).toBeUndefined();
    expect(lastAudit()).toMatchObject({ success: false, exitCode: EXIT_CODES.INFRA_FAILED });
    expect(outputService.success).not.toHaveBeenCalled();
  });

  it.each([
    'kubectl drain w1: no cluster node has InternalIP 10.0.1.1',
    'kubectl delete node w1: InternalIP 10.0.1.1: connection refused',
  ])(
    'a failure that only names the address stops before the machine is touched: %s',
    async (error) => {
      removalError = { exitCode: 1, error };
      await expect(evictCluster('own1', {})).rejects.toThrow(/kube_node_remove/);
      expect(uninstalls()).toEqual([]);
      expect(machines.own1.cluster).toEqual({ cluster: 'prod', pool: 'w' });
    }
  );

  it('a failing config write is the error of the command, and no step stays on the ticket to run again', async () => {
    refused.add('own1');
    vi.mocked(configService.updateMachine).mockRejectedValue(new Error('config is locked'));
    const error = await caught(evictCluster('own1', { force: true }));
    expect(error?.message).toContain('config is locked');
    expect(stepFailures).toEqual([]);
  });
});

// A step runs again later when it throws, on a machine that may have joined a cluster again by then. With no command
// waiting (`rdc job wait`, the finished-while-away notice) the failure is a warning instead.
describe('the second phase of an eviction with no command waiting', () => {
  const runTail = async () => {
    const tail = await resolveStepHandler('evictClusterTail');
    await tail({
      jobId: 'job-9',
      machine: 'prod-cp-1',
      state: 'succeeded',
      params: { member: 'own1', cluster: 'prod', startedAt: new Date().toISOString() },
    });
  };

  it('a plain error (a locked config) comes out as one warning with its message', async () => {
    vi.mocked(configService.getCurrent).mockRejectedValue(new Error('config is locked'));
    await expect(runTail()).resolves.toBeUndefined();
    expect(warnings()).toEqual(['config is locked']);
  });

  it('a failed uninstall comes out as one warning with its details and the commands to run', async () => {
    refused.add('own1');
    await expect(runTail()).resolves.toBeUndefined();
    expect(warnings()).toHaveLength(1);
    expect(warnings()[0]).toContain('own1 still holds files');
    expect(warnings()[0]).toContain('no route to host');
    expect(warnings()[0]).toMatch(/rdc cluster evict own1$/m);
    expect(warnings()[0]).toContain('rdc cluster evict own1 --force');
    expect(machines.own1.cluster).toEqual({ cluster: 'prod', pool: 'w' });
  });

  it('control: a success warns nothing and ends the membership', async () => {
    await runTail();
    expect(warnings()).toEqual([]);
    expect(machines.own1.cluster).toBeUndefined();
  });
});

describe('cluster scale up', () => {
  it('reads the join token where the control plane is installed', async () => {
    delete machines['prod-w-3'];
    clusters.prod.pools[1].count = 2;
    vi.mocked(provisionKvmCluster).mockImplementation(() => {
      machines['prod-w-3'] = member('10.0.0.13', 'prod');
      return Promise.resolve({ members: [], kvm: undefined as never });
    });
    await expect(scaleCluster('prod', { pool: 'w', count: 3 })).rejects.toThrow(/join token/);
    expect(calls).toEqual([{ fn: 'kube_join_token', machine: 'prod-cp-1', mount: CREATED_MOUNT }]);
  });
});
