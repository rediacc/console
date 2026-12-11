/**
 * MA12 (R9): a push that sends a stored own SSH key needs consent. A non-interactive push without
 * `--allow-stored-key` exits with the stable code and nothing reaches the store or the cache.
 * RemoteResourceState is real; the storage and adapter are in-memory.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RdcConfig } from '../../../types/index.js';

interface Harness {
  cache: RdcConfig;
  serverVersion: number;
  pushed: RdcConfig[];
  cacheWrites: number;
}

const h = vi.hoisted(
  (): Harness => ({ cache: undefined as never, serverVersion: 7, pushed: [], cacheWrites: 0 })
);

vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    setRemoteStateWriter: () => undefined,
    exists: () => Promise.resolve(true),
    load: () => Promise.resolve(h.cache),
    loadDecrypted: () => Promise.resolve(h.cache),
    updateCache: (_name: string, updater: (c: RdcConfig) => RdcConfig) => {
      h.cacheWrites++;
      h.cache = updater(structuredClone(h.cache));
      return Promise.resolve(h.cache);
    },
  },
}));
vi.mock('../../../adapters/remote-token-storage.js', () => ({ remoteTokenStorage: {} }));
vi.mock('../../../utils/secure-storage.js', () => ({ getSecureStorage: () => ({}) }));
vi.mock('../push-visibility.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../push-visibility.js')>()),
  announcePush: () => undefined,
}));

const adapter = {
  pull: () =>
    Promise.resolve({
      config: structuredClone(h.pushed.at(-1) ?? h.cache),
      version: h.serverVersion,
      sdkEpoch: 1,
    }),
  push: (doc: RdcConfig, current: number) => {
    h.pushed.push(structuredClone(doc));
    h.serverVersion = current + 1;
    return Promise.resolve({ version: h.serverVersion });
  },
};

const ask = vi.hoisted(() => ({ answer: true, calls: 0 }));
vi.mock('../../../utils/prompt.js', () => ({
  askConfirm: () => {
    ask.calls++;
    return Promise.resolve(ask.answer);
  },
  askChoice: () => Promise.resolve(undefined),
}));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => false }));

import { seed } from '../../../commands/config-remote-enable.js';
import { EXIT_CODES } from '../../../types/index.js';
import { ValidationError } from '../../../utils/errors.js';
import { RemoteResourceState } from '../resource-state.js';
import {
  STORED_KEY_EXIT_CODE,
  STORED_KEY_REFUSAL_CODE,
  setAllowStoredKeyFlag,
} from '../stored-key-consent.js';

function config(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000000',
    version: 12,
    remote: {
      apiUrl: 'https://account.example.com',
      storeId: '11111111-1111-4111-8111-111111111111',
      configId: '22222222-2222-4222-8222-222222222222',
      storageKeyId: 'rdc:pk:key-1',
      cachedVersion: 7,
      cachedAt: '2026-11-06T10:00:00.000Z',
    },
    resources: { machines: {}, repositories: {} },
  } as unknown as RdcConfig;
}

const addKey = (doc: RdcConfig): RdcConfig => ({
  ...doc,
  credentials: { ...doc.credentials, ssh: { privateKey: 'PRIVATE-KEY-BODY' } },
});

function state(): RemoteResourceState {
  return RemoteResourceState.load(h.cache, 'eu', adapter as never, h.serverVersion, 1);
}

describe('stored SSH key push consent (MA12)', () => {
  const stdin = process.stdin.isTTY;
  const stdout = process.stdout.isTTY;
  beforeEach(() => {
    h.cache = config();
    h.serverVersion = 7;
    h.pushed = [];
    h.cacheWrites = 0;
    setAllowStoredKeyFlag(false);
    delete process.env.RDC_ALLOW_STORED_KEY;
    delete process.env.REDIACC_YES;
    ask.calls = 0;
    Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
    Object.defineProperty(process.stdout, 'isTTY', { value: false, configurable: true });
  });
  afterEach(() => {
    delete process.env.RDC_ALLOW_STORED_KEY;
    Object.defineProperty(process.stdout, 'isTTY', { value: stdout, configurable: true });
    Object.defineProperty(process.stdin, 'isTTY', { value: stdin, configurable: true });
  });

  it('red first: a non-interactive push without the flag is refused and writes nothing', async () => {
    const error = await state()
      .updateDocument(addKey)
      .then(
        () => undefined,
        (e: unknown) => e
      );
    // errors.ts maps a ValidationError to EXIT_CODES.INVALID_ARGUMENTS.
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as Error).message).toContain(STORED_KEY_REFUSAL_CODE);
    expect(STORED_KEY_EXIT_CODE).toBe(EXIT_CODES.INVALID_ARGUMENTS);
    expect(h.pushed).toHaveLength(0);
    expect(h.cacheWrites).toBe(0);
    expect(h.cache.credentials).toBeUndefined();
  });

  it('REDIACC_YES alone does not consent', async () => {
    process.env.REDIACC_YES = '1';
    try {
      await expect(state().updateDocument(addKey)).rejects.toThrow(STORED_KEY_REFUSAL_CODE);
    } finally {
      delete process.env.REDIACC_YES;
    }
    expect(h.pushed).toHaveLength(0);
  });

  it('with the flag the push goes out', async () => {
    setAllowStoredKeyFlag(true);
    await state().updateDocument(addKey);
    expect(h.pushed).toHaveLength(1);
    expect(h.pushed[0].credentials?.ssh?.privateKey).toBe('PRIVATE-KEY-BODY');
  });

  it('RDC_ALLOW_STORED_KEY=1 is the same consent', async () => {
    process.env.RDC_ALLOW_STORED_KEY = '1';
    await state().updateDocument(addKey);
    expect(h.pushed).toHaveLength(1);
  });

  it('control: a push without a stored key needs no consent', async () => {
    await state().updateDocument((d) => ({ ...d, defaults: { language: 'de' } }) as RdcConfig);
    expect(h.pushed).toHaveLength(1);
  });

  it('control: a key the store already holds is not asked again', async () => {
    h.cache = addKey(config());
    await state().updateDocument((d) => ({ ...d, defaults: { language: 'de' } }) as RdcConfig);
    expect(h.pushed).toHaveLength(1);
  });

  const terminal = (): void => {
    Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
    Object.defineProperty(process.stdout, 'isTTY', { value: true, configurable: true });
  };

  it('a terminal that confirms pushes the key', async () => {
    terminal();
    ask.answer = true;
    await state().updateDocument(addKey);
    expect(ask.calls).toBe(1);
    expect(h.pushed).toHaveLength(1);
  });

  it('a terminal that declines refuses and writes nothing', async () => {
    terminal();
    ask.answer = false;
    await expect(state().updateDocument(addKey)).rejects.toThrow(STORED_KEY_REFUSAL_CODE);
    expect(ask.calls).toBe(1);
    expect(h.pushed).toHaveLength(0);
    expect(h.cacheWrites).toBe(0);
  });

  it('the vault enable seed is gated too: refused without consent, nothing pushed', async () => {
    const local = addKey(config());
    await expect(seed(adapter as never, local)).rejects.toThrow(STORED_KEY_REFUSAL_CODE);
    expect(h.pushed).toHaveLength(0);
    setAllowStoredKeyFlag(true);
    await seed(adapter as never, local);
    expect(h.pushed).toHaveLength(1);
  });

  it('the --allow-stored-key option carries a translated description key', async () => {
    const { readFileSync } = await import('node:fs');
    const en = JSON.parse(
      readFileSync(new URL('../../../i18n/locales/en/cli.json', import.meta.url), 'utf8')
    ) as { options: Record<string, string> };
    expect(en.options.allowStoredKey).toContain('RDC_ALLOW_STORED_KEY');
    const cli = readFileSync(new URL('../../../cli.ts', import.meta.url), 'utf8');
    expect(cli).toContain("'--allow-stored-key', t('options.allowStoredKey')");
  });
});
