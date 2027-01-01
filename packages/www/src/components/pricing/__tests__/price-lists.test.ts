/**
 * Who reads which price list on the price page (PLAN-partner-currencies-payment.md CP1e): with every switch off what stood
 * there before, and with a list switched on the one of the location or of the choice by hand.
 */
import { PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import {
  ALL_LISTS_OFF,
  LIST_CURRENCIES,
  type ListSwitches,
} from '@rediacc/shared/subscription/price-lists';
import { describe, expect, it, vi } from 'vitest';
import de from '../../../i18n/translations/de.json';
import en from '../../../i18n/translations/en.json';
import { loadOpenLists } from '../../../utils/open-lists';
import { createPlaceStore } from '../../../utils/place-store';
import { type BuyerStore, moneyFormatter, orderChoice } from '../buyer';
import { ELSEWHERE, EUROPE, professional, table, visitor } from './price-lists-test-kit';

const { ui } = en.pages.pricing;
const MONTH = PLAN_PRICING.PROFESSIONAL.monthlyPriceCents;

describe('with every switch off, a business', () => {
  it('in Europe reads euros in the plan table, as in its order', async () => {
    for (const country of ['DE', 'PL', 'NO', 'CH', 'GB', 'HU']) {
      const { place, store } = visitor(country);
      const shown = table(store);
      await place.ready();
      expect(shown().slice(0, 4), country).toEqual(EUROPE);
      expect(shown()[4], country).toContain('in EUR, without VAT');
      expect(shown()[4], country).not.toContain('USD');
    }
  });

  it('elsewhere, or where nobody knows, reads the page as it was before the price lists', async () => {
    for (const country of ['US', 'AU', 'CA', 'JP', 'HK', null]) {
      const { place, store } = visitor(country);
      const shown = table(store);
      await place.ready();
      expect(shown(), String(country)).toEqual([...ELSEWHERE, ui.taxDisclaimer]);
    }
  });

  it('follows the location chosen by hand, at once', () => {
    const { place, store } = visitor('US');
    const shown = table(store);
    place.choosePlace('FR');
    expect(shown()[0]).toBe(EUROPE[0]);
    place.choosePlace('US');
    expect(shown()[0]).toBe(ELSEWHERE[0]);
  });

  it('gets the estimate of the calculator for its country, and names no currency', async () => {
    const { place, store } = visitor('DE');
    expect(store.wanted()).toEqual({});
    await place.ready();
    expect(store.wanted()).toEqual({ country: 'DE' });
  });

  it('is not asked for a currency, and a stored one that is not open changes nothing', async () => {
    const { place, store } = visitor('US', 'currency=gbp');
    await place.ready();
    expect(place.state().currency.open).toEqual(['usd']);
    expect(store.list().currency).toBe('usd');
  });
});

describe('with a list that is switched on, a business', () => {
  it('reads it where it is the own one, and another after a choice, which goes along to the server', async () => {
    const { place, store } = visitor('GB', '', { gbp: true, usd: true });
    const shown = table(store);
    await place.ready();
    expect(shown().slice(0, 2)).toEqual(professional('gbp', '£'));
    expect(store.wanted()).toEqual({ country: 'GB' });
    place.chooseCurrency('usd');
    expect(shown().slice(0, 4)).toEqual(ELSEWHERE);
    expect(store.wanted()).toEqual({ country: 'GB', currency: 'usd' });
  });
});

describe('the line about the currency of an order', () => {
  const EURO_ORDERS = 'Orders from the EU and some other European countries are in euros.';
  const noteOf = async (country: string, switches: ListSwitches, chosen = '') => {
    const { place, store } = visitor(country, chosen, switches);
    const shown = table(store);
    await place.ready();
    return shown()[4];
  };

  it('is the one of today while the countries that pay in euros have no other list', async () => {
    expect(ui.taxDisclaimer).toContain(EURO_ORDERS);
    for (const switches of [ALL_LISTS_OFF, { eur: true }]) {
      expect(await noteOf('US', switches)).toBe(ui.taxDisclaimer);
    }
  });

  it('no longer says that they order in euros once one of them may order in something else', async () => {
    for (const currency of LIST_CURRENCIES.filter((known) => known !== 'eur')) {
      const note = await noteOf('US', { [currency]: true });
      expect(note, currency).toBe(ui.buyer.noteBusinessMore);
      expect(note).not.toContain('in euros');
      expect(note).toContain('in USD, without VAT');
    }
    expect(await noteOf('DE', { usd: true }, 'currency=usd')).toBe(ui.buyer.noteBusinessMore);
    // Another list than the dollars names its own code, and nothing about the orders of others.
    expect(await noteOf('GB', { gbp: true })).toContain('in GBP, without VAT');
  });

  it('changes when the answer about the lists arrives, and names the menu by its title', async () => {
    const { place, store } = visitor('US');
    const shown = table(store);
    await place.ready();
    expect(shown()[4]).toBe(ui.taxDisclaimer);
    await loadOpenLists(place, (() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ lists: ['gbp'] }) })) as never);
    expect(shown()[4]).toBe(ui.buyer.noteBusinessMore);
    for (const catalog of [en, de]) {
      expect(catalog.pages.pricing.ui.buyer.noteBusinessMore).toContain(catalog.placeMenu.title);
    }
  });
});

