/**
 * The incident-report signature check both the account server and the CLI run (PLAN-forensics-reports
 * D3, PLAN-post-quantum S6). A report is signed over its canonical bytes. An Ed25519 report key is a
 * base64 SPKI and its signature covers the bytes as they are; an ML-DSA-65 report key is the raw
 * 1952-byte key, base64, its signature is made under the `rediacc/report/v1` context, and the bytes
 * must name the key's id as their top-level `keyId`. Both verify during the cutover window.
 */
import { fromBase64 } from '../config-crypto/aes.js';
import {
  importMldsaPublicKey,
  isMldsaPublicKey,
  mldsaVerify,
  payloadKeyIdHolds,
} from '../config-crypto/mldsa65.js';

/**
 * Whether `signatureB64` is the report key's signature over `bytes`. Null when the key itself does
 * not import (neither an Ed25519 SPKI nor a raw ML-DSA-65 key); false for any other fault.
 */
export async function reportSignatureHolds(
  publicKeyB64: string,
  bytes: Uint8Array,
  signatureB64: string
): Promise<boolean | null> {
  let signature: Uint8Array;
  try {
    signature = fromBase64(signatureB64);
  } catch {
    return false;
  }
  if (isMldsaPublicKey(publicKeyB64)) {
    const key = await importMldsaPublicKey(publicKeyB64).catch(() => null);
    if (!key) return null;
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return false;
    }
    return payloadKeyIdHolds(text, key.keyId) && mldsaVerify('report', key, bytes, signature);
  }
  let key: CryptoKey;
  try {
    key = await crypto.subtle.importKey(
      'spki',
      fromBase64(publicKeyB64) as Uint8Array<ArrayBuffer>,
      { name: 'Ed25519' },
      false,
      ['verify']
    );
  } catch {
    return null;
  }
  try {
    return await crypto.subtle.verify(
      'Ed25519',
      key,
      signature as Uint8Array<ArrayBuffer>,
      bytes as Uint8Array<ArrayBuffer>
    );
  } catch {
    return false;
  }
}
