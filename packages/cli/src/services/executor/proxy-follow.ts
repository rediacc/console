/**
 * The stateless half of the proxy client: how a command stream is read and what it folds into, the
 * poll pacing of a followed job (PLAN-detached-jobs Design 5) and the outcomes a followed job ends
 * in. No request is made here, and no ticket written.
 */

import { readNdjson } from '@rediacc/shared/cli-contract/ndjson';
import {
  type JobPollResponse,
  type StreamLine,
  StreamLineSchema,
} from '@rediacc/shared/cli-contract/wire';
import { EXIT_CODES } from '../../types/index.js';
import type { RenetEvent } from './types.js';

/** What the executor reported: how it ended, and what the command printed. */
export interface ProxyCommandOutcome {
  success: boolean;
  exitCode: number;
  error?: string;
  /** What the command rendered: its envelope, its table. Printed verbatim. */
  stdout: string;
  /** The job the command ran as, when it ran as one (a ticket may still be open). */
  jobId?: string;
  /** Raw bytes the command wrote instead (`repo cat` of a binary file). Written verbatim. */
  stdoutBytes?: Uint8Array;
  stderr: string;
  /** The job is still running at the executor: the outcome is its ticket (`-b`), not a result. */
  running?: boolean;
  /** The machine the running job is on, set with `running`. */
  machine?: string;
  /** The question the executor refused the command at, because the request was not confirmed. */
  confirmQuestion?: string;
  /** Why the command failed, as a code. */
  errorCode?: string;
  /** The run was approved with a passkey, which is used up. */
  isApproved?: true;
}

/** The outcome of a request that ended with a job line and no result line (a `-b` start whose result was lost). */
export function emptyOutcome(): ProxyCommandOutcome {
  return { success: true, exitCode: 0, stdout: '', stderr: '' };
}

/** The poll pacing (Design 5): 2 s, growing by half each empty poll, capped at 30 s, with +-20 % jitter. */
export const POLL_FIRST_DELAY_MS = 2_000;
const POLL_MAX_DELAY_MS = 30_000;
const POLL_GROWTH = 1.5;
const POLL_JITTER = 0.2;
/** How long failed polls are retried before the follow is given up with the ticket kept (Design 5). */
export const PROXY_LOST_BUDGET_MS = 600_000;
/** Lines asked of one poll. */
export const POLL_MAX_LINES = 500;
/** How many times a POST dropped before the job line is retried with the same request id. */
export const MAX_START_RETRIES = 3;

export function isTerminalState(state: string): boolean {
  return state === 'succeeded' || state === 'failed' || state === 'cancelled';
}

/** The next empty-poll delay: the current one grown, never past the cap. */
export function nextPollDelayMs(current: number): number {
  return Math.min(Math.round(current * POLL_GROWTH), POLL_MAX_DELAY_MS);
}

/** A delay with symmetric jitter, so many clients do not poll in step. */
export function jittered(ms: number, random: () => number): number {
  return Math.round(ms * (1 + (random() * 2 - 1) * POLL_JITTER));
}

/** The waits before start retry 1, 2 and 3: the head of the poll ladder (2 s, then 3 s, then 4.5 s). */
const START_RETRY_DELAYS_MS = [2000, 3000, 4500] as const;

/** The wait before start attempt `attempt` + 1. */
export const startRetryDelayMs = (attempt: number, random: () => number): number =>
  jittered(START_RETRY_DELAYS_MS[Math.min(attempt, MAX_START_RETRIES - 1)], random);

/** How a client waits between two polls. */
export interface PollPacing {
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  /** How long failed polls are retried. */
  lostBudgetMs: number;
}

/** Wait out one failed poll on the ladder. False once failures have lasted the lost budget. */
export async function retryLostPoll(
  pace: { delay: number },
  failing: { since?: number },
  pacing: PollPacing
): Promise<boolean> {
  failing.since ??= Date.now();
  if (Date.now() - failing.since >= pacing.lostBudgetMs) return false;
  await pacing.sleep(jittered(pace.delay, pacing.random));
  pace.delay = nextPollDelayMs(pace.delay);
  return true;
}

