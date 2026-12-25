/**
 * After a deploy rdc tells the account server which forks left the schedule on purpose. The error that must never
 * happen is an original whose backup is no longer expected, so what the timers really hold decides, not the plan.
 *
 * Real here: the unit renderer, the fork rule, the reading of the timers. Faked: SSH, the job, the account server.
 */
import { WK_BENCH_ORIGIN, WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  exec: vi.fn(),
  runCommandJob: vi.fn(),
  fetch: vi.fn(),
  warn: vi.fn(),
  config: { current: undefined as unknown },
}));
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

const MAIL = 'aaaaaaaa-0000-4000-8000-000000000001';
const TRIAL = 'aaaaaaaa-0000-4000-8000-000000000002';
const RESTORED = 'aaaaaaaa-0000-4000-8000-000000000003';
const CODE = 'c'.repeat(64);
const DUE = '2026-12-20T03:00:00.000Z';
const STATUS = '/account/api/v1/backups/status';
const EXPECTATIONS = '/account/api/v1/backups/expectations';

const forkOf = (repositoryGuid: string) => ({
  ...{ repositoryGuid, grandGuid: MAIL, parentGuid: MAIL },
});
const family = (tags: object, grand = 'latest') => ({
  ...{ placement: { machine: 'web' }, grand, tags },
});
const withFork = { mail: family({ latest: { repositoryGuid: MAIL }, trial: forkOf(TRIAL) }) };

function useConfig(repositories: object = withFork, strategy: object = {}, codes = true): void {
  mocks.config.current = {
    ...{ schemaVersion: 3, id: 'c1', version: 1 },
    resources: {
      machines: { web: { ip: '192.0.2.10', user: 'ops', backupStrategies: ['nightly'] } },
      repositories,
      backupStrategies: {
        nightly: {
          schedule: '0 3 * * *',
          destinations: [{ kind: 'hosted-service', name: 'store' }],
          ...strategy,
        },
      },
    },
    state: codes ? { machines: { web: { machineCode: CODE } } } : {},
  };
}

/** The snapshot command the machine runs. An applied job replaces it, unless `stuck`. */
let onMachine = '';
let stuck = false;

const stream = (repositoryGuid: string, over: object = {}) => ({
  ...{ repositoryGuid, machineId: CODE, storeId: 'home', lineageGuid: MAIL, replaced: false },
  ...{ nextExpectedAt: DUE, lastRunAt: DUE, lastRunStatus: 'stored' },
  ...over,
});
const ENDED = { nextExpectedAt: null, lastRunStatus: null };

/** What the account server lists, and what it says to the report. */
function server(streams: object[], answer: () => Promise<unknown> = () => Promise.resolve({})) {
  mocks.fetch.mockImplementation((path: string) =>
    path === STATUS ? Promise.resolve({ streams }) : answer()
  );
}
interface Told {
  machineId: string;
  scheduled: { repositoryGuid: string; storeIds: string[]; nextExpectedAt: string }[];
  ended: object[];
}
const told = (): Told | undefined =>
  mocks.fetch.mock.calls.find(([path]) => path === EXPECTATIONS)?.[1].body as Told | undefined;
const warned = (): string[] => mocks.warn.mock.calls.map(([text]) => String(text));
const aboutServer = () => warned().filter((line) => line.includes('account server'));

beforeEach(() => {
  vi.clearAllMocks();
  useConfig();
  onMachine = `/r/renet backup snapshot --datastore ${WK_DATASTORE_PATH} --parallelism 2`;
  stuck = false;
  mocks.exec.mockImplementation((cmd: string, io?: { onStdout?: (data: Buffer) => void }) => {
    const answer = (text: string) => io?.onStdout?.(Buffer.from(text));
    const unit = '/etc/systemd/system/rediacc-backup-nightly.service';
    if (cmd.includes('grep -ho')) answer(`--expect-account-server ${WK_BENCH_ORIGIN}\n`);
    if (cmd.includes('grep -H')) answer(`${unit}:ExecStart=${onMachine}\nread-to-the-end\n`);
    if (cmd === 'nproc') answer('8\n');
    if (cmd.includes('backup snapshot --help')) answer('--expect-account-server string\n');
    return Promise.resolve(0);
  });
  mocks.runCommandJob.mockImplementation(
    (_verb: string, options: { commandKind: { payload: string } }) => {
      const { files } = JSON.parse(options.commandKind.payload) as {
        files: { name: string; kind: string; content: string }[];
      };
      const service = files.find(({ name, kind }) => name === 'nightly' && kind === 'service');
      const command = service?.content.split('\n').find((l) => l.includes(' backup snapshot '));
      if (!stuck && command) onMachine = command;
      return Promise.resolve({ kind: 'finished', result: { success: true } });
    }
  );
});

