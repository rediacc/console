/**
 * The executor end of the sealed exec channel (PLAN-config-unlock-security Design E2-E3, box E7).
 *
 * A session a v3 grant opened is SEALED (sessions.ts). Every request that names it in
 * X-Config-Session must carry one sealed request frame: in the body (`application/x-rediacc-
 * sealed+json`) or, for a bodyless GET, base64url in `X-Exec-Sealed`. This middleware runs ahead of
 * every route, so the command, job and AI routes all see the same thing:
 *
 *   1. authenticate the caller and check the session is theirs, BEFORE a counter is spent;
 *   2. refuse a clear request on a sealed session (EXEC_CHANNEL_CLEAR_REFUSED);
 *   3. open the frame strictly in counter order (replay, gap and reorder refuse);
 *   4. require the sealed method and path to be the ones the request was routed by, then hand the
 *      route a request rebuilt from the SEALED path, query, content type and body;
 *   5. seal whatever the route answers, a stream frame by frame.
 *
 * A refusal before step 3 opens the frame is answered in clear, which tells the client the
 * counter was not spent (it rewinds and reuses it). From step 3 on, every answer is sealed, so a
 * clear answer to an opened request cannot be forged by a hop. The one thing that stays clear beside
 * a sealed answer is the relay-result header (an approval's minted allowance for the relaying
 * account); nothing binds it to the sealed body, so a hop could alter it.
 */

import type { StepKey } from '@rediacc/shared/advisory';
import {
  AI_RELAY_AUTHORED_ROUTES,
  parseRelayedBody,
  RELAY_RESULT_HEADER,
  RELAYED_REQUEST_CONTENT_TYPE,
  RelayClaimsError,
} from '@rediacc/shared/ai/sealed-relay';
import { runStepDigest } from '@rediacc/shared/approval';
import type { ContractCommand } from '@rediacc/shared/cli-contract';
import {
  APPROVAL_ATTESTATION_HEADER,
  decodeFrameHeader,
  decodeRunDescriptor,
  ExecChannelError,
  type ExecChannelExecutor,
  fromBase64,
  parseSealedRequestPayload,
  type RequestKeys,
  RUN_ADMISSION_HEADER,
  RUN_DESCRIPTOR_HEADER,
  type RunSlice,
  SEALED_REQUEST_CONTENT_TYPE,
  SEALED_REQUEST_HEADER,
  SEALED_RESPONSE_CONTENT_TYPE,
  type SealedApproval,
  type SealedPass,
  sealResponseStream,
  stepKeyOfSlice,
  verifyRunAdmission,
  verifyRunDescriptor,
  verifySealedApproval,
} from '@rediacc/shared/config-crypto';
import type { Context, MiddlewareHandler } from 'hono';
import type { RequestProof } from '../core/request-context.js';
import { bearerOf } from './auth.js';
import { channelRefusal, statusFor } from './error-status.js';
import type { SessionPrincipal, SessionStore } from './sessions.js';
import { rebindArrival } from './turn-stations.js';

/** What a route learns about the sealed request it serves. */
export interface SealedRequestContext {
  sessionId: string;
  /** The request counter; the response is sealed under it. */
  n: number;
  /** The approval the client sealed beside the request, when the run was approved with a tap. */
  approval?: SealedApproval;
  /** The approved request that rdc handed over for this service to redeem. A frame that the account server relays has none. */
  pass?: SealedPass;
  /** With a pass: the digest of the run as the approval was asked for, with the values of its secrets in it. */
  stepDigest?: string;
  /** The relay claims a relayed request carried beside its frame (shared ai/sealed-relay.ts). */
  relayClaims?: string;
  /** Set once the approval was verified for this exact run (refuseUnboundSealedRun). */
  approved?: true;
  /** How the account server let this exact run in, once its word was verified (refuseUnboundSealedRun). */
  admittedBy?: RequestProof['admittedBy'];
  /** The config slice the client sealed for this one run (PLAN-config-unlock-security E4, E12). */
  slice?: RunSlice;
  /** The `ai` leaves of the org's shared config, beside a team config's slice (an AI turn's profiles). */
  sharedSlice?: RunSlice;
  /** The scoped keys of this request (its run tail scope key, its conversation key). */
  keys?: RequestKeys;
}

const sealedRequests = new WeakMap<Request, SealedRequestContext>();

/** The sealed context of the request a route is serving, or undefined for a clear request. */
export function sealedContextOf(request: Request): SealedRequestContext | undefined {
  return sealedRequests.get(request);
}

/** What the route proved about a request: that it came sealed, and that a person approved exactly this run with a passkey. */
export function proofOf(raw: Request): RequestProof {
  const sealed = sealedContextOf(raw);
  const by = sealed?.admittedBy;
  return {
    sealed: sealed !== undefined,
    approved: sealed?.approved === true,
    ...(by ? { admittedBy: by } : {}),
  };
}

