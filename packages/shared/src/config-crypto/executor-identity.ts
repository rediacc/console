/**
 * Executor identity: the signed session offer a client verifies before it seals a config key.
 *
 * An executor session hands the client an ephemeral X25519 public key to seal the CEK to. That key
 * travels through the account Worker and the edge, so a key taken from the response as-is lets
 * anyone able to rewrite the response (TLS interception, a rogue CA, the edge, the Worker) put
 * their own key there and receive the CEK. So the executor signs the offer with its identity key,
 * an Ed25519 key whose public half is pinned in the client (executor-identity-keys.ts), and the
 * client seals only to an `ephemeralPub` whose signature verifies, for the session, org and target
 * it expects, before the offer expires. The seal then binds the same session, org and target
 * (`executorSessionBinding`, handoff blob v2), so a blob replayed into another session or org does
 * not open.
 *
 * A `company` executor (an Enterprise company's own `proxy-<c>`) signs with its company's key, which no
 * client pins; its offer carries a certificate from the region's pinned root (executor-cert.ts), and
 * the client checks the certificate against the host it talks to before the offer's signature.
 *
 * Web Crypto only: the executor (Node), the account Worker's mock and the browser share this file.
 */

import regionsData from '../regions/data.json' with { type: 'json' };
import { fromBase64, toBase64 } from './aes.js';
import {
  ExecutorCertError,
  type ExecutorCertErrorCode,
  isCertifiableHost,
  normalizeExecutorHost,
  type SignedExecutorCert,
  verifyEd25519,
  verifyExecutorCert,
} from './executor-cert.js';
import {
  deriveExecutorEncryptionKey,
  type ExecutorEncryptionKeyPair,
} from './executor-enc-derive.js';
import {
  EXECUTOR_CERT_ROOTS,
  EXECUTOR_COMPANY_KEY_ID,
  EXECUTOR_COMPANY_TARGET,
  EXECUTOR_DEV_TARGET,
  EXECUTOR_IDENTITY_KEYS,
  type ExecutorCertRoot,
  type ExecutorIdentityKey,
} from './executor-identity-keys.js';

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

const SIGNATURE_DOMAIN = 'rediacc-executor-session-v1';
/** How long an offer stays valid: the window the client has to seal and post the grant. */
export const SESSION_OFFER_TTL_MS = 5 * 60 * 1000;
/** Clock disagreement tolerated between executor and client, either way. */
export const SESSION_OFFER_CLOCK_SKEW_MS = 5 * 60 * 1000;

const encoder = new TextEncoder();

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function signedBytes(payload: string, domain: string = SIGNATURE_DOMAIN): Uint8Array {
  return encoder.encode(`${domain}\0${payload}`);
}

