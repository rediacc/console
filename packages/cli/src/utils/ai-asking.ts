/**
 * Whether an AI is the one who asks, at a terminal or through a served request. An AI is never offered to destroy
 * something that a person alone may destroy, and never hears the raw words of a machine, which can name such a command.
 */
import { currentRequestContext } from '../services/core/request-context.js';
import { isAgentEnvironment } from './agent-guard.js';

export function isAiAsking(): boolean {
  const request = currentRequestContext();
  return request ? request.agent === true : isAgentEnvironment();
}

/** For a call whose log can name a delete at once: an AI does not see the log while the call runs. */
export const logForAi = (): { captureOutput?: true } =>
  isAiAsking() ? { captureOutput: true } : {};
