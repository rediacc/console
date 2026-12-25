/**
 * What the price page says to a visitor whose payments cost a fee, beyond the table itself: no sentence offers a month, the
 * reason names the currency and not the visitor, and search engines read the term that the page shows.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { localesOn, SITE_LOCALES } from '@rediacc/locales';
import {
  LIST_CURRENCIES,
  type ListCurrency,
  type ListSwitches,
  openLists,
} from '@rediacc/shared/subscription/price-lists';
import { describe, expect, it } from 'vitest';
import type { Language } from '../../../i18n/types';
import { createTranslator } from '../../../i18n/utils';
import { loadOpenLists, type PaymentFacts } from '../../../utils/open-lists';
import { buildPlans, pricedPlans } from '../../pricing-plans';
import type { BuyerStore } from '../buyer';
import { wireListPrices, wirePlanPrices } from '../buyer-prices';
import type { ListSentence } from '../list-sentence';
import { listRows } from '../list-table';
import { providerCheaperWords, rediaccPriceWords } from '../market-words';
import { MONTHLY_PLACES } from '../monthly-places';
import { formattersFor } from '../plan-table-render';
import { planOffers, soldPlaces } from '../price-offers';
import { faqAnswers } from '../pricing-faq';
import { element, list, scopeOf, visitor } from './price-lists-test-kit';

const LANGUAGES = SITE_LOCALES as readonly Language[];
const ALL_ON: ListSwitches = Object.fromEntries(LIST_CURRENCIES.map((known) => [known, true]));
const YEARLY = { usd: ['JP'], gbp: ['DE'], eur: ['JP'] };
const PUBLISHED = '';
const read = (path: string) =>
  readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');
const [professional] = pricedPlans(buildPlans());

async function shopper(country: string, answer: PaymentFacts & { lists: ListCurrency[] }) {
  const { place, store } = visitor(country);
  await place.ready();
  const body = { ok: true, json: () => Promise.resolve(answer) };
  await loadOpenLists(place, (() => Promise.resolve(body)) as never);
  return { place, store };
}

/** Every sentence of the page in one language that names what a plan costs. */
function sentencesOf(lang: Language): ListSentence[] {
  const { t } = createTranslator(lang);
  const fmt = formattersFor(lang);
  return [
    ...faqAnswers(t, fmt).flatMap(({ text, usd }) => (usd ? [{ text, usd }] : [])),
    rediaccPriceWords(professional, t, fmt),
    providerCheaperWords(professional, lang, t, fmt),
  ];
}
/** The sentences as the script of the page leaves them for this visitor. */
function shownTo(store: BuyerStore, lang: Language): string[] {
  const parts = sentencesOf(lang).map(({ text, usd }) => {
    if (!usd) throw new Error('a sentence without amounts');
    const { template, templateYearly, amounts, times, orders } = usd;
    return element(
      {
        ...{ usdTemplate: template, usdAmounts: amounts.join(',') },
        ...(templateYearly && { usdTemplateYearly: templateYearly }),
        ...(times && { usdTimes: times.join(',') }),
        ...(orders && { usdOrders: orders.usual, usdOrdersMore: orders.more }),
      },
      text
    );
  });
  wireListPrices(scopeOf({ '[data-usd-template]': parts }, { lang }), store);
  return parts.map(({ textContent }) => textContent);
}
/** The numbers of a sentence, without the marks between their digits. */
const digitsOf = (text: string) =>
  (text.match(/\d[\d.,\s٬]*/g) ?? []).map((n) => n.replace(/\D/g, ''));
const amount = (lang: string, cents: number, currency: string) =>
  new Intl.NumberFormat(lang === 'en' ? 'en-US' : lang, {
    ...{ style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 },
  } as const)
    .format(cents)
    .replace(/\D/g, '');

