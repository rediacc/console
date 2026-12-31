/** What the storage has for a disk key: only the account server's clear "nothing there" is a no. */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  signedIn: true,
  /** The newest snapshot of each lineage, or what the server answers instead. */
  newest: {} as Record<string, string | Error>,
  streams: [] as object[] | Error,
  asked: [] as string[],
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: object) => (params ? `${key}:${JSON.stringify(params)}` : key),
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({ kind: h.signedIn ? 'ready' : 'missing' }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepositoryGuidMap: () => Promise.resolve({}) },
}));
const refusal = (status: number, message: string) => Object.assign(new Error(message), { status });
const streams = () =>
  h.streams instanceof Error ? Promise.reject(h.streams) : Promise.resolve({ streams: h.streams });
const resolved = (newest: string | Error | undefined) => {
  if (newest instanceof Error) return Promise.reject(newest);
  if (newest !== undefined) return Promise.resolve({ createdAt: newest });
  return Promise.reject(refusal(404, 'No snapshot matches in this lineage'));
};
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: (path: string) => {
    h.asked.push(path);
    const url = new URL(path, 'http://account');
    if (url.pathname.endsWith('/status')) return streams();
    const newest = h.newest[url.searchParams.get('lineage') ?? ''];
    if (url.pathname.endsWith('/snapshots/resolve')) return resolved(newest);
    return Promise.resolve({ manifests: [{ streamId: 's1', createdAt: newest }], total: 1 });
  },
}));

const { NOTHING_THERE, storedBackupsOf } = await import('../repo-archive-backups.js');

/** The words of the 404 that a source of the account server throws behind `from`. */
const wordsAfter = (file: string, from: string) => {
  const place = `../../../../../private/account/src/${file}`;
  const source = readFileSync(new URL(place, import.meta.url), 'utf8');
  const start = source.indexOf(from);
  return start < 0 ? undefined : /AppError\('([^']+)', 404/.exec(source.slice(start))?.[1];
};

const about = (more: object = {}) =>
  storedBackupsOf({ repositoryGuid: 'g-app', name: 'shop', tag: 'latest', ...more } as never);

beforeEach(() => {
  Object.assign(h, { signedIn: true, newest: {}, streams: [], asked: [] });
});

describe('the backups that a disk key opens', () => {
  it('names the day of the newest one, and asks for those that wait for their delete too', async () => {
    h.newest = { 'g-app': '2026-11-30T03:00:00Z' };
    expect(await about()).toEqual({ is: 'stored', newest: '2026-11-30' });
    expect(h.asked[0]).toContain('includeDeleted=1');
    expect(h.asked[0]).toContain('anyStream=1');
  });

  it('looks into the lineage of the app of a fork, and of the source of a restored app', async () => {
    h.newest = { 'g-grand': '2026-11-30T03:00:00Z' };
    expect(await about({ grandGuid: 'g-grand' })).toMatchObject({ is: 'stored' });
    expect(await about({ restored: { from: 'g-grand' } })).toMatchObject({ is: 'stored' });
  });

  it('finds the first backups that lie under another app', async () => {
    h.newest = { 'g-other': '2026-10-01T03:00:00Z' };
    h.streams = [{ streamId: 's1', lineageGuid: 'g-other', repositoryGuid: 'g-app' }];
    expect(await about()).toEqual({ is: 'stored', newest: '2026-10-01' });
  });

  it('is a no only when every question was answered with one', async () => {
    expect(await about()).toEqual({ is: 'none' });
  });

  it('knows the words for an empty lineage from the server, and those for a closed one are others', () => {
    const empty = wordsAfter('services/backup-storage.service.ts', 'async resolveSnapshot(');
    const closed = wordsAfter('routes/backups.ts', 'function requireLineageInScope(');
    expect(empty).toBe(NOTHING_THERE);
    expect(closed).toBeDefined();
    expect(closed).not.toBe(NOTHING_THERE);
  });

  it.each([
    ['a token that may not look there', refusal(404, 'Lineage not found')],
    ['a server that fails', refusal(502, 'bad gateway')],
    ['an answer without a time', ''],
  ])('is not known with %s', async (_what, answer) => {
    h.newest = { 'g-app': answer === '' ? (null as never) : (answer as Error) };
    expect(await about()).toMatchObject({ is: 'unknown' });
  });

  it('is not known without the list of the streams, or without a sign-in', async () => {
    h.streams = new Error('no route');
    expect(await about()).toEqual({ is: 'unknown', reason: 'no route' });
    h.signedIn = false;
    h.asked = [];
    expect(await about()).toMatchObject({ is: 'unknown' });
    expect(h.asked).toEqual([]);
  });
});
