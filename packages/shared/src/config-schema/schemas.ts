/**
 * Rediacc CLI config schema (v3).
 *
 * Zod is the single source of truth for structure and validation. Sensitivity
 * annotations live in sensitivity.ts as a declarative registry keyed by JSON
 * Pointer template; the two must be kept in sync manually (CI gate
 * `check:ci-schema-coverage`).
 *
 * v3 splits the document into a SPEC half (declared intent — machines,
 * datastores, repositories-as-families, clusters, providers, strategies) and a
 * STATE half (`state`, runtime observations that must not bump the version
 * counter or push to a remote store). Repositories are keyed by name into
 * families of structural tags; per-field encryption-at-rest replaces the v2
 * compound `/resources` blob (see services/config/resource-state.ts and
 * adapters/config-field-crypto.ts).
 */

import { z } from 'zod';
import { AiConfigSchema } from '../ai/profile.js';
import { ValidationError } from '../errors/index.js';
import { PolicyDocumentSchema } from '../policy/schema.js';
import { AccessSchema } from './access.js';
import {
  BACKUP_STORE_ID_PATTERN,
  BackupDestinationSchema,
  BackupStrategyConfigSchema,
} from './backup-schema.js';
import { ClusterConfigSchema, ClusterKvmSchema, ClusterPoolSchema } from './cluster-schema.js';
import { LeftCopiesSchema } from './left-copies.js';
import { PreviewOverlaySchema } from './preview-schema.js';
import {
  absolutePath,
  datastoreRef,
  domain,
  ipOrHostname,
  ipVersion,
  port,
  resourceName,
  TagName,
  uuid,
} from './primitives.js';
import { SecretEntrySchema, SecretsRecordSchema } from './secrets-schema.js';
import type { AcmeCertCache, RdcState, ReflogEntry, RepoRuntimeState } from './state-schema.js';
import { StateSchema } from './state-schema.js';

// =============================================================================
// Encrypted-field blob (per-field encryption-at-rest)
// =============================================================================

/**
 * A single AES-GCM ciphertext, one entry per concrete leaf pointer.
 *
 * - `v: 2` (PLAN-config-sealed-local.md D2): `data` is base64(iv + ciphertext + tag) under the
 *   config's field key, with `pointer|keyringId` as additional authenticated data (`keyringId` is empty, so `pointer|`, in a mode without the keyring key such as
 *   master-password), so a blob moved to another field or sealed under another key fails to open.
 * - No `v` (legacy): `data` is base64(salt + iv + ciphertext + tag) from
 *   `nodeCryptoProvider.encrypt`, a per-blob PBKDF2 at the legacy iteration count. Read-only: the
 *   next write re-seals it as v2.
 */
const EncryptedBlobSchema = z.object({
  v: z.literal(2).optional(),
  data: z.string().min(1),
});

// =============================================================================
// Cloud provider sub-schemas
// =============================================================================

const ProviderSSHKeyConfigSchema = z.object({
  attr: z.string(),
  format: z.enum(['inline_list', 'resource_id']),
  keyResource: z.string().optional(),
});

const CloudProviderConfigSchema = z.object({
  provider: z.string().optional(),
  source: z.string().optional(),
  apiToken: z.string(),
  region: z.string().optional(),
  instanceType: z.string().optional(),
  image: z.string().optional(),
  sshUser: z.string().optional(),
  version: z.string().optional(),
  tokenAttr: z.string().optional(),
  resource: z.string().optional(),
  labelAttr: z.string().optional(),
  regionAttr: z.string().optional(),
  sizeAttr: z.string().optional(),
  imageAttr: z.string().optional(),
  ipv4Output: z.string().optional(),
  ipv6Output: z.string().optional(),
  sshKey: ProviderSSHKeyConfigSchema.optional(),
});

// =============================================================================
// Repository (families of structural tags) + per-repo secrets
// =============================================================================

