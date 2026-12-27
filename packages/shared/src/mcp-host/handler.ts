/**
 * The remote MCP Worker, one per region at `mcp.<region>.rediacc.cloud` (agent/plans/PLAN-rmcp-remote-worker.md).
 *
 * The transport, the `tools/call` forward, the bearer path, grant resolution (resolve.ts over the `GRANTS` binding), the rate limits (the `RATE` Durable Object) and confirmation are in place; the OAuth authorization server (oauth/, RW-A1) supplies `verifyAccessToken` and owns the authorize, token, register and metadata routes. A Worker deployed without `OAUTH_KV` or `AUTH_REQUEST_KEY` serves no OAuth route and answers every OAuth access token as invalid. A Worker deployed without `GRANTS` resolves every grant to nothing, so each MCP request is answered 401, which is the answer an unknown grant gets anyway (Design 5). `/internal/revoke` purges the grant cache (revoke.ts). A request at `/g/<id>` whose id carries another region's prefix is answered `REDIACC_WRONG_REGION` with that region's URL before anything else runs (oauth/region.ts, Design 12).
 */

import { serveApprovePage } from './approve-page/serve.js';
import { createConfirmation } from './confirm.js';
import type { ExecutorBinding } from './executor.js';
import type { HostExecutionContext, HostKvNamespace } from './host-types.js';
import { type MetricsDataset, messageOf, outcomeOf, recordCall, toolOf } from './metrics.js';
import { createOAuth, type OAuth } from './oauth/index.js';
import { wrongRegionResponse } from './oauth/region.js';
import { doRateLimiter, MemoryRateLimiter, type RateLimiter, type RateNamespace } from './rate.js';
import { createGrantResolver, type GrantResolver, type GrantsBinding } from './resolve.js';
import { handleRevoke, REVOKE_PATH } from './revoke.js';
import { createMcpTransport, type McpTransport } from './transport.js';

export { GrantRateObject } from './rate.js';

export interface Env {
  /** The region this host serves; absent on a self-hosted server, whose grant ids carry no region prefix. */
  REGION?: string;
  ENVIRONMENT: string;
  MCP_HOST: string;
  /** The region's account origin: the host of a re-authorization link. */
  ACCOUNT_URL: string;
  /** The proxy Worker's `McpExecutor` entrypoint (Design 1); bound per region by the deploy (RW-D2). */
  EXECUTOR?: ExecutorBinding;
  /** The account Worker's `GrantResolver` entrypoint, whose `resolveGrant` answers a grant (Design 4). */
  GRANTS?: GrantsBinding;
  /** The per-grant rate-limit Durable Object (Design 8); absent, limits hold per isolate only. */
  RATE?: RateNamespace;
  /** A limiter object for a host with no Durable Object: the Node host passes its account-database limiter (RW-OP3). Wins over `RATE`. */
  RATE_LIMITER?: RateLimiter;
  /** Worker secret sealing confirmation state (Design 6); absent, every client confirms through the `confirm` argument. */
  CONFIRM_KEY?: string;
  /** The OAuth provider's store, one namespace per region (Design 12); absent, no OAuth route is served. */
  OAUTH_KV?: HostKvNamespace;
  /** Worker secret signing the `authRequest` handles of `/authorize` (Design 2); absent, no OAuth route is served. */
  AUTH_REQUEST_KEY?: string;
  /** Worker secret the account presents to `/internal/revoke`; absent, the route answers 404. */
  INTERNAL_REVOKE_TOKEN?: string;
  /** The Analytics Engine dataset of per-grant call counters (Design 10); absent, nothing is recorded. */
  MCP_METRICS?: MetricsDataset;
}

/** Placeholder until the deploy injects the release version (RW-D2). */
const SERVER_VERSION = '0.0.0-dev';

const GRANT_PATH = /^\/g\/([A-Za-z0-9_-]{1,64})$/;

/** Record one `tools/call` after it answered: the counters of Design 10, written off the request path. */
async function observeCall(
  env: Env,
  grantId: string,
  request: Request,
  response: Response,
  startedAt: number
): Promise<void> {
  const latencyMs = Date.now() - startedAt;
  try {
    const tool = toolOf(await request.json());
    if (tool === undefined) return;
    let code = `HTTP_${response.status}`;
    if (response.ok) code = outcomeOf(messageOf(await response.text()));
    // A request the transport refused with 401 never proved its grant id, so it is not an index.
    recordCall(env.MCP_METRICS, {
      grantId: response.status === 401 ? undefined : grantId,
      region: env.REGION ?? '',
      tool,
      code,
      latencyMs,
    });
  } catch {
    // An unreadable body is not a counted call.
  }
}

