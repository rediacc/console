/**
 * Ed25519 signatures for the curated advisory feed (PLAN-ai-security-fixes-mobile Design F6). The
 * signed bytes are `"rediacc-advisory-v1\n" || canonicalJson(advisory)`: the prefix keeps an
 * advisory signature from ever verifying as a licence or any other payload signed with the same
 * key, and the canonical form (incident/canonical.ts) makes key order and spacing irrelevant.
 * Under ML-DSA-65 (PLAN-post-quantum S6) the signature is made under the `rediacc/advisory/v1`
 * context and the canonical advisory carries the signing key's id as a top-level `keyId`, so the
 * key id is inside the signed bytes (`advisoryMldsaSigningBytes`); Ed25519 keeps verifying during
 * the cutover window. WebCrypto only, so it runs on Workers, Node and in the browser.
 */
import { z } from 'zod';
import {
  importMldsaSeed,
  MLDSA65_ALGORITHM,
  MLDSA65_SEED_BYTES,
  mldsaKeyId,
  mldsaSign,
  mldsaVerify,
} from '../config-crypto/mldsa65.js';
import { type CanonicalValue, canonicalize } from '../incident/canonical.js';
import { type CuratedAdvisory, curatedAdvisorySchema } from './schema.js';

export const ADVISORY_SIGNATURE_PREFIX = 'rediacc-advisory-v1\n';

/** One feed entry: the advisory, its base64 signature and the id of the signing key. */
export const signedAdvisorySchema = z.strictObject({
  advisory: curatedAdvisorySchema,
  signature: z
    .string()
    .regex(
      /^(?:[A-Za-z0-9+/]{86}==|[A-Za-z0-9+/]{4412})$/,
      'an Ed25519 signature is 64 bytes, an ML-DSA-65 signature 3309'
    ),
  keyId: z.string().min(1).max(64),
});
type SignedAdvisory = z.infer<typeof signedAdvisorySchema>;

export type { SignedAdvisory };

/** The exact bytes signed and verified for an advisory. */
export function advisorySigningBytes(advisory: CuratedAdvisory): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    ADVISORY_SIGNATURE_PREFIX + canonicalize(advisory as unknown as CanonicalValue)
  ) as Uint8Array<ArrayBuffer>;
}

/** The exact bytes an ML-DSA-65 key signs and verifies for an advisory: the prefix, then the canonical advisory with `keyId` added at its top level. */
export function advisoryMldsaSigningBytes(
  advisory: CuratedAdvisory,
  keyId: string
): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    ADVISORY_SIGNATURE_PREFIX + canonicalize({ ...advisory, keyId } as unknown as CanonicalValue)
  ) as Uint8Array<ArrayBuffer>;
}

function isMldsa(key: CryptoKey): boolean {
  return key.algorithm.name === MLDSA65_ALGORITHM;
}

function toBase64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Imports a public key for verification: a base64 SPKI Ed25519 key, or a base64 raw 1952-byte ML-DSA-65 key. */
export function importAdvisoryPublicKey(publicKeyBase64: string): Promise<CryptoKey> {
  const raw = fromBase64(publicKeyBase64);
  if (raw.length === 1952) {
    return crypto.subtle.importKey('raw-public' as 'raw', raw, MLDSA65_ALGORITHM, true, ['verify']);
  }
  return crypto.subtle.importKey('spki', raw, { name: 'Ed25519' }, false, ['verify']);
}

/** Imports a private key for signing (the authoring install only): a base64 32-byte ML-DSA-65 seed, or a base64 PKCS8 Ed25519 key. */
export async function importAdvisoryPrivateKey(privateKeyBase64: string): Promise<CryptoKey> {
  if (fromBase64(privateKeyBase64).length === MLDSA65_SEED_BYTES) {
    return (await importMldsaSeed(privateKeyBase64)).privateKey;
  }
  return crypto.subtle.importKey(
    'pkcs8',
    fromBase64(privateKeyBase64),
    { name: 'Ed25519' },
    false,
    ['sign']
  );
}

/** Signs an advisory; the advisory is validated first so only a well-formed record is ever signed. Under ML-DSA-65 `keyId` is inside the signed bytes. */
export async function signAdvisory(
  advisory: CuratedAdvisory,
  privateKey: CryptoKey,
  keyId: string
): Promise<SignedAdvisory> {
  const parsed = curatedAdvisorySchema.parse(advisory);
  const sig = isMldsa(privateKey)
    ? await mldsaSign('advisory', { privateKey }, advisoryMldsaSigningBytes(parsed, keyId))
    : new Uint8Array(
        await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, advisorySigningBytes(parsed))
      );
  return { advisory: parsed, signature: toBase64(sig), keyId };
}

/**
 * Verifies a feed entry against a public key and returns the advisory, or null when the entry is
 * malformed or the signature does not cover these exact bytes. Under an ML-DSA-65 key the entry's
 * `keyId` must be that key's id, and it is inside the signed bytes. The CLI calls this before it
 * runs any probe spec; the pull calls it before any upsert.
 */
export async function verifySignedAdvisory(
  entry: unknown,
  publicKey: CryptoKey
): Promise<CuratedAdvisory | null> {
  const parsed = signedAdvisorySchema.safeParse(entry);
  if (!parsed.success) return null;
  const { advisory, keyId } = parsed.data;
  const signature = fromBase64(parsed.data.signature);
  try {
    if (isMldsa(publicKey)) {
      const raw = new Uint8Array(
        (await crypto.subtle.exportKey('raw-public' as 'raw', publicKey)) as ArrayBuffer
      );
      if (keyId !== (await mldsaKeyId(raw))) return null;
      const ok = await mldsaVerify(
        'advisory',
        { publicKey },
        advisoryMldsaSigningBytes(advisory, keyId),
        signature
      );
      return ok ? advisory : null;
    }
    const ok = await crypto.subtle.verify(
      { name: 'Ed25519' },
      publicKey,
      signature,
      advisorySigningBytes(advisory)
    );
    return ok ? advisory : null;
  } catch {
    return null;
  }
}
