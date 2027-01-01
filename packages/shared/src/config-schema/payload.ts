/**
 * Config push/pull payload composition.
 *
 * The bridge between the config DOCUMENT (this package) and the config CRYPTO
 * (packages/shared/src/config-crypto): it turns an `RdcConfig` into the v5
 * envelope the account server accepts, and turns a decrypted v5 envelope back
 * into an `RdcConfig`.
 *
 * It lives here, not in config-crypto, to keep the layering one-directional:
 * config-crypto stays a generic crypto library that knows nothing about the
 * Rediacc config shape, while this module knows both.
 *
 * Three callers must produce byte-identical payloads or pushes will fail the
 * server-side precondition check: the CLI (`adapters/remote-config-adapter.ts`),
 * the web console config editor, and the CEK rotation flow. That is the whole
 * reason this composition is factored out instead of written three times.
 */

import type {
  ConfigBinding,
  ConfigContentKey,
  EncryptedConfigPayload,
  FullConfig,
  PriorEnvelope,
} from '../config-crypto/index.js';
import {
  ENVELOPE_VERSION,
  generateConfigKey,
  selectiveDecrypt,
  selectiveEncrypt,
  splitLeaves,
  unwrapConfigKey,
} from '../config-crypto/index.js';
import { omitKey } from '../utils/omit-key.js';
import { type RdcConfig, RdcConfigSchema } from './schemas.js';
import { DEVICE_LOCAL_POINTERS } from './sensitivity.js';
import { getByPointer, pathsToCommit } from './walker.js';

/** Pointer/value pairs whose HMACs are committed in the envelope. */
export interface CommitEntry {
  pointer: string;
  value: unknown;
}

/**
 * The commitment set for a config: every sensitive, committable leaf the
 * sensitivity registry knows about, paired with its current value.
 *
 * The server enforces preconditions against these, so the pointer set must be
 * derived from the schema (never hand-listed by a caller).
 */
export function buildCommitEntries(config: RdcConfig): CommitEntry[] {
  return pathsToCommit(config).map((pointer) => ({
    pointer,
    value: getByPointer(config, pointer),
  }));
}

/** Envelope keys: the plaintext half of a `FullConfig`, never part of the synced document's blob. */
const ENVELOPE_KEYS: ReadonlySet<string> = new Set([
  'envelopeVersion',
  'id',
  'version',
  'sdkEpoch',
  'teamId',
  'orgId',
  'lastModified',
  'commitments',
  'wrappedConfigKey',
  'configKeyVersion',
  'cekGeneration',
]);

/**
 * Document roots whose children ride one level up in the blob: `resources.machines` travels as
 * `machines`, `credentials.ssh` as `ssh`. That is the wire encoding every blob uses; it
 * is structural (every child is hoisted, none is chosen), so it decides WHERE a key travels, never
 * WHETHER it does.
 */
const HOISTED_ROOTS = ['resources', 'credentials'] as const;
type HoistedRoot = (typeof HOISTED_ROOTS)[number];

/** Child keys the schema declares under a hoisted root, unwrapping `.optional()`. */
function schemaChildKeys(root: HoistedRoot): ReadonlySet<string> {
  let schema = (RdcConfigSchema.shape as Record<string, unknown>)[root] as {
    unwrap?: () => unknown;
    shape?: Record<string, unknown>;
  };
  while (schema.unwrap && !schema.shape) schema = schema.unwrap() as typeof schema;
  return new Set(Object.keys(schema.shape ?? {}));
}

const HOISTED_CHILDREN: Record<HoistedRoot, ReadonlySet<string>> = {
  resources: schemaChildKeys('resources'),
  credentials: schemaChildKeys('credentials'),
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Remove the value at a one- or two-segment pointer, cloning the parent it edits. */
function omitPointer(doc: Record<string, unknown>, pointer: string): void {
  const segments = pointer.split('/').slice(1);
  const root = segments[0];
  if (segments.length === 1) {
    delete doc[root];
    return;
  }
  const child = segments[1];
  const parent = doc[root];
  if (!isPlainObject(parent) || !(child in parent)) return;
  const rest = { ...parent };
  delete rest[child];
  doc[root] = rest;
}

/**
 * The synced half of a config: the whole document minus DEVICE_LOCAL_POINTERS (sensitivity.ts), the
 * one exclusion list. Everything else travels, `state` and keys this CLI does not know included.
 * Undefined-valued keys are dropped (spread-if-present): the walker keys off property EXISTENCE, so
 * an explicit-undefined key would commit a pointer the blob cannot back.
 */
export function syncedDocument(config: RdcConfig): Record<string, unknown> {
  const doc: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(config as Record<string, unknown>)) {
    if (value !== undefined) doc[key] = value;
  }
  for (const pointer of DEVICE_LOCAL_POINTERS) omitPointer(doc, pointer);
  return doc;
}

