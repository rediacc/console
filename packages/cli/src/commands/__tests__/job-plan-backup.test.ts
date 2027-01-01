/**
 * PLAN-detached-jobs J17: `backup run` is ONE `backup-unit` command-kind job covering every unit it starts, and no
 * `systemctl start` runs on the client. The ad-hoc path (a strategy with no deployed unit) stages a oneshot service on
 * the machine and starts it through the same job, so it makes one job too. The executor is a recording fake behind the
 * runCommandJob seam; the machine is a fake SFTP that records every command it is asked to run.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolveRepoKey } from '../../services/config/config-resources-resolve.js';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const STRATEGY = vi.hoisted(() => ({
  schedule: '0 3 * * *',
  cpuLimit: 50,
  destinations: [{ kind: 'hosted-service', name: 'd' }],
}));

/** The store columns of the home row, read from the account's status for the machine's repositories. */
const HOME_COLUMNS = {
  store: 'home',
  lastRun: '2026-11-27T02:00:00Z',
  result: 'stored',
  newestSnapshot: '2026-11-27T02:00:59Z',
  verify: 'ok',
  verifiedAt: '2026-11-27T02:01:30Z',
  cleanup: 'enabled',
  copyLag: '-',
  stopped: '-',
  noBackup: '-',
};

/** Repositories on m1 beside gitlab. */
const config = vi.hoisted(() => ({
  more: [] as { name: string; config: Record<string, string> }[],
  resources: undefined as object | undefined,
}));
/** The snapshot commands of the units that are on m1, or a failed read. */
const deployed = vi.hoisted(() => ({
  read: vi.fn((): Promise<string> => Promise.resolve('')),
}));
vi.mock('../../services/backup/backup-schedule-deployed.js', async (original) => ({
  ...(await original<object>()),
  readDeployedSnapshots: deployed.read,
}));
/** A family whose original is under `live`, with a fork under `latest`. */
const DESK = {
  'desk:live': { repositoryGuid: 'APP', placement: { machine: 'm1' } },
  'desk:latest': { repositoryGuid: 'COPY', grandGuid: 'APP', placement: { machine: 'm1' } },
};
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepositoryKey: (ref: string) =>
      Promise.resolve(
        resolveRepoKey({ 'gitlab:latest': { repositoryGuid: 'G1' }, ...DESK }, ref, {
          gitlab: 'latest',
          desk: 'live',
        })
      ),
    getLocalConfig: () =>
      Promise.resolve({
        machines: { m1: { ip: '10.0.0.1', user: 'root', backupStrategies: ['nightly'] } },
        sshPrivateKey: 'KEY',
        ssh: { privateKeyPath: '/k' },
      }),
    getCurrent: () =>
      Promise.resolve({
        state: { machines: { m1: { machineCode: 'code-1' } } },
        resources: config.resources,
      }),
    listBackupStrategies: () => Promise.resolve({ nightly: STRATEGY }),
    getBackupStrategy: () => Promise.resolve(STRATEGY),
    getRepository: (ref: string) =>
      Promise.resolve(
        ref === 'gitlab' || ref === 'gitlab:latest'
          ? { repositoryGuid: 'G1', placement: { machine: 'm1' } }
          : DESK[ref as keyof typeof DESK]
      ),
    listRepositories: () =>
      Promise.resolve([
        { name: 'gitlab:latest', config: { repositoryGuid: 'G1', placement: { machine: 'm1' } } },
        ...config.more.map(({ name, config: record }) => ({
          ...{ name, config: { ...record, placement: { machine: 'm1' } } },
        })),
      ]),
  },
}));

/** The account's `GET /backups/status` for the one repository on m1 (lineage G1). */
const STATUS_RESPONSE = {
  stores: [{ storeId: 'home', cleanup: 'enabled' }],
  streams: [
    {
      storeId: 'home',
      lineageGuid: 'G1',
      repositoryGuid: 'G1',
      machineId: 'code-1',
      lastRunAt: '2026-11-27T02:00:00Z',
      lastRunStatus: 'stored',
      newestSnapshotAt: '2026-11-27T02:00:59Z',
      lastVerifyAt: '2026-11-27T02:01:30Z',
      lastVerifyStatus: 'proven',
    },
  ],
};
vi.mock('../../services/account/account-client.js', async (orig) => ({
  ...(await orig<typeof import('../../services/account/account-client.js')>()),
  accountServerFetch: (path: string) =>
    path === '/account/api/v1/backups/status'
      ? Promise.resolve(STATUS_RESPONSE)
      : Promise.reject(new Error(`unexpected account call ${path}`)),
}));

/** What the status step must receive: the store columns of the machine's repositories, not `-`. */
const TARGETS = {
  byStrategy: { nightly: ['home'] },
  replicas: {},
  stores: {
    home: {
      lastRunAt: '2026-11-27T02:00:00Z',
      lastRunStatus: 'stored',
      newestSnapshotAt: '2026-11-27T02:00:59Z',
      verify: 'ok',
      verifiedAt: '2026-11-27T02:01:30Z',
      cleanup: 'enabled',
      stopped: [],
      none: [],
    },
  },
  // These units do not say which repositories they cover.
  units: {},
};

