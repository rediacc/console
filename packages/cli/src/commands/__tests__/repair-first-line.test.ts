/** A repair says what it does before it asks the machine, and in a rehearsal it says that nothing is changed. */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ info: vi.fn(), ask: vi.fn(), handleError: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    ...{ info: mocks.info, print: vi.fn() },
    ...{ success: vi.fn(), warn: vi.fn(), error: vi.fn() },
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mocks.ask }),
}));
vi.mock('../../services/machine/machine-status.js', () => ({ fetchMachineStatus: mocks.ask }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getLocalConfig: () => Promise.resolve({ machines: { m1: {} } }) },
}));
vi.mock('../../services/config/network-id-discovery.js', () => ({
  ensureRepositoryNetworkId: vi.fn(),
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn() }));
vi.mock('../../utils/repo-executor.js', () => ({ recordedDatastoreMount: vi.fn() }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => Promise.resolve({ name: 'shop', repoKey: 'shop', machineName: 'm1' }),
}));
vi.mock('../../utils/errors.js', async (original) => ({
  ...(await original<object>()),
  handleError: mocks.handleError,
}));

const { registerRepairCommand } = await import('../machine/repair.js');
const { registerRepoRepairCommand } = await import('../repo-repair.js');

beforeEach(() => {
  vi.clearAllMocks();
  mocks.ask.mockRejectedValue(new Error('the machine was asked'));
});

describe.each([
  ['machine repair', registerRepairCommand, 'm1'],
  ['repo repair', registerRepoRepairCommand, 'shop'],
])('rdc %s', (_, register, name) => {
  const run = async (...more: string[]) => {
    const program = new Command();
    register(program);
    await program.parseAsync(['repair', name, ...more], { from: 'user' });
    expect(mocks.ask).toHaveBeenCalledTimes(1);
    expect(mocks.info.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.ask.mock.invocationCallOrder[0]
    );
    return String(mocks.info.mock.calls[0][0]);
  };

  it('says what it does before it asks the machine', async () => {
    expect(await run()).toMatch(new RegExp(`^Checking ${name}, then repairing`));
  });

  it('says of a rehearsal that nothing is changed', async () => {
    expect(await run('--dry-run')).toBe(`Checking ${name}. Nothing is changed.`);
  });
});
