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
 * A `local` profile (an on-prem server's own AI service, Design E of agent/plans/PLAN-sma-onprem-ai.md)
 * may be http and private, so it takes its own check, at build and on every call: only the on-prem
 * executor daemon admits it, and only for an exact origin its server admin listed in
 * {@link LOCAL_ORIGINS_ENV}. A caller that passes no {@link LocalEndpoint} gets the container's answer,
 * a refusal. Its host name is resolved once, at the first connect, and every request of the model
 * goes to that pinned address over node:http(s), so a later DNS answer cannot move the key elsewhere.
 *
 * Every model this module builds is wrapped with the second net (PLAN-sma-secrets Design 3): an
 * exact-value pass of the session's secret redactor over the whole outgoing prompt, with the value
 * list as it stands at send time, so a path that bypassed the fence, or a value learned after a
 * result was fenced, still never reaches the provider. Each value it masks counts as
 * {@link SECRET_REDACTED_LATE}.
 */
import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request as httpRequest, type IncomingHttpHeaders } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { isIP, type LookupFunction } from 'node:net';
import { Readable } from 'node:stream';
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
import {
  LOCAL_PRESET_ID,
  type LocalEndpointPolicy,
  localAddressRefusal,
  parseLocalOrigins,
  validateLocalBaseUrl,
} from '@rediacc/shared/ai/base-url';
import { type LanguageModel, type LanguageModelMiddleware, wrapLanguageModel } from 'ai';
import type { RedactedText } from '../redact/redactor.js';
import { withoutNullContent } from './openai-body.js';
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
  /**
   * The executor's rules for a `local` profile; {@link NO_LOCAL_ENDPOINT} when absent, so only a
   * caller that names the daemon's own policy reaches a local endpoint. A local profile's requests
   * go out over the pinned transport, never through `fetch`.
   */
  local?: LocalEndpoint;
}

/** A host name's address, as the executor connects to it. */
export type HostResolver = (hostname: string) => Promise<{ address: string; family: 4 | 6 }>;

/** The local endpoint rules a model is built under, and how its host name is resolved. */
export interface LocalEndpoint extends LocalEndpointPolicy {
  /** `dns.lookup` when absent; tests pass one. */
  resolve?: HostResolver;
}

/** The environment variable a daemon's server admin lists the local AI origins in (Design E, L2e). */
export const LOCAL_ORIGINS_ENV = 'REDIACC_AI_LOCAL_ORIGINS';

/** The rules of an executor that admits no local endpoint: the container's, and any caller's that names none. */
export const NO_LOCAL_ENDPOINT: LocalEndpointPolicy = {
  placement: 'container',
  allowedOrigins: [],
};

/**
 * The local endpoint rules of an executor placement: a daemon admits the origins its admin listed in
 * {@link LOCAL_ORIGINS_ENV} (`listed`), a container admits none whatever its environment says. An
 * entry that is not a bare http or https origin is refused here, before the executor serves.
 */
