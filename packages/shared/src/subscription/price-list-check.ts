/**
 * The look at the price lists each week, and the rule for nice prices that a new version of a list is made with.
 *
 * A list is a fixed list, so with time it drifts away from the dollar list that it was made from: its customers then pay
 * noticeably more or less than the others. Nothing here changes a price. A person adds a version (`price-lists.ts`).
 */

import { YEAR_COSTS_MONTHS } from './constants.js';
import type { EurPlan, EurPriceList, EurTermPrices } from './eur-prices.js';
import type { RateFile } from './hint-rates.js';
import {
  type CurrencyPriceList,
  type ListCurrency,
  PRICE_LISTS,
  priceListOn,
} from './price-lists.js';

/** A list farther than this from the dollar list, in percent, is reported. */
export const LIST_MOVE_PCT = 5;
/** Nearer than this, a report is forgotten. The gap keeps a list that swings around the limit from being reported each time. */
const LIST_NEAR_PCT = 4;
/** More new versions than this in twelve months would make a price that nobody can rely on. */
export const LIST_CHANGES_A_YEAR = 2;

/** Official rates of one day, both for one euro (European Central Bank). */
export interface ListRateDay {
  /** ISO day. */
  day: string;
  perEur: string;
  usdPerEur: string;
}

const PLANS: readonly EurPlan[] = ['PROFESSIONAL', 'BUSINESS'] as const;

/** The rates of a list out of the official ones of a day; null when the bank has none for it. */
export function rateDayOf(currency: ListCurrency, { day, perEur }: RateFile): ListRateDay | null {
  const own = currency === 'eur' ? '1' : perEur[currency];
  const { usd } = perEur;
  return own && usd ? { day, perEur: own, usdPerEur: usd } : null;
}

/** What takes the place of the unit: a hundred forint are about a quarter of a euro. */
const NICE_UNIT: Readonly<Partial<Record<ListCurrency, number>>> = { huf: 100 };

/**
 * The nearest nice price of a month: it ends in 5 or 9 below 100 units, and in 9 from there on. Of two that are as near,
 * the lower one.
 */
export function niceMonthCents(exactCents: number, currency: ListCurrency): number {
  const unit = (NICE_UNIT[currency] ?? 1) * 100;
  const exact = exactCents / unit;
  const ten = Math.floor(exact / 10) * 10;
  const nice = [ten - 1, ...(exact < 100 ? [ten + 5] : []), ten + 9].filter((price) => price > 0);
  const nearest = nice.reduce((best, price) =>
    Math.abs(price - exact) < Math.abs(best - exact) ? price : best
  );
  return nearest * unit;
}

type Rates = Pick<CurrencyPriceList, 'currency' | 'perEur' | 'usdPerEur'>;
const atRate = (usdCents: number, { perEur, usdPerEur }: Rates): number =>
  (usdCents * Number(perEur)) / Number(usdPerEur);

/** The plan prices of a list out of the dollar prices: a nice month, and a year for ten of them. */
export function nicePlans(rates: Rates, { plans }: Pick<EurPriceList['madeFrom'], 'plans'>) {
  const of = (plan: EurPlan): EurTermPrices => {
    const monthlyCents = niceMonthCents(atRate(plans[plan].monthlyCents, rates), rates.currency);
    return { monthlyCents, annualCents: monthlyCents * YEAR_COSTS_MONTHS };
  };
  return {
    PROFESSIONAL: of('PROFESSIONAL'),
    BUSINESS: of('BUSINESS'),
  } satisfies CurrencyPriceList['plans'];
}

export interface ListLook {
  /** The version that was looked at. */
  version: number;
  /** How far the list is from the dollar list at the rate of the day, in percent, for the plan farthest away. Below zero: cheaper. */
  movePct: number;
  plan: EurPlan;
  /** Farther than `LIST_MOVE_PCT`. */
  away: boolean;
  /** Ready prices for a new version, by the rule for nice prices at the rate of the day. */
  prices: CurrencyPriceList['plans'];
  /** False when the rule gives the prices that the list has already. */
  changes: boolean;
  /** The versions of the last twelve months; the first one is the beginning of a list and no change. */
  changesInAYear: number;
}

/** One digit after the point: the figure that a person reads is the one that decides. */
const tenth = (pct: number): number => Math.round(pct * 10) / 10 + 0;

const aYearBefore = (today: string): string =>
  `${Number(today.slice(0, 4)) - 1}${today.slice(4, 10)}`;

/** Compares the list of `today` (ISO) with the dollar list of that day, at the rates of a bank day. */
export function checkList(
  currency: ListCurrency,
  rate: ListRateDay,
  today: string,
  lists: readonly CurrencyPriceList[] = PRICE_LISTS[currency]
): ListLook {
  const list = priceListOn(currency, today, lists);
  const dollars = priceListOn('usd', today);
  const rates: Rates = { currency, perEur: rate.perEur, usdPerEur: rate.usdPerEur };
  const distances = PLANS.flatMap((plan) =>
    (['monthlyCents', 'annualCents'] as const).map((term) => ({
      plan,
      movePct:
        currency === 'usd'
          ? 0
          : tenth((list.plans[plan][term] / atRate(dollars.plans[plan][term], rates) - 1) * 100),
    }))
  );
  const farthest = distances.reduce((most, entry) =>
    Math.abs(entry.movePct) > Math.abs(most.movePct) ? entry : most
  );
  const prices = currency === 'usd' ? list.plans : nicePlans(rates, dollars);
  const since = aYearBefore(today);
  return {
    version: list.version,
    ...farthest,
    away: Math.abs(farthest.movePct) > LIST_MOVE_PCT,
    prices,
    changes: PLANS.some(
      (plan) =>
        prices[plan].monthlyCents !== list.plans[plan].monthlyCents ||
        prices[plan].annualCents !== list.plans[plan].annualCents
    ),
    changesInAYear: lists.filter(
      ({ version, from }) => version > 1 && from > since && from <= today.slice(0, 10)
    ).length,
  };
}

/** A report comes back only for another version, other ready prices, the other side, or a distance that grew by a whole percent. */
const GROWN_BY_PCT = 1;

export interface ReportedMove {
  version: number;
  movePct: number;
  /** `readyOf` the prices. */
  ready: string;
}

/** The ready prices as one value; the year follows from the month. */
export const readyOf = ({ prices }: Pick<ListLook, 'prices'>): string =>
  PLANS.map((plan) => prices[plan].monthlyCents).join('/');

/** Whether a report is over: the list is clearly near, or inside the limit on the other side. */
export const isNearAgain = (movePct: number, reportedPct: number): boolean =>
  Math.abs(movePct) < LIST_NEAR_PCT ||
  (Math.abs(movePct) <= LIST_MOVE_PCT && Math.sign(movePct) !== Math.sign(reportedPct));

/** Whether a distance is news. `reported`: the last one that was reported, forgotten once it is over (`isNearAgain`). */
export function isWorthReporting(look: ReportedMove, reported: ReportedMove | null): boolean {
  if (Math.abs(look.movePct) <= LIST_MOVE_PCT) return false;
  if (reported?.version !== look.version || reported.ready !== look.ready) return true;
  if (Math.sign(reported.movePct) !== Math.sign(look.movePct)) return true;
  return Math.abs(look.movePct) >= Math.abs(reported.movePct) + GROWN_BY_PCT;
}
