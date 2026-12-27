/**
 * Keeps every price of the plan table (and the sentences around it that name one) at what the chosen buyer pays. A paid
 * column shows both prices: the monthly one carries `data-base-monthly`, and the yearly line `data-base-annual` with its
 * translated template, whose {{price}} is filled here, so no English text lives in the script. Enterprise's
 * list price is for businesses only and never gets VAT, but follows the price list of the location.
 */
import { dateTag } from '@rediacc/shared/i18n/types';
import { vatCents } from '@rediacc/shared/subscription/eu-vat';
import type { LocalHint } from '@rediacc/shared/subscription/hint-rates';
import { priceInList, serviceAmount } from '@rediacc/shared/subscription/price-lists';
import { moneyFormatter as moneyText } from '../../utils/money';
import {
  type BuyerMoney,
  type BuyerStore,
  euroPriceOf,
  fillAmounts,
  moneyFormatter,
  NO_FIGURE,
  shownCents,
  type VatView,
} from './buyer';

/** The strings of `pages.pricing.ui.buyer`, plus the line for businesses while the page shows dollars. */
export interface BuyerTexts {
  priceNet: string;
  priceGross: string;
  noteBusiness: string;
  /** The same line once the countries that pay in euros may order in another list too. */
  noteBusinessMore: string;
  /** The same line for another list; `{{currency}}` is its code. */
  noteBusinessIn: string;
  noteConsumer: string;
  noteChoose: string;
  notOutside: string;
  notNow: string;
  failed: string;
  termMonthly: string;
  termAnnual: string;
  businessOnly: string;
  perMonth: string;
  perYear: string;
  /** Why there is no monthly price by the usual way to pay in `{{currency}}`, and where the month is still possible. */
  noteYearly: string;
  /** Added for a buyer who could pay in euros by the month. */
  noteYearlyEuros: string;
  /** An amount in local money: beside a price, the line that explains them, and both in one sentence. */
  about: string;
  aboutNote: string;
  aboutLine: string;
}

/** The word beside a price: "without VAT", "incl. 20% VAT", or nothing while there is no figure. */
export function vatLabel(view: VatView, texts: BuyerTexts): string {
  if (view.state === 'net') return texts.priceNet;
  return view.state === 'gross' ? texts.priceGross.replace('{{rate}}', String(view.pct)) : '';
}

/** The line under the prices, and for a private buyer when each of the two plans ends. */
export function buyerNote(
  view: VatView,
  country: string | null,
  texts: BuyerTexts,
  lang: string,
  euroCountriesMayChoose = false
): string {
  if (view.state !== 'gross') {
    return {
      net:
        view.list.currency === 'usd'
          ? texts[euroCountriesMayChoose ? 'noteBusinessMore' : 'noteBusiness']
          : texts.noteBusinessIn.replace('{{currency}}', view.list.currency.toUpperCase()),
      choose: texts.noteChoose,
      loading: texts.noteChoose,
      outside: texts.notOutside,
      refused: texts.notNow,
      failed: texts.failed,
    }[view.state];
  }
  const name = new Intl.DisplayNames([lang], { type: 'region' }).of(country ?? '') ?? '';
  const total = texts.noteConsumer
    .replaceAll('{{rate}}', String(view.pct))
    .replaceAll('{{country}}', name);
  return [total, texts.termMonthly, texts.termAnnual, texts.businessOnly].join(' ');
}

/** Several licenses as a private buyer pays them: the VAT is rounded once, on the total. */
function privateTotal(
  usd: number,
  times: number,
  view: Exclude<VatView, { state: 'net' }>,
  paint: Paint
): string {
  if (view.state !== 'gross') return NO_FIGURE;
  const each = euroPriceOf(Math.round(usd * 100), view.eur);
  if (each === null) return NO_FIGURE;
  const total = Math.round(each * times);
  return paint.money.paid(total + vatCents(total, view.pct), view);
}

/**
 * One amount of a sentence. `data-usd-net`: without VAT for every buyer. `data-usd-service`: a service, which is rounded by
 * another rule than a license. `data-usd-times`: how often the amount counts, one factor for each; the unit price goes into
 * the list first and is multiplied then, and a private buyer gets the VAT on that total, rounded once as on the quote
 * (buyer.ts `privatePrice`). `data-usd-plain`: the number alone, for a sentence that names the `{currency}`.
 */
