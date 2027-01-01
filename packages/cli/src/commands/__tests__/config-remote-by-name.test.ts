/**
 * `rdc vault enable --name` (PLAN-config-modes D6): the store's configs are listed, their labels
 * opened under the CEK, and the one whose normalised name matches is attached to with no prompt.
 * With no match a config labelled with the name is created, and a name another config holds
 * (409 `config_name_taken`) exits non-zero naming that config's id.
 */

import { generateAesKey, sealConfigLabel } from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockConfigFileStorage, mockAdapterInstance, MockRemoteConfigAdapter, mockAskConfirm } =
  vi.hoisted(() => {
    const mockAdapterInstance = {
      pull: vi.fn(),
      push: vi.fn(),
      testConnection: vi.fn(),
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
        updateCache: vi.fn(),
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

import {
  RemoteConfigExistsForTeamError,
  RemoteConfigNameTakenError,
  RemoteVersionConflictError,
} from '../../adapters/remote-config-adapter.js';
import { classifyFetchError } from '../../adapters/remote-config-errors.js';
import { ConfigServerError } from '../../services/config/config-server-client.js';
import { outputService } from '../../services/core/output.js';
import type { RdcConfig } from '../../types/index.js';
import { finalizeEnable, type PendingRemoteConfig } from '../config-remote-enable.js';

const CONFIG_NAME = 'by-name';
const LOCAL_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const STORE_ID = '11111111-1111-4111-8111-111111111111';
const PROD_ID = '55555555-5555-4555-8555-555555555555';
const OTHER_ID = '66666666-6666-4666-8666-666666666666';

const localConfig = {
  schemaVersion: 3,
  id: LOCAL_ID,
  version: 4,
  encryption: { mode: 'plaintext' },
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } } },
} as unknown as RdcConfig;

const storeCopy = {
  schemaVersion: 3,
  id: PROD_ID,
  version: 7,
  resources: { machines: { m1: { ip: '10.0.0.1', user: 'root' } } },
} as unknown as RdcConfig;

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

async function entry(configId: string, name: string | null) {
  return {
    configId,
    version: 7,
    lastModified: 'x',
    teamId: null,
    ...(name === null
      ? {}
      : { labelSealed: await sealConfigLabel(cek, { storeId: STORE_ID, configId }, name) }),
  };
}

