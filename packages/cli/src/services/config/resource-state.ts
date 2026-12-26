/**
 * ResourceState interface and implementations.
 *
 * ResourceState abstracts access to machines, repositories, and SSH
 * keys. It presents repositories as a FLAT map keyed by the legacy composite
 * `name` / `name:tag` string, with the on-disk v3 spec record (RepoRecord under
 * `resources.repositories[name].tags[tag]`) merged with its runtime status
 * (`state.repos[name][tag]`). Command consumers therefore compile unchanged;
 * the structural-tag command reshape is P4.
 *
 * Encryption-at-rest is NOT handled here in v3, it is a storage-layer transform
 * (adapters/config-field-crypto.ts, applied by ConfigFileStorage). LocalResource
 * State is a typed view that reads a decrypted config and persists plaintext
 * through the single `configFileStorage.update()` chokepoint, which re-encrypts
 * per field. This is what makes the R2-F3 compound-blob data-loss impossible.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import {
  merge3,
  normalizeV3Document,
  type Placement,
  parseConfig,
  type RdcConfig,
  RdcConfigSchema,
  type RepoFamily,
  type RepoRecord,
  resolve,
  stringifyConfig,
} from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import {
  type RemoteConfigAdapter,
  RemoteUnreachableError,
  RemoteVersionConflictError,
  RemoteWriteFailedClosedError,
} from '../../adapters/remote-config-adapter.js';
import { t } from '../../i18n/index.js';
import type {
  ArchivedRepository,
  MachineConfig,
  RepositoryConfig,
  SSHContent,
} from '../../types/index.js';
import { outputService } from '../core/output.js';
import { EntryTakenError, withoutLostEntry } from './entry-taken.js';
import { grandTagFor, isCommitFamily } from './grand-tag.js';
import { announcePush, isNoopPush } from './push-visibility.js';
import { formatConflictExhausted, mergeRemoteIntoCache, writeRemoteCache } from './remote-cache.js';
import { assertStoredKeyConsent } from './stored-key-consent.js';

// =============================================================================
// Flatten / decompose: v3 families + state.repos <-> flat composite view
// =============================================================================

type RepoRuntime = NonNullable<NonNullable<RdcConfig['state']>['repos']>[string][string];

const REPO_RECORD_KEYS = [
  'repositoryGuid',
  'credential',
  'grandGuid',
  'parentGuid',
  'restoredFrom',
  'restored',
  'immutable',
  'sshPrivateKey',
  'sshPublicKey',
  'secrets',
] as const;

const REPO_RUNTIME_KEYS = [
  'networkId',
  'registryPort',
  'gpuDevices',
  'lifecycleRoot',
  'lifecyclePaths',
  'pushState',
  'headCommit',
  'commitMessage',
  'commitAuthor',
  'commitParent',
  'head',
  'branches',
  'reflog',
] as const;

function splitKey(key: string): { base: string; tag?: string } {
  const idx = key.indexOf(':');
  if (idx === -1) return { base: key };
  return { base: key.slice(0, idx), tag: key.slice(idx + 1) };
}

function pickKeys<T extends object>(source: Record<string, unknown>, keys: readonly string[]): T {
  const out: Record<string, unknown> = {};
  for (const k of keys) {
    if (source[k] !== undefined) out[k] = source[k];
  }
  return out as T;
}

/** Build the flat `Record<'base:tag', RepositoryConfig>` view from the config. */
export function flattenRepositories(
  families: Record<string, RepoFamily> | undefined,
  stateRepos: Record<string, Record<string, RepoRuntime>> | undefined
): Record<string, RepositoryConfig> {
  const flat: Record<string, RepositoryConfig> = {};
  for (const [base, family] of Object.entries(families ?? {})) {
    for (const [tag, record] of Object.entries(family.tags)) {
      const key = `${base}:${tag}`;
      const runtime = stateRepos?.[base]?.[tag] ?? {};
      flat[key] = {
        ...record,
        tag,
        ...(family.placement ? { placement: family.placement } : {}),
        ...runtime,
      };
    }
  }
  return flat;
}

