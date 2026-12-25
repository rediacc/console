/**
 * The words of the "Size it" result: what the block shows, and says aloud, for a size (PricingSizeIt.astro). Pure and
 * shared: the page renders the opening state on the server with it, and the script paints every later state with the
 * same function, so the first paint and the script's never differ and nothing moves when the script arrives. A business
 * reads the price list of its location without VAT, a private buyer in the EU the total in euros with VAT (buyer.ts).
 */
import { type CurrencyPriceList, priceInList } from '@rediacc/shared/subscription/price-lists';
import {
  moneyFormatter as buyerMoney,
  dollarView,
  NO_FIGURE,
  privatePrice,
  type VatView,
} from './buyer';
import {
  type Audience,
  type FreeFor,
  isOpenEnded,
  isOver,
  mayBeFree,
  quotedForSize,
  type SizeItCounts,
  type SizeItField,
  type SizeItModel,
  type SizeItPlan,
  type SizeItTotals,
  sizeItFit,
  sizeItTotals,
} from './size-it';
import { type IncludedWords, includedLine } from './size-it-included';

/** The translated templates, handed to the script as JSON, so no English lives in it. */
export interface SizeItText {
  /** Beside the sliders while they show the typical team, which is nobody's own size. */
  example: string;
  over: string;
  overShort: string;
  orMoreShort: string;
  gb: string;
  free: string;
  freeNote: string;
  yearly: string;
  /** The free option by whom it is open to ({{price}} is the zero of the buyer's currency), and the same aloud. */
  freeFor: Record<FreeFor, string>;
  spokenFree: Record<FreeFor, string>;
  /** What the licenses cover: machines, all at the same time. */
  licenses: { one: string; many: string; free: string };
  monthly: string;
  /** Enterprise: the list price per license a year ({{price}}), and whom that price is for. */
  quoted: string;
  quotedNet: string;
  dockPaid: string;
  dockPaidOrFree: string;
  math: string;
  vatPlus: string;
  /** Beside a private buyer's price: "incl. {{rate}}% VAT". */
  vatGross: string;
  licenseOne: string;
  licenseMany: string;
  switched: Record<Audience, string>;
  /** Said while the shown view lacks the size's plan, by the audience that has it, and the button that shows it. */
  elsewhere: Record<Audience, string> & { show: Record<Audience, string> };
  value: Record<SizeItField, { one: string; many: string; more: string }>;
  names: Record<SizeItPlan, string>;
  included: Omit<IncludedWords, 'item' | 'join'> & {
    size: string;
    enterprise: string;
    largeApp: string;
  };
}

/** One state of the result; an empty string is a line the state does not have. */
export interface SizeItResult {
  plan: SizeItPlan;
  name: string;
  licenses: string;
  /** The price line: the amount and the words of its template on either side of it, or a quoted plan's words. */
  before: string;
  amount: string;
  after: string;
  quoted: string;
  /** The free option beside the price ("$0 for education and open source"), with whom it is open to. */
  free: string;
  /** "5 licenses cover up to 25 machines." */
  covers: string;
  sub: string;
  math: string;
  included: string;
  /** Whether the included line carries the mark of the bands on the tracks. */
  marked: boolean;
  spoken: string;
  dock: string;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] ?? '');

