import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  format: 'table' as 'json' | 'table',
  execute: vi.fn(),
  print: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  fail: vi.fn(),
  repos: [] as { name: string; config: Record<string, unknown> }[],
}));

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getOutputFormat: () => mocks.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: async () => undefined }));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mocks.execute }),
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: mocks.fail,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { print: mocks.print, info: mocks.info, warn: mocks.warn },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: async () => mocks.repos,
    getRepositoryGuidMap: async () =>
      Object.fromEntries(mocks.repos.map(({ name, config }) => [config.repositoryGuid, name])),
  },
}));

const { registerGpuCommands } = await import('../machine/gpu.js');
const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { TicketStore } = await import('../../services/jobs/ticket-store.js');

const REPORT = {
  inventory: {
    platform: 'wsl',
    gpus: [
      {
        vendor: 'nvidia',
        index: 0,
        uuid: 'GPU-1',
        name: 'NVIDIA GeForce RTX 3060',
        driver_version: '616.56',
        memory_total: '12288 MiB',
      },
    ],
    specs: [
      { path: '/etc/cdi/nvidia.yaml', kind: 'nvidia.com/gpu', devices: ['nvidia.com/gpu=all'] },
    ],
  },
  recorded: true,
  grants: [
    {
      network_id: 2816,
      devices: [
        { name: 'nvidia.com/gpu=all', exclusive: true, granted_at: '2026-10-25T00:00:00Z' },
      ],
    },
  ],
};

const appOn = (machine: string, name: string) => ({
  name,
  config: { repositoryGuid: `guid-${name}`, networkId: 2816, placement: { machine } },
});

/** What the table says of who holds the device, for one grant with or without its mount. */
async function holderOf(mount?: string): Promise<string> {
  const grants = [{ ...REPORT.grants[0], ...(mount && { repo_mount_path: mount }) }];
  mocks.execute.mockResolvedValue({
    ...{ success: true, exitCode: 0, durationMs: 1, state: 'succeeded' },
    stdout: JSON.stringify({ ...REPORT, grants }),
  });
  await run();
  const [{ grantedTo }] = mocks.print.mock.calls.at(-1)?.[0] as { grantedTo: string }[];
  return grantedTo.replace(' (exclusive)', '');
}

async function run(): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerGpuCommands(program.command('machine'));
  await program.parseAsync(['machine', 'gpu', 'list', 'm1'], { from: 'user' });
}

let dir: string;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.format = 'table';
  mocks.repos = [appOn('m1', 'gpu-a')];
  mocks.execute.mockResolvedValue({
    success: true,
    exitCode: 0,
    durationMs: 1,
    state: 'succeeded',
    stdout: JSON.stringify(REPORT),
  });
  dir = mkdtempSync(join(tmpdir(), 'machine-gpu-list-'));
  const store = new TicketStore('test', dir);
  setCommandJobDeps({
    executor: () => ({ execute: mocks.execute }),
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
});

describe('rdc machine gpu list', () => {
  it('dispatches machine_gpu_list at the machine', async () => {
    await run();
    expect(mocks.execute.mock.calls[0][0]).toMatchObject({
      functionName: 'machine_gpu_list',
      machineName: 'm1',
    });
  });

  it('renders the GPUs and the devices with the repository that holds each', async () => {
    await run();
    const tables = mocks.print.mock.calls.map((c) => c[0]);
    expect(tables[0]).toEqual([
      {
        index: 0,
        vendor: 'nvidia',
        name: 'NVIDIA GeForce RTX 3060',
        driver: '616.56',
        memory: '12288 MiB',
      },
    ]);
    expect(tables[1]).toEqual([
      {
        device: 'nvidia.com/gpu=all',
        spec: '/etc/cdi/nvidia.yaml',
        grantedTo: 'gpu-a (exclusive)',
      },
    ]);
  });

  it('names the repository whose mount the grant has, wherever its own place is', async () => {
    mocks.repos = [appOn('m1', 'gpu-a'), appOn('m2', 'gpu-b')];
    expect(await holderOf(`${WK_DATASTORE_PATH}/mounts/guid-gpu-b`)).toBe('gpu-b');
  });

  it('one that the config does not have is told by its mount', async () => {
    const mount = `${WK_DATASTORE_PATH}/mounts/guid-other`;
    expect(await holderOf(mount)).toBe(mount);
  });

  it('a grant without a mount gets no name of a repository on another machine', async () => {
    mocks.repos = [appOn('m2', 'gpu-b')];
    expect(await holderOf()).toBe('network 2816');
    mocks.repos = [appOn('m1', 'gpu-a'), appOn('m2', 'gpu-b')];
    expect(await holderOf()).toBe('gpu-a');
  });

  it('prints the report itself for --json output', async () => {
    mocks.format = 'json';
    await run();
    expect(mocks.print).toHaveBeenCalledWith(REPORT, 'json');
  });

  it('says so when the machine has no GPUs and no recorded inventory', async () => {
    mocks.execute.mockResolvedValue({
      success: true,
      exitCode: 0,
      durationMs: 1,
      state: 'succeeded',
      stdout: JSON.stringify({ inventory: { gpus: [], specs: [] }, recorded: false, grants: [] }),
    });
    await run();
    expect(mocks.warn).toHaveBeenCalledWith('commands.machine.gpu.list.notRecorded');
    expect(mocks.info).toHaveBeenCalledWith('commands.machine.gpu.list.noGpus');
    expect(mocks.info).toHaveBeenCalledWith('commands.machine.gpu.list.noDevices');
    expect(mocks.print).not.toHaveBeenCalled();
  });

  it('reports a failed dispatch without rendering', async () => {
    mocks.execute.mockResolvedValue({
      success: false,
      exitCode: 1,
      durationMs: 1,
      state: 'failed',
      error: 'boom',
    });
    await run();
    expect(mocks.fail).toHaveBeenCalled();
    expect(mocks.print).not.toHaveBeenCalled();
  });
});
