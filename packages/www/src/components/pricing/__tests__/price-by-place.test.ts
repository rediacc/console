/**
 * What the price page shows by location beyond the list itself (PLAN-partner-currencies-payment.md CP7): "a year" where each
 * payment costs a fee, about how much a price is in local money, the offers for search engines, and the table without script.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import {
  LIST_CURRENCIES,
  type ListCurrency,
  type ListSwitches,
  priceInList,
} from '@rediacc/shared/subscription/price-lists';
import { describe, expect, it, vi } from 'vitest';
import { publishedLists } from '../../../config/location-switches';
import de from '../../../i18n/translations/de.json';
import en from '../../../i18n/translations/en.json';
import { loadOpenLists, type PaymentFacts } from '../../../utils/open-lists';
import type { BuyerStore } from '../buyer';
import { wirePlanPrices } from '../buyer-prices';
import { listRows } from '../list-table';
import { planOffers, publishedListPlaces, soldPlaces } from '../price-offers';
import { SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';
import { type SizeItText, sizeItWords } from '../size-it-words';
import { element, list, net, professional, scopeOf, visitor } from './price-lists-test-kit';

const { ui, sizeIt, lists: listTexts, hero } = en.pages.pricing;
const DAY = new Date().toISOString().slice(0, 10);
const RATES = { day: DAY, perEur: { usd: '1.069', pln: '4.4338', jpy: '185.2', gbp: '0.83609' } };
const [DOLLARS] = professional('usd', '$');
const [EUROS] = professional('eur', '€');
const YEAR = { price: 550, billingDuration: 'P1Y' };
const YEARLY = { usd: ['JP', 'IN'], eur: ['JP'] };
const ALL_ON: ListSwitches = Object.fromEntries(LIST_CURRENCIES.map((known) => [known, true]));
const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');

/** A visitor after the answer of the account server. */
async function shopper(
  country: string,
  answer: PaymentFacts & { lists: ListCurrency[] },
  stored = ''
) {
  const { place, store } = visitor(country, stored);
  await place.ready();
  const body = { ok: true, json: () => Promise.resolve(answer) };
  await loadOpenLists(place, (() => Promise.resolve(body)) as never);
  if (answer.hintRates) await vi.dynamicImportSettled();
  return { place, store };
}

it('has the lists of elsewhere in the north of Cyprus, as the rule of the lists says', async () => {
  for (const lists of [[], [...LIST_CURRENCIES]]) {
    const north = await shopper('CY', { lists }, 'place=CY-north');
    expect(north.store.list().currency, String(lists)).toBe('usd');
    expect(north.place.state().currency.currency, String(lists)).toBe('usd');
    expect((await shopper('CY', { lists })).store.list().currency).toBe('eur');
  }
});

/** One paid column, the first sentence of the page and the lines above the table, with the attributes of the page. */
function column(store: BuyerStore, lang = 'en', dataset: Record<string, string> = {}) {
  const base = {
    baseMonthly: String(PLAN_PRICING.PROFESSIONAL.monthlyPriceCents / 100),
    yearly: String(PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100),
  };
  const price = element({ ...base });
  const period = element({});
  const about = element({ ...base, about: '' });
  const ghost = element({ ...base, about: '', text: '' });
  const yearly = element({
    baseAnnual: String(PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100),
    template: ui.price.orYearlySave,
  });
  const from = element({
    ...{
      usdTemplate: hero.subtitle.replace('{{price}}', '{0}'),
      usdAmounts: base.baseMonthly,
      usdLabel: '',
    },
    usdTemplateYearly: hero.subtitleYearly.replace('{{price}}', '{0}'),
    usdAmountsYearly: '550',
  });
  const note = element({});
  const why = element({});
  const room = element({});
  const aboutNote = element({ ...base });
  wirePlanPrices(
    scopeOf(
      {
        '.cf-price[data-base-monthly]': [price],
        '[data-price-period]': [period],
        '[data-about]': [about, ghost],
        '[data-about-note]': [aboutNote],
        '.cf-annual-note[data-base-annual][data-template]': [yearly],
        '[data-usd-template]': [from],
        '.pricing-tax-note': [note],
        '[data-yearly-note]': [why],
        '[data-monthly-room]': [room],
      },
      { lang, ...dataset }
    ),
    store
  );
  return { price, period, about, ghost, yearly, from, note, aboutNote, why, room };
}
const hiddenOf = (part: object) => (part as { hidden?: boolean }).hidden;

