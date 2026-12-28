/**
 * The backup schedule after a repository change run through the hosted executor (bench, 2026-12-23: `repo delete`
 * left the machine's schedule as it was, its units "held to" the public address, "not this config's
 * http://account.internal").
 *
 * The executor calls its account server on an internal name and holds only the slice of the config its command names.
 * Real here: the origin comparison, the slice recorder, the unit renderer. Faked: SSH, the job, the license refresh.
 */
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_ACCOUNT_EGRESS_HOST,
  WK_BENCH_ORIGIN,
  WK_DATASTORE_PATH,
} from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  exec: vi.fn(),
  acquireRemoteRenet: vi.fn(),
  runCommandJob: vi.fn(),
  refreshLicenses: vi.fn(),
  warn: vi.fn(),
  config: { current: undefined as unknown },
}));

vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: vi.fn(() =>
      Promise.resolve({ sftp: { execStreaming: mocks.exec }, release: vi.fn() })
    ),
  },
}));
vi.mock('../../renet/renet-execution.js', () => ({
  acquireRemoteRenet: mocks.acquireRemoteRenet,
  readSSHKey: vi.fn().mockResolvedValue('KEY'),
}));
vi.mock('../../jobs/command-job.js', () => ({
  runCommandJob: mocks.runCommandJob,
  pendingExitCode: () => undefined,
}));
vi.mock('../../account/license.js', () => ({
  refreshRepoLicensesBatch: mocks.refreshLicenses,
}));
vi.mock('../../account/subscription-auth.js', () => ({
  getSubscriptionServerUrl: () => `http://${WK_ACCOUNT_EGRESS_HOST}`,
}));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), warn: mocks.warn },
}));
vi.mock('../../config/config-resources.js', () => {
  const resources = () => (mocks.config.current as RdcConfig).resources;
  return {
    configService: {
      getCurrent: () => Promise.resolve(mocks.config.current),
      getLocalConfig: () =>
        Promise.resolve({
          renetPath: '/local/renet',
          sshPrivateKey: 'KEY',
          ssh: { privateKeyPath: '/tmp/key' },
          machines: resources()?.machines ?? {},
        }),
      getBackupStrategy: (name: string) => Promise.resolve(resources()?.backupStrategies?.[name]),
      listBackupStrategies: () => Promise.resolve(resources()?.backupStrategies ?? {}),
    },
  };
});

const { createOutputState, createRequestConfigScope, runInRequestContext } = await import(
  '../../core/request-context.js'
);
const { SliceIntentRecorder } = await import('../../serve/sliced-config.js');
const { pushBackupSchedule, reconcileSchedulesAfterRepoChange } = await import(
  '../backup-schedule.js'
);
const { warnWhenExclusionsUnchecked } = await import('../backup-schedule-slice.js');
const { repoChangeMovesSchedule } = await import('../backup-schedule-repo-change.js');

const MAIL = 'aaaaaaaa-0000-4000-8000-000000000001';
const MAIL_FORK = 'aaaaaaaa-0000-4000-8000-000000000002';
const DRILL = 'bbbbbbbb-0000-4000-8000-000000000001';

function family(tags: Record<string, string>) {
  return {
    placement: { machine: 'hostinger' },
    grand: 'latest',
    tags: Object.fromEntries(
      Object.entries(tags).map(([tag, repositoryGuid]) => [tag, { repositoryGuid }])
    ),
  };
}

/** The document of a slice: the machine and its strategy, and the repositories the slice carries. */
function sliceDocument(
  repositories: Record<string, unknown>,
  strategy: Record<string, unknown> = {}
): RdcConfig {
  return {
    schemaVersion: 3,
    id: 'c1',
    version: 7,
    resources: {
      machines: {
        hostinger: { ip: '192.0.2.10', user: 'ops', backupStrategies: ['nightly'] },
      },
      repositories,
      backupStrategies: {
        nightly: {
          schedule: '0 3 * * *',
          mode: 'hot',
          destinations: [{ kind: 'hosted-service', name: 'store', enabled: true }],
          ...strategy,
        },
      },
    },
  } as unknown as RdcConfig;
}

