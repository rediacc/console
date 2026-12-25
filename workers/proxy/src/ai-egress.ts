/**
 * The container's road to Rediacc-provided AI, metered against the org's credit ledger
 * (agent/plans/PLAN-console-ai-credits.md D1, D5 to D7).
 *
 * The loop host calls `http://ai.internal/compat/chat/completions` (OpenAI chat format) or `http://ai.internal/anthropic/v1/messages` (Anthropic Messages format), which `OrgExecutor` routes here (`interceptOutboundHttp`, to the `AiEgress` entrypoint). The container holds no key and names no org: `orgId` comes from the per-instance props, cross-checked against the instance's own Durable Object id exactly as `AccountEgress` does.
 *
 * One call runs in this order, and every step before the forward answers without touching the gateway:
 *
 *   1. only a `POST` to one of those two paths with no query is admitted (403 `route-not-allowed`);
 *   2. an unconfigured Worker (no `CREDITS` binding, `AI_GATEWAY_TOKEN`, `AI_GATEWAY_ID`, `AI_GATEWAY_ACCOUNT_ID` or well-formed `AI_COMPANY_ID`) answers 503 `ai-unconfigured`;
 *   3. the body is read to at most `MAX_AI_BODY_BYTES` (413 `body-too-large`) and must be a JSON object naming a string `model` and a `messages` array (400 `invalid-request`), and a Messages call may carry only what its price row covers (ai-egress-upstream.ts `soldMessagesCall`);
 *   4. a model absent from the price table, of a tier not offered here (`offeredTiers`), or called in the other format, is 403 `model-not-allowed`, and a Messages call on a Worker without the provider's key (`AI_ANTHROPIC_KEY`) is 503 `ai-unavailable`, both before any reservation (D2);
 *   5. `reserve` on the org's ledger holds the worst case; a refusal is answered with its ledger code (D5), and a ledger that cannot answer is 503 `ledger-unavailable` (fail closed);
 *   6. the forwarded body carries the token limit it named (`max_tokens` or `max_completion_tokens`) clamped in place and, for an OpenAI stream, `stream_options.include_usage` forced on, so the final chunk always reports usage (a Messages stream always does);
 *   7. the call leaves for the endpoint of the model's price row on the region's AI Gateway (ai-egress-upstream.ts), authorized with the Worker secret `AI_GATEWAY_TOKEN` and, on a Messages call alone, carrying a second one, our provider key `AI_ANTHROPIC_KEY`, as `x-api-key`, with `cf-aig-metadata` carrying `org_id`, `user_id`, `conversation_id`, `reservation_id`, `price_version` and `company_id` (D7; the last from this Worker's own config, never from the container), `cf-aig-collect-log-payload: false` (R22), and nothing else of the container's headers.
 *
 * The body streams back untouched while its usage is read on the way. When the body closes, errors or is cancelled (the container's abort cancels the upstream fetch too, D6), the reservation is committed once with the usage seen, or in full when none was seen; the ledger's own alarm commits a reservation this Worker never settled. An upstream that never answered, or answered a non-2xx status, consumed nothing, so its reservation is released. A spent budget of our gateway is answered as 503 `ai-limit-reached`, any other refusal about our own key, payment or spend limit as 503 `ai-unavailable`, and one about our rate limit as 429 `ai-busy`, never in the provider's words (`readRefusal`); of the upstream's headers only the ones in `passedHeaders` go back.
 *
 * After each call the account server is told how the provider answered, in fixed words and without anything of the call (`CreditsRpc.reportProvider`), so that a refusal of our account or an outage is noticed there.
 *
 * A model can decline a call with a 200 and no output. Its usage, if it reports any, counts the prompt whether or not the provider bills it, and nothing says which, so the org is charged nothing for it, usage or none; the ledger counts it, and ends a conversation after a few such calls.
 */

import { WorkerEntrypoint } from 'cloudflare:workers';
import { REDIACC_OFFERED_TIERS } from '../../../packages/shared/src/ai/rediacc-tier.js';
import {
  type AiPriceRow,
  anthropicModelId,
  findPriceRow,
} from '../../../packages/shared/src/ai-credits/index.js';
import {
  type ProviderOutcome,
  type ProviderReport,
  providerOf,
} from '../../../packages/shared/src/ai-credits/provider-report.js';
import {
  type AnswerFacts,
  bookedUsage,
  isRecord,
  NO_FACTS,
  streamFacts,
  withFacts,
} from './ai-egress-answer';
import { askGateway, passedHeaders, readRefusal, soldMessagesCall } from './ai-egress-upstream';
import type { ExecutorEgressProps } from './org-executor-support';
import { executorName, placementOf } from './placement';
import { activeSpan } from './span';

