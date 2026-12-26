/**
 * A deploy that takes the scheduled backup off an original is for a person to decide, also while other timers stay.
 * What counts is the cover of the originals, never the number of timers.
 *
 * Real here: the unit renderer, the fork rule, the reading of the timers. Faked: SSH, the job, who runs it.
 */
import { WK_BENCH_ORIGIN, WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  exec: vi.fn(),
  runCommandJob: vi.fn(),
  fetch: vi.fn(),
  asked: vi.fn(),
  warn: vi.fn(),
  config: { current: undefined as unknown },
  agent: false,
}));
vi.mock('../../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => mocks.agent,
}));
vi.mock('../../../utils/person-here.js', () => ({ personConfirms: mocks.asked }));
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: () => Promise.resolve({ sftp: { execStreaming: mocks.exec }, release: vi.fn() }),
  },
}));
vi.mock('../../renet/renet-execution.js', () => ({
  acquireRemoteRenet: () => Promise.resolve({ remotePath: '/usr/bin/renet', uploaded: false }),
  readSSHKey: () => Promise.resolve('KEY'),
}));
vi.mock('../../jobs/command-job.js', () => ({
  runCommandJob: mocks.runCommandJob,
  pendingExitCode: () => undefined,
}));
vi.mock('../../account/license.js', () => ({
  refreshRepoLicensesBatch: () => Promise.resolve({ scanned: 0, valid: 0 }),
}));
vi.mock('../../account/account-client.js', () => ({ accountServerFetch: mocks.fetch }));
vi.mock('../../account/subscription-auth.js', () => ({
  getSubscriptionServerUrl: () => WK_BENCH_ORIGIN,
}));
vi.mock('../../core/output.js', () => ({ outputService: { info: vi.fn(), warn: mocks.warn } }));
vi.mock('../../config/config-resources.js', () => {
  const resources = () => (mocks.config.current as RdcConfig).resources;
  return {
    configService: {
      getCurrent: () => Promise.resolve(mocks.config.current),
      resetResourceView: vi.fn(),
      getLocalConfig: () =>
        Promise.resolve({
          sshPrivateKey: 'KEY',
          ssh: { privateKeyPath: '/tmp/key' },
          machines: resources()?.machines ?? {},
        }),
      getBackupStrategy: (name: string) => Promise.resolve(resources()?.backupStrategies?.[name]),
      listBackupStrategies: () => Promise.resolve(resources()?.backupStrategies ?? {}),
    },
  };
});

const { pushBackupSchedule } = await import('../backup-schedule.js');
const { cronToOnCalendar } = await import('../backup-schedule-unit-generator.js');
const { rhythmOf } = await import('../backup-schedule-interval.js');

const guid = (n: number): string => `aaaaaaaa-0000-4000-8000-00000000000${n}`;
const [MAIL, TRIAL, SHOP, STRANGER, DELETED] = [1, 2, 3, 4, 5].map(guid);

const family = (tags: object, machine = 'web') => ({
  ...{ placement: { machine }, grand: 'latest', tags },
});
const repositories = {
  mail: family({
    latest: { repositoryGuid: MAIL },
    trial: { repositoryGuid: TRIAL, grandGuid: MAIL, parentGuid: MAIL },
  }),
  shop: family({ latest: { repositoryGuid: SHOP } }),
};
const strategy = (over: object = {}) => ({
  ...{ schedule: '0 3 * * *', destinations: [{ kind: 'hosted-service', name: 'store' }] },
  ...over,
});
/** A strategy beside another one. A destination name is used once. */
const second = (over: object) =>
  strategy({ destinations: [{ kind: 'hosted-service', name: 'second' }], ...over });

/** The strategies bound to the machine, and what else the config holds. */
function setConfig(strategies: Record<string, object>, resources: object = {}): void {
  mocks.config.current = {
    ...{ schemaVersion: 3, id: 'c1', version: 1 },
    resources: {
      machines: {
        web: { ip: '192.0.2.10', user: 'ops', backupStrategies: Object.keys(strategies) },
      },
      repositories,
      backupStrategies: strategies,
      ...resources,
    },
  };
}

