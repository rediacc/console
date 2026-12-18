/**
 * Company executor certificates: a regional root vouches for one company's executor key on that
 * company's own hosts (docs/DESIGN-EXECUTOR-SIGNER.md).
 *
 * An Enterprise company runs its own executor (`proxy-<c>`), whose Ed25519 key is drawn per company
 * at onboarding, so no client can pin it. The region's signer (`signer-<region>`,
 * `signer-bench-<region>`) holds an executor-certificate root instead, whose public half is pinned
 * (executor-identity-keys.ts `EXECUTOR_CERT_ROOTS`), and certifies the company key for exactly the
 * company, region and hosts its caller's binding props name. A client accepts a company executor's
 * offer only when the certificate verifies under the pinned root it names, lists the host the page
 * is served from, and is unexpired, and the offer's signature verifies under the certified key.
 *
 * Web Crypto only: the signer Worker, the account Worker, the executor (Node) and the browser share
 * this file.
 */

import { fromBase64, toBase64 } from './aes.js';
import {
  EXECUTOR_CERT_ROOTS,
  EXECUTOR_COMPANY_TARGET,
  EXECUTOR_REVOKED_COMPANY_KEYS,
  type ExecutorCertRoot,
} from './executor-identity-keys.js';
import {
  importMldsaPublicKey,
  importMldsaSeed,
  isMldsaPublicKey,
  type MldsaVerifyKey,
  mldsaSign,
  mldsaVerify,
  payloadKeyIdHolds,
} from './mldsa65.js';

/** The signed claims of a company executor certificate. */
export interface ExecutorCertClaims {
  v: 1;
  /** The control row's opaque `c<hex>` id, from the caller's binding props. */
  companyId: string;
  /** The region the certifying root serves (`eu`, `bench-eu`, ...), the root entry's `region`. */
  region: string;
  /** Every host the company serves its console from, lowercase, from the binding props. */
  hosts: readonly string[];
  /** The company executor's Ed25519 public key, base64 SPKI. */
  publicKeySpki: string;
  /** Epoch milliseconds the certificate was issued. */
  issuedAt: number;
  /** Epoch milliseconds after which the certificate is refused. */
  notAfter: number;
}

/** The wire form: `payload` is the exact JSON the root's signature covers. */
export interface SignedExecutorCert {
  payload: string;
  /** The pinned root that signed: an `EXECUTOR_CERT_ROOTS` key id. */
  rootKeyId: string;
  /**
   * Base64 signature. Under an Ed25519 root: over CERT_DOMAIN, a NUL, then `payload`. Under an
   * ML-DSA-65 root (a pinned `publicKeySpki` holding the raw 1952-byte key): pure ML-DSA-65 over
   * `payload` itself under the `rediacc/executor-cert/v1` context, the payload naming the root's
   * key id in its top-level `keyId` member (PLAN-post-quantum S6).
   */
  signature: string;
}

export type ExecutorCertErrorCode =
  | 'EXECUTOR_CERT_MALFORMED'
  | 'EXECUTOR_CERT_UNKNOWN_ROOT'
  | 'EXECUTOR_CERT_BAD_SIGNATURE'
  | 'EXECUTOR_CERT_WRONG_REGION'
  | 'EXECUTOR_CERT_WRONG_HOST'
  | 'EXECUTOR_CERT_WRONG_KEY'
  | 'EXECUTOR_CERT_EXPIRED'
  | 'EXECUTOR_CERT_REVOKED'
  | 'EXECUTOR_CERT_ROOT_NOT_PINNED';

/** A refused certificate; `code` is stable and names the check that failed. */
export class ExecutorCertError extends Error {
  constructor(
    message: string,
    readonly code: ExecutorCertErrorCode
  ) {
    super(message);
    this.name = 'ExecutorCertError';
  }
}

