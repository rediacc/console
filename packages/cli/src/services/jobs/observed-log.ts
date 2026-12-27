/** The log of a finished job, for a step that cannot be decided without it (run-job.ts). */

import type { ObservedJob, StepRunnerDeps } from './run-job.js';
import { getStepDefinition } from './steps.js';
import { isTerminalTicketState, type Ticket } from './ticket-store.js';

/**
 * The observation, with the job's log when a step needs it and this observer has not seen it. A job that failed or was
 * cancelled may have passed the marker of a step, and only the log tells. Unread, the observation stays as it is, and the
 * step says that it cannot tell.
 */
export async function withLog(
  ticket: Ticket,
  job: ObservedJob,
  deps: StepRunnerDeps
): Promise<ObservedJob> {
  const { jobId, machine } = ticket;
  if (!deps.readLog || !jobId || !machine || ticket.via?.kind === 'proxy') return job;
  if (!isTerminalTicketState(job.state) || (job.markers && job.output)) return job;
  const open = ticket.steps.filter((step) => !ticket.stepsDone.includes(step.name));
  if (!open.some((step) => getStepDefinition(step.name)?.needsLog)) return job;
  const log = await deps.readLog(machine, jobId).catch(() => undefined);
  if (!log) return job;
  return {
    ...job,
    markers: job.markers ?? log.markers,
    output: job.output ? job.output : log.output,
  };
}