/** Run `fn` as a hosted run on a slice carrying `document` and, beside it, the `named` pointers. */
function onSlice<T>(document: RdcConfig, named: string[], fn: () => Promise<T>): Promise<T> {
  const pointers = new Set([
    '/machines/hostinger',
    '/backupStrategies/nightly',
    ...Object.keys(document.resources?.repositories ?? {}).map((name) => `/repositories/${name}`),
    ...named,
  ]);
  const { config } = new SliceIntentRecorder(
    document,
    { storeId: 's1', configId: 'c1', teamId: null },
    7,
    {} as EffectivePolicy,
    pointers
  );
  mocks.config.current = config;
  return runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      config: createRequestConfigScope(config),
    },
    fn
  );
}

/** A datastore-wide snapshot as rdc 4.0.1 wrote it: forks are in no exclusion. */
const OLD_WIDE = `/r/renet backup snapshot --datastore ${WK_DATASTORE_PATH} --parallelism 2`;

/** What the machine holds: units held to `origin`, under `units` names, each running `deployed`. */
function machineHolds(
  origin: string,
  units: string[] = ['nightly'],
  deployed: string = OLD_WIDE
): void {
  mocks.exec.mockImplementation(
    (cmd: string, opts?: { onStdout?: (data: Buffer) => void }): Promise<number> => {
      const answer = (text: string) => opts?.onStdout?.(Buffer.from(text));
      if (cmd.includes('grep -ho')) answer(`--expect-account-server ${origin}\n`);
      if (cmd.includes('grep -H'))
        answer(
          [
            ...units.map(
              (u) => `/etc/systemd/system/rediacc-backup-${u}.service:ExecStart=${deployed}`
            ),
            'read-to-the-end\n',
          ].join('\n')
        );
      if (cmd.includes('find /etc/systemd/system'))
        answer(units.map((u) => `/etc/systemd/system/rediacc-backup-${u}.service\n`).join(''));
      if (cmd === 'nproc') answer('8\n');
      if (cmd.includes('backup snapshot --help')) answer('--expect-account-server string\n');
      return Promise.resolve(0);
    }
  );
}

/** The payload of the apply job, or undefined when the machine was not written. */
function applied(): string | undefined {
  const call = mocks.runCommandJob.mock.calls[0] as
    | [string, { commandKind: { payload: string } }]
    | undefined;
  return call?.[1].commandKind.payload;
}

const warned = (): string => mocks.warn.mock.calls.map((call) => String(call[0])).join('\n');

