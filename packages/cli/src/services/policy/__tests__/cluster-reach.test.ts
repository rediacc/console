import { getCommand } from '@rediacc/shared/cli-contract';
import type { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * An agent needs a person's opt-in for the cluster and datastore commands, except where every machine they reach is a test VM
 * of the ops fleet. Driven through the real command line and the real rule for an address; only the config is made up.
 */
vi.mock('../../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => true,
}));

const { createCli } = await import('../../../cli.js');
const { configFileStorage } = await import('../../../adapters/config-file-storage.js');
const { configService } = await import('../../config/config-resources.js');

const VM = (n: number, cluster?: string) => ({
  ip: `192.168.111.${n}`,
  user: 'u',
  ...(cluster && { cluster: { cluster } }),
});
const pool = (count: number) => [{ name: 'control', role: 'control', count }];
const machines = {
  'vm-1': VM(1),
  'vm-2': VM(2),
  'k-1': VM(11, 'lab'),
  'k-2': VM(12, 'lab'),
  'mix-1': VM(21, 'mixed'),
  'mix-2': { ip: '203.0.113.9', user: 'u', cluster: { cluster: 'mixed' } },
  'half-1': VM(31, 'half'),
  'led-1': VM(41, 'led'),
  hostinger: { ip: '198.51.100.7', user: 'u' },
  'ops-worker': { ip: '198.51.100.8', user: 'u' },
  tricky: { ip: '192.168.111.5.example.com', user: 'u' },
};
const local = (machine: string) => ({ backend: { kind: 'local', machine, path: '/mnt/ds' } });
const rbd = { backend: { kind: 'rbd', pool: 'p', image: 'i' } };
const config = {
  schemaVersion: 3,
  resources: {
    machines,
    clusters: {
      lab: { provider: 'kvm', pools: pool(2), controlNode: 'k-1' },
      mixed: { provider: 'kvm', pools: pool(2) },
      half: { provider: 'kvm', pools: pool(2) },
      empty: { provider: 'kvm', pools: pool(1) },
      // Its one member is a test VM; its control node is not.
      led: { provider: 'kvm', pools: pool(1), controlNode: 'hostinger' },
    },
    datastores: {
      onvm: local('vm-1'),
      onhost: local('hostinger'),
      nowhere: local('vm-1'),
      gone: local('sold-machine'),
      fresh: local('vm-1'),
      freshonhost: local('hostinger'),
      freshtricky: local('tricky'),
      freshlooks: local('ops-worker'),
      freshgone: local('sold-machine'),
      cameback: local('hostinger'),
      wentaway: local('vm-1'),
      freshrbd: rbd,
      heldrbd: rbd,
      inlab: { ...rbd, cluster: 'lab' },
      inmixed: { ...rbd, cluster: 'mixed' },
    },
  },
  state: {
    datastores: {
      onvm: { attachedTo: 'vm-1' },
      onhost: { attachedTo: 'hostinger' },
      nowhere: { lastHolder: 'vm-1' },
      cameback: { lastHolder: 'vm-1' },
      wentaway: { lastHolder: 'hostinger' },
      heldrbd: { lastHolder: 'vm-1' },
      gone: { attachedTo: 'sold-machine' },
      inlab: { attachedTo: 'k-1' },
      inmixed: { attachedTo: 'mix-1' },
    },
  },
};

let out = '';
beforeEach(() => {
  delete process.env.REDIACC_ALLOW_CLUSTER_OPS;
  vi.spyOn(configFileStorage, 'exists').mockResolvedValue(false);
  vi.spyOn(configService, 'getCurrent').mockResolvedValue(config as never);
  vi.spyOn(configService, 'getLocalMachine').mockImplementation((name: string) =>
    Promise.resolve(machines[name as keyof typeof machines] as never)
  );
  out = '';
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
    out += String(chunk);
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  vi.spyOn(process, 'exit').mockImplementation((code?: unknown) => {
    throw new Error(`exit ${code}`);
  });
});
afterEach(() => vi.restoreAllMocks());

/** These two are judged by their action, which knows the cluster. What they do after that is replaced. */
const JUDGED_BY_ACTION: readonly string[] = ['cluster join', 'cluster evict'] as const;
const done = vi.hoisted(() => vi.fn());
vi.mock('../../cluster/cluster-membership.js', async (orig) => ({
  ...(await orig<object>()),
  joinCluster: done,
  evictCluster: done,
}));

