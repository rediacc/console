/**
 * Price table of the Rediacc AI tier (agent/plans/PLAN-console-ai-credits.md D2).
 *
 * One credit is worth 0.001 USD. Every row states the provider's list price per
 * million tokens next to the credit price charged, so a price change is a
 * reviewed edit of one constant that the ledger, the admin panel, the usage
 * page and the reconcile all read. `marginViolations` is the rule the unit test
 * applies to every row: credit value at least provider cost times the buffer
 * (1.05) times the tier margin (1.15 standard, 1.30 premium).
 *
 * Input is priced three ways (operator request 2026-12-01, prompt caching): an
 * uncached input token, a token read from the provider's prompt cache and a
 * token written to it, each with its own provider price and credit price. A
 * provider without a prompt cache lists its input price for all three.
 *
 * The table holds what is sold now, and the Standard row, which is not for sale yet: the proxy refuses it before any
 * reservation everywhere but on bench (`REDIACC_OFFERED_TIERS`, `offeredTiers`). A model that leaves it is refused before
 * any reservation, and its past bookings need no row: each keeps the credits it
 * charged and the price version it was charged under, and nothing prices it again.
 *
 * The provider prices are the list prices at the time PRICE_TABLE_VERSION was
 * set. A credit price is the least the margin rule allows (`minCreditsPerMTok` below), rounded up to a whole
 * credit and hardly more: the nightly reconcile (private/account/src/services/ai-reconcile.service.ts) prices a
 * call by that rule, gives back what was booked above it and alerts when an org's day is more than 2 percent away.
 * Moving either side of a row bumps the version, which rides in the
 * `cf-aig-metadata` of every call so the reconcile compares like with like.
 */

export const PRICE_TABLE_VERSION = 6;

/** USD value of one credit. */
export const CREDIT_USD = 0.001;

/**
 * The buffer in every credit price for calls a provider bills and no customer pays, such as failed and declined
 * ones (the operator's decision of 2026-12-24).
 */
export const PRICE_BUFFER = 1.05;

export type AiPriceTier = 'standard' | 'premium';

/** Margin over provider cost, buffer excluded, per tier. */
export const TIER_MARGIN: Readonly<Record<AiPriceTier, number>> = {
  standard: 1.15,
  premium: 1.3,
};

export interface AiPriceRow {
  /**
   * The model's one id for us: the CLI sends it, the proxy admits a call by it, the ledger books it. Only
   * the proxy's outgoing `messages` call carries another, Anthropic's own ({@link anthropicModelId}).
   */
  model: string;
  /**
   * The Cloudflare endpoint that serves the model, which also fixes the format of its calls: `compat`
   * is the gateway's `/compat/chat/completions` in the OpenAI chat format, `messages` its
   * `/anthropic/v1/messages` in the Anthropic Messages format, the one format the catalog lists for Claude
   * Sonnet 5.6 (developers.cloudflare.com/ai/models/anthropic/claude-sonnet-5.6, read 2026-12-23).
   */
  endpoint: 'compat' | 'messages';
  tier: AiPriceTier;
  /** Uncached input. */
  providerUsdPerMTokIn: number;
  providerUsdPerMTokOut: number;
  /** Input read from the provider's prompt cache. */
  providerUsdPerMTokCacheRead: number;
  /** Input written to the provider's prompt cache for five minutes; a one-hour write costs more and is not sold. */
  providerUsdPerMTokCacheWrite: number;
  creditsPerMTokIn: number;
  creditsPerMTokOut: number;
  creditsPerMTokCacheRead: number;
  creditsPerMTokCacheWrite: number;
  /** The most output one call may produce, thinking included, when it is less than the tier's own ceiling. */
  maxOutputTokens?: number;
}

