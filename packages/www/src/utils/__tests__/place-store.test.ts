import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_PRODUCT_DOMAIN,
  WK_SITE_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import type { VisitorChoice } from '@rediacc/shared/locale/visitor-place';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  carryChoiceOnLinks,
  createPlaceStore,
  isOwnReferrer,
  PLACE_STORAGE_KEY,
} from '../place-store';

/** 2026-12-24, in seconds. */
const NOW = 1_798_070_400;
beforeEach(() => void vi.useFakeTimers({ now: NOW * 1000, toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

/** One browser: what it keeps outlives the pages that are opened in it. */
function browser(edge: string | null = 'DE') {
  const kept = new Map<string, string>();
  const storage = {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => void kept.set(key, value),
    removeItem: (key: string) => void kept.delete(key),
  };
  const geo = vi.fn(() => Promise.resolve(edge));
  return {
    kept,
    geo,
    open: (arrived: VisitorChoice = {}) =>
      createPlaceStore({ storage: () => storage, geo, arrived }),
  };
}

describe('the location of the visitor', () => {
  it('is the guess of the edge until a choice, and the guess is not stored', async () => {
    const { open, kept, geo } = browser();
    const store = open();
    expect(store.state().place).toMatchObject({ id: null, source: 'none' });
    expect((await store.ready()).id).toBe('DE');
    await store.ready();
    expect(store.state().place).toMatchObject({ id: 'DE', source: 'guess' });
    expect(geo).toHaveBeenCalledTimes(1);
    expect(kept.size).toBe(0);
  });

  it('chosen on one page counts on the next, which asks the edge for nothing', async () => {
    const { open, kept, geo } = browser();
    open().choosePlace('CA/quebec');
    expect([...kept]).toEqual([[PLACE_STORAGE_KEY, `place=CA-quebec&placeAt=${NOW}`]]);
    const next = open();
    expect((await next.ready()).id).toBe('CA-quebec');
    expect(next.state().place).toMatchObject({ country: 'CA', source: 'chosen' });
    expect(geo).not.toHaveBeenCalled();
  });

  it('is not changed by a guess that comes after the choice', async () => {
    const store = browser('DE').open();
    const guess = store.ready();
    store.choosePlace('JP');
    await guess;
    expect(store.state().place).toMatchObject({ id: 'JP', source: 'chosen' });
  });

  it('is the guess again when the choice is taken back, and nothing stays stored', async () => {
    const { open, kept } = browser();
    const store = open();
    store.choosePlace('JP');
    store.choosePlace(null);
    expect((await store.ready()).id).toBe('DE');
    expect(kept.size).toBe(0);
  });

  it('refuses what names no country', () => {
    const { open, kept } = browser();
    open().choosePlace('<b>');
    expect(kept.size).toBe(0);
  });

  it('tells a guess apart from a choice, also when the same place is chosen again', async () => {
    const store = browser().open();
    const heard: string[] = [];
    const stop = store.subscribe((reason) => heard.push(reason ?? ''));
    await store.ready();
    store.choosePlace('DE');
    store.choosePlace('DE');
    stop();
    store.choosePlace('FR');
    expect(heard).toEqual(['guess', 'choice', 'choice']);
  });

  it('works for this page when the browser refuses to store', () => {
    const refuse = () => {
      throw new Error('blocked');
    };
    const store = createPlaceStore({ storage: refuse, geo: () => Promise.resolve(null) });
    store.choosePlace('FR');
    expect(store.state().place.id).toBe('FR');
  });

  it('that a link of the portal brought is stored, and a part that it lacks stays', () => {
    const { open, kept } = browser();
    open({ place: 'FR', placeAt: 10, currency: 'eur', currencyAt: 10 });
    open({ place: 'PL', placeAt: 20 });
    expect(kept.get(PLACE_STORAGE_KEY)).toBe('place=PL&placeAt=20&currency=eur&currencyAt=10');
  });

  it('chosen here later is not taken back by an older one that a link brings', () => {
    const { open } = browser();
    open().choosePlace('FR');
    expect(open({ place: 'CH', placeAt: NOW - 86_400 }).state().place.id).toBe('FR');
    expect(open({ place: 'CH' }).state().place.id).toBe('FR');
    expect(open({ place: 'CH', placeAt: NOW + 60 }).state().place.id).toBe('CH');
    expect(open().state().place.id).toBe('CH');
  });

  it('is taken from a link of our own pages only', () => {
    const site = new URL(WK_SITE_ORIGIN).hostname;
    expect(isOwnReferrer(`${WK_ACCOUNT_DEFAULT_ORIGIN}/`, site)).toBe(true);
    expect(isOwnReferrer(`https://acme.${WK_PRODUCT_DOMAIN}/`, site)).toBe(true);
    expect(isOwnReferrer('https://bench.example/account/', 'bench.example')).toBe(true);
    for (const other of ['', 'https://news.example/', 'https://rediacc.cloud.evil.example/', 'x'])
      expect(isOwnReferrer(other, site)).toBe(false);
  });
});

describe('the currency', () => {
  const lists = (country: string | null) => (country === 'HU' ? ['huf', 'eur'] : ['eur']);

  it('is no question while no list or only one is open', () => {
    const store = browser().open();
    expect(store.state().currency.open).toEqual([]);
    store.setOpenLists(lists);
    store.choosePlace('DE');
    expect(store.state().currency).toMatchObject({ currency: 'eur', open: ['eur'] });
  });

  it('follows the location until it is chosen, and the location never follows it', () => {
    const { open, kept } = browser();
    const store = open();
    store.setOpenLists(lists);
    store.choosePlace('HU');
    expect(store.state().currency).toMatchObject({ currency: 'huf', source: 'place' });
    store.chooseCurrency('eur');
    expect(store.state().currency).toMatchObject({ currency: 'eur', source: 'chosen' });
    expect(kept.get(PLACE_STORAGE_KEY)).toBe(
      `place=HU&placeAt=${NOW}&currency=eur&currencyAt=${NOW}`
    );
    store.choosePlace('DE');
    expect(store.state().choice).toMatchObject({ place: 'DE', currency: 'eur' });
  });
});

describe('a link to the portal', () => {
  const follow = (start: string, choice: VisitorChoice) => {
    let href = start;
    let use: ((event: unknown) => void) | undefined;
    const doc = {
      addEventListener: (_type: string, listener: (event: unknown) => void) => {
        use = listener;
      },
      removeEventListener: () => {},
    };
    carryChoiceOnLinks(doc as unknown as Document, () => choice);
    const link = {
      getAttribute: () => href,
      setAttribute: (_name: string, value: string) => {
        href = value;
      },
    };
    use?.({ target: { closest: () => link } });
    return href;
  };

  it('carries the choice, and nothing without one', () => {
    expect(follow('/account/login?ref=ANNA42', { place: 'FR', currency: 'eur' })).toBe(
      '/account/login?ref=ANNA42&place=FR&currency=eur'
    );
    expect(follow('/account/', {})).toBe('/account/');
  });
});
