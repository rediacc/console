// IMPORTANT: temp-config-env MUST be the first import, see persist-unification.test.ts.

import '../../services/__tests__/helpers/temp-config-env.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { configService } from '../../services/config/config-resources.js';
import type { RdcConfig } from '../../types/index.js';

/**
 * The config as an rdc up to version 4.0.1 leaves it after a promote: the entry of the promoted fork is gone, from the archive too. The app is
 * marked by the `grand` of its family alone, and an ordinary fork stands beside it.
 */

const m = vi.hoisted(() => ({
  execute: vi.fn(),
  askConfirm: vi.fn(),
  serving: undefined as Record<string, unknown> | undefined,
}));

vi.mock('../../utils/repo-executor.js', () => ({ executeRepoFunction: m.execute }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: m.askConfirm }));
vi.mock('../repo-policy-lineage.js', async (actual) => ({
  ...(await actual<typeof import('../repo-policy-lineage.js')>()),
  isPersonAtTerminal: () => true,
}));

const { takeBackParams } = await import('../repo-up-take-back.js');

const NAME = 'rediacc';
const APP = 'a1111111-1111-4111-8111-111111111111';
const OLD = 'a1111111-1111-4111-8111-111111111112';
const FORK = 'a1111111-1111-4111-8111-111111111113';
const app = {
  repositoryGuid: APP,
  credential: 'the-key-of-the-app',
  sshPrivateKey: 'private-app',
  sshPublicKey: 'public-app',
};
const fork = { repositoryGuid: FORK, credential: app.credential, grandGuid: APP, parentGuid: APP };

async function seed(extra: Record<string, object> = {}, archived: object[] = []): Promise<void> {
  configFileStorage.clearCache();
  configService.setRuntimeConfig(null);
  const repositories = { shop: { grand: 'latest', tags: { latest: app, test: fork, ...extra } } };
  const networks = { latest: { networkId: 2816 }, test: { networkId: 2944 } };
  await configFileStorage.update(
    NAME,
    (cfg) =>
      ({
        ...cfg,
        encryption: { mode: 'plaintext' },
        resources: { repositories, deletedRepositories: archived },
        state: { repos: { shop: networks } },
      }) as unknown as RdcConfig
  );
  configService.resetResourceView();
}

async function file() {
  configFileStorage.clearCache();
  const { resources, state } = await configFileStorage.load(NAME);
  return structuredClone({ resources, state });
}

/** Gives the entry shop:old this network, past the config that the command has read. */
const setNetwork = (networkId: number) =>
  configFileStorage.update(NAME, (cfg) => {
    const shop = { ...cfg.state?.repos?.shop, old: { networkId, headCommit: 'c' } };
    return { ...cfg, state: { ...cfg.state, repos: { shop } } } as RdcConfig;
  });

const oldEntry = async () => {
  const tags = (await file()).resources?.repositories?.shop.tags ?? {};
  return Object.entries(tags).find(([, r]) => r.repositoryGuid === OLD);
};

beforeEach(async () => {
  vi.resetAllMocks();
  m.serving = { guid: OLD, since: 'S', app_written: 'A', copy_written: 'C', key_opens: true };
  m.execute.mockImplementation(async () => ({
    success: true,
    stdout: JSON.stringify({ serving: m.serving }),
  }));
  m.askConfirm.mockResolvedValue(true);
  await seed();
});