interface FamilyGroup {
  tags: Record<string, RepoRecord>;
  runtime: Record<string, RepoRuntime>;
  placement?: Placement;
}

/**
 * Group flat composite-keyed records by base name into (tags, runtime). The key says which tag a record has: one that was read
 * under another key still carries the old tag, and written back under that it would take the place of what is there.
 */
function groupFlatRepos(flat: Record<string, RepositoryConfig>): Map<string, FamilyGroup> {
  const grouped = new Map<string, FamilyGroup>();
  for (const [key, cfg] of Object.entries(flat)) {
    const { base, tag: keyTag } = splitKey(key);
    const tag = keyTag ?? cfg.tag ?? DEFAULTS.REPOSITORY.TAG;
    const group = grouped.get(base) ?? { tags: {}, runtime: {} };
    group.tags[tag] = pickKeys<RepoRecord>(cfg, REPO_RECORD_KEYS);
    const runtime = pickKeys<RepoRuntime>(cfg, REPO_RUNTIME_KEYS);
    if (Object.keys(runtime).length > 0) group.runtime[tag] = runtime;
    if (cfg.placement && !group.placement) group.placement = cfg.placement;
    grouped.set(base, group);
  }
  return grouped;
}

/**
 * Decompose the flat view back into v3 families + state.repos. The flat view carries no grand
 * pointer, so `recorded` (the families of the document being written over) supplies the stored ones.
 */
function decomposeRepositories(
  flat: Record<string, RepositoryConfig>,
  recorded: Readonly<Record<string, RepoFamily>>
): {
  families: Record<string, RepoFamily>;
  stateRepos: Record<string, Record<string, RepoRuntime>>;
} {
  const grouped = groupFlatRepos(flat);
  const families: Record<string, RepoFamily> = {};
  const stateRepos: Record<string, Record<string, RepoRuntime>> = {};
  for (const [base, group] of grouped) {
    const stored = base in recorded ? recorded[base].grand : undefined;
    families[base] = {
      // A group holds at least one tag, so the rule always answers.
      grand: grandTagFor(base, group.tags, stored) ?? DEFAULTS.REPOSITORY.TAG,
      tags: group.tags,
      ...(group.placement ? { placement: group.placement } : {}),
    };
    if (Object.keys(group.runtime).length > 0) stateRepos[base] = group.runtime;
  }
  return { families, stateRepos };
}

function sshContentFrom(config: RdcConfig): SSHContent | null {
  const sshCred = config.credentials?.ssh;
  return sshCred
    ? {
        privateKey: sshCred.privateKey,
        publicKey: sshCred.publicKey,
        knownHosts: sshCred.knownHosts,
      }
    : null;
}

function nonEmpty<T extends object>(rec: T): T | undefined {
  return Object.keys(rec).length > 0 ? rec : undefined;
}

// =============================================================================
// ResourceState Interface
// =============================================================================

export interface ResourceState {
  getMachines(): Record<string, MachineConfig>;
  setMachines(machines: Record<string, MachineConfig>): Promise<void>;
  getRepositories(): Record<string, RepositoryConfig>;
  setRepositories(repos: Record<string, RepositoryConfig>): Promise<void>;
  getDeletedRepositories(): ArchivedRepository[];
  setDeletedRepositories(repos: ArchivedRepository[]): Promise<void>;
  /**
   * Replace the repository map and the archive list in ONE write. An archive or a restore moves a
   * record between the two; two writes left a window (and, on a remote config, a version) in which
   * the record was in both or in neither, and a failure between them kept that half-state.
   */
  setRepositoriesAndArchive(
    repos: Record<string, RepositoryConfig>,
    archive: ArchivedRepository[]
  ): Promise<void>;
  getSSH(): SSHContent | null;
  setSSH(ssh: SSHContent): Promise<void>;
}

interface LocalState {
  machines: Record<string, MachineConfig>;
  repositories: Record<string, RepositoryConfig>;
  deletedRepositories: ArchivedRepository[];
  sshContent: SSHContent | null;
}

