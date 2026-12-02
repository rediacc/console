/**
 * HKDF Key Derivation (Web Crypto API)
 *
 * Used for:
 * - SDK time-windowed key derivation: HKDF(sdkMaster, epoch)
 * - Wrapping key derivation: HKDF(passkeySecret || serverSecret)
 */

import { ENCRYPTION_CONFIG } from './constants.js';

/** Extract ArrayBuffer from Uint8Array. */
function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

/**
 * Derive an AES-256-GCM key using HKDF-SHA256.
 *
 * @param inputKeyMaterial - The input key material (raw bytes)
 * @param salt - Salt for HKDF (raw bytes)
 * @param info - Context/application-specific info string
 * @param extractable - Whether the subkey can be exported (default false). Only a key whose raw bytes are read
 *   back asks for true: the CEK wrapping key (deriveWrappingKey) and the SDK epoch key (sdkDerive), in
 *   production and in the golden tests that pin them. A subkey that only encrypts and decrypts (run tail,
 *   AI conversation) stays non-extractable so a script in the page cannot read its bytes.
 * @returns Derived AES-256-GCM CryptoKey
 */
export async function hkdfDeriveKey(
  inputKeyMaterial: Uint8Array,
  salt: Uint8Array,
  info: string,
  extractable = false
): Promise<CryptoKey> {
  const hkdfKey = await crypto.subtle.importKey('raw', buf(inputKeyMaterial), 'HKDF', false, [
    'deriveKey',
  ]);

  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(salt),
      info: buf(new TextEncoder().encode(info)),
    },
    hkdfKey,
    { name: 'AES-GCM', length: ENCRYPTION_CONFIG.KEY_LENGTH_BITS },
    extractable,
    ['encrypt', 'decrypt']
  );
}

/**
 * Derive raw key bytes using HKDF-SHA256.
 *
 * @param inputKeyMaterial - The input key material (raw bytes)
 * @param salt - Salt for HKDF (raw bytes)
 * @param info - Context/application-specific info string
 * @returns Derived raw bytes (32 bytes / 256 bits)
 */
export async function hkdfDeriveRaw(
  inputKeyMaterial: Uint8Array,
  salt: Uint8Array,
  info: string
): Promise<Uint8Array> {
  const hkdfKey = await crypto.subtle.importKey('raw', buf(inputKeyMaterial), 'HKDF', false, [
    'deriveBits',
  ]);

  const derived = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(salt),
      info: buf(new TextEncoder().encode(info)),
    },
    hkdfKey,
    ENCRYPTION_CONFIG.KEY_LENGTH_BITS
  );

  return new Uint8Array(derived);
}

/**
 * Derive raw key bytes using HKDF-SHA256 from an HKDF key that is already imported, such as the
 * non-extractable companion of a CEK (cek-companions.ts). Same output as {@link hkdfDeriveRaw} over
 * the bytes that key was imported from.
 */
export async function hkdfDeriveRawFromKey(
  ikm: CryptoKey,
  salt: Uint8Array,
  info: string
): Promise<Uint8Array> {
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(salt),
      info: buf(new TextEncoder().encode(info)),
    },
    ikm,
    ENCRYPTION_CONFIG.KEY_LENGTH_BITS
  );
  return new Uint8Array(derived);
}
