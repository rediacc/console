import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../services/core/request-context.js';
import { VERSION } from '../../version.js';

const mocks = vi.hoisted(() => ({
  executeRepoFunction: vi.fn(),
  runCommandJob: vi.fn(),
  getRepository: vi.fn(),
  print: vi.fn(),
  isAgentEnvironment: vi.fn(),
  isRepoAllowedByGrandEnv: vi.fn(),
  isOverrideLegitimate: vi.fn(),
  overrideOrigin: vi.fn(() => 'agent'),
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    getOutputFormat: () => 'table',
    handleError: (error: unknown) => {
      throw error;
    },
  };
});
vi.mock('../_validate.js', () => ({ assertMachineExists: async () => undefined }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: async (ref: string) => ({
    name: ref,
    repoKey: `${ref}:latest`,
    machineName: 'm1',
  }),
  resolveRepoTarget: async ({ machine }: { machine?: string }) => ({ machineName: machine }),
}));
vi.mock('../../utils/repo-executor.js', () => ({
  executeRepoFunction: mocks.executeRepoFunction,
  recordedDatastoreMount: async () => WK_DATASTORE_PATH,
}));
vi.mock('../../services/jobs/command-job.js', () => ({
  runCommandJob: mocks.runCommandJob,
  pendingExitCode: () => undefined,
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: mocks.isAgentEnvironment }));
vi.mock('../../utils/grand-env.js', () => ({
  isRepoAllowedByGrandEnv: mocks.isRepoAllowedByGrandEnv,
}));
vi.mock('../../utils/process-ancestry.js', () => ({
  isOverrideLegitimate: mocks.isOverrideLegitimate,
  overrideOrigin: mocks.overrideOrigin,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { print: mocks.print, warn: vi.fn() },
}));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: async () => true }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: mocks.getRepository,
    listRepositories: async () => [
      { name: 'back', config: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
    ],
  },
}));

const { registerRepoPolicyCommand, cpuMaxCores, limitRows, limitParamsOf } = await import(
  '../repo-policy.js'
);
const { egressLine } = await import('../repo-policy-egress.js');
const { assertLineageTaken } = await import('../repo-policy-lineage.js');

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerRepoPolicyCommand(program.command('repo'));
  await program.parseAsync(['repo', 'policy', ...argv], { from: 'user' });
}

const GRANT_STDOUT = JSON.stringify({
  version: 1,
  repo_mount_path: `${WK_DATASTORE_PATH}/mounts/g-app`,
  limits: {
    memory_max: 1610612736,
    cpu_max: '250000 100000',
    io_max: { rbps: 209715200 },
    pids_max: 4096,
  },
  ram_volume: { size: 268435456 },
});

function limitCalls(): unknown[][] {
  return mocks.executeRepoFunction.mock.calls.filter((c) =>
    String(c[0]).startsWith('repository_limits_')
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isAgentEnvironment.mockReturnValue(false);
  mocks.isRepoAllowedByGrandEnv.mockReturnValue(false);
  mocks.isOverrideLegitimate.mockReturnValue(false);
  // A grand repository: no grandGuid of its own to differ from.
  mocks.getRepository.mockResolvedValue({ repositoryGuid: 'g-app' });
  mocks.executeRepoFunction.mockResolvedValue({ success: true, stdout: GRANT_STDOUT });
  mocks.runCommandJob.mockResolvedValue({ kind: 'finished', result: { success: true } });
});

