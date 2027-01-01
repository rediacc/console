import { type Placement, usesKeyring } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import type { SealKdf } from '../../adapters/config-seal-key.js';
import type { RemoteConfigAdapter } from '../../adapters/remote-config-adapter.js';
import type { RdcConfig, RepositoryConfig } from '../../types/index.js';
import { hasRemoteConfig } from '../../types/index.js';
import { newPasswordRecord, rememberMasterPassword } from '../core/master-password.js';
import { getEffectiveConfigName, rdcCommand, setConfigNameOverride } from './config-name.js';
import type { ResourceState } from './resource-state.js';
import { rememberFamilies } from './short-name.js';

/**
 * `config` with its master password set to `record` (a kdf and a v2 verifier) or removed
 * (`undefined`); a keyring key, when the config has one, stays part of the seal.
 */
function withMasterPassword(
  config: RdcConfig,
  record: { kdf: SealKdf; verifier: string } | undefined
): RdcConfig {
  const keyring = usesKeyring(config.encryption?.mode);
  const credentials = { ...(config.credentials ?? {}) };
  if (record) {
    credentials.masterPasswordVerifier = record.verifier;
    return {
      ...config,
      credentials,
      encryption: {
        ...config.encryption,
        mode: keyring ? 'keyring+master-password' : 'master-password',
        kdf: record.kdf,
      },
    };
  }
  delete credentials.masterPasswordVerifier;
  const encryption = { ...config.encryption };
  delete encryption.kdf;
  return {
    ...config,
    credentials,
    encryption: { ...encryption, mode: keyring ? 'keyring' : 'plaintext' },
  };
}

type MovedFrom = RepositoryConfig['movedFrom'];

/** What a member keeps of `from` with its new place. A move that goes on has begun when the first attempt did. */
function movedFromNow(had: MovedFrom, placement: Placement, from: string | undefined): MovedFrom {
  if (from !== undefined && had?.machine !== from) {
    return { machine: from, at: new Date().toISOString() };
  }
  return 'machine' in placement && placement.machine === had?.machine ? undefined : had;
}

/**
 * Service for managing CLI config files.
 * Each config is a separate file (e.g., rediacc.json, production.json).
 * In self-hosted mode, resource CRUD delegates to LocalResourceState.
 * When a remote pointer is present, transparently fetches/pushes encrypted config.
 */
export class ConfigServiceBase {
  private _resourceState: ResourceState | null = null;
  private _remoteAdapter: RemoteConfigAdapter | null = null;
  private _remoteConfig: RdcConfig | null = null;
  private _remoteVersion = 0;
  private _remoteSdkEpoch = 0;
  /** True when the current remote snapshot was served from the offline cache. */
  private _remoteOffline = false;

  constructor() {
    // State writes (`configFileStorage.updateState`) of a remote config are pushed through this service (T17).
    configFileStorage.setRemoteStateWriter((name, updater) => this.pushStateEdit(name, updater));
  }

  /**
   * Set a runtime config override (used by --config flag).
   * Takes precedence over default config name.
   */
  setRuntimeConfig(name: string | null): void {
    setConfigNameOverride(name);
    this._resourceState = null;
    this._remoteAdapter = null;
    this._remoteConfig = null;
    this._remoteOffline = false;
  }

  /**
   * Drop the memoized resource view (and any remote snapshot) so the next
   * read re-materializes from the config file. A short-lived CLI process
   * never needs this, the memo dies with the process, but a LONG-LIVED
   * process serving many commands (the executor daemon) must call it per
   * request: the memo otherwise freezes the repository/machine view at
   * boot time while clients rewrite the config underneath (observed live:
   * a daemon built vaults from an empty boot snapshot, so renet resolved
   * repo mounts by NAME instead of GUID and every tutorial failed).
   */
  resetResourceView(): void {
    this._resourceState = null;
    this._remoteConfig = null;
    this._remoteOffline = false;
  }

