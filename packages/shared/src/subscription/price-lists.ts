/**
 * The nine price lists, all without VAT. The dollar list is the one that is edited; each other list is made from it at
 * one official rate of a named day: a plan by the rule for nice prices (`price-list-check.ts`; in version 1 to a round
 * price), everything else to a round price. It is a fixed list, never a daily rate.
 *
 * Amounts named `cents` are hundredths of the unit in every currency, the forint included, so an amount has the same
 * scale everywhere. A forint amount is always a multiple of 100 (`roundMoney`).
 *
 * To change prices, add a version with its first day; never edit a version that a customer could order from.
 * `price-lists.test.ts` fails when the dollar prices change and a list does not follow.
 */
import { YEAR_COSTS_MONTHS } from './constants.js';
import { euVatPct, vatCents } from './eu-vat.js';
import {
  EUR_PRICE_LISTS,
  type EurPlan,
  type EurPriceList,
  type EurTerm,
  type EurTermPrices,
  eurPriceOf,
  namedPriceOf,
} from './eur-prices.js';
import { eurServiceAmount } from './eur-services.js';
import { LIST_CURRENCIES, type ListCurrency, type ListSwitches, openLists } from './open-lists.js';

export * from './open-lists.js';

type UpperCased<T extends readonly string[]> = { readonly [K in keyof T]: Uppercase<T[K]> };
/** The same as an invoice, an offer and a form write them: ISO 4217 in upper case. */
export const LIST_CODES = [
  'EUR',
  'USD',
  'GBP',
  'AUD',
  'CAD',
  'NZD',
  'SGD',
  'HKD',
  'HUF',
] as const satisfies UpperCased<typeof LIST_CURRENCIES>;
export type ListCode = (typeof LIST_CODES)[number];

export interface CurrencyPriceList extends EurPriceList {
  currency: ListCurrency;
  /** Units of the currency for one euro, European Central Bank, on `rateDay`. */
  perEur: string;
  /** The amounts for `SERVICE_DOLLARS`, whole units, in the same order. Euros and dollars have their own source. */
  services?: readonly number[];
}

/** The dollar amounts of services, packages and thresholds that have a fixed figure in each list. */
export const SERVICE_DOLLARS: readonly number[] = [
  0.25, 1, 300, 1_000, 3_000, 4_000, 5_000, 7_499, 7_500, 9_900, 10_000, 15_000, 19_999, 25_000,
  29_999, 35_000, 50_000, 100_000, 250_000, 300_000, 375_000, 500_000,
] as const;

const DOLLARS_V1: EurPriceList['madeFrom'] = {
  plans: {
    PROFESSIONAL: { monthlyCents: 5_300, annualCents: 55_000 },
    BUSINESS: { monthlyCents: 6_700, annualCents: 70_000 },
  },
  pass: { monthlyCents: 5_000, annualCents: 20_000 },
};

/** A year costs ten months (`YEAR_COSTS_MONTHS`). */
const DOLLARS_V2: EurPriceList['madeFrom'] = {
  plans: {
    PROFESSIONAL: { monthlyCents: 5_500, annualCents: 55_000 },
    BUSINESS: { monthlyCents: 6_900, annualCents: 69_000 },
  },
  pass: DOLLARS_V1.pass,
};

/** The rates of all first versions are of one day, the one of the euro list, so that no list is dearer by its day. */
const V1 = {
  version: 1,
  from: '2026-12-23',
  usdPerEur: '1.069',
  rateDay: '2026-12-22',
  madeFrom: DOLLARS_V1,
} as const;

/** The second versions change the plans only. They keep the rates, so passes and services cost what they did. */
const V2 = { version: 2, from: '2026-12-24', madeFrom: DOLLARS_V2 } as const;

/** Whole units a month; the year is ten of them. */
const plansFor = (professional: number, business: number): CurrencyPriceList['plans'] => {
  const of = (month: number): EurTermPrices => ({
    monthlyCents: month * 100,
    annualCents: month * 100 * YEAR_COSTS_MONTHS,
  });
  return { PROFESSIONAL: of(professional), BUSINESS: of(business) };
};
const withSecond = (
  first: CurrencyPriceList,
  professional: number,
  business: number
): CurrencyPriceList[] => [first, { ...first, ...V2, plans: plansFor(professional, business) }];

