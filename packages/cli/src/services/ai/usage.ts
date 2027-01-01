/**
 * AI usage capture (operator ask 2026-11-30): the loop reports each model call it made (the model,
 * the input and output tokens the provider answered, the prompt cache reads and writes among the
 * input, the latency and whether the call failed), a turn folds them into one report, and the
 * executor posts that report with its issued token to the account server's `POST /console/ai/usage`, which keeps per-day sums and the newest
 * calls for the AI credits page. Customer-key profiles and the Rediacc tier are reported alike.
 *
 * A report never touches the chat: it is posted after the turn, without being awaited, retried
 * twice on a network failure, a 5xx or a 429, and a failure is only told to `onFailure`. No key,
 * header or base URL is ever part of it; the provider is the profile's preset, `rediacc` for the
 * tier, or else the base URL's host name alone.
 */

import { isRediaccProfile, type Profile } from '@rediacc/shared/ai';
import { deadlineFetch, describeFetchError } from '../serve/account-fetch.js';

/** Where the executor posts a turn's usage, relative to the account server. */
const AI_USAGE_PATH = '/account/api/v1/console/ai/usage';

/** Deliveries per report: the first attempt and two retries. */
export const AI_USAGE_ATTEMPTS = 3;

/** Calls one report carries at most; the account route refuses more. */
export const MAX_USAGE_CALLS = 50;

/** The pause before a retry, doubled each time. */
const RETRY_BASE_MS = 250;

/** One model call as the loop saw it. */
export interface AiModelCall {
  model: string;
  inputTokens: number;
  outputTokens: number;
  /** The input tokens read from the prompt cache, when the provider reported any; part of `inputTokens`. */
  cachedTokens?: number;
  /** The input tokens written to the prompt cache, when the provider reported any; part of `inputTokens`. */
  cacheWriteTokens?: number;
  latencyMs: number;
  outcome: 'ok' | 'error';
}

/** The body of `POST /console/ai/usage`, the on-behalf-of token aside. */
export interface AiUsageReport {
  conversationId: string;
  profile: string;
  provider: string;
  format: Profile['format'];
  calls: AiModelCall[];
}

/** Characters the account route admits in a name, the first one alphanumeric. */
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@-]*$/;

/** `value` as the account route admits it, or `fallback` when nothing of it is left. */
function safeName(value: string, max: number, fallback: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._:/@-]/g, '-').replace(/^[^A-Za-z0-9]+/, '');
  const cut = cleaned.slice(0, max);
  return NAME_RE.test(cut) ? cut : fallback;
}

/** The provider a profile's calls are counted under: never a key, a path or a query. */
export function providerOf(profile: Profile): string {
  if (isRediaccProfile(profile)) return 'rediacc';
  if (profile.preset) return safeName(profile.preset, 128, 'custom');
  try {
    return safeName(new URL(profile.baseURL).hostname, 128, 'custom');
  } catch {
    return 'custom';
  }
}

/** The calls of one turn, and the report they make. */
export interface TurnUsage {
  /** The loop's `onModelCall`. */
  take: (call: AiModelCall) => void;
  /** The turn's report, or undefined when no model call was made. */
  report: () => AiUsageReport | undefined;
}

/** Collect one turn's calls on the profile named `profileName`. */
export function turnUsage(
  profileName: string,
  profile: Profile,
  conversationId: string
): TurnUsage {
  const calls: AiModelCall[] = [];
  return {
    take: (call) => {
      if (calls.length < MAX_USAGE_CALLS) {
        calls.push({
          ...call,
          model: safeName(call.model, 128, safeName(profile.model, 128, 'unknown')),
        });
      }
    },
    report: () =>
      calls.length === 0
        ? undefined
        : {
            conversationId: safeName(conversationId, 128, 'unknown'),
            profile: safeName(profileName, 64, 'default'),
            provider: providerOf(profile),
            format: profile.format,
            calls: [...calls],
          },
  };
}

export interface AiUsageReporterOptions {
  accountUrl: string;
  executorToken: string;
  fetchImpl?: typeof globalThis.fetch;
  /** Told why a report was dropped. */
  onFailure?: (reason: string, report: { conversationId: string; calls: number }) => void;
  /** The pause before a retry; tests pass 0. */
  retryBaseMs?: number;
}

export interface AiUsageReporter {
  /** Post one report on behalf of `onBehalfOfTokenId`; resolves true once delivered, never rejects. */
  report(report: AiUsageReport, onBehalfOfTokenId: string): Promise<boolean>;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createAiUsageReporter(options: AiUsageReporterOptions): AiUsageReporter {
  const fetchImpl = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
  const url = `${options.accountUrl.replace(/\/+$/, '')}${AI_USAGE_PATH}`;
  const base = options.retryBaseMs ?? RETRY_BASE_MS;

  async function attempt(body: string): Promise<{ reason: string; retry: boolean } | undefined> {
    try {
      const response = await fetchImpl(url, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${options.executorToken}`,
          'content-type': 'application/json',
        },
        body,
      });
      if (response.ok) return undefined;
      const detail = await response.text().catch(() => '');
      return {
        reason: `the account server answered ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`,
        retry: response.status >= 500 || response.status === 429,
      };
    } catch (error) {
      return { reason: describeFetchError(error), retry: true };
    }
  }

  /** Up to AI_USAGE_ATTEMPTS deliveries; the last failure, or undefined once delivered. */
  async function deliver(body: string) {
    let failed: { reason: string; retry: boolean } | undefined;
    for (let n = 1; n <= AI_USAGE_ATTEMPTS; n++) {
      if (n > 1 && base > 0) await pause(base * 2 ** (n - 2));
      failed = await attempt(body);
      if (!failed?.retry) break;
    }
    return failed;
  }

  return {
    async report(report, onBehalfOfTokenId) {
      try {
        const failed = await deliver(JSON.stringify({ ...report, onBehalfOfTokenId }));
        if (!failed) return true;
        options.onFailure?.(failed.reason, {
          conversationId: report.conversationId,
          calls: report.calls.length,
        });
        return false;
      } catch {
        // A reporter that throws must not reach the turn.
        return false;
      }
    },
  };
}