/** Wait before the next poll: none after a page that says more, the first delay after a page with lines, and a growing one after an empty page. */
export async function pausePoll(
  pace: { delay: number },
  poll: JobPollResponse,
  pacing: PollPacing
): Promise<void> {
  if (poll.more) {
    pace.delay = POLL_FIRST_DELAY_MS;
    return;
  }
  if (poll.events.length > 0) pace.delay = POLL_FIRST_DELAY_MS;
  await pacing.sleep(jittered(pace.delay, pacing.random));
  if (poll.events.length === 0) pace.delay = nextPollDelayMs(pace.delay);
}

/** Build the outcome from a result line. */
function toOutcome(line: Extract<StreamLine, { kind: 'result' }>): ProxyCommandOutcome {
  return {
    success: line.result.success,
    exitCode: line.result.exitCode,
    error: line.result.error,
    stdout: line.stdout ?? '',
    ...(line.result.jobId ? { jobId: line.result.jobId } : {}),
    ...(line.result.errorCode ? { errorCode: line.result.errorCode } : {}),
    ...(line.result.confirmQuestion === undefined
      ? {}
      : { confirmQuestion: line.result.confirmQuestion }),
    ...(line.stdoutBase64 === undefined
      ? {}
      : { stdoutBytes: new Uint8Array(Buffer.from(line.stdoutBase64, 'base64')) }),
    stderr: line.stderr ?? '',
  };
}

/** What a stream read so far, carried across a re-attach so a resume dedupes correctly. */
export interface StreamState {
  eventsSeen: number;
  /** The detached job the executor handed the work to, once it announced one. */
  jobId?: string;
  /** The machine the job runs on, from the job line. */
  machine?: string;
  /** The highest spool-line ordinal delivered, so a resume skips what it already has. */
  highestLine: number;
  /** The result line said `running`: the request ended with the ticket and polls finish it. */
  running?: boolean;
  /** The terminal result, once it lands. */
  outcome?: ProxyCommandOutcome;
  /** The write intents the result line carried (a run on a config slice), still to be saved. */
  resultIntents?: unknown;
}

/** The stream state plus the replay guard of a retried start: events with no spool ordinal cannot dedupe by it. */
export interface ClientStreamState extends StreamState {
  /** Ordinal-less events rendered so far, across attempts. */
  unorderedSeen: number;
  /** Ordinal-less events of the current attempt still to skip because an earlier attempt rendered them. */
  unorderedSkip: number;
  /** Whether any start attempt got an answer or may have delivered its POST, so a later refusal cannot say the job never started. */
  reached: boolean;
}

/** Whether a stream ended with neither a job line, a result nor any output. */
export function endedSilently({ jobId, outcome, eventsSeen }: StreamState): boolean {
  return !jobId && !outcome && eventsSeen === 0;
}

/** Answers a run's `config-intents` line; the stream is read on only once it returns. */
export type ConfigIntentsHandler = (
  line: Extract<StreamLine, { kind: 'config-intents' }>
) => Promise<void>;

/** The handler of a run on no slice: it has nothing to answer with, and the executor fails it when the wait runs out. */
const ignoreIntents: ConfigIntentsHandler = () => Promise.resolve();

/**
 * Read one NDJSON stream into `state`, forwarding every renet event.
 *
 * Dedupes on the per-event spool-line ordinal: a resume re-sends the boundary
 * line renet only half-delivered, and skipping any ordinal already seen keeps
 * the reconstruction exactly-once. A `kind:'job'` line records where to
 * re-attach and the offset to resume from. A `config-intents` line waits on
 * `onIntents`, as the run at the executor waits on its answer.
 */