/**
 * The two stored forms of the AI provider profiles. In the document they stand at `/ai/providers` in both. The
 * older form seals them all in the one leaf `/ai/providers`. The present one has a section with one leaf per
 * provider, so a reader can be given one provider's key without the others, and `/ai/providers` stays as an empty
 * record: a build that does not know the section parses the config and shows no providers. Both are read, and a
 * config of the older form gets the present one when it is next written.
 */
const AI_PROVIDERS_SECTION = 'aiProviders';
const AI_PROVIDERS_LEAF = '/ai/providers';
const isOwnProviderLeaf = (pointer: string): boolean =>
  pointer.startsWith(`/${AI_PROVIDERS_SECTION}/`);

const entriesOf = (value: unknown): number =>
  isPlainObject(value) ? Object.keys(value).length : 0;

/**
 * The synced document with its `ai` root as blob sections. A document has no `aiProviders` of its own: one that a
 * build without this form left there (normalize.ts) is not written, so a deleted provider does not come back.
 */
function encodeAi(synced: Record<string, unknown>): Record<string, unknown> {
  const { ai, ...others } = omitKey(synced, AI_PROVIDERS_SECTION) as Record<string, unknown>;
  if (ai === undefined) return others;
  if (!isPlainObject(ai) || entriesOf(ai.providers) === 0) return { ...others, ai };
  return { ...others, ai: { ...ai, providers: {} }, [AI_PROVIDERS_SECTION]: ai.providers };
}

/** The document's `ai` root from either stored form. */
function decodeAi(ai: unknown, providers: unknown): Record<string, unknown> {
  if (!isPlainObject(providers)) return ai === undefined ? {} : { ai };
  const root = isPlainObject(ai) ? ai : {};
  const together = isPlainObject(root.providers) ? root.providers : {};
  return { ai: { ...root, providers: { ...providers, ...together } } };
}

/**
 * How a stored blob holds its AI providers: `each` as a leaf of its own (or none at all), all `together`, or
 * `mixed`, when a build without the present form wrote its own beside them. The document then holds the providers of
 * both, and for a name in both the one of the leaf that holds them together, the last one written.
 */
export type AiStoredForm = 'each' | 'together' | 'mixed';

export function aiStoredFormOf(decrypted: FullConfig): AiStoredForm {
  const together = isPlainObject(decrypted.ai) ? entriesOf(decrypted.ai.providers) : 0;
  if (together === 0) return 'each';
  return entriesOf(decrypted[AI_PROVIDERS_SECTION]) === 0 ? 'together' : 'mixed';
}

/** The leaves a stored blob holds, from its decrypted sections: what is there, not what the document implies. */
export function storedLeavesOf(decrypted: FullConfig): string[] {
  const sections = Object.entries(decrypted).filter(([key]) => !ENVELOPE_KEYS.has(key));
  return splitLeaves(Object.fromEntries(sections)).map(({ pointer }) => pointer);
}

/** A leaf the opened document implies and the stored blob does not hold in any form this build knows. */
export class UnknownStoredFormError extends Error {
  constructor(readonly pointer: string) {
    super(
      `The config stores "${pointer}" in a form this version does not know. Update rdc, or reload the page, and try again.`
    );
    this.name = 'UnknownStoredFormError';
  }
}

/**
 * The leaves to cut keys for: `wanted`, named by this build's own form, as the blob really holds them (`stored`,
 * {@link storedLeavesOf}). Only the AI providers have two forms; any other leaf that is not there is refused.
 */