function loadLocalState(source: RdcConfig): LocalState {
  // A COPY, never the caller's object: configFileStorage.load() hands out its in-process cache, so a state that aliased it made `delete machines[name]` delete from the cache too, and pushOnce then read that cache as the push base. The base no longer held the machine, no tombstone was built, and the server refused every remote machine removal as anti-downgrade (eu live test, 2026-09-26).
  const config = structuredClone(source);
  return {
    machines: config.resources?.machines ?? {},
    repositories: flattenRepositories(config.resources?.repositories, config.state?.repos),
    deletedRepositories: config.resources?.deletedRepositories ?? [],
    sshContent: sshContentFrom(config),
  };
}

/**
 * The `state.repos` records of families `cfg` holds no entry for. The flat view cannot carry them, and
 * a run on a config slice is served the runtime of every repository beside the entries of the few it
 * names, so a persist that rebuilt the bucket from its own view alone erased every other repository's
 * network ID and push record. `rdc config prune` removes the ones nothing owns.
 */
function unownedRuntime(cfg: RdcConfig): Record<string, Record<string, RepoRuntime>> {
  const owned = cfg.resources?.repositories ?? {};
  return Object.fromEntries(
    Object.entries(cfg.state?.repos ?? {}).filter(([name]) => !(name in owned))
  );
}

/**
 * Build the resources/credentials/state buckets a persist writes, from state. An empty bucket is
 * written as absent; `keepEmpty` keeps it as `{}` instead, for the documents a rebase merges: there an
 * emptied bucket is a section whose records were removed one by one, and an absent one would read
 * as the whole section deleted, a conflict with any record another writer added.
 */
function persistPatch(state: LocalState, cfg: RdcConfig, keepEmpty = false): RdcConfig {
  const { families, stateRepos } = decomposeRepositories(
    state.repositories,
    cfg.resources?.repositories ?? {}
  );
  const sshContent = state.sshContent;
  const section = <T extends object>(rec: T): T | undefined => (keepEmpty ? rec : nonEmpty(rec));
  return {
    ...cfg,
    resources: {
      ...(cfg.resources ?? {}),
      machines: section(state.machines),
      repositories: section(families),
      deletedRepositories:
        state.deletedRepositories.length > 0 ? state.deletedRepositories : undefined,
    },
    credentials: {
      ...(cfg.credentials ?? {}),
      ssh: sshContent
        ? {
            privateKey: sshContent.privateKey,
            publicKey: sshContent.publicKey,
            knownHosts: sshContent.knownHosts,
          }
        : undefined,
    },
    state: {
      ...(cfg.state ?? {}),
      repos: section({ ...unownedRuntime(cfg), ...stateRepos }),
    },
  };
}

/**
 * Say on stderr which commit pointers a write corrected. Older versions could store a commit's
 * pointer on a checkout of it; reads already take such a GUID as the commit (`grandTagsOf`), and the
 * first write stores the right pointer, so each repair is reported once.
 */
function announcePointerRepairs(configName: string, before: RdcConfig, after: RdcConfig): void {
  const written = after.resources?.repositories ?? {};
  for (const [commit, family] of Object.entries(before.resources?.repositories ?? {})) {
    if (!(commit in written) || !isCommitFamily(commit, family.tags)) continue;
    if (family.grand === written[commit].grand) continue;
    outputService.warn(
      t('commands.vault.commitPointerRepaired', { config: configName, commit, tag: family.grand })
    );
  }
}

// =============================================================================
// LocalResourceState
// =============================================================================

export class LocalResourceState implements ResourceState {
  private readonly configName: string;
  private state: LocalState;
  /** The on-disk view `state` was last loaded from or written as: what a persist diffs this process's edits against. */
  private base: LocalState;

  private constructor(configName: string, state: LocalState) {
    this.configName = configName;
    this.state = state;
    this.base = structuredClone(state);
  }

  /**
   * @param config a DECRYPTED config (encrypted leaves already materialized).
   *   Config-base resolves the master password and hands us plaintext; we never
   *   touch ciphertext ourselves.
   */
  static load(config: RdcConfig, configName: string): LocalResourceState {
    return new LocalResourceState(configName, loadLocalState(config));
  }

  getMachines(): Record<string, MachineConfig> {
    return this.state.machines;
  }