export function sizeItWords(model: SizeItModel, text: SizeItText, lang: string) {
  const locale = lang === 'en' ? 'en-US' : lang;
  // Whole units without VAT, or euros with it, as the table and the calculator show them.
  const paidMoney = buyerMoney(lang);
  const { zero } = paidMoney;
  /** The unit prices in another list, before anything is multiplied. */
  const pricesIn = (list: CurrencyPriceList) => ({
    prices: Object.fromEntries(
      Object.entries(model.prices).map(([plan, { monthlyCents, annualCents }]) => [
        plan,
        {
          monthlyCents: priceInList(monthlyCents, list),
          annualCents: priceInList(annualCents, list),
        },
      ])
    ),
  });
  const count = new Intl.NumberFormat(locale);
  // "5 machines, 25 people and 100 apps", joined as the language joins a list.
  const list = new Intl.ListFormat(lang === 'en' ? 'en-GB' : lang, { type: 'conjunction' });

  /**
   * The figure the last stop's words name: the largest count a self-serve plan holds ("over 195"), or the stop itself
   * where that plan has no limit ("500 or more").
   */
  const lastFigure = (field: SizeItField) =>
    (model.stops[field].at(-1) ?? 1) - (isOpenEnded(model, field) ? 0 : 1);
  const plain = (field: SizeItField, n: number) =>
    field === 'size' ? fill(text.gb, { n: count.format(n) }) : count.format(n);

  /** The last stop's value, the widest of its slider: ">195", "500+". */
  const lastValue = (field: SizeItField) =>
    fill(isOpenEnded(model, field) ? text.orMoreShort : text.overShort, {
      n: plain(field, lastFigure(field)),
    });
  /** The value at the row's end: the count ("12", "50 GB"), or the last stop's. */
  const shownValue = (field: SizeItField, n: number) =>
    isOver(model.stops[field], n) ? lastValue(field) : plain(field, n);
  /** Aloud, the last stop keeps its words: "over 195 machines", "over 500 GB". */
  const valueText = (field: SizeItField, n: number) => {
    const words = text.value[field];
    const past = isOver(model.stops[field], n);
    if (field === 'size') {
      return past ? fill(text.over, { n: plain(field, lastFigure(field)) }) : plain(field, n);
    }
    if (past) return fill(words.more, { n: count.format(lastFigure(field)) });
    return n === 1 ? words.one : fill(words.many, { n: count.format(n) });
  };

  const includedWords: IncludedWords = {
    ...text.included,
    item: (field, n) =>
      fill(field === 'size' ? text.included.size : text.value[field].many, { n: count.format(n) }),
    join: (items) => list.format(items),
  };

  type Lines = Omit<SizeItResult, 'plan' | 'name' | 'free' | 'included' | 'marked'>;
  const EMPTY = {
    licenses: '',
    before: '',
    amount: '',
    after: '',
    quoted: '',
    sub: '',
    math: '',
    covers: '',
  };

  const freeText = (free: FreeFor, view: VatView) =>
    fill(text.freeFor[free], { price: zero(view) });

  function quotedLines(name: string, { list }: VatView): Lines {
    const price = paidMoney(model.enterpriseCents, { state: 'net', list });
    const quoted = fill(text.quoted, { price });
    return {
      ...EMPTY,
      quoted,
      sub: text.quotedNet,
      dock: quoted,
      spoken: `${name}: ${quoted}, ${text.quotedNet}.`,
    };
  }

  function freeLines(name: string, view: VatView): Lines {
    const amount = zero(view);
    const dock = fill(text.free, { price: amount });
    const [account] = model.offers;
    const covers = fill(text.licenses.free, {
      freeAccount: count.format(account.machinesPerLicense),
    });
    return {
      ...EMPTY,
      amount,
      after: text.freeNote,
      covers,
      dock,
      spoken: `${name}: ${dock}. ${covers}`,
    };
  }

  /** What the licenses cover together. */
  function coversLine(plan: SizeItPlan, licenses: number): string {
    const perLicense = model.offers.find((offer) => offer.plan === plan)?.machinesPerLicense ?? 0;
    return fill(licenses === 1 ? text.licenses.one : text.licenses.many, {
      n: count.format(licenses),
      perLicense: count.format(perLicense),
      machines: count.format(perLicense * licenses),
    });
  }

  /** What the buyer pays for the plan: the totals of its list, a private person's euro totals with VAT, or null without a figure. */
  function totalsFor(plan: SizeItPlan, net: SizeItTotals, view: VatView): SizeItTotals | null {
    if (view.state === 'net') return sizeItTotals(pricesIn(view.list), plan, net.licenses);
    if (view.state !== 'gross') return null;
    const of = (billing: 'monthly' | 'annual') =>
      privatePrice(plan.toUpperCase(), net.licenses, billing, view);
    const monthly = of('monthly');
    const yearly = of('annual');
    if (!monthly || !yearly) return null;
    const { pricePerPeriodCents: cents, monthlyPerYearCents = cents } = yearly;
    return {
      licenses: net.licenses,
      monthly: monthly.pricePerPeriodCents / 100,
      yearly: cents / 100,
      saved: (monthlyPerYearCents - cents) / 100,
    };
  }

  /** Where only a year is possible, no line names a month, and the line above the table says why. */
  const termWords = ({ yearly }: VatView, values: Record<string, string>) =>
    yearly
      ? { sub: '', dock: fill(text.yearly, values) }
      : { sub: fill(text.monthly, values), dock: fill(text.dockPaid, values) };

  function paidLines(
    plan: SizeItPlan,
    net: SizeItTotals,
    view: VatView,
    free: FreeFor | null
  ): Lines {
    const name = text.names[plan];
    const covers = coversLine(plan, net.licenses);
    const licenses =
      net.licenses === 1
        ? text.licenseOne
        : fill(text.licenseMany, { n: count.format(net.licenses) });
    const totals = totalsFor(plan, net, view);
    // No figure and no sentence about one; the line under the buyer choice says why.
    if (!totals) {
      const spoken = `${name}, ${licenses}.`;
      return { ...EMPTY, licenses, amount: NO_FIGURE, covers, dock: NO_FIGURE, spoken };
    }
    const show = (amount: number) => paidMoney.paid(Math.round(amount * 100), view);
    const values = {
      monthly: show(totals.monthly),
      yearly: show(totals.yearly),
      saved: show(totals.saved),
    };
    const [before = '', after = ''] = text.yearly.split('{{yearly}}').map((words) => words.trim());
    const { sub, dock } = termWords(view, values);
    return {
      ...EMPTY,
      licenses,
      before,
      amount: values.yearly,
      after,
      sub,
      covers,
      math: fill(text.math, {
        plan: name,
        licenses,
        price: show(totals.yearly / totals.licenses),
        yearly: values.yearly,
        vat:
          view.state === 'gross' ? fill(text.vatGross, { rate: String(view.pct) }) : text.vatPlus,
      }),
      dock: free ? fill(text.dockPaidOrFree, { ...values, free: freeText(free, view) }) : dock,
      // Aloud, a plan that may be free is one sentence, not two prices against each other.
      spoken: free
        ? fill(text.spokenFree[free], { plan: name, licenses, yearly: values.yearly })
        : `${name}, ${licenses}: ${fill(text.yearly, values)}. ${sub}`.trim(),
    };
  }

  function priceLines(
    plan: SizeItPlan,
    totals: SizeItTotals | null,
    view: VatView,
    free: FreeFor | null
  ): Lines {
    if (!totals) return quotedLines(text.names[plan], view);
    if (totals.licenses === 0) return freeLines(text.names[plan], view);
    return paidLines(plan, totals, view, free);
  }

  /** The result for a size as the buyer pays it: without a view, a business. */
  function result(counts: SizeItCounts, view: VatView = dollarView()): SizeItResult {
    const { plan, licenses } = sizeItFit(model, counts);
    const name = text.names[plan];
    const free = mayBeFree(model, plan, counts);
    const totals = sizeItTotals(model, plan, licenses);
    const lines = priceLines(plan, totals, view, free);
    const line = includedLine(model, counts, includedWords);
    const quoted = quotedForSize(model, counts) ? text.included.largeApp : text.included.enterprise;
    const included = line || quoted;
    return {
      ...lines,
      plan,
      name,
      free: free ? freeText(free, view) : '',
      included,
      marked: line !== '' && line !== text.included.full,
      spoken: `${lines.spoken} ${included}`,
    };
  }

  return { result, shownValue, valueText, lastValue };
}
