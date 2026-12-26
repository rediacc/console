/**
 * The ways to take backups away besides `backup purge`: an agent is judged as for a purge of the original whose history
 * it is, whatever name was typed, before anything changes on the account server. What only protects is not judged.
 */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  judge: vi.fn(),
  fetch: vi.fn(),
  days: 7,
  freshness: 'fresh',
  agent: true,
}));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../utils/command-policy.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/command-policy.js')>()),
  enforceResolvedTarget: m.judge,
}));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => m.agent,
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: m.fetch }));
vi.mock('../../services/account/license.js', () => ({
  fetchSubscriptionLicenseReportOrThrow: async () => ({
    repoLicenses: { recent: [{ repositoryGuid: ORIGINAL, freshness: m.freshness }] },
  }),
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    token: {},
    serverUrl: 'https://acct.example',
  }),
  getSubscriptionScopeMismatch: () => null,
  getSubscriptionServerUrl: () => 'https://acct.example',
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    print: vi.fn(),
    format: vi.fn(),
  },
}));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../utils/repo-ref-local.js', () => ({
  resolveRepoRefLocal: async (ref: string) => ({ repoKey: ref }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: async (ref: string) =>
      REPOS.find(({ name }) => name === ref || name === `${ref}:latest`)?.config,
    getRepositoryGuidMap: async () =>
      Object.fromEntries(REPOS.map(({ name, config }) => [config.repositoryGuid, name])),
    listRepositories: async () => REPOS,
    getTeam: async () => undefined,
    getCurrent: async () => null,
  },
}));

const ORIGINAL = '11111111-1111-4111-8111-111111111111';
const REPOS = [
  { name: 'shop:latest', config: { repositoryGuid: ORIGINAL } },
  { name: 'shop:copy', config: { repositoryGuid: 'fork-guid', grandGuid: ORIGINAL } },
  // Restored from the app, with its first backup still among those of the app.
  { name: 'back:latest', config: { repositoryGuid: 'back-guid' } },
];
const STREAMS = REPOS.map(({ name, config: { repositoryGuid } }) => ({
  ...{ streamId: `s-${name}`, storeId: 'home', lineageGuid: ORIGINAL, machineId: 'm' },
  ...{ repositoryGuid, newestSnapshotId: `snap-${name}`, newestSnapshotAt: '2026-12-01T00:00:00Z' },
}));
const idOf = (ref: string) => (ref.includes(':') ? `snap-${ref}` : `snap-${ref}:latest`);
/** What the account answers to the question whose snapshot an id is. */
function resolved(url: string): Promise<object> {
  const query = new URL(url, 'https://x').searchParams;
  const row = STREAMS.find(({ newestSnapshotId: id }) => id === query.get('anchorSnapshotId'));
  if (row && query.get('lineage') === row.lineageGuid) {
    return Promise.resolve({
      ...row,
      snapshotId: row.newestSnapshotId,
      createdAt: row.newestSnapshotAt,
    });
  }
  return Promise.reject(Object.assign(new Error('none'), { status: 404 }));
}

const { registerBackupImmutability } = await import('../backup-immutability.js');
const { registerBackupRetention, registerBackupSnapshots } = await import(
  '../backup-retention-commands.js'
);
const { executeSubscriptionRetire } = await import('../subscription-retire.js');
const { assertAgentMayTakeBackups } = await import('../../services/policy/lineage-owner.js');

const run = async (...args: string[]) => {
  const program = new Command().exitOverride();
  const backup = program.command('backup');
  registerBackupImmutability(backup);
  registerBackupRetention(backup);
  registerBackupSnapshots(backup);
  await program.parseAsync(['backup', ...args], { from: 'user' });
};
/** The calls that change something on the account server. */
const writes = () => m.fetch.mock.calls.filter(([, init]) => init?.method !== undefined);
const PURGE = 'backup purge';
const judged = { ref: 'shop:latest', onAccount: true };

