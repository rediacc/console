/**
 * Resource CRUD methods for self-hosted (local/S3) configs.
 * Extends ConfigServiceBase with machine, storage, repository, and network ID management.
 * All resource access goes through ResourceState, eliminating mode-specific branches.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import type { AccessConfig, Placement, RdcState } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import {
  addMachineSSHConfigEntry,
  removeMachineSSHConfigEntry,
} from '../../remote/vscode/index.js';
import type {
  ArchivedRepository,
  BackupStrategyConfig,
  BackupStrategyDestination,
  CloudProviderConfig,
  ClusterConfig,
  InfraConfig,
  MachineConfig,
  RdcConfig,
  RepositoryConfig,
} from '../../types/index.js';
import { outputService } from '../core/output.js';
import { currentRequestConfig, writeStderr } from '../core/request-context.js';
import {
  applyDestinationRemoval,
  applyDestinationUpsert,
  strategyUpdate,
  withStrategies,
} from './backup-strategy-edits.js';
import { ConfigAccessService, dropAccessBindings, hasAccessBindings } from './config-access.js';
import {
  assertClusterMembersUnique,
  assertUniqueName,
  dropMachineObservations,
  listClustersFromConfig,
  removeCloudProviderFromStore,
  removeClusterFromStore,
  updateClusterInStore,
  writeCloudProviderToStore,
  writeClusterToStore,
} from './config-cluster-logic.js';
import { allocateNetworkIdInStore } from './config-network-id.js';
import {
  type AsideFields,
  type AsideNews,
  archiveKeyOf,
  boundArchive,
  expiredRecords,
  takeArchivedRepository,
  untakeArchivedRepository,
  withAsides,
} from './config-resources-archive.js';
import {
  assertNoCredentialCollision,
  buildArchivedRecord,
  buildGuidMap,
  grandTagsOf,
  resolveDestructiveTargetFromRepos,
  resolveLiveGrandKey,
  resolveRepoKey,
  withGpuDevices,
  withLifecycleGrant,
} from './config-resources-resolve.js';
import { assertFamilyPlace } from './family-place.js';
import { machineNotFoundError, noMachinesError } from './machine-lookup.js';
import type { ResourceState } from './resource-state.js';
import { updateSyncedConfig } from './synced-write.js';

/** Configs whose fallback from a failed SSH pass to the local default key was already reported in this process. */
const warnedPassFallback = new Set<string>();

/**
 * Reject a name the config schema would refuse as a record key, BEFORE the write.
 * Loaded lazily: utils/config-schema imports this module, so a static import would be a cycle.
 */
async function assertValidResourceName(name: string): Promise<void> {
  const { assertResourceName } = await import('../../utils/config-schema.js');
  assertResourceName(name);
}

export { AmbiguousRepoTargetError } from './config-resources-resolve.js';

/** removeMachine of a name the config does not hold; a caller tolerating an already-missing machine tests for this class. */
export class MachineNotFoundError extends Error {
  constructor(readonly machine: string) {
    super(`Machine "${machine}" not found`);
    this.name = 'MachineNotFoundError';
  }
}

class ConfigService extends ConfigAccessService {
  /**
   * The current config. Inside a request-scoped dispatch (the container tier)
   * it is the config decrypted for the session, never a file and never the
   * process-wide remote snapshot.
   */
  override getCurrent(): Promise<RdcConfig | null> {
    const scoped = currentRequestConfig();
    if (scoped) return Promise.resolve(scoped.config);
    return super.getCurrent();
  }

  override getDecryptedConfig(): Promise<RdcConfig | null> {
    const scoped = currentRequestConfig();
    if (scoped) return Promise.resolve(scoped.config);
    return super.getDecryptedConfig();
  }