function amountText(el: HTMLElement, at: number, usd: number, view: VatView, paint: Paint): string {
  const times = Number(el.dataset.usdTimes?.split(',')[at] ?? 1);
  const isService = el.hasAttribute('data-usd-service');
  const { list } = view;
  if (el.hasAttribute('data-usd-plain')) return paint.number(serviceAmount(usd, list) * times);
  const net: VatView = { state: 'net', list };
  if (!isService && times === 1) {
    return paint.money(Math.round(usd * 100), el.hasAttribute('data-usd-net') ? net : view);
  }
  if (!isService && !el.hasAttribute('data-usd-net') && view.state !== 'net') {
    return privateTotal(usd, times, view, paint);
  }
  const unit = isService ? serviceAmount(usd, list) : priceInList(usd * 100, list) / 100;
  return paint.money.paid(Math.round(unit * times) * 100, net);
}

/**
 * One of the `about` texts for a hint. The price itself is in the currency of the list, which the text names, and the day of
 * the rate stands in every text but the short one, which `aboutNote` explains.
 */
export function aboutText(template: string, hint: LocalHint, view: VatView, lang: string): string {
  const { currency, cents, digits, day } = hint;
  const fraction = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  const money = moneyText(lang, { currency: currency.toUpperCase(), ...fraction });
  const date = new Intl.DateTimeFormat(dateTag(lang === 'en' ? 'en-US' : lang), {
    ...{ dateStyle: 'long', timeZone: 'UTC' },
  } as const).format(new Date(day));
  return template
    .replace('{{price}}', money(cents / 100))
    .replace('{{date}}', date)
    .replace('{{currency}}', view.list.currency.toUpperCase());
}

/** Why the price is by the year; empty where the month is possible too. */
export const yearlyNote = (view: VatView, texts: BuyerTexts): string =>
  view.yearly
    ? [
        texts.noteYearly.replace('{{currency}}', view.list.currency.toUpperCase()),
        ...(view.eurosMonthly ? [texts.noteYearlyEuros] : []),
      ].join(' ')
    : '';

interface Paint {
  money: BuyerMoney;
  number: (n: number) => string;
}

const painter = (lang: string): Paint => {
  const format = new Intl.NumberFormat(lang === 'en' ? 'en-US' : lang, {
    maximumFractionDigits: 2,
  });
  return { money: moneyFormatter(lang), number: (n) => format.format(n) };
};

/**
 * A sentence that names amounts, the first one with the VAT word when the sentence asks for it. `mayChoose`: more lists are
 * open than on the first day, so the sentence about the currency of an order is another one.
 */
function showSentence(
  el: HTMLElement,
  label: string,
  view: VatView,
  paint: Paint,
  mayChoose: boolean
): void {
  // A sentence about a month has a second form for a buyer who pays by the year, with amounts of its own or the same ones.
  const { usdTemplateYearly, usdAmounts, usdAmountsYearly, usdOrders, usdOrdersMore } = el.dataset;
  const isYearly = view.yearly === true && usdTemplateYearly !== undefined;
  const named = isYearly ? (usdAmountsYearly ?? usdAmounts) : usdAmounts;
  const usd = named?.split(',').map(Number) ?? [];
  const amounts = usd.map((amount, at) => amountText(el, at, amount, view, paint));
  if (label && el.hasAttribute('data-usd-label')) amounts[0] = `${amounts[0]} (${label})`;
  const template = isYearly ? usdTemplateYearly : el.dataset.usdTemplate;
  el.textContent = fillAmounts(template ?? '', amounts)
    .replace('{orders}', (mayChoose ? usdOrdersMore : usdOrders) ?? '')
    .replace('{currency}', view.list.currency.toUpperCase());
}

/** The language of a section that names none. */
const NO_LANG = 'en';

/** The sentences of a section whose prices stand without VAT for every buyer: they follow the price list alone. */
export function wireListPrices(scope: HTMLElement, store: BuyerStore): void {
  const paint = painter(scope.dataset.lang ?? NO_LANG);
  const sentences = [...scope.querySelectorAll<HTMLElement>('[data-usd-template]')];
  const apply = () => {
    const { yearly } = store.view();
    const view: VatView = { state: 'net', list: store.list(), yearly };
    for (const el of sentences) showSentence(el, '', view, paint, store.euroCountriesMayChoose());
  };
  store.subscribe(apply);
  apply();
}

