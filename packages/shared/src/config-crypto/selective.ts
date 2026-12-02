/**
 * Selective Encryption, envelope v5 (PLAN-config-unlock-security Design E4-E5).
 *
 * Separates config into a plaintext envelope (with per-field HMAC commitments) and an encrypted blob
 * carrying every other key of the `FullConfig` (config-schema/payload.ts decides what that is: the
 * whole synced document).
 *
 * The server reads the envelope for authorization, versioning, and precondition enforcement. It
 * never sees the blob's plaintext, nor the document's pointer names: commitment keys are blinded
 * (commitments.ts) and leaves are stored under blinded ids (leaf-keys.ts).
 *
 * ─── Content key ────────────────────────────────────────────────────────────
 * Each config has its own content key (config-key.ts), carried in the envelope wrapped under the
 * CEK (`wrappedConfigKey`, `configKeyVersion`, `cekGeneration`). The field-commitment key, the
 * pointer-blinding key, the leaf-id key and every leaf key derive from the content key, so a holder
 * of one config's content key reads and writes that config and no other.
 *
 * ─── Leaves ─────────────────────────────────────────────────────────────────
 * The blob is JSON, `{ v: 5, manifest, leaves: { <leaf id>: <sealed leaf> } }`. Each leaf of the
 * document (leaf-keys.ts `splitLeaves`) is sealed on its own, SDK layer inside and its leaf key
 * outside (layers.ts), and both layers authenticate the leaf AAD:
 *
 *   'rediacc-config-leaf-aad-v5' NUL canonical({
 *     v: 5, storeId, configId, teamId | null, version, sdkEpoch, configKeyVersion,
 *     commitments: SHA-256(canonical({ alg, fckSalt, fields })), pointer,
 *   })
 *
 * A reader rebuilds it from its own pointer (`ConfigBinding`) plus the envelope it was handed, so a
 * leaf served for another config, team, version, epoch or pointer, or next to edited commitments,
 * fails its tag. The manifest is a leaf too (pointer `#manifest`), holding the sorted list of leaf
 * pointers: a reader with the content key refuses a blob that drops, adds or swaps a leaf. A slice
 * (leaf-keys.ts `SliceKeys`) never carries the manifest key; its holder checks that each of its own
 * leaves is present.
 *
 * Only v5 is read or written: a v4, v3 or v2 envelope is refused (clean break).
 */

import { fromBase64 } from './aes.js';
import { canonicalize } from './canonical.js';
import { cekMacKey } from './cek-companions.js';
import {
  blindPointer,
  commitField,
  commitmentsDigest,
  computeCommitments,
  deriveFieldCommitmentKey,
  derivePointerBlindingKey,
  type FieldCommitment,
  type FieldCommitments,
  generateFckSalt,
} from './commitments.js';
import { type ConfigContentKey, unwrapConfigKey, wrapConfigKey } from './config-key.js';
import { ENVELOPE_FIELDS, ENVELOPE_VERSION } from './constants.js';
import { ConfigEnvelopeTooNewError, ConfigIntegrityError } from './errors.js';
import { configDecrypt, configEncrypt } from './layers.js';
import {
  deriveLeafIdKey,
  deriveLeafKey,
  importLeafKey,
  joinLeaves,
  type Leaf,
  type LeafKeyBinding,
  leafId,
  MANIFEST_POINTER,
  type SliceKeys,
  splitLeaves,
} from './leaf-keys.js';
import type {
  ConfigBinding,
  ConfigEnvelope,
  ConfigSensitiveData,
  EncryptedConfigPayload,
  FullConfig,
} from './types.js';

/** The plaintext envelope's keys; everything else in a FullConfig is encrypted. */
const ENVELOPE_KEYS: ReadonlySet<string> = new Set<string>([
  ...ENVELOPE_FIELDS,
  'envelopeVersion',
  'commitments',
  'wrappedConfigKey',
  'configKeyVersion',
  'cekGeneration',
]);

const LEAF_AAD_DOMAIN = new TextEncoder().encode('rediacc-config-leaf-aad-v5\0');

/** A pointer/value pair, committed (or tombstoned) by its HMAC. */
interface CommitEntry {
  pointer: string;
  value: unknown;
}