  /**
   * The resource view, memoized on the REQUEST when a request-scoped config is
   * in force. The process-wide memo on the base class would otherwise hand one
   * tenant's machines to another tenant's concurrent command.
   */
  override async getResourceState(): Promise<ResourceState> {
    const scoped = currentRequestConfig();
    if (!scoped) return super.getResourceState();
    if (!scoped.resourceState) {
      const { LocalResourceState } = await import('./resource-state.js');
      scoped.resourceState = LocalResourceState.load(scoped.config, this.getEffectiveConfigName());
    }
    return scoped.resourceState as ResourceState;
  }

  /**
   * Load the current (or named) config, failing when none is active.
   */
  protected override async requireSelfHosted(configName?: string): Promise<RdcConfig> {
    const config = configName ? await configFileStorage.load(configName) : await this.getCurrent();
    if (!config) throw new Error('No active config');
    return config;
  }

  /**
   * Get local configuration for the current config.
   * Uses ResourceState for mode-agnostic access to machines and SSH keys.
   */
  async getLocalConfig(): Promise<{
    machines: Record<string, MachineConfig | undefined>;
    ssh: { privateKeyPath: string; publicKeyPath?: string };
    sshPrivateKey?: string;
    sshPublicKey?: string;
    /** The member pass certificate for `sshPrivateKey`, when the key is the member pass. */
    sshCertificate?: string;
    renetPath: string;
    cfDnsApiToken?: string;
    certEmail?: string;
    datastoreSize?: string;
  }> {
    const config = await this.requireSelfHosted();
    // cfDnsApiToken is encrypted at rest (v3); read it from a decrypted view.
    const decrypted = (await this.getDecryptedConfig()) ?? config;
    const state = await this.getResourceState();
    const machines = state.getMachines();
    const configName = this.getEffectiveConfigName();

    if (Object.keys(machines).length === 0) {
      throw await noMachinesError(configName);
    }

    // Stored key (until box F7), else the member pass, else the local default key: services/account/ssh-pass.ts. Loaded lazily, so the account client is not imported at module load.
    const { readDefaultSshKey, resolveSshIdentity } = await import('../account/ssh-pass.js');
    const identity = await resolveSshIdentity({
      configName,
      stored: state.getSSH() ?? undefined,
      defaultKey: readDefaultSshKey,
    });
    if (!identity.privateKey) {
      throw new Error(
        `Config "${configName}" has no SSH key configured and no default key found at ~/.ssh/id_rsa or ~/.ssh/id_ed25519` +
          (identity.passFailure ? `; no SSH pass either: ${identity.passFailure}` : '')
      );
    }
    if (identity.passFailure && !warnedPassFallback.has(configName)) {
      warnedPassFallback.add(configName);
      writeStderr(
        `Warning: no SSH pass (${identity.passFailure}); using the local default SSH key.\n`
      );
    }
    const {
      privateKey: sshPrivateKey,
      publicKey: sshPublicKey,
      certificate: sshCertificate,
    } = identity;

    return {
      machines,
      ssh: { privateKeyPath: '' },
      sshPrivateKey,
      sshPublicKey,
      sshCertificate,
      renetPath: config.renetPath ?? DEFAULTS.CONTEXT.RENET_BINARY,
      cfDnsApiToken: decrypted.credentials?.cfDnsApiToken,
      certEmail: config.infra?.certEmail,
      datastoreSize: config.defaults?.datastoreSize,
    };
  }

  async getLocalMachine(machineName: string): Promise<MachineConfig> {
    const localConfig = await this.getLocalConfig();
    const machine = localConfig.machines[machineName];
    if (!machine) {
      throw await machineNotFoundError(machineName, localConfig.machines);
    }
    return machine;
  }

  // ============================================================================
  // Machine CRUD
  // ============================================================================

  async addMachine(machineName: string, config: MachineConfig): Promise<void> {
    await this.requireSelfHosted();
    await assertValidResourceName(machineName);
    assertUniqueName(await this.getCurrent(), machineName);
    await this.writeMachine(machineName, config);
  }

