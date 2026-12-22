/**
 * The words of the "Size it" result: what the block shows, and says aloud, for a size (PricingSizeIt.astro). Pure and
 * shared: the page renders the opening state on the server with it, and the script paints every later state with the
 * same function, so the first paint and the script's never differ and nothing moves when the script arrives.
 */
import {
  type Audience,
  isOpenEnded,
  isOver,
  mayBeFree,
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
  over: string;
  overShort: string;
  orMoreShort: string;
  gb: string;
  free: string;
  freeNote: string;
  freeSub: string;
  yearly: string;
  spokenFree: string;
  monthly: string;
  quoted: string;
  dockPaid: string;
  dockPaidOrFree: string;
  math: string;
  vatPlus: string;
  vatIncluded: string;
  licenseOne: string;
  licenseMany: string;
  switched: Record<Audience, string>;
  value: Record<SizeItField, { one: string; many: string; more: string }>;
  names: Record<SizeItPlan, string>;
  included: Omit<IncludedWords, 'item' | 'join'> & { size: string; enterprise: string };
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
  /** Whether "or $0 if you qualify" stands beside the price. */
  free: boolean;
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
  const money = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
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
  const EMPTY = { licenses: '', before: '', amount: '', after: '', quoted: '', sub: '', math: '' };

  function quotedLines(name: string): Lines {
    return { ...EMPTY, quoted: text.quoted, dock: text.quoted, spoken: `${name}: ${text.quoted}.` };
  }

  function freeLines(name: string): Lines {
    const amount = money.format(0);
    const dock = fill(text.free, { price: amount });
    const spoken = `${name}: ${dock}. ${text.freeSub}`;
    return { ...EMPTY, amount, after: text.freeNote, sub: text.freeSub, dock, spoken };
  }

  function paidLines(name: string, totals: SizeItTotals, vatRate: number, free: boolean): Lines {
    const licenses =
      totals.licenses === 1
        ? text.licenseOne
        : fill(text.licenseMany, { n: count.format(totals.licenses) });
    const values = {
      monthly: money.format(totals.monthly),
      yearly: money.format(totals.yearly),
      saved: money.format(totals.saved),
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
      math: fill(text.math, {
        plan: name,
        licenses,
        price: money.format(totals.yearly / totals.licenses),
        yearly: values.yearly,
        vat: vatRate > 0 ? text.vatIncluded : text.vatPlus,
      }),
      dock: fill(free ? text.dockPaidOrFree : text.dockPaid, values),
      // Aloud, a plan that may be free is one sentence, not two prices against each other.
      spoken: free
        ? fill(text.spokenFree, { plan: name, licenses, yearly: values.yearly })
        : `${name}, ${licenses}: ${fill(text.yearly, values)}. ${sub}`,
    };
  }

  /** The result for a size, net or with VAT at `vatRate` percent. */
  function result(counts: SizeItCounts, vatRate = 0): SizeItResult {
    const { plan, licenses } = sizeItFit(model, counts);
    const name = text.names[plan];
    const free = mayBeFree(model, plan, counts);
    const totals = sizeItTotals(model, plan, licenses, vatRate);
    const unpaid = totals ? freeLines(name) : quotedLines(name);
    const lines = totals && totals.licenses > 0 ? paidLines(name, totals, vatRate, free) : unpaid;
    const line = includedLine(model, counts, includedWords);
    const included = line || text.included.enterprise;
    return {
      ...lines,
      plan,
      name,
      free,
      included,
      marked: line !== '' && line !== text.included.full,
      spoken: `${lines.spoken} ${included}`,
    };
  }

  return { result, shownValue, valueText, lastValue };
}
