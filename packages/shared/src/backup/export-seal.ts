/**
 * Sealed D1 export format RDX1 (agent/plans/PLAN-d1-recovery-readiness.md Design 1-3).
 *
 * A D1 export holds password hashes and TOTP secrets, so it reaches storage only sealed to a fixed set of
 * X25519 recipients. The primitives are the ones private/renet/pkg/chunkstore/toccrypt uses (X25519, HKDF-SHA256,
 * AES-256-GCM), on node:crypto only. Every byte below is part of the format; the committed vector under
 * __tests__/fixtures/export-seal/ pins it.
 *
 * # Header (all integers big-endian)
 *
 *	magic       "RDX1"                                   4 bytes
 *	database    u16 length || UTF-8                      1..255 bytes
 *	stamp       u16 length || ASCII ISO-8601 UTC         1..64 bytes
 *	bookmark    u16 length || UTF-8                      0..1024 bytes
 *	chunkSize   u32                                      64..16 MiB, 1 MiB by default
 *	count       u8                                       1..16 recipients
 *	slot × count:
 *	  fingerprint  first 8 bytes of SHA-256(recipient SPKI DER)
 *	  wrapped      0x01 || eph.pub (32) || nonce (12) || AES-256-GCM(wrapKey, nonce, dataKey, preamble)   93 bytes
 *
 * `preamble` is every header byte before the first slot. The wrap key follows toccrypt's sealed blob:
 * HKDF-SHA256(secret = X25519(eph.priv, recipient.pub), salt = eph.pub || recipient.pub,
 * info = "rediacc-d1-export-v1/wrap", 32 bytes). The data key is 32 random bytes per file.
 *
 * # Body
 *
 * The plaintext is cut into chunks of `chunkSize` bytes; the last chunk holds the remainder (1..chunkSize bytes,
 * or 0 bytes only when the whole plaintext is empty). Each chunk is AES-256-GCM(dataKey, nonce, chunk, aad) with
 * its 16-byte tag appended, where nonce = 11-byte big-endian chunk counter from 0 || final flag (0x01 on the last
 * chunk, 0x00 otherwise) and aad = SHA-256(full header bytes). The flag refuses truncation at a chunk boundary, the
 * counter refuses reordered and appended chunks, the aad refuses any altered header byte (including the other
 * recipients' slots), and anything after the final chunk is refused.
 *
 * Imports node:crypto, so it is reachable only through the `@rediacc/shared/backup/*` subpath.
 */

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  KeyObject,
  randomBytes,
} from 'node:crypto';
import { createReadStream, createWriteStream, type WriteStream } from 'node:fs';
import { rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const RDX_MAGIC = 'RDX1';
export const RDX_CHUNK_SIZE = 1024 * 1024;
export const RDX_TAG_LEN = 16;
export const RDX_FINGERPRINT_LEN = 8;
export const RDX_WRAPPED_LEN = 1 + 32 + 12 + 32 + RDX_TAG_LEN;
export const RDX_SLOT_LEN = RDX_FINGERPRINT_LEN + RDX_WRAPPED_LEN;
export const RDX_WRAP_INFO = 'rediacc-d1-export-v1/wrap';

const WRAP_VERSION = 0x01;
const MIN_CHUNK = 64;
const MAX_CHUNK = 16 * 1024 * 1024;
const MAX_RECIPIENTS = 16;
const MAX_DATABASE = 255;
const MAX_STAMP = 64;
const MAX_BOOKMARK = 1024;
const SPKI_X25519_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');

export type RdxErrorCode =
  'input' | 'format' | 'no-recipient' | 'unwrap' | 'chunk' | 'truncated' | 'trailing';

/** Every refusal of this module. The message never carries key material or plaintext. */
export class RdxError extends Error {
  constructor(
    readonly code: RdxErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'RdxError';
  }
}

export interface RdxHeader {
  database: string;
  stamp: string;
  bookmark: string;
  chunkSize: number;
  /** Recipient fingerprints (16 hex characters each), in slot order. */
  recipients: string[];
}

export type PublicKeyInput = string | Buffer | KeyObject;
export type PrivateKeyInput = string | Buffer | KeyObject;

export interface SealOptions {
  /** X25519 public keys: SPKI PEM, SPKI DER or a KeyObject. */
  recipients: PublicKeyInput[];
  database: string;
  bookmark: string;
  /** ISO-8601 UTC; defaults to now. */
  stamp?: string;
  chunkSize?: number;
}

export interface SealResult {
  header: RdxHeader;
  bytesIn: number;
  bytesOut: number;
  /** SHA-256 (hex) of every sealed byte written. */
  sha256: string;
}

export interface OpenOptions {
  /** X25519 private key: PKCS#8 PEM, PKCS#8 DER or a KeyObject. */
  privateKey: PrivateKeyInput;
}

export interface OpenResult {
  header: RdxHeader;
  bytesOut: number;
}

function toPublicKey(input: PublicKeyInput): KeyObject {
  let key: KeyObject;
  try {
    if (input instanceof KeyObject) key = input.type === 'private' ? createPublicKey(input) : input;
    else if (Buffer.isBuffer(input))
      key = createPublicKey({ key: input, format: 'der', type: 'spki' });
    else key = createPublicKey(input);
  } catch {
    throw new RdxError('input', 'recipient public key does not parse as SPKI');
  }
  if (key.asymmetricKeyType !== 'x25519')
    throw new RdxError('input', 'recipient public key is not X25519');
  return key;
}

function toPrivateKey(input: PrivateKeyInput): KeyObject {
  let key: KeyObject;
  try {
    if (input instanceof KeyObject) key = input;
    else if (Buffer.isBuffer(input))
      key = createPrivateKey({ key: input, format: 'der', type: 'pkcs8' });
    else key = createPrivateKey(input);
  } catch {
    throw new RdxError('input', 'private key does not parse as PKCS#8');
  }
  if (key.type !== 'private' || key.asymmetricKeyType !== 'x25519') {
    throw new RdxError('input', 'private key is not an X25519 private key');
  }
  return key;
}

function spkiDer(key: KeyObject): Buffer {
  return key.export({ format: 'der', type: 'spki' });
}

function rawPublic(key: KeyObject): Buffer {
  const der = spkiDer(key);
  return der.subarray(der.length - 32);
}

/** First 8 bytes of SHA-256 over the SPKI DER, as 16 hex characters. */
export function x25519Fingerprint(publicKey: PublicKeyInput): string {
  const der = spkiDer(toPublicKey(publicKey));
  return createHash('sha256').update(der).digest().subarray(0, RDX_FINGERPRINT_LEN).toString('hex');
}

function wrapKey(shared: Buffer, ephPub: Buffer, recipientPub: Buffer): Buffer {
  return Buffer.from(
    hkdfSync('sha256', shared, Buffer.concat([ephPub, recipientPub]), RDX_WRAP_INFO, 32)
  );
}

function wrap(recipient: KeyObject, dataKey: Buffer, preamble: Buffer): Buffer {
  const eph = generateKeyPairSync('x25519');
  const ephPub = rawPublic(eph.publicKey);
  const shared = diffieHellman({ privateKey: eph.privateKey, publicKey: recipient });
  const nonce = randomBytes(12);
  const cipher = createCipheriv(
    'aes-256-gcm',
    wrapKey(shared, ephPub, rawPublic(recipient)),
    nonce
  );
  cipher.setAAD(preamble);
  const ct = Buffer.concat([cipher.update(dataKey), cipher.final(), cipher.getAuthTag()]);
  return Buffer.concat([Buffer.from([WRAP_VERSION]), ephPub, nonce, ct]);
}

function unwrap(priv: KeyObject, blob: Buffer, preamble: Buffer): Buffer {
  if (blob[0] !== WRAP_VERSION) throw new RdxError('unwrap', 'wrapped key has an unknown version');
  const ephPub = blob.subarray(1, 33);
  const nonce = blob.subarray(33, 45);
  const ct = blob.subarray(45, 45 + 32);
  const tag = blob.subarray(45 + 32);
  try {
    const eph = createPublicKey({
      key: Buffer.concat([SPKI_X25519_PREFIX, ephPub]),
      format: 'der',
      type: 'spki',
    });
    const shared = diffieHellman({ privateKey: priv, publicKey: eph });
    const decipher = createDecipheriv(
      'aes-256-gcm',
      wrapKey(shared, ephPub, rawPublic(createPublicKey(priv))),
      nonce
    );
    decipher.setAAD(preamble);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ct), decipher.final()]);
  } catch {
    throw new RdxError('unwrap', 'the data key does not unwrap under this private key');
  }
}

