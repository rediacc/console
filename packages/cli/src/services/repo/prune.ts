/**
 * Prune Analysis Service
 *
 * The one judgement of which repository images on a machine may be deleted, for `machine prune` and
 * `repo admin orphan`. It rests on a reading made for the call: every config of this computer read again from its
 * file, a remote one pulled. An image any of them names is never an orphan, whatever flag is given, and a config that
 * cannot be read refuses the run.
 */

import { hasRemoteConfig, isSealed } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import type { ArchivedRepository, RdcConfig } from '../../types/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { currentRequestConfig, currentRequestContext } from '../core/request-context.js';

const DEFAULT_GRACE_DAYS = 7;
const MS_PER_DAY = 86400000;

/** The reason of an image a hosted run leaves because its config neither names nor archived it. */
const NOT_KNOWN = 'not known to this config';

interface PruneCandidate {
  guid: string;
  reason: string;
}

export interface PruneAnalysis {
  /** GUIDs that will be deleted (not in any config, past grace period) */
  orphaned: PruneCandidate[];
  /** GUIDs that are protected (in a config or within grace period) */
  protected: PruneCandidate[];
  /** The configs the verdicts rest on, the current one first. */
  configsRead: string[];
}

export interface AnalyzeOptions {
  /** End the grace time of archived images now. Nothing else: an image a config names stays. */
  force?: boolean;
  graceDays?: number;
  /** False for callers with no `--force` option (`repo admin orphan delete`): reasons then name real remedies only. */
  forceAvailable?: boolean;
  /** Skip the hosted run's sentence about images it left: the same run said it already. */
  quietUnknown?: boolean;
}

/** What the configs say about images. GUIDs are keys in lowercase: configs and machines may differ in case. */
interface ConfigScanResult {
  guidSources: Map<string, string[]>;
  /** GUID -> most recent deletedAt across every archive; null when no record of it carries a readable date. */
  archived: Map<string, Date | null>;
  /** Grand GUIDs of configured forks: lineages a config still names. */
  lineages: Set<string>;
  configsRead: string[];
}

const keyOf = (guid: string): string => guid.toLowerCase();

/** Record an archive entry, keeping the most recent readable deletedAt when several records name the GUID. */
function recordArchived(
  archived: ConfigScanResult['archived'],
  record: { repositoryGuid?: string; deletedAt?: string }
): void {
  if (!record.repositoryGuid) return;
  const guid = keyOf(record.repositoryGuid);
  const at = new Date(record.deletedAt ?? '');
  const known = archived.get(guid) ?? null;
  if (Number.isNaN(at.getTime())) archived.set(guid, known);
  else if (!known || at > known) archived.set(guid, at);
}

/** Record that `name` names the image of one repository entry, and the lineage it descends from. */
function recordNamed(
  scan: ConfigScanResult,
  record: { repositoryGuid?: string; grandGuid?: string },
  name: string
): void {
  const { repositoryGuid, grandGuid } = record;
  if (grandGuid && grandGuid !== repositoryGuid) scan.lineages.add(keyOf(grandGuid));
  if (!repositoryGuid) return;
  const sources = scan.guidSources.get(keyOf(repositoryGuid)) ?? [];
  if (!sources.includes(name)) sources.push(name);
  scan.guidSources.set(keyOf(repositoryGuid), sources);
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Read a part of the current config; a failed read stops the prune, since an empty answer would call living images orphans. */
async function readCurrent<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    throw new Error(t('services.prune.configUnreadable', { error: messageOf(error) }));
  }
}

/** Record what the running process holds of the current config, a hosted run's slice included. */
async function scanCurrentConfig(scan: ConfigScanResult, name: string): Promise<void> {
  for (const repo of await readCurrent(() => configService.listRepositories())) {
    recordNamed(scan, repo.config, name);
  }
  for (const record of await readCurrent(() => configService.listArchivedRepositories())) {
    recordArchived(scan.archived, record);
  }
}

/** The newest copy of a config: a remote one from its server, since its file is an offline cache or a bare pointer. */
async function newestCopy(name: string): Promise<RdcConfig> {
  const file = await configFileStorage.load(name);
  if (!hasRemoteConfig(file)) return file;
  const { RemoteConfigAdapter } = await import('../../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../../utils/secure-storage.js');
  const store = new RemoteConfigAdapter(file.remote, name, remoteTokenStorage, getSecureStorage());
  return (await store.pull()).config;
}

