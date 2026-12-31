/**
 * `repo migrate` must declare the datastore its repo actually lives on (#74).
 *
 * renet resolves a repo's datastore from the MACHINE VAULT, never from the params
 * bag, so an execution that declares nothing runs against the machine's default
 * docker datastore. Migrate declared nothing on ANY of its five legs, so migrating
 * a repo out of a named datastore died on the first one:
 *
 *   Execution failed: stat /mnt/rediacc/repositories/<guid>: no such file or directory
 *
 * caught live by `./run.sh drill license --legs b` on 2026-08-04. These assertions
 * read the ExecuteOptions the command produced, not its output: a check on the
 * message would have passed against the broken build too.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockGetRepository = vi.hoisted(() => vi.fn());
const mockGetCurrent = vi.hoisted(() => vi.fn());
const mockGetLocalConfig = vi.hoisted(() => vi.fn());
const mockSetRepositoryPlacement = vi.hoisted(() => vi.fn());

vi.mock('../../services/config/network-id-discovery.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/config/network-id-discovery.js')>()),
  ensureRepositoryNetworkId: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: mockGetRepository,
    getCurrent: mockGetCurrent,
    getLocalConfig: mockGetLocalConfig,
    setRepositoryPlacement: mockSetRepositoryPlacement,
    forgetMovedFrom: () => Promise.resolve(),
    listArchivedRepositories: () => Promise.resolve([]),
    listRepositories: () => Promise.resolve([]),
    setArchivedAside: vi.fn().mockResolvedValue(undefined),
  },
}));

const mockExecute = vi.hoisted(() => vi.fn());
const mockBackground = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mockExecute }),
  isBackgroundRequested: mockBackground,
}));

vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../services/repo-migrate-license.js', () => ({
  assertTargetTakesRepo: vi.fn().mockResolvedValue(undefined),
  ensureTargetRepoLicense: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../repo-batch-utils.js', () => ({
  postRepoUpTasks: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../repo-list-parser.js', () => ({
  parseRepositoryListOutput: () => [],
}));

vi.mock('../repo-backup.js', () => ({
  autoProvisionTarget: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn().mockResolvedValue(undefined),
  CMD: { REPO_PUSH: 'repo push' },
}));

vi.mock('../../utils/remote-resolve.js', () => ({
  resolveRemoteName: (name: string) => Promise.resolve({ type: 'machine', name }),
}));

vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: (ref: string) =>
    Promise.resolve({
      name: 'app',
      repoKey: ref,
      machineName: 'src-machine',
      tag: ref.includes(':') ? ref.split(':')[1] : 'latest',
    }),
}));

vi.mock('../../utils/spinner.js', () => ({
  withSpinner: <T>(_label: string, fn: () => Promise<T>) => fn(),
}));

vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn() },
}));

const { MovingMachines } = await import('./moving-machines.js');
const { migrateRepo } = await import('../repo-migrate.js');

const NAMED_MOUNT = '/mnt/rediacc-ds/tier1';

const GUIDS: Record<string, string> = {
  app: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  'app:qa': 'g-qa',
  'app:dev': 'g-dev',
};

interface Call {
  functionName: string;
  machineName: string;
  datastore?: string;
  params?: { repository?: string; firstCopyOnly?: boolean };
}

/** Every ExecuteOptions the command produced, in call order. */
function calls(): Call[] {
  return mockExecute.mock.calls.map((c) => c[0]);
}

function callFor(functionName: string, machineName?: string) {
  return calls().find(
    (c) => c.functionName === functionName && (!machineName || c.machineName === machineName)
  );
}

