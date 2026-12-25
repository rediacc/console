/**
 * `rdc config seal status|on|off` (PLAN-config-sealed-local.md W5, D5, D6, D10). The config storage
 * is a real ConfigFileStorage over a temp directory and secure storage an in-memory fake; every key
 * is a fixed throwaway.
 */
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { createEmptyRdcConfig, type RdcConfig } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  dir: { current: '' },
  mem: new Map<string, string>(),
  success: vi.fn(),
  info: vi.fn(),
  print: vi.fn(),
}));

vi.mock('../../utils/secure-storage.js', async (importOriginal) => {
  const storage = {
    type: 'fake-native',
    get: (key: string) => Promise.resolve(h.mem.get(key) ?? null),
    getSync: (key: string) => h.mem.get(key) ?? null,
    set: (key: string, value: string) => {
      h.mem.set(key, value);
      return Promise.resolve();
    },
    delete: (key: string) => {
      h.mem.delete(key);
      return Promise.resolve();
    },
  };
  return {
    ...(await importOriginal<typeof import('../../utils/secure-storage.js')>()),
    getSecureStorage: () => storage,
  };
});

vi.mock('../../adapters/config-file-storage.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../adapters/config-file-storage.js')>();
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir: tmp } = await import('node:os');
  const { join: joinPath } = await import('node:path');
  h.dir.current = mkdtempSync(joinPath(tmp(), 'rdc-seal-cmd-'));
  return { ...original, configFileStorage: new original.ConfigFileStorage(h.dir.current) };
});

const who = vi.hoisted(() => ({ agent: false }));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => who.agent,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: h.success, info: h.info, warn: vi.fn(), print: h.print },
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { configFileStorage, resetFileStoreRefusalNotice } = await import(
  '../../adapters/config-file-storage.js'
);
const { clearSealKeyCache } = await import('../../adapters/config-seal-key.js');
const { t } = await import('../../i18n/index.js');
const { clearMasterPasswordCache } = await import('../../services/core/master-password.js');
const { registerSealCommands } = await import('../config-seal.js');

const PRIVATE_KEY = 'throwaway-private-key-material-w5-11';
const LOCAL = 'localcfg';
const REMOTE = 'remotecfg';

function fixture(remote: boolean, encryption: RdcConfig['encryption'] = { mode: 'plaintext' }) {
  const config = {
    ...createEmptyRdcConfig(),
    id: remote ? '11111111-2222-4333-8444-555555555555' : '99999999-2222-4333-8444-555555555555',
    credentials: { ssh: { privateKey: PRIVATE_KEY } },
    encryption,
  } as RdcConfig;
  if (remote) {
    config.remote = {
      apiUrl: 'https://account.example.invalid',
      storeId: '22222222-3333-4444-8555-666666666666',
      configId: '33333333-4444-4555-8666-777777777777',
      storageKeyId: 'rdc:slot:throwaway',
    };
  }
  return config;
}

async function writeRaw(name: string, config: RdcConfig): Promise<void> {
  await fs.writeFile(join(h.dir.current, `${name}.json`), JSON.stringify(config, null, 2), {
    mode: 0o600,
  });
}

function rawText(name: string): Promise<string> {
  return fs.readFile(join(h.dir.current, `${name}.json`), 'utf-8');
}

async function rawConfig(name: string): Promise<RdcConfig> {
  return JSON.parse(await rawText(name)) as RdcConfig;
}

function sealKeys(): string[] {
  return [...h.mem.keys()].filter((key) => key.startsWith('rdc:seal:'));
}

function run(...args: string[]): Promise<Command> {
  const root = new Command();
  root.exitOverride();
  root.option('-o, --output <format>', 'format', 'table');
  registerSealCommands(root.command('config'), root);
  return root.parseAsync(['node', 'rdc', 'config', 'seal', ...args]);
}

beforeEach(async () => {
  h.mem.clear();
  h.success.mockReset();
  h.info.mockReset();
  h.print.mockReset();
  clearSealKeyCache();
  clearMasterPasswordCache();
  resetFileStoreRefusalNotice();
  configFileStorage.clearCache();
  vi.stubEnv('REDIACC_SECRET_STORE', '');
  vi.stubEnv('REDIACC_MASTER_PASSWORD', '');
  await writeRaw(LOCAL, fixture(false));
  await writeRaw(REMOTE, fixture(true));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const name of [LOCAL, REMOTE]) {
    await fs.rm(join(h.dir.current, `${name}.json`), { force: true });
    await fs.rm(join(h.dir.current, `${name}.json.bak`), { force: true });
  }
});

