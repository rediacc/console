/** Shared helpers of the price list tests: a visitor with its stores, and the parts of the page that the scripts write. */
import { FREE_MONTHS_A_YEAR, PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import {
  ALL_LISTS_OFF,
  type ListCurrency,
  type ListSwitches,
  priceListOn,
} from '@rediacc/shared/subscription/price-lists';
import en from '../../../i18n/translations/en.json';
import { createPlaceStore } from '../../../utils/place-store';
import { type BuyerStore, createBuyerStore, type VatView } from '../buyer';
import { type BuyerTexts, wirePlanPrices } from '../buyer-prices';

const TODAY = new Date().toISOString();
export const list = (currency: ListCurrency) => priceListOn(currency, TODAY);
export const net = (currency: ListCurrency): VatView => ({ state: 'net', list: list(currency) });
const { ui } = en.pages.pricing;
export const texts: BuyerTexts = { ...ui.buyer, ...ui.price, noteBusiness: ui.taxDisclaimer };

const PRIVATE_TERMS = {
  eur: list('eur'),
  rates: [
    { country: 'DE', consumerPct: 19, businessPct: null },
    { country: 'FI', consumerPct: 25.5, businessPct: null },
  ],
};

/** A visitor: where the edge sees it, what it chose before, and the lists that are switched on. */
export function visitor(
  edge: string | null,
  stored = '',
  switches: ListSwitches = ALL_LISTS_OFF,
  ready?: Promise<unknown>
) {
  const kept = new Map(stored ? [['rediacc_place', stored]] : []);
  const place = createPlaceStore({
    storage: () => ({
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => void kept.set(key, value),
      removeItem: (key) => void kept.delete(key),
    }),
    geo: () => Promise.resolve(edge),
  });
  const store = createBuyerStore({
    fetchImpl: (() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve(PRIVATE_TERMS) })) as never,
    ratesUrl: '/vat',
    search: '',
    place,
    replaceSearch: () => {},
    switches,
    ready: ready && (() => ready),
  });
  return { place, store };
}

/** An element as the page writes it, as far as the script reads it. */
export function element(dataset: Record<string, string>, textContent = '') {
  const attribute = (name: string) =>
    name.replace(/^data-/, '').replace(/-(\w)/g, (_m, letter: string) => letter.toUpperCase());
  return { dataset, textContent, hasAttribute: (name: string) => attribute(name) in dataset };
}
type Fake = ReturnType<typeof element>;
export const scopeOf = (parts: Record<string, Fake[]>, dataset: Record<string, string> = {}) =>
  ({
    dataset: { lang: 'en', buyerTexts: JSON.stringify(texts), ...dataset },
    querySelectorAll: (selector: string) => parts[selector] ?? [],
  }) as unknown as HTMLElement;

/** The paid part of the plan table, Enterprise's rate, a zero and the line under the prices. */
export function table(store: BuyerStore) {
  const monthly = element({
    baseMonthly: String(PLAN_PRICING.PROFESSIONAL.monthlyPriceCents / 100),
  });
  const yearly = element({
    baseAnnual: String(PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100),
    template: ui.price.orYearlySave.replace('{{freeMonths}}', String(FREE_MONTHS_A_YEAR)),
  });
  const rate = element({
    usdTemplate: '{0} per license a year',
    usdAmounts: String(PLAN_PRICING.ENTERPRISE.annualPriceCents / 100),
    usdNet: '',
  });
  const zero = element({ usdTemplate: '{0} if you qualify', usdAmounts: '0' });
  const note = element({});
  const scope = scopeOf({
    '.cf-price[data-base-monthly]': [monthly],
    '.cf-annual-note[data-base-annual][data-template]': [yearly],
    '[data-usd-template]': [rate, zero],
    '.pricing-tax-note': [note],
  });
  wirePlanPrices(scope, store);
  return () => [monthly, yearly, rate, zero, note].map((part) => part.textContent);
}

/** The two lines of Professional as the page writes them in a list whose symbol stands in front. */
export const professional = (currency: ListCurrency, symbol: string) => {
  const { monthlyCents, annualCents } = list(currency).plans.PROFESSIONAL;
  return [
    `${symbol}${monthlyCents / 100}`,
    `or ${symbol}${annualCents / 100}/yr (${FREE_MONTHS_A_YEAR} months free)`,
  ] as const;
};

export const EUROPE = [
  ...professional('eur', '€'),
  '€842 per license a year',
  '€0 if you qualify',
] as const;
export const ELSEWHERE = [
  ...professional('usd', '$'),
  '$900 per license a year',
  '$0 if you qualify',
] as const;
