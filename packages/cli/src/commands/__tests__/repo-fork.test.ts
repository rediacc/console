import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';

// i18n stub
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

// configService, capture addRepository payload to assert isolation
const mockGetRepository = vi.hoisted(() => vi.fn());
const mockAddRepository = vi.hoisted(() => vi.fn());
const mockAllocateNetworkId = vi.hoisted(() => vi.fn().mockResolvedValue(99999));
const mockRemoveRepository = vi.hoisted(() => vi.fn());
const mockGetLocalMachine = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ ip: '127.0.0.1', user: 'root' })
);
// The recorded-placement read (#74): repo-executor's recordedDatastoreMount resolves the parent's datastore from the whole config, not from the repo row.
const mockGetCurrent = vi.hoisted(() => vi.fn());

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: vi.fn(() => Promise.resolve([])),
    getRepository: mockGetRepository,
    addRepository: mockAddRepository,
    allocateNetworkId: mockAllocateNetworkId,
    removeRepository: mockRemoveRepository,
    getLocalMachine: mockGetLocalMachine,
    getCurrent: mockGetCurrent,
  },
}));

// Renet executor, return success so handleForkAction reaches success path
const mockExecute = vi.hoisted(() =>
  vi.fn().mockResolvedValue({ success: true, allSteps: [], steps: [] })
);
const mockRefreshIdentityFor = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/executor/local-executor.js', () => ({
  localExecutorService: { execute: mockExecute, refreshIdentityFor: mockRefreshIdentityFor },
}));

// Machine connection pool, outer lease taken by handleForkAction
const mockLeaseRelease = vi.hoisted(() => vi.fn());
const mockAcquire = vi.hoisted(() => vi.fn());
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: { acquire: mockAcquire },
}));

// Repo-key deployment, no-op
const mockRemoveRepoKey = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: vi.fn().mockResolvedValue(undefined),
  removeRepoKeyIfDeployed: mockRemoveRepoKey,
}));

// Post-up tasks + early DNS, no-op
const mockPostRepoUpTasks = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockEnsureDns = vi.hoisted(() => vi.fn().mockResolvedValue('example.com'));
vi.mock('../repo-batch-utils.js', () => ({
  postRepoUpTasks: mockPostRepoUpTasks,
  ensureDns: mockEnsureDns,
}));

// SSH keypair, deterministic for assertion
vi.mock('../../utils/ssh-keygen.js', () => ({
  generateSSHKeyPair: () => ({ privateKey: 'mock-priv', publicKey: 'mock-pub' }),
}));

// Output / errors / local-execution-failure, silence
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    print: vi.fn(),
    setTimelineRendered: vi.fn(),
  },
}));
const mockRenderFailure = vi.hoisted(() => vi.fn());
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: mockRenderFailure,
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

// Network-ID floor and retry (PLAN-config-networkid-discovery T3): the floor query is stubbed so the execute-count assertions below see only the fork legs; the retry helper (unit-tested in network-id-discovery.test.ts) is replaced by one that reruns on a fixed ID only when the failure is a real refusal.
const mockTargetFloor = vi.hoisted(() => vi.fn().mockResolvedValue([]));
const mockRerun = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/network-id-discovery.js', async (orig) => {
  const actual = await orig<typeof import('../../services/config/network-id-discovery.js')>();
  return {
    ...actual,
    targetFloor: mockTargetFloor,
    rerunAfterNetworkIdConflict: mockRerun,
    ensureRepositoryNetworkId: vi.fn().mockResolvedValue(undefined),
  };
});

const { handleForkAction } = await import('../repo-fork.js');
const { NetworkIdsUnknownError } = await import('../../services/config/network-id-discovery.js');
const { JobDispatchedError, setCommandJobDeps } = await import(
  '../../services/jobs/command-job.js'
);
const { TicketStore } = await import('../../services/jobs/ticket-store.js');

const PARENT = {
  repositoryGuid: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
  tag: 'latest',
  credential: 'luks-pass',
  networkId: 100,
  sshPrivateKey: 'parent-ssh-priv',
  sshPublicKey: 'parent-ssh-pub',
  // The whole point of the test: parent has live secrets.
  secrets: {
    STRIPE_LIVE_KEY: { mode: 'env' as const, value: 'sk_live_REAL' },
    DKIM_PRIVATE: { mode: 'file' as const, value: '-----BEGIN KEY-----' },
  },
};

