/**
 * The words of the "Size it" result: what the block shows, and says aloud, for a size (PricingSizeIt.astro). Pure and
 * shared: the page renders the opening state on the server with it, and the script paints every later state with the
 * same function, so the first paint and the script's never differ and nothing moves when the script arrives.
 */
import { moneyFormatter } from '../../utils/money';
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
  /** The free option by whom it is open to, and the same aloud. */
  freeFor: Record<FreeFor, string>;
  spokenFree: Record<FreeFor, string>;
  /** What the licenses cover: machines a month and at once. */
  licenses: { one: string; many: string; free: string };
  monthly: string;
  /** Enterprise: the list price per license a year, and whom that price is for. */
  quoted: string;
  quotedNet: string;
  dockPaid: string;
  dockPaidOrFree: string;
  math: string;
  vatPlus: string;
  vatIncluded: string;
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
  /** "5 licenses: up to 25 machines a month, 5 at once." */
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
  // Whole dollars, as the table and the calculator show them.
  const money = moneyFormatter(lang);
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

  function quotedLines(name: string): Lines {
    return {
      ...EMPTY,
      quoted: text.quoted,
      sub: text.quotedNet,
      dock: text.quoted,
      spoken: `${name}: ${text.quoted}, ${text.quotedNet}.`,
    };
  }

  function freeLines(name: string): Lines {
    const amount = money(0);
    const dock = fill(text.free, { price: amount });
    const [account] = model.offers;
    const covers = fill(text.licenses.free, { perSlot: count.format(account.machinesPerLicense) });
    return {
      ...EMPTY,
      amount,
      after: text.freeNote,
      covers,
      dock,
      spoken: `${name}: ${dock}. ${covers}`,
    };
  }

  /** One license works on one machine at a time, so as many licenses work on as many at once. */
  function coversLine(plan: SizeItPlan, licenses: number): string {
    const perLicense = model.offers.find((offer) => offer.plan === plan)?.machinesPerLicense ?? 0;
    return fill(licenses === 1 ? text.licenses.one : text.licenses.many, {
      n: count.format(licenses),
      perLicense: count.format(perLicense),
      machines: count.format(perLicense * licenses),
    });
  }

  function paidLines(
    plan: SizeItPlan,
    totals: SizeItTotals,
    vatRate: number,
    free: FreeFor | null
  ): Lines {
    const name = text.names[plan];
    const covers = coversLine(plan, totals.licenses);
    const licenses =
      totals.licenses === 1
        ? text.licenseOne
        : fill(text.licenseMany, { n: count.format(totals.licenses) });
    const values = {
      monthly: money(totals.monthly),
      yearly: money(totals.yearly),
      saved: money(totals.saved),
    };
    const [before = '', after = ''] = text.yearly.split('{{yearly}}').map((words) => words.trim());
    const sub = fill(text.monthly, values);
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
        price: money(totals.yearly / totals.licenses),
        yearly: values.yearly,
        vat: vatRate > 0 ? text.vatIncluded : text.vatPlus,
      }),
      dock: free
        ? fill(text.dockPaidOrFree, { ...values, free: text.freeFor[free] })
        : fill(text.dockPaid, values),
      // Aloud, a plan that may be free is one sentence, not two prices against each other.
      spoken: free
        ? fill(text.spokenFree[free], { plan: name, licenses, yearly: values.yearly })
        : `${name}, ${licenses}: ${fill(text.yearly, values)}. ${sub}`,
    };
  }

  function priceLines(
    plan: SizeItPlan,
    totals: SizeItTotals | null,
    vatRate: number,
    free: FreeFor | null
  ): Lines {
    if (!totals) return quotedLines(text.names[plan]);
    if (totals.licenses === 0) return freeLines(text.names[plan]);
    return paidLines(plan, totals, vatRate, free);
  }

  /** The result for a size, net or with VAT at `vatRate` percent. */
  function result(counts: SizeItCounts, vatRate = 0): SizeItResult {
    const { plan, licenses } = sizeItFit(model, counts);
    const name = text.names[plan];
    const free = mayBeFree(model, plan, counts);
    const totals = sizeItTotals(model, plan, licenses, vatRate);
    const lines = priceLines(plan, totals, vatRate, free);
    const line = includedLine(model, counts, includedWords);
    const quoted = quotedForSize(model, counts) ? text.included.largeApp : text.included.enterprise;
    const included = line || quoted;
    return {
      ...lines,
      plan,
      name,
      free: free ? text.freeFor[free] : '',
      included,
      marked: line !== '' && line !== text.included.full,
      spoken: `${lines.spoken} ${included}`,
    };
  }

  return { result, shownValue, valueText, lastValue };
}
