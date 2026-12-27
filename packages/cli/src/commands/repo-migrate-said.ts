/**
 * What `repo migrate` says when a move ends without all of its apps: what became of the app, where each member of its family is,
 * and the one command that goes on. All of it comes from the answers of the machines, never from what this run remembers.
 */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { type BusyWith, busyError } from '../services/executor/busy.js';
import type { ExecuteResult } from '../services/executor/types.js';
import type {
  DeletedEntry,
  DeleteRefusal,
  FamilyMemberState,
  MoveFailed,
  MoveState,
} from '../services/repo/deleted-contract.js';
import { nowCommand } from '../services/repo/deleted-refusal.js';
import { earliestEnd, readRefusal } from '../services/repo/deleted-week.js';
import { exactRef } from '../services/repo/exact-ref.js';
import {
  type Moving,
  moveCommand,
  placesOf,
  readMoveFailed,
  wordsOf,
} from '../services/repo/move.js';
import { olderDiskNext, saysOlderDisk } from '../services/repo/two-disks.js';
import type { NextAction } from '../types/errors.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { namesAtHand } from '../utils/names-at-hand.js';
import { utcTime } from '../utils/utc-time.js';

/** The whole move, as far as a sentence about it needs it. */
export interface MoveOf {
  /** The family in the config. */
  name: string;
  from: string;
  to: string;
  keepSource: boolean;
  members: readonly Moving[];
}

const PLACES: Readonly<
  Record<FamilyMemberState['place'], (about: Record<string, string>) => string>
> = {
  here: (about) => t('commands.repo.migrate.place.here', about),
  between: (about) => t('commands.repo.migrate.place.between', about),
  there: (about) => t('commands.repo.migrate.place.there', about),
  unknown: (about) => t('commands.repo.migrate.place.unknown', about),
};

/** One line for each member: where it is, and its command. */
function sayPlaces(move: MoveOf, family: readonly FamilyMemberState[] | undefined): void {
  const { from, to } = move;
  const unknown = move.members.map(
    ({ guid, name }): FamilyMemberState => ({ guid, name, place: 'unknown', command: null })
  );
  for (const { name, place, command } of family ?? unknown) {
    // A place of a later renet is none that this rdc could explain.
    const say = Object.hasOwn(PLACES, place) ? PLACES[place] : PLACES.unknown;
    const next = command ?? (place === 'here' ? moveCommand(move) : undefined);
    outputService.warn(
      next === undefined
        ? say({ name, from, to })
        : `${say({ name, from, to })} ${t('commands.repo.migrate.place.next', { command: next })}`
    );
  }
}

/** Where every member of a family is, by the old machine; `isSilent`: that one does not answer, so nobody knows. */
export async function sayFamily(
  move: MoveOf,
  { isSilent }: { isSilent: boolean }
): Promise<FamilyMemberState[] | undefined> {
  const family = isSilent ? undefined : await placesOf(move.members);
  if (move.members.length > 1) sayPlaces(move, family);
  return family;
}

/** Refusals of an app that runs nowhere, whose copy never gets its name. What was sent goes, and the disk of the source comes back. */
const WAY_BACK: ReadonlySet<string | undefined> = new Set([
  ...['unsettled', 'no_copy_there', 'not_the_copy'],
]);

/**
 * What the target has against this move, when no repetition of it can help: undefined for every other refusal. The source is not
 * brought back here, since something of the app is on another machine and a person looks at that first.
 */
function nextAtTarget(
  { to }: MoveOf,
  { name, from }: Moving,
  refusal: DeleteRefusal
): NextAction | undefined {
  const app = name.split(':')[0];
  const { movedTo } = refusal;
  if (refusal.code === 'another_there') {
    return {
      summary: t('commands.repo.migrate.next.anotherThere', { name, to }),
      options: [
        {
          description: t('commands.repo.migrate.next.look', { machine: to }),
          run: `rdc repo list --machine ${to}`,
        },
      ],
    };
  }
  if (refusal.code !== 'other_target' && refusal.code !== 'move_undecided') return undefined;
  const isKnown = movedTo !== undefined && movedTo !== null && movedTo !== to;
  return {
    summary: t('commands.repo.migrate.next.otherMove', { name }),
    options: [
      isKnown
        ? {
            description: t('commands.repo.migrate.next.finishOther', { to: movedTo }),
            run: `rdc repo migrate ${app} --to ${movedTo}`,
          }
        : {
            description: t('commands.repo.undelete.seeList'),
            run: `rdc repo deleted list -m ${from}`,
          },
    ],
  };
}

