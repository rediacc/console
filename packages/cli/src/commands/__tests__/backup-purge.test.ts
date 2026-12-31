import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockTCalls = vi.hoisted(() => [] as { key: string; params: Record<string, unknown> }[]);
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) => {
    mockTCalls.push({ key, params: params ?? {} });
    return key;
  },
}));

const mockFetch = vi.hoisted(() => vi.fn());
const mockInfo = vi.hoisted(() => vi.fn());
const mockSuccess = vi.hoisted(() => vi.fn());
const mockWarn = vi.hoisted(() => vi.fn());
const mockAskInput = vi.hoisted(() => vi.fn());
const mockResolveRef = vi.hoisted(() => vi.fn());
const mockPolicy = vi.hoisted(() => vi.fn());
const repos = vi.hoisted(() => new Map<string, { repositoryGuid: string; grandGuid?: string }>());
// Every configService call other than the one read is recorded here: the purge must never write the repo record.
const configWrites = vi.hoisted(() => [] as string[]);
const archived = vi.hoisted(() => ({ list: [] as object[] }));

// These verbs read the hosted backup plane, which needs a login (PLAN-free-license R13); a logged-in operator is the case under test.
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    token: { token: 't' },
    serverUrl: 'https://acct.example',
  }),
  getSubscriptionServerUrl: () => 'https://acct.example',
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: mockFetch }));
const output = vi.hoisted(() => ({ format: 'table', print: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: mockInfo,
    success: mockSuccess,
    warn: mockWarn,
    error: vi.fn(),
    print: output.print,
  },
}));
vi.mock('../../services/config/config-resources.js', () => {
  const reads: Record<string, unknown> = {
    // A bare "desk" means the original that its family points at.
    getRepository: async (key: string) => repos.get(key === 'desk' ? 'desk:live' : key),
    getRepositoryGuidMap: async () =>
      Object.fromEntries([...repos].map(([name, r]) => [r.repositoryGuid, name])),
    listRepositories: async () => [...repos].map(([name, config]) => ({ name, config })),
    listArchivedRepositories: async () => archived.list,
  };
  const get = (_target: object, prop: string | symbol) => {
    if (typeof prop !== 'string' || prop === 'then') return undefined;
    if (prop in reads) return reads[prop];
    return (...args: unknown[]) => {
      configWrites.push(`${prop}(${JSON.stringify(args)})`);
    };
  };
  return { configService: new Proxy({}, { get }) };
});
vi.mock('../../utils/errors.js', () => {
  class ValidationError extends Error {}
  return {
    ValidationError,
    getOutputFormat: () => output.format,
    handleError: (error: unknown) => {
      throw error;
    },
  };
});
vi.mock('../../utils/repo-ref-local.js', () => ({ resolveRepoRefLocal: mockResolveRef }));
vi.mock('../../utils/command-policy.js', () => ({
  CMD: { BACKUP_PURGE: 'backup purge' },
  enforceResolvedTarget: mockPolicy,
}));
const mockHere = vi.hoisted(() => vi.fn());
vi.mock('../../utils/person-here.js', () => ({ personIsHere: mockHere }));
vi.mock('../../utils/prompt.js', () => ({ askInput: mockAskInput }));

import { registerBackupPurge } from '../backup-purge.js';

const LINEAGE = 'grand-guid-1';

/** What GET /backups/immutability answers; undefined for a server that does not. */
let windowDays: number | undefined = 7;
const undoOf = () => mockTCalls.filter((c) => c.key.startsWith('commands.backup.purge.undo.'));

/** What GET /backups/status answers: whose stream lies in which lineage. */
let streams: { streamId: string; lineageGuid: string; repositoryGuid: string }[] = [];

function answerStatus(path: string): Promise<unknown> {
  if (path === '/account/api/v1/backups/immutability' && windowDays !== undefined) {
    return Promise.resolve({ immutableDays: windowDays, pendingDays: null, shortenAfter: null });
  }
  return path === '/account/api/v1/backups/status'
    ? Promise.resolve({ streams })
    : Promise.reject(new Error(`unexpected account call ${path}`));
}

