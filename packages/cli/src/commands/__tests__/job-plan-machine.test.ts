/**
 * PLAN-detached-jobs J18: the converted machine verbs each run as ONE machine job with their tails as ticket steps.
 * `machine setup` keeps the bootstrap upload outside the job (renet must be on the machine before its own `setup`
 * runs), then starts one `setup` command-kind job; `machine gpu list`, `converge` and `restart-services` make one job
 * and render in a step. The executor is a recording fake behind the runCommandJob seam.
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from './job-deps.js';

const mocks = vi.hoisted(() => ({
  format: 'table' as 'json' | 'table' | 'yaml',
  print: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  setExitCode: vi.fn(),
  acquireRemoteRenet: vi.fn(),
  order: [] as string[],
  stepWarnings: [] as string[],
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getOutputFormat: () => mocks.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: async () => undefined }));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    found: (code: number) => mocks.setExitCode(code),
    notChecked: (code: number) => mocks.setExitCode(code),
    print: mocks.print,
    info: mocks.info,
    success: mocks.success,
    warn: mocks.warn,
    error: mocks.error,
  },
}));
vi.mock('../../services/core/request-context.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  setExitCode: mocks.setExitCode,
  writeStdout: vi.fn(),
  writeStderr: vi.fn(),
}));
const contactMock = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('../../services/account/license-contact.js', () => ({
  confirmLicenseContact: contactMock,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve([]),
    getRepositoryGuidMap: () => Promise.resolve({}),
    // m1 is registered with a datastore for every test in this file: machine health reads it into the list-all args
    // (see the health test), and setup and provision only need the machine to exist.
    getLocalConfig: async () => ({
      sshPrivateKey: 'key',
      sshPublicKey: 'ssh-ed25519 AAAA',
      ssh: {},
      machines: { m1: { ip: '10.0.0.1', datastore: '/mnt/ds' } },
    }),
    getLocalMachine: async () => ({ ip: '10.0.0.1' }),
    listRepositories: async () => [],
    getCurrent: async () => ({
      resources: { cloudProviders: { hetzner: { provider: 'hetzner' } } },
    }),
    addMachine: vi.fn(async () => undefined),
    updateMachine: vi.fn(async () => undefined),
  },
}));
// The tofu leg runs locally and stays out of the job; these stand in for the binary, the plan and the SSH wait.
vi.mock('../../services/tofu/executor.js', () => ({
  TofuExecutor: class {
    static resolveBinary = vi.fn(async () => undefined);
    writeConfig = async () => undefined;
    init = async () => undefined;
    apply = async () => undefined;
    getOutputs = async () => ({ ipv4: { value: '203.0.113.7' } });
  },
}));
vi.mock('../../services/tofu/provider-resolver.js', () => ({
  resolveProviderMapping: () => ({ defaults: {}, regionAttr: 'region' }),
}));
vi.mock('../../services/tofu/tf-generator.js', () => ({ generateTfJson: () => ({}) }));
vi.mock('../../services/renet/machine-bootstrap.js', () => ({
  scanHostKeys: () => Promise.reject(new Error('host-key scan is not exercised here')),
  waitForSSH: async () => undefined,
}));
vi.mock('../../services/renet/renet-execution.js', () => ({
  acquireRemoteRenet: mocks.acquireRemoteRenet,
  readSSHKey: vi.fn(),
}));
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: { acquireFor: vi.fn(), acquire: vi.fn() },
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: vi.fn(),
}));
vi.mock('../../services/machine/machine-remove-guard.js', () => ({ guardMachineRemoval: vi.fn() }));
vi.mock('../../services/provision/infra-provision.js', () => ({
  pushInfraConfig: vi.fn(),
  removeMachineDnsRecords: vi.fn(),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({ deployAllRepoKeys: vi.fn() }));
// machine health folds `repository_health --all --strict` (G4) through the executor, outside the list-all job.
const repoHealthCalls = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('../../services/executor/executor-factory.js', async (orig) => ({
  ...(await orig<typeof import('../../services/executor/executor-factory.js')>()),
  getExecutor: () => ({
    execute: (options: Record<string, unknown>) => {
      repoHealthCalls.push(options);
      return Promise.resolve({
        success: true,
        stdout: JSON.stringify({ repositories: [{ guid: 'g1', name: 'app', level: 'ok' }] }),
        stderr: '',
      });
    },
  }),
}));

const { registerGpuCommands } = await import('../machine/gpu.js');
const { registerConvergeCommand } = await import('../machine/converge.js');
const { registerRestartServicesCommand } = await import('../machine/restart-services.js');
const { registerMachineRegistrationCommands } = await import('../machine/register.js');
const { registerPruneCommand } = await import('../machine/prune.js');
const { registerCloudCommands } = await import('../machine/provision.js');
const { registerStatusCommand } = await import('../machine/status.js');
const { registerHealthCommand } = await import('../machine/health.js');

type Executed = {
  functionName: string;
  machineName: string;
  verb?: string;
  commandKind?: { name: string; args?: Record<string, unknown> };
  jobSteps?: { name: string; on: string; params: Record<string, unknown> }[];
};

const OK = { success: true, exitCode: 0, durationMs: 1, state: 'succeeded' as const };
const RUNNING = { ...OK, state: 'running' as const };

let executed: Executed[];
let answer: Record<string, unknown>;
let restoreJobDeps: () => void;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.format = 'table';
  mocks.order.length = 0;
  mocks.stepWarnings.length = 0;
  executed = [];
  repoHealthCalls.length = 0;
  answer = OK;
  mocks.acquireRemoteRenet.mockImplementation(() => {
    mocks.order.push('bootstrap');
    return Promise.resolve({
      remotePath: '/usr/bin/renet',
      uploaded: true,
      routerRefreshDue: true,
    });
  });
  restoreJobDeps = installJobDeps(
    (options) => {
      mocks.order.push('job');
      executed.push(options as unknown as Executed);
      return Promise.resolve(answer as never);
    },
    (line) => mocks.stepWarnings.push(line)
  );
});

afterEach(() => {
  restoreJobDeps();
});

async function run(register: (machine: Command, program: Command) => void, ...argv: string[]) {
  const program = new Command();
  program.exitOverride();
  register(program.command('machine'), program);
  await program.parseAsync(['machine', ...argv], { from: 'user' });
}

const stepNames = (call: Executed): string[] => (call.jobSteps ?? []).map((s) => s.name);

describe('machine gpu list', () => {
  const REPORT = { inventory: { gpus: [], specs: [] }, recorded: true, grants: [] };

  it('makes one machine_gpu_list job with its render as the step, and prints from the job output', async () => {
    answer = { ...OK, stdout: JSON.stringify(REPORT) };
    mocks.format = 'json';

    await run(registerGpuCommands, 'gpu', 'list', 'm1');

    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({ functionName: 'machine_gpu_list', machineName: 'm1' });
    expect(stepNames(executed[0])).toEqual(['renderGpuList']);
    expect(mocks.print).toHaveBeenCalledWith(REPORT, 'json');
  });

  it('prints nothing while the job is still running: the step runs when it is seen to finish', async () => {
    answer = RUNNING;

    await run(registerGpuCommands, 'gpu', 'list', 'm1');

    expect(executed).toHaveLength(1);
    expect(mocks.print).not.toHaveBeenCalled();
  });
});

describe('machine converge', () => {
  it('makes one job carrying the settle step and its failure counterpart, with --json in the plan', async () => {
    await run(registerConvergeCommand, 'converge', 'm1', '--json');

    expect(executed).toHaveLength(1);
    expect(executed[0].functionName).toBe('machine_converge_runtime');
    expect(stepNames(executed[0])).toEqual(['settleConverge', 'settleConvergeFailed']);
    expect(executed[0].jobSteps?.[0].params).toEqual({ json: true });
  });

  it('a failed pass with no report renders through the failure step, not a second job', async () => {
    answer = { success: false, exitCode: 1, durationMs: 1, state: 'failed', stdout: '' };

    await run(registerConvergeCommand, 'converge', 'm1');

    expect(executed).toHaveLength(1);
  });
});

describe('machine restart-services', () => {
  const REPORT = { processes: [], repos: [] };

  it('makes one daemons-restart command-kind job, carrying --include-docker as an argument', async () => {
    answer = { ...OK, stdout: JSON.stringify(REPORT) };

    await run(registerRestartServicesCommand, 'restart-services', 'm1', '--include-docker');

    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'daemons-restart',
      commandKind: { name: 'daemons-restart', args: { 'include-docker': true } },
    });
    expect(stepNames(executed[0])).toEqual(['renderRestartServices']);
    expect(mocks.success).toHaveBeenCalled();
  });

  it('names no argument without the flag', async () => {
    answer = { ...OK, stdout: JSON.stringify(REPORT) };

    await run(registerRestartServicesCommand, 'restart-services', 'm1');

    expect(executed[0].commandKind?.args).toEqual({});
  });
});

describe('machine setup', () => {
  it('makes one bootstrap upload, then one setup job carrying the tails as steps', async () => {
    await run(registerMachineRegistrationCommands, 'setup', 'm1');

    expect(mocks.order).toEqual(['bootstrap', 'job']);
    expect(mocks.acquireRemoteRenet).toHaveBeenCalledTimes(1);
    expect(mocks.acquireRemoteRenet.mock.calls[0][0]).toBe('provision');
    expect(mocks.acquireRemoteRenet.mock.calls[0][4]).toMatchObject({ deferRouterRefresh: true });
    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'setup',
      machineName: 'm1',
      commandKind: { name: 'setup' },
    });
    expect(stepNames(executed[0])).toEqual([
      'postSetupMachineTasks',
      'convergeAfterSetup',
      'settleSetupFailed',
    ]);
  });

  it('control: a renet already current is still verified first, and owes no router refresh', async () => {
    mocks.acquireRemoteRenet.mockImplementation(() => {
      mocks.order.push('bootstrap');
      return Promise.resolve({ remotePath: '/usr/bin/renet', uploaded: false });
    });

    await run(registerMachineRegistrationCommands, 'setup', 'm1');

    expect(mocks.order).toEqual(['bootstrap', 'job']);
    expect(mocks.acquireRemoteRenet.mock.calls[0][0]).toBe('provision');
    const converge = executed[0].jobSteps?.find((s) => s.name === 'convergeAfterSetup');
    // An explicit false, not an absent key: the plan records that no refresh is owed.
    expect(converge?.params.routerRefreshDue).toBe(false);
  });

  it('records the owed router refresh and the converge choice in the plan, as scalars', async () => {
    await run(registerMachineRegistrationCommands, 'setup', 'm1', '--no-converge');

    const converge = executed[0].jobSteps?.find((s) => s.name === 'convergeAfterSetup');
    expect(converge?.params).toMatchObject({
      machine: 'm1',
      converge: false,
      routerRefreshDue: true,
    });
  });

  it('returns the ticket past the attach window without running a tail', async () => {
    answer = RUNNING;

    await run(registerMachineRegistrationCommands, 'setup', 'm1');

    expect(executed).toHaveLength(1);
    expect(mocks.success).not.toHaveBeenCalled();
  });
});

describe('machine prune', () => {
  const STDOUT = [
    '{"prune_phase":"datastore"}',
    '{"removed":[]}',
    '{"prune_phase":"units"}',
    'nothing to prune',
  ].join('\n');

  it('makes one machine_prune job, splits its two phases in the step and prints one document', async () => {
    answer = { ...OK, stdout: STDOUT };
    mocks.format = 'json';

    await run(registerPruneCommand, 'prune', 'm1', '--dry-run');

    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'machine_prune',
      machineName: 'm1',
      params: { dry_run: true },
    });
    expect(stepNames(executed[0])).toEqual(['renderPruneOutcome']);
    expect(mocks.print).toHaveBeenCalledTimes(1);
    expect(mocks.print.mock.calls[0][0]).toMatchObject({
      datastore: { removed: [] },
      units: 'nothing to prune',
    });
  });

  it('the orphaned-repos form plans no ssh cleanup: it follows a real deletion, on the client', async () => {
    answer = RUNNING;

    await run(registerPruneCommand, 'prune', 'm1', '--orphaned-repos', '--yes');
    await run(registerPruneCommand, 'prune', 'm1', '--orphaned-repos', '--dry-run');

    expect(stepNames(executed[0])).toEqual(['renderPruneOutcome']);
    expect(stepNames(executed[1])).toEqual(['renderPruneOutcome']);
    expect(mocks.warn).toHaveBeenCalled();
  });

  it('control: a job still running prints nothing', async () => {
    answer = RUNNING;

    await run(registerPruneCommand, 'prune', 'm1', '--yes');

    expect(mocks.print).not.toHaveBeenCalled();
    expect(mocks.success).not.toHaveBeenCalled();
  });
});

describe('machine provision', () => {
  const provision = (...extra: string[]) =>
    run(registerCloudCommands, 'provision', 'edge1', '--provider', 'hetzner', ...extra);

  it('makes no job for its tofu leg and exactly one setup job for its setup leg, after the bootstrap upload', async () => {
    await provision('--no-infra');

    expect(mocks.order).toEqual(['bootstrap', 'job']);
    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'setup',
      machineName: 'edge1',
      verb: 'machine provision',
      commandKind: { name: 'setup' },
    });
    expect(stepNames(executed[0])).toEqual([]);
    expect(mocks.success).toHaveBeenCalledTimes(1);
  });

  it('records the infra source and pushes it as steps of the setup job, not as calls after it', async () => {
    await provision('--base-domain', 'example.com');

    expect(executed).toHaveLength(1);
    expect(stepNames(executed[0])).toEqual(['setMachineInfra-guarded', 'pushProvisionedInfra']);
    const infra = JSON.parse(String(executed[0].jobSteps?.[0].params.infra));
    expect(infra).toMatchObject({ baseDomain: 'example.com', publicIPv4: '203.0.113.7' });
  });

  it('a step that fails after the setup is named, and no completion is announced', async () => {
    await provision('--base-domain', 'example.com');

    expect(mocks.warn).toHaveBeenCalledWith(expect.stringContaining('setMachineInfra'));
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('returns the ticket past the attach window without announcing completion', async () => {
    answer = RUNNING;

    await provision('--no-infra');

    expect(executed).toHaveLength(1);
    expect(mocks.success).not.toHaveBeenCalled();
  });

  it('a failed setup warns, fails with a named error carrying the exit code and announces no completion', async () => {
    answer = { ...OK, success: false, exitCode: 100, state: 'failed' as const };

    await expect(provision('--no-infra')).rejects.toMatchObject({
      name: 'CliExitError',
      code: 'INFRA_FAILED',
      exitCode: 100,
      message: 'Machine setup exited with code 100',
    });

    expect(mocks.warn).toHaveBeenCalledWith('Machine setup exited with code 100');
    expect(mocks.success).not.toHaveBeenCalled();
  });
});

describe('machine status', () => {
  const DISK = { available: '60G', total: '100G', used: '40G', use_percent: '40%' };
  const LISTING = {
    repositories: [],
    system: {
      hostname: 'h1',
      cpu_count: 4,
      cpu_model: 'x',
      kernel: 'k',
      os_name: 'os',
      system_time: 0,
      system_time_human: 't',
      timezone: 'UTC',
      uptime: '1 day',
      datastore: DISK,
      disk: DISK,
      memory: DISK,
    },
  };

  it('makes one list-all job asking for the requested sections, with the render as its step', async () => {
    answer = { ...OK, stdout: JSON.stringify(LISTING) };
    mocks.format = 'json';

    await run(registerStatusCommand, 'status', 'm1', '--network');

    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'list-all',
      machineName: 'm1',
      verb: 'machine status',
      commandKind: {
        name: 'list-all',
        args: { datastore: '/mnt/ds', sections: 'network,system,licenses,stale-processes' },
      },
    });
    expect(stepNames(executed[0])).toEqual(['renderMachineStatus']);
    expect(mocks.stepWarnings).toEqual([]);
    expect(mocks.print).toHaveBeenCalledTimes(1);
  });

  it('prints the status document in a non-json structured format too (yaml)', async () => {
    answer = { ...OK, stdout: JSON.stringify(LISTING) };
    mocks.format = 'yaml';

    await run(registerStatusCommand, 'status', 'm1');

    expect(mocks.print).toHaveBeenCalledTimes(1);
    expect(mocks.print.mock.calls[0][1]).toBe('yaml');
  });

  it('asks for the full listing when no section flag is given', async () => {
    answer = { ...OK, stdout: JSON.stringify(LISTING) };
    mocks.format = 'json';

    await run(registerStatusCommand, 'status', 'm1');

    expect(executed[0].commandKind?.args).toEqual({ datastore: '/mnt/ds' });
  });

  it('control: a job still running renders nothing', async () => {
    answer = RUNNING;
    mocks.format = 'json';

    await run(registerStatusCommand, 'status', 'm1');

    expect(executed).toHaveLength(1);
    expect(mocks.print).not.toHaveBeenCalled();
  });
});

describe('machine health', () => {
  const DISK = { available: '60G', total: '100G', used: '40G', use_percent: '40%' };
  const LISTING = {
    repositories: [],
    system: {
      hostname: 'h1',
      cpu_count: 4,
      cpu_model: 'x',
      kernel: 'k',
      os_name: 'os',
      system_time: 0,
      system_time_human: 't',
      timezone: 'UTC',
      uptime: '1 day',
      datastore: DISK,
      disk: DISK,
      memory: DISK,
    },
  };

  it('makes one list-all job and prints the verdict from its output in the step', async () => {
    answer = { ...OK, stdout: JSON.stringify(LISTING) };
    mocks.format = 'json';

    await run(registerHealthCommand, 'health', 'm1');

    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'list-all',
      machineName: 'm1',
      verb: 'machine health',
      commandKind: { name: 'list-all', args: { datastore: '/mnt/ds' } },
    });
    expect(stepNames(executed[0])).toEqual(['renderMachineHealth']);
    expect(mocks.stepWarnings).toEqual([]);
    expect(mocks.print).toHaveBeenCalledTimes(1);
    expect(mocks.print.mock.calls[0][0]).toHaveProperty('healthy');
    // The repo health read ran once, scoped to every repo in monitoring mode, and its answer was folded (not a failed read).
    // Beside it, one question about the deleted repositories, which takes the renet that the machine has.
    expect(repoHealthCalls.slice(1)).toMatchObject([
      { functionName: 'repository_deleted_list', machineName: 'm1', probe: true, asIs: true },
    ]);
    expect(repoHealthCalls[0]).toMatchObject({
      functionName: 'repository_health',
      machineName: 'm1',
      params: { all: true, strict: true },
    });
    expect(mocks.print.mock.calls[0][0]).toMatchObject({ repo_health_status: 'ok' });
  });

  it('control: a job still running prints no verdict', async () => {
    answer = RUNNING;
    mocks.format = 'json';

    await run(registerHealthCommand, 'health', 'm1');

    expect(executed).toHaveLength(1);
    expect(mocks.print).not.toHaveBeenCalled();
  });

  it('refuses an unregistered machine before any job', async () => {
    await expect(run(registerHealthCommand, 'health', 'nope')).rejects.toThrow(
      /errors\.machineNotFound.*nope/
    );
    expect(executed).toEqual([]);
  });
});
