/**
 * A second `rdc vault enable` against a store holding one labelled config (PLAN-config-modes LV1).
 * The handoff names no config, so `--name` decides: `one` mode refuses (headless) or asks (TTY),
 * `multiple` mode creates a second config, and attaching never renames an already named config.
 */

import { generateAesKey, sealConfigLabel } from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockConfigFileStorage, mockAdapterInstance, MockRemoteConfigAdapter, mockAskConfirm } =
  vi.hoisted(() => {
    const mockAdapterInstance = {
      pull: vi.fn(),
      push: vi.fn(),
      listConfigs: vi.fn(),
      unwrapCek: vi.fn(),
    };
    class MockRemoteConfigAdapter {
      constructor() {
        return mockAdapterInstance;
      }
    }
    return {
      mockConfigFileStorage: {
        list: vi.fn(() => Promise.resolve([] as string[])),
        load: vi.fn(),
        loadDecrypted: vi.fn(),
        save: vi.fn(),
        getConfigPath: vi.fn(),
      },
      mockAdapterInstance,
      MockRemoteConfigAdapter,
      mockAskConfirm: vi.fn(),
    };
  });

vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: mockConfigFileStorage,
}));

vi.mock('../../adapters/remote-config-adapter.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../adapters/remote-config-adapter.js')>();
  return { ...original, RemoteConfigAdapter: MockRemoteConfigAdapter };
});

vi.mock('../../adapters/remote-token-storage.js', () => ({
  remoteTokenStorage: { get: vi.fn(), set: vi.fn(), delete: vi.fn(), updateToken: vi.fn() },
}));

vi.mock('../../utils/secure-storage.js', () => ({
  getSecureStorage: () => ({ type: 'mem', get: vi.fn(), set: vi.fn(), delete: vi.fn() }),
}));

vi.mock('../../utils/prompt.js', () => ({
  askConfirm: mockAskConfirm,
  askChoice: vi.fn(),
  askPassword: vi.fn(),
}));

import { RemoteConfigExistsForTeamError } from '../../adapters/remote-config-adapter.js';
import type { RdcConfig } from '../../types/index.js';
import { finalizeEnable, type PendingRemoteConfig } from '../config-remote-enable.js';

const LOCAL_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const STORE_ID = '11111111-1111-4111-8111-111111111111';
const FIRST_ID = '55555555-5555-4555-8555-555555555555';

const localConfig = {
  schemaVersion: 3,
  id: LOCAL_ID,
  version: 4,
  encryption: { mode: 'plaintext' },
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } } },
} as unknown as RdcConfig;

const storeCopy = { ...localConfig, id: FIRST_ID, version: 7 } as unknown as RdcConfig;

const pending: PendingRemoteConfig = {
  apiUrl: 'https://account.example.com',
  storeId: STORE_ID,
  configId: undefined,
  storageKeyId: 'rdc:pk:handoff-key',
};

let cek: CryptoKey;
let ttyDescriptor: PropertyDescriptor | undefined;
function setTty(value: boolean): void {
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });
}

async function entry(configId: string, name: string) {
  return {
    configId,
    version: 7,
    lastModified: 'x',
    teamId: null,
    labelSealed: await sealConfigLabel(cek, { storeId: STORE_ID, configId }, name),
  };
}

/** `one` mode: the seeding push is refused, naming the config the team already holds. */
function onePerTeam(existingId: string): void {
  mockAdapterInstance.push.mockRejectedValue(
    new RemoteConfigExistsForTeamError(existingId, 'exists')
  );
}

describe('a second `rdc vault enable --name second`', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    delete process.env.REDIACC_YES;
    cek = await generateAesKey();
    ttyDescriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    mockAdapterInstance.unwrapCek.mockResolvedValue(cek);
    mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });
    mockConfigFileStorage.loadDecrypted.mockResolvedValue(structuredClone(localConfig));
    mockConfigFileStorage.save.mockResolvedValue(undefined);
    mockConfigFileStorage.getConfigPath.mockReturnValue('/tmp/second.json');
  });

  afterEach(() => {
    if (ttyDescriptor) Object.defineProperty(process.stdin, 'isTTY', ttyDescriptor);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
  });

  it('one mode, headless: refuses naming the existing config and writes nothing', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(FIRST_ID, 'first')]);
    onePerTeam(FIRST_ID);

    await expect(finalizeEnable(pending, 'second', { name: 'second' })).rejects.toThrow(FIRST_ID);
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('one mode, TTY: attaches on the prompt and keeps the name the config has', async () => {
    setTty(true);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(FIRST_ID, 'first')]);
    onePerTeam(FIRST_ID);
    mockAskConfirm.mockResolvedValue(true);

    await finalizeEnable(pending, 'second', { name: 'second', force: true });

    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    // The refused seed is the only push: no rename of the attached config.
    expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
    const saved = mockConfigFileStorage.save.mock.calls[0]?.[0] as RdcConfig;
    expect(saved.remote).toMatchObject({ configId: FIRST_ID });
  });

  it('multiple mode: creates a second config with that name', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(FIRST_ID, 'first')]);
    mockAdapterInstance.push.mockResolvedValue({ version: 1 });

    await finalizeEnable(pending, 'second', { name: 'second' });

    expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
    expect(mockAdapterInstance.push.mock.calls[0]?.[1]).toBe(0);
    expect(mockAdapterInstance.push.mock.calls[0]?.[2]).toMatchObject({ labelName: 'second' });
  });

  it('a named config under the local id is attached to without renaming it', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(LOCAL_ID, 'Production')]);

    await finalizeEnable(pending, 'rediacc', { name: 'rediacc', force: true });

    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).toHaveBeenCalledTimes(1);
  });
});
