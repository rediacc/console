/**
 * The constants, types and stateless helpers of `OrgExecutor` (src/org-executor.ts), which re-exports the public ones. Nothing here holds Durable Object state.
 */

import { WK_ACCOUNT_EGRESS_HOST } from '../../../packages/shared/src/config/well-known.generated.js';
import type { AcquireAnswer, ExecutorCapacity, ExecutorSize } from './capacity';
import { EXECUTOR_TOKEN_PLACEHOLDER } from './egress';
import type { ExecutorIssuerRpc } from './issued-token';
import { executorName, placementOf } from './placement';
import type { ProbeResult, ProbeTarget, ProbeVerdict } from './reachability';

/** The host the container addresses the account server by; `interceptOutboundHttp` routes it to the `AccountEgress` entrypoint. A container's own public egress is outside Cloudflare's ranges: on bench (2026-10-24) every introspection, executor-token request, config pull and audit post a container made to ACCOUNT_URL got 403 "outside Cloudflare ranges" while the Worker's own binding calls answered 200. The name resolves nowhere, so an egress that somehow escaped interception fails at DNS rather than reaching the internet. */
export const ACCOUNT_EGRESS_HOST = WK_ACCOUNT_EGRESS_HOST;
/** The main-module export the intercept binds, through `ctx.exports` (Design A: per-instance props). */
const ACCOUNT_EGRESS_ENTRYPOINT = 'AccountEgress';
/** The host the loop host addresses Rediacc-provided AI by (agent/plans/PLAN-console-ai-credits.md D1); `interceptOutboundHttp` routes it to the `AiEgress` entrypoint. Like the account host it resolves nowhere, so a call that escaped interception fails at DNS. */
export const AI_EGRESS_HOST = 'ai.internal';
/** The main-module export the AI intercept binds, through `ctx.exports`. */
const AI_EGRESS_ENTRYPOINT = 'AiEgress';
/** `rdc serve` listens here. */
export const EXECUTOR_PORT = 8080;
/** The image key under `[containers.images]` in the wrangler config. */
export const EXECUTOR_IMAGE_KEY = 'executor';
/** Readiness: poll every READY_POLL_MS for at most READY_TIMEOUT_MS, a probe that stalls included. */
const READY_POLL_MS = 100;
export const READY_TIMEOUT_MS = 20_000;
/**
 * The longest one call into the container runtime may take: a health probe, the intercept registration, a destroy. The library this class replaced aborted each of its port pings at the same 5 s (`PING_TIMEOUT_MS`, @cloudflare/containers 0.3.7).
 *
 * A start that succeeds therefore takes at most COORDINATOR_TIMEOUT_MS (the lease) + CONTAINER_CALL_TIMEOUT_MS (the intercept) + READY_TIMEOUT_MS, 30 s, which has to stay below the life of the caller's bearer: the executor introspects that bearer only after this start, so a longer start answers its caller 401 (EXECUTOR_LEG_TOKEN_TTL_MS in private/account/src/routes/console.ts).
 */
export const CONTAINER_CALL_TIMEOUT_MS = 5_000;
/** A request renews the lease at most this often; the idle alarm renews while a request is in flight. */
export const RENEW_THROTTLE_MS = 30_000;
/** A coordinator or issuer call that takes longer than this counts as failed, and a failed coordinator refuses a start (fail closed). */
export const COORDINATOR_TIMEOUT_MS = 5_000;
/** An OOM-killed process exits with 128 + SIGKILL. */
const OOM_EXIT_CODE = 137;

const DEFAULT_REGION = 'eu';
export const RECORD_KEY = 'executor';
export const ORG_KEY = 'org';
export const OOM_KEY = 'oomAt';
/** When an exit out of memory happened on a HEAVY container, the case with no larger size to escalate to. */
export const OOM_HEAVY_KEY = 'oomHeavyAt';
/** The epoch-ms times of the egress-unreachable reports still inside UNREACHABLE_WINDOW_MS. */
export const UNREACHABLE_KEY = 'egressUnreachable';
/** The time of the latest egress-unreachable report, which the pin answer reads as `egressUnreachableRecent`. */
export const UNREACHABLE_AT_KEY = 'egressUnreachableAt';
/** Set once the issuer moved the org to another placement: `{ to }`, the placement it moved to. */
export const RETIRED_KEY = 'retired';

