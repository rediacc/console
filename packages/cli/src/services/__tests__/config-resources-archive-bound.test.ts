import { beforeEach, describe, expect, it, vi } from 'vitest';

// vm:check teardown 2026-11-11: a config held 663 archived records named `vmcheck-base` and no live one. These pin that an archived record never makes a name taken for `repo create` (whose duplicate check is getLiveGrand), and that archive writes keep the archive bounded.

vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: { update: vi.fn(), read: vi.fn(() => ({})) },
}));

const noted = vi.hoisted(() => [] as unknown[]);
const notes = vi.hoisted(() => ({ fail: false }));
vi.mock('../config/left-push-bases.js', async (original) => ({
  ...(await original<object>()),
  noteBasesOf: (_config: string, entries: [string, { pushState?: object }][]) => {
    if (notes.fail) return Promise.reject(new Error('read only'));
    for (const [name, { pushState }] of entries) if (pushState) noted.push([name, pushState]);
    return Promise.resolve();
  },
}));

let mockRepos: Record<string, Record<string, unknown>> = {};
let mockDeleted: Record<string, unknown>[] = [];

vi.mock('../config/config-base.js', () => ({
  ConfigServiceBase: class {
    getEffectiveConfigName() {
      return 'test';
    }
    requireSelfHosted() {}
    getCurrent() {
      return Promise.resolve({ version: 1 });
    }
    getResourceState() {
      return Promise.resolve({
        getRepositories: () => mockRepos,
        getDeletedRepositories: () => mockDeleted,
        setRepositories: (next: typeof mockRepos) => {
          mockRepos = next;
          return Promise.resolve();
        },
        setDeletedRepositories: (next: typeof mockDeleted) => {
          mockDeleted = next;
          return Promise.resolve();
        },
        setRepositoriesAndArchive: (repos: typeof mockRepos, archive: typeof mockDeleted) => {
          mockRepos = repos;
          mockDeleted = archive;
          return Promise.resolve();
        },
      });
    }
  },
}));

const { configService } = await import('../config/config-resources.js');
const { ARCHIVE_RETENTION_DAYS, boundArchive, ARCHIVED_FORKS_PER_NAME } = await import(
  '../config/config-resources-archive.js'
);

const DAY = 24 * 60 * 60 * 1000;
let seq = 0;
const guid = () => `00000000-0000-0000-0000-${String(++seq).padStart(12, '0')}`;

function grand(): Record<string, unknown> {
  const id = guid();
  return { repositoryGuid: id, credential: `luks-${id}` };
}

function fork(grandGuid: string, tag: string): Record<string, unknown> {
  return { repositoryGuid: guid(), grandGuid, parentGuid: grandGuid, tag, credential: 'parent' };
}

describe('repo create after repo delete --archive-config of the same name', () => {
  beforeEach(() => {
    mockRepos = {};
    mockDeleted = [];
  });

  it('an archived record does not make the name taken; a live one does', async () => {
    mockRepos = { 'vmcheck-base:latest': grand() };
    expect(await configService.getLiveGrand('vmcheck-base')).toBeDefined();

    await configService.archiveRepository('vmcheck-base:latest');
    expect(mockDeleted).toHaveLength(1);
    expect(await configService.getLiveGrand('vmcheck-base')).toBeUndefined();

    // Recreated under a new GUID beside the archived one: the live record is the only one the check sees.
    mockRepos['vmcheck-base:latest'] = grand();
    expect(await configService.getLiveGrand('vmcheck-base')).toBeDefined();

    // A second archive of the same name keeps both records: they are keyed by GUID, not name.
    await configService.archiveRepository('vmcheck-base:latest');
    expect(mockDeleted.map((d) => d.name)).toEqual(['vmcheck-base', 'vmcheck-base']);
    expect(new Set(mockDeleted.map((d) => d.repositoryGuid)).size).toBe(2);
    expect(await configService.getLiveGrand('vmcheck-base')).toBeUndefined();
  });
});