/** The origin of a restored or uploaded repository. */
export const RestoredSchema = z.object({
  /** The GUID of the repository it is a copy of. */
  from: z.string(),
  at: z.string(),
  /** The backup it was restored from; absent for a copy of an image. */
  snapshot: z.string().optional(),
  /**
   * The lineage that backup lies in. The first listings of the new repository can be sealed to its key. It is not always
   * that of `from`: an app that was restored itself has its earlier backups with those of the app it came from.
   */
  lineage: z.string().optional(),
});

/** The public key of a repository, with or without a comment: one line, since a second one would be a line of its own in authorized_keys. */
const repoPublicKeyLine = z.string().regex(/^[^\r\n]*[\r\n]*$/, 'sshPublicKey must be one line');

/**
 * On-disk repository record — one per structural tag. Runtime status
 * (networkId, pushState, branching refs) has moved to `state.repos`; this
 * record is the operator's declared intent only.
 */
const RepoRecordSchema = z.object({
  repositoryGuid: uuid,
  credential: z.string().optional(),
  grandGuid: z.string().optional(),
  parentGuid: z.string().optional(),
  // The repository an uploaded image was copied from. Written by `backup upload`, gone with the first licence (services/account/restored-copy.ts).
  restoredFrom: z.string().optional(),
  // Where the repository came from when it was restored or uploaded. It stays for good: nothing about licences reads or deletes it.
  restored: RestoredSchema.optional(),
  // A person's word on what a repository carrying another lineage is (`repo policy set --lineage`). Never an agent's: `fork` lets agents change it like any fork (policy/repo-lineage.ts).
  lineage: z.enum(['original', 'fork']).optional(),
  // Marks a fork read-only (refuses to mount on the machine). Producer: `repo fork --immutable`. The machine-side mirror is authoritative.
  immutable: z.boolean().optional(),
  sshPrivateKey: z.string().optional(),
  sshPublicKey: repoPublicKeyLine.optional(),
  secrets: SecretsRecordSchema.optional(),
});

// Placement (R2-F1): the two `repo create` flags, one-to-one.
const PlacementSchema = z.union([
  z.object({ datastore: datastoreRef.meta({ ref: 'datastores' }) }), // a NAMED datastore or fork (registry entry)
  z.object({ machine: resourceName.meta({ ref: 'machines' }) }), // that machine's IMPLICIT default datastore
]);

const RepoFamilySchema = z.object({
  // Optional ONLY for migrated configs; every derived-machine op REQUIRES it.
  placement: PlacementSchema.optional(),
  grand: TagName, // which tag key is the production line
  tags: z.record(TagName, RepoRecordSchema),
});

// A repository that was deleted is archived without its deploy secrets, unless a machine still keeps its disk (`asideUntil`): then the app can come back as it was. One that nobody has deleted (`config prune`) keeps them too, sealed like those of a live one. `tag` splits out of the v2 composite `name` string (migration transform 9).
const ArchivedRepositorySchema = RepoRecordSchema.extend({
  name: z.string(),
  tag: z.string(),
  deletedAt: z.string(),
  // Where it lived. Plain names: the machine or the datastore can have left the config since.
  placement: z
    .union([z.object({ machine: z.string() }), z.object({ datastore: z.string() })])
    .optional(),
  // The machine keeps the deleted disk for a while: until when at the earliest, which machine, and the mount of the datastore it lies in. The machine's own list decides (renet `repository_deleted_list`); these three only say where to ask.
  asideUntil: z.string().optional(),
  asideOn: z.string().optional(),
  asideIn: z.string().optional(),
  // Why the disk could not be set aside after a move: it still lies in its old place on `asideOn`, and a delete with that machine tries again.
  asideLeft: z.string().optional(),
});

// =============================================================================
// Datastore registry (NEW — named local/rbd pools; implicit defaults not here)
// =============================================================================

const DatastoreBackendSchema = z.union([
  z.object({
    kind: z.literal('local'),
    machine: resourceName.meta({ ref: 'machines' }), // the anchor; local datastores do not move
    path: absolutePath,
  }),
  z.object({
    kind: z.literal('rbd'), // RBD image; mobile among machines that reach its Ceph
    pool: z.string().min(1),
    image: z.string().min(1),
  }),
]);

