/**
 * The signed model catalog (Design C): the entry schema and a verifier for the channel pointer, the manifest
 * it names and the weight objects the manifest lists. The layout mirrors the detector `models/` channel on the
 * public data bucket, under `ai/`: `channels/<channel>.json` (+ `.sig`), `manifests/<seq>.json` (+ `.sig`) and
 * `objects/<sha256>`. Signatures are detached, base64 over the exact file bytes. Every refusal is a
 * `CatalogError` with a stable code; the callers map codes to translated text.
 */

import { createHash, createPublicKey, type KeyObject, verify } from 'node:crypto';
import {
  MLDSA_CONTEXTS,
  MLDSA65_ALGORITHM,
  MLDSA65_PUBLIC_KEY_BYTES,
  MLDSA65_SIGNATURE_BYTES,
} from '@rediacc/shared/config-crypto/mldsa65';
import { type CatalogKey, PINNED_CATALOG_KEYS } from './catalog-keys.js';

export const CATALOG_SCHEMA = 1;
export const CATALOG_CHANNELS = ['edge', 'stable'] as const;
export type CatalogChannel = (typeof CATALOG_CHANNELS)[number];

export type CatalogErrorCode =
  | 'keyless'
  | 'bad-signature'
  | 'bad-shape'
  | 'channel-mismatch'
  | 'replay'
  | 'manifest-digest'
  | 'manifest-seq'
  | 'object-size'
  | 'object-sha256'
  | 'unknown-object'
  | 'key-id';

export class CatalogError extends Error {
  constructor(
    readonly code: CatalogErrorCode,
    detail: string
  ) {
    super(`catalog ${code}: ${detail}`);
    this.name = 'CatalogError';
  }
}

export interface CatalogFile {
  quant: string;
  qat: boolean;
  repo: string;
  revision: string;
  path: string;
  bytes: number;
  sha256: string;
  file_type: string;
}

export interface CatalogKv {
  block_count: number;
  shared_kv_layers: number;
  head_count_kv: number[];
  key_length: number;
  value_length: number;
  key_length_swa: number;
  value_length_swa: number;
  sliding_window: number;
  swa_pattern: number[];
}

export interface CatalogEntry {
  id: string;
  family: string;
  rank: number;
  params_total: number;
  params_active: number;
  arch: string;
  files: CatalogFile[];
  /** `confirmed` is the operator's licence sign-off minute (D-21), written by the publish job when it has one. */
  license: { spdx: string; link: string; file_sha256: string; confirmed?: string };
  ctx_max: number;
  kv: CatalogKv;
  overhead_mib: number;
  tool_calling: { template: boolean; first_step_pct: number; sim_success_pct: number };
  llama_cpp_min_build: string;
  published_at: string;
}

export interface CatalogManifest {
  schema: number;
  seq: number;
  /** The signing key's algorithm (`CatalogAlg`); it must be the algorithm of the key that verified the manifest. */
  alg: string;
  created_at: string;
  models: CatalogEntry[];
  /** The signing key's id inside the signed bytes (PLAN-post-quantum S6); required under ML-DSA-65. */
  key_id?: string;
}

export interface CatalogPointer {
  channel: CatalogChannel;
  seq: number;
  manifest_sha256: string;
  published_at: string;
  /** As `CatalogManifest.key_id`. */
  key_id?: string;
}

export interface VerifiedCatalog {
  pointer: CatalogPointer;
  manifest: CatalogManifest;
}

const SHA256_HEX = /^[0-9a-f]{64}$/;

const sha256Hex = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

type Obj = Record<string, unknown>;

function shape(what: string, why: string): CatalogError {
  return new CatalogError('bad-shape', `${what}: ${why}`);
}

function asObj(
  v: unknown,
  what: string,
  keys: readonly string[],
  optional: readonly string[] = []
): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw shape(what, 'not an object');
  const o = v as Obj;
  const extra = Object.keys(o).filter((k) => !keys.includes(k) && !optional.includes(k));
  if (extra.length > 0) throw shape(what, `unknown field ${extra[0]}`);
  const missing = keys.filter((k) => !(k in o));
  if (missing.length > 0) throw shape(what, `missing field ${missing[0]}`);
  return o;
}

