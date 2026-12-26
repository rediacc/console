/**
 * Key-loss recovery and unsealing of a sealed config (PLAN-config-sealed-local.md W3: D7, D10).
 * Secure storage is an in-memory fake, the store is a mocked adapter pull, and the config storage is a
 * real ConfigFileStorage over a temp directory; every key, token and password is a fixed throwaway.
 */
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { createEmptyRdcConfig, type RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  dir: { current: '' },
  mem: new Map<string, string>(),
  pull: vi.fn(),
  warn: vi.fn(),
  info: vi.fn(),
}));

// These cases are a person's; what an agent is refused is in config-writers-agent.test.ts.
vi.mock('../../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../../utils/secure-storage.js', async (importOriginal) => {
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
    ...(await importOriginal<typeof import('../../../utils/secure-storage.js')>()),
    getSecureStorage: () => storage,
  };
});

vi.mock('../../../adapters/config-file-storage.js', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../../../adapters/config-file-storage.js')>();
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir: tmp } = await import('node:os');
  const { join: joinPath } = await import('node:path');
  h.dir.current = mkdtempSync(joinPath(tmp(), 'rdc-seal-recovery-'));
  return { ...original, configFileStorage: new original.ConfigFileStorage(h.dir.current) };
});

vi.mock('../../../adapters/remote-config-adapter.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../adapters/remote-config-adapter.js')>()),
  RemoteConfigAdapter: class {
    pull = h.pull;
  },
}));

vi.mock('../../../adapters/remote-token-storage.js', () => ({
  remoteTokenStorage: { delete: () => Promise.resolve() },
}));

vi.mock('../../core/output.js', () => ({
  outputService: { warn: h.warn, info: h.info, success: vi.fn() },
}));

const { configFileStorage } = await import('../../../adapters/config-file-storage.js');
const { clearSealKeyCache } = await import('../../../adapters/config-seal-key.js');
const { RemoteUnreachableError } = await import('../../../adapters/remote-config-adapter.js');
const { t } = await import('../../../i18n/index.js');
const { disableLocal } = await import('../../../commands/config-remote-unlink.js');
const { clearMasterPasswordCache } = await import('../../core/master-password.js');
const { newPasswordRecord, rememberMasterPassword } = await import('../../core/master-password.js');
const { recoverSealKey, registerSealRecovery, resetSealRecoveryNotices, unsealForLocal } =
  await import('../seal-recovery.js');

const PRIVATE_KEY = 'throwaway-private-key-material-w3-01';
const DNS_TOKEN = 'throwaway-dns-token-w3-02';
const PASSWORD = 'throwaway-password-w3-03';
const NAME = 'recover';

function remoteFixture(encryption: RdcConfig['encryption'] = { mode: 'plaintext' }): RdcConfig {
  return {
    ...createEmptyRdcConfig(),
    id: '11111111-2222-4333-8444-555555555555',
    remote: {
      apiUrl: 'https://account.example.invalid',
      storeId: '22222222-3333-4444-8555-666666666666',
      configId: '33333333-4444-4555-8666-777777777777',
      storageKeyId: 'rdc:slot:throwaway',
    },
    credentials: { ssh: { privateKey: PRIVATE_KEY }, cfDnsApiToken: DNS_TOKEN },
    encryption,
  } as RdcConfig;
}

async function writeRaw(config: RdcConfig): Promise<void> {
  await fs.writeFile(join(h.dir.current, `${NAME}.json`), JSON.stringify(config, null, 2), {
    mode: 0o600,
  });
}

function rawText(): Promise<string> {
  return fs.readFile(join(h.dir.current, `${NAME}.json`), 'utf-8');
}

async function rawConfig(): Promise<RdcConfig> {
  return JSON.parse(await rawText()) as RdcConfig;
}

function sealKeys(): string[] {
  return [...h.mem.keys()].filter((key) => key.startsWith('rdc:seal:'));
}

/** The store's copy: the secrets the lost key used to protect. */
function storeCopy(): RdcConfig {
  const copy = remoteFixture();
  delete (copy as Partial<RdcConfig>).remote;
  return { ...copy, encryption: { mode: 'plaintext' } } as RdcConfig;
}

/** Seal the fixture (a cache write upgrades it), then lose the key as a new process would find it. */
async function sealAndLoseKey(): Promise<string> {
  await configFileStorage.updateCache(NAME, (config) => config);
  const keyringId = (await rawConfig()).encryption!.keyringId!;
  h.mem.delete(keyringId);
  clearSealKeyCache();
  configFileStorage.clearCache();
  return keyringId;
}

beforeEach(async () => {
  h.mem.clear();
  h.pull.mockReset();
  h.warn.mockReset();
  h.info.mockReset();
  clearSealKeyCache();
  clearMasterPasswordCache();
  resetSealRecoveryNotices();
  configFileStorage.clearCache();
  vi.stubEnv('REDIACC_SECRET_STORE', '');
  vi.stubEnv('REDIACC_MASTER_PASSWORD', '');
  registerSealRecovery();
  await writeRaw(remoteFixture());
});

afterEach(async () => {
  configFileStorage.setSealKeyLostHandler(null);
  vi.unstubAllEnvs();
  await fs.rm(join(h.dir.current, `${NAME}.json`), { force: true });
  await fs.rm(join(h.dir.current, `${NAME}.json.bak`), { force: true });
});