const DatastoreConfigSchema = z.object({
  backend: DatastoreBackendSchema,
  // Cluster backref (gate C7): top-level, orthogonal to the backend union.
  // Set at `datastore create --cluster <name>`, immutable thereafter. Set =>
  // kubernetes-world datastore; unset => docker-world datastore.
  cluster: resourceName.meta({ ref: 'clusters' }).optional(),
  size: z.string().optional(),
  parent: z
    .object({
      datastore: resourceName.meta({ ref: 'datastores' }),
      snapshot: z.string().optional(),
    })
    .optional(),
});

// =============================================================================
// Machine (SSH + infra) — v2 `ceph` retired (Ceph is now a datastore backend)
// =============================================================================

const InfraConfigSchema = z.object({
  publicIPv4: z
    .string()
    .refine((v) => ipVersion(v) === 4, 'Must be a valid IPv4 address')
    .optional(),
  publicIPv6: z
    .string()
    .refine((v) => ipVersion(v) === 6, 'Must be a valid IPv6 address')
    .optional(),
  // Where the router serves the apps that only a private network or a VPN may reach. The machine decides which address it takes.
  privateAddress: z
    .string()
    .refine((v) => ipVersion(v) !== 0, 'Must be a valid IP address')
    .optional(),
  baseDomain: domain.optional(),
  tcpPorts: z.array(port).optional(),
  udpPorts: z.array(port).optional(),
});

const MachineClusterRefSchema = z.object({
  cluster: resourceName.meta({ ref: 'clusters' }),
  pool: resourceName,
});

// A machine's maintenance window, `HH:MM-HH:MM` in UTC (it may wrap midnight): window-only repair fixes run only inside it (D-remedy).
const MaintenanceWindowSchema = z
  .string()
  .regex(
    /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/,
    'Maintenance window must be HH:MM-HH:MM (UTC)'
  );

const MachineConfigSchema = z.object({
  ip: ipOrHostname,
  user: z.string().min(1, 'SSH user cannot be empty'),
  port: port.optional(),
  datastore: absolutePath.optional(), // implicit default datastore mount path
  knownHosts: z.string().optional(),
  infra: InfraConfigSchema.optional(),
  backupStrategies: z.array(z.string().meta({ ref: 'backupStrategies' })).optional(),
  cluster: MachineClusterRefSchema.optional(),
  maintenanceWindow: MaintenanceWindowSchema.optional(),
});

// =============================================================================
// Top-level buckets (spec half)
// =============================================================================

const AccountSchema = z.object({
  userEmail: z.string().optional(),
  accountServer: z.string().optional(),
  e2ePublicKey: z.string().optional(), // server X25519 SPKI, discovered or seeded
  updateChannel: z.string().optional(), // free-form R2 channel segment (edge, stable, pr-N)
  releasesUrl: z.string().optional(), // on-prem releases base URL override
  // team/region are retired cloud-adapter residue (R2-F9). The v2→v3 migration strips them and nothing repopulates them; kept optional only so the dead `config set/clear team|region` command surface compiles until P4 removes it.
  team: z.string().optional(),
  region: z.string().optional(),
});

const DefaultsSchema = z.object({
  language: z.string().optional(),
  universalUser: z.string().optional(),
  datastoreSize: z.string().optional(),
  pruneGraceDays: z.number().int().optional(),
  // Retired residue (R2-F9); see AccountSchema note. Migration strips it.
  machine: z.string().optional(),
});

const SSHCredentialsSchema = z.object({
  // Optional until box F7 (PLAN-config-unlock-security): the machines are re-enrolled for certificate login, then the field goes. A config without it logs in with the member SSH pass.
  privateKey: z.string().optional(),
  publicKey: z.string().optional(),
  knownHosts: z.string().optional(),
});

