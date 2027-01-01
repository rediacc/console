/**
 * Ed25519 keys in OpenSSH form, through Web Crypto only (browser, Workers and Node alike).
 *
 * A public key travels as the OpenSSH line `ssh-ed25519 <base64 blob> [comment]`, whose blob is
 * string("ssh-ed25519") || string(32-byte key). A private key travels as its 32-byte seed and is
 * imported as PKCS#8.
 */

import { fromBase64, toBase64 } from '../config-crypto/aes.js';
import { WireFormatError, WireReader, WireWriter } from './wire.js';

export const SSH_ED25519 = 'ssh-ed25519';

/** The fixed DER prefix of an Ed25519 PKCS#8 private key; the 32-byte seed follows it. */
const PKCS8_ED25519_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x04, 0x22, 0x04, 0x20,
]);

/** A copy of the bytes in a fresh ArrayBuffer, the form Web Crypto's typings take. */
function ab(data: Uint8Array): ArrayBuffer {
  return data.slice().buffer as ArrayBuffer;
}

/** Raised for a key that is not an Ed25519 key in the expected form. */
export class SshKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SshKeyError';
  }
}

/** An Ed25519 key pair: the signing key (non-extractable unless asked) and its raw public half. */
export interface Ed25519KeyPair {
  privateKey: CryptoKey;
  publicKey: Uint8Array;
}

/** The SSH public key blob of a raw 32-byte Ed25519 key. */
export function ed25519PublicBlob(raw: Uint8Array): Uint8Array {
  if (raw.byteLength !== 32) throw new SshKeyError('an Ed25519 public key is 32 bytes');
  return new WireWriter().string(SSH_ED25519).bytes(raw).finish();
}

/** The OpenSSH public key line of a raw Ed25519 key. */
export function formatPublicKeyLine(raw: Uint8Array, comment?: string): string {
  const line = `${SSH_ED25519} ${toBase64(ed25519PublicBlob(raw))}`;
  return comment ? `${line} ${comment}` : line;
}

/** Parse an `ssh-ed25519 AAAA... [comment]` line into its raw 32-byte key. */
export function parsePublicKeyLine(line: string): Uint8Array {
  const [type, b64] = line.trim().split(/\s+/);
  if (type !== SSH_ED25519 || !b64)
    throw new SshKeyError('expected an ssh-ed25519 public key line');
  return parseEd25519PublicBlob(fromBase64(b64));
}

/** Parse an SSH Ed25519 public key blob into its raw 32-byte key. */
export function parseEd25519PublicBlob(blob: Uint8Array): Uint8Array {
  try {
    const r = new WireReader(blob);
    if (r.string() !== SSH_ED25519) throw new SshKeyError('not an ssh-ed25519 key blob');
    const raw = r.bytes();
    r.end();
    if (raw.byteLength !== 32) throw new SshKeyError('an Ed25519 public key is 32 bytes');
    return new Uint8Array(raw);
  } catch (err) {
    if (err instanceof WireFormatError) throw new SshKeyError(err.message);
    throw err;
  }
}

/** `SHA256:<unpadded base64>` of a public key blob, the fingerprint `ssh-keygen -l` prints. */
export async function fingerprintSha256(blob: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', ab(blob)));
  return `SHA256:${toBase64(digest).replace(/=+$/, '')}`;
}

/** Generate an Ed25519 key pair; the private key is extractable only when asked (to seal it). */
export async function generateEd25519KeyPair(extractable = false): Promise<Ed25519KeyPair> {
  const pair = (await crypto.subtle.generateKey({ name: 'Ed25519' }, extractable, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { privateKey: pair.privateKey, publicKey };
}

/** Import a 32-byte Ed25519 seed as a non-extractable signing key. */
export function importEd25519Seed(seed: Uint8Array): Promise<CryptoKey> {
  if (seed.byteLength !== 32) throw new SshKeyError('an Ed25519 seed is 32 bytes');
  const pkcs8 = new Uint8Array(PKCS8_ED25519_PREFIX.byteLength + 32);
  pkcs8.set(PKCS8_ED25519_PREFIX, 0);
  pkcs8.set(seed, PKCS8_ED25519_PREFIX.byteLength);
  return crypto.subtle
    .importKey('pkcs8', ab(pkcs8), { name: 'Ed25519' }, false, ['sign'])
    .finally(() => pkcs8.fill(0));
}

/** The 32-byte seed of an extractable Ed25519 private key; the caller zeroes it after use. */
export async function exportEd25519Seed(privateKey: CryptoKey): Promise<Uint8Array> {
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey));
  try {
    if (
      pkcs8.byteLength !== PKCS8_ED25519_PREFIX.byteLength + 32 ||
      !PKCS8_ED25519_PREFIX.every((b, i) => pkcs8[i] === b)
    ) {
      throw new SshKeyError('not an Ed25519 PKCS#8 private key');
    }
    return pkcs8.slice(PKCS8_ED25519_PREFIX.byteLength);
  } finally {
    pkcs8.fill(0);
  }
}

