/**
 * What a split enrollment (PLAN-cli-approval-tap D8) keeps beside its device half, so the PRF half window and the
 * step key outlive the rdc process that took the tap (worklist #9ff2a369, decision in item f24e79b8).
 *
 * - The keyring value of the slot is the device half, tagged (`deviceHalfSlotValue`); an untagged value is a whole
 *   slot secret and nothing here applies to it.
 * - The PRF half a tap brought back is kept under `rdc:prf-half:<storageKeyId>` with the instant it was held and its
 *   expiry (the approver's window, at most `PRF_HOLD_MAX_MS`). An expired, unreadable or foreign entry is no half
 *   held: it is deleted and the caller fails closed.
 * - The step key (`rediacc-step-value-v1` of the config's content key) is kept under `rdc:step-key:<storageKeyId>`,
 *   tagged with the config and content-key version it was derived at, so a split device can raise a tap without the
 *   PRF half that tap is meant to deliver. A version other than the store's is no cache.
 *
 * Both entries are AES-256-GCM sealed under a key derived from the device half (HKDF, one label per purpose), with
 * the purpose and the storageKeyId as AAD: an entry opens only beside the device half it was written under, so a
 * re-enrollment (a new device half) or a sign-out (the slot deleted) leaves every older entry unopenable. Nothing
 * here is printed or logged; byte buffers are zeroed once used.
 */

import type { StepKey, StepKeyRef } from '@rediacc/shared/advisory';
import { fromBase64, hkdfDeriveKey, toBase64 } from '@rediacc/shared/config-crypto';
import { openString, sealString } from '../../adapters/config-seal-key.js';
import { getSecureStorage, type SecureStorage } from '../../utils/secure-storage.js';

/** The longest a PRF half is held, whatever window the approver chose (the largest window choice, D5). */
export const PRF_HOLD_MAX_MS = 60 * 60_000;

/** The keyring value of a split enrollment names its device half with this tag; an untagged value is a whole slot secret. */
const DEVICE_HALF_TAG = 'device-half:v1:';

const PRF_PREFIX = 'rdc:prf-half:';
const STEP_PREFIX = 'rdc:step-key:';
const SEAL_LABEL = 'rdc-device-half-store-v1|';

type Purpose = 'prf-half' | 'step-key';

/** The keyring value that stores a device half (base64) as a device half, never as a whole slot secret. */
export function deviceHalfSlotValue(deviceHalfBase64: string): string {
  return `${DEVICE_HALF_TAG}${deviceHalfBase64}`;
}

/** Whether a keyring value is a tagged device half (a split enrollment). */
export function isDeviceHalfSlot(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(DEVICE_HALF_TAG);
}

/** The device half bytes of a tagged keyring value; null for a whole slot secret or no value. The caller zeroes them. */
export function deviceHalfOf(value: string | null | undefined): Uint8Array | null {
  if (!isDeviceHalfSlot(value)) return null;
  const half = fromBase64(value.slice(DEVICE_HALF_TAG.length));
  return half.byteLength > 0 ? half : null;
}

function sealKey(deviceHalf: Uint8Array, purpose: Purpose): Promise<CryptoKey> {
  return hkdfDeriveKey(deviceHalf, new Uint8Array(0), `${SEAL_LABEL}${purpose}`);
}

function aadOf(purpose: Purpose, storageKeyId: string): string {
  return `${purpose}|${storageKeyId}`;
}

async function sealEntry(
  deviceHalf: Uint8Array,
  purpose: Purpose,
  storageKeyId: string,
  body: Record<string, unknown>
): Promise<string> {
  return sealString(
    await sealKey(deviceHalf, purpose),
    JSON.stringify(body),
    aadOf(purpose, storageKeyId)
  );
}

/** The opened body of an entry, or null when it does not open under this device half or does not parse. */
async function openEntry(
  deviceHalf: Uint8Array,
  purpose: Purpose,
  storageKeyId: string,
  sealed: string
): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = JSON.parse(
      await openString(await sealKey(deviceHalf, purpose), sealed, aadOf(purpose, storageKeyId))
    );
    return body !== null && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

// ─── The PRF half window ────────────────────────────────────────────────

/**
 * Keep `prfHalf` for `windowMs` (capped at `PRF_HOLD_MAX_MS`), sealed under `deviceHalf`. A non-positive window
 * keeps nothing and drops what was held.
 */
export async function storePrfHalf(
  storage: SecureStorage,
  storageKeyId: string,
  deviceHalf: Uint8Array,
  prfHalf: Uint8Array,
  windowMs: number,
  now: number
): Promise<void> {
  if (!(windowMs > 0)) {
    await dropPrfHalf(storage, storageKeyId);
    return;
  }
  const sealed = await sealEntry(deviceHalf, 'prf-half', storageKeyId, {
    half: toBase64(prfHalf),
    heldAt: now,
    expiresAt: now + Math.min(windowMs, PRF_HOLD_MAX_MS),
  });
  await storage.set(`${PRF_PREFIX}${storageKeyId}`, sealed);
}

