/**
 * Where a metered AI call leaves for, how it signs in there, what it may ask for, and which refusals are
 * about our own account (`AiEgress`, ai-egress.ts). Both endpoints of the price table are on the region's AI
 * Gateway: `compat` is `/compat/chat/completions`, `messages` its provider-native `/anthropic/v1/messages`.
 * That one takes Anthropic's key from the call, beside the gateway's own token: a key on the request comes
 * before anything the gateway holds or bills
 * (https://developers.cloudflare.com/ai-gateway/features/unified-billing/#credential-precedence, read 2026-12-24).
 */

import {
  type AiPriceRow,
  PRICE_TABLE_VERSION,
} from '../../../packages/shared/src/ai-credits/index.js';
import type {
  AccountReason,
  ProviderOutcome,
} from '../../../packages/shared/src/ai-credits/provider-report.js';
import { WK_CF_AI_GATEWAY_BASE } from '../../../packages/shared/src/config/well-known.generated.js';
import { isRecord } from './ai-egress-answer';

type Endpoint = AiPriceRow['endpoint'];

/** The region's gateway, the Worker secret that opens it, and the provider's key for a `messages` call. */
interface Gateway {
  accountId: string;
  gatewayId: string;
  token: string;
  anthropicKey?: string | undefined;
}

/** The ids of one call, for the gateway log the reconcile reads. */
interface CallIds {
  orgId: string;
  reservationId: string;
  /** The company the Worker serves, or `shared` or `bench`: the gateway splits its spending limit by it. */
  companyId: string;
}

/** The URL of `endpoint`. */
export function gatewayUrl(
  endpoint: Endpoint,
  { accountId, gatewayId }: Pick<Gateway, 'accountId' | 'gatewayId'>
): string {
  const gateway = `${WK_CF_AI_GATEWAY_BASE}/${encodeURIComponent(accountId)}/${encodeURIComponent(gatewayId)}`;
  return `${gateway}/${endpoint === 'messages' ? 'anthropic/v1/messages' : 'compat/chat/completions'}`;
}

/**
 * The `cf-aig-metadata` value of D7: the join key of the reconcile and the company the gateway's spending limit is
 * split by. No user and no conversation: the gateway keeps its log until somebody deletes it, and our ledger knows both by the
 * reservation.
 */
function aiMetadata(ids: CallIds): string {
  return JSON.stringify({
    org_id: ids.orgId,
    reservation_id: ids.reservationId,
    price_version: PRICE_TABLE_VERSION,
    company_id: ids.companyId,
  });
}

/** The Messages features a price row covers. Anything else can cost more than the row charges: fast mode, US-only inference, a fallback to another model, a provider's own web search. */
const SOLD_FIELDS: ReadonlySet<string> = new Set([
  'model',
  'max_tokens',
  'messages',
  'system',
  'tools',
  'tool_choice',
  'stream',
  'stop_sequences',
  'metadata',
  'thinking',
  'output_config',
  'cache_control',
]);

/** Whether each cache marker of `blocks`, and of the blocks a tool result holds, is the five-minute one, the only write the table sells. */
function shortCached(blocks: unknown): boolean {
  if (!Array.isArray(blocks)) return true;
  return blocks.every((block) => {
    if (!isRecord(block)) return true;
    const marker = block.cache_control;
    const short = !isRecord(marker) || marker.ttl === undefined || marker.ttl === '5m';
    return short && shortCached(block.content);
  });
}

/**
 * The blocks a message may hold, all of them text we can count. A picture or a document costs what it shows and not what
 * it weighs, one named by its address or its file id next to nothing, so the ledger would hold too little for it.
 */
const MESSAGE_BLOCKS: ReadonlySet<unknown> = new Set([
  'text',
  'thinking',
  'redacted_thinking',
  'tool_use',
  'tool_result',
  // The chat format's own word for a model that declined.
  'refusal',
]);

/** The blocks the result of a tool may hold. */
const RESULT_BLOCKS: ReadonlySet<unknown> = new Set(['text', 'tool_reference']);

