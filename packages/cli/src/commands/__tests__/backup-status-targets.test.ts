/**
 * `rdc backup status` prints one row per destination store (multi-target S1).
 *
 * Each row is one unit-target: the store, its last run and outcome, its newest snapshot, its last verify and its
 * clean-up state are the destination's own (a run, snapshot or verify the store lacks reads `-`). Only a store the
 * status route did not list keeps the unit's own run columns. A row without a store is `home`, and a store without
 * a clean-up state is `enabled`, never `-`.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockPrint = vi.hoisted(() => vi.fn());
const mockWarn = vi.hoisted(() => vi.fn());
const mockInfo = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    found: (code: number) => {
      process.exitCode = code;
    },
    notChecked: (code: number) => {
      process.exitCode = code;
    },
    info: mockInfo,
    success: vi.fn(),
    warn: mockWarn,
    error: vi.fn(),
    print: mockPrint,
  },
}));
vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return { ...actual, getOutputFormat: () => 'json' };
});

const { renderBackupScheduleStatus } = await import('../../services/backup/backup-schedule.js');
const { copyLag, expandStatusRows, splitOptional, summarizeStatus, summarizeUnits } = await import(
  '../../services/backup/backup-store-pick.js'
);

const UNIT = { unitName: 'nightly', strategyName: 'nightly', schedule: '0 3 * * *' };
/** `systemctl show` for a loaded, active timer whose service last ran fine. */
const SHOW = [
  'Id=rediacc-backup-nightly.timer',
  'LoadState=loaded',
  'ActiveState=active',
  'NextElapseUSecRealtime=Sat 2999-01-02 03:00:00 UTC',
  'LastTriggerUSec=Sat 2999-01-01 03:00:00 UTC',
  '',
  'Id=rediacc-backup-nightly.service',
  'LoadState=loaded',
  'Result=success',
  'ExecMainExitTimestamp=Sat 2999-01-01 03:01:00 UTC',
].join('\n');

const stream = (
  storeId: string | undefined,
  extra: Partial<{
    lineageGuid: string;
    repositoryGuid: string | null;
    machineId: string;
    overdue: boolean;
    lastRunAt: string | null;
    lastRunStatus: string | null;
    newestSnapshotAt: string | null;
    lastVerifyAt: string | null;
    lastVerifyStatus: string | null;
  }> = {}
) => ({
  ...(storeId === undefined ? {} : { storeId }),
  lineageGuid: 'L1',
  repositoryGuid: 'L1',
  machineId: 'code-1',
  lastRunAt: '2026-11-07T01:00:00Z',
  lastRunStatus: 'ok',
  newestSnapshotAt: '2026-11-07T01:00:00Z',
  lastVerifyAt: extra.lastVerifyStatus === null ? null : '2026-11-08T03:00:00Z',
  lastVerifyStatus: 'verified',
  ...extra,
});

/** A status row the way expandStatusRows reads a store. */
const known = (extra: Record<string, unknown> = {}) => ({
  lastRunAt: null,
  lastRunStatus: null,
  newestSnapshotAt: '2026-11-07T01:00:00Z',
  verify: 'ok' as const,
  cleanup: 'enabled',
  stopped: [],
  none: [],
  ...extra,
});

beforeEach(() => {
  mockPrint.mockClear();
});

