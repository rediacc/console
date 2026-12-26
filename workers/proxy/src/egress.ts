/**
 * The container's only road to the account server, and the allowlist on it.
 *
 * The container boots with REDIACC_TOKEN set to EXECUTOR_TOKEN_PLACEHOLDER, never a real token, and addresses the account server as `http://account.internal`, which `OrgExecutor` routes here (`interceptOutboundHttp`, to the `AccountEgress` entrypoint). This function forwards exactly the method and path pairs `rdc serve --mode container` calls (agent/plans/PLAN-proxy-cd-six-targets.md, Context, "Paths the container calls"):
 *
 *   - the executor-bearer calls (introspect, audit events, the two executor-token calls, the agent-grant session open, the run index events and result uploads, the sealed AI chat messages (packages/cli/src/services/ai/recorder.ts), the per-turn AI usage report (packages/cli/src/services/ai/usage.ts), and the executor account routes of `EXECUTOR_ACCOUNT_PAIRS`) require `Authorization: Bearer <placeholder>` exactly, and leave with the issued token in its place;
 *   - the unauthenticated calls leave with no Authorization at all;
 *   - the config write-back pair, `POST configs/session` and `PUT configs/<id>`, travel like the config pull (an `X-Config-Token`, no Authorization); a push body past `MAX_CONFIG_PUSH_BODY_BYTES` is answered 413 `body-too-large` and nothing is forwarded;
 *   - anything else is answered 403 with a logged reason code, and nothing is forwarded;
 *   - an allowed bearer call is answered 503 with the reason code (`no-issuer`, `issuer-refused`, `issuer-refused:ISSUER_<CODE>` for a coded account refusal, or `issuer-malformed`) when no issued token can be had, and nothing is forwarded.
 *
 * Every forward goes to ACCOUNT (or, without that binding, to ACCOUNT_URL under `wrangler dev`). The ISSUER binding is used only through `issuedToken()`, which calls `issue(orgId)` and nothing else: no container request is ever sent to it. A refused request is decided before any token is obtained, so the container cannot drive the issuer by sending garbage.
 *
 * `POST /account/api/v1/tunnel`, the CLI's E2E tunnel, is refused on purpose (`route-not-allowed`). Its bearer is sealed inside the envelope, so the placeholder swap cannot reach it and the account server would refuse the placeholder anyway; and the tunnel re-dispatches to any route, so admitting it would void this allowlist. Every account call a served command makes (the hosted backup reads, verify, repair, restore, reconcile, the lineage orphan and purge, the licence report, machine deactivate, the repository licence activate, batch activate and retire, the approval tap's raise and poll, and the trusted machine identity `machine provision` records) travels instead to the account server's executor router, `/account/api/v1/proxy/account/<inner>` (private/account/src/routes/executor-account.ts), with the principal named in the `X-Rediacc-On-Behalf-Of` header, which is forwarded untouched. The routes are enumerated once in packages/shared/src/subscription/executor-account-routes.ts (`EXECUTOR_ACCOUNT_ROUTES`, read by the CLI's `accountServerFetch` and the account router too); `EXECUTOR_ACCOUNT_PAIRS` below is this worker's literal copy of that table, each pair with its exact admitted query names, held equal to it by the parity test in __tests__/egress-account-routes.test.ts, since the Worker bundle does not import the table at runtime. The CLI's own paths of the same calls (`/account/api/v1/backups/...`, `/account/api/v1/licenses/...`) stay refused. The other tunnel caller seen (bench `wrangler tail`, 2026-10-28), the CLI's core audit flush (packages/cli/src/services/core/audit.ts via accountServerFetch), is skipped in a container, since the container tier's own audit (packages/cli/src/services/serve/audit.ts, the allowlisted `licenses/audit-events`) already covers it. The container's own start asks for its telemetry credential with the plain `GET telemetry/login` below (packages/cli/src/services/telemetry/container-telemetry.ts), so no container call needs the tunnel.
 *
 * One request is answered here rather than forwarded: `AccountEgress` answers the executor's egress-unreachable report (`POST /executor/v1/egress-unreachable`) itself, from its own OrgExecutor.
 */

import { WorkerEntrypoint } from 'cloudflare:workers';
import { dropIssuedToken, type ExecutorIssuerRpc, IssuerError, issuedToken } from './issued-token';
import type { EgressReportAnswer, ExecutorEgressProps } from './org-executor-support';
import { executorName, placementOf } from './placement';
import { type ProbeTarget, probeTarget, type TargetRefusal } from './reachability';
import { activeSpan } from './span';