/**
 * The delete key of one backup store of the customer's own (PLAN-own-storage-cleanup Design 1). The
 * account server holds a key that adds backups and can neither delete nor replace one; this pair can
 * delete, so it lies in the config only and is never sent to the account server.
 */
const BackupStoreDeleteKeySchema = z.object({
  accessKeyId: z.string(),
  secretAccessKey: z.string(),
  /**
   * Cloudflare R2 only: a token of the level Admin Read & Write. The S3 interface cannot change a
   * bucket's lock, only Cloudflare's own API can, and it takes this token. The account id that API asks
   * for stands in the store's endpoint.
   */
  apiToken: z.string().optional(),
});

const CredentialsSchema = z.object({
  ssh: SSHCredentialsSchema.optional(),
  cfDnsApiToken: z.string().optional(),
  masterPasswordVerifier: z.string().optional(),
  /** By store id, as the account server lists the stores. */
  backupStores: z
    .record(z.string().regex(BACKUP_STORE_ID_PATTERN), BackupStoreDeleteKeySchema)
    .optional(),
});

const ResourcesSchema = z.object({
  machines: z.record(resourceName, MachineConfigSchema).optional(),
  datastores: z.record(datastoreRef, DatastoreConfigSchema).optional(),
  // Removed field: a config still carrying it is refused by name instead of silently stripped.
  storages: z
    .never({
      error:
        'resources.storages was removed: backup targets are backup strategy destinations of kind hosted-service',
    })
    .optional(),
  repositories: z.record(resourceName, RepoFamilySchema).optional(),
  deletedRepositories: z.array(ArchivedRepositorySchema).optional(),
  backupStrategies: z.record(resourceName, BackupStrategyConfigSchema).optional(),
  cloudProviders: z.record(resourceName, CloudProviderConfigSchema).optional(),
  clusters: z.record(resourceName, ClusterConfigSchema).optional(),
});

const InfraTopSchema = z.object({
  certEmail: z.email().optional(),
  cfDnsZoneId: z.string().optional(),
});

/**
 * At-rest modes (PLAN-config-sealed-local.md D1). Every mode but `plaintext` seals the
 * encrypt-at-rest leaves into `encryptedFields`:
 * - `master-password`: field key from the master password alone;
 * - `keyring`: field key from a random key held in the OS secure storage under `keyringId`;
 * - `keyring+master-password`: field key from both.
 */
export const ENCRYPTION_MODES = [
  'plaintext',
  'master-password',
  'keyring',
  'keyring+master-password',
] as const;
export type EncryptionMode = (typeof ENCRYPTION_MODES)[number];

/** The password KDF of a sealed config: one PBKDF2 per process, never one per blob. */
const SealKdfSchema = z.object({
  alg: z.literal('pbkdf2-sha256'),
  iterations: z.number().int().positive(),
  /** base64 of the random salt. */
  salt: z.string().min(1),
});

/** Secure-storage key of a config's seal key: `rdc:seal:<uuid>`, inside the secure-storage key allowlist. */
export const SEAL_KEYRING_ID = /^rdc:seal:[0-9a-f-]{36}$/;

const EncryptionSchema = z.object({
  mode: z.enum(ENCRYPTION_MODES),
  encryptedFields: z.record(z.string(), EncryptedBlobSchema).optional(),
  /** Where the random seal key lives in secure storage; fresh per seal and per re-seal. */
  keyringId: z.string().regex(SEAL_KEYRING_ID).optional(),
  /** Present whenever a master password is part of the field key. */
  kdf: SealKdfSchema.optional(),
  /** The operator opted this config out of sealing (`rdc config seal off`). */
  sealOptOut: z.boolean().optional(),
});