/** The props the egress entrypoint receives: set only here, by Durable Object code, never by the container or the caller. The egress cross-checks `containerId === env.ORG_EXECUTOR.idFromName(executorName(orgId, placement)).toString()`. */
export interface ExecutorEgressProps {
  orgId: string;
  placement: number;
  containerId: string;
}

/** What the issuer's `relocate(orgId, fromPlacement)` answers (workers/account/src/index.ts, the `ExecutorIssuer` entrypoint). */
export type RelocateAnswer =
  | { ok: true; placement: number }
  | { ok: false; reason: 'stale' | 'budget'; placement: number }
  | { ok: false; reason: 'unknown-org' };

/** The env slice OrgExecutor reads. */
export interface OrgExecutorEnv {
  /** The instance's own namespace: `idFromName` for the identity checks, `get` for the outside reachability vantage (src/org-executor-relocate.ts `outsideProbe`). */
  ORG_EXECUTOR: {
    idFromName(name: string): DurableObjectId;
    get(
      id: DurableObjectId,
      options?: DurableObjectNamespaceGetDurableObjectOptions
    ): { probeFromVantage(hint: string, target: ProbeTarget): Promise<ProbeResult> };
  };
  EXECUTOR_CAPACITY: DurableObjectNamespace<ExecutorCapacity>;
  /** The account Worker's `ExecutorIssuer`, called only by `recordEgressUnreachable` at the threshold. Without it a report never relocates. */
  ISSUER?: Pick<ExecutorIssuerRpc, 'relocate'>;
  /** The public address of the account Worker this proxy serves, handed to the executor as REDIACC_ACCOUNT_PUBLIC_URL. */
  ACCOUNT_URL?: string;
  /** Region label, handed to the executor as REDIACC_REGION; `eu` when unset or empty. */
  REGION?: string;
  /** The deploy environment (`bench`, `edge`, `production`); the reachability drill acts only on `bench` (src/drill.ts). */
  ENVIRONMENT?: string;
  /** Bench only: `<from host:port>=<to host:port>`, the reachability drill's probe redirect (src/drill.ts); every other target's config refuses it. */
  EGRESS_DRILL_PROBE?: string;
  /**
   * Secret: the base64 PKCS8 Ed25519 key the executor signs session offers with, pinned for this
   * Worker's target in packages/shared/src/config-crypto/executor-identity-keys.ts. Put by the
   * deploy from bws `EXECUTOR_IDENTITY_KEY_<TARGET>` (rediacc_ci.deploy.deploy_proxy); on a company
   * Worker, the company's own key, put by onboarding (rediacc_ci.enterprise.secrets).
   */
  EXECUTOR_IDENTITY_KEY?: string;
}

/** What a running container was started with, kept in Durable Object storage so a restarted instance can recover it. */
export interface ExecutorRecord {
  orgId: string;
  placement: number;
  size: ExecutorSize;
  image: string;
  startedAt: number;
}

/** The refusal codes the Worker relays: `EXECUTOR_CAPACITY` is a 503 with `Retry-After: 30`, `EXECUTOR_START_FAILED` a plain 503. `EXECUTOR_RELOCATED` means this instance retired: the Worker asks the issuer for the placement again. */
export type ExecutorRefusalCode =
  'EXECUTOR_CAPACITY' | 'EXECUTOR_START_FAILED' | 'EXECUTOR_RELOCATED';

export type Refusal = { ok: false; code: ExecutorRefusalCode; reason: string };

/** A start's answer, before the pin adds the report flag. */
export type StartAnswer = { ok: true; size: ExecutorSize } | Refusal;

/** The answer to `pin`. `size` is the size the container runs on, which stays the started size while it runs. `egressUnreachableRecent` is true while an egress-unreachable report is inside UNREACHABLE_WINDOW_MS, so the Worker needs no extra call to name the outcome. */
export type PinAnswer =
  { ok: true; size: ExecutorSize; egressUnreachableRecent: boolean } | Refusal;

/** The answer to `recordEgressUnreachable`: the count inside the window, whether the org moved, and whether this report counted with the probe verdict that decided it, or a refusal with its reason. */
export type EgressReportAnswer =
  | {
      ok: true;
      count: number;
      threshold: number;
      relocated: boolean;
      /** Whether this report was added to the count: only a `reachable` probe counts. */
      counted: boolean;
      probe: ProbeVerdict;
    }
  | { ok: false; reason: string };

