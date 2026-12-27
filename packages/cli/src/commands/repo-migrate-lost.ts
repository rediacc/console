/**
 * The end of a move whose job ended without a word: its machine was reset, the job was killed, or the line to it was cut.
 *
 * After the decision the app runs nowhere until the copy has its name, and neither machine can go on alone: the old one must not
 * start it, and it has no key of its own to the new one. rdc has the key, so it finishes the move. It goes by what the old machine
 * says and by nothing else, and only that machine gives the copy its name, so the app never runs in both places.
 */

import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { setExitCode, writeStderr } from '../services/core/request-context.js';
import { type JobStatus, jobStatusToExecuteResult } from '../services/executor/job-client.js';
import {
  createJobOutputCollector,
  type JobOutputCollector,
} from '../services/executor/job-output-collector.js';
import { renderJobEvent } from '../services/executor/job-remote.js';
import { resumeHint } from '../services/executor/job-resume-hint.js';
import type { ExecuteResult, RenetEvent } from '../services/executor/types.js';
import { type CommandJobOutcome, commandJobStore } from '../services/jobs/command-job.js';
import { waitForJob } from '../services/jobs/job-wait.js';
import { sshWaitDeps } from '../services/jobs/remote-deps.js';
import type { StepRunReport } from '../services/jobs/run-job.js';
import type { Ticket } from '../services/jobs/ticket-store.js';
import type { MovedAnswer } from '../services/repo/deleted-contract.js';
import { readRefusal } from '../services/repo/deleted-week.js';
import {
  LIMIT_MINUTES,
  mayWait,
  passing,
  type Try,
  tryUntilFound,
  type Waited,
} from '../services/repo/machine-again.js';
import { faultOf, machineWords } from '../services/repo/machine-words.js';
import {
  askSource,
  finishMove,
  type Moving,
  moveCommand,
  readMoveFailed,
  type SourceSays,
  wordsOf,
} from '../services/repo/move.js';
import { ERROR_CODES } from '../types/errors.js';
import { EXIT_CODES } from '../types/index.js';
import { CliExitError, stateMismatch } from '../utils/cli-exit-error.js';
import { runAgain } from './repo-migrate-back.js';
import { arrive, reconcileBoth } from './repo-migrate-finish.js';
import type { MigrateTask } from './repo-migrate-job.js';
import { type MoveOf, moveFailed, sayFamily } from './repo-migrate-said.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

/** What was read of the app before its job, for its start at the new home. */
export interface Known {
  alone: boolean;
  settings?: string;
  limits?: string;
}

/**
 * Whether a failed job leaves open what became of the app: it had no time for its line, or it says that the app is given away and
 * nothing has refused. A refusal with a code is an answer.
 */
export const isOpenEnd = (result: ExecuteResult): boolean => {
  if (!mayWait() || result.success || result.busyWith || result.neverSent || readRefusal(result))
    return false;
  const line = readMoveFailed(result);
  return line === undefined || line.source === 'aside';
};

/** Whether nobody saw the end of a job that this command would have seen. Ctrl-C is an order of a person. */
export const isLineCut = (outcome: CommandJobOutcome): boolean => {
  const { exitCode, jobId } = outcome.result;
  if (outcome.kind !== 'pending' || !mayWait()) return false;
  return exitCode === EXIT_CODES.FOLLOW_LOST || (exitCode === 0 && jobId === undefined);
};

const sayWaiting =
  (move: MoveOf, { name }: Moving) =>
  (machine: string, reason: string): void =>
    outputService.warn(
      t('commands.repo.migrate.lost.waiting', {
        name,
        machine,
        reason: machineWords(reason),
        minutes: LIMIT_MINUTES,
        command: moveCommand(move),
      })
    );

/** The waiting is over, and nobody knows how far the move is. Nothing was started. */
async function gaveUp(
  move: MoveOf,
  { name, from }: Moving,
  { ended, silent, reason }: Exclude<Waited<never>, { found: never }>
): Promise<CliExitError> {
  const family = await sayFamily(move, { isSilent: silent === from });
  const about = { name, from, machine: silent, reason: machineWords(reason) };
  const isPerson = ended === 'person';
  return new CliExitError(
    isPerson ? ERROR_CODES.DETACHED : ERROR_CODES.STATE_MISMATCH,
    isPerson
      ? t('commands.repo.migrate.lost.stopped', about)
      : t('commands.repo.migrate.lost.timeOver', { ...about, minutes: LIMIT_MINUTES }),
    {
      retryable: true,
      next: {
        summary: t('commands.repo.migrate.next.goesOn'),
        options: [{ description: t('commands.repo.migrate.next.again'), run: moveCommand(move) }],
      },
      data: { source: null, family: family ?? null },
    }
  );
}

