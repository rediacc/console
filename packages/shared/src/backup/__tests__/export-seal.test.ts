/**
 * The sealed D1 export format RDX1 (agent/plans/PLAN-d1-recovery-readiness.md Design 1, box DR1).
 *
 * Round trips at the size edges, two recipients each opening alone, and refusal of every tampering the format
 * claims to catch: a flipped bit in the header, a wrapped key, a chunk or a tag, a wrong key, truncation at a
 * chunk boundary and mid-chunk, swapped chunks and an appended chunk. The committed vector under
 * fixtures/export-seal/ pins the byte layout, so a change to the format fails here before an old export stops
 * opening.
 */

import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, type KeyObject, randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Readable, Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
  openFile,
  openStream,
  parseRdxHeader,
  RDX_CHUNK_SIZE,
  RDX_SLOT_LEN,
  RDX_TAG_LEN,
  RdxError,
  sealStream,
  x25519Fingerprint,
} from '../export-seal.js';

interface Identity {
  privatePem: string;
  publicPem: string;
  privateKey: KeyObject;
}

function identity(): Identity {
  const { privateKey, publicKey } = generateKeyPairSync('x25519');
  return {
    privateKey,
    privatePem: privateKey.export({ format: 'pem', type: 'pkcs8' }).toString(),
    publicPem: publicKey.export({ format: 'pem', type: 'spki' }).toString(),
  };
}

const alice = identity();
const bob = identity();
const mallory = identity();

class Collect extends Writable {
  chunks: Buffer[] = [];
  override _write(chunk: Buffer, _enc: BufferEncoding, cb: (err?: Error | null) => void): void {
    this.chunks.push(chunk);
    cb();
  }
  get data(): Buffer {
    return Buffer.concat(this.chunks);
  }
}

/** Feeds `buf` in uneven pieces so chunk framing never depends on the reader's read size. */
function source(buf: Buffer): Readable {
  const pieces: Buffer[] = [];
  let at = 0;
  let step = 7;
  while (at < buf.length) {
    pieces.push(buf.subarray(at, at + step));
    at += step;
    step = step * 3 + 1;
    if (step > 300_000) step = 7;
  }
  return Readable.from(pieces);
}

async function seal(plain: Buffer, recipients = [alice.publicPem, bob.publicPem]): Promise<Buffer> {
  const out = new Collect();
  await sealStream(source(plain), out, {
    recipients,
    database: 'account-eu',
    bookmark: '00000085-0000024c-00004e12-4e6b9f3c',
  });
  return out.data;
}

async function open(
  sealed: Buffer,
  privateKey: string | KeyObject = alice.privatePem
): Promise<Buffer> {
  const out = new Collect();
  await openStream(source(sealed), out, { privateKey });
  return out.data;
}

function flip(buf: Buffer, at: number): Buffer {
  const copy = Buffer.from(buf);
  copy[at] = copy[at]! ^ 0x01;
  return copy;
}

function headerLength(sealed: Buffer): number {
  const parsed = parseRdxHeader(sealed);
  if (!parsed) throw new Error('header incomplete');
  return parsed.length;
}

const CHUNK_CT = RDX_CHUNK_SIZE + RDX_TAG_LEN;

describe('RDX1 round trip', () => {
  it.each([
    ['0 bytes', 0],
    ['1 byte', 1],
    ['exactly one chunk', RDX_CHUNK_SIZE],
    ['one chunk and one byte', RDX_CHUNK_SIZE + 1],
    ['exactly two chunks', 2 * RDX_CHUNK_SIZE],
  ])('opens what it sealed at %s', async (_name, size) => {
    const plain = randomBytes(size);
    const sealed = await seal(plain);
    const h = headerLength(sealed);
    const chunks = Math.max(1, Math.ceil(size / RDX_CHUNK_SIZE));
    expect(sealed.length).toBe(h + size + chunks * RDX_TAG_LEN);
    expect((await open(sealed)).equals(plain)).toBe(true);
  });

  it('carries database, stamp, bookmark, chunk size and both fingerprints in the header', async () => {
    const sealed = await seal(Buffer.from('x'));
    const parsed = parseRdxHeader(sealed);
    expect(parsed?.header.database).toBe('account-eu');
    expect(parsed?.header.bookmark).toBe('00000085-0000024c-00004e12-4e6b9f3c');
    expect(parsed?.header.chunkSize).toBe(RDX_CHUNK_SIZE);
    expect(parsed?.header.stamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/);
    expect(parsed?.header.recipients).toEqual([
      x25519Fingerprint(alice.publicPem),
      x25519Fingerprint(bob.publicPem),
    ]);
    expect(sealed.subarray(0, 4).toString('latin1')).toBe('RDX1');
  });

  it('streams 300 MB through seal and open without holding it', async () => {
    const total = 300 * 1024 * 1024;
    const block = randomBytes(RDX_CHUNK_SIZE - 3);
    const inHash = createHash('sha256');
    function* produce(): Generator<Buffer> {
      let sent = 0;
      let i = 0;
      while (sent < total) {
        const n = Math.min(block.length, total - sent);
        const piece = Buffer.from(block.subarray(0, n));
        piece.writeUInt32BE(i++, 0);
        inHash.update(piece);
        sent += n;
        yield piece;
      }
    }
    const outHash = createHash('sha256');
    let outBytes = 0;
    const sink = new Writable({
      write(chunk: Buffer, _enc, cb) {
        outHash.update(chunk);
        outBytes += chunk.length;
        cb();
      },
    });
    const wire = new PassThrough({ highWaterMark: 4 * RDX_CHUNK_SIZE });
    await Promise.all([
      sealStream(Readable.from(produce()), wire, {
        recipients: [alice.publicPem, bob.publicPem],
        database: 'big',
        bookmark: 'b',
      }),
      openStream(wire, sink, { privateKey: bob.privatePem }),
    ]);
    expect(outBytes).toBe(total);
    expect(outHash.digest('hex')).toBe(inHash.digest('hex'));
  }, 180_000);
});