describe('rdc vault enable --name', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    delete process.env.REDIACC_YES;
    cek = await generateAesKey();
    ttyDescriptor = Object.getOwnPropertyDescriptor(process.stdin, 'isTTY');
    mockAdapterInstance.unwrapCek.mockResolvedValue(cek);
    mockConfigFileStorage.loadDecrypted.mockResolvedValue(structuredClone(localConfig));
    mockConfigFileStorage.save.mockResolvedValue(undefined);
    mockConfigFileStorage.getConfigPath.mockReturnValue(`/tmp/${CONFIG_NAME}.json`);
  });

  afterEach(() => {
    if (ttyDescriptor) Object.defineProperty(process.stdin, 'isTTY', ttyDescriptor);
    else delete (process.stdin as { isTTY?: boolean }).isTTY;
  });

  it('an existing label attaches with no prompt, whatever its case and spacing', async () => {
    setTty(true);
    mockAdapterInstance.listConfigs.mockResolvedValue([
      await entry(OTHER_ID, 'staging'),
      await entry(PROD_ID, 'Prod  EU'),
    ]);
    mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });

    await finalizeEnable(pending, CONFIG_NAME, { name: 'prod eu', force: true });

    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
    const saved = mockConfigFileStorage.save.mock.calls[0]?.[0] as RdcConfig;
    expect(saved.id).toBe(PROD_ID);
    expect(saved.remote).toMatchObject({ configId: PROD_ID });
  });

  it('a new name creates the config and labels it', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(OTHER_ID, 'staging')]);
    mockAdapterInstance.pull.mockResolvedValue({
      config: structuredClone(storeCopy),
      version: 1,
      sdkEpoch: 1,
    });
    mockAdapterInstance.push.mockResolvedValue({ version: 1 });

    await finalizeEnable(pending, CONFIG_NAME, { name: 'prod' });

    expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
    expect(mockAdapterInstance.push.mock.calls[0]?.[1]).toBe(0);
    expect(mockAdapterInstance.push.mock.calls[0]?.[2]).toMatchObject({ labelName: 'prod' });
    expect(mockAskConfirm).not.toHaveBeenCalled();
    expect(mockConfigFileStorage.save).toHaveBeenCalledTimes(1);
  });

  it('a taken name exits non-zero naming the other id and writes nothing', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([]);
    mockAdapterInstance.push.mockRejectedValue(
      new RemoteConfigNameTakenError(OTHER_ID, 'Another config of this team already uses that name')
    );

    const run = finalizeEnable(pending, CONFIG_NAME, { name: 'prod' });
    await expect(run).rejects.toThrow(OTHER_ID);
    await expect(run).rejects.toThrow(`--config-id ${OTHER_ID}`);
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('--name labels the unlabelled entry the local id already names', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(LOCAL_ID, null)]);
    mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });
    mockAdapterInstance.push.mockResolvedValue({ version: 8 });

    await finalizeEnable(pending, CONFIG_NAME, { name: 'prod', force: true });

    expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
    expect(mockAdapterInstance.push.mock.calls[0]?.[1]).toBe(7);
    expect(mockAdapterInstance.push.mock.calls[0]?.[2]).toMatchObject({ labelName: 'prod' });
  });

  it('control: no --name leaves the entry the local id names unlabelled', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(LOCAL_ID, null)]);
    mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });

    await finalizeEnable(pending, CONFIG_NAME, { force: true });

    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
  });

  it('--name labels the entry a one-per-team conflict attaches to', async () => {
    setTty(true);
    mockAskConfirm.mockResolvedValue(true);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(OTHER_ID, 'staging')]);
    mockAdapterInstance.push
      .mockRejectedValueOnce(new RemoteConfigExistsForTeamError(PROD_ID, 'team has one'))
      .mockResolvedValue({ version: 8 });
    mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });

    await finalizeEnable(pending, CONFIG_NAME, { name: 'prod', force: true });

    expect(mockAdapterInstance.push).toHaveBeenCalledTimes(2);
    expect(mockAdapterInstance.push.mock.calls[1]?.[1]).toBe(7);
    expect(mockAdapterInstance.push.mock.calls[1]?.[2]).toMatchObject({ labelName: 'prod' });
  });

  it('a taken name on that labelling push names the other config', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(LOCAL_ID, null)]);
    mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });
    mockAdapterInstance.push.mockRejectedValue(new RemoteConfigNameTakenError(OTHER_ID, 'taken'));

    await expect(finalizeEnable(pending, CONFIG_NAME, { name: 'prod' })).rejects.toThrow(OTHER_ID);
    expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
  });

  it('--config-id keeps precedence over --name', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([await entry(PROD_ID, 'prod')]);
    mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });

    await finalizeEnable(pending, CONFIG_NAME, { name: 'other', configId: PROD_ID, force: true });

    expect(mockAdapterInstance.unwrapCek).not.toHaveBeenCalled();
    expect(mockAdapterInstance.push).not.toHaveBeenCalled();
  });

  describe('a typed --name beside --config-id', () => {
    const typed = { name: 'prod', nameTyped: true, configId: OTHER_ID, force: true };
    const success = vi.spyOn(outputService, 'success');

    beforeEach(() => {
      setTty(false);
      success.mockReset().mockImplementation(() => undefined);
      mockAdapterInstance.pull.mockResolvedValue({ config: storeCopy, version: 7, sdkEpoch: 1 });
      mockAdapterInstance.push.mockReset().mockResolvedValue({ version: 8 });
    });

    const said = () => success.mock.calls.map((call) => String(call[0])).join('\n');

    it('names the unnamed config at its own version and says so', async () => {
      mockAdapterInstance.listConfigs.mockResolvedValue([await entry(OTHER_ID, null)]);

      await finalizeEnable(pending, CONFIG_NAME, typed);

      expect(mockAdapterInstance.push).toHaveBeenCalledTimes(1);
      expect(mockAdapterInstance.push.mock.calls[0]?.[1]).toBe(7);
      expect(mockAdapterInstance.push.mock.calls[0]?.[2]).toMatchObject({ labelName: 'prod' });
      expect(said()).toContain(OTHER_ID);
      expect(said()).toContain('"prod"');
    });

    it('refuses a name another config of the team holds, naming it, and writes nothing', async () => {
      mockAdapterInstance.listConfigs.mockResolvedValue([
        await entry(PROD_ID, 'prod'),
        await entry(OTHER_ID, null),
      ]);
      mockAdapterInstance.push.mockRejectedValue(new RemoteConfigNameTakenError(PROD_ID, 'taken'));

      await expect(finalizeEnable(pending, CONFIG_NAME, typed)).rejects.toThrow(
        `--config-id ${PROD_ID}`
      );
      expect(mockConfigFileStorage.save).not.toHaveBeenCalled();
      expect(said()).toBe('');
    });

    it('renames a config that has another name and says both names', async () => {
      mockAdapterInstance.listConfigs.mockResolvedValue([await entry(OTHER_ID, 'staging')]);

      await finalizeEnable(pending, CONFIG_NAME, typed);

      expect(mockAdapterInstance.push.mock.calls[0]?.[2]).toMatchObject({ labelName: 'prod' });
      expect(said()).toContain('"staging"');
      expect(said()).toContain('"prod"');
    });

    it('pushes nothing when the config already has the name, whatever its case', async () => {
      mockAdapterInstance.listConfigs.mockResolvedValue([await entry(OTHER_ID, 'Prod')]);

      await finalizeEnable(pending, CONFIG_NAME, typed);

      expect(mockAdapterInstance.push).not.toHaveBeenCalled();
      expect(mockConfigFileStorage.save).toHaveBeenCalledTimes(1);
      expect(said()).toContain('"Prod"');
    });

    it('refuses an unusable name before it reads the config', async () => {
      mockAdapterInstance.listConfigs.mockResolvedValue([await entry(OTHER_ID, null)]);

      await expect(
        finalizeEnable(pending, CONFIG_NAME, { ...typed, name: 'x'.repeat(65) })
      ).rejects.toThrow('not a usable config name');
      expect(mockAdapterInstance.pull).not.toHaveBeenCalled();
    });
  });

  it('control: without --name the label path never runs', async () => {
    setTty(false);
    mockAdapterInstance.listConfigs.mockResolvedValue([]);
    mockAdapterInstance.pull
      .mockRejectedValueOnce(new ConfigServerError('Config not found', 404))
      .mockResolvedValueOnce({ config: structuredClone(storeCopy), version: 1, sdkEpoch: 1 });
    mockAdapterInstance.push.mockResolvedValue({ version: 1 });

    await finalizeEnable(pending, CONFIG_NAME);

    expect(mockAdapterInstance.unwrapCek).not.toHaveBeenCalled();
    expect(mockAdapterInstance.push.mock.calls[0]?.[2]).toBeUndefined();
  });
});

describe('a 409 config_name_taken from the config server', () => {
  const remote = {
    apiUrl: 'https://account.example.com',
    storeId: STORE_ID,
    configId: LOCAL_ID,
    storageKeyId: 'sk-1',
  };

  it('maps to the typed refusal carrying the other id from the body', () => {
    const mapped = classifyFetchError(
      new ConfigServerError('taken', 409, 'config_name_taken', undefined, undefined, OTHER_ID),
      remote,
      CONFIG_NAME
    );
    expect(mapped).toBeInstanceOf(RemoteConfigNameTakenError);
    expect((mapped as RemoteConfigNameTakenError).existingConfigId).toBe(OTHER_ID);
  });

  it('control: without the code a 409 stays a version conflict', () => {
    const mapped = classifyFetchError(new ConfigServerError('taken', 409), remote, CONFIG_NAME);
    expect(mapped).toBeInstanceOf(RemoteVersionConflictError);
  });
});