describe('while no list is on', () => {
  it('nothing about a year alone, a rate or local money is on the page', async () => {
    for (const country of ['JP', 'PL', 'DE', 'US']) {
      const { store } = await shopper(country, { lists: [] });
      const shown = column(store);
      expect(store.view()).not.toHaveProperty('yearly');
      expect(shown.period.textContent).toBe(ui.price.perMonth);
      expect(hiddenOf(shown.yearly)).toBe(false);
      for (const part of [shown.about, shown.ghost, shown.aboutNote, shown.why]) {
        expect(hiddenOf(part)).toBe(true);
        expect(part.textContent).toBe('');
      }
    }
  });

  it('the build names the two lists of the first day and no table', () => {
    expect([undefined, '', 'xyz'].map(publishedLists)).toEqual([{}, {}, {}]);
    expect(planOffers(YEAR, {})).toEqual(planOffers(YEAR));
    expect(planOffers(YEAR).map(({ priceCurrency }) => priceCurrency)).toEqual(['USD', 'EUR']);
    expect(read('pages/[lang]/pricing.astro')).toContain(
      '{areListsPublished && <PricingListTable lang={lang} />}'
    );
  });
});

describe('where each payment costs a fee', () => {
  it('the column shows the year with one short reason, and no month', async () => {
    const { store } = await shopper('JP', { lists: ['eur'], yearlyOnly: YEARLY });
    const shown = column(store);
    expect(shown.price.textContent).toBe('$550');
    expect(shown.period.textContent).toBe('/yr');
    expect(hiddenOf(shown.yearly)).toBe(true);
    expect(shown.why.textContent).toBe(ui.buyer.noteYearly.replace('{{currency}}', 'USD'));
    // Every column gives up the room of the line, so the buttons stay on one row.
    expect([shown.why, shown.room].map(hiddenOf)).toEqual([false, true]);
    expect(shown.note.textContent).toContain('in USD, without VAT');
    expect(shown.from.textContent).toBe(
      'Start free, paid plans from $550 (for businesses, without VAT) per license a year.'
    );
  });

  it('follows the choice by hand, and a new guess changes nothing', async () => {
    const { place, store } = await shopper('JP', { lists: ['eur', 'usd'], yearlyOnly: YEARLY });
    const shown = column(store);
    place.choosePlace('US');
    expect(shown.price.textContent).toBe(DOLLARS);
    expect(hiddenOf(shown.yearly)).toBe(false);
    await place.ready();
    expect(shown.price.textContent).toBe(DOLLARS);
    place.choosePlace('IN');
    expect(shown.price.textContent).toBe('$550');
    // India has a free way in no list here, but only dollars were named for it.
    place.chooseCurrency('eur');
    expect(shown.price.textContent).toBe(EUROS);
  });

  it('"Size it" names no monthly price', () => {
    const { result } = sizeIt;
    const text = {
      ...{ ...sizeIt, ...result },
      ...{ licenses: { one: '', many: '', free: '' }, dockPaid: sizeIt.dock.paid },
      ...{ freeFor: { everyone: '', special: '' }, spokenFree: { everyone: '', special: '' } },
      value: Object.fromEntries(
        ['machines', 'people', 'size', 'apps'].map((field) => [
          field,
          { one: '', many: '', more: '' },
        ])
      ),
      ...{
        names: { business: 'Business' },
        included: { onlyAnyPeople: '', same: '', sameAnyPeople: '', free: '', full: '', size: '' },
      },
    } as unknown as SizeItText;
    const words = sizeItWords(sizeItModel(), text, 'en');
    const size = { ...SIZE_IT_DEFAULTS.you, machines: 50 };
    const month = words.result(size, net('usd'));
    const year = words.result(size, { ...net('usd'), yearly: true });
    expect(month.sub).toContain('if paid monthly');
    expect(month.dock).toContain('/mo');
    expect(year).toMatchObject({ amount: month.amount, sub: '', dock: `${month.amount} a year` });
    expect(year.spoken).not.toContain('month');
  });
});

describe('the amount in local money', () => {
  const facts = { lists: ['eur'] as ListCurrency[], hintRates: RATES };

  it('stands under the price, with the day and the words about the bank in the line above', async () => {
    const { store } = await shopper('PL', facts);
    const shown = column(store);
    expect(shown.price.textContent).toBe(EUROS);
    expect(shown.about.textContent).toMatch(/^about PLN\s218$/);
    expect(hiddenOf(shown.about)).toBe(false);
    // The other columns keep the room of the line.
    expect(shown.ghost.dataset.text).toBe(shown.about.textContent);
    const date = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(DAY)
    );
    expect(shown.aboutNote.textContent).toContain(date);
    expect(shown.aboutNote.textContent).toContain('You pay in EUR, and your bank decides');
  });

  it('is with VAT when the price is with VAT, and by the year when the price is', async () => {
    const { store } = await shopper('PL', facts);
    const shown = column(store);
    await store.choose({ buyer: 'consumer', country: 'DE' });
    // A private person in the euro area needs no help.
    expect(hiddenOf(shown.about)).toBe(true);
    const japan = await shopper('JP', { ...facts, yearlyOnly: YEARLY });
    const year = column(japan.store);
    expect(year.price.textContent).toBe('$550');
    expect(year.about.textContent).toBe('about ¥95,300');
  });

  it('is nowhere without a fresh rate, or where the own money has a list', async () => {
    const old = { ...RATES, day: '2026-01-05' };
    for (const [country, answer] of [
      ['PL', { ...facts, hintRates: old }],
      ['TW', facts],
      ['DE', facts],
      ['GB', { ...facts, lists: ['eur', 'gbp'] as ListCurrency[] }],
    ] as const) {
      const { store } = await shopper(country, answer);
      expect(hiddenOf(column(store).about), country).toBe(true);
    }
  });

  it('is in no structured data, and its file loads only with rates', () => {
    expect(read('components/StructuredData.astro')).not.toMatch(/hint|aboutNote|aboutLine/i);
    expect(read('components/pricing/buyer.ts')).toContain(
      "import('@rediacc/shared/subscription/hint-rates')"
    );
    for (const path of ['components/pricing/buyer.ts', 'components/pricing/buyer-prices.ts']) {
      const code = read(path);
      for (const [line] of code.matchAll(/^import .*hint-rates';$/gm)) {
        expect(line, path).toMatch(/^import type /);
      }
    }
  });

  it('has the day, the bank and the currency of the payment in both languages', () => {
    for (const { pages } of [en, de]) {
      const { about, aboutNote, aboutLine } = pages.pricing.ui.buyer;
      expect(about).toContain('{{price}}');
      for (const text of [aboutNote, aboutLine]) {
        for (const part of ['{{date}}', '{{currency}}']) expect(text).toContain(part);
      }
    }
  });
});

