/**
 * G4: every verb that changes the repository set re-renders the machine's backup schedule.
 * A fork re-renders only when it moves a unit: a strategy that names the family covers the new fork, one that
 * names exact tags does not, and the fork then touches no schedule at all.
 *
 * fork and migrate are driven for real with the hook mocked. create, delete, promote and
 * `backup restore --as` sit behind executors and prompts the unit tests cannot reach cheaply, so
 * their wiring is asserted on the source: the hook call exists and follows the config mutation.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MovingMachines } from './moving-machines.js';

// The words of a machine are for a person: who asks is said here, and not by where the test runs.
vi.mock('../../utils/ai-asking.js', async (original) => ({
  ...(await original<object>()),
  isAiAsking: () => false,
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockReconcile = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: mockReconcile,
}));

const mockGetRepository = vi.hoisted(() => vi.fn());
const mockAddRepository = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockGetCurrent = vi.hoisted(() => vi.fn());
const mockGetLocalConfig = vi.hoisted(() => vi.fn());
const mockGetBackupStrategy = vi.hoisted(() => vi.fn());
const mockSetRepositoryPlacement = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve([]),
    setArchivedAside: () => Promise.resolve(),
    listRepositories: vi.fn(() => Promise.resolve([])),
    getRepository: mockGetRepository,
    // The create's duplicate check reads the live grand; these tests drive it through getRepository.
    getLiveGrand(this: { getRepository: (n: string) => Promise<unknown> }, name: string) {
      return this.getRepository(name);
    },
    addRepository: mockAddRepository,
    allocateNetworkId: vi.fn().mockResolvedValue(99999),
    removeRepository: vi.fn(),
    getLocalMachine: vi.fn().mockResolvedValue({ ip: '127.0.0.1', user: 'root' }),
    getCurrent: mockGetCurrent,
    getLocalConfig: mockGetLocalConfig,
    getBackupStrategy: mockGetBackupStrategy,
    setRepositoryPlacement: mockSetRepositoryPlacement,
  },
}));

const mockExecute = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ success: true, stdout: '', allSteps: [], steps: [] })
);
vi.mock('../../services/executor/local-executor.js', () => ({
  localExecutorService: {
    execute: mockExecute,
    refreshIdentityFor: vi.fn().mockResolvedValue(undefined),
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  isBackgroundRequested: () => false,
  getExecutor: () => ({ execute: mockExecute }),
}));

vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: vi.fn().mockResolvedValue({
      sftp: {},
      machine: { ip: '127.0.0.1', user: 'root' },
      sshPrivateKey: 'k',
      ensure: vi.fn().mockResolvedValue({}),
      release: vi.fn(),
    }),
  },
}));

vi.mock('../../services/repo-migrate-license.js', () => ({
  assertTargetTakesRepo: vi.fn().mockResolvedValue(undefined),
  ensureTargetRepoLicense: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: vi.fn().mockResolvedValue(undefined),
  removeRepoKeyIfDeployed: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../repo-batch-utils.js', () => ({
  postRepoUpTasks: vi.fn().mockResolvedValue(undefined),
  ensureDns: vi.fn().mockResolvedValue('example.com'),
}));
vi.mock('../../utils/ssh-keygen.js', () => ({
  generateSSHKeyPair: () => ({ privateKey: 'priv', publicKey: 'pub' }),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    print: vi.fn(),
    setTimelineRendered: vi.fn(),
  },
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: vi.fn(),
}));
vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    handleError: (e: unknown) => {
      throw e;
    },
  };
});
vi.mock('../../services/config/network-id-discovery.js', async (orig) => ({
  ...(await orig<typeof import('../../services/config/network-id-discovery.js')>()),
  targetFloor: vi.fn().mockResolvedValue([]),
  ensureRepositoryNetworkId: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../repo-list-parser.js', () => ({ parseRepositoryListOutput: () => [] }));
vi.mock('../repo-push-stats.js', () => ({ extractPushResult: () => undefined }));
vi.mock('../repo-backup.js', () => ({
  autoProvisionTarget: vi.fn().mockResolvedValue(undefined),
  buildPushParams: (repo: string, guid: string, type: string, to: string) => ({
    params: { repository: repo, dest: guid, destinationType: type, to },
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
  resolveRepoRef: () =>
    Promise.resolve({ name: 'app', repoKey: 'app', machineName: 'src-machine', tag: 'latest' }),
}));
vi.mock('../../utils/spinner.js', () => ({
  withSpinner: <T>(_label: string, fn: () => Promise<T>) => fn(),
}));

const { handleForkAction } = await import('../repo-fork.js');
const { migrateRepo } = await import('../repo-migrate.js');

const PARENT = {
  repositoryGuid: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  tag: 'latest',
  credential: 'luks-pass',
  networkId: 100,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockReconcile.mockResolvedValue(undefined);
  mockExecute.mockResolvedValue({ success: true, stdout: '', allSteps: [], steps: [] });
  mockGetRepository.mockImplementation((ref: string) =>
    Promise.resolve(ref === 'app' ? PARENT : undefined)
  );
  mockGetCurrent.mockResolvedValue({
    resources: { repositories: { app: { grand: 'latest', tags: { latest: {} } } } },
  });
  mockGetLocalConfig.mockResolvedValue({
    machines: { 'src-machine': { ip: '10.0.0.1' }, 'dst-machine': { ip: '10.0.0.2' } },
  });
});

/**
 * hostinger binds `nightly`, whose include is `include`; the config reads back whatever the fork registered, as the
 * live config does, so the fork's own GUID reaches the spec resolution.
 */