function lengthPrefixed(
  value: string,
  encoding: BufferEncoding,
  min: number,
  max: number,
  what: string
): Buffer {
  const bytes = Buffer.from(value, encoding);
  if (bytes.length < min || bytes.length > max) {
    throw new RdxError('input', `${what} must be ${min}..${max} bytes`);
  }
  const len = Buffer.alloc(2);
  len.writeUInt16BE(bytes.length);
  return Buffer.concat([len, bytes]);
}

function buildPreamble(
  database: string,
  stamp: string,
  bookmark: string,
  chunkSize: number,
  count: number
): Buffer {
  if (!Number.isInteger(chunkSize) || chunkSize < MIN_CHUNK || chunkSize > MAX_CHUNK) {
    throw new RdxError('input', `chunk size must be ${MIN_CHUNK}..${MAX_CHUNK}`);
  }
  if (count < 1 || count > MAX_RECIPIENTS)
    throw new RdxError('input', `recipient count must be 1..${MAX_RECIPIENTS}`);
  if (!/^[\x20-\x7e]+$/.test(stamp)) throw new RdxError('input', 'stamp must be printable ASCII');
  const tail = Buffer.alloc(5);
  tail.writeUInt32BE(chunkSize, 0);
  tail.writeUInt8(count, 4);
  return Buffer.concat([
    Buffer.from(RDX_MAGIC, 'latin1'),
    lengthPrefixed(database, 'utf-8', 1, MAX_DATABASE, 'database name'),
    lengthPrefixed(stamp, 'latin1', 1, MAX_STAMP, 'stamp'),
    lengthPrefixed(bookmark, 'utf-8', 0, MAX_BOOKMARK, 'bookmark'),
    tail,
  ]);
}