/**
 * The envelope the server holds for the config being pushed, as this device last saw it: needed to
 * delete a committed path (a tombstone is the STORED commitment, recomputed under the stored salt)
 * and, when the stored content key differs from the one pushed (a content-key rotation), to hand the
 * server the key map.
 */
export interface PriorEnvelope {
  envelopeVersion: 5;
  /** The stored envelope's `commitments.fckSalt`. */
  fckSalt: string;
  /** The committed paths this push drops, each with the value the device saw (the proof input). */
  removed: CommitEntry[];
  /**
   * The content key the stored envelope was sealed under, when it differs from the one this push
   * uses (a content-key rotation). Omitted, the push's own content key is assumed.
   */
  configKey?: CryptoKey;
}

/**
 * Options for envelope construction.
 *
 * `fckSalt` may be reused across pushes or regenerated on each push (the default): a fresh salt
 * keeps the server from telling which values changed between versions.
 *
 * `commitEntries` are the `{pointer, value}` pairs to commit; the caller selects them with the
 * schema walker (packages/shared/src/config-schema/walker.ts::pathsToCommit).
 */
export interface SelectiveEncryptOptions {
  sdkEpoch: number;
  /** The store the config lives in: part of the AAD binding. */
  storeId: string;
  /** Reuse a prior salt, or omit to generate a fresh one. */
  fckSalt?: string;
  /** Pointers + values whose HMACs are stored in the envelope. */
  commitEntries: CommitEntry[];
  /** What the server holds now; omitted for a first push (nothing to delete). */
  prior?: PriorEnvelope;
  /**
   * The config's content key the push is sealed under: the key unwrapped from the pulled envelope,
   * or a fresh `generateConfigKey()` at version 1 for a config's first push.
   */
  configKey: ConfigContentKey;
}

/** The JSON a v5 blob holds. */
interface LeafBlob {
  v: 5;
  manifest: string;
  leaves: Record<string, string>;
}

function withDomain(domain: Uint8Array, body: Uint8Array): Uint8Array {
  const out = new Uint8Array(domain.length + body.length);
  out.set(domain, 0);
  out.set(body, domain.length);
  return out;
}

/** What every leaf AAD of one envelope shares (the leaf AAD adds the pointer). */
export interface LeafAadContext {
  binding: ConfigBinding;
  version: number;
  sdkEpoch: number;
  configKeyVersion: number;
  /** `commitmentsDigest` of the envelope's commitments. */
  commitmentsDigest: string;
}

/** The additional authenticated data of one leaf of an envelope v5 blob (see the header). */
export function leafAad(context: LeafAadContext, pointer: string): Uint8Array {
  return withDomain(
    LEAF_AAD_DOMAIN,
    canonicalize({
      v: ENVELOPE_VERSION,
      storeId: context.binding.storeId,
      configId: context.binding.configId,
      teamId: context.binding.teamId ?? null,
      version: context.version,
      sdkEpoch: context.sdkEpoch,
      configKeyVersion: context.configKeyVersion,
      commitments: context.commitmentsDigest,
      pointer,
    })
  );
}

const SAME_KEY_PROBE = new TextEncoder().encode('rediacc/same-key-probe/v1');

/**
 * Whether two keys hold the same bytes, compared by their HMAC over a fixed probe so neither key's
 * bytes are read: a non-extractable key answers through its HMAC companion (cek-companions.ts).
 */
async function sameKey(a: CryptoKey, b: CryptoKey): Promise<boolean> {
  if (a === b) return true;
  const [ma, mb] = await Promise.all([cekMacKey(a), cekMacKey(b)]);
  const [ra, rb] = await Promise.all([
    crypto.subtle.sign('HMAC', ma, SAME_KEY_PROBE),
    crypto.subtle.sign('HMAC', mb, SAME_KEY_PROBE),
  ]);
  const x = new Uint8Array(ra);
  const y = new Uint8Array(rb);
  return x.length === y.length && x.every((byte, i) => byte === y[i]);
}