describe('repo up --take-network-back with a config that has lost the entry of the copy', () => {
  it('asks with the GUID, and writes the entry after the yes', async () => {
    const before = await file();
    m.askConfirm.mockImplementation(async (question: string) => {
      expect(question).toContain('no entry');
      expect(question).toContain(OLD);
      expect(await file()).toEqual(before);
      return true;
    });
    expect(await takeBackParams('shop', 'm1', OLD)).toEqual({ take_network_back: OLD });
    expect(m.execute.mock.calls[0][3]).toEqual({ name: APP, try_copy_key: true });

    const [tag, entry] = (await oldEntry()) ?? [];
    expect(tag).toMatch(/^pre-promote-\d{8}$/);
    expect(entry).toMatchObject({
      credential: app.credential,
      grandGuid: APP,
      parentGuid: APP,
    });
    // An SSH key pair of its own, never that of the app.
    expect(entry?.sshPublicKey).toMatch(/^ssh-/);
    expect(entry?.sshPrivateKey).not.toBe(app.sshPrivateKey);
    const after = await file();
    expect(after.resources?.repositories?.shop.tags).toMatchObject({ latest: app, test: fork });
    expect(after.resources?.repositories?.shop.grand).toBe('latest');
    expect(after.state).toEqual(before.state);
    expect((await configService.getRepository(`shop:${tag}`))?.repositoryGuid).toBe(OLD);
    expect((await configService.getRepository('shop'))?.repositoryGuid).toBe(APP);
  });

  it('knows the copy by its name the next time, and writes no second entry', async () => {
    await takeBackParams('shop', 'm1', OLD);
    const [tag] = (await oldEntry()) ?? [];
    const before = await file();
    await takeBackParams('shop', 'm1', `shop:${tag}`);
    await takeBackParams('shop', 'm1', OLD);
    expect(await file()).toEqual(before);
    expect(m.askConfirm.mock.calls[2][0]).not.toContain('no entry');
  });

  it('writes nothing after a no', async () => {
    const before = await file();
    m.askConfirm.mockResolvedValue(false);
    await expect(takeBackParams('shop', 'm1', OLD)).rejects.toThrow('runs on as it is');
    expect(await file()).toEqual(before);
  });

  it.each([
    [{ key_opens: false }, 'does not open it'],
    [{ key_opens: undefined, key_error: 'device busy' }, 'device busy'],
    [{ key_opens: undefined }, 'did not answer that'],
  ])('asks nobody when the key of the app is not proved (%o)', async (key, said) => {
    const before = await file();
    m.serving = { ...m.serving, ...key };
    await expect(takeBackParams('shop', 'm1', OLD)).rejects.toThrow(said);
    expect(m.askConfirm).not.toHaveBeenCalled();
    expect(await file()).toEqual(before);
  });

  it('leaves the entry that another rdc has written during the question', async () => {
    m.askConfirm.mockImplementation(async () => {
      await configFileStorage.update(NAME, (cfg) => {
        const { shop } = cfg.resources?.repositories ?? {};
        const tags = { ...shop?.tags, theirs: { ...fork, repositoryGuid: OLD } };
        const repositories = { shop: { ...shop, tags } };
        return { ...cfg, resources: { ...cfg.resources, repositories } } as RdcConfig;
      });
      return true;
    });
    await takeBackParams('shop', 'm1', OLD);
    const tags = (await file()).resources?.repositories?.shop.tags ?? {};
    expect(new Set(Object.keys(tags))).toEqual(new Set(['latest', 'test', 'theirs']));
  });

  it('takes the name of no other entry, an archived one included', async () => {
    const today = new Date().toISOString().slice(0, 10).replaceAll('-', '');
    const other = { ...fork, repositoryGuid: 'a1111111-1111-4111-8111-111111111114' };
    const gone = { ...fork, repositoryGuid: 'a1111111-1111-4111-8111-111111111115' };
    const deletedAt = '2026-12-25T09:00:00.000Z';
    await seed({ [`pre-promote-${today}`]: other }, [
      { ...gone, name: 'shop', tag: `pre-promote-${today}-2`, deletedAt },
    ]);
    await takeBackParams('shop', 'm1', OLD);
    expect((await oldEntry())?.[0]).toBe(`pre-promote-${today}-3`);
  });

  it('leaves an entry in the archive to the command that brings it back', async () => {
    const deletedAt = '2026-12-25T09:00:00.000Z';
    await seed({}, [{ ...fork, repositoryGuid: OLD, name: 'shop', tag: 'old', deletedAt }]);
    const before = await file();
    m.serving = { ...m.serving, key_opens: undefined };
    expect(await takeBackParams('shop', 'm1', OLD)).toEqual({ take_network_back: OLD });
    expect(m.askConfirm.mock.calls[0][0]).toContain(`rdc repo admin archive restore ${OLD}`);
    expect(await file()).toEqual(before);
  });

  it('forgets the network of the app in the entry of the copy', async () => {
    await seed({ old: { ...fork, repositoryGuid: OLD } });
    await setNetwork(2816);
    configService.resetResourceView();
    await takeBackParams('shop', 'm1', 'shop:old');
    const { shop } = (await file()).state?.repos ?? {};
    expect(shop.old).toEqual({ headCommit: 'c' });
    expect(shop.latest).toEqual({ networkId: 2816 });
  });

  it('keeps the network that the copy has got during the question', async () => {
    await seed({ old: { ...fork, repositoryGuid: OLD } });
    await setNetwork(2816);
    configService.resetResourceView();
    m.askConfirm.mockImplementation(async () => {
      await setNetwork(3008);
      return true;
    });
    await takeBackParams('shop', 'm1', 'shop:old');
    expect((await file()).state?.repos?.shop.old).toMatchObject({ networkId: 3008 });
  });
});
