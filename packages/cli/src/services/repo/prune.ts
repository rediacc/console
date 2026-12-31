/**
 * Prune Analysis Service
 *
 * The one judgement of which repository images on a machine may be deleted, for `machine prune` and
 * `repo admin orphan`. It rests on a reading made for the call: every config of this computer read again from its
 * file, a remote one pulled. An image any of them names is never an orphan, whatever flag is given, and a config that
 * cannot be read refuses the run.
 */

import { hasRemoteConfig, isSealed } from '@rediacc/shared/config-schema';
import { repoHomeOf } from '@rediacc/shared/config-slices';
import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import type { ArchivedRepository, RdcConfig } from '../../types/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { configService } from '../config/config-resources.js';
import { isSameServer, type Server, serverOf } from '../config/same-server.js';
import { shortArchived } from '../config/short-name.js';
import { outputService } from '../core/output.js';
import { currentRequestConfig, currentRequestContext } from '../core/request-context.js';
import { purgeExpiredRecords } from './kept-disks.js';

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
  /** The machine that has the images. An archived one goes only where it was deleted. */
  machine: string;
  /** The caller named this one image and this machine, so it may go though it was deleted on another one. */
  isNamed?: boolean;
  /** End the grace time of archived images now. Nothing else: an image a config names stays. */
  force?: boolean;
  graceDays?: number;
  /** False for callers with no `--force` option (`repo admin orphan delete`): reasons then name real remedies only. */
  forceAvailable?: boolean;
  /** Skip the hosted run's sentence about images it left: the same run said it already. */
  quietUnknown?: boolean;
  /** The machine's clock in milliseconds (`machineClock`): a fast clock on this computer must not end a grace time. */
  machineNow?: number;
}

/** The clock of the machine a status came from, or undefined when the status carries none. */
export function machineClock(status: Pick<ListResult, 'system'>): number | undefined {
  const seconds = status.system?.system_time;
  return seconds ? seconds * 1000 : undefined;
}

/** What the configs say about images. GUIDs are keys in lowercase: configs and machines may differ in case. */
interface ConfigScanResult {
  guidSources: Map<string, string[]>;
  /** GUID -> most recent deletedAt across every archive; null when no record of it carries a readable date. */
  archived: Map<string, Date | null>;
  /** GUID -> the configs whose archive has it. */
  archivedIn: Map<string, Set<string>>;
  /** GUID -> where each archived record of it says that it was deleted; undefined for a record that does not say. */
  deletedOn: Map<string, (Server | undefined)[]>;
  /** Grand GUID of configured forks -> those forks, as `name:tag in config`: lineages a config still names. */
  lineages: Map<string, Set<string>>;
  /** GUID of an image -> its entry, as `name:tag`. */
  names: Map<string, string>;
  /** GUID of a base copy -> the entry, as `name:tag`, whose push record names it. */
  bases: Map<string, string>;
  configsRead: string[];
}

const keyOf = (guid: string): string => guid.toLowerCase();

/** The server where a repository of `config` was deleted, by its archived record. */
function placeOf(
  record: Partial<ArchivedRepository>,
  config: RdcConfig | null
): Server | undefined {
  const machine = record.asideOn ?? repoHomeOf(record.placement, config?.state);
  return machine === undefined ? undefined : serverOf(config, machine);
}

/** Record an archive entry, keeping the most recent readable deletedAt when several records name the GUID. */
function recordArchived(
  { archived, archivedIn, deletedOn }: ConfigScanResult,
  record: Partial<ArchivedRepository>,
  name: string,
  config: RdcConfig | null
): void {
  if (!record.repositoryGuid) return;
  const guid = keyOf(record.repositoryGuid);
  archivedIn.set(guid, (archivedIn.get(guid) ?? new Set()).add(name));
  deletedOn.set(guid, [...(deletedOn.get(guid) ?? []), placeOf(record, config)]);
  const at = new Date(record.deletedAt ?? '');
  const known = archived.get(guid) ?? null;
  if (Number.isNaN(at.getTime())) archived.set(guid, known);
  else if (!known || at > known) archived.set(guid, at);
}

/** Record that the entry `ref` of config `name` names its image, and the lineage it descends from. */
function recordNamed(
  scan: ConfigScanResult,
  record: { repositoryGuid?: string; grandGuid?: string },
  ref: string,
  name: string
): void {
  const { repositoryGuid, grandGuid } = record;
  if (grandGuid && grandGuid !== repositoryGuid) {
    const forks = scan.lineages.get(keyOf(grandGuid)) ?? new Set();
    scan.lineages.set(keyOf(grandGuid), forks.add(`${ref} in ${name}`));
  }
  if (!repositoryGuid) return;
  scan.names.set(keyOf(repositoryGuid), ref);
  const sources = scan.guidSources.get(keyOf(repositoryGuid)) ?? [];
  if (!sources.includes(name)) sources.push(name);
  scan.guidSources.set(keyOf(repositoryGuid), sources);
}