beforeEach(() => {
  Object.assign(m, { days: 7, freshness: 'fresh', agent: true });
  m.judge.mockReset().mockRejectedValue(new Error('refused'));
  m.fetch.mockReset().mockImplementation((path: string) => {
    if (path.includes('/snapshots/resolve')) return resolved(path);
    const answer = path.endsWith('/immutability')
      ? { immutableDays: m.days, pendingDays: null, shortenAfter: null }
      : { policies: [], deleted: [], undeleted: true, streams: STREAMS };
    return Promise.resolve(answer);
  });
});

describe('a command that takes backups away', () => {
  const commands: [string, string[]][] = [
    ['backup snapshots delete', ['snapshots', 'delete', '<ref>', '<id>']],
    ['backup retention set', ['retention', 'set', '<ref>', '--keep-last', '1']],
    ['backup retention clear', ['retention', 'clear', '<ref>']],
  ];

  const typed = (args: string[], ref: string) =>
    args.map((a) => ({ '<ref>': ref, '<id>': idOf(ref) })[a] ?? a);

  it.each(commands)(
    '%s is judged by the original, also when a fork is named',
    async (_path, args) => {
      for (const ref of ['shop', 'shop:copy']) {
        await expect(run(...typed(args, ref))).rejects.toThrow('refused');
        expect(m.judge).toHaveBeenLastCalledWith(PURGE, judged);
      }
      expect(writes()).toEqual([]);
    }
  );

  it('an early backup of a restored app, stored with those of its source, is judged by the app', async () => {
    await expect(run('snapshots', 'delete', 'back', idOf('back'))).rejects.toThrow('refused');
    expect(m.judge).toHaveBeenCalledWith(PURGE, { ref: 'back:latest', onAccount: true });
    // One of the source is not the app's to delete, and nobody is asked about it.
    m.judge.mockReset();
    await expect(run('snapshots', 'delete', 'back', idOf('shop'))).rejects.toThrow(
      'is a backup of'
    );
    expect(m.judge).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
    await run('snapshots', 'delete', 'back', idOf('back'));
    expect(writes()).toHaveLength(1);
  });

  it('a shorter wait before a delete is judged, a longer one and an undelete are not', async () => {
    await expect(run('immutability', 'set', '1')).rejects.toThrow('refused');
    expect(m.judge).toHaveBeenCalledWith(PURGE, { onAccount: true });
    expect(writes()).toEqual([]);
    m.judge.mockClear();
    await run('immutability', 'set', '14');
    await run('undelete', 'snap-1');
    expect(m.judge).not.toHaveBeenCalled();
    expect(writes()).toHaveLength(2);
  });

  it('a license in force is judged before it is retired, an expired one is not', async () => {
    await expect(executeSubscriptionRetire(ORIGINAL, { yes: true, force: true })).rejects.toThrow(
      'refused'
    );
    expect(m.judge).toHaveBeenCalledWith(PURGE, judged);
    expect(writes()).toEqual([]);
    m.judge.mockClear();
    m.freshness = 'hard_expired';
    await executeSubscriptionRetire(ORIGINAL, { yes: true });
    expect(m.judge).not.toHaveBeenCalled();
  });

  it('a history that no repository of the config owns counts as an original', async () => {
    await expect(assertAgentMayTakeBackups('gone-guid')).rejects.toThrow('refused');
    expect(m.judge).toHaveBeenCalledWith(PURGE, { ref: 'gone-guid', onAccount: true });
  });

  it('is not asked of a person', async () => {
    m.agent = false;
    for (const [, args] of commands) await run(...typed(args, 'shop'));
    await run('immutability', 'set', '1');
    await executeSubscriptionRetire(ORIGINAL, { yes: true, force: true });
    expect(m.judge).not.toHaveBeenCalled();
    expect(writes()).toHaveLength(5);
  });
});
