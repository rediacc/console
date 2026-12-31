/**
 * Whose snapshots a purge of one lineage reaches besides the repository's own. An app restored from this one stored its
 * first backups here, until its licence named the app itself, and forks store theirs here for good. And the other way
 * round: where an app's own early snapshots lie when its lineage holds none.
 */

import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import type { RepositoryConfig } from '../types/index.js';
import type { BackupManifestEntry } from './backup-storage.js';

interface StreamRow {
  streamId: string;
  lineageGuid: string;
  repositoryGuid: string | null;
}

/** The snapshots one repository holds in a lineage that is not named after it. */
export interface GuestSnapshots {
  repositoryGuid: string;
  name: string;
  lineageGuid: string;
  lineageName: string;
  count: number;
  oldest: string;
  newest: string;
  /** The server lists a bounded page, so there can be more. */
  atLeast: boolean;
}

/** Every snapshot of a lineage the server lists, newest first, and whether it holds more. */
async function snapshotsOf(lineage: string) {
  const { manifests, total } = await accountServerFetch<{
    manifests: BackupManifestEntry[];
    total?: number;
  }>(`/account/api/v1/backups/manifests?lineage=${encodeURIComponent(lineage)}&limit=500`);
  return { manifests, more: (total ?? manifests.length) > manifests.length };
}

async function streamRows(): Promise<StreamRow[]> {
  const { streams = [] } = await accountServerFetch<{ streams?: StreamRow[] }>(
    '/account/api/v1/backups/status'
  );
  return streams;
}

/**
 * The second lineage whose key can have sealed a listing. renet tries the key of `readFrom`, the lineage the backup lies in, first.
 *
 * An early backup of a restored app lies with those of its source, and the machine can have had the key of the app itself by then: the
 * schedule gives it that one, whatever the licence still names. The other way round, a machine keeps the key it was given, so the first
 * backups in the app's own lineage can be sealed to the key of the source. The config names the lineage that the restore read, or at
 * least the source; for an app that an older rdc restored, the account knows where its first backups lie.
 */
export async function sourceLineageParam(
  repo: RepositoryConfig,
  readFrom: string
): Promise<{ source_lineage?: string }> {
  const lineage = repo.grandGuid ?? repo.repositoryGuid;
  if (readFrom !== lineage) return { source_lineage: lineage };
  const all = await configService.listRepositories();
  const recordOf = (guid: string) =>
    all.find(({ config }) => config.repositoryGuid === guid)?.config;
  // A fork has the key of its app, and the app can have been restored.
  const app = lineage === repo.repositoryGuid ? repo : recordOf(lineage);
  const restored = app?.restored;
  if (restored?.lineage !== undefined) return { source_lineage: restored.lineage };
  if (restored !== undefined) {
    return { source_lineage: recordOf(restored.from)?.grandGuid ?? restored.from };
  }
  try {
    const rows = await streamRows();
    const earlier = rows.find((r) => r.repositoryGuid === lineage && r.lineageGuid !== lineage);
    return earlier ? { source_lineage: earlier.lineageGuid } : {};
  } catch {
    // Only a listing that its own key does not open needs this, and that one then says so.
    return {};
  }
}

async function guests(isWanted: (row: StreamRow) => boolean): Promise<GuestSnapshots[]> {
  const streams = await streamRows();
  const names = await configService.getRepositoryGuidMap();
  const nameOf = (guid: string) => (names[guid] as string | undefined) ?? guid;
  const byOwner = new Map<string, StreamRow[]>();
  for (const row of streams.filter(isWanted)) {
    const key = `${row.repositoryGuid}@${row.lineageGuid}`;
    byOwner.set(key, [...(byOwner.get(key) ?? []), row]);
  }
  const found: GuestSnapshots[] = [];
  for (const rows of byOwner.values()) {
    const { lineageGuid, repositoryGuid } = rows[0];
    const ids = new Set(rows.map((r) => r.streamId));
    const { manifests, more } = await snapshotsOf(lineageGuid);
    const times = manifests
      .filter((m) => ids.has(m.streamId))
      .map((m) => m.createdAt)
      .sort((a, b) => a.localeCompare(b));
    if (times.length === 0) continue;
    found.push({
      repositoryGuid: String(repositoryGuid),
      name: nameOf(String(repositoryGuid)),
      lineageGuid,
      lineageName: nameOf(lineageGuid),
      count: times.length,
      oldest: times[0].slice(0, 10),
      newest: times[times.length - 1].slice(0, 10),
      atLeast: more,
    });
  }
  return found;
}

/** The other repositories with snapshots in this lineage. Throws when the account server cannot say it. */
export const listGuests = (lineage: string): Promise<GuestSnapshots[]> =>
  guests((r) => r.lineageGuid === lineage && !!r.repositoryGuid && r.repositoryGuid !== lineage);

/**
 * The other repositories with snapshots in this lineage, which a purge of it deletes too. An account server that cannot
 * say it is no reason to refuse the purge, but the person is told that nobody looked.
 */
export async function guestsOf(lineage: string): Promise<GuestSnapshots[]> {
  try {
    return await listGuests(lineage);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.backup.purge.othersUnknown', { reason }));
    return [];
  }
}

/** A repository's own snapshots that do not lie under its GUID. Throws when the account server cannot say it. */
export const listEarlier = (repositoryGuid: string): Promise<GuestSnapshots[]> =>
  guests((r) => r.repositoryGuid === repositoryGuid && r.lineageGuid !== repositoryGuid);

/** The same for a purge, which deletes them too. */
export async function earlierOf(name: string, repositoryGuid: string): Promise<GuestSnapshots[]> {
  try {
    return await listEarlier(repositoryGuid);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.backup.purge.elsewhereUnknown', { name, reason }));
    return [];
  }
}

/** Say where they lie, before anything is asked or deleted. */
export function sayEarlier(name: string, earlier: readonly GuestSnapshots[]): void {
  for (const { lineageName: source, count, oldest, newest, atLeast } of earlier) {
    const vars = { name, count: atLeast ? `${count}+` : count, source, oldest, newest };
    outputService.info(t('commands.backup.purge.storedElsewhere', vars));
  }
}

/** Say it before anything is asked or deleted. */
export function warnOfGuests(name: string, others: readonly GuestSnapshots[]): void {
  for (const { name: other, count, oldest, newest, atLeast } of others) {
    const vars = { name, other, count: atLeast ? `${count}+` : count, oldest, newest };
    outputService.warn(t('commands.backup.purge.alsoOthers', vars));
  }
}
