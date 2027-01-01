/**
 * Who buys: a business sees the price list of its location without VAT (euros in Europe, dollars elsewhere, or another
 * list that is open there and chosen), a private person in the EU the total price in euros with VAT. The page is written
 * in dollars, and every other amount is read from the module of the price lists (@rediacc/shared/subscription/price-lists).
 *
 * Who buys lives in the address of the page (`?buyer=consumer&country=FR`) and nowhere on the device, so it survives a
 * reload and a shared link. The country is the location of the visitor, which the menu in the header and the page on
 * availability set too (utils/place-store.ts); one in a shared link is shown and changes no choice. The euro prices and the rate are the ones an order placed now gets (`GET /pricing/vat` of the
 * account server). When that answer is missing the page shows no figure, because a guessed total would be a wrong price.
 */

import { chosenAt, placeEntry, type VisitorChoice } from '@rediacc/shared/locale/visitor-place';
import { isEuCountry, vatCents } from '@rediacc/shared/subscription/eu-vat';
import { dollarPricesNow, type EurPriceList } from '@rediacc/shared/subscription/eur-prices';
import type { LocalHint } from '@rediacc/shared/subscription/hint-rates';
import {
  ALL_LISTS_OFF,
  type CurrencyPriceList,
  EURO_BILLING_COUNTRIES,
  type ListCurrency,
  type ListSwitches,
  minorDigits,
  openLists,
  priceInList,
  priceListOn,
} from '@rediacc/shared/subscription/price-lists';
import { moneyFormatter as amounts } from '../../utils/money';
import { loadOpenLists, paymentFacts } from '../../utils/open-lists';
import {
  isOwnSearch,
  type PlaceStore,
  placeStore,
  setChoiceOnLinks,
  writeOwnSearch,
} from '../../utils/place-store';

export type Buyer = 'business' | 'consumer';

export interface BuyerChoice {
  buyer: Buyer;
  /** ISO 3166-1 alpha-2, or null while nothing is known. */
  country: string | null;
}

/** The euro prices of private customers without VAT, from the server that takes the order. */
export interface EurPrices {
  plans: EurPriceList['plans'];
  pass: EurPriceList['pass'];
}

/** The euro prices, and the percent a private order gets by country; null where an order is refused today. */
export interface PrivateTerms {
  eur: EurPrices;
  rates: Readonly<Record<string, number | null>>;
}

/** What the buyer pays, and the price list it is read from. */
export type VatView = {
  list: CurrencyPriceList;
  /** Each payment costs a fee where the buyer is, so an order is by the year. */
  yearly?: true;
  /** The same buyer could pay in euros without that fee, and so by the month. */
  eurosMonthly?: true;
} & (
  | { state: 'net' }
  | { state: 'gross'; pct: number; eur: EurPrices }
  | { state: 'choose' | 'outside' | 'refused' | 'loading' | 'failed' }
);

/** The list of today in a currency. */
export const listToday = (currency: ListCurrency): CurrencyPriceList =>
  priceListOn(currency, new Date().toISOString());

/** The list while the switches of the server are not known. */
const NO_LIST_OPEN: ListCurrency = 'usd';

/** A business whose location nobody knows: what the page is written in. */
export const dollarView = (): VatView => ({ state: 'net', list: listToday('usd') });

export function buyerFromSearch(search: string): BuyerChoice {
  const params = new URLSearchParams(search);
  if (params.get('buyer') !== 'consumer') return { buyer: 'business', country: null };
  const code = params.get('country')?.trim().toUpperCase() ?? '';
  return { buyer: 'consumer', country: /^[A-Z]{2}$/.test(code) ? code : null };
}

export function searchWithBuyer(search: string, choice: BuyerChoice): string {
  const params = new URLSearchParams(search);
  params.delete('buyer');
  params.delete('country');
  if (choice.buyer === 'consumer') {
    params.set('buyer', 'consumer');
    if (choice.country) params.set('country', choice.country);
  }
  const next = params.toString();
  return next ? `?${next}` : '';
}

export function vatView(
  choice: BuyerChoice,
  terms: PrivateTerms | 'failed' | null,
  list: CurrencyPriceList
): VatView {
  if (choice.buyer === 'business') return { state: 'net', list };
  if (!choice.country) return { state: 'choose', list };
  if (!isEuCountry(choice.country)) return { state: 'outside', list };
  if (terms === null) return { state: 'loading', list };
  if (terms === 'failed') return { state: 'failed', list };
  const pct = terms.rates[choice.country];
  return typeof pct === 'number'
    ? { state: 'gross', pct, eur: terms.eur, list }
    : { state: 'refused', list };
}

