/**
 * Live model listing of a customer AI profile: the provider's own catalogue, asked with the key the
 * profile holds, so the settings page can offer current model ids without a hand-kept list.
 *
 * An Anthropic Messages profile asks `GET <baseURL>/models` (Anthropic's `GET /v1/models`), paging
 * with `after_id` while `has_more` holds; an OpenAI-compatible profile asks `GET <baseURL>/models`
 * once. The effort levels a model accepts come from the listing itself: Anthropic's
 * `capabilities.effort.<level>.supported`, DeepSeek's `effort.supported_levels`; OpenAI's listing
 * returns ids only, so a small curated overlay names its reasoning models. A model the provider
 * reports nothing for offers no effort. Every request goes through the profile's guarded fetch (provider.ts): the D5 base URL
 * guard, the profile's auth header and no redirects. A refusal carries the provider's HTTP status
 * and error message, with the key and every header value cut out, and the key never appears in a
 * result.
 */
import {
  EFFORT_LEVELS,
  type EffortLevel,
  isRediaccProfile,
  type ModelEntry,
  type ModelListResult,
  type Profile,
  validateProfile,
} from '@rediacc/shared/ai';
import { WK_OPENAI_API_BASE } from '@rediacc/shared/config/well-known.generated';
import { guardedFetch, ProviderProfileError } from './provider.js';
import { withoutUrlSecrets } from './url-secrets.js';

type FetchFunction = typeof globalThis.fetch;

/** The Anthropic API version the listing asks for: the current one, whose model objects carry `capabilities`. */
export const ANTHROPIC_VERSION = '2026-10-21';

/**
 * OpenAI's reasoning models and the `reasoning_effort` levels they take. OpenAI's `GET /v1/models`
 * returns ids only, so this short list is the one hand-kept source; a model id that starts with a
 * listed family takes its levels.
 */
const OPENAI_REASONING_EFFORT: readonly [string, readonly EffortLevel[]][] = [
  ['gpt-5', ['low', 'medium', 'high']],
  ['o4-mini', ['low', 'medium', 'high']],
  ['o3', ['low', 'medium', 'high']],
];

/** Models per Anthropic page (the endpoint's maximum is 1000). */
const ANTHROPIC_PAGE_LIMIT = 1000;

/** Pages followed before the listing stops; a provider that never ends its pages is cut here. */
const MAX_PAGES = 10;

/** Longest provider message a refusal carries. */
const MAX_MESSAGE_LENGTH = 500;

export interface ListModelsOptions {
  /** The fetch the guarded requests go out through; `globalThis.fetch` when omitted. */
  fetch?: FetchFunction;
  abortSignal?: AbortSignal;
}

interface ProviderModel {
  id?: unknown;
  display_name?: unknown;
  name?: unknown;
  created_at?: unknown;
  created?: unknown;
  lifecycle?: unknown;
  capabilities?: unknown;
  effort?: unknown;
  max_input_tokens?: unknown;
  meta?: unknown;
}

interface ProviderPage {
  data?: unknown;
  has_more?: unknown;
  last_id?: unknown;
}

/** A message with every secret of the profile replaced, cut to a readable length. */
function redacted(message: string, profile: Profile): string {
  const secrets = [profile.key, ...Object.values(profile.headers ?? {})].filter(
    (value): value is string => typeof value === 'string' && value.length > 0
  );
  let out = withoutUrlSecrets(message);
  for (const secret of secrets) out = out.split(secret).join('[redacted]');
  return out.length > MAX_MESSAGE_LENGTH ? `${out.slice(0, MAX_MESSAGE_LENGTH)}...` : out;
}

/** The error message of a parsed provider error body, when it carries one. */
function bodyMessage(body: { error?: unknown; message?: unknown }): string | undefined {
  const { error } = body;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const nested = (error as { message?: unknown }).message;
    if (typeof nested === 'string') return nested;
  }
  return typeof body.message === 'string' ? body.message : undefined;
}

/** The error message of a provider answer: Anthropic's and OpenAI's `error.message`, else the text. */
function providerMessage(status: number, text: string): string {
  let parsed: string | undefined;
  try {
    parsed = bodyMessage(JSON.parse(text) as { error?: unknown; message?: unknown });
  } catch {
    // Not JSON: the text itself is the message.
  }
  return parsed ?? (text.trim() || `HTTP ${status}`);
}

