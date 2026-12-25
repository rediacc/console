import { describe, expect, it } from 'vitest';
import { EU_COUNTRIES } from '../eu-vat.js';
import {
  dollarPricesNow,
  EUR_PRICE_LISTS,
  type EurPriceList,
  eurFinalCents,
  eurPriceOf,
  eurPricesOn,
} from '../eur-prices.js';
import { nicePlans } from '../price-list-check.js';

const figures = (from: Pick<EurPriceList, 'plans' | 'pass'>) => [
  ...Object.values(from.plans).flatMap((p) => [p.monthlyCents, p.annualCents]),
  from.pass.monthlyCents,
  from.pass.annualCents,
];

describe('the euro prices for private customers', () => {
  it('follow the dollar prices by the rule, in every version', () => {
    for (const list of EUR_PRICE_LISTS) {
      const { version, usdPerEur, madeFrom, pass, plans } = list;
      if (version === 1) {
        expect(figures(list)).toEqual(figures(madeFrom).map((usd) => eurPriceOf(usd, usdPerEur)));
        continue;
      }
      expect(plans).toEqual(nicePlans({ currency: 'eur', perEur: '1', usdPerEur }, madeFrom));
      expect(pass).toEqual({
        monthlyCents: eurPriceOf(madeFrom.pass.monthlyCents, usdPerEur),
        annualCents: eurPriceOf(madeFrom.pass.annualCents, usdPerEur),
      });
    }
  });

  // A failure here means: the dollar prices changed. Add a version, do not edit one.
  it('were made from the dollar prices of today', () => {
    expect(EUR_PRICE_LISTS.at(-1)?.madeFrom).toEqual(dollarPricesNow());
  });

  it('keep the figures of a version for good', () => {
    expect(figures(EUR_PRICE_LISTS[0] as EurPriceList)).toEqual([
      5_000, 51_400, 6_300, 65_500, 4_700, 18_700,
    ]);
    expect(figures(EUR_PRICE_LISTS[1] as EurPriceList)).toEqual([
      4_900, 49_000, 6_500, 65_000, 4_700, 18_700,
    ]);
  });

  it('rise in version and day, and the one of the day counts', () => {
    EUR_PRICE_LISTS.forEach((list, i) => {
      expect(list.version).toBe(i + 1);
      if (i > 0) expect(list.from > (EUR_PRICE_LISTS[i - 1] as EurPriceList).from).toBe(true);
    });
    const [first] = EUR_PRICE_LISTS as [EurPriceList];
    const lists = [first, { ...first, version: 2, from: '2027-06-01' }];
    expect(eurPricesOn('2027-05-31T23:59:59Z', lists).version).toBe(1);
    expect(eurPricesOn('2027-06-01', lists).version).toBe(2);
    expect(eurPricesOn('2020-01-01', lists).version).toBe(1);
  });

  it('are cheaper by the year than by the month', () => {
    for (const { monthlyCents, annualCents } of Object.values(eurPricesOn('2027-01-01').plans)) {
      expect(monthlyCents * 12).toBeGreaterThan(annualCents);
    }
  });

  it('have a final price in each EU country', () => {
    const { annualCents } = eurPricesOn('2027-01-01').plans.PROFESSIONAL;
    expect(eurFinalCents(annualCents, 'EE', '2027-01-01')).toBe(60_760);
    expect(eurFinalCents(annualCents, 'FI', '2027-01-01')).toBe(61_495);
    for (const country of EU_COUNTRIES) {
      expect(eurFinalCents(annualCents, country, '2027-01-01'), country).toBeGreaterThan(
        annualCents
      );
    }
    expect(eurFinalCents(annualCents, 'US', '2027-01-01')).toBeNull();
  });
});