const RemoteConfigSchema = z.object({
  apiUrl: z.string(),
  storeId: uuid,
  configId: uuid,
  teamId: uuid.optional(),
  // Server-provided over the config-remote handoff, then fed to native secure storage (keyctl / macOS security / DPAPI). Constrain to a safe charset so a hostile account server cannot smuggle shell metacharacters this far.
  storageKeyId: z.string().regex(/^[A-Za-z0-9:_-]{1,200}$/),
  dataRegion: z.string().optional(),
  /** Server envelope version of the last successful pull/push (offline read cache). */
  cachedVersion: z.number().int().optional(),
  /** ISO timestamp of the last successful pull/push (offline read cache). */
  cachedAt: z.string().optional(),
});

export type {
  AccessConfig,
  AccessKey,
  AccessKeyBinding,
  AccessKeyMachine,
  SourceRanges,
} from './access.js';
export {
  ACCESS_KEY_MARKER_PREFIX,
  ACCESS_KEY_TYPES,
  AccessKeySchema,
  AccessSchema,
  bindingSourceRanges,
  canonicalKeyBlob,
  parseOpenSshPublicKey,
  resolveAccessSourceRanges,
  SourceRangesSchema,
} from './access.js';
export {
  BACKUP_STORE_ID_PATTERN,
  BackupDestinationSchema,
} from './backup-schema.js';
export {
  PREVIEW_NAME_PATTERN,
  PreviewOverlaySchema,
} from './preview-schema.js';
export { utf8ByteLength } from './primitives.js';
export {
  forkSecrets,
  SECRET_AGGREGATE_MAX_BYTES,
  SECRET_ENV_VALUE_MAX_BYTES,
  SECRET_FILE_VALUE_MAX_BYTES,
  SECRET_FORK_POLICIES,
  SecretEntrySchema,
  type SecretForkPolicy,
  SecretKeySchema,
  secretForkPolicy,
} from './secrets-schema.js';

// =============================================================================
// Console (team recipes, PLAN-console-command-line.md D7)
// =============================================================================

/** Upper bound of one recipe body; a recipe is a short list of `rdc` lines, not a script store. */
export const CONSOLE_RECIPE_BODY_MAX_CHARS = 16_384;

/**
 * One team recipe: `# description` lines, `$name = ...` declarations and one
 * `rdc` line per step, parsed by `parseRecipe` (packages/shared/src/command-line/recipe.ts).
 */
export const ConsoleRecipeSchema = z.object({
  description: z.string().max(200).optional(),
  body: z.string().min(1, 'A recipe body cannot be empty').max(CONSOLE_RECIPE_BODY_MAX_CHARS),
  updatedAt: z.iso.datetime(),
});

/**
 * Console settings stored in the config. `recipes` is keyed by recipe name and
 * field-committed as one value (sensitivity.ts '/console/recipes'), like
 * `access`. `.loose()` keeps keys a newer client adds under `console`.
 */
export const ConsoleSchema = z
  .object({
    recipes: z.record(resourceName, ConsoleRecipeSchema).optional(),
  })
  .loose();

// =============================================================================
// Top-level RdcConfig v3
// =============================================================================

/**
 * `.loose()` preserves unknown top-level keys instead of stripping them, so a
 * newer CLI's additions round-trip through an older CLI untouched.
 */