/** Who this instance serves, set once by `pin` and kept in storage. */
export interface PinnedExecutor {
  orgId: string;
  placement: number;
}

type EgressFactory = (options: { props: ExecutorEgressProps }) => Fetcher;

export type ExitResult = { clean: true } | { clean: false; error: unknown };

/** The ENVIRONMENT every company proxy is rendered with (rediacc_ci.deploy.proxy_configs COMPANY_ENVIRONMENT). */
const COMPANY_ENVIRONMENT = 'stable';

/**
 * The executor target this Worker serves: the region on a shared (`edge`) Worker, `bench-<region>`
 * on a bench, `dev` with no ENVIRONMENT (wrangler dev), `company` on an Enterprise company's Worker
 * (ENVIRONMENT `stable`, rediacc_ci.deploy.proxy_configs COMPANY_ENVIRONMENT), whose executor signs
 * with the company's own key and attaches the regional certificate the account Worker hands over,
 * and `<environment>-<region>` for anything else, for which no key is pinned, so its executor
 * refuses session opens rather than sign as another target.
 */
export function executorTarget(env: Pick<OrgExecutorEnv, 'REGION' | 'ENVIRONMENT'>): string {
  const region = env.REGION === undefined || env.REGION === '' ? DEFAULT_REGION : env.REGION;
  if (env.ENVIRONMENT === undefined || env.ENVIRONMENT === '') return 'dev';
  if (env.ENVIRONMENT === 'edge') return region;
  if (env.ENVIRONMENT === COMPANY_ENVIRONMENT) return 'company';
  return `${env.ENVIRONMENT}-${region}`;
}

/**
 * The environment `rdc serve --mode container` boots with: these five names, the account server's public
 * address when the Worker is configured with one, and the identity key when the Worker holds one.
 *
 * REDIACC_TOKEN is the placeholder that authenticates nothing; the egress swaps it for the org's issued token, so no real token ever enters the container. REDIACC_EXECUTOR_TARGET and REDIACC_EXECUTOR_IDENTITY_KEY are what the executor signs its session offers as and with (packages/cli/src/services/serve/identity.ts).
 *
 * REDIACC_ACCOUNT_SERVER is where the container CALLS the account server, a name that exists only behind the egress intercept. REDIACC_ACCOUNT_PUBLIC_URL is what it compares licences and deployed backup units with, and writes into units (packages/cli/src/services/backup/backup-store-universe.ts). It is this Worker's own configuration, fixed at the container's start, so no request chooses it.
 */
export function executorEnv(
  env: Pick<OrgExecutorEnv, 'ACCOUNT_URL' | 'REGION' | 'ENVIRONMENT' | 'EXECUTOR_IDENTITY_KEY'>,
  orgId: string
): Record<string, string> {
  const identityKey = env.EXECUTOR_IDENTITY_KEY?.trim();
  const publicUrl = env.ACCOUNT_URL?.trim();
  return {
    REDIACC_TOKEN: EXECUTOR_TOKEN_PLACEHOLDER,
    REDIACC_ACCOUNT_SERVER: `http://${ACCOUNT_EGRESS_HOST}`,
    REDIACC_REGION: env.REGION === undefined || env.REGION === '' ? DEFAULT_REGION : env.REGION,
    REDIACC_EXECUTOR_ORG_ID: orgId,
    REDIACC_EXECUTOR_TARGET: executorTarget(env),
    ...(publicUrl ? { REDIACC_ACCOUNT_PUBLIC_URL: publicUrl } : {}),
    ...(identityKey ? { REDIACC_EXECUTOR_IDENTITY_KEY: identityKey } : {}),
  };
}

const UNIT_MS: Record<string, number> = {
  '': 1_000,
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
};

/** A `sleepAfter` literal (`'90s'`, `'2m'`, `'1h'`, or plain seconds) in milliseconds. */
export function durationMs(value: string): number {
  const match = /^(\d+)(s|m|h|)$/.exec(value);
  if (!match) throw new Error(`invalid duration: ${value}`);
  return Number.parseInt(match[1], 10) * UNIT_MS[match[2]];
}

