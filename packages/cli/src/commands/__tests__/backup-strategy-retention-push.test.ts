import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const stored = vi.hoisted(
  () => ({}) as { include?: string[]; exclude?: string[]; retention?: object }
);
type Check = (before: object, after: object) => void;
const written = vi.hoisted(() =>
  vi.fn((_name: string, _update: object, _check?: Check) => Promise.resolve())
);
const who = vi.hoisted(() => ({ agent: true }));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => who.agent,
}));
const guard = vi.hoisted(() => ({ ask: vi.fn() }));
vi.mock('../../services/policy/lineage-owner.js', () => ({ assertAgentMayTakeBackups: guard.ask }));
// The sentences about a strategy with a rule are checked as a person reads them, the others by their key.
vi.mock('../../i18n/index.js', async (original) => {
  const { t } = await original<typeof import('../../i18n/index.js')>();
  return {
    t: (key: string, params?: Record<string, unknown>) =>
      key.startsWith('commands.backup.strategy.guard.') ? t(key, params) : key,
  };
});
const retention = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('../../services/backup/backup-retention.js', async (orig) => ({
  ...(await orig<object>()),
  hasAccountToken: () => true,
  pushStrategyRetention: retention.push,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getBackupStrategy: () => Promise.resolve({ schedule: '0 3 * * *', ...stored }),
    getBackupStrategies: () => Promise.resolve({}),
    setBackupStrategy: written,
    getRepository: () => Promise.resolve({}),
    listBackupStrategies: () => Promise.resolve({}),
    listMachines: () => Promise.resolve([]),
    getLocalConfig: () => Promise.resolve({ repositories: {}, machines: {} }),
    getCurrent: () => {
      const tags = {
        latest: { repositoryGuid: 'one' },
        copy: { repositoryGuid: 'f', grandGuid: 'one' },
      };
      const shop = { grand: 'latest', placement: { machine: 'm1' }, tags };
      const mail = { ...shop, tags: { latest: { repositoryGuid: 'two' } } };
      const backupStrategies = { s: { schedule: '0 3 * * *', destinations: [], ...stored } };
      const repositories = { shop, mail };
      return Promise.resolve({
        resources: { machines: { m1: {} }, repositories, backupStrategies },
      });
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

async function set(...args: string[]): Promise<void> {
  const backup = new Command('backup').exitOverride();
  registerBackupStrategyCommands(backup);
  await backup.parseAsync(['strategy', 'set', 's', ...args], { from: 'user' });
}

const setRetention = () => set('--retention', 'last=7');

beforeEach(() => {
  who.agent = true;
  Object.assign(stored, { include: undefined, exclude: undefined, retention: { keepLast: 7 } });
  written.mockClear();
  retention.push.mockReset();
  guard.ask.mockReset();
  out.warn.mockReset();
  out.success.mockReset();
  out.info.mockReset();
});

describe('strategy set --retention', () => {
  it('asks for every history it will cover whether an agent may, before anything is written', async () => {
    const asked = async (...args: string[]) => {
      guard.ask.mockReset().mockRejectedValueOnce(new Error('refused'));
      await expect(set('--retention', 'last=1', ...args)).rejects.toThrow('refused');
      return guard.ask.mock.calls[0][0];
    };
    expect(await asked()).toBe('one');
    // What it covers can change with the same command.
    expect(await asked('--include', 'mail')).toBe('two');
    expect(written).not.toHaveBeenCalled();
    expect(retention.push).not.toHaveBeenCalled();
  });

  it.each([
    ['a rule', ['--retention', 'last=1', '--include', 'shop,mail']],
    ['more repositories', ['--include', 'shop,mail']],
  ])(
    'what is saved with %s is judged again: another device can have added one',
    async (_n, args) => {
      stored.include = ['shop'];
      await set(...args);
      const check = written.mock.calls[0][2];
      const of = (guid: string) => ({
        grand: 'latest',
        tags: { latest: { repositoryGuid: guid } },
      });
      const config = (include: string[], mail: string) => ({
        resources: {
          repositories: { shop: of('one'), mail: of(mail) },
          backupStrategies: { s: { include, retention: { keepLast: 1 } } },
        },
      });
      expect(() => check?.(config(['shop'], 'two'), config(['shop', 'mail'], 'two'))).not.toThrow();
      expect(() => check?.(config(['shop'], 'new'), config(['shop', 'mail'], 'new'))).toThrow(
        'Repeat the command'
      );
    }
  );

  it('judges the filters that are written: another device can have taken an exclusion away', async () => {
    Object.assign(stored, { exclude: ['mail'] });
    await setRetention();
    const check = written.mock.calls[0][2];
    const of = (guid: string) => ({ grand: 'latest', tags: { latest: { repositoryGuid: guid } } });
    const config = (exclude: string[]) => ({
      resources: {
        repositories: { shop: of('one'), mail: of('two') },
        backupStrategies: { s: { exclude, retention: { keepLast: 7 } } },
      },
    });
    Object.assign(stored, { exclude: undefined });
    expect(guard.ask.mock.calls).toEqual([['one']]);
    expect(() => check?.(config(['mail']), config(['mail']))).not.toThrow();
    expect(() => check?.(config([]), config([]))).toThrow('Repeat the command');
  });

  it('asks for what a strategy with a rule covers from now on, and for nothing else', async () => {
    // A person's next schedule writes the rule that is stored to every history without one.
    stored.include = ['shop'];
    // An exclude replaces the include, so it covers all the others.
    for (const more of [
      ['--include', 'shop,mail'],
      ['--exclude', 'shop'],
      ['--include', 'none'],
    ]) {
      guard.ask.mockReset().mockRejectedValueOnce(new Error('refused'));
      await expect(set(...more), more.join(' ')).rejects.toThrow('refused');
      expect(guard.ask.mock.calls).toEqual([['two']]);
    }
    expect(written).not.toHaveBeenCalled();
    guard.ask.mockReset();
    // The same, less, and one without a rule.
    await set('--include', 'shop');
    stored.include = undefined;
    await set('--exclude', 'shop');
    stored.retention = undefined;
    await set('--include', 'shop,mail');
    expect(guard.ask).not.toHaveBeenCalled();
    expect(written).toHaveBeenCalledTimes(3);
  });

  it('asks for all of them, and nothing when the retention stays or a person runs it', async () => {
    await set('--retention', 'last=1');
    expect(guard.ask.mock.calls).toEqual([['one'], ['two']]);
    guard.ask.mockReset();
    await set('--cron', '0 4 * * *');
    who.agent = false;
    await set('--retention', 'last=1');
    expect(guard.ask).not.toHaveBeenCalled();
    expect(written).toHaveBeenCalledTimes(3);
  });
});

describe('strategy set --retention push failures', () => {
  it('fails the command on a 4xx with the server message', async () => {
    retention.push.mockRejectedValue(
      Object.assign(new Error('The COMMUNITY plan allows at most keepLast 3'), { status: 400 })
    );
    await expect(setRetention()).rejects.toThrow(/COMMUNITY plan/);
    // The config has the strategy by now, and nobody is told that all of it worked.
    expect(out.success).not.toHaveBeenCalled();
    expect(out.warn.mock.calls.join()).toContain('"s" is saved in this config');
  });

  it('says that it is saved after the rule is in force', async () => {
    retention.push.mockResolvedValue({ pushed: 2, kept: 0 });
    await setRetention();
    const order = [retention.push, out.info, out.success].map((f) => f.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('says so when it reaches no repository, as with a strategy that names only a fork', async () => {
    retention.push.mockResolvedValue({ pushed: 0, kept: 0 });
    await setRetention();
    expect(out.warn.mock.calls.join()).toContain('was sent for no repository');
    expect(out.info).not.toHaveBeenCalledWith('commands.backup.strategy.set.retentionPushed');
  });

  it('asks an agent nothing for a fork, which brings no rule to its app', async () => {
    retention.push.mockResolvedValue({ pushed: 0, kept: 0 });
    await set('--retention', 'last=1', '--include', 'shop:copy');
    expect(guard.ask).not.toHaveBeenCalled();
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