const schedule = vi.hoisted(() => ({
  units: ['nightly', 'nightly.ds.fast', 'nightly.repo.gitlab'],
  covers: undefined as string[] | undefined,
  buildStrategyCommandsForMachine: vi.fn(),
  expectedStatusUnits: vi.fn(),
  renderBackupScheduleStatus: vi.fn(),
  pushBackupSchedule: vi.fn(),
}));
vi.mock('../../services/backup/backup-schedule.js', () => ({
  expectedScheduleUnits: () =>
    Promise.resolve(
      schedule.units.map((unitName) => ({
        ...{ unitName, strategyName: 'nightly', schedule: '' },
        ...(schedule.covers && { repoGuids: schedule.covers }),
      }))
    ),
  buildStrategyCommandsForMachine: schedule.buildStrategyCommandsForMachine,
  expectedStatusUnits: schedule.expectedStatusUnits,
  renderBackupScheduleStatus: schedule.renderBackupScheduleStatus,
  pushBackupSchedule: schedule.pushBackupSchedule,
  sanitizeBackupOutput: (s: string) => s,
}));
vi.mock('../../services/backup/backup-schedule-reconcile.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  resolveMachineCpuCount: () => Promise.resolve(8),
}));
const rule = vi.hoisted(() => ({ hasToken: false, push: vi.fn() }));
vi.mock('../../services/backup/backup-retention.js', () => ({
  hasAccountToken: () => rule.hasToken,
  pushStrategyRetention: rule.push,
}));
vi.mock('../../services/renet/renet-execution.js', () => ({
  acquireRemoteRenet: () => Promise.resolve({ remotePath: '/r/renet' }),
  readSSHKey: () => Promise.resolve('KEY'),
}));

const machine = vi.hoisted(() => ({
  deployed: new Set<string>(),
  subState: 'dead',
  commands: [] as { command: string; stdin?: string }[],
  stageExit: 0,
  listExit: 0,
}));
/**
 * The machine: listing the systemd directory names a `.service` and a `.timer` file per deployed unit, `systemctl cat`
 * prints nothing (the unprivileged read the listing path must not depend on, reported against the hostinger machine;
 * that live cause was not re-run), and `show -p SubState` answers from `subState`.
 */
function fakeExecStreaming(
  cmd: string,
  opts: { stdin?: string; onStdout: (d: string) => void }
): Promise<number> {
  machine.commands.push({ command: cmd, stdin: opts.stdin });
  if (cmd.startsWith("sudo -n ls -1 '/etc/systemd/system'")) {
    if (machine.listExit !== 0) return Promise.resolve(machine.listExit);
    const files = [...machine.deployed].flatMap((u) => [
      `rediacc-backup-${u}.service`,
      `rediacc-backup-${u}.timer`,
    ]);
    opts.onStdout(`chronyd.service\n${files.join('\n')}\n`);
  }
  if (cmd.startsWith('systemctl show -p SubState')) opts.onStdout(`${machine.subState}\n`);
  return Promise.resolve(cmd.startsWith('sudo tee') ? machine.stageExit : 0);
}
vi.mock('../../services/machine/machine-connection.js', () => ({
  machineConnections: {
    acquireFor: () =>
      Promise.resolve({
        release: () => undefined,
        sftp: { execStreaming: fakeExecStreaming },
      }),
  },
}));

const mockSetExitCode = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/request-context.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  setExitCode: mockSetExitCode,
  writeStderr: vi.fn(),
  writeStdout: vi.fn(),
}));
const mockRenderFailure = vi.hoisted(() => vi.fn());
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: mockRenderFailure,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    found: (code: number) => mockSetExitCode(code),
    notChecked: (code: number) => mockSetExitCode(code),
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    print: vi.fn(),
    error: vi.fn(),
  },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { TicketStore } = await import('../../services/jobs/ticket-store.js');
const { registerBackupOpsCommands } = await import('../backup-ops.js');

type Executed = {
  functionName: string;
  machineName: string;
  verb?: string;
  commandKind?: { name: string; args?: { units: string[] } };
  captureOutput?: boolean;
  jobSteps?: { name: string; on: string; params: Record<string, unknown> }[];
};

const FINISHED = { success: true, exitCode: 0, durationMs: 5, state: 'succeeded' as const };
const RUNNING = { success: true, exitCode: 0, durationMs: 1, state: 'running' as const };

let dir: string;
let store: InstanceType<typeof TicketStore>;
let executed: Executed[];
let answer: Record<string, unknown>;

beforeEach(() => {
  vi.clearAllMocks();
  schedule.units = ['nightly', 'nightly.ds.fast', 'nightly.repo.gitlab'];
  machine.deployed.clear();
  machine.commands.length = 0;
  machine.subState = 'dead';
  machine.stageExit = 0;
  machine.listExit = 0;
  schedule.buildStrategyCommandsForMachine.mockReset();
  schedule.expectedStatusUnits.mockReset();
  schedule.renderBackupScheduleStatus.mockReset();
  schedule.pushBackupSchedule.mockReset();
  executed = [];
  answer = FINISHED;
  dir = mkdtempSync(join(tmpdir(), 'job-plan-backup-'));
  store = new TicketStore('test', dir);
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
});

async function rdcBackup(...argv: string[]): Promise<void> {
  const backup = new Command('backup').exitOverride();
  registerBackupOpsCommands(backup);
  await backup.parseAsync(argv, { from: 'user' });
}

const clientStarts = (): string[] =>
  machine.commands.map((c) => c.command).filter((c) => /systemctl start|systemd-run/.test(c));