/** Whether a `monitor()` rejection is an out-of-memory exit: exit code 137, or an error naming OOM. */
export function isOomExit(error: unknown): boolean {
  const code = (error as { exitCode?: unknown } | null | undefined)?.exitCode;
  if (code === OOM_EXIT_CODE) return true;
  let message = '';
  if (error instanceof Error) message = error.message;
  else if (typeof error === 'string') message = error;
  return /\bOOM\b|out of memory|exit(?:ed)?(?: with)?(?: code)? 137\b/i.test(message);
}

/** Whether a start settled to a refusal. A start that threw settles to undefined. */
export function isRefusal(answer: StartAnswer | undefined): answer is Refusal {
  return answer !== undefined && !answer.ok;
}

export function refusal(code: ExecutorRefusalCode, reason: string): Refusal {
  console.warn(`proxy: org executor refused: ${reason}`);
  return { ok: false, code, reason };
}

export function refusalResponse(code: ExecutorRefusalCode): Response {
  if (code === 'EXECUTOR_CAPACITY') {
    return Response.json(
      { error: 'No executor capacity is free right now.', code },
      { status: 503, headers: { 'retry-after': '30' } }
    );
  }
  if (code === 'EXECUTOR_RELOCATED') {
    return Response.json({ error: "This org's executor has moved.", code }, { status: 503 });
  }
  return Response.json({ error: 'The executor could not be started.', code }, { status: 503 });
}

/** A stored pin, or undefined for anything that is not one. */
export function pinnedFrom(value: unknown): PinnedExecutor | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  const { orgId, placement } = value as Record<string, unknown>;
  const valid = placementOf(placement);
  if (typeof orgId !== 'string' || orgId === '' || valid === undefined) return undefined;
  return { orgId, placement: valid };
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** A call into the container runtime that outlived CONTAINER_CALL_TIMEOUT_MS. The message is the reason a failed start reports. */
export class StallError extends Error {
  constructor(readonly step: 'health' | 'egress' | 'destroy' | 'busy') {
    super(`${step}-stalled`);
    this.name = 'StallError';
  }
}

/** Name the await that stalled, when `error` is a stall. The step is the whole of the line: never a request or a token. */
export function logStall(error: unknown): void {
  if (error instanceof StallError) {
    console.warn('proxy: org executor container call stalled', { step: error.step });
  }
}

