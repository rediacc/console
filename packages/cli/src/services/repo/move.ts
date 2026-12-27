/**
 * What rdc asks the two machines of a move, and how it reads their answers.
 *
 * The machine that the app leaves decides. It puts its disk aside and gives the copy its name, and its note says how far the move
 * of each app has come, also after a reboot. So nothing here goes by what rdc remembers: the source is asked, and an answer that
 * is missing starts nothing on either side.
 */

import { t } from '../../i18n/index.js';
import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { namesAtHand } from '../../utils/names-at-hand.js';
import { getExecutor } from '../executor/executor-factory.js';
import type { ExecuteResult } from '../executor/types.js';
import type {
  ArrivingDropAnswer,
  DeletedEntry,
  DeletedListAnswer,
  FamilyMember,
  FamilyMemberState,
  KeptSource,
  MoveAbandoned,
  MovedAnswer,
  MoveFailed,
  MoveState,
} from './deleted-contract.js';
import {
  entryOf,
  listDeleted,
  objectsIn,
  readRefusal,
  sameGuid,
  saysWeekUnknown,
} from './deleted-week.js';
import { type Fault, faultIn, faultOf, NOT_UNDERSTOOD } from './machine-words.js';
import { olderDiskOf } from './two-disks.js';

/** One app of a move: what goes together, from where to where. `name` is its key in the config. */
export interface Moving extends FamilyMember {
  from: string;
  to: string;
  /** The mount it lies in on `from`; undefined for the default one. */
  datastore?: string;
  debug?: boolean;
}

/** The same command again. It asks the machines first and goes on from where the move stopped. */
export const moveCommand = (move: { name: string; to: string; keepSource: boolean }): string =>
  `rdc repo migrate ${move.name} --to ${move.to}${move.keepSource ? ' --keep-source' : ''}`;

/** What a machine says of an app. */
export type SourceSays =
  /** It is there and may run. */
  | { is: 'here' }
  /** It is there and may run, and an older disk of it lies aside there too. */
  | { is: 'both'; entry: DeletedEntry }
  /** Neither there nor aside. */
  | { is: 'gone' }
  /** Aside by a move, which has come as far as this. */
  | { is: MoveState['step']; entry: DeletedEntry; move: MoveState }
  /** Aside, and not by a move of this kind. */
  | { is: 'deleted'; entry: DeletedEntry }
  | { is: 'unknown'; reason: string };

/** The refusal of a machine whose renet does not know this move. An older one would do another move, which ends in a delete. */
export function engineTooOld(machine: string): CliExitError {
  return stateMismatch(t('services.move.engineTooOld', { machine }), {
    next: {
      summary: t('services.move.engineTooOldNext'),
      options: [
        {
          description: t('commands.repo.delete.weekUnknownSetup'),
          run: `rdc machine setup ${machine}`,
        },
      ],
    },
  });
}

/**
 * The list of a machine about one app. Refuses when its renet does not know this move: it does not have the list at all, or its
 * list says nothing of waiting copies.
 */
export async function listForMove(
  machine: string,
  { guid, datastore, debug }: { guid: string; datastore?: string; debug?: boolean }
): Promise<DeletedListAnswer> {
  const list = await listDeleted(machine, {
    repository: guid,
    datastore,
    debug,
    olderHasNone: true,
  });
  if (list.arriving === undefined) throw engineTooOld(machine);
  return list;
}

/** What the answer of a machine says of the app `guid`. An entry counts also in a list that is not complete. */
export function readSource(list: DeletedListAnswer, guid: string): SourceSays {
  const older = olderDiskOf(list, guid);
  if (older) return { is: 'both', entry: older };
  const entry = entryOf(list, guid);
  if (entry) {
    const { move } = entry;
    return move ? { is: move.step, entry, move } : { is: 'deleted', entry };
  }
  if (list.lives === true) return { is: 'here' };
  if (list.error !== null) return { is: 'unknown', reason: list.error };
  if (list.lives === false) return { is: 'gone' };
  return { is: 'unknown', reason: t('services.move.noWord') };
}

export async function askSource({ guid, from, datastore, debug }: Moving): Promise<SourceSays> {
  return readSource(await listForMove(from, { guid, datastore, debug }), guid);
}

const objectOf = <T>(value: unknown): T | undefined =>
  typeof value === 'object' && value !== null ? (value as T) : undefined;

/** `source` of the `migrate_result` line, or undefined when the line is lost. */
export function readMoved(output: string | undefined, guid: string): MovedAnswer | undefined {
  const lines = objectsIn(output).map((o) => objectOf<{ source?: unknown }>(o.migrate_result));
  const moved = lines.map((line) => objectOf<MovedAnswer>(line?.source)).find(Boolean);
  return moved && sameGuid(moved.kept?.guid, guid) && moved.move ? moved : undefined;
}

/** The `migrate_failed` line, or undefined when the job had no time to write it. */
export function readMoveFailed(
  result: Pick<ExecuteResult, 'stdout' | 'stderr'>
): MoveFailed | undefined {
  const said = [result.stdout, result.stderr].flatMap(objectsIn);
  return said
    .map((o) => objectOf<MoveFailed>(o.migrate_failed))
    .find((failed) => failed !== undefined && Array.isArray(failed.family));
}