export const RdcConfigSchema = z
  .object({
    schemaVersion: z.literal(3),
    id: uuid,
    version: z.number().int().min(1),
    account: AccountSchema.optional(),
    defaults: DefaultsSchema.optional(),
    credentials: CredentialsSchema.optional(),
    resources: ResourcesSchema.optional(),
    /**
     * SSH keys rdc installs on machines (`rdc machine access push`) and the
     * source ranges each may log in from. Top-level, not under
     * `resources.machines`, because the root is `.loose()`: an older CLI that
     * rewrites the config keeps `access` whole instead of stripping it.
     * Field-committed as one value (sensitivity.ts '/access'), like `policy`.
     */
    access: AccessSchema.optional(),
    /** What rdc has left on machines and no entry names. Top-level for the reason `access` is. */
    leftCopies: LeftCopiesSchema.optional(),
    /** Console settings: the team's recipes (PLAN-console-command-line.md D7). */
    console: ConsoleSchema.optional(),
    /**
     * AI provider profiles (PLAN-console-ai-providers.md D2): named profiles and
     * the default one. Org level in the shared config, team level in a team
     * config. Each profile's `key` and every `headers` value is a `secret` leaf
     * in sensitivity.ts, so it is encrypted at rest and its commitment gates a
     * rewrite on knowing the current value.
     */
    ai: AiConfigSchema.optional(),
    infra: InfraTopSchema.optional(),
    encryption: EncryptionSchema.optional(),
    remote: RemoteConfigSchema.optional(),
    /** The preview this device is switched to (PLAN-preview-signer.md D8); absent when not in a preview. */
    preview: PreviewOverlaySchema.optional(),
    renetPath: z.string().optional(),
    state: StateSchema.optional(),
    /**
     * The local-file ceiling on what the EXECUTOR may run (D24). Only a config
     * with no `remote` block carries it: a remote config's policy is its own
     * encrypted record, written by owners, admins and team admins through
     * `PUT /configs/:id/policy` (PLAN-rmcp-policy-record.md Design 1), and a
     * `policy` field beside `remote` fails the parse below, so a member cannot
     * plant one in a pushed blob.
     */
    policy: PolicyDocumentSchema.optional(),
  })
  .loose()
  .superRefine((config, ctx) => {
    if (config.remote !== undefined && config.policy !== undefined) {
      ctx.addIssue({
        code: 'custom',
        path: ['policy'],
        message:
          'A remote config carries no policy field; its policy is the separate record behind PUT /configs/:id/policy.',
      });
    }
  });

// =============================================================================
// Types
// =============================================================================

type RdcConfig = z.infer<typeof RdcConfigSchema>;
type MachineConfig = z.infer<typeof MachineConfigSchema>;
type Placement = z.infer<typeof PlacementSchema>;
type RepoRecord = z.infer<typeof RepoRecordSchema>;
type RepoFamily = z.infer<typeof RepoFamilySchema>;
type SecretEntry = z.infer<typeof SecretEntrySchema>;
export type SecretMode = SecretEntry['mode'];
type InfraConfig = z.infer<typeof InfraConfigSchema>;
type BackupDestination = z.infer<typeof BackupDestinationSchema>;
type BackupStrategyConfig = z.infer<typeof BackupStrategyConfigSchema>;
type CloudProviderConfig = z.infer<typeof CloudProviderConfigSchema>;
type ClusterConfig = z.infer<typeof ClusterConfigSchema>;
type ClusterPool = z.infer<typeof ClusterPoolSchema>;
type ClusterKvm = z.infer<typeof ClusterKvmSchema>;
export type ClusterPoolRole = ClusterPool['role'];
type RemoteConfig = z.infer<typeof RemoteConfigSchema>;
type PreviewOverlay = z.infer<typeof PreviewOverlaySchema>;
type EncryptedBlob = z.infer<typeof EncryptedBlobSchema>;
type EncryptionState = z.infer<typeof EncryptionSchema>;
type ConsoleRecipe = z.infer<typeof ConsoleRecipeSchema>;
type BackupStoreDeleteKey = z.infer<typeof BackupStoreDeleteKeySchema>;

export type {
  AcmeCertCache,
  BackupDestination,
  BackupStoreDeleteKey,
  BackupStrategyConfig,
  CloudProviderConfig,
  ClusterConfig,
  ClusterKvm,
  ClusterPool,
  ConsoleRecipe,
  EncryptedBlob,
  EncryptionState,
  InfraConfig,
  MachineConfig,
  Placement,
  PreviewOverlay,
  RdcConfig,
  RdcState,
  RemoteConfig,
  RepoFamily,
  RepoRecord,
  SecretEntry,
};

/**
 * Flattened in-memory repository view. `ResourceState` presents repositories to
 * the command layer keyed by the legacy composite `name` / `name:tag` string
 * with spec (RepoRecord) and status (state.repos) fields merged, so command
 * consumers compile unchanged while the on-disk shape is v3 families + state.
 * The command layer's own reshape to the structural view is P4.
 */