/** The tombstones and, when the stored content key differs from the pushed one, the key map. */
async function priorBlocks(
  configId: string,
  pushRoot: CryptoKey,
  prior: PriorEnvelope,
  committed: CommitEntry[]
): Promise<Pick<FieldCommitments, 'removed' | 'migrated'>> {
  const out: Pick<FieldCommitments, 'removed' | 'migrated'> = {};
  const storedRoot = prior.configKey ?? pushRoot;
  const storedBlinding = await derivePointerBlindingKey(storedRoot, configId);

  if (prior.removed.length > 0) {
    const storedFck = await deriveFieldCommitmentKey(storedRoot, prior.fckSalt);
    const removed: Record<string, FieldCommitment> = {};
    for (const { pointer, value } of prior.removed) {
      removed[await blindPointer(storedBlinding, pointer)] = await commitField(
        storedFck,
        pointer,
        value
      );
    }
    out.removed = removed;
  }

  if (!(await sameKey(storedRoot, pushRoot))) {
    const pushBlinding = await derivePointerBlindingKey(pushRoot, configId);
    const migrated: Record<string, string> = {};
    for (const { pointer } of committed) {
      migrated[await blindPointer(storedBlinding, pointer)] = await blindPointer(
        pushBlinding,
        pointer
      );
    }
    out.migrated = migrated;
  }
  return out;
}

/** The plaintext envelope of `config`, sealed as envelope v5. */
function envelopeOf(
  config: FullConfig,
  sdkEpoch: number,
  commitments: FieldCommitments
): ConfigEnvelope {
  const envelope: ConfigEnvelope = {
    envelopeVersion: ENVELOPE_VERSION,
    id: config.id,
    version: config.version,
    sdkEpoch,
    commitments,
  };
  if (config.teamId) envelope.teamId = config.teamId;
  if (config.orgId) envelope.orgId = config.orgId;
  if (config.lastModified) envelope.lastModified = config.lastModified;
  return envelope;
}

/**
 * Every key that is not envelope rides in the blob. The projection (toFullConfig) is where the one
 * exclusion list applies; a second list here is how `policy` once never reached the executor.
 */
function blobSections(config: FullConfig): ConfigSensitiveData {
  const sensitive: ConfigSensitiveData = {};
  for (const [field, value] of Object.entries(config)) {
    if (ENVELOPE_KEYS.has(field)) continue;
    // Omit-if-undefined, never write an undefined-valued key: the sensitivity walker treats a present-but-undefined key as a committed pointer, so a config rebuilt from this object would commit a path the blob cannot back.
    if (value !== undefined) sensitive[field] = value;
  }
  return sensitive;
}

/** The leaf-key binding of a config at one content-key version. */
function leafBindingOf(binding: ConfigBinding, configKeyVersion: number): LeafKeyBinding {
  return {
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
    configKeyVersion,
  };
}

/** Seal one leaf value: SDK layer inside, leaf key outside, both under the leaf AAD. */
function sealLeaf(
  value: unknown,
  leafKey: CryptoKey,
  sdkDerived: CryptoKey,
  aad: Uint8Array
): Promise<string> {
  return configEncrypt(JSON.stringify(value), sdkDerived, leafKey, aad);
}

/** Open one sealed leaf; a leaf that does not open is a ConfigIntegrityError naming its pointer. */
async function openLeaf(
  sealed: string,
  leafKey: CryptoKey,
  sdkDerived: CryptoKey,
  aad: Uint8Array,
  pointer: string
): Promise<unknown> {
  let json: string;
  try {
    json = await configDecrypt(sealed, leafKey, sdkDerived, aad);
  } catch (error) {
    if (error instanceof ConfigIntegrityError) {
      throw new ConfigIntegrityError(
        `Config integrity check failed: leaf "${pointer}" does not open under its key and binding.`
      );
    }
    throw error;
  }
  return JSON.parse(json) as unknown;
}

/**
 * Encrypt a full config into an envelope v5 + per-leaf blob, sealed under `options.configKey` with
 * that key wrapped under `cek`.
 */