describe('rdc repo policy set limit flags (PLAN-repo-resource-limits R5)', () => {
  it('accepts --memory-max and routes it to repository_limits_set, not the size policy', async () => {
    await run(['set', 'x', '--memory-max', '1G']);
    expect(limitCalls()).toHaveLength(1);
    const [fn, repoKey, machine, params, opts] = limitCalls()[0] as [
      string,
      string,
      string,
      Record<string, unknown>,
      { job: { verb: string; steps: { name: string }[] } },
    ];
    expect([fn, repoKey, machine]).toEqual(['repository_limits_set', 'x:latest', 'm1']);
    expect(params).toEqual({ memory_max: '1G', by: 'program' });
    expect(opts.job.verb).toBe('repo policy set');
    expect(opts.job.steps.map((s) => s.name)).toEqual(['renderLimitsResult']);
    expect(mocks.runCommandJob).not.toHaveBeenCalled();
  });

  it('sends every limit flag, and --force only alongside one', async () => {
    await run([
      'set',
      'x',
      '--memory-max',
      '10G',
      '--memory-high',
      '8G',
      '--cpu-max',
      '2.5',
      '--io-max',
      'rbps=200M,wbps=100M',
      '--pids-max',
      '4096',
      '--ram-volume',
      '8G',
      '--force',
    ]);
    expect(limitCalls()[0][3]).toEqual({
      memory_max: '10G',
      memory_high: '8G',
      cpu_max: '2.5',
      io_max: 'rbps=200M,wbps=100M',
      pids_max: '4096',
      ram_volume: '8G',
      force: true,
      by: 'program',
    });
    expect(limitParamsOf({ force: true })).toEqual({});
    expect(limitParamsOf({ clearLimits: true })).toEqual({ clear_limits: true });
  });

  it('runs both functions when size and limit flags are mixed', async () => {
    await run(['set', 'x', '--max-quota', '200G', '--clear-limits']);
    expect(mocks.runCommandJob).toHaveBeenCalledTimes(1);
    expect(mocks.runCommandJob.mock.calls[0][1].functionName).toBe('repository_policy_set');
    expect(limitCalls()[0][3]).toEqual({ clear_limits: true, by: 'program' });
  });

  it('says who orders the limits: a person at a terminal, or a program', async () => {
    const tty = process.stdin.isTTY;
    // A copy, so that an agent may set its limits.
    mocks.getRepository.mockResolvedValue({
      repositoryGuid: 'f-app',
      grandGuid: 'g-app',
      parentGuid: 'g-app',
    });
    const orders: unknown[] = [];
    try {
      for (const [terminal, agent] of [
        [true, false],
        [false, false],
        [true, true],
      ]) {
        process.stdin.isTTY = terminal;
        mocks.isAgentEnvironment.mockReturnValue(agent);
        await run(['set', 'x', '--memory-max', '1G']);
        orders.push((limitCalls().at(-1)?.[3] as { by?: string }).by);
      }
    } finally {
      process.stdin.isTTY = tty;
    }
    expect(orders).toEqual(['person', 'program', 'program']);
    expect(limitCalls()).toHaveLength(3);
  });

  it('keeps the size-only form on repository_policy_set alone', async () => {
    await run(['set', 'x', '--auto-trim', 'true', '--force']);
    expect(mocks.runCommandJob).toHaveBeenCalledTimes(1);
    expect(limitCalls()).toHaveLength(0);
  });

  it('refuses a limit flag without a ref', async () => {
    await expect(run(['set', '-m', 'm1', '--memory-max', '1G'])).rejects.toThrow(
      'commands.repo.policy.limitsNeedRef'
    );
    expect(mocks.executeRepoFunction).not.toHaveBeenCalled();
    expect(mocks.runCommandJob).not.toHaveBeenCalled();
  });

  it('refuses an agent a limit change on a grand repository without the operator override', async () => {
    mocks.isAgentEnvironment.mockReturnValue(true);
    await expect(run(['set', 'x', '--memory-max', '1G'])).rejects.toThrow(
      'errors.agent.limitsGrantBlocked'
    );
    mocks.isRepoAllowedByGrandEnv.mockReturnValue(true);
    await expect(run(['set', 'x', '--memory-max', '1G'])).rejects.toThrow(
      'errors.agent.limitsGrantOverride'
    );
    mocks.overrideOrigin.mockReturnValueOnce('unverified');
    await expect(run(['set', 'x', '--memory-max', '1G'])).rejects.toThrow(
      'errors.agent.limitsGrantUnverified'
    );
    expect(limitCalls()).toHaveLength(0);
    mocks.isOverrideLegitimate.mockReturnValue(true);
    await run(['set', 'x', '--memory-max', '1G']);
    expect(limitCalls()).toHaveLength(1);
  });

  it('lets an agent change a fork freely', async () => {
    mocks.isAgentEnvironment.mockReturnValue(true);
    mocks.getRepository.mockResolvedValue({
      repositoryGuid: 'g-fork',
      grandGuid: 'g-app',
      parentGuid: 'g-app',
    });
    await run(['set', 'x', '--memory-max', '1G']);
    expect(limitCalls()).toHaveLength(1);
  });
});

describe('rdc repo policy get <ref> adds the limits table', () => {
  it('runs repository_limits_show after the size policy for a ref, and not machine-wide', async () => {
    await run(['get', 'x']);
    expect(mocks.runCommandJob.mock.calls[0][1].functionName).toBe('repository_policy_get');
    expect(limitCalls().map((c) => c[0])).toEqual(['repository_limits_show']);

    vi.clearAllMocks();
    mocks.runCommandJob.mockResolvedValue({ kind: 'finished', result: { success: true } });
    await run(['get', '-m', 'm1']);
    expect(limitCalls()).toHaveLength(0);
  });

  it('renders the grant limits as rows, a missing limit as -', async () => {
    expect(cpuMaxCores('250000 100000')).toBe('2.5 cores');
    expect(cpuMaxCores('400000 100000')).toBe('4 cores');
    expect(cpuMaxCores('odd')).toBe('odd');
    const rows = await limitRows(JSON.parse(GRANT_STDOUT));
    expect(rows).toEqual([
      { limit: 'Memory max', value: '1.5G' },
      { limit: 'Memory high', value: '-' },
      { limit: 'CPU max', value: '2.5 cores' },
      { limit: 'I/O max', value: 'rbps=200M' },
      { limit: 'Pids max', value: '4096' },
      { limit: 'RAM volume', value: '256M' },
    ]);
    expect((await limitRows({})).every((r) => r.value === '-')).toBe(true);
  });
});