const str = (o: Obj, k: string, what: string): string => {
  const v = o[k];
  if (typeof v !== 'string' || v === '') throw shape(what, `${k} must be a non-empty string`);
  return v;
};
const num = (o: Obj, k: string, what: string, min = 0): number => {
  const v = o[k];
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min) {
    throw shape(what, `${k} must be a number of at least ${min}`);
  }
  return v;
};
const int = (o: Obj, k: string, what: string, min = 0): number => {
  const v = num(o, k, what, min);
  if (!Number.isInteger(v)) throw shape(what, `${k} must be an integer`);
  return v;
};
const bool = (o: Obj, k: string, what: string): boolean => {
  if (typeof o[k] !== 'boolean') throw shape(what, `${k} must be a boolean`);
  return o[k];
};
const sha = (o: Obj, k: string, what: string): string => {
  const v = str(o, k, what);
  if (!SHA256_HEX.test(v)) throw shape(what, `${k} is not a lower-case sha256`);
  return v;
};
const KEY_ID_HEX = /^[0-9a-f]{16}$/;
/** The optional `key_id` member: absent, or 16 lower-case hex characters. */
const keyIdOf = (o: Obj, what: string): { key_id?: string } => {
  if (!('key_id' in o)) return {};
  const v = str(o, 'key_id', what);
  if (!KEY_ID_HEX.test(v)) throw shape(what, 'key_id is not 16 lower-case hex characters');
  return { key_id: v };
};
const time = (o: Obj, k: string, what: string): string => {
  const v = str(o, k, what);
  if (Number.isNaN(Date.parse(v))) throw shape(what, `${k} is not a date`);
  return v;
};
const intList = (o: Obj, k: string, what: string): number[] => {
  const v = o[k];
  if (!Array.isArray(v) || !v.every((n) => Number.isInteger(n) && n >= 0)) {
    throw shape(what, `${k} must be a list of integers`);
  }
  return v as number[];
};

function parseFile(raw: unknown, what: string): CatalogFile {
  const o = asObj(raw, what, [
    'quant',
    'qat',
    'repo',
    'revision',
    'path',
    'bytes',
    'sha256',
    'file_type',
  ]);
  return {
    quant: str(o, 'quant', what),
    qat: bool(o, 'qat', what),
    repo: str(o, 'repo', what),
    revision: str(o, 'revision', what),
    path: str(o, 'path', what),
    bytes: int(o, 'bytes', what, 1),
    sha256: sha(o, 'sha256', what),
    file_type: str(o, 'file_type', what),
  };
}

function parseKv(raw: unknown, what: string): CatalogKv {
  const o = asObj(raw, what, [
    'block_count',
    'shared_kv_layers',
    'head_count_kv',
    'key_length',
    'value_length',
    'key_length_swa',
    'value_length_swa',
    'sliding_window',
    'swa_pattern',
  ]);
  return {
    block_count: int(o, 'block_count', what, 1),
    shared_kv_layers: int(o, 'shared_kv_layers', what),
    head_count_kv: intList(o, 'head_count_kv', what),
    key_length: int(o, 'key_length', what, 1),
    value_length: int(o, 'value_length', what, 1),
    key_length_swa: int(o, 'key_length_swa', what),
    value_length_swa: int(o, 'value_length_swa', what),
    sliding_window: int(o, 'sliding_window', what),
    swa_pattern: intList(o, 'swa_pattern', what),
  };
}

