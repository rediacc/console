/**
 * Whether a move of an app and its forks broke off on the way.
 *
 * The config has the new place of the whole family since the first member arrived, so it cannot say. The machine that the
 * family has left keeps a note of the move, so each machine is asked with the renet that it has.
 */

import type { CutStop, DeletedEntry, MoveState } from './deleted-contract.js';
import { listDeleted } from './deleted-week.js';
import { configMachines } from './kept-disks.js';

/** A machine that an unfinished move of the family has left, and the datastore there. */
export interface Unfinished {
  from: string;
  datastore: string;
}

/** With the note of the move, and the apps that it has left down there. */
type Noted = Unfinished & { move: MoveState; stopped?: CutStop[] };

/** Whether the move of this disk has not ended, wherever it goes. */
export const isMoveOpen = ({ move }: DeletedEntry): boolean =>
  move !== undefined &&
  move !== null &&
  (move.step !== 'started' || move.family.some(({ place }) => place !== 'there'));

const isUnfinished = (entry: DeletedEntry, to: string): boolean =>
  entry.move?.to === to && isMoveOpen(entry);

/** Ask every other machine for a move of one of `guids` to `to`. `silent`: the machines that did not answer in full. */
export async function askUnfinished(
  guids: readonly string[],
  to: string
): Promise<{ unfinished?: Unfinished; silent: string[] }> {
  const { open, silent } = await findMoveTo(guids, to);
  return { ...(open && { unfinished: { from: open.from, datastore: open.datastore } }), silent };
}

/** The same, with the note of the move. */
export async function findMoveTo(
  guids: readonly string[],
  to: string
): Promise<{ open?: Noted; silent: string[] }> {
  const wanted = new Set(guids.map((guid) => guid.toLowerCase()));
  const machines = (await configMachines()).filter((machine) => machine !== to);
  const silent: string[] = [];
  const found = await Promise.all(
    machines.map(async (from): Promise<Noted | undefined> => {
      try {
        const { deleted, error, stopped } = await listDeleted(from, {
          asIs: true,
          olderHasNone: true,
        });
        const open = deleted.find(
          (entry) => wanted.has(entry.guid.toLowerCase()) && isUnfinished(entry, to)
        );
        if (!open && error !== null) silent.push(from);
        if (!open?.move) return undefined;
        return { from, datastore: open.datastore, move: open.move, ...(stopped && { stopped }) };
      } catch {
        silent.push(from);
        return undefined;
      }
    })
  );
  return { open: found.find((one) => one !== undefined), silent };
}
