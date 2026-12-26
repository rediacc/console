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
 *   3. the body is read to at most `MAX_AI_BODY_BYTES` (413 `body-too-large`) and must be a JSON object naming a string `model` and a `messages` array (400 `invalid-request`), and a Messages call may carry only what its price row covers (ai-egress-upstream.ts `soldMessagesCall`), and either kind holds text alone, no picture and no document (400 `content-not-supported`, `countedContent`);
 *   4. a model absent from the price table, of a tier not offered here (`offeredTiers`), or called in the other format, is 403 `model-not-allowed`, and a Messages call on a Worker without the provider's key (`AI_ANTHROPIC_KEY`) is 503 `ai-unavailable`, both before any reservation (D2);
 *   5. `reserve` on the org's ledger holds the worst case; a refusal is answered with its ledger code (D5), and a ledger that cannot answer is 503 `ledger-unavailable` (fail closed);
 *   6. the forwarded body carries the token limit it named (`max_tokens` or `max_completion_tokens`) clamped in place and, for an OpenAI stream, `stream_options.include_usage` forced on, so the final chunk always reports usage (a Messages stream always does);
 *   7. the call leaves for the endpoint of the model's price row on the region's AI Gateway (ai-egress-upstream.ts), authorized with the Worker secret `AI_GATEWAY_TOKEN` and, on a Messages call alone, carrying a second one, our provider key `AI_ANTHROPIC_KEY`, as `x-api-key`, with `cf-aig-metadata` carrying `org_id`, `reservation_id`, `price_version` and `company_id` (D7; no user or conversation, and the last from this Worker's own config, never from the container), `cf-aig-collect-log-payload: false` (R22), and nothing else of the container's headers.
 *
 * The body streams back untouched while its usage is read on the way. When the body closes, errors or is cancelled (the container's abort cancels the upstream fetch too, D6), the reservation is committed once with the usage seen, a Messages stream cut early with what it had streamed (`bookedUsage`), or in full when none was seen; the ledger's own alarm commits a reservation this Worker never settled. An upstream that could not be reached, or answered a non-2xx status, consumed nothing, so its reservation is released. A caller that hangs up before the answer begins does not end the call at once: it is booked with the usage the provider reports first, or with its input part when none comes in time (ai-egress-hangup.ts). A spent budget of our gateway is answered as 503 `ai-limit-reached`, any other refusal about our own key, payment or spend limit as 503 `ai-unavailable`, and one about our rate limit as 429 `ai-busy`, never in the provider's words (`readRefusal`); of the upstream's headers only the ones in `passedHeaders` go back.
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
  estimateInputTokens,
  findPriceRow,
} from '../../../packages/shared/src/ai-credits/index.js';
import {
  type ProviderOutcome,
  type ProviderReport,
  providerOf,
} from '../../../packages/shared/src/ai-credits/provider-report.js';
import { type CreditTokenCounts, isRecord } from './ai-egress-answer';
import { GONE_WAIT_MS, goneOf, lateAfter } from './ai-egress-hangup';
import { HANGING_MS, meterBody } from './ai-egress-meter';
import {
  askGateway,
  countedContent,
  passedHeaders,
  readRefusal,
  soldMessagesCall,
} from './ai-egress-upstream';
import { messagesRequestBytes, type RequestBytes } from './ai-request-size';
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
  /** Of `bodyBytes`, what the tool definitions of a Messages call take. */
  toolBytes?: number;
  maxTokens?: number;
}

export type CreditReserveAnswer =
  | { ok: true; reservationId: string; credits: number; maxTokens: number; priceVersion: number }
  /** `needed` and `balance` come with INSUFFICIENT_CREDITS, whole credits of the org itself; an account Worker from before sends neither. */
  | { ok: false; code: CreditRefusalCode; needed?: number; balance?: number };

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

function refuseAi(
  code: string,
  status: number,
  method: string,
  url: URL,
  facts: Record<string, number> = {}
): Response {
  console.warn(`proxy: ai egress refused: ${code} ${method} ${url.pathname.slice(0, 200)}`);
  return Response.json({ error: { code, message: code }, code, ...facts }, { status });
}