describe('the offers in the structured data', () => {
  it('are one for each published list, with its countries', () => {
    const offers = planOffers(YEAR, ALL_ON);
    expect(offers.map(({ priceCurrency }) => priceCurrency.toLowerCase())).toEqual([
      ...LIST_CURRENCIES,
    ]);
    const of = (code: string) => offers.find(({ priceCurrency }) => priceCurrency === code);
    expect(of('HUF')).toMatchObject({ price: list('huf').plans.PROFESSIONAL.annualCents / 100 });
    expect(of('GBP')?.region.eligibleRegion).toEqual(expect.arrayContaining(['GB', 'DE', 'HU']));
    expect(of('GBP')?.region.eligibleRegion).not.toContain('US');
    // Euros and dollars are open to everybody once their switches are on, so only the closed countries are named.
    expect(of('EUR')?.region).toEqual(of('USD')?.region);
    expect(of('USD')?.region.ineligibleRegion).toContain('KP');
    for (const { region } of offers) expect(Object.keys(region).length).toBeLessThan(2);
  });

  it('leave a list that is not published out', () => {
    const switches = publishedLists('EUR, gbp');
    expect(switches).toEqual({ eur: true, gbp: true });
    const offers = planOffers(YEAR, switches);
    expect(offers.map(({ priceCurrency }) => priceCurrency)).toEqual(['EUR', 'USD', 'GBP']);
    const usd = offers[1].region;
    expect(usd.eligibleRegion ?? []).not.toContain('DE');
    expect(usd.ineligibleRegion ?? ['DE']).toContain('DE');
  });
});

describe('the table without script', () => {
  const name = (country: string) => ({ GB: 'United Kingdom', HK: 'Hong Kong' })[country] ?? country;

  it('has every list with the prices of the module', () => {
    const rows = listRows('en', listTexts, name, ALL_ON);
    expect(rows).toHaveLength(LIST_CURRENCIES.length);
    for (const [i, currency] of LIST_CURRENCIES.entries()) {
      const { plans } = list(currency);
      expect(rows[i].currency).toContain(`(${currency.toUpperCase()})`);
      expect(rows[i].prices.map((price) => Number(price.replace(/\D/g, '')) * 100)).toEqual([
        ...[plans.PROFESSIONAL.monthlyCents, plans.PROFESSIONAL.annualCents],
        ...[plans.BUSINESS.monthlyCents, plans.BUSINESS.annualCents],
        priceInList(PLAN_PRICING.ENTERPRISE.annualPriceCents, list(currency)),
      ]);
    }
    const where = Object.fromEntries(rows.map((row) => [row.currency.slice(-4, -1), row.where]));
    expect(where).toMatchObject({
      EUR: listTexts.everywhere,
      GBP: 'United Kingdom, EU, Iceland, Liechtenstein, Norway',
      HKD: 'Hong Kong, EU, Iceland, Liechtenstein, Norway',
      HUF: listTexts.union,
    });
  });

  it('says where the lists of the first day hold while their switches are off', () => {
    const rows = listRows('en', listTexts, name, { gbp: true });
    expect(rows.map(({ where }) => where)).toEqual([
      listTexts.europe,
      listTexts.others,
      'United Kingdom, EU, Iceland, Liechtenstein, Norway',
    ]);
  });

  it('names every country where we sell, and hides each single price', () => {
    const places = publishedListPlaces(ALL_ON).flatMap((entry) => entry.places);
    expect(new Set(places)).toEqual(new Set(soldPlaces()));
    const page = read('components/pricing/PricingListTable.astro');
    for (const part of ['[data-col="enterprise"]) .cf-price-block', '[data-usd-label]']) {
      expect(page).toContain(part);
    }
    for (const { pages } of [en, de]) expect(pages.pricing.lists.caption).toMatch(/VAT|USt/);
  });
});
