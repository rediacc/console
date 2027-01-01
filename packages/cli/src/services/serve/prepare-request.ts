/** How a request of the command route becomes a command that is ready to run: what in it counts as a yes. */

import type { CommandRequest } from '@rediacc/shared/cli-contract/wire';
import { CommandRejected, type PreparedCommand, prepareCommand } from './command-dispatch.js';

/**
 * The check of a run that came with a pass. Its approval covers the line and no word beside it, so `confirmed` does not count: a
 * `--yes` in the line answers every question, and a line that was approved for one question answers that one alone.
 */
export function prepareApproved(
  request: Pick<CommandRequest, 'pathKey' | 'params' | 'positionals' | 'confirmedQuestion'>
): PreparedCommand {
  const { pathKey, params, positionals, confirmedQuestion: question } = request;
  if (question === undefined) {
    return prepareCommand(pathKey, params, positionals, undefined, params.yes === true);
  }
  const { yes, ...asked } = params;
  if (yes !== true) throw new CommandRejected('A run that answers a question says --yes.');
  return {
    ...prepareCommand(pathKey, asked, positionals, undefined, false),
    oneQuestion: { digest: question },
  };
}

/** Whether the caller of a `/v1/command` request confirmed it: by the request's own field, or by the command's `--yes`. */
export function isConfirmed(request: Pick<CommandRequest, 'confirmed' | 'params'>): boolean {
  return request.confirmed === true || request.params.yes === true;
}

/** The command of a request; with a pass its approval decides what is answered, and nothing beside it. */
export function prepareRequest(request: CommandRequest, hasPass: boolean): PreparedCommand {
  if (hasPass) return prepareApproved(request);
  const { pathKey, params, positionals } = request;
  return prepareCommand(pathKey, params, positionals, undefined, isConfirmed(request));
}
