/**
 * The executor's mapping from a thrown value to the HTTP answer its routes give: a status, a
 * readable message and, when the error carries one, a machine-readable code. Every route of
 * server.ts and the routes it lends its helpers to (job, AI, MCP call) answer through it.
 */
import { InvalidJobIdError } from '../executor/job-client.js';
import { AuthError } from './auth.js';
import { CommandRejected } from './command-dispatch.js';
import { PolicyDenied } from './policy.js';
import { ConfigStoreError, SessionError } from './sessions.js';

/** A refusal's reason followed by the step past it, when the decision names one (D21). */
function decisionMessage(error: PolicyDenied): string {
  const { next } = error.decision;
  if (next?.run) return `${error.message} Next step: ${next.run}`;
  if (next?.confirm) {
    return `${error.message} Retry with ${next.confirm.argument}="${next.confirm.value}" to confirm.`;
  }
  return error.message;
}

/** Turn any thrown value into an HTTP status plus a message worth reading. */
export function statusFor(error: unknown): {
  status: 400 | 401 | 403 | 404 | 500 | 502;
  message: string;
  code?: string;
} {
  if (error instanceof AuthError) return { status: error.status, message: error.message };
  if (error instanceof PolicyDenied) {
    return {
      status: 403,
      message: decisionMessage(error),
      code: error.decision.code,
    };
  }
  // Before SessionError, which it extends: a refusal from the account server is not a missing session.
  if (error instanceof ConfigStoreError) return { status: 502, message: error.message };
  if (error instanceof SessionError) {
    return {
      status: 404,
      message: error.message,
      ...(error.code ? { code: error.code } : {}),
    };
  }
  if (error instanceof CommandRejected) return { status: 400, message: error.message };
  // A job id the machine (or an untrusted re-attach client) made up: refused before it reaches a shell, and reported as a bad request, not a server fault.
  if (error instanceof InvalidJobIdError) return { status: 400, message: error.message };
  return {
    status: 500,
    message: error instanceof Error ? error.message : 'The executor failed to run this command.',
  };
}