/** Whether `content` is a text, nothing, or a flat list of blocks of the `known` types. */
function flatContent(content: unknown, known: ReadonlySet<unknown>): boolean {
  if (content === undefined || content === null || typeof content === 'string') return true;
  if (!Array.isArray(content)) return false;
  return content.every(
    (block) =>
      isRecord(block) &&
      known.has(block.type) &&
      (block.type !== 'tool_result' || flatContent(block.content, RESULT_BLOCKS))
  );
}

/** Whether the messages and the system text hold only content whose cost its bytes tell; any other shape does not. */
export function countedContent({ messages, system }: Record<string, unknown>): boolean {
  return (
    flatContent(system, MESSAGE_BLOCKS) &&
    Array.isArray(messages) &&
    messages.every((m) => isRecord(m) && flatContent(m.content, MESSAGE_BLOCKS))
  );
}

/** Whether a Messages body asks only for what its price row covers. */
export function soldMessagesCall(body: Record<string, unknown>): boolean {
  const { tools, system, messages } = body;
  return (
    Object.keys(body).every((field) => SOLD_FIELDS.has(field)) &&
    // A tool the provider runs names a `type` of its own and is billed per use.
    (!Array.isArray(tools) ||
      tools.every((t) => isRecord(t) && (t.type === undefined || t.type === 'custom'))) &&
    [[body], tools, system, messages].every(shortCached)
  );
}

/** The Anthropic betas a call may use: the one the SDK sends with every call to a model that ties thinking to its conversation. */
const ALLOWED_BETAS: ReadonlySet<string> = new Set(['thinking-binding-controls-2026-08-01']);

/** The two Anthropic protocol headers of the container's request, checked; every other one stays behind. */
function anthropicHeaders(from: Headers): Record<string, string> {
  const version = from.get('anthropic-version') ?? '';
  const betas = (from.get('anthropic-beta') ?? '')
    .split(',')
    .map((beta) => beta.trim())
    .filter((beta) => ALLOWED_BETAS.has(beta));
  return {
    ...(/^\d{4}-\d{2}-\d{2}$/.test(version) ? { 'anthropic-version': version } : {}),
    ...(betas.length > 0 ? { 'anthropic-beta': betas.join(',') } : {}),
  };
}

/** How long the gateway waits for the first part of an answer, in milliseconds; the ledger holds a reservation for ten minutes. */
const FIRST_PART_TIMEOUT_MS = 300_000;

/**
 * How long a `compat` call waits for the first part of its answer before it is asked once more, in milliseconds.
 * Of 75 calls to Gemma 4 on 2026-12-24, 71 began within 4 seconds and four after 11, 34, 39 and 78; the call
 * after each of the three slowest began within 3 seconds. The gateway's own retry is not used: its last attempt keeps the
 * same limit (seen 2026-12-24), so two slow starts would end in an error.
 */
const QUICK_START_MS = 10_000;

/** Whether the gateway gave up waiting for the first part of an answer; its log then names no cost. */
async function startTimedOut(upstream: Response): Promise<boolean> {
  if (upstream.status !== 504) return false;
  const text = await upstream
    .clone()
    .text()
    .catch(() => '');
  try {
    const body: unknown = JSON.parse(text);
    return isRecord(body) && gatewayCode(body) === 2014;
  } catch {
    return false;
  }
}

/** What a Messages call carries besides the sign-in; the egress makes none without a key. */
function messagesHeaders(anthropicKey: string, from: Headers): Record<string, string> {
  return {
    'x-api-key': anthropicKey,
    // Should the key be missing at the gateway after all, it refuses the call; Cloudflare's own billing never pays.
    'cf-aig-no-wholesale': 'true',
    'cf-aig-request-timeout': String(FIRST_PART_TIMEOUT_MS),
    ...anthropicHeaders(from),
  };
}