let stdoutSpy: MockInstance<typeof process.stdout.write>;

function stdoutText(): string {
  return stdoutSpy.mock.calls.map((c) => String(c[0])).join('');
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRerun.mockImplementation(
    async (input: {
      failed: { stderr?: string };
      rerun: (networkId: number) => Promise<unknown>;
    }) => {
      const { parseNetworkIdConflict } = await vi.importActual<
        typeof import('../../services/config/network-id-discovery.js')
      >('../../services/config/network-id-discovery.js');
      return parseNetworkIdConflict(input.failed) ? input.rerun(100_032) : undefined;
    }
  );
  // Parent lookup returns PARENT; fork-key lookup returns undefined (not yet registered)
  mockGetRepository.mockImplementation((ref: string) =>
    Promise.resolve(ref === 'app' ? PARENT : undefined)
  );
  mockExecute.mockResolvedValue({ success: true, allSteps: [], steps: [] });
  // Default: the parent lives on the machine's implicit default datastore.
  mockGetCurrent.mockResolvedValue({ resources: { repositories: { app: {} } } });
  mockRefreshIdentityFor.mockResolvedValue(undefined);
  mockEnsureDns.mockResolvedValue('example.com');
  mockAcquire.mockResolvedValue({
    sftp: {},
    machine: { ip: '127.0.0.1', user: 'root' },
    sshPrivateKey: 'team-key',
    ensure: vi.fn().mockResolvedValue({}),
    release: mockLeaseRelease,
  });
  stdoutSpy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
});

afterEach(() => {
  stdoutSpy.mockRestore();
  vi.clearAllMocks();
});

/** Every lease the fork took is released, and it took at least one: a path that abandons the pool fails here. */
function expectLeasesBalanced(): void {
  expect(mockAcquire.mock.calls.length).toBeGreaterThan(0);
  expect(mockLeaseRelease).toHaveBeenCalledTimes(mockAcquire.mock.calls.length);
}