/** A config placing the `app` family on the named datastore `tier1`. */
function placeOnNamedDatastore(): void {
  mockGetCurrent.mockResolvedValue({
    resources: {
      repositories: {
        app: { grand: 'latest', tags: { latest: {} }, placement: { datastore: 'tier1' } },
      },
    },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockGetRepository.mockImplementation((key: string) =>
    Promise.resolve({ repositoryGuid: GUIDS[key], tag: 'latest', networkId: 100 })
  );
  mockGetLocalConfig.mockResolvedValue({
    machines: { 'src-machine': { ip: '10.0.0.1' }, 'dst-machine': { ip: '10.0.0.2' } },
  });
  mockSetRepositoryPlacement.mockResolvedValue(undefined);
  const machines = new MovingMachines('src-machine', (name) => GUIDS[name] ?? name);
  mockExecute.mockImplementation((call: Call) =>
    Promise.resolve({
      success: true,
      stdout: machines.answer(call) ?? '',
      allSteps: [],
      // The source job (PLAN-detached-jobs J4) ends with the cutover marker the placement rewrite waits on.
      steps:
        call.functionName === 'repository_migrate'
          ? [{ name: 'cutover_complete', duration_ms: 1 }]
          : [],
    })
  );
  mockGetCurrent.mockResolvedValue({
    resources: { repositories: { app: { grand: 'latest', tags: { latest: {} } } } },
  });
});

describe('repo migrate — source datastore declaration (#74)', () => {
  it('declares the named datastore on the SOURCE job', async () => {
    placeOnNamedDatastore();

    await migrateRepo('app', { to: 'dst-machine', skipDns: true, yes: true });

    // The push, the stop, the delta push and the unmount all run inside the one repository_migrate job on the source.
    const jobs = calls().filter((c) => c.functionName === 'repository_migrate');
    expect(jobs).toHaveLength(1);
    expect(jobs[0].machineName).toBe('src-machine');
    expect(jobs[0].datastore).toBe(NAMED_MOUNT);
    expect(calls().filter((c) => c.functionName === 'backup_push')).toHaveLength(0);
  });

  it('leaves the TARGET-side start on the machine default', async () => {
    placeOnNamedDatastore();

    await migrateRepo('app', { to: 'dst-machine', skipDns: true, yes: true });

    // The push lands the image in the target's DEFAULT datastore, and placement is
    // rewritten to `{machine: to}` to match, so naming the source's mount here would
    // point renet at a path that does not exist on the target.
    const up = callFor('repository_up', 'dst-machine');
    expect(up).toBeDefined();
    expect(up?.datastore).toBeUndefined();
  });

  it('tells the source in the SOURCE datastore, after placement moved', async () => {
    placeOnNamedDatastore();
    // The config has the new place by then, so a derivation done at that time would look for the disk on the wrong mount.
    mockSetRepositoryPlacement.mockImplementation(() => {
      mockGetCurrent.mockResolvedValue({
        resources: {
          repositories: {
            app: { grand: 'latest', tags: { latest: {} }, placement: { machine: 'dst-machine' } },
          },
        },
      });
      return Promise.resolve();
    });

    await migrateRepo('app', { to: 'dst-machine', skipDns: true, yes: true });

    const told = callFor('repository_move_confirm');
    expect(told?.machineName).toBe('src-machine');
    expect(told?.datastore).toBe(NAMED_MOUNT);
  });

  it('declares nothing when the repo lives on the machine default', async () => {
    await migrateRepo('app', { to: 'dst-machine', skipDns: true, yes: true });

    expect(calls().length).toBeGreaterThan(0);
    for (const call of calls()) {
      expect(call.datastore).toBeUndefined();
    }
  });
});

/** A grand with two forks, one of them a fork of the other: the family the loop moves together. */
function familyConfig(): void {
  mockGetCurrent.mockResolvedValue({
    resources: {
      repositories: {
        app: {
          grand: 'latest',
          tags: {
            latest: { repositoryGuid: GUIDS.app },
            qa: { repositoryGuid: 'g-qa', parentGuid: GUIDS.app, grandGuid: GUIDS.app },
            dev: { repositoryGuid: 'g-dev', parentGuid: 'g-qa', grandGuid: GUIDS.app },
          },
        },
      },
    },
  });
}

describe('repo migrate: a family with forks (PLAN-family-loop-migrate F2)', () => {
  beforeEach(() => {
    mockBackground.mockReturnValue(false);
    familyConfig();
  });

  it('copies every member first and then moves each, a fork of a fork after its parent', async () => {
    await migrateRepo('app', { to: 'dst-machine', skipDns: true, yes: true });

    const order = calls()
      .filter((c) => /_(migrate|up)$/.test(c.functionName))
      .map(
        (c) => `${c.functionName}${c.params?.firstCopyOnly ? ' first' : ''} ${c.params?.repository}`
      );
    const names = ['app', 'app:qa', 'app:dev'];
    expect(order).toEqual([
      ...names.map((name) => `repository_migrate first ${name}`),
      ...names.flatMap((name) => [`repository_migrate ${name}`, `repository_up ${name}`]),
    ]);
    // A copy with a push would leave a live one on the target.
    expect(callFor('backup_push')).toBeUndefined();
  });

  it('refuses --background for a family with forks before any transfer', async () => {
    mockBackground.mockReturnValue(true);

    await expect(
      migrateRepo('app', { to: 'dst-machine', skipDns: true, yes: true })
    ).rejects.toThrow(/familyBackground/);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('still refuses a fork ref', async () => {
    await expect(migrateRepo('app:qa', { to: 'dst-machine' })).rejects.toThrow(/forkRefError/);
    expect(mockExecute).not.toHaveBeenCalled();
  });
});