/** Whether the lock stopped the command. An action is replaced, so one that gets through does nothing. */
async function isLocked(line: string): Promise<boolean> {
  out = '';
  done.mockReset();
  const words = line.split(' ');
  const pathKey = [3, 2].map((n) => words.slice(0, n).join(' ')).find((key) => getCommand(key));
  if (!pathKey) throw new Error(`no command in "${line}"`);
  const program = createCli();
  let leaf: Command = program;
  for (const word of pathKey.split(' ')) {
    leaf = leaf.commands.find((c) => c.name() === word) ?? leaf;
  }
  if (!JUDGED_BY_ACTION.includes(pathKey)) leaf.action(done);
  const error: unknown = await program
    .parseAsync(['node', 'rdc', '-o', 'json', ...words])
    .then(() => undefined)
    .catch((e: unknown) => e);
  const refused = `${out} ${String((error as { details?: string[] } | undefined)?.details)}`;
  if (refused.includes('AGENT_OPT_IN_MISSING')) {
    expect(done).not.toHaveBeenCalled();
    return true;
  }
  if (done.mock.calls.length !== 1) throw new Error(`"${line}" was not judged: ${refused}`);
  return false;
}

describe('the agent lock on cluster and datastore commands', () => {
  it.each([
    ['cluster destroy lab'],
    ['cluster snapshot create lab --snapshot s1'],
    ['cluster join vm-1 --cluster lab'],
    ['cluster evict k-2'],
    ['datastore create new --machine vm-1 --size 5G'],
    ['datastore detach onvm'],
    ['datastore delete onvm'],
    ['datastore resize onvm --size 9G'],
    ['datastore snapshot create onvm --snapshot s1'],
    ['datastore attach nowhere --to vm-2'],
    ['datastore attach fresh --to vm-1'],
    ['datastore attach fresh --to vm-2'],
    ['datastore attach heldrbd --to vm-1'],
    ['datastore fork inlab --tag t1 --attach-to vm-1 --writes local'],
    ['datastore delete inlab'],
  ])('leaves test VMs alone: %s', async (line) => {
    expect(await isLocked(line)).toBe(false);
  });

  it.each([
    ['a machine of a customer', 'datastore create new --machine hostinger --size 5G'],
    ['a name that only looks like a VM', 'datastore create new --machine ops-worker --size 5G'],
    ['an address that only begins like one', 'datastore create new --machine tricky --size 5G'],
    ['a machine nobody knows', 'datastore create new --machine who --size 5G'],
    ['a datastore on such a machine', 'datastore delete onhost'],
    ['a datastore whose machine is not in the config', 'datastore detach gone'],
    ['a datastore attached nowhere', 'datastore delete nowhere'],
    ['a datastore nobody knows', 'datastore delete who'],
    ['a cluster with one other node', 'cluster destroy mixed'],
    ['a datastore of that cluster', 'datastore delete inmixed'],
    ['a node of that cluster', 'cluster evict mix-1'],
    ['joining that cluster', 'cluster join vm-1 --cluster mixed'],
    ['a cluster of which one node has no entry', 'cluster destroy half'],
    ['a cluster without any node', 'cluster destroy empty'],
    ['a cluster led from another machine', 'cluster destroy led'],
    ['a cluster nobody knows', 'cluster destroy who'],
    ['attaching to another machine', 'datastore attach nowhere --to hostinger'],
    ['a new datastore that goes to another machine', 'datastore attach fresh --to hostinger'],
    ['a new datastore that lies on another machine', 'datastore attach freshonhost --to vm-1'],
    ['a new one on a name that looks like a VM', 'datastore attach freshlooks --to vm-1'],
    ['a new one on an address that begins like one', 'datastore attach freshtricky --to vm-1'],
    ['a new one on a machine nobody knows', 'datastore attach freshgone --to vm-1'],
    ['a new one in a pool, which lies on no machine', 'datastore attach freshrbd --to vm-1'],
    ['one that a VM held and that lies elsewhere', 'datastore attach cameback --to vm-1'],
    ['one that another machine held last', 'datastore attach wentaway --to vm-1'],
    ['deleting a new datastore', 'datastore delete fresh'],
    [
      'forking to another machine',
      'datastore fork inlab --tag t1 --attach-to hostinger --writes local',
    ],
    ['nodes that do not exist yet', 'cluster scale lab --pool control --count 3'],
    ['a copy of a cluster', 'cluster fork lab --tag t1 --to other'],
    ['a move to another place', 'cluster migrate lab --to elsewhere'],
  ])('stays on for %s', async (_what, line) => {
    expect(await isLocked(line)).toBe(true);
  });

  it('no environment variable makes a machine a test VM', async () => {
    process.env.VM_NET_BASE = '198.51.100';
    expect(await isLocked('datastore delete onhost')).toBe(true);
    delete process.env.VM_NET_BASE;
  });
});
