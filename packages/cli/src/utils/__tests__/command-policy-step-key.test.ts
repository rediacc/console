/**
 * The step key and the PRF seal of a split enrollment's tap (worklist #9ff2a369, decision in item f24e79b8). The
 * step key derives from the config key, which a split device opens only with the PRF half a tap delivers; so the
 * step key is cached beside the device half, tagged with the content-key version, and read before the config key is
 * opened. A cache for another version is no cache, and the run falls back to opening the key (failing closed without
 * a held half). The tap's deps carry a PRF seal only for a device-half slot; an unsplit device behaves as before.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  keyring: new Map<string, string>(),
  unwrapCek: vi.fn(),
  configKeyVersion: vi.fn(),
  sliceStepKey: vi.fn(),
}));

vi.mock('../secure-storage.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getSecureStorage: () => ({
    get: (k: string) => Promise.resolve(m.keyring.get(k) ?? null),
    getSync: (k: string) => m.keyring.get(k) ?? null,
    set: (k: string, v: string) => Promise.resolve(void m.keyring.set(k, v)),
    delete: (k: string) => Promise.resolve(void m.keyring.delete(k)),
    type: 'test',
  }),
}));

const REMOTE = {
  apiUrl: 'https://portal.example',
  storeId: '00000000-0000-4000-8000-000000000001',
  configId: '00000000-0000-4000-8000-000000000002',
  storageKeyId: 'rdc:pk:split-step-1',
};

vi.mock('../../services/executor/proxy-slice-store.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openActiveRemote: () =>
    Promise.resolve({
      name: 'cfg',
      remote: REMOTE,
      adapter: { unwrapCek: m.unwrapCek, configKeyVersion: m.configKeyVersion },
    }),
  activeSliceStore: () =>
    Promise.resolve({ storeId: REMOTE.storeId, configId: REMOTE.configId, teamId: null }),
}));

vi.mock('../../services/executor/proxy-slice.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  sliceStepKey: m.sliceStepKey,
}));

import { randomBytes, toBase64 } from '@rediacc/shared/config-crypto';
import { clearSealKeyCache } from '../../adapters/config-seal-key.js';
import {
  deviceHalfSlotValue,
  RemotePrfRequiredError,
} from '../../adapters/remote-config-adapter.js';
import { storeStepKey } from '../../services/approval/device-half-store.js';
import { defaultTapDeps } from '../command-policy.js';

const storage = {
  get: async (k: string) => m.keyring.get(k) ?? null,
  set: async (k: string, v: string) => void m.keyring.set(k, v),
  delete: async (k: string) => void m.keyring.delete(k),
  type: 'test',
};

function stepKeyAt(version: number) {
  return {
    key: new Uint8Array(32).fill(version),
    configId: REMOTE.configId,
    configKeyVersion: version,
  };
}

function splitDevice(): Uint8Array {
  const device = randomBytes(32);
  m.keyring.set(REMOTE.storageKeyId, deviceHalfSlotValue(toBase64(device)));
  return device;
}

beforeEach(() => {
  m.keyring.clear();
  clearSealKeyCache();
  m.unwrapCek.mockReset();
  m.configKeyVersion.mockReset();
  m.sliceStepKey.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe('the step key of a split enrollment', () => {
  it('raises from the cached step key without the PRF half', async () => {
    const device = splitDevice();
    await storeStepKey(storage, REMOTE.storageKeyId, device, stepKeyAt(3));
    m.configKeyVersion.mockResolvedValue(3);
    m.unwrapCek.mockRejectedValue(new RemotePrfRequiredError('cfg'));
    const deps = await defaultTapDeps(REMOTE.storageKeyId);
    expect(await deps.stepKey()).toEqual(stepKeyAt(3));
    expect(m.unwrapCek).not.toHaveBeenCalled();
  });

  it('a cache for a stale configKeyVersion falls back to opening the key, which fails closed', async () => {
    const device = splitDevice();
    await storeStepKey(storage, REMOTE.storageKeyId, device, stepKeyAt(3));
    m.configKeyVersion.mockResolvedValue(4);
    m.unwrapCek.mockRejectedValue(new RemotePrfRequiredError('cfg'));
    const deps = await defaultTapDeps(REMOTE.storageKeyId);
    await expect(deps.stepKey()).rejects.toBeInstanceOf(RemotePrfRequiredError);
    expect(m.unwrapCek).toHaveBeenCalledTimes(1);
  });

  it('an opening of the config key caches the step key it derived for the next raise', async () => {
    splitDevice();
    m.configKeyVersion.mockResolvedValue(5);
    m.unwrapCek.mockResolvedValueOnce({} as CryptoKey);
    m.sliceStepKey.mockResolvedValueOnce(stepKeyAt(5));
    const deps = await defaultTapDeps(REMOTE.storageKeyId);
    expect(await deps.stepKey()).toEqual(stepKeyAt(5));
    // The window ended: the key no longer opens, and the cached step key still raises.
    m.unwrapCek.mockRejectedValue(new RemotePrfRequiredError('cfg'));
    expect(await deps.stepKey()).toEqual(stepKeyAt(5));
    expect(m.unwrapCek).toHaveBeenCalledTimes(1);
    expect([...m.keyring.values()].join('|')).not.toContain(toBase64(stepKeyAt(5).key));
  });

  it('a step key cached under another device half is no cache', async () => {
    splitDevice();
    await storeStepKey(storage, REMOTE.storageKeyId, randomBytes(32), stepKeyAt(3));
    m.configKeyVersion.mockResolvedValue(3);
    m.unwrapCek.mockRejectedValue(new RemotePrfRequiredError('cfg'));
    const deps = await defaultTapDeps(REMOTE.storageKeyId);
    await expect(deps.stepKey()).rejects.toBeInstanceOf(RemotePrfRequiredError);
  });
});

describe('the tap deps', () => {
  it('carry a PRF seal for a device-half slot', async () => {
    splitDevice();
    const deps = await defaultTapDeps(REMOTE.storageKeyId);
    expect(deps.prfSeal?.storageKeyId).toBe(REMOTE.storageKeyId);
    expect(typeof deps.prfSeal?.publicKey).toBe('string');
  });

  it('carry no PRF seal for a whole slot secret', async () => {
    m.keyring.set(REMOTE.storageKeyId, toBase64(randomBytes(64)));
    const deps = await defaultTapDeps(REMOTE.storageKeyId);
    expect(deps.prfSeal).toBeUndefined();
  });
});

describe('an unsplit device (control)', () => {
  it('opens the key for every step key, reads no version and caches nothing', async () => {
    m.keyring.set(REMOTE.storageKeyId, toBase64(randomBytes(64)));
    m.unwrapCek.mockResolvedValue({} as CryptoKey);
    m.sliceStepKey.mockResolvedValue(stepKeyAt(2));
    const deps = await defaultTapDeps(REMOTE.storageKeyId);
    expect(await deps.stepKey()).toEqual(stepKeyAt(2));
    expect(await deps.stepKey()).toEqual(stepKeyAt(2));
    expect(m.unwrapCek).toHaveBeenCalledTimes(2);
    expect(m.configKeyVersion).not.toHaveBeenCalled();
    expect([...m.keyring.keys()]).toEqual([REMOTE.storageKeyId]);
  });
});
