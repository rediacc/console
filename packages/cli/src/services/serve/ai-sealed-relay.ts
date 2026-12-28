/**
 * The executor's check of a sealed AI request the account relayed (shared ai/sealed-relay.ts,
 * PLAN-config-unlock-security Design E2-E3).
 *
 * Runs after the sealed channel opened the request (sealed-channel.ts) and before the AI route
 * parses it:
 *
 *   0. a form submit's `secrets` list (PLAN-ai-ask-form D4) is taken out of the opened body before
 *      anything else reads it and kept beside the request for the form route alone
 *      ({@link formSecretsOf}), so no summary, claim, log or later middleware sees a secret;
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
import { type RunSlice, stepKeyOfSlice } from '@rediacc/shared/config-crypto';
import type { Context, MiddlewareHandler } from 'hono';
import { bearerOf } from './auth.js';
import { rebindSealedRequest, sealedContextOf } from './sealed-channel.js';
import type { SessionPrincipal } from './sessions.js';
import { rebindArrival } from './turn-stations.js';

const JSON_ROUTES = new Set<string>([
  AI_SEALED_ROUTES.chat,
  AI_SEALED_ROUTES.tasks,
  AI_SEALED_ROUTES.mode,
  AI_SEALED_ROUTES.approval,
  AI_SEALED_ROUTES.test,
  AI_SEALED_ROUTES.models,
  AI_SEALED_ROUTES.form,
  AI_SEALED_ROUTES.formOpen,
  AI_SEALED_ROUTES.listCheck,
]);

/** The secrets a sealed form submit carried, by the request the form route reads. */
const formSecrets = new WeakMap<Request, unknown>();

/**
 * The secrets the sealed form submit `request` carried, taken out of its body by the relay check
 * (step 0), or undefined for any other request. The form route validates them; nothing else reads them.
 */
export function formSecretsOf(request: Request): unknown {
  return formSecrets.get(request);
}

/** The opened body without its `secrets`, which are kept aside for the form route. */
function withoutSecrets(body: Record<string, unknown>): {
  body: Record<string, unknown>;
  secrets: unknown;
} {
  const { secrets, ...rest } = body;
  return { body: rest, secrets };
}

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
  rebindArrival(previous, request);
  c.req.raw = request;
  c.req.bodyCache = {};
}

/**
 * Refuse a relayed request whose summary is not the one recomputed from the body it opens. AP17: an approval's or a
 * form's command digest is keyed under the step key the sealed slice carries; a request with no keyed slice
 * recomputes no summary for those routes and is refused as a mismatch.
 */
async function requireSameSummary(
  route: string,
  body: Record<string, unknown>,
  claimed: Record<string, unknown>,
  slice: RunSlice | undefined
): Promise<void> {
  const stepKey = slice?.stepKey ? stepKeyOfSlice(slice) : undefined;
  const recomputed = await aiSummaryOf(route, body, getCommand, stepKey).catch(() => undefined);
  if (!recomputed || !sameSummary(claimed, recomputed)) {
    throw new RelayClaimsError(
      'The summary the account judged is not the sealed request.',
      'AI_RELAY_SUMMARY_MISMATCH'
    );
  }
}

/** Check a relayed request and rebuild the body its route reads; throws RelayClaimsError. */
async function admitRelayed(
  c: Context,
  route: string,
  sealed: { sessionId: string; relayClaims?: string; slice?: RunSlice },
  authenticate: Authenticate
): Promise<void> {
  // A form's secrets leave the body first, before the claims, the summary or any route reads it.
  const opened = JSON_ROUTES.has(route) ? await bodyOf(c) : undefined;
  const split = route === AI_SEALED_ROUTES.form && opened ? withoutSecrets(opened) : undefined;
  if (split) replaceBody(c, split.body);
  const claims = await verifiedClaims(c, sealed.relayClaims, sealed.sessionId, authenticate);
  if (!opened) return;
  const body = split?.body ?? opened;
  if (claims) await requireSameSummary(route, body, claims.summary, sealed.slice);
  replaceBody(c, rebuiltBody(route, body, claims?.fields));
  if (split && split.secrets !== undefined) formSecrets.set(c.req.raw, split.secrets);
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