const list = (...guids: string[]) => guids.map((g) => `--repo ${g}`).join(' ');
/** The flags of each unit's snapshot command, or undefined when the machine cannot be read. It runs daily unless they say more. */
let deployed: Record<string, string> | undefined;
const every = (seconds: number): string => `--expected-interval ${seconds}s`;
const HOUR = 3600;
const DAY = 24 * HOUR;

const deploy = (options: object = {}) => pushBackupSchedule('web', options);
const warned = (): string => mocks.warn.mock.calls.map(([text]) => String(text)).join('\n');
const LOST = /ends the scheduled backup/;
const RARER = /makes the scheduled backup .* less frequent/;

const snapshots = (): string =>
  Object.entries(deployed ?? {})
    .map(([unit, flags]) => {
      const store = flags.includes('--datastore ') ? '' : `--datastore ${WK_DATASTORE_PATH} `;
      const rhythm = /--expected-interval |--target /.test(flags) ? '' : ` ${every(DAY)}`;
      const command = `/r/renet backup snapshot ${store}${flags}${rhythm}`;
      return `/etc/systemd/system/rediacc-backup-${unit}.service:ExecStart=${command}\n`;
    })
    .join('');
/** The cron of each timer, for the cases in which the machine says at which times they run. */
let crons: Record<string, string> = {};
const timers = (): string =>
  Object.entries(crons)
    .flatMap(([unit, cron]) =>
      cronToOnCalendar(cron)
        .split('\nOnCalendar=')
        .map((line) => `/etc/systemd/system/rediacc-backup-${unit}.timer:OnCalendar=${line}\n`)
    )
    .join('');
/** Lines that somebody has added by `systemctl edit`. */
let edits = '';
/** What the machine answers to a command with this part in it. */
const REPLIES: [string, () => string][] = [
  ['grep -ho', () => `--expect-account-server ${WK_BENCH_ORIGIN}\n`],
  ['grep -H', () => `${snapshots()}${timers()}${edits}read-to-the-end\n`],
  ['nproc', () => '8\n'],
  ['backup snapshot --help', () => '--expect-account-server string\n'],
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.agent = true;
  mocks.fetch.mockResolvedValue({ streams: [] });
  mocks.runCommandJob.mockResolvedValue({ kind: 'finished', result: { success: true } });
  deployed = { mail: list(MAIL), shop: list(SHOP) };
  crons = {};
  edits = '';
  mocks.exec.mockImplementation((cmd: string, io?: { onStdout?: (data: Buffer) => void }) => {
    if (cmd.includes('grep -H') && !deployed) return Promise.resolve(255);
    const reply = REPLIES.find(([part]) => cmd.includes(part))?.[1]();
    if (reply !== undefined) io?.onStdout?.(Buffer.from(reply));
    return Promise.resolve(0);
  });
});

/** An agent is refused, with the original and the command, before anything is written. */
async function expectRefused(name: string, options: object = {}, why = LOST): Promise<void> {
  mocks.runCommandJob.mockClear();
  const error = await deploy(options).then(
    () => 'deployed',
    (e: Error) => e.message
  );
  expect(error).toMatch(why);
  expect(error).toContain(name);
  expect(error).toContain('rdc backup schedule -m web');
  expect(mocks.runCommandJob).not.toHaveBeenCalled();
}