function bindStrategy(include: string[]): void {
  mockGetLocalConfig.mockResolvedValue({
    machines: { hostinger: { ip: '10.0.0.3', backupStrategies: ['nightly'] } },
  });
  mockGetBackupStrategy.mockResolvedValue({
    schedule: '0 3 * * *',
    mode: 'hot',
    destinations: [],
    include,
  });
  mockGetCurrent.mockImplementation(() => {
    const tags: Record<string, { repositoryGuid: string }> = {
      latest: { repositoryGuid: PARENT.repositoryGuid },
    };
    for (const [key, value] of mockAddRepository.mock.calls as [
      string,
      { repositoryGuid: string },
    ][])
      tags[key.split(':')[1]] = { repositoryGuid: value.repositoryGuid };
    return Promise.resolve({
      resources: {
        machines: { hostinger: { ip: '10.0.0.3', user: 'root' } },
        repositories: { app: { grand: 'latest', placement: { machine: 'hostinger' }, tags } },
      },
    });
  });
}

describe('G4 wiring: the repo set changes, the schedule re-renders', () => {
  it('fork of a family a strategy names reconciles the machine after registering the fork', async () => {
    bindStrategy(['app']);
    await handleForkAction('app', 'staging', { machine: 'hostinger' });
    expect(mockAddRepository).toHaveBeenCalled();
    expect(mockReconcile).toHaveBeenCalledExactlyOnceWith('hostinger');
    expect(mockAddRepository.mock.invocationCallOrder[0]).toBeLessThan(
      mockReconcile.mock.invocationCallOrder[0]
    );
  });

  it('fork of a repository whose strategy names an exact tag runs no reconcile', async () => {
    bindStrategy(['app:latest']);
    await handleForkAction('app', 'pre-cve', { machine: 'hostinger', immutable: true });
    expect(mockAddRepository).toHaveBeenCalled();
    expect(mockGetBackupStrategy).toHaveBeenCalledWith('nightly');
    expect(mockReconcile).not.toHaveBeenCalled();
  });

  it('fork on a machine that binds no strategy runs no reconcile', async () => {
    await handleForkAction('app', 'staging', { machine: 'hostinger' });
    expect(mockAddRepository).toHaveBeenCalled();
    expect(mockReconcile).not.toHaveBeenCalled();
  });

  it('migrate reconciles both the target and the source after the cutover', async () => {
    // The source job (PLAN-detached-jobs J4) ends with the cutover marker the placement rewrite waits on.
    const machines = new MovingMachines('src-machine', () => PARENT.repositoryGuid);
    mockExecute.mockImplementation((options: { functionName: string }) =>
      Promise.resolve({
        success: true,
        stdout: machines.answer(options) ?? '',
        allSteps: [],
        steps:
          options.functionName === 'repository_migrate'
            ? [{ name: 'cutover_complete', duration_ms: 1 }]
            : [],
      })
    );
    await migrateRepo('app', { to: 'dst-machine', skipDns: true });
    expect(mockSetRepositoryPlacement).toHaveBeenCalledWith(
      'app',
      { machine: 'dst-machine' },
      'src-machine'
    );
    expect(mockReconcile.mock.calls.map((c) => c[0]).sort()).toEqual([
      'dst-machine',
      'src-machine',
    ]);
    expect(mockSetRepositoryPlacement.mock.invocationCallOrder[0]).toBeLessThan(
      mockReconcile.mock.invocationCallOrder[0]
    );
  });

  it('migrate does not reconcile when the cutover throws before returning', async () => {
    const machines = new MovingMachines('src-machine', () => PARENT.repositoryGuid);
    mockExecute.mockImplementation((options: { functionName: string }) => {
      const isAnswer = options.functionName === 'repository_deleted_list';
      return Promise.resolve({
        success: isAnswer,
        ...(isAnswer ? {} : { error: 'no room for the copy' }),
        stdout: isAnswer ? machines.answer(options) : '',
        allSteps: [],
        steps: [],
      });
    });
    // The failure must be the cutover's own, or the no-reconcile claim proves nothing.
    await expect(migrateRepo('app', { to: 'dst-machine', skipDns: true })).rejects.toThrow(
      'no room for the copy'
    );
    expect(mockExecute).toHaveBeenCalled();
    expect(mockReconcile).not.toHaveBeenCalled();
  });
});

