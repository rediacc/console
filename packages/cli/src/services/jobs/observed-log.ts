/**
 * The log of a finished job, for a step that cannot do without it (run-job.ts), and what a stream of events says to the steps.
 *
 * A command that passes by reads the log of an earlier job within limits: its time is short, and a log can be long. A step
 * whose output was not read stays on its ticket, since it would run without a result and count as done.
 */

import type { RenetEvent } from '../executor/types.js';
import type { ObservedJob, StepRunnerDeps } from './run-job.js';
import { dueSteps, getStepDefinition } from './steps.js';
import { onlyShows } from './steps-that-show.js';
import {
  isTerminalTicketState,
  type OpenReason,
  type Ticket,
  type TicketStep,
} from './ticket-store.js';

/** What a job's log says to its steps. */
export interface JobLog {
  markers: string[];
  output: string;
}

/** How much of a log a passer-by reads. `rdc job wait` reads all of it. */
export const PASSING_LOG_BYTES = 8 * 1024 * 1024;

/** setTimeout takes no more. */
const LONGEST_TIMER_MS = 2 ** 31 - 1;

export interface LogLimits {
  maxBytes: number;
  /** Aborts when the time for the read is over. */
  signal: AbortSignal;
}

/** The log is longer than the limit of the read. */
export class LogTooLongError extends Error {
  constructor(jobId: string) {
    super(`The log of job ${jobId} is too long to be read in passing`);
    this.name = 'LogTooLongError';
  }
}

type LogReader = NonNullable<StepRunnerDeps['readLog']>;
type Unread = NonNullable<ObservedJob['unread']>;

const needsOutput = (step: TicketStep): boolean =>
  getStepDefinition(step.name)?.needsOutput === true;

/** That the step has to wait, and why: it needs the output of the job, and that was not read. */
export function outputMissing(
  step: TicketStep,
  { unread }: ObservedJob
): { open: OpenReason } | undefined {
  return unread && needsOutput(step) ? { open: unread } : undefined;
}

async function readWithin(
  read: LogReader,
  machine: string,
  jobId: string,
  withinMs: number
): Promise<JobLog | undefined> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const over = new Promise<undefined>((resolve) => {
    timer = setTimeout(
      () => {
        controller.abort();
        resolve(undefined);
      },
      Math.min(withinMs, LONGEST_TIMER_MS)
    );
  });
  try {
    const limits = { maxBytes: PASSING_LOG_BYTES, signal: controller.signal };
    return await Promise.race([read(machine, jobId, limits), over]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The observation, with the job's log when a step needs it and this observer has not seen it. A job that failed or was
 * cancelled may have passed the marker of a step, and only the log tells. Unread, the observation stays as it is, and the
 * step says that it cannot tell. `passingMs` is given by a command that passes by: the time that it has for the read.
 */
export async function withLog(
  ticket: Ticket,
  job: ObservedJob,
  { readLog }: StepRunnerDeps,
  passingMs?: number
): Promise<ObservedJob> {
  const { jobId, machine } = ticket;
  if (!readLog || !jobId || !machine || isAllSeen(job)) return job;
  const isMissing = passingMs !== undefined && owesOutput(ticket, job);
  if (ticket.via?.kind === 'proxy') return isMissing ? { ...job, unread: 'too-long' } : job;
  if (!isMissing && !asksForLog(ticket)) return job;
  const read = await readOnce(readLog, machine, jobId, passingMs);
  if (typeof read !== 'string') return withWhatItSays(job, read);
  return isMissing ? { ...job, unread: read } : job;
}

/** Nothing in the log would add to it, or the job has not come to its end. */
const isAllSeen = ({ state, markers, output }: ObservedJob): boolean =>
  !isTerminalTicketState(state) || Boolean(markers && output);

/** The log, or why there is none. */
async function readOnce(
  read: LogReader,
  machine: string,
  jobId: string,
  passingMs: number | undefined
): Promise<JobLog | Unread> {
  try {
    const log = await (passingMs === undefined
      ? read(machine, jobId)
      : readWithin(read, machine, jobId, passingMs));
    return log === undefined ? 'silent' : log;
  } catch (error) {
    return error instanceof LogTooLongError ? 'too-long' : 'silent';
  }
}

/** Whether a step that does work is due, needs the output, and has none. */
const owesOutput = (ticket: Ticket, job: ObservedJob): boolean =>
  job.output === undefined &&
  dueSteps(ticket, job.state, job.markers).some((step) => needsOutput(step) && !onlyShows(step));

const asksForLog = ({ steps, stepsDone }: Ticket): boolean =>
  steps.some(({ name }) => !stepsDone.includes(name) && getStepDefinition(name)?.needsLog);

const withWhatItSays = (job: ObservedJob, log: JobLog): ObservedJob => ({
  ...job,
  markers: job.markers ?? log.markers,
  output: job.output ? job.output : log.output,
});

/** Folds a job's events into the markers and output a step may need. */
export function createStepObservationCollector(): {
  consume(event: RenetEvent): void;
  readonly markers: string[];
  readonly output: string;
} {
  const markers: string[] = [];
  let output = '';
  return {
    consume(event) {
      if (event.type === 'step_done' && event.name && !markers.includes(event.name)) {
        markers.push(event.name);
      }
      if (event.type === 'output' && event.msg != null) output += `${event.msg}\n`;
    },
    get markers() {
      return markers;
    },
    get output() {
      return output;
    },
  };
}