/** The options after a refusal, by its code. `isAside`: the app runs nowhere. */
async function nextOf(
  move: MoveOf,
  member: Moving,
  refusal: DeleteRefusal | undefined,
  isAside: boolean
): Promise<NextAction> {
  const undelete = {
    description: t('commands.repo.migrate.next.undelete', { from: member.from }),
    run: `rdc repo undelete ${member.name}@${member.from}`,
  };
  const again = { description: t('commands.repo.migrate.next.again'), run: moveCommand(move) };
  if (isAside && WAY_BACK.has(refusal?.code)) {
    return { summary: t('commands.repo.migrate.next.wayBack'), options: [undelete] };
  }
  const atTarget = refusal && nextAtTarget(move, member, refusal);
  if (atTarget) return atTarget;
  if (saysOlderDisk(refusal)) {
    return olderDiskNext({ ref: await exactRef(member.name), machine: member.from }, again);
  }
  if (refusal?.code === 'unknown_family') {
    const names = (refusal.unknown ?? []).map(({ name, guid }) => `${name} (${guid})`).join(', ');
    return {
      summary: t('commands.repo.migrate.next.unknownFamily', { names, from: member.from }),
      options: [
        ...(refusal.unknown ?? []).map(({ name, guid }) => ({
          description: t('commands.repo.migrate.next.adopt', { name }),
          run: `rdc repo admin orphan adopt ${guid}@${member.from} --key-of ${move.name}`,
        })),
        again,
      ],
    };
  }
  return { summary: t('commands.repo.migrate.next.goesOn'), options: [again] };
}

/** What became of the app on the machine that it was to leave. */
function stateSentence(member: Moving, failed: MoveFailed | undefined): string | undefined {
  const about = { name: member.name, from: member.from, to: member.to };
  switch (failed?.source) {
    case 'untouched':
      return t('commands.repo.migrate.source.untouched', about);
    case 'restored':
      return t('commands.repo.migrate.source.restored', about);
    case 'stopped':
      return t('commands.repo.migrate.source.stopped', {
        ...about,
        command: `rdc repo up ${member.name}`,
      });
    case 'aside':
      return t('commands.repo.migrate.source.aside', about);
    default:
      return undefined;
  }
}

/** Whether words of a machine begin where a sentence does, after what its engine puts in front of them. */
const isWhole = (words: string): boolean =>
  !/^[)\]},.;:]/.test(words.replace(/^(?:command failed: )?(?:exit status \d+: )?/, ''));

/** The last line of a longer text can begin in the middle of a sentence. Then the state says it all. */
const joined = (words: string, state: string | undefined): string => {
  if (state === undefined) return words;
  return isWhole(words) ? `${words}. ${state}` : state;
};

const placeIn = (
  family: readonly FamilyMemberState[] | undefined,
  { guid }: Moving
): FamilyMemberState['place'] | undefined =>
  family?.find((one) => one.guid.toLowerCase() === guid.toLowerCase())?.place;

/** By the place alone: a start that was refused has not touched the app. */
const sourceBy = (
  family: readonly FamilyMemberState[] | undefined,
  member: Moving
): MoveFailed['source'] | null => (placeIn(family, member) === 'here' ? 'untouched' : null);

/** A copy of `member` that could not begin, since something else has the app there. The refusal as it is, with the app's state. */
export async function moveRefused(
  move: MoveOf,
  member: Moving,
  refused: CliExitError,
  line?: MoveFailed
): Promise<CliExitError> {
  const family = line?.family ?? (await placesOf(move.members));
  if (move.members.length > 1) sayPlaces(move, family);
  const source = line?.source ?? sourceBy(family, member);
  // With a line of the engine its answer says that nothing was stopped.
  const became = source ? { source, family: family ?? [] } : undefined;
  const state = line?.source === 'untouched' ? undefined : stateSentence(member, became);
  const again = { description: t('commands.repo.migrate.next.again'), run: moveCommand(move) };
  const { code, message, exitCode, details, retryable, next } = refused;
  const { overlaps } = refused as { overlaps?: unknown[] };
  const error = new CliExitError(code, state ? `${message} ${state}.` : message, {
    ...{ exitCode, details, retryable },
    next: { summary: t('errors.jobs.waitThenAgain'), options: [...(next?.options ?? []), again] },
    data: { source, family: family ?? null },
  });
  return overlaps ? Object.assign(error, { overlaps }) : error;
}

