/**
 * Prune Analysis Service
 *
 * Shared logic for storage prune and machine prune --orphaned-repos.
 * Compares remote GUIDs against all config files to identify orphaned entries.
 */

import { isSealed } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import type { ArchivedRepository, RdcConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { currentRequestContext } from '../core/request-context.js';

const DEFAULT_GRACE_DAYS = 7;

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
  /** Nothing was judged: a config could not be read (warned). */
  refused?: true;
}

interface AnalyzeOptions {
  force?: boolean;
  graceDays?: number;
  /** False for callers with no `--force` option (`repo admin orphan delete`): reasons then name real remedies only. */
  forceAvailable?: boolean;
  /** Skip the hosted run's sentence about images it left: the same run said it already. */
  quietUnknown?: boolean;
  /**
   * `--prune-unknown`: an image another config names stays whatever flag is given, so `force` ends the grace
   * time only, and a config that cannot be read stops the run with it too.
   */
  keepNamed?: boolean;
}

interface ConfigScanResult {
  guidSources: Map<string, string[]>;
  /** GUID -> most recent deletedAt across the deletedRepositories of every readable config */
  archived: Map<string, Date>;
  unreadableConfigs: string[];
  configsRead: string[];
}

/**
 * Record an archive entry, keeping the most recent deletedAt when several configs name the GUID.
 * An unparseable deletedAt is skipped, so it never displaces or shadows a parseable one; a GUID whose
 * every record is unparseable has no archive entry and is judged as never archived.
 */
function recordArchived(
  archived: Map<string, Date>,
  record: { repositoryGuid?: string; deletedAt?: string }
): void {
  if (!record.repositoryGuid || !record.deletedAt) return;
  const at = new Date(record.deletedAt);
  if (Number.isNaN(at.getTime())) return;
  const known = archived.get(record.repositoryGuid);
  if (!known || at > known) archived.set(record.repositoryGuid, at);
}

/** Add a GUID → config-name entry to the sources map. */
function addGuidSource(guidSources: Map<string, string[]>, guid: string, configName: string): void {
  const sources = guidSources.get(guid) ?? [];
  sources.push(configName);
  guidSources.set(guid, sources);
}

