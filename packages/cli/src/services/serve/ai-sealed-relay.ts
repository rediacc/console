/**
 * The executor's check of a sealed AI request the account relayed (shared ai/sealed-relay.ts,
 * PLAN-config-unlock-security Design E2-E3).
 *
 * Runs after the sealed channel opened the request (sealed-channel.ts) and before the AI route
 * parses it:
 *
 *   1. the fields only the account supplies (allowances, the conversation's owner, the author, the
 *      answerer's role, a fix run, a task id, an approval's step-up method) are stripped from the
 *      opened body, whoever sealed it;
 *   2. relay claims beside the frame are taken only from an attested principal (the account's own
 *      `proxy:attest` leg) and only when their MAC verifies under that leg's bearer for this route,
 *      user, org and session before their expiry;
 *   3. the summary the relay judged must equal the summary recomputed from the opened body, so a
 *      summary that lied about the conversation, the model, a card answer or an approved command
 *      never runs;
 *   4. the claims' fields are put back into the body the route reads.
 *
 * Steps 1, 3 and 4 apply to a JSON route only. A sealed request to a route that is not JSON (the
 * transcription upload) has its claims verified and then discarded, and its body is not stripped.
 *
 * A clear request (the CLI's own token, a test harness) passes untouched: the routes' own checks
 * govern it, and the account-only fields are read from an attested principal alone (ai-routes.ts).
 */

import {
  AI_ACCOUNT_FIELDS,
  AI_SEALED_ROUTES,
  aiSummaryOf,
  RelayClaimsError,
  sameSummary,
  verifyRelayClaims,
} from '@rediacc/shared/ai/sealed-relay';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { Context, MiddlewareHandler } from 'hono';
import { bearerOf } from './auth.js';
import { rebindSealedRequest, sealedContextOf } from './sealed-channel.js';
import type { SessionPrincipal } from './sessions.js';

const JSON_ROUTES = new Set<string>([
  AI_SEALED_ROUTES.chat,
  AI_SEALED_ROUTES.tasks,
  AI_SEALED_ROUTES.mode,
  AI_SEALED_ROUTES.approval,
  AI_SEALED_ROUTES.test,
  AI_SEALED_ROUTES.models,
]);

const SEALED_AI_ROUTES = new Set<string>(Object.values(AI_SEALED_ROUTES));

type Authenticate = (header: string | undefined) => Promise<SessionPrincipal>;

function refusal(c: Context, error: RelayClaimsError): Response {
  return c.json(
    { error: error.message, code: error.code },
    error.code === 'AI_RELAY_MALFORMED' ? 400 : 403
  );
}

/** The opened JSON body, or a malformed refusal. */
async function bodyOf(c: Context): Promise<Record<string, unknown>> {
  try {
    const parsed = (await c.req.raw.clone().json()) as unknown;
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // falls through
  }
  throw new RelayClaimsError(
    'The sealed AI request body is not a JSON object.',
    'AI_RELAY_MALFORMED'
  );
}

/** The verified claims of a relayed request, or undefined for one the relay did not sign. */
async function verifiedClaims(
  c: Context,
  token: string | undefined,
  sessionId: string,
  authenticate: Authenticate
) {
  if (!token) return undefined;
  const header = c.req.header('authorization');
  const principal = await authenticate(header);
  if (principal.attested !== true) {
    throw new RelayClaimsError(
      'Relay claims are taken only from the account server leg.',
      'AI_RELAY_UNATTESTED'
    );
  }
  return verifyRelayClaims(token, bearerOf(header), {
    route: c.req.path,
    userId: principal.userId,
    orgId: principal.orgId,
    sessionId,
    now: Date.now(),
  });
}

/** The body the route reads: the account-only fields stripped, then the verified claims' fields put back. */
function rebuiltBody(
  route: string,
  body: Record<string, unknown>,
  fields: Record<string, unknown> | undefined
): Record<string, unknown> {
  const owned = AI_ACCOUNT_FIELDS[route] ?? [];
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (!owned.includes(key)) out[key] = value;
  }
  for (const key of owned) {
    if (fields && Object.hasOwn(fields, key)) out[key] = fields[key];
  }
  return out;
}

function replaceBody(c: Context, body: Record<string, unknown>): void {
  const previous = c.req.raw;
  const headers = new Headers(previous.headers);
  headers.set('content-type', 'application/json');
  headers.delete('content-length');
  const request = new Request(previous.url, {
    method: previous.method,
    headers,
    body: JSON.stringify(body),
  });
  rebindSealedRequest(previous, request);
  c.req.raw = request;
  c.req.bodyCache = {};
}

/** Check a relayed request and rebuild the body its route reads; throws RelayClaimsError. */
async function admitRelayed(
  c: Context,
  route: string,
  sealed: { sessionId: string; relayClaims?: string },
  authenticate: Authenticate
): Promise<void> {
  const claims = await verifiedClaims(c, sealed.relayClaims, sealed.sessionId, authenticate);
  if (!JSON_ROUTES.has(route)) return;
  const body = await bodyOf(c);
  if (claims && !sameSummary(claims.summary, await aiSummaryOf(route, body, getCommand))) {
    throw new RelayClaimsError(
      'The summary the account judged is not the sealed request.',
      'AI_RELAY_SUMMARY_MISMATCH'
    );
  }
  replaceBody(c, rebuiltBody(route, body, claims?.fields));
}

export function aiSealedRelayMiddleware(authenticate: Authenticate): MiddlewareHandler {
  return async (c, next) => {
    const route = c.req.path;
    const sealed = sealedContextOf(c.req.raw);
    if (!sealed || !SEALED_AI_ROUTES.has(route) || c.req.method !== 'POST') return next();
    try {
      await admitRelayed(c, route, sealed, authenticate);
    } catch (error) {
      if (error instanceof RelayClaimsError) return refusal(c, error);
      throw error;
    }
    return next();
  };
}