export async function selectiveEncrypt(
  config: FullConfig,
  sdkDerived: CryptoKey,
  cek: CryptoKey,
  options: SelectiveEncryptOptions
): Promise<EncryptedConfigPayload> {
  const configKey = options.configKey;
  const fckSalt = options.fckSalt ?? generateFckSalt();
  const fck = await deriveFieldCommitmentKey(configKey.key, fckSalt);
  const blindingKey = await derivePointerBlindingKey(configKey.key, config.id);
  const commitments = await computeCommitments(fck, fckSalt, options.commitEntries, blindingKey);
  const binding: ConfigBinding = {
    storeId: options.storeId,
    configId: config.id,
    teamId: config.teamId ?? null,
  };

  const envelope = envelopeOf(config, options.sdkEpoch, commitments);
  envelope.configKeyVersion = configKey.version;
  envelope.cekGeneration = configKey.cekGeneration;
  envelope.wrappedConfigKey = await wrapConfigKey(configKey.key, cek, {
    ...binding,
    configKeyVersion: configKey.version,
    cekGeneration: configKey.cekGeneration,
  });

  const encryptedBlob = await sealLeafBlob(blobSections(config), {
    configKey: configKey.key,
    sdkDerived,
    context: {
      binding,
      version: envelope.version,
      sdkEpoch: envelope.sdkEpoch,
      configKeyVersion: configKey.version,
      commitmentsDigest: await commitmentsDigest(commitments),
    },
  });

  // The push-only blocks go on AFTER the digest: they are not commitment state, and the server drops them.
  if (options.prior) {
    Object.assign(
      commitments,
      await priorBlocks(config.id, configKey.key, options.prior, options.commitEntries)
    );
  }

  return { envelope, encryptedBlob };
}

/** Seal sections as a v5 leaf blob under the content key (see the header). */
async function sealLeafBlob(
  sections: ConfigSensitiveData,
  params: { configKey: CryptoKey; sdkDerived: CryptoKey; context: LeafAadContext }
): Promise<string> {
  const { configKey, sdkDerived, context } = params;
  const keyBinding = leafBindingOf(context.binding, context.configKeyVersion);
  const idKey = await deriveLeafIdKey(configKey, context.binding.configId);
  const leaves: Record<string, string> = {};
  const pointers: string[] = [];
  for (const leaf of splitLeaves(sections)) {
    const key = await deriveLeafKey(configKey, keyBinding, leaf.pointer);
    leaves[await leafId(idKey, leaf.pointer)] = await sealLeaf(
      leaf.value,
      key,
      sdkDerived,
      leafAad(context, leaf.pointer)
    );
    pointers.push(leaf.pointer);
  }
  const manifestKey = await deriveLeafKey(configKey, keyBinding, MANIFEST_POINTER);
  const manifest = await sealLeaf(
    pointers,
    manifestKey,
    sdkDerived,
    leafAad(context, MANIFEST_POINTER)
  );
  const blob: LeafBlob = { v: ENVELOPE_VERSION, manifest, leaves };
  return JSON.stringify(blob);
}

/** Parse a v5 blob, or a ConfigIntegrityError when it is not one. */
function parseLeafBlob(encryptedBlob: string): LeafBlob {
  let raw: unknown;
  try {
    raw = JSON.parse(encryptedBlob) as unknown;
  } catch {
    throw new ConfigIntegrityError(
      'Config integrity check failed: the blob is not a v5 leaf blob.'
    );
  }
  const blob = raw as Partial<LeafBlob> | null;
  const leaves = blob?.leaves;
  if (
    !blob ||
    blob.v !== ENVELOPE_VERSION ||
    typeof blob.manifest !== 'string' ||
    !leaves ||
    typeof leaves !== 'object' ||
    Array.isArray(leaves) ||
    Object.values(leaves).some((value) => typeof value !== 'string')
  ) {
    throw new ConfigIntegrityError(
      'Config integrity check failed: the blob is not a v5 leaf blob.'
    );
  }
  return { v: ENVELOPE_VERSION, manifest: blob.manifest, leaves: leaves as Record<string, string> };
}

function mergeDecrypted(
  payload: EncryptedConfigPayload,
  sensitive: ConfigSensitiveData,
  binding: ConfigBinding
): FullConfig {
  return {
    ...payload.envelope,
    ...sensitive,
    // The id is the one the reader asked for (and the one every leaf AAD proved).
    id: binding.configId,
  };
}

