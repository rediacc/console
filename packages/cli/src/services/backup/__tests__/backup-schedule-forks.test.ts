/**
 * Which repositories an automatic backup covers when forks are around (operator order ASKED:2026-12-25T12:40Z): the
 * original of each family, and a fork only when the strategy asks for it.
 *
 * The rule that outweighs the rest: no original may drop out of a schedule. Every record below that cannot be proven
 * a fork therefore has a test that it stays covered.
 */
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { RdcConfigSchema } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetLocalConfig = vi.hoisted(() => vi.fn());
const mockGetBackupStrategy = vi.hoisted(() => vi.fn());
const mockGetCurrent = vi.hoisted(() => vi.fn());
const mockSetBackupStrategy = vi.hoisted(() => vi.fn());
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalConfig: mockGetLocalConfig,
    getBackupStrategy: mockGetBackupStrategy,
    getCurrent: mockGetCurrent,
    setBackupStrategy: mockSetBackupStrategy,
    getRepository: (ref: string) =>
      Promise.resolve(['mail', 'mail:trial', 'shop'].includes(ref) ? {} : undefined),
  },
}));
const mockInfo = vi.hoisted(() => vi.fn());
vi.mock('../../core/output.js', () => ({
  outputService: { info: mockInfo, warn: vi.fn(), success: vi.fn(), report: vi.fn() },
}));

const mockBuildCommands = vi.hoisted(() => vi.fn());
vi.mock('../backup-schedule.js', () => ({
  buildStrategyCommandsForMachine: mockBuildCommands,
  sanitizeBackupOutput: (text: string) => text,
}));

const { machineUnitSpecs, scheduleForkSplit, specRepoGuids } = await import(
  '../backup-schedule-targets.js'
);
const { announceScheduleScope, repoChangeMovesSchedule } = await import(
  '../backup-schedule-repo-change.js'
);
const { applyBackupStrategyOptions } = await import('../../../commands/backup-strategy.js');
const { stageAdhocUnit } = await import('../../../commands/backup-ops-unit-stage.js');
const { buildStrategyUpdate } = await import('../../../commands/backup-strategy-options.js');

const guid = (n: number): string => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const MAIL = guid(1);
const TRIAL = guid(2);
const OLD = guid(3);
const SHOP = guid(4);
const SHOP_FORK = guid(5);
const GONE = guid(99);

interface Rec {
  repositoryGuid: string;
  grandGuid?: string;
  parentGuid?: string;
}
const original = (g: string): Rec => ({ repositoryGuid: g });
const fork = (g: string, of: string, parent = of): Rec => ({
  repositoryGuid: g,
  grandGuid: of,
  parentGuid: parent,
});
const family = (tags: Record<string, Rec>, grand = 'latest') => ({
  placement: { machine: 'm1' },
  grand,
  tags,
});
const configOf = (repositories: Record<string, unknown>) =>
  ({
    resources: {
      machines: { m1: { ip: '10.0.0.1', user: 'u', datastore: WK_DATASTORE_PATH } },
      repositories,
    },
    state: {},
  }) as never;

const standard = () =>
  configOf({
    mail: family({ latest: original(MAIL), trial: fork(TRIAL, MAIL) }),
    shop: family({ latest: original(SHOP), test: fork(SHOP_FORK, SHOP) }),
  });

const specsOf = (config: never, over: Record<string, unknown> = {}) =>
  machineUnitSpecs(
    [
      {
        name: 's',
        config: {
          schedule: '0 3 * * *',
          destinations: [{ kind: 'hosted-service', name: 'c' }],
          ...over,
        } as never,
      },
    ],
    config,
    'm1'
  );
const covered = (config: never, over: Record<string, unknown> = {}): string[] =>
  specsOf(config, over)
    .flatMap((spec) => specRepoGuids(spec, config, 'm1'))
    .sort();

describe('a strategy without include', () => {
  it('stays datastore-wide and excludes exactly the known forks', () => {
    expect(specsOf(standard()).map((s) => s.scope)).toEqual([{ exclude: [TRIAL, SHOP_FORK] }]);
  });

  it('an explicit exclude adds to the forks', () => {
    expect(specsOf(standard(), { exclude: ['shop'] })[0].scope).toEqual({
      exclude: [TRIAL, SHOP, SHOP_FORK],
    });
  });

  it('a fork whose own parent is gone stays a fork while the original is recorded', () => {
    const config = configOf({
      mail: family({ latest: original(MAIL), t: fork(TRIAL, MAIL, GONE) }),
    });
    expect(specsOf(config)[0].scope.exclude).toEqual([TRIAL]);
  });
});

