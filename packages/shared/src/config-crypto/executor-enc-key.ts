/**
 * The signed statement of an executor's encryption key (PLAN-config-unlock-security Design E6).
 *
 * An executor's identity key only signs; the X25519 key a browser seals an unattended slice to is
 * derived from it (executor-enc-derive.ts) and certified by it: the identity key signs
 * `{ v, target, encryptionKeySpki }` under its own domain, in the same envelope as a session offer.
 * A `company` executor's statement carries the regional certificate of its company key, exactly as
 * its offers do. A client therefore trusts the encryption key through the chain it already pins:
 * the pinned key of a region, bench or dev target, or the company certificate naming the host it
 * talks to under its region's pinned root. A key swapped on the way (by the account Worker, the
 * edge or an interceptor) fails the signature, and the browser never seals to it.
 */

import { isX25519Spki } from './executor-enc-derive.js';
import {
  type ExecutorIdentity,
  ExecutorIdentityError,
  executorKeyFingerprint,
  type OfferCertificate,
  type SignedSessionOffer,
  verifyExecutorSigned,
} from './executor-identity.js';
import type { ExecutorCertRoot, ExecutorIdentityKey } from './executor-identity-keys.js';

/** The domain the identity key signs an encryption-key statement under. */
export const EXECUTOR_ENC_KEY_DOMAIN = 'rediacc-executor-encryption-key-v1';

/** The claims of an encryption-key statement. */
export interface ExecutorEncryptionKeyClaims {
  v: 1;
  /** The target the executor signs for (`eu`, `bench-eu`, `dev`, `company`). */
  target: string;
  /** The X25519 public key, base64 SPKI. */
  encryptionKeySpki: string;
}

/** A verified statement: the key to seal to and the identity a UI shows. */
export interface VerifiedExecutorEncryptionKey {
  target: string;
  encryptionKeySpki: string;
  /** Fingerprint of the encryption key (`executorKeyFingerprint`). */
  fingerprint: string;
  /** Fingerprint of the identity key that signed it. */
  signerFingerprint: string;
  company?: { companyId: string; region: string };
}

function payloadOf(claims: ExecutorEncryptionKeyClaims): string {
  return JSON.stringify({
    v: claims.v,
    target: claims.target,
    encryptionKeySpki: claims.encryptionKeySpki,
  });
}

function parseClaims(payload: string): ExecutorEncryptionKeyClaims | null {
  let value: unknown;
  try {
    value = JSON.parse(payload);
  } catch {
    return null;
  }
  const c = value as Partial<ExecutorEncryptionKeyClaims> | null;
  if (c?.v !== 1 || typeof c.target !== 'string' || !isX25519Spki(c.encryptionKeySpki)) {
    return null;
  }
  return { v: 1, target: c.target, encryptionKeySpki: c.encryptionKeySpki };
}

/** The executor side: sign the identity's encryption key (a company identity needs its certificate). */
export function signExecutorEncryptionKey(
  identity: ExecutorIdentity,
  cert?: OfferCertificate
): Promise<SignedSessionOffer> {
  const payload = payloadOf({
    v: 1,
    target: identity.target,
    encryptionKeySpki: identity.encryptionKey.publicKeySpki,
  });
  return identity.signPayload(EXECUTOR_ENC_KEY_DOMAIN, payload, cert);
}

/**
 * The client side: verify a statement against the target the host stands for
 * (`executorTargetForHost`) and, for a company host, the host itself. Throws ExecutorIdentityError
 * naming the failed check; answers the key to seal to.
 */
export async function verifyExecutorEncryptionKey(
  statement: unknown,
  expected: { target: string | null; host?: string; now: number },
  keys?: readonly ExecutorIdentityKey[],
  roots?: readonly ExecutorCertRoot[]
): Promise<VerifiedExecutorEncryptionKey> {
  const signer = await verifyExecutorSigned(
    statement,
    expected,
    EXECUTOR_ENC_KEY_DOMAIN,
    keys,
    roots
  );
  const claims = parseClaims((statement as SignedSessionOffer).payload);
  if (!claims) {
    throw new ExecutorIdentityError(
      'The executor encryption-key statement is malformed.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  if (claims.target !== expected.target || !signer.targets.includes(claims.target)) {
    throw new ExecutorIdentityError(
      `The executor encryption key is signed for target "${claims.target}", not "${String(expected.target)}".`,
      'EXECUTOR_IDENTITY_WRONG_TARGET'
    );
  }
  return {
    target: claims.target,
    encryptionKeySpki: claims.encryptionKeySpki,
    fingerprint: await executorKeyFingerprint(claims.encryptionKeySpki),
    signerFingerprint: await executorKeyFingerprint(signer.publicKeySpki),
    ...(signer.company ? { company: signer.company } : {}),
  };
}
