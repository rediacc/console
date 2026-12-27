/**
 * The repository archive (`resources.deletedRepositories`): its bound, and the move of one tag of a
 * family into it. Both writers use it: the CLI on its own document, and the applier of a run's
 * `archive` intent (write-intents.ts) on the newest copy of the config.
 */

import type { ArchivedRepository } from '../config-schema/schemas.js';
import { repoLineageOf } from '../policy/repo-lineage.js';

/**
 * How long an archived record is kept before an archive write, `rdc config prune` or `rdc machine prune` drops it: the
 * account server's BACKUP_ORPHAN_RETENTION_DAYS (private/account/src/services/backup-gc.service.ts), which bounds the
 * marked backups there. It says nothing about the disk key in the record. That key can open more than those backups: a
 * copy on another machine or in a storage, or backups that were never marked. So age ends only a record whose key is
 * held elsewhere (`withoutLastKeys`).
 */
export const ARCHIVE_RETENTION_DAYS = 90;

/** The newest fork records an archive write keeps per repository name. */
export const ARCHIVED_FORKS_PER_NAME = 10;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function isForkRecord(record: ArchivedRepository): boolean {
  // An app that was restored holds a credential that may exist nowhere else, so only what `repo fork` made is capped.
  return repoLineageOf(record) === 'fork';
}

/** Whether a machine still keeps the disk of the record, as the record says it. */
const isAside = (record: ArchivedRepository): boolean => record.asideUntil !== undefined;