export const PRICE_LISTS: Readonly<Record<ListCurrency, readonly CurrencyPriceList[]>> = {
  eur: EUR_PRICE_LISTS.map((list) => ({ ...list, currency: 'eur', perEur: '1' })),
  usd: withSecond({ ...V1, currency: 'usd', perEur: V1.usdPerEur, ...DOLLARS_V1 }, 55, 69),
  gbp: withSecond(
    {
      ...V1,
      currency: 'gbp',
      perEur: '0.83609',
      plans: {
        PROFESSIONAL: { monthlyCents: 4_100, annualCents: 43_000 },
        BUSINESS: { monthlyCents: 5_200, annualCents: 54_700 },
      },
      pass: { monthlyCents: 3_900, annualCents: 15_600 },
      services: [
        0.2, 0.78, 230, 780, 2_300, 3_100, 3_900, 5_900, 5_900, 7_700, 7_800, 11_700, 15_600,
        19_600, 23_000, 27_000, 39_000, 78_000, 196_000, 230_000, 290_000, 390_000,
      ],
    },
    45,
    55
  ),
  aud: withSecond(
    {
      ...V1,
      currency: 'aud',
      perEur: '1.6458',
      plans: {
        PROFESSIONAL: { monthlyCents: 8_200, annualCents: 84_700 },
        BUSINESS: { monthlyCents: 10_300, annualCents: 107_800 },
      },
      pass: { monthlyCents: 7_700, annualCents: 30_800 },
      services: [
        0.38, 1.54, 460, 1_540, 4_600, 6_200, 7_700, 11_500, 11_500, 15_000, 15_400, 23_000, 31_000,
        38_000, 46_000, 54_000, 77_000, 154_000, 380_000, 460_000, 580_000, 770_000,
      ],
    },
    85,
    109
  ),
  cad: withSecond(
    {
      ...V1,
      currency: 'cad',
      perEur: '1.5345',
      plans: {
        PROFESSIONAL: { monthlyCents: 7_600, annualCents: 78_900 },
        BUSINESS: { monthlyCents: 9_600, annualCents: 100_500 },
      },
      pass: { monthlyCents: 7_200, annualCents: 28_700 },
      services: [
        0.36, 1.44, 430, 1_440, 4_300, 5_700, 7_200, 10_800, 10_800, 14_000, 14_400, 21_500, 29_000,
        36_000, 43_000, 50_000, 72_000, 144_000, 360_000, 430_000, 540_000, 720_000,
      ],
    },
    79,
    99
  ),
  nzd: withSecond(
    {
      ...V1,
      currency: 'nzd',
      perEur: '1.987',
      plans: {
        PROFESSIONAL: { monthlyCents: 9_900, annualCents: 102_200 },
        BUSINESS: { monthlyCents: 12_500, annualCents: 130_100 },
      },
      pass: { monthlyCents: 9_300, annualCents: 37_200 },
      services: [
        0.46, 1.86, 560, 1_860, 5_600, 7_400, 9_300, 14_000, 14_000, 18_400, 18_600, 28_000, 37_000,
        46_000, 56_000, 65_000, 93_000, 186_000, 460_000, 560_000, 700_000, 930_000,
      ],
    },
    99,
    129
  ),
  sgd: withSecond(
    {
      ...V1,
      currency: 'sgd',
      perEur: '1.3909',
      plans: {
        PROFESSIONAL: { monthlyCents: 6_900, annualCents: 71_600 },
        BUSINESS: { monthlyCents: 8_700, annualCents: 91_100 },
      },
      pass: { monthlyCents: 6_500, annualCents: 26_000 },
      services: [
        0.33, 1.3, 390, 1_300, 3_900, 5_200, 6_500, 9_800, 9_800, 13_000, 13_000, 19_500, 26_000,
        33_000, 39_000, 46_000, 65_000, 130_000, 330_000, 390_000, 490_000, 650_000,
      ],
    },
    69,
    89
  ),
  hkd: withSecond(
    {
      ...V1,
      currency: 'hkd',
      perEur: '8.3749',
      plans: {
        PROFESSIONAL: { monthlyCents: 41_500, annualCents: 431_000 },
        BUSINESS: { monthlyCents: 52_500, annualCents: 548_500 },
      },
      pass: { monthlyCents: 39_000, annualCents: 156_500 },
      services: [
        1.96, 7.8, 2_350, 7_800, 23_500, 31_000, 39_000, 59_000, 59_000, 78_000, 78_000, 118_000,
        157_000, 196_000, 235_000, 270_000, 390_000, 780_000, 1_960_000, 2_350_000, 2_900_000,
        3_900_000,
      ],
    },
    429,
    539
  ),
  huf: withSecond(
    {
      ...V1,
      currency: 'huf',
      perEur: '366.55',
      plans: {
        PROFESSIONAL: { monthlyCents: 1_820_000, annualCents: 18_860_000 },
        BUSINESS: { monthlyCents: 2_300_000, annualCents: 24_000_000 },
      },
      pass: { monthlyCents: 1_710_000, annualCents: 6_860_000 },
      services: [
        86, 340, 103_000, 340_000, 1_030_000, 1_370_000, 1_700_000, 2_600_000, 2_600_000, 3_400_000,
        3_400_000, 5_100_000, 6_900_000, 8_600_000, 10_300_000, 12_000_000, 17_000_000, 34_000_000,
        86_000_000, 103_000_000, 130_000_000, 170_000_000,
      ],
    },
    18_900,
    23_900
  ),
};