describe('summarizeStatus', () => {
  it('sums a store over streams: latest run, newest snapshot, a failed verify wins, clean-up state', () => {
    const stores = summarizeStatus(
      {
        stores: [{ storeId: 'eu-west', cleanup: 'disabled -- delete refused by the store' }],
        streams: [
          stream(undefined),
          stream('eu-west'),
          stream('home', {
            lastRunAt: '2026-11-08T00:00:00Z',
            lastRunStatus: 'failed',
            newestSnapshotAt: '2026-11-08T00:00:00Z',
            lastVerifyStatus: 'failed',
          }),
          stream('eu-west', { lastVerifyStatus: null, repositoryGuid: 'L-other' }),
        ],
      },
      [{ name: 'shop', guid: 'L1' }],
      ['code-1']
    );
    // A stream without storeId is home.
    expect(stores.home).toEqual({
      lastRunAt: '2026-11-08T00:00:00Z',
      lastRunStatus: 'failed',
      newestSnapshotAt: '2026-11-08T00:00:00Z',
      verify: 'failed',
      verifiedAt: '2026-11-08T03:00:00Z',
      cleanup: 'enabled',
      stopped: [],
      none: [],
    });
    expect(stores['eu-west']).toEqual({
      lastRunAt: '2026-11-07T01:00:00Z',
      lastRunStatus: 'ok',
      newestSnapshotAt: '2026-11-07T01:00:00Z',
      verify: 'ok',
      verifiedAt: '2026-11-08T03:00:00Z',
      cleanup: 'disabled -- delete refused by the store',
      stopped: [],
      none: [],
    });
  });

  describe('the verify, and when it was', () => {
    const at = (day: number) => `2026-11-0${day}T03:00:00Z`;
    const one = (snapshot: number | null, verify: number | null, more = {}) =>
      stream('home', {
        newestSnapshotAt: snapshot === null ? null : at(snapshot),
        lastVerifyAt: verify === null ? null : at(verify),
        ...(verify === null && { lastVerifyStatus: null }),
        ...more,
      });
    const FAILED = { lastVerifyStatus: 'failed' };
    const BLOG = { repositoryGuid: 'L2' };
    it.each([
      ['after the newest snapshot', [one(2, 3)], 'ok', at(3)],
      ['at the same moment', [one(3, 3)], 'ok', at(3)],
      [
        'seconds after it, as the one behind each run',
        [one(3, 3, { lastVerifyAt: '2026-11-03T03:00:04.120Z' })],
        'ok',
        '2026-11-03T03:00:04.120Z',
      ],
      [
        'seconds before it',
        [one(3, 3, { lastVerifyAt: '2026-11-03T02:59:56.120Z' })],
        'not checked',
        '2026-11-03T02:59:56.120Z',
      ],
      ['before the newest snapshot', [one(5, 3)], 'not checked', at(3)],
      ['of nothing', [one(5, null)], '-', null],
      ['with nothing stored', [one(null, 3)], 'ok', at(3)],
      ['without a date', [one(2, 3, { lastVerifyAt: null })], 'not checked', null],
      ['of two streams, the oldest counts', [one(2, 5), one(2, 3)], 'ok', at(3)],
      [
        'of two streams, one is newer than its verify',
        [one(2, 5), one(4, 3)],
        'not checked',
        at(3),
      ],
      ['of two apps, one never', [one(2, 5), one(2, null, BLOG)], 'not checked', at(5)],
      [
        'with a word that nobody knows',
        [one(2, 5), one(2, 5, { lastVerifyStatus: 'skipped' })],
        'not checked',
        at(5),
      ],
      ['a fault is said first', [one(5, 3), one(2, 4, { ...FAILED, ...BLOG })], 'failed', at(4)],
      ['a fault in the older snapshot', [one(5, 3, FAILED)], 'failed', at(3)],
      ['of two faults, the oldest', [one(5, 4, FAILED), one(5, 3, FAILED)], 'failed', at(3)],
      ['one at rest says nothing', [one(5, 3, { replaced: true }), one(5, 6)], 'ok', at(6)],
    ])('%s', (_what, all, verify, verifiedAt) => {
      const apps = [
        { name: 'shop', guid: 'L1' },
        { name: 'blog', guid: 'L2' },
      ];
      const { home } = summarizeStatus({ streams: all }, apps, ['code-1']);
      expect(home).toMatchObject({ verify, verifiedAt });
    });

    it('a newer snapshot without a verify is no alarm: the word and the date in the row, no warning, no exit code', () => {
      const { home } = summarizeStatus(
        { streams: [one(5, 3)] },
        [{ name: 'shop', guid: 'L1' }],
        ['code-1']
      );
      mockWarn.mockClear();
      const { exitCode } = process;
      renderBackupScheduleStatus('m1', [UNIT], SHOW, {
        byStrategy: { nightly: ['home'] },
        stores: { home },
      });
      expect(mockPrint.mock.lastCall?.[0]).toMatchObject([
        { newestSnapshot: at(5), verify: 'not checked', verifiedAt: at(3) },
      ]);
      expect(mockWarn).not.toHaveBeenCalled();
      expect(process.exitCode).toBe(exitCode);
    });

    it('a ticket of an older rdc has no date', () => {
      const old = { byStrategy: { nightly: ['home'] }, stores: { home: known() } };
      expect(expandStatusRows([{ strategy: 'nightly', unit: 'nightly' }], old)).toMatchObject([
        { verify: 'ok', verifiedAt: '-' },
      ]);
    });
  });

  // The fork and the old image share the lineage of the app, and both are newer than its last backup.
  const APP = {
    overdue: true,
    newestSnapshotAt: '2026-10-01T02:00:00Z',
    lastRunAt: '2026-10-01T02:00:00Z',
  };
  const NEWER = { newestSnapshotAt: '2026-11-08T02:30:00Z', lastRunAt: '2026-11-08T02:30:00Z' };
  const streams = [
    stream('home', APP),
    stream('home', { ...NEWER, repositoryGuid: 'fork' }),
    stream('home', { ...NEWER, machineId: 'code-old' }),
  ];
  const shop = { name: 'shop', guid: 'L1' };

  it('the backup of the app has stopped, and its fork goes on every night: the app is named', () => {
    const { home } = summarizeStatus(
      { streams },
      [shop, { name: 'shop:test', guid: 'fork' }],
      ['code-1']
    );
    expect(home).toMatchObject({ stopped: ['shop'], none: [] });
  });

  it('a fork the config does not have on the machine, and the image on the old one, count for nothing', () => {
    const { home } = summarizeStatus({ streams }, [shop], ['code-1']);
    expect(home).toMatchObject({ newestSnapshotAt: APP.newestSnapshotAt, stopped: ['shop'] });
  });

  it('a repository without a snapshot of its own is named, whatever its fork has', () => {
    const { home } = summarizeStatus(
      { streams: [stream('home', { ...NEWER, repositoryGuid: 'fork' })] },
      [shop, { name: 'shop:test', guid: 'fork' }],
      ['code-1']
    );
    expect(home.none).toEqual(['shop']);
  });

  it('only another machine has a backup of it: none from this one', () => {
    const { home } = summarizeStatus(
      { streams: [stream('home', { ...NEWER, machineId: 'code-old' })] },
      [shop],
      ['code-1']
    );
    expect(home).toMatchObject({ newestSnapshotAt: null, none: ['shop'] });
  });

  it('installed anew: the old line is overdue for ever, and says nothing once there is a new one', () => {
    const old = stream('home', { ...APP, machineId: 'code-0' });
    const both = { streams: [old, stream('home', NEWER)] };
    expect(summarizeStatus(both, [shop], ['code-1', 'code-0']).home.stopped).toEqual([]);
    expect(summarizeStatus({ streams: [old] }, [shop], ['code-1', 'code-0']).home.stopped).toEqual([
      'shop',
    ]);
  });

  describe('a restored app, whose first backups are in the lineage it came from', () => {
    const early = stream('home', { ...APP, lineageGuid: 'source', lastVerifyStatus: 'failed' });
    const own = stream('home', NEWER);

    it('the earlier ones are at rest: not stopped, and its own say what is in the table', () => {
      const atRest = { ...early, replaced: true };
      const { home } = summarizeStatus(
        { streams: [atRest, { ...own, replaced: false }] },
        [shop],
        ['code-1']
      );
      expect(home).toMatchObject({
        ...{ stopped: [], none: [], lastRunAt: NEWER.lastRunAt, verify: 'ok' },
        newestSnapshotAt: NEWER.newestSnapshotAt,
      });
      // Its own go on, and stop: that is said.
      const stopped = summarizeStatus(
        { streams: [atRest, { ...own, overdue: true, replaced: false }] },
        [shop],
        ['code-1']
      );
      expect(stopped.home.stopped).toEqual(['shop']);
    });

    it('only the earlier ones hold a snapshot: it has a backup, and that one counts', () => {
      const { home } = summarizeStatus(
        {
          streams: [
            { ...early, replaced: true },
            { ...own, newestSnapshotAt: null },
          ],
        },
        [shop],
        ['code-1']
      );
      expect(home).toMatchObject({ none: [], newestSnapshotAt: APP.newestSnapshotAt });
    });

    it('an older server has one line, and does not say what is at rest: it counts as before', () => {
      const { home } = summarizeStatus({ streams: [early] }, [shop], ['code-1']);
      expect(home).toMatchObject({ stopped: ['shop'], newestSnapshotAt: APP.newestSnapshotAt });
    });
  });

  it('ignores streams of repositories the machine does not hold', () => {
    expect(
      summarizeStatus({ streams: [stream('home', { repositoryGuid: 'X' })] }, [shop], ['code-1'])
    ).toEqual({ home: expect.objectContaining({ newestSnapshotAt: null, none: ['shop'] }) });
  });

  it('the app has moved to another store: the line it left behind is overdue for ever, and is no alarm', () => {
    const units = ['daily', 'nightly'].map((name) => ({
      ...UNIT,
      unitName: name,
      strategyName: name,
    }));
    const show = `${SHOW}\n\n${SHOW.replaceAll('nightly', 'daily')}`;
    const targets = {
      byStrategy: { daily: ['office'], nightly: ['home'] },
      stores: { home: known(), office: known({ stopped: ['shop'] }) },
      units: { daily: { office: known() }, nightly: { home: known() } },
    };
    const run = (of: object) => {
      mockWarn.mockClear();
      renderBackupScheduleStatus('m1', units, show, of as typeof targets);
      const code = process.exitCode ?? 0;
      process.exitCode = 0;
      return { code, text: mockWarn.mock.calls.flat().join() };
    };
    expect(run(targets)).toEqual({ code: 0, text: '' });
    // Control: its own schedule writes nothing any more.
    const stopped = { ...targets.units, nightly: { home: known({ stopped: ['shop'] }) } };
    expect(run({ ...targets, units: stopped })).toEqual({
      ...{ code: 1, text: expect.stringContaining('backup of "shop" (home) has stopped') },
    });
  });

  it('a stopped one is said in words, and the exit code is 1', () => {
    const targets = {
      byStrategy: { nightly: ['home'] },
      stores: { home: known({ stopped: ['shop'] }) },
    };
    renderBackupScheduleStatus('m1', [UNIT], SHOW, targets);
    expect(mockPrint.mock.calls[0][0][0]).toMatchObject({ store: 'home', stopped: 'shop' });
    expect(mockWarn).toHaveBeenCalledWith(
      expect.stringContaining('backup of "shop" (home) has stopped')
    );
    expect(process.exitCode).toBe(1);
    process.exitCode = 0;
  });
});