const afterChange = (doc: RdcConfig, named: string[] = []): Promise<boolean> =>
  onSlice(doc, named, () => reconcileSchedulesAfterRepoChange('hostinger'));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('REDIACC_ACCOUNT_PUBLIC_URL', WK_BENCH_ORIGIN);
  mocks.acquireRemoteRenet.mockResolvedValue({ remotePath: '/usr/bin/renet', uploaded: false });
  mocks.runCommandJob.mockResolvedValue({ kind: 'finished', result: { success: true } });
  mocks.refreshLicenses.mockResolvedValue({ scanned: 0, valid: 0 });
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('a repository change through the hosted executor', () => {
  it('re-renders the schedule of its own account server, and the units carry the public origin', async () => {
    machineHolds(WK_BENCH_ORIGIN, ['nightly'], `${OLD_WIDE} --repo ${MAIL}`);
    const mail = family({ latest: MAIL, trial: MAIL_FORK });
    await expect(afterChange(sliceDocument({ mail }, { include: ['mail'] }))).resolves.toBe(true);
    expect(warned()).not.toContain('schedule');
    expect(applied()).toContain(`--expect-account-server ${WK_BENCH_ORIGIN}`);
    expect(applied()).toContain(MAIL_FORK);
    expect(applied()).not.toContain(WK_ACCOUNT_EGRESS_HOST);
  });

  it('still refuses a schedule another account server owns, and touches nothing', async () => {
    machineHolds(WK_ACCOUNT_DEFAULT_ORIGIN);
    const doc = sliceDocument({ mail: family({ latest: MAIL }) }, { include: ['mail'] });
    await expect(afterChange(doc)).resolves.toBe(false);
    expect(warned()).toContain(WK_ACCOUNT_DEFAULT_ORIGIN);
    expect(warned()).toContain(WK_BENCH_ORIGIN);
    expect(warned()).not.toContain(WK_ACCOUNT_EGRESS_HOST);
    expect(mocks.acquireRemoteRenet).not.toHaveBeenCalled();
    expect(applied()).toBeUndefined();
  });

  it('refuses when the Worker named no public address', async () => {
    vi.stubEnv('REDIACC_ACCOUNT_PUBLIC_URL', '');
    machineHolds(WK_BENCH_ORIGIN);
    const doc = sliceDocument({ mail: family({ latest: MAIL }) }, { include: ['mail'] });
    await expect(afterChange(doc)).resolves.toBe(false);
    expect(mocks.warn).toHaveBeenCalledOnce();
    expect(applied()).toBeUndefined();
  });

  it('says nothing and opens no connection when no strategy names a repository of the run', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const doc = sliceDocument(
      { drill: family({ latest: DRILL }) },
      { exclude: ['gitlab:latest'], repoTargets: { 'mail:latest': { rpo: '1h' } } }
    );
    await expect(afterChange(doc)).resolves.toBe(false);
    expect(warned()).toBe('');
    expect(mocks.exec).not.toHaveBeenCalled();
  });

  it('names what the slice does not carry, and the command to run, when the change may move a unit', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const doc = sliceDocument(
      { mail: family({ latest: MAIL }) },
      { include: ['mail', 'gitlab:latest'] }
    );
    await expect(afterChange(doc)).resolves.toBe(false);
    expect(mocks.warn).toHaveBeenCalledOnce();
    expect(warned()).toContain('also needs gitlab.');
    expect(warned()).not.toContain('mail');
    expect(warned()).not.toContain('/repositories');
    expect(warned()).toContain('rdc backup schedule -m hostinger');
    expect(warned()).toContain('--proxy');
    expect(warned()).not.toContain('config that owns it');
    expect(mocks.acquireRemoteRenet).not.toHaveBeenCalled();
    expect(applied()).toBeUndefined();
  });

  it('never removes the units of a datastore the slice does not carry', async () => {
    machineHolds(WK_BENCH_ORIGIN, ['nightly', 'nightly.ds.pool', 'nightly.ds.pool.verify.alert']);
    const doc = sliceDocument({ mail: family({ latest: MAIL }) }, { include: ['mail'] });
    await expect(afterChange(doc)).resolves.toBe(false);
    expect(mocks.warn).toHaveBeenCalledOnce();
    expect(warned()).toContain('the datastore pool');
    expect(mocks.acquireRemoteRenet).not.toHaveBeenCalled();
    expect(applied()).toBeUndefined();
  });
});

/** `mail` with one fork of it, as `repo fork` records it. */
const mailWithFork = {
  ...family({ latest: MAIL }),
  tags: {
    latest: { repositoryGuid: MAIL },
    trial: { repositoryGuid: MAIL_FORK, grandGuid: MAIL, parentGuid: MAIL },
  },
};

describe('a schedule for every original, through the hosted executor', () => {
  it('a fork moves its unit, which the slice cannot render: the command to run is named', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    await expect(afterChange(sliceDocument({ mail: mailWithFork }))).resolves.toBe(false);
    expect(mocks.warn).toHaveBeenCalledOnce();
    expect(warned()).toContain('rdc backup schedule -m hostinger');
    expect(applied()).toBeUndefined();
  });

  it('a fork is not passed over when the strategy names an app that the slice lacks', async () => {
    const doc = sliceDocument({ mail: mailWithFork }, { exclude: ['gitlab'] });
    const moves = () => repoChangeMovesSchedule('hostinger', DRILL);
    await expect(onSlice(doc, [], moves)).resolves.toBe(true);
    await expect(afterChange(doc)).resolves.toBe(false);
    expect(warned()).toContain('also needs the list of all apps.');
  });

  it('a fork that became the original of its app is still excluded there, so the command is named', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    // `shop` was deleted through the hosted service, and `shop:test` is what is left.
    const left = { repositoryGuid: MAIL_FORK, grandGuid: MAIL, parentGuid: MAIL };
    const shop = { ...family({}), grand: 'test', tags: { test: left } };
    await expect(afterChange(sliceDocument({ shop }))).resolves.toBe(false);
    expect(warned()).toContain('rdc backup schedule -m hostinger');
  });

  it('a new original is covered by the unit that is there, so nothing is said', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    await expect(afterChange(sliceDocument({ drill: family({ latest: DRILL }) }))).resolves.toBe(
      false
    );
    expect(warned()).toBe('');
  });

  it('is never rendered from a slice beside a strategy that names its repositories', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const doc = sliceDocument({ mail: family({ latest: MAIL }) }, { include: ['mail'] });
    const resources = doc.resources as NonNullable<RdcConfig['resources']>;
    Object.assign(resources.backupStrategies ?? {}, {
      wide: {
        schedule: '0 5 * * *',
        destinations: [{ kind: 'hosted-service', name: 'other' }],
      },
    });
    Object.assign(resources.machines?.hostinger ?? {}, { backupStrategies: ['nightly', 'wide'] });
    await expect(afterChange(doc, ['/backupStrategies/wide'])).resolves.toBe(false);
    expect(warned()).toContain('the list of all apps');
    expect(applied()).toBeUndefined();
  });
});