describe('repo fork — hard-isolate of secrets', () => {
  it('runtime: forking a parent with secrets produces a fork registration with NO secrets', async () => {
    await handleForkAction('app', 'staging', {
      machine: 'hostinger',
    });

    expect(mockAddRepository).toHaveBeenCalledOnce();
    const [forkKey, forkConfig] = mockAddRepository.mock.calls[0];
    expect(forkKey).toBe('app:staging');
    // The load-bearing assertion: secrets MUST NOT propagate
    expect(forkConfig.secrets).toBeUndefined();
    // Sanity: other fields propagate as the existing fork model expects
    expect(forkConfig.credential).toBe('luks-pass'); // shared (LUKS image is reflinked)
    expect(forkConfig.parentGuid).toBe(PARENT.repositoryGuid);
    expect(forkConfig.grandGuid).toBe(PARENT.repositoryGuid);
    // Fork mints fresh SSH keypair, never copies parent's
    expect(forkConfig.sshPrivateKey).toBe('mock-priv');
    expect(forkConfig.sshPrivateKey).not.toBe(PARENT.sshPrivateKey);
  });

  it('a machine that does not say its network numbers gets no fork, and nothing is written', async () => {
    mockTargetFloor.mockRejectedValueOnce(new NetworkIdsUnknownError('hostinger'));
    await expect(handleForkAction('app', 'staging', { machine: 'hostinger' })).rejects.toThrow(
      NetworkIdsUnknownError
    );
    expect(mockAllocateNetworkId).not.toHaveBeenCalled();
    expect(mockAddRepository).not.toHaveBeenCalled();
    expect(mockRemoveRepository).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('static: repo-fork.ts source must not reference parentConfig.secrets', () => {
    // Lightweight guard against future foot-guns. If someone adds `secrets: parentConfig.secrets` to the addRepository call, this fires and forces an explicit conversation about the threat model.
    const src = readFileSync(resolve(__dirname, '..', 'repo-fork.ts'), 'utf-8');
    expect(src).not.toMatch(/parentConfig\.secrets/);
  });

  it('rejects --tag latest before any config mutation (issue #495)', async () => {
    await expect(handleForkAction('app', 'latest', { machine: 'hostinger' })).rejects.toThrow(
      /tagReservedLatest|reserved/i
    );
    expect(mockAddRepository).not.toHaveBeenCalled();
    expect(mockRemoveRepository).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('rejects the reserved --tag base before any config mutation (exit 2)', async () => {
    // The ref grammar reserves `base` as the birth tag; validateTag refuses it
    // (CliExitError, VALIDATION_ERROR -> exit 2) ahead of any mutation.
    await expect(handleForkAction('app', 'base', { machine: 'hostinger' })).rejects.toThrow(
      /base names the original/i
    );
    expect(mockAddRepository).not.toHaveBeenCalled();
    expect(mockRemoveRepository).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
  });
});

/** The parent for its ref; the fork row, as registerFork added it, once it exists. */
function registeredOrParent(ref: string): unknown {
  if (ref === 'app') return PARENT;
  if (ref === 'app:staging' && mockAddRepository.mock.calls.length > 0) {
    return mockAddRepository.mock.calls[0][1];
  }
  return undefined;
}

describe('repo fork — orchestration', () => {
  it('refuses a fork whose slug equals an existing repo, before any registration (review c0c5bfbf.2)', async () => {
    const { configService } = await import('../../services/config/config-resources.js');
    vi.mocked(configService.listRepositories).mockResolvedValueOnce([
      { name: 'app-staging' },
    ] as never);
    await expect(handleForkAction('app', 'staging', { machine: 'hostinger' })).rejects.toThrow(
      /slugCollision|app-staging/
    );
    expect(mockAddRepository).not.toHaveBeenCalled();
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('plain fork: defers identity refresh, no up leg, no post-up tasks, lease released', async () => {
    await handleForkAction('app', 'staging', { machine: 'hostinger' });

    expect(mockExecute).toHaveBeenCalledTimes(1);
    const call = mockExecute.mock.calls[0][0];
    expect(call.functionName).toBe('repository_fork');
    expect(call.deferIdentityRefresh).toBe(true);
    expect(call.params.up).toBeUndefined();
    expect(call.params.grand).toBeUndefined();
    expect(call.params.repo_name).toBeUndefined();

    expect(mockRefreshIdentityFor).toHaveBeenCalledExactlyOnceWith(
      'repository_fork',
      'hostinger',
      expect.objectContaining({ repository: 'app' })
    );
    expect(mockEnsureDns).not.toHaveBeenCalled();
    expect(mockPostRepoUpTasks).not.toHaveBeenCalled();
    expectLeasesBalanced();
  });

  it('--read-only sends read_only and the comma-joined writable list (PLAN-ai-security-fixes-mobile RV1)', async () => {
    await handleForkAction('app', 'staging', {
      machine: 'hostinger',
      readOnly: true,
      writable: ['data/cache', 'volume:tmp'],
    });
    const call = mockExecute.mock.calls[0][0];
    expect(call.params.read_only).toBe(true);
    expect(call.params.writable).toBe('data/cache,volume:tmp');
    expectLeasesBalanced();
  });

  it('refuses --writable without --read-only and --read-only with --immutable, before any registration', async () => {
    await expect(
      handleForkAction('app', 'staging', { machine: 'hostinger', writable: ['data'] })
    ).rejects.toThrow('commands.repo.fork.writableNeedsReadOnly');
    await expect(
      handleForkAction('app', 'staging', { machine: 'hostinger', readOnly: true, immutable: true })
    ).rejects.toThrow('commands.repo.fork.immutableReadOnlyConflict');
    expect(mockExecute).not.toHaveBeenCalled();
    expect(mockAddRepository).not.toHaveBeenCalled();
  });

  it('compound --up: single execute with { up, grand, repo_name }, DNS fired early', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      steps: [{ name: 'compose_up', duration_ms: 5 }],
      cliSteps: [{ name: 'ssh_connect', duration_ms: 3 }],
      allSteps: [],
    });

    await handleForkAction('app', 'staging', { machine: 'hostinger', up: true });

    // ONE compound execute, no chained repository_up leg
    expect(mockExecute).toHaveBeenCalledTimes(1);
    const call = mockExecute.mock.calls[0][0];
    expect(call.functionName).toBe('repository_fork');
    expect(call.params).toMatchObject({
      repository: 'app',
      network_id: 99999,
      up: true,
      grand: PARENT.repositoryGuid,
      repo_name: 'app:staging',
    });
    expect(call.deferIdentityRefresh).toBe(true);

    expect(mockEnsureDns).toHaveBeenCalledExactlyOnceWith('app:staging', 'hostinger');
    expect(mockRefreshIdentityFor).toHaveBeenCalledTimes(1);

    // postRepoUpTasks runs as a success step of the fork job (PLAN-detached-jobs J4)
    expect(mockPostRepoUpTasks).toHaveBeenCalledExactlyOnceWith('app:staging', 'hostinger');
    expectLeasesBalanced();
  });

  it('compound --up is one job even when no up-phase step shows: a renet with jobs has fork --up', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      steps: [{ name: 'cow_clone', duration_ms: 7 }],
      allSteps: [],
    });

    await handleForkAction('app', 'staging', { machine: 'hostinger', up: true });

    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute.mock.calls[0][0].params.up).toBe(true);
    expect(mockPostRepoUpTasks).toHaveBeenCalledTimes(1);
  });

  it('--checkpoint --up uses the legacy two-leg path (no compound params)', async () => {
    await handleForkAction('app', 'staging', {
      machine: 'hostinger',
      up: true,
      checkpoint: true,
    });

    expect(mockExecute).toHaveBeenCalledTimes(2);
    const forkCall = mockExecute.mock.calls[0][0];
    expect(forkCall.functionName).toBe('repository_fork');
    expect(forkCall.params.checkpoint).toBe(true);
    expect(forkCall.params.up).toBeUndefined();
    expect(mockExecute.mock.calls[1][0].functionName).toBe('repository_up');
  });

  it.each([[{}], [{ up: true }], [{ verb: 'repo checkout', forkBaseName: 'app' }]])(
    'a network ID that is taken: the same fork starts with the next one, still registered (%j)',
    async (options) => {
      const refusal = {
        ...{ code: 'network_id_in_use', message: 'taken', network_id: 99999 },
        holder: { kind: 'job', name: 'j1', datastore: '' },
      };
      let rows: Record<string, unknown> = {};
      const { configService } = await import('../../services/config/config-resources.js');
      const setRepositories = vi.fn((next: Record<string, unknown>) => {
        rows = next;
        return Promise.resolve();
      });
      const state = { getRepositories: () => ({ 'app:staging': rows['app:staging'] ?? {} }) };
      Object.assign(configService, {
        getResourceState: () => Promise.resolve({ ...state, setRepositories }),
        getRepositoryKey: () => Promise.resolve('app:staging'),
      });
      mockAllocateNetworkId.mockResolvedValueOnce(99999).mockResolvedValueOnce(100_032);
      let starts = 0;
      mockExecute.mockImplementation(({ functionName }: { functionName: string }) => {
        if (functionName === 'network_used')
          return Promise.resolve({ success: true, stdout: '[]' });
        if (starts++ > 0) return Promise.resolve({ success: true, jobId: 'j2', allSteps: [] });
        return Promise.resolve({ success: false, exitCode: 17, stderr: JSON.stringify(refusal) });
      });

      await handleForkAction('app', 'staging', { machine: 'hostinger', ...options });

      const forks = mockExecute.mock.calls
        .map(([call]) => call)
        .filter((call) => call.functionName === 'repository_fork');
      expect(forks.map((call) => call.params.network_id)).toEqual([99999, 100_032]);
      expect(forks[1].params).toEqual({ ...forks[0].params, network_id: 100_032 });
      expect(rows).toMatchObject({ 'app:staging': { networkId: 100_032 } });
      expect(mockAllocateNetworkId).toHaveBeenLastCalledWith({ floor: [99999] });
      expect(mockAddRepository).toHaveBeenCalledTimes(1);
      expect(mockRemoveRepository).not.toHaveBeenCalled();
      expect(mockRemoveRepoKey).not.toHaveBeenCalled();
      expectLeasesBalanced();
    }
  );

  it('a taken number for which there is no other one: said in words, and the registration goes', async () => {
    mockGetRepository.mockImplementation((ref: string) => Promise.resolve(registeredOrParent(ref)));
    const holder = { kind: 'job', name: 'j1', datastore: '' };
    const stderr = JSON.stringify({
      code: 'network_id_in_use',
      message: 'x',
      network_id: 99999,
      holder,
    });
    mockExecute.mockResolvedValue({ success: false, exitCode: 17, error: stderr, stderr });

    await handleForkAction('app', 'staging', { machine: 'hostinger' });

    const told = mockRenderFailure.mock.calls[0][0] as { error: string };
    expect(told.error).toContain('errors.repo.networkIdTaken');
    expect(told.error).not.toContain('network_id_in_use');
    expect(mockRemoveRepository).toHaveBeenCalledWith('app:staging');
    expectLeasesBalanced();
  });

  it('fork failure rolls back the registration and releases the lease', async () => {
    mockGetRepository.mockImplementation((ref: string) => Promise.resolve(registeredOrParent(ref)));
    mockExecute.mockResolvedValue({
      success: false,
      exitCode: 1,
      error: 'datastore full',
      allSteps: [],
    });

    await handleForkAction('app', 'staging', { machine: 'hostinger' });

    expect(mockRemoveRepository).toHaveBeenCalledWith('app:staging');
    expect(mockRefreshIdentityFor).not.toHaveBeenCalled();
    expect(mockPostRepoUpTasks).not.toHaveBeenCalled();
    expectLeasesBalanced();
  });

  it('fork failure after the key deploy removes the fork key by its GUID', async () => {
    mockGetRepository.mockImplementation((ref: string) => Promise.resolve(registeredOrParent(ref)));
    mockExecute.mockResolvedValue({
      success: false,
      exitCode: 1,
      error: 'Subscription token required',
      allSteps: [],
    });

    await handleForkAction('app', 'staging', { machine: 'hostinger' });

    const guid = mockAddRepository.mock.calls[0][1].repositoryGuid;
    expect(mockRemoveRepoKey).toHaveBeenCalledTimes(1);
    expect(mockRemoveRepoKey).toHaveBeenCalledWith('app:staging', 'hostinger', guid);
  });

  it('a thrown error after the key deploy also removes the key', async () => {
    mockExecute.mockRejectedValue(new Error('connection lost'));
    // The fork row exists once registerFork has added it, so the rollback finds it.
    mockGetRepository.mockImplementation((ref: string) => Promise.resolve(registeredOrParent(ref)));

    await expect(handleForkAction('app', 'staging', { machine: 'hostinger' })).rejects.toThrow(
      'connection lost'
    );

    const guid = mockAddRepository.mock.calls[0][1].repositoryGuid;
    expect(mockRemoveRepoKey).toHaveBeenCalledWith('app:staging', 'hostinger', guid);
  });

  it('a failure before the key deploy never touches the machine key', async () => {
    mockAcquire.mockRejectedValue(new Error('ssh unreachable'));
    mockGetRepository.mockImplementation((ref: string) => Promise.resolve(registeredOrParent(ref)));

    await expect(handleForkAction('app', 'staging', { machine: 'hostinger' })).rejects.toThrow(
      'ssh unreachable'
    );

    expect(mockRemoveRepository).toHaveBeenCalledWith('app:staging');
    expect(mockRemoveRepoKey).not.toHaveBeenCalled();
  });

  it('a successful fork leaves the key alone', async () => {
    await handleForkAction('app', 'staging', { machine: 'hostinger' });
    expect(mockRemoveRepoKey).not.toHaveBeenCalled();
  });
});

