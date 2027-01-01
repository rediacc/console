/**
 * Device credential split (D8): the keyring holds only the device half, and every opening of the
 * config key of a split enrollment joins it with a PRF half refreshed through the approve page and
 * held for the window. The device half alone never opens the key. Crypto is real; the HTTP boundary,
 * secure storage and the token file are in-memory stubs.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockConfigServerFetch, keyring, tokenWrites } = vi.hoisted(() => ({
  mockConfigServerFetch: vi.fn(),
  keyring: new Map<string, string>(),
  tokenWrites: [] as unknown[],
}));

vi.mock('../../services/config/config-server-client.js', () => ({
  configServerFetch: mockConfigServerFetch,
  ConfigServerError: class ConfigServerError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.name = 'ConfigServerError';
      this.status = status;
    }
  },
}));

vi.mock('../../utils/secure-storage.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSecureStorage: () => ({
    get: (k: string) => Promise.resolve(keyring.get(k) ?? null),
    getSync: (k: string) => keyring.get(k) ?? null,
    set: (k: string, v: string) => Promise.resolve(void keyring.set(k, v)),
    delete: (k: string) => Promise.resolve(void keyring.delete(k)),
  }),
}));

vi.mock('../remote-token-storage.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  remoteTokenStorage: {
    set: (_name: string, data: unknown) => Promise.resolve(void tokenWrites.push(data)),
    recordEnrollment: () => Promise.resolve(),
  },
}));

import * as configCrypto from '@rediacc/shared/config-crypto';
import {
  exportAesKey,
  generateCek,
  generateServerSecret,
  importAesKey,
  randomBytes,
  toBase64,
  wrapCekForSlot,
} from '@rediacc/shared/config-crypto';
import { applyHandoff, storeHandoffCredentials } from '../../commands/config-remote-enable.js';
import { loadStepKey } from '../../services/approval/device-half-store.js';
import type { RemoteConfig } from '../../types/index.js';
import {
  clearPrfHalf,
  deviceHalfSlotValue,
  holdPrfHalf,
  RemoteConfigAdapter,
  RemotePrfRequiredError,
  RemoteStaleSlotError,
} from '../remote-config-adapter.js';
import type { RemoteTokenStorage } from '../remote-token-storage.js';

const KEY_ID = 'key-split-1';
const remote = {
  apiUrl: 'https://x.invalid',
  storeId: 's',
  configId: 'c',
  storageKeyId: KEY_ID,
} as RemoteConfig;

function tokenStorage(wrappedCek: string) {
  const data = { token: 'rct_1', wrappedCek };
  return {
    withLease: <T>(_name: string, fn: (lease: unknown) => Promise<T>) =>
      fn({ data, token: data.token, sync: undefined, update: () => Promise.resolve() }),
  } as unknown as RemoteTokenStorage;
}

/** A split enrollment: the slot secret is device || prf, and the server's wrappedCek is wrapped under it. */
async function fixture(opts: { slot?: string; wrapSecret?: 'joined' | 'device' } = {}) {
  const device = randomBytes(32);
  const prf = randomBytes(32);
  const serverSecret = generateServerSecret();
  const cek = await generateCek();
  const joined = new Uint8Array(64);
  joined.set(device, 0);
  joined.set(prf, 32);
  const wrappedCek = await wrapCekForSlot(
    cek,
    opts.wrapSecret === 'device' ? device : joined,
    serverSecret
  );
  const rawSdk = randomBytes(32);
  await importAesKey(rawSdk);
  mockConfigServerFetch.mockResolvedValue({
    data: { server_secret: toBase64(serverSecret), sdk_derived: toBase64(rawSdk), sdkEpoch: 1 },
  });
  // The keyring every process of the device reads: the slot, and the PRF half a tap holds beside it.
  keyring.set(KEY_ID, opts.slot ?? deviceHalfSlotValue(toBase64(device)));
  const secureStorage = {
    get: async (k: string) => keyring.get(k) ?? null,
    set: async (k: string, v: string) => void keyring.set(k, v),
    delete: async (k: string) => void keyring.delete(k),
  };
  const adapter = new RemoteConfigAdapter(
    remote,
    'cfg',
    tokenStorage(wrappedCek),
    secureStorage as never
  );
  return { adapter, device, prf: toBase64(prf), joined, cek };
}

