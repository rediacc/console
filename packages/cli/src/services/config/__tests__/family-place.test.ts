// IMPORTANT: temp-config-env MUST be the first import, see persist-unification.test.ts.
import '../../__tests__/helpers/temp-config-env.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { configFileStorage } from '../../../adapters/config-file-storage.js';
import { registerNewRepo } from '../../../commands/repo-create-delete.js';
import type { RdcConfig } from '../../../types/index.js';
import { configService } from '../config-resources.js';
import { assertPlaceInConfig, otherFamily } from '../family-place.js';

/** An app and its forks have one place. Every way that writes an entry for another one is refused, by the real config service. */
const [SHOP, FORK, OLD] = [1, 2, 3].map((n) => `a1111111-1111-4111-8111-11111111111${n}`);
const [HOME, OTHER] = ['r401a', 'r401b'];
const fresh = (): void => {
  configFileStorage.clearCache();
  configService.resetResourceView();
};
const places = async () => {
  fresh();
  const families = (await configFileStorage.load('rediacc')).resources?.repositories ?? {};
  return Object.fromEntries(
    Object.entries(families).map(([name, { tags, placement }]) => [
      name,
      { tags: Object.keys(tags).sort((a, b) => a.localeCompare(b)), placement },
    ])
  );
};
const machine = { ip: '10.1.1.1', user: 'root', port: 22 };
const setUp = async (machines: string[], isAppThere = true) => {
  const latest = { repositoryGuid: SHOP, credential: 'key-shop' };
  const fork1 = {
    ...{ repositoryGuid: FORK, credential: 'key-shop' },
    ...{ parentGuid: SHOP, grandGuid: SHOP },
  };
  await configFileStorage.update(
    'rediacc',
    (cfg) =>
      ({
        ...cfg,
        encryption: { mode: 'plaintext' },
        resources: {
          machines: Object.fromEntries(machines.map((name) => [name, machine])),
          repositories: {
            shop: {
              grand: isAppThere ? 'latest' : 'fork1',
              placement: { machine: HOME },
              tags: isAppThere ? { latest, fork1 } : { fork1 },
            },
          },
          deletedRepositories: [
            {
              ...{ repositoryGuid: OLD, credential: 'key-old', name: 'shop', tag: 'old' },
              ...{ deletedAt: '2026-12-25T20:15:00Z', placement: { machine: OTHER } },
            },
          ],
        },
      }) as unknown as RdcConfig
  );
  fresh();
};
const failure = (work: Promise<unknown>) => work.catch((error: unknown) => error);
const commandOf = (error: unknown) =>
  (error as { next?: { options?: { run: string }[] } }).next?.options?.[0]?.run;

beforeEach(async () => {
  configService.setRuntimeConfig(null);
  await setUp([HOME, OTHER]);
});

describe('an entry for another place than that of its family', () => {
  it('is refused at the write, and nothing is written', async () => {
    const before = await places();
    const entry = { repositoryGuid: OLD, credential: 'key-old', placement: { machine: OTHER } };
    expect(await failure(configService.addRepository('shop:new', entry))).toMatchObject({
      exitCode: 12,
    });
    expect(await places()).toEqual(before);
  });

  it('from the archive: the printed command brings it back under a name of its own', async () => {
    const before = await places();
    const error = await failure(configService.restoreArchivedRepository(OLD));
    expect(commandOf(error)).toBe(`rdc repo admin archive restore ${OLD} --new-name shop-new:old`);
    expect(await places()).toEqual(before);
    fresh();
    await configService.restoreArchivedRepository(OLD, 'shop-new:old');
    expect(await places()).toEqual({
      ...before,
      'shop-new': { tags: ['old'], placement: { machine: OTHER } },
    });
  });

  it('a new app beside forks of the same name: refused before a number is taken', async () => {
    await setUp([HOME, OTHER], false);
    const before = await configFileStorage.load('rediacc');
    const create = (name: string) =>
      registerNewRepo(name, { machine: OTHER }, {}, { machine: OTHER } as never, true, '5G');
    const error = await failure(create('shop'));
    expect(commandOf(error)).toBe(`rdc repo create shop-new -m ${OTHER} --size 5G`);
    fresh();
    expect(await configFileStorage.load('rediacc')).toEqual(before);
    await create('shop-new');
    expect(await places()).toMatchObject({ 'shop-new': { placement: { machine: OTHER } } });
  });

  it('control: at the place of the family it is written', async () => {
    const entry = { repositoryGuid: OLD, credential: 'key-old', placement: { machine: HOME } };
    await configService.addRepository('shop:new', entry);
    expect(await places()).toMatchObject({ shop: { tags: ['fork1', 'latest', 'new'] } });
  });

  it('a machine that is not in the config any more holds nobody back: the family takes the new place', async () => {
    await setUp([OTHER], false);
    const entry = { repositoryGuid: OLD, credential: 'key-old', placement: { machine: OTHER } };
    await configService.addRepository('shop:latest', entry);
    expect(await places()).toEqual({
      shop: { tags: ['fork1', 'latest'], placement: { machine: OTHER } },
    });
  });

  it('a restore of an app whose machine is dead, under the name that the refusal prints', async () => {
    const config = await configFileStorage.load('rediacc');
    const restore = (name: string) => () =>
      assertPlaceInConfig(config, { key: name, place: { machine: OTHER } }, (other) => other);
    expect(restore('shop:back')).toThrow();
    expect(restore(otherFamily('shop:back'))).not.toThrow();
  });
});