/** The word of the old machine about the app, once it has one. */
async function askOnce(member: Moving): Promise<Try<SourceSays>> {
  try {
    const says = await askSource(member);
    // Right after a start its datastore can be missing still.
    return says.is === 'unknown' ? { silent: member.from, reason: says.reason } : { found: says };
  } catch (error) {
    return { silent: member.from, reason: passing(error) };
  }
}

/** What the tries of the last step have come to, over all of them. */
interface Tries {
  stillOpen: number;
  isSaid: boolean;
}

/** Right after a start something can have the disk open for a moment, or nobody can tell. */
const STILL_OPEN_TRIES = 30;

/**
 * Whether another try of the last step can go well: somebody is at work with the app, or there is no code, which is how a machine
 * looks that did not answer. `not_aside`: the app is somewhere else by now, and the next look says where.
 */
function mayTryAgain(failed: ExecuteResult, tries: Tries): boolean {
  const code = readRefusal(failed)?.code;
  if (code === 'still_open') return ++tries.stillOpen < STILL_OPEN_TRIES;
  const fault = faultOf(failed, code);
  if (fault.kind !== 'refused') return fault.kind !== 'inRdc';
  return fault.code === 'busy' || fault.code === 'not_aside';
}

interface Found {
  says: SourceSays;
  /** The answer of the last step, when it was needed and went well. */
  moved?: MovedAnswer;
  /** The last step was refused for good. */
  refused?: ExecuteResult;
}

/** Ask how far the move is, and take its last step where only that one is missing. An answer that is lost is asked for again. */
async function onceMore(member: Moving, tries: Tries, onAnswer: () => void): Promise<Try<Found>> {
  const asked = await askOnce(member);
  if (!('found' in asked)) return asked;
  onAnswer();
  const says = asked.found;
  if (says.is !== 'decided' || says.move.to !== member.to) return { found: { says } };
  if (!tries.isSaid) {
    const { name, from, to } = member;
    outputService.info(t('commands.repo.migrate.lost.finishes', { name, from, to }));
    outputService.info(t('commands.repo.migrate.finishLong'));
    tries.isSaid = true;
  }
  try {
    const call = await finishMove(member);
    if ('moved' in call) return { found: { says, moved: call.moved } };
    if (!mayTryAgain(call.failed, tries)) return { found: { says, refused: call.failed } };
    return { silent: member.to, reason: wordsOf(call.failed) };
  } catch (error) {
    return { silent: member.from, reason: passing(error) };
  }
}

/** What to do with the word of the machine: bring the app up at its new home, or say what became of it. */
async function settle(
  { move, member, options, ran }: MigrateTask,
  { says, moved, refused }: Found,
  failed: ExecuteResult,
  { settings, limits }: Known
): Promise<void> {
  const { name, from, to } = member;
  if (refused) throw await moveFailed(move, member, refused);
  if (says.is === 'here') {
    outputService.warn(t('commands.repo.migrate.lost.notDecided', { name, from, to }));
    await runAgain([member], ran, { isLeftToEngine: true });
  }
  if (!('move' in says)) throw await moveFailed(move, member, failed);
  if (says.is !== 'written') {
    outputService.info(t('commands.repo.migrate.lost.finished', { name, from, to }));
  }
  const skipDns = options.skipDns === true;
  await arrive({ move, member, skipDns, person: isPersonAtTerminal(), settings, limits, moved });
}