  getRepositories(): Record<string, RepositoryConfig> {
    return this.state.repositories;
  }

  getDeletedRepositories(): ArchivedRepository[] {
    return this.state.deletedRepositories;
  }

  getSSH(): SSHContent | null {
    return this.state.sshContent;
  }

  async setMachines(machines: Record<string, MachineConfig>): Promise<void> {
    this.state.machines = machines;
    await this.persist();
  }

  async setRepositories(repos: Record<string, RepositoryConfig>): Promise<void> {
    this.state.repositories = repos;
    await this.persist();
  }

  async setDeletedRepositories(repos: ArchivedRepository[]): Promise<void> {
    this.state.deletedRepositories = repos;
    await this.persist();
  }

  async setRepositoriesAndArchive(
    repos: Record<string, RepositoryConfig>,
    archive: ArchivedRepository[]
  ): Promise<void> {
    this.state.repositories = repos;
    this.state.deletedRepositories = archive;
    // persist() rebases every bucket, so both land in the one write.
    await this.persist();
  }

  async setSSH(ssh: SSHContent): Promise<void> {
    this.state.sshContent = ssh;
    await this.persist();
  }

  private rebased(cfg: RdcConfig): RdcConfig {
    try {
      return rebaseOnto(this.configName, this.base, this.state, cfg, cfg.version);
    } catch (error) {
      // The refused edit is not kept, or the next write of this process would carry it again.
      if (error instanceof EntryTakenError) this.state = structuredClone(this.base);
      throw error;
    }
  }

  /**
   * Single persist path (R2-F3). Writes through `configFileStorage.update`, spreading the loaded config so sibling buckets (clusters, cloudProviders, backupStrategies, datastores, and other `state.*`) survive untouched. The storage layer re-encrypts per field.
   *
   * The view was loaded when the command started, and another process may have written the file since. Writing the view whole put that stale copy back and deleted every record the other process added in between (a `repo create` that exited 0 lost its entry to a longer command that persisted later, 2026-10-15). Inside the lock, this process's edits are rebased onto the file as it is now, leaf by leaf (`rebaseOnto`), as RemoteResourceState rebases onto a fresh server copy.
   */
  private async persist(): Promise<void> {
    // The last run of the updater is the one that was written, so its input is what the write replaced.
    const replaced: { config?: RdcConfig } = {};
    const written = await configFileStorage.update(this.configName, (cfg) => {
      replaced.config = structuredClone(cfg);
      const next = this.rebased(cfg);
      // Re-seat on what is written, in its on-disk keys (a bare `name` is stored as `name:<default tag>`), so the next persist diffs like against like.
      this.state = loadLocalState(next);
      return next;
    });
    if (replaced.config) announcePointerRepairs(this.configName, replaced.config, written);
    this.base = structuredClone(this.state);
  }
}

// =============================================================================
// RemoteResourceState
// =============================================================================

/** Bounded 409-replay attempts before surfacing the conflict to the user. */
const REMOTE_PUSH_MAX_ATTEMPTS = 3;

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Rebase this process's edit (`mine`, made on `base`) onto `fresh`, the document as it is now (the
 * file inside its lock, or the fresh server copy after a 409), and return the document to write.
 *
 * The merge runs on documents, through the one 3-way merge the portal uses (`merge3`, D1): `base`
 * and `mine` are written over `fresh` the way a persist writes them, so the three differ only where
 * a process changed something and every pointer names a real config path. Disjoint leaves merge by
 * themselves, so another writer's edit of another field of the same machine survives; the archive
 * list merges by identity (`CONFIG_KEYED_LISTS`). A leaf both sides changed keeps this process's
 * value, as the per-record rebase did at record grain, and one stderr line names the pointer and the
 * version it overrode. A record deleted here and edited there is such a leaf: the deletion stands.
 * The ssh pair is one credential, never a mix of two: this process's pair if it changed, else the
 * fresh one.
 *
 * On a remote config the push base is `fresh`, so each deletion is proven by a tombstone built from
 * the value the server holds now (T9), never from the copy this process edited.
 */