/** The paths the container may call, each the format of one price row endpoint. */
export const AI_COMPAT_PATH = '/compat/chat/completions';
export const AI_MESSAGES_PATH = '/anthropic/v1/messages';

const PATH_ENDPOINTS: Readonly<Record<string, AiPriceRow['endpoint'] | undefined>> = {
  [AI_COMPAT_PATH]: 'compat',
  [AI_MESSAGES_PATH]: 'messages',
};

/** The most of a request body read; a longer one is refused 413 before any reservation. */
export const MAX_AI_BODY_BYTES = 2 * 1024 * 1024;

/** The most of a non-stream response buffered to read its usage; a larger one is committed in full. */
const MAX_USAGE_BUFFER_BYTES = 4 * 1024 * 1024;

/** Headers the loop host sets for the ledger's per-user and per-conversation caps. Values are shape-checked and never trusted for the org. */
export const AI_USER_HEADER = 'x-rediacc-ai-user';
export const AI_CONVERSATION_HEADER = 'x-rediacc-ai-conversation';

/** A company id (enterprise/configs.py `COMPANY_ID_RE`), or the word of a Worker that serves no single company. */
const COMPANY_RE = /^(?:shared|bench|c[0-9a-f]{6,})$/;

const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

/** The ledger's reserve refusal codes (workers/account/src/credit-ledger.ts `RefusalCode`). */
type CreditRefusalCode =
  | 'SWITCHED_OFF'
  | 'PLAN_NOT_ENTITLED'
  | 'ORG_BLOCKED'
  | 'GLOBAL_PAUSED'
  | 'CONSENT_REQUIRED'
  | 'COUNTRY_UNKNOWN'
  | 'COUNTRY_NOT_SUPPORTED'
  | 'MODEL_NOT_ALLOWED'
  | 'INSUFFICIENT_CREDITS'
  | 'DAILY_CAP'
  | 'TOO_MANY_STREAMS'
  | 'CONVERSATION_TOKEN_CAP'
  | 'LOOP_DEPTH'
  | 'DECLINED_CALLS';

export interface CreditReserveRequest {
  reservationId: string;
  userId: string;
  conversationId: string;
  model: string;
  bodyBytes: number;
  maxTokens?: number;
}

export type CreditReserveAnswer =
  | { ok: true; reservationId: string; credits: number; maxTokens: number; priceVersion: number }
  | { ok: false; code: CreditRefusalCode };

export interface CreditTokenCounts {
  promptTokens: number;
  completionTokens: number;
  /** `usage.prompt_tokens_details.cached_tokens`: prompt tokens read from the provider's cache. */
  cacheReadTokens?: number;
  /** `usage.prompt_tokens_details.cache_write_tokens`: prompt tokens written to it. */
  cacheWriteTokens?: number;
  /** The model declined the call before any output: nothing is charged, and the ledger counts it. */
  declined?: boolean;
}

/** The `CreditLedgerGate` entrypoint as the `CREDITS` service binding exposes it: reserve, commit and release, how a provider answered, and nothing that grants. */
export interface CreditsRpc extends Rpc.WorkerEntrypointBranded {
  reserve(orgId: string, request: CreditReserveRequest): Promise<CreditReserveAnswer>;
  commit(orgId: string, reservationId: string, usage?: CreditTokenCounts): Promise<unknown>;
  release(orgId: string, reservationId: string): Promise<boolean>;
  reportProvider(report: ProviderReport): Promise<void>;
}

