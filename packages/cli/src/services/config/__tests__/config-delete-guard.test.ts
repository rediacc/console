/**
 * `config delete` takes the only key of a disk with it when the config is kept nowhere else. So a config with disk keys goes
 * by a person alone, who hears the names first.
 */
import { WK_ACCOUNT_DEV_PORT } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  exists: true,
  config: undefined as object | undefined,
  ai: false,
  asked: [] as string[],
  answer: true,
}));
vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: object) => (params ? `${key}:${JSON.stringify(params)}` : key),
}));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    exists: () => Promise.resolve(h.exists),
    load: () => (h.config ? Promise.resolve(h.config) : Promise.reject(new Error('damaged'))),
  },
}));
vi.mock('../config-resources.js', () => ({ configService: {} }));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => h.ai }));
vi.mock('../../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    h.asked.push(question);
    return Promise.resolve(h.answer);
  },
}));

const { mayDeleteConfig } = await import('../config-delete-guard.js');

const withKeys = (...names: string[]) => ({
  account: { accountServer: 'https://eu.example.com' },
  resources: {
    machines: { m1: { ip: '203.0.113.9' } },
    repositories: Object.fromEntries(
      names.map((name) => [name, { tags: { latest: { credential: `key of ${name}` } } }])
    ),
  },
});

beforeEach(() => {
  Object.assign(h, { exists: true, config: withKeys('shop'), ai: false, asked: [], answer: true });
});

describe('config delete', () => {
  it.each([[true], [false]])(
    'names the apps whose key goes, and takes the answer %s',
    async (yes) => {
      h.answer = yes;
      expect(await mayDeleteConfig('old')).toBe(yes);
      expect(h.asked).toEqual([expect.stringMatching(/confirmKeys:.*"count":1,"apps":"shop"/)]);
    }
  );

  it('names the keys of the archive and of a fork too, each once', async () => {
    const { resources, ...rest } = withKeys('shop');
    const fork = { grandGuid: 'app', parentGuid: 'app' };
    const tags = { latest: { credential: 'k' }, test: { ...fork, credential: 'k' }, bare: fork };
    h.config = {
      ...rest,
      resources: {
        ...resources,
        repositories: { shop: { tags } },
        deletedRepositories: [
          { name: 'shop', tag: 'latest', credential: 'k' },
          { name: 'blog', tag: 'latest', credential: 'k' },
          { name: 'mail', tag: 'latest' },
        ],
      },
    };
    await mayDeleteConfig('old');
    expect(h.asked[0]).toContain('"count":3,"apps":"shop, shop:test, blog"');
  });

  it('says a fork under `latest` by its tag', async () => {
    const app = { repositoryGuid: 'app', credential: 'k' };
    const copy = { repositoryGuid: 'copy', grandGuid: 'app', parentGuid: 'app', credential: 'k' };
    h.config = {
      resources: {
        repositories: { desk: { grand: 'live', tags: { live: app, latest: copy } } },
        deletedRepositories: [{ ...copy, name: 'gone', tag: 'latest' }],
      },
    };
    await mayDeleteConfig('old');
    expect(h.asked[0]).toContain('"count":3,"apps":"desk:live, desk:latest, gone:latest"');
  });

  it('counts those after the fifth', async () => {
    h.config = withKeys('a', 'b', 'c', 'd', 'e', 'f', 'g');
    await mayDeleteConfig('old');
    expect(h.asked[0]).toContain(
      'confirmKeysMore:{"name":"old","count":7,"apps":"a, b, c, d, e","more":2}'
    );
  });

  it('asks about one that cannot be read, since nobody knows what is in it', async () => {
    h.config = undefined;
    await mayDeleteConfig('old');
    expect(h.asked).toEqual([expect.stringContaining('confirmUnread')]);
  });

  it('control: one without a key, and one that is not there, go without a question, for an AI too', async () => {
    h.ai = true;
    h.config = withKeys();
    expect(await mayDeleteConfig('old')).toBe(true);
    Object.assign(h, { exists: false, config: undefined });
    expect(await mayDeleteConfig('old')).toBe(true);
    expect(h.asked).toEqual([]);
  });

  it('refuses an AI while it holds a key or cannot be read, and asks nothing', async () => {
    h.ai = true;
    for (const config of [withKeys('shop'), undefined]) {
      h.config = config;
      await expect(mayDeleteConfig('old')).rejects.toMatchObject({
        message: expect.stringContaining('agentRefused'),
        details: ['AGENT_BLOCKED'],
      });
    }
    expect(h.asked).toEqual([]);
  });

  it('lets an AI delete a test config: a test server and VMs of the ops fleet, both', async () => {
    h.ai = true;
    const test = (accountServer: string | undefined, ip: string) => ({
      ...withKeys('shop'),
      account: { accountServer },
      resources: { ...withKeys('shop').resources, machines: { m1: { ip } } },
    });
    h.config = test(`http://localhost:${WK_ACCOUNT_DEV_PORT}`, '192.168.111.11');
    expect(await mayDeleteConfig('old')).toBe(true);
    for (const config of [
      test(`http://localhost:${WK_ACCOUNT_DEV_PORT}`, '203.0.113.9'),
      test('https://eu.example.com', '192.168.111.11'),
      test(undefined, '192.168.111.11'),
    ]) {
      h.config = config;
      await expect(mayDeleteConfig('old')).rejects.toThrow('agentRefused');
    }
  });
});