function rebaseOnto(
  configName: string,
  base: LocalState,
  mine: LocalState,
  fresh: RdcConfig,
  version: number | undefined
): RdcConfig {
  const freshState = loadLocalState(fresh);
  const sshKept = sameJson(mine.sshContent, base.sshContent);
  const ssh = sshKept ? freshState.sshContent : mine.sshContent;
  // The ssh pair leaves the leaf merge: every side carries the same pair and the rule above picks it.
  const docOf = (state: LocalState): RdcConfig =>
    persistPatch({ ...state, sshContent: freshState.sshContent }, fresh, true);
  const result = merge3(docOf(base), docOf(mine), docOf(freshState));
  const conflicts = result.conflicts.map((c) => c.pointer);
  if (!sshKept && !sameJson(freshState.sshContent, base.sshContent)) {
    if (!sameJson(freshState.sshContent, mine.sshContent)) conflicts.push('/credentials/ssh');
  }
  for (const pointer of conflicts) {
    outputService.warn(
      t('commands.vault.mergeKeptLocal', {
        config: configName,
        pointer,
        version: version === undefined ? '?' : String(version),
      })
    );
  }
  const merged = resolve(
    result,
    Object.fromEntries(result.conflicts.map((c) => [c.pointer, 'local' as const]))
  ) as RdcConfig;
  // Written as a persist writes it, so the family keys (`grand`) are derived from the merged tags.
  const written = persistPatch({ ...loadLocalState(merged), sshContent: ssh }, merged);
  return withoutLostEntry(written, fresh);
}

/**
 * Refuse a document the next read of the config would refuse. The store takes any bytes (it cannot read them), so a pushed
 * one would break the config on every device; checked before the push, the server and the cache keep the old copy.
 */
function assertReadableDocument(configName: string, doc: RdcConfig): void {
  parseConfig(
    RdcConfigSchema,
    normalizeV3Document(JSON.parse(stringifyConfig(doc)) as unknown),
    `config "${configName}", which was not pushed`
  );
}

/** A push attempt that lost the compare-and-swap, or the document it pushed. */
type PushAttempt = { conflict: RemoteVersionConflictError } | { pushed: RdcConfig };

/**
 * ResourceState backed by the remote encrypted config store. Mutations push the
 * REAL on-disk config (the projection leaves only the device-local pointers home),
 * never a reconstructed subset, so no bucket can be dropped.
 *
 * Writes fail CLOSED when the server is unreachable (no local write, no queue
 * a queued write would silently diverge from the server), and replay a 409
 * up to 3 times by re-pulling and re-applying this process's edit to the fresh
 * copy: a bucket mutation leaf by leaf (`rebaseOnto`), a document edit by
 * running the edit again.
 */
export class RemoteResourceState implements ResourceState {
  private readonly adapter: RemoteConfigAdapter;
  private readonly configName: string;
  private version: number;
  private state: LocalState;
  /** The server copy `state` was last loaded from: what a rebase diffs this process's edits against. */
  private base: LocalState;

  private constructor(
    adapter: RemoteConfigAdapter,
    configName: string,
    version: number,
    state: LocalState
  ) {
    this.adapter = adapter;
    this.configName = configName;
    this.version = version;
    this.state = state;
    this.base = structuredClone(state);
  }

  static load(
    config: RdcConfig,
    configName: string,
    adapter: RemoteConfigAdapter,
    version: number,
    _sdkEpoch: number
  ): RemoteResourceState {
    return new RemoteResourceState(adapter, configName, version, loadLocalState(config));
  }

  getMachines(): Record<string, MachineConfig> {
    return this.state.machines;
  }

  getRepositories(): Record<string, RepositoryConfig> {
    return this.state.repositories;
  }

  getDeletedRepositories(): ArchivedRepository[] {
    return this.state.deletedRepositories;
  }

  getSSH(): SSHContent | null {
    return this.state.sshContent;
  }

  async setMachines(machines: Record<string, MachineConfig>): Promise<void> {
    this.state.machines = machines;
    await this.persist();
  }

  async setRepositories(repos: Record<string, RepositoryConfig>): Promise<void> {
    this.state.repositories = repos;
    await this.persist();
  }