describe('backup status through the hosted executor', () => {
  const check = (doc: RdcConfig, named: string[] = []) =>
    onSlice(doc, named, () => warnWhenExclusionsUnchecked('hostinger'));

  it('says that the exclusions were not checked when the slice lacks repositories', async () => {
    await check(sliceDocument({}));
    await check(sliceDocument({}, { include: ['mail'] }));
    expect(mocks.warn).toHaveBeenCalledTimes(2);
    expect(warned()).toMatch(/Not checked.*rdc backup status -m hostinger/);
    expect(mocks.exec).not.toHaveBeenCalled();
  });

  it('is silent when the slice carries what the units name, and on a computer', async () => {
    await check(sliceDocument({ mail: family({ latest: MAIL }) }, { include: ['mail'] }));
    mocks.config.current = sliceDocument({});
    await warnWhenExclusionsUnchecked('hostinger');
    expect(warned()).toBe('');
  });
});

describe('the first automatic re-render of a schedule that rdc 4.0.1 made', () => {
  /** A run on a whole config, as on a computer. */
  const onLaptop = (
    strategy: Record<string, unknown> = {},
    repositories: Record<string, unknown> = { mail: mailWithFork }
  ) => {
    mocks.config.current = sliceDocument(repositories, strategy);
    return reconcileSchedulesAfterRepoChange('hostinger');
  };
  const lines = () =>
    warned()
      .split('\n')
      .filter((line) => line.includes('backed up until now'));

  it('says in one line which forks leave the backup, and the command that keeps them', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    await expect(onLaptop()).resolves.toBe(true);
    expect(applied()).toContain(`--exclude-repo ${MAIL_FORK}`);
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toContain('mail:trial');
    expect(lines()[0]).toContain('rdc backup strategy set nightly --include-forks');
    expect(lines()[0]).toContain('rdc backup schedule -m hostinger');
  });

  it('a list that named the family backed up its forks too', async () => {
    machineHolds(
      WK_BENCH_ORIGIN,
      ['nightly'],
      `${OLD_WIDE.replace(' --parallelism', ` --repo ${MAIL} --repo ${MAIL_FORK} --parallelism`)}`
    );
    await expect(onLaptop({ include: ['mail'] })).resolves.toBe(true);
    expect(lines()).toHaveLength(1);
  });

  it('is silent once the units leave the fork out, and for a strategy that takes forks', async () => {
    machineHolds(WK_BENCH_ORIGIN, ['nightly'], `${OLD_WIDE} --exclude-repo ${MAIL_FORK}`);
    await onLaptop();
    expect(lines()).toEqual([]);
    machineHolds(WK_BENCH_ORIGIN);
    await onLaptop({ includeForks: true });
    expect(lines()).toEqual([]);
  });

  it('is silent about the fork that this run has just made: it had no backup to lose', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const NEW = 'aaaaaaaa-0000-4000-8000-000000000003';
    const fork = { repositoryGuid: NEW, grandGuid: MAIL, parentGuid: MAIL };
    const mail = { ...mailWithFork, tags: { ...mailWithFork.tags, fresh: fork } };
    mocks.config.current = sliceDocument({ mail });
    expect(await repoChangeMovesSchedule('hostinger', NEW)).toBe(true);
    await onLaptop({}, { mail });
    // The older fork had one, so it is named.
    expect(lines()).toEqual([expect.stringMatching(/until now: mail:trial \([^,)]+\)\./)]);
  });

  it('does not write when the units cannot be read, and says so', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const answer = mocks.exec.getMockImplementation() as (...args: unknown[]) => Promise<number>;
    mocks.exec.mockImplementation((cmd: string, ...rest: unknown[]) =>
      cmd.includes('grep -H') ? Promise.reject(new Error('lost')) : answer(cmd, ...rest)
    );
    await expect(onLaptop()).resolves.toBe(false);
    expect(applied()).toBeUndefined();
    expect(warned()).toContain('was not re-rendered');
  });
});

