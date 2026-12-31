import { beforeEach, describe, expect, it, vi } from 'vitest';

// The sentences about left backups are checked as a person reads them, the others by their key.
const asks = vi.hoisted(() => ({ agent: false }));
vi.mock('../../utils/agent-guard.js', async (original) => ({
  ...(await original<object>()),
  isAgentEnvironment: () => asks.agent,
}));
vi.mock('../../i18n/index.js', async (original) => {
  const { t } = await original<typeof import('../../i18n/index.js')>();
  return {
    t: (key: string, params?: Record<string, unknown>) => {
      if (key.startsWith('commands.repo.delete.backupsLeft.')) return t(key, params);
      return params ? `${key}:${JSON.stringify(params)}` : key;
    },
  };
});

const repos = vi.hoisted(() => ({
  list: [] as object[],
  names: {},
  config: null as object | null,
}));
const mockRemove = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
const mockArchive = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(repos.config),
    removeRepository: mockRemove,
    archiveRepository: mockArchive,
    listRepositories: () => Promise.resolve(repos.list),
    getRepositoryGuidMap: () => Promise.resolve(repos.names),
  },
}));

const mockFetch = vi.hoisted(() => vi.fn());
// The mark and the purge take the passkey of a person, so one is here; without one: backup-delete-approval.test.ts.
vi.mock('../../utils/person-here.js', async (original) => ({
  ...(await original<object>()),
  personIsHere: () => true,
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: mockFetch }));
const mockTokenState = vi.hoisted(() => ({ kind: 'ready' as 'ready' | 'missing' }));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => mockTokenState,
}));

const infos = vi.hoisted(() => [] as string[]);
const warns = vi.hoisted(() => [] as string[]);
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (m: string) => infos.push(m),
    success: vi.fn(),
    warn: (m: string) => warns.push(m),
    print: vi.fn(),
  },
}));

import { settleCloudBackups, settleConfigEntry } from '../repo-delete-settle.js';

const fork = { repositoryGuid: 'f1', grandGuid: 'g1' };
const grand = { repositoryGuid: 'g1', grandGuid: 'g1' };
const joined = () => infos.join('\n');

