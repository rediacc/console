/**
 * An archived record holds the disk key that opens the backups of a deleted repository, and the account server keeps
 * those backups 90 days. Both prunes used to drop the record after `pruneGraceDays` (7), so a restore a week after an
 * accidental delete had a backup and no key. The records now stay as long as the backups; 7 days is the grace of the
 * image on a machine only.
 */
import type { ArchivedRepository, RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ disk: undefined as unknown }));
const clone = <T>(v: T): T => structuredClone(v);

vi.mock('../config/synced-write.js', () => ({
  updateSyncedConfig: (_name: string, edit: (c: RdcConfig) => RdcConfig) => {
    h.disk = clone(edit(clone(h.disk) as RdcConfig));
    return Promise.resolve();
  },
}));
vi.mock('../../adapters/config-file-storage.js', () => ({ configFileStorage: {} }));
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
        getDeletedRepositories: () => cfg.resources?.deletedRepositories ?? [],
        setDeletedRepositories: (next: ArchivedRepository[]) => {
          h.disk = { ...cfg, resources: { ...cfg.resources, deletedRepositories: next } };
          return Promise.resolve();
        },
      });
    }
  },
}));

const { applyConfigPrune } = await import('../config/config-prune.js');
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
  it('keeps the disk key for 90 days, whatever pruneGraceDays says, and drops it after', async () => {
    await prune();
    expect(keys()).toEqual(['key-week', 'key-last-day']);
  });
});