/** Record the sealed context of a request opened in process (the middleware's own step; a test's seam). */
export function setSealedContext(request: Request, context: SealedRequestContext): void {
  sealedRequests.set(request, context);
}

/** Carry a sealed request's context over to the request a later middleware rebuilt from it. */
export function rebindSealedRequest(from: Request, to: Request): void {
  const context = sealedRequests.get(from);
  if (context) sealedRequests.set(to, context);
}

/** Headers that describe the clear (sealed) body and must not describe the opened one. */
const BODY_HEADERS = [
  'content-type',
  'content-length',
  'content-encoding',
  'transfer-encoding',
] as const;

function trimmedSession(c: Context): string | undefined {
  const value = c.req.header('x-config-session')?.trim();
  return value === '' ? undefined : value;
}

function clearRefusal(c: Context, status: 400 | 404, message: string, code: string): Response {
  return c.json({ error: message, code }, status);
}

/** The frame a sealed request carries (with the relay's claims beside it), or null when it carries none. */
async function frameOf(c: Context): Promise<{ frame: unknown; relayClaims?: string } | null> {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  if (contentType.startsWith(RELAYED_REQUEST_CONTENT_TYPE)) {
    try {
      const relayed = parseRelayedBody(await c.req.raw.text());
      return { frame: relayed.frame, relayClaims: relayed.claims };
    } catch (error) {
      if (!(error instanceof RelayClaimsError)) throw error;
      throw new ExecChannelError(
        'The relayed request is not a frame with claims.',
        'EXEC_CHANNEL_MALFORMED'
      );
    }
  }
  const frame = await bareFrameOf(c, contentType);
  return frame === null ? null : { frame };
}

/** A frame in the body (sealed content type) or, for a bodyless GET, in X-Exec-Sealed. */
async function bareFrameOf(c: Context, contentType: string): Promise<unknown> {
  if (contentType.startsWith(SEALED_REQUEST_CONTENT_TYPE)) {
    const text = await c.req.raw.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ExecChannelError(
        'The sealed request body is not a frame.',
        'EXEC_CHANNEL_MALFORMED'
      );
    }
  }
  const header = c.req.header(SEALED_REQUEST_HEADER);
  if (header) return decodeFrameHeader(header);
  return null;
}

/** The request the route serves: the sealed method, path, query, content type and body. */
function openedRequest(c: Context, payload: ReturnType<typeof parseSealedRequestPayload>): Request {
  const headers = new Headers(c.req.raw.headers);
  for (const name of BODY_HEADERS) headers.delete(name);
  headers.delete(SEALED_REQUEST_HEADER);
  if (payload.contentType) headers.set('content-type', payload.contentType);
  const body = payload.body === undefined ? undefined : fromBase64(payload.body);
  const request = new Request(new URL(payload.path, c.req.url), {
    method: payload.method,
    headers,
    ...(body && payload.method !== 'GET' && payload.method !== 'HEAD'
      ? { body: body as Uint8Array<ArrayBuffer> }
      : {}),
  });
  rebindArrival(c.req.raw, request);
  return request;
}

const NULL_BODY_STATUSES: ReadonlySet<number> = new Set([204, 205, 304]);

/** Seal the route's answer to request `n` and put it in place of the clear one. */
function sealAnswer(c: Context, channel: ExecChannelExecutor, n: number): void {
  const clear = c.res;
  const sealed = sealResponseStream(
    channel,
    n,
    { status: clear.status, contentType: clear.headers.get('content-type') },
    clear.body
  );
  // What the relay must learn from the answer (an approval's minted allowance) stays clear beside it.
  const relayResult = clear.headers.get(RELAY_RESULT_HEADER);
  // Unset first: Hono's setter otherwise copies the clear answer's headers (a content length among them).
  c.res = undefined;
  c.res = new Response(sealed, {
    // The real status rides inside the sealed frame; a null-body status (204, 205, 304) cannot carry the stream outside it.
    status: NULL_BODY_STATUSES.has(clear.status) ? 200 : clear.status,
    headers: {
      'Content-Type': SEALED_RESPONSE_CONTENT_TYPE,
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
      ...(relayResult ? { [RELAY_RESULT_HEADER]: relayResult } : {}),
    },
  });
}

type Authenticate = (header: string | undefined) => Promise<SessionPrincipal>;

/** Whether the request carries a sealed frame, in its body (bare or relayed) or its header. */
function carriesFrame(c: Context): boolean {
  const contentType = (c.req.header('content-type') ?? '').toLowerCase();
  return (
    !!c.req.header(SEALED_REQUEST_HEADER) ||
    contentType.startsWith(SEALED_REQUEST_CONTENT_TYPE) ||
    contentType.startsWith(RELAYED_REQUEST_CONTENT_TYPE)
  );
}

