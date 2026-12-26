import { describe, expect, it } from 'vitest';
import { EU_COUNTRIES } from '../eu-vat.js';
import { currencyOf, EURO_BILLING_COUNTRIES, priceIn } from '../eur-prices.js';

describe('the currency of a billing country', () => {
  it('is euros in the 36 countries of Europe, all of the EU among them', () => {
    expect(new Set(EURO_BILLING_COUNTRIES).size).toBe(36);
    for (const country of EU_COUNTRIES) expect(currencyOf(country)).toBe('eur');
    for (const country of ['is', ' CH ', 'GB', 'VA']) expect(currencyOf(country)).toBe('eur');
    for (const country of ['US', 'TR', 'UA', 'UK', '', null, undefined]) {
      expect(currencyOf(country)).toBe('usd');
    }
  });

  it('turns a dollar price into whole euros at the rate of the list of the day', () => {
    expect(priceIn(90_000, 'DE', '2026-12-23')).toEqual({
      currency: 'eur',
      cents: 84_200,
      usdPerEur: '1.069',
    });
    expect(priceIn(90_000, 'US', '2026-12-23')).toEqual({
      currency: 'usd',
      cents: 90_000,
      usdPerEur: null,
    });
  });
});