/** The env slice `AiEgress` reads. */
export interface AiEgressEnv {
  ORG_EXECUTOR: {
    idFromName(name: string): { toString(): string };
  };
  CREDITS?: Service<CreditsRpc>;
  /** Secret: a gateway-scoped Cloudflare token (`cf-aig-authorization`), never a provider key. */
  AI_GATEWAY_TOKEN?: string;
  /** Var: the gateway's id: `rediacc-<region>`, and `rediacc-bench` on the bench and for a bench company. */
  AI_GATEWAY_ID?: string;
  /** Var: the Cloudflare account that owns the gateway. */
  AI_GATEWAY_ACCOUNT_ID?: string;
  /** Var: the company this Worker serves, by which the gateway splits its spending limit; `shared` or `bench` where it serves no single one (proxy_configs.py `ai_variables`). */
  AI_COMPANY_ID?: string;
  /** Secret: Anthropic's key for a Messages call. It goes to the gateway and nowhere else: not to the container, a log or an answer. */
  AI_ANTHROPIC_KEY?: string;
  /** Var of the eu bench and the bench companies (proxy_configs refuses it elsewhere): tiers to offer there before customers get them, comma-separated. */
  AI_BENCH_TIERS?: string;
}

/** What a call needs of this Worker, or undefined when any of it is missing. */
function aiSettings(env: AiEgressEnv) {
  const { CREDITS, AI_GATEWAY_TOKEN: token, AI_GATEWAY_ID: gatewayId } = env;
  const { AI_GATEWAY_ACCOUNT_ID: accountId, AI_COMPANY_ID: companyId } = env;
  if (!(CREDITS && token && gatewayId && accountId)) return undefined;
  // A call without a company would pass the company's spending limit by.
  if (companyId === undefined || !COMPANY_RE.test(companyId)) return undefined;
  const gateway = { accountId, gatewayId, token, anthropicKey: env.AI_ANTHROPIC_KEY };
  return { CREDITS, companyId, gateway };
}

/** The AI Gateway of every bench and bench company, and of nothing else (proxy_configs.py `ai_gateway_id`). */
const BENCH_GATEWAY_ID = 'rediacc-bench';

/**
 * The tiers a call may use on this Worker: the offered ones, and on bench those its var adds. Bench is told by the
 * gateway: a bench company's Worker names the environment of a company's, and no production Worker uses this gateway.
 */
function offeredTiers(
  env: Pick<AiEgressEnv, 'AI_GATEWAY_ID' | 'AI_BENCH_TIERS'>
): readonly string[] {
  if (env.AI_GATEWAY_ID !== BENCH_GATEWAY_ID) return REDIACC_OFFERED_TIERS;
  return [...REDIACC_OFFERED_TIERS, ...(env.AI_BENCH_TIERS ?? '').split(',')];
}

/** The status of a refusal code the map does not name: forbidden, never a pass. */
const DEFAULT_REFUSAL_STATUS = 403;

/** The HTTP status each ledger refusal is answered with. */
const REFUSAL_STATUS: Record<CreditRefusalCode, number> = {
  SWITCHED_OFF: 403,
  PLAN_NOT_ENTITLED: 403,
  ORG_BLOCKED: 403,
  GLOBAL_PAUSED: 403,
  CONSENT_REQUIRED: 403,
  COUNTRY_UNKNOWN: 403,
  COUNTRY_NOT_SUPPORTED: 403,
  MODEL_NOT_ALLOWED: 403,
  INSUFFICIENT_CREDITS: 402,
  DAILY_CAP: 429,
  TOO_MANY_STREAMS: 429,
  CONVERSATION_TOKEN_CAP: 429,
  LOOP_DEPTH: 429,
  DECLINED_CALLS: 429,
};

function refuseAi(code: string, status: number, method: string, url: URL): Response {
  console.warn(`proxy: ai egress refused: ${code} ${method} ${url.pathname.slice(0, 200)}`);
  return Response.json({ error: { code, message: code }, code }, { status });
}

/** The request body as text, or undefined once it passes `max` bytes. */
async function boundedBody(request: Request, max: number): Promise<string | undefined> {
  const declared = Number(request.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > max) return undefined;
  if (request.body === null) return '';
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
  return new TextDecoder().decode(joined);
}

/** A parsed, admitted call: the body object, its model's price row and the requested output cap. */
interface AdmittedCall {
  body: Record<string, unknown>;
  row: AiPriceRow;
  requestedMax: number | undefined;
}

/** The output cap the request names (`max_completion_tokens` wins over `max_tokens`), undefined when it names none, or null when it is not a number of at least 1. */
function requestedMaxTokens(body: Record<string, unknown>): number | undefined | null {
  const value = body.max_completion_tokens ?? body.max_tokens;
  if (value === undefined || value === null) return undefined;
  return typeof value === 'number' && Number.isFinite(value) && value >= 1 ? value : null;
}

