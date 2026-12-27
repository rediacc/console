/**
 * The detached job's output reconstruction (see job-client.ts): the event
 * stream folded back into the stdout, stderr and step timings of a
 * synchronous run.
 */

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
 * Kept dependency-free and separate from rendering on purpose: capturing the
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
function outputEventText(event: RenetEvent): string {
  return event.type === 'output' && event.msg != null ? `${event.msg}\n` : '';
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

/** Cut at the width, one unit earlier when the cut would split a surrogate pair into a lone high surrogate. */
export const boundLine = (msg: string, width: number): string => {
  if (msg.length <= width) return msg;
  const last = msg.charCodeAt(width - 1);
  const cut = last >= 0xd800 && last <= 0xdbff ? width - 1 : width;
  return `${msg.slice(0, cut)}…`;
};
const boundProblemLine = (msg: string): string => boundLine(msg, PROBLEM_LINE_MAX_CHARS);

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
  const older = stderr
    .split('\n')
    .filter((line) => line !== '' && !inTail.has(boundProblemLine(line)))
    .map(boundProblemLine)
    // The newest of the older problem lines, so the failure stays bounded however much a job logged.
    .slice(-TAIL_MAX_LINES);
  return older.length === 0 ? tail : `${older.join('\n')}\n${tail}`;
}

/** Keep the newest log lines of any level, bounded in count and width. */
function rememberLogLine(tailLines: string[], event: RenetEvent): void {
  if (event.type !== 'log' || !event.msg) return;
  tailLines.push(
    isProblem(event) || isCoded(event.msg)
      ? boundProblemLine(event.msg)
      : boundLine(event.msg, TAIL_MAX_LINE_CHARS)
  );
  if (tailLines.length > TAIL_MAX_LINES) tailLines.shift();
}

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

export function createJobOutputCollector(): JobOutputCollector {
  let stdout = '';
  let stderr = '';
  let refusal: string | undefined;
  const tailLines: string[] = [];
  const steps: { name: string; duration_ms: number; detail?: string }[] = [];

  return {
    consume(event: RenetEvent): void {
      stdout += outputEventText(event);
      stderr += logEventText(event);
      if (event.type === 'log' && event.msg && codedAnswer(event.msg)) refusal ??= event.msg;
      else rememberLogLine(tailLines, event);
      const step = stepDoneEntry(event);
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
      return tailLines.join('\n');
    },
    get steps() {
      return steps;
    },
  };
}
