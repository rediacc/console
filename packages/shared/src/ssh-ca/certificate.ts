/**
 * OpenSSH user certificates (`ssh-ed25519-cert-v01@openssh.com`, PROTOCOL.certkeys) signed with an
 * Ed25519 authority in Web Crypto (PLAN-config-unlock-security Design F1).
 *
 * Layout: string(type) || string(nonce) || string(pk) || uint64(serial) || uint32(type=1 user) ||
 * string(key id) || string(packed principals) || uint64(valid after) || uint64(valid before) ||
 * string(critical options) || string(extensions) || string(reserved) || string(CA key blob) ||
 * string(signature blob), the signature covering every byte before it.
 *
 * Passes name two principals: `<kind>:<id>` for the audit trail and the class principal
 * (`rediacc-member`, `rediacc-job`, `rediacc-agent`, `rediacc-console`) the machines'
 * `cert-authority` line lists.
 * sshd matches an authorized_keys `principals=` list exactly, with no wildcards, so the class
 * principal is what admits the pass.
 */

import { fromBase64, randomBytes, toBase64 } from '../config-crypto/aes.js';
import {
  ed25519PublicBlob,
  ed25519Sign,
  ed25519Verify,
  parseEd25519PublicBlob,
  SSH_ED25519,
  SshKeyError,
} from './keys.js';
import {
  packOptions,
  packStrings,
  unpackOptions,
  unpackStrings,
  WireFormatError,
  WireReader,
  WireWriter,
} from './wire.js';

export const SSH_ED25519_CERT = 'ssh-ed25519-cert-v01@openssh.com';
const SSH_CERT_TYPE_USER = 1;

/**
 * The kinds a pass is issued for and the class principal each one carries. A `console` pass belongs
 * to one member's browser and is used by the hosted executor: it runs only the renet entry and is
 * valid only from the executor's ranges. A `device` certificate names a browser for the per-command
 * proofs and grants no login: its class principal is never on a machine's line.
 */
export const PASS_CLASS_PRINCIPALS = {
  member: 'rediacc-member',
  job: 'rediacc-job',
  agent: 'rediacc-agent',
  console: 'rediacc-console',
  device: 'rediacc-device',
} as const;
export type PassKind = keyof typeof PASS_CLASS_PRINCIPALS;

/** The principals the machines' `cert-authority` line admits, in line order; never `rediacc-device`. */
export const AUTHORITY_LINE_PRINCIPALS: readonly string[] = [
  PASS_CLASS_PRINCIPALS.member,
  PASS_CLASS_PRINCIPALS.job,
  PASS_CLASS_PRINCIPALS.agent,
  PASS_CLASS_PRINCIPALS.console,
];

/** A member pass may open a terminal and forward ports; it never forwards an agent or X11. */
export const MEMBER_PASS_EXTENSIONS = ['permit-port-forwarding', 'permit-pty'] as const;

/**
 * The one command a console pass runs: the renet entry, which reads the requested command from
 * `SSH_ORIGINAL_COMMAND` and checks its proof before running it.
 */
export const CONSOLE_FORCE_COMMAND = 'renet console-entry';

/** A device certificate is no login; should a line ever admit it, the session runs `false`. */
export const DEVICE_FORCE_COMMAND = 'false';

/** Raised for a certificate that does not parse, or whose signature does not verify. */
export class SshCertificateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SshCertificateError';
  }
}

export interface CertificateFields {
  /** Raw 32-byte Ed25519 key the certificate certifies. */
  subjectPublicKey: Uint8Array;
  serial: bigint;
  keyId: string;
  principals: string[];
  validAfter: Date;
  validBefore: Date;
  /** CIDR list written as the `source-address` critical option; omitted when empty. */
  sourceAddress?: readonly string[];
  /** The one command the certificate may run (`force-command`); omitted when absent. */
  forceCommand?: string;
  /** Extension names, granted with empty data. */
  extensions?: readonly string[];
}

export interface SignCertificateInput extends CertificateFields {
  authorityPrivateKey: CryptoKey;
  /** Raw 32-byte public half of the authority. */
  authorityPublicKey: Uint8Array;
  /** 32 random bytes by default; fixed only by tests. */
  nonce?: Uint8Array;
}

export interface ParsedCertificate extends Required<Omit<CertificateFields, 'forceCommand'>> {
  forceCommand?: string;
  nonce: Uint8Array;
  authorityPublicKey: Uint8Array;
  criticalOptions: Map<string, string>;
  /** The certificate blob (what an SSH client presents as its public key). */
  blob: Uint8Array;
}

function toEpochSeconds(d: Date): bigint {
  const ms = d.getTime();
  if (!Number.isFinite(ms) || ms < 0) throw new SshCertificateError('invalid certificate time');
  return BigInt(Math.floor(ms / 1000));
}

function criticalOptionsOf(fields: CertificateFields): Map<string, string> {
  const options = new Map<string, string>();
  if (fields.forceCommand !== undefined) {
    if (fields.forceCommand.trim() === '') throw new SshCertificateError('empty force-command');
    options.set('force-command', fields.forceCommand);
  }
  if (fields.sourceAddress && fields.sourceAddress.length > 0) {
    for (const cidr of fields.sourceAddress) {
      if (!/^[0-9A-Fa-f:.]+(\/\d{1,3})?$/.test(cidr)) {
        throw new SshCertificateError(`invalid source-address entry: ${cidr}`);
      }
    }
    options.set('source-address', fields.sourceAddress.join(','));
  }
  return options;
}