function parseEntry(raw: unknown, index: number): CatalogEntry {
  const what = `models[${index}]`;
  const o = asObj(raw, what, [
    'id',
    'family',
    'rank',
    'params_total',
    'params_active',
    'arch',
    'files',
    'license',
    'ctx_max',
    'kv',
    'overhead_mib',
    'tool_calling',
    'llama_cpp_min_build',
    'published_at',
  ]);
  if (!Array.isArray(o.files) || o.files.length === 0) throw shape(what, 'files must be a list');
  const licRaw = o.license;
  const hasConfirmed =
    typeof licRaw === 'object' && licRaw !== null && 'confirmed' in (licRaw as Obj);
  const lic = asObj(
    licRaw,
    `${what}.license`,
    hasConfirmed ? ['spdx', 'link', 'file_sha256', 'confirmed'] : ['spdx', 'link', 'file_sha256']
  );
  const tool = asObj(o.tool_calling, `${what}.tool_calling`, [
    'template',
    'first_step_pct',
    'sim_success_pct',
  ]);
  return {
    id: str(o, 'id', what),
    family: str(o, 'family', what),
    rank: int(o, 'rank', what),
    params_total: num(o, 'params_total', what, 1),
    params_active: num(o, 'params_active', what, 1),
    arch: str(o, 'arch', what),
    files: o.files.map((f, i) => parseFile(f, `${what}.files[${i}]`)),
    license: {
      spdx: str(lic, 'spdx', what),
      link: str(lic, 'link', what),
      file_sha256: sha(lic, 'file_sha256', what),
      ...(hasConfirmed ? { confirmed: str(lic, 'confirmed', what) } : {}),
    },
    ctx_max: int(o, 'ctx_max', what, 1),
    kv: parseKv(o.kv, `${what}.kv`),
    overhead_mib: num(o, 'overhead_mib', what),
    tool_calling: {
      template: bool(tool, 'template', what),
      first_step_pct: num(tool, 'first_step_pct', what),
      sim_success_pct: num(tool, 'sim_success_pct', what),
    },
    llama_cpp_min_build: str(o, 'llama_cpp_min_build', what),
    published_at: time(o, 'published_at', what),
  };
}

function parseJson(raw: Uint8Array, what: string): unknown {
  try {
    return JSON.parse(Buffer.from(raw).toString('utf8'));
  } catch {
    throw shape(what, 'not JSON');
  }
}

export function parseManifest(raw: Uint8Array): CatalogManifest {
  const o = asObj(
    parseJson(raw, 'manifest'),
    'manifest',
    ['schema', 'seq', 'alg', 'created_at', 'models'],
    ['key_id']
  );
  if (o.schema !== CATALOG_SCHEMA) throw shape('manifest', `schema must be ${CATALOG_SCHEMA}`);
  if (!Array.isArray(o.models) || o.models.length === 0) throw shape('manifest', 'models is empty');
  return {
    schema: CATALOG_SCHEMA,
    seq: int(o, 'seq', 'manifest', 1),
    alg: str(o, 'alg', 'manifest'),
    created_at: time(o, 'created_at', 'manifest'),
    models: o.models.map(parseEntry),
    ...keyIdOf(o, 'manifest'),
  };
}

export function parsePointer(raw: Uint8Array): CatalogPointer {
  const o = asObj(
    parseJson(raw, 'pointer'),
    'pointer',
    ['channel', 'seq', 'manifest_sha256', 'published_at'],
    ['key_id']
  );
  const channel = str(o, 'channel', 'pointer');
  if (!(CATALOG_CHANNELS as readonly string[]).includes(channel)) {
    throw shape('pointer', `channel ${channel} is not one of ${CATALOG_CHANNELS.join(', ')}`);
  }
  return {
    channel: channel as CatalogChannel,
    seq: int(o, 'seq', 'pointer', 1),
    manifest_sha256: sha(o, 'manifest_sha256', 'pointer'),
    published_at: time(o, 'published_at', 'pointer'),
    ...keyIdOf(o, 'pointer'),
  };
}

const SPKI_ED25519_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const ED25519_RAW_BYTES = 32;
const ED25519_SIGNATURE_BYTES = 64;
/** The FIPS 204 context the catalog's pointer and manifest are signed under (S6). */
const MODEL_CONTEXT = Buffer.from(MLDSA_CONTEXTS.model);