/** `call`, or `timedOut()` as a rejection once `ms` have passed. The abandoned call keeps running, and a late rejection of it stays handled. */
async function within<T>(call: Promise<T>, ms: number, timedOut: () => Error): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(timedOut()), ms);
  });
  try {
    return await Promise.race([call, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** A coordinator or issuer call bounded by COORDINATOR_TIMEOUT_MS; a timeout rejects like any other failure. */
export function bounded<T>(call: Promise<T>): Promise<T> {
  return within(call, COORDINATOR_TIMEOUT_MS, () => new Error('coordinator-timeout'));
}

/**
 * The incoming request re-addressed to plain `http:`, keeping its method, headers and body. A container TCP port speaks HTTP, so it refuses the `https://executor.internal/...` URL the proxy routes with.
 *
 * The caller's signal stays behind (`null` drops it, where leaving it out would inherit it): a caller who leaves must not cut a command that runs.
 */
export function containerRequest(request: Request): Request {
  const url = new URL(request.url);
  url.protocol = 'http:';
  return new Request(new Request(url, request), { signal: null });
}

/** The name and message of a caught error, for a log line. Never the request or its content. */
function errorSummary(error: unknown): { name: string; message: string } {
  if (error instanceof Error) return { name: error.name, message: error.message };
  return { name: typeof error, message: String(error) };
}

/** Whether the executor's health route answers 2xx within `limitMs`. A refused connection means it is not listening yet; a probe that stalls is aborted and logged, and answers false like one. */
async function healthy(
  container: Container,
  limitMs = CONTAINER_CALL_TIMEOUT_MS
): Promise<boolean> {
  const abort = new AbortController();
  const probe = async (): Promise<boolean> => {
    const response = await container
      .getTcpPort(EXECUTOR_PORT)
      .fetch('http://container/v1/health', { signal: abort.signal });
    await response.body?.cancel();
    return response.ok;
  };
  try {
    return await within(probe(), limitMs, () => new StallError('health'));
  } catch (error) {
    logStall(error);
    abort.abort();
    return false;
  }
}

/** The executor's dispatch count route (PROXY_ROUTES.busy in packages/shared/src/cli-contract/wire.ts); only the alarm reaches it, never a caller. */
export const BUSY_PATH = '/v1/busy';

/**
 * True when `pathname` reaches the container's busy route. The container's router decodes percent-escapes and is
 * lenient about repeated and trailing slashes, so a raw comparison would let `/v1/%62usy` or `//v1/busy/` through the
 * outside refusal (review 1cf0bd86.1). A pathname that does not decode is treated as the busy route: it fails closed.
 */
export function isBusyPath(pathname: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  const normal = decoded.replace(/\/{2,}/g, '/').replace(/\/+$/, '');
  return normal === BUSY_PATH;
}

/** The longest the alarm holds a container awake on this count alone, so a dispatch that never ends cannot pin an instance forever. A literal, like `sleepAfter`. */
export const MAX_DISPATCH_HOLD_MS = 60 * 60_000;

/** A count of an answer: a whole number above none, or none. */
const countOf = (value: unknown): number => (typeof value === 'number' && value > 0 ? value : 0);

/** How much of the executor's work waits for its end, asked of the container: the dispatches it is running, and the approval and form cards that a person still has to answer, which it keeps in memory alone. Undefined when the count could not be had (an error, a non-2xx answer or a stall). The caller decides what an unknown count means (review 1cf0bd86.2). */
export async function workWaiting(container: Container): Promise<number | undefined> {
  const abort = new AbortController();
  const ask = async (): Promise<number | undefined> => {
    const response = await container
      .getTcpPort(EXECUTOR_PORT)
      .fetch(`http://container${BUSY_PATH}`, { signal: abort.signal });
    if (!response.ok) {
      await response.body?.cancel();
      return undefined;
    }
    const body = (await response.json()) as { busy?: unknown; cardsPending?: unknown };
    return countOf(body.busy) + countOf(body.cardsPending);
  };
  try {
    return await within(ask(), CONTAINER_CALL_TIMEOUT_MS, () => new StallError('busy'));
  } catch (error) {
    logStall(error);
    abort.abort();
    return undefined;
  }
}

/** The answer to a request for the dispatch count that came from outside the Durable Object. */
export function busyRefusal(): Response {
  return Response.json({ error: 'Not found.', code: 'ROUTE_NOT_FOUND' }, { status: 404 });
}

/** Destroy the container, rejecting with a StallError at CONTAINER_CALL_TIMEOUT_MS. */
function destroyContainer(container: Container, reason: string): Promise<void> {
  return within(
    container.destroy(reason),
    CONTAINER_CALL_TIMEOUT_MS,
    () => new StallError('destroy')
  );
}

/** The response body, byte for byte, with `done` called once when it closes, errors or is cancelled, rather than when the headers arrive. */
function trackBody(body: ReadableStream<Uint8Array>, done: () => void): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    done();
  };
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read();
        if (chunk.done) {
          finish();
          controller.close();
        } else {
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        finish();
        controller.error(error);
      }
    },
    cancel(reason) {
      finish();
      return reader.cancel(reason);
    },
  });
}

/** Ask the coordinator for a slot, failing closed: a throw or a timeout is a refusal, never an uncounted start. */
export async function acquireLease(
  capacity: DurableObjectStub<ExecutorCapacity>,
  orgId: string,
  placement: number,
  size: ExecutorSize
): Promise<AcquireAnswer | 'failed'> {
  try {
    return await bounded(
      capacity.acquire(executorName(orgId, placement), size) as Promise<AcquireAnswer>
    );
  } catch {
    return 'failed';
  }
}

export async function releaseLease(
  capacity: DurableObjectStub<ExecutorCapacity>,
  orgId: string | undefined,
  placement: number | undefined
): Promise<void> {
  if (orgId === undefined || placement === undefined) return;
  try {
    await bounded(capacity.release(executorName(orgId, placement)));
  } catch {
    // The lease expires on its own after LEASE_MS.
    console.warn('proxy: org executor release failed');
  }
}