const CERT_DOMAIN = 'rediacc-executor-cert-v1';
const DAY_MS = 86_400_000;
/** How long a certificate is valid from issue. */
export const EXECUTOR_CERT_VALIDITY_MS = 30 * DAY_MS;
/** A held certificate with less than this left is replaced before it is used again. */
export const EXECUTOR_CERT_RENEW_BELOW_MS = 7 * DAY_MS;
/** Clock disagreement tolerated between the signer and a verifier, either way. */
export const EXECUTOR_CERT_CLOCK_SKEW_MS = 5 * 60 * 1000;
/** At most this many hosts in one certificate. */
export const EXECUTOR_CERT_MAX_HOSTS = 16;

const encoder = new TextEncoder();
const HOST_RE =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const ED25519_SPKI_PREFIX = '302a300506032b6570032100';

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function signedBytes(payload: string): Uint8Array {
  return encoder.encode(`${CERT_DOMAIN}\0${payload}`);
}

/** A host as a verifier compares it: trimmed, lowercase, without a port. */
export function normalizeExecutorHost(host: string): string {
  let name = host.trim().toLowerCase();
  if (!name.startsWith('[')) name = name.replace(/:\d+$/, '');
  return name;
}

/** True for a bare lowercase DNS name with at least two labels: what a certificate may list. */
export function isCertifiableHost(host: string): boolean {
  return HOST_RE.test(host);
}

