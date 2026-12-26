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

vi.mock('../repo-push-stats.js', () => ({
  extractPushResult: () => undefined,
}));

vi.mock('../repo-backup.js', () => ({
  autoProvisionTarget: vi.fn().mockResolvedValue(undefined),
  // Mirrors the real mapping of the options (repo-backup.ts applyPushFlags: force becomes override).
  buildPushParams: (
    repo: string,
    guid: string,
    type: string,
    to: string,
    options: { force?: boolean } = {}
  ) => ({
    params: {
      repository: repo,
      dest: guid,
      destinationType: type,
      to,
      ...(options.force ? { override: true } : {}),
    },
    dest: guid,
  }),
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

const { migrateRepo } = await import('../repo-migrate.js');

const NAMED_MOUNT = '/mnt/rediacc-ds/tier1';

/** Every ExecuteOptions the command produced, in call order. */
function calls(): { functionName: string; machineName: string; datastore?: string }[] {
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
  mockGetRepository.mockResolvedValue({
    repositoryGuid: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    tag: 'latest',
    networkId: 100,
  });
  mockGetLocalConfig.mockResolvedValue({
    machines: { 'src-machine': { ip: '10.0.0.1' }, 'dst-machine': { ip: '10.0.0.2' } },
  });
  mockSetRepositoryPlacement.mockResolvedValue(undefined);
  mockExecute.mockImplementation((options: { functionName: string }) =>
    Promise.resolve({
      success: true,
      stdout: '',
      allSteps: [],
      // The source job (PLAN-detached-jobs J4) ends with the cutover marker the placement rewrite waits on.
      steps:
        options.functionName === 'repository_migrate'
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

    await migrateRepo('app', { to: 'dst-machine', skipDns: true });

    // The push, the stop, the delta push and the unmount all run inside the one repository_migrate job on the source.
    const jobs = calls().filter((c) => c.functionName === 'repository_migrate');
    expect(jobs).toHaveLength(1);
    expect(jobs[0].machineName).toBe('src-machine');
    expect(jobs[0].datastore).toBe(NAMED_MOUNT);
    expect(calls().filter((c) => c.functionName === 'backup_push')).toHaveLength(0);
  });

  it('leaves the TARGET-side start on the machine default', async () => {
    placeOnNamedDatastore();

    await migrateRepo('app', { to: 'dst-machine', skipDns: true });

    // The push lands the image in the target's DEFAULT datastore, and placement is
    // rewritten to `{machine: to}` to match, so naming the source's mount here would
    // point renet at a path that does not exist on the target.
    const up = callFor('repository_up', 'dst-machine');
    expect(up).toBeDefined();
    expect(up?.datastore).toBeUndefined();
  });

  it('deletes the source image from the SOURCE datastore, after placement moved', async () => {
    placeOnNamedDatastore();
    // finalizeCutover rewrites placement BEFORE phase 3, so a derivation done at delete time would answer for the target and hunt the image on the wrong mount.
    mockSetRepositoryPlacement.mockImplementation(() => {
      mockGetCurrent.mockResolvedValue({
        resources: {
          repositories: {
            app: { grand: 'latest', tags: { latest: {} }, placement: { machine: 'dst-machine' } },
          },
        },
      });
      // Stays thenable to match the mockResolvedValue baseline set in beforeEach.
      return Promise.resolve();
    });

    await migrateRepo('app', { to: 'dst-machine', skipDns: true });

    const del = callFor('repository_delete');
    expect(del).toBeDefined();
    expect(del?.machineName).toBe('src-machine');
    expect(del?.datastore).toBe(NAMED_MOUNT);
  });

  it('declares nothing when the repo lives on the machine default', async () => {
    await migrateRepo('app', { to: 'dst-machine', skipDns: true });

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
            latest: { repositoryGuid: 'g-grand' },
            qa: { repositoryGuid: 'g-qa', parentGuid: 'g-grand', grandGuid: 'g-grand' },
            dev: { repositoryGuid: 'g-dev', parentGuid: 'g-qa', grandGuid: 'g-grand' },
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

  it('pre-seeds every member, migrates each in family order, and flips placement once', async () => {
    await migrateRepo('app', { to: 'dst-machine', skipDns: true });

    const pushes = calls().filter((c) => c.functionName === 'backup_push');
    expect(
      pushes.map((c) => (c as { params?: { repository: string } }).params?.repository)
    ).toEqual(['app', 'app:qa', 'app:dev']);
    const jobs = calls().filter((c) => c.functionName === 'repository_migrate');
    expect(jobs.map((c) => (c as { params?: { repository: string } }).params?.repository)).toEqual([
      'app',
      'app:qa',
      'app:dev',
    ]);
    expect(mockSetRepositoryPlacement).toHaveBeenCalledTimes(1);
    expect(mockSetRepositoryPlacement).toHaveBeenCalledWith('app', { machine: 'dst-machine' });
  });

  it('pre-seeds with override, so a re-run replaces the copies an interrupted run left on the target', async () => {
    await migrateRepo('app', { to: 'dst-machine', skipDns: true });

    // renet refuses a seeded push onto an existing image unless it is forced (backup_push.go "fork repository already exists on target"), and a killed family migrate leaves every pass-1 copy on the target: without override the re-run that is meant to resume fails on the first fork (vm:check suite 23c test 3, 2026-12-05).
    const pushes = calls().filter((c) => c.functionName === 'backup_push');
    expect(pushes).toHaveLength(3);
    for (const push of pushes) {
      expect((push as { params?: { override?: boolean } }).params?.override).toBe(true);
    }
  });

  it('says it when a copy on the target was put aside for a member', async () => {
    const { outputService } = await import('../../services/core/output.js');
    const before = mockExecute.getMockImplementation();
    mockExecute.mockImplementation(async (call: { functionName: string }) => {
      const result = (await before?.(call)) ?? { success: true, exitCode: 0, durationMs: 1 };
      const line = JSON.stringify({ push_result: { putAside: { name: 'x' } } });
      return call.functionName === 'backup_push' ? { ...result, stdout: line } : result;
    });
    await migrateRepo('app', { to: 'dst-machine', skipDns: true });
    if (before) mockExecute.mockImplementation(before);
    const said = vi.mocked(outputService.warn).mock.calls.map(([line]) => line);
    for (const member of ['app', 'app:qa', 'app:dev']) {
      expect(said).toContainEqual(
        expect.stringMatching(new RegExp(`putAside.*"repo":"${member}","machine":"dst-machine"`))
      );
    }
  });

  it('starts every member on the target before deleting any source image', async () => {
    await migrateRepo('app', { to: 'dst-machine', skipDns: true });

    const order = calls()
      .map((c) => c.functionName)
      .filter((f) => f === 'repository_up' || f === 'repository_delete');
    expect(order).toEqual([
      'repository_up',
      'repository_up',
      'repository_up',
      'repository_delete',
      'repository_delete',
      'repository_delete',
    ]);
  });

  it('refuses --background for a family with forks before any transfer', async () => {
    mockBackground.mockReturnValue(true);

    await expect(migrateRepo('app', { to: 'dst-machine', skipDns: true })).rejects.toThrow(
      /familyBackground/
    );
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('still refuses a fork ref', async () => {
    await expect(migrateRepo('app:qa', { to: 'dst-machine' })).rejects.toThrow(/forkRefError/);
    expect(mockExecute).not.toHaveBeenCalled();
  });
});
