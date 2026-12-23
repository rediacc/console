/**
 * Model catalogue of an AI provider profile: the built-in fallback list and the shapes of a live
 * listing.
 *
 * The provider's own models endpoint is the live source (Anthropic `GET /v1/models`, an
 * OpenAI-compatible `GET <baseURL>/models`). The executor calls it with the key the profile holds
 * (packages/cli/src/services/ai/models.ts) and answers a `ModelListResult`; the settings page
 * merges that list with the fallback below, so the model field offers the Claude family or the
 * preset's suggested model when the listing is unavailable (nothing for an OpenAI-compatible
 * profile, or any preset-owned endpoint such as DeepSeek's Anthropic-format one, without a
 * suggested model). The model stays free text either way.
 */
import { WK_CLAUDE_HAIKU_MODEL } from '../config/well-known.generated.js';
import type { EffortLevel, ProfileFormat } from './profile.js';

/** One model a profile may name. */
export interface ModelEntry {
  id: string;
  /** The provider's human-readable name, when it gives one. */
  displayName?: string;
  /** Release time as an RFC 3339 string, when the provider gives one. */
  createdAt?: string;
  /** The provider marks the model deprecated: still callable, headed for retirement. */
  deprecated?: boolean;
  /** The effort levels the provider reports the model accepts; absent: the provider reports none, so no effort is offered. */
  effort?: EffortLevel[];
  /** The model's context window in tokens (Anthropic `max_input_tokens`, llama.cpp `meta.n_ctx`); absent: the provider reports none. */
  contextTokens?: number;
}

/** Why a live listing gave no list. */
export type ModelListFailureReason = 'profile-refused' | 'provider-error' | 'unsupported';

export type ModelListResult =
  | {
      ok: true;
      models: ModelEntry[];
      /** The model the listed profile names, so a chat can find its effort levels in the list. */
      profileModel?: string;
      /** The effort the listed profile names as its default. */
      profileEffort?: EffortLevel;
    }
  | {
      ok: false;
      reason: ModelListFailureReason;
      message: string;
      /** The provider's HTTP status, on a provider error that carried one. */
      status?: number;
    };

/**
 * The current Claude family, the most capable line first and each line newest first; the fallback of
 * an Anthropic Messages profile. Opus 5.5 stays beside Opus 5.6, which Anthropic refuses with a 400
 * for an organization under zero data retention that it has not approved for the model.
 */
export const CLAUDE_MODELS: readonly ModelEntry[] = [
  { id: 'claude-fable-5-2', displayName: 'Claude Fable 5.2' },
  { id: 'claude-opus-5-6', displayName: 'Claude Opus 5.6' },
  { id: 'claude-opus-5-5', displayName: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-6', displayName: 'Claude Sonnet 5.6' },
  { id: 'claude-sonnet-5-5', displayName: 'Claude Sonnet 5.5' },
  { id: WK_CLAUDE_HAIKU_MODEL, displayName: 'Claude Haiku 5.5' },
];

/** The model an Anthropic profile starts with. */
export const DEFAULT_CLAUDE_MODEL = 'claude-sonnet-5-6';

/**
 * The built-in list for a profile: the Claude family for the Anthropic preset or an Anthropic
 * Messages endpoint no other preset owns, else the preset's suggested model alone (when one is
 * given). A preset that owns its endpoint (DeepSeek's Anthropic-format one) never offers the
 * Claude family, with or without a suggested model.
 */
export function fallbackModels(input: {
  preset?: string;
  format: ProfileFormat;
  suggestedModel?: string;
}): ModelEntry[] {
  // A preset's own endpoint (DeepSeek's Anthropic-format one) offers its suggested model, never the Claude family.
  const ownEndpoint =
    input.preset !== undefined && input.preset !== 'anthropic' && input.preset !== 'custom';
  if (ownEndpoint) return input.suggestedModel ? [{ id: input.suggestedModel }] : [];
  if (input.preset === 'anthropic' || input.format === 'anthropic-messages') {
    return CLAUDE_MODELS.map((model) => ({ ...model }));
  }
  return input.suggestedModel ? [{ id: input.suggestedModel }] : [];
}

/** Release time in milliseconds, or -Infinity for a model without one (sorted last). */
function releasedAt(model: ModelEntry): number {
  const ms = model.createdAt ? Date.parse(model.createdAt) : Number.NaN;
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms;
}

/**
 * The list the model field offers: live models first, newest first (a stable sort, so a provider's
 * own order holds among equal or missing dates), then every fallback model the live list lacks,
 * each id once.
 */
export function mergeModelLists(
  live: readonly ModelEntry[],
  fallback: readonly ModelEntry[]
): { model: ModelEntry; source: 'live' | 'fallback' }[] {
  const seen = new Set<string>();
  const out: { model: ModelEntry; source: 'live' | 'fallback' }[] = [];
  const sorted = live
    .map((model, index) => ({ model, index }))
    .sort((a, b) => releasedAt(b.model) - releasedAt(a.model) || a.index - b.index);
  for (const { model } of sorted) {
    if (seen.has(model.id)) continue;
    seen.add(model.id);
    out.push({ model, source: 'live' });
  }
  for (const model of fallback) {
    if (seen.has(model.id)) continue;
    seen.add(model.id);
    out.push({ model, source: 'fallback' });
  }
  return out;
}