describe('an original loses its last scheduled backup', () => {
  it('its strategy is unbound or disabled while another one stays: an agent may not', async () => {
    setConfig({ mail: strategy({ include: ['mail'] }) });
    await expectRefused(`shop (${SHOP})`);
    await expectRefused(`shop (${SHOP})`, { adoptOrigin: true, force: true });
    setConfig({
      mail: strategy({ include: ['mail'] }),
      shop: strategy({ include: ['shop'], enabled: false }),
    });
    await expectRefused(`shop (${SHOP})`);
  });

  it('the strategy stays and leaves it out, or has no destination that is on', async () => {
    deployed = { all: '' };
    setConfig({ all: strategy({ exclude: ['shop'] }) });
    await expectRefused(`shop (${SHOP})`);
    const off = [{ kind: 'hosted-service', name: 'off', enabled: false }];
    deployed = { mail: list(MAIL), shop: list(SHOP) };
    setConfig({
      mail: strategy({ include: ['mail'] }),
      shop: strategy({ include: ['shop'], destinations: off }),
    });
    await expectRefused(`shop (${SHOP})`);
  });

  it('a repository that this config does not know counts as an original', async () => {
    deployed = { mail: list(MAIL), theirs: list(STRANGER) };
    setConfig({ mail: strategy({ include: ['mail'] }) });
    await expectRefused(STRANGER);
    deployed = { all: '' };
    setConfig({ all: strategy({ include: ['mail', 'shop'] }) });
    await expectRefused(WK_DATASTORE_PATH);
  });

  it('timers that cannot be read count as covering everything until now', async () => {
    deployed = undefined;
    setConfig({ all: strategy({ include: ['mail:*'] }) });
    await expectRefused(`shop (${SHOP})`);
  });

  it('a person is asked nothing, and the result names it; --dry-run says it to everybody', async () => {
    setConfig({ mail: strategy({ include: ['mail'] }) });
    crons = { mail: '0 3 * * *', shop: '0 3 * * *' };
    await expect(deploy({ dryRun: true })).resolves.toBe('dry-run');
    expect(warned()).toMatch(LOST);
    mocks.warn.mockClear();
    mocks.agent = false;
    await expect(deploy()).resolves.toBe('applied');
    expect(warned()).toMatch(LOST);
    expect(warned()).toContain(`shop (${SHOP})`);
    expect(warned()).not.toContain(`mail (${MAIL})`);
    expect(mocks.asked).not.toHaveBeenCalled();
  });
});

const goesOn = async () => {
  await expect(deploy()).resolves.toBe('applied');
  expect(warned()).not.toMatch(LOST);
  expect(warned()).not.toMatch(RARER);
};

describe('no original loses its backup, so an agent deploys', () => {
  it('other times, destinations and names', async () => {
    const destinations = [{ kind: 'hosted-service', name: 'new' }];
    setConfig({
      mail: strategy({ include: ['mail'], schedule: '0 5 * * *' }),
      renamed: strategy({ include: ['shop'], destinations }),
    });
    await goesOn();
  });

  it('one strategy takes over from two', async () => {
    setConfig({ all: strategy() });
    await goesOn();
  });

  it('a fork leaves', async () => {
    deployed = { all: '', trial: list(TRIAL) };
    setConfig({ all: strategy() });
    await goesOn();
  });

  it('a repository that was deleted here, or that lives on another machine now', async () => {
    deployed = { all: list(MAIL, SHOP, DELETED) };
    const gone = { name: 'old', tag: 'latest', repositoryGuid: DELETED, deletedAt: '2026-12-24' };
    const moved = { ...repositories, shop: family({ latest: { repositoryGuid: SHOP } }, 'other') };
    setConfig(
      { all: strategy({ include: ['mail'] }) },
      { deletedRepositories: [gone], repositories: moved }
    );
    await goesOn();
  });

  it('there was no timer', async () => {
    deployed = {};
    setConfig({ mail: strategy({ include: ['mail'] }) });
    await goesOn();
  });
});