/** The value REDIACC_TOKEN carries in the container. It authenticates nothing anywhere; the egress swaps it for the issued token. */
export const EXECUTOR_TOKEN_PLACEHOLDER = 'rediacc-executor-placeholder';

const API = '/account/api/v1';

/** The executor-bearer calls, as `METHOD path`. */
const BEARER_ROUTES: ReadonlySet<string> = new Set([
  `POST ${API}/proxy/introspect`,
  `POST ${API}/licenses/audit-events`,
  `POST ${API}/configs/executor-token`,
  `POST ${API}/configs/executor-grant`,
  `POST ${API}/configs/agent-session`,
  `POST ${API}/console/runs/events`,
  `POST ${API}/console/ai/messages`,
  `POST ${API}/console/ai/usage`,
  `POST ${API}/agent-grant-intents`,
  // What a connected outside AI may ask its person to approve (packages/cli/src/services/serve/mcp-approval.ts).
  `POST ${API}/action-requests/grant`,
]);

/**
 * The upload of one run's sealed result, `PUT console/runs/<id>/result` (`upload` in
 * packages/cli/src/services/serve/run-index-shipper.ts). The id is the wire's request id
 * (`requestId` of `CommandRequestSchema`) as `encodeURIComponent` writes it, so `:` and `@` arrive
 * escaped. The account route bounds the body itself.
 */
const RUN_RESULT_RE =
  /^\/account\/api\/v1\/console\/runs\/[A-Za-z0-9](?:[A-Za-z0-9._-]|%3A|%40){0,199}\/result$/;

/** The query names of a result upload: the caller it acts for, and the mark of a partial result. */
const RUN_RESULT_QUERY = ['onBehalfOfTokenId', 'partial'] as const;

/** One executor account route: the method, the full path pattern under `/account/api/v1/proxy/account/`, and the exact query names admitted (each at most once; empty admits no query). */
interface ExecutorAccountPair {
  method: 'GET' | 'POST' | 'DELETE';
  pattern: RegExp;
  query: readonly string[];
}

const NO_QUERY: readonly string[] = [];

/**
 * The executor account routes, classed `bearer`: a literal copy of `EXECUTOR_ACCOUNT_ROUTES` (packages/shared/src/subscription/executor-account-routes.ts), entry for entry and in its order. Typed segments: a lineage or snapshot id is the account `identifierSchema` `[A-Za-z0-9-]{1,64}`; a machine id is the 64 hex characters of `renet machine-id`, the only shape the CLI sends (the account route itself takes 1-200 characters, so another shape is refused here rather than forwarded); a repository GUID, an action request id and a backup job id are lower-case UUIDs.
 */
export const EXECUTOR_ACCOUNT_PAIRS: readonly ExecutorAccountPair[] = [
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/usage$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/status$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/manifests$/,
    query: ['lineage', 'limit', 'before', 'includeDeleted'],
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/snapshots\/resolve$/,
    query: [
      'lineage',
      'anchorSnapshotId',
      'anyStream',
      'storeId',
      'at',
      'needIndex',
      'includeDeleted',
    ],
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/retention$/,
    query: ['lineage'],
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/retention\/preview$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/jobs\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    query: ['after'],
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/immutability$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/stores\/lineage\/[A-Za-z0-9-]{1,64}$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/verify$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/snapshots\/[A-Za-z0-9-]{1,64}\/verification$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/backups\/snapshots\/[A-Za-z0-9-]{1,64}\/undelete$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/chunks\/repair$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/expectations$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/reconcile$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/lineages\/[A-Za-z0-9-]{1,64}\/orphan$/,
    query: NO_QUERY,
  },
  {
    method: 'DELETE',
    pattern: /^\/account\/api\/v1\/proxy\/account\/backups\/lineages\/[A-Za-z0-9-]{1,64}$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/report$/,
    query: NO_QUERY,
  },
  {
    method: 'GET',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/new-work$/,
    query: ['repository'],
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/remove$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/undo-removal$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/machines\/[A-Fa-f0-9]{64}\/extra$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/activate-repo$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/licenses\/activate-repo-batch$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/licenses\/repos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/retire$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/action-requests$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern:
      /^\/account\/api\/v1\/proxy\/account\/action-requests\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/poll$/,
    query: NO_QUERY,
  },
  {
    method: 'POST',
    pattern: /^\/account\/api\/v1\/proxy\/account\/configs\/ssh\/cli\/identities\/trusted$/,
    query: NO_QUERY,
  },
];

