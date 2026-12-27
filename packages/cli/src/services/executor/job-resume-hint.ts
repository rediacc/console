import { mayOfferEnd } from './busy.js';

/**
 * The message shown when the operator interrupts a log tail (Ctrl-C).
 *
 * Interrupting the tail must NOT cancel the job. The whole point of a detached
 * job is that it outlives the connection watching it, and a user who hits
 * Ctrl-C on a scrolling log is stopping the log, not asking to destroy a
 * half-finished migration. So we say plainly that the job is still running and
 * hand back the commands to get back to it. Work that must not be ended half
 * way (busy.ts mayOfferEnd) gets no command that ends it.
 */
export function resumeHint(jobId: string, machineName: string, work: string): string {
  return [
    `Detached from job ${jobId}. It is STILL RUNNING on '${machineName}' and was NOT cancelled.`,
    ``,
    `  Follow it again:  rdc job logs ${jobId} -m ${machineName} --follow`,
    `  Check the result: rdc job status ${jobId} -m ${machineName}`,
    ...(mayOfferEnd(work) ? [`  Stop it:          rdc job cancel ${jobId} -m ${machineName}`] : []),
  ].join('\n');
}