describe('backup run on deployed units', () => {
  it('a run sends the rule about old backups as a run, which can be a nightly job', async () => {
    for (const unit of schedule.units) machine.deployed.add(unit);
    Object.assign(rule, { hasToken: true });
    Object.assign(STRATEGY, { retention: { keepLast: 7 } });
    rule.push.mockResolvedValue({ pushed: 0, kept: 1 });
    await rdcBackup('run', '-m', 'm1');
    expect(rule.push).toHaveBeenCalledWith(
      STRATEGY,
      expect.objectContaining({ name: 'nightly', overwrite: false, machineName: 'm1', isRun: true })
    );
    Object.assign(rule, { hasToken: false });
    Object.assign(STRATEGY, { retention: undefined });
  });

  it('makes one backup-unit job for every unit of the strategy, and no systemctl start on the client', async () => {
    for (const unit of schedule.units) machine.deployed.add(unit);

    await rdcBackup('run', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'backup-unit',
      machineName: 'm1',
      commandKind: {
        name: 'backup-unit',
        args: {
          units: [
            'rediacc-backup-nightly',
            'rediacc-backup-nightly.ds.fast',
            'rediacc-backup-nightly.repo.gitlab',
          ],
        },
      },
    });
    expect(clientStarts()).toEqual([]);
    expect(schedule.buildStrategyCommandsForMachine).not.toHaveBeenCalled();
  });

  it('returns the ticket past the attach window, without rendering a failure', async () => {
    machine.deployed.add('nightly');
    answer = RUNNING;

    await rdcBackup('run', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(mockRenderFailure).not.toHaveBeenCalled();
    expect(mockSetExitCode).not.toHaveBeenCalled();
    // The ticket is handed back: one pending ticket for the job, on the machine and the verb that started it.
    expect(store.tickets()).toHaveLength(1);
    expect(store.tickets()[0]).toMatchObject({
      machine: 'm1',
      verb: 'backup run',
      function: 'backup-unit',
    });
    // The fake executor answers `running` without a job event, so the ticket is still the one the start recorded.
    expect(store.tickets()[0].state).toBe('starting');
  });

  it('control: a job that finished inside the window records a finished ticket, not a running one', async () => {
    machine.deployed.add('nightly');

    await rdcBackup('run', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(store.tickets().map((ticket) => ticket.state)).toEqual(['succeeded']);
  });

  it('renders a failed job and sets no second job', async () => {
    machine.deployed.add('nightly');
    answer = { ...FINISHED, success: false, exitCode: 1, state: 'failed', error: 'job failed' };

    await rdcBackup('run', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(mockRenderFailure).toHaveBeenCalledTimes(1);
  });

  it('starts the deployed unit the config does not bind, as when the schedule was applied through another config', async () => {
    // A config with no binding falls back to the bare strategy name; the machine holds a .ds. unit as well.
    schedule.units = ['nightly'];
    machine.deployed.add('nightly');
    machine.deployed.add('nightly.ds.fast');

    await rdcBackup('run', 'nightly', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(executed[0].commandKind?.args?.units).toEqual([
      'rediacc-backup-nightly',
      'rediacc-backup-nightly.ds.fast',
    ]);
    expect(schedule.buildStrategyCommandsForMachine).not.toHaveBeenCalled();
  });

  it('starts a unit left on the machine after its binding was removed from the config', async () => {
    schedule.units = ['nightly'];
    machine.deployed.add('nightly.repo.removed');

    await rdcBackup('run', 'nightly', '-m', 'm1');

    expect(executed[0].commandKind?.args?.units).toEqual(['rediacc-backup-nightly.repo.removed']);
    expect(schedule.buildStrategyCommandsForMachine).not.toHaveBeenCalled();
  });

  it('fails without a job or an ad-hoc unit when the unit listing itself fails', async () => {
    machine.deployed.add('nightly');
    machine.listExit = 1;
    schedule.buildStrategyCommandsForMachine.mockResolvedValue(['/r/renet backup snapshot x']);

    await expect(rdcBackup('run', 'nightly', '-m', 'm1')).rejects.toThrow(
      /Could not list the installed backup units/
    );

    expect(machine.commands.some((c) => c.command.startsWith('sudo tee'))).toBe(false);
    expect(executed).toHaveLength(0);
  });

  it("control: verify, alert and ad-hoc companions and another strategy's units are not deployed units", async () => {
    schedule.buildStrategyCommandsForMachine.mockResolvedValue(['/r/renet backup snapshot x']);
    for (const unit of ['nightly.verify', 'nightly.ds.fast.alert', 'nightly-adhoc', 'nightly2']) {
      machine.deployed.add(unit);
    }

    await rdcBackup('run', 'nightly', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(executed[0].commandKind?.args?.units).toEqual(['rediacc-backup-nightly-adhoc']);
  });
});

describe('backup run --repo (one repository on demand)', () => {
  beforeEach(() => {
    schedule.buildStrategyCommandsForMachine.mockResolvedValue(['/r/renet backup snapshot x']);
  });

  it("starts only the repository's own deployed unit, not the strategy's other units", async () => {
    for (const unit of ['nightly', 'nightly.ds.fast', 'nightly.repo.gitlab.latest']) {
      machine.deployed.add(unit);
    }

    await rdcBackup('run', 'nightly', '--repo', 'gitlab', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(executed[0].commandKind?.args?.units).toEqual([
      'rediacc-backup-nightly.repo.gitlab.latest',
    ]);
    expect(schedule.buildStrategyCommandsForMachine).not.toHaveBeenCalled();
  });

  it('stages an ad-hoc unit narrowed to the repository GUID when it rides a shared unit', async () => {
    machine.deployed.add('nightly');

    await rdcBackup('run', 'nightly', '--repo', 'gitlab:latest', '-m', 'm1');

    expect(schedule.buildStrategyCommandsForMachine).toHaveBeenCalledWith(
      'm1',
      'nightly',
      STRATEGY,
      '/r/renet',
      undefined,
      false,
      'G1'
    );
    expect(executed).toHaveLength(1);
    expect(executed[0].commandKind?.args?.units).toEqual(['rediacc-backup-nightly-adhoc']);
  });

  describe('in a family whose original is not under `latest`', () => {
    it.each([
      ['desk', 'live'],
      ['desk:live', 'live'],
      ['desk:latest', 'latest'],
    ])('%s starts the unit of its own and names it at the end', async (ref, tag) => {
      const { outputService } = await import('../../services/core/output.js');
      for (const unit of ['nightly', 'nightly.repo.desk.latest', 'nightly.repo.desk.live']) {
        machine.deployed.add(unit);
      }

      await rdcBackup('run', 'nightly', '--repo', ref, '-m', 'm1');

      const unit = `rediacc-backup-nightly.repo.desk.${tag}`;
      expect(executed.map((job) => job.commandKind?.args?.units)).toEqual([[unit]]);
      expect(outputService.success).toHaveBeenLastCalledWith(`Backup finished: ${unit}`);
    });

    it('stages a unit for the original while only the fork has one of its own', async () => {
      machine.deployed.add('nightly.repo.desk.latest');

      await rdcBackup('run', 'nightly', '--repo', 'desk', '-m', 'm1');

      expect(schedule.buildStrategyCommandsForMachine.mock.calls[0].at(-1)).toBe('APP');
      expect(executed[0].commandKind?.args?.units).toEqual(['rediacc-backup-nightly-adhoc']);
    });
  });

  it('refuses an unknown repository before any job or staged unit', async () => {
    machine.deployed.add('nightly');

    await expect(rdcBackup('run', 'nightly', '--repo', 'nope', '-m', 'm1')).rejects.toThrow(
      /Repository "nope" not found/
    );

    expect(executed).toHaveLength(0);
    expect(machine.commands.some((c) => c.command.startsWith('sudo tee'))).toBe(false);
  });
});

describe('backup run ad hoc', () => {
  beforeEach(() => {
    schedule.buildStrategyCommandsForMachine.mockResolvedValue(['/r/renet backup snapshot x']);
  });

  it('stages one oneshot unit with the GUID-resolved commands, then makes one job for it', async () => {
    await rdcBackup('run', 'nightly', '-m', 'm1');

    expect(schedule.buildStrategyCommandsForMachine).toHaveBeenCalledWith(
      'm1',
      'nightly',
      STRATEGY,
      '/r/renet',
      // The config names no account server, so the ad-hoc run carries no --expect-account-server.
      undefined,
      // The fake machine's renet probe prints no `--store` flag, so the run is told it lacks one.
      false,
      // A whole-strategy run is not narrowed to one repository.
      undefined
    );
    const staged = machine.commands.find((c) => c.command.startsWith('sudo tee'));
    expect(staged?.command).toContain("'/etc/systemd/system/rediacc-backup-nightly-adhoc.service'");
    expect(staged?.stdin).toContain('Type=oneshot');
    expect(staged?.stdin).toContain('ExecStart=/r/renet backup snapshot x');
    expect(staged?.stdin).toContain('CPUQuota=400%');
    expect(executed).toHaveLength(1);
    expect(executed[0].commandKind?.args?.units).toEqual(['rediacc-backup-nightly-adhoc']);
    expect(clientStarts()).toEqual([]);
  });

  it('makes no job when the strategy covers no repository on the machine', async () => {
    schedule.buildStrategyCommandsForMachine.mockResolvedValue([]);

    await rdcBackup('run', 'nightly', '-m', 'm1');

    expect(executed).toHaveLength(0);
  });

  it('refuses while the ad-hoc unit is still running, before any file or job', async () => {
    machine.subState = 'running';

    await expect(rdcBackup('run', 'nightly', '-m', 'm1')).rejects.toThrow(/still running/);

    expect(machine.commands.some((c) => c.command.startsWith('sudo tee'))).toBe(false);
    expect(executed).toHaveLength(0);
  });

  it.each(['auto-restart', 'reload', 'stop-sigterm'])(
    'refuses while the ad-hoc unit is in the transitional state %s',
    async (subState) => {
      machine.subState = subState;

      await expect(rdcBackup('run', 'nightly', '-m', 'm1')).rejects.toThrow(/still running/);

      expect(machine.commands.some((c) => c.command.startsWith('sudo systemctl stop'))).toBe(false);
    }
  );

  it.each(['exited', 'failed'])('clears a finished ad-hoc unit in state %s', async (subState) => {
    machine.subState = subState;

    await rdcBackup('run', 'nightly', '-m', 'm1');

    expect(machine.commands.some((c) => c.command.includes('reset-failed'))).toBe(true);
    expect(executed).toHaveLength(1);
  });

  it('fails without a job when the unit cannot be staged', async () => {
    machine.stageExit = 1;

    await expect(rdcBackup('run', 'nightly', '-m', 'm1')).rejects.toThrow(/Failed to stage/);

    expect(executed).toHaveLength(0);
  });
});

describe('backup status', () => {
  const EXPECTED = [
    { unitName: 'nightly', strategyName: 'nightly', schedule: '0 3 * * *' },
    { unitName: 'nightly.repo.gitlab', strategyName: 'nightly', schedule: '0 4 * * *' },
  ];
  const SHOW = 'Id=rediacc-backup-nightly.timer\nLoadState=loaded\n\n';

  beforeEach(() => {
    schedule.expectedStatusUnits.mockResolvedValue(EXPECTED);
  });

  it('reads every unit through one backup-status job and makes no client SSH command', async () => {
    answer = { ...FINISHED, stdout: SHOW };

    await rdcBackup('status', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(executed[0]).toMatchObject({
      functionName: 'backup-status',
      machineName: 'm1',
      verb: 'backup status',
      captureOutput: true,
      commandKind: {
        name: 'backup-status',
        args: { units: ['rediacc-backup-nightly', 'rediacc-backup-nightly.repo.gitlab'] },
      },
    });
    expect(machine.commands).toEqual([]);
    expect(executed[0].jobSteps).toEqual([
      expect.objectContaining({
        name: 'renderBackupStatus',
        // `targets` reaches the step: undeclared, planStep dropped it and every store column printed `-` (hostinger 2026-11-27).
        params: {
          machine: 'm1',
          expected: JSON.stringify(EXPECTED),
          targets: JSON.stringify(TARGETS),
        },
      }),
    ]);
  });

  it('renders the table in the job step from the job output, so the table content is the old one', async () => {
    answer = { ...FINISHED, stdout: SHOW };

    await rdcBackup('status', '-m', 'm1');

    expect(schedule.renderBackupScheduleStatus).toHaveBeenCalledWith('m1', EXPECTED, SHOW, TARGETS);
  });

  describe('a fork that no unit covers', () => {
    const FORK = { repositoryGuid: 'F1', grandGuid: 'G1', tag: 'test' };
    beforeEach(() => {
      answer = { ...FINISHED, stdout: SHOW };
      schedule.covers = ['G1'];
      config.more = [
        { name: 'gitlab:test', config: FORK },
        { name: 'mail:latest', config: { repositoryGuid: 'M1', tag: 'latest' } },
      ];
      const placement = { machine: 'm1' };
      config.resources = {
        machines: { m1: { ip: '10.0.0.1', user: 'root', datastore: WK_DATASTORE_PATH } },
        repositories: {
          gitlab: {
            placement,
            grand: 'latest',
            tags: { latest: { repositoryGuid: 'G1' }, test: FORK },
          },
          mail: { placement, grand: 'latest', tags: { latest: { repositoryGuid: 'M1' } } },
        },
      };
      deployed.read.mockResolvedValue('');
    });
    afterEach(() => {
      Object.assign(config, { more: [], resources: undefined });
      schedule.covers = undefined;
    });
    const targets = async () => {
      await rdcBackup('status', '-m', 'm1');
      return schedule.renderBackupScheduleStatus.mock.calls[0][3];
    };

    it('is no finding: it goes apart, and an original without a backup does not', async () => {
      const told = await targets();
      expect(told.optional).toEqual(['gitlab:test']);
      expect(told.stores.home.none).toEqual(['mail']);
      expect(told).not.toHaveProperty('olderSchedule');
    });

    it('a schedule of rdc 4.0.1 on the machine still backs it up: that is said instead', async () => {
      deployed.read.mockResolvedValue(
        `/etc/systemd/system/rediacc-backup-nightly.service:ExecStart=/r/renet backup snapshot --datastore ${WK_DATASTORE_PATH} --parallelism 2\n`
      );
      const told = await targets();
      expect(told.olderSchedule).toEqual(['gitlab:test']);
      expect(told).not.toHaveProperty('optional');
      expect(told.stores.home.none).toEqual(['mail']);
    });

    it('timers that cannot be read are said to be so, beside everything else', async () => {
      deployed.read.mockRejectedValue(new Error('lost'));
      const told = await targets();
      expect(told.optional).toEqual(['gitlab:test']);
      expect(told.timersUnread).toBe('lost');
    });
  });

  describe('an original that the timers exclude', () => {
    const placement = { machine: 'm1' };
    const LEFT = { repositoryGuid: 'F1', grandGuid: 'G1', parentGuid: 'G1' };
    const timer = (flags: string, unit = 'nightly') =>
      `/etc/systemd/system/rediacc-backup-${unit}.service:ExecStart=/r/renet backup snapshot --datastore ${WK_DATASTORE_PATH} ${flags} --parallelism 2\n`;
    const status = async (repositories: object, covers: string[] | undefined) => {
      answer = { ...FINISHED, stdout: SHOW };
      schedule.covers = covers;
      schedule.expectedStatusUnits.mockResolvedValue([
        {
          ...{ unitName: 'nightly', strategyName: 'nightly', schedule: '0 3 * * *' },
          ...(covers && { repoGuids: covers }),
        },
      ]);
      config.resources = {
        machines: { m1: { ip: '10.0.0.1', user: 'root', datastore: WK_DATASTORE_PATH } },
        repositories,
      };
      await rdcBackup('status', '-m', 'm1');
      return schedule.renderBackupScheduleStatus.mock.calls[0][3];
    };
    afterEach(() => {
      config.resources = undefined;
      schedule.covers = undefined;
      deployed.read.mockReset().mockResolvedValue('');
    });

    it.each([
      [
        'its app was deleted through the hosted service',
        'shop',
        { shop: { placement, grand: 'test', tags: { test: LEFT } } },
      ],
      [
        'it was given a name of its own by hand',
        'shop2',
        { shop2: { placement, grand: 'latest', tags: { latest: LEFT } } },
      ],
    ])('is named with the strategy (%s)', async (_how, name, repositories) => {
      deployed.read.mockResolvedValue(timer('--exclude-repo F1'));
      expect((await status(repositories, ['F1'])).leftOut).toEqual([{ name, strategy: 'nightly' }]);
    });

    it('is named too when the strategy cannot be resolved any more', async () => {
      deployed.read.mockResolvedValue(timer('--exclude-repo F1'));
      const shop = { placement, grand: 'test', tags: { test: LEFT } };
      expect((await status({ shop }, undefined)).leftOut).toEqual([
        { name: 'shop', strategy: 'nightly' },
      ]);
    });

    it('one that a list of the timer lacks is named, and one that all timers have is not', async () => {
      const app = (repositoryGuid: string) => ({
        ...{ placement, grand: 'latest', tags: { latest: { repositoryGuid } } },
      });
      deployed.read.mockResolvedValue(timer('--repo A1'));
      const told = await status({ a: app('A1'), b: app('B1') }, ['A1', 'B1']);
      expect(told.leftOut).toEqual([{ name: 'b', strategy: 'nightly' }]);
    });

    it('one that the config leaves out on purpose is not named', async () => {
      const shop = { placement, grand: 'latest', tags: { latest: { repositoryGuid: 'S1' } } };
      deployed.read.mockResolvedValue(timer('--exclude-repo S1'));
      expect(await status({ shop }, [])).not.toHaveProperty('leftOut');
    });

    it('a unit whose command is not in the answer is not taken for a good one', async () => {
      const shop = { placement, grand: 'latest', tags: { latest: { repositoryGuid: 'S1' } } };
      deployed.read.mockResolvedValue(timer('', 'other'));
      expect((await status({ shop }, ['S1'])).unseen).toEqual(['nightly']);
    });
  });

  it('renders the units the job read, though the bindings changed after it started', async () => {
    answer = { ...FINISHED, stdout: SHOW };
    schedule.expectedStatusUnits.mockResolvedValueOnce(EXPECTED).mockResolvedValue([]);

    await rdcBackup('status', '-m', 'm1');

    expect(schedule.renderBackupScheduleStatus).toHaveBeenCalledWith('m1', EXPECTED, SHOW, TARGETS);
  });

  it('hands the ticket back past the attach window and renders nothing yet', async () => {
    answer = RUNNING;

    await rdcBackup('status', '-m', 'm1');

    expect(executed).toHaveLength(1);
    expect(schedule.renderBackupScheduleStatus).not.toHaveBeenCalled();
    expect(mockRenderFailure).not.toHaveBeenCalled();
  });

  it('renders a failed job as a failure and prints no table', async () => {
    answer = { ...FINISHED, success: false, exitCode: 1, state: 'failed', error: 'job failed' };

    await rdcBackup('status', '-m', 'm1');

    expect(mockRenderFailure).toHaveBeenCalledTimes(1);
    expect(schedule.renderBackupScheduleStatus).not.toHaveBeenCalled();
  });

  it('makes no job when no strategy is bound, and still reports through the renderer', async () => {
    schedule.expectedStatusUnits.mockResolvedValue([]);

    await rdcBackup('status', '-m', 'm1');

    expect(executed).toHaveLength(0);
    expect(schedule.renderBackupScheduleStatus).toHaveBeenCalledWith('m1', [], '');
  });

  it('fails on a failed journal job instead of printing an empty journal', async () => {
    const failed = { ...FINISHED, success: false, exitCode: 1, state: 'failed' as const };
    answer = { ...FINISHED, stdout: SHOW };
    // The table step runs inside the first job; the journal job after it answers with the failure.
    let tableSteps = 0;
    schedule.renderBackupScheduleStatus.mockImplementation(() => {
      tableSteps += 1;
      answer = failed;
    });

    await rdcBackup('status', 'nightly', '-m', 'm1');

    expect(tableSteps).toBe(1);
    expect(executed).toHaveLength(2);
    expect(mockRenderFailure).toHaveBeenCalledTimes(1);
    const { outputService } = await import('../../services/core/output.js');
    expect(vi.mocked(outputService.info)).not.toHaveBeenCalledWith(
      expect.stringContaining('Recent logs')
    );
  });

  it('control: a succeeding journal job renders no failure and prints the heading', async () => {
    answer = { ...FINISHED, stdout: SHOW };

    await rdcBackup('status', 'nightly', '-m', 'm1');

    expect(mockRenderFailure).not.toHaveBeenCalled();
    const { outputService } = await import('../../services/core/output.js');
    expect(vi.mocked(outputService.info)).toHaveBeenCalledWith(
      expect.stringContaining('Recent logs (nightly)')
    );
  });

  it('control: the strategy journal goes to stdout in table format', async () => {
    answer = { ...FINISHED, stdout: SHOW };
    const { writeStdout, writeStderr } = await import('../../services/core/request-context.js');
    vi.mocked(writeStdout).mockClear();
    vi.mocked(writeStderr).mockClear();

    await rdcBackup('status', 'nightly', '-m', 'm1');

    expect(vi.mocked(writeStdout)).toHaveBeenCalledWith(expect.stringContaining('Id=rediacc'));
    expect(vi.mocked(writeStderr)).not.toHaveBeenCalledWith(expect.stringContaining('Id=rediacc'));
  });

  it.each(['json', 'yaml', 'csv'] as const)(
    '-o %s keeps the journal text off stdout so the table document stays parseable',
    async (format) => {
      answer = { ...FINISHED, stdout: SHOW };
      const { writeStdout, writeStderr } = await import('../../services/core/request-context.js');
      const { setCurrentOutputFormat, currentOutputFormat } = await import(
        '../../services/core/output-format.js'
      );
      vi.mocked(writeStdout).mockClear();
      vi.mocked(writeStderr).mockClear();
      const previous = currentOutputFormat();
      setCurrentOutputFormat(format);
      try {
        await rdcBackup('status', 'nightly', '-m', 'm1');
      } finally {
        setCurrentOutputFormat(previous);
      }

      expect(vi.mocked(writeStdout)).not.toHaveBeenCalled();
      expect(vi.mocked(writeStderr)).toHaveBeenCalledWith(expect.stringContaining('Id=rediacc'));
    }
  );

  it('the table step refuses a missing or malformed expected param, and renders with a valid one', async () => {
    const { resolveStepHandler } = await import('../../services/jobs/steps.js');
    const handler = await resolveStepHandler('renderBackupStatus');
    const ctx = { machine: 'm1', output: SHOW };
    await expect(handler({ ...ctx, params: {} } as never)).rejects.toThrow('"expected" is missing');
    await expect(handler({ ...ctx, params: { expected: '{}' } } as never)).rejects.toThrow(
      'not a JSON array'
    );
    expect(schedule.renderBackupScheduleStatus).not.toHaveBeenCalled();
    await handler({ ...ctx, params: { expected: '[]' } } as never);
    expect(schedule.renderBackupScheduleStatus).toHaveBeenCalledWith('m1', [], SHOW, undefined);
  });

  it('reads the strategy journal through a second backup-journal job, with no client SSH command', async () => {
    answer = { ...FINISHED, stdout: SHOW };

    await rdcBackup('status', 'nightly', '-m', 'm1');

    expect(executed).toHaveLength(2);
    expect(executed[1]).toMatchObject({
      functionName: 'backup-journal',
      machineName: 'm1',
      commandKind: { name: 'backup-journal', args: { strategy: 'nightly' } },
    });
    expect(machine.commands).toEqual([]);
  });
});

describe('backup status with the real renderer', () => {
  const EXPECTED = [
    { unitName: 'nightly', strategyName: 'nightly', schedule: '0 3 * * *' },
    { unitName: 'nightly.repo.gitlab', strategyName: 'nightly', schedule: '0 4 * * *' },
  ];
  // One loaded, active timer that never fired, and one unit with no timer on the machine.
  // The job folds each stdout line into an event and drops the empty ones, so no blank separator survives.
  const SHOW =
    'Id=rediacc-backup-nightly.timer\nLoadState=loaded\nActiveState=active\n' +
    'Id=rediacc-backup-nightly.service\nLoadState=loaded\nActiveState=inactive\n' +
    'Id=rediacc-backup-nightly.repo.gitlab.timer\nLoadState=not-found\nActiveState=inactive\n' +
    'Id=rediacc-backup-nightly.repo.gitlab.service\nLoadState=not-found\nActiveState=inactive\n';

  beforeEach(async () => {
    const actual = await vi.importActual<typeof import('../../services/backup/backup-schedule.js')>(
      '../../services/backup/backup-schedule.js'
    );
    schedule.expectedStatusUnits.mockResolvedValue(EXPECTED);
    schedule.renderBackupScheduleStatus.mockImplementation(actual.renderBackupScheduleStatus);
  });

  it('prints the table the old command printed, from the job output, and sets exit 1 for the unscheduled unit', async () => {
    answer = { ...FINISHED, stdout: SHOW };
    const { outputService } = await import('../../services/core/output.js');

    await rdcBackup('status', '-m', 'm1');

    expect(outputService.print).toHaveBeenCalledTimes(1);
    expect(outputService.print).toHaveBeenCalledWith(
      [
        {
          strategy: 'nightly',
          unit: 'nightly',
          status: 'scheduled',
          nextRun: '-',
          missed: '-',
          ...HOME_COLUMNS,
        },
        {
          strategy: 'nightly',
          unit: 'nightly.repo.gitlab',
          status: 'not scheduled',
          nextRun: '-',
          missed: 'not scheduled: no timer on the machine (run: rdc backup schedule)',
          ...HOME_COLUMNS,
        },
      ],
      'table'
    );
    expect(mockSetExitCode).toHaveBeenCalledWith(1);
  });

  it('empty job output prints could-not-read, not "no timer", and exits 2', async () => {
    answer = { ...FINISHED, stdout: '' };
    const { outputService } = await import('../../services/core/output.js');

    await rdcBackup('status', '-m', 'm1');

    const rows = vi.mocked(outputService.print).mock.calls[0][0] as {
      status: string;
      missed: string;
    }[];
    expect(rows.map((r) => r.status)).toEqual(['unreadable', 'unreadable']);
    expect(rows[0].missed).toMatch(/could not be read/);
    expect(JSON.stringify(rows)).not.toMatch(/no timer/);
    expect(mockSetExitCode).toHaveBeenCalledWith(2);
  });

  it('control: a table where every unit is scheduled sets no exit code', async () => {
    schedule.expectedStatusUnits.mockResolvedValue(EXPECTED.slice(0, 1));
    answer = { ...FINISHED, stdout: SHOW };

    await rdcBackup('status', '-m', 'm1');

    expect(mockSetExitCode).not.toHaveBeenCalled();
  });
});

describe('backup schedule unit content', () => {
  it('renders the service and timer units byte for byte', async () => {
    const generator = await import('../../services/backup/backup-schedule-unit-generator.js');
    const destinations = STRATEGY.destinations as never;

    const built = generator.generateServiceUnit(
      'nightly',
      STRATEGY as never,
      destinations,
      WK_DATASTORE_PATH,
      '/r/renet',
      { exclude: [] } as never,
      8
    );

    expect(built.serviceContent).toBe(
      [
        '[Unit]',
        'Description=Rediacc Scheduled Backup (nightly)',
        'After=network-online.target',
        'OnFailure=rediacc-backup-nightly.alert.service',
        '',
        '[Service]',
        'Type=oneshot',
        'Nice=10',
        'IOSchedulingClass=best-effort',
        'IOSchedulingPriority=7',
        'CPUQuota=400%',
        'TimeoutStartSec=infinity',
        'KillMode=mixed',
        'TimeoutStopSec=90',
        'SuccessExitStatus=22',
        'ExecStartPre=-/r/renet license renew --jitter 45s',
        `ExecStart=/bin/sh -c '${generator.HAND_ON_THE_TERM} rc=0; ` +
          `run /r/renet backup snapshot --datastore ${WK_DATASTORE_PATH} --parallelism 2 --expected-interval 86400s --cpu-limit 50 --cpu-quota 400% ; ` +
          `[ -n "$$t" ] || { s=$$rc; r=22; run /r/renet backup verify --datastore ${WK_DATASTORE_PATH} --level spot ; ` +
          `[ "$$t/$$r" != 1/22 ] || rc=$$s; }; exit $$rc'`,
        '',
        '[Install]',
        'WantedBy=multi-user.target',
        '',
      ].join('\n')
    );
    expect(built.envVars).toEqual({});
    expect(generator.generateTimerUnit('nightly', generator.cronToOnCalendar('0 3 * * *'))).toBe(
      '[Unit]\nDescription=Rediacc Backup Timer (nightly)\n\n[Timer]\nOnCalendar=*-*-* 03:00:00\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n'
    );
  });
});

describe('backup schedule', () => {
  it('hands the apply job its two follow-up steps and prints the success once it applied', async () => {
    schedule.pushBackupSchedule.mockResolvedValue('applied');

    await rdcBackup('schedule', '-m', 'm1');

    expect(schedule.pushBackupSchedule).toHaveBeenCalledTimes(1);
    const [machineName, options] = schedule.pushBackupSchedule.mock.calls[0] as [
      string,
      { steps: { name: string; params: Record<string, unknown> }[] },
    ];
    expect(machineName).toBe('m1');
    expect(options.steps.map((st) => st.name)).toEqual([
      'seedStrategyRetention',
      'warnIfConfigStorageUnenrolled',
    ]);
    expect(options.steps[0].params).toEqual({ strategies: 'nightly', machine: 'm1' });
    expect(executed).toHaveLength(0);
  });

  it.each(['applied', 'unchanged', 'dry-run', 'pending'])(
    'as JSON it is one document with the originals and the forks left out (%s)',
    async (result) => {
      const placement = { machine: 'm1' };
      config.resources = {
        machines: { m1: { ip: '10.0.0.1', user: 'root', datastore: WK_DATASTORE_PATH } },
        repositories: {
          gitlab: {
            ...{ placement, grand: 'latest' },
            tags: {
              latest: { repositoryGuid: 'G1' },
              test: { repositoryGuid: 'F1', grandGuid: 'G1' },
            },
          },
        },
      };
      schedule.pushBackupSchedule.mockResolvedValue(result);
      const { outputService } = await import('../../services/core/output.js');
      const { setCurrentOutputFormat } = await import('../../services/core/output-format.js');
      setCurrentOutputFormat('json');
      await rdcBackup('schedule', '-m', 'm1').finally(() => {
        setCurrentOutputFormat('table');
        config.resources = undefined;
      });
      expect(outputService.print).toHaveBeenCalledExactlyOnceWith(
        { machine: 'm1', result, originals: ['gitlab'], forksLeftOut: ['gitlab:test'] },
        'json'
      );
    }
  );

  it('plans no step for a dry run', async () => {
    schedule.pushBackupSchedule.mockResolvedValue('dry-run');

    await rdcBackup('schedule', '-m', 'm1', '--dry-run');

    expect(schedule.pushBackupSchedule.mock.calls[0][1]).toMatchObject({ steps: [], dryRun: true });
  });

  it('prints no success while the job is pending: its steps run when it is observed finished', async () => {
    schedule.pushBackupSchedule.mockResolvedValue('pending');
    const { outputService } = await import('../../services/core/output.js');

    await rdcBackup('schedule', '-m', 'm1');

    expect(outputService.success).not.toHaveBeenCalled();
  });
});
