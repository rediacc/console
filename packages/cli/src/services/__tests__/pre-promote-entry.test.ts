// IMPORTANT: temp-config-env MUST be the first import, see persist-unification.test.ts.

import './helpers/temp-config-env.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import type { RdcConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { choosePrePromoteKey, keepReplacedData } from '../config/pre-promote-entry.js';

const NAME = 'rediacc';
const DAY = new Date('2026-12-25T10:00:00Z');
const guid = (n: number) => `a1111111-1111-4111-8111-11111111111${n}`;
const [GRAND, FIRST, SECOND] = [1, 2, 3].map(guid);
const fork = (repositoryGuid: string) => ({
  ...{ repositoryGuid, credential: `key-${repositoryGuid}` },
  ...{ parentGuid: GRAND, grandGuid: GRAND },
});

async function seed(tags: Record<string, object>, archived: object[] = []): Promise<void> {
  configFileStorage.clearCache();
  configService.setRuntimeConfig(null);
  await configFileStorage.update(
    NAME,
    (cfg) =>
      ({
        ...cfg,
        encryption: { mode: 'plaintext' },
        resources: {
          repositories: {
            shop: { grand: 'latest', tags: { latest: { repositoryGuid: GRAND }, ...tags } },
          },
          deletedRepositories: archived,
        },
        state: { repos: { shop: { first: { networkId: 2944 } } } },
      }) as unknown as RdcConfig
  );
  configService.resetResourceView();
}

/** Every entry of the family but the original, by tag, as the file has it. */
async function entries(): Promise<Record<string, string>> {
  configFileStorage.clearCache();
  const tags = (await configFileStorage.load(NAME)).resources?.repositories?.shop.tags ?? {};
  const others = Object.entries(tags).filter(([tag]) => tag !== 'latest');
  return Object.fromEntries(others.map(([tag, record]) => [tag, record.repositoryGuid]));
}

const promote = async (ref: string, id: string) =>
  keepReplacedData(ref, id, await choosePrePromoteKey(ref, DAY));

describe('the entry of the data that a promote has replaced', () => {
  beforeEach(() => seed({ first: fork(FIRST), second: fork(SECOND) }));

  it('moves with its disk key and its network ID, and the original stays', async () => {
    expect(await promote('shop:first', FIRST)).toBe('shop:pre-promote-20261225');
    const kept = await configService.getRepository('shop:pre-promote-20261225');
    expect(kept).toMatchObject({ credential: `key-${FIRST}`, networkId: 2944 });
    expect((await configService.getRepository('shop'))?.repositoryGuid).toBe(GRAND);
    expect(await configService.getRepository('shop:first')).toBeUndefined();
  });

  it('a second promote on the same day takes the place of nothing', async () => {
    await promote('shop:first', FIRST);
    expect(await promote('shop:second', SECOND)).toBe('shop:pre-promote-20261225-2');
    expect(await entries()).toEqual({
      'pre-promote-20261225': FIRST,
      'pre-promote-20261225-2': SECOND,
    });
  });

  it('the way back on the same day leaves an entry, and so does the way back from there', async () => {
    let ref = await promote('shop:first', FIRST);
    for (const next of ['pre-promote-20261225-2', 'pre-promote-20261225']) {
      ref = await promote(ref, FIRST);
      expect(ref).toBe(`shop:${next}`);
      expect(await entries()).toEqual({ [next]: FIRST, second: SECOND });
    }
  });

  it('an archived entry has its name still', async () => {
    const at = '2026-12-25T09:00:00.000Z';
    const old = { ...fork(guid(4)), name: 'shop', tag: 'pre-promote-20261225', deletedAt: at };
    await seed({ first: fork(FIRST) }, [old]);
    expect(await choosePrePromoteKey('shop:first', DAY)).toBe('shop:pre-promote-20261225-2');
  });

  it('a step that runs again finds what it has written, also on a later day and under another name', async () => {
    const planned = await choosePrePromoteKey('shop:first', DAY);
    const written = await keepReplacedData('shop:first', FIRST, planned);
    const after = await configFileStorage.load(NAME);
    // A later day has chosen another name for it by then.
    const later = await choosePrePromoteKey('shop:first', new Date('2026-12-27T10:00:00Z'));
    expect(later).toBe('shop:pre-promote-20261227');
    expect(await keepReplacedData('shop:first', FIRST, later)).toBe(written);
    // Somebody has made a new fork of the same name since: that is not the one that was promoted.
    await configService.addRepository('shop:first', fork(guid(5)) as never);
    expect(await keepReplacedData('shop:first', FIRST, planned)).toBe(written);
    expect(await entries()).toMatchObject({ first: guid(5), 'pre-promote-20261225': FIRST });
    expect(after.resources?.repositories?.shop.tags).toHaveProperty(['pre-promote-20261225']);
  });

  it('a chosen name with a number that is taken by now is followed by the next number', async () => {
    const of = (n: number) => `pre-promote-20261225${n > 1 ? `-${n}` : ''}`;
    await seed({ first: fork(FIRST), [of(1)]: fork(guid(4)), [of(2)]: fork(guid(5)) });
    expect(await keepReplacedData('shop:first', FIRST, `shop:${of(2)}`)).toBe(`shop:${of(3)}`);
    // Control: a chosen name that is free is taken as it is.
    await seed({ first: fork(FIRST), [of(1)]: fork(guid(4)) });
    expect(await keepReplacedData('shop:first', FIRST, `shop:${of(4)}`)).toBe(`shop:${of(4)}`);
  });

  it('one that an older rdc has written twice, since it was stopped in between, is one again', async () => {
    const twice = { first: fork(FIRST), 'pre-promote-20261224': fork(FIRST), second: fork(SECOND) };
    await seed(twice);
    const planned = 'shop:pre-promote-20261224';
    expect(await keepReplacedData('shop:first', FIRST, planned)).toBe(planned);
    expect(await entries()).toEqual({ 'pre-promote-20261224': FIRST, second: SECOND });
    configFileStorage.clearCache();
    expect((await configFileStorage.load(NAME)).state?.repos?.shop ?? {}).not.toHaveProperty(
      'first'
    );
  });

  it('the way back that an older rdc has started moves on, also when both names are the same', async () => {
    await seed({ 'pre-promote-20261225': fork(FIRST) });
    const same = 'shop:pre-promote-20261225';
    expect(await keepReplacedData(same, FIRST, same)).toBe(`${same}-2`);
    expect(await entries()).toEqual({ 'pre-promote-20261225-2': FIRST });
  });

  it('two that have chosen the same name at the same time both keep their data', async () => {
    const planned = await Promise.all(
      ['shop:first', 'shop:second'].map((ref) => choosePrePromoteKey(ref, DAY))
    );
    expect(planned[0]).toBe(planned[1]);
    const written = await Promise.all([
      keepReplacedData('shop:first', FIRST, planned[0]),
      keepReplacedData('shop:second', SECOND, planned[1]),
    ]);
    expect(new Set(written)).toEqual(
      new Set(['shop:pre-promote-20261225', 'shop:pre-promote-20261225-2'])
    );
    expect(new Set(Object.values(await entries()))).toEqual(new Set([FIRST, SECOND]));
    // Each of them, run again, still names its own.
    expect(await keepReplacedData('shop:second', SECOND, planned[1])).toBe(written[1]);
  });

  it('says so when the record is nowhere, and changes nothing', async () => {
    const before = await entries();
    await expect(
      keepReplacedData('shop:first', guid(9), 'shop:pre-promote-20261225')
    ).rejects.toThrow('is not in the config');
    expect(await entries()).toEqual(before);
  });
});