/** The unauthenticated calls with a fixed path, as `METHOD path`. */
const OPEN_ROUTES: ReadonlySet<string> = new Set([
  `GET ${API}/telemetry/login`,
  `GET ${API}/.well-known/server-info`,
]);

/** The config pull and push, `GET` and `PUT configs/<id>` with an `X-Config-Token`, optionally `?teamId=`. */
const CONFIG_PULL_RE = /^\/account\/api\/v1\/configs\/[A-Za-z0-9_-]{1,128}$/;

/** The config listing, `GET configs` with an `X-Config-Token` and no query: the executor's version check before each command (`revalidate` in packages/cli/src/services/serve/config-writeback.ts). The account route answers metadata only, filtered to what the token's own pull may read. */
const CONFIG_LIST_PATH = `${API}/configs`;

/** The config policy record, `GET configs/<id>/policy` with an `X-Config-Token`, optionally `?teamId=`: the executor's read of the policy beside a pull (`fetchPolicyRecord` in packages/cli/src/services/serve/config-writeback.ts). Read-only; the account route runs the same token and team checks as the pull. */
const CONFIG_POLICY_RE = /^\/account\/api\/v1\/configs\/[A-Za-z0-9_-]{1,128}\/policy$/;

/** The config session handshake, `POST configs/session` with an `X-Config-Token` and no query (the executor's write-back, agent/plans/PLAN-rmcp-writeback.md Design 3). */
const CONFIG_SESSION_PATH = `${API}/configs/session`;

/**
 * The answer to such a request, `POST action-requests/<id>/poll` with the poll secret in the body and no Authorization:
 * the account route knows the asker by that secret alone. Its sibling routes (reading, signing and deciding a request)
 * are the person's and stay closed.
 */
const APPROVAL_POLL_RE =
  /^\/account\/api\/v1\/action-requests\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/poll$/;

/** The most of a poll's body forwarded: it holds one secret. */
export const MAX_POLL_BODY_BYTES = 4096;

/** The most of a session handshake body forwarded; the call carries no meaningful body. */
export const MAX_SESSION_BODY_BYTES = 4096;

/** The most of a config push body forwarded: the account route's own cap, `MAX_CONFIG_PUSH_BODY_BYTES` (private/account/src/dto/config.dto.ts, 4 MiB of base64 blob plus 1 MiB of envelope). A larger body is refused 413 here, before the account server sees it. */
export const MAX_CONFIG_PUSH_BODY_BYTES = 4 * 1024 * 1024 + 1024 * 1024;

type Route = 'bearer' | 'open';

/** What the allowlist knows about an admitted request: its kind and the most of its body forwarded. */
interface Admitted {
  kind: Route;
  maxBody?: number;
}

/** An allowlisted route: what it is, and the query names it admits. */
interface AdmittedRoute extends Admitted {
  query: readonly string[];
}

/** The query names a route admits: `TEAM_ID` for the config pull family, else none. */
const TEAM_ID = ['teamId'] as const;

/** Every query name is in the route's set and none repeats; a route with an empty set admits no query string at all. */
function queryAdmitted(admitted: readonly string[], url: URL): boolean {
  if (admitted.length === 0) return url.search === '';
  const seen = new Set<string>();
  for (const name of url.searchParams.keys()) {
    if (!admitted.includes(name) || seen.has(name)) return false;
    seen.add(name);
  }
  return true;
}

/** The kind of route a request is, or the reason code it is refused with. */
function classifyEgress(method: string, url: URL): Admitted | { refused: string } {
  const route = routeOf(method, url.pathname);
  if (route === undefined) return { refused: 'route-not-allowed' };
  if (!queryAdmitted(route.query, url)) return { refused: 'query-not-allowed' };
  return route.maxBody === undefined
    ? { kind: route.kind }
    : { kind: route.kind, maxBody: route.maxBody };
}