/** The first string among `values`. */
function firstString(...values: unknown[]): string | undefined {
  return values.find((value): value is string => typeof value === 'string');
}

/** Release time of a provider model: Anthropic's RFC 3339 `created_at`, or OpenAI's Unix-second `created`. */
function createdAtOf(raw: ProviderModel): string | undefined {
  if (typeof raw.created_at === 'string' && !Number.isNaN(Date.parse(raw.created_at))) {
    return raw.created_at;
  }
  if (typeof raw.created === 'number' && Number.isFinite(raw.created)) {
    return new Date(raw.created * 1000).toISOString();
  }
  return undefined;
}

const isLevel = (value: unknown): value is EffortLevel =>
  typeof value === 'string' && (EFFORT_LEVELS as readonly string[]).includes(value);

/** Anthropic's `capabilities.effort`: each level an object whose `supported` says whether the model takes it. */
function anthropicEffort(capabilities: unknown): EffortLevel[] {
  const effort = (capabilities as { effort?: unknown } | null)?.effort;
  if (!effort || typeof effort !== 'object') return [];
  const levels = effort as Record<string, unknown>;
  return EFFORT_LEVELS.filter(
    (level) => (levels[level] as { supported?: unknown } | undefined)?.supported === true
  );
}

/** DeepSeek's `effort.supported_levels`. */
function listedEffort(effort: unknown): EffortLevel[] {
  const levels = (effort as { supported_levels?: unknown } | null)?.supported_levels;
  return Array.isArray(levels) ? EFFORT_LEVELS.filter((level) => levels.includes(level)) : [];
}

/** The curated OpenAI overlay's levels of `id`, or none. */
function overlayEffort(id: string): EffortLevel[] {
  const family = OPENAI_REASONING_EFFORT.find(
    ([prefix]) => id === prefix || id.startsWith(`${prefix}-`)
  );
  return family ? [...family[1]] : [];
}

/** The effort levels the provider reports for one model; the overlay only for OpenAI itself. */
export function effortOf(raw: ProviderModel, openaiOverlay: boolean): EffortLevel[] {
  const reported = [...anthropicEffort(raw.capabilities), ...listedEffort(raw.effort)].filter(
    isLevel
  );
  if (reported.length > 0) return EFFORT_LEVELS.filter((level) => reported.includes(level));
  return openaiOverlay && typeof raw.id === 'string' ? overlayEffort(raw.id) : [];
}

/** A positive integer token count, or undefined. */
const tokenCount = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;

/** The context window a listing reports: Anthropic's `max_input_tokens`, else llama.cpp's `meta.n_ctx`. */
function contextTokensOf(raw: ProviderModel): number | undefined {
  const meta = raw.meta && typeof raw.meta === 'object' ? (raw.meta as { n_ctx?: unknown }) : null;
  return tokenCount(raw.max_input_tokens) ?? tokenCount(meta?.n_ctx);
}

