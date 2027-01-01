/**
 * The lines an Enterprise result says about its price in the quote section (operator decision 2026-12-23): the price per
 * license first, what the licenses cover next, and the year's total last and small. From
 * ENTERPRISE_PRICE_ON_REQUEST_FROM licenses, and for one large app, there is no total at all, but the list price per
 * license stays: the price is public without asking anyone (the condition for selling encryption software abroad). The
 * list price is the constant's, every other figure the server's; the words are the translated templates of
 * `pages.pricing.calculator.result.enterprise`.
 */
import { pricedOnRequest, type QuoteReason } from './quote-reasons';

export interface EnterpriseTexts {
  rate: string;
  /** Beside the rate: "for businesses, without VAT". */
  net: string;
  covers: string;
  year: string;
  onRequest: string;
  /** The list price per license a year, formatted (PLAN_PRICING.ENTERPRISE). */
  listPrice: string;
  /** The end of the year's line: "plus VAT where applicable". */
  vat: string;
}

export interface EnterpriseResult {
  tier: string;
  floatingLicences: number;
  reasons: readonly QuoteReason[];
  estimate?: { recurringAnnual: number };
}

/** The headline and the lines under it; an empty string is a line the result does not have. */
export interface EnterprisePrice {
  headline: string;
  net: string;
  covers: string;
  year: string;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] ?? '');

export function enterprisePrice(
  result: EnterpriseResult,
  texts: EnterpriseTexts,
  machinesPerLicense: number,
  format: { money: (usd: number) => string; count: (n: number) => string }
): EnterprisePrice {
  const { estimate, floatingLicences: licenses } = result;
  const { money, count } = format;
  if (!estimate || pricedOnRequest(result)) {
    const price = texts.listPrice;
    return {
      headline: fill(texts.rate, { price }),
      net: texts.net,
      covers: fill(texts.onRequest, { price }),
      year: '',
    };
  }
  const machines = licenses * machinesPerLicense;
  return {
    headline: fill(texts.rate, { price: money(estimate.recurringAnnual / licenses) }),
    net: texts.net,
    covers: fill(texts.covers, {
      machines: count(machines),
      n: count(licenses),
      price: money(estimate.recurringAnnual / machines / 12),
    }),
    year: fill(texts.year, { price: money(estimate.recurringAnnual), vat: texts.vat }),
  };
}