/** The query names an executor-bearer call admits: none for a fixed pair, its own two for a result upload, the pair's own set for an executor account route, undefined when the call is neither. */
function bearerQuery(method: string, path: string): readonly string[] | undefined {
  if (BEARER_ROUTES.has(`${method} ${path}`)) return NO_QUERY;
  if (method === 'PUT' && RUN_RESULT_RE.test(path)) return RUN_RESULT_QUERY;
  return EXECUTOR_ACCOUNT_PAIRS.find((pair) => pair.method === method && pair.pattern.test(path))
    ?.query;
}

/** The allowlisted route a method and path are, with the query names it admits. */
function routeOf(method: string, path: string): AdmittedRoute | undefined {
  const key = `${method} ${path}`;
  const bearer = bearerQuery(method, path);
  if (bearer !== undefined) return { kind: 'bearer', query: bearer };
  if (OPEN_ROUTES.has(key)) return { kind: 'open', query: NO_QUERY };
  if (key === `GET ${CONFIG_LIST_PATH}`) return { kind: 'open', query: NO_QUERY };
  if (method === 'GET' && CONFIG_POLICY_RE.test(path)) return { kind: 'open', query: TEAM_ID };
  if (method === 'GET' && CONFIG_PULL_RE.test(path)) return { kind: 'open', query: TEAM_ID };
  return boundedRouteOf(method, path);
}

/** The open routes that carry a body, each with the most of it forwarded. */
function boundedRouteOf(method: string, path: string): AdmittedRoute | undefined {
  if (method === 'POST' && APPROVAL_POLL_RE.test(path)) {
    return { kind: 'open', query: NO_QUERY, maxBody: MAX_POLL_BODY_BYTES };
  }
  if (method === 'POST' && path === CONFIG_SESSION_PATH) {
    return { kind: 'open', query: NO_QUERY, maxBody: MAX_SESSION_BODY_BYTES };
  }
  if (method === 'PUT' && CONFIG_PULL_RE.test(path) && path !== CONFIG_SESSION_PATH) {
    return { kind: 'open', query: TEAM_ID, maxBody: MAX_CONFIG_PUSH_BODY_BYTES };
  }
  return undefined;
}

/** The env slice the forward reads. */
export interface ForwardEnv {
  ACCOUNT_URL: string;
  ACCOUNT?: Fetcher;
  ISSUER?: Service<ExecutorIssuerRpc>;
}

/** The executor's report that it could not reach a machine: a JSON `{ host, port }` body (or none, from an older executor), no query, answered by `AccountEgress` and never forwarded (agent/plans/PLAN-org-executor-connect-timeout-relocate.md Design items 3 and 7, and E13). */
const EGRESS_UNREACHABLE_PATH = '/executor/v1/egress-unreachable';
/** The most of a report body read; a longer one is refused as `report-target-invalid`. */
const MAX_REPORT_BODY_BYTES = 512;

/** The slice of an OrgExecutor stub the egress calls: only the report. */
interface EgressReporter {
  recordEgressUnreachable(
    orgId: string,
    placement: number,
    target?: ProbeTarget
  ): Promise<EgressReportAnswer>;
}

/** The body as bytes, or undefined once it passes `max` bytes. */
async function boundedBytes(request: Request, max: number): Promise<Uint8Array | undefined> {
  if (request.body === null) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => undefined);
      return undefined;
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined;
}

/** The body as text, or undefined once it passes `max` bytes. */
async function boundedText(request: Request, max: number): Promise<string | undefined> {
  const bytes = await boundedBytes(request, max);
  return bytes === undefined ? undefined : new TextDecoder().decode(bytes);
}

/** The report's target: undefined for an empty body, else the admitted `{ host, port }` or why it is refused. */
async function reportTarget(request: Request): Promise<ProbeTarget | TargetRefusal | undefined> {
  let text: string | undefined;
  try {
    text = await boundedText(request, MAX_REPORT_BODY_BYTES);
  } catch {
    return { refused: 'report-target-invalid' };
  }
  if (text === undefined) return { refused: 'report-target-invalid' };
  if (text.trim() === '') return undefined;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { refused: 'report-target-invalid' };
  }
  return probeTarget(value);
}

/** The env slice `AccountEgress` reads: the instance cross-check against the ORG_EXECUTOR namespace, and the report on the calling instance itself. */
export interface DurableEgressEnv extends ForwardEnv {
  ORG_EXECUTOR: {
    idFromName(name: string): { toString(): string };
    get(id: { toString(): string }): EgressReporter;
  };
}

