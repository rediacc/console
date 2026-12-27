/**
 * The shared wire of executor identity: the claims and signed offer a session carries, the error every
 * identity call throws, the signature domain and the byte helpers both the verifying and the signing half
 * use (see executor-identity.ts for the verification and the loader).
 *
 * Web Crypto only.
 */

import { fromBase64 } from './aes.js';
import {
  ExecutorCertError,
  type ExecutorCertErrorCode,
  type SignedExecutorCert,
} from './executor-cert.js';

/** The signed claims of a session offer. */
export interface ExecutorSessionClaims {
  v: 1;
  /** The session's ephemeral X25519 public key, base64 SPKI: the only key a client seals to. */
  ephemeralPub: string;
  sessionId: string;
  orgId: string;
  target: string;
  /** Epoch milliseconds after which the offer is refused. */
  expiresAt: number;
  /**
   * This executor refuses what decides by the record of deleted repositories when a chat's slice does not carry it, so
   * a client may leave the record out. An executor that does not say so gets it.
   */
  refusesWithoutArchive?: true;
}

/** The wire form: `payload` is the exact JSON the signature covers. */
export interface SignedSessionOffer {
  payload: string;
  keyId: string;
  /** Base64 Ed25519 signature over SIGNATURE_DOMAIN, a NUL, then `payload`. */
  signature: string;
  /** A `company` offer only: the regional certificate of the key that signed it. */
  certificate?: SignedExecutorCert;
}

/** A verified offer, with the identity a UI shows. */
export interface VerifiedSessionOffer {
  claims: ExecutorSessionClaims;
  keyId: string;
  /** Short fingerprint of the signing key (`executorKeyFingerprint`). */
  fingerprint: string;
  /** A `company` offer only: the company and region its certificate names. */
  company?: { companyId: string; region: string };
}

export type ExecutorIdentityErrorCode =
  | 'EXECUTOR_IDENTITY_MALFORMED'
  | 'EXECUTOR_IDENTITY_UNKNOWN_KEY'
  | 'EXECUTOR_IDENTITY_BAD_SIGNATURE'
  | 'EXECUTOR_IDENTITY_UNKNOWN_TARGET'
  | 'EXECUTOR_IDENTITY_WRONG_TARGET'
  | 'EXECUTOR_IDENTITY_WRONG_ORG'
  | 'EXECUTOR_IDENTITY_WRONG_SESSION'
  | 'EXECUTOR_IDENTITY_EXPIRED'
  | 'EXECUTOR_IDENTITY_KEY_NOT_PINNED'
  | 'EXECUTOR_IDENTITY_MISSING'
  | 'EXECUTOR_IDENTITY_ORG_UNKNOWN'
  | 'EXECUTOR_IDENTITY_CERT_MISSING'
  | ExecutorCertErrorCode;

/** A refused executor identity; `code` is stable and names the check that failed. */
export class ExecutorIdentityError extends Error {
  constructor(
    message: string,
    readonly code: ExecutorIdentityErrorCode
  ) {
    super(message);
    this.name = 'ExecutorIdentityError';
  }
}

export const SIGNATURE_DOMAIN = 'rediacc-executor-session-v1';
/** How long an offer stays valid: the window the client has to seal and post the grant. */
export const SESSION_OFFER_TTL_MS = 5 * 60 * 1000;
/** Clock disagreement tolerated between executor and client, either way. */
export const SESSION_OFFER_CLOCK_SKEW_MS = 5 * 60 * 1000;

const encoder = new TextEncoder();

export function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

export function signedBytes(payload: string, domain: string = SIGNATURE_DOMAIN): Uint8Array {
  return encoder.encode(`${domain}\0${payload}`);
}

/** The payload text for a set of claims, keys in one fixed order. */
export function payloadOf(claims: ExecutorSessionClaims): string {
  return JSON.stringify({
    v: claims.v,
    ephemeralPub: claims.ephemeralPub,
    sessionId: claims.sessionId,
    orgId: claims.orgId,
    target: claims.target,
    expiresAt: claims.expiresAt,
    // Only when it is said: an offer without it keeps the bytes it always had.
    ...(claims.refusesWithoutArchive ? { refusesWithoutArchive: true as const } : {}),
  });
}

/**
 * The handoff binding of an executor session grant: the session, org and target, JSON-encoded so an
 * id holding a separator cannot shift a field. Both the sealing client and the executor compute it.
 */
export function executorSessionBinding(binding: {
  sessionId: string;
  orgId: string;
  target: string;
}): string {
  return JSON.stringify([
    'rediacc-executor-session',
    binding.sessionId,
    binding.orgId,
    binding.target,
  ]);
}

/** A short, human-comparable fingerprint of a key: the first 8 bytes of SHA-256(SPKI), hex, in groups of four. */
export async function executorKeyFingerprint(publicKeySpki: string): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest('SHA-256', buf(fromBase64(publicKeySpki)))
  );
  const hex = Array.from(digest.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex.match(/.{4}/g)?.join('-') ?? hex;
}

/** An ExecutorCertError as the ExecutorIdentityError every caller of this module catches, same code. */
export function asIdentityError(error: unknown): unknown {
  return error instanceof ExecutorCertError
    ? new ExecutorIdentityError(error.message, error.code)
    : error;
}
