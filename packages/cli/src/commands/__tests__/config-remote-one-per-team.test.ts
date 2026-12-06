/**
 * The CLI's answer to the server's 409 `config_exists_for_team` (PLAN-config-modes D6): in `one`
 * mode a create for a team that already holds a config is refused. A TTY offers to attach to the
 * existing config, headless exits non-zero naming its id and `--config-id`, and `multiple` mode
 * creates as before.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const {
  mockConfigFileStorage,
  mockAdapterInstance,
  MockRemoteConfigAdapter,
  adapterCtorArgs,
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

import {
  RemoteConfigExistsForTeamError,
  RemoteVersionConflictError,
} from '../../adapters/remote-config-adapter.js';
import { classifyFetchError } from '../../adapters/remote-config-errors.js';
import { ConfigServerError } from '../../services/config/config-server-client.js';
import type { RdcConfig } from '../../types/index.js';
import { finalizeEnable, type PendingRemoteConfig } from '../config-remote-enable.js';

const CONFIG_NAME = 'one-per-team';
const LOCAL_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const STORE_ID = '11111111-1111-4111-8111-111111111111';
const EXISTING_ID = '55555555-5555-4555-8555-555555555555';
const TEAM_ID = '44444444-4444-4444-8444-444444444444';

const SERVER_MESSAGE = `This team already holds config "${EXISTING_ID}", and the organization allows one config per team. Attach to it with --config-id ${EXISTING_ID}, or ask an owner or admin to allow multiple configs per team.`;

const localConfig = {
  schemaVersion: 3,
  id: LOCAL_ID,
  version: 4,
  encryption: { mode: 'plaintext' },
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } } },
} as unknown as RdcConfig;

const existingCopy = {
  schemaVersion: 3,
  id: EXISTING_ID,
  version: 7,
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } } },
} as unknown as RdcConfig;

const pending: PendingRemoteConfig = {
  apiUrl: 'https://account.example.com',
  storeId: STORE_ID,
  configId: undefined,
  storageKeyId: 'rdc:pk:handoff-key',
};

function existsError(): RemoteConfigExistsForTeamError {
  return new RemoteConfigExistsForTeamError(EXISTING_ID, SERVER_MESSAGE);
}

/** A fresh store as the enable sees it: the minted pointer 404s and the list shows nothing. */
function freshStoreRefusingPush(): void {
  mockAdapterInstance.listConfigs.mockResolvedValue([]);
  mockAdapterInstance.pull.mockRejectedValueOnce(new ConfigServerError('Config not found', 404));
  mockAdapterInstance.push.mockRejectedValue(existsError());
}

let ttyDescriptor: PropertyDescriptor | undefined;
function setTty(value: boolean): void {
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });
}

