/**
 * A push of a document the next read would refuse. The store cannot read what it holds, so before the check the bad copy
 * reached the server and broke the config on every device. The adapter records what it is asked to push; the push path of
 * RemoteResourceState is real.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ cache: undefined as unknown, pushed: [] as unknown[] }));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    loadDecrypted: () => Promise.resolve(h.cache),
    updateCache: (_name: string, updater: (c: unknown) => unknown) => {
      h.cache = updater(structuredClone(h.cache));
      return Promise.resolve(h.cache);
    },
  },
}));
vi.mock('../push-visibility.js', async (orig) => ({
  ...(await orig<typeof import('../push-visibility.js')>()),
  announcePush: () => undefined,
}));

import { RemoteResourceState } from '../resource-state.js';

const adapter = {
  pull: () => Promise.reject(new Error('no pull expected')),
  push: (doc: unknown, version: number) => {
    h.pushed.push(structuredClone(doc));
    return Promise.resolve({ version: version + 1 });
  },
};

const config = (extra: Record<string, unknown> = {}): RdcConfig =>
  ({
    schemaVersion: 3,
    id: '44444444-4444-4444-8444-444444444444',
    version: 5,
    resources: {
      machines: { web: { ip: '10.0.0.1', user: 'root' } },
      clusters: {
        c1: {
          provider: 'kvm',
          pools: [
            { name: 'cp', role: 'k8s-server', count: 1 },
            { name: 'w', role: 'k8s-agent', count: 2 },
          ],
        },
      },
    },
    ...extra,
  }) as unknown as RdcConfig;

const scale = (pool: number) => (doc: RdcConfig) => {
  const next = structuredClone(doc);
  next.resources!.clusters!.c1.pools[pool].count = 0;
  return next;
};
const open = () => RemoteResourceState.load(h.cache as RdcConfig, 'eu', adapter as never, 7, 1);

beforeEach(() => {
  h.cache = config();
  h.pushed = [];
});

describe('a push the next read would refuse', () => {
  it('updateDocument pushes nothing and leaves the cache', async () => {
    await expect(open().updateDocument(scale(0))).rejects.toThrow(
      /config "eu", which was not pushed:\n {2}resources\.clusters\.c1\.pools\.0\.count/
    );
    expect(h.pushed).toEqual([]);
    expect(h.cache).toEqual(config());
  });

  it('a machine write pushes nothing either', async () => {
    await expect(open().setMachines({ 'not a name': { ip: 'x', user: 'root' } })).rejects.toThrow(
      /which was not pushed/
    );
    expect(h.pushed).toEqual([]);
  });

  it('control: a good edit is pushed, with the fields this rdc does not know', async () => {
    h.cache = config({ futureKey: { fromANewerCli: true } });
    await open().updateDocument(scale(1));
    expect(h.pushed).toHaveLength(1);
    expect(h.pushed[0]).toHaveProperty('futureKey.fromANewerCli', true);
  });
});