// WB6 (PLAN-rmcp-writeback Design 6): the catch rolls the registration back only for a fork whose job never started.
describe('repo fork: a started job keeps its registration', () => {
  let ticketDir: string;
  /** A ticket store whose record of the finished job cannot be written, so recording the dispatched job fails. */
  class FinishFailsStore extends TicketStore {
    override append(...args: Parameters<InstanceType<typeof TicketStore>['append']>) {
      if (args[0] === 'finished') throw new Error('disk full');
      return super.append(...args);
    }
  }

  beforeEach(() => {
    ticketDir = mkdtempSync(join(tmpdir(), 'repo-fork-wb6-'));
    mockGetRepository.mockImplementation((ref: string) => Promise.resolve(registeredOrParent(ref)));
  });
  afterEach(() => {
    setCommandJobDeps();
    rmSync(ticketDir, { recursive: true, force: true });
  });

  it('keeps the registration and the deployed key when the job was dispatched and recording it failed', async () => {
    setCommandJobDeps({ store: () => new FinishFailsStore('test', ticketDir) });

    await expect(handleForkAction('app', 'staging', { machine: 'hostinger' })).rejects.toThrow(
      JobDispatchedError
    );

    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockRemoveRepository).not.toHaveBeenCalled();
    expect(mockRemoveRepoKey).not.toHaveBeenCalled();
    expectLeasesBalanced();
  });

  it('keeps the registration and the key when the dispatch timed out and the job state is unknown', async () => {
    setCommandJobDeps({ store: () => new TicketStore('test', ticketDir) });
    mockExecute.mockRejectedValueOnce(
      new CliExitError(ERROR_CODES.NETWORK_ERROR, 'proxy timed out', { retryable: true })
    );

    await expect(handleForkAction('app', 'staging', { machine: 'hostinger' })).rejects.toThrow(
      'proxy timed out'
    );

    expect(mockRemoveRepository).not.toHaveBeenCalled();
    expect(mockRemoveRepoKey).not.toHaveBeenCalled();
  });

  it('still rolls back when the job never started', async () => {
    setCommandJobDeps({ store: () => new TicketStore('test', ticketDir) });
    mockExecute.mockRejectedValueOnce(new Error('refused before any job'));

    await expect(handleForkAction('app', 'staging', { machine: 'hostinger' })).rejects.toThrow(
      'refused before any job'
    );

    expect(mockRemoveRepository).toHaveBeenCalledWith('app:staging');
    expect(mockRemoveRepoKey).toHaveBeenCalledTimes(1);
  });
});

