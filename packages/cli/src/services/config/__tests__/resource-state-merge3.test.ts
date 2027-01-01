/**
 * Both resource states rebase through `merge3` (PLAN-config-change-awareness.md M2, D7). The old
 * per-record rebase took this process's WHOLE record for any key it touched, so a concurrent edit of
 * another field of the same machine was written away. A leaf-level merge keeps both; a leaf both
 * sides changed keeps this process's value and names the pointer and the version it overrode.
 *
 * The remote side runs the real RemoteResourceState and remote-cache over an in-memory storage that,
 * like the real one, returns one object on every load. The adapter plays the server: a push on a
 * stale version is a 409, and a push that drops a stored machine is accepted only when its push base
 * holds the value the server stored (the tombstone rule, commitments.ts: to delete a value, the
 * writer must know it). The local side runs real files through the real storage lock.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { getConfigDir } from '@rediacc/shared/paths';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ArchivedRepository, RdcConfig } from '../../../types/index.js';

interface Harness {
  /** The remote config's on-disk cache, as configFileStorage serves it. */
  cache: RdcConfig;
  /** The server's current document and version. */
  server: RdcConfig;
  serverVersion: number;
  pushes: { doc: RdcConfig; base: RdcConfig | undefined; at: number }[];
  refusals: string[];
}

const h = vi.hoisted(
  (): Harness => ({
    cache: undefined as never,
    server: undefined as never,
    serverVersion: 7,
    pushes: [],
    refusals: [],
  })
);

/** The remote harness config. It lives in memory; every other name goes to the real storage. */
const REMOTE = 'eu';

vi.mock('../../../adapters/config-file-storage.js', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../adapters/config-file-storage.js')>();
  const storage = real.configFileStorage;
  const loadDecrypted = (name: string): Promise<RdcConfig> =>
    name === 'eu' ? Promise.resolve(h.cache) : storage.loadDecrypted(name);
  const updateCache = (name: string, updater: (c: RdcConfig) => RdcConfig): Promise<RdcConfig> => {
    if (name !== 'eu') return storage.updateCache(name, updater);
    h.cache = updater(structuredClone(h.cache));
    return Promise.resolve(h.cache);
  };
  return {
    configFileStorage: new Proxy(storage, {
      get(target, prop) {
        if (prop === 'loadDecrypted') return loadDecrypted;
        if (prop === 'updateCache') return updateCache;
        const value = Reflect.get(target, prop, target) as unknown;
        return typeof value === 'function'
          ? (value as (...a: unknown[]) => unknown).bind(target)
          : value;
      },
    }),
  };
});
vi.mock('../push-visibility.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../push-visibility.js')>()),
  announcePush: () => undefined,
}));

import { configFileStorage } from '../../../adapters/config-file-storage.js';
import { RemoteVersionConflictError } from '../../../adapters/remote-config-errors.js';
import { LocalResourceState, RemoteResourceState } from '../resource-state.js';

const adapter = {
  pull: () =>
    Promise.resolve({ config: structuredClone(h.server), version: h.serverVersion, sdkEpoch: 1 }),
  push: (doc: RdcConfig, current: number, opts?: { base?: RdcConfig }) => {
    if (current !== h.serverVersion) {
      return Promise.reject(new RemoteVersionConflictError('version conflict'));
    }
    const stored = h.server.resources?.machines ?? {};
    const kept = doc.resources?.machines ?? {};
    for (const [name, value] of Object.entries(stored)) {
      if (Object.hasOwn(kept, name)) continue;
      // A tombstone is computed from the push base's value: it must equal what the server stored.
      if (!isDeepStrictEqual(opts?.base?.resources?.machines?.[name], value)) {
        h.refusals.push(name);
        return Promise.reject(new Error(`anti-downgrade: /resources/machines/${name}`));
      }
    }
    h.pushes.push({ doc: structuredClone(doc), base: structuredClone(opts?.base), at: current });
    h.server = structuredClone(doc);
    h.serverVersion = current + 1;
    return Promise.resolve({ version: h.serverVersion });
  },
};

function remoteConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000000',
    version: 12,
    remote: {
      apiUrl: 'https://account.example.com',
      storeId: '11111111-1111-4111-8111-111111111111',
      configId: '22222222-2222-4222-8222-222222222222',
      storageKeyId: 'rdc:pk:key-1',
      cachedVersion: 7,
      cachedAt: '2026-11-06T10:00:00.000Z',
    },
    resources: {
      machines: {
        m1: { ip: '192.0.2.1', user: 'root' },
        m2: { ip: '192.0.2.2', user: 'root' },
      },
    },
  } as unknown as RdcConfig;
}

