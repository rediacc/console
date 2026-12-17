/**
 * Device credential split (D8): the keyring holds only the device half; a gated command opens the
 * config key only with a PRF half refreshed through the approve page and held for the window.
 * Crypto is real; storage is an in-memory stub.
 */
import {
  cekWrap,
  deriveWrappingKey,
  exportAesKey,
  generateCek,
  generateServerSecret,
  randomBytes,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { deviceHalfOf } from '../../commands/config-remote-enable.js';
import type { RemoteConfig } from '../../types/index.js';
import {
  clearPrfHalf,
  holdPrfHalf,
  RemoteConfigAdapter,
  RemotePrfRequiredError,
} from '../remote-config-adapter.js';

const KEY_ID = 'key-split-1';
const remote = {
  apiUrl: 'https://x.invalid',
  storeId: 's',
  configId: 'c',
  storageKeyId: KEY_ID,
} as RemoteConfig;

async function fixture() {
  const device = randomBytes(32);
  const prf = randomBytes(32);
  const serverSecret = generateServerSecret();
  const cek = await generateCek();
  const joined = new Uint8Array(64);
  joined.set(device, 0);
  joined.set(prf, 32);
  const gatedWrappedCek = await cekWrap(cek, await deriveWrappingKey(joined, serverSecret));
  const store = new Map<string, string>([[KEY_ID, toBase64(device)]]);
  const secureStorage = {
    get: async (k: string) => store.get(k) ?? null,
    set: async (k: string, v: string) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
  };
  const adapter = new RemoteConfigAdapter(remote, 'cfg', {} as never, secureStorage as never);
  return { adapter, prf: toBase64(prf), serverSecret, cek, gatedWrappedCek };
}

describe('device credential split', () => {
  beforeEach(() => clearPrfHalf(KEY_ID));

  it('stores only the device half at enrollment', () => {
    expect(deviceHalfOf({ passkey_secret: 'full', device_half: 'dev' } as never)).toBe('dev');
    expect(deviceHalfOf({ passkey_secret: 'full' } as never)).toBe('full');
  });

  it('the keyring half alone fails to derive for a gated command', async () => {
    const f = await fixture();
    await expect(
      f.adapter.deriveGatedCek(f.serverSecret, f.gatedWrappedCek)
    ).rejects.toBeInstanceOf(RemotePrfRequiredError);
  });

  it('a fresh PRF half derives the gated key', async () => {
    const f = await fixture();
    holdPrfHalf(KEY_ID, f.prf, 60_000, 1_000);
    const key = await f.adapter.deriveGatedCek(f.serverSecret, f.gatedWrappedCek, 2_000);
    expect(toBase64(await exportAesKey(key))).toBe(toBase64(await exportAesKey(f.cek)));
  });

  it('an expired window fails closed and drops the held half', async () => {
    const f = await fixture();
    holdPrfHalf(KEY_ID, f.prf, 60_000, 1_000);
    await expect(
      f.adapter.deriveGatedCek(f.serverSecret, f.gatedWrappedCek, 61_000)
    ).rejects.toBeInstanceOf(RemotePrfRequiredError);
    // Even a clock that goes back finds nothing held.
    await expect(
      f.adapter.deriveGatedCek(f.serverSecret, f.gatedWrappedCek, 2_000)
    ).rejects.toBeInstanceOf(RemotePrfRequiredError);
  });

  it('a wrong PRF half does not derive', async () => {
    const f = await fixture();
    holdPrfHalf(KEY_ID, toBase64(randomBytes(32)), 60_000, 1_000);
    await expect(
      f.adapter.deriveGatedCek(f.serverSecret, f.gatedWrappedCek, 2_000)
    ).rejects.toThrow();
  });
});