describe('the gap between two backups of an original', () => {
  const allOn = (schedule: string) => setConfig({ all: strategy({ schedule }) });

  it('an agent may not make it longer, also with the flags of a script', async () => {
    allOn('0 3 1 1 *');
    await expectRefused(`mail (${MAIL})`, {}, RARER);
    await expectRefused(`shop (${SHOP})`, { adoptOrigin: true, force: true }, RARER);
  });

  it('the longest gap inside a pattern counts, not the average', async () => {
    deployed = { all: every(2 * DAY) };
    allOn('0 3 * * 1-5');
    await expectRefused(`mail (${MAIL})`, {}, RARER);
    deployed = { all: every(3 * DAY) };
    await goesOn();
  });

  it('the same gap at another hour, or a shorter one, passes', async () => {
    for (const schedule of ['0 3 * * *', '30 17 * * *', '0 */6 * * *']) {
      allOn(schedule);
      await goesOn();
    }
    // Each weekday, because a year does not end on the weekday it began on.
    deployed = { all: every(7 * DAY) };
    for (const day of [0, 1, 2, 3, 4, 5, 6]) {
      allOn(`0 3 * * ${day}`);
      await goesOn();
    }
  });

  it('of several timers the shortest gap counts, before and after', async () => {
    deployed = { all: '', often: `${list(MAIL)} ${every(HOUR)}` };
    allOn('0 3 * * *');
    await expectRefused(`mail (${MAIL})`, {}, RARER);
    // Also beside one that does not say its own.
    deployed = { all: every(0), often: `${list(MAIL)} ${every(HOUR)}` };
    await expectRefused(`mail (${MAIL}): 1h until now`, {}, RARER);
    deployed = { all: '' };
    setConfig({ all: strategy(), weekly: second({ include: ['mail'], schedule: '0 4 * * 0' }) });
    await goesOn();
  });

  it('a declared target is a gap too', async () => {
    deployed = { all: '--target 1h --deadline 2h' };
    setConfig({ all: strategy({ rpo: '1h' }) });
    await goesOn();
    allOn('0 */2 * * *');
    await expectRefused(`mail (${MAIL})`, {}, RARER);
  });

  it('a pattern that hardly ever fires or cannot be computed counts as longer', async () => {
    deployed = { all: every(366 * DAY) };
    allOn('0 3 1 1 *');
    await goesOn();
    for (const never of ['0 3 30 2 *', '0 3 29 2 *', '0 3 * * 9']) {
      allOn(never);
      await expectRefused(`mail (${MAIL})`, {}, RARER);
    }
  });

  it('what this config does not know counts, although the known ones keep their gap', async () => {
    deployed = { all: '' };
    const own = second({ include: ['mail', 'shop'] });
    setConfig({ all: strategy({ schedule: '0 3 * * 0' }), own });
    await expectRefused(WK_DATASTORE_PATH, {}, RARER);
  });

  it('a gap that nobody can read counts as one day', async () => {
    const { shop } = repositories;
    const onlyShop = (schedule: string) =>
      setConfig({ all: strategy({ schedule }) }, { repositories: { shop } });
    for (const [flags, why] of [
      [undefined, /could not be read/],
      [{ all: every(0) }, RARER],
    ] as const) {
      deployed = flags;
      onlyShop('0 3 * * *');
      await goesOn();
      onlyShop('0 3 * * 0');
      await expectRefused(`shop (${SHOP}): an unknown time until now`, {}, why);
    }
  });

  it('a person gets a warning with the old and the new gap', async () => {
    mocks.agent = false;
    allOn('0 3 * * 0');
    await expect(deploy()).resolves.toBe('applied');
    expect(warned()).toMatch(RARER);
    expect(warned()).toContain(`mail (${MAIL}): 1d until now, 7d from now on`);
    expect(warned()).not.toMatch(LOST);
    expect(mocks.asked).not.toHaveBeenCalled();
  });
});

