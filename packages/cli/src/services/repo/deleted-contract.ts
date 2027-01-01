/**
 * What renet says about a deleted repository that is kept for a week and about a move: the answers and the refusals, which
 * the generated contract (@rediacc/shared/renet-contract) does not carry, and the functions that it leaves out.
 *
 * WRITTEN BY HAND. This is the one place that knows those functions. deleted-contract.test.ts fails as soon as the generated
 * contract has one of them: then it goes into RENET_FUNCTION_ACCESS.
 */

import type { RenetAccess } from '../renet/renet-execution.js';

/** Every one brings the current renet: an older one cannot answer. */
export const DELETED_FUNCTIONS = {
  /** The two halves of a move that broke off (move.ts), on the machine that the app leaves. */
  repository_move_finish: { access: 'provision', repository: true },
  repository_move_confirm: { access: 'provision', repository: true },
  /** On the machine that still has the app: a move that broke off before it is given up. */
  repository_move_abandon: { access: 'provision', repository: true },
  /** On the machine that the app goes to: the copy that waits there for its name. */
  repository_arriving_drop: { access: 'provision', repository: true },
} as const satisfies Record<string, { access: RenetAccess; repository: boolean }>;

type DeletedFunction = keyof typeof DELETED_FUNCTIONS;

/** The hand-written entry of a function, or undefined for one of the generated contract. */
export function deletedFunction(
  name: string
): (typeof DELETED_FUNCTIONS)[DeletedFunction] | undefined {
  return Object.hasOwn(DELETED_FUNCTIONS, name)
    ? DELETED_FUNCTIONS[name as DeletedFunction]
    : undefined;
}

// Every field is always there; null is "nobody knows".

/** Ports of the machine that stay reserved for a kept repository, so that it can come back. */
interface ReservedPorts {
  reservedPorts: { port: number; protocol: string }[];
  /** The same as a sentence; null when there is none. */
  reservedPortsText: string | null;
}

/** The answer of `repository_delete_keep`, and of a `repository_delete` that kept an original. */
export interface DeleteKeepAnswer extends ReservedPorts {
  guid: string;
  name: string | null;
  datastore: string;
  /** The end of the week by the clock. */
  until: string;
  /** The earliest time at which it can really end: a machine that was off counts later. */
  earliestEnd: string;
  size: number | null;
  /** What only this disk holds, so what its end frees; null when nobody can tell. */
  sizeOnlyHere: number | null;
  freeBytes: number | null;
  alreadyAside: boolean;
  resumed: boolean;
  problem: DeletedProblem | null;
  problemText: string | null;
}

type DeletedStep = 'moving' | 'aside' | 'ending';
type DeletedProblem =
  | 'no_end'
  | 'note_unreadable'
  | 'not_this_datastore'
  | 'not_this_image'
  | 'ending_failed'
  /** The machine does not count the time there, so the week never ends by itself. */
  | 'not_counted'
  /** A move has stopped it on one machine and did not start it on the other. */
  | 'runs_nowhere'
  /** The datastore takes no more notes. It still ends at `earliestEnd`. */
  | 'note_not_written'
  /** Not of renet: after a move the old disk could not be set aside, and the config says so. */
  | 'not_set_aside';

export interface DeletedEntry extends ReservedPorts {
  guid: string;
  name: string | null;
  datastore: string;
  size: number | null;
  deletedAt: string | null;
  until: string | null;
  earliestEnd: string | null;
  runs: number | null;
  runsNeeded: number | null;
  step: DeletedStep | null;
  reason: string | null;
  /** The machine a migrate took it to. */
  movedTo: string | null;
  /** The move that put it aside; null for a delete. Missing from a renet without the move. */
  move?: MoveState | null;
  /** It stays until a person ends it. */
  endless?: boolean;
  /** The app lives there, and this is an older disk of it. Missing from an older renet, as are the next three. */
  livesHere?: boolean;
  livesHereText?: string | null;
  /** The last write to the disk in use and to this one. Null when nobody can tell, and while the app does not live there. */
  lastWriteHere?: string | null;
  lastWriteAside?: string | null;
  problem: DeletedProblem | null;
  problemText: string | null;
}

export interface DeletedListAnswer {
  deleted: DeletedEntry[];
  /** Why the list is not complete. */
  error: string | null;
  /**
   * Asked about one repository: whether it is on the datastore of the call and not deleted. Null, or missing from an older
   * renet: nobody knows.
   */
  lives?: boolean | null;
  /** Copies of a move that wait for their name; they cannot start. Missing from a renet without the move. */
  arriving?: ArrivingCopy[];
  /** Missing from a renet that does not look for them. */
  stopped?: CutStop[];
}

export interface FamilyMember {
  guid: string;
  name: string;
}

/** `between`: stopped on both machines. `there`: the target has it. */
type MemberPlace = 'here' | 'between' | 'there' | 'unknown';

export interface FamilyMemberState extends FamilyMember {
  place: MemberPlace;
  /** The one command that goes on; null when there is nothing left to do. */
  command: string | null;
}

/**
 * How far the move of one app has come, read by renet from its note on the source.
 * - `decided`: the source is aside, and the copy has no name yet. It runs nowhere.
 * - `written`: the same, and the copy never gets its name, since something wrote to the source after the last copy.
 * - `released`: the target has it, and nobody has said yet that it runs there.
 * - `started`: done.
 */