/** Record the base copies that the push records of a config name. */
function recordBases({ bases }: ConfigScanResult, config: RdcConfig | null): void {
  const records = Object.entries(config?.state?.repos ?? {}).flatMap(([family, tags]) =>
    Object.entries(tags).flatMap(([tag, { pushState = {} }]) =>
      Object.values(pushState).map(({ verifiedBase }) => ({
        ref: `${family}:${tag}`,
        verifiedBase,
      }))
    )
  );
  for (const { ref, verifiedBase } of records) {
    if (verifiedBase) bases.set(keyOf(verifiedBase), ref);
  }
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
    recordNamed(scan, repo.config, repo.name, name);
  }
  const config = await readCurrent(() => configService.getCurrent());
  for (const record of await readCurrent(() => configService.listArchivedRepositories())) {
    recordArchived(scan, record, name, config);
  }
  recordBases(scan, config);
}

/**
 * Every copy of a config that may name an image: its file, and for a remote config the server's too. The file alone may
 * be an old cache or a bare pointer; the server alone misses an edit of the file that was not uploaded yet.
 */
export async function copiesOf(name: string): Promise<RdcConfig[]> {
  const file = await configFileStorage.load(name);
  if (!hasRemoteConfig(file)) return [file];
  const { RemoteConfigAdapter } = await import('../../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../../utils/secure-storage.js');
  const store = new RemoteConfigAdapter(file.remote, name, remoteTokenStorage, getSecureStorage());
  return [file, (await store.pull()).config];
}

const REPOSITORY_FIELD = /^\/resources(\/(repositories|deletedRepositories)(\/|$)|$)/;

/** Whether a sealed config may hide repositories: it must list its sealed fields, and none may be a repository's. */
export function hidesRepositories(config: RdcConfig): boolean {
  if (!isSealed(config) || config.resources?.repositories) return false;
  const sealed = config.encryption?.encryptedFields;
  return !sealed || Object.keys(sealed).some((pointer) => REPOSITORY_FIELD.test(pointer));
}

/** Record what one copy of the config `name` says. */
function recordCopy(scan: ConfigScanResult, config: RdcConfig, name: string): void {
  for (const [family, { tags }] of Object.entries(config.resources?.repositories ?? {})) {
    for (const [tag, record] of Object.entries(tags)) {
      recordNamed(scan, record, `${family}:${tag}`, name);
    }
  }
  for (const record of config.resources?.deletedRepositories ?? []) {
    recordArchived(scan, record, name, config);
  }
  recordBases(scan, config);
}

/** Read one config of this computer and record what each copy of it says. */
async function scanConfig(scan: ConfigScanResult, name: string): Promise<void> {
  for (const config of await copiesOf(name)) {
    if (hidesRepositories(config)) throw new Error(t('services.prune.sealedRepositories'));
    recordCopy(scan, config, name);
  }
}

/**
 * Read every config again and collect the images they name or archived. The current config is read twice, from the
 * process and from its copies: an image only one of them names is kept as well.
 *
 * @throws when one of them cannot be read: it may name an image.
 */