describe('several timers for one original', () => {
  const FEWER = /timer\(s\) until now/;
  const weekly = (day: number, name: string) => ({
    ...strategy({ schedule: `0 3 * * ${day}` }),
    destinations: [{ kind: 'hosted-service', name }],
  });
  const days = [0, 1, 2, 3, 4, 5, 6];
  const WEEKLY = every(7 * DAY);

  it('seven weekly ones are a daily backup: an agent may take none of them off', async () => {
    deployed = Object.fromEntries(days.map((day) => [`d${day}`, WEEKLY]));
    for (const left of [[0], [0, 1, 2, 3, 4, 5]]) {
      setConfig(Object.fromEntries(left.map((day) => [`d${day}`, weekly(day, `s${day}`)])));
      await expectRefused(`mail (${MAIL}): 7 timer(s) until now, ${left.length}`, {}, FEWER);
    }
    setConfig(Object.fromEntries(days.map((day) => [`d${day}`, weekly(day, `s${day}`)])));
    await goesOn();
    // Fewer of them need a gap that is shorter by as much, since seven weekly ones can be a daily backup.
    setConfig({ all: strategy({ schedule: '0 3 */6 * *' }) });
    await expectRefused(`mail (${MAIL}): 7 timer(s) until now, 1`, {}, FEWER);
    // One that makes up for all of them takes over.
    setConfig({ all: strategy() });
    await goesOn();
  });

  it('a unit with two stores is one timer', async () => {
    const command = `--datastore ${WK_DATASTORE_PATH} ${WEEKLY}`;
    deployed = { all: `${command} && /r/renet backup snapshot --store second ${command}` };
    setConfig({ all: weekly(0, 'store') });
    await goesOn();
  });

  it('what this config does not know has them too', async () => {
    deployed = { a: '', b: '' };
    const destinations = [{ kind: 'hosted-service', name: 'own' }];
    setConfig({ a: strategy(), own: strategy({ include: ['mail', 'shop'], destinations }) });
    await expectRefused(WK_DATASTORE_PATH, {}, FEWER);
  });

  it('a person is told', async () => {
    mocks.agent = false;
    deployed = { a: '', b: '' };
    setConfig({ a: strategy() });
    await expect(deploy()).resolves.toBe('applied');
    expect(warned()).toContain(`shop (${SHOP}): 2 timer(s) until now, 1 from now on`);
  });
});