describe('the two cases of the proof on the VMs of 2026-12-25', () => {
  const SHOP = stream('home', {
    ...{ machineId: 'vm1', lastRunAt: '2026-12-25T08:43:39Z', lastRunStatus: 'stored' },
    newestSnapshotAt: '2026-12-25T08:43:39Z',
  });
  /** Restored from it on vm2, and still in its lineage. */
  const RESTORED = stream('home', {
    ...{ repositoryGuid: 'R', machineId: 'vm2', lastRunAt: '2026-12-25T08:46:12Z' },
    ...{ lastRunStatus: null, newestSnapshotAt: null, lastVerifyStatus: null },
  });

  it.each([[['vm1']], [[]]])(
    'the original on vm1 shows its own run, and not that of the restored app on vm2 (codes %j)',
    (codes) => {
      const { home } = summarizeStatus(
        { streams: [SHOP, RESTORED] },
        [{ name: 'shop', guid: 'L1' }],
        codes
      );
      expect(home).toMatchObject({
        ...{ lastRunAt: SHOP.lastRunAt, lastRunStatus: 'stored' },
        newestSnapshotAt: SHOP.newestSnapshotAt,
      });
    }
  );

  it('two strategies on one machine: each shows the run of its own repositories', () => {
    const response = {
      streams: [
        stream('home', {
          machineId: 'vm2',
          lastRunAt: '2026-12-25T03:00:00Z',
          lastRunStatus: 'stored',
        }),
        stream('home', {
          ...{ repositoryGuid: 'E', machineId: 'vm2', lastRunAt: '2026-12-01T03:00:00Z' },
          ...{ lastRunStatus: 'failed', newestSnapshotAt: '2026-11-30T03:00:00Z', overdue: true },
        }),
      ],
    };
    const repositories = [
      { name: 'shop', guid: 'L1' },
      { name: 'mail', guid: 'E' },
    ];
    const units = summarizeUnits(
      response,
      repositories,
      ['vm2'],
      [
        { unitName: 'b', repoGuids: ['L1'] },
        { unitName: 'e', repoGuids: ['E'] },
      ]
    );
    const rows = ['b', 'e'].map((unit) => ({ strategy: unit, unit, status: 'scheduled' }));
    const byStrategy = { b: ['home'], e: ['home'] };
    const stores = summarizeStatus(response, repositories, ['vm2']);
    const out = expandStatusRows(rows, { byStrategy, stores, units });
    expect(out.map((r) => ({ ...r }))).toEqual([
      expect.objectContaining({ lastRun: '2026-12-25T03:00:00Z', result: 'stored', stopped: '-' }),
      expect.objectContaining({
        ...{ lastRun: '2026-12-01T03:00:00Z', result: 'failed', stopped: 'mail' },
        newestSnapshot: '2026-11-30T03:00:00Z',
      }),
    ]);
  });
});

