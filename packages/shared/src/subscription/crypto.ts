/**
 * Subscription Crypto
 *
 * Signature verification for subscription blobs, repo licences and delegation certificates: Ed25519, and ML-DSA-65 per purpose (agent/plans/PLAN-post-quantum.md S6). Between cutover steps 2 and 6 a registered key of either algorithm verifies; the key the blob's `publicKeyId` names decides which.
 * Uses Web Crypto API for browser compatibility.
 */

import {
  importMldsaPublicKey,
  isMldsaPublicKey,
  type MldsaPurpose,
  type MldsaSigningKey,
  mldsaSign,
  mldsaVerify,
  payloadKeyIdHolds,
  withPayloadKeyId,
} from '../config-crypto/mldsa65.js';
import type {
  SignedSubscriptionBlob,
  SubscriptionData,
  SubscriptionValidationResult,
} from './types.js';
import { decodeSubscriptionPayload, validateSubscription } from './validation.js';

/**
 * Known public keys for signature verification.
 * Keys are indexed by publicKeyId for rotation support.
 */
type KnownKey =
  { alg: 'Ed25519'; key: CryptoKey } | { alg: 'ML-DSA-65'; key: CryptoKey; keyId: string };

const knownPublicKeys: Map<string, KnownKey> = new Map();

/**
 * Import a public key for verification.
 * @param publicKeyId - Identifier for this key (for rotation support)
 * @param publicKeyBase64 - Base64-encoded SPKI Ed25519 public key, or a raw 1952-byte ML-DSA-65 public key. An ML-DSA key is registered only under its own key id.
 */
export async function importPublicKey(publicKeyId: string, publicKeyBase64: string): Promise<void> {
  if (isMldsaPublicKey(publicKeyBase64)) {
    const mldsa = await importMldsaPublicKey(publicKeyBase64);
    if (mldsa.keyId !== publicKeyId)
      throw new Error(`ML-DSA-65 key id mismatch: ${publicKeyId} is not ${mldsa.keyId}`);
    knownPublicKeys.set(publicKeyId, {
      alg: 'ML-DSA-65',
      key: mldsa.publicKey,
      keyId: mldsa.keyId,
    });
    return;
  }
  const keyBytes = Uint8Array.from(atob(publicKeyBase64), (c) => c.charCodeAt(0));

  const key = await crypto.subtle.importKey(
    'spki',
    keyBytes,
    { name: 'Ed25519' },
    false, // not extractable
    ['verify']
  );

  knownPublicKeys.set(publicKeyId, { alg: 'Ed25519', key });
}

/**
 * Check if a public key is registered.
 */
export function hasPublicKey(publicKeyId: string): boolean {
  return knownPublicKeys.has(publicKeyId);
}

/**
 * Get all registered public key IDs.
 */
export function getPublicKeyIds(): string[] {
  return Array.from(knownPublicKeys.keys());
}

/**
 * Clear all registered public keys.
 */
export function clearPublicKeys(): void {
  knownPublicKeys.clear();
}

/** A detached-signature blob: base64 JSON, a base64 signature over the base64 text, and the signing key's id. */
export interface SignedPayload {
  payload: string;
  signature: string;
  publicKeyId: string;
}

/**
 * Verify a signed blob for one purpose. An Ed25519 key verifies as before (Ed25519 carries no context); an ML-DSA-65 key verifies only under `purpose`'s context, and only when the decoded payload's top-level `keyId` names that key.
 */
export async function verifySignedPayload(
  purpose: MldsaPurpose,
  blob: SignedPayload
): Promise<boolean> {
  const known = knownPublicKeys.get(blob.publicKeyId);
  if (!known) {
    console.warn(`Unknown public key ID: ${blob.publicKeyId}`);
    return false;
  }

  try {
    const payloadBytes = new TextEncoder().encode(blob.payload);
    const signatureBytes = Uint8Array.from(atob(blob.signature), (c) => c.charCodeAt(0));
    if (known.alg === 'ML-DSA-65') {
      const json = new TextDecoder().decode(
        Uint8Array.from(atob(blob.payload), (c) => c.charCodeAt(0))
      );
      if (!payloadKeyIdHolds(json, known.keyId)) return false;
      return await mldsaVerify(purpose, { publicKey: known.key }, payloadBytes, signatureBytes);
    }
    return await crypto.subtle.verify({ name: 'Ed25519' }, known.key, signatureBytes, payloadBytes);
  } catch (error) {
    console.error('Signature verification failed:', error);
    return false;
  }
}

/**
 * Verify a signed subscription blob.
 * @param blob - The signed subscription blob
 * @returns True if signature is valid
 */
export function verifySignature(blob: SignedSubscriptionBlob): Promise<boolean> {
  return verifySignedPayload('subscription', blob);
}