/** The text of a command source from `anchor` on, so an order check reads one verb. */
function sourceFrom(file: string, anchor: string): string {
  const src = readFileSync(resolve(__dirname, '..', file), 'utf-8');
  const at = src.indexOf(anchor);
  expect(at, `${anchor} in ${file}`).toBeGreaterThan(-1);
  return src.slice(at);
}

describe('G4 wiring (source): verbs behind executors and prompts', () => {
  it('create reconciles the machine as a success step of its job, after the rollback failure step', () => {
    const body = sourceFrom('repo-create-delete.ts', 'function createSteps');
    const rollback = body.indexOf("planStep('rollbackCreate'");
    const hook = body.indexOf("planStep('reconcileBackupSchedules'");
    expect(rollback).toBeGreaterThan(-1);
    expect(hook).toBeGreaterThan(rollback);
  });

  it('registers reconcileBackupSchedules to run on success, so a failed create never re-renders units', async () => {
    const { planStep } = await import('../../services/jobs/steps.js');
    expect(planStep('reconcileBackupSchedules', { machine: 'm1' }).on).toBe('success');
    expect(planStep('rollbackCreate', { repo: 'r', guid: 'g' }).on).not.toBe('success');
  });

  it('delete reconciles the machine after the config entry settles', () => {
    const body = sourceFrom('repo-create-delete-teardown.ts', 'async function handleDeleteSuccess');
    const settle = body.indexOf('await settleConfigEntry(');
    const hook = body.indexOf('await reconcileBackupSchedules(machineName)');
    expect(settle).toBeGreaterThan(-1);
    expect(hook).toBeGreaterThan(settle);
  });

  it('promote reconciles the machine after the fork ref is renamed, in its settlePromote success step', () => {
    const body = sourceFrom('repo-promote.ts', "bindStepHandler('settlePromote'");
    const rename = body.indexOf('kept = await keepReplacedData(forkRef');
    const hook = body.indexOf('await reconcileBackupSchedules(machineName)');
    expect(rename).toBeGreaterThan(-1);
    expect(hook).toBeGreaterThan(rename);
  });

  it('restore --as plans the target machine reconcile as a success step, before the --up deploy', () => {
    // PLAN-detached-jobs J4: the reconcile rides the restore job's ticket as a success step, so it runs once the restore succeeded, and the step order puts it before the deploy.
    const body = sourceFrom('backup-restore-steps.ts', 'function restoreTailSteps(');
    const hook = body.indexOf("planStep('reconcileBackupSchedules', { machine: targetMachine })");
    const up = body.indexOf("planStep('restoreDeploy'");
    expect(hook).toBeGreaterThan(-1);
    expect(hook).toBeLessThan(up);
  });
});
