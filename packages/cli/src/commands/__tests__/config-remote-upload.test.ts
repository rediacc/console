/**
 * A server copy that is still empty takes the config of this computer (config-remote-upload.ts). The portal makes such a
 * copy, and a person who began with the command line met it with machines of their own: the enable could only replace them
 * by nothing. One test for each condition; whatever the server copy holds, the enable asks and refuses as it always did.
 */

import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// ─── Hoisted Mocks ──────────────────────────────────────────────────────

const {
  mockConfigFileStorage,
  mockAdapterInstance,
  MockRemoteConfigAdapter,
  secureMem,
  tokenMem,
  mockAskConfirm,
} = vi.hoisted(() => {
  const mockAdapterInstance = {
    pull: vi.fn(),
    push: vi.fn(),
    testConnection: vi.fn(),
    listConfigs: vi.fn(),
  };
  const adapterCtorArgs: unknown[][] = [];
  class MockRemoteConfigAdapter {
    constructor(...args: unknown[]) {
      adapterCtorArgs.push(args);
      return mockAdapterInstance;
    }
  }
  return {
    mockConfigFileStorage: {
      list: vi.fn(() => Promise.resolve([] as string[])),
      load: vi.fn(),
      loadDecrypted: vi.fn(),
      save: vi.fn(),
      updateCache: vi.fn(),
      getConfigPath: vi.fn(),
    },
    mockAdapterInstance,
    MockRemoteConfigAdapter,
    adapterCtorArgs,
    secureMem: new Map<string, string>(),
    tokenMem: new Map<string, { token: string; wrappedCek: string }>(),
    mockAskConfirm: vi.fn(),
  };
});

// A person enables these; an agent may not where the config has a policy (agent-config-commands.test.ts).
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: mockConfigFileStorage,
}));

vi.mock('../../adapters/remote-config-adapter.js', async (importOriginal) => {
  // Keep the real error classes (finalizeEnable/instanceof checks) but stub the adapter itself.
  const original = await importOriginal<typeof import('../../adapters/remote-config-adapter.js')>();
  return { ...original, RemoteConfigAdapter: MockRemoteConfigAdapter };
});

vi.mock('../../adapters/remote-token-storage.js', () => ({
  remoteTokenStorage: {
    get: (name: string) => Promise.resolve(tokenMem.get(name) ?? null),
    recordEnrollment: () => Promise.resolve(),
    set: (name: string, data: { token: string; wrappedCek: string }) => {
      tokenMem.set(name, data);
      return Promise.resolve();
    },
    updateToken: vi.fn(),
    delete: (name: string) => {
      tokenMem.delete(name);
      return Promise.resolve();
    },
  },
}));

vi.mock('../../utils/secure-storage.js', () => ({
  getSecureStorage: () => ({
    type: 'mem',
    get: (k: string) => Promise.resolve(secureMem.get(k) ?? null),
    set: (k: string, v: string) => {
      secureMem.set(k, v);
      return Promise.resolve();
    },
    delete: (k: string) => {
      secureMem.delete(k);
      return Promise.resolve();
    },
  }),
}));

vi.mock('../../utils/prompt.js', () => ({
  askConfirm: mockAskConfirm,
  askPassword: vi.fn(),
}));

import { RemoteVersionConflictError } from '../../adapters/remote-config-errors.js';
import type { RdcConfig } from '../../types/index.js';
import { finalizeEnable, type PendingRemoteConfig } from '../config-remote-enable.js';

// ─── Fixtures ────────────────────────────────────────────────────────────

const CONFIG_NAME = 'seed-test';
const LOCAL_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const STORE_ID = '11111111-1111-4111-8111-111111111111';
const CONFIG_ID = '22222222-2222-4222-8222-222222222222';

const localConfig = {
  schemaVersion: 3,
  id: LOCAL_ID,
  version: 4,
  encryption: { mode: 'plaintext' },
  defaults: { language: 'en' },
  state: { repos: { shop: { latest: { networkId: 2 } } } },
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } } },
} as unknown as RdcConfig;

