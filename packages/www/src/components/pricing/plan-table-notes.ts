/**
 * The small line under each plan button of the table: what the button does ("3 licenses, billed yearly", with the
 * count its link carries), and, where the visitor's size does not fit the plan, the first limit it passes ("Covers up to
 * 25 machines a month. Your size: 50."). Pure and without plan constants: the page builds the limits on the server
 * and hands them over as JSON.
 */
import {
  ceilingOf,
  isOpenEnded,
  isOver,
  licencesFor,
  SIZE_IT_FIELDS,
  type SizeItCounts,
  type SizeItField,
  type SizeItModel,
} from './size-it';

/** The translated templates. */
export interface NoteText {
  one: string;
  many: string;
  over: string;
  more: string;
  gb: string;
  short: Record<SizeItField, string>;
}

export interface NoteData {
  text: NoteText;
  /** What the button of an unpriced plan does; a plan not named has no such line. */
  does: Record<string, string>;
  /** The most of each figure a plan holds; a figure it does not limit is left out. */
  limits: Record<string, Partial<SizeItCounts>>;
}

/** The limits of the plans the size is measured against; `free` is the license without an account. */
export function noteLimits(model: SizeItModel, free: Partial<SizeItCounts>): NoteData['limits'] {
  const limits: NoteData['limits'] = { free };
  for (const offer of model.offers) {
    const entries = SIZE_IT_FIELDS.map((field) => [field, ceilingOf(offer, field)] as const);
    limits[offer.plan] = Object.fromEntries(entries.filter(([, limit]) => limit !== null));
  }
  return limits;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] ?? '');

export function planNotes(model: SizeItModel, { text, does, limits }: NoteData, lang: string) {
  const number = new Intl.NumberFormat(lang === 'en' ? 'en-US' : lang);
  const plain = (field: SizeItField, n: number) =>
    field === 'size' ? fill(text.gb, { n: number.format(n) }) : number.format(n);
  /** The visitor's figure as the slider says it: its last stop is "over 195" or "500 or more". */
  const own = (field: SizeItField, n: number) => {
    const stops = model.stops[field];
    if (!isOver(stops, n)) return plain(field, n);
    const last = stops[stops.length - 1];
    return isOpenEnded(model, field)
      ? fill(text.more, { n: plain(field, last) })
      : fill(text.over, { n: plain(field, last - 1) });
  };

  const buys = (licenses: number) =>
    licenses === 1 ? text.one : fill(text.many, { n: number.format(licenses) });
  const tooSmall = (plan: string, field: SizeItField, n: number) =>
    fill(text.short[field], { limit: plain(field, limits[plan]?.[field] ?? 0), n: own(field, n) });
  const join = (...parts: string[]) => parts.filter(Boolean).join('\n');
  const isPriced = (plan: string): plan is 'professional' | 'business' =>
    plan === 'professional' || plan === 'business';

  /** The licenses a priced plan's link asks for, or null for a plan that sells none here. */
  const licenses = (plan: string, counts: SizeItCounts) =>
    isPriced(plan) ? licencesFor(model, plan, counts) : null;

  /** The note of one plan for a size: up to two sentences, one per line. "Your size" is said of the visitor's own only. */
  function note(plan: string, counts: SizeItCounts, isOwn = true): string {
    const count = licenses(plan, counts);
    const field = SIZE_IT_FIELDS.find(
      (f) => counts[f] > (limits[plan]?.[f] ?? Number.POSITIVE_INFINITY)
    );
    return join(
      count === null ? (does[plan] ?? '') : buys(count),
      field && isOwn ? tooSmall(plan, field, counts[field]) : ''
    );
  }

  /** The longest notes a plan can show, so the page keeps their height and a changing note moves nothing. */
  function longest(plan: string): string[] {
    const offer = model.offers.find((o) => o.plan === plan);
    const first = isPriced(plan) ? buys(offer?.maxLicenses ?? 1) : (does[plan] ?? '');
    const fields = SIZE_IT_FIELDS.filter((field) => limits[plan]?.[field] !== undefined);
    const last = (field: SizeItField) => model.stops[field][model.stops[field].length - 1];
    return fields.map((field) => join(first, tooSmall(plan, field, last(field))));
  }

  return { note, longest, licenses };
}
