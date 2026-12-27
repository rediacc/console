/**
 * Account Server Client
 *
 * Centralized HTTP client for all CLI → account server communication.
 * All requests are E2E encrypted via X25519 ECDH + AES-256-GCM tunnel.
 */

import { API_VERSION_DEFAULTS } from '@rediacc/shared/config/defaults';
import {
  E2E_CONTENT_TYPE,
  type E2eResponseEnvelope,
  openResponse,
  sealRequest,
} from '@rediacc/shared/e2e';
import {
  ACCOUNT_API_PREFIX,
  executorAccountPath,
  matchExecutorRoute,
} from '@rediacc/shared/subscription/executor-account-routes';
import {
  API_TOKEN_IP_REBIND_PATH,
  type ApiTokenIpRebindRequest,
  type ApiTokenIpRebindResponse,
  TOKEN_IP_MISMATCH,
  type TokenIpRebindHint,
} from '@rediacc/shared/subscription/types';
import { consentText } from '../../i18n/consent.js';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import { getInstallMethod, getNpmUpdateCommand } from '../../utils/platform.js';
import { VERSION } from '../../version.js';
import { writeServerLog, writeStderr } from '../core/request-context.js';
import { resolveChannel } from '../update/updater.js';
import { getServerKeyMaterial, ServerInfoStatusError } from './account-client-serverkey.js';
import { currentExecutorPrincipal, type ExecutorPrincipal } from './executor-principal.js';
import {
  getSubscriptionServerUrl,
  getSubscriptionTokenState,
  normalizeServerUrl,
} from './subscription-auth.js';
import {
  TERMS_ACCEPTANCE_REQUIRED,
  TERMS_NOTICE_HEADER,
  termsRequiredError,
  textVersionError,
  warnUpcomingTerms,
} from './terms-answers.js';
import { ensureRebound } from './token-ip-rebind.js';

export {
  getServerKeyMaterial,
  ServerE2eKeyUnavailableError,
  ServerInfoStatusError,
} from './account-client-serverkey.js';

/** Default HTTP method for account server requests. */
const DEFAULT_HTTP_METHOD = 'GET';

export interface AccountFetchOptions {
  /** HTTP method (default: GET) */
  method?: string;
  /** Request body (will be JSON-serialized) */
  body?: unknown;
  /** Headers beside the ones every request carries, which they never replace (the receipt of an approval). */
  headers?: Record<string, string>;
  /** Explicit Bearer token (bypasses stored token lookup) */
  token?: string;
  /** Explicit server URL (bypasses stored token/config lookup) */
  serverUrl?: string;
  /** Skip authentication header entirely (for unauthenticated endpoints) */
  noAuth?: boolean;
  /**
   * Offer to move the token to this IP when the server answers TOKEN_IP_MISMATCH
   * (default true). Background callers (audit flush, telemetry) pass false: a
   * prompt during a timed-out send or an exit flush would be wrong.
   */
  ipRebind?: boolean;
  /**
   * Test seam: the fetch that carries the tunnel request (the rebind and the retry included).
   * Production passes nothing and the global fetch is used; the config-sync harness routes each
   * device through its own client address.
   */
  fetchImpl?: typeof fetch;
  /** Test seam: the server's E2E key. Production passes nothing and getServerKeyMaterial(serverUrl) resolves it. */
  serverKey?: { key: CryptoKey; keyId: string };
}

export interface AccountFetchError extends Error {
  status: number;
  code?: string;
  /** The parsed inner error body (`rebind`, `retryAfter`, `attemptsRemaining`, `reason`, ...). */
  details?: Record<string, unknown>;
}

/**
 * Fetch server-info from an account server (unauthenticated, no tunnel).
 * Used during login to auto-sync update channel and discover e2e keys.
 */
export interface ServerInfo {
  e2e?: { keys?: { keyId: string; publicKeySpki: string }[] };
  apiVersion: number;
  minCliVersion: string;
  warnCliVersion: string | null;
  environment: string;
  updateChannel?: string;
}