describe('repo delete settles the config entry', () => {
  beforeEach(() => {
    infos.length = 0;
    mockRemove.mockClear();
    mockArchive.mockClear();
  });

  it('archives a fork with no other holder, so the tag can be forked again and the GUID stays restorable', async () => {
    await settleConfigEntry('lva:m1', 'vm1', fork, false);
    expect(mockArchive).toHaveBeenCalledWith('lva:m1');
    expect(mockRemove).not.toHaveBeenCalled();
    expect(joined()).toContain('archived');
    expect(joined()).toContain('restoreHint');
    expect(joined()).not.toContain('configRetained');
  });

  it('ignores a push record for the machine just deleted from', async () => {
    await settleConfigEntry('lva:m1', 'vm1', { ...fork, pushState: { vm1: {} } }, false);
    expect(mockArchive).toHaveBeenCalledWith('lva:m1');
  });

  it('retains a fork pushed elsewhere and names the other machines', async () => {
    await settleConfigEntry('lva:m1', 'vm1', { ...fork, pushState: { vm2: {}, vm3: {} } }, false);
    expect(mockRemove).not.toHaveBeenCalled();
    expect(mockArchive).not.toHaveBeenCalled();
    expect(joined()).toContain('configRetainedElsewhere');
    expect(joined()).toContain('vm2, vm3');
    expect(joined()).toContain('rdc repo delete lva:m1@vm2; rdc repo delete lva:m1@vm3');
    // The archive gets no copy off a machine.
    expect(joined()).not.toContain('archiveHint');
  });

  it('leaves the commands that delete the copies to a person', async () => {
    asks.agent = true;
    try {
      await settleConfigEntry('lva:m1', 'vm1', { ...fork, pushState: { vm2: {} } }, false);
    } finally {
      asks.agent = false;
    }
    expect(joined()).toContain('"machines":"vm2"');
    expect(joined()).not.toContain('rdc repo delete');
  });

  it('names no delete under a second name of the same server, and says how the record goes', async () => {
    const server = { ip: '10.0.0.1' };
    const machines = { vm1: server, again: server, vm3: { ...server, port: 2222 } };
    repos.config = { resources: { machines } };
    const pushState = { again: {}, vm3: {} };
    await settleConfigEntry('lva:m1', 'vm1', { ...fork, pushState }, false);
    repos.config = null;
    expect(mockArchive).not.toHaveBeenCalled();
    expect(infos).toHaveLength(2);
    expect(infos[0]).toMatch(
      /configRetainedElsewhereNext:.*"commands":"rdc repo delete lva:m1@vm3"/
    );
    expect(infos[1]).toMatch(
      /configRetainedSecondName:.*"home":"vm1","machine":"again".*rdc repo delete lva:m1@again/
    );
    expect(joined()).not.toMatch(/archiveHint|archive-config|sameCode/);
  });

  it('knows a second address of the same server by the machine code', async () => {
    const machines = Object.fromEntries(
      ['vm1', 'dns', 'vm3', 'new'].map((name) => [name, { ip: `${name}.example.com` }])
    );
    const code = (machineCode: string) => ({ machineCode });
    const state = { machines: { vm1: code('A'), dns: code('A'), vm3: code('B') } };
    repos.config = { resources: { machines }, state };
    const pushState = { dns: {}, vm3: {}, new: {} };
    await settleConfigEntry('lva:m1', 'vm1', { ...fork, pushState }, false);
    repos.config = null;
    expect(infos).toHaveLength(2);
    expect(infos[0]).toMatch(
      /configRetainedElsewhereNext:.*"commands":"rdc repo delete lva:m1@vm3; rdc repo delete lva:m1@new"/
    );
    expect(infos[1]).toMatch(
      /configRetainedSecondName:.*"home":"vm1","machine":"dns".*pushed\.sameCode:{"home":"vm1","machine":"dns"} .*SecondNameNext/
    );
  });

  it('retains a grand repo with the plain retained message', async () => {
    await settleConfigEntry('lva', 'vm1', grand, false);
    expect(mockRemove).not.toHaveBeenCalled();
    expect(joined()).toContain('configRetained:');
    expect(joined()).not.toContain('configRetainedElsewhere');
  });

  it('archives with --archive-config and prints no retained message', async () => {
    for (const cfg of [fork, grand, { ...fork, pushState: { vm2: {} } }]) {
      infos.length = 0;
      await settleConfigEntry('lva:m1', 'vm1', cfg, true);
      expect(mockArchive).toHaveBeenCalledWith('lva:m1');
      expect(joined()).toContain('archived');
      expect(joined()).not.toContain('Retained');
      expect(joined()).not.toContain('configRetained');
      expect(joined()).not.toContain('archiveHint');
    }
    expect(mockRemove).not.toHaveBeenCalled();
  });
});

