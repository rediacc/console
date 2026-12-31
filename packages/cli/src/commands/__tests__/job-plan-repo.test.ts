/**
 * PLAN-detached-jobs J16: a converted repo verb is one machine job whose client-side follow-up rides the ticket as
 * steps. `repo create` is the first row: under `--background` the job's start returns the ticket at once with the plan
 * recorded, and the finished job's `identityRefresh` step later refreshes the licence identity with the size the repo
 * was created with (review cac18e21.2). The executor is a recording fake behind the runCommandJob seam, the ticket
 * store is real in a temp directory, and the step claim grants every claim, so the test sees the command's own plan.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockAddRepository = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockArchiveRepository = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockRemoveRepository = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockListRepositories = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: vi.fn().mockResolvedValue({ resources: { machines: {}, datastores: {} } }),
    getRepository: vi.fn().mockResolvedValue(undefined),
    // The create's duplicate check reads the live grand; these tests drive it through getRepository.
    getLiveGrand(this: { getRepository: (n: string) => Promise<unknown> }, name: string) {
      return this.getRepository(name);
    },
    getRepositoryKey: (ref: string) => Promise.resolve(`${ref}:latest`),
    allocateNetworkId: vi.fn(),
    addRepository: mockAddRepository,
    removeRepository: mockRemoveRepository,
    archiveRepository: mockArchiveRepository,
    listRepositories: mockListRepositories,
    // Whether another machine keeps a disk of it too.
    listArchivedRepositories: () => Promise.resolve([]),
    setArchivedAside: vi.fn().mockResolvedValue(undefined),
    applyDefaults: () => Promise.resolve({ team: 't' }),
    resolveDestructiveTarget: (key: string) =>
      Promise.resolve({ key, config: { repositoryGuid: 'g-shop', parentGuid: 'g-grand' } }),
  },
}));
const mockKeepReplaced = vi.hoisted(() =>
  vi.fn((_f: string, _g: string, key: string) => Promise.resolve(key))
);
vi.mock('../../services/config/pre-promote-entry.js', () => ({
  choosePrePromoteKey: () => Promise.resolve('shop:pre-promote-20261225'),
  keepReplacedData: mockKeepReplaced,
}));
// The repo verbs below resolve their ref, policy and network id through these seams; each answers for the one repo `shop`.
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () =>
    Promise.resolve({ name: 'shop', repoKey: 'shop:latest', machineName: 'm1' }),
  resolveRepoTarget: (target: { machine?: string }) =>
    Promise.resolve({ machineName: target.machine ?? 'm1' }),
}));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn(),
  CMD: new Proxy({}, { get: (_t, key) => String(key) }),
}));
vi.mock('../../services/config/network-id-discovery.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  ensureRepositoryNetworkId: vi.fn().mockResolvedValue(1),
}));
const settle = vi.hoisted(() => ({ entry: vi.fn(), backups: vi.fn(), license: vi.fn() }));
vi.mock('../repo-delete-settle.js', () => ({
  isFork: () => false,
  settleConfigEntry: settle.entry,
  settleCloudBackups: settle.backups,
  settleRepoLicense: settle.license,
}));
vi.mock('../../remote/vscode/index.js', () => ({
  generateConnectionName: () => 'c',
  removePersistedKeys: vi.fn(),
  removeSSHConfigEntry: vi.fn(),
}));
const mockRefreshIdentity = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/executor/local-executor.js', () => ({
  localExecutorService: { refreshIdentityFor: mockRefreshIdentity },
}));
const mockReconcile = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: mockReconcile,
}));
// A call that does not go through runCommandJob (a probe read, a streaming form, a step's own call) lands here.
const plain = vi.hoisted(() => ({
  calls: [] as Record<string, unknown>[],
  /** Captured stdout by renet function, over the default answer. */
  stdoutFor: {} as Record<string, string>,
  answer: { success: true, exitCode: 0, durationMs: 0, state: 'succeeded', stdout: '' } as Record<
    string,
    unknown
  >,
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (options: Record<string, unknown>) => {
      plain.calls.push(options);
      return Promise.resolve({
        ...plain.answer,
        ...(plain.stdoutFor[String(options.functionName)] === undefined
          ? {}
          : { stdout: plain.stdoutFor[String(options.functionName)] }),
      });
    },
  }),
  requestNetworkIdAuto: vi.fn(),
}));
const mockPrint = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: mockPrint,
    setTimelineRendered: vi.fn(),
  },
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: vi.fn().mockResolvedValue(undefined) }));
// `repo checkout` forks through the shared pooled connection and deploys the new fork's key; neither is under test.
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: { acquire: vi.fn().mockResolvedValue({ release: vi.fn() }) },
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: vi.fn().mockResolvedValue(undefined),
  removeRepoKeyIfDeployed: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../utils/ssh-keygen.js', () => ({
  generateSSHKeyPair: () => ({ privateKey: 'priv', publicKey: 'pub' }),
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: vi.fn(),
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  handleError: (e: unknown) => {
    throw e;
  },
}));