  /**
   * Get the ResourceState for the current config, initializing lazily.
   * When remote is enabled, uses RemoteResourceState (push on mutation).
   */
  async getResourceState(): Promise<ResourceState> {
    if (this._resourceState) return this._resourceState;

    const config = await this.getCurrent();
    if (!config) throw new Error('No active config');

    const configName = this.getEffectiveConfigName();

    if (hasRemoteConfig(config) && this._remoteAdapter) {
      const { RemoteResourceState } = await import('./resource-state.js');
      this._resourceState = RemoteResourceState.load(
        config,
        configName,
        this._remoteAdapter,
        this._remoteVersion,
        this._remoteSdkEpoch
      );
      return this._resourceState;
    }

    // Encryption-at-rest is a storage-layer transform in v3: loadDecrypted resolves the master password (env / prompt) only when the config is encrypted and materializes every encrypted leaf into plaintext.
    const decrypted = await configFileStorage.loadDecrypted(configName);
    const { LocalResourceState } = await import('./resource-state.js');
    this._resourceState = LocalResourceState.load(decrypted, configName);

    return this._resourceState;
  }

  /**
   * Set a whole family's placement (spec/04 §1.2.1) via the version-bumping
   * resources persist, a migrate is a DECLARED change of home (unlike
   * reconcile's observation-only state writes). getResourceState throws if no
   * config is active.
   *
   * Writes `placement` onto EVERY flat `family:*` record: the flat-view
   * decompose is first-wins (flat-repositories.ts groupFlatRepos), so editing only
   * one record would be order-dependent and could silently drop the change.
   *
   * `from` is the machine that a move takes the family away from. Each member keeps it until its own move is confirmed
   * ({@link forgetMovedFrom}). A family that is placed on that machine again has come back.
   */
  async setRepositoryPlacement(family: string, placement: Placement, from?: string): Promise<void> {
    const state = await this.getResourceState();
    const repos = state.getRepositories();
    let matched = false;
    for (const [key, cfg] of Object.entries(repos)) {
      const colon = key.indexOf(':');
      if ((colon === -1 ? key : key.slice(0, colon)) === family) {
        repos[key] = { ...cfg, placement, movedFrom: movedFromNow(cfg.movedFrom, placement, from) };
        matched = true;
      }
    }
    if (!matched) throw new Error(`Repository "${family}" not found`);
    await state.setRepositories(repos);
  }

  /** The move of these repositories, by their GUIDs, is confirmed: nothing is left to ask the old machine. */
  async forgetMovedFrom(guids: readonly string[]): Promise<void> {
    const state = await this.getResourceState();
    const repos = state.getRepositories();
    const wanted = new Set(guids.map((guid) => guid.toLowerCase()));
    const done = Object.entries(repos).filter(
      ([, { movedFrom, repositoryGuid }]) => movedFrom && wanted.has(repositoryGuid.toLowerCase())
    );
    if (done.length === 0) return;
    for (const [key, cfg] of done) repos[key] = { ...cfg, movedFrom: undefined };
    await state.setRepositories(repos);
  }

  /**
   * Get the effective config name.
   * Priority: --config flag > REDIACC_CONFIG env var > "rediacc"
   */
  getEffectiveConfigName(): string {
    return getEffectiveConfigName();
  }

  // ============================================================================
  // Config CRUD Operations
  // ============================================================================

  /**
   * List all available config files.
   */
  list(): Promise<string[]> {
    return configFileStorage.list();
  }

  /**
   * Get the current active config.
   * When a remote pointer is present, transparently fetches from the server.
   */
  async getCurrent(): Promise<RdcConfig | null> {
    const config = await this.readCurrent();
    rememberFamilies(config?.resources?.repositories);
    return config;
  }

  private async readCurrent(): Promise<RdcConfig | null> {
    // Return cached remote config if already loaded this session
    if (this._remoteConfig) return this._remoteConfig;

    const name = this.getEffectiveConfigName();

    let config: RdcConfig | null;
    if (name === 'rediacc') {
      config = await configFileStorage.getOrCreateDefault();
    } else {
      const exists = await configFileStorage.exists(name);
      if (!exists) return null;
      config = await configFileStorage.load(name);
    }

    if (hasRemoteConfig(config)) {
      return this.loadRemote(config, name);
    }

    return config;
  }

