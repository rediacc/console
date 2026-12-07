/**
 * Provider adapter (AP5 of PLAN-console-ai-providers): a customer AI profile
 * becomes an AI SDK language model.
 *
 * `anthropic-messages` profiles run on `@ai-sdk/anthropic`, `openai-chat`
 * profiles on `@ai-sdk/openai-compatible`, both aimed at the profile's
 * `baseURL`. The headers of every request are this module's alone: the auth
 * header the profile's `authScheme` names (`x-api-key: <key>` or
 * `Authorization: Bearer <key>`) plus the profile's own `headers`. Whatever the
 * SDK set for auth is removed first, so the Anthropic SDK's fallback to the
 * `ANTHROPIC_API_KEY` environment variable can never send the executor's key on
 * a `byokOnly` profile that carries none.
 *
 * The D5 base URL guard runs twice for a customer profile: on the profile when the model is built
 * (`validateProfile`), and on every request URL at call time, which must also
 * stay under the profile's `baseURL`. A Rediacc tier profile skips the build-time check (its
 * `ai.internal` host would fail it) and has only the call-time prefix check of rediacc-provider.ts.
 * Redirects are refused, so a provider answer cannot forward the key to another host.
 *
 * Every model this module builds is wrapped with the second net (PLAN-sma-secrets Design 3): an
 * exact-value pass of the session's secret redactor over the whole outgoing prompt, with the value
 * list as it stands at send time, so a path that bypassed the fence, or a value learned after a
 * result was fenced, still never reaches the provider. Each value it masks counts as
 * {@link SECRET_REDACTED_LATE}.
 */
import { createHash } from 'node:crypto';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import {
  type EffortLevel,
  isRediaccProfile,
  type Profile,
  type ProfileIssue,
  validateBaseUrl,
  validateProfile,
} from '@rediacc/shared/ai';
import { type LanguageModel, type LanguageModelMiddleware, wrapLanguageModel } from 'ai';
import type { RedactedText } from '../redact/redactor.js';
import { createRediaccModel } from './rediacc-provider.js';

type FetchFunction = typeof globalThis.fetch;

/** A profile the adapter refuses to build, or a request the call-time guard refuses to send. */
export class ProviderProfileError extends Error {
  readonly issues: ProfileIssue[];

  constructor(issues: ProfileIssue[]) {
    super(`AI provider profile refused: ${issues.map((i) => `${i.path} ${i.message}`).join('; ')}`);
    this.name = 'ProviderProfileError';
    this.issues = issues;
  }
}

/**
 * What the second net needs of the session's redactor: the exact-value pass over its value list as
 * it stands at the call (serve/ai-redactor.ts `redactKnown`).
 */
export interface PromptSecretNet {
  redactKnown(text: string): RedactedText;
}

export interface ProviderModelOptions {
  /**
   * The session's secret redactor, whose known values the second net masks in every outgoing
   * prompt. Required, so a builder that forgets it fails to compile.
   */
  secretNet: PromptSecretNet;
  /**
   * The fetch the guarded requests go out through; `globalThis.fetch` when
   * omitted. Tests pass one that reaches a local mock server, after the guard
   * has checked the profile's real URL.
   */
  fetch?: FetchFunction;
  /**
   * Who a Rediacc tier call is for (`rediacc:standard` and `rediacc:premium` profiles): the ledger's
   * per-user and per-conversation caps key on these. Required to build a profile of that tier.
   */
  rediacc?: { userId: string; conversationId: string };
}

/** The provider name the OpenAI-compatible SDK reports when a profile names no preset. */
const OPENAI_COMPATIBLE_PROVIDER_NAME = 'openai-compatible';

/**
 * Placeholder handed to the Anthropic SDK so it never reads `ANTHROPIC_API_KEY`
 * from the environment. The guarded fetch strips the header it lands in before
 * any request leaves.
 */
const SDK_KEY_PLACEHOLDER = 'rediacc-profile-auth';

const AUTH_HEADER_NAMES = ['x-api-key', 'authorization'] as const;

/** The auth header of a profile: none on a `byokOnly` profile without a key. */
function authHeaders(profile: Profile): Record<string, string> {
  if (profile.key === undefined) return {};
  return profile.authScheme === 'x-api-key'
    ? { 'x-api-key': profile.key }
    : { authorization: `Bearer ${profile.key}` };
}

/** Every header a request of this profile carries, refusing a profile header that collides with its auth header. */
function profileHeaders(profile: Profile): Record<string, string> {
  const auth = authHeaders(profile);
  const extra = profile.headers ?? {};
  const authNames = new Set(Object.keys(auth));
  const clash = Object.keys(extra).find((name) => authNames.has(name.toLowerCase()));
  if (clash !== undefined) {
    throw new ProviderProfileError([
      {
        path: `/headers/${clash}`,
        message: `header ${clash} collides with the ${profile.authScheme} auth header the key sets`,
      },
    ]);
  }
  return { ...auth, ...extra };
}