/** Every header the call carries; of the container's own (`from`), only the checked protocol headers. */
function gatewayHeaders(
  endpoint: Endpoint,
  { token, anthropicKey }: Gateway,
  ids: CallIds,
  from: Headers,
  startWithinMs?: number
): Record<string, string> {
  return {
    'content-type': 'application/json',
    'cf-aig-authorization': `Bearer ${token}`,
    ...(startWithinMs === undefined ? {} : { 'cf-aig-request-timeout': String(startWithinMs) }),
    ...(endpoint === 'messages' ? messagesHeaders(anthropicKey ?? '', from) : {}),
    'cf-aig-metadata': aiMetadata(ids),
    // R22: metadata-only gateway logs, so no prompt or completion body is stored.
    'cf-aig-collect-log-payload': 'false',
  };
}

/** Sends one admitted call; a `compat` one whose answer does not start in time is asked once more, on the same reservation. */
export async function askGateway(
  endpoint: Endpoint,
  gateway: Gateway,
  ids: CallIds,
  from: Headers,
  signal: AbortSignal,
  body: string
): Promise<Response> {
  const send = (startWithinMs?: number) =>
    fetch(gatewayUrl(endpoint, gateway), {
      method: 'POST',
      headers: gatewayHeaders(endpoint, gateway, ids, from, startWithinMs),
      body,
      signal,
    });
  if (endpoint !== 'compat') return send();
  const first = await send(QUICK_START_MS);
  // The second wait has an end too, well inside the ten minutes the ledger holds the reservation.
  return (await startTimedOut(first)) ? send(FIRST_PART_TIMEOUT_MS) : first;
}

/**
 * Gateway error codes about our gateway, its stored key or its balance: no gateway of that name (seen
 * 2026-12-23, on no page), key rejected, AI Gateway off, no key stored, no billing allowed, payment refused,
 * balance too low (https://developers.cloudflare.com/ai-gateway/reference/troubleshooting/, read 2026-12-23),
 * and 2045, a spent budget of the gateway, which comes as a 429
 * (https://developers.cloudflare.com/ai-gateway/features/spend-limits/, read 2026-12-24).
 */
const ACCOUNT_CODES: ReadonlySet<unknown> = new Set([
  2001, 2009, 2021, 2042, 2044, 2045, 2049, 2052,
]);

/**
 * The words of a spent budget, all of them ours: the gateway's for one of its policies (HTTP 429, with no
 * code: https://developers.cloudflare.com/ai-gateway/features/policies/), and Anthropic's for a limit we set
 * (HTTP 400) or our tier's monthly cap (HTTP 429: https://platform.claude.com/docs/en/api/rate-limits; both
 * read 2026-12-24).
 */
const SPEND_LIMIT =
  /^(?:Spending limit exceeded|You have reached your (?:specified )?(?:workspace )?API usage limits)/;

/** The gateway's own code in an error body, or undefined. */
function gatewayCode(body: Record<string, unknown>): unknown {
  const [first] = Array.isArray(body.error) ? body.error : [];
  return body.internalCode ?? (isRecord(first) ? first.code : undefined);
}

interface ErrorBody {
  body: Record<string, unknown>;
  type: unknown;
  message: string;
  /** `error.details.error_code` of Anthropic, the word to go by where there is one. */
  code: unknown;
}

function errorBody(text: string): ErrorBody {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = undefined;
  }
  const fields = isRecord(body) ? body : {};
  const error = isRecord(fields.error) ? fields.error : {};
  const details = isRecord(error.details) ? error.details : {};
  return {
    body: fields,
    type: error.type,
    message: typeof error.message === 'string' ? error.message : '',
    code: details.error_code,
  };
}

/** Anthropic's codes of a spend limit: our tier's monthly cap and one agreed by contract. */
const SPEND_LIMIT_CODES: ReadonlySet<unknown> = new Set([
  'enforced_spend_limit_reached',
  'contract_spend_limit_reached',
]);

/**
 * Two refusals Anthropic gives no code for, by their words, which its pages show without a status or with 400
 * (https://code.claude.com/docs/en/errors, read 2026-12-24); the code `organization_on_hold` is for trust and
 * safety alone, not for an organization disabled for its billing. Read from the start of the message only: a 400
 * about a request can repeat text of that request further on, and a customer's words must not raise our alarm.
 */