/** What the portal makes as the first config: no machine, no app, no secret. */
const emptyCopy = {
  schemaVersion: 3,
  id: CONFIG_ID,
  version: 1,
  defaults: { datastoreSize: '95%' },
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

function pendingRemote(configId?: string): PendingRemoteConfig {
  return {
    apiUrl: 'https://account.example.com',
    storeId: STORE_ID,
    configId,
    storageKeyId: 'rdc:pk:handoff-key',
  };
}

let folder = '';
let file = '';
let isTTY: boolean | undefined;

const copy = (over: object = {}, version = 1, policy: unknown = null) => ({
  config: { ...structuredClone(emptyCopy), ...over } as RdcConfig,
  version,
  sdkEpoch: 1,
  policy,
});
const listed = (over: object = {}) => [
  {
    configId: CONFIG_ID,
    version: 1,
    lastModified: '2026-12-28T00:00:00.000Z',
    teamId: null,
    hasAgentGrant: false,
    ...over,
  },
];
const backups = async () =>
  (await fs.readdir(folder)).filter((name) => name.includes('.pre-enable.'));
const enable = (
  opts: { force?: boolean; uploadLocal?: boolean } = {},
  remote = pendingRemote(CONFIG_ID)
) => finalizeEnable(remote, CONFIG_NAME, opts);
const question = () => String(mockAskConfirm.mock.calls[0]?.[0] ?? '');

beforeEach(async () => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  mockAdapterInstance.pull.mockReset().mockResolvedValue(copy());
  mockAdapterInstance.push.mockReset().mockResolvedValue({ version: 2 });
  mockAdapterInstance.listConfigs.mockReset().mockResolvedValue(listed());
  mockAskConfirm.mockReset().mockResolvedValue(true);
  folder = await fs.mkdtemp(join(tmpdir(), 'upload-local-'));
  file = join(folder, 'rediacc.json');
  await fs.writeFile(file, JSON.stringify(localConfig));
  mockConfigFileStorage.loadDecrypted.mockResolvedValue(structuredClone(localConfig));
  mockConfigFileStorage.save.mockResolvedValue(undefined);
  mockConfigFileStorage.getConfigPath.mockReturnValue(file);
  isTTY = process.stdin.isTTY;
  process.stdin.isTTY = true;
});
afterEach(async () => {
  process.stdin.isTTY = isTTY as boolean;
  vi.unstubAllEnvs();
  await fs.rm(folder, { recursive: true, force: true });
});