  async setDeletedRepositories(repos: ArchivedRepository[]): Promise<void> {
    this.state.deletedRepositories = repos;
    await this.persist();
  }

  async setRepositoriesAndArchive(
    repos: Record<string, RepositoryConfig>,
    archive: ArchivedRepository[]
  ): Promise<void> {
    this.state.repositories = repos;
    this.state.deletedRepositories = archive;
    await this.persist();
  }

  async setSSH(ssh: SSHContent): Promise<void> {
    this.state.sshContent = ssh;
    await this.persist();
  }

  /**
   * Edit any part of the document (`defaults`, `account`, `state`, ...) and push the edit, with the
   * same conflict replay as a bucket mutation: after a 409 the edit is applied again to the fresh
   * server copy, never to the stale one. A remote config's local file is a cache that the next pull
   * overwrites, so an edit that only lands there is lost. Returns the document that was pushed (as
   * the cache now holds it), and re-seats this view on it.
   */
  async updateDocument(edit: (doc: RdcConfig) => RdcConfig): Promise<RdcConfig> {
    const pushed = await this.pushWithReplay(edit, (view) => {
      this.state = loadLocalState(view);
    });
    this.state = loadLocalState(pushed);
    this.base = structuredClone(this.state);
    return pushed;
  }

  /** Push the mutation of the buckets, replaying version conflicts per the class doc. */
  private async persist(): Promise<void> {
    try {
      await this.pushEdits();
    } catch (error) {
      if (!(error instanceof EntryTakenError)) throw error;
      await this.pushOnServerCopy();
    }
    this.base = structuredClone(this.state);
  }

  /**
   * The copy on this device said that a name is taken. Another device can have removed or moved that entry since, so the
   * server's copy is read once, and it decides.
   */
  private async pushOnServerCopy(): Promise<void> {
    const pulled = await this.rebaseOnFreshPull();
    try {
      this.reseat(pulled);
      await this.pushEdits();
    } catch (error) {
      if (error instanceof EntryTakenError) await this.dropRefusedEdit(error, pulled);
      throw error;
    }
  }

  /**
   * The refused edit is not kept, or the next write of this process would carry it again. When the copy on this device cannot be
   * read, state and base are both `pulled`, and the person still hears of the taken name; the failed read is its cause.
   */
  private async dropRefusedEdit(refusal: EntryTakenError, pulled: RdcConfig): Promise<void> {
    try {
      this.seatOn(await configFileStorage.loadDecrypted(this.configName));
    } catch (error) {
      this.seatOn(pulled);
      refusal.cause = error;
    }
  }

  /** This view and what it is compared with, both from `view`, the server's copy. An edit of this process is gone then. */
  private seatOn(view: RdcConfig): void {
    this.state = loadLocalState(view);
    this.base = structuredClone(this.state);
  }

  /**
   * Put this process's edits on top of `view`, the server's copy as it is now. The edits are the difference between state and
   * base, so the two change together or not at all. A taken name leaves both, and the edits are tried once more on a newer
   * copy. After any other error both are the server's copy: the cache is that already, and the old state written over it would
   * remove what another device has added.
   */
  private reseat(view: RdcConfig): void {
    let next: RdcConfig;
    try {
      next = rebaseOnto(this.configName, this.base, this.state, view, this.version);
    } catch (error) {
      if (!(error instanceof EntryTakenError)) this.seatOn(view);
      throw error;
    }
    this.state = loadLocalState(next);
    this.base = loadLocalState(view);
  }

  private async pushEdits(): Promise<void> {
    await this.pushWithReplay(
      (base) => withoutLostEntry(persistPatch(this.state, base), base),
      (view) => this.reseat(view)
    );
  }