export function localEndpointPolicyOf(
  mode: 'daemon' | 'container',
  listed: string | undefined = process.env.REDIACC_AI_LOCAL_ORIGINS
): LocalEndpointPolicy {
  if (mode !== 'daemon') return NO_LOCAL_ENDPOINT;
  const { origins, invalid } = parseLocalOrigins(listed);
  if (invalid.length > 0) {
    throw new Error(
      `${LOCAL_ORIGINS_ENV} lists entries that are not a bare http or https origin (scheme, host and port): ${invalid.join(', ')}`
    );
  }
  return { placement: 'daemon', allowedOrigins: origins };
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

/** Why the call-time guard refuses `url`, or null when it may go out; a local profile's under `local`. */
function refusalOf(
  url: string,
  prefix: string,
  local: LocalEndpointPolicy | undefined
): ProviderProfileError | null {
  const check = local ? validateLocalBaseUrl(url, local) : validateBaseUrl(url);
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
 * auth headers replaced by the profile's, and redirects refused. A `local`
 * profile is checked under `local` instead and sent over the pinned transport.
 */
export function guardedFetch(
  profile: Profile,
  base: FetchFunction = globalThis.fetch,
  local: LocalEndpoint = NO_LOCAL_ENDPOINT
): FetchFunction {
  const headers = profileHeaders(profile);
  const prefix = asPrefix(new URL(profile.baseURL).href);
  const isLocal = profile.preset === LOCAL_PRESET_ID;
  const send = isLocal ? pinnedFetch(new URL(profile.baseURL).hostname, local.resolve) : base;
  return async (input, init) => {
    const url = requestUrl(input);
    const refusal = refusalOf(url, prefix, isLocal ? local : undefined);
    if (refusal) throw refusal;
    return await send(url, {
      ...init,
      headers: outgoingHeaders(init, headers),
      redirect: 'error',
    });
  };
}

/** The address a local endpoint's requests connect to. */
interface Pin {
  address: string;
  family: 4 | 6;
}

const lookupHost: HostResolver = async (hostname) => {
  const answer = await lookup(hostname, { verbatim: true });
  return { address: answer.address, family: answer.family === 6 ? 6 : 4 };
};

/** The address `hostname` (as `URL.hostname` writes it) connects to: a literal as it is, a name resolved. */
async function pinOf(hostname: string, resolve: HostResolver): Promise<Pin> {
  const literal = hostname.startsWith('[') ? hostname.slice(1, -1) : hostname;
  const family = isIP(literal);
  const pin = family === 0 ? await resolve(literal) : { address: literal, family: family as 4 | 6 };
  const refusal = localAddressRefusal(pin.address);
  if (refusal) {
    throw new ProviderProfileError([
      {
        path: '/baseURL',
        message: `${hostname} resolves to ${pin.address}, a ${refusal} address a local endpoint never uses`,
        refusal,
      },
    ]);
  }
  return pin;
}

/**
 * The transport of a local profile: its host name resolved once, at the first connect, and every
 * request sent to that address. A failed resolution is not kept, so the next request resolves again.
 */
function pinnedFetch(hostname: string, resolve: HostResolver = lookupHost): FetchFunction {
  let pinned: Promise<Pin> | undefined;
  return async (input, init) => {
    pinned ??= pinOf(hostname, resolve).catch((error: unknown) => {
      pinned = undefined;
      throw error;
    });
    return await sendPinned(new URL(requestUrl(input)), init, await pinned);
  };
}

/** Statuses whose answer carries no body, which `Response` refuses one for. */
const NULL_BODY_STATUSES = new Set([101, 204, 205, 304]);

/** The bytes of a request body the SDKs send: JSON text, or bytes. */
function bodyBytes(body: RequestInit['body']): Buffer | undefined {
  if (body === undefined || body === null) return undefined;
  if (typeof body === 'string') return Buffer.from(body, 'utf8');
  if (body instanceof ArrayBuffer) return Buffer.from(body);
  if (ArrayBuffer.isView(body)) return Buffer.from(body.buffer, body.byteOffset, body.byteLength);
  throw new TypeError('a local AI endpoint takes a text or byte request body');
}

/** The headers of an answer as a `Headers`, repeated fields kept. */
function answerHeaders(raw: IncomingHttpHeaders): Headers {
  const headers = new Headers();
  for (const [name, value] of Object.entries(raw)) {
    if (value === undefined) continue;
    for (const one of Array.isArray(value) ? value : [value]) headers.append(name, one);
  }
  return headers;
}

/**
 * One request to a local endpoint, connected to the pinned address: the URL keeps its host name, so
 * the Host header and an https certificate check name it, while the socket goes to `pin`. A redirect
 * is refused, and the answer is asked uncompressed, since node:http does not decode it.
 */
function sendPinned(url: URL, init: RequestInit | undefined, pin: Pin): Promise<Response> {
  const body = bodyBytes(init?.body);
  const headers = Object.fromEntries(new Headers(init?.headers));
  headers['accept-encoding'] = 'identity';
  if (body) headers['content-length'] = String(body.byteLength);
  const connectTo: LookupFunction = (_hostname, options, callback) => {
    if (options.all) callback(null, [pin]);
    else callback(null, pin.address, pin.family);
  };
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest;
  return new Promise<Response>((resolve, reject) => {
    const request = send(
      url,
      {
        ...(init?.method ? { method: init.method } : {}),
        headers,
        lookup: connectTo,
        ...(init?.signal ? { signal: init.signal } : {}),
      },
      (answer) => {
        const status = answer.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          answer.resume();
          reject(new TypeError(`the local AI endpoint answered a redirect (${status}), refused`));
          return;
        }
        const stream = NULL_BODY_STATUSES.has(status)
          ? null
          : (Readable.toWeb(answer) as unknown as ReadableStream<Uint8Array>);
        resolve(
          new Response(stream, {
            status,
            statusText: answer.statusMessage ?? '',
            headers: answerHeaders(answer.headers),
          })
        );
      }
    );
    request.on('error', reject);
    request.end(body);
  });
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
 * The output cap of a call that needs a short answer (a judge verdict, the connection test). Claude 5
 * models think on every call and the thinking counts toward the cap: a verdict measured 58 to 259
 * tokens on Opus 5.6 and Sonnet 5.6 (2026-12-22), so this leaves room. It is a limit, not a cost.
 */
export const SHORT_ANSWER_MAX_OUTPUT_TOKENS = 2048;

/** The Claude generation that thinks unless asked for less, and takes `output_config.effort`. */
const CLAUDE_5_MODEL = /^claude-(?:fable|mythos|opus|sonnet|haiku)-5(?:-|$)/;

/** Whether `model` thinks on every call, so that a small output cap can end it before its first word. */
export function thinksByDefault(model: LanguageModel): boolean {
  return (
    typeof model !== 'string' &&
    isAnthropicMessagesModel(model) &&
    CLAUDE_5_MODEL.test(model.modelId)
  );
}

/**
 * The provider options of a call that needs a short answer: low effort on a Claude 5 model, and
 * nothing on any other, since an endpoint or model without effort levels refuses the field.
 */
export function shortAnswerOptions(model: LanguageModel): { providerOptions?: never } {
  if (!thinksByDefault(model)) return {};
  return { providerOptions: effortProviderOptions(model, 'low') as never };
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
  const local = options.local ?? NO_LOCAL_ENDPOINT;
  const checked = validateProfile(profile, { local });
  if (!checked.ok) throw new ProviderProfileError(checked.issues);
  const valid = checked.profile;
  const fetch = guardedFetch(valid, options.fetch, local);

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
    transformRequestBody: withoutNullContent,
  }).chatModel(valid.model);
}
