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

import type { CekHandoffBlob } from '@rediacc/shared/config-crypto';
import { toBase64 } from '@rediacc/shared/config-crypto';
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
  token: string;
  storageKeyId: string;
  wrappedCek: string;
  storeId: string;
  apiUrl: string;
  configId?: string;
  teamId?: string;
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
 * device half that is empty or not a string, is refused before anything is stored.
 */
function checkSplit(payload: HandoffPayload): HandoffPayload {
  if (!('device_half' in payload)) return payload;
  const half: unknown = payload.device_half;
  if (typeof half !== 'string' || half === '' || payload.passkey_secret) {
    throw new ValidationError(
      t('commands.vault.enable.handoffUnreadable', { cmd: rdcCommand('vault enable') })
    );
  }
  return payload;
}