describe('an empty server copy', () => {
  it('takes the config of this computer, under the id and over the version it was read at', async () => {
    mockAdapterInstance.pull
      .mockResolvedValueOnce(copy({}, 4))
      .mockResolvedValueOnce(copy({}, 4))
      .mockResolvedValueOnce(copy({ resources: localConfig.resources }, 5));

    await enable();

    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    expect(question()).toMatch(
      /in your account is still empty.*1 machine.*Upload it to your account/
    );
    expect(mockAskConfirm.mock.calls[0]?.[1], 'the default answer').toBe(true);
    const [sent, version] = mockAdapterInstance.push.mock.calls[0] as [RdcConfig, number];
    expect(version).toBe(4);
    expect(sent.id).toBe(CONFIG_ID);
    expect(sent.resources?.machines).toHaveProperty('m1');
    expect(sent.state).toEqual(localConfig.state);
    expect(sent.defaults).toEqual({ datastoreSize: '95%', language: 'en' });
    const saved = mockConfigFileStorage.save.mock.calls[0][0] as RdcConfig;
    expect(saved.resources?.machines).toHaveProperty('m1');
    expect(saved.remote).toMatchObject({ configId: CONFIG_ID, cachedVersion: 5 });
  });

  it('keeps a copy of the local file before it writes to the server', async () => {
    let kept: string[] = [];
    mockAdapterInstance.push.mockImplementation(async () => {
      kept = await backups();
      return { version: 2 };
    });
    await enable();
    expect(kept).toHaveLength(1);
    expect(JSON.parse(await fs.readFile(join(folder, kept[0]), 'utf8'))).toEqual(localConfig);
    expect(await backups()).toHaveLength(1);
  });

  it('leaves both sides as they are after a no', async () => {
    mockAskConfirm.mockResolvedValue(false);
    await expect(enable()).rejects.toThrow(/nothing was changed/i);
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
    expect(await backups()).toEqual([]);
  });

  it.each(['', '1'])('asks for the option where no terminal is (REDIACC_YES=%s)', async (yes) => {
    process.stdin.isTTY = false;
    vi.stubEnv('REDIACC_YES', yes);
    await expect(enable()).rejects.toThrow(/--upload-local.*--force/);
    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('uploads without a question when the option says so', async () => {
    process.stdin.isTTY = false;
    await enable({ uploadLocal: true });
    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
  });

  it('is still taken over the local content with --force', async () => {
    await enable({ force: true });
    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
    const saved = mockConfigFileStorage.save.mock.calls[0][0] as RdcConfig;
    expect(saved.resources?.machines ?? {}).toEqual({});
  });
});

describe('a second computer that writes in between', () => {
  it('is noticed by the read right before the write', async () => {
    mockAdapterInstance.pull
      .mockResolvedValueOnce(copy())
      .mockResolvedValue(
        copy({ resources: { machines: { other: { ip: '10.0.0.7', user: 'a' } } } }, 2)
      );
    await expect(enable()).rejects.toThrow(/changed in the meantime/i);
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('is noticed by the server, which holds another version than the one named', async () => {
    mockAdapterInstance.push.mockRejectedValue(
      new RemoteVersionConflictError('version 2 is current')
    );
    await expect(enable()).rejects.toThrow(/changed in the meantime/i);
    expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
    expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual(localConfig);
  });

  it('is noticed when it connects an agent', async () => {
    mockAdapterInstance.listConfigs
      .mockResolvedValueOnce(listed())
      .mockResolvedValue(listed({ hasAgentGrant: true }));
    await expect(enable()).rejects.toThrow(/changed in the meantime/i);
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
  });
});

describe('a server copy that holds anything', () => {
  const cases: [string, () => void, PendingRemoteConfig?][] = [
    ['a machine', () => held({ resources: { machines: { srv: { ip: '10.0.0.9', user: 'u' } } } })],
    [
      'an app',
      () => held({ resources: { repositories: { shop: { grand: 'latest', tags: {} } } } }),
    ],
    ['a credential', () => held({ credentials: { ssh: { privateKey: 'k' } } })],
    [
      'the runtime of an app',
      () => held({ state: { repos: { shop: { latest: { networkId: 2 } } } } }),
    ],
    ['a section this version does not know', () => held({ future: { a: 1 } })],
    [
      'a policy record',
      () =>
        mockAdapterInstance.pull.mockResolvedValue(
          copy({}, 1, { version: 1, cekGeneration: 1, blob: 'b' })
        ),
    ],
    [
      'a server that names no policy',
      () => mockAdapterInstance.pull.mockResolvedValue({ ...copy(), policy: undefined }),
    ],
    [
      'an agent grant',
      () => mockAdapterInstance.listConfigs.mockResolvedValue(listed({ hasAgentGrant: true })),
    ],
    [
      'a server that names no agent grants',
      () => mockAdapterInstance.listConfigs.mockResolvedValue(listed({ hasAgentGrant: undefined })),
    ],
    [
      'a team',
      () => {},
      { ...pendingRemote(CONFIG_ID), teamId: '33333333-3333-4333-8333-333333333333' },
    ],
  ];
  function held(over: object) {
    mockAdapterInstance.pull.mockResolvedValue(copy(over));
  }

  it.each(cases)('%s: the enable asks as it always did', async (_name, arrange, remote) => {
    arrange();
    await enable({}, remote);
    expect(question()).toMatch(/will be replaced by the config in your account/);
    expect(mockAskConfirm.mock.calls[0]?.[1]).toBe(false);
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
  });

  it.each(cases)('%s: the option is refused', async (_name, arrange, remote) => {
    arrange();
    await expect(enable({ uploadLocal: true }, remote)).rejects.toThrow(/still empty/);
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });
});
