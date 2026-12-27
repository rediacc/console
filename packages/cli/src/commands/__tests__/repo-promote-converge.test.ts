import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// `repo promote` is machine-first and cannot converge on retry (both images survive the swap, so a re-run would swap the data back). When the config save fails after the machine promote, the error must say so, forbid the re-run and name the manual config fix.

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const PLANNED = 'mautic:pre-promote-20261225';
const cfg = vi.hoisted(() => ({
  keep: vi.fn(),
  records: {} as Record<string, { repositoryGuid: string }>,
  info: vi.fn(),
  exec: vi.fn(),
  reconcile: vi.fn(),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () =>
    Promise.resolve({ machineName: 'hostinger', repoKey: 'mautic:test', kubeCluster: undefined }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: (key: string) => Promise.resolve(cfg.records[key]),
    resolveDestructiveTarget: (key: string) =>
      Promise.resolve({
        key,
        config: { repositoryGuid: 'fork-guid', parentGuid: 'grand-guid' },
      }),
    listRepositories: () =>
      Promise.resolve([{ name: 'mautic', config: { repositoryGuid: 'grand-guid' } }]),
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
vi.mock('../../utils/repo-executor.js', () => ({ recordedDatastoreMount: () => undefined }));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn(),
  CMD: { REPO_PROMOTE: 'repo.promote' },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: cfg.info, success: vi.fn(), warn: vi.fn() },
}));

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
import { resolveStepHandler } from '../../services/jobs/steps.js';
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

const run = async () => {
  const repo = new Command().exitOverride();
  registerRepoPromoteCommand(repo);
  await repo.parseAsync(['node', 'x', 'promote', 'mautic:test', '-y']);
};

/** The calls that swap; the machine is asked before whether it has both. */
const promotes = () =>
  cfg.exec.mock.calls.filter(([call]) => call.functionName === 'repository_promote');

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
    expect(promotes()).toHaveLength(1);
  });
});

describe('repo promote after a config save failure', () => {
  beforeEach(() => {
    failures.handled.length = 0;
    warnings.length = 0;
    installJob();
    cfg.keep.mockReset().mockResolvedValue(PLANNED);
    cfg.info.mockReset();
    cfg.reconcile.mockReset().mockResolvedValue(undefined);
    cfg.exec.mockReset().mockResolvedValue({ success: true, stdout: '', stderr: '', exitCode: 0 });
  });

  it('names the manual config fix and forbids a re-run when the save fails (red on old code)', async () => {
    cfg.keep.mockRejectedValue(
      new RemoteWriteFailedClosedError('rediacc', WK_ACCOUNT_DEFAULT_ORIGIN, new Error('down'))
    );
    await run();
    expect(promotes()).toHaveLength(1);
    const text = warnings[0];
    expect(text).toContain('commands.repo.promote.configSaveFailed');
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
    expect(text).toContain('commands.repo.promote.configSaveFailed');
    expect(text).toContain('"fork":"mautic:test"');
    expect(text).toContain(`"backup":"${PLANNED}"`);
    expect(text).toContain('disk full');
    expect(process.exitCode).toBe(1);
  });

  it('the normal path promotes, settles the config and reconciles, rc 0', async () => {
    await run();
    expect(promotes()).toHaveLength(1);
    expect(cfg.keep).toHaveBeenCalledExactlyOnceWith('mautic:test', 'fork-guid', PLANNED);
    expect(cfg.reconcile).toHaveBeenCalledWith('hostinger');
    expect(failures.handled).toHaveLength(0);
  });

  it('names the entry that was really written, when the planned name was taken by then', async () => {
    cfg.keep.mockResolvedValue(`${PLANNED}-2`);
    await run();
    const said = cfg.info.mock.calls.map(([line]) => String(line));
    for (const key of ['backupInfo', 'revertHint']) {
      expect(said).toContain(`commands.repo.promote.${key}:{"backup":"${PLANNED}-2"}`);
    }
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
