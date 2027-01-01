import { WK_INFRA_DOMAIN } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../services/core/request-context.js';

const mocks = vi.hoisted(() => ({
  executeRepoFunction: vi.fn(),
  setRepositoryGpuDevices: vi.fn(),
  getRepository: vi.fn(),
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
    handleError: (error: unknown) => {
      throw error;
    },
  };
});
vi.mock('../_validate.js', () => ({ assertMachineExists: async () => undefined }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: async () => ({ name: 'app', repoKey: 'app:latest', machineName: 'm1' }),
}));
vi.mock('../../utils/repo-executor.js', () => ({
  executeRepoFunction: mocks.executeRepoFunction,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: mocks.getRepository,
    setRepositoryGpuDevices: mocks.setRepositoryGpuDevices,
  },
}));

const { registerRepoGpuCommands } = await import('../repo-gpu.js');

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerRepoGpuCommands(program.command('repo'));
  await program.parseAsync(['repo', 'gpu', ...argv], { from: 'user' });
  await settleJobSteps();
}

/** The mirror is the job's `mirrorGpuGrants` step: run the planned steps the way a finished job owes them (success only). */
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

const GRANT_STDOUT = JSON.stringify({
  devices: [
    { name: 'nvidia.com/gpu=all', exclusive: true },
    { name: `${WK_INFRA_DOMAIN}/dri=renderD128` },
  ],
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getRepository.mockResolvedValue({ gpuDevices: ['nvidia.com/gpu=all'] });
  mocks.executeRepoFunction.mockResolvedValue({ success: true, stdout: GRANT_STDOUT });
});

describe('rdc repo gpu grant|revoke', () => {
  it('grant dispatches repository_gpu_grant with the device and exclusivity', async () => {
    await run(['grant', 'app', '--device', 'nvidia.com/gpu=all', '--exclusive']);
    const [fn, repoKey, machine, params] = mocks.executeRepoFunction.mock.calls[0];
    expect([fn, repoKey, machine]).toEqual(['repository_gpu_grant', 'app:latest', 'm1']);
    expect(params).toEqual({ device: 'nvidia.com/gpu=all', exclusive: true });
  });

  it('grant mirrors the device names renet reports into state.repos', async () => {
    await run(['grant', 'app', '--device', `${WK_INFRA_DOMAIN}/dri=renderD128`]);
    expect(mocks.setRepositoryGpuDevices).toHaveBeenCalledWith('app:latest', [
      'nvidia.com/gpu=all',
      `${WK_INFRA_DOMAIN}/dri=renderD128`,
    ]);
  });

  it('revoke dispatches repository_gpu_revoke without exclusivity and updates the mirror', async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({ devices: [] }),
    });
    await run(['revoke', 'app', '--device', 'nvidia.com/gpu=all']);
    const [fn, , , params] = mocks.executeRepoFunction.mock.calls[0];
    expect(fn).toBe('repository_gpu_revoke');
    expect(params).toEqual({ device: 'nvidia.com/gpu=all' });
    expect(mocks.setRepositoryGpuDevices).toHaveBeenCalledWith('app:latest', []);
  });

  it('falls back to editing the mirror when the output carries no grant', async () => {
    mocks.executeRepoFunction.mockResolvedValue({ success: true, stdout: 'ok' });
    await run(['revoke', 'app', '--device', 'nvidia.com/gpu=all']);
    expect(mocks.setRepositoryGpuDevices).toHaveBeenCalledWith('app:latest', []);
  });

  it('falls back to editing the mirror when the output is JSON without a devices list', async () => {
    mocks.executeRepoFunction.mockResolvedValue({ success: true, stdout: '{}' });
    await run(['revoke', 'app', '--device', 'nvidia.com/gpu=all']);
    expect(mocks.setRepositoryGpuDevices).toHaveBeenCalledWith('app:latest', []);
    mocks.setRepositoryGpuDevices.mockClear();
    await run(['grant', 'app', '--device', 'x/dri=2']);
    expect(mocks.setRepositoryGpuDevices).toHaveBeenCalledWith('app:latest', [
      'nvidia.com/gpu=all',
      'x/dri=2',
    ]);
  });

  it("reads `devices: null` as renet's empty grant, not as a missing listing", async () => {
    mocks.executeRepoFunction.mockResolvedValue({
      success: true,
      stdout: JSON.stringify({ devices: null }),
    });
    await run(['revoke', 'app', '--device', 'x/dri=2']);
    expect(mocks.setRepositoryGpuDevices).toHaveBeenCalledWith('app:latest', []);
  });

  it('leaves the mirror alone when the dispatch fails', async () => {
    mocks.executeRepoFunction.mockResolvedValue({ success: false });
    await run(['grant', 'app', '--device', 'nvidia.com/gpu=all']);
    expect(mocks.setRepositoryGpuDevices).not.toHaveBeenCalled();
  });

  it('a served grant needs the passkey for this run, and taking it back does not', async () => {
    const grant = ['grant', 'app', '--device', 'nvidia.com/gpu=all'];
    await expect(served(false, grant)).rejects.toThrow('reachNeedsPasskey');
    expect(mocks.executeRepoFunction).not.toHaveBeenCalled();
    await served(true, grant);
    await served(false, ['revoke', 'app', '--device', 'nvidia.com/gpu=all']);
    expect(mocks.executeRepoFunction.mock.calls.map(([fn]) => fn)).toEqual([
      'repository_gpu_grant',
      'repository_gpu_revoke',
    ]);
  });

  it('requires --device', async () => {
    await expect(run(['grant', 'app'])).rejects.toThrow(/device/);
    expect(mocks.executeRepoFunction).not.toHaveBeenCalled();
  });
});
