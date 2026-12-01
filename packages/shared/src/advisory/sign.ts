/**
 * Ed25519 signatures for the curated advisory feed (PLAN-ai-security-fixes-mobile Design F6). The
 * signed bytes are `"rediacc-advisory-v1\n" || canonicalJson(advisory)`: the prefix keeps an
 * advisory signature from ever verifying as a licence or any other payload signed with the same
 * key, and the canonical form (incident/canonical.ts) makes key order and spacing irrelevant.
 * WebCrypto only, so it runs on Workers, Node and in the browser.
 */
import { z } from 'zod';
import { type CanonicalValue, canonicalize } from '../incident/canonical.js';
import { type CuratedAdvisory, curatedAdvisorySchema } from './schema.js';

export const ADVISORY_SIGNATURE_PREFIX = 'rediacc-advisory-v1\n';

/** One feed entry: the advisory, its base64 signature and the id of the signing key. */
export const signedAdvisorySchema = z.strictObject({
  advisory: curatedAdvisorySchema,
  signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/, 'an Ed25519 signature is 64 bytes'),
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

/** Imports a base64 SPKI Ed25519 public key for verification. */
export function importAdvisoryPublicKey(spkiBase64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('spki', fromBase64(spkiBase64), { name: 'Ed25519' }, false, [
    'verify',
  ]);
}

/** Imports a base64 PKCS8 Ed25519 private key for signing (the authoring install only). */
export function importAdvisoryPrivateKey(pkcs8Base64: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('pkcs8', fromBase64(pkcs8Base64), { name: 'Ed25519' }, false, [
    'sign',
  ]);
}

/** Signs an advisory; the advisory is validated first so only a well-formed record is ever signed. */
export async function signAdvisory(
  advisory: CuratedAdvisory,
  privateKey: CryptoKey,
  keyId: string
): Promise<SignedAdvisory> {
  const parsed = curatedAdvisorySchema.parse(advisory);
  const sig = await crypto.subtle.sign(
    { name: 'Ed25519' },
    privateKey,
    advisorySigningBytes(parsed)
  );
  return { advisory: parsed, signature: toBase64(new Uint8Array(sig)), keyId };
}

/**
 * Verifies a feed entry against a public key and returns the advisory, or null when the entry is
 * malformed or the signature does not cover these exact bytes. The CLI calls this before it runs
 * any probe spec; the pull calls it before any upsert.
 */
export async function verifySignedAdvisory(
  entry: unknown,
  publicKey: CryptoKey
): Promise<CuratedAdvisory | null> {
  const parsed = signedAdvisorySchema.safeParse(entry);
  if (!parsed.success) return null;
  try {
    const ok = await crypto.subtle.verify(
      { name: 'Ed25519' },
      publicKey,
      fromBase64(parsed.data.signature),
      advisorySigningBytes(parsed.data.advisory)
    );
    return ok ? parsed.data.advisory : null;
  } catch {
    return null;
  }
}