const pricesOf = ({ plans, pass }: EurPrices) =>
  [plans.PROFESSIONAL, plans.BUSINESS, pass].flatMap((p) => [p.monthlyCents, p.annualCents]);

/** The euro price of the list that stands for a dollar price of the list; null for any other amount, never a guess. */
export function euroPriceOf(usdCents: number, eur: EurPrices): number | null {
  const at = pricesOf(dollarPricesNow()).indexOf(usdCents);
  return at < 0 ? null : (pricesOf(eur)[at] ?? null);
}

/** A net dollar price in cents as this buyer pays it, in its list or in euros with VAT; null without a figure to show. */
export function shownCents(netUsdCents: number, view: VatView): number | null {
  if (view.state === 'net') return priceInList(netUsdCents, view.list);
  if (view.state !== 'gross') return null;
  const net = euroPriceOf(netUsdCents, view.eur);
  return net === null ? null : net + vatCents(net, view.pct);
}

export interface SelfServePrice {
  billing: 'monthly' | 'annual';
  pricePerPeriodCents: number;
  monthlyPerYearCents?: number;
}

/** What a private person pays for `licences` of a plan, in euro cents with VAT; null for a plan it cannot order. */
export function privatePrice(
  tier: string,
  licences: number,
  billing: SelfServePrice['billing'],
  view: Extract<VatView, { state: 'gross' }>
): SelfServePrice | null {
  if (tier !== 'PROFESSIONAL' && tier !== 'BUSINESS') return null;
  const { monthlyCents, annualCents } = view.eur.plans[tier];
  const total = (net: number) => net + vatCents(net, view.pct);
  return billing === 'monthly'
    ? { billing, pricePerPeriodCents: total(monthlyCents * licences) }
    : {
        billing,
        pricePerPeriodCents: total(annualCents * licences),
        monthlyPerYearCents: total(monthlyCents * licences) * 12,
      };
}

/** What stands where a figure would be. */
export const NO_FIGURE = '…';

export interface BuyerMoney {
  /** A net dollar price in cents, as the buyer pays it. */
  (netUsdCents: number, view: VatView): string;
  /** An amount that is already what the buyer pays. */
  paid(cents: number, view: VatView): string;
  /** Nothing to pay: "$0" or "€0". It holds for every buyer, also where no other figure is shown. */
  zero(view: VatView): string;
}