  /**
   * Get the current config with every encrypted-at-rest leaf materialized into
   * plaintext. Prompts for the master password when the local config is
   * encrypted; remote configs arrive already decrypted from the pull. Use where
   * a sensitive field (cfDnsApiToken, cert-cache data, …) is actually read.
   */
  async getDecryptedConfig(): Promise<RdcConfig | null> {
    const config = await this.getCurrent();
    if (!config) return null;
    if (hasRemoteConfig(config)) return config;
    return configFileStorage.loadDecrypted(this.getEffectiveConfigName());
  }

  /**
   * Load config from the remote server, caching for the session.
   * Returns exactly what the on-disk cache holds after the refresh: the pulled content with
   * this host's sections (remote pointer, state, encryption, renetPath, …) overlaid.
   *
   * On success the on-disk offline cache is refreshed. On a network-class
   * failure (RemoteUnreachableError) the cached copy is served with a stderr
   * warning; auth/semantic failures still throw, the cache must never mask a
   * revoked enrollment.
   */
  private async loadRemote(localConfig: RdcConfig, configName: string): Promise<RdcConfig> {
    const adapter = await this.getRemoteAdapter(localConfig, configName);
    const { RemoteUnreachableError } = await import('../../adapters/remote-config-adapter.js');
    const { formatStaleCacheWarning, isUnusableOldCopy, pullOrPurge, writeRemoteCache } =
      await import('./remote-cache.js');
    const { outputService } = await import('../core/output.js');
    const { t } = await import('../../i18n/index.js');

    let config: RdcConfig;
    let version: number;
    let sdkEpoch: number;
    try {
      // A team_forbidden refusal purges the offline copy before it propagates (E4); it is not RemoteUnreachableError, so the cache is never served for it either.
      ({ config, version, sdkEpoch } = await pullOrPurge(adapter, configName));
    } catch (error) {
      if (!(error instanceof RemoteUnreachableError)) throw error;

      const cached = await configFileStorage.loadDecrypted(configName);
      const cachedRemote = cached.remote;
      if (cachedRemote?.cachedVersion === undefined) {
        // A bare pointer, or a copy whose version is not known: nothing safe to serve.
        const named = {
          server: error.apiUrl,
          config: configName,
          cmd: rdcCommand('vault refresh', configName),
        };
        throw new Error(
          isUnusableOldCopy(cachedRemote)
            ? t('commands.vault.offlineOldCopy', named)
            : t('commands.vault.offlineNoCache', named),
          { cause: error }
        );
      }

      outputService.warn(
        formatStaleCacheWarning(
          { ...cachedRemote, cachedVersion: cachedRemote.cachedVersion },
          configName
        )
      );
      this._remoteConfig = cached;
      this._remoteVersion = cachedRemote.cachedVersion;
      this._remoteOffline = true;
      return cached;
    }

    // A local edit of the cache file is pushed (server unmoved) or refused (both sides moved), never overwritten by the pull (#5013fce6).
    const { reconcileLocalEdits } = await import('./local-edit-guard.js');
    ({ config, version, sdkEpoch } = await reconcileLocalEdits(
      adapter,
      configName,
      await configFileStorage.loadDecrypted(configName),
      { config, version, sdkEpoch }
    ));

    // Awaited on purpose: a fire-and-forget refresh that loses the write is silent staleness on the next offline read. The in-memory config IS what the cache now holds (device-local pointers overlaid by the one overlayDeviceLocal), so RemoteResourceState.load sees `state` and a later push cannot rewrite state.repos without it (F3).
    config = await writeRemoteCache(configName, config, version);

    this._remoteConfig = config;
    this._remoteVersion = version;
    this._remoteSdkEpoch = sdkEpoch;
    this._remoteOffline = false;
    return config;
  }

  /**
   * The adapter every read and write of the active config goes through, for a command that talks
   * to its store directly (`vault versions`, `vault restore`). Null when the
   * active config is not a remote config.
   */
  async getActiveRemoteAdapter(): Promise<RemoteConfigAdapter | null> {
    const configName = this.getEffectiveConfigName();
    const local = await configFileStorage.load(configName);
    return hasRemoteConfig(local) ? this.getRemoteAdapter(local, configName) : null;
  }