/** Log a refusal by reason code, method and path only (never a header or a body), then answer it. */
function refuseEgress(reason: string, method: string, url: URL, status = 403): Response {
  console.warn(`proxy: account egress refused: ${reason} ${method} ${url.pathname.slice(0, 200)}`);
  return Response.json({ error: 'refused by the executor egress', reason }, { status });
}

/** The issued token's Authorization value for a request that presented exactly the placeholder, or the refusal. Refusals are decided before the issuer is asked. */
async function issuedBearer(
  auth: string | null,
  env: ForwardEnv,
  orgId: string
): Promise<string | { refused: string; status: number }> {
  if (auth === null) return { refused: 'bearer-missing', status: 403 };
  if (auth !== `Bearer ${EXECUTOR_TOKEN_PLACEHOLDER}`) {
    return { refused: 'bearer-not-placeholder', status: 403 };
  }
  try {
    return `Bearer ${await issuedToken(env.ISSUER, orgId)}`;
  } catch (error) {
    return {
      refused: error instanceof IssuerError ? error.reason : 'issuer-refused',
      status: 503,
    };
  }
}

/**
 * The egress entrypoint (Design A): `OrgExecutor` binds it through `ctx.exports.AccountEgress({ props: { orgId, placement, containerId } })` and `interceptOutboundHttp` routes `account.internal` to that stub.
 *
 * Props are set only by Durable Object code, so the container cannot choose them. A request is refused 403 before the allowlist and before the issuer when the props are absent or malformed (`org-param-missing`), or when `containerId` is not `env.ORG_EXECUTOR.idFromName(executorName(orgId, placement)).toString()` (`container-org-mismatch`): an instance can only ever obtain its own org's issued token, and only report for itself.
 *
 * After those checks, `POST /executor/v1/egress-unreachable` with no query is answered here. Its body, at most 512 bytes of JSON `{ host, port }`, names the machine the executor could not reach: a malformed one is 400 `report-target-invalid` and a private or loopback address, localhost or port 25 is 403 `report-target-refused`, both before any RPC; an empty body is a report with no target, which never counts. An admitted report is `recordEgressUnreachable` on the calling instance, `{ count, threshold, relocated, counted, probe }` back to the executor, and the span outcome `relocated` when the report moved the org, `target-unreachable` when it did not count, else `egress-unreachable`. It never reaches ACCOUNT and never calls the issuer. Everything else is `forwardAccountEgress`, so the allowlist and the placeholder swap are `forwardAccountEgress`.
 *
 * Not bound in any wrangler config (box G2 fences that): it is reached only through `ctx.exports`.
 */
export class AccountEgress extends WorkerEntrypoint<
  DurableEgressEnv,
  Partial<ExecutorEgressProps>
> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { orgId, placement, containerId } = this.ctx.props ?? {};
    const valid = placementOf(placement);
    if (
      typeof orgId !== 'string' ||
      orgId === '' ||
      valid === undefined ||
      typeof containerId !== 'string'
    ) {
      return refuseEgress('org-param-missing', request.method, url);
    }
    const self = this.env.ORG_EXECUTOR.idFromName(executorName(orgId, valid));
    if (containerId !== self.toString()) {
      return refuseEgress('container-org-mismatch', request.method, url);
    }
    if (
      request.method === 'POST' &&
      url.pathname === EGRESS_UNREACHABLE_PATH &&
      url.search === ''
    ) {
      return await this.reportUnreachable(request, self, orgId, valid, url);
    }
    return await forwardAccountEgress(request, this.env, orgId);
  }

  /** Count the report on the calling instance and answer the executor without `ok`. A refused target is a 400 or 403 with no RPC, a refused report a 403 with its reason, an instance that cannot be reached a 503. */
  private async reportUnreachable(
    request: Request,
    self: { toString(): string },
    orgId: string,
    placement: number,
    url: URL
  ): Promise<Response> {
    const span = activeSpan(this.ctx);
    const target = await reportTarget(request);
    if (target !== undefined && 'refused' in target) {
      span?.setAttribute('rediacc.proxy.outcome', `refused:${target.refused}`);
      const status = target.refused === 'report-target-invalid' ? 400 : 403;
      return refuseEgress(target.refused, 'POST', url, status);
    }
    let answer: EgressReportAnswer;
    try {
      answer = await this.env.ORG_EXECUTOR.get(self).recordEgressUnreachable(
        orgId,
        placement,
        target
      );
    } catch {
      span?.setAttribute('rediacc.proxy.outcome', 'egress-unreachable');
      return refuseEgress('report-failed', 'POST', url, 503);
    }
    span?.setAttribute('rediacc.proxy.outcome', reportOutcome(answer));
    if (!answer.ok) return refuseEgress(answer.reason, 'POST', url);
    const { count, threshold, relocated, counted, probe } = answer;
    return Response.json({ count, threshold, relocated, counted, probe });
  }
}

