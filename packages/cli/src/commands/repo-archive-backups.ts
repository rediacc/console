/**
 * Whether the storage has a backup that the disk key of an archived repository opens. The account server's own index is asked, for every
 * lineage such a backup can lie in. What this config recorded of its own runs is not looked at. Only a clear answer is a "no": a token
 * that sees a part of the account, a server that does not answer, or no sign-in at all leave it unknown.
 */

import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import type { ArchivedRepository } from '../types/index.js';
import { listEarlier } from './backup-purge-others.js';
import { lineageOf } from './backup-storage-browse.js';

export type StoredBackups =
  { is: 'stored'; newest: string } | { is: 'none' } | { is: 'unknown'; reason: string };

/**
 * The account server's words for a lineage that it may look into and that has nothing. One that it may not look into gets other words
 * with the same status and code, so the words are what tells them apart. Other words than these are never a "no", and the test holds
 * them against the server's own source.
 */
export const NOTHING_THERE = 'No snapshot matches in this lineage';

/** The day of the newest snapshot of a lineage, one that waits for its delete included; undefined when it has none. */
async function newestIn(lineage: string): Promise<string | undefined> {
  const query = new URLSearchParams({ lineage, anyStream: '1', includeDeleted: '1' });
  try {
    const found = await accountServerFetch<{ createdAt?: unknown }>(
      `/account/api/v1/backups/snapshots/resolve?${query.toString()}`
    );
    if (typeof found.createdAt !== 'string') {
      throw new Error(t('commands.repo.admin.archive.purge.badAnswer'));
    }
    return found.createdAt.slice(0, 10);
  } catch (error) {
    const { status, message } = error as { status?: unknown; message?: unknown };
    if (status === 404 && message === NOTHING_THERE) return undefined;
    throw error;
  }
}

export async function storedBackupsOf(record: ArchivedRepository): Promise<StoredBackups> {
  if (getSubscriptionTokenState().kind !== 'ready') {
    return { is: 'unknown', reason: t('commands.repo.admin.archive.purge.notSignedIn') };
  }
  const { restored } = record;
  // An app that was restored opens the backups of its source as well.
  const lineages = [lineageOf(record), restored?.lineage, restored?.from].filter(
    (one) => one !== undefined
  );
  try {
    const own = await Promise.all([...new Set(lineages)].map(newestIn));
    const earlier = await listEarlier(record.repositoryGuid);
    const days = [...own, ...earlier.map(({ newest }) => newest)].filter(
      (day) => day !== undefined
    );
    const newest = days.sort((a, b) => a.localeCompare(b)).at(-1);
    return newest === undefined ? { is: 'none' } : { is: 'stored', newest };
  } catch (error) {
    return { is: 'unknown', reason: error instanceof Error ? error.message : String(error) };
  }
}
