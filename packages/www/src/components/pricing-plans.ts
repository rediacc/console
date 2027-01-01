import { PLAN_ORDER, PLAN_PRICING, type PlanCode } from '@rediacc/shared/subscription';
import {
  type ListCurrency,
  priceInList,
  priceListOn,
} from '@rediacc/shared/subscription/price-lists';

/** What one license of a plan costs a business in a list, in cents without VAT. The page itself is written in dollars. */
export function planPriceCents(
  code: PlanCode,
  term: 'monthly' | 'annual',
  currency: ListCurrency = 'usd'
): number {
  const { monthlyPriceCents, annualPriceCents } = PLAN_PRICING[code];
  const usdCents = term === 'annual' ? annualPriceCents : monthlyPriceCents;
  return priceInList(usdCents, priceListOn(currency, new Date().toISOString()));
}

/** A dollar price of the page in a list, in whole units of its currency. */
export const usdInList = (usd: number, currency: ListCurrency): number =>
  priceInList(Math.round(usd * 100), priceListOn(currency, new Date().toISOString())) / 100;

export interface PricingPlan {
  id: string;
  monthly: number;
  annual: number;
  /** Sold by an offer, never bought on the page (Enterprise). Its list price per license is public all the same. */
  contactOnly: boolean;
  /** A zero-priced plan (the Free license and the Free plan): no billing period. */
  free: boolean;
}

/**
 * The plans the table prices, in column order: the no-account Free license (FREE,
 * agent/plans/PLAN-free-license.md), the Free plan of a registered account (COMMUNITY),
 * Professional, Business and Enterprise. A code added to PLAN_ORDER stays off the table until
 * someone gives it copy on purpose: FREE once joined PLAN_ORDER and drew a card with a dead
 * "Start trial" button and the raw text `pages.pricing.plans.free.name` as its title in all
 * 13 locales.
 */
const GRID_PLANS: ReadonlySet<PlanCode> = new Set([
  'FREE',
  'COMMUNITY',
  'PROFESSIONAL',
  'BUSINESS',
  'ENTERPRISE',
]);

/**
 * The prices of the pricing page's plan table, read from PLAN_PRICING so no price is typed
 * on the page (PLAN-pricing-public-calculator.md PC5). `monthly` and `annual` are USD per
 * floating licence per billing period.
 *
 * Both come from the shared constants: a year costs ten months (YEAR_COSTS_MONTHS).
 *
 * No column is badged or outlined as the popular one. "Most popular" was a claim
 * about other customers, and there are none to count yet.
 */
export function buildPlans(): PricingPlan[] {
  return PLAN_ORDER.filter((code) => GRID_PLANS.has(code)).map((code) => {
    const id = code.toLowerCase();
    return {
      id,
      monthly: planPriceCents(code, 'monthly') / 100,
      annual: planPriceCents(code, 'annual') / 100,
      contactOnly: id === 'enterprise',
      free: PLAN_PRICING[code].monthlyPriceCents === 0,
    };
  });
}

/**
 * The plans with a list price per license, which the structured data names. Enterprise is one of them: that its price is
 * public without asking us is a condition for selling encryption software outside the EU without a permit.
 */
export function listedPlans(plans: PricingPlan[]): PricingPlan[] {
  return plans.filter((plan) => !plan.free);
}

/** The plans the page sells by itself: a price a month and a price a year. */
export function pricedPlans(plans: PricingPlan[]): PricingPlan[] {
  return plans.filter((plan) => !plan.contactOnly && !plan.free);
}
