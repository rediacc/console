/** A retention of a strategy is judged like a purge of every history it is written to, and a served request sets none. */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  judge: vi.fn(),
  agent: false,
  served: false,
}));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => m.agent,
}));
vi.mock('../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../services/core/request-context.js')>()),
  currentRequestContext: () => (m.served ? {} : undefined),
}));
vi.mock('../../utils/command-policy.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/command-policy.js')>()),
  enforceResolvedTarget: m.judge,
}));
vi.mock('../../services/config/config-resources.js', () => {
  const app = (repositoryGuid: string) => ({ tags: { latest: { repositoryGuid } } });
  return {
    configService: {
      listRepositories: () =>
        Promise.resolve([{ name: 'shop:latest', config: { repositoryGuid: 'one' } }]),
      getCurrent: () =>
        Promise.resolve({ resources: { repositories: { shop: app('one'), mail: app('two') } } }),
    },
  };
});

const { assertAgentMayFillRetention, assertAgentMaySetRetention } = await import(
  '../backup-strategy-guard.js'
);
const judged = () => m.judge.mock.calls.map(([, target]) => (target as { ref: string }).ref);

beforeEach(() => {
  Object.assign(m, { agent: false, served: false });
  m.judge.mockReset().mockResolvedValue(undefined);
});

describe('the retention of a strategy', () => {
  it('a person is asked nothing', async () => {
    await assertAgentMaySetRetention('s', {});
    await assertAgentMayFillRetention(['one', 'two']);
    expect(m.judge).not.toHaveBeenCalled();
  });

  it('an agent is judged for every history that gets the rule, and the first refusal ends it', async () => {
    m.agent = true;
    await assertAgentMayFillRetention(['one', 'two']);
    await assertAgentMaySetRetention('s', { exclude: ['shop'] });
    expect(judged()).toEqual(['shop:latest', 'two', 'two']);
    m.judge.mockReset().mockRejectedValue(new Error('refused'));
    await expect(assertAgentMayFillRetention(['one', 'two'])).rejects.toThrow('refused');
    expect(judged()).toEqual(['shop:latest']);
  });

  it('a served request sets none, also for a strategy that covers nothing yet', async () => {
    m.served = true;
    await expect(assertAgentMaySetRetention('s', { include: ['none'] })).rejects.toThrow(
      'The rule was not set'
    );
    await expect(assertAgentMayFillRetention(['one'])).rejects.toThrow('at a terminal');
  });

  it('a schedule that has no rule to fill is not refused', async () => {
    Object.assign(m, { served: true, agent: true });
    await assertAgentMayFillRetention([]);
    expect(m.judge).not.toHaveBeenCalled();
  });
});
