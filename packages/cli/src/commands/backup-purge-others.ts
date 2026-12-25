/**
 * Whose snapshots a purge of one lineage reaches besides the repository's own. An app restored from this one stored its
 * first backups here, until its licence named the app itself, and forks store theirs here for good. And the other way
 * round: where an app's own early snapshots lie when its lineage holds none.
 */

import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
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

async function guests(isWanted: (row: StreamRow) => boolean): Promise<GuestSnapshots[]> {
  const { streams = [] } = await accountServerFetch<{ streams?: StreamRow[] }>(
    '/account/api/v1/backups/status'
  );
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

/**
 * The other repositories with snapshots in this lineage, which a purge of it deletes too. An account server that cannot
 * say it is no reason to refuse the purge, but the person is told that nobody looked.
 */
export async function guestsOf(lineage: string): Promise<GuestSnapshots[]> {
  try {
    return await guests(
      (r) => r.lineageGuid === lineage && !!r.repositoryGuid && r.repositoryGuid !== lineage
    );
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.backup.purge.othersUnknown', { reason }));
    return [];
  }
}

/** Where a repository's snapshots lie when they are not under its own GUID. */
export const elsewhere = (repositoryGuid: string): Promise<GuestSnapshots[]> =>
  guests((r) => r.repositoryGuid === repositoryGuid && r.lineageGuid !== repositoryGuid);

/** Say it before anything is asked or deleted. */
export function warnOfGuests(name: string, others: readonly GuestSnapshots[]): void {
  for (const { name: other, count, oldest, newest, atLeast } of others) {
    const vars = { name, other, count: atLeast ? `${count}+` : count, oldest, newest };
    outputService.warn(t('commands.backup.purge.alsoOthers', vars));
  }
}
