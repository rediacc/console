/**
 * Per-leaf keys of envelope v5 (PLAN-config-unlock-security Design E4-E5).
 *
 * A v5 blob is not one ciphertext: every LEAF of the synced document is sealed on its own, under a
 * key derived from the config's content key and the leaf's pointer, so a holder of some leaf keys
 * (a slice) opens those leaves and no sibling, and never holds the content key.
 *
 * LEAVES. The blob sections (the wire encoding of the synced document, config-schema/payload.ts)
 * split one level: a section whose value is a non-empty plain object is one leaf per child
 * (`/machines/<name>`, `/ssh/privateKey`); any other section (an array, a scalar, an empty object) is
 * one leaf (`/deletedRepositories`). Pointer segments are escaped as in RFC 6901 (`~0`, `~1`).
 *
 * KEYS.
 *
 *   leafKey = HKDF-SHA256(content key, salt = empty,
 *               info = 'rediacc-config-leaf-v1' NUL canonical({ storeId, configId, teamId | null, configKeyVersion, pointer }))
 *
 * The key is bound to its config, team and content-key version as well as its pointer, so a leaf
 * key of one config opens nothing in another, and a content-key rotation retires every leaf key cut
 * under the old one.
 *
 * IDS. The blob keys each leaf by a blinded id, HMAC-SHA256 over the pointer under a key derived from
 * the content key ('rediacc-config-leaf-id-v1', salted with the config id), so the server sees how
 * many leaves a config holds and never their names. A slice carries the ids of its leaves beside
 * their keys.
 *
 * Like the rest of config-crypto this module knows nothing of the Rediacc config shape: it splits a
 * JSON object of sections and seals JSON values.
 */

import { fromBase64, toBase64 } from './aes.js';
import { canonicalize } from './canonical.js';
import { cekIkmKey } from './cek-companions.js';
import { ConfigIntegrityError } from './errors.js';

const LEAF_KEY_DOMAIN = new TextEncoder().encode('rediacc-config-leaf-v1\0');
const LEAF_ID_INFO = new TextEncoder().encode('rediacc-config-leaf-id-v1');

/** The pointer the manifest leaf is sealed under: no section pointer starts with `#`. */
export const MANIFEST_POINTER = '#manifest';

/** What a leaf key is bound to besides its pointer. */
export interface LeafKeyBinding {
  storeId: string;
  configId: string;
  /** The config's team, or null/absent for the org-level config. */
  teamId?: string | null;
  /** The version of the content key the leaf keys derive from. */
  configKeyVersion: number;
}

function buf(data: Uint8Array): ArrayBuffer {
  if (data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
    return data.buffer as ArrayBuffer;
  }
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.byteLength + b.byteLength);
  out.set(a, 0);
  out.set(b, a.byteLength);
  return out;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** One RFC 6901 pointer segment. */
export function escapeSegment(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1');
}

function unescapeSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

/**
 * The section and child of a leaf pointer (the child undefined for a section leaf), or null when it
 * is not a leaf pointer.
 */
export function leafSegments(pointer: string): [string, string | undefined] | null {
  if (!pointer.startsWith('/')) return null;
  const parts = pointer.slice(1).split('/');
  if (parts.length > 2 || parts.includes('')) return null;
  const [section, child] = parts.map(unescapeSegment);
  return [section, child];
}

/** The pointer of a section leaf, or of one child of a section. */
export function leafPointer(section: string, child?: string): string {
  return child === undefined
    ? `/${escapeSegment(section)}`
    : `/${escapeSegment(section)}/${escapeSegment(child)}`;
}