const { configService } = await import('../../services/config/config-resources.js');
const { outputService } = await import('../../services/core/output.js');
const { renderLocalExecutionFailure } = await import('../../utils/local-execution-failures.js');
const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { TicketStore } = await import('../../services/jobs/ticket-store.js');
const { resolveStepHandler } = await import('../../services/jobs/steps.js');
const { runTicketSteps } = await import('../../services/jobs/run-job.js');
const { handleRepoCreate, registerRepoCreateDeleteCommands } = await import(
  '../repo-create-delete.js'
);
const { registerRepoPromoteCommand } = await import('../repo-promote.js');
const { registerRepoBranchingCommands } = await import('../repo-branching.js');
const { registerRepoPruneCommand } = await import('../repo-prune.js');
const { registerRepoTrimCommand } = await import('../repo-trim.js');
const { registerRepoContainerCommands } = await import('../repo-container.js');
const { registerExtendedRepoCommands } = await import('../repo-extended.js');
const { registerRepoMaintenanceCommands } = await import('../repo-maintenance.js');
await import('../repo-delta.js');
const { Command } = await import('commander');
const { commandRules } = await import('../../utils/command-rules.js');
const { setOutputFormat } = await import('../../utils/errors.js');

type Executed = {
  functionName: string;
  machineName?: string;
  params?: Record<string, unknown>;
  probe?: boolean;
  deferIdentityRefresh?: boolean;
  jobSteps?: { name: string; on: string; params: Record<string, unknown> }[];
};

const BACKGROUND = {
  success: true,
  exitCode: 0,
  durationMs: 0,
  state: 'running' as const,
  jobId: 'job-1',
  attached: false,
};
const FINISHED = { ...BACKGROUND, durationMs: 5, state: 'succeeded' as const, attached: true };
const FAILED = { ...FINISHED, success: false, exitCode: 1, state: 'failed' as const };

let dir: string;
let store: InstanceType<typeof TicketStore>;
let executed: Executed[];
let answer: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  plain.calls.length = 0;
  // A machine that uses no network number says so with an empty list.
  plain.stdoutFor = { network_used: '[]' };
  plain.answer = { success: true, exitCode: 0, durationMs: 0, state: 'succeeded', stdout: '' };
  mockListRepositories.mockResolvedValue([]);
  vi.mocked(configService.getRepository).mockResolvedValue(undefined);
  dir = mkdtempSync(join(tmpdir(), 'job-plan-repo-'));
  store = new TicketStore('test', dir);
  executed = [];
  answer = FINISHED;
  setCommandJobDeps({
    executor: () => ({
      execute: (options) => {
        executed.push(options as unknown as Executed);
        return Promise.resolve(answer as never);
      },
    }),
    store: () => store,
    stepDeps: () =>
      Promise.resolve({
        observer: { configName: 'test' },
        warn: () => undefined,
        claim: ({ steps }) =>
          Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
      }),
  });
});

afterEach(() => {
  setCommandJobDeps();
  rmSync(dir, { recursive: true, force: true });
  process.exitCode = 0;
});

describe('repo create (one job; rollback, identity refresh and schedules as steps)', () => {
  it('makes one job start for the machine and defers the identity refresh to a step', async () => {
    await handleRepoCreate('shop', { machine: 'm1', size: '5G' });

    expect(executed.map((o) => o.functionName)).toEqual(['repository_create']);
    expect(executed[0].deferIdentityRefresh).toBe(true);
    expect(executed[0].jobSteps?.map((s) => [s.name, s.on])).toEqual([
      ['rollbackCreate', 'failure'],
      ['identityRefresh', 'success'],
      ['reconcileBackupSchedules', 'success'],
    ]);
  });

  it('control: followed, the success steps run once and the rollback does not', async () => {
    await handleRepoCreate('shop', { machine: 'm1', size: '5G' });

    expect(mockRefreshIdentity).toHaveBeenCalledExactlyOnceWith('repository_create', 'm1', {
      repository: 'shop',
      size: '5G',
    });
    expect(mockReconcile).toHaveBeenCalledExactlyOnceWith('m1');
    expect(mockArchiveRepository).not.toHaveBeenCalled();
    expect(store.tickets()[0].acknowledged).toBe(true);
  });

  it('a failed job rolls the registration back and refreshes nothing', async () => {
    answer = FAILED;
    // Absent until the create registers it, then the registered record: the rollback step removes it by GUID.
    vi.mocked(configService.getRepository).mockImplementation(() => {
      const added = mockAddRepository.mock.calls[0]?.[1] as { repositoryGuid: string } | undefined;
      return Promise.resolve(
        added ? ({ repositoryGuid: added.repositoryGuid } as never) : undefined
      );
    });
    await handleRepoCreate('shop', { machine: 'm1', size: '5G' });

    expect(mockArchiveRepository).toHaveBeenCalledExactlyOnceWith('shop:latest');
    expect(mockRefreshIdentity).not.toHaveBeenCalled();
    expect(mockReconcile).not.toHaveBeenCalled();
  });

  it('under --background the ticket carries the plan, and the finished job refreshes the identity with its size', async () => {
    answer = BACKGROUND;
    await handleRepoCreate('shop', { machine: 'm1', size: '5G' });

    expect(mockRefreshIdentity).not.toHaveBeenCalled();
    expect(mockReconcile).not.toHaveBeenCalled();
    const ticket = store.tickets()[0];
    expect(ticket.steps.map((s) => s.name)).toEqual([
      'rollbackCreate',
      'identityRefresh',
      'reconcileBackupSchedules',
    ]);
    expect(ticket.stepsDone).toEqual([]);

    // The observer that sees the job finish (`rdc job wait`, the finished notice) runs the owed steps from the ticket's recorded params.
    expect(ticket.machine).toBe('m1');
    const report = await runTicketSteps(
      store,
      ticket,
      { state: 'succeeded', finishedAt: '2026-11-05T00:00:00Z' },
      {
        observer: { configName: 'test' },
        warn: () => undefined,
        claim: ({ steps }) =>
          Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
      }
    );
    expect(report.ran).toEqual(['identityRefresh', 'reconcileBackupSchedules']);
    expect(mockRefreshIdentity).toHaveBeenCalledExactlyOnceWith('repository_create', 'm1', {
      repository: 'shop',
      size: '5G',
    });
    expect(mockReconcile).toHaveBeenCalledTimes(1);
    expect(mockRemoveRepository).not.toHaveBeenCalled();
    expect(store.tickets()[0].stepsDone).toEqual(['identityRefresh', 'reconcileBackupSchedules']);
  });
});

