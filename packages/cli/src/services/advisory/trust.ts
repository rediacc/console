/**
 * Signature verification of curated advisories before the CLI acts on one (PLAN-ai-security-fixes-mobile
 * Design F6, F8). Every entry the CLI reads, from the account server's feed or from an imported feed
 * file, is a `SignedAdvisory`; only `verifyAdvisoryEntry` turns one into a `VerifiedAdvisory`, and the
 * probe engine accepts nothing else, so no probe spec runs without a signature check first.
 *
 * The trust anchor is the key set shipped in the CLI (`SIGNING_KEYS`, the account key that also
 * signs regions and subscriptions), chosen by the entry's `keyId`. A shipped key is an Ed25519 SPKI,
 * or during the post-quantum cutover a raw ML-DSA-65 key (PLAN-post-quantum S6), whose entries carry
 * their key id inside the signed bytes. A key named by the entry and not shipped is refused; the
 * entry never brings its own key.
 */
import {
  type CuratedAdvisory,
  importAdvisoryPublicKey,
  signedAdvisorySchema,
  verifySignedAdvisory,
} from '@rediacc/shared/advisory';
import { SIGNING_KEYS, type SigningKey } from '@rediacc/shared/subscription';

declare const verified: unique symbol;

/** An advisory whose signature verified under a trusted key; only `verifyAdvisoryEntry` makes one. */
export type VerifiedAdvisory = CuratedAdvisory & { readonly [verified]: true };

/** Why an entry was refused. */
export type RefusalReason = 'malformed' | 'unknown-key' | 'signature';

export type EntryVerdict =
  | { ok: true; advisory: VerifiedAdvisory; keyId: string }
  | { ok: false; reason: RefusalReason; id?: string };

const importedKeys = new Map<string, Promise<CryptoKey>>();

function importOnce(spki: string): Promise<CryptoKey> {
  let key = importedKeys.get(spki);
  if (!key) {
    key = importAdvisoryPublicKey(spki);
    importedKeys.set(spki, key);
  }
  return key;
}

/** The id an entry claims, read without trusting it, so a refusal can name the advisory. */
function claimedId(entry: unknown): string | undefined {
  const id = (entry as { advisory?: { id?: unknown } } | null)?.advisory?.id;
  return typeof id === 'string' ? id : undefined;
}

/**
 * Verifies one feed entry under the shipped keys (or `keys`, for tests and key rotation). A
 * malformed entry, an entry signed by a key the CLI does not ship, and a signature that does not
 * cover these exact bytes are each refused with their reason.
 */
export async function verifyAdvisoryEntry(
  entry: unknown,
  keys: readonly SigningKey[] = SIGNING_KEYS
): Promise<EntryVerdict> {
  const id = claimedId(entry);
  const parsed = signedAdvisorySchema.safeParse(entry);
  if (!parsed.success) return { ok: false, reason: 'malformed', ...(id && { id }) };
  const key = keys.find((k) => k.keyId === parsed.data.keyId);
  if (!key) return { ok: false, reason: 'unknown-key', ...(id && { id }) };
  const advisory = await verifySignedAdvisory(entry, await importOnce(key.publicKeySpki));
  if (!advisory) return { ok: false, reason: 'signature', ...(id && { id }) };
  return { ok: true, advisory: advisory as VerifiedAdvisory, keyId: key.keyId };
}