/** A leaf of the document: its pointer and its JSON value. */
export interface Leaf {
  pointer: string;
  value: unknown;
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** The leaves of one section: one per defined child of a non-empty object, else the section whole. */
function sectionLeaves(section: string, value: unknown): Leaf[] {
  if (!isPlainObject(value) || Object.keys(value).length === 0) {
    return [{ pointer: leafPointer(section), value }];
  }
  return Object.keys(value)
    .sort(byCodeUnit)
    .filter((child) => value[child] !== undefined)
    .map((child) => ({ pointer: leafPointer(section, child), value: value[child] }));
}

/** Split blob sections into leaves (see the header), in a stable order. */
export function splitLeaves(sections: Record<string, unknown>): Leaf[] {
  return Object.keys(sections)
    .sort(byCodeUnit)
    .filter((section) => sections[section] !== undefined)
    .flatMap((section) => sectionLeaves(section, sections[section]));
}

function carriedTwice(what: string): ConfigIntegrityError {
  return new ConfigIntegrityError(`Config integrity check failed: ${what} is carried twice.`);
}

/** Put one leaf into the sections being rebuilt, refusing a second copy of anything. */
function placeLeaf(
  sections: Record<string, unknown>,
  whole: Set<string>,
  [section, child]: [string, string | undefined],
  value: unknown,
  pointer: string
): void {
  if (whole.has(section) || (child === undefined && section in sections)) {
    throw carriedTwice(`section "${section}"`);
  }
  if (child === undefined) {
    whole.add(section);
    sections[section] = value;
    return;
  }
  const parent = (sections[section] ?? {}) as Record<string, unknown>;
  if (child in parent) throw carriedTwice(`leaf "${pointer}"`);
  parent[child] = value;
  sections[section] = parent;
}

/**
 * Rebuild sections from leaves: the inverse of {@link splitLeaves}. A section given both whole and
 * by child, or a pointer that is not a leaf pointer, is refused.
 */
export function joinLeaves(leaves: Iterable<Leaf>): Record<string, unknown> {
  const sections: Record<string, unknown> = {};
  const whole = new Set<string>();
  for (const { pointer, value } of leaves) {
    const segments = leafSegments(pointer);
    if (!segments) {
      throw new ConfigIntegrityError(`Config integrity check failed: "${pointer}" is not a leaf.`);
    }
    placeLeaf(sections, whole, segments, value, pointer);
  }
  return sections;
}

/** The info bytes of one leaf key: the domain plus the canonical binding. */
function leafKeyInfo(binding: LeafKeyBinding, pointer: string): Uint8Array {
  if (!Number.isInteger(binding.configKeyVersion) || binding.configKeyVersion < 1) {
    throw new Error(
      `configKeyVersion must be an integer >= 1 (got ${String(binding.configKeyVersion)})`
    );
  }
  return concat(
    LEAF_KEY_DOMAIN,
    canonicalize({
      storeId: binding.storeId,
      configId: binding.configId,
      teamId: binding.teamId ?? null,
      configKeyVersion: binding.configKeyVersion,
      pointer,
    })
  );
}

/** The raw bytes of one leaf key, derived from the content key (see the header). */
export async function deriveLeafKeyBytes(
  contentKey: CryptoKey,
  binding: LeafKeyBinding,
  pointer: string
): Promise<Uint8Array> {
  const ikm = await cekIkmKey(contentKey);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: buf(leafKeyInfo(binding, pointer)),
    },
    ikm,
    256
  );
  return new Uint8Array(bits);
}