/** Prices without VAT are whole units; a total with VAT has the cents of its currency. */
export function moneyFormatter(lang: string): BuyerMoney {
  const known = new Map<string, (amount: number) => string>();
  const format = (currency: ListCurrency, digits: number, amount: number): string => {
    const key = `${currency}${digits}`;
    const formatter =
      known.get(key) ??
      amounts(lang, {
        currency: currency.toUpperCase(),
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
    known.set(key, formatter);
    return formatter(amount);
  };
  const paid = (cents: number, { state, list: { currency } }: VatView) =>
    format(currency, state === 'gross' ? minorDigits(currency) : 0, cents / 100);
  const zero = ({ list }: VatView) => format(list.currency, 0, 0);
  const show = (netUsdCents: number, view: VatView) => {
    if (netUsdCents === 0) return zero(view);
    const shown = shownCents(netUsdCents, view);
    return shown === null ? NO_FIGURE : paid(shown, view);
  };
  return Object.assign(show, { paid, zero });
}

/** `{0}` and `{1}` of a sentence replaced by its amounts. */
export function fillAmounts(template: string, amounts: readonly string[]): string {
  return template.replace(/\{(\d)\}/g, (_m, i: string) => amounts[Number(i)] ?? '');
}

/** So long the page waits for the location and the lists before it shows the dollars that it is written in. */
const SETTLE_MS = 5_000;

export interface Wanted {
  country?: string;
  currency?: ListCurrency;
}

export interface BuyerStore {
  choice(): BuyerChoice;
  view(): VatView;
  /** About what an amount of the view is in the money of the location; null where there is no honest answer. */
  hint(shownCents: number): LocalHint | null;
  /** The list of the buyer, for prices that stand without VAT for everybody (Enterprise, a comparison, a service). */
  list(): CurrencyPriceList;
  /** Whether a country whose orders are in euros today may order in another list too. */
  euroCountriesMayChoose(): boolean;
  /** Whether the location and the open lists are known, or did not arrive in time. Until then a price may not apply. */
  isSettled(): boolean;
  /**
   * What an estimate or an offer is asked for, so that it has the currency of this page. The server refuses a list that is
   * not open to the country, so a currency goes along only when it was chosen for a known one.
   */
  wanted(): Wanted;
  /**
   * The currency in which the server answered `asked`. It counts for the whole page while the page itself cannot know it: the
   * location is unknown here but not there, or the switches of the lists did not arrive.
   */
  answered(asked: Wanted, currency: ListCurrency): void;
  choose(change: Partial<BuyerChoice>): Promise<void>;
  subscribe(listener: () => void): void;
}

export function createBuyerStore(options: {
  fetchImpl: typeof fetch;
  ratesUrl: string;
  search: string;
  place: PlaceStore;
  replaceSearch: (search: string) => void;
  /** Without them, the lists that the store of the location has. */
  switches?: ListSwitches;
  /** Resolves with the location and the lists; without it the store counts as settled. */
  ready?: () => Promise<unknown>;
}): BuyerStore {
  const { fetchImpl, ratesUrl, place, replaceSearch, switches } = options;
  if (switches) place.setOpenLists((country) => openLists(country, switches));
  let search = options.search;
  let choice = buyerFromSearch(search);
  let terms: PrivateTerms | 'failed' | null = null;
  let loading: Promise<void> | null = null;
  const listeners: (() => void)[] = [];
  const tell = () => {
    for (const listener of listeners) listener();
  };

  async function loadTerms(): Promise<void> {
    try {
      const res = await fetchImpl(ratesUrl);
      if (!res.ok) throw new Error('no rates');
      const body = (await res.json()) as {
        eur?: EurPrices;
        rates: { country: string; consumerPct: number | null }[];
      };
      // An answer without the euro prices shows no figure instead of a dollar one.
      if (!body.eur) throw new Error('no euro prices');
      terms = {
        eur: body.eur,
        rates: Object.fromEntries(body.rates.map((r) => [r.country, r.consumerPct])),
      };
    } catch {
      terms = 'failed';
      // The next choice asks again.
      loading = null;
    }
  }

  async function proposeCountry(): Promise<void> {
    const { country } = await place.ready();
    if (country && choice.buyer === 'consumer' && !choice.country) set({ country });
  }

  let told: { country: string | null; currency: ListCurrency } | null = null;

  const country = () => {
    const named = choice.buyer === 'consumer' ? choice.country : null;
    return named ?? place.state().place.country;
  };

  /** The same with a part that is a place of its own: it has other lists, and may not order what the rest of its country may. */
  const entry = (at: string | null): string | null => {
    const known = placeEntry(place.state().place);
    return at && known?.startsWith(at) ? known : at;
  };

  /**
   * A private person in the EU reads euros also after another list was chosen: the regulation of Estonia quoted in
   * @rediacc/shared/subscription/eur-prices asks for the final price in euros.
   */
  function list(): CurrencyPriceList {
    const at = country();
    if (choice.buyer === 'consumer' && isEuCountry(at ?? '')) return listToday('eur');
    const { currency, source } = place.currencyFor(entry(at));
    if (told && told.country === at && source !== 'chosen') return listToday(told.currency);
    return listToday((currency as ListCurrency | null) ?? NO_LIST_OPEN);
  }

  function wanted(): Wanted {
    const at = country();
    if (!at) return {};
    const { source } = place.currencyFor(entry(at));
    const isChosen = choice.buyer === 'business' && source === 'chosen';
    return { country: entry(at) ?? at, ...(isChosen && { currency: list().currency }) };
  }

  function set(change: Partial<BuyerChoice>): void {
    choice = { ...choice, ...change };
    search = searchWithBuyer(search, choice);
    replaceSearch(search);
    tell();
  }

  async function show(change: Partial<BuyerChoice>): Promise<void> {
    set(change);
    if (choice.buyer === 'business') return;
    if (terms === 'failed') terms = null;
    loading ??= loadTerms();
    await Promise.all([loading, choice.country ? undefined : proposeCountry()]);
    tell();
  }

  /** Loaded with the first answer that has rates: with every list off, no page needs it. */
  let hintOf: typeof import('@rediacc/shared/subscription/hint-rates').hintOf | null = null;
  let isHintAsked = false;
  async function loadHints(): Promise<void> {
    if (isHintAsked || !paymentFacts(place).hintRates) return;
    isHintAsked = true;
    try {
      ({ hintOf } = await import('@rediacc/shared/subscription/hint-rates'));
      tell();
    } catch {
      // The page is right without it, and the next choice asks again.
      isHintAsked = false;
    }
  }

  function view(): VatView {
    const shown = vatView(choice, terms, list());
    const at = country()?.slice(0, 2) ?? '';
    const { yearlyOnly } = paymentFacts(place);
    if (!yearlyOnly?.[shown.list.currency]?.includes(at)) return shown;
    const eurosMonthly =
      place.currencyFor(entry(country())).open.includes('eur') && !yearlyOnly.eur?.includes(at);
    return { ...shown, yearly: true, ...(eurosMonthly && { eurosMonthly }) };
  }

  let isSettled = options.ready === undefined;
  const settle = () => {
    if (isSettled) return;
    isSettled = true;
    tell();
  };
  if (options.ready) {
    setTimeout(settle, SETTLE_MS);
    void options.ready().then(settle, settle);
  }

  function hint(cents: number): LocalHint | null {
    const at = country();
    const file = paymentFacts(place).hintRates;
    if (!hintOf || !file) return null;
    const { currency } = list();
    const open = place.currencyFor(entry(at)).open as ListCurrency[];
    const today = new Date().toISOString().slice(0, 10);
    return hintOf({ cents, currency, country: at, open, file, today });
  }

  // A guess that arrives late, or a currency, must not replace the country of a shared link.
  const placeChosen = () => {
    const { place: id, placeAt } = place.state().choice;
    return `${id} ${placeAt}`;
  };
  let chosen = placeChosen();
  place.subscribe((reason) => {
    // The page knows the lists of a known country by itself now.
    if (reason === 'lists' && told?.country) told = null;
    const before = chosen;
    chosen = placeChosen();
    void loadHints();
    if (reason === 'choice' && chosen !== before) {
      void show({ country: place.state().place.country });
    } else tell();
  });

  // The menu may have loaded the answer before this store was there.
  void loadHints();

  return {
    choice: () => choice,
    view,
    hint,
    list,
    euroCountriesMayChoose: () =>
      EURO_BILLING_COUNTRIES.some((at) => place.currencyFor(at).open.length > 1),
    isSettled: () => isSettled,
    wanted,
    answered(asked, currency) {
      const at = country();
      if (choice.buyer !== 'business' || asked.currency || (asked.country ?? null) !== entry(at))
        return;
      if (list().currency === currency) return;
      told = { country: at, currency };
      tell();
    },
    subscribe: (listener) => void listeners.push(listener),
    async choose(change) {
      const shown = show(change);
      if (change.country !== undefined) place.choosePlace(change.country);
      await shown;
    },
  };
}

/**
 * The choice that goes to the portal with an order. A private person in the EU read a total in euros, so the order starts in
 * euros, whatever list was chosen before.
 */
export function orderChoice(store: BuyerStore, choice: VisitorChoice): VisitorChoice {
  const { buyer, country } = store.choice();
  return buyer === 'consumer' && isEuCountry(country ?? '')
    ? { ...choice, ...chosenAt({ currency: store.list().currency }) }
    : choice;
}

let pageStore: BuyerStore | null = null;

/** The one choice of the page, shared by the plan table and the calculator. */
export function buyerStore(): BuyerStore {
  if (!pageStore) {
    const place = placeStore();
    const { search } = window.location;
    const { buyer } = buyerFromSearch(search);
    pageStore = createBuyerStore({
      fetchImpl: window.fetch.bind(window),
      ratesUrl: `${window.location.origin}/account/api/v1/pricing/vat`,
      search: isOwnSearch() ? searchWithBuyer(search, { buyer, country: null }) : search,
      place,
      replaceSearch: writeOwnSearch,
      // The menu may have been opened, and have loaded the switches, before this ran.
      switches: place.state().currency.open.length > 0 ? undefined : ALL_LISTS_OFF,
      ready: () => Promise.all([place.ready(), loadOpenLists(place)]),
    });
    if (buyer === 'consumer') void pageStore.choose({});
    const store = pageStore;
    setChoiceOnLinks((carried) => orderChoice(store, carried));
    // Without an answer about the lists the next choice asks again.
    place.subscribe((reason) => reason === 'choice' && void loadOpenLists(place));
    void place.ready();
    void loadOpenLists(place);
  }
  return pageStore;
}