function rateFor(env: Env): RateLimiter {
  if (env.RATE_LIMITER) return env.RATE_LIMITER;
  return env.RATE ? doRateLimiter(env.RATE) : new MemoryRateLimiter();
}

/**
 * One handler with its own isolate state (transport, grant resolver, OAuth server). The Cloudflare Worker exports a single instance; the Node host (RW-OP3) builds its own, so two hosts in one process never share a cache.
 */
export function createMcpHandler() {
  let transport: McpTransport | undefined;
  let resolver: GrantResolver | undefined;
  let oauth: OAuth | undefined;

  function resolverFor(env: Env): GrantResolver {
    const grants = env.GRANTS;
    resolver ??= createGrantResolver(grants ?? { resolveGrant: async () => null });
    return resolver;
  }

  /** The authorization server of this host, or undefined while `OAUTH_KV` or `AUTH_REQUEST_KEY` is not bound. */
  function oauthFor(env: Env): OAuth | undefined {
    if (!env.OAUTH_KV || !env.AUTH_REQUEST_KEY) return undefined;
    oauth ??= createOAuth({
      host: env.MCP_HOST,
      region: env.REGION,
      accountUrl: env.ACCOUNT_URL,
      authRequestKey: env.AUTH_REQUEST_KEY,
      resolveGrant: resolverFor(env).fresh,
    });
    return oauth;
  }

  function transportFor(env: Env): McpTransport {
    const grants = resolverFor(env);
    const auth = oauthFor(env);
    transport ??= createMcpTransport({
      host: env.MCP_HOST,
      serverVersion: SERVER_VERSION,
      accountUrl: env.ACCOUNT_URL,
      resolveGrant: grants,
      refreshGrant: grants.fresh,
      verifyAccessToken:
        auth && env.OAUTH_KV ? auth.verifyAccessToken({ OAUTH_KV: env.OAUTH_KV }) : undefined,
      executor: env.EXECUTOR,
      rate: rateFor(env),
      confirm: env.CONFIRM_KEY ? createConfirmation({ key: env.CONFIRM_KEY }) : undefined,
    });
    return transport;
  }

  return {
    async fetch(request: Request, env: Env, ctx: HostExecutionContext): Promise<Response> {
      const answered = await besideMcp(request, env);
      if (answered) return answered;
      const auth = oauthFor(env);
      if (auth && env.OAUTH_KV) {
        const authorized = await auth.fetch(request, { OAUTH_KV: env.OAUTH_KV }, ctx);
        if (authorized) return authorized;
      }
      return serveCounted(request, env, ctx);
    },
  };

  /** The answers that need no grant: the revocation, the approve page, and the refusal of another region's grant. */
  function besideMcp(request: Request, env: Env): Promise<Response> | Response | undefined {
    if (new URL(request.url).pathname === REVOKE_PATH) {
      return handleRevoke(request, {
        token: env.INTERNAL_REVOKE_TOKEN,
        resolver: resolverFor(env),
      });
    }
    return (
      serveApprovePage(request, { accountUrl: env.ACCOUNT_URL, host: env.MCP_HOST }) ??
      // A grant of another region is refused before any lookup, OAuth state or executor call (Design 12).
      wrongRegionResponse(request, { host: env.MCP_HOST, region: env.REGION }) ??
      undefined
    );
  }

  /** The MCP transport's answer, with a grant's POST counted when the metrics dataset is bound. */
  async function serveCounted(
    request: Request,
    env: Env,
    ctx: HostExecutionContext
  ): Promise<Response> {
    const grantId = GRANT_PATH.exec(new URL(request.url).pathname)?.[1];
    if (!env.MCP_METRICS || grantId === undefined || request.method !== 'POST') {
      return transportFor(env).fetch(request);
    }
    const startedAt = Date.now();
    const seen = request.clone();
    const response = await transportFor(env).fetch(request);
    const observed = observeCall(env, grantId, seen, response.clone(), startedAt);
    // `waitUntil` keeps the isolate alive for the counter. A host without it (a bare context) gets no such guarantee: the counter runs un-awaited and is dropped if that host stops work once the response is returned, because awaiting it here would hold the answer until the cloned body is read, and an open stream would never answer. `observeCall` catches its own failures.
    if (typeof ctx.waitUntil === 'function') ctx.waitUntil(observed);
    return response;
  }
}

/** The handler of the Cloudflare Worker: one instance per isolate. */
export default createMcpHandler();