async function scanConfigs(): Promise<ConfigScanResult> {
  const current = configService.getCurrentName();
  const scan: ConfigScanResult = {
    guidSources: new Map(),
    archived: new Map(),
    archivedIn: new Map(),
    deletedOn: new Map(),
    lineages: new Map(),
    names: new Map(),
    bases: new Map(),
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

/** The names of the configs of this computer that have an entry or an archived record of `guid`. Throws when one cannot be read. */
export async function configsThatKnow(guid: string): Promise<string[]> {
  const { guidSources, archivedIn } = await scanConfigs();
  return [
    ...new Set([...(guidSources.get(keyOf(guid)) ?? []), ...(archivedIn.get(keyOf(guid)) ?? [])]),
  ];
}

/** What the configs of this computer say of base copies. GUIDs are in lowercase. */
export interface KnownBases {
  /** Every GUID that is an app, a fork or an archived one in some config. */
  apps: ReadonlySet<string>;
  /** The name of each entry in use, by its GUID. */
  names: ReadonlyMap<string, string>;
  /** The base copies that push records name, each with the entry that was pushed. */
  bases: ReadonlyMap<string, string>;
}

/** Throws when a config cannot be read: it can have an app with the GUID of what looks like a base copy. */
export async function knownBases(): Promise<KnownBases> {
  const { guidSources, archived, names, bases } = await scanConfigs();
  return { apps: new Set([...guidSources.keys(), ...archived.keys()]), names, bases };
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
  { forceAvailable, now }: { forceAvailable: boolean; now: number }
): string | undefined {
  if (archivedAt === null) return 'archived without a readable date';
  const age = now - archivedAt.getTime();
  if (age >= graceDays * MS_PER_DAY) return undefined;
  const daysAgo = Math.max(0, Math.floor(age / MS_PER_DAY));
  const remedy = forceAvailable ? 'use --force to override' : 'retry after it ends';
  return `archived ${daysAgo}d ago (grace period: ${graceDays}d, ${remedy})`;
}

/** What decides about an archived image. */
interface ArchivedImage {
  guid: string;
  machine: string;
  /** The server of `machine`. */
  here: Server;
  places: readonly (Server | undefined)[];
  isNamed: boolean;
  /** Why it stays until its grace time is over. */
  grace: string | undefined;
}

/**
 * Why an archived image stays, or undefined when it may go. A delete speaks for the machine that it ran on. The same image on
 * another one stays until somebody names it there, whatever flag is given, since nobody has deleted that one.
 */
function heldAsArchived(image: ArchivedImage): string | undefined {
  const { guid, machine, here, places, isNamed, grace } = image;
  // In two configs one name can be two servers, so the address has to be the same as well.
  if (places.some((one) => one && one.ip === here.ip && isSameServer(one, here))) return grace;
  const command = `rdc repo admin orphan delete ${guid}@${machine}`;
  const there = places.find((one) => one !== undefined);
  if (there !== undefined) {
    const place = there.machine;
    return isNamed ? undefined : t('services.prune.deletedElsewhere', { place, command });
  }
  return grace ?? (isNamed ? undefined : t('services.prune.placeNotSaid', { command }));
}

/** Why an image a config names stays, or undefined when none names it. */
function heldByName(guid: string, scan: ConfigScanResult): string | undefined {
  const current = configService.getCurrentName();
  const sources = scan.guidSources.get(keyOf(guid)) ?? [];
  if (sources.includes(current)) return `active in ${current}`;
  if (sources.length > 0) {
    return `exists in ${sources.join(', ')} (remove the entry from that config, then retry)`;
  }
  const forks = scan.lineages.get(keyOf(guid));
  if (!forks) return undefined;
  return `grand lineage of a configured fork: ${[...forks].join(', ')} (delete each with 'rdc repo delete' under its config, then retry)`;
}

/**
 * Analyze which remote GUIDs are orphaned vs protected.
 *
 * Safety model:
 * 1. In a config's active repos, or the grand of a configured fork -> protected, --force or not
 * 2. In any config's deletedRepositories, but deleted on another machine, or nobody can say where -> protected, --force or not
 * 3. Deleted on this machine within grace period, or without a readable date -> protected unless --force
 * 4. Otherwise -> orphaned (delete)
 *
 * A hosted run reads one config, while the machine may hold images of other configs and teams: there only an image this
 * config archived itself, past its grace time, is an orphan, and `force` does not end that time.
 *
 * @throws when a config cannot be read, `--force` or not.
 */
export async function analyzePrune(
  remoteGuids: string[],
  options: AnalyzeOptions
): Promise<PruneAnalysis> {
  const hosted = currentRequestContext() !== undefined;
  const config = await configService.getCurrent();
  const { machine, isNamed = false } = options;
  const here = serverOf(config, machine);
  const graceDays = resolveGraceDays(options, config, hosted);
  const force = !hosted && options.force === true;
  const forceAvailable = !hosted && options.forceAvailable !== false;
  const scan = await scanConfigs();
  const now = Math.min(Date.now(), options.machineNow ?? Number.POSITIVE_INFINITY);

  const reasonToKeep = (guid: string): string | undefined => {
    const archivedAt = scan.archived.get(keyOf(guid));
    const named = heldByName(guid, scan);
    if (named !== undefined) return named;
    if (archivedAt === undefined) return hosted ? NOT_KNOWN : undefined;
    const grace = force ? undefined : heldByGrace(archivedAt, graceDays, { forceAvailable, now });
    const places = scan.deletedOn.get(keyOf(guid)) ?? [];
    return heldAsArchived({ guid, machine, here, places, isNamed, grace });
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
  /** The originals that the machine keeps for a while, each until then at the earliest. */
  set_aside_repos: { guid: string; until: string }[];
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
    set_aside_repos: [],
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

/** Name the old records that stay for their disk key; for a person each with the command that deletes it for good. */
export function sayLastKeys(records: readonly ArchivedRepository[]): void {
  if (records.length === 0) return;
  const isAi = isAiAsking();
  outputService.info(t('services.prune.lastKeysKept', { count: records.length }));
  if (!isAi) outputService.info(t('services.prune.lastKeysPurge'));
  for (const record of records) {
    const name = shortArchived(record);
    const guid = record.repositoryGuid;
    const last = isAi ? guid : `rdc repo admin archive purge ${guid}`;
    outputService.info(`  ${name} (${record.deletedAt.slice(0, 10)}): ${last}`);
  }
}

/**
 * Drop archived records older than ARCHIVE_RETENTION_DAYS and return them; the last holder of a disk key stays and is named.
 * The grace of `machine prune` (7 days, or --grace-days) decides about images on the machine only.
 */
export async function purgeExpiredArchives(): Promise<ArchivedRepository[]> {
  const { expired, lastKeys } = await purgeExpiredRecords();
  if (expired.length > 0) {
    outputService.info(`Purged ${expired.length} expired archived repositories`);
  }

  sayLastKeys(lastKeys);
  return expired;
}