/** Route `account.internal` to the egress entrypoint, and `ai.internal` to the AI egress entrypoint, with the instance's props, rejecting with a StallError at CONTAINER_CALL_TIMEOUT_MS. Both registrations share that one allowance, so a start keeps its bound. Registering again replaces the props without dropping open connections. A Worker whose main module does not export `AiEgress` registers the account host alone: `ai.internal` then fails at DNS, which refuses the call. */
export async function registerEgress(
  ctx: DurableObjectState,
  container: Container,
  orgId: string,
  placement: number
): Promise<void> {
  const exported = ctx.exports as unknown as Record<string, EgressFactory | undefined>;
  const factory = exported[ACCOUNT_EGRESS_ENTRYPOINT];
  if (typeof factory !== 'function') throw new Error('egress-entrypoint-missing');
  const props: ExecutorEgressProps = { orgId, placement, containerId: ctx.id.toString() };
  const registrations = [container.interceptOutboundHttp(ACCOUNT_EGRESS_HOST, factory({ props }))];
  const aiFactory = exported[AI_EGRESS_ENTRYPOINT];
  if (typeof aiFactory === 'function') {
    registrations.push(container.interceptOutboundHttp(AI_EGRESS_HOST, aiFactory({ props })));
  }
  await within(
    Promise.all(registrations),
    CONTAINER_CALL_TIMEOUT_MS,
    () => new StallError('egress')
  );
}

/** The forwarded response with its body counted in flight until it closes; a bodiless response closes at once. */
export function trackedResponse(response: Response, done: () => void): Response {
  if (response.body === null) {
    done();
    return response;
  }
  return new Response(trackBody(response.body, done), {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  });
}

/** The 502 for a forward that threw. The log message stays the fixed forward-failure string any alert matches; the stage rides as a field. */
export function forwardFailure(stage: 'touch' | 'lease' | 'forward', error: unknown): Response {
  console.warn('proxy: org executor forward failed', { stage, ...errorSummary(error) });
  return Response.json(
    { error: 'The executor did not answer.', code: 'EXECUTOR_UNREACHABLE' },
    { status: 502 }
  );
}

/** Run a step whose failure must not stop the caller: a throw is logged through `logStall`, then as `message`, and swallowed. */
export async function stallWarn(run: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await run();
  } catch (error) {
    logStall(error);
    console.warn(message);
  }
}

/** Destroy the container, logging and swallowing a failure: the caller is stopping it anyway. */
export function destroyQuietly(container: Container, reason: string): Promise<void> {
  return stallWarn(
    () => destroyContainer(container, reason),
    `proxy: org executor destroy failed: ${reason}`
  );
}

/** Run a storage step whose failure must not stop the caller: a throw, synchronous or from the promise, is logged as `message` and swallowed. */
export async function warnIfThrows(run: () => Promise<unknown>, message: string): Promise<void> {
  try {
    await run();
  } catch {
    console.warn(message);
  }
}

/** Poll the health route until it answers 2xx. `live` says whether the start is still current: it going false, or READY_TIMEOUT_MS passing, is a failed start. No probe may outlive the deadline, so a stalled one ends the wait on time. */
export async function pollReady(container: Container, live: () => boolean): Promise<boolean> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  for (;;) {
    if (!live()) return false;
    const limitMs = Math.min(CONTAINER_CALL_TIMEOUT_MS, deadline - Date.now());
    if (await healthy(container, limitMs)) return live();
    if (Date.now() >= deadline) return false;
    await wait(READY_POLL_MS);
  }
}

/** Record an out-of-memory exit for the sizing rule: the time of any, and separately of one on the heavy size. */
async function flagOom(storage: DurableObjectStorage, size: string | undefined): Promise<void> {
  const now = Date.now();
  await storage.put(OOM_KEY, now);
  if (size === 'heavy') await storage.put(OOM_HEAVY_KEY, now);
}

/** The size named in the out-of-memory log line when the container never reported one. */
const UNKNOWN_SIZE = 'unknown';

/** Log an out-of-memory exit and flag it for the sizing rule, never throwing: bookkeeping must not block the exit's cleanup. */
export async function recordOomExit(
  storage: DurableObjectStorage,
  size: string | undefined
): Promise<void> {
  console.warn(`proxy: org executor out of memory on ${size ?? UNKNOWN_SIZE}`);
  await warnIfThrows(() => flagOom(storage, size), 'proxy: org executor exit bookkeeping failed');
}