describe('a fork that no schedule covers', () => {
  const repo = (name: string, repositoryGuid: string) => ({ name, config: { repositoryGuid } });
  const SHOP = repo('shop:latest', 'L1');
  const TEST = repo('shop:test', 'T1');
  /** The one that the config proves to be a fork. */
  const forks = new Set(['T1']);
  const names = (list: { name: string }[]) => list.map(({ name }) => name);

  it('is optional, and an original never is', () => {
    const { counted, optional } = splitOptional([SHOP, TEST], [{ repoGuids: [] }], forks);
    expect([names(counted), optional]).toEqual([['shop:latest'], ['shop:test']]);
  });

  it('one that a schedule names counts like every other one', () => {
    const units = [{ repoGuids: ['L1'] }, { repoGuids: ['T1'] }];
    const { counted, optional } = splitOptional([SHOP, TEST], units, forks);
    expect([names(counted), optional]).toEqual([['shop:latest', 'shop:test'], []]);
  });

  it('nobody can tell what a schedule covers: then it counts', () => {
    expect(splitOptional([SHOP, TEST], [{ repoGuids: [] }, {}], forks).optional).toEqual([]);
  });

  it('while an older schedule still backs it up, the command for after the update is named', () => {
    mockWarn.mockClear();
    const targets = { byStrategy: {}, stores: {}, olderSchedule: ['shop:test'] };
    renderBackupScheduleStatus('m1', [UNIT], SHOW, targets);
    expect(mockWarn.mock.calls.flat().join()).toMatch(
      /"shop:test".*Run `rdc backup schedule -m m1` once after the update/
    );
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('is shown as such, without a warning and without an exit code', () => {
    mockWarn.mockClear();
    mockInfo.mockClear();
    const stores = { home: known({ none: ['shop'] }) };
    const targets = { byStrategy: { nightly: ['home'] }, stores, optional: ['shop:test'] };
    renderBackupScheduleStatus('m1', [UNIT], SHOW, targets);
    expect(mockInfo.mock.calls.flat().join()).toContain(
      'Not scheduled (fork, optional): "shop:test"'
    );
    const warned = mockWarn.mock.calls.flat().join();
    expect(warned).not.toContain('shop:test');
    // The original without a backup stays loud.
    expect(warned).toMatch(/NO BACKUP .*"shop" \(home\)/);
    expect(process.exitCode ?? 0).toBe(0);
  });
});

describe('a timer that leaves out an app which this config schedules', () => {
  const show = (more: object) => {
    mockWarn.mockClear();
    process.exitCode = 0;
    renderBackupScheduleStatus('m1', [UNIT], SHOW, { byStrategy: {}, stores: {}, ...more });
    const code = process.exitCode;
    process.exitCode = 0;
    return { code, said: mockWarn.mock.calls.flat().join('\n') };
  };

  it('is an error with the app, the strategy and the command, said before the table', () => {
    const { code, said } = show({ leftOut: [{ name: 'shop', strategy: 'nightly' }] });
    expect(code).toBe(1);
    expect(said).toMatch(/NOT BACKED UP.*"shop" \(nightly\).*rdc backup schedule -m m1/);
    expect(mockWarn.mock.invocationCallOrder[0]).toBeLessThan(
      mockPrint.mock.invocationCallOrder.at(-1) as number
    );
  });

  it('timers that nobody could read are no good news', () => {
    expect(show({ timersUnread: 'lost' })).toEqual({
      code: 2,
      said: expect.stringMatching(/could not be read.*lost/),
    });
    expect(show({ unseen: [UNIT.unitName] }).code).toBe(2);
    expect(show({}).code).toBe(0);
  });
});

describe('what the table cannot show is said in words, each time', () => {
  const said = (targets: object) => {
    mockWarn.mockClear();
    const stores = { home: known() };
    renderBackupScheduleStatus('m1', [UNIT], SHOW, {
      byStrategy: { nightly: ['home'] },
      stores,
      ...targets,
    });
    const code = process.exitCode;
    process.exitCode = 0;
    return { text: mockWarn.mock.calls.flat().join('\n'), code: code ?? 0 };
  };

  it('nothing to say', () => {
    expect(said({})).toEqual({ text: '', code: 0 });
  });

  it('a repository without a backup of its own: named, and the exit code is said not to count it', () => {
    const { text, code } = said({ stores: { home: known({ none: ['shop', 'mail'] }) } });
    expect(text).toMatch(
      /NO BACKUP of its own from m1: "shop" \(home\), "mail" \(home\)\. The exit code does not/
    );
    expect(code).toBe(0);
  });

  it('a store no unit of this machine writes to is not asked for', () => {
    expect(said({ stores: { home: known(), usb: known({ none: ['shop'] }) } }).text).toBe('');
  });

  it.each([
    ['machine-unknown', /does not know the machine code of m1 yet.*can hide one that has stopped/],
    ['unreadable', /nobody can tell here whether a backup has stopped/],
  ])('%s: it says so, and names the command that knows', (doubt, words) => {
    const { text } = said({ doubt });
    expect(text).toMatch(words);
    expect(text).toContain('rdc machine status m1');
  });
});

describe('expandStatusRows', () => {
  const rows = [{ strategy: 'nightly', unit: 'nightly', status: 'scheduled', result: 'success' }];

  it('gives a strategy with no destinations and no data one home row', () => {
    expect(expandStatusRows(rows)).toEqual([
      {
        strategy: 'nightly',
        unit: 'nightly',
        store: 'home',
        status: 'scheduled',
        result: 'success',
        newestSnapshot: '-',
        verify: '-',
        verifiedAt: '-',
        cleanup: 'enabled',
        copyLag: '-',
        stopped: '-',
        noBackup: '-',
      },
    ]);
  });

  it('gives one row per destination store, each with its own store data', () => {
    const out = expandStatusRows(rows, {
      byStrategy: { nightly: ['home', 'eu-west'] },
      stores: {
        home: known(),
        'eu-west': known({
          newestSnapshotAt: null,
          verify: 'failed',
          cleanup: 'disabled -- x',
          lastRunAt: '2026-11-06T00:00:00Z',
          lastRunStatus: 'failed',
        }),
      },
    });
    expect(out.map((r) => [r.store, r.newestSnapshot, r.verify, r.cleanup])).toEqual([
      ['home', '2026-11-07T01:00:00Z', 'ok', 'enabled'],
      ['eu-west', '-', 'failed', 'disabled -- x'],
    ]);
    expect(out.every((r) => r.status === 'scheduled')).toBe(true);
    // Each store says its own outcome; a store the account has no run for shows '-', not the unit's.
    expect(out.map((r) => r.result)).toEqual(['-', 'failed']);
  });

  it("shows each unit-target its own last run, never another target's", () => {
    const unitRows = [
      {
        strategy: 'nightly',
        unit: 'nightly',
        status: 'scheduled',
        lastRun: 'unit-run',
        result: 'success',
      },
    ];
    const out = expandStatusRows(unitRows, {
      byStrategy: { nightly: ['home', 'eu-west', 'offsite'] },
      stores: {
        home: known({ lastRunAt: '2026-11-07T01:00:00Z', lastRunStatus: 'ok' }),
        'eu-west': known({ lastRunAt: '2026-11-06T00:00:00Z', lastRunStatus: 'failed' }),
        offsite: known(),
      },
    });
    expect(out.map((r) => [r.store, r.lastRun, r.result])).toEqual([
      ['home', '2026-11-07T01:00:00Z', 'ok'],
      ['eu-west', '2026-11-06T00:00:00Z', 'failed'],
      ['offsite', '-', '-'],
    ]);
    // A store the status route did not list (older account server) keeps the unit's own columns.
    const unlisted = expandStatusRows(unitRows, { byStrategy: { nightly: ['home'] }, stores: {} });
    expect(unlisted.map((r) => [r.lastRun, r.result])).toEqual([['unit-run', 'success']]);
  });
});

describe('replicate destination copy lag', () => {
  const rows = [{ strategy: 'nightly', unit: 'nightly', status: 'scheduled', result: 'success' }];
  const targets = (copy: Record<string, unknown>) => ({
    byStrategy: { nightly: ['home', 'eu-west'] },
    replicas: { nightly: { 'eu-west': 'home' } },
    stores: {
      home: known({ newestSnapshotAt: '2026-11-07T01:30:00Z' }),
      'eu-west': known(copy),
    },
  });

  it('shows the source newest snapshot minus the replica newest, and only on the replica row', () => {
    const out = expandStatusRows(rows, targets({ newestSnapshotAt: '2026-11-07T01:00:00Z' }));
    expect(out.map((r) => [r.store, r.copyLag])).toEqual([
      ['home', '-'],
      ['eu-west', '30m'],
    ]);
  });

  it('says not copied when the replica holds no snapshot yet, and 0s when level', () => {
    expect(expandStatusRows(rows, targets({ newestSnapshotAt: null }))[1].copyLag).toBe(
      'not copied'
    );
    expect(
      expandStatusRows(rows, targets({ newestSnapshotAt: '2026-11-07T01:30:00Z' }))[1].copyLag
    ).toBe('0s');
  });

  it('stays - when the target store has no status entry (an unreadable listing is not a missing copy)', () => {
    const noReplica = {
      byStrategy: { nightly: ['home', 'eu-west'] },
      replicas: { nightly: { 'eu-west': 'home' } },
      stores: { home: known({ newestSnapshotAt: '2026-11-07T01:30:00Z' }) },
    };
    expect(expandStatusRows(rows, noReplica)[1].copyLag).toBe('-');
    expect(copyLag(known({ newestSnapshotAt: '2026-11-07T01:30:00Z' }), undefined)).toBe('-');
    expect(
      copyLag(
        known({ newestSnapshotAt: '2026-11-07T01:30:00Z' }),
        known({ newestSnapshotAt: null })
      )
    ).toBe('not copied');
  });

  it('never goes negative when the replica is ahead, and is - without a source snapshot', () => {
    expect(copyLag(known({ newestSnapshotAt: '2026-11-07T01:00:00Z' }), known())).toBe('0s');
    expect(copyLag(undefined, known())).toBe('-');
    expect(copyLag(known({ newestSnapshotAt: null }), known())).toBe('-');
  });

  it('reaches the printed row of renderBackupScheduleStatus', () => {
    renderBackupScheduleStatus(
      'm1',
      [UNIT],
      SHOW,
      targets({ newestSnapshotAt: '2026-11-07T00:30:00Z' })
    );
    const printed = mockPrint.mock.calls[0][0] as Record<string, string>[];
    expect(printed.map((r) => r.copyLag)).toEqual(['-', '1h']);
  });
});

describe('renderBackupScheduleStatus', () => {
  it('prints one row per destination store with the unit columns kept', () => {
    renderBackupScheduleStatus('m1', [UNIT], SHOW, {
      byStrategy: { nightly: ['home', 'offsite'] },
      stores: {
        home: known({ lastRunAt: '2026-11-07T01:00:00Z', lastRunStatus: 'ok' }),
      },
    });
    const printed = mockPrint.mock.calls[0][0] as Record<string, string>[];
    expect(printed.map((r) => r.store)).toEqual(['home', 'offsite']);
    expect(printed[0]).toMatchObject({
      strategy: 'nightly',
      unit: 'nightly',
      status: 'scheduled',
      result: 'ok',
      newestSnapshot: '2026-11-07T01:00:00Z',
      verify: 'ok',
      cleanup: 'enabled',
    });
    expect(printed[1]).toMatchObject({ store: 'offsite', newestSnapshot: '-', verify: '-' });
  });

  it('keeps one home row, plus the store column, when no target data came with the plan', () => {
    renderBackupScheduleStatus('m1', [UNIT], SHOW);
    const printed = mockPrint.mock.calls[0][0] as Record<string, string>[];
    expect(printed).toHaveLength(1);
    expect(printed[0]).toMatchObject({ store: 'home', unit: 'nightly', result: 'success' });
  });
});