describe('`rdc vault enable` against a team that already holds a config', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adapterCtorArgs.length = 0;
    delete process.env.REDIACC_YES;
    ttyDescriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    mockConfigFileStorage.loadDecrypted.mockResolvedValue(structuredClone(localConfig));
    mockConfigFileStorage.save.mockResolvedValue(undefined);
    mockConfigFileStorage.getConfigPath.mockReturnValue(`/tmp/${CONFIG_NAME}.json`);
  });

  afterEach(() => {
    if (ttyDescriptor) Object.defineProperty(process.stdin, 'isTTY', ttyDescriptor);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
  });

  it('headless: refuses, naming the existing id and --config-id, and writes nothing', async () => {
    setTty(false);
    freshStoreRefusingPush();

    const run = finalizeEnable(pending, CONFIG_NAME);
    await expect(run).rejects.toThrow(EXISTING_ID);
    await expect(run).rejects.toThrow(`--config-id ${EXISTING_ID}`);

    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('TTY: offers to attach, and attaches to the existing config on yes', async () => {
    setTty(true);
    freshStoreRefusingPush();
    mockAskConfirm.mockResolvedValue(true);
    mockAdapterInstance.listConfigs.mockResolvedValue([
      { configId: EXISTING_ID, version: 7, lastModified: 'x', teamId: TEAM_ID },
    ]);
    mockAdapterInstance.pull.mockResolvedValue({ config: existingCopy, version: 7, sdkEpoch: 1 });

    await finalizeEnable(pending, CONFIG_NAME, { force: true });

    expect(mockAskConfirm).toHaveBeenCalledTimes(1);
    expect(String(mockAskConfirm.mock.calls[0]?.[0])).toContain(EXISTING_ID);
    expect(adapterCtorArgs.at(-1)?.[0]).toMatchObject({ configId: EXISTING_ID, teamId: TEAM_ID });
    const saved = mockConfigFileStorage.save.mock.calls[0]?.[0] as RdcConfig;
    expect(saved.id).toBe(EXISTING_ID);
    expect(saved.remote).toMatchObject({ configId: EXISTING_ID, cachedVersion: 7 });
  });

  it('TTY: a no aborts naming --config-id and writes nothing', async () => {
    setTty(true);
    freshStoreRefusingPush();
    mockAskConfirm.mockResolvedValue(false);

    await expect(finalizeEnable(pending, CONFIG_NAME)).rejects.toThrow(
      `--config-id ${EXISTING_ID}`
    );
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it.each(['one', 'multiple'] as const)(
    '%s mode: the server decides whether the create is admitted',
    async (mode) => {
      setTty(false);
      // The fake server holds the mode: `one` refuses a create for a team that holds a config.
      mockAdapterInstance.pull.mockReset();
      mockAdapterInstance.push.mockReset();
      mockAdapterInstance.listConfigs.mockResolvedValue([]);
      mockAdapterInstance.pull
        .mockRejectedValueOnce(new ConfigServerError('Config not found', 404))
        .mockResolvedValueOnce({ config: structuredClone(existingCopy), version: 1, sdkEpoch: 1 });
      mockAdapterInstance.push.mockImplementation(() =>
        mode === 'one' ? Promise.reject(existsError()) : Promise.resolve({ version: 1 })
      );

      const run = finalizeEnable(pending, CONFIG_NAME);
      if (mode === 'one') {
        await expect(run).rejects.toThrow(`--config-id ${EXISTING_ID}`);
        expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
      } else {
        await run;
        expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
        expect(mockAskConfirm).not.toHaveBeenCalled();
        expect(mockConfigFileStorage.save).toHaveBeenCalledTimes(1);
      }
    }
  );

  it('TTY: a failing list on the attach path is refused, not guessed past', async () => {
    setTty(true);
    freshStoreRefusingPush();
    mockAskConfirm.mockResolvedValue(true);
    mockAdapterInstance.listConfigs.mockRejectedValue(new Error('list down'));

    await expect(finalizeEnable(pending, CONFIG_NAME)).rejects.toThrow('list down');
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('any other push failure still propagates unchanged', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([]);
    mockAdapterInstance.pull.mockRejectedValueOnce(new ConfigServerError('Config not found', 404));
    mockAdapterInstance.push.mockRejectedValue(new ConfigServerError('Forbidden', 403));

    await expect(finalizeEnable(pending, CONFIG_NAME)).rejects.toThrow('Forbidden');
  });
});

describe('a 409 from the config server', () => {
  const remote = {
    apiUrl: 'https://account.example.com',
    storeId: STORE_ID,
    configId: LOCAL_ID,
    storageKeyId: 'sk-1',
  };

  it('config_exists_for_team maps to the typed refusal carrying the existing id from the body', () => {
    const mapped = classifyFetchError(
      new ConfigServerError(
        SERVER_MESSAGE,
        409,
        'config_exists_for_team',
        undefined,
        undefined,
        EXISTING_ID
      ),
      remote,
      CONFIG_NAME
    );
    expect(mapped).toBeInstanceOf(RemoteConfigExistsForTeamError);
    expect((mapped as RemoteConfigExistsForTeamError).existingConfigId).toBe(EXISTING_ID);
  });

  it('control: an ordinary version 409 still maps to RemoteVersionConflictError', () => {
    const mapped = classifyFetchError(
      new ConfigServerError('Version conflict', 409),
      remote,
      CONFIG_NAME
    );
    expect(mapped).toBeInstanceOf(RemoteVersionConflictError);
    expect(mapped).not.toBeInstanceOf(RemoteConfigExistsForTeamError);
  });

  it('control: a message that merely quotes a config id does not map without the code', () => {
    const mapped = classifyFetchError(
      new ConfigServerError(SERVER_MESSAGE, 409),
      remote,
      CONFIG_NAME
    );
    expect(mapped).toBeInstanceOf(RemoteVersionConflictError);
  });
});