// ── #74 on the fork verb ────────────────────────────────────────────────────
//
// renet resolves a repo's datastore from the MACHINE VAULT (`p.Datastore()` -> `AddDatastore`, private/renet/pkg/functions/commands/repository.go), never
// from the params bag, and `renet repository fork` looks for the PARENT image
// under exactly that `--datastore` path (private/renet/cmd/renet/repository_fork.go). `executeRepoFunction` learned
// to declare it for up/down/status/validate/ownership/template; fork never did,
// because it drives the executor directly instead of going through that helper. So a fork of a repo living in a named datastore hunted for its parent on the machine's default docker datastore, where the parent has never been.
//
// These assert on what reaches the EXECUTOR, which is the only channel renet reads. Asserting that the command "knew" the datastore would pass while the wire stayed wrong, the same trap #74 documents for repo create.
describe('repo fork — datastore declaration (#74)', () => {
  /** A config whose `app` family is placed on a named datastore. */
  function placedOnDatastore(): void {
    mockGetCurrent.mockResolvedValue({
      resources: { repositories: { app: { placement: { datastore: 'tier1' } } } },
    });
  }

  it('declares the parent datastore on the fork leg', async () => {
    placedOnDatastore();

    await handleForkAction('app', 'staging', { machine: 'hostinger' });

    expect(mockExecute.mock.calls[0][0].datastore).toBe('/mnt/rediacc-ds/tier1');
  });

  it('declares it on the chained up leg too, where the fork is mounted', async () => {
    placedOnDatastore();
    // --checkpoint keeps the separate up leg, which runs as the forkUp successor step.
    await handleForkAction('app', 'staging', { machine: 'hostinger', up: true, checkpoint: true });

    const upCall = mockExecute.mock.calls[1][0];
    expect(upCall.functionName).toBe('repository_up');
    expect(upCall.datastore).toBe('/mnt/rediacc-ds/tier1');
  });

  it('says nothing for a machine-placed parent, leaving the machine default in place', async () => {
    // The fallback is CORRECT here and must not become a declaration: a repo on the implicit default datastore has no named mount to name.
    await handleForkAction('app', 'staging', { machine: 'hostinger' });

    expect(mockExecute).toHaveBeenCalledTimes(1);
    expect(mockExecute.mock.calls[0][0].datastore).toBeUndefined();
  });

  it('reads the PARENT family placement, not the fork tag', async () => {
    // `repo checkout` forks under a different base name; the reflink source is
    // still the parent's image, so the parent's datastore is the one renet needs.
    placedOnDatastore();

    await handleForkAction('app', 'staging', {
      machine: 'hostinger',
      forkBaseName: 'restored',
    });

    expect(mockAddRepository.mock.calls[0][0]).toBe('restored:staging');
    expect(mockExecute.mock.calls[0][0].datastore).toBe('/mnt/rediacc-ds/tier1');
  });
});

