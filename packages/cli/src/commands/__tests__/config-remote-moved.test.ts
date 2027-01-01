/**
 * The CLI's answer to the server's 409 `config_moved` (PLAN-config-modes D6, box I9): after team
 * isolation moves a config into a team store, the old store refuses its pull and push. A device
 * that holds a slot in the new store has its pointer re-pointed to it; a device that holds none
 * is never re-pointed, and the error names the one `rdc vault enable` line that enrols it.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockConfigServerFetch, mockUpdate } = vi.hoisted(() => ({
  mockConfigServerFetch: vi.fn(),
  mockUpdate: vi.fn(),
}));

vi.mock('../../services/config/config-server-client.js', () => ({
  configServerFetch: mockConfigServerFetch,
  ConfigServerError: class ConfigServerError extends Error {
    status: number;
    code?: string;
    moved?: unknown;
    constructor(
      message: string,
      status: number,
      code?: string,
      _token?: string,
      _paths?: string[],
      _existing?: string,
      _head?: unknown,
      moved?: unknown
    ) {
      super(message);
      this.name = 'ConfigServerError';
      this.status = status;
      this.code = code;
      this.moved = moved;
    }
  },
}));

vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: { update: mockUpdate },
}));

import {
  RemoteConfigAdapter,
  RemoteConfigMovedError,
} from '../../adapters/remote-config-adapter.js';
import type { RemoteTokenStorage, TokenLease } from '../../adapters/remote-token-storage.js';
import { ConfigServerError } from '../../services/config/config-server-client.js';
import type { RdcConfig, RemoteConfig } from '../../types/index.js';

const REMOTE: RemoteConfig = {
  apiUrl: 'https://account.example.com',
  storeId: 'org-store',
  configId: 'config-1',
  teamId: 'team-1',
  storageKeyId: 'key-1',
};

function tokenStorage() {
  return {
    withLease: <T>(_name: string, fn: (lease: TokenLease) => Promise<T>) =>
      fn({
        data: { token: 'rct_live', wrappedCek: 'wrapped' },
        token: 'rct_live',
        sync: undefined,
        update: () => Promise.resolve(),
        recordSync: () => Promise.resolve(),
      } as unknown as TokenLease),
  };
}

function moved(slot: boolean, teamId = 'team-1') {
  return new (ConfigServerError as unknown as new (...a: unknown[]) => Error)(
    'Config moved',
    409,
    'config_moved',
    undefined,
    undefined,
    undefined,
    undefined,
    { storeId: 'team-store', configId: 'config-1', teamId, slot }
  );
}

function adapter(): RemoteConfigAdapter {
  return new RemoteConfigAdapter(
    { ...REMOTE },
    'cfg',
    tokenStorage() as unknown as RemoteTokenStorage,
    {
      type: 'mock',
      get: vi.fn(),
      set: vi.fn(),
      delete: vi.fn(),
    }
  );
}

/** The config the pointer update was applied to, as the updater returned it. */
function updated(config: Partial<RdcConfig> = { remote: { ...REMOTE } } as RdcConfig): RdcConfig {
  const updater = mockUpdate.mock.calls[0][1] as (config: RdcConfig) => RdcConfig;
  return updater(config as RdcConfig);
}

describe('config_moved', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockUpdate.mockImplementation((_name: string, fn: (c: RdcConfig) => RdcConfig) =>
      Promise.resolve(fn({ remote: { ...REMOTE } } as unknown as RdcConfig))
    );
  });

  it('a device holding a slot in the new store is re-pointed to it on pull', async () => {
    mockConfigServerFetch.mockRejectedValue(moved(true));
    const error = await adapter()
      .pull()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemoteConfigMovedError);
    expect((error as RemoteConfigMovedError).repointed).toBe(true);
    expect(mockUpdate).toHaveBeenCalledTimes(1);
    expect(mockUpdate.mock.calls[0][0]).toBe('cfg');
    expect(updated().remote).toMatchObject({ storeId: 'team-store', teamId: 'team-1' });
  });

  it('the moved teamId, not the old one, is written to the pointer', async () => {
    mockConfigServerFetch.mockRejectedValue(moved(true, 'team-2'));
    await adapter()
      .pull()
      .catch(() => undefined);
    expect(updated().remote).toMatchObject({ storeId: 'team-store', teamId: 'team-2' });
  });

  it('a failing pointer write still surfaces the moved error, as an enrol line', async () => {
    mockConfigServerFetch.mockRejectedValue(moved(true));
    mockUpdate.mockRejectedValue(new Error('EACCES: write failed'));
    const error = await adapter()
      .pull()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemoteConfigMovedError);
    expect((error as RemoteConfigMovedError).repointed).toBe(false);
    expect((error as Error).message).toContain('rdc --config cfg vault enable');
  });

  it('a config without a remote block is not reported as re-pointed', async () => {
    mockConfigServerFetch.mockRejectedValue(moved(true));
    mockUpdate.mockImplementation((_name: string, fn: (c: RdcConfig) => RdcConfig) =>
      Promise.resolve(fn({} as RdcConfig))
    );
    const error = await adapter()
      .pull()
      .catch((e: unknown) => e);
    expect((error as RemoteConfigMovedError).repointed).toBe(false);
    expect(updated({})).toEqual({});
  });

  it('a device holding no slot is not re-pointed and is told the enrol line', async () => {
    mockConfigServerFetch.mockRejectedValue(moved(false));
    const error = await adapter()
      .pull()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemoteConfigMovedError);
    expect((error as RemoteConfigMovedError).repointed).toBe(false);
    expect((error as Error).message).toContain('rdc --config cfg vault enable');
    expect(mockUpdate).not.toHaveBeenCalled();
  });

  it('every request of the adapter is answered the same way, a list included', async () => {
    mockConfigServerFetch.mockRejectedValue(moved(false));
    const error = await adapter()
      .listConfigs()
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(RemoteConfigMovedError);
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