  /** Public writer for materialized cluster members (see config-cluster-ops). */
  async writeClusterMember(machineName: string, config: MachineConfig): Promise<void> {
    await this.requireSelfHosted();
    await this.writeMachine(machineName, config);
  }

  /**
   * Low-level machine write (resource state + SSH config), WITHOUT the
   * cross-resource uniqueness check. Used by addMachine (after the check) and by
   * materializeClusterMachines (whose member names legitimately match their own
   * cluster's projection, so they must not trip the check).
   */
  private async writeMachine(name: string, config: MachineConfig): Promise<void> {
    const state = await this.getResourceState();
    const machines = state.getMachines();
    machines[name] = config;
    await state.setMachines(machines);
    try {
      // Report the path actually written, never a hardcoded ~/.ssh/config_rediacc: under WSL getSSHHome() deliberately resolves to the WINDOWS home (see its doc comment), so the old message sent WSL users to the wrong file.
      const path = addMachineSSHConfigEntry({
        machineName: name,
        host: config.ip,
        port: config.port ?? DEFAULTS.SSH.PORT,
        sshUser: config.user,
        datastore: config.datastore,
      });
      outputService.info(t('commands.config.machine.add.sshConfigWritten', { name, path }));
    } catch (err) {
      outputService.warn(t('commands.config.machine.add.sshConfigFailed', { error: String(err) }));
    }
  }

  async removeMachine(machineName: string): Promise<void> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const machines = state.getMachines();
    if (!(machineName in machines)) throw new MachineNotFoundError(machineName);
    // A removed machine keeps no access-key binding (PLAN-ssh-key-source-ranges Design 4). The
    // bindings go first, so a failed prune leaves the machine in place instead of orphaned bindings.
    const access = (await this.getCurrent())?.access;
    const bound = hasAccessBindings(access, machineName);
    if (bound) await this.updateAccess((current) => dropAccessBindings(current, machineName));

    delete machines[machineName];
    try {
      await state.setMachines(machines);
    } catch (error) {
      // The machine stays, so its bindings come back: neither half of the removal is left applied.
      if (bound && access) await this.restoreAccessAfterFailedRemoval(machineName, access, error);
      throw error;
    }

    // #89, third site of the class (see dropMachineObservations).
    await dropMachineObservations(this.getEffectiveConfigName(), machineName);

