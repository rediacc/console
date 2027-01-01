/**
 * An archived record that holds the only copy of a disk key is dropped by no bound: not by its age and not by the count
 * of forks. Only a person's purge that names it ends such a record.
 */
import { describe, expect, it } from 'vitest';
import type { ArchivedRepository } from '../../config-schema/schemas.js';
import {
  ARCHIVE_RETENTION_DAYS,
  ARCHIVED_FORKS_PER_NAME,
  boundArchive,
  liveKeyHolders,
} from '../archive.js';
import { mergeWriteIntents, type WriteIntent } from '../write-intents.js';

const NOW = Date.parse('2026-12-25T00:00:00.000Z');
const DAY = 24 * 60 * 60 * 1000;
const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const record = (n: number, days: number, more: Partial<ArchivedRepository> = {}) => ({
  name: 'shop',
  tag: 'latest',
  repositoryGuid: guid(n),
  deletedAt: new Date(NOW - days * DAY).toISOString(),
  ...more,
});
const forkOf = (parent: number, n: number, days: number, credential?: string) =>
  record(n, days, {
    tag: `f${n}`,
    grandGuid: guid(parent),
    parentGuid: guid(parent),
    credential,
  });
const ids = (records: ArchivedRepository[]) => records.map((r) => r.repositoryGuid);
const OLD = ARCHIVE_RETENTION_DAYS + 1;

describe('the bound of the archive', () => {
  it('keeps an old original with a key of its own', () => {
    const original = record(1, OLD, { credential: 'only' });
    expect(boundArchive([original], [], NOW)).toEqual([original]);
  });

  it('keeps an old record without a key: nothing can be compared', () => {
    const records = [record(1, OLD), record(2, OLD)];
    expect(boundArchive(records, [{}, { credential: '' }], NOW)).toEqual(records);
  });

  it('drops an old record when a live entry or a record that stays holds the same key', () => {
    const old = record(1, OLD, { credential: 'k' });
    const young = record(2, 1, { credential: 'k' });
    expect(boundArchive([old], [{ credential: 'k' }], NOW)).toEqual([]);
    expect(boundArchive([old, young], [], NOW)).toEqual([young]);
    expect(boundArchive([old], [{ credential: 'other' }], NOW)).toEqual([old]);
  });

  it('keeps the newest of old records that share a key', () => {
    const records = [2, 1, 3].map((n) => record(n, OLD + n, { credential: 'k' }));
    expect(ids(boundArchive(records, [], NOW))).toEqual([guid(1)]);
  });

  it('keeps every fork past the count that has a key of its own', () => {
    const forks = Array.from({ length: ARCHIVED_FORKS_PER_NAME + 3 }, (_, i) =>
      forkOf(1, 10 + i, 20 - i, i === 0 ? 'own' : 'parent')
    );
    const out = boundArchive(forks, [], NOW);
    expect(out[0]).toBe(forks[0]);
    expect(out).toEqual([forks[0], ...forks.slice(3)]);
  });

  it('counts no record whose lineage is not known, whatever its key', () => {
    // A fork of a release before 0.6.1 names no parent, and so does an app that was restored under another tag.
    const unknown = { ...forkOf(1, 10, 20, 'parent'), parentGuid: undefined };
    const nothing = record(11, 20, { tag: 'f11', credential: 'parent' });
    const forks = Array.from({ length: ARCHIVED_FORKS_PER_NAME + 1 }, (_, i) =>
      forkOf(1, 20 + i, 10 - i / 2, 'parent')
    );
    expect(boundArchive([unknown, nothing, ...forks], [], NOW)).toEqual([
      unknown,
      nothing,
      ...forks.slice(1),
    ]);
  });

  it('keeps the key of a parent whose record is gone, in its newest forks', () => {
    const forks = Array.from({ length: ARCHIVED_FORKS_PER_NAME + 3 }, (_, i) =>
      forkOf(1, 10 + i, OLD + 20 - i, 'parent')
    );
    expect(ids(boundArchive(forks, [], NOW))).toEqual([forks.at(-1)?.repositoryGuid]);
  });
});

describe('an archive intent', () => {
  const save = (read: Record<string, unknown>, intents: WriteIntent[]) =>
    mergeWriteIntents(read, intents, read).sections;
  const sections = (archived: ArchivedRepository[], credential: string) => ({
    repositories: {
      shop: {
        placement: { machine: 'm1' },
        tags: { latest: { repositoryGuid: guid(5), credential } },
      },
      blog: { tags: { latest: { repositoryGuid: guid(6), credential: 'blog' } } },
    },
    deletedRepositories: archived,
  });
  const run = (archived: ArchivedRepository[], credential = 'shop') =>
    save(sections(archived, credential), [
      {
        op: 'archive',
        pointer: '/repositories/shop',
        tag: 'latest',
        repositoryGuid: guid(5),
        deletedAt: new Date().toISOString(),
      },
    ]).deletedRepositories as ArchivedRepository[];
  const old = (n: number, credential: string) =>
    record(n, 0, { credential, deletedAt: '2020-01-01T00:00:00.000Z' });

  it('drops no old record with a key of its own', () => {
    expect(ids(run([old(1, 'only')]))).toEqual([guid(1), guid(5)]);
  });

  it('drops an old one whose key a live entry or the new record holds', () => {
    expect(ids(run([old(1, 'blog'), old(2, 'shop')]))).toEqual([guid(5)]);
  });

  it('does not count an entry that the same run deletes', () => {
    const intents = [
      { op: 'delete' as const, pointer: '/repositories/blog' },
      {
        op: 'archive' as const,
        pointer: '/repositories/shop',
        tag: 'latest',
        repositoryGuid: guid(5),
        deletedAt: new Date().toISOString(),
      },
    ];
    const out = save(sections([old(1, 'blog')], 'shop'), intents);
    expect(ids(out.deletedRepositories as ArchivedRepository[])).toEqual([guid(1), guid(5)]);
  });

  it('does not count the entry it archives as a live holder', () => {
    // The tag is gone when the archive is bounded, so its key has one holder: the new record.
    const out = save(sections([], 'shop'), [
      {
        op: 'archive',
        pointer: '/repositories/shop',
        tag: 'latest',
        repositoryGuid: guid(5),
        deletedAt: '2020-01-01T00:00:00.000Z',
      },
    ]);
    expect(ids(out.deletedRepositories as ArchivedRepository[])).toEqual([guid(5)]);
  });

  it('reads the keys of every tag', () => {
    expect(liveKeyHolders(sections([], 'shop').repositories).map((h) => h.credential)).toEqual([
      'shop',
      'blog',
    ]);
    expect(liveKeyHolders(undefined)).toEqual([]);
  });
});
