/**
 * The signed authority notice: the state of an org's SSH certificate authority that machines apply
 * (PLAN-config-unlock-security Design F2). renet reads it every 5 minutes and on an admin push,
 * and rewrites the `cert-authority` line of the rediacc user to match.
 *
 * Envelope (JSON): `{ v: 1, payload: base64(payload bytes), signer: "ssh-ed25519 AAAA...",
 * signature: base64(Ed25519 over "rediacc-sshca-notice-v1\n" || payload bytes) }`.
 * The signature covers the exact payload bytes, so no side canonicalizes JSON.
 *
 * Payload (JSON): `{ v: 1, orgId, serial, kind, issuedAt, authorities, principals, from }`.
 * - `install`: the first state, signed by the authority it names.
 * - `rotate`: a new authority, signed by the authority the machines trust now.
 * - `cutoff`: no authority at all (`authorities` empty), signed by the trusted authority; the line
 *   is removed and only a hand re-install brings it back.
 * A machine applies a notice only when its signer is an authority it trusts now, its `orgId` is the
 * installed org, and its `serial` is above the installed serial. The Go twin is
 * private/renet/pkg/sshca.
 */

import { fromBase64, toBase64 } from '../config-crypto/aes.js';
import { AUTHORITY_LINE_PRINCIPALS } from './certificate.js';
import { ed25519Sign, ed25519Verify, formatPublicKeyLine, parsePublicKeyLine } from './keys.js';

export const NOTICE_SIGNATURE_DOMAIN = 'rediacc-sshca-notice-v1\n';
export const NOTICE_VERSION = 1;
/** How often a machine fetches the notice. */
export const NOTICE_POLL_INTERVAL_SECONDS = 300;

export type NoticeKind = 'install' | 'rotate' | 'cutoff';

export interface AuthorityNoticePayload {
  v: 1;
  orgId: string;
  serial: number;
  kind: NoticeKind;
  issuedAt: string;
  /** OpenSSH public key lines (`ssh-ed25519 AAAA...`) the machines trust; empty for a cut-off. */
  authorities: string[];
  principals: string[];
  /** CIDR ranges for the line's `from=` option; empty for none. */
  from: string[];
}

export interface AuthorityNoticeEnvelope {
  v: 1;
  payload: string;
  signer: string;
  signature: string;
}

/** Raised for a notice that must not be applied. */
export class AuthorityNoticeError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'NOTICE_MALFORMED'
      | 'NOTICE_UNTRUSTED_SIGNER'
      | 'NOTICE_BAD_SIGNATURE'
      | 'NOTICE_WRONG_ORG'
      | 'NOTICE_STALE'
  ) {
    super(message);
    this.name = 'AuthorityNoticeError';
  }
}

const encoder = new TextEncoder();

function signedBytes(payload: Uint8Array): Uint8Array {
  const domain = encoder.encode(NOTICE_SIGNATURE_DOMAIN);
  const out = new Uint8Array(domain.byteLength + payload.byteLength);
  out.set(domain, 0);
  out.set(payload, domain.byteLength);
  return out;
}

function checkPayload(p: AuthorityNoticePayload): void {
  const ok =
    p.v === NOTICE_VERSION &&
    typeof p.orgId === 'string' &&
    p.orgId.length > 0 &&
    Number.isSafeInteger(p.serial) &&
    p.serial > 0 &&
    (p.kind === 'install' || p.kind === 'rotate' || p.kind === 'cutoff') &&
    typeof p.issuedAt === 'string' &&
    Array.isArray(p.authorities) &&
    Array.isArray(p.principals) &&
    Array.isArray(p.from);
  if (!ok)
    throw new AuthorityNoticeError('authority notice payload is malformed', 'NOTICE_MALFORMED');
  if ((p.kind === 'cutoff') !== (p.authorities.length === 0)) {
    throw new AuthorityNoticeError(
      'a cut-off names no authority and every other notice names one',
      'NOTICE_MALFORMED'
    );
  }
  for (const line of p.authorities) parsePublicKeyLine(line);
}

export interface SignNoticeInput {
  orgId: string;
  serial: number;
  kind: NoticeKind;
  /** Raw 32-byte keys the machines trust after the notice. */
  authorities: Uint8Array[];
  from?: string[];
  issuedAt?: Date;
  signerPrivateKey: CryptoKey;
  signerPublicKey: Uint8Array;
}