/** The list of a day (ISO) in a currency; before the first one the first counts. */
export function priceListOn(
  currency: ListCurrency,
  day: string,
  lists: readonly CurrencyPriceList[] = PRICE_LISTS[currency]
): CurrencyPriceList {
  const begun = lists.filter((list) => list.from <= day.slice(0, 10));
  return begun.at(-1) ?? (lists[0] as CurrencyPriceList);
}

/** The list that an order or an offer was made with. */
export function priceListVersion(
  currency: ListCurrency,
  version: number,
  lists: readonly CurrencyPriceList[] = PRICE_LISTS[currency]
): CurrencyPriceList {
  const list = lists.find((entry) => entry.version === version);
  if (!list) throw new RangeError(`There is no ${currency} price list ${version}`);
  return list;
}

/** What one licence of a plan, or one large-machine pass, costs for a term. */
export function listPriceCents(
  list: CurrencyPriceList,
  item: EurPlan | 'pass',
  term: EurTerm
): number {
  const prices: EurTermPrices = item === 'pass' ? list.pass : list.plans[item];
  return term === 'annual' ? prices.annualCents : prices.monthlyCents;
}

// ---- Rounding ----

/** A unit price is a multiple of this, in units: about the worth of one euro, the step of the euro list, or less. */
const PRICE_STEP: Readonly<Partial<Record<ListCurrency, number>>> = { hkd: 5, huf: 100 };

/** Decimals of an amount that a customer pays. The forint has no coin or note below one, so none there. */
export const minorDigits = (currency: ListCurrency): 0 | 2 => (currency === 'huf' ? 0 : 2);

/** An amount in hundredths to the smallest unit of its currency, half away from zero. */
export function roundMoney(cents: number, currency: ListCurrency): number {
  const step = minorDigits(currency) === 0 ? 100 : 1;
  const size = Math.round(Math.abs(cents) / step) * step;
  return cents < 0 && size !== 0 ? -size : size;
}

/** VAT on a net amount, rounded once, to the smallest unit of the currency. A refund has exactly the VAT of its charge. */
export function vatInCurrency(netCents: number, pct: number, currency: ListCurrency): number {
  const net = Math.abs(netCents);
  const vat =
    minorDigits(currency) === 0
      ? vatCents(roundMoney(net, currency) / 100, pct) * 100
      : vatCents(net, pct);
  return netCents < 0 && vat !== 0 ? -vat : vat;
}

/**
 * A net price with the VAT of a country of the Union; null without a rate for the day. A net amount with a part of the
 * smallest unit (a share of a month) is rounded first, so net and VAT on the invoice add up to this.
 */
export function finalCents(
  netCents: number,
  vatCountry: string,
  day: string,
  currency: ListCurrency
): number | null {
  const pct = euVatPct(vatCountry, day);
  const net = roundMoney(netCents, currency);
  return pct === null ? null : net + vatInCurrency(net, pct, currency);
}

// ---- Amounts of the dollar list in another list ----

type Rates = Pick<CurrencyPriceList, 'currency' | 'perEur' | 'usdPerEur'>;

