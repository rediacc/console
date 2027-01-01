/**
 * Which price lists are switched on (`lists` of `GET /pricing/vat` of the account server), for the menu "Location and language" and
 * the pages with prices. Without an answer, or with every switch off, each country has the list of today.
 *
 * It never names the tables of the prices: the menu stands on every page, and most of them show no price.
 */

import type { RateFile } from '@rediacc/shared/subscription/hint-rates';
import {
  LIST_CURRENCIES,
  type ListSwitches,
  openLists,
} from '@rediacc/shared/subscription/open-lists';
import type { PlaceStore } from './place-store';

const PRICES_PATH = '/account/api/v1/pricing/vat';

/** What the server says beside the lists, only while one is on. */
export interface PaymentFacts {
  /** By list: the countries where each payment costs a fee, so that an order is by the year. */
  yearlyOnly?: Readonly<Partial<Record<string, readonly string[]>>>;
  /** For the amount in local money. */
  hintRates?: RateFile;
}

interface Answer extends PaymentFacts {
  lists: readonly unknown[];
  first: ListSwitches['first'];
}

/** Null when the server did not answer. */
async function switchedOn(fetchImpl: typeof fetch): Promise<Answer | null> {
  try {
    const res = await fetchImpl(PRICES_PATH);
    if (!res.ok) return null;
    const { lists, firstLists, yearlyOnly, hintRates } = (await res.json()) as PaymentFacts & {
      lists?: unknown;
      firstLists?: ListSwitches['first'];
    };
    return { lists: Array.isArray(lists) ? lists : [], first: firstLists, yearlyOnly, hintRates };
  } catch {
    return null;
  }
}

const asked = new WeakMap<PlaceStore, Promise<void>>();
const facts = new WeakMap<PlaceStore, PaymentFacts>();

/** Empty before the answer, and while no list is on. */
export const paymentFacts = (store: PlaceStore): PaymentFacts => facts.get(store) ?? {};

/** Tells the store which lists are open. The server is asked once for each page, and again after it did not answer. */
export function loadOpenLists(store: PlaceStore, fetchImpl: typeof fetch = fetch): Promise<void> {
  const known = asked.get(store);
  if (known !== undefined) return known;
  const loading = switchedOn(fetchImpl).then((on) => {
    if (on === null) {
      asked.delete(store);
      return;
    }
    const names = LIST_CURRENCIES.filter((currency) => on.lists.includes(currency));
    if (names.length === 0) return;
    const switches: ListSwitches = {
      ...Object.fromEntries(names.map((currency) => [currency, true])),
      first: on.first,
    };
    facts.set(store, { yearlyOnly: on.yearlyOnly, hintRates: on.hintRates });
    store.setOpenLists((country) => openLists(country, switches));
  });
  asked.set(store, loading);
  return loading;
}
