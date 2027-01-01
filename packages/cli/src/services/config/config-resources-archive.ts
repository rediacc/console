import { DEFAULTS } from '@rediacc/shared/config';
import { type AsideFields, withAside } from '@rediacc/shared/config-slices';
import { repoLineageOf } from '@rediacc/shared/policy';
import type { ArchivedRepository, RepositoryConfig } from '../../types/index.js';
import { notFound, stateMismatch } from '../../utils/cli-exit-error.js';
import {
  assertNoCredentialCollision,
  assertRestoredForkKeyIsExplicit,
  buildArchivedRecord,
  restoreArchivedRecord,
} from './config-resources-resolve.js';

/**
 * Move the archived record with `guid` back into `repos` under `name` (default: its archived name),
 * removing it from `deletedRepos`. `deletedAt` says which record, when two machines keep a disk of one GUID. Both collections are mutated; the caller persists them.
 * Returns the key the repository is live under.
 */
export function takeArchivedRepository(
  repos: Record<string, RepositoryConfig>,
  deletedRepos: ArchivedRepository[],
  guid: string,
  name?: string,
  deletedAt?: string
): string {
  const index = deletedRepos.findIndex(
    (r) => r.repositoryGuid === guid && (deletedAt === undefined || r.deletedAt === deletedAt)
  );
  if (index === -1) throw notFound(`Archived repository with GUID "${guid}" not found`);

  const archived = deletedRepos[index];
  const restoredName = name ?? archived.name;
  assertRestoredForkKeyIsExplicit(archived, restoredName);

  // The store has every record under its tag, so a bare name is looked for, and written, under the one it will have there.
  const tag = restoredName === archived.name ? archived.tag : undefined;
  const key = restoredName.includes(':')
    ? restoredName
    : `${restoredName}:${tag || DEFAULTS.REPOSITORY.TAG}`;
  if (key in repos || restoredName in repos)
    throw stateMismatch(
      `Repository "${restoredName}" already exists. Use --name to specify a different name.`
    );
  const repoConfig = restoreArchivedRecord(archived);
  // This write bypasses addRepository, but the record it makes LIVE is subject to the same GUID-keyed credential map.
  assertNoCredentialCollision(repos, key, repoConfig);
  repos[key] = repoConfig;

  deletedRepos.splice(index, 1);
  return key;
}

/**
 * Take a restore back, as if it had never been: the live entry goes, and `record` is in the archive again as it was. By the
 * GUID, since the name that was asked for need not be the key that the entry got. Both collections are mutated.
 */
export function untakeArchivedRepository(
  repos: Record<string, RepositoryConfig>,
  deletedRepos: ArchivedRepository[],
  record: ArchivedRepository
): void {
  for (const [key, live] of Object.entries(repos)) {
    if (sameGuid(live, record.repositoryGuid)) delete repos[key];
  }
  deletedRepos.push(record);
}

/** What a machine says of one deleted repository: it keeps the disk (`aside`), or does not any more. */
export interface AsideNews {
  guid: string;
  machine: string;
  aside?: AsideFields;
}

const sameGuid = (record: { repositoryGuid: string }, guid: string): boolean =>
  record.repositoryGuid.toLowerCase() === guid.toLowerCase();

/**
 * The archive with what machines say written into it. After a move two machines can have a disk of one GUID, so there is a
 * record for each GUID and machine: a disk that no record names yet gets one, taken from the live entry or from the record of
 * the other machine. A record whose disk is gone loses the mark; it goes when `live` or another record of the same GUID has
 * the same disk key, since it would only be a second one of an app that is known.
 */
export function withAsides(
  records: readonly ArchivedRepository[],
  news: readonly AsideNews[],
  live: Readonly<Record<string, RepositoryConfig>>
): ArchivedRepository[] {
  let next = [...records];
  for (const one of news) next = withNews(next, one, live);
  return next;
}