/** The payload text for a set of claims, keys in one fixed order. */
function payloadOf(claims: ExecutorSessionClaims): string {
  return JSON.stringify({
    v: claims.v,
    ephemeralPub: claims.ephemeralPub,
    sessionId: claims.sessionId,
    orgId: claims.orgId,
    target: claims.target,
    expiresAt: claims.expiresAt,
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

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * The executor target a host stands for. A region's account domain and its `proxy.` host give the
 * region id; a bench host gives `bench-<id>`; a local host gives `dev`; any other DNS name gives
 * `company`, whose offers verify only with a certificate naming that host under a pinned regional
 * root. Something that is not a DNS name (an empty host, an IP address) gives null, and a verifier
 * refuses rather than guess.
 */
export function executorTargetForHost(host: string): string | null {
  let name = normalizeExecutorHost(host);
  if (LOCAL_HOSTS.has(name) || name.endsWith('.localhost')) return EXECUTOR_DEV_TARGET;
  const full = name;
  if (name.startsWith('proxy.')) name = name.slice('proxy.'.length);
  for (const region of regionsData.regions) {
    if (region.domain === name) return region.id;
    if (region.bench?.host === name) return `bench-${region.id}`;
  }
  if (isCertifiableHost(full) && !/^[0-9.]+$/.test(full)) return EXECUTOR_COMPANY_TARGET;
  return null;
}

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value !== '';
}

function parseClaims(payload: string): ExecutorSessionClaims | null {
  let value: unknown;
  try {
    value = JSON.parse(payload);
  } catch {
    return null;
  }
  const c = value as Partial<ExecutorSessionClaims> | null;
  const wellFormed =
    c?.v === 1 &&
    nonEmpty(c.ephemeralPub) &&
    nonEmpty(c.sessionId) &&
    nonEmpty(c.orgId) &&
    nonEmpty(c.target) &&
    typeof c.expiresAt === 'number' &&
    Number.isFinite(c.expiresAt);
  return wellFormed ? (c as ExecutorSessionClaims) : null;
}

function isOffer(value: unknown): value is SignedSessionOffer {
  const o = value as Partial<SignedSessionOffer> | null;
  return (
    !!o &&
    typeof o.payload === 'string' &&
    typeof o.keyId === 'string' &&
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

/** What the verifying side knows on its own, never from the offer. */
export interface ExpectedSession {
  /** The session id the open response named. */
  sessionId: string;
  /** The org the client acts for. */
  orgId: string;
  /** The target resolved from the host (`executorTargetForHost`); null refuses. */
  target: string | null;
  /** The host the client talks to; required for the `company` target, whose certificate must name it. */
  host?: string;
  /** Epoch milliseconds. */
  now: number;
}

/** The pinned key an offer names, once its signature over the payload verifies under it. */
async function verifiedSigner(
  offer: SignedSessionOffer,
  keys: readonly ExecutorIdentityKey[],
  domain: string = SIGNATURE_DOMAIN
): Promise<ExecutorIdentityKey> {
  const key = keys.find((k) => k.keyId === offer.keyId);
  if (!key) {
    throw new ExecutorIdentityError(
      `The executor session is signed by key "${offer.keyId}", which is not pinned.`,
      'EXECUTOR_IDENTITY_UNKNOWN_KEY'
    );
  }
  let signature: Uint8Array;
  try {
    signature = fromBase64(offer.signature);
  } catch {
    throw new ExecutorIdentityError(
      'The executor session signature is not base64.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  const valid = await crypto.subtle.verify(
    { name: 'Ed25519' },
    await importVerifyKey(key.publicKeySpki),
    buf(signature),
    buf(signedBytes(offer.payload, domain))
  );
  if (!valid) {
    throw new ExecutorIdentityError(
      `The executor session signature does not verify under pinned key "${key.keyId}".`,
      'EXECUTOR_IDENTITY_BAD_SIGNATURE'
    );
  }
  return key;
}

/** Check signed claims against what the client expects; throws the first failed check. */
function checkClaims(
  claims: ExecutorSessionClaims,
  key: ExecutorIdentityKey,
  expected: ExpectedSession & { target: string }
): void {
  if (claims.target !== expected.target || !key.targets.includes(claims.target)) {
    throw new ExecutorIdentityError(
      `The executor session is signed for target "${claims.target}", not "${expected.target}".`,
      'EXECUTOR_IDENTITY_WRONG_TARGET'
    );
  }
  if (claims.orgId !== expected.orgId) {
    throw new ExecutorIdentityError(
      'The executor session is signed for another organization.',
      'EXECUTOR_IDENTITY_WRONG_ORG'
    );
  }
  if (claims.sessionId !== expected.sessionId) {
    throw new ExecutorIdentityError(
      'The executor session offer names another session.',
      'EXECUTOR_IDENTITY_WRONG_SESSION'
    );
  }
  const tooOld = claims.expiresAt + SESSION_OFFER_CLOCK_SKEW_MS <= expected.now;
  const tooFar =
    claims.expiresAt - expected.now > SESSION_OFFER_TTL_MS + SESSION_OFFER_CLOCK_SKEW_MS;
  if (tooOld || tooFar) {
    throw new ExecutorIdentityError(
      'The executor session offer has expired or claims an expiry beyond the offer window.',
      'EXECUTOR_IDENTITY_EXPIRED'
    );
  }
}

/** An ExecutorCertError as the ExecutorIdentityError every caller of this module catches, same code. */
function asIdentityError(error: unknown): unknown {
  return error instanceof ExecutorCertError
    ? new ExecutorIdentityError(error.message, error.code)
    : error;
}

/**
 * A `company` offer: the certificate verifies under a pinned root and names the host, then the
 * offer's signature verifies under the certified key, then the claims.
 */
async function verifyCompanyOffer(
  offer: SignedSessionOffer,
  expected: ExpectedSession & { target: string },
  roots: readonly ExecutorCertRoot[]
): Promise<VerifiedSessionOffer> {
  if (expected.host === undefined) {
    throw new ExecutorIdentityError(
      'A company executor is verified against the host the client talks to, and none was given.',
      'EXECUTOR_IDENTITY_UNKNOWN_TARGET'
    );
  }
  if (offer.keyId !== EXECUTOR_COMPANY_KEY_ID || offer.certificate === undefined) {
    throw new ExecutorIdentityError(
      'This host is served by a company executor, and its session offer carries no certificate.',
      'EXECUTOR_IDENTITY_CERT_MISSING'
    );
  }
  let cert: Awaited<ReturnType<typeof verifyExecutorCert>>;
  try {
    cert = await verifyExecutorCert(
      offer.certificate,
      { now: expected.now, host: expected.host },
      roots
    );
  } catch (error) {
    throw asIdentityError(error);
  }
  if (!(await verifyEd25519(cert.publicKeySpki, offer.signature, signedBytes(offer.payload)))) {
    throw new ExecutorIdentityError(
      'The executor session signature does not verify under the certified company key.',
      'EXECUTOR_IDENTITY_BAD_SIGNATURE'
    );
  }
  const claims = parseClaims(offer.payload);
  if (!claims) {
    throw new ExecutorIdentityError(
      'The executor session offer is malformed.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  const companyKey: ExecutorIdentityKey = {
    keyId: EXECUTOR_COMPANY_KEY_ID,
    targets: [EXECUTOR_COMPANY_TARGET],
    publicKeySpki: cert.publicKeySpki,
  };
  checkClaims(claims, companyKey, expected);
  return {
    claims,
    keyId: EXECUTOR_COMPANY_KEY_ID,
    fingerprint: await executorKeyFingerprint(cert.publicKeySpki),
    company: { companyId: cert.companyId, region: cert.region },
  };
}

/**
 * Verify a signed session offer against the pinned keys and what the client expects. Returns the
 * claims to seal to, or throws ExecutorIdentityError naming the failed check. Order: the target the
 * client can name, the offer's shape, the key, the signature, then the claims.
 */
export async function verifyExecutorSessionOffer(
  offer: unknown,
  expected: ExpectedSession,
  keys: readonly ExecutorIdentityKey[] = EXECUTOR_IDENTITY_KEYS,
  roots: readonly ExecutorCertRoot[] = EXECUTOR_CERT_ROOTS
): Promise<VerifiedSessionOffer> {
  const target = expected.target;
  if (target === null) {
    throw new ExecutorIdentityError(
      'This host is not a known executor target, so no pinned key can vouch for its executor.',
      'EXECUTOR_IDENTITY_UNKNOWN_TARGET'
    );
  }
  if (!isOffer(offer)) {
    throw new ExecutorIdentityError(
      'The executor session carried no signed offer.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  if (target === EXECUTOR_COMPANY_TARGET) {
    return verifyCompanyOffer(offer, { ...expected, target }, roots);
  }
  const key = await verifiedSigner(offer, keys);
  const claims = parseClaims(offer.payload);
  if (!claims) {
    throw new ExecutorIdentityError(
      'The executor session offer is malformed.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  checkClaims(claims, key, { ...expected, target });
  return {
    claims,
    keyId: key.keyId,
    fingerprint: await executorKeyFingerprint(key.publicKeySpki),
  };
}

/** The signer of a payload an executor identity signed under some domain, once it verifies. */
export interface VerifiedExecutorSigner {
  keyId: string;
  /** The signing key's public half, base64 SPKI: a pinned key, or the certified company key. */
  publicKeySpki: string;
  /** The targets the signing key signs for. */
  targets: readonly string[];
  /** A `company` signer only: the company and region its certificate names. */
  company?: { companyId: string; region: string };
}

/**
 * Verify a payload an executor identity signed under `domain` (anything but the session offer's
 * own domain, which {@link verifyExecutorSessionOffer} checks with its claims): the pinned key the
 * envelope names, or, for the `company` target, the certificate naming `host` under a pinned
 * regional root and then the certified key. The caller checks the payload's own claims.
 */
export async function verifyExecutorSigned(
  signed: unknown,
  expected: { target: string | null; host?: string; now: number },
  domain: string,
  keys: readonly ExecutorIdentityKey[] = EXECUTOR_IDENTITY_KEYS,
  roots: readonly ExecutorCertRoot[] = EXECUTOR_CERT_ROOTS
): Promise<VerifiedExecutorSigner> {
  if (domain === SIGNATURE_DOMAIN) throw new Error('A session offer is verified with its claims.');
  if (expected.target === null) {
    throw new ExecutorIdentityError(
      'This host is not a known executor target, so no pinned key can vouch for its executor.',
      'EXECUTOR_IDENTITY_UNKNOWN_TARGET'
    );
  }
  if (!isOffer(signed)) {
    throw new ExecutorIdentityError(
      'The executor statement is not a signed payload.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  if (expected.target !== EXECUTOR_COMPANY_TARGET) {
    const key = await verifiedSigner(signed, keys, domain);
    return { keyId: key.keyId, publicKeySpki: key.publicKeySpki, targets: key.targets };
  }
  if (expected.host === undefined || signed.certificate === undefined) {
    throw new ExecutorIdentityError(
      'A company executor statement is verified against its certificate and the host the client talks to.',
      'EXECUTOR_IDENTITY_CERT_MISSING'
    );
  }
  let cert: Awaited<ReturnType<typeof verifyExecutorCert>>;
  try {
    cert = await verifyExecutorCert(
      signed.certificate,
      { now: expected.now, host: expected.host },
      roots
    );
  } catch (error) {
    throw asIdentityError(error);
  }
  if (
    !(await verifyEd25519(
      cert.publicKeySpki,
      signed.signature,
      signedBytes(signed.payload, domain)
    ))
  ) {
    throw new ExecutorIdentityError(
      'The executor statement does not verify under the certified company key.',
      'EXECUTOR_IDENTITY_BAD_SIGNATURE'
    );
  }
  return {
    keyId: EXECUTOR_COMPANY_KEY_ID,
    publicKeySpki: cert.publicKeySpki,
    targets: [EXECUTOR_COMPANY_TARGET],
    company: { companyId: cert.companyId, region: cert.region },
  };
}

/** What a `company` identity attaches to an offer: the certificate the account Worker obtained. */
export interface OfferCertificate {
  certificate: SignedExecutorCert | undefined;
  /** Epoch milliseconds. */
  now: number;
}

/** The signing half an executor holds: one pinned key for one target, or a company's certified key. */
export interface ExecutorIdentity {
  keyId: string;
  target: string;
  fingerprint: string;
  /** The signing key's public half, base64 SPKI. */
  publicKeySpki: string;
  /**
   * Sign the claims of one session offer (`v` is added). A `company` identity requires `cert` and
   * attaches the certificate once it verifies under a pinned root for this very key and is
   * unexpired (EXECUTOR_IDENTITY_CERT_MISSING, EXECUTOR_CERT_*); every other identity ignores it.
   */
  sign(
    claims: Omit<ExecutorSessionClaims, 'v' | 'target'>,
    cert?: OfferCertificate
  ): Promise<SignedSessionOffer>;
  /** The X25519 key derived from this identity (executor-enc-derive.ts) that unattended slices are sealed to. */
  encryptionKey: ExecutorEncryptionKeyPair;
  /**
   * Sign `payload` under `domain` with the identity key: the same envelope as an offer, with the
   * certificate attached for a `company` identity (which then requires `cert`, as `sign` does).
   */
  signPayload(
    domain: string,
    payload: string,
    cert?: OfferCertificate
  ): Promise<SignedSessionOffer>;
}

/** The base64 raw public key (the JWK `x`, base64url) of a pinned SPKI: its last 32 bytes. */
function rawPublicOf(spki: string): string {
  return toBase64(fromBase64(spki).subarray(-32));
}

function base64UrlToBase64(value: string): string {
  const b64 = value.replaceAll('-', '+').replaceAll('_', '/');
  return b64 + '='.repeat((4 - (b64.length % 4)) % 4);
}

/**
 * Load an executor's identity from its base64 PKCS8 private key, for one target. The key must be a
 * pinned key that lists the target, so an executor handed the wrong target's secret refuses to start
 * signing (EXECUTOR_IDENTITY_KEY_NOT_PINNED, EXECUTOR_IDENTITY_WRONG_TARGET) instead of signing
 * offers every client would refuse.
 */
export async function loadExecutorIdentity(
  privateKeyPkcs8: string,
  target: string,
  keys: readonly ExecutorIdentityKey[] = EXECUTOR_IDENTITY_KEYS,
  roots: readonly ExecutorCertRoot[] = EXECUTOR_CERT_ROOTS
): Promise<ExecutorIdentity> {
  let pkcs8: Uint8Array;
  try {
    pkcs8 = fromBase64(privateKeyPkcs8.trim());
  } catch {
    throw new ExecutorIdentityError(
      'The executor identity key is not base64 PKCS8.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  let jwk: JsonWebKey;
  try {
    const extractable = await crypto.subtle.importKey(
      'pkcs8',
      buf(pkcs8),
      { name: 'Ed25519' },
      true,
      ['sign']
    );
    jwk = (await crypto.subtle.exportKey('jwk', extractable)) as JsonWebKey;
  } catch {
    throw new ExecutorIdentityError(
      'The executor identity key is not an Ed25519 PKCS8 private key.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  const raw = jwk.x ? base64UrlToBase64(jwk.x) : '';
  if (!jwk.d) {
    throw new ExecutorIdentityError(
      'The executor identity key exported no private seed.',
      'EXECUTOR_IDENTITY_MALFORMED'
    );
  }
  const encryptionKey = await deriveExecutorEncryptionKey(jwk.d);
  if (target === EXECUTOR_COMPANY_TARGET) return companyIdentity(pkcs8, raw, roots, encryptionKey);
  const key = keys.find((k) => rawPublicOf(k.publicKeySpki) === raw);
  if (!key) {
    throw new ExecutorIdentityError(
      'The executor identity key is not one of the pinned keys; clients would refuse every session it signs.',
      'EXECUTOR_IDENTITY_KEY_NOT_PINNED'
    );
  }
  if (!key.targets.includes(target)) {
    throw new ExecutorIdentityError(
      `The executor identity key "${key.keyId}" does not sign for target "${target}".`,
      'EXECUTOR_IDENTITY_WRONG_TARGET'
    );
  }
  const signingKey = await crypto.subtle.importKey(
    'pkcs8',
    buf(pkcs8),
    { name: 'Ed25519' },
    false,
    ['sign']
  );
  const fingerprint = await executorKeyFingerprint(key.publicKeySpki);
  const signPayload = async (domain: string, payload: string): Promise<SignedSessionOffer> => {
    const signature = await crypto.subtle.sign(
      { name: 'Ed25519' },
      signingKey,
      buf(signedBytes(payload, domain))
    );
    return { payload, keyId: key.keyId, signature: toBase64(new Uint8Array(signature)) };
  };
  return {
    keyId: key.keyId,
    target,
    fingerprint,
    publicKeySpki: key.publicKeySpki,
    encryptionKey,
    sign: (claims) => signPayload(SIGNATURE_DOMAIN, payloadOf({ v: 1, ...claims, target })),
    signPayload: (domain, payload) => signPayload(domain, payload),
  };
}

const ED25519_SPKI_PREFIX = Uint8Array.from([
  0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00,
]);

/**
 * A company executor's identity: its own key, unpinned, whose offers carry the certificate the
 * account Worker obtained from the region's signer. An offer without a certificate, or with one
 * that does not certify this key under a pinned root, is refused here rather than signed.
 */
async function companyIdentity(
  pkcs8: Uint8Array,
  rawPublic: string,
  roots: readonly ExecutorCertRoot[],
  encryptionKey: ExecutorEncryptionKeyPair
): Promise<ExecutorIdentity> {
  const raw = fromBase64(rawPublic);
  const spki = new Uint8Array(ED25519_SPKI_PREFIX.length + raw.length);
  spki.set(ED25519_SPKI_PREFIX);
  spki.set(raw, ED25519_SPKI_PREFIX.length);
  const publicKeySpki = toBase64(spki);
  const signingKey = await crypto.subtle.importKey(
    'pkcs8',
    buf(pkcs8),
    { name: 'Ed25519' },
    false,
    ['sign']
  );
  const signPayload = async (
    domain: string,
    payload: string,
    cert?: OfferCertificate
  ): Promise<SignedSessionOffer> => {
    if (cert?.certificate === undefined) {
      throw new ExecutorIdentityError(
        'This company executor holds no certificate for its key, so no client would trust what it signs. The account Worker supplies one on every session open.',
        'EXECUTOR_IDENTITY_CERT_MISSING'
      );
    }
    try {
      await verifyExecutorCert(cert.certificate, { now: cert.now, publicKeySpki }, roots);
    } catch (error) {
      throw asIdentityError(error);
    }
    const signature = await crypto.subtle.sign(
      { name: 'Ed25519' },
      signingKey,
      buf(signedBytes(payload, domain))
    );
    return {
      payload,
      keyId: EXECUTOR_COMPANY_KEY_ID,
      signature: toBase64(new Uint8Array(signature)),
      certificate: cert.certificate,
    };
  };
  return {
    keyId: EXECUTOR_COMPANY_KEY_ID,
    target: EXECUTOR_COMPANY_TARGET,
    fingerprint: await executorKeyFingerprint(publicKeySpki),
    publicKeySpki,
    encryptionKey,
    sign: (claims, cert) =>
      signPayload(
        SIGNATURE_DOMAIN,
        payloadOf({ v: 1, ...claims, target: EXECUTOR_COMPANY_TARGET }),
        cert
      ),
    signPayload,
  };
}
