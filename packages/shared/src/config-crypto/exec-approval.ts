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
export interface ApprovalAttestationClaims extends AttestedRun {
  v: 1;
  /** The consumed challenge, base64url. */
  challenge: string;
}

/** How long an attestation admits its request: the relay hop, with room for a slow executor. */
export const APPROVAL_ATTESTATION_TTL_MS = 2 * 60_000;

const ATTESTATION_INFO = 'rediacc-approval-attestation-v1';

/**
 * The key of a word of the account server: HMAC-SHA256 under HKDF of the executor leg's bearer token, one key per `info`.
 * The account server mints that token and the executor introspects it, so the two share it. A browser never sees it; a
 * caller that comes with a token of its own holds that token, so such a word counts only from a caller whom the account
 * server has attested. The binding that holds against a hostile hop is the challenge inside the sealed request.
 */
async function attestationKey(bearer: string, info: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', buf(encoder.encode(bearer)), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: buf(encoder.encode(info)),
    },
    ikm,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  ) as Promise<CryptoKey>;
}

/** Whom a word of the account server is about, and until when it counts. */
interface AttestedRun {
  userId: string;
  orgId: string;
  /** The executor session the request runs in. */
  sessionId: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

type Expected = Omit<AttestedRun, 'expiresAt'> & { now: number };

const refusalOf =
  (what: string, code: ConstructorParameters<typeof ExecChannelError>[1]) => (why: string) =>
    new ExecChannelError(`${what} ${why}.`, code);

/** What the MAC covers: the domain, the claims of the kind, and the four that every kind has. */
const signedBytes = (info: string, own: readonly unknown[], run: AttestedRun): Uint8Array =>
  encoder.encode(
    JSON.stringify([info, ...own, run.userId, run.orgId, run.sessionId, run.expiresAt])
  );

/** A signed word; the token is base64url of `{claims, mac}`. */
async function signWord(
  info: string,
  claims: AttestedRun,
  own: readonly unknown[],
  bearer: string
): Promise<string> {
  const key = await attestationKey(bearer, info);
  const mac = await crypto.subtle.sign('HMAC', key, buf(signedBytes(info, own, claims)));
  return toBase64Url(encodeJson({ claims, mac: toBase64Url(new Uint8Array(mac)) }));
}

/** Read a signed word: its form, the MAC under the leg bearer, then whom it is about and its expiry. */
async function readWord<T extends AttestedRun>(
  { info, token, bearer }: { info: string; token: string; bearer: string },
  { isOwn, ownOf }: { isOwn: (claims: Partial<T>) => boolean; ownOf: (claims: T) => unknown[] },
  expected: Expected,
  refuse: (why: string) => ExecChannelError
): Promise<T> {
  let claims: T;
  let mac: Uint8Array;
  try {
    const parsed = JSON.parse(decoder.decode(fromBase64Url(token)));
    const read: Partial<T> = parsed.claims;
    const texts = [read.userId, read.orgId, read.sessionId, parsed.mac];
    if (!isOwn(read) || !texts.every(isText) || typeof read.expiresAt !== 'number') {
      throw refuse('is malformed');
    }
    claims = read as T;
    mac = fromBase64Url(parsed.mac);
  } catch {
    throw refuse('is malformed');
  }
  const key = await attestationKey(bearer, info);
  const signed = buf(signedBytes(info, ownOf(claims), claims));
  if (!(await crypto.subtle.verify('HMAC', key, buf(mac), signed))) {
    throw refuse('does not verify under this leg');
  }
  if (claims.userId !== expected.userId || claims.orgId !== expected.orgId) {
    throw refuse('names another user or organization');
  }
  if (claims.sessionId !== expected.sessionId) throw refuse('names another session');
  if (claims.expiresAt <= expected.now) throw refuse('has expired');
  return claims;
}

/** Sign an attestation: a passkey was used for the run whose challenge it names. */
export async function signApprovalAttestation(
  claims: Omit<ApprovalAttestationClaims, 'v'>,
  bearer: string
): Promise<string> {
  const full: ApprovalAttestationClaims = { v: 1, ...claims };
  return await signWord(ATTESTATION_INFO, full, [full.v, full.challenge], bearer);
}

/**
 * Verify an attestation for the request the executor opened: the MAC under the leg bearer, the user, org and session, the
 * expiry, then the challenge. Throws EXEC_APPROVAL_ATTESTATION_INVALID.
 */
export async function verifyApprovalAttestation(
  token: string,
  bearer: string,
  expected: Expected & { challenge: string }
): Promise<ApprovalAttestationClaims> {
  const refuse = refusalOf('The approval attestation', 'EXEC_APPROVAL_ATTESTATION_INVALID');
  const claims = await readWord<ApprovalAttestationClaims>(
    { info: ATTESTATION_INFO, token, bearer },
    {
      isOwn: ({ v, challenge }) => v === 1 && isText(challenge),
      ownOf: ({ v, challenge }) => [v, challenge],
    },
    expected,
    refuse
  );
  if (claims.challenge !== expected.challenge) throw refuse('names another challenge');
  return claims;
}

/** How a run that asks for the passkey can be let in without one of its own: by the touch for a whole recipe, or in an open window. */
export const RUN_ADMISSIONS = ['recipe', 'window'] as const;
export type RunAdmission = (typeof RUN_ADMISSIONS)[number];

/** The claims of an admission: how the account server let this very run in. */
export interface RunAdmissionClaims extends AttestedRun {
  v: 1;
  by: RunAdmission;
  /** The step digest of the run, which the executor works out again from the request it opened. */
  digest: string;
  /** Fresh for each admission, so that no two are the same. */
  nonce: string;
}

const ADMISSION_INFO = 'rediacc-run-admission-v1';

/**
 * Sign the word that a run was let in by the touch for its recipe or in an open window. It has a domain of its own, so it
 * never passes for the attestation of a passkey. As that one it counts only from a caller whom the account server has
 * attested: one that comes with a token of its own could sign it.
 */
export async function signRunAdmission(
  claims: Omit<RunAdmissionClaims, 'v' | 'nonce'>,
  bearer: string
): Promise<string> {
  const full: RunAdmissionClaims = { v: 1, nonce: newApprovalNonce(), ...claims };
  return await signWord(ADMISSION_INFO, full, admissionFields(full), bearer);
}

const admissionFields = ({ v, by, digest, nonce }: RunAdmissionClaims): unknown[] => {
  return [v, by, digest, nonce];
};

/**
 * How a run was let in, by the word that came with it: checked like an attestation, and for exactly the run whose digest
 * the executor worked out. Throws EXEC_RUN_ADMISSION_INVALID, for a way in that it does not know as well.
 */
export async function verifyRunAdmission(
  token: string,
  bearer: string,
  expected: Expected & { digest: string }
): Promise<RunAdmission> {
  const refuse = refusalOf('The admission of the run', 'EXEC_RUN_ADMISSION_INVALID');
  const { by, digest } = await readWord<RunAdmissionClaims>(
    { info: ADMISSION_INFO, token, bearer },
    {
      isOwn: ({ v, by, digest, nonce }) =>
        v === 1 &&
        (RUN_ADMISSIONS as readonly unknown[]).includes(by) &&
        isText(digest) &&
        isText(nonce),
      ownOf: admissionFields,
    },
    expected,
    refuse
  );
  if (digest !== expected.digest) throw refuse('names another run');
  return by;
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