/** Read a part of the current config; a failed read stops the prune, since an empty answer would call living images orphans. */
async function readCurrent<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (error) {
    throw new Error(
      t('services.prune.configUnreadable', {
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
}

/** Scan the current config for repository GUIDs via configService. */
async function scanCurrentConfig(
  guidSources: Map<string, string[]>,
  currentConfigName: string
): Promise<void> {
  for (const r of await readCurrent(() => configService.listRepositories())) {
    const guid = r.config.repositoryGuid;
    if (guid) addGuidSource(guidSources, guid, currentConfigName);
  }
}

/** Add every repository GUID a non-current config names to the sources map. */
function addConfigGuids(guidSources: Map<string, string[]>, config: RdcConfig, name: string): void {
  const repos = config.resources?.repositories ?? {};
  for (const family of Object.values(repos)) {
    for (const record of Object.values(family.tags)) {
      const guid = record.repositoryGuid;
      if (guid) addGuidSource(guidSources, guid, name);
    }
  }
}

/** Scan a single non-current config file for repository GUIDs. */
async function scanOtherConfig(
  guidSources: Map<string, string[]>,
  unreadableConfigs: string[],
  archived: Map<string, Date>,
  name: string
): Promise<void> {
  try {
    const config = await configFileStorage.load(name);

    // Check if config is encrypted and repos aren't readable
    if (isSealed(config) && !config.resources?.repositories) {
      unreadableConfigs.push(name);
      return;
    }

    addConfigGuids(guidSources, config, name);
    for (const record of config.resources?.deletedRepositories ?? []) {
      recordArchived(archived, record);
    }
  } catch {
    unreadableConfigs.push(name);
  }
}

/**
 * Scan all config files and collect every referenced repository GUID and archive record.
 * Returns a map of GUID -> list of config names that reference it,
 * plus a list of configs that couldn't be fully read (encrypted without password).
 *
 * For the current config: uses configService (handles encryption + S3 transparently).
 * For other configs: reads raw JSON. If encrypted (has encryptedResources but no readable
 * repositories), marks as unreadable -- prune will refuse to delete unless --force.
 */
async function collectAllConfigGuids(): Promise<ConfigScanResult> {
  const guidSources = new Map<string, string[]>();
  const unreadableConfigs: string[] = [];
  const archived = await collectArchivedGuids();
  const currentConfigName = configService.getCurrentName();

  await scanCurrentConfig(guidSources, currentConfigName);

  // Inside an executor request the session config is the caller's whole universe, and the other config files on the executor's disk belong to other callers: reading them would cross tenants. So an image this config does not know may belong to one of them, and analyzePrune leaves it (`hostedPrune`).
  const configsRead = [currentConfigName];
  const configNames = currentRequestContext() ? [] : await configFileStorage.list();
  for (const name of configNames) {
    if (name === currentConfigName) continue;
    await scanOtherConfig(guidSources, unreadableConfigs, archived, name);
    if (!unreadableConfigs.includes(name)) configsRead.push(name);
  }

  return { guidSources, archived, unreadableConfigs, configsRead };
}

/**
 * Collect archived repos with their deletedAt timestamps from the current config.
 */
async function collectArchivedGuids(): Promise<Map<string, Date>> {
  const archived = new Map<string, Date>();
  for (const repo of await readCurrent(() => configService.listArchivedRepositories())) {
    recordArchived(archived, repo);
  }
  return archived;
}

/** Resolve the grace-day threshold from options or config. No flag shortens it in a hosted run. */
function resolveGraceDays(
  options: AnalyzeOptions,
  config: RdcConfig | null,
  hosted: boolean
): number {
  const configured = config?.defaults?.pruneGraceDays ?? DEFAULT_GRACE_DAYS;
  const asked = options.graceDays ?? configured;
  return hosted ? Math.max(asked, configured) : asked;
}

/**
 * The verdicts of a hosted run. It reads one config, while the machine may hold images of other
 * configs and teams, so only an image this config archived itself, past its grace time, is an orphan.
 */
function hostedPrune(
  remoteGuids: string[],
  scan: ConfigScanResult,
  options: AnalyzeOptions,
  cutoff: Date,
  graceDays: number
): PruneAnalysis {
  const analysis: PruneAnalysis = {
    orphaned: [],
    protected: [],
    configsRead: scan.configsRead,
  };
  let unknown = 0;
  for (const guid of remoteGuids) {
    if (!scan.guidSources.has(guid) && !scan.archived.has(guid)) {
      analysis.protected.push({ guid, reason: NOT_KNOWN });
      unknown += 1;
      continue;
    }
    const { isOrphaned, ...candidate } = classifyGuid(
      guid,
      scan.guidSources,
      scan.archived,
      configService.getCurrentName(),
      cutoff,
      graceDays,
      false,
      false
    );
    if (isOrphaned) analysis.orphaned.push({ guid, reason: 'archived, grace period over' });
    else analysis.protected.push(candidate);
  }
  if (unknown > 0 && !options.quietUnknown) {
    outputService.warn(t('services.prune.unknownLeft', { count: unknown }));
  }
  return analysis;
}

/** The verdict on an image another config names. */
function namedElsewhere(guid: string, sources: string[], canForce: boolean) {
  const remedy = canForce
    ? 'use --force to override'
    : 'remove the entry from that config, then retry';
  return { guid, reason: `exists in ${sources.join(', ')} (${remedy})`, isOrphaned: false };
}

/** Classify a single GUID as orphaned or protected. */
function classifyGuid(
  guid: string,
  allConfigGuids: Map<string, string[]>,
  archivedGuids: Map<string, Date>,
  currentConfigName: string,
  cutoff: Date,
  graceDays: number,
  force: boolean,
  forceAvailable: boolean,
  keepNamed = false
): PruneCandidate & { isOrphaned: boolean } {
  const sources = allConfigGuids.get(guid);

  // Check 1: In current config?
  if (sources?.includes(currentConfigName)) {
    return { guid, reason: `active in ${currentConfigName}`, isOrphaned: false };
  }

  // Check 2: In another config?
  if (sources && sources.length > 0 && (!force || keepNamed)) {
    return namedElsewhere(guid, sources, forceAvailable && !keepNamed);
  }

  // Check 3: Recently archived (within grace period)?
  const archivedAt = archivedGuids.get(guid);
  if (archivedAt && archivedAt > cutoff && !force) {
    const daysAgo = Math.floor((Date.now() - archivedAt.getTime()) / 86400000);
    return {
      guid,
      reason: forceAvailable
        ? `archived ${daysAgo}d ago (grace period: ${graceDays}d, use --force to override)`
        : `archived ${daysAgo}d ago (grace period: ${graceDays}d, retry after it ends)`,
      isOrphaned: false,
    };
  }

  // Orphaned, safe to delete
  return {
    guid,
    reason: sources?.length ? `forced (in ${sources.join(', ')})` : 'not in any config',
    isOrphaned: true,
  };
}

/** Warn about the configs that could not be read. Whether that stops the run: always for `keepNamed`, else unless --force. */
function stoppedByUnreadable(unreadable: string[], options: AnalyzeOptions): boolean {
  if (unreadable.length === 0) return false;
  outputService.warn(
    t('services.prune.unreadableConfigs', {
      count: unreadable.length,
      names: unreadable.join(', '),
    })
  );
  if (options.keepNamed) outputService.warn(t('services.prune.refusingUnknown'));
  else if (options.force) return false;
  else outputService.warn(t('services.prune.refusingPrune'));
  return true;
}

/**
 * Analyze which remote GUIDs are orphaned vs protected.
 *
 * Safety model:
 * 1. In current config's active repos -> protected (keep)
 * 2. In another config's repos -> protected unless --force
 * 3. In any config's deletedRepositories within grace period -> protected unless --force
 * 4. Otherwise -> orphaned (delete)
 *
 * `--prune-unknown` asks with `keepNamed`: rule 2 then holds whatever flag is given.
 *
 * A hosted run follows `hostedPrune` instead. A current config that cannot be read is an error.
 */
export async function analyzePrune(
  remoteGuids: string[],
  options: AnalyzeOptions = {}
): Promise<PruneAnalysis> {
  const config = await configService.getCurrent();
  const hosted = currentRequestContext() !== undefined;
  const graceDays = resolveGraceDays(options, config, hosted);
  const cutoff = new Date(Date.now() - graceDays * 86400000);
  const currentConfigName = configService.getCurrentName();

  const scan = await collectAllConfigGuids();
  if (hosted) return hostedPrune(remoteGuids, scan, options, cutoff, graceDays);
  const { configsRead } = scan;
  if (stoppedByUnreadable(scan.unreadableConfigs, options)) {
    return { orphaned: [], protected: [], configsRead, refused: true };
  }

  const orphaned: PruneCandidate[] = [];
  const protectedItems: PruneCandidate[] = [];

  for (const guid of remoteGuids) {
    const result = classifyGuid(
      guid,
      scan.guidSources,
      scan.archived,
      currentConfigName,
      cutoff,
      graceDays,
      options.force ?? false,
      options.forceAvailable ?? true,
      options.keepNamed
    );
    const { isOrphaned, ...candidate } = result;
    if (isOrphaned) {
      orphaned.push(candidate);
    } else {
      protectedItems.push(candidate);
    }
  }

  return { orphaned, protected: protectedItems, configsRead };
}

/** Structured form of a prune analysis, folded into the single json/yaml document of `machine prune`. */
export interface PruneReport {
  dry_run: boolean;
  orphaned_repos: PruneCandidate[];
  protected_repos: PruneCandidate[];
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