describe('the times at which the timers really run', () => {
  /** What runs on the machine, and what the config has now: a cron for each timer of all. */
  const change = (before: string[], after: string[]): void => {
    crons = Object.fromEntries(before.map((cron, i) => [`t${i}`, cron]));
    deployed = Object.fromEntries(before.map((_cron, i) => [`t${i}`, every(7 * DAY)]));
    const strategies = after.map((schedule, i) => [
      `n${i}`,
      strategy({ schedule, destinations: [{ kind: 'hosted-service', name: `s${i}` }] }),
    ]);
    setConfig(Object.fromEntries(strategies));
  };
  const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day) => `0 3 * * ${day}`);
  const RARER_WEEK = /backups a week until now/;

  it.each([
    ['seven weekly ones become one every six days', everyDay, ['0 3 */6 * *'], /1d until now, 6d/],
    ['all seven move to one day', everyDay, everyDay.map(() => '0 3 * * 1'), /1d until now, 7d/],
    ['to the hours of one day', everyDay, everyDay.map((_, h) => `0 ${h} * * 1`), /1d until now/],
    ['two a day move to one hour', ['0 3 * * *', '0 15 * * *'], ['0 3 * * *', '0 3 * * *'], RARER],
    ['a timer loses hours inside its longest gap', ['0 8-18 * * *'], ['0 8,18 * * *'], RARER_WEEK],
    ['one of two a day goes', ['0 3 * * *', '0 15 * * *'], ['0 3 * * *'], RARER],
    [
      'five at night for the nine at day',
      ['0 8-18 * * *'],
      ['0,5,10,15,20,25 8,18 * * *'],
      RARER_WEEK,
    ],
    ['the first of the month goes', ['0 3 1 * 1'], ['0 3 * * 1'], RARER_WEEK],
  ])('%s: an agent may not', async (_name, before, after, why) => {
    change(before, after);
    await expectRefused(`mail (${MAIL})`, {}, why);
  });

  it.each([
    ['seven weekly ones become a daily one', everyDay, ['0 3 * * *']],
    ['the days are shared out in another way', everyDay, ['0 3 * * 0-3', '0 3 * * 4-6']],
    ['two at the same time become one', ['0 3 * * *', '0 3 * * *'], ['0 3 * * *']],
    ['another day and another hour', ['0 3 * * 0'], ['30 17 * * 4']],
    ['the same days, written in another way', ['0 3 * * 1-5'], ['0 3 * * 1,2,3,4,5']],
    ['a day of the month or a weekday', ['0 3 1 * 1'], ['0 3 1 * 1']],
    ['more often', ['0 */6 * * *'], ['*/15 * * * *']],
  ])('%s: it may', async (_name, before, after) => {
    change(before, after);
    await goesOn();
    expect(warned()).not.toMatch(/could not be read/);
  });

  it('somebody has edited the times of a timer: nobody can compare, and that is said', async () => {
    const dir = '/etc/systemd/system/rediacc-backup-t0.timer.d';
    for (const line of ['OnCalendar=', 'OnCalendar=*-*-* 05:00:00', '  OnUnitActiveSec = 1h']) {
      mocks.warn.mockClear();
      change(['0 8-18 * * *'], ['0 8,18 * * *']);
      edits = `${dir}/override.conf:${line}\n`;
      await goesOn();
      expect(warned()).toMatch(/could not be read.*mail.*stays in force/s);
    }
    // The gap that the timer names still counts.
    change(['0 3 * * 0'], ['0 3 1 * *']);
    await expectRefused(`mail (${MAIL}): 7d until now, 31d`, {}, RARER);
  });

  it('a person reads both numbers', async () => {
    mocks.agent = false;
    change(['0 8-18 * * *'], ['0 8,18 * * *']);
    await expect(deploy()).resolves.toBe('applied');
    expect(warned()).toContain(`mail (${MAIL}): 77 backups a week until now, 14 from now on`);
  });

  it('reads every form that a unit of rdc can have, and no other', () => {
    const perWeek = (cron: string) =>
      Number(rhythmOf(cronToOnCalendar(cron).split('\nOnCalendar='))?.perWeek.toFixed(1));
    // Within an hour they are one.
    expect(perWeek('*/5 * * * *')).toBe(168);
    expect(perWeek('0 3 * * 1-5')).toBe(5);
    expect(perWeek('0 1-5/2,12 * * *')).toBe(28);
    expect(perWeek('0 3 13 * 5')).toBe(1.2);
    // Every other day that is a Monday: both, in cron and in the calendar.
    expect(perWeek('0 3 */2 * 1')).toBe(0.5);
    expect(perWeek('0 3 * jan,jul *')).toBe(1.2);
    // 4.0.1 wrote a range of weekdays that systemd refuses, and somebody can have changed a unit.
    for (const line of ['1-5 *-*-* 03:00:00', 'daily', '*-*-* 03:00:30', '2026-*-* 03:00:00', '']) {
      expect(rhythmOf([line]), line).toBeUndefined();
    }
    expect(rhythmOf([])).toBeUndefined();
  });
});

describe('a repository that a list names and this config does not know', () => {
  it('a new timer without a list still takes it in: an agent deploys', async () => {
    deployed = { mail: list(MAIL), theirs: list(STRANGER) };
    setConfig({ all: strategy() });
    await goesOn();
  });

  it('it takes it in less often, or not on that datastore: refused', async () => {
    deployed = { own: list(MAIL, SHOP), theirs: list(STRANGER) };
    const own = second({ include: ['mail', 'shop'] });
    setConfig({ all: strategy({ schedule: '0 3 * * 0' }), own });
    await expectRefused(`${STRANGER}: 1d until now, 7d`, {}, RARER);
    deployed = { theirs: `--datastore /mnt/rediacc-ds/data ${list(STRANGER)}` };
    setConfig({ all: strategy() });
    await expectRefused(STRANGER);
  });
});

describe('nobody can read how often an original was backed up', () => {
  const { shop } = repositories;
  const setShop = (strategies: Record<string, object>) =>
    setConfig(strategies, { repositories: { shop } });

  it('nobody is held up by a daily one, and it is said, also beside a timer that says it', async () => {
    for (const agent of [true, false]) {
      mocks.agent = agent;
      for (const timers of [
        undefined,
        { all: every(0) },
        { all: every(0), often: every(DAY) },
      ] as (typeof deployed)[]) {
        mocks.warn.mockClear();
        deployed = timers;
        setShop({ all: strategy(), often: second({}) });
        await goesOn();
        expect(warned()).toMatch(/could not be read.*shop/s);
      }
    }
  });

  it('nothing is said where every timer says it, or none covered it', async () => {
    for (const timers of [{ all: '' }, {}] as (typeof deployed)[]) {
      mocks.warn.mockClear();
      deployed = timers;
      crons = 'all' in (timers ?? {}) ? { all: '0 3 * * *' } : {};
      setShop({ all: strategy() });
      await goesOn();
      expect(warned()).not.toMatch(/could not be read/);
    }
  });
});