describe('RDX1 recipients', () => {
  it('either recipient opens alone', async () => {
    const plain = randomBytes(5000);
    const sealed = await seal(plain);
    expect((await open(sealed, alice.privatePem)).equals(plain)).toBe(true);
    expect((await open(sealed, bob.privateKey)).equals(plain)).toBe(true);
  });

  it('refuses a key that is not a recipient', async () => {
    const sealed = await seal(randomBytes(100));
    await expect(open(sealed, mallory.privatePem)).rejects.toThrow(RdxError);
  });

  it('refuses a key whose fingerprint matches a slot it cannot unwrap', async () => {
    const sealed = await seal(randomBytes(100), [alice.publicPem]);
    const h = headerLength(sealed);
    // Rewrite the only slot's fingerprint to mallory's, then fix nothing else.
    const forged = Buffer.from(sealed);
    Buffer.from(x25519Fingerprint(mallory.publicPem), 'hex').copy(forged, h - RDX_SLOT_LEN);
    await expect(open(forged, mallory.privatePem)).rejects.toThrow(RdxError);
  });

  it('refuses to seal to no recipient', async () => {
    await expect(seal(Buffer.from('x'), [])).rejects.toThrow(RdxError);
  });
});

describe('RDX1 refusals', () => {
  const plain = randomBytes(2 * RDX_CHUNK_SIZE + 4321);
  const sealedP = seal(plain);

  it('refuses a flipped bit in the header preamble', async () => {
    const sealed = await sealedP;
    // Inside the database name, which no slot covers by itself.
    await expect(open(flip(sealed, 8), alice.privatePem)).rejects.toThrow(RdxError);
    await expect(open(flip(sealed, 8), bob.privatePem)).rejects.toThrow(RdxError);
  });

  it('refuses a flipped bit in either wrapped key, for both recipients', async () => {
    const sealed = await sealedP;
    const h = headerLength(sealed);
    const aliceWrapped = h - 2 * RDX_SLOT_LEN + 8 + 40;
    const bobWrapped = h - RDX_SLOT_LEN + 8 + 40;
    for (const at of [aliceWrapped, bobWrapped]) {
      await expect(open(flip(sealed, at), alice.privatePem)).rejects.toThrow(RdxError);
      await expect(open(flip(sealed, at), bob.privatePem)).rejects.toThrow(RdxError);
    }
  });

  it('refuses a flipped bit in a chunk body and in a tag', async () => {
    const sealed = await sealedP;
    const h = headerLength(sealed);
    await expect(open(flip(sealed, h + 10))).rejects.toThrow(RdxError);
    await expect(open(flip(sealed, h + CHUNK_CT + 500_000))).rejects.toThrow(RdxError);
    await expect(open(flip(sealed, h + CHUNK_CT - 1))).rejects.toThrow(RdxError);
    await expect(open(flip(sealed, sealed.length - 1))).rejects.toThrow(RdxError);
  });

  it('refuses truncation at a chunk boundary and mid-chunk', async () => {
    const sealed = await sealedP;
    const h = headerLength(sealed);
    await expect(open(sealed.subarray(0, h + CHUNK_CT))).rejects.toThrow(RdxError);
    await expect(open(sealed.subarray(0, h + 2 * CHUNK_CT))).rejects.toThrow(RdxError);
    await expect(open(sealed.subarray(0, h + CHUNK_CT + 777))).rejects.toThrow(RdxError);
    await expect(open(sealed.subarray(0, sealed.length - 1))).rejects.toThrow(RdxError);
    await expect(open(sealed.subarray(0, h))).rejects.toThrow(RdxError);
    await expect(open(sealed.subarray(0, h - 3))).rejects.toThrow(RdxError);
  });

  it('refuses swapped chunks', async () => {
    const sealed = await sealedP;
    const h = headerLength(sealed);
    const swapped = Buffer.concat([
      sealed.subarray(0, h),
      sealed.subarray(h + CHUNK_CT, h + 2 * CHUNK_CT),
      sealed.subarray(h, h + CHUNK_CT),
      sealed.subarray(h + 2 * CHUNK_CT),
    ]);
    await expect(open(swapped)).rejects.toThrow(RdxError);
  });

  it('refuses an appended chunk, a repeated final chunk and trailing bytes', async () => {
    const sealed = await sealedP;
    const h = headerLength(sealed);
    await expect(open(Buffer.concat([sealed, sealed.subarray(h, h + CHUNK_CT)]))).rejects.toThrow(
      RdxError
    );
    await expect(open(Buffer.concat([sealed, sealed.subarray(h + 2 * CHUNK_CT)]))).rejects.toThrow(
      RdxError
    );
    await expect(open(Buffer.concat([sealed, Buffer.alloc(1)]))).rejects.toThrow(RdxError);
  });

  it('refuses a body moved under another file header', async () => {
    const a = await sealedP;
    const b = await seal(plain);
    const spliced = Buffer.concat([b.subarray(0, headerLength(b)), a.subarray(headerLength(a))]);
    await expect(open(spliced)).rejects.toThrow(RdxError);
  });

  it('refuses a wrong magic', async () => {
    const sealed = await sealedP;
    const bad = Buffer.from(sealed);
    bad.write('RDX2', 0, 'latin1');
    await expect(open(bad)).rejects.toThrow(RdxError);
  });
});

