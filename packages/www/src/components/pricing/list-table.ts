/** The words of the table with every price list (PricingListTable.astro), apart from the page so that a test can read them. */
import {
  LIST_CURRENCIES,
  type ListCurrency,
  type ListSwitches,
  openLists,
} from '@rediacc/shared/subscription/price-lists';
import { moneyFormatter } from '../../utils/money';
import { planPriceCents } from '../pricing-plans';
import { publishedListPlaces } from './price-offers';

/** Where a list is open. `{{country}}` is the one country outside of the Union that has it as its own. */
export interface WhereText {
  everywhere: string;
  union: string;
  unionAnd: string;
  europe: string;
  others: string;
}

export interface ListRow {
  /** "Pound sterling (GBP)" */
  currency: string;
  where: string;
  /** Every country where we sell: the page that lists them says which. */
  isEverywhere: boolean;
  /** In the order of `LIST_COLUMNS`. */
  prices: string[];
}

/** Every price that the page names. Enterprise is sold by the year only. */
export const LIST_COLUMNS = [
  { plan: 'PROFESSIONAL', term: 'monthly' },
  { plan: 'PROFESSIONAL', term: 'annual' },
  { plan: 'BUSINESS', term: 'monthly' },
  { plan: 'BUSINESS', term: 'annual' },
  { plan: 'ENTERPRISE', term: 'annual' },
] as const;

const ALL_ON: ListSwitches = Object.fromEntries(LIST_CURRENCIES.map((list) => [list, true]));
/** Every list is open exactly in the European Economic Area and the parts of its states. */
const isInUnion = (country: string): boolean =>
  openLists(country, ALL_ON).length === LIST_CURRENCIES.length;

function whereOf(
  places: readonly string[],
  countries: number,
  where: WhereText,
  countryName: (country: string) => string
): string {
  if (places.length === countries) return where.everywhere;
  if (!places.some(isInUnion)) return where.others;
  const outside = places.filter((country) => !isInUnion(country));
  const [home, ...more] = outside;
  if (more.length > 0) return where.europe;
  return home ? where.unionAnd.replace('{{country}}', countryName(home)) : where.union;
}

/** One row for each list that is open somewhere. */
export function listRows(
  lang: string,
  where: WhereText,
  countryName: (country: string) => string,
  switches?: ListSwitches
): ListRow[] {
  const names = new Intl.DisplayNames([lang], { type: 'currency' });
  const lists = publishedListPlaces(switches);
  const countries = new Set(lists.flatMap(({ places }) => places)).size;
  const priceIn = (currency: ListCurrency) => {
    const code = currency.toUpperCase();
    // A net price of the lists is a whole unit in every currency.
    const money = moneyFormatter(lang, { currency: code, maximumFractionDigits: 0 });
    return LIST_COLUMNS.map(({ plan, term }) => money(planPriceCents(plan, term, currency) / 100));
  };
  return lists.map(({ currency, places }) => ({
    currency: `${names.of(currency.toUpperCase())} (${currency.toUpperCase()})`,
    where: whereOf(places, countries, where, countryName),
    isEverywhere: places.length === countries,
    prices: priceIn(currency),
  }));
}