describe('a datastore with a timer of its own', () => {
  const PATH = '/mnt/rediacc-ds/data';
  const datastores = { data: { backend: { kind: 'rbd', pool: 'p', image: 'i' }, size: '1G' } };
  const setPlace = (state: object | undefined, known: object = datastores): void => {
    setConfig({ all: strategy() }, { datastores: known });
    Object.assign(mocks.config.current as object, {
      state: state ? { datastores: { data: state } } : {},
    });
  };
  beforeEach(() => {
    deployed = { all: '', 'all.ds.data': `--datastore ${PATH}` };
  });

  it('was detached from here, or is attached elsewhere: an agent deploys', async () => {
    for (const state of [{ lastHolder: 'web' }, { attachedTo: 'other', lastHolder: 'web' }]) {
      setPlace(state);
      await goesOn();
    }
  });

  it('is unknown, still here, or has no record of where it is: it counts', async () => {
    setPlace(undefined, {});
    await expectRefused(PATH);
    setPlace({ attachedTo: 'web' });
    await expectRefused(PATH);
    setPlace(undefined);
    await expectRefused(PATH);
  });
});

describe('a fork here that can be the original of another config', () => {
  const OF_ANOTHER = /records them as forks/;
  const fork = { repositoryGuid: TRIAL, grandGuid: MAIL, parentGuid: MAIL };
  /** The original of the fork is on the machine named here. */
  const setFork = (machine: string) =>
    setConfig(
      { all: strategy() },
      {
        repositories: {
          shop: repositories.shop,
          mail: family({ latest: { repositoryGuid: MAIL } }, machine),
          copy: family({ latest: { repositoryGuid: DELETED }, trial: fork }),
        },
      }
    );

  it('an agent may not end its backup when its original is not here', async () => {
    deployed = { all: '' };
    setFork('other');
    await expectRefused(`copy:trial (${TRIAL})`, {}, OF_ANOTHER);
  });

  it('it may when this config has the original here, or no timer covered the fork', async () => {
    deployed = { all: '' };
    setFork('web');
    await goesOn();
    deployed = { all: `--exclude-repo ${TRIAL}` };
    setFork('other');
    await goesOn();
  });

  it('a person is told by the warning about forks, and not twice', async () => {
    mocks.agent = false;
    deployed = { all: '' };
    setFork('other');
    await expect(deploy()).resolves.toBe('applied');
    expect(warned().split(TRIAL)).toHaveLength(2);
  });
});

describe('a repository was renamed between two deploys', () => {
  const { mail, shop } = repositories;
  const setNames = (include: string, families: object) =>
    setConfig(
      { mail: strategy({ include: [include] }), shop: second({ include: ['shop'] }) },
      { repositories: { ...families, shop } }
    );

  it('its GUID stays, so nothing is lost and an agent deploys', async () => {
    setNames('post', { post: mail });
    await goesOn();
    deployed = { all: '' };
    setConfig({ all: strategy() }, { repositories: { post: mail, shop } });
    await goesOn();
  });

  it('a strategy that still has the old name deploys nothing', async () => {
    setNames('mail', { post: mail });
    await expect(deploy()).rejects.toThrow(/"mail", which is not in the config/);
    expect(mocks.runCommandJob).not.toHaveBeenCalled();
  });

  it('another repository took the old name: the renamed one is lost, under its new name', async () => {
    setNames('mail', { mail: family({ latest: { repositoryGuid: DELETED } }), post: mail });
    await expectRefused(`post (${MAIL})`);
  });
});
