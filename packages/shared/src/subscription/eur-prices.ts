/**
 * The prices in euros without VAT, for every customer in Europe; everybody else pays the dollar list (PLAN_PRICING). The
 * billing country decides, with no choice (`currencyOf`). For a private customer the price regulation of Estonia asks for the final price in
 * euros ("Kauba ja teenuse hinna avaldamise ja kauba hinna alandamisest teavitamise nõuded", Riigi Teataja, 26.04.2022, 4,
 * § 6(1) and (2)), and a buyer in Europe pays no bank for another currency then.
 *
 * It is a list, not a daily rate: a price that a customer saw must be the price of the order, and the next month must
 * cost what this one did. A price of a plan is made by the rule for nice prices (`price-list-check.ts`), in version 1 and
 * for every other price the dollar price at `usdPerEur` to the nearest whole euro. The list changes only on purpose: add a version with its first day, never edit one that was in force. `eur-prices.test.ts` fails when the
 * dollar prices change and no new version follows, and shows the figures.
 */
import { LARGE_MACHINE_PASS, PLAN_PRICING } from './constants.js';
import { euVatPct, vatCents } from './eu-vat.js';
import { currencyOf, type PriceCurrency } from './open-lists.js';

export { currencyOf, EURO_BILLING_COUNTRIES, type PriceCurrency } from './open-lists.js';

export type EurPlan = 'PROFESSIONAL' | 'BUSINESS';
export type EurTerm = 'monthly' | 'annual';

export interface EurTermPrices {
  monthlyCents: number;
  annualCents: number;
}

export interface EurPriceList {
  version: number;
  /** ISO day from which an order or a renewal gets it. */
  from: string;
  /** US dollars for one euro, European Central Bank, and the day of the rate. Also the rate of the partner fees. */
  usdPerEur: string;
  rateDay: string;
  /** Per floating licence. */
  plans: Readonly<Record<EurPlan, EurTermPrices>>;
  /** Per large-machine pass. */
  pass: EurTermPrices;
  /** The dollar prices it was made from, in cents, in the same order. */
  madeFrom: { plans: Readonly<Record<EurPlan, EurTermPrices>>; pass: EurTermPrices };
}

export const EUR_PRICE_LISTS: readonly EurPriceList[] = [
  {
    version: 1,
    from: '2026-12-23',
    usdPerEur: '1.069',
    rateDay: '2026-12-22',
    plans: {
      PROFESSIONAL: { monthlyCents: 5_000, annualCents: 51_400 },
      BUSINESS: { monthlyCents: 6_300, annualCents: 65_500 },
    },
    pass: { monthlyCents: 4_700, annualCents: 18_700 },
    madeFrom: {
      plans: {
        PROFESSIONAL: { monthlyCents: 5_300, annualCents: 55_000 },
        BUSINESS: { monthlyCents: 6_700, annualCents: 70_000 },
      },
      pass: { monthlyCents: 5_000, annualCents: 20_000 },
    },
  },
  {
    version: 2,
    from: '2026-12-24',
    usdPerEur: '1.069',
    rateDay: '2026-12-22',
    plans: {
      PROFESSIONAL: { monthlyCents: 4_900, annualCents: 49_000 },
      BUSINESS: { monthlyCents: 6_500, annualCents: 65_000 },
    },
    pass: { monthlyCents: 4_700, annualCents: 18_700 },
    madeFrom: {
      plans: {
        PROFESSIONAL: { monthlyCents: 5_500, annualCents: 55_000 },
        BUSINESS: { monthlyCents: 6_900, annualCents: 69_000 },
      },
      pass: { monthlyCents: 5_000, annualCents: 20_000 },
    },
  },
];

/** The list of a day (ISO); before the first one the first counts. */
export function eurPricesOn(
  day: string,
  lists: readonly EurPriceList[] = EUR_PRICE_LISTS
): EurPriceList {
  const begun = lists.filter((list) => list.from <= day.slice(0, 10));
  return begun.at(-1) ?? (lists[0] as EurPriceList);
}

/** The nearest whole euro, in cents: the rule for what has no price of its own in the list (Enterprise). */
export function eurPriceOf(usdCents: number, usdPerEur: string): number {
  return Math.round(usdCents / Number(usdPerEur) / 100) * 100;
}

const pricesOf = ({ plans, pass }: Pick<EurPriceList, 'plans' | 'pass'>): number[] =>
  [plans.PROFESSIONAL, plans.BUSINESS, pass].flatMap((p) => [p.monthlyCents, p.annualCents]);

/** The price that a list names for a dollar price that it was made from; null for any other amount. */
export function namedPriceOf(
  usdCents: number,
  list: Pick<EurPriceList, 'plans' | 'pass' | 'madeFrom'>
): number | null {
  const at = pricesOf(list.madeFrom).indexOf(usdCents);
  return pricesOf(list)[at] ?? null;
}

/** The dollar prices of today in the shape of `madeFrom`. */
export function dollarPricesNow(): EurPriceList['madeFrom'] {
  const of = (plan: EurPlan) => ({
    monthlyCents: PLAN_PRICING[plan].monthlyPriceCents,
    annualCents: PLAN_PRICING[plan].annualPriceCents,
  });
  return {
    plans: { PROFESSIONAL: of('PROFESSIONAL'), BUSINESS: of('BUSINESS') },
    pass: {
      monthlyCents: LARGE_MACHINE_PASS.monthlyPriceCents,
      annualCents: LARGE_MACHINE_PASS.annualPriceCents,
    },
  };
}

export interface PriceIn {
  currency: PriceCurrency;
  /** Without VAT. */
  cents: number;
  /** The rate of the euro list, also for the way back to dollars; null in dollars. */
  usdPerEur: string | null;
}

/**
 * A price of the dollar list as a customer of `billingCountry` pays it on `day` (ISO): the same in dollars, or the price of
 * the euro list of that day. Convert each unit price once, then multiply; never a sum.
 */
export function priceIn(
  usdCents: number,
  billingCountry: string | null | undefined,
  day: string
): PriceIn {
  if (currencyOf(billingCountry) === 'usd') {
    return { currency: 'usd', cents: usdCents, usdPerEur: null };
  }
  const list = eurPricesOn(day);
  const { usdPerEur } = list;
  const cents = namedPriceOf(usdCents, list) ?? eurPriceOf(usdCents, usdPerEur);
  return { currency: 'eur', cents, usdPerEur };
}

/** What a private customer pays for one licence with the VAT of a country; null without a rate for the day. */
export function eurFinalCents(netCents: number, vatCountry: string, day: string): number | null {
  const pct = euVatPct(vatCountry, day);
  return pct === null ? null : netCents + vatCents(netCents, pct);
}
