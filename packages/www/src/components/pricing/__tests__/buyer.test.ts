import { PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import { EU_COUNTRIES } from '@rediacc/shared/subscription/eu-vat';
import { EUR_PRICE_LISTS } from '@rediacc/shared/subscription/eur-prices';
import { priceListOn } from '@rediacc/shared/subscription/price-lists';
import { describe, expect, it, vi } from 'vitest';
import { createPlaceStore } from '../../../utils/place-store';
import {
  buyerFromSearch,
  createBuyerStore,
  fillAmounts,
  privatePrice,
  searchWithBuyer,
  shownCents,
  vatView,
} from '../buyer';

const EUR = EUR_PRICE_LISTS.at(-1) as (typeof EUR_PRICE_LISTS)[number];
const MONTH = PLAN_PRICING.PROFESSIONAL.monthlyPriceCents;
/** The two lists of today. */
const EURO_LIST = priceListOn('eur', new Date().toISOString());
const DOLLAR_LIST = priceListOn('usd', new Date().toISOString());
const TERMS = { eur: EUR, rates: { EE: 24, DE: 24, FR: 20, ES: null } };

describe('the choice in the address of the page', () => {
  it('starts as a business and reads a private buyer with a country', () => {
    expect(buyerFromSearch('')).toEqual({ buyer: 'business', country: null });
    expect(buyerFromSearch('?buyer=consumer&country=de')).toEqual({
      buyer: 'consumer',
      country: 'DE',
    });
    expect(buyerFromSearch('?buyer=root&country=DEU')).toEqual({
      buyer: 'business',
      country: null,
    });
    expect(buyerFromSearch('?buyer=consumer&country=US')).toEqual({
      buyer: 'consumer',
      country: 'US',
    });
  });

  it('keeps the other parameters and leaves none for a business', () => {
    const search = searchWithBuyer('?ref=ANNA42&billing=annual', {
      buyer: 'consumer',
      country: 'FR',
    });
    expect(search).toBe('?ref=ANNA42&billing=annual&buyer=consumer&country=FR');
    expect(searchWithBuyer(search, { buyer: 'business', country: 'FR' })).toBe(
      '?ref=ANNA42&billing=annual'
    );
    expect(searchWithBuyer('?buyer=consumer', { buyer: 'business', country: null })).toBe('');
  });
});

describe('what a private buyer sees', () => {
  const consumer = (country: string | null) => ({ buyer: 'consumer' as const, country });

  it('shows a business the net price of its list', () => {
    const business = { buyer: 'business', country: null } as const;
    const dollars = vatView(business, TERMS, DOLLAR_LIST);
    expect(dollars).toEqual({ state: 'net', list: DOLLAR_LIST });
    expect(shownCents(MONTH, dollars)).toBe(MONTH);
    expect(shownCents(MONTH, vatView(business, TERMS, EURO_LIST))).toBe(
      EUR.plans.PROFESSIONAL.monthlyCents
    );
  });

  it('shows the total with the rate an order gets', () => {
    const view = vatView(consumer('FR'), TERMS, EURO_LIST);
    expect(view).toEqual({ state: 'gross', pct: 20, eur: EUR, list: EURO_LIST });
    // The euro price of the list, with 20% VAT.
    expect(shownCents(MONTH, view)).toBe(EUR.plans.PROFESSIONAL.monthlyCents * 1.2);
    expect(shownCents(55_000, { state: 'gross', pct: 25.5, eur: EUR, list: EURO_LIST })).toBe(
      61_495
    );
    // Money that is on no list has no euro price.
    expect(shownCents(5301, view)).toBeNull();
  });

  it('works out several licences from the euro list, as the order does', () => {
    const view = { state: 'gross', pct: 24, eur: EUR, list: EURO_LIST } as const;
    expect(privatePrice('PROFESSIONAL', 3, 'annual', view)).toEqual({
      billing: 'annual',
      pricePerPeriodCents: 182_280,
      monthlyPerYearCents: 218_736,
    });
    expect(privatePrice('BUSINESS', 1, 'monthly', view)?.pricePerPeriodCents).toBe(8_060);
    expect(privatePrice('ENTERPRISE', 1, 'annual', view)).toBeNull();
  });

  it('shows no figure instead of a guessed one', () => {
    for (const [choice, rates, state] of [
      [consumer(null), TERMS, 'choose'],
      [consumer('US'), TERMS, 'outside'],
      [consumer('XX'), TERMS, 'outside'],
      [consumer('ES'), TERMS, 'refused'],
      [consumer('IT'), TERMS, 'refused'],
      [consumer('DE'), null, 'loading'],
      [consumer('DE'), 'failed', 'failed'],
    ] as const) {
      const view = vatView(choice, rates, EURO_LIST);
      expect(view.state).toBe(state);
      expect(shownCents(MONTH, view)).toBeNull();
    }
  });

  it('fills every amount of a sentence', () => {
    expect(fillAmounts('{0}/mo or {1}/yr', ['$7', '$70'])).toBe('$7/mo or $70/yr');
  });
});

describe('the store', () => {
  const reply = () => ({
    ok: true,
    json: () =>
      Promise.resolve({
        sellerCountry: 'EE',
        privateOrders: true,
        eur: EUR,
        rates: [{ country: 'FR', consumerPct: 20, businessPct: 0 }],
      }),
  });
  const make = (fetchImpl: (url: string) => Promise<unknown>, search = '', edge = 'FR') => {
    const addresses: string[] = [];
    const kept = new Map<string, string>();
    const place = createPlaceStore({
      storage: () => ({
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => void kept.set(key, value),
        removeItem: (key) => void kept.delete(key),
      }),
      geo: () => Promise.resolve(edge),
    });
    const store = createBuyerStore({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      ratesUrl: '/vat',
      search,
      place,
      replaceSearch: (next) => addresses.push(next),
      switches: {},
    });
    return { store, addresses, place, kept };
  };

  it('asks nobody while the visitor buys as a business', () => {
    const fetchImpl = vi.fn(() => Promise.reject(new Error('no')));
    const { store } = make(fetchImpl);
    expect(store.view()).toEqual({ state: 'net', list: DOLLAR_LIST });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('proposes the country of the visitor, loads the rates once and tells everybody', async () => {
    const fetchImpl = vi.fn((_url: string) => Promise.resolve(reply()));
    const { store, addresses, kept } = make(fetchImpl);
    const seen: string[] = [];
    store.subscribe(() => seen.push(store.view().state));
    await store.choose({ buyer: 'consumer' });
    expect(store.choice()).toEqual({ buyer: 'consumer', country: 'FR' });
    expect(store.view()).toEqual({ state: 'gross', pct: 20, eur: EUR, list: EURO_LIST });
    expect(seen.at(-1)).toBe('gross');
    expect(addresses.at(-1)).toBe('?buyer=consumer&country=FR');
    // A guess is no choice of the visitor.
    expect(kept.size).toBe(0);
    await store.choose({ buyer: 'business' });
    await store.choose({ buyer: 'consumer' });
    expect(fetchImpl.mock.calls.filter(([url]) => url === '/vat')).toHaveLength(1);
  });

  it('never writes over a country the visitor picked, and says when the rates are missing', async () => {
    const { store } = make((url) =>
      url === '/vat' ? Promise.resolve({ ok: false }) : Promise.resolve(reply())
    );
    await store.choose({ buyer: 'consumer', country: 'DE' });
    expect(store.choice().country).toBe('DE');
    expect(store.view()).toEqual({ state: 'failed', list: EURO_LIST });
  });

  it('a country picked here is the location of the whole website', async () => {
    const { store, place } = make(() => Promise.resolve(reply()));
    await store.choose({ buyer: 'consumer', country: 'DE' });
    expect(place.state().place).toMatchObject({ id: 'DE', source: 'chosen' });
  });

  it('follows the location that is chosen elsewhere, for a business once it buys as a person', async () => {
    const { store, place, addresses } = make(() => Promise.resolve(reply()));
    place.choosePlace('CA-quebec');
    expect(store.view()).toEqual({ state: 'net', list: DOLLAR_LIST });
    expect(addresses.at(-1) ?? '').toBe('');
    await store.choose({ buyer: 'consumer' });
    expect(store.choice().country).toBe('CA');
    expect(store.view()).toEqual({ state: 'outside', list: DOLLAR_LIST });
    place.choosePlace('FR');
    expect(store.choice().country).toBe('FR');
    expect(addresses.at(-1)).toBe('?buyer=consumer&country=FR');
  });

  it('keeps the country of a link when only a currency is chosen', async () => {
    const { store, place } = make(
      () => Promise.resolve(reply()),
      '?buyer=consumer&country=FR',
      'DE'
    );
    await store.choose({});
    await place.ready();
    place.chooseCurrency('eur');
    expect(store.choice().country).toBe('FR');
  });

  it('shows the country of a link that somebody passed on, and stores nothing', async () => {
    const { store, place, kept } = make(
      () => Promise.resolve(reply()),
      '?buyer=consumer&country=FR',
      'DE'
    );
    await store.choose({});
    await place.ready();
    expect(store.choice().country).toBe('FR');
    expect(kept.size).toBe(0);
  });
});

describe('the countries of the prices with VAT', () => {
  it('offers exactly the 27 member states', () => {
    expect(EU_COUNTRIES).toHaveLength(27);
  });
});