describe('no original drops out', () => {
  it('an app restored by an older rdc (fork-shaped, `:latest`) is covered, and a fork of it is not', () => {
    const config = configOf({
      mail: family({ latest: fork(MAIL, GONE), trial: fork(TRIAL, GONE, MAIL) }),
    });
    expect(covered(config)).toEqual([MAIL]);
    expect(specsOf(config)[0].scope.exclude).toEqual([TRIAL]);
  });

  it('a fork-shaped `:latest` stays covered after the bare name moved to another tag', () => {
    const config = configOf({
      mail: family({ latest: fork(OLD, MAIL), main: original(MAIL) }, 'main'),
    });
    expect(covered(config)).toEqual([MAIL, OLD]);
    expect(covered(config, { include: ['mail'] })).toEqual([MAIL, OLD]);
  });

  it('a second original of a family is covered', () => {
    const config = configOf({ mail: family({ latest: original(MAIL), v2: original(OLD) }) });
    expect(covered(config)).toEqual([MAIL, OLD]);
  });

  it('a fork left behind by a deleted original carries the bare name and is covered', () => {
    const config = configOf({ mail: family({ trial: fork(TRIAL, GONE) }, 'trial') });
    expect(covered(config)).toEqual([TRIAL]);
  });

  it('a fork whose origin is recorded nowhere cannot be judged, so it is covered', () => {
    const config = configOf({ mail: family({ latest: original(MAIL), t: fork(TRIAL, GONE) }) });
    expect(covered(config)).toEqual([MAIL, TRIAL]);
  });

  it('a family whose bare name points at no tag cannot be judged, so all of it is covered', () => {
    const config = configOf({
      mail: family({ a: fork(TRIAL, SHOP), b: fork(OLD, SHOP) }, 'lost'),
      shop: family({ latest: original(SHOP) }),
    });
    expect(covered(config)).toEqual([TRIAL, OLD, SHOP]);
    expect(covered(config, { include: ['mail'] })).toEqual([TRIAL, OLD]);
  });

  it('a GUID recorded as an original anywhere is never excluded', () => {
    const config = configOf({
      mail: family({ latest: original(MAIL), copy: fork(TRIAL, MAIL) }),
      app: family({ latest: original(TRIAL) }),
    });
    expect(specsOf(config)[0].scope.exclude).toEqual([]);
  });

  it('a repository with no placement does not fail the render', () => {
    const config = configOf({
      loose: { grand: 'latest', tags: { latest: original(OLD) } },
      mail: family({ latest: original(MAIL), trial: fork(TRIAL, MAIL) }),
    });
    expect(specsOf(config)[0].scope.exclude).toEqual([TRIAL]);
  });

  it('two configs on one machine: what the other config made is in no exclusion', () => {
    const mine = configOf({ mail: family({ latest: original(MAIL), trial: fork(TRIAL, MAIL) }) });
    const scope = specsOf(mine)[0].scope;
    expect(scope.include).toBeUndefined();
    for (const other of [SHOP, SHOP_FORK]) expect(scope.exclude).not.toContain(other);
  });
});

describe('a promote (formerly takeover)', () => {
  it('swaps the data under fixed GUIDs, so the original is covered before and after', () => {
    // `settlePromote` moves the fork record to the pre-promote tag; the original keeps its GUID.
    const after = configOf({
      mail: family({ latest: original(MAIL), 'pre-promote-20261225': fork(TRIAL, MAIL) }),
      shop: family({ latest: original(SHOP), test: fork(SHOP_FORK, SHOP) }),
    });
    expect(specsOf(after)[0].scope).toEqual(specsOf(standard())[0].scope);
    expect(covered(after)).toEqual([MAIL, SHOP]);
  });

  it('a fork that becomes the original of its family leaves the exclusion', () => {
    const before = configOf({
      mail: family({ prod: original(MAIL), trial: fork(TRIAL, MAIL) }, 'prod'),
    });
    const after = configOf({ mail: family({ trial: fork(TRIAL, MAIL) }, 'trial') });
    expect(covered(before)).toEqual([MAIL]);
    expect(covered(after)).toEqual([TRIAL]);
    expect(specsOf(after)[0].scope.exclude).toEqual([]);
  });
});

describe('opting forks in', () => {
  it('name:tag covers one fork, name:* the family', () => {
    expect(covered(standard(), { include: ['mail:trial'] })).toEqual([TRIAL]);
    expect(covered(standard(), { include: ['mail:*', 'shop'] })).toEqual([MAIL, TRIAL, SHOP]);
  });

  it('includeForks covers every fork, with and without an include list', () => {
    expect(specsOf(standard(), { includeForks: true })[0].scope).toEqual({ exclude: [] });
    expect(covered(standard(), { includeForks: true, include: ['mail'] })).toEqual([MAIL, TRIAL]);
  });

  it('an exclusion still wins over includeForks', () => {
    expect(covered(standard(), { includeForks: true, exclude: ['mail:*'] })).toEqual([
      SHOP,
      SHOP_FORK,
    ]);
  });

  it('a per-repo target on a fork gives it a unit beside the datastore-wide one', () => {
    const specs = specsOf(standard(), { repoTargets: { 'mail:trial': { rpo: '1h' } } });
    expect(specs.map((s) => [s.unitName, s.scope])).toEqual([
      ['s', { exclude: [TRIAL, SHOP_FORK] }],
      ['s.repo.mail.trial', { include: [TRIAL], exclude: [] }],
    ]);
  });
});