export function leavesAsStored(wanted: readonly string[], stored: readonly string[]): string[] {
  const held = new Set(stored);
  const found = wanted.flatMap((pointer) => {
    if (pointer === AI_PROVIDERS_LEAF && stored.some(isOwnProviderLeaf)) {
      return stored.filter((leaf) => leaf === pointer || isOwnProviderLeaf(leaf));
    }
    if (held.has(pointer)) return [pointer];
    if (isOwnProviderLeaf(pointer) && held.has(AI_PROVIDERS_LEAF)) return [AI_PROVIDERS_LEAF];
    throw new UnknownStoredFormError(pointer);
  });
  return [...new Set(found)];
}

/** The blob half of the wire encoding: the synced document, hoisted roots flattened one level. */
function encodeBlobSections(synced: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const put = (key: string, value: unknown) => {
    if (value === undefined) return;
    // Two document paths landing on one wire key would silently overwrite each other.
    if (key in out || ENVELOPE_KEYS.has(key)) {
      throw new Error(`Config wire encoding: "${key}" would be carried twice`);
    }
    out[key] = value;
  };
  for (const [key, value] of Object.entries(encodeAi(synced))) {
    if (key === 'id') continue; // the envelope carries it
    if ((HOISTED_ROOTS as readonly string[]).includes(key) && isPlainObject(value)) {
      for (const [child, childValue] of Object.entries(value)) put(child, childValue);
    } else {
      put(key, value);
    }
  }
  return out;
}

/**
 * Project an `RdcConfig` into the `FullConfig` shape the crypto layer encrypts: the envelope plus
 * `syncedDocument(config)` in the wire encoding. There is no per-section list here; a new schema key
 * syncs by default, and only DEVICE_LOCAL_POINTERS stay home.
 *
 * `version` is the version being WRITTEN (that is, current + 1). The caller owns
 * the increment because only it knows the version it pulled.
 */
export function toFullConfig(
  config: RdcConfig,
  params: { version: number; sdkEpoch: number; teamId?: string }
): FullConfig {
  return {
    envelopeVersion: ENVELOPE_VERSION,
    id: config.id,
    version: params.version,
    sdkEpoch: params.sdkEpoch,
    ...(params.teamId ? { teamId: params.teamId } : {}),
    // Commitments are recomputed inside selectiveEncrypt from commitEntries;
    // this placeholder keeps the type total.
    commitments: { alg: 'HMAC-SHA256', fckSalt: '', fields: {} },
    ...encodeBlobSections(syncedDocument(config)),
  };
}

/**
 * Inverse of `toFullConfig`: rebuild the config document from a decrypted envelope. A blob key the
 * schema declares under a hoisted root goes back under it; every other key is a top-level section.
 * The two core resource families come back as `{}` when absent, and `encryption` as a plaintext
 * placeholder the device overlay replaces (it is device-local).
 *
 * Spread-if-present throughout: only keys the blob carries are written, so the rebuilt document
 * commits exactly the pointer set the pushed one did.
 */
export function fromFullConfig(decrypted: FullConfig): RdcConfig {
  const resources: Record<string, unknown> = { machines: {}, repositories: {} };
  const credentials: Record<string, unknown> = {};
  const doc: Record<string, unknown> = {
    schemaVersion: 3,
    id: decrypted.id,
    version: decrypted.version,
  };
  const { ai, [AI_PROVIDERS_SECTION]: aiProviders, ...others } = decrypted;
  const sections = { ...others, ...decodeAi(ai, aiProviders) };
  for (const [key, value] of Object.entries(sections)) {
    if (ENVELOPE_KEYS.has(key) || value === undefined) continue;
    if (HOISTED_CHILDREN.resources.has(key)) resources[key] = value;
    else if (HOISTED_CHILDREN.credentials.has(key)) credentials[key] = value;
    else doc[key] = value;
  }
  doc.resources = resources;
  if (Object.keys(credentials).length > 0) doc.credentials = credentials;
  doc.encryption = { mode: 'plaintext' };
  return doc as RdcConfig;
}

/**
 * The committed paths `base` holds that `next` no longer does, each with the value `base` holds:
 * the deletions a push must prove with tombstones (commitments.ts). Both documents are compared in
 * their JSON form, the form the commitments are computed over.
 */