describe.each(LANGUAGES)('the sentences about prices in %s', (lang) => {
  it('stay word for word as the build writes them while no list is on', async () => {
    for (const country of ['JP', 'US']) {
      const { store } = await shopper(country, { lists: [] });
      expect(shownTo(store, lang)).toEqual(sentencesOf(lang).map(({ text }) => text));
    }
  });

  it('name no month to a visitor who pays by the year', async () => {
    const { store } = await shopper('JP', { lists: ['eur'], yearlyOnly: YEARLY });
    const { store: usual } = await shopper('US', { lists: ['eur'], yearlyOnly: YEARLY });
    const month = amount(lang, professional.monthly, 'USD');
    const year = amount(lang, professional.annual, 'USD');
    const yearly = shownTo(store, lang).flatMap(digitsOf);
    expect(yearly).toContain(year);
    expect(yearly).not.toContain(month);
    expect(yearly).not.toContain(String(professional.monthly * 5));
    expect(shownTo(usual, lang).flatMap(digitsOf)).toContain(month);
    for (const text of shownTo(store, lang)) expect(text).not.toMatch(/[{}]|undefined|NaN/);
  });

  it('has two answers for a buyer who pays by the year: the price and the billing', () => {
    const { t } = createTranslator(lang);
    const yearly = faqAnswers(t, formattersFor(lang)).filter(({ usd }) => usd?.templateYearly);
    expect(yearly).toHaveLength(2);
  });

  it('do not say "all others in US dollars" once another list is open', async () => {
    const { t } = createTranslator(lang);
    const usual = t('pages.pricing.byPlace.orders.usual');
    const more = t('pages.pricing.byPlace.orders.more');
    const { store } = await shopper('GB', { lists: ['eur', 'gbp'] });
    const page = shownTo(store, lang).join('\n');
    expect(page).toContain(more);
    expect(page).not.toContain(usual);
    // What search engines read follows the lists that the build publishes.
    const fmt = formattersFor(lang);
    const built = (switches: ListSwitches) =>
      faqAnswers(t, fmt, switches)
        .map(({ text }) => text)
        .join('\n');
    expect(built({ gbp: true })).toContain(more);
    expect(built({ gbp: true })).not.toContain(usual);
    expect(built({})).toContain(usual);
  });
});

describe('the reason for the year', () => {
  const noteFor = async (country: string, currency?: ListCurrency) => {
    const lists = [...LIST_CURRENCIES];
    const { place, store } = await shopper(country, { lists, yearlyOnly: YEARLY });
    if (currency) place.chooseCurrency(currency);
    const why = element({});
    const cancel = element({});
    wirePlanPrices(
      scopeOf({ '[data-yearly-note]': [why], '[data-monthly-only]': [cancel] }),
      store
    );
    return { text: why.textContent, isCancelHidden: (cancel as { hidden?: boolean }).hidden };
  };

  it('names the currency and the transfer, and says where the month is', async () => {
    const japan = await noteFor('JP');
    expect(japan.text).toContain('transfer in USD');
    expect(japan.text).toMatch(/order page .*month/);
    expect(japan.text).not.toMatch(/Where you are|In euros/);
    expect(japan.isCancelHidden).toBe(true);
  });

  it('tells a buyer in the Union that euros are possible by the month', async () => {
    const pounds = await noteFor('DE', 'gbp');
    expect(pounds.text).toContain('transfer in GBP');
    expect(pounds.text).toContain('In euros');
    const euros = await noteFor('DE');
    expect(euros).toEqual({ text: '', isCancelHidden: false });
  });

  it('stands under the table, so that it moves no price, and so does the note about local money', () => {
    const page = read('components/pricing/PricingPlanTable.astro');
    const prices = page.indexOf('class="pt-prices"');
    for (const note of ['data-yearly-note', 'data-about-note']) {
      expect(page.indexOf(note), note).toBeGreaterThan(page.indexOf('</table>', prices));
      expect(read('pages/[lang]/pricing.astro')).not.toContain(note);
    }
  });
});

