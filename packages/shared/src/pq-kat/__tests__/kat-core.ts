/**
 * Post-quantum known-answer core (PLAN-post-quantum.md S8, box PQ1).
 *
 * One body of checks, run unchanged by every JavaScript platform: Node 26 in
 * process, workerd through Miniflare, and Chromium through Playwright. It uses
 * only `crypto.subtle` (passed in) and plain JavaScript, so esbuild bundles it
 * into one ES module for the two hosted platforms.
 *
 * Every check runs in the decrypt or verify direction only: X-Wing encapsulation
 * and hedged ML-DSA signing are randomised, so a fixture can pin only what a
 * platform opens or accepts. The HPKE base-mode key schedule (RFC 9180 sec 5.1)
 * is written out here over HMAC-SHA256; the KEM and the AEAD are the platform's
 * native WebCrypto ones.
 */

/** The WebCrypto surface this core needs beyond the DOM lib's SubtleCrypto. */
export interface ModernSubtle {
  importKey(
    format: string,
    keyData: BufferSource,
    algorithm: string | { name: string; hash?: string },
    extractable: boolean,
    usages: string[]
  ): Promise<CryptoKey>;
  exportKey(format: string, key: CryptoKey): Promise<ArrayBuffer>;
  sign(algorithm: { name: string }, key: CryptoKey, data: BufferSource): Promise<ArrayBuffer>;
  verify(
    algorithm: { name: string; context?: BufferSource },
    key: CryptoKey,
    signature: BufferSource,
    data: BufferSource
  ): Promise<boolean>;
  decrypt(
    algorithm: {
      name: string;
      iv: BufferSource;
      additionalData?: BufferSource;
      tagLength?: number;
    },
    key: CryptoKey,
    data: BufferSource
  ): Promise<ArrayBuffer>;
  decapsulateBits(
    algorithm: { name: string },
    key: CryptoKey,
    ciphertext: BufferSource
  ): Promise<ArrayBuffer>;
  getPublicKey(key: CryptoKey, usages: string[]): Promise<CryptoKey>;
}

/** draft-connolly-cfrg-xwing-kem spec/test-vectors.json entry. */
export interface XwingVector {
  seed: string;
  eseed: string;
  ss: string;
  sk: string;
  pk: string;
  ct: string;
}

/** draft-ietf-hpke-pq test-vectors.json entry, MLKEM768-X25519 rows only. */
export interface HpkePqVector {
  mode: number;
  kem_id: number;
  kdf_id: number;
  aead_id: number;
  info: string;
  skRm: string;
  pkRm: string;
  enc: string;
  shared_secret: string;
  key: string;
  base_nonce: string;
  exporter_secret: string;
  encryptions: { aad: string; ct: string; nonce: string; pt: string }[];
  exports: { exporter_context: string; L: number; exported_value: string }[];
}

/** ACVP ML-DSA sigVer FIPS 204 test, ML-DSA-65 external pure group (sk dropped). */
export interface AcvpSigVerTest {
  tcId: number;
  testPassed: boolean;
  reason: string;
  pk: string;
  message: string;
  context: string;
  signature: string;
}

/** The rediacc seal and signature cases (S1 blob form, S6 context strings). */
export interface SuiteSeal {
  id: string;
  seed: string;
  info: string;
  aad: string;
  blob: string;
  pt?: string;
  expect: 'open' | 'reject';
  reason: string;
}

export interface SuiteSig {
  id: string;
  pk: string;
  message: string;
  context: string;
  signature: string;
  expect: 'valid' | 'invalid';
  reason: string;
}

export interface SuiteFixture {
  kem: string;
  kdf: string;
  aead: string;
  seals: SuiteSeal[];
  signatures: SuiteSig[];
}

export interface KatFixtures {
  /** The X-Wing vector set every platform must match (draft -11; -05 through -11 share it). */
  xwing: XwingVector[];
  /** The draft -04 vector set, which a platform on -05 or later must NOT match. */
  xwingDraft04: XwingVector[];
  hpkePq: HpkePqVector[];
  acvp: AcvpSigVerTest[];
  suite: SuiteFixture;
}

export interface KatCase {
  id: string;
  ok: boolean;
  detail: string;
}

export interface KatReport {
  cases: KatCase[];
  /** Which X-Wing vector set the platform's MLKEM768-X25519 decapsulation reproduced. */
  xwingRevision: string;
}

