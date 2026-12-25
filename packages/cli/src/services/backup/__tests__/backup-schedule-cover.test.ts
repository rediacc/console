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

/** The strategies bound to the machine, and what else the config holds. */
function useConfig(strategies: Record<string, object>, resources: object = {}): void {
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
/** The scope of each unit's snapshot command, or undefined when the machine cannot be read. */
let deployed: Record<string, string> | undefined;

const deploy = (options: object = {}) => pushBackupSchedule('web', options);
const warned = (): string => mocks.warn.mock.calls.map(([text]) => String(text)).join('\n');
const LOST = /ends the scheduled backup/;

const snapshots = (): string =>
  Object.entries(deployed ?? {})
    .map(([unit, scope]) => {
      const command = `/r/renet backup snapshot --datastore ${WK_DATASTORE_PATH} ${scope}`;
      return `/etc/systemd/system/rediacc-backup-${unit}.service:ExecStart=${command}\n`;
    })
    .join('');
/** What the machine answers to a command with this part in it. */
const REPLIES: [string, () => string][] = [
  ['grep -ho', () => `--expect-account-server ${WK_BENCH_ORIGIN}\n`],
  ['grep -H', () => `${snapshots()}read-to-the-end\n`],
  ['nproc', () => '8\n'],
  ['backup snapshot --help', () => '--expect-account-server string\n'],
];

beforeEach(() => {
  vi.clearAllMocks();
  mocks.agent = true;
  mocks.fetch.mockResolvedValue({ streams: [] });
  mocks.runCommandJob.mockResolvedValue({ kind: 'finished', result: { success: true } });
  deployed = { mail: list(MAIL), shop: list(SHOP) };
  mocks.exec.mockImplementation((cmd: string, io?: { onStdout?: (data: Buffer) => void }) => {
    if (cmd.includes('grep -H') && !deployed) return Promise.resolve(255);
    const reply = REPLIES.find(([part]) => cmd.includes(part))?.[1]();
    if (reply !== undefined) io?.onStdout?.(Buffer.from(reply));
    return Promise.resolve(0);
  });
});

/** An agent is refused, with the original and the command, before anything is written. */
async function expectRefused(name: string, options: object = {}): Promise<void> {
  const error = await deploy(options).then(
    () => 'deployed',
    (e: Error) => e.message
  );
  expect(error).toMatch(LOST);
  expect(error).toContain(name);
  expect(error).toContain('rdc backup schedule -m web');
  expect(mocks.runCommandJob).not.toHaveBeenCalled();
}

describe('an original loses its last scheduled backup', () => {
  it('its strategy is unbound or disabled while another one stays: an agent may not', async () => {
    useConfig({ mail: strategy({ include: ['mail'] }) });
    await expectRefused(`shop (${SHOP})`);
    await expectRefused(`shop (${SHOP})`, { adoptOrigin: true, force: true });
    useConfig({
      mail: strategy({ include: ['mail'] }),
      shop: strategy({ include: ['shop'], enabled: false }),
    });
    await expectRefused(`shop (${SHOP})`);
  });

  it('the strategy stays and leaves it out, or has no destination that is on', async () => {
    deployed = { all: '' };
    useConfig({ all: strategy({ exclude: ['shop'] }) });
    await expectRefused(`shop (${SHOP})`);
    const off = [{ kind: 'hosted-service', name: 'off', enabled: false }];
    deployed = { mail: list(MAIL), shop: list(SHOP) };
    useConfig({
      mail: strategy({ include: ['mail'] }),
      shop: strategy({ include: ['shop'], destinations: off }),
    });
    await expectRefused(`shop (${SHOP})`);
  });

  it('a repository that this config does not know counts as an original', async () => {
    deployed = { mail: list(MAIL), theirs: list(STRANGER) };
    useConfig({ mail: strategy({ include: ['mail'] }) });
    await expectRefused(STRANGER);
    deployed = { all: '' };
    useConfig({ all: strategy({ include: ['mail', 'shop'] }) });
    await expectRefused(WK_DATASTORE_PATH);
  });

  it('timers that cannot be read count as covering everything until now', async () => {
    deployed = undefined;
    useConfig({ all: strategy({ include: ['mail:*'] }) });
    await expectRefused(`shop (${SHOP})`);
  });

  it('a person is asked nothing, and the result names it; --dry-run says it to everybody', async () => {
    useConfig({ mail: strategy({ include: ['mail'] }) });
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

describe('no original loses its backup, so an agent deploys', () => {
  const goesOn = async () => {
    await expect(deploy()).resolves.toBe('applied');
    expect(warned()).not.toMatch(LOST);
  };

  it('other times, destinations and names', async () => {
    const destinations = [{ kind: 'hosted-service', name: 'new' }];
    useConfig({
      mail: strategy({ include: ['mail'], schedule: '0 5 * * *' }),
      renamed: strategy({ include: ['shop'], destinations }),
    });
    await goesOn();
  });

  it('one strategy takes over from two', async () => {
    useConfig({ all: strategy() });
    await goesOn();
  });

  it('a fork leaves', async () => {
    deployed = { all: '', trial: list(TRIAL) };
    useConfig({ all: strategy() });
    await goesOn();
  });

  it('a repository that was deleted here, or that lives on another machine now', async () => {
    deployed = { all: list(MAIL, SHOP, DELETED) };
    const gone = { name: 'old', tag: 'latest', repositoryGuid: DELETED, deletedAt: '2026-12-24' };
    const moved = { ...repositories, shop: family({ latest: { repositoryGuid: SHOP } }, 'other') };
    useConfig(
      { all: strategy({ include: ['mail'] }) },
      { deletedRepositories: [gone], repositories: moved }
    );
    await goesOn();
  });

  it('there was no timer', async () => {
    deployed = {};
    useConfig({ mail: strategy({ include: ['mail'] }) });
    await goesOn();
  });

  it('the timers cannot be read, and the schedule covers everything', async () => {
    deployed = undefined;
    const { shop } = repositories;
    useConfig({ all: strategy() }, { repositories: { shop } });
    await goesOn();
  });
});
