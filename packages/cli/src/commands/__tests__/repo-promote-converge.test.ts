import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// `repo promote` is machine-first: both images survive the swap, so a second swap would undo it. Each promote has a name that the machine knows, so the same command again saves the config and swaps nothing. A ticket of an older rdc has none: its error forbids the re-run and names the manual fix.

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const PLANNED = 'mautic:pre-promote-20261225';
const cfg = vi.hoisted(() => ({
  keep: vi.fn(),
  records: {} as Record<string, { repositoryGuid: string }>,
  fork: { key: 'mautic:test', guid: 'fork-guid' },
  info: vi.fn(),
  warn: vi.fn(),
  exec: vi.fn(),
  reconcile: vi.fn(),
  afterUp: vi.fn(),
  success: vi.fn(),
  kept: [] as { name: string; config: { repositoryGuid: string } }[],
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () =>
    Promise.resolve({ machineName: 'hostinger', repoKey: cfg.fork.key, kubeCluster: undefined }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: (key: string) => Promise.resolve(cfg.records[key]),
    resolveDestructiveTarget: (key: string) =>
      Promise.resolve({
        key,
        config: { repositoryGuid: cfg.fork.guid, parentGuid: 'grand-guid' },
      }),
    listRepositories: () =>
      Promise.resolve([{ name: 'mautic', config: { repositoryGuid: 'grand-guid' } }, ...cfg.kept]),
  },
}));
vi.mock('../../services/config/pre-promote-entry.js', () => ({
  choosePrePromoteKey: () => Promise.resolve(PLANNED),
  keepReplacedData: cfg.keep,
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: cfg.exec }),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: cfg.reconcile,
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
}));
vi.mock('../repo-batch-utils.js', () => ({ postRepoUpTasks: cfg.afterUp }));
vi.mock('../../utils/repo-executor.js', () => ({ recordedDatastoreMount: () => undefined }));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn(),
  CMD: { REPO_PROMOTE: 'repo.promote' },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: cfg.info, success: cfg.success, warn: cfg.warn, error: vi.fn() },
}));

// A failure that is rendered exits the process of an agent.
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));

const failures = vi.hoisted(() => ({ handled: [] as unknown[] }));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<typeof import('../../utils/errors.js')>()),
  handleError: (e: unknown) => {
    failures.handled.push(e);
    throw e;
  },
}));

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach } from 'vitest';
import { RemoteWriteFailedClosedError } from '../../adapters/remote-config-errors.js';
import { setCommandJobDeps } from '../../services/jobs/command-job.js';
import { getStepDefinition, resolveStepHandler } from '../../services/jobs/steps.js';
import { TicketStore } from '../../services/jobs/ticket-store.js';
import { registerRepoPromoteCommand } from '../repo-promote.js';

// The promote is one job: the config swap is its success step, so a failed swap is the step's warning, not a throw.
const warnings: string[] = [];
let ticketDir: string;
function installJob(): void {
  ticketDir = mkdtempSync(join(tmpdir(), 'repo-promote-converge-'));
  const store = new TicketStore('test', ticketDir);
  setCommandJobDeps({
    executor: () => ({ execute: cfg.exec }),
    store: () => store,
    stepDeps: () =>
      Promise.resolve({
        observer: { configName: 'test' },
        warn: (text: string) => void warnings.push(text),
        claim: ({ steps }) =>
          Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
      }),
  });
}
afterEach(() => {
  setCommandJobDeps();
  rmSync(ticketDir, { recursive: true, force: true });
  process.exitCode = 0;
});

const run = async (...more: string[]) => {
  const repo = new Command().exitOverride();
  registerRepoPromoteCommand(repo);
  await repo.parseAsync(['node', 'x', 'promote', cfg.fork.key, '-y', ...more]);
};

/** The calls that swap; the machine is asked before whether it has both. */
const promotes = () =>
  cfg.exec.mock.calls.filter(([call]) => call.functionName === 'repository_promote');

const DONE = { success: true, stdout: '', stderr: '', exitCode: 0 };
/** The answers to the first calls that promote or confirm; any other call is answered as done. */
const answers = (...first: object[]) =>
  cfg.exec.mockImplementation(({ functionName }: { functionName: string }) =>
    Promise.resolve((functionName === 'repository_promote' ? first.shift() : undefined) ?? DONE)
  );

