/**
 * The machine of an earlier job that is not the machine of the running command. That it cannot be reached is no news of that
 * command, so the reason is kept on the ticket, and said in the line that gives the ticket up (finished-notice.ts).
 */

import { t } from '../../i18n/index.js';
import { SshConnectError } from '../../remote/sftp/connect-error.js';
import { HostKeyMismatchError } from '../../remote/sftp/connect-helpers.js';
import type { StepRunnerDeps, StepRunReport } from './run-job.js';
import type { ExpiredReason, Ticket, TicketStore, UnreachedReason } from './ticket-store.js';

type StepsAbandonedReason = Exclude<ExpiredReason, 'no-machine'>;

/** Each expiry reason's text, spelled as literal keys so the orphan check sees every one of them. */
const REASON_TEXT: Record<StepsAbandonedReason, () => string> = {
  gone: () => t('commands.job.steps.reason.gone'),
  'never-started': () => t('commands.job.steps.reason.never-started'),
  age: () => t('commands.job.steps.reason.age'),
  dismissed: () => t('commands.job.steps.reason.dismissed'),
};

/** Why the machine of a ticket was not reached, for the line that gives the ticket up. */
const UNREACHED_TEXT: Record<UnreachedReason, (machine: string) => string> = {
  'host-key': (machine) => t('commands.job.steps.unreached.host-key', { machine }),
  'no-answer': (machine) => t('commands.job.steps.unreached.no-answer', { machine }),
};

/** The one line printed when a ticket is given up on: `job X: steps abandoned (reason)`, and what kept its machine from an answer. */
export function abandonedLine(
  jobId: string,
  reason: StepsAbandonedReason,
  last?: { machine: string; unreached: UnreachedReason }
): string {
  const line = t('commands.job.steps.abandoned', { jobId, reason: REASON_TEXT[reason]() });
  return last ? `${line}. ${UNREACHED_TEXT[last.unreached](last.machine)}` : line;
}

/** How long a command waits for the machine of an earlier job that is not its own machine. */
export const ELSEWHERE_WAIT_MS = 3_000;

const SILENT = 'no-answer' satisfies UnreachedReason;

/** Whether the error says that a machine was not reached, and why; undefined for any other error. */
export function unreachedReason(error: unknown): UnreachedReason | undefined {
  if (error instanceof HostKeyMismatchError) return 'host-key';
  return error instanceof SshConnectError ? SILENT : undefined;
}

/** The same for a machine that certainly was not reached: without a better reason it gave no answer. */
export function reasonOrSilence(error: unknown): UnreachedReason {
  const reason = unreachedReason(error);
  return reason ?? SILENT;
}

/** Hold the machine of a ticket before anything else asks it; undefined, and noted on the ticket, when it does not answer soon. */
export async function reachElsewhere(
  store: TicketStore,
  ticket: Ticket,
  { hold }: StepRunnerDeps,
  report: StepRunReport
): Promise<(() => void) | undefined> {
  const { machine, via, requestId } = ticket;
  if (!hold || !machine || via?.kind === 'proxy') return undefined;
  try {
    return await hold(machine, ELSEWHERE_WAIT_MS);
  } catch (error) {
    report.noAnswer = true;
    noteUnreached(store, requestId, report, reasonOrSilence(error));
    return undefined;
  }
}

export function noteUnreached(
  store: TicketStore,
  requestId: string,
  report: StepRunReport,
  reason: UnreachedReason
): void {
  report.unreached = reason;
  store.append('unreached', requestId, { unreached: reason });
}