describe('key loss, online (D7)', () => {
  it('prints one notice, seals under a new keyringId, and the secret reads again', async () => {
    const lost = await sealAndLoseKey();
    h.pull.mockResolvedValue({ config: storeCopy(), version: 4 });

    const opened = await configFileStorage.loadDecrypted(NAME);

    expect(opened.credentials?.ssh?.privateKey).toBe(PRIVATE_KEY);
    expect(h.warn).toHaveBeenCalledTimes(1);
    expect(h.warn).toHaveBeenCalledWith(t('commands.config.seal.keyLostResealed', { name: NAME }));
    const encryption = (await rawConfig()).encryption;
    expect(encryption?.mode).toBe('keyring');
    expect(encryption?.keyringId).not.toBe(lost);
    expect(sealKeys()).toEqual([encryption?.keyringId]);
    expect(await rawText()).not.toContain(PRIVATE_KEY);

    // Control: a second read in a fresh process needs no recovery and prints nothing more.
    clearSealKeyCache();
    configFileStorage.clearCache();
    h.pull.mockClear();
    await configFileStorage.loadDecrypted(NAME);
    expect(h.pull).not.toHaveBeenCalled();
    expect(h.warn).toHaveBeenCalledTimes(1);
  });

  it('a stacked config keeps its password and kdf salt', async () => {
    vi.stubEnv('REDIACC_MASTER_PASSWORD', PASSWORD);
    const record = await newPasswordRecord(remoteFixture().id, PASSWORD);
    rememberMasterPassword(remoteFixture().id, record.verifier, PASSWORD);
    await writeRaw({
      ...remoteFixture({ mode: 'master-password', kdf: record.kdf }),
      credentials: { ...remoteFixture().credentials, masterPasswordVerifier: record.verifier },
    });
    const lost = await sealAndLoseKey();
    const before = (await rawConfig()).encryption!;
    expect(before.mode).toBe('keyring+master-password');
    h.pull.mockResolvedValue({ config: storeCopy(), version: 4 });

    const opened = await configFileStorage.loadDecrypted(NAME);

    expect(opened.credentials?.ssh?.privateKey).toBe(PRIVATE_KEY);
    const after = (await rawConfig()).encryption!;
    expect(after.mode).toBe('keyring+master-password');
    expect(after.kdf?.salt).toBe(before.kdf?.salt);
    expect(after.keyringId).not.toBe(lost);
    expect((await rawConfig()).credentials?.masterPasswordVerifier).toBe(record.verifier);
  });

  it('a local-only config has nothing to re-pull and is refused', async () => {
    const local = remoteFixture();
    delete (local as Partial<RdcConfig>).remote;
    await writeRaw(local);
    const lostKey = new Error('x');
    await expect(recoverSealKey(NAME, lostKey as never)).rejects.toThrow(
      t('errors.sealKeyLost', { name: NAME })
    );
  });
});

describe('key loss, offline (D7)', () => {
  it('a public read still serves, and a secret read names the refresh command', async () => {
    await sealAndLoseKey();
    h.pull.mockRejectedValue(
      new RemoteUnreachableError('https://account.invalid', { code: 'ECONNREFUSED' })
    );

    const publicRead = await configFileStorage.load(NAME);
    expect(publicRead.remote?.storeId).toBe('22222222-3333-4444-8555-666666666666');

    await expect(configFileStorage.loadDecrypted(NAME)).rejects.toThrow(
      t('commands.config.seal.keyLostOffline', { name: NAME })
    );
    expect(h.warn).not.toHaveBeenCalled();
    // The file was not touched: still sealed under the lost key, no key invented.
    expect(sealKeys()).toEqual([]);
    expect(await rawText()).not.toContain(PRIVATE_KEY);
  });
});

describe('unsealing on disable or unlink (D10)', () => {
  it('leaves plaintext and no keyring entry', async () => {
    await configFileStorage.updateCache(NAME, (config) => ({
      ...config,
      remote: { ...config.remote!, cachedVersion: 3 },
    }));
    const sealed = (await rawConfig()).encryption!.keyringId!;
    expect(sealKeys()).toEqual([sealed]);

    // The real unlink path: it must unseal in its own write and release the keyring entry.
    await disableLocal(NAME, { yes: true });

    const raw = await rawConfig();
    expect(raw.encryption?.mode).toBe('plaintext');
    expect(raw.encryption?.keyringId).toBeUndefined();
    expect(raw.credentials?.ssh?.privateKey).toBe(PRIVATE_KEY);
    expect(raw.remote).toBeUndefined();
    expect(sealKeys()).toEqual([]);
    expect(h.info).toHaveBeenCalledWith(
      t('commands.config.seal.unsealedOnDisable', { name: NAME })
    );
  });

  it('a stacked config becomes master-password and keeps its kdf', () => {
    const stacked = remoteFixture({
      mode: 'keyring+master-password',
      keyringId: 'rdc:seal:00000000-0000-4000-8000-000000000000',
      kdf: { alg: 'pbkdf2-sha256', iterations: 600000, salt: 'c2FsdA==' },
    });
    const out = unsealForLocal(stacked);
    expect(out.config.encryption?.mode).toBe('master-password');
    expect(out.config.encryption?.kdf?.salt).toBe('c2FsdA==');
    expect(out.released).toBe('rdc:seal:00000000-0000-4000-8000-000000000000');
  });

  it('a plaintext config is returned unchanged and releases nothing', () => {
    const plain = remoteFixture();
    expect(unsealForLocal(plain)).toEqual({ config: plain });
  });
});

describe('delete (D10)', () => {
  it('deletes the keyring entry with the config', async () => {
    await configFileStorage.updateCache(NAME, (config) => config);
    expect(sealKeys()).toHaveLength(1);
    await configFileStorage.delete(NAME);
    expect(sealKeys()).toEqual([]);
    // Control: the config file is gone too.
    await expect(fs.access(join(h.dir.current, `${NAME}.json`))).rejects.toThrow();
    await writeRaw(remoteFixture());
  });
});