/** A live entry of the config, as far as the archive asks about it: which disk key it holds. */
export interface KeyHolder {
  credential?: unknown;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The live entries of the repository families of a config, tag by tag. */
export function liveKeyHolders(families: unknown): KeyHolder[] {
  if (!isPlainObject(families)) return [];
  return Object.values(families)
    .flatMap((family) =>
      isPlainObject(family) && isPlainObject(family.tags) ? Object.values(family.tags) : []
    )
    .filter(isPlainObject);
}

const keyOf = ({ credential }: KeyHolder): string | undefined =>
  typeof credential === 'string' && credential !== '' ? credential : undefined;

/**
 * Of the records a bound would drop, the ones that may go: those whose disk key a live entry or a record that stays holds
 * as well. The keys themselves are compared, since a fork can have a key of its own. The oldest goes first, so of records
 * that share a key the newest stays. A record without a key stays, because nothing can be compared.
 */
function withoutLastKeys(
  candidates: readonly ArchivedRepository[],
  records: readonly ArchivedRepository[],
  live: readonly KeyHolder[]
): Set<ArchivedRepository> {
  const keys = [...live, ...records].map(keyOf);
  const holders = new Map(keys.map((key) => [key, keys.filter((k) => k === key).length]));
  const dropped = new Set<ArchivedRepository>();
  const oldestFirst = [...candidates].sort(
    (a, b) => Date.parse(a.deletedAt) - Date.parse(b.deletedAt)
  );
  for (const record of oldestFirst) {
    const key = keyOf(record);
    const count = holders.get(key) ?? 0;
    if (key === undefined || count < 2) continue;
    holders.set(key, count - 1);
    dropped.add(record);
  }
  return dropped;
}

/** The records past ARCHIVE_RETENTION_DAYS: those that may go, and those that stay as the last holder of their disk key. */
export function expiredRecords(
  records: readonly ArchivedRepository[],
  live: readonly KeyHolder[],
  now: number = Date.now()
): { expired: ArchivedRepository[]; lastKeys: ArchivedRepository[] } {
  const cutoff = now - ARCHIVE_RETENTION_DAYS * MS_PER_DAY;
  const old = records.filter((r) => !isAside(r) && Date.parse(r.deletedAt) < cutoff);
  const dropped = withoutLastKeys(old, records, live);
  return {
    expired: old.filter((r) => dropped.has(r)),
    lastKeys: old.filter((r) => !dropped.has(r)),
  };
}

/** The fork records beyond the newest ARCHIVED_FORKS_PER_NAME per repository name. */
function forksPastTheCount(records: readonly ArchivedRepository[]): ArchivedRepository[] {
  const forksByName = new Map<string, ArchivedRepository[]>();
  for (const record of records) {
    // An unparseable deletedAt has no age to rank by, so the record is kept rather than counted toward the cap.
    if (isAside(record) || !isForkRecord(record) || Number.isNaN(Date.parse(record.deletedAt)))
      continue;
    const list = forksByName.get(record.name) ?? [];
    list.push(record);
    forksByName.set(record.name, list);
  }
  return [...forksByName.values()].flatMap((list) =>
    // Newest first; records archived in the same millisecond rank by list position, later appended being newer.
    list
      .map((record, index) => ({ record, index, at: Date.parse(record.deletedAt) }))
      .sort((a, b) => b.at - a.at || b.index - a.index)
      .map((entry) => entry.record)
      .slice(ARCHIVED_FORKS_PER_NAME)
  );
}

/**
 * The archive after an archive write, bounded so a repeated fork/delete or create/delete cycle cannot grow it without limit (vm:check left 663 records named `vmcheck-base` in one config).
 *
 * The archive exists so `repo admin archive restore <guid>` can bring a record back, and so a backup taken before the delete stays decryptable: what a restore needs is the GUID plus the LUKS credential. Records are keyed by GUID, and every create and fork mints a new one, so a repeat never replaces an older record and deduping by GUID bounds nothing. Two rules bound it. A record that holds the only copy of a disk key is dropped by neither, however old it is (`withoutLastKeys`), and only a person's purge ends it:
 *
 * - Of the records older than ARCHIVE_RETENTION_DAYS, those go whose disk key a live entry or a record that stays holds.
 * - Of the fork records beyond the newest ARCHIVED_FORKS_PER_NAME per repository name, those go by the same condition. A fork's backups ride the parent's lineage (repo-delete-settle.ts settleCloudBackups). Grand records are never capped by count.
 *
 * A record whose disk a machine still keeps (`asideUntil`) is never dropped. A disk can be kept without that mark as well,
 * and a write cannot ask the machines; the disk key stays in the config even then.
 *
 * `live` is every live entry of the same config, after the write. A record with an unparseable `deletedAt` is kept. Order is preserved. `rdc config prune --gone-machine-repos` does not apply this: its buckets are selected one by one, and archive expiry belongs to the archives bucket.
 */
export function boundArchive(
  records: readonly ArchivedRepository[],
  live: readonly KeyHolder[],
  now: number = Date.now()
): ArchivedRepository[] {
  const expired = new Set(expiredRecords(records, live, now).expired);
  const fresh = records.filter((r) => !expired.has(r));
  const dropped = withoutLastKeys(forksPastTheCount(fresh), fresh, live);
  return fresh.filter((r) => !dropped.has(r));
}

/**
 * The archive record of tag `tag` of family `name`, from its live record with the family's placement
 * and the tag's runtime flattened in. A direct delete and an `archive` intent both build it here, so
 * the two leave the same record. The deploy secrets of a deleted repository go along only while a machine keeps the disk
 * (`aside`), so that the app can come back as it was. One that nobody has deleted (`config prune`) keeps them too.
 */
export function archivedRecordOf(
  live: Omit<ArchivedRepository, 'name' | 'tag' | 'deletedAt'>,
  name: string,
  tag: string,
  deletedAt: string,
  { aside, isDeleted = true }: ArchiveReason = {}
): ArchivedRepository {
  const { secrets, ...record } = live;
  const keeps = aside !== undefined || !isDeleted;
  return { ...record, ...(keeps && secrets && { secrets }), name, tag, deletedAt, ...aside };
}

/** Why a repository goes into the archive. */
export interface ArchiveReason {
  /** It was deleted, and a machine keeps its disk. */
  aside?: AsideFields;
  /** False: its entry was put away, and nobody has deleted the app. */
  isDeleted?: boolean;
}

/** Where a machine keeps the disk of a deleted repository. */
export interface AsideFields {
  asideUntil: string;
  asideOn: string;
  asideIn?: string;
  /** It could not be set aside after a move, and why. */
  asideLeft?: string;
}

/** The record with its kept disk named by `aside`, or by none; with the disk the deploy secrets of a deleted one go. */
export function withAside(record: ArchivedRepository, aside?: AsideFields): ArchivedRepository {
  const { asideUntil, asideOn, asideIn, asideLeft, secrets, ...rest } = record;
  void [asideOn, asideIn, asideLeft];
  const keeps = aside !== undefined || asideUntil === undefined;
  return { ...rest, ...(keeps && secrets && { secrets }), ...aside };
}

/** The fields of a record that say where its disk is kept, or undefined when none is. */
export function asideFieldsOf(record: Partial<AsideFields>): AsideFields | undefined {
  const { asideUntil, asideOn, asideIn, asideLeft } = record;
  if (asideUntil === undefined || asideOn === undefined) return undefined;
  return {
    asideUntil,
    asideOn,
    ...(asideIn !== undefined && { asideIn }),
    ...(asideLeft !== undefined && { asideLeft }),
  };
}

/** The archive's identity of a record: one GUID can be archived, restored and archived again. */
export const archiveKeyOf = (record: { repositoryGuid: string; deletedAt: string }): string =>
  `${record.repositoryGuid}\u0000${record.deletedAt}`;
