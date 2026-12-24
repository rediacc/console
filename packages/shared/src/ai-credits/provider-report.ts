/**
 * What the proxy tells the account server about a call to a provider of Rediacc AI, so that we hear when a provider
 * refuses our account or is down (workers/account/src/provider-health.ts). Fixed words and a status only: no text
 * of a customer or a provider, no id and no key has a place in it.
 */

/** The providers a call goes to, by the endpoint of its price row: `messages` is Anthropic's, `compat` Workers AI on Cloudflare. */
export const AI_PROVIDERS = ['anthropic', 'cloudflare'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export function providerOf(endpoint: 'compat' | 'messages'): AiProvider {
  return endpoint === 'messages' ? 'anthropic' : 'cloudflare';
}

/**
 * Why our account is refused. `credit`: nothing is left to pay with. `spend-limit`: a limit at the provider is
 * reached, ours or its monthly cap. `key`: the key is wrong, revoked or expired. `permission`: it may not do this.
 * `blocked`: the organization is disabled. `gateway`: Cloudflare's gateway refuses before the provider is asked.
 * `budget`: a budget we set on that gateway is spent.
 */
export const ACCOUNT_REASONS = [
  'credit',
  'spend-limit',
  'key',
  'permission',
  'blocked',
  'gateway',
  'budget',
] as const;
export type AccountReason = (typeof ACCOUNT_REASONS)[number];

/** `ok`: answered whole. `answered`: refused for the call's own sake or for our rate, so the provider is up. `failed`: a 5xx, no answer (status 0) or an answer that broke off. */
export type ProviderOutcome =
  | { kind: 'ok' | 'answered' }
  | { kind: 'failed'; status: number }
  | { kind: 'refused'; reason: AccountReason; status: number };

export interface ProviderReport {
  provider: AiProvider;
  /** When the call left the proxy: an answer to a call from before the last refusal proves nothing about now. */
  sentAtMs: number;
  outcome: ProviderOutcome;
}

const isStatus = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 599;

function outcomeOf(value: unknown): ProviderOutcome | null {
  if (typeof value !== 'object' || value === null) return null;
  const { kind, reason, status } = value as Record<string, unknown>;
  if (kind === 'ok' || kind === 'answered') return { kind };
  if (!isStatus(status)) return null;
  if (kind === 'failed') return { kind, status };
  const known = ACCOUNT_REASONS.find((r) => r === reason);
  return kind === 'refused' && known ? { kind, reason: known, status } : null;
}

/** The report `value` is, with nothing in it but the fields above, or null. */
export function parseProviderReport(value: unknown): ProviderReport | null {
  if (typeof value !== 'object' || value === null) return null;
  const { provider, sentAtMs, outcome } = value as Record<string, unknown>;
  const known = AI_PROVIDERS.find((p) => p === provider);
  const parsed = outcomeOf(outcome);
  if (!known || !parsed || typeof sentAtMs !== 'number' || !Number.isFinite(sentAtMs)) return null;
  return { provider: known, sentAtMs, outcome: parsed };
}