describe('the help page', () => {
  it.each(localesOn('docs'))(
    'describes no yearly-only plan while every list is off: %s',
    (lang) => {
      const sections = (of: string) =>
        read(`content/docs/${of}/subscription-licensing.md`).split(/^## /m);
      const { t } = createTranslator(lang);
      const at = sections('en').findIndex((section) => section.includes('proof: order-box'));
      const page = sections(lang)[at] ?? '';
      const [, text = '', next = ''] = page
        .split('\n')
        .filter((line) => line && !line.startsWith('<'));
      expect(text.length).toBeGreaterThan(100);
      // The table of who orders follows at once; a passage on yearly plans comes with the first list.
      expect(next.startsWith('|'), `${lang}: ${next}`).toBe(true);
      expect(page).not.toContain(t('pages.pricing.ui.buyer.noteYearly').slice(0, 20));
    }
  );
});

describe('until the server has answered', () => {
  const month = `$${professional.monthly}`;
  const column = (store: BuyerStore, more: Record<string, string>) => {
    const price = element({ baseMonthly: String(professional.monthly), yearly: '550' }, month);
    wirePlanPrices(scopeOf({ '.cf-price[data-base-monthly]': [price] }, more), store);
    return price;
  };
  const waiting = () => {
    let done = () => {};
    const ready = new Promise<void>((resolve) => (done = resolve));
    const { store } = visitor('JP', '', {}, ready);
    return { store, done: async () => (done(), await ready, await Promise.resolve()) };
  };

  it('a published list shows a placeholder and no price that may not apply', async () => {
    const { store, done } = waiting();
    const price = column(store, { listsPublished: PUBLISHED });
    expect(price.textContent).toBe('…');
    await done();
    expect(price.textContent).toBe(month);
  });

  it('without a published list the page shows its prices at once, as today', () => {
    expect(column(waiting().store, {}).textContent).toBe(month);
  });
});

describe('the offers for search engines', () => {
  const plan = { price: professional.monthly, yearlyPrice: professional.annual };
  const offers = planOffers({ ...plan, billingDuration: 'P1M' }, ALL_ON);

  it('are as before while no list is published', () => {
    const today = planOffers({ ...plan, billingDuration: 'P1M' }, {});
    expect(today.map(({ price, priceCurrency }) => [price, priceCurrency])).toEqual([
      [professional.monthly, 'USD'],
      [list('eur').plans.PROFESSIONAL.monthlyCents / 100, 'EUR'],
    ]);
    expect(today.every(({ billingDuration }) => billingDuration === 'P1M')).toBe(true);
  });

  it('name a year for each list, and a month only where the usual way to pay is free', () => {
    const of = (code: string, term: string) =>
      offers.filter((o) => o.priceCurrency === code && o.billingDuration === term);
    for (const currency of LIST_CURRENCIES) {
      expect(of(currency.toUpperCase(), 'P1Y'), currency).toHaveLength(1);
      expect(of(currency.toUpperCase(), 'P1M'), currency).toHaveLength(1);
    }
    expect(of('GBP', 'P1M')[0]?.region).toEqual({ eligibleRegion: ['GB'] });
    expect(of('USD', 'P1M')[0]?.region.eligibleRegion).toContain('US');
    expect(of('USD', 'P1M')[0]?.region.eligibleRegion).not.toContain('JP');
    expect(of('USD', 'P1Y')[0]?.price).toBe(550);
    for (const { region } of offers) expect(Object.keys(region)).toHaveLength(1);
  });

  it('name no month in a country without its list', () => {
    for (const currency of LIST_CURRENCIES) {
      for (const country of MONTHLY_PLACES[currency]) {
        expect(openLists(country, ALL_ON), `${currency} ${country}`).toContain(currency);
      }
    }
  });

  it('leave out where nobody can order from us', () => {
    const sold = soldPlaces();
    for (const closed of ['RU', 'BY', 'KP', 'IR', 'CU', 'SY', 'KE']) {
      expect(sold).not.toContain(closed);
      const dollars = offers.find((o) => o.priceCurrency === 'USD' && o.billingDuration === 'P1Y');
      expect(dollars?.region.ineligibleRegion).toContain(closed);
    }
    expect(sold).toEqual(expect.arrayContaining(['DE', 'JP', 'US', 'BR']));
  });

  it('the table without script says "where we sell" and leads to the page that lists it', () => {
    const { t } = createTranslator('en');
    const where = ['everywhere', 'union', 'unionAnd', 'europe', 'others'] as const;
    const texts = Object.fromEntries(where.map((key) => [key, t(`pages.pricing.lists.${key}`)]));
    const rows = listRows('en', texts as never, (country) => country, ALL_ON);
    expect(rows[0]).toMatchObject({ where: 'In every country where we sell', isEverywhere: true });
    expect(rows.at(-1)?.isEverywhere).toBe(false);
    expect(read('components/pricing/PricingListTable.astro')).toContain('/availability');
  });
});
