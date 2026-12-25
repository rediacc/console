/**
 * Where each price list is open, for the readers that cannot ask the server: the structured data and the table for a browser
 * without script. A module of the build only, as it reads the whole data of the page on availability.
 */

import {
  EURO_BILLING_COUNTRIES,
  LIST_CURRENCIES,
  type ListCurrency,
  type ListSwitches,
  openLists,
} from '@rediacc/shared/subscription/price-lists';
import { publishedLists } from '../../config/location-switches';
import { AVAILABILITY } from '../../utils/availability-data';
import { REGION_COUNTRIES } from '../../utils/region-countries';
import { usdInList } from '../pricing-plans';
import { MONTHLY_PLACES } from './monthly-places';

/** Every country that an address can have, as the page on availability names them. */
const COUNTRIES: readonly string[] = [...new Set(Object.values(REGION_COUNTRIES).flat())].sort(
  (a, b) => a.localeCompare(b)
);
/** A company there gets nothing from us directly. */
const NOT_SOLD: ReadonlySet<string> = new Set(['closed', 'not_yet', 'reseller']);

/** The countries where a company can order from us, by the data of the last run of its generator. */
export function soldPlaces(): string[] {
  const states = new Map(
    AVAILABILITY.countries
      .filter(({ area }) => area === '')
      .map(({ country, companies }) => [country, companies])
  );
  return COUNTRIES.filter((country) => !NOT_SOLD.has(states.get(country) ?? states.get('*') ?? ''));
}

/** The lists that are open somewhere, each with its countries. The website is one static file for all of them. */
export function publishedListPlaces(
  switches: ListSwitches = publishedLists()
): { currency: ListCurrency; places: readonly string[] }[] {
  const open = soldPlaces().map((country) => ({ country, lists: openLists(country, switches) }));
  return LIST_CURRENCIES.map((currency) => ({
    currency,
    places: open.filter(({ lists }) => lists.includes(currency)).map(({ country }) => country),
  })).filter(({ places }) => places.length > 0);
}

export interface ListOffer {
  price: number;
  priceCurrency: string;
  billingDuration: string;
  region: { eligibleRegion?: readonly string[]; ineligibleRegion?: readonly string[] };
}

/** Named by the shorter side; a list that is open everywhere names no country. */
function regionOf(places: readonly string[]): ListOffer['region'] {
  if (places.length <= COUNTRIES.length / 2) return { eligibleRegion: places };
  const others = COUNTRIES.filter((country) => !places.includes(country));
  return others.length > 0 ? { ineligibleRegion: others } : {};
}

/** A plan with its dollar price as the page is written. `yearlyPrice`: a plan that is sold by the month as well. */
export interface OfferedPlan {
  price: number;
  billingDuration: string;
  yearlyPrice?: number;
}

/**
 * The offers of a plan for the structured data: one for each list with its countries, never one by visitor. A price for a month
 * stands only where the page shows one. While no list is switched on these are the two offers of the first day.
 */
export function planOffers(
  { price, billingDuration, yearlyPrice }: OfferedPlan,
  switches: ListSwitches = publishedLists()
): ListOffer[] {
  const offer = (
    currency: ListCurrency,
    region: ListOffer['region'],
    usd = price,
    duration = billingDuration
  ): ListOffer => ({
    price: usdInList(usd, currency),
    priceCurrency: currency.toUpperCase(),
    billingDuration: duration,
    region,
  });
  if (Object.keys(switches).length === 0) {
    return [
      offer('usd', { ineligibleRegion: EURO_BILLING_COUNTRIES }),
      offer('eur', { eligibleRegion: EURO_BILLING_COUNTRIES }),
    ];
  }
  return publishedListPlaces(switches).flatMap(({ currency, places }) => {
    if (yearlyPrice === undefined) return [offer(currency, regionOf(places))];
    const monthly = places.filter((country) => MONTHLY_PLACES[currency].includes(country));
    return [
      offer(currency, regionOf(places), yearlyPrice, 'P1Y'),
      ...(monthly.length > 0 ? [offer(currency, regionOf(monthly))] : []),
    ];
  });
}
