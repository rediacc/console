import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  executeRepoFunction: vi.fn(),
  getRepository: vi.fn(),
  resolveRepoRef: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  print: vi.fn(),
  format: 'table' as string,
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
    getOutputFormat: () => mocks.format,
    handleError: (error: unknown) => {
      throw error;
    },
  };
});
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: mocks.info, warn: mocks.warn, print: mocks.print, error: vi.fn() },
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: async () => undefined }));
vi.mock('../../utils/repo-target.js', () => ({ resolveRepoRef: mocks.resolveRepoRef }));
vi.mock('../../utils/repo-executor.js', () => ({
  executeRepoFunction: mocks.executeRepoFunction,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: mocks.getRepository },
}));

const { registerRepoFreezeCommands, freezeLine, routeSwitchLine } = await import(
  '../repo-freeze.js'
);

const GRAND = { repositoryGuid: 'g-1', networkId: 2816 };
const FORK = { repositoryGuid: 'f-1', grandGuid: 'g-1', networkId: 2880 };
const OTHER = { repositoryGuid: 'o-1', grandGuid: 'x-9', networkId: 2944 };

const REFS: Record<string, { name: string; repoKey: string; machineName: string }> = {
  app: { name: 'app', repoKey: 'app:latest', machineName: 'm1' },
  'app:blue': { name: 'app:blue', repoKey: 'app:blue', machineName: 'm1' },
  'app:far': { name: 'app:far', repoKey: 'app:far', machineName: 'm2' },
  other: { name: 'other', repoKey: 'other:latest', machineName: 'm1' },
};
const CONFIGS: Record<string, unknown> = {
  'app:latest': GRAND,
  'app:blue': FORK,
  'app:far': FORK,
  'other:latest': OTHER,
};

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerRepoFreezeCommands(program.command('repo'));
  await program.parseAsync(['repo', ...argv], { from: 'user' });
  await settleJobSteps();
}

/** Run the job's planned success steps the way a finished job owes them. */
async function settleJobSteps(): Promise<void> {
  const call = mocks.executeRepoFunction.mock.calls.at(-1);
  if (!call) return;
  const result = (await mocks.executeRepoFunction.mock.results.at(-1)?.value) as {
    success: boolean;
    stdout?: string;
  };
  if (!result.success) return;
  const { resolveStepHandler } = await import('../../services/jobs/steps.js');
  for (const step of call[4].job.steps as { name: string; params: Record<string, string> }[]) {
    const handler = await resolveStepHandler(step.name);
    await handler({
      jobId: '',
      machine: 'm1',
      params: step.params,
      state: 'succeeded',
      output: result.stdout,
    });
  }
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.format = 'table';
  mocks.resolveRepoRef.mockImplementation(async (ref: string) => REFS[ref]);
  mocks.getRepository.mockImplementation(async (key: string) => CONFIGS[key]);
});

describe('rdc repo freeze|thaw', () => {
  it('freeze dispatches repository_freeze with the page and max params and prints the record', async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({
        frozen: true,
        frozenAt: '2026-12-01T10:00:00Z',
        expiresAt: '2026-12-01T10:45:00Z',
        maintenancePage: true,
        hosts: ['app.example.com'],
        pausedCount: 2,
      }),
    });
    await run(['freeze', 'app', '--maintenance-page', '--max', '45m']);
    const [fn, repoKey, machine, params, opts] = mocks.executeRepoFunction.mock.calls[0];
    expect([fn, repoKey, machine]).toEqual(['repository_freeze', 'app:latest', 'm1']);
    expect(params).toEqual({ maintenance_page: true, max: '45m' });
    expect(opts.job.verb).toBe('repo freeze');
    expect(mocks.info.mock.calls[0][0]).toContain('commands.repo.freeze.statusPage');
    expect(mocks.info.mock.calls[0][0]).toContain('"paused":"2"');
    expect(mocks.info.mock.calls[1][0]).toContain('app.example.com');
  });

  it('freeze without flags sends no params, and json output prints the record as data', async () => {
    mocks.format = 'json';
    const record = { frozen: true, pausedCount: 0, hosts: [] };
    mocks.executeRepoFunction.mockResolvedValue({ success: true, stdout: JSON.stringify(record) });
    await run(['freeze', 'app']);
    expect(mocks.executeRepoFunction.mock.calls[0][3]).toEqual({});
    expect(mocks.print).toHaveBeenCalledWith(record, 'json');
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it('thaw reports what it resumed and warns about containers gone since the freeze', async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({ wasFrozen: true, resumed: ['a', 'b'], missing: ['c'] }),
    });
    await run(['thaw', 'app']);
    expect(mocks.executeRepoFunction.mock.calls[0].slice(0, 4)).toEqual([
      'repository_thaw',
      'app:latest',
      'm1',
      {},
    ]);
    expect(mocks.info.mock.calls[0][0]).toContain('commands.repo.thaw.resumed');
    expect(mocks.info.mock.calls[0][0]).toContain('"count":"2"');
    expect(mocks.warn.mock.calls[0][0]).toContain('"containers":"c"');
  });

  it('thaw of a repository that was not frozen says so', async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({ wasFrozen: false, resumed: null, missing: null }),
    });
    await run(['thaw', 'app']);
    expect(mocks.info).toHaveBeenCalledWith('commands.repo.thaw.notFrozen');
  });

  it('refuses a kube repository', async () => {
    mocks.resolveRepoRef.mockResolvedValue({ ...REFS.app, kubeCluster: 'c1' });
    await expect(run(['freeze', 'app'])).rejects.toThrow('errors.cluster.dockerOnlyVerb');
    expect(mocks.executeRepoFunction).not.toHaveBeenCalled();
  });
});