export async function fetchServerInfo(serverUrl: string): Promise<ServerInfo> {
  const url = `${normalizeServerUrl(serverUrl)}/account/api/v1/.well-known/server-info`;
  const res = await fetch(url, {
    headers: { 'User-Agent': `rdc/${VERSION}` },
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new ServerInfoStatusError(res.status);
  return res.json() as Promise<ServerInfo>;
}

/** Handle 426 (CLI upgrade required) response from the account server. */
function handle426Response(
  parsed: { error?: string; minVersion?: string; currentVersion?: string; updateChannel?: string },
  method: string
): never {
  const currentChannel = resolveChannel();
  const serverChannel = parsed.updateChannel;
  const lines = [
    parsed.error ?? API_VERSION_DEFAULTS.UPGRADE_ERROR_MSG,
    '',
    `  Current: ${parsed.currentVersion ?? VERSION}`,
    `  Required: ${parsed.minVersion ?? API_VERSION_DEFAULTS.UNKNOWN_VERSION}`,
  ];
  if (serverChannel && serverChannel !== currentChannel) {
    lines.push(`  Channel: ${currentChannel} (server recommends: ${serverChannel})`);
    const updateCmd =
      method === 'sea'
        ? `rdc update --channel ${serverChannel}`
        : getNpmUpdateCommand(serverChannel);
    lines.push(`  Fix: ${updateCmd}`);
  } else {
    const updateCmd = method === 'sea' ? 'rdc update' : getNpmUpdateCommand(currentChannel);
    lines.push(`  Update: ${updateCmd}`);
  }
  const msg = lines.join('\n');
  writeStderr(`\n${msg}\n\n`);
  throw createAccountError(msg, 426, 'CLI_UPGRADE_REQUIRED');
}

/**
 * A Cloudflare edge block (the WAF rule that allowlists bench source IPs answers its own page, or a
 * `cf-mitigated` header) is not an account API refusal: the request never reached the server.
 */
export const EDGE_BLOCK_MESSAGE =
  "HTTP 403: Cloudflare blocked this request before it reached the account server. If this is a bench host, this machine's IP is not on the bench allowlist: run `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bench_access preflight`.";

const EDGE_BLOCK_PAGE =
  /Attention Required! \| Cloudflare|Sorry, you have been blocked|error code: 1020/i;

/** How many rejected fields of one request an error names. */
const MAX_FIELD_ERRORS = 5;

/** `message` followed by the fields the server rejected and why, when its body lists them (`details: [{ path, message }]`, the answer to a request its schema refuses). */
function withFieldErrors(message: string, details: unknown): string {
  if (!Array.isArray(details)) return message;
  const fields = (details as ({ path?: unknown; message?: unknown } | null)[]).flatMap((d) => {
    if (typeof d?.message !== 'string') return [];
    return [typeof d.path === 'string' && d.path !== '' ? `${d.path}: ${d.message}` : d.message];
  });
  if (fields.length === 0) return message;
  const more = fields.length > MAX_FIELD_ERRORS ? '; ...' : '';
  return `${message}: ${fields.slice(0, MAX_FIELD_ERRORS).join('; ')}${more}`;
}

/** The message of a failed tunnel response: the server's own `error`, the edge-block text, or the bare status. */
export async function tunnelErrorMessage(resp: Response): Promise<string> {
  const text = await resp.text().catch(() => '');
  try {
    const parsed = JSON.parse(text) as { error?: unknown; details?: unknown };
    if (typeof parsed.error === 'string') return withFieldErrors(parsed.error, parsed.details);
  } catch {
    // not JSON: an edge page or an empty body
  }
  const blocked =
    resp.status === 403 && (resp.headers.has('cf-mitigated') || EDGE_BLOCK_PAGE.test(text));
  return blocked ? EDGE_BLOCK_MESSAGE : `HTTP ${resp.status}`;
}

/** The account server's `error` when a request outlived its deadline (HTTP 504, `private/account/src/middleware/deadline.ts`). */
const DEADLINE_ERROR = 'deadline';

/** The `code` of the error a deadline answer becomes. */
export const ACCOUNT_DEADLINE = 'ACCOUNT_DEADLINE';

/** The account calls whose step has a name of its own; any other call is named by its request line. */
const DEADLINE_STEPS: readonly (readonly [string, string])[] = [
  ['/backups/retention/preview', 'the backup retention preview'],
  ['/backups/manifests', 'the backup manifest read'],
  ['/backups/usage', 'the backup usage read'],
];

interface AccountCall {
  method: string;
  path: string;
}

/** The message of a request deadline: the step that ran out of time, that the server (not the machine or the network) gave up, and whether a repeat is safe. */
function deadlineMessage(call: AccountCall | undefined, writeOutcomeUnknown: boolean): string {
  const method = (call?.method ?? DEFAULT_HTTP_METHOD).toUpperCase();
  const pathname = (call?.path ?? '').split('?')[0].replace(`${ACCOUNT_API_PREFIX}`, '');
  const named = DEADLINE_STEPS.find(([prefix]) => pathname.startsWith(prefix));
  const step = named ? named[1] : `${method} ${pathname || 'the request'}`;
  // The server states an unknown write outcome and never states "nothing changed": only a read is known to be safe to repeat.
  const isRead = method === 'GET' || method === 'HEAD';
  let hint = 'The outcome of this change is unknown: check its state before repeating it.';
  if (isRead) {
    hint = 'Try again in a moment, or narrow the request to fewer repositories or snapshots.';
  } else if (!writeOutcomeUnknown) {
    hint =
      'The server did not say whether this change was applied: check its state before repeating it.';
  }
  return `The account server hit its request deadline during ${step} and answered HTTP 504 (this is the server, not the connection to it). ${hint}`;
}

/** Whether a plain tunnel-level body states `writeOutcome: 'unknown'`. */
async function writeOutcomeIsUnknown(resp: Response): Promise<boolean> {
  try {
    return ((await resp.json()) as { writeOutcome?: unknown }).writeOutcome === 'unknown';
  } catch {
    return false;
  }
}

function isDeadline(error: unknown, status: number): boolean {
  return status === 504 && error === DEADLINE_ERROR;
}

/**
 * Send an E2E-encrypted request to the account server.
 *
 * All requests go through POST /account/api/v1/tunnel.
 * The original method, path, headers, and body are encrypted inside the envelope.
 *
 * @param path - API path (e.g. '/account/api/v1/licenses/status')
 * @param options - Request options
 * @returns Parsed JSON response body
 * @throws AccountFetchError on non-2xx responses
 * @throws Error on encryption/network failures
 */
export async function accountServerFetch<T = unknown>(
  path: string,
  options: AccountFetchOptions = {}
): Promise<T> {
  const principal = currentExecutorPrincipal();
  if (principal && !(principal.unlistedIsOwn && !isExecutorRoute(path, options.method))) {
    return executorRouteFetch<T>(path, options, principal);
  }
  // Resolve the token once, so the rebind and the retry use the SAME token as the refused request (stored, REDIACC_TOKEN, or options.token).
  const token = options.noAuth ? undefined : (options.token ?? resolveStoredToken());
  const serverUrl = options.serverUrl ?? resolveServerUrl();
  try {
    return await accountServerFetchOnce<T>(path, options, token, serverUrl);
  } catch (error) {
    if (!isTokenIpMismatch(error) || token === undefined || options.ipRebind === false) {
      throw error;
    }
    return reboundRetry<T>(path, options, token, serverUrl, error);
  }
}

function isTokenIpMismatch(error: unknown): error is AccountFetchError {
  const e = error as Partial<AccountFetchError> | null;
  return e?.status === 403 && e.code === TOKEN_IP_MISMATCH;
}

/** Move the token to this IP (prompting on a TTY), then replay the refused request exactly once. */
async function reboundRetry<T>(
  path: string,
  options: AccountFetchOptions,
  token: string,
  serverUrl: string,
  refusal: AccountFetchError
): Promise<T> {
  const hint: TokenIpRebindHint = refusal.details?.rebind === 'relogin' ? 'relogin' : 'totp';
  await ensureRebound({
    token,
    hint,
    rebind: (code) =>
      accountServerFetchOnce<ApiTokenIpRebindResponse>(
        API_TOKEN_IP_REBIND_PATH,
        {
          method: 'POST',
          body: { code } satisfies ApiTokenIpRebindRequest,
          fetchImpl: options.fetchImpl,
          serverKey: options.serverKey,
        },
        token,
        serverUrl
      ),
  });
  // Exactly one retry. A second mismatch (say, IPv4 and IPv6 egress alternating) is reported, never prompted again.
  try {
    return await accountServerFetchOnce<T>(path, options, token, serverUrl);
  } catch (retryError) {
    if (!isTokenIpMismatch(retryError)) throw retryError;
    throw createAccountError(
      t('errors.subscription.ipRebind.stillMismatched'),
      403,
      TOKEN_IP_MISMATCH,
      retryError.details
    );
  }
}

/** Inner request headers: the CLI version, the bearer token when there is one, and the body type. */
function innerHeaders(token: string | undefined, hasBody: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'x-cli-version': VERSION,
  };
  if (token !== undefined) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (hasBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

/** One tunnel round trip with an already-resolved token (undefined sends no Authorization header). */
async function accountServerFetchOnce<T>(
  path: string,
  options: AccountFetchOptions,
  token: string | undefined,
  serverUrl: string,
  more: Record<string, string> = {}
): Promise<T> {
  const method = options.method ?? DEFAULT_HTTP_METHOD;
  const headers = {
    ...options.headers,
    ...innerHeaders(token, options.body !== undefined),
    ...more,
  };

  // Encrypt the request
  const { serverKey, keyId, send } = await tunnelTransport(options, serverUrl);
  const { envelope, aesKey } = await sealRequest(
    serverKey,
    keyId,
    method,
    path,
    headers,
    options.body ?? null
  );

  // Send through the tunnel
  const tunnelUrl = `${serverUrl}/account/api/v1/tunnel`;
  const resp = await send(tunnelUrl, {
    method: 'POST',
    headers: { 'Content-Type': E2E_CONTENT_TYPE },
    body: JSON.stringify(envelope),
  });

  // Tunnel-level errors (decryption failed, invalid envelope) are plain JSON
  if (!resp.ok) {
    const raw = resp.clone();
    const message = await tunnelErrorMessage(resp);
    if (isDeadline(message, resp.status)) {
      throw createAccountError(
        deadlineMessage({ method, path }, await writeOutcomeIsUnknown(raw)),
        resp.status,
        ACCOUNT_DEADLINE
      );
    }
    throw closedPlaceError(resp.status) ?? createAccountError(message, resp.status);
  }

  // Decrypt the response
  const responseEnvelope = (await resp.json()) as E2eResponseEnvelope;
  const { status, body } = await openResponse(aesKey, responseEnvelope);

  return settleInnerResponse<T>(body, status, resp.headers, { method, path });
}

/** Parse an inner response and apply the rules both transports share: the 426 upgrade gate, the Terms notice, and the typed error for a failed status. */
function settleInnerResponse<T>(
  body: string,
  status: number,
  headers: Headers | undefined,
  call?: AccountCall
): T {
  // Parse the decrypted response
  const parsed: T & { error?: string; code?: string } = parseInnerBody<T>(body, status);

  // Handle CLI upgrade required (426). Pre-release builds (e.g. "0.0.0-dev") are developer artifacts, their channel governs suitability, not the server's numeric min-version gate. Swallow the 426 silently so callers treat it as a no-op instead of printing a nonsensical "upgrade your dev build" banner.
  if (status === 426) {
    if (VERSION.includes('-')) {
      // Dev build: synthesize an empty result. `Object.create(null)` returns `any` so it's assignable to an arbitrary generic T without an object
      // literal assertion. Callers' `.catch(() => null)` paths don't run.
      return Object.create(null);
    }
    handle426Response(parsed, getInstallMethod());
  }

  warnUpcomingTerms(headers?.get(TERMS_NOTICE_HEADER) ?? null);

  // Check the inner HTTP status
  if (status >= 400) {
    throwInnerStatusError(parsed, status, call);
  }

  return parsed;
}

/** The header naming the principal an executor-route call acts for (PLAN-executor-account-routes Design 4). */
export const ON_BEHALF_OF_HEADER = 'X-Rediacc-On-Behalf-Of';

/** The `code` of the error a call made inside a container dispatch carries when the executor route table does not list it. */
export const EXECUTOR_ROUTE_NOT_SERVED = 'EXECUTOR_ROUTE_NOT_SERVED';

/**
 * The named refusal of an unlisted call inside a container dispatch, thrown before any network. The person gets one plain
 * sentence; the call itself is on the error and in the executor's own log, never in the text.
 */
function executorRouteNotServed(method: string, path: string): ValidationError {
  return Object.assign(new ValidationError(t('errors.executorRouteNotServed')), {
    code: EXECUTOR_ROUTE_NOT_SERVED,
    method,
    path,
  });
}

/** One line in the executor's log for a call its route table does not list, without the query and with a long segment (a token or a hash) left out. */
function logNotServed(method: string, path: string): void {
  const route = path.split('?')[0].replace(/[^/]{24,}/g, '...');
  writeServerLog(`${EXECUTOR_ROUTE_NOT_SERVED} ${method} ${route}`);
}

/** The executor URL suffix (`<executor path>[?query]`) of a call the route table lists; throws the named error for any other call. */
function executorRouteTarget(method: string, path: string): { url: string; pathname: string } {
  const queryAt = path.indexOf('?');
  const pathname = queryAt < 0 ? path : path.slice(0, queryAt);
  const query = queryAt < 0 ? '' : path.slice(queryAt + 1);
  const inner = pathname.startsWith(`${ACCOUNT_API_PREFIX}/`)
    ? pathname.slice(ACCOUNT_API_PREFIX.length + 1)
    : undefined;
  if (inner === undefined || !matchExecutorRoute(method, inner, query)) {
    throw executorRouteNotServed(method, path);
  }
  return { url: `${executorAccountPath(inner)}${query ? `?${query}` : ''}`, pathname };
}

function isExecutorRoute(path: string, method = DEFAULT_HTTP_METHOD): boolean {
  try {
    executorRouteTarget(method.toUpperCase(), path);
    return true;
  } catch {
    return false;
  }
}

/**
 * One account call inside a dispatch that acts for its caller. A daemon's call (`sealed`) takes the same route through
 * the tunnel, like every other call it makes. In container mode the proxy egress refuses the sealed tunnel, so a call the executor
 * route table lists goes plain to `/account/api/v1/proxy/account/<inner>` with the placeholder bearer the egress swaps and
 * the principal's token id in `X-Rediacc-On-Behalf-Of`. An unlisted call, or a principal with no token id, throws by name
 * before any network. The response is settled exactly as a tunnel response is, so callers branch alike on both paths.
 */
async function executorRouteFetch<T>(
  path: string,
  options: AccountFetchOptions,
  principal: ExecutorPrincipal
): Promise<T> {
  const method = (options.method ?? DEFAULT_HTTP_METHOD).toUpperCase();
  if (!isExecutorRoute(path, method)) logNotServed(method, path);
  const target = executorRouteTarget(method, path);
  if (!principal.tokenId) {
    throw new ValidationError(
      `The caller of this command carries no token id, so the executor cannot act on its behalf for ${method} ${target.pathname}.`
    );
  }
  const token = options.noAuth ? undefined : (options.token ?? resolveStoredToken());
  const serverUrl = options.serverUrl ?? resolveServerUrl();
  const onBehalf = { [ON_BEHALF_OF_HEADER]: principal.tokenId };
  if (principal.sealed) {
    return accountServerFetchOnce<T>(
      target.url,
      { ...options, method },
      token,
      serverUrl,
      onBehalf
    );
  }
  const headers = {
    ...options.headers,
    ...innerHeaders(token, options.body !== undefined),
    ...onBehalf,
  };
  const send = options.fetchImpl ?? fetch;
  const resp = await send(`${serverUrl}${target.url}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  return settleInnerResponse<T>(await resp.text(), resp.status, resp.headers, { method, path });
}

/** Throws the typed error for a failed inner response (a Terms refusal gets its own error). */
function throwInnerStatusError(
  parsed: { error?: string; code?: string; details?: Record<string, unknown> },
  status: number,
  call?: AccountCall
): never {
  if (isDeadline(parsed.error, status)) {
    const unknown = (parsed as { writeOutcome?: unknown }).writeOutcome === 'unknown';
    throw createAccountError(deadlineMessage(call, unknown), status, ACCOUNT_DEADLINE);
  }
  if (status === 403 && parsed.code === TERMS_ACCEPTANCE_REQUIRED) {
    throw termsRequiredError(mergedFields(parsed));
  }
  const known =
    closedPlaceError(status, mergedFields(parsed)) ??
    textVersionError(status, mergedFields(parsed));
  if (known) throw known;
  const orgSession = orgSessionRefusalError(parsed, status);
  if (orgSession) throw orgSession;
  const orgTwoFactor = orgTwoFactorRefusalError(parsed, status);
  if (orgTwoFactor) throw orgTwoFactor;
  if (status === 503 && parsed.code === DELEGATION_CERT_REFUSED) {
    throw Object.assign(
      new ValidationError(t('errors.delegationCertRefused', { code: DELEGATION_CERT_REFUSED })),
      { status, code: DELEGATION_CERT_REFUSED }
    );
  }
  const msg = withFieldErrors(
    parsed.error ?? `Account server returned HTTP ${status}`,
    parsed.details
  );
  throw createAccountError(msg, status, parsed.code, mergedFields(parsed));
}

/** The server's refusal code for a country the law closes. */
const COUNTRY_CLOSED = 'COUNTRY_CLOSED';

/** 451: the request came from a country the law closes. One line for the user; licenses already issued stay valid. */
function closedPlaceError(
  status: number,
  details: Record<string, unknown> = {}
): ValidationError | undefined {
  if (status !== 451) return undefined;
  return Object.assign(new ValidationError(consentText('cliClosedPlace')), {
    status,
    code: COUNTRY_CLOSED,
    details,
  });
}

/** The refusal's fields from the top level of the body and from `details`, `details` winning (the server spreads them to the top level). */
function mergedFields(parsed: { details?: Record<string, unknown> }): Record<string, unknown> {
  return { ...(parsed as Record<string, unknown>), ...parsed.details };
}

/**
 * The organization-session refusals as one validation-class line each: a session bound to another organization
 * (403 ORG_SESSION_MISMATCH), an organization that requires its own sign-in (403 SSO_REQUIRED) and a session the
 * server revoked whole (401 SESSION_REBIND). The fields sit at the top level of the body or under `details`.
 */
const ORG_SESSION_REFUSAL_STATUS: Record<string, number> = {
  ORG_SESSION_MISMATCH: 403,
  SSO_REQUIRED: 403,
  SESSION_REBIND: 401,
};

function orgSessionMessage(code: string, text: (key: string) => string): string {
  if (code === 'ORG_SESSION_MISMATCH') {
    const orgId = text('sessionOrgId');
    return orgId ? t('errors.session.orgMismatch', { orgId }) : t('errors.session.orgMismatchNoId');
  }
  if (code === 'SSO_REQUIRED') {
    const loginUrl = text('loginUrl');
    return loginUrl
      ? t('errors.session.ssoRequired', { loginUrl })
      : t('errors.session.ssoRequiredNoUrl');
  }
  const reason = text('reason');
  return reason ? t('errors.session.rebind', { reason }) : t('errors.session.rebindNoReason');
}

function orgSessionRefusalError(
  parsed: { code?: string; details?: Record<string, unknown> },
  status: number
): ValidationError | undefined {
  const code = parsed.code ?? '';
  if (ORG_SESSION_REFUSAL_STATUS[code] !== status) return undefined;
  const fields = mergedFields(parsed);
  const text = (key: string): string => {
    const value = fields[key];
    return typeof value === 'string' ? value : '';
  };
  return Object.assign(new ValidationError(orgSessionMessage(code, text)), {
    status,
    code,
    details: fields,
  });
}

/** The server's refusal code for a member suspended in an organization that requires two-factor authentication. */
const ORG_TWO_FACTOR_REQUIRED = 'ORG_TWO_FACTOR_REQUIRED';

/** The org 2FA refusal (403) as one validation-class line naming the organization and where to turn 2FA on, as far as the body carries them: a body with no `orgId` gets the `requiredNoOrg` or `requiredBare` line, which names no organization. */
function orgTwoFactorRefusalError(
  parsed: { code?: string; details?: Record<string, unknown> },
  status: number
): ValidationError | undefined {
  if (status !== 403 || parsed.code !== ORG_TWO_FACTOR_REQUIRED) return undefined;
  const fields = mergedFields(parsed);
  const orgId = typeof fields.orgId === 'string' ? fields.orgId : '';
  const setupUrl = typeof fields.setupUrl === 'string' ? fields.setupUrl : '';
  let message: string;
  if (orgId && setupUrl) message = t('errors.orgTwoFactor.required', { orgId, setupUrl });
  else if (orgId) message = t('errors.orgTwoFactor.requiredNoUrl', { orgId });
  else if (setupUrl) message = t('errors.orgTwoFactor.requiredNoOrg', { setupUrl });
  else message = t('errors.orgTwoFactor.requiredBare');
  return Object.assign(new ValidationError(message), {
    status,
    code: ORG_TWO_FACTOR_REQUIRED,
    details: fields,
  });
}

/** The code an on-prem server answers with (503) while it runs on the free tier after refusing its cert at boot. */
const DELEGATION_CERT_REFUSED = 'DELEGATION_CERT_REFUSED';

const NON_JSON_SNIPPET_MAX = 120;

/**
 * Parse the decrypted inner body. A router-level reply (Hono's plain "404 Not Found" for a route
 * the deployed server lacks) is text, not JSON; it surfaces as an error carrying the HTTP status
 * and a body snippet instead of a bare JSON.parse message with no status.
 */
function parseInnerBody<T>(body: string, status: number): T & { error?: string; code?: string } {
  if (!body) return {} as T & { error?: string; code?: string };
  try {
    return JSON.parse(body) as T & { error?: string; code?: string };
  } catch {
    const snippet = body.trim().slice(0, NON_JSON_SNIPPET_MAX);
    throw createAccountError(
      `Account server returned HTTP ${status} with a non-JSON body: ${snippet}`,
      status
    );
  }
}

/** The server key and the fetch a tunnel request to `serverUrl` uses: the test seams when given, else that server's key. */
async function tunnelTransport(options: AccountFetchOptions, serverUrl: string) {
  const { key: serverKey, keyId } = options.serverKey ?? (await getServerKeyMaterial(serverUrl));
  return { serverKey, keyId, send: options.fetchImpl ?? fetch };
}

function resolveServerUrl(): string {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind === 'ready') {
    return tokenState.serverUrl;
  }
  return getSubscriptionServerUrl();
}

function resolveStoredToken(): string {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    throw new ValidationError(t('errors.subscription.tokenRequired'));
  }
  return tokenState.token.token;
}

function createAccountError(
  message: string,
  status: number,
  code?: string,
  details?: Record<string, unknown>
): AccountFetchError {
  const error = new Error(message) as AccountFetchError;
  error.status = status;
  if (code) error.code = code;
  if (details) error.details = details;
  return error;
}