/** The admitted call, or the refusal response. */
function admitCall(text: string, method: string, url: URL): AdmittedCall | Response {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return refuseAi('invalid-request', 400, method, url);
  }
  if (!isRecord(body) || typeof body.model !== 'string' || !Array.isArray(body.messages)) {
    return refuseAi('invalid-request', 400, method, url);
  }
  const requestedMax = requestedMaxTokens(body);
  if (requestedMax === null) return refuseAi('invalid-request', 400, method, url);
  const row = findPriceRow(body.model);
  if (row === undefined || row.endpoint !== PATH_ENDPOINTS[url.pathname]) {
    return refuseAi('model-not-allowed', 403, method, url);
  }
  if (row.endpoint === 'messages' && !soldMessagesCall(body)) {
    return refuseAi('invalid-request', 400, method, url);
  }
  return { body, row, requestedMax };
}

/** The body forwarded: output caps clamped to the reservation's, and usage reporting forced on for a stream. */
function clampedBody({ body, row }: AdmittedCall, maxTokens: number): string {
  if (row.endpoint === 'messages') {
    return JSON.stringify({ ...body, model: anthropicModelId(row.model), max_tokens: maxTokens });
  }
  const out: Record<string, unknown> = { ...body };
  if ('max_completion_tokens' in out) out.max_completion_tokens = maxTokens;
  if ('max_tokens' in out || !('max_completion_tokens' in out)) out.max_tokens = maxTokens;
  if (out.stream === true) {
    const options = isRecord(out.stream_options) ? out.stream_options : {};
    out.stream_options = { ...options, include_usage: true };
  }
  return JSON.stringify(out);
}

/** What a whole answer says; a body that is not JSON reports no usage. */
function bodyFacts(text: string): AnswerFacts {
  try {
    return withFacts(NO_FACTS, JSON.parse(text));
  } catch {
    return NO_FACTS;
  }
}

type AnswerEnd = 'closed' | 'broken' | 'cancelled';

/** A provider silent for this long is hanging, whoever ends the call: Anthropic sends pings while it thinks (https://platform.claude.com/docs/en/build-with-claude/streaming, read 2026-12-24). */
const HANGING_MS = 60_000;

/** How the provider did with an answer that ended so, when it had been asked for the next event of a stream for `silentMs`; undefined when the reader hung up on one still coming. */
function outcomeOf(
  end: AnswerEnd,
  facts: AnswerFacts,
  status: number,
  silentMs: number
): ProviderOutcome | undefined {
  const complete = !facts.failed && !facts.open;
  if (end === 'cancelled' && !(complete && facts.usage)) {
    return silentMs >= HANGING_MS ? { kind: 'failed', status } : undefined;
  }
  return complete && end !== 'broken' ? { kind: 'ok' } : { kind: 'failed', status };
}

/**
 * Whether a call without an answer is the provider's doing. A streamed call owes its first event soon, so a caller who
 * gave up after a minute of nothing was left hanging. A call that is not streamed owes nothing before the whole answer
 * is made, so a caller who gives up on one says nothing about the provider, however long it was: only the gateway's
 * own limit does (FIRST_PART_TIMEOUT_MS), which answers 504.
 */
function leftWaiting(request: Request, streamed: boolean, sentAtMs: number): boolean {
  return !request.signal.aborted || (streamed && Date.now() - sentAtMs >= HANGING_MS);
}

/**
 * The response body, byte for byte, with `settle` called exactly once when it closes, errors or is cancelled, carrying the usage to book (undefined when none was seen) and how the provider did (undefined when the reader hung up). An event stream is read line by line for the last chunk's usage; a JSON body is buffered up to MAX_USAGE_BUFFER_BYTES and read at the end.
 */