export function removedCommitEntries(base: RdcConfig, next: RdcConfig): CommitEntry[] {
  const baseDoc = JSON.parse(JSON.stringify(base)) as RdcConfig;
  const kept = new Set(pathsToCommit(JSON.parse(JSON.stringify(next))));
  return pathsToCommit(baseDoc)
    .filter((pointer) => !kept.has(pointer))
    .map((pointer) => ({ pointer, value: getByPointer(baseDoc, pointer) }));
}

/** A stored envelope's content-key wrap: the three fields the envelope carries. */
export interface StoredConfigKeyWrap {
  wrappedConfigKey: string;
  configKeyVersion: number;
  cekGeneration: number;
}

/**
 * The content-key wrap of an envelope, when it is a v5 one carrying all three fields; undefined for
 * any other envelope. Clients record it from a pull or a push answer and hand it back as
 * `PushPrior.configKey`.
 */
export function envelopeConfigKeyWrap(envelope: {
  envelopeVersion: number;
  wrappedConfigKey?: unknown;
  configKeyVersion?: unknown;
  cekGeneration?: unknown;
}): StoredConfigKeyWrap | undefined {
  const { envelopeVersion, wrappedConfigKey, configKeyVersion, cekGeneration } = envelope;
  if (
    envelopeVersion !== ENVELOPE_VERSION ||
    typeof wrappedConfigKey !== 'string' ||
    wrappedConfigKey.length === 0 ||
    typeof configKeyVersion !== 'number' ||
    !Number.isInteger(configKeyVersion) ||
    typeof cekGeneration !== 'number' ||
    !Number.isInteger(cekGeneration)
  ) {
    return undefined;
  }
  return { wrappedConfigKey, configKeyVersion, cekGeneration };
}

/**
 * The envelope the server stores for the config being pushed, as the pushing device last pulled it,
 * plus the document it pulled. A push built from it proves every deletion (a tombstone per committed
 * path `base` held and the pushed document drops) and reuses the store's content key. Without it a push can only add and change values: the server refuses a push
 * that drops a committed path.
 */
export interface PushPrior {
  envelopeVersion: PriorEnvelope['envelopeVersion'];
  /** The stored envelope's `commitments.fckSalt`. */
  fckSalt: string;
  /** The document as pulled at the version this push replaces; omit when nothing is deleted. */
  base?: RdcConfig;
  /** The stored envelope's content-key wrap; required. */
  configKey?: StoredConfigKeyWrap;
  /** The leaves the stored blob holds ({@link storedLeavesOf}): what a slice of it is cut by. No part of a push. */
  leaves?: readonly string[];
  /** How the stored blob holds its AI providers ({@link aiStoredFormOf}). No part of a push. */
  aiForm?: AiStoredForm;
}

/**
 * A push of a config document that carries a `policy` field. Only a remote config is ever pushed,
 * and a remote config's policy is its own record (PUT /configs/:id/policy,
 * PLAN-rmcp-policy-record.md Design 1): the server cannot see a policy inside the blob, so the
 * builder every client pushes through refuses to seal one.
 */
export class ConfigPolicyFieldError extends Error {
  constructor() {
    super(
      'A remote config carries no policy field: its policy is the separate policy record (the Permissions page, PUT /configs/:id/policy). Remove the policy field from the config and push again.'
    );
    this.name = 'ConfigPolicyFieldError';
  }
}

/**
 * The content key a push is sealed under: the explicit one, else the prior envelope's, unwrapped
 * with `cek` under this config's binding, else a fresh key at version 1 (a config's first push).
 * The key is always rewrapped under `cekGeneration`, the generation `cek` belongs to.
 */