/** The v5 key fields of an envelope, or a ConfigIntegrityError when one is missing or malformed. */
function keyFields(envelope: ConfigEnvelope): {
  wrappedConfigKey: string;
  configKeyVersion: number;
  cekGeneration: number;
} {
  const { wrappedConfigKey, configKeyVersion, cekGeneration } = envelope;
  if (
    typeof wrappedConfigKey !== 'string' ||
    wrappedConfigKey.length === 0 ||
    !Number.isInteger(configKeyVersion) ||
    !Number.isInteger(cekGeneration)
  ) {
    throw new ConfigIntegrityError(
      `Config integrity check failed: an envelope v${ENVELOPE_VERSION} must carry wrappedConfigKey, configKeyVersion and cekGeneration.`
    );
  }
  return {
    wrappedConfigKey,
    configKeyVersion: configKeyVersion as number,
    cekGeneration: cekGeneration as number,
  };
}

/** Refuse any envelope but v5: a newer one names an upgrade, an older one the clean break. */
function assertV5(payload: EncryptedConfigPayload): void {
  const version = payload.envelope.envelopeVersion as unknown;
  if (version === ENVELOPE_VERSION) return;
  if (typeof version === 'number' && version > ENVELOPE_VERSION) {
    throw new ConfigEnvelopeTooNewError(version);
  }
  throw new UnsupportedEnvelopeVersionError(version);
}

/**
 * An envelope older than v5 (or no version at all). The clean break of Design E5: no client opens
 * one, and the config is re-enrolled from a device that still holds it in plaintext.
 */
export class UnsupportedEnvelopeVersionError extends Error {
  constructor(readonly envelopeVersion: unknown) {
    super(
      `Unsupported envelope version: ${String(envelopeVersion)}. This client reads envelope v${ENVELOPE_VERSION} only; re-enroll the config from a device that holds it.`
    );
    this.name = 'UnsupportedEnvelopeVersionError';
  }
}

/** The leaf AAD context of a pulled payload, as the reader rebuilds it from its own binding. */
async function contextOf(
  payload: EncryptedConfigPayload,
  binding: ConfigBinding
): Promise<LeafAadContext> {
  const { configKeyVersion } = keyFields(payload.envelope);
  return {
    binding,
    version: payload.envelope.version,
    sdkEpoch: payload.envelope.sdkEpoch,
    configKeyVersion,
    commitmentsDigest: await commitmentsDigest(payload.envelope.commitments),
  };
}

/**
 * Unwrap a v5 envelope's content key with the CEK, bound to the reader's own pointer.
 *
 * @throws ConfigIntegrityError when the envelope is not v5-shaped or the wrap does not open.
 */
export function unwrapEnvelopeConfigKey(
  envelope: ConfigEnvelope,
  cek: CryptoKey,
  binding: ConfigBinding
): Promise<CryptoKey> {
  const fields = keyFields(envelope);
  return unwrapConfigKey(fields.wrappedConfigKey, cek, {
    storeId: binding.storeId,
    configId: binding.configId,
    teamId: binding.teamId ?? null,
    configKeyVersion: fields.configKeyVersion,
    cekGeneration: fields.cekGeneration,
  });
}

/**
 * Open an envelope v5 payload with the config's content key alone: every leaf, checked against the
 * manifest. The reader that holds one config's key and not the CEK (an agent grant) uses it too.
 *
 * @throws ConfigIntegrityError when a leaf or the manifest is not the one sealed for `binding`, this
 *   envelope and this content key, or the blob's leaves are not exactly the manifest's.
 */