/** Answers the account calls the way the server does for a lineage with two snapshots. */
function serveAccount(): void {
  let purged = false;
  mockFetch.mockImplementation((path: string, init?: { method?: string }) => {
    if (init?.method === 'DELETE') {
      purged = true;
      return Promise.resolve({
        lineageGuid: LINEAGE,
        done: true,
        freedBytes: 4096,
        deletedSnapshots: 2,
        deletedChunks: 7,
        deletedBytes: 4096,
      });
    }
    if (path.startsWith('/account/api/v1/backups/manifests')) {
      return Promise.resolve({ manifests: [{ snapshotId: 's1' }, { snapshotId: 's2' }] });
    }
    if (path === '/account/api/v1/backups/usage') {
      return Promise.resolve({
        lineages: purged
          ? []
          : [{ lineageGuid: LINEAGE, storedBytes: 4096, chunkCount: 7, logicalBytes: 0 }],
      });
    }
    return answerStatus(path);
  });
}

/** One DELETE answer: the last round carries the ledger totals, earlier ones a remaining estimate. */
function purgeRound(done: boolean): Record<string, unknown> {
  return {
    lineageGuid: LINEAGE,
    done,
    freedBytes: done ? 4096 : 0,
    deletedSnapshots: done ? 2 : 0,
    deletedChunks: 5,
    deletedBytes: 100,
    remainingChunks: done ? undefined : 10,
  };
}

async function run(args: string[]): Promise<void> {
  const backup = new Command('backup');
  backup.exitOverride();
  registerBackupPurge(backup);
  await backup.parseAsync(['purge', ...args], { from: 'user' });
}

function deleteCalls(): unknown[][] {
  return mockFetch.mock.calls.filter(
    (c) => (c[1] as { method?: string } | undefined)?.method === 'DELETE'
  );
}

