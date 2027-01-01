// IMPORTANT: temp-config-env MUST be the first import, see persist-unification.test.ts.

import './helpers/temp-config-env.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import type { RdcConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { keepReplacedData } from '../config/pre-promote-entry.js';

/**
 * A repository record read from the config carries its own tag. Written under another key, that old tag used to win: the
 * record went back to where it came from, and the entry it should have become was never written. With it went the only
 * GUID and disk key of the data.
 */
const NAME = 'rediacc';
const guid = (n: number) => `a1111111-1111-4111-8111-11111111111${n}`;
const [SHOP, FORK, OLD] = [1, 2, 3].map(guid);

const fresh = (): void => {
  configFileStorage.clearCache();
  configService.resetResourceView();
};

/** What the file has, read anew: GUID and key by `family:tag`, and the grand pointers. */
async function written(): Promise<Record<string, string>> {
  fresh();
  const families = (await configFileStorage.load(NAME)).resources?.repositories ?? {};
  return Object.fromEntries(
    Object.entries(families).flatMap(([name, family]) =>
      Object.entries(family.tags).map(([tag, r]) => [`${name}:${tag}`, String(r.credential)])
    )
  );
}

beforeEach(async () => {
  fresh();
  configService.setRuntimeConfig(null);
  await configFileStorage.update(
    NAME,
    (cfg) =>
      ({
        ...cfg,
        encryption: { mode: 'plaintext' },
        resources: {
          repositories: {
            shop: {
              grand: 'latest',
              tags: {
                latest: { repositoryGuid: SHOP, credential: 'key-shop' },
                fork1: {
                  ...{ repositoryGuid: FORK, credential: 'key-fork' },
                  ...{ parentGuid: SHOP, grandGuid: SHOP },
                },
              },
            },
          },
          deletedRepositories: [
            {
              ...{ repositoryGuid: OLD, credential: 'key-old', name: 'shop', tag: 'latest' },
              deletedAt: new Date().toISOString(),
            },
          ],
        },
        state: { repos: { shop: { fork1: { networkId: 2944 } } } },
      }) as unknown as RdcConfig
  );
  fresh();
});

describe('the key of a repository says its tag, not the record in it', () => {
  it('the promote of an older rdc: a record added under a new name, then removed under the old one', async () => {
    const record = await configService.getRepository('shop:fork1');
    if (!record) throw new Error('no fork');
    await configService.addRepository('shop:pre-promote-20261225', record);
    // Killed here, both names have the record.
    expect(await written()).toEqual({
      'shop:latest': 'key-shop',
      'shop:fork1': 'key-fork',
      'shop:pre-promote-20261225': 'key-fork',
    });
    await configService.removeRepository('shop:fork1');
    expect(await written()).toEqual({
      'shop:latest': 'key-shop',
      'shop:pre-promote-20261225': 'key-fork',
    });
    const kept = await configService.getRepository('shop:pre-promote-20261225');
    expect(kept).toMatchObject({ tag: 'pre-promote-20261225', networkId: 2944 });
  });

  it('an archived record that comes back under another tag takes the place of no live app', async () => {
    await configService.restoreArchivedRepository(OLD, 'shop:back');
    expect(await written()).toEqual({
      'shop:latest': 'key-shop',
      'shop:fork1': 'key-fork',
      'shop:back': 'key-old',
    });
    expect((await configService.getRepository('shop'))?.repositoryGuid).toBe(SHOP);
  });

  it('and under another name it is that app, by its bare name as well', async () => {
    await configService.restoreArchivedRepository(OLD, 'blog');
    expect(await written()).toMatchObject({ 'blog:latest': 'key-old', 'shop:latest': 'key-shop' });
    expect((await configService.getRepository('blog'))?.repositoryGuid).toBe(OLD);
  });
});

describe('a write takes no entry over whose data it does not know', () => {
  const other = { repositoryGuid: guid(4), credential: 'key-other', tag: 'latest' };
  const TAKEN = `"shop:latest" is the entry of repository ${SHOP}`;

  it('refuses a live name for another repository, and the file stays as it is', async () => {
    const before = await written();
    await expect(configService.addRepository('shop:latest', other)).rejects.toThrow(TAKEN);
    expect(await written()).toEqual(before);
  });

  it('refuses it as well when another rdc has given the name in the meantime', async () => {
    await configService.getResourceState();
    // Written by another process: this one has read the config before.
    await configFileStorage.update(NAME, (cfg) => {
      const repositories = {
        ...cfg.resources?.repositories,
        blog: {
          grand: 'latest',
          tags: { latest: { repositoryGuid: guid(5), credential: 'key-blog' } },
        },
      };
      return { ...cfg, resources: { ...cfg.resources, repositories } } as RdcConfig;
    });
    await expect(configService.addRepository('blog:latest', other)).rejects.toThrow(
      'another command, or another computer, has changed "blog:latest" while this one ran'
    );
    // The refused entry is not kept in memory either, so the next write of this process is not refused for it.
    await configService.removeRepository('shop:fork1');
    expect(await written()).toEqual({ 'blog:latest': 'key-blog', 'shop:latest': 'key-shop' });
  });

  it('control: two that change their names in one write both stay', async () => {
    const state = await configService.getResourceState();
    const { 'shop:latest': shop, 'shop:fork1': fork, ...others } = state.getRepositories();
    await state.setRepositories({ ...others, 'shop:latest': fork, 'shop:fork1': shop });
    expect(await written()).toEqual({ 'shop:latest': 'key-fork', 'shop:fork1': 'key-shop' });
  });

  it('control: another record of the same repository, a removal and a name that moves to the archive are fine', async () => {
    const shop = await configService.getRepository('shop:latest');
    if (!shop) throw new Error('no app');
    await configService.addRepository('shop:latest', { ...shop, networkId: 2816 });
    await configService.archiveRepository('shop:latest');
    await configService.addRepository('shop:latest', other);
    await configService.removeRepository('shop:fork1');
    expect(await written()).toEqual({ 'shop:latest': 'key-other' });
  });
});

/** Today's promote moves the entry in one edit. Whatever step it is stopped after, one entry has the key. */
describe('a promote that is stopped anywhere keeps the disk key of what it has replaced', () => {
  const planned = 'shop:pre-promote-20261225';

  it('before the edit, after it, and run again', async () => {
    const keys = async () => Object.values(await written()).filter((key) => key === 'key-fork');
    expect(await keys()).toHaveLength(1);
    expect(await keepReplacedData('shop:fork1', FORK, planned)).toBe(planned);
    expect(await written()).toEqual({ 'shop:latest': 'key-shop', [planned]: 'key-fork' });
    expect(await keepReplacedData('shop:fork1', FORK, planned)).toBe(planned);
    expect(await keys()).toHaveLength(1);
  });

  it('while the edit cannot be written', async () => {
    const write = vi.spyOn(configFileStorage, 'update').mockRejectedValue(new Error('no space'));
    await expect(keepReplacedData('shop:fork1', FORK, planned)).rejects.toThrow('no space');
    write.mockRestore();
    expect(await written()).toEqual({ 'shop:latest': 'key-shop', 'shop:fork1': 'key-fork' });
  });
});
