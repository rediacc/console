/**
 * `rdc vault disable` turns the cache back into a plain local config. The pull carries no host-local
 * sections, so the written file must take them from the local copy through `overlayDeviceLocal`
 * (PLAN-config-sync-hardening T3): networkIds, renetPath, the master-password verifier, the encryption mode and
 * unknown top-level keys all survive, and only the remote pointer goes.
 */

import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RdcConfig } from '../../types/index.js';

const { mockPull, fileState, secureDelete, tokenDelete, otherConfigs } = vi.hoisted(() => {
  const otherConfigs: Record<string, unknown> = {};
  const fileState: { current: unknown } = { current: undefined };
  return {
    otherConfigs,
    mockPull: vi.fn(),
    fileState,
    secureDelete: vi.fn(() => Promise.resolve()),
    tokenDelete: vi.fn(() => Promise.resolve()),
  };
});

// These cases are a person's; what an agent is refused is in agent-config-commands.test.ts.
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
  assertAgentMachineAccess: async () => undefined,
}));
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(Object.keys(otherConfigs).concat('rediacc')),
    load: (name: string) =>
      Promise.resolve(name === 'rediacc' ? fileState.current : otherConfigs[name]),
    loadDecrypted: () => Promise.resolve(fileState.current),
    update: (_name: string, updater: (c: RdcConfig) => RdcConfig) => {
      fileState.current = updater(structuredClone(fileState.current) as RdcConfig);
      return Promise.resolve(fileState.current);
    },
    save: () => Promise.reject(new Error('disable must write through update(), under the lock')),
  },
}));

vi.mock('../../adapters/remote-config-adapter.js', () => ({
  RemoteConfigAdapter: class {
    pull = mockPull;
  },
  RemoteUnreachableError: class RemoteUnreachableError extends Error {},
}));

vi.mock('../../adapters/remote-token-storage.js', () => ({
  remoteTokenStorage: { delete: tokenDelete },
}));

vi.mock('../../utils/secure-storage.js', () => ({
  getSecureStorage: () => ({ delete: secureDelete }),
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getEffectiveConfigName: () => 'rediacc' },
}));

vi.mock('../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

// A refused command reaches the test as the error it raised, not as a process exit.
vi.mock('../../utils/errors.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../utils/errors.js')>();
  return {
    ...original,
    handleError: (error: unknown) => {
      throw error;
    },
  };
});

const { registerVaultCommands } = await import('../config-remote.js');

function localCache(): RdcConfig {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    version: 7,
    schemaVersion: 3,
    remote: {
      apiUrl: 'https://account.test',
      storeId: 'store-1',
      configId: 'cfg-1',
      storageKeyId: 'sk-1',
    },
    renetPath: '/opt/dev/renet',
    encryption: { mode: 'master-password' },
    credentials: { masterPasswordVerifier: 'mpv-hash' },
    defaults: { language: 'de' },
    state: { repos: { 'mail@m1': { networkId: 2816 } } },
    fromANewerCli: { keep: true },
  } as unknown as RdcConfig;
}

function pulled(): RdcConfig {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    version: 12,
    schemaVersion: 3,
    encryption: { mode: 'plaintext' },
    defaults: { language: 'en', universalUser: 'rediacc' },
    machines: { m1: { ip: '10.0.0.1', user: 'root' } },
  } as unknown as RdcConfig;
}

async function runDisable(): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerVaultCommands(program);
  await program.parseAsync(['node', 'rdc', 'vault', 'disable']);
}

describe('vault disable', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const key of Object.keys(otherConfigs)) delete otherConfigs[key];
    fileState.current = localCache();
    mockPull.mockResolvedValue({ config: pulled(), version: 12 });
  });

  it('keeps every host-local section and drops only the remote pointer', async () => {
    await runDisable();
    const written = fileState.current as Record<string, unknown> & RdcConfig;

    expect(written.remote).toBeUndefined();
    expect(written.machines).toEqual({ m1: { ip: '10.0.0.1', user: 'root' } });
    expect(
      (written.state as { repos: Record<string, { networkId: number }> }).repos['mail@m1'].networkId
    ).toBe(2816);
    expect(written.renetPath).toBe('/opt/dev/renet');
    expect(written.encryption).toEqual({ mode: 'master-password' });
    expect(written.credentials?.masterPasswordVerifier).toBe('mpv-hash');
    expect(written.fromANewerCli).toEqual({ keep: true });
    // All synced (operator ruling D3): the store's language, not the stale cached one.
    expect(written.defaults?.language).toBe('en');
    expect(tokenDelete).toHaveBeenCalledWith('rediacc');
    expect(secureDelete).toHaveBeenCalledWith('sk-1');
  });

  it('keeps the slot secret when another local config is enrolled with it', async () => {
    otherConfigs.second = { remote: { storageKeyId: 'sk-1' } };
    await runDisable();
    expect(tokenDelete).toHaveBeenCalledWith('rediacc');
    expect(secureDelete).not.toHaveBeenCalled();
  });

  it('names --local and changes nothing when the stored server answers 403 to server-info', async () => {
    const { ServerE2eKeyUnavailableError, ServerInfoStatusError } = await import(
      '../../services/account/account-client.js'
    );
    const before = structuredClone(fileState.current);
    mockPull.mockRejectedValue(
      new ServerE2eKeyUnavailableError('https://old.test', 'unreachable', {
        cause: new ServerInfoStatusError(403),
      })
    );
    await expect(runDisable()).rejects.toThrow(/disable --local/);
    await expect(runDisable()).rejects.toThrow(/https:\/\/old\.test/);
    expect(fileState.current).toEqual(before);
    expect(tokenDelete).not.toHaveBeenCalled();
  });

  it('classifies by status, not wording: a 429 or a lookalike plain Error is raised as it came', async () => {
    const { ServerE2eKeyUnavailableError, ServerInfoStatusError } = await import(
      '../../services/account/account-client.js'
    );
    for (const cause of [new ServerInfoStatusError(429), new Error('server-info returned 403')]) {
      mockPull.mockRejectedValue(
        new ServerE2eKeyUnavailableError('https://old.test', 'unreachable', { cause })
      );
      await expect(runDisable()).rejects.not.toThrow(/disable --local/);
    }
    expect(tokenDelete).not.toHaveBeenCalled();
  });
});