function withNews(
  records: ArchivedRepository[],
  { guid, machine, aside }: AsideNews,
  live: Readonly<Record<string, RepositoryConfig>>
): ArchivedRepository[] {
  const same = records.filter((r) => sameGuid(r, guid));
  const own = same.find((r) => r.asideOn === machine);
  if (!aside) return own ? withoutDisk(records, own, live) : records;
  const record = own ?? same.find((r) => r.asideOn === undefined);
  if (record) return records.map((r) => (r === record ? withAside(r, aside) : r));
  const made = recordOfSource(records, live, guid, aside);
  return made ? [...records, made] : records;
}

/** The disk of `record` is gone: the record stays without the mark, or goes when its key is held for the same app elsewhere. */
function withoutDisk(
  records: ArchivedRepository[],
  record: ArchivedRepository,
  live: Readonly<Record<string, RepositoryConfig>>
): ArchivedRepository[] {
  const others = [...records.filter((r) => r !== record), ...Object.values(live)];
  return others.some((r) => holdsSame(r, record))
    ? records.filter((r) => r !== record)
    : records.map((r) => (r === record ? withAside(r) : r));
}

const holdsSame = (one: RepositoryConfig, other: RepositoryConfig): boolean =>
  sameGuid(one, other.repositoryGuid) && one.credential === other.credential;

/** A record for the disk that `aside.asideOn` keeps of an app that lives, or is kept, on another machine. */
function recordOfSource(
  records: readonly ArchivedRepository[],
  live: Readonly<Record<string, RepositoryConfig>>,
  guid: string,
  aside: AsideFields
): ArchivedRepository | undefined {
  const deletedAt = new Date().toISOString();
  const placement = { machine: aside.asideOn };
  const entry = Object.entries(live).find(([, config]) => sameGuid(config, guid));
  if (entry) {
    // The entry still names this machine when a delete could not save the config: then it is no second place.
    const [key, config] = entry;
    const home = config.placement && 'machine' in config.placement && config.placement.machine;
    if (home === aside.asideOn) return undefined;
    return buildArchivedRecord(key, { ...config, placement }, { aside });
  }
  const other = records.find((r) => sameGuid(r, guid));
  return other && withAside({ ...other, placement, deletedAt }, aside);
}

/**
 * The archived records `ref` names: by GUID, by `name:tag`, or by a bare name, which matches every tag of it. A caller
 * that deletes must refuse more than one repository; it never picks.
 */
export function findArchivedRepositories(
  records: readonly ArchivedRepository[],
  ref: string
): ArchivedRepository[] {
  const byGuid = records.filter((r) => r.repositoryGuid.toLowerCase() === ref.toLowerCase());
  if (byGuid.length > 0) return byGuid;
  const colon = ref.indexOf(':');
  if (colon === -1) return records.filter((r) => r.name === ref);
  const name = ref.slice(0, colon);
  const tag = ref.slice(colon + 1);
  return records.filter((r) => r.name === name && r.tag === tag);
}

/**
 * The archived records that a command means which acts on one repository. A bare name is the original of its family, as
 * everywhere in rdc: the forks that moved along or were deleted too do not make it unclear. Only without an original do they
 * count, and not even then while `isLive`: a live app of that name is what is meant.
 *
 * `archive purge` destroys a key and takes {@link findArchivedRepositories}, which matches every tag.
 */
export function meantArchived(
  records: readonly ArchivedRepository[],
  ref: string,
  isLive = false
): ArchivedRepository[] {
  const found = findArchivedRepositories(records, ref);
  if (ref.includes(':') || found.some((r) => sameGuid(r, ref))) return found;
  const originals = found.filter((r) => repoLineageOf(r) === 'original');
  if (originals.length > 0) return originals;
  return isLive ? [] : found;
}

/** Whether the time is past until which a machine keeps the disk at least. No time, or one that cannot be read, is not past. */
export const asideIsOver = ({ asideUntil }: Pick<ArchivedRepository, 'asideUntil'>): boolean =>
  asideUntil !== undefined && Date.parse(asideUntil) < Date.now();

export {
  ARCHIVE_RETENTION_DAYS,
  ARCHIVED_FORKS_PER_NAME,
  type AsideFields,
  archiveKeyOf,
  boundArchive,
  expiredRecords,
} from '@rediacc/shared/config-slices';