async function sameKey(a: CryptoKey, b: CryptoKey): Promise<boolean> {
  return toBase64(await exportAesKey(a)) === toBase64(await exportAesKey(b));
}

describe('device credential split', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    mockConfigServerFetch.mockReset();
    await clearPrfHalf(KEY_ID);
    keyring.clear();
    tokenWrites.length = 0;
  });

  it('enrollment writes only the tagged device half to the keyring, never passkey_secret', async () => {
    const payload = {
      passkey_secret: 'V0hPTEVTRUNSRVQ=',
      device_half: 'REVWSUNF',
      token: 't',
      storageKeyId: KEY_ID,
      wrappedCek: 'w',
      storeId: 's',
      apiUrl: 'https://x.invalid',
    };
    await storeHandoffCredentials(payload, 'cfg');
    expect(keyring.get(KEY_ID)).toBe(deviceHalfSlotValue('REVWSUNF'));
    expect([...keyring.values()].join('|')).not.toContain(payload.passkey_secret);
  });

  it('a split enrollment caches the handoff step key beside the device half', async () => {
    const stepKey = { key: randomBytes(32), configId: 'c', configKeyVersion: 4 };
    await storeHandoffCredentials(
      {
        passkey_secret: '',
        device_half: 'REVWSUNF',
        step_key: {
          key: toBase64(stepKey.key),
          configId: stepKey.configId,
          configKeyVersion: stepKey.configKeyVersion,
        },
        token: 't',
        storageKeyId: KEY_ID,
        wrappedCek: 'w',
        storeId: 's',
        configId: 'c',
        apiUrl: 'https://x.invalid',
      },
      'cfg'
    );
    const storage = {
      get: async (k: string) => keyring.get(k) ?? null,
      set: async () => {},
      delete: async () => {},
      type: 'test',
    };
    const cached = await loadStepKey(storage, KEY_ID, configCrypto.fromBase64('REVWSUNF'), {
      configId: 'c',
      configKeyVersion: 4,
    });
    expect(cached).toEqual(stepKey);
    expect([...keyring.values()].join('|')).not.toContain(toBase64(stepKey.key));
  });

  it('a failed split enable removes the slot and everything kept beside it', async () => {
    keyring.set(`rdc:prf-half:${KEY_ID}`, 'held-before');
    await expect(
      applyHandoff(
        {
          passkey_secret: '',
          device_half: 'REVWSUNF',
          step_key: { key: toBase64(randomBytes(32)), configId: 'c', configKeyVersion: 4 },
          token: 't',
          storageKeyId: KEY_ID,
          wrappedCek: 'w',
          storeId: 's',
          configId: 'c',
          apiUrl: 'https://x.invalid',
        },
        `split-enable-missing-${Date.now()}`,
        {}
      )
    ).rejects.toThrow();
    expect([...keyring.keys()]).toEqual([]);
  });

  it('an unsplit enrollment keeps the whole slot secret, untagged', async () => {
    await storeHandoffCredentials(
      {
        passkey_secret: 'V0hPTEVTRUNSRVQ=',
        token: 't',
        storageKeyId: KEY_ID,
        wrappedCek: 'w',
        storeId: 's',
        apiUrl: 'https://x.invalid',
      },
      'cfg'
    );
    expect(keyring.get(KEY_ID)).toBe('V0hPTEVTRUNSRVQ=');
    // Control: an unsplit enrollment keeps nothing beside its slot.
    expect([...keyring.keys()]).toEqual([KEY_ID]);
  });

  it('an empty device half is refused before anything is stored', async () => {
    await expect(
      storeHandoffCredentials(
        {
          passkey_secret: 'V0hPTEVTRUNSRVQ=',
          device_half: '',
          token: 't',
          storageKeyId: KEY_ID,
          wrappedCek: 'w',
          storeId: 's',
          apiUrl: 'https://x.invalid',
        } as never,
        'cfg'
      )
    ).rejects.toThrow();
    expect(keyring.size).toBe(0);
  });

  it('the keyring half alone fails closed before any unwrap', async () => {
    const f = await fixture();
    const unwrap = vi.spyOn(configCrypto, 'cekUnwrap');
    await expect(f.adapter.unwrapCek()).rejects.toBeInstanceOf(RemotePrfRequiredError);
    expect(unwrap).not.toHaveBeenCalled();
  });

  it('a server wrap under the device half alone never opens the key', async () => {
    const f = await fixture({ wrapSecret: 'device' });
    await expect(f.adapter.unwrapCek()).rejects.toBeInstanceOf(RemotePrfRequiredError);
    await holdPrfHalf(KEY_ID, f.prf, 60_000);
    await expect(f.adapter.unwrapCek()).rejects.toBeInstanceOf(RemoteStaleSlotError);
  });

  it('a fresh PRF half joined with the device half opens the key', async () => {
    const f = await fixture();
    await holdPrfHalf(KEY_ID, f.prf, 60_000);
    expect(await sameKey(await f.adapter.unwrapCek(), f.cek)).toBe(true);
  });

  it('an expired window fails closed and drops the held half', async () => {
    const f = await fixture();
    const start = Date.now();
    await holdPrfHalf(KEY_ID, f.prf, 60_000, start - 120_000);
    await expect(f.adapter.unwrapCek()).rejects.toBeInstanceOf(RemotePrfRequiredError);
    // The expired half was dropped, so a second opening finds nothing held either.
    await expect(f.adapter.unwrapCek()).rejects.toBeInstanceOf(RemotePrfRequiredError);
  });

  it('a wrong PRF half reaches the unwrap and fails it', async () => {
    const f = await fixture();
    const unwrap = vi.spyOn(configCrypto, 'cekUnwrap');
    await holdPrfHalf(KEY_ID, toBase64(randomBytes(32)), 60_000);
    await expect(f.adapter.unwrapCek()).rejects.toBeInstanceOf(RemoteStaleSlotError);
    expect(unwrap).toHaveBeenCalled();
  });

  it('an unsplit slot still opens with its whole secret and no PRF half', async () => {
    const whole = randomBytes(64);
    const f = await fixture({ slot: toBase64(whole) });
    // The fixture wrapped under its own joined secret; re-wrap under this whole secret.
    const serverSecret = generateServerSecret();
    mockConfigServerFetch.mockResolvedValue({
      data: {
        server_secret: toBase64(serverSecret),
        sdk_derived: toBase64(randomBytes(32)),
        sdkEpoch: 1,
      },
    });
    const adapter = new RemoteConfigAdapter(
      remote,
      'cfg',
      tokenStorage(await wrapCekForSlot(f.cek, whole, serverSecret)),
      { get: async () => toBase64(whole), set: async () => {}, delete: async () => {} } as never
    );
    expect(await sameKey(await adapter.unwrapCek(), f.cek)).toBe(true);
  });

  it('holding a PRF half zeroes the bytes it decoded', async () => {
    keyring.set(KEY_ID, deviceHalfSlotValue(toBase64(randomBytes(32))));
    const fill = vi.spyOn(Uint8Array.prototype, 'fill');
    await holdPrfHalf(KEY_ID, toBase64(randomBytes(32)), 60_000);
    fill.mockClear();
    await holdPrfHalf(KEY_ID, toBase64(randomBytes(32)), 60_000);
    expect(fill.mock.calls.some((call) => call[0] === 0)).toBe(true);
  });
});