describe('repo promote of a fork whose app is on another machine', () => {
  beforeEach(() => {
    failures.handled.length = 0;
    installJob();
  });
  const has = (...guids: string[]) =>
    cfg.exec.mockReset().mockImplementation(({ functionName }: { functionName: string }) =>
      Promise.resolve({
        ...{ success: true, stderr: '', exitCode: 0 },
        stdout:
          functionName === 'repository_list' ? JSON.stringify(guids.map((name) => ({ name }))) : '',
      })
    );

  it('is refused with that reason, and nothing is swapped', async () => {
    has('fork-guid');
    await expect(run()).rejects.toThrow(/notTogether.*"missing":"mautic"/);
    expect(promotes()).toEqual([]);
  });

  it('control: with both on the machine it goes on', async () => {
    has('fork-guid', 'grand-guid');
    await run();
    expect(promotes()).not.toEqual([]);
  });
});

describe('repo promote after a config save failure', () => {
  beforeEach(() => {
    failures.handled.length = 0;
    warnings.length = 0;
    installJob();
    cfg.keep.mockReset().mockResolvedValue(PLANNED);
    cfg.info.mockReset();
    cfg.warn.mockReset();
    cfg.reconcile.mockReset().mockResolvedValue(undefined);
    cfg.exec.mockReset().mockResolvedValue({ success: true, stdout: '', stderr: '', exitCode: 0 });
  });

  it('says that the same command settles it when the save fails, and tells the machine nothing', async () => {
    cfg.keep.mockRejectedValue(
      new RemoteWriteFailedClosedError('rediacc', WK_ACCOUNT_DEFAULT_ORIGIN, new Error('down'))
    );
    await run();
    expect(promotes()).toHaveLength(1);
    const text = warnings[0];
    expect(text).toContain('commands.repo.promote.configSaveFailedRepeat');
    expect(text).toContain('"fork":"mautic:test"');
    expect(text).toContain(`"backup":"${PLANNED}"`);
    expect(process.exitCode).toBe(1);
    expect(cfg.reconcile).not.toHaveBeenCalled();
  });

  it('a non-network save failure exits with the general error code (red on old code)', async () => {
    cfg.keep.mockRejectedValue(new Error('disk full'));
    await run();
    expect(cfg.reconcile).not.toHaveBeenCalled();
    const text = warnings[0];
    expect(text).toContain('commands.repo.promote.configSaveFailedRepeat');
    expect(text).toContain('"fork":"mautic:test"');
    expect(text).toContain(`"backup":"${PLANNED}"`);
    expect(text).toContain('disk full');
    expect(process.exitCode).toBe(1);
  });

  it('the normal path promotes, settles the config and reconciles, rc 0', async () => {
    await run();
    expect(promotes()).toHaveLength(2);
    expect(cfg.keep).toHaveBeenCalledExactlyOnceWith('mautic:test', 'fork-guid', PLANNED);
    expect(cfg.reconcile).toHaveBeenCalledWith('hostinger');
    expect(failures.handled).toHaveLength(0);
  });

  const sent = () => promotes().map(([call]) => call.params);

  it('gives the promote a name, and tells the machine that it is known once the config is saved', async () => {
    cfg.keep.mockImplementation(() => {
      expect(sent()).toHaveLength(1);
      return Promise.resolve(PLANNED);
    });
    await run();
    const [first, second] = sent();
    const both = { parent: 'grand-guid', fork: 'fork-guid' };
    expect(first).toEqual({
      ...both,
      operation: expect.stringMatching(/^[0-9a-f-]{36}$/),
      confirm: 'later',
      expect: JSON.stringify({ name: 'mautic:test', lineage: 'fork', grand: 'grand-guid' }),
    });
    const { operation } = first;
    expect(second).toEqual({ ...both, operation, confirm: 'now', kept_as: PLANNED });
    await run();
    expect(sent()[2].operation).not.toBe(first.operation);
  });

  it('is the same promote when it is ordered again after the config was not saved', async () => {
    cfg.keep.mockRejectedValueOnce(new Error('disk full'));
    await run();
    await run();
    expect(sent().map(({ confirm }) => confirm)).toEqual(['later', 'later', 'now']);
    expect(new Set(sent().map(({ operation }) => operation)).size).toBe(1);
  });

  it('is the same promote when its answer was lost', async () => {
    answers({ success: false, error: 'connection lost', exitCode: 1 });
    await run();
    expect(cfg.keep).not.toHaveBeenCalled();
    await run();
    expect(new Set(sent().map(({ operation }) => operation)).size).toBe(1);
  });

  it.each([
    ['the way back, which has the GUID under another name', { key: PLANNED, guid: 'fork-guid' }],
    ['a new fork of that name', { key: 'mautic:test', guid: 'new-guid' }],
  ])('is another promote when it is %s', async (_what, fork) => {
    answers({ success: false, error: 'connection lost', exitCode: 1 });
    await run();
    const before = cfg.fork;
    cfg.fork = fork;
    try {
      await run();
    } finally {
      cfg.fork = before;
    }
    expect(new Set(sent().map(({ operation }) => operation)).size).toBe(2);
  });

  it('leaves the step undone when the machine could not be told', async () => {
    answers(DONE, { success: false, error: 'gone' });
    await run();
    expect(warnings[0]).toContain('commands.repo.promote.notConfirmed');
    expect(process.exitCode).toBe(1);
  });

  it('says that the app is down, and that it will not start by itself', async () => {
    const answer = { success: true, app_down: 'it is down', autostart_lost: 'no autostart' };
    answers({ success: true, stdout: JSON.stringify(answer), exitCode: 0 });
    await run();
    expect(cfg.warn.mock.calls).toEqual([['it is down'], ['no autostart']]);
    // A later observer of the job reads it from the machine.
    expect(getStepDefinition('settlePromote')?.needsOutput).toBe(true);
  });

  it('names the entry that was really written, when the planned name was taken by then', async () => {
    cfg.keep.mockResolvedValue(`${PLANNED}-2`);
    await run();
    const said = cfg.info.mock.calls.map(([line]) => String(line));
    expect(said).toContain(`commands.repo.promote.backupInfo:{"backup":"${PLANNED}-2"}`);
    expect(said).toContain(
      `commands.repo.promote.revertHint:{"command":"rdc repo promote ${PLANNED}-2"}`
    );
    expect(sent()[1].kept_as).toBe(`${PLANNED}-2`);
  });
});