describe('seal status', () => {
  it('reports the mode, and the opt-out when there is one', async () => {
    await run('status', REMOTE);
    expect(h.info).toHaveBeenCalledWith(
      t('commands.config.seal.statusLine', { name: REMOTE, mode: 'plaintext' })
    );
    expect(h.info).toHaveBeenCalledTimes(1);

    await writeRaw(REMOTE, fixture(true, { mode: 'plaintext', sealOptOut: true }));
    configFileStorage.clearCache();
    h.info.mockReset();
    await run('status', REMOTE);
    expect(h.info).toHaveBeenCalledWith(t('commands.config.seal.optedOut', { name: REMOTE }));
  });

  it('prints a record under a machine-readable format', async () => {
    const root = new Command();
    root.exitOverride();
    root.option('-o, --output <format>', 'format', 'table');
    registerSealCommands(root.command('config'), root);
    await root.parseAsync(['node', 'rdc', '-o', 'json', 'config', 'seal', 'status', REMOTE]);
    expect(h.print).toHaveBeenCalledWith(
      { name: REMOTE, mode: 'plaintext', sealed: false, sealOptOut: false },
      'json'
    );
  });
});

describe('seal on', () => {
  it('refuses a local-only config and writes nothing', async () => {
    const before = await rawText(LOCAL);
    await expect(run('on', LOCAL)).rejects.toMatchObject({
      name: 'ValidationError',
      message: t('commands.config.seal.localOnlyRefused', { name: LOCAL }),
    });
    expect(await rawText(LOCAL)).toBe(before);
    expect(sealKeys()).toEqual([]);
  });

  it('refuses a file store and writes nothing', async () => {
    vi.stubEnv('REDIACC_SECRET_STORE', 'file');
    const before = await rawText(REMOTE);
    await expect(run('on', REMOTE)).rejects.toMatchObject({
      name: 'ValidationError',
      message: t('commands.config.seal.fileStoreRefused', { name: REMOTE }),
    });
    expect(await rawText(REMOTE)).toBe(before);
    expect(sealKeys()).toEqual([]);
  });

  it('clears the opt-out and seals now', async () => {
    await writeRaw(REMOTE, fixture(true, { mode: 'plaintext', sealOptOut: true }));
    configFileStorage.clearCache();

    await run('on', REMOTE);

    const raw = await rawConfig(REMOTE);
    expect(raw.encryption?.mode).toBe('keyring');
    expect(raw.encryption?.sealOptOut).toBeUndefined();
    expect(sealKeys()).toEqual([raw.encryption?.keyringId]);
    expect(await rawText(REMOTE)).not.toContain(PRIVATE_KEY);
    expect(h.success).toHaveBeenCalledWith(
      t('commands.config.seal.sealed', { name: REMOTE, mode: 'keyring' })
    );
  });
});

describe('seal off', () => {
  it('opts a sealed config out, unseals it and deletes the keyring entry', async () => {
    await configFileStorage.updateCache(REMOTE, (config) => config);
    expect(sealKeys()).toHaveLength(1);
    h.info.mockReset();

    await run('off', REMOTE);

    const raw = await rawConfig(REMOTE);
    expect(raw.encryption?.mode).toBe('plaintext');
    expect(raw.encryption?.sealOptOut).toBe(true);
    expect(raw.encryption?.keyringId).toBeUndefined();
    expect(sealKeys()).toEqual([]);
    expect(await rawText(REMOTE)).toContain(PRIVATE_KEY);
    expect(h.success).toHaveBeenCalledWith(t('commands.config.seal.optedOut', { name: REMOTE }));

    // The opt-out sticks: the next cache write does not seal again.
    await configFileStorage.updateCache(REMOTE, (config) => config);
    expect((await rawConfig(REMOTE)).encryption?.mode).toBe('plaintext');
    expect(sealKeys()).toEqual([]);
  });

  it('a missing config is refused', async () => {
    await expect(run('off', 'nosuchconfig')).rejects.toThrow(/nosuchconfig/);
  });
});

describe('an agent', () => {
  it('may read the mode and seal, and may not take the seal off', async () => {
    who.agent = true;
    try {
      const before = await rawText(REMOTE);
      await expect(run('off', REMOTE)).rejects.toThrow('/encryption');
      expect(await rawText(REMOTE)).toBe(before);
      await run('status', REMOTE);
      await run('on', REMOTE);
      expect((await rawConfig(REMOTE)).encryption?.mode).not.toBe('plaintext');
    } finally {
      who.agent = false;
    }
  });
});
