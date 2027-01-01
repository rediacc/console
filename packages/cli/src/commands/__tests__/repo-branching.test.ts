/**
 * `repo commit` and `repo checkout` reach the machine as the renet functions
 * the branching model is built on (issue #75): a commit is `repository_commit`
 * carrying a fresh tag, the message and the working fork's tip as parent, and a
 * branch checkout is `repository_fork` whose parent is the immutable commit the
 * branch points at. A commit onto an immutable commit is refused before any
 * dispatch. The assertions read the ExecuteOptions the commands produced.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockGetRepository = vi.hoisted(() => vi.fn());
const mockAddRepository = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: vi.fn().mockResolvedValue({ resources: { repositories: { app: {} } } }),
    getRepository: mockGetRepository,
    getRepositoryKey: (ref: string) => Promise.resolve(ref),
    addRepository: mockAddRepository,
    removeRepository: vi.fn().mockResolvedValue(undefined),
    allocateNetworkId: vi.fn().mockResolvedValue(99999),
    listRepositories: vi.fn().mockResolvedValue([]),
    getLocalMachine: vi.fn().mockResolvedValue({ ip: '127.0.0.1', user: 'root' }),
  },
}));
vi.mock('../../services/config/network-id-discovery.js', async (orig) => ({
  ...(await orig<typeof import('../../services/config/network-id-discovery.js')>()),
  targetFloor: vi.fn().mockResolvedValue([]),
  rerunAfterNetworkIdConflict: vi.fn().mockResolvedValue(undefined),
  ensureRepositoryNetworkId: vi.fn().mockResolvedValue(undefined),
}));

const mockExecute = vi.hoisted(() => vi.fn());
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mockExecute }),
}));
vi.mock('../../services/executor/local-executor.js', () => ({
  localExecutorService: {
    execute: mockExecute,
    refreshIdentityFor: vi.fn().mockResolvedValue(undefined),
  },
}));

const mockResolveRepoRef = vi.hoisted(() => vi.fn());
vi.mock('../../utils/repo-ref-local.js', () => ({
  resolveRepoRefLocal: (ref: string) => Promise.resolve({ name: 'app', repoKey: ref }),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: mockResolveRepoRef,
}));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn().mockResolvedValue(undefined),
  CMD: new Proxy({}, { get: (_t, p) => String(p) }),
}));

// The fork orchestration's machine-side collaborators: the lease, the key deploy, the post-up tasks.
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn().mockResolvedValue(undefined) }));
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquire: vi.fn().mockResolvedValue({
      sftp: {},
      machine: { ip: '127.0.0.1', user: 'root' },
      sshPrivateKey: 'team-key',
      ensure: vi.fn().mockResolvedValue({}),
      release: vi.fn(),
    }),
  },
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
  generateSSHKeyPair: () => ({ privateKey: 'mock-priv', publicKey: 'mock-pub' }),
}));

vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: vi.fn(),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: vi.fn(),
    setTimelineRendered: vi.fn(),
  },
}));
vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    getOutputFormat: () => 'table',
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

const { registerRepoBranchingCommands } = await import('../repo-branching.js');
const { ValidationError } = await import('../../utils/errors.js');
const { outputService } = await import('../../services/core/output.js');

const WORK_GUID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const TIP = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const CHECKPOINT = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

/** The working fork `app:work`, its tip TIP, branch `feature` at CHECKPOINT; and the two commits. */
const REPOS: Record<string, unknown> = {
  'app:work': {
    repositoryGuid: WORK_GUID,
    tag: 'work',
    credential: 'luks-pass',
    networkId: 100,
    headCommit: TIP,
    branches: { feature: CHECKPOINT },
  },
  [TIP]: { repositoryGuid: TIP, credential: 'luks-pass', networkId: 100, immutable: true },
  [CHECKPOINT]: {
    repositoryGuid: CHECKPOINT,
    credential: 'luks-pass',
    networkId: 100,
    immutable: true,
    grandGuid: WORK_GUID,
  },
};

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerRepoBranchingCommands(program.command('repo'));
  await program.parseAsync(['node', 'rdc', 'repo', ...argv]);
}

function dispatched(functionName: string): Record<string, unknown> {
  const call = mockExecute.mock.calls.find((c) => c[0].functionName === functionName);
  expect(call, `no ${functionName} dispatch`).toBeDefined();
  return call?.[0];
}

/** Rows the commands registered during the test, read back the way the config would. */
let added: Record<string, unknown> = {};

beforeEach(() => {
  vi.clearAllMocks();
  added = {};
  mockAddRepository.mockImplementation((key: string, row: unknown) => {
    added[key] = row;
    return Promise.resolve();
  });
  mockGetRepository.mockImplementation((ref: string) => Promise.resolve(added[ref] ?? REPOS[ref]));
  mockExecute.mockResolvedValue({ success: true, stdout: '', steps: [], allSteps: [] });
  mockResolveRepoRef.mockImplementation((ref: string) =>
    Promise.resolve({ name: 'app', repoKey: ref.split('@')[0], machineName: 'm1', tag: 'work' })
  );
});