  /**
   * Get or create a RemoteConfigAdapter for the current config.
   */
  private async getRemoteAdapter(
    config: RdcConfig,
    configName: string
  ): Promise<RemoteConfigAdapter> {
    if (this._remoteAdapter) return this._remoteAdapter;

    const remote = config.remote!;
    const { RemoteConfigAdapter: Adapter } = await import(
      '../../adapters/remote-config-adapter.js'
    );
    const { remoteTokenStorage } = await import('../../adapters/remote-token-storage.js');
    const { getSecureStorage } = await import('../../utils/secure-storage.js');

    this._remoteAdapter = new Adapter(remote, configName, remoteTokenStorage, getSecureStorage());
    return this._remoteAdapter;
  }

  /**
   * Get the current config name.
   */
  getCurrentName(): string {
    return this.getEffectiveConfigName();
  }

  /**
   * Initialize a new config file.
   */
  init(name: string): Promise<RdcConfig> {
    return configFileStorage.init(name);
  }

  /**
   * Delete a config file.
   */
  async delete(name: string): Promise<void> {
    await configFileStorage.delete(name);
  }

  // ============================================================================
  // Credential Helpers
  // ============================================================================

  /** The device-local master-password verifier of config `name` (the active one by default), or null. */
  async getMasterPasswordVerifier(name = this.getEffectiveConfigName()): Promise<string | null> {
    if (!(await configFileStorage.exists(name))) return null;
    const config = await configFileStorage.load(name);
    return config.credentials?.masterPasswordVerifier ?? null;
  }

  /**
   * Set or change (`password` given) or remove (`null`) the master password of config `name`, in
   * one locked write that re-seals every field (PLAN-config-sealed-local.md D8). A new password gets
   * a fresh 600k kdf salt and a v2 verifier, and is remembered for that verifier so the write seals
   * under it; the old password, when there is one, opens the current fields first. Modes:
   * `plaintext` <-> `master-password`, `keyring` <-> `keyring+master-password`. Returns the written
   * at-rest config, or undefined when there is no such config file. Refusals (local remove without
   * confirmation, a set over an existing password) belong to the command.
   */
  async setMasterPassword(
    password: string | null,
    name = this.getEffectiveConfigName()
  ): Promise<RdcConfig | undefined> {
    if (!(await configFileStorage.exists(name))) return undefined;
    let record: { kdf: SealKdf; verifier: string } | undefined;
    if (password !== null) {
      const { id } = await configFileStorage.load(name);
      record = await newPasswordRecord(id, password);
      rememberMasterPassword(id, record.verifier, password);
    }
    return configFileStorage.update(name, (cfg) => withMasterPassword(cfg, record));
  }

  async getUserEmail(): Promise<string | null> {
    const config = await this.readLocalFile();
    return config?.account?.userEmail ?? null;
  }

  /**
   * The active config's LOCAL file, never a pull; undefined when it is missing or unreadable. For the
   * account/preference reads the startup hook, telemetry context and `auth login` make before
   * any command runs: a pull there made a remote config whose token needed renewing fail every command,
   * the login that renews it included (2026-09-26). The cache carries the last pulled values.
   */
  private async readLocalFile(): Promise<RdcConfig | undefined> {
    const name = this.getEffectiveConfigName();
    try {
      // The DEFAULT config is created on first use, as getCurrent() creates it (locally, never a pull): the startup hook's read was what created it on a cold config directory, and reading with load() alone left `config current` reporting fileExists false (drill universe 03, 2026-09-27).
      return name === 'rediacc'
        ? await configFileStorage.getOrCreateDefault()
        : await configFileStorage.load(name);
    } catch {
      return undefined;
    }
  }

  // ============================================================================
  // Config Defaults (team, region, machine)
  // ============================================================================

  async getTeam(): Promise<string | undefined> {
    const config = await this.readLocalFile();
    return config?.account?.team;
  }

  async getRegion(): Promise<string | undefined> {
    const config = await this.readLocalFile();
    return config?.account?.region;
  }