export interface ParsedHeader {
  header: RdxHeader;
  /** Total header length in bytes; the body starts here. */
  length: number;
  preamble: Buffer;
  slots: { fingerprint: string; wrapped: Buffer }[];
}

/** Reads length-prefixed header fields from a buffer that may still be incomplete; null means "need more bytes". */
class HeaderCursor {
  at = 4;
  constructor(private readonly buf: Buffer) {}

  field(min: number, max: number, encoding: BufferEncoding, what: string): string | null {
    if (this.buf.length < this.at + 2) return null;
    const len = this.buf.readUInt16BE(this.at);
    if (len < min || len > max) throw new RdxError('format', `header ${what} length out of range`);
    if (this.buf.length < this.at + 2 + len) return null;
    const value = this.buf.subarray(this.at + 2, this.at + 2 + len).toString(encoding);
    this.at += 2 + len;
    return value;
  }

  sizes(): { chunkSize: number; count: number } | null {
    if (this.buf.length < this.at + 5) return null;
    const chunkSize = this.buf.readUInt32BE(this.at);
    const count = this.buf.readUInt8(this.at + 4);
    this.at += 5;
    if (chunkSize < MIN_CHUNK || chunkSize > MAX_CHUNK) {
      throw new RdxError('format', 'header chunk size out of range');
    }
    if (count < 1 || count > MAX_RECIPIENTS) {
      throw new RdxError('format', 'header recipient count out of range');
    }
    return { chunkSize, count };
  }