const NO_CREDIT = /^(?:your )?credit balance is too low/i;
const DISABLED = /^(?:this|your) organization has been disabled/i;

/**
 * Whether the gateway says that a budget of ours is spent: a 429 of its own with the words of a policy's
 * limit (seen on the bench gateway 2026-12-24) or with 2045, the code of the older spend limits. A provider's
 * error never has this shape, so neither a rate limit nor a limit at the provider is taken for it.
 */
function budgetSpent(status: number, { body, message }: ErrorBody): boolean {
  if (status !== 429 || body.success !== false) return false;
  return gatewayCode(body) === 2045 || message === 'Spending limit exceeded';
}

/**
 * Why our account is refused, or undefined when the refusal is about something else. By Anthropic's types and
 * codes first: 402 `billing_error`, 401 `authentication_error`, 403 `permission_error`
 * (https://platform.claude.com/docs/en/api/errors) and the codes of `ErrorDetails`
 * (https://platform.claude.com/docs/en/api/$shared#error_details; both read 2026-12-24).
 */
function accountReason(status: number, error: ErrorBody): AccountReason | undefined {
  const { type, message, code } = error;
  const fromGateway = gatewayCode(error.body);
  const gatewayRefuses =
    ACCOUNT_CODES.has(fromGateway) ||
    (fromGateway !== undefined && [401, 402, 403].includes(status));
  const reasons: [boolean, AccountReason][] = [
    [budgetSpent(status, error), 'budget'],
    [gatewayRefuses, 'gateway'],
    [code === 'organization_on_hold' || DISABLED.test(message), 'blocked'],
    [SPEND_LIMIT_CODES.has(code) || SPEND_LIMIT.test(message), 'spend-limit'],
    [status === 402 || type === 'billing_error' || NO_CREDIT.test(message), 'credit'],
    [status === 401, 'key'],
    [status === 403, 'permission'],
  ];
  return reasons.find(([holds]) => holds)?.[1];
}

/** Words of an error about the organization or workspace a key belongs to, which are ours. */
const NAMES_OUR_ORG =
  /\b(?:your|this|the) (?:organi[sz]ation|workspace)\b|\borg(?:: |[-_][a-z0-9]{6})/i;

interface Refusal {
  /** What the customer is told instead of the upstream's own words; undefined passes those on. */
  code: 'ai-limit-reached' | 'ai-unavailable' | 'ai-busy' | undefined;
  /** What the account server is told about the provider. */
  outcome: ProviderOutcome;
}

/**
 * What a refused call says to the customer and to us. The credentials of a call are always ours, so every 401,
 * 402 and 403 is about our account with the gateway or the provider, which the customer can neither see nor change; so is an error that names our
 * key, payment, spend limit or organization. A spent budget of the gateway has a code of its own, since a
 * customer with paid credits meets it. Any other 429 is our rate limit, which passes with time.
 */
export async function readRefusal(upstream: Response): Promise<Refusal> {
  const { status } = upstream;
  const text = await upstream
    .clone()
    .text()
    .catch(() => '');
  const reason = accountReason(status, errorBody(text));
  if (reason !== undefined) {
    const code = reason === 'budget' ? 'ai-limit-reached' : 'ai-unavailable';
    return { code, outcome: { kind: 'refused', reason, status } };
  }
  const outcome: ProviderOutcome =
    status >= 500 ? { kind: 'failed', status } : { kind: 'answered' };
  if (status === 429) return { code: 'ai-busy', outcome };
  return { code: NAMES_OUR_ORG.test(text) ? 'ai-unavailable' : undefined, outcome };
}

/** The upstream headers an answer keeps. The others include our organization's id and limits (`anthropic-organization-id`, `anthropic-ratelimit-*`: https://platform.claude.com/docs/en/api/overview, read 2026-12-24). */
const PASSED_HEADERS = ['content-type', 'request-id', 'retry-after'] as const;

export function passedHeaders(from: Headers): Headers {
  const out = new Headers();
  for (const name of PASSED_HEADERS) {
    const value = from.get(name);
    if (value !== null) out.set(name, value);
  }
  return out;
}
