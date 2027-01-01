/**
 * PLAN-detached-jobs J4, the successor class: `repo pull --up` runs `backup_pull` as its one job and carries the deploy
 * as the `pullDeploy` step. Under `--background` the command returns at the job start with the step on the ticket and
 * no `repository_up` started; followed, the step starts that job once; a failed pull starts none.
 *
 * `repo push` is the same shape: `backup_push` is the one job, the retained-base record is the `recordPushBase`
 * finalizer and an immutable commit's `repository_commit_meta` is the `syncCommitMeta` successor (J16).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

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
    addRepository: mockAddRepository,
    getRepositoryKey: (ref: string) => Promise.resolve(ref),
    getRepositoryMachine: vi.fn().mockResolvedValue('m1'),
  },
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () =>
    Promise.resolve({ name: 'app', repoKey: 'app', machineName: 'm1', tag: 'latest' }),
}));
vi.mock('../../utils/repo-ref-local.js', () => ({
  resolveRepoRefLocal: () =>
    Promise.resolve({ name: 'app', repoKey: 'app', machineName: 'm1', tag: 'latest' }),
}));
vi.mock('../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn().mockResolvedValue(undefined),
  CMD: new Proxy({}, { get: (_t, p) => String(p) }),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: vi.fn().mockResolvedValue(undefined),
  removeRepoKeyIfDeployed: vi.fn().mockResolvedValue(undefined),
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
    getCommandName: () => undefined,
  },
}));

const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { TicketStore } = await import('../../services/jobs/ticket-store.js');
const executorFactory = await import('../../services/executor/executor-factory.js');
const { registerRepoBackupCommands } = await import('../repo-backup.js');

type Executed = Record<string, unknown> & { functionName: string; jobSteps?: { name: string }[] };

const FINISHED = {
  success: true,
  exitCode: 0,
  durationMs: 5,
  state: 'succeeded' as const,
  jobId: 'job-1',
  attached: true,
  stdout: '',
};
const BACKGROUND = {
  ...FINISHED,
  durationMs: 0,
  state: 'running' as const,
  attached: false,
};
const FAILED = { ...FINISHED, success: false, exitCode: 1, state: 'failed' as const };

let dir: string;
let store: InstanceType<typeof TicketStore>;
let jobCalls: Executed[];
let upCalls: Executed[];
let answer: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  dir = mkdtempSync(join(tmpdir(), 'job-tails-backup-'));
  store = new TicketStore('test', dir);
  jobCalls = [];
  upCalls = [];
  answer = FINISHED;
  mockGetRepository.mockResolvedValue({ repositoryGuid: 'g-app', networkId: 7, credential: 'c' });
  setCommandJobDeps({
    executor: () => ({
      execute: (options) => {
        jobCalls.push(options as unknown as Executed);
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
  // The deploy leg is a plain executor call made by the step, outside the job seam.
  vi.spyOn(executorFactory, 'getExecutor').mockReturnValue({
    execute: (options) => {
      upCalls.push(options as unknown as Executed);
      return Promise.resolve(FINISHED as never);
    },
  });
});

afterEach(() => {
  setCommandJobDeps();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
  process.exitCode = 0;
});

async function runPush(argv: string[] = []): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerRepoBackupCommands(program.command('repo'));
  await program.parseAsync(['node', 'rdc', 'repo', 'push', 'app', '--to-machine', 'm2', ...argv]);
}

async function runPull(extra: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerRepoBackupCommands(program.command('repo'));
  await program.parseAsync([
    'node',
    'rdc',
    'repo',
    'pull',
    'app',
    '--from-machine',
    'm2',
    ...extra,
  ]);
}

describe('repo pull --up (a successor step: pullDeploy)', () => {
  it('under --background returns at the pull start, with the deploy on the ticket and not started', async () => {
    answer = BACKGROUND;
    await runPull(['--up']);

    expect(jobCalls.map((o) => o.functionName)).toEqual(['backup_pull']);
    expect(jobCalls[0].jobSteps?.map((s) => s.name)).toEqual([
      'renewOutdatedLicence',
      'reportTransfer',
      'pullDeploy-guarded',
    ]);
    expect(upCalls).toEqual([]);
    const [ticket] = store.tickets();
    expect(ticket.steps.map((s) => s.name)).toEqual([
      'renewOutdatedLicence',
      'reportTransfer',
      'pullDeploy-guarded',
    ]);
    expect(ticket.stepsDone).toEqual([]);
  });

  it('control: followed, the deploy starts exactly one repository_up with the mount', async () => {
    await runPull(['--up']);

    expect(jobCalls.map((o) => o.functionName)).toEqual(['backup_pull']);
    expect(upCalls.map((o) => o.functionName)).toEqual(['repository_up']);
    expect(upCalls[0].params).toMatchObject({ repository: 'app', mount: true });
    expect(store.tickets()[0].stepsDone).toEqual([
      'renewOutdatedLicence',
      'reportTransfer',
      'pullDeploy-guarded',
    ]);
  });

  it('a failed pull starts no deploy', async () => {
    answer = FAILED;
    await runPull(['--up']);

    // The pull was dispatched with the deploy planned, so the empty upCalls is the failure's doing and not an early exit.
    expect(jobCalls.map((o) => o.functionName)).toEqual(['backup_pull']);
    expect(jobCalls[0].jobSteps?.map((s) => s.name)).toEqual([
      'renewOutdatedLicence',
      'reportTransfer',
      'pullDeploy-guarded',
    ]);
    expect(upCalls).toEqual([]);
  });

  it('control: without --up the pull plans no deploy', async () => {
    await runPull([]);

    expect(jobCalls[0].jobSteps?.map((s) => s.name)).toEqual([
      'renewOutdatedLicence',
      'reportTransfer',
    ]);
    expect(upCalls).toEqual([]);
  });
});

const IMMUTABLE = {
  repositoryGuid: 'g-commit',
  networkId: 7,
  credential: 'c',
  immutable: true,
  commitMessage: 'snap',
  commitAuthor: 'me',
  commitParent: 'g-parent',
  grandGuid: 'g-grand',
};

describe('repo push (finalizer recordPushBase, successor syncCommitMeta)', () => {
  it('under --background returns at the push start, with the base record on the ticket and not written', async () => {
    answer = BACKGROUND;
    await runPush();

    expect(jobCalls.map((o) => o.functionName)).toEqual(['backup_push']);
    expect(jobCalls[0].machineName).toBe('m1');
    expect(jobCalls[0].params).toMatchObject({ to: 'm2', dest: 'g-app' });
    // The license is that of the app on the other machine.
    const licence = store.tickets()[0].steps.find((s) => s.name === 'renewOutdatedLicence');
    expect(licence?.params).toEqual({ guid: 'g-app', target: 'm2' });
    expect(jobCalls[0].jobSteps?.map((s) => s.name)).toEqual([
      'reportPushStats',
      'renewOutdatedLicence',
      'recordPushBase-guarded',
    ]);
    expect(upCalls).toEqual([]);
    expect(mockAddRepository).not.toHaveBeenCalled();
    const [ticket] = store.tickets();
    expect(ticket.steps.map((s) => s.name)).toEqual([
      'reportPushStats',
      'renewOutdatedLicence',
      'recordPushBase-guarded',
    ]);
    expect(ticket.stepsDone).toEqual([]);
  });

  it('control: followed, the retained base is recorded once, against the base the job retained', async () => {
    await runPush();

    const retained = (jobCalls[0].params as { retainBase: string }).retainBase;
    expect(mockAddRepository).toHaveBeenCalledTimes(1);
    expect(mockAddRepository.mock.calls[0][1]).toMatchObject({
      pushState: { m2: { verifiedBase: retained } },
    });
    expect(store.tickets()[0].stepsDone).toEqual([
      'reportPushStats',
      'renewOutdatedLicence',
      'recordPushBase-guarded',
    ]);
  });

  it('a failed push records no base and plans the same steps', async () => {
    answer = FAILED;
    await runPush();

    expect(jobCalls[0].jobSteps?.map((s) => s.name)).toEqual([
      'reportPushStats',
      'renewOutdatedLicence',
      'recordPushBase-guarded',
    ]);
    expect(mockAddRepository).not.toHaveBeenCalled();
    expect(store.tickets()[0].stepsDone).toEqual([]);
  });

  it('an immutable push under --background plans syncCommitMeta on the ticket and calls no machine for it', async () => {
    mockGetRepository.mockResolvedValue(IMMUTABLE);
    answer = BACKGROUND;
    await runPush();

    expect(jobCalls.map((o) => o.functionName)).toEqual(['backup_push']);
    expect(jobCalls[0].jobSteps?.map((s) => s.name)).toEqual([
      'reportPushStats',
      'renewOutdatedLicence',
      'recordPushBase-guarded',
      'syncCommitMeta',
    ]);
    const [ticket] = store.tickets();
    expect(ticket.steps.map((s) => s.name)).toContain('syncCommitMeta');
    expect(ticket.stepsDone).toEqual([]);
    expect(upCalls).toEqual([]);
  });

  it('control: an immutable push followed runs repository_commit_meta once, on the push target and with no datastore', async () => {
    mockGetRepository.mockResolvedValue(IMMUTABLE);
    await runPush();

    expect(upCalls.map((o) => o.functionName)).toEqual(['repository_commit_meta']);
    expect(upCalls[0].machineName).toBe('m2');
    expect(upCalls[0]).not.toHaveProperty('datastore');
    expect(upCalls[0].params).toEqual({
      repository: 'g-commit',
      message: 'snap',
      author: 'me',
      commitParent: 'g-parent',
      grandGuid: 'g-grand',
    });
  });

  it('control: a failed immutable push syncs no commit metadata', async () => {
    mockGetRepository.mockResolvedValue(IMMUTABLE);
    answer = FAILED;
    await runPush();

    expect(jobCalls[0].jobSteps?.map((s) => s.name)).toContain('syncCommitMeta');
    expect(upCalls).toEqual([]);
  });

  it('control: a mutable push plans no syncCommitMeta', async () => {
    await runPush();

    expect(jobCalls[0].jobSteps?.map((s) => s.name)).not.toContain('syncCommitMeta');
    expect(upCalls).toEqual([]);
  });
});