async function resolveConfigKey(
  configId: string,
  params: {
    cek: CryptoKey;
    storeId: string;
    teamId?: string;
    cekGeneration: number;
    prior?: PushPrior;
    configKey?: ConfigContentKey;
  }
): Promise<ConfigContentKey> {
  const { cekGeneration } = params;
  if (params.configKey) {
    return { key: params.configKey.key, version: params.configKey.version, cekGeneration };
  }
  const prior = params.prior;
  if (prior?.envelopeVersion === ENVELOPE_VERSION) {
    if (!prior.configKey) {
      throw new Error(
        `The stored envelope of config "${configId}" is v${ENVELOPE_VERSION}, but the push prior carries no content-key wrap: pull the config again before pushing.`
      );
    }
    const key = await unwrapConfigKey(prior.configKey.wrappedConfigKey, params.cek, {
      storeId: params.storeId,
      configId,
      teamId: params.teamId ?? null,
      configKeyVersion: prior.configKey.configKeyVersion,
      cekGeneration: prior.configKey.cekGeneration,
    });
    return { key, version: prior.configKey.configKeyVersion, cekGeneration };
  }
  return { key: await generateConfigKey(), version: 1, cekGeneration };
}

/**
 * Compose the encrypted payload for a config push: commitments from the schema
 * walker, envelope v5 from the document, leaf ciphertexts from the crypto layer under the
 * config's content key (see `resolveConfigKey`). Refuses a document carrying
 * `policy` (ConfigPolicyFieldError), an archived version aside.
 */
export async function buildConfigPushPayload(
  config: RdcConfig,
  params: {
    /** Version being written (the pulled version plus one). */
    version: number;
    sdkEpoch: number;
    sdkDerived: CryptoKey;
    cek: CryptoKey;
    /** The store's CEK generation `cek` belongs to: the content key is wrapped under it. */
    cekGeneration: number;
    /** The store the config lives in (bound into the AAD). */
    storeId: string;
    /** The config's team; absent for the org-level config. Bound into the AAD. */
    teamId?: string;
    /** Reuse a prior field-commitment salt, or omit for a fresh one. */
    fckSalt?: string;
    /** What the server holds now (see PushPrior); omit for a first push. */
    prior?: PushPrior;
    /** The content key to seal under, overriding the prior's (a CEK rotation keeps the pulled one). */
    configKey?: ConfigContentKey;
    /**
     * A version of the history that a key change seals again: one from before the policy record may hold a `policy`
     * field, and dropping it would change the version. Nothing takes rules from there, and saving such a version as the
     * current one is refused as ever.
     */
    archived?: boolean;
  }
): Promise<EncryptedConfigPayload> {
  if (!params.archived && (config as { policy?: unknown }).policy !== undefined) {
    throw new ConfigPolicyFieldError();
  }
  // The blob is JSON, so the commitments are computed over the JSON form too: an explicit-undefined key anywhere (a `knownHosts: undefined` in a rebuilt ssh pair) would otherwise commit a pointer the blob cannot carry, and the next push built from a pulled copy would drop it (anti-downgrade).
  const doc = JSON.parse(JSON.stringify(config)) as RdcConfig;
  const fullConfig = toFullConfig(doc, {
    version: params.version,
    sdkEpoch: params.sdkEpoch,
    teamId: params.teamId,
  });
  const configKey = await resolveConfigKey(doc.id, params);

  const prior = params.prior;
  return selectiveEncrypt(fullConfig, params.sdkDerived, params.cek, {
    sdkEpoch: params.sdkEpoch,
    storeId: params.storeId,
    fckSalt: params.fckSalt,
    commitEntries: buildCommitEntries(doc),
    configKey,
    ...(prior
      ? {
          prior: {
            envelopeVersion: prior.envelopeVersion,
            fckSalt: prior.fckSalt,
            removed: prior.base ? removedCommitEntries(prior.base, doc) : [],
          },
        }
      : {}),
  });
}

/**
 * Inverse of `buildConfigPushPayload`: decrypt a pulled envelope. `fromFullConfig` turns the result
 * back into a document; the device-local pointers (DEVICE_LOCAL_POINTERS) are absent, because they
 * never left the pushing device. `binding` is what the READER expects (its own pointer, never the
 * pull response): every leaf opens only under it. Refuses any envelope version but 5.
 */
export function decryptConfigPullPayload(
  payload: EncryptedConfigPayload,
  keys: { cek: CryptoKey; sdkDerived: CryptoKey; binding: ConfigBinding }
): Promise<FullConfig> {
  return selectiveDecrypt(payload, keys.cek, keys.sdkDerived, keys.binding);
}