/** The raw public key bytes of a pinned key; an SPKI-wrapped Ed25519 key loses its DER header. */
function rawPublicKey(key: CatalogKey): Buffer {
  const der = Buffer.from(key.key.trim(), 'base64');
  if (
    key.alg === 'ed25519' &&
    der.length === SPKI_ED25519_PREFIX.length + ED25519_RAW_BYTES &&
    der.subarray(0, SPKI_ED25519_PREFIX.length).equals(SPKI_ED25519_PREFIX)
  ) {
    return der.subarray(SPKI_ED25519_PREFIX.length);
  }
  return der;
}

/**
 * The key id a signed pointer or manifest names (S6): SHA-256("ML-DSA-65" || raw key)[:8] in hex for
 * ML-DSA-65, SHA-256(raw 32-byte key)[:8] for Ed25519, as renet's `pqsig.KeyID`.
 */
export function catalogKeyId(key: CatalogKey): string {
  const hash = createHash('sha256');
  if (key.alg === 'ml-dsa-65') hash.update(MLDSA65_ALGORITHM);
  return hash.update(rawPublicKey(key)).digest('hex').slice(0, 16);
}

/** One pinned key's verdict on `sig` over `data`; a malformed key or a wrong-length signature is false. */
function keyHolds(key: CatalogKey, data: Uint8Array, sig: Buffer): boolean {
  try {
    const raw = rawPublicKey(key);
    if (key.alg === 'ed25519') {
      if (raw.length !== ED25519_RAW_BYTES || sig.length !== ED25519_SIGNATURE_BYTES) return false;
      const spki = Buffer.concat([SPKI_ED25519_PREFIX, raw]);
      return verify(null, data, createPublicKey({ key: spki, format: 'der', type: 'spki' }), sig);
    }
    if (key.alg === 'ml-dsa-65') {
      if (raw.length !== MLDSA65_PUBLIC_KEY_BYTES || sig.length !== MLDSA65_SIGNATURE_BYTES) {
        return false;
      }
      const publicKey = createPublicKey({
        key: raw,
        format: 'raw-public',
        asymmetricKeyType: 'ml-dsa-65',
      } as unknown as Parameters<typeof createPublicKey>[0]);
      return verify(
        null,
        data,
        { key: publicKey, context: MODEL_CONTEXT } as unknown as KeyObject,
        sig
      );
    }
    return false;
  } catch {
    return false;
  }
}

/** The pinned key that signed `data`, or undefined; the `.sig` text is base64 and a trailing newline is allowed. */
function signingKey(
  keys: readonly CatalogKey[],
  data: Uint8Array,
  sig: Uint8Array
): CatalogKey | undefined {
  const raw = Buffer.from(Buffer.from(sig).toString('utf8').trim(), 'base64');
  return keys.find((k) => keyHolds(k, data, raw));
}

function checkSignature(
  keys: readonly CatalogKey[],
  what: string,
  data: Uint8Array,
  sig: Uint8Array
): CatalogKey {
  if (keys.length === 0) throw new CatalogError('keyless', 'no catalog key is pinned');
  const key = signingKey(keys, data, sig);
  if (!key) {
    throw new CatalogError('bad-signature', `the ${what} is not signed by the catalog key`);
  }
  return key;
}

/**
 * S6's key id inside the signed bytes: under an ML-DSA-65 key the payload must name that key's id; an
 * Ed25519 payload of the cutover window predates the field, so an absent one is accepted there, and a
 * present one must still match.
 */
function checkKeyId(key: CatalogKey, what: string, keyId: string | undefined): void {
  if (keyId === undefined && key.alg === 'ed25519') return;
  const want = catalogKeyId(key);
  if (keyId !== want) {
    throw new CatalogError(
      'key-id',
      `the ${what} names key ${keyId ?? '(none)'}, it was signed by ${want}`
    );
  }
}

export interface VerifyCatalogInput {
  pointer: Uint8Array;
  pointerSig: Uint8Array;
  manifest: Uint8Array;
  manifestSig: Uint8Array;
}

