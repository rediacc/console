import { PLAN_ORDER, PLAN_PRICING, type PlanCode } from '@rediacc/shared/subscription';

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
 * Annual prices come from the shared constants (monthly is the annual rate x 1.15 / 12),
 * never a 10x-monthly shortcut.
 *
 * No column is badged or outlined as the popular one. "Most popular" was a claim
 * about other customers, and there are none to count yet.
 */
export function buildPlans(): PricingPlan[] {
  return PLAN_ORDER.filter((code) => GRID_PLANS.has(code)).map((code) => {
    const id = code.toLowerCase();
    return {
      id,
      monthly: PLAN_PRICING[code].monthlyPriceCents / 100,
      annual: PLAN_PRICING[code].annualPriceCents / 100,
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

/**
 * The one savings figure the page states for annual against monthly billing ("Save 13%", "Annual saves 13%"): the
 * smallest whole-percent saving of twelve monthly payments among the priced plans, read from PLAN_PRICING. Monthly is
 * rounded to whole dollars per plan, so the plans differ by a fraction of a percent; the page states
 * the smallest, rounded, so every plan saves at least that to within half a percent.
 */
export function annualSavingsPercent(plans: PricingPlan[] = buildPlans()): number {
  return Math.min(
    ...pricedPlans(plans).map((plan) => Math.round((1 - plan.annual / (plan.monthly * 12)) * 100))
  );
}