describe('production runs again after a promote', () => {
  beforeEach(() => {
    failures.handled.length = 0;
    warnings.length = 0;
    installJob();
    cfg.kept = [];
    cfg.keep.mockReset().mockImplementation(() => {
      cfg.kept = [{ name: `${PLANNED}-2`, config: { repositoryGuid: 'fork-guid' } }];
      return Promise.resolve(`${PLANNED}-2`);
    });
    for (const fn of [cfg.info, cfg.warn, cfg.success, cfg.afterUp, cfg.exec]) fn.mockReset();
    cfg.reconcile.mockReset().mockResolvedValue(undefined);
  });

  /** The machine swaps and says `more`; `up` is its answer to a start. */
  const machine = (more: object, { up = DONE, told = DONE }: { up?: object; told?: object } = {}) =>
    cfg.exec.mockImplementation(
      ({ functionName, params }: { functionName: string; params: { confirm?: string } }) => {
        if (functionName === 'repository_up') return Promise.resolve(up);
        if (functionName !== 'repository_promote') return Promise.resolve(DONE);
        if (params.confirm === 'now') return Promise.resolve(told);
        const stdout = JSON.stringify({ success: true, app_down: 'it is down', ...more });
        return Promise.resolve({ ...DONE, stdout });
      }
    );
  /** What was asked for, in its order: the swap, the word that it is known, the start. */
  const asked = () =>
    cfg.exec.mock.calls
      .map(([{ functionName, params }]) => params.confirm ?? functionName)
      .filter((what) => what !== 'repository_list');
  const ups = () =>
    cfg.exec.mock.calls.map(([call]) => call).filter((c) => c.functionName === 'repository_up');
  const lines = (fn: { mock: { calls: unknown[][] } }) =>
    fn.mock.calls.map(([line]) => String(line));
  const BACK = `{"command":"rdc repo promote ${PLANNED}-2"}`;

  it.each([
    ['production ran', { app: true, fork: false }],
    ['both ran', { app: true, fork: true }],
  ])(
    '%s: it is started once the machine knows the promote, and that is said',
    async (_what, ran) => {
      machine({ ran_before: ran });
      await run();
      expect(asked()).toEqual(['later', 'now', 'repository_up']);
      // Production under its own name, never the data that were replaced.
      expect(ups()).toMatchObject([{ machineName: 'hostinger', params: { repository: 'mautic' } }]);
      expect(lines(cfg.info)).toContainEqual(
        'commands.repo.promote.startsAgain:{"name":"mautic","fork":"mautic:test"}'
      );
      expect(lines(cfg.success)).toContainEqual(expect.stringContaining('promote.started'));
      expect(cfg.afterUp).toHaveBeenCalledExactlyOnceWith('mautic', 'hostinger');
      // It is not down any more, so nobody is told that it is.
      expect(cfg.warn).not.toHaveBeenCalled();
      expect(process.exitCode ?? 0).toBe(0);
    }
  );

  it.each([
    ['only the fork ran', { app: false, fork: true }],
    ['neither ran', { app: false, fork: false }],
  ])(
    '%s: production was off and stays off, and the command for it is named',
    async (_what, ran) => {
      machine({ ran_before: ran });
      await run();
      expect(asked()).toEqual(['later', 'now']);
      const about = '{"name":"mautic","fork":"mautic:test","command":"rdc repo up mautic"}';
      expect(lines(cfg.warn)).toEqual([`commands.repo.promote.staysOff:${about}`]);
      expect(cfg.success).not.toHaveBeenCalledWith(expect.stringContaining('promote.started'));
      expect(process.exitCode ?? 0).toBe(0);
    }
  );

  const UNKNOWN =
    'commands.repo.promote.startUnknown:{"name":"mautic","command":"rdc repo up mautic"}';
  it.each([
    ['an older renet says only that it is down', {}, 'it is down'],
    ['an older renet says nothing', { app_down: undefined }, UNKNOWN],
    ['the field has a form that rdc does not know', { ran_before: 'yes' }, 'it is down'],
    ['the field does not say it of production', { ran_before: { fork: true } }, 'it is down'],
  ])('%s: nothing is started, and that is said', async (_what, more, word) => {
    machine(more);
    await run();
    expect(ups()).toEqual([]);
    expect(lines(cfg.warn)).toEqual([word]);
    expect(process.exitCode ?? 0).toBe(0);
  });

  it('a start that fails names the command for it and the way back, and is no success', async () => {
    machine(
      { ran_before: { app: true } },
      { up: { success: false, error: 'no port', exitCode: 3 } }
    );
    await run();
    expect(lines(cfg.warn).slice(0, 2)).toEqual([
      'commands.repo.promote.startFailed:{"name":"mautic","command":"rdc repo up mautic"}',
      `commands.repo.promote.startFailedBack:${BACK}`,
    ]);
    expect(warnings.join('\n')).toContain('no port');
    expect(cfg.afterUp).not.toHaveBeenCalled();
    expect(process.exitCode).toBe(1);
  });

  it.each([
    ['the config was not saved', () => cfg.keep.mockRejectedValue(new Error('disk full')), DONE],
    ['the machine was not told', () => undefined, { success: false, error: 'gone' }],
  ])(
    '%s: it is not started yet, and the command for later is named',
    async (_what, given, told) => {
      machine({ ran_before: { app: true } }, { told });
      given();
      await run();
      expect(ups()).toEqual([]);
      expect(warnings.join('\n')).toMatch(/startWaits:.*"command":"rdc repo up mautic"/);
      expect(process.exitCode).toBe(1);
    }
  );

  it('the same command again finishes the promote and starts it', async () => {
    machine({ ran_before: { app: true } });
    cfg.keep.mockRejectedValueOnce(new Error('disk full'));
    await run();
    expect(ups()).toEqual([]);
    await run();
    expect(ups()).toHaveLength(1);
  });

  it('--skip-router-restart holds for the start as well', async () => {
    machine({ ran_before: { app: true } });
    await run('--skip-router-restart');
    expect(ups()[0].skipRouterRestart).toBe(true);
    await run();
    expect(ups()[1].skipRouterRestart).toBeUndefined();
  });
});