describe('repo commit', () => {
  it('sends repository_commit with a fresh tag, the message, the author and the tip as commitParent', async () => {
    await run(['commit', 'app:work', '--message', 'v2 schema', '--author', 'ops']);

    const call = dispatched('repository_commit');
    expect(call.machineName).toBe('m1');
    const params = call.params as Record<string, unknown>;
    expect(params).toMatchObject({
      repository: 'app:work',
      message: 'v2 schema',
      author: 'ops',
      commitParent: TIP,
      network_id: 100,
    });
    expect(params.tag).toMatch(/^[0-9a-f-]{36}$/);
    expect(params.tag).not.toBe(TIP);
    // The success step registers the commit under that tag and advances the fork's tip to it.
    const tag = params.tag as string;
    expect(added[tag]).toMatchObject({ immutable: true, commitParent: TIP });
    expect(added['app:work']).toMatchObject({ headCommit: tag });
    // `repo checkout` takes the whole GUID, so the line that names the new commit prints all of it.
    expect(outputService.success).toHaveBeenCalledWith(
      `commands.repo.commit.completed:${JSON.stringify({ commit: tag, message: 'v2 schema' })}`
    );
  });

  it('omits commitParent on a working fork with no commits yet', async () => {
    REPOS['app:fresh'] = { repositoryGuid: WORK_GUID, networkId: 100 };
    try {
      await run(['commit', 'app:fresh', '--message', 'first']);
    } finally {
      delete REPOS['app:fresh'];
    }

    const params = dispatched('repository_commit').params as Record<string, unknown>;
    expect(params.message).toBe('first');
    expect(params).not.toHaveProperty('commitParent');
  });

  it('refuses to commit onto an immutable commit, before any dispatch', async () => {
    const refusal = run(['commit', CHECKPOINT, '--message', 'nope']);

    await expect(refusal).rejects.toBeInstanceOf(ValidationError);
    await expect(refusal).rejects.toThrow(
      `"app" is an immutable commit, not a working fork. Check it out first: rdc repo checkout ${CHECKPOINT} --tag <name>`
    );
    expect(mockExecute).not.toHaveBeenCalled();
  });
});

describe('repo branch', () => {
  // `repo checkout` takes the whole GUID, so the line that names the tip prints all of it.
  it('points the branch at the tip and prints the whole commit id', async () => {
    await run(['branch', 'app:work', '--branch', 'rel']);

    expect(added['app:work']).toMatchObject({ branches: { feature: CHECKPOINT, rel: TIP } });
    expect(outputService.success).toHaveBeenCalledWith(
      `commands.repo.branch.completed:${JSON.stringify({ branch: 'rel', commit: TIP })}`
    );
  });
});

describe('repo checkout', () => {
  it('<branch> --from <fork> sends repository_fork with the branch checkpoint as parent', async () => {
    await run(['checkout', 'feature', '--from', 'app:work', '--tag', 'feat']);

    const call = dispatched('repository_fork');
    expect(call.machineName).toBe('m1');
    const params = call.params as Record<string, unknown>;
    expect(params.repository).toBe(CHECKPOINT);
    expect(params.repository).not.toBe(TIP);
    // The new working fork is registered under the --from fork's human base name, its tip at the checkpoint.
    expect(added['app:feat']).toMatchObject({ parentGuid: CHECKPOINT, headCommit: CHECKPOINT });
  });

  it('refuses a branch the --from fork does not have, before any dispatch', async () => {
    await expect(
      run(['checkout', 'missing', '--from', 'app:work', '--tag', 'feat'])
    ).rejects.toThrow('branch "missing" not found on "app:work"');
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('<commit>@<machine> looks the commit up without the place and resolves the place', async () => {
    await run(['checkout', `${CHECKPOINT}@m1`, '--tag', 'back']);

    expect(dispatched('repository_fork').params).toMatchObject({ repository: CHECKPOINT });
    // resolveRepoRef is where a contradicting @place is refused, so it must still see it.
    expect(mockResolveRepoRef).toHaveBeenCalledWith(`${CHECKPOINT}@m1`);
    expect(added[`${CHECKPOINT}:back`]).toMatchObject({ headCommit: CHECKPOINT });
  });

  it('--from <fork>@<machine> finds the branch on the fork', async () => {
    await run(['checkout', 'feature', '--from', 'app:work@m1', '--tag', 'feat']);

    expect(dispatched('repository_fork').params).toMatchObject({ repository: CHECKPOINT });
    expect(added['app:feat']).toMatchObject({ headCommit: CHECKPOINT });
  });

  // After one checkout the commit's family holds the writable fork too, and the family's grand
  // pointer may name it (it sorts before "latest"), so the bare GUID no longer means the commit.
  it('forks the commit itself again after an earlier checkout of it', async () => {
    const commit = REPOS[CHECKPOINT] as Record<string, unknown>;
    REPOS[`${CHECKPOINT}:latest`] = commit;
    REPOS[CHECKPOINT] = { ...commit, repositoryGuid: WORK_GUID, immutable: undefined };
    try {
      await run(['checkout', CHECKPOINT, '--tag', 'again']);
    } finally {
      delete REPOS[`${CHECKPOINT}:latest`];
      REPOS[CHECKPOINT] = commit;
    }

    expect(dispatched('repository_fork').params).toMatchObject({
      repository: `${CHECKPOINT}:latest`,
    });
    expect(added[`${CHECKPOINT}:again`]).toMatchObject({ headCommit: CHECKPOINT });
  });
});