/** Sign an OpenSSH user certificate; returns the certificate line `ssh-ed25519-cert-v01@openssh.com AAAA...`. */
export async function signCertificate(input: SignCertificateInput): Promise<string> {
  if (input.principals.length === 0) throw new SshCertificateError('a pass names its principals');
  if (input.validBefore.getTime() <= input.validAfter.getTime()) {
    throw new SshCertificateError('validBefore must follow validAfter');
  }
  const nonce = input.nonce ?? randomBytes(32);
  const extensions = new Map((input.extensions ?? []).map((name) => [name, ''] as const));
  const body = new WireWriter()
    .string(SSH_ED25519_CERT)
    .bytes(nonce)
    .bytes(checkRaw(input.subjectPublicKey))
    .uint64(input.serial)
    .uint32(SSH_CERT_TYPE_USER)
    .string(input.keyId)
    .bytes(packStrings(input.principals))
    .uint64(toEpochSeconds(input.validAfter))
    .uint64(toEpochSeconds(input.validBefore))
    .bytes(packOptions(criticalOptionsOf(input)))
    .bytes(packOptions(extensions))
    .bytes(new Uint8Array(0))
    .bytes(ed25519PublicBlob(checkRaw(input.authorityPublicKey)))
    .finish();
  const signature = await ed25519Sign(input.authorityPrivateKey, body);
  const sigBlob = new WireWriter().string(SSH_ED25519).bytes(signature).finish();
  const blob = new WireWriter().raw(body).bytes(sigBlob).finish();
  return `${SSH_ED25519_CERT} ${toBase64(blob)} ${input.keyId}`;
}

function checkRaw(raw: Uint8Array): Uint8Array {
  if (raw.byteLength !== 32) throw new SshCertificateError('an Ed25519 public key is 32 bytes');
  return raw;
}

interface CertificateBody {
  nonce: Uint8Array;
  subjectPublicKey: Uint8Array;
  serial: bigint;
  keyId: string;
  principals: string[];
  validAfter: Date;
  validBefore: Date;
  criticalOptions: Map<string, string>;
  extensions: string[];
  authorityPublicKey: Uint8Array;
  signedLength: number;
  signature: Uint8Array;
}

/** Read every field of a certificate blob; no signature check. */
function readCertificateBody(blob: Uint8Array): CertificateBody {
  const r = new WireReader(blob);
  if (r.string() !== SSH_ED25519_CERT) throw new SshCertificateError('not an Ed25519 certificate');
  const nonce = new Uint8Array(r.bytes());
  const subjectPublicKey = checkRaw(new Uint8Array(r.bytes()));
  const serial = r.uint64();
  if (r.uint32() !== SSH_CERT_TYPE_USER) throw new SshCertificateError('not a user certificate');
  const keyId = r.string();
  const principals = unpackStrings(r.bytes());
  const validAfter = new Date(Number(r.uint64()) * 1000);
  const validBefore = new Date(Number(r.uint64()) * 1000);
  const criticalOptions = unpackOptions(r.bytes());
  const extensions = [...unpackOptions(r.bytes()).keys()];
  r.bytes(); // reserved
  const authorityPublicKey = parseEd25519PublicBlob(r.bytes());
  const signedLength = r.position;
  const sig = new WireReader(r.bytes());
  r.end();
  if (sig.string() !== SSH_ED25519) throw new SshCertificateError('not an Ed25519 signature');
  const signature = new Uint8Array(sig.bytes());
  sig.end();
  return {
    nonce,
    subjectPublicKey,
    serial,
    keyId,
    principals,
    validAfter,
    validBefore,
    criticalOptions,
    extensions,
    authorityPublicKey,
    signedLength,
    signature,
  };
}

function readCertificateBodyChecked(blob: Uint8Array): CertificateBody {
  try {
    return readCertificateBody(blob);
  } catch (err) {
    if (err instanceof WireFormatError || err instanceof SshKeyError) {
      throw new SshCertificateError(err.message);
    }
    throw err;
  }
}

/**
 * Parse a certificate line (or bare base64 blob) and verify its signature under the authority it
 * names. Pass `trustedAuthority` to also require that authority.
 */
export async function parseCertificate(
  lineOrBlob: string,
  trustedAuthority?: Uint8Array
): Promise<ParsedCertificate> {
  const parts = lineOrBlob.trim().split(/\s+/);
  const b64 = parts[0] === SSH_ED25519_CERT ? parts[1] : parts[0];
  if (!b64) throw new SshCertificateError('empty certificate');
  const blob = fromBase64(b64);
  const { signedLength, signature, ...body } = readCertificateBodyChecked(blob);
  const ok = await ed25519Verify(
    body.authorityPublicKey,
    signature,
    blob.subarray(0, signedLength)
  );
  if (!ok) throw new SshCertificateError('certificate signature does not verify');
  if (trustedAuthority && !sameBytes(trustedAuthority, body.authorityPublicKey)) {
    throw new SshCertificateError('certificate is signed by another authority');
  }
  const sourceAddress = body.criticalOptions.get('source-address');
  return {
    ...body,
    sourceAddress: sourceAddress ? sourceAddress.split(',') : [],
    forceCommand: body.criticalOptions.get('force-command'),
    blob,
  };
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.byteLength === b.byteLength && a.every((v, i) => v === b[i]);
}
