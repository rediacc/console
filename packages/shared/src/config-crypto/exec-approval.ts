/**
 * Approvals under sealing (PLAN-config-unlock-security Design E3): the approval challenge, the
 * account server's attestation, and the executor's check that binds both to the sealed request.
 */

import { ExecChannelError, fromBase64Url, toBase64Url } from './exec-channel.js';
import { encodeJson, type SealedApproval } from './exec-transport.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

const APPROVE_DOMAIN = 'rediacc-approve-v1';

/** The bytes of a nonce: 32 random bytes. */
export const APPROVAL_NONCE_BYTES = 32;

/** A fresh approval nonce, base64url. */
export function newApprovalNonce(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(APPROVAL_NONCE_BYTES)));
}

/**
 * The approval challenge for one run: SHA-256("rediacc-approve-v1" || d || nonce), with `d` the
 * lowercase hex step digest and the nonce its raw bytes. The account server issues it, the client
 * signs it with the passkey, and the executor recomputes it from the request it opened.
 */
export async function approvalChallenge(digest: string, nonce: string): Promise<Uint8Array> {
  const bytes = concat(
    encoder.encode(APPROVE_DOMAIN),
    encoder.encode(digest),
    fromBase64Url(nonce)
  );
  return new Uint8Array(await crypto.subtle.digest('SHA-256', buf(bytes)));
}

/**
 * The passkey purpose of a tap given on a second device for an action request a requester raised (the CLI, the
 * portal AI chat or an MCP grant; PLAN-cli-approval-tap D2). The account server issues the challenge bound to the
 * request id, and the browser signs the same `approvalChallenge(digest, nonce)` an in-tab `approve-action` tap
 * signs, so the receipt the requester redeems admits a run, and passes `verifySealedApproval`, exactly as such a
 * tap does: the challenge is recomputed from the digest of the command actually run.
 *
 * The challenge bytes carry no purpose, deliberately: the executor recomputes them from the digest and the sealed
 * nonce and never learns which purpose issued them, so a purpose input would be one the hop chooses. The purpose
 * is held apart by the issuing account server instead: every challenge it issues is a fresh 32-byte nonce, stored
 * with its purpose and consumed only under that purpose (`consumeKey` `<purpose>:<challenge>`,
 * private/account/src/services/action-approval.service.ts `issue` and `consume`). A `remote-action` assertion
 * therefore answers a challenge no `approve-action` row holds, and the reverse.
 */
export const REMOTE_ACTION_PURPOSE = 'remote-action';

/** The passkey purposes whose challenge is `approvalChallenge(digest, nonce)`. */
export const EXEC_APPROVAL_PURPOSES = ['approve-action', REMOTE_ACTION_PURPOSE] as const;
export type ExecApprovalPurpose = (typeof EXEC_APPROVAL_PURPOSES)[number];

/** Whether a passkey purpose signs an exec approval challenge. */
export function isExecApprovalPurpose(value: unknown): value is ExecApprovalPurpose {
  return (EXEC_APPROVAL_PURPOSES as readonly unknown[]).includes(value);
}

/** The signed claims of an approval attestation. */
export interface ApprovalAttestationClaims {
  v: 1;
  /** The consumed challenge, base64url. */
  challenge: string;
  userId: string;
  orgId: string;
  /** The executor session the approved request runs in. */
  sessionId: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

/** How long an attestation admits its request: the relay hop, with room for a slow executor. */
export const APPROVAL_ATTESTATION_TTL_MS = 2 * 60_000;

const ATTESTATION_INFO = 'rediacc-approval-attestation-v1';

/**
 * The attestation key: HMAC-SHA256 under HKDF of the executor leg's bearer token. The account
 * server mints that token and the executor introspects it, so the two share it and the browser
 * never sees it. The attestation adds the account server's word that the passkey verified; the
 * binding that holds against a hostile hop is the challenge inside the sealed request.
 */
async function attestationKey(bearer: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', buf(encoder.encode(bearer)), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: buf(encoder.encode(ATTESTATION_INFO)),
    },
    ikm,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  ) as Promise<CryptoKey>;
}

function claimsBytes(claims: ApprovalAttestationClaims): Uint8Array {
  return encoder.encode(
    JSON.stringify([
      ATTESTATION_INFO,
      claims.v,
      claims.challenge,
      claims.userId,
      claims.orgId,
      claims.sessionId,
      claims.expiresAt,
    ])
  );
}