export type RepositoryConfig = RepoRecord & {
  tag?: string;
  placement?: Placement;
  networkId?: number;
  registryPort?: number;
  gpuDevices?: string[];
  lifecycleRoot?: boolean;
  lifecyclePaths?: string[];
  pushState?: RepoRuntimeState['pushState'];
  movedFrom?: RepoRuntimeState['movedFrom'];
  headCommit?: string;
  commitMessage?: string;
  commitAuthor?: string;
  commitParent?: string;
  head?: string;
  branches?: Record<string, string>;
  reflog?: ReflogEntry[];
};

type ArchivedRepository = z.infer<typeof ArchivedRepositorySchema>;

export type { ArchivedRepository };

// =============================================================================
// Create an empty v3 config
// =============================================================================

export function createEmptyRdcConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: globalThis.crypto.randomUUID(),
    version: 1,
    defaults: { datastoreSize: '95%' },
    encryption: { mode: 'plaintext' },
  };
}

// =============================================================================
// Remote config detection helpers
// =============================================================================

export function hasRemoteConfig(
  config: RdcConfig | null | undefined
): config is RdcConfig & { remote: RemoteConfig } {
  return Boolean(config?.remote?.apiUrl && config.remote.storeId && config.remote.configId);
}

/** True when the config's encrypt-at-rest leaves are sealed on disk (any mode but `plaintext`). */
export function isSealed(config: RdcConfig | null | undefined): boolean {
  const mode = config?.encryption?.mode;
  return mode !== undefined && mode !== 'plaintext';
}

/** True when the seal key includes a random key held in the OS secure storage. */
export function usesKeyring(mode: EncryptionMode | undefined): boolean {
  return mode === 'keyring' || mode === 'keyring+master-password';
}

/** True when the seal key includes the master password. */
export function usesMasterPassword(mode: EncryptionMode | undefined): boolean {
  return mode === 'master-password' || mode === 'keyring+master-password';
}

// =============================================================================
// Parse helpers
// =============================================================================

export function parseConfig<T>(schema: z.ZodType<T>, data: unknown, context: string): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const issues = result.error.issues
    .map((i) => {
      const path = i.path.length > 0 ? `${i.path.join('.')}: ` : '';
      return `  ${path}${i.message}`;
    })
    .join('\n');
  throw new ValidationError(`Invalid ${context}:\n${issues}`);
}

// =============================================================================
// Deterministic JSON key ordering for v3 config
// =============================================================================

// Spec half first, `state` last (R2-F8: diffs read spec-first).
const CONFIG_KEY_ORDER_V3 = [
  'schemaVersion',
  'id',
  'version',
  'account',
  'preview',
  'defaults',
  'credentials',
  'resources',
  'access',
  'infra',
  'encryption',
  'remote',
  'renetPath',
  'leftCopies',
  'state',
] as const;

function orderedReplacer(this: unknown, _key: string, value: unknown): unknown {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return value;
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj);
  const isRootConfig = 'schemaVersion' in obj && 'id' in obj && 'version' in obj;
  let sortedKeys: string[];
  if (isRootConfig) {
    const orderMap = new Map<string, number>(CONFIG_KEY_ORDER_V3.map((k, i) => [k, i]));
    const inOrder = keys
      .filter((k) => orderMap.has(k))
      .sort((a, b) => orderMap.get(a)! - orderMap.get(b)!);
    const rest = keys.filter((k) => !orderMap.has(k)).sort((a, b) => Number(a > b) - Number(a < b));
    sortedKeys = [...inOrder, ...rest];
  } else {
    sortedKeys = [...keys].sort((a, b) => Number(a > b) - Number(a < b));
  }
  const sorted: Record<string, unknown> = {};
  for (const k of sortedKeys) {
    if (obj[k] !== undefined) sorted[k] = obj[k];
  }
  return sorted;
}

export function stringifyConfig(config: RdcConfig): string {
  return JSON.stringify(config, orderedReplacer, 2);
}
