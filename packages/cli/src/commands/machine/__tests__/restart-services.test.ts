/**
 * `machine restart-services <m> --include-docker --repo <name>` maps the repo to its network id and scopes the
 * rolling restart to it. A renet that predates the scope answers with a refusal, and the command must exit 1
 * without ever running an unscoped restart.
 */
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installJobDeps } from '../../__tests__/job-deps.js';

const DEFAULT = vi.hoisted(() => '');
const mocks = vi.hoisted(() => ({
  error: vi.fn(),
  info: vi.fn(),
  success: vi.fn(),
  print: vi.fn(),
  warn: vi.fn(),
  renderFailure: vi.fn(),
  setExitCode: vi.fn(),
  repos: {} as Record<
    string,
    { repositoryGuid: string; networkId?: number; placement?: { machine: string } }
  >,
  /** What this machine lists, by the datastore. Undefined: it cannot be read. */
  lists: {} as Record<string, object[] | undefined>,
  datastores: {} as Record<string, { attachedTo: string }>,
  asked: [] as [string, string | undefined][],
  names: {} as Record<string, string>,
  format: 'table',
}));

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getOutputFormat: () => mocks.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../_validate.js', () => ({ assertMachineExists: async () => undefined }));
vi.mock('../../../services/core/output.js', () => ({
  outputService: {
    print: mocks.print,
    info: mocks.info,
    success: mocks.success,
    warn: mocks.warn,
    error: mocks.error,
  },
}));
vi.mock('../../../services/core/request-context.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  setExitCode: mocks.setExitCode,
  writeStdout: vi.fn(),
  writeStderr: vi.fn(),
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: async (ref: string) => mocks.repos[ref],
    getRepositoryGuidMap: async () => mocks.names,
    getCurrent: async () => ({ state: { datastores: mocks.datastores } }),
  },
}));
vi.mock('../../../services/repo/repo-mount-check.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  listRepos: (machine: string, { datastore }: { datastore?: string }) => {
    mocks.asked.push([machine, datastore]);
    const place = Object.keys(mocks.lists).find((one) => one === (datastore ?? DEFAULT));
    const rows = place === undefined ? [] : mocks.lists[place];
    return rows === undefined ? Promise.reject(new Error('no list')) : Promise.resolve(rows);
  },
}));
vi.mock('../../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: mocks.renderFailure,
}));

const { registerRestartServicesCommand } = await import('../restart-services.js');
const { createOutputState, runInRequestContext } = await import(
  '../../../services/core/request-context.js'
);

/** A row of the machine's own list. */
const listed = (app: string, networkId?: number) => ({
  guid: `guid-${app}`,
  networkId,
  isFork: false,
});

type Executed = {
  functionName: string;
  commandKind?: { name: string; args?: Record<string, unknown> };
};

const OK = { success: true, exitCode: 0, durationMs: 1, state: 'succeeded' as const };

let executed: Executed[];
let answer: Record<string, unknown>;
let restoreJobDeps: () => void;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.format = 'table';
  executed = [];
  answer = { ...OK, stdout: JSON.stringify({ processes: [], repos: [] }) };
  mocks.names = {};
  const placement = { machine: 'm1' };
  mocks.repos = {
    mail: { repositoryGuid: 'guid-mail', networkId: 2880, placement },
    bare: { repositoryGuid: 'guid-bare', placement },
  };
  mocks.lists = { [DEFAULT]: [listed('mail', 2880), listed('bare')] };
  mocks.datastores = {};
  mocks.asked = [];
  restoreJobDeps = installJobDeps((options) => {
    executed.push(options as unknown as Executed);
    return Promise.resolve(answer as never);
  });
});

afterEach(() => {
  restoreJobDeps();
});

async function run(...argv: string[]) {
  const program = new Command();
  program.exitOverride();
  registerRestartServicesCommand(program.command('machine'));
  await program.parseAsync(['machine', 'restart-services', 'm1', ...argv], { from: 'user' });
}