  slots(count: number): { fingerprint: string; wrapped: Buffer }[] | null {
    if (this.buf.length < this.at + count * RDX_SLOT_LEN) return null;
    const slots = [];
    for (let i = 0; i < count; i++) {
      const s = this.at + i * RDX_SLOT_LEN;
      slots.push({
        fingerprint: this.buf.subarray(s, s + RDX_FINGERPRINT_LEN).toString('hex'),
        wrapped: Buffer.from(this.buf.subarray(s + RDX_FINGERPRINT_LEN, s + RDX_SLOT_LEN)),
      });
    }
    return slots;
  }
}

/**
 * Parses the header at the start of `buf`. Returns null while `buf` is too short to hold the whole header, and
 * throws RdxError('format') once it is malformed.
 */
export function parseRdxHeader(buf: Buffer): ParsedHeader | null {
  if (buf.length < 4) return null;
  if (buf.subarray(0, 4).toString('latin1') !== RDX_MAGIC) {
    throw new RdxError('format', 'not an RDX1 file');
  }
  const cur = new HeaderCursor(buf);
  const database = cur.field(1, MAX_DATABASE, 'utf-8', 'database');
  const stamp = database === null ? null : cur.field(1, MAX_STAMP, 'latin1', 'stamp');
  const bookmark = stamp === null ? null : cur.field(0, MAX_BOOKMARK, 'utf-8', 'bookmark');
  const sizes = bookmark === null ? null : cur.sizes();
  if (database === null || stamp === null || bookmark === null || sizes === null) return null;
  const preamble = Buffer.from(buf.subarray(0, cur.at));
  const slots = cur.slots(sizes.count);
  if (slots === null) return null;
  return {
    header: {
      database,
      stamp,
      bookmark,
      chunkSize: sizes.chunkSize,
      recipients: slots.map((s) => s.fingerprint),
    },
    length: cur.at + sizes.count * RDX_SLOT_LEN,
    preamble,
    slots,
  };
}

function chunkNonce(counter: number, final: boolean): Buffer {
  const nonce = Buffer.alloc(12);
  // An 11-byte big-endian counter; JavaScript integers reach 2^53, written into the low 7 bytes.
  nonce.writeUIntBE(Math.floor(counter / 2 ** 24), 4, 4);
  nonce.writeUIntBE(counter % 2 ** 24, 8, 3);
  nonce[11] = final ? 1 : 0;
  return nonce;
}

/** A FIFO of byte buffers that hands out exact-length slices without re-copying the whole backlog. */
class ByteQueue {
  private readonly parts: Buffer[] = [];
  length = 0;

  push(b: Buffer): void {
    if (b.length === 0) return;
    this.parts.push(b);
    this.length += b.length;
  }

  take(n: number): Buffer {
    const out = Buffer.allocUnsafe(n);
    let filled = 0;
    while (filled < n) {
      const head = this.parts[0]!;
      const want = n - filled;
      if (head.length <= want) {
        head.copy(out, filled);
        filled += head.length;
        this.parts.shift();
      } else {
        head.copy(out, filled, 0, want);
        this.parts[0] = head.subarray(want);
        filled += want;
      }
    }
    this.length -= n;
    return out;
  }

  peekAll(): Buffer {
    return Buffer.concat(this.parts);
  }
}

type ByteSource = Readable | AsyncIterable<Uint8Array | string>;

