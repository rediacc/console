/**
 * `backup strategy set --rpo / --repo-rpo / --repo-cell-size / --no-estimate / --dry-run` (D-rpo):
 * the estimate gate, what a dry run writes, the re-seed warning, and the default keep-within window
 * that must never replace a retention the operator declared.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

// The sentences about a strategy with a rule are checked as a person reads them, the others by their key.
vi.mock('../../i18n/index.js', async (original) => {
  const { t } = await original<typeof import('../../i18n/index.js')>();
  return {
    t: (key: string, params?: Record<string, unknown>) => {
      if (key.startsWith('commands.backup.strategy.guard.')) return t(key, params);
      return params ? `${key} ${JSON.stringify(params)}` : key;
    },
  };
});
const store = vi.hoisted(() => ({
  strategy: undefined as Record<string, unknown> | undefined,
  set: vi.fn(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getBackupStrategy: () => Promise.resolve(store.strategy),
    setBackupStrategy: (name: string, update: Record<string, unknown>) => {
      store.set(name, update);
      store.strategy = { ...store.strategy, ...update };
      return Promise.resolve();
    },
    getRepository: () => Promise.resolve({}),
    getCurrent: () =>
      Promise.resolve({
        resources: { repositories: { shop: { tags: { latest: { repositoryGuid: 'one' } } } } },
      }),
  },
}));
const agent = vi.hoisted(() => ({ is: false, judge: vi.fn() }));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => agent.is,
}));
vi.mock('../../services/policy/lineage-owner.js', () => ({
  assertAgentMayTakeBackups: agent.judge,
}));
const request = vi.hoisted(() => ({ served: false }));
vi.mock('../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../services/core/request-context.js')>()),
  currentRequestContext: () => (request.served ? {} : undefined),
}));
const out = vi.hoisted(() => ({ info: vi.fn(), report: vi.fn(), success: vi.fn(), warn: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({ outputService: out }));

const { applyBackupStrategyOptions } = await import('../backup-strategy.js');

const measured = { lines: ['monthly cost $1.87', 'waiting 78 GiB of 20 GiB cap'] };
function deps(over: { estimate?: unknown; plan?: string | undefined } = {}) {
  return {
    estimate: vi.fn().mockResolvedValue('estimate' in over ? over.estimate : measured),
    planCode: vi.fn().mockResolvedValue('plan' in over ? over.plan : 'PROFESSIONAL'),
  };
}

beforeEach(() => {
  store.strategy = { schedule: '0 3 * * *', destinations: [] };
  request.served = false;
  agent.is = false;
  agent.judge.mockReset().mockResolvedValue(undefined);
  store.set.mockReset();
  for (const fn of Object.values(out)) fn.mockReset();
});

const lastUpdate = (): Record<string, unknown> => store.set.mock.calls.at(-1)?.[1] ?? {};

describe('the estimate gate', () => {
  it('refuses a target with no churn measurement and writes nothing', async () => {
    await expect(
      applyBackupStrategyOptions('s', { rpo: '15m' }, deps({ estimate: undefined }))
    ).rejects.toThrow(/noMeasurement/);
    expect(store.set).not.toHaveBeenCalled();
  });

  it('--no-estimate skips the estimate and saves the target', async () => {
    const d = deps({ estimate: undefined });
    await applyBackupStrategyOptions('s', { rpo: '15m', estimate: false }, d);
    expect(d.estimate).not.toHaveBeenCalled();
    expect(lastUpdate()).toMatchObject({ rpo: '15m' });
  });

  it('prints the cost and cap lines before it saves', async () => {
    await applyBackupStrategyOptions('s', { rpo: '15m' }, deps());
    const printed = out.report.mock.calls.map((c) => c[0]);
    expect(printed).toEqual(expect.arrayContaining(measured.lines));
    expect(lastUpdate()).toMatchObject({ rpo: '15m' });
  });

  it('asks the estimate for the strategy target and for each per-repo target', async () => {
    const d = deps();
    await applyBackupStrategyOptions('s', { rpo: '30m', repoRpo: ['mail=5m'] }, d);
    expect(d.estimate).toHaveBeenCalledWith([
      { ref: undefined, rpoSeconds: 1800 },
      { ref: 'mail', rpoSeconds: 300 },
    ]);
  });

  it('a change with no target needs no estimate (control)', async () => {
    const d = deps({ estimate: undefined });
    await applyBackupStrategyOptions('s', { mode: 'cold' }, d);
    expect(d.estimate).not.toHaveBeenCalled();
    expect(store.set).toHaveBeenCalled();
  });
});

describe('--dry-run', () => {
  it('estimates and reports, and writes nothing', async () => {
    const d = deps();
    await applyBackupStrategyOptions('s', { rpo: '15m', repoRpo: ['mail=1h'], dryRun: true }, d);
    expect(d.estimate).toHaveBeenCalled();
    expect(store.set).not.toHaveBeenCalled();
    expect(out.info.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(/dryRun/);
  });

  it('still refuses a target it could not estimate', async () => {
    await expect(
      applyBackupStrategyOptions('s', { rpo: '15m', dryRun: true }, deps({ estimate: undefined }))
    ).rejects.toThrow(/noMeasurement/);
  });
});

describe('a cell size change', () => {
  it('warns that it re-seeds and names the repo and size', async () => {
    await applyBackupStrategyOptions(
      's',
      { repoRpo: ['mail=15m'], repoCellSize: ['mail=1M'], estimate: false },
      deps()
    );
    const warned = out.warn.mock.calls.map((c) => String(c[0])).join('\n');
    expect(warned).toMatch(/reseedWarning.*"ref":"mail".*"size":"1M"/);
    expect(lastUpdate().repoTargets).toEqual({ mail: { rpo: '15m', cellSize: '1M' } });
  });

  it('is refused for a repo with no target, which has no unit to carry it', async () => {
    await expect(
      applyBackupStrategyOptions('s', { repoCellSize: ['mail=1M'], estimate: false }, deps())
    ).rejects.toThrow(/repoCellSizeNeedsTarget/);
  });

  it('does not warn when the size is unchanged (control)', async () => {
    store.strategy = {
      schedule: '0 3 * * *',
      destinations: [],
      repoTargets: { mail: { rpo: '15m', cellSize: '1M' } },
    };
    await applyBackupStrategyOptions('s', { repoCellSize: ['mail=1M'], estimate: false }, deps());
    expect(out.warn).not.toHaveBeenCalled();
  });
});

describe('the default keep-within window', () => {
  it('fills the plan default when no retention is declared, and says so', async () => {
    await applyBackupStrategyOptions(
      's',
      { rpo: '15m', estimate: false },
      deps({ plan: 'BUSINESS' })
    );
    expect(lastUpdate().retention).toEqual({ keepWithinSeconds: 172_800 });
    expect(out.info.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(
      /retentionDefaulted.*"plan":"commands\.plan\.names\.business"/
    );
  });

  it('a served request saves the target without a window, and says so', async () => {
    request.served = true;
    const fill = await applyBackupStrategyOptions('s', { rpo: '15m', estimate: false }, deps());
    expect(fill).toBeUndefined();
    expect(lastUpdate()).toMatchObject({ rpo: '15m' });
    expect('retention' in lastUpdate()).toBe(false);
    expect(out.warn.mock.calls.join()).toContain('rdc backup strategy set s --retention');
    // One that names a retention is refused as before, and nothing is saved.
    store.set.mockReset();
    await expect(
      applyBackupStrategyOptions('s', { rpo: '5m', retention: 'last=1', estimate: false }, deps())
    ).rejects.toThrow('The rule was not set');
    expect(store.set).not.toHaveBeenCalled();
  });

  it.each([
    ['may not', true],
    ['may', false],
  ])(
    'an agent that %s set the window: the target is saved either way',
    async (_name, isRefused) => {
      agent.is = true;
      agent.judge.mockImplementation(() =>
        isRefused ? Promise.reject(new Error('refused')) : Promise.resolve()
      );
      await applyBackupStrategyOptions('s', { rpo: '15m', estimate: false }, deps());
      expect(lastUpdate()).toMatchObject({ rpo: '15m' });
      expect('retention' in lastUpdate()).toBe(!isRefused);
      const warned = out.warn.mock.calls.join();
      expect(warned.includes('the default of the account applies')).toBe(isRefused);
      // One that it names itself is refused whole.
      if (!isRefused) return;
      store.set.mockReset();
      const named = { rpo: '5m', retention: 'last=1', estimate: false };
      await expect(applyBackupStrategyOptions('s', named, deps())).rejects.toThrow('refused');
      expect(store.set).not.toHaveBeenCalled();
    }
  );

  it('leaves a declared retention alone', async () => {
    store.strategy = { schedule: '0 3 * * *', destinations: [], retention: { keepLast: 3 } };
    await applyBackupStrategyOptions('s', { rpo: '15m', estimate: false }, deps());
    expect('retention' in lastUpdate()).toBe(false);
    expect(store.strategy.retention).toEqual({ keepLast: 3 });
  });

  it('leaves a retention given in the same call alone', async () => {
    await applyBackupStrategyOptions(
      's',
      { rpo: '15m', retention: 'last=5', estimate: false },
      deps()
    );
    expect(lastUpdate().retention).toEqual({ keepLast: 5 });
  });

  it('fills nothing on a plan with no storage, or when the plan is unknown, and warns', async () => {
    await applyBackupStrategyOptions('s', { rpo: '15m', estimate: false }, deps({ plan: 'FREE' }));
    expect('retention' in lastUpdate()).toBe(false);
    expect(out.warn).toHaveBeenCalled();
    out.warn.mockReset();
    await applyBackupStrategyOptions(
      's',
      { rpo: '30m', estimate: false },
      deps({ plan: undefined })
    );
    expect('retention' in lastUpdate()).toBe(false);
    expect(out.warn.mock.calls.map((c) => String(c[0])).join('\n')).toMatch(
      /retentionDefaultNoPlan/
    );
  });
});

describe('option validation', () => {
  it.each([
    [{ rpo: '3m' }, /rpoInvalid.*below 5 minutes/],
    [{ rpo: '7m' }, /rpoInvalid/],
    [{ rpo: '15' }, /rpoInvalid/],
    [{ repoRpo: ['mail'] }, /repoOptionInvalid/],
    [{ repoRpo: ['=15m'] }, /repoOptionInvalid/],
    [{ repoRpo: ['mail=2m'] }, /rpoInvalid/],
    [{ repoRpo: ['mail=15m'], repoCellSize: ['mail=big'] }, /cellSizeInvalid/],
    [{ cron: '*/2 * * * *' }, /at least 5 minutes/],
  ])('refuses %j before writing anything', async (options, message) => {
    await expect(
      applyBackupStrategyOptions('s', { ...options, estimate: false }, deps())
    ).rejects.toThrow(message);
    expect(store.set).not.toHaveBeenCalled();
  });

  it('none clears the strategy target and removes a per-repo one', async () => {
    store.strategy = {
      schedule: '0 3 * * *',
      destinations: [],
      rpo: '15m',
      repoTargets: { mail: { rpo: '5m' }, gitlab: { rpo: '1h' } },
    };
    await applyBackupStrategyOptions('s', { rpo: 'none', repoRpo: ['mail=none'] }, deps());
    const update = lastUpdate();
    expect('rpo' in update && update.rpo === undefined).toBe(true);
    expect(update.repoTargets).toEqual({ gitlab: { rpo: '1h' } });
  });

  it('removing the last per-repo target drops the map', async () => {
    store.strategy = {
      schedule: '0 3 * * *',
      destinations: [],
      repoTargets: { mail: { rpo: '5m' } },
    };
    await applyBackupStrategyOptions('s', { repoRpo: ['mail=none'] }, deps());
    expect(lastUpdate().repoTargets).toBeUndefined();
  });

  it('a per-repo target keeps its other fields when only its rpo changes', async () => {
    store.strategy = {
      schedule: '0 3 * * *',
      destinations: [],
      repoTargets: { mail: { rpo: '5m', hookFailure: 'abort' } },
    };
    await applyBackupStrategyOptions('s', { repoRpo: ['mail=30m'], estimate: false }, deps());
    expect(lastUpdate().repoTargets).toEqual({ mail: { rpo: '30m', hookFailure: 'abort' } });
  });
});
