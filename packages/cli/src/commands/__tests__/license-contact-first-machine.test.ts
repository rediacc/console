/** Whichever command first creates a machine asks about the license contact, before it creates anything (N32). */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  contact: vi.fn(),
  createMachine: vi.fn(),
  createCluster: vi.fn(),
  addCluster: vi.fn(),
  handled: vi.fn(),
}));
vi.mock('../../services/account/license-contact.js', () => ({ confirmLicenseContact: h.contact }));
vi.mock('../../services/tofu/index.js', () => ({
  createCloudMachine: h.createMachine,
  destroyCloudMachine: vi.fn(),
}));
vi.mock('../../services/cluster/cluster-provision.js', () => ({
  createCluster: h.createCluster,
  destroyCluster: vi.fn(),
  scaleCluster: vi.fn(),
}));
vi.mock('../../services/cluster/cluster-job.js', () => ({
  withClusterVerb: (_verb: string, run: () => unknown) => run(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    addCluster: h.addCluster,
    getLocalMachine: () => Promise.resolve({}),
    listMachines: () => Promise.resolve([{ name: 'here' }]),
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn() },
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  handleError: h.handled,
}));

import { registerClusterCommands } from '../cluster/index.js';
import { registerCloudCommands } from '../machine/provision.js';
import { confirmContactOfNewTarget } from '../repo-backup.js';

const DECLARE = ['--provider', 'hetzner', '--pool', 'n:k8s-server:1'] as const;

async function run(...args: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerCloudCommands(program.command('machine'), program);
  registerClusterCommands(program);
  await program.parseAsync(args, { from: 'user' }).catch(h.handled);
}

describe('the license contact and the command that creates the first machine', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.contact.mockResolvedValue(undefined);
  });

  it.each([
    ['machine provision', ['machine', 'provision', 'web', '--provider', 'p']],
    ['cluster create', ['cluster', 'create', 'c1', ...DECLARE]],
    ['cluster create of a declared cluster', ['cluster', 'create', 'c1']],
  ])('%s: a no creates nothing, a yes asks once and goes on', async (_name, args) => {
    h.contact.mockRejectedValueOnce(new Error('declined'));
    await run(...args);
    expect(h.handled).toHaveBeenCalledWith(expect.objectContaining({ message: 'declined' }));
    for (const step of [h.createMachine, h.createCluster, h.addCluster]) {
      expect(step).not.toHaveBeenCalled();
    }
    h.contact.mockClear();
    await run(...args);
    expect(h.contact).toHaveBeenCalledTimes(1);
    expect(h.createMachine.mock.calls.length + h.createCluster.mock.calls.length).toBe(1);
  });

  it('control: declaring a cluster creates no machine, so nobody is asked', async () => {
    await run('cluster', 'create', 'c1', ...DECLARE, '--declare-only');
    expect(h.addCluster).toHaveBeenCalledTimes(1);
    expect(h.contact).not.toHaveBeenCalled();
  });

  it('--provision asks for a target that does not exist yet, and only then', async () => {
    await confirmContactOfNewTarget('here');
    expect(h.contact).not.toHaveBeenCalled();
    await confirmContactOfNewTarget('new');
    expect(h.contact).toHaveBeenCalledTimes(1);
  });
});