function asBuffer(chunk: Uint8Array | string): Buffer {
  return typeof chunk === 'string'
    ? Buffer.from(chunk)
    : Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

/** Seals `input` into `output` as one RDX1 file. Resolves once `output` has finished. */
export async function sealStream(
  input: ByteSource,
  output: Writable,
  options: SealOptions
): Promise<SealResult> {
  if (options.recipients.length === 0)
    throw new RdxError('input', 'at least one recipient is required');
  const recipients = options.recipients.map(toPublicKey);
  const fingerprints = recipients.map((r) => x25519Fingerprint(r));
  if (new Set(fingerprints).size !== fingerprints.length)
    throw new RdxError('input', 'a recipient is listed twice');
  const chunkSize = options.chunkSize ?? RDX_CHUNK_SIZE;
  const stamp = options.stamp ?? new Date().toISOString();
  const preamble = buildPreamble(
    options.database,
    stamp,
    options.bookmark,
    chunkSize,
    recipients.length
  );
  const dataKey = randomBytes(32);
  const slots = recipients.map((r, i) =>
    Buffer.concat([Buffer.from(fingerprints[i]!, 'hex'), wrap(r, dataKey, preamble)])
  );
  const header = Buffer.concat([preamble, ...slots]);
  const aad = createHash('sha256').update(header).digest();
  const outHash = createHash('sha256');
  let bytesIn = 0;
  let bytesOut = 0;

  const sealChunk = (counter: number, plain: Buffer, final: boolean): Buffer => {
    const cipher = createCipheriv('aes-256-gcm', dataKey, chunkNonce(counter, final));
    cipher.setAAD(aad);
    const ct = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    outHash.update(ct);
    bytesOut += ct.length;
    return ct;
  };

  await pipeline(
    input,
    async function* (source: AsyncIterable<Uint8Array | string>) {
      outHash.update(header);
      bytesOut += header.length;
      yield header;
      const queue = new ByteQueue();
      let counter = 0;
      for await (const piece of source) {
        const b = asBuffer(piece);
        bytesIn += b.length;
        queue.push(b);
        // Keep at least one byte back so the last chunk is always sealed with the final flag.
        while (queue.length > chunkSize) yield sealChunk(counter++, queue.take(chunkSize), false);
      }
      yield sealChunk(counter, queue.take(queue.length), true);
    },
    output
  );

  return {
    header: {
      database: options.database,
      stamp,
      bookmark: options.bookmark,
      chunkSize,
      recipients: fingerprints,
    },
    bytesIn,
    bytesOut,
    sha256: outHash.digest('hex'),
  };
}

/** The decrypting state machine behind openStream: header first, then chunks, one held back as the final candidate. */
class RdxOpener {
  private readonly queue = new ByteQueue();
  private headerBuf = Buffer.alloc(0);
  private dataKey: Buffer | null = null;
  private aad: Buffer | null = null;
  private chunkSize = 0;
  private counter = 0;
  parsed: ParsedHeader | null = null;
  bytesOut = 0;

  constructor(
    private readonly priv: KeyObject,
    private readonly fingerprint: string
  ) {}

  /** Takes the next input bytes and returns every chunk's plaintext that is now known not to be the last. */
  push(b: Buffer): Buffer[] {
    if (this.dataKey) this.queue.push(b);
    else if (!this.readHeader(b)) return [];
    const out: Buffer[] = [];
    const frame = this.chunkSize + RDX_TAG_LEN;
    while (this.queue.length > frame) out.push(this.openChunk(this.queue.take(frame), false));
    return out;
  }

  /** Called at end of input: verifies the final chunk and returns its plaintext. */
  finish(): Buffer {
    if (!this.dataKey) {
      if (this.headerBuf.length >= 4) parseRdxHeader(this.headerBuf);
      throw new RdxError('truncated', 'the file ends inside its header');
    }
    if (this.queue.length < RDX_TAG_LEN) {
      throw new RdxError('truncated', 'the file ends before its final chunk');
    }
    if (this.queue.length === RDX_TAG_LEN && this.counter > 0) {
      throw new RdxError('trailing', 'an empty final chunk follows data chunks');
    }
    return this.openChunk(this.queue.take(this.queue.length), true);
  }

  private readHeader(b: Buffer): boolean {
    this.headerBuf = Buffer.concat([this.headerBuf, b]);
    const parsed = parseRdxHeader(this.headerBuf);
    if (!parsed) return false;
    const slot = parsed.slots.find((s) => s.fingerprint === this.fingerprint);
    if (!slot)
      throw new RdxError('no-recipient', 'this private key is not a recipient of the file');
    this.dataKey = unwrap(this.priv, slot.wrapped, parsed.preamble);
    this.aad = createHash('sha256').update(this.headerBuf.subarray(0, parsed.length)).digest();
    this.chunkSize = parsed.header.chunkSize;
    this.queue.push(this.headerBuf.subarray(parsed.length));
    this.parsed = parsed;
    return true;
  }

  private openChunk(ct: Buffer, final: boolean): Buffer {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.dataKey as Buffer,
      chunkNonce(this.counter, final)
    );
    decipher.setAAD(this.aad as Buffer);
    decipher.setAuthTag(ct.subarray(ct.length - RDX_TAG_LEN));
    let plain: Buffer;
    try {
      plain = Buffer.concat([
        decipher.update(ct.subarray(0, ct.length - RDX_TAG_LEN)),
        decipher.final(),
      ]);
    } catch {
      throw new RdxError(
        'chunk',
        `chunk ${this.counter} does not verify (altered, reordered, truncated or appended)`
      );
    }
    this.counter++;
    this.bytesOut += plain.length;
    return plain;
  }
}

