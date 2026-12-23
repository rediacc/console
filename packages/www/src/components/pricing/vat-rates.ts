/**
 * The VAT the pricing page's "Show prices with VAT" adds: what an invoice charges today. The account server charges
 * every EU customer without a valid VAT number the seller's Estonian standard rate, whatever the country
 * (private/account billing-profile.service.ts ESTONIAN_VAT_RATE_PERCENT; the test holds the two equal), so the page
 * shows that one rate for all 27 member states and never a country's own. It stays an ESTIMATE: a business with a valid
 * VAT number may owe none under the reverse charge. A business outside the EU is invoiced without VAT as an export of
 * services (operator ruling 2026-12-02), so a non-EU country is missing here on purpose and gets no toggle.
 */
export const INVOICED_VAT_PERCENT = 24;

/** The 27 EU member states by ISO 3166 code. */
export const EU_COUNTRIES: readonly string[] =
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'.split(' ');

/** The country code from Cloudflare's `/cdn-cgi/trace` body (`loc=XX`), or null. */
export function countryFromTrace(trace: string): string | null {
  const match = /^loc=([A-Z]{2})$/m.exec(trace);
  return match ? match[1] : null;
}

/** The VAT percent an invoice to this country carries, or undefined where the page shows no toggle. */
export function vatRateFor(code: string | null): number | undefined {
  return code !== null && EU_COUNTRIES.includes(code) ? INVOICED_VAT_PERCENT : undefined;
}