describe('rdc repo route switch|reset', () => {
  it('switch sends the fork GUID and network ID with the parent as the repository', async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({
        action: 'switched',
        switch: { parent_guid: 'g-1', parent_name: 'app', fork_guid: 'f-1', fork_name: 'app:blue' },
        rewritten: ['svc-a', 'svc-b'],
        unmatched: ['svc-c'],
        pending: [],
        router_applied: true,
      }),
    });
    await run(['route', 'switch', 'app', '--to', 'app:blue']);
    const [fn, repoKey, machine, params] = mocks.executeRepoFunction.mock.calls[0];
    expect([fn, repoKey, machine]).toEqual(['repository_route_switch', 'app:latest', 'm1']);
    expect(params).toEqual({ to: 'f-1', fork_network_id: 2880 });
    expect(mocks.info.mock.calls[0][0]).toContain('commands.repo.route.switch.switched');
    expect(mocks.info.mock.calls[0][0]).toContain('"count":"2"');
    expect(mocks.warn.mock.calls[0][0]).toContain('"services":"svc-c"');
  });

  it('switch refuses a target that is not a fork of the parent, before dispatch', async () => {
    await expect(run(['route', 'switch', 'app', '--to', 'other'])).rejects.toThrow(
      'commands.repo.route.switch.notAFork'
    );
    await expect(run(['route', 'switch', 'app', '--to', 'app'])).rejects.toThrow(
      'commands.repo.route.switch.notAFork'
    );
    expect(mocks.executeRepoFunction).not.toHaveBeenCalled();
  });

  it('switch refuses a fork named as the parent and a fork on another machine', async () => {
    await expect(run(['route', 'switch', 'app:blue', '--to', 'app:blue'])).rejects.toThrow(
      'commands.repo.route.switch.parentIsFork'
    );
    await expect(run(['route', 'switch', 'app', '--to', 'app:far'])).rejects.toThrow(
      'commands.repo.route.switch.otherMachine'
    );
    expect(mocks.executeRepoFunction).not.toHaveBeenCalled();
  });

  it('switch names an unreachable router as a warning', async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({
        action: 'switched',
        switch: { parent_guid: 'g-1', fork_guid: 'f-1' },
        rewritten: [],
        router_error: 'connection refused',
        router_applied: false,
      }),
    });
    await run(['route', 'switch', 'app', '--to', 'app:blue']);
    expect(mocks.warn.mock.calls.at(-1)?.[0]).toContain('commands.repo.route.routerUnreachable');
  });

  it('reset dispatches repository_route_reset and reports a missing switch', async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({ action: 'none', rewritten: null, router_applied: true }),
    });
    await run(['route', 'reset', 'app']);
    expect(mocks.executeRepoFunction.mock.calls[0].slice(0, 4)).toEqual([
      'repository_route_reset',
      'app:latest',
      'm1',
      {},
    ]);
    expect(mocks.info).toHaveBeenCalledWith('commands.repo.route.reset.none');
  });

  it('reset reports a reset only for the action reset, never for a missing or unknown one', async () => {
    const reset = (action?: string) => {
      mocks.info.mockClear();
      mocks.executeRepoFunction.mockResolvedValue({
        success: true,
        stdout: JSON.stringify({
          ...(action ? { action } : {}),
          switch: { parent_guid: 'g-1', parent_name: 'app' },
          router_applied: true,
        }),
      });
      return run(['route', 'reset', 'app']);
    };
    await reset('reset');
    expect(mocks.info.mock.calls[0][0]).toContain('commands.repo.route.reset.reset');
    await reset();
    expect(mocks.info).not.toHaveBeenCalled();
    await reset('rewound');
    expect(mocks.info).not.toHaveBeenCalled();
  });
});

describe('freeze and route status lines', () => {
  it('names an expired freeze apart from a live one', () => {
    expect(freezeLine({ frozen: true, expired: true, pausedCount: 1 })).toContain(
      'commands.repo.freeze.statusExpired'
    );
    expect(freezeLine({ frozen: true, pausedCount: 1 })).toContain('commands.repo.freeze.status:');
  });

  it('names the other side of a route switch from either role', () => {
    const s = { parent_guid: 'g-1', parent_name: 'app', fork_guid: 'f-1', switched_at: 't' };
    expect(routeSwitchLine({ ...s, role: 'parent' })).toContain('commands.repo.route.statusParent');
    expect(routeSwitchLine({ ...s, role: 'fork' })).toContain('"parent":"app"');
    expect(routeSwitchLine({ ...s, role: 'fork', parent_name: '' })).toContain('"parent":"g-1"');
  });
});