/** Sign an attestation; the token is base64url of `{claims, mac}`. */
export async function signApprovalAttestation(
  claims: Omit<ApprovalAttestationClaims, 'v'>,
  bearer: string
): Promise<string> {
  const full: ApprovalAttestationClaims = { v: 1, ...claims };
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', await attestationKey(bearer), buf(claimsBytes(full)))
  );
  return toBase64Url(encodeJson({ claims: full, mac: toBase64Url(mac) }));
}

/**
 * Verify an attestation for the request the executor opened: the MAC under the leg bearer, then
 * the challenge, user, org and session, then the expiry. Throws EXEC_APPROVAL_ATTESTATION_INVALID.
 */
export async function verifyApprovalAttestation(
  token: string,
  bearer: string,
  expected: { challenge: string; userId: string; orgId: string; sessionId: string; now: number }
): Promise<ApprovalAttestationClaims> {
  const refuse = (why: string) =>
    new ExecChannelError(`The approval attestation ${why}.`, 'EXEC_APPROVAL_ATTESTATION_INVALID');
  let parsed: { claims?: Partial<ApprovalAttestationClaims>; mac?: unknown };
  try {
    parsed = JSON.parse(decoder.decode(fromBase64Url(token)));
  } catch {
    throw refuse('is malformed');
  }
  const c = parsed.claims;
  if (
    c?.v !== 1 ||
    !isText(c.challenge) ||
    !isText(c.userId) ||
    !isText(c.orgId) ||
    !isText(c.sessionId) ||
    typeof c.expiresAt !== 'number' ||
    !isText(parsed.mac)
  ) {
    throw refuse('is malformed');
  }
  const claims = c as ApprovalAttestationClaims;
  let mac: Uint8Array;
  try {
    mac = fromBase64Url(parsed.mac as string);
  } catch {
    throw refuse('is malformed');
  }
  const valid = await crypto.subtle.verify(
    'HMAC',
    await attestationKey(bearer),
    buf(mac),
    buf(claimsBytes(claims))
  );
  if (!valid) throw refuse('does not verify under this leg');
  if (claims.challenge !== expected.challenge) throw refuse('names another challenge');
  if (claims.userId !== expected.userId || claims.orgId !== expected.orgId) {
    throw refuse('names another user or organization');
  }
  if (claims.sessionId !== expected.sessionId) throw refuse('names another session');
  if (claims.expiresAt <= expected.now) throw refuse('has expired');
  return claims;
}

/**
 * The executor's check of a sealed approval (Design E3): the challenge recomputed from the digest
 * of the request it opened and the sealed nonce must equal the sealed challenge, and the account
 * server's attestation must name that challenge, the principal and the session. A request swapped
 * after the tap recomputes another challenge and is refused.
 */
export async function verifySealedApproval(input: {
  approval: SealedApproval | undefined;
  attestation: string | undefined;
  digest: string;
  bearer: string;
  userId: string;
  orgId: string;
  sessionId: string;
  now: number;
}): Promise<boolean> {
  if (!input.approval && !input.attestation) return false;
  if (!input.approval) {
    throw new ExecChannelError(
      'The account server attests an approval the sealed request does not carry.',
      'EXEC_APPROVAL_UNBOUND'
    );
  }
  if (!input.attestation) {
    throw new ExecChannelError(
      'The sealed request carries an approval no attestation vouches for.',
      'EXEC_APPROVAL_UNBOUND'
    );
  }
  let recomputed: string;
  try {
    recomputed = toBase64Url(await approvalChallenge(input.digest, input.approval.nonce));
  } catch {
    throw new ExecChannelError('The sealed approval nonce is malformed.', 'EXEC_APPROVAL_UNBOUND');
  }
  if (recomputed !== input.approval.challenge) {
    throw new ExecChannelError(
      'The approval was given for a different command than the one sealed.',
      'EXEC_APPROVAL_UNBOUND'
    );
  }
  await verifyApprovalAttestation(input.attestation, input.bearer, {
    challenge: recomputed,
    userId: input.userId,
    orgId: input.orgId,
    sessionId: input.sessionId,
    now: input.now,
  });
  return true;
}
