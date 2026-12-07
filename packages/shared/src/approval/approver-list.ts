/**
 * The approver credential list (PLAN-fu-approvals AK1, ruling I1): the approval passkeys an org's machines accept.
 *
 * An entry names a member, one WebAuthn credential (its id, public key and relying-party id) and, once an org admin
 * signed it, the admin's signature. The account server stores and transports the list; it is never the authority:
 * an entry is trusted only while it carries an admin signature over this entry's own digest, which the verifier
 * (renet, AK3) recomputes from the entry rather than reading a status the server sends. A server that adds an entry
 * without an admin signature therefore yields a `pending` entry, and so does one that attaches a signature made
 * over another entry.
 *
 * The admin signs with the approval passkey assertion over `approverEntryChallenge(digest)`; the assertion fields
 * are stored unchanged so the verifier checks them against the admin's own entry in the list.
 */
import { z } from 'zod';

const encoder = new TextEncoder();
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const HEX_DIGEST = /^[0-9a-f]{64}$/;

/** The domain prefix of the digest an entry is identified by. */
export const APPROVER_ENTRY_DIGEST_DOMAIN = 'rediacc-approver-entry-v1';
/** The domain prefix of the challenge an admin's passkey signs to confirm an entry. */
export const APPROVER_ENTRY_CHALLENGE_DOMAIN = 'rediacc-approver-entry-sign-v1';

/** What a verifier derives from an entry and its signature: only `signed` is trusted. */
export const APPROVER_ENTRY_STATUSES = ['pending', 'signed', 'revoked'] as const;
export type ApproverEntryStatus = (typeof APPROVER_ENTRY_STATUSES)[number];

const base64url = (max: number) => z.string().min(1).max(max).regex(BASE64URL);

/** The WebAuthn assertion fields of an admin's confirmation, stored as the device produced them. */
export const AdminAssertionSchema = z.strictObject({
  authenticatorData: base64url(8192),
  clientDataJSON: base64url(8192),
  signature: base64url(4096),
});
type AdminAssertion = z.infer<typeof AdminAssertionSchema>;

/** An org admin's confirmation of one entry. */
export const AdminSignatureSchema = z.strictObject({
  adminId: z.string().min(1).max(128),
  adminCredentialId: base64url(1024),
  /** The digest of the entry the admin signed; a signature over another entry does not confirm this one. */
  entryDigest: z.string().regex(HEX_DIGEST),
  assertion: AdminAssertionSchema,
  signedAt: z.string().min(1).max(64),
});
type AdminSignature = z.infer<typeof AdminSignatureSchema>;

export const ApproverEntrySchema = z.strictObject({
  id: z.string().min(1).max(128),
  orgId: z.string().min(1).max(128),
  memberId: z.string().min(1).max(128),
  credentialId: base64url(1024),
  publicKey: base64url(4096),
  rpId: z.string().min(1).max(255),
  createdAt: z.string().min(1).max(64),
  signature: AdminSignatureSchema.nullable(),
  revokedAt: z.string().min(1).max(64).nullable(),
});
type ApproverEntry = z.infer<typeof ApproverEntrySchema>;

export const ApproverListSchema = z.strictObject({
  orgId: z.string().min(1).max(128),
  entries: z.array(ApproverEntrySchema).max(1000),
});
type ApproverList = z.infer<typeof ApproverListSchema>;

/** The fields an entry is identified by: what an admin's signature must cover. */
export interface ApproverEntryKey {
  orgId: string;
  memberId: string;
  credentialId: string;
  publicKey: string;
  rpId: string;
}

function hex(bytes: ArrayBuffer): string {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function sha256(bytes: Uint8Array): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>);
}

/** Length-prefixed fields, so no two entries share a byte string by moving a boundary. */
function framed(domain: string, fields: readonly string[]): Uint8Array {
  const parts = [domain, ...fields].map((f) => encoder.encode(f));
  const out = new Uint8Array(parts.reduce((n, p) => n + 4 + p.length, 0));
  const view = new DataView(out.buffer);
  let offset = 0;
  for (const p of parts) {
    view.setUint32(offset, p.length);
    out.set(p, offset + 4);
    offset += 4 + p.length;
  }
  return out;
}

/** The lowercase hex SHA-256 identifying an entry: org, member, credential id, public key and relying-party id. */
export async function approverEntryDigest(entry: ApproverEntryKey): Promise<string> {
  return hex(
    await sha256(
      framed(APPROVER_ENTRY_DIGEST_DOMAIN, [
        entry.orgId,
        entry.memberId,
        entry.credentialId,
        entry.publicKey,
        entry.rpId,
      ])
    )
  );
}

/** The 32 challenge bytes an admin's passkey signs to confirm the entry with this digest. */
export async function approverEntryChallenge(digest: string): Promise<Uint8Array> {
  return new Uint8Array(await sha256(framed(APPROVER_ENTRY_CHALLENGE_DOMAIN, [digest])));
}

/**
 * The status a verifier derives: `revoked` once revoked, `signed` only while the signature names this entry's own
 * digest, and `pending` otherwise. The cryptographic check of the assertion itself is the verifier's (AK3) and the
 * service's at signing time; this predicate is the shape check that no stored flag can override.
 */
export async function approverEntryStatus(entry: ApproverEntry): Promise<ApproverEntryStatus> {
  if (entry.revokedAt) return 'revoked';
  if (!entry.signature) return 'pending';
  return entry.signature.entryDigest === (await approverEntryDigest(entry)) ? 'signed' : 'pending';
}

/** The entries a verifier may trust: the signed ones that are not revoked. */
export async function trustedApprovers(list: ApproverList): Promise<ApproverEntry[]> {
  const out: ApproverEntry[] = [];
  for (const entry of list.entries) {
    if (entry.orgId === list.orgId && (await approverEntryStatus(entry)) === 'signed') {
      out.push(entry);
    }
  }
  return out;
}

export type { AdminAssertion, AdminSignature, ApproverEntry, ApproverList };
