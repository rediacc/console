/**
 * The bare name of an app that was deleted while its fork stayed (commands/backup-named.ts), against a real config file: what the
 * refusal prints is run, and the name then means the app again.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';
import { beforeEach, describe, expect, it } from 'vitest';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { configService } from '../../services/config/config-resources.js';
import { assertNamesTheApp } from '../backup-named.js';

const NAME = 'backup-named';
const APP = '11111111-1111-4111-8111-111111111111';
const FORK = '22222222-2222-4222-8222-222222222222';
const app = { repositoryGuid: APP, credential: 'of-the-app' };
const fork = { repositoryGuid: FORK, grandGuid: APP, parentGuid: APP, credential: 'of-the-fork' };

function config(tags: object, archive: object[] = [], grand = 'latest'): void {
  mkdirSync(getConfigDir(), { recursive: true });
  const repositories = { shop: { grand, placement: { machine: 'web' }, tags } };
  writeFileSync(
    join(getConfigDir(), `${NAME}.json`),
    JSON.stringify({
      ...{ schemaVersion: 3, id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b', version: 1 },
      encryption: { mode: 'plaintext' },
      resources: {
        machines: { web: { ip: '192.0.2.1', user: 'root' } },
        ...{ repositories, deletedRepositories: archive },
      },
    })
  );
  configFileStorage.clearCache();
  configService.setRuntimeConfig(NAME);
  configService.resetResourceView();
}
const refusal = (ref: string) =>
  assertNamesTheApp(ref).then(
    () => undefined,
    (error: unknown) => (error as Error).message
  );

describe('a bare name whose app is gone', () => {
  const ARCHIVED = { ...app, name: 'shop', tag: 'latest', deletedAt: new Date().toISOString() };
  beforeEach(() => config({ test: fork }, [ARCHIVED], 'test'));

  it('control: it goes to the fork, as every other command takes it', async () => {
    expect((await configService.getRepository('shop'))?.repositoryGuid).toBe(FORK);
  });

  it('is refused, and what is printed brings the app back under its name', async () => {
    const text = await refusal('shop');
    const guid = /rdc repo admin archive restore (\S+)/.exec(text ?? '')?.[1].replace(/\.$/, '');
    expect(guid).toBe(APP);
    await configService.restoreArchivedRepository(APP);
    configService.resetResourceView();
    expect(await refusal('shop')).toBeUndefined();
    expect(await configService.getRepository('shop')).toMatchObject(app);
    expect((await configService.getRepository('shop:test'))?.repositoryGuid).toBe(FORK);
  });

  it('an app under another tag comes back the same way, and an archived fork is not taken for it', async () => {
    const at = new Date().toISOString();
    const main = { ...app, name: 'shop', tag: 'main', deletedAt: at };
    const old = {
      ...fork,
      repositoryGuid: '33333333-3333-4333-8333-333333333333',
      name: 'shop',
      tag: 'old',
      deletedAt: at,
    };
    config({ test: fork }, [old, main], 'test');
    const text = await refusal('shop');
    expect(text).toContain(`rdc repo admin archive restore ${APP}`);
    expect(text).not.toContain(old.repositoryGuid);
    await configService.restoreArchivedRepository(APP);
    configService.resetResourceView();
    expect(await refusal('shop')).toBeUndefined();
    expect(await configService.getRepository('shop')).toMatchObject(app);
  });

  it('with its machine it is the same bare name', async () => {
    expect(await refusal('shop@web')).toContain('is not in this config any more');
  });

  it('its fork by its own name is not refused', async () => {
    expect(await refusal('shop:test')).toBeUndefined();
  });
});

describe('a name that means its app', () => {
  it.each<[string, object, string]>([
    ['an app', { latest: app }, 'latest'],
    ['an app with a fork', { latest: app, test: fork }, 'latest'],
    // An older rdc gave a restored app the lineage of its source.
    ['a restored app', { latest: { ...fork, parentGuid: undefined } }, 'latest'],
    [
      'a restored app with a fork of its own',
      { latest: { ...fork, parentGuid: undefined }, qa: { ...app, grandGuid: FORK } },
      'latest',
    ],
    ['an app under another tag', { main: app, test: fork }, 'main'],
  ])('%s is not refused', async (_name, tags, grand) => {
    config(tags, [], grand);
    expect(await refusal('shop')).toBeUndefined();
  });
});