/** Import leaf key bytes as a non-extractable AES-256-GCM key (the bytes are zeroed). */
export async function importLeafKey(raw: Uint8Array): Promise<CryptoKey> {
  try {
    return await crypto.subtle.importKey('raw', buf(raw), { name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
  } finally {
    raw.fill(0);
  }
}

/** One leaf key, ready to seal and open with. */
export function deriveLeafKey(
  contentKey: CryptoKey,
  binding: LeafKeyBinding,
  pointer: string
): Promise<CryptoKey> {
  return deriveLeafKeyBytes(contentKey, binding, pointer).then(importLeafKey);
}

/** The HMAC key leaf ids are computed under, derived from the content key and the config id. */
export async function deriveLeafIdKey(contentKey: CryptoKey, configId: string): Promise<CryptoKey> {
  const ikm = await cekIkmKey(contentKey);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: buf(new TextEncoder().encode(configId)),
      info: buf(LEAF_ID_INFO),
    },
    ikm,
    256
  );
  const raw = new Uint8Array(bits);
  try {
    return await crypto.subtle.importKey(
      'raw',
      buf(raw),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
  } finally {
    raw.fill(0);
  }
}

/** The blinded id of one leaf pointer: base64url(HMAC-SHA256(leaf id key, pointer)). */
export async function leafId(idKey: CryptoKey, pointer: string): Promise<string> {
  const sig = await crypto.subtle.sign('HMAC', idKey, buf(new TextEncoder().encode(pointer)));
  return toBase64(new Uint8Array(sig)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * A SLICE: the leaf keys of some leaves of one config at one content-key version, with the id each
 * leaf is stored under. It never carries the content key, so its holder opens these leaves and
 * nothing else. `keys` are base64 raw key bytes, so a slice travels as JSON inside a sealed frame
 * or a sealed handoff.
 */
export interface SliceKeys {
  v: 1;
  storeId: string;
  configId: string;
  teamId: string | null;
  configKeyVersion: number;
  leaves: { pointer: string; id: string; key: string }[];
}

/**
 * Cut the slice of `pointers` from a content key. A pointer that is not a leaf pointer is refused;
 * the caller decides which leaves exist (a slice of an absent leaf opens to nothing).
 */
export async function cutSliceKeys(
  contentKey: CryptoKey,
  binding: LeafKeyBinding,
  pointers: Iterable<string>
): Promise<SliceKeys> {
  const idKey = await deriveLeafIdKey(contentKey, binding.configId);
  const unique = [...new Set(pointers)].sort(byCodeUnit);
  const leaves: SliceKeys['leaves'] = [];
  for (const pointer of unique) {
    if (!leafSegments(pointer)) throw new Error(`A slice names leaves only (got "${pointer}").`);
    const raw = await deriveLeafKeyBytes(contentKey, binding, pointer);
    try {
      leaves.push({ pointer, id: await leafId(idKey, pointer), key: toBase64(raw) });
    } finally {
      raw.fill(0);
    }
  }
  return {
    v: 1,
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
    configKeyVersion: binding.configKeyVersion,
    leaves,
  };
}

/** Parse a slice from JSON input, or throw a plain Error naming what is wrong. */
export function parseSliceKeys(raw: unknown): SliceKeys {
  if (!isPlainObject(raw) || raw.v !== 1) throw new Error('A slice must be a v1 slice object.');
  const { storeId, configId, teamId, configKeyVersion, leaves } = raw;
  if (typeof storeId !== 'string' || typeof configId !== 'string') {
    throw new Error('A slice must name its store and config.');
  }
  if (teamId !== null && typeof teamId !== 'string') {
    throw new Error('A slice team must be a string or null.');
  }
  if (typeof configKeyVersion !== 'number' || !Number.isInteger(configKeyVersion)) {
    throw new Error('A slice must name its content-key version.');
  }
  if (!Array.isArray(leaves)) throw new Error('A slice must list its leaves.');
  return {
    v: 1,
    storeId,
    configId,
    teamId,
    configKeyVersion,
    leaves: (leaves as unknown[]).map(parseSliceLeaf),
  };
}

function parseSliceLeaf(leaf: unknown): SliceKeys['leaves'][number] {
  const ok =
    isPlainObject(leaf) &&
    typeof leaf.pointer === 'string' &&
    typeof leaf.id === 'string' &&
    typeof leaf.key === 'string' &&
    leafSegments(leaf.pointer) !== null &&
    fromBase64(leaf.key).byteLength === 32;
  if (!ok) throw new Error('A slice leaf must carry a leaf pointer, its id and a 32-byte key.');
  const { pointer, id, key } = leaf as { pointer: string; id: string; key: string };
  return { pointer, id, key };
}
