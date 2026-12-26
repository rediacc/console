/**
 * By list: the countries where the usual way to pay costs no fee, so that the price page shows a price for a month. Everywhere
 * else a list is by the year. For the offers in the structured data alone, which cannot ask the server; the page itself reads
 * `yearlyOnly` of `GET /pricing/vat`.
 *
 * A copy of the first table of ways to pay (private/account/src/pricing/payment-ways-v1.ts), held equal by
 * private/account/tests/integration/price-same-everywhere.test.ts. A change of that table by hand needs a change here and a
 * new build.
 */
import { EEA_COUNTRIES, type ListCurrency } from '@rediacc/shared/subscription/open-lists';

/** Parts of member states with a code of their own. */
const PARTS = ['AX', 'GF', 'GP', 'MF', 'MQ', 'RE', 'YT'] as const;
const UNION = [...EEA_COUNTRIES, ...PARTS];

export const MONTHLY_PLACES: Readonly<Record<ListCurrency, readonly string[]>> = {
  eur: [
    ...UNION,
    ...['AD', 'AL', 'BL', 'CH', 'GB', 'GG', 'GI', 'IM', 'JE', 'MC', 'MD', 'ME', 'MK', 'PM', 'RS'],
    ...['SM', 'VA'],
  ],
  usd: ['AS', 'GU', 'MP', 'PR', 'US', 'VI'],
  gbp: ['GB'],
  aud: ['AU'],
  cad: ['CA'],
  nzd: ['NZ'],
  sgd: ['SG'],
  hkd: ['HK'],
  huf: UNION,
};
