/**
 * What a failed job leaves open. The job of a move can end after the machine has put the app aside: then the app runs nowhere until
 * the move is finished, so "failed" alone would read as "nothing happened".
 */

import { t } from '../../i18n/index.js';
import { moveCommand } from '../repo/move.js';
import { stepNameOf } from './steps-support.js';
import type { Ticket } from './ticket-store.js';

const ENDED: ReadonlySet<string> = new Set(['failed', 'cancelled']);

/** A sentence for a job that ended without success, or undefined. `ticket`: without it the target of the move is not known. */
export function openEndOf(
  job: { function?: string; state: string; machine?: string },
  ticket?: Pick<Ticket, 'function' | 'machine' | 'steps'>
): string | undefined {
  if ((job.function ?? ticket?.function) !== 'repository_migrate' || !ENDED.has(job.state)) {
    return undefined;
  }
  const from = ticket?.machine ?? job.machine ?? '-';
  if (!ticket || ticket.steps.length === 0) return t('commands.job.finished.moveOpen', { from });
  const last = ticket.steps.find((step) => stepNameOf(step.name) === 'moveComplete')?.params;
  // Without this step it was a first copy, which stops nothing.
  if (!last) return undefined;
  const { repo, target, keepSource } = last;
  const move = { name: String(repo), to: String(target), keepSource: keepSource === true };
  const about = { from, name: move.name, command: moveCommand(move) };
  return t('commands.job.finished.moveOpenNext', about);
}