/**
 * Opens an RDX1 stream into `output`. Plaintext of a chunk is written only after that chunk verifies, but a
 * refusal can come after earlier chunks were written: a caller writing to a file uses openFile, which renames the
 * output into place only after the final chunk verifies.
 */
export async function openStream(
  input: ByteSource,
  output: Writable,
  options: OpenOptions
): Promise<OpenResult> {
  const priv = toPrivateKey(options.privateKey);
  const opener = new RdxOpener(priv, x25519Fingerprint(priv));
  await pipeline(
    input,
    async function* (source: AsyncIterable<Uint8Array | string>) {
      for await (const piece of source) yield* opener.push(asBuffer(piece));
      yield opener.finish();
    },
    output
  );
  return { header: (opener.parsed as ParsedHeader).header, bytesOut: opener.bytesOut };
}

function tempBeside(path: string): string {
  return join(dirname(path), `.${basename(path)}.partial-${randomBytes(6).toString('hex')}`);
}

/**
 * Streams `src` through `transform` into a 0600 temp file beside `dest`, fsyncs it and renames it onto `dest`.
 * The temp file is removed on any failure, so `dest` appears only after the transform resolved. A failure waits for the
 * stream to close first: a file still being created would appear after its removal and leave plaintext behind.
 */
async function intoFile<T>(
  src: string,
  dest: string,
  transform: (input: Readable, output: Writable) => Promise<T>
): Promise<T> {
  const temp = tempBeside(dest);
  let output: WriteStream | undefined;
  try {
    let input: Readable;
    try {
      input = createReadStream(src);
      await new Promise<void>((resolve, reject) => {
        input.once('open', () => resolve());
        input.once('error', reject);
      });
    } catch {
      throw new RdxError('input', 'the input file cannot be read');
    }
    output = createWriteStream(temp, { flags: 'wx', mode: 0o600, flush: true });
    const result = await transform(input, output);
    await rename(temp, dest);
    return result;
  } catch (err) {
    await closed(output);
    await rm(temp, { force: true });
    throw err;
  }
}

/** Resolves once the stream has let go of its file, also when it was destroyed while the file was being opened. */
async function closed(stream: WriteStream | undefined): Promise<void> {
  if (!stream || stream.closed) return;
  stream.once('error', () => undefined).destroy();
  await new Promise<void>((resolve) => stream.once('close', () => resolve()));
}

/** Seals the file at `src` into `dest` (renamed into place once complete). */
export function sealFile(src: string, dest: string, options: SealOptions): Promise<SealResult> {
  return intoFile(src, dest, (input, output) => sealStream(input, output, options));
}

/** Opens the RDX1 file at `src` into `dest`, which appears only after the final chunk verifies. */
export function openFile(src: string, dest: string, options: OpenOptions): Promise<OpenResult> {
  return intoFile(src, dest, (input, output) => openStream(input, output, options));
}