const fixtureDir = fileURLToPath(new URL('./fixtures/export-seal/', import.meta.url));

interface Vector {
  note: string;
  recipients: {
    name: string;
    privateKeyPkcs8Base64: string;
    spkiBase64: string;
    fingerprint: string;
  }[];
  plaintextBase64: string;
  sealedBase64: string;
  header: {
    database: string;
    stamp: string;
    bookmark: string;
    chunkSize: number;
    recipients: string[];
  };
}

function pemOf(kind: 'PRIVATE KEY' | 'PUBLIC KEY', b64: string): string {
  return `-----BEGIN ${kind}-----\n${b64.match(/.{1,64}/g)!.join('\n')}\n-----END ${kind}-----\n`;
}

describe('RDX1 committed vector', () => {
  const vector = JSON.parse(readFileSync(join(fixtureDir, 'vector.json'), 'utf-8')) as Vector;
  const sealed = Buffer.from(vector.sealedBase64, 'base64');
  const plain = Buffer.from(vector.plaintextBase64, 'base64');

  it('pins the fingerprints of the test keys', () => {
    for (const r of vector.recipients) {
      expect(x25519Fingerprint(pemOf('PUBLIC KEY', r.spkiBase64))).toBe(r.fingerprint);
      expect(x25519Fingerprint(Buffer.from(r.spkiBase64, 'base64'))).toBe(r.fingerprint);
    }
  });

  it('parses the pinned header', () => {
    expect(parseRdxHeader(sealed)?.header).toEqual(vector.header);
  });

  it('opens to the known plaintext under each test key', async () => {
    expect(vector.header.chunkSize).toBeLessThan(plain.length);
    for (const r of vector.recipients) {
      expect(
        (await open(sealed, pemOf('PRIVATE KEY', r.privateKeyPkcs8Base64))).equals(plain)
      ).toBe(true);
    }
  });
});