type Machines = Record<string, Record<string, unknown>>;

/** Another device pushes `edit` of the server's machines, moving the server one version on. */
function anotherDevicePushes(edit: (machines: Machines) => void): void {
  const next = structuredClone(h.server);
  edit(next.resources?.machines as unknown as Machines);
  h.server = next;
  h.serverVersion += 1;
}

function openRemote(): RemoteResourceState {
  return RemoteResourceState.load(h.cache, REMOTE, adapter as never, h.serverVersion, 1);
}

let stderr: string[];

beforeEach(() => {
  h.cache = remoteConfig();
  h.server = remoteConfig();
  h.serverVersion = 7;
  h.pushes = [];
  h.refusals = [];
  stderr = [];
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    stderr.push(args.map(String).join(' '));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('remote replay merges leaf by leaf', () => {
  it('two devices editing different fields of one machine both land', async () => {
    const view = openRemote();
    anotherDevicePushes((machines) => {
      machines.m1.user = 'deploy';
    });

    const machines = view.getMachines();
    machines.m1 = { ...machines.m1, ip: '198.51.100.1' };
    await view.setMachines(machines);

    expect(h.pushes).toHaveLength(1);
    expect(h.pushes[0].at).toBe(8);
    expect(h.server.resources?.machines?.m1).toEqual({ ip: '198.51.100.1', user: 'deploy' });
    expect(h.serverVersion).toBe(9);
    expect(stderr.join('\n')).not.toContain('/resources/machines/m1');
  });

  it('a leaf both sides changed keeps the local value and names the pointer and the server version', async () => {
    const view = openRemote();
    anotherDevicePushes((machines) => {
      machines.m1.ip = '203.0.113.9';
    });

    const machines = view.getMachines();
    machines.m1 = { ...machines.m1, ip: '198.51.100.1' };
    await view.setMachines(machines);

    expect(h.server.resources?.machines?.m1).toEqual({ ip: '198.51.100.1', user: 'root' });
    const lines = stderr.filter((line) => line.includes('/resources/machines/m1/ip'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('v8');
  });

  it('a machine deleted here and edited there stays deleted, with a tombstone the server accepts', async () => {
    const view = openRemote();
    anotherDevicePushes((machines) => {
      machines.m1.user = 'deploy';
    });

    const machines = view.getMachines();
    delete machines.m1;
    await view.setMachines(machines);

    expect(h.refusals).toEqual([]);
    expect(h.pushes).toHaveLength(1);
    expect(Object.keys(h.server.resources?.machines ?? {})).toEqual(['m2']);
    // The push base is the fresh copy, so the tombstone is built from the value the server stored.
    expect(h.pushes[0].base?.resources?.machines?.m1).toEqual({ ip: '192.0.2.1', user: 'deploy' });
    const lines = stderr.filter((line) => line.includes('/resources/machines/m1'));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('v8');
  });

  it('a machine another device added survives a replay that edited a different machine', async () => {
    const view = openRemote();
    anotherDevicePushes((machines) => {
      machines.m3 = { ip: '192.0.2.3', user: 'root' };
    });

    const machines = view.getMachines();
    machines.m2 = { ...machines.m2, user: 'admin' };
    await view.setMachines(machines);

    expect(h.server.resources?.machines).toEqual({
      m1: { ip: '192.0.2.1', user: 'root' },
      m2: { ip: '192.0.2.2', user: 'admin' },
      m3: { ip: '192.0.2.3', user: 'root' },
    });
  });
});

describe('a commit pointer that an older version stored on a checkout', () => {
  const COMMIT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const lineage = { grandGuid: '11111111-1111-4111-8111-111111111111' };

  it('goes back to the commit with the next push, also through a replay, and is reported once', async () => {
    const repositories = {
      [COMMIT]: {
        grand: 'c1',
        tags: {
          c1: { ...lineage, repositoryGuid: 'ffffffff-ffff-4fff-8fff-ffffffffffff' },
          latest: { ...lineage, repositoryGuid: COMMIT, immutable: true },
        },
      },
    };
    h.cache.resources = { ...h.cache.resources, repositories: structuredClone(repositories) };
    h.server.resources = { ...h.server.resources, repositories: structuredClone(repositories) };
    const view = openRemote();
    anotherDevicePushes((machines) => {
      machines.m1.user = 'deploy';
    });
    const machines = view.getMachines();
    machines.m2 = { ...machines.m2, user: 'admin' };
    await view.setMachines(machines);
    await view.setMachines({ ...view.getMachines(), m3: { ip: '192.0.2.3', user: 'root' } });

    expect(h.server.resources?.repositories?.[COMMIT].grand).toBe('latest');
    expect(stderr.filter((line) => line.includes(COMMIT))).toHaveLength(1);
  });
});

const LOCAL = 'merge3-local';

function localPath(): string {
  return join(getConfigDir(), `${LOCAL}.json`);
}

function onDisk(): RdcConfig {
  return JSON.parse(readFileSync(localPath(), 'utf8')) as RdcConfig;
}

async function openLocal(): Promise<LocalResourceState> {
  configFileStorage.clearCache();
  return LocalResourceState.load(await configFileStorage.loadDecrypted(LOCAL), LOCAL);
}

describe('the local-file rebase merges leaf by leaf', () => {
  beforeEach(() => {
    mkdirSync(getConfigDir(), { recursive: true });
    writeFileSync(
      localPath(),
      JSON.stringify({
        schemaVersion: 3,
        id: '0b7e4f2a-1c3d-4e5f-8a9b-0c1d2e3f4a5b',
        version: 1,
        encryption: { mode: 'plaintext' },
        resources: { machines: { m1: { ip: '192.0.2.1', user: 'root' } } },
      })
    );
    configFileStorage.clearCache();
  });

  it('a record archived from a live app and changed once more by the same process is no edit of another', async () => {
    const view = await openLocal();
    // A live entry has its runtime with it, which the file does not keep for an archived one.
    const live = {
      repositoryGuid: '11111111-1111-4111-8111-111111111111',
      ...{ name: 'shop', tag: 'latest', deletedAt: '2026-12-26T14:00:00.000Z' },
      ...{ networkId: 11712, pushState: { box2: { verifiedBase: 'b' } } },
    } as unknown as ArchivedRepository;
    await view.setDeletedRepositories([{ ...live, asideUntil: '2026-12-26T14:00:00.000Z' }]);
    expect(view.getDeletedRepositories()[0]).not.toHaveProperty('networkId');

    const [record] = view.getDeletedRepositories();
    await view.setDeletedRepositories([{ ...record, asideUntil: '2027-01-02T14:00:00.000Z' }]);
    expect(onDisk().resources?.deletedRepositories?.[0].asideUntil).toBe(
      '2027-01-02T14:00:00.000Z'
    );
    expect(stderr.join('\n')).not.toContain('/resources/deletedRepositories');
  });

  it('two processes editing different fields of one machine both land', async () => {
    const first = await openLocal();
    const second = await openLocal();

    const a = first.getMachines();
    a.m1 = { ...a.m1, user: 'deploy' };
    await first.setMachines(a);

    const b = second.getMachines();
    b.m1 = { ...b.m1, ip: '198.51.100.1' };
    await second.setMachines(b);

    expect(onDisk().resources?.machines?.m1).toEqual({ ip: '198.51.100.1', user: 'deploy' });
    expect(stderr.join('\n')).not.toContain('/resources/machines/m1');
  });

  it('a leaf both processes changed keeps the later value and names the pointer', async () => {
    const first = await openLocal();
    const second = await openLocal();

    const a = first.getMachines();
    a.m1 = { ...a.m1, ip: '203.0.113.9' };
    await first.setMachines(a);

    const b = second.getMachines();
    b.m1 = { ...b.m1, ip: '198.51.100.1' };
    await second.setMachines(b);

    expect(onDisk().resources?.machines?.m1).toEqual({ ip: '198.51.100.1', user: 'root' });
    expect(stderr.filter((line) => line.includes('/resources/machines/m1/ip'))).toHaveLength(1);
  });

  it('a machine deleted by one process and edited by another stays deleted', async () => {
    const deleter = await openLocal();
    const editor = await openLocal();

    const e = editor.getMachines();
    e.m1 = { ...e.m1, user: 'deploy' };
    await editor.setMachines(e);

    const d = deleter.getMachines();
    delete d.m1;
    await deleter.setMachines(d);

    expect(onDisk().resources?.machines).toBeUndefined();
  });

  it('emptying the machines keeps the machine another process added meanwhile', async () => {
    const emptier = await openLocal();
    const adder = await openLocal();

    const a = adder.getMachines();
    a.m2 = { ip: '192.0.2.2', user: 'root' };
    await adder.setMachines(a);

    await emptier.setMachines({});

    expect(onDisk().resources?.machines).toEqual({ m2: { ip: '192.0.2.2', user: 'root' } });
    expect(stderr.join('\n')).not.toContain('/resources/machines');
  });
});
