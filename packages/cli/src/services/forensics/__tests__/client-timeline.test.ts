/**
 * The timeline walk (review 271a82e5.1): every page asks for the server's time order and the
 * page size, follows `nextCursor`, and ends on the first page that carries none. The server reads the whole window for each
 * page, so the count of unreadable records and the `truncated` mark on a page are those of the window.
 */
import { describe, expect, it } from 'vitest';
import { ForensicsClient, type ForensicsFetch } from '../client.js';

const WINDOW = { from: '2026-01-01T00:00:00Z', to: '2026-01-02T00:00:00Z' };

describe('ForensicsClient.timeline', () => {
  it('asks for sort=ts:asc and limit=100, follows the cursor and stops on a null one', async () => {
    const paths: string[] = [];
    const pages = [
      { rows: [{ id: 'a' }], nextCursor: 'c 1', unreadable: 1 },
      { rows: [{ id: 'b' }], nextCursor: null, unreadable: 2 },
    ];
    const fetchFn = ((path: string) => {
      paths.push(path);
      return Promise.resolve(pages[paths.length - 1]);
    }) as ForensicsFetch;
    const read = await new ForensicsClient(fetchFn).timeline('inv-1', WINDOW);
    expect(paths).toHaveLength(2);
    for (const path of paths) {
      expect(path).toContain('&sort=ts:asc&limit=100');
    }
    expect(paths[0]).not.toContain('cursor=');
    expect(paths[1]).toContain('&cursor=c%201');
    // Each page counts the window, so the pages are not added up; where they differ, the largest count holds.
    expect(read).toEqual({ rows: [{ id: 'a' }, { id: 'b' }], unreadable: 2, truncated: false });
  });

  it.each([
    ['no page', [undefined, undefined, undefined], false],
    ['the first page', [true, undefined, undefined], true],
    ['every page', [true, true, true], true],
    ['the last page', [undefined, undefined, true], true],
  ])('takes the count of the window once, and its mark from %s', async (_, marks, truncated) => {
    const pages = marks.map((mark, at) => ({
      rows: [{ id: String(at) }],
      nextCursor: at < marks.length - 1 ? `c${at}` : null,
      unreadable: 2,
      ...(mark === undefined ? {} : { truncated: mark }),
    }));
    const fetchFn = (() => Promise.resolve(pages.shift())) as unknown as ForensicsFetch;
    const read = await new ForensicsClient(fetchFn).timeline('inv-1', WINDOW);
    expect(read).toMatchObject({ unreadable: 2, truncated });
    expect(read.rows).toHaveLength(3);
  });

  it('fails when the server never ends the walk (control)', async () => {
    const fetchFn = (() =>
      Promise.resolve({ rows: [], nextCursor: 'more', unreadable: 0 })) as ForensicsFetch;
    await expect(new ForensicsClient(fetchFn).timeline('inv-1', WINDOW)).rejects.toThrow();
  });
});
