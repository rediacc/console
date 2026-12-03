/**
 * Standard VAT (or equivalent) rates in percent by ISO 3166 country code, for the pricing
 * page's "incl. VAT" toggle (PLAN-pricing-public-calculator.md R4). The page shows an
 * ESTIMATE: list prices are in USD excluding VAT, a business with a valid VAT number may owe
 * none under the reverse charge, and the final figure is set by the seller's tax settings
 * at invoicing. A country missing here gets no toggle rather than a guessed rate.
 *
 * Rates as of 2026-12-02; check them on the first working day of a year.
 */
export const VAT_RATES_PERCENT: Readonly<Record<string, number>> = {
  AT: 20,
  BE: 21,
  BG: 20,
  HR: 25,
  CY: 19,
  CZ: 21,
  DK: 25,
  EE: 24,
  FI: 25.5,
  FR: 20,
  DE: 19,
  GR: 24,
  HU: 27,
  IE: 23,
  IT: 22,
  LV: 21,
  LT: 21,
  LU: 17,
  MT: 18,
  NL: 21,
  PL: 23,
  PT: 23,
  RO: 21,
  SK: 23,
  SI: 22,
  ES: 21,
  SE: 25,
  GB: 20,
  NO: 25,
  CH: 8.1,
  TR: 20,
};

/** The country code from Cloudflare's `/cdn-cgi/trace` body (`loc=XX`), or null. */
export function countryFromTrace(trace: string): string | null {
  const match = /^loc=([A-Z]{2})$/m.exec(trace);
  return match ? match[1] : null;
}
