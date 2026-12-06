/** `registerNewRepo` refuses a new grand whose slug equals an existing repo's, before any write (review c0c5bfbf.1). */

import type { RepositoryConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const addRepository = vi.fn((_name: string, _config: RepositoryConfig) => Promise.resolve());
const existing = vi.hoisted(() => ({ names: [] as string[] }));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: vi.fn(() => Promise.resolve(existing.names.map((name) => ({ name })))),
    getRepository: vi.fn(() => Promise.resolve(undefined)),
    getLiveGrand: vi.fn(() => Promise.resolve(undefined)),
    addRepository: (name: string, config: RepositoryConfig) => addRepository(name, config),
  },
}));
vi.mock('../../services/config/network-id-discovery.js', () => ({
  targetFloor: vi.fn(() => Promise.resolve(0)),
  allocateNetworkIdWithFloor: vi.fn(() => Promise.resolve(2816)),
}));

import { registerNewRepo } from '../repo-create-delete.js';

describe('registerNewRepo slug collision', () => {
  beforeEach(() => {
    addRepository.mockClear();
    existing.names = [];
  });

  it('refuses shop-test beside the fork shop:test and writes nothing', async () => {
    existing.names = ['shop:test'];
    await expect(
      registerNewRepo('shop-test', { machine: 'm1' }, {}, { machine: 'm1' })
    ).rejects.toThrow(/shop:test/);
    expect(addRepository).not.toHaveBeenCalled();
  });

  it('control: an unrelated name registers', async () => {
    existing.names = ['shop:test'];
    await registerNewRepo('blog', { machine: 'm1' }, {}, { machine: 'm1' });
    expect(addRepository).toHaveBeenCalledTimes(1);
  });
});
