/** The families behind a short name come from the config itself: whoever reads it or writes it has said them. */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { configFileStorage } from '../../../adapters/config-file-storage.js';
import type { RepositoryConfig } from '../../../types/index.js';
import { configService } from '../config-resources.js';
import { rememberFamilies, shortName } from '../short-name.js';

const NAME = 'short-name-families';
const repo = (n: number, of?: RepositoryConfig): RepositoryConfig =>
  ({
    repositoryGuid: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
    credential: `credential-${n}`,
    ...(of && { grandGuid: of.repositoryGuid, parentGuid: of.repositoryGuid }),
  }) as RepositoryConfig;

beforeEach(() => {
  vi.stubEnv('REDIACC_CONFIG', NAME);
  configService.resetResourceView();
  configFileStorage.clearCache();
  rememberFamilies(undefined);
  mkdirSync(getConfigDir(), { recursive: true });
  const app = repo(1);
  writeFileSync(
    join(getConfigDir(), `${NAME}.json`),
    JSON.stringify({
      schemaVersion: 3,
      id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5c',
      version: 1,
      encryption: { mode: 'plaintext' },
      resources: {
        machines: { m1: { ip: '192.0.2.1', user: 'root' } },
        repositories: {
          desk: { grand: 'live', tags: { live: app, latest: repo(2, app) } },
          shop: { grand: 'latest', tags: { latest: repo(3) } },
        },
      },
    })
  );
});
afterEach(() => vi.unstubAllEnvs());

it('is known after a read', async () => {
  await configService.listRepositories();
  expect(shortName('desk:latest')).toBe('desk:latest');
  expect(shortName('shop:latest')).toBe('shop');
});

it('is known after a write, before the next read', async () => {
  const state = await configService.getResourceState();
  await state.setRepositories({ ...state.getRepositories(), 'shop:second': repo(4) });
  expect(shortName('shop:latest')).toBe('shop:latest');
});