/** Sign bytes with an Ed25519 key; returns the 64-byte signature. */
export async function ed25519Sign(privateKey: CryptoKey, data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, ab(data)));
}

/** Verify a 64-byte Ed25519 signature under a raw public key. */
export async function ed25519Verify(
  publicKey: Uint8Array,
  signature: Uint8Array,
  data: Uint8Array
): Promise<boolean> {
  if (publicKey.byteLength !== 32 || signature.byteLength !== 64) return false;
  const key = await crypto.subtle.importKey('raw', ab(publicKey), { name: 'Ed25519' }, false, [
    'verify',
  ]);
  return crypto.subtle.verify({ name: 'Ed25519' }, key, ab(signature), ab(data));
}

const OPENSSH_MAGIC = 'openssh-key-v1\0';
const PEM_HEAD = '-----BEGIN OPENSSH PRIVATE KEY-----';
const PEM_TAIL = '-----END OPENSSH PRIVATE KEY-----';
/** The block size an unencrypted private section is padded to. */
const OPENSSH_BLOCK = 8;

/**
 * An Ed25519 private key as the unencrypted OpenSSH file `ssh-keygen` writes (PROTOCOL.key): magic, cipher and kdf
 * `none`, one public blob, and the private section with its two equal check numbers, padded 1, 2, 3 and so on.
 */
export function formatOpenSshPrivateKey(
  seed: Uint8Array,
  raw: Uint8Array,
  comment: string
): string {
  if (seed.byteLength !== 32) throw new SshKeyError('an Ed25519 seed is 32 bytes');
  const check = crypto.getRandomValues(new Uint8Array(4));
  const both = new Uint8Array(64);
  both.set(seed);
  both.set(raw, 32);
  const section = new WireWriter()
    .raw(check)
    .raw(check)
    .string(SSH_ED25519)
    .bytes(raw)
    .bytes(both)
    .string(comment)
    .finish();
  const missing = (OPENSSH_BLOCK - (section.byteLength % OPENSSH_BLOCK)) % OPENSSH_BLOCK;
  const padded = new Uint8Array(section.byteLength + missing);
  padded.set(section);
  for (let i = 0; i < missing; i++) padded[section.byteLength + i] = i + 1;
  const file = new WireWriter()
    .raw(new TextEncoder().encode(OPENSSH_MAGIC))
    .string('none')
    .string('none')
    .string('')
    .uint32(1)
    .bytes(ed25519PublicBlob(raw))
    .bytes(padded)
    .finish();
  const body = toBase64(file).match(/.{1,70}/g) ?? [];
  for (const bytes of [both, section, padded, file]) bytes.fill(0);
  return [PEM_HEAD, ...body, PEM_TAIL, ''].join('\n');
}

/**
 * The public half an OpenSSH private key file names in its clear head, as `<type> <base64>`; undefined for a file of
 * another form. Nothing of the private section is read.
 */
export function publicLineOfPrivateKey(file: string): string | undefined {
  const text = file.trim();
  if (!text.startsWith(PEM_HEAD) || !text.endsWith(PEM_TAIL)) return undefined;
  try {
    const bytes = fromBase64(text.slice(PEM_HEAD.length, -PEM_TAIL.length).replace(/\s+/g, ''));
    const magic = new TextEncoder().encode(OPENSSH_MAGIC);
    if (!magic.every((byte, i) => bytes[i] === byte)) return undefined;
    const head = new WireReader(bytes.slice(magic.byteLength));
    head.string();
    head.string();
    head.bytes();
    if (head.uint32() !== 1) return undefined;
    const blob = new Uint8Array(head.bytes());
    return `${new WireReader(blob).string()} ${toBase64(blob)}`;
  } catch {
    return undefined;
  }
}