describe('a fork that left the schedule', () => {
  it('is named by repository, machine and store, with what the schedule covers', async () => {
    server([stream(MAIL), stream(TRIAL), stream(TRIAL, { storeId: 'second' })]);
    await expect(pushBackupSchedule('web')).resolves.toBe('applied');
    const end = { repositoryGuid: TRIAL, nextExpectedAt: DUE };
    expect(told()).toMatchObject({
      machineId: CODE,
      scheduled: [{ repositoryGuid: MAIL, storeIds: ['home'] }],
      ended: [
        { ...end, storeId: 'home' },
        { ...end, storeId: 'second' },
      ],
    });
    expect(told()?.scheduled).toHaveLength(1);
    expect(aboutServer()).toEqual([]);
  });

  it('is not named while the timers still back it up, whatever the plan was', async () => {
    stuck = true;
    server([stream(TRIAL)]);
    await pushBackupSchedule('web');
    expect(told()).toBeUndefined();
  });

  it('is not named when the timers cannot be read after the deploy, and that is said', async () => {
    server([stream(TRIAL)]);
    const read = mocks.exec.getMockImplementation() as (...args: unknown[]) => Promise<number>;
    let reads = 0;
    mocks.exec.mockImplementation((cmd: string, ...rest: unknown[]) =>
      cmd.includes('grep -H') && ++reads > 1 ? Promise.resolve(255) : read(cmd, ...rest)
    );
    await expect(pushBackupSchedule('web')).resolves.toBe('applied');
    expect(told()).toBeUndefined();
    expect(aboutServer()).toHaveLength(1);
  });

  it('says nothing to the server in a dry run, after a failed job and for a ticket', async () => {
    server([stream(TRIAL)]);
    await pushBackupSchedule('web', { dryRun: true });
    mocks.runCommandJob.mockResolvedValue({ kind: 'finished', result: { success: false } });
    await expect(pushBackupSchedule('web')).rejects.toThrow();
    mocks.runCommandJob.mockResolvedValue({ kind: 'pending' });
    await expect(pushBackupSchedule('web')).resolves.toBe('pending');
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
});

describe('an original', () => {
  it('that stopped, a restored app and a stream of another machine are never named', async () => {
    const restored = { shop: family({ latest: forkOf(RESTORED) }) };
    useConfig({ ...withFork, ...restored });
    server([
      ...[stream(MAIL), stream(RESTORED), stream('aaaaaaaa-0000-4000-8000-00000000ffff')],
      stream(TRIAL, { machineId: 'd'.repeat(64) }),
      stream(TRIAL, { replaced: true }),
    ]);
    await pushBackupSchedule('web');
    expect(told()).toBeUndefined();
  });

  it('that was a fork is expected again with the deploy that covers it', async () => {
    useConfig({ mail: family({ trial: forkOf(TRIAL) }, 'trial') });
    server([stream(TRIAL, ENDED)]);
    const before = Date.now();
    await pushBackupSchedule('web');
    expect(told()).toMatchObject({ ended: [], scheduled: [{ repositoryGuid: TRIAL }] });
    const due = Date.parse(told()?.scheduled[0].nextExpectedAt ?? '') - before;
    expect(due).toBeGreaterThanOrEqual(24 * 3_600_000);
    expect(due).toBeLessThan(25 * 3_600_000);
  });

  it('so is a fork that is included again', async () => {
    useConfig(withFork, { includeForks: true });
    server([stream(MAIL), stream(TRIAL, ENDED)]);
    await pushBackupSchedule('web');
    expect(told()?.ended).toEqual([]);
    expect(
      told()
        ?.scheduled.map((s) => s.repositoryGuid)
        .sort()
    ).toEqual([MAIL, TRIAL]);
  });
});

describe('a report that does not arrive', () => {
  const failure = (status: number, code?: string) => () =>
    Promise.reject(Object.assign(new Error('Not Found'), { status, code }));

  it('an older server: the schedule is deployed, with one plain warning', async () => {
    server([stream(TRIAL)], failure(404));
    await expect(pushBackupSchedule('web')).resolves.toBe('applied');
    expect(aboutServer()).toHaveLength(1);
    expect(aboutServer()[0]).toContain('mail:trial');
    expect(aboutServer()[0]).toContain('older than this rdc');
  });

  it('a refusal is given with its reason', async () => {
    server([stream(TRIAL)], failure(404, 'BACKUP_EXPECTATION_UNKNOWN'));
    await pushBackupSchedule('web');
    expect(aboutServer()).toHaveLength(1);
    expect(aboutServer()[0]).toContain('Not Found');
    expect(aboutServer()[0]).not.toContain('older than this rdc');
  });

  it('a config without the code of the machine asks nobody, and says so when a fork is out', async () => {
    useConfig(withFork, {}, false);
    await pushBackupSchedule('web');
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(aboutServer()).toHaveLength(1);
  });
});