/** True for base64 of an Ed25519 SPKI (44 bytes, the fixed prefix and a 32-byte key). */
export function isEd25519Spki(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(value);
  } catch {
    return false;
  }
  if (bytes.length !== 44) return false;
  const hex = Array.from(bytes.subarray(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
  return hex === ED25519_SPKI_PREFIX;
}

/** The payload text for a set of claims, keys in one fixed order; an ML-DSA-65 root's key id is appended as `keyId`. */
export function executorCertPayload(claims: ExecutorCertClaims, keyId?: string): string {
  return JSON.stringify({
    v: claims.v,
    companyId: claims.companyId,
    region: claims.region,
    hosts: claims.hosts,
    publicKeySpki: claims.publicKeySpki,
    issuedAt: claims.issuedAt,
    notAfter: claims.notAfter,
    ...(keyId === undefined ? {} : { keyId }),
  });
}

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

/** The claims of a payload, or null when it is not a well-formed certificate. */
export function parseExecutorCertClaims(payload: string): ExecutorCertClaims | null {
  let value: unknown;
  try {
    value = JSON.parse(payload);
  } catch {
    return null;
  }
  const c = value as Partial<ExecutorCertClaims> | null;
  const hosts = c?.hosts;
  const wellFormed =
    c?.v === 1 &&
    typeof c.companyId === 'string' &&
    c.companyId !== '' &&
    typeof c.region === 'string' &&
    c.region !== '' &&
    Array.isArray(hosts) &&
    hosts.length > 0 &&
    hosts.length <= EXECUTOR_CERT_MAX_HOSTS &&
    hosts.every((h) => typeof h === 'string' && isCertifiableHost(h)) &&
    isEd25519Spki(c.publicKeySpki) &&
    finite(c.issuedAt) &&
    finite(c.notAfter) &&
    c.notAfter > c.issuedAt;
  return wellFormed ? (c as ExecutorCertClaims) : null;
}

/** True for a value shaped like a SignedExecutorCert (three strings). */
export function isSignedExecutorCert(value: unknown): value is SignedExecutorCert {
  const o = value as Partial<SignedExecutorCert> | null;
  return (
    !!o &&
    typeof o.payload === 'string' &&
    typeof o.rootKeyId === 'string' &&
    typeof o.signature === 'string'
  );
}

const verifyKeys = new Map<string, Promise<CryptoKey>>();

function importVerifyKey(spki: string): Promise<CryptoKey> {
  let key = verifyKeys.get(spki);
  if (!key) {
    key = crypto.subtle.importKey('spki', buf(fromBase64(spki)), { name: 'Ed25519' }, false, [
      'verify',
    ]);
    verifyKeys.set(spki, key);
  }
  return key;
}

/** Verify an Ed25519 signature (base64) over `bytes` under a base64 SPKI key; false on any malformed input. */
export async function verifyEd25519(
  spki: string,
  signature: string,
  bytes: Uint8Array
): Promise<boolean> {
  let sig: Uint8Array;
  try {
    sig = fromBase64(signature);
  } catch {
    return false;
  }
  try {
    return await crypto.subtle.verify(
      { name: 'Ed25519' },
      await importVerifyKey(spki),
      buf(sig),
      buf(bytes)
    );
  } catch {
    return false;
  }
}

const mldsaRoots = new Map<string, Promise<MldsaVerifyKey>>();

function importMldsaRoot(publicKey: string): Promise<MldsaVerifyKey> {
  let key = mldsaRoots.get(publicKey);
  if (!key) {
    key = importMldsaPublicKey(publicKey);
    mldsaRoots.set(publicKey, key);
  }
  return key;
}

/** Whether a certificate's signature holds under its root: Ed25519 over the domain-prefixed payload, or ML-DSA-65 under the executor-cert context with the root's key id inside the payload. */
async function rootSignatureHolds(
  root: ExecutorCertRoot,
  cert: SignedExecutorCert
): Promise<boolean> {
  if (!isMldsaPublicKey(root.publicKeySpki)) {
    return verifyEd25519(root.publicKeySpki, cert.signature, signedBytes(cert.payload));
  }
  let signature: Uint8Array;
  try {
    signature = fromBase64(cert.signature);
  } catch {
    return false;
  }
  const key = await importMldsaRoot(root.publicKeySpki);
  return (
    payloadKeyIdHolds(cert.payload, key.keyId) &&
    mldsaVerify('executorCert', key, encoder.encode(cert.payload), signature)
  );
}

/** What a verifier checks a certificate against, never taken from the certificate. */
export interface ExpectedCert {
  /** Epoch milliseconds. */
  now: number;
  /** The host the client talks to; omitted by the executor, which checks only its own key. */
  host?: string;
  /** The executor's own public key, base64 SPKI; given by the executor attaching the certificate. */
  publicKeySpki?: string;
  /** Withdrawn company keys; EXECUTOR_REVOKED_COMPANY_KEYS by default. */
  revoked?: readonly string[];
}

/** The claim checks after the signature: region, revocation, expiry, host, key. Throws the first that fails. */
function checkCertClaims(
  claims: ExecutorCertClaims,
  root: ExecutorCertRoot,
  expected: ExpectedCert
): void {
  if (claims.region !== root.region) {
    throw new ExecutorCertError(
      `The executor certificate names region "${claims.region}", but root "${root.keyId}" serves "${root.region}".`,
      'EXECUTOR_CERT_WRONG_REGION'
    );
  }
  if ((expected.revoked ?? EXECUTOR_REVOKED_COMPANY_KEYS).includes(claims.publicKeySpki)) {
    throw new ExecutorCertError(
      'The executor certificate certifies a company key that has been revoked.',
      'EXECUTOR_CERT_REVOKED'
    );
  }
  if (claims.notAfter + EXECUTOR_CERT_CLOCK_SKEW_MS <= expected.now) {
    throw new ExecutorCertError('The executor certificate has expired.', 'EXECUTOR_CERT_EXPIRED');
  }
  if (expected.host !== undefined) {
    const host = normalizeExecutorHost(expected.host);
    if (!claims.hosts.includes(host)) {
      throw new ExecutorCertError(
        `The executor certificate does not name the host "${host}".`,
        'EXECUTOR_CERT_WRONG_HOST'
      );
    }
  }
  if (expected.publicKeySpki !== undefined && claims.publicKeySpki !== expected.publicKeySpki) {
    throw new ExecutorCertError(
      "The executor certificate certifies another key, not this executor's.",
      'EXECUTOR_CERT_WRONG_KEY'
    );
  }
}

/**
 * Verify a company executor certificate under the pinned roots. Returns its claims, or throws
 * ExecutorCertError naming the failed check. Order: shape, root, signature, claims, region, revoked,
 * expiry,
 * host, key.
 */
export async function verifyExecutorCert(
  cert: unknown,
  expected: ExpectedCert,
  roots: readonly ExecutorCertRoot[] = EXECUTOR_CERT_ROOTS
): Promise<ExecutorCertClaims> {
  if (!isSignedExecutorCert(cert)) {
    throw new ExecutorCertError(
      'The executor certificate is malformed.',
      'EXECUTOR_CERT_MALFORMED'
    );
  }
  const root = roots.find(
    (r) => r.keyId === cert.rootKeyId && r.targets.includes(EXECUTOR_COMPANY_TARGET)
  );
  if (!root) {
    throw new ExecutorCertError(
      `The executor certificate names root "${cert.rootKeyId}", which is not pinned.`,
      'EXECUTOR_CERT_UNKNOWN_ROOT'
    );
  }
  if (!(await rootSignatureHolds(root, cert))) {
    throw new ExecutorCertError(
      `The executor certificate does not verify under pinned root "${root.keyId}".`,
      'EXECUTOR_CERT_BAD_SIGNATURE'
    );
  }
  const claims = parseExecutorCertClaims(cert.payload);
  if (!claims) {
    throw new ExecutorCertError(
      'The executor certificate claims are malformed.',
      'EXECUTOR_CERT_MALFORMED'
    );
  }
  checkCertClaims(claims, root, expected);
  return claims;
}

/** The signing half a regional signer holds: one pinned root. */
export interface ExecutorCertSigner {
  root: ExecutorCertRoot;
  /**
   * Sign a certificate for the claims; `v` is added. Claims a client would refuse are refused here
   * instead: malformed ones (a mixed-case host, an empty company id; EXECUTOR_CERT_MALFORMED) and a
   * region other than the root's (EXECUTOR_CERT_WRONG_REGION).
   */
  sign(claims: Omit<ExecutorCertClaims, 'v'>): Promise<SignedExecutorCert>;
}

function base64UrlToBase64(value: string): string {
  const b64 = value.replaceAll('-', '+').replaceAll('_', '/');
  return b64 + '='.repeat((4 - (b64.length % 4)) % 4);
}

/**
 * Load a regional root from its base64 PKCS8 private key. The key must be one of the pinned roots,
 * so a signer handed an unpinned or mistyped root signs nothing every client would refuse
 * (EXECUTOR_CERT_ROOT_NOT_PINNED).
 */
export async function loadExecutorCertSigner(
  privateKeyPkcs8: string,
  roots: readonly ExecutorCertRoot[] = EXECUTOR_CERT_ROOTS
): Promise<ExecutorCertSigner> {
  let pkcs8: Uint8Array;
  let jwk: JsonWebKey;
  try {
    pkcs8 = fromBase64(privateKeyPkcs8.trim());
    const extractable = await crypto.subtle.importKey(
      'pkcs8',
      buf(pkcs8),
      { name: 'Ed25519' },
      true,
      ['sign']
    );
    jwk = (await crypto.subtle.exportKey('jwk', extractable)) as JsonWebKey;
  } catch {
    throw new ExecutorCertError(
      'The executor certificate root is not an Ed25519 PKCS8 private key.',
      'EXECUTOR_CERT_MALFORMED'
    );
  }
  const raw = jwk.x ? base64UrlToBase64(jwk.x) : '';
  const root = roots.find(
    (r) =>
      toBase64(fromBase64(r.publicKeySpki).subarray(-32)) === raw &&
      r.targets.includes(EXECUTOR_COMPANY_TARGET)
  );
  if (!root) {
    throw new ExecutorCertError(
      'The executor certificate root is not one of the pinned roots; clients would refuse every certificate it signs.',
      'EXECUTOR_CERT_ROOT_NOT_PINNED'
    );
  }
  const signingKey = await crypto.subtle.importKey(
    'pkcs8',
    buf(pkcs8),
    { name: 'Ed25519' },
    false,
    ['sign']
  );
  return {
    root,
    async sign(claims) {
      const payload = executorCertPayload(signableClaims(claims, root));
      const signature = await crypto.subtle.sign(
        { name: 'Ed25519' },
        signingKey,
        buf(signedBytes(payload))
      );
      return {
        payload,
        rootKeyId: root.keyId,
        signature: toBase64(new Uint8Array(signature)),
      };
    },
  };
}

/** The claims a signer is about to sign, refused when no client would accept them. */
function signableClaims(
  claims: Omit<ExecutorCertClaims, 'v'>,
  root: ExecutorCertRoot
): ExecutorCertClaims {
  const parsed = parseExecutorCertClaims(executorCertPayload({ v: 1, ...claims }));
  if (!parsed) {
    throw new ExecutorCertError(
      'The executor certificate claims are malformed; no client would accept them.',
      'EXECUTOR_CERT_MALFORMED'
    );
  }
  if (parsed.region !== root.region) {
    throw new ExecutorCertError(
      `The executor certificate names region "${parsed.region}", but root "${root.keyId}" serves "${root.region}".`,
      'EXECUTOR_CERT_WRONG_REGION'
    );
  }
  return parsed;
}

/**
 * Load a regional ML-DSA-65 root from its base64 32-byte seed (PLAN-post-quantum S6). The root's
 * public key must be pinned (an `EXECUTOR_CERT_ROOTS` entry whose `publicKeySpki` holds the raw
 * 1952-byte key, base64), or EXECUTOR_CERT_ROOT_NOT_PINNED. Each certificate's payload names the
 * root's key id as `keyId` and is signed under `rediacc/executor-cert/v1`.
 */
export async function loadExecutorCertMldsaSigner(
  seedBase64: string,
  roots: readonly ExecutorCertRoot[] = EXECUTOR_CERT_ROOTS
): Promise<ExecutorCertSigner> {
  let key: Awaited<ReturnType<typeof importMldsaSeed>>;
  try {
    key = await importMldsaSeed(seedBase64.trim());
  } catch {
    throw new ExecutorCertError(
      'The executor certificate root is not an ML-DSA-65 seed.',
      'EXECUTOR_CERT_MALFORMED'
    );
  }
  const root = roots.find(
    (r) => r.publicKeySpki === key.publicKeyBase64 && r.targets.includes(EXECUTOR_COMPANY_TARGET)
  );
  if (!root) {
    throw new ExecutorCertError(
      'The executor certificate root is not one of the pinned roots; clients would refuse every certificate it signs.',
      'EXECUTOR_CERT_ROOT_NOT_PINNED'
    );
  }
  return {
    root,
    async sign(claims) {
      const payload = executorCertPayload(signableClaims(claims, root), key.keyId);
      const signature = await mldsaSign('executorCert', key, encoder.encode(payload));
      return { payload, rootKeyId: root.keyId, signature: toBase64(signature) };
    },
  };
}

/** The header a company account Worker hands its executor the certificate in, on every session open. */
export const EXECUTOR_CERT_HEADER = 'x-rediacc-executor-cert';

/** A certificate as the header value: base64 of its JSON. */
export function encodeExecutorCertHeader(cert: SignedExecutorCert): string {
  return toBase64(encoder.encode(JSON.stringify(cert)));
}

/** The certificate a header value carries, or undefined for an absent or malformed one. */
export function decodeExecutorCertHeader(
  value: string | undefined
): SignedExecutorCert | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(new TextDecoder().decode(fromBase64(value.trim())));
    return isSignedExecutorCert(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}
