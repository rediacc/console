/**
 * `rdc vault status` names the server head (PLAN-config-change-awareness D7, C1): the cached
 * version beside the server's version with who changed it and when. The server unreachable reads
 * `serverVersion: unknown` and still exits 0; a device that cannot open the store keeps the access
 * message and asks the server nothing.
 */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, messages } = vi.hoisted(() => ({
  state: {
    accessLoss: null as 'key-missing' | 'rejected' | null,
    connected: true,
    list: null as null | (() => Promise<unknown[]>),
    listCalls: 0,
  },
  messages: [] as string[],
}));

const CONFIG_ID = '22222222-2222-4222-8222-222222222222';

vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    load: () =>
      Promise.resolve({
        schemaVersion: 3,
        remote: {
          apiUrl: 'https://account.test',
          storeId: '11111111-1111-4111-8111-111111111111',
          configId: '22222222-2222-4222-8222-222222222222',
          storageKeyId: 'rdc:pk:k',
          cachedVersion: 5,
          cachedAt: '2026-09-26T10:00:00.000Z',
        },
      }),
  },
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getEffectiveConfigName: () => 'head-test',
    getCurrentName: () => 'head-test',
    setRuntimeConfig: vi.fn(),
  },
}));
vi.mock('../../utils/secure-storage.js', () => ({ getSecureStorage: () => ({ type: 'mem' }) }));
vi.mock('../../adapters/remote-token-storage.js', () => ({
  remoteTokenStorage: { enrolledHere: () => Promise.resolve(true) },
}));
vi.mock('../config-remote-reenroll.js', () => ({
  deviceAccessLoss: () => Promise.resolve(state.accessLoss),
}));
vi.mock('../../adapters/remote-config-adapter.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../adapters/remote-config-adapter.js')>();
  class FakeAdapter {
    testConnection() {
      return Promise.resolve(state.connected);
    }
    listConfigs() {
      state.listCalls += 1;
      return state.list ? state.list() : Promise.resolve([]);
    }
  }
  return { ...original, RemoteConfigAdapter: FakeAdapter };
});
vi.mock('../../services/core/output.js', () => {
  const record = (text: string) => {
    messages.push(text);
  };
  return {
    outputService: { success: record, info: record, warn: record, error: record, print: vi.fn() },
  };
});

import { outputService } from '../../services/core/output.js';
import { registerVaultCommands } from '../config-remote.js';

async function status(): Promise<Record<string, unknown>> {
  const program = new Command();
  program.exitOverride();
  registerVaultCommands(program);
  await program.parseAsync(['node', 'rdc', 'vault', 'status']);
  const calls = vi.mocked(outputService.print).mock.calls;
  return calls[calls.length - 1][0] as Record<string, unknown>;
}

beforeEach(() => {
  state.accessLoss = null;
  state.connected = true;
  state.list = null;
  state.listCalls = 0;
  messages.length = 0;
  vi.mocked(outputService.print).mockClear();
});

describe('`rdc vault status` server head', () => {
  it('prints the cached version beside the server version, its author and time', async () => {
    state.list = () =>
      Promise.resolve([
        { configId: 'other', version: 99, lastModified: 'x', updatedBy: 'Nobody' },
        {
          configId: CONFIG_ID,
          version: 7,
          lastModified: '2026-09-27T08:00:00.000Z',
          updatedBy: 'Ada',
        },
      ]);
    const out = await status();
    expect(out).toMatchObject({
      status: 'connected',
      cachedVersion: 5,
      cachedAt: '2026-09-26T10:00:00.000Z',
      serverVersion: 7,
      serverUpdatedAt: '2026-09-27T08:00:00.000Z',
      serverUpdatedBy: 'Ada',
    });
  });

  it('prints a dash for an author the server does not know', async () => {
    state.list = () =>
      Promise.resolve([
        {
          configId: CONFIG_ID,
          version: 7,
          lastModified: '2026-09-27T08:00:00.000Z',
          updatedBy: null,
        },
      ]);
    expect((await status()).serverUpdatedBy).toBe('-');
  });

  it('prints serverVersion unknown when the server cannot be reached, and does not throw', async () => {
    state.connected = false;
    const out = await status();
    expect(out).toMatchObject({ status: 'error', serverVersion: 'unknown', cachedVersion: 5 });
    expect(state.listCalls).toBe(0);
  });

  it('prints serverVersion unknown when the list request fails', async () => {
    state.list = () => Promise.reject(new Error('boom'));
    expect(await status()).toMatchObject({ status: 'connected', serverVersion: 'unknown' });
  });

  it('keeps the access message for a device that cannot open the store, asking the server nothing', async () => {
    state.accessLoss = 'rejected';
    const out = await status();
    expect(out).toMatchObject({ status: 'device-cannot-open', deviceCanOpen: false });
    expect(out).not.toHaveProperty('serverVersion');
    expect(state.listCalls).toBe(0);
    expect(messages.join('\n')).toContain('enrollment was rejected');
  });
});
