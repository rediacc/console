import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const guard = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock('../../services/policy/lineage-owner.js', () => ({ assertAgentMayTakeBackups: guard.ask }));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string) => key,
}));
const retention = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('../../services/backup/backup-retention.js', async (orig) => ({
  ...(await orig<object>()),
  hasAccountToken: () => true,
  pushStrategyRetention: retention.push,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getBackupStrategy: () => Promise.resolve({ schedule: '0 3 * * *', retention: { keepLast: 7 } }),
    getBackupStrategies: () => Promise.resolve({}),
    setBackupStrategy: () => Promise.resolve(),
    listBackupStrategies: () => Promise.resolve({}),
    listMachines: () => Promise.resolve([]),
    getLocalConfig: () => Promise.resolve({ repositories: {}, machines: {} }),
    getCurrent: () => {
      const tags = {
        latest: { repositoryGuid: 'one' },
        copy: { repositoryGuid: 'f', grandGuid: 'one' },
      };
      const shop = { grand: 'latest', placement: { machine: 'm1' }, tags };
      return Promise.resolve({ resources: { machines: { m1: {} }, repositories: { shop } } });
    },
  },
}));
const out = vi.hoisted(() => ({ info: vi.fn(), success: vi.fn(), warn: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({ outputService: out }));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<object>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerBackupStrategyCommands } = await import('../backup-strategy.js');

async function setRetention(): Promise<void> {
  const backup = new Command('backup').exitOverride();
  registerBackupStrategyCommands(backup);
  await backup.parseAsync(['strategy', 'set', 's', '--retention', 'last=7'], { from: 'user' });
}

beforeEach(() => {
  retention.push.mockReset();
  guard.ask.mockReset();
  out.warn.mockReset();
});

describe('strategy set --retention', () => {
  it('asks for every history it covers whether an agent may, before it replaces a rule', async () => {
    guard.ask.mockRejectedValue(new Error('refused'));
    await expect(setRetention()).rejects.toThrow('refused');
    expect(guard.ask).toHaveBeenCalledWith('one');
    expect(retention.push).not.toHaveBeenCalled();
  });
});

describe('strategy set --retention push failures', () => {
  it('fails the command on a 4xx with the server message', async () => {
    retention.push.mockRejectedValue(
      Object.assign(new Error('The COMMUNITY plan allows at most keepLast 3'), { status: 400 })
    );
    await expect(setRetention()).rejects.toThrow(/COMMUNITY plan/);
    expect(out.warn).not.toHaveBeenCalled();
  });

  it('only warns on a 429 or 408, which a later run gets past', async () => {
    retention.push.mockRejectedValue(
      Object.assign(new Error('Too Many Requests'), { status: 429 })
    );
    await setRetention();
    retention.push.mockRejectedValue(Object.assign(new Error('Request Timeout'), { status: 408 }));
    await setRetention();
    expect(out.warn).toHaveBeenCalledTimes(2);
    expect(out.warn).toHaveBeenCalledWith('commands.backup.strategy.set.retentionPushFailed');
  });

  it('only warns when the server is unreachable or answers 5xx', async () => {
    retention.push.mockRejectedValue(Object.assign(new Error('boom'), { status: 503 }));
    await setRetention();
    expect(out.warn).toHaveBeenCalledTimes(1);
    retention.push.mockRejectedValue(new Error('fetch failed'));
    await setRetention();
    expect(out.warn).toHaveBeenCalledTimes(2);
  });
});