export async function selectiveDecryptWithConfigKey(
  payload: EncryptedConfigPayload,
  configKey: CryptoKey,
  sdkDerived: CryptoKey,
  binding: ConfigBinding
): Promise<FullConfig> {
  assertV5(payload);
  const context = await contextOf(payload, binding);
  const blob = parseLeafBlob(payload.encryptedBlob);
  const keyBinding = leafBindingOf(binding, context.configKeyVersion);
  const manifestKey = await deriveLeafKey(configKey, keyBinding, MANIFEST_POINTER);
  const manifest = await openLeaf(
    blob.manifest,
    manifestKey,
    sdkDerived,
    leafAad(context, MANIFEST_POINTER),
    MANIFEST_POINTER
  );
  if (!Array.isArray(manifest) || manifest.some((pointer) => typeof pointer !== 'string')) {
    throw new ConfigIntegrityError(
      'Config integrity check failed: the leaf manifest is malformed.'
    );
  }
  const pointers = manifest as string[];
  const idKey = await deriveLeafIdKey(configKey, binding.configId);
  if (pointers.length !== Object.keys(blob.leaves).length) {
    throw new ConfigIntegrityError(
      'Config integrity check failed: the blob carries other leaves than its manifest lists.'
    );
  }
  const leaves: Leaf[] = [];
  for (const pointer of pointers) {
    const sealed = blob.leaves[await leafId(idKey, pointer)];
    if (sealed === undefined) {
      throw new ConfigIntegrityError(
        `Config integrity check failed: leaf "${pointer}" is listed but not carried.`
      );
    }
    const key = await deriveLeafKey(configKey, keyBinding, pointer);
    leaves.push({
      pointer,
      value: await openLeaf(sealed, key, sdkDerived, leafAad(context, pointer), pointer),
    });
  }
  return mergeDecrypted(payload, joinLeaves(leaves), binding);
}

/**
 * Decrypt an encrypted config payload back into a full config: the content key is unwrapped with
 * `cek` under the reader's own `binding`, then every leaf opens under its leaf key.
 *
 * @throws ConfigIntegrityError when the content-key wrap or any leaf is not the one sealed for
 *   `binding` and this envelope. UnsupportedEnvelopeVersionError for an envelope older than v5,
 *   ConfigEnvelopeTooNewError for a newer one.
 */
export async function selectiveDecrypt(
  payload: EncryptedConfigPayload,
  cek: CryptoKey,
  sdkDerived: CryptoKey,
  binding: ConfigBinding
): Promise<FullConfig> {
  assertV5(payload);
  const configKey = await unwrapEnvelopeConfigKey(payload.envelope, cek, binding);
  return selectiveDecryptWithConfigKey(payload, configKey, sdkDerived, binding);
}

/** A slice that does not fit the payload it is asked to open. */
export class SliceMismatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SliceMismatchError';
  }
}

/**
 * Open the leaves a slice carries, and only those: the sections they rebuild, with the envelope
 * beside them. A slice for another config or team, or cut under another content-key version (the
 * key rotated since), is a SliceMismatchError; a leaf the slice names and the blob does not carry,
 * or one that does not open under its slice key, is a ConfigIntegrityError.
 */
export async function selectiveDecryptSlice(
  payload: EncryptedConfigPayload,
  slice: SliceKeys,
  sdkDerived: CryptoKey,
  binding: ConfigBinding
): Promise<FullConfig> {
  assertV5(payload);
  if (
    slice.storeId !== binding.storeId ||
    slice.configId !== binding.configId ||
    (slice.teamId ?? null) !== (binding.teamId ?? null)
  ) {
    throw new SliceMismatchError('The slice was cut for another config than the one it opens.');
  }
  const context = await contextOf(payload, binding);
  if (slice.configKeyVersion !== context.configKeyVersion) {
    throw new SliceMismatchError(
      `The slice was cut under content-key version ${slice.configKeyVersion}; the config is at ${context.configKeyVersion}. Cut a new slice.`
    );
  }
  const blob = parseLeafBlob(payload.encryptedBlob);
  const leaves: Leaf[] = [];
  for (const entry of slice.leaves) {
    const sealed = blob.leaves[entry.id];
    if (sealed === undefined) {
      throw new ConfigIntegrityError(
        `Config integrity check failed: leaf "${entry.pointer}" of the slice is not carried.`
      );
    }
    const key = await importLeafKey(fromBase64(entry.key));
    leaves.push({
      pointer: entry.pointer,
      value: await openLeaf(
        sealed,
        key,
        sdkDerived,
        leafAad(context, entry.pointer),
        entry.pointer
      ),
    });
  }
  return mergeDecrypted(payload, joinLeaves(leaves), binding);
}