function isInstant(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/**
 * The PRF half held for `storageKeyId` at `now`, or undefined. An entry that does not open under `deviceHalf`, does
 * not parse, has expired, claims a window longer than `PRF_HOLD_MAX_MS` or was held after `now` is deleted and
 * counts as none. The caller zeroes the bytes it gets.
 */
export async function loadPrfHalf(
  storage: SecureStorage,
  storageKeyId: string,
  deviceHalf: Uint8Array,
  now: number
): Promise<Uint8Array | undefined> {
  const sealed = await storage.get(`${PRF_PREFIX}${storageKeyId}`);
  if (sealed === null) return undefined;
  const body = await openEntry(deviceHalf, 'prf-half', storageKeyId, sealed);
  const { half, heldAt, expiresAt } = body ?? {};
  const live =
    typeof half === 'string' &&
    isInstant(heldAt) &&
    isInstant(expiresAt) &&
    heldAt <= now &&
    now < expiresAt &&
    expiresAt - heldAt <= PRF_HOLD_MAX_MS;
  if (!live) {
    await dropPrfHalf(storage, storageKeyId);
    return undefined;
  }
  const bytes = fromBase64(half);
  if (bytes.byteLength > 0) return bytes;
  await dropPrfHalf(storage, storageKeyId);
  return undefined;
}

/** Delete the held PRF half of `storageKeyId` (window end, an unreadable entry, sign-out, re-enrollment). */
export function dropPrfHalf(storage: SecureStorage, storageKeyId: string): Promise<void> {
  return storage.delete(`${PRF_PREFIX}${storageKeyId}`);
}

// ─── The cached step key ────────────────────────────────────────────────

/** Keep the step key of a split enrollment, sealed under its device half and tagged with its config and key version. */
export async function storeStepKey(
  storage: SecureStorage,
  storageKeyId: string,
  deviceHalf: Uint8Array,
  stepKey: StepKey
): Promise<void> {
  const sealed = await sealEntry(deviceHalf, 'step-key', storageKeyId, {
    key: toBase64(stepKey.key),
    configId: stepKey.configId,
    configKeyVersion: stepKey.configKeyVersion,
  });
  await storage.set(`${STEP_PREFIX}${storageKeyId}`, sealed);
}

/**
 * The cached step key of `storageKeyId` when it was derived for `ref` (the same config at the same content-key
 * version), else undefined. An entry for another version is kept (it is replaced at the next opening); one that does
 * not open or does not parse is deleted.
 */
export async function loadStepKey(
  storage: SecureStorage,
  storageKeyId: string,
  deviceHalf: Uint8Array,
  ref: StepKeyRef
): Promise<StepKey | undefined> {
  const sealed = await storage.get(`${STEP_PREFIX}${storageKeyId}`);
  if (sealed === null) return undefined;
  const body = await openEntry(deviceHalf, 'step-key', storageKeyId, sealed);
  const { key, configId, configKeyVersion } = body ?? {};
  if (typeof key !== 'string' || typeof configId !== 'string' || !isInstant(configKeyVersion)) {
    await storage.delete(`${STEP_PREFIX}${storageKeyId}`);
    return undefined;
  }
  if (configId !== ref.configId || configKeyVersion !== ref.configKeyVersion) return undefined;
  return { key: fromBase64(key), configId, configKeyVersion };
}

/**
 * Delete everything kept beside the device half of `storageKeyId`: the held PRF half and the cached step key. For
 * sign-out and re-enrollment; an entry left behind would not open under a new device half anyway.
 */
export async function clearDeviceHalfStore(
  storageKeyId: string,
  storage: SecureStorage = getSecureStorage()
): Promise<void> {
  await dropPrfHalf(storage, storageKeyId);
  await storage.delete(`${STEP_PREFIX}${storageKeyId}`);
}

/**
 * Delete the slot secret of `storageKeyId`, and when it is a device half, the PRF half and step key kept beside it.
 * Every path that deletes a slot goes through here (sign-out, unlink, a failed or replaced enrollment); a whole slot
 * secret is deleted alone, as before.
 */
export async function deleteSlotSecret(
  storageKeyId: string,
  storage: SecureStorage = getSecureStorage()
): Promise<void> {
  if (isDeviceHalfSlot(await storage.get(storageKeyId))) {
    await clearDeviceHalfStore(storageKeyId, storage);
  }
  await storage.delete(storageKeyId);
}