/** `base` with exactly one trailing slash, for the prefix check. */
function asPrefix(base: string): string {
  return base.endsWith('/') ? base : `${base}/`;
}

/**
 * The URL of a request. The SDKs call fetch with a URL and an init; a Request
 * object would carry its method and body where the guard does not forward
 * them, so it is refused rather than sent without them.
 */
function requestUrl(input: Parameters<FetchFunction>[0]): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.href;
  throw new TypeError('the guarded AI provider fetch takes a URL and an init, not a Request');
}

/** Why the call-time guard refuses `url`, or null when it may go out. */
function refusalOf(url: string, prefix: string): ProviderProfileError | null {
  const check = validateBaseUrl(url);
  if (!check.ok) {
    return new ProviderProfileError([
      { path: '/baseURL', message: check.message, refusal: check.reason },
    ]);
  }
  if (!check.url.href.startsWith(prefix)) {
    return new ProviderProfileError([
      {
        path: '/baseURL',
        message: `request URL ${check.url.origin} is outside the profile's baseURL`,
      },
    ]);
  }
  return null;
}

/** The request's headers with the SDK's auth headers replaced by the profile's. */
function outgoingHeaders(init: RequestInit | undefined, headers: Record<string, string>): Headers {
  const outgoing = new Headers(init?.headers);
  for (const name of AUTH_HEADER_NAMES) outgoing.delete(name);
  for (const [name, value] of Object.entries(headers)) outgoing.set(name, value);
  return outgoing;
}

/**
 * The fetch every SDK request of `profile` goes through: the call-time D5 guard
 * on the request URL, the request kept under the profile's base URL, the SDK's
 * auth headers replaced by the profile's, and redirects refused.
 */
export function guardedFetch(
  profile: Profile,
  base: FetchFunction = globalThis.fetch
): FetchFunction {
  const headers = profileHeaders(profile);
  const prefix = asPrefix(new URL(profile.baseURL).href);
  return async (input, init) => {
    const url = requestUrl(input);
    const refusal = refusalOf(url, prefix);
    if (refusal) throw refusal;
    return await base(url, {
      ...init,
      headers: outgoingHeaders(init, headers),
      redirect: 'error',
    });
  };
}

/**
 * The providerOptions namespace of a model: the part of its provider id before the first dot, in
 * the camelCase the OpenAI-compatible SDK asks for (a hyphenated key such as `openai-compatible` is
 * read too, but warns as deprecated on every call).
 */
function namespaceOf(model: LanguageModel): string {
  if (typeof model === 'string') return '';
  const raw = model.provider.split('.')[0]?.trim() ?? '';
  return raw.replace(/[_-]([a-z])/g, (match) => (match[1] ?? '').toUpperCase());
}

/** Whether a model speaks Anthropic Messages (an `anthropic-messages` profile), the one format that takes `cache_control`. */
export function isAnthropicMessagesModel(model: LanguageModel): boolean {
  return namespaceOf(model) === 'anthropic';
}

/** The provider options of one model that ask for `effort`, keyed by the namespace its SDK reads. */
export function effortProviderOptions(
  model: LanguageModel,
  effort: EffortLevel | undefined
): Record<string, Record<string, string>> | undefined {
  if (effort === undefined) return undefined;
  const namespace = namespaceOf(model);
  if (namespace === '') return undefined;
  // Anthropic sends `output_config.effort`; an OpenAI-compatible endpoint `reasoning_effort`.
  return namespace === 'anthropic'
    ? { anthropic: { effort } }
    : { [namespace]: { reasoningEffort: effort } };
}

/**
 * The cache marker of the stable prefix (the tool catalog and the system prompt): an hour, since
 * that prefix is the same on every step of every turn of every conversation on one profile.
 */
export const PREFIX_CACHE_CONTROL = { type: 'ephemeral', ttl: '1h' } as const;

/**
 * The top-level marker that caches the conversation up to its last block: five minutes, the gap
 * between the steps of one turn. Across turns the stored-result ledger rides the last user message
 * (loop.ts `withLedger`), so the previous turn's last user message loses it and its bytes change:
 * only what comes before that message, with the tools and the system prompt, can still be read from
 * the cache on the next turn. With the two prefix markers
 * a request carries three of the four breakpoints Anthropic admits, and the 1h ones come first as
 * Anthropic requires of mixed lifetimes.
 */
export const HISTORY_CACHE_CONTROL = { type: 'ephemeral' } as const;

/** The providerOptions that put {@link PREFIX_CACHE_CONTROL} on one tool or system message. */
export const PREFIX_CACHE_OPTIONS = { anthropic: { cacheControl: PREFIX_CACHE_CONTROL } };

