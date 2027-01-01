/**
 * RemoteResourceState write policy (D3/D4): push-on-mutate with fail-closed
 * unreachable handling and a 409 replay that re-applies this process's edit
 * to the fresh copy, key by key within the mutated bucket (T17).
 *
 * The adapter is a plain mock injected through `RemoteResourceState.load`;
 * the error classes are the REAL ones from remote-config-adapter (persist
 * classifies by instanceof).
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockConfigFileStorage } = vi.hoisted(() => ({
  mockConfigFileStorage: {
    loadDecrypted: vi.fn(),
    updateCache: vi.fn(),
    update: vi.fn(),
    save: vi.fn(),
    setRemoteStateWriter: vi.fn(),
  },
}));

vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: mockConfigFileStorage,
}));

import {
  type RemoteConfigAdapter,
  RemoteUnreachableError,
  RemoteVersionConflictError,
} from '../../adapters/remote-config-adapter.js';
import type { RdcConfig } from '../../types/index.js';
import { RemoteResourceState } from '../config/resource-state.js';

const CONFIG_NAME = 'replay-test';
const API_URL = 'https://account.example.com';

const baseConfig = {
  schemaVersion: 3,
  id: '44444444-4444-4444-8444-444444444444',
  version: 2,
  remote: {
    apiUrl: API_URL,
    storeId: '11111111-1111-4111-8111-111111111111',
    configId: '22222222-2222-4222-8222-222222222222',
    storageKeyId: 'rdc:pk:key-1',
    cachedVersion: 4,
    cachedAt: '2026-07-22T08:00:00.000Z',
  },
  encryption: { mode: 'plaintext' },
  resources: {
    machines: { m1: { ip: '10.0.0.1', user: 'root' } },
    repositories: {
      'r-old': {
        grand: 'latest',
        tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-aaaaaaaaaaaa' } },
      },
    },
  },
} as unknown as RdcConfig;

function createAdapter() {
  return {
    pull: vi.fn(),
    push: vi.fn(),
    testConnection: vi.fn(),
  };
}

function loadState(adapter: ReturnType<typeof createAdapter>, version = 4) {
  return RemoteResourceState.load(
    structuredClone(baseConfig),
    CONFIG_NAME,
    adapter as unknown as RemoteConfigAdapter,
    version,
    1
  );
}

describe('RemoteResourceState persist', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  beforeEach(() => {
    vi.clearAllMocks();
    // The on-disk cache: loadDecrypted reads it, updateCache rewrites it (the rebase writes the fresh pull here).
    let disk = structuredClone(baseConfig);
    mockConfigFileStorage.loadDecrypted.mockImplementation(() =>
      Promise.resolve(structuredClone(disk))
    );
    mockConfigFileStorage.updateCache.mockImplementation(
      (_name: string, updater: (c: RdcConfig) => RdcConfig) => {
        disk = updater(structuredClone(disk));
        return Promise.resolve(disk);
      }
    );
  });

  it('pushes, tracks the new version, and refreshes the cache on success', async () => {
    const adapter = createAdapter();
    adapter.push.mockResolvedValue({ version: 5 });
    const state = loadState(adapter);

    await state.setMachines({
      m1: { ip: '10.0.0.1', user: 'root' },
      m2: { ip: '10.0.0.2', user: 'root' },
    });

    expect(adapter.push).toHaveBeenCalledTimes(1);
    const [pushDoc, currentVersion] = adapter.push.mock.calls[0] as [RdcConfig, number];
    expect(currentVersion).toBe(4);
    expect(pushDoc.resources?.machines).toHaveProperty('m2');

    // Cache follows the push, stamped with the server's new version.
    expect(mockConfigFileStorage.updateCache).toHaveBeenCalledTimes(1);
    const updater = mockConfigFileStorage.updateCache.mock.calls[0][1] as (
      c: RdcConfig
    ) => RdcConfig;
    const written = updater(structuredClone(baseConfig));
    expect(written.remote?.cachedVersion).toBe(5);
    expect(written.resources?.machines).toHaveProperty('m2');
  });

  it('skips the push when the write changes nothing: no push, no version bump', async () => {
    const adapter = createAdapter();
    // The server is still at the version the state was built on: the cache is current.
    adapter.pull.mockResolvedValue({
      config: structuredClone(baseConfig),
      version: 4,
      sdkEpoch: 1,
    });
    const state = loadState(adapter);

    await state.setMachines({ m1: { ip: '10.0.0.1', user: 'root' } });

    expect(adapter.push).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.updateCache).not.toHaveBeenCalled();
  });

  it('does not skip a write that equals a LAGGING cache: the push takes the 409 and the intended value lands', async () => {
    const adapter = createAdapter();
    const lagging = structuredClone(baseConfig);
    (lagging.resources as { machines: unknown }).machines = {
      m1: { ip: '10.0.0.5', user: 'root' },
    };
    // The on-disk cache holds m1=10.0.0.5, which is exactly what this write sets; the state was
    // built on m1=10.0.0.1, and the server (v5) moved m1 to 10.0.0.99 meanwhile.
    mockConfigFileStorage.loadDecrypted.mockImplementationOnce(() =>
      Promise.resolve(structuredClone(lagging))
    );
    adapter.pull.mockResolvedValue({
      config: {
        ...structuredClone(baseConfig),
        resources: {
          ...structuredClone(baseConfig).resources,
          machines: { m1: { ip: '10.0.0.99', user: 'root' } },
        },
      },
      version: 5,
      sdkEpoch: 1,
    });
    adapter.push
      .mockRejectedValueOnce(new RemoteVersionConflictError('Version conflict: current is 5'))
      .mockResolvedValueOnce({ version: 6 });
    const state = loadState(adapter);

    await state.setMachines({ m1: { ip: '10.0.0.5', user: 'root' } });

    expect(adapter.push).toHaveBeenCalledTimes(2);
    const [replayDoc, replayVersion] = adapter.push.mock.calls[1] as [RdcConfig, number];
    expect(replayVersion).toBe(5);
    expect(replayDoc.resources?.machines?.m1).toEqual({ ip: '10.0.0.5', user: 'root' });
  });

  it('stays silent under --quiet and -o json, prints otherwise', async () => {
    const { outputService } = await import('../core/output.js');
    const { setOutputFormat } = await import('../../utils/errors.js');
    const write = vi.spyOn(console, 'error').mockImplementation(() => true);
    let n = 0;
    const run = async () => {
      n += 1;
      const adapter = createAdapter();
      adapter.push.mockResolvedValue({ version: 5 });
      await loadState(adapter).setMachines({ [`m${n}`]: { ip: '10.0.0.9', user: 'root' } });
    };
    try {
      outputService.setQuiet(true);
      await run();
      expect(write).not.toHaveBeenCalled();
      outputService.setQuiet(false);
      setOutputFormat('json');
      await run();
      expect(write).not.toHaveBeenCalled();
      setOutputFormat('table');
      await run();
      expect(write).toHaveBeenCalled();
    } finally {
      outputService.setQuiet(false);
      setOutputFormat('table');
      write.mockRestore();
    }
  });

  it('prints one stderr line per push naming versions, command and changed pointers', async () => {
    const adapter = createAdapter();
    adapter.push.mockResolvedValue({ version: 5 });
    const write = vi.spyOn(console, 'error').mockImplementation(() => true);
    const { setInvocationCommand } = await import('../config/push-visibility.js');
    setInvocationCommand('machine add');
    try {
      await loadState(adapter).setMachines({
        m1: { ip: '10.0.0.1', user: 'root' },
        m2: { ip: '10.0.0.2', user: 'root' },
      });
      // The prose writer may wrap at the terminal width: compare the whitespace-collapsed text.
      const text = write.mock.calls
        .map((c) => String(c[0]))
        .join(' ')
        .replace(/\s+/g, ' ');
      expect(text).toContain(`config ${CONFIG_NAME}: pushed v4`);
      expect(text).toContain('v5');
      expect(text).toContain('"machine add"');
      expect(text).toContain('/resources/machines/m2');
    } finally {
      write.mockRestore();
      setInvocationCommand('');
    }
  });

  it('replays a 409 by re-applying ONLY the mutated bucket over the fresh pull', async () => {
    const adapter = createAdapter();
    // First push conflicts; the fresh pull is at v5 with a DIFFERENT bucket
    // changed (repositories) by the other device; second push succeeds at v6.
    adapter.push
      .mockRejectedValueOnce(new RemoteVersionConflictError('Version conflict: current is 5'))
      .mockResolvedValueOnce({ version: 6 });
    adapter.pull.mockResolvedValue({
      config: {
        ...structuredClone(baseConfig),
        infra: { certEmail: 'b@example.com' },
        defaults: { universalUser: 'from-b' },
        resources: {
          machines: { m1: { ip: '10.0.0.1', user: 'root' } },
          repositories: {
            'r-new': {
              grand: 'latest',
              tags: { latest: { repositoryGuid: '22222222-2222-4222-8222-bbbbbbbbbbbb' } },
            },
          },
        },
      },
      version: 5,
      sdkEpoch: 1,
    });
    const state = loadState(adapter);

    await state.setMachines({
      m1: { ip: '10.0.0.1', user: 'root' },
      m2: { ip: '10.0.0.2', user: 'root' },
    });

    expect(adapter.push).toHaveBeenCalledTimes(2);
    const [replayDoc, replayVersion] = adapter.push.mock.calls[1] as [RdcConfig, number];
    // Replay is based on the fresh server version...
    expect(replayVersion).toBe(5);
    // ...carries the OTHER device's repositories change...
    expect(replayDoc.resources?.repositories).toHaveProperty('r-new');
    expect(replayDoc.resources?.repositories).not.toHaveProperty('r-old');
    // ...and re-applies our machines mutation.
    expect(replayDoc.resources?.machines).toHaveProperty('m2');
    // Families outside the resource buckets go back as the other device left them, not from the
    // stale cache (F6): the rebase wrote the fresh pull into the cache the replay builds from.
    expect(replayDoc.infra).toEqual({ certEmail: 'b@example.com' });
    expect(replayDoc.defaults).toEqual({ universalUser: 'from-b' });

    // Two cache writes: the rebase's fresh pull, then the successful push.
    expect(mockConfigFileStorage.updateCache).toHaveBeenCalledTimes(2);
  });

  it('replays a same-bucket edit key by key: the other device record survives, ours lands', async () => {
    const adapter = createAdapter();
    adapter.push
      .mockRejectedValueOnce(new RemoteVersionConflictError('Version conflict: current is 5'))
      .mockResolvedValueOnce({ version: 6 });
    // The other device added m-b and changed m1 while this process added m2 and removed nothing.
    adapter.pull.mockResolvedValue({
      config: {
        ...structuredClone(baseConfig),
        resources: {
          ...structuredClone(baseConfig).resources,
          machines: {
            m1: { ip: '10.0.0.100', user: 'root' },
            'm-b': { ip: '10.0.0.200', user: 'root' },
          },
        },
      },
      version: 5,
      sdkEpoch: 1,
    });
    const state = loadState(adapter);

    await state.setMachines({ ...state.getMachines(), m2: { ip: '10.0.0.2', user: 'root' } });

    const [replayDoc] = adapter.push.mock.calls[1] as [RdcConfig, number];
    expect(replayDoc.resources?.machines).toEqual({
      m1: { ip: '10.0.0.100', user: 'root' },
      'm-b': { ip: '10.0.0.200', user: 'root' },
      m2: { ip: '10.0.0.2', user: 'root' },
    });
  });

  it('replays a same-bucket removal: the key this process deleted stays deleted', async () => {
    const adapter = createAdapter();
    adapter.push
      .mockRejectedValueOnce(new RemoteVersionConflictError('Version conflict: current is 5'))
      .mockResolvedValueOnce({ version: 6 });
    adapter.pull.mockResolvedValue({
      config: {
        ...structuredClone(baseConfig),
        resources: {
          ...structuredClone(baseConfig).resources,
          machines: {
            m1: { ip: '10.0.0.1', user: 'root' },
            'm-b': { ip: '10.0.0.200', user: 'root' },
          },
        },
      },
      version: 5,
      sdkEpoch: 1,
    });
    const state = loadState(adapter);

    await state.setMachines({});

    const [replayDoc] = adapter.push.mock.calls[1] as [RdcConfig, number];
    expect(replayDoc.resources?.machines).toEqual({ 'm-b': { ip: '10.0.0.200', user: 'root' } });
  });

  it('gives up after 3 conflicting attempts with the retry-exhausted error', async () => {
    const adapter = createAdapter();
    adapter.push.mockRejectedValue(new RemoteVersionConflictError('Version conflict'));
    adapter.pull.mockResolvedValue({
      config: structuredClone(baseConfig),
      version: 9,
      sdkEpoch: 1,
    });
    const state = loadState(adapter);

    await expect(state.setMachines({ m9: { ip: '10.0.0.9', user: 'root' } })).rejects.toThrow(
      /still conflicting/
    );

    // Loop shape: 3 pushes, 2 re-pulls (no pull after the final attempt), each re-pull written to
    // the cache as an observation of the server copy; no push result is.
    expect(adapter.push).toHaveBeenCalledTimes(3);
    expect(adapter.pull).toHaveBeenCalledTimes(2);
    expect(mockConfigFileStorage.updateCache).toHaveBeenCalledTimes(2);
  });

  it('fails closed when the server is unreachable: no cache write, no local write', async () => {
    const adapter = createAdapter();
    adapter.push.mockRejectedValue(new RemoteUnreachableError(API_URL, { code: 'ECONNREFUSED' }));
    const state = loadState(adapter);

    const err = await state.setMachines({ m9: { ip: '10.0.0.9', user: 'root' } }).then(
      () => null,
      (e: unknown) => e as Error
    );

    expect(err?.message).toContain(CONFIG_NAME);
    expect(err?.message).toContain(API_URL);
    expect(adapter.pull).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.updateCache).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.update).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('a no-op write fails closed when the server cannot confirm the version: no push, no cache write', async () => {
    const adapter = createAdapter();
    adapter.pull.mockRejectedValue(new RemoteUnreachableError(API_URL, { code: 'ECONNREFUSED' }));
    const state = loadState(adapter);

    await expect(state.setMachines({ m1: { ip: '10.0.0.1', user: 'root' } })).rejects.toThrow(
      /NOT saved/
    );
    expect(adapter.pull).toHaveBeenCalledTimes(1);
    expect(adapter.push).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.updateCache).not.toHaveBeenCalled();
  });

  it('fails closed when the replay re-pull hits an unreachable server', async () => {
    const adapter = createAdapter();
    adapter.push.mockRejectedValue(new RemoteVersionConflictError('Version conflict'));
    adapter.pull.mockRejectedValue(new RemoteUnreachableError(API_URL, { code: 'ETIMEDOUT' }));
    const state = loadState(adapter);

    await expect(state.setMachines({ m9: { ip: '10.0.0.9', user: 'root' } })).rejects.toThrow(
      /NOT saved/
    );
    expect(mockConfigFileStorage.updateCache).not.toHaveBeenCalled();
  });

  describe('an entry is the only place of a disk key', () => {
    const OLD = '11111111-1111-4111-8111-aaaaaaaaaaaa';
    const NEW = '11111111-1111-4111-8111-bbbbbbbbbbbb';
    const guidsOf = (doc: RdcConfig) =>
      Object.entries(doc.resources?.repositories ?? {}).flatMap(([name, family]) =>
        Object.entries(family.tags).map(([tag, r]) => `${name}:${tag} ${r.repositoryGuid}`)
      );

    it('a record written under another key goes there, and not back under the tag it was read with', async () => {
      const adapter = createAdapter();
      adapter.push.mockResolvedValue({ version: 5 });
      const state = loadState(adapter);
      const repos = state.getRepositories();
      expect(repos['r-old:latest'].tag).toBe('latest');
      repos['r-old:kept'] = repos['r-old:latest'];
      await state.setRepositories(repos);
      const [doc] = adapter.push.mock.calls[0] as [RdcConfig];
      expect(guidsOf(doc)).toEqual([`r-old:latest ${OLD}`, `r-old:kept ${OLD}`]);
    });

    it('no push takes a name over from another repository', async () => {
      const adapter = createAdapter();
      const config = structuredClone(baseConfig);
      adapter.pull.mockResolvedValue({ config, version: 4, sdkEpoch: 1 });
      const state = loadState(adapter);
      const repos = state.getRepositories();
      repos['r-old:latest'] = { repositoryGuid: NEW };
      await expect(state.setRepositories(repos)).rejects.toThrow('"r-old:latest" is the entry of');
      expect(adapter.push).not.toHaveBeenCalled();
      expect(adapter.pull).toHaveBeenCalledTimes(1);
      expect(state.getRepositories()['r-old:latest'].repositoryGuid).toBe(OLD);
    });

    it.each([
      ['removed', {}],
      ['moved', { moved: { grand: 'latest', tags: { latest: { repositoryGuid: OLD } } } }],
    ])(
      'a name that another device has %s since is free: the server decides, not the copy here',
      async (_what, repositories) => {
        const adapter = createAdapter();
        const config = structuredClone(baseConfig);
        config.resources = { ...config.resources, repositories } as RdcConfig['resources'];
        adapter.pull.mockResolvedValue({ config, version: 5, sdkEpoch: 1 });
        adapter.push.mockResolvedValue({ version: 6 });
        const state = loadState(adapter);
        const repos = state.getRepositories();
        repos['r-old:latest'] = { repositoryGuid: NEW };
        await state.setRepositories(repos);
        expect(adapter.pull).toHaveBeenCalledTimes(1);
        const [doc, version] = adapter.push.mock.calls[0] as [RdcConfig, number];
        expect(version).toBe(5);
        expect(guidsOf(doc)).toContain(`r-old:latest ${NEW}`);
        expect(guidsOf(doc)).toHaveLength(1 + Object.keys(repositories).length);
      }
    );

    /** The server's copy with an app of another device in it, and `more` on top. */
    const withMail = (more: object = {}, machines?: object) => {
      const config = structuredClone(baseConfig);
      const mail = { grand: 'latest', tags: { latest: { repositoryGuid: MAIL } } };
      Object.assign(config.resources?.repositories ?? {}, { mail, ...more });
      if (machines) Object.assign(config.resources?.machines ?? {}, machines);
      return config;
    };

    it('a second look at the server takes no entry of another device away', async () => {
      const adapter = createAdapter();
      const theirs = { grand: 'latest', tags: { latest: { repositoryGuid: OLD_BLOG } } };
      adapter.pull
        .mockResolvedValueOnce({ config: withMail({ blog: theirs }), version: 5, sdkEpoch: 1 })
        .mockResolvedValue({ config: withMail(), version: 6, sdkEpoch: 1 });
      adapter.push
        .mockRejectedValueOnce(new RemoteVersionConflictError('Version conflict: current is 5'))
        .mockResolvedValue({ version: 7 });
      const state = loadState(adapter);
      const repos = state.getRepositories();
      repos['blog:latest'] = { repositoryGuid: NEW };
      // The name was taken at the first look and is free at the second one.
      await state.setRepositories(repos);
      const doc = adapter.push.mock.calls.at(-1)?.[0] as RdcConfig;
      expect(guidsOf(doc)).toContain(`mail:latest ${MAIL}`);
      expect(guidsOf(doc)).toContain(`blog:latest ${NEW}`);
    });

    it('nor does the next write after a merge that failed for another reason', async () => {
      const { outputService } = await import('../core/output.js');
      const adapter = createAdapter();
      const theirs = withMail({}, { m1: { ip: '10.0.0.7', user: 'root' } });
      adapter.pull.mockResolvedValue({ config: theirs, version: 5, sdkEpoch: 1 });
      adapter.push
        .mockRejectedValueOnce(new RemoteVersionConflictError('Version conflict: current is 5'))
        .mockResolvedValue({ version: 6 });
      const state = loadState(adapter);
      // Both sides have changed the address, and saying so fails.
      vi.spyOn(outputService, 'warn').mockImplementationOnce(() => {
        throw new Error('write EPIPE');
      });
      await expect(state.setMachines({ m1: { ip: '10.0.0.9', user: 'root' } })).rejects.toThrow(
        'EPIPE'
      );
      await state.setDeletedRepositories([]);
      await state.setMachines({ ...state.getMachines(), m2: { ip: '10.0.0.2', user: 'root' } });
      const doc = adapter.push.mock.calls.at(-1)?.[0] as RdcConfig;
      expect(guidsOf(doc)).toContain(`mail:latest ${MAIL}`);
      expect(doc.resources?.machines?.m1).toMatchObject({ ip: '10.0.0.7' });
    });

    it('a taken name is said also when the copy here cannot be read then, and its edit is gone', async () => {
      const adapter = createAdapter();
      adapter.pull.mockResolvedValue({ config: withMail(), version: 5, sdkEpoch: 1 });
      adapter.push.mockResolvedValue({ version: 6 });
      const state = loadState(adapter);
      const repos = state.getRepositories();
      repos['r-old:latest'] = { repositoryGuid: NEW };
      const unreadable = new Error('EACCES: permission denied');
      const read = mockConfigFileStorage.loadDecrypted.getMockImplementation();
      let reads = 0;
      mockConfigFileStorage.loadDecrypted.mockImplementation((name: string) => {
        reads += 1;
        // Read before the push, and once more after the server's copy has refused the name too.
        return reads === 2 ? Promise.reject(unreadable) : read?.(name);
      });
      const refused = state.setRepositories(repos);
      await expect(refused).rejects.toThrow('"r-old:latest" is the entry of');
      await expect(refused).rejects.toMatchObject({ cause: unreadable });
      expect(reads).toBe(2);
      // Both are the copy of the server: the next write brings neither the refused edit nor a loss of what is new there.
      expect(state.getRepositories()['r-old:latest'].repositoryGuid).toBe(OLD);
      await state.setMachines({ ...state.getMachines(), m2: { ip: '10.0.0.2', user: 'root' } });
      const doc = adapter.push.mock.calls.at(-1)?.[0] as RdcConfig;
      expect(guidsOf(doc).sort()).toEqual([`mail:latest ${MAIL}`, `r-old:latest ${OLD}`]);
    });

    describe('an app that another device has deleted and made again under its name', () => {
      const entry = (repositoryGuid: string, credential: string, more: object = {}) => ({
        repositoryGuid,
        credential,
        ...more,
      });
      const withApp = (tags: object, more: object = {}) => {
        const config = structuredClone(baseConfig);
        const repositories = { 'r-old': { grand: 'latest', tags }, ...more };
        return { ...config, resources: { ...config.resources, repositories } } as RdcConfig;
      };
      const READ = withApp({ latest: entry(OLD, 'KEY-1') });
      const REMADE = withApp({ latest: entry(NEW, 'KEY-NEW') });

      /** This device read `READ`; the server has `theirs` by the time it saves. */
      function saving(theirs: RdcConfig) {
        const adapter = createAdapter();
        adapter.push
          .mockRejectedValueOnce(new RemoteVersionConflictError('Version conflict: current is 5'))
          .mockResolvedValue({ version: 6 });
        adapter.pull.mockResolvedValue({
          config: structuredClone(theirs),
          version: 5,
          sdkEpoch: 1,
        });
        let disk = structuredClone(READ);
        mockConfigFileStorage.loadDecrypted.mockImplementation(() =>
          Promise.resolve(structuredClone(disk))
        );
        mockConfigFileStorage.updateCache.mockImplementation(
          (_name: string, updater: (c: RdcConfig) => RdcConfig) => {
            disk = updater(structuredClone(disk));
            return Promise.resolve(disk);
          }
        );
        const state = RemoteResourceState.load(
          structuredClone(READ),
          CONFIG_NAME,
          adapter as unknown as RemoteConfigAdapter,
          4,
          1
        );
        const pushed = () => adapter.push.mock.calls.at(-1)?.[0] as RdcConfig;
        return { state, adapter, pushed, repos: state.getRepositories() };
      }
      const keysOf = (doc: RdcConfig) =>
        Object.values(doc.resources?.repositories ?? {}).flatMap((family) =>
          Object.values(family.tags).map((tag) => tag.credential)
        );
      const record = { ...entry(OLD, 'KEY-1'), name: 'r-old', tag: 'latest', deletedAt: 'now' };

      it('keeps its new entry when the old one is removed late', async () => {
        const theirs = withApp({ latest: entry(NEW, 'KEY-NEW') }, { mail: mails() });
        const { state, adapter } = saving(theirs);
        await state.setRepositories({});
        // Nothing is left to remove, so the settings stay as the other device wrote them.
        expect(adapter.push).toHaveBeenCalledTimes(1);
        const guids = Object.values(state.getRepositories()).map((one) => one.repositoryGuid);
        expect(guids).toEqual([NEW, MAIL]);
      });

      it('keeps its new entry when the old one is archived late, and archives the old one', async () => {
        const { state, pushed } = saving(REMADE);
        await state.setRepositoriesAndArchive({}, [record as never]);
        expect(guidsOf(pushed())).toEqual([`r-old:latest ${NEW}`]);
        expect(keysOf(pushed())).toEqual(['KEY-NEW']);
        expect(pushed().resources?.deletedRepositories).toMatchObject([{ credential: 'KEY-1' }]);
      });

      it('refuses to remove an entry that has another key now', async () => {
        const { state, adapter } = saving(withApp({ latest: entry(OLD, 'KEY-NEW') }));
        await expect(state.setRepositories({})).rejects.toThrow('"r-old:latest"');
        expect(adapter.push).toHaveBeenCalledTimes(1);
      });

      it.each([
        ['made again', REMADE],
        ['deleted', { ...baseConfig, resources: { repositories: {} } } as RdcConfig],
      ])(
        'gets no note of the old one, whether it was %s, and the command says so',
        async (_w, theirs) => {
          const { outputService } = await import('../core/output.js');
          const warned = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
          const { state, adapter, repos } = saving(theirs);
          repos['r-old:latest'] = { ...repos['r-old:latest'], networkId: 77 };
          await state.setRepositories(repos);
          expect(warned.mock.calls.flat()).toContainEqual(expect.stringContaining('r-old:latest'));
          // Nothing else was in the write, so nothing is pushed on the server's copy.
          expect(adapter.push).toHaveBeenCalledTimes(1);
          expect(Object.values(state.getRepositories()).some((one) => one.networkId)).toBe(false);
          warned.mockRestore();
        }
      );

      it('has the note follow the old one to the name it has now', async () => {
        const theirs = withApp({ latest: entry(NEW, 'KEY-NEW'), old: entry(OLD, 'KEY-1') });
        const { state, pushed, repos } = saving(theirs);
        repos['r-old:latest'] = { ...repos['r-old:latest'], networkId: 77 };
        await state.setRepositories(repos);
        expect(pushed().state?.repos).toEqual({ 'r-old': { old: { networkId: 77 } } });
      });

      it('is not brought back by a rename', async () => {
        const { state, adapter, repos } = saving(REMADE);
        await expect(
          state.setRepositories({ 'r-new:latest': repos['r-old:latest'] })
        ).rejects.toThrow('"r-new:latest"');
        expect(adapter.push).toHaveBeenCalledTimes(1);
      });

      it('leaves a removal and a rename alone when it is still the same app (control)', async () => {
        const same = withApp({ latest: entry(OLD, 'KEY-1'), copy: entry(NEW, 'KEY-1') });
        const removes = saving(same);
        await removes.state.setRepositories({});
        expect(guidsOf(removes.pushed())).toEqual([`r-old:copy ${NEW}`]);
        const renames = saving(same);
        await renames.state.setRepositories({ 'r-new:latest': renames.repos['r-old:latest'] });
        expect(guidsOf(renames.pushed()).sort()).toEqual([
          `r-new:latest ${OLD}`,
          `r-old:copy ${NEW}`,
        ]);
      });
    });

    it('nor does the replay, when another device has given the same name first', async () => {
      const adapter = createAdapter();
      adapter.push.mockRejectedValue(
        new RemoteVersionConflictError('Version conflict: current is 5')
      );
      const theirs = structuredClone(baseConfig);
      const theirApp = { grand: 'latest', tags: { latest: { repositoryGuid: OLD_BLOG } } };
      Object.assign(theirs.resources?.repositories ?? {}, { blog: theirApp });
      adapter.pull.mockResolvedValue({ config: theirs, version: 5, sdkEpoch: 1 });
      const state = loadState(adapter);
      const repos = state.getRepositories();
      repos['blog:latest'] = { repositoryGuid: NEW };
      await expect(state.setRepositories(repos)).rejects.toThrow(
        /"blog:latest" while this one ran.*"blog:latest" is new/s
      );
      expect(adapter.push).toHaveBeenCalledTimes(1);
    });
  });
});

const MAIL = '55555555-5555-4555-8555-555555555555';
const mails = () => ({ grand: 'latest', tags: { latest: { repositoryGuid: MAIL } } });
const OLD_BLOG = '11111111-1111-4111-8111-cccccccccccc';
