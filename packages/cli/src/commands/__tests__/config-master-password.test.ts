/**
 * `rdc config master-password set|change|remove` (PLAN-config-sealed-local.md W5, D8). The config
 * storage is a real ConfigFileStorage over a temp directory and secure storage an in-memory fake;
 * every key and password is a fixed throwaway.
 */
import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import { createEmptyRdcConfig, type RdcConfig } from '@rediacc/shared/config-schema';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  dir: { current: '' },
  mem: new Map<string, string>(),
  askPassword: vi.fn(),
  stdin: vi.fn(),
  success: vi.fn(),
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
  h.dir.current = mkdtempSync(joinPath(tmp(), 'rdc-mp-cmd-'));
  return { ...original, configFileStorage: new original.ConfigFileStorage(h.dir.current) };
});

vi.mock('../../utils/prompt.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/prompt.js')>()),
  askPassword: h.askPassword,
}));
vi.mock('../../utils/stdin.js', () => ({ readStdinValue: h.stdin }));
const who = vi.hoisted(() => ({ agent: false }));
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => who.agent,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: h.success, info: vi.fn(), warn: vi.fn(), print: vi.fn() },
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { configFileStorage } = await import('../../adapters/config-file-storage.js');
const { clearSealKeyCache } = await import('../../adapters/config-seal-key.js');
const { t } = await import('../../i18n/index.js');
const { clearMasterPasswordCache } = await import('../../services/core/master-password.js');
const { registerMasterPasswordCommands } = await import('../config-master-password.js');

const PRIVATE_KEY = 'throwaway-private-key-material-w5-01';
const PASSWORD = 'throwaway-password-w5-02';
const NEXT = 'throwaway-password-w5-03';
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

function program(): Command {
  const root = new Command();
  root.exitOverride();
  const config = root.command('config');
  registerMasterPasswordCommands(config);
  return root;
}

function run(...args: string[]): Promise<Command> {
  return program().parseAsync(['node', 'rdc', 'config', 'master-password', ...args]);
}

let passwordFile: string;