type MoveStep = 'decided' | 'written' | 'released' | 'started';

export interface MoveState {
  to: string;
  step: MoveStep;
  keepSource: boolean;
  family: FamilyMemberState[];
  needs: UndeleteNeed[];
  /** Whether it ran when it was stopped for the move. Missing from an older renet, as are the next two. */
  ran?: boolean;
  /** When it was stopped for the move, by whichever attempt, and how long ago that was when the machine answered, by its own clock. */
  stoppedAt?: string;
  downForMs?: number;
}

/** An app whose move was cut off after it had stopped the app and before it was decided. Its disk is there, and it is down. */
export interface CutStop extends FamilyMember {
  datastore: string;
  to: string;
  family: FamilyMember[];
  since: string | null;
  /** A person has stopped it since. */
  byOrder: boolean;
  /** The disk there has come since, from a backup for one, and its data can be older. */
  otherDisk?: boolean;
  /** What is so, without a command. */
  fact: string;
  start: string;
  goOn: string;
}

/** A person has stopped such an app, and the note of the move could not take that, on a full disk for example. */
export interface OrderNotNoted {
  cut: CutStop;
  /** The note could not be taken away either: health still names the app, and a later attempt of the move can start it. */
  kept: boolean;
  /** The cause, without a path. */
  error: string;
  text: string;
}

export interface ArrivingCopy {
  guid: string;
  datastore: string;
  size: number | null;
}

/** The source of a move. `aside`: the move is decided, and it does not run there any more. */
type SourceState = 'untouched' | 'restored' | 'stopped' | 'aside';

/** The disk that the source keeps; without an end until the start on the target is confirmed, or for good. */
export type KeptSource = Omit<DeleteKeepAnswer, 'until' | 'earliestEnd'> & {
  until: string | null;
  earliestEnd: string | null;
  endless: boolean;
};

/** The answer of finish and confirm, and `source` in the `migrate_result` line. */
export interface MovedAnswer {
  state: SourceState;
  kept: KeptSource;
  move: MoveState;
}

/** The `migrate_failed` line. */
export interface MoveFailed {
  source: SourceState;
  family: FamilyMemberState[];
  /** The start of the app on that machine, by its GUID. Only with `stopped`, and only while nothing of the family has gone over. */
  start?: string;
  /** That start brings up another disk than the one that was stopped, whose data can be older. */
  otherDisk?: boolean;
}

export interface ArrivingDropAnswer {
  guid: string;
  dropped: boolean;
  /** It has its name on that machine, so it is no waiting copy any more. */
  lives: boolean;
}

/** The answer of `repository_move_abandon`: what went on each side. All zeros when nothing was left. */
export interface MoveAbandoned {
  guid: string;
  /** `lives`: a copy has its name there, from a push. It was not touched. */
  target: { dropped: boolean; lives: boolean; bases: number; freedBytes: number };
  source: { bases: number; freedBytes: number };
  /** Whether it runs on the source at that moment; null when nobody can tell. */
  app?: { runs: boolean | null };
}

/** The answer of `repository_delete_end`. */
export interface DeleteEndAnswer {
  guid: string;
  name: string | null;
  datastore: string;
  size: number | null;
  sizeOnlyHere: number | null;
  freeBytes: number | null;
  now: boolean;
}

/** One line of JSON on standard error, with an exit code that is not 0. */
export interface DeleteRefusal {
  /** `still_open`, `busy`, `is_a_copy` and so on. Handed on as renet says it, a code of a later renet as well. */
  code: string;
  message: string;
  guid: string;
  appStopped: boolean;
  /** The rest is missing in a refusal of a renet from before these fields. */
  name?: string | null;
  datastore?: string;
  earliestEnd?: string | null;
  movedTo?: string | null;
  /** With `old_disk_aside` and `old_disk_undecided`: the last write to the disk in use, and to the older one. */
  lastWriteHere?: string | null;
  lastWriteAside?: string | null;
  /** `unknown_family`: copies of the app on the machine that the call did not name. */
  unknown?: FamilyMember[];
  /** `move_not_finished`: how far the move of the app is, and the command that goes on. Null with every other code. */
  unfinished?: UnfinishedMove | null;
}

interface UnfinishedMove {
  to: string;
  /** `returning`: the app is on its way back here. */
  step: MoveStep | 'returning';
  command: string;
  busy: boolean;
  since: string;
}

export type UndeleteNeed = 'start' | 'licence' | 'autostart' | 'docker_grants' | 'network_id';

/** The answer of `repository_undelete`. It starts nothing. */
export interface UndeleteAnswer {
  guid: string;
  name: string | null;
  datastore: string;
  /** `new` is null when the old number is in use and none was given. */
  networkId: { old: number | null; new: number | null };
  started: boolean;
  /** The files that name the old number, when another one was taken. */
  searched: { done: boolean; complete: boolean; files: string[]; why: string | null };
  needs: UndeleteNeed[];
  /** The grant as an operator had written it. It is not in force. */
  dockerGrants: Record<string, unknown> | null;
  /** That it is back without the limits that it had. An older renet leaves it out. */
  limitsLost?: string | null;
}