/** Letters of an amount that fits every column: "NZ$1,022". */
const LONG_AMOUNT = 8;

export function wirePlanPrices(scope: HTMLElement, store: BuyerStore): void {
  const lang = scope.dataset.lang ?? NO_LANG;
  const texts = JSON.parse(scope.dataset.buyerTexts ?? '{}') as BuyerTexts;
  const paint = painter(lang);
  const all = (selector: string) => [...scope.querySelectorAll<HTMLElement>(selector)];

  function apply(): void {
    const known = store.view();
    // Where lists are published, the prices of the page may be those of another country until the server has answered.
    const isWaiting = scope.dataset.listsPublished !== undefined && !store.isSettled();
    const view: VatView = isWaiting ? { state: 'loading', list: known.list } : known;
    const label = isWaiting ? texts.priceNet : vatLabel(view, texts);
    // The stylesheet keeps the room of the first sentence and hides its amount until then.
    if (isWaiting) scope.dataset.waiting = '';
    else delete scope.dataset.waiting;
    const cents = (usd: string | undefined) => Math.round(Number(usd) * 100);
    const show = (usd: string | undefined) => paint.money(cents(usd), view);
    const { yearly = false } = view;
    const priceOf = ({ dataset }: HTMLElement) =>
      yearly ? (dataset.yearly ?? dataset.baseMonthly) : dataset.baseMonthly;
    all('.cf-price[data-base-monthly]').forEach((price) => {
      price.textContent = show(priceOf(price));
      // Smaller on a narrow phone (pricing-page.css).
      if (price.textContent.length > LONG_AMOUNT) price.dataset.long = '';
      else delete price.dataset.long;
    });
    all('[data-price-period]').forEach((period) => {
      period.textContent = yearly ? texts.perYear : texts.perMonth;
    });
    const hintOf = (usd: string | undefined) => {
      const shown = shownCents(cents(usd), view);
      return shown === null ? null : store.hint(shown);
    };
    all('[data-about]').forEach((line) => {
      const hint = hintOf(priceOf(line));
      const text = hint ? aboutText(texts.about, hint, view, lang) : '';
      line.hidden = hint === null;
      // The copy that only keeps the room of the line has its words in an attribute.
      if (line.dataset.text === undefined) line.textContent = text;
      else line.dataset.text = text;
    });
    all('[data-yearly-note]').forEach((note) => {
      note.hidden = !yearly;
      note.textContent = yearlyNote(view, texts);
    });
    all('[data-monthly-only]').forEach((part) => {
      part.hidden = yearly;
    });
    all('[data-monthly-room]').forEach((room) => {
      room.hidden = yearly;
    });
    all('[data-about-note]').forEach((note) => {
      const hint = hintOf(note.dataset.baseMonthly);
      note.hidden = hint === null;
      note.textContent = hint ? aboutText(texts.aboutNote, hint, view, lang) : '';
    });
    all('.cf-annual-note[data-base-annual][data-template]').forEach((line) => {
      line.hidden = yearly;
      line.textContent = (line.dataset.template ?? '').replaceAll(
        '{{price}}',
        show(line.dataset.baseAnnual)
      );
    });
    all('[data-usd-template]').forEach((el) =>
      showSentence(
        el,
        label,
        el.hasAttribute('data-usd-label')
          ? ({ ...known, ...(isWaiting && { state: 'net' }) } as VatView)
          : view,
        paint,
        store.euroCountriesMayChoose()
      )
    );
    all('[data-vat-label]').forEach((el) => {
      el.textContent = label && `, ${label}`;
    });
    all('[data-vat-words]').forEach((el) => {
      el.textContent = label && ` (${label})`;
    });
    if (isWaiting) return;
    all('.pricing-tax-note').forEach((note) => {
      note.textContent = buyerNote(
        view,
        store.choice().country,
        texts,
        lang,
        store.euroCountriesMayChoose()
      );
    });
  }

  store.subscribe(apply);
  apply();
}