export const PRICE_TABLE: readonly AiPriceRow[] = [
  {
    // Not for sale yet: only the benches and the bench companies serve it. BEFORE it is sold the text every organization
    // accepts (consent.ts) needs a new version, since it runs at another provider than the models on sale. A test of the
    // account server fails until then (private/account/tests/unit/ai-consent-texts.test.ts).
    // List prices of developers.cloudflare.com/workers-ai/platform/pricing, read 2026-12-24. The page names no
    // price for cached input, so it is charged as fresh input. Thinking is on and its tokens are output tokens.
    model: 'workers-ai/@cf/google/gemma-4-26b-a4b-it',
    endpoint: 'compat',
    tier: 'standard',
    providerUsdPerMTokIn: 0.1,
    providerUsdPerMTokOut: 0.3,
    providerUsdPerMTokCacheRead: 0.1,
    providerUsdPerMTokCacheWrite: 0.1,
    creditsPerMTokIn: 121,
    creditsPerMTokOut: 363,
    creditsPerMTokCacheRead: 121,
    creditsPerMTokCacheWrite: 121,
    // On bench on 2026-12-24 one of 41 calls thought until its limit, then 8192 tokens and 219 seconds; no other
    // passed 917 tokens.
    maxOutputTokens: 2048,
  },
  {
    // Thinking is always on and its tokens are output tokens, in `max_tokens` and in the price.
    model: 'anthropic/claude-sonnet-5.6',
    endpoint: 'messages',
    tier: 'premium',
    providerUsdPerMTokIn: 2,
    providerUsdPerMTokOut: 10,
    providerUsdPerMTokCacheRead: 0.1,
    providerUsdPerMTokCacheWrite: 2.5,
    creditsPerMTokIn: 2740,
    creditsPerMTokOut: 13700,
    creditsPerMTokCacheRead: 137,
    creditsPerMTokCacheWrite: 3425,
    // A call holds its whole output cap in credits until it ends, and the longest bench answer was 445 tokens.
    maxOutputTokens: 4096,
  },
];

/** Anthropic's own id of a row model: `claude-sonnet-5-6` for `anthropic/claude-sonnet-5.6`. */
export function anthropicModelId(model: string): string {
  return model.replace(/^anthropic\//, '').replaceAll('.', '-');
}

/** The row for a model, or undefined when the model is not sold. */
export function findPriceRow(
  model: string,
  table: readonly AiPriceRow[] = PRICE_TABLE
): AiPriceRow | undefined {
  return table.find((row) => row.model === model);
}

/** The minimum credits per million tokens a provider price must be charged at. */
export function minCreditsPerMTok(providerUsdPerMTok: number, tier: AiPriceTier): number {
  return (providerUsdPerMTok * PRICE_BUFFER * TIER_MARGIN[tier]) / CREDIT_USD;
}

/** One margin failure: which row and which direction is priced below the floor. */
export interface MarginViolation {
  model: string;
  direction: 'in' | 'out' | 'cache-read' | 'cache-write';
  credits: number;
  minimum: number;
}

/** Every row price (input, output, cache read, cache write) that sits below the margin floor. */
export function marginViolations(table: readonly AiPriceRow[] = PRICE_TABLE): MarginViolation[] {
  const violations: MarginViolation[] = [];
  for (const row of table) {
    const checks: [MarginViolation['direction'], number, number][] = [
      ['in', row.creditsPerMTokIn, row.providerUsdPerMTokIn],
      ['out', row.creditsPerMTokOut, row.providerUsdPerMTokOut],
      ['cache-read', row.creditsPerMTokCacheRead, row.providerUsdPerMTokCacheRead],
      ['cache-write', row.creditsPerMTokCacheWrite, row.providerUsdPerMTokCacheWrite],
    ];
    for (const [direction, credits, providerUsd] of checks) {
      const minimum = minCreditsPerMTok(providerUsd, row.tier);
      if (credits < minimum) {
        violations.push({ model: row.model, direction, credits, minimum });
      }
    }
  }
  return violations;
}
