/**
 * The per-build signature of an offline bundle. No Rediacc release key exists in the CLI and the
 * bundle is assembled on the customer's own online machine, so the builder makes one key per build,
 * signs `manifest.json` with it, ships `manifest.sig` and `signer.pub` and prints the public key's
 * fingerprint. The operator carries the fingerprint to the air-gapped side by a path other than the
 * bundle, and `--signer <fingerprint>` refuses any bundle signed by another key. Sums that travel
 * beside the files prove nothing alone; the signature binds them.
 *
 * A build signs with ML-DSA-65 (FIPS 204, pure, context `rediacc/bundle/v1`; PLAN-post-quantum S6).
 * Through the cutover window an Ed25519 bundle still verifies: the raw key length in `signer.pub`
 * names the algorithm (32 bytes Ed25519, 1952 bytes ML-DSA-65), and each algorithm has its own
 * fingerprint domain, so one fingerprint never names keys of both kinds.
 */

import {
  createHash,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign,
  verify,
} from 'node:crypto';
import {
  MLDSA_CONTEXTS,
  MLDSA65_ALGORITHM,
  MLDSA65_PUBLIC_KEY_BYTES,
  MLDSA65_SIGNATURE_BYTES,
} from '@rediacc/shared/config-crypto/mldsa65';

export const SIGNATURE_FILE = 'manifest.sig';
export const SIGNER_FILE = 'signer.pub';

/** DER prefix of an Ed25519 SubjectPublicKeyInfo; the raw 32-byte key follows it. */
const SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const ED25519_KEY_BYTES = 32;
const ED25519_SIGNATURE_BYTES = 64;
/** The FIPS 204 context every bundle signature is made and checked under. */
const BUNDLE_CONTEXT = Buffer.from(MLDSA_CONTEXTS.bundle);

export type BundleSignatureAlg = 'ed25519' | 'ml-dsa-65';

export interface BuildSignature {
  /** base64 of the signature over the manifest text. */
  signature: string;
  /** base64 of the raw public key (the content of `signer.pub`). */
  publicKey: string;
  /** Lowercase hex fingerprint of the public key (`fingerprintOf`). */
  fingerprint: string;
  alg: BundleSignatureAlg;
}

/** A signing key made for one build; the private half lives only inside `sign`. */
export interface BuildSigner {
  alg: BundleSignatureAlg;
  /** base64 of the raw public key. */
  publicKey: string;
  fingerprint: string;
  /** The S6 key id, the first 16 hex characters of the fingerprint, for a signed payload's `keyId`. */
  keyId: string;
  /** base64 of the signature over `text`. */
  sign(text: string): string;
}

function rawKey(publicKey: string): { alg: BundleSignatureAlg; raw: Buffer } | null {
  const raw = Buffer.from(publicKey.trim(), 'base64');
  if (raw.length === ED25519_KEY_BYTES) return { alg: 'ed25519', raw };
  if (raw.length === MLDSA65_PUBLIC_KEY_BYTES) return { alg: 'ml-dsa-65', raw };
  return null;
}

/**
 * Lowercase hex sha256 of the public key: of the raw 32 bytes for Ed25519, of "ML-DSA-65" followed
 * by the raw 1952 bytes for ML-DSA-65 (the S6 key-id domain, so its first 16 hex characters are the
 * key id). Null when `publicKey` is neither.
 */
export function fingerprintOf(publicKey: string): string | null {
  const key = rawKey(publicKey);
  if (!key) return null;
  const hash = createHash('sha256');
  if (key.alg === 'ml-dsa-65') hash.update(MLDSA65_ALGORITHM);
  return hash.update(key.raw).digest('hex');
}

/** The form a fingerprint is compared in: hex, any case, an optional `sha256:` label, colons allowed. */
export function normaliseFingerprint(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/^sha256:/, '')
    .replaceAll(':', '');
}

function signerFrom(
  alg: BundleSignatureAlg,
  raw: Buffer,
  signText: (text: Buffer) => Buffer
): BuildSigner {
  const publicKey = raw.toString('base64');
  const fingerprint = fingerprintOf(publicKey);
  if (!fingerprint) throw new Error(`${alg} public key has an unexpected length: ${raw.length}`);
  return {
    alg,
    publicKey,
    fingerprint,
    keyId: fingerprint.slice(0, 16),
    sign: (text) => signText(Buffer.from(text)).toString('base64'),
  };
}

/** A key made for this one build, ML-DSA-65 unless Ed25519 is asked for. */
export function createBuildSigner(alg: BundleSignatureAlg = 'ml-dsa-65'): BuildSigner {
  if (alg === 'ed25519') {
    const { publicKey, privateKey } = generateKeyPairSync('ed25519');
    const raw = publicKey.export({ type: 'spki', format: 'der' }).subarray(SPKI_PREFIX.length);
    return signerFrom(alg, raw, (text) => sign(null, text, privateKey));
  }
  const { publicKey, privateKey } = generateKeyPairSync('ml-dsa-65' as 'ed25519');
  const raw = (publicKey.export as (o: { format: string }) => Buffer)({ format: 'raw-public' });
  return signerFrom(alg, raw, (text) =>
    sign(null, text, { key: privateKey, context: BUNDLE_CONTEXT } as unknown as KeyObject)
  );
}

/** Sign `manifestText` with a key made for this one build; the private half is not kept. */
export function signBuild(
  manifestText: string,
  alg: BundleSignatureAlg = 'ml-dsa-65'
): BuildSignature {
  const signer = createBuildSigner(alg);
  return {
    signature: signer.sign(manifestText),
    publicKey: signer.publicKey,
    fingerprint: signer.fingerprint,
    alg: signer.alg,
  };
}

/**
 * Whether `signature` is `publicKey`'s signature over `manifestText`: ML-DSA-65 under the bundle
 * context for a 1952-byte key, Ed25519 for a 32-byte key. A signature of the wrong length for the
 * key's algorithm, or any malformed input, answers false.
 */
export function signatureHolds(
  manifestText: string,
  signature: string,
  publicKey: string
): boolean {
  const key = rawKey(publicKey);
  if (!key) return false;
  const sig = Buffer.from(signature.trim(), 'base64');
  const message = Buffer.from(manifestText);
  try {
    if (key.alg === 'ed25519') {
      if (sig.length !== ED25519_SIGNATURE_BYTES) return false;
      const verifyKey = createPublicKey({
        key: Buffer.concat([SPKI_PREFIX, key.raw]),
        format: 'der',
        type: 'spki',
      });
      return verify(null, message, verifyKey, sig);
    }
    if (sig.length !== MLDSA65_SIGNATURE_BYTES) return false;
    const verifyKey = createPublicKey({
      key: key.raw,
      format: 'raw-public',
      asymmetricKeyType: 'ml-dsa-65',
    } as unknown as Parameters<typeof createPublicKey>[0]);
    return verify(null, message, { key: verifyKey, context: BUNDLE_CONTEXT } as never, sig);
  } catch {
    return false;
  }
}