  /**
   * Push `build(base)`, where `base` is the on-disk cache. On a version conflict, rebase: re-pull,
   * write the fresh server copy into the cache (so the next `base` is the server's document plus
   * this device's pointers), let `onRebase` re-seat the in-memory view, and build again. On success
   * the cache follows the push; the pushed document is returned.
   */
  private async pushWithReplay(
    build: (base: RdcConfig) => RdcConfig,
    onRebase: (view: RdcConfig) => void
  ): Promise<RdcConfig> {
    let conflict: RemoteVersionConflictError | null = null;
    for (let attempt = 1; attempt <= REMOTE_PUSH_MAX_ATTEMPTS; attempt++) {
      const result = await this.pushOnce(build);
      if ('pushed' in result) return result.pushed;
      conflict = result.conflict;
      if (attempt < REMOTE_PUSH_MAX_ATTEMPTS) onRebase(await this.rebaseOnFreshPull());
    }
    throw new Error(formatConflictExhausted(this.configName, conflict?.head), {
      cause: conflict,
    });
  }

  /**
   * One push attempt of `build(on-disk config)`. The whole document goes: the push projection
   * (toFullConfig) leaves the device-local pointers home, `state` travels. On success writes the
   * cache and returns the pushed document; a version conflict is RETURNED (not thrown) so the replay
   * loop stays flat; anything else is thrown, with unreachable servers converted to the fail-closed
   * error.
   */
  private async pushOnce(build: (base: RdcConfig) => RdcConfig): Promise<PushAttempt> {
    const base = await configFileStorage.loadDecrypted(this.configName);
    // `base` is configFileStorage's in-process cache and an edit may mutate the document it is given (config prune does, in place): built on a COPY, `merged` and `base` stay two documents, so the edit is seen as a change and is pushed instead of being skipped as "nothing changed" while the cache silently held it.
    const merged = build(structuredClone(base));
    // Nothing a push carries changed: the version stays, no push goes out (R2). The cache may lag the server, though, and "equals the cache" then says nothing about the server's copy: a newer server value would win over the intended one. So a no-op is skipped only after one pull confirms the server is still at the version this state was built on; otherwise the push goes out, takes the 409 and replays the intended value as it always did.
    if (isNoopPush(merged, base) && (await this.serverIsAt(this.version))) return { pushed: base };
    assertReadableDocument(this.configName, merged);
    // Consent comes before any request, so a refusal writes nothing (MA12, R9).
    await assertStoredKeyConsent(merged, base);
    try {
      // The cache is the server copy at `this.version`: a committed path it holds that `merged` drops is a deletion, proven by a tombstone (T9).
      const result = await this.adapter.push(merged, this.version, { base });
      const from = this.version;
      this.version = result.version;
      announcePush(this.configName, from, result.version, merged, base);
      announcePointerRepairs(this.configName, base, merged);
      let cached: RdcConfig = merged;
      await configFileStorage.updateCache(this.configName, () => {
        cached = mergeRemoteIntoCache(merged, merged, result.version);
        return cached;
      });
      return { pushed: cached };
    } catch (error) {
      if (error instanceof RemoteVersionConflictError) return { conflict: error };
      throw this.toWriteError(error);
    }
  }

  /** True when the server's current version is `version`. An unreachable server fails closed. */
  private async serverIsAt(version: number): Promise<boolean> {
    try {
      return (await this.adapter.pull()).version === version;
    } catch (error) {
      throw this.toWriteError(error);
    }
  }

  /**
   * Another device pushed since our snapshot: re-pull and write the fresh server copy into the
   * on-disk cache, device-local pointers overlaid (F6). The next attempt's base is then the server's
   * document, so a family this push did not touch (`policy`, `infra`, `defaults`, ...) goes back
   * as the other device left it instead of reverting to our stale copy. Returns the cache's new
   * content. An unreachable server during the re-pull fails closed the same way as the push.
   */
  private async rebaseOnFreshPull(): Promise<RdcConfig> {
    let fresh: Awaited<ReturnType<RemoteConfigAdapter['pull']>>;
    try {
      fresh = await this.adapter.pull();
    } catch (error) {
      throw this.toWriteError(error);
    }
    const view = await writeRemoteCache(this.configName, fresh.config, fresh.version);
    this.version = fresh.version;
    return view;
  }

  /** Convert an unreachable-server error into the fail-closed user error. */
  private toWriteError(error: unknown): unknown {
    if (error instanceof RemoteUnreachableError) {
      return new RemoteWriteFailedClosedError(this.configName, error.apiUrl, error);
    }
    return error;
  }
}
