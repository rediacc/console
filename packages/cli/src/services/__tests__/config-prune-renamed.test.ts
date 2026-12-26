/** `config prune` over a real config file, for an app that was given another name by hand. */

import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { getConfigDir } from '@rediacc/shared/paths';
import { afterAll, describe, expect, it } from 'vitest';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { applyConfigPrune } from '../config/config-prune.js';
import { configService } from '../config/config-resources.js';

const NAME = 'prune-renamed';
const FILE = join(getConfigDir(), `${NAME}.json`);
const read = () => JSON.parse(readFileSync(FILE, 'utf8')) as RdcConfig;
function write(config: object): void {
  mkdirSync(getConfigDir(), { recursive: true });
  writeFileSync(FILE, JSON.stringify(config));
  configFileStorage.clearCache();
  configService.setRuntimeConfig(NAME);
  configService.resetResourceView();
}
const app = (repositoryGuid: string) => ({
  ...{ grand: 'latest', placement: { machine: 'web' }, tags: { latest: { repositoryGuid } } },
});
const configWith = (resources: object, repos: object) => ({
  ...{ schemaVersion: 3, id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', version: 1 },
  encryption: { mode: 'plaintext' },
  resources: {
    machines: { web: { ip: '192.0.2.1', user: 'root' } },
    repositories: {
      mail: app('22222222-2222-4222-8222-222222222222'),
      store: app('33333333-3333-4333-8333-333333333333'),
    },
    backupStrategies: {
      daily: {
        ...{ schedule: '0 3 * * *', include: ['mail', 'shop'] },
        destinations: [{ kind: 'hosted-service', name: 'd' }],
      },
    },
    ...resources,
  },
  state: { repos },
});
const include = () => read().resources?.backupStrategies?.daily.include;

afterAll(() => {
  rmSync(FILE, { force: true });
  configFileStorage.clearCache();
  configService.setRuntimeConfig(null);
  configService.resetResourceView();
});

describe('config prune, and an app that was renamed by hand', () => {
  it('keeps what can still prove the new name, and follows once it does', async () => {
    write(configWith({}, { shop: { latest: { networkId: 4096 } } }));
    expect((await applyConfigPrune()).keptRefs).toEqual([{ strategy: 'daily', value: 'shop' }]);
    expect(include()).toEqual(['mail', 'shop']);
    // The next start of `store` writes its network id down.
    const later = read();
    later.state = {
      ...later.state,
      repos: { ...later.state?.repos, store: { latest: { networkId: 4096 } } },
    };
    write(later);
    expect((await applyConfigPrune()).followedRefs).toHaveLength(1);
    expect(include()).toEqual(['mail', 'store']);
    expect(Object.keys(read().state?.repos ?? {})).toEqual(['store']);
  });

  it('an app whose archive ends in the same run was deleted all the same', async () => {
    const deletedAt = new Date(Date.now() - 100 * 86_400_000).toISOString();
    const gone = {
      name: 'shop',
      tag: 'latest',
      repositoryGuid: '44444444-4444-4444-8444-444444444444',
      credential: 'held',
      deletedAt,
    };
    const store = app('33333333-3333-4333-8333-333333333333');
    Object.assign(store.tags.latest, { credential: 'held' });
    const repositories = { mail: app('22222222-2222-4222-8222-222222222222'), store };
    write(configWith({ repositories, deletedRepositories: [gone] }, {}));
    const { expiredArchives, keptRefs } = await applyConfigPrune();
    expect([expiredArchives.length, keptRefs]).toEqual([1, []]);
    expect(include()).toEqual(['mail']);
  });
});
