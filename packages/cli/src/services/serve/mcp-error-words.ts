/**
 * The words of a failure that nobody foresaw, as a connection may hear them. They come from an error and not from a
 * command, so no check wrote them for a connection: first the values go, then the names outside of its limits.
 */
import { lineWithinLimits } from '../core/outside-names.js';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../core/request-context.js';
import type { AgentGrantHandle } from './agent-grant-session.js';
import { createSessionRedactor } from './ai-redactor.js';
import { isLimited } from './mcp-call-scope.js';

type Heard = Pick<AgentGrantHandle, 'config' | 'scope'>;

/** Words that no command printed: with a limit, by its names alone. */
function wordsWithin({ config, scope }: Heard, words: string): string {
  if (!isLimited(scope)) return words;
  const context = {
    ...{ output: createOutputState(), stdout: [], stderr: [], agent: true },
    config: createRequestConfigScope(config),
    limits: { machines: scope.machines, repos: scope.repos },
  };
  return runInRequestContext(context, () => lineWithinLimits(words));
}

/** The refusal of a check that failed, which gives the words of its error as the reason. */
export const foreseenByNobody = <T extends { reason: string }>(answer: T, handle: Heard): T => ({
  ...answer,
  reason: wordsWithin(handle, answer.reason),
});

/** The same error with its words cleaned, for the answer of an unforeseen failure. */
export function cleanedError(error: unknown, handle: Heard): Error {
  const words = createSessionRedactor({ config: handle.config }).redact(
    error instanceof Error ? error.message : String(error)
  );
  const clean = new Error(wordsWithin(handle, words));
  if (error instanceof Error) clean.name = error.name;
  return clean;
}