type CommandT = InstanceType<typeof Command>;

/** Parse `repo <argv>` against the registered verbs; `admin` is `repo admin`. */
async function runVerb(
  register: (repo: CommandT, admin: CommandT) => void,
  ...argv: string[]
): Promise<void> {
  const program = new Command();
  program.exitOverride();
  const repo = program.command('repo');
  const admin = repo.command('admin');
  register(repo, admin);
  await program.parseAsync(['repo', ...argv], { from: 'user' });
}

const stepNames = (call: Executed): string[] => (call.jobSteps ?? []).map((s) => s.name);

describe('repo verbs outside J4: one job per machine, the follow-up as steps', () => {
  beforeEach(() => {
    // Every verb below acts on the repo `shop`, whose record the executor helper and the settle steps read.
    vi.mocked(configService.getRepository).mockImplementation((key: string) =>
      Promise.resolve(
        key === 'shop' || key === 'shop:latest'
          ? ({ repositoryGuid: 'g-shop', parentGuid: 'g-grand' } as never)
          : undefined
      )
    );
  });

  describe('repo delete', () => {
    const del = (repo: CommandT) => registerRepoCreateDeleteCommands(repo);

    it('makes one job with the settlement as its success step, and runs it when followed', async () => {
      const until = '2027-01-01T20:15:00Z';
      const kept = { guid: 'g-shop', until, earliestEnd: until, sizeOnlyHere: null };
      answer = { ...FINISHED, stdout: JSON.stringify(kept) };
      await runVerb(del, 'delete', 'shop:latest', '-y');

      expect(executed.map((o) => o.functionName)).toEqual(['repository_delete_keep']);
      expect(executed[0].machineName).toBe('m1');
      expect(stepNames(executed[0])).toEqual(['settleRepoDelete-guarded']);
      expect(settle.license).toHaveBeenCalledTimes(1);
      expect(mockReconcile).toHaveBeenCalledExactlyOnceWith('m1');
    });

    it('control: a ticket handed back early settles nothing and keeps the step', async () => {
      answer = BACKGROUND;
      await runVerb(del, 'delete', 'shop:latest', '-y');

      expect(settle.entry).not.toHaveBeenCalled();
      expect(mockReconcile).not.toHaveBeenCalled();
      expect(store.tickets()[0].steps.map((s) => s.name)).toEqual(['settleRepoDelete-guarded']);
    });

    it('control: a failed job settles nothing', async () => {
      answer = FAILED;
      await runVerb(del, 'delete', 'shop:latest', '-y');

      expect(settle.entry).not.toHaveBeenCalled();
    });
  });

  describe('repo promote', () => {
    const promote = (repo: CommandT) => registerRepoPromoteCommand(repo);
    beforeEach(() => {
      mockListRepositories.mockResolvedValue([
        { name: 'grand', config: { repositoryGuid: 'g-grand' } },
      ]);
    });

    it('makes one job whose success step moves the fork to the backup entry and re-renders the units', async () => {
      await runVerb(promote, 'promote', 'shop:latest', '-y');

      expect(executed.map((o) => o.functionName)).toEqual(['repository_promote']);
      expect(stepNames(executed[0])).toEqual([
        'settlePromote-guarded',
        'renewOutdatedLicence',
        'promoteStart-guarded',
      ]);
      const planned = 'shop:pre-promote-20261225';
      expect(mockKeepReplaced).toHaveBeenCalledExactlyOnceWith('shop:latest', 'g-shop', planned);
      expect(mockReconcile).toHaveBeenCalledExactlyOnceWith('m1');
    });

    it('control: a ticket handed back early swaps no config, and a failed job swaps none either', async () => {
      answer = BACKGROUND;
      await runVerb(promote, 'promote', 'shop:latest', '-y');
      expect(mockKeepReplaced).not.toHaveBeenCalled();
      expect(store.tickets()[0].steps.map((s) => s.name)).toEqual([
        'settlePromote-guarded',
        'renewOutdatedLicence',
        'promoteStart-guarded',
      ]);

      answer = FAILED;
      await runVerb(promote, 'promote', 'shop:latest', '-y');
      expect(mockKeepReplaced).not.toHaveBeenCalled();
    });
  });

  describe('repo checkout', () => {
    const checkout = (repo: CommandT) => registerRepoBranchingCommands(repo);
    beforeEach(() => {
      vi.mocked(configService.getRepository).mockImplementation((key: string) => {
        if (key === 'shop') {
          return Promise.resolve({
            repositoryGuid: 'g-shop',
            networkId: 7,
            credential: 'c',
            branches: { main: 'g-commit' },
          } as never);
        }
        if (key === 'g-commit') {
          return Promise.resolve({ repositoryGuid: 'g-commit', immutable: true } as never);
        }
        return Promise.resolve(undefined);
      });
    });

    it('makes one repository_fork job on the source machine, with the tip as its last step', async () => {
      await runVerb(checkout, 'checkout', 'main', '--from', 'shop', '--tag', 'w');

      expect(executed.map((o) => [o.functionName, o.machineName])).toEqual([
        ['repository_fork', 'm1'],
      ]);
      expect(executed[0].params).toMatchObject({ repository: 'g-commit' });
      // m1 binds no backup strategy, so the new fork moves no unit and no re-render is planned.
      expect(stepNames(executed[0])).toEqual([
        'rollbackFork',
        'identityRefresh',
        'advanceHeadCommit-guarded',
      ]);
      expect(store.tickets().map((ticket) => ticket.verb)).toEqual(['repo checkout']);
      expect(mockReconcile).not.toHaveBeenCalled();
    });

    it('control: a ticket handed back early records no tip and refreshes nothing, and a failed job none either', async () => {
      answer = BACKGROUND;
      await runVerb(checkout, 'checkout', 'main', '--from', 'shop', '--tag', 'w');
      expect(mockRefreshIdentity).not.toHaveBeenCalled();
      expect(mockReconcile).not.toHaveBeenCalled();
      expect(store.tickets()[0].steps.map((s) => s.name)).toContain('advanceHeadCommit-guarded');
      // Only the new fork's registration was written, and it carries no tip.
      expect(mockAddRepository).toHaveBeenCalledTimes(1);
      expect(mockAddRepository.mock.calls[0][1]).not.toHaveProperty('headCommit');

      answer = FAILED;
      mockRefreshIdentity.mockClear();
      await runVerb(checkout, 'checkout', 'main', '--from', 'shop', '--tag', 'w2');
      expect(mockRefreshIdentity).not.toHaveBeenCalled();
    });
  });

  describe('repo merge', () => {
    it('makes one job that sets the tip and then renews the license of the app that was merged into', async () => {
      vi.mocked(configService.getRepository).mockImplementation((key: string) =>
        Promise.resolve({ repositoryGuid: `g-${key}`, networkId: 7, credential: 'c' } as never)
      );
      const merge = (repo: CommandT) => registerRepoBranchingCommands(repo);
      await runVerb(merge, 'merge', 'shop', '--from', 'work');

      expect(executed.map((o) => o.functionName)).toEqual(['repository_merge']);
      expect(stepNames(executed[0])).toEqual(['advanceHeadCommit-guarded', 'renewOutdatedLicence']);
      const [ticket] = store.tickets();
      const licence = ticket.steps.find((s) => s.name === 'renewOutdatedLicence');
      expect(licence?.params).toEqual({ guid: `g-${String(executed[0].params?.repository)}` });
    });
  });

  describe('repo prune', () => {
    const prune = (repo: CommandT) => registerRepoPruneCommand(repo);
    const RECORD = JSON.stringify({ mode: '', classes: {}, estimate: 0, estimate_online: 0 });

    it('the ref form is one job whose table is the success step', async () => {
      answer = { ...FINISHED, stdout: RECORD };
      await runVerb(prune, 'prune', 'shop:latest');

      expect(executed.map((o) => o.functionName)).toEqual(['repository_docker_prune']);
      expect(stepNames(executed[0])).toEqual(['renderRepoPrune']);
      expect(mockPrint).toHaveBeenCalledWith(expect.any(Array), 'table');
    });

    it('control: a ticket handed back early prints no table', async () => {
      answer = { ...BACKGROUND, stdout: RECORD };
      await runVerb(prune, 'prune', 'shop:latest');

      expect(mockPrint).not.toHaveBeenCalled();
    });

    it('the machine survey stays client-driven: every call is an attached probe, none a ticketed job', async () => {
      plain.stdoutFor = {
        repository_list: '[{"name":"g1","mounted":true}]',
        repository_docker_prune: '{"mode":"","classes":{}}',
      };
      await runVerb(prune, 'prune', '-m', 'm1');

      expect(executed).toEqual([]);
      expect(plain.calls.map((c) => c.functionName)).toEqual([
        'repository_list',
        'repository_docker_prune',
      ]);
      expect(plain.calls.every((c) => c.probe === true)).toBe(true);
    });
  });

  describe('repo trim', () => {
    const trim = (repo: CommandT) => registerRepoTrimCommand(repo);

    it('the ref form is one job with the render as its step', async () => {
      answer = { ...FINISHED, stdout: '{"repos":[]}' };
      await runVerb(trim, 'trim', 'shop:latest');

      expect(executed.map((o) => o.functionName)).toEqual(['repository_trim']);
      expect(executed[0].params).toMatchObject({ name: 'g-shop' });
      expect(stepNames(executed[0])).toEqual(['renderRepoTrim']);
    });

    it('the -m form is one machine job without a repository, and a ticket handed back early renders nothing', async () => {
      answer = { ...FINISHED, stdout: '{"repos":[]}' };
      await runVerb(trim, 'trim', '-m', 'm1');
      expect(executed).toHaveLength(1);
      expect(executed[0].params?.name).toBeUndefined();
      expect(executed[0].machineName).toBe('m1');

      const renders = () =>
        vi
          .mocked(outputService.info)
          .mock.calls.filter(([text]) => String(text).includes('trim.noMountedRepos'));
      expect(renders()).toHaveLength(1);
      answer = { ...BACKGROUND, stdout: '{"repos":[]}' };
      await runVerb(trim, 'trim', '-m', 'm1');
      expect(renders()).toHaveLength(1);
    });
  });

  describe('repo exec and repo logs', () => {
    const container = (repo: CommandT) => registerRepoContainerCommands(repo);
    // Without a named container the verb first reads which ones there are: one read, no job.
    const look = 'container_list';
    const calls = () => plain.calls.map((c) => c.functionName);

    it('exec is one job with no steps, and the remote exit code is the result', async () => {
      answer = { ...FAILED, exitCode: 7 };
      await runVerb(container, 'exec', 'shop:latest', '--', 'test', '-f', '/x');

      expect(executed.map((o) => o.functionName)).toEqual(['container_exec']);
      expect(stepNames(executed[0])).toEqual([]);
      expect(calls()).toEqual([look]);
      expect(process.exitCode).toBe(7);
    });

    it('control: the interactive form keeps the terminal and starts no ticketed job', async () => {
      await runVerb(container, 'exec', 'shop:latest', '-i', '--', 'sh');

      expect(executed).toEqual([]);
      expect(calls()).toEqual([look, 'container_exec']);
    });

    it('logs is one read job, and the -f form streams without one', async () => {
      await runVerb(container, 'logs', 'shop:latest');
      expect(executed.map((o) => o.functionName)).toEqual(['container_logs']);
      expect(calls()).toEqual([look]);

      executed = [];
      plain.calls.length = 0;
      await runVerb(container, 'logs', 'shop:latest', '-f');
      expect(executed).toEqual([]);
      expect(calls()).toEqual([look, 'container_logs']);
    });
  });

  describe('repo resize, expand and the admin verbs (single calls, no steps)', () => {
    const extended = (repo: CommandT, admin: CommandT) => registerExtendedRepoCommands(repo, admin);

    const CASES: [string, string[], string][] = [
      ['repo resize', ['resize', 'shop:latest', '--size', '10G'], 'repository_resize'],
      ['repo expand', ['expand', 'shop:latest', '--size', '10G'], 'repository_expand'],
      ['repo admin validate', ['admin', 'validate', 'shop:latest'], 'repository_validate'],
      ['repo admin ownership', ['admin', 'ownership', 'shop:latest'], 'repository_ownership'],
      [
        'repo admin autostart enable',
        ['admin', 'autostart', 'enable', 'shop:latest'],
        'repository_autostart_enable',
      ],
      [
        'repo admin autostart disable',
        ['admin', 'autostart', 'disable', 'shop:latest'],
        'repository_autostart_disable',
      ],
    ];

    it.each(CASES)(
      '%s makes one job for the machine and no renet execute',
      async (_verb, argv, fn) => {
        await runVerb(extended, ...argv);

        expect(executed.map((o) => o.functionName)).toEqual([fn]);
        expect(executed[0].machineName).toBe('m1');
        expect(stepNames(executed[0])).toEqual(
          fn === 'repository_autostart_enable' ? ['warnWhatStaysDown'] : []
        );
        // repo resize probes the mount first (e704539f30), and behind autostart the machine is asked what it cannot start. Both only read.
        const reads: Partial<Record<string, string[]>> = {
          repository_resize: ['repository_list'],
          repository_autostart_enable: ['repository_autostart_list'],
        };
        expect(plain.calls.map((c) => c.functionName)).toEqual(reads[fn] ?? []);
      }
    );

    it('control: the job is recorded on a ticket under the verb name', async () => {
      await runVerb(extended, 'resize', 'shop:latest', '--size', '10G');

      expect(store.tickets().map((ticket) => ticket.verb)).toEqual(['repo resize']);
    });

    // With a name beside it, the file is taken: the website shows the command that way.
    it.each([[[]], [['--template', 'x']]])(
      'repo admin template apply with a file and %j makes one job carrying the file',
      async (named) => {
        const file = join(dir, 'tmpl.json');
        writeFileSync(file, '{"version":"2"}');
        const argv = ['admin', 'template', 'apply', 'shop:latest', ...named, '--file', file];
        await runVerb(extended, ...argv);

        expect(executed.map((o) => o.functionName)).toEqual(['repository_template_apply']);
        expect(stepNames(executed[0])).toEqual([]);
        // The app and its template are all that the engine takes.
        const tmpl = Buffer.from('{"version":"2"}').toString('base64');
        expect(executed[0].params).toEqual({ repository: 'shop:latest', tmpl });
        const said = vi.mocked(outputService.success).mock.calls.flat().join();
        expect(said).toContain('{"repository":"shop:latest","machine":"m1"}');
      }
    );

    it('repo admin template apply needs a name or a file, and its rule names both', () => {
      const [repo, admin] = [new Command('repo'), new Command('admin')];
      extended(repo, admin);
      const named = (parent: CommandT, name: string) =>
        parent.commands.find((c) => c.name() === name) as CommandT;
      const apply = named(named(admin, 'template'), 'apply');
      expect(commandRules(apply)).toEqual([{ kind: 'anyOf', names: ['template', 'file'] }]);
    });

    it('a machine that refuses a template: its sentence and its exit code are passed on', async () => {
      answer = { ...FAILED, exitCode: 7, error: 'the app is closed for a move' };
      const argv = ['admin', 'template', 'apply', 'shop:latest', '--template', 'app-postgres'];
      await runVerb(extended, ...argv);

      const [refused] = vi.mocked(renderLocalExecutionFailure).mock.calls[0];
      expect(refused).toMatchObject({ exitCode: 7, error: 'the app is closed for a move' });
      expect(vi.mocked(outputService.success)).not.toHaveBeenCalled();
    });

    it.each([
      [['--root-owned'], { root_owned: true }],
      [['--root-owned', '--dry-run'], { root_owned: true, dry_run: true }],
      [
        ['--root-owned', '--undo', '--uid', '1000'],
        { owner_uid: '1000', root_owned: true, undo: true },
      ],
    ])('repo admin ownership %j carries the root-owned params', async (flags, params) => {
      await runVerb(extended, 'admin', 'ownership', 'shop:latest', ...flags);

      expect(executed.map((o) => o.functionName)).toEqual(['repository_ownership']);
      expect(executed[0].params).toEqual({ repository: 'shop:latest', ...params });
    });

    describe('repo admin ownership --root-owned --dry-run renders the list without --debug', () => {
      const LIST = 'data/db/pg_hba.conf\ndata/cache\n';

      afterEach(() => {
        setOutputFormat('table');
      });

      it('captures the job output and prints each entry and the count in the table form', async () => {
        answer = { ...FINISHED, stdout: LIST };
        const written: string[] = [];
        const spy = vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
          written.push(String(chunk));
          return true;
        });

        try {
          await runVerb(extended, 'admin', 'ownership', 'shop:latest', '--root-owned', '--dry-run');
        } finally {
          spy.mockRestore();
        }

        expect((executed[0] as Executed & { captureOutput?: boolean }).captureOutput).toBe(true);
        expect(written.join('')).toBe(LIST);
        expect(outputService.info).toHaveBeenCalledWith(
          'commands.repo.admin.ownership.rootOwnedDryRunSummary:{"count":2,"repository":"shop:latest","machine":"m1"}'
        );
      });

      it('prints the list and the count as one object under -o json', async () => {
        answer = { ...FINISHED, stdout: LIST };
        setOutputFormat('json');

        await runVerb(extended, 'admin', 'ownership', 'shop:latest', '--root-owned', '--dry-run');

        expect(mockPrint).toHaveBeenCalledWith(
          {
            repository: 'shop:latest',
            machine: 'm1',
            dryRun: true,
            count: 2,
            entries: ['data/db/pg_hba.conf', 'data/cache'],
          },
          'json'
        );
      });

      it('keeps trailing spaces in a path and drops only a CR', async () => {
        answer = { ...FINISHED, stdout: 'data/with space \r\ndata/plain\n' };
        setOutputFormat('json');

        await runVerb(extended, 'admin', 'ownership', 'shop:latest', '--root-owned', '--dry-run');

        expect(mockPrint).toHaveBeenCalledWith(
          expect.objectContaining({ entries: ['data/with space ', 'data/plain'] }),
          'json'
        );
      });

      it('control: an empty dry run reports zero entries, and a real run captures nothing', async () => {
        answer = { ...FINISHED, stdout: '' };
        setOutputFormat('json');
        await runVerb(extended, 'admin', 'ownership', 'shop:latest', '--root-owned', '--dry-run');
        expect(mockPrint).toHaveBeenCalledWith(
          { repository: 'shop:latest', machine: 'm1', dryRun: true, count: 0, entries: [] },
          'json'
        );

        mockPrint.mockClear();
        executed = [];
        await runVerb(extended, 'admin', 'ownership', 'shop:latest', '--root-owned');
        expect(
          (executed[0] as Executed & { captureOutput?: boolean }).captureOutput
        ).toBeUndefined();
        expect(mockPrint).not.toHaveBeenCalled();
      });
    });

    it.each([[['--dry-run']], [['--undo']], [['--root-owned', '--dry-run', '--undo']]])(
      'repo admin ownership %j is refused before any job',
      async (flags) => {
        await expect(
          runVerb(extended, 'admin', 'ownership', 'shop:latest', ...flags)
        ).rejects.toThrow('commands.repo.admin.ownership.rootOwnedQualifiers');

        expect(executed).toEqual([]);
        expect(plain.calls).toEqual([]);
      }
    );

    it('the -m form of autostart enable is one machine job over the _all function', async () => {
      const program = new Command();
      program.exitOverride();
      const repo = program.command('repo');
      const admin = repo.command('admin');
      extended(repo, admin);
      const enable = admin.commands
        .find((c) => c.name() === 'autostart')
        ?.commands.find((c) => c.name() === 'enable');
      enable?.option('-m, --machine <name>');
      await program.parseAsync(['repo', 'admin', 'autostart', 'enable', '-m', 'm1'], {
        from: 'user',
      });

      expect(executed.map((o) => [o.functionName, o.machineName])).toEqual([
        ['repository_autostart_enable_all', 'm1'],
      ]);
      expect(stepNames(executed[0])).toEqual(['warnWhatStaysDown']);
    });

    it('repo admin autostart list is one read job with the table as its step', async () => {
      answer = { ...FINISHED, stdout: '{"service_installed":true,"repositories":[]}' };
      await runVerb(extended, 'admin', 'autostart', 'list', '-m', 'm1');

      expect(executed.map((o) => o.functionName)).toEqual(['repository_autostart_list']);
      expect(stepNames(executed[0])).toEqual(['renderAutostartList']);
      expect(vi.mocked(outputService.info)).toHaveBeenCalledWith(
        expect.stringContaining('autostart.list.service')
      );
    });

    it('control: a failed job renders no table', async () => {
      answer = FAILED;
      await runVerb(extended, 'admin', 'autostart', 'list', '-m', 'm1');

      expect(vi.mocked(outputService.info)).not.toHaveBeenCalledWith(
        expect.stringContaining('autostart.list.service')
      );
    });
  });

  describe('repo gc and repo admin fsck (the set is computed from the config)', () => {
    const maintenance = (repo: CommandT, admin: CommandT) =>
      registerRepoMaintenanceCommands(repo, admin);
    beforeEach(() => {
      mockListRepositories.mockResolvedValue([
        // A commit object: `repo commit` keys the record by its own GUID. A named immutable fork is a repository gc never collects.
        { name: 'g-c1', config: { repositoryGuid: 'g-c1', immutable: true } },
      ]);
      plain.answer = { ...plain.answer, stdout: '[{"name":"g-c1","mounted":false}]' };
    });

    it('gc reads the machine as an attached probe, then runs one repository_gc job for the set', async () => {
      answer = {
        ...FINISHED,
        stdout:
          '{"gc_result":{"guid":"g-c1","datastore":"/d","status":"deleted"}}\n{"gc_summary":{"total":1,"deleted":1,"skipped":0,"failed":0}}\n',
      };
      await runVerb(maintenance, 'gc', '-m', 'm1', '--apply');

      expect(plain.calls.map((c) => [c.functionName, c.probe])).toEqual([
        ['repository_list', true],
      ]);
      expect(executed.map((o) => [o.functionName, o.params])).toEqual([
        ['repository_gc', { candidates: 'g-c1' }],
      ]);
      expect(stepNames(executed[0])).toEqual(['reportRepoGc']);
      expect(vi.mocked(outputService.success)).toHaveBeenCalledWith(
        expect.stringContaining('gc.deleted')
      );
    });

    it('control: a gc job handed back as a ticket is counted as started, never as deleted', async () => {
      answer = BACKGROUND;
      await runVerb(maintenance, 'gc', '-m', 'm1', '--apply');

      expect(vi.mocked(outputService.success)).not.toHaveBeenCalledWith(
        expect.stringContaining('gc.deleted')
      );
      expect(vi.mocked(outputService.info)).toHaveBeenCalledWith(
        expect.stringContaining('gc.started')
      );
    });

    it('fsck is one repository_fsck job, with the report as a bound step', async () => {
      answer = {
        ...FINISHED,
        stdout: '{"fsck_present":{"datastore":"/d","guids":["g-c1"]}}\n',
      };
      await runVerb(maintenance, 'admin', 'fsck', '-m', 'm1');

      expect(plain.calls).toEqual([]);
      expect(executed.map((o) => [o.functionName, o.params])).toEqual([['repository_fsck', {}]]);
      expect(stepNames(executed[0])).toEqual(['reportRepoFsck']);
    });

    it('the report step names an orphan commit present on the machine that no ref reaches', async () => {
      const handler = await resolveStepHandler('reportRepoFsck');
      await handler({
        jobId: 'job-1',
        machine: 'm1',
        params: {},
        state: 'succeeded',
        output: '{"fsck_present":{"datastore":"/d","guids":["g-c1"]}}\n',
      });

      expect(vi.mocked(outputService.info)).toHaveBeenCalledWith(
        expect.stringContaining('fsck.orphanHeader')
      );
    });

    it('control: the report step names a ref whose object the machine does not hold', async () => {
      mockListRepositories.mockResolvedValue([
        { name: 'c1', config: { repositoryGuid: 'g-c1', immutable: true, headCommit: 'g-gone' } },
      ]);
      const handler = await resolveStepHandler('reportRepoFsck');
      await handler({
        jobId: 'job-1',
        machine: 'm1',
        params: {},
        state: 'succeeded',
        output: '{"fsck_present":{"datastore":"/d","guids":[]}}\n',
      });

      expect(vi.mocked(outputService.error)).toHaveBeenCalledWith(
        expect.stringContaining('fsck.danglingHeader')
      );
    });

    it('the report step fails when the output carries no fsck_present line, instead of reading every ref as missing', async () => {
      mockListRepositories.mockResolvedValue([
        { name: 'c1', config: { repositoryGuid: 'g-c1', immutable: true, headCommit: 'g-gone' } },
      ]);
      const handler = await resolveStepHandler('reportRepoFsck');
      for (const output of ['', 'a log line\n', '{"other":1}\n']) {
        await expect(
          handler({ jobId: 'job-1', machine: 'm1', params: {}, state: 'succeeded', output })
        ).rejects.toThrow('fsck.noReport');
      }
      expect(vi.mocked(outputService.error)).not.toHaveBeenCalled();
    });

    it('the report step fails when the config names no app, as nothing was compared then', async () => {
      mockListRepositories.mockResolvedValue([]);
      const handler = await resolveStepHandler('reportRepoFsck');
      const reported = (guids: string[]) =>
        handler({
          ...{ jobId: 'job-1', machine: 'm1', params: {}, state: 'succeeded' as const },
          output: `${JSON.stringify({ fsck_present: { datastore: '/d', guids } })}\n`,
        });
      await expect(reported(['g-c1'])).rejects.toThrow('fsck.nothingCompared');
      expect(vi.mocked(outputService.success)).not.toHaveBeenCalled();
      // Control: a machine that holds nothing is clean.
      await reported([]);
      expect(vi.mocked(outputService.success)).toHaveBeenCalled();
    });

    it('the report step fails when a datastore the job was asked to list never reported', async () => {
      mockListRepositories.mockResolvedValue([
        { name: 'c1', config: { repositoryGuid: 'g-c1', immutable: true, headCommit: 'g-gone' } },
      ]);
      const handler = await resolveStepHandler('reportRepoFsck');
      const base = { jobId: 'job-1', machine: 'm1', state: 'succeeded' as const };

      await expect(
        handler({
          ...base,
          params: { datastores: '/d,/named/' },
          output: '{"fsck_present":{"datastore":"/d","guids":[]}}\n',
        })
      ).rejects.toThrow('fsck.noReport');
      await handler({
        ...base,
        params: { datastores: '/d,/named/' },
        output:
          '{"fsck_present":{"datastore":"/d","guids":[]}}\n{"fsck_present":{"datastore":"/named","guids":[]}}\n',
      });
      expect(vi.mocked(outputService.error)).toHaveBeenCalledWith(
        expect.stringContaining('fsck.danglingHeader')
      );
    });

    it('a failed gc job still reports its per-candidate lines and names the failed count from the summary', async () => {
      answer = {
        ...FAILED,
        stdout:
          '{"gc_result":{"guid":"g-c1","datastore":"/d","status":"failed"}}\n{"gc_summary":{"total":3,"deleted":2,"skipped":0,"failed":1}}\n',
      };
      await runVerb(maintenance, 'gc', '-m', 'm1', '--apply');

      expect(vi.mocked(outputService.error)).toHaveBeenCalledWith(
        expect.stringContaining('gc.deleteFailed')
      );
      expect(vi.mocked(renderLocalExecutionFailure)).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('gc.partlyFailed:{"failed":1,"total":3}')
      );
    });

    it('control: a failed gc job with no summary keeps the all-candidates message', async () => {
      answer = FAILED;
      await runVerb(maintenance, 'gc', '-m', 'm1', '--apply');

      expect(vi.mocked(renderLocalExecutionFailure)).toHaveBeenCalledWith(
        expect.anything(),
        expect.stringContaining('gc.deleteFailed')
      );
    });

    it('the gc step warns when a succeeded job printed no summary, and stays quiet with one', async () => {
      const handler = await resolveStepHandler('reportRepoGc');
      await handler({ jobId: 'job-1', machine: 'm1', params: {}, state: 'succeeded', output: '' });
      expect(vi.mocked(outputService.warn)).toHaveBeenCalledWith(
        expect.stringContaining('gc.noSummary')
      );

      vi.mocked(outputService.warn).mockClear();
      await handler({
        jobId: 'job-1',
        machine: 'm1',
        params: {},
        state: 'succeeded',
        output: '{"gc_summary":{"total":1,"deleted":1,"skipped":0,"failed":0}}\n',
      });
      expect(vi.mocked(outputService.warn)).not.toHaveBeenCalled();
    });
  });

  describe('repo push: repository_commit_meta after an immutable push', () => {
    it('is the syncCommitMeta step, one call to the push target with no source datastore', async () => {
      const handler = await resolveStepHandler('syncCommitMeta');
      await handler({
        jobId: 'job-1',
        machine: 'm1',
        params: { target: 'm2', commit: 'c1', message: 'msg', parent: 'p1' },
        state: 'succeeded',
      });

      expect(plain.calls).toHaveLength(1);
      expect(plain.calls[0]).toMatchObject({
        functionName: 'repository_commit_meta',
        machineName: 'm2',
        params: { repository: 'c1', message: 'msg', commitParent: 'p1' },
      });
      expect(plain.calls[0].datastore).toBeUndefined();
    });
  });
});