describe('repo fork — Total-at-end semantics', () => {
  it('prints Total exactly once, as the last line, after all phases settle', async () => {
    let releaseIdentity: () => void = () => {};
    mockRefreshIdentityFor.mockImplementation(
      () =>
        new Promise<void>((res) => {
          releaseIdentity = res;
        })
    );
    mockExecute.mockResolvedValue({
      success: true,
      steps: [{ name: 'compose_up', duration_ms: 5 }],
      cliSteps: [{ name: 'config', duration_ms: 2 }],
      allSteps: [],
    });

    const run = handleForkAction('app', 'staging', { machine: 'hostinger', up: true });
    // Let the orchestration reach the pending identity refresh
    await vi.waitFor(() => {
      expect(mockRefreshIdentityFor).toHaveBeenCalled();
    });
    expect(stdoutText()).not.toContain('Total:');

    releaseIdentity();
    await run;

    const out = stdoutText();
    const totals = out.match(/Total: /g) ?? [];
    expect(totals).toHaveLength(1);
    // Total is the very last thing written
    const lastWrite = String(stdoutSpy.mock.calls.at(-1)?.[0]);
    expect(lastWrite).toMatch(/^\nTotal: /);
    // Merged cliSteps from the fork result are rendered as step lines
    expect(out).toContain('Config loaded');
    // The early DNS phase still carries the ∥ marker; the identity refresh is a job step now
    expect(out).toMatch(/DNS records ensured \(∥\)/);
  });

  it('plain fork failure path still ends with Total when steps were rendered', async () => {
    mockExecute.mockResolvedValue({
      success: false,
      exitCode: 1,
      error: 'boom',
      cliSteps: [{ name: 'ssh_connect', duration_ms: 4 }],
      allSteps: [],
    });

    await handleForkAction('app', 'staging', { machine: 'hostinger' });

    const lastWrite = String(stdoutSpy.mock.calls.at(-1)?.[0]);
    expect(lastWrite).toMatch(/^\nTotal: /);
  });
});