/** Finish the move of one app whose job left it open, or say where the app is. What ran beside it on the source runs there again. */
export async function finishLost(
  task: MigrateTask,
  failed: ExecuteResult,
  known: Known
): Promise<void> {
  const { move, member, ran } = task;
  const { name } = move;
  const { from, to } = member;
  const tries: Tries = { stillOpen: 0, isSaid: false };
  // Once the machine answers, and beside the last step, which can take long. The move has not stopped them, so the engine puts none
  // of them back; a start by their autostart at the same moment is waited for. The config can have their new place already, so the move is the command that starts them for certain.
  let others: Promise<Moving[]> | undefined;
  const startOthers = () =>
    (others ??= leftOnSource(task).then(async (left) => {
      await runAgain(left, ran, { command: moveCommand(move), isLeftToEngine: false });
      return left;
    }));
  const waited = await tryUntilFound(
    () => onceMore(member, tries, () => void startOthers()),
    sayWaiting(move, member)
  );
  if ('ended' in waited) {
    await others;
    throw await gaveUp(move, member, waited);
  }
  try {
    await settle(task, waited.found, failed, known);
  } finally {
    await startOthers();
    if (known.alone && 'move' in waited.found.says) await reconcileBoth(move);
  }
  if (known.alone) {
    outputService.success(t('commands.repo.migrate.complete', { name, from, to }));
  }
  assertNoneLeft(move, member, await startOthers());
}

/** The others of the family that the source still has. One that it does not tell of counts too. */
async function leftOnSource({ move, member }: MigrateTask): Promise<Moving[]> {
  const left: Moving[] = [];
  for (const other of move.members) {
    if (other.guid === member.guid) continue;
    const says = await askSource(other).catch(() => undefined);
    if (!says || says.is === 'here' || says.is === 'unknown') left.push(other);
  }
  return left;
}

/** How often the log of the job may break off while its machine answers. */
const FOLLOWS = 3;

/** Follow it once, to its end or to a Ctrl-C. Undefined: its end cannot be seen. */
async function followOnce(
  { member }: MigrateTask,
  ticket: Ticket,
  seen: JobOutputCollector
): Promise<{ steps: StepRunReport } | { failed: ExecuteResult } | undefined> {
  const store = commandJobStore();
  const stop = new AbortController();
  const onCtrlC = () => stop.abort();
  process.once('SIGINT', onCtrlC);
  try {
    const last = store.find(ticket.requestId) ?? ticket;
    const onEvent = (event: RenetEvent) => {
      seen.consume(event);
      renderJobEvent(event);
    };
    const outcome = await waitForJob(store, last, sshWaitDeps(renderJobEvent), {
      onEvent,
      signal: stop.signal,
    });
    if (outcome.kind === 'finished') {
      const { status, steps } = outcome;
      if (status.state === 'succeeded') return { steps };
      return { failed: jobStatusToExecuteResult(status as JobStatus, 0, seen) };
    }
    if (outcome.kind === 'interrupted') {
      const job = store.find(ticket.requestId)?.jobId ?? ticket.requestId;
      writeStderr(`\n${resumeHint(job, member.from, 'repository_migrate')}\n`);
      setExitCode(EXIT_CODES.DETACHED);
    }
    return undefined;
  } finally {
    process.removeListener('SIGINT', onCtrlC);
  }
}

/**
 * Follow the job again whose line was cut, once its machine answers. Undefined when its end cannot be seen: then the job may have
 * the app still, and its ticket stays.
 */
export async function followAgain(
  task: MigrateTask,
  { ticket }: CommandJobOutcome
): Promise<{ steps: StepRunReport } | { failed: ExecuteResult } | undefined> {
  const { move, member } = task;
  const seen = createJobOutputCollector();
  for (let follow = 0; follow < FOLLOWS; follow++) {
    const waited = await tryUntilFound(() => askOnce(member), sayWaiting(move, member));
    if ('ended' in waited) throw await gaveUp(move, member, waited);
    try {
      return await followOnce(task, ticket, seen);
    } catch (error) {
      passing(error);
    }
  }
  return undefined;
}

/**
 * The rest of a family after the job of one of them was lost. They stay where they are: each further move stops one more app on a
 * machine that has just gone away, and until then they can run there.
 */
function assertNoneLeft(move: MoveOf, arrived: Moving, rest: readonly Moving[]): void {
  if (rest.length === 0) return;
  const { from, to } = move;
  const others = rest.map(({ name }) => name).join(', ');
  throw stateMismatch(
    t('commands.repo.migrate.lost.othersStay', { name: arrived.name, from, to, others }),
    {
      next: {
        summary: t('commands.repo.migrate.next.goesOn'),
        options: [{ description: t('commands.repo.migrate.next.again'), run: moveCommand(move) }],
      },
      data: { arrived: arrived.name, left: rest.map(({ name }) => name) },
    }
  );
}