export const XWING = 'MLKEM768-X25519';
export const MLDSA = 'ML-DSA-65';
export const KEM_XWING = 0x647a;
export const SEAL_VERSION = 0x02;
export const XWING_ENC_LEN = 1120;
export const AEAD_TAG_LEN = 16;

const KDF_HKDF_SHA256 = 1;
const AEAD_AES_256_GCM = 2;
const AEAD_CHACHA20_POLY1305 = 3;

export function hex(s: string): Uint8Array<ArrayBuffer> {
  if (s.length % 2 !== 0) throw new Error(`odd hex length ${s.length}`);
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) {
    const b = Number.parseInt(s.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(b)) throw new Error(`bad hex at ${i * 2}`);
    out[i] = b;
  }
  return out;
}

export function toHex(b: ArrayBuffer | Uint8Array): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of u) s += x.toString(16).padStart(2, '0');
  return s;
}

function utf8(s: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function i2osp(n: number, len: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(len);
  for (let i = len - 1, v = n; i >= 0; i--, v = Math.floor(v / 256)) out[i] = v & 0xff;
  return out;
}

async function hmac(
  subtle: ModernSubtle,
  key: Uint8Array,
  data: Uint8Array
): Promise<Uint8Array<ArrayBuffer>> {
  // RFC 5869: an empty salt is HashLen zero bytes; HMAC pads a short key with zeros, so the two are one key.
  const k = await subtle.importKey(
    'raw',
    (key.length === 0 ? new Uint8Array(32) : key) as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return new Uint8Array(await subtle.sign({ name: 'HMAC' }, k, data as BufferSource));
}

async function hkdfExpand(subtle: ModernSubtle, prk: Uint8Array, info: Uint8Array, len: number) {
  const out: Uint8Array[] = [];
  let t: Uint8Array = new Uint8Array(0);
  for (let i = 1, have = 0; have < len; i++) {
    t = await hmac(subtle, prk, concat(t, info, new Uint8Array([i])));
    out.push(t);
    have += t.length;
  }
  return concat(...out).slice(0, len);
}

export interface HpkeContext {
  key: Uint8Array<ArrayBuffer>;
  baseNonce: Uint8Array<ArrayBuffer>;
  exporterSecret: Uint8Array<ArrayBuffer>;
  suiteId: Uint8Array<ArrayBuffer>;
}

function aeadKeyLen(aeadId: number): number {
  if (aeadId === AEAD_AES_256_GCM || aeadId === AEAD_CHACHA20_POLY1305) return 32;
  throw new Error(`AEAD ${aeadId} is not in this harness`);
}

/** RFC 9180 sec 5.1 KeySchedule, base mode, HKDF-SHA256 only. */
export async function keySchedule(
  subtle: ModernSubtle,
  sharedSecret: Uint8Array,
  kemId: number,
  kdfId: number,
  aeadId: number,
  info: Uint8Array
): Promise<HpkeContext> {
  if (kdfId !== KDF_HKDF_SHA256) throw new Error(`KDF ${kdfId} is not in this harness`);
  const suiteId = concat(utf8('HPKE'), i2osp(kemId, 2), i2osp(kdfId, 2), i2osp(aeadId, 2));
  const v1 = utf8('HPKE-v1');
  const extract = (salt: Uint8Array, label: string, ikm: Uint8Array) =>
    hmac(subtle, salt, concat(v1, suiteId, utf8(label), ikm));
  const expand = (prk: Uint8Array, label: string, inf: Uint8Array, len: number) =>
    hkdfExpand(subtle, prk, concat(i2osp(len, 2), v1, suiteId, utf8(label), inf), len);
  const empty = new Uint8Array(0);
  const pskIdHash = await extract(empty, 'psk_id_hash', empty);
  const infoHash = await extract(empty, 'info_hash', info);
  const ksc = concat(new Uint8Array([0]), pskIdHash, infoHash);
  const secret = await extract(sharedSecret, 'secret', empty);
  return {
    key: await expand(secret, 'key', ksc, aeadKeyLen(aeadId)),
    baseNonce: await expand(secret, 'base_nonce', ksc, 12),
    exporterSecret: await expand(secret, 'exp', ksc, 32),
    suiteId,
  };
}

export function hpkeExport(
  subtle: ModernSubtle,
  ctx: HpkeContext,
  exporterContext: Uint8Array,
  len: number
) {
  const inf = concat(i2osp(len, 2), utf8('HPKE-v1'), ctx.suiteId, utf8('sec'), exporterContext);
  return hkdfExpand(subtle, ctx.exporterSecret, inf, len);
}

export function nonceFor(baseNonce: Uint8Array, seq: number): Uint8Array<ArrayBuffer> {
  const n = new Uint8Array(baseNonce);
  const s = i2osp(seq, 12);
  for (let i = 0; i < 12; i++) n[i]! ^= s[i]!;
  return n;
}

export function aeadKey(
  subtle: ModernSubtle,
  aeadId: number,
  key: Uint8Array,
  usage: 'encrypt' | 'decrypt'
) {
  if (aeadId === AEAD_AES_256_GCM) {
    return subtle.importKey('raw', key as BufferSource, { name: 'AES-GCM' }, false, [usage]);
  }
  if (aeadId === AEAD_CHACHA20_POLY1305) {
    return subtle.importKey(
      'raw-secret',
      key as BufferSource,
      { name: 'ChaCha20-Poly1305' },
      false,
      [usage]
    );
  }
  throw new Error(`AEAD ${aeadId} is not in this harness`);
}

export function aeadName(aeadId: number): string {
  return aeadId === AEAD_AES_256_GCM ? 'AES-GCM' : 'ChaCha20-Poly1305';
}

async function aeadOpen(
  subtle: ModernSubtle,
  aeadId: number,
  key: Uint8Array,
  nonce: Uint8Array,
  aad: Uint8Array,
  ct: Uint8Array
): Promise<Uint8Array> {
  const k = await aeadKey(subtle, aeadId, key, 'decrypt');
  const pt = await subtle.decrypt(
    {
      name: aeadName(aeadId),
      iv: nonce as BufferSource,
      additionalData: aad as BufferSource,
      tagLength: 128,
    },
    k,
    ct as BufferSource
  );
  return new Uint8Array(pt);
}

export function xwingPrivate(subtle: ModernSubtle, seed: Uint8Array) {
  return subtle.importKey('raw-seed', seed as BufferSource, { name: XWING }, true, [
    'decapsulateBits',
  ]);
}

export async function xwingDecap(subtle: ModernSubtle, seed: Uint8Array, enc: Uint8Array) {
  const k = await xwingPrivate(subtle, seed);
  return new Uint8Array(await subtle.decapsulateBits({ name: XWING }, k, enc as BufferSource));
}

async function xwingPublicHex(subtle: ModernSubtle, seed: Uint8Array): Promise<string> {
  const k = await xwingPrivate(subtle, seed);
  const pub = await subtle.getPublicKey(k, ['encapsulateBits']);
  return toHex(await subtle.exportKey('raw-public', pub));
}

/**
 * Opens an S1 v2 seal: `0x02 || enc (1120) || ciphertext`, HPKE base mode
 * MLKEM768-X25519 / HKDF-SHA256 / AES-256-GCM. The version and the length are
 * refused before any decapsulation, as S1 orders for every reader.
 */
export async function openSealV2(
  subtle: ModernSubtle,
  seed: Uint8Array,
  blob: Uint8Array,
  info: Uint8Array,
  aad: Uint8Array
): Promise<Uint8Array> {
  if (blob.length === 0 || blob[0] !== SEAL_VERSION) {
    throw new Error(`seal version ${blob[0] ?? 'none'} refused (want ${SEAL_VERSION})`);
  }
  if (blob.length < 1 + XWING_ENC_LEN + AEAD_TAG_LEN) {
    throw new Error(`seal length ${blob.length} refused (min ${1 + XWING_ENC_LEN + AEAD_TAG_LEN})`);
  }
  const enc = blob.subarray(1, 1 + XWING_ENC_LEN);
  const ct = blob.subarray(1 + XWING_ENC_LEN);
  const ss = await xwingDecap(subtle, seed, enc);
  const ctx = await keySchedule(subtle, ss, KEM_XWING, KDF_HKDF_SHA256, AEAD_AES_256_GCM, info);
  return aeadOpen(subtle, AEAD_AES_256_GCM, ctx.key, nonceFor(ctx.baseNonce, 0), aad, ct);
}

export async function mldsaVerify(
  subtle: ModernSubtle,
  pk: Uint8Array,
  message: Uint8Array,
  context: Uint8Array,
  signature: Uint8Array
): Promise<boolean> {
  try {
    const key = await subtle.importKey('raw-public', pk as BufferSource, { name: MLDSA }, false, [
      'verify',
    ]);
    return await subtle.verify(
      { name: MLDSA, context: context as BufferSource },
      key,
      signature as BufferSource,
      message as BufferSource
    );
  } catch {
    // A malformed key or signature that the platform throws on is a refusal, the same as `false`.
    return false;
  }
}

async function settle(id: string, fn: () => Promise<string>): Promise<KatCase> {
  try {
    return { id, ok: true, detail: await fn() };
  } catch (e) {
    return { id, ok: false, detail: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}

function expectEq(what: string, got: string, want: string) {
  if (got !== want)
    throw new Error(`${what}: got ${got.slice(0, 32)}... want ${want.slice(0, 32)}...`);
}

async function refused(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
  } catch (e) {
    return e instanceof Error ? e.message || e.name : String(e);
  }
  throw new Error('accepted a case that must be refused');
}

function flipByte(b: Uint8Array, at: number): Uint8Array<ArrayBuffer> {
  const c = new Uint8Array(b);
  c[at]! ^= 0x01;
  return c;
}

/** The number of cases runKat reports for a fixture set; a runner asserts it so no case drops out unseen. */
export function expectedCaseCount(fx: KatFixtures): number {
  return (
    fx.xwing.length * 2 +
    1 +
    fx.hpkePq.length +
    fx.acvp.length +
    fx.suite.seals.length +
    fx.suite.signatures.length
  );
}

async function xwingCases(
  subtle: ModernSubtle,
  fx: KatFixtures
): Promise<{ cases: KatCase[]; revision: string }> {
  const cases: KatCase[] = [];
  let matchesCurrent = 0;
  for (const [i, v] of fx.xwing.entries()) {
    cases.push(
      await settle(`xwing[${i}].pk`, async () => {
        expectEq('public key', await xwingPublicHex(subtle, hex(v.sk)), v.pk);
        return 'raw-public matches';
      })
    );
    const decap = await settle(`xwing[${i}].decap`, async () => {
      expectEq('shared secret', toHex(await xwingDecap(subtle, hex(v.sk), hex(v.ct))), v.ss);
      return 'shared secret matches';
    });
    if (decap.ok) matchesCurrent++;
    cases.push(decap);
  }
  let matchesDraft04 = 0;
  for (const v of fx.xwingDraft04) {
    const got = await xwingDecap(subtle, hex(v.sk), hex(v.ct)).then(toHex, () => '');
    if (got === v.ss) matchesDraft04++;
  }
  cases.push(
    await settle('xwing.draft04-set-not-reproduced', () => {
      if (matchesDraft04 !== 0) throw new Error(`${matchesDraft04} draft -04 vectors reproduced`);
      return Promise.resolve('draft -04 shared secrets differ, as a -05+ implementation must');
    })
  );
  let revision = 'unknown';
  if (matchesCurrent === fx.xwing.length && matchesDraft04 === 0)
    revision = 'draft-connolly-cfrg-xwing-kem-05..-11';
  else if (matchesDraft04 === fx.xwingDraft04.length) revision = 'draft-connolly-cfrg-xwing-kem-04';
  return { cases, revision };
}

async function hpkeRow(subtle: ModernSubtle, v: HpkePqVector): Promise<string> {
  expectEq('pkRm', await xwingPublicHex(subtle, hex(v.skRm)), v.pkRm);
  const ss = await xwingDecap(subtle, hex(v.skRm), hex(v.enc));
  expectEq('shared_secret', toHex(ss), v.shared_secret);
  const ctx = await keySchedule(subtle, ss, v.kem_id, v.kdf_id, v.aead_id, hex(v.info));
  expectEq('key', toHex(ctx.key), v.key);
  expectEq('base_nonce', toHex(ctx.baseNonce), v.base_nonce);
  expectEq('exporter_secret', toHex(ctx.exporterSecret), v.exporter_secret);
  for (const [seq, e] of v.encryptions.entries()) {
    const nonce = nonceFor(ctx.baseNonce, seq);
    expectEq(`nonce[${seq}]`, toHex(nonce), e.nonce);
    const pt = await aeadOpen(subtle, v.aead_id, ctx.key, nonce, hex(e.aad), hex(e.ct));
    expectEq(`pt[${seq}]`, toHex(pt), e.pt);
  }
  for (const x of v.exports) {
    expectEq(
      'export',
      toHex(await hpkeExport(subtle, ctx, hex(x.exporter_context), x.L)),
      x.exported_value
    );
  }
  // Negative: the first encryption under one flipped aad byte must not open.
  const e0 = v.encryptions[0]!;
  await refused(() =>
    aeadOpen(
      subtle,
      v.aead_id,
      ctx.key,
      nonceFor(ctx.baseNonce, 0),
      flipByte(hex(e0.aad), 0),
      hex(e0.ct)
    )
  );
  return `${v.encryptions.length} opens, ${v.exports.length} exports, flipped aad refused`;
}

async function hpkeCases(subtle: ModernSubtle, fx: KatFixtures): Promise<KatCase[]> {
  const cases: KatCase[] = [];
  for (const [i, v] of fx.hpkePq.entries()) {
    const id = `hpke-pq[${i}] kem=${v.kem_id} kdf=${v.kdf_id} aead=${v.aead_id}`;
    if (v.kdf_id === KDF_HKDF_SHA256) {
      cases.push(await settle(id, () => hpkeRow(subtle, v)));
    } else {
      // Named in the report rather than dropped: WebCrypto has no SHAKE256 KDF, and the Go runner opens this row.
      cases.push({
        id,
        ok: true,
        detail: 'not run on this platform: one-stage SHAKE KDF; the Go runner opens it',
      });
    }
  }
  return cases;
}

async function acvpCase(subtle: ModernSubtle, t: AcvpSigVerTest): Promise<string> {
  const got = await mldsaVerify(
    subtle,
    hex(t.pk),
    hex(t.message),
    hex(t.context),
    hex(t.signature)
  );
  if (got !== t.testPassed)
    throw new Error(`verify=${got}, ACVP testPassed=${t.testPassed} (${t.reason})`);
  if (!t.testPassed) return `refused (${t.reason})`;
  const wrongCtx = t.context.length > 0 ? flipByte(hex(t.context), 0) : new Uint8Array([0x00]);
  if (await mldsaVerify(subtle, hex(t.pk), hex(t.message), wrongCtx, hex(t.signature))) {
    throw new Error('a valid signature verified under a different context');
  }
  return 'valid; refused under a different context';
}

async function sealCase(subtle: ModernSubtle, s: SuiteSeal): Promise<string> {
  const seed = hex(s.seed);
  const info = hex(s.info);
  const aad = hex(s.aad);
  const blob = hex(s.blob);
  if (s.expect === 'reject')
    return `refused: ${await refused(() => openSealV2(subtle, seed, blob, info, aad))}`;
  expectEq('plaintext', toHex(await openSealV2(subtle, seed, blob, info, aad)), s.pt ?? '');
  await refused(() => openSealV2(subtle, seed, blob, info, flipByte(aad, aad.length - 1)));
  await refused(() => openSealV2(subtle, seed, blob, flipByte(info, 0), aad));
  await refused(() =>
    openSealV2(subtle, seed, concat(new Uint8Array([0x01]), blob.subarray(1)), info, aad)
  );
  await refused(() => openSealV2(subtle, seed, blob.subarray(0, 1 + 1000), info, aad));
  return 'opened; flipped aad, flipped info, version 0x01 and truncated enc refused';
}

async function sigCase(subtle: ModernSubtle, s: SuiteSig): Promise<string> {
  const got = await mldsaVerify(
    subtle,
    hex(s.pk),
    hex(s.message),
    hex(s.context),
    hex(s.signature)
  );
  const want = s.expect === 'valid';
  if (got !== want) throw new Error(`verify=${got}, want ${want} (${s.reason})`);
  return want ? 'valid' : `refused (${s.reason})`;
}

/** Runs every fixture case; a case that throws is reported, never thrown. */
export async function runKat(subtle: ModernSubtle, fx: KatFixtures): Promise<KatReport> {
  // X-Wing KEM vectors: public key derivation and decapsulation from the 32-byte seed, plus the -04 probe.
  const xw = await xwingCases(subtle, fx);
  const cases: KatCase[] = [...xw.cases, ...(await hpkeCases(subtle, fx))];
  // FIPS 204 ML-DSA-65 sigVer (ACVP, external interface, pure, with context).
  for (const t of fx.acvp)
    cases.push(await settle(`acvp-sigver tc${t.tcId}`, () => acvpCase(subtle, t)));
  // Rediacc suite: S1 v2 seals and S6 contexts, positive and committed negatives.
  for (const s of fx.suite.seals)
    cases.push(await settle(`suite-seal ${s.id}`, () => sealCase(subtle, s)));
  for (const s of fx.suite.signatures)
    cases.push(await settle(`suite-sig ${s.id}`, () => sigCase(subtle, s)));
  return { cases, xwingRevision: xw.revision };
}