export interface VerifyCatalogOptions {
  channel: CatalogChannel;
  /** The highest seq seen before; a pointer or manifest below it is refused, an equal one re-verifies. */
  minSeq?: number;
  /** The trusted keys; defaults to the pinned set. */
  keys?: readonly CatalogKey[];
}

/** Verifies the pointer, then the manifest it names; returns both parsed. Nothing unverified is parsed first. */
export function verifyCatalog(
  input: VerifyCatalogInput,
  options: VerifyCatalogOptions
): VerifiedCatalog {
  const keys = options.keys ?? PINNED_CATALOG_KEYS;
  const pointerKey = checkSignature(keys, 'pointer', input.pointer, input.pointerSig);
  const pointer = parsePointer(input.pointer);
  checkKeyId(pointerKey, 'pointer', pointer.key_id);
  if (pointer.channel !== options.channel) {
    throw new CatalogError(
      'channel-mismatch',
      `the pointer was signed for ${pointer.channel}, fetched as ${options.channel}`
    );
  }
  const minSeq = options.minSeq ?? 0;
  if (pointer.seq < minSeq) {
    throw new CatalogError('replay', `pointer seq ${pointer.seq} is below the last seen ${minSeq}`);
  }
  const digest = sha256Hex(input.manifest);
  if (digest !== pointer.manifest_sha256) {
    throw new CatalogError(
      'manifest-digest',
      `the manifest is ${digest}, the pointer names ${pointer.manifest_sha256}`
    );
  }
  const manifestKey = checkSignature(keys, 'manifest', input.manifest, input.manifestSig);
  const manifest = parseManifest(input.manifest);
  checkKeyId(manifestKey, 'manifest', manifest.key_id);
  if (manifest.alg !== manifestKey.alg) {
    throw new CatalogError(
      'key-id',
      `the manifest names alg ${manifest.alg}, it was signed by a ${manifestKey.alg} key`
    );
  }
  if (manifest.seq !== pointer.seq) {
    throw new CatalogError(
      'manifest-seq',
      `the manifest is seq ${manifest.seq}, the pointer names ${pointer.seq}`
    );
  }
  return { pointer, manifest };
}

/** The catalog file that lists `sha256`, with its model id, or undefined. */
export function findObject(
  manifest: CatalogManifest,
  sha256: string
): { model: string; file: CatalogFile } | undefined {
  for (const m of manifest.models) {
    const file = m.files.find((f) => f.sha256 === sha256);
    if (file) return { model: m.id, file };
  }
  return undefined;
}

/** Checks one object's measured size and sha256 against the manifest entry that lists the sha256. */
export function verifyObject(
  manifest: CatalogManifest,
  measured: { sha256: string; bytes: number }
): CatalogFile {
  const found = findObject(manifest, measured.sha256);
  if (!found) throw new CatalogError('object-sha256', `${measured.sha256} is not in the catalog`);
  if (found.file.bytes !== measured.bytes) {
    throw new CatalogError(
      'object-size',
      `${found.file.path} is ${measured.bytes} bytes, the catalog lists ${found.file.bytes}`
    );
  }
  return found.file;
}

/**
 * Checks an object fetched as `expected` (the sha256 its URL names, the catalog entry it was meant to be):
 * the measured bytes must match that entry's size and the measured sha256 must be the expected one.
 */
export function verifyObjectAgainst(
  manifest: CatalogManifest,
  expectedSha256: string,
  measured: { sha256: string; bytes: number }
): CatalogFile {
  const found = findObject(manifest, expectedSha256);
  if (!found) throw new CatalogError('unknown-object', `${expectedSha256} is not in the catalog`);
  if (found.file.bytes !== measured.bytes) {
    throw new CatalogError(
      'object-size',
      `${found.file.path} is ${measured.bytes} bytes, the catalog lists ${found.file.bytes}`
    );
  }
  if (measured.sha256 !== expectedSha256) {
    throw new CatalogError(
      'object-sha256',
      `${found.file.path} hashes to ${measured.sha256}, the catalog lists ${expectedSha256}`
    );
  }
  return found.file;
}

export { sha256Hex as catalogSha256 };