/** The relay-authored routes widened to a string list, so a request path can be matched against them. */
const RELAY_AUTHORED_PATHS: readonly string[] = AI_RELAY_AUTHORED_ROUTES;

/**
 * A clear request the account relay authors itself on a sealed session (shared ai/sealed-relay.ts
 * `AI_RELAY_AUTHORED_ROUTES`: the panel's list, an allowance revoke, a context note draft): served
 * in clear only on the account's own attested leg, never a member's token.
 */
function relayAuthored(c: Context, principal: SessionPrincipal): boolean {
  return (
    principal.attested === true &&
    c.req.method === 'POST' &&
    !carriesFrame(c) &&
    RELAY_AUTHORED_PATHS.includes(c.req.path)
  );
}

function unknownSession(c: Context): Response {
  return clearRefusal(
    c,
    404,
    'Unknown or expired session. Open a new one.',
    'EXECUTOR_SESSION_UNKNOWN'
  );
}

/**
 * Which sealed channel, if any, the request must be opened under: `null` passes it to the route
 * as a clear request, a Response refuses it in clear.
 */
async function channelOf(
  c: Context,
  sessions: SessionStore,
  authenticate: Authenticate
): Promise<{ sessionId: string; channel: ExecChannelExecutor } | Response | null> {
  const sessionId = trimmedSession(c);
  if (!sessionId || !sessions.sealedChannel(sessionId)) {
    // A sealed frame for no sealed session cannot be opened, and is never served as clear.
    return carriesFrame(c) ? unknownSession(c) : null;
  }
  let principal: SessionPrincipal;
  try {
    principal = await authenticate(c.req.header('authorization'));
  } catch {
    // The route answers the authentication failure itself, in clear: no counter was spent.
    return null;
  }
  try {
    const channel = sessions.channelFor(sessionId, principal);
    if (channel && relayAuthored(c, principal)) return null;
    return channel ? { sessionId, channel } : null;
  } catch {
    return unknownSession(c);
  }
}

/** Open the request's frame; a Response refuses it in clear, with its counter unspent. */
async function openFrame(
  c: Context,
  channel: ExecChannelExecutor
): Promise<{ n: number; plaintext: Uint8Array; relayClaims?: string } | Response> {
  try {
    const carried = await frameOf(c);
    if (carried === null) {
      throw new ExecChannelError(
        'This session is sealed: a clear request is refused. Seal the request to the session.',
        'EXEC_CHANNEL_CLEAR_REFUSED'
      );
    }
    const opened = await channel.openRequest(carried.frame);
    return carried.relayClaims ? { ...opened, relayClaims: carried.relayClaims } : opened;
  } catch (error) {
    const refused =
      error instanceof ExecChannelError
        ? error
        : new ExecChannelError('The sealed request could not be read.', 'EXEC_CHANNEL_MALFORMED');
    return clearRefusal(c, 400, refused.message, refused.code);
  }
}

/** The approval or the pass of a run, which exclude each other; a frame that the account server relays brings no pass. */
function wordOfPerson(
  { approval, pass }: ReturnType<typeof parseSealedRequestPayload>,
  isRelayed: boolean
): Pick<SealedRequestContext, 'approval' | 'pass'> {
  if (approval) return { approval };
  return pass && !isRelayed ? { pass } : {};
}

/** Hand the route the opened request, or answer a payload that does not fit its route. */
async function serveOpened(
  c: Context,
  next: () => Promise<void>,
  sessionId: string,
  opened: { n: number; plaintext: Uint8Array; relayClaims?: string }
): Promise<void> {
  try {
    const payload = parseSealedRequestPayload(opened.plaintext);
    const sealedPath = new URL(payload.path, c.req.url).pathname;
    if (payload.method !== c.req.method || sealedPath !== c.req.path) {
      throw new ExecChannelError(
        'The sealed request names another route than the one it was sent to.',
        'EXEC_CHANNEL_ROUTE_MISMATCH'
      );
    }
    const request = openedRequest(c, payload);
    sealedRequests.set(request, {
      sessionId,
      n: opened.n,
      ...wordOfPerson(payload, opened.relayClaims !== undefined),
      ...(payload.slice ? { slice: payload.slice } : {}),
      ...(payload.sharedSlice ? { sharedSlice: payload.sharedSlice } : {}),
      ...(payload.keys ? { keys: payload.keys } : {}),
      ...(opened.relayClaims ? { relayClaims: opened.relayClaims } : {}),
    });
    c.req.raw = request;
    c.req.bodyCache = {};
    await next();
  } catch (error) {
    const refused =
      error instanceof ExecChannelError
        ? error
        : new ExecChannelError('The sealed request could not be served.', 'EXEC_CHANNEL_MALFORMED');
    c.res = undefined;
    const { status, message, code } = channelRefusal(refused);
    c.res = c.json({ error: message, code }, status);
  }
}