/** Build and sign an authority notice; returns the envelope as JSON text. */
export async function signAuthorityNotice(input: SignNoticeInput): Promise<string> {
  const payload: AuthorityNoticePayload = {
    v: NOTICE_VERSION,
    orgId: input.orgId,
    serial: input.serial,
    kind: input.kind,
    issuedAt: (input.issuedAt ?? new Date()).toISOString(),
    authorities: input.authorities.map((raw) => formatPublicKeyLine(raw)),
    principals: [...AUTHORITY_LINE_PRINCIPALS],
    from: input.from ?? [],
  };
  checkPayload(payload);
  const bytes = encoder.encode(JSON.stringify(payload));
  const signature = await ed25519Sign(input.signerPrivateKey, signedBytes(bytes));
  const envelope: AuthorityNoticeEnvelope = {
    v: NOTICE_VERSION,
    payload: toBase64(bytes),
    signer: formatPublicKeyLine(input.signerPublicKey),
    signature: toBase64(signature),
  };
  return JSON.stringify(envelope);
}

/** Parse an envelope and its payload without checking trust (the server's shape check). */
export function readAuthorityNotice(envelopeJson: string): {
  envelope: AuthorityNoticeEnvelope;
  payload: AuthorityNoticePayload;
} {
  let envelope: AuthorityNoticeEnvelope;
  let payload: AuthorityNoticePayload;
  try {
    const parsed = JSON.parse(envelopeJson) as AuthorityNoticeEnvelope | null;
    if (!parsed) throw new Error('envelope');
    envelope = parsed;
    if (
      envelope.v !== NOTICE_VERSION ||
      typeof envelope.payload !== 'string' ||
      typeof envelope.signer !== 'string' ||
      typeof envelope.signature !== 'string'
    ) {
      throw new Error('envelope');
    }
    payload = JSON.parse(new TextDecoder().decode(fromBase64(envelope.payload)));
    parsePublicKeyLine(envelope.signer);
  } catch {
    throw new AuthorityNoticeError('authority notice is malformed', 'NOTICE_MALFORMED');
  }
  try {
    checkPayload(payload);
  } catch (err) {
    if (err instanceof AuthorityNoticeError) throw err;
    throw new AuthorityNoticeError('authority notice names a malformed key', 'NOTICE_MALFORMED');
  }
  return { envelope, payload };
}

export interface VerifyNoticeOptions {
  /** OpenSSH public key lines the verifier trusts now. */
  trusted: readonly string[];
  orgId: string;
  /** The serial already applied; the notice must be strictly above it. */
  appliedSerial: number;
}

/** Verify a notice for application; returns its payload or throws {@link AuthorityNoticeError}. */
export async function verifyAuthorityNotice(
  envelopeJson: string,
  opts: VerifyNoticeOptions
): Promise<AuthorityNoticePayload> {
  const { envelope, payload } = readAuthorityNotice(envelopeJson);
  const signer = parsePublicKeyLine(envelope.signer);
  const trusted = opts.trusted.map((line) => parsePublicKeyLine(line));
  if (!trusted.some((t) => t.every((b, i) => b === signer[i]))) {
    throw new AuthorityNoticeError(
      'authority notice is signed by a key this machine does not trust',
      'NOTICE_UNTRUSTED_SIGNER'
    );
  }
  const ok = await ed25519Verify(
    signer,
    fromBase64(envelope.signature),
    signedBytes(fromBase64(envelope.payload))
  );
  if (!ok) {
    throw new AuthorityNoticeError(
      'authority notice signature does not verify',
      'NOTICE_BAD_SIGNATURE'
    );
  }
  if (payload.orgId !== opts.orgId) {
    throw new AuthorityNoticeError('authority notice is for another org', 'NOTICE_WRONG_ORG');
  }
  if (payload.serial <= opts.appliedSerial) {
    throw new AuthorityNoticeError(
      'authority notice is not newer than the applied one',
      'NOTICE_STALE'
    );
  }
  return payload;
}

/**
 * The authorized_keys line a machine writes for one authority:
 * `cert-authority,principals="rediacc-member,rediacc-job,rediacc-agent"[,from="..."] ssh-ed25519 AAAA... <comment>`.
 */
export function authorityLine(
  authority: string,
  opts: { principals?: readonly string[]; from?: readonly string[]; comment?: string } = {}
): string {
  const principals = opts.principals ?? AUTHORITY_LINE_PRINCIPALS;
  const options = [`cert-authority`, `principals="${principals.join(',')}"`];
  if (opts.from && opts.from.length > 0) options.push(`from="${opts.from.join(',')}"`);
  const key = formatPublicKeyLine(parsePublicKeyLine(authority));
  return `${options.join(',')} ${key}${opts.comment ? ` ${opts.comment}` : ''}`;
}