describe('rdc repo policy set --egress (PLAN-ai-security-fixes-mobile RV2)', () => {
  it('sends the egress spec to repository_policy_set for a fork, with no limits call', async () => {
    mocks.getRepository.mockResolvedValue({
      repositoryGuid: 'f-app',
      grandGuid: 'g-app',
      parentGuid: 'g-app',
    });
    await run(['set', 'x', '--egress', 'registry']);
    expect(mocks.runCommandJob).toHaveBeenCalledTimes(1);
    const [verb, call] = mocks.runCommandJob.mock.calls[0] as [
      string,
      { functionName: string; params: Record<string, unknown> },
    ];
    expect(verb).toBe('repo policy set');
    expect(call.functionName).toBe('repository_policy_set');
    expect(call.params).toEqual({
      name: 'f-app',
      grand: 'g-app',
      lineage_by: 'proven',
      egress: 'registry',
      through: `rdc ${VERSION}`,
    });
    expect(limitCalls()).toHaveLength(0);
  });

  it('refuses --egress on a grand repository and without a ref, before any dispatch', async () => {
    await expect(run(['set', 'x', '--egress', 'none'])).rejects.toThrow(
      'commands.repo.policy.egressGrand'
    );
    await expect(run(['set', '-m', 'm1', '--egress', 'none'])).rejects.toThrow(
      'commands.repo.policy.egressNeedsRef'
    );
    expect(mocks.runCommandJob).not.toHaveBeenCalled();
  });
});

describe('rdc repo policy set --egress-shells (worklist b8c5a61b)', () => {
  it('sends egress_shells to repository_policy_set for a fork, alone or beside --egress', async () => {
    mocks.getRepository.mockResolvedValue({
      repositoryGuid: 'f-app',
      grandGuid: 'g-app',
      parentGuid: 'g-app',
    });
    await run(['set', 'x', '--egress-shells', 'exempt']);
    await run(['set', 'x', '--egress', 'none', '--egress-shells', 'bound']);
    const params = mocks.runCommandJob.mock.calls.map(
      (c) => (c[1] as { params: Record<string, unknown> }).params
    );
    expect(params).toEqual([
      {
        name: 'f-app',
        grand: 'g-app',
        lineage_by: 'proven',
        egress_shells: 'exempt',
        through: `rdc ${VERSION}`,
      },
      {
        name: 'f-app',
        grand: 'g-app',
        lineage_by: 'proven',
        egress: 'none',
        egress_shells: 'bound',
        through: `rdc ${VERSION}`,
      },
    ]);
    expect(limitCalls()).toHaveLength(0);
  });

  it('refuses a grand repository, a missing ref and an unknown value, before any dispatch', async () => {
    await expect(run(['set', 'x', '--egress-shells', 'exempt'])).rejects.toThrow(
      'commands.repo.policy.egressGrand'
    );
    await expect(run(['set', '-m', 'm1', '--egress-shells', 'exempt'])).rejects.toThrow(
      'commands.repo.policy.egressShellsNeedsRef'
    );
    mocks.getRepository.mockResolvedValue({
      repositoryGuid: 'f-app',
      grandGuid: 'g-app',
      parentGuid: 'g-app',
    });
    await expect(run(['set', 'x', '--egress-shells', 'open'])).rejects.toThrow();
    expect(mocks.runCommandJob).not.toHaveBeenCalled();
  });
});

describe('rdc repo policy set in a served request', () => {
  /** One served request, with the passkey of a person for this run or without it. */
  function served(approved: boolean, argv: string[]): Promise<void> {
    const context: CommandRequestContext = {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      agent: true,
      proof: { sealed: true, approved },
    };
    return runInRequestContext(context, () => run(argv));
  }

  beforeEach(() => {
    mocks.getRepository.mockResolvedValue({
      repositoryGuid: 'g-fork',
      grandGuid: 'g-app',
      parentGuid: 'g-app',
    });
  });

  it.each([
    ['--egress', 'registry'],
    ['--egress-shells', 'exempt'],
  ])('%s %s needs the passkey for this run', async (option, value) => {
    const set = ['set', 'x', option, value];
    await expect(served(false, set)).rejects.toThrow('reachNeedsPasskey');
    expect(mocks.runCommandJob).not.toHaveBeenCalled();
    await served(true, set);
    expect(mocks.runCommandJob).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['--egress', 'none'],
    ['--egress-shells', 'bound'],
  ])('%s %s closes, and needs none', async (option, value) => {
    await served(false, ['set', 'x', option, value]);
    expect(mocks.runCommandJob).toHaveBeenCalledTimes(1);
  });
});