/** An answer with a code says it itself when nothing was stopped. */
const stateAfter = (
  member: Moving,
  refusal: DeleteRefusal | undefined,
  became: MoveFailed | undefined
): string | undefined =>
  refusal && became?.source === 'untouched' ? undefined : stateSentence(member, became);

/** A machine that is at work with it, without a word about what that is. */
export const busyBy = (
  refusal: DeleteRefusal | undefined,
  machine: string
): BusyWith | undefined =>
  refusal?.code === 'busy' ? { machine, said: refusal.message } : undefined;

/** The error of a job or a call that did not bring `member` over. Says first where every member is. */
export async function moveFailed(
  move: MoveOf,
  member: Moving,
  result: ExecuteResult
): Promise<CliExitError> {
  const refusal = readRefusal(result);
  const line = readMoveFailed(result);
  const by = result.busyWith ?? busyBy(refusal, member.from);
  if (by) return await moveRefused(move, member, busyError(by), line);
  // The line is missing when the job was killed. The source knows all the same.
  const family = line?.family ?? (await placesOf(move.members));
  const isAside = line?.source === 'aside' || placeIn(family, member) === 'between';
  sayPlaces(move, family);
  const became = line ?? (isAside ? { source: 'aside' as const, family: [] } : undefined);
  const message = joined(namesAtHand(wordsOf(result)), stateAfter(member, refusal, became));
  return stateMismatch(message, {
    next: await nextOf(move, member, refusal, isAside),
    data: {
      ...(refusal && { code: refusal.code, unknown: refusal.unknown ?? [] }),
      source: line?.source ?? null,
      family: family ?? null,
    },
  });
}

/** It runs nowhere, and its copy never gets its name: something wrote to the disk after the last copy. */
export function writtenAfterwards({ name, from, to }: Moving, words: string | null): CliExitError {
  return stateMismatch(words ?? t('commands.repo.migrate.written', { name, from, to }), {
    next: {
      summary: t('commands.repo.migrate.next.wayBack'),
      options: [
        {
          description: t('commands.repo.migrate.next.undelete', { from }),
          run: `rdc repo undelete ${name}@${from}`,
        },
      ],
    },
  });
}

/** A deleted disk of the same app takes the one place that the source needs. */
export async function oldDiskHere(
  { name, from }: Moving,
  entry: DeletedEntry
): Promise<CliExitError> {
  const { until } = entry;
  const when = until
    ? utcTime(earliestEnd({ until, earliestEnd: entry.earliestEnd ?? until }))
    : t('commands.repo.admin.archive.purge.noEnd');
  const takeBack = {
    description: t('commands.repo.migrate.next.undelete', { from }),
    run: `rdc repo undelete ${name}@${from}`,
  };
  const giveUp = isAiAsking()
    ? []
    : [
        {
          description: t('commands.repo.migrate.oldThereEnd', { to: from }),
          run: nowCommand(await exactRef(name), from),
        },
      ];
  return stateMismatch(t('commands.repo.migrate.oldHere', { name, from, when }), {
    next: { summary: t('commands.repo.migrate.oldThereNext'), options: [takeBack, ...giveUp] },
  });
}

/** Its move went to another machine than the one of this command. */
export function movedElsewhere(member: Moving, { to, family }: MoveState): CliExitError {
  const own = family.find(({ guid }) => guid.toLowerCase() === member.guid.toLowerCase());
  const about = { name: member.name, from: member.from, to: member.to, there: to };
  return stateMismatch(
    t('commands.repo.migrate.movedElsewhere', about),
    own?.command
      ? {
          next: {
            summary: t('commands.repo.migrate.next.goesOn'),
            options: [{ description: t('commands.repo.migrate.next.again'), run: own.command }],
          },
        }
      : {}
  );
}