    try {
      removeMachineSSHConfigEntry(machineName);
    } catch {
      /* non-fatal */
    }
    outputService.info(t('commands.config.machine.remove.sshConfigCleared', { name: machineName }));
  }

  /** Put the access bucket back after a failed removal; a failed restore must not hide why the removal failed, and says the bindings are gone. */
  private async restoreAccessAfterFailedRemoval(
    machineName: string,
    access: AccessConfig,
    removalError: unknown
  ): Promise<void> {
    try {
      await this.updateAccess(() => access);
    } catch (restoreError) {
      const why = (e: unknown) => (e instanceof Error ? e.message : String(e));
      throw new Error(
        `${why(removalError)}; machine "${machineName}" was kept, but restoring its access-key bindings failed: ${why(restoreError)}`,
        { cause: removalError }
      );
    }
  }

  async listMachines(): Promise<{ name: string; config: MachineConfig }[]> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    return Object.entries(state.getMachines())
      .map(([name, config]) => ({ name, config }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async updateMachine(machineName: string, updates: Partial<MachineConfig>): Promise<void> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const machines = state.getMachines();
    if (!(machineName in machines)) throw new Error(`Machine "${machineName}" not found`);
    machines[machineName] = { ...machines[machineName], ...updates };
    await state.setMachines(machines);
  }

  async setMachineInfra(machineName: string, infra: Partial<InfraConfig>): Promise<void> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const machines = state.getMachines();
    if (!(machineName in machines)) throw new Error(`Machine "${machineName}" not found`);
    machines[machineName] = {
      ...machines[machineName],
      infra: { ...machines[machineName].infra, ...infra },
    };
    await state.setMachines(machines);
  }

  /**
   * Write one key of the v3 `state` bucket (the STATUS half). All writers flow
   * through `updateState`, which never bumps the version counter (R2-F2), so a
   * cert refresh / replica-set record / canary record never dirties the
   * remote-push document.
   */
  async setStateBucket<K extends keyof RdcState>(key: K, value: RdcState[K]): Promise<void> {
    const name = this.getEffectiveConfigName();
    await this.requireSelfHosted(name);
    await configFileStorage.updateState(name, (cfg) => ({
      ...cfg,
      state: { ...(cfg.state ?? {}), [key]: value },
    }));
  }

  async updateConfigFields(updates: { cfDnsApiToken?: string; certEmail?: string }): Promise<void> {
    const name = this.getEffectiveConfigName();
    await this.requireSelfHosted(name);
    await updateSyncedConfig(name, (cfg) => ({
      ...cfg,
      credentials:
        'cfDnsApiToken' in updates
          ? { ...(cfg.credentials ?? {}), cfDnsApiToken: updates.cfDnsApiToken }
          : cfg.credentials,
      infra: {
        ...(cfg.infra ?? {}),
        ...('certEmail' in updates ? { certEmail: updates.certEmail } : {}),
      },
    }));
  }

  // ============================================================================
  // Repository CRUD
  // ============================================================================

  async addRepository(repoName: string, config: RepositoryConfig): Promise<void> {
    await this.requireSelfHosted();
    // The family name is the part before `:tag`; the config schema rejects the whole file on a bad record key, so the name is checked before anything is written.
    await assertValidResourceName(repoName.split(':')[0]);
    const state = await this.getResourceState();
    const repos = state.getRepositories();
    assertNoCredentialCollision(repos, repoName, config);
    await this.placeFamily(repos, repoName, config.placement);
    repos[repoName] = config;
    await state.setRepositories(repos);
  }

  /** Refuse an entry whose family is elsewhere. Where the family's place is not in the config any more, all of it gets the new one. Mutates `repos`. */
  private async placeFamily(
    repos: Record<string, RepositoryConfig>,
    key: string,
    place: Placement | undefined,
    command?: (name: string) => string
  ): Promise<void> {
    const config = (await this.getCurrent()) ?? {};
    if (!assertFamilyPlace(config, repos, { key, place }, command)) return;
    const [family] = key.split(':');
    for (const [name, record] of Object.entries(repos)) {
      if (name.split(':')[0] === family) repos[name] = { ...record, placement: place };
    }
  }

  /** Self-hosted guard, then the ref's config key, the state and the repo map for a mutation that edits one repo in place; throws when the ref names no repo. */
  private async loadRepositoryForWrite(repoRef: string) {
    await this.requireSelfHosted();
    const key = await this.getRepositoryKey(repoRef);
    if (!key) throw new Error(`Repository "${repoRef}" not found`);
    const state = await this.getResourceState();
    return { key, state, repos: state.getRepositories() };
  }

  async removeRepository(repoRef: string): Promise<void> {
    const { key, state, repos } = await this.loadRepositoryForWrite(repoRef);
    delete repos[key];
    await state.setRepositories(repos);
  }

  async listRepositories(): Promise<{ name: string; config: RepositoryConfig }[]> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    return Object.entries(state.getRepositories())
      .map(([name, config]) => ({ name, config }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getRepositoryGuidMap(): Promise<Record<string, string>> {
    const config = await this.getCurrent();
    if (!config) return {};
    const state = await this.getResourceState();
    return buildGuidMap(state.getRepositories());
  }

  /**
   * Resolve a repository reference to its config.
   * Supports: direct key match, and a bare (or `:base`) name, which resolves to
   * the family's grand through its recorded grand pointer, whatever its tag.
   */
  async getRepository(repoRef: string): Promise<RepositoryConfig | undefined> {
    const config = await this.getCurrent();
    if (!config) return undefined;
    const state = await this.getResourceState();
    const repos = state.getRepositories();
    const key = resolveRepoKey(repos, repoRef, grandTagsOf(config.resources?.repositories));
    return key ? repos[key] : undefined;
  }

  /**
   * The live grand a bare name means, for a create's duplicate check: unlike
   * `getRepository`, a family holding only forks of an absent grand has none.
   */
  async getLiveGrand(name: string): Promise<RepositoryConfig | undefined> {
    const config = await this.getCurrent();
    if (!config) return undefined;
    const repos = (await this.getResourceState()).getRepositories();
    const key = resolveLiveGrandKey(repos, name, grandTagsOf(config.resources?.repositories));
    return key ? repos[key] : undefined;
  }

  /**
   * Resolve a repository reference to its actual config dictionary key.
   * Needed for mutation operations (remove, update networkId, etc.).
   */
  async getRepositoryKey(repoRef: string): Promise<string | undefined> {
    const config = await this.getCurrent();
    if (!config) return undefined;
    const state = await this.getResourceState();
    return resolveRepoKey(
      state.getRepositories(),
      repoRef,
      grandTagsOf(config.resources?.repositories)
    );
  }

  /**
   * Strict resolver for destructive commands (repo delete, repo promote,
   * config repository remove, datastore unfork). Fails closed on ambiguity
   * so a bare ref cannot silently hit the wrong repo. See issue #495.
   *
   * - Exact-key match wins (same as `getRepositoryKey`).
   * - For a bare ref, refuses when more than one config key shares the base
   *   name, even if the grand-pointer fallback would otherwise resolve.
   * - For a bare ref that resolves to a fork (grandGuid set and !== guid),
   *   refuses, the operator must say `<name>:<tag>` explicitly so we do not
   *   destroy a fork registered in the grand slot by mistake.
   */
  async resolveDestructiveTarget(
    repoRef: string
  ): Promise<{ key: string; config: RepositoryConfig }> {
    const config = await this.getCurrent();
    if (!config) throw new Error(`Repository "${repoRef}" not found in context`);
    return resolveDestructiveTargetFromRepos(
      (await this.getResourceState()).getRepositories(),
      repoRef,
      grandTagsOf(config.resources?.repositories)
    );
  }

  // ============================================================================
  // Repository Archive (credential preservation on delete)
  // ============================================================================

  /** `aside`: the machine keeps the disk of it, there and until then. */
  async archiveRepository(repoName: string, aside?: AsideFields): Promise<void> {
    const [archived] = await this.archiveRepositories([repoName], aside);
    if (archived === undefined) throw new Error(`Repository "${repoName}" not found`);
  }

  /**
   * Archive several repository entries in one write (a deprovisioned machine's repos):
   * each keeps its GUID and credential in the archive, restorable with `config repository restore`.
   * Keys not in the config are skipped; the archived keys are returned.
   */
  async archiveRepositories(repoKeys: string[], aside?: AsideFields): Promise<string[]> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const repos = state.getRepositories();
    const grands = grandTagsOf((await this.getCurrent())?.resources?.repositories);
    // The store has every entry under its tag. A bare name is the original, and never a fork that is left alone in the family.
    const archived = repoKeys.flatMap(
      (key) => (key in repos ? key : resolveLiveGrandKey(repos, key, grands)) ?? []
    );
    if (archived.length === 0) return [];

    const deletedRepos = state.getDeletedRepositories();
    for (const key of archived) {
      deletedRepos.push(buildArchivedRecord(key, repos[key], { aside }));
      delete repos[key];
    }
    await state.setRepositoriesAndArchive(repos, boundArchive(deletedRepos, Object.values(repos)));
    return archived;
  }

  /**
   * `at`: the time of the delete, which tells two records of one GUID apart. `apart`: the caller has said that others of the family
   * live elsewhere, and settles it (`repo undelete`); anyone else is refused then.
   */
  async restoreArchivedRepository(
    guid: string,
    name?: string,
    at?: string,
    apart = false
  ): Promise<string> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const deletedRepos = state.getDeletedRepositories();
    const repos = state.getRepositories();
    const restoredName = takeArchivedRepository(repos, deletedRepos, guid, name, at);
    if (!apart) {
      await this.placeFamily(
        repos,
        restoredName,
        repos[restoredName].placement,
        (other) => `rdc repo admin archive restore ${guid} --new-name ${other}`
      );
    }
    await state.setRepositoriesAndArchive(repos, deletedRepos);
    return restoredName;
  }

  /** Take back a {@link restoreArchivedRepository}: `record` as it was before. */
  async undoRestore(record: ArchivedRepository): Promise<void> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const [repos, deletedRepos] = [state.getRepositories(), state.getDeletedRepositories()];
    untakeArchivedRepository(repos, deletedRepos, record);
    await state.setRepositoriesAndArchive(repos, deletedRepos);
  }

  async listArchivedRepositories(): Promise<ArchivedRepository[]> {
    await this.requireSelfHosted();
    return (await this.getResourceState()).getDeletedRepositories();
  }

  /** Write into the archive what machines say of deleted repositories (`withAsides`). */
  async setArchivedAside(news: readonly AsideNews[]): Promise<void> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const all = state.getDeletedRepositories();
    const next = withAsides(all, news, state.getRepositories());
    if (JSON.stringify(next) !== JSON.stringify(all)) await state.setDeletedRepositories(next);
  }

  /** Delete exactly these archived records, disk keys included; returns how many went. */
  async purgeArchivedRepositories(records: readonly ArchivedRepository[]): Promise<number> {
    await this.requireSelfHosted();
    const state = await this.getResourceState();
    const all = state.getDeletedRepositories();
    const wanted = new Set(records.map(archiveKeyOf));
    const kept = all.filter((r) => !wanted.has(archiveKeyOf(r)));
    if (kept.length < all.length) await state.setDeletedRepositories(kept);
    return all.length - kept.length;
  }

  /** What age would drop of the archive, and the last holders of a disk key, which stay. Nothing is written. */
  async expiredArchives(): Promise<ReturnType<typeof expiredRecords>> {
    const all = await this.listArchivedRepositories();
    return expiredRecords(all, Object.values((await this.getResourceState()).getRepositories()));
  }

  // ============================================================================
  // Backup Strategy
  // ============================================================================

  async getBackupStrategy(strategyName: string): Promise<BackupStrategyConfig | undefined> {
    const config = await this.requireSelfHosted();
    return config.resources?.backupStrategies?.[strategyName];
  }

  async listBackupStrategies(): Promise<Record<string, BackupStrategyConfig>> {
    const config = await this.requireSelfHosted();
    return config.resources?.backupStrategies ?? {};
  }

  async setBackupStrategy(
    strategyName: string,
    update: Partial<BackupStrategyConfig>,
    recheck?: (before: RdcConfig, after: RdcConfig) => void
  ): Promise<void> {
    await this.editBackupStrategies(strategyUpdate(strategyName, update, recheck));
  }

  async removeBackupStrategy(strategyName: string): Promise<void> {
    await this.editBackupStrategies((strategies) => {
      delete strategies[strategyName];
    });
  }

  async addBackupDestination(strategyName: string, dest: BackupStrategyDestination): Promise<void> {
    const current = await this.requireSelfHosted();
    // Checked up front for the teaching error; the edit below re-checks against the document it is given.
    if (!Object.hasOwn(current.resources?.backupStrategies ?? {}, strategyName)) {
      throw new Error(
        `Backup strategy "${strategyName}" not found. Create it first with: rdc backup strategy set ${strategyName} --cron "..."`
      );
    }
    await this.editBackupStrategies((strategies) =>
      applyDestinationUpsert(strategies, strategyName, dest)
    );
  }

  async removeBackupDestination(strategyName: string, destName: string): Promise<void> {
    await this.editBackupStrategies((strategies) =>
      applyDestinationRemoval(strategies, strategyName, destName)
    );
  }

  /**
   * Edit `resources.backupStrategies` of the active config through the synced write path. `edit`
   * mutates a copy taken from the document being written, so a push that replays after a version
   * conflict applies it to the fresh server copy.
   */
  private async editBackupStrategies(
    edit: (strategies: Record<string, BackupStrategyConfig>, cfg: RdcConfig) => void
  ): Promise<void> {
    const configName = this.getEffectiveConfigName();
    await this.requireSelfHosted(configName);
    await updateSyncedConfig(configName, (cfg) => {
      const strategies: Record<string, BackupStrategyConfig> = {
        ...(cfg.resources?.backupStrategies ?? {}),
      };
      edit(strategies, cfg);
      return withStrategies(cfg, strategies);
    });
  }

  // ============================================================================
  // Cloud Provider CRUD
  // ============================================================================

  async addCloudProvider(name: string, config: CloudProviderConfig): Promise<void> {
    const configName = this.getEffectiveConfigName();
    await this.requireSelfHosted(configName);
    await assertValidResourceName(name);
    await writeCloudProviderToStore(configName, name, config);
  }

  async removeCloudProvider(name: string): Promise<void> {
    const configName = this.getEffectiveConfigName();
    await this.requireSelfHosted(configName);
    await removeCloudProviderFromStore(configName, name);
  }

  async listCloudProviders(): Promise<{ name: string; config: CloudProviderConfig }[]> {
    const config = await this.getCurrent();
    if (!config?.resources?.cloudProviders) return [];
    return Object.entries(config.resources.cloudProviders)
      .map(([name, providerConfig]) => ({ name, config: providerConfig }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ============================================================================
  // Cluster CRUD (non-secret SSH-reachable inventory; members materialize into
  // resources.machines). Cluster records are non-secret so they live in the plain config like cloudProviders, not the encrypted resource state.
  // ============================================================================

  async addCluster(name: string, config: ClusterConfig): Promise<void> {
    const configName = this.getEffectiveConfigName();
    await this.requireSelfHosted(configName);
    await assertValidResourceName(name);
    const current = await this.getCurrent();
    assertUniqueName(current, name);
    assertClusterMembersUnique(current, name, config);
    await writeClusterToStore(configName, name, config);
  }

  async listClusters(): Promise<{ name: string; config: ClusterConfig }[]> {
    return listClustersFromConfig(await this.getCurrent());
  }

  async updateCluster(name: string, updates: Partial<ClusterConfig>): Promise<void> {
    const configName = this.getEffectiveConfigName();
    await this.requireSelfHosted(configName);
    await updateClusterInStore(configName, name, updates);
  }

  async removeCluster(name: string): Promise<void> {
    const configName = this.getEffectiveConfigName();
    await this.requireSelfHosted(configName);
    await removeClusterFromStore(configName, name);
  }

  // ============================================================================
  // Network ID Allocation (per config file)
  // ============================================================================

  allocateNetworkId(options: { floor?: Iterable<number> } = {}): Promise<number> {
    return allocateNetworkIdInStore(this.getEffectiveConfigName(), options);
  }

  /** Mirror a repository's granted CDI device names into `state.repos` (an empty list clears the mirror). */
  async setRepositoryGpuDevices(repoRef: string, devices: string[]): Promise<void> {
    const { key, state, repos } = await this.loadRepositoryForWrite(repoRef);
    repos[key] = withGpuDevices(repos[key], devices);
    await state.setRepositories(repos);
  }

  /** Mirror a repository's lifecycle grant (root, paths) into `state.repos`; the default tier clears the mirror. */
  async setRepositoryLifecycle(
    repoRef: string,
    grant: { root: boolean; paths: string[] }
  ): Promise<void> {
    const { key, state, repos } = await this.loadRepositoryForWrite(repoRef);
    repos[key] = withLifecycleGrant(repos[key], grant);
    await state.setRepositories(repos);
  }
}

export const configService = new ConfigService();
