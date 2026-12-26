/**
 * The slot secret and the device CEK of the remote config adapter: the PRF half a tap holds for an
 * elevation window, the join of a split enrollment's device half with it, and the derivation of the
 * CEK from the slot secret and the server secret (split out of remote-config-adapter.ts, which
 * re-exports the PRF half API).
 */

import { fromBase64, toBase64 } from '@rediacc/shared/config-crypto';
import {
  deviceHalfOf,
  dropPrfHalf,
  loadPrfHalf,
  storePrfHalf,
} from '../services/approval/device-half-store.js';
import type { RemoteConfig } from '../types/index.js';
import {
  getSecureStorage,
  type SecureStorage,
  type SyncReadableSecureStorage,
} from '../utils/secure-storage.js';
import { clearSealKeyCache, readCachedSecret } from './config-seal-key.js';
import { RemoteStaleSlotError } from './remote-config-errors.js';
import { unwrapDeviceCek } from './remote-config-support.js';
import type { RemoteTokenStorage, TokenLease } from './remote-token-storage.js';

/** True for the storage `getSecureStorage()` hands out (the only one that also reads synchronously); false for an injected one. */
function isProcessStorage(storage: SecureStorage): storage is SyncReadableSecureStorage {
  return typeof (storage as Partial<SyncReadableSecureStorage>).getSync === 'function';
}

/** A gated command asked for the config key with no fresh PRF half held: fail closed, a tap on the approve page refreshes it. */
export class RemotePrfRequiredError extends Error {
  constructor(readonly configName: string) {
    super(`A passkey approval is required to open the key for config "${configName}"`);
    this.name = 'RemotePrfRequiredError';
  }
}

/**
 * Hold a PRF half for the elevation window, in the secure storage beside the device half it joins
 * (services/approval/device-half-store.ts), so every rdc process of this device opens the config key with it
 * until the window ends. A non-positive window holds nothing, and so does a slot that is not a device half (an
 * unsplit enrollment needs no PRF half). The decoded bytes are zeroed once stored.
 */
export async function holdPrfHalf(
  storageKeyId: string,
  prfHalfBase64: string,
  windowMs: number,
  now: number = Date.now(),
  storage: SecureStorage = getSecureStorage()
): Promise<void> {
  const device = deviceHalfOf(await storage.get(storageKeyId));
  if (!device) {
    await dropPrfHalf(storage, storageKeyId);
    return;
  }
  const half = fromBase64(prfHalfBase64);
  try {
    await storePrfHalf(storage, storageKeyId, device, half, windowMs, now);
  } finally {
    half.fill(0);
    device.fill(0);
  }
}

/** Drop the held PRF half (window end, sign-out, re-enrollment), for every process of this device. */
export function clearPrfHalf(
  storageKeyId: string,
  storage: SecureStorage = getSecureStorage()
): Promise<void> {
  return dropPrfHalf(storage, storageKeyId);
}

/**
 * The slot secret a keyring value opens the config key with. A whole slot secret (unsplit enrollment)
 * stands as it is. A device half is joined with the PRF half held for the current window, read from
 * `storage` uncached so a window another process opened or closed is seen, and with none held (never
 * refreshed, the window ended, or an entry that does not open under this device half) the call fails
 * closed: the device half alone is never a slot secret.
 */
async function slotSecretOf(
  value: string | null,
  storage: SecureStorage,
  storageKeyId: string,
  configName: string,
  now: number
): Promise<string | null> {
  const device = deviceHalfOf(value);
  if (!device) return value;
  let prf: Uint8Array | undefined;
  try {
    prf = await loadPrfHalf(storage, storageKeyId, device, now);
    if (!prf) throw new RemotePrfRequiredError(configName);
    const joined = new Uint8Array(device.byteLength + prf.byteLength);
    joined.set(device, 0);
    joined.set(prf, device.byteLength);
    try {
      return toBase64(joined);
    } finally {
      joined.fill(0);
    }
  } finally {
    prf?.fill(0);
    device.fill(0);
  }
}

/** What a CEK derivation reads of its adapter: the pointer, the config, and the two storages. */
export interface SlotContext {
  remote: RemoteConfig;
  configName: string;
  secureStorage: SecureStorage;
  tokenStorage: RemoteTokenStorage;
}

/** Whether this device enrolled the config (the marker beside its token file); true when that cannot be read, so the key-gone wording stands (RemotePasskeySecretMissingError). */
async function enrolledHere(ctx: SlotContext): Promise<boolean> {
  try {
    return await ctx.tokenStorage.enrolledHere(ctx.configName);
  } catch {
    return true;
  }
}

/**
 * Derive CEK from the slot secret + server_secret. The slot secret is the keyring value as it is
 * for an unsplit enrollment, and for a split one its device half joined with the PRF half held for
 * the window (slotSecretOf), failing closed with RemotePrfRequiredError when none is held, so every
 * opening of a split enrollment's key needs a refreshed PRF half. The process's own secure storage
 * (the one `getSecureStorage()` hands out, the only one that reads synchronously) is read through
 * the per-process cache of config-seal-key.ts, which the token file's seal shares, so one operation
 * reads the keyring value once (D9). A secret that fails to open the CEK is read again once,
 * uncached: another step of this process may have replaced it since it was cached (an absence is
 * never cached, so a missing secret needs no second read). An injected storage is read directly.
 * Key material is never logged.
 */
export async function deriveDeviceCek(
  ctx: SlotContext,
  serverSecret: Uint8Array,
  lease: TokenLease
) {
  const { storageKeyId } = ctx.remote;
  const unwrap = async (value: string | null) =>
    unwrapDeviceCek(
      await slotSecretOf(value, ctx.secureStorage, storageKeyId, ctx.configName, Date.now()),
      serverSecret,
      lease.data?.wrappedCek,
      ctx.configName,
      () => enrolledHere(ctx)
    );
  if (!isProcessStorage(ctx.secureStorage)) {
    return unwrap(await ctx.secureStorage.get(storageKeyId));
  }
  try {
    return await unwrap(await readCachedSecret(storageKeyId));
  } catch (error) {
    if (!(error instanceof RemoteStaleSlotError)) throw error;
    clearSealKeyCache();
    return unwrap(await readCachedSecret(storageKeyId));
  }
}
