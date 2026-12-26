/**
 * Companion keys of a non-extractable CEK.
 *
 * The browser holds its session CEK as a non-extractable AES-GCM key (PLAN-config-unlock-security
 * G1): page script can encrypt and decrypt with it while the config is unlocked, and cannot copy
 * its bytes. Several derivations in this package start from the CEK BYTES rather than the AES key:
 * the HMAC tag, the field-commitment and pointer-blinding keys, the policy key. Each one is an HKDF
 * or HMAC operation over those bytes, so the custodian that imports the CEK imports the same bytes
 * twice more, also non-extractable: once as an HKDF key and once as an HMAC-SHA256 key. Those two
 * travel with the AES key and are found here by the AES key's identity.
 *
 * A key with no companions (the CLI, the server, a page-local ceremony key) is extractable, and the
 * helpers below fall back to reading its bytes, so callers need not know which kind they hold.
 *
 * `wrap` is the one operation that needs the bytes themselves (sealing the CEK under a slot's
 * wrapping key); the custodian that still holds them supplies it.
 */

import { exportAesKey } from './aes.js';
import { HMAC_ALGORITHM } from './constants.js';

export interface CekCompanions {
  /** HKDF-SHA256 key over the CEK bytes (`deriveBits`, `deriveKey`), non-extractable. */
  ikm: CryptoKey;
  /** HMAC-SHA256 key over the CEK bytes (`sign`, `verify`), non-extractable. */
  mac: CryptoKey;
  /** AES-GCM encrypt the CEK bytes under `wrappingKey`: base64(iv + ciphertext). */
  wrap?: (wrappingKey: CryptoKey) => Promise<string>;
}

const companions = new WeakMap<CryptoKey, CekCompanions>();

function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/** A key that holds neither extractable bytes nor companions cannot serve a byte derivation. */
export class CekCompanionsMissingError extends Error {
  constructor() {
    super('The CEK is non-extractable and carries no companion keys for this derivation');
    this.name = 'CekCompanionsMissingError';
  }
}

/** Record the companions of `cek` (a structured clone is a new object: attach on each side). */
export function attachCekCompanions(cek: CryptoKey, value: CekCompanions): void {
  companions.set(cek, value);
}

/** The companions attached to `cek`, if any. */
export function cekCompanions(cek: CryptoKey): CekCompanions | undefined {
  return companions.get(cek);
}

/** Import CEK bytes as the HKDF and HMAC companions, both non-extractable. */
export async function importCekCompanions(raw: Uint8Array): Promise<CekCompanions> {
  const [ikm, mac] = await Promise.all([
    crypto.subtle.importKey('raw', buf(raw), 'HKDF', false, ['deriveBits', 'deriveKey']),
    crypto.subtle.importKey('raw', buf(raw), { name: 'HMAC', hash: HMAC_ALGORITHM }, false, [
      'sign',
      'verify',
    ]),
  ]);
  return { ikm, mac };
}

/** Import CEK bytes as a non-extractable AES-256-GCM key with its companions attached. */
export async function importNonExtractableCek(raw: Uint8Array): Promise<CryptoKey> {
  const [cek, value] = await Promise.all([
    crypto.subtle.importKey('raw', buf(raw), { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]),
    importCekCompanions(raw),
  ]);
  attachCekCompanions(cek, value);
  return cek;
}

/** Read the bytes of an extractable key; a non-extractable one without companions refuses. */
function readBytes(key: CryptoKey): Promise<Uint8Array> {
  if (!key.extractable) return Promise.reject(new CekCompanionsMissingError());
  return exportAesKey(key);
}

/** The HKDF key over `cek`'s bytes: its companion, or imported from the bytes of an extractable key. */
export async function cekIkmKey(cek: CryptoKey): Promise<CryptoKey> {
  const attached = companions.get(cek);
  if (attached) return attached.ikm;
  const raw = await readBytes(cek);
  try {
    return await crypto.subtle.importKey('raw', buf(raw), 'HKDF', false, [
      'deriveBits',
      'deriveKey',
    ]);
  } finally {
    raw.fill(0);
  }
}

/** The HMAC-SHA256 key over `cek`'s bytes: its companion, or imported from an extractable key. */
export async function cekMacKey(cek: CryptoKey): Promise<CryptoKey> {
  const attached = companions.get(cek);
  if (attached) return attached.mac;
  const raw = await readBytes(cek);
  try {
    return await crypto.subtle.importKey(
      'raw',
      buf(raw),
      { name: 'HMAC', hash: HMAC_ALGORITHM },
      false,
      ['sign', 'verify']
    );
  } finally {
    raw.fill(0);
  }
}
