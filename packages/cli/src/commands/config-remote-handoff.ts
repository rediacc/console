/**
 * Handoff payload contract + X25519 helpers for `vault enable` and
 * `vault rotate-key`.
 *
 * Lives in its own module so the round-trip contract test can import the
 * payload shape and decrypt path without dragging in commander. The portal
 * side produces this payload (sealed with cekHandoffEncrypt to the X25519
 * public key the CLI puts in the link fragment, then posted to the server
 * relay; see config-remote-relay.ts); its mirror fixture lives at
 * `private/account/web/src/lib/__tests__/config-handoff.test.ts`, keep the
 * two textually identical.
 */

import type { StepKey } from '@rediacc/shared/advisory';
import type { CekHandoffBlob } from '@rediacc/shared/config-crypto';
import { fromBase64, toBase64 } from '@rediacc/shared/config-crypto';
import { t } from '../i18n/index.js';
import { rdcCommand } from '../services/config/config-name.js';
import { ValidationError } from '../utils/errors.js';

/**
 * What one enrollment hands this device, whichever way it was obtained: the portal handoff carries
 * it sealed, and the machine-secret path derives the wrapping secret locally and builds the same shape.
 * `configId` is absent for a fresh (zero-config) store, the CLI then mints one from the local
 * config's id and seeds the store on enable. A split enrollment (PLAN-cli-approval-tap D8) names its device
 * half in `device_half` and leaves `passkey_secret` empty: the PRF half never travels in a handoff.
 */
export interface DeviceCredentials {
  passkey_secret: string;
  /** The device half of a split enrollment (base64); present only with an empty `passkey_secret`. */
  device_half?: string;
  /**
   * The config's step key (`rediacc-step-value-v1` of its content key), present only beside `device_half`: a split
   * device cannot derive it without the PRF half, and needs it to raise the tap that delivers that half.
   */
  step_key?: HandoffStepKey;
  token: string;
  storageKeyId: string;
  wrappedCek: string;
  storeId: string;
  apiUrl: string;
  configId?: string;
  teamId?: string;
}

/** A step key as a handoff carries it: the 32 key bytes in base64, and the config and content-key version it belongs to. */
export interface HandoffStepKey {
  key: string;
  configId: string;
  configKeyVersion: number;
}

/** Bytes of a step key (HKDF-SHA256 output). */
const STEP_KEY_BYTES = 32;

function unreadableHandoff(): ValidationError {
  return new ValidationError(
    t('commands.vault.enable.handoffUnreadable', { cmd: rdcCommand('vault enable') })
  );
}

/**
 * The step key a split handoff carries, decoded; undefined when it carries none. A step key beside no device half,
 * one whose key is not 32 bytes, whose config id is empty or differs from the handoff's, or whose version is not a
 * non-negative integer is refused before anything is stored. The caller zeroes the key bytes.
 */
export function handoffStepKeyOf(payload: DeviceCredentials): StepKey | undefined {
  if (!('step_key' in payload)) return undefined;
  const value: unknown = payload.step_key;
  if (payload.device_half === undefined || value === null || typeof value !== 'object') {
    throw unreadableHandoff();
  }
  const { key, configId, configKeyVersion } = value as Record<string, unknown>;
  const valid =
    typeof key === 'string' &&
    typeof configId === 'string' &&
    configId !== '' &&
    (payload.configId === undefined || payload.configId === configId) &&
    typeof configKeyVersion === 'number' &&
    Number.isSafeInteger(configKeyVersion) &&
    configKeyVersion >= 0;
  if (!valid) throw unreadableHandoff();
  const bytes = fromBase64(key);
  if (bytes.byteLength !== STEP_KEY_BYTES) {
    bytes.fill(0);
    throw unreadableHandoff();
  }
  return { key: bytes, configId, configKeyVersion };
}

/** Decrypted handoff payload from the portal: the device credentials, plus the nonce that ties them to this run. */
export interface HandoffPayload extends DeviceCredentials {
  /** The nonce from the link fragment, echoed inside the sealed plaintext; the relay refuses any other value. */
  handoffNonce: string;
}

export function generateX25519KeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: 'X25519' }, true, ['deriveBits']);
}

export async function exportPublicKeyBase64(publicKey: CryptoKey): Promise<string> {
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', publicKey));
  return toBase64(spki);
}

export async function decryptHandoff(
  encryptedBlob: CekHandoffBlob,
  privateKey: CryptoKey
): Promise<HandoffPayload> {
  const { cekHandoffDecrypt } = await import('@rediacc/shared/config-crypto');
  let plainBytes: Uint8Array;
  try {
    plainBytes = await cekHandoffDecrypt(encryptedBlob, privateKey);
  } catch (error) {
    // The blob was sealed against a public key this process did not generate, so the AES-GCM tag fails: a relay-side or link-tampering swap, since the server only accepts a blob for the key hash this run registered. Raw, this surfaced as "OperationError: The operation failed for an operation-specific reason".
    throw new ValidationError(
      t('commands.vault.handoffUndecryptable', {
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
  const json = new TextDecoder().decode(plainBytes);
  return checkSplit(JSON.parse(json) as HandoffPayload);
}

/**
 * A split payload carries a non-empty string `device_half` and no whole slot secret; one that carries both, or a
 * device half that is empty or not a string, is refused before anything is stored, and so is a step key that
 * `handoffStepKeyOf` refuses (one on an unsplit payload among them).
 */
function checkSplit(payload: HandoffPayload): HandoffPayload {
  if ('device_half' in payload) {
    const half: unknown = payload.device_half;
    if (typeof half !== 'string' || half === '' || payload.passkey_secret) {
      throw unreadableHandoff();
    }
  }
  handoffStepKeyOf(payload)?.key.fill(0);
  return payload;
}