describe('rdc repo policy set --lineage', () => {
  const tty = process.stdin.isTTY;
  beforeEach(() => {
    process.stdin.isTTY = true;
  });
  afterEach(() => {
    process.stdin.isTTY = tty;
  });
  const made = { repositoryGuid: 'f-app', grandGuid: 'g-app', parentGuid: 'g-app' };
  const restored = { repositoryGuid: 'r-app', grandGuid: 'g-app' };
  const sent = () =>
    mocks.runCommandJob.mock.calls.map(
      (c) => (c[1] as { params: Record<string, unknown> }).params.grand
    );
  const by = () =>
    mocks.runCommandJob.mock.calls.map(
      (c) => (c[1] as { params: Record<string, unknown> }).params.lineage_by
    );

  it('states a fork by itself only for a record that repo fork made', async () => {
    mocks.getRepository.mockResolvedValue(made);
    await run(['set', 'x', '--auto-grow', 'false']);
    mocks.getRepository.mockResolvedValue(restored);
    await run(['set', 'x', '--auto-grow', 'false']);
    expect(sent()).toEqual(['g-app', undefined]);
    expect(by()).toEqual(['proven', undefined]);
  });

  it('lets a person say what a restored copy is, both ways', async () => {
    mocks.getRepository.mockResolvedValue(restored);
    await run(['set', 'x', '--lineage', 'fork']);
    await run(['set', 'x', '--lineage', 'original']);
    expect(sent()).toEqual(['g-app', 'r-app']);
    expect(by()).toEqual(['person', 'person']);
  });

  it('does not report success for a renet that ignored the statement', () => {
    expect(() => assertLineageTaken({ lineage: 'original' }, 'original', 'x')).not.toThrow();
    expect(() => assertLineageTaken({}, 'original', 'x')).toThrow('lineageNotTaken');
    expect(() => assertLineageTaken({ lineage: 'fork' }, 'original', 'x')).toThrow();
  });

  it('refuses to call a fork an original, and an original a fork', async () => {
    mocks.getRepository.mockResolvedValue(made);
    await expect(run(['set', 'x', '--lineage', 'original'])).rejects.toThrow('lineageIsFork');
    mocks.getRepository.mockResolvedValue({ repositoryGuid: 'g-app' });
    await expect(run(['set', 'x', '--lineage', 'fork'])).rejects.toThrow('lineageNoParent');
    await expect(run(['set', '-m', 'm1', '--lineage', 'fork'])).rejects.toThrow('lineageNeedsRef');
    expect(mocks.runCommandJob).not.toHaveBeenCalled();
  });
});

describe('egressLine', () => {
  it('adds the shells line to a restricting policy, never to an open one', () => {
    expect(egressLine({ egress: 'registry', egress_shells: 'exempt' })).toContain(
      'commands.repo.policy.egress.shellsExempt'
    );
    expect(
      egressLine({ egress: { effective: 'registry', enforced: true, shells: 'bound' } })
    ).toContain('commands.repo.policy.egress.shellsBound');
    expect(egressLine({ egress: { effective: 'open', shells: 'exempt' } })).not.toContain('shells');
    expect(egressLine({ egress: 'none' })).not.toContain('shells');
    // The set answer follows the same rule: an open policy binds nothing, so no shells line.
    expect(egressLine({ egress: 'open', egress_shells: 'exempt' })).not.toContain('shells');
  });

  it('reads the set answer (a string) and the get answer (an object)', () => {
    expect(egressLine({ egress: 'registry', egress_pending: 'later' })).toContain(
      'commands.repo.policy.egress.pending'
    );
    expect(egressLine({ egress: 'none', egress_result: {} })).toContain(
      'commands.repo.policy.egress.enforced'
    );
    expect(egressLine({ egress: { effective: 'open', enforced: false } })).toContain(
      'commands.repo.policy.egress.effective'
    );
    expect(egressLine({ egress: { error: 'bad json' } })).toContain(
      'commands.repo.policy.egress.unreadable'
    );
    expect(egressLine({ effective: {} })).toBeUndefined();
  });
});