/**
 * The middleware. `authenticate` is the executor's own (account introspection, cached), so the
 * session owner is checked before any counter is spent.
 */
export function sealedChannelMiddleware(
  sessions: SessionStore,
  authenticate: Authenticate
): MiddlewareHandler {
  return async (c, next) => {
    const sealed = await channelOf(c, sessions, authenticate);
    if (sealed === null) return next();
    if (sealed instanceof Response) return sealed;
    const opened = await openFrame(c, sealed.channel);
    if (opened instanceof Response) return opened;
    // From here the counter is spent: every answer is sealed under it.
    await serveOpened(c, next, sealed.sessionId, opened);
    sealAnswer(c, sealed.channel, opened.n);
    return undefined;
  };
}

/**
 * The step key a sealed run's slice carries (AP17): the descriptor's digest is recomputed under it. A run sealed
 * without one cannot be bound to its descriptor, so it is refused as a mismatch (fail closed).
 */
function runStepKey(slice: RunSlice | undefined): StepKey {
  try {
    return stepKeyOfSlice(slice);
  } catch (error) {
    throw new ExecChannelError((error as Error).message, 'EXEC_RUN_DESCRIPTOR_MISMATCH');
  }
}

/** A word about an approval comes from the account server alone, and a run brings one word, not two. */
function checkWordOfAccount(
  isApproval: boolean,
  isAdmission: boolean,
  { attested }: SessionPrincipal
): void {
  if ((isApproval || isAdmission) && attested !== true) {
    throw new ExecChannelError(
      'Only the account server says that a run was approved.',
      'EXEC_APPROVAL_UNBOUND'
    );
  }
  if (isApproval && isAdmission) {
    throw new ExecChannelError(
      'A run is let in by a passkey of its own or in another way, not by both.',
      'EXEC_RUN_ADMISSION_INVALID'
    );
  }
}

/**
 * The command route's check of a sealed run (Design E2-E3): the clear descriptor the account
 * server decided on must be the one recomputed from the opened request, and an approval sealed
 * beside it must be for this exact run and vouched for by the account server's attestation. A run
 * that the touch for its recipe or an open window let in brings the account server's word about that
 * instead, for exactly this run too, and never both. Either word is taken from the account server
 * alone (`principal.attested`): a run any other caller brings one with is refused. A clear run
 * without one passes. Answers the refusal, or undefined when the run may go on.
 */
export async function refuseUnboundSealedRun(
  c: Context,
  entry: Pick<
    ContractCommand,
    | 'pathKey'
    | 'positionals'
    | 'options'
    | 'createsGrand'
    | 'readsGrandOnly'
    | 'repoArg'
    | 'preview'
    | 'reversibility'
    | 'severity'
  >,
  request: {
    pathKey: string;
    requestId?: string;
    params: Record<string, unknown>;
    positionals?: Record<string, unknown>;
  },
  principal: SessionPrincipal
): Promise<Response | undefined> {
  const sealed = sealedContextOf(c.req.raw);
  const attestation = c.req.header(APPROVAL_ATTESTATION_HEADER);
  const admission = c.req.header(RUN_ADMISSION_HEADER);
  const isApproval = sealed?.approval !== undefined || attestation !== undefined;
  try {
    checkWordOfAccount(isApproval, admission !== undefined, principal);
    if (!sealed) return undefined;
    const { pathKey, requestId = '', params, positionals = {} } = request;
    const stepKey = runStepKey(sealed.slice);
    const descriptor = await verifyRunDescriptor(
      decodeRunDescriptor(c.req.header(RUN_DESCRIPTOR_HEADER)),
      entry,
      { pathKey, requestId, params, positionals },
      stepKey
    );
    if (sealed.pass) {
      sealed.stepDigest = await runStepDigest({ pathKey, params, positionals }, stepKey);
    }
    const bearer = bearerOf(c.req.header('authorization'));
    const run = {
      digest: descriptor.digest,
      userId: principal.userId,
      orgId: principal.orgId,
      sessionId: sealed.sessionId,
      now: Date.now(),
    };
    if (admission) {
      sealed.admittedBy = await verifyRunAdmission(admission, bearer, run);
      return undefined;
    }
    const { approval } = sealed;
    if (await verifySealedApproval({ approval, attestation, bearer, ...run })) {
      sealed.approved = true;
      sealed.admittedBy = 'passkey';
    }
    return undefined;
  } catch (error) {
    const { status, message, code } = statusFor(error);
    return c.json({ error: message, ...(code ? { code } : {}) }, status);
  }
}