  /**
   * Set one v3 `defaults` field (spec/03 §5.1). The retired `team`/`region`
   * keys (R2-F9) are refused at the command layer, so this only ever writes a
   * real DefaultsSchema field.
   */
  async setDefault(
    key: 'language' | 'datastoreSize' | 'pruneGraceDays',
    value: string
  ): Promise<void> {
    const typed: string | number = key === 'pruneGraceDays' ? Number(value) : value;
    await this.updateSyncedSection((cfg) => ({
      ...cfg,
      defaults: { ...(cfg.defaults ?? {}), [key]: typed },
    }));
  }

  /** Clear one v3 `defaults` field. */
  async clearDefault(key: 'language' | 'datastoreSize' | 'pruneGraceDays'): Promise<void> {
    await this.updateSyncedSection((cfg) => ({
      ...cfg,
      defaults: cfg.defaults ? { ...cfg.defaults, [key]: undefined } : undefined,
    }));
  }

  /** Clear the whole v3 `defaults` bucket. */
  async clearDefaults(): Promise<void> {
    await this.updateSyncedSection((cfg) => ({ ...cfg, defaults: undefined }));
  }

  /**
   * Apply an edit to a synced section (`defaults`, ...) of the current config: the one synced write
   * path, `updateSyncedConfig` (synced-write.ts), which pushes a remote config's edit and edits any
   * other config on disk. `defaults` follows the store with no local override (operator ruling D3).
   */
  private async updateSyncedSection(edit: (cfg: RdcConfig) => RdcConfig): Promise<void> {
    const { updateSyncedConfig } = await import('./synced-write.js');
    await updateSyncedConfig(this.getEffectiveConfigName(), edit, this);
  }

  /**
   * Push a state edit of the active remote config: `state` syncs (T17), so a network-ID allocation or
   * a runtime record written only to the cache would be erased by the next pull, and two devices
   * allocating at once would hand out the same ID. `updateDocument` replays the edit on the fresh
   * server copy after a version conflict, so the loser of a race allocates again.
   */
  private async pushStateEdit(
    name: string,
    updater: (cfg: RdcConfig) => RdcConfig
  ): Promise<RdcConfig> {
    if (name !== this.getEffectiveConfigName()) {
      throw new Error(
        `Config "${name}" is remote-enabled but is not the active config; select it with --config to write its state`
      );
    }
    try {
      const state = await this.getResourceState();
      const { RemoteResourceState } = await import('./resource-state.js');
      if (!(state instanceof RemoteResourceState)) {
        throw new Error(`Config "${name}" is remote-enabled but its store is not loaded`);
      }
      const pushed = await state.updateDocument(updater);
      // The resource view re-seated itself on the pushed document; the memoized snapshot follows it.
      this._remoteConfig = pushed;
      return pushed;
    } catch (error) {
      throw await this.asStateWriteError(name, error);
    }
  }

  /**
   * A state write that failed because the store is unreachable, at any step (the pull that loads
   * the store, the push, the conflict re-pull), is the one fail-closed error naming the config and
   * the server, so a best-effort state writer can report why the record was lost.
   */
  private async asStateWriteError(name: string, error: unknown): Promise<unknown> {
    const { RemoteWriteFailedClosedError, findUnreachable } = await import(
      '../../adapters/remote-config-adapter.js'
    );
    if (error instanceof RemoteWriteFailedClosedError) return error;
    const unreachable = findUnreachable(error);
    return unreachable ? new RemoteWriteFailedClosedError(name, unreachable.apiUrl, error) : error;
  }

  // --- Language Settings ---

  /**
   * The saved language as it was typed, undefined when none is saved. It chooses only the language of the consent texts,
   * and chooseConsentLanguage (../core/context-language.ts) holds the order it is asked in.
   * The local file, never a pull (see readLocalFile): the preAction hook calls this before every command.
   */
  async getLanguage(): Promise<string | undefined> {
    return (await this.readLocalFile())?.defaults?.language;
  }

  async applyDefaults<T extends object>(
    options: T
  ): Promise<T & { team?: string; region?: string; machine?: string }> {
    type Result = T & {
      team?: string;
      region?: string;
      machine?: string;
    };
    const base = { ...options };
    const result = base as Result;
    result.team ??= await this.getTeam();
    result.region ??= await this.getRegion();
    return result;
  }
}