describe('an explicit backup schedule', () => {
  const deploy = (
    deployed: string,
    units = ['nightly'],
    strategy: Record<string, unknown> = {}
  ) => {
    machineHolds(WK_BENCH_ORIGIN, units, deployed);
    mocks.config.current = sliceDocument({ mail: mailWithFork }, strategy);
    return pushBackupSchedule('hostinger');
  };

  it('warns of the forks that were backed up until now, by name and GUID, before it writes', async () => {
    mocks.runCommandJob.mockImplementation(() => {
      expect(warned()).toContain(`mail:trial (${MAIL_FORK})`);
      return Promise.resolve({ kind: 'finished', result: { success: true } });
    });
    await expect(deploy(OLD_WIDE)).resolves.toBe('applied');
    expect(warned()).toContain('backed up until now');
    expect(warned()).toContain('another config');
  });

  it('warns of the first exclusion on a machine that had no timer, and not of the next one', async () => {
    await deploy('', []);
    expect(warned()).toContain(`mail:trial (${MAIL_FORK})`);
    expect(warned()).toContain('another config');
    expect(warned()).not.toContain('backed up until now');
    mocks.warn.mockClear();
    await deploy(`${OLD_WIDE} --exclude-repo ${MAIL_FORK}`);
    expect(warned()).not.toContain('another config');
  });

  it('a list excludes nobody, so nothing is said', async () => {
    await deploy('', [], { include: ['mail'] });
    expect(warned()).not.toContain('another config');
  });

  it('a read that breaks off is no machine without timers: nothing is written', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const answer = mocks.exec.getMockImplementation() as (...args: unknown[]) => Promise<number>;
    mocks.exec.mockImplementation((cmd: string, ...rest: unknown[]) =>
      cmd.includes('grep -H') ? Promise.resolve(1) : answer(cmd, ...rest)
    );
    mocks.config.current = sliceDocument({ mail: mailWithFork });
    await expect(pushBackupSchedule('hostinger')).rejects.toThrow(/timers on hostinger/);
    expect(applied()).toBeUndefined();
  });
});

describe('backup schedule through the hosted executor', () => {
  it('refuses a slice without the repositories the strategy names, before the machine is touched', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const doc = sliceDocument({}, { include: ['mail:latest'] });
    await expect(onSlice(doc, [], () => pushBackupSchedule('hostinger'))).rejects.toThrow(
      'also needs mail.'
    );
    expect(mocks.exec).not.toHaveBeenCalled();
    expect(applied()).toBeUndefined();
  });

  it('refuses a slice that holds no repository, whatever the strategy names', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    await expect(
      onSlice(sliceDocument({}), [], () => pushBackupSchedule('hostinger'))
    ).rejects.toThrow('also needs the list of all apps.');
    expect(mocks.acquireRemoteRenet).not.toHaveBeenCalled();
  });

  it('a repository the config itself lacks is reported as that, not as missing from the slice', async () => {
    machineHolds(WK_BENCH_ORIGIN);
    const doc = sliceDocument({ mail: family({ latest: MAIL }) }, { include: ['mail', 'gone'] });
    await expect(
      onSlice(doc, ['/repositories/gone'], () => pushBackupSchedule('hostinger'))
    ).rejects.toThrow('which is not in the config');
  });
});
