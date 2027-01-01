import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// `repo delete` is machine-first. When the config save fails after the machine delete, the error must say so and name the retry; the retry (image now absent) must skip the machine dispatch and finish the config side.

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const settle = vi.hoisted(() => ({
  entry: vi.fn(),
  backups: vi.fn(),
  license: vi.fn(),
}));
vi.mock('../repo-delete-settle.js', () => ({
  isFork: () => false,
  settleConfigEntry: settle.entry,
  settleCloudBackups: settle.backups,
  settleRepoLicense: settle.license,
}));

const bases = vi.hoisted(() => ({ clear: vi.fn() }));
vi.mock('../../services/repo/push-bases.js', () => ({ clearPushBases: bases.clear }));
const temporary = vi.hoisted(() => ({ end: vi.fn() }));
vi.mock('../../services/repo/temporary-forks.js', () => ({ endTemporaryFork: temporary.end }));

const resolve = vi.hoisted(() => ({ ref: vi.fn(), exec: vi.fn() }));
vi.mock('../../utils/repo-target.js', () => ({ resolveRepoRef: resolve.ref }));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: resolve.exec }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    applyDefaults: () => Promise.resolve({ team: 't' }),
    resolveDestructiveTarget: (key: string) =>
      Promise.resolve({ key, config: { repositoryGuid: 'g1' } }),
    getRepository: () => Promise.resolve({ repositoryGuid: 'g1' }),
    getLiveGrand: () => Promise.resolve({ repositoryGuid: 'g1' }),
    listRepositories: () => Promise.resolve([]),
    listArchivedRepositories: () => Promise.resolve([]),
    // No readable config: the gone-machine probe answers undefined and the machine-side path runs.
    getCurrent: () => Promise.resolve(undefined),
  },
}));
vi.mock('../../services/config/network-id-discovery.js', () => ({
  ensureRepositoryNetworkId: vi.fn(),
}));
vi.mock('../../utils/repo-executor.js', () => ({ recordedDatastoreMount: () => undefined }));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn(),
  CMD: { REPO_DELETE: 'repo.delete' },
}));
vi.mock('../../remote/vscode/index.js', () => ({
  generateConnectionName: () => 'c',
  removePersistedKeys: vi.fn(),
  removeSSHConfigEntry: vi.fn(),
}));
const reconcile = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock('../../services/backup/repo-change-hook.js', () => ({
  reconcileBackupSchedules: reconcile.fn,
}));
// The suite can itself run under an agent, and only a person may pass --now.
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: vi.fn(),
    setTimelineRendered: vi.fn(),
  },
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
import { TicketStore } from '../../services/jobs/ticket-store.js';
import { registerRepoCreateDeleteCommands } from '../repo-create-delete.js';

