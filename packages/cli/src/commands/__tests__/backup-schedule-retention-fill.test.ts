/**
 * `backup schedule` writes the rule of a strategy to histories that have none. What the strategy covers can have changed since
 * the rule was judged, so an agent is judged again here: the rule is left out, and the schedule goes out all the same.
 */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ judge: vi.fn(), fetch: vi.fn(), warn: vi.fn(), deployed: vi.fn() }));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key),
}));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => true,
}));
vi.mock('../../utils/command-policy.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/command-policy.js')>()),
  enforceResolvedTarget: m.judge,
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: m.fetch }));
vi.mock('../../services/account/subscription-auth.js', async (actual) => ({
  ...(await actual<typeof import('../../services/account/subscription-auth.js')>()),
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../../services/backup/dr-nudge.js', () => ({
  warnIfConfigStorageUnenrolled: () => Promise.resolve(),
}));
vi.mock('../../services/backup/backup-schedule.js', async (actual) => ({
  ...(await actual<typeof import('../../services/backup/backup-schedule.js')>()),
  pushBackupSchedule: () => {
    m.deployed();
    return Promise.resolve('unchanged');
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: m.warn, print: vi.fn() },
}));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../services/config/config-resources.js', () => {
  // The rule was judged while the strategy covered nothing, and it covers the app now.
  const nightly = { schedule: '0 3 * * *', retention: { keepLast: 1 }, include: ['shop'] };
  const machines = { m1: { ip: '10.0.0.1', backupStrategies: ['nightly'] } };
  const tags = { latest: { repositoryGuid: 'one' } };
  const shop = { grand: 'latest', placement: { machine: 'm1' }, tags };
  return {
    configService: {
      getLocalConfig: () => Promise.resolve({ machines }),
      listBackupStrategies: () => Promise.resolve({ nightly }),
      listRepositories: () =>
        Promise.resolve([{ name: 'shop:latest', config: { repositoryGuid: 'one' } }]),
      getCurrent: () => Promise.resolve({ resources: { machines, repositories: { shop } } }),
    },
  };
});

const { registerBackupOpsCommands } = await import('../backup-ops.js');
const schedule = async () => {
  const backup = new Command('backup').exitOverride();
  registerBackupOpsCommands(backup);
  await backup.parseAsync(['schedule', '-m', 'm1'], { from: 'user' });
};
const written = () => m.fetch.mock.calls.filter(([, init]) => init?.method === 'PUT');

beforeEach(() => {
  for (const mock of Object.values(m)) mock.mockReset();
  m.fetch.mockResolvedValue({ policies: [] });
});

describe('the rule that a schedule fills in', () => {
  it('is not written where an agent may not purge, and the schedule still goes out', async () => {
    m.judge.mockRejectedValue(new Error('not for an agent'));
    await schedule();
    expect(m.judge.mock.calls.map(([, target]) => target)).toEqual([
      { ref: 'shop:latest', onAccount: true },
    ]);
    expect(written()).toEqual([]);
    expect(m.warn.mock.calls.join()).toContain('not for an agent');
    expect(m.deployed).toHaveBeenCalled();
  });

  it('is written where the agent may', async () => {
    await schedule();
    expect(written()).toHaveLength(1);
  });
});
