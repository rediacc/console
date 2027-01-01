/** What the job commands print of a job, with the name of its app. */

import { outputService } from '../services/core/output.js';
import { formatJobDuration, type JobStatus } from '../services/executor/job-client.js';
import { formatAge } from '../services/jobs/duration.js';
import { pendingStepNames } from '../services/jobs/steps.js';
import type { Ticket } from '../services/jobs/ticket-store.js';
import { getOutputFormat } from '../utils/errors.js';

/** The app of a job by its name. In data the id stays and the name stands beside it, as in `machine status`. */
export function withAppName(status: JobStatus, nameOf: (guid: string) => string) {
  const { repo_guid: guid } = status;
  return guid ? { ...status, repository: nameOf(guid) } : status;
}

/** The rows `rdc job list -m` prints. */
export function toListRow(status: JobStatus, nameOf: (guid: string) => string) {
  const { repo_guid: guid } = status;
  const isTable = getOutputFormat() === 'table';
  return {
    id: status.job_id,
    state: status.state,
    function: status.function,
    repo: guid && isTable ? nameOf(guid) : (guid ?? '-'),
    ...(guid && !isTable && { repository: nameOf(guid) }),
    started: status.started_at,
    duration: formatJobDuration(status),
  };
}

/** The tickets that a dismiss has given up on, for a script. */
export function printDismissed(targets: Ticket[]): void {
  const format = getOutputFormat();
  if (format === 'table') return;
  const dismissed = targets.map(({ jobId, requestId }) => jobId ?? requestId);
  outputService.print({ dismissed, changed: dismissed.length > 0 }, format);
}

/** The state of a ticket, with the reason when it has expired. */
export function ticketStateLabel(ticket: Ticket): string {
  return ticket.expiredReason ? `expired:${ticket.expiredReason}` : ticket.state;
}

/** The rows `rdc job list` prints without `-m`: this config's tickets. */
export function toTicketRow(ticket: Ticket) {
  return {
    id: ticket.jobId ?? ticket.requestId,
    state: ticketStateLabel(ticket),
    verb: ticket.verb ?? ticket.function ?? '-',
    repo: ticket.repo ?? '-',
    machine: ticket.machine ?? '-',
    age: formatAge(ticket.startedAt),
    stepsPending: pendingStepNames(ticket).length,
  };
}

/** The rows, with how long ago a machine last answered when one does not answer now. */
export function withSilence(tickets: Ticket[]) {
  const rows = tickets.map(toTicketRow);
  if (!tickets.some((ticket) => ticket.unreached)) return rows;
  return rows.map((row, index) => {
    const { unreached, lastCheckedAt, startedAt } = tickets[index];
    return { ...row, noAnswerFor: unreached ? formatAge(lastCheckedAt ?? startedAt) : '-' };
  });
}