/** One provider model as an entry, or null when it names no id. */
function entryOf(raw: ProviderModel, openaiOverlay: boolean): ModelEntry | null {
  if (typeof raw.id !== 'string' || raw.id === '') return null;
  const displayName = firstString(raw.display_name, raw.name);
  const createdAt = createdAtOf(raw);
  const effort = effortOf(raw, openaiOverlay);
  const contextTokens = contextTokensOf(raw);
  return {
    id: raw.id,
    ...(displayName && displayName !== raw.id ? { displayName } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(raw.lifecycle === 'deprecated' ? { deprecated: true } : {}),
    ...(effort.length > 0 ? { effort } : {}),
    ...(contextTokens ? { contextTokens } : {}),
  };
}

/** Whether a profile is OpenAI's own API, the one endpoint the curated overlay speaks for. */
function isOpenAi(profile: Profile): boolean {
  return new URL(profile.baseURL).hostname === new URL(WK_OPENAI_API_BASE).hostname;
}

/** The `<baseURL>/models` URL of a page. */
function pageUrl(profile: Profile, afterId: string | undefined): string {
  const url = new URL(`${profile.baseURL.replace(/\/+$/, '')}/models`);
  if (profile.format === 'anthropic-messages') {
    url.searchParams.set('limit', String(ANTHROPIC_PAGE_LIMIT));
    if (afterId) url.searchParams.set('after_id', afterId);
  }
  return url.href;
}

type Failure = Extract<ModelListResult, { ok: false }>;

/** One page's entries and the cursor of the next page, if the provider says there is one. */
interface Page {
  models: ModelEntry[];
  next?: string;
}

/** A provider's page body as entries, or the failure an unreadable body answers. */
function parsePage(text: string, status: number, openaiOverlay: boolean): Page | Failure {
  let body: ProviderPage;
  try {
    body = JSON.parse(text) as ProviderPage;
  } catch {
    return {
      ok: false,
      reason: 'provider-error',
      status,
      message: 'The provider answered its model list with something other than JSON',
    };
  }
  if (!body || typeof body !== 'object' || !Array.isArray(body.data)) {
    return {
      ok: false,
      reason: 'provider-error',
      status,
      message: 'The provider answered its model list without a data array',
    };
  }
  const models = (body.data as unknown[])
    .map((raw) =>
      raw && typeof raw === 'object' ? entryOf(raw as ProviderModel, openaiOverlay) : null
    )
    .filter((entry): entry is ModelEntry => entry !== null);
  const next =
    body.has_more === true && typeof body.last_id === 'string' ? body.last_id : undefined;
  return next ? { models, next } : { models };
}

/** Ask for one page through the guarded fetch; a refusal or transport error answers as a failure. */
async function fetchPage(
  fetch: FetchFunction,
  profile: Profile,
  afterId: string | undefined,
  init: RequestInit
): Promise<Page | Failure> {
  let response: Response;
  try {
    response = await fetch(pageUrl(profile, afterId), init);
  } catch (error) {
    if (error instanceof ProviderProfileError) {
      return { ok: false, reason: 'profile-refused', message: error.message };
    }
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: 'provider-error', message: redacted(detail, profile) };
  }
  let text: string;
  try {
    text = await response.text();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, reason: 'provider-error', message: redacted(detail, profile) };
  }
  if (!response.ok) {
    return {
      ok: false,
      reason: 'provider-error',
      status: response.status,
      message: redacted(providerMessage(response.status, text), profile),
    };
  }
  return parsePage(text, response.status, isOpenAi(profile));
}

/** The checked profile and its guarded fetch, or the refusal of a profile that fails its check. */
function prepare(
  profile: Profile,
  base: FetchFunction | undefined
): { profile: Profile; fetch: FetchFunction } | Failure {
  const checked = validateProfile(profile);
  if (!checked.ok) {
    const refused = new ProviderProfileError(checked.issues);
    return { ok: false, reason: 'profile-refused', message: refused.message };
  }
  try {
    return { profile: checked.profile, fetch: guardedFetch(checked.profile, base) };
  } catch (error) {
    if (error instanceof ProviderProfileError) {
      return { ok: false, reason: 'profile-refused', message: error.message };
    }
    throw error;
  }
}

/**
 * The live model list of `profile`. Never throws for a provider or profile problem: a refused
 * profile, a provider error and a Rediacc tier profile (whose models are Rediacc's to choose) each
 * answer `ok: false` with the reason. Only an Anthropic listing follows its pages.
 */
export async function listProviderModels(
  profile: Profile,
  options: ListModelsOptions = {}
): Promise<ModelListResult> {
  if (isRediaccProfile(profile)) {
    return { ok: false, reason: 'unsupported', message: 'A Rediacc tier profile lists no models' };
  }
  const prepared = prepare(profile, options.fetch);
  if ('ok' in prepared) return prepared;
  const anthropic = prepared.profile.format === 'anthropic-messages';
  const init: RequestInit = {
    method: 'GET',
    headers: {
      accept: 'application/json',
      ...(anthropic ? { 'anthropic-version': ANTHROPIC_VERSION } : {}),
    },
    ...(options.abortSignal ? { signal: options.abortSignal } : {}),
  };

  const models: ModelEntry[] = [];
  let afterId: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const answer = await fetchPage(prepared.fetch, prepared.profile, afterId, init);
    if ('ok' in answer) return answer;
    models.push(...answer.models);
    if (!anthropic || !answer.next || answer.next === afterId) break;
    afterId = answer.next;
  }
  return { ok: true, models };
}
