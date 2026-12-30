/**
 * `repo migrate <app> --to <place> --abandon`: give up a move that broke off before the app had left its machine.
 *
 * The app and its forks are where they were. What goes is the copy that waits on the target and has never run, and what the tries
 * have left on both machines. A move that is past its decision is not given up: it is finished, or the app is taken back.
 */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { busyError } from '../services/executor/busy.js';
import type { ExecuteResult } from '../services/executor/types.js';
import type { MoveAbandoned } from '../services/repo/deleted-contract.js';
import { readRefusal } from '../services/repo/deleted-week.js';
import {
  abandonMove,
  askSource,
  type Moving,
  moveCommand,
  wordsOf,
} from '../services/repo/move.js';
import { removeRepoKeyIfDeployed } from '../services/repo/repo-key-deployment.js';
import type { NextAction } from '../types/errors.js';
import { type CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { formatBytes } from '../utils/format.js';
import { namesAtHand } from '../utils/names-at-hand.js';
import { findUnfinished } from './repo-migrate-before.js';
import { busyBy, type MoveOf } from './repo-migrate-said.js';

const namesOf = (members: readonly Moving[]): string => members.map(({ name }) => name).join(', ');

/** The move has come too far to be given up. */
const tooFar = (move: MoveOf, gone: readonly Moving[]): CliExitError =>
  stateMismatch(
    t('commands.repo.migrate.abandon.tooFar', { names: namesOf(gone), from: move.from }),
    { next: goesOn(move) }
  );

const goesOn = (move: MoveOf): NextAction => ({
  summary: t('commands.repo.migrate.next.goesOn'),
  options: [{ description: t('commands.repo.migrate.next.again'), run: moveCommand(move) }],
});

/**
 * Refuse unless the source has every member in its place. All of them are asked before anything is removed: giving up a fork whose
 * app has gone over would leave the family on two machines.
 */
async function assertAllAtHome(move: MoveOf): Promise<void> {
  const gone: Moving[] = [];
  for (const member of move.members) {
    const says = await askSource(member);
    if ('move' in says) {
      gone.push(member);
      continue;
    }
    if (says.is === 'here' || says.is === 'both') continue;
    const reasons = {
      unknown: () => ('reason' in says ? says.reason : ''),
      gone: () => t('commands.repo.migrate.sourceGone'),
      deleted: () => t('commands.repo.migrate.abandon.isDeleted'),
    };
    const about = { name: member.name, from: move.from, reason: reasons[says.is]() };
    throw stateMismatch(t('commands.repo.migrate.abandon.sourceUnknown', about));
  }
  if (gone.length > 0) throw tooFar(move, gone);
}

/** Why the machine did not give up the move of `member`. `done`: those before it, which are settled. */
function notAbandoned(
  move: MoveOf,
  member: Moving,
  result: ExecuteResult,
  done: readonly Moving[]
): CliExitError {
  if (done.length > 0) {
    outputService.warn(
      t('commands.repo.migrate.abandon.partly', { done: namesOf(done), name: member.name })
    );
  }
  const refusal = readRefusal(result);
  const by = result.busyWith ?? busyBy(refusal, move.from);
  // Also while the machine starts the app again after a try that was cut off. Its words say so, and that is no fault.
  if (by) return busyError(by);
  if (refusal) {
    return stateMismatch(refusal.message, {
      ...(refusal.code === 'move_decided' && { next: goesOn(move) }),
      data: { code: refusal.code },
    });
  }
  const { name, to } = member;
  const reason = namesAtHand(wordsOf(result));
  return stateMismatch(t('commands.repo.migrate.abandon.failed', { name, to, reason }), {
    next: {
      summary: t('commands.repo.migrate.abandon.failedNext'),
      options: [
        {
          description: t('commands.repo.migrate.abandon.again'),
          run: `${moveCommand(move)} --abandon`,
        },
      ],
    },
  });
}

function sayAbandoned({ name, from, to }: Moving, { target, source }: MoveAbandoned): void {
  const freed = target.freedBytes + source.freedBytes;
  const isEmpty = !target.dropped && target.bases === 0 && source.bases === 0 && freed === 0;
  outputService.info(
    isEmpty
      ? t('commands.repo.migrate.abandon.nothingLeft', { name, from, to })
      : t('commands.repo.migrate.abandon.cleared', { name, from, to, freed: formatBytes(freed) })
  );
  if (target.lives) {
    outputService.warn(t('commands.repo.migrate.abandon.livesThere', { name, to }));
  }
}

/**
 * Say which of them run, by the answers of the machine. A try that failed puts each one back as it was, so one that does not run was
 * most likely down before it, and nobody is asked to start it. Only after a power cut that can be otherwise, and the machine cannot
 * tell the two apart, so the sentence claims neither.
 */
function sayRunning(from: string, members: readonly { name: string; runs?: boolean | null }[]) {
  const that = (runs: boolean) => members.filter((one) => one.runs === runs);
  const listed = (some: readonly { name: string }[]) => some.map(({ name }) => name).join(', ');
  const commands = (verb: string, some: readonly { name: string }[]) =>
    some.map(({ name }) => `rdc repo ${verb} ${name}`).join(', ');
  const [up, down] = [that(true), that(false)];
  const silent = members.filter(({ runs }) => typeof runs !== 'boolean');
  if (up.length > 0) {
    outputService.success(t('commands.repo.migrate.abandon.runs', { names: listed(up), from }));
  }
  if (down.length > 0) {
    const about = { names: listed(down), from, commands: commands('up', down) };
    outputService.warn(t('commands.repo.migrate.abandon.down', about));
  }
  if (silent.length > 0) {
    const about = { names: listed(silent), from, commands: commands('status', silent) };
    outputService.warn(t('commands.repo.migrate.abandon.stateUnknown', about));
  }
}

/** The key of the app came to the target before its copy did. An app that lives there keeps it. */
async function removeKeyOf({ name, to, guid }: Moving, { target }: MoveAbandoned): Promise<void> {
  if (!target.lives) await removeRepoKeyIfDeployed(name, to, guid);
}

/** Give up the move of an app and its forks to `move.to`. The app comes last, so a call that broke off can be repeated. */
export async function giveUpMove(move: MoveOf, options: { yes?: boolean }): Promise<void> {
  const { name, from, to, members } = move;
  if (from === to) {
    // The config has the place of the target already. Either the app has gone over, or it never had another place.
    const unfinished = await findUnfinished(members, { name, to });
    if (unfinished) throw tooFar({ ...move, from: unfinished.from }, members);
    outputService.info(t('commands.repo.migrate.abandon.livesHere', { name, to }));
    return;
  }
  await assertAllAtHome(move);
  if (options.yes !== true) {
    const { askConfirm } = await import('../utils/prompt.js');
    const about = { names: namesOf(members), from, to };
    if (!(await askConfirm(t('commands.repo.migrate.abandon.confirm', about)))) {
      outputService.info(t('status.cancelled'));
      return;
    }
  }
  const [app, ...forks] = members;
  const done: (Moving & { runs?: boolean | null })[] = [];
  for (const member of [...forks, app]) {
    const answer = await abandonMove(member);
    if ('failed' in answer) throw notAbandoned(move, member, answer.failed, done);
    sayAbandoned(member, answer.abandoned);
    await removeKeyOf(member, answer.abandoned);
    done.push({ ...member, runs: answer.abandoned.app?.runs });
  }
  sayRunning(from, [...done].reverse());
}