describe('repo fork network ID (PLAN-config-networkid-discovery T3)', () => {
  it('allocates above the fork machine used set', async () => {
    mockTargetFloor.mockResolvedValueOnce([2816, 2880]);
    await handleForkAction('app', 'staging', { machine: 'hostinger' });
    expect(mockTargetFloor).toHaveBeenCalledWith({ machine: 'hostinger' });
    expect(mockAllocateNetworkId).toHaveBeenCalledWith({ floor: [2816, 2880] });
  });

  it('a compound fork whose up is refused network_id_in_use records a new ID and brings the fork up once more', async () => {
    const refusal = JSON.stringify({
      code: 'network_id_in_use',
      message: 'held',
      network_id: 99999,
    });
    mockExecute.mockImplementation(
      (options: { functionName: string; onEvent?: (e: unknown) => void }) => {
        if (options.functionName === 'repository_fork') {
          options.onEvent?.({ type: 'step_done', name: 'cow_reflink', duration_ms: 4 });
          return Promise.resolve({
            success: false,
            exitCode: 17,
            jobId: 'j1',
            stderr: refusal,
            allSteps: [],
            steps: [],
          });
        }
        return Promise.resolve({ success: true, allSteps: [], steps: [] });
      }
    );

    await handleForkAction('app', 'staging', { machine: 'hostinger', up: true });

    const fns = mockExecute.mock.calls.map((c) => (c[0] as { functionName: string }).functionName);
    expect(fns).toEqual(['repository_fork', 'repository_up']);
    expect(mockRerun).toHaveBeenCalledWith(
      expect.objectContaining({
        repoKey: 'app:staging',
        target: expect.objectContaining({ machine: 'hostinger' }),
      })
    );
    expect(mockRemoveRepository).not.toHaveBeenCalled();
    expect(mockPostRepoUpTasks).toHaveBeenCalledTimes(1);
  });

  it('a job that is refused before any fork image exists is not started again', async () => {
    const refusal = JSON.stringify({
      code: 'network_id_in_use',
      message: 'held',
      network_id: 99999,
    });
    mockExecute.mockResolvedValue({
      success: false,
      exitCode: 17,
      jobId: 'j1',
      stderr: refusal,
      allSteps: [],
      steps: [],
    });
    await handleForkAction('app', 'staging', { machine: 'hostinger', up: true });
    expect(mockRerun).not.toHaveBeenCalled();
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });
});
