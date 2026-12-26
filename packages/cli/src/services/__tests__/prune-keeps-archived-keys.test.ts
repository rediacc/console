/**
 * An archived record holds the disk key of a deleted repository, often the only copy. Neither prune drops such a record,
 * whatever its age: only a purge by a person that names it does. A record whose key is held elsewhere goes after 90 days;
 * 7 days (`pruneGraceDays`) is the grace of the image on a machine only.
 */
import type { ArchivedRepository, RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ disk: undefined as unknown, said: [] as string[] }));
const clone = <T>(v: T): T => structuredClone(v);

vi.mock('../config/synced-write.js', () => ({
  updateSyncedConfig: (_name: string, edit: (c: RdcConfig) => RdcConfig) => {
    h.disk = clone(edit(clone(h.disk) as RdcConfig));
    return Promise.resolve();
  },
}));
vi.mock('../../adapters/config-file-storage.js', () => ({ configFileStorage: {} }));
vi.mock('../core/output.js', () => {
  const say = (line: string) => void h.said.push(line);
  return { outputService: { info: say, warn: say, success: say } };
});
vi.mock('../config/config-base.js', () => ({
  ConfigServiceBase: class {
    requireSelfHosted() {}
    getEffectiveConfigName() {
      return 'cfg';
    }
    getCurrent() {
      return Promise.resolve(clone(h.disk));
    }
    getResourceState() {
      const cfg = h.disk as RdcConfig;
      return Promise.resolve({
        getRepositories: () => flattenRepositories(cfg.resources?.repositories, undefined),
        getDeletedRepositories: () => cfg.resources?.deletedRepositories ?? [],
        setDeletedRepositories: (next: ArchivedRepository[]) => {
          h.disk = { ...cfg, resources: { ...cfg.resources, deletedRepositories: next } };
          return Promise.resolve();
        },
      });
    }
  },
}));

const { flattenRepositories } = await import('../config/flat-repositories.js');
const { applyConfigPrune } = await import('../config/config-prune.js');
const { archiveKeyOf } = await import('../config/config-resources-archive.js');
const { purgeExpiredArchives } = await import('../repo/prune.js');

const DAY = 24 * 60 * 60 * 1000;
const archived = (name: string, daysAgo: number, n: number): ArchivedRepository => ({
  name,
  tag: 'latest',
  repositoryGuid: `00000000-0000-4000-8000-00000000000${n}`,
  credential: `key-${name}`,
  deletedAt: new Date(Date.now() - daysAgo * DAY).toISOString(),
});
const keys = () =>
  ((h.disk as RdcConfig).resources?.deletedRepositories ?? []).map((r) => r.credential);

beforeEach(() => {
  h.said = [];
  h.disk = {
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000000',
    version: 1,
    defaults: { pruneGraceDays: 1 },
    resources: {
      deletedRepositories: [
        archived('week', 8, 1),
        archived('last-day', 89, 2),
        archived('gone', 91, 3),
      ],
    },
  };
});

describe.each([
  ['config prune', () => applyConfigPrune({})],
  ['config prune --archives-only', () => applyConfigPrune({ archivesOnly: true })],
  ['machine prune', () => purgeExpiredArchives()],
])('%s', (_name, prune) => {
  it('keeps every disk key that is held nowhere else, whatever its age', async () => {
    await prune();
    expect(keys()).toEqual(['key-week', 'key-last-day', 'key-gone']);
  });

  it('drops an old record whose key a live repository holds', async () => {
    const cfg = h.disk as RdcConfig;
    h.disk = {
      ...cfg,
      resources: {
        ...cfg.resources,
        repositories: {
          shop: {
            grand: 'latest',
            tags: {
              latest: {
                repositoryGuid: '00000000-0000-4000-8000-000000000009',
                credential: 'key-gone',
              },
            },
          },
        },
      },
    } as RdcConfig;
    await prune();
    expect(keys()).toEqual(['key-week', 'key-last-day']);
  });

  it('drops the old record of a repository that was restored and deleted again, and not the new one', async () => {
    const cfg = h.disk as RdcConfig;
    const again = archived('gone', 2, 3);
    h.disk = {
      ...cfg,
      resources: { deletedRepositories: [archived('gone', 91, 3), again] },
    };
    await prune();
    expect((h.disk as RdcConfig).resources?.deletedRepositories).toEqual([again]);
  });
});

it('a purge of the archive takes the listed records alone, each by its GUID and its time', async () => {
  const cfg = h.disk as RdcConfig;
  const [week, lastDay, gone] = cfg.resources?.deletedRepositories ?? [];
  const mayGo = new Set([week, gone].map(archiveKeyOf));
  // `week` was restored and deleted again since the list was shown.
  const again = { ...week, deletedAt: new Date().toISOString() };
  h.disk = { ...cfg, resources: { deletedRepositories: [week, lastDay, gone, again] } };
  await applyConfigPrune({ purgeArchived: true, mayGo });
  expect((h.disk as RdcConfig).resources?.deletedRepositories).toEqual([lastDay, again]);
});

it('machine prune names what it keeps for its key, with the command of a person', async () => {
  await purgeExpiredArchives();
  const said = h.said.join('\n');
  expect(said).toContain('rdc repo admin archive purge 00000000-0000-4000-8000-000000000003');
  expect(said).not.toContain('000000000001');
});

describe('config prune --orphan-repos', () => {
  const withLive = (placement: object) => {
    const cfg = h.disk as RdcConfig;
    const latest = {
      repositoryGuid: '00000000-0000-4000-8000-000000000009',
      credential: 'key-gone',
    };
    const shop = { grand: 'latest', ...placement, tags: { latest } };
    h.disk = { ...cfg, resources: { ...cfg.resources, repositories: { shop } } } as RdcConfig;
  };

  it('keeps the old record whose key only an entry has that goes in the same run', async () => {
    withLive({});
    await applyConfigPrune({ orphanRepos: true });
    expect((h.disk as RdcConfig).resources?.repositories).toEqual({});
    expect(keys()).toEqual(['key-week', 'key-last-day', 'key-gone']);
  });

  it('control: an entry that stays holds the key, so the old record goes', async () => {
    withLive({ placement: { machine: 'm1' } });
    await applyConfigPrune({ orphanRepos: true });
    expect(keys()).toEqual(['key-week', 'key-last-day']);
  });
});
