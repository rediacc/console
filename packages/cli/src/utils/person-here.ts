/** Whether a question can be asked, and asking it: only a person at a terminal answers one that decides about data. */

import { closedOutputSignal } from '../services/core/closed-output.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext, yesGiven } from '../services/core/request-context.js';
import { isAgentEnvironment } from './agent-guard.js';
import { getOutputFormat } from './errors.js';

/** No agent, no pipe, no served request, and nobody who has answered every question before it was put (`--yes`). */
export const personIsHere = (): boolean =>
  process.stdin.isTTY === true &&
  process.stdout.isTTY === true &&
  !closedOutputSignal('stdout').aborted &&
  !currentRequestContext() &&
  !yesGiven() &&
  !outputService.isQuiet() &&
  getOutputFormat() === 'table' &&
  !isAgentEnvironment();

/** The answer to a yes/no question; undefined where nobody could be asked. */
export async function personConfirms(question: string): Promise<boolean | undefined> {
  if (!personIsHere()) return undefined;
  const { askConfirm } = await import('./prompt.js');
  return askConfirm(question, false);
}
