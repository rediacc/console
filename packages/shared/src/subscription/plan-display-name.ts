/**
 * The public names of the plans. The plan codes (FREE, COMMUNITY, PROFESSIONAL, BUSINESS,
 * ENTERPRISE) and the pricing basis stay the internal identifiers: JSON output, APIs, signed
 * payloads and telemetry keep the raw code, and only text shown to people goes through here.
 *
 * "Community" is retired as a public name: COMMUNITY is shown as "Free" (the free plan of a
 * registered account) and FREE as "Free license" (no account). PROFESSIONAL on the
 * 'free-eligible' basis is `"Professional, free if you qualify"`. "Custom" is never a plan name.
 *
 * A localized surface keeps one catalog key per PlanNameId and maps the id to its own literal
 * t() call, so the key-usage gates still see every key.
 */
import type { PlanCode, PricingBasis } from './types.js';

/** One public plan name: a plan code, plus free Professional, which shares the PROFESSIONAL code. */
export type PlanNameId = PlanCode | 'PROFESSIONAL_FREE';

export interface PlanDisplayNameOptions {
  /** The short label for a column, a badge or a select option. */
  short?: boolean;
}

/** The English public names by name id: `name` in prose and headings, `short` where space is tight. */
export const PLAN_DISPLAY_NAMES: Readonly<
  Record<PlanNameId, { readonly name: string; readonly short: string }>
> = {
  FREE: { name: 'Free license', short: 'No account' },
  COMMUNITY: { name: 'Free', short: 'Free account' },
  PROFESSIONAL_FREE: { name: 'Professional, free if you qualify', short: 'Professional · free' },
  PROFESSIONAL: { name: 'Professional', short: 'Professional' },
  BUSINESS: { name: 'Business', short: 'Business' },
  ENTERPRISE: { name: 'Enterprise', short: 'Enterprise' },
} as const;

function isPlanCode(code: string): code is PlanCode {
  return Object.hasOwn(PLAN_DISPLAY_NAMES, code) && code !== 'PROFESSIONAL_FREE';
}

/**
 * The name id of a plan code on a pricing basis, or null for a code this build does not know.
 * 'free-eligible' names free Professional only on PROFESSIONAL; on any other code the pairing
 * does not exist and the code keeps its own name.
 */
export function planNameId(
  planCode: string | null | undefined,
  pricingBasis: PricingBasis | string | null | undefined = 'paid'
): PlanNameId | null {
  const code = String(planCode ?? '').toUpperCase();
  if (!isPlanCode(code)) return null;
  if (code === 'PROFESSIONAL' && pricingBasis === 'free-eligible') return 'PROFESSIONAL_FREE';
  return code;
}

/**
 * The English public name of a plan code on a pricing basis. An unknown or empty code is shown
 * as it came, so a newer server's plan still reads as something rather than as a wrong name.
 */
export function planDisplayName(
  planCode: string | null | undefined,
  pricingBasis: PricingBasis | string | null | undefined = 'paid',
  opts: PlanDisplayNameOptions = {}
): string {
  const id = planNameId(planCode, pricingBasis);
  if (id === null) return String(planCode ?? '');
  const names = PLAN_DISPLAY_NAMES[id];
  return opts.short ? names.short : names.name;
}
