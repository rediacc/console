/**
 * The Rediacc-provided AI tier of the loop host (AC6 of PLAN-console-ai-credits).
 *
 * An enterprise org chats without a key of its own through two built-in choices, `rediacc:standard`
 * (Workers AI open models) and `rediacc:premium` (Claude). Both resolve to a profile aimed at
 * `http://ai.internal`, the host the proxy intercepts inside the executor container and meters against
 * the org's credit ledger (workers/proxy/src/ai-egress.ts), in the format of the model's price row. The
 * profile carries no key: the container holds none and the egress adds the gateway token.
 *
 * The base URL guard refuses `.internal` hosts in customer profiles, so these profiles are built here,
 * never read from a config, and `resolveProfile` returns them without that guard.
 */
import { type AiPriceRow, findPriceRow } from '../ai-credits/price-table.js';
import type { Profile } from './profile.js';

/** The host the proxy intercepts for the Rediacc tier. */
export const REDIACC_AI_HOST = 'ai.internal';

/** The base URL of each price row endpoint: the path under it is `/chat/completions` or `/messages`. */
export const REDIACC_AI_BASE_URLS: Readonly<Record<AiPriceRow['endpoint'], string>> = {
  compat: `http://${REDIACC_AI_HOST}/compat`,
  messages: `http://${REDIACC_AI_HOST}/anthropic/v1`,
};

export const REDIACC_TIERS = ['standard', 'premium'] as const;
/**
 * The tiers a customer may call; the egress refuses any other before a reservation. Standard is held back
 * until bench has shown its chats through the portal and a refused question for a secret value. The eu bench
 * alone adds it, through its Worker var `AI_BENCH_TIERS`. A tier of another provider also needs a new version of
 * the consent text first (../ai-credits/consent.ts); a test of the account server fails until then.
 */
export const REDIACC_OFFERED_TIERS = [
  'premium',
] as const satisfies readonly (typeof REDIACC_TIERS)[number][];
export type RediaccTier = (typeof REDIACC_TIERS)[number];

/** The model each choice runs on; both rows must exist in the price table with the same tier. */
export const REDIACC_DEFAULT_MODELS: Readonly<Record<RediaccTier, string>> = {
  standard: 'workers-ai/@cf/google/gemma-4-26b-a4b-it',
  premium: 'anthropic/claude-sonnet-5.6',
};

/**
 * The context in tokens each tier offers. Gemma 4 serves 256000 (developers.cloudflare.com/workers-ai/models,
 * read 2026-12-24), output included, so the tier leaves room for the output and for the estimate's error.
 * Claude Sonnet 5.6 serves 1000000, but the tier stays at 200000: a call reserves its whole input at the
 * dearest rate, and one that can cost more than a conversation's cap is refused.
 */
export const REDIACC_CONTEXT_TOKENS: Readonly<Record<RediaccTier, number>> = {
  standard: 200_000,
  premium: 200_000,
};

export const REDIACC_CHOICE_PREFIX = 'rediacc:';

/** The profile name that selects `tier`. */
export function rediaccChoice(tier: RediaccTier): string {
  return `${REDIACC_CHOICE_PREFIX}${tier}`;
}

/** The tier a profile name selects, or undefined when the name is not a Rediacc choice. */
export function parseRediaccChoice(name: string): RediaccTier | undefined {
  return REDIACC_TIERS.find((tier) => name === rediaccChoice(tier));
}

/** The keyless profile of `tier`, aimed at the metered intercept. */
export function buildRediaccProfile(tier: RediaccTier): Profile {
  const model = REDIACC_DEFAULT_MODELS[tier];
  const row = findPriceRow(model);
  if (row?.tier !== tier) {
    throw new Error(
      `rediacc ${tier} default model ${model} is not a ${tier} row of the price table`
    );
  }
  return {
    format: row.endpoint === 'messages' ? 'anthropic-messages' : 'openai-chat',
    baseURL: REDIACC_AI_BASE_URLS[row.endpoint],
    authScheme: 'bearer',
    model,
    contextTokens: REDIACC_CONTEXT_TOKENS[tier],
    preset: 'rediacc',
    byokOnly: true,
    capabilities: { tools: true, streaming: true, parallelToolCalls: false, vision: false },
  };
}

/** Whether `profile` is one the tier builds: a metered base URL under the `rediacc` preset. */
export function isRediaccProfile(profile: Pick<Profile, 'baseURL' | 'preset'>): boolean {
  return (
    profile.preset === 'rediacc' && Object.values(REDIACC_AI_BASE_URLS).includes(profile.baseURL)
  );
}

/** The ledger's reserve refusals (workers/account/src/credit-ledger.ts) and the egress's own refusals. */
export const CREDIT_REFUSAL_MESSAGES = {
  SWITCHED_OFF:
    'Rediacc AI is not available yet. Until then you can use the AI assistant with your own provider key.',
  CONSENT_REQUIRED:
    'Rediacc AI starts once an owner or administrator of the organization has accepted its terms, in the portal under Settings > Usage > AI.',
  COUNTRY_UNKNOWN:
    'Rediacc AI needs the country of the billing address of the organization. The owner fills in the billing profile in the portal; for a company with a server of its own, Rediacc support does it.',
  COUNTRY_NOT_SUPPORTED:
    'Rediacc AI is not offered in the country of the billing address of the organization. The AI assistant works there with your own provider key.',
  PLAN_NOT_ENTITLED:
    'Rediacc AI needs an Enterprise plan. On your current plan, the AI assistant works with your own provider key.',
  ORG_BLOCKED: 'Rediacc AI is switched off for this organization.',
  GLOBAL_PAUSED: 'Rediacc AI is paused for every organization at the moment.',
  MODEL_NOT_ALLOWED: 'This model is not sold on the Rediacc tier.',
  INSUFFICIENT_CREDITS: 'The organization has too few AI credits left for this request.',
  DAILY_CAP: 'The organization has reached its daily limit of AI credits.',
  TOO_MANY_STREAMS: 'Too many AI responses are running at once for this organization.',
  CONVERSATION_TOKEN_CAP: 'This conversation has reached its usage limit. Start a new one.',
  LOOP_DEPTH: 'This conversation has reached its call limit. Start a new one.',
  DECLINED_CALLS: 'The model declined several times in this conversation. Start a new one.',
  'route-not-allowed': 'The Rediacc AI endpoint refused this request path.',
  'ai-unconfigured': 'Rediacc AI is not configured in this region.',
  'ai-unavailable':
    'Rediacc AI is not available at the moment. The fault is on our side, and nothing has to be changed here.',
  'ai-limit-reached':
    'Rediacc AI has reached a safety limit on our side and is paused for now. Your credits are not used up. Please try again later or contact support.',
  'ai-busy': 'Rediacc AI is busy at the moment. Try again in a minute.',
  'body-too-large': 'The request is too large for the Rediacc AI endpoint.',
  'invalid-request': 'The Rediacc AI endpoint could not read this request.',
  'content-not-supported': 'Rediacc AI reads text only, no pictures and no documents.',
  'model-not-allowed': 'This model is not sold on the Rediacc tier.',
  'ledger-unavailable': 'The credit ledger did not answer, so no AI call was made.',
} as const;

export type CreditRefusalCode = keyof typeof CREDIT_REFUSAL_MESSAGES;

/** `code` as a refusal code, or undefined when the egress did not name a known one. */
export function asCreditRefusalCode(code: unknown): CreditRefusalCode | undefined {
  return typeof code === 'string' && Object.hasOwn(CREDIT_REFUSAL_MESSAGES, code)
    ? (code as CreditRefusalCode)
    : undefined;
}
