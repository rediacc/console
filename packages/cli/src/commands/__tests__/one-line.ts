/**
 * An account in which the asked repository has exactly one line of snapshots, for tests that are about something else than whose
 * snapshot is read. Which line is taken, and who is asked, is services/backup/__tests__/backup-lines.test.ts.
 */

import type { NamedRepository, snapshotsOf as real } from '../../services/backup/backup-lines.js';

/** What each command asked for, the newest last. */
export const asked: { named: NamedRepository; at: string; anyLine?: boolean; store?: string }[] =
  [];

export const ANCHOR = '20260101T000000Z-aaaaaaaaaaaaaaaa';
export const SNAPSHOT_ID = /^\d{8}T\d{6}Z-[0-9a-f]{16}$/;

let refuse: ((named: NamedRepository) => Promise<void>) | undefined;
/** The next command is refused, after `look` has seen what it asked for. */
export const refuseNext = (look: (named: NamedRepository) => Promise<void>): void => {
  refuse = look;
};

export const snapshotsOf: typeof real = async (named, at, options, lookUp) => {
  asked.push({ named, at, ...options });
  if (refuse) {
    const look = refuse;
    refuse = undefined;
    await look(named);
    throw new Error('has no backup');
  }
  return (store) =>
    SNAPSHOT_ID.test(at) ? Promise.resolve(at) : lookUp(ANCHOR, store, named.lineage);
};

/** Its one line is in the lineage of the config. */
export const backupsElsewhere = (): Promise<never[]> => Promise.resolve([]);