function meterBody(
  response: Response,
  maxTokens: number,
  settle: (usage: CreditTokenCounts | undefined, outcome?: ProviderOutcome) => void
): Response {
  if (response.body === null) {
    settle(undefined, { kind: 'ok' });
    return response;
  }
  const streaming = (response.headers.get('content-type') ?? '').includes('text/event-stream');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let buffered = '';
  let overflow = false;
  let facts: AnswerFacts = NO_FACTS;
  let settled = false;
  /** Since when the provider owes a part; undefined while nothing is asked of it, since the time a reader takes is not its silence. */
  let askedAt: number | undefined;
  const finish = (end: AnswerEnd) => {
    if (settled) return;
    settled = true;
    if (streaming) facts = streamFacts([pending], facts);
    else if (!overflow) facts = bodyFacts(buffered);
    settle(
      bookedUsage(facts, maxTokens),
      outcomeOf(
        end,
        facts,
        response.status,
        streaming && askedAt !== undefined ? Date.now() - askedAt : 0
      )
    );
  };
  const observe = (chunk: Uint8Array) => {
    const text = decoder.decode(chunk, { stream: true });
    if (streaming) {
      const lines = (pending + text).split('\n');
      pending = lines.pop() ?? '';
      facts = streamFacts(lines, facts);
    } else if (!overflow) {
      buffered += text;
      if (buffered.length > MAX_USAGE_BUFFER_BYTES) overflow = true;
    }
  };
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        askedAt = Date.now();
        const chunk = await reader.read();
        askedAt = undefined;
        if (chunk.done) {
          finish('closed');
          controller.close();
        } else {
          observe(chunk.value);
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        finish('broken');
        controller.error(error);
      }
    },
    cancel(reason) {
      finish('cancelled');
      return reader.cancel(reason);
    },
  });
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: passedHeaders(response.headers),
  });
}

/** The identifier a header carries, or undefined when it is absent or not an identifier. */
function idHeader(request: Request, name: string): string | undefined {
  const value = request.headers.get(name);
  return value !== null && ID_RE.test(value) ? value : undefined;
}

/** A request admitted before any reservation: the parsed call, the caller's ids and the body size. */
interface AdmittedRequest {
  admitted: AdmittedCall;
  userId: string;
  conversationId: string;
  bodyBytes: number;
}

/** The body, the model and the ids of a request, or the refusal response. */
async function admitRequest(
  request: Request,
  url: URL,
  env: AiEgressEnv
): Promise<AdmittedRequest | Response> {
  const { method } = request;
  const text = await boundedBody(request, MAX_AI_BODY_BYTES);
  if (text === undefined) return refuseAi('body-too-large', 413, method, url);
  const admitted = admitCall(text, method, url);
  if (admitted instanceof Response) return admitted;
  if (!offeredTiers(env).includes(admitted.row.tier)) {
    return refuseAi('model-not-allowed', 403, method, url);
  }
  if (admitted.row.endpoint === 'messages' && !env.AI_ANTHROPIC_KEY) {
    return refuseAi('ai-unavailable', 503, method, url);
  }
  const userId = idHeader(request, AI_USER_HEADER);
  const conversationId = idHeader(request, AI_CONVERSATION_HEADER);
  if (userId === undefined || conversationId === undefined) {
    return refuseAi('invalid-request', 400, method, url);
  }
  return {
    admitted,
    userId,
    conversationId,
    bodyBytes: new TextEncoder().encode(text).byteLength,
  };
}

/**
 * The AI egress entrypoint: `OrgExecutor` binds it through `ctx.exports.AiEgress({ props: { orgId, placement, containerId } })` and `interceptOutboundHttp` routes `ai.internal` to that stub. Not bound in any wrangler config: it is reached only through `ctx.exports`.
 */
