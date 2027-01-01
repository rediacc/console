/**
 * Rediacc tier provider (AC6 of PLAN-console-ai-credits): an AI SDK model that chats through
 * `http://ai.internal`, the metered intercept of the proxy Worker, in the format of its profile:
 * OpenAI chat for the open models, Anthropic Messages for Claude, where the chat loop marks its prompt
 * for the provider's cache (provider.ts) as it does on a customer's own Anthropic key.
 *
 * The container holds no key, so no auth header is sent and any the SDK sets is removed. The request
 * goes only to the intercept host under its base URL, redirects are refused, and two identifier headers
 * name the user and conversation for the ledger's per-user and per-conversation caps; the org comes from
 * the proxy's own props and is never sent.
 *
 * A refusal the ledger or the egress answers before any gateway call (a body of
 * `{ code, error: { code, message } }`) becomes a {@link RediaccRefusalError}; {@link rediaccErrorEvent}
 * maps it to the `error` event of the stream, with a code the UI can name (`AI_CREDITS_<CODE>`). Any
 * other non-2xx answer is the gateway's and passes through untouched.
 */
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  asCreditRefusalCode,
  CREDIT_REFUSAL_MESSAGES,
  type CreditRefusalCode,
  isRediaccProfile,
  type Profile,
  REDIACC_AI_BASE_URLS,
} from '@rediacc/shared/ai';
import { anthropicModelId } from '@rediacc/shared/ai-credits';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { APICallError, type LanguageModel, RetryError } from 'ai';
import { withoutNullContent } from './openai-body.js';

type FetchFunction = typeof globalThis.fetch;

/** Headers the proxy reads for the ledger's per-user and per-conversation caps (workers/proxy/src/ai-egress.ts). */
export const AI_USER_HEADER = 'x-rediacc-ai-user';
export const AI_CONVERSATION_HEADER = 'x-rediacc-ai-conversation';

/** Prefix of the `error` event code of every refusal of the tier, `ai-busy` and `ai-unavailable` too, so it does not mean that credits are missing; the refusal code follows. */
const AI_CREDITS_ERROR_PREFIX = 'AI_CREDITS_';

const ID_RE = /^[A-Za-z0-9_.:-]{1,128}$/;

export interface RediaccModelOptions {
  /** The user the call is made for; shape-checked, the proxy refuses a call without one. */
  userId: string;
  /** The conversation the call belongs to. */
  conversationId: string;
  /** The fetch the guarded requests go out through; `globalThis.fetch` when omitted. */
  fetch?: FetchFunction;
}

/** What a call wanted to hold and what the organization has left for it, in whole credits. */
interface ShortCredits {
  needed: number;
  balance: number;
}

/** A call the ledger or the egress refused before any gateway request. */
export class RediaccRefusalError extends Error {
  readonly refusal: CreditRefusalCode;
  readonly statusCode: number;
  /** Set when the ledger said what the call wanted to hold and what is left. */
  readonly credits?: ShortCredits;

  constructor(refusal: CreditRefusalCode, statusCode: number, credits?: ShortCredits) {
    super(CREDIT_REFUSAL_MESSAGES[refusal]);
    this.name = 'RediaccRefusalError';
    this.refusal = refusal;
    this.statusCode = statusCode;
    if (credits) this.credits = credits;
  }
}

/** The refusal behind a failed call: one thrown here, also as the last of the SDK's spent retries. */
function refusalBehind(error: unknown): Refusal | undefined {
  if (RetryError.isInstance(error)) return refusalBehind(error.lastError);
  if (error instanceof RediaccRefusalError) return { code: error.refusal, credits: error.credits };
  return APICallError.isInstance(error) ? refusalIn(error.responseBody) : undefined;
}

function refusalEvent({ code, credits }: Refusal): AiEvent {
  return {
    type: 'error',
    message: CREDIT_REFUSAL_MESSAGES[code],
    code: `${AI_CREDITS_ERROR_PREFIX}${code}`,
    ...(credits ? { credits } : {}),
  };
}

/** Rediacc AI cannot answer for a reason of ours, such as a key of ours the provider refused. */
export const rediaccUnavailableEvent = (): AiEvent => refusalEvent({ code: 'ai-unavailable' });

/** The `error` event of a refusal, or undefined when `error` is not one. */
export function rediaccErrorEvent(error: unknown): AiEvent | undefined {
  const refusal = refusalBehind(error);
  return refusal && refusalEvent(refusal);
}

function requestUrl(input: Parameters<FetchFunction>[0]): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  throw new TypeError('the Rediacc AI fetch takes a URL and an init, not a Request');
}