describe('scheduleForkSplit', () => {
  it('names the originals that stay and the forks that are left out', () => {
    const config = standard();
    expect(scheduleForkSplit(specsOf(config), config, 'm1')).toEqual({
      originals: ['mail', 'shop'],
      forksLeftOut: ['mail:trial', 'shop:test'],
    });
    expect(scheduleForkSplit(specsOf(config, { include: ['mail:*'] }), config, 'm1')).toEqual({
      originals: ['mail'],
      forksLeftOut: ['shop:test'],
    });
  });
});

describe('a repository change', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetLocalConfig.mockResolvedValue({ machines: { m1: { backupStrategies: ['s'] } } });
    mockGetBackupStrategy.mockResolvedValue({ schedule: '0 3 * * *', destinations: [] });
    mockGetCurrent.mockResolvedValue(standard());
  });

  it('a new fork moves a datastore-wide schedule, since its GUID joins the exclusion', async () => {
    expect(await repoChangeMovesSchedule('m1', TRIAL)).toBe(true);
  });

  it('a new fork moves nothing when the strategy takes every fork', async () => {
    mockGetBackupStrategy.mockResolvedValue({
      schedule: '0 3 * * *',
      destinations: [],
      includeForks: true,
    });
    expect(await repoChangeMovesSchedule('m1', TRIAL)).toBe(false);
  });

  it('`backup schedule` says which originals stay and which forks are left out', async () => {
    await announceScheduleScope('m1');
    const said = mockInfo.mock.calls.map(([line]) => String(line)).join('\n');
    expect(said).toContain('mail, shop');
    expect(said).toContain('mail:trial, shop:test');
    expect(said).toContain('--include-forks');
  });

  it('says nothing for a machine that binds no strategy', async () => {
    mockGetLocalConfig.mockResolvedValue({ machines: { m1: {} } });
    await announceScheduleScope('m1');
    expect(mockInfo).not.toHaveBeenCalled();
  });
});

describe('backup strategy set', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('--include-forks and --no-include-forks set the switch, and neither leaves it alone', () => {
    expect(buildStrategyUpdate({ includeForks: true }, undefined)).toEqual({ includeForks: true });
    const off = buildStrategyUpdate({ includeForks: false }, undefined);
    expect('includeForks' in off && off.includeForks === undefined).toBe(true);
    expect('includeForks' in buildStrategyUpdate({}, undefined)).toBe(false);
  });

  it('accepts name:* for a known repository, stored so that readers of the bare name still match', async () => {
    mockGetBackupStrategy.mockResolvedValue(undefined);
    await applyBackupStrategyOptions('s', { include: 'mail:*,shop' });
    expect(mockSetBackupStrategy).toHaveBeenCalledWith(
      's',
      expect.objectContaining({ include: ['mail', 'mail:*', 'shop'] })
    );
    await expect(applyBackupStrategyOptions('s', { include: 'ghost:*' })).rejects.toThrow(
      /"ghost:\*"/
    );
  });

  it('--include-forks is stored or refused, never saved and then dropped by the config schema', async () => {
    mockGetBackupStrategy.mockResolvedValue({ schedule: '0 3 * * *', destinations: [] });
    const kept = RdcConfigSchema.shape.resources.parse({
      backupStrategies: { s: { schedule: '0 3 * * *', destinations: [], includeForks: true } },
    })?.backupStrategies?.s;
    const run = applyBackupStrategyOptions('s', { includeForks: true });
    if (kept && 'includeForks' in kept) {
      await run;
      expect(mockSetBackupStrategy).toHaveBeenCalledWith('s', { includeForks: true });
    } else {
      await expect(run).rejects.toThrow(/--include-forks/);
      expect(mockSetBackupStrategy).not.toHaveBeenCalled();
    }
  });
});

describe('backup run --repo on a fork the schedule leaves out', () => {
  // `1` answers the CPU count read; the other commands ignore their output.
  const sftp = {
    execStreaming: vi.fn((command: string, io: { onStdout: (data: Buffer) => void }) => {
      if (command.includes('nproc')) io.onStdout(Buffer.from('1\n'));
      return Promise.resolve(0);
    }),
  } as never;
  const strategy = { schedule: '0 3 * * *', destinations: [] };
  const stage = (only?: string) =>
    stageAdhocUnit(sftp, 'm1', 's', strategy, '/r/renet', false, only);

  beforeEach(() => {
    vi.clearAllMocks();
    mockBuildCommands.mockImplementation((_m, _n, config: { includeForks?: boolean }) =>
      Promise.resolve(config.includeForks ? ['/r/renet backup snapshot'] : [])
    );
  });

  it('is staged on demand', async () => {
    expect(await stage(TRIAL)).toBe('rediacc-backup-s-adhoc');
  });

  it('a run without --repo never widens to the forks', async () => {
    expect(await stage()).toBeUndefined();
    expect(mockBuildCommands).toHaveBeenCalledOnce();
  });
});