describe('one page has one currency', () => {
  const sumOf = (store: BuyerStore) => store.list().currency;

  it('also when nobody told the page where the visitor is, and the server knows', async () => {
    const { place, store } = visitor(null);
    const shown = table(store);
    await place.ready();
    expect(shown()[0]).toBe(ELSEWHERE[0]);
    store.answered(store.wanted(), 'eur');
    expect(shown().slice(0, 4)).toEqual(EUROPE);
    // The next request asks the same, and the same answer changes nothing.
    expect(store.wanted()).toEqual({});
    let told = 0;
    store.subscribe(() => told++);
    store.answered(store.wanted(), 'eur');
    expect(told).toBe(0);
    place.choosePlace('US');
    expect(shown()[0]).toBe(ELSEWHERE[0]);
  });

  it('also when the answer about the lists is late or missing', async () => {
    const { place, store } = visitor('GB');
    await place.ready();
    expect(sumOf(store)).toBe('eur');
    store.answered(store.wanted(), 'gbp');
    expect(sumOf(store)).toBe('gbp');
    place.setOpenLists((country) => (country === 'GB' ? ['gbp', 'eur'] : ['eur']));
    expect(sumOf(store)).toBe('gbp');
    place.choosePlace('DE');
    expect(sumOf(store)).toBe('eur');
  });

  it('and an answer to an older question, or for a chosen currency, does not count', async () => {
    const { place, store } = visitor('GB', '', { gbp: true, usd: true });
    await place.ready();
    store.answered({ country: 'US' }, 'usd');
    expect(sumOf(store)).toBe('gbp');
    place.chooseCurrency('usd');
    store.answered({ country: 'GB' }, 'eur');
    expect(sumOf(store)).toBe('usd');
  });

  it('from the first moment where the page itself brought the country', () => {
    const geo = vi.fn();
    const place = createPlaceStore({
      storage: () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }),
      geo,
      seen: 'DE',
    });
    expect(place.state().place).toMatchObject({ country: 'DE', source: 'guess' });
    return place.ready().then(() => expect(geo).not.toHaveBeenCalled());
  });
});

describe('a private person', () => {
  it('takes euros to the order, whatever was chosen before', async () => {
    const { place, store } = visitor('HU', 'currency=huf&currencyAt=1798070400', { huf: true });
    await place.ready();
    expect(orderChoice(store, place.state().choice)).toMatchObject({ currency: 'huf' });
    await store.choose({ buyer: 'consumer', country: 'HU' });
    expect(orderChoice(store, place.state().choice)).toMatchObject({ currency: 'eur' });
    expect(place.state().choice.currency).toBe('huf');
  });

  it('reads euros with VAT also when another list was chosen, and sums for businesses in euros', async () => {
    const all = Object.fromEntries(LIST_CURRENCIES.map((currency) => [currency, true]));
    const { place, store } = visitor('DE', 'currency=gbp', all);
    await store.choose({ buyer: 'consumer' });
    expect(place.state().currency.currency).toBe('gbp');
    expect(store.view()).toMatchObject({ state: 'gross', pct: 19, list: { currency: 'eur' } });
    expect(moneyFormatter('en')(MONTH, store.view())).toBe('€58.31');
    expect(store.list().currency).toBe('eur');
  });
});