// The cases write and flush files. One took 35 ms here and over 5 s on a GitHub runner with a busy disk, and the next case then found its unfinished file (run 52009317304).
describe('openFile and the CLI', { timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'rdx-test-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  async function sealedFile(name: string, plain: Buffer): Promise<string> {
    const p = join(dir, name);
    writeFileSync(p, await seal(plain));
    return p;
  }

  it('writes the plaintext only after the final chunk verifies', async () => {
    const plain = randomBytes(RDX_CHUNK_SIZE + 99);
    const good = await sealedFile('good.rdx', plain);
    const out = join(dir, 'good.sql');
    await openFile(good, out, { privateKey: alice.privatePem });
    expect(readFileSync(out).equals(plain)).toBe(true);
  });

  it('leaves no plaintext file behind after a failed open', async () => {
    const plain = randomBytes(2 * RDX_CHUNK_SIZE + 5);
    const sealed = await seal(plain);
    const h = headerLength(sealed);
    const bad = join(dir, 'bad.rdx');
    writeFileSync(bad, flip(sealed, sealed.length - 3));
    const trunc = join(dir, 'trunc.rdx');
    writeFileSync(trunc, sealed.subarray(0, h + CHUNK_CT));
    const before = new Set(readdirSync(dir));
    for (const input of [bad, trunc]) {
      const out = join(dir, 'never.sql');
      await expect(openFile(input, out, { privateKey: alice.privatePem })).rejects.toThrow(
        RdxError
      );
      expect(existsSync(out)).toBe(false);
    }
    expect(new Set(readdirSync(dir))).toEqual(before);
  });

  const repoRoot = fileURLToPath(new URL('../../../../../', import.meta.url));
  const cli = join(repoRoot, 'scripts/ops/d1-export-seal.ts');
  const tsx = join(repoRoot, 'node_modules/.bin/tsx');
  function run(args: string[]): { rc: number | null; stdout: string; stderr: string } {
    const r = spawnSync(tsx, [cli, ...args], { encoding: 'utf-8', cwd: repoRoot });
    return { rc: r.status, stdout: r.stdout, stderr: r.stderr };
  }

  it('seals, fingerprints and opens through the CLI with stable exit codes', () => {
    const plain = randomBytes(3000);
    const inPath = join(dir, 'cli.sql');
    writeFileSync(inPath, plain);
    const alicePub = join(dir, 'alice.pub.pem');
    const bobPub = join(dir, 'bob.pub.pem');
    const aliceKey = join(dir, 'alice.pem');
    const malloryKey = join(dir, 'mallory.pem');
    writeFileSync(alicePub, alice.publicPem);
    writeFileSync(bobPub, bob.publicPem);
    writeFileSync(aliceKey, alice.privatePem, { mode: 0o600 });
    writeFileSync(malloryKey, mallory.privatePem, { mode: 0o600 });

    const fp = run(['fingerprint', '--pub', alicePub]);
    expect(fp.rc).toBe(0);
    expect(fp.stdout.trim()).toBe(x25519Fingerprint(alice.publicPem));

    const spki = (pem: string): string => pem.replace(/-----[A-Z ]+-----/g, '').replace(/\s+/g, '');
    const recipients = join(dir, 'recipients.json');
    writeFileSync(
      recipients,
      JSON.stringify({
        recipients: [
          {
            name: 'a',
            spki: spki(alice.publicPem),
            fingerprint: x25519Fingerprint(alice.publicPem),
          },
          { name: 'b', spki: spki(bob.publicPem), fingerprint: x25519Fingerprint(bob.publicPem) },
        ],
      })
    );
    const rdx = join(dir, 'cli.rdx');
    const sealed = run([
      'seal',
      '--recipients',
      recipients,
      '--db',
      'account-us',
      '--bookmark',
      'bm-1',
      '--in',
      inPath,
      '--out',
      rdx,
    ]);
    expect(sealed.stderr).toBe('');
    expect(sealed.rc).toBe(0);
    const summary = JSON.parse(sealed.stdout) as Record<string, unknown>;
    expect(summary.database).toBe('account-us');
    expect(summary.sha256).toBe(createHash('sha256').update(readFileSync(rdx)).digest('hex'));
    expect(sealed.stdout).not.toContain(plain.toString('hex').slice(0, 16));

    const outPath = join(dir, 'cli.out.sql');
    const opened = run(['open', '--key', aliceKey, '--in', rdx, '--out', outPath]);
    expect(opened.rc).toBe(0);
    expect(readFileSync(outPath).equals(plain)).toBe(true);

    const refused = run(['open', '--key', malloryKey, '--in', rdx, '--out', join(dir, 'm.sql')]);
    expect(refused.rc).toBe(1);
    expect(existsSync(join(dir, 'm.sql'))).toBe(false);
    expect(refused.stderr + refused.stdout).not.toContain('PRIVATE KEY');

    // A fingerprint that does not match its key is an input error.
    writeFileSync(
      recipients,
      JSON.stringify({
        recipients: [
          { name: 'a', spki: spki(alice.publicPem), fingerprint: x25519Fingerprint(bob.publicPem) },
          { name: 'b', spki: spki(bob.publicPem), fingerprint: x25519Fingerprint(bob.publicPem) },
        ],
      })
    );
    const mismatch = run([
      'seal',
      '--recipients',
      recipients,
      '--db',
      'd',
      '--bookmark',
      'b',
      '--in',
      inPath,
      '--out',
      join(dir, 'x.rdx'),
    ]);
    expect(mismatch.rc).toBe(2);
    expect(existsSync(join(dir, 'x.rdx'))).toBe(false);

    expect(run(['seal']).rc).toBe(2);
    expect(run(['bogus']).rc).toBe(2);
  }, 60_000);
});
