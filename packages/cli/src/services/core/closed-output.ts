import { AsyncLocalStorage } from 'node:async_hooks';
import { t } from '../../i18n/index.js';
import { EXIT_CODES } from '../../types/index.js';
import { setExitCode } from './request-context.js';

/**
 * What rdc does when the program that reads its output has gone (`rdc repo list | head -1`).
 *
 * That is no error of rdc, so it leaves no hint, no report and no record. What happens next depends on the command:
 * - It only reads (or only follows): its answer has no reader any more, so it ends at once with exit code 0. The shell's
 *   own 141 would turn every script with `set -o pipefail` red for a reader that got all it wanted.
 * - It changes something, or nobody can tell: it goes on without printing, does its last steps and ends with its own
 *   exit code. Work that must not be cut in a reading command (a held lock, a step owed by an earlier job) runs in
 *   {@link uncut}, and the command ends after it.
 *
 * A closed stderr alone ends nothing: the answer of a reading command is on stdout. It only refuses the questions that are
 * shown on stderr, as a closed stdout refuses those on stdout.
 *
 * Output that cannot be written for another reason (`> file` on a full disk) cuts a changing command as little. It goes on
 * to its end, and its exit code is not 0 then, since what it said is incomplete. For a reading command it stays an error.
 */

/** `reads`: ends with its reader. `changes`: runs to its end. */
export type OutputUse = 'reads' | 'changes';

export type OutputStream = 'stdout' | 'stderr';

/** What a started command lets this module say: `quiet` leaves out the hint, `structured` keeps stdout for the parser. */
interface OutputManner {
  quiet?: boolean;
  structured?: boolean;
}

/** Before a command has started only help, usage and version texts are printed. */
let use: OutputUse = 'reads';
let answerUnread = false;
let uncutWork = 0;
/** The exit code of work that had to be finished and has failed while nobody read the answer. */
let failedCode = 0;
/** The {@link uncut} work this one runs in. */
const around = new AsyncLocalStorage<{ running: boolean }>();
let manner: OutputManner = {};
let unreadSaid = false;
let incomplete = false;
/** The write error of a reading command, kept until the work that must not be cut is done. */
let owedError: Error | undefined;
const closed = { stdout: new AbortController(), stderr: new AbortController() };

/** A reader that left data unread answers ECONNRESET where the pipe is a socket (rdc started by a Node program); Windows says EOF. */
const READER_GONE = new Set<string | undefined>(['EPIPE', 'ECONNRESET', 'EOF']);

/** The reader of a pipe has gone, or the terminal itself has. A full disk is neither. */
function isClosedReader(stream: OutputStream, error: NodeJS.ErrnoException): boolean {
  if (READER_GONE.has(error.code)) return true;
  return error.code === 'EIO' && process[stream].isTTY === true;
}

/** Print one line on `stream`, unless rdc does not watch it: an MCP server keeps stdout for its protocol. */
function say(stream: OutputStream, watched: readonly OutputStream[], line: string): void {
  if (!watched.includes(stream) || (stream === 'stdout' && manner.structured)) return;
  process[stream].write(`${line}\n`);
}

/** A changing command whose output cannot be written goes on. That is said once where it still can be, and by the exit code. */
function noteIncomplete(
  stream: OutputStream,
  watched: readonly OutputStream[],
  error: Error
): void {
  if (incomplete) return;
  incomplete = true;
  process.once('exit', () => {
    if (!process.exitCode) setExitCode(EXIT_CODES.GENERAL_ERROR);
  });
  const other = stream === 'stdout' ? 'stderr' : 'stdout';
  say(other, watched, t('errors.outputNotWritten', { stream, message: error.message }));
}

/** The reader has gone and the command goes on: said once, since `rdc repo exec x -- tail -f log | head` would seem to hang. */
function noteUnread(watched: readonly OutputStream[]): void {
  if (unreadSaid || use !== 'changes' || manner.quiet) return;
  unreadSaid = true;
  say('stderr', watched, t('errors.outputNotRead'));
}

/** A write error that is no closed reader. True when the command goes on. */
function survives(stream: OutputStream, watched: readonly OutputStream[], error: Error): boolean {
  if (use === 'changes') {
    noteIncomplete(stream, watched, error);
    return true;
  }
  if (uncutWork > 0) owedError ??= error;
  return uncutWork > 0;
}

function endWhenUnread(): void {
  if (!answerUnread || use === 'changes' || uncutWork > 0) return;
  process.exit(process.exitCode || failedCode);
}

/** Watch the output streams. In a reading command any other write error stays an uncaught error, as it is without a listener. */
export function watchForClosedOutput(
  streams: readonly OutputStream[] = ['stdout', 'stderr']
): void {
  for (const stream of streams) {
    process[stream].on('error', (error: NodeJS.ErrnoException) => {
      if (!isClosedReader(stream, error)) {
        if (survives(stream, streams, error)) return;
        throw error;
      }
      closed[stream].abort();
      if (stream === 'stdout') {
        answerUnread = true;
        noteUnread(streams);
      }
      endWhenUnread();
    });
  }
}

/** Name what the started command does. A process that has begun a change stays with it. */
export function setOutputUse(next: OutputUse, how: OutputManner = {}): void {
  if (use !== 'changes') use = next;
  manner = how;
}

/** Outside the promise of the work, whose own result stands. */
function raiseOwedError(): void {
  if (uncutWork > 0 || !owedError) return;
  const error = owedError;
  owedError = undefined;
  process.nextTick(() => {
    throw error;
  });
}

function settle(): void {
  uncutWork -= 1;
  raiseOwedError();
}

function exitCodeOf(error: unknown): number {
  const code = (error as { exitCode?: unknown } | undefined)?.exitCode;
  return typeof code === 'number' && code > 0 ? code : EXIT_CODES.GENERAL_ERROR;
}

/**
 * Work of a reading command has failed and nobody reads the answer: that is no success, so it is said on stderr and by the
 * exit code. The command ends here, since a caller that takes the error for bearable would go on computing for nobody.
 *
 * A changing command needs none of this: it goes on, so the error reaches its caller as ever, which copes with it or
 * lets it end the command. Then `handleError` says it on stderr (in the JSON format too, once stdout has no reader) and
 * sets the exit code. Said here too, it would stand there twice, or for a failure that was none.
 */
function endFailed(error: unknown): void {
  failedCode ||= exitCodeOf(error);
  say('stderr', ['stderr'], error instanceof Error ? error.message : String(error));
  endWhenUnread();
}

/** Run work a reading command must finish even when nobody reads its answer any more. */
export async function uncut<T>(work: () => Promise<T>): Promise<T> {
  // Work inside other such work answers to that one, which may well go on without it.
  const isInner = around.getStore()?.running === true;
  const self = { running: true };
  uncutWork += 1;
  try {
    const result = await around.run(self, work);
    self.running = false;
    settle();
    endWhenUnread();
    return result;
  } catch (error) {
    self.running = false;
    settle();
    if (!isInner && answerUnread && use === 'reads') endFailed(error);
    throw error;
  }
}

/** Aborted once the reader of `stream` has gone. */
export function closedOutputSignal(stream: OutputStream): AbortSignal {
  return closed[stream].signal;
}