export async function pumpCommandStream(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: RenetEvent) => void,
  state: ClientStreamState,
  onIntents: ConfigIntentsHandler = ignoreIntents
): Promise<void> {
  for await (const raw of readNdjson<unknown>(body, (line) => {
    // Renet occasionally writes unstructured output to the same stream. A stray line must not kill a healthy operation, so surface it as a log event and keep reading.
    onEvent({ type: 'log', level: 'debug', msg: line });
  })) {
    const parsed = StreamLineSchema.safeParse(raw);
    if (!parsed.success) continue;
    if (parsed.data.kind === 'config-intents') {
      await onIntents(parsed.data);
      continue;
    }
    foldStreamLine(parsed.data, onEvent, state);
  }
}

/** Fold one parsed stream line into `state`, forwarding an event to `onEvent`. */
function foldStreamLine(
  line: Exclude<StreamLine, { kind: 'config-intents' }>,
  onEvent: (event: RenetEvent) => void,
  state: ClientStreamState
): void {
  if (line.kind === 'job') {
    foldJobLine(line, state);
    return;
  }
  if (line.kind === 'result') {
    foldResultLine(line, state);
    return;
  }
  // A heartbeat only keeps a quiet attach window's connection alive. An AI line and a turn's times belong to the console
  // AI routes (aiChat, aiTest); a command stream has neither.
  if (line.kind !== 'event') return;
  // An event. Dedupe on the spool-line ordinal so a resumed boundary line renders exactly once.
  if (line.line != null && line.line <= state.highestLine) return;
  if (line.line == null) {
    if (state.unorderedSkip > 0) {
      state.unorderedSkip -= 1;
      return;
    }
    state.unorderedSeen += 1;
  } else {
    state.highestLine = line.line;
  }
  state.eventsSeen += 1;
  // No cast needed: the wire event and RenetEvent are the same shape by construction, which is the point of forwarding renet's events verbatim.
  onEvent(line.event);
}

/** A job line records where to poll and the offset to resume from. */
export function foldJobLine(line: Extract<StreamLine, { kind: 'job' }>, state: StreamState): void {
  state.jobId = line.jobId;
  state.machine = line.machine;
  state.highestLine = Math.max(state.highestLine, line.sinceLine);
}

/** A result line ends the stream; `running` says the job outlived the attach window. */
export function foldResultLine(
  line: Extract<StreamLine, { kind: 'result' }>,
  state: StreamState
): void {
  state.outcome = toOutcome(line);
  if (line.configIntents !== undefined) state.resultIntents = line.configIntents;
  if (line.result.state === 'running') state.running = true;
  state.jobId ??= line.result.jobId;
}

/** A stream that broke: retried before any job or result, followed by polls once a job is known, otherwise the failure is real. */
export function recoverBrokenStream(
  error: unknown,
  state: StreamState,
  fallbackMachine: string | undefined,
  retriable: boolean
): 'done' | 'retry' {
  if (!state.jobId && !state.outcome && retriable) return 'retry';
  if (state.jobId && (state.machine ?? fallbackMachine)) return 'done';
  throw error;
}

/** The command's own printed output rides along from the result line that handed the job back. */
export function terminalOutcome(
  status: { state: string; exitCode?: number },
  jobId: string,
  first: ProxyCommandOutcome | undefined
): ProxyCommandOutcome {
  const success = status.state === 'succeeded';
  return {
    success,
    exitCode: status.exitCode ?? (success ? 0 : 1),
    ...(success ? {} : { error: `job ${jobId} ${status.state}` }),
    stdout: first?.stdout ?? '',
    stderr: first?.stderr ?? '',
    jobId,
  };
}

export function lostOutcome(
  jobId: string,
  machine: string,
  first: ProxyCommandOutcome | undefined
): ProxyCommandOutcome {
  return {
    success: false,
    exitCode: EXIT_CODES.FOLLOW_LOST,
    error: `Lost sight of job ${jobId}. It keeps running on '${machine}'. Wait for it with: rdc job wait ${jobId} -m ${machine}`,
    stdout: first?.stdout ?? '',
    stderr: first?.stderr ?? '',
    jobId,
  };
}