describe('archive writes keep the archive bounded', () => {
  beforeEach(() => {
    mockRepos = {};
    mockDeleted = [];
  });

  it('repeated fork/delete cycles keep only the newest forks per name, every grand stays', async () => {
    const grands: string[] = [];
    for (let cycle = 0; cycle < 30; cycle++) {
      const g = grand();
      grands.push(g.repositoryGuid as string);
      mockRepos['vmcheck-base:latest'] = g;
      for (const t of ['a', 'b', 'c']) {
        mockRepos[`vmcheck-base:vmc-${cycle}-${t}`] = fork(g.repositoryGuid as string, t);
      }
      await configService.archiveRepositories(
        Object.keys(mockRepos).filter((k) => k.includes(':vmc-'))
      );
      await configService.archiveRepository('vmcheck-base:latest');
    }
    const forks = mockDeleted.filter((d) => d.grandGuid);
    const kept = mockDeleted.filter((d) => !d.grandGuid);
    expect(forks).toHaveLength(ARCHIVED_FORKS_PER_NAME);
    // The forks kept are the newest: the last cycle's three are among them.
    expect(forks.slice(-3).map((d) => d.tag)).toEqual(['a', 'b', 'c']);
    expect(kept.map((d) => d.repositoryGuid)).toEqual(grands);
    expect(kept.every((d) => typeof d.credential === 'string')).toBe(true);
  });

  it('an archive write keeps an old original with a key of its own, and drops one whose key is live', async () => {
    const old = (n: string, credential: string) => ({
      name: n,
      tag: 'latest',
      repositoryGuid: guid(),
      credential,
      deletedAt: '2020-01-01T00:00:00.000Z',
    });
    for (const write of [
      () => configService.archiveRepository('b:latest'),
      () => configService.archiveRepositories(['b:latest']),
    ]) {
      mockRepos = { 'a:latest': grand(), 'b:latest': grand() };
      mockDeleted = [
        old('only', 'key-only'),
        old('held', mockRepos['a:latest'].credential as string),
      ];
      await write();
      expect(mockDeleted.map((d) => d.name)).toEqual(['only', 'b']);
    }
  });

  it('an archive write first notes the base copies that the push records name', async () => {
    const pushState = { m2: { verifiedBase: 'b1', lastPushAt: 'then', method: 'delta' as const } };
    mockRepos = { 'a:latest': { ...grand(), pushState }, 'b:latest': grand() };
    await configService.archiveRepositories(['a:latest']);
    expect(noted).toEqual([['a:latest', pushState]]);
    noted.length = 0;
    mockRepos = { 'a:latest': { ...grand(), pushState } };
    await configService.removeRepository('a:latest');
    expect(noted).toEqual([['a:latest', pushState]]);
  });

  it('an entry stays when the names of its base copies cannot be written down', async () => {
    mockRepos = { 'a:latest': grand() };
    notes.fail = true;
    await expect(configService.archiveRepository('a:latest')).rejects.toThrow('read only');
    await expect(configService.removeRepository('a:latest')).rejects.toThrow('read only');
    notes.fail = false;
    expect(Object.keys(mockRepos)).toEqual(['a:latest']);
    expect(mockDeleted).toEqual([]);
  });

  it('caps forks per name independently and preserves order', () => {
    const now = Date.parse('2026-11-11T00:00:00.000Z');
    const g = guid();
    // Name `a` is two over the cap and `b` well under it, interleaved so order is observable.
    const names = [...Array(ARCHIVED_FORKS_PER_NAME + 2).fill('a'), 'b', 'b', 'b'];
    const records = names.map((name, i) => ({
      name,
      repositoryGuid: guid(),
      grandGuid: g,
      parentGuid: g,
      tag: `f${i}`,
      credential: 'parent',
      deletedAt: new Date(now - (100 - i) * 60_000).toISOString(),
    }));
    records.sort((x, y) => (x.repositoryGuid < y.repositoryGuid ? -1 : 1));
    const out = boundArchive(records, [], now);
    const aNewest = records
      .filter((r) => r.name === 'a')
      .sort((x, y) => Date.parse(y.deletedAt) - Date.parse(x.deletedAt))
      .slice(0, ARCHIVED_FORKS_PER_NAME);
    expect(out).toEqual(records.filter((r) => r.name === 'b' || aNewest.includes(r)));
    expect(out.filter((r) => r.name === 'a')).toHaveLength(ARCHIVED_FORKS_PER_NAME);
    expect(out.filter((r) => r.name === 'b')).toHaveLength(3);
  });

  it('keeps a fork record with an unparseable deletedAt even past the cap', () => {
    const now = Date.parse('2026-11-11T00:00:00.000Z');
    const g = guid();
    const dated = Array.from({ length: ARCHIVED_FORKS_PER_NAME + 1 }, (_, i) => ({
      name: 'a',
      repositoryGuid: guid(),
      grandGuid: g,
      parentGuid: g,
      tag: `f${i}`,
      credential: 'parent',
      deletedAt: new Date(now - (100 - i) * 60_000).toISOString(),
    }));
    const odd = {
      name: 'a',
      tag: 'odd',
      repositoryGuid: guid(),
      grandGuid: g,
      parentGuid: g,
      deletedAt: 'not-a-date',
    };
    const out = boundArchive([odd, ...dated], [], now);
    expect(out).toContain(odd);
    expect(out).toHaveLength(ARCHIVED_FORKS_PER_NAME + 1);
    expect(out).not.toContain(dated[0]);
  });
});

describe('the record of a disk that a machine still keeps', () => {
  it('is dropped by no bound, neither by its age nor by the number of forks', () => {
    const aside = { asideUntil: '2027-01-01T20:15:00Z', asideOn: 'm1' };
    const at = (days: number) => new Date(Date.now() - days * DAY).toISOString();
    const record = (tag: string, days: number, more: object = {}) =>
      ({ ...fork('g', tag), name: 'shop', deletedAt: at(days), ...more }) as never;
    const old = record('old', ARCHIVE_RETENTION_DAYS + 5, aside);
    const many = Array.from({ length: ARCHIVED_FORKS_PER_NAME }, (_, i) => record(`t${i}`, 1));
    const kept = record('kept', 2, aside);
    expect(boundArchive([old, kept, ...many], [])).toEqual([old, kept, ...many]);
    // Control: the same two without the fields go.
    const plain = [record('old', ARCHIVE_RETENTION_DAYS + 5), record('kept', 2)];
    expect(boundArchive([...plain, ...many], [])).toEqual(many);
  });
});