const REPOSITORY_FIELD = /^\/resources(\/(repositories|deletedRepositories)(\/|$)|$)/;

/** Whether a sealed config may hide repositories: it must list its sealed fields, and none may be a repository's. */
function hidesRepositories(config: RdcConfig): boolean {
  if (!isSealed(config) || config.resources?.repositories) return false;
  const sealed = config.encryption?.encryptedFields;
  return !sealed || Object.keys(sealed).some((pointer) => REPOSITORY_FIELD.test(pointer));
}

/** Read one config of this computer and record what it says. */
async function scanConfig(scan: ConfigScanResult, name: string): Promise<void> {
  const config = await newestCopy(name);
  if (hidesRepositories(config)) throw new Error(t('services.prune.sealedRepositories'));
  for (const family of Object.values(config.resources?.repositories ?? {})) {
    for (const record of Object.values(family.tags)) recordNamed(scan, record, name);
  }
  for (const record of config.resources?.deletedRepositories ?? []) {
    recordArchived(scan.archived, record);
  }
}

/**
 * Read every config again and collect the images they name or archived. The current config is read twice, from the
 * process and from its newest copy: an image only one of the two names is kept as well.
 *
 * @throws when one of them cannot be read: it may name an image.
 */
async function scanConfigs(): Promise<ConfigScanResult> {
  const current = configService.getCurrentName();
  const scan: ConfigScanResult = {
    guidSources: new Map(),
    archived: new Map(),
    lineages: new Set(),
    configsRead: [current],
  };
  await scanCurrentConfig(scan, current);

  // Inside an executor request the session config is the caller's whole universe, and the other config files on the executor's disk belong to other callers: reading them would cross tenants. So an image this config does not know may belong to one of them, and analyzePrune leaves it.
  // A container holds its caller's config in the request alone; a daemon reads its enrolled file again.
  if (currentRequestConfig()) return scan;

  const unreadable: string[] = [];
  // `list` drops the copies this process holds, so each `load` below reads the file.
  const listed = await configFileStorage.list();
  const others = currentRequestContext() ? [] : listed;
  for (const name of new Set([current, ...others])) {
    try {
      await scanConfig(scan, name);
      if (name !== current) scan.configsRead.push(name);
    } catch (error) {
      unreadable.push(`${name} (${messageOf(error)})`);
    }
  }
  if (unreadable.length > 0) {
    throw stateMismatch(
      t('services.prune.unreadableConfigs', {
        count: unreadable.length,
        names: unreadable.join(', '),
      })
    );
  }
  return scan;
}

/** Resolve the grace-day threshold from options or config. No flag shortens it in a hosted run. */
function resolveGraceDays(
  options: AnalyzeOptions,
  config: RdcConfig | null,
  hosted: boolean
): number {
  const configured = config?.defaults?.pruneGraceDays ?? DEFAULT_GRACE_DAYS;
  const asked = options.graceDays ?? configured;
  if (![configured, asked].every((days) => Number.isFinite(days) && days >= 0)) {
    throw stateMismatch(t('commands.machine.prune.badGraceDays'));
  }
  return hosted ? Math.max(asked, configured) : asked;
}

/** Why an archived image stays, or undefined once its grace time is over. A date in the future is not over. */
function heldByGrace(
  archivedAt: Date | null,
  graceDays: number,
  forceAvailable: boolean
): string | undefined {
  if (archivedAt === null) return 'archived without a readable date';
  const age = Date.now() - archivedAt.getTime();
  if (age >= graceDays * MS_PER_DAY) return undefined;
  const daysAgo = Math.max(0, Math.floor(age / MS_PER_DAY));
  const remedy = forceAvailable ? 'use --force to override' : 'retry after it ends';
  return `archived ${daysAgo}d ago (grace period: ${graceDays}d, ${remedy})`;
}

/** Why an image a config names stays, or undefined when none names it. */
function heldByName(guid: string, scan: ConfigScanResult): string | undefined {
  const current = configService.getCurrentName();
  const sources = scan.guidSources.get(keyOf(guid)) ?? [];
  if (sources.includes(current)) return `active in ${current}`;
  if (sources.length > 0) {
    return `exists in ${sources.join(', ')} (remove the entry from that config, then retry)`;
  }
  return scan.lineages.has(keyOf(guid)) ? 'grand lineage of a configured fork' : undefined;
}

