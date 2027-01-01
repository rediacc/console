/**
 * The detached job's output reconstruction (see job-client.ts): the event
 * stream folded back into the stdout, stderr and step timings of a
 * synchronous run.
 */

import { beginningOf, masked, maskedLines } from '../redact/shortened.js';
import { hasAppText } from './app-output.js';
import { codedAnswer } from './coded-answer.js';
import type { RenetEvent } from './types.js';

/**
 * Accumulates a detached job's event stream back into the stdout, stderr, and
 * step timings a synchronous run would have produced.
 *
 * This exists because a detached job's spool is ALWAYS NDJSON (`job run` forces
 * events mode, cmd/renet/job_commands.go), so a status-to-result mapping has no
 * captured text to hand back unless it is reconstructed here. The reconstruction
 * is byte-faithful: renet emits the exact same string either as an `output`
 * event or as a `Println` on the synchronous path
 * (cmd/renet/execute_command.go), so concatenating `output` messages
 * newline-terminated reproduces the non-events stdout, bridge relay prefixes and
 * all. That is precisely what `parseCapturedJson` expects.
 *
 * Kept separate from rendering on purpose: capturing the
 * output must not depend on whether, or how, the caller wants it drawn.
 */
export interface JobOutputCollector {
  /** Fold one decoded event into the accumulated output. */
  consume(event: RenetEvent): void;
  /** The reconstructed stdout, byte-faithful with a synchronous run. */
  readonly stdout: string;
  /** The reconstructed stderr (error and warning log lines). */
  readonly stderr: string;
  /** The last few log lines of ANY level, bounded, for a failed run's error details. */
  readonly tail: string;
  /** The line of a refusal of the engine, whole, whatever its level and its length. */
  readonly refusal: string | undefined;
  /** Step timings recovered from `step_done` events. */
  readonly steps: { name: string; duration_ms: number; detail?: string }[];
}

/**
 * The text an `output` event contributes to reconstructed stdout, or ''.
 *
 * renet's non-events path prints each line with Println, which always appends
 * exactly one newline; mirror that byte-for-byte so the reconstruction matches.
 */
function outputEventText({ type, msg }: RenetEvent, isOfApp: boolean): string {
  // An empty line comes without a text, and an app has written it.
  const text = isOfApp ? (msg ?? '') : msg;
  return type === 'output' && text != null ? `${text}\n` : '';
}

/** The text an error/warning `log` event contributes to reconstructed stderr, or ''. */
function logEventText(event: RenetEvent): string {
  return event.type === 'log' && isProblem(event) && event.msg != null ? `${event.msg}\n` : '';
}

/** How many log lines, and how many characters of each, the failure tail keeps. */
const TAIL_MAX_LINES = 20;
const TAIL_MAX_LINE_CHARS = 300;
/** An error or a warning may be longer: what the machine waits for, and what to do about it, stand at its end. */
export const PROBLEM_LINE_MAX_CHARS = 1000;
/** So many lines are kept to be masked as one text. */
const MASKED_LINES = 2000;

const boundProblemLine = (msg: string): string => beginningOf(msg, PROBLEM_LINE_MAX_CHARS);

const isProblem = ({ level }: RenetEvent): boolean => level === 'error' || level === 'warning';

/** An answer of the engine to the client: a line of JSON that begins with its code. It comes at the level `info`, and cut it says nothing. */
const isCoded = (msg: string): boolean => /^\{"code":"\w+"/.test(msg);

/**
 * A failed job's stderr: the tail of log lines of any level, led by the error and warning lines the tail no longer
 * holds (at most {@link TAIL_MAX_LINES} of them), so a problem logged more than {@link TAIL_MAX_LINES} lines before the
 * failure still reaches the caller.
 */
export function failedJobStderr(stderr: string, tail: string): string {
  const inTail = new Set(tail.split('\n'));
  const older = masked(stderr)
    .split('\n')
    .filter((line) => line !== '' && !inTail.has(boundProblemLine(line)))
    .map(boundProblemLine)
    // The newest of the older problem lines, so the failure stays bounded however much a job logged.
    .slice(-TAIL_MAX_LINES);
  return older.length === 0 ? tail : `${older.join('\n')}\n${tail}`;
}

interface LogLine {
  msg: string;
  width: number;
}

/** Keep the newest log lines of any level. */
function rememberLogLine(lines: LogLine[], event: RenetEvent): void {
  if (event.type !== 'log' || !event.msg) return;
  const isWhole = isProblem(event) || isCoded(event.msg);
  const width = isWhole ? PROBLEM_LINE_MAX_CHARS : TAIL_MAX_LINE_CHARS;
  lines.push({ msg: event.msg, width });
  if (lines.length > MASKED_LINES) lines.shift();
}

/** The last of the lines, bounded in count and width, and masked together before that. */
const tailOf = (lines: readonly LogLine[]): string =>
  maskedLines(lines.map(({ msg }) => msg))
    .flatMap((msg, at) => (msg === '' ? [] : [beginningOf(msg, lines[at].width)]))
    .slice(-TAIL_MAX_LINES)
    .join('\n');

/** The step timing a `step_done` event contributes, or null when incomplete. */
function stepDoneEntry(
  event: RenetEvent
): { name: string; duration_ms: number; detail?: string } | null {
  if (event.type !== 'step_done' || !event.name || typeof event.duration_ms !== 'number') {
    return null;
  }
  return {
    name: event.name,
    duration_ms: event.duration_ms,
    ...(event.detail ? { detail: event.detail } : {}),
  };
}

/** `functionName`: what the job runs. A line of an app is neither a refusal nor a step of the engine. */
export function createJobOutputCollector(functionName?: string): JobOutputCollector {
  const isOfApp = hasAppText(functionName);
  let stdout = '';
  let stderr = '';
  let refusal: string | undefined;
  const logLines: LogLine[] = [];
  const steps: { name: string; duration_ms: number; detail?: string }[] = [];

  return {
    consume(event: RenetEvent): void {
      stdout += outputEventText(event, isOfApp);
      stderr += logEventText(event);
      const isRefusal = !isOfApp && event.type === 'log' && codedAnswer(event.msg ?? '');
      if (isRefusal) refusal ??= event.msg;
      else rememberLogLine(logLines, event);
      const step = isOfApp ? null : stepDoneEntry(event);
      if (step) steps.push(step);
    },
    get stdout() {
      return stdout;
    },
    get stderr() {
      return stderr;
    },
    get refusal() {
      return refusal;
    },
    get tail() {
      return tailOf(logLines);
    },
    get steps() {
      return steps;
    },
  };
}
