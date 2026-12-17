/**
 * The PRF half window of a split enrollment survives the process that took the tap (worklist #9ff2a369, item
 * f24e79b8): the half is kept in secure storage beside the device half, sealed under a key derived from that device
 * half, with the expiry the approver's window set. A second rdc process (a fresh module load) opens the config key
 * with it until the window ends, and an expired, unreadable or foreign entry counts as no half held, so the opening
 * fails closed with RemotePrfRequiredError. An unsplit enrollment is untouched.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { mockConfigServerFetch, keyring } = vi.hoisted(() => ({
  mockConfigServerFetch: vi.fn(),
  keyring: new Map<string, string>(),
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
    type: 'test',
  }),
}));

import {
  exportAesKey,
  generateCek,
  generateServerSecret,
  randomBytes,
  toBase64,
  wrapCekForSlot,
} from '@rediacc/shared/config-crypto';
import type { RemoteConfig } from '../../types/index.js';
import type { RemoteTokenStorage } from '../remote-token-storage.js';

const KEY_ID = 'rdc:pk:split-window-1';
const remote = {
  apiUrl: 'https://x.invalid',
  storeId: 's',
  configId: 'c',
  storageKeyId: KEY_ID,
} as RemoteConfig;

/** An injected storage over the shared keyring: what every process of this device reads. */
const storage = {
  get: async (k: string) => keyring.get(k) ?? null,
  set: async (k: string, v: string) => void keyring.set(k, v),
  delete: async (k: string) => void keyring.delete(k),
  type: 'test',
};

type AdapterModule = typeof import('../remote-config-adapter.js');

/** A fresh load of the adapter module: the module state of a second rdc process. */
function process_(): Promise<AdapterModule> {
  vi.resetModules();
  return import('../remote-config-adapter.js');
}

function tokenStorage(wrappedCek: string) {
  const data = { token: 'rct_1', wrappedCek };
  return {
    withLease: <T>(_name: string, fn: (lease: unknown) => Promise<T>) =>
      fn({ data, token: data.token, sync: undefined, update: () => Promise.resolve() }),
  } as unknown as RemoteTokenStorage;
}

/** A split enrollment: the keyring holds the tagged device half, the server's wrap is under device || prf. */
async function fixture(mod: AdapterModule) {
  const device = randomBytes(32);
  const prf = randomBytes(32);
  const serverSecret = generateServerSecret();
  const cek = await generateCek();
  const joined = new Uint8Array(64);
  joined.set(device, 0);
  joined.set(prf, 32);
  const wrappedCek = await wrapCekForSlot(cek, joined, serverSecret);
  mockConfigServerFetch.mockResolvedValue({
    data: {
      server_secret: toBase64(serverSecret),
      sdk_derived: toBase64(randomBytes(32)),
      sdkEpoch: 1,
    },
  });
  keyring.set(KEY_ID, mod.deviceHalfSlotValue(toBase64(device)));
  return { device, prf: toBase64(prf), cek, wrappedCek };
}

function adapterOf(mod: AdapterModule, wrappedCek: string) {
  return new mod.RemoteConfigAdapter(remote, 'cfg', tokenStorage(wrappedCek), storage as never);
}

async function sameKey(a: CryptoKey, b: CryptoKey): Promise<boolean> {
  return toBase64(await exportAesKey(a)) === toBase64(await exportAesKey(b));
}

/** The keyring entries other than the slot itself: where a held PRF half is kept. */
function heldEntries(): string[] {
  return [...keyring.keys()].filter((k) => k !== KEY_ID);
}