/** The OpenAI preset's namespace, the one OpenAI-compatible endpoint documented to take `prompt_cache_key`. */
const PROMPT_CACHE_KEY_NAMESPACE = 'openai';

/** The prompt cache key of a conversation: a hash, so the provider never learns the conversation id. */
export function promptCacheKeyOf(conversationId: string): string {
  return createHash('sha256')
    .update(`rediacc-ai-cache:${conversationId}`)
    .digest('hex')
    .slice(0, 32);
}

type TurnProviderOptions = Record<string, Record<string, unknown>>;

/**
 * The provider options of one turn: its effort, and its prompt caching. An Anthropic Messages model
 * gets the top-level {@link HISTORY_CACHE_CONTROL}; the OpenAI preset gets `prompt_cache_key`, which
 * the OpenAI-compatible SDK forwards unchanged as an unknown key of its namespace, so the steps of one
 * conversation land on the same cache shard. Other OpenAI-compatible endpoints get no key, since one
 * that refuses an unknown field would refuse the turn.
 */
export function turnProviderOptions(
  model: LanguageModel,
  turn: { effort?: EffortLevel; cacheKey?: string }
): TurnProviderOptions | undefined {
  const options: TurnProviderOptions = {};
  for (const [namespace, values] of Object.entries(
    effortProviderOptions(model, turn.effort) ?? {}
  )) {
    options[namespace] = { ...values };
  }
  const namespace = namespaceOf(model);
  if (namespace === 'anthropic') {
    options.anthropic = { ...options.anthropic, cacheControl: HISTORY_CACHE_CONTROL };
  } else if (namespace === PROMPT_CACHE_KEY_NAMESPACE && turn.cacheKey) {
    options[namespace] = { ...options[namespace], prompt_cache_key: turn.cacheKey };
  }
  return Object.keys(options).length > 0 ? options : undefined;
}

/** The name of the second net's counter: one per known value it masked in an outgoing prompt. */
export const SECRET_REDACTED_LATE = 'secret_redacted_late';

/** The process's {@link SECRET_REDACTED_LATE} count; it holds a number, never a value. */
let redactedLate = 0;

/** How many known values the second net has masked in this process. */
export function secretNetCount(): number {
  return redactedLate;
}

type Hits = { count: number };
type Fields = Record<string, unknown>;

/**
 * `value` with every string of its arrays and plain objects passed through the exact-value pass,
 * counting the masked values; any other object (bytes, a URL) is left as it is. No key is exempt
 * here: the structural fields are exempt only at their schema positions, in {@link nettedPrompt}.
 */
function netted(value: unknown, net: PromptSecretNet, hits: Hits): unknown {
  if (typeof value === 'string') {
    const masked = net.redactKnown(value);
    hits.count += masked.spans.length;
    return masked.text;
  }
  if (Array.isArray(value)) return value.map((item) => netted(item, net, hits));
  if (!isFields(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [key, netted(inner, net, hits)])
  );
}

function isFields(value: unknown): value is Fields {
  return (
    value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype
  );
}

/** `fields` with each key in `kept` left as written and each key in `walk` sent to its walker. */
function nettedFields(
  fields: Fields,
  net: PromptSecretNet,
  hits: Hits,
  kept: ReadonlySet<string>,
  walk: Readonly<Record<string, (inner: unknown) => unknown>> = {}
): Fields {
  return Object.fromEntries(
    Object.entries(fields).map(([key, inner]) => {
      if (kept.has(key)) return [key, inner];
      const walker = walk[key];
      return [key, walker ? walker(inner) : netted(inner, net, hits)];
    })
  );
}

/**
 * Provider option keys holding opaque provider tokens a changed byte would break: the reasoning
 * signatures and redacted reasoning the Anthropic and Google models verify on the next turn.
 */
const OPAQUE_PROVIDER_OPTION_KEYS: ReadonlySet<string> = new Set([
  'signature',
  'redactedData',
  'thoughtSignature',
]);

/** A `providerOptions` record: every value netted except the opaque tokens of each namespace. */
function nettedProviderOptions(value: unknown, net: PromptSecretNet, hits: Hits): unknown {
  if (!isFields(value)) return netted(value, net, hits);
  return Object.fromEntries(
    Object.entries(value).map(([namespace, options]) => [
      namespace,
      isFields(options)
        ? nettedFields(options, net, hits, OPAQUE_PROVIDER_OPTION_KEYS)
        : netted(options, net, hits),
    ])
  );
}

/** File data: its `type`, its bytes and its provider reference stay; a text file is netted. */
function nettedFileData(value: unknown, net: PromptSecretNet, hits: Hits): unknown {
  if (!isFields(value)) return value;
  return nettedFields(value, net, hits, new Set(['type', 'data', 'url', 'reference']));
}

