/**
 * Who gets the kubeconfig of a cluster: judged as access to its control node.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.CLAUDECODE = '1';
  return { opened: [] as string[] };
});
vi.mock('../../../utils/ops-vm.js', () => ({
  isOpsVmPlacement: () => Promise.resolve(false),
  isOpsVmMachine: (machine: string) => Promise.resolve(machine === 'vm1'),
}));
vi.mock('../../../services/config/config-cluster-ops.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveControlNode: (cluster: string) => Promise.resolve(cluster === 'lab' ? 'vm1' : 'm1'),
}));
vi.mock('../../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: (machine: string) => {
      h.opened.push(machine);
      return Promise.reject(new Error('connected'));
    },
  },
}));

const { createCli } = await import('../../../cli.js');
const { configFileStorage } = await import('../../../adapters/config-file-storage.js');

const saved = { ...process.env };

async function kubeconfig(cluster: string): Promise<void> {
  await createCli()
    .parseAsync(['node', 'rdc', '-o', 'json', 'cluster', 'kubeconfig', cluster])
    .catch(() => undefined);
}

beforeEach(() => {
  h.opened = [];
  delete process.env.REDIACC_ALLOW_GRAND_REPO;
  delete process.env.REDIACC_ALLOW_CLUSTER_OPS;
  delete process.env.REDIACC_ACCOUNT_SERVER;
  vi.spyOn(configFileStorage, 'exists').mockResolvedValue(false);
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Error('exit');
  });
});
afterEach(() => {
  process.env = { ...saved };
  vi.restoreAllMocks();
});

describe('cluster kubeconfig, run by an agent', () => {
  it('opens no connection without the right to the control node', async () => {
    await kubeconfig('prod');
    expect(h.opened).toEqual([]);
  });

  it('reads it where the agent has the control node', async () => {
    await kubeconfig('lab');
    expect(h.opened).toEqual(['vm1']);
  });
});