describe('backup purge', () => {
  beforeEach(() => {
    streams = [];
    mockHere.mockReset().mockReturnValue(false);
    mockFetch.mockReset();
    mockInfo.mockReset();
    mockSuccess.mockReset();
    mockWarn.mockReset();
    mockAskInput.mockReset();
    mockPolicy.mockReset();
    mockResolveRef.mockReset();
    mockResolveRef.mockImplementation(async (ref: string) => ({ repoKey: ref, name: ref }));
    repos.clear();
    repos.set('shop', { repositoryGuid: LINEAGE });
    repos.set('shop:fork', { repositoryGuid: 'fork-guid', grandGuid: LINEAGE });
    configWrites.length = 0;
    mockTCalls.length = 0;
    serveAccount();
  });

  it('--dry-run reports the lineage, snapshot count and stored bytes, and sends no DELETE', async () => {
    await run(['shop', '--dry-run']);

    expect(deleteCalls()).toHaveLength(0);
    expect(mockAskInput).not.toHaveBeenCalled();
    expect(mockFetch).toHaveBeenCalledWith(
      `/account/api/v1/backups/manifests?lineage=${LINEAGE}&limit=1`
    );
    expect(mockFetch).toHaveBeenCalledWith('/account/api/v1/backups/usage');
    expect(mockInfo).toHaveBeenCalledWith('commands.backup.purge.dryRun');
    expect(configWrites).toEqual([]);
  });

  it('reports the server count of a history longer than one page, not the page length', async () => {
    const served = mockFetch.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
    mockFetch.mockImplementation((path: string, init?: unknown) =>
      path.startsWith('/account/api/v1/backups/manifests')
        ? // The listing is capped at 500 rows a page: total is the lineage's real count.
          Promise.resolve({ manifests: [{ snapshotId: 's1' }], nextBefore: 'x~y', total: 750 })
        : served(path, init)
    );
    await run(['shop', '--dry-run']);

    // THE DEFECT: the page length (1 here, 500 at the cap) printed as the snapshot count.
    const dryRun = mockTCalls.find((c) => c.key === 'commands.backup.purge.dryRun');
    expect(dryRun?.params.count).toBe(750);
  });

  it('-y sends exactly one DELETE, to the resolved lineage, without prompting', async () => {
    await run(['shop', '-y']);

    const deletes = deleteCalls();
    expect(deletes).toHaveLength(1);
    expect(deletes[0][0]).toBe(`/account/api/v1/backups/lineages/${LINEAGE}`);
    expect(mockAskInput).not.toHaveBeenCalled();
    expect(mockPolicy).toHaveBeenCalledWith('backup purge', { ref: 'shop', onAccount: true });
    expect(mockSuccess).toHaveBeenCalledWith('commands.backup.purge.success');
    // The server reports no chunk count, so the usage before and after is printed.
    expect(mockInfo).toHaveBeenCalledWith('commands.backup.purge.usageDelta');
    expect(configWrites).toEqual([]);
  });

  it('loops DELETE until done, printing progress per round, then reads usage once more', async () => {
    const served = mockFetch.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
    let rounds = 0;
    mockFetch.mockImplementation((path: string, init?: { method?: string }) =>
      init?.method === 'DELETE' ? Promise.resolve(purgeRound(++rounds === 3)) : served(path, init)
    );
    await run(['shop', '-y']);

    expect(deleteCalls()).toHaveLength(3);
    const progress = mockInfo.mock.calls.filter((c) => c[0] === 'commands.backup.purge.progress');
    expect(progress).toHaveLength(2);
    expect(mockSuccess).toHaveBeenCalledWith('commands.backup.purge.success');
    expect(mockInfo).toHaveBeenCalledWith('commands.backup.purge.usageDelta');
    // The post-purge usage read happens after the last DELETE.
    const calls = mockFetch.mock.calls.map(
      (c) => (c[1] as { method?: string } | undefined)?.method ?? c[0]
    );
    expect(calls.at(-1)).toBe('/account/api/v1/backups/usage');
    expect(calls.lastIndexOf('DELETE')).toBe(calls.length - 2);
  });

  it('takes freedBytes and deletedSnapshots from the final round, summing chunks and bytes', async () => {
    const rounds = [purgeRound(false), purgeRound(false), purgeRound(true)];
    mockFetch.mockImplementation(() => Promise.resolve(rounds.shift()));
    const { purgeLineageRounds } = await import('../backup-purge.js');
    const total = await purgeLineageRounds('shop', LINEAGE, String);
    expect(total.freedBytes).toBe(4096);
    expect(total.deletedSnapshots).toBe(2);
    expect(total.deletedChunks).toBe(15);
    expect(total.deletedBytes).toBe(300);
  });

  it('treats a response with no done field as the final round (an older server)', async () => {
    mockFetch.mockImplementation(() =>
      Promise.resolve({
        lineageGuid: LINEAGE,
        freedBytes: 7,
        deletedSnapshots: 1,
        deletedChunks: 2,
        deletedBytes: 3,
      })
    );
    const { purgeLineageRounds } = await import('../backup-purge.js');
    const total = await purgeLineageRounds('shop', LINEAGE, String);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(total.freedBytes).toBe(7);
  });

  it('stops with an error when the account never reports done', async () => {
    const served = mockFetch.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
    mockFetch.mockImplementation((path: string, init?: { method?: string }) =>
      init?.method === 'DELETE'
        ? Promise.resolve({
            lineageGuid: LINEAGE,
            done: false,
            freedBytes: 0,
            deletedSnapshots: 0,
            deletedChunks: 1,
            deletedBytes: 1,
          })
        : served(path, init)
    );
    await expect(run(['shop', '-y'])).rejects.toThrow('commands.backup.purge.tooManyRounds');
    expect(deleteCalls()).toHaveLength(200);
    expect(mockSuccess).not.toHaveBeenCalled();
  });

  /** What the account answers (202) to a purge under a delayed-deletion window: nothing deleted, a due time. */
  const delayedAnswer = {
    lineageGuid: LINEAGE,
    done: false,
    delayed: true,
    code: 'BACKUP_DELETION_DELAYED',
    purgeAfter: '2026-11-09T08:00:00.000Z',
    freedBytes: 0,
    deletedSnapshots: 0,
    deletedChunks: 0,
    deletedBytes: 0,
  };

  function serveDelayed(): void {
    const served = mockFetch.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
    mockFetch.mockImplementation((path: string, init?: { method?: string }) =>
      init?.method === 'DELETE' ? Promise.resolve(delayedAnswer) : served(path, init)
    );
  }

  it('window 7: one DELETE answers delayed, and the rounds stop instead of looping to 200', async () => {
    serveDelayed();
    const { purgeLineageRounds } = await import('../backup-purge.js');
    // THE DEFECT: `done` is false on a delayed answer, so a loop that waits for done calls 200 times and throws tooManyRounds.
    const result = await purgeLineageRounds('shop', LINEAGE, String);
    expect(deleteCalls()).toHaveLength(1);
    expect(result.delayed).toBe(true);
    expect(result.purgeAfter).toBe('2026-11-09T08:00:00.000Z');
  });

  it('window 7: the command says the purge is delayed and how to cancel it, never "purged"', async () => {
    serveDelayed();
    await run(['shop', '-y']);

    expect(deleteCalls()).toHaveLength(1);
    expect(mockSuccess).not.toHaveBeenCalled();
    const warned = mockTCalls.find((c) => c.key === 'commands.backup.purge.delayed');
    expect(warned?.params).toMatchObject({
      name: 'shop',
      when: '2026-11-09 08:00',
      cancel: 'rdc backup purge shop --cancel',
    });
    expect(mockTCalls.some((c) => c.key === 'commands.backup.purge.usageDelta')).toBe(false);
  });

  it('window 0: the same call still finishes in rounds and says purged', async () => {
    await run(['shop', '-y']);

    expect(deleteCalls()).toHaveLength(1);
    expect(mockSuccess).toHaveBeenCalledWith('commands.backup.purge.success');
    expect(mockTCalls.some((c) => c.key === 'commands.backup.purge.delayed')).toBe(false);
  });

  it('--cancel posts the cancel route for the lineage and touches nothing else', async () => {
    mockFetch.mockResolvedValue({ lineageGuid: LINEAGE, cancelled: true });
    await run(['shop', '--cancel']);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, { method: string }];
    expect(url).toBe(`/account/api/v1/backups/lineages/${LINEAGE}/purge/cancel`);
    expect(init.method).toBe('POST');
    expect(mockAskInput).not.toHaveBeenCalled();
    expect(mockSuccess).toHaveBeenCalledWith('commands.backup.purge.cancelled');
  });

  it('--cancel says so when no purge was waiting', async () => {
    mockFetch.mockResolvedValue({ lineageGuid: LINEAGE, cancelled: false });
    await run(['shop', '--cancel']);

    expect(mockSuccess).not.toHaveBeenCalled();
    expect(mockInfo).toHaveBeenCalledWith('commands.backup.purge.nothingWaiting');
  });

  it('--cancel refuses to combine with --dry-run, before any call', async () => {
    await expect(run(['shop', '--cancel', '--dry-run'])).rejects.toThrow(
      'commands.backup.purge.cancelExclusive'
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('warns when the usage read after a successful purge fails', async () => {
    let usageReads = 0;
    const served = mockFetch.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
    mockFetch.mockImplementation((path: string, init?: unknown) => {
      if (path === '/account/api/v1/backups/usage' && ++usageReads === 2) {
        return Promise.reject(new Error('usage down'));
      }
      return served(path, init);
    });
    await run(['shop', '-y']);

    expect(deleteCalls()).toHaveLength(1);
    expect(mockSuccess).toHaveBeenCalledWith('commands.backup.purge.success');
    expect(mockWarn).toHaveBeenCalledWith('commands.backup.purge.usageUnavailable');
    expect(mockInfo).not.toHaveBeenCalledWith('commands.backup.purge.usageDelta');
  });

  it('a typed name that does not match cancels and sends nothing destructive', async () => {
    mockAskInput.mockResolvedValue('shopp');
    await run(['shop']);

    expect(mockAskInput).toHaveBeenCalledTimes(1);
    expect(deleteCalls()).toHaveLength(0);
    expect(mockInfo).toHaveBeenCalledWith('status.cancelled');
    expect(configWrites).toEqual([]);
  });

  it('with nothing stored a script reads that nothing was changed', async () => {
    mockFetch.mockImplementation((path: string) => {
      if (path === '/account/api/v1/backups/usage') return Promise.resolve({ lineages: [] });
      if (path.includes('/backups/manifests')) return Promise.resolve({ manifests: [] });
      return answerStatus(path);
    });
    output.print.mockClear();
    output.format = 'json';
    try {
      await run(['shop', '-y']);
    } finally {
      output.format = 'table';
    }
    expect(deleteCalls()).toHaveLength(0);
    expect(output.print.mock.calls).toEqual([
      [expect.objectContaining({ lineageGuid: LINEAGE, snapshots: 0, changed: false }), 'json'],
    ]);
  });

  it('typing the repository name confirms the purge', async () => {
    mockAskInput.mockResolvedValue('shop');
    await run(['shop']);

    expect(deleteCalls()).toHaveLength(1);
  });

  describe('the question says whether it can be taken back', () => {
    beforeEach(() => {
      vi.useFakeTimers({ now: new Date('2026-12-28T09:00:00Z'), toFake: ['Date'] });
      mockAskInput.mockResolvedValue('no');
    });
    afterEach(() => {
      windowDays = 7;
      vi.useRealTimers();
    });

    it('with a delay: until when, and with which command', async () => {
      windowDays = 5;
      await run(['shop']);
      expect(undoOf()).toEqual([
        {
          key: 'commands.backup.purge.undo.until',
          params: { when: '2027-01-02', cancel: 'rdc backup purge shop --cancel' },
        },
      ]);
    });

    it('without a delay: never', async () => {
      windowDays = 0;
      await run(['shop']);
      expect(undoOf().map((c) => c.key)).toEqual(['commands.backup.purge.undo.never']);
    });

    it('nobody can tell: that is said, and the question is asked all the same', async () => {
      windowDays = undefined;
      await run(['shop']);
      expect(undoOf().map((c) => c.key)).toEqual(['commands.backup.purge.undo.unread']);
      expect(mockAskInput).toHaveBeenCalledTimes(1);
      expect(deleteCalls()).toHaveLength(0);
    });
  });

  it('an app that was deleted: the command by its id, once the policy allows a purge', async () => {
    archived.list = [
      { name: 'ghost:latest', repositoryGuid: 'g9' },
      { name: 'ghost:test', repositoryGuid: 'f9', grandGuid: 'g9' },
    ];
    mockResolveRef.mockRejectedValue(new Error('repository "ghost" is not in this config.'));
    try {
      await expect(run(['ghost', '-y'])).rejects.toThrow('commands.backup.purge.deleted');
      expect(mockTCalls.at(-1)?.params).toEqual({
        name: 'ghost',
        command: 'rdc backup purge --lineage g9',
      });
      mockPolicy.mockRejectedValueOnce(new Error('not for an agent'));
      await expect(run(['ghost', '-y'])).rejects.toThrow('not for an agent');
      expect(mockFetch).not.toHaveBeenCalled();
    } finally {
      archived.list = [];
    }
  });

  it('an unknown repo is refused before any account call', async () => {
    await expect(run(['ghost', '-y'])).rejects.toThrow('commands.backup.purge.notFound');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(configWrites).toEqual([]);
  });

  it('a ref the resolver rejects is refused before any account call', async () => {
    mockResolveRef.mockRejectedValue(new Error('repository "ghost" is not in this config.'));
    await expect(run(['ghost', '-y'])).rejects.toThrow('not in this config');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("a fork is refused before any account call: its lineage is the parent's", async () => {
    await expect(run(['shop:fork', '-y'])).rejects.toThrow('commands.backup.purge.forkRefused');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  describe('a family of two originals', () => {
    beforeEach(() => {
      repos.clear();
      repos.set('desk:live', { repositoryGuid: LINEAGE });
      repos.set('desk:latest', { repositoryGuid: 'other-guid-2' });
      mockResolveRef.mockImplementation((ref: string) =>
        Promise.resolve({ repoKey: ref, name: 'desk', tag: ref.split(':')[1] ?? 'live' })
      );
    });

    it.each([
      [['-y'], ''],
      [['--dry-run'], ' --dry-run'],
      [['--cancel'], ' --cancel'],
    ])(
      'the bare name with %s is refused with both, before any account call',
      async (flags, said) => {
        const failure = await run(['desk', ...flags]).catch((error: unknown) => error);

        expect(failure).toMatchObject({
          next: {
            options: [
              { run: `rdc backup purge desk:live${said}` },
              { run: `rdc backup purge desk:latest${said}` },
            ],
          },
        });
        expect(mockFetch).not.toHaveBeenCalled();
        expect(mockAskInput).not.toHaveBeenCalled();
      }
    );

    it('the bare name purges as before while the other one is a fork, whatever else is in the config', async () => {
      repos.set('desk:latest', { repositoryGuid: 'other-guid-2', grandGuid: LINEAGE });
      repos.set('shop:latest', { repositoryGuid: 'shop-guid-3' });
      await run(['desk', '-y']);

      expect(deleteCalls().map(([path]) => path)).toEqual([
        `/account/api/v1/backups/lineages/${LINEAGE}`,
      ]);
    });

    it('an agent that may not purge hears that, and no command', async () => {
      mockPolicy.mockRejectedValue(new Error('refused by the policy'));
      await expect(run(['desk', '-y'])).rejects.toThrow('refused by the policy');
    });

    it.each([
      ['desk:live', LINEAGE],
      ['desk:latest', 'other-guid-2'],
    ])('%s purges its own backups', async (ref, lineage) => {
      await run([ref, '-y']);

      expect(deleteCalls().map(([path]) => path)).toEqual([
        `/account/api/v1/backups/lineages/${lineage}`,
      ]);
    });
  });

  it('the agent policy refusal stops the purge before any account call', async () => {
    mockPolicy.mockRejectedValue(new Error('errors.agent.grandGuard'));
    await expect(run(['shop', '-y'])).rejects.toThrow('errors.agent.grandGuard');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  describe('--lineage, for a lineage whose repository is gone (#1e9cacce)', () => {
    beforeEach(() => {
      // The repository was deleted without --purge-backups: no config entry owns the lineage.
      repos.clear();
    });

    it('-y purges the named lineage without a repo ref and without prompting', async () => {
      await run(['--lineage', LINEAGE, '-y']);

      const deletes = deleteCalls();
      expect(deletes).toHaveLength(1);
      expect(deletes[0][0]).toBe(`/account/api/v1/backups/lineages/${LINEAGE}`);
      expect(mockResolveRef).not.toHaveBeenCalled();
      expect(mockAskInput).not.toHaveBeenCalled();
      expect(mockPolicy).toHaveBeenCalledWith('backup purge', { ref: LINEAGE, onAccount: true });
      expect(mockSuccess).toHaveBeenCalledWith('commands.backup.purge.success');
      expect(configWrites).toEqual([]);
    });

    it('asks for the lineage id, and anything else cancels', async () => {
      mockAskInput.mockResolvedValue('shop');
      await run(['--lineage', LINEAGE]);
      expect(mockTCalls.some((c) => c.key === 'commands.backup.purge.confirmLineage')).toBe(true);
      expect(deleteCalls()).toHaveLength(0);

      mockAskInput.mockResolvedValue(LINEAGE);
      await run(['--lineage', LINEAGE]);
      expect(deleteCalls()).toHaveLength(1);
    });

    it('a lineage a config repository still owns is refused before any account call', async () => {
      repos.set('shop', { repositoryGuid: LINEAGE });
      await expect(run(['--lineage', LINEAGE, '-y'])).rejects.toThrow(
        'commands.backup.purge.lineageOwned'
      );
      expect(mockFetch).not.toHaveBeenCalled();
    });

    describe('its app is gone, and a fork of it is not', () => {
      beforeEach(
        () => void repos.set('shop:fork', { repositoryGuid: 'fork-guid', grandGuid: LINEAGE })
      );

      it('only a person at a terminal, who types the id', async () => {
        for (const args of [['-y'], []]) {
          await expect(run(['--lineage', LINEAGE, ...args])).rejects.toThrow(
            /a person .*types the id/
          );
        }
        expect(mockFetch).not.toHaveBeenCalled();
        mockHere.mockReturnValue(true);
        mockAskInput.mockResolvedValue('shop:fork');
        await run(['--lineage', LINEAGE]);
        expect(deleteCalls()).toHaveLength(0);
        mockAskInput.mockResolvedValue(LINEAGE);
        await run(['--lineage', LINEAGE]);
        expect(deleteCalls()).toHaveLength(1);
        expect(mockWarn).toHaveBeenCalledWith(expect.stringContaining('shop:fork'));
      });

      it('-y does not answer for the person', async () => {
        mockHere.mockReturnValue(true);
        mockAskInput.mockResolvedValue('');
        await run(['--lineage', LINEAGE, '-y']);
        expect(mockAskInput).toHaveBeenCalled();
        expect(deleteCalls()).toHaveLength(0);
      });

      it('--dry-run is for everybody', async () => {
        await run(['--lineage', LINEAGE, '--dry-run']);
        expect(deleteCalls()).toHaveLength(0);
        expect(mockTCalls.some((c) => c.key === 'commands.backup.purge.dryRun')).toBe(true);
      });

      it('by the name of the fork: the way by the lineage is said', async () => {
        await expect(run(['shop:fork'])).rejects.toThrow(`rdc backup purge --lineage ${LINEAGE}`);
        expect(mockFetch).not.toHaveBeenCalled();
      });

      it('with its app in the config the name of the app is said, whichever comes first', async () => {
        repos.set('shop', { repositoryGuid: LINEAGE });
        mockHere.mockReturnValue(true);
        await expect(run(['--lineage', LINEAGE])).rejects.toThrow('lineageOwned');
        const said = mockTCalls.findLast((c) => c.key === 'commands.backup.purge.lineageOwned');
        expect(said?.params.name).toBe('shop');
      });
    });

    it('a delayed purge names the cancel by lineage', async () => {
      const served = mockFetch.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
      mockFetch.mockImplementation((path: string, init?: { method?: string }) =>
        init?.method === 'DELETE'
          ? Promise.resolve({
              lineageGuid: LINEAGE,
              done: false,
              delayed: true,
              purgeAfter: '2026-11-09T08:00:00.000Z',
              freedBytes: 0,
              deletedSnapshots: 0,
              deletedChunks: 0,
              deletedBytes: 0,
            })
          : served(path, init)
      );
      await run(['--lineage', LINEAGE, '-y']);
      const warned = mockTCalls.find((c) => c.key === 'commands.backup.purge.delayed');
      expect(warned?.params.cancel).toBe(`rdc backup purge --lineage ${LINEAGE} --cancel`);
    });

    it('--cancel posts the cancel route for the named lineage', async () => {
      mockFetch.mockResolvedValue({ lineageGuid: LINEAGE, cancelled: true });
      await run(['--lineage', LINEAGE, '--cancel']);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][0]).toBe(
        `/account/api/v1/backups/lineages/${LINEAGE}/purge/cancel`
      );
    });

    it('--cancel runs while a fork of the deleted repository still holds the lineage', async () => {
      repos.set('shop:fork', { repositoryGuid: 'fork-guid', grandGuid: LINEAGE });
      mockFetch.mockResolvedValue({ lineageGuid: LINEAGE, cancelled: true });
      await run(['--lineage', LINEAGE, '--cancel']);
      expect(mockFetch).toHaveBeenCalledTimes(1);
      expect(mockFetch.mock.calls[0][0]).toBe(
        `/account/api/v1/backups/lineages/${LINEAGE}/purge/cancel`
      );
    });

    it('neither a ref nor --lineage, or both, is refused before any account call', async () => {
      await expect(run(['-y'])).rejects.toThrow('commands.backup.purge.targetRequired');
      await expect(run(['shop', '--lineage', LINEAGE, '-y'])).rejects.toThrow(
        'commands.backup.purge.targetRequired'
      );
      expect(mockFetch).not.toHaveBeenCalled();
    });
  });

  it('a lineage with nothing stored sends no DELETE', async () => {
    mockFetch.mockImplementation(async (path: string) =>
      path === '/account/api/v1/backups/usage' ? { lineages: [] } : { manifests: [] }
    );
    await run(['shop', '-y']);

    expect(deleteCalls()).toHaveLength(0);
    expect(mockInfo).toHaveBeenCalledWith('commands.backup.purge.nothingStored');
  });
});

const served = (own: object[], other: object[]) => (path: string) => {
  if (path.startsWith('/account/api/v1/backups/status')) return Promise.resolve({ streams });
  if (path.startsWith('/account/api/v1/backups/usage')) {
    const row = { lineageGuid: LINEAGE, storedBytes: 4096, chunkCount: 7 };
    return Promise.resolve({ lineages: own.length > 0 ? [row] : [] });
  }
  const manifests = path.includes(LINEAGE) ? own : other;
  return Promise.resolve({ manifests, total: manifests.length });
};

describe('a purge that reaches the backups of another app', () => {
  beforeEach(() => {
    mockTCalls.length = 0;
  });

  const EARLY = [
    { snapshotId: 's1', streamId: 'st-app', createdAt: '2026-12-10T03:00:00Z' },
    { snapshotId: 's2', streamId: 'st-app', createdAt: '2026-12-12T03:00:00Z' },
    { snapshotId: 's3', streamId: 'st-own', createdAt: '2026-12-20T03:00:00Z' },
  ];

  it('names the restored app whose first backups lie there, before anything is asked', async () => {
    streams = [
      { streamId: 'st-own', lineageGuid: LINEAGE, repositoryGuid: LINEAGE },
      { streamId: 'st-app', lineageGuid: LINEAGE, repositoryGuid: 'restored-app' },
    ];
    mockFetch.mockImplementation(served(EARLY, []));
    await run(['shop', '--dry-run']);
    const said = mockTCalls.find((c) => c.key === 'commands.backup.purge.alsoOthers');
    expect(said?.params).toMatchObject({
      other: 'restored-app',
      count: 2,
      oldest: '2026-12-10',
      newest: '2026-12-12',
    });
  });

  /** The app was restored from `source-app` and made its first two backups there. */
  const restored = (own: object[], deleted = 2) => {
    streams = [{ streamId: 'st-app', lineageGuid: 'source-app', repositoryGuid: LINEAGE }];
    const reads = served(own, EARLY);
    mockFetch.mockImplementation((path: string, init?: { method?: string }) =>
      init?.method === 'DELETE'
        ? Promise.resolve({
            lineageGuid: LINEAGE,
            done: true,
            freedBytes: 0,
            deletedSnapshots: deleted,
            deletedChunks: 0,
            deletedBytes: 0,
          })
        : reads(path)
    );
  };
  const saidParams = (key: string) =>
    mockTCalls.find((c) => c.key === `commands.backup.purge.${key}`)?.params;

  it('an app that has backups only there is purged, after it was said where they are', async () => {
    restored([]);
    await run(['shop', '-y']);
    expect(saidParams('storedElsewhere')).toMatchObject({ count: 2, source: 'source-app' });
    expect(saidParams('nothingStored')).toBeUndefined();
    expect(deleteCalls()).toHaveLength(1);
    expect(deleteCalls()[0][0]).toContain(`/lineages/${LINEAGE}`);
  });

  it('they count in what the person confirms', async () => {
    restored([{ snapshotId: 'o1', streamId: 'st-own', createdAt: '2026-12-20T03:00:00Z' }], 3);
    mockAskInput.mockResolvedValueOnce('no');
    await run(['shop']);
    expect(saidParams('confirm')).toMatchObject({ count: 3 });
    expect(deleteCalls()).toHaveLength(0);
  });

  it('a dry run names them and deletes nothing', async () => {
    restored([]);
    await run(['shop', '--dry-run']);
    expect(saidParams('storedElsewhere')).toMatchObject({ count: 2 });
    expect(saidParams('dryRun')).toMatchObject({ count: 2 });
    expect(deleteCalls()).toHaveLength(0);
  });
});