describe('repo delete settles the cloud backups (F8)', () => {
  beforeEach(() => {
    infos.length = 0;
    warns.length = 0;
    mockFetch.mockReset();
    mockTokenState.kind = 'ready';
  });

  it('a delayed --purge-backups names the cancel by lineage: the repository leaves the config', async () => {
    mockFetch.mockResolvedValue({
      lineageGuid: 'g1',
      done: false,
      delayed: true,
      purgeAfter: '2026-11-19T08:00:00.000Z',
      freedBytes: 0,
      deletedSnapshots: 0,
      deletedChunks: 0,
      deletedBytes: 0,
    });
    await settleCloudBackups('lva', grand, true);
    // THE DEFECT: `rdc backup purge lva --cancel` names a repository this delete removes, so the cancel it prints cannot run.
    expect(warns.join('\n')).toContain('"cancel":"rdc backup purge --lineage g1 --cancel"');
  });

  it('marks the lineage of a grand repo orphaned', async () => {
    mockFetch.mockResolvedValue({ orphanExpiresAt: '2027-01-23T00:00:00.000Z' });
    await settleCloudBackups('lva', grand, false);
    const [url, init] = mockFetch.mock.calls[0] as [string, { method: string }];
    expect(url).toBe('/account/api/v1/backups/lineages/g1/orphan');
    expect(init.method).toBe('POST');
    expect(joined()).toContain('2027-01-23');
  });

  it('--purge-backups deletes the lineage now and says how much was freed', async () => {
    mockFetch.mockResolvedValue({
      done: true,
      deletedSnapshots: 4,
      freedBytes: 2048,
      deletedChunks: 9,
      deletedBytes: 2048,
    });
    await settleCloudBackups('lva', grand, true);
    const [url, init] = mockFetch.mock.calls[0] as [string, { method: string }];
    expect(url).toBe('/account/api/v1/backups/lineages/g1');
    expect(init.method).toBe('DELETE');
    expect(joined()).toContain('"count":4');
  });

  describe('what stays, because others store there', () => {
    const NAMES = { g1: 'lva:latest', f1: 'lva:m1', b1: 'back:latest' };
    const row = (repositoryGuid: string) => ({
      ...{ repositoryGuid, lineageGuid: 'g1', streamId: `s-${repositoryGuid}` },
    });
    const account = (...guids: string[]) =>
      mockFetch.mockImplementation((path: string) => {
        if (path.endsWith('/orphan')) return Promise.resolve({ orphanExpiresAt: '2027-03-25T0' });
        if (path.endsWith('/status')) return Promise.resolve({ streams: guids.map(row) });
        const createdAt = '2026-12-01T00:00:00Z';
        const manifests = guids.map((guid) => ({ streamId: `s-${guid}`, createdAt }));
        return Promise.resolve({ manifests, total: manifests.length });
      });
    const m1 = { repositoryGuid: 'f1', grandGuid: 'g1' };
    const writes = () => mockFetch.mock.calls.filter(([, init]) => init !== undefined);
    beforeEach(() => {
      repos.names = NAMES;
      repos.list = [{ name: 'lva:latest', config: { repositoryGuid: 'g1' } }];
    });

    it('a fork: that they stay and count, the command, and what it takes along', async () => {
      account('g1', 'f1', 'b1');
      await settleCloudBackups('lva:m1', m1, false);
      expect(warns.join()).toMatch(/The 1 cloud backup\(s\) of "lva:m1" stay, and they count/);
      expect(warns.join()).toContain(
        '"rdc backup purge lva". It also deletes the backups of: lva, back'
      );
      expect(writes()).toEqual([]);
    });

    it('a fork whose app is not in the config: the command by the id', async () => {
      repos.list = [];
      account('f1');
      await settleCloudBackups('lva:m1', m1, false);
      expect(warns.join()).toContain('"rdc backup purge --lineage g1"');
    });

    it('a fork without a backup: nothing is said', async () => {
      account('g1');
      await settleCloudBackups('lva:m1', m1, false);
      expect([...infos, ...warns]).toEqual([]);
    });

    it('the app: its own expire, those of the others stay', async () => {
      account('g1', 'f1', 'b1');
      await settleCloudBackups('lva', grand, false);
      expect(joined()).toContain('backupsOrphaned');
      expect(joined()).toContain('"command":"rdc backup purge lva"');
      expect(warns.join()).toMatch(
        /stay, and count .*: lva:m1 \(1\), back \(1\)\. .*: rdc backup purge lva$/
      );
    });

    it('the app whose entry is in the archive already: the command by the id', async () => {
      repos.list = [];
      account('g1');
      await settleCloudBackups('lva', grand, false);
      expect(joined()).toContain('"command":"rdc backup purge --lineage g1"');
    });

    it('the app alone: nothing more is said', async () => {
      account('g1');
      await settleCloudBackups('lva', grand, false);
      expect(warns).toEqual([]);
    });

    it('nobody can tell: that is said, and the delete goes on', async () => {
      mockFetch.mockRejectedValue(new Error('server down'));
      await settleCloudBackups('lva:m1', m1, false);
      expect(warns.join()).toMatch(/could not be read \(server down\).*rdc backup purge lva/);
    });
  });

  it('says nothing and calls nothing when no account token exists', async () => {
    mockTokenState.kind = 'missing';
    await settleCloudBackups('lva', grand, false);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(infos).toEqual([]);
  });

  it('an orphan call that fails is a warning, never a failed delete', async () => {
    mockFetch.mockRejectedValue(new Error('server down'));
    await expect(settleCloudBackups('lva', grand, false)).resolves.toBeUndefined();
  });

  it('a purge that fails is raised, so the operator knows the backups remain', async () => {
    mockFetch.mockRejectedValue(new Error('server down'));
    await expect(settleCloudBackups('lva', grand, true)).rejects.toThrow('server down');
  });
});