const callSource = (
  functionName: 'repository_move_finish' | 'repository_move_confirm' | 'repository_move_abandon',
  { guid, name, from, to, datastore, debug }: Moving
): Promise<ExecuteResult> =>
  getExecutor().execute({
    functionName,
    machineName: from,
    ...(datastore !== undefined && { datastore }),
    // By its GUID: no other one can be meant, and the config need not have it live.
    params: { repository: guid, ...(functionName !== 'repository_move_confirm' && { to }) },
    label: name,
    captureOutput: true,
    // The answer decides what comes next, so `--background` leaves it attached.
    probe: true,
    debug,
  });

/** The answer that proves a step of the move, or the failure of the call. */
export type MoveCall = { moved: MovedAnswer } | { failed: ExecuteResult };

function readCall(moving: Moving, result: ExecuteResult): MoveCall {
  if (saysWeekUnknown(result.error, result.stderr, result.stdout)) throw engineTooOld(moving.from);
  const moved = objectsIn(result.stdout)
    .map((o) => o as unknown as MovedAnswer)
    .find((o) => objectOf(o.move) && sameGuid(objectOf<KeptSource>(o.kept)?.guid, moving.guid));
  if (result.success && moved) return { moved };
  return { failed: result.success ? { ...result, success: false } : result };
}

/** Give the copy on the target its name. Only for an app whose move is `decided`. */
export async function finishMove(moving: Moving): Promise<MoveCall> {
  return readCall(moving, await callSource('repository_move_finish', moving));
}

/** Tell the source that the app runs on the target. Its seven days begin with that. */
export async function confirmMove(moving: Moving): Promise<MoveCall> {
  return readCall(moving, await callSource('repository_move_confirm', moving));
}

/**
 * Give up a move that the source has not decided: the waiting copy on the target goes, and what the tries have left on both
 * machines. The source does it all under the lock of the app, so no move of it can come to its decision meanwhile.
 */
export async function abandonMove(
  moving: Moving
): Promise<{ abandoned: MoveAbandoned } | { failed: ExecuteResult }> {
  const result = await callSource('repository_move_abandon', moving);
  if (saysWeekUnknown(result.error, result.stderr, result.stdout)) throw engineTooOld(moving.from);
  const abandoned = objectsIn(result.stdout)
    .map((o) => o as unknown as MoveAbandoned)
    .find((o) => sameGuid(o.guid, moving.guid) && objectOf(o.target) && objectOf(o.source));
  if (result.success && abandoned) return { abandoned };
  return { failed: result.success ? { ...result, success: false } : result };
}

/** The words of a machine for a failed call. */
export const wordsOf = (result: ExecuteResult): string =>
  readRefusal(result)?.message ??
  result.error ??
  t('services.deletedWeek.noAnswer', { code: result.exitCode });

/**
 * What a machine has of an app that went there, asked anew. `silent` is every answer that is neither a yes nor a no.
 * - `lives`: it has its name there, so it can take new data.
 * - `waiting`: a copy that cannot start.
 * - `nothing`: neither.
 */
export type TargetSays =
  { is: 'lives' | 'waiting' | 'nothing' } | { is: 'silent'; reason: string; fault: Fault };

const silentBy = (error: unknown): TargetSays => ({
  is: 'silent',
  reason: error instanceof Error ? error.message : String(error),
  fault: faultIn(error),
});

export async function askTarget(machine: string, guid: string): Promise<TargetSays> {
  let list: DeletedListAnswer;
  try {
    list = await listDeleted(machine, { repository: guid });
  } catch (error) {
    return silentBy(error);
  }
  if (list.lives === true) return { is: 'lives' };
  if (list.arriving?.some((copy) => sameGuid(copy.guid, guid))) return { is: 'waiting' };
  if (list.lives === false && list.error === null) return { is: 'nothing' };
  return { is: 'silent', reason: list.error ?? t('services.move.noWord'), fault: NOT_UNDERSTOOD };
}

/**
 * Have the target drop the copy that waits there, so that it never gets its name. The machine looks once more under its own lock,
 * so its answer counts and not the one of {@link askTarget}.
 */
export async function dropArriving(
  machine: string,
  { guid, name, debug }: FamilyMember & { debug?: boolean }
): Promise<TargetSays> {
  let result: ExecuteResult;
  try {
    result = await getExecutor().execute({
      functionName: 'repository_arriving_drop',
      machineName: machine,
      // The config can have it in the archive alone, and then nothing turns the name into the GUID.
      params: { repository: guid },
      label: name,
      captureOutput: true,
      probe: true,
      debug,
    });
  } catch (error) {
    return silentBy(error);
  }
  const said = objectsIn(result.stdout).find(
    (o) => sameGuid(o.guid, guid) && typeof o.dropped === 'boolean' && typeof o.lives === 'boolean'
  ) as ArrivingDropAnswer | undefined;
  if (!result.success || !said) {
    const fault = faultOf(result, readRefusal(result)?.code);
    return { is: 'silent', reason: namesAtHand(wordsOf(result)), fault };
  }
  return { is: said.lives ? 'lives' : 'nothing' };
}

/** Where every member is, from the notes on the source. Undefined when it could not say. */
export async function placesOf(
  members: readonly Moving[]
): Promise<FamilyMemberState[] | undefined> {
  const said: SourceSays[] = [];
  for (const member of members) {
    const says = await askSource(member).catch(() => undefined);
    if (says) said.push(says);
  }
  // One that has gone is enough: its note names the whole family.
  const noted = said.find((says) => 'move' in says);
  if (noted && 'move' in noted) return noted.move.family;
  const isHere = ({ is }: SourceSays) => is === 'here' || is === 'both';
  if (said.length < members.length || !said.every(isHere)) return undefined;
  return members.map(({ guid, name }) => ({ guid, name, place: 'here', command: null }));
}
