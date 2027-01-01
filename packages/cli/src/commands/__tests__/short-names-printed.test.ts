/**
 * The commands that rdc prints for a family whose original is `live`, with a fork under `latest`. Each one is read as if it had been
 * typed, and has to mean the repository that it was printed for.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const APP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COPY = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const m = vi.hoisted(() => ({ repos: vi.fn(), said: [] as string[], guests: vi.fn() }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: m.repos,
    getRepositoryGuidMap: async () =>
      Object.fromEntries(
        ((await m.repos()) as typeof REPOS).map(({ name, config }) => [config.repositoryGuid, name])
      ),
  },
}));
vi.mock('../../services/account/subscription-auth.js', async (original) => ({
  ...(await original<object>()),
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));
vi.mock('../backup-purge-others.js', () => ({ listGuests: m.guests }));
vi.mock('../../services/core/output.js', () => {
  const say = (text: string) => void m.said.push(text);
  return { outputService: { info: say, success: say, warn: say, print: vi.fn() } };
});

import { runByThePerson, waysToEarlier } from '../../services/backup/backup-line-list.js';
import { grandTagsOf, resolveRepoKey } from '../../services/config/config-resources-resolve.js';
import { rememberFamilies } from '../../services/config/short-name.js';
import { busyMessage } from '../../services/executor/busy.js';
import { deleteCommand, keyRef } from '../../services/repo/exact-ref.js';
import { notRunningYet, startWayOf } from '../../services/repo/never-started.js';
import {
  createGuidResolver,
  createRepoNameResolver,
  loadGuidMap,
} from '../../utils/guid-resolver.js';
import { repoNamerOf } from '../machine/health-folds.js';
import { sayWhatStays, sayWhoStays } from '../repo-delete-backups-left.js';
import { severalDeleted } from '../repo-deleted-ambiguous.js';

const app = { repositoryGuid: APP };
const copy = { repositoryGuid: COPY, grandGuid: APP, parentGuid: APP };
const REPOS = [
  { name: 'desk:latest', config: copy as { repositoryGuid: string; grandGuid?: string } },
  { name: 'desk:live', config: app },
];
const FAMILIES = { desk: { grand: 'live', tags: { live: app, latest: copy } } };

/** The id of the repository that a printed command means. */
function meantBy(text: string): string | undefined {
  const ref = /rdc (?:repo|backup) \S+ ([\w:-]+)/.exec(text)?.[1] ?? '';
  const repos = Object.fromEntries(REPOS.map(({ name, config }) => [name, config]));
  const key = resolveRepoKey(repos, ref, grandTagsOf(FAMILIES));
  return key === undefined ? undefined : repos[key].repositoryGuid;
}

beforeEach(() => {
  m.said.length = 0;
  m.repos.mockReset().mockResolvedValue(REPOS);
  m.guests.mockReset().mockResolvedValue([]);
  rememberFamilies(FAMILIES);
});

const named = (
  key: string,
  guid: string,
  command: 'restore' | 'browse' | 'download' = 'restore'
) => ({
  ...{ key, guid, lineage: APP, machine: 'm1', command },
});

describe.each([
  ['desk:latest', COPY],
  ['desk:live', APP],
])('%s', (key, guid) => {
  it.each<[string, () => string | Promise<string>]>([
    ['the start of what a push has brought', () => startWayOf(guid, 'm1')],
    ['the start of what a pull has brought', () => notRunningYet(key)],
    ['a restore of its earlier backups', () => waysToEarlier(named(key, guid), 'ID')],
    ['a restore for the person', () => runByThePerson(named(key, guid), undefined, 'ID')],
    [
      'a browse for the person',
      () =>
        runByThePerson(named(key, guid, 'browse'), { repositoryGuid: guid, key } as never, 'ID'),
    ],
    ['a delete', () => deleteCommand(keyRef(key))],
  ])('%s means it when it is typed', async (_what, print) => {
    const text = await print();
    expect(meantBy(text), text).toBe(guid);
  });

  it('has the same name in every list', async () => {
    const map = await loadGuidMap();
    expect(createGuidResolver(map)(guid)).toBe(key);
    expect(createRepoNameResolver(map)(guid).name).toBe(key);
    expect(createRepoNameResolver({})(guid, key).name).toBe(key);
    expect(repoNamerOf(map, [])(guid)).toBe(key);
    expect(repoNamerOf({}, [{ name: guid, repo_name: key }])(guid)).toBe(key);
    expect(busyMessage({ work: 'backup', app: key, machine: 'm1' } as never)).toContain(`${key} `);
  });
});

it('says a deleted fork by its tag, and the original by its own', () => {
  const kept = (record: object) => ({
    machine: 'm1',
    record: { ...record, name: 'desk', deletedAt: 'T' },
  });
  const error = severalDeleted('desk', 'delete', [
    kept({ ...app, tag: 'live' }),
    kept({ ...copy, tag: 'latest' }),
  ] as never);
  expect(error.message).toContain('  desk:live  ');
  expect(error.message).toContain('  desk:latest  ');
});

describe('the purge that a delete names for the backups that stay', () => {
  const purge = () =>
    meantBy(m.said.join('\n').slice(m.said.join('\n').indexOf('rdc backup purge')));

  it('is the one of the app they are stored with, not of the fork', async () => {
    m.guests.mockResolvedValue([{ name: 'desk:latest', repositoryGuid: COPY, count: 3 }]);
    await sayWhatStays('desk:latest', copy);
    expect(m.said[0]).toContain('rdc backup purge desk:live');
    expect(purge()).toBe(APP);
    m.said.length = 0;
    await sayWhoStays('desk:live', APP);
    expect(m.said[0]).toContain('desk:latest (3)');
    expect(purge()).toBe(APP);
  });

  it('has the id beside it when the family has two originals', async () => {
    const two = { desk: { grand: 'live', tags: { live: app, latest: { repositoryGuid: COPY } } } };
    rememberFamilies(two);
    m.repos.mockResolvedValue([
      { name: 'desk:latest', config: { repositoryGuid: COPY } },
      REPOS[1],
    ]);
    m.guests.mockResolvedValue([{ name: 'desk:qa', repositoryGuid: 'q', count: 3 }]);
    await sayWhatStays('desk:qa', { repositoryGuid: 'q', grandGuid: APP });
    expect(m.said[0]).toContain(`desk:live (${APP})`);
    expect(m.said[0]).toContain('rdc backup purge desk:live');
  });

  it('is what it was for a family whose original is `latest`', async () => {
    rememberFamilies({ shop: { grand: 'latest', tags: { latest: app, qa: copy } } });
    m.repos.mockResolvedValue([{ name: 'shop:latest', config: app }]);
    m.guests.mockResolvedValue([{ name: 'shop:qa', repositoryGuid: COPY, count: 3 }]);
    await sayWhatStays('shop:qa', copy);
    expect(m.said[0]).toContain('rdc backup purge shop');
    expect(m.said[0]).not.toMatch(/shop:latest|shop:live|aaaaaaaa/);
  });
});