describe('machine restart-services --repo', () => {
  it('maps the repo to its network id and passes it to the restart job', async () => {
    await run('--include-docker', '--repo', 'mail');

    expect(executed).toHaveLength(1);
    expect(executed[0].commandKind).toEqual({
      name: 'daemons-restart',
      args: { 'include-docker': true, 'network-ids': [2880] },
    });
  });

  it('refuses a repo with no network id and runs nothing', async () => {
    await run('--include-docker', '--repo', 'bare');

    expect(executed).toHaveLength(0);
    expect(mocks.setExitCode).toHaveBeenCalledWith(1);
  });

  it('takes the number that a pushed copy has on this machine, and not that of the config', async () => {
    mocks.repos.mail.placement = { machine: 'm2' };
    mocks.lists[DEFAULT] = [listed('mail', 3008), listed('shop', 2880)];
    await run('--include-docker', '--repo', 'mail');

    expect(executed.map((e) => e.commandKind?.args?.['network-ids'])).toEqual([[3008]]);
  });

  it('finds the app in a named datastore of this machine, and asks no other machine', async () => {
    mocks.datastores = { fast: { attachedTo: 'm1' }, far: { attachedTo: 'm2' } };
    mocks.lists[DEFAULT] = [listed('shop', 2880)];
    mocks.lists['/mnt/rediacc-ds/fast'] = [listed('mail', 2944)];
    await run('--include-docker', '--repo', 'mail');

    expect(executed.map((e) => e.commandKind?.args?.['network-ids'])).toEqual([[2944]]);
    expect(mocks.asked).toEqual([
      ['m1', undefined],
      ['m1', expect.stringContaining('fast')],
    ]);
  });

  it.each<[string, unknown, string]>([
    ['another app has the number of the config there', [['shop', 2880]], 'repoNotThere'],
    ['the machine lists no app', [], 'repoNotThere'],
    ['the machine names no number for it', [['mail', undefined]], 'repoNotThere'],
    [
      'two apps claim its number',
      [
        ['mail', 2880],
        ['shop', 2880],
      ],
      'repoNotThere',
    ],
    [
      'another app claimed its number first',
      [
        ['shop', 2880],
        ['mail', 2880],
      ],
      'repoNotThere',
    ],
    ['the list cannot be read', undefined, 'repoNotSaid'],
  ])('refuses when %s, and runs nothing', async (_why, rows, key) => {
    mocks.lists[DEFAULT] = (rows as [string, number | undefined][] | undefined)?.map((row) =>
      listed(...row)
    );
    await run('--include-docker', '--repo', 'mail');

    expect(executed).toHaveLength(0);
    expect(mocks.error).toHaveBeenCalledExactlyOnceWith(
      `commands.machine.restartServices.${key}:{"repo":"mail","machine":"m1"}`
    );
    expect(mocks.setExitCode).toHaveBeenCalledWith(1);
  });

  it('gives a connection with a limit on apps alone only the place that the config has', async () => {
    const within = (limits: object) =>
      runInRequestContext({ output: createOutputState(), stdout: [], stderr: [], limits }, () =>
        run('--include-docker', '--repo', 'mail')
      );
    mocks.repos.mail.placement = { machine: 'm2' };
    await within({ repos: ['mail'] });
    expect(executed).toHaveLength(0);
    expect(mocks.asked).toEqual([]);
    expect(mocks.error).toHaveBeenCalledExactlyOnceWith(
      'commands.machine.restartServices.repoNotItsPlace:{"repo":"mail","machine":"m1"}'
    );

    await within({ machines: ['m1', 'm2'] });
    expect(executed).toHaveLength(1);
    mocks.repos.mail.placement = { machine: 'm1' };
    await within({ repos: ['mail'] });
    expect(executed).toHaveLength(2);
  });

  it('refuses an unknown repo and runs nothing', async () => {
    await run('--include-docker', '--repo', 'ghost');

    expect(executed).toHaveLength(0);
    expect(mocks.setExitCode).toHaveBeenCalledWith(1);
  });

  it('refuses --repo without --include-docker and runs nothing', async () => {
    await run('--repo', 'mail');

    expect(executed).toHaveLength(0);
    expect(mocks.setExitCode).toHaveBeenCalledWith(1);
  });

  // CONTROL: an older renet refuses the scope argument; the command must exit 1 and never retry unscoped.
  it.each([
    ['an unknown flag', 'Error: unknown flag: --network-id'],
    ['an argument refusal', 'daemons-restart job: argument "network-ids" is not allowed'],
  ])('exits 1 on an older renet answering %s, with no unscoped restart', async (_name, text) => {
    answer = {
      success: false,
      exitCode: 1,
      durationMs: 1,
      state: 'failed',
      stdout: '',
      stderr: text,
    };

    await run('--include-docker', '--repo', 'mail');

    expect(executed).toHaveLength(1);
    expect(
      executed.every((e) => (e.commandKind?.args?.['network-ids'] as unknown[]).length === 1)
    ).toBe(true);
    expect(mocks.setExitCode).toHaveBeenCalledWith(1);
    expect(mocks.error.mock.calls.join(' ')).toContain('restartServices.repoRenetTooOld');
  });

  it('does not read a refusal into a failed run whose stdout is a restart report', async () => {
    answer = {
      success: false,
      exitCode: 1,
      durationMs: 1,
      state: 'failed',
      stdout: JSON.stringify({
        processes: [
          {
            unit: 'rediacc-docker-2880',
            state: 'failed',
            error: 'Error: unknown flag: --network-id',
          },
        ],
        repos: [],
      }),
      stderr: '',
    };
    await run('--include-docker', '--repo', 'mail');
    expect(mocks.error.mock.calls.join(' ')).not.toContain('repoRenetTooOld');
  });

  it('reads the report after the per-unit progress lines of a daemons-restart job', async () => {
    const progress = (action: string) =>
      JSON.stringify({ event: 'progress', unit: 'rediacc-hub.service', action, elapsed_ms: 0 });
    answer = {
      ...OK,
      stdout: [
        progress('starting'),
        progress('restarted'),
        JSON.stringify({ processes: [], repos: [] }),
      ].join('\n'),
    };
    await run('--include-docker');
    expect(mocks.success).toHaveBeenCalledTimes(1);
    expect(mocks.setExitCode).not.toHaveBeenCalled();
  });

  describe('a job that succeeded and names an app that does not run', () => {
    const app = (fields: object) => ({
      unit: 'rediacc-docker-2880.service',
      network_id: 2880,
      containers: [],
      error: 'shop does not run',
      ...fields,
    });
    const report = (...repos: object[]) => {
      answer = { ...OK, stdout: JSON.stringify({ processes: [], repos }) };
    };

    it.each(['table', 'json'])('exits 1 and does not say completed (%s)', async (format) => {
      mocks.format = format;
      report(app({ healthy: true, error: undefined }), app({ healthy: false }));
      await run('--include-docker');
      expect(mocks.setExitCode).toHaveBeenCalledWith(1);
      expect(mocks.success).not.toHaveBeenCalled();
    });

    it('stays 0 and does not say completed when nobody knows whether a person has stopped it, and hands that on as data', async () => {
      report(app({ healthy: false, unsure: true }));
      await run('--include-docker');
      expect(mocks.setExitCode).not.toHaveBeenCalled();
      expect(mocks.success).not.toHaveBeenCalled();

      mocks.format = 'json';
      await run('--include-docker');
      expect(mocks.print.mock.calls[0][0]).toMatchObject({
        repos: [{ healthy: false, unsure: true }],
      });
      expect(mocks.setExitCode).not.toHaveBeenCalled();
    });

    it('exits 1 with what did not run to its end after the restarts', async () => {
      const error = 'the older binaries could not be read';
      answer = { ...OK, stdout: JSON.stringify({ processes: [], repos: [], error }) };
      mocks.format = 'json';
      await run();
      expect(mocks.setExitCode).toHaveBeenCalledWith(1);
      expect(mocks.print.mock.calls[0][0]).toMatchObject({ error });
      expect(mocks.success).not.toHaveBeenCalled();
    });

    it('exits 0 for one that did not run before the restart either', async () => {
      report(app({ healthy: false, was_down: true }), app({ healthy: false }));
      await run();
      expect(process.exitCode ?? 0).toBe(0);
    });

    it('exits 1 for one that is down beside one of which nobody knows', async () => {
      report(app({ healthy: false, unsure: true }), app({ healthy: false }));
      await run('--include-docker');
      expect(mocks.setExitCode).toHaveBeenCalledWith(1);
      expect(mocks.success).not.toHaveBeenCalled();
    });

    it('stays 0 when every app runs', async () => {
      report(app({ healthy: true, error: undefined }));
      await run('--include-docker');
      expect(mocks.setExitCode).not.toHaveBeenCalled();
      expect(mocks.success).toHaveBeenCalledTimes(1);
    });
  });

  describe('the names of the apps in the texts of the report', () => {
    const OPS = '152807f6-0000-4000-8000-000000000001';
    const STRANGER = '99999999-0000-4000-8000-000000000009';
    const process = (action: string, error: string) => ({
      pid: 7,
      unit: 'rediacc-docker-3000.service',
      exe: '/usr/bin/renet',
      action,
      error,
    });
    const report = {
      processes: [
        process('failed', `start it with rdc repo up ${OPS}`),
        process('stale', `waits for ${OPS.toUpperCase()}`),
      ],
      repos: [OPS, STRANGER].map((guid, i) => ({
        unit: `rediacc-docker-${i}.service`,
        network_id: i,
        healthy: false,
        containers: [],
        error: `start it with rdc repo up ${guid}`,
      })),
    };

    it.each([
      ['a job that succeeded', OK],
      ['a job that failed', { success: false, exitCode: 1, durationMs: 1 }],
    ])('%s names each one, and a GUID without a name stays whole', async (_name, result) => {
      mocks.names = { [OPS]: 'ops:latest' };
      answer = { ...result, stdout: JSON.stringify(report) };
      await run('--include-docker', '--json');
      const [printed] = mocks.print.mock.calls[0];
      expect(printed.failed[0].error).toBe('start it with rdc repo up ops');
      expect(printed.stale[0].reason).toBe('waits for ops');
      expect(printed.repos.map((repo: { error: string }) => repo.error)).toEqual([
        'start it with rdc repo up ops',
        `start it with rdc repo up ${STRANGER}`,
      ]);
    });

    it('leaves the GUID in a command of the machine and in a path', async () => {
      mocks.names = { [OPS]: 'ops:latest' };
      const way = `sudo renet repository resize --undo --name ${OPS} --datastore '${WK_DATASTORE_PATH}'`;
      const error = (id: string) =>
        `${id} is not started. Its disk is at ${WK_DATASTORE_PATH}/.snapshots/${OPS}-resize. To put it back, run on the machine: ${way}`;
      answer = {
        ...OK,
        stdout: JSON.stringify({
          processes: [],
          repos: [{ ...report.repos[0], error: error(OPS) }],
        }),
      };
      await run('--include-docker', '--json');
      const [printed] = mocks.print.mock.calls[0];
      expect(printed.repos[0].error).toBe(error('ops'));
    });
  });

  it('refuses a successful job whose stdout ends in a progress line (review a3da6bd9.1: renet prints the report last on success, so its absence is an error, never "nothing stale")', async () => {
    const progress = (action: string) =>
      JSON.stringify({ event: 'progress', unit: 'rediacc-hub.service', action, elapsed_ms: 0 });
    answer = {
      success: true,
      exitCode: 0,
      durationMs: 1,
      state: 'succeeded',
      stdout: [progress('starting'), progress('restarted')].join('\n'),
      stderr: '',
    };
    await run('--include-docker');
    expect(mocks.success).not.toHaveBeenCalled();
    expect(mocks.print).not.toHaveBeenCalled();
  });

  describe('a FAILED daemons-restart job with progress lines on stdout', () => {
    const progress = (action: string) =>
      JSON.stringify({ event: 'progress', unit: 'rediacc-hub.service', action, elapsed_ms: 0 });
    const failedRun = (stdout: string) => ({
      success: false,
      exitCode: 1,
      durationMs: 1,
      state: 'failed' as const,
      stdout,
      stderr: '',
    });

    it('prints the report that follows the progress lines and exits non-zero', async () => {
      mocks.format = 'json';
      const report = {
        processes: [{ unit: 'rediacc-hub.service', action: 'failed', error: 'stop timed out' }],
        repos: [],
      };
      answer = failedRun(
        [progress('starting'), progress('failed'), JSON.stringify(report)].join('\n')
      );
      await run('--include-docker', '--json');
      expect(mocks.renderFailure).not.toHaveBeenCalled();
      expect(mocks.print).toHaveBeenCalledTimes(1);
      const printed = mocks.print.mock.calls[0][0] as { failed: { error?: string }[] };
      expect(printed.failed).toHaveLength(1);
      expect(printed.failed[0].error).toBe('stop timed out');
      expect(mocks.setExitCode).toHaveBeenCalledWith(1);
    });

    it('falls back to the generic failure when stdout holds progress lines only', async () => {
      mocks.format = 'json';
      answer = failedRun([progress('starting'), progress('restarted')].join('\n'));
      await run('--include-docker', '--json');
      expect(mocks.print).not.toHaveBeenCalled();
      expect(mocks.renderFailure).toHaveBeenCalledTimes(1);
    });
  });

  it('does not call another unknown flag a renet that predates --repo', async () => {
    answer = {
      success: false,
      exitCode: 1,
      durationMs: 1,
      state: 'failed',
      stdout: '',
      stderr: 'Error: unknown flag: --include-docker',
    };
    await run('--include-docker', '--repo', 'mail');
    expect(mocks.error.mock.calls.join(' ')).not.toContain('repoRenetTooOld');
  });

  it('answers a refusal under --json with the error envelope, not plain error text', async () => {
    mocks.format = 'json';
    await expect(run('--include-docker', '--repo', 'ghost', '--json')).rejects.toThrow(
      /repoUnknown/
    );
    expect(mocks.error).not.toHaveBeenCalled();
    expect(executed).toHaveLength(0);

    answer = {
      success: false,
      exitCode: 1,
      durationMs: 1,
      state: 'failed',
      stdout: '',
      stderr: 'Error: unknown flag: --network-id',
    };
    await expect(run('--include-docker', '--repo', 'mail', '--json')).rejects.toThrow(
      /repoRenetTooOld/
    );
    expect(mocks.error).not.toHaveBeenCalled();
  });
});