beforeEach(async () => {
  h.mem.clear();
  h.askPassword.mockReset();
  h.stdin.mockReset();
  h.success.mockReset();
  clearSealKeyCache();
  clearMasterPasswordCache();
  configFileStorage.clearCache();
  vi.stubEnv('REDIACC_SECRET_STORE', '');
  vi.stubEnv('REDIACC_MASTER_PASSWORD', '');
  vi.stubEnv('REDIACC_YES', '');
  passwordFile = join(h.dir.current, 'pw.txt');
  await fs.writeFile(passwordFile, `${PASSWORD}\n`, { mode: 0o600 });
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

describe('set', () => {
  it('seals a local config under a password read from a file', async () => {
    await run('set', LOCAL, '--password-file', passwordFile);

    const raw = await rawConfig(LOCAL);
    expect(raw.encryption?.mode).toBe('master-password');
    expect(raw.encryption?.kdf?.iterations).toBe(600000);
    expect(raw.credentials?.masterPasswordVerifier).toMatch(/^v2:/);
    expect(await rawText(LOCAL)).not.toContain(PRIVATE_KEY);
    expect(h.success).toHaveBeenCalledWith(
      t('commands.config.masterPassword.setDone', { name: LOCAL })
    );

    // The password opens it again in a fresh process.
    clearMasterPasswordCache();
    configFileStorage.clearCache();
    vi.stubEnv('REDIACC_MASTER_PASSWORD', PASSWORD);
    expect((await configFileStorage.loadDecrypted(LOCAL)).credentials?.ssh?.privateKey).toBe(
      PRIVATE_KEY
    );
  });

  it('reads the password from stdin when the path is -', async () => {
    h.stdin.mockResolvedValue(PASSWORD);
    await run('set', LOCAL, '--password-file', '-');
    expect((await rawConfig(LOCAL)).encryption?.mode).toBe('master-password');
    expect(h.stdin).toHaveBeenCalledTimes(1);
  });

  it('stacks on the keyring seal of a remote config', async () => {
    await configFileStorage.updateCache(REMOTE, (config) => config);
    expect((await rawConfig(REMOTE)).encryption?.mode).toBe('keyring');
    await run('set', REMOTE, '--password-file', passwordFile);
    expect((await rawConfig(REMOTE)).encryption?.mode).toBe('keyring+master-password');
    expect(await rawText(REMOTE)).not.toContain(PRIVATE_KEY);
  });

  it('prompts twice and refuses two different answers, writing nothing', async () => {
    h.askPassword.mockResolvedValueOnce(PASSWORD).mockResolvedValueOnce(NEXT);
    await expect(run('set', LOCAL)).rejects.toThrow(t('commands.config.masterPassword.mismatch'));
    expect((await rawConfig(LOCAL)).encryption?.mode).toBe('plaintext');
    expect(await rawText(LOCAL)).toContain(PRIVATE_KEY);
    expect(h.askPassword).toHaveBeenCalledTimes(2);

    // Control: the same answer twice goes through.
    h.askPassword.mockReset();
    h.askPassword.mockResolvedValue(PASSWORD);
    await run('set', LOCAL);
    expect((await rawConfig(LOCAL)).encryption?.mode).toBe('master-password');
  });

  it('refuses an empty password and a config that already has one', async () => {
    await fs.writeFile(passwordFile, '\n');
    await expect(run('set', LOCAL, '--password-file', passwordFile)).rejects.toThrow(
      t('commands.config.masterPassword.empty')
    );
    await fs.writeFile(passwordFile, PASSWORD);
    await run('set', LOCAL, '--password-file', passwordFile);
    await expect(run('set', LOCAL, '--password-file', passwordFile)).rejects.toThrow(
      t('commands.config.masterPassword.alreadySet', { name: LOCAL })
    );
  });
});

describe('change and remove', () => {
  async function protectedLocal(): Promise<void> {
    await run('set', LOCAL, '--password-file', passwordFile);
    clearMasterPasswordCache();
    configFileStorage.clearCache();
    h.success.mockReset();
  }

  it('change unlocks with the current password, then re-seals under the new one', async () => {
    await protectedLocal();
    const before = await rawConfig(LOCAL);
    await fs.writeFile(passwordFile, NEXT);
    vi.stubEnv('REDIACC_MASTER_PASSWORD', PASSWORD);

    await run('change', LOCAL, '--password-file', passwordFile);

    const after = await rawConfig(LOCAL);
    expect(after.credentials?.masterPasswordVerifier).not.toBe(
      before.credentials?.masterPasswordVerifier
    );
    expect(after.encryption?.kdf?.salt).not.toBe(before.encryption?.kdf?.salt);
    clearMasterPasswordCache();
    configFileStorage.clearCache();
    vi.stubEnv('REDIACC_MASTER_PASSWORD', NEXT);
    expect((await configFileStorage.loadDecrypted(LOCAL)).credentials?.ssh?.privateKey).toBe(
      PRIVATE_KEY
    );
  });

  it('change with a wrong current password fails and leaves the file as it was', async () => {
    await protectedLocal();
    const before = await rawText(LOCAL);
    vi.stubEnv('REDIACC_MASTER_PASSWORD', 'not-the-password');
    await expect(run('change', LOCAL, '--password-file', passwordFile)).rejects.toThrow();
    expect(await rawText(LOCAL)).toBe(before);
  });

  it('remove on a local config without --yes refuses and changes nothing', async () => {
    await protectedLocal();
    const before = await rawText(LOCAL);
    vi.stubEnv('REDIACC_MASTER_PASSWORD', PASSWORD);

    await expect(run('remove', LOCAL)).rejects.toThrow(
      t('commands.config.masterPassword.removeNeedsYes', { name: LOCAL })
    );
    expect(await rawText(LOCAL)).toBe(before);

    // Control: with --yes the config goes back to plaintext.
    await run('remove', LOCAL, '--yes');
    const raw = await rawConfig(LOCAL);
    expect(raw.encryption?.mode).toBe('plaintext');
    expect(raw.credentials?.masterPasswordVerifier).toBeUndefined();
    expect(await rawText(LOCAL)).toContain(PRIVATE_KEY);
  });

  it('remove on a stacked config needs no --yes and leaves the keyring seal', async () => {
    await configFileStorage.updateCache(REMOTE, (config) => config);
    await run('set', REMOTE, '--password-file', passwordFile);
    clearMasterPasswordCache();
    configFileStorage.clearCache();
    vi.stubEnv('REDIACC_MASTER_PASSWORD', PASSWORD);

    await run('remove', REMOTE);

    const raw = await rawConfig(REMOTE);
    expect(raw.encryption?.mode).toBe('keyring');
    expect(raw.encryption?.kdf).toBeUndefined();
    expect(await rawText(REMOTE)).not.toContain(PRIVATE_KEY);
  });

  it('a config with no password has nothing to change or remove', async () => {
    await expect(run('change', LOCAL, '--password-file', passwordFile)).rejects.toThrow(
      t('commands.config.masterPassword.notSet', { name: LOCAL })
    );
    await expect(run('remove', LOCAL, '--yes')).rejects.toThrow(
      t('commands.config.masterPassword.notSet', { name: LOCAL })
    );
  });
});

describe('no verb takes a password on argv', () => {
  it('declares only a name argument and a file or --yes option', () => {
    const group = program().commands[0].commands.find((c) => c.name() === 'master-password');
    const verbs = group?.commands ?? [];
    expect(verbs.map((v) => v.name())).toEqual(['set', 'change', 'remove']);
    for (const verb of verbs) {
      expect(verb.registeredArguments.map((a) => a.name())).toEqual(['name']);
      for (const option of verb.options) {
        expect(['--password-file', '--yes']).toContain(option.long);
      }
    }
  });

  it('rejects a password given as a flag value', async () => {
    await expect(run('set', LOCAL, '--password', PASSWORD)).rejects.toThrow(/unknown option/);
    await expect(run('set', LOCAL, '--master-password', PASSWORD)).rejects.toThrow(
      /unknown option/
    );
  });
});

describe('an agent', () => {
  it('changes no master password, with or without the present one at hand', async () => {
    vi.stubEnv('REDIACC_MASTER_PASSWORD', PASSWORD);
    who.agent = true;
    try {
      const before = await fs.readFile(join(h.dir.current, `${LOCAL}.json`), 'utf-8');
      for (const args of [
        ['set', LOCAL],
        ['change', LOCAL],
        ['remove', LOCAL, '--yes'],
      ]) {
        await expect(run(...args), args[0]).rejects.toThrow('/encryption');
      }
      expect(await fs.readFile(join(h.dir.current, `${LOCAL}.json`), 'utf-8')).toBe(before);
      expect(h.askPassword).not.toHaveBeenCalled();
    } finally {
      who.agent = false;
      vi.unstubAllEnvs();
    }
  });
});