/** Sign a JSON object with ML-DSA-65 for `purpose`: the payload is base64(UTF-8 JSON) with the top-level `keyId` member naming the key (S6), signed over the base64 text, and the blob names the key by its ML-DSA key id. */
export async function signPayloadMldsa(
  purpose: MldsaPurpose,
  value: object,
  key: Pick<MldsaSigningKey, 'privateKey' | 'keyId'>
): Promise<SignedPayload> {
  const json = JSON.stringify(withPayloadKeyId(value, key.keyId));
  const payload = btoa(String.fromCharCode(...new TextEncoder().encode(json)));
  const signature = await mldsaSign(purpose, key, new TextEncoder().encode(payload));
  return {
    payload,
    signature: btoa(String.fromCharCode(...signature)),
    publicKeyId: key.keyId,
  };
}

/**
 * Verify and decode a signed subscription blob.
 * @param blob - The signed subscription blob
 * @returns Validation result with decoded subscription data if valid
 */
export async function verifyAndDecodeSubscription(
  blob: SignedSubscriptionBlob
): Promise<SubscriptionValidationResult> {
  // Verify signature first
  const signatureValid = await verifySignature(blob);
  if (!signatureValid) {
    return { valid: false, error: 'Invalid signature' };
  }

  // Decode payload
  const data = decodeSubscriptionPayload(blob.payload);
  if (!data) {
    return { valid: false, error: 'Invalid subscription payload' };
  }

  // Validate subscription data
  return validateSubscription(data);
}

/**
 * Sign a subscription payload (for account server use).
 * This requires having the private key available.
 *
 * @param payload - Base64 encoded subscription data
 * @param privateKey - CryptoKey for signing
 * @param publicKeyId - ID to include in the blob
 * @returns Signed subscription blob
 */
export async function signSubscriptionPayload(
  payload: string,
  privateKey: CryptoKey,
  publicKeyId: string
): Promise<SignedSubscriptionBlob> {
  const payloadBytes = new TextEncoder().encode(payload);

  const signatureBuffer = await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, payloadBytes);

  const signatureBytes = new Uint8Array(signatureBuffer);
  const signature = btoa(String.fromCharCode(...signatureBytes));

  return {
    payload,
    signature,
    publicKeyId,
  };
}

/**
 * Import a private key for signing (account server only).
 * @param privateKeyBase64 - Base64-encoded PKCS8 private key
 * @returns CryptoKey for signing
 */
export async function importPrivateKey(privateKeyBase64: string): Promise<CryptoKey> {
  const keyBytes = Uint8Array.from(atob(privateKeyBase64), (c) => c.charCodeAt(0));

  return await crypto.subtle.importKey(
    'pkcs8',
    keyBytes,
    { name: 'Ed25519' },
    false, // not extractable
    ['sign']
  );
}

/**
 * Generate a new Ed25519 key pair.
 * @returns Object with base64-encoded public and private keys
 */
export async function generateKeyPair(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  const keyPair = (await crypto.subtle.generateKey(
    { name: 'Ed25519' },
    true, // extractable
    ['sign', 'verify']
    // Cast: workers-types types generateKey as CryptoKey | CryptoKeyPair; Ed25519 is always a pair.
  )) as CryptoKeyPair;

  // Cast: workers-types types exportKey as ArrayBuffer | JsonWebKey; spki and pkcs8 are always an ArrayBuffer.
  const publicKeyBuffer = (await crypto.subtle.exportKey('spki', keyPair.publicKey)) as ArrayBuffer;
  const privateKeyBuffer = (await crypto.subtle.exportKey(
    'pkcs8',
    keyPair.privateKey
  )) as ArrayBuffer;

  return {
    publicKey: btoa(String.fromCharCode(...new Uint8Array(publicKeyBuffer))),
    privateKey: btoa(String.fromCharCode(...new Uint8Array(privateKeyBuffer))),
  };
}

/**
 * Create a complete signed subscription from subscription data.
 * This is a convenience function for the account server.
 */
export function createSignedSubscription(
  data: SubscriptionData,
  privateKey: CryptoKey,
  publicKeyId: string
): Promise<SignedSubscriptionBlob> {
  const payload = btoa(JSON.stringify(data));
  return signSubscriptionPayload(payload, privateKey, publicKeyId);
}

/**
 * Compute a chain hash for the issuance ledger.
 * Input: SHA256(prevChainHash + ":" + blobPayload)
 * Returns: lowercase hex SHA-256 digest.
 */
export async function computeChainHash(
  prevChainHash: string,
  blobPayload: string
): Promise<string> {
  const input = `${prevChainHash}:${blobPayload}`;
  const data = new TextEncoder().encode(input);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