describe('a ticket of an older rdc, which does not say which fork was promoted', () => {
  const FORK = 'mautic:test';
  const old = async (fork = FORK) => {
    const settle = await resolveStepHandler('settlePromote');
    const params = { fork, grand: 'mautic', machine: 'hostinger', backup: PLANNED };
    return settle({ machine: 'hostinger', params } as unknown as Parameters<typeof settle>[0]);
  };
  const has = (...entries: [string, string][]) => {
    cfg.records = Object.fromEntries(entries.map(([key, guid]) => [key, { repositoryGuid: guid }]));
    cfg.keep.mockReset().mockResolvedValue(PLANNED);
    cfg.reconcile.mockReset().mockResolvedValue(undefined);
  };

  it('moves the fork when no entry is there yet, and finds the entry when it runs again', async () => {
    has([FORK, 'old']);
    await old();
    expect(cfg.keep).toHaveBeenCalledWith(FORK, 'old', PLANNED);
    has([PLANNED, 'old']);
    await old();
    expect(cfg.keep).toHaveBeenCalledWith(FORK, 'old', PLANNED);
    expect(cfg.reconcile).toHaveBeenCalledTimes(1);
  });

  it('goes on when both names are one, on the way back, or one image, after a step that was stopped', async () => {
    has([PLANNED, 'old']);
    await old(PLANNED);
    expect(cfg.keep).toHaveBeenCalledExactlyOnceWith(PLANNED, 'old', PLANNED);
    has([FORK, 'old'], [PLANNED, 'old']);
    await old();
    expect(cfg.keep).toHaveBeenCalledExactlyOnceWith(FORK, 'old', PLANNED);
  });

  it('touches nothing when both are there, since the fork can be a new one, and names both', async () => {
    has([FORK, 'new'], [PLANNED, 'old']);
    await expect(old()).rejects.toThrow(
      /"mautic:test" and "mautic:pre-promote-20261225" are both in the config.*Nothing was changed/
    );
    expect(cfg.keep).not.toHaveBeenCalled();
  });
});
