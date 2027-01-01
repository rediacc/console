/**
 * The newest cloud backup of each repository, seen from one machine. An app can have backups from more than one: from where it was
 * before a move, or from a copy of it. What is on this machine is in those of this machine alone.
 */

import { accountServerFetch } from '../account/account-client.js';
import { machineCodesOf, machineNamesByCode } from '../account/machine-codes.js';
import { STATUS_ROUTE, type StreamRow } from './backup-lines.js';

export type NewestBackup =
  | { from: 'here'; at: string }
  /** From a machine that the config knows by another name. */
  | { from: 'elsewhere'; at: string; machine: string }
  /** Nobody can say from which one: the config does not know the code of the machine, or not that of the backup. */
  | { from: 'unknown'; at: string };

/** A backup from here counts before any other, and one that may be from here before one that is not. */
const RANK = { here: 2, unknown: 1, elsewhere: 0 };

const counts = (one: NewestBackup, known: NewestBackup | undefined): boolean =>
  known === undefined ||
  RANK[one.from] > RANK[known.from] ||
  (one.from === known.from && Date.parse(one.at) > Date.parse(known.at));

/** By GUID. A repository without any cloud backup is not in it. Throws when the account server does not answer. */
export async function newestBackupsSeenFrom(machine: string): Promise<Map<string, NewestBackup>> {
  const { streams } = await accountServerFetch<{ streams: StreamRow[] }>(STATUS_ROUTE);
  const [codes, names] = await Promise.all([machineCodesOf(machine), machineNamesByCode()]);
  const whose = (code: string | null, at: string): NewestBackup => {
    if (code === null || codes.length === 0) return { from: 'unknown', at };
    if (codes.includes(code)) return { from: 'here', at };
    const other = names.get(code);
    return other === undefined
      ? { from: 'unknown', at }
      : { from: 'elsewhere', at, machine: other };
  };
  const newest = new Map<string, NewestBackup>();
  for (const { repositoryGuid: guid, machineId, newestSnapshotAt: at } of streams) {
    if (guid === null || at === null) continue;
    const one = whose(machineId, at);
    if (counts(one, newest.get(guid))) newest.set(guid, one);
  }
  return newest;
}
