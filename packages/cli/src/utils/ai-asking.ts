/**
 * Whether an AI is the one who asks, at a terminal or through a served request. An AI is never offered to destroy
 * something that a person alone may destroy. The commands that destroy something answer it in the words of rdc.
 * Every other failure hands the words of the machine on, masked (text-for-ai.ts for a terminal, services/serve for a request).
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

/** A sentence, and behind it the one with a command that deletes or changes something: that one is for a person. */
export const andForPerson = (said: string, command: string): string =>
  isAiAsking() ? said : `${said} ${command}`;