// The delete is one job: the settlement is its success step, so a failed settlement is the step's warning, not a throw.
const warnings: string[] = [];
let ticketDir: string;
function installJob(): void {
  ticketDir = mkdtempSync(join(tmpdir(), 'repo-delete-converge-'));
  const store = new TicketStore('test', ticketDir);
  setCommandJobDeps({
    executor: () => ({ execute: resolve.exec }),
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

const run = async (...args: string[]) => {
  const repo = new Command().exitOverride();
  registerRepoCreateDeleteCommands(repo);
  await repo.parseAsync(['node', 'x', 'delete', ...args]);
};

const calledFunctions = () =>
  resolve.exec.mock.calls.map(([call]) => (call as { functionName: string }).functionName);

const base = { name: 'mautic', repoKey: 'mautic:readcap', machineName: 'hostinger' };

/** A repository of a cluster cannot be deleted by itself. renet refuses it as well; an older one said that all was done. */
describe('repo delete of a Kubernetes repository', () => {
  beforeEach(() => {
    failures.handled.length = 0;
    installJob();
    for (const step of [settle.entry, settle.backups, settle.license, reconcile.fn]) {
      step.mockReset().mockResolvedValue(undefined);
    }
    resolve.exec
      .mockReset()
      .mockResolvedValue({ success: true, stdout: '', stderr: '', exitCode: 0 });
    resolve.ref.mockReset();
  });

  it.each([
    ['as a person', ['-y']],
    ['with its config entry', ['--archive-config', '-y']],
    ['with its backups', ['--purge-backups', '-y']],
    ['as a dry run, which must not promise it', ['--dry-run']],
  ])('is refused %s before anything, and nothing of it is settled', async (_what, flags) => {
    for (const repoKey of ['shop', 'shop:test']) {
      resolve.ref.mockResolvedValue({ ...base, repoKey, kubeCluster: 'c1', datastore: 'tier1' });
      await expect(run(repoKey, ...flags)).rejects.toMatchObject({
        exitCode: 12,
        message: expect.stringMatching(
          new RegExp(`kubeNotSupported.*"repository":"${repoKey}".*"cluster":"c1"`)
        ),
      });
    }
    expect(resolve.exec).not.toHaveBeenCalled();
    for (const step of [settle.entry, settle.backups, settle.license, reconcile.fn]) {
      expect(step).not.toHaveBeenCalled();
    }
  });

  it('settles nothing either when only renet knows that it is one', async () => {
    resolve.ref.mockResolvedValue(base);
    resolve.exec.mockResolvedValue({ success: false, exitCode: 1, error: 'is a Kubernetes one' });
    await run('mautic:readcap', '-y');
    expect(process.exitCode).toBe(1);
    for (const step of [settle.entry, settle.backups, settle.license, reconcile.fn]) {
      expect(step).not.toHaveBeenCalled();
    }
  });
});

describe('repo delete of a fork whose temporary copy is on another machine', () => {
  beforeEach(() => {
    failures.handled.length = 0;
    installJob();
    settle.entry.mockReset().mockResolvedValue(undefined);
    resolve.exec.mockReset().mockResolvedValue({ success: false, exitCode: 1, error: 'later' });
    resolve.ref.mockReset().mockResolvedValue(base);
  });

  it('removes that copy first, and changes nothing when that fails', async () => {
    temporary.end.mockReset().mockRejectedValueOnce(new Error('still there'));
    await expect(run('mautic:readcap', '-y')).rejects.toThrow('still there');
    expect(resolve.exec).not.toHaveBeenCalled();
    expect(settle.entry).not.toHaveBeenCalled();
    await run('mautic:readcap', '-y');
    expect(temporary.end).toHaveBeenLastCalledWith('mautic:readcap', 'g1', undefined);
    expect(temporary.end.mock.invocationCallOrder[1]).toBeLessThan(
      resolve.exec.mock.invocationCallOrder[0]
    );
    process.exitCode = 0;
  });

  it('clears the base copies of its pushes after the disk and before the entry', async () => {
    temporary.end.mockReset();
    bases.clear.mockReset().mockResolvedValue(undefined);
    resolve.ref.mockResolvedValue({ ...base, imageAbsent: true });
    // Nothing lies aside on the machine.
    const stdout = '{"deleted":[],"error":null,"lives":false}';
    resolve.exec.mockResolvedValue({ success: true, exitCode: 0, stdout, stderr: '' });
    await run('mautic:readcap', '-y');
    expect(bases.clear).toHaveBeenCalledExactlyOnceWith({ name: 'mautic:readcap', guid: 'g1' });
    expect(bases.clear.mock.invocationCallOrder[0]).toBeLessThan(
      settle.entry.mock.invocationCallOrder[0]
    );
  });

  it('leaves it alone on a dry run', async () => {
    temporary.end.mockReset();
    await run('mautic:readcap', '--dry-run');
    expect(temporary.end).not.toHaveBeenCalled();
  });
});

describe('repo delete converges after a partial failure', () => {
  beforeEach(() => {
    failures.handled.length = 0;
    warnings.length = 0;
    installJob();
    settle.entry.mockReset().mockResolvedValue(undefined);
    settle.backups.mockReset().mockResolvedValue(undefined);
    settle.license.mockReset().mockResolvedValue(undefined);
    reconcile.fn.mockReset().mockResolvedValue(undefined);
    // Nothing lies aside on this machine, and a delete at once says nothing more than that it is done.
    resolve.exec.mockReset().mockImplementation(({ functionName }: { functionName: string }) =>
      Promise.resolve({
        success: true,
        stdout:
          functionName === 'repository_deleted_list'
            ? '{"deleted":[],"error":null,"lives":false}'
            : '',
        stderr: '',
        exitCode: 0,
      })
    );
    resolve.ref.mockReset().mockResolvedValue(base);
  });

  it('names the retry when the config save fails after the machine delete', async () => {
    settle.entry.mockRejectedValue(
      new RemoteWriteFailedClosedError('rediacc', WK_ACCOUNT_DEFAULT_ORIGIN, new Error('down'))
    );
    await run('mautic:readcap', '--now', '-y');
    expect(calledFunctions()).toEqual(['repository_deleted_list', 'repository_delete']);
    expect(warnings[0]).toContain('commands.repo.delete.configSaveFailed');
    expect(warnings[0]).toContain('rdc repo delete mautic:readcap --now -y');
    // The step failed, so the command does not exit 0.
    expect(process.exitCode).toBe(1);
    // The steps after the config save are deferred to the retry (see handleDeleteSuccess).
    expect(reconcile.fn).not.toHaveBeenCalled();
    expect(settle.backups).not.toHaveBeenCalled();
    expect(settle.license).not.toHaveBeenCalled();
  });

  it('a retry whose image is already gone skips the machine and still settles the config, rc 0', async () => {
    resolve.ref.mockResolvedValue({ ...base, imageAbsent: true });
    await run('mautic:readcap', '-y');
    expect(calledFunctions()).toEqual(['repository_deleted_list']);
    expect(settle.entry).toHaveBeenCalledWith(
      'mautic:readcap',
      'hostinger',
      expect.anything(),
      false
    );
    // The retry runs the steps the failed save skipped.
    expect(reconcile.fn).toHaveBeenCalledWith('hostinger');
    expect(settle.backups).toHaveBeenCalledTimes(1);
    expect(settle.license).toHaveBeenCalledTimes(1);
    expect(failures.handled).toHaveLength(0);
  });

  it('the normal path deletes on the machine, then settles the config', async () => {
    await run('mautic:readcap', '--now', '-y');
    expect(calledFunctions()).toEqual(['repository_deleted_list', 'repository_delete']);
    expect(settle.entry).toHaveBeenCalledTimes(1);
    expect(failures.handled).toHaveLength(0);
  });
});