/**
 * Analyze which remote GUIDs are orphaned vs protected.
 *
 * Safety model:
 * 1. In a config's active repos, or the grand of a configured fork -> protected, --force or not
 * 2. In any config's deletedRepositories within grace period, or without a readable date -> protected unless --force
 * 3. Otherwise -> orphaned (delete)
 *
 * A hosted run reads one config, while the machine may hold images of other configs and teams: there only an image this
 * config archived itself, past its grace time, is an orphan, and `force` does not end that time.
 *
 * @throws when a config cannot be read, `--force` or not.
 */
export async function analyzePrune(
  remoteGuids: string[],
  options: AnalyzeOptions = {}
): Promise<PruneAnalysis> {
  const hosted = currentRequestContext() !== undefined;
  const graceDays = resolveGraceDays(options, await configService.getCurrent(), hosted);
  const force = !hosted && options.force === true;
  const forceAvailable = !hosted && options.forceAvailable !== false;
  const scan = await scanConfigs();

  const reasonToKeep = (guid: string): string | undefined => {
    const archivedAt = scan.archived.get(keyOf(guid));
    const named = heldByName(guid, scan);
    if (named !== undefined) return named;
    if (archivedAt === undefined) return hosted ? NOT_KNOWN : undefined;
    return force ? undefined : heldByGrace(archivedAt, graceDays, forceAvailable);
  };

  const analysis: PruneAnalysis = { orphaned: [], protected: [], configsRead: scan.configsRead };
  for (const guid of remoteGuids) {
    const reason = reasonToKeep(guid);
    if (reason === undefined) analysis.orphaned.push({ guid, reason: 'not in any config' });
    else analysis.protected.push({ guid, reason });
  }
  const unknown = analysis.protected.filter((item) => item.reason === NOT_KNOWN).length;
  if (unknown > 0 && !options.quietUnknown) {
    outputService.warn(t('services.prune.unknownLeft', { count: unknown }));
  }
  return analysis;
}

/** Structured form of a prune analysis, folded into the single json/yaml document of `machine prune`. */
export interface PruneReport {
  dry_run: boolean;
  orphaned_repos: PruneCandidate[];
  protected_repos: PruneCandidate[];
  /** The GUIDs the run deleted. */
  deleted_repos: string[];
  /** The orphans the run left, each with the reason. */
  skipped_repos: PruneCandidate[];
}

/** Build the structured report of an analysis. */
export function buildPruneReport(
  analysis: Pick<PruneAnalysis, 'orphaned' | 'protected'>,
  dryRun: boolean
): PruneReport {
  return {
    dry_run: dryRun,
    orphaned_repos: analysis.orphaned,
    protected_repos: analysis.protected,
    deleted_repos: [],
    skipped_repos: [],
  };
}

/**
 * Print prune analysis results.
 */
export function printPruneAnalysis(analysis: PruneAnalysis, dryRun: boolean): void {
  if (analysis.protected.length > 0) {
    outputService.info(`Protected (${analysis.protected.length}):`);
    for (const item of analysis.protected) {
      outputService.info(`  ${item.guid.slice(0, 8)}…: ${item.reason}`);
    }
  }

  if (analysis.orphaned.length > 0) {
    outputService.info(`\nOrphaned (${analysis.orphaned.length}):`);
    for (const item of analysis.orphaned) {
      outputService.info(`  ${item.guid.slice(0, 8)}…: ${item.reason}`);
    }
  }

  if (analysis.orphaned.length === 0) {
    outputService.success(t('services.prune.noOrphaned'));
  } else if (dryRun) {
    outputService.warn(`\nDry run: ${analysis.orphaned.length} entries would be deleted`);
  }
}

/**
 * Drop archived records older than ARCHIVE_RETENTION_DAYS and return them. The grace of `machine prune` (7 days, or
 * --grace-days) decides about images on the machine only: a record holds the disk key of its backups, which the server
 * keeps far longer.
 */
export async function purgeExpiredArchives(): Promise<ArchivedRepository[]> {
  const expired = await configService.purgeExpiredArchives();
  if (expired.length > 0) {
    outputService.info(`Purged ${expired.length} expired archived repositories`);
  }

  return expired;
}
