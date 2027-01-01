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
import { planPriceCents } from '../components/pricing-plans';
import type { Language } from '../i18n/types';
import { moneyFormatter } from './money';
import { sellerTokens } from './seller-tokens';

/** The locale's name for a region code ("EE" -> "Estonia", "Estland", ...). */
function countryName(code: string, lang: string): string {
  return new Intl.DisplayNames([lang], { type: 'region' }).of(code) ?? code;
}

/** Plan prices per floating licence in whole US dollars, written alike in every language ("$55"), from the price list so the refund policy never types one (PLAN-pricing-public-calculator.md PC5). */
export function planPriceTokens(): Record<string, string> {
  const money = moneyFormatter('en');
  const price = (...of: Parameters<typeof planPriceCents>) => money(planPriceCents(...of) / 100);
  return {
    professionalMonthlyPrice: price('PROFESSIONAL', 'monthly'),
    professionalAnnualPrice: price('PROFESSIONAL', 'annual'),
    businessMonthlyPrice: price('BUSINESS', 'monthly'),
    businessAnnualPrice: price('BUSINESS', 'annual'),
  };
}

/** Every token a legal text may carry, for one language. */
export function legalTokens(lang: Language, entity: object = LEGAL_ENTITY): Record<string, string> {
  const record = entity as Record<string, string>;
  return {
    ...sellerTokens(entity, lang),
    legalName: record.legalName,
    registryCode: record.registryCode,
    registerName: record.registerName,
    vatNumber: record.vatNumber,
    registeredAddress: record.registeredAddress,
    country: countryName(record.countryCode, lang),
    termsUrl: LEGAL_URLS.documentUrl('terms-of-service', lang),
    privacyUrl: LEGAL_URLS.documentUrl('privacy-policy', lang),
    ...planPriceTokens(),
  };
}

/** `value` with every `{{token}}` in every string replaced; arrays and objects are copied. An unknown token stays as it is, or is refused with `strict`. */
export function interpolateTree<T>(value: T, tokens: Record<string, string>, strict = false): T {
  if (typeof value === 'string') {
    return value.replace(/\{\{(\w+)\}\}/g, (m, name: string) => {
      if (strict && !tokens[name]) {
        throw new Error(`the company record gives no value for ${m}`);
      }
      return tokens[name] ?? m;
    }) as T;
  }
  if (Array.isArray(value)) return value.map((v) => interpolateTree(v, tokens, strict)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, interpolateTree(v, tokens, strict)])
    ) as T;
  }
  return value;
}