/** The span outcome of an answered report. */
function reportOutcome(answer: EgressReportAnswer): string {
  if (!answer.ok) return 'egress-unreachable';
  if (answer.relocated) return 'relocated';
  return answer.counted ? 'egress-unreachable' : 'target-unreachable';
}

/**
 * A 401 on a bearer route means the account server no longer accepts this org's cached token (a root block revoked it, or it was rotated): forget it and resend once with a freshly issued one, so the first call after an unblock does not fail (ML0 on bench, 2026-10-26: 2 of 8 probes within a minute of an unblock answered 401). A second 401 is returned as it is, and its token is forgotten too. The resend cannot duplicate a write: every bearer route answers 401 only from `apiTokenAuth`, before its handler runs (private/account/src/middleware/api-token.ts).
 */
async function resendWithFreshToken(
  request: Request,
  url: URL,
  env: ForwardEnv,
  orgId: string,
  headers: Headers,
  send: () => Promise<Response>
): Promise<Response> {
  dropIssuedToken(orgId);
  const reissued = await issuedBearer(request.headers.get('authorization'), env, orgId);
  if (typeof reissued !== 'string') {
    return refuseEgress(reissued.refused, request.method, url, reissued.status);
  }
  headers.set('authorization', reissued);
  const response = await send();
  if (response.status === 401) dropIssuedToken(orgId);
  return response;
}

/** The body to forward: none for GET and HEAD, bounded by `maxBody` when the route sets one, else read whole; `too-large` when it exceeds the bound. */
async function readEgressBody(
  request: Request,
  maxBody: number | undefined
): Promise<ArrayBuffer | undefined | 'too-large'> {
  if (request.method === 'GET' || request.method === 'HEAD') return undefined;
  if (maxBody === undefined) return request.arrayBuffer();
  const declared = Number(request.headers.get('content-length'));
  const bytes =
    Number.isFinite(declared) && declared > maxBody
      ? undefined
      : await boundedBytes(request, maxBody);
  if (bytes === undefined) return 'too-large';
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

/** Forward one intercepted container request for the account server, when the allowlist admits it. */
export async function forwardAccountEgress(
  request: Request,
  env: ForwardEnv,
  orgId: string
): Promise<Response> {
  const url = new URL(request.url);
  const route = classifyEgress(request.method, url);
  if ('refused' in route) return refuseEgress(route.refused, request.method, url);

  // Fresh headers without `host`: copied from the container's request it still names account.internal, and a public fetch carrying it fails at DNS with a 530 (bench, 2026-10-24, the first deploy of this forward).
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('cookie');
  headers.delete('authorization');
  if (route.kind === 'bearer') {
    const swapped = await issuedBearer(request.headers.get('authorization'), env, orgId);
    if (typeof swapped !== 'string') {
      return refuseEgress(swapped.refused, request.method, url, swapped.status);
    }
    headers.set('authorization', swapped);
  }

  const body = await readEgressBody(request, route.maxBody);
  if (body === 'too-large') return refuseEgress('body-too-large', request.method, url, 413);
  const send = (): Promise<Response> => {
    const forwarded = new Request(`${env.ACCOUNT_URL}${url.pathname}${url.search}`, {
      method: request.method,
      headers,
      ...(body ? { body } : {}),
      redirect: 'manual',
    });
    return env.ACCOUNT ? env.ACCOUNT.fetch(forwarded) : fetch(forwarded);
  };
  const via = env.ACCOUNT ? 'binding' : 'fetch';
  let response = await send();
  if (route.kind === 'bearer' && response.status === 401) {
    response = await resendWithFreshToken(request, url, env, orgId, headers, send);
  }
  // A failed call logs its path and transport only, never a header or a body: this is what `wrangler tail` shows when a container call fails.
  if (!response.ok) {
    console.warn(
      `proxy: account egress ${request.method} ${url.pathname} via ${via} -> ${response.status}`
    );
  }
  return response;
}