/** What the ledger wanted to hold and what was left, for the caller of a call that found too few credits: both, or neither. */
function shortfall(answer: CreditReserveAnswer & { ok: false }): Record<string, number> {
  const { code, needed, balance } = answer;
  const whole = (n: unknown): n is number => Number.isSafeInteger(n) && Number(n) >= 0;
  return code === 'INSUFFICIENT_CREDITS' && whole(needed) && whole(balance)
    ? { needed, balance }
    : {};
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
  if (!countedContent(body)) return refuseAi('content-not-supported', 400, method, url);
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
  size: RequestBytes;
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
    size:
      admitted.row.endpoint === 'messages'
        ? messagesRequestBytes(text, admitted.body)
        : { bodyBytes: new TextEncoder().encode(text).byteLength },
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
    const { admitted, userId, conversationId, size } = call;

    const reservationId = crypto.randomUUID();
    let reserved: CreditReserveAnswer;
    try {
      reserved = await CREDITS.reserve(orgId, {
        reservationId,
        userId,
        conversationId,
        model: admitted.row.model,
        ...size,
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
        url,
        shortfall(reserved)
      );
    }

    const release = () => this.ctx.waitUntil(releaseQuietly(CREDITS, orgId, reservationId));
    const sentAtMs = Date.now();
    const report = (outcome: ProviderOutcome) => {
      const provider = providerOf(admitted.row.endpoint);
      this.ctx.waitUntil(reportQuietly(CREDITS, { provider, sentAtMs, outcome }));
    };
    const commit = (usage: CreditTokenCounts | undefined) =>
      this.ctx.waitUntil(commitQuietly(CREDITS, orgId, reservationId, usage));
    const inputTokens = estimateInputTokens(size.bodyBytes, size.toolBytes);
    let wait: ReturnType<typeof lateAfter> | undefined;
    /** One wait for the whole call, from the first moment nobody waits for it. */
    const late = () => {
      wait ??= lateAfter(GONE_WAIT_MS);
      return wait.late;
    };
    // Not the caller's own signal: a call given up before its answer begins runs on until its usage is known.
    const stop = new AbortController();
    const asked = askGateway(
      admitted.row.endpoint,
      gateway,
      { orgId, reservationId, companyId },
      request.headers,
      stop.signal,
      clampedBody(admitted, reserved.maxTokens)
    ).catch(() => undefined);
    /** The answer for the caller, with the reservation settled or its settling begun. */
    const answered = async (upstream: Response | undefined): Promise<Response> => {
      if (upstream === undefined) {
        release();
        report({ kind: 'failed', status: 0 });
        return refuseAi('upstream-unreachable', 502, method, url);
      }
      if (!upstream.ok) {
        release();
        const refusal = await readRefusal(upstream);
        report(refusal.outcome);
        return refusedAnswer(upstream, refusal.code, method, url);
      }
      return meterBody(upstream, {
        maxTokens: reserved.maxTokens,
        inputTokens,
        caller: request.signal,
        late,
        waitUntil: (work) => this.ctx.waitUntil(work),
        settle: (usage, outcome) => {
          wait?.stop();
          commit(usage);
          if (outcome) report(outcome);
        },
      });
    };
    const first = await Promise.race([asked, goneOf(request.signal)]);
    if (first !== 'gone') return answered(first);
    // A streamed call owes its first event soon; one that is not streamed owes nothing before the whole answer is made.
    if (admitted.body.stream === true && Date.now() - sentAtMs >= HANGING_MS)
      report({ kind: 'failed', status: 0 });
    const settleGone = async () => {
      const upstream = await Promise.race([asked, late()]);
      if (upstream === 'late') {
        stop.abort();
        commit({ promptTokens: inputTokens, completionTokens: 0 });
        return;
      }
      if (upstream === undefined) release();
      else await (await answered(upstream)).body?.cancel();
      stop.abort();
      wait?.stop();
    };
    this.ctx.waitUntil(settleGone());
    return refuseAi('upstream-unreachable', 502, method, url);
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
