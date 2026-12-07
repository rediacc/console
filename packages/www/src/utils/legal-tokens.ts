/**
 * Entity tokens for the legal pages (agent/plans/PLAN-terms-acceptance.md Design 1).
 *
 * The legal text carries `{{legalName}}`, `{{registryCode}}` and the other entity facts as tokens,
 * so no entity value is typed into a translation. `to()` returns a raw subtree without
 * interpolating, so `interpolateTree` walks the whole section tree. The values mirror what
 * `scripts/gen/gen-legal.ts` substitutes when it renders the archived text, which is what keeps
 * the page and the hashed text saying the same thing.
 */
import { LEGAL_URLS } from '@rediacc/shared/legal';
import { LEGAL_ENTITY } from '@rediacc/shared/legal/entity.generated';
import { PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import type { Language } from '../i18n/types';

/** The locale's name for a region code ("EE" -> "Estonia", "Estland", ...). */
function countryName(code: string, lang: string): string {
  return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
}

/** Whole US dollars for a price in cents, as the copy prints it ("$53"); the digits are the locale-neutral part. */
function usd(cents: number): string {
  return `$${cents / 100}`;
}

/** Every token a legal text may carry, for one language. */
export function legalTokens(lang: Language): Record<string, string> {
  return {
    legalName: LEGAL_ENTITY.legalName,
    registryCode: LEGAL_ENTITY.registryCode,
    registerName: LEGAL_ENTITY.registerName,
    vatNumber: LEGAL_ENTITY.vatNumber,
    registeredAddress: LEGAL_ENTITY.registeredAddress,
    country: countryName(LEGAL_ENTITY.countryCode, lang),
    termsUrl: LEGAL_URLS.documentUrl('terms-of-service', lang),
    privacyUrl: LEGAL_URLS.documentUrl('privacy-policy', lang),
    // Plan prices per floating licence, from PLAN_PRICING so the refund policy never types one (PLAN-pricing-public-calculator.md PC5).
    professionalMonthlyPrice: usd(PLAN_PRICING.PROFESSIONAL.monthlyPriceCents),
    professionalAnnualPrice: usd(PLAN_PRICING.PROFESSIONAL.annualPriceCents),
    businessMonthlyPrice: usd(PLAN_PRICING.BUSINESS.monthlyPriceCents),
    businessAnnualPrice: usd(PLAN_PRICING.BUSINESS.annualPriceCents),
  };
}

/** `value` with every `{{token}}` in every string replaced; arrays and objects are copied. */
export function interpolateTree<T>(value: T, tokens: Record<string, string>): T {
  if (typeof value === 'string') {
    return value.replace(/\{\{(\w+)\}\}/g, (m, name: string) => tokens[name] ?? m) as T;
  }
  if (Array.isArray(value)) return value.map((v) => interpolateTree(v, tokens)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, interpolateTree(v, tokens)])
    ) as T;
  }
  return value;
}