const exactAmount = (usd: number, { perEur, usdPerEur }: Rates): number =>
  (usd * Number(perEur)) / Number(usdPerEur);

/**
 * A unit price of the dollar list in another one: the price that stands there, and for one without its own (Enterprise)
 * the rate, to a round price. Multiply afterwards, never convert a sum.
 */
export function priceInList(
  usdCents: number,
  list: Rates & Pick<CurrencyPriceList, 'plans' | 'pass' | 'madeFrom'>
): number {
  if (list.currency === 'usd') return usdCents;
  const named = namedPriceOf(usdCents, list);
  if (named !== null) return named;
  if (list.currency === 'eur') return eurPriceOf(usdCents, list.usdPerEur);
  const step = (PRICE_STEP[list.currency] ?? 1) * 100;
  return Math.round(exactAmount(usdCents, list) / step) * step;
}

/** Two leading digits, as in the euro table; three where two would move the amount by more than this share. */
const SERVICE_DISTANCE = 0.02;

function cleanAmount(usd: number, list: Rates): number {
  const exact = exactAmount(usd, list);
  const two = Number(exact.toPrecision(2));
  const clean =
    Math.abs(two - exact) > exact * SERVICE_DISTANCE ? Number(exact.toPrecision(3)) : two;
  return roundMoney(clean * 100, list.currency) / 100;
}

/** The figure of a dollar amount for a service, a package or a threshold, in units; by the rule when no table has it. */
export function serviceAmount(
  usd: number,
  list: Rates & Pick<CurrencyPriceList, 'version' | 'services'>
): number {
  if (list.currency === 'usd') return usd;
  if (list.currency === 'eur') return eurServiceAmount(usd, list.version);
  return list.services?.[SERVICE_DOLLARS.indexOf(usd)] ?? cleanAmount(usd, list);
}

/**
 * What a number of Rediacc AI credits costs a business, without VAT. The price of 1,000 is made whole before anything is
 * multiplied, else an exact half would fall down.
 */
export const aiCreditsCents = (credits: number, list: CurrencyPriceList): number =>
  roundMoney((credits * Math.round(serviceAmount(1, list) * 100)) / 1_000, list.currency);

/** A decimal rate as a whole number of millionths. */
function millionths(rate: string): bigint {
  const [whole, part = ''] = rate.split('.');
  return BigInt(whole + part.padEnd(6, '0'));
}

/**
 * An amount that is no price (a credit, paid days, the base of a fee) from one list into another, at the rates of the
 * two lists and not of the market, half away from zero. For a price use `priceInList` or `serviceAmount`.
 */
export function convertCents(cents: number, from: Rates, to: Rates): number {
  if (from.currency === to.currency) return cents;
  // Through dollars, the list that both were made from, since the two may have rates of different days.
  const above = millionths(from.usdPerEur) * millionths(to.perEur);
  const step = minorDigits(to.currency) === 0 ? 100n : 1n;
  const below = millionths(from.perEur) * millionths(to.usdPerEur) * step;
  const rounded = Number(((2n * BigInt(Math.abs(cents)) * above + below) / (2n * below)) * step);
  return cents < 0 && rounded !== 0 ? -rounded : rounded;
}

// ---- Which lists a customer may choose ----

/**
 * The list of a new order or offer. Null when the chosen one is not open: the caller refuses then, because another
 * currency without a word would be another price than the one the customer saw.
 */
export function listForOrder(
  billingCountry: string | null | undefined,
  chosen: ListCurrency | null,
  switches: ListSwitches,
  day: string
): CurrencyPriceList | null {
  const open = openLists(billingCountry, switches);
  const currency = chosen ?? (open[0] as ListCurrency);
  return open.includes(currency) ? priceListOn(currency, day) : null;
}

/**
 * The currency of a renewal: the one of the subscription until the customer asks for another, also after a move and after
 * its list was switched off. Null when the one it asks for is not open. An issued offer keeps currency and version.
 */
export function currencyAtRenewal(
  current: ListCurrency,
  asked: ListCurrency | null,
  billingCountry: string | null | undefined,
  switches: ListSwitches
): ListCurrency | null {
  if (asked === null || asked === current) return current;
  return openLists(billingCountry, switches).includes(asked) ? asked : null;
}