export class AiEgress extends WorkerEntrypoint<AiEgressEnv, Partial<ExecutorEgressProps>> {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { method } = request;
    const { orgId, placement, containerId } = this.ctx.props ?? {};
    const valid = placementOf(placement);
    if (
      typeof orgId !== 'string' ||
      orgId === '' ||
      valid === undefined ||
      typeof containerId !== 'string'
    ) {
      return refuseAi('org-param-missing', 403, method, url);
    }
    if (containerId !== this.env.ORG_EXECUTOR.idFromName(executorName(orgId, valid)).toString()) {
      return refuseAi('container-org-mismatch', 403, method, url);
    }
    if (method !== 'POST' || PATH_ENDPOINTS[url.pathname] === undefined || url.search !== '') {
      return refuseAi('route-not-allowed', 403, method, url);
    }
    const span = activeSpan(this.ctx);
    const response = await this.meter(request, orgId, url);
    span?.setAttribute('rediacc.proxy.ai_status', response.status);
    return response;
  }

  /** Admit, reserve, forward and meter one call. */
  private async meter(request: Request, orgId: string, url: URL): Promise<Response> {
    const { method } = request;
    const settings = aiSettings(this.env);
    if (settings === undefined) return refuseAi('ai-unconfigured', 503, method, url);
    const { CREDITS, companyId, gateway } = settings;
    const call = await admitRequest(request, url, this.env);
    if (call instanceof Response) return call;
    const { admitted, userId, conversationId, bodyBytes } = call;

    const reservationId = crypto.randomUUID();
    let reserved: CreditReserveAnswer;
    try {
      reserved = await CREDITS.reserve(orgId, {
        reservationId,
        userId,
        conversationId,
        model: admitted.row.model,
        bodyBytes,
        ...(admitted.requestedMax === undefined ? {} : { maxTokens: admitted.requestedMax }),
      });
    } catch {
      return refuseAi('ledger-unavailable', 503, method, url);
    }
    if (!reserved.ok) {
      return refuseAi(
        reserved.code,
        REFUSAL_STATUS[reserved.code] ?? DEFAULT_REFUSAL_STATUS,
        method,
        url
      );
    }

    const release = () => this.ctx.waitUntil(releaseQuietly(CREDITS, orgId, reservationId));
    const sentAtMs = Date.now();
    const report = (outcome: ProviderOutcome) => {
      const provider = providerOf(admitted.row.endpoint);
      this.ctx.waitUntil(reportQuietly(CREDITS, { provider, sentAtMs, outcome }));
    };
    let upstream: Response;
    try {
      upstream = await askGateway(
        admitted.row.endpoint,
        gateway,
        { orgId, userId, conversationId, reservationId, companyId },
        request,
        clampedBody(admitted, reserved.maxTokens)
      );
    } catch {
      release();
      if (leftWaiting(request, admitted.body.stream === true, sentAtMs))
        report({ kind: 'failed', status: 0 });
      return refuseAi('upstream-unreachable', 502, method, url);
    }
    if (!upstream.ok) {
      release();
      const refusal = await readRefusal(upstream);
      report(refusal.outcome);
      return refusedAnswer(upstream, refusal.code, method, url);
    }
    return meterBody(upstream, reserved.maxTokens, (usage, outcome) => {
      this.ctx.waitUntil(commitQuietly(CREDITS, orgId, reservationId, usage));
      if (outcome) report(outcome);
    });
  }
}

/**
 * The answer to a refused call, by what `readRefusal` makes of it: 503 `ai-limit-reached` when a budget of our
 * gateway is spent, 503 `ai-unavailable` when it is about our account otherwise or names our organization, 429 `ai-busy` with the upstream's `retry-after` when it is our rate
 * limit, and otherwise the upstream's own status and words.
 */
function refusedAnswer(
  upstream: Response,
  code: Awaited<ReturnType<typeof readRefusal>>['code'],
  method: string,
  url: URL
): Response {
  const { status } = upstream;
  if (code === undefined) {
    return new Response(upstream.body, { status, headers: passedHeaders(upstream.headers) });
  }
  if (code !== 'ai-busy') {
    console.error(`proxy: ai egress: our account was refused upstream with ${status}`);
    return refuseAi(code, 503, method, url);
  }
  const answer = refuseAi(code, status, method, url);
  const wait = upstream.headers.get('retry-after');
  if (wait !== null) answer.headers.set('retry-after', wait);
  return answer;
}

/** Commit once; a failure is logged, and the ledger's alarm commits the reservation in full after its TTL. */
async function commitQuietly(
  credits: Service<CreditsRpc>,
  orgId: string,
  reservationId: string,
  usage: CreditTokenCounts | undefined
): Promise<void> {
  try {
    await credits.commit(orgId, reservationId, usage);
  } catch {
    console.warn('proxy: ai egress commit failed; the ledger alarm settles it');
  }
}

/** Says how a provider answered. An account server from before this method refuses it, which changes nothing for the call. */
async function reportQuietly(credits: Service<CreditsRpc>, report: ProviderReport): Promise<void> {
  try {
    await credits.reportProvider(report);
  } catch {
    console.warn('proxy: ai egress: the provider report was not taken');
  }
}

async function releaseQuietly(
  credits: Service<CreditsRpc>,
  orgId: string,
  reservationId: string
): Promise<void> {
  try {
    await credits.release(orgId, reservationId);
  } catch {
    console.warn('proxy: ai egress release failed; the ledger alarm settles it');
  }
}
