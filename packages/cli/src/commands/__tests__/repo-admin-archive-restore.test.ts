/** `repo admin archive restore` brings a repository back whose backups are there: a strategy with a rule can cover it then. */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  agent: true,
  judge: vi.fn(),
  restore: vi.fn(),
  exclude: [] as string[],
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../services/policy/lineage-owner.js', () => ({ assertAgentMayTakeBackups: m.judge }));
vi.mock('../../services/core/output.js', () => ({ outputService: { success: vi.fn() } }));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
const strategy = { schedule: '0 3 * * *', destinations: [], retention: { keepLast: 1 } };
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: async () => ({
      resources: {
        repositories: { shop: { grand: 'latest', tags: { latest: { repositoryGuid: 'one' } } } },
        backupStrategies: { nightly: { ...strategy, exclude: m.exclude } },
      },
    }),
    listArchivedRepositories: async () => [
      { name: 'mail', tag: 'latest', repositoryGuid: 'two' },
      { name: 'shop', tag: 'copy', repositoryGuid: 'three', grandGuid: 'one' },
    ],
    restoreArchivedRepository: m.restore,
  },
}));

const { createRepoAdminCommand } = await import('../repo-admin.js');

const restore = async (...args: string[]) => {
  const program = new Command();
  createRepoAdminCommand(program, program);
  await program.parseAsync(['admin', 'archive', 'restore', ...args], { from: 'user' });
};

beforeEach(() => {
  vi.clearAllMocks();
  m.judge.mockReset().mockResolvedValue(undefined);
  Object.assign(m, { agent: true, exclude: ['mail'] });
});

describe('repo admin archive restore, for an agent', () => {
  it('asks when no exclusion catches its new name, and restores nothing on a refusal', async () => {
    m.judge.mockRejectedValueOnce(new Error('refused'));
    await expect(restore('two', '--new-name', 'letters')).rejects.toThrow('refused');
    expect(m.judge.mock.calls).toEqual([['two']]);
    expect(m.restore).not.toHaveBeenCalled();
    m.exclude = [];
    await restore('two');
    expect(m.judge).toHaveBeenLastCalledWith('two');
    expect(m.restore).toHaveBeenCalledTimes(1);
  });

  it('asks nothing where no rule reaches it anew, or a person does it', async () => {
    await restore('two');
    await restore('two', '--new-name', 'mail:old');
    // A fork shares the backups of its original, which the strategy covers already.
    await restore('three');
    m.agent = false;
    await restore('two', '--new-name', 'letters');
    expect(m.judge).not.toHaveBeenCalled();
    expect(m.restore).toHaveBeenCalledTimes(4);
  });
});