/** A refusal as an answer's body says it. */
interface Refusal {
  code: CreditRefusalCode;
  credits?: ShortCredits;
}

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** The refusal an answer's body carries, or undefined. An older server sends no numbers. */
function refusalIn(text: string | undefined): Refusal | undefined {
  try {
    const shaped = JSON.parse(text ?? '') as {
      code?: unknown;
      error?: { code?: unknown };
      needed?: unknown;
      balance?: unknown;
    } | null;
    // The documented shape carries the code twice; a body with only a top-level code is the gateway's.
    const code =
      shaped?.error?.code === shaped?.code ? asCreditRefusalCode(shaped?.code) : undefined;
    if (!code) return undefined;
    const { needed, balance } = shaped ?? {};
    const said = code === 'INSUFFICIENT_CREDITS' && isCount(needed) && isCount(balance);
    return { code, ...(said ? { credits: { needed, balance } } : {}) };
  } catch {
    return undefined;
  }
}

/**
 * The error to throw for an answer, or undefined for a success and a gateway error. `ai-busy` passes with
 * time, so it is the SDK's own error: a call that may retry does, after the answer's `retry-after`, and one
 * whose retries are spent still fails in our words.
 */
async function refusalOf(
  url: string,
  response: Response
): Promise<RediaccRefusalError | APICallError | undefined> {
  if (response.ok) return undefined;
  const responseBody = await response.clone().text();
  const refusal = refusalIn(responseBody);
  if (refusal?.code !== 'ai-busy') {
    return refusal && new RediaccRefusalError(refusal.code, response.status, refusal.credits);
  }
  return new APICallError({
    message: CREDIT_REFUSAL_MESSAGES[refusal.code],
    url,
    requestBodyValues: {},
    statusCode: response.status,
    responseHeaders: Object.fromEntries(response.headers),
    responseBody,
    isRetryable: true,
  });
}

/** The fetch of the tier: intercept host only, no auth, the identifier headers, no redirects, refusals thrown. */
export function rediaccFetch(options: RediaccModelOptions): FetchFunction {
  if (!ID_RE.test(options.userId) || !ID_RE.test(options.conversationId)) {
    throw new TypeError(
      'the Rediacc AI tier needs a user id and a conversation id of 1-128 safe characters'
    );
  }
  const base = options.fetch ?? globalThis.fetch;
  const prefixes = Object.values(REDIACC_AI_BASE_URLS).map((base) => `${base}/`);
  return async (input, init) => {
    const url = requestUrl(input);
    if (!prefixes.some((prefix) => url.startsWith(prefix))) {
      throw new TypeError(`the Rediacc AI fetch only reaches ${prefixes.join(' and ')}`);
    }
    const headers = new Headers(init?.headers);
    headers.delete('authorization');
    headers.delete('x-api-key');
    headers.set(AI_USER_HEADER, options.userId);
    headers.set(AI_CONVERSATION_HEADER, options.conversationId);
    const response = await base(url, { ...init, headers, redirect: 'error' });
    const refusal = await refusalOf(url, response);
    if (refusal) throw refusal;
    return response;
  };
}

/** `blocks` (tools, system blocks or message content) with each cache marker at five minutes, the provider's default. */
function withShortCache(blocks: unknown): unknown {
  if (!Array.isArray(blocks)) return blocks;
  return blocks.map((block: object) =>
    'cache_control' in block ? { ...block, cache_control: { type: 'ephemeral' } } : block
  );
}

/**
 * The body of a Messages call as the tier sells it. The SDK is given Anthropic's own model id, by which
 * it knows what the model takes, and the wire carries the id of the price row. The loop marks its tools
 * and system prompt for an hour, which costs twice a fresh token to write where the price row sells the
 * five-minute write; the calls of one question follow each other well within five minutes.
 */
function soldBody(body: string, model: string): string {
  const parsed = JSON.parse(body) as {
    tools?: unknown;
    system?: unknown;
    messages: { content: unknown }[];
  };
  return JSON.stringify({
    ...parsed,
    model,
    ...(parsed.tools === undefined ? {} : { tools: withShortCache(parsed.tools) }),
    ...(parsed.system === undefined ? {} : { system: withShortCache(parsed.system) }),
    messages: parsed.messages.map((m) => ({ ...m, content: withShortCache(m.content) })),
  });
}

/** The AI SDK model of a Rediacc tier profile. */
export function createRediaccModel(
  profile: Profile,
  options: RediaccModelOptions
): Exclude<LanguageModel, string> {
  if (!isRediaccProfile(profile)) {
    throw new TypeError('createRediaccModel takes a profile built by the Rediacc tier');
  }
  const fetch = rediaccFetch(options);
  if (profile.format === 'anthropic-messages') {
    return createAnthropic({
      baseURL: profile.baseURL,
      // Keeps the SDK off ANTHROPIC_API_KEY; rediaccFetch removes the header it lands in.
      apiKey: 'rediacc-tier',
      fetch: (input, init) =>
        fetch(input, {
          ...init,
          ...(typeof init?.body === 'string' ? { body: soldBody(init.body, profile.model) } : {}),
        }),
    })(anthropicModelId(profile.model));
  }
  return createOpenAICompatible({
    name: 'rediacc',
    baseURL: profile.baseURL,
    includeUsage: true,
    fetch,
    transformRequestBody: withoutNullContent,
  }).chatModel(profile.model);
}
