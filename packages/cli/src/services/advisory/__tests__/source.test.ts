import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importFeedFile, loadAdvisories, readStore } from '../source.js';
import { NGINX_ADVISORY, OPENSSH_ADVISORY, testSigner } from './fixture.js';

function scratch(): string {
  return mkdtempSync(join(tmpdir(), 'rdc-advisory-'));
}

function writeJson(path: string, value: unknown): string {
  writeFileSync(path, JSON.stringify(value));
  return path;
}

describe('advisory sources', () => {
  it('follows the feed cursor and keeps the highest revision of each id', async () => {
    const signer = await testSigner();
    const pages: Record<string, unknown> = {
      start: { advisories: [await signer.sign(OPENSSH_ADVISORY)], nextCursor: 'c1' },
      c1: {
        advisories: [
          await signer.sign({ ...OPENSSH_ADVISORY, revision: 2 }),
          await signer.sign(NGINX_ADVISORY),
        ],
        nextCursor: null,
      },
    };
    const seen: (string | undefined)[] = [];
    const loaded = await loadAdvisories({
      fetchFeedPage: (since) => {
        seen.push(since);
        return Promise.resolve(pages[since ?? 'start']);
      },
      storePath: () => join(scratch(), 'store.json'),
      keys: signer.keys,
    });
    expect(seen).toEqual([undefined, 'c1']);
    expect(loaded.advisories.map((a) => [a.id, a.revision])).toEqual([
      ['RDC-2026-0001', 1],
      ['RDC-2026-0002', 2],
    ]);
    expect(loaded.feedError).toBeUndefined();
  });

  it('reports a feed it cannot read and still answers from the imported store', async () => {
    const signer = await testSigner();
    const dir = scratch();
    const store = join(dir, 'store.json');
    const file = writeJson(join(dir, 'feed.json'), {
      advisories: [await signer.sign(OPENSSH_ADVISORY)],
      nextCursor: null,
    });
    expect(
      (await importFeedFile(file, { storePath: () => store, keys: signer.keys })).imported
    ).toEqual([{ id: OPENSSH_ADVISORY.id, revision: 1 }]);
    const loaded = await loadAdvisories({
      fetchFeedPage: () => Promise.reject(new Error('fetch failed')),
      storePath: () => store,
      keys: signer.keys,
    });
    expect(loaded.feedError).toBe('fetch failed');
    expect(loaded.advisories.map((a) => a.id)).toEqual([OPENSSH_ADVISORY.id]);
  });

  it('refuses a whole import file when one entry does not verify, and stores nothing', async () => {
    const signer = await testSigner();
    const dir = scratch();
    const store = join(dir, 'store.json');
    const good = await signer.sign(OPENSSH_ADVISORY);
    const bad = { ...(await signer.sign(NGINX_ADVISORY)), keyId: 'unknown' };
    const result = await importFeedFile(writeJson(join(dir, 'feed.json'), [good, bad]), {
      storePath: () => store,
      keys: signer.keys,
    });
    expect(result.imported).toEqual([]);
    expect(result.refused).toEqual([
      { id: NGINX_ADVISORY.id, origin: 'file', reason: 'unknown-key' },
    ]);
    expect(readStore(store)).toEqual([]);
  });

  it('names an unreadable feed file as a validation error', async () => {
    const dir = scratch();
    const file = join(dir, 'empty.json');
    writeFileSync(file, '');
    await expect(
      importFeedFile(file, { storePath: () => join(dir, 'store.json') })
    ).rejects.toMatchObject({
      code: 'VALIDATION_ERROR',
      message: expect.stringContaining('is not a readable advisory feed file'),
    });
  });

  it('replaces a stored advisory only with a higher revision', async () => {
    const signer = await testSigner();
    const dir = scratch();
    const store = join(dir, 'store.json');
    const deps = { storePath: () => store, keys: signer.keys };
    const r2 = writeJson(
      join(dir, 'r2.json'),
      await signer.sign({ ...OPENSSH_ADVISORY, revision: 2 })
    );
    const r1 = writeJson(join(dir, 'r1.json'), await signer.sign(OPENSSH_ADVISORY));
    expect((await importFeedFile(r2, deps)).imported).toHaveLength(1);
    expect(await importFeedFile(r1, deps)).toEqual({
      imported: [],
      refused: [],
      unchanged: [OPENSSH_ADVISORY.id],
    });
    const stored = readStore(store) as { advisory: { revision: number } }[];
    expect(stored.map((e) => e.advisory.revision)).toEqual([2]);
  });

  it('re-verifies stored entries on every read, so an edited store is refused', async () => {
    const signer = await testSigner();
    const dir = scratch();
    const store = join(dir, 'store.json');
    await importFeedFile(writeJson(join(dir, 'feed.json'), await signer.sign(OPENSSH_ADVISORY)), {
      storePath: () => store,
      keys: signer.keys,
    });
    const edited = readFileSync(store, 'utf8').replace('"critical"', '"low"');
    writeFileSync(store, edited);
    const loaded = await loadAdvisories({
      fetchFeedPage: () => Promise.resolve({ advisories: [], nextCursor: null }),
      storePath: () => store,
      keys: signer.keys,
    });
    expect(loaded.advisories).toEqual([]);
    expect(loaded.refused).toEqual([
      { id: OPENSSH_ADVISORY.id, origin: 'store', reason: 'signature' },
    ]);
  });

  it('answers from the feed when the store file is corrupt, and names the corrupt store (review b2803e51.1)', async () => {
    const signer = await testSigner();
    const store = join(scratch(), 'store.json');
    writeFileSync(store, '{"version":1,"entries":[');
    expect(readStore(store)).toEqual([null]);
    const loaded = await loadAdvisories({
      fetchFeedPage: async () => ({
        advisories: [await signer.sign(OPENSSH_ADVISORY)],
        nextCursor: null,
      }),
      storePath: () => store,
      keys: signer.keys,
    });
    expect(loaded.advisories.map((a) => a.id)).toEqual([OPENSSH_ADVISORY.id]);
    expect(loaded.refused).toEqual([{ origin: 'store', reason: 'malformed' }]);
  });

  it('rewrites a corrupt store on import instead of failing', async () => {
    const signer = await testSigner();
    const dir = scratch();
    const store = join(dir, 'store.json');
    writeFileSync(store, 'not json');
    const file = writeJson(join(dir, 'feed.json'), {
      advisories: [await signer.sign(OPENSSH_ADVISORY)],
    });
    const result = await importFeedFile(file, { storePath: () => store, keys: signer.keys });
    expect(result.imported.map((i) => i.id)).toEqual([OPENSSH_ADVISORY.id]);
    expect(readStore(store)).toHaveLength(1);
  });
});