/** The structural fields of a part, kept wherever the part sits. */
const PART_KEPT: ReadonlySet<string> = new Set([
  'type',
  'toolCallId',
  'toolName',
  'approvalId',
  'approved',
  'providerExecuted',
  'kind',
  'mediaType',
]);

/** One part of a message or of a `content` tool output, by the AI SDK prompt schema. */
function nettedPart(part: unknown, net: PromptSecretNet, hits: Hits): unknown {
  if (!isFields(part)) return netted(part, net, hits);
  return nettedFields(part, net, hits, PART_KEPT, {
    providerOptions: (inner) => nettedProviderOptions(inner, net, hits),
    data: (inner) => nettedFileData(inner, net, hits),
    ...(part.type === 'tool-result'
      ? { output: (inner: unknown) => nettedToolOutput(inner, net, hits) }
      : {}),
  });
}

/** A tool result's output: its `type` stays, a `content` list is walked part by part. */
function nettedToolOutput(output: unknown, net: PromptSecretNet, hits: Hits): unknown {
  if (!isFields(output)) return netted(output, net, hits);
  return nettedFields(output, net, hits, new Set(['type']), {
    providerOptions: (inner) => nettedProviderOptions(inner, net, hits),
    ...(output.type === 'content' && Array.isArray(output.value)
      ? {
          value: (inner: unknown) =>
            (inner as unknown[]).map((item) => nettedPart(item, net, hits)),
        }
      : {}),
  });
}

/**
 * The outgoing prompt with every known value masked. The fields left as written are exactly the
 * structural ones at the positions the AI SDK prompt schema defines them: a message's `role`, a
 * part's `type`, the tool call id and name and the approval id the provider pairs calls by, a file's
 * media type and bytes, and the opaque reasoning tokens in provider options. The same key name
 * anywhere else (a tool's JSON output, a tool call's input, a user's text) is netted.
 */
export function nettedPrompt(prompt: unknown, net: PromptSecretNet, hits: Hits): unknown {
  if (!Array.isArray(prompt)) return netted(prompt, net, hits);
  return prompt.map((message: unknown) => {
    if (!isFields(message)) return netted(message, net, hits);
    return nettedFields(message, net, hits, new Set(['role']), {
      providerOptions: (inner) => nettedProviderOptions(inner, net, hits),
      content: (inner) =>
        Array.isArray(inner)
          ? inner.map((part: unknown) => nettedPart(part, net, hits))
          : netted(inner, net, hits),
    });
  });
}

/** The second net as AI SDK language-model middleware over the whole outgoing prompt. */
function secretNetMiddleware(net: PromptSecretNet): LanguageModelMiddleware {
  return {
    transformParams: ({ params }) => {
      const hits = { count: 0 };
      const prompt = nettedPrompt(params.prompt, net, hits) as typeof params.prompt;
      redactedLate += hits.count;
      return Promise.resolve({ ...params, prompt });
    },
  };
}

/**
 * Build the AI SDK model of `profile`, wrapped with the second net; a Rediacc tier profile goes to
 * rediacc-provider.ts, which skips the customer base URL guard its `ai.internal` host would fail.
 * Throws ProviderProfileError when the profile fails its shape check or the base URL guard, and a
 * TypeError when a Rediacc tier's user or conversation id is not 1-128 safe characters.
 */
export function createProviderModel(
  profile: Profile,
  options: ProviderModelOptions
): LanguageModel {
  return wrapLanguageModel({
    model: unwrappedModel(profile, options),
    middleware: secretNetMiddleware(options.secretNet),
  });
}

/** The model of `profile` before the second net wraps it. */
function unwrappedModel(
  profile: Profile,
  options: ProviderModelOptions
): Exclude<LanguageModel, string> {
  if (isRediaccProfile(profile)) {
    if (options.rediacc === undefined) {
      throw new ProviderProfileError([
        { path: '/preset', message: 'a Rediacc tier profile needs the user and conversation ids' },
      ]);
    }
    return createRediaccModel(profile, {
      ...options.rediacc,
      ...(options.fetch ? { fetch: options.fetch } : {}),
    });
  }
  const checked = validateProfile(profile);
  if (!checked.ok) throw new ProviderProfileError(checked.issues);
  const valid = checked.profile;
  const fetch = guardedFetch(valid, options.fetch);

  if (valid.format === 'anthropic-messages') {
    return createAnthropic({ baseURL: valid.baseURL, apiKey: SDK_KEY_PLACEHOLDER, fetch })(
      valid.model
    );
  }
  return createOpenAICompatible({
    name: valid.preset ?? OPENAI_COMPATIBLE_PROVIDER_NAME,
    baseURL: valid.baseURL,
    includeUsage: true,
    fetch,
  }).chatModel(valid.model);
}