describe('the PRF half window across processes', () => {
  beforeEach(() => {
    mockConfigServerFetch.mockReset();
    keyring.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('a half held by the tapping process opens the key in the next process', async () => {
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 15 * 60_000, Date.now(), storage);
    const second = await process_();
    expect(await sameKey(await adapterOf(second, f.wrappedCek).unwrapCek(), f.cek)).toBe(true);
  });

  it('the window ends on time in a later process', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.UTC(2026, 11, 18, 12, 0, 0);
    vi.setSystemTime(start);
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 60_000, start, storage);
    vi.setSystemTime(start + 59_000);
    const second = await process_();
    expect(await sameKey(await adapterOf(second, f.wrappedCek).unwrapCek(), f.cek)).toBe(true);
    vi.setSystemTime(start + 60_000);
    const third = await process_();
    await expect(adapterOf(third, f.wrappedCek).unwrapCek()).rejects.toBeInstanceOf(
      third.RemotePrfRequiredError
    );
  });

  it('an expired entry fails closed and is dropped', async () => {
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 60_000, Date.now() - 120_000, storage);
    const second = await process_();
    await expect(adapterOf(second, f.wrappedCek).unwrapCek()).rejects.toBeInstanceOf(
      second.RemotePrfRequiredError
    );
    expect(heldEntries()).toEqual([]);
  });

  it('a window longer than 60 minutes is held for 60 minutes at most', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const start = Date.UTC(2026, 11, 18, 12, 0, 0);
    vi.setSystemTime(start);
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 3 * 60 * 60_000, start, storage);
    vi.setSystemTime(start + 60 * 60_000);
    const second = await process_();
    await expect(adapterOf(second, f.wrappedCek).unwrapCek()).rejects.toBeInstanceOf(
      second.RemotePrfRequiredError
    );
  });

  it('an unreadable entry fails closed', async () => {
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 15 * 60_000, Date.now(), storage);
    const [entry] = heldEntries();
    expect(entry).toBeDefined();
    keyring.set(entry as string, 'not-a-sealed-entry');
    const second = await process_();
    await expect(adapterOf(second, f.wrappedCek).unwrapCek()).rejects.toBeInstanceOf(
      second.RemotePrfRequiredError
    );
  });

  it('a half held under another device half does not open (re-enrollment)', async () => {
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 15 * 60_000, Date.now(), storage);
    keyring.set(KEY_ID, first.deviceHalfSlotValue(toBase64(randomBytes(32))));
    const second = await process_();
    await expect(adapterOf(second, f.wrappedCek).unwrapCek()).rejects.toBeInstanceOf(
      second.RemotePrfRequiredError
    );
  });

  it('a cleared half is gone for every process', async () => {
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 15 * 60_000, Date.now(), storage);
    await first.clearPrfHalf(KEY_ID, storage);
    const second = await process_();
    await expect(adapterOf(second, f.wrappedCek).unwrapCek()).rejects.toBeInstanceOf(
      second.RemotePrfRequiredError
    );
  });

  it('the stored entry never carries the PRF half in the clear', async () => {
    const first = await process_();
    const f = await fixture(first);
    await first.holdPrfHalf(KEY_ID, f.prf, 15 * 60_000, Date.now(), storage);
    expect(heldEntries()).toHaveLength(1);
    expect([...keyring.values()].join('|')).not.toContain(f.prf);
  });

  it('isDeviceHalfSlot names only a tagged device half', async () => {
    const mod = await process_();
    expect(mod.isDeviceHalfSlot(mod.deviceHalfSlotValue('REVWSUNF'))).toBe(true);
    expect(mod.isDeviceHalfSlot('V0hPTEVTRUNSRVQ=')).toBe(false);
    expect(mod.isDeviceHalfSlot(null)).toBe(false);
  });
});

describe('an unsplit enrollment (control)', () => {
  beforeEach(() => {
    mockConfigServerFetch.mockReset();
    keyring.clear();
  });

  it('opens with its whole secret, holds no half and writes nothing beside the slot', async () => {
    const mod = await process_();
    const whole = randomBytes(64);
    const serverSecret = generateServerSecret();
    const cek = await generateCek();
    mockConfigServerFetch.mockResolvedValue({
      data: {
        server_secret: toBase64(serverSecret),
        sdk_derived: toBase64(randomBytes(32)),
        sdkEpoch: 1,
      },
    });
    keyring.set(KEY_ID, toBase64(whole));
    await mod.holdPrfHalf(KEY_ID, toBase64(randomBytes(32)), 15 * 60_000, Date.now(), storage);
    expect(heldEntries()).toEqual([]);
    const adapter = adapterOf(mod, await wrapCekForSlot(cek, whole, serverSecret));
    expect(await sameKey(await adapter.unwrapCek(), cek)).toBe(true);
  });
});
