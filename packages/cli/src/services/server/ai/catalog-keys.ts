/**
 * The pinned public key of the signed AI model catalog (D-21, L2d). The private half is held offline by the
 * operator, never by CI or a Bitwarden profile, and is a separate key from the detector model key, so a
 * compromise of one cannot sign for the other. Every key carries its signature algorithm, the cutover point
 * for the post-quantum migration (PLAN-post-quantum S6): a new algorithm is a new entry, not a new code path.
 */

export type CatalogAlg = 'ed25519';

export interface CatalogKey {
  readonly alg: CatalogAlg;
  /** Base64 of the raw 32-byte Ed25519 public key or its SPKI DER wrapping. */
  readonly key: string;
}

/**
 * The keys a shipped CLI trusts. Empty until OP9 (the operator mints the offline catalog key) supplies the
 * public half: with no key pinned, verification refuses with `keyless` rather than trusting anything.
 */
export const PINNED_CATALOG_KEYS: readonly CatalogKey[] = [];
