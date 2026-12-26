/**
 * A write the next read would refuse fails at the write and leaves the old file. Before that, one bad record (an agent pool
 * scaled to a count the schema refuses) made every later command on the config fail. Files that carry fields this rdc does
 * not know, or that older versions left, stay writable.
 */
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigFileStorage } from '../config-file-storage.js';
import { clearSealKeyCache } from '../config-seal-key.js';

const secureMem = new Map<string, string>();
vi.mock('../../utils/secure-storage.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/secure-storage.js')>()),
  getSecureStorage: () => ({
    type: 'fake-native',
    get: (key: string) => Promise.resolve(secureMem.get(key) ?? null),
    getSync: (key: string) => secureMem.get(key) ?? null,
    set: (key: string, value: string) => Promise.resolve(void secureMem.set(key, value)),
    delete: (key: string) => Promise.resolve(void secureMem.delete(key)),
  }),
}));

const FIXTURES = join(import.meta.dirname, '../../__tests__/fixtures/config');
const NAME = 'shopcfg';
const REMOTE = {
  apiUrl: 'https://account.example.invalid',
  storeId: '22222222-3333-4444-8555-666666666666',
  configId: '33333333-4444-4555-8666-777777777777',
  storageKeyId: 'rdc:slot:throwaway',
};

let dir: string;
let storage: ConfigFileStorage;
const text = () => fs.readFile(join(dir, `${NAME}.json`), 'utf-8');
const write = (doc: unknown) => fs.writeFile(join(dir, `${NAME}.json`), JSON.stringify(doc));
const fixture = async (file: string) =>
  JSON.parse(await fs.readFile(join(FIXTURES, file), 'utf-8')) as Record<string, unknown>;

/** The control-plane pool at 0 nodes, a count the schema refuses. */
function emptyServerPool(config: RdcConfig): RdcConfig {
  const next = structuredClone(config);
  next.resources!.clusters!.c1.pools[0].count = 0;
  return next;
}
const language = (config: RdcConfig): RdcConfig => ({
  ...config,
  defaults: { ...config.defaults, language: 'de' },
});

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'rdc-refused-write-'));
  storage = new ConfigFileStorage(dir);
  secureMem.clear();
  clearSealKeyCache();
  vi.stubEnv('REDIACC_SECRET_STORE', '');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(dir, { recursive: true, force: true });
});

describe('a write the next read would refuse', () => {
  const writers: [string, (edit: (c: RdcConfig) => RdcConfig) => Promise<unknown>][] = [
    ['update', (edit) => storage.update(NAME, edit)],
    ['updateState', (edit) => storage.updateState(NAME, edit)],
    ['updateCache', (edit) => storage.updateCache(NAME, edit)],
    ['save', async (edit) => storage.save(edit(await storage.load(NAME)), NAME)],
  ];

  it.each(writers)(
    '%s names the field, leaves the file and leaves no temp file',
    async (_n, go) => {
      await write(await fixture('v3-sample.json'));
      const before = await text();
      await expect(go(emptyServerPool)).rejects.toThrow(
        /config "shopcfg", which was not saved:\n {2}resources\.clusters\.c1\.pools\.0\.count: only a k8s-agent pool/
      );
      expect(await text()).toBe(before);
      expect((await fs.readdir(dir)).filter((f) => f.includes('.tmp.'))).toEqual([]);
      // The process still reads the old content, and the next good write lands.
      expect((await storage.load(NAME)).resources?.clusters?.c1.pools[0].count).toBe(1);
      await go(language);
      expect(JSON.parse(await text())).toMatchObject({ defaults: { language: 'de' } });
    }
  );

  it('a refused write that would also have sealed the config deletes the key it made', async () => {
    await write({ ...(await fixture('v3-sample.json')), remote: REMOTE });
    const before = await text();
    await expect(storage.updateCache(NAME, emptyServerPool)).rejects.toThrow(/was not saved/);
    expect(await text()).toBe(before);
    expect([...secureMem.keys()]).toEqual([]);

    // Control: the same write with a good value seals, and a sealed file takes the next write.
    await storage.updateCache(NAME, language);
    await storage.updateCache(NAME, (c) => ({ ...c, renetPath: '/x/renet' }));
    expect(await text()).not.toContain('OPENSSH PRIVATE KEY');
    expect((await storage.loadDecrypted(NAME)).credentials?.ssh?.privateKey).toContain('OPENSSH');
  });
});

describe('control: old and newer files stay writable', () => {
  it.each(['v1-sample.json', 'v2-sample.json', 'v3-sample.json', 'v3-account-universe.json'])(
    '%s with fields this rdc does not know',
    async (file) => {
      const doc = await fixture(file);
      const resources = (doc.resources ?? {}) as Record<string, unknown>;
      await write({
        ...doc,
        futureKey: { fromANewerCli: true },
        // The retired family, left empty by an older v3 rdc.
        ...(doc.schemaVersion === 3 && { resources: { ...resources, storages: {} } }),
      });
      await storage.update(NAME, language);
      storage.clearCache();
      const loaded = await storage.load(NAME);
      expect(loaded.defaults?.language).toBe('de');
      if (doc.schemaVersion === 3) expect(loaded).toHaveProperty('futureKey.fromANewerCli', true);
    }
  );

  it('an unknown field inside a record', async () => {
    const doc = await fixture('v3-sample.json');
    const machine = { ip: '10.0.0.1', user: 'deploy', fromANewerCli: 1 };
    await write({
      ...doc,
      resources: { ...(doc.resources as object), machines: { 'web-1': machine } },
    });
    await storage.update(NAME, language);
    expect((await storage.load(NAME)).resources?.machines?.['web-1'].ip).toBe('10.0.0.1');
  });
});
